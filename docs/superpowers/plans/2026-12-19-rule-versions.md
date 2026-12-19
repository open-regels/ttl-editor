# Versions of published rules: TTL App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A publication lists all versions of its rules, each with its exact deployment, and marks one as current.

**Architecture:** One new module, `src/utils/ruleVersions.js`, holds everything about versions: reading the number from the DMN, reading and writing the list in Turtle, reading the published list, and merging. The generator, importer, DMN tab and publish step call it. At publish time the list in the target dataset is leading, not the one in an imported file.

**Tech Stack:** React 19 + Vite, Vitest + Testing Library (jsdom), plain JS. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-19-published-versions-design.md` in `open-regels/pa` (PR #36), sections "The version number", "The publication" and "The TTL App".

## Global Constraints

- **No version tag, no change.** A service whose DMN has no `camunda:versionTag` generates byte-identical TTL to today, prefixes included.
- **The number comes from the DMN**, from `camunda:versionTag` on the entry decision. There is no field to type it.
- **Vocabulary**, exactly: `dcat:hasVersion`, `dcat:hasCurrentVersion`, `dcat:version`, `dcat:previousVersion`, `dct:issued` (`xsd:date`), `adms:versionNotes` (`@nl`), `adms:status`, `dct:identifier`, `cprmv:deploymentId`. Type `dcat:Resource`, never `cprmv:DecisionModel`.
- **Prefix:** `@prefix adms: <http://www.w3.org/ns/adms#> .`, written only when there is a list.
- **Status:** `<http://purl.org/adms/status/Completed>`, or `<http://purl.org/adms/status/UnderDevelopment>` for an example.
- **Version URI:** `<serviceUri>/versions/<number>`. A number matches `^[0-9A-Za-z][0-9A-Za-z.-]{0,30}$`.
- **CPRMV 0.4.1 only.** With the 0.3.2 export the list is not written, and publishing a version stops.
- **UI labels are English.** Every control has an `id` and a matching `htmlFor` (`src/components/accessible-names.test.jsx`).
- **Every new test file is matched by a phase script** in `package.json` (`src/testing/phaseScripts.test.js`).
- **No changelog edit:** `src/data/changelog.json` is written only by `/bump-release`.
- **Process:** branch `feat/rule-versions` from `origin/acc`. Ask before every commit and show subject and body. No attribution lines. Never bypass a hook, never start or stop a dev server, never run `npm ci`. The user checks the UI.

## Review Focus

1. **Republishing an older number** must not corrupt the order: `dcat:previousVersion` keeps its first value. Pinned in Task 2.
2. **An anonymous test deployment** is deleted after a while, so it must never end up in a published list, also when the user signs in afterwards. Pinned in Task 5.
3. **A service with a published list, opened in the editor without its versions** (new form, or an untagged DMN): publishing would silently remove the list. Pinned in Task 5.
4. **Change notes with quotes, line breaks or `;`** must survive a round trip. Pinned in Task 3.
5. **Clearing the imported DMN** keeps the list and the notes; Clear All removes them. Pinned in Task 4.

## Files

| File                                                            | Change                                                         |
| --------------------------------------------------------------- | -------------------------------------------------------------- |
| `src/utils/ruleVersions.js` (new), `ruleVersions.test.js` (new) | All version logic                                              |
| `src/utils/ttlGenerator.js`                                     | Writes the list; fixes object values                           |
| `src/parseTTL.enhanced.js`, `src/utils/importHandler.js`        | Read the list                                                  |
| `src/hooks/useEditorState.js`                                   | State `ruleVersions`                                           |
| `src/components/tabs/RuleVersionSection.jsx` (new, with test)   | The two fields                                                 |
| `src/components/tabs/DMNTab.jsx`                                | Shows the section; records the tenant of a test deployment     |
| `src/App.jsx`                                                   | Passes the state; checks before publishing                     |
| `package.json`                                                  | `ruleVersions` in `test:p2`, `RuleVersionSection` in `test:p5` |

---

### Task 1: An object as outcome gives valid Turtle

**Files:** Modify `src/utils/ttlGenerator.js` (inputs and outputs in `generateDmnSection`). Test: `src/utils/ttlGenerator.dmn.test.js`.

- [x] **Step 1: Write the failing tests**, with a `dmnData` whose last test result holds the output `{ status: 'INDICATIEF', zegt: 'a "b"' }`, one with `[1, 2]`, and one with `12.5`:
  - `an object output is written as a JSON string`: the TTL contains `schema:value "{\"status\":\"INDICATIEF\",\"zegt\":\"a \\\"b\\\"\"}" ;` and not `[object Object]`
  - `an array output is written as a JSON string`: `schema:value "[1,2]" ;`
  - `a number output stays a number`: `schema:value 12.5 ;`
- [x] **Step 2: Run** `npm run test:generator`. Expected: the first two fail, the third passes.
- [x] **Step 3: Implement** `turtleValue(value) -> string` in `ttlGenerator.js`: strings as now; objects and arrays as `"${escapeTTLString(JSON.stringify(value))}"`; anything else unchanged. Use it for inputs and outputs.
- [x] **Step 4: Run** `npm run test:generator`. Expected: all pass.
- [x] **Step 5: Commit** `fix(dmn): write an object as outcome as valid Turtle`.

### Task 2: The version list as data

**Files:** Create `src/utils/ruleVersions.js`, `src/utils/ruleVersions.test.js`. Modify `package.json`.

**Interfaces, produces:**

```js
// RuleVersion: { number, deploymentId, decisionKey, issued, notes, example, previous }
//   issued: 'YYYY-MM-DD'; example: boolean; previous: number string or null
// RuleVersionList: { current: string|null, versions: RuleVersion[] }
EMPTY_RULE_VERSIONS; // { current: null, versions: [], notes: '', example: false }
readVersionTag(dmnXml); // -> string | null, trimmed
ownRuleVersion(dmnData, state); // -> { number, deploymentId, decisionKey, tenant, notes, example } | null
mergeRuleVersions(list, own, today); // -> RuleVersionList; throws Error with a message for the user
```

`ownRuleVersion` gives, for an uploaded DMN, the tag with the deployment on `dmnData`; for an imported DMN, the record of `state.current`; without a DMN or a number, `null`. `notes` and `example` always come from `state`.

- [x] **Step 1: Write the failing tests**
  - `readVersionTag`: `2026.2` from the root decision, with `camunda` bound to `http://camunda.org/schema/1.0/dmn`; a tag on a required decision only gives `null`; no tag gives `null`; invalid XML gives `null`
  - `ownRuleVersion`: the three cases above, and `tenant` is `'TestOnly'` when `dmnData.deploymentTenant` is
  - `mergeRuleVersions`, first version: list empty, own `2026.1`/`dep-1`, today `2027-01-10` → current `2026.1`, one version, `issued: '2027-01-10'`, `previous: null`
  - second version: own `2026.2`/`dep-2` → current `2026.2`, two versions, `previous: '2026.1'`, and the record of `2026.1` deep-equals what it was
  - same number, same deployment: `issued` and `previous` stay, `notes` and `example` are replaced
  - an older number again: own `2026.1`/`dep-1` on a list with current `2026.2` → current `2026.1`, `previous` of `2026.1` still `null`, of `2026.2` still `'2026.1'`
  - same number, other deployment: throws `Version 2026.1 is already published with another deployment. Import its .ttl to publish it again, or give the DMN a new version number.`
  - no deployment id: throws `Deploy the DMN before you publish version 2026.1.`
  - with a tenant: throws `Version 2026.1 is a temporary test deployment. Sign in as an author and deploy it again.`
  - number `20 26`: throws `The version number "20 26" in the DMN is not valid.`
- [x] **Step 2: Run** `npx vitest run ruleVersions`. Expected: fails, module missing.
- [x] **Step 3: Implement**, using `extractPrimaryDecisionKey` for the entry decision. Add `ruleVersions` to `test:p2` and `test:p2:watch`.
- [x] **Step 4: Run** `npm run test:p2`. Expected: all pass, `phaseScripts` included.
- [x] **Step 5: Commit** `feat(versions): read and merge the versions of published rules`.

### Task 3: Write and read the list

**Files:** Modify `ruleVersions.js`, `ttlGenerator.js`, `parseTTL.enhanced.js`, `importHandler.js` (`parseTTL`). Test: `ruleVersions.test.js`, `ttlGenerator.versions.test.js` (new), `parseTTL.roundtrip.test.js`.

**Interfaces, produces:**

```js
versionPredicates(serviceUri, list); // -> the dcat:has… lines for the service, one object per line
versionBlocks(serviceUri, list); // -> one block per version, current first
splitRuleVersions(ttl); // -> { ttl: the file without version blocks, list }
```

The generator's state gains `ruleVersionList` (a `RuleVersionList`, or absent). `parseTTL()` gains `ruleVersions: { ...list, notes, example }`, with notes and example of the current version.

- [x] **Step 1: Write the failing tests**
  - Generator, list with 2026.2 (current) and 2026.1: contains the `adms` prefix once, `dcat:hasCurrentVersion <https://regels.overheid.nl/services/svc/versions/2026.2> ;`, two `dcat:hasVersion` lines, and per version a block with every property from the constraints; the block of 2026.1 has no `dcat:previousVersion`
  - Generator, `ruleVersionList` absent, or export 0.3.2: output equals the output without the field, byte for byte
  - Round trip: parse of the generated TTL gives the same list; notes `Zegt "a";\nregel 2.` come back exactly
  - The version blocks do not land in `importedDmnBlocks`, also when they directly follow the DMN section, and the service's title, description and identifier are unchanged
  - A file without versions gives `{ current: null, versions: [], notes: '', example: false }`
- [x] **Step 2: Run** `npm run test:generator` and `npm run test:roundtrip`. Expected: the new tests fail.
- [x] **Step 3: Implement.** Service predicates go just before the closing of the service statement; the blocks get a section `Rule Versions` after the service section. `parseTTLEnhanced` calls `splitRuleVersions` first and parses what is left, so its line parser never sees a version block.
- [x] **Step 4: Run** both scripts. Expected: all pass, the existing snapshots unchanged.
- [x] **Step 5: Commit** `feat(versions): write the version list to the .ttl and read it back`.

### Task 4: The fields on the DMN tab

**Files:** Create `src/components/tabs/RuleVersionSection.jsx` and `.test.jsx`. Modify `DMNTab.jsx`, `useEditorState.js`, `importHandler.js` (`applyImportedData`), `App.jsx`, `package.json`. Test also: `useEditorState.test.js`, `importHandler.test.js`, `DMNTab.lifecycle.test.jsx`.

**Interfaces:**

- Consumes: `EMPTY_RULE_VERSIONS`, `ownRuleVersion`, `mergeRuleVersions`.
- Produces: editor state `ruleVersions`, `setRuleVersions`; `dmnData.deploymentTenant` (string or `null`, also in `EMPTY_DMN_DATA`); `<RuleVersionSection own ruleVersions setRuleVersions />`.

- [x] **Step 1: Write the failing tests**
  - The section shows nothing when `own` is `null`
  - With 2026.2 it shows `Version 2026.2`, a text area `What changed` and a checkbox `Example, not for real use`; both write to `setRuleVersions`
  - Earlier versions are listed with number and date, read only
  - The section shows on the normal DMN tab and on the `DMN Data Imported` notice
  - `Clear Imported DMN Data` leaves `ruleVersions` as it is; Clear All resets it to `EMPTY_RULE_VERSIONS`
  - Importing a file sets `ruleVersions`; importing one without versions resets it
  - A signed-out deployment stores `deploymentTenant: 'TestOnly'`, an author's stores `null`
- [x] **Step 2: Run** `npm run test:p3`, `npm run test:p5`, `npm run test:p6` and `npm run test:roundtrip`. Expected: the new tests fail.
- [x] **Step 3: Implement.** In `App.jsx`, `buildStateForTTL` adds `ruleVersionList`: the merge of the imported list with the own version, so preview and download show it. When there is no own version, or the merge throws (not deployed yet, for example), it is left out.
- [x] **Step 4: Run** the same four scripts and `npm run test:app`. Expected: all pass.
- [x] **Step 5: Commit** `feat(versions): show the version of the rules on the DMN tab`.

### Task 5: Check against the dataset before publishing

**Files:** Modify `ruleVersions.js`, `App.jsx` (`handlePublish`). Test: `ruleVersions.test.js`, `App.publish.test.jsx`.

**Interfaces, produces:** `fetchRuleVersions(config, serviceUri) -> Promise<RuleVersionList>`. It posts to `/v1/triplydb/query` with the endpoint of `buildDatasetSparqlUrl(config)`, as `serviceCatalogHelper.js` does. It throws when there is no endpoint, on an HTTP error, on an unusable answer, and when a version misses its number, deployment id or key. A service without versions gives an empty list.

- [x] **Step 1: Write the failing tests**
  - `fetchRuleVersions`: two versions from bindings; an empty answer; each of the four errors
  - Publishing 2026.2 with 2026.1 in the dataset sends a TTL with both versions, also when the imported file had no list
  - After a successful publish the editor state holds the published list, so a download has it too
  - Each error of `mergeRuleVersions` shows in the dialog, and `publishToTriplyDB` is not called. Include the test deployment of which the user signed in later
  - Dataset has a list, DMN has no tag: stops with `This service has published versions, but the DMN has no version number. Publishing would remove the list.`
  - Own version with the 0.3.2 export: stops with `Versions can only be published with CPRMV 0.4.1.`
  - List unreadable, and the form or the imported file holds a version: stops with `The published versions could not be read, so nothing was published. Try again later.`
  - List unreadable, no version anywhere: publishes, and ends as a warning that contains `The published versions could not be read`
  - List empty and no version anywhere: the TTL equals today's
- [x] **Step 2: Run** `npx vitest run ruleVersions App.publish`. Expected: the new tests fail.
- [x] **Step 3: Implement** as a step `Checking published versions...` between validating and generating. The existing tests mock the new call with an empty list.
- [x] **Step 4: Run** `npm run test:app` and `npm run test:p2`. Expected: all pass.
- [x] **Step 5: Commit** `feat(versions): keep earlier versions when publishing`.

### Task 6: The whole, with PA's files

- [x] **Step 1: Run everything:** `npm run test:ci`, `npm run lint`, `npm run check-format`, `npm run build`. Expected: all pass, coverage thresholds met. Tests run on their own; lint, format and build can run together.
- [x] **Step 2: A temporary test** (not committed) imports PA's `publications/2026.1/pa-prognose-2026.ttl` and exports it. Expected: the same output as `origin/acc` gives.
- [x] **Step 3: Validate a generated file with two versions** through the Linked Data Explorer on `localhost:3001`, with the request `src/utils/shaclHelper.js` makes. Expected: no errors that the same file without versions does not have. If it does not run, ask the user to start it.
- [x] **Step 4: Ask the user to look** at the DMN tab with a tagged DMN, and at the preview.
- [x] **Step 5: One fresh reviewer** for the whole branch, with the Review Focus above. Fix what matters.
- [ ] **Step 6: Push and open the pull request** to `acc`, after the user's yes. The user merges.

## Deviations

Agreed with the user while building:

- A DMN without a version tag shows a line on the DMN tab on how to add one.

From building and from the review at the end:

- The check before publishing is its own file, `src/utils/publishRuleVersions.js`.
- Uploading a DMN over another one clears the deployment and test result of the old file.
- The notes and the example mark are kept per version number (`draft` in the state). Clearing the imported DMN keeps them for that number only, so a new version starts empty.
- A version always names the decision that has the version tag, not the one chosen to evaluate.
- A published list that is damaged, or that stands in two graphs, stops every publish of that service, with its own message.
- "Clear Imported DMN Data" also empties the DMN tab, so a file from before the import does not come back.

Left as it is, because nothing is lost by it:

- The message says "the DMN has no version number" when there is no DMN at all.
- A version number with a character that is not allowed is refused at publishing; the DMN tab does not say so earlier.
- When the publish target could not be loaded at the start, versions can only be published after a reload of the page.
- A version statement edited by hand into another layout can be read as incomplete. The list in the dataset is leading.
