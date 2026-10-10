# EDGE14-001 — Ship sprint 14 to docs.holocrnlib.com with the rollback target recorded first, and add a credential-free verifier case that the zone's withdrawn page carries one coherent 60-second bound

> Sprint: [`sprint-14-revocation-is-one-click-and-a-stated-bound`](./SPRINT.md) · Sequence: 14 · Wave: D
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 3 · TYPE: INFRA · PRIORITY: P1
> Status: Backlog

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** Sprint 14 changes what the operator reads at the moment he unshares: the row's bound statement, the refusal copy and the derived TTL module all ship inside the Worker that serves `/library`. Until that Worker is live on docs.holocrnlib.com, first contact and the person-only step read a build that states nothing.

**Why it matters.** Gate steps 35-37 are the only steps where the address bar reads the real zone before the timing lane (EDGE14-002) runs. The zone already serves the 60-second withdrawn page; nothing proves the deployed headers still carry one coherent number.

**Current.** Observed live 2026-09-30 at HEAD d12eeddb9: the newest deployment is `ada602b1-34c3-4a6f-b111-5e783f90762a` (created 2026-09-26T23:07:49Z); a GET of the never-shared link `/d/mcp-00000000-0000-4000-8000-000000000000` answers 404 with `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`; `verify-auth-deployed.mjs` has 8 cases and none checks the withdrawn page's bound (`--case withdrawn-bound` prints a usage error and exits 1). No deploy has happened since sprint 13.

**Desired.** The rollback target read from wrangler and recorded, one build-and-deploy, and a credential-free `withdrawn-bound` case that proves the deployed headers carry one coherent bound. No device release, no purge path.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST read previousWorkerVersionId from a live `npx wrangler deployments list` and write it to `.tmp/EDGE14-001/deploy.json` BEFORE the deploy runs; never hardcode a value from any pack.
- MUST: MUST gate every test in the lane on HOLO_DEPLOY_LIVE=1 as the FIRST statement, throwing `set HOLO_DEPLOY_LIVE=1 to run this lane against production`, so a default run or CI can never touch production.
- MUST: MUST add `withdrawn-bound` as one additive entry in CASES and CASE_RUNNERS that GETs `/d/mcp-00000000-0000-4000-8000-000000000000` twice and requires 404, `cache-control: public, max-age=60, s-maxage=60`, `cloudflare-cdn-cache-control: max-age=60`, and three equal integers.
- MUST: MUST end `.tmp/EDGE14-001/deploy.json` with exactly 3 keys: previousWorkerVersionId, workerVersionId, deployedAt.
- NEVER: NEVER run `wrangler rollback`, rotate a secret, or change a binding, var, migration or packages/web/wrangler.jsonc.
- NEVER: NEVER let a HIT or MISS value decide a pass; cache state is recorded, never asserted (PRD landmine 3).
- NEVER: NEVER edit an existing case body in verify-auth-deployed.mjs.
- NEVER: NEVER add a device release, a platform change or a purge path to this sprint's deploy.
- STRICTLY: STRICTLY four write targets: packages/web/scripts/verify-auth-deployed.mjs (additive case only), packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs, packages/web/e2e/sprint-14/edge14-verify-live.test.mjs, and .tmp/EDGE14-001/**.
- STRICTLY: STRICTLY the file's existing idioms in the new case: the literal ZONE constant, fetchManual, print, jsonEvidence, and the Fatal fail-closed error.
- STRICTLY: STRICTLY the literal header strings stay in the case as an independent oracle beside worker/document-response.test.ts; the case cannot import the TypeScript constant.

## SPECIFICATION

**Objective:** Ship the landed sprint-14 tree to docs.holocrnlib.com with the rollback target recorded before the deploy, and prove credential-free against the literal zone that the withdrawn page carries one coherent 60-second bound.

**Success state:** `.tmp/EDGE14-001/deploy.json` carries a previousWorkerVersionId read live before the deploy plus a distinct workerVersionId and deployedAt; `verify-auth-deployed.mjs --case withdrawn-bound` prints `withdrawn-bound: PASS bound=60`; the seven inherited cases still PASS and `wrangler secret list` still names exactly 4 secrets; and `bun test` on the lane without HOLO_DEPLOY_LIVE=1 fails on all 5 tests.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **production_zone_predeploy** (cli): The real https://docs.holocrnlib.com Worker as it serves before the sprint-14 deploy, measured live 2026-09-30 at HEAD d12eeddb9
  - `npx wrangler deployments list` in packages/web marks one entry `(100%)`; observed as `ada602b1-34c3-4a6f-b111-5e783f90762a` (created 2026-09-26T23:07:49Z), READ at task time and never assumed
  - `npx wrangler secret list` names exactly 4 secrets: BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB
  - `node packages/web/scripts/verify-auth-deployed.mjs --case withdrawn-bound` prints a usage error and exits 1 because the case does not exist yet
- **sprint14_code_landed** (cli): The landed sprint-14 tree this deploy ships
  - BFF14-001, BFF14-002, LIB14-001 and DESIGN14-001 are reviewed and on main
  - `git status --porcelain` at the deploy SHA prints 0 lines outside `.tmp/EDGE14-001/`
  - packages/web/wrangler.jsonc is byte-unchanged since the EDGE13-001 deploy
- **withdrawn_token_probe** (cli): A link that was never shared, read from the real zone
  - `https://docs.holocrnlib.com/d/mcp-00000000-0000-4000-8000-000000000000` answered 404 on 2026-09-30 with `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`; its `x-holocron-cache` value read MISS on the first request and HIT on a later one (recorded, never asserted)
- **default_suite_environment** (cli): A plain developer or CI checkout with HOLO_DEPLOY_LIVE unset
  - `printenv HOLO_DEPLOY_LIVE; echo exit: $?` prints `exit: 1`
  - packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs declares 5 tests: AC-1, AC-2, withdrawn-bound, AC-4, AC-5

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The rollback target is read from the live deployments list and recorded before the deploy

**GIVEN** production_zone_predeploy and no `.tmp/EDGE14-001/deploy.json` exists yet
**WHEN** the version id marked `(100%)` in a live `npx wrangler deployments list` is written as `previousWorkerVersionId` before any deploy runs
**THEN** deploy.json holds exactly 1 key, `previousWorkerVersionId`, matching `^[0-9a-f-]{36}$` and equal to the live `(100%)` entry, with no `workerVersionId` key yet

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs` |
| Test function | `AC-1 rollback target recorded from the live list before the deploy` |
| Tier | `e2e` |
| Verification service | the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments list |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-1'` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments list
- **negative control** — would fail if:
  - previousWorkerVersionId is hardcoded from a pack instead of read from the live list
  - the deploy runs before this value is recorded, so it equals the post-deploy id and rollback cannot be proven
  - the record is a static file committed in advance, or the lane is a stub that writes a canned id without calling wrangler
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `production_zone_predeploy` · actor: cli_user
  - step: run `cd packages/web && npx wrangler deployments list` and read the version id marked `(100%)`
  - step: write it into `.tmp/EDGE14-001/deploy.json` as previousWorkerVersionId before deploying anything
  - must_observe: previousWorkerVersionId matching `^[0-9a-f-]{36}$`, equal to the live `(100%)` entry at that moment (`ada602b1-34c3-4a6f-b111-5e783f90762a` when nothing was deployed since sprint 13)
  - must_observe: 1 file at `.tmp/EDGE14-001/deploy.json` holding exactly 1 key
  - must_not_observe: an id absent from the live deployments list
  - must_not_observe: a workerVersionId key present before the deploy runs
  - must_not_observe: a deviceReleaseObserved key, because this sprint has no device release
  - must_not_observe: an empty (0-byte) `.tmp/EDGE14-001/deploy.json` or `jq: error: Could not open`

</details>

### AC-2 — The deploy ships the landed tree and records a distinct live version

**GIVEN** AC-1's deploy.json exists and sprint14_code_landed is on main
**WHEN** `cd packages/web && pnpm run deploy` exits 0, the live list is re-read and `workerVersionId` plus `deployedAt` are merged into deploy.json
**THEN** `workerVersionId` equals the newest `(100%)` entry, differs from `previousWorkerVersionId`, `deployedAt` is populated, and the record holds exactly 3 keys

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs` |
| Test function | `AC-2 deploy recorded with a distinct live version` |
| Tier | `e2e` |
| Verification service | the real Cloudflare account pinned in packages/web/wrangler.jsonc, via wrangler deploy and the live deployments list |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-2'` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real Cloudflare account pinned in packages/web/wrangler.jsonc, via wrangler deploy and the live deployments list
- **negative control** — would fail if:
  - the deploy is skipped so workerVersionId equals previousWorkerVersionId
  - workerVersionId is copied from a remembered value instead of the newest live (100%) entry
  - deploy.json is a static file with a canned workerVersionId, or the lane is a stub that never reads the live list
  - deploy.json carries a fourth key such as deviceReleaseObserved
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `sprint14_code_landed` · actor: cli_user
  - step: run `cd packages/web && pnpm run deploy` and read `Current Version ID`
  - step: run `npx wrangler deployments list | tail -8` and merge workerVersionId and deployedAt into deploy.json
  - step: run the jq check from gate step 36
  - must_observe: the jq check prints exactly `[true,true,true,3]`
  - must_observe: workerVersionId equal to the newest `(100%)` entry and different from previousWorkerVersionId
  - must_observe: exit code 0 from `pnpm run deploy`
  - must_not_observe: workerVersionId equal to previousWorkerVersionId
  - must_not_observe: a record with 2 keys or 4 keys
  - must_not_observe: `jq: error: Could not open`, the empty start state where no record exists

</details>

### AC-3 — The zone's withdrawn page carries one coherent 60-second bound

**GIVEN** withdrawn_token_probe and the sprint-14 Worker live
**WHEN** the lane's `withdrawn-bound` test spawns `node packages/web/scripts/verify-auth-deployed.mjs --case withdrawn-bound`, which GETs the never-shared link twice
**THEN** both answers are 404 with `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`, the three parsed integers are equal, and the child prints `withdrawn-bound: PASS bound=60` and exits 0

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs` |
| Test function | `withdrawn-bound withdrawn page carries one coherent 60-second bound` |
| Tier | `e2e` |
| Verification service | the literal https://docs.holocrnlib.com zone, credential-free, through verify-auth-deployed.mjs --case withdrawn-bound spawned by the lane |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'withdrawn-bound'` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the literal https://docs.holocrnlib.com zone, credential-free, through verify-auth-deployed.mjs --case withdrawn-bound spawned by the lane
- **negative control** — would fail if:
  - the case accepts any 4xx instead of the literal 404
  - the case passes when max-age, s-maxage and the CDN value differ
  - the case is a stub that prints PASS without fetching, or fetches only once
  - a HIT or MISS value is used as the verdict
- **evidence**: stdout (capture required: True)
- **case 1** — start `withdrawn_token_probe` · actor: cli_user
  - step: run `node packages/web/scripts/verify-auth-deployed.mjs --case withdrawn-bound`
  - must_observe: the line `withdrawn-bound: PASS bound=60`
  - must_observe: status 404 on 2 of 2 fetches
  - must_observe: `cache-control: public, max-age=60, s-maxage=60` on 2 of 2 fetches and `cloudflare-cdn-cache-control: max-age=60` on 2 of 2 fetches
  - must_observe: exit code 0
  - must_not_observe: a 200 answer
  - must_not_observe: a bound other than 60
  - must_not_observe: the usage error `FAIL: usage: verify-auth-deployed.mjs --case`, the empty start state where the case does not exist
  - must_not_observe: `0 pass` from the lane test, meaning no test ran

</details>

### AC-4 — The seven inherited cases still pass and the secret surface is unchanged

**GIVEN** the sprint-14 Worker is deployed
**WHEN** the seven inherited credential-free cases run against the literal zone and `npx wrangler secret list` runs
**THEN** seven `<case>: PASS` lines print with every run exiting 0, exactly 4 secret names are listed, and no protected path is in the diff

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs` |
| Test function | `AC-4 seven inherited cases and the secret surface unchanged` |
| Tier | `e2e` |
| Verification service | the literal https://docs.holocrnlib.com zone and the real Cloudflare account (wrangler secret list) |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-4'` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the literal https://docs.holocrnlib.com zone and the real Cloudflare account (wrangler secret list)
- **negative control** — would fail if:
  - the deploy changed a binding, var or secret so the list is not exactly the 4 names
  - an inherited case is dropped from the loop so fewer than 7 PASS lines print
  - the loop is a static echo of PASS lines with no fetch against the zone
  - the deploy regressed the public contract or the operator redirect
- **evidence**: stdout (capture required: True)
- **case 1** — start `production_zone_predeploy` · actor: cli_user
  - step: run the seven cases operator-redirect, public-contract, hostile-freeze, signup-closed, reading-column-boundary, share-procedures-deployed and list-guard-no-leak
  - step: run `cd packages/web && npx wrangler secret list`
  - step: run `git diff --name-only main...HEAD -- packages/web/wrangler.jsonc packages/web/migrations packages/platform packages/docs-reader .spec/e2e-policy`
  - must_observe: 7 lines of the form `<case>: PASS`
  - must_observe: exactly 4 secret names: BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB
  - must_observe: 0 lines from the scope diff
  - must_not_observe: a `<case>: FAIL` line
  - must_not_observe: a fifth secret name or a missing secret name
  - must_not_observe: an empty output with 0 PASS lines

</details>

### AC-5 — An ungated run fails closed and touches nothing

**GIVEN** default_suite_environment
**WHEN** the lane's AC-5 test spawns a child `bun test` on the same file with HOLO_DEPLOY_LIVE removed from the child's environment only
**THEN** the child exits 1, all 5 tests fail each naming `set HOLO_DEPLOY_LIVE=1 to run this lane against production`, and the file holds 0 skip or todo markers

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs` |
| Test function | `AC-5 ungated run fails closed` |
| Tier | `e2e` |
| Verification service | a child bun test process on the lane file with HOLO_DEPLOY_LIVE removed from its environment only |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-5'` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: a child bun test process on the lane file with HOLO_DEPLOY_LIVE removed from its environment only
- **negative control** — would fail if:
  - a test skips instead of throwing the named error
  - the gate is a stub that returns success without throwing, or is not the first statement so a network call happens before the throw
  - the child returns exit 0
- **evidence**: stdout (capture required: True)
- **case 1** — start `default_suite_environment` · actor: cli_user
  - step: run the AC-5 test, which spawns the ungated child and reads its exit code and output
  - must_observe: child exit code 1
  - must_observe: 5 failures each containing `set HOLO_DEPLOY_LIVE=1 to run this lane against production`
  - must_observe: 0 occurrences of test.skip, it.skip or .todo in the lane file
  - must_not_observe: child exit code 0
  - must_not_observe: any test reported as skipped
  - must_not_observe: an empty child output with no named error

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | previousWorkerVersionId equals the id the live wrangler deployments list marked (100%) before the deploy runs. | AC-1 | happy_path | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-1'` |
| TC-2 | workerVersionId equals the newest (100%) entry and differs from previousWorkerVersionId after pnpm run deploy. | AC-2 | happy_path | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-2'` |
| TC-3 | The withdrawn-bound case prints `withdrawn-bound: PASS bound=60` and exits 0 against the literal zone. | AC-3 | happy_path | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'withdrawn-bound'` |
| TC-4 | Exactly 4 secret names are listed by wrangler secret list after the deploy. | AC-4 | edge_case | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-4'` |
| TC-5 | The ungated child process exits 1 with 5 failures naming the HOLO_DEPLOY_LIVE gate. | AC-5 | error_case | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-5'` |

## READING LIST (canonical pattern first)

- `packages/web/scripts/verify-auth-deployed.mjs` :1-102, :184-230, :1118-1135, :1284-1303 - the literal ZONE constant, fetchManual, the Fatal fail-closed error, the share-procedures-deployed case as the nearest header-exact sibling, and CASES/CASE_RUNNERS/main where withdrawn-bound registers
- `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` :whole file - the landed lane this one copies (gate as first statement, rollback record, inherited cases, secrets, ungated child)
- `packages/web/proxy.ts` :89, :157-158, :395 - CACHE_STATE_HEADER and the public header pair the deployed zone must still serve
- `packages/web/worker/document-response.test.ts` :129-216 - the local exact-header oracle the new case mirrors against the real zone
- `packages/web/package.json` :13 - the deploy script (`vinext build && wrangler deploy`)
- `.spec/prds/web-client/tasks/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/TASK-EDGE13-001.md` :whole file - the house precedent for this exact shape
- `.tmp/kb-sprint-tasks-plan/sprint-14-revocation-is-one-click-and-a-stated-bound/SPRINT.candidate.md` gate steps 35-37 - the verbatim steps this task owns
- `.tmp/kb-sprint-tasks-plan/sprint-14-revocation-is-one-click-and-a-stated-bound/FUSION-R2.md` ruling F - BFF14-001 adds the OG route pair and next.config.ts equality check

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/scripts/verify-auth-deployed.mjs (MODIFY)
- packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs (NEW)
- packages/web/e2e/sprint-14/edge14-verify-live.test.mjs (NEW)
- .tmp/EDGE14-001/ (NEW)

**WRITE-PROHIBITED**

- packages/web/wrangler.jsonc
- packages/web/proxy.ts
- packages/web/worker/**
- packages/web/server/**
- packages/web/app/**
- packages/web/components/**
- packages/web/lib/**
- packages/web/migrations/**
- packages/web/package.json
- packages/platform/**
- packages/docs-reader/**
- .spec/e2e-policy/**
- packages/web/scripts/revocation-canary.mjs
- packages/web/e2e/sprint-11/**
- packages/web/e2e/sprint-12/**
- packages/web/e2e/sprint-13/**
- packages/web/scripts/verify-auth-deployed.mjs - every existing case body; the new case is additive only

## CAPABILITY CHAIN

- **touches**: CAP-EDGE-01
- **provide**: sprint-14-worker-live: docs.holocrnlib.com serves the sprint-14 build; .tmp/EDGE14-001/deploy.json {previousWorkerVersionId, workerVersionId, deployedAt}
- **provide**: verify-auth-deployed.mjs --case withdrawn-bound: credential-free proof that the zone's withdrawn page carries one coherent bound
- **provide**: the lane edge14-deploy-live.test.mjs (HOLO_DEPLOY_LIVE=1 gated)
- **consume**: BFF14-001 lib/public-cache-policy.ts (the one TTL module proxy.ts imports)
- **consume**: BFF14-002 and LIB14-001 and DESIGN14-001 row statement and refusal copy, which ship inside this Worker (LIB14-002 merged into BFF14-002; DESIGN14-002 withdrawn)
- **consume**: live wrangler deployments list and the account pinned in packages/web/wrangler.jsonc
- **boundary_contract**: THE ORDER IS THE PROOF FOR THE ROLLBACK: previousWorkerVersionId is read from the live list and recorded BEFORE wrangler deploy runs
- **boundary_contract**: Every assertion runs against the LITERAL https://docs.holocrnlib.com: no base-URL override, no wrangler-dev fallback, no local workerd substitute
- **boundary_contract**: 100% credential-free and read-only on production data: this task shares and unshares nothing; the canary belongs to PLAT14-002 and EDGE14-002
- **boundary_contract**: No new binding, secret, var or D1 migration; editing packages/web/wrangler.jsonc means the scope changed and the task must STOP and report blocked
- **boundary_contract**: The stated bound is the TTL: no purge-on-unshare exists because caches.default is per-colo and a Worker cannot purge other colos

## DESIGN / CODE PATTERN

**References**

- AGENTS.md Deploy Policy
- packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs
- packages/web/worker/document-response.test.ts

**Interaction notes**

- ORDER: (1) write the withdrawn-bound case and the lane with RED logs under .tmp/EDGE14-001/cycle-1/red/; (2) AC-1 records the rollback target; (3) `cd packages/web && pnpm run deploy`; (4) merge workerVersionId and deployedAt; (5) the lane's AC-2, withdrawn-bound, AC-4 and AC-5 tests run GREEN; re-running AC-1 after the deploy verifies the persisted record and never rewrites it.
- WORKER CACHE PATHS are reviewed here, never added: no purge-on-unshare exists, so the 60-second TTL is the bound. The TTL literal lives in proxy.ts:157-158, assets/[id]/route.ts:26-27, opengraph-image/route.ts:62-63 and next.config.ts:32-33; the reviewer confirms BFF14-001 derives the opengraph pair from the same module or records why it stays a literal. The versioned 24-hour OG card is a deliberate exception (REDHAT CHG-002), and next.config.ts is overwritten by proxy.ts for /d/.
- WITHDRAWN-BOUND CASE: fetch twice with fetchManual, require status 404, read cache-control and cloudflare-cdn-cache-control exactly, parse max-age, s-maxage and the CDN max-age, require the three integers equal, print `withdrawn-bound: PASS bound=<n>`; record x-holocron-cache in evidence only.
- AC-3 ROUTING: the lane test titled withdrawn-bound spawns the script as a child and asserts its PASS line and exit code, like EDGE13-001's list-guard-no-leak.
- AC-5 SELF-TEST SHAPE: the outer command runs WITH HOLO_DEPLOY_LIVE=1; the test spawns a child bun test with the variable deleted from the child's environment only, so no recursion occurs.

**Pattern:** Record the rollback target, deploy the landed tree, re-run a credential-free probe for GREEN: the SHELL07-013 / EDGE11-001 / EDGE12-001 / EDGE13-001 pattern.

**Pattern source:** `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs:1-60` (gate constants and lane shape) and `:69-90` (the HOLO_DEPLOY_LIVE throw as the first statement of each test); `packages/web/scripts/verify-auth-deployed.mjs:1118-1135` (the header-exact share-procedures-deployed case the new case mirrors) and `:1284-1303` (CASES, CASE_RUNNERS and main)

**Anti-pattern:** deploying before previousWorkerVersionId is recorded; hardcoding previousWorkerVersionId; asserting HIT or MISS as a verdict; accepting any 4xx as the withdrawn page; test.skip instead of a thrown gate error; running wrangler rollback inside the lane.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/EDGE14-001/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 rollback recorded | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-1'` | previousWorkerVersionId equal to the live (100%) entry; 1 key; no workerVersionId |
| AC-2 deploy | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-2'` | jq check prints [true,true,true,3] |
| AC-3 withdrawn-bound, credential-free | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'withdrawn-bound'` | exit 0; the child prints withdrawn-bound: PASS bound=60 |
| AC-4 nothing widened | `for c in operator-redirect public-contract hostile-freeze signup-closed reading-column-boundary share-procedures-deployed list-guard-no-leak; do node packages/web/scripts/verify-auth-deployed.mjs --case $c; done; cd packages/web && npx wrangler secret list` | 7 PASS lines; exactly 4 secret names |
| AC-5 ungated self-test | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-5'` | exit 0; the spawned child exits 1 with 5 failures naming the gate |
| raw ungated lane | `bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs` | exit code 1; 5 failures each naming the HOLO_DEPLOY_LIVE gate; 0 skipped |
| lint (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error scripts/verify-auth-deployed.mjs e2e/sprint-14/edge14-deploy-live.test.mjs` | exit 0 |
| typecheck (web) | `pnpm --filter @holocron/web typecheck` | exit 0 |
| boundaries (web) | `pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope: nothing widened | `git diff --name-only main...HEAD -- packages/web/wrangler.jsonc packages/web/migrations packages/platform packages/docs-reader .spec/e2e-policy` | 0 lines |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: A wrangler deploy to the production holocron-web Worker and a credential-free probe of the deployed zone's cache headers are Worker and account-level work (the SHELL07-013 / EDGE11-001 / EDGE12-001 / EDGE13-001 precedent). The live Worker version, the three-vantage cache behaviour and the withdrawn-page headers were all measured on 2026-09-30, so the ACs assert observed values.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/EDGE14-001/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file and names its test_function token (a `-t` grep); the raw script path is never itself an AC's verify target
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- The reviewer confirms BFF14-001 derives the opengraph-image pair from the one TTL module or records why it stays a literal, and that no purge path or new binding was added
- Every must_observe carries a concrete literal, count, or value
- Every `write_allowed` annotation is exactly `(NEW)` or `(MODIFY)`

## DEPENDENCIES

- Depends on: BFF14-001, BFF14-002, LIB14-001, DESIGN14-001
- Blocks: EDGE14-002

## CODING STANDARDS

- AGENTS.md Deploy Policy
- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: sprint-14-worker-deployed-rollback-recorded. The sprint-14 Worker is live with its rollback target recorded, and the zone's withdrawn page carries one coherent 60-second bound.
- GATE OWNERSHIP: this task owns gate steps 35 (rollback target), 36 (deploy) and 37 (inherited cases plus withdrawn-bound). First contact (step 44) binds no flow but this task is among those it exercises, together with BFF14-001.
- WRITE_ALLOWED annotation: the consolidated entry for verify-auth-deployed.mjs carried a long parenthetical; it is normalized to exactly `(MODIFY)` (sprint 13's repair round 1 showed a long parenthetical breaks path matching). The additive-only rule moved into GUARDRAILS and CRITICAL CONSTRAINTS. No path was added or removed.
- depends_on follows the fusion edit: LIB14-002 merged into BFF14-002 and DESIGN14-002 was withdrawn, so the stale ids are gone from `consumes`.
- REPAIR ROUND (fakeability floor): every negative control now names a stub, static, empty or no-op condition, every case's must_not_observe carries the empty or start signature, and `design.pattern_source` names the file and line range of the copied pattern. No other field changed.
- PRODUCTION POSTURE: the lane is opt-in gated by HOLO_DEPLOY_LIVE=1 (refusal is the first statement of every test) and never runs in CI. Playwright's testMatch is `**/*.spec.ts`, so the blocking suite never collects this `.test.mjs`.
- NO DEVICE RELEASE: executor.ts share_document and unshare_document and the MCP surface are unchanged, and production already runs them (container label 199515f3b per PLAT13-002). `deviceReleaseObserved` from EDGE13-001 is dropped.
- The credential-free `withdrawn-bound` case proves the DEPLOYED headers carry one coherent number. The stated bound in the UI comes from BFF14-001's module; this case is the independent oracle that the zone still serves it.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"EDGE14-001","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"production_zone_predeploy":{"description":"The real https://docs.holocrnlib.com Worker as it serves before the sprint-14 deploy, measured live 2026-09-30 at HEAD d12eeddb9","seed_method":"cli","records":["`npx wrangler deployments list` in packages/web marks one entry `(100%)`; observed as `ada602b1-34c3-4a6f-b111-5e783f90762a` (created 2026-09-26T23:07:49Z), READ at task time and never assumed","`npx wrangler secret list` names exactly 4 secrets: BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB","`node packages/web/scripts/verify-auth-deployed.mjs --case withdrawn-bound` prints a usage error and exits 1 because the case does not exist yet"]},"sprint14_code_landed":{"description":"The landed sprint-14 tree this deploy ships","seed_method":"cli","records":["BFF14-001, BFF14-002, LIB14-001 and DESIGN14-001 are reviewed and on main","`git status --porcelain` at the deploy SHA prints 0 lines outside `.tmp/EDGE14-001/`","packages/web/wrangler.jsonc is byte-unchanged since the EDGE13-001 deploy"]},"withdrawn_token_probe":{"description":"A link that was never shared, read from the real zone","seed_method":"cli","records":["`https://docs.holocrnlib.com/d/mcp-00000000-0000-4000-8000-000000000000` answered 404 on 2026-09-30 with `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`; its `x-holocron-cache` value read MISS on the first request and HIT on a later one (recorded, never asserted)"]},"default_suite_environment":{"description":"A plain developer or CI checkout with HOLO_DEPLOY_LIVE unset","seed_method":"cli","records":["`printenv HOLO_DEPLOY_LIVE; echo exit: $?` prints `exit: 1`","packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs declares 5 tests: AC-1, AC-2, withdrawn-bound, AC-4, AC-5"]}},"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":false,"description":"GIVEN production_zone_predeploy and no `.tmp/EDGE14-001/deploy.json` exists yet WHEN the version id marked `(100%)` in a live `npx wrangler deployments list` is written as `previousWorkerVersionId` before any deploy runs THEN deploy.json holds exactly 1 key, `previousWorkerVersionId`, matching `^[0-9a-f-]{36}$` and equal to the live `(100%)` entry, with no `workerVersionId` key yet","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs","test_function":"AC-1 rollback target recorded from the live list before the deploy","verify":"HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-1'","test_tier":"e2e","verification_service":"the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments list","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"the real Cloudflare account pinned in packages/web/wrangler.jsonc, via the live wrangler deployments list","topology":"single-node","negative_control":{"would_fail_if":["previousWorkerVersionId is hardcoded from a pack instead of read from the live list","the deploy runs before this value is recorded, so it equals the post-deploy id and rollback cannot be proven","the record is a static file committed in advance, or the lane is a stub that writes a canned id without calling wrangler"]},"evidence":{"artifact_type":"file_artifact","required_capture":true},"cases":[{"start_ref":"production_zone_predeploy","action":{"actor":"cli_user","steps":["run `cd packages/web && npx wrangler deployments list` and read the version id marked `(100%)`","write it into `.tmp/EDGE14-001/deploy.json` as previousWorkerVersionId before deploying anything"]},"end_state":{"must_observe":["previousWorkerVersionId matching `^[0-9a-f-]{36}$`, equal to the live `(100%)` entry at that moment (`ada602b1-34c3-4a6f-b111-5e783f90762a` when nothing was deployed since sprint 13)","1 file at `.tmp/EDGE14-001/deploy.json` holding exactly 1 key"],"must_not_observe":["an id absent from the live deployments list","a workerVersionId key present before the deploy runs","a deviceReleaseObserved key, because this sprint has no device release","an empty (0-byte) `.tmp/EDGE14-001/deploy.json` or `jq: error: Could not open`"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":true,"description":"GIVEN AC-1's deploy.json exists and sprint14_code_landed is on main WHEN `cd packages/web && pnpm run deploy` exits 0, the live list is re-read and `workerVersionId` plus `deployedAt` are merged into deploy.json THEN `workerVersionId` equals the newest `(100%)` entry, differs from `previousWorkerVersionId`, `deployedAt` is populated, and the record holds exactly 3 keys","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs","test_function":"AC-2 deploy recorded with a distinct live version","verify":"HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-2'","test_tier":"e2e","verification_service":"the real Cloudflare account pinned in packages/web/wrangler.jsonc, via wrangler deploy and the live deployments list","surface_policy":null,"scenario":{"primary":true,"tier":"visible","test_tier":"e2e","verification_service":"the real Cloudflare account pinned in packages/web/wrangler.jsonc, via wrangler deploy and the live deployments list","topology":"single-node","negative_control":{"would_fail_if":["the deploy is skipped so workerVersionId equals previousWorkerVersionId","workerVersionId is copied from a remembered value instead of the newest live (100%) entry","deploy.json is a static file with a canned workerVersionId, or the lane is a stub that never reads the live list","deploy.json carries a fourth key such as deviceReleaseObserved"]},"evidence":{"artifact_type":"file_artifact","required_capture":true},"cases":[{"start_ref":"sprint14_code_landed","action":{"actor":"cli_user","steps":["run `cd packages/web && pnpm run deploy` and read `Current Version ID`","run `npx wrangler deployments list | tail -8` and merge workerVersionId and deployedAt into deploy.json","run the jq check from gate step 36"]},"end_state":{"must_observe":["the jq check prints exactly `[true,true,true,3]`","workerVersionId equal to the newest `(100%)` entry and different from previousWorkerVersionId","exit code 0 from `pnpm run deploy`"],"must_not_observe":["workerVersionId equal to previousWorkerVersionId","a record with 2 keys or 4 keys","`jq: error: Could not open`, the empty start state where no record exists"]}}]},"maps_to_ac":null},{"id":"AC-3","type":"acceptance_criterion","primary":false,"description":"GIVEN withdrawn_token_probe and the sprint-14 Worker live WHEN the lane's `withdrawn-bound` test spawns `node packages/web/scripts/verify-auth-deployed.mjs --case withdrawn-bound`, which GETs the never-shared link twice THEN both answers are 404 with `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`, the three parsed integers are equal, and the child prints `withdrawn-bound: PASS bound=60` and exits 0","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs","test_function":"withdrawn-bound withdrawn page carries one coherent 60-second bound","verify":"HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'withdrawn-bound'","test_tier":"e2e","verification_service":"the literal https://docs.holocrnlib.com zone, credential-free, through verify-auth-deployed.mjs --case withdrawn-bound spawned by the lane","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"the literal https://docs.holocrnlib.com zone, credential-free, through verify-auth-deployed.mjs --case withdrawn-bound spawned by the lane","topology":"single-node","negative_control":{"would_fail_if":["the case accepts any 4xx instead of the literal 404","the case passes when max-age, s-maxage and the CDN value differ","the case is a stub that prints PASS without fetching, or fetches only once","a HIT or MISS value is used as the verdict"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"withdrawn_token_probe","action":{"actor":"cli_user","steps":["run `node packages/web/scripts/verify-auth-deployed.mjs --case withdrawn-bound`"]},"end_state":{"must_observe":["the line `withdrawn-bound: PASS bound=60`","status 404 on 2 of 2 fetches","`cache-control: public, max-age=60, s-maxage=60` on 2 of 2 fetches and `cloudflare-cdn-cache-control: max-age=60` on 2 of 2 fetches","exit code 0"],"must_not_observe":["a 200 answer","a bound other than 60","the usage error `FAIL: usage: verify-auth-deployed.mjs --case`, the empty start state where the case does not exist","`0 pass` from the lane test, meaning no test ran"]}}]},"maps_to_ac":null},{"id":"AC-4","type":"acceptance_criterion","primary":false,"description":"GIVEN the sprint-14 Worker is deployed WHEN the seven inherited credential-free cases run against the literal zone and `npx wrangler secret list` runs THEN seven `<case>: PASS` lines print with every run exiting 0, exactly 4 secret names are listed, and no protected path is in the diff","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs","test_function":"AC-4 seven inherited cases and the secret surface unchanged","verify":"HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-4'","test_tier":"e2e","verification_service":"the literal https://docs.holocrnlib.com zone and the real Cloudflare account (wrangler secret list)","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"the literal https://docs.holocrnlib.com zone and the real Cloudflare account (wrangler secret list)","topology":"single-node","negative_control":{"would_fail_if":["the deploy changed a binding, var or secret so the list is not exactly the 4 names","an inherited case is dropped from the loop so fewer than 7 PASS lines print","the loop is a static echo of PASS lines with no fetch against the zone","the deploy regressed the public contract or the operator redirect"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"production_zone_predeploy","action":{"actor":"cli_user","steps":["run the seven cases operator-redirect, public-contract, hostile-freeze, signup-closed, reading-column-boundary, share-procedures-deployed and list-guard-no-leak","run `cd packages/web && npx wrangler secret list`","run `git diff --name-only main...HEAD -- packages/web/wrangler.jsonc packages/web/migrations packages/platform packages/docs-reader .spec/e2e-policy`"]},"end_state":{"must_observe":["7 lines of the form `<case>: PASS`","exactly 4 secret names: BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB","0 lines from the scope diff"],"must_not_observe":["a `<case>: FAIL` line","a fifth secret name or a missing secret name","an empty output with 0 PASS lines"]}}]},"maps_to_ac":null},{"id":"AC-5","type":"acceptance_criterion","primary":false,"description":"GIVEN default_suite_environment WHEN the lane's AC-5 test spawns a child `bun test` on the same file with HOLO_DEPLOY_LIVE removed from the child's environment only THEN the child exits 1, all 5 tests fail each naming `set HOLO_DEPLOY_LIVE=1 to run this lane against production`, and the file holds 0 skip or todo markers","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs","test_function":"AC-5 ungated run fails closed","verify":"HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-5'","test_tier":"e2e","verification_service":"a child bun test process on the lane file with HOLO_DEPLOY_LIVE removed from its environment only","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"a child bun test process on the lane file with HOLO_DEPLOY_LIVE removed from its environment only","topology":"single-node","negative_control":{"would_fail_if":["a test skips instead of throwing the named error","the gate is a stub that returns success without throwing, or is not the first statement so a network call happens before the throw","the child returns exit 0"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"default_suite_environment","action":{"actor":"cli_user","steps":["run the AC-5 test, which spawns the ungated child and reads its exit code and output"]},"end_state":{"must_observe":["child exit code 1","5 failures each containing `set HOLO_DEPLOY_LIVE=1 to run this lane against production`","0 occurrences of test.skip, it.skip or .todo in the lane file"],"must_not_observe":["child exit code 0","any test reported as skipped","an empty child output with no named error"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","description":"previousWorkerVersionId equals the id the live wrangler deployments list marked (100%) before the deploy runs.","maps_to_ac":"AC-1","verify":"HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-1'"},{"id":"TC-2","type":"test_criterion","description":"workerVersionId equals the newest (100%) entry and differs from previousWorkerVersionId after pnpm run deploy.","maps_to_ac":"AC-2","verify":"HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-2'"},{"id":"TC-3","type":"test_criterion","description":"The withdrawn-bound case prints `withdrawn-bound: PASS bound=60` and exits 0 against the literal zone.","maps_to_ac":"AC-3","verify":"HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'withdrawn-bound'"},{"id":"TC-4","type":"test_criterion","description":"Exactly 4 secret names are listed by wrangler secret list after the deploy.","maps_to_ac":"AC-4","verify":"HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-4'"},{"id":"TC-5","type":"test_criterion","description":"The ungated child process exits 1 with 5 failures naming the HOLO_DEPLOY_LIVE gate.","maps_to_ac":"AC-5","verify":"HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs -t 'AC-5'"}]}
-->

## Recovery instructions — 2026-10-10

Preserve the record-before-deploy order and the existing deployment receipt
schema. The assigned deployment contributor performs the deployment once as
an explicitly authorized action. Repeated mounted `check` and driver land
must verify the deployed revision and candidate source identity without
performing another deployment. Split the existing lane accordingly before
submitting a handoff; do not turn its opt-in refusal into passing proof.

Keep additional candidate-source evidence in a separate artifact. Bind it to
the exact deployed release, candidate commit/tree, build inputs, and existing
receipt hash. Missing or mismatched identity fails closed. Never search for a
convenient alternate release tree. Preserve original task/AC IDs and all
rollback, cache-bound, secret-surface, and closed-opt-in proof requirements.
Production checks require their separately supplied explicit opt-in and shared
exclusive canary ownership. Never put private keys in contributor clones.

The assigned contributor ports retained work into a fresh driver-dispatched clone.
Keep historical clones and handoffs unchanged. Run implementation → mounted
`check` → commit/strict handoff → driver-owned land. A clone commit does not
mean the task landed. Never merge a candidate into main manually. Fixture
verification leaves all 44 operator gate steps and mission acceptance to the
operator. Three implementation attempts remain; the recovery driver may make
at most two documented product-verb recoveries per task, never an unchanged
retry of deterministic setup failure.

The contributor must add `packages/web/e2e/sprint-14/edge14-verify-live.test.mjs` as the repeatable, verification-only lane. It covers the same five AC IDs using actual deployment observations and the separately saved before/after evidence. It never runs a deploy or overwrites the original rollback observation. Mounted check and land both select this lane, under the owned wrapper. The original deployment lane remains the explicitly authorized contributor action; its AC-1 then AC-2 sequence is unchanged. An absent or mismatched receipt or source identity must fail verification. Store source evidence beside `deploy.json`, never as extra keys in that three-key receipt. Bind the deployed build to exact candidate source content; a later evidence-only commit must not invalidate the identical source, and a source change must invalidate it.
