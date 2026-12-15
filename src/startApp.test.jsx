/**
 * The entry point: the editor starts only when it is configured. Without
 * window.__TTL_CONFIG__ (a deployment whose /config.js is missing, answered by
 * the SPA fallback with index.html) the page says so in one sentence instead
 * of a blank page or an editor pointed nowhere.
 */
import { act, screen } from '@testing-library/react';

import { ConfigMissingError, notConfiguredMessage } from './config';
import { startApp } from './startApp';
import { initAuth } from './utils/auth';

vi.mock('./utils/auth', () => ({ initAuth: vi.fn(async () => undefined) }));
vi.mock('./App', () => ({ default: () => <p>app</p> }));

const configured = window.__TTL_CONFIG__;
let root;

beforeEach(() => {
  vi.mocked(initAuth).mockClear();
  root = document.createElement('div');
  document.body.appendChild(root);
});

afterEach(() => {
  // Delete first: a test may leave a getter-only property, which a plain
  // assignment would throw on, hiding that test's own failure.
  delete window.__TTL_CONFIG__;
  window.__TTL_CONFIG__ = configured;
  root.remove();
});

describe('startApp', () => {
  test('without the global, it shows the not-configured message and does not sign in', async () => {
    delete window.__TTL_CONFIG__;
    await act(async () => startApp(root));

    const expected = notConfiguredMessage(
      new ConfigMissingError([
        'backendUrl',
        'keycloakUrl',
        'keycloakRealm',
        'keycloakClientId',
        'operatonUrl',
      ])
    );
    expect(screen.getByRole('alert')).toHaveTextContent(expected);
    expect(screen.queryByText('app')).not.toBeInTheDocument();
    expect(initAuth).not.toHaveBeenCalled();
  });

  test('with a complete global, it signs in once and renders the editor', async () => {
    await act(async () => startApp(root));

    expect(initAuth).toHaveBeenCalledTimes(1);
    expect(screen.getByText('app')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('an error other than missing configuration is not swallowed', async () => {
    Object.defineProperty(window, '__TTL_CONFIG__', {
      configurable: true,
      get() {
        throw new TypeError('boom');
      },
    });
    expect(() => startApp(root)).toThrow('boom');
    delete window.__TTL_CONFIG__;
    expect(initAuth).not.toHaveBeenCalled();
  });
});
