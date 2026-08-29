export const HOTKEY_ACTIONS = Object.freeze({
  PANIC: "panic",
  HOLD_TO_REVEAL: "holdToReveal",
  CYCLE_PRESET: "cyclePreset",
  TOGGLE: "toggle",
});

export const HOTKEY_PRIORITY = Object.freeze([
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

export function parseHotkey(value) {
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

export function normalizeHotkey(value) {
  const parsed = parseHotkey(value);
  return parsed === null ? null : formatParsedHotkey(parsed);
}

export function eventToChord(event) {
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

export function matchesHotkey(event, hotkey) {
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

export function findHotkeyConflicts(bindings) {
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

export function resolveHotkeyAction(eventOrChord, bindings) {
  const chord =
    typeof eventOrChord === "string" ? normalizeHotkey(eventOrChord) : eventToChord(eventOrChord);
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

export class HotkeyController {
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

export function createHotkeyController(options) {
  return new HotkeyController(options);
}
