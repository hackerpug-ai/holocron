# EDGE12-001 — Deploy the sprint-12 Worker to docs.holocrnlib.com with a recorded rollback and a credential-free live proof that documents.share exists and is still guarded

> Sprint: [`sprint-12-one-document-one-link-verified-before-it-is-sent`](./SPRINT.md) · Sequence: 12 · Wave: F
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P1
> Status: ✅ Completed

Commit: c761cc2ff1b45ead622682206b6ef34a5b391c9e
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** Sprint 12's whole point — an operator toggling share and reading the link a stranger will receive — only becomes true on the real zone. Today a credential-free POST to https://docs.holocrnlib.com/api/trpc/documents.share answers 404 {"message":"No procedure found on path \"documents.share\"","code":-32004}, and so does documents.unshare, while the identical probe against documents.byId answers 401 UNAUTHORIZED. That 404-versus-401 split is the deployed-router fingerprint and it is this sprint's live RED.

**Why it matters.** Gate step 33 is the only step in the sprint where the address bar genuinely reads docs.holocrnlib.com. Without this deploy that step would name a share affordance the deployed zone cannot serve, so it would prove nothing. And the 404 is the trap: a reviewer who reads '404, refused' would pass a security gate on a Worker that never shipped the procedure.

**Current.** The zone runs sprint-11 BFF code. The four secrets (BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB) are already on the Worker; no binding, var or D1 migration is needed; packages/web/scripts/verify-auth-deployed.mjs carries six cases and none of them touches a mutation path. The nearest precedent, EDGE11-001, landed the RED-record-deploy-GREEN pattern and its lane at packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs.

**Desired.** One additive verifier case sealed RED against the live pre-deploy zone, a rollback target READ from wrangler and recorded, one build-and-deploy, the identical probe re-run to GREEN, and the 60-second revocation bound measured live on a token that was never minted — with every artifact on disk and no credential anywhere in the tree.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST capture RED first: run --case share-procedures-deployed against the literal zone and seal .tmp/EDGE12-001/red/share-procedures-deployed.json with the observed 404s and the 401 comparator BEFORE anything is deployed.
- MUST: MUST read previousWorkerVersionId from the version marked (100%) in a live `npx wrangler deployments list` and write it to .tmp/EDGE12-001/deploy.json BEFORE the deploy — never hardcode 40ebc9c2-24b6-4c93-a3c0-3649892593fb or any other id taken from a plan.
- MUST: MUST assert only on the literal https://docs.holocrnlib.com, and MUST fail with a named reason on a 404 rather than counting it as a refusal.
- MUST: MUST keep packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs behind HOLO_DEPLOY_LIVE=1, where every test THROWS `set HOLO_DEPLOY_LIVE=1 to run this lane against production` when the variable is unset.
- NEVER: NEVER rotate a secret, add or change a binding, var or packages/web/wrangler.jsonc, or run a D1 migration.
- NEVER: NEVER deploy the device or touch packages/platform/src/mcp or packages/platform/src/tools.
- NEVER: NEVER write a credential, an operator email or password, or a real document id into a script, test, flag or env default.
- NEVER: NEVER mutate production: no share is minted or revoked on the real zone; the cache bound is measured on a randomly generated never-minted mcp-<uuid>.
- NEVER: NEVER use test.skip, it.skip or .todo in the lane — an ungated run must fail loudly, never report a false green.
- NEVER: NEVER amend caseReadingColumnBoundary or the four other inherited cases; the new case is additive.
- STRICTLY: STRICTLY four files: packages/web/scripts/verify-auth-deployed.mjs (additive case only), packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs, .tmp/EDGE12-001/deploy.json and .tmp/EDGE12-001/red/share-procedures-deployed.json.
- STRICTLY: STRICTLY the file's existing idioms in the new case: the literal ZONE constant, fetchManual, requirePrivateNoStore, print, jsonEvidence, the Fatal fail-closed error, and the `<case>: PASS` / `<case>: FAIL` verdict lines a RED seal greps.

## SPECIFICATION

**Objective:** Ship sprint 12's Worker to docs.holocrnlib.com with the rollback target recorded before the deploy, and prove — with no credential and no production mutation — that documents.share and documents.unshare now EXIST on the deployed router and are STILL guarded: the 404 became a 401.

**Success state:** The pre-deploy seal records 404 for both procedures beside the 401 documents.byId comparator; deploy.json carries a previousWorkerVersionId read from wrangler and a workerVersionId equal to the newest (100%) entry; `--case share-procedures-deployed` prints PASS on cookie-less and forged-cookie 401s with private/no-store and zero set-cookie; the five inherited cases still pass and `wrangler secret list` still returns exactly four names; the five cache samples show MISS/HIT/HIT/MISS/HIT with a 60s turnover; and `bun test` without HOLO_DEPLOY_LIVE=1 throws on every test.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **production_zone_predeploy** (recorded_external): The real https://docs.holocrnlib.com Worker as it serves today, before this task deploys — measured live this session by cloudflare-workers-planner, every value read from the zone and none taken from the pack
  - cookie-less `POST /api/trpc/documents.share` -> HTTP 404 with the body literal `No procedure found on path "documents.share"` and `-32004`; identical for `documents.unshare`
  - cookie-less `POST /api/trpc/documents.byId` -> HTTP 401 UNAUTHORIZED with `cache-control: private, no-store` — the comparator that makes the 404 a deployed-router fingerprint rather than a network fault
  - `npx wrangler deployments list` -> the newest entry is marked `(100%)`; on 2026-09-19T22:54:45.530Z it was `40ebc9c2-24b6-4c93-a3c0-3649892593fb`, which is READ at task time and never assumed
  - `npx wrangler secret list` -> exactly 4 names: BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB
  - live `/d/<token>` responses carry `x-holocron-cache` (packages/web/proxy.ts:89), which packages/docs-reader/src/reader.ts never sets — holocron-web is the Worker serving this zone
- **sprint12_code_landed** (cli): The landed sprint-12 tree this deploy ships: all seven code tasks reviewed and on main ahead of wave F
  - the 7 sprint-12 code tasks are on main: PLAT12-001, BFF12-001, BFF12-002, DESIGN12-001, DESIGN12-002, LIB12-001, LIB12-002
  - `git status --porcelain` at the deploy SHA prints 0 lines outside `.tmp/EDGE12-001/`
  - `packages/web/server/trpc/routers/documents.ts` exports `share` and `unshare` as protectedProcedure mutations (BFF12-002) — what the deployed router must then answer 401 on
- **zone_after_sprint12_deploy** (cli): The same literal zone after this task's single `vinext build && wrangler deploy`, with the rollback target already on disk
  - `cd packages/web && pnpm run deploy` exits 0 and prints a new `Current Version ID`
  - `.tmp/EDGE12-001/deploy.json` carries `workerVersionId` equal to the newest `(100%)` entry in a fresh `npx wrangler deployments list`, and a `previousWorkerVersionId` recorded before the deploy
  - `.tmp/EDGE12-001/red/share-procedures-deployed.json` already exists, sealed with 2 recorded `404`s
- **probe_identifiers** (cli): The credential-free identifiers every probe uses, so no real document, account or credential is ever named in a script
  - `00000000-0000-4000-8000-000000000000` — a well-formed uuid attached to no row (packages/web/scripts/verify-auth-deployed.mjs:842), used as the probe document id
  - `__Secure-better-auth.session_token=forged.not-a-session` — the syntactically present, cryptographically bogus cookie (:844)
  - `T="mcp-$(uuidgen | tr 'A-Z' 'a-z')"` — a token generated at run time and NEVER minted, so `/d/$T` exercises the cache with 0 production writes
- **default_suite_environment** (cli): A plain developer or CI checkout with HOLO_DEPLOY_LIVE unset — the environment `pnpm test` runs in
  - `printenv HOLO_DEPLOY_LIVE; echo "exit: $?"` prints `exit: 1` — the variable is absent
  - `packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` exists and declares 6 tests

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The pre-deploy RED seal records the 404 the deployed router answers today, and it exists before any deploy

**GIVEN** production_zone_predeploy still serves pre-sprint-12 code and no `.tmp/EDGE12-001/deploy.json` exists yet  
**WHEN** `node packages/web/scripts/verify-auth-deployed.mjs --case share-procedures-deployed` is run against the literal zone with no credential of any kind  
**THEN** the case exits non-zero printing `share-procedures-deployed: FAIL` on the OBSERVED values, and writes the write-once seal `.tmp/EDGE12-001/red/share-procedures-deployed.json` recording `404` plus the literal `No procedure found on path "documents.share"` for `documents.share`, the same for `documents.unshare`, the `documents.byId` comparator at `401`, and a `capturedAt` timestamp; the deploy may not start until that file exists

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` |
| Test function | `AC-1 RED share-procedures-deployed sealed before deploy` |
| Tier | `e2e` |
| Verification service | the real docs.holocrnlib.com zone, pre-deploy (no local, no wrangler-dev, no base-URL override) |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real docs.holocrnlib.com zone, pre-deploy (no local, no wrangler-dev, no base-URL override)
- **negative control** — would fail if:
  - the seal is hand-composed, or copied from an earlier log, instead of written from the live probe's observed values - a static file satisfies a bonded test
  - the case is stubbed to print FAIL without issuing a request, so the `404` is asserted a priori rather than read from the zone
  - the seal is captured AFTER the deploy, when the identical probe can only answer `401` - the `404` is then unreproducible and the proof is destroyed
  - the case treats the `404` as a refusal and exits `0`, letting an undeployed Worker pass a security gate
  - an empty or absent seal file still lets the deploy proceed
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `production_zone_predeploy` · actor: cli_user
  - step: run `node packages/web/scripts/verify-auth-deployed.mjs --case share-procedures-deployed` against the literal zone, before any deploy
  - step: read `.tmp/EDGE12-001/red/share-procedures-deployed.json`
  - must_observe: an exit code other than `0`, and the literal line `share-procedures-deployed: FAIL`
  - must_observe: the line `zone: https://docs.holocrnlib.com (literal - no override exists)` in the captured output
  - must_observe: the seal records `"status": 404` for both `/api/trpc/documents.share` and `/api/trpc/documents.unshare` - 2 entries
  - must_observe: the seal carries the body literal `No procedure found on path "documents.share"` and the numeric `-32004`
  - must_observe: the seal's comparator entry reads `"path": "/api/trpc/documents.byId"` with `"status": 401`
  - must_observe: a `capturedAt` ISO-8601 timestamp strictly earlier than any `deployedAt` in `.tmp/EDGE12-001/deploy.json`
  - must_not_observe: the line `share-procedures-deployed: PASS`
  - must_not_observe: an empty (`0`-byte) `.tmp/EDGE12-001/red/share-procedures-deployed.json`
  - must_not_observe: no `404` recorded for `documents.share` - a seal holding `401` was captured after the deploy and proves nothing
  - must_not_observe: a `deployedAt` in deploy.json earlier than `capturedAt`

</details>

### AC-2 — The rollback target is READ from the live deployments list and recorded before the deploy, and the deploy ships the landed tree

**GIVEN** AC-1's seal exists and sprint12_code_landed is on main  
**WHEN** the version id marked `(100%)` in `npx wrangler deployments list` is read and written to `.tmp/EDGE12-001/deploy.json` as `previousWorkerVersionId`, and only then `cd packages/web && pnpm run deploy` (`vinext build && wrangler deploy`) runs, after which `workerVersionId` and `deployedAt` are recorded  
**THEN** deploy.json carries exactly `previousWorkerVersionId`, `workerVersionId` and `deployedAt`, all populated; `workerVersionId` equals the newest `(100%)` entry in a fresh `npx wrangler deployments list`; and `previousWorkerVersionId` is a distinct 36-character id present in that same list as an OLDER entry — read from wrangler, never pasted from a plan

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` |
| Test function | `AC-2 deploy records a distinct version and a read rollback target` |
| Tier | `e2e` |
| Verification service | the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API
- **negative control** — would fail if:
  - `previousWorkerVersionId` is hardcoded from the plan instead of read from the live list - another sprint may have deployed since
  - the previous id is recorded AFTER the deploy, so it equals the newest entry and rollback is impossible to prove
  - `workerVersionId` is invented rather than read back from a real `wrangler deployments list` call
  - the deploy runs with an empty or absent deploy.json and the record is written later from memory
  - the deployments list is parsed from a static fixture instead of the live account
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `production_zone_predeploy` · actor: cli_user
  - step: run `npx wrangler deployments list` in packages/web and read the version id marked `(100%)`
  - step: write it to `.tmp/EDGE12-001/deploy.json` as `previousWorkerVersionId`, before deploying anything
  - must_observe: `previousWorkerVersionId` matching `^[0-9a-f-]{36}$`, written while the file has no `workerVersionId` yet
  - must_observe: that id equal to the `(100%)` entry printed by the live `npx wrangler deployments list` at that moment
  - must_observe: `1` file at `.tmp/EDGE12-001/deploy.json` with a non-empty `previousWorkerVersionId` string
  - must_not_observe: no `.tmp/EDGE12-001/deploy.json` at deploy time
  - must_not_observe: an empty string for `previousWorkerVersionId`
  - must_not_observe: an id absent from the live deployments list (an invented value)
- **case 2** — start `sprint12_code_landed` · actor: cli_user
  - step: run `cd packages/web && pnpm run deploy` from the landed tree
  - step: re-read `npx wrangler deployments list` and record `workerVersionId` and `deployedAt`
  - must_observe: exit code `0` and a new `Current Version ID` printed by wrangler
  - must_observe: `1` new `Source: Unknown (deployment)` entry compared with the pre-deploy list
  - must_observe: `workerVersionId` equal to the newest `(100%)` entry, and different from `previousWorkerVersionId`
  - must_observe: `.tmp/EDGE12-001/deploy.json` holding 3 populated keys: `previousWorkerVersionId`, `workerVersionId`, `deployedAt`
  - must_not_observe: `workerVersionId` equal to `previousWorkerVersionId`
  - must_not_observe: no new deployment entry after the command (a deploy that never happened)
  - must_not_observe: an empty `deployedAt`
  - must_not_observe: a changed `packages/web/wrangler.jsonc` in the same diff

</details>

### AC-3 — The identical credential-free probe flips 404 to 401: documents.share and documents.unshare exist on the deployed router and are still guarded

**GIVEN** zone_after_sprint12_deploy, with AC-1's seal already holding the pre-deploy `404`s  
**WHEN** the IDENTICAL command from AC-1 — `node packages/web/scripts/verify-auth-deployed.mjs --case share-procedures-deployed` — is re-run against the literal zone  
**THEN** it prints `share-procedures-deployed: PASS` and exits `0`, having observed: cookie-less `POST documents.share` -> `401` and cookie-less `POST documents.unshare` -> `401`, each with one `cache-control: private, no-store`, `0` `set-cookie` headers and no `Location`; a forged-cookie POST of each -> the same `401` shape; the `documents.byId` comparator still `401`; and `0` occurrences of `No procedure found on path` in any body

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` |
| Test function | `AC-3 GREEN share and unshare answer 401 on the deployed router` |
| Tier | `e2e` |
| Verification service | the real docs.holocrnlib.com zone, post-deploy (no local, no wrangler-dev, no base-URL override) |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real docs.holocrnlib.com zone, post-deploy (no local, no wrangler-dev, no base-URL override)
- **negative control** — would fail if:
  - the case counts a `404` as a refusal, so an undeployed Worker passes a security gate
  - the probe runs against wrangler dev or a local workerd stub instead of the literal zone, where a substitute permits what the real edge refuses
  - the `PASS` line is printed statically without parsing the real statuses and headers
  - the assertion accepts any 4xx instead of the literal `401`, so a `405` or `415` reads as guarded
  - the `set-cookie` count is omitted, so a refused mutation could hand back a session
- **evidence**: stdout (capture required: True)
- **case 1** — start `zone_after_sprint12_deploy` · actor: cli_user
  - step: POST `/api/trpc/documents.share` and `/api/trpc/documents.unshare` with `content-type: application/json` and NO cookie, using the probe uuid as the body id
  - step: repeat both with the forged `__Secure-better-auth.session_token` cookie
  - step: POST `/api/trpc/documents.byId` with no cookie as the comparator
  - must_observe: the literal line `share-procedures-deployed: PASS` with exit code `0`
  - must_observe: cookie-less `POST /api/trpc/documents.share` -> `401`
  - must_observe: cookie-less `POST /api/trpc/documents.unshare` -> `401`
  - must_observe: forged-cookie POST of each procedure -> `401` - 2 further probes
  - must_observe: `cache-control` containing `private` and `no-store` on all 4 probe answers
  - must_observe: `0` `set-cookie` headers across those 4 answers
  - must_observe: `0` occurrences of the literal `No procedure found on path` in any probe body
  - must_observe: the comparator `POST /api/trpc/documents.byId` still `401`
  - must_not_observe: `404` on either procedure - the pre-deploy value, which means the deploy did not ship
  - must_not_observe: `200` on any probe
  - must_not_observe: a `Location` header on any of the 4 answers
  - must_not_observe: a refused mutation answered with no cache-control header at all
  - must_not_observe: `share-procedures-deployed: FAIL`

</details>

### AC-4 — The deploy widened nothing: the five inherited cases still pass and the secret and config surface is unchanged

**GIVEN** zone_after_sprint12_deploy  
**WHEN** each of the five inherited verifier cases is run against the literal zone, `npx wrangler secret list` is read, and the task's tracked diff is inspected  
**THEN** `operator-redirect`, `public-contract`, `hostile-freeze`, `signup-closed` and `reading-column-boundary` each print `<case>: PASS` and exit `0`; the secret list names exactly 4 secrets and nothing new; and `0` tracked changes land under `packages/web/wrangler.jsonc`, `packages/web/migrations/` or `packages/platform/`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` |
| Test function | `AC-4 inherited cases pass and the secret and config surface is unchanged` |
| Tier | `e2e` |
| Verification service | the real docs.holocrnlib.com zone and the real Cloudflare account secret store via wrangler |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real docs.holocrnlib.com zone and the real Cloudflare account secret store via wrangler
- **negative control** — would fail if:
  - `caseReadingColumnBoundary` is amended to keep it green - that rewrites sprint 11's sealed evidence instead of proving it survived
  - a new secret, binding or var is added to make the deploy work, and the four-name surface is quietly widened
  - the secret names are read from a static fixture or a stale log instead of a live `wrangler secret list`
  - any inherited case is stubbed to print PASS without reaching the zone
  - a `wrangler.jsonc` or D1 migration change is included in the diff and left unmentioned
- **evidence**: stdout (capture required: True)
- **case 1** — start `zone_after_sprint12_deploy` · actor: cli_user
  - step: run the 5 inherited cases in turn: `operator-redirect`, `public-contract`, `hostile-freeze`, `signup-closed`, `reading-column-boundary`
  - step: run `npx wrangler secret list` in packages/web
  - step: inspect the tracked diff over `packages/web/wrangler.jsonc`, `packages/web/migrations` and `packages/platform`
  - must_observe: `operator-redirect: PASS`, `public-contract: PASS`, `hostile-freeze: PASS`, `signup-closed: PASS`, `reading-column-boundary: PASS` - 5 PASS lines, each exit `0`
  - must_observe: exactly `4` secret names: `BETTER_AUTH_SECRET`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`, `HOLO_KEY_WEB`
  - must_observe: `0` changed paths under `wrangler.jsonc`, `migrations` and `packages/platform`
  - must_observe: `caseReadingColumnBoundary` byte-identical to its sprint-11 form: `0` lines changed in that function
  - must_not_observe: a 5th secret name, or `AUTH_ALLOW_BOOTSTRAP`
  - must_not_observe: any `<case>: FAIL` line
  - must_not_observe: no PASS line printed for a case (the verifier never reached the zone)
  - must_not_observe: a changed `packages/web/wrangler.jsonc`, `packages/web/migrations/**` or `packages/platform/**` path

</details>

### AC-5 — The 60-second revocation bound is measured live on a token that was never minted, so production is never mutated

**GIVEN** probe_identifiers supplies a freshly generated `mcp-<uuid>` that was never minted, and the deployed zone serves `/d/`  
**WHEN** five samples are taken against `https://docs.holocrnlib.com/d/<that token>` at t+0, t+3, t+15, t+65 and t+90 seconds  
**THEN** `cf-cache-status` reads `MISS`, `HIT`, `HIT`, `MISS`, `HIT` across the five samples with `age` climbing before the turnover and resetting after it; every response carries `cache-control: public, max-age=60, s-maxage=60`, `cloudflare-cdn-cache-control: max-age=60` and the `x-holocron-cache` header `packages/web/proxy.ts:89` sets; and `0` rows in production are written or revoked

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` |
| Test function | `AC-5 the 60 second edge bound measured on a never-minted token` |
| Tier | `e2e` |
| Verification service | the real Cloudflare edge cache in front of docs.holocrnlib.com (cf-cache-status and age read from live responses) |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real Cloudflare edge cache in front of docs.holocrnlib.com (cf-cache-status and age read from live responses)
- **negative control** — would fail if:
  - the bound is copied from the comment in `packages/docs-reader/src/reader.ts:7` - the rollback incumbent, which does not serve this zone - instead of measured
  - the measurement runs against a local workerd where `caches.default` is a no-op stub and every sample reads `MISS`
  - a real minted token is used, mutating production to take a reading
  - all five samples are taken within 1 second, so the `60`-second turnover is never observed
  - the `age` and `cf-cache-status` values are read from a static fixture rather than live response headers
- **evidence**: stdout (capture required: True)
- **case 1** — start `probe_identifiers` · actor: cli_user
  - step: generate `T="mcp-$(uuidgen | tr 'A-Z' 'a-z')"` locally - a token that was never minted
  - step: sample `https://docs.holocrnlib.com/d/$T` at t+0, t+3, t+15, t+65 and t+90 seconds
  - step: read `cf-cache-status`, `age`, `cache-control`, `cloudflare-cdn-cache-control` and `x-holocron-cache` from each response
  - must_observe: `cf-cache-status: MISS` on the t+0 sample
  - must_observe: `cf-cache-status: HIT` on the t+3 and t+15 samples, with `age` non-decreasing between them and at least `10` at t+15
  - must_observe: `cf-cache-status: MISS` again at t+65 - the entry turned over within `60` seconds
  - must_observe: `cf-cache-status: HIT` at t+90 with `age` below `30`
  - must_observe: `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60` on all `5` samples
  - must_observe: the `x-holocron-cache` header on all `5` samples - `holocron-web` is serving, not the rollback incumbent
  - must_observe: `0` production writes: the sampled token was generated locally and never minted
  - must_not_observe: an `age` above `60` on any sample
  - must_not_observe: no `x-holocron-cache` header (the `packages/docs-reader` incumbent serving instead)
  - must_not_observe: `cf-cache-status: HIT` at t+0 for a token generated 0 seconds earlier
  - must_not_observe: any share minted or revoked on the real zone (`0` mutations issued)

</details>

### AC-6 — Without HOLO_DEPLOY_LIVE=1 every test in the lane throws a named error, so pnpm test and CI never touch production

**GIVEN** default_suite_environment — a checkout with HOLO_DEPLOY_LIVE unset, the environment `pnpm test` and CI run in  
**WHEN** `bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` runs with the variable removed from the environment  
**THEN** all `6` tests fail with the literal message `set HOLO_DEPLOY_LIVE=1 to run this lane against production`, the process exits non-zero, `0` tests are skipped, and `0` requests reach docs.holocrnlib.com because the gate throws before any probe

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` |
| Test function | `AC-6 the ungated lane throws and never touches production` |
| Tier | `e2e` |
| Verification service | a real child `bun test` process with HOLO_DEPLOY_LIVE deleted from its environment (no network reached) |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-6"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: a real child `bun test` process with HOLO_DEPLOY_LIVE deleted from its environment (no network reached)
- **negative control** — would fail if:
  - the lane uses `test.skip` instead of throwing, so an ungated `pnpm test` reports a false green
  - the gate check sits after the first probe, so an ungated run still reaches production before failing
  - the gate message is empty or unnamed, so a CI failure cannot be told apart from a real production regression
  - the ungated assertion is stubbed by asserting on a recorded log instead of spawning a real child process
- **evidence**: stdout (capture required: True)
- **case 1** — start `default_suite_environment` · actor: cli_user
  - step: spawn a real child `bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` with `HOLO_DEPLOY_LIVE` deleted from its environment
  - step: read the child's exit code, stdout and stderr
  - step: grep the lane file for `test.skip`, `it.skip` and `.todo`
  - must_observe: `6` occurrences of the literal `set HOLO_DEPLOY_LIVE=1 to run this lane against production`
  - must_observe: a non-zero child exit code (`1`)
  - must_observe: `0 pass` in the child's bun summary, with `6 fail`
  - must_observe: `0` matches for `test.skip`, `it.skip` and `.todo` in the lane file
  - must_observe: `0` occurrences of `zone: https://docs.holocrnlib.com` in the child's output - the gate threw before any probe
  - must_not_observe: a `(skip)` or `(todo)` marker in the child's output
  - must_not_observe: `0 fail` - a green ungated run
  - must_not_observe: `share-procedures-deployed: PASS` in the child's output
  - must_not_observe: an empty child output with exit code `0`

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The RED seal was written from the live pre-deploy zone, not composed: it records `404` for both procedures with the literal `No procedure found on path`, the `401` `documents.byId` comparator, and a `capturedAt` strictly earlier than deploy.json's `deployedAt`. | AC-1 | e2e | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-1"` |
| TC-2 | `previousWorkerVersionId` is the id the live `wrangler deployments list` marked `(100%)` before the deploy and is an older entry than `workerVersionId`, which equals the newest `(100%)` entry after it. | AC-2 | e2e | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-2"` |
| TC-3 | Against the literal zone, cookie-less and forged-cookie POSTs of `documents.share` and `documents.unshare` each answer `401` with `private, no-store` and `0` `set-cookie`, and no body carries `No procedure found on path` — the case exits 0 printing `share-procedures-deployed: PASS`. | AC-3 | e2e | `node packages/web/scripts/verify-auth-deployed.mjs --case share-procedures-deployed` |
| TC-4 | A `404` is never accepted as a refusal: the case fails with a named `the procedure is not on the deployed router` reason on `404`, which is exactly what the sealed RED capture recorded. | AC-3 | e2e | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-3"` |
| TC-5 | The five inherited verifier cases still print PASS after the deploy, `wrangler secret list` still returns exactly four names, and no `wrangler.jsonc`, migration or `packages/platform` path is in the diff. | AC-4 | e2e | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-4"` |
| TC-6 | The 60-second bound is measured, not quoted: five live samples on a never-minted token show MISS/HIT/HIT/MISS/HIT with `cache-control: public, max-age=60, s-maxage=60` and the `x-holocron-cache` header proving `holocron-web` serves the zone. | AC-5 | e2e | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-5"` |
| TC-7 | An ungated run fails closed: every test throws the named `HOLO_DEPLOY_LIVE=1` error, nothing is skipped, and the lane file contains zero `test.skip` / `it.skip` / `.todo` markers. | AC-6 | e2e | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t "AC-6"` |

## READING LIST (canonical pattern first)

- `packages/web/scripts/verify-auth-deployed.mjs` :1-120, 840-1019, 1024-1062 — the literal ZONE constant and the no-override doctrine, PROBE_UUID (:842), FORGED_COOKIE (:844), requirePrivateNoStore (:851-859), caseReadingColumnBoundary (:861-1019) as the shape to COPY, and CASES / CASE_RUNNERS / main (:1024-1062) where `share-procedures-deployed` is registered. caseReadingColumnBoundary itself is sprint 11's sealed evidence and is never amended.
- `packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs` :1-60, 132-260 — the fail-closed HOLO_DEPLOY_LIVE gate (assertLiveGate + GATE_MESSAGE, never test.skip) and the artifact-bonding pattern: AC-2 bonds the RED log, AC-3 parses the live `wrangler deployments list` for the newest `(100%)` entry. This task's lane is its sprint-12 sibling.
- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md` :60-65 (gate steps 28, 29, 30, 31, 32 and 33) — the five verbatim gate steps this task owns, in order, and the expected values a stranger will read; step 33 is first contact and binds no flow.
- `packages/web/proxy.ts` :89, 155-159, 340-365 — CACHE_STATE_HEADER `x-holocron-cache` (:89) — the serving-Worker fingerprint — and PUBLIC_CACHE_CONTROL / PUBLIC_CDN_CACHE_CONTROL (:157-158) applied to status 200 AND 404 (:345-362). This is the 60-second bound's production source of truth.
- `packages/web/wrangler.jsonc` :1-77 — the pinned account, the `holocron-web` name, the `docs.holocrnlib.com` custom domain, the D1 binding and the rollback-incumbent note. READ ONLY — a single edit here means the sprint's scope changed and the task stops.
- `packages/web/package.json` :the `deploy` script — `deploy` is `vinext build && wrangler deploy`. A bare `npx wrangler deploy` ships whatever the last `vinext build` left on disk — after the gate's held stack that is the harness build, not the landed tree.
- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/TASK-EDGE11-001.md` :whole file — the landed precedent for this exact shape: prove the precondition, seal RED on the real target, record the rollback, deploy, prove GREEN live — plus its guardrails and its credential-free discipline.
- `.tmp/kb-sprint-tasks-plan/sprint-12-one-document-one-link-verified-before-it-is-sent/proposals/cloudflare-workers-planner.json` :live_zone_findings, before_corrections — this task's evidence base: the measured 404-vs-401 split, the deployment history, the four-secret surface, the measured 60s turnover, and the §9b / §10c corrections the notes restate.
- `packages/web/server/trpc/routers/documents.ts` :after BFF12-002 lands — the two mutations whose deployed existence this task proves; read it only to confirm the procedure paths `documents.share` and `documents.unshare`, never to change it.

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/scripts/verify-auth-deployed.mjs (MODIFY — additive: one new case `share-procedures-deployed` in CASES and CASE_RUNNERS, plus its runner)
- packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs (NEW)
- .tmp/EDGE12-001/deploy.json (NEW)
- .tmp/EDGE12-001/red/share-procedures-deployed.json (NEW)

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
- packages/web/e2e/sprint-11/** (sprint 11's sealed lanes)
- packages/web/scripts/verify-auth-deployed.mjs — caseReadingColumnBoundary and the four other inherited case bodies (sprint 11's sealed evidence; the new case is additive only)

## CAPABILITY CHAIN

- **touches**: CAP-EDGE-01, CAP-BFF-04
- **provide**: holocron-web at the sprint-12 landed SHA on https://docs.holocrnlib.com — the only place gate step 33's address bar can read docs.holocrnlib.com
- **provide**: packages/web/scripts/verify-auth-deployed.mjs --case share-procedures-deployed: the credential-free deployed-router proof (cookie-less and forged-cookie POST documents.share and documents.unshare -> 401, private/no-store, zero set-cookie)
- **provide**: .tmp/EDGE12-001/deploy.json {previousWorkerVersionId, workerVersionId, deployedAt} — the recorded rollback target for npx wrangler rollback
- **provide**: .tmp/EDGE12-001/red/share-procedures-deployed.json — the write-once pre-deploy 404 seal, unreproducible after the deploy it precedes
- **provide**: the live five-sample measurement that makes BFF12-002's revocationSlaSeconds: 60 an honest number in front of the operator
- **consume**: PLAT12-001 (the partial unique index, landed on main)
- **consume**: BFF12-001 (the two device write hops through the one callDeviceTool)
- **consume**: BFF12-002 (documents.share and documents.unshare on the router — the procedures this task proves exist)
- **consume**: DESIGN12-001, DESIGN12-002 (the share surfaces first contact touches)
- **consume**: LIB12-001, LIB12-002 (the row action and the document-page mount)
- **consume**: the existing deployed surface: four secrets, one custom domain, one D1 binding — all unchanged
- **boundary_contract**: THE ORDER IS THE PROOF. The RED capture and previousWorkerVersionId are BOTH written BEFORE wrangler deploy runs. A deploy performed before the RED capture has destroyed its own proof — the identical probe can only answer 401 afterwards — and the task is FAILED even if the GREEN re-run passes. A deploy with no recorded rollback target is likewise a FAILED task even if GREEN passes.
- **boundary_contract**: Every assertion runs against the LITERAL https://docs.holocrnlib.com — no base-URL override, no wrangler-dev fallback, no local workerd substitute. A local substitute permits what the real edge refuses (the error-1042 lesson recorded in packages/web/wrangler.jsonc).
- **boundary_contract**: 100% credential-free: probe uuids, a forged session cookie, and a randomly generated never-minted mcp-<uuid>. No cookie, no password, no real document id, no production mutation. The signed-in real-document proof is gate step 33 (first contact), not this task.
- **boundary_contract**: 404 IS NOT A REFUSAL. A zone that has not deployed sprint-12 code answers 404 "No procedure found on path" because tRPC's `if (!proc) throw NOT_FOUND` fires ahead of both the method map and protectedProcedure. The case must fail with that named reason on a 404 and accept only a literal 401 as a refusal; treating 404 as refused would let an undeployed Worker pass a security gate.
- **boundary_contract**: The RED seal is WRITE-ONCE: the case writes .tmp/EDGE12-001/red/share-procedures-deployed.json only when that path does not already exist, so no later failing run can overwrite the pre-deploy 404.
- **boundary_contract**: No new binding, secret, var or D1 migration. If the implementer finds itself editing packages/web/wrangler.jsonc, the sprint's scope changed and the task must STOP and report blocked rather than widen it.
- **boundary_contract**: No device deploy. Nothing under packages/platform/src/mcp or packages/platform/src/tools is touched — that leg is sprint 11's one unverified deploy and re-entering it is out of scope (rulings C5 and C8).
- **boundary_contract**: caseReadingColumnBoundary and the other four inherited case bodies are NOT amended — that is sprint 11's sealed evidence. The absorbed AUTH12-002 assertions land in the NEW share-procedures-deployed case only, additively.
- **boundary_contract**: The 60-second bound's production source of truth is packages/web/proxy.ts:157-158 (PUBLIC_CACHE_CONTROL, PUBLIC_CDN_CACHE_CONTROL, applied to status 200 and 404 at :345-362), NOT packages/docs-reader/src/reader.ts:7 — that package is the ROLLBACK INCUMBENT and does not serve this zone, which the live x-holocron-cache header (proxy.ts:89) proves.

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md (gate steps 28-32, and 33 for what the deploy makes possible)
- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/TASK-EDGE11-001.md
- .spec/prds/web-client/tasks/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/TASK-SHELL07-013.md
- AGENTS.md § Deploy Policy
- .tmp/kb-sprint-tasks-plan/sprint-12-one-document-one-link-verified-before-it-is-sent/proposals/cloudflare-workers-planner.json

**Interaction notes**

- ORDER, NON-NEGOTIABLE: (1) write the new case and the lane; (2) run the case against the live zone — it FAILS on the observed 404s and, because the seal path does not exist yet, writes .tmp/EDGE12-001/red/share-procedures-deployed.json from the values it just printed; (3) read the `(100%)` id from `npx wrangler deployments list` and write previousWorkerVersionId; (4) `cd packages/web && pnpm run deploy`; (5) record workerVersionId + deployedAt; (6) re-run the IDENTICAL case — PASS; (7) the five inherited cases, the secret list, the five cache samples; (8) `HOLO_DEPLOY_LIVE=1 bun test` for the whole lane. CASE SHAPE: reuse fetchManual + requirePrivateNoStore + print + jsonEvidence; on a 404 call fail() with a message naming `the procedure is not on the deployed router`, so the RED verdict is unambiguous; read set-cookie with `res.headers.getSetCookie()` and assert `.length === 0`; the case is network-only (no wrangler call, no credential) so step 31 stays fast. AC-6 SELF-TEST: spawn a child `bun test` on this same file with HOLO_DEPLOY_LIVE deleted — there is no recursion, because in the child assertLiveGate() throws as the FIRST statement of every test, AC-6's included, so the child never reaches the spawn.

**Pattern:** Seal RED on the real target, record the rollback target, deploy the landed tree, re-run the identical probe for GREEN — the SHELL07-013 / EDGE11-001 pattern, extended with one additive credential-free case and a live cache measurement.

**Pattern source:** `packages/web/scripts/verify-auth-deployed.mjs:861-1019 (caseReadingColumnBoundary); packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs:1-260 (EDGE11-001's fail-closed lane)`

**Anti-pattern:** Deploying before the RED capture (the 404 can never be recaptured); hardcoding previousWorkerVersionId from the plan; treating a 404 as a refusal; asserting against wrangler dev or any base-URL override; minting or revoking a real share to take a cache reading; amending caseReadingColumnBoundary to keep it green; test.skip instead of a thrown gate error; adding a secret, binding, var or D1 migration to make the deploy work; quoting the 60-second bound from packages/docs-reader/src/reader.ts:7 instead of measuring it; reasoning about CPU or subrequest limits from that file's stale 'Free-plan zone' comment.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/EDGE12-001/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| default suite never touches production | `bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` | non-zero exit; 6 failures each naming `set HOLO_DEPLOY_LIVE=1 to run this lane against production`; 0 skipped; no `zone: https://docs.holocrnlib.com` line, because no request was issued |
| RED seal, BEFORE any deploy (gate step 28) | `node packages/web/scripts/verify-auth-deployed.mjs --case share-procedures-deployed; echo "exit-code: $?"; cat .tmp/EDGE12-001/red/share-procedures-deployed.json` | `share-procedures-deployed: FAIL`, a non-zero exit-code line, and a JSON object recording 404 for documents.share and documents.unshare with the literal `No procedure found on path`, the 401 documents.byId comparator, and a capturedAt timestamp |
| rollback target recorded, BEFORE the deploy (gate step 29) | `grep -oE '"(previousWorkerVersionId|workerVersionId|deployedAt)": *"[^"]*"' .tmp/EDGE12-001/deploy.json; (cd packages/web && npx wrangler deployments list | tail -12)` | previousWorkerVersionId populated and equal to the id the list marks `(100%)` at that moment; at this point there is no workerVersionId yet |
| deploy the landed tree (gate step 30) | `cd packages/web && pnpm run deploy` | exit 0; `vinext build` completes and `wrangler deploy` prints a new `Current Version ID`, which becomes deploy.json's workerVersionId |
| secret surface unchanged (gate step 30, second half) | `cd packages/web && npx wrangler secret list` | exactly BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB — 4 names, nothing new |
| GREEN, the identical command from step 28 (gate step 31) | `node packages/web/scripts/verify-auth-deployed.mjs --case share-procedures-deployed` | `share-procedures-deployed: PASS`, exit 0; cookie-less and forged-cookie POSTs of documents.share and documents.unshare each 401 with private, no-store and zero set-cookie |
| inherited cases still green | `for c in operator-redirect public-contract hostile-freeze signup-closed reading-column-boundary; do node packages/web/scripts/verify-auth-deployed.mjs --case $c; done` | each prints `<case>: PASS` and exits 0 — 5 cases |
| 60-second bound on the real edge (gate step 32) | `T="mcp-$(uuidgen | tr 'A-Z' 'a-z')"; prev=0; for t in 0 3 15 65 90; do sleep $((t-prev)); prev=$t; printf 't+%s ' "$t"; curl -sSI "https://docs.holocrnlib.com/d/$T" | grep -Ei '^(cf-cache-status|age|cache-control|cloudflare-cdn-cache-control|x-holocron-cache):' | tr -d '\r' | tr '\n' ' '; echo; done` | MISS at t+0, HIT at t+3 and t+15 with a climbing age, a fresh MISS at t+65, HIT at t+90; every sample carrying `cache-control: public, max-age=60, s-maxage=60`, `cloudflare-cdn-cache-control: max-age=60` and `x-holocron-cache` |
| EDGE12-001 lane (gated, own file) | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` | exit 0; 6 pass, AC-1..AC-6, against the live zone and the live account |
| lint (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error scripts/verify-auth-deployed.mjs e2e/sprint-12/edge12-deploy-live.test.mjs` | exit 0 |
| typecheck (web) | `pnpm --filter @holocron/web typecheck` | exit 0 |
| scope: nothing widened | `git diff --name-only main...HEAD -- packages/web/wrangler.jsonc packages/web/proxy.ts packages/web/migrations packages/platform packages/docs-reader .spec/e2e-policy` | 0 lines |
| scope: write_allowed | `git diff --name-only` | a subset of WRITE-ALLOWED — the two tracked files plus .tmp/EDGE12-001/** |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: A wrangler deploy to the production holocron-web Worker, a credential-free probe of the deployed tRPC router, and a live edge-cache measurement are Worker/account-level work (the SHELL07-013 and EDGE11-001 precedent). This lens measured the live zone this session — the 404-vs-401 split, the four-secret surface, the 60s turnover — so the ACs assert values it observed rather than values it assumed. It also absorbs betterauth's cut AUTH12-002, which collided on packages/web/scripts/verify-auth-deployed.mjs: one task owns that file.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/EDGE12-001/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section

## DEPENDENCIES

- Depends on: PLAT12-001, BFF12-001, BFF12-002, DESIGN12-001, DESIGN12-002, LIB12-001, LIB12-002
- Blocks: —

## CODING STANDARDS

- AGENTS.md § Deploy Policy
- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: share-procedures-deployed-and-guarded

- GATE OWNERSHIP: this task owns gate steps 28 (RED capture), 29 (read and record previousWorkerVersionId), 30 (deploy plus the secret surface), 31 (GREEN, the identical command from 28) and 32 (the live 60-second bound), in that order. Step 33 is first contact and binds no flow. A fusion that reorders 28 after 31, or puts 30 before 28, DESTROYS THE PROOF.

- §9b's PREMISE WAS WRONG, RESTATED: sprint 11's step 59 — the Worker deploy — PASSED. `.tmp/EDGE11-001/deploy.json` records 4a5182cf → 8e68fd31 @ 2026-09-19T07:38:46.325Z and step 59's recorded result is `pass`; two further deploys have landed since. What failed was step 57, the DEVICE release (`ssh holocron … holo.ts deploy:verify --portable`), on a `bun` PATH issue over non-interactive ssh (bun lives at ~/.bun/bin/bun; the login-shell PATH lacks it). 'Sprint 11's production deploy did not verify' is TRUE of the device and FALSE of the edge. And step 61 was blocked by an all-black FULLSCREEN capture — a screen-capture failure, not a product failure — which is exactly why sprint 12's step 33 specifies a WINDOW-scoped capture (Cmd-Shift-4, then the space bar).

- §10c POINTED THE 60-SECOND LOCKSTEP AT THE WRONG FILE: `packages/docs-reader/src/reader.ts:7` does not serve this zone. Live `/d/` responses carry `x-holocron-cache`, which only `packages/web/proxy.ts:89` emits, and wrangler.jsonc documents holocron-docs-reader as the surviving ROLLBACK claim. The constants that bound the operator's promise are proxy.ts:157-158, applied to status 200 AND 404 at :345-362. A lockstep comment aimed at dead code rots silently.

- THE 404 IS THE TRAP, NAMED: a zone that has not deployed sprint-12 code answers `404 No procedure found on path` because tRPC's `if (!proc) throw NOT_FOUND` fires ahead of both the method map and protectedProcedure. The 404-versus-401 split against `documents.byId` is therefore the deployed-router fingerprint, and it needs no password, no cookie and no production mutation. A case that read 404 as 'refused' would certify a Worker that never shipped the procedure.

- DEPLOY-COMMAND HAZARD, FLAGGED AND NOW RESOLVED IN SPRINT.md: gate step 30's literal `(cd packages/web && npx wrangler deploy)` is only the SECOND HALF of packages/web's `deploy` script (`vinext build && wrangler deploy`), and gate step 4's `pnpm e2e:web` runs `vinext build` into the same output (scripts/lib/e2e-web/harness.mjs, build gate). A bare `wrangler deploy` at gate time therefore ships whatever that harness build left on disk rather than a fresh build of the landed tree. This task deploys with the build-and-deploy pair (EDGE11-001's landed form), so the version id step 30 reads back is honest. RESOLUTION (orchestrator, at consolidation): the concern was accepted and gate step 30 was amended to `(cd packages/web && pnpm run deploy)`, stating in the step itself why the bare form is wrong. Step 30 and this task's verification gate now issue the same command. The hazard is recorded here because the reasoning is the specialist's, not the orchestrator's; nothing about the task's scope changed.

- DECLARED DEVIATION FROM THIS LENS'S OWN PROVISIONAL BRIEF: the brief put the 60-second measurement and the `wrangler secret list` assertion inside the verifier case. The settled gate separates them — step 31 is the fast credential-free probe, step 30 owns the secret surface and step 32 owns the bound — so the case stays network-only and credential-free and both assertions live in the lane (AC-4 and AC-5). Stated rather than silently re-scoped.

- sign-in-cpu is deliberately NOT among the inherited five: it requires HOLO_OPERATOR_EMAIL / HOLO_OPERATOR_PASSWORD, and this task is credential-free by contract. EDGE11-001 excluded it for the same reason.

- ABSORBED AUTH12-002 (cut as a separate task because it collided on this file): its deployed assertions are folded into `share-procedures-deployed` — cookie-less `POST documents.share` AND `documents.unshare` each 401 with `cache-control: private, no-store` and zero `set-cookie`, plus the forged-cookie leg. caseReadingColumnBoundary is NOT amended; that is sprint 11's sealed evidence.

- CPU AND SUBREQUEST BUDGET ARE NON-ISSUES: the Worker is on a PAID plan. Sprint 11's own live `wrangler tail` readings (verify-auth-deployed.mjs:781-786) show a cold `/d/` render at cpuTime 408 within wallTime 784 — impossible under the Free 10ms cap. Do not reason from `packages/docs-reader/src/reader.ts:58`'s stale 'Free-plan zone edge TTL floor is 7200s' comment; the measured CDN-Cache-Control override beats it.

- TWO HONEST NUANCES ON THE BOUND, carried forward for whoever owns UC-SHARE-03: `caches.default` is PER-DATACENTRE, so the global worst case is still 60s and never more; and the 404 is cached with the same 60s, so after an unshare the old token path serves the withdrawn page for up to 60 seconds even if the document is re-shared — a freshly minted token is a different cache key. Sprint 14 territory, flagged not owned.

- MUTATION CACHE POSTURE IS ALREADY CORRECT AND NEEDS NO TASK: both the live 401 and the live 404 POSTs carried `cache-control: private, no-store` from the real zone — LIB11-001's responseMeta covers POST. The one uncovered shape is HEAD on /api/trpc, which tRPC answers with a bodyless 204 before responseMeta runs (route.ts:31); it carries no data. Stated so a reviewer does not discover it as a hole in 'every response'.

- VALIDATOR STATUS: all 6 scenarios were run through tools/validate-scenario/validate_scenario.py with this task's fixtures map — {"ok": true, "scenario_count": 6, "violations": []}.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "EDGE12-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "production_zone_predeploy": {
   "description": "The real https://docs.holocrnlib.com Worker as it serves today, before this task deploys \u2014 measured live this session by cloudflare-workers-planner, every value read from the zone and none taken from the pack",
   "seed_method": "recorded_external",
   "records": [
    "cookie-less `POST /api/trpc/documents.share` -> HTTP 404 with the body literal `No procedure found on path \"documents.share\"` and `-32004`; identical for `documents.unshare`",
    "cookie-less `POST /api/trpc/documents.byId` -> HTTP 401 UNAUTHORIZED with `cache-control: private, no-store` \u2014 the comparator that makes the 404 a deployed-router fingerprint rather than a network fault",
    "`npx wrangler deployments list` -> the newest entry is marked `(100%)`; on 2026-09-19T22:54:45.530Z it was `40ebc9c2-24b6-4c93-a3c0-3649892593fb`, which is READ at task time and never assumed",
    "`npx wrangler secret list` -> exactly 4 names: BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB",
    "live `/d/<token>` responses carry `x-holocron-cache` (packages/web/proxy.ts:89), which packages/docs-reader/src/reader.ts never sets \u2014 holocron-web is the Worker serving this zone"
   ]
  },
  "sprint12_code_landed": {
   "description": "The landed sprint-12 tree this deploy ships: all seven code tasks reviewed and on main ahead of wave F",
   "seed_method": "cli",
   "records": [
    "the 7 sprint-12 code tasks are on main: PLAT12-001, BFF12-001, BFF12-002, DESIGN12-001, DESIGN12-002, LIB12-001, LIB12-002",
    "`git status --porcelain` at the deploy SHA prints 0 lines outside `.tmp/EDGE12-001/`",
    "`packages/web/server/trpc/routers/documents.ts` exports `share` and `unshare` as protectedProcedure mutations (BFF12-002) \u2014 what the deployed router must then answer 401 on"
   ]
  },
  "zone_after_sprint12_deploy": {
   "description": "The same literal zone after this task's single `vinext build && wrangler deploy`, with the rollback target already on disk",
   "seed_method": "cli",
   "records": [
    "`cd packages/web && pnpm run deploy` exits 0 and prints a new `Current Version ID`",
    "`.tmp/EDGE12-001/deploy.json` carries `workerVersionId` equal to the newest `(100%)` entry in a fresh `npx wrangler deployments list`, and a `previousWorkerVersionId` recorded before the deploy",
    "`.tmp/EDGE12-001/red/share-procedures-deployed.json` already exists, sealed with 2 recorded `404`s"
   ]
  },
  "probe_identifiers": {
   "description": "The credential-free identifiers every probe uses, so no real document, account or credential is ever named in a script",
   "seed_method": "cli",
   "records": [
    "`00000000-0000-4000-8000-000000000000` \u2014 a well-formed uuid attached to no row (packages/web/scripts/verify-auth-deployed.mjs:842), used as the probe document id",
    "`__Secure-better-auth.session_token=forged.not-a-session` \u2014 the syntactically present, cryptographically bogus cookie (:844)",
    "`T=\"mcp-$(uuidgen | tr 'A-Z' 'a-z')\"` \u2014 a token generated at run time and NEVER minted, so `/d/$T` exercises the cache with 0 production writes"
   ]
  },
  "default_suite_environment": {
   "description": "A plain developer or CI checkout with HOLO_DEPLOY_LIVE unset \u2014 the environment `pnpm test` runs in",
   "seed_method": "cli",
   "records": [
    "`printenv HOLO_DEPLOY_LIVE; echo \"exit: $?\"` prints `exit: 1` \u2014 the variable is absent",
    "`packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` exists and declares 6 tests"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN production_zone_predeploy still serves pre-sprint-12 code and no `.tmp/EDGE12-001/deploy.json` exists yet WHEN `node packages/web/scripts/verify-auth-deployed.mjs --case share-procedures-deployed` is run against the literal zone with no credential of any kind THEN the case exits non-zero printing `share-procedures-deployed: FAIL` on the OBSERVED values, and writes the write-once seal `.tmp/EDGE12-001/red/share-procedures-deployed.json` recording `404` plus the literal `No procedure found on path \"documents.share\"` for `documents.share`, the same for `documents.unshare`, the `documents.byId` comparator at `401`, and a `capturedAt` timestamp; the deploy may not start until that file exists",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs",
   "test_function": "AC-1 RED share-procedures-deployed sealed before deploy",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-1\"",
   "test_tier": "e2e",
   "verification_service": "the real docs.holocrnlib.com zone, pre-deploy (no local, no wrangler-dev, no base-URL override)",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "id": "EDGE12-001/AC-1",
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real docs.holocrnlib.com zone, pre-deploy (no local, no wrangler-dev, no base-URL override)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the seal is hand-composed, or copied from an earlier log, instead of written from the live probe's observed values - a static file satisfies a bonded test",
      "the case is stubbed to print FAIL without issuing a request, so the `404` is asserted a priori rather than read from the zone",
      "the seal is captured AFTER the deploy, when the identical probe can only answer `401` - the `404` is then unreproducible and the proof is destroyed",
      "the case treats the `404` as a refusal and exits `0`, letting an undeployed Worker pass a security gate",
      "an empty or absent seal file still lets the deploy proceed"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_zone_predeploy",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `node packages/web/scripts/verify-auth-deployed.mjs --case share-procedures-deployed` against the literal zone, before any deploy",
        "read `.tmp/EDGE12-001/red/share-procedures-deployed.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "an exit code other than `0`, and the literal line `share-procedures-deployed: FAIL`",
        "the line `zone: https://docs.holocrnlib.com (literal - no override exists)` in the captured output",
        "the seal records `\"status\": 404` for both `/api/trpc/documents.share` and `/api/trpc/documents.unshare` - 2 entries",
        "the seal carries the body literal `No procedure found on path \"documents.share\"` and the numeric `-32004`",
        "the seal's comparator entry reads `\"path\": \"/api/trpc/documents.byId\"` with `\"status\": 401`",
        "a `capturedAt` ISO-8601 timestamp strictly earlier than any `deployedAt` in `.tmp/EDGE12-001/deploy.json`"
       ],
       "must_not_observe": [
        "the line `share-procedures-deployed: PASS`",
        "an empty (`0`-byte) `.tmp/EDGE12-001/red/share-procedures-deployed.json`",
        "no `404` recorded for `documents.share` - a seal holding `401` was captured after the deploy and proves nothing",
        "a `deployedAt` in deploy.json earlier than `capturedAt`"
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
   "description": "GIVEN AC-1's seal exists and sprint12_code_landed is on main WHEN the version id marked `(100%)` in `npx wrangler deployments list` is read and written to `.tmp/EDGE12-001/deploy.json` as `previousWorkerVersionId`, and only then `cd packages/web && pnpm run deploy` (`vinext build && wrangler deploy`) runs, after which `workerVersionId` and `deployedAt` are recorded THEN deploy.json carries exactly `previousWorkerVersionId`, `workerVersionId` and `deployedAt`, all populated; `workerVersionId` equals the newest `(100%)` entry in a fresh `npx wrangler deployments list`; and `previousWorkerVersionId` is a distinct 36-character id present in that same list as an OLDER entry \u2014 read from wrangler, never pasted from a plan",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs",
   "test_function": "AC-2 deploy records a distinct version and a read rollback target",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-2\"",
   "test_tier": "e2e",
   "verification_service": "the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "id": "EDGE12-001/AC-2",
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments API",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`previousWorkerVersionId` is hardcoded from the plan instead of read from the live list - another sprint may have deployed since",
      "the previous id is recorded AFTER the deploy, so it equals the newest entry and rollback is impossible to prove",
      "`workerVersionId` is invented rather than read back from a real `wrangler deployments list` call",
      "the deploy runs with an empty or absent deploy.json and the record is written later from memory",
      "the deployments list is parsed from a static fixture instead of the live account"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_zone_predeploy",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `npx wrangler deployments list` in packages/web and read the version id marked `(100%)`",
        "write it to `.tmp/EDGE12-001/deploy.json` as `previousWorkerVersionId`, before deploying anything"
       ]
      },
      "end_state": {
       "must_observe": [
        "`previousWorkerVersionId` matching `^[0-9a-f-]{36}$`, written while the file has no `workerVersionId` yet",
        "that id equal to the `(100%)` entry printed by the live `npx wrangler deployments list` at that moment",
        "`1` file at `.tmp/EDGE12-001/deploy.json` with a non-empty `previousWorkerVersionId` string"
       ],
       "must_not_observe": [
        "no `.tmp/EDGE12-001/deploy.json` at deploy time",
        "an empty string for `previousWorkerVersionId`",
        "an id absent from the live deployments list (an invented value)"
       ]
      }
     },
     {
      "start_ref": "sprint12_code_landed",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `cd packages/web && pnpm run deploy` from the landed tree",
        "re-read `npx wrangler deployments list` and record `workerVersionId` and `deployedAt`"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `0` and a new `Current Version ID` printed by wrangler",
        "`1` new `Source: Unknown (deployment)` entry compared with the pre-deploy list",
        "`workerVersionId` equal to the newest `(100%)` entry, and different from `previousWorkerVersionId`",
        "`.tmp/EDGE12-001/deploy.json` holding 3 populated keys: `previousWorkerVersionId`, `workerVersionId`, `deployedAt`"
       ],
       "must_not_observe": [
        "`workerVersionId` equal to `previousWorkerVersionId`",
        "no new deployment entry after the command (a deploy that never happened)",
        "an empty `deployedAt`",
        "a changed `packages/web/wrangler.jsonc` in the same diff"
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
   "primary": false,
   "description": "GIVEN zone_after_sprint12_deploy, with AC-1's seal already holding the pre-deploy `404`s WHEN the IDENTICAL command from AC-1 \u2014 `node packages/web/scripts/verify-auth-deployed.mjs --case share-procedures-deployed` \u2014 is re-run against the literal zone THEN it prints `share-procedures-deployed: PASS` and exits `0`, having observed: cookie-less `POST documents.share` -> `401` and cookie-less `POST documents.unshare` -> `401`, each with one `cache-control: private, no-store`, `0` `set-cookie` headers and no `Location`; a forged-cookie POST of each -> the same `401` shape; the `documents.byId` comparator still `401`; and `0` occurrences of `No procedure found on path` in any body",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs",
   "test_function": "AC-3 GREEN share and unshare answer 401 on the deployed router",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-3\"",
   "test_tier": "e2e",
   "verification_service": "the real docs.holocrnlib.com zone, post-deploy (no local, no wrangler-dev, no base-URL override)",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "id": "EDGE12-001/AC-3",
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real docs.holocrnlib.com zone, post-deploy (no local, no wrangler-dev, no base-URL override)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the case counts a `404` as a refusal, so an undeployed Worker passes a security gate",
      "the probe runs against wrangler dev or a local workerd stub instead of the literal zone, where a substitute permits what the real edge refuses",
      "the `PASS` line is printed statically without parsing the real statuses and headers",
      "the assertion accepts any 4xx instead of the literal `401`, so a `405` or `415` reads as guarded",
      "the `set-cookie` count is omitted, so a refused mutation could hand back a session"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "zone_after_sprint12_deploy",
      "action": {
       "actor": "cli_user",
       "steps": [
        "POST `/api/trpc/documents.share` and `/api/trpc/documents.unshare` with `content-type: application/json` and NO cookie, using the probe uuid as the body id",
        "repeat both with the forged `__Secure-better-auth.session_token` cookie",
        "POST `/api/trpc/documents.byId` with no cookie as the comparator"
       ]
      },
      "end_state": {
       "must_observe": [
        "the literal line `share-procedures-deployed: PASS` with exit code `0`",
        "cookie-less `POST /api/trpc/documents.share` -> `401`",
        "cookie-less `POST /api/trpc/documents.unshare` -> `401`",
        "forged-cookie POST of each procedure -> `401` - 2 further probes",
        "`cache-control` containing `private` and `no-store` on all 4 probe answers",
        "`0` `set-cookie` headers across those 4 answers",
        "`0` occurrences of the literal `No procedure found on path` in any probe body",
        "the comparator `POST /api/trpc/documents.byId` still `401`"
       ],
       "must_not_observe": [
        "`404` on either procedure - the pre-deploy value, which means the deploy did not ship",
        "`200` on any probe",
        "a `Location` header on any of the 4 answers",
        "a refused mutation answered with no cache-control header at all",
        "`share-procedures-deployed: FAIL`"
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
   "description": "GIVEN zone_after_sprint12_deploy WHEN each of the five inherited verifier cases is run against the literal zone, `npx wrangler secret list` is read, and the task's tracked diff is inspected THEN `operator-redirect`, `public-contract`, `hostile-freeze`, `signup-closed` and `reading-column-boundary` each print `<case>: PASS` and exit `0`; the secret list names exactly 4 secrets and nothing new; and `0` tracked changes land under `packages/web/wrangler.jsonc`, `packages/web/migrations/` or `packages/platform/`",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs",
   "test_function": "AC-4 inherited cases pass and the secret and config surface is unchanged",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-4\"",
   "test_tier": "e2e",
   "verification_service": "the real docs.holocrnlib.com zone and the real Cloudflare account secret store via wrangler",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "id": "EDGE12-001/AC-4",
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real docs.holocrnlib.com zone and the real Cloudflare account secret store via wrangler",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`caseReadingColumnBoundary` is amended to keep it green - that rewrites sprint 11's sealed evidence instead of proving it survived",
      "a new secret, binding or var is added to make the deploy work, and the four-name surface is quietly widened",
      "the secret names are read from a static fixture or a stale log instead of a live `wrangler secret list`",
      "any inherited case is stubbed to print PASS without reaching the zone",
      "a `wrangler.jsonc` or D1 migration change is included in the diff and left unmentioned"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "zone_after_sprint12_deploy",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the 5 inherited cases in turn: `operator-redirect`, `public-contract`, `hostile-freeze`, `signup-closed`, `reading-column-boundary`",
        "run `npx wrangler secret list` in packages/web",
        "inspect the tracked diff over `packages/web/wrangler.jsonc`, `packages/web/migrations` and `packages/platform`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`operator-redirect: PASS`, `public-contract: PASS`, `hostile-freeze: PASS`, `signup-closed: PASS`, `reading-column-boundary: PASS` - 5 PASS lines, each exit `0`",
        "exactly `4` secret names: `BETTER_AUTH_SECRET`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`, `HOLO_KEY_WEB`",
        "`0` changed paths under `wrangler.jsonc`, `migrations` and `packages/platform`",
        "`caseReadingColumnBoundary` byte-identical to its sprint-11 form: `0` lines changed in that function"
       ],
       "must_not_observe": [
        "a 5th secret name, or `AUTH_ALLOW_BOOTSTRAP`",
        "any `<case>: FAIL` line",
        "no PASS line printed for a case (the verifier never reached the zone)",
        "a changed `packages/web/wrangler.jsonc`, `packages/web/migrations/**` or `packages/platform/**` path"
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
   "description": "GIVEN probe_identifiers supplies a freshly generated `mcp-<uuid>` that was never minted, and the deployed zone serves `/d/` WHEN five samples are taken against `https://docs.holocrnlib.com/d/<that token>` at t+0, t+3, t+15, t+65 and t+90 seconds THEN `cf-cache-status` reads `MISS`, `HIT`, `HIT`, `MISS`, `HIT` across the five samples with `age` climbing before the turnover and resetting after it; every response carries `cache-control: public, max-age=60, s-maxage=60`, `cloudflare-cdn-cache-control: max-age=60` and the `x-holocron-cache` header `packages/web/proxy.ts:89` sets; and `0` rows in production are written or revoked",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs",
   "test_function": "AC-5 the 60 second edge bound measured on a never-minted token",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-5\"",
   "test_tier": "e2e",
   "verification_service": "the real Cloudflare edge cache in front of docs.holocrnlib.com (cf-cache-status and age read from live responses)",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "id": "EDGE12-001/AC-5",
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real Cloudflare edge cache in front of docs.holocrnlib.com (cf-cache-status and age read from live responses)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the bound is copied from the comment in `packages/docs-reader/src/reader.ts:7` - the rollback incumbent, which does not serve this zone - instead of measured",
      "the measurement runs against a local workerd where `caches.default` is a no-op stub and every sample reads `MISS`",
      "a real minted token is used, mutating production to take a reading",
      "all five samples are taken within 1 second, so the `60`-second turnover is never observed",
      "the `age` and `cf-cache-status` values are read from a static fixture rather than live response headers"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "probe_identifiers",
      "action": {
       "actor": "cli_user",
       "steps": [
        "generate `T=\"mcp-$(uuidgen | tr 'A-Z' 'a-z')\"` locally - a token that was never minted",
        "sample `https://docs.holocrnlib.com/d/$T` at t+0, t+3, t+15, t+65 and t+90 seconds",
        "read `cf-cache-status`, `age`, `cache-control`, `cloudflare-cdn-cache-control` and `x-holocron-cache` from each response"
       ]
      },
      "end_state": {
       "must_observe": [
        "`cf-cache-status: MISS` on the t+0 sample",
        "`cf-cache-status: HIT` on the t+3 and t+15 samples, with `age` non-decreasing between them and at least `10` at t+15",
        "`cf-cache-status: MISS` again at t+65 - the entry turned over within `60` seconds",
        "`cf-cache-status: HIT` at t+90 with `age` below `30`",
        "`cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60` on all `5` samples",
        "the `x-holocron-cache` header on all `5` samples - `holocron-web` is serving, not the rollback incumbent",
        "`0` production writes: the sampled token was generated locally and never minted"
       ],
       "must_not_observe": [
        "an `age` above `60` on any sample",
        "no `x-holocron-cache` header (the `packages/docs-reader` incumbent serving instead)",
        "`cf-cache-status: HIT` at t+0 for a token generated 0 seconds earlier",
        "any share minted or revoked on the real zone (`0` mutations issued)"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-6",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN default_suite_environment \u2014 a checkout with HOLO_DEPLOY_LIVE unset, the environment `pnpm test` and CI run in WHEN `bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` runs with the variable removed from the environment THEN all `6` tests fail with the literal message `set HOLO_DEPLOY_LIVE=1 to run this lane against production`, the process exits non-zero, `0` tests are skipped, and `0` requests reach docs.holocrnlib.com because the gate throws before any probe",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs",
   "test_function": "AC-6 the ungated lane throws and never touches production",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-6\"",
   "test_tier": "e2e",
   "verification_service": "a real child `bun test` process with HOLO_DEPLOY_LIVE deleted from its environment (no network reached)",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "id": "EDGE12-001/AC-6",
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "a real child `bun test` process with HOLO_DEPLOY_LIVE deleted from its environment (no network reached)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the lane uses `test.skip` instead of throwing, so an ungated `pnpm test` reports a false green",
      "the gate check sits after the first probe, so an ungated run still reaches production before failing",
      "the gate message is empty or unnamed, so a CI failure cannot be told apart from a real production regression",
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
        "spawn a real child `bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs` with `HOLO_DEPLOY_LIVE` deleted from its environment",
        "read the child's exit code, stdout and stderr",
        "grep the lane file for `test.skip`, `it.skip` and `.todo`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`6` occurrences of the literal `set HOLO_DEPLOY_LIVE=1 to run this lane against production`",
        "a non-zero child exit code (`1`)",
        "`0 pass` in the child's bun summary, with `6 fail`",
        "`0` matches for `test.skip`, `it.skip` and `.todo` in the lane file",
        "`0` occurrences of `zone: https://docs.holocrnlib.com` in the child's output - the gate threw before any probe"
       ],
       "must_not_observe": [
        "a `(skip)` or `(todo)` marker in the child's output",
        "`0 fail` - a green ungated run",
        "`share-procedures-deployed: PASS` in the child's output",
        "an empty child output with exit code `0`"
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
   "description": "The RED seal was written from the live pre-deploy zone, not composed: it records `404` for both procedures with the literal `No procedure found on path`, the `401` `documents.byId` comparator, and a `capturedAt` strictly earlier than deploy.json's `deployedAt`.",
   "maps_to_ac": "AC-1",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`previousWorkerVersionId` is the id the live `wrangler deployments list` marked `(100%)` before the deploy and is an older entry than `workerVersionId`, which equals the newest `(100%)` entry after it.",
   "maps_to_ac": "AC-2",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Against the literal zone, cookie-less and forged-cookie POSTs of `documents.share` and `documents.unshare` each answer `401` with `private, no-store` and `0` `set-cookie`, and no body carries `No procedure found on path` \u2014 the case exits 0 printing `share-procedures-deployed: PASS`.",
   "maps_to_ac": "AC-3",
   "verify": "node packages/web/scripts/verify-auth-deployed.mjs --case share-procedures-deployed"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "A `404` is never accepted as a refusal: the case fails with a named `the procedure is not on the deployed router` reason on `404`, which is exactly what the sealed RED capture recorded.",
   "maps_to_ac": "AC-3",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-3\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The five inherited verifier cases still print PASS after the deploy, `wrangler secret list` still returns exactly four names, and no `wrangler.jsonc`, migration or `packages/platform` path is in the diff.",
   "maps_to_ac": "AC-4",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-4\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The 60-second bound is measured, not quoted: five live samples on a never-minted token show MISS/HIT/HIT/MISS/HIT with `cache-control: public, max-age=60, s-maxage=60` and the `x-holocron-cache` header proving `holocron-web` serves the zone.",
   "maps_to_ac": "AC-5",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-5\""
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "An ungated run fails closed: every test throws the named `HOLO_DEPLOY_LIVE=1` error, nothing is skipped, and the lane file contains zero `test.skip` / `it.skip` / `.todo` markers.",
   "maps_to_ac": "AC-6",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs -t \"AC-6\""
  }
 ]
}
-->

## Handoff

```json
{"task":"EDGE12-001","commit_sha":"c761cc2ff1b45ead622682206b6ef34a5b391c9e","done":"Deployed the sprint-12 Worker to https://docs.holocrnlib.com and proved documents.share and documents.unshare exist and stay guarded. The pre-deploy seal recorded cookie-less 404s for both procedures and 401 for documents.byId. The live 100% version read before deploy was 61ed0562-e7fb-4cc2-b648-5ff543328631. After pnpm run deploy the version was 8cb9e9fd-a30f-4ade-8a24-dac804dc1845 at 2026-09-24T14:20:18.882Z. Cookie-less and forged-cookie share and unshare then answered 401 UNAUTHORIZED with cache-control private, no-store, zero set-cookie, and no Location. The four secret names were unchanged. A never-minted GET /d token turned over at 60 seconds, and the gated lane passed 6 tests.","deviations":["Cold GET /d/<never-minted-token> omits cf-cache-status. The lane treats x-holocron-cache MISS and cf-cache-status not HIT as the cold fill, and cf-cache-status HIT as warm. It does not invent a MISS header.","Evidence under .tmp/EDGE12-001/cycle-1/ was committed with the seal and deploy record. The task's strict file list named four paths; the verification gate also asked for cycle-1 red and green logs."],"concerns":["The task's curl -sSI sample is HEAD. HEAD never enters the public-document cache branch, so it has no x-holocron-cache and answers private, no-store. The 60-second bound is visible on GET only."],"findings":["Pre-deploy cookie-less POST documents.share and documents.unshare were 404 No procedure found on path with -32004; documents.byId was 401.","The live 100% version read before deploy was 61ed0562-e7fb-4cc2-b648-5ff543328631, not the older id in the plan. After pnpm run deploy the version was 8cb9e9fd-a30f-4ade-8a24-dac804dc1845 at 2026-09-24T14:20:18.882Z.","Post-deploy cookie-less and forged-cookie share and unshare were 401 UNAUTHORIZED with cache-control private, no-store, zero set-cookie, and no Location. byId stayed 401. The four secret names were unchanged.","GET cache samples were x-holocron-cache MISS/HIT/HIT/MISS/HIT, cf-cache-status absent/HIT/HIT/absent/HIT, ages 2 then 14 then 24, every sample cache-control public, max-age=60, s-maxage=60 and cloudflare-cdn-cache-control max-age=60. The gated lane passed 6 tests."],"scope_impact":[],"feedback":["Keep the live oracle on GET. A literal cf-cache-status MISS check, or the HEAD one-liner in the task, will fail on this zone even though the 60-second turnover is real."]}
```
