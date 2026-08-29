import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import { collectMatches, hasMeaningfulContent, isPluginOwned } from "./helpers.js";

const definition = SURFACE_DEFINITIONS.notifications;
const NOTIFICATION_MARK_SELECTOR = `[${definition.attribute}]`;
const NOTIFICATION_CONTAINER_SELECTORS = Object.freeze([
  '[role="region"][aria-label*="notification" i]',
  '[role="dialog"][aria-label*="notification" i]',
  '[role="list"][aria-label*="notification" i]',
  '[role="alert"][aria-label*="notification" i]',
]);
const STANDALONE_ALERT_SELECTOR = '[role="alert"]';
const STANDALONE_ALERT_EXCLUDED_CONTEXT_SELECTOR = [
  "main",
  '[role="main"]',
  "nav",
  '[role="navigation"]',
  "form",
  '[role="form"]',
  "dialog",
  '[role="dialog"]',
  "[data-list-id]",
  "[data-list-item-id]",
  '[id^="user-profile-"]',
  '[id="account-panel"]',
].join(", ");

function collectNotificationContainers(roots) {
  const containers = collectMatches(roots, NOTIFICATION_CONTAINER_SELECTORS);

  for (const root of roots) {
    if (!root?.closest) continue;
    for (const selector of NOTIFICATION_CONTAINER_SELECTORS) {
      try {
        const ancestor = root.closest(selector);
        if (ancestor) containers.add(ancestor);
      } catch {
        // Static semantic selectors are isolated from unsupported DOM implementations.
      }
    }
  }

  return containers;
}

function collectStandaloneAlerts(roots) {
  const alerts = collectMatches(roots, STANDALONE_ALERT_SELECTOR);

  for (const root of roots) {
    if (!root?.closest) continue;
    try {
      const alert = root.closest(STANDALONE_ALERT_SELECTOR);
      if (alert) alerts.add(alert);
    } catch {
      // Static semantic selectors are isolated from unsupported DOM implementations.
    }
  }

  return alerts;
}

function isStandaloneAlert(element) {
  try {
    return !element.closest(STANDALONE_ALERT_EXCLUDED_CONTEXT_SELECTOR);
  } catch {
    return false;
  }
}

function collectTouchedNotificationMarks(roots) {
  const marked = collectMatches(roots, NOTIFICATION_MARK_SELECTOR);
  for (const root of roots) {
    if (!root?.closest) continue;
    try {
      const ancestor = root.closest(NOTIFICATION_MARK_SELECTOR);
      if (ancestor) marked.add(ancestor);
    } catch {
      // Static semantic selectors are isolated from unsupported DOM implementations.
    }
  }
  return marked;
}

export const notificationsHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    if (context.flags.notifications !== true) return;

    for (const element of collectTouchedNotificationMarks(roots)) context.unmark(element);

    for (const container of collectNotificationContainers(roots)) {
      if (isPluginOwned(container)) continue;

      const partialMatches = collectMatches(
        [container],
        ['[aria-live="polite"]', '[aria-live="assertive"]', '[role="status"]'],
      );
      for (const element of partialMatches) {
        if (isPluginOwned(element) || !hasMeaningfulContent(element)) continue;
        context.mark(element, MASK_MODES.CONCEAL, "partial");
      }

      const exactMatches = collectMatches([container], '[role="alert"]');
      for (const element of exactMatches) {
        if (isPluginOwned(element) || !hasMeaningfulContent(element)) continue;
        context.mark(element, MASK_MODES.CONCEAL, "exact");
      }
    }

    for (const element of collectStandaloneAlerts(roots)) {
      if (isPluginOwned(element) || !isStandaloneAlert(element) || !hasMeaningfulContent(element)) {
        continue;
      }
      context.mark(element, MASK_MODES.CONCEAL, "exact");
    }
  },
});

export default notificationsHandler;
