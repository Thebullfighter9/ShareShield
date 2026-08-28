import { MASK_MODES, PLUGIN_OWNED_ATTRIBUTE } from "../masking/constants.js";

const ELEMENT_NODE = 1;
const DOCUMENT_NODE = 9;
const DOCUMENT_FRAGMENT_NODE = 11;
const MAX_ALIAS_SOURCE_LENGTH = 256;

export function isQueryableNode(node) {
  return Boolean(
    node &&
    [ELEMENT_NODE, DOCUMENT_NODE, DOCUMENT_FRAGMENT_NODE].includes(node.nodeType) &&
    typeof node.querySelectorAll === "function",
  );
}

export function isElement(node) {
  return Boolean(node && node.nodeType === ELEMENT_NODE);
}

export function isPluginOwned(element) {
  if (!isElement(element)) return false;

  try {
    return Boolean(element.closest(`[${PLUGIN_OWNED_ATTRIBUTE}]`));
  } catch {
    return false;
  }
}

export function collectMatches(roots, selectors) {
  const matches = new Set();
  const selectorList = Array.isArray(selectors) ? selectors : [selectors];

  for (const root of roots) {
    if (!isQueryableNode(root)) continue;

    for (const selector of selectorList) {
      if (typeof selector !== "string" || !selector) continue;

      if (isElement(root)) {
        try {
          if (root.matches(selector)) matches.add(root);
        } catch {
          // Static selectors are isolated so one unsupported selector cannot stop a surface.
        }
      }

      try {
        for (const element of root.querySelectorAll(selector)) matches.add(element);
      } catch {
        // Static selectors are isolated so one unsupported selector cannot stop a surface.
      }
    }
  }

  return matches;
}

export function normalizedVisibleText(element) {
  if (!isElement(element)) return "";

  try {
    return String(element.textContent ?? "")
      .replace(/\s+/gu, " ")
      .trim()
      .slice(0, MAX_ALIAS_SOURCE_LENGTH);
  } catch {
    return "";
  }
}

export function markAliasOrConceal(element, category, confidence, context) {
  if (!isElement(element) || isPluginOwned(element)) return;

  const visibleText = normalizedVisibleText(element);
  if (!visibleText) {
    context.mark(element, MASK_MODES.CONCEAL, confidence);
    return;
  }

  const alias = context.createAlias(category, visibleText);
  if (!alias) {
    context.mark(element, MASK_MODES.CONCEAL, confidence);
    return;
  }

  context.mark(element, MASK_MODES.ALIAS, confidence, alias);
}

export function markVisualDescendants(container, confidence, context) {
  if (!isElement(container) || isPluginOwned(container)) return 0;

  let marked = 0;
  for (const visual of collectMatches([container], ["img", "video", "canvas"])) {
    if (isPluginOwned(visual)) continue;
    context.mark(visual, MASK_MODES.VISUAL, confidence);
    marked += 1;
  }

  return marked;
}

export function elementDimensions(element) {
  if (!isElement(element)) return { height: 0, width: 0 };

  let rect;
  try {
    rect = element.getBoundingClientRect?.() ?? null;
  } catch {
    rect = null;
  }

  const width = Math.max(
    Number(rect?.width) || 0,
    Number(element.clientWidth) || 0,
    Number(element.naturalWidth) || 0,
    Number(element.width) || 0,
  );
  const height = Math.max(
    Number(rect?.height) || 0,
    Number(element.clientHeight) || 0,
    Number(element.naturalHeight) || 0,
    Number(element.height) || 0,
  );

  return { height, width };
}

export function isSubstantialVisual(element, minimumSize = 40) {
  const { height, width } = elementDimensions(element);
  return width >= minimumSize && height >= minimumSize;
}

export function isCompactSquareVisual(element) {
  const { height, width } = elementDimensions(element);
  if (width < 20 || height < 20 || width > 128 || height > 128) return false;
  return Math.abs(width - height) <= Math.max(width, height) * 0.35;
}

export function markContainerAliasOrVisual(container, category, confidence, context) {
  if (!isElement(container) || isPluginOwned(container)) return;

  const visibleText = normalizedVisibleText(container);
  if (visibleText) {
    markAliasOrConceal(container, category, confidence, context);
  } else {
    context.mark(container, MASK_MODES.VISUAL, confidence);
  }

  markVisualDescendants(container, confidence, context);
}

export function hasMeaningfulContent(element) {
  if (!isElement(element)) return false;
  return Boolean(normalizedVisibleText(element) || element.childElementCount > 0);
}
