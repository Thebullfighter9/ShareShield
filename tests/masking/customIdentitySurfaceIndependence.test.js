import { createMaskingEngine } from "../../src/masking/createMaskingEngine.js";
import { SURFACE_DEFINITIONS } from "../../src/masking/constants.js";
import channelsHandler from "../../src/surfaces/channels.js";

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

function startEngine(flags, options = {}) {
  const engine = createMaskingEngine({
    document,
    window,
    aliasRegistry: { alias: (kind) => `${kind} alias` },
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

function expectUnmarked(attribute, ...elements) {
  for (const element of elements) expect(element.hasAttribute(attribute)).toBe(false);
}

function createMemberFixture() {
  const row = document.createElement("div");
  row.setAttribute("data-list-item-id", "members-1");
  row.setAttribute("aria-labelledby", "member-name");
  row.setAttribute("aria-describedby", "member-activity");

  const name = document.createElement("strong");
  name.id = "member-name";
  name.setAttribute("role", "heading");
  name.textContent = "Alice";
  const avatar = document.createElement("img");
  avatar.alt = "";
  setDimensions(avatar, 40);
  const activity = document.createElement("span");
  activity.id = "member-activity";
  activity.setAttribute("role", "status");
  activity.textContent = "Playing a private game";
  row.append(name, avatar, activity);
  document.body.append(row);
  return { activity, avatar, name, row };
}

function createServerFixture() {
  const row = document.createElement("div");
  row.setAttribute("data-list-item-id", "guildsnav___1");
  row.setAttribute("aria-labelledby", "server-name");
  const name = document.createElement("strong");
  name.id = "server-name";
  name.setAttribute("role", "heading");
  name.textContent = "Private Server";
  const icon = document.createElement("img");
  icon.alt = "";
  setDimensions(icon, 48);
  row.append(name, icon);
  document.body.append(row);
  return { icon, name, row };
}

function createChannelFixture() {
  const navigation = document.createElement("nav");
  const category = document.createElement("div");
  category.setAttribute("data-list-item-id", "channels___category");
  category.setAttribute("role", "heading");
  category.textContent = "Private Category";
  const channel = document.createElement("div");
  channel.setAttribute("data-list-item-id", "channels___channel");
  channel.textContent = "secret-channel";
  navigation.append(category, channel);
  document.body.append(navigation);
  return { category, channel, navigation };
}

function createChannelHeaderFixture(name) {
  const main = document.createElement("main");
  main.setAttribute("role", "main");
  const header = document.createElement("header");
  const heading = document.createElement("h1");
  heading.textContent = name;
  header.append(heading);
  main.append(header);
  document.body.append(main);
  return { header, heading, main };
}

function createProfileFixture() {
  const profile = document.createElement("section");
  profile.id = "user-profile-1";
  profile.setAttribute("aria-labelledby", "profile-name");
  profile.setAttribute("aria-describedby", "profile-activity");
  const header = document.createElement("header");
  const name = document.createElement("h2");
  name.id = "profile-name";
  name.textContent = "Alice Profile";
  header.append(name);
  const activity = document.createElement("span");
  activity.id = "profile-activity";
  activity.setAttribute("role", "status");
  activity.textContent = "Listening to a private track";
  const accountList = document.createElement("div");
  accountList.setAttribute("role", "list");
  const account = document.createElement("div");
  account.setAttribute("role", "listitem");
  const accountLink = document.createElement("a");
  accountLink.href = "https://github.com/example";
  accountLink.textContent = "GitHub";
  account.append(accountLink);
  accountList.append(account);
  profile.append(header, activity, accountList);
  document.body.append(profile);
  return { account, activity, name, profile };
}

function createProfileSidebarFixture() {
  const profile = document.createElement("aside");
  profile.setAttribute("role", "complementary");
  profile.setAttribute("aria-labelledby", "sidebar-profile-name");

  const header = document.createElement("header");
  const avatar = document.createElement("img");
  avatar.alt = "";
  setDimensions(avatar, 80);
  const name = document.createElement("h2");
  name.id = "sidebar-profile-name";
  name.textContent = "Private Friend";
  const action = document.createElement("button");
  action.type = "button";
  action.textContent = "Message";
  header.append(avatar, name, action);

  const activity = document.createElement("span");
  activity.setAttribute("role", "status");
  activity.textContent = "Playing a private game";
  profile.append(header, activity);
  document.body.append(profile);
  return { action, activity, avatar, name, profile };
}

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  document.body.replaceChildren();
});

test.each([
  ["identities", { identities: true }, "name"],
  ["avatars", { avatars: true }, "avatar"],
  ["activities", { activities: true }, "activity"],
])("member %s protection does not mask adjacent identity surfaces", (_label, flags, marked) => {
  const fixture = createMemberFixture();
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(flags);

  expect(fixture[marked].hasAttribute(attribute)).toBe(true);
  expectUnmarked(
    attribute,
    fixture.row,
    ...[fixture.name, fixture.avatar, fixture.activity].filter(
      (element) => element !== fixture[marked],
    ),
  );
  engine.stop();
});

test.each([
  ["names", { servers: true }, "name"],
  ["icons", { serverIcons: true }, "icon"],
])("server %s protection leaves its neighboring surface visible", (_label, flags, marked) => {
  const fixture = createServerFixture();
  const attribute = SURFACE_DEFINITIONS.servers.attribute;
  const engine = startEngine(flags);

  expect(fixture[marked].hasAttribute(attribute)).toBe(true);
  expectUnmarked(
    attribute,
    fixture.row,
    ...[fixture.name, fixture.icon].filter((element) => element !== fixture[marked]),
  );
  engine.stop();
});

test.each([
  ["channels", { channels: true }, "channel"],
  ["categories", { categories: true }, "category"],
])("%s protection distinguishes channel rows from category headings", (_label, flags, marked) => {
  const fixture = createChannelFixture();
  const attribute = SURFACE_DEFINITIONS.channels.attribute;
  const engine = startEngine(flags);

  expect(fixture[marked].hasAttribute(attribute)).toBe(true);
  const other = marked === "channel" ? fixture.category : fixture.channel;
  expectUnmarked(attribute, fixture.navigation, other);
  engine.stop();
});

test("channel protection ignores an unrelated settings header without exact row correlation", () => {
  const settings = document.createElement("main");
  settings.setAttribute("role", "main");
  const header = document.createElement("header");
  const heading = document.createElement("h1");
  heading.textContent = "My Account";
  header.append(heading);
  settings.append(header);
  const channel = document.createElement("div");
  channel.setAttribute("data-list-item-id", "channels___cached-channel");
  channel.textContent = "general";
  document.body.append(settings, channel);

  const attribute = SURFACE_DEFINITIONS.channels.attribute;
  const engine = startEngine({ channels: true });

  expect(heading.hasAttribute(attribute)).toBe(false);
  expect(channel.getAttribute(attribute)).toBe("alias");
  const coverage = engine.getCoverageReport().find(({ id }) => id === "channels");
  expect(coverage.status).toBe("Protected");
  engine.stop();
});

test("channel protection ignores cached guild rows and categories on a direct-message route", () => {
  window.history.replaceState(null, "", "/channels/@me/1");
  const { heading } = createChannelHeaderFixture("secret-channel");
  const channel = document.createElement("div");
  channel.setAttribute("data-list-item-id", "channels___cached-channel");
  channel.textContent = "secret-channel";
  const category = document.createElement("div");
  category.setAttribute("data-list-item-id", "channels___cached-category");
  category.setAttribute("role", "heading");
  category.textContent = "Private Category";
  const directMessageRow = document.createElement("a");
  directMessageRow.setAttribute("data-list-item-id", "private-channels-1");
  document.body.append(channel, category, directMessageRow);

  const attribute = SURFACE_DEFINITIONS.channels.attribute;
  const engine = startEngine({ categories: true, channels: true });

  expect(heading.hasAttribute(attribute)).toBe(false);
  expect(channel.hasAttribute(attribute)).toBe(false);
  expect(category.hasAttribute(attribute)).toBe(false);
  const coverage = engine.getCoverageReport().find(({ id }) => id === "channels");
  expect(coverage.status).toBe("Not present");
  engine.stop();
});

test("an empty guild or forum-style view masks its header without message evidence", () => {
  window.history.replaceState(null, "", "/channels/123/456");
  const { heading, main } = createChannelHeaderFixture("Project Forum");
  const emptyFeed = document.createElement("section");
  emptyFeed.setAttribute("role", "feed");
  main.append(emptyFeed);
  const channel = document.createElement("div");
  channel.setAttribute("data-list-item-id", "channels___456");
  channel.textContent = "project-forum";
  document.body.append(channel);

  const attribute = SURFACE_DEFINITIONS.channels.attribute;
  const engine = startEngine({ channels: true });

  expect(main.querySelector('[data-list-item-id^="chat-messages"]')).toBeNull();
  expect(heading.getAttribute(attribute)).toBe("alias");
  expect(channel.getAttribute(attribute)).toBe("alias");
  engine.stop();
});

test("a channel row added after the main view re-evaluates the existing header", async () => {
  const frames = createFrameHarness();
  const attribute = SURFACE_DEFINITIONS.channels.attribute;
  const engine = startEngine(
    { channels: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );

  const { heading } = createChannelHeaderFixture("secret-channel");
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();
  expect(heading.hasAttribute(attribute)).toBe(false);

  const channel = document.createElement("div");
  channel.setAttribute("data-list-item-id", "channels___late");
  channel.textContent = "  secret-channel  ";
  document.body.append(channel);
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(heading.getAttribute(attribute)).toBe("alias");
  engine.stop();
});

test("an unrelated message mutation does not trigger document-wide channel reconciliation", async () => {
  window.history.replaceState(null, "", "/channels/123/456");
  const frames = createFrameHarness();
  const { main } = createChannelHeaderFixture("general");
  const message = document.createElement("span");
  message.textContent = "First";
  main.append(message);
  for (let index = 0; index < 100; index += 1) {
    const channel = document.createElement("div");
    channel.setAttribute("data-list-item-id", `channels___${index}`);
    channel.textContent = `channel-${index}`;
    document.body.append(channel);
  }
  const engine = createMaskingEngine({
    document,
    window,
    handlers: [channelsHandler],
    aliasRegistry: { alias: () => "Channel 01" },
    requestAnimationFrame: (callback) => frames.request(callback),
    cancelAnimationFrame: (id) => frames.cancel(id),
    getProtectionFlags: () => ({ channels: true }),
  });
  engine.start();

  const documentQuerySpy = vi.spyOn(document, "querySelectorAll");
  documentQuerySpy.mockClear();
  message.firstChild.data = "Second";
  await deliverMutationRecords();
  frames.flush();

  expect(documentQuerySpy).not.toHaveBeenCalled();
  engine.stop();
});

test("a channel row declassified in place removes stale row and header evidence", async () => {
  const frames = createFrameHarness();
  const { heading } = createChannelHeaderFixture("secret-channel");
  const channel = document.createElement("div");
  channel.setAttribute("data-list-item-id", "channels___changing");
  channel.textContent = "secret-channel";
  document.body.append(channel);

  const attribute = SURFACE_DEFINITIONS.channels.attribute;
  const engine = startEngine(
    { channels: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(heading.getAttribute(attribute)).toBe("alias");
  expect(channel.getAttribute(attribute)).toBe("alias");

  channel.setAttribute("role", "heading");
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(heading.hasAttribute(attribute)).toBe(false);
  expect(channel.hasAttribute(attribute)).toBe(false);
  const coverage = engine.getCoverageReport().find(({ id }) => id === "channels");
  expect(coverage.status).toBe("Not present");
  engine.stop();
});

test("a guild-to-DM transition removes stale channel masks", async () => {
  window.history.replaceState(null, "", "/channels/123/456");
  const frames = createFrameHarness();
  const { heading } = createChannelHeaderFixture("secret-channel");
  const channel = document.createElement("div");
  channel.setAttribute("data-list-item-id", "channels___456");
  channel.textContent = "secret-channel";
  document.body.append(channel);

  const attribute = SURFACE_DEFINITIONS.channels.attribute;
  const engine = startEngine(
    { channels: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(heading.getAttribute(attribute)).toBe("alias");
  expect(channel.getAttribute(attribute)).toBe("alias");

  window.history.replaceState(null, "", "/channels/@me/789");
  const directMessageRow = document.createElement("a");
  directMessageRow.setAttribute("data-list-item-id", "private-channels-789");
  document.body.append(directMessageRow);
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(heading.hasAttribute(attribute)).toBe(false);
  expect(channel.hasAttribute(attribute)).toBe(false);
  const coverage = engine.getCoverageReport().find(({ id }) => id === "channels");
  expect(coverage.status).toBe("Not present");
  engine.stop();
});

test.each(["dialog", "menu", "listbox"])(
  "channel protection excludes an h1 inside a %s context",
  (role) => {
    window.history.replaceState(null, "", "/channels/123/456");
    const main = document.createElement("main");
    const overlay = document.createElement("section");
    overlay.setAttribute("role", role);
    const header = document.createElement("header");
    const heading = document.createElement("h1");
    heading.textContent = "Overlay title";
    header.append(heading);
    overlay.append(header);
    main.append(overlay);

    const channel = document.createElement("div");
    channel.setAttribute("data-list-item-id", "channels___456");
    channel.textContent = "secret-channel";
    document.body.append(main, channel);

    const attribute = SURFACE_DEFINITIONS.channels.attribute;
    const engine = startEngine({ channels: true });

    expect(heading.hasAttribute(attribute)).toBe(false);
    expect(channel.getAttribute(attribute)).toBe("alias");
    engine.stop();
  },
);

test.each([
  ["profiles", { profiles: true }, "name"],
  ["activities", { activities: true }, "activity"],
  ["connected accounts", { connectedAccounts: true }, "account"],
])("profile %s protection does not conceal adjacent profile sections", (_label, flags, marked) => {
  const fixture = createProfileFixture();
  const attribute = SURFACE_DEFINITIONS.profiles.attribute;
  const engine = startEngine(flags);

  expect(fixture[marked].hasAttribute(attribute)).toBe(true);
  expectUnmarked(
    attribute,
    fixture.profile,
    ...[fixture.name, fixture.activity, fixture.account].filter(
      (element) => element !== fixture[marked],
    ),
  );
  engine.stop();
});

test("identity-only protection also masks a recognized profile name", () => {
  const fixture = createProfileFixture();
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ identities: true });

  expect(fixture.name.getAttribute(attribute)).toBe("alias");
  expectUnmarked(attribute, fixture.profile, fixture.activity, fixture.account);
  engine.stop();
});

test("streaming protections conceal a semantic right-side profile panel", () => {
  const fixture = createProfileSidebarFixture();
  const attribute = SURFACE_DEFINITIONS.profiles.attribute;
  const engine = startEngine({
    activities: true,
    avatars: true,
    connectedAccounts: true,
    identities: true,
    profiles: true,
  });

  expect(fixture.profile.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("streaming protections conceal a profile sidebar without heading metadata", () => {
  const fixture = createProfileSidebarFixture();
  fixture.profile.removeAttribute("aria-labelledby");
  const plainName = document.createElement("span");
  plainName.textContent = fixture.name.textContent;
  fixture.name.replaceWith(plainName);
  const attribute = SURFACE_DEFINITIONS.profiles.attribute;
  const engine = startEngine({
    activities: true,
    connectedAccounts: true,
    profiles: true,
  });

  expect(fixture.profile.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("a right-side profile mounted after startup is masked in the next frame", async () => {
  const frames = createFrameHarness();
  const engine = startEngine(
    { activities: true, connectedAccounts: true, profiles: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  const fixture = createProfileSidebarFixture();
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(fixture.profile.getAttribute(SURFACE_DEFINITIONS.profiles.attribute)).toBe("conceal");
  engine.stop();
});

test.each([
  ["identity", { identities: true }, "name", "alias"],
  ["avatar", { avatars: true }, "avatar", "visual"],
])("%s protection recognizes the right-side profile panel", (_label, flags, key, mode) => {
  const fixture = createProfileSidebarFixture();
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(flags);

  expect(fixture[key].getAttribute(attribute)).toBe(mode);
  engine.stop();
});

test("a member-list complementary region is not classified as a profile", () => {
  const memberList = document.createElement("aside");
  memberList.setAttribute("role", "complementary");
  memberList.setAttribute("aria-labelledby", "member-list-title");
  const title = document.createElement("h2");
  title.id = "member-list-title";
  title.textContent = "Members";
  const largeImage = document.createElement("img");
  setDimensions(largeImage, 80);
  const member = document.createElement("div");
  member.setAttribute("data-list-item-id", "members-1");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Member options";
  member.append(largeImage, button);
  memberList.append(title, member);
  document.body.append(memberList);

  const attribute = SURFACE_DEFINITIONS.profiles.attribute;
  const engine = startEngine({ activities: true, connectedAccounts: true, profiles: true });

  expect(memberList.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("fully grouped identity presets may conservatively mask known containers", () => {
  const member = createMemberFixture();
  const server = createServerFixture();
  const profile = createProfileFixture();
  const engine = startEngine({
    activities: true,
    avatars: true,
    connectedAccounts: true,
    identities: true,
    profiles: true,
    serverIcons: true,
    servers: true,
  });

  expect(member.row.hasAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe(true);
  expect(server.row.hasAttribute(SURFACE_DEFINITIONS.servers.attribute)).toBe(true);
  expect(profile.profile.hasAttribute(SURFACE_DEFINITIONS.profiles.attribute)).toBe(true);
  engine.stop();
});
