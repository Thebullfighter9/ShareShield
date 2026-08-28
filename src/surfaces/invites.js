import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import { collectMatches, elementDimensions, isElement, isPluginOwned } from "./helpers.js";

const definition = SURFACE_DEFINITIONS.invites;

function isDiscordInviteHref(value, documentRef) {
  if (typeof value !== "string" || !value) return false;

  try {
    const url = new URL(value, documentRef.baseURI);
    const host = url.hostname.toLowerCase();
    return (
      (host === "discord.gg" && url.pathname.length > 1) ||
      ((host === "discord.com" || host === "www.discord.com") &&
        url.pathname.startsWith("/invite/"))
    );
  } catch {
    return false;
  }
}

function semanticInviteContainer(anchor) {
  let current = anchor;
  for (let depth = 0; depth < 3 && isElement(current); depth += 1) {
    if (current.matches?.('article, [role="group"]')) return current;
    current = current.parentElement;
  }
  return anchor;
}

function isLikelyQrVisual(element) {
  const { height, width } = elementDimensions(element);
  if (width < 96 || height < 96 || width > 512 || height > 512) return false;
  return Math.abs(width - height) <= Math.max(width, height) * 0.15;
}

export const invitesHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    if (context.flags.qrCodes) {
      const partialVisuals = collectMatches(roots, [
        '[role="dialog"] canvas',
        '[role="dialog"] svg',
      ]);
      for (const element of partialVisuals) {
        if (isPluginOwned(element) || !isLikelyQrVisual(element)) continue;
        context.mark(element, MASK_MODES.VISUAL, "partial");
      }
    }

    if (context.flags.invites) {
      const inviteItems = collectMatches(roots, '[data-list-item-id^="invite-"]');
      for (const element of inviteItems) {
        if (isPluginOwned(element)) continue;
        context.mark(element, MASK_MODES.CONCEAL, "exact");
      }

      const anchors = collectMatches(roots, "a[href]");
      for (const anchor of anchors) {
        if (
          isPluginOwned(anchor) ||
          !isDiscordInviteHref(anchor.getAttribute("href"), context.document)
        ) {
          continue;
        }
        context.mark(semanticInviteContainer(anchor), MASK_MODES.CONCEAL, "exact");
      }
    }
  },
});

export default invitesHandler;
