# Pipeline supply-chain posture

Policy: nothing downloaded or executed by a pipeline may float. No
`latest`, no empty versions — a hash, digest or verified checksum
wherever one exists. Enforced in-repo by `.github/zizmor.yml` and the
`Supply-chain audit` workflow. Most pins are kept current by Renovate
under a 14-day cooldown; a few are not — see the "Maintained by" column
below for which, and why.

## Manual prerequisites

Two settings outside this repo's files must be in place for the
mechanisms above to actually run:

- The Renovate (Mend-hosted) GitHub App must be installed on the
  `open-regels` organisation. Without it, `renovate.json` is inert configuration
  that nothing executes.
- **Dependabot alerts** must be enabled in the repository settings.
  `vulnerabilityAlerts` in `renovate.json` — the no-cooldown fast route
  for security advisories — only fires off of those alerts; with the
  toggle off, the rule has nothing to react to and the fast route is
  inert too.

## Pinned

| Dependency                                    | Pin                                                                                                           | Version           | Maintained by                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------ |
| `actions/checkout`                            | `3d3c42e5aac5ba805825da76410c181273ba90b1`                                                                    | v7.0.1            | Renovate                                                           |
| `actions/setup-node`                          | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`                                                                    | v7.2.0            | Renovate                                                           |
| `actions/upload-artifact`                     | `cf430e030ddbb5b0abf93d22962f4752f3646cd9`                                                                    | v7.0.2            | Renovate                                                           |
| `docker/setup-buildx-action`                  | `f87e5991a6d7451dcb8d9637bfbc97413f497069`                                                                    | v4.4.1            | Renovate                                                           |
| `docker/login-action`                         | `8aa5831fb8d48d8f76594c7ddde61ae58019f550`                                                                    | v4.8.0            | Renovate                                                           |
| `docker/build-push-action`                    | `c3c9e263c25d99ce0380d002d59b67737d91b0dc`                                                                    | v7.4.0            | Renovate                                                           |
| `actions/attest-build-provenance`             | `4d101475d8b20a2381f78447822ac1eab6504dd8`                                                                    | v4.2.2            | Renovate                                                           |
| `node` base image (`Dockerfile`, both stages) | `node:24.23.0-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f`                   | 24.23.0-slim      | Renovate (`dockerfile` manager)                                    |
| BuildKit (`images.yml`, both Buildx steps)    | `mirror.gcr.io/moby/buildkit:v0.35.2@sha256:806a47f64ca083ba5729962932a9a5221cce2caf09948e20e671161835091f0c` | v0.35.2           | manual — in `driver-opts`, which Renovate does not read            |
| `zizmorcore/zizmor-action`                    | `1b4550e929643b8b26a62303c6bd64814271a4f1`                                                                    | v0.9.2            | Renovate                                                           |
| `Azure/static-web-apps-deploy`                | `4d27395796ac319302594769cfe812bd207490b1`                                                                    | v1                | manual — Renovate disabled for it, see "The `@v1` ambiguity" below |
| `open-regels/linked-data-explorer`            | `32f190b1234b0b193d4c3e6c74507c63a76a2d47`                                                                    | acc               | manual — Renovate disabled for it, see "The stack journeys" below  |
| zizmor (the audit tool itself)                | `version: '1.29.0'` input, not `latest`                                                                       | 1.29.0            | Renovate, as Docker image `ghcr.io/zizmorcore/zizmor` — see below  |
| semgrep (the scanner itself)                  | `semgrep==1.176.1` in `semgrep.yml`                                                                           | 1.176.1           | manual — Renovate does not parse a version out of a `run:` block   |
| npm dependencies (test/lint)                  | `package-lock.json`, `sha512` integrity per package                                                           | lockfileVersion 3 | Renovate                                                           |

The image workflow never moves a `<version>` tag. If a publish on `main` fails after
`<version>` was pushed (for example at the attestation step), a re-run will not move or
re-attest that tag: publish a new version instead.

The npm layer feeding `npm ci` was already hash-pinned before this
work: `npm ci` verifies every package against its lockfile integrity
hash. Until [linked-data-explorer#119](https://github.com/sgort/linked-data-explorer/issues/119)
that governed what got **tested**, not what got **shipped**, because Oryx
built the production bundle separately inside the deploy container. The
runner now builds the bundle from that same install, so the lockfile
governs both — see the container exception below.
Lockfile covers integrity; the Renovate cooldown covers intent — a
lockfile cannot tell you that a legitimately published version is
malicious.

The zizmor pin is stronger than the two rows above suggest in
isolation. Since v0.8.0, `zizmor-action` no longer runs zizmor from a
container. Its `action.sh` reads the lock file the action ships for the
requested `version` (`support/locks/zizmor-1.29.0.txt`), which pins every
zizmor wheel for that release by `sha256` hash, and installs it with
`pip download --require-hashes`. pip picks the wheel for the runner and refuses
it unless its hash is in that list — the same guarantee the container digest
pin gave before, and more than a version string. The lock files live in the
action's own repository, so the `zizmor-action` pin above is what fixes them.

This section described a container digest pin
(`ghcr.io/zizmorcore/zizmor:1.29.0@sha256:…`) until November 2026, for over a
release after the action had dropped it. Nothing failed, because nothing reads
this prose; the v0.8.1 update was the first to look.

Renovate maintains that `version` input, although this table said otherwise
until September 2026. Its github-actions manager maps `zizmor-action` to the
Docker image `ghcr.io/zizmorcore/zizmor` (`known-actions.ts` in Renovate), so a
zizmor release arrives as its own pull request. That mapping is only how
Renovate notices a release; the action installs the wheel, not the image. Two
things follow from it:

- **Merge the `zizmor-action` bump first.** The action runs only versions it
  ships a lock file for: zizmor 1.32.0 is in `zizmor-action` v0.8.1's
  `support/locks/` and not v0.8.0's. A zizmor bump merged ahead of the action
  fails the audit at "Run zizmor" ("Unknown version …; was it released after
  this action?") — loudly, but on a required check.
- **Update this row and the lock file name above by hand, on that pull
  request's branch.** `check-supply-chain` reads only `uses:` lines, so nothing
  fails when these go stale. That is how this row came to claim "manual" while
  Renovate had a 1.30.1 update queued.

## Keeping this register true

The Pinned table above is no longer prose — it is read by a machine on every
audit run. `scripts/check-supply-chain.mjs` compares it with the workflows
(digests and version comments) and separately resolves each digest against the
GitHub API to confirm it is the version its comment claims. Run it by hand with
`npm run check-supply-chain`; `--offline` skips the API and checks format and
register agreement only.

It closes the gap zizmor structurally cannot: zizmor validates that a `uses:`
names a 40-character SHA, not that the SHA is the **right** one. A wrong or
hostile digest carrying a plausible `# v7.0.1` comment passes zizmor, Prettier
and review alike, because nothing else re-resolves the reference.

**It blocks.** The step lives in the `audit` job, which the `acc supply-chain
gate` ruleset already requires — so no ruleset change was needed, and none
would have been noticed if it had been.

### What the ruleset requires

A branch ruleset is GitHub state, not a file, so nothing in a diff records it
and nothing here is enforced by being written down. It is repeated because the
alternative is that the only account of what gates `acc` lives in a settings
page nobody reads until something is already stuck.

`acc supply-chain gate` (ruleset `21728745`, enforcement `active`, scoped to
`refs/heads/acc`) requires three status checks:

| Check                  | Workflow                                           | Covers                                                                       |
| ---------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------- |
| `audit`                | `zizmor.yml`                                       | workflow static analysis, renovate config, formatting, pin truth             |
| `scan`                 | `semgrep.yml`                                      | Semgrep Code and Supply Chain — the npm dependency tree                      |
| `Build and deploy ACC` | `azure-static-web-apps-orange-beach-0574c2a03.yml` | lint, the test suite, the production build and the stack-free journeys on it |

`Build and deploy ACC` was added for
[linked-data-explorer#119](https://github.com/sgort/linked-data-explorer/issues/119),
so a red build or test run blocks a merge — a dependency pull request above
all. Its workflow used to filter its `pull_request` trigger with `paths-ignore`,
and a workflow its trigger filters out reports no check, so a documentation-only
pull request would have waited forever. The filter moved into a `changes` job
(#162): the build is skipped on a documentation-only pull request, a skipped job
counts as passed, and if `changes` fails the build runs anyway. Required checks
match by job name, so renaming this job means updating the ruleset in the same
change.

`main promotion gate` (ruleset `24227117`, enforcement `active`, scoped to
`refs/heads/main`) has gated `main` since 30 September 2026. It requires a pull
request, merge commits only, with zero approvals; requires `audit`, `scan`
and, since 17 December 2026, `Build and deploy PROD`; and blocks deletion and
non-fast-forward pushes. It has no bypass actors either: a check that blocks a
promotion wrongly comes off the ruleset, there is no override for one merge.

`Build and deploy PROD` runs lint, the test suite, the production build and
both sets of journeys on the promotion pull request, so a promotion that fails
them can no longer merge; before, a failure only stopped the deploy after the
merge. Its workflow had a `paths-ignore` filter on `pull_request`, which kept it
off this ruleset (the reasoning of #131: a required check that never reports
wedges the pull request). It now has the same `changes` job as the ACC workflow
(above): a documentation-only promotion skips the build, which counts as passed.
The same note applies: renaming the job means updating the ruleset in the same
change. `Build and deploy ACC` is not required here; it runs only on pull
requests into `acc`. Classic branch protection is gone on both branches (the protection API
answers 404 for each), so the two rulesets are the whole gate.

`scan` was added on 11 September 2026, once the finding backlog was clean —
see issues #112 and #113 for the triage and the reasoning. It covers what
`check-supply-chain` never did: `check-supply-chain` verifies that **GitHub
Actions** digest pins resolve to the versions their comments claim, and says
nothing about the packages in `package-lock.json`.

Two things to know before they surprise you:

- **`bypass_actors` is empty.** There is no administrator override. If
  semgrep.dev is unreachable or `SEMGREP_APP_TOKEN` is revoked, merges to `acc`
  and promotions to `main` stop until the rulesets are edited. That is a minute's work for the repository
  owner, and worth knowing now rather than diagnosing under pressure.
- **Forked pull requests cannot pass `scan`.** Secrets are not passed to fork
  runs, so the scan cannot start. Accepted knowingly; issue #128 tracks it.

### Renovate does not maintain this table

It rewrites workflow pins and their version comments together, honestly and
correctly, and never touches this file. So an action-bump pull request leaves
the register describing a policy the workflows no longer follow.

**So: when a Renovate pull request bumps an action, update this table on that
pull request's branch, before merging it.** Not afterwards. The check runs on
the pull request, so a register fixed after the merge leaves the check red for
that pull request's entire life.

This is not theoretical, and it is the one thing that was got wrong when this
check was designed. Issue #76 predicted that a Renovate bump would pass, on the
reasoning that Renovate rewrites the version comment alongside the digest so
pin truth still holds. Pin truth does hold — but register agreement does not,
and the check fails. Verified against a real Renovate pull request in
[linked-data-explorer#66](https://github.com/sgort/linked-data-explorer/pull/66):

```
[register] actions/checkout: workflow pins 3d3c42e5aac5… (v7.0.1) but
           SECURITY-PIPELINE.md records only 11d5960a3267… (v4.4.0), a37ce9120846… (v3.7.0)
```

The habit above is what makes that a one-line edit rather than a blocked
pipeline. It was exercised twice there
([#66](https://github.com/sgort/linked-data-explorer/pull/66),
[#67](https://github.com/sgort/linked-data-explorer/pull/67)) before that
repository promoted its own step to blocking, which is why this one could start
blocking rather than repeat the proving phase.

### If the API ever fails the gate

Add `--offline`. It keeps register agreement blocking and drops only the
network-dependent half. **Do not reach for `continue-on-error`** — it rewrites
the _step's_ reported conclusion as well as the job's, and the honest result is
not exposed by the REST API, so a finding becomes visible only in the step's log
while the checks list, the job and the step all read "success".

## Dependency audit, daily

Every gate above runs on a commit. A new advisory lands against code that has
not changed, so a pipeline that only reacts to commits never sees it — and
Dependabot alerts watch the default branch, `acc`, not the `main` that
production deploys from. ICTU recommendation 10, tracked in [linked-data-explorer#119](https://github.com/sgort/linked-data-explorer/issues/119).

`.github/workflows/dependency-audit.yml` runs at 05:17 UTC daily, and on
demand. It audits **both `acc` and `main`**, reading each branch's lockfile
with `npm audit --package-lock-only`, so it installs nothing.

|                           |                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Job / check context       | `dependency-audit` — deliberately not `audit`, which is zizmor's required check in every one of these repositories |
| Fails on                  | a **high or critical** advisory in **production** dependencies                                                     |
| Reports but does not fail | moderate and low advisories, and everything dev-only                                                               |
| Where it reports          | the run's step summary, and one tracking issue it opens, updates and closes                                        |
| Node                      | an exact literal, not `.nvmrc` — it audits a branch that need not carry one                                        |

**It counts advisories, not packages.** `npm audit` reports one entry per
affected package, so one advisory on a widely-used package looks like dozens of
findings: on 24 September 2026 linked-data-explorer's 28 "moderate" entries were
three advisories, 24 of them the same `@tiptap/core` reached through its
extensions. `scripts/audit-tree.mjs` groups by advisory before reporting.
A number that overstates the problem gets ignored, which is the failure mode a
daily audit exists to avoid.

**A run that cannot audit exits 2, and is treated like a finding.** A tool that
fails to run must not report a clean tree — the same rule `--no-suppress-errors`
enforces for Semgrep.

## Dependency review, quarterly

An abandoned package raises no advisory and opens no Renovate pull request, so
neither the daily audit nor Renovate notices one. ICTU recommendation 11; the
criteria, shared by the three repositories, are in linked-data-explorer's
[`docs/dependency-criteria.md`](https://github.com/sgort/linked-data-explorer/blob/acc/docs/dependency-criteria.md) (sgort/linked-data-explorer#250).

`.github/workflows/dependency-review.yml` runs at 06:23 UTC on the second day of
each quarter, and on demand. `scripts/dependency-review.mjs` (the same file in
all three) reads every direct dependency from `package-lock.json`, and asks the
npm registry and the GitHub API for its last release, deprecation, maintainers,
licence and whether its repository is archived. It installs nothing.

|                     |                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------- |
| Job / check context | `dependency-review` — not `audit`, for the same reason as the daily audit          |
| Fails on            | nothing: a finding is for a person, and the run stays green                        |
| Where it reports    | the run's step summary, and one issue per quarter that records the outcomes        |
| Re-run in a quarter | adds the fresh evidence as a comment; the issue body, with its outcomes, stays put |
| Node                | an exact literal, like the daily audit                                             |

### New dependencies: the register gate

The same criteria are applied when a dependency is added, and there they block.
Every new **direct** dependency, per manifest, needs an entry in
[`dependency-register.json`](dependency-register.json) in the same pull request:
a verdict and a reason for each of the six criteria, the version assessed, and
an outcome. Until November 2026 the `lockfile-review` comment offered a
checklist instead; seven dependencies arrived across the three repositories
with no box ticked, because nothing made the boxes matter. Here that was
`keycloak-js` (#239), assessed after the fact: kept, held at 23 to match the
Keycloak 23 server, with its move to 26 tracked in #275.

`scripts/dependency-gate.mjs` runs in the required
`lockfile-review` job and fails the pull request when an entry is missing,
malformed, or contradicts the evidence it gathers itself from the npm registry,
the GitHub API and the lockfile: an entry may not claim a criterion holds that
the evidence says does not, every unmet criterion and `needed` need a sentence,
the assessed major must match the locked one, and a cited issue must be open.
The same step fails a package version younger than the 14-day cooldown
(`minReleaseAgeDays` in `lockfile-review.json`), whatever wrote the lockfile.
The new direct dependencies are read from `package.json`, so the job also runs
in full when only that file changed. The rules are in linked-data-explorer's
[`docs/dependency-criteria.md`](https://github.com/sgort/linked-data-explorer/blob/acc/docs/dependency-criteria.md#adding-a-dependency-r1).

Besides the register and the cooldown, the job fails on the following, and no
override covers these:

- a package whose address is not the npm registry's tarball of exactly that name and
  version, or that has no integrity hash. Only a package inside the tarball of another one,
  which lists it in `bundleDependencies`, may be without both;
- another address, hash or `bundleDependencies` for a version that was already there, or a
  hash or `bundleDependencies` of a new version that differs from what the registry
  publishes;
- a link to anything but a directory of the project that the lockfile describes, or a
  package with a lockfile of its own;
- a second npm lockfile, or an `npm-shrinkwrap.json`, anywhere in the repository;
- a `package.json`, lockfile, register or `lockfile-review.json` that is not a regular file
  in git, but a symbolic link for example;
- dependencies in a `package.json` that differ from the copy of them in the lockfile.

New install scripts, new aliases (a package under another name), new links,
downgrades and licences are listed for the reviewer and do not fail the check.
When the job stops before it has a report, the comment says that the review
could not run and links to the job log.

There is no label a person can set and no bypass. A person's urgent fix goes
through a committed override with an open issue (an issue, not a pull request):
`"status": "override"` for a dependency still to assess, a `cooldownOverrides`
entry for a version too young. Renovate's security pull requests pass
automatically: the author is `renovate[bot]`, the `security` label is on the
pull request, and the GitHub API's history of the pull request shows
`renovate[bot]` adding it. The gate asks the API when it runs and, because
Renovate labels a pull request a second or so after opening it, waits up to 60
seconds for Renovate's labels. The workflow deliberately does not run on
`labeled`: a pull request opened with labels would start two runs on one
commit. Here, with no concurrency group, every check would run twice; in
linked-data-explorer, whose workflow cancels a run in progress, the cancelled
run left a required check that blocked the merge (#368 there). The gate logs
each young version in a _Cooldown exceptions_ section of the comment and job
summary. The quarterly review lists open overrides, replacements and the
previous quarter's security exceptions until they are dealt with.

One limit is known: the job runs the pull request's own copy of the gate, and
the rulesets require no approvals, so a pull request can weaken the gate by
editing it. The diff shows that.

## Exceptions

### `mcr.microsoft.com/appsvc/staticappsclient:stable` — cannot be pinned; no longer builds what ships

`Azure/static-web-apps-deploy` is a three-line wrapper. Its
`action.yml` declares `runs: using: docker, image: "Dockerfile"`, and
that Dockerfile is, at every candidate commit, identical:

```dockerfile
FROM mcr.microsoft.com/appsvc/staticappsclient:stable
COPY entrypoint.sh /entrypoint.sh
ENTRYPOINT ["sh", "/entrypoint.sh"]
```

Until [linked-data-explorer#119](https://github.com/sgort/linked-data-explorer/issues/119)
neither deploy workflow set `skip_app_build`, so `StaticSitesClient` ran
Oryx **inside** this container, and Oryx performed its own `npm install`
and build of the production bundle there, on Node 22.22.0, a version this
repository never chose, while downloading PHP 8.0.30 and Composer 2.6.2
it does not use. The floating image was the build toolchain for the
deployed artifact, resolving dependencies independently of
`package-lock.json`.

Both workflows now build on the runner from `npm ci` and pass
`skip_app_build: true`, so this container only uploads `dist/`. It
still runs unpinned on every deploy and still receives the deploy token
and the built artifact, so a compromised image could alter what is
published or exfiltrate the token. That is serious, but it no longer
decides what is in the build.

**Reachable from our side:** no. **Would require:** Microsoft
publishing digest-pinned image references, or IOU forking the action.
**Accepted risk,** reviewed when this document is next revised.

### The `@v1` ambiguity — resolved by evidence

`Azure/static-web-apps-deploy` publishes `v1` as both a tag (commit
`1a947af…`, 2021-03-03) and a branch 28 commits ahead (commit
`4d27395…`, 2024-09-11). Resolution of ambiguous refs is undocumented,
so the pinned digest was taken from a real Actions run log rather than
inferred.

This mattered specifically because of the two-environment split: acc
and production resolved the same ref independently at their own run
times, so a branch move between deploys could have sent different
action code to each from identical repository content, leaving no
trace in git history. The pin restores acc as a faithful rehearsal of
production.

It is also why this one dependency is exempted from Renovate in
`renovate.json`: Renovate's github-tags datasource resolves `v1` to
the 2021 tag, not the branch head actually pinned here, so an
automated digest update would silently revert the deploy step to
3.5-year-old code. The action has only ever published `v1`, so nothing
is lost by maintaining this pin by hand instead.

### ~~`node-version: '24'` in the deploy workflows — floats across patch releases~~ — closed

This recorded a bare `'24'` in both deploy workflows, with no `.nvmrc`,
so `setup-node` took whichever 24.x patch was current. It was also only
half the story: that pin governed tests alone, since Oryx built what
shipped on 22.22.0.

Closed with the runner build in
[linked-data-explorer#119](https://github.com/sgort/linked-data-explorer/issues/119):
both deploy workflows read an exact `24.20.0` from `.nvmrc`, which
Renovate's `nvm` manager maintains, and that version now builds the
bundle. 24.20.0 is what `'24'` resolved to on the runner at the time;
24.21.0 was still inside the 14-day cooldown.

`zizmor.yml` pins the same version as its own literal, on purpose: its
`renovate-config-validator` step needs Node 24 whatever the
application runs on, as in the other two repositories. There is still
no `engines` field.

### The runner image — `ubuntu-24.04` pins a release, not an image

Every job ran on `ubuntu-latest` until
[linked-data-explorer#119](https://github.com/sgort/linked-data-explorer/issues/119),
a label GitHub moves to a new Ubuntu release on its own schedule. All six jobs
now name `ubuntu-24.04`, so a change of OS release arrives as a diff in this
repository rather than silently under every job at once. ICTU recommendation 2.

That pins the **release**, not the image. GitHub rebuilds `ubuntu-24.04` about
weekly, and a hosted runner cannot be pinned to a digest. Here that matters less
than it looks for the shipped build: what the build depends on is pinned
separately — Node through `.nvmrc`, actions by digest, npm packages by the
lockfile — so the weekly rebuild changes the environment around the build, not
its inputs. Since the runner build landed, that environment builds what ships
too. Renovate's
`github-actions` manager documents reading a versioned `runs-on` label as a
`github-runner` dependency; confirm it is listed on the Dependency Dashboard
before relying on that.

**Reachable from our side:** the release, yes, and done; the image, no.
**Accepted risk** for the image, reviewed when this document is next revised.

### The package-manager cooldown — `.npmrc`, and where it does not reach

Renovate's `minimumReleaseAge` covers only the updates Renovate proposes.
Lock-file maintenance hands the refresh to npm, which is where the transitive
tree moves, and Renovate documents that its own cooldown cannot apply there.
Since [linked-data-explorer#119](https://github.com/sgort/linked-data-explorer/issues/119),
the root `.npmrc` sets `min-release-age=14`, so npm itself will not resolve a
version younger than 14 days. With this key present Renovate passes npm no
`--before` of its own and leaves the cutoff to npm, on its update pull requests
and on lock-file maintenance (`lib/modules/manager/npm/post-update/npm.ts`,
since renovatebot/renovate#43187). Until sgort/linked-data-explorer#373 this said Renovate takes the
stricter of two cutoffs and retries without one on `ETARGET`: the first applies
only to a `before=` key, and the retry only drops a `--before` Renovate passed
itself. **So a security fix younger than 14 days stops at npm.** Renovate raises
the pull request without waiting, npm refuses the version, and Renovate does not
retry; update the lockfile on that branch by hand with
`npm install <package>@<version> --min-release-age=0`, and say why in the pull
request. ICTU recommendation 6.

Two places it does not reach, both measured on 19 September 2026:

- **`npm ci`** ignores it on purpose (npm/cli#9281). CI only runs `npm ci`, so
  it cannot fail on it, and is not protected by it.
- **npm older than 11.10** ignores it without a warning. The Node 24 that
  `.nvmrc` names bundles npm 11.19, so this repository's own toolchain is
  covered; `scripts/check-deps.sh` warns at every dev-server start and push when
  a machine runs something older.

### The stack-free journeys — Chromium and its system packages are fetched unpinned

Since #303, both deploy jobs run the Playwright journeys tagged `@stack-free`
between the build and the deploy, against the `dist/` about to ship, served by
`vite preview` on :4174 (`npm run test:e2e:stack-free`). A failing journey
stops the job before `Deploy`, and the report and traces are uploaded with the
pinned `actions/upload-artifact`, kept 7 days. On `acc` this rides on the
required `Build and deploy ACC` check, so no ruleset change was needed.

Two downloads sit outside the pins:

- **The Chromium build** comes from Playwright's CDN. Its version is fixed by
  the locked `@playwright/test`, so it moves only when the lockfile does. It
  is fetched by that revision over HTTPS, and Playwright checks only its size
  against the server's `Content-Length`: there is no checksum, so the revision
  is pinned but the bytes are not verified. Installed by a
  package script (`npm run e2e:install-browser`), never `npx`, which could
  fetch an unpinned Playwright.
- **Its system libraries** come from the runner's apt sources (`--with-deps`),
  unpinned, like the image they install into (see the runner image above).

The journeys call no Operaton and no Keycloak. The built app does read the RONL
concepts from the backend it was built for when it loads, so the ACC job's run
makes that read-only request to the ACC backend and the production job's to the
production backend; no journey depends on the answer.

**Reachable from our side:** the browser version, yes, through the lockfile; the
apt packages, no. **Accepted risk**, reviewed when this document is next revised.

### The stack journeys — an LDE stack from another repository's action, pinned by a commit on a branch

Since #305 both deploy jobs also run the journeys that validate, deploy and
evaluate a DMN, after the stack-free ones and before `Deploy`. They run
against an LDE stack the job starts itself with linked-data-explorer's
composite action `.github/actions/lde-stack`: its backend, the released
`ghcr.io/open-regels/lde-backend` image the pinned commit names by version and
digest (since linked-data-explorer#461; nothing is built in this job), Keycloak
with LDE's CI realm, and Operaton. The browser drives
the dev server on :3000, whose `.env.development` names those ports; the
`dist/` about to ship calls the ACC or PROD backend it was built for, so it
cannot be the app under test here.

- **The pin.** LDE creates no git tags, so the action is pinned by a commit
  on LDE's `acc`, with `# acc` as its comment. `check-supply-chain` treats
  it as a recorded exception: the comment must name `acc`, and the commit
  must be in `acc`'s history
  (GitHub's compare API), not that it equals the head, which moves on.
  Renovate is disabled for it (it would look for a tag `acc`); it is bumped
  by hand, by moving the SHA and this row together. When LDE tags its
  releases, the pin moves to a release tag and the exception goes.
- **The images it starts** (the backend, Operaton, Keycloak) are pinned by
  digest in LDE's action and listed in LDE's `SECURITY-PIPELINE.md`; this
  repository takes them as they are at the pinned commit. The backend is
  LDE's stable release: moving the pin moves it.
- **No secrets.** The sign-in uses the CI realm's throwaway `lde-e2e` user,
  whose values come from the action's outputs; they open nothing outside the
  job's own containers.
- **Never a shared stack.** In CI, `e2e/localGuard.mjs` refuses a backend,
  Operaton or Keycloak that is not on the runner, and any `E2E_BASE_URL`,
  before a journey runs: both the preflight's URLs and the ones the dev
  server is served with (`VITE_BACKEND_URL`, `VITE_KEYCLOAK_URL`, from the
  environment or the `.env` files, in Vite's order). ACC and PROD share `operaton.open-regels.nl` with
  production, so a CI deploy must never reach it. By hand the documented runs
  against acceptance stay possible.

On `acc` this rides on the required `Build and deploy ACC` check, so no
ruleset change was needed. **Accepted risk:** the action is code from another
repository of ours, and the backend image it starts runs LDE's code, in a job that holds
the `pull-requests: write` token and, in `Deploy`, the Static Web Apps
deploy token, which the deploy action hands to a container on the same
runner. It is pinned by commit and reviewed in LDE's own pull requests, and
the step `Stop the LDE stack` removes its containers (the backend
included, as `lde-backend`) before `Deploy`, whatever happened above; if anything survives, that step
fails and `Deploy` does not run.

### `iou-architectuur` — known gap, deliberately deferred

Out of scope by decision on 2026-08-26, recorded so the choice stays
deliberate rather than forgotten.

Its `requirements.txt` uses `>=` floors for five of six packages and
its workflow runs `pip install --upgrade pip`, so both the
dependencies and the installer float, with no lockfile or hash file.
It has looser dependency integrity than any repo currently in scope,
and it builds the documentation site the other repos link to.

**Fix, when taken up:** a `requirements.in` of intents compiled by
`pip-compile --generate-hashes` into a fully pinned `requirements.txt`,
installed with `pip install --require-hashes`, plus a pinned pip.

## For repos adopting this template

The `Supply-chain audit` workflow passes zizmor neither `inputs:` nor
`collect:`, so it audits the whole repository — workflows, action
definitions, Dependabot config — under the action's defaults, which is
wider than the `.github/workflows/` scope used for local baselines
while developing this pin. It makes no difference in `ttl-editor`,
which has no `action.yml` and no `dependabot.yml` anywhere, but a repo
that carries composite actions (as `linked-data-explorer` or
`ronl-business-api` may) will see CI audit files this register's local
baseline never touched. Re-run the local baseline against the whole
repo, not just `.github/workflows/`, before trusting a zero-findings
comparison.
