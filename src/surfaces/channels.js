import { SURFACE_DEFINITIONS } from "../masking/constants.js";
import { collectMatches, isPluginOwned, markAliasOrConceal } from "./helpers.js";

const definition = SURFACE_DEFINITIONS.channels;
const CHANNEL_ITEM_SELECTOR = '[data-list-item-id^="channels___"]';
const CATEGORY_CUE_SELECTOR = [
  '[role="heading"]',
  '[aria-expanded="true"]',
  '[aria-expanded="false"]',
].join(", ");

function categoryTarget(element) {
  try {
    if (element.matches(CATEGORY_CUE_SELECTOR)) return element;
    return element.querySelector(CATEGORY_CUE_SELECTOR);
  } catch {
    return null;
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
    if (context.flags.channels) {
      const headerTitles = collectMatches(roots, ["header h1", '[role="banner"] h1']);
      for (const element of headerTitles) {
        if (isPluginOwned(element)) continue;
        markAliasOrConceal(element, "channel", "partial", context);
      }
    }

    if (context.flags.categories) markGenericCategoryHeadings(roots, context);

    for (const element of collectMatches(roots, CHANNEL_ITEM_SELECTOR)) {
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
