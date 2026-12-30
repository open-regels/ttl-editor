// The editor's ruleset publisher modules (PLAN.md, 4.7), kept apart from the tabs. Each declares
// the method type it serves; a CPRMV publication method instance is served by every module whose
// type is in the instance's chain (cprmv.js, publicationMethods). The tabs only ask which modules
// can publish for an instance.

import { IOU_OPERATON } from './iouOperaton';
import { LINK_MODULES } from './links';

export const MODULES = [IOU_OPERATON, ...LINK_MODULES.map((m) => ({ ...m, link: true }))];

/** The modules that can publish a ruleset with this publication method instance. */
export const modulesFor = (instance) => MODULES.filter((m) => instance.chain.includes(m.serves));

/** The publication method instances some module serves, each with its modules. */
export const publishable = (instances) =>
  instances
    .map((instance) => ({ instance, modules: modulesFor(instance) }))
    .filter((p) => p.modules.length > 0);
