import { SURFACE_DEFINITIONS } from "../masking/constants.js";
import {
  collectMatches,
  isPluginOwned,
  markAliasOrConceal,
  normalizedVisibleText,
} from "./helpers.js";

const definition = SURFACE_DEFINITIONS.channels;
const CHANNEL_ITEM_SELECTOR = '[data-list-item-id^="channels___"]';
const DIRECT_MESSAGE_ITEM_SELECTOR = '[data-list-item-id^="private-channels-"]';
const CHANNEL_MARK_SELECTOR = `[${definition.attribute}]`;
const CHANNEL_CONTEXT_SELECTORS = Object.freeze(["main", '[role="main"]']);
const CHANNEL_HEADER_SELECTORS = Object.freeze(["header h1", '[role="banner"] h1']);
const HEADER_EXCLUDED_CONTEXT_SELECTOR = 'dialog, [role="dialog"], [role="menu"], [role="listbox"]';
const HEADER_RECONCILIATION_SELECTOR = [
  ...CHANNEL_CONTEXT_SELECTORS,
  "header",
  CHANNEL_ITEM_SELECTOR,
  DIRECT_MESSAGE_ITEM_SELECTOR,
  CHANNEL_MARK_SELECTOR,
].join(", ");
const HEADER_RECONCILIATION_ANCESTOR_SELECTOR = [
  "header",
  CHANNEL_ITEM_SELECTOR,
  DIRECT_MESSAGE_ITEM_SELECTOR,
  CHANNEL_MARK_SELECTOR,
].join(", ");
const CATEGORY_CUE_SELECTOR = [
  '[role="heading"]',
  '[aria-expanded="true"]',
  '[aria-expanded="false"]',
].join(", ");

function collectContainers(roots, selectors) {
  const matches = collectMatches(roots, selectors);

  for (const root of roots) {
    if (!root?.closest) continue;
    for (const selector of selectors) {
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

function routeState(documentRef) {
  try {
    const pathname = documentRef?.defaultView?.location?.pathname;
    if (typeof pathname !== "string") return "unknown";

    const segments = pathname.split("/").filter(Boolean);
    if (segments[0] !== "channels" || !segments[1]) return "unknown";
    return segments[1] === "@me" ? "dm" : "guild";
  } catch {
    return "unknown";
  }
}

function rootsRequireHeaderReconciliation(roots) {
  if (collectMatches(roots, HEADER_RECONCILIATION_SELECTOR).size > 0) return true;

  for (const root of roots) {
    if (!root?.closest) continue;
    try {
      if (root.closest(HEADER_RECONCILIATION_ANCESTOR_SELECTOR)) return true;
    } catch {
      // Static semantic selectors are isolated from unsupported DOM implementations.
    }
  }

  return false;
}

function collectTouchedChannelMarks(roots) {
  const marked = collectMatches(roots, CHANNEL_MARK_SELECTOR);
  for (const root of roots) {
    if (!root?.closest) continue;
    try {
      const ancestor = root.closest(CHANNEL_MARK_SELECTOR);
      if (ancestor) marked.add(ancestor);
    } catch {
      // Static semantic selectors are isolated from unsupported DOM implementations.
    }
  }
  return marked;
}

function collectChannelItems(roots) {
  return collectContainers(roots, [CHANNEL_ITEM_SELECTOR]);
}

function categoryTarget(element) {
  try {
    if (element.matches(CATEGORY_CUE_SELECTOR)) return element;
    return element.querySelector(CATEGORY_CUE_SELECTOR);
  } catch {
    return null;
  }
}

function collectGuildChannelRows(documentRef) {
  const rows = new Set();
  for (const row of collectMatches([documentRef], CHANNEL_ITEM_SELECTOR)) {
    if (isPluginOwned(row) || categoryTarget(row)) continue;
    rows.add(row);
  }
  return rows;
}

function isExcludedHeader(element) {
  try {
    return Boolean(element.closest(HEADER_EXCLUDED_CONTEXT_SELECTOR));
  } catch {
    return true;
  }
}

function qualifiedChannelHeaders(documentRef, currentRoute) {
  const qualified = new Set();
  if (currentRoute === "dm") return qualified;

  const channelRows = collectGuildChannelRows(documentRef);
  if (channelRows.size === 0) return qualified;

  const correlatedNames = new Set();
  if (currentRoute === "unknown") {
    for (const row of channelRows) {
      const name = normalizedVisibleText(row);
      if (name) correlatedNames.add(name);
    }
  }

  for (const container of collectContainers([documentRef], CHANNEL_CONTEXT_SELECTORS)) {
    if (isPluginOwned(container)) continue;

    for (const element of collectMatches([container], CHANNEL_HEADER_SELECTORS)) {
      if (isPluginOwned(element) || isExcludedHeader(element)) continue;
      if (currentRoute === "guild" || correlatedNames.has(normalizedVisibleText(element))) {
        qualified.add(element);
      }
    }
  }

  return qualified;
}

function reconcileChannelHeaders(context, currentRoute) {
  const qualified = context.flags.channels
    ? qualifiedChannelHeaders(context.document, currentRoute)
    : new Set();

  for (const element of collectMatches([context.document], `h1[${definition.attribute}]`)) {
    if (!qualified.has(element)) context.unmark(element);
  }

  for (const element of qualified) {
    markAliasOrConceal(element, "channel", "partial", context);
  }
}

function clearChannelMarks(context) {
  for (const element of collectMatches([context.document], CHANNEL_MARK_SELECTOR)) {
    context.unmark(element);
  }
}

function markGenericCategoryHeadings(roots, context) {
  const navigationContainers = collectMatches(roots, ["nav", '[role="tree"]']);
  for (const root of roots) {
    if (!root?.closest) continue;
    try {
      const navigation = root.closest('nav, [role="tree"]');
      if (navigation) navigationContainers.add(navigation);
    } catch {
      // Static semantic selectors are isolated from unsupported DOM implementations.
    }
  }

  for (const navigation of navigationContainers) {
    if (isPluginOwned(navigation) || !navigation.querySelector?.(CHANNEL_ITEM_SELECTOR)) continue;
    for (const heading of collectMatches(
      [navigation],
      [
        "h2",
        "h3",
        "h4",
        '[role="heading"][aria-level]:not([aria-level="1"])',
        'button[aria-expanded="true"]',
        'button[aria-expanded="false"]',
        '[role="button"][aria-expanded="true"]',
        '[role="button"][aria-expanded="false"]',
      ],
    )) {
      if (heading === navigation || isPluginOwned(heading)) continue;
      markAliasOrConceal(heading, "category", "partial", context);
    }
  }
}

export const channelsHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    const currentRoute = routeState(context.document);
    const reconcileHeaders = rootsRequireHeaderReconciliation(roots);
    for (const element of collectTouchedChannelMarks(roots)) context.unmark(element);

    if (currentRoute === "dm") {
      if (reconcileHeaders) clearChannelMarks(context);
      return;
    }

    if (reconcileHeaders) reconcileChannelHeaders(context, currentRoute);

    if (context.flags.categories) markGenericCategoryHeadings(roots, context);

    for (const element of collectChannelItems(roots)) {
      if (isPluginOwned(element)) continue;
      const category = categoryTarget(element);
      if (category) {
        if (context.flags.categories && !isPluginOwned(category)) {
          markAliasOrConceal(category, "category", "exact", context);
        }
        continue;
      }
      if (context.flags.channels) markAliasOrConceal(element, "channel", "exact", context);
    }
  },
});

export default channelsHandler;
