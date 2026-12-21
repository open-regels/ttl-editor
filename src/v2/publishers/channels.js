// Channel publisher modules (PLAN.md, 4.7): a module that publishes a channel rather than a
// ruleset. It takes the service model package (6.3) and returns the channel's address, which
// the editor writes on the channel. The first candidate is a generic PA, generated and
// deployed from one service description (4.3); it does not exist yet, as open-regels/pa serves
// one service. Such a module lives outside the editor, which offers only those configured here.
//
// A module: { id, label, serves: channel type key, publish(pkg) => Promise<address> }.

export const CHANNEL_MODULES = [];

/** The configured modules that publish a channel of this type. */
export const channelModulesFor = (type, modules = CHANNEL_MODULES) =>
  modules.filter((m) => m.serves === type);
