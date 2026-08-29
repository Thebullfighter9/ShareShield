import { createMaskingEngine } from "../../src/masking/createMaskingEngine.js";
import { SURFACE_DEFINITIONS } from "../../src/masking/constants.js";
import { resolveProtection } from "../../src/core/settings.js";

function setDimensions(element, width, height = width) {
  Object.defineProperties(element, {
    clientHeight: { configurable: true, value: height },
    clientWidth: { configurable: true, value: width },
    naturalHeight: { configurable: true, value: height },
    naturalWidth: { configurable: true, value: width },
  });
  element.getBoundingClientRect = () => ({
    bottom: height,
    height,
    left: 0,
    right: width,
    top: 0,
    width,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
}

function enabledFlags() {
  return {
    accountPanel: true,
    activities: true,
    attachments: true,
    avatars: true,
    categories: true,
    channels: true,
    connectedAccounts: true,
    directMessages: true,
    embeds: true,
    filenames: true,
    gifs: true,
    images: true,
    inboxPreviews: true,
    invites: true,
    links: true,
    messageText: true,
    notifications: true,
    pinnedPreviews: true,
    profiles: true,
    qrCodes: true,
    replies: true,
    roles: true,
    searchResults: true,
    serverIcons: true,
    servers: true,
    stickers: true,
    videos: true,
    identities: true,
  };
}

function coverageMap(engine) {
  return new Map(engine.getCoverageReport().map((entry) => [entry.id, entry]));
}

beforeEach(() => {
  document.body.replaceChildren();
});

test("all ten handlers mark semantic surfaces without changing source text", () => {
  const channelView = document.createElement("main");
  channelView.setAttribute("role", "main");
  const header = document.createElement("header");
  const heading = document.createElement("h1");
  heading.textContent = "general";
  header.append(heading);

  const message = document.createElement("li");
  message.setAttribute("data-list-item-id", "chat-messages-1");
  const username = document.createElement("span");
  username.id = "message-username-1";
  username.textContent = "Alice";
  const avatar = document.createElement("img");
  setDimensions(avatar, 40);
  const content = document.createElement("div");
  content.id = "message-content-1";
  content.textContent = "Secret message";
  const accessories = document.createElement("div");
  accessories.id = "message-accessories-1";
  const media = document.createElement("img");
  setDimensions(media, 240, 160);
  accessories.append(media);
  message.append(username, avatar, content, accessories);
  channelView.append(header, message);

  const server = document.createElement("div");
  server.setAttribute("data-list-item-id", "guildsnav___123");
  server.textContent = "Private Server";
  const serverIcon = document.createElement("img");
  setDimensions(serverIcon, 48);
  server.append(serverIcon);

  const channel = document.createElement("div");
  channel.setAttribute("data-list-item-id", "channels___123");
  channel.textContent = "general";

  const directMessage = document.createElement("a");
  directMessage.setAttribute("data-list-item-id", "private-channels-123");
  directMessage.href = "/channels/@me/123";
  directMessage.textContent = "Bob";

  const profile = document.createElement("section");
  profile.id = "user-profile-123";
  profile.textContent = "Alice profile";

  const account = document.createElement("section");
  account.id = "account-panel";
  account.textContent = "Alice account";

  const notificationRegion = document.createElement("section");
  notificationRegion.setAttribute("role", "region");
  notificationRegion.setAttribute("aria-label", "Notifications");
  const notification = document.createElement("div");
  notification.setAttribute("role", "alert");
  notification.textContent = "Alice sent a message";
  notificationRegion.append(notification);

  const invite = document.createElement("a");
  invite.href = "https://discord.gg/example";
  invite.textContent = "Join server";

  document.body.append(
    channelView,
    server,
    channel,
    directMessage,
    profile,
    account,
    notificationRegion,
    invite,
  );

  const originalText = document.body.textContent;
  const engine = createMaskingEngine({
    document,
    window,
    aliasRegistry: { alias: (category) => `${category}-alias` },
    getProtectionFlags: enabledFlags,
  });
  engine.start();

  expect(username.getAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe("alias");
  expect(avatar.getAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe("visual");
  expect(server.getAttribute(SURFACE_DEFINITIONS.servers.attribute)).toBe("alias");
  expect(channel.getAttribute(SURFACE_DEFINITIONS.channels.attribute)).toBe("alias");
  expect(heading.getAttribute(SURFACE_DEFINITIONS.channels.attribute)).toBe("alias");
  expect(directMessage.getAttribute(SURFACE_DEFINITIONS.directMessages.attribute)).toBe("alias");
  expect(content.getAttribute(SURFACE_DEFINITIONS.messages.attribute)).toBe("conceal");
  expect(media.getAttribute(SURFACE_DEFINITIONS.media.attribute)).toBe("visual");
  expect(profile.getAttribute(SURFACE_DEFINITIONS.profiles.attribute)).toBe("conceal");
  expect(account.getAttribute(SURFACE_DEFINITIONS.accountControls.attribute)).toBe("conceal");
  expect(notification.getAttribute(SURFACE_DEFINITIONS.notifications.attribute)).toBe("conceal");
  expect(invite.getAttribute(SURFACE_DEFINITIONS.invites.attribute)).toBe("conceal");
  expect(document.body.textContent).toBe(originalText);

  const coverage = coverageMap(engine);
  expect(coverage.size).toBe(10);
  for (const id of [
    "identities",
    "servers",
    "channels",
    "directMessages",
    "messages",
    "media",
    "profiles",
    "invites",
  ]) {
    expect(coverage.get(id).status).toBe("Partially protected");
  }
  expect(coverage.get("accountControls").status).toBe("Protected");
  expect(coverage.get("notifications").status).toBe("Protected");

  engine.stop();
  for (const definition of Object.values(SURFACE_DEFINITIONS)) {
    expect(document.querySelector(`[${definition.attribute}]`)).toBeNull();
  }
  expect(document.querySelector("[data-ss-alias]")).toBeNull();
});

test("preview-only flags produce honest partial message coverage", () => {
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-label", "Search Results");
  const preview = document.createElement("div");
  preview.id = "message-content-preview";
  preview.textContent = "Preview text";
  dialog.append(preview);
  document.body.append(dialog);

  const engine = createMaskingEngine({
    document,
    window,
    aliasRegistry: { alias: () => "User 01" },
    getProtectionFlags: () => ({ searchResults: true }),
  });
  engine.start();

  expect(preview.getAttribute(SURFACE_DEFINITIONS.messages.attribute)).toBe("conceal");
  expect(coverageMap(engine).get("messages").status).toBe("Partially protected");
  engine.stop();
});

test("the Full preset covers the reported tooltip, Live Now, role, and search surfaces", () => {
  const server = document.createElement("div");
  server.setAttribute("data-list-item-id", "guildsnav___full");
  server.setAttribute("aria-describedby", "full-guild-tooltip");
  server.textContent = "Cyberleak";
  const serverIcon = document.createElement("img");
  setDimensions(serverIcon, 48);
  server.append(serverIcon);
  const tooltip = document.createElement("div");
  tooltip.id = "full-guild-tooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.textContent = "Cyberleak";

  const liveRegion = document.createElement("section");
  liveRegion.setAttribute("role", "region");
  liveRegion.setAttribute("aria-label", "Live Now");
  const liveCard = document.createElement("article");
  liveCard.setAttribute("aria-labelledby", "full-live-name");
  liveCard.setAttribute("aria-describedby", "full-live-status");
  const liveAvatar = document.createElement("img");
  setDimensions(liveAvatar, 40);
  const liveName = document.createElement("h3");
  liveName.id = "full-live-name";
  liveName.textContent = "Private Streamer";
  const liveStatus = document.createElement("span");
  liveStatus.id = "full-live-status";
  liveStatus.setAttribute("role", "status");
  liveStatus.textContent = "Streaming";
  liveCard.append(liveAvatar, liveName, liveStatus);
  liveRegion.append(liveCard);

  const members = document.createElement("div");
  members.setAttribute("data-list-id", "members-full");
  const roleHeading = document.createElement("div");
  roleHeading.setAttribute("role", "button");
  roleHeading.setAttribute("aria-expanded", "true");
  roleHeading.textContent = "Secret Role — 1";
  const member = document.createElement("div");
  member.setAttribute("data-list-item-id", "members-full___user");
  members.append(roleHeading, member);

  const search = document.createElement("button");
  search.type = "button";
  search.setAttribute("aria-label", "Search Cyberleak");
  search.textContent = "Search Cyberleak";
  document.body.append(server, tooltip, liveRegion, members, search);

  const engine = createMaskingEngine({
    document,
    window,
    aliasRegistry: { alias: (category) => `${category}-alias` },
    getProtectionFlags: () => resolveProtection({ preset: "full" }),
  });
  engine.start();

  expect(tooltip.getAttribute(SURFACE_DEFINITIONS.servers.attribute)).toBe("alias");
  expect(liveRegion.getAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe("conceal");
  expect(roleHeading.getAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe("conceal");
  expect(search.getAttribute(SURFACE_DEFINITIONS.messages.attribute)).toBe("conceal");
  engine.stop();
});

test("synchronous refresh removes marks for sub-flags that were disabled", () => {
  const message = document.createElement("li");
  message.setAttribute("data-list-item-id", "chat-messages-1");
  const username = document.createElement("span");
  username.id = "message-username-1";
  username.textContent = "Alice";
  const avatar = document.createElement("img");
  setDimensions(avatar, 40);
  message.append(username, avatar);
  document.body.append(message);

  const flags = { avatars: true, identities: true };
  const engine = createMaskingEngine({
    document,
    window,
    aliasRegistry: { alias: () => "User 01" },
    getProtectionFlags: () => flags,
  });
  engine.start();
  expect(username.getAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe("alias");
  expect(avatar.getAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe("visual");

  flags.identities = false;
  engine.refresh();
  expect(username.hasAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe(false);
  expect(avatar.getAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe("visual");

  flags.identities = true;
  flags.avatars = false;
  engine.refresh();
  expect(username.getAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe("alias");
  expect(avatar.hasAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe(false);
  engine.stop();
});

test("plugin-owned UI is excluded from matching and mutation work", () => {
  const owned = document.createElement("div");
  owned.setAttribute("data-ss-owned", "settings");
  const alert = document.createElement("div");
  alert.setAttribute("role", "alert");
  alert.textContent = "ShareShield status";
  owned.append(alert);
  document.body.append(owned);

  const engine = createMaskingEngine({
    document,
    window,
    getProtectionFlags: () => ({ notifications: true }),
  });
  engine.start();

  expect(alert.hasAttribute(SURFACE_DEFINITIONS.notifications.attribute)).toBe(false);
  expect(coverageMap(engine).get("notifications").status).toBe("Not present");
  engine.stop();
});
