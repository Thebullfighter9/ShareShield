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

function createLiveNowFixture(label = "Live Now") {
  const region = document.createElement("section");
  region.setAttribute("role", "region");
  region.setAttribute("aria-labelledby", "live-now-title");

  const title = document.createElement("h2");
  title.id = "live-now-title";
  title.textContent = label;

  const card = document.createElement("article");
  card.setAttribute("role", "listitem");
  card.setAttribute("aria-labelledby", "live-user-name");
  card.setAttribute("aria-describedby", "live-user-activity");

  const avatar = document.createElement("img");
  avatar.alt = "";
  setDimensions(avatar, 40);
  const name = document.createElement("strong");
  name.id = "live-user-name";
  name.setAttribute("role", "heading");
  name.textContent = "Private Streamer";
  const activity = document.createElement("span");
  activity.id = "live-user-activity";
  activity.setAttribute("role", "status");
  activity.textContent = "Streaming a private game";

  card.append(avatar, name, activity);
  region.append(title, card);
  document.body.append(region);
  return { activity, avatar, card, name, region, title };
}

function createMemberRoleFixture() {
  const list = document.createElement("div");
  list.setAttribute("role", "list");
  list.setAttribute("data-list-id", "members-123");

  const roleHeading = document.createElement("button");
  roleHeading.type = "button";
  roleHeading.setAttribute("aria-expanded", "true");
  roleHeading.textContent = "Secret Role — 2";

  const member = document.createElement("div");
  member.setAttribute("role", "listitem");
  member.setAttribute("data-list-item-id", "members-123___456");
  member.textContent = "Private Member";
  list.append(roleHeading, member);
  document.body.append(list);
  return { list, member, roleHeading };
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

test("a portalled guild tooltip is masked without touching unrelated tooltips", () => {
  const fixture = createServerFixture();
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.setAttribute("aria-describedby", "guild-tooltip");
  fixture.row.append(trigger);

  const guildTooltip = document.createElement("div");
  guildTooltip.id = "guild-tooltip";
  guildTooltip.setAttribute("role", "tooltip");
  guildTooltip.textContent = "Private Server";
  const unrelatedTooltip = document.createElement("div");
  unrelatedTooltip.id = "help-tooltip";
  unrelatedTooltip.setAttribute("role", "tooltip");
  unrelatedTooltip.textContent = "Help";
  document.body.append(guildTooltip, unrelatedTooltip);

  const attribute = SURFACE_DEFINITIONS.servers.attribute;
  const engine = startEngine({ servers: true });

  expect(guildTooltip.getAttribute(attribute)).toBe("alias");
  expect(unrelatedTooltip.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("a guild descriptor target is masked even when Discord omits tooltip role metadata", () => {
  const fixture = createServerFixture();
  fixture.row.setAttribute("aria-describedby", "untyped-guild-tooltip");
  const tooltip = document.createElement("div");
  tooltip.id = "untyped-guild-tooltip";
  tooltip.textContent = "Private Server";
  document.body.append(tooltip);

  const attribute = SURFACE_DEFINITIONS.servers.attribute;
  const engine = startEngine({ servers: true });

  expect(tooltip.getAttribute(attribute)).toBe("alias");
  engine.stop();
});

test("a guild tooltip mounted after startup is masked in the next frame", async () => {
  const frames = createFrameHarness();
  const fixture = createServerFixture();
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.setAttribute("aria-describedby", "late-guild-tooltip");
  fixture.row.append(trigger);
  const engine = startEngine(
    { servers: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );

  const tooltip = document.createElement("div");
  tooltip.id = "late-guild-tooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.textContent = "Private Server";
  document.body.append(tooltip);
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(tooltip.getAttribute(SURFACE_DEFINITIONS.servers.attribute)).toBe("alias");
  engine.stop();
});

test("an untyped guild descriptor mounted after startup is masked in the next frame", async () => {
  const frames = createFrameHarness();
  const fixture = createServerFixture();
  fixture.row.setAttribute("aria-describedby", "late-untyped-guild-tooltip");
  const engine = startEngine(
    { servers: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );

  const tooltip = document.createElement("div");
  tooltip.id = "late-untyped-guild-tooltip";
  tooltip.textContent = "Private Server";
  document.body.append(tooltip);
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(tooltip.getAttribute(SURFACE_DEFINITIONS.servers.attribute)).toBe("alias");
  engine.stop();
});

test("a guild tooltip is unmasked when its descriptor relationship is removed", async () => {
  const frames = createFrameHarness();
  const fixture = createServerFixture();
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.setAttribute("aria-describedby", "removed-guild-descriptor");
  fixture.row.append(trigger);
  const tooltip = document.createElement("div");
  tooltip.id = "removed-guild-descriptor";
  tooltip.setAttribute("role", "tooltip");
  tooltip.textContent = "Private Server";
  document.body.append(tooltip);
  const attribute = SURFACE_DEFINITIONS.servers.attribute;
  const engine = startEngine(
    { servers: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(tooltip.getAttribute(attribute)).toBe("alias");

  trigger.removeAttribute("aria-describedby");
  tooltip.textContent = "Help";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(tooltip.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("a guild tooltip is unmasked when its guild evidence is removed", async () => {
  const frames = createFrameHarness();
  const fixture = createServerFixture();
  fixture.row.setAttribute("aria-describedby", "removed-guild-tooltip");
  const tooltip = document.createElement("div");
  tooltip.id = "removed-guild-tooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.textContent = "Private Server";
  document.body.append(tooltip);
  const attribute = SURFACE_DEFINITIONS.servers.attribute;
  const engine = startEngine(
    { servers: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(tooltip.getAttribute(attribute)).toBe("alias");

  fixture.row.remove();
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(tooltip.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("a reused guild tooltip is unmasked after it becomes unrelated chrome", async () => {
  const frames = createFrameHarness();
  const fixture = createServerFixture();
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.setAttribute("aria-label", "Private Server");
  fixture.row.append(trigger);
  const tooltip = document.createElement("div");
  tooltip.setAttribute("role", "tooltip");
  tooltip.textContent = "Private Server";
  document.body.append(tooltip);
  const attribute = SURFACE_DEFINITIONS.servers.attribute;
  const engine = startEngine(
    { servers: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(tooltip.getAttribute(attribute)).toBe("alias");

  tooltip.textContent = "Help";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(tooltip.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test.each(["data-dnd-name", "title"])(
  "a guild tooltip uses an in-place %s evidence update",
  async (attributeName) => {
    const frames = createFrameHarness();
    const server = document.createElement("div");
    server.setAttribute("data-list-item-id", "guildsnav___evidence-update");
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.setAttribute(attributeName, "Old Server");
    server.append(trigger);
    document.body.append(server);
    const engine = startEngine(
      { servers: true },
      {
        cancelAnimationFrame: (id) => frames.cancel(id),
        requestAnimationFrame: (callback) => frames.request(callback),
      },
    );

    trigger.setAttribute(attributeName, "New Server");
    await deliverMutationRecords();
    expect(frames.size).toBe(1);
    frames.flush();

    const tooltip = document.createElement("div");
    tooltip.setAttribute("role", "tooltip");
    tooltip.textContent = "New Server";
    document.body.append(tooltip);
    await deliverMutationRecords();
    expect(frames.size).toBe(1);
    frames.flush();

    expect(tooltip.getAttribute(SURFACE_DEFINITIONS.servers.attribute)).toBe("alias");
    engine.stop();
  },
);

test("server-icon-only protection leaves guild tooltip text visible", () => {
  const fixture = createServerFixture();
  fixture.row.setAttribute("aria-describedby", "icon-only-tooltip");
  const tooltip = document.createElement("div");
  tooltip.id = "icon-only-tooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.textContent = "Private Server";
  document.body.append(tooltip);

  const engine = startEngine({ serverIcons: true });

  expect(tooltip.hasAttribute(SURFACE_DEFINITIONS.servers.attribute)).toBe(false);
  engine.stop();
});

test("Full identity protection conceals the complete Live Now region", () => {
  const fixture = createLiveNowFixture();
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ activities: true, avatars: true, identities: true });

  expect(fixture.region.getAttribute(attribute)).toBe("conceal");
  expect(fixture.card.hasAttribute(attribute)).toBe(false);
  expect(fixture.title.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("Full identity protection conceals a recognized Live Now region as a card fallback", () => {
  const region = document.createElement("section");
  region.setAttribute("role", "region");
  region.setAttribute("aria-label", "Live Now");
  const privateCard = document.createElement("div");
  const avatar = document.createElement("img");
  setDimensions(avatar, 40);
  const text = document.createElement("span");
  text.textContent = "Private Streamer is live";
  privateCard.append(avatar, text);
  region.append(privateCard);
  document.body.append(region);

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ activities: true, avatars: true, identities: true });

  expect(region.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("Full identity protection covers mixed recognized and unknown Live Now cards", () => {
  const fixture = createLiveNowFixture();
  const unknownCard = document.createElement("div");
  const avatar = document.createElement("img");
  setDimensions(avatar, 40);
  const username = document.createElement("span");
  username.textContent = "Unrecognized Private Streamer";
  unknownCard.append(avatar, username);
  fixture.region.append(unknownCard);

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ activities: true, avatars: true, identities: true });

  expect(fixture.region.getAttribute(attribute)).toBe("conceal");
  expect(unknownCard.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("Full identity protection covers unknown siblings beside nested Live Now regions", () => {
  const outer = document.createElement("section");
  outer.setAttribute("role", "region");
  outer.setAttribute("aria-label", "Live Now");
  const nested = document.createElement("section");
  nested.id = "live-now-known";
  nested.textContent = "Known card";
  const unknown = document.createElement("div");
  unknown.textContent = "Unrecognized Private Streamer";
  outer.append(nested, unknown);
  document.body.append(outer);

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ activities: true, avatars: true, identities: true });

  expect(outer.getAttribute(attribute)).toBe("conceal");
  expect(nested.hasAttribute(attribute)).toBe(false);
  expect(unknown.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("nested Live Now mutations keep one outer Full-protection owner", async () => {
  const frames = createFrameHarness();
  const outer = document.createElement("section");
  outer.setAttribute("role", "region");
  outer.setAttribute("aria-label", "Live Now");
  const nested = document.createElement("section");
  nested.id = "live-now-known";
  nested.textContent = "Known card";
  const unknown = document.createElement("div");
  unknown.textContent = "Unrecognized Private Streamer";
  outer.append(nested, unknown);
  document.body.append(outer);

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(
    { activities: true, avatars: true, identities: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(outer.getAttribute(attribute)).toBe("conceal");
  expect(nested.hasAttribute(attribute)).toBe(false);

  nested.textContent = "Updated known card";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(outer.getAttribute(attribute)).toBe("conceal");
  expect(nested.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("a nested Live Now region keeps partial identity protection when its outer owner changes", async () => {
  const frames = createFrameHarness();
  const outer = document.createElement("section");
  outer.setAttribute("role", "region");
  outer.setAttribute("aria-label", "Live Now");
  const nested = document.createElement("section");
  const card = document.createElement("article");
  card.setAttribute("aria-labelledby", "nested-live-name");
  const avatar = document.createElement("img");
  setDimensions(avatar, 40);
  const name = document.createElement("h3");
  name.id = "nested-live-name";
  name.textContent = "Private Streamer";
  card.append(avatar, name);
  nested.append(card);
  outer.append(nested);
  document.body.append(outer);

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(
    { identities: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(name.getAttribute(attribute)).toBe("alias");

  nested.id = "live-now-inner";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();
  expect(name.getAttribute(attribute)).toBe("alias");

  outer.setAttribute("aria-label", "Recent Updates");
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(name.getAttribute(attribute)).toBe("alias");
  engine.stop();
});

test("Full protection transfers from a renamed outer Live Now region to an exact inner region", async () => {
  const frames = createFrameHarness();
  const outer = document.createElement("section");
  outer.setAttribute("role", "region");
  outer.setAttribute("aria-labelledby", "changing-live-title");
  const title = document.createElement("h2");
  title.id = "changing-live-title";
  title.textContent = "Live Now";
  const inner = document.createElement("section");
  inner.id = "live-now-inner";
  inner.textContent = "Private Streamer";
  outer.append(title, inner);
  document.body.append(outer);

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(
    { activities: true, avatars: true, identities: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(outer.getAttribute(attribute)).toBe("conceal");
  expect(inner.hasAttribute(attribute)).toBe(false);

  title.textContent = "Recent Updates";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(outer.hasAttribute(attribute)).toBe(false);
  expect(inner.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("partial Live Now protection follows an identity moved between sibling regions", async () => {
  const frames = createFrameHarness();

  function createRegion(suffix) {
    const region = document.createElement("section");
    region.setAttribute("role", "region");
    region.setAttribute("aria-label", "Live Now");
    const card = document.createElement("article");
    card.setAttribute("aria-labelledby", `sibling-live-name-${suffix}`);
    const avatar = document.createElement("img");
    setDimensions(avatar, 40);
    const name = document.createElement("h3");
    name.id = `sibling-live-name-${suffix}`;
    name.textContent = `Private Streamer ${suffix}`;
    card.append(avatar, name);
    region.append(card);
    document.body.append(region);
    return { card, name, region };
  }

  const first = createRegion("a");
  const second = createRegion("b");
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(
    { identities: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(first.name.getAttribute(attribute)).toBe("alias");
  expect(second.name.getAttribute(attribute)).toBe("alias");

  second.card.setAttribute("aria-labelledby", first.name.id);
  second.card.append(first.name);
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(first.name.getAttribute(attribute)).toBe("alias");
  engine.stop();
});

test.each([
  ["identity", { identities: true }, "name", "alias"],
  ["avatar", { avatars: true }, "avatar", "visual"],
  ["activity", { activities: true }, "activity", "conceal"],
])("Live Now %s protection remains independent", (_label, flags, key, mode) => {
  const fixture = createLiveNowFixture();
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(flags);

  expect(fixture[key].getAttribute(attribute)).toBe(mode);
  expect(fixture.card.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("an ordinary identity-like region is not classified as Live Now", () => {
  const fixture = createLiveNowFixture("Recent Updates");
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ activities: true, avatars: true, identities: true });

  expectUnmarked(attribute, fixture.card, fixture.name, fixture.avatar, fixture.activity);
  engine.stop();
});

test("visible Live Now text alone does not classify an unlabelled content section", () => {
  const fixture = createLiveNowFixture();
  fixture.region.removeAttribute("role");
  fixture.region.removeAttribute("aria-labelledby");
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ activities: true, avatars: true, identities: true });

  expectUnmarked(attribute, fixture.region, fixture.card, fixture.name, fixture.avatar);
  engine.stop();
});

test("Live Now cards are unmasked when the region is renamed in place", async () => {
  const frames = createFrameHarness();
  const fixture = createLiveNowFixture();
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(
    { activities: true, avatars: true, identities: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(fixture.region.getAttribute(attribute)).toBe("conceal");

  fixture.title.textContent = "Recent Updates";
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expectUnmarked(attribute, fixture.region, fixture.card, fixture.name, fixture.avatar);
  engine.stop();
});

test("a Live Now region is unmasked when its identifying heading is removed", async () => {
  const frames = createFrameHarness();
  const fixture = createLiveNowFixture();
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(
    { activities: true, avatars: true, identities: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(fixture.region.getAttribute(attribute)).toBe("conceal");

  fixture.title.remove();
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(fixture.region.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("role protection conceals member-list role headings independently", () => {
  const fixture = createMemberRoleFixture();
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ roles: true });

  expect(fixture.roleHeading.getAttribute(attribute)).toBe("conceal");
  expectUnmarked(attribute, fixture.list, fixture.member);
  engine.stop();
});

test.each(["member-role-secret", "members-role-secret"])(
  "role protection recognizes the exact %s member-group id",
  (listItemId) => {
    const fixture = createMemberRoleFixture();
    fixture.roleHeading.removeAttribute("aria-expanded");
    fixture.roleHeading.setAttribute("data-list-item-id", listItemId);
    fixture.roleHeading.textContent = "Secret Role";

    const attribute = SURFACE_DEFINITIONS.identities.attribute;
    const engine = startEngine({ roles: true });

    expect(fixture.roleHeading.getAttribute(attribute)).toBe("conceal");
    engine.stop();
  },
);

test("Full identity protection keeps exact member roles concealed", () => {
  const fixture = createMemberRoleFixture();
  fixture.roleHeading.removeAttribute("aria-expanded");
  fixture.roleHeading.setAttribute("data-list-item-id", "members-role-secret");
  fixture.roleHeading.textContent = "Secret Role";

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ activities: true, avatars: true, identities: true, roles: true });

  expect(fixture.roleHeading.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("role protection recognizes a counted semantic member-group heading", () => {
  const fixture = createMemberRoleFixture();
  const heading = document.createElement("h3");
  heading.setAttribute("aria-label", "Secret Moderators — 4");
  heading.textContent = "Secret Moderators";
  fixture.roleHeading.replaceWith(heading);

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ roles: true });

  expect(heading.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("role protection accepts a visible count when the accessible role label omits it", () => {
  const fixture = createMemberRoleFixture();
  fixture.roleHeading.setAttribute("aria-label", "Secret Role");

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ roles: true });

  expect(fixture.roleHeading.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("role protection ignores expanded non-role controls in a member list", () => {
  const fixture = createMemberRoleFixture();
  const filter = document.createElement("button");
  filter.type = "button";
  filter.setAttribute("aria-expanded", "true");
  filter.setAttribute("aria-haspopup", "menu");
  filter.textContent = "Filter online members";
  fixture.list.prepend(filter);

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ roles: true });

  expect(filter.hasAttribute(attribute)).toBe(false);
  expect(fixture.roleHeading.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("a member role becomes protected when menu semantics are removed", async () => {
  const frames = createFrameHarness();
  const fixture = createMemberRoleFixture();
  fixture.roleHeading.setAttribute("aria-haspopup", "menu");
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(
    { roles: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(fixture.roleHeading.hasAttribute(attribute)).toBe(false);

  fixture.roleHeading.removeAttribute("aria-haspopup");
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(fixture.roleHeading.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("identity protection alone does not claim member-list role headings", () => {
  const fixture = createMemberRoleFixture();
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ identities: true });

  expect(fixture.roleHeading.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("role protection leaves an ordinary member-list title visible", () => {
  const fixture = createMemberRoleFixture();
  const title = document.createElement("h2");
  title.textContent = "Members";
  fixture.list.prepend(title);
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ roles: true });

  expect(title.hasAttribute(attribute)).toBe(false);
  expect(fixture.roleHeading.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("a member role heading is unmasked when its role semantics are removed", async () => {
  const frames = createFrameHarness();
  const fixture = createMemberRoleFixture();
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(
    { roles: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(fixture.roleHeading.getAttribute(attribute)).toBe("conceal");

  fixture.roleHeading.removeAttribute("aria-expanded");
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(fixture.roleHeading.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("a member role heading is unmasked when its counted label is removed", async () => {
  const frames = createFrameHarness();
  const fixture = createMemberRoleFixture();
  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine(
    { roles: true },
    {
      cancelAnimationFrame: (id) => frames.cancel(id),
      requestAnimationFrame: (callback) => frames.request(callback),
    },
  );
  expect(fixture.roleHeading.getAttribute(attribute)).toBe("conceal");

  fixture.roleHeading.replaceChildren();
  await deliverMutationRecords();
  expect(frames.size).toBe(1);
  frames.flush();

  expect(fixture.roleHeading.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("role protection conceals a labeled profile role section", () => {
  const fixture = createProfileFixture();
  const roleList = document.createElement("div");
  roleList.setAttribute("role", "list");
  roleList.setAttribute("aria-label", "Roles");
  const role = document.createElement("div");
  role.setAttribute("role", "listitem");
  role.textContent = "Secret Moderator";
  roleList.append(role);
  fixture.profile.append(roleList);

  const attribute = SURFACE_DEFINITIONS.profiles.attribute;
  const engine = startEngine({ roles: true });

  expect(roleList.getAttribute(attribute)).toBe("conceal");
  expect(fixture.profile.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("identity-only protection does not claim a labeled profile role heading", () => {
  const fixture = createProfileFixture();
  const roleList = document.createElement("div");
  roleList.setAttribute("aria-label", "Roles");
  const roleHeading = document.createElement("h3");
  roleHeading.setAttribute("role", "heading");
  roleHeading.textContent = "Secret Moderator";
  roleList.append(roleHeading);
  fixture.profile.append(roleList);

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ identities: true });

  expect(fixture.name.getAttribute(attribute)).toBe("alias");
  expect(roleHeading.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("identity-only protection does not claim an aria-labelledby profile role heading", () => {
  const fixture = createProfileFixture();
  const roleList = document.createElement("div");
  roleList.setAttribute("role", "list");
  roleList.setAttribute("aria-labelledby", "profile-role-title");
  const roleTitle = document.createElement("h3");
  roleTitle.id = "profile-role-title";
  roleTitle.textContent = "Roles";
  const roleHeading = document.createElement("h4");
  roleHeading.setAttribute("role", "heading");
  roleHeading.textContent = "Secret Moderator";
  roleList.append(roleTitle, roleHeading);
  fixture.profile.append(roleList);

  const attribute = SURFACE_DEFINITIONS.identities.attribute;
  const engine = startEngine({ identities: true });

  expect(fixture.name.getAttribute(attribute)).toBe("alias");
  expect(roleTitle.hasAttribute(attribute)).toBe(false);
  expect(roleHeading.hasAttribute(attribute)).toBe(false);
  engine.stop();
});

test("role protection recognizes a profile dialog with a semantic canvas avatar", () => {
  const dialog = document.createElement("section");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-labelledby", "canvas-profile-name");
  const name = document.createElement("h2");
  name.id = "canvas-profile-name";
  name.textContent = "Private Profile";
  const avatar = document.createElement("canvas");
  setDimensions(avatar, 80);
  avatar.width = 80;
  avatar.height = 80;
  const action = document.createElement("button");
  action.type = "button";
  action.textContent = "Message";
  const roleList = document.createElement("div");
  roleList.setAttribute("role", "list");
  roleList.setAttribute("aria-label", "Roles");
  roleList.textContent = "Secret Moderator";
  dialog.append(name, avatar, action, roleList);
  document.body.append(dialog);

  const attribute = SURFACE_DEFINITIONS.profiles.attribute;
  const engine = startEngine({ roles: true });

  expect(roleList.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("an ordinary canvas dialog is not classified as a profile", () => {
  const dialog = document.createElement("section");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-label", "Image editor");
  const canvas = document.createElement("canvas");
  setDimensions(canvas, 80);
  canvas.width = 80;
  canvas.height = 80;
  const action = document.createElement("button");
  action.type = "button";
  action.textContent = "Save";
  dialog.append(canvas, action);
  document.body.append(dialog);

  const attribute = SURFACE_DEFINITIONS.profiles.attribute;
  const engine = startEngine({
    activities: true,
    connectedAccounts: true,
    profiles: true,
    roles: true,
  });

  expect(dialog.hasAttribute(attribute)).toBe(false);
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
    roles: true,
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
    roles: true,
  });

  expect(fixture.profile.getAttribute(attribute)).toBe("conceal");
  engine.stop();
});

test("a right-side profile mounted after startup is masked in the next frame", async () => {
  const frames = createFrameHarness();
  const engine = startEngine(
    { activities: true, connectedAccounts: true, profiles: true, roles: true },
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
  const engine = startEngine({
    activities: true,
    connectedAccounts: true,
    profiles: true,
    roles: true,
  });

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
    roles: true,
    serverIcons: true,
    servers: true,
  });

  expect(member.row.hasAttribute(SURFACE_DEFINITIONS.identities.attribute)).toBe(true);
  expect(server.row.hasAttribute(SURFACE_DEFINITIONS.servers.attribute)).toBe(true);
  expect(profile.profile.hasAttribute(SURFACE_DEFINITIONS.profiles.attribute)).toBe(true);
  engine.stop();
});
