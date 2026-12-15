import { defineConfig, devices } from '@playwright/test';

// A headed run exists to be watched, and the journey finishes in about two
// seconds — too fast to follow. Slow the actions down by default when --headed
// is present, and let E2E_SLOW_MO override in either direction (0 disables it).
// Headless runs stay at full speed, since nobody is looking.
// npm_lifecycle_event is the npm script being run, and it is the reliable signal
// here: process.argv alone does not carry --headed by the time this config is
// evaluated, so detecting on that silently did nothing.
const isHeaded =
  process.env.npm_lifecycle_event === 'test:e2e:headed' || process.argv.includes('--headed');
const slowMo = Number(process.env.E2E_SLOW_MO ?? (isHeaded ? 400 : 0));

// Where the journeys point. Unset means the local dev server, which is what a
// developer wants and what every existing invocation gets. Setting it drives an
// already-deployed build instead -- an acceptance environment, or a Static Web
// Apps preview -- and then Playwright must NOT start a server of its own, so
// `webServer` is dropped below. Playwright has no --base-url flag, and the only
// CLI override is a whole second config file, so this variable is the lever.
const deployedTarget = process.env.E2E_BASE_URL;

// The stack-free run (#303): only the journeys tagged @stack-free, against the
// built dist/ served by `vite preview` on :4174, never the dev server. CI runs it
// in both deploy jobs, between the build and the deploy, on the dist/ about to
// ship. Locally: `npm run build && npm run test:e2e:stack-free`.
// Playwright starts every webServer entry whatever project runs, so a project
// alone cannot pick the server: the run is detected here, by the npm script
// (as isHeaded is) or by --project in either form.
// The worker processes read this config again without the runner's argv, so
// the --project form is handed on through E2E_STACK_FREE, which they inherit;
// without it they would find no stack-free project and fail every test.
const projectArg = process.argv.indexOf('--project');
const stackFreeRun =
  process.env.E2E_STACK_FREE === '1' ||
  process.env.npm_lifecycle_event === 'test:e2e:stack-free' ||
  process.argv.includes('--project=stack-free') ||
  (projectArg >= 0 && process.argv[projectArg + 1] === 'stack-free');
if (stackFreeRun) process.env.E2E_STACK_FREE = '1';
const isCI = Boolean(process.env.CI);

/**
 * P7 of the testing roadmap: an end-to-end authoring journey.
 *
 * Most of this suite drives the real application against live services — the
 * Linked Data Explorer backend on :3001, an Operaton engine on :8081 and
 * Keycloak on :8080. Since #305 CI runs it too, in both deploy jobs before the
 * deploy, against an LDE stack the job starts itself with linked-data-
 * explorer's stack action; in CI e2e/localGuard.mjs refuses any service that
 * is not on the runner. See SECURITY-PIPELINE.md, "The stack journeys".
 *
 * The journeys that need neither service are tagged @stack-free in their titles,
 * and CI runs them in both deploy jobs, after the build and before the deploy,
 * against the dist/ about to ship (#303; see stackFreeRun above). A new journey
 * that needs no service joins that run by carrying the tag. A stack journey
 * tagged by mistake fails there on its preflight; it is never skipped.
 *
 * Run it locally, with both services up:
 *
 *   npm run test:e2e            drive the default SVB example, headless
 *   E2E_DMN=heusden/HeusdenpasEindresultaat npm run test:e2e
 *
 *   npm run test:e2e:headed    watch it in a real browser window: tabs opening,
 *                              the DMN uploading, Deploy to Operaton and
 *                              Evaluate Decision being clicked. Actions are
 *                              slowed to 400ms so they can be followed; set
 *                              E2E_SLOW_MO to change that, or 0 for full speed.
 *
 *   npm run test:e2e:ui        the same journey in Playwright's UI mode
 *
 * ── Against an already-deployed build ──
 *
 * E2E_BASE_URL points the journeys at a deployed app rather than a local dev
 * server, and suppresses the webServer block so none is started. The preflight
 * probes whatever E2E_BACKEND_URL and E2E_OPERATON_URL name, so all three move
 * together -- pointing the browser at acceptance while the preflight checks
 * localhost would report a healthy stack that nothing under test is using.
 *
 *   E2E_BASE_URL=https://acc.cpsv-editor.open-regels.nl \
 *   E2E_BACKEND_URL=https://acc.backend.linkeddata.open-regels.nl \
 *   E2E_OPERATON_URL=https://operaton.open-regels.nl \
 *   npm run test:e2e
 *
 * In PowerShell the inline prefix is not a thing; set them first:
 *
 *   $env:E2E_BASE_URL = 'https://acc.cpsv-editor.open-regels.nl'
 *
 * There is deliberately no npm script wrapping this. A script would have to
 * carry the URLs, and the whole risk here is running against the wrong stack --
 * which is worth typing out rather than aliasing.
 *
 * KNOW WHAT THIS WRITES TO. The journeys are not read-only: they upload a DMN,
 * click Deploy to Operaton and evaluate it. .env.acceptance and .env.production
 * name the SAME engine, https://operaton.open-regels.nl, so a run against
 * acceptance deploys a real version of that decision key into the engine
 * production also evaluates against. Locally this does not arise --
 * .env.development points at localhost:8081.
 *
 * And note what a deployed target does not let you change: the app calls the
 * backend IT was built against. E2E_BACKEND_URL redirects the preflight probe,
 * not the application. Driving a deployed build means driving its stack.
 *
 * UI mode does NOT run anything on startup, and that is not a hang. It opens,
 * discovers the tests, and waits for you to press play — the green ▶ at the top
 * of the TESTS panel, the ▶ that appears on hovering a test row, or F5. Until
 * then no dev server starts, the preflight has not run, and nothing has
 * touched the backend, so an idle window with an empty trace pane is exactly
 * what it should look like. It stays open and re-runs on save; Ctrl-C exits.
 *
 * See e2e/authoring-journey.spec.js for what E2E_DMN accepts.
 */
export default defineConfig({
  testDir: './e2e',

  // No globalSetup. The live-stack preflight is a fixture in e2e/stack.js, which
  // only the journeys that need the stack import, so selecting just the
  // stack-free Amsterdam re-import journey probes nothing (#190). It still
  // checks before anything is driven and names what is missing — without it, a
  // backend that is down surfaces as a Playwright timeout on a button.

  // Kept out of src/ on purpose: vite.config.mjs points Vitest at
  // 'src/**/*.test.{js,jsx}', and a Playwright spec picked up by Vitest fails in
  // a thoroughly confusing way. Separate directories make that impossible rather
  // than merely unlikely.

  // The journey deploys to and evaluates against a real engine. Running the
  // files in parallel would have several deployments of the same decision key
  // racing on one Operaton, so it does not.
  // A test.only left in a journey would narrow the CI run to that test and
  // still pass, so the deploy would go ahead on fewer journeys: CI refuses it.
  forbidOnly: isCI,

  fullyParallel: false,
  workers: 1,

  // A real deploy-then-evaluate round trip is slow, and slow is not flaky.
  timeout: 120_000,
  expect: { timeout: 15_000 },

  // No retries: this suite exists to tell the truth about a live stack. A retry
  // would convert "the backend was down" into a green run.
  retries: 0,

  // `open: 'always'` matches ronl-business-api's frontend suite: the HTML report
  // opens after every run rather than leaving you to remember
  // `npx playwright show-report`. It is where the trace, the screenshots and the
  // video live, which is most of the value of running this at all.
  //
  // Note it serves the report and holds the terminal until Ctrl-C. That is fine
  // for a run by hand, but in CI it would hold the job until it times out, so
  // there it is never served: CI uploads it as an artifact on failure instead.
  reporter: [['list'], ['html', { open: isCI ? 'never' : 'always' }]],

  use: {
    baseURL: deployedTarget ?? 'http://localhost:3000',
    launchOptions: { slowMo },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: stackFreeRun
    ? [
        {
          name: 'stack-free',
          grep: /@stack-free/,
          use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4174' },
        },
      ]
    : [
        {
          name: 'chromium',
          use: {
            ...devices['Desktop Chrome'],
          },
        },
      ],

  // Playwright owns the dev server's lifecycle here — starting it, waiting for
  // it, and stopping it again. reuseExistingServer means a server you already
  // have running is used as-is rather than colliding with strictPort: 3000 in
  // vite.config.mjs, which would otherwise fail outright instead of picking
  // another port.
  //
  // Dropped entirely when E2E_BASE_URL names a deployed build. webServer runs
  // regardless of baseURL, so leaving it in place would boot a dev server the
  // run never visits -- or, worse, silently reuse one already on :3000 and give
  // every appearance of having tested the deployment.
  //
  // The stack-free run serves the dist/ already built and never builds it: in CI
  // that is the bundle the next step deploys. Run `npm run build` first locally.
  // A missing dist/ fails the run rather than falling back to anything else.
  webServer: deployedTarget
    ? undefined
    : stackFreeRun
      ? {
          command: 'npm run preview -- --port 4174 --strictPort',
          url: 'http://localhost:4174',
          reuseExistingServer: !isCI,
          timeout: 60_000,
        }
      : {
          command: 'npm start',
          url: 'http://localhost:3000',
          reuseExistingServer: !isCI,
          timeout: 120_000,
        },
});
