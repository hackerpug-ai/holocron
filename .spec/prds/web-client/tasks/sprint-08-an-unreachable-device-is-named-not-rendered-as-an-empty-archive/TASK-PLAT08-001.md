# TASK: PLAT08-001 — seed:e2e grows a real --no-documents mode: 0 documents, 0 document_assets, everything else per v19

> **Sprint:** [sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive](./SPRINT.md)
> **AGENT:** planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> Status: ✅ Completed

Commit: cd1e534f825346f6d868ece479e242c4da76f358
> **POINTS:** 2 · **TYPE:** INFRA · **WAVE:** A · **STATUS:** Backlog · **PRIORITY:** P1
> **PROPOSED-BY:** mastra-planner · **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no
> (validated: validate_scenario.py — zero CRITICAL/HIGH; flow closure — owned/verified)

## BACKGROUND

The sprint-08 empty-boot story (SHELL08-003's E2E_SEED_MODE=empty harness lane) needs a seeded world with NO documents: the origin boots against conversations/feed/subscriptions while every document surface is empty, testable without hand-deleting rows. Today `holo seed:e2e` always seeds the full v19 corpus (19 documents, 6 document_assets, 3 figure file_objects, 1 citations row) — there is no lever. This task adds `--no-documents` to the CLI and a `noDocuments` option to seedE2eDatabase (packages/platform/src/db/seed-e2e.ts): the document world (figureAssets block ~1176-1214, the 17-category loop ~1220-1277, explicit documents 18/19 ~1289-1373, both document_assets attach blocks ~1375-1397) is skipped; the truncate/cleanup path, conversations, messages, feed_items, creator_profiles, subscription_sources/content, research, assimilation, improvements and whats_new all still run. One schema fact drives the design: migration 0038 added genuine FKs — subscription_content.document_id → documents(id) and research_sessions.document_id → documents(id), both ON DELETE SET NULL — and the v19 seed writes document_id = docId(1..4) into subscription_content and docId(5) into the saved research session. With documents=0 those inserts would violate the FKs, so empty mode NULLs exactly those document_id values (the same semantics ON DELETE SET NULL already expresses) while keeping the row counts at 4 and 3. The default invocation must not move one byte: every earlier lane and the harness EXPECTED_SEED (19/6) pin the no-flag report, and E2E_SEED_VERSION stays 19 — a mode flag is not a content revision.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: PRIVATE DATABASE_URL only, never shared holocron_nonprod: the seed's --reset truncates the seed-owned table closure and holocron_nonprod is shared with Fulcrum's mission runtime (2026-09 shared-DB seed collision). The test lane creates a throwaway database in the holocron_test* allowlist band (assertSeedTargetAllowed, seed.ts) via the admin connection — exactly the SEEDFIX pattern already in this test file — and drops it on teardown.
- MUST: The default-pin is load-bearing: the no-flag invocation must produce the byte-identical v19 report (19 documents / 6 document_assets / 5 conversations / 10 messages / 5 feed_items / 4+4 subscriptions / 3+5 research / 3 assimilation / 1 whats_new / 17 categories, same seed_fingerprint). Every earlier lane and scripts/lib/e2e-web/harness.mjs's EXPECTED_SEED depend on it.
- MUST: Measured, never hardcoded: the report's documents / document_assets / categories values come from SQL counts over the seeded database in BOTH modes (default reproduces 19/6/17 exactly, so the bytes do not move), never from a constant flipped by the flag.
- MUST: No E2E_SEED_VERSION bump: the export stays 19 and the report carries it in both modes. A mode lever is not a seed-content revision.
- MUST: The truncate + PLAT-002 orphan-blob cleanup still runs under --reset in empty mode — reversibility is real (a follow-up full re-seed restores 19/6 through the same entrypoint), not a report trick.
- MUST: The E2E_SEED_MODE harness threading is SHELL08-003's half, not this task's: do not touch scripts/lib/e2e-web/** or scripts/e2e-web.mjs. GREEN here is the CLI flag plus its real-service test.

—

—

**Guardrail always-list:**
- Empty mode skips ONLY the document world: figureAssets, the 17-loop, documents 18/19 (+ the citations row), and both document_assets attach blocks. Conversations, messages, feed_items, creator_profiles, subscriptions, research, assimilation, improvements, whats_new all still seed.
- The two document_id references that would dangle (subscription_content rows, the saved research session) are NULLed in empty mode — same semantics as their ON DELETE SET NULL FKs — never left pointing at nothing, never dropped.
- documents / document_assets / categories in the report come from SQL counts in both modes (default reproduces 19/6/17 byte-identically).
- The FK-closure TRUNCATE and the PLAT-002 orphan-blob cleanup still run under --reset in empty mode.
- E2E_SEED_VERSION stays 19; seed_version reports 19 in both modes; the empty mode's seed_fingerprint legitimately differs from the full mode's.
- Tests target a private holocron_test* database created/dropped per run (SEEDFIX pattern) with a private HOLO_BLOB_ROOT — never shared holocron_nonprod.
**Ask-first:** - Any change to the default-path report shape, fingerprint inputs, or E2E_SEED_VERSION.
- Any edit under scripts/lib/e2e-web/** or scripts/e2e-web.mjs (the E2E_SEED_MODE threading is SHELL08-003's half).
- Any new dependency in packages/platform/package.json.
- Seeding document-shaped placeholder rows (e.g., a single stub document) instead of a true zero-document world.

## SPECIFICATION

**Objective:** 

**Success state:** ['AC-1..AC-4 pass with their VERIFY commands run against a private Postgres database', 'PLATFORM_IT=1 full-file run of seed-e2e.test.ts exits 0 (pre-existing blocks unbroken)', 'pnpm --filter platform typecheck clean', 'git diff --name-only shows only the three write_allowed paths', 'grep confirms E2E_SEED_VERSION is still 19 in seed-e2e.ts and no file under scripts/lib/e2e-web/ changed']

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1

**GIVEN**   
**WHEN**   
GIVEN a private holocron_test* Postgres database WHEN `holo seed:e2e --reset --no-documents --json` runs as a real Bun subprocess THEN it exits 0 with ok:true and reports measured "documents": 0 and "document_assets": 0, confirmed by psql counts of 0 against documents, document_assets, file_objects and citations — the zeros are measured from the seeded DB, never flipped constants.

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/platform/src/cli/__tests__/seed-e2e.test.ts` |
| Test function | `PLAT08-001 AC-1: --no-documents reports measured documents:0 and document_assets:0 with ok:true` |
| Tier | `integration` |
| Verification service | `the real holo CLI as a Bun subprocess (runHolo) against a real throwaway Postgres database in the holocron_test* band, with counts re-measured via real psql subprocesses — PLATFORM_IT=1 selects the itLive lane` |
| Verify | `PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT08-001 AC-1"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: real holo CLI subprocess + real Postgres + real psql count queries
- **negative control** — would fail if: - the counts are HARDCODED — the flag flips report constants while the rows persist, so the psql re-measure answers 19/6 against a report claiming 0/0
- the document loop is merely trimmed but the out-of-loop fixtures (share-e2e-long, share-e2e-revoked) still INSERT, so psql documents > 0 while the loop-driven report says 0 — a HALF-SEEDED fixture
- the mode is a STUB that skips the truncate too, so documents rows from a prior full seed SURVIVE the empty reset
- the report is a STATIC replay or the postgres client MOCKED, so the zeros pass without the CLI ever executing against the database
- the flag is not wired into holo.ts's parser, so the CLI answers `unknown flag: --no-documents` exit 2 (the pre-task state)
- **evidence**: stdout (capture required: True)
- **case 1** — start `private_cluster`: cli_user → - create the throwaway database via the admin connection (SEEDFIX drop/create pattern) with a private HOLO_BLOB_ROOT
- run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --no-documents --json` with DATABASE_URL pointing at it and HOLO_ALLOW_PROD_SEED unset
- parse the JSON report; re-measure via psql: count(*) from documents, document_assets, file_objects, citations
  - must_observe:   * exit status `0`; `"ok": true` in the parsed report
  * `"documents": 0` and `"document_assets": 0` as JSON literals in stdout (the gate-step-3 grep shape)
  * psql `count(*) FROM documents` = 0; `FROM document_assets` = 0; `FROM file_objects` = 0; `FROM citations` = 0
  * `"seed_version": 19` — the mode does not bump the version
  - must_not_observe:   * `unknown flag: --no-documents` or exit `2` (unwired parser)
  * any documents/document_assets/file_objects/citations row surviving the empty reset (truncate skipped — the reversibility killer)
  * a report claiming 0 while psql answers a nonzero count (hardcoded-count signature)
  * `"ok": false` or FK-violation errors in the report's errors[]

</details>

### AC-2

**GIVEN**   
**WHEN**   
GIVEN the same private cluster seeded with --no-documents WHEN the non-document world is measured THEN every v19 count survives exactly: conversations 5, messages 10, feed_items 5, subscription_sources 4, subscription_content 4, research_sessions 3, research_iterations 5, assimilation_sessions 3, whats_new_reports 1 — with subscription_content.document_id NULL on all 4 rows and the saved research session's document_id NULL, respecting the migration-0038 FKs instead of dropping rows.

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/platform/src/cli/__tests__/seed-e2e.test.ts` |
| Test function | `PLAT08-001 AC-2: the non-document world survives exactly as v19` |
| Tier | `integration` |
| Verification service | `the real holo CLI subprocess against the real private Postgres database; every count re-measured via psql, the NULL references read via psql` |
| Verify | `PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT08-001 AC-2"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: real CLI + real Postgres + psql count/NULL queries
- **negative control** — would fail if: - empty mode skips the out-of-loop fixtures too — feed_items, subscriptions, research or assimilation counts fall below their v19 values (a HALF-SEEDED fixture: only the chat world survives)
- the document_id references are left pointed at nonexistent documents, so the inserts die on the subscription_content_document_id_fkey / research_sessions_document_id_fkey constraints and the report answers ok:false with counts 0
- the rows are dropped instead of NULL-referenced, so subscription_content < 4 or research_sessions < 3 — the task's own 'everything else per v19' contract broken
- the counts are asserted from the report alone (a MOCKED/STATIC oracle) rather than re-measured from the seeded database
- **evidence**: stdout (capture required: True)
- **case 1** — start `seeded_empty`: cli_user → - read the parsed --no-documents report fields for every non-document count
- re-measure each via psql: conversations, chat_messages, feed_items, subscription_sources, subscription_content, research_sessions, research_iterations, assimilation_sessions, whats_new_reports, improvement_requests, creator_profiles
- psql: SELECT count(*) FROM subscription_content WHERE document_id IS NOT NULL; and the saved research session's document_id
  - must_observe:   * conversations `5`; messages `10`; feed_items `5`; subscription_sources `4`; subscription_content `4`; research_sessions `3`; research_iterations `5`; assimilation_sessions `3`; whats_new_reports `1` — report and psql agreeing on every field
  * psql subscription_content rows with document_id IS NOT NULL = `0` (all four NULLed)
  * the 'E2E Saved Research' session's document_id IS NULL while its row is still one of the 3
  * distinct document categories = `0` (measured — no documents means no categories)
  - must_not_observe:   * any non-document count below its v19 literal (dropped fixtures)
  * a non-NULL document_id in subscription_content or research_sessions pointing at a documents row that does not exist (FK-violation signature)
  * errors[] carrying an FK violation caught-and-swallowed into ok:true
  * any document-world row at all — `0` documents rows is this fixture's start signature (`"documents": 0`), so any documents, document_assets, file_objects or citations row present while the non-document counts are being asserted IS document-world leakage into the supposedly empty world (the same nonzero-count failure AC-1 guards at seed time, caught here if it appears at measurement time)

</details>

### AC-3

**GIVEN**   
**WHEN**   
GIVEN the private cluster WHEN the sequence full seed → empty seed → full re-seed runs through the SAME `holo seed:e2e` entrypoint THEN the final full seed reports and measures documents 19 / document_assets 6, the circulating corpus is intact (13 grammar-valid tokens, 6 share-e2e% tokens), and the two full-run seed_fingerprints are identical — the lever is reversible, not one-way.

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/platform/src/cli/__tests__/seed-e2e.test.ts` |
| Test function | `PLAT08-001 AC-3: a follow-up full re-seed restores 19/6 through the same entrypoint` |
| Tier | `integration` |
| Verification service | `three real CLI subprocess runs against the real private Postgres database, psql re-measurement between runs` |
| Verify | `PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT08-001 AC-3"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: real CLI sequence + real Postgres + psql
- **negative control** — would fail if: - the empty mode leaves the database unable to re-seed (a skipped truncate that desynchronizes state, or orphaned file_objects blocking the figure upserts), so the final full seed reports fewer than 19/6
- the mode is a one-way destructive path — documents stuck at `0` after the follow-up full seed
- the re-seeded corpus is HALF-SEEDED: the loop returns but the share-e2e% reader fixtures or the figures assets do not (grammar-valid count < 13, share-e2e% < 6, document_assets < 6)
- the fingerprint comparison is faked by reusing one run's parsed report for both assertions (a STATIC oracle) instead of two real subprocess runs
- **evidence**: stdout (capture required: True)
- **case 1** — start `private_cluster`: cli_user → - run 1: seed:e2e --reset --json (capture report + fingerprint)
- run 2: seed:e2e --reset --no-documents --json (verify 0/0 via psql)
- run 3: seed:e2e --reset --json again (capture report + fingerprint)
- psql: documents and document_assets counts; the grammar-regex token count; the share-e2e% prefix count (PLAT-014 patterns)
  - must_observe:   * run 3 reports `"documents": 19` and `"document_assets": 6`, psql agreeing
  * grammar-valid token count `13`; share-e2e% prefix count `6` (the v19 corpus fully restored, revoked token included)
  * run 1 and run 3 seed_fingerprints are identical nonempty strings
  * run 3 `"ok": true` with an empty errors[]
  - must_not_observe:   * documents or document_assets stuck below 19/6 after run 3
  * a fingerprint mismatch between the two FULL runs (mode leakage into the default path)
  * figure-asset upsert failures in run 3's errors[] (orphaned file_objects from the empty reset blocking the reseed)

</details>

### AC-4

**GIVEN**   
**WHEN**   
GIVEN the private cluster WHEN `holo seed:e2e --reset --json` runs with NO mode flag THEN the report is byte-identical to v19: documents 19, document_assets 6, conversations 5, messages 10, feed_items 5, subscription_sources 4, subscription_content 4, research_sessions 3, research_iterations 5, assimilation_sessions 3, whats_new_reports 1, categories 17, seed_version 19 === the E2E_SEED_VERSION export, fingerprint stable across two consecutive default runs, and the harness EXPECTED_SEED read from scripts/lib/e2e-web/harness.mjs (READ-ONLY) still pins 19/6.

| Field | Value |
|---|---|
| Primary | `False` |
| Test file | `packages/platform/src/cli/__tests__/seed-e2e.test.ts` |
| Test function | `PLAT08-001 AC-4: the default invocation stays byte-identical to the v19 report` |
| Tier | `integration` |
| Verification service | `two real default CLI subprocess runs against the real private Postgres database; the harness oracle read from disk at run time (never a hardcoded copy); E2E_SEED_VERSION imported from the seed module` |
| Verify | `PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT08-001 AC-4"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: visible · **topology**: single-node · **service**: real CLI runs + on-disk harness oracle read + module export comparison
- **negative control** — would fail if: - the refactor drifts the default path — any report field or the seed_fingerprint changes versus v19 (every earlier lane and the harness EXPECTED_SEED depend on the no-flag bytes)
- E2E_SEED_VERSION is bumped to 20 (a mode lever is not a content revision; the report must keep answering 19 in both modes)
- the measured-counts refactor substitutes a wrong constant — measured documents/categories disagree with 19/17 in the default run
- the default report is asserted from a STATIC captured JSON instead of a fresh real subprocess run against the reseeded database
- **evidence**: stdout (capture required: True)
- **case 1** — start `private_cluster`: cli_user → - run `seed:e2e --reset --json` twice; parse both reports
- read scripts/lib/e2e-web/harness.mjs from disk and extract the EXPECTED_SEED literal (the PLAT-014 AC-4 regex pattern — READ-ONLY, the file is write_prohibited)
- import E2E_SEED_VERSION from the seed module and compare
  - must_observe:   * both default reports carry the exact v19 literals: documents `19`, document_assets `6`, conversations `5`, messages `10`, feed_items `5`, subscription_sources `4`, subscription_content `4`, research_sessions `3`, research_iterations `5`, assimilation_sessions `3`, whats_new_reports `1`, categories `17`
  * `"seed_version": 19` and 19 === E2E_SEED_VERSION (module export, never a test-local constant)
  * run1.seed_fingerprint === run2.seed_fingerprint — literal string equality on the two independently parsed reports: both nonempty, each exactly `32` hex chars (fingerprint() is a sha256 hex slice(0,32), seed-e2e.ts:710-712), byte-equal with no normalization; never one object reused for both assertions
  * harness EXPECTED_SEED parsed from disk = documents `19` / document_assets `6`
  - must_not_observe:   * seed_version `20` or any E2E_SEED_VERSION edit in the diff
  * any count differing from its v19 literal — e.g. `"documents": 18` or `"document_assets": 5` (a drifted or half-seeded default path)
  * a fingerprint mismatch between the two default runs (mode leakage into the default path)
  * any write to scripts/lib/e2e-web/harness.mjs or scripts/e2e-web.mjs (SHELL08-003's surface)

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|---|---|---|---|
| TC-1 | Gate-step-3 shape as a direct CLI grep on a fresh private database: the real command's stdout contains "documents": 0 and "document_assets": 0, and psql confirms 0 rows — reproducible outside vitest. | AC-1 | `PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT08-001 TC-1"` |
| TC-2 | The empty reset truncates for real: after a full seed, the empty seed leaves 0 rows in documents, document_assets, file_objects AND citations (not merely a report that says zero). | AC-1 | `PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT08-001 TC-2"` |
| TC-3 | The migration-0038 FK references are NULLed, not dangled and not dropped: subscription_content.document_id IS NULL on all 4 rows and the saved research session's document_id IS NULL, while both tables keep their v19 counts. | AC-2 | `PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT08-001 TC-3"` |
| TC-4 | The extended seed-e2e.test.ts passes IN FULL (every pre-existing PLAT-001/002/005/011/012/014 and FIX-* block still green): exit 0, 0 failed — supersedes means extend, never shrink. | AC-4 | `PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts` |

## READING LIST (canonical pattern first)

- `packages/platform/src/db/seed-e2e.ts`  — PRIMARY PATTERN: The document world this task gates: the figureAssets block (~1176-1214, PLAT-002 blobs + upsertFileObject), the 17-category loop (~1220-1277), the out-of-loop fixtures documents 18/19 (~1289-1373, including the one citations row), both document_assets attach blocks (~1375-1397), and the MEASURED documentAssetsCount (~1402-1405 — the pattern documents/categories must copy). Also the reset path: priorFigureBlobHashes capture + FK-closure TRUNCATE (~966-1056) which must still run in empty mode, the fingerprint inputs (~1677-1698), and the return shape (~1700-1720). E2E_SEED_VERSION at line 93 stays 19.
- `packages/platform/src/cli/holo.ts`  — CLI WIRING: case 'seed:e2e' (~4992-5034: the seedE2eDatabase call + JSON/text report serializers — the --no-documents thread point, and where documents/document_assets/categories flow through unchanged); the --reset flag branch (~1296-1297) as the exact shape the new --no-documents branch copies; the CliArgs defaults object (~765+) needing one new boolean field; the help text (~607) needing one line; exitUnknownFlag (~752-762) — the pre-task RED is `unknown flag: --no-documents` exit 2.
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts`  — TEST PATTERN TO EXTEND: The gating convention (line 36: `const itLive = PLATFORM_IT ? it : it.skip` — run under PLATFORM_IT=1); the SEEDFIX private-database pattern (~406-460: admin URL, dropAndCreate/drop with pg_terminate_backend, holocron_test* band) your lane copies; the seedE2eResetJson helper (~233-240); psqlScalar/psqlCount re-measurement helpers; PLAT-014's grammar-regex and share-e2e% count assertions (AC-3 reuses); PLAT-014 AC-4's read-EXPECTED_SEED-from-disk regex (AC-4 reuses, READ-ONLY).
- `packages/platform/src/db/migrations/0038_domain_referential_fks.sql`  — THE FK FACT: subscription_content_document_id_fkey (~1187-1195) and research_sessions_document_id_fkey (~967-982), both FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE SET NULL — why empty mode must NULL the seeded document_id values (docId(1..4) in subscription_content, docId(5) on the saved research session) rather than leave them pointing at zero documents or drop the rows.
- `packages/platform/src/db/seed.ts`  — GUARD: assertSeedTargetAllowed — the database-name allowlist (holocron_nonprod | holocron_test band) the private cluster's name must satisfy; also the production-refusal guard the empty mode must inherit unchanged.

## GUARDRAILS

**WRITE-ALLOWED:**
- packages/platform/src/db/seed-e2e.ts
- packages/platform/src/cli/holo.ts
- packages/platform/src/cli/__tests__/seed-e2e.test.ts

**WRITE-PROHIBITED:**
- scripts/lib/e2e-web/**
- scripts/e2e-web.mjs
- packages/web/**
- packages/platform/src/http/**

**SUPERSEDES:** - packages/platform/src/cli/__tests__/seed-e2e.test.ts

## CODE PATTERN (from boundary contracts)

**Pattern:** 

**Source:** 

**Anti-pattern:** 

**References:** —

## AGENT INSTRUCTIONS (TDD Flow)

- READ the five reading-list files end to end before editing (INFRA discipline; TDD_MODE skipped but the negative-control discipline still applies).
- EXTEND seed-e2e.test.ts FIRST with the PLAT08-001 AC-1..AC-4 + TC-1..TC-3 describe blocks on a private holocron_test* database (drop/create via the admin connection, teardown drop, private HOLO_BLOB_ROOT, itLive gating). Watch them FAIL against the unflagged CLI — the start signature is `unknown flag: --no-documents` exit 2 — and record that output.
- IMPLEMENT seed-e2e.ts: add `noDocuments?: boolean` to seedE2eDatabase's options; gate the four document sections on it; NULL the subscription_content document_id values and the saved research session's documentId in empty mode; derive report + fingerprint documents/document_assets/categories from measured SQL counts in both modes; leave E2E_SEED_VERSION at 19.
- IMPLEMENT holo.ts: one CliArgs boolean field, one `--no-documents` branch beside the --reset branch (~1296), one help line, and thread it into the seedE2eDatabase call in case 'seed:e2e' (~4994).
- RUN each AC/TC VERIFY command with PLATFORM_IT=1 and a reachable local Postgres; record real stdout.
- RUN the full-file command (TC-4) to prove no pre-existing block broke.
- CONFIRM scope: git diff --name-only shows only the three write_allowed paths; grep E2E_SEED_VERSION is 19; scripts/lib/e2e-web/ untouched.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

1. **step 1** — `Run AC-1 VERIFY; expect exit 0 (the private-DB lane creates and drops its own database).`
   - Expected: 
1. **step 2** — `Run AC-2, AC-3, AC-4 VERIFYs; expect exit 0 each.`
   - Expected: 
1. **step 3** — `Run TC-4 full-file; expect exit 0, 0 failed.`
   - Expected: 
1. **step 4** — `Run pnpm --filter platform typecheck; expect exit 0.`
   - Expected: 
1. **step 5** — `git diff --name-only — only the three write_allowed paths; grep -n 'E2E_SEED_VERSION =' packages/platform/src/db/seed-e2e.ts still answers 19; git status shows no change under scripts/lib/e2e-web/ or scripts/e2e-web.mjs.`
   - Expected: 

## AGENT ASSIGNMENT

- **planner**: `mastra-planner`
- **implementer**: `mastra-implementer` — 
- **reviewer**: `mastra-reviewer`

## REVIEW CRITERIA

**Must pass:**
- Empty mode is a true zero-document world: no documents, document_assets, file_objects or citations rows — measured via psql, not asserted from the report.
- The non-document world survives at exact v19 counts with the two document_id references NULLed (FK-respecting), not dropped or dangled.
- The default path is byte-identical: same report fields, same fingerprint across runs, seed_version 19 === E2E_SEED_VERSION, harness EXPECTED_SEED untouched at 19/6.
- Reversibility proven by a real full → empty → full sequence through the same entrypoint.
- SCOPE respected: git diff --name-only within the three write_allowed paths; nothing under scripts/lib/e2e-web/, scripts/e2e-web.mjs, packages/web/ or packages/platform/src/http/.

**Should verify:**
- The measured-counts refactor genuinely reproduces 19/6/17 in default mode (not a second constant that happens to match).
- The empty mode's seed_fingerprint inputs reflect the empty world (documents 0, no figure_asset_hashes) so harnesses can detect the mode from the fingerprint.
- The priorFigureBlobHashes cleanup behaves correctly in empty mode: prior figure blobs from an earlier full seed are deleted only when no file_objects row references them.
- No new nonprod-DB resets were introduced by the PLAT08-001 lane (the file's pre-existing lanes are the status quo, unchanged by this diff).

## DEPENDENCIES

- **depends_on**: —
- **blocks**: ['SHELL08-003']

## NOTES

- Merge ruling (promotion): the harness-side E2E_SEED_MODE threading is SHELL08-003's half. This task's GREEN is the CLI flag plus its real-service test; gate steps 3 and 4 consume it through SHELL08-003.
- Locked flows: both sprint-08 flows are owned by SHELL08-004 — every AC here is SUPPORTING (primary:false, flow_ref:null); the seed lever has no flow of its own.
- Design decision worth naming at review: 'exactly as v19' is interpreted as exact COUNTS plus FK-respecting NULL references, because migration 0038 makes byte-identical document_id values impossible with zero documents. Five values change shape (4 subscription_content.document_id + 1 research_sessions.document_id → NULL); every count and every other column is unchanged.
- Known pre-existing behavior, unchanged by this task: the file's older lanes (PLAT-001 etc.) reset shared holocron_nonprod by design and the full-file TC-4 run therefore touches it — the PLAT08-001 lane itself adds no new shared-DB resets.
- messages literal is 10 (3 conversations x 2 + the Alpha prefix pair 2 + Streaming 2) — deterministic, so AC-2 pins ===10 rather than the older blocks' >=3.
- categories in the report becomes the measured distinct-category count in both modes (17 default — byte-identical; 0 empty), one code path, no mode branch in the report shape.

**Evidence gates:**
- Gate 1: Scenario un-fakeable — every AC scenario carries measured-psql must_observe literals and negative controls naming HARDCODED / HALF-SEEDED / STUB / MOCKED / STATIC explicitly; the pre-task RED (unknown-flag exit 2) was recorded before green.
- Gate 2: One test per AC — the file contains PLAT08-001 AC-1/AC-2/AC-3/AC-4 blocks under itLive.
- Gate 3: TC-4 full-file run exits 0 with 0 failed (supersedes = extend).
- Gate 4: pnpm --filter platform typecheck exits 0.
- Gate 5: Root biome check over the three touched files exits 0.
- Gate 6: git diff --name-only within write_allowed; E2E_SEED_VERSION unchanged at 19.
- Gate 7: Integration coverage — every AC is TEST_TIER integration against the real CLI + real Postgres (no unit-only AC, no mocked clients).
- Gate 8: Private-cluster discipline — the new lane creates/drops its own holocron_test* database and adds no new holocron_nonprod resets beyond the file's pre-existing lanes.
- Gate 9: Flow ownership — this task owns no locked flow (flow_ref null on all ACs, primary:false); its behavior is exercised by gate steps 3 (seed grep 0/0) and 4 (E2E_SEED_MODE=empty boot) via SHELL08-003's harness half.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "PLAT08-001",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": false,
  "requires_red_evidence": false,
  "requires_seeded_evidence": false
 },
 "fixtures": {
  "private_cluster": {
   "description": "A throwaway Postgres database (holocron_test_plat08_nodocuments, created/dropped per run via the admin postgres://127.0.0.1:5432/postgres connection — the SEEDFIX pattern at seed-e2e.test.ts:406-460) on the local real Postgres instance. Migrations are applied by the seed CLI itself (applyMigrations runs for any non-nonprod, non-prod URL). NEVER holocron_nonprod: it is shared with Fulcrum and the reset truncates tables.",
   "seed_method": "cli",
   "records": [
    "drop+create via admin connection, then `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` applies migrations and seeds v19 (19 documents / 6 document_assets) — the seeded_full fixture",
    "`... seed:e2e --reset --no-documents --json` over seeded_full produces seeded_empty: documents 0, document_assets 0, file_objects 0, citations 0, non-document world per v19",
    "pre-task start signature: the CLI rejects --no-documents with `unknown flag: --no-documents` and exit 2 (exitUnknownFlag, holo.ts:752-762) — that is the RED this task turns GREEN"
   ]
  },
  "seeded_full": {
   "description": "The private cluster after a default `seed:e2e --reset --json`: the full v19 shape — 19 documents (17 loop + share-e2e-long + share-e2e-revoked), 6 document_assets, 3 file_objects, 1 citations row, 13 grammar-valid tokens (12 circulating + revoked), 6 share-e2e% tokens, 5 conversations, 10 chat_messages, 5 feed_items, 4 subscription_sources, 4 subscription_content (document_id docId(1..4)), 3 research_sessions (saved session document_id docId(5)), 5 research_iterations, 3 assimilation_sessions, 2 improvement_requests, 1 creator_profile, 1 whats_new_report, 17 distinct categories.",
   "seed_method": "cli",
   "records": [
    "report literals: documents 19, document_assets 6, conversations 5, messages 10, feed_items 5, subscription_sources 4, subscription_content 4, research_sessions 3, research_iterations 5, assimilation_sessions 3, whats_new_reports 1, categories 17, seed_version 19",
    "harness cross-oracle (READ-ONLY): scripts/lib/e2e-web/harness.mjs EXPECTED_SEED = { documents: 19, document_assets: 6 }"
   ]
  },
  "seeded_empty": {
   "description": "The SAME private cluster after `seed:e2e --reset --no-documents --json` over seeded_full: 0 rows in documents, document_assets, file_objects and citations (the FK-closure TRUNCATE genuinely ran), while conversations=5, chat_messages=10, feed_items=5, subscription_sources=4, subscription_content=4 (all document_id NULL), research_sessions=3 (saved session document_id NULL), research_iterations=5, assimilation_sessions=3, improvement_requests=2, creator_profiles=1, whats_new_reports=1 all survive per v19; distinct categories 0; seed_version still 19; seed_fingerprint differs from the full mode's (it must — the worlds differ).",
   "seed_method": "cli",
   "records": [
    "report literals: documents 0, document_assets 0, categories 0, every non-document count identical to seeded_full",
    "measured via psql: SELECT count(*) FROM documents = 0, FROM document_assets = 0, FROM file_objects = 0, FROM citations = 0"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN a private holocron_test* Postgres database WHEN `holo seed:e2e --reset --no-documents --json` runs as a real Bun subprocess THEN it exits 0 with ok:true and reports measured \"documents\": 0 and \"document_assets\": 0, confirmed by psql counts of 0 against documents, document_assets, file_objects and citations — the zeros are measured from the seeded DB, never flipped constants.",
   "flow_ref": null,
   "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
   "test_function": "PLAT08-001 AC-1: --no-documents reports measured documents:0 and document_assets:0 with ok:true",
   "verify": "PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT08-001 AC-1\"",
   "test_tier": "integration",
   "verification_service": "the real holo CLI as a Bun subprocess (runHolo) against a real throwaway Postgres database in the holocron_test* band, with counts re-measured via real psql subprocesses — PLATFORM_IT=1 selects the itLive lane",
   "surface_policy": null,
   "unit_test_justified": null,
   "maps_to_ac": null,
   "scenario": {
    "id": "PLAT08-001/no-documents-mode-measures-zero-document-world",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real holo CLI subprocess + real Postgres + real psql count queries",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the counts are HARDCODED — the flag flips report constants while the rows persist, so the psql re-measure answers 19/6 against a report claiming 0/0",
      "the document loop is merely trimmed but the out-of-loop fixtures (share-e2e-long, share-e2e-revoked) still INSERT, so psql documents > 0 while the loop-driven report says 0 — a HALF-SEEDED fixture",
      "the mode is a STUB that skips the truncate too, so documents rows from a prior full seed SURVIVE the empty reset",
      "the report is a STATIC replay or the postgres client MOCKED, so the zeros pass without the CLI ever executing against the database",
      "the flag is not wired into holo.ts's parser, so the CLI answers `unknown flag: --no-documents` exit 2 (the pre-task state)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "private_cluster",
      "action": {
       "actor": "cli_user",
       "steps": [
        "create the throwaway database via the admin connection (SEEDFIX drop/create pattern) with a private HOLO_BLOB_ROOT",
        "run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --no-documents --json` with DATABASE_URL pointing at it and HOLO_ALLOW_PROD_SEED unset",
        "parse the JSON report; re-measure via psql: count(*) from documents, document_assets, file_objects, citations"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit status `0`; `\"ok\": true` in the parsed report",
        "`\"documents\": 0` and `\"document_assets\": 0` as JSON literals in stdout (the gate-step-3 grep shape)",
        "psql `count(*) FROM documents` = 0; `FROM document_assets` = 0; `FROM file_objects` = 0; `FROM citations` = 0",
        "`\"seed_version\": 19` — the mode does not bump the version"
       ],
       "must_not_observe": [
        "`unknown flag: --no-documents` or exit `2` (unwired parser)",
        "any documents/document_assets/file_objects/citations row surviving the empty reset (truncate skipped — the reversibility killer)",
        "a report claiming 0 while psql answers a nonzero count (hardcoded-count signature)",
        "`\"ok\": false` or FK-violation errors in the report's errors[]"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the same private cluster seeded with --no-documents WHEN the non-document world is measured THEN every v19 count survives exactly: conversations 5, messages 10, feed_items 5, subscription_sources 4, subscription_content 4, research_sessions 3, research_iterations 5, assimilation_sessions 3, whats_new_reports 1 — with subscription_content.document_id NULL on all 4 rows and the saved research session's document_id NULL, respecting the migration-0038 FKs instead of dropping rows.",
   "flow_ref": null,
   "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
   "test_function": "PLAT08-001 AC-2: the non-document world survives exactly as v19",
   "verify": "PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT08-001 AC-2\"",
   "test_tier": "integration",
   "verification_service": "the real holo CLI subprocess against the real private Postgres database; every count re-measured via psql, the NULL references read via psql",
   "surface_policy": null,
   "unit_test_justified": null,
   "maps_to_ac": null,
   "scenario": {
    "id": "PLAT08-001/non-document-world-survives-empty-mode",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real CLI + real Postgres + psql count/NULL queries",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "empty mode skips the out-of-loop fixtures too — feed_items, subscriptions, research or assimilation counts fall below their v19 values (a HALF-SEEDED fixture: only the chat world survives)",
      "the document_id references are left pointed at nonexistent documents, so the inserts die on the subscription_content_document_id_fkey / research_sessions_document_id_fkey constraints and the report answers ok:false with counts 0",
      "the rows are dropped instead of NULL-referenced, so subscription_content < 4 or research_sessions < 3 — the task's own 'everything else per v19' contract broken",
      "the counts are asserted from the report alone (a MOCKED/STATIC oracle) rather than re-measured from the seeded database"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "seeded_empty",
      "action": {
       "actor": "cli_user",
       "steps": [
        "read the parsed --no-documents report fields for every non-document count",
        "re-measure each via psql: conversations, chat_messages, feed_items, subscription_sources, subscription_content, research_sessions, research_iterations, assimilation_sessions, whats_new_reports, improvement_requests, creator_profiles",
        "psql: SELECT count(*) FROM subscription_content WHERE document_id IS NOT NULL; and the saved research session's document_id"
       ]
      },
      "end_state": {
       "must_observe": [
        "conversations `5`; messages `10`; feed_items `5`; subscription_sources `4`; subscription_content `4`; research_sessions `3`; research_iterations `5`; assimilation_sessions `3`; whats_new_reports `1` — report and psql agreeing on every field",
        "psql subscription_content rows with document_id IS NOT NULL = `0` (all four NULLed)",
        "the 'E2E Saved Research' session's document_id IS NULL while its row is still one of the 3",
        "distinct document categories = `0` (measured — no documents means no categories)"
       ],
       "must_not_observe": [
        "any non-document count below its v19 literal (dropped fixtures)",
        "a non-NULL document_id in subscription_content or research_sessions pointing at a documents row that does not exist (FK-violation signature)",
        "errors[] carrying an FK violation caught-and-swallowed into ok:true",
        "any document-world row at all — `0` documents rows is this fixture's start signature (`\"documents\": 0`), so any documents, document_assets, file_objects or citations row present while the non-document counts are being asserted IS document-world leakage into the supposedly empty world (the same nonzero-count failure AC-1 guards at seed time, caught here if it appears at measurement time)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the private cluster WHEN the sequence full seed → empty seed → full re-seed runs through the SAME `holo seed:e2e` entrypoint THEN the final full seed reports and measures documents 19 / document_assets 6, the circulating corpus is intact (13 grammar-valid tokens, 6 share-e2e% tokens), and the two full-run seed_fingerprints are identical — the lever is reversible, not one-way.",
   "flow_ref": null,
   "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
   "test_function": "PLAT08-001 AC-3: a follow-up full re-seed restores 19/6 through the same entrypoint",
   "verify": "PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT08-001 AC-3\"",
   "test_tier": "integration",
   "verification_service": "three real CLI subprocess runs against the real private Postgres database, psql re-measurement between runs",
   "surface_policy": null,
   "unit_test_justified": null,
   "maps_to_ac": null,
   "scenario": {
    "id": "PLAT08-001/empty-mode-is-reversible-through-the-same-entrypoint",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real CLI sequence + real Postgres + psql",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the empty mode leaves the database unable to re-seed (a skipped truncate that desynchronizes state, or orphaned file_objects blocking the figure upserts), so the final full seed reports fewer than 19/6",
      "the mode is a one-way destructive path — documents stuck at `0` after the follow-up full seed",
      "the re-seeded corpus is HALF-SEEDED: the loop returns but the share-e2e% reader fixtures or the figures assets do not (grammar-valid count < 13, share-e2e% < 6, document_assets < 6)",
      "the fingerprint comparison is faked by reusing one run's parsed report for both assertions (a STATIC oracle) instead of two real subprocess runs"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "private_cluster",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run 1: seed:e2e --reset --json (capture report + fingerprint)",
        "run 2: seed:e2e --reset --no-documents --json (verify 0/0 via psql)",
        "run 3: seed:e2e --reset --json again (capture report + fingerprint)",
        "psql: documents and document_assets counts; the grammar-regex token count; the share-e2e% prefix count (PLAT-014 patterns)"
       ]
      },
      "end_state": {
       "must_observe": [
        "run 3 reports `\"documents\": 19` and `\"document_assets\": 6`, psql agreeing",
        "grammar-valid token count `13`; share-e2e% prefix count `6` (the v19 corpus fully restored, revoked token included)",
        "run 1 and run 3 seed_fingerprints are identical nonempty strings",
        "run 3 `\"ok\": true` with an empty errors[]"
       ],
       "must_not_observe": [
        "documents or document_assets stuck below 19/6 after run 3",
        "a fingerprint mismatch between the two FULL runs (mode leakage into the default path)",
        "figure-asset upsert failures in run 3's errors[] (orphaned file_objects from the empty reset blocking the reseed)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the private cluster WHEN `holo seed:e2e --reset --json` runs with NO mode flag THEN the report is byte-identical to v19: documents 19, document_assets 6, conversations 5, messages 10, feed_items 5, subscription_sources 4, subscription_content 4, research_sessions 3, research_iterations 5, assimilation_sessions 3, whats_new_reports 1, categories 17, seed_version 19 === the E2E_SEED_VERSION export, fingerprint stable across two consecutive default runs, and the harness EXPECTED_SEED read from scripts/lib/e2e-web/harness.mjs (READ-ONLY) still pins 19/6.",
   "flow_ref": null,
   "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
   "test_function": "PLAT08-001 AC-4: the default invocation stays byte-identical to the v19 report",
   "verify": "PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT08-001 AC-4\"",
   "test_tier": "integration",
   "verification_service": "two real default CLI subprocess runs against the real private Postgres database; the harness oracle read from disk at run time (never a hardcoded copy); E2E_SEED_VERSION imported from the seed module",
   "surface_policy": null,
   "unit_test_justified": null,
   "maps_to_ac": null,
   "scenario": {
    "id": "PLAT08-001/default-invocation-byte-identical-version-pinned",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real CLI runs + on-disk harness oracle read + module export comparison",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the refactor drifts the default path — any report field or the seed_fingerprint changes versus v19 (every earlier lane and the harness EXPECTED_SEED depend on the no-flag bytes)",
      "E2E_SEED_VERSION is bumped to 20 (a mode lever is not a content revision; the report must keep answering 19 in both modes)",
      "the measured-counts refactor substitutes a wrong constant — measured documents/categories disagree with 19/17 in the default run",
      "the default report is asserted from a STATIC captured JSON instead of a fresh real subprocess run against the reseeded database"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "private_cluster",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `seed:e2e --reset --json` twice; parse both reports",
        "read scripts/lib/e2e-web/harness.mjs from disk and extract the EXPECTED_SEED literal (the PLAT-014 AC-4 regex pattern — READ-ONLY, the file is write_prohibited)",
        "import E2E_SEED_VERSION from the seed module and compare"
       ]
      },
      "end_state": {
       "must_observe": [
        "both default reports carry the exact v19 literals: documents `19`, document_assets `6`, conversations `5`, messages `10`, feed_items `5`, subscription_sources `4`, subscription_content `4`, research_sessions `3`, research_iterations `5`, assimilation_sessions `3`, whats_new_reports `1`, categories `17`",
        "`\"seed_version\": 19` and 19 === E2E_SEED_VERSION (module export, never a test-local constant)",
        "run1.seed_fingerprint === run2.seed_fingerprint — literal string equality on the two independently parsed reports: both nonempty, each exactly `32` hex chars (fingerprint() is a sha256 hex slice(0,32), seed-e2e.ts:710-712), byte-equal with no normalization; never one object reused for both assertions",
        "harness EXPECTED_SEED parsed from disk = documents `19` / document_assets `6`"
       ],
       "must_not_observe": [
        "seed_version `20` or any E2E_SEED_VERSION edit in the diff",
        "any count differing from its v19 literal — e.g. `\"documents\": 18` or `\"document_assets\": 5` (a drifted or half-seeded default path)",
        "a fingerprint mismatch between the two default runs (mode leakage into the default path)",
        "any write to scripts/lib/e2e-web/harness.mjs or scripts/e2e-web.mjs (SHELL08-003's surface)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "Gate-step-3 shape as a direct CLI grep on a fresh private database: the real command's stdout contains \"documents\": 0 and \"document_assets\": 0, and psql confirms 0 rows — reproducible outside vitest.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT08-001 TC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The empty reset truncates for real: after a full seed, the empty seed leaves 0 rows in documents, document_assets, file_objects AND citations (not merely a report that says zero).",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT08-001 TC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The migration-0038 FK references are NULLed, not dangled and not dropped: subscription_content.document_id IS NULL on all 4 rows and the saved research session's document_id IS NULL, while both tables keep their v19 counts.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT08-001 TC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The extended seed-e2e.test.ts passes IN FULL (every pre-existing PLAT-001/002/005/011/012/014 and FIX-* block still green): exit 0, 0 failed — supersedes means extend, never shrink.",
   "maps_to_ac": "AC-4",
   "verify": "PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "PLAT08-001",
  "commit_sha": "cd1e534f825346f6d868ece479e242c4da76f358",
  "done": "Landed at cd1e534f8 (merged to main as 3a2bb7277): packages/platform/src/db/seed-e2e.ts gained a noDocuments option that skips exactly the four document-world sections (figureAssets, the 17-category loop, documents 18/19 plus their citations row, both document_assets attach blocks), NULLs the two migration-0038 document_id references (subscription_content docId(1..4), the saved research session's docId(5)) while keeping row counts at 4 and 3, and derives report + fingerprint documents/document_assets/categories from measured SQL counts in both modes; packages/platform/src/cli/holo.ts wired the --no-documents flag (CliArgs field, parser branch beside --reset at ~1296, help entry, threading into the seedE2eDatabase call in case 'seed:e2e'); E2E_SEED_VERSION stayed 19 and the default fingerprint is byte-identical (the fingerprint category input is a JS-sorted measured list, never SQL-ordered). Seven new self-contained itLive tests (AC-1..AC-4, TC-1..TC-3) each drive their own seed sequence on a private throwaway holocron_test_plat08_nodocuments database (SEEDFIX drop/create pattern, private HOLO_BLOB_ROOT, psql re-measurement, teardown drop), RED (`unknown flag: --no-documents` exit 2) recorded under .tmp/PLAT08-001/cycle-1/red/, all verifies green, TC-4 full-file 35 pass / 0 fail, platform typecheck exit 0.",
  "deviations": [
    "The help-text change (holo.ts:607) restructured the existing seed:e2e entry into 'seed:e2e --reset [--no-documents]' plus a three-line description instead of adding one standalone line, because a second bare 'seed:e2e' row would have confused help grep tests.",
    "The task rule said 'git add -f .tmp/PLAT08-001' but I force-added only .tmp/PLAT08-001/cycle-1 (the red/green logs), excluding the seed-run blob-root PNGs to match the repo convention of zero tracked blob-roots under .tmp.",
    "The figureAssets gate wraps only the fixture loop while the BlobStore instantiation stays outside it, departing slightly from 'skip the figureAssets block' as written, because the PLAT-002 orphan-blob cleanup later in the run still needs the store under --reset in empty mode."
  ],
  "concerns": [
    "Gate 5 (biome over the three files) never executed: the biome binary currently OOMs on every invocation — including 'biome --version' and untouched files in both this worktree and the main checkout — so the files carry only a manual lineWidth/style scan against biome.json; re-run 'pnpm exec biome check packages/platform/src/db/seed-e2e.ts packages/platform/src/cli/holo.ts packages/platform/src/cli/__tests__/seed-e2e.test.ts' once biome is healthy.",
    "The empty-mode seed_fingerprint legitimately differs from the full-mode one (documents 0, categories [], figure_asset_hashes []) — anything downstream comparing fingerprints across modes must expect this, while seed_version stays 19 in both.",
    "The default fingerprint's category input must stay JS-sorted: a future tidy-up to SQL ORDER BY would risk collation-order drift and silently break the pinned default bytes that AC-4 and the harness EXPECTED_SEED depend on (seed-e2e.ts, the documentCategories measurement)."
  ],
  "findings": [
    "The orchestrator verify command 'pnpm --filter @holocron/platform typecheck' matches no package — the platform package is named plain 'platform' (packages/platform/package.json:2); the task file's own 'pnpm --filter platform typecheck' is the one that runs.",
    "A freshly created sprint worktree ships without node_modules, so the first verify command fails with ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL until 'pnpm install' runs there — the task file assumes a ready workspace.",
    "biome is environmentally broken machine-wide right now (OOM on every invocation, pre-existing and provable on untouched files), which blocks Gate 5 for every task in this sprint, not just this one.",
    "The pre-existing FIX-PLAT-009-1 lane rewrites a tracked evidence artifact on every full-file run (.tmp/FIX-PLAT-009-1/cycle-1/green/live-comparator-render.json — only the ephemeral origin port changes; byteLength/sha256 are stable), so any task running the TC-4 full-file lane must restore that file or its diff escapes write_allowed.",
    "The CLI call site hardcodes reset to true ('reset: args.reset || true' in holo.ts case 'seed:e2e'), so a no-reset CLI seed is unreachable today — relevant if SHELL08-003 ever wants an empty seed without resetting."
  ],
  "scope_impact": [
    {
      "target": "SHELL08-003",
      "found": "The E2E_SEED_MODE=empty threading it owns now has a verified lever: '--no-documents' is wired (exit 0), the gate-step-3 grep literals '\"documents\": 0' and '\"document_assets\": 0' appear exactly in --json stdout, and the full-to-empty-to-full sequence restores 19/6 with identical full-mode fingerprints.",
      "change": "Its harness must thread '--no-documents' for the empty lane, compare the empty lane against the empty-mode fingerprint (which differs from the full-mode one by design), and keep EXPECTED_SEED 19/6 pinned only for the default lane."
    }
  ],
  "feedback": [
    "The task file's per-AC verify commands were accurate and authoritative while the orchestrator dispatch block carried a wrong package filter name — keep the task file as the single source for verify commands and drop duplicated command strings from dispatch messages.",
    "The evidence rule 'git add -f .tmp/PLAT08-001' over-commits: it would include runtime blob bytes under the task's .tmp dir; future tasks should name the evidence subset (for example .tmp/<TASK>/cycle-*/) the way seed evidence actually lands.",
    "Frontmatter said TDD_MODE: skipped / RED_GREEN_REQUIRED: no while Gate 1 still demanded recorded RED before green — the fields contradict the gate, so next time mark them consistently (the RED discipline itself was cheap and useful here).",
    "'A fresh private database' in AC-1/TC-1 is ambiguous about who creates freshness; I resolved it by making every test self-contained (each -t selection seeds its own start state), which is what makes the per-AC verify commands independently runnable — worth stating that requirement explicitly."
  ]
}
```
