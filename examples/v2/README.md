# v2 example: a service description that follows CPRMV

Phase 0 of [PLAN.md](../../PLAN.md): the service description the new CPSV editor (v2) is
meant to produce, written by hand and validated, before any editor code is written.

The example is the home battery subsidy of Provincie Flevoland (`Subsidie thuisbatterij`),
which CPRMV's test data and the PRA already use. The regulation is the real one,
`CVDR750157_1`, the version in effect on the example's reference date (1 March 2026), as the
CPRMV API serves it. The other ruleset ids are placeholders (`…_PLACEHOLDER`): the decision
model and the explanations are not in the API yet. The TOOI organisation code `pv24` was
checked against TOOI and ROO in phase 3.

## Files

| File                                | What it is                                                                                                                                           |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `service-description.ttl`           | The example: one catalog version, and the service description it lists (plain CPSV-AP, with its three USM processes as sub-services).                |
| `cprmvp.ttl`                        | The terms proposed to CPRMV, in the placeholder namespace `cprmvp:` (PLAN.md, section 6.1).                                                          |
| `git-service-repository-method.ttl` | The catalog's method `cprmvmethods:git-service-repository`, as CPRMV 0.4.4 defines it. A file of its own, for the reason given in its header.        |
| `cprmvp.shacl.ttl`                  | Shapes for the proposed terms and the editor's own conventions (TOOI organisations, the TOOI TOP list).                                              |
| `context.ttl`                       | Validation only: what the example points at but does not describe (organisation, code lists, rulesets), as their own sources would type it.          |
| `shapes/`                           | Copies of the standards it is checked against (below).                                                                                               |
| `service-description.generated.ttl` | What the v2 prototype (`/?v2`, `src/v2/`) writes for the example. `src/v2/serialize.test.js` keeps it up to date.                                    |
| `organisation.generated.ttl`        | The prototype's `organisation.ttl` for the example: the organisation as CPOV, as ROO would describe it (fixture). Also kept up to date by that test. |
| `organisation-context.ttl`          | Validation only: types the country the organisation file points at.                                                                                  |
| `validate.sh`                       | Runs the four validations and checks each gives the number of results expected, then checks the generated file is the same graph as the example.     |

## Validating

```sh
pip install pyshacl
./examples/v2/validate.sh
```

Four validation runs, and a comparison:

1. **CPRMV 0.4.4 core**: 2 results expected.
   - `cprmv:hasPart` lists a `cpsv:PublicService`, and in 0.4.4 its range is `cprmv:Rule`.
     This is the vocabulary change the plan proposes; the fallback that is valid today is
     an `cprmv:AcknowledgedService` wrapper per service.
   - `cprmv:id` is missing on the list node of `cprmv:hasPart`: CPRMV's own open issue
     #72, which its `test.sh` also expects.
2. **CPSV-AP 3.2.0**: conforms.
3. **The editor's proposal shapes**: conforms.
4. **The generated organisation file** against the CPSV-AP 3.2.0 shapes for a
   `cv:PublicOrganisation`: conforms. It is validated with `organisation-context.ttl`
   only, because `context.ttl` describes the organisation too and would hide a gap.
5. **The generated file** is the same graph as `service-description.ttl` (rdflib), so the
   prototype writes exactly the example. After a deliberate change to the generator,
   rewrite both generated files with `UPDATE_GOLDEN=1 npx vitest run src/v2/serialize`.

The prototype runs the same three SHACL runs in the browser, under Check (`src/v2/shacl.js`),
on the whole package it builds: the files here, its catalog and its rulesets. It reads the
shapes from `shapes/`, `cprmvp.ttl`, `cprmvp.shacl.ttl` and `git-service-repository-method.ttl`, so a
new copy of a standard here is a new copy there too. `src/v2/shacl.test.js` checks that the
example package gives only the results expected above.

## Where the shapes come from

| File                             | Source                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `shapes/cprmv-0.4.4.ttl`         | `open-regels/cprmv`, `rdf/0.4.4/cprmv.ttl`, at commit `b256706` (9 December 2026)                         |
| `shapes/cprmv-0.4.4.shacl.ttl`   | `open-regels/cprmv`, `rdf/0.4.4/cprmv.shacl.ttl`, same commit                                             |
| `shapes/cpsv-ap-3.2.0-SHACL.ttl` | `SEMICeu/CPSV-AP`, `releases/3.2.0/shacl/cpsv-ap-SHACL.ttl`, branch `master`, downloaded 18 December 2026 |

They are copies, not the source: when CPRMV moves on, copy the new files in and run
`validate.sh` again.

## What validation changed in the plan's example

- **No `dct:isPartOf` from a process back to its service.** In CPSV-AP 3.2.0 a
  `cpsv:PublicService` is part of a `dcat:Dataset` only. The service keeps `dct:hasPart`
  to its processes, which CPSV-AP leaves open.
- **Every process sub-service has its own `dct:identifier` and `dct:description`**, which
  CPSV-AP requires of every `cpsv:PublicService`.
