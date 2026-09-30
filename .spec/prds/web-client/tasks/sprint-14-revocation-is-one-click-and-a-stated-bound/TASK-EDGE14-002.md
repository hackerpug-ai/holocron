# EDGE14-002 — Measure the 60-second revocation bound on the real zone (T-SHARE-012): share the canary, warm it, unshare it, poll three vantages for 120 seconds, prove a re-share mints a new link, and always leave the canary private

> Sprint: [`sprint-14-revocation-is-one-click-and-a-stated-bound`](./SPRINT.md) · Sequence: 14 · Wave: E
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 5 · TYPE: INFRA · PRIORITY: P1
> Status: Backlog

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** The gate promises that a revoked link is dead within sixty seconds. Sprint 05 proved the 60-second withdrawn page and cache headers on the local Worker only. Nothing has ever measured a real revocation of a warm link on docs.holocrnlib.com.

**Why it matters.** CAP-EDGE-01's own real-service proof reads: publish a canary, unshare, wait, GET again and assert 404. The bound is stated to the operator as fact, so it must be measured against the real Cloudflare cache, which cannot run in the blocking suite (it needs production, the tailnet and up to two minutes of wall clock).

**Current.** Observed 2026-09-30 at HEAD d12eeddb9: this Mac, `ssh holocron` and `ssh inference1` each GET a never-shared link on the zone and receive 404 with `cache-control: public, max-age=60, s-maxage=60`, `cloudflare-cdn-cache-control: max-age=60` and a cf-ray ending in MCI (all three in one colo); holocron and inference1 saw `cf-cache-status: HIT` with age 1 and 2. `ls packages/web/e2e/sprint-14 .tmp/EDGE14-002` fails with 'No such file or directory'. No canary and no lane exist.

**Desired.** One opt-in lane that shares the PLAT14-002 canary, warms it, unshares it, polls three vantages for 120 seconds, proves a re-share mints a new link while the old one stays withdrawn, and always leaves the canary private.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST gate the test on HOLO_REVOCATION_LIVE=1 as its FIRST statement, throwing `set HOLO_REVOCATION_LIVE=1 to run this lane against production` before any network, ssh or canary call.
- MUST: MUST fail closed, naming `create`, when `.tmp/PLAT14-002/canary.json` is absent or `status` does not show the canary title; a dead vantage fails the lane by name and is never dropped.
- MUST: MUST measure firstWithdrawnS per vantage from the moment `unshare` returned on this Mac's clock, poll once a second for 120 seconds, and assert `<= 60` with no tolerance added.
- MUST: MUST run a finally block that calls `unshare` again and asserts `status` shows isPublic false, whatever happened before it.
- NEVER: NEVER share or unshare any document except the canary, and never call the device /mcp or read HOLO_KEY_WEB directly.
- NEVER: NEVER assert a cache HIT or MISS as the verdict of the bound; the warm HIT is a precondition recorded per vantage, and a vantage that never reached HIT fails the lane by name.
- NEVER: NEVER claim three edge locations: the lane records distinctColos and each vantage's cf-ray colo and states the count.
- NEVER: NEVER time from a remote clock, widen the 60-second assertion to hide the 1-second poll granularity, or add a test-only abort hook.
- STRICTLY: STRICTLY two write targets: packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs and .tmp/EDGE14-002/**.
- STRICTLY: STRICTLY ONE lane test (`T-SHARE-012 real-zone revocation within the stated bound`) so gate step 41 reads `1 pass` and `0 fail`; the ungated proof is the same test run with the variable unset.
- STRICTLY: STRICTLY a bun test file, never a Playwright spec: playwright testMatch is `**/*.spec.ts`, so the blocking suite cannot collect it.

## SPECIFICATION

**Objective:** Prove on the real zone docs.holocrnlib.com that a real revocation of a warm canary link is withdrawn within the stated 60-second bound on every vantage, that a re-share mints a new link while the old one stays withdrawn, and that the canary ends as private as it started.

**Success state:** `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs` prints `1 pass` and `0 fail`, and `.tmp/EDGE14-002/real-zone-revocation.json` shows every vantage's firstWithdrawnS <= 60, 0 document responses after the first withdrawn answer, the exact withdrawn pair `public, max-age=60, s-maxage=60` and `max-age=60`, tokenChanged true with the old link 404 and the new link 200, canaryEnd.isPublic false, and the distinct-colo count; the same file run without the variable throws the named gate error and leaves the canary private.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **canary_private_at_rest** (cli): The one purpose-made production canary document, private with no link, made by PLAT14-002
  - created through `node packages/web/scripts/revocation-canary.mjs create` (PLAT14-002); `.tmp/PLAT14-002/canary.json` holds documentId, title and createdAt
  - `node packages/web/scripts/revocation-canary.mjs status` prints the title `Holocron revocation canary (safe to ignore)`, `isPublic:false` and `link:null`
- **zone_vantages** (cli): The three real vantages, measured against the real zone on 2026-09-30
  - this Mac, `ssh -o BatchMode=yes holocron` and `ssh -o BatchMode=yes inference1` each answered a GET of a never-shared `/d/mcp-00000000-0000-4000-8000-000000000000` with 404 and a cf-ray ending in MCI
  - holocron and inference1 showed `cf-cache-status: HIT` with `age: 1` and `age: 2`; this Mac showed MISS on its first request
  - distinct colos observed: 1 (MCI), so no claim of three edge locations is possible
- **default_suite_environment** (cli): A plain developer or CI checkout with HOLO_REVOCATION_LIVE unset
  - `printenv HOLO_REVOCATION_LIVE; echo exit: $?` prints `exit: 1`
  - packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs declares exactly 1 test

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Without its flag the lane refuses by name and touches nothing

**GIVEN** default_suite_environment and canary_private_at_rest
**WHEN** the lane runs with HOLO_REVOCATION_LIVE unset
**THEN** the test throws `set HOLO_REVOCATION_LIVE=1 to run this lane against production` as its first statement, no vantage request or canary call happens, and `status` still prints `isPublic:false`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs` |
| Test function | `T-SHARE-012 real-zone revocation within the stated bound` |
| Tier | `e2e` |
| Verification service | the lane file run as a real bun test process with HOLO_REVOCATION_LIVE unset, then the real canary status over ssh holocron |
| Surface policy | `None` |
| Verify | `env -u HOLO_REVOCATION_LIVE bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012' 2>&1 \| grep -c 'set HOLO_REVOCATION_LIVE=1 to run this lane against production'` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the lane file run as a real bun test process with HOLO_REVOCATION_LIVE unset, then the real canary status over ssh holocron
- **negative control** — would fail if:
  - the gate is not the first statement so a share or a fetch happens before the throw
  - the test skips instead of throwing the named error
  - the lane file is an empty stub with no gate, so the named error count is 0
  - the ungated run changes the canary from private
- **evidence**: stdout (capture required: True)
- **case 1** — start `default_suite_environment` · actor: cli_user
  - step: run `env -u HOLO_REVOCATION_LIVE bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs` and count the named error
  - step: run `node packages/web/scripts/revocation-canary.mjs status`
  - must_observe: the named error line `set HOLO_REVOCATION_LIVE=1 to run this lane against production` counted at least 1 time
  - must_observe: `status` prints `isPublic:false` and `link:null` for the title `Holocron revocation canary (safe to ignore)`
  - must_not_observe: a count of 0 (the empty start state where no lane file exists)
  - must_not_observe: empty output from the ungated run
  - must_not_observe: a share url or any `/d/mcp-` link printed by the ungated run
  - must_not_observe: `isPublic:true`

</details>

### AC-2 — A warm link is withdrawn within 60 seconds on every vantage and stays withdrawn for 120

**GIVEN** canary_private_at_rest and zone_vantages with the sprint-14 Worker live
**WHEN** the lane shares the canary, warms the link to HIT from this Mac, holocron and inference1, runs `unshare`, and polls each vantage once a second for 120 seconds timed from the return of `unshare` on this Mac's clock
**THEN** every vantage's firstWithdrawnS is at most 60, each vantage sees 0 document responses after its first 404, and the withdrawn answers carry `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs` |
| Test function | `T-SHARE-012 real-zone revocation within the stated bound` |
| Tier | `e2e` |
| Verification service | the real https://docs.holocrnlib.com zone and Cloudflare edge cache, polled from this Mac and, over multiplexed ssh, from holocron and inference1; the real production device through the canary script |
| Surface policy | `None` |
| Verify | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real https://docs.holocrnlib.com zone and Cloudflare edge cache, polled from this Mac and, over multiplexed ssh, from holocron and inference1; the real production device through the canary script
- **negative control** — would fail if:
  - the lane measures a local workerd or a mock instead of the real zone
  - the lane is a no-op stub that writes a canned JSON without touching the zone
  - the canary script is stubbed so share and unshare never reach the device
  - the withdrawn page arrives only after 60 seconds on any vantage
  - any vantage answers 200 after its first 404
  - the lane drops a dead vantage and reports fewer than 3
  - timing is taken from a remote clock or a pre-unshare instant
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `canary_private_at_rest` · actor: cli_user
  - step: run `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs`
  - step: read perVantage, withdrawn and distinctColos from `.tmp/EDGE14-002/real-zone-revocation.json`
  - must_observe: perVantage holds 3 entries named this-mac, holocron and inference1, each with warmCache `HIT`
  - must_observe: every perVantage firstWithdrawnS is recorded as a raw number of seconds (for example 58) and is at most 60
  - must_observe: the sum of documentResponsesAfterFirstWithdrawn across the 3 vantages is 0
  - must_observe: withdrawn.status 404, withdrawn.cacheControl `public, max-age=60, s-maxage=60`, withdrawn.cdnCacheControl `max-age=60`
  - must_observe: distinctColos recorded as an integer between 1 and 3 (1 when every cf-ray ends in MCI) with each vantage's colo code
  - must_not_observe: an empty perVantage list
  - must_not_observe: a perVantage entry with firstWithdrawnS null, meaning no withdrawn answer in 120 seconds
  - must_not_observe: a 200 answer after a vantage's first 404
  - must_not_observe: fewer than 3 perVantage entries
  - must_not_observe: `0 pass` from the lane, or `jq: error: Could not open` for the evidence file
  - must_not_observe: distinctColos of (0), or a claim of three edge locations when distinctColos is 1

</details>

### AC-3 — A re-share mints a new link and the withdrawn link stays withdrawn

**GIVEN** the canary was just unshared by AC-2's run
**WHEN** the lane runs `revocation-canary.mjs share` again and fetches the OLD link and the NEW link from this Mac
**THEN** the new token differs from the old one, the old link still answers the withdrawn page with 404, and the new link answers 200

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs` |
| Test function | `T-SHARE-012 real-zone revocation within the stated bound` |
| Tier | `e2e` |
| Verification service | the real https://docs.holocrnlib.com zone and the real production device through revocation-canary.mjs share |
| Surface policy | `None` |
| Verify | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real https://docs.holocrnlib.com zone and the real production device through revocation-canary.mjs share
- **negative control** — would fail if:
  - the re-share reuses the old token so the withdrawn link is brought back
  - the old link answers 200 after the re-share
  - the canary script is stubbed and returns a canned url, so the new link is a static string that was never real
  - the new link is never fetched so a dead share is reported as success
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `canary_private_at_rest` · actor: cli_user
  - step: read reshare.oldToken, reshare.newToken, reshare.oldLinkStatus and reshare.newLinkStatus from `.tmp/EDGE14-002/real-zone-revocation.json`
  - must_observe: reshare.oldToken and reshare.newToken are both shaped `mcp-<uuid>` and are two different uuids (tokenChanged true)
  - must_observe: reshare.oldLinkStatus is `404`
  - must_observe: reshare.newLinkStatus is `200`
  - must_not_observe: reshare.oldToken equal to reshare.newToken
  - must_not_observe: an empty reshare object, or `jq: error: Could not open` for the evidence file
  - must_not_observe: reshare.oldLinkStatus of 200
  - must_not_observe: reshare.newLinkStatus of 404

</details>

### AC-4 — The canary always ends as private as it started

**GIVEN** AC-2 and AC-3 ran, whether they passed or failed
**WHEN** the lane's finally block runs `revocation-canary.mjs unshare` again and then `status`
**THEN** `canaryEnd.isPublic` is false, `status` prints the canary title with `isPublic:false` and `link:null`, and the only document ever touched was the canary

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs` |
| Test function | `T-SHARE-012 real-zone revocation within the stated bound` |
| Tier | `e2e` |
| Verification service | the real production device through revocation-canary.mjs unshare and status over ssh holocron |
| Surface policy | `None` |
| Verify | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real production device through revocation-canary.mjs unshare and status over ssh holocron
- **negative control** — would fail if:
  - the finally block is missing so a failed poll leaves the canary public
  - the lane shares a document other than the canary
  - canaryEnd is a static canned object written without a fresh status call, or the canary script is stubbed
  - the end state is asserted from the lane's own memory instead of a fresh status call
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `canary_private_at_rest` · actor: cli_user
  - step: read canaryEnd from `.tmp/EDGE14-002/real-zone-revocation.json`
  - step: run `node packages/web/scripts/revocation-canary.mjs status`
  - must_observe: `status` prints the title `Holocron revocation canary (safe to ignore)`, `isPublic:false` and `link:null`
  - must_observe: canaryEnd.title equals `Holocron revocation canary (safe to ignore)` and canaryEnd.isPublic equals the literal `false`
  - must_not_observe: canaryEnd.isPublic of true
  - must_not_observe: an empty canaryEnd object, or `jq: error: Could not open` for the evidence file
  - must_not_observe: a `status` link that is not null

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The ungated lane throws the named HOLO_REVOCATION_LIVE error when the variable is unset. | AC-1 | error_case | `env -u HOLO_REVOCATION_LIVE bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012' 2>&1 \| grep -c 'set HOLO_REVOCATION_LIVE=1 to run this lane against production'` |
| TC-2 | Every vantage's firstWithdrawnS is at most 60 seconds from the return of unshare. | AC-2 | happy_path | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'` |
| TC-3 | No vantage receives a 200 document response after its first withdrawn answer. | AC-2 | edge_case | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'` |
| TC-4 | The withdrawn answers carry the cache-control pair public, max-age=60, s-maxage=60 and max-age=60. | AC-2 | happy_path | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'` |
| TC-5 | The token after a re-share differs from the token before it. | AC-3 | happy_path | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'` |
| TC-6 | The old link answers 404 after the re-share. | AC-3 | edge_case | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'` |
| TC-7 | The canary status reads isPublic false after the lane finishes. | AC-4 | happy_path | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'` |

## READING LIST (canonical pattern first)

- `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` :1-60, :69-90 - the gated-lane precedent: the named gate error as the first statement and the literal-zone constants
- `packages/web/scripts/lib/platform-mcp-call.mjs` :whole file - the MCP-005 wire helper the canary script sits beside (read only; this lane never calls the device)
- `.tmp/PLAT13-002/host-probe.mjs` :whole file - the ssh-to-host pattern PLAT14-002's canary script uses
- `.tmp/kb-sprint-tasks-plan/sprint-14-revocation-is-one-click-and-a-stated-bound/SPRINT.candidate.md` gate steps 38-42 - the canary steps around this lane and steps 40-41 this task owns
- `packages/web/proxy.ts` :89, :157-158, :395 - x-holocron-cache and the public header pair the withdrawn page must carry
- `packages/web/playwright.config.ts` :62-70 - testMatch `**/*.spec.ts`, which keeps this bun test out of the blocking suite
- `.spec/prds/web-client/10-technical-requirements/09-capability-chains.md` :304+ - CAP-EDGE-01's real-service proof
- `packages/platform/src/mcp/executor.ts` :1936-1999 - share_document mints a new mcp-<uuid> after an unshare; unshare_document nulls the token and is idempotent (read only)
- `.tmp/kb-sprint-tasks-plan/sprint-14-revocation-is-one-click-and-a-stated-bound/FUSION-R2.md` ruling E - this task owns share, warm, unshare, poll, re-share and the finally-unshare

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs (NEW)
- .tmp/EDGE14-002/ (NEW)

**WRITE-PROHIBITED**

- packages/web/scripts/revocation-canary.mjs
- packages/web/scripts/verify-auth-deployed.mjs
- packages/web/proxy.ts
- packages/web/worker/**
- packages/web/server/**
- packages/web/app/**
- packages/web/components/**
- packages/web/lib/**
- packages/web/wrangler.jsonc
- packages/web/playwright.config.ts
- packages/platform/**
- packages/docs-reader/**
- .spec/e2e-policy/**
- packages/web/e2e/sprint-11/**
- packages/web/e2e/sprint-12/**
- packages/web/e2e/sprint-13/**
- packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs

## CAPABILITY CHAIN

- **touches**: CAP-EDGE-01
- **provide**: real-zone-revocation-evidence: .tmp/EDGE14-002/real-zone-revocation.json proving the first withdrawn answer arrives within 60 s of the unshare, zero 200s after it, a new token on re-share with the old one still withdrawn, and the distinct-colo count declared
- **consume**: PLAT14-002 revocation-canary.mjs create|status|share|unshare and .tmp/PLAT14-002/canary.json
- **consume**: EDGE14-001 Worker live on docs.holocrnlib.com
- **consume**: ssh aliases holocron and inference1 (BatchMode, key auth) and the operator's tailnet
- **boundary_contract**: The lane never calls the device itself: it only runs `node packages/web/scripts/revocation-canary.mjs status|share|unshare`, so HOLO_KEY_WEB never leaves the holocron host
- **boundary_contract**: The only document this lane ever shares or unshares is the canary; the canary script refuses any other document id or title
- **boundary_contract**: All timing is read on THIS Mac's single clock from the moment `unshare` returned; the two ssh vantages are driven through one multiplexed connection each and no remote clock is ever used
- **boundary_contract**: The real Cloudflare cache is measured: the zone's per-colo caches.default honours the 60-second TTL; no purge exists, so the bound IS the TTL
- **boundary_contract**: Production opt-in: HOLO_REVOCATION_LIVE=1 refusal is the first statement of the test, and the lane never runs in CI or in the blocking suite

## DESIGN / CODE PATTERN

**References**

- packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs
- packages/web/scripts/revocation-canary.mjs (PLAT14-002, read only)
- 10-technical-requirements/11-e2e-testing.md landmines 3 and 5

**Interaction notes**

- PHASES inside the one test: (1) gate, then preflight: canary.json present, `status` shows the canary title and isPublic false, each vantage's curl answers; (2) `share`, record the link; (3) per vantage fetch twice until `x-holocron-cache: HIT`, recording cf-ray colo and age; (4) `unshare`, T0 is the instant it returned on this Mac's clock; (5) poll each vantage once a second for 120 seconds; (6) assert firstWithdrawnS <= 60 per vantage with no tolerance; (7) `share` again, then fetch the old and the new link; (8) finally: `unshare` again and assert `status` is private.
- VANTAGES: this Mac uses fetch; holocron and inference1 are driven from the Mac through ONE multiplexed ssh connection each (`-o ControlMaster=auto -o ControlPersist=180 -o ControlPath=<scratch>`) running a single `curl -s -o /dev/null -D -` per tick, so no remote clock is ever read.
- WHY `<= 60` HOLDS WITHOUT TOLERANCE: the entry was filled at F before the unshare committed at C, so it expires by C+60 and T0 comes after C; the 1-second poll granularity is recorded in evidence and never hidden. Record ageAtUnshareS (the age header on each vantage's last HIT) so a reviewer sees how close the worst case was.
- DECLARED DEVIATIONS the test must print into the evidence: (i) all three vantages sat in colo MCI on 2026-09-30, so the lane states distinctColos and never claims three edge locations, and the scenario's second network is approximated by distinct hosts, not distinct colos; (ii) the local Worker also caches for 60 s, so this lane proves the real Cloudflare cache and not the cache logic; (iii) a never-cached edge (holdout) cannot be manufactured from one region and is covered by EDGE14-001's credential-free withdrawn-bound case.
- EVIDENCE SHAPE (.tmp/EDGE14-002/real-zone-revocation.json): perVantage[{vantage, colo, warmCache, ageAtUnshareS, firstWithdrawnS, documentResponsesAfterFirstWithdrawn}], withdrawn{status, cacheControl, cdnCacheControl}, reshare{oldToken, newToken, tokenChanged, oldLinkStatus, newLinkStatus}, canaryEnd{title, isPublic}, distinctColos, clockSource.
- THE FINALLY PATH is proven by reviewing the code and by AC-4's fresh `status`; no test-only abort hook may be added to force it.

**Pattern:** A fail-closed, opt-in production lane with a finally-cleanup, copying the EDGE12/13 deploy-live gate and timing from one trusted clock.

**Pattern source:** `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs:1-60` (gate constants and lane shape) and `:69-90` (the HOLO_DEPLOY_LIVE throw as the first statement of each test, which this lane copies as HOLO_REVOCATION_LIVE); `.tmp/PLAT13-002/host-probe.mjs:1-60` (the ssh-to-host shape behind the canary script); `packages/web/scripts/lib/platform-mcp-call.mjs:1-40` (the die-on-failure honesty contract)

**Anti-pattern:** asserting a cache HIT or MISS as the verdict of the bound; timing from a remote clock or from before the unshare returned; widening the 60-second assertion to absorb poll granularity; dropping a dead vantage instead of failing by name; sharing any document except the canary; a test-only abort hook to force the finally path; claiming three edge locations from three hosts.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/EDGE14-002/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk. The RED for AC-1 is the missing file (bun reports no test file matched and the named-error count is 0).

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 ungated refusal | `env -u HOLO_REVOCATION_LIVE bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012' 2>&1 \| grep -c 'set HOLO_REVOCATION_LIVE=1 to run this lane against production'` | a count of at least 1; `node packages/web/scripts/revocation-canary.mjs status` still prints isPublic:false |
| AC-2..AC-4 real-zone lane | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs` | 1 pass and 0 fail in about three to four minutes; every perVantage firstWithdrawnS <= 60; 0 documentResponsesAfterFirstWithdrawn; reshare.tokenChanged true, oldLinkStatus 404, newLinkStatus 200; canaryEnd.isPublic false |
| evidence read-back | `jq -c '[.perVantage\|all(.firstWithdrawnS <= 60)], [.perVantage\|all(.warmCache == "HIT")], (.perVantage\|map(.documentResponsesAfterFirstWithdrawn)\|add), .withdrawn.status, .withdrawn.cacheControl, .withdrawn.cdnCacheControl, .reshare.tokenChanged, .reshare.oldLinkStatus, .reshare.newLinkStatus, .canaryEnd.isPublic' .tmp/EDGE14-002/real-zone-revocation.json` | ten lines: [true], [true], 0, 404, public, max-age=60, s-maxage=60, max-age=60, true, 404, 200, false |
| lint (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs` | exit 0 |
| typecheck (web) | `pnpm --filter @holocron/web typecheck` | exit 0 |
| boundaries (web) | `pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope: write_allowed | `git diff --name-only` | a subset of the lane file and .tmp/EDGE14-002/** |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: A real-zone cache measurement from three ssh vantages, driven through a Worker-adjacent canary script, is Cloudflare edge and Worker-cache work (CAP-EDGE-01's owning lens). The three vantages, their colo and their cache behaviour were measured on 2026-09-30, so the ACs assert observed values.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/EDGE14-002/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against the REAL zone and the real production device, with its negative control demonstrably failing the stated way
- The gate is the first statement of the test, and the finally block calls `unshare` and then a fresh `status`
- Timing comes from one clock (this Mac) and is measured from the return of `unshare`; the assertion is `<= 60` with no tolerance
- A vantage that is dead or never reached HIT fails the lane by name; distinctColos is recorded and no claim of three edge locations is made
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED; no canary script, Worker or platform file changed
- Every `write_allowed` annotation is exactly `(NEW)`

## DEPENDENCIES

- Depends on: PLAT14-002, EDGE14-001
- Blocks: -

## CODING STANDARDS

- AGENTS.md Deploy Policy
- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: real-zone-revocation-within-sixty-seconds. A real revocation of a warm canary link is withdrawn within 60 seconds on every vantage, and the canary ends private.
- GATE OWNERSHIP: this task owns gate steps 40 (the ungated refusal) and 41 (the real-zone measurement). PLAT14-002 owns steps 38, 39 and 42 (the canary at rest and the post-lane no-op); the person-only step 43 also uses the canary.
- ONE LANE TEST BY DESIGN: ACs 2, 3 and 4 share the single test `T-SHARE-012 real-zone revocation within the stated bound` and differ by the evidence fields they read, because step 41 is frozen at `1 pass` and `0 fail`. AC-1 selects the same test with the variable unset.
- REPAIR ROUND (fakeability floor): AC-3 and AC-4 now anchor to concrete literals (`mcp-<uuid>` old and new tokens that differ, `404` and `200`, the canary title with `isPublic:false`), AC-2 records raw seconds, every negative control names a stub, static, mock or no-op condition, every case's must_not_observe carries the empty or start signature, and `design.pattern_source` names the copied file and lines. The evidence shape gained reshare.oldToken, reshare.newToken and canaryEnd.title to carry those anchors; gate step 41's jq read-back is unchanged. No other field changed.
- FIRST-CONTACT: this lane is never part of first contact; first contact stops before any write and never touches the canary.
- PRODUCTION POSTURE: opt-in gated by HOLO_REVOCATION_LIVE=1 (refusal is the first statement) and never run in CI. It needs the operator's tailnet and ssh keys for `holocron` and `inference1`; the PRD's non-blocking `e2e:web:tunnel` nightly may run it only if the operator schedules it.
- World: the only residue is the one private canary that PLAT14-002 made; this task adds none. No device release is needed because production already serves share_document and unshare_document.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"EDGE14-002","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"canary_private_at_rest":{"description":"The one purpose-made production canary document, private with no link, made by PLAT14-002","seed_method":"cli","records":["created through `node packages/web/scripts/revocation-canary.mjs create` (PLAT14-002); `.tmp/PLAT14-002/canary.json` holds documentId, title and createdAt","`node packages/web/scripts/revocation-canary.mjs status` prints the title `Holocron revocation canary (safe to ignore)`, `isPublic:false` and `link:null`"]},"zone_vantages":{"description":"The three real vantages, measured against the real zone on 2026-09-30","seed_method":"cli","records":["this Mac, `ssh -o BatchMode=yes holocron` and `ssh -o BatchMode=yes inference1` each answered a GET of a never-shared `/d/mcp-00000000-0000-4000-8000-000000000000` with 404 and a cf-ray ending in MCI","holocron and inference1 showed `cf-cache-status: HIT` with `age: 1` and `age: 2`; this Mac showed MISS on its first request","distinct colos observed: 1 (MCI), so no claim of three edge locations is possible"]},"default_suite_environment":{"description":"A plain developer or CI checkout with HOLO_REVOCATION_LIVE unset","seed_method":"cli","records":["`printenv HOLO_REVOCATION_LIVE; echo exit: $?` prints `exit: 1`","packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs declares exactly 1 test"]}},"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":false,"description":"GIVEN default_suite_environment and canary_private_at_rest WHEN the lane runs with HOLO_REVOCATION_LIVE unset THEN the test throws `set HOLO_REVOCATION_LIVE=1 to run this lane against production` as its first statement, no vantage request or canary call happens, and `status` still prints `isPublic:false`","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs","test_function":"T-SHARE-012 real-zone revocation within the stated bound","verify":"env -u HOLO_REVOCATION_LIVE bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012' 2>&1 | grep -c 'set HOLO_REVOCATION_LIVE=1 to run this lane against production'","test_tier":"e2e","verification_service":"the lane file run as a real bun test process with HOLO_REVOCATION_LIVE unset, then the real canary status over ssh holocron","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"the lane file run as a real bun test process with HOLO_REVOCATION_LIVE unset, then the real canary status over ssh holocron","topology":"single-node","negative_control":{"would_fail_if":["the gate is not the first statement so a share or a fetch happens before the throw","the test skips instead of throwing the named error","the lane file is an empty stub with no gate, so the named error count is 0","the ungated run changes the canary from private"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"default_suite_environment","action":{"actor":"cli_user","steps":["run `env -u HOLO_REVOCATION_LIVE bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs` and count the named error","run `node packages/web/scripts/revocation-canary.mjs status`"]},"end_state":{"must_observe":["the named error line `set HOLO_REVOCATION_LIVE=1 to run this lane against production` counted at least 1 time","`status` prints `isPublic:false` and `link:null` for the title `Holocron revocation canary (safe to ignore)`"],"must_not_observe":["a count of 0 (the empty start state where no lane file exists)","empty output from the ungated run","a share url or any `/d/mcp-` link printed by the ungated run","`isPublic:true`"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":true,"description":"GIVEN canary_private_at_rest and zone_vantages with the sprint-14 Worker live WHEN the lane shares the canary, warms the link to HIT from this Mac, holocron and inference1, runs `unshare`, and polls each vantage once a second for 120 seconds timed from the return of `unshare` on this Mac's clock THEN every vantage's firstWithdrawnS is at most 60, each vantage sees 0 document responses after its first 404, and the withdrawn answers carry `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs","test_function":"T-SHARE-012 real-zone revocation within the stated bound","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'","test_tier":"e2e","verification_service":"the real https://docs.holocrnlib.com zone and Cloudflare edge cache, polled from this Mac and, over multiplexed ssh, from holocron and inference1; the real production device through the canary script","surface_policy":null,"scenario":{"primary":true,"tier":"visible","test_tier":"e2e","verification_service":"the real https://docs.holocrnlib.com zone and Cloudflare edge cache, polled from this Mac and, over multiplexed ssh, from holocron and inference1; the real production device through the canary script","topology":"single-node","negative_control":{"would_fail_if":["the lane measures a local workerd or a mock instead of the real zone","the lane is a no-op stub that writes a canned JSON without touching the zone","the canary script is stubbed so share and unshare never reach the device","the withdrawn page arrives only after 60 seconds on any vantage","any vantage answers 200 after its first 404","the lane drops a dead vantage and reports fewer than 3","timing is taken from a remote clock or a pre-unshare instant"]},"evidence":{"artifact_type":"file_artifact","required_capture":true},"cases":[{"start_ref":"canary_private_at_rest","action":{"actor":"cli_user","steps":["run `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs`","read perVantage, withdrawn and distinctColos from `.tmp/EDGE14-002/real-zone-revocation.json`"]},"end_state":{"must_observe":["perVantage holds 3 entries named this-mac, holocron and inference1, each with warmCache `HIT`","every perVantage firstWithdrawnS is recorded as a raw number of seconds (for example 58) and is at most 60","the sum of documentResponsesAfterFirstWithdrawn across the 3 vantages is 0","withdrawn.status 404, withdrawn.cacheControl `public, max-age=60, s-maxage=60`, withdrawn.cdnCacheControl `max-age=60`","distinctColos recorded as an integer between 1 and 3 (1 when every cf-ray ends in MCI) with each vantage's colo code"],"must_not_observe":["an empty perVantage list","a perVantage entry with firstWithdrawnS null, meaning no withdrawn answer in 120 seconds","a 200 answer after a vantage's first 404","fewer than 3 perVantage entries","`0 pass` from the lane, or `jq: error: Could not open` for the evidence file","distinctColos of (0), or a claim of three edge locations when distinctColos is 1"]}}]},"maps_to_ac":null},{"id":"AC-3","type":"acceptance_criterion","primary":false,"description":"GIVEN the canary was just unshared by AC-2's run WHEN the lane runs `revocation-canary.mjs share` again and fetches the OLD link and the NEW link from this Mac THEN the new token differs from the old one, the old link still answers the withdrawn page with 404, and the new link answers 200","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs","test_function":"T-SHARE-012 real-zone revocation within the stated bound","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'","test_tier":"e2e","verification_service":"the real https://docs.holocrnlib.com zone and the real production device through revocation-canary.mjs share","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"the real https://docs.holocrnlib.com zone and the real production device through revocation-canary.mjs share","topology":"single-node","negative_control":{"would_fail_if":["the re-share reuses the old token so the withdrawn link is brought back","the old link answers 200 after the re-share","the canary script is stubbed and returns a canned url, so the new link is a static string that was never real","the new link is never fetched so a dead share is reported as success"]},"evidence":{"artifact_type":"file_artifact","required_capture":true},"cases":[{"start_ref":"canary_private_at_rest","action":{"actor":"cli_user","steps":["read reshare.oldToken, reshare.newToken, reshare.oldLinkStatus and reshare.newLinkStatus from `.tmp/EDGE14-002/real-zone-revocation.json`"]},"end_state":{"must_observe":["reshare.oldToken and reshare.newToken are both shaped `mcp-<uuid>` and are two different uuids (tokenChanged true)","reshare.oldLinkStatus is `404`","reshare.newLinkStatus is `200`"],"must_not_observe":["reshare.oldToken equal to reshare.newToken","an empty reshare object, or `jq: error: Could not open` for the evidence file","reshare.oldLinkStatus of 200","reshare.newLinkStatus of 404"]}}]},"maps_to_ac":null},{"id":"AC-4","type":"acceptance_criterion","primary":false,"description":"GIVEN AC-2 and AC-3 ran, whether they passed or failed WHEN the lane's finally block runs `revocation-canary.mjs unshare` again and then `status` THEN `canaryEnd.isPublic` is false, `status` prints the canary title with `isPublic:false` and `link:null`, and the only document ever touched was the canary","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs","test_function":"T-SHARE-012 real-zone revocation within the stated bound","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'","test_tier":"e2e","verification_service":"the real production device through revocation-canary.mjs unshare and status over ssh holocron","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"the real production device through revocation-canary.mjs unshare and status over ssh holocron","topology":"single-node","negative_control":{"would_fail_if":["the finally block is missing so a failed poll leaves the canary public","the lane shares a document other than the canary","canaryEnd is a static canned object written without a fresh status call, or the canary script is stubbed","the end state is asserted from the lane's own memory instead of a fresh status call"]},"evidence":{"artifact_type":"file_artifact","required_capture":true},"cases":[{"start_ref":"canary_private_at_rest","action":{"actor":"cli_user","steps":["read canaryEnd from `.tmp/EDGE14-002/real-zone-revocation.json`","run `node packages/web/scripts/revocation-canary.mjs status`"]},"end_state":{"must_observe":["`status` prints the title `Holocron revocation canary (safe to ignore)`, `isPublic:false` and `link:null`","canaryEnd.title equals `Holocron revocation canary (safe to ignore)` and canaryEnd.isPublic equals the literal `false`"],"must_not_observe":["canaryEnd.isPublic of true","an empty canaryEnd object, or `jq: error: Could not open` for the evidence file","a `status` link that is not null"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","description":"The ungated lane throws the named HOLO_REVOCATION_LIVE error when the variable is unset.","maps_to_ac":"AC-1","verify":"env -u HOLO_REVOCATION_LIVE bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012' 2>&1 | grep -c 'set HOLO_REVOCATION_LIVE=1 to run this lane against production'"},{"id":"TC-2","type":"test_criterion","description":"Every vantage's firstWithdrawnS is at most 60 seconds from the return of unshare.","maps_to_ac":"AC-2","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'"},{"id":"TC-3","type":"test_criterion","description":"No vantage receives a 200 document response after its first withdrawn answer.","maps_to_ac":"AC-2","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'"},{"id":"TC-4","type":"test_criterion","description":"The withdrawn answers carry the cache-control pair public, max-age=60, s-maxage=60 and max-age=60.","maps_to_ac":"AC-2","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'"},{"id":"TC-5","type":"test_criterion","description":"The token after a re-share differs from the token before it.","maps_to_ac":"AC-3","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'"},{"id":"TC-6","type":"test_criterion","description":"The old link answers 404 after the re-share.","maps_to_ac":"AC-3","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'"},{"id":"TC-7","type":"test_criterion","description":"The canary status reads isPublic false after the lane finishes.","maps_to_ac":"AC-4","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs -t 'T-SHARE-012'"}]}
-->
