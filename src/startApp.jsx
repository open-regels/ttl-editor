import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';

import App from './App';
import { ConfigMissingError, getConfig, notConfiguredMessage } from './config';
import { initAuth } from './utils/auth';

// The v2 prototype (PLAN.md, phase 1), at /?v2 next to the current editor. Lazy,
// so the current editor's bundle does not carry it. A query parameter rather than
// a path: the Azure Static Web Apps deploys have no route fallback for /v2.
const V2App = lazy(() => import('./v2/V2App'));

export const isV2 = (search) => new URLSearchParams(search).has('v2');

/**
 * Starts the editor in `rootElement`, or, when it is not configured (no
 * /config.js, or a required setting missing), shows one sentence saying so
 * instead: no sign-in, and no editor pointed nowhere.
 */
export function startApp(rootElement) {
  const root = ReactDOM.createRoot(rootElement);

  // The prototype runs on fixtures: it needs no configuration and no sign-in.
  if (isV2(window.location.search)) {
    root.render(
      <React.StrictMode>
        <Suspense fallback={<p>Loading the CPSV editor prototype…</p>}>
          <V2App />
        </Suspense>
      </React.StrictMode>
    );
    return;
  }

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
