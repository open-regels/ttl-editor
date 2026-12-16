/**
 * The entry point: the editor starts only when it is configured. Without
 * window.__TTL_CONFIG__ (a deployment whose /config.js is missing, answered by
 * the SPA fallback with index.html) the page says so in one sentence instead
 * of a blank page or an editor pointed nowhere.
 */
import { act, screen } from '@testing-library/react';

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

    const expected =
      'The editor is not configured: config.js was not loaded. Check that it is served next to index.html.';
    expect(screen.getByRole('alert')).toHaveTextContent(expected);
    expect(screen.queryByText('app')).not.toBeInTheDocument();
    expect(initAuth).not.toHaveBeenCalled();
  });

  test('with an incomplete global, it names the missing settings and does not sign in', async () => {
    window.__TTL_CONFIG__ = { ...configured, operatonUrl: '' };
    await act(async () => startApp(root));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The editor is not configured: operatonUrl missing. Set them where the editor is deployed.'
    );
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
