# Runtime configuration for the TTL editor

Step 1 of "TTL and LDE as container images on GHCR". The editor reads its
settings when it starts in the browser, from a small `config.js` next to
`index.html`, instead of having them inlined into the JavaScript by Vite at
build time. One built `dist/` can then serve any environment: ACC, PROD, and
an organisation's own stack once the image exists (step 3).

ACC and PROD keep working as today. Their deploy jobs write the same file from
the values they use now, and the journeys that already run before every deploy
(#303, #305) check the result.

LDE's frontend follows with the same design and a byte-identical copy of the
shared script, in its own pull request.

## Today

| Setting                            | Read in                                                                           | Fallback in the code                                                                                                          | Set by                                  |
| ---------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `VITE_BACKEND_URL`                 | 9 places in 7 files                                                               | `http://localhost:3001`, and in `ronlHelper.js` and `serviceCatalogHelper.js` `https://acc.backend.linkeddata.open-regels.nl` | `.env.*`; the ACC workflow overrides it |
| `VITE_KEYCLOAK_URL`                | `utils/auth.js`                                                                   | none                                                                                                                          | `.env.*`; the ACC workflow overrides it |
| `VITE_OPERATON_URL`                | `DMNTab.jsx`, the default evaluate URL that is published as `cprmv:implementedBy` | `https://operaton.open-regels.nl`                                                                                             | `.env.*`                                |
| realm `ronl`, client `ttl-editor`  | `utils/auth.js`                                                                   | constants                                                                                                                     | the code                                |
| `VITE_BUILD_SHA`, `VITE_BUILD_RUN` | `utils/buildInfo.js`                                                              | empty                                                                                                                         | the deploy workflows                    |
| `VITE_ENV`                         | nowhere                                                                           |                                                                                                                               | `.env.*`                                |

Two things follow from that table:

- **The ACC and PROD deploys build the same files with different values.** The
  ACC workflow sets `VITE_BACKEND_URL` and `VITE_KEYCLOAK_URL` in its
  environment, because `vite build` loads `.env.production` in both jobs. The
  ACC values are therefore stated twice today: in `.env.acceptance`, which
  nothing loads, and in the workflow.
- **Hostnames sit in the bundle in two ways:** the values Vite inlines, and the
  fallbacks written in the code. A public image may contain neither.

## The design

### What is a setting

| Key in `config.js` | Environment variable | Required                 | Notes                                                                               |
| ------------------ | -------------------- | ------------------------ | ----------------------------------------------------------------------------------- |
| `backendUrl`       | `BACKEND_URL`        | yes                      | The LDE backend.                                                                    |
| `keycloakUrl`      | `KEYCLOAK_URL`       | yes                      |                                                                                     |
| `keycloakRealm`    | `KEYCLOAK_REALM`     | no, default `ronl`       | Was a constant.                                                                     |
| `keycloakClientId` | `KEYCLOAK_CLIENT_ID` | no, default `ttl-editor` | Was a constant.                                                                     |
| `operatonUrl`      | `OPERATON_URL`       | yes                      | Only builds the published evaluate URL; deploy and evaluate go through the backend. |

`OPERATON_URL` is not in the proposal's settings table. It is needed: an
organisation with its own engine publishes its own evaluate URL.

`RONL_SPARQL_URL` comes with step 2 (LDE #335), not here.

The build ID (`VITE_BUILD_SHA`, `VITE_BUILD_RUN`) stays inlined at build time.
It describes the build, not the environment, and an image is one build.

`VITE_ENV` is removed from the `.env` files; nothing reads it.

The realm and client defaults are not hostnames and not secrets. They keep the
three files that set Keycloak today working without new lines, and an
organisation using our Keycloak needs no extra setting.

### The file

`config.js` sets one frozen global and does nothing else:

```js
window.__TTL_CONFIG__ = Object.freeze({
  backendUrl: 'https://…',
  keycloakUrl: 'https://…',
  keycloakRealm: 'ronl',
  keycloakClientId: 'ttl-editor',
  operatonUrl: 'https://…',
});
```

`index.html` loads it with a plain `<script src="/config.js"></script>` before
the module script, so it has run before any app code. It is a file of the
site's own origin, so a future `script-src 'self'` allows it. It is never
inlined into `index.html`: that would need `'unsafe-inline'`, and the start-up
script would have to rewrite HTML.

The global's name carries the app (`__TTL_CONFIG__`; LDE uses
`__LDE_CONFIG__`), so the two cannot read each other's file when they are
served under one origin, as the Caddy setup of step 4 does.

### One generator, three callers

`scripts/runtime-config.mjs` exports two functions and is also a command:

- `configFromEnv(env, { prefix })` reads the settings above from an
  environment object. `prefix` is `''` for a container and `'VITE_'` for the
  Vite paths. It refuses, by setting name:
  - a required setting that is missing;
  - a URL that is not `http:` or `https:`, or that carries a username,
    password, query or fragment.

  A trailing slash is removed, because every caller appends `/v1/...`.

- `renderConfig(config)` returns the file's text. The values go through
  `JSON.stringify`, so no value can end the statement or add code.
- `node scripts/runtime-config.mjs <output path>` writes the file from
  `process.env` with no prefix. It exits 1 and names the setting on any
  refusal, so a container with a missing or bad setting does not start.

Its three callers:

1. **The dev server.** A small Vite plugin in `vite.config.js` serves
   `/config.js` from the mode's `.env` files (Vite's `loadEnv`, the `VITE_`
   prefix). `npm run dev` keeps working from `.env.development` with nothing
   new to run.
2. **`vite build`.** The same plugin writes `dist/config.js` from the build's
   environment and `.env` files. The ACC and PROD deploys therefore produce the
   same file from the same values as today, and the stack-free journeys
   (#303), which serve that `dist/`, test the file that ships.
3. **The container (step 3).** Its entrypoint runs the command against the
   container's environment and replaces `dist/config.js` before the static
   server starts. The image's own `dist/` is built with no tier values, so the
   file it carries says only that it must be replaced: every required setting
   empty. In that state the app shows that it is not configured, and stops.

### The app side

`src/config.js` is the only module that reads the global:

```js
export function getConfig() // the frozen object; throws a named error when absent or incomplete
```

Every place in the table above reads `getConfig()` instead of `import.meta.env`,
at the moment it needs the value, not at module load. Tests can then set the
global per test. The hostname fallbacks in the code go. A missing setting is
an error that names it, never a silent fall back to ACC.

`index.jsx` calls `getConfig()` before rendering. When it throws, the page shows
one sentence naming the missing settings, not a half-working editor.

`apiConfig.baseUrl` in `DMNTab.jsx` keeps its input field. Only its starting
value comes from `operatonUrl`.

### ACC and PROD

- **ACC workflow:** keeps setting `VITE_BACKEND_URL` and `VITE_KEYCLOAK_URL`,
  which now end up in `config.js` rather than the bundle. `vite build` loads
  `.env.production` in both jobs, as now.
- **`.env.acceptance`:** stays as the record of ACC's values. Nothing reads it,
  as today. Making the ACC job read it (`--mode acceptance`) would be a
  separate change.
- **Caching:** Azure Static Web Apps serves non-hashed files with
  `Cache-Control: public, must-revalidate, max-age=30`, as measured on ACC for
  `/index.html` and `/auth-callback.js`. A new `config.js` reaches a browser
  within 30 seconds, the same as `index.html`, so no route rule is needed.
- **Before `Deploy`:** each deploy job runs one step that checks the
  `config.js` it is about to ship: it must name its own tier's backend and
  Keycloak. A wrong-tier file then stops the deploy. It is the check the
  previous inlining made unnecessary, because the values were visible in the
  workflow file.

### Tests

- `scripts/runtime-config.test.mjs` (Node's runner, no Vite):
  - each refusal, by setting name;
  - the trailing slash;
  - the realm and client defaults;
  - that `renderConfig` output evaluates to exactly the object given, also for
    a value containing quotes, `</script>` or a line break;
  - that the command exits 1 on a missing setting.
- `src/config.test.js`: absent global, incomplete global, complete global.
- The existing component tests set `window.__TTL_CONFIG__` in `setupTests.js`
  to the development values, so they keep their current expectations without
  `vi.stubEnv`. The two build-ID tests keep `vi.stubEnv`.
- **E2E:**
  - The stack-free journeys run against a `dist/` that now carries
    `config.js`, so they cover the build path without a change.
  - The DMN journeys use the dev server, so they cover the dev path.
  - `e2e/localGuard.mjs` resolves the app's backend and Keycloak from the same
    `.env` files the plugin reads, so it keeps guarding the dev path unchanged.
- **The bundle carries no hostname:** a check after `vite build`, in the
  deploy jobs, that `dist/assets/` contains none of the tier hostnames. It
  proves the fallbacks are gone and stays as the guard the proposal's risk
  section asks for, before images exist.

## Not in this step

- The Dockerfile, the image's static server and its entrypoint (step 3). This
  step only provides the command the entrypoint will run.
- `RONL_SPARQL_URL` and the configurable read paths (step 2).
- LDE's frontend. It follows with the same design and a byte-identical
  `runtime-config.mjs`. The copies are kept identical as `write-sbom.mjs`
  already is between the repositories, with the same kind of check.
- A Content-Security-Policy. The editor has none today; the design keeps one
  possible.

## Done when

- **ACC and PROD:** both deploy from this branch's build path with
  `config.js`, the pre-deploy check passes, and the editor behaves as before:
  - sign-in works;
  - SHACL validation, DSO import and publishing reach the backend;
  - the evaluate URL defaults to the engine.
- **No hostname in the bundle:** `dist/assets/` contains none of the ACC or
  PROD hostnames.
- **Development:** `npm run dev` works from `.env.development` alone.
- **Tests:** the unit tests and both E2E runs pass.
