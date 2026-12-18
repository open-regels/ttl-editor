# CPSV Editor

[![CPSV-AP](https://img.shields.io/badge/CPSV--AP-3.2.0-blue)](https://semiceu.github.io/CPSV-AP/)
[![License](https://img.shields.io/badge/License-EUPL--1.2-yellow)](LICENSE)

🌐 **Production:** [cpsv-editor.open-regels.nl](https://cpsv-editor.open-regels.nl)  
🧪 **Acceptance:** [acc.cpsv-editor.open-regels.nl](https://acc.cpsv-editor.open-regels.nl)

---

## Documentation

As of February 21, 2026, all documentation for the CPSV Editor has moved to the **IOU Architecture documentation site**, which is maintained in the [iou-architectuur](https://git.open-regels.nl/showcases/iou-architectuur) repository and published at:

**[iou-architectuur.open-regels.nl/cpsv-editor](https://iou-architectuur.open-regels.nl/cpsv-editor)**

This covers user guides, developer docs, reference material, and architecture documentation — all product documentation lives there, not here.

The `docs/` directory in this repository holds a different kind of material: engineering records that belong beside the code rather than on the product site — design specs, implementation plans, and pipeline reference such as [The gate now has teeth](docs/the-gate-has-teeth.md), which documents how CI enforces supply-chain pinning.

---

## Overview

The **CPSV Editor** is a React-based web application that simplifies the creation and management of RDF/Turtle files for government services in the Netherlands. It provides a structured form interface for building service definitions that comply with EU CPSV-AP 3.2.0 and Dutch RONL/CPRMV standards, and publishes the result as machine-readable Linked Data.

No RDF knowledge is required to use the editor. Users fill in familiar form fields; the editor generates the correct Turtle syntax, validates it, and can publish it directly to a TriplyDB knowledge graph.

---

## Architecture

### Application layers

```
┌────────────────────────────────────────────────────────────────┐
│                       PRESENTATION LAYER                       │
│  App.js  •  Tab components  •  PreviewPanel                    │
└────────────────────────────┬───────────────────────────────────┘
                             │
┌────────────────────────────▼───────────────────────────────────┐
│                      BUSINESS LOGIC LAYER                      │
│  constants  •  ttlGenerator  •  validators  •  parseTTL        │
└────────────────────────────┬───────────────────────────────────┘
                             │
┌────────────────────────────▼───────────────────────────────────┐
│                         DATA LAYER                             │
│  useEditorState  •  useArrayHandlers  •  vocabularies_config   │
└────────────────────────────────────────────────────────────────┘
```

### Component structure

```
App.js
  ├── ServiceTab         ← Public service metadata
  ├── OrganizationTab    ← Competent authority
  ├── LegalTab           ← Legal resource (BWB)
  ├── RulesTab           ← Temporal rules  [RPP: Rules]
  ├── ParametersTab      ← Configuration values  [RPP: Parameters]
  ├── CPRMVTab           ← Normative rules  [RPP: Policy]
  ├── DMNTab             ← Decision model deployment & testing
  ├── VendorTab          ← Vendor implementation metadata
  ├── IKnowMappingTab    ← iKnow XML import
  ├── ChangelogTab       ← Version history
  └── PreviewPanel       ← Live TTL preview (side panel)
```

### Data flow

**Import:**

```
TTL file uploaded → parseTTL() → extract entities → populate all tabs
```

**Export:**

```
Tab state → generateTTL() → combine sections + namespaces → download .ttl
```

### Deployment pipeline

```
Git push → GitHub Actions → npm run build → Azure Static Web Apps → cpsv-editor.open-regels.nl
```

What gates that pipeline — build provenance, supply-chain pinning, the per-file
coverage floor and the Semgrep scan — is documented once, for this repository and
Linked Data Explorer together, in
[linked-data-explorer's `docs/ci-posture-across-repos.md`](https://github.com/sgort/linked-data-explorer/blob/acc/docs/ci-posture-across-repos.md).
This repository kept its own copy until 2026-09-11; the two had drifted in both
directions, so there is now one.

### Container image

Besides the Azure deployment, every push to `acc` and `main` publishes a
container image of the editor to `ghcr.io/open-regels/ttl-editor`
(`linux/amd64`), built by `.github/workflows/images.yml`. It is for
organisations that run the editor themselves. It is not what our own tiers
deploy: those stay on Azure Static Web Apps.

To run it, with the Linked Data Explorer, start from the compose stack in
linked-data-explorer's
[`deploy/compose/`](https://github.com/open-regels/linked-data-explorer/tree/acc/deploy/compose)
and its
[organisation guide](https://github.com/open-regels/linked-data-explorer/blob/acc/docs/organisation-guide.md).

Tags:

- `sha-<full commit sha>` for each published commit (with quick successive pushes an
  intermediate commit may be skipped; the tier tag always ends on the branch head);
- `acc` on a push to `acc`, `stable` on a push to `main`;
- `<version>` (the root `package.json` version) on a push to `main`, only when
  that tag does not exist yet. A version tag never moves.

The image label `org.opencontainers.image.version` reads `<version>` on `main`
and `<version>-acc.<7-character sha>` on `acc`.

The container listens on port 8080 and reads its settings from the environment
at start-up, so one image serves every organisation:

| Variable             | Default      | Meaning                         |
| -------------------- | ------------ | ------------------------------- |
| `BACKEND_URL`        | required     | Base URL of the RONL backend    |
| `KEYCLOAK_URL`       | required     | Base URL of the Keycloak server |
| `OPERATON_URL`       | required     | Base URL of the Operaton engine |
| `KEYCLOAK_REALM`     | `ronl`       | Keycloak realm                  |
| `KEYCLOAK_CLIENT_ID` | `ttl-editor` | Keycloak client of the editor   |

The container refuses to start while any required setting is missing, and names
the setting it is missing.

```
docker run --rm -p 8080:8080 \
  -e BACKEND_URL=https://backend.example.org \
  -e KEYCLOAK_URL=https://keycloak.example.org \
  -e OPERATON_URL=https://operaton.example.org \
  ghcr.io/open-regels/ttl-editor:stable
```

Each pushed image carries an SBOM and a signed build-provenance attestation.
Verify an image by its digest:

```
gh attestation verify oci://ghcr.io/open-regels/ttl-editor@sha256:<digest> --owner open-regels
```

If a publish on `main` fails after the `<version>` tag was pushed (for example at the
attestation step), a re-run will not move or re-attest that tag: publish a new
version instead.

---

## Standards

The editor generates Turtle files compliant with the following vocabularies:

| Vocabulary  | Version | Purpose                                         |
| ----------- | ------- | ----------------------------------------------- |
| CPSV-AP     | 3.2.0   | EU Core Public Service Vocabulary               |
| CPRMV       | 0.3.0   | Core Public Rule Management Vocabulary (Dutch)  |
| RONL        | —       | Regels Overheid Nederland governance vocabulary |
| ELI         | —       | European Legislation Identifier                 |
| Dublin Core | —       | Metadata terms (title, description, identifier) |
| SKOS        | —       | Simple Knowledge Organization System            |
| Schema.org  | —       | Value and unit definitions                      |
| FOAF        | —       | Organization homepages                          |
| ORG         | —       | Organization ontology                           |

---

## Positioning

The CPSV Editor is the authoring tool in a broader semantic mediation architecture. Service definitions created here are published to a TriplyDB knowledge graph where they can be queried by the Linked Data Explorer and consumed by downstream systems. The editor implements the semantic mediation principle of separating citizen-facing vocabulary from internal business domain models — decisions expressed as DMN files are linked to their public service descriptions through structured RDF properties.

See [Semantic Mediation Reference Architecture](https://iou-architectuur.open-regels.nl/cpsv-editor/reference/semantic-mediation-architecture/) for the full architectural context.

---

## Getting started

Use **Node 24 / npm 11** — the version CI runs. npm 10 (bundled with Node 22) can
install from the lockfile with `npm ci`, but crashes on anything that re-resolves
the dependency tree — `npm install <package>`, `npm update`, or regenerating the
lockfile — with `Cannot read properties of null (reading 'edgesOut')`. It is a bug
in npm 10's resolver, hit while walking `vitest`'s optional peer chain (`jsdom` →
`canvas`); npm 11 resolves the same tree cleanly. Verified with npm 10.9.4 and
11.19.1 on 2026-09-11.

npm 11.10 or newer also applies the 14-day cooldown in `.npmrc` (`min-release-age`)
to `npm install` and `npm update`. Older npm ignores it without a warning, and
`npm run deps:check` says so.

```bash
npm ci          # install exactly what package-lock.json records
npm start       # development server at http://localhost:3000
npm run build   # production build → dist/
```

`npm start` first checks that the installed dependencies still match
`package-lock.json`, and stops with `npm ci` as the fix when they do not — after
pulling a lockfile change, for example. `npm ci` rather than `npm install`:
`npm install` re-resolves the version ranges and can pull a transitive release
published that morning. Use `npm install <package>` only to add or upgrade one.

### End-to-end journeys

`npm run test:e2e` drives the editor in a browser against a live local stack:
the Linked Data Explorer backend (`http://localhost:3001`), Operaton
(`http://localhost:8081`) and Keycloak (`http://localhost:8080`, realm `ronl`).
The journeys that deploy sign in first, as the `lde-e2e` account, so the shell
that runs them needs its password:

```bash
LDE_E2E_PASSWORD='<password>' npm run test:e2e
```

| Variable           | Default                                   | Purpose                                                                                                          |
| ------------------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `LDE_E2E_PASSWORD` | required                                  | password of `lde-e2e`, set when `keycloak-add-lde-clients.sh --with-e2e` (ronl-business-api) created the account |
| `LDE_E2E_USERNAME` | `lde-e2e`                                 | another account holding `lde-author`                                                                             |
| `E2E_BACKEND_URL`  | `VITE_BACKEND_URL` in `.env.development`  | the LDE backend                                                                                                  |
| `E2E_OPERATON_URL` | `http://localhost:8081`                   | Operaton, for the preflight check                                                                                |
| `E2E_KEYCLOAK_URL` | `VITE_KEYCLOAK_URL` in `.env.development` | Keycloak; the preflight checks that realm `ronl` answers                                                         |

These are environment variables of the test run, not settings of the LDE
backend: Playwright loads no `.env` file. linked-data-explorer's
`scripts/deploy-e2e-fixtures.mjs` uses the same `LDE_E2E_*` names.

**Sign-in works from one exact origin.** The `ttl-editor` Keycloak client
accepts the single origin it was created with (`TTL_ORIGIN` in
ronl-business-api's `keycloak-add-lde-clients.sh`, as both redirect URI and web
origin). `npm start` and the journeys' web server both serve on
`http://localhost:3000`, so create the client with
`TTL_ORIGIN=http://localhost:3000` to sign in locally; the script's own example
uses `:3002` because there the Linked Data Explorer has `:3000`. Pull-request
preview environments each get their own origin and cannot sign in, so deploying
as an author and publishing cannot be tried there.

**In a new `git worktree`, run `npm ci` before committing.** Without it the
pre-commit and pre-push hooks do not run, and nothing says so: husky sets
`core.hooksPath` to `.husky/_`, a relative path that git resolves in each
worktree, and that directory is generated by `npm ci` (through `prepare`), not
tracked. Git treats a hooks path that does not exist as no hooks, and the commit
and push exit 0. CI repeats every check the hooks make, and the required checks
gate the merge — so what a skipped hook costs is time, not safety. See
[#159](https://github.com/open-regels/ttl-editor/issues/159).

---

## License

EUPL-1.2 — see [LICENSE](LICENSE).
