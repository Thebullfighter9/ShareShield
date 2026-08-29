import { describe, expect, it } from "vitest";

import {
  DEFAULT_SETTINGS,
  PRESETS,
  PRESET_ORDER,
  PROTECTION_KEYS,
  SAFETY_DEFAULTS,
  SETTINGS_VERSION,
  cyclePreset,
  normalizeSettings,
  resolveProtection,
  serializeConfig,
} from "../../src/core/settings.js";

const EXPECTED_PROTECTION_KEYS = [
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
];

describe("settings protection contracts", () => {
  it("keeps every protection record on the complete canonical key set", () => {
    expect(PROTECTION_KEYS).toEqual(EXPECTED_PROTECTION_KEYS);
    expect(Object.keys(SAFETY_DEFAULTS)).toEqual(EXPECTED_PROTECTION_KEYS);

    for (const preset of PRESET_ORDER) {
      expect(Object.keys(PRESETS[preset])).toEqual(EXPECTED_PROTECTION_KEYS);
    }
  });

  it("defines conservative screenshot, full, streaming, and custom presets", () => {
    expect(PRESETS.screenshot.identities).toBe(true);
    expect(PRESETS.screenshot.accountPanel).toBe(true);
    expect(PRESETS.screenshot.roles).toBe(true);
    expect(PRESETS.screenshot.messageText).toBe(false);
    expect(PRESETS.screenshot.profiles).toBe(false);
    expect(Object.values(PRESETS.full).every(Boolean)).toBe(true);
    expect(Object.values(PRESETS.streaming).every(Boolean)).toBe(true);
    expect(Object.values(PRESETS.custom).every((value) => value === false)).toBe(true);
  });

  it("applies defaults, preset, overrides, reveal, then panic in that order", () => {
    const settings = {
      preset: "screenshot",
      customOverrides: { identities: false, messageText: true },
    };

    expect(resolveProtection(settings)).toMatchObject({
      identities: false,
      messageText: true,
      channels: true,
    });
    expect(
      Object.values(resolveProtection(settings, { reveal: true })).every((value) => !value),
    ).toBe(true);
    expect(
      Object.values(resolveProtection(settings, { reveal: true, panic: true })).every(Boolean),
    ).toBe(true);
  });

  it("returns protection flags only and never returns input-owned objects", () => {
    const resolved = resolveProtection(DEFAULT_SETTINGS);
    expect(Object.keys(resolved)).toEqual(EXPECTED_PROTECTION_KEYS);
    expect(resolved).not.toBe(PRESETS.screenshot);
    expect(resolved).not.toHaveProperty("preset");
    expect(resolved).not.toHaveProperty("panic");
    expect(resolved).not.toHaveProperty("reveal");
  });
});

describe("settings normalization and migration", () => {
  it("returns a fresh validated default for non-object input", () => {
    const normalized = normalizeSettings(null);
    expect(normalized).toEqual(DEFAULT_SETTINGS);
    expect(normalized).not.toBe(DEFAULT_SETTINGS);
    expect(normalized.customOverrides).not.toBe(DEFAULT_SETTINGS.customOverrides);
    expect(normalized.hotkeys).not.toBe(DEFAULT_SETTINGS.hotkeys);
    expect(normalized.buttonPosition).toBe("header");
  });

  it("migrates known legacy fields and discards unknown or invalid data", () => {
    const normalized = normalizeSettings({
      schemaVersion: 0,
      mode: "Full Privacy",
      protections: { identities: true, messageText: false, madeUpSurface: true },
      customOverrides: { identities: false },
      hotkeys: { toggleProtection: "shift + control + p", panic: "not-a-code" },
      buttonLocation: "topLeft",
      enabledOnStartup: true,
      experimentalScreenShareDetection: true,
      runtime: { active: true },
      aliases: { Alice: "User 01" },
    });

    expect(normalized).toEqual({
      version: SETTINGS_VERSION,
      preset: "full",
      customOverrides: { identities: false, messageText: false },
      hotkeys: {
        ...DEFAULT_SETTINGS.hotkeys,
        toggle: "Ctrl+Shift+KeyP",
      },
      buttonPosition: "top-left",
      startProtected: true,
      experimental: { screenShareDetection: true },
    });
    expect(normalized).not.toHaveProperty("runtime");
    expect(normalized).not.toHaveProperty("aliases");
  });

  it("keeps a version-one Custom configuration conservative for the new roles switch", () => {
    const settings = normalizeSettings({
      version: 1,
      preset: "custom",
      customOverrides: { identities: true },
    });

    expect(settings.customOverrides).toEqual({ identities: true });
    expect(resolveProtection(settings).roles).toBe(false);
  });

  it("supports deliberately disabled hotkeys without accepting malformed chords", () => {
    const normalized = normalizeSettings({
      hotkeys: {
        toggle: "",
        cyclePreset: "Ctrl",
        holdToReveal: "AltLeft",
        panic: "ctrl+alt+x",
      },
    });

    expect(normalized.hotkeys.toggle).toBe("");
    expect(normalized.hotkeys.cyclePreset).toBe(DEFAULT_SETTINGS.hotkeys.cyclePreset);
    expect(normalized.hotkeys.holdToReveal).toBe(DEFAULT_SETTINGS.hotkeys.holdToReveal);
    expect(normalized.hotkeys.panic).toBe("Ctrl+Alt+KeyX");
  });

  it("falls back safely when saved hotkeys use modifier keys as primary codes", () => {
    const normalized = normalizeSettings({
      hotkeys: {
        toggle: "ControlLeft",
        cyclePreset: "ShiftRight",
        holdToReveal: "AltLeft",
        panic: "MetaRight",
      },
    });

    expect(normalized.hotkeys).toEqual(DEFAULT_SETTINGS.hotkeys);
  });

  it("serializes configuration only as detached JSON-compatible data", () => {
    const serialized = serializeConfig({
      preset: "streaming",
      customOverrides: { links: false },
      startProtected: true,
      active: true,
      reveal: true,
      panic: true,
      aliasSession: { secret: "Alice" },
    });

    expect(Object.keys(serialized)).toEqual([
      "version",
      "preset",
      "customOverrides",
      "hotkeys",
      "buttonPosition",
      "startProtected",
      "experimental",
    ]);
    expect(serialized).not.toHaveProperty("active");
    expect(serialized).not.toHaveProperty("reveal");
    expect(serialized).not.toHaveProperty("panic");
    expect(serialized).not.toHaveProperty("aliasSession");
    expect(JSON.parse(JSON.stringify(serialized))).toEqual(serialized);

    serialized.customOverrides.links = true;
    expect(normalizeSettings({ customOverrides: { links: false } }).customOverrides.links).toBe(
      false,
    );
  });
});

describe("preset cycling", () => {
  it("cycles deterministically in both directions and wraps", () => {
    expect(cyclePreset("screenshot")).toBe("full");
    expect(cyclePreset("custom")).toBe("screenshot");
    expect(cyclePreset("screenshot", -1)).toBe("custom");
    expect(cyclePreset("stream", 2)).toBe("screenshot");
    expect(cyclePreset("invalid", 0)).toBe("screenshot");
  });
});
