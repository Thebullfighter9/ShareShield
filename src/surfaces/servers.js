import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import {
  collectMatches,
  isCompactSquareVisual,
  isPluginOwned,
  markAliasOrConceal,
  markContainerAliasOrVisual,
} from "./helpers.js";

const definition = SURFACE_DEFINITIONS.servers;
const VISUAL_SELECTORS = ["img", "canvas", 'svg[role="img"]:not([aria-hidden="true"])'];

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
    for (const element of collectMatches(roots, '[role="tree"] [role="treeitem"]')) {
      processServer(element, "partial", context, true);
    }

    for (const element of collectMatches(roots, '[data-list-item-id^="guildsnav___"]')) {
      processServer(element, "exact", context, false);
    }
  },
});

export default serversHandler;
