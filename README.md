# ShareShield

ShareShield is a BetterDiscord privacy add-on for screenshots, recordings, streams, and screen sharing. It replaces sensitive details with clean local masks without editing anything in Discord.

## Highlights

- A compact shield control beside Discord's Inbox and Help buttons, with movable corner fallbacks.
- One-click Screenshot, Full Privacy, and Streaming modes.
- Session aliases such as `User 01`, `Server A`, `Channel 01`, and `DM 01`.
- Separate controls for names, avatars, roles, servers, channels, DMs, search, messages, media, profiles, notifications, invites, and account details.
- Hold-to-reveal for quick checks and a panic screen for instant cover.
- Custom hotkeys, startup behavior, button position, and a live coverage view.
- Full cleanup when the add-on is disabled.

## Modes

| Mode         | What it does                                                                                                                |
| ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Screenshot   | Hides names, avatars, servers, channels, DMs, notifications, statuses, and account details while leaving messages readable. |
| Full Privacy | Adds messages, replies, embeds, attachments, media, profiles, search, inbox, and pins.                                      |
| Streaming    | Turns on every visual mask and adds a clear streaming indicator.                                                            |
| Custom       | Lets you choose each mask individually.                                                                                     |

## Quick controls

Click the shield to turn the current mode on or off. Open the arrow beside it to switch straight to Screenshot, Full Privacy, or Streaming mode, or to cover Discord with the panic screen.

Use Streaming mode before sharing or recording Discord. While hold-to-reveal is pressed, the control and streaming indicator clearly show that content is visible.

## Settings

Open ShareShield from BetterDiscord's Plugins page to change:

- the active mode and individual masks;
- the shield position and startup behavior;
- toggle, mode-cycle, reveal, and panic hotkeys;
- session aliases and reset options; and
- the current masking coverage for each Discord surface.

Changing an individual mask creates a Custom override. Use **Use preset values** to return to the selected mode's defaults.

## Privacy

All masking happens inside the Discord window. ShareShield does not edit messages, accounts, servers, channels, or Discord settings. It does not send requests, collect analytics, or save names, messages, IDs, or aliases. Only the add-on's settings are stored.

## Hotkeys

Hotkeys use physical key codes, such as `Ctrl+Alt+KeyP` or `Alt+Backquote`. Conflicting ShareShield bindings are rejected. Reveal ends as soon as the key is released, Discord loses focus, the window becomes hidden, panic mode starts, or the add-on stops.

## Troubleshooting

- If the titlebar control is unavailable, ShareShield uses the corner selected in settings.
- If a surface is not masked, open ShareShield settings and check its coverage row.
- If a hotkey does not respond, check Discord, Windows, accessibility, and streaming-tool shortcuts for the same binding.
- Disabling the add-on removes its masks, controls, indicators, listeners, and session aliases without changing Discord data.

## Removal

Disable ShareShield from BetterDiscord's Plugins page, then delete `ShareShield.plugin.js` from the BetterDiscord plugins folder. Use the reset button first if you also want to clear saved ShareShield settings.

## License

ShareShield is available under the [MIT License](LICENSE).
