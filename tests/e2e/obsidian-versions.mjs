/**
 * The Obsidian versions the end-to-end tests run against - the single source of
 * truth for both `wdio.conf.mts` and `scripts/verify-version-coverage.mjs`.
 *
 * Plain JavaScript so the verification script, which runs on bare node, can
 * import it without a TypeScript loader.
 */

/**
 * Obsidian ships as two separately-versioned parts: the "app" (the JavaScript
 * bundle, which auto-updates) and the "installer" (the Electron binary, which
 * does not). A spec is `appVersion` or `appVersion/installerVersion`.
 *
 * 1.13 rebuilt the settings UI - tabs render from definitions and CSS snippets
 * moved to their own sub-page - so 1.12 and 1.13 exercise genuinely different
 * code paths in `addControls`. `npm run test:e2e:verify` proves that both are
 * still covered. Versions must be exact: "1.12" is not resolvable.
 *
 * 1.0.3 guards the floor declared by `minAppVersion` in `manifest.json`. It is
 * as low as this suite can go: wdio-obsidian-service hard-codes
 * `minSupportedObsidianVersion = "1.0.3"` and throws before launching anything
 * older, so the plugin may well work further back - we simply cannot show it.
 *
 * @type {readonly string[]}
 */
export const DEFAULT_OBSIDIAN_VERSIONS = ["1.0.3", "1.12.7", "1.13.7"];

/**
 * The release that moved CSS snippets onto their own settings sub-page and
 * started rendering tabs from definitions instead of `display()`. Everything
 * older takes the other path through `addControls`.
 */
export const SETTINGS_SUB_PAGE_VERSION = "1.13.0";

/**
 * Compares concrete dotted versions, e.g. `isAtLeast("1.2.8", "1.13.0")` is
 * false. Throws on anything that is not a real version number ("latest"), since
 * a caller asking about ordering cannot do anything useful with those.
 *
 * @param {string} version
 * @param {string} minimum
 * @returns {boolean}
 */
export function isAtLeast(version, minimum) {
	const parse = (value) => {
		const match = /^(\d+)\.(\d+)\.(\d+)/.exec(value);
		if (!match) {
			throw new Error(`Not a concrete Obsidian version: "${value}"`);
		}
		return match.slice(1, 4).map(Number);
	};

	const actual = parse(version);
	const floor = parse(minimum);
	for (let i = 0; i < 3; i++) {
		if (actual[i] !== floor[i]) {
			return actual[i] > floor[i];
		}
	}
	return true;
}

/**
 * The versions to test, honouring the OBSIDIAN_VERSIONS override, e.g.
 *   OBSIDIAN_VERSIONS="latest" npm run test:e2e
 *   OBSIDIAN_VERSIONS="1.12.7/1.12.7 latest" npm run test:e2e
 *
 * @returns {{appVersion: string, installerVersion: string}[]}
 */
export function obsidianVersions() {
	const specs = process.env.OBSIDIAN_VERSIONS ?? DEFAULT_OBSIDIAN_VERSIONS.join(" ");
	return specs
		.split(/\s+/)
		.filter(Boolean)
		.map((spec) => {
			const [appVersion, installerVersion = "latest"] = spec.split("/");
			return {appVersion, installerVersion};
		});
}
