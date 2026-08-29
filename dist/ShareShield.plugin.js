/**
 * @name ShareShield
 * @author Thebullfighter9
 * @version 1.0.2
 * @description Adds local, reversible visual privacy masks for screenshots, recordings, and screen sharing.
 */
/******/ (() => {
  // webpackBootstrap
  /******/ "use strict";
  /******/ var __webpack_modules__ = {
    /***/ "./src/core/aliases.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* harmony export */ __webpack_require__.d(__webpack_exports__, {
        /* harmony export */ xM: () => /* binding */ createAliasSession,
        /* harmony export */
      });
      /* unused harmony exports ALIAS_KINDS, AliasSession */
      const ALIAS_KINDS = Object.freeze({
        USER: "user",
        SERVER: "server",
        CHANNEL: "channel",
        DIRECT_MESSAGE: "dm",
        CATEGORY: "category",
      });

      const KIND_SET = new Set(Object.values(ALIAS_KINDS));
      const UINT_64_MASK = 0xffffffffffffffffn;
      const FNV_PRIME_64 = 0x100000001b3n;
      const FNV_OFFSET_1 = 0xcbf29ce484222325n;
      const FNV_OFFSET_2 = 0x84222325cbf29ce4n;

      function randomSalt() {
        const salt = new Uint8Array(16);
        if (globalThis.crypto?.getRandomValues) {
          globalThis.crypto.getRandomValues(salt);
          return salt;
        }

        // BetterDiscord runs in Electron, where crypto is normally available. This
        // fallback still avoids stable keys in restricted test or preview runtimes.
        let seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
        for (let index = 0; index < salt.length; index += 1) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          salt[index] = seed & 0xff;
        }
        return salt;
      }

      function copySalt(value) {
        if (value instanceof Uint8Array && value.length > 0) return new Uint8Array(value);
        if (ArrayBuffer.isView(value) && value.byteLength > 0) {
          return new Uint8Array(
            value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength),
          );
        }
        if (value instanceof ArrayBuffer && value.byteLength > 0)
          return new Uint8Array(value.slice(0));
        throw new TypeError("saltFactory must return a non-empty byte array");
      }

      function hashByte(state, byte) {
        return ((state ^ BigInt(byte)) * FNV_PRIME_64) & UINT_64_MASK;
      }

      function hashCodeUnit(state, codeUnit) {
        state = hashByte(state, codeUnit & 0xff);
        return hashByte(state, codeUnit >>> 8);
      }

      function saltedVisibleTextKey(salt, generation, kind, visibleText) {
        let first = FNV_OFFSET_1;
        let second = FNV_OFFSET_2;

        for (const byte of salt) {
          first = hashByte(first, byte);
          second = hashByte(second, byte ^ 0xa5);
        }

        for (let shift = 0; shift < 32; shift += 8) {
          const byte = (generation >>> shift) & 0xff;
          first = hashByte(first, byte);
          second = hashByte(second, byte ^ 0x5a);
        }

        first = hashByte(first, 0xff);
        second = hashByte(second, 0x00);

        for (let index = 0; index < kind.length; index += 1) {
          first = hashCodeUnit(first, kind.charCodeAt(index));
          second = hashCodeUnit(second, kind.charCodeAt(index) ^ 0x55aa);
        }

        first = hashByte(first, 0xfe);
        second = hashByte(second, 0x01);

        for (let index = 0; index < visibleText.length; index += 1) {
          const codeUnit = visibleText.charCodeAt(index);
          first = hashCodeUnit(first, codeUnit);
          second = hashCodeUnit(second, codeUnit ^ 0xa55a);
        }

        return `${first.toString(16).padStart(16, "0")}${second.toString(16).padStart(16, "0")}`;
      }

      function spreadsheetLetters(value) {
        let remaining = value;
        let result = "";

        while (remaining > 0) {
          remaining -= 1;
          result = String.fromCharCode(65 + (remaining % 26)) + result;
          remaining = Math.floor(remaining / 26);
        }

        return result;
      }

      function formatAlias(kind, value) {
        if (kind === ALIAS_KINDS.SERVER) return `Server ${spreadsheetLetters(value)}`;

        const number = String(value).padStart(2, "0");
        if (kind === ALIAS_KINDS.USER) return `User ${number}`;
        if (kind === ALIAS_KINDS.CHANNEL) return `Channel ${number}`;
        if (kind === ALIAS_KINDS.DIRECT_MESSAGE) return `DM ${number}`;
        return `Category ${number}`;
      }

      class AliasSession {
        #aliases = new Map();
        #counters = new Map();
        #generation = 0;
        #salt;
        #saltFactory;

        constructor({ saltFactory = randomSalt } = {}) {
          if (typeof saltFactory !== "function")
            throw new TypeError("saltFactory must be a function");
          this.#saltFactory = saltFactory;
          this.#salt = copySalt(this.#saltFactory());
        }

        get generation() {
          return this.#generation;
        }

        get size() {
          return this.#aliases.size;
        }

        get(kind, visibleText) {
          if (!KIND_SET.has(kind)) throw new RangeError(`Unsupported alias kind: ${String(kind)}`);
          if (typeof visibleText !== "string") {
            throw new TypeError(
              "Alias keys must be visible text strings; Discord IDs are not accepted",
            );
          }

          const key = `${kind}:${saltedVisibleTextKey(this.#salt, this.#generation, kind, visibleText)}`;
          const existing = this.#aliases.get(key);
          if (existing !== undefined) return existing;

          const next = (this.#counters.get(kind) ?? 0) + 1;
          const alias = formatAlias(kind, next);
          this.#counters.set(kind, next);
          this.#aliases.set(key, alias);
          return alias;
        }

        alias(kind, visibleText) {
          return this.get(kind, visibleText);
        }

        user(visibleText) {
          return this.get(ALIAS_KINDS.USER, visibleText);
        }

        server(visibleText) {
          return this.get(ALIAS_KINDS.SERVER, visibleText);
        }

        channel(visibleText) {
          return this.get(ALIAS_KINDS.CHANNEL, visibleText);
        }

        directMessage(visibleText) {
          return this.get(ALIAS_KINDS.DIRECT_MESSAGE, visibleText);
        }

        category(visibleText) {
          return this.get(ALIAS_KINDS.CATEGORY, visibleText);
        }

        clear() {
          this.#aliases.clear();
          this.#counters.clear();
          this.#generation = (this.#generation + 1) >>> 0;
          this.#salt = copySalt(this.#saltFactory());
        }
      }

      function createAliasSession(options) {
        return new AliasSession(options);
      }

      /***/
    },

    /***/ "./src/core/hotkeys.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* harmony export */ __webpack_require__.d(__webpack_exports__, {
        /* harmony export */ B$: () => /* binding */ findHotkeyConflicts,
        /* harmony export */ Zj: () => /* binding */ resolveHotkeyAction,
        /* harmony export */ oc: () => /* binding */ normalizeHotkey,
        /* harmony export */ x9: () => /* binding */ createHotkeyController,
        /* harmony export */
      });
      /* unused harmony exports HOTKEY_ACTIONS, HOTKEY_PRIORITY, parseHotkey, eventToChord, matchesHotkey, HotkeyController */
      const HOTKEY_ACTIONS = Object.freeze({
        PANIC: "panic",
        HOLD_TO_REVEAL: "holdToReveal",
        CYCLE_PRESET: "cyclePreset",
        TOGGLE: "toggle",
      });

      const HOTKEY_PRIORITY = Object.freeze([
        HOTKEY_ACTIONS.PANIC,
        HOTKEY_ACTIONS.HOLD_TO_REVEAL,
        HOTKEY_ACTIONS.CYCLE_PRESET,
        HOTKEY_ACTIONS.TOGGLE,
      ]);

      const MODIFIER_ALIASES = new Map([
        ["ctrl", "ctrl"],
        ["control", "ctrl"],
        ["alt", "alt"],
        ["option", "alt"],
        ["shift", "shift"],
        ["meta", "meta"],
        ["cmd", "meta"],
        ["command", "meta"],
        ["win", "meta"],
        ["windows", "meta"],
      ]);

      const NAMED_CODES = [
        "Backquote",
        "Minus",
        "Equal",
        "Backspace",
        "Tab",
        "BracketLeft",
        "BracketRight",
        "Backslash",
        "CapsLock",
        "Semicolon",
        "Quote",
        "Enter",
        "Comma",
        "Period",
        "Slash",
        "Space",
        "Escape",
        "PrintScreen",
        "ScrollLock",
        "Pause",
        "Insert",
        "Home",
        "PageUp",
        "Delete",
        "End",
        "PageDown",
        "ArrowRight",
        "ArrowLeft",
        "ArrowDown",
        "ArrowUp",
        "NumLock",
        "NumpadDivide",
        "NumpadMultiply",
        "NumpadSubtract",
        "NumpadAdd",
        "NumpadEnter",
        "NumpadDecimal",
        "NumpadEqual",
        "ContextMenu",
        "ControlLeft",
        "ControlRight",
        "ShiftLeft",
        "ShiftRight",
        "AltLeft",
        "AltRight",
        "MetaLeft",
        "MetaRight",
        "IntlBackslash",
        "IntlRo",
        "IntlYen",
        "Convert",
        "NonConvert",
        "KanaMode",
        "AudioVolumeMute",
        "AudioVolumeDown",
        "AudioVolumeUp",
        "MediaTrackNext",
        "MediaTrackPrevious",
        "MediaStop",
        "MediaPlayPause",
        "BrowserBack",
        "BrowserForward",
        "BrowserRefresh",
        "BrowserStop",
        "BrowserSearch",
        "BrowserFavorites",
        "BrowserHome",
        "LaunchMail",
        "LaunchMediaPlayer",
        "LaunchApp1",
        "LaunchApp2",
        "Power",
        "Eject",
        "Sleep",
        "WakeUp",
      ];

      for (let index = 0; index <= 9; index += 1) {
        NAMED_CODES.push(`Numpad${index}`);
      }
      for (let index = 1; index <= 24; index += 1) NAMED_CODES.push(`F${index}`);
      for (let index = 1; index <= 5; index += 1) NAMED_CODES.push(`Lang${index}`);

      const NAMED_CODE_MAP = new Map(NAMED_CODES.map((code) => [code.toLowerCase(), code]));
      const MODIFIER_KEY_CODES = new Set([
        "ControlLeft",
        "ControlRight",
        "ShiftLeft",
        "ShiftRight",
        "AltLeft",
        "AltRight",
        "MetaLeft",
        "MetaRight",
      ]);
      const CODE_ALIASES = new Map([
        ["esc", "Escape"],
        ["spacebar", "Space"],
        ["del", "Delete"],
        ["ins", "Insert"],
        ["return", "Enter"],
        ["left", "ArrowLeft"],
        ["right", "ArrowRight"],
        ["up", "ArrowUp"],
        ["down", "ArrowDown"],
      ]);

      function normalizeCode(value) {
        if (typeof value !== "string") return null;
        const token = value.trim();
        if (token === "") return null;

        if (/^[a-z]$/i.test(token)) return `Key${token.toUpperCase()}`;
        if (/^[0-9]$/.test(token)) return `Digit${token}`;

        const keyMatch = /^key([a-z])$/i.exec(token);
        if (keyMatch) return `Key${keyMatch[1].toUpperCase()}`;

        const digitMatch = /^digit([0-9])$/i.exec(token);
        if (digitMatch) return `Digit${digitMatch[1]}`;

        const lower = token.toLowerCase();
        return CODE_ALIASES.get(lower) ?? NAMED_CODE_MAP.get(lower) ?? null;
      }

      function formatParsedHotkey(parsed) {
        const parts = [];
        if (parsed.ctrl) parts.push("Ctrl");
        if (parsed.alt) parts.push("Alt");
        if (parsed.shift) parts.push("Shift");
        if (parsed.meta) parts.push("Meta");
        parts.push(parsed.code);
        return parts.join("+");
      }

      function parseHotkey(value) {
        if (typeof value !== "string" || value.trim() === "") return null;

        const parsed = { ctrl: false, alt: false, shift: false, meta: false, code: null };
        const tokens = value.split("+").map((token) => token.trim());
        if (tokens.some((token) => token === "")) return null;

        for (const token of tokens) {
          const modifier = MODIFIER_ALIASES.get(token.toLowerCase());
          if (modifier) {
            if (parsed[modifier]) return null;
            parsed[modifier] = true;
            continue;
          }

          const code = normalizeCode(token);
          if (code === null || MODIFIER_KEY_CODES.has(code) || parsed.code !== null) return null;
          parsed.code = code;
        }

        return parsed.code === null ? null : parsed;
      }

      function normalizeHotkey(value) {
        const parsed = parseHotkey(value);
        return parsed === null ? null : formatParsedHotkey(parsed);
      }

      function eventToChord(event) {
        if (event === null || typeof event !== "object" || event.isComposing) return null;
        const code = normalizeCode(event.code);
        if (code === null) return null;

        return formatParsedHotkey({
          ctrl: event.ctrlKey === true,
          alt: event.altKey === true,
          shift: event.shiftKey === true,
          meta: event.metaKey === true,
          code,
        });
      }

      function matchesHotkey(event, hotkey) {
        const expected = normalizeHotkey(hotkey);
        return expected !== null && eventToChord(event) === expected;
      }

      function canonicalBinding(value) {
        if (typeof value !== "string" || value.trim() === "") return "";
        return normalizeHotkey(value) ?? "";
      }

      function normalizeBindings(bindings) {
        const source = bindings !== null && typeof bindings === "object" ? bindings : {};
        return Object.fromEntries(
          HOTKEY_PRIORITY.map((action) => [action, canonicalBinding(source[action])]),
        );
      }

      function findHotkeyConflicts(bindings) {
        const normalized = normalizeBindings(bindings);
        const byChord = new Map();

        for (const action of HOTKEY_PRIORITY) {
          const chord = normalized[action];
          if (chord === "") continue;
          const actions = byChord.get(chord) ?? [];
          actions.push(action);
          byChord.set(chord, actions);
        }

        return [...byChord.entries()]
          .filter(([, actions]) => actions.length > 1)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([chord, actions]) => ({
            chord,
            actions: [...actions],
            winner: actions[0],
          }));
      }

      function resolveHotkeyAction(eventOrChord, bindings) {
        const chord =
          typeof eventOrChord === "string"
            ? normalizeHotkey(eventOrChord)
            : eventToChord(eventOrChord);
        if (chord === null) return null;

        const normalized = normalizeBindings(bindings);
        return HOTKEY_PRIORITY.find((action) => normalized[action] === chord) ?? null;
      }

      function isRequiredModifierRelease(event, parsed) {
        const code = normalizeCode(event?.code);
        if (code === null) return false;
        if (parsed.ctrl && (code === "ControlLeft" || code === "ControlRight")) return true;
        if (parsed.alt && (code === "AltLeft" || code === "AltRight")) return true;
        if (parsed.shift && (code === "ShiftLeft" || code === "ShiftRight")) return true;
        return parsed.meta && (code === "MetaLeft" || code === "MetaRight");
      }

      class HotkeyController {
        #bindings;
        #holdChord = null;
        #isRevealing = false;
        #onAction;
        #onRevealChange;

        constructor({ bindings = {}, onAction = () => {}, onRevealChange = () => {} } = {}) {
          if (typeof onAction !== "function") throw new TypeError("onAction must be a function");
          if (typeof onRevealChange !== "function") {
            throw new TypeError("onRevealChange must be a function");
          }

          this.#bindings = normalizeBindings(bindings);
          this.#onAction = onAction;
          this.#onRevealChange = onRevealChange;
        }

        get bindings() {
          return { ...this.#bindings };
        }

        get isRevealing() {
          return this.#isRevealing;
        }

        updateBindings(bindings) {
          this.#releaseReveal("bindings-changed");
          this.#bindings = normalizeBindings(bindings);
          return this.bindings;
        }

        #setReveal(nextValue, reason, event) {
          if (this.#isRevealing === nextValue) return false;
          this.#isRevealing = nextValue;
          this.#onRevealChange(nextValue, { reason, event });
          return true;
        }

        #releaseReveal(reason, event) {
          if (!this.#isRevealing) {
            this.#holdChord = null;
            return false;
          }

          this.#holdChord = null;
          const changed = this.#setReveal(false, reason, event);
          if (changed) {
            this.#onAction(HOTKEY_ACTIONS.HOLD_TO_REVEAL, { phase: "end", reason, event });
          }
          return changed;
        }

        handleKeyDown(event) {
          const action = resolveHotkeyAction(event, this.#bindings);
          if (action === null) return null;

          if (action === HOTKEY_ACTIONS.PANIC) {
            if (event?.repeat === true) return action;
            return this.activatePanic(event);
          }

          if (action === HOTKEY_ACTIONS.HOLD_TO_REVEAL) {
            if (!this.#isRevealing) {
              this.#holdChord = parseHotkey(this.#bindings[HOTKEY_ACTIONS.HOLD_TO_REVEAL]);
              this.#setReveal(true, "keydown", event);
              this.#onAction(action, { phase: "start", reason: "keydown", event });
            }
            return action;
          }

          if (event?.repeat === true) return action;
          this.#onAction(action, { phase: "trigger", reason: "keydown", event });
          return action;
        }

        handleKeyUp(event) {
          if (!this.#isRevealing || this.#holdChord === null) return null;

          const releasedCode = normalizeCode(event?.code);
          if (
            releasedCode === this.#holdChord.code ||
            isRequiredModifierRelease(event, this.#holdChord)
          ) {
            this.#releaseReveal("keyup", event);
            return HOTKEY_ACTIONS.HOLD_TO_REVEAL;
          }

          return null;
        }

        handleBlur(event) {
          return this.#releaseReveal("blur", event);
        }

        handleVisibilityChange(hiddenOrEvent) {
          let hidden = hiddenOrEvent;
          let event;

          if (typeof hiddenOrEvent !== "boolean") {
            event = hiddenOrEvent;
            const target = hiddenOrEvent?.target;
            hidden =
              typeof target?.hidden === "boolean"
                ? target.hidden
                : typeof target?.visibilityState === "string"
                  ? target.visibilityState === "hidden"
                  : globalThis.document?.hidden === true;
          }

          return hidden === true ? this.#releaseReveal("visibility-hidden", event) : false;
        }

        activatePanic(event) {
          this.#releaseReveal("panic", event);
          this.#onAction(HOTKEY_ACTIONS.PANIC, { phase: "trigger", reason: "panic", event });
          return HOTKEY_ACTIONS.PANIC;
        }

        reset() {
          this.#releaseReveal("reset");
        }
      }

      function createHotkeyController(options) {
        return new HotkeyController(options);
      }

      /***/
    },

    /***/ "./src/core/settings.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* harmony export */ __webpack_require__.d(__webpack_exports__, {
        /* harmony export */ Lg: () => /* binding */ serializeConfig,
        /* harmony export */ P$: () => /* binding */ normalizeSettings,
        /* harmony export */ yU: () => /* binding */ resolveProtection,
        /* harmony export */ yf: () => /* binding */ cyclePreset,
        /* harmony export */
      });
      /* unused harmony exports SETTINGS_VERSION, SAFETY_DEFAULTS, PRESETS */
      /* harmony import */ var _hotkeys_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/core/hotkeys.js");

      const SETTINGS_VERSION = 2;

      const PROTECTION_KEYS = Object.freeze([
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

      const SAFETY_DEFAULTS = freezeRecord(protectionRecord(false));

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

      const PRESET_ORDER = Object.freeze(["screenshot", "full", "streaming", "custom"]);

      const PRESETS = Object.freeze({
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

      const DEFAULT_SETTINGS = Object.freeze({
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
        return (
          (0, _hotkeys_js__WEBPACK_IMPORTED_MODULE_0__ /* .normalizeHotkey */.oc)(value) ?? fallback
        );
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
      function normalizeSettings(value) {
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
      function resolveProtection(settings, { reveal = false, panic = false } = {}) {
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

      function cyclePreset(currentPreset, direction = 1) {
        const normalized = normalizePreset(currentPreset);
        const currentIndex = PRESET_ORDER.indexOf(normalized);
        const integerDirection = Number.isFinite(direction) ? Math.trunc(direction) : 1;
        const offset =
          ((integerDirection % PRESET_ORDER.length) + PRESET_ORDER.length) % PRESET_ORDER.length;

        return PRESET_ORDER[(currentIndex + offset) % PRESET_ORDER.length];
      }

      /** Returns a JSON-compatible object containing persistent configuration only. */
      function serializeConfig(settings) {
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

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "B7",
        0,
        /* binding */ PROTECTION_KEYS,
        /* harmony export */ "a$",
        0,
        /* binding */ DEFAULT_SETTINGS,
        /* harmony export */ "v$",
        0,
        /* binding */ PRESET_ORDER,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/masking/constants.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      const MASK_MODES = Object.freeze({
        ALIAS: "alias",
        CONCEAL: "conceal",
        VISUAL: "visual",
      });

      const COVERAGE_STATUSES = Object.freeze({
        DISABLED: "Disabled",
        ERROR: "Error",
        NOT_PRESENT: "Not present",
        PARTIAL: "Partially protected",
        PROTECTED: "Protected",
      });

      const ALIAS_ATTRIBUTE = "data-ss-alias";
      const PLUGIN_OWNED_ATTRIBUTE = "data-ss-owned";

      const definitions = [
        [
          "identities",
          "Identities",
          "data-ss-surface-identities",
          ["identities", "avatars", "activities", "roles"],
        ],
        ["servers", "Servers", "data-ss-surface-servers", ["servers", "serverIcons"]],
        ["channels", "Channels", "data-ss-surface-channels", ["categories", "channels"]],
        [
          "directMessages",
          "Direct messages",
          "data-ss-surface-direct-messages",
          ["directMessages", "avatars"],
        ],
        [
          "messages",
          "Messages and previews",
          "data-ss-surface-messages",
          [
            "messageText",
            "replies",
            "embeds",
            "links",
            "attachments",
            "filenames",
            "searchResults",
            "inboxPreviews",
            "pinnedPreviews",
          ],
        ],
        [
          "media",
          "Media",
          "data-ss-surface-media",
          ["images", "videos", "gifs", "stickers", "attachments"],
        ],
        [
          "profiles",
          "Profiles",
          "data-ss-surface-profiles",
          ["profiles", "activities", "connectedAccounts", "roles"],
        ],
        [
          "accountControls",
          "Account controls",
          "data-ss-surface-account-controls",
          ["accountPanel"],
        ],
        ["notifications", "Notifications", "data-ss-surface-notifications", ["notifications"]],
        ["invites", "Invites and QR codes", "data-ss-surface-invites", ["invites", "qrCodes"]],
      ];

      const SURFACE_DEFINITIONS = Object.freeze(
        Object.fromEntries(
          definitions.map(([id, label, attribute, flags]) => [
            id,
            Object.freeze({ attribute, flags: Object.freeze([...flags]), id, label }),
          ]),
        ),
      );

      const SURFACE_ATTRIBUTE_NAMES = Object.freeze(
        definitions.map(([, , attribute]) => attribute),
      );

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "Cn",
        0,
        /* binding */ COVERAGE_STATUSES,
        /* harmony export */ "FD",
        0,
        /* binding */ PLUGIN_OWNED_ATTRIBUTE,
        /* harmony export */ "HH",
        0,
        /* binding */ SURFACE_DEFINITIONS,
        /* harmony export */ "Iu",
        0,
        /* binding */ MASK_MODES,
        /* harmony export */ "_g",
        0,
        /* binding */ ALIAS_ATTRIBUTE,
        /* harmony export */ "io",
        0,
        /* binding */ SURFACE_ATTRIBUTE_NAMES,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/masking/createMaskingEngine.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* harmony export */ __webpack_require__.d(__webpack_exports__, {
        /* harmony export */ V: () => /* binding */ createMaskingEngine,
        /* harmony export */
      });
      /* unused harmony export MASKING_ATTRIBUTE_NAMES */
      /* harmony import */ var _constants_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(
        "./src/masking/constants.js",
      );
      /* harmony import */ var _surfaces_index_js__WEBPACK_IMPORTED_MODULE_1__ =
        __webpack_require__("./src/surfaces/index.js");

      const ELEMENT_NODE = 1;
      const TEXT_NODE = 3;
      const DEFAULT_MAX_PENDING_NODES = 256;
      const MAX_PENDING_NODE_LIMIT = 2048;
      const MAX_ALIAS_LENGTH = 80;
      const OBSERVED_SEMANTIC_ATTRIBUTES = Object.freeze([
        "aria-describedby",
        "aria-expanded",
        "aria-haspopup",
        "aria-hidden",
        "aria-label",
        "aria-labelledby",
        "aria-level",
        "aria-live",
        "data-list-id",
        "data-list-item-id",
        "data-dnd-name",
        "datetime",
        "download",
        "height",
        "href",
        "id",
        "poster",
        "placeholder",
        "role",
        "src",
        "srcset",
        "type",
        "title",
        "width",
      ]);
      const VALID_MODES = new Set(
        Object.values(_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu),
      );
      const OWNED_NODE_SELECTOR = [
        "[data-ss-owned]",
        "[data-ss-control-host]",
        "[data-ss-streaming-indicator]",
        "[data-ss-transition-shield]",
        "[data-ss-panic-screen]",
      ].join(",");

      function isElement(node) {
        return Boolean(node && node.nodeType === ELEMENT_NODE);
      }

      function safeContains(container, candidate) {
        if (!container || !candidate || typeof container.contains !== "function") return false;
        try {
          return container === candidate || container.contains(candidate);
        } catch {
          return false;
        }
      }

      function isPluginOwnedNode(node) {
        const element = isElement(node) ? node : node?.parentElement;
        if (!element || typeof element.closest !== "function") return false;
        try {
          return Boolean(element.closest(OWNED_NODE_SELECTOR));
        } catch {
          return false;
        }
      }

      function normalizePendingLimit(value) {
        if (!Number.isFinite(value)) return DEFAULT_MAX_PENDING_NODES;
        return Math.max(1, Math.min(MAX_PENDING_NODE_LIMIT, Math.trunc(value)));
      }

      function coverageSlug(status) {
        return status.toLowerCase().replace(/\s+/gu, "-");
      }

      function validateHandlers(handlers) {
        if (!Array.isArray(handlers) || handlers.length === 0) {
          throw new TypeError("Masking handlers must be a non-empty array.");
        }

        const ids = new Set();
        const attributes = new Set();
        return handlers.map((handler) => {
          if (!handler || typeof handler !== "object") {
            throw new TypeError("Each masking handler must be an object.");
          }
          if (typeof handler.id !== "string" || !handler.id) {
            throw new TypeError("Each masking handler requires an id.");
          }
          if (ids.has(handler.id)) {
            throw new RangeError(`Duplicate masking handler id: ${handler.id}`);
          }
          if (typeof handler.attribute !== "string" || !handler.attribute.startsWith("data-ss-")) {
            throw new TypeError(
              `Masking handler ${handler.id} requires a namespaced data attribute.`,
            );
          }
          if (attributes.has(handler.attribute)) {
            throw new RangeError(`Duplicate masking attribute: ${handler.attribute}`);
          }
          if (!Array.isArray(handler.flags) || handler.flags.length === 0) {
            throw new TypeError(`Masking handler ${handler.id} requires protection flags.`);
          }
          if (typeof handler.process !== "function") {
            throw new TypeError(`Masking handler ${handler.id} requires a process function.`);
          }

          ids.add(handler.id);
          attributes.add(handler.attribute);
          return handler;
        });
      }

      function createSurfaceState() {
        return {
          aliases: new Map(),
          batches: 0,
          enabled: false,
          enabledFlags: [],
          errorCount: 0,
          exact: new Set(),
          lastBatchError: false,
          partial: new Set(),
        };
      }

      function enabledFlagsForHandler(handler, flags) {
        return [...new Set(handler.flags.filter((flag) => flags[flag] === true))];
      }

      function describeCoverage(status, exactMatches, partialMatches, enabledFlagCount) {
        if (
          status === _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .COVERAGE_STATUSES */.Cn.DISABLED
        ) {
          return "Protection is disabled for this surface.";
        }
        if (
          status === _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .COVERAGE_STATUSES */.Cn.ERROR
        ) {
          const retained = exactMatches + partialMatches;
          return retained
            ? `The handler failed; ${retained} existing mask${retained === 1 ? " remains" : "s remain"}.`
            : "The handler failed before it established coverage.";
        }
        if (
          status ===
          _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .COVERAGE_STATUSES */.Cn.NOT_PRESENT
        ) {
          const protections = `${enabledFlagCount} enabled protection${enabledFlagCount === 1 ? "" : "s"}`;
          return `No supported semantic match was observed for ${protections}; absence and an unrecognized current variant cannot be distinguished.`;
        }
        if (
          status ===
          _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .COVERAGE_STATUSES */.Cn.PROTECTED
        ) {
          return `${exactMatches} exact semantic match${exactMatches === 1 ? "" : "es"} for the single enabled protection. Unrecognized candidates cannot be detected.`;
        }
        const evidence = `${exactMatches} exact and ${partialMatches} heuristic match${partialMatches === 1 ? "" : "es"}`;
        if (enabledFlagCount > 1) {
          return `${evidence} across ${enabledFlagCount} enabled protections; evidence is not attributable per protection, so this aggregate remains partial. Unrecognized candidates cannot be detected.`;
        }
        return `${evidence} for the enabled protection; heuristic evidence keeps this row partial. Unrecognized candidates cannot be detected.`;
      }

      function statusForState(state) {
        if (!state.enabled)
          return _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .COVERAGE_STATUSES */.Cn.DISABLED;
        if (state.lastBatchError)
          return _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .COVERAGE_STATUSES */.Cn.ERROR;
        if (state.partial.size > 0)
          return _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .COVERAGE_STATUSES */.Cn.PARTIAL;
        if (state.exact.size > 0) {
          return state.enabledFlags.length === 1
            ? _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .COVERAGE_STATUSES */.Cn.PROTECTED
            : _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .COVERAGE_STATUSES */.Cn.PARTIAL;
        }
        return _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .COVERAGE_STATUSES */.Cn.NOT_PRESENT;
      }

      /**
       * Owns ShareShield's DOM masking attributes and the single scoped mutation observer.
       * Mutations are coalesced into bounded animation-frame batches; explicit refreshes
       * synchronously process the current document to avoid an unmasked transition frame.
       */
      function createMaskingEngine({
        document: documentRef = globalThis.document,
        window: windowRef = globalThis.window,
        aliasRegistry,
        getProtectionFlags = () => ({}),
        handlers = _surfaces_index_js__WEBPACK_IMPORTED_MODULE_1__ /* .SURFACE_HANDLERS */.GA,
        maxPendingNodes = DEFAULT_MAX_PENDING_NODES,
        MutationObserver: MutationObserverOverride,
        requestAnimationFrame: requestAnimationFrameOverride,
        cancelAnimationFrame: cancelAnimationFrameOverride,
        setTimeout: setTimeoutOverride,
        clearTimeout: clearTimeoutOverride,
        onCoverageChange,
        onAfterBatch,
      } = {}) {
        if (!documentRef || typeof documentRef !== "object") {
          throw new TypeError("A document is required to create the masking engine.");
        }
        if (typeof getProtectionFlags !== "function") {
          throw new TypeError("getProtectionFlags must be a function.");
        }

        const activeHandlers = validateHandlers([...handlers]);
        const states = new Map(activeHandlers.map((handler) => [handler.id, createSurfaceState()]));
        const handlersByAttribute = new Map(
          activeHandlers.map((handler) => [handler.attribute, handler]),
        );
        const maskingAttributes = Object.freeze([
          ...new Set([
            ...activeHandlers.map((handler) => handler.attribute),
            _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .ALIAS_ATTRIBUTE */._g,
          ]),
        ]);
        const observedAttributes = Object.freeze([
          ...new Set([...OBSERVED_SEMANTIC_ATTRIBUTES, ...maskingAttributes]),
        ]);
        const maskingSelector = maskingAttributes.map((attribute) => `[${attribute}]`).join(", ");
        const pendingLimit = normalizePendingLimit(maxPendingNodes);
        const pendingRoots = new Set();

        const MutationObserverConstructor =
          MutationObserverOverride ?? windowRef?.MutationObserver ?? globalThis.MutationObserver;
        const requestFrame =
          requestAnimationFrameOverride ?? windowRef?.requestAnimationFrame?.bind(windowRef);
        const cancelFrame =
          cancelAnimationFrameOverride ?? windowRef?.cancelAnimationFrame?.bind(windowRef);
        const scheduleTimeout =
          setTimeoutOverride ?? windowRef?.setTimeout?.bind(windowRef) ?? globalThis.setTimeout;
        const cancelTimeout =
          clearTimeoutOverride ??
          windowRef?.clearTimeout?.bind(windowRef) ??
          globalThis.clearTimeout;

        let active = false;
        let callbackErrors = 0;
        let frameHandle = null;
        let frameKind = null;
        let lastCoverageSignature = "";
        let observer = null;
        let pendingCoalesces = 0;
        let pendingPrune = false;
        let scope = null;

        function syncAliasAttribute(element) {
          let alias = null;
          for (const handler of activeHandlers) {
            const candidate = states.get(handler.id).aliases.get(element);
            if (candidate) {
              alias = candidate;
              break;
            }
          }

          try {
            const current = element.getAttribute(
              _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .ALIAS_ATTRIBUTE */._g,
            );
            if (alias && current !== alias)
              element.setAttribute(
                _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .ALIAS_ATTRIBUTE */._g,
                alias,
              );
            else if (!alias && current !== null)
              element.removeAttribute(
                _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .ALIAS_ATTRIBUTE */._g,
              );
          } catch {
            // A detached or proxied node is removed from evidence during pruning.
          }
        }

        function removeSurfaceMark(handler, state, element) {
          try {
            element.removeAttribute(handler.attribute);
          } catch {
            // Cleanup continues for the remaining owned nodes.
          }
          state.exact.delete(element);
          state.partial.delete(element);
          state.aliases.delete(element);
          syncAliasAttribute(element);
        }

        function unmarkElement(handler, state, element) {
          if (!isElement(element)) return false;

          let hasOwnedAttribute = false;
          try {
            hasOwnedAttribute = element.hasAttribute(handler.attribute);
          } catch {
            // Tracked evidence below is sufficient to decide whether cleanup is needed.
          }

          const tracked =
            state.exact.has(element) || state.partial.has(element) || state.aliases.has(element);
          if (!hasOwnedAttribute && !tracked) return false;

          removeSurfaceMark(handler, state, element);
          return true;
        }

        function cleanupSurface(handler, state, { scan = false } = {}) {
          const markedElements = new Set([
            ...state.exact,
            ...state.partial,
            ...state.aliases.keys(),
          ]);
          if (scan && scope?.querySelectorAll) {
            try {
              for (const element of scope.querySelectorAll(`[${handler.attribute}]`)) {
                markedElements.add(element);
              }
            } catch {
              // Tracked elements still receive cleanup if a selector is unavailable.
            }
          }

          for (const element of markedElements) removeSurfaceMark(handler, state, element);
          state.exact.clear();
          state.partial.clear();
          state.aliases.clear();
        }

        function elementBelongsToScope(element) {
          return Boolean(scope && element?.isConnected && safeContains(scope, element));
        }

        function pruneSurface(handler, state) {
          const markedElements = new Set([
            ...state.exact,
            ...state.partial,
            ...state.aliases.keys(),
          ]);
          for (const element of markedElements) {
            let stillMarked;
            try {
              stillMarked = element.getAttribute(handler.attribute) !== null;
            } catch {
              stillMarked = false;
            }

            if (!elementBelongsToScope(element) || !stillMarked) {
              removeSurfaceMark(handler, state, element);
            }
          }
        }

        function markElement(
          handler,
          state,
          element,
          mode,
          confidence,
          alias,
          allowConfidenceDowngrade = false,
        ) {
          if (!isElement(element) || isPluginOwnedNode(element)) return false;
          if (!VALID_MODES.has(mode)) {
            throw new RangeError(`Invalid masking mode for ${handler.id}.`);
          }
          if (confidence !== "exact" && confidence !== "partial") {
            throw new RangeError(`Invalid evidence confidence for ${handler.id}.`);
          }
          if (confidence === "partial" && state.exact.has(element) && !allowConfidenceDowngrade) {
            return false;
          }

          let normalizedAlias = null;
          if (mode === _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.ALIAS) {
            if (typeof alias !== "string" || !alias.trim() || alias.length > MAX_ALIAS_LENGTH) {
              throw new TypeError(`Invalid generated alias for ${handler.id}.`);
            }
            normalizedAlias = alias.trim();
          }

          const previousMode = element.getAttribute(handler.attribute);
          const previousAlias = state.aliases.get(element) ?? null;
          if (previousMode !== mode) element.setAttribute(handler.attribute, mode);

          if (confidence === "exact") {
            state.partial.delete(element);
            state.exact.add(element);
          } else {
            state.exact.delete(element);
            state.partial.add(element);
          }

          if (normalizedAlias) state.aliases.set(element, normalizedAlias);
          else state.aliases.delete(element);
          syncAliasAttribute(element);

          return previousMode !== mode || previousAlias !== normalizedAlias;
        }

        function resolveAlias(state, category, visibleText) {
          const resolver =
            typeof aliasRegistry?.alias === "function"
              ? aliasRegistry.alias
              : typeof aliasRegistry?.get === "function"
                ? aliasRegistry.get
                : null;

          if (!resolver) {
            state.lastBatchError = true;
            return null;
          }

          try {
            const alias = resolver.call(aliasRegistry, category, visibleText);
            if (
              typeof alias !== "string" ||
              !alias.trim() ||
              alias.length > MAX_ALIAS_LENGTH ||
              alias.trim() === visibleText
            ) {
              state.lastBatchError = true;
              return null;
            }
            return alias.trim();
          } catch {
            state.lastBatchError = true;
            return null;
          }
        }

        function coverageReport() {
          return Object.freeze(
            activeHandlers.map((handler) => {
              const state = states.get(handler.id);
              const enabledFlags = Object.freeze([...state.enabledFlags]);
              const exactMatches = state.exact.size;
              const partialMatches = state.partial.size;
              const status = statusForState(state);

              return Object.freeze({
                batches: state.batches,
                detail: describeCoverage(status, exactMatches, partialMatches, enabledFlags.length),
                enabledFlagCount: enabledFlags.length,
                enabledFlags,
                errorCount: state.errorCount,
                exactMatches,
                id: handler.id,
                label: handler.label ?? handler.id,
                partialMatches,
                status,
                statusSlug: coverageSlug(status),
                totalMatches: exactMatches + partialMatches,
              });
            }),
          );
        }

        function coverageSignature(report) {
          return JSON.stringify(
            report.map(
              ({ enabledFlags, errorCount, exactMatches, id, partialMatches, status }) => ({
                enabledFlags,
                errorCount,
                exactMatches,
                id,
                partialMatches,
                status,
              }),
            ),
          );
        }

        function invokeCallback(callback, report, meta) {
          if (typeof callback !== "function") return;
          try {
            callback(report, meta);
          } catch {
            callbackErrors += 1;
          }
        }

        function emitBatchCallbacks(reason) {
          const report = coverageReport();
          const signature = coverageSignature(report);
          const meta = Object.freeze({ callbackErrors, pendingCoalesces, reason });
          if (signature !== lastCoverageSignature) {
            lastCoverageSignature = signature;
            invokeCallback(onCoverageChange, report, meta);
          }
          invokeCallback(onAfterBatch, report, meta);
          return report;
        }

        function markFlagResolutionError(reason) {
          for (const handler of activeHandlers) {
            const state = states.get(handler.id);
            state.batches += 1;
            state.enabled = true;
            state.errorCount += 1;
            state.lastBatchError = true;
            pruneSurface(handler, state);
          }
          return emitBatchCallbacks(reason);
        }

        function processBatch(roots, reason, { prune = false } = {}) {
          if (!active || !scope) return coverageReport();

          let flags;
          try {
            const resolved = getProtectionFlags();
            flags = resolved && typeof resolved === "object" ? { ...resolved } : {};
          } catch {
            return markFlagResolutionError(reason);
          }

          for (const handler of activeHandlers) {
            const state = states.get(handler.id);
            const fullRefresh = reason === "refresh";
            if (fullRefresh || prune) pruneSurface(handler, state);
            state.batches += 1;
            const previousError = state.lastBatchError;
            state.lastBatchError = false;
            state.enabledFlags = enabledFlagsForHandler(handler, flags);

            if (state.enabledFlags.length === 0) {
              cleanupSurface(handler, state);
              state.enabled = false;
              continue;
            }

            state.enabled = true;
            const touched = fullRefresh ? new Set() : null;
            const context = Object.freeze({
              createAlias: (category, visibleText) => resolveAlias(state, category, visibleText),
              document: documentRef,
              flags,
              mark: (element, mode, confidence, alias) => {
                const changed = markElement(
                  handler,
                  state,
                  element,
                  mode,
                  confidence,
                  alias,
                  fullRefresh,
                );
                if (fullRefresh && isElement(element) && element.hasAttribute(handler.attribute)) {
                  touched.add(element);
                }
                return changed;
              },
              unmark: (element) => unmarkElement(handler, state, element),
              window: windowRef,
            });

            try {
              handler.process(roots, context);
            } catch {
              state.lastBatchError = true;
            }

            const batchFailed = state.lastBatchError;
            if (fullRefresh && !state.lastBatchError) {
              const markedElements = new Set([
                ...state.exact,
                ...state.partial,
                ...state.aliases.keys(),
              ]);
              for (const element of markedElements) {
                if (!touched.has(element)) removeSurfaceMark(handler, state, element);
              }
            }

            if (!fullRefresh && previousError) state.lastBatchError = true;
            if (batchFailed) state.errorCount += 1;
          }

          return emitBatchCallbacks(reason);
        }

        function cancelScheduledBatch() {
          if (frameHandle === null) return;

          try {
            if (frameKind === "animation-frame" && typeof cancelFrame === "function") {
              cancelFrame(frameHandle);
            } else if (frameKind === "timeout" && typeof cancelTimeout === "function") {
              cancelTimeout(frameHandle);
            }
          } catch {
            // The active-state check in flushPending still prevents a late batch.
          }

          frameHandle = null;
          frameKind = null;
        }

        function flushPending() {
          frameHandle = null;
          frameKind = null;
          if (!active || !scope) {
            pendingRoots.clear();
            return;
          }

          const roots = [...pendingRoots].filter(
            (node) => node === scope || safeContains(scope, node),
          );
          const shouldPrune = pendingPrune;
          pendingRoots.clear();
          pendingPrune = false;
          if (roots.length > 0) processBatch(roots, "mutation", { prune: shouldPrune });
          else if (shouldPrune) processBatch([], "mutation-prune", { prune: true });
        }

        function schedulePendingBatch() {
          if (frameHandle !== null || !active) return;

          if (typeof requestFrame === "function") {
            frameKind = "animation-frame";
            frameHandle = requestFrame(flushPending);
            return;
          }

          if (typeof scheduleTimeout !== "function") {
            flushPending();
            return;
          }

          frameKind = "timeout";
          frameHandle = scheduleTimeout(flushPending, 0);
        }

        function coalesceToScope() {
          pendingRoots.clear();
          pendingRoots.add(scope);
          pendingCoalesces += 1;
        }

        function enqueuePendingRoot(node) {
          if (!active || !scope || !node || isPluginOwnedNode(node)) return;

          let candidate = node;
          if (node.nodeType === TEXT_NODE) candidate = node.parentElement;
          if (!candidate || !safeContains(scope, candidate)) return;
          if (candidate === scope) {
            coalesceToScope();
            schedulePendingBatch();
            return;
          }

          for (const existing of pendingRoots) {
            if (existing === scope || safeContains(existing, candidate)) return;
            if (safeContains(candidate, existing)) pendingRoots.delete(existing);
          }

          if (pendingRoots.size >= pendingLimit) coalesceToScope();
          else pendingRoots.add(candidate);
          schedulePendingBatch();
        }

        function currentAliasFor(element) {
          for (const handler of activeHandlers) {
            const alias = states.get(handler.id).aliases.get(element);
            if (alias) return alias;
          }
          return null;
        }

        function ownedAttributeIsSynchronized(record) {
          const element = record?.target;
          const attribute = record?.attributeName;
          if (!isElement(element) || !maskingAttributes.includes(attribute)) return false;

          if (attribute === _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .ALIAS_ATTRIBUTE */._g) {
            return (
              element.getAttribute(
                _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .ALIAS_ATTRIBUTE */._g,
              ) === currentAliasFor(element)
            );
          }

          const handler = handlersByAttribute.get(attribute);
          if (!handler) return false;
          const state = states.get(handler.id);
          const tracked =
            state.exact.has(element) || state.partial.has(element) || state.aliases.has(element);
          const mode = element.getAttribute(attribute);
          if (!tracked) return mode === null;
          if (mode === null) return false;
          return state.aliases.has(element)
            ? mode === _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.ALIAS
            : VALID_MODES.has(mode);
        }

        function removedNodeContainsMask(node) {
          if (!isElement(node)) return false;
          for (const attribute of maskingAttributes) {
            if (node.hasAttribute(attribute)) return true;
          }
          try {
            return Boolean(node.querySelector(maskingSelector));
          } catch {
            return true;
          }
        }

        function nodeHasMaskedAncestor(node) {
          if (!isElement(node)) return false;
          try {
            return Boolean(node.closest(maskingSelector));
          } catch {
            return true;
          }
        }

        function handleMutations(records) {
          if (
            !active ||
            (!Array.isArray(records) && typeof records?.[Symbol.iterator] !== "function")
          ) {
            return;
          }

          const mutationRecords = [...records];
          const additionCounts = new Map();
          const compactTargets = new Set();
          let totalAdditions = 0;
          for (const record of mutationRecords) {
            if (record?.type !== "childList" || !record.target) continue;
            const count = record.addedNodes?.length ?? 0;
            if (count === 0) continue;
            totalAdditions += count;
            const aggregate = (additionCounts.get(record.target) ?? 0) + count;
            additionCounts.set(record.target, aggregate);
            if (aggregate >= pendingLimit || pendingRoots.size + aggregate > pendingLimit) {
              compactTargets.add(record.target);
            }
          }

          if (totalAdditions >= pendingLimit || pendingRoots.size + totalAdditions > pendingLimit) {
            for (const target of additionCounts.keys()) compactTargets.add(target);
          }

          const additionsCoalesceToScope = compactTargets.size >= pendingLimit;
          if (additionsCoalesceToScope) {
            coalesceToScope();
            schedulePendingBatch();
          }

          const enqueuedCompactTargets = new Set();
          const removalTargetMaskContexts = new Map();
          for (const record of mutationRecords) {
            if (record?.type === "attributes") {
              if (maskingAttributes.includes(record.attributeName)) {
                if (ownedAttributeIsSynchronized(record)) continue;
                pendingPrune = true;
                enqueuePendingRoot(record.target);
                schedulePendingBatch();
                continue;
              }
              enqueuePendingRoot(record.target);
              continue;
            }

            if (record?.type === "characterData") {
              enqueuePendingRoot(record.target?.parentElement);
              continue;
            }

            if (record?.type === "childList") {
              const addedNodes = [...(record.addedNodes ?? [])];
              const removedNodes = [...(record.removedNodes ?? [])];
              const removedContainsMask = removedNodes.some((node) =>
                removedNodeContainsMask(node),
              );
              if (additionsCoalesceToScope) {
                // The scope already represents every addition in this observer delivery.
              } else if (compactTargets.has(record.target)) {
                if (!enqueuedCompactTargets.has(record.target)) {
                  enqueuedCompactTargets.add(record.target);
                  enqueuePendingRoot(record.target);
                }
              } else {
                for (const node of addedNodes) enqueuePendingRoot(node);
              }
              let targetMaskContext = false;
              if (removedNodes.length > 0 && !removedContainsMask) {
                if (removalTargetMaskContexts.has(record.target)) {
                  targetMaskContext = removalTargetMaskContexts.get(record.target);
                } else {
                  targetMaskContext =
                    nodeHasMaskedAncestor(record.target) ||
                    (record.target !== scope && removedNodeContainsMask(record.target));
                  removalTargetMaskContexts.set(record.target, targetMaskContext);
                }
              }
              const targetTouchesMask =
                removedNodes.length > 0 && (removedContainsMask || targetMaskContext);
              if (targetTouchesMask) {
                enqueuePendingRoot(record.target);
              }
              if (removedContainsMask) {
                pendingPrune = true;
                schedulePendingBatch();
              }
            }
          }
        }

        function refresh() {
          if (!active || !scope) return coverageReport();
          cancelScheduledBatch();
          pendingRoots.clear();
          pendingPrune = false;
          return processBatch([scope], "refresh");
        }

        function start() {
          if (active) return coverageReport();
          if (typeof MutationObserverConstructor !== "function") {
            throw new Error("MutationObserver is unavailable; reactive masking cannot start.");
          }

          scope = documentRef.body ?? documentRef.documentElement;
          if (!scope) throw new Error("The document has no body or documentElement to observe.");

          for (const handler of activeHandlers) {
            cleanupSurface(handler, states.get(handler.id), { scan: true });
          }
          try {
            for (const element of scope.querySelectorAll(
              `[${_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .ALIAS_ATTRIBUTE */._g}]`,
            )) {
              element.removeAttribute(
                _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .ALIAS_ATTRIBUTE */._g,
              );
            }
          } catch {
            // Surface-owned alias references are empty and cannot retain stale values.
          }

          observer = new MutationObserverConstructor(handleMutations);
          active = true;
          try {
            observer.observe(scope, {
              attributeFilter: observedAttributes,
              attributes: true,
              characterData: true,
              childList: true,
              subtree: true,
            });
          } catch (error) {
            active = false;
            observer = null;
            scope = null;
            throw error;
          }

          return refresh();
        }

        function stop() {
          const wasActive = active;
          active = false;

          try {
            observer?.disconnect();
          } catch {
            // Attribute cleanup remains safe even if the platform observer rejects disconnect.
          }
          observer = null;
          cancelScheduledBatch();
          pendingRoots.clear();
          pendingPrune = false;

          for (const handler of activeHandlers) {
            const state = states.get(handler.id);
            cleanupSurface(handler, state, { scan: true });
            state.enabled = false;
            state.enabledFlags = [];
            state.lastBatchError = false;
          }

          if (scope?.querySelectorAll) {
            try {
              for (const element of scope.querySelectorAll(
                `[${_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .ALIAS_ATTRIBUTE */._g}]`,
              )) {
                element.removeAttribute(
                  _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .ALIAS_ATTRIBUTE */._g,
                );
              }
            } catch {
              // All tracked aliases were already removed above.
            }
          }

          frameHandle = null;
          frameKind = null;
          lastCoverageSignature = "";
          pendingCoalesces = 0;
          pendingPrune = false;
          scope = null;
          return wasActive;
        }

        return Object.freeze({
          getCoverageReport: coverageReport,
          isActive: () => active,
          refresh,
          start,
          stop,
        });
      }

      const MASKING_ATTRIBUTE_NAMES = Object.freeze([
        ..._constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .SURFACE_ATTRIBUTE_NAMES */.io,
        _constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .ALIAS_ATTRIBUTE */._g,
      ]);

      /***/
    },

    /***/ "./src/surfaces/accountControls.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* unused harmony export accountControlsHandler */
      /* harmony import */ var _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/masking/constants.js");
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );

      const definition =
        _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .SURFACE_DEFINITIONS */.HH
          .accountControls;

      function isLikelyLocalAccountPanel(element, windowRef) {
        const image = element.querySelector?.("img");
        if (
          !image ||
          !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isSubstantialVisual */.hb)(image, 20)
        )
          return false;
        if (element.querySelectorAll?.('button, [role="button"]').length < 2) return false;

        let rect;
        try {
          rect = element.getBoundingClientRect?.();
        } catch {
          return false;
        }
        if (!rect) return false;

        const viewportHeight = Number(windowRef?.innerHeight) || 0;
        const viewportWidth = Number(windowRef?.innerWidth) || 0;
        const { height, width } = (0,
        _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .elementDimensions */.EE)(element);
        if (!viewportHeight || !viewportWidth || !height || !width) return false;

        return (
          rect.left <= Math.min(400, viewportWidth * 0.35) &&
          rect.bottom >= viewportHeight - 12 &&
          height >= 36 &&
          height <= 180 &&
          width >= 120 &&
          width <= 520
        );
      }

      const accountControlsHandler = Object.freeze({
        ...definition,
        process(roots, context) {
          const partialMatches = (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(roots, [
            "section",
            '[role="region"]',
          ]);
          for (const element of partialMatches) {
            if (
              (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element) ||
              !isLikelyLocalAccountPanel(element, context.window)
            ) {
              continue;
            }
            context.mark(
              element,
              _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
              "partial",
            );
          }

          const exactMatches = (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(roots, [
            '[id="account-panel"]',
            '[data-list-id^="account-"]',
            '[data-list-item-id^="account-"]',
          ]);
          for (const element of exactMatches) {
            if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element))
              continue;
            context.mark(
              element,
              _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
              "exact",
            );
          }
        },
      });

      /* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = accountControlsHandler;

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "A",
        0,
        /* export default binding */ __WEBPACK_DEFAULT_EXPORT__,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/surfaces/channels.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* unused harmony export channelsHandler */
      /* harmony import */ var _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/masking/constants.js");
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );

      const definition =
        _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .SURFACE_DEFINITIONS */.HH.channels;
      const CHANNEL_ITEM_SELECTOR = '[data-list-item-id^="channels___"]';
      const DIRECT_MESSAGE_ITEM_SELECTOR = '[data-list-item-id^="private-channels-"]';
      const CHANNEL_MARK_SELECTOR = `[${definition.attribute}]`;
      const CHANNEL_CONTEXT_SELECTORS = Object.freeze(["main", '[role="main"]']);
      const CHANNEL_HEADER_SELECTORS = Object.freeze(["header h1", '[role="banner"] h1']);
      const HEADER_EXCLUDED_CONTEXT_SELECTOR =
        'dialog, [role="dialog"], [role="menu"], [role="listbox"]';
      const HEADER_RECONCILIATION_SELECTOR = [
        ...CHANNEL_CONTEXT_SELECTORS,
        "header",
        CHANNEL_ITEM_SELECTOR,
        DIRECT_MESSAGE_ITEM_SELECTOR,
        CHANNEL_MARK_SELECTOR,
      ].join(", ");
      const HEADER_RECONCILIATION_ANCESTOR_SELECTOR = [
        "header",
        CHANNEL_ITEM_SELECTOR,
        DIRECT_MESSAGE_ITEM_SELECTOR,
        CHANNEL_MARK_SELECTOR,
      ].join(", ");
      const CATEGORY_CUE_SELECTOR = [
        '[role="heading"]',
        '[aria-expanded="true"]',
        '[aria-expanded="false"]',
      ].join(", ");

      function collectContainers(roots, selectors) {
        const matches = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          selectors,
        );

        for (const root of roots) {
          if (!root?.closest) continue;
          for (const selector of selectors) {
            try {
              const ancestor = root.closest(selector);
              if (ancestor) matches.add(ancestor);
            } catch {
              // Static semantic selectors are isolated from unsupported DOM implementations.
            }
          }
        }

        return matches;
      }

      function routeState(documentRef) {
        try {
          const pathname = documentRef?.defaultView?.location?.pathname;
          if (typeof pathname !== "string") return "unknown";

          const segments = pathname.split("/").filter(Boolean);
          if (segments[0] !== "channels" || !segments[1]) return "unknown";
          return segments[1] === "@me" ? "dm" : "guild";
        } catch {
          return "unknown";
        }
      }

      function rootsRequireHeaderReconciliation(roots) {
        if (
          (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            roots,
            HEADER_RECONCILIATION_SELECTOR,
          ).size > 0
        )
          return true;

        for (const root of roots) {
          if (!root?.closest) continue;
          try {
            if (root.closest(HEADER_RECONCILIATION_ANCESTOR_SELECTOR)) return true;
          } catch {
            // Static semantic selectors are isolated from unsupported DOM implementations.
          }
        }

        return false;
      }

      function collectTouchedChannelMarks(roots) {
        const marked = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          CHANNEL_MARK_SELECTOR,
        );
        for (const root of roots) {
          if (!root?.closest) continue;
          try {
            const ancestor = root.closest(CHANNEL_MARK_SELECTOR);
            if (ancestor) marked.add(ancestor);
          } catch {
            // Static semantic selectors are isolated from unsupported DOM implementations.
          }
        }
        return marked;
      }

      function collectChannelItems(roots) {
        return collectContainers(roots, [CHANNEL_ITEM_SELECTOR]);
      }

      function categoryTarget(element) {
        try {
          if (element.matches(CATEGORY_CUE_SELECTOR)) return element;
          return element.querySelector(CATEGORY_CUE_SELECTOR);
        } catch {
          return null;
        }
      }

      function collectGuildChannelRows(documentRef) {
        const rows = new Set();
        for (const row of (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [documentRef],
          CHANNEL_ITEM_SELECTOR,
        )) {
          if (
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(row) ||
            categoryTarget(row)
          )
            continue;
          rows.add(row);
        }
        return rows;
      }

      function isExcludedHeader(element) {
        try {
          return Boolean(element.closest(HEADER_EXCLUDED_CONTEXT_SELECTOR));
        } catch {
          return true;
        }
      }

      function qualifiedChannelHeaders(documentRef, currentRoute) {
        const qualified = new Set();
        if (currentRoute === "dm") return qualified;

        const channelRows = collectGuildChannelRows(documentRef);
        if (channelRows.size === 0) return qualified;

        const correlatedNames = new Set();
        if (currentRoute === "unknown") {
          for (const row of channelRows) {
            const name = (0,
            _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizedVisibleText */.Rm)(row);
            if (name) correlatedNames.add(name);
          }
        }

        for (const container of collectContainers([documentRef], CHANNEL_CONTEXT_SELECTORS)) {
          if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(container))
            continue;

          for (const element of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [container],
            CHANNEL_HEADER_SELECTORS,
          )) {
            if (
              (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element) ||
              isExcludedHeader(element)
            )
              continue;
            if (
              currentRoute === "guild" ||
              correlatedNames.has(
                (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizedVisibleText */.Rm)(
                  element,
                ),
              )
            ) {
              qualified.add(element);
            }
          }
        }

        return qualified;
      }

      function reconcileChannelHeaders(context, currentRoute) {
        const qualified = context.flags.channels
          ? qualifiedChannelHeaders(context.document, currentRoute)
          : new Set();

        for (const element of (0,
        _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [context.document],
          `h1[${definition.attribute}]`,
        )) {
          if (!qualified.has(element)) context.unmark(element);
        }

        for (const element of qualified) {
          (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markAliasOrConceal */.Sv)(
            element,
            "channel",
            "partial",
            context,
          );
        }
      }

      function clearChannelMarks(context) {
        for (const element of (0,
        _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [context.document],
          CHANNEL_MARK_SELECTOR,
        )) {
          context.unmark(element);
        }
      }

      function markGenericCategoryHeadings(roots, context) {
        const navigationContainers = (0,
        _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(roots, [
          "nav",
          '[role="tree"]',
        ]);
        for (const root of roots) {
          if (!root?.closest) continue;
          try {
            const navigation = root.closest('nav, [role="tree"]');
            if (navigation) navigationContainers.add(navigation);
          } catch {
            // Static semantic selectors are isolated from unsupported DOM implementations.
          }
        }

        for (const navigation of navigationContainers) {
          if (
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(navigation) ||
            !navigation.querySelector?.(CHANNEL_ITEM_SELECTOR)
          )
            continue;
          for (const heading of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [navigation],
            [
              "h2",
              "h3",
              "h4",
              '[role="heading"][aria-level]:not([aria-level="1"])',
              'button[aria-expanded="true"]',
              'button[aria-expanded="false"]',
              '[role="button"][aria-expanded="true"]',
              '[role="button"][aria-expanded="false"]',
            ],
          )) {
            if (
              heading === navigation ||
              (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(heading)
            )
              continue;
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markAliasOrConceal */.Sv)(
              heading,
              "category",
              "partial",
              context,
            );
          }
        }
      }

      const channelsHandler = Object.freeze({
        ...definition,
        process(roots, context) {
          const currentRoute = routeState(context.document);
          const reconcileHeaders = rootsRequireHeaderReconciliation(roots);
          for (const element of collectTouchedChannelMarks(roots)) context.unmark(element);

          if (currentRoute === "dm") {
            if (reconcileHeaders) clearChannelMarks(context);
            return;
          }

          if (reconcileHeaders) reconcileChannelHeaders(context, currentRoute);

          if (context.flags.categories) markGenericCategoryHeadings(roots, context);

          for (const element of collectChannelItems(roots)) {
            if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element))
              continue;
            const category = categoryTarget(element);
            if (category) {
              if (
                context.flags.categories &&
                !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(category)
              ) {
                (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markAliasOrConceal */.Sv)(
                  category,
                  "category",
                  "exact",
                  context,
                );
              }
              continue;
            }
            if (context.flags.channels)
              (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markAliasOrConceal */.Sv)(
                element,
                "channel",
                "exact",
                context,
              );
          }
        },
      });

      /* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = channelsHandler;

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "A",
        0,
        /* export default binding */ __WEBPACK_DEFAULT_EXPORT__,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/surfaces/directMessages.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* unused harmony export directMessagesHandler */
      /* harmony import */ var _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/masking/constants.js");
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );

      const definition =
        _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .SURFACE_DEFINITIONS */.HH
          .directMessages;
      const DIRECT_MESSAGE_ROW_SELECTOR = '[data-list-item-id^="private-channels-"]';
      const DIRECT_MESSAGE_MARK_SELECTOR = `[${definition.attribute}]`;
      const NON_NAME_TARGET_SELECTOR = 'button, [role="button"], img, video, canvas';
      const VISUAL_SELECTORS = Object.freeze(["img", "video", "canvas"]);

      function isConversationAnchor(anchor, documentRef) {
        if (!anchor?.matches?.("a[href]")) return false;

        try {
          const base = new URL(documentRef.baseURI);
          const url = new URL(anchor.getAttribute("href"), base);
          return url.origin === base.origin && /^\/channels\/@me\/\d+\/?$/u.test(url.pathname);
        } catch {
          return false;
        }
      }

      function findConversationAnchor(row, documentRef) {
        for (const anchor of (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [row],
          "a[href]",
        )) {
          if (isConversationAnchor(anchor, documentRef)) return anchor;
        }
        return null;
      }

      function collectRows(roots) {
        const rows = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          DIRECT_MESSAGE_ROW_SELECTOR,
        );
        for (const root of roots) {
          if (!root?.closest) continue;
          try {
            const row = root.closest(DIRECT_MESSAGE_ROW_SELECTOR);
            if (row) rows.add(row);
          } catch {
            // The static semantic selector is isolated from unsupported DOM implementations.
          }
        }
        return rows;
      }

      function clearOwnedMarks(row, context) {
        for (const element of (0,
        _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [row],
          DIRECT_MESSAGE_MARK_SELECTOR,
        )) {
          context.unmark(element);
        }
      }

      function clearTouchedMarks(roots, context) {
        const marked = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          DIRECT_MESSAGE_MARK_SELECTOR,
        );
        for (const root of roots) {
          try {
            const ancestor = root?.closest?.(DIRECT_MESSAGE_MARK_SELECTOR);
            if (ancestor) marked.add(ancestor);
          } catch {
            // The plugin-owned attribute selector is static.
          }
        }
        for (const element of marked) context.unmark(element);
      }

      function findReferencedName(row, anchor, documentRef) {
        if (typeof documentRef?.getElementById !== "function") return null;

        const candidates = new Set();
        const labelOwners = new Set([anchor]);
        if (row.hasAttribute?.("aria-labelledby")) labelOwners.add(row);

        for (const owner of labelOwners) {
          const referencedIds = owner
            .getAttribute("aria-labelledby")
            ?.split(/\s+/u)
            .filter(Boolean);
          for (const id of referencedIds ?? []) {
            const candidate = documentRef.getElementById(id);
            if (
              !candidate ||
              candidate === row ||
              !row.contains(candidate) ||
              (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(candidate) ||
              candidate.matches?.(NON_NAME_TARGET_SELECTOR) ||
              !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizedVisibleText */.Rm)(
                candidate,
              )
            ) {
              continue;
            }
            candidates.add(candidate);
          }
        }

        return candidates.size === 1 ? candidates.values().next().value : null;
      }

      function markCompactVisuals(row, context) {
        for (const visual of (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [row],
          VISUAL_SELECTORS,
        )) {
          if (
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(visual) ||
            !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isCompactSquareVisual */.fz)(visual)
          )
            continue;
          context.mark(visual, "visual", "partial");
        }
      }

      const directMessagesHandler = Object.freeze({
        ...definition,
        process(roots, context) {
          const protectNames = context.flags.directMessages === true;
          const protectAvatars = context.flags.avatars === true;
          clearTouchedMarks(roots, context);
          const rows = collectRows(roots);

          for (const row of rows) {
            if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(row))
              continue;
            clearOwnedMarks(row, context);

            const anchor = findConversationAnchor(row, context.document);
            if (!anchor) continue;

            const name = protectNames ? findReferencedName(row, anchor, context.document) : null;
            if (name)
              (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markAliasOrConceal */.Sv)(
                name,
                "dm",
                "exact",
                context,
              );
            if (protectAvatars) markCompactVisuals(row, context);

            // When both pieces of a DM row are protected, retaining the row-level
            // fallback is safer than leaving an unrecognized name visible.
            if (protectNames && protectAvatars && !name) {
              (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markAliasOrConceal */.Sv)(
                row,
                "dm",
                "exact",
                context,
              );
            }
          }
        },
      });

      /* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = directMessagesHandler;

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "A",
        0,
        /* export default binding */ __WEBPACK_DEFAULT_EXPORT__,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/surfaces/helpers.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* harmony export */ __webpack_require__.d(__webpack_exports__, {
        /* harmony export */ AU: () => /* binding */ collectMatches,
        /* harmony export */ EE: () => /* binding */ elementDimensions,
        /* harmony export */ MG: () => /* binding */ hasMeaningfulContent,
        /* harmony export */ Rm: () => /* binding */ normalizedVisibleText,
        /* harmony export */ Sq: () => /* binding */ markContainerAliasOrVisual,
        /* harmony export */ Sv: () => /* binding */ markAliasOrConceal,
        /* harmony export */ ZP: () => /* binding */ isPluginOwned,
        /* harmony export */ fz: () => /* binding */ isCompactSquareVisual,
        /* harmony export */ hb: () => /* binding */ isSubstantialVisual,
        /* harmony export */ vq: () => /* binding */ isElement,
        /* harmony export */
      });
      /* unused harmony exports isQueryableNode, markVisualDescendants */
      /* harmony import */ var _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/masking/constants.js");

      const ELEMENT_NODE = 1;
      const DOCUMENT_NODE = 9;
      const DOCUMENT_FRAGMENT_NODE = 11;
      const MAX_ALIAS_SOURCE_LENGTH = 256;

      function isQueryableNode(node) {
        return Boolean(
          node &&
          [ELEMENT_NODE, DOCUMENT_NODE, DOCUMENT_FRAGMENT_NODE].includes(node.nodeType) &&
          typeof node.querySelectorAll === "function",
        );
      }

      function isElement(node) {
        return Boolean(node && node.nodeType === ELEMENT_NODE);
      }

      function isPluginOwned(element) {
        if (!isElement(element)) return false;

        try {
          return Boolean(
            element.closest(
              `[${_masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .PLUGIN_OWNED_ATTRIBUTE */.FD}]`,
            ),
          );
        } catch {
          return false;
        }
      }

      function collectMatches(roots, selectors) {
        const matches = new Set();
        const selectorList = Array.isArray(selectors) ? selectors : [selectors];

        for (const root of roots) {
          if (!isQueryableNode(root)) continue;

          for (const selector of selectorList) {
            if (typeof selector !== "string" || !selector) continue;

            if (isElement(root)) {
              try {
                if (root.matches(selector)) matches.add(root);
              } catch {
                // Static selectors are isolated so one unsupported selector cannot stop a surface.
              }
            }

            try {
              for (const element of root.querySelectorAll(selector)) matches.add(element);
            } catch {
              // Static selectors are isolated so one unsupported selector cannot stop a surface.
            }
          }
        }

        return matches;
      }

      function normalizedVisibleText(element) {
        if (!isElement(element)) return "";

        try {
          return String(element.textContent ?? "")
            .replace(/\s+/gu, " ")
            .trim()
            .slice(0, MAX_ALIAS_SOURCE_LENGTH);
        } catch {
          return "";
        }
      }

      function markAliasOrConceal(element, category, confidence, context) {
        if (!isElement(element) || isPluginOwned(element)) return;

        const visibleText = normalizedVisibleText(element);
        if (!visibleText) {
          context.mark(
            element,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
            confidence,
          );
          return;
        }

        const alias = context.createAlias(category, visibleText);
        if (!alias) {
          context.mark(
            element,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
            confidence,
          );
          return;
        }

        context.mark(
          element,
          _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.ALIAS,
          confidence,
          alias,
        );
      }

      function markVisualDescendants(container, confidence, context) {
        if (!isElement(container) || isPluginOwned(container)) return 0;

        let marked = 0;
        for (const visual of collectMatches([container], ["img", "video", "canvas"])) {
          if (isPluginOwned(visual)) continue;
          context.mark(
            visual,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.VISUAL,
            confidence,
          );
          marked += 1;
        }

        return marked;
      }

      function elementDimensions(element) {
        if (!isElement(element)) return { height: 0, width: 0 };

        let rect;
        try {
          rect = element.getBoundingClientRect?.() ?? null;
        } catch {
          rect = null;
        }

        const width = Math.max(
          Number(rect?.width) || 0,
          Number(element.clientWidth) || 0,
          Number(element.naturalWidth) || 0,
          Number(element.width) || 0,
        );
        const height = Math.max(
          Number(rect?.height) || 0,
          Number(element.clientHeight) || 0,
          Number(element.naturalHeight) || 0,
          Number(element.height) || 0,
        );

        return { height, width };
      }

      function isSubstantialVisual(element, minimumSize = 40) {
        const { height, width } = elementDimensions(element);
        return width >= minimumSize && height >= minimumSize;
      }

      function isCompactSquareVisual(element) {
        const { height, width } = elementDimensions(element);
        if (width < 20 || height < 20 || width > 128 || height > 128) return false;
        return Math.abs(width - height) <= Math.max(width, height) * 0.35;
      }

      function markContainerAliasOrVisual(container, category, confidence, context) {
        if (!isElement(container) || isPluginOwned(container)) return;

        const visibleText = normalizedVisibleText(container);
        if (visibleText) {
          markAliasOrConceal(container, category, confidence, context);
        } else {
          context.mark(
            container,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.VISUAL,
            confidence,
          );
        }

        markVisualDescendants(container, confidence, context);
      }

      function hasMeaningfulContent(element) {
        if (!isElement(element)) return false;
        return Boolean(normalizedVisibleText(element) || element.childElementCount > 0);
      }

      /***/
    },

    /***/ "./src/surfaces/identities.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* unused harmony export identitiesHandler */
      /* harmony import */ var _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/masking/constants.js");
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );
      /* harmony import */ var _profileContainers_js__WEBPACK_IMPORTED_MODULE_2__ =
        __webpack_require__("./src/surfaces/profileContainers.js");
      /* harmony import */ var _profileRoles_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(
        "./src/surfaces/profileRoles.js",
      );

      const definition =
        _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .SURFACE_DEFINITIONS */.HH.identities;
      const MEMBER_SELECTOR =
        '[data-list-item-id^="members-"]:not([data-list-item-id^="members-role-"])';
      const MESSAGE_SELECTOR = '[data-list-item-id^="chat-messages"]';
      const COMPACT_VISUAL_SELECTORS = [
        "img",
        "canvas",
        'svg[role="img"]:not([aria-hidden="true"])',
      ];
      const COMPACT_VISUAL_SELECTOR = COMPACT_VISUAL_SELECTORS.join(",");
      const HEADING_SELECTOR = '[role="heading"],h1,h2,h3,h4,h5,h6';
      const IDENTITY_TARGET_SELECTOR = [
        '[role="heading"]',
        "header h1",
        "header h2",
        "header h3",
        "header h4",
        "header h5",
        "header h6",
      ].join(",");
      const ACTIVITY_TARGET_SELECTOR = [
        '[role="status"]',
        '[aria-live]:not([aria-live="off"])',
        "time[datetime]",
      ].join(",");
      const LIVE_REGION_CONTAINERS = Object.freeze([
        "section",
        "aside",
        '[role="region"]',
        '[role="complementary"]',
        '[role="list"]',
      ]);
      const LIVE_REGION_SELECTOR = LIVE_REGION_CONTAINERS.join(",");
      const LIVE_CARD_SELECTORS = Object.freeze([
        '[data-list-item-id^="live-now-"]',
        '[data-list-item-id^="active-now-"]',
        '[data-list-item-id^="now-playing-"]',
        "article",
        '[role="article"]',
        '[role="listitem"]',
        "[aria-labelledby][aria-describedby]",
        '[role="button"][aria-labelledby]',
      ]);
      const LIVE_CARD_SELECTOR = LIVE_CARD_SELECTORS.join(",");
      const MEMBER_LIST_SELECTORS = Object.freeze([
        '[data-list-id^="members"]',
        '[role="list"][id^="members-"]',
      ]);
      const MEMBER_LIST_SELECTOR = MEMBER_LIST_SELECTORS.join(",");
      const MEMBER_ROLE_EXACT_SELECTORS = Object.freeze([
        '[data-list-item-id^="member-role-"]',
        '[data-list-item-id^="members-role-"]',
      ]);
      const MEMBER_ROLE_HEURISTIC_SELECTORS = Object.freeze([
        "button[aria-expanded]",
        '[role="button"][aria-expanded]',
        '[role="heading"][aria-expanded]',
        "h1[aria-label]",
        "h2[aria-label]",
        "h3[aria-label]",
        "h4[aria-label]",
        "h5[aria-label]",
        "h6[aria-label]",
      ]);
      const MEMBER_ROLE_SELECTORS = Object.freeze([
        ...MEMBER_ROLE_EXACT_SELECTORS,
        ...MEMBER_ROLE_HEURISTIC_SELECTORS,
      ]);
      const MEMBER_ROLE_SELECTOR = MEMBER_ROLE_SELECTORS.join(",");
      const LIVE_REGION_LABELS = new Set(["active now", "live now"]);
      const LIVE_NOW_MARK_OWNER = new WeakMap();
      const LIVE_NOW_REGIONS = new WeakSet();
      const LIVE_NOW_REGION_STATE = new WeakMap();
      const MEMBER_ROLE_MARKS = new WeakSet();
      const MEMBER_ROLE_CONFIDENCE = new WeakMap();

      function collectContainers(roots, selectors) {
        const selectorList = Array.isArray(selectors) ? selectors : [selectors];
        const matches = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          selectorList,
        );

        for (const root of roots) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isElement */.vq)(root)) continue;
          for (const selector of selectorList) {
            try {
              const ancestor = root.closest(selector);
              if (ancestor) matches.add(ancestor);
            } catch {
              // Static semantic selectors are isolated from unsupported DOM implementations.
            }
          }
        }

        return matches;
      }

      function referencedElements(container, attribute) {
        const matches = new Set();
        const documentRef = container.ownerDocument;
        if (!documentRef?.getElementById) return matches;

        for (const id of (container.getAttribute(attribute) ?? "").split(/\s+/u)) {
          if (!id) continue;
          const target = documentRef.getElementById(id);
          if (target && target !== container && container.contains(target)) matches.add(target);
        }

        return matches;
      }

      function normalizedLabel(value) {
        return String(value ?? "")
          .replace(/\s+/gu, " ")
          .trim()
          .toLowerCase();
      }

      function hasLiveSemanticId(element) {
        return ["data-list-id", "data-list-item-id", "id"].some((attribute) => {
          const value = normalizedLabel(element.getAttribute?.(attribute));
          return ["active-now", "live-now", "now-playing"].some(
            (token) =>
              value === token || value.startsWith(`${token}-`) || value.includes(`-${token}-`),
          );
        });
      }

      function liveRegionConfidence(element) {
        if (hasLiveSemanticId(element)) return "exact";
        if (LIVE_REGION_LABELS.has(normalizedLabel(element.getAttribute?.("aria-label")))) {
          return "partial";
        }

        for (const label of referencedElements(element, "aria-labelledby")) {
          if (
            LIVE_REGION_LABELS.has(
              normalizedLabel(
                (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizedVisibleText */.Rm)(
                  label,
                ),
              ),
            )
          )
            return "partial";
        }

        if (!element.matches?.('aside, [role="region"], [role="complementary"]')) return null;
        for (const heading of (0,
        _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [element],
          HEADING_SELECTOR,
        )) {
          if (
            LIVE_REGION_LABELS.has(
              normalizedLabel(
                (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizedVisibleText */.Rm)(
                  heading,
                ),
              ),
            )
          )
            return "partial";
        }

        return null;
      }

      function collectLiveRegions(roots, outermost = false) {
        const recognized = [];
        const containers = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          LIVE_REGION_SELECTOR,
        );
        for (const root of roots) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isElement */.vq)(root)) continue;
          for (let current = root; current; current = current.parentElement) {
            if (current.matches?.(LIVE_REGION_SELECTOR)) containers.add(current);
          }
        }

        for (const element of containers) {
          if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element))
            continue;
          const confidence = liveRegionConfidence(element);
          if (confidence) recognized.push({ confidence, element });
        }

        return recognized.filter(
          ({ element }) =>
            !recognized.some(({ element: other }) =>
              outermost
                ? other !== element && other.contains?.(element)
                : other !== element && element.contains?.(other),
            ),
        );
      }

      function hasCompactVisual(container) {
        for (const visual of (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [container],
          COMPACT_VISUAL_SELECTOR,
        )) {
          if (
            !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(visual) &&
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isCompactSquareVisual */.fz)(visual)
          )
            return true;
        }
        return false;
      }

      function hasIdentityLabel(container) {
        if (referencedElements(container, "aria-labelledby").size > 0) return true;
        return (
          (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [container],
            HEADING_SELECTOR,
          ).size > 0
        );
      }

      function collectLiveCards(region) {
        const candidates = [
          ...(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [region],
            LIVE_CARD_SELECTOR,
          ),
        ].filter(
          (card) =>
            card !== region &&
            !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(card) &&
            hasCompactVisual(card) &&
            hasIdentityLabel(card),
        );

        return candidates.filter(
          (card) => !candidates.some((outer) => outer !== card && outer.contains?.(card)),
        );
      }

      function trackedLiveRegion(element) {
        for (let current = element; current; current = current.parentElement) {
          if (LIVE_NOW_REGIONS.has(current)) return current;
        }
        return null;
      }

      function trackedLiveMarks(region) {
        return new Map(LIVE_NOW_REGION_STATE.get(region)?.marks ?? []);
      }

      function liveMarkOwner(element) {
        return LIVE_NOW_MARK_OWNER.get(element)?.deref?.() ?? null;
      }

      function releaseLiveMark(region, element, context) {
        const owner = liveMarkOwner(element);
        if (owner && owner !== region) return;
        context.unmark(element);
        if (owner === region) LIVE_NOW_MARK_OWNER.delete(element);
      }

      function liveTrackingContext(region, previousMarks, context, nextMarks) {
        return {
          ...context,
          mark(element, mode, confidence, alias) {
            const previousConfidence = previousMarks.get(element);
            if (previousConfidence && previousConfidence !== confidence) context.unmark(element);
            context.mark(element, mode, confidence, alias);
            LIVE_NOW_MARK_OWNER.set(element, new WeakRef(region));
            nextMarks.set(element, confidence);
          },
        };
      }

      function reconcileLiveRegion(region, selected, context) {
        const previousMarks = trackedLiveMarks(region);
        const regionConfidence = liveRegionConfidence(region);
        if (
          !selected ||
          !regionConfidence ||
          (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(region)
        ) {
          for (const marked of previousMarks.keys()) releaseLiveMark(region, marked, context);
          LIVE_NOW_REGIONS.delete(region);
          LIVE_NOW_REGION_STATE.delete(region);
          return;
        }

        LIVE_NOW_REGIONS.add(region);
        const nextMarks = new Map();
        const trackingContext = liveTrackingContext(region, previousMarks, context, nextMarks);
        const concealRegion =
          context.flags.identities && context.flags.avatars && context.flags.activities;

        if (concealRegion) {
          trackingContext.mark(
            region,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
            regionConfidence,
          );
        } else {
          for (const card of collectLiveCards(region)) {
            const confidence = hasLiveSemanticId(card) ? "exact" : regionConfidence;
            if (context.flags.identities) markIdentityTargets(card, confidence, trackingContext);
            if (context.flags.avatars) markCompactVisuals(card, confidence, trackingContext);
            if (context.flags.activities) markActivityTargets(card, confidence, trackingContext);
          }
        }

        for (const marked of previousMarks.keys()) {
          if (!nextMarks.has(marked)) releaseLiveMark(region, marked, context);
        }
        LIVE_NOW_REGION_STATE.set(region, { marks: nextMarks });
      }

      function processLiveNow(roots, context) {
        if (!context.flags.identities && !context.flags.avatars && !context.flags.activities)
          return;

        const concealRegion =
          context.flags.identities && context.flags.avatars && context.flags.activities;
        const selectedRegions = new Set(
          collectLiveRegions(roots, concealRegion).map(({ element }) => element),
        );
        const regions = new Set(selectedRegions);
        for (const root of roots) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isElement */.vq)(root)) continue;
          const rootRegion = trackedLiveRegion(root);
          if (rootRegion) {
            regions.add(rootRegion);
            continue;
          }
          const rootOwner = liveMarkOwner(root);
          if (rootOwner) regions.add(rootOwner);
          for (const marked of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [root],
            `[${definition.attribute}]`,
          )) {
            const region = liveMarkOwner(marked);
            if (region) regions.add(region);
          }
        }

        for (const region of [...regions]) {
          if (selectedRegions.has(region) || !region.isConnected) continue;
          for (const { element } of collectLiveRegions([region], concealRegion)) {
            if (element !== region && region.contains?.(element)) selectedRegions.add(element);
          }
        }

        for (const region of regions) {
          if (!selectedRegions.has(region)) reconcileLiveRegion(region, false, context);
        }
        for (const region of selectedRegions) reconcileLiveRegion(region, true, context);
      }

      function memberRoleConfidence(target) {
        if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(target))
          return null;
        const exact = MEMBER_ROLE_EXACT_SELECTORS.some((selector) => target.matches?.(selector));
        if (!exact && target.closest?.(MEMBER_SELECTOR)) return null;

        const list = target.closest?.(MEMBER_LIST_SELECTOR);
        if (!list || (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(list))
          return null;
        if (exact) return "exact";
        if (!MEMBER_ROLE_HEURISTIC_SELECTORS.some((selector) => target.matches?.(selector)))
          return null;
        if (target.hasAttribute?.("aria-haspopup")) return null;

        const labels = [
          target.getAttribute?.("aria-label"),
          (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizedVisibleText */.Rm)(target),
        ];
        return labels.some((label) => /\d+\s*$/u.test(label ?? "")) ? "partial" : null;
      }

      function markMemberRoles(roots, context) {
        if (!context.flags.roles) return;

        const candidates = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          MEMBER_ROLE_SELECTOR,
        );
        for (const root of roots) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isElement */.vq)(root)) continue;
          for (let current = root; current; current = current.parentElement) {
            if (MEMBER_ROLE_MARKS.has(current)) candidates.add(current);
          }
          for (const marked of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [root],
            `[${definition.attribute}]`,
          )) {
            if (MEMBER_ROLE_MARKS.has(marked)) candidates.add(marked);
          }
          const ancestor = root.closest?.(MEMBER_ROLE_SELECTOR);
          if (ancestor) candidates.add(ancestor);
        }

        for (const target of candidates) {
          const confidence = memberRoleConfidence(target);
          if (!confidence) {
            if (MEMBER_ROLE_MARKS.has(target)) context.unmark(target);
            MEMBER_ROLE_MARKS.delete(target);
            MEMBER_ROLE_CONFIDENCE.delete(target);
            continue;
          }

          const previousConfidence = MEMBER_ROLE_CONFIDENCE.get(target);
          if (previousConfidence && previousConfidence !== confidence) context.unmark(target);
          context.mark(
            target,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
            confidence,
          );
          MEMBER_ROLE_MARKS.add(target);
          MEMBER_ROLE_CONFIDENCE.set(target, confidence);
        }
      }

      function markIdentityTargets(container, confidence, context) {
        const marked = new Set();
        const targets = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [container],
          IDENTITY_TARGET_SELECTOR,
        );
        for (const target of referencedElements(container, "aria-labelledby")) targets.add(target);

        for (const target of targets) {
          if (
            target === container ||
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(target)
          )
            continue;
          if (
            (0, _profileRoles_js__WEBPACK_IMPORTED_MODULE_3__ /* .closestProfileRoleContext */.Ur)(
              target,
              container,
            )
          )
            continue;
          (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markAliasOrConceal */.Sv)(
            target,
            "user",
            confidence,
            context,
          );
          marked.add(target);
        }

        return marked;
      }

      function markActivityTargets(container, confidence, context) {
        const marked = new Set();
        const targets = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [container],
          ACTIVITY_TARGET_SELECTOR,
        );
        for (const target of referencedElements(container, "aria-describedby")) targets.add(target);

        for (const target of targets) {
          if (
            target === container ||
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(target)
          )
            continue;
          context.mark(
            target,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
            confidence,
          );
          marked.add(target);
        }

        return marked;
      }

      function markCompactVisuals(container, confidence, context, excludeMessageContent = false) {
        const marked = new Set();
        for (const visual of (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [container],
          COMPACT_VISUAL_SELECTOR,
        )) {
          if (
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(visual) ||
            !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isCompactSquareVisual */.fz)(visual)
          )
            continue;
          if (
            excludeMessageContent &&
            visual.closest?.('[id^="message-content-"], [id^="message-accessories-"]')
          ) {
            continue;
          }
          context.mark(
            visual,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.VISUAL,
            confidence,
          );
          marked.add(visual);
        }
        return marked;
      }

      const identitiesHandler = Object.freeze({
        ...definition,
        process(roots, context) {
          processLiveNow(roots, context);
          markMemberRoles(roots, context);

          const allMemberProtections =
            context.flags.identities && context.flags.avatars && context.flags.activities;
          const memberContainers = collectContainers(roots, MEMBER_SELECTOR);

          for (const container of memberContainers) {
            if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(container))
              continue;
            if (allMemberProtections) {
              (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markAliasOrConceal */.Sv)(
                container,
                "user",
                "exact",
                context,
              );
              continue;
            }
            if (context.flags.identities) markIdentityTargets(container, "exact", context);
            if (context.flags.avatars) markCompactVisuals(container, "exact", context);
            if (context.flags.activities) markActivityTargets(container, "exact", context);
          }

          if (context.flags.identities) {
            for (const element of (0,
            _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
              roots,
              '[id^="message-username-"]',
            )) {
              if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element))
                continue;
              (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markAliasOrConceal */.Sv)(
                element,
                "user",
                "exact",
                context,
              );
            }
          }

          if (context.flags.avatars) {
            for (const container of collectContainers(roots, MESSAGE_SELECTOR)) {
              if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(container))
                continue;
              markCompactVisuals(container, "partial", context, true);
            }
          }

          if (context.flags.identities || context.flags.avatars) {
            for (const { confidence, element: container } of (0,
            _profileContainers_js__WEBPACK_IMPORTED_MODULE_2__ /* .collectProfileContainers */.U)(
              roots,
            )) {
              if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(container))
                continue;
              if (context.flags.identities) markIdentityTargets(container, confidence, context);
              if (context.flags.avatars) markCompactVisuals(container, confidence, context);
            }
          }
        },
      });

      /* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = identitiesHandler;

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "A",
        0,
        /* export default binding */ __WEBPACK_DEFAULT_EXPORT__,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/surfaces/index.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* harmony import */ var _accountControls_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/surfaces/accountControls.js");
      /* harmony import */ var _channels_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(
        "./src/surfaces/channels.js",
      );
      /* harmony import */ var _directMessages_js__WEBPACK_IMPORTED_MODULE_2__ =
        __webpack_require__("./src/surfaces/directMessages.js");
      /* harmony import */ var _identities_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(
        "./src/surfaces/identities.js",
      );
      /* harmony import */ var _invites_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(
        "./src/surfaces/invites.js",
      );
      /* harmony import */ var _media_js__WEBPACK_IMPORTED_MODULE_5__ =
        __webpack_require__("./src/surfaces/media.js");
      /* harmony import */ var _messages_js__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(
        "./src/surfaces/messages.js",
      );
      /* harmony import */ var _notifications_js__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(
        "./src/surfaces/notifications.js",
      );
      /* harmony import */ var _profiles_js__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(
        "./src/surfaces/profiles.js",
      );
      /* harmony import */ var _servers_js__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(
        "./src/surfaces/servers.js",
      );

      const SURFACE_HANDLERS = Object.freeze([
        _identities_js__WEBPACK_IMPORTED_MODULE_3__ /* ["default"] */.A,
        _servers_js__WEBPACK_IMPORTED_MODULE_9__ /* ["default"] */.A,
        _channels_js__WEBPACK_IMPORTED_MODULE_1__ /* ["default"] */.A,
        _directMessages_js__WEBPACK_IMPORTED_MODULE_2__ /* ["default"] */.A,
        _messages_js__WEBPACK_IMPORTED_MODULE_6__ /* ["default"] */.A,
        _media_js__WEBPACK_IMPORTED_MODULE_5__ /* ["default"] */.A,
        _profiles_js__WEBPACK_IMPORTED_MODULE_8__ /* ["default"] */.A,
        _accountControls_js__WEBPACK_IMPORTED_MODULE_0__ /* ["default"] */.A,
        _notifications_js__WEBPACK_IMPORTED_MODULE_7__ /* ["default"] */.A,
        _invites_js__WEBPACK_IMPORTED_MODULE_4__ /* ["default"] */.A,
      ]);

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "GA",
        0,
        /* binding */ SURFACE_HANDLERS,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/surfaces/invites.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* unused harmony export invitesHandler */
      /* harmony import */ var _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/masking/constants.js");
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );

      const definition =
        _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .SURFACE_DEFINITIONS */.HH.invites;

      function isDiscordInviteHref(value, documentRef) {
        if (typeof value !== "string" || !value) return false;

        try {
          const url = new URL(value, documentRef.baseURI);
          const host = url.hostname.toLowerCase();
          return (
            (host === "discord.gg" && url.pathname.length > 1) ||
            ((host === "discord.com" || host === "www.discord.com") &&
              url.pathname.startsWith("/invite/"))
          );
        } catch {
          return false;
        }
      }

      function semanticInviteContainer(anchor) {
        let current = anchor;
        for (
          let depth = 0;
          depth < 3 && (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isElement */.vq)(current);
          depth += 1
        ) {
          if (current.matches?.('article, [role="group"]')) return current;
          current = current.parentElement;
        }
        return anchor;
      }

      function isLikelyQrVisual(element) {
        const { height, width } = (0,
        _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .elementDimensions */.EE)(element);
        if (width < 96 || height < 96 || width > 512 || height > 512) return false;
        return Math.abs(width - height) <= Math.max(width, height) * 0.15;
      }

      const invitesHandler = Object.freeze({
        ...definition,
        process(roots, context) {
          if (context.flags.qrCodes) {
            const partialVisuals = (0,
            _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(roots, [
              '[role="dialog"] canvas',
              '[role="dialog"] svg',
            ]);
            for (const element of partialVisuals) {
              if (
                (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element) ||
                !isLikelyQrVisual(element)
              )
                continue;
              context.mark(
                element,
                _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.VISUAL,
                "partial",
              );
            }
          }

          if (context.flags.invites) {
            const inviteItems = (0,
            _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
              roots,
              '[data-list-item-id^="invite-"]',
            );
            for (const element of inviteItems) {
              if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element))
                continue;
              context.mark(
                element,
                _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
                "exact",
              );
            }

            const anchors = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
              roots,
              "a[href]",
            );
            for (const anchor of anchors) {
              if (
                (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(anchor) ||
                !isDiscordInviteHref(anchor.getAttribute("href"), context.document)
              ) {
                continue;
              }
              context.mark(
                semanticInviteContainer(anchor),
                _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
                "exact",
              );
            }
          }
        },
      });

      /* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = invitesHandler;

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "A",
        0,
        /* export default binding */ __WEBPACK_DEFAULT_EXPORT__,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/surfaces/media.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* unused harmony export mediaHandler */
      /* harmony import */ var _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/masking/constants.js");
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );

      const definition =
        _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .SURFACE_DEFINITIONS */.HH.media;
      const ATTACHMENT_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);
      const EXACT_MEDIA_SELECTORS = Object.freeze([
        '[data-list-item-id^="chat-messages"] img',
        '[data-list-item-id^="chat-messages"] video',
        '[data-list-item-id^="chat-messages"] canvas',
        '[id^="message-accessories-"] img',
        '[id^="message-accessories-"] video',
        '[id^="message-accessories-"] canvas',
      ]);

      function closestMatches(element, selector) {
        try {
          return Boolean(element.closest(selector));
        } catch {
          return false;
        }
      }

      function candidateUrls(element) {
        const values = new Set();
        for (const value of [
          element.currentSrc,
          element.getAttribute?.("src"),
          element.getAttribute?.("poster"),
        ]) {
          if (typeof value === "string" && value) values.add(value);
        }

        try {
          for (const source of element.querySelectorAll("source[src]")) {
            const value = source.getAttribute("src");
            if (value) values.add(value);
          }
        } catch {
          // A visual can still be classified by its own source or semantic container.
        }

        return values;
      }

      function anyParsedUrl(element, predicate) {
        for (const value of candidateUrls(element)) {
          try {
            if (predicate(new URL(value, element.ownerDocument?.baseURI))) return true;
          } catch {
            // Invalid or non-URL sources are not positive semantic evidence.
          }
        }
        return false;
      }

      function isAttachmentVisual(element) {
        if (closestMatches(element, '[data-list-item-id^="attachment-"]')) return true;

        const attachmentLink = element.closest?.("a[href]");
        if (attachmentLink) {
          try {
            const url = new URL(
              attachmentLink.getAttribute("href"),
              element.ownerDocument?.baseURI,
            );
            if (
              ATTACHMENT_HOSTS.has(url.hostname.toLowerCase()) &&
              url.pathname.startsWith("/attachments/")
            ) {
              return true;
            }
          } catch {
            // Continue with the visual's own URL evidence.
          }
        }

        return anyParsedUrl(
          element,
          (url) =>
            ATTACHMENT_HOSTS.has(url.hostname.toLowerCase()) &&
            url.pathname.startsWith("/attachments/"),
        );
      }

      function isGifVisual(element) {
        if (closestMatches(element, '[data-list-item-id^="gif-"]')) return true;

        return anyParsedUrl(element, (url) => {
          const format = url.searchParams.get("format")?.toLowerCase();
          return url.pathname.toLowerCase().endsWith(".gif") || format === "gif";
        });
      }

      function isStickerVisual(element) {
        if (closestMatches(element, '[data-list-item-id^="sticker-"]')) return true;
        return anyParsedUrl(element, (url) => /(^|\/)stickers\//iu.test(url.pathname));
      }

      function shouldMaskVisual(element, flags) {
        const tagName = element.tagName?.toLowerCase();

        if (tagName === "img" && flags.images) return true;
        if (tagName === "video" && flags.videos) return true;
        if (flags.gifs && isGifVisual(element)) return true;
        if (flags.stickers && isStickerVisual(element)) return true;
        return Boolean(flags.attachments && isAttachmentVisual(element));
      }

      function markVisuals(roots, selectors, confidence, context, requireDimensions) {
        for (const element of (0,
        _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(roots, selectors)) {
          if (
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element) ||
            !shouldMaskVisual(element, context.flags) ||
            (requireDimensions &&
              !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isSubstantialVisual */.hb)(
                element,
                48,
              ))
          ) {
            continue;
          }
          context.mark(
            element,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.VISUAL,
            confidence,
          );
        }
      }

      const mediaHandler = Object.freeze({
        ...definition,
        process(roots, context) {
          markVisuals(roots, ["main img", "main video", "main canvas"], "partial", context, true);
          markVisuals(roots, EXACT_MEDIA_SELECTORS, "exact", context, false);
        },
      });

      /* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = mediaHandler;

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "A",
        0,
        /* export default binding */ __WEBPACK_DEFAULT_EXPORT__,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/surfaces/messages.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* unused harmony export messagesHandler */
      /* harmony import */ var _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/masking/constants.js");
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );

      const definition =
        _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .SURFACE_DEFINITIONS */.HH.messages;
      const MESSAGE_CONTENT_SELECTOR = '[id^="message-content-"]';
      const MESSAGE_REPLY_SELECTOR = '[id^="message-reply-context-"]';
      const MESSAGE_ACCESSORIES_SELECTOR = '[id^="message-accessories-"]';
      const PREVIEW_MESSAGE_SELECTORS = Object.freeze([
        MESSAGE_CONTENT_SELECTOR,
        MESSAGE_REPLY_SELECTOR,
      ]);
      const ATTACHMENT_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);
      const SEARCH_CONTROL_EXACT_SELECTORS = Object.freeze([
        '[role="searchbox"]',
        'input[type="search"]',
      ]);
      const SEARCH_CONTROL_PARTIAL_SELECTORS = Object.freeze([
        '[role="search"]',
        'input[aria-label^="Search" i]',
        'input[placeholder^="Search" i]',
        'button[aria-label^="Search" i]',
        '[role="button"][aria-label^="Search" i]',
        '[role="combobox"][aria-label^="Search" i]',
      ]);
      const SEARCH_CHROME_SELECTORS = Object.freeze([
        ...SEARCH_CONTROL_EXACT_SELECTORS,
        ...SEARCH_CONTROL_PARTIAL_SELECTORS,
      ]);
      const SEARCH_CHROME_SELECTOR = SEARCH_CHROME_SELECTORS.join(",");
      const SEARCH_CHROME_MARKS = new WeakSet();
      const SEARCH_CHROME_CONFIDENCE = new WeakMap();

      const PREVIEW_CLASSIFIERS = Object.freeze([
        Object.freeze({
          flag: "searchResults",
          exact: Object.freeze([
            '[data-list-item-id^="search-result-"]',
            '[data-list-item-id^="search-results-"]',
            '[id^="search-results-"]',
          ]),
          partial: Object.freeze(['[role="search"]', '[aria-label="Search Results" i]']),
        }),
        Object.freeze({
          flag: "inboxPreviews",
          exact: Object.freeze([
            '[data-list-item-id^="inbox-"]',
            '[id^="inbox-message-"]',
            '[id^="inbox-preview-"]',
          ]),
          partial: Object.freeze(['[aria-label="Inbox" i]']),
        }),
        Object.freeze({
          flag: "pinnedPreviews",
          exact: Object.freeze([
            '[data-list-item-id^="pinned-message-"]',
            '[data-list-item-id^="pinned-messages-"]',
            '[id^="pinned-message-"]',
            '[id^="pinned-messages-"]',
          ]),
          partial: Object.freeze(['[aria-label="Pinned Messages" i]']),
        }),
      ]);

      function markMatches(roots, selectors, confidence, context) {
        for (const element of (0,
        _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(roots, selectors)) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element)) {
            context.mark(
              element,
              _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
              confidence,
            );
          }
        }
      }

      function markPreviewMessages(containers, confidence, context) {
        for (const container of containers) {
          if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(container))
            continue;
          markMatches([container], PREVIEW_MESSAGE_SELECTORS, confidence, context);
        }
      }

      function isAttachmentUrl(value, baseURI) {
        if (typeof value !== "string" || !value) return false;

        try {
          const url = new URL(value, baseURI);
          return (
            ATTACHMENT_HOSTS.has(url.hostname.toLowerCase()) &&
            url.pathname.startsWith("/attachments/")
          );
        } catch {
          return false;
        }
      }

      function hasVisualDescendant(element) {
        try {
          return Boolean(element.querySelector("img, video, canvas"));
        } catch {
          return false;
        }
      }

      function attachmentBasename(element, baseURI) {
        const href = element.getAttribute?.("href");
        if (!isAttachmentUrl(href, baseURI)) return "";

        try {
          const { pathname } = new URL(href, baseURI);
          const basename = pathname.split("/").filter(Boolean).at(-1) ?? "";
          return decodeURIComponent(basename).trim();
        } catch {
          return "";
        }
      }

      function isConfidentFilename(element, baseURI) {
        if (hasVisualDescendant(element)) return false;

        const visibleText = (0,
        _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizedVisibleText */.Rm)(element);
        if (!visibleText) return false;

        if (element.matches?.('[data-list-item-id^="attachment-filename-"]')) return true;
        if (element.matches?.('[id^="attachment-filename-"]')) return true;
        if (!element.matches?.("a[download], a[href]")) return false;

        const download = element.getAttribute("download")?.trim();
        if (element.hasAttribute("download")) {
          return (
            download === "" ||
            download.localeCompare(visibleText, undefined, { sensitivity: "base" }) === 0
          );
        }

        const basename = attachmentBasename(element, baseURI);
        return basename.localeCompare(visibleText, undefined, { sensitivity: "base" }) === 0;
      }

      function markAccessoryContent(roots, context) {
        const accessories = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          MESSAGE_ACCESSORIES_SELECTOR,
        );
        const baseURI = context.document?.baseURI;

        if (context.flags.embeds) {
          markMatches(accessories, ["article", '[role="article"]', "iframe"], "exact", context);
        }

        if (context.flags.attachments) {
          markMatches(
            accessories,
            ['[data-list-item-id^="attachment-"]', "a[download]", "audio"],
            "exact",
            context,
          );

          for (const element of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(accessories, [
            "a[href]",
            "img[src]",
            "video[src]",
          ])) {
            const source = element.getAttribute("href") ?? element.getAttribute("src");
            if (
              !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element) &&
              isAttachmentUrl(source, baseURI)
            ) {
              context.mark(
                element,
                _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
                "exact",
              );
            }
          }
        }

        if (context.flags.filenames) {
          for (const element of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(accessories, [
            '[data-list-item-id^="attachment-filename-"]',
            '[id^="attachment-filename-"]',
            "a[download]",
            "a[href]",
          ])) {
            if (
              !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element) &&
              isConfidentFilename(element, baseURI)
            ) {
              context.mark(
                element,
                _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
                "exact",
              );
            }
          }
        }
      }

      function markPreviewContent(roots, context) {
        const allPreviewFlagsEnabled = PREVIEW_CLASSIFIERS.every(
          ({ flag }) => context.flags[flag] === true,
        );

        if (allPreviewFlagsEnabled) {
          markMatches(
            roots,
            [
              `[role="dialog"] ${MESSAGE_CONTENT_SELECTOR}`,
              `[role="dialog"] ${MESSAGE_REPLY_SELECTOR}`,
              `[role="complementary"] ${MESSAGE_CONTENT_SELECTOR}`,
              `[role="complementary"] ${MESSAGE_REPLY_SELECTOR}`,
            ],
            "partial",
            context,
          );
        }

        for (const classifier of PREVIEW_CLASSIFIERS) {
          if (!context.flags[classifier.flag]) continue;
          markPreviewMessages(
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
              roots,
              classifier.partial,
            ),
            "partial",
            context,
          );
          markPreviewMessages(
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
              roots,
              classifier.exact,
            ),
            "exact",
            context,
          );
        }
      }

      function markSearchChrome(roots, context) {
        if (!context.flags.searchResults) return;

        const candidates = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          SEARCH_CHROME_SELECTOR,
        );
        for (const root of roots) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isElement */.vq)(root)) continue;
          for (let current = root; current; current = current.parentElement) {
            if (SEARCH_CHROME_MARKS.has(current)) candidates.add(current);
          }
          for (const marked of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [root],
            `[${definition.attribute}]`,
          )) {
            if (SEARCH_CHROME_MARKS.has(marked)) candidates.add(marked);
          }
        }

        for (const candidate of candidates) {
          const exact = SEARCH_CONTROL_EXACT_SELECTORS.some((selector) =>
            candidate.matches?.(selector),
          );
          const partial = SEARCH_CONTROL_PARTIAL_SELECTORS.some((selector) =>
            candidate.matches?.(selector),
          );
          const nextConfidence = exact ? "exact" : partial ? "partial" : null;
          const wasMarked = SEARCH_CHROME_MARKS.has(candidate);
          if (
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(candidate) ||
            !nextConfidence
          ) {
            if (wasMarked) context.unmark(candidate);
            SEARCH_CHROME_MARKS.delete(candidate);
            SEARCH_CHROME_CONFIDENCE.delete(candidate);
            continue;
          }

          if (wasMarked && SEARCH_CHROME_CONFIDENCE.get(candidate) !== nextConfidence) {
            context.unmark(candidate);
          }

          context.mark(
            candidate,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
            nextConfidence,
          );
          SEARCH_CHROME_MARKS.add(candidate);
          SEARCH_CHROME_CONFIDENCE.set(candidate, nextConfidence);
        }
      }

      const messagesHandler = Object.freeze({
        ...definition,
        process(roots, context) {
          if (context.flags.messageText) {
            const coarseContainers = (0,
            _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
              roots,
              '[data-list-item-id^="chat-messages"]',
            );
            for (const container of coarseContainers) {
              if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(container))
                continue;
              const hasExactContent = Boolean(container.querySelector?.(MESSAGE_CONTENT_SELECTOR));
              if (
                !hasExactContent &&
                (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .hasMeaningfulContent */.MG)(
                  container,
                )
              ) {
                context.mark(
                  container,
                  _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
                  "partial",
                );
              }
            }
          }

          if (context.flags.messageText) {
            markMatches(roots, MESSAGE_CONTENT_SELECTOR, "exact", context);
          }
          if (context.flags.replies) {
            markMatches(roots, MESSAGE_REPLY_SELECTOR, "exact", context);
          }

          markAccessoryContent(roots, context);

          if (context.flags.links) {
            markMatches(roots, `${MESSAGE_CONTENT_SELECTOR} a[href]`, "exact", context);
          }

          markSearchChrome(roots, context);
          markPreviewContent(roots, context);
        },
      });

      /* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = messagesHandler;

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "A",
        0,
        /* export default binding */ __WEBPACK_DEFAULT_EXPORT__,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/surfaces/notifications.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* unused harmony export notificationsHandler */
      /* harmony import */ var _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/masking/constants.js");
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );

      const definition =
        _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .SURFACE_DEFINITIONS */.HH
          .notifications;
      const NOTIFICATION_MARK_SELECTOR = `[${definition.attribute}]`;
      const NOTIFICATION_CONTAINER_SELECTORS = Object.freeze([
        '[role="region"][aria-label*="notification" i]',
        '[role="dialog"][aria-label*="notification" i]',
        '[role="list"][aria-label*="notification" i]',
        '[role="alert"][aria-label*="notification" i]',
      ]);
      const STANDALONE_ALERT_SELECTOR = '[role="alert"]';
      const STANDALONE_ALERT_EXCLUDED_CONTEXT_SELECTOR = [
        "main",
        '[role="main"]',
        "nav",
        '[role="navigation"]',
        "form",
        '[role="form"]',
        "dialog",
        '[role="dialog"]',
        "[data-list-id]",
        "[data-list-item-id]",
        '[id^="user-profile-"]',
        '[id="account-panel"]',
      ].join(", ");

      function collectNotificationContainers(roots) {
        const containers = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          NOTIFICATION_CONTAINER_SELECTORS,
        );

        for (const root of roots) {
          if (!root?.closest) continue;
          for (const selector of NOTIFICATION_CONTAINER_SELECTORS) {
            try {
              const ancestor = root.closest(selector);
              if (ancestor) containers.add(ancestor);
            } catch {
              // Static semantic selectors are isolated from unsupported DOM implementations.
            }
          }
        }

        return containers;
      }

      function collectStandaloneAlerts(roots) {
        const alerts = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          STANDALONE_ALERT_SELECTOR,
        );

        for (const root of roots) {
          if (!root?.closest) continue;
          try {
            const alert = root.closest(STANDALONE_ALERT_SELECTOR);
            if (alert) alerts.add(alert);
          } catch {
            // Static semantic selectors are isolated from unsupported DOM implementations.
          }
        }

        return alerts;
      }

      function isStandaloneAlert(element) {
        try {
          return !element.closest(STANDALONE_ALERT_EXCLUDED_CONTEXT_SELECTOR);
        } catch {
          return false;
        }
      }

      function collectTouchedNotificationMarks(roots) {
        const marked = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          NOTIFICATION_MARK_SELECTOR,
        );
        for (const root of roots) {
          if (!root?.closest) continue;
          try {
            const ancestor = root.closest(NOTIFICATION_MARK_SELECTOR);
            if (ancestor) marked.add(ancestor);
          } catch {
            // Static semantic selectors are isolated from unsupported DOM implementations.
          }
        }
        return marked;
      }

      const notificationsHandler = Object.freeze({
        ...definition,
        process(roots, context) {
          if (context.flags.notifications !== true) return;

          for (const element of collectTouchedNotificationMarks(roots)) context.unmark(element);

          for (const container of collectNotificationContainers(roots)) {
            if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(container))
              continue;

            const partialMatches = (0,
            _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
              [container],
              ['[aria-live="polite"]', '[aria-live="assertive"]', '[role="status"]'],
            );
            for (const element of partialMatches) {
              if (
                (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element) ||
                !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .hasMeaningfulContent */.MG)(
                  element,
                )
              )
                continue;
              context.mark(
                element,
                _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
                "partial",
              );
            }

            const exactMatches = (0,
            _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
              [container],
              '[role="alert"]',
            );
            for (const element of exactMatches) {
              if (
                (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element) ||
                !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .hasMeaningfulContent */.MG)(
                  element,
                )
              )
                continue;
              context.mark(
                element,
                _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
                "exact",
              );
            }
          }

          for (const element of collectStandaloneAlerts(roots)) {
            if (
              (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(element) ||
              !isStandaloneAlert(element) ||
              !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .hasMeaningfulContent */.MG)(element)
            ) {
              continue;
            }
            context.mark(
              element,
              _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
              "exact",
            );
          }
        },
      });

      /* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = notificationsHandler;

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "A",
        0,
        /* export default binding */ __WEBPACK_DEFAULT_EXPORT__,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/surfaces/profileContainers.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* harmony export */ __webpack_require__.d(__webpack_exports__, {
        /* harmony export */ U: () => /* binding */ collectProfileContainers,
        /* harmony export */
      });
      /* unused harmony export EXACT_PROFILE_SELECTORS */
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );

      const EXACT_PROFILE_SELECTORS = Object.freeze([
        '[id^="user-profile-"]:not([id^="user-profile-role-"])',
        '[data-list-id^="user-profile"]:not([data-list-id^="user-profile-role"])',
        '[data-list-item-id^="user-profile-"]:not([data-list-item-id^="user-profile-role-"])',
      ]);
      const SIDEBAR_SELECTORS = Object.freeze(["aside", '[role="complementary"]']);

      function collectContainers(roots, selectors) {
        const selectorList = Array.isArray(selectors) ? selectors : [selectors];
        const selector = selectorList.join(",");
        const matches = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .collectMatches */.AU)(
          roots,
          selector,
        );

        for (const root of roots) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .isElement */.vq)(root)) continue;
          for (let current = root; current; current = current.parentElement) {
            try {
              if (current.matches(selector)) matches.add(current);
            } catch {
              // Static semantic selectors are isolated from unsupported DOM implementations.
            }
          }
        }

        return matches;
      }

      function hasSubstantialImage(container, minimumSize) {
        for (const image of (0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .collectMatches */.AU)(
          [container],
          ["img", "canvas", 'svg[role="img"]:not([aria-hidden="true"])'],
        )) {
          if (
            !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .isPluginOwned */.ZP)(image) &&
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .isSubstantialVisual */.hb)(
              image,
              minimumSize,
            ) &&
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .isCompactSquareVisual */.fz)(image)
          ) {
            return true;
          }
        }
        return false;
      }

      function hasProfileSemanticEvidence(container) {
        const label = container.getAttribute?.("aria-label")?.trim().toLowerCase() ?? "";
        if (label.includes("profile")) return true;

        return Boolean(
          container.querySelector?.(
            [
              '[role="status"]',
              '[aria-label="Roles" i]',
              '[aria-label^="Role:" i]',
              '[data-list-id^="user-profile-role"]',
              '[data-list-item-id^="user-profile-role"]',
              '[id^="user-profile-role-"]',
            ].join(","),
          ),
        );
      }

      function isLikelyProfileDialog(element) {
        return (
          hasSubstantialImage(element, 48) &&
          hasProfileSemanticEvidence(element) &&
          Boolean(element.querySelector?.('button, [role="button"]'))
        );
      }

      function isLikelyProfileSidebar(element) {
        if (element.querySelector?.('[data-list-item-id^="members-"]')) return false;
        if (!hasSubstantialImage(element, 64)) return false;
        if (!hasProfileSemanticEvidence(element)) return false;
        return Boolean(element.querySelector?.('button, [role="button"]'));
      }

      function overlapsExactProfile(container, exactProfiles) {
        for (const exact of exactProfiles) {
          if (container === exact || exact.contains(container)) return true;
        }
        return false;
      }

      function collectProfileContainers(roots) {
        const candidates = [];
        const exactCandidates = [...collectContainers(roots, EXACT_PROFILE_SELECTORS)];
        const exactProfiles = exactCandidates.filter(
          (element) =>
            !exactCandidates.some((outer) => outer !== element && outer.contains?.(element)),
        );

        for (const element of exactProfiles) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .isPluginOwned */.ZP)(element))
            candidates.push({ confidence: "exact", element });
        }

        for (const element of collectContainers(roots, '[role="dialog"]')) {
          if (
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .isPluginOwned */.ZP)(element) ||
            overlapsExactProfile(element, exactProfiles) ||
            !isLikelyProfileDialog(element)
          ) {
            continue;
          }
          candidates.push({ confidence: "partial", element });
        }

        for (const element of collectContainers(roots, SIDEBAR_SELECTORS)) {
          if (
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .isPluginOwned */.ZP)(element) ||
            overlapsExactProfile(element, exactProfiles) ||
            !isLikelyProfileSidebar(element)
          ) {
            continue;
          }
          candidates.push({ confidence: "partial", element });
        }

        return candidates.filter(
          ({ element }) =>
            !candidates.some(
              ({ element: outer }) => outer !== element && outer.contains?.(element),
            ),
        );
      }

      /***/
    },

    /***/ "./src/surfaces/profileRoles.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* harmony export */ __webpack_require__.d(__webpack_exports__, {
        /* harmony export */ Ur: () => /* binding */ closestProfileRoleContext,
        /* harmony export */ oM: () => /* binding */ collectProfileRoleContainers,
        /* harmony export */
      });
      /* unused harmony exports profileRoleConfidence, EXACT_PROFILE_ROLE_SELECTORS */
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );

      const EXACT_PROFILE_ROLE_SELECTORS = Object.freeze([
        '[data-list-id^="user-profile-role"]',
        '[data-list-item-id^="user-profile-role"]',
        '[id^="user-profile-role-"]',
      ]);

      const PROFILE_ROLE_CANDIDATE_SELECTORS = Object.freeze([
        ...EXACT_PROFILE_ROLE_SELECTORS,
        "[aria-label]",
        '[role="list"][aria-labelledby]',
      ]);

      function normalizedLabel(value) {
        return String(value ?? "")
          .replace(/\s+/gu, " ")
          .trim()
          .toLowerCase();
      }

      function referencedElements(container, attribute) {
        const matches = new Set();
        const documentRef = container.ownerDocument;
        if (!documentRef?.getElementById) return matches;

        for (const id of (container.getAttribute?.(attribute) ?? "").split(/\s+/u)) {
          if (!id) continue;
          const target = documentRef.getElementById(id);
          if (target && target !== container) matches.add(target);
        }

        return matches;
      }

      function hasRolesLabel(element) {
        const label = normalizedLabel(element.getAttribute?.("aria-label"));
        return label === "roles" || label.startsWith("role:") || label.startsWith("roles:");
      }

      function hasRolesHeading(element) {
        if (!element.matches?.('[role="list"][aria-labelledby]')) return false;
        for (const heading of referencedElements(element, "aria-labelledby")) {
          if (
            normalizedLabel(
              (0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .normalizedVisibleText */.Rm)(
                heading,
              ),
            ) === "roles"
          )
            return true;
        }
        return false;
      }

      function profileRoleConfidence(element) {
        if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .isElement */.vq)(element))
          return null;
        if (EXACT_PROFILE_ROLE_SELECTORS.some((selector) => element.matches?.(selector))) {
          return "exact";
        }
        return hasRolesLabel(element) || hasRolesHeading(element) ? "partial" : null;
      }

      function collectProfileRoleContainers(container) {
        const matches = [];
        for (const element of (0,
        _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .collectMatches */.AU)(
          [container],
          PROFILE_ROLE_CANDIDATE_SELECTORS,
        )) {
          const confidence = profileRoleConfidence(element);
          if (confidence) matches.push({ confidence, element });
        }
        return matches;
      }

      function closestProfileRoleContext(element, boundary) {
        if (
          !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .isElement */.vq)(element) ||
          !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_0__ /* .isElement */.vq)(boundary) ||
          !boundary.contains?.(element)
        )
          return null;

        for (let current = element; current; current = current.parentElement) {
          if (profileRoleConfidence(current)) return current;
          if (current === boundary) break;
        }
        return null;
      }

      /***/
    },

    /***/ "./src/surfaces/profiles.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* unused harmony export profilesHandler */
      /* harmony import */ var _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/masking/constants.js");
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );
      /* harmony import */ var _profileContainers_js__WEBPACK_IMPORTED_MODULE_2__ =
        __webpack_require__("./src/surfaces/profileContainers.js");
      /* harmony import */ var _profileRoles_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(
        "./src/surfaces/profileRoles.js",
      );

      const definition =
        _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .SURFACE_DEFINITIONS */.HH.profiles;
      const PROFILE_MARK_OWNER = new WeakMap();
      const PROFILE_REGIONS = new WeakSet();
      const PROFILE_REGION_STATE = new WeakMap();

      function referencedElements(container, attribute) {
        const matches = new Set();
        const documentRef = container.ownerDocument;
        if (!documentRef?.getElementById) return matches;

        for (const id of (container.getAttribute(attribute) ?? "").split(/\s+/u)) {
          if (!id) continue;
          const target = documentRef.getElementById(id);
          if (target && target !== container && container.contains(target)) matches.add(target);
        }
        return matches;
      }

      function markProfileIdentity(container, confidence, context) {
        const targets = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [container],
          [
            "header h1",
            "header h2",
            "header h3",
            "header h4",
            "header h5",
            "header h6",
            'header [role="heading"]',
            '[role="banner"] [role="heading"]',
            '[role="banner"] h1',
            '[role="banner"] h2',
            '[role="banner"] h3',
          ],
        );
        for (const target of referencedElements(container, "aria-labelledby")) targets.add(target);
        for (const target of targets) {
          if (
            target === container ||
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(target)
          )
            continue;
          context.mark(
            target,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
            confidence,
          );
        }
      }

      function markActivities(container, confidence, context) {
        const targets = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [container],
          ['[role="status"]', '[aria-live]:not([aria-live="off"])', "time[datetime]"],
        );
        for (const target of referencedElements(container, "aria-describedby")) targets.add(target);
        for (const target of targets) {
          if (
            target === container ||
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(target)
          )
            continue;
          context.mark(
            target,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
            confidence,
          );
        }
      }

      function isExternalAccountLink(anchor, documentRef) {
        try {
          const url = new URL(anchor.href, documentRef.baseURI);
          if (url.protocol !== "http:" && url.protocol !== "https:") return false;
          const hostname = url.hostname.toLowerCase();
          return (
            hostname !== documentRef.location?.hostname?.toLowerCase() &&
            hostname !== "discord.com" &&
            !hostname.endsWith(".discord.com") &&
            hostname !== "discordapp.com" &&
            !hostname.endsWith(".discordapp.com")
          );
        } catch {
          return false;
        }
      }

      function markConnectedAccounts(container, confidence, context) {
        for (const anchor of (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [container],
          "a[href]",
        )) {
          if (
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(anchor) ||
            !isExternalAccountLink(anchor, context.document)
          )
            continue;
          const accountItem = anchor.closest?.('li, [role="listitem"]');
          const accountList = accountItem?.closest?.('ul, ol, [role="list"]');
          if (
            !accountItem ||
            !accountList ||
            accountItem === container ||
            !container.contains(accountItem) ||
            !container.contains(accountList)
          ) {
            continue;
          }
          context.mark(
            accountItem,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
            confidence,
          );
        }
      }

      function markRoles(container, context) {
        for (const { confidence: roleConfidence, element: target } of (0,
        _profileRoles_js__WEBPACK_IMPORTED_MODULE_3__ /* .collectProfileRoleContainers */.oM)(
          container,
        )) {
          if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(target))
            continue;
          context.mark(
            target,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
            roleConfidence,
          );
        }
      }

      function collectTouchedProfileRegions(roots) {
        const regions = new Set();

        function addTrackedAncestors(element) {
          for (let current = element; current; current = current.parentElement) {
            if (PROFILE_REGIONS.has(current)) regions.add(current);
          }
        }

        for (const root of roots) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isElement */.vq)(root)) continue;
          const rootOwner = profileMarkOwner(root);
          if (rootOwner) regions.add(rootOwner);
          for (const marked of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [root],
            `[${definition.attribute}]`,
          )) {
            const owner = profileMarkOwner(marked);
            if (owner) regions.add(owner);
          }
        }

        for (const root of roots) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isElement */.vq)(root)) continue;
          addTrackedAncestors(root);
          if (PROFILE_REGIONS.has(root)) regions.add(root);
        }

        return regions;
      }

      function trackedProfileMarks(region) {
        return new Map(PROFILE_REGION_STATE.get(region)?.marks ?? []);
      }

      function profileMarkOwner(element) {
        return PROFILE_MARK_OWNER.get(element)?.deref?.() ?? null;
      }

      function releaseProfileMark(region, element, context) {
        const owner = profileMarkOwner(element);
        if (owner && owner !== region) return;
        context.unmark(element);
        if (owner === region) PROFILE_MARK_OWNER.delete(element);
      }

      function profileTrackingContext(region, previousMarks, context, nextMarks) {
        return {
          ...context,
          mark(element, mode, confidence, alias) {
            const previousConfidence = previousMarks.get(element);
            if (previousConfidence && previousConfidence !== confidence) context.unmark(element);
            context.mark(element, mode, confidence, alias);
            PROFILE_MARK_OWNER.set(element, new WeakRef(region));
            nextMarks.set(element, confidence);
          },
        };
      }

      function processProfile(container, confidence, context) {
        if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(container))
          return;
        if (
          context.flags.profiles &&
          context.flags.activities &&
          context.flags.connectedAccounts &&
          context.flags.roles
        ) {
          context.mark(
            container,
            _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.CONCEAL,
            confidence,
          );
          return;
        }
        if (context.flags.profiles) markProfileIdentity(container, confidence, context);
        if (context.flags.activities) markActivities(container, confidence, context);
        if (context.flags.connectedAccounts) {
          markConnectedAccounts(container, confidence, context);
        }
        if (context.flags.roles) markRoles(container, context);
      }

      function reconcileProfile(container, confidence, context) {
        const previousMarks = trackedProfileMarks(container);
        if (
          !confidence ||
          (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(container)
        ) {
          for (const marked of previousMarks.keys()) releaseProfileMark(container, marked, context);
          PROFILE_REGIONS.delete(container);
          PROFILE_REGION_STATE.delete(container);
          return;
        }

        PROFILE_REGIONS.add(container);
        const nextMarks = new Map();
        processProfile(
          container,
          confidence,
          profileTrackingContext(container, previousMarks, context, nextMarks),
        );
        for (const marked of previousMarks.keys()) {
          if (!nextMarks.has(marked)) releaseProfileMark(container, marked, context);
        }
        PROFILE_REGION_STATE.set(container, { marks: nextMarks });
      }

      const profilesHandler = Object.freeze({
        ...definition,
        process(roots, context) {
          const recognized = new Map(
            (0,
            _profileContainers_js__WEBPACK_IMPORTED_MODULE_2__ /* .collectProfileContainers */.U)(
              roots,
            ).map(({ confidence, element }) => [element, confidence]),
          );
          const regions = collectTouchedProfileRegions(roots);
          for (const element of recognized.keys()) regions.add(element);

          for (const element of regions) {
            if (!recognized.has(element)) reconcileProfile(element, null, context);
          }
          for (const element of regions) {
            if (recognized.has(element))
              reconcileProfile(element, recognized.get(element), context);
          }
        },
      });

      /* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = profilesHandler;

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "A",
        0,
        /* export default binding */ __WEBPACK_DEFAULT_EXPORT__,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/surfaces/servers.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* unused harmony export serversHandler */
      /* harmony import */ var _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/masking/constants.js");
      /* harmony import */ var _helpers_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(
        "./src/surfaces/helpers.js",
      );

      const definition =
        _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .SURFACE_DEFINITIONS */.HH.servers;
      const VISUAL_SELECTORS = ["img", "canvas", 'svg[role="img"]:not([aria-hidden="true"])'];
      const SERVER_EXACT_SELECTOR = '[data-list-item-id^="guildsnav___"]';
      const SERVER_PARTIAL_SELECTOR = '[role="tree"] [role="treeitem"]';
      const SERVER_SELECTORS = Object.freeze([SERVER_EXACT_SELECTOR, SERVER_PARTIAL_SELECTOR]);
      const TOOLTIP_SELECTOR = '[role="tooltip"]';
      const SERVER_EVIDENCE_CACHE = new WeakMap();

      function normalizedEvidence(value) {
        return String(value ?? "")
          .replace(/\s+/gu, " ")
          .trim()
          .toLowerCase();
      }

      function referencedIds(element, attribute) {
        return (element.getAttribute?.(attribute) ?? "").split(/\s+/u).filter(Boolean);
      }

      function referencedLabels(container) {
        const labels = new Set();
        const documentRef = container.ownerDocument;
        if (!documentRef?.getElementById) return labels;

        for (const id of (container.getAttribute("aria-labelledby") ?? "").split(/\s+/u)) {
          if (!id) continue;
          const label = documentRef.getElementById(id);
          if (label && label !== container && container.contains(label)) labels.add(label);
        }
        return labels;
      }

      function compactVisuals(container) {
        return [
          ...(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [container],
            VISUAL_SELECTORS,
          ),
        ].filter(
          (visual) =>
            !(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(visual) &&
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isCompactSquareVisual */.fz)(visual),
        );
      }

      function rootsTouchServerNavigation(roots, hasMatchedServer) {
        if (hasMatchedServer) return true;

        for (const root of roots) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isElement */.vq)(root)) continue;
          try {
            if (root.closest(SERVER_SELECTORS.join(","))) return true;
          } catch {
            // Static selectors are isolated from incomplete DOM implementations.
          }
        }

        return false;
      }

      function serverTooltipEvidence(documentRef) {
        const describedIds = new Set();
        const names = new Set();
        const sources = [];

        for (const server of (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [documentRef],
          SERVER_SELECTORS,
        )) {
          if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(server))
            continue;
          sources.push(new WeakRef(server));

          const visibleText = normalizedEvidence(
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizedVisibleText */.Rm)(server),
          );
          if (visibleText) names.add(visibleText);

          for (const owner of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [server],
            "[aria-describedby], [aria-label], [aria-labelledby], [data-dnd-name], [title]",
          )) {
            for (const id of referencedIds(owner, "aria-describedby")) describedIds.add(id);

            for (const attribute of ["aria-label", "data-dnd-name", "title"]) {
              const value = normalizedEvidence(owner.getAttribute(attribute));
              if (value) names.add(value);
            }

            for (const id of referencedIds(owner, "aria-labelledby")) {
              const label = documentRef.getElementById?.(id);
              const value = normalizedEvidence(
                (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizedVisibleText */.Rm)(
                  label,
                ),
              );
              if (value) names.add(value);
            }
          }
        }

        return { describedIds, names, sources };
      }

      function serverEvidenceIsCurrent(evidence) {
        if (!evidence) return false;

        return evidence.sources.every((reference) => {
          const source = reference.deref();
          if (
            !source?.isConnected ||
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(source)
          )
            return false;
          return SERVER_SELECTORS.some((selector) => source.matches?.(selector));
        });
      }

      function cachedServerTooltipEvidence(documentRef, refresh) {
        const existing = SERVER_EVIDENCE_CACHE.get(documentRef);
        const refreshed = refresh || !existing || !serverEvidenceIsCurrent(existing);
        if (refreshed) {
          SERVER_EVIDENCE_CACHE.set(documentRef, {
            ...serverTooltipEvidence(documentRef),
            marked: existing?.marked ?? new WeakSet(),
          });
        }
        return { evidence: SERVER_EVIDENCE_CACHE.get(documentRef), refreshed };
      }

      function markServerTooltips(roots, context, hasMatchedServer) {
        if (!context.flags.servers) return;

        const tooltips = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          roots,
          TOOLTIP_SELECTOR,
        );
        const serverNavigationTouched = rootsTouchServerNavigation(roots, hasMatchedServer);
        const { evidence, refreshed } = cachedServerTooltipEvidence(
          context.document,
          serverNavigationTouched,
        );
        const { describedIds, marked, names } = evidence;

        for (const root of roots) {
          if (!(0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isElement */.vq)(root)) continue;
          for (let current = root; current; current = current.parentElement) {
            if (marked.has(current)) tooltips.add(current);
          }
          for (const candidate of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [root],
            `[${definition.attribute}]`,
          )) {
            if (marked.has(candidate)) tooltips.add(candidate);
          }
          if (!serverNavigationTouched) {
            for (const id of describedIds) {
              const describedTarget = context.document.getElementById?.(id);
              if (describedTarget && root.contains?.(describedTarget))
                tooltips.add(describedTarget);
            }
          }
        }

        if (serverNavigationTouched || refreshed) {
          for (const tooltip of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [context.document],
            TOOLTIP_SELECTOR,
          )) {
            tooltips.add(tooltip);
          }
          for (const candidate of (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            [context.document],
            `[${definition.attribute}]`,
          )) {
            if (marked.has(candidate)) tooltips.add(candidate);
          }
          for (const id of describedIds) {
            const describedTarget = context.document.getElementById?.(id);
            if (describedTarget) tooltips.add(describedTarget);
          }
        }

        for (const tooltip of tooltips) {
          if (
            !tooltip.isConnected ||
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(tooltip)
          ) {
            context.unmark(tooltip);
            marked.delete(tooltip);
            continue;
          }

          const descriptorMatch = Boolean(tooltip.id && describedIds.has(tooltip.id));
          const visibleText = normalizedEvidence(
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizedVisibleText */.Rm)(tooltip),
          );
          const nameMatch = Boolean(visibleText && names.has(visibleText));
          if (!descriptorMatch && !nameMatch) {
            context.unmark(tooltip);
            marked.delete(tooltip);
            continue;
          }

          (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markAliasOrConceal */.Sv)(
            tooltip,
            "server",
            descriptorMatch ? "exact" : "partial",
            context,
          );
          marked.add(tooltip);
        }
      }

      function markServerName(container, confidence, context) {
        const labels = (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
          [container],
          [
            '[role="heading"]',
            "header h1",
            "header h2",
            "header h3",
            "header h4",
            "header h5",
            "header h6",
          ],
        );
        for (const label of referencedLabels(container)) labels.add(label);

        for (const label of labels) {
          if (
            label === container ||
            (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(label)
          )
            continue;
          (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markAliasOrConceal */.Sv)(
            label,
            "server",
            confidence,
            context,
          );
        }
      }

      function processServer(container, confidence, context, requireVisualEvidence) {
        if ((0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .isPluginOwned */.ZP)(container))
          return;
        const visuals = compactVisuals(container);
        if (requireVisualEvidence && visuals.length === 0) return;

        if (context.flags.servers && context.flags.serverIcons) {
          (0, _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .markContainerAliasOrVisual */.Sq)(
            container,
            "server",
            confidence,
            context,
          );
          return;
        }
        if (context.flags.servers) markServerName(container, confidence, context);
        if (context.flags.serverIcons) {
          for (const visual of visuals)
            context.mark(
              visual,
              _masking_constants_js__WEBPACK_IMPORTED_MODULE_0__ /* .MASK_MODES */.Iu.VISUAL,
              confidence,
            );
        }
      }

      const serversHandler = Object.freeze({
        ...definition,
        process(roots, context) {
          const partialServers = (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            roots,
            SERVER_PARTIAL_SELECTOR,
          );
          for (const element of partialServers) {
            processServer(element, "partial", context, true);
          }

          const exactServers = (0,
          _helpers_js__WEBPACK_IMPORTED_MODULE_1__ /* .collectMatches */.AU)(
            roots,
            SERVER_EXACT_SELECTOR,
          );
          for (const element of exactServers) {
            processServer(element, "exact", context, false);
          }

          markServerTooltips(roots, context, partialServers.size > 0 || exactServers.size > 0);
        },
      });

      /* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = serversHandler;

      /* harmony export */ __webpack_require__.d(__webpack_exports__, [
        /* harmony export */ "A",
        0,
        /* export default binding */ __WEBPACK_DEFAULT_EXPORT__,
        /* harmony export */
      ]);

      /***/
    },

    /***/ "./src/ui/components.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* harmony export */ __webpack_require__.d(__webpack_exports__, {
        /* harmony export */ $p: () => /* binding */ ShieldControl,
        /* harmony export */ Ks: () => /* binding */ PanicScreen,
        /* harmony export */ MF: () => /* binding */ StreamingIndicator,
        /* harmony export */
      });
      /* unused harmony export PRESET_LABELS */
      const PRESET_LABELS = Object.freeze({
        screenshot: "Screenshot",
        full: "Full Privacy",
        streaming: "Streaming",
        custom: "Custom",
      });

      function ShieldIcon({ React }) {
        return React.createElement(
          "svg",
          {
            className: "ss-shield-button__icon",
            viewBox: "0 0 24 24",
            width: "18",
            height: "18",
            "aria-hidden": true,
          },
          React.createElement("path", {
            fill: "currentColor",
            d: "M12 2 20 5.5v5.8c0 5.1-3.4 8.9-8 10.7-4.6-1.8-8-5.6-8-10.7V5.5L12 2Zm0 3.1L7 7.3v4c0 3.4 2 6.1 5 7.6 3-1.5 5-4.2 5-7.6v-4l-5-2.2Z",
          }),
        );
      }

      function runMenuAction(event, action) {
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.closest("details")?.removeAttribute("open");
        action?.();
      }

      function ShieldControl({
        React,
        active,
        hasProtection,
        preset,
        panic,
        reveal,
        onPanic,
        onSelectPreset,
        onToggle,
      }) {
        const label = panic
          ? "Privacy screen active"
          : reveal && active
            ? "Content temporarily revealed"
            : active && !hasProtection
              ? "ShareShield is on with no masks enabled"
              : active
                ? `${PRESET_LABELS[preset] ?? "Custom"} mode is on`
                : "ShareShield is off";
        const shortLabel = panic
          ? "Panic"
          : reveal && active
            ? "Revealed"
            : active && !hasProtection
              ? "No masks"
              : active
                ? preset === "streaming"
                  ? "Streaming on"
                  : "Shield on"
                : "ShareShield";

        return React.createElement(
          "div",
          { className: "ss-shield-control", onClick: (event) => event.stopPropagation() },
          React.createElement(
            "button",
            {
              type: "button",
              className: [
                "ss-shield-button",
                active || panic ? "ss-shield-button--active" : "",
                reveal && active ? "ss-shield-button--revealed" : "",
              ]
                .filter(Boolean)
                .join(" "),
              "aria-pressed": active || panic,
              "aria-label": `${label}. Toggle ShareShield.`,
              title: `${label}. Click to toggle.`,
              onClick: (event) => {
                event.preventDefault();
                event.stopPropagation();
                onToggle?.();
              },
            },
            React.createElement(ShieldIcon, { React }),
            React.createElement("span", { className: "ss-shield-button__label" }, shortLabel),
          ),
          React.createElement(
            "details",
            { className: "ss-shield-menu" },
            React.createElement(
              "summary",
              {
                className: "ss-shield-menu__trigger",
                "aria-label": "ShareShield quick modes",
                title: "ShareShield quick modes",
                onClick: (event) => event.stopPropagation(),
              },
              React.createElement("span", { "aria-hidden": true }, "▾"),
            ),
            React.createElement(
              "div",
              { className: "ss-shield-menu__panel" },
              React.createElement("strong", null, label),
              React.createElement("span", null, "Choose a mode and turn it on in one step."),
              Object.entries(PRESET_LABELS)
                .filter(([value]) => value !== "custom")
                .map(([value, name]) =>
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: preset === value && active ? "ss-quick-mode--selected" : "",
                      "aria-pressed": preset === value && active,
                      key: value,
                      onClick: (event) => runMenuAction(event, () => onSelectPreset?.(value)),
                    },
                    name,
                  ),
                ),
              React.createElement(
                "button",
                {
                  type: "button",
                  className: "ss-quick-mode--panic",
                  onClick: (event) => runMenuAction(event, onPanic),
                },
                "Panic screen",
              ),
            ),
          ),
        );
      }

      function PanicScreen({ React, onExit }) {
        return React.createElement(
          "main",
          {
            className: "ss-panic-screen__content",
            role: "dialog",
            "aria-modal": true,
            "aria-label": "ShareShield privacy screen",
          },
          React.createElement(
            "div",
            { className: "ss-panic-screen__mark", "aria-hidden": true },
            "🛡",
          ),
          React.createElement("h1", null, "Privacy screen"),
          React.createElement(
            "p",
            null,
            "ShareShield is covering Discord and blocking interaction.",
          ),
          React.createElement(
            "button",
            { type: "button", className: "ss-panic-screen__exit", onClick: onExit },
            "Return to Discord",
          ),
        );
      }

      function StreamingIndicator({ React, reveal = false }) {
        return React.createElement(
          "div",
          {
            className: `ss-streaming-indicator${reveal ? " ss-streaming-indicator--revealed" : ""}`,
            role: "status",
            "aria-live": "polite",
          },
          React.createElement("span", { "aria-hidden": true }, "●"),
          reveal ? " Streaming mode paused — content visible" : " Streaming mode on",
        );
      }

      /***/
    },

    /***/ "./src/ui/settingsPanel.js"(
      __unused_webpack_module,
      __webpack_exports__,
      __webpack_require__,
    ) {
      /* harmony export */ __webpack_require__.d(__webpack_exports__, {
        /* harmony export */ v: () => /* binding */ SettingsPanel,
        /* harmony export */
      });
      /* unused harmony export PROTECTION_LABELS */
      /* harmony import */ var _core_settings_js__WEBPACK_IMPORTED_MODULE_0__ =
        __webpack_require__("./src/core/settings.js");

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
        directMessages: [
          "Direct messages",
          "Names and avatars in detected direct-message navigation.",
        ],
        notifications: [
          "Notification previews",
          "In-client notification text detected inside Discord.",
        ],
        activities: ["Activity and status", "Detected activity and presence text."],
        roles: ["Role names and badges", "Detected member-group and profile role labels."],
        connectedAccounts: [
          "Connected accounts",
          "Detected connected-account sections in profiles.",
        ],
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

      const CONTENT_KEYS = Object.freeze(
        _core_settings_js__WEBPACK_IMPORTED_MODULE_0__ /* .PROTECTION_KEYS */.B7.filter(
          (key) => !IDENTITY_KEYS.includes(key),
        ),
      );

      const HOTKEY_LABELS = Object.freeze({
        toggle: ["Toggle protection", "Enables or disables the selected preset."],
        cyclePreset: [
          "Cycle preset",
          "Moves through Screenshot, Full Privacy, Streaming, and Custom.",
        ],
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

      function SettingsPanel({ React, plugin }) {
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

      /***/
    },

    /***/ "./src/styles.css"(module) {
      module.exports =
        ':root {\n  --ss-accent: #5b8cff;\n  --ss-accent-strong: #3f67d8;\n  --ss-danger: #da4a5a;\n  --ss-neutral: #202225;\n  --ss-neutral-raised: #2b2d31;\n  --ss-text: #f2f3f5;\n  --ss-muted: #b5bac1;\n}\n\nhtml.ss-active:not(.ss-reveal)\n  :where(\n    [data-ss-surface-identities="alias"],\n    [data-ss-surface-servers="alias"],\n    [data-ss-surface-channels="alias"],\n    [data-ss-surface-direct-messages="alias"]\n  ) {\n  position: relative !important;\n  color: transparent !important;\n  text-shadow: none !important;\n  -webkit-text-fill-color: transparent !important;\n}\n\nhtml.ss-active:not(.ss-reveal)\n  :where(\n    input[data-ss-surface-messages="conceal"],\n    textarea[data-ss-surface-messages="conceal"],\n    [contenteditable="true"][data-ss-surface-messages="conceal"]\n  ) {\n  caret-color: transparent !important;\n}\n\nhtml.ss-active:not(.ss-reveal)\n  :where(\n    input[data-ss-surface-messages="conceal"],\n    textarea[data-ss-surface-messages="conceal"]\n  )::placeholder {\n  color: transparent !important;\n  opacity: 0 !important;\n  -webkit-text-fill-color: transparent !important;\n}\n\nhtml.ss-active:not(.ss-reveal)\n  :where(\n    [data-ss-surface-identities="alias"],\n    [data-ss-surface-servers="alias"],\n    [data-ss-surface-channels="alias"],\n    [data-ss-surface-direct-messages="alias"]\n  )\n  > * {\n  visibility: hidden !important;\n}\n\nhtml.ss-active:not(.ss-reveal)\n  :where(\n    [data-ss-surface-identities="alias"],\n    [data-ss-surface-servers="alias"],\n    [data-ss-surface-channels="alias"],\n    [data-ss-surface-direct-messages="alias"]\n  )::after {\n  position: absolute !important;\n  inset: 50% auto auto 0 !important;\n  z-index: 2 !important;\n  max-width: 100% !important;\n  overflow: hidden !important;\n  color: var(--text-normal, var(--ss-text)) !important;\n  font: inherit !important;\n  line-height: 1.25 !important;\n  text-overflow: ellipsis !important;\n  white-space: nowrap !important;\n  content: attr(data-ss-alias) !important;\n  transform: translateY(-50%) !important;\n  -webkit-text-fill-color: var(--text-normal, var(--ss-text)) !important;\n}\n\nhtml.ss-active:not(.ss-reveal)\n  :where(\n    [data-ss-surface-identities="conceal"],\n    [data-ss-surface-servers="conceal"],\n    [data-ss-surface-channels="conceal"],\n    [data-ss-surface-direct-messages="conceal"],\n    [data-ss-surface-messages="conceal"],\n    [data-ss-surface-media="conceal"],\n    [data-ss-surface-profiles="conceal"],\n    [data-ss-surface-account-controls="conceal"],\n    [data-ss-surface-notifications="conceal"],\n    [data-ss-surface-invites="conceal"]\n  ) {\n  position: relative !important;\n  isolation: isolate !important;\n  overflow: hidden !important;\n  min-height: 1.2em !important;\n  color: transparent !important;\n  background: var(--background-primary, var(--ss-neutral-raised)) !important;\n  background-image: none !important;\n  border-radius: 4px !important;\n  text-shadow: none !important;\n  -webkit-text-fill-color: transparent !important;\n}\n\nhtml.ss-active:not(.ss-reveal)\n  :where(\n    [data-ss-surface-identities="conceal"],\n    [data-ss-surface-servers="conceal"],\n    [data-ss-surface-channels="conceal"],\n    [data-ss-surface-direct-messages="conceal"],\n    [data-ss-surface-messages="conceal"],\n    [data-ss-surface-media="conceal"],\n    [data-ss-surface-profiles="conceal"],\n    [data-ss-surface-account-controls="conceal"],\n    [data-ss-surface-notifications="conceal"],\n    [data-ss-surface-invites="conceal"]\n  )\n  > * {\n  visibility: hidden !important;\n}\n\nhtml.ss-active:not(.ss-reveal)\n  :where(\n    [data-ss-surface-identities="conceal"],\n    [data-ss-surface-servers="conceal"],\n    [data-ss-surface-channels="conceal"],\n    [data-ss-surface-direct-messages="conceal"],\n    [data-ss-surface-messages="conceal"],\n    [data-ss-surface-media="conceal"],\n    [data-ss-surface-profiles="conceal"],\n    [data-ss-surface-account-controls="conceal"],\n    [data-ss-surface-notifications="conceal"],\n    [data-ss-surface-invites="conceal"]\n  )::after {\n  position: absolute !important;\n  inset: 0 !important;\n  z-index: 3 !important;\n  display: flex !important;\n  align-items: center !important;\n  justify-content: center !important;\n  box-sizing: border-box !important;\n  padding: 2px 8px !important;\n  color: var(--text-muted, var(--ss-muted)) !important;\n  background: var(--background-primary, var(--ss-neutral-raised)) !important;\n  font-size: 11px !important;\n  font-weight: 600 !important;\n  letter-spacing: 0.02em !important;\n  line-height: 1.2 !important;\n  text-align: center !important;\n  content: "Hidden" !important;\n  -webkit-text-fill-color: var(--text-muted, var(--ss-muted)) !important;\n}\n\nhtml.ss-active:not(.ss-reveal)\n  :where(\n    [data-ss-surface-identities="visual"],\n    [data-ss-surface-servers="visual"],\n    [data-ss-surface-channels="visual"],\n    [data-ss-surface-direct-messages="visual"],\n    [data-ss-surface-messages="visual"],\n    [data-ss-surface-media="visual"],\n    [data-ss-surface-profiles="visual"],\n    [data-ss-surface-account-controls="visual"],\n    [data-ss-surface-notifications="visual"],\n    [data-ss-surface-invites="visual"]\n  ) {\n  visibility: hidden !important;\n  background-image: none !important;\n}\n\n[data-ss-control-host],\n[data-ss-streaming-indicator],\n[data-ss-transition-shield],\n[data-ss-panic-screen] {\n  font-family: var(--font-primary, system-ui, sans-serif);\n}\n\n[data-ss-control-host] {\n  z-index: 10020;\n}\n\n.ss-control-host--header {\n  position: relative;\n  display: flex;\n  align-items: center;\n  align-self: stretch;\n  margin: 0 2px;\n  -webkit-app-region: no-drag;\n}\n\n.ss-control-host--fixed {\n  position: fixed;\n}\n\n.ss-control-host--top-right {\n  top: 18px;\n  right: 18px;\n}\n\n.ss-control-host--top-left {\n  top: 18px;\n  left: 90px;\n}\n\n.ss-control-host--bottom-right {\n  right: 18px;\n  bottom: 18px;\n}\n\n.ss-control-host--bottom-left {\n  bottom: 18px;\n  left: 18px;\n}\n\n.ss-shield-control {\n  position: relative;\n  display: inline-flex;\n  align-items: center;\n  color: var(--interactive-normal, var(--ss-muted));\n}\n\n.ss-shield-button,\n.ss-shield-menu__trigger {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  min-height: 32px;\n  color: var(--interactive-normal, var(--ss-muted));\n  background: var(--background-tertiary, var(--ss-neutral));\n  border: 1px solid transparent;\n  cursor: pointer;\n  -webkit-app-region: no-drag;\n}\n\n.ss-shield-button {\n  gap: 7px;\n  padding: 6px 10px;\n  border-radius: 8px 0 0 8px;\n  box-shadow: 0 2px 8px rgb(0 0 0 / 28%);\n}\n\n.ss-shield-menu__trigger {\n  box-sizing: border-box;\n  width: 24px;\n  padding: 0;\n  border-left-color: rgb(255 255 255 / 10%);\n  border-radius: 0 8px 8px 0;\n  box-shadow: 2px 2px 8px rgb(0 0 0 / 20%);\n  list-style: none;\n}\n\n.ss-shield-menu__trigger::-webkit-details-marker {\n  display: none;\n}\n\n.ss-shield-button:hover,\n.ss-shield-menu__trigger:hover,\n.ss-shield-menu[open] > .ss-shield-menu__trigger {\n  color: var(--interactive-hover, var(--ss-text));\n  background: var(--background-modifier-hover, #35373c);\n}\n\n.ss-shield-button:focus-visible,\n.ss-shield-menu__trigger:focus-visible,\n.ss-shield-menu__panel button:focus-visible {\n  outline: 2px solid var(--ss-accent);\n  outline-offset: 2px;\n}\n\n.ss-shield-button--active {\n  color: #fff;\n  background: var(--ss-accent-strong);\n  border-color: rgb(255 255 255 / 25%);\n}\n\n.ss-shield-button--revealed {\n  color: #fff;\n  background: #a66316;\n}\n\n.ss-shield-button__icon {\n  flex: 0 0 auto;\n}\n\n.ss-shield-button__label {\n  font-size: 12px;\n  font-weight: 700;\n  white-space: nowrap;\n}\n\n.ss-shield-menu {\n  display: flex;\n}\n\n.ss-shield-menu__panel {\n  position: absolute;\n  top: calc(100% + 8px);\n  right: 0;\n  z-index: 10021;\n  display: grid;\n  box-sizing: border-box;\n  width: 230px;\n  padding: 10px;\n  color: var(--text-normal, var(--ss-text));\n  background: var(--background-floating, var(--ss-neutral-raised));\n  border: 1px solid var(--background-modifier-accent, rgb(255 255 255 / 12%));\n  border-radius: 8px;\n  box-shadow: 0 10px 28px rgb(0 0 0 / 38%);\n}\n\n.ss-control-host--bottom-left .ss-shield-menu__panel,\n.ss-control-host--bottom-right .ss-shield-menu__panel {\n  top: auto;\n  bottom: calc(100% + 8px);\n}\n\n.ss-control-host--top-left .ss-shield-menu__panel,\n.ss-control-host--bottom-left .ss-shield-menu__panel {\n  right: auto;\n  left: 0;\n}\n\n.ss-shield-menu__panel > span {\n  margin: 3px 0 8px;\n  color: var(--text-muted, var(--ss-muted));\n  font-size: 11px;\n  line-height: 1.35;\n}\n\n.ss-shield-menu__panel button {\n  padding: 7px 8px;\n  color: inherit;\n  background: transparent;\n  border: 0;\n  border-radius: 4px;\n  text-align: left;\n  cursor: pointer;\n}\n\n.ss-shield-menu__panel button:hover,\n.ss-shield-menu__panel .ss-quick-mode--selected {\n  background: var(--background-modifier-hover, #35373c);\n}\n\n.ss-shield-menu__panel .ss-quick-mode--selected {\n  color: #fff;\n  box-shadow: inset 3px 0 var(--ss-accent);\n}\n\n.ss-shield-menu__panel .ss-quick-mode--panic {\n  margin-top: 4px;\n  color: #fff;\n  background: rgb(218 74 90 / 72%);\n}\n\n.ss-control-host--header .ss-shield-button,\n.ss-control-host--header .ss-shield-menu__trigger {\n  min-height: 28px;\n  background: transparent;\n  box-shadow: none;\n}\n\n.ss-control-host--header .ss-shield-button {\n  width: 30px;\n  padding: 5px;\n}\n\n.ss-control-host--header .ss-shield-button__label {\n  position: absolute;\n  width: 1px;\n  height: 1px;\n  overflow: hidden;\n  clip-path: inset(50%);\n  white-space: nowrap;\n}\n\n.ss-control-host--header .ss-shield-menu__trigger {\n  width: 24px;\n}\n\n.ss-control-host--header .ss-shield-button--active {\n  background: var(--ss-accent-strong);\n}\n\n.ss-control-host--header .ss-shield-button--revealed {\n  background: #a66316;\n}\n\n[data-ss-streaming-indicator] {\n  position: fixed;\n  top: 10px;\n  left: 50%;\n  z-index: 10019;\n  transform: translateX(-50%);\n}\n\n.ss-streaming-indicator {\n  padding: 7px 12px;\n  color: #fff;\n  background: #a12d42;\n  border: 1px solid rgb(255 255 255 / 20%);\n  border-radius: 999px;\n  box-shadow: 0 3px 12px rgb(0 0 0 / 35%);\n  font-size: 12px;\n  font-weight: 700;\n}\n\n.ss-streaming-indicator--revealed {\n  background: #a66316;\n}\n\n[data-ss-transition-shield] {\n  position: fixed;\n  inset: 0;\n  z-index: 2147483645;\n  display: grid;\n  place-items: center;\n  color: var(--ss-text);\n  background: var(--ss-neutral);\n  pointer-events: all;\n}\n\n[data-ss-panic-screen] {\n  position: fixed;\n  inset: 0;\n  z-index: 2147483646;\n  display: grid;\n  place-items: center;\n  color: var(--ss-text);\n  background: var(--ss-neutral);\n  pointer-events: all;\n}\n\n.ss-panic-screen__content {\n  max-width: 440px;\n  padding: 36px;\n  text-align: center;\n}\n\n.ss-panic-screen__content h1 {\n  margin: 12px 0 8px;\n  font-size: 28px;\n}\n\n.ss-panic-screen__content p {\n  margin: 0 0 20px;\n  color: var(--ss-muted);\n}\n\n.ss-panic-screen__mark {\n  font-size: 44px;\n}\n\n.ss-panic-screen__exit,\n.ss-button {\n  padding: 8px 14px;\n  color: var(--ss-text);\n  background: var(--background-modifier-selected, #404249);\n  border: 0;\n  border-radius: 5px;\n  font-weight: 650;\n  cursor: pointer;\n}\n\n.ss-panic-screen__exit,\n.ss-button--primary {\n  background: var(--ss-accent-strong);\n}\n\n.ss-button--danger {\n  background: var(--ss-danger);\n}\n\n.ss-panic-screen__exit:focus-visible,\n.ss-button:focus-visible,\n.ss-settings :is(input, select):focus-visible {\n  outline: 2px solid var(--ss-accent);\n  outline-offset: 2px;\n}\n\n.ss-settings {\n  display: grid;\n  gap: 14px;\n  color: var(--header-primary, var(--ss-text));\n}\n\n.ss-settings__hero {\n  display: flex;\n  gap: 16px;\n  align-items: center;\n  justify-content: space-between;\n}\n\n.ss-settings__hero h2,\n.ss-settings__hero p,\n.ss-settings-section h3,\n.ss-settings-section__note {\n  margin: 0;\n}\n\n.ss-settings__hero p,\n.ss-settings-section__note,\n.ss-setting-row__copy span {\n  color: var(--text-muted, var(--ss-muted));\n}\n\n.ss-settings__warning {\n  margin: 0;\n  padding: 10px 12px;\n  color: var(--text-normal, var(--ss-text));\n  background: rgb(218 74 90 / 14%);\n  border-left: 3px solid var(--ss-danger);\n  border-radius: 4px;\n}\n\n.ss-settings-section {\n  padding: 14px;\n  background: var(--background-secondary, var(--ss-neutral-raised));\n  border: 1px solid var(--background-modifier-accent, rgb(255 255 255 / 8%));\n  border-radius: 8px;\n}\n\n.ss-settings-section h3 {\n  margin-bottom: 8px;\n  font-size: 16px;\n}\n\n.ss-settings-section__note {\n  margin-bottom: 8px;\n  font-size: 12px;\n}\n\n.ss-setting-row {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) auto;\n  gap: 16px;\n  align-items: center;\n  padding: 10px 0;\n  border-bottom: 1px solid var(--background-modifier-accent, rgb(255 255 255 / 7%));\n}\n\n.ss-setting-row:last-child {\n  border-bottom: 0;\n}\n\n.ss-setting-row--disabled {\n  opacity: 0.6;\n}\n\n.ss-setting-row__copy {\n  display: grid;\n  gap: 3px;\n}\n\n.ss-setting-row__copy span {\n  font-size: 12px;\n  line-height: 1.35;\n}\n\n.ss-setting-row input[type="checkbox"] {\n  width: 18px;\n  height: 18px;\n  accent-color: var(--ss-accent);\n}\n\n.ss-setting-row :is(select, input[type="text"]) {\n  box-sizing: border-box;\n  min-width: 180px;\n  max-width: 260px;\n  padding: 7px 9px;\n  color: var(--text-normal, var(--ss-text));\n  background: var(--input-background, var(--ss-neutral));\n  border: 1px solid var(--background-modifier-accent, rgb(255 255 255 / 12%));\n  border-radius: 4px;\n}\n\n.ss-keybind-input {\n  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;\n}\n\n.ss-settings__actions {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 8px;\n  margin-top: 10px;\n}\n\n.ss-coverage {\n  display: grid;\n  gap: 1px;\n  overflow: hidden;\n  margin-top: 10px;\n  background: var(--background-modifier-accent, rgb(255 255 255 / 8%));\n  border-radius: 5px;\n}\n\n.ss-coverage__row {\n  display: grid;\n  grid-template-columns: minmax(130px, 0.8fr) minmax(110px, 0.6fr) minmax(180px, 1.6fr);\n  gap: 10px;\n  align-items: start;\n  padding: 9px 10px;\n  background: var(--background-secondary-alt, var(--ss-neutral));\n  font-size: 12px;\n}\n\n.ss-coverage__status {\n  font-weight: 700;\n}\n\n.ss-coverage__status--protected {\n  color: #45c984;\n}\n\n.ss-coverage__status--partially-protected {\n  color: #f0b232;\n}\n\n.ss-coverage__status--error,\n.ss-coverage__status--unsupported {\n  color: #ed6877;\n}\n\n.ss-coverage__status--disabled,\n.ss-coverage__status--not-present {\n  color: var(--text-muted, var(--ss-muted));\n}\n\n@media (max-width: 620px) {\n  .ss-settings__hero,\n  .ss-setting-row {\n    align-items: stretch;\n    grid-template-columns: 1fr;\n  }\n\n  .ss-settings__hero {\n    display: grid;\n  }\n\n  .ss-setting-row :is(select, input[type="text"]) {\n    width: 100%;\n    max-width: none;\n  }\n\n  .ss-coverage__row {\n    grid-template-columns: 1fr;\n  }\n}\n\n@media (prefers-reduced-motion: no-preference) {\n  .ss-shield-button {\n    transition:\n      color 120ms ease,\n      background-color 120ms ease,\n      transform 120ms ease;\n  }\n\n  .ss-shield-button:active {\n    transform: scale(0.97);\n  }\n}\n';

      /***/
    },

    /******/
  };
  /************************************************************************/
  /******/ // The module cache
  /******/ const __webpack_module_cache__ = {};
  /******/
  /******/ // The require function
  /******/ function __webpack_require__(moduleId) {
    /******/ // Check if module is in cache
    /******/ const cachedModule = __webpack_module_cache__[moduleId];
    /******/ if (cachedModule !== undefined) {
      /******/ return cachedModule.exports;
      /******/
    }
    /******/ // Create a new module (and put it into the cache)
    /******/ const module = (__webpack_module_cache__[moduleId] = {
      /******/ // no module.id needed
      /******/ // no module.loaded needed
      /******/ exports: {},
      /******/
    });
    /******/
    /******/ // Execute the module function
    /******/ __webpack_modules__[moduleId](module, module.exports, __webpack_require__);
    /******/
    /******/ // Return the exports of the module
    /******/ return module.exports;
    /******/
  }
  /******/
  /************************************************************************/
  /******/ /* webpack/runtime/define property getters */
  /******/ // define getter/value functions for harmony exports
  /******/ __webpack_require__.d = (exports, definition) => {
    /******/ if (Array.isArray(definition)) {
      /******/ var i = 0;
      /******/ while (i < definition.length) {
        /******/ var key = definition[i++];
        /******/ var binding = definition[i++];
        /******/ var descriptor =
          binding === 0
            ? { enumerable: true, value: definition[i++] }
            : { enumerable: true, get: binding };
        /******/ if (!__webpack_require__.o(exports, key))
          Object.defineProperty(exports, key, descriptor);
        /******/
      }
      /******/
    } else {
      /******/ for (var key in definition) {
        /******/ if (
          __webpack_require__.o(definition, key) &&
          !__webpack_require__.o(exports, key)
        ) {
          /******/ Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
          /******/
        }
        /******/
      }
      /******/
    }
    /******/
  };
  /******/
  /******/ /* webpack/runtime/hasOwnProperty shorthand */
  /******/ __webpack_require__.o = (obj, prop) => Object.prototype.hasOwnProperty.call(obj, prop);
  /******/
  /************************************************************************/
  let __webpack_exports__ = {};
  /* harmony export */ __webpack_require__.d(__webpack_exports__, {
    /* harmony export */ default: () => /* binding */ ShareShield,
    /* harmony export */
  });
  /* unused harmony exports PLUGIN_NAME, ROOT_STATE_CLASSES, SURFACE_LABELS */
  /* harmony import */ var _styles_css__WEBPACK_IMPORTED_MODULE_0__ =
    __webpack_require__("./src/styles.css");
  /* harmony import */ var _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ =
    __webpack_require__("./src/core/settings.js");
  /* harmony import */ var _core_aliases_js__WEBPACK_IMPORTED_MODULE_2__ =
    __webpack_require__("./src/core/aliases.js");
  /* harmony import */ var _core_hotkeys_js__WEBPACK_IMPORTED_MODULE_3__ =
    __webpack_require__("./src/core/hotkeys.js");
  /* harmony import */ var _masking_createMaskingEngine_js__WEBPACK_IMPORTED_MODULE_4__ =
    __webpack_require__("./src/masking/createMaskingEngine.js");
  /* harmony import */ var _ui_components_js__WEBPACK_IMPORTED_MODULE_5__ =
    __webpack_require__("./src/ui/components.js");
  /* harmony import */ var _ui_settingsPanel_js__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(
    "./src/ui/settingsPanel.js",
  );

  const PLUGIN_NAME = "ShareShield";
  const SETTINGS_KEY = "settings";
  const STYLE_ID = "runtime";
  const INBOX_CONTROL_SELECTOR = 'button[aria-label="Inbox"], [role="button"][aria-label="Inbox"]';
  const HELP_LINK_SELECTOR =
    'a[href^="https://support.discord.com"], a[href^="http://support.discord.com"]';
  const HELP_CONTROL_SELECTOR = 'button[aria-label="Help"], [role="button"][aria-label="Help"]';
  const WINDOW_CONTROL_SELECTOR = [
    '[role="button"][aria-label="Minimize"]',
    '[role="button"][aria-label="Maximize"]',
    '[role="button"][aria-label="Close"]',
  ].join(", ");
  const ROOT_STATE_CLASSES = Object.freeze([
    "ss-active",
    "ss-preset-screenshot",
    "ss-preset-full",
    "ss-preset-streaming",
    "ss-preset-custom",
    "ss-reveal",
    "ss-panic",
  ]);

  const SURFACE_LABELS = Object.freeze({
    identities: "Identities",
    servers: "Servers",
    channels: "Channels and forums",
    directMessages: "Direct messages",
    messages: "Messages and previews",
    media: "Media and attachments",
    profiles: "Profiles and activities",
    accountControls: "Local account panel",
    notifications: "In-client notifications",
    invites: "Invites and QR codes",
  });

  const EMPTY_FLAGS = Object.freeze(
    Object.fromEntries(
      _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .PROTECTION_KEYS */.B7.map((key) => [
        key,
        false,
      ]),
    ),
  );

  function isEditableTarget(target) {
    return (
      target instanceof Element &&
      (target.matches("input, textarea, select") ||
        target.getAttribute("contenteditable") === "true")
    );
  }

  function statusSlug(status) {
    return String(status || "Unsupported")
      .trim()
      .toLowerCase()
      .replace(/[^a-z]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function copyConfig(settings) {
    return (0, _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .serializeConfig */.Lg)(settings);
  }

  function freezeSnapshotConfig(settings) {
    const config = copyConfig(settings);
    Object.freeze(config.customOverrides);
    Object.freeze(config.hotkeys);
    Object.freeze(config.experimental);
    return Object.freeze(config);
  }

  function nearestSharedContainer(first, second, documentRef) {
    let candidate = first;
    while (
      candidate &&
      candidate !== documentRef.body &&
      candidate !== documentRef.documentElement
    ) {
      if (candidate.contains?.(second)) return candidate;
      candidate = candidate.parentElement;
    }
    return null;
  }

  function directChildContaining(container, element) {
    let candidate = element;
    while (candidate?.parentElement && candidate.parentElement !== container) {
      candidate = candidate.parentElement;
    }
    return candidate?.parentElement === container ? candidate : null;
  }

  function isHiddenTitlebarElement(element) {
    if (element.closest?.('[aria-hidden="true"], [hidden], [inert]')) return true;
    let current = element;
    while (current) {
      if (current.style?.display === "none" || current.style?.visibility === "hidden") return true;
      current = current.parentElement;
    }
    return false;
  }

  function ancestorDistance(element, ancestor) {
    let distance = 0;
    let current = element;
    while (current && current !== ancestor) {
      current = current.parentElement;
      distance += 1;
    }
    return current === ancestor ? distance : Number.MAX_SAFE_INTEGER;
  }

  function elementDepth(element, documentRef) {
    return ancestorDistance(element, documentRef.body);
  }

  function isSemanticHelpLink(link) {
    return Boolean(
      link &&
      (link.matches?.(HELP_CONTROL_SELECTOR) || link.querySelector?.(HELP_CONTROL_SELECTOR)),
    );
  }

  function findTitlebarMountInScope(scope, documentRef) {
    const inboxes = [...scope.querySelectorAll(INBOX_CONTROL_SELECTOR)];
    const helpLinks = [...scope.querySelectorAll(HELP_LINK_SELECTOR)].filter(isSemanticHelpLink);
    const helpControls = [...scope.querySelectorAll(HELP_CONTROL_SELECTOR)];
    const candidates = [];
    const following = documentRef.defaultView?.Node?.DOCUMENT_POSITION_FOLLOWING ?? 4;

    for (const inbox of inboxes) {
      for (const help of [...helpLinks, ...helpControls]) {
        if (isHiddenTitlebarElement(inbox) || isHiddenTitlebarElement(help)) continue;
        if (inbox.closest("[data-ss-owned]") || help.closest("[data-ss-owned]")) continue;
        const target = nearestSharedContainer(inbox, help, documentRef);
        if (!target) continue;
        const before = directChildContaining(target, help);
        const inboxChild = directChildContaining(target, inbox);
        if (!before || !inboxChild || before === inboxChild) continue;
        if (!(inboxChild.compareDocumentPosition(before) & following)) continue;
        const hasWindowControls = Boolean(target.querySelector(WINDOW_CONTROL_SELECTOR));
        const supportLink = help.matches(HELP_LINK_SELECTOR)
          ? help
          : help.closest(HELP_LINK_SELECTOR);
        if (!hasWindowControls && !isSemanticHelpLink(supportLink)) {
          continue;
        }
        candidates.push({
          before,
          depth: elementDepth(target, documentRef),
          distance: ancestorDistance(inbox, target) + ancestorDistance(help, target),
          hasWindowControls,
          inboxChild,
          target,
        });
      }
    }

    candidates.sort(
      (left, right) =>
        Number(right.hasWindowControls) - Number(left.hasWindowControls) ||
        left.distance - right.distance ||
        right.depth - left.depth,
    );
    if (candidates.length === 0) return null;
    const { before, inboxChild, target } = candidates[0];
    return { before, inboxChild, target };
  }

  function findTitlebarMount(documentRef) {
    return findTitlebarMountInScope(documentRef, documentRef);
  }

  function isCurrentTitlebarHost(host, documentRef) {
    const parent = host?.parentElement;
    if (!parent || parent === documentRef.body) return false;
    const mount = findTitlebarMountInScope(parent, documentRef);
    if (!mount || mount.target !== parent || host.nextElementSibling !== mount.before) return false;
    const following = documentRef.defaultView?.Node?.DOCUMENT_POSITION_FOLLOWING ?? 4;
    return Boolean(mount.inboxChild.compareDocumentPosition(host) & following);
  }

  class ShareShield {
    constructor() {
      this._api = null;
      this._settings = (0,
      _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizeSettings */.P$)(
        _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .DEFAULT_SETTINGS */.a$,
      );
      this._active = false;
      this._panic = false;
      this._reveal = false;
      this._running = false;
      this._generation = 0;
      this._cleanups = [];
      this._listeners = new Set();
      this._aliasSession = null;
      this._hotkeys = null;
      this._masking = null;
      this._coverage = [];
      this._controlHost = null;
      this._controlRoot = null;
      this._streamingHost = null;
      this._streamingRoot = null;
      this._panicHost = null;
      this._panicRoot = null;
      this._transitionHost = null;
      this._frameIds = new Set();
      this._inertedElements = new Map();
      this._previousFocus = null;
    }

    start() {
      if (this._running) return;

      if (this._cleanups.length > 0) {
        this.stop();
        if (this._cleanups.length > 0) {
          this._showToast(
            "ShareShield could not retry an earlier cleanup. Reload Discord before enabling it again.",
            "error",
          );
          return;
        }
      }

      this._running = true;
      this._generation += 1;

      try {
        if (typeof BdApi !== "function") throw new Error("BetterDiscord BdApi is unavailable");
        if (!document.body || !document.documentElement)
          throw new Error("Discord DOM is not ready");

        this._api = new BdApi(PLUGIN_NAME);
        this._removeStalePluginUi();
        this._clearRootClasses();
        this._loadSettings();
        this._aliasSession = (0,
        _core_aliases_js__WEBPACK_IMPORTED_MODULE_2__ /* .createAliasSession */.xM)();
        this._active = this._settings.startProtected;

        this._api.DOM.removeStyle(STYLE_ID);
        this._api.DOM.addStyle(STYLE_ID, _styles_css__WEBPACK_IMPORTED_MODULE_0__);
        this._registerCleanup(() => this._api?.DOM.removeStyle(STYLE_ID));

        this._registerCleanup(() => this._disposePluginUi());
        this._installHotkeys();
        this._createMaskingEngine();
        this._ensureControlMount();
        this._applyState({ useTransition: this._active });
      } catch {
        this._running = false;
        this._runCleanups();
        this._clearRootClasses();
        this._removeStalePluginUi();
        this._aliasSession?.clear();
        this._showToast("ShareShield could not start. No Discord data was changed.", "error");
      }
    }

    stop() {
      if (!this._running && this._cleanups.length === 0) {
        this._clearRootClasses();
        return;
      }

      this._running = false;
      this._generation += 1;
      this._panic = false;
      this._reveal = false;
      this._hotkeys?.reset();

      const cleanupErrors = this._runCleanups();
      this._clearRootClasses();
      this._removeStalePluginUi();
      this._restoreInertElements();
      this._aliasSession?.clear();
      this._listeners.clear();
      this._coverage = [];
      this._aliasSession = null;

      if (cleanupErrors > 0) {
        this._showToast(
          "ShareShield cleanup was incomplete. Disable it again or reload Discord.",
          "error",
        );
      } else {
        this._hotkeys = null;
        this._masking = null;
        this._controlHost = null;
        this._controlRoot = null;
        this._streamingHost = null;
        this._streamingRoot = null;
        this._panicHost = null;
        this._panicRoot = null;
        this._transitionHost = null;
        this._previousFocus = null;
        this._api = null;
      }
    }

    getSettingsPanel() {
      const React = this._getReact();
      return React.createElement(
        _ui_settingsPanel_js__WEBPACK_IMPORTED_MODULE_6__ /* .SettingsPanel */.v,
        { React, plugin: this },
      );
    }

    onSwitch() {
      if (!this._running) return;
      this._syncRootClasses();
      this._ensureControlMount();
    }

    subscribe(listener) {
      if (typeof listener !== "function") return () => {};
      this._listeners.add(listener);
      return () => this._listeners.delete(listener);
    }

    getSnapshot() {
      const effective = Object.freeze({ ...this._getConfiguredFlags() });
      return Object.freeze({
        active: this._active,
        panic: this._panic,
        reveal: this._reveal,
        settings: freezeSnapshotConfig(this._settings),
        effective,
        coverage: this._normalizedCoverage(),
      });
    }

    setActive(active) {
      const next = Boolean(active);
      if (this._active === next || !this._running) return;
      this._active = next;
      if (!next) {
        this._reveal = false;
        this._hotkeys?.reset();
        this._transitionHost?.remove();
        this._transitionHost = null;
      }
      this._applyState({ refreshMasks: true, useTransition: next });
      this._showToast(
        next ? "ShareShield is on." : "ShareShield is off.",
        next ? "success" : "info",
      );
    }

    setPanic(active) {
      const next = Boolean(active);
      if (this._panic === next || !this._running) return;

      if (next) {
        this._showPanicScreen();
        this._panic = true;
        this._reveal = false;
        this._hotkeys?.reset();
        this._applyState({ refreshMasks: false });
        return;
      }

      this._panic = false;
      this._applyState({ refreshMasks: false });
      this._hidePanicScreen();
    }

    setPreset(preset) {
      if (
        !_core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .PRESET_ORDER */.v$
          .includes(preset)
      )
        return;
      const previous = this._settings.preset;
      const next = copyConfig(this._settings);

      if (preset === "custom" && previous !== "custom") {
        next.customOverrides = {
          ...(0, _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .resolveProtection */.yU)(
            this._settings,
          ),
        };
      }

      next.preset = preset;
      this._commitSettings(next, { refreshMasks: true });
    }

    activatePreset(preset) {
      if (
        !_core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .PRESET_ORDER */.v$
          .includes(preset) ||
        !this._running
      )
        return;
      const previousPreset = this._settings.preset;
      const next = copyConfig(this._settings);
      if (preset === "custom" && previousPreset !== "custom") {
        next.customOverrides = {
          ...(0, _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .resolveProtection */.yU)(
            this._settings,
          ),
        };
      } else if (preset !== "custom") {
        next.customOverrides = {};
      }
      next.preset = preset;

      const wasActive = this._active;
      this._settings = (0,
      _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizeSettings */.P$)(next);
      this._settings.experimental.screenShareDetection = false;
      this._saveSettings();
      this._active = true;
      this._reveal = false;
      this._hotkeys?.reset();
      this._applyState({ refreshMasks: true, useTransition: !wasActive });

      const label = preset === "full" ? "Full Privacy" : preset[0].toUpperCase() + preset.slice(1);
      this._showToast(`${label} mode is on.`, "success");
    }

    setProtectionOverride(key, value) {
      if (!_core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .PROTECTION_KEYS */.B7.includes(key))
        return;
      const next = copyConfig(this._settings);
      next.customOverrides[key] = Boolean(value);
      this._commitSettings(next, { refreshMasks: true });
    }

    clearProtectionOverrides() {
      const next = copyConfig(this._settings);
      next.customOverrides = {};
      this._commitSettings(next, { refreshMasks: true });
    }

    setButtonPosition(position) {
      const next = copyConfig(this._settings);
      next.buttonPosition = position;
      this._commitSettings(next, { refreshMasks: false });
      this._disposeControl();
      this._ensureControlMount();
    }

    setStartProtected(startProtected) {
      const next = copyConfig(this._settings);
      next.startProtected = Boolean(startProtected);
      this._commitSettings(next, { refreshMasks: false });
    }

    setHotkey(action, value) {
      const normalized = (0,
      _core_hotkeys_js__WEBPACK_IMPORTED_MODULE_3__ /* .normalizeHotkey */.oc)(value);
      if (!normalized) {
        this._showToast("Use a valid physical key chord such as Ctrl+Shift+KeyP.", "error");
        return false;
      }

      const nextBindings = { ...this._settings.hotkeys, [action]: normalized };
      const conflicts = (0,
      _core_hotkeys_js__WEBPACK_IMPORTED_MODULE_3__ /* .findHotkeyConflicts */.B$)(nextBindings);
      if (conflicts.length > 0) {
        this._showToast("That keybind conflicts with another ShareShield action.", "error");
        return false;
      }

      const next = copyConfig(this._settings);
      next.hotkeys = nextBindings;
      this._commitSettings(next, { refreshMasks: false });
      this._hotkeys?.updateBindings(this._settings.hotkeys);
      return true;
    }

    resetAliases() {
      if (!this._running || !this._aliasSession || !this._masking) return;
      this._aliasSession.clear();
      this._masking.stop();
      this._masking.start();
      this._showToast("Session aliases were regenerated.", "success");
      this._emitSnapshot();
    }

    confirmResetSettings() {
      this._api?.UI.showConfirmationModal(
        "Reset ShareShield settings?",
        "This resets presets, protection overrides, hotkeys, button position, and startup behavior. Discord content is not affected.",
        {
          danger: true,
          confirmText: "Reset",
          cancelText: "Cancel",
          onConfirm: () => this.resetSettings(),
        },
      );
    }

    resetSettings() {
      this._settings = (0,
      _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizeSettings */.P$)(
        _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .DEFAULT_SETTINGS */.a$,
      );
      this._settings.experimental.screenShareDetection = false;
      this._active = false;
      this._panic = false;
      this._reveal = false;
      this._saveSettings();
      this._hotkeys?.updateBindings(this._settings.hotkeys);
      this._hidePanicScreen();
      this._disposeControl();
      this._ensureControlMount();
      this._applyState({ refreshMasks: true });
      this._showToast("ShareShield settings were reset.", "success");
    }

    _getReact() {
      const React = this._api?.React ?? globalThis.BdApi?.React;
      if (!React?.createElement) throw new Error("BetterDiscord React is unavailable");
      return React;
    }

    _getReactDOM() {
      const ReactDOM = this._api?.ReactDOM ?? globalThis.BdApi?.ReactDOM;
      if (!ReactDOM?.createRoot)
        throw new Error("BetterDiscord ReactDOM.createRoot is unavailable");
      return ReactDOM;
    }

    _loadSettings() {
      let loaded;
      try {
        loaded = this._api.Data.load(SETTINGS_KEY);
      } catch {
        loaded = undefined;
      }

      this._settings = (0,
      _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizeSettings */.P$)(loaded);
      this._settings.experimental.screenShareDetection = false;
      const serialized = (0,
      _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .serializeConfig */.Lg)(this._settings);
      if (JSON.stringify(loaded) !== JSON.stringify(serialized))
        this._api.Data.save(SETTINGS_KEY, serialized);
    }

    _saveSettings() {
      this._api?.Data.save(
        SETTINGS_KEY,
        (0, _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .serializeConfig */.Lg)(
          this._settings,
        ),
      );
    }

    _commitSettings(candidate, { refreshMasks }) {
      this._settings = (0,
      _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .normalizeSettings */.P$)(candidate);
      this._settings.experimental.screenShareDetection = false;
      this._saveSettings();
      this._hotkeys?.updateBindings(this._settings.hotkeys);
      this._applyState({ refreshMasks });
    }

    _installHotkeys() {
      this._hotkeys = (0,
      _core_hotkeys_js__WEBPACK_IMPORTED_MODULE_3__ /* .createHotkeyController */.x9)({
        bindings: this._settings.hotkeys,
        onAction: (action) => this._handleHotkeyAction(action),
        onRevealChange: (revealing) => {
          if (!this._running || this._panic || !this._active) return;
          this._reveal = Boolean(revealing);
          this._applyState({ refreshMasks: false });
        },
      });

      const abortController = new AbortController();
      const signal = abortController.signal;
      const keydown = (event) => {
        const action = (0,
        _core_hotkeys_js__WEBPACK_IMPORTED_MODULE_3__ /* .resolveHotkeyAction */.Zj)(
          event,
          this._settings.hotkeys,
        );
        if (isEditableTarget(event.target) && action !== "panic") return;
        if (action) event.preventDefault();
        this._hotkeys.handleKeyDown(event);
      };

      window.addEventListener("keydown", keydown, { capture: true, signal });
      window.addEventListener("keyup", (event) => this._hotkeys.handleKeyUp(event), {
        capture: true,
        signal,
      });
      window.addEventListener("blur", () => this._hotkeys.handleBlur(), { signal });
      document.addEventListener(
        "visibilitychange",
        () => this._hotkeys.handleVisibilityChange(document.hidden),
        { signal },
      );

      this._registerCleanup(() => {
        abortController.abort();
        this._hotkeys?.reset();
      });
    }

    _handleHotkeyAction(action) {
      if (!this._running) return;
      if (action === "toggle") {
        this.setActive(!this._active);
      } else if (action === "cyclePreset") {
        const preset = (0, _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .cyclePreset */.yf)(
          this._settings.preset,
        );
        this.setPreset(preset);
        this._showToast(
          `ShareShield preset: ${preset === "full" ? "Full Privacy" : preset[0].toUpperCase() + preset.slice(1)}.`,
          "info",
        );
      } else if (action === "panic") {
        this.setPanic(!this._panic);
      }
    }

    _createMaskingEngine() {
      const engine = (0,
      _masking_createMaskingEngine_js__WEBPACK_IMPORTED_MODULE_4__ /* .createMaskingEngine */.V)({
        document,
        window,
        aliasRegistry: this._aliasSession,
        getProtectionFlags: () => this._getMaskFlags(),
        onCoverageChange: (report) => {
          this._coverage = report;
          this._emitSnapshot();
        },
        onAfterBatch: () => {
          if (!this._running) return;
          this._syncRootClasses();
          this._ensureControlMount();
          if (this._panic) this._applyPanicInert();
        },
      });

      this._masking = engine;
      engine.start();
      this._registerCleanup(() => engine.stop());
    }

    _getMaskFlags() {
      return this._active
        ? (0, _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .resolveProtection */.yU)(
            this._settings,
          )
        : EMPTY_FLAGS;
    }

    _getConfiguredFlags() {
      return (0, _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .resolveProtection */.yU)(
        this._settings,
      );
    }

    _applyState({ refreshMasks = false, useTransition = false } = {}) {
      if (!this._running) return;
      if (useTransition && this._active && !this._panic) this._showTransitionShield();

      this._syncRootClasses();

      if (refreshMasks) {
        this._masking?.refresh();
        this._coverage = this._masking?.getCoverageReport() ?? this._coverage;
      }

      this._renderControl();
      this._updateStreamingIndicator();
      this._emitSnapshot();
      if (useTransition) this._scheduleTransitionRemoval();
    }

    _ensureControlMount() {
      if (!this._running || !document.body) return;
      const position = this._settings.buttonPosition;
      const fixedPosition = position === "header" ? "top-right" : position;
      const fixedClass = `ss-control-host--fixed ss-control-host--${fixedPosition}`;
      if (this._controlHost?.isConnected) {
        if (
          position === "header" &&
          this._controlHost.className === "ss-control-host--header" &&
          isCurrentTitlebarHost(this._controlHost, document)
        ) {
          return;
        }
        if (
          position !== "header" &&
          this._controlHost.parentElement === document.body &&
          this._controlHost.className === fixedClass
        ) {
          return;
        }
      }

      const titlebarMount = position === "header" ? findTitlebarMount(document) : null;
      const target = titlebarMount?.target ?? document.body;
      const resolvedPosition = titlebarMount
        ? "header"
        : position === "header"
          ? "top-right"
          : position;
      const desiredClass =
        resolvedPosition === "header"
          ? "ss-control-host--header"
          : `ss-control-host--fixed ss-control-host--${resolvedPosition}`;

      if (
        this._controlHost?.isConnected &&
        this._controlHost.parentElement === target &&
        this._controlHost.className === desiredClass
      ) {
        if (
          resolvedPosition === "header" &&
          titlebarMount?.before?.parentElement === target &&
          this._controlHost.nextElementSibling !== titlebarMount.before
        ) {
          target.insertBefore(this._controlHost, titlebarMount.before);
        }
        return;
      }

      this._disposeControl();
      const host = this._api.DOM.createElement("div");
      host.setAttribute("data-ss-control-host", "");
      host.setAttribute("data-ss-owned", "control");
      host.className = desiredClass;
      if (titlebarMount?.before?.parentElement === target) {
        target.insertBefore(host, titlebarMount.before);
      } else {
        target.append(host);
      }
      this._controlHost = host;
      this._controlRoot = this._getReactDOM().createRoot(host);
      this._renderControl();
    }

    _renderControl() {
      if (!this._controlRoot) return;
      const React = this._getReact();
      this._controlRoot.render(
        React.createElement(
          _ui_components_js__WEBPACK_IMPORTED_MODULE_5__ /* .ShieldControl */.$p,
          {
            React,
            active: this._active,
            hasProtection: Object.values(this._getConfiguredFlags()).some(Boolean),
            preset: this._settings.preset,
            panic: this._panic,
            reveal: this._reveal,
            onPanic: () => this.setPanic(true),
            onSelectPreset: (preset) => this.activatePreset(preset),
            onToggle: () => this.setActive(!this._active),
          },
        ),
      );
    }

    _disposeControl() {
      let unmountError = null;
      try {
        this._controlRoot?.unmount();
      } catch (error) {
        unmountError = error;
      }
      this._controlHost?.remove();
      this._controlHost = null;
      if (!unmountError) {
        this._controlRoot = null;
      }
      if (unmountError) throw unmountError;
    }

    _updateStreamingIndicator() {
      const shouldShow = this._active && this._settings.preset === "streaming" && !this._panic;
      if (!shouldShow) {
        this._disposeStreamingIndicator();
        return;
      }
      if (!this._streamingHost?.isConnected) {
        const host = this._api.DOM.createElement("div");
        host.setAttribute("data-ss-streaming-indicator", "");
        host.setAttribute("data-ss-owned", "streaming-indicator");
        document.body.append(host);
        this._streamingHost = host;
        this._streamingRoot = this._getReactDOM().createRoot(host);
      }
      const React = this._getReact();
      this._streamingRoot.render(
        React.createElement(
          _ui_components_js__WEBPACK_IMPORTED_MODULE_5__ /* .StreamingIndicator */.MF,
          { React, reveal: this._reveal },
        ),
      );
    }

    _disposeStreamingIndicator() {
      let unmountError = null;
      try {
        this._streamingRoot?.unmount();
      } catch (error) {
        unmountError = error;
      }
      this._streamingHost?.remove();
      this._streamingHost = null;
      if (!unmountError) {
        this._streamingRoot = null;
      }
      if (unmountError) throw unmountError;
    }

    _showTransitionShield() {
      if (this._transitionHost?.isConnected) return;
      const host = document.createElement("div");
      host.setAttribute("data-ss-transition-shield", "");
      host.setAttribute("data-ss-owned", "transition-shield");
      host.setAttribute("role", "status");
      host.textContent = "Applying privacy protection…";
      host.style.cssText =
        "position:fixed;inset:0;z-index:2147483645;display:grid;place-items:center;background:#202225;color:#f2f3f5;pointer-events:all";
      document.body.append(host);
      this._transitionHost = host;
    }

    _scheduleTransitionRemoval() {
      if (!this._transitionHost) return;
      const generation = this._generation;
      this._scheduleFrame(() =>
        this._scheduleFrame(() => {
          if (this._generation !== generation) return;
          this._transitionHost?.remove();
          this._transitionHost = null;
        }),
      );
    }

    _showPanicScreen() {
      if (this._panicHost?.isConnected) return;
      this._previousFocus =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const host = document.createElement("div");
      host.setAttribute("data-ss-panic-screen", "");
      host.setAttribute("data-ss-owned", "panic-screen");
      host.textContent = "Privacy screen";
      host.style.cssText =
        "position:fixed;inset:0;z-index:2147483646;display:grid;place-items:center;background:#202225;color:#f2f3f5;pointer-events:all";
      document.body.append(host);
      this._panicHost = host;
      this._applyPanicInert();

      const React = this._getReact();
      this._panicRoot = this._getReactDOM().createRoot(host);
      this._panicRoot.render(
        React.createElement(_ui_components_js__WEBPACK_IMPORTED_MODULE_5__ /* .PanicScreen */.Ks, {
          React,
          onExit: () => this.setPanic(false),
        }),
      );
      this._scheduleFrame(() => this._panicHost?.querySelector("button")?.focus());
    }

    _hidePanicScreen() {
      let unmountError = null;
      try {
        this._panicRoot?.unmount();
      } catch (error) {
        unmountError = error;
      }
      this._panicHost?.remove();
      this._panicHost = null;
      if (!unmountError) {
        this._panicRoot = null;
      }
      this._restoreInertElements();
      if (this._previousFocus?.isConnected) this._previousFocus.focus();
      this._previousFocus = null;
      if (unmountError) throw unmountError;
    }

    _applyPanicInert() {
      if (!this._panicHost) return;
      for (const child of document.body.children) {
        if (child === this._panicHost || child.hasAttribute("data-ss-transition-shield")) continue;
        if (!this._inertedElements.has(child)) {
          const originallyInert = Boolean(child.inert);
          this._inertedElements.set(child, originallyInert);
          if (!originallyInert) child.setAttribute("data-ss-inerted", "");
        }
        child.inert = true;
      }
    }

    _restoreInertElements() {
      for (const [element, original] of this._inertedElements) {
        if (element.isConnected) {
          element.inert = original;
          element.removeAttribute("data-ss-inerted");
        }
      }
      this._inertedElements.clear();
    }

    _disposePluginUi() {
      let errors = 0;
      const attempt = (cleanup) => {
        try {
          cleanup();
        } catch {
          errors += 1;
        }
      };

      attempt(() => this._cancelFrames());
      attempt(() => this._hidePanicScreen());
      attempt(() => {
        this._transitionHost?.remove();
        this._transitionHost = null;
      });
      attempt(() => this._disposeStreamingIndicator());
      attempt(() => this._disposeControl());
      if (errors > 0) throw new Error("ShareShield UI cleanup was incomplete");
    }

    _scheduleFrame(callback) {
      const id = window.requestAnimationFrame(() => {
        this._frameIds.delete(id);
        callback();
      });
      this._frameIds.add(id);
      return id;
    }

    _cancelFrames() {
      for (const id of this._frameIds) window.cancelAnimationFrame(id);
      this._frameIds.clear();
    }

    _normalizedCoverage() {
      const rawEntries = Array.isArray(this._coverage)
        ? this._coverage
        : Object.entries(this._coverage ?? {}).map(([id, value]) => ({ id, ...value }));
      const byId = new Map(rawEntries.map((entry) => [entry.id, entry]));
      const entries = Object.entries(SURFACE_LABELS).map(([id, label]) => {
        const entry = byId.get(id);
        const enabledFlags = Object.freeze(
          Array.isArray(entry?.enabledFlags) ? [...entry.enabledFlags] : [],
        );
        const status = entry?.status ?? (this._active ? "Not present" : "Disabled");
        return Object.freeze({
          enabledFlagCount: enabledFlags.length,
          enabledFlags,
          id,
          label,
          status,
          statusSlug: statusSlug(status),
          detail:
            entry?.detail ??
            entry?.reason ??
            (this._active ? "No matching surface has been detected." : "Protection is disabled."),
        });
      });

      entries.push(
        Object.freeze({
          enabledFlagCount: 0,
          enabledFlags: Object.freeze([]),
          id: "screenShareDetection",
          label: "Automatic screen-share detection",
          status: "Unsupported",
          statusSlug: "unsupported",
          detail:
            "No reliable current Discord store has been validated; use Streaming mode manually.",
        }),
      );
      return Object.freeze(entries);
    }

    _emitSnapshot() {
      if (!this._running) return;
      const snapshot = this.getSnapshot();
      for (const listener of [...this._listeners]) {
        try {
          listener(snapshot);
        } catch {
          this._listeners.delete(listener);
        }
      }
    }

    _registerCleanup(cleanup) {
      this._cleanups.push(cleanup);
    }

    _runCleanups() {
      const failed = [];
      let errors = 0;
      for (let index = this._cleanups.length - 1; index >= 0; index -= 1) {
        const cleanup = this._cleanups[index];
        try {
          cleanup();
        } catch {
          errors += 1;
          failed.unshift(cleanup);
        }
      }
      this._cleanups = failed;
      return errors;
    }

    _clearRootClasses() {
      document.documentElement?.classList.remove(...ROOT_STATE_CLASSES);
    }

    _syncRootClasses() {
      const root = document.documentElement;
      if (!root) return;
      for (const preset of _core_settings_js__WEBPACK_IMPORTED_MODULE_1__ /* .PRESET_ORDER */.v$) {
        root.classList.toggle(`ss-preset-${preset}`, preset === this._settings.preset);
      }
      root.classList.toggle("ss-active", this._active);
      root.classList.toggle("ss-reveal", this._reveal && this._active && !this._panic);
      root.classList.toggle("ss-panic", this._panic);
    }

    _removeStalePluginUi() {
      document
        .querySelectorAll(
          "[data-ss-control-host], [data-ss-streaming-indicator], [data-ss-transition-shield], [data-ss-panic-screen]",
        )
        .forEach((node) => node.remove());
      document.querySelectorAll("[data-ss-inerted]").forEach((node) => {
        node.inert = false;
        node.removeAttribute("data-ss-inerted");
      });
    }

    _showToast(message, type = "info") {
      try {
        this._api?.UI.showToast(message, { type });
      } catch {
        // UI feedback is best-effort; privacy state and cleanup do not depend on it.
      }
    }
  }

  module.exports = __webpack_exports__["default"];
  /******/
})();
