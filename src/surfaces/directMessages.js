import { SURFACE_DEFINITIONS } from "../masking/constants.js";
import {
  collectMatches,
  isCompactSquareVisual,
  isPluginOwned,
  markAliasOrConceal,
  normalizedVisibleText,
} from "./helpers.js";

const definition = SURFACE_DEFINITIONS.directMessages;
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
  for (const anchor of collectMatches([row], "a[href]")) {
    if (isConversationAnchor(anchor, documentRef)) return anchor;
  }
  return null;
}

function collectRows(roots) {
  const rows = collectMatches(roots, DIRECT_MESSAGE_ROW_SELECTOR);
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
  for (const element of collectMatches([row], DIRECT_MESSAGE_MARK_SELECTOR)) {
    context.unmark(element);
  }
}

function clearTouchedMarks(roots, context) {
  const marked = collectMatches(roots, DIRECT_MESSAGE_MARK_SELECTOR);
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
    const referencedIds = owner.getAttribute("aria-labelledby")?.split(/\s+/u).filter(Boolean);
    for (const id of referencedIds ?? []) {
      const candidate = documentRef.getElementById(id);
      if (
        !candidate ||
        candidate === row ||
        !row.contains(candidate) ||
        isPluginOwned(candidate) ||
        candidate.matches?.(NON_NAME_TARGET_SELECTOR) ||
        !normalizedVisibleText(candidate)
      ) {
        continue;
      }
      candidates.add(candidate);
    }
  }

  return candidates.size === 1 ? candidates.values().next().value : null;
}

function markCompactVisuals(row, context) {
  for (const visual of collectMatches([row], VISUAL_SELECTORS)) {
    if (isPluginOwned(visual) || !isCompactSquareVisual(visual)) continue;
    context.mark(visual, "visual", "partial");
  }
}

export const directMessagesHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    const protectNames = context.flags.directMessages === true;
    const protectAvatars = context.flags.avatars === true;
    clearTouchedMarks(roots, context);
    const rows = collectRows(roots);

    for (const row of rows) {
      if (isPluginOwned(row)) continue;
      clearOwnedMarks(row, context);

      const anchor = findConversationAnchor(row, context.document);
      if (!anchor) continue;

      const name = protectNames ? findReferencedName(row, anchor, context.document) : null;
      if (name) markAliasOrConceal(name, "dm", "exact", context);
      if (protectAvatars) markCompactVisuals(row, context);

      // When both pieces of a DM row are protected, retaining the row-level
      // fallback is safer than leaving an unrecognized name visible.
      if (protectNames && protectAvatars && !name) {
        markAliasOrConceal(row, "dm", "exact", context);
      }
    }
  },
});

export default directMessagesHandler;
