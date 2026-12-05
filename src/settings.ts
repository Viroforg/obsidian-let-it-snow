import { App, Platform, PluginSettingTab, SettingDefinitionItem } from "obsidian";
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
	/** Cap the animation at 30 fps and pause it while Obsidian is not focused */
	powerSaving: boolean;
}

type SettingKey = keyof LetItSnowSettings;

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
	powerSaving: false,
};

const px = (v: number) => `${v} px`;

/**
 * Settings tab built with the declarative settings API (Obsidian 1.13+):
 * Obsidian renders the controls itself and indexes them for settings search.
 */
export class LetItSnowSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: LetItSnowPlugin) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem<SettingKey>[] {
		return [
			{
				name: "Enable snow",
				control: { type: "toggle", key: "enabled" },
			},
			{
				type: "group",
				heading: "Snowfall",
				items: [
					{
						name: "Snowfall density",
						desc: "Number of snowflakes per 1000px of window width.",
						control: { type: "slider", key: "density", min: 5, max: 200, step: 5 },
					},
					{
						name: "Visibility",
						desc: "Overall opacity of the snow.",
						aliases: ["opacity", "transparency"],
						control: {
							type: "slider",
							key: "opacity",
							min: 0.05,
							max: 1,
							step: 0.05,
							displayFormat: (v) => `${Math.round(v * 100)}%`,
						},
					},
					{
						name: "Wind",
						desc: "Negative values blow to the left.",
						control: {
							type: "slider",
							key: "wind",
							min: -60,
							max: 60,
							step: 1,
							displayFormat: (v) => `${v} px/s`,
						},
					},
				],
			},
			{
				type: "group",
				heading: "Snow layer",
				items: [
					{
						name: "Snow depth",
						desc: "Maximum height of the snow at the bottom of the window.",
						control: {
							type: "slider",
							key: "maxDepth",
							min: 2,
							max: 60,
							step: 1,
							displayFormat: px,
						},
					},
					{
						name: "Accumulation speed",
						desc: "How fast snow piles up at the bottom.",
						control: {
							type: "slider",
							key: "accumulation",
							min: 0.1,
							max: 10,
							step: 0.1,
							displayFormat: (v) => `×${v}`,
						},
					},
				],
			},
			{
				type: "group",
				heading: "Interaction",
				// Sweeping and snowmen are desktop only
				visible: () => !Platform.isMobile,
				items: [
					{
						name: "Sweep with cursor",
						desc: "Move the cursor through the snow to scatter it.",
						control: { type: "toggle", key: "sweep" },
					},
					{
						name: "Shovel size",
						control: {
							type: "slider",
							key: "sweepRadius",
							min: 8,
							max: 80,
							step: 2,
							displayFormat: px,
							disabled: () => !this.plugin.settings.sweep,
						},
					},
					{
						name: "Snowman key",
						desc:
							"Hold it and drag along the snow to roll a snowball. " +
							"Release it over another snowball to stack it on top. " +
							"Key + right-click on a snowman knocks it down.",
						aliases: ["modifier", "snowball"],
						control: {
							type: "dropdown",
							key: "modifier",
							options: { alt: "Alt", shift: "Shift", ctrl: "Ctrl" },
						},
					},
				],
			},
			{
				type: "group",
				heading: "Performance",
				// Mobile always runs in power saving mode
				visible: () => !Platform.isMobile,
				items: [
					{
						name: "Power saving",
						desc:
							"Limits the animation to 30 frames per second and pauses it " +
							"while the Obsidian window is not focused.",
						aliases: ["battery", "energy", "fps", "performance"],
						control: { type: "toggle", key: "powerSaving" },
					},
				],
			},
		];
	}

	getControlValue(key: string): unknown {
		return this.plugin.settings[key as SettingKey];
	}

	// Overridden so settings are saved together with snowmen (see main.ts)
	// and applied to the running animation immediately.
	setControlValue(key: string, value: unknown): void {
		if (key === "enabled") {
			this.plugin.setEnabled(value as boolean);
		} else {
			Object.assign(this.plugin.settings, { [key]: value });
			this.plugin.applySettings();
		}
		if (key === "sweep") this.refreshDomState();
	}
}
