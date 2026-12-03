import { App, PluginSettingTab, Setting } from "obsidian";
import type LetItSnowPlugin from "./main";

export type Modifier = "alt" | "shift" | "ctrl";

export interface LetItSnowSettings {
	enabled: boolean;
	/** Snowflakes per 1000px of window width */
	density: number;
	/** Overall snow opacity, 0..1 */
	opacity: number;
	/** Maximum depth of the snow layer at the bottom, px */
	maxDepth: number;
	/** Snow accumulation speed multiplier */
	accumulation: number;
	/** Wind, px/s (negative blows left) */
	wind: number;
	/** Sweep snow away by moving the cursor through it */
	sweep: boolean;
	/** Shovel radius, px */
	sweepRadius: number;
	/** Modifier key for building snowmen */
	modifier: Modifier;
}

export const DEFAULT_SETTINGS: LetItSnowSettings = {
	enabled: true,
	density: 45,
	opacity: 0.45,
	maxDepth: 14,
	accumulation: 1,
	wind: 6,
	sweep: true,
	sweepRadius: 28,
	modifier: "alt",
};

export class LetItSnowSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: LetItSnowPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		const s = this.plugin.settings;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Enable snow")
			.addToggle((t) =>
				t.setValue(s.enabled).onChange((v) => this.plugin.setEnabled(v)),
			);

		new Setting(containerEl)
			.setName("Snowfall density")
			.setDesc("Number of snowflakes per 1000px of window width.")
			.addSlider((sl) =>
				sl
					.setLimits(5, 200, 5)
					.setValue(s.density)
					.setDynamicTooltip()
					.onChange((v) => this.patch({ density: v })),
			);

		new Setting(containerEl)
			.setName("Visibility")
			.setDesc("Overall opacity of the snow.")
			.addSlider((sl) =>
				sl
					.setLimits(0.05, 1, 0.05)
					.setValue(s.opacity)
					.setDynamicTooltip()
					.onChange((v) => this.patch({ opacity: v })),
			);

		new Setting(containerEl)
			.setName("Snow depth")
			.setDesc("Maximum height of the snow at the bottom of the window, in px.")
			.addSlider((sl) =>
				sl
					.setLimits(2, 60, 1)
					.setValue(s.maxDepth)
					.setDynamicTooltip()
					.onChange((v) => this.patch({ maxDepth: v })),
			);

		new Setting(containerEl)
			.setName("Accumulation speed")
			.setDesc("How fast snow piles up at the bottom.")
			.addSlider((sl) =>
				sl
					.setLimits(0.1, 10, 0.1)
					.setValue(s.accumulation)
					.setDynamicTooltip()
					.onChange((v) => this.patch({ accumulation: v })),
			);

		new Setting(containerEl)
			.setName("Wind")
			.setDesc("Negative values blow to the left.")
			.addSlider((sl) =>
				sl
					.setLimits(-60, 60, 1)
					.setValue(s.wind)
					.setDynamicTooltip()
					.onChange((v) => this.patch({ wind: v })),
			);

		new Setting(containerEl)
			.setName("Sweep with cursor")
			.setDesc("Move the cursor through the snow to scatter it.")
			.addToggle((t) =>
				t.setValue(s.sweep).onChange((v) => this.patch({ sweep: v })),
			);

		new Setting(containerEl)
			.setName("Shovel size")
			.addSlider((sl) =>
				sl
					.setLimits(8, 80, 2)
					.setValue(s.sweepRadius)
					.setDynamicTooltip()
					.onChange((v) => this.patch({ sweepRadius: v })),
			);

		new Setting(containerEl)
			.setName("Snowman key")
			.setDesc(
				"Hold it and drag along the snow to roll a snowball. " +
					"Release it over another snowball to stack it on top. " +
					"Key + right-click on a snowman knocks it down.",
			)
			.addDropdown((d) =>
				d
					.addOptions({ alt: "Alt", shift: "Shift", ctrl: "Ctrl" })
					.setValue(s.modifier)
					.onChange((v) => this.patch({ modifier: v as Modifier })),
			);
	}

	private patch(patch: Partial<LetItSnowSettings>) {
		Object.assign(this.plugin.settings, patch);
		this.plugin.applySettings();
	}
}
