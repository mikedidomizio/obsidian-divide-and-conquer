/**
 * The Obsidian versions the E2E tests run against - the single source of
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
 * Two things decide this list. One version has to sit either side of the
 * settings-UI rewrite (see `SETTINGS_SUB_PAGE_VERSION`), since the two eras
 * take genuinely different paths through `addControls` and
 * `npm run test:e2e:verify` proves both are still covered. And the oldest
 * entry guards the `minAppVersion` in `manifest.json` - it is also as low as
 * this suite can go, because wdio-obsidian-service hard-codes
 * `minSupportedObsidianVersion` and throws before launching anything older.
 * The plugin may well work further back; we simply cannot show it.
 *
 * Versions must be exact: a bare minor like "1.13" is not resolvable.
 *
 * @type {readonly string[]}
 */
export const DEFAULT_OBSIDIAN_VERSIONS = ["1.0.3", "1.13.7"];

/**
 * Where the settings UI changed: CSS snippets moved onto their own sub-page and
 * tabs started rendering from definitions instead of through `display()`.
 * Everything older takes the other path through `addControls`.
 *
 * The exact release is a guess. 1.12.7 has been observed on the old side and
 * 1.13.7 on the new one; nothing has pinned down which release in between
 * actually moved it, so this could belong to a late 1.12 patch instead.
 *
 * Nothing in `src/` depends on the guess - `addControls` feature-detects
 * `openPage` and `renderTab` rather than comparing versions, so it takes the
 * right path wherever the line really falls. This constant only decides what
 * the tests expect. To narrow it, add a candidate release to
 * `DEFAULT_OBSIDIAN_VERSIONS` and run `npm run test:e2e:verify`.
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
 *   OBSIDIAN_VERSIONS="1.13.7/1.13.7 latest" npm run test:e2e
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
