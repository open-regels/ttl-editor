# Runtime configuration: the app descriptor

An amendment to `2026-12-15-runtime-config-design.md`, made before the Linked
Data Explorer adopts the same generator.

> `scripts/runtime-config.mjs` is shared: a change needs both repositories and both
> `runtime-config.fingerprint.json` files (this one owns the module; LDE holds the copy).

## Why

`scripts/runtime-config.mjs` is meant to be one file, byte-identical in both
repositories. As merged in #312, though, it still holds the editor's own list of
settings: backend, Keycloak, realm, client and a required Operaton URL. LDE's
frontend needs a different list. It has backend, Keycloak, realm and client, and
the TTL editor's URL for its "open in editor" link, but no Operaton. So the shared
file cannot serve LDE as it stands.

The owner decided (15 December 2026) that the caller passes the list. The
generator then knows how to read, check and render settings, and each app
describes which settings it has.

## The descriptor

Each app has one JSON file, `runtime-config.json`, next to its `vite.config.*`:

```json
{
  "global": "__TTL_CONFIG__",
  "settings": [
    { "key": "backendUrl", "variable": "BACKEND_URL", "type": "url" },
    { "key": "keycloakUrl", "variable": "KEYCLOAK_URL", "type": "url" },
    {
      "key": "keycloakRealm",
      "variable": "KEYCLOAK_REALM",
      "type": "name",
      "default": "ronl"
    },
    {
      "key": "keycloakClientId",
      "variable": "KEYCLOAK_CLIENT_ID",
      "type": "name",
      "default": "ttl-editor"
    },
    { "key": "operatonUrl", "variable": "OPERATON_URL", "type": "url" }
  ]
}
```

- **`global`** is the name of the global that `config.js` sets. It must match
  `^__[A-Z]+_CONFIG__$`.
- **`settings`**, in order. The order is the order of the keys in `config.js` and
  of the names in a refusal.
  - **`key`:** the property in `config.js`, a JavaScript identifier.
  - **`variable`:** the environment variable. The Vite paths read it with the
    `VITE_` prefix.
  - **`type`:**
    - **`url`:** checked as today: `http:` or `https:` only; no credentials,
      `?` or `#`; trailing slash removed.
    - **`name`:** a non-empty string of letters, digits, `.`, `_` and `-`, at
      most 255 characters. This is enough for a realm or client id. It also
      keeps a value from ever being markup, although rendering escapes it
      anyway.
  - **`default`** (optional): makes the setting optional. A missing or empty
    value takes the default.

  A setting without a default is required. Every value is trimmed, and an empty
  value counts as missing.

The generator checks the descriptor itself before using it, and refuses with a
message naming the file and the problem when:

- `global` is malformed;
- a key or variable is missing or occurs twice;
- a `type` is unknown;
- a default does not pass its own type.

The browser side reads the same file. `src/config.js` imports it (Vite inlines
JSON) for the global's name and the list of keys, so the app, the generator and
the check cannot disagree about which settings exist. The JSON holds names and
defaults only, never hostnames, so inlining it puts no environment into the
bundle.

## The shared file's interface

- `loadDescriptor(path) -> descriptor`, which checks the descriptor as above.
- `configFromEnv(env, descriptor, { prefix = '' }) -> config`: refusals as today,
  by variable name, never echoing a value.
- `renderConfig(config, descriptor) -> string`
- `readConfigFile(path, descriptor) -> object | null`
- `checkDist(distDir, descriptor, { expect, forbidden }) -> string[]`:
  - `expect` is an object of `key → value` that `config.js` must hold.
  - The `assets/` scan is unchanged.
- `runtimeConfigPlugin({ descriptor })`: the Vite plugin, unchanged in
  behaviour.
- The command line:
  - `--write <path> --app <runtime-config.json>`.
  - `--check-dist <dir> --app <runtime-config.json> --expect key=value
[--expect key=value ...] [--forbid a,b]`.
  - `--expect` is repeatable, and at least one is required.

The file names no app, no organisation and no setting. `grep -niE
"ronl|ttl|lde|backend|keycloak|operaton"` over it finds nothing outside
comments that explain the descriptor.

## What changes in the editor

- **New:** `runtime-config.json`, with exactly the settings and defaults that
  #312 ships. `config.js` on ACC and PROD is byte-for-byte what it is now.
- **`vite.config.mjs`:** passes the descriptor.
- **`src/config.js`:** takes the global name and keys from the descriptor.
- **Both deploy workflows:** "Shipped configuration" calls `--check-dist` with
  `--app runtime-config.json --expect backendUrl=… --expect keycloakUrl=…`.
  The values and the forbid list are unchanged.

## What the Linked Data Explorer then takes

A byte-identical `scripts/runtime-config.mjs`, its own
`packages/frontend/runtime-config.json`, and a check, in each repository, that
its copy matches the other's. That is a separate design in linked-data-explorer.
LDE's backend variable becomes `BACKEND_URL` (`VITE_BACKEND_URL` in its `.env`
files), the same name as here, so that a compose file sets the shared backend
once.
