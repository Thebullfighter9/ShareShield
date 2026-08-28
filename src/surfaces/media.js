import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import { collectMatches, isPluginOwned, isSubstantialVisual } from "./helpers.js";

const definition = SURFACE_DEFINITIONS.media;
const ATTACHMENT_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);
const EXACT_MEDIA_SELECTORS = Object.freeze([
  '[data-list-item-id^="chat-messages"] img',
  '[data-list-item-id^="chat-messages"] video',
  '[data-list-item-id^="chat-messages"] canvas',
  '[id^="message-accessories-"] img',
  '[id^="message-accessories-"] video',
  '[id^="message-accessories-"] canvas',
]);

function closestMatches(element, selector) {
  try {
    return Boolean(element.closest(selector));
  } catch {
    return false;
  }
}

function candidateUrls(element) {
  const values = new Set();
  for (const value of [
    element.currentSrc,
    element.getAttribute?.("src"),
    element.getAttribute?.("poster"),
  ]) {
    if (typeof value === "string" && value) values.add(value);
  }

  try {
    for (const source of element.querySelectorAll("source[src]")) {
      const value = source.getAttribute("src");
      if (value) values.add(value);
    }
  } catch {
    // A visual can still be classified by its own source or semantic container.
  }

  return values;
}

function anyParsedUrl(element, predicate) {
  for (const value of candidateUrls(element)) {
    try {
      if (predicate(new URL(value, element.ownerDocument?.baseURI))) return true;
    } catch {
      // Invalid or non-URL sources are not positive semantic evidence.
    }
  }
  return false;
}

function isAttachmentVisual(element) {
  if (closestMatches(element, '[data-list-item-id^="attachment-"]')) return true;

  const attachmentLink = element.closest?.("a[href]");
  if (attachmentLink) {
    try {
      const url = new URL(attachmentLink.getAttribute("href"), element.ownerDocument?.baseURI);
      if (
        ATTACHMENT_HOSTS.has(url.hostname.toLowerCase()) &&
        url.pathname.startsWith("/attachments/")
      ) {
        return true;
      }
    } catch {
      // Continue with the visual's own URL evidence.
    }
  }

  return anyParsedUrl(
    element,
    (url) =>
      ATTACHMENT_HOSTS.has(url.hostname.toLowerCase()) && url.pathname.startsWith("/attachments/"),
  );
}

function isGifVisual(element) {
  if (closestMatches(element, '[data-list-item-id^="gif-"]')) return true;

  return anyParsedUrl(element, (url) => {
    const format = url.searchParams.get("format")?.toLowerCase();
    return url.pathname.toLowerCase().endsWith(".gif") || format === "gif";
  });
}

function isStickerVisual(element) {
  if (closestMatches(element, '[data-list-item-id^="sticker-"]')) return true;
  return anyParsedUrl(element, (url) => /(^|\/)stickers\//iu.test(url.pathname));
}

function shouldMaskVisual(element, flags) {
  const tagName = element.tagName?.toLowerCase();

  if (tagName === "img" && flags.images) return true;
  if (tagName === "video" && flags.videos) return true;
  if (flags.gifs && isGifVisual(element)) return true;
  if (flags.stickers && isStickerVisual(element)) return true;
  return Boolean(flags.attachments && isAttachmentVisual(element));
}

function markVisuals(roots, selectors, confidence, context, requireDimensions) {
  for (const element of collectMatches(roots, selectors)) {
    if (
      isPluginOwned(element) ||
      !shouldMaskVisual(element, context.flags) ||
      (requireDimensions && !isSubstantialVisual(element, 48))
    ) {
      continue;
    }
    context.mark(element, MASK_MODES.VISUAL, confidence);
  }
}

export const mediaHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    markVisuals(roots, ["main img", "main video", "main canvas"], "partial", context, true);
    markVisuals(roots, EXACT_MEDIA_SELECTORS, "exact", context, false);
  },
});

export default mediaHandler;
