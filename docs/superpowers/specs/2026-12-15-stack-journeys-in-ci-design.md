# The DMN journeys in CI, against the job's own LDE stack (#305)

Date: 15 December 2026. Status: short design, for approval. One pull request.

## Intent

The three journeys that validate, deploy and evaluate a DMN (`authoring`,
`round-trip`, `normbedragen`) run only by hand, against a developer's own
stack. In CI they run against an LDE stack the job starts itself, so a broken
deploy or evaluation stops the deploy of the editor. Never against ACC or
PROD: both name `operaton.open-regels.nl`, the engine production evaluates
against.

## How

**Placement (owner: A).** A step in each deploy workflow's build-and-deploy
job, after the stack-free journeys (#303) and before the deploy, in both
`azure-static-web-apps-orange-beach-…yml` (ACC) and `…white-sky-…yml` (PROD).
It falls under the required check `Build and deploy ACC`, so the ruleset does
not change, and the `changes` filter and concurrency carry over. On `main` the
PROD job is not a required check today; this does not change that.

**The stack.** `uses: open-regels/linked-data-explorer/.github/actions/lde-stack@<sha> # acc`
with `backend: 'true'`. No `postgres`: without a database the backend's
library routes are off, and the editor does not call them. The
default `origins` already holds `http://localhost:3000`. The action needs Node
24 on the PATH; `setup-node` from `.nvmrc` runs before it. The action's
outputs feed the journeys:

| Journey setting    | From the action                                                    |
| ------------------ | ------------------------------------------------------------------ |
| `E2E_BACKEND_URL`  | `backend-url`                                                      |
| `E2E_OPERATON_URL` | `operaton-url` with `/engine-rest` cut off (the preflight adds it) |
| `E2E_KEYCLOAK_URL` | `keycloak-url`                                                     |
| `LDE_E2E_USERNAME` | `e2e-username`                                                     |
| `LDE_E2E_PASSWORD` | `e2e-password`                                                     |

**The app under test** is the dev server (`npm start` on :3000, Playwright's
webServer), not `dist/`: the bundle about to ship is built against the ACC or
PROD backend, so it cannot call the job's stack. `.env.development` already
names `localhost:3001` and Keycloak `localhost:8080`, the action's ports.
`npm run test:e2e` runs all four journeys, the stack-free one included.

**The pin (owner: A).** LDE has no git tags, so the comment names the branch
the commit is on, `# acc`. `scripts/check-supply-chain.mjs` learns two things:

- a `uses:` with a path (`owner/repo/path@sha`) belongs to `owner/repo`;
- a recorded exception, `resolveAs: 'ancestor-of-branch'`, for
  `open-regels/linked-data-explorer`: the pin is verified to be in `acc`'s
  history (GitHub's compare API: `identical` or `behind`), not equal to its
  head, because `acc` moves on.

Bumped by hand, like the images the action starts; Renovate is not relied on.
When LDE tags its releases (the GHCR proposal's step 3), the pin moves to a
release tag and the exception goes.

**The localhost guard.** In CI (`CI` set), `e2e/stack.js` refuses a backend,
Operaton or Keycloak URL whose host is not `localhost`, `127.0.0.1` or
`[::1]`, and refuses `E2E_BASE_URL`, by name and before any journey runs. By
hand, the documented runs against acceptance stay possible.

**Failure.** The existing report upload (`playwright-report/`,
`test-results/`) covers the stack run too. A failure step prints the
backend's log and the three containers' logs. The action step gets
`timeout-minutes: 10`, the journeys `timeout-minutes: 15`.

**Records.** `SECURITY-PIPELINE.md`: the action's pin and its exception in the
register, the images it starts (owned by LDE's register, pinned there), and
that no secret is involved: the realm's throwaway CI values come from the
action's outputs. `playwright.config.js`'s header: the stack journeys now run
in CI.

## Approaches considered

- Placement: a separate job the deploy waits for (B) needs a new required
  check, a ruleset change and care around the `changes` filter, and is not
  faster. A step was chosen.
- Pin: tag LDE's releases first and pin to a tag. Cleaner for Renovate, but a
  change to LDE's release process that waits for the next release; it belongs
  with the GHCR work. Pinning by commit on `acc` was chosen.

## Done when

A pull request into `acc` runs all four journeys, the three DMN journeys
against the job's own LDE backend, Keycloak and Operaton, before the deploy;
a deliberately broken deploy or evaluation fails the pull request with the
report attached (a failure demo and its revert, as in #303); and
`check-supply-chain` verifies the pin.

## Not in scope

The GHCR images and release tags; running the stack journeys against `dist/`;
a port of the action into this repository.
