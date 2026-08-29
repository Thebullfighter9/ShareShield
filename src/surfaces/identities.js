import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import {
  collectMatches,
  isCompactSquareVisual,
  isElement,
  isPluginOwned,
  markAliasOrConceal,
  normalizedVisibleText,
} from "./helpers.js";
import { collectProfileContainers } from "./profileContainers.js";
import { closestProfileRoleContext } from "./profileRoles.js";

const definition = SURFACE_DEFINITIONS.identities;
const MEMBER_SELECTOR = '[data-list-item-id^="members-"]:not([data-list-item-id^="members-role-"])';
const MESSAGE_SELECTOR = '[data-list-item-id^="chat-messages"]';
const COMPACT_VISUAL_SELECTORS = ["img", "canvas", 'svg[role="img"]:not([aria-hidden="true"])'];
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
  const matches = collectMatches(roots, selectorList);

  for (const root of roots) {
    if (!isElement(root)) continue;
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
      (token) => value === token || value.startsWith(`${token}-`) || value.includes(`-${token}-`),
    );
  });
}

function liveRegionConfidence(element) {
  if (hasLiveSemanticId(element)) return "exact";
  if (LIVE_REGION_LABELS.has(normalizedLabel(element.getAttribute?.("aria-label")))) {
    return "partial";
  }

  for (const label of referencedElements(element, "aria-labelledby")) {
    if (LIVE_REGION_LABELS.has(normalizedLabel(normalizedVisibleText(label)))) return "partial";
  }

  if (!element.matches?.('aside, [role="region"], [role="complementary"]')) return null;
  for (const heading of collectMatches([element], HEADING_SELECTOR)) {
    if (LIVE_REGION_LABELS.has(normalizedLabel(normalizedVisibleText(heading)))) return "partial";
  }

  return null;
}

function collectLiveRegions(roots, outermost = false) {
  const recognized = [];
  const containers = collectMatches(roots, LIVE_REGION_SELECTOR);
  for (const root of roots) {
    if (!isElement(root)) continue;
    for (let current = root; current; current = current.parentElement) {
      if (current.matches?.(LIVE_REGION_SELECTOR)) containers.add(current);
    }
  }

  for (const element of containers) {
    if (isPluginOwned(element)) continue;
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
  for (const visual of collectMatches([container], COMPACT_VISUAL_SELECTOR)) {
    if (!isPluginOwned(visual) && isCompactSquareVisual(visual)) return true;
  }
  return false;
}

function hasIdentityLabel(container) {
  if (referencedElements(container, "aria-labelledby").size > 0) return true;
  return collectMatches([container], HEADING_SELECTOR).size > 0;
}

function collectLiveCards(region) {
  const candidates = [...collectMatches([region], LIVE_CARD_SELECTOR)].filter(
    (card) =>
      card !== region && !isPluginOwned(card) && hasCompactVisual(card) && hasIdentityLabel(card),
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
  if (!selected || !regionConfidence || isPluginOwned(region)) {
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
    trackingContext.mark(region, MASK_MODES.CONCEAL, regionConfidence);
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
  if (!context.flags.identities && !context.flags.avatars && !context.flags.activities) return;

  const concealRegion =
    context.flags.identities && context.flags.avatars && context.flags.activities;
  const selectedRegions = new Set(
    collectLiveRegions(roots, concealRegion).map(({ element }) => element),
  );
  const regions = new Set(selectedRegions);
  for (const root of roots) {
    if (!isElement(root)) continue;
    const rootRegion = trackedLiveRegion(root);
    if (rootRegion) {
      regions.add(rootRegion);
      continue;
    }
    const rootOwner = liveMarkOwner(root);
    if (rootOwner) regions.add(rootOwner);
    for (const marked of collectMatches([root], `[${definition.attribute}]`)) {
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
  if (isPluginOwned(target)) return null;
  const exact = MEMBER_ROLE_EXACT_SELECTORS.some((selector) => target.matches?.(selector));
  if (!exact && target.closest?.(MEMBER_SELECTOR)) return null;

  const list = target.closest?.(MEMBER_LIST_SELECTOR);
  if (!list || isPluginOwned(list)) return null;
  if (exact) return "exact";
  if (!MEMBER_ROLE_HEURISTIC_SELECTORS.some((selector) => target.matches?.(selector))) return null;
  if (target.hasAttribute?.("aria-haspopup")) return null;

  const labels = [target.getAttribute?.("aria-label"), normalizedVisibleText(target)];
  return labels.some((label) => /\d+\s*$/u.test(label ?? "")) ? "partial" : null;
}

function markMemberRoles(roots, context) {
  if (!context.flags.roles) return;

  const candidates = collectMatches(roots, MEMBER_ROLE_SELECTOR);
  for (const root of roots) {
    if (!isElement(root)) continue;
    for (let current = root; current; current = current.parentElement) {
      if (MEMBER_ROLE_MARKS.has(current)) candidates.add(current);
    }
    for (const marked of collectMatches([root], `[${definition.attribute}]`)) {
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
    context.mark(target, MASK_MODES.CONCEAL, confidence);
    MEMBER_ROLE_MARKS.add(target);
    MEMBER_ROLE_CONFIDENCE.set(target, confidence);
  }
}

function markIdentityTargets(container, confidence, context) {
  const marked = new Set();
  const targets = collectMatches([container], IDENTITY_TARGET_SELECTOR);
  for (const target of referencedElements(container, "aria-labelledby")) targets.add(target);

  for (const target of targets) {
    if (target === container || isPluginOwned(target)) continue;
    if (closestProfileRoleContext(target, container)) continue;
    markAliasOrConceal(target, "user", confidence, context);
    marked.add(target);
  }

  return marked;
}

function markActivityTargets(container, confidence, context) {
  const marked = new Set();
  const targets = collectMatches([container], ACTIVITY_TARGET_SELECTOR);
  for (const target of referencedElements(container, "aria-describedby")) targets.add(target);

  for (const target of targets) {
    if (target === container || isPluginOwned(target)) continue;
    context.mark(target, MASK_MODES.CONCEAL, confidence);
    marked.add(target);
  }

  return marked;
}

function markCompactVisuals(container, confidence, context, excludeMessageContent = false) {
  const marked = new Set();
  for (const visual of collectMatches([container], COMPACT_VISUAL_SELECTOR)) {
    if (isPluginOwned(visual) || !isCompactSquareVisual(visual)) continue;
    if (
      excludeMessageContent &&
      visual.closest?.('[id^="message-content-"], [id^="message-accessories-"]')
    ) {
      continue;
    }
    context.mark(visual, MASK_MODES.VISUAL, confidence);
    marked.add(visual);
  }
  return marked;
}

export const identitiesHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    processLiveNow(roots, context);
    markMemberRoles(roots, context);

    const allMemberProtections =
      context.flags.identities && context.flags.avatars && context.flags.activities;
    const memberContainers = collectContainers(roots, MEMBER_SELECTOR);

    for (const container of memberContainers) {
      if (isPluginOwned(container)) continue;
      if (allMemberProtections) {
        markAliasOrConceal(container, "user", "exact", context);
        continue;
      }
      if (context.flags.identities) markIdentityTargets(container, "exact", context);
      if (context.flags.avatars) markCompactVisuals(container, "exact", context);
      if (context.flags.activities) markActivityTargets(container, "exact", context);
    }

    if (context.flags.identities) {
      for (const element of collectMatches(roots, '[id^="message-username-"]')) {
        if (isPluginOwned(element)) continue;
        markAliasOrConceal(element, "user", "exact", context);
      }
    }

    if (context.flags.avatars) {
      for (const container of collectContainers(roots, MESSAGE_SELECTOR)) {
        if (isPluginOwned(container)) continue;
        markCompactVisuals(container, "partial", context, true);
      }
    }

    if (context.flags.identities || context.flags.avatars) {
      for (const { confidence, element: container } of collectProfileContainers(roots)) {
        if (isPluginOwned(container)) continue;
        if (context.flags.identities) markIdentityTargets(container, confidence, context);
        if (context.flags.avatars) markCompactVisuals(container, confidence, context);
      }
    }
  },
});

export default identitiesHandler;
