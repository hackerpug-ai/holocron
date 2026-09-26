# PLAT13-002 — Ship the paging device to the holocron host through the release-archive pipeline and verify it live

> Sprint: [`sprint-13-what-is-public-under-his-name-is-answerable-by-scanning`](./SPRINT.md) · Sequence: 13 · Wave: F
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 6e5c4182eee167163d38566d5befd1078b5e7d42
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
Proposed By: mastra-planner

## BACKGROUND

**Problem.** First contact (gate step 41) runs against the operator's real device on the holocron host. Its last recorded release is PLAT11-003's 00e7d5951e80 (2026-09-18), whose list_documents returns nextCursor null even with hasMore true.

**Why it matters.** Production held 1785 documents and 66 public on 2026-09-18. Without this release, a signed-in operator on docs.holocrnlib.com sees `50 of 1785 documents` and can never reach the rows that answer 'what is public under my name', however good the Worker is.

**Current.** PLAT13-001 lands the cursor on main only. Sprint 12's PLAT12-001 unique index is also on main only, because sprint 12's plan contains no device release. The Fulcrum PRD's 0050/0051 migrations landed on main 2026-09-18 after PLAT11-003 captured its tree, and `git diff --name-only 00e7d5951e80 HEAD -- packages/platform/src/db/migrations` lists them today.

**Desired.** The host runs the sprint SHA and deploy:verify certifies it. Production list_documents pages and refuses a forged cursor. The share-token index exists on production. deploy.json records the rollback target, the migration set and its duplicate preflight, productionTotals, and `verified: true`, with no key value written anywhere.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST record previousRevision, previousImage, previousReleaseTree and rollbackCommand, and capture the RED host probe, BEFORE deploy:apply.
- MUST: MUST refuse to apply unless pureForwardCount is 0, every file in migrationDiffFiles is one of 0050_fulcrum_contract_generation.sql / 0051_domain_tier_uniqueness.sql / 0052_documents_share_token_unique.sql (any other file: STOP and escalate), and the read-only duplicate check returns 0 groups for all three unique indexes those files create.
- MUST: MUST run deploy:apply and deploy:verify only from <REL>/<SHA>/src (the packages layout) with /Users/holocron/.bun/bin/bun by absolute path and HOLO_SECRETS_PATH naming the canonical host store.
- NEVER: NEVER print, log or write a key value: keys are read on the host inside the probe and only fingerprints leave it.
- NEVER: NEVER write to production data or the secret store: probes are SELECTs, initialize and tools/call reads only; no share_document, no canary document, no `docker compose down -v`.
- NEVER: NEVER let a default, pre-push or CI run reach production: without HOLO_DEPLOY_LIVE=1 every lane test fails in its first line with the named refusal, under CI=true exactly one closed-gate test passes, and it.skip appears nowhere.
- STRICTLY: STRICTLY deploy only after PLAT13-001 and sprint 12's PLAT12-001 are both on main: if `git show <SHA>:packages/platform/src/db/migrations/0052_documents_share_token_unique.sql` fails, the task is BLOCKED on sprint 12, not worked around.

## SPECIFICATION

**Objective:** Make the production device the operator's Library talks to run PLAT13-001's keyset cursor (and PLAT12-001's share-token index), with a recorded, full rollback target, before first contact.

**Success state:** The container label equals sourceRevision. deploy:verify from releaseTree prints ok true and deploy.json records verified true (gate step 36). Live list_documents {limit:1} returns a non-null nextCursor and a different page-2 id. The live Shared walk equals psql's public count. `not-a-cursor` and the empty string return INVALID_ARGUMENT. documents_share_token_live_unique reads byte-exact. The web fingerprint is unchanged and 0 key values are written. The live lane passes (gate step 37).

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **production_before** (recorded_external): The real holocron host as it runs at dispatch, re-read then (read-only). The last recorded release is PLAT11-003's `00e7d5951e80439cff7ce985fdc9cf325a6de81b` (2026-09-18). previousRevision is whatever the running label says at dispatch, never this constant.
  - production Postgres (database holocron) held `1785` documents and `66` public on 2026-09-18 (PLAT11-003's read-only observation)
  - the running executor predates PLAT13-001, so list_documents answers `nextCursor: null` with `hasMore: true`; this task's RED probe records it before apply
- **sprint_merge_sha** (cli): main at dispatch, carrying PLAT13-001's merge and sprint 12's PLAT12-001 migration. Checked with git plumbing only.
  - `git show <SHA>:packages/platform/src/db/migrations/0052_documents_share_token_unique.sql` exits 0; otherwise STOP, blocked on sprint 12
  - `git rev-list --count <SHA>..<previousRevision>` prints `0` (pure-forward)
  - `git diff --name-only 00e7d5951e80 HEAD -- packages/platform/src/db/migrations` at HEAD 91c34a0af lists `0050_fulcrum_contract_generation.sql` and `0051_domain_tier_uniqueness.sql`; 0052 joins once sprint 12 lands
- **production_after** (cli): The same host after the release-archive deploy of <SHA>, with .tmp/PLAT13-002/deploy.json on the laptop and <REL>/<SHA>/src on the host.
  - deploy.json keys: sourceRevision, releaseTree, previousRevision, previousImage, previousReleaseTree, rollbackCommand, pureForwardCount, migrationDiffFiles, migrationsAlreadyApplied, uniqueIndexPreflight, redProbePath, keyFingerprints, productionTotals, verified, deployedAt

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — the rollback target, migration set and unique-index preflight are recorded before deploy:apply

**GIVEN** production_before and sprint_merge_sha  
**WHEN** the task reads the running label, runs the pure-forward check and the migration diff against it, runs a read-only duplicate check for every unique index in that diff, captures the RED host probe, and only then deploys  
**THEN** deploy.json records a previousRevision equal to the pre-deploy label with an existing previousReleaseTree whose image lock carries it, pureForwardCount 0, migrationDiffFiles drawn only from 0050/0051/0052, 0 duplicate groups for all three unique indexes, and a RED probe (nextCursor null with hasMore true) captured before deployedAt

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-13/device-release-live.test.ts` |
| Test function | `PLAT13-002 AC-1 the rollback target, migration set and unique-index preflight are recorded before deploy:apply` |
| Tier | `integration` |
| Verification service | the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only |
| Surface policy | `None` |
| Verify | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t "PLAT13-002 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only
- **negative control** — would fail if:
  - the rollback target is absent or points at a tree whose lock names another revision
  - the duplicate-token preflight is skipped (a no-op), so the 0052 index fails mid-apply on production data
  - the RED probe is a static file written after deploy:apply
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `production_before` · actor: cli_user
  - step: read .tmp/PLAT13-002/deploy.json and red/host-probe.json
  - step: ssh holocron: read the previous image lock's sourceRevision
  - step: git: pure-forward count and migration diff against previousRevision
  - step: ssh holocron read-only psql: duplicate groups for share_token (non-null), domain_tier_versions (mission_id, version), domain_tiers (domain_tier_version_id, registrable_domain)
  - must_observe: `previousRevision` equals the pre-deploy label and the previous lock's `sourceRevision`
  - must_observe: pure-forward count `0`; every migrationDiffFiles entry is `0050_…`, `0051_…` or `0052_documents_share_token_unique.sql`
  - must_observe: uniqueIndexPreflight `0` duplicate groups for each of the `3` indexes
  - must_observe: red/host-probe.json `capturedAt` < deploy.json `deployedAt`, recording `nextCursor: null` with `hasMore: true`
  - must_not_observe: an empty previousRevision
  - must_not_observe: a pure-forward count above `0`
  - must_not_observe: a migration file outside the three named ones

</details>

### AC-2 — the host runs the sprint SHA, verifies live, carries the index and kept its keys

**GIVEN** production_after  
**WHEN** the test reads the running label, re-runs `/Users/holocron/.bun/bin/bun packages/platform/src/cli/holo.ts deploy:verify --portable --json` from releaseTree over ssh, reads pg_indexes read-only, and compares the red and green probes' key names and web fingerprint  
**THEN** the label equals sourceRevision, verify prints ok true and deploy.json records verified true, indexdef equals `CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)`, and the key names and web fingerprint are unchanged with 0 key values written

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-13/device-release-live.test.ts` |
| Test function | `PLAT13-002 AC-2 the host runs the sprint SHA, verifies live, carries the index and kept its keys` |
| Tier | `integration` |
| Verification service | the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only |
| Surface policy | `None` |
| Verify | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t "PLAT13-002 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only
- **negative control** — would fail if:
  - the host still runs the previous image while deploy.json claims success
  - deploy:verify runs a bare `bun` over non-interactive ssh (sprint 11 step 57: command not found) and `verified: true` is hardcoded
  - the release carried no migration step, so the index is absent
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `production_after` · actor: cli_user
  - step: ssh holocron: docker inspect the io.holocron.source-revision label
  - step: ssh holocron: deploy:verify from releaseTree with the absolute bun path
  - step: ssh holocron read-only psql: indexdef of documents_share_token_live_unique
  - step: compare red/green `keyNames` and `webKeyFingerprint`; count key values in .tmp/PLAT13-002 (inside the host probe)
  - must_observe: label `===` deploy.json `sourceRevision`
  - must_observe: verify `"ok": true` and deploy.json `verified: true` (gate step 36 prints `true`)
  - must_observe: indexdef `===` `CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)`
  - must_observe: identical `webKeyFingerprint` before and after, and key-value occurrences `0` with `2` fingerprints present
  - must_not_observe: a label equal to `previousRevision`
  - must_not_observe: an empty indexdef
  - must_not_observe: a changed web fingerprint or a key value in any evidence file

</details>

### AC-3 — production list_documents pages the operator's real archive

**GIVEN** production_after, whose Postgres held 1785 documents and 66 public on 2026-09-18  
**WHEN** the host probe calls list_documents with the web key: {limit:1}, then {limit:1, cursor}; then walks {limit:50, filters:{isPublic:true}} to exhaustion; and reads the counts with read-only psql  
**THEN** page 1 carries hasMore true and a non-empty nextCursor, page 2's first id differs from page 1's with the same totalCount equal to psql's count, the Shared walk returns psql's public count with no repeat, and productionTotals {all, public} equal those counts

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-13/device-release-live.test.ts` |
| Test function | `PLAT13-002 AC-3 production list_documents pages the operator's real archive` |
| Tier | `integration` |
| Verification service | the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only |
| Surface policy | `None` |
| Verify | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t "PLAT13-002 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only
- **negative control** — would fail if:
  - the host still runs the old executor: nextCursor `null` with hasMore true, and the Shared walk stops at 50
  - the cursor is ignored (a no-op), so page 2 repeats page 1's id
  - productionTotals is a static copy of the 2026-09-18 figures, not the live totalCount
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `production_after` · actor: cli_user
  - step: ssh holocron with .tmp/PLAT13-002/host-probe.mjs on stdin: list_documents {limit:1}, then {limit:1, cursor}
  - step: walk list_documents {limit:50, filters:{isPublic:true}} by nextCursor (hard stop at 100 pages)
  - step: read-only psql: `select count(*), count(*) filter (where is_public) from documents`
  - must_observe: page 1 `hasMore: true` with a non-empty `nextCursor`
  - must_observe: page 2's first id `!==` page 1's and both `totalCount` equal psql's count(*) (`1785` or more on the 2026-09-18 figures)
  - must_observe: the Shared walk's distinct ids equal psql's public count (`66` on the 2026-09-18 figures) with no repeat
  - must_observe: deploy.json `productionTotals` equal those live counts
  - must_not_observe: `nextCursor: null` on page 1 while hasMore is true
  - must_not_observe: a Shared walk that stops at `50` ids
  - must_not_observe: an empty productionTotals

</details>

### AC-4 — a forged or empty cursor is refused on production with INVALID_ARGUMENT

**GIVEN** production_after  
**WHEN** the host probe calls list_documents {limit:1} with cursor `not-a-cursor` and with the empty string under the web key  
**THEN** both return isError true whose text parses to code `INVALID_ARGUMENT` with message exactly `INVALID_ARGUMENT: cursor is not a list_documents cursor`, and no rows

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-13/device-release-live.test.ts` |
| Test function | `PLAT13-002 AC-4 a forged or empty cursor is refused on production with INVALID_ARGUMENT` |
| Tier | `integration` |
| Verification service | the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only |
| Surface policy | `None` |
| Verify | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t "PLAT13-002 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only
- **negative control** — would fail if:
  - the host runs the old executor, which returns page one for any cursor (a silent no-op)
  - the empty string is treated as no cursor
  - the message echoes the cursor or a production Postgres diagnostic
- **evidence**: api_response (capture required: True)
- **case 1** — start `production_after` · actor: cli_user
  - step: host probe: list_documents {limit:1, cursor:'not-a-cursor'}
  - step: host probe: list_documents {limit:1, cursor:''}
  - must_observe: both `isError: true`
  - must_observe: both texts parse to `code === 'INVALID_ARGUMENT'`
  - must_observe: both messages exactly `INVALID_ARGUMENT: cursor is not a list_documents cursor`
  - must_not_observe: isError absent with `1` document
  - must_not_observe: a message containing `not-a-cursor`
  - must_not_observe: an empty error text (no `code` key)

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | deploy.json previousRevision equals the container label read before deploy:apply. | AC-1 | happy_path | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t "PLAT13-002 AC-1"` |
| TC-2 | uniqueIndexPreflight records 0 duplicate groups for each of the 3 unique indexes. | AC-1 | edge_case | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t "PLAT13-002 AC-1"` |
| TC-3 | deploy:verify run with /Users/holocron/.bun/bin/bun from releaseTree prints ok true. | AC-2 | happy_path | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t "PLAT13-002 AC-2"` |
| TC-4 | documents_share_token_live_unique's indexdef on production equals sprint 12's gate step 5 line. | AC-2 | edge_case | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t "PLAT13-002 AC-2"` |
| TC-5 | Production list_documents returns a non-empty nextCursor when hasMore is true. | AC-3 | happy_path | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t "PLAT13-002 AC-3"` |
| TC-6 | Production list_documents returns code INVALID_ARGUMENT when the cursor is `not-a-cursor`. | AC-4 | error | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t "PLAT13-002 AC-4"` |

## READING LIST (canonical pattern first)

- `packages/platform/tests/integration/sprint-11/deploy-live.test.ts` :1-120, 248-479 — THE pattern: HOLO_DEPLOY_LIVE gating (refusal, CI closed gate, no it.skip), runSsh/pipeSsh wrappers, host-probe.mjs on stdin, red/green probe comparison, fingerprint-only key handling
- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/TASK-PLAT11-003.md` :18-110, 300-336 — the release-archive recipe, deploy.json keys, and the rollback command shape
- `.tmp/PLAT11-003/deploy.json` :1-40 — the last recorded release (00e7d5951e80) and the rollbackCommand form to mirror
- `packages/platform/src/cli/holo.ts` :1643-1740 — deploy:apply / deploy:verify flags (--authorize, --release, --base-url, --target, --portable, --json)
- `packages/platform/src/db/migrations/0051_domain_tier_uniqueness.sql` :1-20 — the two ride-along unique indexes whose duplicate preflight this task runs

## GUARDRAILS

**WRITE-ALLOWED**

- .tmp/PLAT13-002/ (NEW — deploy.json, red/host-probe.json, verify evidence)
- packages/platform/tests/integration/sprint-13/device-release-live.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/** — this task ships code, it never changes it
- packages/platform/src/db/migrations/** — the migration set is whatever main carries; never edit, reorder or add
- packages/platform/tests/integration/sprint-11/** — PLAT11-003's lane is a point-in-time record of its own release
- the host's secret store, .env and any production row
- packages/web/** and wrangler config — EDGE13-001 owns the Worker

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: production device running PLAT13-001 (and PLAT12-001's index) with a recorded rollback target and productionTotals
- **consume**: PLAT13-001 merge SHA
- **consume**: sprint-12 PLAT12-001 migration (must have landed on main)
- **boundary_contract**: deploy.json is the handoff to gate steps 36 and 41 and to EDGE13-001's step 38: `releaseTree`, `sourceRevision`, `productionTotals {all, public}` and `verified` are required keys
- **boundary_contract**: the production /mcp at https://holocron.tail011a51.ts.net:44111 answers list_documents with nextCursor iff hasMore, and INVALID_ARGUMENT for a forged or empty cursor, the same contract PLAT13-001 proves locally
- **boundary_contract**: R7: this release and EDGE13-001 both precede first contact; under R1 their relative order is not load-bearing for correctness

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/TASK-PLAT11-003.md
- .spec/prds/web-client/tasks/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/TASK-SHELL07-002.md
- .spec/prds/web-client/tasks/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/SPRINT.md (gate steps 36, 37, 38, 41; Deferred)

**Interaction notes**

- Runs in wave F after PLAT13-001 merges (and after sprint 12's PLAT12-001 is on main). EDGE13-001 records this task's `verified` as deviceReleaseObserved (step 38), and first contact reads productionTotals (step 41).
- Recipe: `git archive <SHA>` -> host `.tmp/releases/<SHA>/src` -> stageExactRelease -> `deploy:apply --authorize --release <REL>/<SHA>/out/image-lock.json --base-url https://holocron.tail011a51.ts.net:44111 --target holocron --json` with the host .env sourced and HOLO_SECRETS_PATH=/Users/holocron/Projects/holocron/services/platform/config/secrets.yaml, all from <REL>/<SHA>/src using /Users/holocron/.bun/bin/bun.
- RED first: write host-probe.mjs and the lane, capture red/host-probe.json against the RUNNING release (nextCursor null with hasMore true; the forged cursor returns page one), and only then apply.
- The apply is a cold recreate of the platform services (about a 1-minute blip for every MCP client). Schedule it, do not surprise the operator mid-session.

**Pattern:** Record the rollback target, migration set, duplicate preflight and RED before touching production. Stage from an exact git archive. Apply and verify from the archive's packages-layout tree. Prove the new behaviour live with read-only, fingerprint-only host probes.

**Pattern source:** `packages/platform/tests/integration/sprint-11/deploy-live.test.ts:1-120; .tmp/PLAT11-003/deploy.json`

**Anti-pattern:** Deploying from the stale host clone or a services/-layout tree. A bare `bun` over non-interactive ssh. Trusting deploy:verify alone. Applying an unreviewed migration set, or skipping the duplicate preflight for a unique index. Writing a canary or sharing a document on production to 'prove' paging. Printing a key. A lane that goes green (skip, empty filter) without probing the host. Hardcoding productionTotals or `verified`.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: write the lane and host-probe.mjs first, capture red/host-probe.json against the RUNNING release, and run the lane without the flag to capture its named refusals, all before any apply (tdd_mode `red_first`). 2. Run every preflight in AC-1 and write deploy.json's pre-apply keys. If any refusal condition holds, STOP and report BLOCKED with the evidence; never apply around it. 3. Apply and verify per the recipe, then run the live lane until every AC holds against the real host. 4. Never widen write_allowed.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED evidence (before apply) | `ssh -o BatchMode=yes holocron 'cd <previousReleaseTree> && HOLO_SECRETS_PATH=/Users/holocron/Projects/holocron/services/platform/config/secrets.yaml /Users/holocron/.bun/bin/bun -e "$(cat)"' < .tmp/PLAT13-002/host-probe.mjs > .tmp/PLAT13-002/red/host-probe.json` | list_documents {limit:1}: `hasMore: true`, `nextCursor: null`; forged cursor: page one returned; fingerprints only |
| PLAT13-002 lane (own file, live) — gate step 37 | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts` | exit 0; `Test Files  1 passed (1)`; 4 tests passed against the live host, 0 skipped |
| closed gate, local | `./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts` | exit 1; 4 failed, each naming `set HOLO_DEPLOY_LIVE=1`; 0 ssh children spawned |
| closed gate, CI shape | `env CI=true PLATFORM_IT=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts` | exit 0; exactly 1 passed: `PLAT13-002 device-release-live gate stays closed in CI`; 0 ssh children spawned |
| live verify — gate step 36 | `ssh holocron "cd $(jq -r .releaseTree /Users/justinrich/Projects/holocron/.tmp/PLAT13-002/deploy.json) && /Users/holocron/.bun/bin/bun packages/platform/src/cli/holo.ts deploy:verify --portable --json" | jq -r .ok` | `true` |
| lint + typecheck + boundaries (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/sprint-13/device-release-live.test.ts && pnpm typecheck && pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | only packages/platform/tests/integration/sprint-13/device-release-live.test.ts and .tmp/PLAT13-002/** paths |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The production device release is the mastra suite's recipe (SHELL07-002, PLAT11-003): git-archive staging, deploy:apply and deploy:verify from the packages-layout tree, and fingerprint-only host probes. This task repeats it with a migration set and a paging probe.

## EVIDENCE GATES

- red/ and green/ host probes, the apply and verify logs, and deploy.json under `.tmp/PLAT13-002/`
- The live lane, the local closed-gate run and the CI-shape run, each with captured output
- No stub, no mock, no skipped test, no fake success, no key value anywhere in the diff or the evidence

## REVIEW CRITERIA

- Every AC proven against the real host, with its negative control demonstrably failing the stated way (the RED probe IS the negative control for AC-3 and AC-4)
- deploy.json's rollbackCommand is runnable as written and names a tree whose image lock carries previousRevision
- The migration set and its duplicate preflight were recorded BEFORE deployedAt
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: PLAT13-001
- Blocks: EDGE13-001

## CODING STANDARDS

- packages/platform/AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/.rosetta/docs/mastra/README.md

## NOTES

RIDE-ALONG MIGRATIONS (found at expansion, 2026-09-24): `git diff --name-only 00e7d5951e80 HEAD -- packages/platform/src/db/migrations` lists `0050_fulcrum_contract_generation.sql` and `0051_domain_tier_uniqueness.sql`, the Fulcrum PRD's, landed 2026-09-18 after PLAT11-003's release. Unless another deploy already applied them, this release carries them to production alongside sprint 12's 0052. The brief's 'migration diff will not be empty' covers 0052 only. This task widens the preflight to all three unique indexes (0051 x2, 0052) and records any already applied in migrationsAlreadyApplied. Any OTHER migration file is a stop-and-escalate, never an apply. The operator should know that a web-client task is shipping Fulcrum schema. || SPRINT-12 COUPLING: sprint 12's plan contains no device release, so 0052 reaches production only through this task. If sprint 12 has not landed when wave F starts, this task is BLOCKED, not re-scoped. || PRODUCTION SIZE: 1785 documents and 66 public on 2026-09-18 (PLAT11-003's read-only observation), so first contact does exercise paging. productionTotals records the live values at deploy time. || PLAT11-003's own lane (sprint-11/deploy-live.test.ts) asserts ITS release's label. After this deploy its AC-2 is expected to fail; it is a point-in-time record, not a regression lane, and this task does not edit it. || EVIDENCE PATH: `.tmp/PLAT13-002/` holds host-probe.mjs, red/ and green/ probes, apply/verify logs and deploy.json (step 38 also reads `.verified` from it). || human_test_hook: operator-device-pages-his-real-archive

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "PLAT13-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "production_before": {
   "description": "The real holocron host as it runs at dispatch, re-read then (read-only). The last recorded release is PLAT11-003's `00e7d5951e80439cff7ce985fdc9cf325a6de81b` (2026-09-18). previousRevision is whatever the running label says at dispatch, never this constant.",
   "seed_method": "recorded_external",
   "records": [
    "production Postgres (database holocron) held `1785` documents and `66` public on 2026-09-18 (PLAT11-003's read-only observation)",
    "the running executor predates PLAT13-001, so list_documents answers `nextCursor: null` with `hasMore: true`; this task's RED probe records it before apply"
   ]
  },
  "sprint_merge_sha": {
   "description": "main at dispatch, carrying PLAT13-001's merge and sprint 12's PLAT12-001 migration. Checked with git plumbing only.",
   "seed_method": "cli",
   "records": [
    "`git show <SHA>:packages/platform/src/db/migrations/0052_documents_share_token_unique.sql` exits 0; otherwise STOP, blocked on sprint 12",
    "`git rev-list --count <SHA>..<previousRevision>` prints `0` (pure-forward)",
    "`git diff --name-only 00e7d5951e80 HEAD -- packages/platform/src/db/migrations` at HEAD 91c34a0af lists `0050_fulcrum_contract_generation.sql` and `0051_domain_tier_uniqueness.sql`; 0052 joins once sprint 12 lands"
   ]
  },
  "production_after": {
   "description": "The same host after the release-archive deploy of <SHA>, with .tmp/PLAT13-002/deploy.json on the laptop and <REL>/<SHA>/src on the host.",
   "seed_method": "cli",
   "records": [
    "deploy.json keys: sourceRevision, releaseTree, previousRevision, previousImage, previousReleaseTree, rollbackCommand, pureForwardCount, migrationDiffFiles, migrationsAlreadyApplied, uniqueIndexPreflight, redProbePath, keyFingerprints, productionTotals, verified, deployedAt"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN production_before and sprint_merge_sha WHEN the task reads the running label, runs the pure-forward check and the migration diff against it, runs a read-only duplicate check for every unique index in that diff, captures the RED host probe, and only then deploys THEN deploy.json records a previousRevision equal to the pre-deploy label with an existing previousReleaseTree whose image lock carries it, pureForwardCount 0, migrationDiffFiles drawn only from 0050/0051/0052, 0 duplicate groups for all three unique indexes, and a RED probe (nextCursor null with hasMore true) captured before deployedAt",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-13/device-release-live.test.ts",
   "test_function": "PLAT13-002 AC-1 the rollback target, migration set and unique-index preflight are recorded before deploy:apply",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t \"PLAT13-002 AC-1\"",
   "test_tier": "integration",
   "verification_service": "the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the rollback target is absent or points at a tree whose lock names another revision",
      "the duplicate-token preflight is skipped (a no-op), so the 0052 index fails mid-apply on production data",
      "the RED probe is a static file written after deploy:apply"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_before",
      "action": {
       "actor": "cli_user",
       "steps": [
        "read .tmp/PLAT13-002/deploy.json and red/host-probe.json",
        "ssh holocron: read the previous image lock's sourceRevision",
        "git: pure-forward count and migration diff against previousRevision",
        "ssh holocron read-only psql: duplicate groups for share_token (non-null), domain_tier_versions (mission_id, version), domain_tiers (domain_tier_version_id, registrable_domain)"
       ]
      },
      "end_state": {
       "must_observe": [
        "`previousRevision` equals the pre-deploy label and the previous lock's `sourceRevision`",
        "pure-forward count `0`; every migrationDiffFiles entry is `0050_\u2026`, `0051_\u2026` or `0052_documents_share_token_unique.sql`",
        "uniqueIndexPreflight `0` duplicate groups for each of the `3` indexes",
        "red/host-probe.json `capturedAt` < deploy.json `deployedAt`, recording `nextCursor: null` with `hasMore: true`"
       ],
       "must_not_observe": [
        "an empty previousRevision",
        "a pure-forward count above `0`",
        "a migration file outside the three named ones"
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
   "description": "GIVEN production_after WHEN the test reads the running label, re-runs `/Users/holocron/.bun/bin/bun packages/platform/src/cli/holo.ts deploy:verify --portable --json` from releaseTree over ssh, reads pg_indexes read-only, and compares the red and green probes' key names and web fingerprint THEN the label equals sourceRevision, verify prints ok true and deploy.json records verified true, indexdef equals `CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)`, and the key names and web fingerprint are unchanged with 0 key values written",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-13/device-release-live.test.ts",
   "test_function": "PLAT13-002 AC-2 the host runs the sprint SHA, verifies live, carries the index and kept its keys",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t \"PLAT13-002 AC-2\"",
   "test_tier": "integration",
   "verification_service": "the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the host still runs the previous image while deploy.json claims success",
      "deploy:verify runs a bare `bun` over non-interactive ssh (sprint 11 step 57: command not found) and `verified: true` is hardcoded",
      "the release carried no migration step, so the index is absent"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_after",
      "action": {
       "actor": "cli_user",
       "steps": [
        "ssh holocron: docker inspect the io.holocron.source-revision label",
        "ssh holocron: deploy:verify from releaseTree with the absolute bun path",
        "ssh holocron read-only psql: indexdef of documents_share_token_live_unique",
        "compare red/green `keyNames` and `webKeyFingerprint`; count key values in .tmp/PLAT13-002 (inside the host probe)"
       ]
      },
      "end_state": {
       "must_observe": [
        "label `===` deploy.json `sourceRevision`",
        "verify `\"ok\": true` and deploy.json `verified: true` (gate step 36 prints `true`)",
        "indexdef `===` `CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)`",
        "identical `webKeyFingerprint` before and after, and key-value occurrences `0` with `2` fingerprints present"
       ],
       "must_not_observe": [
        "a label equal to `previousRevision`",
        "an empty indexdef",
        "a changed web fingerprint or a key value in any evidence file"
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
   "description": "GIVEN production_after, whose Postgres held 1785 documents and 66 public on 2026-09-18 WHEN the host probe calls list_documents with the web key: {limit:1}, then {limit:1, cursor}; then walks {limit:50, filters:{isPublic:true}} to exhaustion; and reads the counts with read-only psql THEN page 1 carries hasMore true and a non-empty nextCursor, page 2's first id differs from page 1's with the same totalCount equal to psql's count, the Shared walk returns psql's public count with no repeat, and productionTotals {all, public} equal those counts",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-13/device-release-live.test.ts",
   "test_function": "PLAT13-002 AC-3 production list_documents pages the operator's real archive",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t \"PLAT13-002 AC-3\"",
   "test_tier": "integration",
   "verification_service": "the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the host still runs the old executor: nextCursor `null` with hasMore true, and the Shared walk stops at 50",
      "the cursor is ignored (a no-op), so page 2 repeats page 1's id",
      "productionTotals is a static copy of the 2026-09-18 figures, not the live totalCount"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_after",
      "action": {
       "actor": "cli_user",
       "steps": [
        "ssh holocron with .tmp/PLAT13-002/host-probe.mjs on stdin: list_documents {limit:1}, then {limit:1, cursor}",
        "walk list_documents {limit:50, filters:{isPublic:true}} by nextCursor (hard stop at 100 pages)",
        "read-only psql: `select count(*), count(*) filter (where is_public) from documents`"
       ]
      },
      "end_state": {
       "must_observe": [
        "page 1 `hasMore: true` with a non-empty `nextCursor`",
        "page 2's first id `!==` page 1's and both `totalCount` equal psql's count(*) (`1785` or more on the 2026-09-18 figures)",
        "the Shared walk's distinct ids equal psql's public count (`66` on the 2026-09-18 figures) with no repeat",
        "deploy.json `productionTotals` equal those live counts"
       ],
       "must_not_observe": [
        "`nextCursor: null` on page 1 while hasMore is true",
        "a Shared walk that stops at `50` ids",
        "an empty productionTotals"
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
   "description": "GIVEN production_after WHEN the host probe calls list_documents {limit:1} with cursor `not-a-cursor` and with the empty string under the web key THEN both return isError true whose text parses to code `INVALID_ARGUMENT` with message exactly `INVALID_ARGUMENT: cursor is not a list_documents cursor`, and no rows",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-13/device-release-live.test.ts",
   "test_function": "PLAT13-002 AC-4 a forged or empty cursor is refused on production with INVALID_ARGUMENT",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t \"PLAT13-002 AC-4\"",
   "test_tier": "integration",
   "verification_service": "the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real holocron host over ssh: container label, live deploy:verify, production /mcp under the web key, read-only psql (database holocron); fingerprints only",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the host runs the old executor, which returns page one for any cursor (a silent no-op)",
      "the empty string is treated as no cursor",
      "the message echoes the cursor or a production Postgres diagnostic"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_after",
      "action": {
       "actor": "cli_user",
       "steps": [
        "host probe: list_documents {limit:1, cursor:'not-a-cursor'}",
        "host probe: list_documents {limit:1, cursor:''}"
       ]
      },
      "end_state": {
       "must_observe": [
        "both `isError: true`",
        "both texts parse to `code === 'INVALID_ARGUMENT'`",
        "both messages exactly `INVALID_ARGUMENT: cursor is not a list_documents cursor`"
       ],
       "must_not_observe": [
        "isError absent with `1` document",
        "a message containing `not-a-cursor`",
        "an empty error text (no `code` key)"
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
   "description": "deploy.json previousRevision equals the container label read before deploy:apply.",
   "maps_to_ac": "AC-1",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t \"PLAT13-002 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "uniqueIndexPreflight records 0 duplicate groups for each of the 3 unique indexes.",
   "maps_to_ac": "AC-1",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t \"PLAT13-002 AC-1\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "deploy:verify run with /Users/holocron/.bun/bin/bun from releaseTree prints ok true.",
   "maps_to_ac": "AC-2",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t \"PLAT13-002 AC-2\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "documents_share_token_live_unique's indexdef on production equals sprint 12's gate step 5 line.",
   "maps_to_ac": "AC-2",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t \"PLAT13-002 AC-2\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "Production list_documents returns a non-empty nextCursor when hasMore is true.",
   "maps_to_ac": "AC-3",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t \"PLAT13-002 AC-3\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Production list_documents returns code INVALID_ARGUMENT when the cursor is `not-a-cursor`.",
   "maps_to_ac": "AC-4",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts -t \"PLAT13-002 AC-4\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "PLAT13-002",
  "commit_sha": "6e5c4182eee167163d38566d5befd1078b5e7d42",
  "done": "Shipped main at dispatch (199515f3b, carrying PLAT13-001's keyset cursor, sprint 12's 0052 share-token index, and the Fulcrum 0050/0051 ride-alongs) to the production holocron host through the release-archive pipeline: RED probe captured the old executor answering hasMore true with nextCursor null before apply, preflights (pure-forward 0, migration diff exactly 0050/0051/0052, 0 duplicate groups for all three unique indexes) were recorded in .tmp/PLAT13-002/deploy.json before deployedAt, the release was staged via git archive to releases/199515f3b…/src and stageExactRelease (image bc518bf7), deploy:apply recreated the services and boot ran db:migrate applying 0050-0052, deploy:verify --portable printed ok true (15/15 dimensions), and the live lane packages/platform/tests/integration/sprint-13/device-release-live.test.ts passed 4/4 against the real host (paging with 1798 documents, Shared walk 66 distinct/0 repeats, INVALID_ARGUMENT refusals for 'not-a-cursor' and '', byte-exact indexdef, unchanged fingerprints, 0 key values in 14 evidence files).",
  "deviations": [
    "deploy.json's rollbackCommand adds `export PATH=/usr/local/bin:$PATH` where PLAT11-003's recorded shape omits it, because the first apply attempt was refused with the docker spawn failing (exit null) over non-interactive ssh and the review criterion requires the command to be runnable as written.",
    "deploy.json records migrationDiffFiles as bare file names (0050_…, 0051_…, 0052_documents_share_token_unique.sql) while the lane compares basenames of git's repo-relative diff paths (device-release-live.test.ts AC-1), since the task names the three files without directories.",
    "deploy:apply ran twice: the first attempt exited 1 with the named PATH refusal and was retried with the export; the refusal is preserved in .tmp/PLAT13-002/cycle-1/green/apply.stderr.log's predecessor run and the successful apply is in apply.json."
  ],
  "concerns": [
    "deploy.json's verified and productionTotals keys are written back by the lane on every live run (device-release-live.test.ts AC-2/AC-3 via updateDeployJson), so a lane re-run weeks later silently refreshes productionTotals away from 'at deploy time'; idempotent today, drift-prone if read as a deploy-time record.",
    "PLAT11-003's lane (packages/platform/tests/integration/sprint-11/deploy-live.test.ts) will now fail its AC-2 container-label assertion on any full integration-lane run; the task NOTES declared it a point-in-time record but nothing marks it skip-by-design for future sweepers.",
    "The green probe's Shared walk hard-stops at 100 pages (host-probe.mjs), so once public documents exceed 5000 the walk stops at the cap rather than exhaustion; AC-3 would still pass distinct-vs-psql but 'to exhaustion' would quietly stop holding.",
    "The apply is a cold recreate of every platform service — the ~1-minute MCP blip was real and unannounced to live clients; the next device release should keep being scheduled, never incidental."
  ],
  "findings": [
    "deploy:apply and deploy:verify spawn docker and fail with a refused/spawn-null error when run over BatchMode ssh unless `export PATH=/usr/local/bin:$PATH` is set first; PLAT11-003's task file and deploy.json recorded a rollbackCommand without that export, so the sprint-11 recipe was not runnable as written (the stage.sh header comment in the previous release tree already knew this).",
    "`git archive SHA | ssh host 'cat > src.tar && tar -xzf - -C src'` silently produces an empty tree because cat consumes stdin to EOF before tar reads it; the working form is two ssh calls (write src.tar, then extract from src.tar) — I hit this and lost the first extraction.",
    "Production drifted from the fixture: documents grew 1785 to 1798 between 2026-09-18 and deploy day while public stayed 66, so evidence asserting exact 1785 would have been wrong (the probe records live counts and AC-3's '1785 or more' held).",
    "drizzle_migrations.hash stores migration file names and topped out at 0049 pre-deploy, and pg_indexes showed none of the three unique indexes existed, so 0050-0052 were genuinely never applied to production despite landing on main 2026-09-18 — the ride-along risk in the task NOTES was real, not hypothetical.",
    "The dispatch brief said the worktree's root node_modules 'may show untracked'; it did not exist at all, so pnpm install was a prerequisite for every verify command in this worktree.",
    "With a warm docker layer cache the stageExactRelease build finished in under 90 seconds; the operator-visible cost of a device release is the recreate blip, not the build."
  ],
  "scope_impact": [
    {
      "target": "TASK-PLAT11-003",
      "found": "Its recorded rollbackCommand (mirrored into .tmp/PLAT13-002/deploy.json's predecessor shape) omits the PATH export that deploy:apply needs over non-interactive ssh, so the recorded rollback is not runnable as written over BatchMode ssh.",
      "change": "When the sprint-11 lane or its deploy.json is next touched, add `export PATH=/usr/local/bin:$PATH` inside the ssh command of rollbackCommand (PLAT13-002's deploy.json already carries the corrected form)."
    },
    {
      "target": "ROADMAP",
      "found": "Sprint 13's device release is the production cut-over for PLAT13-001 and PLAT12-001; production list_documents now pages (1798 documents, 66 public) and the share-token index exists, so gate steps 36, 37, 38 and 41 have their device-side preconditions met.",
      "change": "Record in the roadmap/sprint closeout that EDGE13-001 (deviceReleaseObserved) and first contact (productionTotals {all:1798, public:66}, releaseTree in .tmp/PLAT13-002/deploy.json) can proceed, and that PLAT11-003's lane is expected red on its label assertion from this point."
    }
  ],
  "feedback": [
    "The DESIGN/CODE PATTERN recipe line for deploy:apply should state the PATH export explicitly (as the sprint-11 stage.sh comment does); the task only said 'with the host .env sourced and HOLO_SECRETS_PATH', and the omission cost one refused apply.",
    "Gate-step-36's command reads deploy.json from the main checkout (/Users/justinrich/Projects/holocron/.tmp/PLAT13-002/deploy.json), which only exists there after the merge — fine for the orchestrator, but a pre-merge implementer must read the worktree copy; one clause saying which copy applies when would remove the ambiguity.",
    "The verify commands were accurate: every vitest -t filter matched the recorded test-function names byte-for-byte, including the AC-3 ASCII apostrophe, and the closed-gate/CI-shape expectations (4 failed with refusals; exactly 1 passed) held on the first run.",
    "The fixture's 'previousRevision is whatever the running label says at dispatch, never this constant' proved correct and load-bearing — the label, the previous lock, and the pure-forward check all had to agree before apply, and that triangulation is worth keeping in every future device-release task."
  ]
}
```
