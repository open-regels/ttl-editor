# Runtime configuration for the TTL editor: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The editor reads its backend, Keycloak and Operaton settings from a
`config.js` loaded before the bundle, instead of from values Vite inlines, and
no tier hostname remains in `dist/assets/`.

**Architecture:** One shared Node module, `scripts/runtime-config.mjs`. It
turns an environment into a validated settings object and renders
`config.js`. It also provides the Vite plugin (dev middleware and build
asset), and checks a built `dist/` from the command line. In the browser,
`src/config.js` is the only reader of `window.__TTL_CONFIG__`. Every other
module asks it at call time.

**Tech Stack:**

- Vite 8 with a plugin hook (`configResolved`, `configureServer`,
  `generateBundle`); React 19; Vitest.
- Self-contained `scripts/*.test.mjs` tests, as `write-sbom.test.mjs` is.
- GitHub Actions: the two Azure Static Web Apps workflows.

**Spec:** `docs/superpowers/specs/2026-12-15-runtime-config-design.md`

## Global Constraints

- **Settings** (key in `config.js`, then environment variable):
  - `backendUrl`, `BACKEND_URL`: required;
  - `keycloakUrl`, `KEYCLOAK_URL`: required;
  - `keycloakRealm`, `KEYCLOAK_REALM`: default `ronl`;
  - `keycloakClientId`, `KEYCLOAK_CLIENT_ID`: default `ttl-editor`;
  - `operatonUrl`, `OPERATON_URL`: required.
- **Prefixes:** the container uses no prefix; the Vite paths use `VITE_`
  (`VITE_BACKEND_URL` and so on).
- **The global** is `window.__TTL_CONFIG__`, a frozen object. `index.html`
  loads it with `<script src="/config.js"></script>` before the module script.
- **URLs:**
  - only `http:` or `https:`;
  - no username, password, query or fragment;
  - the trailing slash removed;
  - values trimmed.
  - An empty value counts as missing.
- **Refusals** name the setting by its environment variable name.
- **The build ID stays inlined:** `VITE_BUILD_SHA` and `VITE_BUILD_RUN`
  are untouched.
- **No hostname fallbacks in `src/`:** a missing setting is an error, never
  ACC.
- **`scripts/runtime-config.mjs` must not mention TTL.** It will be copied
  byte for byte into LDE. Anything app-specific (the global's name, the
  default client id) is passed in by the caller.
- **Every commit gets a body;** ask the user before each commit. No hook
  bypass, ever.

## Review Focus

1. **A value with a trailing CR, space or newline** (a `.env` saved on
   Windows, a pasted App Service value) is trimmed, not refused as a bad URL
   and not shipped with the whitespace. Test in Task 1.
2. **`BACKEND_URL=` set but empty** counts as missing and names
   `BACKEND_URL`, rather than producing `backendUrl: ''`. Test in Task 1.
3. **A local `.env.development.local` override** reaches the served
   `/config.js`. The plugin reads Vite's resolved `config.env`, never the
   files itself, so Vite's precedence holds. Test in Task 2: the plugin
   serves what `configResolved` handed it.
4. **A deployment where `/config.js` is missing.** The SPA fallback may answer
   it with `index.html`, the script fails to parse, and the global is absent.
   The page must show the not-configured message, not a blank page or an
   editor pointed nowhere. Test in Task 3 (absent global) and Task 4 (the
   message).
5. **A value containing `</script>`, a quote or a line break** must
   round-trip as data, not end the statement. Test in Task 1.

---

### Task 1: The shared module: settings, rendering, dist check

**Files:**

- Create: `scripts/runtime-config.mjs`
- Create: `scripts/runtime-config.test.mjs` (self-contained: no runner,
  prints a PASS count, exits 1 on failure, like `scripts/write-sbom.test.mjs`)
- Modify: `package.json`: add the script
  `"test:runtime-config": "node scripts/runtime-config.test.mjs"`

**Interfaces:**

Produces:

- `SETTINGS`: an array of `{ key, name, required, default? }` in the order of
  the Global Constraints. `default` is absent for required settings. The
  `keycloakClientId` default comes from the caller (see `configFromEnv`).
- `configFromEnv(env, { prefix = '', clientId }) -> { backendUrl, keycloakUrl, keycloakRealm, keycloakClientId, operatonUrl }`
  - It throws a `RuntimeConfigError` whose `.problems` is an array of
    strings, one per bad setting, each starting with the full variable name
    (`VITE_BACKEND_URL ...` when the prefix is `VITE_`).
  - `clientId` supplies the default for `keycloakClientId`.
- `class RuntimeConfigError extends Error { problems: string[] }`
- `renderConfig(config, { globalName }) -> string`: exactly
  `window.${globalName} = Object.freeze(${JSON.stringify(config)});\n`.
  - `globalName` must match `/^__[A-Z]+_CONFIG__$/`, or it throws.
  - `<` in the JSON is escaped to `<`, so `</script>` cannot occur even
    if the file is ever inlined.
- `readConfigFile(path, { globalName }) -> object | null`: evaluates the file
  with `node:vm` in a context `{ window: {} }` and returns
  `window[globalName]`, or `null` when it is absent or the file does not
  evaluate.
- `checkDist(distDir, { globalName, backendUrl, keycloakUrl, forbidden }) -> string[]`
  returns the problems, or an empty array:
  - `config.js` is missing or unreadable;
  - `backendUrl` or `keycloakUrl` differs from the expected value;
  - any file under `distDir/assets/` contains a string from `forbidden`
    (report the file and the string).
- CLI (when `import.meta.url` is the entry point):
  - `node scripts/runtime-config.mjs --write <path> --global <name> --client-id <id>`
    writes from `process.env` with no prefix.
  - `node scripts/runtime-config.mjs --check-dist <dir> --global <name> --backend <url> --keycloak <url> --forbid <a,b,...>`
    checks a built `dist/`.
  - Both print each problem on its own line to stderr and exit 1, or print
    one line and exit 0.

- [ ] **Step 1: Write the failing tests** in `scripts/runtime-config.test.mjs`,
      each a `check(label, actual, expected)` like the existing script tests:
  - `configFromEnv({BACKEND_URL:'https://b.example/', KEYCLOAK_URL:'https://k.example', OPERATON_URL:'https://o.example'}, {clientId:'ttl-editor'})`
    deep-equals
    `{backendUrl:'https://b.example', keycloakUrl:'https://k.example', keycloakRealm:'ronl', keycloakClientId:'ttl-editor', operatonUrl:'https://o.example'}`.
  - **Prefix:** the same with `VITE_`-prefixed keys and `{prefix:'VITE_'}`
    gives the same object.
  - **Missing settings:** `{}` throws `RuntimeConfigError`, and its
    `problems` names `BACKEND_URL`, `KEYCLOAK_URL` and `OPERATON_URL`
    (three entries, in that order). With `prefix:'VITE_'` the first starts
    with `VITE_BACKEND_URL`.
  - **Empty counts as missing:** `BACKEND_URL: ''` and `BACKEND_URL: '   '`
    each produce a problem starting `BACKEND_URL`.
  - **Trimming:** `BACKEND_URL: 'https://b.example\r'` and
    `' https://b.example \n'` give `backendUrl:'https://b.example'`.
  - **Refused** (problem starts `BACKEND_URL`): `ftp://b.example`,
    `javascript:alert(1)`, `https://u:p@b.example`, `https://b.example?x=1`,
    `https://b.example#f`, `not a url`.
  - **Realm and client:** `KEYCLOAK_REALM:'other'` and
    `KEYCLOAK_CLIENT_ID:'c'` override the defaults; `KEYCLOAK_REALM:''`
    falls back to `ronl`.
  - **Round trip:** `renderConfig(cfg, {globalName:'__TTL_CONFIG__'})`,
    written to a temp file and read back with `readConfigFile`,
    deep-equals `cfg`. Check this for a `cfg` whose `keycloakRealm` is
    `'a"b</script>\nc'`. The rendered text contains no `</script>`, and the
    object read back is frozen (`Object.isFrozen`).
  - **Bad global names:** `renderConfig(cfg, {globalName:'x; alert(1)'})`
    throws.
  - **Missing file:** `readConfigFile` on a missing file, and on a file
    holding `<!doctype html>`, returns `null`.
  - **`checkDist`**, on a temp dir holding `config.js` and
    `assets/index-abc.js`:
    - matching URLs and a clean asset give `[]`;
    - a wrong `backendUrl` gives one problem naming `backendUrl`;
    - an asset containing `acc.backend.example` with
      `forbidden:['acc.backend.example']` gives one problem naming the file
      and the string;
    - a missing `config.js` gives one problem.
  - **The command:** `spawnSync(process.execPath, ['scripts/runtime-config.mjs', '--write', tmp, '--global', '__TTL_CONFIG__', '--client-id', 'ttl-editor'], {env:{}})`
    exits 1, and its stderr contains `BACKEND_URL`. With the three
    required settings in `env`, it exits 0 and the file reads back.

- [ ] **Step 2: Run the test to confirm it fails**
  - Run: `node scripts/runtime-config.test.mjs`
  - Expected: it exits non-zero with `Cannot find module` (or
    `ERR_MODULE_NOT_FOUND`) for `runtime-config.mjs`.

- [ ] **Step 3: Implement `scripts/runtime-config.mjs`** with the exports
      above.
  - Validate with `new URL(value)`: check `protocol`, `username`,
    `password`, `search` and `hash`, then strip one trailing `/` from the
    original trimmed string.
  - Collect all problems before throwing.
  - Open with a header comment that says the file is shared byte for byte
    with linked-data-explorer, and why: one generator for the dev server,
    the build and the container entrypoint.

- [ ] **Step 4: Run the test to confirm it passes**
  - Run: `npm run test:runtime-config`
  - Expected: a PASS count, exit 0.

- [ ] **Step 5: Stage, then ask the user to commit**

  `git add scripts/runtime-config.mjs scripts/runtime-config.test.mjs package.json`.
  Proposed subject: `feat: add the runtime configuration generator`. The
  body says what it validates and that the file is shared with LDE.

---

### Task 2: The Vite plugin: `/config.js` in dev and in `dist/`

**Files:**

- Modify: `scripts/runtime-config.mjs`: add the plugin export
- Modify: `scripts/runtime-config.test.mjs`: add the plugin tests
- Modify: `vite.config.mjs`: register the plugin
- Modify: `index.html`: add `<script src="/config.js"></script>` before
  the module script tag

**Interfaces:**

- Consumes: `configFromEnv`, `renderConfig` (Task 1)
- Produces: `runtimeConfigPlugin({ globalName, clientId }) -> VitePlugin`
  with:
  - `configResolved(config)`: stores `config.env`, Vite's resolved
    `VITE_` variables, which already apply `.env.[mode].local` and
    `process.env` precedence. It does not compute anything yet: in Vitest's
    `test` mode no `.env` file supplies the settings, and the plugin must
    not throw there.
  - `configureServer(server)`: `server.middlewares.use('/config.js', handler)`.
    The handler computes the config on each request with `prefix:'VITE_'`
    and answers 200 `text/javascript` with `Cache-Control: no-store`. On
    `RuntimeConfigError` it answers 500 with the problems as a
    `console.error` statement, so the page shows the not-configured
    message and the console says why.
  - `generateBundle()`: `this.emitFile({ type: 'asset', fileName: 'config.js', source })`.
    A `RuntimeConfigError` fails the build with the problems (use
    `this.error`).
  - `name: 'runtime-config'`.

- [ ] **Step 1: Write the failing tests** in `scripts/runtime-config.test.mjs`:
  - **Build:** call `configResolved({ env: { VITE_BACKEND_URL:…, VITE_KEYCLOAK_URL:…, VITE_OPERATON_URL:… } })`,
    then `generateBundle.call(ctx)` with
    `ctx = { emitFile: (f) => emitted.push(f), error: (m) => { throw new Error(m) } }`.
    One emitted asset, `fileName === 'config.js'`, whose `source` reads back
    (via `readConfigFile` on a temp file) to the expected object.
  - **Build with no settings:** `configResolved({ env: {} })` then
    `generateBundle` throws an error mentioning `VITE_BACKEND_URL`.
  - **Dev:** a fake `server.middlewares.use(path, fn)` captures the handler.
    Calling it with a fake `res` (`setHeader`, `statusCode`, `end`)
    gives status 200, `Content-Type` starting with `text/javascript`, and
    `Cache-Control: no-store`. With `env: {}` it gives status 500, and the
    body mentions `VITE_BACKEND_URL`.
  - **Override precedence** (Review Focus 3): the dev handler's body
    reflects a second `configResolved` call with a different `backendUrl`.
    The value comes from the resolved env, nothing cached from the files.

- [ ] **Step 2: Run the tests to confirm the new checks fail**
  - Run: `npm run test:runtime-config`
  - Expected: failures for `runtimeConfigPlugin is not a function`.

- [ ] **Step 3: Implement `runtimeConfigPlugin`** in
      `scripts/runtime-config.mjs`, and wire it up:
  - **`vite.config.mjs`:**
    `plugins: [react(), runtimeConfigPlugin({ globalName: '__TTL_CONFIG__', clientId: 'ttl-editor' })]`,
    with a comment pointing at the spec.
  - **`index.html`:** add the script tag, with a short comment: settings are
    read at start-up, not inlined by Vite; see the spec.

- [ ] **Step 4: Run the tests to confirm they pass, then build**
  - Run: `npm run test:runtime-config`. Expected: PASS, exit 0.
  - Run: `npm run build`, then
    `node scripts/runtime-config.mjs --check-dist dist --global __TTL_CONFIG__ --backend https://backend.linkeddata.open-regels.nl --keycloak https://keycloak.open-regels.nl --forbid x.invalid`.
    Expected: exit 0. `.env.production` supplies the values; the forbid
    list is a placeholder until Task 4 removes the inlining.
  - Run: `npm test -- --run`. Expected: the whole Vitest suite still passes,
    which proves the plugin does not throw in `test` mode.

- [ ] **Step 5: Stage, then ask the user to commit**

  `git add scripts/runtime-config.mjs scripts/runtime-config.test.mjs vite.config.mjs index.html`.
  Proposed subject: `feat: serve and build config.js from the Vite environment`.

---

### Task 3: `src/config.js`, the only reader of the global

**Files:**

- Create: `src/config.js`
- Create: `src/config.test.js`
- Modify: `src/setupTests.js`: set the global for every test

**Interfaces:**

- Produces:
  - `getConfig() -> { backendUrl, keycloakUrl, keycloakRealm, keycloakClientId, operatonUrl }`.
    It reads `window.__TTL_CONFIG__` on every call, never caching it.
  - `class ConfigMissingError extends Error { missing: string[] }`: thrown
    when the global is absent (`missing` holds all five keys) or any of the
    five keys is not a non-empty string (`missing` lists those keys, in the
    `SETTINGS` order).
  - `notConfiguredMessage(error: ConfigMissingError) -> string`. The text is
    exactly `The editor is not configured: ${error.missing.join(', ')} missing. Set them where the editor is deployed.`

- [ ] **Step 1: Write the failing tests** in `src/config.test.js`, each
      assigning `window.__TTL_CONFIG__` in the test and restoring it in
      `afterEach`:
  - **Absent:** `delete window.__TTL_CONFIG__` makes `getConfig()` throw
    `ConfigMissingError`, with `missing` equal to
    `['backendUrl','keycloakUrl','keycloakRealm','keycloakClientId','operatonUrl']`.
  - **Incomplete:** `{ ...complete, keycloakUrl: '' }` throws, with
    `missing` equal to `['keycloakUrl']`.
  - **Complete:** a complete object is returned as given (`toEqual`).
  - **Message:** `notConfiguredMessage(new ConfigMissingError(['backendUrl']))`
    equals
    `'The editor is not configured: backendUrl missing. Set them where the editor is deployed.'`.

- [ ] **Step 2: Run the test to confirm it fails**
  - Run: `npx vitest run src/config.test.js`
  - Expected: FAIL, `Failed to resolve import "./config"`.

- [ ] **Step 3: Implement `src/config.js`, and set the global in
      `src/setupTests.js`**

  The values are what the code falls back to under Vitest today, so no
  existing expectation moves:

  ```js
  window.__TTL_CONFIG__ = Object.freeze({
    backendUrl: 'http://localhost:3001',
    keycloakUrl: 'http://localhost:8080',
    keycloakRealm: 'ronl',
    keycloakClientId: 'ttl-editor',
    operatonUrl: 'https://operaton.open-regels.nl',
  });
  ```

  Add a comment: under Vitest no `config.js` is loaded, these are the
  development values, and `operatonUrl` matches the evaluate URLs the DMN
  tests expect.

- [ ] **Step 4: Run the tests to confirm they pass**
  - Run: `npx vitest run src/config.test.js`. Expected: PASS.

- [ ] **Step 5: Stage, then ask the user to commit**

  `git add src/config.js src/config.test.js src/setupTests.js`.
  Proposed subject: `feat: read the editor's settings from config.js`.

---

### Task 4: Every reader goes through `getConfig()`; nothing is inlined

**Files** (the readers, as `grep -rn "import.meta.env.VITE_" src` lists them
today, build ID excluded):

- Modify: `src/components/tabs/DMNTab.jsx`, lines 38, 92, 596 and 1199
- Modify: `src/hooks/useDsoImport.js:5`
- Modify: `src/utils/auth.js:46-50`, for the URL, realm and client
- Modify: `src/utils/deployOptions.js:8`
- Modify: `src/utils/ronlHelper.js:2-3`
- Modify: `src/utils/serviceCatalogHelper.js:8-9`
- Modify: `src/utils/shaclHelper.js:10`
- Modify: `src/utils/triplydbHelper.js:12`
- Modify: `src/index.jsx`
- Modify: `.env.development`, `.env.acceptance`, `.env.production`,
  `.env.example`: remove `VITE_ENV`
- Test: `src/index.test.jsx`, new

**Interfaces:**

- Consumes: `getConfig`, `ConfigMissingError` and `notConfiguredMessage`
  (Task 3).
- Produces: `startApp(rootElement) -> void`, exported from a new
  `src/startApp.jsx`. `index.jsx` becomes `startApp(document.getElementById('root'))`.

- [ ] **Step 1: Write the failing test** in `src/index.test.jsx`, against
      `startApp`:
  - **Global absent:** `startApp(div)` renders an element with
    `role="alert"` whose text is `notConfiguredMessage(...)`. It does not
    call `initAuth`: mock `./utils/auth` with `vi.mock` and assert
    `initAuth` was not called.
  - **Global complete:** `startApp(div)` calls `initAuth` once. Mock
    `./App` to a stub that renders `app`, and assert `app` appears.

- [ ] **Step 2: Run the test to confirm it fails**
  - Run: `npx vitest run src/index.test.jsx`
  - Expected: FAIL, as `./startApp` does not resolve.

- [ ] **Step 3: Implement `startApp`**, then replace each reader:
  - **`startApp`:** call `getConfig()` first. On `ConfigMissingError`,
    render the message in a `<p role="alert">` and return. Otherwise call
    `initAuth()` and render `<App />` in `StrictMode`, as `index.jsx` does
    now. Move the existing `initAuth` comment along with the call.
  - **Module-level `BACKEND_URL` constants** become calls at use time:
    `getConfig().backendUrl` inside each function that builds a URL. Where
    a module already has `const BACKEND_URL = () => ...`, keep the
    function and change its body. Remove every `|| 'http…'` fallback.
  - **`DMNTab.jsx:1199`** displays the URL: `getConfig().backendUrl`.
  - **`DMNTab.jsx:92`:** `baseUrl: getConfig().operatonUrl`. Keep the
    comment above it.
  - **`auth.js` `createKeycloak()`:** take `url`, `realm` and `clientId`
    from `getConfig()` (`keycloakUrl`, `keycloakRealm` and
    `keycloakClientId`). It already runs at module load
    (`let keycloak = createKeycloak()`). Make that lazy: create on first
    use. `getConfig()` must not run at import, or importing `auth.js`
    without a global would throw before `startApp` could show the
    message. Update the header comment's realm sentence to say the realm
    and client are settings, defaulting to `ronl` and `ttl-editor`.
  - **`ronlHelper.js` and `serviceCatalogHelper.js`:** their comment
    "(matches triplydbHelper.js pattern)" stays true. The ACC fallback
    goes.

- [ ] **Step 4: Verify**
  - Run: `npx vitest run src/index.test.jsx`. Expected: PASS.
  - Run: `grep -rnE "import\.meta\.env\.VITE_(BACKEND|KEYCLOAK|OPERATON)_URL|acc\.backend\.linkeddata" src`.
    Expected: no output.
  - Run: `npm run test:ci`. Expected: every file passes, and the per-file
    branch floor holds. Re-run any parallel-only failure in isolation
    before acting on it.
  - Run: `npm run lint && npm run check-format`. Expected: exit 0.
  - Run: `npm run build`, then
    `node scripts/runtime-config.mjs --check-dist dist --global __TTL_CONFIG__ --backend https://backend.linkeddata.open-regels.nl --keycloak https://keycloak.open-regels.nl --forbid acc.backend.linkeddata.open-regels.nl,backend.linkeddata.open-regels.nl,acc.keycloak.open-regels.nl,keycloak.open-regels.nl,operaton.open-regels.nl`.
    Expected: exit 0.
    - If a forbidden string is still in `dist/assets/`, find its source.
    - If it is legitimate content rather than a setting (for example
      example data), stop and report it with the file and the context. Do
      not shorten the forbid list on your own.

- [ ] **Step 5: Stage, then ask the user to commit**

  Stage the files listed above. Proposed subject:
  `feat: the editor takes its endpoints from config.js, not the bundle`.
  The body names the removed ACC fallbacks and the realm and client
  settings.

---

### Task 5: The deploy workflows check what they ship

**Files:**

- Modify: `.github/workflows/azure-static-web-apps-orange-beach-0574c2a03.yml` (ACC)
- Modify: `.github/workflows/azure-static-web-apps-white-sky-02b674303.yml` (PROD)
- Modify: `SECURITY-PIPELINE.md`: one entry for the new gate, in the style
  of its neighbours
- Modify: `README.md`, if it documents the `VITE_` settings: say they now
  feed `config.js`, and add the container variable names.

**Interfaces:**

- Consumes: the `--check-dist` CLI (Task 1).

- [ ] **Step 1: In both workflows**, change two steps:
  - **Unit tests:** append `node scripts/runtime-config.test.mjs` to the
    `run`.
  - **After the `Build` step,** before `Install Chromium`, add a step named
    `Shipped configuration`. It runs the `--check-dist` command with that
    tier's backend and Keycloak, and the same five-hostname forbid list as
    Task 4.
    - ACC: `https://acc.backend.linkeddata.open-regels.nl` and
      `https://acc.keycloak.open-regels.nl`.
    - PROD: `https://backend.linkeddata.open-regels.nl` and
      `https://keycloak.open-regels.nl`.
  - Pass the URLs as literals in `run`, not through `${{ }}`. They are
    constants, and zizmor flags template injection.
  - Comment the step: a wrong-tier `config.js` or an inlined hostname stops
    the deploy below.
  - **Update the `Build` step's comments:** the `VITE_` variables now end up
    in `config.js`, not the bundle.

- [ ] **Step 2: Verify locally**
  - Run: `npm run check-supply-chain`. Expected: exit 0, with every `uses:`
    still pinned.
  - Run the ACC check by hand: `npm run build` with
    `VITE_BACKEND_URL=https://acc.backend.linkeddata.open-regels.nl VITE_KEYCLOAK_URL=https://acc.keycloak.open-regels.nl`,
    then the ACC `--check-dist` command. Expected: exit 0. The same with
    the PROD URLs and no overrides: exit 0. Then the ACC check against the
    PROD build: exit 1, naming `backendUrl`.
  - Run: `npm run check-format`. Expected: exit 0.

- [ ] **Step 3: Stage, then ask the user to commit**

  Proposed subject:
  `ci: check the shipped config.js and the bundle before each deploy`.

- [ ] **Step 4: Hand off the E2E runs to the user.** The stack-free journeys
      run against `dist/`, which now carries `config.js`:
      `npm run build && npm run test:e2e:stack-free`. The DMN journeys use the
      dev server, against their local stack: `npm run test:e2e`. Wait for the
      user's green before the pull request.

## Not in this plan

- **LDE's frontend:** its own plan, with a byte-identical
  `scripts/runtime-config.mjs`, plus a check in each repository that the
  copies match. That comes with the LDE plan, because before then there is
  only one copy.
- **The image (step 3):** the placeholder `config.js` in the image's
  `dist/` and the entrypoint come with the Dockerfile.
