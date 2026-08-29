export const MASK_MODES = Object.freeze({
  ALIAS: "alias",
  CONCEAL: "conceal",
  VISUAL: "visual",
});

export const COVERAGE_STATUSES = Object.freeze({
  DISABLED: "Disabled",
  ERROR: "Error",
  NOT_PRESENT: "Not present",
  PARTIAL: "Partially protected",
  PROTECTED: "Protected",
});

export const ALIAS_ATTRIBUTE = "data-ss-alias";
export const PLUGIN_OWNED_ATTRIBUTE = "data-ss-owned";

const definitions = [
  [
    "identities",
    "Identities",
    "data-ss-surface-identities",
    ["identities", "avatars", "activities", "roles"],
  ],
  ["servers", "Servers", "data-ss-surface-servers", ["servers", "serverIcons"]],
  ["channels", "Channels", "data-ss-surface-channels", ["categories", "channels"]],
  [
    "directMessages",
    "Direct messages",
    "data-ss-surface-direct-messages",
    ["directMessages", "avatars"],
  ],
  [
    "messages",
    "Messages and previews",
    "data-ss-surface-messages",
    [
      "messageText",
      "replies",
      "embeds",
      "links",
      "attachments",
      "filenames",
      "searchResults",
      "inboxPreviews",
      "pinnedPreviews",
    ],
  ],
  [
    "media",
    "Media",
    "data-ss-surface-media",
    ["images", "videos", "gifs", "stickers", "attachments"],
  ],
  [
    "profiles",
    "Profiles",
    "data-ss-surface-profiles",
    ["profiles", "activities", "connectedAccounts", "roles"],
  ],
  ["accountControls", "Account controls", "data-ss-surface-account-controls", ["accountPanel"]],
  ["notifications", "Notifications", "data-ss-surface-notifications", ["notifications"]],
  ["invites", "Invites and QR codes", "data-ss-surface-invites", ["invites", "qrCodes"]],
];

export const SURFACE_DEFINITIONS = Object.freeze(
  Object.fromEntries(
    definitions.map(([id, label, attribute, flags]) => [
      id,
      Object.freeze({ attribute, flags: Object.freeze([...flags]), id, label }),
    ]),
  ),
);

export const SURFACE_ATTRIBUTE_NAMES = Object.freeze(
  definitions.map(([, , attribute]) => attribute),
);
