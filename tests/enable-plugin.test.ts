import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import divideAndConquer from "../src/main";

/**
 * Enabling the plugin must never fail, whatever the window on screen looks like.
 *
 * On load we read `--checkbox-color` out of the DOM so we can tint the plugin/snippet
 * toggles. We used to reach for `.app-container` and assume it was there. In the main
 * window it is — but `activeDocument` points at whichever Obsidian window currently has
 * focus, and not every document it can land on has that element (a popout part-way
 * through being set up, for instance). The lookup then returned null, reading
 * `--checkbox-color` off it threw, and because Obsidian runs onLayoutReady callbacks
 * synchronously once the layout is ready (which it is when you enable a plugin from
 * Settings), the error escaped `onload()` and Obsidian told the user:
 *
 *     Failed to load plugin — Cannot read properties of null (reading 'getCssPropertyValue')
 *
 * The toggle colors are decoration. Losing them is a shrug; losing the whole plugin is
 * not. These tests walk the enable flow from the user's side to keep it that way.
 */

/** The main Obsidian window: theme variables live on `.app-container`. */
function mainWindow() {
	document.body.innerHTML = "";
	const appContainer = document.createElement("div");
	appContainer.className = "app-container";
	document.body.appendChild(appContainer);
	return document;
}

/** A popout window that has no `.app-container` — the case that used to break us. */
function popoutWindowWithoutAppContainer() {
	return document.implementation.createHTMLDocument("popout");
}

/** Pretend the current theme defines `--checkbox-color`, and report where it was read from. */
function themeDefines(checkboxColor: string) {
	return vi.spyOn(HTMLElement.prototype, "getCssPropertyValue").mockReturnValue(checkboxColor);
}

function settingsTab(id: string) {
	return {
		id,
		heading: "",
		containerEl: document.createElement("div"),
		reload: vi.fn(async () => {}),
		display: vi.fn(),
	};
}

/**
 * Enable the plugin the way a user does: from the Settings screen, with the workspace
 * already laid out. That is what makes Obsidian run our onLayoutReady callback inline,
 * so a throw in it takes the whole load down with it.
 */
function enablePluginFrom(focusedWindow: Document) {
	(globalThis as any).activeDocument = focusedWindow;

	const app = {
		plugins: {
			manifests: {},
			enabledPlugins: new Set<string>(),
			enablePluginAndSave: vi.fn(async () => {}),
			disablePluginAndSave: vi.fn(async () => {}),
			initialize: vi.fn(async () => {}),
			loadManifests: vi.fn(async () => {}),
		},
		customCss: {
			snippets: [] as string[],
			enabledSnippets: new Set<string>(),
			setCssEnabledStatus: vi.fn(),
			loadSnippets: vi.fn(async () => {}),
		},
		commands: { executeCommandById: vi.fn() },
		workspace: { onLayoutReady: (whenReady: () => void) => whenReady() },
		setting: { settingTabs: [settingsTab("community-plugins"), settingsTab("appearance")] },
	};

	const plugin = new divideAndConquer(app as any, {} as any);
	plugin.saveData = vi.fn(async () => {});
	return { plugin, finishLoading: () => plugin.onload() };
}

describe("enabling the plugin", () => {
	beforeEach(() => {
		(globalThis as any).activeDocument = document;
		document.body.innerHTML = "";
	});

	afterEach(() => {
		vi.restoreAllMocks();
		document.body.innerHTML = "";
	});

	it("picks up the theme's toggle colors from the main window", async () => {
		const obsidianWindow = mainWindow();
		const readCssVariable = themeDefines("#7f6df2");

		const { plugin, finishLoading } = enablePluginFrom(obsidianWindow);
		await finishLoading();

		expect(readCssVariable).toHaveBeenCalledWith("--checkbox-color");
		expect(readCssVariable.mock.instances[0]).toBe(obsidianWindow.querySelector(".app-container"));
		expect(plugin.enabledColor).not.toBeNull();
		expect(plugin.disabledColor).not.toBeNull();
	});

	it("still loads when the focused window has no .app-container, falling back to its body", async () => {
		const popout = popoutWindowWithoutAppContainer();
		const readCssVariable = themeDefines("#7f6df2");

		const { plugin, finishLoading } = enablePluginFrom(popout);
		await expect(finishLoading()).resolves.not.toThrow();

		expect(readCssVariable.mock.instances[0]).toBe(popout.body);
		expect(plugin.enabledColor).not.toBeNull();
		expect(plugin.disabledColor).not.toBeNull();
	});

	it("still loads when no toggle color can be found at all, and simply goes uncolored", async () => {
		themeDefines("");

		const { plugin, finishLoading } = enablePluginFrom(mainWindow());
		await expect(finishLoading()).resolves.not.toThrow();

		expect(plugin.enabledColor).toBeNull();
		expect(plugin.disabledColor).toBeNull();
	});
});
