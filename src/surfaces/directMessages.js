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
const LABEL_OWNER_SELECTOR = 'a[href^="/channels/@me/"][aria-labelledby]';
const NON_NAME_TARGET_SELECTOR = 'button, [role="button"], img, video, canvas';
const VISUAL_SELECTORS = Object.freeze(["img", "video", "canvas"]);

function findReferencedName(row, documentRef) {
  if (typeof documentRef?.getElementById !== "function") return null;

  const candidates = new Set();
  const labelOwners = collectMatches([row], LABEL_OWNER_SELECTOR);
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
    const exactMatches = collectMatches(roots, DIRECT_MESSAGE_ROW_SELECTOR);

    for (const row of exactMatches) {
      if (isPluginOwned(row)) continue;

      const name = protectNames ? findReferencedName(row, context.document) : null;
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
