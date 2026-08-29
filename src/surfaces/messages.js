import { MASK_MODES, SURFACE_DEFINITIONS } from "../masking/constants.js";
import {
  collectMatches,
  hasMeaningfulContent,
  isElement,
  isPluginOwned,
  normalizedVisibleText,
} from "./helpers.js";

const definition = SURFACE_DEFINITIONS.messages;
const MESSAGE_CONTENT_SELECTOR = '[id^="message-content-"]';
const MESSAGE_REPLY_SELECTOR = '[id^="message-reply-context-"]';
const MESSAGE_ACCESSORIES_SELECTOR = '[id^="message-accessories-"]';
const PREVIEW_MESSAGE_SELECTORS = Object.freeze([MESSAGE_CONTENT_SELECTOR, MESSAGE_REPLY_SELECTOR]);
const ATTACHMENT_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);
const SEARCH_CONTROL_EXACT_SELECTORS = Object.freeze([
  '[role="searchbox"]',
  'input[type="search"]',
]);
const SEARCH_CONTROL_PARTIAL_SELECTORS = Object.freeze([
  '[role="search"]',
  'input[aria-label^="Search" i]',
  'input[placeholder^="Search" i]',
  'button[aria-label^="Search" i]',
  '[role="button"][aria-label^="Search" i]',
  '[role="combobox"][aria-label^="Search" i]',
]);
const SEARCH_CHROME_SELECTORS = Object.freeze([
  ...SEARCH_CONTROL_EXACT_SELECTORS,
  ...SEARCH_CONTROL_PARTIAL_SELECTORS,
]);
const SEARCH_CHROME_SELECTOR = SEARCH_CHROME_SELECTORS.join(",");
const SEARCH_CHROME_MARKS = new WeakSet();
const SEARCH_CHROME_CONFIDENCE = new WeakMap();

const PREVIEW_CLASSIFIERS = Object.freeze([
  Object.freeze({
    flag: "searchResults",
    exact: Object.freeze([
      '[data-list-item-id^="search-result-"]',
      '[data-list-item-id^="search-results-"]',
      '[id^="search-results-"]',
    ]),
    partial: Object.freeze(['[role="search"]', '[aria-label="Search Results" i]']),
  }),
  Object.freeze({
    flag: "inboxPreviews",
    exact: Object.freeze([
      '[data-list-item-id^="inbox-"]',
      '[id^="inbox-message-"]',
      '[id^="inbox-preview-"]',
    ]),
    partial: Object.freeze(['[aria-label="Inbox" i]']),
  }),
  Object.freeze({
    flag: "pinnedPreviews",
    exact: Object.freeze([
      '[data-list-item-id^="pinned-message-"]',
      '[data-list-item-id^="pinned-messages-"]',
      '[id^="pinned-message-"]',
      '[id^="pinned-messages-"]',
    ]),
    partial: Object.freeze(['[aria-label="Pinned Messages" i]']),
  }),
]);

function markMatches(roots, selectors, confidence, context) {
  for (const element of collectMatches(roots, selectors)) {
    if (!isPluginOwned(element)) {
      context.mark(element, MASK_MODES.CONCEAL, confidence);
    }
  }
}

function markPreviewMessages(containers, confidence, context) {
  for (const container of containers) {
    if (isPluginOwned(container)) continue;
    markMatches([container], PREVIEW_MESSAGE_SELECTORS, confidence, context);
  }
}

function isAttachmentUrl(value, baseURI) {
  if (typeof value !== "string" || !value) return false;

  try {
    const url = new URL(value, baseURI);
    return (
      ATTACHMENT_HOSTS.has(url.hostname.toLowerCase()) && url.pathname.startsWith("/attachments/")
    );
  } catch {
    return false;
  }
}

function hasVisualDescendant(element) {
  try {
    return Boolean(element.querySelector("img, video, canvas"));
  } catch {
    return false;
  }
}

function attachmentBasename(element, baseURI) {
  const href = element.getAttribute?.("href");
  if (!isAttachmentUrl(href, baseURI)) return "";

  try {
    const { pathname } = new URL(href, baseURI);
    const basename = pathname.split("/").filter(Boolean).at(-1) ?? "";
    return decodeURIComponent(basename).trim();
  } catch {
    return "";
  }
}

function isConfidentFilename(element, baseURI) {
  if (hasVisualDescendant(element)) return false;

  const visibleText = normalizedVisibleText(element);
  if (!visibleText) return false;

  if (element.matches?.('[data-list-item-id^="attachment-filename-"]')) return true;
  if (element.matches?.('[id^="attachment-filename-"]')) return true;
  if (!element.matches?.("a[download], a[href]")) return false;

  const download = element.getAttribute("download")?.trim();
  if (element.hasAttribute("download")) {
    return (
      download === "" ||
      download.localeCompare(visibleText, undefined, { sensitivity: "base" }) === 0
    );
  }

  const basename = attachmentBasename(element, baseURI);
  return basename.localeCompare(visibleText, undefined, { sensitivity: "base" }) === 0;
}

function markAccessoryContent(roots, context) {
  const accessories = collectMatches(roots, MESSAGE_ACCESSORIES_SELECTOR);
  const baseURI = context.document?.baseURI;

  if (context.flags.embeds) {
    markMatches(accessories, ["article", '[role="article"]', "iframe"], "exact", context);
  }

  if (context.flags.attachments) {
    markMatches(
      accessories,
      ['[data-list-item-id^="attachment-"]', "a[download]", "audio"],
      "exact",
      context,
    );

    for (const element of collectMatches(accessories, ["a[href]", "img[src]", "video[src]"])) {
      const source = element.getAttribute("href") ?? element.getAttribute("src");
      if (!isPluginOwned(element) && isAttachmentUrl(source, baseURI)) {
        context.mark(element, MASK_MODES.CONCEAL, "exact");
      }
    }
  }

  if (context.flags.filenames) {
    for (const element of collectMatches(accessories, [
      '[data-list-item-id^="attachment-filename-"]',
      '[id^="attachment-filename-"]',
      "a[download]",
      "a[href]",
    ])) {
      if (!isPluginOwned(element) && isConfidentFilename(element, baseURI)) {
        context.mark(element, MASK_MODES.CONCEAL, "exact");
      }
    }
  }
}

function markPreviewContent(roots, context) {
  const allPreviewFlagsEnabled = PREVIEW_CLASSIFIERS.every(
    ({ flag }) => context.flags[flag] === true,
  );

  if (allPreviewFlagsEnabled) {
    markMatches(
      roots,
      [
        `[role="dialog"] ${MESSAGE_CONTENT_SELECTOR}`,
        `[role="dialog"] ${MESSAGE_REPLY_SELECTOR}`,
        `[role="complementary"] ${MESSAGE_CONTENT_SELECTOR}`,
        `[role="complementary"] ${MESSAGE_REPLY_SELECTOR}`,
      ],
      "partial",
      context,
    );
  }

  for (const classifier of PREVIEW_CLASSIFIERS) {
    if (!context.flags[classifier.flag]) continue;
    markPreviewMessages(collectMatches(roots, classifier.partial), "partial", context);
    markPreviewMessages(collectMatches(roots, classifier.exact), "exact", context);
  }
}

function markSearchChrome(roots, context) {
  if (!context.flags.searchResults) return;

  const candidates = collectMatches(roots, SEARCH_CHROME_SELECTOR);
  for (const root of roots) {
    if (!isElement(root)) continue;
    for (let current = root; current; current = current.parentElement) {
      if (SEARCH_CHROME_MARKS.has(current)) candidates.add(current);
    }
    for (const marked of collectMatches([root], `[${definition.attribute}]`)) {
      if (SEARCH_CHROME_MARKS.has(marked)) candidates.add(marked);
    }
  }

  for (const candidate of candidates) {
    const exact = SEARCH_CONTROL_EXACT_SELECTORS.some((selector) => candidate.matches?.(selector));
    const partial = SEARCH_CONTROL_PARTIAL_SELECTORS.some((selector) =>
      candidate.matches?.(selector),
    );
    const nextConfidence = exact ? "exact" : partial ? "partial" : null;
    const wasMarked = SEARCH_CHROME_MARKS.has(candidate);
    if (isPluginOwned(candidate) || !nextConfidence) {
      if (wasMarked) context.unmark(candidate);
      SEARCH_CHROME_MARKS.delete(candidate);
      SEARCH_CHROME_CONFIDENCE.delete(candidate);
      continue;
    }

    if (wasMarked && SEARCH_CHROME_CONFIDENCE.get(candidate) !== nextConfidence) {
      context.unmark(candidate);
    }

    context.mark(candidate, MASK_MODES.CONCEAL, nextConfidence);
    SEARCH_CHROME_MARKS.add(candidate);
    SEARCH_CHROME_CONFIDENCE.set(candidate, nextConfidence);
  }
}

export const messagesHandler = Object.freeze({
  ...definition,
  process(roots, context) {
    if (context.flags.messageText) {
      const coarseContainers = collectMatches(roots, '[data-list-item-id^="chat-messages"]');
      for (const container of coarseContainers) {
        if (isPluginOwned(container)) continue;
        const hasExactContent = Boolean(container.querySelector?.(MESSAGE_CONTENT_SELECTOR));
        if (!hasExactContent && hasMeaningfulContent(container)) {
          context.mark(container, MASK_MODES.CONCEAL, "partial");
        }
      }
    }

    if (context.flags.messageText) {
      markMatches(roots, MESSAGE_CONTENT_SELECTOR, "exact", context);
    }
    if (context.flags.replies) {
      markMatches(roots, MESSAGE_REPLY_SELECTOR, "exact", context);
    }

    markAccessoryContent(roots, context);

    if (context.flags.links) {
      markMatches(roots, `${MESSAGE_CONTENT_SELECTOR} a[href]`, "exact", context);
    }

    markSearchChrome(roots, context);
    markPreviewContent(roots, context);
  },
});

export default messagesHandler;
