import accountControlsHandler from "./accountControls.js";
import channelsHandler from "./channels.js";
import directMessagesHandler from "./directMessages.js";
import identitiesHandler from "./identities.js";
import invitesHandler from "./invites.js";
import mediaHandler from "./media.js";
import messagesHandler from "./messages.js";
import notificationsHandler from "./notifications.js";
import profilesHandler from "./profiles.js";
import serversHandler from "./servers.js";

export {
  accountControlsHandler,
  channelsHandler,
  directMessagesHandler,
  identitiesHandler,
  invitesHandler,
  mediaHandler,
  messagesHandler,
  notificationsHandler,
  profilesHandler,
  serversHandler,
};

export const SURFACE_HANDLERS = Object.freeze([
  identitiesHandler,
  serversHandler,
  channelsHandler,
  directMessagesHandler,
  messagesHandler,
  mediaHandler,
  profilesHandler,
  accountControlsHandler,
  notificationsHandler,
  invitesHandler,
]);
