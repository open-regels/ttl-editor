/**
 * The editor's settings, read from window.__TTL_CONFIG__.
 *
 * This is the only module that touches the global. `config.js`, served next to
 * index.html, sets it before the app's module script runs; under Vitest,
 * setupTests.js sets it. The global is read on every call, never cached, so a
 * test that replaces it sees the replacement.
 */

const SETTINGS = ['backendUrl', 'keycloakUrl', 'keycloakRealm', 'keycloakClientId', 'operatonUrl'];

export class ConfigMissingError extends Error {
  /**
   * @param {string[]} missing the settings that are absent or empty
   * @param {boolean} [absent] the global itself is absent: config.js was not loaded
   */
  constructor(missing, absent = false) {
    super(`Missing configuration: ${missing.join(', ')}`);
    this.name = 'ConfigMissingError';
    this.missing = missing;
    this.absent = absent;
  }
}

/**
 * @returns {{ backendUrl: string, keycloakUrl: string, keycloakRealm: string,
 *   keycloakClientId: string, operatonUrl: string }}
 * @throws {ConfigMissingError} when the global is absent or a setting is not a
 *   non-empty string
 */
export function getConfig() {
  const config = window.__TTL_CONFIG__;
  const missing = SETTINGS.filter(
    (key) => !config || typeof config[key] !== 'string' || config[key] === ''
  );
  if (missing.length > 0) {
    throw new ConfigMissingError(missing, !config);
  }
  return config;
}

/** The text the page shows instead of the editor when it is not configured. */
export function notConfiguredMessage(error) {
  if (error.absent) {
    return 'The editor is not configured: config.js was not loaded. Check that it is served next to index.html.';
  }
  return `The editor is not configured: ${error.missing.join(', ')} missing. Set them where the editor is deployed.`;
}
