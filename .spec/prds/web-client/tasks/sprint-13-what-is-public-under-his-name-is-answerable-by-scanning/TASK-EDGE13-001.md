# EDGE13-001 — Deploy sprint 13's Worker to docs.holocrnlib.com with a recorded rollback and a credential-free proof that documents.list is still fully guarded and leaks no list or count data unauthenticated

> Sprint: [`sprint-13-what-is-public-under-his-name-is-answerable-by-scanning`](./SPRINT.md) · Sequence: 13 · Wave: F
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 3 · TYPE: INFRA · PRIORITY: P1
> Status: ✅ Completed

Commit: 4681ddc9b7e10ba69f1f82a585fc598febac3f12
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** Sprint 13's whole point — an operator scanning his own archive and reading share state by eye — only becomes true on the real zone. Sprint 12 already ships `documents.share`/`documents.unshare` to production (EDGE12-001); sprint 13 changes the SHAPE of `documents.list` (a keyset cursor, an R1 count-only call) without touching its schema at all.

**Why it matters.** Gate step 41 is the only step where the address bar genuinely reads docs.holocrnlib.com. Without this deploy, that step would scan an archive whose list still hard-codes `nextCursor: null` and shows no public count.

**Current.** Observed live 2026-09-24 at HEAD 91c34a0af: the newest deployment is `61ed0562-e7fb-4cc2-b648-5ff543328631` (created 2026-09-22T20:51:58.555Z); a cookie-less `POST /api/trpc/documents.list` already answers `401 UNAUTHORIZED` with `private, no-store` — this guard predates sprint 13; `wrangler secret list` returns exactly 4 names; `documents.list` has never been probed by `packages/web/scripts/verify-auth-deployed.mjs` (0 matches; only `documents.byId` exists at :962).

**Desired.** The rollback target read from wrangler and recorded, a non-blocking, CONCRETELY-VALUED device-order note per R7, one build-and-deploy, and a credential-free `list-guard-no-leak` lane test proving `documents.list` stays guarded and leaks no list or count data under either call shape sprint 13 uses — with no `sharedCount` literal anywhere (R1).

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST read previousWorkerVersionId from a live `npx wrangler deployments list` and write it to `.tmp/EDGE13-001/deploy.json` BEFORE the deploy runs — never hardcode a value from this pack.
- MUST: MUST record `deviceReleaseObserved` from `.tmp/PLAT13-002/deploy.json`'s `.verified` field (or the literal `null` if that file is absent) as an INFORMATIONAL, NON-BLOCKING safety-gate note (R7) — the task MUST NOT fail solely because PLAT13-002 has not landed.
- MUST: MUST assert, credential-free, that both `POST /api/trpc/documents.list {limit:25,filters:{}}` and the R1 count-only `{limit:1,filters:{isPublic:true}}` answer `401` on 2 of 2 probes with the literal `cache-control: private, no-store` on 2 of 2 answers, `0` set-cookie, and `0` occurrences of `"documents":[` or `"totalCount"` in either body.
- NEVER: NEVER add, remove, or reference a `sharedCount` field anywhere — R1 settled the count source as an ordinary second `documents.list` call.
- NEVER: NEVER rotate a secret, add or change a binding, var, or `packages/web/wrangler.jsonc`, or run a D1 migration.
- NEVER: NEVER mutate production, and NEVER treat PLAT13-002 not having landed as fatal.
- STRICTLY: STRICTLY four files: `packages/web/scripts/verify-auth-deployed.mjs` (additive case only), `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs`, `.tmp/EDGE13-001/deploy.json`, `.tmp/EDGE13-001/red/rollback-target-and-safety-gate-note.json`.
- STRICTLY: STRICTLY the file's existing idioms in the new case: the literal ZONE constant (:69), fetchManual (:184), requirePrivateNoStore (:851), print, jsonEvidence, the Fatal fail-closed error (:100).

## SPECIFICATION

**Objective:** Ship sprint 13's landed code to docs.holocrnlib.com with the rollback target recorded before the deploy, and prove — credential-free, no production mutation — that `documents.list` stays fully guarded and leaks no list or count data under either call shape sprint 13 uses.

**Success state:** `.tmp/EDGE13-001/deploy.json` carries a previousWorkerVersionId read live before the deploy, a distinct workerVersionId and deployedAt recorded after it, and a concretely-valued deviceReleaseObserved note; the lane's `list-guard-no-leak` test (which internally spawns `verify-auth-deployed.mjs --case list-guard-no-leak`) passes against the live zone; the six credential-free inherited cases still PASS and `wrangler secret list` still returns exactly four names; and `bun test` without HOLO_DEPLOY_LIVE=1 throws (exit code `1`) on every test.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **production_zone_predeploy** (cli): The real https://docs.holocrnlib.com Worker as it serves today, pre-sprint-13 deploy — measured live this session, every value read from the zone
  - cookie-less `POST /api/trpc/documents.list` with `{"limit":5,"filters":{}}` -> HTTP 401, body `{"error":{"message":"UNAUTHORIZED","code":-32001,"data":{"code":"UNAUTHORIZED","httpStatus":401,"path":"documents.list"}}}`, `cache-control: private, no-store`
  - `npx wrangler deployments list` -> the newest entry is marked `(100%)`; observed live today as `61ed0562-e7fb-4cc2-b648-5ff543328631` (created 2026-09-22T20:51:58.555Z), READ at task time and never assumed
  - `npx wrangler secret list` -> exactly 4 names: BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB
- **sprint13_code_landed** (cli): The landed sprint-13 tree this deploy ships: PLAT13-001, LIB13-001, LIB13-002, BFF13-002, DESIGN13-001, DESIGN13-002, DESIGN13-003 reviewed and on main
  - the 7 named sprint-13 code tasks are on main
  - `git status --porcelain` at the deploy SHA prints 0 lines outside `.tmp/EDGE13-001/`
  - `packages/web/server/trpc/routers/documents.ts` still exports `list` as `protectedProcedure` with `{limit 1-50, cursor: z.string().nullish(), filters}` (:64-79) — byte-unchanged per R1/R4
- **device_release_observation_present** (cli): A test-arranged `.tmp/PLAT13-002/deploy.json` is present with `{"verified":true}`. Any pre-existing REAL file is backed up before the arrange and restored after, so this fixture never destroys PLAT13-002's own evidence
  - arrange: `[ -f .tmp/PLAT13-002/deploy.json ] && mv .tmp/PLAT13-002/deploy.json .tmp/PLAT13-002/deploy.json.bak-ac1 || true`, then `mkdir -p .tmp/PLAT13-002 && printf '{"verified":true}' > .tmp/PLAT13-002/deploy.json`
  - restore: `rm -f .tmp/PLAT13-002/deploy.json; [ -f .tmp/PLAT13-002/deploy.json.bak-ac1 ] && mv .tmp/PLAT13-002/deploy.json.bak-ac1 .tmp/PLAT13-002/deploy.json || true`
- **device_release_observation_absent** (cli): The same path with no file present at all — the boundary case for the non-blocking read (R7)
  - arrange: back up any existing file the same way, then `rm -f .tmp/PLAT13-002/deploy.json`
  - restore: `[ -f .tmp/PLAT13-002/deploy.json.bak-ac1 ] && mv .tmp/PLAT13-002/deploy.json.bak-ac1 .tmp/PLAT13-002/deploy.json || true`
- **probe_call_shapes** (cli): The two credential-free documents.list call shapes sprint 13 uses
  - `{"limit":25,"filters":{}}` — the ordinary paged-list call
  - `{"limit":1,"filters":{"isPublic":true}}` — R1's count-only call (LIB13-002's `totalCount` source)
  - no cookie is ever sent
- **default_suite_environment** (cli): A plain developer or CI checkout with HOLO_DEPLOY_LIVE unset
  - `printenv HOLO_DEPLOY_LIVE; echo "exit: $?"` prints `exit: 1`
  - `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` exists and declares 5 tests (AC-1's single test function runs both the present and absent device-observation cases internally, sequentially)

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The rollback target is read from the live deployments list and recorded before the deploy, and PLAT13-002's landing is recorded as a non-blocking, concretely-valued note

**GIVEN** production_zone_predeploy and no `.tmp/EDGE13-001/deploy.json` exists yet
**WHEN** the version id marked `(100%)` in a live `npx wrangler deployments list` is read and written as `previousWorkerVersionId`, and `.tmp/PLAT13-002/deploy.json`'s `.verified` (or the literal `null` if absent) is read and written as `deviceReleaseObserved`, before any deploy runs, exercised once with the device file present and once with it absent
**THEN** deploy.json carries a populated `previousWorkerVersionId` matching a live entry and the literal `deviceReleaseObserved: true` when the device file is present or `deviceReleaseObserved: null` when it is absent, with no `workerVersionId` key yet, and the step exits 0 in both cases

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` |
| Test function | `AC-1 rollback target recorded before deploy with a non-blocking device observation` |
| Tier | `e2e` |
| Verification service | the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API; and .tmp/PLAT13-002/deploy.json read locally under both arranged states |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API; and .tmp/PLAT13-002/deploy.json read locally under both arranged states
- **negative control** — would fail if:
  - previousWorkerVersionId is hardcoded from this pack instead of read from the live list
  - the deploy runs before this value is recorded, so it equals the post-deploy id and rollback is impossible to prove
  - the task exits non-zero or refuses to proceed merely because PLAT13-002 has not landed yet — reintroducing the fail-closed coupling R7 removed
  - deviceReleaseObserved is fabricated (e.g. always `true`) instead of read from the real arranged file each case
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `device_release_observation_present` · actor: cli_user
  - step: run `cd packages/web && npx wrangler deployments list` and read the version id marked `(100%)`
  - step: run `cat .tmp/PLAT13-002/deploy.json | jq -r .verified` against the arranged present file
  - step: write both into `.tmp/EDGE13-001/deploy.json` before deploying anything, then restore the arranged file
  - must_observe: previousWorkerVersionId matching `^[0-9a-f-]{36}$`, equal to the live `(100%)` entry at that moment, written while the file has no workerVersionId yet
  - must_observe: the literal `"deviceReleaseObserved": true` in `.tmp/EDGE13-001/deploy.json`
  - must_observe: `1` file at `.tmp/EDGE13-001/deploy.json` with a non-empty previousWorkerVersionId string
  - must_not_observe: an id absent from the live deployments list (an invented value)
  - must_not_observe: a workerVersionId key present before the deploy runs
  - must_not_observe: the literal `"deviceReleaseObserved": null` while the arranged file holds `verified:true`
  - must_not_observe: an empty (0-byte) or missing `.tmp/EDGE13-001/deploy.json`
- **case 2** — start `device_release_observation_absent` · actor: cli_user
  - step: with `.tmp/PLAT13-002/deploy.json` confirmed absent, run `cd packages/web && npx wrangler deployments list` and read the version id marked `(100%)`
  - step: attempt the same read of `.tmp/PLAT13-002/deploy.json` and observe it is absent
  - step: write both into `.tmp/EDGE13-001/deploy.json`, then restore any backed-up file
  - must_observe: previousWorkerVersionId matching `^[0-9a-f-]{36}$` from the same live read
  - must_observe: the literal `"deviceReleaseObserved": null` in `.tmp/EDGE13-001/deploy.json`
  - must_observe: exit code `0` — the absent device file is not fatal (R7)
  - must_not_observe: a non-zero exit or a thrown error solely because the device file is absent
  - must_not_observe: the literal `"deviceReleaseObserved": true` or `"deviceReleaseObserved": false` fabricated with no source file to read
  - must_not_observe: an empty (0-byte) or missing `.tmp/EDGE13-001/deploy.json`

</details>

### AC-2 — The deploy ships the sprint-13-landed tree and records a distinct version

**GIVEN** AC-1's deploy.json exists and sprint13_code_landed is on main
**WHEN** `cd packages/web && pnpm run deploy` (`vinext build && wrangler deploy`) runs, after which `workerVersionId` and `deployedAt` are read back from a fresh `npx wrangler deployments list` and recorded
**THEN** deploy.json carries exactly previousWorkerVersionId, workerVersionId, deployedAt, and deviceReleaseObserved, all populated; workerVersionId equals the newest `(100%)` entry and is distinct from previousWorkerVersionId

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` |
| Test function | `AC-2 deploy records a distinct version from the landed tree` |
| Tier | `e2e` |
| Verification service | the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API
- **negative control** — would fail if:
  - workerVersionId is invented rather than read back from a real wrangler deployments list call
  - the deploy runs with an empty or absent deploy.json and the record is written later from memory
  - wrangler deploy runs bare instead of via pnpm run deploy, shipping a stale build
- **evidence**: stdout (capture required: True)
- **case 1** — start `sprint13_code_landed` · actor: cli_user
  - step: run `cd packages/web && pnpm run deploy` from the landed tree
  - step: re-read `npx wrangler deployments list` and record workerVersionId and deployedAt
  - must_observe: exit code `0` and a new `Current Version ID` printed by wrangler
  - must_observe: `1` new deployment entry compared with the pre-deploy list
  - must_observe: workerVersionId equal to the newest `(100%)` entry, and different from previousWorkerVersionId
  - must_observe: deploy.json holding `4` populated keys: previousWorkerVersionId, workerVersionId, deployedAt, deviceReleaseObserved
  - must_not_observe: workerVersionId equal to previousWorkerVersionId
  - must_not_observe: no new deployment entry after the command (`0` new entries — a deploy that never happened)
  - must_not_observe: a changed `packages/web/wrangler.jsonc` in the same diff

</details>

### AC-3 — The credential-free list-guard-no-leak lane test proves documents.list stays guarded and leaks no list or count data under either call shape

**GIVEN** the deployed zone after this task's deploy, with production_zone_predeploy's 401 baseline already observed
**WHEN** this task's own lane test `list-guard-no-leak` runs (`HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "list-guard-no-leak"`), which internally spawns `node packages/web/scripts/verify-auth-deployed.mjs --case list-guard-no-leak` against the literal zone with no cookie, probing both `{limit:25,filters:{}}` and the R1 count-only `{limit:1,filters:{isPublic:true}}` shapes, and asserts on the child's PASS line and exit code
**THEN** the lane test passes because the spawned case prints `list-guard-no-leak: PASS` and exits `0`, having observed `401` on 2 of 2 probes, the literal `cache-control: private, no-store` on 2 of 2 answers, `0` set-cookie headers, and `0` occurrences of `"documents":[` or `"totalCount"` in either body

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` |
| Test function | `list-guard-no-leak` |
| Tier | `e2e` |
| Verification service | the real docs.holocrnlib.com zone, post-deploy (no local, no wrangler-dev, no base-URL override) |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "list-guard-no-leak"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real docs.holocrnlib.com zone, post-deploy (no local, no wrangler-dev, no base-URL override)
- **negative control** — would fail if:
  - the probe runs against wrangler dev or a local workerd stub instead of the literal zone
  - the PASS line is printed statically without parsing the real statuses and headers
  - the assertion accepts any 4xx instead of the literal 401
  - the body-substring check is skipped, letting a future regression leak totalCount or the row array through an auth failure and still print PASS
  - the R1 count-only shape is never probed, leaving LIB13-002's new call shape unverified
- **evidence**: stdout (capture required: True)
- **case 1** — start `probe_call_shapes` · actor: cli_user
  - step: POST `/api/trpc/documents.list` with `{"limit":25,"filters":{}}`, content-type application/json, NO cookie
  - step: POST `/api/trpc/documents.list` with `{"limit":1,"filters":{"isPublic":true}}`, NO cookie
  - step: read status, cache-control, set-cookie, and grep each body for `"documents":[` and `"totalCount"`
  - must_observe: the literal line `list-guard-no-leak: PASS` with exit code `0`
  - must_observe: `401` on 2 of 2 probes
  - must_observe: the literal `cache-control: private, no-store` on 2 of 2 answers
  - must_observe: `0` `set-cookie` headers across both answers
  - must_observe: `0` occurrences of `"documents":[` or `"totalCount"` across both bodies
  - must_not_observe: `200` on either probe
  - must_not_observe: a `"totalCount"` or `"documents":[` substring anywhere in either body
  - must_not_observe: the literal line `list-guard-no-leak: FAIL`
  - must_not_observe: an `unknown case: list-guard-no-leak` error or `0` lines of output — the case not yet registered (today's actual state before this task lands)

</details>

### AC-4 — The deploy widened nothing: the six inherited cases still pass and the secret and config surface is unchanged

**GIVEN** the deployed zone after this task's deploy
**WHEN** each of the six credential-free inherited verifier cases is run against the literal zone, `npx wrangler secret list` is read, and the task's tracked diff is inspected
**THEN** `operator-redirect`, `public-contract`, `hostile-freeze`, `signup-closed`, `reading-column-boundary` and `share-procedures-deployed` each print `<case>: PASS` and exit `0`; the secret list names exactly 4 secrets; and `0` tracked changes land under wrangler.jsonc, migrations, packages/platform, or packages/docs-reader

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` |
| Test function | `AC-4 inherited cases pass and the secret and config surface is unchanged` |
| Tier | `e2e` |
| Verification service | the real docs.holocrnlib.com zone and the real Cloudflare account secret store via wrangler |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real docs.holocrnlib.com zone and the real Cloudflare account secret store via wrangler
- **negative control** — would fail if:
  - an existing case body is amended to keep it green instead of proving it survived unmodified
  - a new secret, binding, or var is added to make the deploy work, widening the four-name surface
  - any inherited case is stubbed to print PASS without reaching the zone
  - a wrangler.jsonc, migration, or packages/platform change is included in the diff and left unmentioned
- **evidence**: stdout (capture required: True)
- **case 1** — start `production_zone_predeploy` · actor: cli_user
  - step: run the 6 inherited cases in turn: operator-redirect, public-contract, hostile-freeze, signup-closed, reading-column-boundary, share-procedures-deployed
  - step: run `npx wrangler secret list` in packages/web
  - step: inspect the tracked diff over wrangler.jsonc, migrations, packages/platform, packages/docs-reader
  - must_observe: `6` `<case>: PASS` lines, each exit `0`
  - must_observe: exactly `4` secret names: BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB
  - must_observe: `0` changed paths under wrangler.jsonc, migrations, packages/platform, packages/docs-reader
  - must_not_observe: a 5th secret name
  - must_not_observe: any `<case>: FAIL` line
  - must_not_observe: a changed wrangler.jsonc, migrations, platform, or docs-reader path
  - must_not_observe: `0` `<case>: PASS` lines — the cases never ran (today's state before any case executes)

</details>

### AC-5 — Without HOLO_DEPLOY_LIVE=1 every test in the lane throws a named error, so pnpm test and CI never touch production

**GIVEN** default_suite_environment — a checkout with HOLO_DEPLOY_LIVE unset
**WHEN** this test spawns a real child `bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` with HOLO_DEPLOY_LIVE deleted from the CHILD's environment (the outer AC-5 test itself still runs under HOLO_DEPLOY_LIVE=1 so it can reach its own body)
**THEN** the child's `5` tests fail with the literal message `set HOLO_DEPLOY_LIVE=1 to run this lane against production`, the child exits with code `1`, `0` tests are skipped, and `0` requests reach docs.holocrnlib.com

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` |
| Test function | `AC-5 the ungated lane throws and never touches production` |
| Tier | `e2e` |
| Verification service | a real child bun test process, spawned by AC-5's own test, with HOLO_DEPLOY_LIVE deleted from the child's environment only (no network reached) |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: a real child bun test process, spawned by AC-5's own test, with HOLO_DEPLOY_LIVE deleted from the child's environment only (no network reached)
- **negative control** — would fail if:
  - the lane uses test.skip instead of throwing
  - the gate check sits after the first probe, so an ungated run still reaches production before failing
  - the gate message is empty or unnamed
  - the ungated assertion is stubbed by asserting on a recorded log instead of spawning a real child process
- **evidence**: stdout (capture required: True)
- **case 1** — start `default_suite_environment` · actor: cli_user
  - step: AC-5's own test spawns a real child `bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` with HOLO_DEPLOY_LIVE deleted from the child's env
  - step: read the child's exit code, stdout and stderr
  - step: grep the lane file for test.skip, it.skip and .todo
  - must_observe: `5` occurrences of the literal `set HOLO_DEPLOY_LIVE=1 to run this lane against production`
  - must_observe: a non-zero child exit code (`1`)
  - must_observe: `0` pass in the child's bun summary, with `5` fail
  - must_observe: `0` matches for test.skip, it.skip and .todo in the lane file
  - must_observe: `0` occurrences of `zone: https://docs.holocrnlib.com` in the child's output
  - must_not_observe: a `(skip)` or `(todo)` marker
  - must_not_observe: `0 fail` — a green ungated run (exit code `0`)
  - must_not_observe: `list-guard-no-leak: PASS` in the child's output
  - must_not_observe: an empty child output with exit code `0`

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | previousWorkerVersionId is the id the live wrangler deployments list marked (100%) before the deploy, and deviceReleaseObserved reads the literal true when the device file is present or the literal null when it is absent. | AC-1 | e2e | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "AC-1"` |
| TC-2 | workerVersionId equals the newest (100%) entry after pnpm run deploy and is distinct from previousWorkerVersionId. | AC-2 | e2e | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "AC-2"` |
| TC-3 | Against the literal zone, cookie-less documents.list under both call shapes answers 401 on 2 of 2 probes with cache-control: private, no-store on 2 of 2 answers, 0 set-cookie, and 0 leaked list/count substrings — the lane's list-guard-no-leak test passes because the spawned case exits 0 printing list-guard-no-leak: PASS. | AC-3 | e2e | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "list-guard-no-leak"` |
| TC-4 | The six credential-free inherited verifier cases still print PASS after the deploy, wrangler secret list still returns exactly four names, and no wrangler.jsonc, migration, platform, or docs-reader path is in the diff. | AC-4 | e2e | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "AC-4"` |
| TC-5 | An ungated run fails closed with exit code 1: every test throws the named HOLO_DEPLOY_LIVE=1 error, nothing is skipped, and the lane file contains zero test.skip / it.skip / .todo markers. | AC-5 | e2e | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "AC-5"` |

## READING LIST (canonical pattern first)

- `packages/web/scripts/verify-auth-deployed.mjs` :1-102, 184-230, 840-862, 960-975, 1026-1062 — the literal ZONE constant (:69), WORKER_NAME (:81), PROBE_UUID/FORGED_COOKIE (:842-844), fetchManual (:184), requirePrivateNoStore (:851), the Fatal fail-closed error (:100), and CASES/CASE_RUNNERS/main (:91, :1026) where list-guard-no-leak is registered
- `packages/web/server/trpc/routers/documents.ts` :1-10, 44, 64-79 — the byte-unchanged list procedure this task proves stays guarded, read only to confirm, never to change
- `packages/web/wrangler.jsonc` :1-77 — the pinned account, the holocron-web name (:3), the docs.holocrnlib.com custom domain (:33), the D1 binding. READ ONLY
- `packages/web/package.json` :13 — the deploy script (`vinext build && wrangler deploy`)
- `.spec/prds/web-client/tasks/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/SPRINT.md` gate steps 38-41 — the four verbatim gate steps this task owns and the first-contact step it is exercised by
- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/TASK-EDGE12-001.md` :whole file — the landed precedent for this exact shape — AC-3's own test_file/verify route through the lane's .test.mjs wrapper, exactly like EDGE12-001's AC-3
- `.tmp/kb-sprint-tasks-plan/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/CONTEXT.md` :191-220 — RULINGS R1-R8 that reshaped this task in the correction round

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/scripts/verify-auth-deployed.mjs (MODIFY)
- packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs (NEW)
- .tmp/EDGE13-001/deploy.json (NEW)
- .tmp/EDGE13-001/red/rollback-target-and-safety-gate-note.json (NEW)

**WRITE-PROHIBITED**

- packages/web/wrangler.jsonc
- packages/web/proxy.ts
- packages/web/server/**
- packages/web/app/**
- packages/web/components/**
- packages/web/migrations/**
- packages/web/package.json
- packages/platform/**
- packages/docs-reader/**
- .spec/e2e-policy/**
- packages/web/e2e/sprint-11/**
- packages/web/e2e/sprint-12/**
- packages/web/scripts/verify-auth-deployed.mjs — every existing case body (operator-redirect, public-contract, hostile-freeze, signup-closed, sign-in-cpu, reading-column-boundary, share-procedures-deployed); the new case is additive only (see NOTES)

## CAPABILITY CHAIN

- **touches**: CAP-EDGE-01, CAP-BFF-04
- **provide**: holocron-web at the sprint-12-and-sprint-13 landed SHA on https://docs.holocrnlib.com — the zone gate step 41's address bar reads
- **provide**: the lane's list-guard-no-leak test (spawning verify-auth-deployed.mjs --case list-guard-no-leak) — the credential-free proof that documents.list stays 401-guarded and leaks no list/count data unauthenticated, under both the paged-list and R1 count-only call shapes
- **provide**: .tmp/EDGE13-001/deploy.json {previousWorkerVersionId, workerVersionId, deployedAt, deviceReleaseObserved} — the recorded rollback target and a non-blocking, concretely-valued device-order observation
- **consume**: PLAT13-002 (mastra-planner's device release — observed as a non-blocking safety-gate note per R7, not a hard dependency)
- **consume**: PLAT13-001, LIB13-001, LIB13-002, BFF13-002, DESIGN13-001/002/003 (the sprint-13 code this deploy ships)
- **consume**: EDGE12-001 (sprint 12's own Worker deploy, already landed — this task re-runs its cases as inherited regression checks, never re-authors them)
- **consume**: the existing deployed surface: four secrets, one custom domain, one D1 binding — all unchanged
- **boundary_contract**: THE ORDER IS THE PROOF FOR THE ROLLBACK, NOT FOR THE DEVICE. previousWorkerVersionId is read and recorded BEFORE wrangler deploy runs. PLAT13-002's landing is only OBSERVED and recorded (R7), never blocked on.
- **boundary_contract**: Every assertion runs against the LITERAL https://docs.holocrnlib.com — no base-URL override, no wrangler-dev fallback, no local workerd substitute.
- **boundary_contract**: 100% credential-free: only the two documents.list call shapes sprint 13 uses. No cookie, no password, no production mutation.
- **boundary_contract**: No new binding, secret, var or D1 migration. If the implementer finds itself editing packages/web/wrangler.jsonc, the sprint's scope changed and the task must STOP and report blocked.
- **boundary_contract**: documents.ts stays byte-unchanged (R1/R4) — this task proves CONTINUITY of the existing guard, not a new procedure's existence; there is no 404-to-401 flip to seal and none is fabricated.

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/tasks/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/SPRINT.md (gate steps 38-41)
- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/TASK-EDGE12-001.md
- AGENTS.md § Deploy Policy
- .tmp/kb-sprint-tasks-plan/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/CONTEXT.md §9 (R1, R3, R4, R7)

**Interaction notes**

- ORDER: (1) write the new case and the lane; (2) AC-1's single test function runs the present-fixture case then the absent-fixture case sequentially, each arranging/restoring .tmp/PLAT13-002/deploy.json around a real read; (3) cd packages/web && pnpm run deploy; (4) record workerVersionId + deployedAt; (5) run the lane's list-guard-no-leak test — it spawns the script's --case list-guard-no-leak as a child and asserts PASS/exit 0; (6) the six inherited cases, the secret list; (7) HOLO_DEPLOY_LIVE=1 bun test for the whole lane.
- AC-1 FIXTURE SAFETY: always back up any REAL .tmp/PLAT13-002/deploy.json before arranging a test value, and restore it in a finally block.
- NEW CASE, ADDITIVE ONLY: the case `list-guard-no-leak` is added as one new entry in CASES and CASE_RUNNERS in verify-auth-deployed.mjs, plus its runner function — no existing case body is touched. Reuse fetchManual + requirePrivateNoStore + print + jsonEvidence; probe both call shapes in one case; on anything other than 401 call fail() naming the shape that leaked; read set-cookie with res.headers.getSetCookie() and assert .length === 0; grep each raw body text for the literal substrings `"documents":[` and `"totalCount"` and assert 0 occurrences.
- AC-3 ROUTING (repair round 3): AC-3's own test_file/verify is the lane's .test.mjs wrapper filtered by the token `list-guard-no-leak`, exactly like EDGE12-001's AC-3 — never the raw `verify-auth-deployed.mjs` script path directly, because the script is not itself a declared test file in write_allowed's test-lane sense. The `list-guard-no-leak` test body spawns the script as a child process (`node packages/web/scripts/verify-auth-deployed.mjs --case list-guard-no-leak`) and asserts on the child's stdout PASS line and exit code — the script itself is still additively modified per WRITE-ALLOWED, but it is exercised THROUGH the lane test, not as a standalone verify target.
- AC-5 SELF-TEST SHAPE: AC-5's own outer verify command runs WITH HOLO_DEPLOY_LIVE=1 set (otherwise AC-5's own test body would throw before it even reaches its logic), and that test body spawns a CHILD bun test process on this same file with HOLO_DEPLOY_LIVE deleted from ONLY the child's environment. No recursion: the gate throws as the FIRST statement of every test in the child, AC-5's included, so the child never spawns a grandchild.

**Pattern:** Record the rollback target, deploy the landed tree, re-run a credential-free continuity probe for GREEN — the SHELL07-013 / EDGE11-001 / EDGE12-001 pattern, narrowed to a non-blocking, concretely-valued safety-gate note instead of a fail-closed device-before-Worker precondition (R7).

**Pattern source:** `packages/web/scripts/verify-auth-deployed.mjs:851-975 (requirePrivateNoStore, documents.byId probe shape); packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs (once landed, the sprint-12 sibling lane — AC-3's exact routing precedent)`

**Anti-pattern:** Deploying before previousWorkerVersionId is recorded; hardcoding previousWorkerVersionId; blocking the deploy on PLAT13-002 not having landed (R7 violation); inventing a sharedCount literal (R1 violation); treating any 4xx as guarded instead of the literal 401; amending an existing case body; test.skip instead of a thrown gate error; a must_observe with no concrete literal or count; a write_allowed annotation carrying anything other than `(NEW)` or `(MODIFY)`; routing an AC's verify at a raw script path instead of through the lane's own test file.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/EDGE13-001/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 rollback + safety-gate note | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "AC-1"` | previousWorkerVersionId populated and equal to the live (100%) entry; deviceReleaseObserved literally true (present case) then literally null (absent case); no workerVersionId yet |
| AC-2 deploy | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "AC-2"` | exit 0; workerVersionId new and distinct; deployedAt populated |
| AC-3 GREEN, credential-free, via the lane | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "list-guard-no-leak"` | exit 0; the lane test's spawned child prints list-guard-no-leak: PASS; 401 on 2/2, cache-control: private, no-store on 2/2, 0 set-cookie, 0 leaked substrings |
| AC-4 nothing widened | `for c in operator-redirect public-contract hostile-freeze signup-closed reading-column-boundary share-procedures-deployed; do node packages/web/scripts/verify-auth-deployed.mjs --case $c; done; cd packages/web && npx wrangler secret list` | 6 PASS lines; exactly 4 secret names |
| AC-5 self-test, outer gated | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "AC-5"` | exit 0; the test's own spawned child exits 1 with 5 failures each naming the HOLO_DEPLOY_LIVE gate |
| raw ungated lane (black-box, for a human running pnpm test) | `bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` | exit code 1; 5 failures each naming the HOLO_DEPLOY_LIVE gate; 0 skipped |
| full lane | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` | exit 0; 5 pass, AC-1, AC-2, list-guard-no-leak, AC-4, AC-5, against the live zone and account |
| lint (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error scripts/verify-auth-deployed.mjs e2e/sprint-13/edge13-deploy-live.test.mjs` | exit 0 |
| typecheck (web) | `pnpm --filter @holocron/web typecheck` | exit 0 |
| boundaries (web) | `pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope: nothing widened | `git diff --name-only main...HEAD -- packages/web/wrangler.jsonc packages/web/proxy.ts packages/web/migrations packages/platform packages/docs-reader .spec/e2e-policy` | 0 lines |
| scope: write_allowed | `git diff --name-only` | a subset of WRITE-ALLOWED — the two tracked files plus .tmp/EDGE13-001/** |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: A wrangler deploy to the production holocron-web Worker and a credential-free probe of the deployed tRPC router are Worker/account-level work (the SHELL07-013 / EDGE11-001 / EDGE12-001 precedent). This lens measured the live zone this session — documents.list already 401-guarded today, the newest deployment id, the four-secret surface — so the ACs assert values it observed, not values it assumed.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/EDGE13-001/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file and names its test_function token (a `-t "<token>"` grep) — the raw script path is never itself an AC's verify target
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section, and no reintroduction of a `sharedCount` field (R1) or a fail-closed device-before-Worker precondition (R7)
- Every must_observe carries a concrete literal, count, or value — no bare "holds true/false/null" or unanchored assertions
- Every `write_allowed` annotation is exactly `(NEW)` or `(MODIFY)` — no path-breaking detail in the parentheses

## DEPENDENCIES

- Depends on: PLAT13-001, PLAT13-002, LIB13-001, LIB13-002, BFF13-002, DESIGN13-001, DESIGN13-002, DESIGN13-003
- Blocks: —

## CODING STANDARDS

- AGENTS.md § Deploy Policy
- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: list-guard-holds-after-sprint-13-worker-deploy — documents.list stays 401-guarded with no list/count data leak and the deploy's rollback target is recorded

- GATE OWNERSHIP: this task owns gate steps 38 (rollback target + non-blocking device note), 39 (deploy), and 40 (GREEN, credential-free, nothing widened). Step 41 is first contact and binds no flow, but this task is among those it exercises.

- REPAIR ROUND 1 (flow-closure): `write_allowed`'s `packages/web/scripts/verify-auth-deployed.mjs` entry previously carried a long parenthetical, which broke path matching. Every `write_allowed` annotation is now exactly `(NEW)` or `(MODIFY)`. AC-5/TC-5's `verify` field was corrected to `HOLO_DEPLOY_LIVE=1 bun test ... -t "AC-5"`.

- REPAIR ROUND 2: an intermediate re-delivery accidentally stripped every `scenario` object from this trailing REQUIREMENT-CONTRACT block's `requirements` array and left `fixtures` out of sync. Restored in full, rendered identically from the same object as block 1.

- REPAIR ROUND 3 (this delivery): AC-3 and TC-3 previously pointed their `test_file`/`verify` directly at the raw script `packages/web/scripts/verify-auth-deployed.mjs --case list-guard-no-leak`, which is not a declared lane test file and registered as `BROAD_PROOF_COMMAND`. AC-3's `test_file` is now `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs`, its `test_function` is the token `list-guard-no-leak`, and its `verify` is `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t "list-guard-no-leak"` — matching EDGE12-001's AC-3 shape exactly. TC-3 carries the identical verify. The `list-guard-no-leak` test body still spawns the script as a child process and asserts on its PASS line and exit code; every scenario (negative_control, evidence, cases, must_observe, must_not_observe) is unchanged from the prior delivery.

- CORRECTION-ROUND HISTORY (still applicable): an earlier wave-2 draft of this task depended hard on PLAT13-002 landing first because trpc-planner's then-current BFF13-001 made `sharedCount` a fail-closed device-emitted field. R1 (§9) settled the count source as an ordinary second `documents.list` call instead — no `sharedCount` field exists anywhere — which removed that hard ordering. R4 dropped BFF13-001 outright. R7 confirmed both deploys must land before first contact but that their relative order is not load-bearing for correctness.

- NO CREDENTIAL-FREE EXISTENCE FLIP IS AVAILABLE FOR THIS DEPLOY, UNLIKE EDGE12-001. `documents.ts` stays byte-unchanged (R1/R4): sprint 13 changes device-side pagination and count semantics, not the tRPC schema surface. So this task's live proof is a CONTINUITY/no-leak regression case against a genuinely unclosed gap (`documents.list` has never been probed by verify-auth-deployed.mjs), not an invented RED-to-GREEN transition.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "EDGE13-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "production_zone_predeploy": {
   "description": "The real https://docs.holocrnlib.com Worker as it serves today, pre-sprint-13 deploy — measured live this session by cloudflare-workers-planner, every value read from the zone and none taken from this pack",
   "seed_method": "cli",
   "records": [
    "cookie-less `POST /api/trpc/documents.list` with `{\"limit\":5,\"filters\":{}}` -> HTTP 401, body `{\"error\":{\"message\":\"UNAUTHORIZED\",\"code\":-32001,\"data\":{\"code\":\"UNAUTHORIZED\",\"httpStatus\":401,\"path\":\"documents.list\"}}}`, `cache-control: private, no-store` — captured live 2026-09-24",
    "`npx wrangler deployments list` in packages/web -> the newest entry is marked `(100%)`; observed live today as `61ed0562-e7fb-4cc2-b648-5ff543328631` (created 2026-09-22T20:51:58.555Z), READ at task time and never assumed",
    "`npx wrangler secret list` -> exactly 4 names: BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB"
   ]
  },
  "sprint13_code_landed": {
   "description": "The landed sprint-13 tree this deploy ships: PLAT13-001, LIB13-001, LIB13-002, BFF13-002, DESIGN13-001, DESIGN13-002, DESIGN13-003 reviewed and on main ahead of wave F",
   "seed_method": "cli",
   "records": [
    "the 7 named sprint-13 code tasks are on main",
    "`git status --porcelain` at the deploy SHA prints 0 lines outside `.tmp/EDGE13-001/`",
    "`packages/web/server/trpc/routers/documents.ts` still exports `list` as `protectedProcedure` with `{limit 1-50, cursor: z.string().nullish(), filters}` (:64-79) — byte-unchanged per R1/R4"
   ]
  },
  "device_release_observation_present": {
   "description": "A test-arranged `.tmp/PLAT13-002/deploy.json` is present with `{\"verified\":true}`. Any pre-existing REAL file is backed up before the arrange and restored after, so this fixture never destroys PLAT13-002's own evidence — it proves EDGE13-001's own read-and-copy logic, not PLAT13-002's real completion",
   "seed_method": "cli",
   "records": [
    "arrange: `[ -f .tmp/PLAT13-002/deploy.json ] && mv .tmp/PLAT13-002/deploy.json .tmp/PLAT13-002/deploy.json.bak-ac1 || true`, then `mkdir -p .tmp/PLAT13-002 && printf '{\"verified\":true}' > .tmp/PLAT13-002/deploy.json`",
    "restore: `rm -f .tmp/PLAT13-002/deploy.json; [ -f .tmp/PLAT13-002/deploy.json.bak-ac1 ] && mv .tmp/PLAT13-002/deploy.json.bak-ac1 .tmp/PLAT13-002/deploy.json || true`"
   ]
  },
  "device_release_observation_absent": {
   "description": "The same path with no file present at all — the boundary case for the non-blocking read (R7). Any pre-existing REAL file is backed up before and restored after, identically to the present fixture",
   "seed_method": "cli",
   "records": [
    "arrange: back up any existing `.tmp/PLAT13-002/deploy.json` the same way as device_release_observation_present, then `rm -f .tmp/PLAT13-002/deploy.json` so the path is absent",
    "restore: `[ -f .tmp/PLAT13-002/deploy.json.bak-ac1 ] && mv .tmp/PLAT13-002/deploy.json.bak-ac1 .tmp/PLAT13-002/deploy.json || true`"
   ]
  },
  "probe_call_shapes": {
   "description": "The two credential-free documents.list call shapes sprint 13 uses, so no real document, account, or credential is ever named in a script",
   "seed_method": "cli",
   "records": [
    "`{\"limit\":25,\"filters\":{}}` — the ordinary paged-list call",
    "`{\"limit\":1,\"filters\":{\"isPublic\":true}}` — R1's count-only call (LIB13-002's `totalCount` source)",
    "no cookie is ever sent — this task probes only the unauthenticated boundary"
   ]
  },
  "default_suite_environment": {
   "description": "A plain developer or CI checkout with HOLO_DEPLOY_LIVE unset — the environment `pnpm test` runs in",
   "seed_method": "cli",
   "records": [
    "`printenv HOLO_DEPLOY_LIVE; echo \"exit: $?\"` prints `exit: 1` — the variable is absent",
    "`packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` exists and declares 5 tests (AC-1's single test function runs both the present and absent device-observation cases internally, sequentially)"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN production_zone_predeploy and no `.tmp/EDGE13-001/deploy.json` exists yet WHEN the version id marked `(100%)` in a live `npx wrangler deployments list` is read and written as `previousWorkerVersionId`, and `.tmp/PLAT13-002/deploy.json`'s `.verified` (or the literal `null` if absent) is read and written as `deviceReleaseObserved`, before any deploy runs, exercised once present and once absent THEN deploy.json carries a populated `previousWorkerVersionId` matching a live entry and the literal `deviceReleaseObserved: true` when present or `deviceReleaseObserved: null` when absent, with no `workerVersionId` key yet, and the step exits 0 in both cases",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs",
   "test_function": "AC-1 rollback target recorded before deploy with a non-blocking device observation",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t \"AC-1\"",
   "test_tier": "e2e",
   "verification_service": "the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API; and .tmp/PLAT13-002/deploy.json read locally under both arranged states",
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API; and .tmp/PLAT13-002/deploy.json read locally under both arranged states",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "previousWorkerVersionId is hardcoded from this pack instead of read from the live list",
      "the deploy runs before this value is recorded, so it equals the post-deploy id and rollback is impossible to prove",
      "the task exits non-zero or refuses to proceed merely because PLAT13-002 has not landed yet — reintroducing the fail-closed coupling R7 removed",
      "deviceReleaseObserved is fabricated (e.g. always true) instead of read from the real arranged file each case"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "device_release_observation_present",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `cd packages/web && npx wrangler deployments list` and read the version id marked `(100%)`",
        "run `cat .tmp/PLAT13-002/deploy.json | jq -r .verified` against the arranged present file",
        "write both into `.tmp/EDGE13-001/deploy.json` before deploying anything, then restore the arranged file"
       ]
      },
      "end_state": {
       "must_observe": [
        "previousWorkerVersionId matching `^[0-9a-f-]{36}$`, equal to the live `(100%)` entry at that moment, written while the file has no workerVersionId yet",
        "the literal `\"deviceReleaseObserved\": true` in `.tmp/EDGE13-001/deploy.json`",
        "1 file at `.tmp/EDGE13-001/deploy.json` with a non-empty previousWorkerVersionId string"
       ],
       "must_not_observe": [
        "an id absent from the live deployments list (an invented value)",
        "a workerVersionId key present before the deploy runs",
        "the literal `\"deviceReleaseObserved\": null` while the arranged file holds `verified:true`",
        "an empty (0-byte) or missing `.tmp/EDGE13-001/deploy.json`"
       ]
      }
     },
     {
      "start_ref": "device_release_observation_absent",
      "action": {
       "actor": "cli_user",
       "steps": [
        "with `.tmp/PLAT13-002/deploy.json` confirmed absent, run `cd packages/web && npx wrangler deployments list` and read the version id marked `(100%)`",
        "attempt the same read of `.tmp/PLAT13-002/deploy.json` and observe it is absent",
        "write both into `.tmp/EDGE13-001/deploy.json`, then restore any backed-up file"
       ]
      },
      "end_state": {
       "must_observe": [
        "previousWorkerVersionId matching `^[0-9a-f-]{36}$` from the same live read",
        "the literal `\"deviceReleaseObserved\": null` in `.tmp/EDGE13-001/deploy.json`",
        "exit code `0` — the absent device file is not fatal (R7)"
       ],
       "must_not_observe": [
        "a non-zero exit or a thrown error solely because the device file is absent",
        "the literal `\"deviceReleaseObserved\": true` or `\"deviceReleaseObserved\": false` fabricated with no source file to read",
        "an empty (0-byte) or missing `.tmp/EDGE13-001/deploy.json`"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN AC-1's deploy.json exists and sprint13_code_landed is on main WHEN `cd packages/web && pnpm run deploy` runs, after which workerVersionId and deployedAt are read back from a fresh `npx wrangler deployments list` and recorded THEN deploy.json carries exactly previousWorkerVersionId, workerVersionId, deployedAt, and deviceReleaseObserved, all populated; workerVersionId equals the newest `(100%)` entry and is distinct from previousWorkerVersionId",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs",
   "test_function": "AC-2 deploy records a distinct version from the landed tree",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t \"AC-2\"",
   "test_tier": "e2e",
   "verification_service": "the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API",
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "workerVersionId is invented rather than read back from a real wrangler deployments list call",
      "the deploy runs with an empty or absent deploy.json and the record is written later from memory",
      "wrangler deploy runs bare instead of via pnpm run deploy, shipping a stale build"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "sprint13_code_landed",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `cd packages/web && pnpm run deploy` from the landed tree",
        "re-read `npx wrangler deployments list` and record workerVersionId and deployedAt"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code 0 and a new `Current Version ID` printed by wrangler",
        "1 new deployment entry compared with the pre-deploy list",
        "workerVersionId equal to the newest `(100%)` entry, and different from previousWorkerVersionId",
        "deploy.json holding 4 populated keys: previousWorkerVersionId, workerVersionId, deployedAt, deviceReleaseObserved"
       ],
       "must_not_observe": [
        "workerVersionId equal to previousWorkerVersionId",
        "no new deployment entry after the command (0 new entries — a deploy that never happened)",
        "a changed packages/web/wrangler.jsonc in the same diff"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the deployed zone after this task's deploy, with production_zone_predeploy's 401 baseline already observed WHEN this task's own lane test `list-guard-no-leak` runs (`HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t \"list-guard-no-leak\"`), which internally spawns `node packages/web/scripts/verify-auth-deployed.mjs --case list-guard-no-leak` against the literal zone with no cookie, probing both `{limit:25,filters:{}}` and the R1 count-only `{limit:1,filters:{isPublic:true}}` shapes, and asserts on the child's PASS line and exit code THEN the lane test passes because the spawned case prints `list-guard-no-leak: PASS` and exits 0, having observed 401 on 2 of 2 probes, the literal `cache-control: private, no-store` on 2 of 2 answers, 0 set-cookie headers, and 0 occurrences of `\"documents\":[` or `\"totalCount\"` in either body",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs",
   "test_function": "list-guard-no-leak",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t \"list-guard-no-leak\"",
   "test_tier": "e2e",
   "verification_service": "the real docs.holocrnlib.com zone, post-deploy (no local, no wrangler-dev, no base-URL override)",
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real docs.holocrnlib.com zone, post-deploy (no local, no wrangler-dev, no base-URL override)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the probe runs against wrangler dev or a local workerd stub instead of the literal zone",
      "the PASS line is printed statically without parsing the real statuses and headers",
      "the assertion accepts any 4xx instead of the literal 401",
      "the body-substring check is skipped, letting a future regression leak totalCount or the row array through an auth failure and still print PASS",
      "the R1 count-only shape is never probed, leaving LIB13-002's new call shape unverified"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "probe_call_shapes",
      "action": {
       "actor": "cli_user",
       "steps": [
        "POST /api/trpc/documents.list with {\"limit\":25,\"filters\":{}}, content-type application/json, NO cookie",
        "POST /api/trpc/documents.list with {\"limit\":1,\"filters\":{\"isPublic\":true}}, NO cookie",
        "read status, cache-control, set-cookie, and grep each body for \"documents\":[ and \"totalCount\""
       ]
      },
      "end_state": {
       "must_observe": [
        "the literal line list-guard-no-leak: PASS with exit code 0",
        "401 on 2 of 2 probes",
        "the literal cache-control: private, no-store on 2 of 2 answers",
        "0 set-cookie headers across both answers",
        "0 occurrences of \"documents\":[ or \"totalCount\" across both bodies"
       ],
       "must_not_observe": [
        "200 on either probe",
        "a totalCount or documents:[ substring anywhere in either body",
        "the literal line list-guard-no-leak: FAIL",
        "an unknown case: list-guard-no-leak error or 0 lines of output — the case not yet registered (today's actual state before this task lands)"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the deployed zone after this task's deploy WHEN each of the six credential-free inherited verifier cases is run against the literal zone, `npx wrangler secret list` is read, and the task's tracked diff is inspected THEN operator-redirect, public-contract, hostile-freeze, signup-closed, reading-column-boundary and share-procedures-deployed each print `<case>: PASS` and exit 0; the secret list names exactly 4 secrets; and 0 tracked changes land under wrangler.jsonc, migrations, packages/platform, or packages/docs-reader",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs",
   "test_function": "AC-4 inherited cases pass and the secret and config surface is unchanged",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t \"AC-4\"",
   "test_tier": "e2e",
   "verification_service": "the real docs.holocrnlib.com zone and the real Cloudflare account secret store via wrangler",
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real docs.holocrnlib.com zone and the real Cloudflare account secret store via wrangler",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "an existing case body is amended to keep it green instead of proving it survived unmodified",
      "a new secret, binding, or var is added to make the deploy work, widening the four-name surface",
      "any inherited case is stubbed to print PASS without reaching the zone",
      "a wrangler.jsonc, migration, or packages/platform change is included in the diff and left unmentioned"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_zone_predeploy",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the 6 inherited cases in turn: operator-redirect, public-contract, hostile-freeze, signup-closed, reading-column-boundary, share-procedures-deployed",
        "run npx wrangler secret list in packages/web",
        "inspect the tracked diff over wrangler.jsonc, migrations, packages/platform, packages/docs-reader"
       ]
      },
      "end_state": {
       "must_observe": [
        "6 <case>: PASS lines, each exit 0",
        "exactly 4 secret names: BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB",
        "0 changed paths under wrangler.jsonc, migrations, packages/platform, packages/docs-reader"
       ],
       "must_not_observe": [
        "a 5th secret name",
        "any <case>: FAIL line",
        "a changed wrangler.jsonc, migrations, platform, or docs-reader path",
        "0 <case>: PASS lines — the cases never ran (today's state before any case executes)"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-5",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN default_suite_environment — a checkout with HOLO_DEPLOY_LIVE unset WHEN this test spawns a real child `bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` with HOLO_DEPLOY_LIVE deleted from the child's environment THEN the child's 5 tests fail with the literal message 'set HOLO_DEPLOY_LIVE=1 to run this lane against production', the child exits with code 1, 0 tests are skipped, and 0 requests reach docs.holocrnlib.com",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs",
   "test_function": "AC-5 the ungated lane throws and never touches production",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t \"AC-5\"",
   "test_tier": "e2e",
   "verification_service": "a real child bun test process, spawned by AC-5's own test, with HOLO_DEPLOY_LIVE deleted from the child's environment only (no network reached)",
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "a real child bun test process, spawned by AC-5's own test, with HOLO_DEPLOY_LIVE deleted from the child's environment only (no network reached)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the lane uses test.skip instead of throwing",
      "the gate check sits after the first probe, so an ungated run still reaches production before failing",
      "the gate message is empty or unnamed",
      "the ungated assertion is stubbed by asserting on a recorded log instead of spawning a real child process"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "default_suite_environment",
      "action": {
       "actor": "cli_user",
       "steps": [
        "AC-5's own test spawns a real child bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs with HOLO_DEPLOY_LIVE deleted from the child's env",
        "read the child's exit code, stdout and stderr",
        "grep the lane file for test.skip, it.skip and .todo"
       ]
      },
      "end_state": {
       "must_observe": [
        "5 occurrences of the literal set HOLO_DEPLOY_LIVE=1 to run this lane against production",
        "a non-zero child exit code (1)",
        "0 pass in the child's bun summary, with 5 fail",
        "0 matches for test.skip, it.skip and .todo",
        "0 occurrences of zone: https://docs.holocrnlib.com in the child's output"
       ],
       "must_not_observe": [
        "a (skip) or (todo) marker",
        "0 fail — a green ungated run (exit code 0)",
        "list-guard-no-leak: PASS in the child's output",
        "an empty child output with exit code 0"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "previousWorkerVersionId is the id the live wrangler deployments list marked (100%) before the deploy, and deviceReleaseObserved reads the literal true when the device file is present or the literal null when it is absent.",
   "maps_to_ac": "AC-1",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t \"AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "workerVersionId equals the newest (100%) entry after pnpm run deploy and is distinct from previousWorkerVersionId.",
   "maps_to_ac": "AC-2",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t \"AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Against the literal zone, cookie-less documents.list under both call shapes answers 401 on 2 of 2 probes with cache-control: private, no-store on 2 of 2 answers, 0 set-cookie, and 0 leaked list/count substrings — the lane's list-guard-no-leak test passes because the spawned case exits 0 printing list-guard-no-leak: PASS.",
   "maps_to_ac": "AC-3",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t \"list-guard-no-leak\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The six credential-free inherited verifier cases still print PASS after the deploy, wrangler secret list still returns exactly four names, and no wrangler.jsonc, migration, platform, or docs-reader path is in the diff.",
   "maps_to_ac": "AC-4",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t \"AC-4\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "An ungated run fails closed with exit code 1: every test throws the named HOLO_DEPLOY_LIVE=1 error, nothing is skipped, and the lane file contains zero test.skip / it.skip / .todo markers.",
   "maps_to_ac": "AC-5",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs -t \"AC-5\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "EDGE13-001",
  "commit_sha": "4681ddc9b7e10ba69f1f82a585fc598febac3f12",
  "done": "Landed on the EDGE13-001 worktree branch and merged to main as 88048640a: one purely additive verifier case `list-guard-no-leak` (packages/web/scripts/verify-auth-deployed.mjs:1214-1276, registered at :1291) probing both cookie-less documents.list shapes against the literal zone, the new 5-test fail-closed lane packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs, and the real production deploy recorded in .tmp/EDGE13-001/deploy.json — previousWorkerVersionId b442220a-9e58-424d-82f6-45f3fa7f38e4 read live before the deploy, workerVersionId 81f1413a-523f-481c-a211-e6dc26b185db read back after `pnpm run deploy`, deviceReleaseObserved true from the real PLAT13-002 record — with RED/GREEN evidence under .tmp/EDGE13-001/cycle-1/ and the mandated .tmp/EDGE13-001/red/rollback-target-and-safety-gate-note.json.",
  "deviations": [
    "AC-1's test carries a verify-only branch for post-deploy re-runs (packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs:175): the task file never specified re-run semantics, and without it a full-lane re-run would rewrite the rollback target to the post-deploy id and make AC-2 permanently red.",
    "The deploy itself and the workerVersionId/deployedAt merge ran as implementer shell steps whose artifacts AC-2's test verifies against a live wrangler re-read, following the EDGE12-001 precedent, rather than the test body spawning the multi-minute `pnpm run deploy` — the task's AC-2 wording supports either reading and its own interaction notes list the deploy as flow steps separate from the lane runs.",
    "AC-4 adds a diff assertion the task's must_observes didn't list — the verifier diff versus merge-base must contain zero removed lines — to mechanically enforce the 'no existing case body amended' negative control.",
    "AC-1 persists its final record against the real restored PLAT13-002 file (packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs:236) so the committed deviceReleaseObserved is the true observation rather than the last fixture write's null."
  ],
  "concerns": [
    "AC-2 is time-fragile by design: its newest-(100%)-equals-recorded-workerVersionId and exactly-+1-Unknown-deployment checks (packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs:287) hold only until the next holocron-web deploy, so re-running `-t \"AC-2\"` after any later worker deploy will fail — correct for this sprint's lifetime, not durable.",
    "AC-5 asserts exactly 5 gate messages and exactly 5 tests, so adding a sixth test to this lane requires updating that count — intentionally loud, but a reviewer extending the lane should know it is load-bearing."
  ],
  "findings": [
    "The task file's 'Current' observation (newest deployment 61ed0562, created 2026-09-22) was stale — the live newest at deploy time was b442220a (created 2026-09-24T20:04:41Z, from EDGE12-001's post-observation redeploy) — and the task's own live-read discipline absorbed the drift with zero contract friction.",
    ".tmp/PLAT13-002/deploy.json is tracked in git and therefore present in fresh worktrees with verified:true, so AC-1's absent-fixture case is purely synthetic and the backup/restore path always has a real file to protect.",
    "The web deploy is fast — vinext build plus wrangler deploy finished in under 90 seconds — so shelling the deploy out of the test body costs little and keeps lane runs bounded.",
    "documents.list answered the exact pre-sprint-13 401 shape (UNAUTHORIZED, private no-store, no body leaks) under both call shapes before and after the deploy, confirming R1/R4's premise that sprint 13 changed no tRPC schema surface."
  ],
  "scope_impact": [],
  "feedback": [
    "AC-2's verify reads as if the lane test itself spawns `pnpm run deploy`; one sentence stating the deploy is an out-of-band implementer step whose record the lane verifies (as EDGE12-001 did in practice) would remove the largest ambiguity I had to resolve.",
    "AC-1 should state its post-deploy re-run semantics explicitly ('after the deploy, verify the persisted record instead of rewriting it') so the idempotency branch is contract rather than implementer judgment.",
    "Everything else executed cleanly — concrete fixture values, the pre-named red artifact path, and the pre-corrected AC-3 routing through the lane's -t token made this the most executable INFRA spec of the sprint; keep that shape."
  ]
}
```
