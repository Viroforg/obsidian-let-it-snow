import type { LetItSnowSettings } from "./settings";

/** A snowman, saved in data.json. x is a fraction of window width (0..1); balls are radii from bottom to top. */
export interface SnowmanData {
	x: number;
	balls: number[];
}

const COL_W = 3; // width of one snow column, px
const MAX_SLOPE = 1.1; // max height difference between neighbouring columns
const MAX_SNOWMEN = 12;
const MIN_BALL_R = 6;
const MAX_BALL_R = 40;
const GRAVITY = 140;
/** Frame interval in power saving mode (~30 fps), with a little slack for vsync jitter */
const POWER_SAVING_FRAME_MS = 1000 / 30 - 2;

interface Flake {
	x: number;
	y: number;
	r: number;
	vy: number;
	phase: number;
	swayAmp: number;
	swayFreq: number;
	alpha: number;
}

/** Snow dust kicked up by the cursor. It settles back into the snow when it lands. */
interface Puff {
	x: number;
	y: number;
	vx: number;
	vy: number;
	r: number;
	mass: number;
	life: number;
}

interface RollingBall {
	x: number;
	r: number;
	angle: number;
}

export class SnowEngine {
	private canvas: HTMLCanvasElement;
	private ctx: CanvasRenderingContext2D;
	private w = 0;
	private h = 0;
	private dpr = 1;
	private heights = new Float32Array(0);
	private flakes: Flake[] = [];
	private puffs: Puff[] = [];
	private rolling: RollingBall | null = null;
	private swallowUntil = 0;
	private lastMouse: { x: number; y: number } | null = null;
	private raf = 0;
	private lastFrame = 0;
	private relaxLeftToRight = true;

	/**
	 * @param interactive false on mobile: no sweeping or snowmen (saved snowmen are
	 *   kept in data but not drawn), and the animation is always capped at ~30 fps.
	 */
	constructor(
		private settings: LetItSnowSettings,
		private snowmen: SnowmanData[],
		private onSnowmenChanged: () => void,
		private readonly interactive = true,
	) {
		this.canvas = document.body.createEl("canvas", { cls: "let-it-snow-canvas" });
		const ctx = this.canvas.getContext("2d");
		if (!ctx) throw new Error("Let It Snow: canvas 2d context is unavailable");
		this.ctx = ctx;
		this.resize();
	}

	// ───────────────────────── lifecycle ─────────────────────────

	/** Starts or resumes the animation. Safe to call when already running. */
	start() {
		if (this.raf) return;
		this.lastFrame = performance.now();
		const loop = (t: number) => {
			this.raf = window.requestAnimationFrame(loop);
			const elapsed = t - this.lastFrame;
			// Power saving (always on mobile): skip display frames to redraw at ~30 fps
			const capped = this.settings.powerSaving || !this.interactive;
			if (capped && elapsed < POWER_SAVING_FRAME_MS) return;
			// dt is capped so snow doesn't teleport after sleep or a minimized window
			const dt = Math.min(0.05, elapsed / 1000);
			this.lastFrame = t;
			this.update(dt);
			this.draw();
		};
		this.raf = window.requestAnimationFrame(loop);
	}

	/** Pauses the animation; the last frame stays on screen. */
	stop() {
		window.cancelAnimationFrame(this.raf);
		this.raf = 0;
	}

	destroy() {
		this.stop();
		this.canvas.remove();
	}

	setSettings(settings: LetItSnowSettings) {
		this.settings = settings;
		this.syncFlakeCount();
		const max = settings.maxDepth;
		for (let i = 0; i < this.heights.length; i++) {
			if (this.heights[i] > max) this.heights[i] = max;
		}
	}

	resize() {
		const old = this.heights;
		const oldW = this.w;
		this.w = window.innerWidth;
		this.h = window.innerHeight;
		this.dpr = window.devicePixelRatio || 1;
		this.canvas.width = Math.round(this.w * this.dpr);
		this.canvas.height = Math.round(this.h * this.dpr);

		// Resample the snow layer to the new width
		const cols = Math.ceil(this.w / COL_W) + 1;
		this.heights = new Float32Array(cols);
		if (old.length > 0 && oldW > 0) {
			for (let i = 0; i < cols; i++) {
				const src = Math.min(old.length - 1, Math.floor(((i * COL_W) / this.w) * old.length));
				this.heights[i] = old[src];
			}
		}
		this.syncFlakeCount();
	}

	clearGround() {
		this.heights.fill(0);
	}

	removeAllSnowmen() {
		for (const sm of this.snowmen) this.burstSnowman(sm);
		this.snowmen.length = 0;
		this.onSnowmenChanged();
	}

	// ───────────────────────── input ─────────────────────────

	/** true if the mouse event should be swallowed so Obsidian doesn't react to it. */
	shouldSwallow(_e: MouseEvent): boolean {
		return this.rolling !== null || performance.now() < this.swallowUntil;
	}

	onPointerMove(e: PointerEvent) {
		const x = e.clientX;
		const y = e.clientY;
		const prev = this.lastMouse;
		this.lastMouse = { x, y };

		if (this.rolling) {
			this.rollTo(x);
			return;
		}
		if (!this.settings.sweep || e.pointerType === "touch" || !prev) return;
		this.sweep(x, y, x - prev.x, y - prev.y);
	}

	onPointerDown(e: PointerEvent) {
		if (!this.isModifierHeld(e)) return;
		const x = e.clientX;
		const y = e.clientY;

		if (e.button === 0 && y > this.h - this.settings.maxDepth - 60) {
			// Start rolling a snowball
			this.rolling = { x, r: 3, angle: 0 };
			this.swallow(e);
		} else if (e.button === 2) {
			const idx = this.snowmanAt(x, y);
			if (idx >= 0) {
				this.burstSnowman(this.snowmen[idx]);
				this.snowmen.splice(idx, 1);
				this.onSnowmenChanged();
				this.swallow(e);
			}
		}
	}

	onPointerUp(e: PointerEvent) {
		if (!this.rolling) return;
		this.finishBall();
		this.swallow(e);
	}

	/** The window lost focus mid-roll: the snowball falls apart. */
	cancelRolling() {
		if (!this.rolling) return;
		const b = this.rolling;
		this.rolling = null;
		this.scatter(b.x, this.groundY(b.x) - b.r, b.r, (Math.PI * b.r * b.r) / COL_W);
	}

	private swallow(e: Event) {
		e.preventDefault();
		e.stopPropagation();
		this.swallowUntil = performance.now() + 300;
	}

	private isModifierHeld(e: MouseEvent): boolean {
		switch (this.settings.modifier) {
			case "alt":
				return e.altKey;
			case "shift":
				return e.shiftKey;
			case "ctrl":
				return e.ctrlKey || e.metaKey;
		}
	}

	// ───────────────────────── mechanics ─────────────────────────

	private col(x: number): number {
		return Math.max(0, Math.min(this.heights.length - 1, Math.floor(x / COL_W)));
	}

	private groundY(x: number): number {
		return this.h - this.heights[this.col(x)];
	}

	private deposit(x: number, amount: number) {
		const i = this.col(x);
		const max = this.settings.maxDepth;
		const add = (j: number, a: number) => {
			if (j < 0 || j >= this.heights.length) return;
			this.heights[j] = Math.min(max, this.heights[j] + a);
		};
		add(i - 1, amount * 0.25);
		add(i, amount * 0.5);
		add(i + 1, amount * 0.25);
	}

	/** Angle of repose: snow slides down so no spikes form. */
	private relax() {
		const hs = this.heights;
		const n = hs.length;
		const ltr = (this.relaxLeftToRight = !this.relaxLeftToRight);
		for (let k = 0; k < n - 1; k++) {
			const i = ltr ? k : n - 2 - k;
			const d = hs[i] - hs[i + 1];
			if (Math.abs(d) > MAX_SLOPE) {
				const move = (Math.abs(d) - MAX_SLOPE) * 0.5 * Math.sign(d);
				hs[i] -= move;
				hs[i + 1] += move;
			}
		}
	}

	private sweep(x: number, y: number, dx: number, dy: number) {
		const R = this.settings.sweepRadius;
		if (y < this.h - this.settings.maxDepth - R) return;
		const speed = Math.hypot(dx, dy);
		if (speed < 0.5) return;

		let removed = 0;
		const from = this.col(x - R);
		const to = this.col(x + R);
		for (let i = from; i <= to; i++) {
			const cx = i * COL_W + COL_W / 2;
			const fall = 1 - Math.abs(cx - x) / R;
			if (fall <= 0) continue;
			const surface = this.h - this.heights[i];
			if (y + R * 0.4 < surface) continue; // cursor is above the snow, not touching it
			const take = this.heights[i] * fall * Math.min(1, speed / 15) * 0.6;
			this.heights[i] -= take;
			removed += take;
		}
		if (removed < 0.05) return;

		// Some snow flies up as dust in the direction of movement, the rest melts
		const n = Math.min(14, Math.ceil(removed));
		const mass = (removed * 0.4) / n;
		for (let k = 0; k < n; k++) {
			const px = x + (Math.random() - 0.5) * R * 1.6;
			this.puffs.push({
				x: px,
				y: this.groundY(px) - 1,
				vx: dx * (4 + Math.random() * 6) + (Math.random() - 0.5) * 30,
				vy: -40 - Math.random() * 70,
				r: 0.6 + Math.random() * 1.2,
				mass,
				life: 2.5,
			});
		}
	}

	private rollTo(x: number) {
		const b = this.rolling;
		if (!b) return;
		x = Math.max(b.r, Math.min(this.w - b.r, x));
		const dist = Math.abs(x - b.x);
		b.angle += (x - b.x) / Math.max(3, b.r);
		b.x = x;
		if (dist === 0 || b.r >= MAX_BALL_R) return;

		// The snowball picks up snow beneath it
		let area = 0;
		const grab = Math.min(1, dist / (b.r + 4)) * 0.8;
		const from = this.col(x - b.r * 0.8);
		const to = this.col(x + b.r * 0.8);
		for (let i = from; i <= to; i++) {
			const take = this.heights[i] * grab;
			this.heights[i] -= take;
			area += take * COL_W;
		}
		b.r = Math.min(MAX_BALL_R, Math.sqrt(b.r * b.r + (area * 1.3) / Math.PI));
	}

	private finishBall() {
		const b = this.rolling;
		this.rolling = null;
		if (!b) return;

		if (b.r < MIN_BALL_R) {
			this.scatter(b.x, this.groundY(b.x) - b.r, b.r, (Math.PI * b.r * b.r) / COL_W);
			return;
		}

		// Stack onto an existing snowman if released close to it
		const target = this.snowmen.find((sm) => {
			if (sm.balls.length >= 3) return false;
			const topR = sm.balls[sm.balls.length - 1];
			return Math.abs(sm.x * this.w - b.x) < Math.max(topR, b.r) * 1.1;
		});
		if (target) {
			const topR = target.balls[target.balls.length - 1];
			target.balls.push(Math.min(b.r, topR * 0.85));
		} else if (this.snowmen.length < MAX_SNOWMEN) {
			this.snowmen.push({ x: b.x / this.w, balls: [b.r] });
		} else {
			this.scatter(b.x, this.groundY(b.x) - b.r, b.r, (Math.PI * b.r * b.r) / COL_W);
			return;
		}
		this.onSnowmenChanged();
	}

	private scatter(x: number, y: number, spread: number, totalMass: number) {
		const n = Math.min(40, Math.max(6, Math.round(spread * 1.5)));
		for (let k = 0; k < n; k++) {
			const a = Math.random() * Math.PI * 2;
			const v = 30 + Math.random() * 90;
			this.puffs.push({
				x: x + Math.cos(a) * spread * 0.6,
				y: y + Math.sin(a) * spread * 0.6,
				vx: Math.cos(a) * v,
				vy: Math.sin(a) * v - 60,
				r: 0.8 + Math.random() * 1.6,
				mass: (totalMass * 0.5) / n,
				life: 3,
			});
		}
	}

	private burstSnowman(sm: SnowmanData) {
		for (const c of this.snowmanCircles(sm)) {
			this.scatter(c.x, c.y, c.r, (Math.PI * c.r * c.r) / COL_W);
		}
	}

	private snowmanCircles(sm: SnowmanData): { x: number; y: number; r: number }[] {
		const x = sm.x * this.w;
		let base = this.h + sm.balls[0] * 0.12; // bottom ball sinks slightly into the snow
		const out: { x: number; y: number; r: number }[] = [];
		for (const r of sm.balls) {
			const cy = base - r;
			out.push({ x, y: cy, r });
			base = cy - r * 0.7; // next ball is pressed slightly into the one below
		}
		return out;
	}

	private snowmanAt(x: number, y: number): number {
		for (let i = this.snowmen.length - 1; i >= 0; i--) {
			for (const c of this.snowmanCircles(this.snowmen[i])) {
				if (Math.hypot(c.x - x, c.y - y) <= c.r) return i;
			}
		}
		return -1;
	}

	private syncFlakeCount() {
		const target = Math.round((this.settings.density * this.w) / 1000);
		while (this.flakes.length < target) this.flakes.push(this.makeFlake(true));
		if (this.flakes.length > target) this.flakes.length = target;
	}

	private makeFlake(anywhere: boolean): Flake {
		const r = 0.6 + Math.random() ** 2 * 1.9;
		return {
			x: Math.random() * this.w,
			y: anywhere ? Math.random() * this.h : -5 - Math.random() * 40,
			r,
			vy: 16 + r * 12 + Math.random() * 10,
			phase: Math.random() * Math.PI * 2,
			swayAmp: 6 + Math.random() * 14,
			swayFreq: 0.4 + Math.random() * 0.9,
			alpha: 0.35 + Math.random() * 0.65,
		};
	}

	private update(dt: number) {
		const { wind, accumulation } = this.settings;

		for (let i = 0; i < this.flakes.length; i++) {
			const f = this.flakes[i];
			f.phase += dt * f.swayFreq;
			f.x += (wind + Math.sin(f.phase) * f.swayAmp) * dt;
			f.y += f.vy * dt;
			if (f.x < -10) f.x += this.w + 20;
			else if (f.x > this.w + 10) f.x -= this.w + 20;

			if (f.y >= this.groundY(f.x) - f.r * 0.5) {
				if (f.x >= 0 && f.x <= this.w) this.deposit(f.x, f.r * f.r * 2 * accumulation);
				this.flakes[i] = this.makeFlake(false);
			}
		}

		for (let i = this.puffs.length - 1; i >= 0; i--) {
			const p = this.puffs[i];
			p.vy += GRAVITY * dt;
			p.vx *= 1 - 2.5 * dt;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.life -= dt;
			if (p.vy > 0 && p.y >= this.groundY(p.x)) {
				this.deposit(p.x, p.mass);
				this.puffs.splice(i, 1);
			} else if (p.life <= 0 || p.x < -20 || p.x > this.w + 20) {
				this.puffs.splice(i, 1);
			}
		}

		this.relax();
	}

	// ───────────────────────── rendering ─────────────────────────

	private draw() {
		const ctx = this.ctx;
		const { opacity } = this.settings;
		ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
		ctx.clearRect(0, 0, this.w, this.h);

		// White snow is invisible in the light theme, so tint it bluish grey
		const light = document.body.classList.contains("theme-light");
		const rgb = light ? "165,185,210" : "255,255,255";

		// Snowflakes
		for (const f of this.flakes) {
			ctx.fillStyle = `rgba(${rgb},${(f.alpha * opacity).toFixed(3)})`;
			ctx.beginPath();
			ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
			ctx.fill();
		}

		// Snow layer
		const hs = this.heights;
		ctx.beginPath();
		ctx.moveTo(0, this.h);
		for (let i = 0; i < hs.length; i++) {
			ctx.lineTo(i * COL_W + COL_W / 2, this.h - hs[i]);
		}
		ctx.lineTo(this.w, this.h);
		ctx.closePath();
		const top = this.h - this.settings.maxDepth;
		const grad = ctx.createLinearGradient(0, top, 0, this.h);
		grad.addColorStop(0, `rgba(${rgb},${Math.min(1, opacity * 1.6)})`);
		grad.addColorStop(1, `rgba(${rgb},${Math.min(1, opacity * 1.1)})`);
		ctx.fillStyle = grad;
		ctx.fill();

		// Snowmen and the snowball being rolled (desktop only)
		if (this.interactive) {
			const solid = Math.min(0.95, Math.max(0.4, opacity * 1.8));
			for (const sm of this.snowmen) this.drawSnowman(sm, solid, light);
			if (this.rolling) {
				const b = this.rolling;
				this.drawBall(b.x, this.groundY(b.x) - b.r + 1, b.r, solid, light, b.angle);
			}
		}

		// Snow dust
		for (const p of this.puffs) {
			ctx.fillStyle = `rgba(${rgb},${Math.min(1, opacity * 1.5).toFixed(3)})`;
			ctx.beginPath();
			ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
			ctx.fill();
		}
	}

	private drawBall(x: number, y: number, r: number, alpha: number, light: boolean, angle?: number) {
		const ctx = this.ctx;
		const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
		if (light) {
			g.addColorStop(0, `rgba(250,252,255,${alpha})`);
			g.addColorStop(1, `rgba(170,190,215,${alpha})`);
		} else {
			g.addColorStop(0, `rgba(255,255,255,${alpha})`);
			g.addColorStop(1, `rgba(200,215,235,${alpha})`);
		}
		ctx.fillStyle = g;
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fill();

		if (angle !== undefined) {
			// a few dents so you can see the ball rolling
			ctx.strokeStyle = `rgba(150,170,200,${alpha * 0.5})`;
			ctx.lineWidth = 1;
			for (let k = 0; k < 3; k++) {
				const a = angle + (k * Math.PI * 2) / 3;
				ctx.beginPath();
				ctx.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.15, 0, Math.PI);
				ctx.stroke();
			}
		}
	}

	private drawSnowman(sm: SnowmanData, alpha: number, light: boolean) {
		const ctx = this.ctx;
		const circles = this.snowmanCircles(sm);

		// Twig arms (full snowmen only), drawn beneath the balls
		if (circles.length === 3) {
			const mid = circles[1];
			ctx.strokeStyle = `rgba(110,75,45,${alpha})`;
			ctx.lineWidth = Math.max(1.5, mid.r * 0.08);
			ctx.lineCap = "round";
			for (const dir of [-1, 1]) {
				const sx = mid.x + dir * mid.r * 0.7;
				const sy = mid.y - mid.r * 0.1;
				const ex = mid.x + dir * mid.r * 1.9;
				const ey = mid.y - mid.r * 0.8;
				ctx.beginPath();
				ctx.moveTo(sx, sy);
				ctx.lineTo(ex, ey);
				// twig
				const bx = sx + (ex - sx) * 0.7;
				const by = sy + (ey - sy) * 0.7;
				ctx.moveTo(bx, by);
				ctx.lineTo(bx + dir * mid.r * 0.15, by - mid.r * 0.4);
				ctx.stroke();
			}
		}

		for (const c of circles) this.drawBall(c.x, c.y, c.r, alpha, light);

		if (circles.length >= 2) {
			const head = circles[circles.length - 1];
			const r = head.r;
			// eyes
			ctx.fillStyle = `rgba(30,30,40,${alpha})`;
			for (const dir of [-1, 1]) {
				ctx.beginPath();
				ctx.arc(head.x + dir * r * 0.32, head.y - r * 0.2, Math.max(1, r * 0.1), 0, Math.PI * 2);
				ctx.fill();
			}
			// carrot nose
			ctx.fillStyle = `rgba(240,130,40,${alpha})`;
			ctx.beginPath();
			ctx.moveTo(head.x, head.y - r * 0.05);
			ctx.lineTo(head.x + r * 0.75, head.y + r * 0.08);
			ctx.lineTo(head.x, head.y + r * 0.2);
			ctx.closePath();
			ctx.fill();
			// coal smile
			ctx.fillStyle = `rgba(30,30,40,${alpha})`;
			for (let k = -2; k <= 2; k++) {
				const a = Math.PI / 2 + k * 0.32;
				ctx.beginPath();
				ctx.arc(
					head.x + Math.cos(a) * r * 0.55,
					head.y + r * 0.05 + Math.sin(a) * r * 0.45,
					Math.max(0.8, r * 0.06),
					0,
					Math.PI * 2,
				);
				ctx.fill();
			}
		}

		if (circles.length === 3) {
			// buttons
			const mid = circles[1];
			ctx.fillStyle = `rgba(30,30,40,${alpha})`;
			for (let k = -1; k <= 1; k++) {
				ctx.beginPath();
				ctx.arc(mid.x, mid.y + k * mid.r * 0.4, Math.max(1, mid.r * 0.08), 0, Math.PI * 2);
				ctx.fill();
			}
		}
	}
}
