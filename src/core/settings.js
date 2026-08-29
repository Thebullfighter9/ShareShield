import { normalizeHotkey } from "./hotkeys.js";

export const SETTINGS_VERSION = 2;

export const PROTECTION_KEYS = Object.freeze([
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
  "messageText",
  "replies",
  "embeds",
  "links",
  "images",
  "videos",
  "gifs",
  "stickers",
  "attachments",
  "filenames",
  "invites",
  "qrCodes",
  "searchResults",
  "inboxPreviews",
  "pinnedPreviews",
]);

const PROTECTION_KEY_SET = new Set(PROTECTION_KEYS);

function protectionRecord(value = false) {
  return Object.fromEntries(PROTECTION_KEYS.map((key) => [key, value]));
}

function freezeRecord(record) {
  return Object.freeze({ ...record });
}

export const SAFETY_DEFAULTS = freezeRecord(protectionRecord(false));

const screenshotPreset = {
  ...SAFETY_DEFAULTS,
  identities: true,
  avatars: true,
  servers: true,
  serverIcons: true,
  categories: true,
  channels: true,
  directMessages: true,
  notifications: true,
  activities: true,
  roles: true,
  connectedAccounts: true,
  accountPanel: true,
};

export const PRESET_ORDER = Object.freeze(["screenshot", "full", "streaming", "custom"]);

export const PRESETS = Object.freeze({
  screenshot: freezeRecord(screenshotPreset),
  full: freezeRecord(protectionRecord(true)),
  streaming: freezeRecord(protectionRecord(true)),
  custom: freezeRecord(SAFETY_DEFAULTS),
});

const DEFAULT_HOTKEYS = Object.freeze({
  toggle: "Ctrl+Alt+KeyP",
  cyclePreset: "Ctrl+Alt+BracketRight",
  holdToReveal: "Alt+Backquote",
  panic: "Ctrl+Alt+KeyX",
});

const BUTTON_POSITIONS = Object.freeze([
  "bottom-right",
  "bottom-left",
  "top-right",
  "top-left",
  "header",
]);
const BUTTON_POSITION_SET = new Set(BUTTON_POSITIONS);

export const DEFAULT_SETTINGS = Object.freeze({
  version: SETTINGS_VERSION,
  preset: "screenshot",
  customOverrides: Object.freeze({}),
  hotkeys: DEFAULT_HOTKEYS,
  buttonPosition: "header",
  startProtected: false,
  experimental: Object.freeze({
    screenShareDetection: false,
  }),
});

const PRESET_ALIASES = Object.freeze({
  screenshot: "screenshot",
  full: "full",
  "full privacy": "full",
  "full-privacy": "full",
  fullprivacy: "full",
  privacy: "full",
  streaming: "streaming",
  stream: "streaming",
  custom: "custom",
});

const BUTTON_POSITION_ALIASES = Object.freeze({
  bottomright: "bottom-right",
  bottomleft: "bottom-left",
  topright: "top-right",
  topleft: "top-left",
});

const LEGACY_HOTKEY_KEYS = Object.freeze({
  toggle: ["toggle", "toggleProtection"],
  cyclePreset: ["cyclePreset", "cycle"],
  holdToReveal: ["holdToReveal", "reveal"],
  panic: ["panic", "panicMode"],
});

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizePreset(value) {
  if (typeof value !== "string") return DEFAULT_SETTINGS.preset;
  return PRESET_ALIASES[value.trim().toLowerCase()] ?? DEFAULT_SETTINGS.preset;
}

function normalizeButtonPosition(value) {
  if (typeof value !== "string") return DEFAULT_SETTINGS.buttonPosition;

  const normalized = value.trim().toLowerCase();
  if (BUTTON_POSITION_SET.has(normalized)) return normalized;
  return BUTTON_POSITION_ALIASES[normalized] ?? DEFAULT_SETTINGS.buttonPosition;
}

function firstDefined(record, keys) {
  for (const key of keys) {
    if (record[key] !== undefined) return record[key];
  }
  return undefined;
}

function normalizeConfiguredHotkey(value, fallback) {
  if (typeof value !== "string") return fallback;
  if (value.trim() === "") return "";
  return normalizeHotkey(value) ?? fallback;
}

function normalizeHotkeys(source) {
  const nested = isRecord(source.hotkeys) ? source.hotkeys : {};
  const result = {};

  for (const [action, aliases] of Object.entries(LEGACY_HOTKEY_KEYS)) {
    const nestedValue = firstDefined(nested, aliases);
    const legacyValue = firstDefined(
      source,
      aliases.map((key) => `${key}Hotkey`),
    );
    result[action] = normalizeConfiguredHotkey(
      nestedValue ?? legacyValue,
      DEFAULT_SETTINGS.hotkeys[action],
    );
  }

  return result;
}

function normalizeCustomOverrides(source) {
  const result = {};

  // Early versions could store protection switches directly on the settings object.
  for (const key of PROTECTION_KEYS) {
    if (typeof source[key] === "boolean") result[key] = source[key];
  }

  const candidates = [
    source.custom,
    source.protection,
    source.protections,
    source.protectionOverrides,
    source.customOverrides,
  ];
  for (const candidate of candidates) {
    if (!isRecord(candidate)) continue;
    for (const key of PROTECTION_KEYS) {
      if (typeof candidate[key] === "boolean") result[key] = candidate[key];
    }
  }

  return result;
}

function normalizeExperimental(source) {
  const nested = isRecord(source.experimental) ? source.experimental : {};
  const legacy = source.experimentalScreenShareDetection ?? source.detectScreenShare;

  return {
    screenShareDetection:
      typeof nested.screenShareDetection === "boolean"
        ? nested.screenShareDetection
        : typeof legacy === "boolean"
          ? legacy
          : DEFAULT_SETTINGS.experimental.screenShareDetection,
  };
}

/**
 * Validates current settings and migrates known legacy shapes into a fresh,
 * configuration-only object. Unknown fields are intentionally discarded.
 */
export function normalizeSettings(value) {
  const source = isRecord(value) ? value : {};
  const legacyStartProtected = source.enabledOnStartup ?? source.startEnabled;

  return {
    version: SETTINGS_VERSION,
    preset: normalizePreset(source.preset ?? source.mode),
    customOverrides: normalizeCustomOverrides(source),
    hotkeys: normalizeHotkeys(source),
    buttonPosition: normalizeButtonPosition(source.buttonPosition ?? source.buttonLocation),
    startProtected:
      typeof source.startProtected === "boolean"
        ? source.startProtected
        : typeof legacyStartProtected === "boolean"
          ? legacyStartProtected
          : DEFAULT_SETTINGS.startProtected,
    experimental: normalizeExperimental(source),
  };
}

/**
 * Resolves only protection flags. Runtime state such as whether the plugin is
 * currently active is deliberately owned by the caller.
 */
export function resolveProtection(settings, { reveal = false, panic = false } = {}) {
  const normalized = normalizeSettings(settings);
  const resolved = {
    ...SAFETY_DEFAULTS,
    ...PRESETS[normalized.preset],
  };

  for (const [key, enabled] of Object.entries(normalized.customOverrides)) {
    if (PROTECTION_KEY_SET.has(key)) resolved[key] = enabled;
  }

  if (reveal) {
    for (const key of PROTECTION_KEYS) resolved[key] = false;
  }

  if (panic) {
    for (const key of PROTECTION_KEYS) resolved[key] = true;
  }

  return resolved;
}

export function cyclePreset(currentPreset, direction = 1) {
  const normalized = normalizePreset(currentPreset);
  const currentIndex = PRESET_ORDER.indexOf(normalized);
  const integerDirection = Number.isFinite(direction) ? Math.trunc(direction) : 1;
  const offset =
    ((integerDirection % PRESET_ORDER.length) + PRESET_ORDER.length) % PRESET_ORDER.length;

  return PRESET_ORDER[(currentIndex + offset) % PRESET_ORDER.length];
}

/** Returns a JSON-compatible object containing persistent configuration only. */
export function serializeConfig(settings) {
  const normalized = normalizeSettings(settings);

  return {
    version: normalized.version,
    preset: normalized.preset,
    customOverrides: { ...normalized.customOverrides },
    hotkeys: { ...normalized.hotkeys },
    buttonPosition: normalized.buttonPosition,
    startProtected: normalized.startProtected,
    experimental: { ...normalized.experimental },
  };
}
