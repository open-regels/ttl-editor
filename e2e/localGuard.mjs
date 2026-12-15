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

const LABELS = { backend: 'LDE backend', operaton: 'Operaton', keycloak: 'Keycloak' };

/**
 * The problems with these URLs for a CI run, each naming the service and the
 * URL; empty outside CI or when all is well.
 * @param {Record<string, string | undefined>} env
 * @param {{ backend: string, operaton: string, keycloak: string }} urls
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
