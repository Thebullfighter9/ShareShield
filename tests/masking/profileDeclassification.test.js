import { createMaskingEngine } from "../../src/masking/createMaskingEngine.js";
import { SURFACE_DEFINITIONS } from "../../src/masking/constants.js";
import {
  closestProfileRoleContext,
  profileRoleConfidence,
} from "../../src/surfaces/profileRoles.js";

const PROFILE_ATTRIBUTE = SURFACE_DEFINITIONS.profiles.attribute;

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

function startEngine(flags, frames) {
  const engine = createMaskingEngine({
    document,
    window,
    getProtectionFlags: () => flags,
    ...(frames
      ? {
          cancelAnimationFrame: (id) => frames.cancel(id),
          requestAnimationFrame: (callback) => frames.request(callback),
        }
      : {}),
  });
  engine.start();
  return engine;
}

function createAriaLabelledRoleProfile() {
  const profile = document.createElement("section");
  profile.id = "user-profile-test";
  const roleList = document.createElement("div");
  roleList.setAttribute("role", "list");
  roleList.setAttribute("aria-labelledby", "profile-roles-title");
  const heading = document.createElement("h3");
  heading.id = "profile-roles-title";
  heading.textContent = "Roles";
  const role = document.createElement("span");
  role.textContent = "Secret Moderator";
  roleList.append(role);
  profile.append(heading, roleList);
  document.body.append(profile);
  return { heading, profile, role, roleList };
}

function createHeuristicProfile(container) {
  container.setAttribute("aria-label", "User profile");
  const avatar = document.createElement("canvas");
  setDimensions(avatar, 80);
  avatar.width = 80;
  avatar.height = 80;
  const action = document.createElement("button");
  action.type = "button";
  action.textContent = "Message";
  container.append(avatar, action);
  document.body.append(container);
  return container;
}

beforeEach(() => {
  document.body.replaceChildren();
});

test("aria-labelledby profile role sections share one reusable classifier", () => {
  const fixture = createAriaLabelledRoleProfile();

  expect(profileRoleConfidence(fixture.roleList)).toBe("partial");
  expect(closestProfileRoleContext(fixture.role, fixture.profile)).toBe(fixture.roleList);

  const engine = startEngine({ roles: true });
  expect(fixture.roleList.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");
  engine.stop();
});

test("a profile role section is unmasked when its label is reused for non-role content", async () => {
  const frames = createFrameHarness();
  const fixture = createAriaLabelledRoleProfile();
  const engine = startEngine({ roles: true }, frames);
  expect(fixture.roleList.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");

  fixture.heading.textContent = "Badges";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(profileRoleConfidence(fixture.roleList)).toBeNull();
  expect(fixture.roleList.hasAttribute(PROFILE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test.each([
  [
    "dialog",
    () => {
      const element = document.createElement("section");
      element.setAttribute("role", "dialog");
      return element;
    },
  ],
  ["sidebar", () => document.createElement("aside")],
])("a heuristic profile %s is unmasked when reused as ordinary UI", async (_label, create) => {
  const frames = createFrameHarness();
  const container = createHeuristicProfile(create());
  const engine = startEngine(
    { activities: true, connectedAccounts: true, profiles: true, roles: true },
    frames,
  );
  expect(container.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");

  container.setAttribute("aria-label", "Image editor");
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(container.hasAttribute(PROFILE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("a profile-role id cannot become a competing profile owner", async () => {
  const frames = createFrameHarness();
  const profile = document.createElement("section");
  profile.id = "user-profile-outer";
  const role = document.createElement("div");
  role.id = "user-profile-role-secret";
  role.textContent = "Secret Moderator";
  profile.append(role);
  document.body.append(profile);

  const engine = startEngine(
    { activities: true, connectedAccounts: true, profiles: true, roles: true },
    frames,
  );
  expect(profile.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");
  expect(role.hasAttribute(PROFILE_ATTRIBUTE)).toBe(false);

  role.textContent = "Updated Secret Moderator";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(profile.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");
  expect(role.hasAttribute(PROFILE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("nested exact profile prefixes keep one outer owner across mutations", async () => {
  const frames = createFrameHarness();
  const profile = document.createElement("section");
  profile.id = "user-profile-outer";
  const nested = document.createElement("div");
  nested.id = "user-profile-header-private";
  nested.textContent = "Private profile header";
  const sibling = document.createElement("div");
  sibling.textContent = "Private profile details";
  profile.append(nested, sibling);
  document.body.append(profile);

  const engine = startEngine(
    { activities: true, connectedAccounts: true, profiles: true, roles: true },
    frames,
  );
  expect(profile.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");
  expect(nested.hasAttribute(PROFILE_ATTRIBUTE)).toBe(false);

  nested.textContent = "Updated private profile header";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(profile.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");
  expect(nested.hasAttribute(PROFILE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("a heuristic profile remains the owner of an exact-prefix descendant", async () => {
  const frames = createFrameHarness();
  const profile = createHeuristicProfile(document.createElement("aside"));
  const nested = document.createElement("div");
  nested.id = "user-profile-header-private";
  nested.textContent = "Private profile header";
  const sibling = document.createElement("div");
  sibling.textContent = "Private profile details";
  profile.append(nested, sibling);

  const engine = startEngine(
    { activities: true, connectedAccounts: true, profiles: true, roles: true },
    frames,
  );
  expect(profile.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");
  expect(nested.hasAttribute(PROFILE_ATTRIBUTE)).toBe(false);

  nested.textContent = "Updated private profile header";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(profile.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");
  expect(nested.hasAttribute(PROFILE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("a profile heading is unmasked when moved into ordinary UI", async () => {
  const frames = createFrameHarness();
  const profile = document.createElement("section");
  profile.id = "user-profile-move-source";
  profile.setAttribute("aria-labelledby", "moving-profile-name");
  const heading = document.createElement("h2");
  heading.id = "moving-profile-name";
  heading.textContent = "Private Profile";
  profile.append(heading);
  const destination = document.createElement("div");
  destination.setAttribute("aria-label", "Ordinary content");
  document.body.append(profile, destination);

  const engine = startEngine({ profiles: true }, frames);
  expect(heading.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");

  destination.append(heading);
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(heading.hasAttribute(PROFILE_ATTRIBUTE)).toBe(false);
  engine.stop();
});

test("profile protection follows a heading moved between profiles", async () => {
  const frames = createFrameHarness();

  function createProfile(suffix) {
    const profile = document.createElement("section");
    profile.id = `user-profile-transfer-${suffix}`;
    profile.setAttribute("aria-labelledby", `profile-transfer-name-${suffix}`);
    const heading = document.createElement("h2");
    heading.id = `profile-transfer-name-${suffix}`;
    heading.textContent = `Private Profile ${suffix}`;
    profile.append(heading);
    document.body.append(profile);
    return { heading, profile };
  }

  const first = createProfile("a");
  const second = createProfile("b");
  const engine = startEngine({ profiles: true }, frames);
  expect(first.heading.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");
  expect(second.heading.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");

  second.profile.setAttribute("aria-labelledby", first.heading.id);
  second.profile.append(first.heading);
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(first.heading.getAttribute(PROFILE_ATTRIBUTE)).toBe("conceal");
  engine.stop();
});
