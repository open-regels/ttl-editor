/**
 * CI runs the stack journeys only against the job's own stack (#305).
 *
 * The journeys deploy and evaluate. ACC and PROD both name
 * operaton.open-regels.nl, the engine production evaluates against, so a CI
 * run pointed anywhere but the runner would write there. In CI (`CI` set)
 * this refuses a backend, Operaton or Keycloak that is not on the runner, and
 * any E2E_BASE_URL. By hand it says nothing: the documented run against
 * acceptance (playwright.config.js) stays possible.
 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const LABELS = {
  backend: 'LDE backend',
  operaton: 'Operaton',
  keycloak: 'Keycloak',
  // What the dev server is served with, which the preflight's E2E_* settings
  // do not decide: the app could otherwise call a shared backend while the
  // preflight checks the runner's.
  appBackend: "app's backend (VITE_BACKEND_URL)",
  appKeycloak: "app's Keycloak (VITE_KEYCLOAK_URL)",
};

/** The .env files Vite's development mode loads, highest priority first. */
const DEV_ENV_FILES = ['.env.development.local', '.env.local', '.env.development'];

/**
 * A setting as Vite's development mode resolves it: the process environment
 * first, then the .env files in Vite's order. `read(name)` returns a file's
 * text, or undefined when it does not exist.
 * @returns {string | undefined}
 */
export function appSetting(name, env, read) {
  if (env[name]) return env[name];
  for (const file of DEV_ENV_FILES) {
    const text = read(file);
    const match = text?.match(new RegExp(`^\\s*${name}\\s*=\\s*(.+?)\\s*$`, 'm'));
    if (match) return match[1];
  }
  return undefined;
}

/**
 * The problems with these URLs for a CI run, each naming the service and the
 * URL; empty outside CI or when all is well.
 * @param {Record<string, string | undefined>} env
 * @param {{ backend: string, operaton: string, keycloak: string, appBackend?: string, appKeycloak?: string }} urls
 * @returns {string[]}
 */
export function ciProblems(env, urls) {
  if (!env.CI) return [];
  const problems = [];
  if (env.E2E_BASE_URL) {
    problems.push(
      `  E2E_BASE_URL is set (${env.E2E_BASE_URL}). CI drives the dev server ` +
        `against the job's own stack, never a deployed build.`
    );
  }
  for (const [key, label] of Object.entries(LABELS)) {
    if (!(key in urls)) continue;
    let host;
    try {
      host = new URL(urls[key]).hostname;
    } catch {
      host = null;
    }
    if (!LOCAL_HOSTS.has(host)) {
      problems.push(
        `  The ${label} URL ${urls[key]} is not on this runner. In CI the ` +
          `journeys run only against the job's own stack (localhost, 127.0.0.1, [::1]).`
      );
    }
  }
  return problems;
}
