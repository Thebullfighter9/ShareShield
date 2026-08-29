import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import {
  collectMatches,
  isCompactSquareVisual,
  isElement,
  isPluginOwned,
  markAliasOrConceal,
  markContainerAliasOrVisual,
  normalizedVisibleText,
} from "./helpers.js";

const definition = SURFACE_DEFINITIONS.servers;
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
  return [...collectMatches([container], VISUAL_SELECTORS)].filter(
    (visual) => !isPluginOwned(visual) && isCompactSquareVisual(visual),
  );
}

function rootsTouchServerNavigation(roots, hasMatchedServer) {
  if (hasMatchedServer) return true;

  for (const root of roots) {
    if (!isElement(root)) continue;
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

  for (const server of collectMatches([documentRef], SERVER_SELECTORS)) {
    if (isPluginOwned(server)) continue;
    sources.push(new WeakRef(server));

    const visibleText = normalizedEvidence(normalizedVisibleText(server));
    if (visibleText) names.add(visibleText);

    for (const owner of collectMatches(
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
        const value = normalizedEvidence(normalizedVisibleText(label));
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
    if (!source?.isConnected || isPluginOwned(source)) return false;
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

  const tooltips = collectMatches(roots, TOOLTIP_SELECTOR);
  const serverNavigationTouched = rootsTouchServerNavigation(roots, hasMatchedServer);
  const { evidence, refreshed } = cachedServerTooltipEvidence(
    context.document,
    serverNavigationTouched,
  );
  const { describedIds, marked, names } = evidence;

  for (const root of roots) {
    if (!isElement(root)) continue;
    for (let current = root; current; current = current.parentElement) {
      if (marked.has(current)) tooltips.add(current);
    }
    for (const candidate of collectMatches([root], `[${definition.attribute}]`)) {
      if (marked.has(candidate)) tooltips.add(candidate);
    }
    if (!serverNavigationTouched) {
      for (const id of describedIds) {
        const describedTarget = context.document.getElementById?.(id);
        if (describedTarget && root.contains?.(describedTarget)) tooltips.add(describedTarget);
      }
    }
  }

  if (serverNavigationTouched || refreshed) {
    for (const tooltip of collectMatches([context.document], TOOLTIP_SELECTOR)) {
      tooltips.add(tooltip);
    }
    for (const candidate of collectMatches([context.document], `[${definition.attribute}]`)) {
      if (marked.has(candidate)) tooltips.add(candidate);
    }
    for (const id of describedIds) {
      const describedTarget = context.document.getElementById?.(id);
      if (describedTarget) tooltips.add(describedTarget);
    }
  }

  for (const tooltip of tooltips) {
    if (!tooltip.isConnected || isPluginOwned(tooltip)) {
      context.unmark(tooltip);
      marked.delete(tooltip);
      continue;
    }

    const descriptorMatch = Boolean(tooltip.id && describedIds.has(tooltip.id));
    const visibleText = normalizedEvidence(normalizedVisibleText(tooltip));
    const nameMatch = Boolean(visibleText && names.has(visibleText));
    if (!descriptorMatch && !nameMatch) {
      context.unmark(tooltip);
      marked.delete(tooltip);
      continue;
    }

    markAliasOrConceal(tooltip, "server", descriptorMatch ? "exact" : "partial", context);
    marked.add(tooltip);
  }
}

function markServerName(container, confidence, context) {
  const labels = collectMatches(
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
    if (label === container || isPluginOwned(label)) continue;
    markAliasOrConceal(label, "server", confidence, context);
  }
}

function processServer(container, confidence, context, requireVisualEvidence) {
  if (isPluginOwned(container)) return;
  const visuals = compactVisuals(container);
  if (requireVisualEvidence && visuals.length === 0) return;

  if (context.flags.servers && context.flags.serverIcons) {
    markContainerAliasOrVisual(container, "server", confidence, context);
    return;
  }
  if (context.flags.servers) markServerName(container, confidence, context);
  if (context.flags.serverIcons) {
    for (const visual of visuals) context.mark(visual, MASK_MODES.VISUAL, confidence);
  }
}

export const serversHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    const partialServers = collectMatches(roots, SERVER_PARTIAL_SELECTOR);
    for (const element of partialServers) {
      processServer(element, "partial", context, true);
    }

    const exactServers = collectMatches(roots, SERVER_EXACT_SELECTOR);
    for (const element of exactServers) {
      processServer(element, "exact", context, false);
    }

    markServerTooltips(roots, context, partialServers.size > 0 || exactServers.size > 0);
  },
});

export default serversHandler;
