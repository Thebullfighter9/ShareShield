import { PROTECTION_KEYS } from "../core/settings.js";

const PROTECTION_LABELS = Object.freeze({
  identities: [
    "Names and identities",
    "Usernames and display names on detected identity surfaces.",
  ],
  avatars: ["Avatars", "User avatars on detected identity and profile surfaces."],
  servers: ["Server names", "Server names in detected navigation and headers."],
  serverIcons: ["Server icons", "Server icons in detected server navigation."],
  categories: ["Category names", "Detected channel category labels."],
  channels: ["Channels, threads, and forums", "Detected channel, thread, and forum names."],
  directMessages: ["Direct messages", "Names and avatars in detected direct-message navigation."],
  notifications: ["Notification previews", "In-client notification text detected inside Discord."],
  activities: ["Activity and status", "Detected activity and presence text."],
  roles: ["Role names and badges", "Detected member-group and profile role labels."],
  connectedAccounts: ["Connected accounts", "Detected connected-account sections in profiles."],
  profiles: ["Profiles", "Profile popouts and profile dialogs."],
  accountPanel: ["Local account panel", "The local account summary and controls area."],
  messageText: ["Message text", "Visible message bodies."],
  replies: ["Replies", "Reply previews and referenced-message context."],
  embeds: ["Embeds", "Rich embed cards."],
  links: ["Links", "Visible links in detected message surfaces."],
  images: ["Images", "Message images and image previews."],
  videos: ["Videos", "Video players and previews."],
  gifs: ["GIFs", "Animated image and GIF surfaces."],
  stickers: ["Stickers", "Sticker content in messages."],
  attachments: ["Attachments", "Attachment cards and previews."],
  filenames: ["Filenames", "Visible attachment filenames."],
  invites: ["Invite cards", "Detected server and activity invitation cards."],
  qrCodes: ["QR codes", "Detected QR-code images and containers."],
  searchResults: ["Search", "Search controls, queries, prompts, and result previews."],
  inboxPreviews: ["Inbox previews", "Message previews in inbox surfaces."],
  pinnedPreviews: ["Pinned-message previews", "Message previews in pinned-message surfaces."],
});

const IDENTITY_KEYS = Object.freeze([
  "identities",
  "avatars",
  "servers",
  "serverIcons",
  "categories",
  "channels",
  "directMessages",
  "notifications",
  "activities",
  "roles",
  "connectedAccounts",
  "profiles",
  "accountPanel",
]);

const CONTENT_KEYS = Object.freeze(PROTECTION_KEYS.filter((key) => !IDENTITY_KEYS.includes(key)));

const HOTKEY_LABELS = Object.freeze({
  toggle: ["Toggle protection", "Enables or disables the selected preset."],
  cyclePreset: ["Cycle preset", "Moves through Screenshot, Full Privacy, Streaming, and Custom."],
  holdToReveal: [
    "Hold to reveal",
    "Content stays revealed only while this physical key chord is held.",
  ],
  panic: [
    "Panic mode",
    "Covers Discord with the neutral privacy screen. Panic takes priority over reveal.",
  ],
});

function Toggle({ React, checked, disabled = false, label, note, onChange }) {
  return React.createElement(
    "label",
    { className: `ss-setting-row${disabled ? " ss-setting-row--disabled" : ""}` },
    React.createElement(
      "span",
      { className: "ss-setting-row__copy" },
      React.createElement("strong", null, label),
      note ? React.createElement("span", null, note) : null,
    ),
    React.createElement("input", {
      type: "checkbox",
      checked,
      disabled,
      onChange: (event) => onChange?.(event.target.checked),
    }),
  );
}

function SelectSetting({ React, label, note, value, options, onChange }) {
  return React.createElement(
    "label",
    { className: "ss-setting-row" },
    React.createElement(
      "span",
      { className: "ss-setting-row__copy" },
      React.createElement("strong", null, label),
      note ? React.createElement("span", null, note) : null,
    ),
    React.createElement(
      "select",
      { value, onChange: (event) => onChange(event.target.value) },
      options.map(({ value: optionValue, label: optionLabel }) =>
        React.createElement("option", { key: optionValue, value: optionValue }, optionLabel),
      ),
    ),
  );
}

function KeybindSetting({ React, action, value, onCommit }) {
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => setDraft(value), [value]);
  const [label, note] = HOTKEY_LABELS[action];

  const commit = () => {
    if (!onCommit(action, draft)) setDraft(value);
  };

  return React.createElement(
    "label",
    { className: "ss-setting-row" },
    React.createElement(
      "span",
      { className: "ss-setting-row__copy" },
      React.createElement("strong", null, label),
      React.createElement("span", null, note),
    ),
    React.createElement("input", {
      className: "ss-keybind-input",
      type: "text",
      spellCheck: false,
      value: draft,
      "aria-label": `${label} keybind`,
      onChange: (event) => setDraft(event.target.value),
      onBlur: commit,
      onKeyDown: (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
          event.currentTarget.blur();
        }
      },
    }),
  );
}

function CoverageReport({ React, coverage }) {
  return React.createElement(
    "div",
    { className: "ss-coverage", role: "table", "aria-label": "Protection coverage report" },
    coverage.map((entry) =>
      React.createElement(
        "div",
        { className: "ss-coverage__row", role: "row", key: entry.id },
        React.createElement("span", { role: "cell" }, entry.label),
        React.createElement(
          "span",
          {
            role: "cell",
            className: `ss-coverage__status ss-coverage__status--${entry.statusSlug}`,
          },
          entry.status,
        ),
        React.createElement("span", { role: "cell" }, entry.detail),
      ),
    ),
  );
}

function ProtectionGroup({ React, title, keys, effective, settings, plugin }) {
  return React.createElement(
    "section",
    { className: "ss-settings-section" },
    React.createElement("h3", null, title),
    keys.map((key) => {
      const [label, note] = PROTECTION_LABELS[key];
      const hasOverride = Object.hasOwn(settings.customOverrides, key);
      return React.createElement(Toggle, {
        React,
        key,
        label: hasOverride ? `${label} (override)` : label,
        note,
        checked: Boolean(effective[key]),
        onChange: (value) => plugin.setProtectionOverride(key, value),
      });
    }),
  );
}

export function SettingsPanel({ React, plugin }) {
  const [snapshot, setSnapshot] = React.useState(() => plugin.getSnapshot());
  React.useEffect(() => plugin.subscribe(setSnapshot), [plugin]);

  const { active, coverage, effective, panic, settings } = snapshot;
  const presetOptions = [
    { value: "screenshot", label: "Screenshot" },
    { value: "full", label: "Full Privacy" },
    { value: "streaming", label: "Streaming" },
    { value: "custom", label: "Custom" },
  ];

  return React.createElement(
    "div",
    { className: "ss-settings", "data-ss-owned": "settings" },
    React.createElement(
      "div",
      { className: "ss-settings__hero" },
      React.createElement(
        "div",
        null,
        React.createElement("h2", null, "ShareShield"),
        React.createElement("p", null, "Local visual privacy controls for Discord."),
      ),
      React.createElement(
        "button",
        {
          type: "button",
          className: active ? "ss-button ss-button--danger" : "ss-button ss-button--primary",
          onClick: () => plugin.setActive(!active),
        },
        active ? "Disable protection" : "Enable protection",
      ),
    ),
    React.createElement(
      "p",
      { className: "ss-settings__warning" },
      "ShareShield changes pixels in this Discord window only. It does not change or delete Discord data, and unrecognized surfaces may remain visible.",
    ),
    React.createElement(
      "section",
      { className: "ss-settings-section" },
      React.createElement("h3", null, "Quick modes"),
      React.createElement(
        "p",
        { className: "ss-settings-section__note" },
        "Pick a mode to turn it on immediately. Use Streaming before sharing or recording Discord.",
      ),
      React.createElement(
        "div",
        { className: "ss-settings__actions" },
        React.createElement(
          "button",
          {
            type: "button",
            className: "ss-button",
            "aria-pressed": active && settings.preset === "screenshot",
            onClick: () => plugin.activatePreset("screenshot"),
          },
          "Screenshot",
        ),
        React.createElement(
          "button",
          {
            type: "button",
            className: "ss-button",
            "aria-pressed": active && settings.preset === "full",
            onClick: () => plugin.activatePreset("full"),
          },
          "Full Privacy",
        ),
        React.createElement(
          "button",
          {
            type: "button",
            className: "ss-button ss-button--primary",
            "aria-pressed": active && settings.preset === "streaming",
            onClick: () => plugin.activatePreset("streaming"),
          },
          "Start Streaming mode",
        ),
        React.createElement(
          "button",
          {
            type: "button",
            className: panic ? "ss-button ss-button--danger" : "ss-button",
            "aria-pressed": panic,
            onClick: () => plugin.setPanic(!panic),
          },
          panic ? "Exit panic screen" : "Panic screen",
        ),
      ),
    ),
    React.createElement(
      "section",
      { className: "ss-settings-section" },
      React.createElement("h3", null, "Mode"),
      React.createElement(SelectSetting, {
        React,
        label: "Preset",
        note: "Individual changes become explicit overrides and take priority over the preset.",
        value: settings.preset,
        options: presetOptions,
        onChange: (value) => plugin.setPreset(value),
      }),
      React.createElement(SelectSetting, {
        React,
        label: "Shield button position",
        note: "Header uses the Inbox and Help control group and falls back to a fixed button.",
        value: settings.buttonPosition,
        options: [
          { value: "header", label: "Header (with fallback)" },
          { value: "top-right", label: "Top right" },
          { value: "top-left", label: "Top left" },
          { value: "bottom-right", label: "Bottom right" },
          { value: "bottom-left", label: "Bottom left" },
        ],
        onChange: (value) => plugin.setButtonPosition(value),
      }),
      React.createElement(Toggle, {
        React,
        label: "Protect on startup",
        note: "Enables the selected preset whenever the plugin starts.",
        checked: settings.startProtected,
        onChange: (value) => plugin.setStartProtected(value),
      }),
      React.createElement(
        "div",
        { className: "ss-settings__actions" },
        React.createElement(
          "button",
          {
            type: "button",
            className: "ss-button",
            onClick: () => plugin.clearProtectionOverrides(),
          },
          "Use preset values",
        ),
      ),
    ),
    React.createElement(ProtectionGroup, {
      React,
      title: "Identity and navigation",
      keys: IDENTITY_KEYS,
      effective,
      settings,
      plugin,
    }),
    React.createElement(ProtectionGroup, {
      React,
      title: "Messages and content",
      keys: CONTENT_KEYS,
      effective,
      settings,
      plugin,
    }),
    React.createElement(
      "section",
      { className: "ss-settings-section" },
      React.createElement("h3", null, "Hotkeys"),
      React.createElement(
        "p",
        { className: "ss-settings-section__note" },
        "Use physical KeyboardEvent.code names, for example Ctrl+Shift+KeyP or Alt+Backquote.",
      ),
      Object.keys(HOTKEY_LABELS).map((action) =>
        React.createElement(KeybindSetting, {
          React,
          key: action,
          action,
          value: settings.hotkeys[action],
          onCommit: (hotkeyAction, value) => plugin.setHotkey(hotkeyAction, value),
        }),
      ),
    ),
    React.createElement(
      "section",
      { className: "ss-settings-section" },
      React.createElement("h3", null, "Experimental"),
      React.createElement(Toggle, {
        React,
        label: "Automatic screen-share detection",
        note: "Unsupported in this build: no reliable current Discord store has been validated. Manual Streaming mode remains available.",
        checked: false,
        disabled: true,
      }),
    ),
    React.createElement(
      "section",
      { className: "ss-settings-section" },
      React.createElement("h3", null, "Protection coverage"),
      React.createElement(
        "p",
        { className: "ss-settings-section__note" },
        "Rows aggregate related protections. Protected requires one enabled protection with exact recognized evidence; multi-protection evidence remains partial, and unknown or unrecognized candidates cannot be detected.",
      ),
      React.createElement(CoverageReport, { React, coverage }),
    ),
    React.createElement(
      "section",
      { className: "ss-settings-section" },
      React.createElement("h3", null, "Reset"),
      React.createElement(
        "div",
        { className: "ss-settings__actions" },
        React.createElement(
          "button",
          { type: "button", className: "ss-button", onClick: () => plugin.resetAliases() },
          "Regenerate session aliases",
        ),
        React.createElement(
          "button",
          {
            type: "button",
            className: "ss-button ss-button--danger",
            onClick: () => plugin.confirmResetSettings(),
          },
          "Reset all settings",
        ),
      ),
    ),
  );
}

export { PROTECTION_LABELS };
