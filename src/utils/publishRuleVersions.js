// What happens to the version list when a service is published. A publish replaces
// the service's whole graph, so every version that is not sent along is gone.

import {
  DamagedVersionListError,
  fetchRuleVersions,
  mergeRuleVersions,
  todayIso,
} from './ruleVersions';

/**
 * The list to publish, given what the dataset holds now. Reads the dataset for
 * every service, because a service with versions can be opened here without them.
 * @param {{config: object, serviceUri: string, own: object|null,
 *   state: import('./ruleVersions').RuleVersionsState,
 *   cprmvVersion: string}} publish
 * @returns {Promise<{list: import('./ruleVersions').RuleVersionList|null, warning?: string}>} `list` is null
 *   for a service without versions
 * @throws {Error} with a message for the user, when publishing would lose a version
 */
export const prepareRuleVersions = async ({ config, serviceUri, own, state, cprmvVersion }) => {
  let published;
  try {
    published = await fetchRuleVersions(config, serviceUri);
  } catch (error) {
    if (error instanceof DamagedVersionListError) throw error;
    console.warn('Published versions not read:', error);
    if (own || state.versions.length > 0) {
      throw new Error(
        'The published versions could not be read, so nothing was published. Try again later.',
        { cause: error }
      );
    }
    return { list: null, warning: 'The published versions could not be read' };
  }

  if (!own) {
    if (published.versions.length === 0) return { list: null };
    throw new Error(
      'This service has published versions, but the DMN has no version number. Publishing would remove the list.'
    );
  }
  if (cprmvVersion !== '0.4.1') {
    throw new Error('Versions can only be published with CPRMV 0.4.1.');
  }
  return { list: mergeRuleVersions(published, own, todayIso()) };
};
