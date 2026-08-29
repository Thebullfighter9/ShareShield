import {
  collectMatches,
  isCompactSquareVisual,
  isElement,
  isPluginOwned,
  isSubstantialVisual,
} from "./helpers.js";

const EXACT_PROFILE_SELECTORS = Object.freeze([
  '[id^="user-profile-"]:not([id^="user-profile-role-"])',
  '[data-list-id^="user-profile"]:not([data-list-id^="user-profile-role"])',
  '[data-list-item-id^="user-profile-"]:not([data-list-item-id^="user-profile-role-"])',
]);
const SIDEBAR_SELECTORS = Object.freeze(["aside", '[role="complementary"]']);

function collectContainers(roots, selectors) {
  const selectorList = Array.isArray(selectors) ? selectors : [selectors];
  const selector = selectorList.join(",");
  const matches = collectMatches(roots, selector);

  for (const root of roots) {
    if (!isElement(root)) continue;
    for (let current = root; current; current = current.parentElement) {
      try {
        if (current.matches(selector)) matches.add(current);
      } catch {
        // Static semantic selectors are isolated from unsupported DOM implementations.
      }
    }
  }

  return matches;
}

function hasSubstantialImage(container, minimumSize) {
  for (const image of collectMatches(
    [container],
    ["img", "canvas", 'svg[role="img"]:not([aria-hidden="true"])'],
  )) {
    if (
      !isPluginOwned(image) &&
      isSubstantialVisual(image, minimumSize) &&
      isCompactSquareVisual(image)
    ) {
      return true;
    }
  }
  return false;
}

function hasProfileSemanticEvidence(container) {
  const label = container.getAttribute?.("aria-label")?.trim().toLowerCase() ?? "";
  if (label.includes("profile")) return true;

  return Boolean(
    container.querySelector?.(
      [
        '[role="status"]',
        '[aria-label="Roles" i]',
        '[aria-label^="Role:" i]',
        '[data-list-id^="user-profile-role"]',
        '[data-list-item-id^="user-profile-role"]',
        '[id^="user-profile-role-"]',
      ].join(","),
    ),
  );
}

function isLikelyProfileDialog(element) {
  return (
    hasSubstantialImage(element, 48) &&
    hasProfileSemanticEvidence(element) &&
    Boolean(element.querySelector?.('button, [role="button"]'))
  );
}

function isLikelyProfileSidebar(element) {
  if (element.querySelector?.('[data-list-item-id^="members-"]')) return false;
  if (!hasSubstantialImage(element, 64)) return false;
  if (!hasProfileSemanticEvidence(element)) return false;
  return Boolean(element.querySelector?.('button, [role="button"]'));
}

function overlapsExactProfile(container, exactProfiles) {
  for (const exact of exactProfiles) {
    if (container === exact || exact.contains(container)) return true;
  }
  return false;
}

export function collectProfileContainers(roots) {
  const candidates = [];
  const exactCandidates = [...collectContainers(roots, EXACT_PROFILE_SELECTORS)];
  const exactProfiles = exactCandidates.filter(
    (element) => !exactCandidates.some((outer) => outer !== element && outer.contains?.(element)),
  );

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

  return candidates.filter(
    ({ element }) =>
      !candidates.some(({ element: outer }) => outer !== element && outer.contains?.(element)),
  );
}

export { EXACT_PROFILE_SELECTORS };
