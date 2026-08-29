import { createMaskingEngine } from "../../src/masking/createMaskingEngine.js";
import { SURFACE_DEFINITIONS } from "../../src/masking/constants.js";
import { notificationsHandler } from "../../src/surfaces/notifications.js";

const MESSAGE_ATTRIBUTE = SURFACE_DEFINITIONS.messages.attribute;
const MEDIA_ATTRIBUTE = SURFACE_DEFINITIONS.media.attribute;
const NOTIFICATION_ATTRIBUTE = SURFACE_DEFINITIONS.notifications.attribute;
const INVITE_ATTRIBUTE = SURFACE_DEFINITIONS.invites.attribute;

function setDimensions(element, width, height = width) {
  Object.defineProperties(element, {
    clientHeight: { configurable: true, value: height },
    clientWidth: { configurable: true, value: width },
    naturalHeight: { configurable: true, value: height },
    naturalWidth: { configurable: true, value: width },
  });
}

function startEngine(flags, options = {}) {
  const engine = createMaskingEngine({
    document,
    window,
    getProtectionFlags: () => flags,
    ...options,
  });
  engine.start();
  return engine;
}

function createFrameHarness() {
  let nextId = 1;
  const callbacks = new Map();

  return {
    cancel(id) {
      callbacks.delete(id);
    },
    flush() {
      const pending = [...callbacks.values()];
      callbacks.clear();
      for (const callback of pending) callback(0);
    },
    get size() {
      return callbacks.size;
    },
    request(callback) {
      const id = nextId;
      nextId += 1;
      callbacks.set(id, callback);
      return id;
    },
  };
}

async function deliverMutationRecords() {
  await Promise.resolve();
  await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
}

function createAccessoriesFixture() {
  const accessories = document.createElement("section");
  accessories.id = "message-accessories-1";

  const embed = document.createElement("article");
  embed.textContent = "Rich embed text";

  const filename = document.createElement("a");
  filename.href = "https://cdn.discordapp.com/attachments/1/2/report.pdf";
  filename.download = "report.pdf";
  filename.textContent = "report.pdf";

  const neighbor = document.createElement("p");
  neighbor.textContent = "Visible neighboring message content";

  const ordinaryImage = document.createElement("img");
  ordinaryImage.src = "https://cdn.discordapp.com/avatars/1/avatar.png";
  setDimensions(ordinaryImage, 128);

  accessories.append(embed, filename, neighbor, ordinaryImage);
  document.body.append(accessories);
  return { accessories, embed, filename, neighbor, ordinaryImage };
}

function createPreviewContainer(attribute, value, contentId) {
  const container = document.createElement("section");
  container.setAttribute(attribute, value);
  const content = document.createElement("div");
  content.id = contentId;
  content.textContent = `${value} preview`;
  container.append(content);
  document.body.append(container);
  return content;
}

beforeEach(() => {
  document.body.replaceChildren();
});

test("filename-only protection does not conceal its accessory container or siblings", () => {
  const { accessories, embed, filename, neighbor, ordinaryImage } = createAccessoriesFixture();
  const engine = startEngine({ filenames: true });

  expect(filename.getAttribute(MESSAGE_ATTRIBUTE)).toBe("conceal");
  expect(accessories.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(embed.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(neighbor.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(ordinaryImage.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(ordinaryImage.hasAttribute(MEDIA_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("embed-only protection marks the semantic embed without concealing neighboring content", () => {
  const { accessories, embed, filename, neighbor, ordinaryImage } = createAccessoriesFixture();
  const engine = startEngine({ embeds: true });

  expect(embed.getAttribute(MESSAGE_ATTRIBUTE)).toBe("conceal");
  expect(accessories.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(filename.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(neighbor.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(ordinaryImage.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("attachment-only protection requires attachment evidence and leaves ordinary media alone", () => {
  const accessories = document.createElement("section");
  accessories.id = "message-accessories-2";

  const attachment = document.createElement("a");
  attachment.href = "https://cdn.discordapp.com/attachments/1/2/private.png";
  const attachmentImage = document.createElement("img");
  attachmentImage.src = attachment.href;
  setDimensions(attachmentImage, 180, 120);
  attachment.append(attachmentImage);

  const ordinaryImage = document.createElement("img");
  ordinaryImage.src = "https://cdn.discordapp.com/avatars/1/avatar.png";
  setDimensions(ordinaryImage, 128);

  const neighbor = document.createElement("p");
  neighbor.textContent = "Visible message caption";
  accessories.append(attachment, ordinaryImage, neighbor);
  document.body.append(accessories);

  const engine = startEngine({ attachments: true });

  expect(attachment.getAttribute(MESSAGE_ATTRIBUTE)).toBe("conceal");
  expect(attachmentImage.getAttribute(MEDIA_ATTRIBUTE)).toBe("visual");
  expect(accessories.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(ordinaryImage.hasAttribute(MEDIA_ATTRIBUTE)).toBe(false);
  expect(ordinaryImage.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(neighbor.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test.each([
  ["messageText", "message-content-1", "message-reply-context-1"],
  ["replies", "message-reply-context-1", "message-content-1"],
])("%s protection masks only its exact message target", (flag, targetId, neighborId) => {
  const message = document.createElement("li");
  message.setAttribute("data-list-item-id", "chat-messages-1");
  const content = document.createElement("div");
  content.id = "message-content-1";
  content.textContent = "Private message";
  const reply = document.createElement("div");
  reply.id = "message-reply-context-1";
  reply.textContent = "Private reply";
  message.append(content, reply);
  document.body.append(message);

  const engine = startEngine({ [flag]: true });
  const target = document.getElementById(targetId);
  const neighbor = document.getElementById(neighborId);

  expect(target.getAttribute(MESSAGE_ATTRIBUTE)).toBe("conceal");
  expect(neighbor.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(message.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("link-only protection leaves its message body and neighboring text visible", () => {
  const content = document.createElement("div");
  content.id = "message-content-1";
  const link = document.createElement("a");
  link.href = "https://example.com/private-path";
  link.textContent = "Private link";
  const neighbor = document.createElement("span");
  neighbor.textContent = "Visible neighboring text";
  content.append(link, neighbor);
  document.body.append(content);

  const engine = startEngine({ links: true });

  expect(link.getAttribute(MESSAGE_ATTRIBUTE)).toBe("conceal");
  expect(content.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(neighbor.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test.each([
  ["images", "IMG"],
  ["videos", "VIDEO"],
])("%s protection masks only the requested media type", (flag, expectedTag) => {
  const message = document.createElement("li");
  message.setAttribute("data-list-item-id", "chat-messages-1");
  const image = document.createElement("img");
  const video = document.createElement("video");
  message.append(image, video);
  document.body.append(message);

  const engine = startEngine({ [flag]: true });
  const expected = expectedTag === "IMG" ? image : video;
  const neighbor = expectedTag === "IMG" ? video : image;

  expect(expected.getAttribute(MEDIA_ATTRIBUTE)).toBe("visual");
  expect(neighbor.hasAttribute(MEDIA_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("invite-only protection requires a Discord invite URL", () => {
  const invite = document.createElement("a");
  invite.href = "https://discord.gg/example";
  invite.textContent = "Join private server";
  const ordinary = document.createElement("a");
  ordinary.href = "https://example.com/";
  ordinary.textContent = "Ordinary link";
  document.body.append(invite, ordinary);

  const engine = startEngine({ invites: true });

  expect(invite.getAttribute(INVITE_ATTRIBUTE)).toBe("conceal");
  expect(ordinary.hasAttribute(INVITE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("QR-only protection requires a square visual inside a dialog", () => {
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  const qr = document.createElement("canvas");
  setDimensions(qr, 192);
  qr.width = 192;
  qr.height = 192;
  dialog.append(qr);
  const outside = document.createElement("canvas");
  setDimensions(outside, 192);
  outside.width = 192;
  outside.height = 192;
  document.body.append(dialog, outside);

  const engine = startEngine({ qrCodes: true });

  expect(qr.getAttribute(INVITE_ATTRIBUTE)).toBe("visual");
  expect(outside.hasAttribute(INVITE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test.each([
  ["searchResults", "data-list-item-id", "search-results-1"],
  ["inboxPreviews", "data-list-item-id", "inbox-1"],
  ["pinnedPreviews", "data-list-item-id", "pinned-messages-1"],
])("%s masks only its confidently classified preview container", (flag, attribute, value) => {
  const search = createPreviewContainer(
    "data-list-item-id",
    "search-results-1",
    "message-content-search",
  );
  const inbox = createPreviewContainer("data-list-item-id", "inbox-1", "message-content-inbox");
  const pinned = createPreviewContainer(
    "data-list-item-id",
    "pinned-messages-1",
    "message-content-pinned",
  );
  const classified = document.querySelector(`[${attribute}="${value}"]`);
  expect(classified).not.toBeNull();

  const genericDialog = document.createElement("div");
  genericDialog.setAttribute("role", "dialog");
  const genericPreview = document.createElement("div");
  genericPreview.id = "message-content-generic";
  genericPreview.textContent = "Unclassified preview";
  genericDialog.append(genericPreview);
  document.body.append(genericDialog);

  const engine = startEngine({ [flag]: true });
  const expected = { inboxPreviews: inbox, pinnedPreviews: pinned, searchResults: search }[flag];

  expect(expected.getAttribute(MESSAGE_ATTRIBUTE)).toBe("conceal");
  for (const preview of [search, inbox, pinned]) {
    if (preview !== expected) expect(preview.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  }
  expect(genericPreview.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("all preview flags allow an honest partial fallback for a generic preview surface", () => {
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  const content = document.createElement("div");
  content.id = "message-content-generic";
  content.textContent = "Generic preview text";
  dialog.append(content);
  document.body.append(dialog);

  const engine = startEngine({
    inboxPreviews: true,
    pinnedPreviews: true,
    searchResults: true,
  });

  expect(content.getAttribute(MESSAGE_ATTRIBUTE)).toBe("conceal");
  const coverage = engine.getCoverageReport().find(({ id }) => id === "messages");
  expect(coverage.status).toBe("Partially protected");
  expect(coverage.partialMatches).toBe(1);
  engine.stop();
});

test("search protection masks the search control without changing its source value", () => {
  const search = document.createElement("form");
  search.setAttribute("role", "search");
  const input = document.createElement("input");
  input.type = "search";
  input.setAttribute("role", "searchbox");
  input.setAttribute("aria-label", "Search");
  input.placeholder = "Search Cyberleak";
  input.value = "cyberleak";
  search.append(input);
  document.body.append(search);

  const engine = startEngine({ searchResults: true });

  expect(search.getAttribute(MESSAGE_ATTRIBUTE)).toBe("conceal");
  expect(input.getAttribute(MESSAGE_ATTRIBUTE)).toBe("conceal");
  expect(input.value).toBe("cyberleak");
  expect(input.placeholder).toBe("Search Cyberleak");
  expect(input.getAttribute("aria-label")).toBe("Search");
  engine.stop();
  expect(search.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  expect(input.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
});

test("search protection covers a collapsed server-scoped search prompt", () => {
  const prompt = document.createElement("button");
  prompt.type = "button";
  prompt.setAttribute("aria-label", "Search Cyberleak");
  prompt.textContent = "Search Cyberleak";
  const ordinary = document.createElement("button");
  ordinary.type = "button";
  ordinary.setAttribute("aria-label", "Help");
  ordinary.textContent = "Help";
  document.body.append(prompt, ordinary);

  const engine = startEngine({ searchResults: true });

  expect(prompt.getAttribute(MESSAGE_ATTRIBUTE)).toBe("conceal");
  expect(ordinary.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("an ordinary text input is not treated as Discord search chrome", () => {
  const input = document.createElement("input");
  input.type = "text";
  input.setAttribute("aria-label", "Display name");
  input.value = "Private name";
  document.body.append(input);

  const engine = startEngine({ searchResults: true });

  expect(input.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("a reused search input is unmasked after its search semantics are removed", async () => {
  const frames = createFrameHarness();
  const input = document.createElement("input");
  input.type = "search";
  input.value = "private query";
  document.body.append(input);
  const engine = startEngine(
    { searchResults: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(input.getAttribute(MESSAGE_ATTRIBUTE)).toBe("conceal");

  input.type = "text";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(input.hasAttribute(MESSAGE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test.each([
  ["gifs", "gif"],
  ["stickers", "sticker"],
])("%s protection does not mask an ordinary image", (flag, expectedKind) => {
  const message = document.createElement("li");
  message.setAttribute("data-list-item-id", "chat-messages-1");

  const ordinary = document.createElement("img");
  ordinary.src = "https://cdn.discordapp.com/avatars/1/avatar.png";
  const gif = document.createElement("img");
  gif.src = "https://cdn.discordapp.com/attachments/1/2/animation.gif";
  const sticker = document.createElement("img");
  sticker.src = "https://cdn.discordapp.com/stickers/123.png";
  message.append(ordinary, gif, sticker);
  document.body.append(message);

  const engine = startEngine({ [flag]: true });
  const expected = expectedKind === "gif" ? gif : sticker;
  const otherSpecial = expectedKind === "gif" ? sticker : gif;

  expect(expected.getAttribute(MEDIA_ATTRIBUTE)).toBe("visual");
  expect(ordinary.hasAttribute(MEDIA_ATTRIBUTE)).toBe(false);
  expect(otherSpecial.hasAttribute(MEDIA_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("notifications stay inactive when only another enabling flag is true", () => {
  const notificationRegion = document.createElement("section");
  notificationRegion.setAttribute("role", "region");
  notificationRegion.setAttribute("aria-label", "Notifications");
  const alert = document.createElement("div");
  alert.setAttribute("role", "alert");
  alert.textContent = "Private notification";
  notificationRegion.append(alert);
  document.body.append(notificationRegion);

  const flags = { inboxPreviews: true, notifications: false };
  const handlerWithSharedEnablement = {
    ...notificationsHandler,
    flags: ["notifications", "inboxPreviews"],
  };
  const engine = startEngine(flags, { handlers: [handlerWithSharedEnablement] });

  expect(alert.hasAttribute(NOTIFICATION_ATTRIBUTE)).toBe(false);
  expect(engine.getCoverageReport()[0].status).toBe("Not present");

  flags.notifications = true;
  engine.refresh();
  expect(alert.getAttribute(NOTIFICATION_ATTRIBUTE)).toBe("conceal");

  flags.notifications = false;
  engine.refresh();
  expect(alert.hasAttribute(NOTIFICATION_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("notification protection ignores member activity, generic live regions, and form errors", () => {
  const member = document.createElement("div");
  member.setAttribute("data-list-item-id", "members-1");
  const activity = document.createElement("span");
  activity.setAttribute("role", "status");
  activity.textContent = "Playing a private game";
  member.append(activity);

  const genericLiveRegion = document.createElement("div");
  genericLiveRegion.setAttribute("aria-live", "polite");
  genericLiveRegion.textContent = "Connection status";
  const form = document.createElement("form");
  const label = document.createElement("label");
  label.htmlFor = "email";
  label.textContent = "Email";
  const input = document.createElement("input");
  input.id = "email";
  input.setAttribute("aria-describedby", "email-error");
  const validationAlert = document.createElement("div");
  validationAlert.id = "email-error";
  validationAlert.setAttribute("role", "alert");
  validationAlert.textContent = "Enter a valid email address";
  form.append(label, input, validationAlert);
  document.body.append(member, genericLiveRegion, form);

  const engine = startEngine({ notifications: true });

  expect(activity.hasAttribute(NOTIFICATION_ATTRIBUTE)).toBe(false);
  expect(genericLiveRegion.hasAttribute(NOTIFICATION_ATTRIBUTE)).toBe(false);
  expect(validationAlert.hasAttribute(NOTIFICATION_ATTRIBUTE)).toBe(false);
  const coverage = engine.getCoverageReport().find(({ id }) => id === "notifications");
  expect(coverage.status).toBe("Not present");
  engine.stop();
});

test.each([
  ["main", "main", null, null],
  ["navigation", "nav", null, null],
  ["dialog", "section", "role", "dialog"],
  ["data list", "section", "data-list-id", "members"],
  ["profile", "section", "id", "user-profile-1"],
  ["account panel", "section", "id", "account-panel"],
])(
  "a role alert inside a %s context is not treated as a notification",
  (_label, tag, name, value) => {
    const container = document.createElement(tag);
    if (name) container.setAttribute(name, value);
    const alert = document.createElement("div");
    alert.setAttribute("role", "alert");
    alert.textContent = "Context-specific alert";
    container.append(alert);
    document.body.append(container);

    const engine = startEngine({ notifications: true });

    expect(alert.hasAttribute(NOTIFICATION_ATTRIBUTE)).toBe(false);
    engine.stop();
  },
);

test("a localized top-level notification stack conceals its meaningful alert", () => {
  const notificationStack = document.createElement("section");
  notificationStack.setAttribute("role", "region");
  notificationStack.setAttribute("aria-label", "Benachrichtigungen");
  const alert = document.createElement("div");
  alert.setAttribute("role", "alert");
  alert.textContent = "Alice hat eine Nachricht gesendet";
  notificationStack.append(alert);
  document.body.append(notificationStack);

  const engine = startEngine({ notifications: true });

  expect(alert.getAttribute(NOTIFICATION_ATTRIBUTE)).toBe("conceal");
  const coverage = engine.getCoverageReport().find(({ id }) => id === "notifications");
  expect(coverage.status).toBe("Protected");
  engine.stop();
});

test("a meaningful standalone top-level alert is treated as an in-client notification", () => {
  const alert = document.createElement("div");
  alert.setAttribute("role", "alert");
  alert.textContent = "Alice sent a private message";
  document.body.append(alert);

  const engine = startEngine({ notifications: true });

  expect(alert.getAttribute(NOTIFICATION_ATTRIBUTE)).toBe("conceal");
  engine.stop();
});

test("a standalone alert declassified in place removes stale notification evidence", async () => {
  const frames = createFrameHarness();
  const alert = document.createElement("div");
  alert.setAttribute("role", "alert");
  alert.textContent = "Alice sent a private message";
  document.body.append(alert);

  const engine = startEngine(
    { notifications: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(alert.getAttribute(NOTIFICATION_ATTRIBUTE)).toBe("conceal");

  alert.setAttribute("role", "status");
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(alert.hasAttribute(NOTIFICATION_ATTRIBUTE)).toBe(false);
  const coverage = engine.getCoverageReport().find(({ id }) => id === "notifications");
  expect(coverage.status).toBe("Not present");
  engine.stop();
});
