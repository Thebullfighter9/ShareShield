import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import {
  collectMatches,
  elementDimensions,
  isPluginOwned,
  isSubstantialVisual,
} from "./helpers.js";

const definition = SURFACE_DEFINITIONS.accountControls;

function isLikelyLocalAccountPanel(element, windowRef) {
  const image = element.querySelector?.("img");
  if (!image || !isSubstantialVisual(image, 20)) return false;
  if (element.querySelectorAll?.('button, [role="button"]').length < 2) return false;

  let rect;
  try {
    rect = element.getBoundingClientRect?.();
  } catch {
    return false;
  }
  if (!rect) return false;

  const viewportHeight = Number(windowRef?.innerHeight) || 0;
  const viewportWidth = Number(windowRef?.innerWidth) || 0;
  const { height, width } = elementDimensions(element);
  if (!viewportHeight || !viewportWidth || !height || !width) return false;

  return (
    rect.left <= Math.min(400, viewportWidth * 0.35) &&
    rect.bottom >= viewportHeight - 12 &&
    height >= 36 &&
    height <= 180 &&
    width >= 120 &&
    width <= 520
  );
}

export const accountControlsHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    const partialMatches = collectMatches(roots, ["section", '[role="region"]']);
    for (const element of partialMatches) {
      if (isPluginOwned(element) || !isLikelyLocalAccountPanel(element, context.window)) {
        continue;
      }
      context.mark(element, MASK_MODES.CONCEAL, "partial");
    }

    const exactMatches = collectMatches(roots, [
      '[id="account-panel"]',
      '[data-list-id^="account-"]',
      '[data-list-item-id^="account-"]',
    ]);
    for (const element of exactMatches) {
      if (isPluginOwned(element)) continue;
      context.mark(element, MASK_MODES.CONCEAL, "exact");
    }
  },
});

export default accountControlsHandler;
