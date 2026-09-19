# EDGE11-001 — Deploy the sprint-11 Worker to the real docs.holocrnlib.com zone after proving the device leg landed and that Cloudflare Access admits the Worker's service token on the device asset path; prove the reading column's boundary live with credential-free cases; rollback recorded

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: F
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: a6edd79f7b19fb1a489f9e777b66883d2481bd3d
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

Today the operator's real app runs Worker version 4a5182cf (2026-09-16): sprints 08-10 landed on main and were never deployed, no CI runs wrangler deploy, and /library/<id> on the zone still renders the stub (cloudflare-workers-planner, verified live 2026-09-18). PHASE 1 (prove the device leg): read .tmp/PLAT11-003/deploy.json; then, inside one subshell that sources the checkout's .env, curl https://origin-docs.holocrnlib.com/api/documents/<zero uuid>/assets/<zero uuid> with the CF Access pair (expect the device's own 401 application/json: Access admitted the token and the device's key gate refused a keyless request) and without it (expect Access's 403 text/html). If the first is also 403, STOP. PHASE 2 (RED, then deploy): add case reading-column-boundary and run it against the zone before any deploy; it must fail (byId 404, the forged asset request 307); save under .tmp/EDGE11-001/red/. Record the previous Worker version id, then `pnpm --filter @holocron/web run deploy` (vinext build && wrangler deploy) against the account pinned in wrangler.jsonc; record the new version id. PHASE 3 (GREEN): operator-redirect, public-contract, hostile-freeze, signup-closed and reading-column-boundary all PASS. The new case, on the literal zone: GET /library/<uuid>/assets/<uuid> with no cookie → a 302 whose Location resolves to /sign-in?callbackURL=<that path>; with `Cookie: __Secure-better-auth.session_token=forged.not-a-session` → 401, 0-byte body, Cache-Control: private, no-store, no x-holocron-cache and no cloudflare-cdn-cache-control; with no cookie and `x-holocron-inner-render: 1` → the same 401; POST /api/trpc/documents.byId with no cookie → 401 with Cache-Control: private, no-store; GET /library/<uuid> with the forged cookie → 307 to /sign-in with a 0-byte body. It prints `reading-column-boundary: PASS` and an evidence-json line like its siblings. cloudflare-workers-planner's credentialed reading-column-live and asset-route-live cases are NOT added: they need the operator's credential and a real document id in the script's environment, which the fusion ruling forbids; the signed-in, real-document proof (figures load through /library/<id>/assets with private, no-store on the zone) is the person's first-contact step. Proof: gate steps 58-60 and first contact.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Prove PLAT11-003's device deploy landed and that Cloudflare Access admits the Worker's service token on the new /api/documents/:id/assets/:id path BEFORE running any Worker deploy (gate step 58's exact subshell curl pair)
- MUST: Record the previous Worker version id and capture a RED run of reading-column-boundary against the live zone BEFORE deploying; deploy only after both are written to .tmp/EDGE11-001/
- NEVER: Never write HOLO_OPERATOR_EMAIL, HOLO_OPERATOR_PASSWORD, a real document id, or any password-shaped literal into verify-auth-deployed.mjs, package.json, a flag, or an env default — the reading-column-boundary case is 100% credential-free (probe uuids and a forged cookie only)
- NEVER: Never rotate a secret, put AUTH_ALLOW_BOOTSTRAP, run a D1 migration, or add a wrangler.jsonc binding as part of this deploy
- STRICTLY: Every verifier case, old and new, runs against the LITERAL https://docs.holocrnlib.com zone with no override (verify-auth-deployed.mjs's own ZONE constant) — a local or wrangler-dev substitute proves nothing about production, per the file's own header comment
- STRICTLY: The lane file packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs runs ONLY under HOLO_DEPLOY_LIVE=1: without it, every test in the file throws a named 'set HOLO_DEPLOY_LIVE=1 to run this lane against production' error (never test.skip), so `pnpm test` and CI never touch production by accident and never report a false green

## SPECIFICATION

**Objective:** Make the real production Worker at https://docs.holocrnlib.com serve this sprint's build (documents.byId, the operator asset route, the reading-grid DocumentScreen, on top of the already-deployed sprint-07 auth cutover and PLAT11-003's device deploy), with the Access boundary proven live and a recorded rollback, so the sprint's FIRST CONTACT step can honestly show the promise on the operator's own account.

**Success state:** npx wrangler deployments list shows a new Source: Unknown (deployment) entry (version distinct from the pre-task 4a5182cf-class version); all five verify-auth-deployed.mjs cases (operator-redirect, public-contract, hostile-freeze, signup-closed, reading-column-boundary) print '<case>: PASS' against the literal zone; wrangler secret list is unchanged; .tmp/EDGE11-001/deploy.json records the rollback target.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **production_zone_before** (recorded_external): the real docs.holocrnlib.com Worker before this task, verified live 2026-09-18 by this lens: curl https://docs.holocrnlib.com/library -> HTTP/2 302 to /sign-in?callbackURL=%2Flibrary; curl https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328 -> HTTP/2 200 with cache-control public max-age=60 s-maxage=60, cloudflare-cdn-cache-control max-age=60, x-holocron-cache MISS; npx wrangler secret list -> exactly [BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB], no AUTH_ALLOW_BOOTSTRAP; npx wrangler deployments list -> the newest Source: Unknown (deployment) entry is version 4a5182cf-1512-455e-9654-2dcbb5288f74 created 2026-09-16T02:46:55.772Z, nothing since but Secret Change entries
  - GET /library -> 302 Location /sign-in?callbackURL=%2Flibrary
  - GET /d/<pinned token> -> 200, x-holocron-cache: MISS, cloudflare-cdn-cache-control: max-age=60
  - wrangler secret list -> 4 names, no AUTH_ALLOW_BOOTSTRAP
  - wrangler deployments list -> last code deploy 4a5182cf @ 2026-09-16T02:46:55.772Z
- **device_leg_deployed** (recorded_external): PLAT11-003's own written record that the device (origin-docs.holocrnlib.com) is already running this sprint's get_document fields and asset route before the Worker deploys
  - '.tmp/PLAT11-003/deploy.json' exists with keys releaseTree, sourceRevision, previousRevision, deployedAt
  - 'ssh holocron' at deploy.json.releaseTree running `bun packages/platform/src/cli/holo.ts deploy:verify --portable --json` prints "ok": true (SPRINT.md step 57)
- **probe_ids** (cli): non-existent, well-formed identifiers used by every credential-free assertion so no real document or account is ever named in a script
  - 00000000-0000-4000-8000-000000000000 (a well-formed uuid attached to no row, used for both documentId and fileObjectId in the boundary probes)

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Cloudflare Access admits the Worker's service token on the new device asset path before any Worker deploy

**GIVEN** the device_leg_deployed fixture (PLAT11-003 has deployed and verified the device) and the production_zone_before fixture (the Worker itself is unchanged)  
**WHEN** EDGE11-001 runs, inside one subshell that sources the checkout's .env, `curl -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" https://origin-docs.holocrnlib.com/api/documents/00000000-0000-4000-8000-000000000000/assets/00000000-0000-4000-8000-000000000000` followed, in the same subshell, by the identical request with no Access headers  
**THEN** the credentialed request answers 401 application/json (Access admitted the token; the device's own key gate then refused a keyless request) and the anonymous request answers 403 text/html; if the credentialed request is ALSO 403 the task halts, writes the observed pair to .tmp/EDGE11-001/blocked-access.json, and does NOT proceed to AC-3's deploy

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs` |
| Test function | `AC-1 Access admits the service token on the device asset path` |
| Tier | `e2e` |
| Verification service | the real Cloudflare Access application fronting origin-docs.holocrnlib.com over the live cloudflared tunnel |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t "AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real Cloudflare Access application fronting origin-docs.holocrnlib.com over the live cloudflared tunnel
- **negative control** — would fail if:
  - the task assumes Access admission from the PRD instead of curling it live
  - the credentialed and anonymous curls are run in separate shells, letting an env-unset false-403 pass as a real refusal (the GATE06-AMEND D1 trap)
  - the task proceeds to deploy after observing two 403s
  - the credentialed status is hardcoded to 401 instead of read from the live curl
- **evidence**: stdout (capture required: True)
- **case 1** — start `probe_ids` · actor: cli_user
  - step: source .env in a subshell
  - step: curl with CF-Access-Client-Id/Secret against /api/documents/<probe>/assets/<probe>
  - step: curl the identical path with no Access headers, in the same subshell
  - must_observe: 401 application/json (credentialed)
  - must_observe: 403 text/html (anonymous)
  - must_not_observe: 403 (credentialed)
  - must_not_observe: 200 (either)
  - must_not_observe: an empty curl status (connection never made)

</details>

### AC-2 — A RED run of reading-column-boundary is sealed against the live zone before any deploy

**GIVEN** the production_zone_before fixture (the Worker has not yet shipped this sprint's build) and AC-1 passed  
**WHEN** the new case `node packages/web/scripts/verify-auth-deployed.mjs --case reading-column-boundary` is run against https://docs.holocrnlib.com before the Worker deploy  
**THEN** the case exits non-zero (observed, not asserted a priori which literal status it fails on) and the full stdout/stderr is captured verbatim to .tmp/EDGE11-001/red/reading-column-boundary.log; the deploy in AC-3 may not start until this file exists

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs` |
| Test function | `AC-2 RED reading-column-boundary before deploy` |
| Tier | `e2e` |
| Verification service | the real docs.holocrnlib.com zone, pre-deploy (no local or wrangler-dev substitute) |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t "AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real docs.holocrnlib.com zone, pre-deploy (no local or wrangler-dev substitute)
- **negative control** — would fail if:
  - the RED log is copied from a fixture or a local run instead of the live pre-deploy zone
  - the case is written so it trivially exits 0 even before the route exists (a false-positive RED gate)
  - the non-zero exit code is hardcoded instead of produced by a real failing curl against the live zone
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `production_zone_before` · actor: cli_user
  - step: run verify-auth-deployed.mjs --case reading-column-boundary against the live zone before deploying
  - must_observe: an exit code other than `0`
  - must_observe: the literal line `reading-column-boundary: FAIL`
  - must_not_observe: reading-column-boundary: PASS
  - must_not_observe: an empty `.tmp/EDGE11-001/red/reading-column-boundary.log`

</details>

### AC-3 — The Worker is deployed to the sprint-11 merge SHA with the previous version recorded as the rollback target

**GIVEN** AC-1 passed and AC-2's RED capture exists  
**WHEN** EDGE11-001 records the current `npx wrangler deployments list` newest version id, then runs `pnpm --filter @holocron/web run deploy` (vinext build && wrangler deploy) against the account pinned in wrangler.jsonc  
**THEN** `npx wrangler deployments list` shows a NEW Source: Unknown (deployment) entry whose version id differs from the recorded previous one, and .tmp/EDGE11-001/deploy.json is written with exactly {previousWorkerVersionId, workerVersionId, deployedAt}, previousWorkerVersionId equal to the id observed before this step ran

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs` |
| Test function | `AC-3 Worker deploy records a distinct version and a rollback target` |
| Tier | `e2e` |
| Verification service | the real Cloudflare account d5110b1895ee190e145c0c8756f49879 via wrangler (live deployments API) |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t "AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real Cloudflare account d5110b1895ee190e145c0c8756f49879 via wrangler (live deployments API)
- **negative control** — would fail if:
  - the version id in deploy.json is invented rather than read from wrangler's own output
  - previousWorkerVersionId is recorded AFTER the deploy instead of before, making rollback impossible to prove
  - workerVersionId is hardcoded instead of read from a real `wrangler deployments list` call
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `production_zone_before` · actor: cli_user
  - step: record the pre-deploy newest version id
  - step: run pnpm --filter @holocron/web run deploy
  - step: re-read wrangler deployments list
  - must_observe: a new version id distinct from 4a5182cf-1512-455e-9654-2dcbb5288f74 (or whatever id was recorded immediately before this step)
  - must_observe: '.tmp/EDGE11-001/deploy.json' with previousWorkerVersionId, workerVersionId, deployedAt all populated
  - must_not_observe: workerVersionId equal to previousWorkerVersionId
  - must_not_observe: no deploy.json

</details>

### AC-4 — All five deployed-zone verifier cases pass live after the deploy, including the new credential-free reading-column-boundary case

**GIVEN** AC-3's deploy completed  
**WHEN** each of `node packages/web/scripts/verify-auth-deployed.mjs --case {operator-redirect,public-contract,hostile-freeze,signup-closed,reading-column-boundary}` is run against https://docs.holocrnlib.com  
**THEN** each prints '<case>: PASS' and exits 0; reading-column-boundary specifically observes: GET /library/<probe-uuid>/assets/<probe-uuid> with no cookie -> 302 to /sign-in; the same URL with a forged `__Secure-better-auth.session_token` cookie -> 401, 0-byte body, Cache-Control exactly containing private and no-store; the same URL with no cookie but `x-holocron-inner-render: 1` -> the same 401 shape; POST /api/trpc/documents.byId with no cookie -> 401, Cache-Control private, no-store; GET /library/<probe-uuid> with the forged cookie -> 307 to /sign-in with a 0-byte body

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs` |
| Test function | `AC-4 GREEN all five verifier cases pass live` |
| Tier | `e2e` |
| Verification service | the real docs.holocrnlib.com zone, post-deploy (no local or wrangler-dev substitute) |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t "AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real docs.holocrnlib.com zone, post-deploy (no local or wrangler-dev substitute)
- **negative control** — would fail if:
  - reading-column-boundary is stubbed to always print PASS instead of parsing real curl responses
  - the case is run against wrangler dev or a cached response instead of the literal zone
  - any of the four other existing cases regresses because of this deploy
- **evidence**: stdout (capture required: True)
- **case 1** — start `production_zone_before` · actor: cli_user
  - step: run all five verify-auth-deployed.mjs cases against https://docs.holocrnlib.com post-deploy
  - must_observe: operator-redirect: PASS
  - must_observe: public-contract: PASS
  - must_observe: hostile-freeze: PASS
  - must_observe: signup-closed: PASS
  - must_observe: reading-column-boundary: PASS
  - must_observe: 302 Location resolving to /sign-in on the unauthenticated asset probe
  - must_observe: 401 private, no-store on the forged-cookie asset probe
  - must_observe: 307 Location resolving to /sign-in on the forged-cookie page probe
  - must_not_observe: reading-column-boundary: FAIL
  - must_not_observe: 200 on any probe using a forged or absent session
  - must_not_observe: a 5xx on any of the five cases
  - must_not_observe: no PASS line printed for a case (the verifier never reached the zone)
- **case 2** — start `probe_ids` · actor: cli_user
  - step: POST /api/trpc/documents.byId with no cookie against the live zone
  - must_observe: 401
  - must_observe: Cache-Control: private, no-store
  - must_not_observe: 200
  - must_not_observe: a cached response with no Cache-Control header

</details>

### AC-5 — No credential is ever written by this task, and the deployed Worker's secret set is unchanged

**GIVEN** AC-3's deploy completed  
**WHEN** `npx wrangler secret list` is read again and packages/web/scripts/verify-auth-deployed.mjs plus packages/web/package.json are grepped for credential-shaped literals  
**THEN** the secret list names exactly the same four secrets as production_zone_before (BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB), AUTH_ALLOW_BOOTSTRAP is absent, and a grep for HOLO_OPERATOR_EMAIL=, HOLO_OPERATOR_PASSWORD=, or any @holocron.local / holocron-e2e-operator-shaped literal in the two changed files returns zero matches

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs` |
| Test function | `AC-5 no credential written, secret set unchanged` |
| Tier | `e2e` |
| Verification service | the real Cloudflare account's secret store via wrangler (live secrets API) |
| Surface policy | `None` |
| Verify | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t "AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real Cloudflare account's secret store via wrangler (live secrets API)
- **negative control** — would fail if:
  - a credential is hardcoded into the new verifier case to make it easier to test
  - AUTH_ALLOW_BOOTSTRAP is put and left standing
  - the secret count changes without an explicit, reviewed reason
- **evidence**: stdout (capture required: True)
- **case 1** — start `production_zone_before` · actor: cli_user
  - step: npx wrangler secret list
  - step: grep -E 'HOLO_OPERATOR_(EMAIL|PASSWORD)=|@holocron.local|holocron-e2e-operator' packages/web/scripts/verify-auth-deployed.mjs packages/web/package.json
  - must_observe: exactly 4 secret names, unchanged
  - must_observe: 0 grep matches
  - must_not_observe: AUTH_ALLOW_BOOTSTRAP
  - must_not_observe: more than `0` credential-literal matches

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | The credentialed and anonymous curl pair against the new device asset path, run in one subshell, shows Access admitting the service token (401) versus refusing an anonymous caller (403); a double-403 halts before deploy. | AC-1 | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t "AC-1"` |
| TC-2 | reading-column-boundary fails when run against the live zone before the Worker deploy, and the failure is captured to .tmp/EDGE11-001/red/reading-column-boundary.log. | AC-2 | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t "AC-2"` |
| TC-3 | wrangler deployments list shows a new version id after `pnpm --filter @holocron/web run deploy`, distinct from the id recorded immediately before, and deploy.json carries both. | AC-3 | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t "AC-3"` |
| TC-4 | All five verify-auth-deployed.mjs cases print PASS and exit 0 against the live zone after the deploy. | AC-4 | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t "AC-4"` |
| TC-5 | wrangler secret list is byte-identical before and after, and neither changed file contains a credential-shaped literal. | AC-5 | `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t "AC-5"` |

## READING LIST (canonical pattern first)

- `packages/web/scripts/verify-auth-deployed.mjs` :1-100, 820-855 — the existing case pattern (curlRaw/fetchManual, jsonEvidence, Fatal fail-closed errors, literal ZONE constant) the new reading-column-boundary case must match exactly
- `packages/web/wrangler.jsonc` :1-77 — the pinned account id, custom domain, and the four secret names this task must leave unchanged
- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md` :89-93 — gate steps 57-61 verbatim: the exact commands, literals and first-contact text this task's ACs must reproduce
- `.tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/expansion/mastra-planner.json` :PLAT11-003 object — the deploy.json schema this task reads, and the live 2026-09-18 production fixture (0 document_assets rows, no public image-bearing document) that rules out naming a real document in any script
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/SPRINT.md` :149 — the GATE06-AMEND D1 subshell discipline for Access-credentialed curls (both requests inside one subshell, never split across two)
- `.tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/landed-handoffs.md` :797-839 — SHELL07-013's own deploy+verify recipe and its earned-back lesson (a defect surfaced only by a REAL post-deploy check, never by deploy:verify alone)
- `packages/web/e2e/sprint-10/` :whole directory — the sprint lane precedent for a production/live-boundary bun test file living under packages/web/e2e/sprint-NN/, never under .tmp/

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/scripts/verify-auth-deployed.mjs (MODIFY — add case reading-column-boundary to CASES and CASE_RUNNERS)`
- `packages/web/package.json (MODIFY — the matching verify:auth-deployed:reading-column-boundary script only)`
- `.tmp/EDGE11-001/** (NEW — RED before deploy, GREEN after, deploy.json)`
- `packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs (NEW)`

**WRITE-PROHIBITED:**

- packages/web/app/**
- packages/web/components/**
- packages/web/server/**
- packages/web/lib/**
- packages/web/proxy.ts
- packages/web/wrangler.jsonc
- packages/web/migrations/**
- packages/platform/**

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-EDGE-01, CAP-AUTH-01, CAP-AUTH-03
- provides:
  - holocron-web at the sprint-11 merge SHA on https://docs.holocrnlib.com (sprints 08-10 ship with it)
  - verify-auth-deployed.mjs --case reading-column-boundary
  - '.tmp/EDGE11-001/deploy.json' {previousWorkerVersionId, workerVersionId, deployedAt}
- consumes:
  - PLAT11-003 (device deployed first)
  - LIB11-007 (Access pair on the MCP hop)
  - LIB11-001
  - LIB11-002
  - LIB11-003
  - LIB11-006
  - DESIGN11-001
  - DESIGN11-003

**Boundary contracts:**

- DEPLOY ORDER IS PROVEN, NOT ASSUMED: the Worker deploy runs only after PLAT11-003's deploy.json exists and deploy:verify printed ok:true
- Access admission is proven live on the new device path with the service token read inside a subshell from the checkout's .env (GATE06-AMEND D1 discipline); if the credentialed request is refused like the anonymous one, the task STOPS and names the Access application and path; it never edits Access policy blindly
- no secret rotation, no D1 migration, no new binding: wrangler secret list names exactly BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET and HOLO_KEY_WEB before and after, AUTH_ALLOW_BOOTSTRAP never appears, and the operator's live session survives the deploy
- the operator's credential is never in a script, file, flag or env default: every verifier case uses probe uuids and forged cookies; the signed-in proof is the person's own first-contact step
- rollback recorded before deploying: the previous Worker version id (wrangler rollback)
- ADDED: the reading-column-boundary case never assumes a real production document exists — production was observed live 2026-09-18 (mastra-planner, PLAT11-003) to hold 0 document_assets rows and no public image-bearing document, so every assertion uses probe uuids (00000000-0000-4000-8000-000000000000) and a forged session cookie, never a real document id or a real credential
- ADDED (correction round): the task's own test file lives in the sprint-11 web lane, never under .tmp/, and is gated behind HOLO_DEPLOY_LIVE=1 — unset, it fails closed with a named message ('set HOLO_DEPLOY_LIVE=1 to run this lane against production'); test.skip is banned, so the default suite can never silently no-op against production and can never silently touch it either

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md
- .tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/promotion.consolidated.json
- .spec/prds/web-client/tasks/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/TASK-SHELL07-013.md
- packages/web/scripts/verify-auth-deployed.mjs

**Interaction notes:**

- Runs last, wave F, after every other sprint-11 task lands on main and PLAT11-003 has deployed and verified the device. Gate step 57 re-runs deploy:verify from deploy.json's releaseTree on the host; step 58 is this task's AC-1 verbatim; step 59 reads this task's deploy.json against wrangler deployments list; step 60 is this task's AC-4 verbatim; step 61 (first contact) is unbound and exercises this task among others. mastra-planner's PLAT11-003 expansion flags that production currently holds 0 document_assets rows and no public image-bearing document, so SPRINT step 61's 'a document you know contains images and have already shared' may not exist yet in the operator's real account — that is a SPRINT.md wording concern for the orchestrator, not something this task's credential-free verifier depends on.

**Pattern:** Prove the dependency (device + Access) live, capture RED on the real target, deploy, then prove GREEN live — the SHELL07-013 / GATE06-AMEND pattern, extended with one new case.

**Pattern source:** `packages/web/scripts/verify-auth-deployed.mjs (SHELL07-013); .spec/prds/web-client/tasks/sprint-06-.../SPRINT.md:149 (GATE06-AMEND D1)`

**Anti-pattern:** Deploying before proving Access admission or before capturing RED; trusting deploy:verify output alone instead of live post-deploy probes (the SHELL07-013 lesson: deploy:verify said ok:true while cookies were missing Secure); putting any credential, real document id, or real email/password into the new verifier case; skipping the rollback-target recording; letting the lane run against production without HOLO_DEPLOY_LIVE=1, or making it test.skip instead of fail closed when that env is unset.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **default suite never touches production**: `bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs` — exits non-zero on every test with a message naming 'HOLO_DEPLOY_LIVE=1' as required; never a skip, never a request to production
- **EDGE11-001 lane (own file, gated)**: `HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs` — exit 0; 5 tests pass against the live zone/device/account, in AC-1..AC-5 order
- **Access admission (gate step 58)**: `(set -a; . ./.env; set +a; curl -s -o /dev/null -w '%{http_code} %{content_type}\n' -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" https://origin-docs.holocrnlib.com/api/documents/00000000-0000-4000-8000-000000000000/assets/00000000-0000-4000-8000-000000000000; curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://origin-docs.holocrnlib.com/api/documents/00000000-0000-4000-8000-000000000000/assets/00000000-0000-4000-8000-000000000000)` — 401 application/json then 403 text/html
- **rollback + version delta (gate step 59)**: `grep -oE '"(previousWorkerVersionId|workerVersionId)": *"[^"]*"' .tmp/EDGE11-001/deploy.json; npx wrangler deployments list --cwd packages/web 2>&1 | tail -8` — two differing ids; the newest wrangler entry matches workerVersionId
- **zone GREEN, all cases (gate step 60)**: `for c in operator-redirect public-contract hostile-freeze signup-closed reading-column-boundary; do node packages/web/scripts/verify-auth-deployed.mjs --case $c; done` — each prints '<case>: PASS' and exits 0
- **scope**: `git diff --name-only main...HEAD -- packages/web/scripts/verify-auth-deployed.mjs packages/web/package.json packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs` — only those three tracked files change outside .tmp/EDGE11-001/**
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: cloudflare-workers-planner · implementer: cloudflare-workers-implementer · reviewer: cloudflare-workers-reviewer
- rationale: A wrangler deploy to the production Worker, Access-admission proof and the deployed-zone verifier are Worker/account-level work (SHELL07-013, GATE06-AMEND precedent); cloudflare-workers-planner owns the shape (fusion tally row 11).

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: PLAT11-003, LIB11-007, LIB11-001, LIB11-002, LIB11-003, LIB11-006, DESIGN11-001, DESIGN11-003, LIB11-004, LIB11-005 · blocks: —

## CODING STANDARDS

- AGENTS.md § Deploy Policy
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: operator-reads-own-document-on-zone

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "EDGE11-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "production_zone_before": {
   "description": "the real docs.holocrnlib.com Worker before this task, verified live 2026-09-18 by this lens: curl https://docs.holocrnlib.com/library -> HTTP/2 302 to /sign-in?callbackURL=%2Flibrary; curl https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328 -> HTTP/2 200 with cache-control public max-age=60 s-maxage=60, cloudflare-cdn-cache-control max-age=60, x-holocron-cache MISS; npx wrangler secret list -> exactly [BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB], no AUTH_ALLOW_BOOTSTRAP; npx wrangler deployments list -> the newest Source: Unknown (deployment) entry is version 4a5182cf-1512-455e-9654-2dcbb5288f74 created 2026-09-16T02:46:55.772Z, nothing since but Secret Change entries",
   "seed_method": "recorded_external",
   "records": [
    "GET /library -> 302 Location /sign-in?callbackURL=%2Flibrary",
    "GET /d/<pinned token> -> 200, x-holocron-cache: MISS, cloudflare-cdn-cache-control: max-age=60",
    "wrangler secret list -> 4 names, no AUTH_ALLOW_BOOTSTRAP",
    "wrangler deployments list -> last code deploy 4a5182cf @ 2026-09-16T02:46:55.772Z"
   ]
  },
  "device_leg_deployed": {
   "description": "PLAT11-003's own written record that the device (origin-docs.holocrnlib.com) is already running this sprint's get_document fields and asset route before the Worker deploys",
   "seed_method": "recorded_external",
   "records": [
    "'.tmp/PLAT11-003/deploy.json' exists with keys releaseTree, sourceRevision, previousRevision, deployedAt",
    "'ssh holocron' at deploy.json.releaseTree running `bun packages/platform/src/cli/holo.ts deploy:verify --portable --json` prints \"ok\": true (SPRINT.md step 57)"
   ]
  },
  "probe_ids": {
   "description": "non-existent, well-formed identifiers used by every credential-free assertion so no real document or account is ever named in a script",
   "seed_method": "cli",
   "records": [
    "00000000-0000-4000-8000-000000000000 (a well-formed uuid attached to no row, used for both documentId and fileObjectId in the boundary probes)"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "num": 1,
   "name": "Cloudflare Access admits the Worker's service token on the new device asset path before any Worker deploy",
   "type": "acceptance_criterion",
   "description": "GIVEN the device_leg_deployed fixture (PLAT11-003 has deployed and verified the device) and the production_zone_before fixture (the Worker itself is unchanged) WHEN EDGE11-001 runs, inside one subshell that sources the checkout's .env, the credentialed curl against /api/documents/<probe>/assets/<probe> on origin-docs.holocrnlib.com followed by the identical anonymous request THEN the credentialed request answers 401 application/json, the anonymous request answers 403 text/html, and a double-403 halts the task before AC-3's deploy",
   "primary": false,
   "given": "the device_leg_deployed fixture (PLAT11-003 has deployed and verified the device) and the production_zone_before fixture (the Worker itself is unchanged)",
   "when": "EDGE11-001 runs, inside one subshell that sources the checkout's .env, `curl -H \"CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID\" -H \"CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET\" https://origin-docs.holocrnlib.com/api/documents/00000000-0000-4000-8000-000000000000/assets/00000000-0000-4000-8000-000000000000` followed, in the same subshell, by the identical request with no Access headers",
   "then": "the credentialed request answers 401 application/json (Access admitted the token; the device's own key gate then refused a keyless request) and the anonymous request answers 403 text/html; if the credentialed request is ALSO 403 the task halts, writes the observed pair to .tmp/EDGE11-001/blocked-access.json, and does NOT proceed to AC-3's deploy",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs",
   "test_function": "AC-1 Access admits the service token on the device asset path",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t \"AC-1\"",
   "test_tier": "e2e",
   "verification_service": "the real Cloudflare Access application fronting origin-docs.holocrnlib.com over the live cloudflared tunnel",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real Cloudflare Access application fronting origin-docs.holocrnlib.com over the live cloudflared tunnel",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the task assumes Access admission from the PRD instead of curling it live",
      "the credentialed and anonymous curls are run in separate shells, letting an env-unset false-403 pass as a real refusal (the GATE06-AMEND D1 trap)",
      "the task proceeds to deploy after observing two 403s",
      "the credentialed status is hardcoded to 401 instead of read from the live curl"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "probe_ids",
      "action": {
       "actor": "cli_user",
       "steps": [
        "source .env in a subshell",
        "curl with CF-Access-Client-Id/Secret against /api/documents/<probe>/assets/<probe>",
        "curl the identical path with no Access headers, in the same subshell"
       ]
      },
      "end_state": {
       "must_observe": [
        "401 application/json (credentialed)",
        "403 text/html (anonymous)"
       ],
       "must_not_observe": [
        "403 (credentialed)",
        "200 (either)",
        "an empty curl status (connection never made)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "num": 2,
   "name": "A RED run of reading-column-boundary is sealed against the live zone before any deploy",
   "type": "acceptance_criterion",
   "description": "GIVEN the production_zone_before fixture and AC-1 passed WHEN the new case is run against https://docs.holocrnlib.com before deploy THEN it exits non-zero and the full output is captured verbatim to .tmp/EDGE11-001/red/reading-column-boundary.log before AC-3's deploy may start",
   "primary": false,
   "given": "the production_zone_before fixture (the Worker has not yet shipped this sprint's build) and AC-1 passed",
   "when": "the new case `node packages/web/scripts/verify-auth-deployed.mjs --case reading-column-boundary` is run against https://docs.holocrnlib.com before the Worker deploy",
   "then": "the case exits non-zero (observed, not asserted a priori which literal status it fails on) and the full stdout/stderr is captured verbatim to .tmp/EDGE11-001/red/reading-column-boundary.log; the deploy in AC-3 may not start until this file exists",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs",
   "test_function": "AC-2 RED reading-column-boundary before deploy",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t \"AC-2\"",
   "test_tier": "e2e",
   "verification_service": "the real docs.holocrnlib.com zone, pre-deploy (no local or wrangler-dev substitute)",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real docs.holocrnlib.com zone, pre-deploy (no local or wrangler-dev substitute)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the RED log is copied from a fixture or a local run instead of the live pre-deploy zone",
      "the case is written so it trivially exits 0 even before the route exists (a false-positive RED gate)",
      "the non-zero exit code is hardcoded instead of produced by a real failing curl against the live zone"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_zone_before",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run verify-auth-deployed.mjs --case reading-column-boundary against the live zone before deploying"
       ]
      },
      "end_state": {
       "must_observe": [
        "an exit code other than `0`",
        "the literal line `reading-column-boundary: FAIL`"
       ],
       "must_not_observe": [
        "reading-column-boundary: PASS",
        "an empty `.tmp/EDGE11-001/red/reading-column-boundary.log`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-3",
   "num": 3,
   "name": "The Worker is deployed to the sprint-11 merge SHA with the previous version recorded as the rollback target",
   "type": "acceptance_criterion",
   "description": "GIVEN AC-1 passed and AC-2's RED capture exists WHEN the previous Worker version id is recorded and the Worker is then deployed THEN a new distinct version id appears live and .tmp/EDGE11-001/deploy.json records both ids and the deploy time",
   "primary": false,
   "given": "AC-1 passed and AC-2's RED capture exists",
   "when": "EDGE11-001 records the current `npx wrangler deployments list` newest version id, then runs `pnpm --filter @holocron/web run deploy` (vinext build && wrangler deploy) against the account pinned in wrangler.jsonc",
   "then": "`npx wrangler deployments list` shows a NEW Source: Unknown (deployment) entry whose version id differs from the recorded previous one, and .tmp/EDGE11-001/deploy.json is written with exactly {previousWorkerVersionId, workerVersionId, deployedAt}, previousWorkerVersionId equal to the id observed before this step ran",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs",
   "test_function": "AC-3 Worker deploy records a distinct version and a rollback target",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t \"AC-3\"",
   "test_tier": "e2e",
   "verification_service": "the real Cloudflare account d5110b1895ee190e145c0c8756f49879 via wrangler (live deployments API)",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real Cloudflare account d5110b1895ee190e145c0c8756f49879 via wrangler (live deployments API)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the version id in deploy.json is invented rather than read from wrangler's own output",
      "previousWorkerVersionId is recorded AFTER the deploy instead of before, making rollback impossible to prove",
      "workerVersionId is hardcoded instead of read from a real `wrangler deployments list` call"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_zone_before",
      "action": {
       "actor": "cli_user",
       "steps": [
        "record the pre-deploy newest version id",
        "run pnpm --filter @holocron/web run deploy",
        "re-read wrangler deployments list"
       ]
      },
      "end_state": {
       "must_observe": [
        "a new version id distinct from 4a5182cf-1512-455e-9654-2dcbb5288f74 (or whatever id was recorded immediately before this step)",
        "'.tmp/EDGE11-001/deploy.json' with previousWorkerVersionId, workerVersionId, deployedAt all populated"
       ],
       "must_not_observe": [
        "workerVersionId equal to previousWorkerVersionId",
        "no deploy.json"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-4",
   "num": 4,
   "name": "All five deployed-zone verifier cases pass live after the deploy, including the new credential-free reading-column-boundary case",
   "type": "acceptance_criterion",
   "description": "GIVEN AC-3's deploy completed WHEN all five verify-auth-deployed.mjs cases are run against the live zone THEN each prints PASS and exits 0, with reading-column-boundary's five literal boundary observations holding",
   "primary": false,
   "given": "AC-3's deploy completed",
   "when": "each of `node packages/web/scripts/verify-auth-deployed.mjs --case {operator-redirect,public-contract,hostile-freeze,signup-closed,reading-column-boundary}` is run against https://docs.holocrnlib.com",
   "then": "each prints '<case>: PASS' and exits 0; reading-column-boundary specifically observes: GET /library/<probe-uuid>/assets/<probe-uuid> with no cookie -> 302 to /sign-in; the same URL with a forged `__Secure-better-auth.session_token` cookie -> 401, 0-byte body, Cache-Control exactly containing private and no-store; the same URL with no cookie but `x-holocron-inner-render: 1` -> the same 401 shape; POST /api/trpc/documents.byId with no cookie -> 401, Cache-Control private, no-store; GET /library/<probe-uuid> with the forged cookie -> 307 to /sign-in with a 0-byte body",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs",
   "test_function": "AC-4 GREEN all five verifier cases pass live",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t \"AC-4\"",
   "test_tier": "e2e",
   "verification_service": "the real docs.holocrnlib.com zone, post-deploy (no local or wrangler-dev substitute)",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real docs.holocrnlib.com zone, post-deploy (no local or wrangler-dev substitute)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "reading-column-boundary is stubbed to always print PASS instead of parsing real curl responses",
      "the case is run against wrangler dev or a cached response instead of the literal zone",
      "any of the four other existing cases regresses because of this deploy"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_zone_before",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run all five verify-auth-deployed.mjs cases against https://docs.holocrnlib.com post-deploy"
       ]
      },
      "end_state": {
       "must_observe": [
        "operator-redirect: PASS",
        "public-contract: PASS",
        "hostile-freeze: PASS",
        "signup-closed: PASS",
        "reading-column-boundary: PASS",
        "302 Location resolving to /sign-in on the unauthenticated asset probe",
        "401 private, no-store on the forged-cookie asset probe",
        "307 Location resolving to /sign-in on the forged-cookie page probe"
       ],
       "must_not_observe": [
        "reading-column-boundary: FAIL",
        "200 on any probe using a forged or absent session",
        "a 5xx on any of the five cases",
        "no PASS line printed for a case (the verifier never reached the zone)"
       ]
      }
     },
     {
      "start_ref": "probe_ids",
      "action": {
       "actor": "cli_user",
       "steps": [
        "POST /api/trpc/documents.byId with no cookie against the live zone"
       ]
      },
      "end_state": {
       "must_observe": [
        "401",
        "Cache-Control: private, no-store"
       ],
       "must_not_observe": [
        "200",
        "a cached response with no Cache-Control header"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-5",
   "num": 5,
   "name": "No credential is ever written by this task, and the deployed Worker's secret set is unchanged",
   "type": "acceptance_criterion",
   "description": "GIVEN AC-3's deploy completed WHEN the secret list and the two changed files are inspected THEN the secret set is unchanged, AUTH_ALLOW_BOOTSTRAP is absent, and zero credential-literal matches are found",
   "primary": false,
   "given": "AC-3's deploy completed",
   "when": "`npx wrangler secret list` is read again and packages/web/scripts/verify-auth-deployed.mjs plus packages/web/package.json are grepped for credential-shaped literals",
   "then": "the secret list names exactly the same four secrets as production_zone_before (BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, HOLO_KEY_WEB), AUTH_ALLOW_BOOTSTRAP is absent, and a grep for HOLO_OPERATOR_EMAIL=, HOLO_OPERATOR_PASSWORD=, or any @holocron.local / holocron-e2e-operator-shaped literal in the two changed files returns zero matches",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs",
   "test_function": "AC-5 no credential written, secret set unchanged",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t \"AC-5\"",
   "test_tier": "e2e",
   "verification_service": "the real Cloudflare account's secret store via wrangler (live secrets API)",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real Cloudflare account's secret store via wrangler (live secrets API)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a credential is hardcoded into the new verifier case to make it easier to test",
      "AUTH_ALLOW_BOOTSTRAP is put and left standing",
      "the secret count changes without an explicit, reviewed reason"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_zone_before",
      "action": {
       "actor": "cli_user",
       "steps": [
        "npx wrangler secret list",
        "grep -E 'HOLO_OPERATOR_(EMAIL|PASSWORD)=|@holocron.local|holocron-e2e-operator' packages/web/scripts/verify-auth-deployed.mjs packages/web/package.json"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly 4 secret names, unchanged",
        "0 grep matches"
       ],
       "must_not_observe": [
        "AUTH_ALLOW_BOOTSTRAP",
        "more than `0` credential-literal matches"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The credentialed and anonymous curl pair against the new device asset path, run in one subshell, shows Access admitting the service token (401) versus refusing an anonymous caller (403); a double-403 halts before deploy.",
   "maps_to_ac": "AC-1",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t \"AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "reading-column-boundary fails when run against the live zone before the Worker deploy, and the failure is captured to .tmp/EDGE11-001/red/reading-column-boundary.log.",
   "maps_to_ac": "AC-2",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t \"AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "wrangler deployments list shows a new version id after the deploy, distinct from the id recorded immediately before, and deploy.json carries both.",
   "maps_to_ac": "AC-3",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t \"AC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "All five verify-auth-deployed.mjs cases print PASS and exit 0 against the live zone after the deploy.",
   "maps_to_ac": "AC-4",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t \"AC-4\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "wrangler secret list is byte-identical before and after, and neither changed file contains a credential-shaped literal.",
   "maps_to_ac": "AC-5",
   "verify": "HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs -t \"AC-5\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "EDGE11-001",
  "commit_sha": "a6edd79f7b19fb1a489f9e777b66883d2481bd3d",
  "done": "The sprint-11 Worker is LIVE on https://docs.holocrnlib.com as version 8e68fd31-532a-46df-bf64-3f90a5d17bd4 (deployed 2026-09-19T07:38:46.325Z, shipped via pnpm --filter @holocron/web run deploy, bindings unchanged) with rollback target 4a5182cf-1512-455e-9654-2dcbb5288f74 recorded in .tmp/EDGE11-001/deploy.json; the cycle-1 checkpoint carries the credential-free reading-column-boundary verifier case (packages/web/scripts/verify-auth-deployed.mjs:97), the fail-closed production lane (packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs), and the pre-deploy RED seal; cycle 2 re-proved AC-1 live after the host's ingress fix and captured all-five GREEN.",
  "deviations": [
    "main()'s catch now prints a literal '<case>: FAIL' verdict line (packages/web/scripts/verify-auth-deployed.mjs:1052) — beyond the WRITE-ALLOWED note but AC-2's must_observe demands that exact line and no existing failure path printed it.",
    "AC-2's lane test bonds to the sealed RED log instead of re-running the case live, because a pre-deploy RED can never be reproduced after the deploy it precedes.",
    "AC-1 halted in cycle 1 on a credentialed 404 rather than the named double-403 trigger — SPRINT.md step 58's operative sentence was applied as the governing halt condition.",
    "Cycle 2 fixed two bugs in the cycle-1 lane code: AC-3 takes the LAST 'Unknown (deployment)' match (wrangler prints ascending) and the deployments regex gained the g flag matchAll requires."
  ],
  "concerns": [
    "The Worker's device health probe (packages/web/server/device/status.ts:4, GET ${ORIGIN_BASE_URL}/health) answered the tunnel's bare 404 in production until the orchestrator's post-merge ^/health$ ingress rule — watch that the rule persists across host config changes.",
    "Rollback coupling is bidirectional: reverting the host's cloudflared config alone (backup config.yml.bak-s11-20260919-013224) breaks the live Worker's asset, MCP and health paths, so host ingress and Worker version must move together.",
    "The checkout .env's Access pair is admitted only by the origin-docs Access application — mcp.holocrnlib.com 302s the same token — so any future plan to point the Worker's device hop at mcp.holocrnlib.com would silently bounce."
  ],
  "findings": [
    "The host's cloudflared tunnel config was unowned infrastructure: until widened, the new device paths answered cloudflared's own bodyless 404 and the 401-proof was impossible regardless of Access policy.",
    "wrangler deployments list prints ASCENDING (oldest first), so the newest code deploy is the LAST 'Source: Unknown (deployment)' block (edge11-deploy-live.test.mjs:202).",
    "The device's key gate contract is now proven live through the real Access front: a keyless request on a routed protected path answers 401 application/json (matches packages/platform/src/http/middleware/scoped-key.ts:152-163), and the non-asset /api path still answers the tunnel 404 — least privilege held.",
    "Post-merge read-only probe: credentialed /health and keyless /api/documents/<probe> confirm the ingress widening opened exactly the named paths and nothing else (log at .tmp/EDGE11-001/cycle-2/green/post-merge-health-probe.log)."
  ],
  "scope_impact": [
    {
      "target": "EDGE11-001",
      "found": "AC-1's GIVEN treated Cloudflare Access as the only gate between the Worker and the device, and its halt clause named only the double-403 case; the actual cycle-1 failure was the host tunnel's own 404 for unrouted paths.",
      "change": "Add the host's cloudflared ingress as an explicit dependency of the AC-1 proof ('the tunnel must route the probed path to the device') and rewrite the halt trigger to 'any credentialed answer that is not 401 application/json halts and writes blocked-access.json'."
    },
    {
      "target": "ROADMAP",
      "found": "The host's cloudflared ingress is now load-bearing production infrastructure with per-path rules (asset path, /mcp, /health) that no task in the plan owns, plus a host-side backup file (config.yml.bak-s11-20260919-013224) recorded only in session evidence.",
      "change": "Give the tunnel ingress an owner: a standing convention (every new Worker-reachable device path gets an ingress rule in the same task that opens the path), the rule list, and the backup path recorded in the platform/infra docs."
    },
    {
      "target": "GATE:sprint-11-human-gate",
      "found": "Gate step 61 (first contact) would have hit the unresolved /health gap: the deployed Worker's status probe could not see the device through the tunnel, so the reading column could show the asleep/unreachable state for real documents.",
      "change": "RESOLVED before the gate: the orchestrator added the ^/health$ ingress rule (same backup/config path) and verified credentialed /health answers 200 application/json with the device's own payload. If step 61 ever shows every document asleep again, the fix is host ingress, not a packages/web change."
    }
  ],
  "feedback": [
    "AC-1's halt trigger was too narrow: write the halt as 'any credentialed answer that is not 401 application/json' and treat the tunnel, not just Access, as part of the verified surface.",
    "AC-2's must_observe required the literal line 'reading-column-boundary: FAIL' but the script had no such failure output; declare the verdict-line change inside WRITE-ALLOWED or drop the literal-line requirement.",
    "State in the task file that a sealed-RED lane test bonds to the frozen artifact (one sentence).",
    "The fixture pinning the pre-task version id earned its keep twice — keep recording prior version ids in fixtures for deploy tasks."
  ]
}
```
