import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import ShareShield, { ROOT_STATE_CLASSES } from "../src/index.js";
import { ShieldControl, StreamingIndicator } from "../src/ui/components.js";

function createFrameHarness() {
  let nextId = 1;
  const callbacks = new Map();

  return {
    cancel: vi.fn((id) => callbacks.delete(id)),
    flushAll() {
      while (callbacks.size > 0) {
        const pending = [...callbacks.values()];
        callbacks.clear();
        for (const callback of pending) callback(0);
      }
    },
    request: vi.fn((callback) => {
      const id = nextId;
      nextId += 1;
      callbacks.set(id, callback);
      return id;
    }),
  };
}

function createBetterDiscordHarness({ controlUnmountFailures = 0, styleFailure = false } = {}) {
  const storage = new Map();
  const roots = [];
  const toasts = [];
  let remainingControlUnmountFailures = controlUnmountFailures;

  const React = {
    createElement: vi.fn((type, props, ...children) => ({ children, props: props ?? {}, type })),
    useEffect: vi.fn(),
    useState: vi.fn((initial) => [typeof initial === "function" ? initial() : initial, vi.fn()]),
  };
  const ReactDOM = {
    createRoot: vi.fn((host) => {
      const root = {
        host,
        lastElement: null,
        render: vi.fn((element) => {
          root.lastElement = element;
        }),
        unmount: vi.fn(() => {
          if (host.hasAttribute("data-ss-control-host") && remainingControlUnmountFailures > 0) {
            remainingControlUnmountFailures -= 1;
            throw new Error("simulated React cleanup failure");
          }
        }),
      };
      roots.push(root);
      return root;
    }),
  };

  class BdApiMock {
    constructor() {
      this.React = React;
      this.ReactDOM = ReactDOM;
      this.Data = {
        load: vi.fn((key) => storage.get(key)),
        save: vi.fn((key, value) => storage.set(key, structuredClone(value))),
      };
      this.DOM = {
        addStyle: vi.fn((id, css) => {
          if (styleFailure) throw new Error("simulated style failure");
          const style = document.createElement("style");
          style.id = `ss-test-style-${id}`;
          style.textContent = String(css ?? "");
          document.head.append(style);
        }),
        createElement: vi.fn((tagName) => document.createElement(tagName)),
        removeStyle: vi.fn((id) => document.getElementById(`ss-test-style-${id}`)?.remove()),
      };
      this.UI = {
        showConfirmationModal: vi.fn(),
        showToast: vi.fn((message, options) => toasts.push({ message, options })),
      };
    }
  }
  BdApiMock.React = React;
  BdApiMock.ReactDOM = ReactDOM;

  return { BdApiMock, React, ReactDOM, roots, storage, toasts };
}

function createTitlebarFixture() {
  const trailing = document.createElement("div");
  const inboxWrapper = document.createElement("div");
  const inbox = document.createElement("button");
  inbox.type = "button";
  inbox.setAttribute("aria-label", "Inbox");
  inboxWrapper.append(inbox);

  const help = document.createElement("a");
  help.href = "https://support.discord.com/hc/en-us";
  help.target = "_blank";
  const helpButton = document.createElement("div");
  helpButton.setAttribute("role", "button");
  helpButton.setAttribute("aria-label", "Help");
  help.append(helpButton);

  const windowControls = document.createElement("div");
  const minimize = document.createElement("div");
  minimize.setAttribute("role", "button");
  minimize.setAttribute("aria-label", "Minimize");
  windowControls.append(minimize);
  trailing.append(inboxWrapper, help, windowControls);
  return { help, inbox, inboxWrapper, trailing, windowControls };
}

function renderedText(node) {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!node || typeof node !== "object") return "";
  return (node.children ?? []).map(renderedText).join("");
}

async function deliverMutationRecords() {
  await Promise.resolve();
  await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
}

describe("ShareShield BetterDiscord lifecycle", () => {
  let frames;

  beforeEach(() => {
    document.head.replaceChildren();
    document.body.replaceChildren();
    document.documentElement.classList.remove(...ROOT_STATE_CLASSES);
    document.body.inert = false;
    frames = createFrameHarness();
    Object.defineProperty(window, "requestAnimationFrame", {
      configurable: true,
      value: frames.request,
    });
    Object.defineProperty(window, "cancelAnimationFrame", {
      configurable: true,
      value: frames.cancel,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.classList.remove(...ROOT_STATE_CLASSES);
    document.head.replaceChildren();
    document.body.replaceChildren();
  });

  test("repeated start and stop cycles do not duplicate owned resources", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const plugin = new ShareShield();

    plugin.start();
    plugin.start();
    expect(document.querySelectorAll("[data-ss-control-host]")).toHaveLength(1);
    expect(document.querySelectorAll("#ss-test-style-runtime")).toHaveLength(1);

    plugin.stop();
    plugin.stop();
    expect(document.querySelector("[data-ss-control-host]")).toBeNull();
    expect(document.getElementById("ss-test-style-runtime")).toBeNull();
    expect(
      ROOT_STATE_CLASSES.some((className) =>
        document.documentElement.classList.contains(className),
      ),
    ).toBe(false);

    plugin.start();
    expect(document.querySelectorAll("[data-ss-control-host]")).toHaveLength(1);
    plugin.stop();
    expect(document.querySelector("[data-ss-control-host]")).toBeNull();
  });

  test("the shield mounts between Inbox and Help in the semantic titlebar controls", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const { help, inboxWrapper, trailing } = createTitlebarFixture();
    document.body.append(trailing);

    const plugin = new ShareShield();
    plugin.start();

    const host = document.querySelector("[data-ss-control-host]");
    expect(host?.parentElement).toBe(trailing);
    expect(host?.previousElementSibling).toBe(inboxWrapper);
    expect(host?.nextElementSibling).toBe(help);
    expect(host?.className).toBe("ss-control-host--header");
    plugin.stop();
  });

  test("an unrelated support link does not pull the shield out of the titlebar", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const page = document.createElement("main");
    const supportArticle = document.createElement("a");
    supportArticle.href = "https://support.discord.com/hc/en-us/articles/example";
    supportArticle.textContent = "Read the support article";
    const { help, inboxWrapper, trailing } = createTitlebarFixture();
    page.append(supportArticle, trailing);
    document.body.append(page);

    const plugin = new ShareShield();
    plugin.start();

    const host = document.querySelector("[data-ss-control-host]");
    expect(host?.parentElement).toBe(trailing);
    expect(host?.previousElementSibling).toBe(inboxWrapper);
    expect(host?.nextElementSibling).toBe(help);
    plugin.stop();
  });

  test("a stable titlebar host skips repeated document-wide discovery", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const { trailing } = createTitlebarFixture();
    document.body.append(trailing);
    const plugin = new ShareShield();
    plugin.start();

    const querySelectorSpy = vi.spyOn(document, "querySelector");
    const querySelectorAllSpy = vi.spyOn(document, "querySelectorAll");
    plugin._ensureControlMount();
    plugin._ensureControlMount();

    expect(querySelectorSpy).not.toHaveBeenCalled();
    expect(querySelectorAllSpy).not.toHaveBeenCalled();
    plugin.stop();
  });

  test("a titlebar created after startup replaces the floating fallback without duplication", async () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const plugin = new ShareShield();
    plugin.start();
    expect(document.querySelector("[data-ss-control-host]")?.parentElement).toBe(document.body);

    const { trailing } = createTitlebarFixture();
    document.body.append(trailing);
    await deliverMutationRecords();
    frames.flushAll();

    expect(document.querySelectorAll("[data-ss-control-host]")).toHaveLength(1);
    expect(document.querySelector("[data-ss-control-host]")?.parentElement).toBe(trailing);
    plugin.stop();
  });

  test("native titlebar replacement moves a still-connected shield to the new controls", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const first = createTitlebarFixture();
    document.body.append(first.trailing);
    const plugin = new ShareShield();
    plugin.start();

    const originalHost = document.querySelector("[data-ss-control-host]");
    first.trailing.replaceChildren(originalHost);
    const replacement = createTitlebarFixture();
    document.body.append(replacement.trailing);
    plugin._ensureControlMount();

    const host = document.querySelector("[data-ss-control-host]");
    expect(document.querySelectorAll("[data-ss-control-host]")).toHaveLength(1);
    expect(host?.parentElement).toBe(replacement.trailing);
    expect(host?.nextElementSibling).toBe(replacement.help);
    plugin.stop();
  });

  test("a hidden connected titlebar is replaced by the visible titlebar", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const first = createTitlebarFixture();
    document.body.append(first.trailing);
    const plugin = new ShareShield();
    plugin.start();

    first.trailing.setAttribute("aria-hidden", "true");
    const replacement = createTitlebarFixture();
    document.body.append(replacement.trailing);
    plugin.onSwitch();

    const host = document.querySelector("[data-ss-control-host]");
    expect(host?.parentElement).toBe(replacement.trailing);
    expect(host?.nextElementSibling).toBe(replacement.help);
    plugin.stop();
  });

  test("a native control inserted before Help keeps the shield next to Help", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const fixture = createTitlebarFixture();
    document.body.append(fixture.trailing);
    const plugin = new ShareShield();
    plugin.start();

    const nativeControl = document.createElement("button");
    nativeControl.type = "button";
    nativeControl.setAttribute("aria-label", "New Discord control");
    fixture.trailing.insertBefore(nativeControl, fixture.help);
    plugin._ensureControlMount();

    const host = document.querySelector("[data-ss-control-host]");
    expect(host?.previousElementSibling).toBe(nativeControl);
    expect(host?.nextElementSibling).toBe(fixture.help);
    plugin.stop();
  });

  test("protection, reveal, and panic transitions restore the DOM completely", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);

    const app = document.createElement("main");
    const username = document.createElement("span");
    username.id = "message-username-123";
    username.textContent = "Visible Name";
    app.append(username);
    document.body.append(app);

    const plugin = new ShareShield();
    plugin.start();
    plugin.setActive(true);

    expect(document.documentElement.classList.contains("ss-active")).toBe(true);
    expect(username.getAttribute("data-ss-surface-identities")).toBe("alias");
    expect(username.getAttribute("data-ss-alias")).toBe("User 01");
    expect(username.textContent).toBe("Visible Name");

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        altKey: true,
        bubbles: true,
        cancelable: true,
        code: "Backquote",
      }),
    );
    expect(document.documentElement.classList.contains("ss-reveal")).toBe(true);

    plugin.setPanic(true);
    expect(document.documentElement.classList.contains("ss-reveal")).toBe(false);
    expect(document.documentElement.classList.contains("ss-panic")).toBe(true);
    expect(document.querySelector("[data-ss-panic-screen]")).not.toBeNull();
    expect(app.inert).toBe(true);

    plugin.stop();
    expect(app.inert).toBe(false);
    expect(document.querySelector("[data-ss-panic-screen]")).toBeNull();
    expect(document.querySelector("[data-ss-transition-shield]")).toBeNull();
    expect(username.hasAttribute("data-ss-surface-identities")).toBe(false);
    expect(username.hasAttribute("data-ss-alias")).toBe(false);
    expect(username.textContent).toBe("Visible Name");
  });

  test("hold-to-reveal remasks on physical key release", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const plugin = new ShareShield();
    plugin.start();
    plugin.setActive(true);

    window.dispatchEvent(
      new KeyboardEvent("keydown", { altKey: true, bubbles: true, code: "Backquote" }),
    );
    expect(document.documentElement.classList.contains("ss-reveal")).toBe(true);

    window.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, code: "Backquote" }));
    expect(document.documentElement.classList.contains("ss-reveal")).toBe(false);
    plugin.stop();
  });

  test("control and streaming labels expose reveal instead of claiming protection", () => {
    const harness = createBetterDiscordHarness();
    const shield = ShieldControl({
      React: harness.React,
      active: true,
      hasProtection: true,
      panic: false,
      preset: "streaming",
      reveal: true,
      onPanic: vi.fn(),
      onSelectPreset: vi.fn(),
      onToggle: vi.fn(),
    });
    const indicator = StreamingIndicator({ React: harness.React, reveal: true });

    expect(renderedText(shield)).toContain("Revealed");
    expect(renderedText(shield)).not.toContain("Protected");
    expect(renderedText(indicator)).toContain("visible");
    expect(renderedText(indicator)).not.toContain("privacy active");
  });

  test("the titlebar shield consumes its click before toggling", () => {
    const harness = createBetterDiscordHarness();
    const onToggle = vi.fn();
    const shield = ShieldControl({
      React: harness.React,
      active: true,
      hasProtection: true,
      panic: false,
      preset: "screenshot",
      reveal: false,
      onPanic: vi.fn(),
      onSelectPreset: vi.fn(),
      onToggle,
    });
    const toggleButton = shield.children[0];
    const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };

    toggleButton.props.onClick(event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(onToggle).toHaveBeenCalledOnce();
  });

  test("one quick action enables the selected screen-sharing preset", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const plugin = new ShareShield();
    plugin.start();
    plugin.setProtectionOverride("profiles", false);

    plugin.activatePreset("streaming");

    expect(plugin.getSnapshot().active).toBe(true);
    expect(plugin.getSnapshot().settings.preset).toBe("streaming");
    expect(plugin.getSnapshot().settings.customOverrides).toEqual({});
    expect(plugin.getSnapshot().effective.profiles).toBe(true);
    expect(plugin.getSnapshot().effective.messageText).toBe(true);
    expect(document.documentElement.classList.contains("ss-active")).toBe(true);
    expect(document.documentElement.classList.contains("ss-preset-streaming")).toBe(true);
    plugin.stop();
  });

  test("an active root class is repaired after a Discord view mutation", async () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const plugin = new ShareShield();
    plugin.start();
    plugin.setActive(true);
    frames.flushAll();

    document.documentElement.classList.remove("ss-active");
    const view = document.createElement("main");
    document.body.append(view);
    await deliverMutationRecords();
    frames.flushAll();

    expect(plugin.getSnapshot().active).toBe(true);
    expect(document.documentElement.classList.contains("ss-active")).toBe(true);
    plugin.stop();
  });

  test("a repeated panic keydown cannot dismiss the privacy screen", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const plugin = new ShareShield();
    plugin.start();

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        altKey: true,
        bubbles: true,
        code: "KeyX",
        ctrlKey: true,
      }),
    );
    expect(document.documentElement.classList.contains("ss-panic")).toBe(true);
    expect(document.querySelector("[data-ss-panic-screen]")).not.toBeNull();

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        altKey: true,
        bubbles: true,
        code: "KeyX",
        ctrlKey: true,
        repeat: true,
      }),
    );
    expect(document.documentElement.classList.contains("ss-panic")).toBe(true);
    expect(document.querySelector("[data-ss-panic-screen]")).not.toBeNull();
    plugin.stop();
  });

  test("startup and alias reset each perform one synchronous full masking pass", () => {
    const harness = createBetterDiscordHarness();
    harness.storage.set("settings", { startProtected: true });
    vi.stubGlobal("BdApi", harness.BdApiMock);

    const username = document.createElement("span");
    username.id = "message-username-456";
    username.textContent = "Visible Name";
    document.body.append(username);

    const plugin = new ShareShield();
    plugin.start();

    expect(username.getAttribute("data-ss-surface-identities")).toBe("alias");
    const startupBatches = plugin._masking.getCoverageReport().map(({ batches }) => batches);
    expect(new Set(startupBatches)).toEqual(new Set([1]));

    plugin.resetAliases();
    const resetBatches = plugin._masking.getCoverageReport().map(({ batches }) => batches);
    expect(resetBatches).toEqual(startupBatches.map((batches) => batches + 1));
    expect(username.getAttribute("data-ss-surface-identities")).toBe("alias");
    plugin.stop();
  });

  test("persistent storage contains configuration only", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const plugin = new ShareShield();
    plugin.start();
    plugin.setPreset("full");
    plugin.setProtectionOverride("messageText", false);
    plugin.setStartProtected(true);

    const saved = harness.storage.get("settings");
    expect(Object.keys(saved).sort()).toEqual(
      [
        "buttonPosition",
        "customOverrides",
        "experimental",
        "hotkeys",
        "preset",
        "startProtected",
        "version",
      ].sort(),
    );
    expect(JSON.stringify(saved)).not.toContain("Visible Name");
    expect(saved).not.toHaveProperty("aliases");
    plugin.stop();
  });

  test("settings snapshots keep configured protections visible across runtime states", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const plugin = new ShareShield();
    plugin.start();

    expect(plugin.getSnapshot().active).toBe(false);
    expect(plugin.getSnapshot().effective.identities).toBe(true);
    expect(plugin.getSnapshot().effective.messageText).toBe(false);

    plugin.setActive(true);
    plugin.setPanic(true);
    expect(plugin.getSnapshot().effective.identities).toBe(true);
    expect(plugin.getSnapshot().effective.messageText).toBe(false);

    plugin.stop();
  });

  test("snapshot listeners cannot mutate state observed by later listeners", () => {
    const harness = createBetterDiscordHarness();
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const plugin = new ShareShield();
    plugin.start();

    const mutationResults = [];
    let firstSnapshot;
    let secondSnapshot;
    const firstListener = vi.fn((snapshot) => {
      firstSnapshot = snapshot;
      mutationResults.push(
        Reflect.set(snapshot, "active", true),
        Reflect.set(snapshot.settings, "preset", "full"),
        Reflect.set(snapshot.settings.customOverrides, "identities", false),
        Reflect.set(snapshot.settings.hotkeys, "toggle", "KeyZ"),
        Reflect.set(snapshot.settings.experimental, "screenShareDetection", true),
        Reflect.set(snapshot.effective, "identities", false),
        Reflect.set(snapshot.coverage[0], "status", "Corrupted"),
      );
    });
    const secondListener = vi.fn((snapshot) => {
      secondSnapshot = snapshot;
    });
    plugin.subscribe(firstListener);
    plugin.subscribe(secondListener);

    plugin.setStartProtected(true);

    expect(firstListener).toHaveBeenCalledOnce();
    expect(secondListener).toHaveBeenCalledOnce();
    expect(secondSnapshot).toBe(firstSnapshot);
    expect(mutationResults).toEqual(Array(7).fill(false));
    expect(secondSnapshot.active).toBe(false);
    expect(secondSnapshot.settings.preset).toBe("screenshot");
    expect(secondSnapshot.settings.customOverrides).toEqual({});
    expect(secondSnapshot.settings.hotkeys.toggle).toBe("Ctrl+Alt+KeyP");
    expect(secondSnapshot.settings.experimental.screenShareDetection).toBe(false);
    expect(secondSnapshot.effective.identities).toBe(true);
    expect(secondSnapshot.coverage[0].status).not.toBe("Corrupted");
    expect(secondSnapshot.settings.startProtected).toBe(true);

    expect(Object.isFrozen(secondSnapshot)).toBe(true);
    expect(Object.isFrozen(secondSnapshot.settings)).toBe(true);
    expect(Object.isFrozen(secondSnapshot.settings.customOverrides)).toBe(true);
    expect(Object.isFrozen(secondSnapshot.settings.hotkeys)).toBe(true);
    expect(Object.isFrozen(secondSnapshot.settings.experimental)).toBe(true);
    expect(Object.isFrozen(secondSnapshot.effective)).toBe(true);
    expect(Object.isFrozen(secondSnapshot.coverage)).toBe(true);
    expect(
      secondSnapshot.coverage.every(
        (entry) => Object.isFrozen(entry) && Object.isFrozen(entry.enabledFlags),
      ),
    ).toBe(true);
    plugin.stop();
  });

  test("a partial startup failure rolls back acquired resources", () => {
    const harness = createBetterDiscordHarness({ styleFailure: true });
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const plugin = new ShareShield();

    plugin.start();
    expect(document.querySelector("[data-ss-control-host]")).toBeNull();
    expect(document.getElementById("ss-test-style-runtime")).toBeNull();
    expect(plugin._running).toBe(false);
    expect(
      ROOT_STATE_CLASSES.some((className) =>
        document.documentElement.classList.contains(className),
      ),
    ).toBe(false);
  });

  test("failed React cleanup is retried on the next stop", () => {
    const harness = createBetterDiscordHarness({ controlUnmountFailures: 1 });
    vi.stubGlobal("BdApi", harness.BdApiMock);
    const plugin = new ShareShield();
    plugin.start();

    plugin.stop();
    expect(plugin._cleanups).toHaveLength(1);
    expect(document.querySelector("[data-ss-control-host]")).toBeNull();

    plugin.stop();
    expect(plugin._cleanups).toHaveLength(0);
    expect(plugin._controlRoot).toBeNull();
    expect(harness.toasts.some(({ message }) => message.includes("cleanup was incomplete"))).toBe(
      true,
    );
  });
});
