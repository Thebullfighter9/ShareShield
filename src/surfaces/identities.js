import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import {
  collectMatches,
  isCompactSquareVisual,
  isElement,
  isPluginOwned,
  markAliasOrConceal,
} from "./helpers.js";

const definition = SURFACE_DEFINITIONS.identities;
const MEMBER_SELECTOR = '[data-list-item-id^="members-"]';
const MESSAGE_SELECTOR = '[data-list-item-id^="chat-messages"]';
const PROFILE_SELECTORS = [
  '[id^="user-profile-"]',
  '[data-list-id^="user-profile"]',
  '[data-list-item-id^="user-profile-"]',
];
const COMPACT_VISUAL_SELECTORS = ["img", "canvas", 'svg[role="img"]:not([aria-hidden="true"])'];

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

function markIdentityTargets(container, confidence, context) {
  const targets = collectMatches(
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
  for (const target of referencedElements(container, "aria-labelledby")) targets.add(target);

  for (const target of targets) {
    if (target === container || isPluginOwned(target)) continue;
    markAliasOrConceal(target, "user", confidence, context);
  }
}

function markActivityTargets(container, confidence, context) {
  const targets = collectMatches(
    [container],
    ['[role="status"]', '[aria-live]:not([aria-live="off"])', "time[datetime]"],
  );
  for (const target of referencedElements(container, "aria-describedby")) targets.add(target);

  for (const target of targets) {
    if (target === container || isPluginOwned(target)) continue;
    context.mark(target, MASK_MODES.CONCEAL, confidence);
  }
}

function markCompactVisuals(container, confidence, context, excludeMessageContent = false) {
  for (const visual of collectMatches([container], COMPACT_VISUAL_SELECTORS)) {
    if (isPluginOwned(visual) || !isCompactSquareVisual(visual)) continue;
    if (
      excludeMessageContent &&
      visual.closest?.('[id^="message-content-"], [id^="message-accessories-"]')
    ) {
      continue;
    }
    context.mark(visual, MASK_MODES.VISUAL, confidence);
  }
}

export const identitiesHandler = Object.freeze({
  ...definition,
  process(roots, context) {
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
      for (const container of collectContainers(roots, PROFILE_SELECTORS)) {
        if (isPluginOwned(container)) continue;
        if (context.flags.identities) markIdentityTargets(container, "exact", context);
        if (context.flags.avatars) markCompactVisuals(container, "exact", context);
      }
    }
  },
});

export default identitiesHandler;
