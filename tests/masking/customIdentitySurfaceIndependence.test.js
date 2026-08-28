import { createMaskingEngine } from "../../src/masking/createMaskingEngine.js";
import { SURFACE_DEFINITIONS } from "../../src/masking/constants.js";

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

function startEngine(flags) {
  const engine = createMaskingEngine({
    document,
    window,
    aliasRegistry: { alias: (kind) => `${kind} alias` },
    getProtectionFlags: () => flags,
  });
  engine.start();
  return engine;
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

beforeEach(() => {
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
