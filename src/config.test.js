import { ConfigMissingError, getConfig, notConfiguredMessage } from './config';

const SETTINGS = ['backendUrl', 'keycloakUrl', 'keycloakRealm', 'keycloakClientId', 'operatonUrl'];

const complete = {
  backendUrl: 'https://backend.example.test',
  keycloakUrl: 'https://auth.example.test',
  keycloakRealm: 'realm',
  keycloakClientId: 'client',
  operatonUrl: 'https://operaton.example.test',
};

const original = window.__TTL_CONFIG__;

function thrownBy(fn) {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

afterEach(() => {
  window.__TTL_CONFIG__ = original;
});

describe('getConfig', () => {
  test('throws with every setting missing when the global is absent', () => {
    // A deployment whose /config.js is missing or was answered with index.html.
    delete window.__TTL_CONFIG__;

    const error = thrownBy(getConfig);

    expect(error).toBeInstanceOf(ConfigMissingError);
    expect(error.missing).toEqual(SETTINGS);
    expect(error.absent).toBe(true);
  });

  test('names only the settings that are empty', () => {
    window.__TTL_CONFIG__ = { ...complete, keycloakUrl: '' };

    const error = thrownBy(getConfig);

    expect(error).toBeInstanceOf(ConfigMissingError);
    expect(error.missing).toEqual(['keycloakUrl']);
    expect(error.absent).toBe(false);
  });

  test('treats a value that is not a string as missing', () => {
    window.__TTL_CONFIG__ = { ...complete, operatonUrl: undefined, backendUrl: 42 };

    const error = thrownBy(getConfig);

    expect(error).toBeInstanceOf(ConfigMissingError);
    expect(error.missing).toEqual(['backendUrl', 'operatonUrl']);
  });

  test('returns a complete configuration as given', () => {
    window.__TTL_CONFIG__ = { ...complete };

    expect(getConfig()).toEqual(complete);
  });

  test('reads the global on every call', () => {
    window.__TTL_CONFIG__ = { ...complete };
    expect(getConfig().keycloakRealm).toBe('realm');

    window.__TTL_CONFIG__ = { ...complete, keycloakRealm: 'other' };
    expect(getConfig().keycloakRealm).toBe('other');
  });
});

describe('notConfiguredMessage', () => {
  test('names the missing settings', () => {
    expect(notConfiguredMessage(new ConfigMissingError(['backendUrl']))).toBe(
      'The editor is not configured: backendUrl missing. Set them where the editor is deployed.'
    );
  });

  test('says config.js was not loaded when the global is absent', () => {
    expect(notConfiguredMessage(new ConfigMissingError(SETTINGS, true))).toBe(
      'The editor is not configured: config.js was not loaded. Check that it is served next to index.html.'
    );
  });

  test('joins several settings with a comma', () => {
    expect(notConfiguredMessage(new ConfigMissingError(['backendUrl', 'operatonUrl']))).toBe(
      'The editor is not configured: backendUrl, operatonUrl missing. Set them where the editor is deployed.'
    );
  });
});
