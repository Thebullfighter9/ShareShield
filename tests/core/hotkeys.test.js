import { describe, expect, it, vi } from "vitest";

import {
  HOTKEY_ACTIONS,
  HotkeyController,
  eventToChord,
  findHotkeyConflicts,
  matchesHotkey,
  normalizeHotkey,
  parseHotkey,
  resolveHotkeyAction,
} from "../../src/core/hotkeys.js";

function keyboardEvent(code, modifiers = {}) {
  return {
    code,
    key: modifiers.key,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    repeat: false,
    ...modifiers,
  };
}

describe("hotkey parsing", () => {
  it("normalizes modifiers and physical event.code values canonically", () => {
    expect(normalizeHotkey(" shift + control + p ")).toBe("Ctrl+Shift+KeyP");
    expect(normalizeHotkey("command+option+bracketright")).toBe("Alt+Meta+BracketRight");
    expect(parseHotkey("Ctrl+Digit8")).toEqual({
      ctrl: true,
      alt: false,
      shift: false,
      meta: false,
      code: "Digit8",
    });
  });

  it("uses event.code rather than the layout-dependent event.key", () => {
    const event = keyboardEvent("KeyQ", { ctrlKey: true, key: "a" });
    expect(eventToChord(event)).toBe("Ctrl+KeyQ");
    expect(matchesHotkey(event, "Control+Q")).toBe(true);
    expect(matchesHotkey(event, "Control+A")).toBe(false);
  });

  it("rejects malformed, modifier-only, composing, and multi-code chords", () => {
    expect(normalizeHotkey("Ctrl")).toBeNull();
    expect(normalizeHotkey("Ctrl+Ctrl+KeyP")).toBeNull();
    expect(normalizeHotkey("KeyP+KeyQ")).toBeNull();
    expect(normalizeHotkey("Ctrl+not-a-code")).toBeNull();
    expect(eventToChord(keyboardEvent("KeyP", { isComposing: true }))).toBeNull();
  });

  it.each([
    "ControlLeft",
    "ControlRight",
    "ShiftLeft",
    "ShiftRight",
    "AltLeft",
    "AltRight",
    "MetaLeft",
    "MetaRight",
  ])("rejects %s as a configured primary key", (code) => {
    expect(normalizeHotkey(code)).toBeNull();
    expect(normalizeHotkey(`Ctrl+${code}`)).toBeNull();
  });
});

describe("hotkey conflicts", () => {
  const conflictedBindings = {
    toggle: "ctrl + p",
    cyclePreset: "Ctrl+KeyP",
    holdToReveal: "Control+P",
    panic: "Ctrl+KeyP",
  };

  it("reports deterministic conflict priority", () => {
    expect(findHotkeyConflicts(conflictedBindings)).toEqual([
      {
        chord: "Ctrl+KeyP",
        actions: ["panic", "holdToReveal", "cyclePreset", "toggle"],
        winner: "panic",
      },
    ]);
  });

  it("resolves only the highest-priority matching action", () => {
    expect(resolveHotkeyAction("Ctrl+P", conflictedBindings)).toBe(HOTKEY_ACTIONS.PANIC);
    expect(resolveHotkeyAction("Ctrl+KeyQ", conflictedBindings)).toBeNull();
  });
});

describe("HotkeyController", () => {
  it("reveals only while the configured chord is physically held", () => {
    const revealChanges = vi.fn();
    const controller = new HotkeyController({
      bindings: { holdToReveal: "Alt+Backquote" },
      onRevealChange: revealChanges,
    });

    expect(controller.handleKeyDown(keyboardEvent("Backquote", { altKey: true }))).toBe(
      "holdToReveal",
    );
    expect(controller.isRevealing).toBe(true);
    controller.handleKeyDown(keyboardEvent("Backquote", { altKey: true, repeat: true }));
    expect(revealChanges).toHaveBeenCalledTimes(1);

    expect(controller.handleKeyUp(keyboardEvent("Backquote", { altKey: true }))).toBe(
      "holdToReveal",
    );
    expect(controller.isRevealing).toBe(false);
    expect(revealChanges.mock.calls.map(([value]) => value)).toEqual([true, false]);
  });

  it("remasks when a required modifier is released", () => {
    const controller = new HotkeyController({
      bindings: { holdToReveal: "Ctrl+Shift+Space" },
    });
    controller.handleKeyDown(keyboardEvent("Space", { ctrlKey: true, shiftKey: true }));

    expect(controller.isRevealing).toBe(true);
    controller.handleKeyUp(keyboardEvent("ShiftLeft", { ctrlKey: true, shiftKey: false }));
    expect(controller.isRevealing).toBe(false);
  });

  it.each([
    ["window blur", (controller) => controller.handleBlur()],
    ["hidden boolean", (controller) => controller.handleVisibilityChange(true)],
    [
      "hidden visibility event",
      (controller) => controller.handleVisibilityChange({ target: { visibilityState: "hidden" } }),
    ],
    ["panic activation", (controller) => controller.activatePanic()],
  ])("remasks immediately on %s", (_label, remask) => {
    const controller = new HotkeyController({
      bindings: { holdToReveal: "Alt+Backquote" },
    });
    controller.handleKeyDown(keyboardEvent("Backquote", { altKey: true }));

    remask(controller);

    expect(controller.isRevealing).toBe(false);
  });

  it("lets panic win a chord conflict without entering reveal", () => {
    const actions = vi.fn();
    const controller = new HotkeyController({
      bindings: {
        panic: "Ctrl+KeyX",
        holdToReveal: "Ctrl+X",
        cyclePreset: "Ctrl+KeyX",
        toggle: "Ctrl+KeyX",
      },
      onAction: actions,
    });

    expect(controller.handleKeyDown(keyboardEvent("KeyX", { ctrlKey: true }))).toBe("panic");
    expect(controller.isRevealing).toBe(false);
    expect(actions).toHaveBeenCalledTimes(1);
    expect(actions.mock.calls[0][0]).toBe("panic");
  });

  it("ignores panic key repeats while allowing a later physical press", () => {
    const actions = vi.fn();
    const controller = new HotkeyController({
      bindings: { panic: "Ctrl+KeyX" },
      onAction: actions,
    });

    controller.handleKeyDown(keyboardEvent("KeyX", { ctrlKey: true }));
    controller.handleKeyDown(keyboardEvent("KeyX", { ctrlKey: true, repeat: true }));
    expect(actions.mock.calls.filter(([action]) => action === "panic")).toHaveLength(1);

    controller.handleKeyUp(keyboardEvent("KeyX", { ctrlKey: true }));
    controller.handleKeyDown(keyboardEvent("KeyX", { ctrlKey: true }));
    expect(actions.mock.calls.filter(([action]) => action === "panic")).toHaveLength(2);
  });

  it("does not retrigger toggles on keyboard repeat and remasks on binding changes", () => {
    const actions = vi.fn();
    const controller = new HotkeyController({
      bindings: { toggle: "Ctrl+KeyP", holdToReveal: "Alt+Backquote" },
      onAction: actions,
    });
    controller.handleKeyDown(keyboardEvent("KeyP", { ctrlKey: true }));
    controller.handleKeyDown(keyboardEvent("KeyP", { ctrlKey: true, repeat: true }));
    expect(actions.mock.calls.filter(([action]) => action === "toggle")).toHaveLength(1);

    controller.handleKeyDown(keyboardEvent("Backquote", { altKey: true }));
    expect(controller.isRevealing).toBe(true);
    controller.updateBindings({ toggle: "Ctrl+KeyO" });
    expect(controller.isRevealing).toBe(false);
    expect(controller.bindings.toggle).toBe("Ctrl+KeyO");
  });
});
