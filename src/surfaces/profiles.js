import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import { collectMatches, isElement, isPluginOwned } from "./helpers.js";
import { collectProfileContainers } from "./profileContainers.js";
import { collectProfileRoleContainers } from "./profileRoles.js";

const definition = SURFACE_DEFINITIONS.profiles;
const PROFILE_MARK_OWNER = new WeakMap();
const PROFILE_REGIONS = new WeakSet();
const PROFILE_REGION_STATE = new WeakMap();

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

function markRoles(container, context) {
  for (const { confidence: roleConfidence, element: target } of collectProfileRoleContainers(
    container,
  )) {
    if (isPluginOwned(target)) continue;
    context.mark(target, MASK_MODES.CONCEAL, roleConfidence);
  }
}

function collectTouchedProfileRegions(roots) {
  const regions = new Set();

  function addTrackedAncestors(element) {
    for (let current = element; current; current = current.parentElement) {
      if (PROFILE_REGIONS.has(current)) regions.add(current);
    }
  }

  for (const root of roots) {
    if (!isElement(root)) continue;
    const rootOwner = profileMarkOwner(root);
    if (rootOwner) regions.add(rootOwner);
    for (const marked of collectMatches([root], `[${definition.attribute}]`)) {
      const owner = profileMarkOwner(marked);
      if (owner) regions.add(owner);
    }
  }

  for (const root of roots) {
    if (!isElement(root)) continue;
    addTrackedAncestors(root);
    if (PROFILE_REGIONS.has(root)) regions.add(root);
  }

  return regions;
}

function trackedProfileMarks(region) {
  return new Map(PROFILE_REGION_STATE.get(region)?.marks ?? []);
}

function profileMarkOwner(element) {
  return PROFILE_MARK_OWNER.get(element)?.deref?.() ?? null;
}

function releaseProfileMark(region, element, context) {
  const owner = profileMarkOwner(element);
  if (owner && owner !== region) return;
  context.unmark(element);
  if (owner === region) PROFILE_MARK_OWNER.delete(element);
}

function profileTrackingContext(region, previousMarks, context, nextMarks) {
  return {
    ...context,
    mark(element, mode, confidence, alias) {
      const previousConfidence = previousMarks.get(element);
      if (previousConfidence && previousConfidence !== confidence) context.unmark(element);
      context.mark(element, mode, confidence, alias);
      PROFILE_MARK_OWNER.set(element, new WeakRef(region));
      nextMarks.set(element, confidence);
    },
  };
}

function processProfile(container, confidence, context) {
  if (isPluginOwned(container)) return;
  if (
    context.flags.profiles &&
    context.flags.activities &&
    context.flags.connectedAccounts &&
    context.flags.roles
  ) {
    context.mark(container, MASK_MODES.CONCEAL, confidence);
    return;
  }
  if (context.flags.profiles) markProfileIdentity(container, confidence, context);
  if (context.flags.activities) markActivities(container, confidence, context);
  if (context.flags.connectedAccounts) {
    markConnectedAccounts(container, confidence, context);
  }
  if (context.flags.roles) markRoles(container, context);
}

function reconcileProfile(container, confidence, context) {
  const previousMarks = trackedProfileMarks(container);
  if (!confidence || isPluginOwned(container)) {
    for (const marked of previousMarks.keys()) releaseProfileMark(container, marked, context);
    PROFILE_REGIONS.delete(container);
    PROFILE_REGION_STATE.delete(container);
    return;
  }

  PROFILE_REGIONS.add(container);
  const nextMarks = new Map();
  processProfile(
    container,
    confidence,
    profileTrackingContext(container, previousMarks, context, nextMarks),
  );
  for (const marked of previousMarks.keys()) {
    if (!nextMarks.has(marked)) releaseProfileMark(container, marked, context);
  }
  PROFILE_REGION_STATE.set(container, { marks: nextMarks });
}

export const profilesHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    const recognized = new Map(
      collectProfileContainers(roots).map(({ confidence, element }) => [element, confidence]),
    );
    const regions = collectTouchedProfileRegions(roots);
    for (const element of recognized.keys()) regions.add(element);

    for (const element of regions) {
      if (!recognized.has(element)) reconcileProfile(element, null, context);
    }
    for (const element of regions) {
      if (recognized.has(element)) reconcileProfile(element, recognized.get(element), context);
    }
  },
});

export default profilesHandler;
