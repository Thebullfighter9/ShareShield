import { beforeEach, describe, expect, test } from "vitest";

import { createMaskingEngine } from "../../src/masking/createMaskingEngine.js";
import { SURFACE_DEFINITIONS } from "../../src/masking/constants.js";
import accountControlsHandler from "../../src/surfaces/accountControls.js";
import directMessagesHandler from "../../src/surfaces/directMessages.js";

function setDimensions(element, width, height = width) {
  Object.defineProperties(element, {
    clientHeight: { configurable: true, value: height },
    clientWidth: { configurable: true, value: width },
    naturalHeight: { configurable: true, value: height },
    naturalWidth: { configurable: true, value: width },
  });
}

function createDirectMessageRow(href = "/channels/@me/123") {
  const row = document.createElement("div");
  row.setAttribute("data-list-item-id", "private-channels-123");

  const link = document.createElement("a");
  link.href = href;
  link.setAttribute("aria-labelledby", "dm-name-123");

  const avatar = document.createElement("img");
  avatar.alt = "";
  setDimensions(avatar, 40);

  const name = document.createElement("span");
  name.id = "dm-name-123";
  name.textContent = "Private Friend";

  const control = document.createElement("button");
  control.type = "button";
  control.textContent = "More";
  link.append(avatar, name);
  row.append(link, control);
  return { avatar, control, link, name, row };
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

beforeEach(() => {
  document.body.replaceChildren();
});

describe("remaining Custom surface independence", () => {
  test("direct-message names and avatars can be protected independently", () => {
    const { avatar, control, name, row } = createDirectMessageRow();
    document.body.append(row);
    const flags = { avatars: false, directMessages: true };
    const attribute = SURFACE_DEFINITIONS.directMessages.attribute;
    const engine = createMaskingEngine({
      document,
      window,
      handlers: [directMessagesHandler],
      aliasRegistry: { alias: () => "DM 01" },
      getProtectionFlags: () => flags,
    });

    engine.start();
    expect(name.getAttribute(attribute)).toBe("alias");
    expect(name.getAttribute("data-ss-alias")).toBe("DM 01");
    expect(avatar.hasAttribute(attribute)).toBe(false);
    expect(control.hasAttribute(attribute)).toBe(false);
    expect(row.hasAttribute(attribute)).toBe(false);

    flags.directMessages = false;
    flags.avatars = true;
    engine.refresh();
    expect(name.hasAttribute(attribute)).toBe(false);
    expect(name.hasAttribute("data-ss-alias")).toBe(false);
    expect(avatar.getAttribute(attribute)).toBe("visual");
    expect(control.hasAttribute(attribute)).toBe(false);
    expect(row.hasAttribute(attribute)).toBe(false);
    engine.stop();
  });

  test.each([
    ["Friends", "/channels/@me"],
    ["Message Requests", "/message-requests"],
    ["Nitro", "/store"],
    ["Shop", "/shop"],
    ["Quests", "/quest-home"],
    ["Friends child route", "/channels/@me/friends"],
    ["Message Requests child route", "/channels/@me/message-requests"],
  ])("%s navigation is never classified as a direct message", (_label, href) => {
    const { avatar, link, name, row } = createDirectMessageRow(href);
    document.body.append(row);
    const attribute = SURFACE_DEFINITIONS.directMessages.attribute;
    const engine = createMaskingEngine({
      document,
      window,
      handlers: [directMessagesHandler],
      aliasRegistry: { alias: () => "DM 01" },
      getProtectionFlags: () => ({ avatars: true, directMessages: true }),
    });

    engine.start();
    for (const element of [row, link, name, avatar]) {
      expect(element.hasAttribute(attribute)).toBe(false);
      expect(element.hasAttribute("data-ss-alias")).toBe(false);
    }
    engine.stop();
  });

  test("a numeric direct-message route remains valid with query and hash components", () => {
    const { name, row } = createDirectMessageRow("/channels/@me/987654321?jump=1#latest");
    document.body.append(row);
    const attribute = SURFACE_DEFINITIONS.directMessages.attribute;
    const engine = createMaskingEngine({
      document,
      window,
      handlers: [directMessagesHandler],
      aliasRegistry: { alias: () => "DM 01" },
      getProtectionFlags: () => ({ directMessages: true }),
    });

    engine.start();
    expect(name.getAttribute(attribute)).toBe("alias");
    engine.stop();
  });

  test("a reused direct-message row is unmasked when its link becomes navigation", async () => {
    const frames = createFrameHarness();
    const { avatar, link, name, row } = createDirectMessageRow();
    document.body.append(row);
    const attribute = SURFACE_DEFINITIONS.directMessages.attribute;
    const engine = createMaskingEngine({
      document,
      window,
      handlers: [directMessagesHandler],
      aliasRegistry: { alias: () => "DM 01" },
      requestAnimationFrame: (callback) => frames.request(callback),
      cancelAnimationFrame: (id) => frames.cancel(id),
      getProtectionFlags: () => ({ avatars: true, directMessages: true }),
    });

    engine.start();
    expect(name.getAttribute(attribute)).toBe("alias");
    expect(avatar.getAttribute(attribute)).toBe("visual");

    link.href = "/shop";
    await deliverMutationRecords();
    frames.flush();

    for (const element of [row, link, name, avatar]) {
      expect(element.hasAttribute(attribute)).toBe(false);
      expect(element.hasAttribute("data-ss-alias")).toBe(false);
    }
    engine.stop();
  });

  test("a reused direct-message row is unmasked when its row identifier also changes", async () => {
    const frames = createFrameHarness();
    const { avatar, link, name, row } = createDirectMessageRow();
    document.body.append(row);
    const attribute = SURFACE_DEFINITIONS.directMessages.attribute;
    const engine = createMaskingEngine({
      document,
      window,
      handlers: [directMessagesHandler],
      aliasRegistry: { alias: () => "DM 01" },
      requestAnimationFrame: (callback) => frames.request(callback),
      cancelAnimationFrame: (id) => frames.cancel(id),
      getProtectionFlags: () => ({ avatars: true, directMessages: true }),
    });

    engine.start();
    expect(name.getAttribute(attribute)).toBe("alias");
    expect(avatar.getAttribute(attribute)).toBe("visual");

    link.href = "/channels/@me";
    row.setAttribute("data-list-item-id", "navigation-friends");
    await deliverMutationRecords();
    frames.flush();

    for (const element of [row, link, name, avatar]) {
      expect(element.hasAttribute(attribute)).toBe(false);
      expect(element.hasAttribute("data-ss-alias")).toBe(false);
    }
    engine.stop();
  });

  test("account-panel protection ignores unrelated account-prefixed ids", () => {
    const intendedPanel = document.createElement("section");
    intendedPanel.id = "account-panel";
    const unrelated = document.createElement("section");
    unrelated.id = "account-settings-security";
    document.body.append(intendedPanel, unrelated);

    const attribute = SURFACE_DEFINITIONS.accountControls.attribute;
    const engine = createMaskingEngine({
      document,
      window,
      handlers: [accountControlsHandler],
      getProtectionFlags: () => ({ accountPanel: true }),
    });

    engine.start();
    expect(intendedPanel.getAttribute(attribute)).toBe("conceal");
    expect(unrelated.hasAttribute(attribute)).toBe(false);
    engine.stop();
  });
});
