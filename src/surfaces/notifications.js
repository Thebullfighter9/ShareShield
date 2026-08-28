import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import { collectMatches, hasMeaningfulContent, isPluginOwned } from "./helpers.js";

const definition = SURFACE_DEFINITIONS.notifications;

export const notificationsHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    if (context.flags.notifications !== true) return;

    const partialMatches = collectMatches(roots, [
      '[aria-live="polite"]',
      '[aria-live="assertive"]',
      '[role="status"]',
    ]);
    for (const element of partialMatches) {
      if (isPluginOwned(element) || !hasMeaningfulContent(element)) continue;
      context.mark(element, MASK_MODES.CONCEAL, "partial");
    }

    const exactMatches = collectMatches(roots, '[role="alert"]');
    for (const element of exactMatches) {
      if (isPluginOwned(element) || !hasMeaningfulContent(element)) continue;
      context.mark(element, MASK_MODES.CONCEAL, "exact");
    }
  },
});

export default notificationsHandler;
