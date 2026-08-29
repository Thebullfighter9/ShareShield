import {
  ALIAS_ATTRIBUTE,
  COVERAGE_STATUSES,
  MASK_MODES,
  SURFACE_ATTRIBUTE_NAMES,
} from "./constants.js";
import { SURFACE_HANDLERS } from "../surfaces/index.js";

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
const VALID_MODES = new Set(Object.values(MASK_MODES));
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
      throw new TypeError(`Masking handler ${handler.id} requires a namespaced data attribute.`);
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
  if (status === COVERAGE_STATUSES.DISABLED) {
    return "Protection is disabled for this surface.";
  }
  if (status === COVERAGE_STATUSES.ERROR) {
    const retained = exactMatches + partialMatches;
    return retained
      ? `The handler failed; ${retained} existing mask${retained === 1 ? " remains" : "s remain"}.`
      : "The handler failed before it established coverage.";
  }
  if (status === COVERAGE_STATUSES.NOT_PRESENT) {
    const protections = `${enabledFlagCount} enabled protection${enabledFlagCount === 1 ? "" : "s"}`;
    return `No supported semantic match was observed for ${protections}; absence and an unrecognized current variant cannot be distinguished.`;
  }
  if (status === COVERAGE_STATUSES.PROTECTED) {
    return `${exactMatches} exact semantic match${exactMatches === 1 ? "" : "es"} for the single enabled protection. Unrecognized candidates cannot be detected.`;
  }
  const evidence = `${exactMatches} exact and ${partialMatches} heuristic match${partialMatches === 1 ? "" : "es"}`;
  if (enabledFlagCount > 1) {
    return `${evidence} across ${enabledFlagCount} enabled protections; evidence is not attributable per protection, so this aggregate remains partial. Unrecognized candidates cannot be detected.`;
  }
  return `${evidence} for the enabled protection; heuristic evidence keeps this row partial. Unrecognized candidates cannot be detected.`;
}

function statusForState(state) {
  if (!state.enabled) return COVERAGE_STATUSES.DISABLED;
  if (state.lastBatchError) return COVERAGE_STATUSES.ERROR;
  if (state.partial.size > 0) return COVERAGE_STATUSES.PARTIAL;
  if (state.exact.size > 0) {
    return state.enabledFlags.length === 1
      ? COVERAGE_STATUSES.PROTECTED
      : COVERAGE_STATUSES.PARTIAL;
  }
  return COVERAGE_STATUSES.NOT_PRESENT;
}

/**
 * Owns ShareShield's DOM masking attributes and the single scoped mutation observer.
 * Mutations are coalesced into bounded animation-frame batches; explicit refreshes
 * synchronously process the current document to avoid an unmasked transition frame.
 */
export function createMaskingEngine({
  document: documentRef = globalThis.document,
  window: windowRef = globalThis.window,
  aliasRegistry,
  getProtectionFlags = () => ({}),
  handlers = SURFACE_HANDLERS,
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
    ...new Set([...activeHandlers.map((handler) => handler.attribute), ALIAS_ATTRIBUTE]),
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
    clearTimeoutOverride ?? windowRef?.clearTimeout?.bind(windowRef) ?? globalThis.clearTimeout;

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
      const current = element.getAttribute(ALIAS_ATTRIBUTE);
      if (alias && current !== alias) element.setAttribute(ALIAS_ATTRIBUTE, alias);
      else if (!alias && current !== null) element.removeAttribute(ALIAS_ATTRIBUTE);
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
    const markedElements = new Set([...state.exact, ...state.partial, ...state.aliases.keys()]);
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
    const markedElements = new Set([...state.exact, ...state.partial, ...state.aliases.keys()]);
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
    if (mode === MASK_MODES.ALIAS) {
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
      report.map(({ enabledFlags, errorCount, exactMatches, id, partialMatches, status }) => ({
        enabledFlags,
        errorCount,
        exactMatches,
        id,
        partialMatches,
        status,
      })),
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
        const markedElements = new Set([...state.exact, ...state.partial, ...state.aliases.keys()]);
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

    const roots = [...pendingRoots].filter((node) => node === scope || safeContains(scope, node));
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

    if (attribute === ALIAS_ATTRIBUTE) {
      return element.getAttribute(ALIAS_ATTRIBUTE) === currentAliasFor(element);
    }

    const handler = handlersByAttribute.get(attribute);
    if (!handler) return false;
    const state = states.get(handler.id);
    const tracked =
      state.exact.has(element) || state.partial.has(element) || state.aliases.has(element);
    const mode = element.getAttribute(attribute);
    if (!tracked) return mode === null;
    if (mode === null) return false;
    return state.aliases.has(element) ? mode === MASK_MODES.ALIAS : VALID_MODES.has(mode);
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
    if (!active || (!Array.isArray(records) && typeof records?.[Symbol.iterator] !== "function")) {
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
        const removedContainsMask = removedNodes.some((node) => removedNodeContainsMask(node));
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
      for (const element of scope.querySelectorAll(`[${ALIAS_ATTRIBUTE}]`)) {
        element.removeAttribute(ALIAS_ATTRIBUTE);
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
        for (const element of scope.querySelectorAll(`[${ALIAS_ATTRIBUTE}]`)) {
          element.removeAttribute(ALIAS_ATTRIBUTE);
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

export const MASKING_ATTRIBUTE_NAMES = Object.freeze([...SURFACE_ATTRIBUTE_NAMES, ALIAS_ATTRIBUTE]);
