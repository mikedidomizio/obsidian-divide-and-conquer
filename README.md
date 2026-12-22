# Divide and Conquer

![Total Downloads](https://img.shields.io/github/downloads/mikedidomizio/obsidian-divide-and-conquer/total?label=Total%20Downloads&style=plastic)
![Latest Release](https://img.shields.io/github/v/release/mikedidomizio/obsidian-divide-and-conquer?label=Latest%20Release&style=plastic)
[![Obsidian Plugin Audit](https://img.shields.io/endpoint?url=https%3A%2F%2Fapi.obsidianpluginaudit.com%2Fbadge%2Fobsidian-divide-and-conquer%2Flatest.json%3FcacheSeconds=60&style=plastic)](https://obsidianpluginaudit.com/audit/obsidian-divide-and-conquer/latest)
[![Changelog](https://img.shields.io/badge/changelog-click%20here-FFE800?style=plastic)](Changelog.md)

An [Obsidian](https://obsidian.md/) plugin that provides commands for bulk
enabling/disabling of plugins and CSS Snippets. This allows you to quickly
find which plugins are causing bugs or performance problems.
![DAC Snippet Demo](./assets/readme-intro.gif)

## How this helps with Debugging
You have a problem with Obsidian and have confirmed that the issue goes away
when enabling safe mode. Now, you have to narrow down which plugin misbehaves.
The most efficient method for doing so is called "bisecting", meaning that you
disable half of the plugins, and depending on whether the issue still occurs or
not, you can rule out one half of plugins.

Even though that process is the quickest method of finding the culprit-plugin,
it is still quite cumbersome for power users who have 40, 50 or more plugins.
*Divide & Conquer* provides some useful commands for bulk disabling/enabling of
plugins, to make the power user's life easier.

## Commands Added
The same set of commands is available for both **Plugins** and **CSS Snippets**.

### Bulk enable / disable
- **Enable All** - enable everything, *including* excluded items
- **Enable All Except Excluded** - enable everything that isn't on your
 exclusion list
- **Disable All** - disable everything, *including* excluded items
- **Disable All Except Excluded** - disable everything that isn't on your
 exclusion list

### Bisecting
You can bisect in either direction, depending on which state reproduces your
issue:
- **Bisect Start (Disable)** - the classic direction. Everything starts
 enabled and DAC disables half. Use this when the problem is present with
 everything on.
- **Bisect Start (Enable)** - the reverse direction. Everything starts
 disabled and DAC enables half of the disabled items. Use this when the
 problem is absent with everything off and you want to enable your way
 toward the culprit.
- **Bisect Yes** - issue is still present with the currently enabled half;
 keep narrowing this side
- **Bisect No** - issue is not present with the currently enabled half;
 eliminate that side and keep narrowing the remaining candidates
- **Bisect Reset** - put everything back the way it was before the bisect
 started. Available while a bisect is running and after it has found a
 culprit, as a button and as a command.

When only one possibility remains, DAC shows:
`The plugin possibly causing issues is: ...`
(or `CSS snippet` in snippet mode), then shows `Start` again alongside
`Reset`.

(Note that to be able to fulfill its duty, this plugin will never disable
itself. The Hot Reload Plugin will also never be disabled, to avoid
interference for developers — this holds even for "Disable All".)

## Settings
The plugin/snippet exclusion is
[regex](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_Expressions)
enabled, and you can exclude by author or description as well (e.g. 'command
palette' to exclude any plugins that modify the command palette)
![DAC Settings Demo](https://user-images.githubusercontent.com/31261158/201551906-d6b732f5-66db-4747-9349-3efcb7aad3e9.gif)

## Installation
The plugin is available via Obsidian's Community Plugin Browser:
`Settings` → `Community Plugins` → `Browse` → Search for
*"Divide & Conquer"*.

## Development
Please refer to the [Contributing Guide](CONTRIBUTING.md) if you want to
contribute to the project or set up a development environment.

## Bugs
- Occasionally, for one reason or another (like updating plugins) a refresh
  won't be triggered by obsidian and the buttons may disappear. Clicking on
  the community plugins tab (or appearance if you're in snippets) triggers the
  refresh and the buttons reappear. You can also close and reoppen settings.

## Credits
- Currently maintained by [mikedidomizio](https://github.com/mikedidomizio)
- Originally created by [chrisgrieser](https://github.com/chrisgrieser/) aka
pseudometa, previously maintained by
[geoffreysflaminglasersword](https://github.com/geoffreysflaminglasersword).
