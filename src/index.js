import styles from "./styles.css";
import {
  DEFAULT_SETTINGS,
  PRESET_ORDER,
  PROTECTION_KEYS,
  cyclePreset,
  normalizeSettings,
  resolveProtection,
  serializeConfig,
} from "./core/settings.js";
import { createAliasSession } from "./core/aliases.js";
import {
  createHotkeyController,
  findHotkeyConflicts,
  normalizeHotkey,
  resolveHotkeyAction,
} from "./core/hotkeys.js";
import { createMaskingEngine } from "./masking/createMaskingEngine.js";
import { PanicScreen, ShieldControl, StreamingIndicator } from "./ui/components.js";
import { PROTECTION_LABELS, SettingsPanel } from "./ui/settingsPanel.js";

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

const EMPTY_FLAGS = Object.freeze(Object.fromEntries(PROTECTION_KEYS.map((key) => [key, false])));

function isEditableTarget(target) {
  return (
    target instanceof Element &&
    (target.matches("input, textarea, select") || target.getAttribute("contenteditable") === "true")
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
  return serializeConfig(settings);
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
  while (candidate && candidate !== documentRef.body && candidate !== documentRef.documentElement) {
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
    link && (link.matches?.(HELP_CONTROL_SELECTOR) || link.querySelector?.(HELP_CONTROL_SELECTOR)),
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

export default class ShareShield {
  constructor() {
    this._api = null;
    this._settings = normalizeSettings(DEFAULT_SETTINGS);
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
      if (!document.body || !document.documentElement) throw new Error("Discord DOM is not ready");

      this._api = new BdApi(PLUGIN_NAME);
      this._removeStalePluginUi();
      this._clearRootClasses();
      this._loadSettings();
      this._aliasSession = createAliasSession();
      this._active = this._settings.startProtected;

      this._api.DOM.removeStyle(STYLE_ID);
      this._api.DOM.addStyle(STYLE_ID, styles);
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
    return React.createElement(SettingsPanel, { React, plugin: this });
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
    this._showToast(next ? "ShareShield is on." : "ShareShield is off.", next ? "success" : "info");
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
    if (!PRESET_ORDER.includes(preset)) return;
    const previous = this._settings.preset;
    const next = copyConfig(this._settings);

    if (preset === "custom" && previous !== "custom") {
      next.customOverrides = { ...resolveProtection(this._settings) };
    }

    next.preset = preset;
    this._commitSettings(next, { refreshMasks: true });
  }

  activatePreset(preset) {
    if (!PRESET_ORDER.includes(preset) || !this._running) return;
    const previousPreset = this._settings.preset;
    const next = copyConfig(this._settings);
    if (preset === "custom" && previousPreset !== "custom") {
      next.customOverrides = { ...resolveProtection(this._settings) };
    } else if (preset !== "custom") {
      next.customOverrides = {};
    }
    next.preset = preset;

    const wasActive = this._active;
    this._settings = normalizeSettings(next);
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
    if (!PROTECTION_KEYS.includes(key)) return;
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
    const normalized = normalizeHotkey(value);
    if (!normalized) {
      this._showToast("Use a valid physical key chord such as Ctrl+Shift+KeyP.", "error");
      return false;
    }

    const nextBindings = { ...this._settings.hotkeys, [action]: normalized };
    const conflicts = findHotkeyConflicts(nextBindings);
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
    this._settings = normalizeSettings(DEFAULT_SETTINGS);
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
    if (!ReactDOM?.createRoot) throw new Error("BetterDiscord ReactDOM.createRoot is unavailable");
    return ReactDOM;
  }

  _loadSettings() {
    let loaded;
    try {
      loaded = this._api.Data.load(SETTINGS_KEY);
    } catch {
      loaded = undefined;
    }

    this._settings = normalizeSettings(loaded);
    this._settings.experimental.screenShareDetection = false;
    const serialized = serializeConfig(this._settings);
    if (JSON.stringify(loaded) !== JSON.stringify(serialized))
      this._api.Data.save(SETTINGS_KEY, serialized);
  }

  _saveSettings() {
    this._api?.Data.save(SETTINGS_KEY, serializeConfig(this._settings));
  }

  _commitSettings(candidate, { refreshMasks }) {
    this._settings = normalizeSettings(candidate);
    this._settings.experimental.screenShareDetection = false;
    this._saveSettings();
    this._hotkeys?.updateBindings(this._settings.hotkeys);
    this._applyState({ refreshMasks });
  }

  _installHotkeys() {
    this._hotkeys = createHotkeyController({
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
      const action = resolveHotkeyAction(event, this._settings.hotkeys);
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
      const preset = cyclePreset(this._settings.preset);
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
    const engine = createMaskingEngine({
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
    return this._active ? resolveProtection(this._settings) : EMPTY_FLAGS;
  }

  _getConfiguredFlags() {
    return resolveProtection(this._settings);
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
      React.createElement(ShieldControl, {
        React,
        active: this._active,
        hasProtection: Object.values(this._getConfiguredFlags()).some(Boolean),
        preset: this._settings.preset,
        panic: this._panic,
        reveal: this._reveal,
        onPanic: () => this.setPanic(true),
        onSelectPreset: (preset) => this.activatePreset(preset),
        onToggle: () => this.setActive(!this._active),
      }),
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
      React.createElement(StreamingIndicator, { React, reveal: this._reveal }),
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
      React.createElement(PanicScreen, { React, onExit: () => this.setPanic(false) }),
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
    for (const preset of PRESET_ORDER) {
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

export { PLUGIN_NAME, PROTECTION_LABELS, ROOT_STATE_CLASSES, SURFACE_LABELS };
