import {browser, expect} from "@wdio/globals";

/**
 * This plugin is built almost entirely on Obsidian internals that are not in
 * the public API and carry no compatibility promise. `manifest.json` claims a
 * `minAppVersion`, and the only thing standing behind that claim is that the
 * oldest pinned version in `tests/e2e/obsidian-versions.mjs` still has every
 * member listed here.
 *
 * If this fails on the oldest pin, the floor has moved: find the release that
 * introduced the missing member and raise `minAppVersion` to it.
 */
const REQUIRED = [
	["app.plugins.manifests", "object"],
	["app.plugins.enabledPlugins", "object"],
	["app.plugins.enablePluginAndSave", "function"],
	["app.plugins.disablePluginAndSave", "function"],
	["app.plugins.initialize", "function"],
	["app.plugins.loadManifests", "function"],
	["app.plugins.requestSaveConfig", "function"],
	["app.commands.executeCommandById", "function"],
	["app.customCss.snippets", "object"],
	["app.customCss.enabledSnippets", "object"],
	["app.customCss.setCssEnabledStatus", "function"],
	["app.customCss.loadSnippets", "function"],
	["app.setting.settingTabs", "object"],
	["app.setting.open", "function"],
	["app.setting.close", "function"],
	["app.setting.openTabById", "function"],
] as const;

describe("the undocumented Obsidian internals this plugin needs", function() {
	it("are all present in this version", async function() {
		const actual = await browser.executeObsidian(({app}, paths) => {
			const root = {app} as Record<string, unknown>;
			return paths.map((path) => {
				const value = path.split(".").reduce<unknown>(
					(node, key) => (node as Record<string, unknown> | undefined)?.[key],
					root,
				);
				return `${path}: ${value === null ? "null" : typeof value}`;
			});
		}, REQUIRED.map(([path]) => path));

		expect(actual).toEqual(REQUIRED.map(([path, type]) => `${path}: ${type}`));
	});
});
