import { collectMatches, isElement, isPluginOwned, isSubstantialVisual } from "./helpers.js";

const EXACT_PROFILE_SELECTORS = Object.freeze([
  '[id^="user-profile-"]',
  '[data-list-id^="user-profile"]',
  '[data-list-item-id^="user-profile-"]',
]);
const SIDEBAR_SELECTORS = Object.freeze(["aside", '[role="complementary"]']);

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

function hasSubstantialImage(container, minimumSize) {
  for (const image of collectMatches([container], "img")) {
    if (!isPluginOwned(image) && isSubstantialVisual(image, minimumSize)) return true;
  }
  return false;
}

function isLikelyProfileDialog(element) {
  return (
    hasSubstantialImage(element, 48) && Boolean(element.querySelector?.('button, [role="button"]'))
  );
}

function isLikelyProfileSidebar(element) {
  if (element.querySelector?.('[data-list-item-id^="members-"]')) return false;
  if (!hasSubstantialImage(element, 64)) return false;
  return Boolean(element.querySelector?.('button, [role="button"]'));
}

function overlapsExactProfile(container, exactProfiles) {
  for (const exact of exactProfiles) {
    if (container === exact || container.contains(exact) || exact.contains(container)) return true;
  }
  return false;
}

export function collectProfileContainers(roots) {
  const candidates = [];
  const exactProfiles = collectContainers(roots, EXACT_PROFILE_SELECTORS);

  for (const element of exactProfiles) {
    if (!isPluginOwned(element)) candidates.push({ confidence: "exact", element });
  }

  for (const element of collectContainers(roots, '[role="dialog"]')) {
    if (
      isPluginOwned(element) ||
      overlapsExactProfile(element, exactProfiles) ||
      !isLikelyProfileDialog(element)
    ) {
      continue;
    }
    candidates.push({ confidence: "partial", element });
  }

  for (const element of collectContainers(roots, SIDEBAR_SELECTORS)) {
    if (
      isPluginOwned(element) ||
      overlapsExactProfile(element, exactProfiles) ||
      !isLikelyProfileSidebar(element)
    ) {
      continue;
    }
    candidates.push({ confidence: "partial", element });
  }

  return candidates;
}

export { EXACT_PROFILE_SELECTORS };
