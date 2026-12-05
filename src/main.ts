import { Platform, Plugin } from "obsidian";
import { DEFAULT_SETTINGS, LetItSnowSettings, LetItSnowSettingTab } from "./settings";
import { SnowEngine, SnowmanData } from "./snow";

interface PluginData {
	settings: LetItSnowSettings;
	snowmen: SnowmanData[];
}

export default class LetItSnowPlugin extends Plugin {
	settings: LetItSnowSettings = { ...DEFAULT_SETTINGS };
	snowmen: SnowmanData[] = [];
	private engine: SnowEngine | null = null;
	private saveTimer: number | null = null;
	/** Sweeping and snowmen are desktop only: on mobile they would get in the way of touch controls. */
	private readonly interactive = !Platform.isMobile;

	async onload() {
		await this.loadPluginData();

		this.addSettingTab(new LetItSnowSettingTab(this.app, this));

		this.addRibbonIcon("snowflake", "Toggle snow", () =>
			this.setEnabled(!this.settings.enabled),
		);
		this.addCommand({
			id: "toggle-snow",
			name: "Toggle snow",
			callback: () => this.setEnabled(!this.settings.enabled),
		});
		this.addCommand({
			id: "clear-snow",
			name: "Melt the snow",
			callback: () => this.engine?.clearGround(),
		});
		if (this.interactive) {
			this.addCommand({
				id: "remove-snowmen",
				name: "Remove all snowmen",
				callback: () => this.engine?.removeAllSnowmen(),
			});
			this.registerPointerEvents();
		}

		this.registerDomEvent(window, "blur", () => {
			this.engine?.cancelRolling();
			// Deferred: focus moving into an iframe inside Obsidian (PDF, web viewer)
			// also fires blur, but the document still has focus afterwards.
			window.setTimeout(() => this.updatePause(), 0);
		});
		this.registerDomEvent(window, "focus", () => this.updatePause());
		this.registerDomEvent(window, "resize", () => this.engine?.resize());

		this.app.workspace.onLayoutReady(() => {
			if (this.settings.enabled) this.startSnow();
		});
	}

	/** Mouse handling for sweeping and building snowmen (desktop only). */
	private registerPointerEvents() {
		// The canvas has pointer-events: none, so we listen on window instead.
		// capture: true lets us intercept the click before Obsidian does while building a snowman.
		this.registerDomEvent(window, "pointermove", (e) => this.engine?.onPointerMove(e), {
			passive: true,
		});
		this.registerDomEvent(window, "pointerdown", (e) => this.engine?.onPointerDown(e), {
			capture: true,
		});
		this.registerDomEvent(window, "pointerup", (e) => this.engine?.onPointerUp(e), {
			capture: true,
		});
		const swallow = (e: MouseEvent) => {
			if (this.engine?.shouldSwallow(e)) {
				e.preventDefault();
				e.stopPropagation();
			}
		};
		this.registerDomEvent(window, "mousedown", swallow, { capture: true });
		this.registerDomEvent(window, "mouseup", swallow, { capture: true });
		this.registerDomEvent(window, "click", swallow, { capture: true });
		this.registerDomEvent(window, "contextmenu", swallow, { capture: true });
	}

	onunload() {
		this.stopSnow();
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
			void this.savePluginData();
		}
	}

	setEnabled(enabled: boolean) {
		this.settings.enabled = enabled;
		if (enabled) this.startSnow();
		else this.stopSnow();
		this.scheduleSave();
	}

	/** Called by the settings tab after any change. */
	applySettings() {
		this.engine?.setSettings(this.settings);
		this.updatePause();
		this.scheduleSave();
	}

	/** In power saving mode (desktop), the animation runs only while Obsidian is focused. */
	private updatePause() {
		if (!this.engine) return;
		const pause = this.interactive && this.settings.powerSaving && !document.hasFocus();
		if (pause) this.engine.stop();
		else this.engine.start();
	}

	private startSnow() {
		if (this.engine) return;
		this.engine = new SnowEngine(
			this.settings,
			this.snowmen,
			() => this.scheduleSave(),
			this.interactive,
		);
		this.engine.start();
		this.updatePause();
	}

	private stopSnow() {
		this.engine?.destroy();
		this.engine = null;
	}

	private async loadPluginData() {
		const data = (await this.loadData()) as Partial<PluginData> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...(data?.settings ?? {}) };
		this.snowmen = Array.isArray(data?.snowmen) ? data.snowmen : [];
	}

	private async savePluginData() {
		this.saveTimer = null;
		const data: PluginData = { settings: this.settings, snowmen: this.snowmen };
		await this.saveData(data);
	}

	/** Save at most once per second: settings sliders fire onChange very often. */
	private scheduleSave() {
		if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
		this.saveTimer = window.setTimeout(() => void this.savePluginData(), 1000);
	}
}
