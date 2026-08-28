import { createMaskingEngine } from "../../src/masking/createMaskingEngine.js";
import { SURFACE_DEFINITIONS } from "../../src/masking/constants.js";
import { notificationsHandler } from "../../src/surfaces/notifications.js";

const MESSAGE_ATTRIBUTE = SURFACE_DEFINITIONS.messages.attribute;
const MEDIA_ATTRIBUTE = SURFACE_DEFINITIONS.media.attribute;
const NOTIFICATION_ATTRIBUTE = SURFACE_DEFINITIONS.notifications.attribute;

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
  const alert = document.createElement("div");
  alert.setAttribute("role", "alert");
  alert.textContent = "Private notification";
  document.body.append(alert);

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
