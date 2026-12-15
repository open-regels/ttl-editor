# Stack-free journeys in CI, and the preview panel over the header (#303, #304)

Date: 14 December 2026. Status: short design, for approval. Two pull requests:
#304 first, then #303.

## Intent

The editor's Playwright journeys run only by hand. The one that needs no LDE
backend, Keycloak or Operaton (`amsterdam-reimport`) can run in CI, so a broken
import or export stops the deploy. The stack journeys follow in #305.

At the same time, the journeys run at 1600 x 900 only to avoid #304: with the
preview open, the panel covers header controls below 1600 px, and at 1280 px
the preview cannot be closed. Fixing it adds a second stack-free journey and
lets the suite drop the workaround.

## #304: the preview over the header

- First a journey, tagged `@stack-free`: with the preview open at 1280 x 720
  and at 1440 x 900, every header control is clickable and Hide Preview closes
  the panel. It must fail on today's code.
- Then the fix for what the failing test shows. Expected cause: the page grid
  already reserves the panel's 500 px column (`App.jsx:732`), but the header
  toolbar is one row that never wraps, so below about 1600 px it is wider than
  its column and runs under the fixed panel. Expected fix: let the toolbar
  wrap. If the cause is something else, the owner hears before the fix.
- The `chromium` project's viewport goes back to the Desktop Chrome default
  (1280 x 720), and the comment about the defect goes.

## #303: the stack-free journeys in CI

- **Selection:** stack-free journeys carry `@stack-free` in their title. A second
  Playwright project, `stack-free`, selects them with `grep: /@stack-free/` and
  runs against `vite preview` of `dist/` on its own port. The default project
  and `npm run test:e2e` stay as today: every journey, against the dev server.
  A stack journey tagged by mistake fails loudly in CI, because its preflight
  finds no backend.
- **What is tested:** the `dist/` the job has just built (owner's choice, A).
  For a fresh visitor, the built app makes no Keycloak call (`auth.js`: the
  silent check runs only after an earlier sign-in). Correction found while
  building #304 (14 December 2026): the built app does fetch the RONL concepts
  from the backend it was built for when it loads, so CI makes that read-only
  request to the ACC or the production backend. No journey depends on the
  answer, and a failed fetch is caught. Accepted over a second, hermetic build.
- **Where:** a step in `build_and_deploy_job` of both deploy workflows (ACC and
  PROD), after the build and before the deploy, with its own
  `timeout-minutes`. Not a separate job, because the deploy job runs on
  `!cancelled()`.
- **CI behaviour:** `reuseExistingServer` off in CI; reporter
  `['list'], ['html', { open: 'never' }]` when `CI` is set (local runs keep
  `open: 'always'`); `retries: 0` as now.
- **Browser:** Chromium installed through a package script
  (`playwright install --with-deps chromium`), never bare `npx`: npm 11's `npx`
  takes trailing flags as its own, and without `--no` it can fetch an unpinned
  Playwright (found in linked-data-explorer #429). `SECURITY-PIPELINE.md`
  records the apt packages as unpinned.
- **On failure:** `playwright-report/` and `test-results/` uploaded with the
  pinned `actions/upload-artifact`, 7 days.
- **Records:** the comments in `playwright.config.js` and the journey that say
  the suite is not in CI; `SECURITY-PIPELINE.md`.

## Approaches considered

|            | How the stack-free journeys are picked   | Trade-off                                    |
| ---------- | ---------------------------------------- | -------------------------------------------- |
| **Chosen** | A `@stack-free` tag and a second project | One config; a new journey needs only the tag |
| Not chosen | A second config file listing the files   | Two configs and a hand-kept list             |

Tested artefact: the built `dist/` (chosen) over the dev server, which is not
what ships and costs a server start per run.

## Done when

- #304: the new journey passes at 1280 and 1440 px, and the suite runs at the
  default viewport.
- #303: a pull request into `acc` runs both stack-free journeys before its
  deploy; a deliberately broken export fails it with no deploy and the report
  attached; the stack journeys still run locally with the stack up.

## Not in scope

The stack journeys in CI (#305); axe; a required-check change (the deploy job
is already required, and the step sits inside it).
