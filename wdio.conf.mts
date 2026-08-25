import * as path from "node:path";

/**
 * End-to-end tests run the real Obsidian app against a throwaway vault (see
 * `tests/e2e/vaults/simple`) with this plugin installed from `dist/`, so run
 * `npm run build:production` before `npm run test:e2e`.
 *
 * Obsidian ships as two separately-versioned parts: the "app" (the JavaScript
 * bundle, which auto-updates) and the "installer" (the Electron binary, which
 * does not). `browserVersion` picks the app; `installerVersion` picks the
 * binary. See https://jesse-r-s-hines.github.io/wdio-obsidian-service/
 */

const cacheDir = path.resolve(".obsidian-cache");

/**
 * [appVersion, installerVersion] pairs to test against. Obsidian 1.13 rebuilt
 * the settings UI — tabs render from definitions and CSS snippets moved to
 * their own sub-page — so 1.12 and 1.13 exercise genuinely different code paths
 * in `addControls`. Versions must be exact: "1.12" is not resolvable.
 *
 * Override with OBSIDIAN_VERSIONS, e.g.
 *   OBSIDIAN_VERSIONS="latest" npm run test:e2e
 *   OBSIDIAN_VERSIONS="1.12.7/1.12.7 latest" npm run test:e2e
 */
const defaultVersions = ["1.12.7", "1.13.7"];
const versions = (process.env.OBSIDIAN_VERSIONS ?? defaultVersions.join(" "))
	.split(/\s+/)
	.filter(Boolean)
	.map((spec) => {
		const [appVersion, installerVersion = "latest"] = spec.split("/");
		return {appVersion, installerVersion};
	});

export const config: WebdriverIO.Config = {
	runner: "local",
	framework: "mocha",
	specs: ["./tests/e2e/specs/**/*.e2e.ts"],

	// One Obsidian instance per version, in parallel.
	maxInstances: versions.length,

	capabilities: versions.map(({appVersion, installerVersion}) => ({
		browserName: "obsidian",
		browserVersion: appVersion,
		"wdio:obsidianOptions": {
			installerVersion,
			// The built plugin, not the repo root — esbuild writes main.js and
			// `copy-over` puts manifest.json and styles.css alongside it.
			plugins: ["./dist"],
			vault: "./tests/e2e/vaults/simple",
		},
	})),

	services: ["obsidian"],
	reporters: ["obsidian"],

	// Downloaded Obsidian versions live here so CI can cache them.
	cacheDir,

	mochaOpts: {
		ui: "bdd",
		timeout: 90_000,
	},

	// Booting two Obsidians at once on a loaded machine can leave a command
	// waiting well past WebdriverIO's default 120s.
	connectionRetryTimeout: 240_000,

	logLevel: "warn",
};
