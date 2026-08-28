# ShareShield

ShareShield is a BetterDiscord plugin that adds a local visual privacy mode for screenshots, recordings, streaming, screen sharing, and using Discord in public. It masks or anonymizes what Discord renders without editing messages, accounts, servers, channels, or Discord's stored data.

ShareShield is a privacy aid, not a security boundary. Check its coverage report before sharing a window, and assume an unverified or unsupported surface can still be visible.

## Features

- A shield control for enabling privacy mode, with a floating fallback when a safe header mount is unavailable.
- Screenshot, Full Privacy, Streaming, and Custom presets.
- Session-only aliases such as `User 01`, `Server A`, `Channel 01`, and `DM 01`.
- Configurable toggle, preset-cycle, hold-to-reveal, and panic hotkeys.
- Visual masking for identity, navigation, direct messages, message content, media, profiles, account controls, in-app notifications, invites, search, inbox, and pinned-message surfaces when the current Discord layout is recognized.
- A plugin-owned panic screen that covers the Discord window and blocks interaction behind it.
- A live coverage report that separates protected, partial, missing, unsupported, disabled, and failed surfaces.
- Reversible cleanup when the plugin is disabled.

## Presets

| Preset       | Intended visual behavior                                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Screenshot   | Anonymizes identities, avatars, servers, channels, direct messages, in-app notifications, statuses, and account details while leaving message content visible.                             |
| Full Privacy | Adds message, reply, embed, attachment, media, profile, search, inbox, and pinned-message concealment to the Screenshot protections.                                                       |
| Streaming    | Conceals identities, navigation, direct messages, in-app notifications, messages, media, invites, QR codes, profiles, activities, and account details, and shows a clear active indicator. |
| Custom       | Lets each protection category be configured separately.                                                                                                                                    |

Preset names describe policy bundles, not a guarantee that every Discord surface is recognized. The coverage report is the current source of truth.

## Installation

ShareShield requires a local Discord desktop installation with BetterDiscord. It does not support Discord in a web browser.

To build and install from this source tree:

1. Install Node.js 24.15 or newer on the Node 24 release line, or Node.js 26 or newer. Node.js 24 is used in CI.
2. Run `npm install`.
3. Run `npm run check`.
4. In Discord, open **User Settings → BetterDiscord → Plugins → Open Plugins Folder**.
5. Copy `dist/ShareShield.plugin.js` into that folder and enable ShareShield.

The distribution is a single readable CommonJS file with BetterDiscord metadata at the beginning. There is no remote loader or automatic updater.

For BetterDiscord setup and addon basics, use the [official BetterDiscord site](https://betterdiscord.app/) and [plugin structure documentation](https://docs.betterdiscord.app/plugins/introduction/structure).

## Settings

Open **User Settings → BetterDiscord → Plugins**, find ShareShield, and open its settings panel. The panel contains:

- preset and startup behavior;
- individual Custom protections;
- hotkey configuration and conflict feedback;
- control placement;
- reset controls;
- experimental capability status; and
- the current protection coverage report.

Only ShareShield configuration is persisted. Aliases, pressed-key state, panic state, coverage observations, Discord names, message content, and Discord IDs are not written to plugin storage.

## Hotkeys and temporary reveal

Hotkeys are configurable, and their current assignments are shown in settings. Conflicting bindings are rejected rather than resolved silently.

Hold-to-reveal exposes masked content only while the configured physical key chord remains held. ShareShield remasks on key release, window blur, document visibility loss, panic activation, or plugin shutdown. Panic mode has priority over every preset and over hold-to-reveal.

Avoid bindings used by Discord, the operating system, accessibility software, or streaming tools. Keyboard layouts and global operating-system shortcuts can affect which events reach Discord.

## Coverage report

Coverage is assessed per surface from the current Discord view. An enabled setting is not enough to earn a protected result.

| State               | Meaning                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| Protected           | The surface was present, recognized, and the current targets were masked successfully.                   |
| Partially protected | Some targets were masked, processing is still pending, or the route cannot cover every observed variant. |
| Not present         | The surface was not found in the current view. This says nothing about a future view.                    |
| Unsupported         | No validated masking route or optional capability is available for this client state.                    |
| Disabled            | The effective preset or Custom policy does not request that protection.                                  |
| Error               | The surface handler failed. Other surface handlers continue independently.                               |

Coverage is a point-in-time runtime observation. Discord can mount new portals, reuse virtualized list rows, or change its markup after the report is produced.

## Privacy model

ShareShield changes pixels and plugin-owned DOM presentation only. It does not alter Discord's source data. Original content can therefore remain in Discord's JavaScript objects, DOM, accessibility tree, and local caches even while it is not visibly rendered.

The plugin is designed not to access tokens, account email, passwords, cookies, authorization headers, hidden or deleted content, or stream contents. It does not intercept network APIs, send requests, add analytics, or make account actions. Session aliases exist only in memory and are cleared when the plugin stops.

The panic screen is an opaque element owned by ShareShield. It covers the Discord window; it does not cover operating-system notifications, capture-tool chrome, another application, another monitor, or frames recorded before it appeared.

## Limitations and compatibility risks

- Discord's DOM, CSS modules, React tree, and internal stores are private implementation details and can change without notice.
- A Discord update, theme, accessibility setting, experiment, localization, or another plugin can create an unrecognized variant or override visual styles.
- Visual masking does not protect against DevTools, a hostile plugin, clipboard access, assistive technology reading an original accessible label, or compromise of the Discord client.
- Native operating-system notifications are outside the Discord DOM and are unsupported. The notification surface covers recognized in-client previews only.
- Brief content exposure can be possible during client startup, before ShareShield starts, or when a new unrecognized surface appears.
- Static tests and a successful build cannot prove current live-client selector coverage. Recheck the report after Discord updates and before a sensitive share.

The optional automatic screen-share detector is currently unsupported and is not used to change Discord stream state. Manual selection of the Streaming preset remains available. A future detector should ship only after a current store is found through the official `BdApi.Webpack` API, its behavior is validated, and its subscription cleanup is tested.

BetterDiscord documents that Discord internals are subject to change in its [Webpack guide](https://docs.betterdiscord.app/plugins/concepts/webpack) and [internal module reference](https://docs.betterdiscord.app/discord/modules/). The supported BetterDiscord API is documented in the [BdApi reference](https://docs.betterdiscord.app/api/BdApi).

## Development

The project has no production npm dependencies. Webpack, ESLint, Prettier, Vitest, and jsdom are development-only tools.

| Command                 | Purpose                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build`         | Build the readable, non-minified `dist/ShareShield.plugin.js`, check its JavaScript syntax, and verify its metadata/export packaging. |
| `npm run lint`          | Run ESLint with warnings treated as failures.                                                                                         |
| `npm run test`          | Run the Vitest suite in jsdom.                                                                                                        |
| `npm run format`        | Apply Prettier to the maintained source, test, script, workflow, and configuration paths.                                             |
| `npm run format:check`  | Check formatting without changing files.                                                                                              |
| `npm run audit:privacy` | Scan runtime source and the distribution for configured forbidden patterns.                                                           |
| `npm run check`         | Run lint, tests, build, and the privacy audit in that order.                                                                          |

The privacy audit looks for token and authorization access, `document.cookie`, network APIs and interception, dynamic code execution, `child_process`, `BdApi.Net`, remote scripts, and source maps. It deliberately scans runtime source and `dist`, not its own implementation. It is a guardrail against known patterns, not proof of security, privacy, or complete behavior.

Before distributing an update, also test the built file in the current Discord stable client across guild channels, direct and group messages, threads, forums, search, inbox, pins, profiles, media, popouts, light and dark themes, zoom levels, navigation, blur/minimize behavior, panic mode, and repeated start/stop cycles. Record unsupported and untested cases instead of treating them as passing.

## Troubleshooting

### The header control is missing

Look for the floating ShareShield control. Header integration is allowed to fall back when the current header cannot be identified safely.

### A coverage row is partial, unsupported, or in error

Do not rely on that surface for a sensitive share. Close and reopen the affected Discord view, then check again. If the result persists after a Discord update, disable protection for that workflow or use panic mode until the selector route is updated and tested.

### A hotkey does not fire

Check for a conflict in ShareShield settings, Discord keybinds, operating-system shortcuts, and streaming software. Focus and visibility changes intentionally cancel hold-to-reveal.

### Discord remains visually changed after disabling the plugin

Enable and disable ShareShield once more and record any BetterDiscord console error. A normal stop is expected to remove classes, attributes, controls, overlays, listeners, observers, patches, subscriptions, timers, aliases, and temporary text changes without a reload. Restart Discord only as a recovery step, and report the cleanup failure with the ShareShield and BetterDiscord versions.

## Removal

1. Disable ShareShield in BetterDiscord's Plugins page so cleanup can run.
2. Use the reset controls first if you want to reset saved configuration.
3. Delete `ShareShield.plugin.js` from the BetterDiscord plugins folder.

BetterDiscord may retain addon configuration separately from the plugin file. Removing the file does not change Discord messages, accounts, servers, or channels.

## BetterDiscord and Discord policy

BetterDiscord is a third-party client modification, and ShareShield is not affiliated with, endorsed by, or approved by Discord or BetterDiscord. Client modifications can carry account, compatibility, and policy risk. Review the current [Discord Terms of Service](https://discord.com/terms), [BetterDiscord plugin guidelines](https://docs.betterdiscord.app/plugins/publishing/guidelines), and the policies that apply to your organization or stream before use.

A local build, passing check, or working installation does not imply official approval, guaranteed security, guaranteed privacy, or eligibility for the BetterDiscord addon directory. Directory inclusion is a separate review process.

## License

ShareShield is available under the [MIT License](LICENSE).
