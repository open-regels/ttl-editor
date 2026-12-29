# PLAN: from "TTL editor" to a CPSV editor that follows CPRMV

Status: **draft for discussion**, 17 December 2026. Updated 18 December 2026 with the
review of the phase 1 prototype (section 5, P1–P5), 21 December 2026 with P6–P8, and
28 December 2026 with the service model repository (6.4, D4, D11, D13).
Phases 0 to 6, and the first batch of phase 7, are on `feat/cpsv-v2` (pull request #337); the phases are stacked there and
merged into `acc` together, later.

Inputs:

- the review feedback on `acc.cpsv.open-regels.nl`, December 2026;
- an inventory of this repository at v2026.12.4;
- CPRMV 0.4.4: `../cprmv/rdf/0.4.4/cprmv.ttl`, `cprmv.shacl.ttl`, `cprmvmethods.ttl`,
  `serve_api/`, `ROADMAP.md`, and the governance-layering design;
- the PRA: `../pra/docs/PLAN.md` and `../pra/docs/cprmv-service-register-proposal.md`;
- CPSV-AP 3.2.0;
- the TOOI TOP list (`https://identifier.overheid.nl/tooi/def/thes/top`);
- the generated docs at `iou-architectuur.open-regels.nl/cpsv-editor/`, which are partly
  out of date (see section 2.4).

---

## 0. In one paragraph

A service description is mostly references, plus a few facts about the service itself:

- **References to things that already exist:** the competent organisation, the thematic
  areas, and a fair number of published CPRMV rulesets (legal sources, decision models,
  process models, explanations, Q&A models, bindings).
- **Facts that belong only to this service:** an identifier, a name, a short description,
  keywords, the channels it is delivered through, and the outputs it produces.

The current editor lets users re-type, and so change, information that other registries
own: the organisation, the legal metadata, single rules, parameters, vendors and DMN
metadata. It also emits about 20 `cprmv:` terms that CPRMV does not define, and a `ronl:`
namespace with no published vocabulary.

The new editor:

- **edits** only the CPSV-AP facts about the service;
- **attaches** published rulesets by reference, sorted by USM process and echelon;
- **shows** what those rulesets contain, read-only;
- **publishes a new ruleset** where no other tool does, through a publisher module for its
  CPRMV publication method (4.7), and links to the existing tool where there is one;
- **builds a service model package**: the service description together with the
  organisation's description (read-only, from the official register, plus a logo), the
  rulesets the service owns, and references to the rulesets of other services;
- **publishes** the service description (a `cpsv:PublicService`) as an entry in the
  organisation's service catalog. The catalog is a `cprmv:ServiceCatalog` ruleset, and
  every publish makes a new, immutable version of it. The service register is the
  repository that holds those catalog versions.

CPRMV 0.4.4 is leading. Anything it lacks is written down as a proposal for CPRMV. The
editor does not invent it on its own.

---

## 1. Why this change: the case for the colleague

1. **One owner for each fact.** Organisation data belongs to ROO/TOOI. A ruleset's metadata
   belongs to its publication. A vendor belongs to the CPRMV instruments catalogue. When
   the CPSV editor lets users edit these, every service description holds its own copy,
   and the copies drift apart. The editor today can set a different title on a published
   BWB ruleset, and that title is wrong the moment it is saved.
2. **The output must validate against the standard it claims.** Today the editor:
   - pins `cprmv` to the **0.4.1** namespace;
   - emits these `cprmv:` terms, which no CPRMV version defines:
     - `TemporalRule`, `ParameterWaarde`, `Dataset`, `DecisionRule`
     - `confidenceLevel`, `rulesetId`, `implements`, `situatie`, `norm`, `ruleIdPath`
     - `hasDecisionModel`, `deploymentId`, `deployedAt`, `implementedBy`, `lastTested`,
       `testStatus`
     - `ruleType`, `confidence`, `note`, `decisionTable`, `rulesetType`
     - `sourceQuote` (0.4.4 spells it `sourcequote`)
   - emits `ronl:` terms under `https://regels.overheid.nl/ontology#`, which no vocabulary
     defines. `examples/ronl.ttl` uses `…/termen/`, and even that file does not define
     `VendorService`, `validation*`, `certification*`, `accessType` or `basedOn`.

   A registry, the PRA or the CPRMV API cannot rely on such output.

3. **The PRA already works the CPRMV way and needs what this editor should produce.**
   - It classifies services by the TOOI TOP list. The editor's free-text "OWMS" field
     cannot give it that.
   - It needs a TOOI organisation IRI, which it does not have today.
   - It needs explanations and a decision model per service. The PRA's
     `cprmv-service-register-proposal.md` asks CPRMV for exactly the service register this
     editor should be feeding.
4. **Simpler for users.** Ten tabs become four. Most of what a user does is choose from
   governed lists (organisation, theme, rulesets, channel types), not type URIs.
5. **Honest publishing.** A published version is never overwritten. Today a republish
   replaces the TriplyDB graph in place. CPRMV's model is that a ruleset version is fixed
   once published, and a change means publishing a new version.

---

## 2. Where the editor is today (v2026.12.4)

### 2.1 Tabs and what they emit

| Tab                      | Edits                                                                                                                                                                      | Emits                                               | Verdict                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------- |
| Service                  | identifier, title, description, thematic area (free URI), "government level" (`cv:sector`), keywords (one comma string), language (nl/en), cost, output, required services | `cpsv:PublicService` + `cv:Cost`, `cv:Output`       | **Keep, reshape**                                                 |
| Organization             | id, name, homepage, spatial, logo, **and the DMN validation fields**                                                                                                       | `cv:PublicOrganisation`, `ronl:validation*`         | **Remove** (organisation comes from ROO/TOOI)                     |
| Legal                    | BWB id, version, title, description, analysis, method                                                                                                                      | `eli:LegalResource`                                 | **Remove** (it is a ruleset reference)                            |
| Rules                    | temporal rules                                                                                                                                                             | `cpsv:Rule, cprmv:TemporalRule`                     | **Remove** (no single rules)                                      |
| Parameters               | parameter values                                                                                                                                                           | `cprmv:ParameterWaarde`                             | **Remove** (they live in rulesets; shown read-only)               |
| Policy (CPRMV)           | flat rules imported from a saved JSON file of the CPRMV API                                                                                                                | `cprmv:RuleSet` + `cprmv:Rule` with non-0.4.4 terms | **Replace** with a live reference                                 |
| DMN                      | upload, validate, deploy to Operaton, test, extract rules                                                                                                                  | `cprmv:DecisionModel` + many non-0.4.4 terms        | **Becomes the Operaton publisher module** (4.7); test moves (D10) |
| Concepts                 | labels for DMN inputs and outputs                                                                                                                                          | `skos:Concept` in `…/schemes/dmn-variables`         | **Becomes read-only insight**                                     |
| Vendor (+ iKnow mapping) | vendor service, certification                                                                                                                                              | `ronl:VendorService`                                | **Remove** (instruments catalogue)                                |
| Changelog                | release notes, roadmap                                                                                                                                                     | none                                                | **Move** to an "About" entry                                      |

### 2.2 Technical facts that shape the plan

- **The TTL parser does string matching line by line** (`src/parseTTL.enhanced.js`, 870
  lines). It uses no RDF library. The generator (`src/utils/ttlGenerator.js`, 1657 lines)
  builds strings. Both are the main source of fragility, and both go.
- **The editor never calls the CPRMV API.** The Policy tab imports a JSON file that the
  user saved by hand.
- **Publishing** sends the TTL to TriplyDB through the LDE backend (`/v1/triplydb/publish`).
  It needs the Keycloak realm role `lde-author`. It writes a stable graph per service,
  which is **overwritten** on every republish.
- **Known bugs** that disappear with the rewrite:
  - The service's `cv:hasLegalResource` always points at `wetten.overheid.nl/{id}`, also
    for CVDR ids, so it does not match the legal resource's own IRI.
  - DMN outputs are written as `cpsv:Output cpsv:produces <dmn>`, which is the wrong
    direction.
  - `dcat:keyword` is one literal holding all keywords.
  - `cv:currency` is a literal, not a code.
  - `cv:sector` is used for government level. In CPSV-AP, sector is the EU data theme.
- **Size:** 87 Vitest files and 5 Playwright specs. Most of them test tabs that this plan
  removes.

### 2.3 Ideas in `ronl:` worth keeping, and where they go

| `ronl:` idea                                                                                                      | Where it goes                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AnalysisConcept` and `MethodConcept` lists (JAS, FLINT, ALEF, Blueriq, iKnow, OpenFisca, …)                      | CPRMV instruments catalogue (`/methods`). The ones still missing there are proposed to CPRMV as methods.                                                                                                                                      |
| `SpecificationTypeConcept` (FunctioneelOntwerp, Werkinstructie, Communicatiemiddel, UXDesign, Kwaliteitseisen, …) | Useful. These are natural-echelon rulesets and explanatory content. Propose them as method kinds or ruleset kinds in CPRMV, and use them to group the Rulesets tab.                                                                           |
| The JAS classes (Rechtssubject, Rechtsfeit, Voorwaarde, Afleidingsregel, ParameterWaarde, …)                      | The semantic echelon. Show them read-only in Insight when an analysis ruleset (`cprmvmethods:jas`) is attached.                                                                                                                               |
| `validationStatus` / `validatedBy` and `certificationStatus` / `certifiedBy` (governance)                         | A real need, but it is a fact about a **ruleset publication**, not about the service. Propose a governance or attestation pattern to CPRMV (see `ROADMAP` 0.4.5: rulesets signed by the competent authority). Not in the service description. |
| `accessType` (fair-use / iam-required)                                                                            | A property of a **channel** (an API channel needs IAM). Keep it on `cv:Channel` (section 5).                                                                                                                                                  |
| `confidenceLevel`                                                                                                 | Drop.                                                                                                                                                                                                                                         |

### 2.4 Documentation drift

The generated docs at `iou-architectuur.open-regels.nl/cpsv-editor/`:

- name CPRMV 0.4.1 and "editor version 1.10.x";
- disagree between their two architecture pages;
- list a `cv:hasOutput` that CPSV-AP does not have.

They are rewritten as part of phase 9, not patched before then.

---

## 3. Principles

1. **CPRMV 0.4.4 is leading.** Every term the editor emits is one of these:
   - (a) in CPRMV 0.4.4;
   - (b) in CPSV-AP 3.2.0, DCT, DCAT, SKOS or PROV-O;
   - (c) a **named proposal** for CPRMV, in a separate, clearly marked namespace (section
     6.1), so the file still validates against the 0.4.4 core SHACL.
2. **Reference, don't copy.** A published ruleset is cited by its CPRMV id. Its title,
   method, validity and contents are read from the CPRMV API and shown, never stored as
   editable fields. The one copy the editor makes is the organisation's description in the
   package (4.1, 6.3): read-only, taken from the official register, so that consumers such
   as the PRA need not look it up every time.
3. **Published means fixed.**
   - A published catalog version cannot be changed or retracted, only invalidated.
   - The metadata of an unpublished ruleset that the editor helps to create can be edited
     until it is published.
   - Before the execution process can deliver the service, every ruleset attached to it
     must be published.
4. **One valid version per ruleset per reference date.** A service description must never
   follow two versions of the same ruleset lineage that are valid on the same date
   (_peildatum_). The editor validates this.
5. **Following a ruleset means depending on it.**
   - When you attach a ruleset that `cprmv:isBasedOn` other rulesets, they come along as
     dependencies, shown and not edited. Example: the AOW age decision model brings its
     legal source.
   - If a dependency is the output of another service (`cprmv:isOutputOf`), that service
     becomes a `dct:requires` of this one, **derived, not typed in**. A required service
     with no ruleset between the two, such as an earlier service whose decision is a
     precondition, is added by hand (4.1).
   - **Reuse is followed as it is, or through a local variant: the author chooses.** A
     local variant is a ruleset of this service that `cprmv:isBasedOn` the original,
     **even when it is not altered**. The competent authority that reuses it is then
     responsible for it, so the variant is produced by this service's contract management
     process and followed by its other processes. Under CPRMV's definition of `isBasedOn`, a
     variant with the same method implicitly contains all the original's rules, so an
     unaltered variant copies no rules. Followed as it is, the ruleset stays its owner's:
     this service follows it, or an output conforms to it, and never produces it.
   - Which organisation may impose rules on another is not information the editor has, so
     it does not decide. It proposes: a ruleset at the natural echelon (a law, a regulation:
     BWB, CVDR, FMX4) is followed as it is by default, any other becomes a local variant by
     default. The editor makes no exception for a Dutch register by name. (Changed on
     29 December 2026, with the user: until then reuse always meant a local variant.)
6. **Organisation, theme and channel type come from governed lists.** These are TOOI/ROO
   for organisations, the TOOI TOP list for themes, and the Europass channel types.
7. **No sign-in to draft.**
   - Drafting, importing, previewing and downloading work anonymously, with the draft
     kept in the browser.
   - Only publishing needs an identity, because publishing is acting for the competent
     authority.
8. **Three levels, each with its own CPRMV home** (section 6.2):

   | Level                   | Is                                                                                     | CPRMV analogy                                                                    |
   | ----------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
   | **Service description** | one `cpsv:PublicService`, plain CPSV-AP: what this editor edits                        | a `cprmv:Rule`: one entry                                                        |
   | **Service catalog**     | a `cprmv:ServiceCatalog` whose parts are the service descriptions of one organisation  | a `cprmv:RuleSet`, versioned: `cprmv:id`, `validFrom`, `hasMethod`, `isOutputOf` |
   | **Service register**    | the repository that holds the catalog versions. Usually one catalog, in many versions. | the store a CPRMV method reads, like the rules registry                          |

   No new `cprmv:Service` class is needed. CPSV-AP already has `cpsv:PublicService`, and
   CPRMV already has `cprmv:ServiceCatalog` and the method kind `cprmv:ServiceRegister`.

9. **The editor makes a package, not a file.** What a user builds, previews, downloads and
   publishes is the service model package of 6.3. The service description is one file in
   it.
10. **The CPSV editor is not a CPOV editor.** Organisation information comes from official
    sources (in the Netherlands, ROO) and stays read-only. The logo is the exception,
    because ROO does not provide one and channels need it (4.1).

---

## 4. The new editor: four tabs and a publish step

```
┌ CPSV editor ─ Subsidie thuisbatterij (Provincie Flevoland) ─ draft v3 ─────── [About] ┐
│  Service │ Rulesets │ Channels │ Insight                       [Check] [Publish…]     │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

### 4.1 Service

- **Organisation:** a search field backed by the CPRMV API's ROO method. Until that API
  has a search, the search runs on TOOI, and the description comes from its `roo-uri`
  method (phases 3 and 4). A choice stores
  the **TOOI IRI** (for example `https://identifier.overheid.nl/tooi/id/provincie/pv24`).
  - The organisation's description is taken from ROO and shown **read-only**: name, type,
    homepage, and whatever else ROO provides. The package gets it as a CPOV
    `cv:PublicOrganisation` (`organisation.ttl`, 6.3). Fields ROO provides beyond CPOV are
    kept when they could be relevant to a consumer.
  - The **government level is derived** from the TOOI organisation type (gemeente,
    provincie, waterschap, ministerie, other public body). It is never asked for.
  - The **geographic jurisdiction** (`cv:spatial`, which the current editor lets users
    type) is derived from the organisation: the country from the register, and the
    organisation's territory where the register gives it.
  - **Other countries:** ROO serves Dutch organisations only. CPRMV 0.4.4 already has the
    method kind `cprmv:OrganisationRegister`, so a register for another jurisdiction is
    one more method of that kind. The editor asks which register only once there is more
    than one.
  - **Logo:** ROO has none, yet channels (the PRA among them) need one. The user enters a
    link to the organisation's logo; the editor downloads it into the package and records
    where and when it was taken from. The editor may suggest a logo found on the
    organisation's homepage, which the user must approve. Finding it needs a server-side
    fetch (section 7). The organisation publishes its own logo about its own services, so
    using it this way is in line with how it is already published on the web.
  - **Which organisations a user may choose:** the current editor has no per-organisation
    authorisation (only the Keycloak role `lde-author`). Until it has (D12), any
    organisation can be chosen. Once it has, a user who works for one competent authority
    gets only that one, or at least a prominent warning when choosing another.
  - The Organization tab disappears.
- **Identifier, title, short description:** one value per language (`rdf:langString`).
  These are the only free-text fields that matter.
- **Thematic area:** a multi-select from the TOOI TOP list, loaded from the TOOI resolver
  (Turtle): 16 top concepts as groups that start collapsed. Choosing a top concept opens its
  group, so a narrower concept can be chosen too. This is the same list the PRA uses
  (`../pra/scripts/gen-taxonomies.mjs`). OWMS is not offered.
- **Keywords:** a chip input, so each keyword is its own `dcat:keyword` literal with a
  language. The PRA catalogue search should use them (PRA follow-up).
- **Service IRI:** shown, not typed. The pattern is open decision D1.
- **Removed:**
  - **Cost.** It is dropped until a useful cost model is worked out. One amount cannot
    describe real fees.
  - **Language.** It moves to the rulesets (section 4.2). The service's languages are
    derived.
- **Required services** (`dct:requires`), as v1 has them, context only: the order in which
  services run is the BPMN's.
  - Most are **derived** (principle 5), shown read-only with the rulesets that cause them.
  - One with no ruleset between the two services is **added by hand**: picked from the
    organisation's catalog, or pasted as an IRI. A derived one is never also kept as
    added by hand, and the service never requires itself.

### 4.2 Rulesets (the one overview)

This tab replaces Legal, Rules, Parameters, Policy, DMN and Vendor.

- **Add a ruleset:**
  1. Search the rules registry, or paste a CPRMV id, a juriconnect reference or an ELI.
     The API's `/ref` endpoint turns a reference into an id. Until the registry has a
     search (section 7, item 7), the editor looks up an id or a reference (phase 4).
  2. Choose which **USM process** it belongs to:
     - Contract management
     - Execution (the usual case)
     - Support (Incident, Change and Risk bundled, as the feedback allows)
  3. Done. Title, method, instrument and vendor, echelon, language, validity and
     `isBasedOn` dependencies are **fetched**, not entered.
- **The overview** shows a matrix of **echelon × USM process**. The echelons are Natural,
  Semantic, Ontologic, Logic, Operable and Support, and come from the method's
  `cprmv:methodKind` and `refinesTowards`. The matrix gives one place to see coverage:
  "execution has a logic-echelon decision model but no explanation", or "the decision
  model's legal source is not attached".
- **Each ruleset row shows:**
  - its kind (decision model, process model, legal source, explanation, Q&A model,
    binding, analysis, …);
  - its instrument from the instruments catalogue, and whether this organisation supports
    it;
  - its language and validity;
  - its published or draft status;
  - its dependencies (a tree, from `isBasedOn`).
- **Versions of a ruleset.** A new version of a ruleset is a new CPRMV ruleset of the
  same lineage: its own id (`{lineage}_{date}_{index}`) and `cprmv:validFrom`. The earlier
  versions stay published and fetchable. The service follows the version valid on the
  reference date (principle 4), and moving to a new version is a change to the service
  description, so a new catalog version. The list of versions is therefore the
  registry's, not the service description's: the CPRMV API lists a lineage's versions
  (section 7, item 7).
  - **What v1 does since #339** (December 2026): the service description carries
    `dcat:hasVersion` and `dcat:hasCurrentVersion`, and each version is a `dcat:Resource`
    with its number (the DMN's `camunda:versionTag`), date, notes, status (`adms:`),
    previous version, decision key and deployment id. The Persoonlijke Assistent
    (`open-regels/pa`) follows those versions, and lets a user look back at an earlier
    one.
  - **In v2** the same facts have a home elsewhere: the version, its date and the decision
    key are in the ruleset's id and `validFrom` (with the key-based id of section 7, item
    10); the previous version is the lineage; the deployment, the notes and the status
    belong to the publisher module and its tool (4.7). How a `versionTag` maps onto
    `{date}_{index}` is to be settled with CPRMV, together with item 10.
  - **Until the PA reads versions from CPRMV**, v1 keeps writing them, as it does now
    (section 7, PA).
- **Language** is a property of each ruleset. A multilingual service attaches, for
  example, a Dutch and an English explanation. The service's `dct:language` is derived
  from them.
- **Reuse of a ruleset produced by another service** (principle 5):
  - Attaching it, to any process, creates a **local variant** when the author chooses so:
    a ruleset of this service that `cprmv:isBasedOn` the original, even if its content is
    identical. Otherwise the original is followed as it is (principle 5, with its default).
  - The variant is produced by this service's contract management process: the reusing
    competent authority is responsible for it. The other processes follow the variant.
  - The variant is published by its own instrument, or by the editor as part of the
    service (next point).
  - The dependency on the original is explicit, and so is the dependency on the service
    that produced it (`dct:requires`).
- **A ruleset that does not exist yet** (contract management):
  1. Pick the instrument to create it with, from the catalogue.
  2. The editor opens or links to that tool.
  3. If there is no tool that publishes it, a **publisher module** of the editor does
     (4.7): for a DMN, upload it and publish it to an Operaton the editor can reach. The
     publication mints the ruleset's CPRMV id, which the service then references.
  4. Until then the ruleset is listed as a **draft**, and its metadata can be edited.
- **Not here:**
  - single rules;
  - DMN testing and evaluation (they belong to the LDE);
  - editing a published ruleset's metadata.

### 4.3 Channels

- **Per USM process,** add channels (`cv:Channel`):
  - type, from the Europass channel types;
  - description;
  - for a desk: address and opening hours;
  - for web: URL;
  - for phone: number;
  - for an API: base URL and access type (open or IAM).
  - the details go on the channel's `cv:ContactPoint` (D5).
- **The PRA is a built-in channel type.** Choosing it checks that the execution process
  has:
  - a decision model;
  - an explanation ruleset in each offered language;
  - optionally, a Q&A model and a binding.

  Anything missing is shown as a to-do.

- **A Persoonlijke Assistent (PA) is a channel type too, different from the PRA.** The PRA
  runs on the user's device and lets the user search and switch between services. A PA is
  a hosted web service for **one** service, so the user cannot change its topic.
  `open-regels/pa` is such a web service, for the income tax example the PRA also uses.
  - A generic PA would be **generated and deployed from a single service description**,
    with the rulesets it follows. That is not part of the CPSV editor: it is a **channel
    publisher module** (4.7), which takes the service model package and returns the PA's
    address. The editor writes that address on the channel.
  - Its readiness check is the PRA's (a decision model, an explanation per language),
    plus the published versions of the rules, which a PA follows (4.2, "Versions of a
    ruleset").

### 4.4 Insight (read-only)

This view reads from the attached rulesets through the CPRMV API. It shows:

- **rules per ruleset,** with the legal source text next to it. Where a rule
  `cprmv:isBasedOn` a rule in another ruleset (the decision model's `recht-op-subsidie` on
  the regulation's `Artikel 10.`), that link is shown per rule. Many published rulesets do
  not state these links yet; such rules are marked "no source given" rather than guessed;
- **parameters** (inputs, outputs, fixed values) across all rulesets, grouped by process.
  Rules connect through shared parameters, and a process model names its decision models
  directly;
- **concepts** used by those parameters, with their SKOS labels;
- **binding rulesets** that say two parameters with different names mean the same concept
  (ontologic echelon). This links to the LDE chain composer;
- **conflicts:**
  - two versions of one ruleset lineage valid on the same date;
  - a parameter with no source;
  - a concept defined twice with no binding.

A "change this" link always points to the instrument that owns the ruleset, never to an
edit field here.

### 4.5 Check and Publish

- **Check:**
  - SHACL: the CPRMV 0.4.4 core shapes, the CPSV-AP 3.2.0 shapes, and the editor's own
    shape for the proposals;
  - principle 4 (one version per date);
  - principle 3 (only published rulesets in execution, before release);
  - PRA channel readiness.
- **Publish** writes to the **service model repository** (6.4, decisions D4 and D13): a
  git repository that is the ground truth. The CPRMV API reads it through a `git` method
  (section 7, item 8), and the Linked Data Explorer may index it, so TriplyDB becomes an
  index that can be rebuilt from the repository instead of a second source (D14). Publish:
  1. Creates a new, immutable **version of the organisation's service catalog**, with
     `cprmv:validFrom` and `cprmv:publishedOn`. It holds the new description of this
     service and the unchanged descriptions of the organisation's other services.
  2. Creates a new **version of this service's description**, with an id of its own (D11).
  3. Draft rulesets owned by this service are published with it.
  4. Does so as a **pull request** (D7): merging it publishes.
  5. A catalog version can later be **invalidated** (D6), never edited or deleted.
- **Signing in to publish** is a git identity. For now, a fine-grained GitHub token for the
  repository is pasted in the editor and kept only while the page is open. Later, in the
  IOU, the Keycloak sign-in with Keycloak brokering access to the IOU's git host; outside
  the IOU, a GitHub sign-in from the editor, which needs a small token-exchange endpoint
  and a GitHub App.
- **Opening from the repository.** Next to opening a downloaded package, the editor lists
  the services of the repository, as the CPRMV API lists them for today (`/services`, the
  register `git-service-repository`), and opens the package of a service's latest
  description version (`/raw/PS_{organisation code}_{service}`). Publish then adds the next
  version. Reading needs no token. The header names the version the draft started from.
- **Withdrawing a service** needs no special term: the next catalog version leaves it out,
  and the service stays visible in the versions that did include it.
- **Fetching the result.** From then on the CPRMV API can return:
  - a catalog version, whole;
  - one service description inside it, as a rule path:
    `/rules/{catalog id},{service id}` (D11);
  - every attached ruleset on its own;
  - a **service model package** (zip), as in 6.3. See section 7 for what CPRMV needs for
    this.
- **Changelog** moves behind **About**, together with the version and build info.

### 4.6 The package panel

Next to the tabs, the editor shows the **whole package**, not only the service
description: a file tree (6.3) with a preview of the selected file. Every file follows
the draft as it is edited. **Download** gives the package as a zip, built in the browser
(`fflate`). An option chooses how much of the other services' rulesets to include
(6.3).

### 4.7 Ruleset publisher modules

Rulesets are published by their own tools, and the editor references what they publish.
For some there is no established tool yet, a DMN decision model above all. In the IOU, the
user then wants to upload the DMN, publish it in the IOU's Operaton (and so in the Linked
Data Explorer), and get back the identifier the service can reference. The editor offers
that through **publisher modules**: just as the CPRMV API has a method module per method,
the editor has a publisher module per kind of CPRMV publication method.

- **Which methods.** The editor reads the CPRMV methods (`/methods`) and follows each
  method instance's types (`a`), as the CPRMV API does. An instance is a publication
  method when a type in that chain has `cprmv:methodKind cprmv:PublicationMethod`. In
  0.4.4 such an instance combines a format with a place to fetch it from:

  | Instance                      | Format (type)            | Publication (type)                           | Publisher module                                       |
  | ----------------------------- | ------------------------ | -------------------------------------------- | ------------------------------------------------------ |
  | `repository-overheid-nl-bwb`  | `bwb`                    | `frbr-sru`                                   | a link to the existing application for BWB             |
  | `repository-overheid-nl-cvdr` | `cvdr`                   | `frbr-sru`                                   | a link to the existing application for CVDR            |
  | `dso`                         | `sttr`                   | `core-api`                                   | a link to the existing application for STTR            |
  | `operaton.open-regels.nl`     | `dmn13` (via `operaton`) | `core-web` (via `iou-operaton` → `operaton`) | **Operaton**: upload, check and publish a DMN 1.3 file |

  `operaton` itself has the method kind `ExecutionMethod`; it is a publication method
  because it is also `a cprmv-serve:core-web`, whose kind is `PublicationMethod`. Without
  that, the CPRMV API would have nothing to fetch.

- **The Operaton module**, for every instance whose chain passes through
  `cprmvmethods:iou-operaton`, Operaton as repository in an IOU environment. Publishing
  through the LDE backend is what makes it IOU-specific; an Operaton outside the IOU would
  get a module of its own, for `cprmvmethods:operaton`:
  - The instance says where its server is: `cprmv-serve:repository-publication-location-format`
    (`https://operaton.open-regels.nl/engine-rest/deployment/{deploymentid}/resources/{resourceid}/data`).
    The editor offers only the instances whose server it can actually reach.
  - It offers what the current DMN tab does to publish: **upload** a DMN file, **check**
    it (the LDE backend's `/v1/dmns/validate`) and **publish** it (`/v1/dmns/deploy`,
    through the LDE backend, as now). It links to the server's admin pages for anything
    more.
  - The publication gives the ruleset its CPRMV id, and the ruleset is attached under it.
    Today that is `iou-operaton`'s `cprmv-serve:publication-id-format`,
    `DMN1.3_{deploymentid}R{resourceid}_{date}_{index}`: two generated ids that change
    with every redeploy. The preferred form is an id built on the **decision key** the DMN
    is deployed with, as the LDE already refers to DMNs. CPRMV now gives it as
    `cprmv-serve:key-id-format`, `DMN1.3_{key}_{date}_{index}` (section 7, item 10).
  - Testing, evaluating and extracting rules stay out (D10).
- **Kept apart.** The modules are separate from the editor's tabs, in their own folder
  (`src/v2/publishers/`), each declaring the method types it serves. The tabs only ask "which
  modules can publish a ruleset of this kind" and receive an id back. In the IOU the
  editor is configured with the `open-regels.nl` methods; elsewhere, with other instances.
- **Channel publisher modules.** The same pattern, one level up: a module that publishes a
  **channel** rather than a ruleset. It takes the service model package (6.3) and returns
  the channel's address. The first candidate is a generic PA (4.3), which does not exist
  yet: today `open-regels/pa` serves a single service. Such a module lives outside the
  editor, which only offers the modules that are configured and reachable.
- **Who may publish.** Publishing a ruleset acts for the competent authority, as
  publishing a service does: it needs the identity of principle 7 (today the Keycloak role
  `lde-author`, D7). The test deploy that ACC offers to anyone stays an ACC-only aid.

---

## 5. Feedback, point by point

| #     | Feedback                                                                                                       | Plan                                                                                                                                                                                                   |
| ----- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1    | The Service tab decides how the service appears in registries worldwide                                        | 4.1 and 4.5: governed lists, Check, an immutable publish                                                                                                                                               |
| S2    | Thematic area from the TOOI TOP list, not OWMS; a TOOI IRI for the service                                     | 4.1; the service IRI is D1                                                                                                                                                                             |
| S3    | The organisation sets the government level                                                                     | 4.1 (derived from the TOOI type)                                                                                                                                                                       |
| S4    | The five USM processes, with their rules, output and channels                                                  | the process sub-services (6.2), 4.2, 4.3                                                                                                                                                               |
| S5    | `dct:requires` follows from delegation and imports; local variants                                             | principle 5, 4.2 (local variant)                                                                                                                                                                       |
| S6    | Cost is not usable                                                                                             | removed (4.1)                                                                                                                                                                                          |
| S7    | Output: a product, often a template-decision ruleset                                                           | `cv:Output` per process, with `dct:conformsTo` the template ruleset (6.2)                                                                                                                              |
| S8    | Keep keywords; the PRA should use them                                                                         | 4.1, plus a PRA follow-up                                                                                                                                                                              |
| S9    | Language belongs to the ruleset, not the service                                                               | 4.2, derived `dct:language`                                                                                                                                                                            |
| O1–O3 | Organisation from ROO/TOOI, read-only, a dropdown on Service                                                   | 4.1; the tab is removed                                                                                                                                                                                |
| R1    | One Rulesets tab, by echelon and USM process                                                                   | 4.2                                                                                                                                                                                                    |
| R2    | No editing of published metadata; draft rulesets; only published ones before execution                         | principle 3, 4.2                                                                                                                                                                                       |
| R3    | No single rules                                                                                                | 4.2 "not here"                                                                                                                                                                                         |
| R4    | A read-only insight tab; binding rulesets                                                                      | 4.4                                                                                                                                                                                                    |
| R5    | Publish = a new version that cannot be retracted; fetchable from CPRMV                                         | 4.5, 7                                                                                                                                                                                                 |
| R6    | Explanatory content in every echelon; Q&A model                                                                | explanation and Q&A are ruleset kinds (4.2, 6.1)                                                                                                                                                       |
| R7    | Channels from CPSV-AP; the PRA as a special channel                                                            | 4.3                                                                                                                                                                                                    |
| R8    | A service description ruleset plus a service model package (zip); stored in git; the LDE as index              | the description is a `cpsv:PublicService` entry in a versioned `cprmv:ServiceCatalog`; the register holds the versions (principle 8, 6.2, 6.3, 7, D4, D11); where packages are published is open (D13) |
| R9    | A derived ruleset brings its sources; one version per reference date                                           | principles 4 and 5                                                                                                                                                                                     |
| V1    | Vendors come from the CPRMV instruments catalogue; no Vendor tab                                               | 4.2; the tab is removed                                                                                                                                                                                |
| C1    | Changelog less prominent                                                                                       | 4.5 (About)                                                                                                                                                                                            |
| —     | "A description is mostly an id, a name, a short description and references to rulesets (and the organisation)" | the shape of section 6.2                                                                                                                                                                               |

Review of the phase 1 prototype, 18 December 2026:

| #   | Feedback                                                                                                                                                                        | Plan                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| P1  | The package holds a CPOV description of the organisation from ROO (read-only), plus a logo the user sets; jurisdiction follows the organisation; authorisation per organisation | principle 10, 4.1, 6.3; authorisation is D12 |
| P2  | Rulesets of other services are referenced, and included only on request; reuse means a local variant, for which the reusing authority is responsible                            | principle 5, 4.2, 6.3                        |
| P3  | Show every file of the package, not only the service description                                                                                                                | principle 9, 4.6                             |
| P4  | Publish hands the package to the IOU: the LDE first; the package's final home is not decided                                                                                    | 4.5, D13                                     |
| P5  | Show `isBasedOn` between rules, such as `recht-op-subsidie` on `Artikel 10.`                                                                                                    | 4.4                                          |

Further feedback, 21 December 2026:

| #   | Feedback                                                                                                                                                                                          | Plan                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| P6  | Rulesets with no established publication tool, such as a DMN: upload and publish it in the IOU's Operaton from the editor, through a publisher module per CPRMV publication method, kept separate | 4.7, D10, phase 4b          |
| P7  | A PA is a hosted, single-service variant of the PRA: a channel of its own, generated and published from one service description by a module outside the editor                                    | 4.3, 4.7                    |
| P8  | v1 now publishes the versions of a service's rules (#339), which the PA follows                                                                                                                   | 4.2, section 7 (PA, item 7) |

---

## 6. The resulting `service-description.ttl`

### 6.1 Namespaces, and where proposals go

| Prefix          | IRI                                                            | Status                                                                    |
| --------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `cprmv:`        | `https://standaarden.open-regels.nl/standards/cprmv/0.4.4#`    | leading                                                                   |
| `cprmvmethods:` | `https://cprmv.open-regels.nl/0.4.4/methods/`                  | instruments catalogue                                                     |
| `cpsv:`         | `http://purl.org/vocab/cpsv#`                                  | CPSV-AP (`PublicService`, `produces`)                                     |
| `cv:`           | `http://data.europa.eu/m8g/`                                   | CPSV-AP (`hasCompetentAuthority`, `thematicArea`, `Channel`, `Output`, …) |
| `cprmvp:`       | `https://standaarden.open-regels.nl/standards/cprmv/proposed#` | **proposals only** (placeholder namespace)                                |

Every term under `cprmvp:` is a proposal for a later CPRMV version. When CPRMV adopts it,
it moves into `cprmv:` and the editor follows. Nothing new goes into `cprmv:` on the
editor's own authority, and `ronl:` is not emitted at all.

The proposed terms:

- **`cprmvp:UsmProcesses`**, a SKOS scheme with the concepts:
  - `ContractManagementProcess`
  - `ExecutionProcess`
  - `SupportProcess`, with narrower `IncidentManagement`, `ChangeManagement` and
    `RiskManagement`

  CPRMV's echelon definitions already name these processes, but have no IRIs for them.

- **`cprmvp:follows`** (from a process sub-service to a `cprmv:RuleSet`): "this process
  operates under this ruleset".
  - `cpsv:follows` has the range `cpsv:Rule`, and a CPRMV ruleset is a `cv:Output`, not a
    `cpsv:Rule`.
  - Alternative: CPRMV declares how `cprmv:RuleSet` relates to `cpsv:Rule`, and the editor
    uses `cpsv:follows`. To be decided with CPRMV (D3).
- **The catalog's method.** Decided (CPRMV #113): a catalog version names
  `cprmvmethods:git-service-repository`, of kind `cprmv:ServiceRegister` and
  `cprmv:PublicationMethod`, the method that reads the service model repository of D4 (6.4).
  The editor proposed a method `cprmvmethods:cpsv-editor`; CPRMV describes the editor as a
  tool instead (`cprmvtools:cpsv-editor`, a `cprmv:Tool`), since the API never calls it.
- **`cpsv:PublicService` as a part of a `cprmv:ServiceCatalog`.** In 0.4.4 the range of
  `cprmv:hasPart` is `cprmv:Rule`, and a `cpsv:PublicService` is not a `cprmv:Rule`. The
  proposal is that CPRMV allows a `cpsv:PublicService` as a part of a `ServiceCatalog`.
  Two ways to do that:
  - declare `cpsv:PublicService` a subclass of `cprmv:Rule`; or
  - widen the range of `hasPart` for this case.

  This is a vocabulary change, not a new term. The example in 6.2 lists the services
  directly, as it should be. Until CPRMV decides, this is the **one place where the
  example is not valid against 0.4.4**. If CPRMV prefers not to change it, the fallback
  is valid today: each list item becomes a `cprmv:AcknowledgedService` (a Rule subclass
  in 0.4.4) that `cprmv:acknowledges` the service.
  A third way came out of validating the example against CPSV-AP 3.2.0: CPSV-AP itself
  makes a `cpsv:PublicService` part of a `dcat:Dataset` (`dct:isPartOf`), and CPRMV's own
  definition of a RuleSet says it is part of a `dcat:Dataset` when combined with CPSV-AP.
  So a catalog version that is also a `dcat:Dataset` could list its services with
  `dct:hasPart`, with no change to `cprmv:hasPart`.

- **Explanation kinds:** `cprmvp:QAModel` (a kind of `cprmv:Explanation`). This builds on
  the PRA proposal §2.3. The methods are decided (CPRMV #115): `cprmvmethods:pra-explanation`
  and `cprmvmethods:pra-qa`, of kind `cprmv:ExplanationMethod`, in CPRMV's method module
  `pra`. They have no publication of their own: the git method serves their rulesets.
- **Binding rulesets** at the ontologic echelon. This may need no new class: a method of
  kind `FormalisationMethod` whose `refinesTowards` is `cprmv:OntologicEchelon`. To be
  checked against CPRMV.

### 6.2 Example: Subsidie thuisbatterij, Provincie Flevoland

This example is chosen because CPRMV (`rdf/0.4.4/testdmn.ttl`) and the PRA already use it.
**The ruleset ids are placeholders** (`…_PLACEHOLDER`). The TOOI organisation code `pv24`
must be checked against ROO.

```turtle
@prefix cprmv:        <https://standaarden.open-regels.nl/standards/cprmv/0.4.4#> .
@prefix cprmvmethods: <https://cprmv.open-regels.nl/0.4.4/methods/> .
@prefix cprmvp:       <https://standaarden.open-regels.nl/standards/cprmv/proposed#> .  # PROPOSED terms
@prefix cpsv:         <http://purl.org/vocab/cpsv#> .
@prefix cv:           <http://data.europa.eu/m8g/> .
@prefix dct:          <http://purl.org/dc/terms/> .
@prefix dcat:         <http://www.w3.org/ns/dcat#> .
@prefix time:         <http://www.w3.org/2006/time#> .
@prefix xsd:          <http://www.w3.org/2001/XMLSchema#> .
@prefix top:          <https://identifier.overheid.nl/tooi/def/thes/top/> .
@prefix lang:         <http://publications.europa.eu/resource/authority/language/> .
@prefix chan:         <http://data.europa.eu/snb/com-channel/> .

# --- The service catalog of Provincie Flevoland: a CPRMV ruleset, one version of it.
#     Written by the publish step, not by hand. Immutable once published.
#     CPRMV 0.4.4 core SHACL for a RuleSet: id, validFrom, isOutputOf, hasMethod.

<https://cprmv.open-regels.nl/rules/SC_pv24_2026-03-01_1>
    a cprmv:ServiceCatalog ;                       # a RuleSet whose method is of kind cprmv:ServiceRegister
    cprmv:id "SC_pv24_2026-03-01_1" ;              # id format follows CPRMV: {source}{id}_{date}_{index}
    cprmv:hasMethod cprmvmethods:git-service-repository ;  # the service model repository (6.4)
    cprmv:isOutputOf <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/dienstencatalogus/> ;  # D11
    cprmv:validFrom "2026-03-01"^^xsd:date ;
    cprmv:publishedOn "2026-02-16"^^xsd:date ;
    cprmv:hasPart (                                # PROPOSED: a cpsv:PublicService as a part (6.1)
        <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/>
        # … the organisation's other services, unchanged from the previous version
    ) .

# --- The service description: one entry of the catalog, plain CPSV-AP.
#     This is what the editor edits, downloads and imports (plus a few derived lines, marked).

<https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/>   # IRI pattern: open decision D1
    a cpsv:PublicService ;
    dct:identifier "flevoland-thuisbatterij" ;
    dct:title "Subsidie thuisbatterij"@nl , "Home battery subsidy"@en ;
    dct:description "Subsidie voor de aanschaf van een thuisbatterij bij zonnepanelen."@nl ,
                    "Subsidy towards a home battery for households with solar panels."@en ;
    cv:hasCompetentAuthority <https://identifier.overheid.nl/tooi/id/provincie/pv24> ;  # TOOI, picked via ROO
    cv:thematicArea top:c_124eaf3a ,               # wonen    (TOOI TOP list, as the PRA uses)
                    top:c_d363776f ;               # economie
    dcat:keyword "thuisbatterij"@nl , "zonnepanelen"@nl , "energieopslag"@nl ,
                 "home battery"@en ;
    # the USM processes, as sub-services (D2). No dct:isPartOf back: in CPSV-AP 3.2.0 a
    # service is part of a dcat:Dataset only.
    dct:hasPart <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/contractbeheer> ,
                <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/uitvoering> ,
                <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/ondersteuning> ;
    # derived on publish from the attached rulesets, never typed in:
    cv:hasLegalResource <https://lokaleregelgeving.overheid.nl/CVDR750157/1> ;
    dct:language lang:NLD , lang:ENG .
    # no dct:requires here: no attached ruleset is the output of another service.
    # (AOW example: attaching the SVB's AOW-age model would add
    #  dct:requires <…SVB AOW service…> automatically.)

# --- USM process 1: contract management. Produces the rulesets this service owns.

<https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/contractbeheer>
    a cpsv:PublicService ;
    dct:type cprmvp:ContractManagementProcess ;    # PROPOSED concept
    dct:identifier "flevoland-thuisbatterij-contractbeheer" ;
    dct:title "Subsidie thuisbatterij: contractbeheer"@nl ;
    dct:description "Vaststellen en onderhouden van de regels van de subsidie: de regeling, het beslismodel en de uitleg."@nl ;
    cv:hasCompetentAuthority <https://identifier.overheid.nl/tooi/id/provincie/pv24> ;
    cpsv:produces                                  # each of these says cprmv:isOutputOf this process
        <https://cprmv.open-regels.nl/rules/DMN1.3_PLACEHOLDER_2026-03-01_1> ,          # decision model (logic → operable)
        <https://cprmv.open-regels.nl/rules/EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1> ,
        <https://cprmv.open-regels.nl/rules/EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1> ;
    cprmvp:follows                                 # the regulation it executes as contract management
        <https://cprmv.open-regels.nl/rules/CVDR750157_1> .  # natural echelon; real, in CPRMV

# --- USM process 2: execution. Follows published rulesets; delivers through channels.

<https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/uitvoering>
    a cpsv:PublicService ;
    dct:type cprmvp:ExecutionProcess ;
    dct:identifier "flevoland-thuisbatterij-uitvoering" ;
    dct:title "Subsidie thuisbatterij: uitvoering"@nl ;
    dct:description "Behandelen van aanvragen en afgeven van de subsidiebeschikking."@nl ;
    cv:hasCompetentAuthority <https://identifier.overheid.nl/tooi/id/provincie/pv24> ;
    cprmvp:follows
        <https://cprmv.open-regels.nl/rules/DMN1.3_PLACEHOLDER_2026-03-01_1> ,
        <https://cprmv.open-regels.nl/rules/EXPL_thuisbatterij-nl_PLACEHOLDER_2026-03-01_1> ,
        <https://cprmv.open-regels.nl/rules/EXPL_thuisbatterij-en_PLACEHOLDER_2026-03-01_1> ;
    cpsv:produces <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/uitvoering/output/beschikking> ;
    cv:hasChannel <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/uitvoering/kanaal/web> ,
                  <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/uitvoering/kanaal/pra> .

<https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/uitvoering/output/beschikking>
    a cv:Output ;
    dct:identifier "beschikking" ;
    dct:title "Subsidiebeschikking thuisbatterij"@nl ;
    dct:conformsTo <https://cprmv.open-regels.nl/rules/DMN1.3_PLACEHOLDER_2026-03-01_1> .  # the template decision

<https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/uitvoering/kanaal/web>
    a cv:Channel ;
    dct:identifier "web" ;
    dct:type chan:b37115f83e ;                     # "Web", Europass channel table
    dct:description "Aanvragen via het subsidieloket van de provincie."@nl ;
    cv:ownedBy <https://identifier.overheid.nl/tooi/id/provincie/pv24> .
    # plus the application URL (property to settle: D5)

<https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/uitvoering/kanaal/pra>
    a cv:Channel ;
    dct:identifier "pra" ;
    dct:type chan:c_8106f76d ;                     # "Other", as the CPRMV API's own API channel uses
    dct:description "Persoonlijke Regelingen Assistent: check en uitleg op het eigen apparaat."@nl .

# --- USM process 3: support (incident, change and risk management, bundled)

<https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/ondersteuning>
    a cpsv:PublicService ;
    dct:type cprmvp:SupportProcess ;
    dct:identifier "flevoland-thuisbatterij-ondersteuning" ;
    dct:title "Subsidie thuisbatterij: ondersteuning"@nl ;
    dct:description "Vragen, incidenten, wijzigingen en risico's rond de subsidie."@nl ;
    cv:hasCompetentAuthority <https://identifier.overheid.nl/tooi/id/provincie/pv24> ;
    cv:hasChannel <https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/ondersteuning/kanaal/telefoon> .

<https://identifier.overheid.nl/tooi/id/upl/provincie/flevoland/thuisbatterij/ondersteuning/kanaal/telefoon>
    a cv:Channel ;
    dct:identifier "telefoon" ;
    dct:type chan:c05134f579 ;                     # "Phone"
    dct:description "Provinciaal informatiepunt, telefonisch."@nl ;
    cv:openingHours [ a time:TemporalEntity ; dct:description "ma–vr 09:00–17:00"@nl ] .
```

What is **not** in the file, on purpose:

- **No ruleset metadata** (title, method, validity, `isBasedOn`). It lives in the
  rulesets' own publications, and the CPRMV API returns it.
- **No organisation details.** The service description only names the organisation; its
  description and logo are a separate file of the package (6.3).
- **No single rules, parameters, concepts, DMN deployment ids or test status.** They
  belong to the rulesets and their instruments.
- **No `cv:sector`.** The government level follows from the TOOI organisation type.
  `cv:sector` stays available for the EU data theme, should anyone need it.
- **No cost.**

Roughly 120 lines, of which a user types perhaps 15 values. Today's
`examples/full-test-import-export.ttl` runs to several hundred lines, most of them copies.

### 6.3 The service model package

The **service model package** (`service-model.zip`) is one service taken out of one
catalog version, together with its organisation and the rulesets it owns. The editor
builds it (4.6), and the CPRMV API serves it for the rule path `{catalog id},{service id}`
with a package format (D4, D11). It holds:

```
service-model/
  service-description.ttl                         # the cpsv:PublicService entry above, its processes and channels
  catalog.ttl                                     # the catalog version's own metadata (id, validFrom, method), with this service as its one part
  organisation.ttl                                # CPOV cv:PublicOrganisation from ROO, read-only, plus foaf:logo
  logo.png                                        # (or .svg) downloaded from the link the user gave
  rulesets/                                       # the rulesets this service produces, local variants included
    CVDR_…_2026-03-01_1.xml          (+ .ttl)     # natural echelon, legal source
    DMN1.3_…_2026-03-01_1.dmn        (+ .ttl)     # logic/operable, the decision model
    EXPL_thuisbatterij-nl_….json     (+ .ttl)     # explanation (PRA format), nl
    EXPL_thuisbatterij-en_….json     (+ .ttl)
  external/                                       # only on request: rulesets of other services
  manifest.ttl                                    # id → file, method, validFrom, checksum; other services' rulesets by IRI
```

Each ruleset comes in its original serialisation (`/raw/{id}`) plus its CPRMV RDF
(`/rules/{id}?format=turtle`).

**The catalog in the package holds one service.** `catalog.ttl` is the catalog version's
own metadata with this service as its only part, the same view the rule path
`{catalog id},{service id}` gives, as a single rule comes wrapped in its ruleset. The whole
version lists every service of the organisation, which can be many; it lives in the
register, which Publish writes it to (phase 7), not in each package. Services this one
depends on are found through its `dct:requires`, not through the catalog. The file says in a
comment that it is a view. `cprmv:hasPart` is a list, though, so a consumer cannot tell a
view from a version with one service; a marker for that is asked of CPRMV (section 7, item
8).

**The organisation and its logo.** `organisation.ttl` belongs to the catalog version, not
to the service: a catalog is one organisation's. A change in ROO, or a new logo, is
therefore a reason for a new catalog version, while the service description stays the
same. The logo is referenced with `foaf:logo`; its source link and download time are
recorded with `prov:wasDerivedFrom` and `prov:generatedAtTime`.

**Rulesets of other services are referenced, not bundled.** A ruleset of another service
reaches this one only through a local variant (principle 5). The package holds the variant
and lists the original in `manifest.ttl` by IRI. Bundling the originals would make a
consumer such as the PRA, which downloads many packages, receive the same ruleset many
times, while each one is already in its own service's package. Some of those services are
government-to-government and less visible, but they are still where the ruleset lives.

Including them is an option, for consumers that want one self-contained file:

- **none** (the default): only this service's own rulesets;
- **direct**: also the originals its local variants are based on;
- **all**: also everything those are based on, transitively.

The transitive walk keeps the set of rulesets it has visited, so a circular `isBasedOn`
between services ends the walk instead of looping. Included rulesets go under `external/`
and are marked as such in the manifest.

**Originals only of the service's own rulesets.** An own ruleset brings its original
serialisation (`/raw/{id}`, a `.dmn` for a decision model) next to its RDF. An included
ruleset of another service is only the TTL the CPRMV API gives, never its original: that
lives in its own service's package. The PRA can still explain from the included TTL.

### 6.4 The service model repository

A git repository holds the packages, for one organisation (one it runs itself) or for many
(one a service provider runs). The layout is organisation > service > ruleset:

```
{organisation}/
  catalogs/{SC id}/catalog.ttl                    # a whole catalog version: every service, and its description version
  services/{service}/{PS id}/                     # one version of the description: the package of 6.3
    service-description.ttl, catalog.ttl, organisation.ttl, logo, manifest.ttl
    rulesets/{id}.ttl (+ {id}.dmn …)
    external/{id}.ttl
```

- **Every version is a new folder**, so a publish pull request only adds files, and a
  version stays readable at HEAD without walking the git history.
- **Catalog versions are per organisation** (D11): a publish by one organisation adds a
  version of its own catalog only, even in a shared repository.
- **A description version has an id of its own**, `PS_{organisation code}_{short name}_
{date}_{index}` (`cprmvp:ServiceDescription`). A republish of another service then adds
  a catalog version but no version of this description. The catalog version names the
  description version of each service (`cprmvp:hasServiceDescription`).
- **Dependencies pin versions.** A followed ruleset and a local variant's `isBasedOn` name
  a versioned CPRMV id. A `dct:requires` also names a version of the required service's
  description: `dct:requires` keeps the service IRI, since CPSV-AP requires a
  `cpsv:PublicService` there, and a proposed `cprmvp:requiresDescription` names the
  version. A newer version shows up as the "newer version" check; adopting it is a new
  publish of the dependent service only.

**Which is the ground truth when a ruleset is already deployed.** The end state is the same
for every workflow: the package in the repository holds the official ruleset, and a
deployment (in Operaton, say) is a deployment of it that refers to its service.

- **A, encouraged:** upload the raw ruleset in the editor, publish the package, then deploy
  it with a reference to the service.
- **B:** attach a ruleset from another service's package, through the CPRMV `git` method:
  a local variant that `cprmv:isBasedOn` the original (principle 5).
- **C:** attach a ruleset that is already deployed without a service context. The package
  records the deployment as its source. A check says the deployment does not refer to the
  service, and the editor offers to bring the original into the package and redeploy it
  with the service context. **Decided 28 December 2026:** a deployment names its service in
  Operaton's deployment `source`, holding the service IRI: it stays the same across
  description versions, where the version IRI would mean a redeploy on every republish.
  CPRMV does not define how a DMN is deployed; it follows what the deploying side does.
  Operaton sets a `source` only when a deployment is created, so setting it is a redeploy,
  and the LDE backend, which deploys, passes no source on yet (it sends `deployment-name`
  only). Tools already use the field: Camunda Modeler writes its own name there.
- A check warns when the original in the package and the deployed file differ, since what
  is deployed is what is in use. **Not built as a check of its own:** a CPRMV id of a DMN
  names one deployment (by its ids) or one version of a decision (by its key), and an
  Operaton deployment does not change, so the file Publish takes from the CPRMV API is the
  deployed one. What is in use changes when a newer version of the decision is deployed,
  which the "newer version" check already reports for a key-based id.

---

## 7. What other repositories need

The editor depends on these. Each becomes an issue in its repository, written in phase 0.

**CPRMV (vocabulary)**

1. Decide on the proposals in 6.1:
   - the USM process concepts;
   - `follows`, or a RuleSet ↔ `cpsv:Rule` relation;
   - the QA model (the explanation methods are decided, #115);
   - binding rulesets;
   - the channel terms (D5, D15): `cprmvp:channelType` with `PraChannel`, `PaChannel` and
     `ApiChannel`, `cprmvp:contactPoint` from a channel to its `cv:ContactPoint`, and
     `cprmvp:accessType` with `OpenAccess` and `IamRequired`;
   - the `cpsv-editor` method (decided: `git-service-repository`, #113);
   - `cpsv:PublicService` as a part of a `cprmv:ServiceCatalog` (the range of `hasPart`).
2. A **stable ruleset IRI**: today the real identifier is the `cprmv:id` literal, and the
   XSLs mint IRIs differently per method. The plan uses
   `https://cprmv.open-regels.nl/rules/{id}` because it resolves.
3. An **invalidation** term for a published version (or adopt `prov:invalidatedAtTime`),
   since CPRMV has no withdrawal or status property (D6). Asked in open-regels/cprmv#118,
   with how it relates to `validFrom` and a possible `validUntil`.
4. Fix the small defects found on the way:
   - the `prefLabel` of `Method` ("Tool") and of `Explanation` ("TestCase");
   - `cprmv:method` vs `hasMethod` in `core_json.py:41`;
   - the three spellings of competent authority in the API output (`cpsv:hasCompetentAuthority`,
     `cpsv:has_competent_authority`, `cprmv:providedBy`). Use `cv:hasCompetentAuthority`,
     as the PRA proposal also asks.

**CPRMV API**

5. **CORS headers.** The editor runs in the browser. The PRA already needs a stopgap for
   this. Items 5 and 6 are requested in open-regels/cprmv#80 (comment of 21 December
   2026); until they land, the editor reaches TOOI and ROO directly (phase 3). The CORS
   headers themselves are a pull request in CPRMV, made with phase 4: any origin may read
   (GET and HEAD), without credentials. Until it is deployed, the editor's dev server
   proxies the API.
6. **An organisation search** over the ROO method: by name, returning TOOI IRI, name and
   type. Today there is only the whole catalogue (heavy) or a lookup by code or URI. For
   the package, the lookup also returns the organisation as a CPOV
   `cv:PublicOrganisation`, with whatever more ROO provides.
   - **Since #93 the editor describes the organisation through `roo-uri`**, the record a
     browser can no longer get from ROO itself (see phase 3). Still missing, asked in #80:
     the search; the contact details, so the website, which the editor still reads from
     ROO's `/contact`; the CPOV form; and an id that does not need the URI encoded twice
     (`/rules/ROOURIhttps%253A%252F…`).
   - **A logo suggestion**: given an organisation's homepage, propose its logo (the icons
     and logo images the page declares). A browser cannot fetch other sites, so this runs
     on a server: here or in the LDE backend.
   - **`isBasedOn` between rules** returned with each rule, where the ruleset states it.
     The instruments that publish rulesets (the DMN conversion first) are asked to emit
     it.
   - **The owner of a ruleset as a TOOI IRI.** `/rules` names it only as a label, in
     `isOutputOf` → `providedBy` → `owms:authority` ("Provincie: Flevoland"). The editor
     matches that label against the chosen organisation's name, which works for the
     organisation's own rulesets only (phase 4).
   - **A title for every ruleset.** CVDR rulesets carry one (`cvdrtitle`); BWB rulesets
     carry none, so the editor shows the method and the id.
7. **A rules registry search**: by text, method kind, echelon, organisation and
   `isOutputOf` service. Plus reverse `isBasedOn` queries, which are already on the 0.4.4
   roadmap, and **the versions of a lineage**: every published version with its
   `validFrom`, so that a PA can follow them (4.2). Until then, the editor asks for the
   lineage itself (`/rules/CVDR750157`), which the API answers with the version in effect
   today, and offers that one when it is newer (phase 4). The text part is the first need
   (phase 8): a `q` on rulesets, by part of an id or title. It is cheap where a register
   lists itself (the `git` method, Operaton); for BWB, CVDR and DSO the API would pass the
   search on to their own search services. Until then the editor types ahead over what it
   can list itself.
8. **A `git` method that reads the service model repository** (D4, 6.4), in the same way
   for an organisation, service or ruleset register. It serves:
   - a catalog version, whole;
   - one service in it, through a rule path, marked as a view: its `hasPart` lists only
     that service, so without a marker it reads as a version of one service (6.3);
   - the **package** format of 6.3.

   - a description version by its id (`PS_…`), and the newer versions of one;
   - the rulesets in packages, so the editor can attach one from another service's
     package (workflow B in 6.4).

   Also: finish `get_services_by_organisation` and `get_rulesets_by_service` for this
   method. They are stubs today.

9. The PRA proposal's `/services` endpoints are served from the same service descriptions.
   The editor becomes the PRA's source, and the PRA's GitHub Pages JSON-LD becomes a
   fallback.
10. **A key-based id for DMNs in Operaton.** Support `DMN1.3_{decisionkey}_{date}_{index}`
    next to the deployment-based id, and prefer it: it survives a redeploy, and it is how
    the LDE refers to DMNs. The ROADMAP lists it for 0.4.4; it is tracked in
    open-regels/cprmv#81. **Done in CPRMV** as `cprmv-serve:key-id-format`: the date is the
    deployment's, the index the decision's version in Operaton. Any decision key of a model
    names the whole model, each under an id of its own, so which key names it is the
    publisher's choice; the API could tell that such ids are one ruleset (#101). Still open:
    the tenant a key is unique in, which matters for test deploys.
11. **The metadata the editor and the LDE rely on**, already on the 0.4.4 ROADMAP and not
    working yet: `cprmv:isBasedOn` from a DMN's knowledge sources, and `cprmv:isOutputOf`
    always naming a service with the right competent authority. The Rulesets tab's
    dependency tree, the derived `dct:requires`, the package's references and the LDE's
    chains are all built on them.
12. **A dmn13 answer that names a DMN's parameters** (open-regels/cprmv#101): the element
    kind as a property, the names, labels and types of decisions, inputs and outputs, the
    requirements between them, and rule-level `cprmv:isBasedOn`; without the diagram
    elements and empty parts. The Insight tab's parameters (phase 5) are built on it.

CPRMV is developed in step with this plan: each phase that depends on a CPRMV change waits
for it, or works on fixtures until it lands.

**Linked Data Explorer.** Its role is decision D14. Nothing below is raised with the LDE
yet: it waits until the v2 prototype has been discussed with the LDE's owner.

What the LDE is today (its `acc` branch, 21 December 2026):

- **the editor's publish target**: `POST /v1/triplydb/publish` uploads the TTL and the
  logos to TriplyDB, replacing the service's earlier graph, as `lde-author`;
- **the editor's DMN proxy**: `/v1/dmns/validate`, and `/v1/dmns/deploy` to Operaton;
  also SHACL validation;
- **a consumer**: it discovers DMNs in TriplyDB by SPARQL, chains them across
  organisations, and executes them in Operaton;
- **a CPRMV source itself**: `/v2/norms` is CPRMV's `norms-backend.linkeddata.open-regels.nl`
  method (`iou-norms`).

Its DMN discovery reads what v1 writes: `cprmv:DecisionModel`, the DMN variables as
`cpsv:Input` and `cpsv:Output` with `cpsv:isRequiredBy`, `skos:exactMatch` between them,
`cprmv:deploymentId`, `deployedAt`, `testStatus`, `lastTested` and `implementedBy`, and
`ronl:implements` and `ronl:VendorService`. Most of these are what v2 no longer puts in a
service description, because they belong to the ruleset or its tool. So the LDE needs,
before v1 is retired (phase 9):

1. **Discovery from the rulesets**: inputs, outputs and concepts from the DMN rulesets'
   own CPRMV RDF (the API's `dmn13` conversion), and the service context from the service
   descriptions (who produces or follows which ruleset).
2. **Binding rulesets** in place of `skos:exactMatch` for its chains (4.4).
3. **Deployment and test status kept in its own store** (it already keeps `deploymentId`
   for BPMN) or in Operaton, not in the published graph.
4. **An index of the service model repository** (D4, D13, 6.4): the LDE builds its index or
   knowledge graph from the repository as ground truth, instead of from what is written
   to TriplyDB, which replaces a service's graph in place (principle 3).
5. **The resource id from a deploy**, as long as ids are deployment-based: `/v1/dmns/deploy`
   returns only `deploymentId`. A key-based id (item 10) makes this unnecessary.
6. **Server-side help for the editor** (D14): the logo download, and later the logo
   suggestion. A ROO proxy is not needed: TOOI and ROO allow the browser (phase 3).
7. Its documentation, whose overview has the CPSV editor publish "TTL + DMN" to TriplyDB.

**v1 and the LDE keep working as they are** until v2, with these LDE changes, is
operational, tested and accepted. v2 publishes into graphs of its own, so the two do not
meet before then.

**PRA:**

- read `dcat:keyword` in the catalogue search;
- read the TOOI organisation IRI;
- read `cv:hasChannel`, and the PRA channel by its `cprmvp:channelType cprmvp:PraChannel`;
- read the contact details from `cv:contactPoint` (`cv:telephone`, `cv:contactPage`,
  `cv:openingHours`), which its own register proposal already uses;
- move its `pra:` placeholder terms onto CPRMV proposals.

**PA (`open-regels/pa`):** read the published versions of its service's rules from the
CPRMV API (item 7) instead of from v1's `dcat:hasVersion` list. Until it does, v1 keeps
writing that list. A generic PA, generated from a service description, would be a
channel publisher module (4.7).

**Docs:** rewrite the `cpsv-editor` section of `iou-architectuur` (phase 9).

---

## 8. Open decisions

These are for the user, the colleague, and in D1 the TOOI owners.

| #   | Decision                                                 | Options                                                                                                                                                                                                                                                                                | Leaning                                                                                                                                                                                                                                                                                                                                                                            |
| --- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | **The service IRI**                                      | (a) our own `regels.overheid.nl/services/{id}`; (b) a TOOI `…/tooi/id/upl/…` IRI minted in this editor; (c) an existing catalogue IRI (UPL / Samenwerkende Catalogi)                                                                                                                   | (b), as CPRMV's test data already does. **Discuss with Andre van Brussel and Marco Aarts**, who decide whether the editor may mint TOOI IRIs, under which pattern, and how they are registered.                                                                                                                                                                                    |
| D2  | **How to model the USM processes**                       | (a) sub-services with `dct:type` (as in 6.2); (b) one service with a qualified "ruleset usage" node per process; (c) only a process concept on each ruleset reference                                                                                                                  | (a): plain CPSV-AP for channels, outputs and competent authority per process, and CPRMV's `isOutputOf` fits contract management directly. Costs three extra nodes.                                                                                                                                                                                                                 |
| D3  | **Service → ruleset link**                               | `cprmvp:follows`, or `cpsv:follows` once CPRMV relates RuleSet to Rule                                                                                                                                                                                                                 | ask CPRMV                                                                                                                                                                                                                                                                                                                                                                          |
| D4  | **The service register: where catalog versions live**    | (a) TriplyDB as now; (b) a git repository (the register), indexed by the LDE and read by a CPRMV method                                                                                                                                                                                | **Decided** (28 December 2026): (b), a git repository, the service model repository (6.4), read by the CPRMV `git` method and indexed by the LDE. Every version is a new folder: `{organisation}/catalogs/{SC id}/` and `{organisation}/services/{service}/{PS id}/`. Each publish is a pull request. The test repository is `open-regels/service-repository`                      |
| D11 | **Catalog identity**                                     | the catalog's id format (`SC_{organisation code}_{date}_{index}`?); which service the catalog `isOutputOf` (SHACL requires one): the organisation's own "manage the service catalog" service, or the register's; addressing one service with a rule path (`{catalog id},{service id}`) | **Decided** (28 December 2026): per organisation, `SC_{organisation code}_{date}_{index}`; a description version has its own id, `PS_{organisation code}_{short name}_{date}_{index}`, so another service's republish is no new version of this one. A `dct:requires` names a description version (`cprmvp:requiresDescription`). The stable IRI is still open (section 7, item 2) |
| D5  | **Channel details** (URL, address, accessType)           | CPSV-AP `cv:ContactPoint` on the channel, or `foaf:page` / `schema:url`                                                                                                                                                                                                                | **Decided** (21 December 2026): a `cv:ContactPoint` per channel, on its process too (`cv:contactPoint`), linked from the channel by the proposal `cprmvp:contactPoint`; an address is `locn:address` (4.3, phase 6)                                                                                                                                                                |
| D6  | **Invalidation**                                         | `prov:invalidatedAtTime` in a new publish; or a registry-level status                                                                                                                                                                                                                  | **proposed to CPRMV as open-regels/cprmv#118 (28 December 2026), and built on it:** `prov:invalidatedAtTime` on the version, stated in the next catalog version; the version before it is in effect again, so the periods leave no gaps. A `validUntil` set on the latest version of a lineage would end the lineage; on an earlier one it would leave a gap                       |
| D7  | **Who may publish, and how**                             | Keycloak role as now; a pull request on the registry repository; organisation-signed (CPRMV 0.4.5 roadmap)                                                                                                                                                                             | drafting stays anonymous; publishing as a pull request first, signing later                                                                                                                                                                                                                                                                                                        |
| D8  | **Number of USM processes in the UI**                    | five, or three (support bundled)                                                                                                                                                                                                                                                       | three, with support split later                                                                                                                                                                                                                                                                                                                                                    |
| D9  | **Rollout**                                              | replace in place; or a v2 next to v1 at a separate path until it can do everything users need                                                                                                                                                                                          | v2 next to v1: the current editor keeps working while v2 grows                                                                                                                                                                                                                                                                                                                     |
| D10 | **DMN deploy and test** (today in the DMN tab)           | drop it; or move it to the LDE or a separate tool; or keep publishing, as a separate publisher module                                                                                                                                                                                  | **revised 21 December 2026:** upload, check and publish become the Operaton publisher module (4.7), separate from the tabs; testing, evaluating and extracting rules move to the LDE, which already has DMN tooling                                                                                                                                                                |
| D12 | **Which organisations a user may describe services for** | none, as now (any signed-in author, any organisation); a claim listing the user's organisations, which limits the organisation search; the same claim, with a warning instead of a limit                                                                                               | skip until the identity provider holds such claims; then limit, with a warning as the fallback                                                                                                                                                                                                                                                                                     |
| D13 | **Where Publish sends the package**                      | the LDE (TriplyDB) only, as now; a GitHub repository; another web repository; a combination, with the LDE as index                                                                                                                                                                     | **Decided** (28 December 2026): the service model repository (D4); the LDE is an index of it, not a target                                                                                                                                                                                                                                                                         |
| D14 | **The LDE's role next to v2**                            | (a) the LDE backend is the editor's server, and the LDE indexes what the register and the CPRMV API publish; (b) the editor gets a backend of its own; (c) the LDE stays the store of record for service descriptions, as now                                                          | (a) for sign-in and server-side help, but the LDE backend is no longer where v2 writes to: Publish goes to the repository (D13). **Discuss with the LDE's owner first**, with the v2 prototype                                                                                                                                                                                     |
| D15 | **The PRA channel's type**                               | the Europass type "Other" (`c_8106f76d`), as now, told apart by its identifier `pra`; a CPRMV concept for it (`cprmvp:`, then CPRMV); a type in the PRA's own vocabulary                                                                                                               | **Decided** (21 December 2026): a CPRMV concept, `cprmvp:PraChannel` (and `PaChannel`, `ApiChannel`), on the proposal property `cprmvp:channelType`; `dct:type` stays Europass "Other", since CPSV-AP allows a channel one. To settle with the PRA and CPRMV as a proposal (section 7, item 1)                                                                                     |

---

## 9. Phases

Each phase is a reviewable batch. The phases are stacked on one branch, `feat/cpsv-v2`
(pull request #337), and merged into `acc` together once the plan is far enough along.
Phases 0 to 6 are done, and the first batch of phase 7.

**Phase 0: decide and propose (no code)**

- Settle D1–D15. D1 is settled in the meeting with the TOOI owners.
- Open the CPRMV issues of section 7, and the LDE and PRA follow-ups.
- **Done:** section 6.2 is `examples/v2/service-description.ttl`,
  with the proposals in `cprmvp.ttl` and their shapes in `cprmvp.shacl.ttl`.
  `examples/v2/validate.sh` runs the validations; see `examples/v2/README.md`.
  Validation changed the example in two places: no `dct:isPartOf` from a process back to its
  service, and an identifier and description on every process.

**Phase 1: a click-through prototype**

- A v2 view of the four tabs on the thuisbatterij example, with **fixture data** in place
  of live CPRMV calls.
- It produces exactly the 6.2 file.
- This is what convinces: the colleague can click through it and diff its output against
  today's.
- **Done:** the prototype opens at `/?v2`, next to the
  current editor, with no configuration and no sign-in. It lives in `src/v2/` and is loaded
  only there.
  - Its output for the example is kept in `examples/v2/service-description.generated.ttl`.
    A unit test pins the generator to that file, and `validate.sh` checks the file is the
    same graph as the hand-written example.
  - The code lists are real: the TOOI TOP list, and the Europass channel types from the EU
    Publications Office. Organisations, rulesets, rules, parameters and concepts are
    fixtures.
  - The channel types filled two gaps in the example: Web is `chan:b37115f83e`, Phone is
    `chan:c05134f579`.
  - Not in the prototype: creating a ruleset with an instrument, SHACL in the browser, and
    publishing.
- **Done, from the review of the prototype** (P1–P5):
  - The package panel (4.6) shows every file of 6.3, and downloads `service-model.zip`,
    built in the browser with `fflate`. A choice includes none, the direct, or all of the
    other services' rulesets; the walk over `isBasedOn` keeps a visited set.
  - The rulesets' files hold their CPRMV RDF from the fixtures, with `isBasedOn` between
    rules. Their original serialisations (`/raw/{id}`) join in phase 4.
  - `organisation.ttl` is the organisation as CPOV, with its jurisdiction as
    `dct:spatial`: that is CPSV-AP 3.2.0's property, not the `cv:spatial` of the current
    editor. Its output for the example is kept in `examples/v2/organisation.generated.ttl`,
    which `validate.sh` checks against CPSV-AP.
  - The logo is set by a link and downloaded into the package, with `prov:wasDerivedFrom`
    and `prov:generatedAtTime`. Most sites do not let a browser download their images, so
    until the server-side fetch exists the user can choose the saved file; the link is
    still recorded. The homepage suggestion is shown, disabled.
  - Reuse always creates a local variant (`{lineage}_{organisation code}_{date}_1`),
    produced by contract management. Removing what produces it removes it from every
    process. A ruleset of another service attached directly is an error under Check.
  - Insight shows per rule what it is based on and which rules use it, and "no source
    given" where a ruleset that is based on another does not say it per rule. A new
    fixture, a national legal source behind the ISDE model, shows the difference between
    "direct" and "all".

**Phase 2: a real RDF core**

- Replace string parsing and generation with an RDF library (N3.js: parse, store,
  serialise).
- The editor state becomes a small typed model:
  - `ServiceDescription`
  - `Process`
  - `RulesetRef`
  - `Channel`
  - `Output`
- Round-trip tests: the model goes to TTL and back unchanged.
- Validate with SHACL in the browser (or through the backend, as now).
- **Done**, with two new dependencies, `n3` and `rdf-validate-shacl`, both assessed in
  `dependency-register.json`:
  - Every file of the package is built as quads (`src/v2/rdf.js`, `serialize.js`) and
    written by N3.js, laid out as the hand-written examples are. The generated example is
    byte-for-byte what it was, so the golden files and `validate.sh` hold unchanged.
  - The typed model is `src/v2/types.js`. "Open a package…" reads a downloaded
    `service-model.zip` back into the editor (`src/v2/read.js`), and the round-trip tests
    check that a draft comes back unchanged: the example, and a fuller draft with a variant,
    a logo, every kind of channel detail and a second catalog version. A package that
    cannot be read is refused with the reason.
  - Check validates the package with SHACL in the browser, in the same three runs as
    `validate.sh`: CPRMV 0.4.4 core, CPSV-AP 3.2.0 and the proposal shapes. It runs again
    shortly after each change while Check is open. The validator and the shapes load only
    when Check first runs, as a chunk of their own. The validator does no inference, so an
    RDFS step (domain, range, subclasses) runs first, as pyshacl's `-i both` does.
  - The results are reported only for what the package itself holds, and lead to the tab
    they are on. Results CPRMV is still to decide on are shown apart, with their reason:
    the catalog listing a `cpsv:PublicService` (6.1), the list nodes without `cprmv:id`
    (CPRMV issue #72), and a new one, a local variant without `cprmv:hasPart`. Under
    `isBasedOn` it holds the original's rules (principle 5), but the core shapes ask every
    ruleset for parts; to settle with CPRMV.
  - To pass SHACL, three things changed in what the editor writes: each ruleset file
    describes its method (kinds and id, as in CPRMV's method list), the organisation is
    also an `org:Organization` (CPSV-AP's `cv:ownedBy` asks for it), and the explanation
    fixtures got rules.
  - The PRA channel and an "Other" channel share their Europass type (`c_8106f76d`), so
    the reader tells them apart by the channel's identifier. That is decision D15.

**Phase 3: Service tab, live**

- Organisation search through the CPRMV ROO method. This depends on CORS and on a search
  endpoint (section 7, items 5 and 6). Until they exist, a small proxy in the LDE backend
  (D14), which also downloads logos.
- The TOOI TOP list loaded from the resolver, and cached.
- Government level and jurisdiction derived; keywords as chips.
- The organisation's CPOV description from ROO; the logo by link, downloaded, with the
  suggestion from the homepage once the server side exists.
- **Done**, without a proxy: the sources the CPRMV API's ROO method reads allow a browser,
  so the editor asks them directly, behind one module (`src/v2/organisations.js`), until the
  CPRMV API has CORS and a search (open-regels/cprmv#80, where the editor's requests are
  listed):
  - The search runs on TOOI's SPARQL endpoint (`standaarden.overheid.nl/tooi/sparql`), by
    part of the name or by organisation code, while the user types. Organisations that no
    longer exist (`tooiont:einddatum`) are left out.
  - The description comes from ROO's own API (`api-organisaties.overheid.nl`, by TOOI URI,
    no key): the name and the website. ROO does not hold every TOOI organisation; for one it
    does not know, the search hit is enough, without a homepage. The government level
    follows from the kind of organisation in the TOOI IRI.
    Since 21 December 2026 ROO refuses its main record (403) to every request that
    carries an `Origin` header, so to every browser, while `/contact` still answers
    (a report to KOOP is drafted). The CPRMV API fetches it server-side, so since its CORS headers
    (#93) the editor reads the record through the API's `roo-uri` method instead, and
    only the website still comes from ROO's `/contact`. An organisation neither knows is
    described by its search hit.
  - The draft now holds the organisation itself, as ROO describes it, not only its IRI, and
    Open reads it back from `organisation.ttl`.
  - The TOP list is loaded from the resolver once per session, with a copy in the editor
    (version 1.1.5, 92 concepts) for when it does not answer. The list has Dutch labels
    only: the top concepts have English names of the editor's own, the narrower ones are
    shown in Dutch.
  - Not done: the logo suggestion and the server-side logo download, which need the
    editor's server (D14). Until then the user chooses the saved file, as in phase 1.

**Phase 4: Rulesets tab, live**

- Add a ruleset by id or reference (`/ref`).
- Fetch its metadata, method and echelon from `/rules` and `/methods`.
- Build the dependency tree from `isBasedOn`.
- Show the echelon × process matrix.
- A local variant for every reused ruleset.
- Check for one version per reference date.
- The versions of a lineage, from the CPRMV API: show them, and offer a newer one.

- **Done.** The Rulesets tab asks the CPRMV API (the acceptance one, which serves 0.4.4;
  production still serves 0.4.3), behind one module (`src/v2/cprmv.js`):
  - **Look up** a CPRMV id, or a reference through `/ref`: a link to the publication, a
    juriconnect reference or an ELI. A reference to an article gives its ruleset. The
    example's rulesets stay pickable, since there is no registry search yet (section 7,
    item 7).
  - Title, method, validity, legal source and rules come from `/rules`; the echelon comes
    from `/methods`, as the lowest echelon the method's kinds refine towards
    (`cprmv:refinesTowards`). A method the editor has no entry for is described from
    `/methods` too.
  - The owner: `/rules` names it by label only, so the editor matches it against the
    chosen organisation (section 7, item 6). A legal source's `isOutputOf` is its
    publication, not a service, and is left out.
  - **Versions:** for each ruleset from the API, the editor asks for its lineage, which the
    API answers with the version in effect today. A newer one is offered: "Move to …"
    moves every use of the ruleset (its attachments, the outputs that conform to it, a
    local variant based on it). Rulesets based on the old version keep saying so, since
    that is the registry's to change. One version per reference date was already checked
    (phase 1).
  - The draft keeps what the API said of the rulesets it uses. The package refers to them
    by IRI, so **Open** asks the API again, and says which it could not describe.
  - **The example's regulation is real:** `CVDR750157_1`, Nadere regels Subsidie
    Thuisbatterij Provincie Flevoland, the version in effect on the reference date (1
    March 2026). Version 2 takes effect on 1 October 2026, and is what the tab offers. The
    decision model is based on its articles 10 and 5. A rule's IRI is the API's rule path,
    encoded (`…/CVDR750157_1,Artikel%2010.`). The decision model and the explanations are
    not in the API yet, and stay placeholders.
  - **CORS:** a pull request in CPRMV adds the headers (section 7, item 5); until it is
    deployed, the dev server proxies the API (`/cprmv-api`). A deployed editor that cannot
    reach the API says so per ruleset.

**Phase 4b: ruleset publisher modules**

- The selection of publication methods from `/methods` by their type chains (4.7).
- Link-out modules for BWB, CVDR and STTR.
- The Operaton module: reachable instances only; upload, check and publish through the
  LDE backend; the minted id attached as the new ruleset.
- It ports the publishing half of today's DMN tab, which phase 9 removes.
- **Done.** The Rulesets tab has "Publish a new ruleset", with the modules in
  `src/v2/publishers/`:
  - The publication methods are the CPRMV API's: `/methods` is read, each instance's types
    are followed, and an instance is offered when its chain reaches a publication method and
    a module serves a type in it. That gives BWB, CVDR and DSO (STTR), with a link to their
    own application, and `operaton.open-regels.nl`. Registers such as `roo-uri` are
    publication methods too, but no module serves them.
  - **The Operaton module serves `iou-operaton`**, "Operaton as repository in an IOU
    environment", not every `operaton`: publishing through the LDE backend is what is
    IOU-specific. A plain Operaton would get a module of its own. The LDE backend deploys
    to its own Operaton only, so the module is offered only when that is the instance's
    server (`/v1/dmns/process/deploy-target`) and the server answers. The LDE repository
    is not changed.
  - **Upload** a DMN file, **check** it (`/v1/dmns/validate`; errors stop it, warnings do
    not), and **publish** it (`/v1/dmns/deploy`). Publishing for real needs an author's
    sign-in, v1's Keycloak sign-in, asked only here: drafting stays anonymous (principle
    7). Signed out, it is the test deploy where the tier offers one (ACC, localhost), and
    the attached ruleset says it is removed after 48 hours.
  - An author's deploy is named by a **decision key**, by the instance's `key-id-format`,
    `DMN1.3_{key}_{date}_{index}`, with the deployment's date and the decision's version
    read from Operaton, whose REST API a browser may read. The key is the author's choice
    from the file's decisions, roots first; the default is the one v1's DMN tab and the LDE
    use (the first root decision, skipping `p_*` constants). A test deploy, and an instance
    without a key format, get the `publication-id-format`,
    `DMN1.3_{deploymentid}R{resourceid}_{date}_{index}`: its tenant repeats the keys of the
    real decisions. A deployment-based id has no versions, so the Rulesets tab does not
    ask for a newer one. The CPRMV API describes the published DMN
    (a `cprmv:DecisionModel`), and it is attached: contract management produces it,
    execution follows it. Its title is the file's name, and its owner the chosen
    organisation, since the API gives neither (section 7, item 6).
  - Not done: testing and evaluating stay with Operaton and the LDE (D10).

**Phase 5: Insight tab**

- Rules, parameters and concepts from the attached rulesets.
- `isBasedOn` between rules, where the rulesets state it.
- Show bindings and conflicts.
- **Done.** The Insight tab reads what the CPRMV API says of the attached rulesets; a
  ruleset still served from the fixtures is marked as such.
  - **A survey first**, on four real rulesets: `CVDR750157_1`, `BWBR0015703`, and two
    decision models in Operaton, the home battery subsidy (decision tables) and a tax
    prognosis (literal expressions). Regulations and laws give a clean tree of articles,
    `lid` and `onderdeel` with their text. The dmn13 answer turns each DMN XML element into
    a rule with an id and a text only, so names, types and the requirements between
    decisions and inputs are lost, and diagram elements come along as rules. This was
    raised as open-regels/cprmv#101, with what would fix it.
  - **Rules** are read as a tree: each part with its own text, collapsed per ruleset.
    Diagram elements and empty parts are left out. A rule's `cprmv:isBasedOn` is read as
    a rule path (`{ruleset},{rule}`). No live rule states one yet, so a decision of a
    decision model, or a rule of any ruleset that is not a legal source, is marked "no
    source given". The example's decision model is still a fixture and keeps its links to
    articles 10 and 5.
  - **Parameters** of a decision model come only from the API's tree (`src/v2/dmn13.js`),
    never from the DMN XML. Inputs are named by their input expression. Outputs carry only
    their id, marked "name not given". A decision with no inputs and no requirements gives
    fixed values. A model without decision tables shows its input data as its inputs. The
    element kinds are read from the modeller's id prefixes until #101 gives them as a
    property.
  - Parameters are listed **per ruleset**, under its title and the processes it is
    attached to, so a ruleset attached to two processes is listed once.
  - A ruleset that `isOutputOf` this very service is its own, whatever the API calls its
    owner. The API names the owner of the real DMN "Provincie Flevoland (oid)", which did
    not match the organisation's name, so attaching it made a local variant.
  - **Conflicts**: two versions of one lineage, a concept with two names and no binding,
    and parameters with no concept. With the API giving no concepts yet, every live
    parameter counts as one.
  - **Concepts** come only from attached semantic rulesets, and there are none live yet;
    the placeholder concepts on the real regulation's fixture are gone. **Bindings** list
    attached ontologic rulesets, and point to the Linked Data Explorer for composing
    chains.
  - **Change it in …** links each live ruleset to where it is owned: a legal source to its
    publication, a decision model to Operaton.
  - Seen on the way: the API's `isOutputOf` holds the producing service, and that embeds
    the whole ruleset again, which doubles the size of an answer.

**Phase 6: Channels tab**

- Europass channel types.
- The PRA channel and its readiness check.
- The PA channel type, with its address; channel publisher modules where one is
  configured (4.7).

- **Done.** Channels have the Europass types, and each channel's details are in the graph
  (D5, D15 decided).
  - **Details on a contact point.** CPSV-AP 3.2.0 gives a `cv:Channel` no URL, phone or
    address, and a `cv:ContactPoint` `cv:contactPage`, `cv:telephone`, `cv:email` and
    `cv:openingHours`. So each channel with details gets a contact point
    (`…/kanaal/{id}/contactpunt`), which its process lists with `cv:contactPoint`, where a
    CPSV-AP reader such as the PRA looks for one. The channel points to its own with the
    proposal `cprmvp:contactPoint`. An address is `locn:address`, as CPSV-AP has it on a
    service. Only http and https addresses are written; any other is an error on the tab.
    The Turtle comments that held the details until now are gone.
  - **Which "Other".** The PRA, a PA and an API keep the Europass type "Other" and say which
    with `cprmvp:channelType` (`PraChannel`, `PaChannel`, `ApiChannel`): CPSV-AP allows a
    channel one `dct:type`, which SHACL caught when it was a second one. The reader no
    longer goes by the channel's identifier.
  - **An API channel** has a base URL and an access type, `cprmvp:accessType` with
    `OpenAccess` or `IamRequired` (v1's `accessType`).
  - **Readiness** of the PRA: a decision model in execution and an explanation in each
    offered language; a Q&A model and a binding are optional. A **PA** needs the same, its
    address, and rulesets the CPRMV API knows, since it follows their published versions.
  - **Channel publisher modules** (`src/v2/publishers/channels.js`): none is configured, as a
    generic PA does not exist yet, so a PA channel takes the address of one that runs.
  - The example's phone channel has the province's number, 0320-265265, as the PRA's
    content has it.

**Phase 7: Publish (done)**

To the service model repository (6.4), tested on `open-regels/service-repository` and CPRMV
acc. The editor's acc, the LDE and TriplyDB, and Operaton are not touched. In batches:

1. **The editor publishes to the repository.**
   - A description version id (`PS_…`), apart from the catalog's.
   - The originals of own rulesets in the package.
   - The git publisher (`src/v2/publishers/git.js`): a branch and a pull request, with a
     pasted token.
   - The Publish dialog reads the latest catalog version from the repository, instead of
     the fixture.
2. **The CPRMV `git` method** (section 7, item 8), in the CPRMV repository, deployed to CPRMV
   acc through a CPRMV pull request.
3. **The editor on the `git` method:**
   - opening a service's latest description version from the repository (4.5);
   - pinned `dct:requires` (`cprmvp:requiresDescription`);
   - newer description versions;
   - attaching a ruleset from another service's package (workflow B).
4. **Workflow C** (6.4): the check that a deployment does not refer to its service, and the
   offer to redeploy. Unit tests only, since Operaton is not touched.
5. **Invalidation** (D6), if CPRMV agrees.

- **Done, batch 1.** Publish opens a pull request on the repository.
  - It adds the whole catalog version, under `catalogs/`, and the package as a new
    description version, under `services/`.
  - The catalog version carries the organisation's other services with their description
    versions, in the previous version's order.
  - Indexes count the versions already on the chosen date.
  - The package holds the originals of own rulesets the CPRMV API has (`/raw/{id}`), and
    says which it has none of.
  - The GitHub token is kept while the page is open and never stored.
  - The unit tests use an in-memory GitHub (`src/v2/fixtures/fakeGithub.js`); the real
    check is a publish to the test repository.
- **Done, batch 2.** CPRMV #113 (pull request #114): the method `git-service-repository`
  serves the test repository on CPRMV acc: catalog versions, description versions with
  `dct:isReplacedBy`, a package's rulesets and originals, the package as a zip, and
  `/services`. Checked against the repository on 28 December 2026. The two follow-ups
  were decided with CPRMV:
  - a catalog version names `cprmvmethods:git-service-repository` as its method;
  - the PRA's explanation methods are CPRMV's, `cprmvmethods:pra-explanation` and
    `cprmvmethods:pra-qa` (#115, pull request #116).
- **Batch 3, started.**
  - The editor writes both: the catalog's method, and the PRA methods of explanation and
    Q&A rulesets, which are no longer marked as proposed.
  - Open from the repository lists the repository's services through the CPRMV API and
    opens the latest description version of one (`src/v2/repository.js`), so a republish
    starts from what was published, with its rulesets attached.
  - Pinned `dct:requires`: a required service the repository holds is pinned to its latest
    description version when it is first seen (`cprmvp:requiresDescription`, with a version
    node that says which service it describes). A newer version is offered under Required
    services, as a newer ruleset version is; moving to it changes this description only. A
    service the repository does not hold is required by its IRI only.
  - Check types every required service as a `cpsv:PublicService`, not only the derived
    ones: one added by hand was reported as "a value of the wrong class".
  - Publishes no longer cross. Two publishes for one organisation read the repository while
    neither was merged, so both chose the same catalog version (`SC_pv24_2026-03-01_6`, test
    repository pull requests 6 and 7), and the second one's catalog still listed the first
    service at its older version. Reading the repository is now refused while a pull request
    that publishes for the organisation is open (branch `publish/PS_{code}_…`), and the publish
    checks again just before it opens its pull request: an open publish, or its catalog or
    description version merged meanwhile, stops it with "read it again".
  - The required-services menu also offers the services the repository holds for the
    organisation, so one published there can be picked, and is then pinned.
  - A pin's latest version is read from the CPRMV API's Turtle answer, as the highest
    version that describes the service. The JSON view keeps one value of each property, so it
    named one of the catalog's description versions: thuisbatterij was offered
    thuisbatterij2test's.
  - Workflow B: Add a ruleset offers, next to the look-up, the rulesets of another service in
    the repository: a service, then one of the rulesets its current package holds. It is
    looked up through the rule path `{description version},{ruleset id}` of CPRMV's git
    method, since a package ruleset has no answer by its id alone, and attached as a local
    variant that `isBasedOn` it (principle 5). Attaching pins the required service to the
    package it came from. Its newer version is the version of its lineage in that service's
    latest package; moving to it moves the pin too. Open looks such a ruleset up in the
    packages the description is pinned to, before trying its id.
  - The JSON view of a package ruleset gives its method as a node without the method's IRI,
    so the editor takes the method from the Turtle answer (open-regels/cprmv#117).
  - Open no longer fails on a local variant of a ruleset the fixtures do not hold: the reader
    derived the required services before Open had asked the CPRMV API for the original. Such
    a service is now read as required by hand, and shows as derived once the original is
    described.
  - Publish no longer reports a local variant as a ruleset whose original file the CPRMV API
    lacks: a variant has no file of its own, since it reuses its original's rules, and the
    dialog now says so.
- **Batch 3, done.**
- **Batch 4, workflow C, done** (unit tests only; Operaton is read, never written):
  - For a DMN this service produces whose id names an Operaton deployment, the Rulesets tab
    reads the deployment (`src/v2/deployments.js`): by its ids, or for a key-based id the
    deployment of that version of the decision (`/decision-definition?key=…&version=…`).
  - It says whether the deployment refers to the service through its `source`: the service
    IRI, none, or something else (such as "Camunda Modeler"). If not, it says what a
    redeploy would set, and that the editor cannot do it yet (the LDE backend passes no
    source on). That request waits for the talk about v2 with the LDE.
  - The package records the deployment as the ruleset's source, as
    `dct:source <…/engine-rest/deployment/{id}>`, and Publish already puts the deployed file
    in it, from `/raw`.
- **Batch 5, invalidation (D6), done,** on the proposal of open-regels/cprmv#118, taken as
  followed:
  - "Invalidate…" next to Publish reads this service's description versions from the
    repository, newest first, with the one the latest catalog version holds. One is chosen,
    with a reason, and invalidated by a pull request that adds the next catalog version,
    valid from the same date as the latest (`publish/{PS id}-invalidated`).
  - That catalog version states `prov:invalidatedAtTime` and the reason (`dct:description`)
    for the version. Where the version is the one the catalog held, the service goes back to
    its latest version still valid, or leaves the catalog when none is left. The version
    itself stays in the repository.
  - Every later catalog version carries the invalidations on, so the latest one states them
    all, and an open invalidation counts as an open publish for the organisation.
  - A pin on an invalidated version says so and offers the valid one. Which version is in
    effect is the CPRMV API's to say once #118 is built in the git method; until then it
    resolves from the latest catalog version, which no longer names the invalidated one.

**Phase 8: a calmer Rulesets tab**

The Rulesets tab shows everything at once. This phase makes Coverage the way in and folds the
Insight tab into it, so the editor does not overwhelm while the model still holds as much. What
an author can do stays as it is, unless a batch says otherwise. Decided with the user on
29 December 2026. In batches:

- **Batch 1, tab order and publishing:**
  - the tabs run Service, Channels, Rulesets;
  - "Publish a new ruleset…" in the header opens the tool to publish a ruleset as a dialog,
    coloured apart from the editor's own actions: it prepares a ruleset the description then
    refers to, and is not part of the description itself;
  - a ruleset the service produces, whose method a publisher module serves, offers "Publish…",
    which opens the tool with that method chosen; one it only follows is another
    organisation's to publish;
  - "Publish…" and "Invalidate…" for the package move to the package panel, above "Download
    service-model.zip", with Publish the most prominent button.
- **Batch 2, adding a ruleset (done):**
  - "Add a ruleset" at the top of the tab, with "follows it / produces it" for every process;
  - on execution and support, "produces it" adds an output of the process: a ruleset of its
    own, given by an identifier, a short description and the ruleset it conforms to, which
    another service could follow. It can also be added without a ruleset to conform to. The
    "Outputs of execution" section goes;
  - the fixed example rulesets under the id field go: it lists the package's rulesets and what
    they are based on;
  - a type-ahead on part of an id or title, over what the editor can list: the package, the
    repository services' rulesets, and, until batch 4, the example's fixtures. Operaton's
    decision keys are left out: a key gives a CPRMV id only with its deployment's date, so
    listing them costs a request per deployment, and the CPRMV API is the better place for
    it. A `q` on the CPRMV API's rulesets is asked of CPRMV (section 7, item 7);
  - outputs are edited and removed under their process.
- **Batch 3, Coverage as the way in (done):**
  - badges show the CPRMV id only, and the ruleset's kind on hover (whether the process
    produces or follows it is the colour); an id named by an Operaton deployment keeps the
    first and last four characters of each UUID (`DMN1.3_4edd…54c0R4edd…54c0_…`), with the
    full id on hover;
  - an icon per USM process; on a narrow screen a process column that is not selected shows
    its icon and a count only;
  - echelon headers, process headers and badges select what is shown beneath, and a second
    click clears them. An echelon and a process combine; a cell is not a button of its own,
    since the badges in it are. Nothing is shown by default, or all with "Show overview of all
    rulesets";
  - an amber marker on a badge says why it needs attention (a newer version, a deployment
    that does not refer to the service, another service's ruleset, a test deploy, a
    conflict), and on the headers of its row and column. The CPRMV API and Operaton are asked
    once per ruleset while the tab is open, not once per row;
  - one collapsible block per ruleset, opened when it is selected, holds what the tab and the
    Insight tab showed: its badges, versions, deployment and dependencies, where it is
    attached (with Remove and Publish), the outputs that conform to it, its rules, parameters,
    concepts, conflicts and whether it is a binding. Outputs that conform to no ruleset show
    under their process;
  - "Group by" shows the selection as rulesets, conflicts, parameters, concepts or bindings.
    A conflict about parameters without a source is now counted per ruleset;
  - the Insight tab is gone;
  - attaching another service's ruleset asks whether to make a local variant (principle 5,
    as changed): a law or regulation is followed as it is by default, so Check no longer
    calls a ruleset of another service followed directly an error.
- **Batch 4, the example from the service repository:** the example and the fixture rulesets
  are published as example packages in the test repository; the editor opens empty, and "Load
  the example" opens it from the repository.

**Phase 9: retire v1 and migrate**

Only once v2 and the LDE changes of section 7 are operational, tested and accepted: until
then v1 and the LDE keep working as they are.

- An importer for v1 TTL. It maps:
  - v1's required services (`dct:requires`): those the rulesets derive are dropped, the
    rest become required services added by hand;
  - title, description, keywords and thematic area (OWMS terms are flagged for a manual
    choice);
  - the organisation, to TOOI through ROO;
  - Policy rulesets, to CPRMV ids;
  - the DMN deployment, to its `DMN1.3_…` id.

  It reports everything it drops (cost, temporal rules, parameters, vendor, validation and
  certification fields).

- Remove the old tabs, `ronl:` output, the 0.3.2/0.4.1 version switch, and the tests that
  cover them.
- Rewrite the docs. Changelog moves to About.

**Testing per phase:**

- unit tests for the model, the generator and the round trip;
- SHACL validation of the example files in CI;
- the user's own acceptance test before anything is merged;
- no self-driven browser checks: the user looks at the UI.

---

## 10. Risks

- **The CPRMV API is not ready** (CORS, search, packages). This is mitigated by the phase 1
  fixtures; for organisations, by reaching TOOI and ROO directly (phase 3); and for
  rulesets, by a CORS pull request in CPRMV and a dev-server proxy until it is deployed
  (phase 4). The editor's timing follows CPRMV's 0.4.5 roadmap
  (Q1 2027).
- **Users lose features they use.**
  - DMN publishing stays, as the Operaton publisher module; DMN testing and the iKnow
    import move rather than vanish (D10).
  - Cost and temporal rules are dropped deliberately. Say so in the release notes.
- **D1 stays open for a long time.** The editor is built so that the IRI pattern is one
  configuration value, and drafts can be re-keyed before their first publish.
- **The LDE depends on v1's output.** Its DMN discovery reads terms v2 drops. Mitigated by
  keeping v1 and the LDE as they are until the LDE reads v2 (section 7), and by deciding
  the LDE's role with its owner first (D14).
- **CPRMV gaps** (section 7, items 10 and 11) hold up the publisher module's ids and the
  dependency data. CPRMV is developed in step with this plan.
- **Proposals rejected by CPRMV.** The `cprmvp:` namespace keeps them isolated, so
  switching to whatever CPRMV adopts is a mapping, not a rewrite.
