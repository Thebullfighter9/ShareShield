import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import { collectMatches, isElement, isPluginOwned, isSubstantialVisual } from "./helpers.js";

const definition = SURFACE_DEFINITIONS.profiles;
const EXACT_PROFILE_SELECTORS = [
  '[id^="user-profile-"]',
  '[data-list-id^="user-profile"]',
  '[data-list-item-id^="user-profile-"]',
];

function isLikelyProfileDialog(element) {
  const image = element.querySelector?.("img");
  if (!image || !isSubstantialVisual(image, 48)) return false;
  return Boolean(element.querySelector?.('button, [role="button"]'));
}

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

function markProfileIdentity(container, confidence, context) {
  const targets = collectMatches(
    [container],
    [
      "header h1",
      "header h2",
      "header h3",
      "header h4",
      "header h5",
      "header h6",
      'header [role="heading"]',
      '[role="banner"] [role="heading"]',
      '[role="banner"] h1',
      '[role="banner"] h2',
      '[role="banner"] h3',
    ],
  );
  for (const target of referencedElements(container, "aria-labelledby")) targets.add(target);
  for (const target of targets) {
    if (target === container || isPluginOwned(target)) continue;
    context.mark(target, MASK_MODES.CONCEAL, confidence);
  }
}

function markActivities(container, confidence, context) {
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

function isExternalAccountLink(anchor, documentRef) {
  try {
    const url = new URL(anchor.href, documentRef.baseURI);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const hostname = url.hostname.toLowerCase();
    return (
      hostname !== documentRef.location?.hostname?.toLowerCase() &&
      hostname !== "discord.com" &&
      !hostname.endsWith(".discord.com") &&
      hostname !== "discordapp.com" &&
      !hostname.endsWith(".discordapp.com")
    );
  } catch {
    return false;
  }
}

function markConnectedAccounts(container, confidence, context) {
  for (const anchor of collectMatches([container], "a[href]")) {
    if (isPluginOwned(anchor) || !isExternalAccountLink(anchor, context.document)) continue;
    const accountItem = anchor.closest?.('li, [role="listitem"]');
    const accountList = accountItem?.closest?.('ul, ol, [role="list"]');
    if (
      !accountItem ||
      !accountList ||
      accountItem === container ||
      !container.contains(accountItem) ||
      !container.contains(accountList)
    ) {
      continue;
    }
    context.mark(accountItem, MASK_MODES.CONCEAL, confidence);
  }
}

function processProfile(container, confidence, context) {
  if (isPluginOwned(container)) return;
  if (context.flags.profiles && context.flags.activities && context.flags.connectedAccounts) {
    context.mark(container, MASK_MODES.CONCEAL, confidence);
    return;
  }
  if (context.flags.profiles) markProfileIdentity(container, confidence, context);
  if (context.flags.activities) markActivities(container, confidence, context);
  if (context.flags.connectedAccounts) markConnectedAccounts(container, confidence, context);
}

export const profilesHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    for (const element of collectContainers(roots, '[role="dialog"]')) {
      if (!isLikelyProfileDialog(element)) continue;
      processProfile(element, "partial", context);
    }

    for (const element of collectContainers(roots, EXACT_PROFILE_SELECTORS)) {
      processProfile(element, "exact", context);
    }
  },
});

export default profilesHandler;
