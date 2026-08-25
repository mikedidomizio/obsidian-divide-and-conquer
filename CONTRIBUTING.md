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

- `wdio.conf.mts` pins the versions under test. They are currently **1.12.7**
  and **1.13.7**, because 1.13 rebuilt the settings UI - tabs render from
  definitions rather than `display()`, and CSS snippets moved onto their own
  sub-page - so the two versions take different paths through `addControls`.
  Versions must be exact; `"1.12"` will not resolve.
- To run against something else without editing the config:
  `OBSIDIAN_VERSIONS="latest" npm run test:e2e`, or pin the Electron installer
  too with `OBSIDIAN_VERSIONS="1.12.7/1.12.7"`.
- `tests/e2e/vaults/simple` is the fixture vault: four inert plugins and four
  CSS snippets for the bulk commands and bisect to act on.
- `tests/e2e/specs/helpers.ts` resets that vault between tests. It also excludes
  wdio-obsidian-service's own helper plugins from Divide and Conquer's bulk
  operations, so a "disable all" does not switch off the test harness.

## Publishing

Refer to the [Publishing Guide](PUBLISHING.md) for instructions
on how to publish a new release of the plugin.
