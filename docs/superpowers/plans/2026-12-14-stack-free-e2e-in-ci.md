# Stack-free journeys in CI, and the preview over the header (#303, #304) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the preview panel covering the header (#304) with a journey that proves it, then run the `@stack-free` journeys in both deploy jobs against the built `dist/` (#303).

**Architecture:** Two pull requests. #304 on `fix/304-preview-header`: a new stack-free journey, the toolbar fix, the default viewport. #303 on `feat/303-stack-free-ci`, branched from `acc` after #304 merges: a second Playwright project `stack-free` (tag grep, `vite preview` of `dist/`), a package script for Chromium, and a step in both deploy jobs.

**Tech Stack:** React 18 + Vite, Tailwind, Playwright (`@playwright/test` from the lockfile), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-14-stack-free-e2e-in-ci-design.md`

## Global Constraints

- Stack-free journeys carry `@stack-free` in their test title and import `test` from `@playwright/test`, never from `e2e/stack.js`.
- Header controls at stake (#304): the sign-in menu button, `Import TTL File`, the `CPRMV` select, `Hide Preview`, `Clear All`.
- Viewports for #304: 1280 x 720 and 1440 x 900.
- `stack-free` project: `grep: /@stack-free/`, `baseURL` `http://localhost:4174`, its own `webServer`: `npm run preview -- --port 4174 --strictPort` (serves the existing `dist/`; never builds).
- CI: `reuseExistingServer: !process.env.CI` on both servers; reporter `[['list'], ['html', { open: 'never' }]]` when `CI` is set, `open: 'always'` otherwise; `retries: 0`.
- Chromium: package script `"e2e:install-browser": "playwright install --with-deps chromium"`; never bare `npx` in a workflow.
- Workflow step: after `Build`, before `Deploy`, in both `azure-static-web-apps-orange-beach-0574c2a03.yml` (ACC) and `azure-static-web-apps-white-sky-02b674303.yml` (PROD); `timeout-minutes: 10` on the e2e step; upload on `failure()` with `actions/upload-artifact` at the SHA already pinned in `SECURITY-PIPELINE.md`, 7 days.
- Every `git commit`, push and pull request is asked of the owner first. Never `--no-verify`.

## Review Focus

1. The overlap check must test real clickability (the element receives the click), not visibility: `click({ trial: true })` fails when another element would receive it. Test in Task 1.
2. The toolbar fix must not break the wide layout: the journey also runs at 1600 x 900. Test in Task 1.
3. A stack journey tagged by mistake must fail CI, not pass or skip: the stack preflight throws without a backend. Checked in Task 3.
4. The `stack-free` project must serve the job's `dist/`, never start a dev server or rebuild. Checked in Task 3.
5. A failing journey must stop the deploy in both workflows. Checked in Task 4 on the pull request.

---

### Task 1 (#304): the journey that shows the overlap, then the fix

**Files:**

- Create: `e2e/preview-header-journey.spec.js`
- Modify: `src/App.jsx` (the header toolbar, around lines 742-816), `playwright.config.js` (the `chromium` viewport and its comment), `docs/superpowers/plans/2026-12-14-stack-free-e2e-in-ci.md` (ticks)

- [x] **Step 1: Write the journey** `e2e/preview-header-journey.spec.js`, one test per width (1280 x 720, 1440 x 900, 1600 x 900), each titled `with the preview open at <w> px, every header control can be used @stack-free`: set the viewport, open `/`, click `Show Preview`, then for each header control `await control.click({ trial: true })`, then click `Hide Preview` and expect the preview panel gone.
- [x] **Step 2: Run it on today's code.** `npx playwright test e2e/preview-header-journey.spec.js` (dev server via the default project). Expected: FAIL at 1280 and 1440 with another element intercepting pointer events; PASS at 1600.
- [x] **Step 3: Find the cause** from the failure (which element intercepts, the toolbar's measured width against its column). If it is not the unwrapped toolbar, stop and tell the owner.
- [x] **Step 4: Fix** the cause in `src/App.jsx` (expected: the toolbar row may wrap, `flex-wrap`, with the title block and the controls each keeping their own row when they do not fit).
- [x] **Step 5: Run** the journey. Expected: 3 passed. Then `npm run lint`, `npm run test:ci`, `npm run check-format`. Expected: all pass.
- [x] **Step 6: Default viewport.** Remove the `viewport` override and its comment from the `chromium` project. Run `npx playwright test e2e/amsterdam-reimport-journey.spec.js e2e/preview-header-journey.spec.js`. Expected: all pass at 1280 x 720.
      **Deviation agreed with the owner (14 December 2026):** the cause was not the toolbar alone. The grid's `1fr` editor column never shrank below its content (1087 px), so at 1280 and 1440 px the reserved 500 px column fell off the window and the fixed panel lay over the editor. Fix: `grid-cols-[minmax(0,1fr),500px]`, then the header row and its controls wrap (`flex-wrap`), because at 1280 px Clear All still ended 15 px under the panel. The journey checks each control's whole box against the panel's left edge, as well as a trial click: a trial click checks only the centre. The tab row overruns the column too but scrolls within its own box (`overflow-x-auto`), so it is clipped, not covered.

- [x] **Step 7: Ask the owner to look** at the header at 1280 and 1440 px with the preview open (visual check), then commit (ask first): `fix: keep the header usable with the preview open below 1600 px (#304)`.
- [ ] **Step 8: After the owner's go-ahead,** push and open the pull request into `acc` (`Closes #304`).

### Task 2 (#303): the `stack-free` project and the tag

**Files:**

- Modify: `playwright.config.js`, `e2e/amsterdam-reimport-journey.spec.js` (the tag in its title, the comment at lines 31-33), `package.json` (the `e2e:install-browser` script)

- [x] **Step 1:** Tag the Amsterdam journey's title with `@stack-free`.
- [x] **Step 2:** Add the `stack-free` project and its `webServer` per Global Constraints; make `webServer` an array (dev server for local runs, preview for `stack-free`), keeping the `E2E_BASE_URL` behaviour (no servers when it is set). Set the CI reporter and `reuseExistingServer`. Rewrite the header comment: what CI runs, how to run the same locally (`npm run build && npx playwright test --project=stack-free`).
- [x] **Step 3: Verify the selection.** `npm run build && npx playwright test --project=stack-free --list`. Expected: exactly the `@stack-free` tests (Amsterdam + the three #304 tests).
- [x] **Step 4: Run** `npx playwright test --project=stack-free` with `CI=true`. Expected: all pass, the report not opened, the run ends by itself.

**Deviation (15 December 2026, recorded while building):** not a `webServer` array. Playwright starts every `webServer` entry whatever project runs, so an array would start the dev server in CI too. The config detects the stack-free run instead, by the `test:e2e:stack-free` script or by `--project stack-free` in either form, and then has only the `stack-free` project and only the preview server. A plain run is as before: every journey, the dev server. In CI, `reuseExistingServer` is false for both servers.

### Task 3 (#303): proof the gate holds

- [x] **Step 1: A mis-tagged stack journey fails.** Temporarily add `@stack-free` to `round-trip-journey.spec.js`'s title, run the `stack-free` project with `CI=true`. Expected: FAIL from the stack preflight (no backend), not skipped. Revert.
- [x] **Step 2: No dev server.** Confirm from the run output that only `vite preview` on 4174 started, and that a missing `dist/` fails the run (rename `dist/` temporarily; expected: webServer error). Restore.

### Task 4 (#303): the step in both deploy jobs, and the records

**Files:**

- Modify: both deploy workflows, `SECURITY-PIPELINE.md`, `dependency-register.json` (only if an entry's text names `npx playwright`), this plan (ticks)

- [x] **Step 1:** Add, after `Build` and before `Deploy` in both workflows: `Install Chromium` (`npm run e2e:install-browser`), `Stack-free journeys` (`npx playwright test --project=stack-free` via a package script `test:e2e:stack-free`, `CI: 'true'`, `timeout-minutes: 10`), and `Upload the journey report` on `failure()`.
- [x] **Step 2:** `SECURITY-PIPELINE.md`: the Chromium and apt downloads as a named exception, and the workflow description. Run zizmor as `zizmor.yml` does, offline, and `npm run check-supply-chain`. Expected: 0 findings, OK.
- [x] **Step 3:** `npm run lint`, `npm run test:ci`, `npm run check-format`. Expected: pass.
- [ ] **Step 4:** Commit (ask first): `ci: run the stack-free journeys before every deploy (#303)`; after the go-ahead, push, open the pull request (`Closes #303`), see the step pass in `Build and deploy ACC`; then, with the owner's yes, one commit that breaks the export expectation, see the job fail with no deploy and the report attached, and its revert.

**Final review (15 December 2026):** no path deploys after a failing or skipped journey. Fixed, each reproduced first: (1) `--project=stack-free` without the npm script failed every test, because the worker processes read the config without that flag; the run is now handed on to them through `E2E_STACK_FREE`. (2) A committed `test.only` narrowed the CI run and still passed; `forbidOnly` is on in CI. (3) `SECURITY-PIPELINE.md` claimed Playwright verifies the Chromium download; it checks only its size. Deferred minors: the PROD workflow comment cites `!cancelled()`, which only the ACC job has; `E2E_BASE_URL` is ignored by a stack-free run; a stale local `vite preview` on :4174 is reused.
