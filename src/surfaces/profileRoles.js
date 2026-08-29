import { collectMatches, isElement, normalizedVisibleText } from "./helpers.js";

const EXACT_PROFILE_ROLE_SELECTORS = Object.freeze([
  '[data-list-id^="user-profile-role"]',
  '[data-list-item-id^="user-profile-role"]',
  '[id^="user-profile-role-"]',
]);

const PROFILE_ROLE_CANDIDATE_SELECTORS = Object.freeze([
  ...EXACT_PROFILE_ROLE_SELECTORS,
  "[aria-label]",
  '[role="list"][aria-labelledby]',
]);

function normalizedLabel(value) {
  return String(value ?? "")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase();
}

function referencedElements(container, attribute) {
  const matches = new Set();
  const documentRef = container.ownerDocument;
  if (!documentRef?.getElementById) return matches;

  for (const id of (container.getAttribute?.(attribute) ?? "").split(/\s+/u)) {
    if (!id) continue;
    const target = documentRef.getElementById(id);
    if (target && target !== container) matches.add(target);
  }

  return matches;
}

function hasRolesLabel(element) {
  const label = normalizedLabel(element.getAttribute?.("aria-label"));
  return label === "roles" || label.startsWith("role:") || label.startsWith("roles:");
}

function hasRolesHeading(element) {
  if (!element.matches?.('[role="list"][aria-labelledby]')) return false;
  for (const heading of referencedElements(element, "aria-labelledby")) {
    if (normalizedLabel(normalizedVisibleText(heading)) === "roles") return true;
  }
  return false;
}

export function profileRoleConfidence(element) {
  if (!isElement(element)) return null;
  if (EXACT_PROFILE_ROLE_SELECTORS.some((selector) => element.matches?.(selector))) {
    return "exact";
  }
  return hasRolesLabel(element) || hasRolesHeading(element) ? "partial" : null;
}

export function collectProfileRoleContainers(container) {
  const matches = [];
  for (const element of collectMatches([container], PROFILE_ROLE_CANDIDATE_SELECTORS)) {
    const confidence = profileRoleConfidence(element);
    if (confidence) matches.push({ confidence, element });
  }
  return matches;
}

export function closestProfileRoleContext(element, boundary) {
  if (!isElement(element) || !isElement(boundary) || !boundary.contains?.(element)) return null;

  for (let current = element; current; current = current.parentElement) {
    if (profileRoleConfidence(current)) return current;
    if (current === boundary) break;
  }
  return null;
}

export { EXACT_PROFILE_ROLE_SELECTORS };
