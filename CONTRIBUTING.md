# Contributing to the Project

Contributions are welcome!
Preferably open an issue before working on a contribution,
to make sure your work is aligned with the project goals.

## Development
- Clone the repository, run `npm install` to install dependencies
- Run `npm run dev` to start the development environment with hot reload

- `npm run lint` - run all configured lint checks.
- `npm run lint:fix` - run all configured lint checks and apply available auto-fixes.
- `npm run test` - run the unit tests.
- `npm run test:e2e` - run the end-to-end tests in real Obsidian builds.
- `npm run test:e2e:verify` - prove the end-to-end tests really cover every
  pinned Obsidian version.
- `npm run test:e2e:headless` - the same end-to-end tests with no windows on
  screen. Linux only; see below.

### Testing your changes within a vault

> [!NOTE]
> It's recommended you use a test vault for development, to avoid accidentally
> breaking your main vault.

- To test the plugin within an Obsidian vault, you can use `npm run dev`
  to start the development environment with hot reload.
- Symlink the plugin directory into your vault's plugins directory
- Install the [hot-reload](https://github.com/pjeby/hot-reload) plugin
  in your test vault which will show your changes immediately in the vault
  without needing to restart Obsidian or toggle the plugin off and on.

## Testing
Testing is imperative for a project like this,
to ensure that the plugin works as expected and to prevent regressions.
Tests are located in the `tests` directory, and are run with `npm test`.

Your change will require tests if it adds new behavior or changes existing behavior.

- `tests/bisect.test.ts` covers the bisect user flow
  (`Start`, `Yes`, `No`, `Enable All`) for plugins and CSS snippets.
- `tests/util.test.ts` covers utility behavior and UI-adjacent helper logic.
- Prefer user-visible test names that read like user action and outcomes.

### End-to-end tests

The unit tests run against a mocked Obsidian, which cannot tell us whether the
plugin still works in a *real* Obsidian - and this plugin lives on undocumented
APIs that Obsidian changes between releases. The end-to-end tests fill that gap:
they launch the real desktop app via
[wdio-obsidian-service](https://jesse-r-s-hines.github.io/wdio-obsidian-service/),
install the built plugin into a throwaway vault, and drive it.

```sh
npm run test:e2e
```

That builds `dist/` first, then downloads and runs each pinned Obsidian version.
The first run downloads a few hundred MB into `.obsidian-cache/` (gitignored);
later runs reuse it.

- `tests/e2e/obsidian-versions.mjs` pins the versions under test - the one
  place to change them, shared by `wdio.conf.mts`, the verification script
  below, and the CI cache key. Three are pinned: the oldest version the
  plugin supports, plus one 1.12 and one 1.13, because 1.13 rebuilt the
  settings UI - tabs render from definitions rather than `display()`, and CSS
  snippets moved onto their own sub-page - so the pins take different paths
  through `addControls`. `SETTINGS_SUB_PAGE_VERSION` in the same file names
  that dividing line, and the specs branch on it rather than on literal
  version numbers. Versions must be exact; `"1.12"` will not resolve.
- The floor pin guards the `minAppVersion` in `manifest.json`, and 1.0.3 is as
  low as this suite goes: wdio-obsidian-service hard-codes
  `minSupportedObsidianVersion = "1.0.3"` and throws before it downloads
  anything older. The plugin may well work further back - the releases before
  2.2.1 declared 0.13.19 - but that is an untested claim, so the manifest only
  promises what the suite can demonstrate.

  If you raise `minAppVersion`, move this pin with it, and check the new floor
  is downloadable first: roughly half of Obsidian's patch releases were
  Insiders betas published only as asar archives behind an Obsidian login, and
  obsidian-launcher cannot fetch those unattended.

  `minAppVersion` only gates installing and updating from the community
  browser; it does not stop an already-enabled plugin from loading. So it
  cannot be tested by asserting that an older Obsidian rejects the plugin -
  the pin is there to prove the version we advertise genuinely works.
- To run against something else without editing that file:
  `OBSIDIAN_VERSIONS="latest" npm run test:e2e`, or pin the Electron installer
  too with `OBSIDIAN_VERSIONS="1.12.7/1.12.7"`.
- `tests/e2e/vaults/simple` is the fixture vault: four inert plugins and four
  CSS snippets for the bulk commands and bisect to act on.
- `tests/e2e/specs/helpers.ts` resets that vault between tests. It also excludes
  wdio-obsidian-service's own helper plugins from Divide and Conquer's bulk
  operations, so a "disable all" does not switch off the test harness.
- `tests/e2e/specs/undocumented-api.e2e.ts` lists every Obsidian internal the
  plugin reaches for and asserts each one exists. Almost nothing this plugin
  does is in the public API, so that list is what `minAppVersion` really rests
  on - if it fails on the oldest pin, the floor has moved and the manifest
  needs to move with it.

#### Running without windows on screen

`npm run test:e2e` puts real Obsidian windows on your screen and takes focus
while it drives them. `npm run test:e2e:headless` runs the suite on a virtual
display instead, and `npm run test:e2e:verify:headless` does the same for the
version-coverage check. CI uses the former.

Both are **Linux only**, and the script says so rather than quietly falling back
to a headful run. Obsidian is an Electron app, and Electron has no headless
mode: Chromium's `--headless` switch is a browser-process feature that Electron
ignores, and hiding the window instead makes Chromium throttle the renderer
until the plugin's own timers stall and tests fail. A virtual display is the
only approach that leaves the app behaving normally, which means `xvfb-run`
(`sudo apt-get install -y xvfb`). On macOS, run the suite headful or let CI run
it.

#### Proving every version is actually covered

A suite that boots three Obsidians but only ever exercises version-agnostic
code would pass just as happily with two of them switched off, and the
reporter's version banner would not give it away. `npm run test:e2e:verify`
checks the claim directly: it breaks a version-specific hook in `src/main.ts`,
one at a time, and asserts that exactly the versions that own it fail.

```text
ok   1.0.3   pass none (baseline)
ok   1.12.7  pass none (baseline)
ok   1.13.7  pass none (baseline)
ok   1.0.3   pass break the sub-page hook (1.13.0+ only)
ok   1.12.7  pass break the sub-page hook (1.13.0+ only)
ok   1.13.7  fail break the sub-page hook (1.13.0+ only)
ok   1.0.3   fail break the display() hook (pre-1.13.0 only)
ok   1.12.7  fail break the display() hook (pre-1.13.0 only)
ok   1.13.7  pass break the display() hook (pre-1.13.0 only)
```

`openPage` is 1.13+ only - it follows the CSS snippets sub-page - and `display`
is pre-1.13 only, since 1.13 renders its own tabs through `renderTab`. The script
restores `src/main.ts` and rebuilds `dist/` afterwards, failures included. If it
ever reports that it cannot find the code it patches, the hooks have moved:
update `MUTATIONS` in `scripts/verify-version-coverage.mjs`.

## Publishing

Refer to the [Publishing Guide](PUBLISHING.md) for instructions
on how to publish a new release of the plugin.
