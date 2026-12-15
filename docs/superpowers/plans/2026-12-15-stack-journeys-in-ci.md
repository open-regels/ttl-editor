# The DMN journeys in CI, against the job's own LDE stack (#305) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run all four journeys in both deploy jobs, the three DMN journeys against an LDE stack the job starts with LDE's stack action, before the deploy.

**Architecture:** One pull request on `feat/305-stack-journeys`. `check-supply-chain` learns path-qualified actions and a branch-history exception; `e2e/stack.js` gets a CI-only localhost guard; both deploy workflows start the stack and run `npm run test:e2e` against the dev server.

**Tech Stack:** Playwright (`@playwright/test` from the lockfile), Vite dev server, GitHub Actions, Node 24 (`.nvmrc`), plain-Node self-contained tests (the `scripts/*.test.mjs` style: no runner, PASS count, exit 1 on failure).

**Spec:** `docs/superpowers/specs/2026-12-15-stack-journeys-in-ci-design.md`

## Global Constraints

- The action: `open-regels/linked-data-explorer/.github/actions/lde-stack@4aea884c8a8ba41823e6d803d7b9d701471ccfcb # acc`, input `backend: 'true'` only (no `postgres`; default `origins` holds `http://localhost:3000`).
- Journey settings from its outputs: `E2E_BACKEND_URL` ← `backend-url`; `E2E_OPERATON_URL` ← `operaton-url` minus a trailing `/engine-rest`; `E2E_KEYCLOAK_URL` ← `keycloak-url`; `LDE_E2E_USERNAME` ← `e2e-username`; `LDE_E2E_PASSWORD` ← `e2e-password`. Every value reaches the shell through `env:`.
- Local hosts: `localhost`, `127.0.0.1`, `[::1]`. The guard applies only when `CI` is set.
- Steps: after `Stack-free journeys`, before `Deploy`, in both `azure-static-web-apps-orange-beach-0574c2a03.yml` (ACC) and `azure-static-web-apps-white-sky-02b674303.yml` (PROD). Action step `timeout-minutes: 10`; journeys `timeout-minutes: 15`. The report upload moves below the stack journeys and still runs on `failure()`.
- No ruleset change. No secret: the realm's throwaway values come from the action's outputs.
- Every `git commit`, push and pull request is asked of the owner first. Never `--no-verify`.

## Review Focus

1. A pin comment that names a branch the SHA is not on (`ahead`, `diverged`, unknown SHA) must fail pin truth, not pass as an exception. Test in Task 1.
2. A `uses:` with a path must match its register row by `owner/repo`, and the plain `owner/repo` pins must behave as before. Test in Task 1.
3. In CI, an off-runner URL from any source (env or `.env.development`) and any `E2E_BASE_URL` are refused by name before a journey runs. Test in Task 2.
4. Outside CI the guard is silent: the documented acceptance run still works. Test in Task 2.
5. A broken deploy or evaluation fails the job before `Deploy`, with the report attached. Checked in Task 3 by the failure demo.

---

### Task 1: `check-supply-chain` verifies the action's pin

**Files:**

- Modify: `scripts/check-supply-chain.mjs`
- Create: `scripts/check-supply-chain.test.mjs`
- Modify: `.github/workflows/zizmor.yml` (run the test before `npm run check-supply-chain`)

**Interfaces:**

- Produces: `repoOf(action: string): string` (first two path segments); `verifyOnBranch(repo, branch, sha, api): Promise<true|false|null>` (`null`: the branch does not exist); `EXCEPTIONS['open-regels/linked-data-explorer'] = { resolveAs: 'ancestor-of-branch', reason }`. The script's main runs only when executed directly.

- [x] **Step 1: Write the failing tests** in `scripts/check-supply-chain.test.mjs`:
  - `repoOf('open-regels/linked-data-explorer/.github/actions/lde-stack')` → `'open-regels/linked-data-explorer'`; `repoOf('actions/checkout')` → `'actions/checkout'`.
  - `verifyOnBranch` with a fake `api(path)`: branch ref missing → `null`; compare `/repos/o/r/compare/<sha>...acc` with `status` `identical` → `true`, `behind` → `true`, `ahead` → `false`, `diverged` → `false`, compare 404 (unknown SHA) → `false`.
  - Importing the module does not run the check (no output, no exit).
- [x] **Step 2: Run** `node scripts/check-supply-chain.test.mjs`. Expected: FAIL (no exports).
- [x] **Step 3: Implement.** Export the two functions; guard main with `import.meta.url === pathToFileURL(process.argv[1]).href`. `collectPins` records `action: repoOf(raw)` (keep the raw path for messages). `checkPinTruth`: for `ancestor-of-branch`, call `verifyOnBranch` and fail with "`<sha>` is not in `<branch>`'s history" or "branch does not exist"; note on success. Add the exception with its reason (LDE has no git tags; pinned by commit on `acc`, bumped by hand; goes when LDE tags releases).
- [x] **Step 4: Run** the test. Expected: PASS. Add `node scripts/check-supply-chain.test.mjs` to the step in `zizmor.yml` that runs `npm run check-supply-chain`, before it.

### Task 2: the CI-only localhost guard

**Files:**

- Create: `e2e/localGuard.js`, `e2e/localGuard.check.mjs` (not `*.test.*`/`*.spec.*`, so Playwright never collects it)
- Modify: `e2e/stack.js` (call the guard first in `requireStack`)

**Interfaces:**

- Produces: `ciProblems(env: object, urls: {backend, operaton, keycloak}): string[]`, empty outside CI (`!env.CI`).

- [x] **Step 1: Write the failing checks** in `e2e/localGuard.check.mjs` (self-contained style):
  - `CI` unset, all three on `https://acc.backend.linkeddata.open-regels.nl` etc. → `[]`.
  - `CI=true`, all on `http://localhost:…` / `http://127.0.0.1:…` / `http://[::1]:…` → `[]`.
  - `CI=true`, backend `https://acc.backend.linkeddata.open-regels.nl` → one problem naming "backend" and the URL; the same for Operaton `https://operaton.open-regels.nl` and Keycloak.
  - `CI=true`, `E2E_BASE_URL` set → a problem naming `E2E_BASE_URL`.
  - `CI=true`, an unparsable URL → a problem, not a throw.
- [x] **Step 2: Run** `node e2e/localGuard.check.mjs`. Expected: FAIL (module missing).
- [x] **Step 3: Implement** `ciProblems` in `e2e/localGuard.js`; in `requireStack`, before probing, throw with the problems joined, saying CI only runs against the job's own stack. Run the check from the deploy jobs before the journeys (Task 3).
- [x] **Step 4: Run** the check, then `npm run lint`. Expected: PASS, lint clean.

**Deviations (15 December 2026):** the compare statuses were reversed in Task 1's cases (GitHub names them from the head's side: a pin in `acc`'s history answers `ahead`); corrected before green, checked against the live API. The guard is `e2e/localGuard.mjs`, not `.js` (the package has no `type`), and ESLint's e2e block now covers `*.{js,mjs}`. Renovate is disabled for the action's pin (it would look for a tag `acc`).

### Task 3: both deploy jobs start the stack and run the journeys

**Files:**

- Modify: both deploy workflows; `playwright.config.js` (header comment: the stack journeys now run in CI, #305); `SECURITY-PIPELINE.md`

- [x] **Step 1: The steps**, in each workflow after `Stack-free journeys`:
  1. `Start the LDE stack` (`id: lde`, `timeout-minutes: 10`): the action, `backend: 'true'`.
  2. `Stack journeys` (`timeout-minutes: 15`): env `CI`, the five settings from the outputs (Operaton raw as `OPERATON_URL`); run: `node e2e/localGuard.check.mjs`, then `export E2E_OPERATON_URL="${OPERATON_URL%/engine-rest}"` and `npm run test:e2e`.
  3. The existing `Upload the journey report` moves here, unchanged.
  4. `The stack's logs` on `failure()`: `tail -200` of `backend-log` when present, and `docker logs --tail 200` of `lde-keycloak` and `lde-operaton`.
- [x] **Step 2: Records.** `SECURITY-PIPELINE.md`: a register row `open-regels/linked-data-explorer` | the SHA | `acc` | manual — commit on `acc`, verified by `check-supply-chain`'s branch-history exception; update the `uses:` count headline if present; a paragraph on the stack journeys: the action, the images it starts (pinned in LDE's register), the throwaway realm values from its outputs, the localhost guard, never ACC or PROD.
- [x] **Step 3: Checks.** `npm run check-supply-chain` (online) → OK with the exception note; `node scripts/check-supply-chain.test.mjs`; `node e2e/localGuard.check.mjs`; `npm run lint`; `npm run test:ci`; zizmor offline on `.github/`; Prettier on the changed files. Tick the plan, stage.
- [ ] **Step 4: Ask** to commit, push and open the pull request (Closes #305). Both deploy-job runs green with four journeys passed. Then, each with the owner's yes: a failure demo (a wrong expected evaluation value) and its revert, and the final review.
