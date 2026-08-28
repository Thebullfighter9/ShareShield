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

function createDirectMessageRow() {
  const row = document.createElement("div");
  row.setAttribute("data-list-item-id", "private-channels-123");
  row.setAttribute("aria-labelledby", "dm-name-123");

  const avatar = document.createElement("img");
  avatar.alt = "";
  setDimensions(avatar, 40);

  const name = document.createElement("span");
  name.id = "dm-name-123";
  name.textContent = "Private Friend";

  const control = document.createElement("button");
  control.type = "button";
  control.textContent = "More";
  row.append(avatar, name, control);
  return { avatar, control, name, row };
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
