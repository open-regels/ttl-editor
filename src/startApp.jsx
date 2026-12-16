import React from 'react';
import ReactDOM from 'react-dom/client';

import App from './App';
import { ConfigMissingError, getConfig, notConfiguredMessage } from './config';
import { initAuth } from './utils/auth';

/**
 * Starts the editor in `rootElement`, or, when it is not configured (no
 * /config.js, or a required setting missing), shows one sentence saying so
 * instead: no sign-in, and no editor pointed nowhere.
 */
export function startApp(rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  try {
    getConfig();
  } catch (error) {
    if (!(error instanceof ConfigMissingError)) throw error;
    root.render(<p role="alert">{notConfiguredMessage(error)}</p>);
    return;
  }

  // Once per page load: a returning user's session is restored silently (#163
  // in linked-data-explorer); a first-time visitor is never sent to Keycloak.
  void initAuth();

  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
