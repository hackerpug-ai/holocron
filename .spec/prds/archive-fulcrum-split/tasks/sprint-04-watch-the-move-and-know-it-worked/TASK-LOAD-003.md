# LOAD-003 — Apply a later change set to the rehearsal archive, queue only the changed documents for re-embedding, and report how long it took

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Wave: D
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0

Commit: fcf04b1901d329b83f1e4340e4d9e12939b7e72e
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** Sprint 07 pauses writes on the old system while a catch-up copy runs, and the PRD bounds that pause at 10 minutes. The bound can only be checked if the copy of a later change set is timed at corpus scale, on the real destination, and writes only what changed.

**Why it matters.** Gate step 30 runs `holo migrate delta-time` (MOVE-008), which replays the real rows of the 7 days before the snapshot through this function and prints its per-table rows per second. Without this task that step times a second, untested copy path.

**Current.** `packages/platform/src/migrate/load/d1-delta.ts` does not exist. LOAD-002 supplies the chunked bound-parameter writer and the row guard this function calls.

**Desired.** `applyDelta(dir, target)` compares each bundle row's `id` and `updated_at` with the destination, writes only changed or new rows, retires a changed document's old passages and bumps its revision, queues one pending embedding job per changed or new document, and returns a per-table timing summary.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Compare each row's `id` and `updated_at` with the destination and write only changed or new rows; an unchanged row keeps its `updated_at` byte for byte.
- MUST: Retire a changed document's old passages by deleting them so the tombstone trigger records their ids, bump the document's `revision`, and insert the new passages.
- MUST: Queue exactly one `pending` embedding job per changed or new document at its current revision, copying the door's job insert shape (`INSERT_UPDATE_JOB_SQL` and revision `unassigned`).
- MUST: Return a summary with `seconds` and, for documents, sources and passages, `rows` and `rowsPerSecond` counted from statements sent to D1, and print `delta: 0 documents changed, 0 documents new` with `statementsSent` 0 when nothing changed.
- NEVER: Rewrite an unchanged document, or queue a job for one.
- NEVER: Time the process start or the export read: only the statements sent to D1 are timed.
- NEVER: Keep a changed document's `writer_client_id` anything but NULL.
- STRICTLY: Call LOAD-002's writer and row guard; do not write a second chunked writer.
- STRICTLY: A changed document keeps its id; its stale vectors are removed by the embedding worker from the tombstones, not by this task.
- STRICTLY: The `delta:` line is this function's own print; `rehearse` prints no `delta:` line.

## SPECIFICATION

**Objective:** Apply a later change set to the rehearsal archive by writing only the changed and new rows, queue only those documents for re-embedding, and report how long the writes took per table.

**Success state:** `load-d1-delta.test.ts` passes both cases on a private D1: a second export with 3 edited, 2 new and 35 untouched documents yields 42 documents, 3 at revision 2 with their old passage ids in `vector_tombstones`, exactly 5 pending jobs and untouched `updated_at` values; an identical export prints `delta: 0 documents changed, 0 documents new` with `statementsSent` 0, and a changed one reports `seconds` and `rowsPerSecond` above 0 for the three tables.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **private_stack** (cli): A private Cloudflare stack the test builds for itself through the LOAD-001 factory: D1 `holocron-archive-it-<run>` with migrations 0001, 0002 and 0003 applied by `wrangler d1 migrations apply --remote`, a Vectorize index `holocron-archive-it-<run>` (1024 dimensions, cosine, metadata indexes category, research_type, status), and an R2 bucket `holocron-files-it-<run>`. All three are deleted in afterAll.
  - 0 rows in documents, sources, passages, file_objects, document_assets and embedding_jobs
  - vectorCount 0 on the index
  - 0 objects in the bucket
- **export_corpus_40** (migration_fixture): An export directory the test writes from 40 real markdown files under `.spec/prds/archive-fulcrum-split/`: one `documents.ndjson` line per file in the D1 column shapes of migration 0001 (status `ready`, writer_client_id null), one `sources.ndjson` line per document, and `passages.ndjson` lines produced by the real `chunkDocument` of `packages/archive/src/ingest/chunk.ts` (2048-character windows, 256 overlap). It stands in for the transform's output files and is not a recorded answer.
  - 40 lines in documents.ndjson
  - 40 lines in sources.ndjson
  - at least 40 lines in passages.ndjson, each text at most 2048 characters
  - 0 lines with a non-null writer_client_id
- **imported_corpus_world** (cli): `private_stack` after the LOAD-002 loader imported `export_corpus_40` through its own entry function, with no embedding job queued yet.
  - 40 rows in documents
  - at least 40 rows in passages, each with an FTS5 row
  - 0 rows in embedding_jobs
  - vectorCount 0 on the index

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Only changed and new documents are written and queued [PRIMARY]

**GIVEN** the imported 40-document corpus on a private stack (`imported_corpus_world`) and a second export with 3 edited, 2 new and 35 untouched documents  
**WHEN** `applyDelta` runs on the second export and the test reads the documents, tombstones, jobs and the untouched rows' `updated_at` before and after  
**THEN** documents 42, the 3 edited documents at revision 2 with their old passage ids in `vector_tombstones`, exactly 5 pending jobs (3 at revision 2, 2 at revision 1), and the untouched rows' `updated_at` byte-identical

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-d1-delta.test.ts` |
| Test function | `LOAD-DELTA-APPLY` |
| Tier | `integration` |
| Verification service | the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, with two real exports built from real PRD markdown |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-APPLY"` |
| Positive example | after loading the 40-document export, a second export with 3 documents edited, 2 new and 35 unchanged is applied: documents `42`, the 3 edited documents hold the new content with `revision` 2, their old passage ids sit in `vector_tombstones`, the 5 changed or new documents each have one `pending` embedding job, and the 35 unchanged rows keep their `updated_at` |
| RED input | a loader that skips ids already present leaves the 3 changed documents holding their old content, and one that deletes and re-inserts through INSERT OR REPLACE leaves no tombstones or the wrong ones |

SCENARIO_SUMMARY: Edited and new documents are written and queued; the 35 untouched rows are not touched.

### AC-2 — The delta reports no-change cheaply and times a real change per table

**GIVEN** the same private stack  
**WHEN** `applyDelta` runs on the identical 40-document export, then on the 42-document export  
**THEN** the first run prints `delta: 0 documents changed, 0 documents new` with `statementsSent` 0, and the second run's summary shows `seconds` above 0 and `rowsPerSecond` above 0 for documents, sources and passages

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-d1-delta.test.ts` |
| Test function | `LOAD-DELTA-TIMING` |
| Tier | `integration` |
| Verification service | the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-TIMING"` |
| Positive example | the delta run prints a JSON summary with `seconds`, and for each of documents, sources, passages a `rows` and `rowsPerSecond` above 0, and a re-run with no change prints `delta: 0 documents changed, 0 documents new` with no write statement sent |
| RED input | a delta that prints no timing, or prints one total with no per-table rows per second, so Sprint 07 cannot extrapolate against its 10-minute pause bound |

SCENARIO_SUMMARY: A no-change run sends nothing, and a real change is timed per table from statements sent.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | Documents count 42 when the second export is applied. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-APPLY"` |
| TC-2 | The 3 edited documents hold revision 2 when the delta has run. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-APPLY"` |
| TC-3 | `vector_tombstones` counts the passages the 3 edited documents had before the edit when the delta has run. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-APPLY"` |
| TC-4 | Exactly 5 embedding jobs exist when the delta has run. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-APPLY"` |
| TC-5 | Every embedding job is pending when the delta has run. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-APPLY"` |
| TC-6 | The 3 untouched documents' `updated_at` is byte-identical when read before and after the delta. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-APPLY"` |
| TC-7 | The run prints `delta: 0 documents changed, 0 documents new` when the export is identical. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-TIMING"` |
| TC-8 | No statement is sent when the export is identical. | AC-2 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-TIMING"` |
| TC-9 | `rowsPerSecond` is above 0 for documents, sources and passages when rows were written. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-TIMING"` |
| TC-10 | `seconds` is above 0 when the delta wrote rows. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-TIMING"` |

## READING LIST (canonical pattern first)

- packages/archive/src/door/tools/documents.ts :160-185 — INSERT_UPDATE_JOB_SQL: a content change writes a new job at the new revision; the delta must mirror it
- packages/archive/migrations/0003_embedding_and_research.sql :20-72 — documents.revision, embedding_jobs unique key, vector_tombstones trigger
- packages/archive/src/embedding/worker.ts :302-330 — a job whose revision is behind documents.revision closes SUPERSEDED_BY_REVISION and makes no provider call

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/load/d1-delta.ts (NEW)
- packages/platform/tests/integration/migrate/load-d1-delta.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/migrate/*.ts outside load/ - MOVE's modules
- packages/platform/src/migrate/load/d1-import.ts - LOAD-002's; call it, do not edit it
- packages/archive/** - read, never changed
- packages/platform/src/cli/** and `stage-list.ts` - this task registers no stage and no command; MOVE-008 calls `applyDelta`

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01
- **prd**: UC-MIGR-01 AC-2, CAP-MIGR-01, planning-defaults: Cutover write pause (delta import timed so Sprint 07 has a measured number), risk 15
- **provide**: `applyDelta(dir, target)`: compares each exported row's id and `updated_at` with the destination, writes only changed or new rows, retires a changed document's old passages and bumps its revision, queues one pending job per changed or new document, and returns the per-table timing summary
- **consume**: `importExport`'s chunked writer from LOAD-002
- **consume**: the embedding job insert shape of `INSERT_UPDATE_JOB_SQL`
- **boundary_contract**: a changed document keeps its id and `writer_client_id` NULL
- **boundary_contract**: timing counts only statements sent to D1, not export-reading time

## DESIGN / CODE PATTERN

- Reference: packages/archive/src/door/tools/documents.ts (INSERT_UPDATE_JOB_SQL)
- Reference: packages/archive/migrations/0003_embedding_and_research.sql (documents.revision, embedding_jobs key, vector_tombstones trigger)
- Reference: .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Cutover write pause)
- REVISION: a content change bumps `documents.revision`; a job at the old revision closes `SUPERSEDED_BY_REVISION` in the worker and makes no provider call.
- TIMING: the number Sprint 07 needs is rows per second against a full-size archive; MOVE-008 prints it from this summary.
- The fixture writes its exports through `bundle.ts` like LOAD-002; the second export is the first with 3 paragraphs appended, 2 further files and 35 files untouched.

## AGENT INSTRUCTIONS (TDD Flow)

Read the job insert in `documents.ts` and migration 0003. Write `load-d1-delta.test.ts` first and capture RED for both cases: a loader that skips existing ids leaves the 3 edited documents stale, and a delta that prints no per-table timing. Then write `d1-delta.ts` on LOAD-002's writer and turn both GREEN.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-APPLY"` | exit non-zero: edited documents keep their old content, or an INSERT OR REPLACE leaves wrong tombstones | the tree as it stands before this task's code, with the test written |
| RED AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-TIMING"` | exit non-zero: no per-table timing is printed, so rows per second cannot be read | the tree as it stands before this task's code, with the test written |
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-APPLY"` | exit 0 | after loading the 40-document export, a second export with 3 documents edited, 2 new and 35 unchanged is applied: documents `42`, the 3 edited documents hold the new content with `revision` 2, their old passage ids sit in `vector_tombstones`, the 5 changed or new documents each have one `pending` embedding job, and the 35 unchanged rows keep their `updated_at` |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t "LOAD-DELTA-TIMING"` | exit 0 | the delta run prints a JSON summary with `seconds`, and for each of documents, sources, passages a `rows` and `rowsPerSecond` above 0, and a re-run with no change prints `delta: 0 documents changed, 0 documents new` with no write statement sent |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/load/d1-delta.ts packages/platform/tests/integration/migrate/load-d1-delta.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports nothing from `packages/archive` source |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: A delta writer that reuses the D1 chunked writer, mirrors the door's embedding-job insert and reports per-table timing is Cloudflare D1 work on the same loader module.

## EVIDENCE GATES

- both cases' RED and GREEN logs under `.tmp/LOAD-003/cycle-N/`
- the summary JSON of both runs
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- an unchanged document is not rewritten and gets no job
- the old passages of a changed document are deleted (tombstoned), not updated in place
- the revision bump and the job shape mirror the door's update path
- timing counts statements sent to D1 only
- the function calls LOAD-002's writer and defines no second one
- `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** LOAD-002 (the chunked bound-parameter writer and row guard in d1-import.ts that the delta calls)
- **Blocks:** MOVE-008

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/.rosetta/docs/cloudflare-workers/README.md
- ~/Projects/brain/.rosetta/docs/cloudflare-workers/anti-patterns.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

MOVE-008 calls `applyDelta(dir, target)` and prints the per-table rows per second; it lists LOAD-003 in its dependencies. Gate step 30 exercises this task through it.

OPEN OWNER QUESTION (not decided): the token-permission question named in LOAD-001.

WORDING: the `delta:` line is printed by this function on a no-change run; `rehearse` prints `already complete — nothing changed` instead.

This task adds no stage and no command, so it owns no line in `stage-list.ts` or `commands/migrate.ts`.

Sprint 01 and Sprint 02 tests this task changes: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LOAD-003",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "private_stack": {
   "description": "A private Cloudflare stack the test builds for itself through the LOAD-001 factory: D1 `holocron-archive-it-<run>` with migrations 0001, 0002 and 0003 applied by `wrangler d1 migrations apply --remote`, a Vectorize index `holocron-archive-it-<run>` (1024 dimensions, cosine, metadata indexes category, research_type, status), and an R2 bucket `holocron-files-it-<run>`. All three are deleted in afterAll.",
   "seed_method": "cli",
   "records": [
    "0 rows in documents, sources, passages, file_objects, document_assets and embedding_jobs",
    "vectorCount 0 on the index",
    "0 objects in the bucket"
   ]
  },
  "export_corpus_40": {
   "description": "An export directory the test writes from 40 real markdown files under `.spec/prds/archive-fulcrum-split/`: one `documents.ndjson` line per file in the D1 column shapes of migration 0001 (status `ready`, writer_client_id null), one `sources.ndjson` line per document, and `passages.ndjson` lines produced by the real `chunkDocument` of `packages/archive/src/ingest/chunk.ts` (2048-character windows, 256 overlap). It stands in for the transform's output files and is not a recorded answer.",
   "seed_method": "migration_fixture",
   "records": [
    "40 lines in documents.ndjson",
    "40 lines in sources.ndjson",
    "at least 40 lines in passages.ndjson, each text at most 2048 characters",
    "0 lines with a non-null writer_client_id"
   ]
  },
  "imported_corpus_world": {
   "description": "`private_stack` after the LOAD-002 loader imported `export_corpus_40` through its own entry function, with no embedding job queued yet.",
   "seed_method": "cli",
   "records": [
    "40 rows in documents",
    "at least 40 rows in passages, each with an FTS5 row",
    "0 rows in embedding_jobs",
    "vectorCount 0 on the index"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the imported 40-document corpus on a private stack (`imported_corpus_world`) and a second export with 3 edited, 2 new and 35 untouched documents WHEN `applyDelta` runs on the second export and the test reads the documents, tombstones, jobs and the untouched rows' `updated_at` before and after THEN documents 42, the 3 edited documents at revision 2 with their old passage ids in `vector_tombstones`, exactly 5 pending jobs (3 at revision 2, 2 at revision 1), and the untouched rows' `updated_at` byte-identical",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-d1-delta.test.ts",
   "test_function": "LOAD-DELTA-APPLY",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-APPLY\"",
   "positive_example": "after loading the 40-document export, a second export with 3 documents edited, 2 new and 35 unchanged is applied: documents `42`, the 3 edited documents hold the new content with `revision` 2, their old passage ids sit in `vector_tombstones`, the 5 changed or new documents each have one `pending` embedding job, and the 35 unchanged rows keep their `updated_at`",
   "red_input": "a loader that skips ids already present leaves the 3 changed documents holding their old content, and one that deletes and re-inserts through INSERT OR REPLACE leaves no tombstones or the wrong ones",
   "test_tier": "integration",
   "verification_service": "the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, with two real exports built from real PRD markdown",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, with two real exports built from real PRD markdown",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the delta skips existing ids, so edited documents stay stale",
      "the delta rewrites all 40 documents, so unchanged rows get a new updated_at and a needless embedding job",
      "the old passages are updated in place, so the vectors of removed text stay searchable",
      "the revision is not bumped, so a stale embedding job could overwrite current vectors"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "db_query"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves only changed or new documents are written, old passages are retired for the vector sweep, and each changed document gets one job at its new revision",
     "examples": [
      "db read-backs of revision, tombstones and jobs"
     ]
    },
    "cases": [
     {
      "start_ref": "imported_corpus_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "write a second export from the same files where 3 files have a paragraph appended, 2 further files are new, and 35 are untouched",
        "run the delta loader on it",
        "read `SELECT count(*) FROM documents`, `SELECT id, revision FROM documents WHERE revision > 1`, `SELECT count(*) FROM vector_tombstones`, `SELECT documentId, documentRevision, status FROM embedding_jobs`, and `updated_at` of 3 untouched documents before and after"
       ]
      },
      "end_state": {
       "must_observe": [
        "documents `42`",
        "3 rows with `revision` `2`",
        "`vector_tombstones` count equals the number of passages the 3 edited documents had before the edit",
        "exactly 5 `embedding_jobs` rows, all `pending`, the 3 edited at `documentRevision` `2` and the 2 new at `1`",
        "the 3 untouched documents' `updated_at` is byte-identical before and after"
       ],
       "must_not_observe": [
        "an embedding job for an untouched document",
        "`revision` of `1` on an edited document",
        "a documents count of `40`",
        "the start state unchanged: an empty store with `0` rows written"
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
   "description": "GIVEN the same private stack WHEN `applyDelta` runs on the identical 40-document export, then on the 42-document export THEN the first run prints `delta: 0 documents changed, 0 documents new` with `statementsSent` 0, and the second run's summary shows `seconds` above 0 and `rowsPerSecond` above 0 for documents, sources and passages",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-d1-delta.test.ts",
   "test_function": "LOAD-DELTA-TIMING",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-TIMING\"",
   "positive_example": "the delta run prints a JSON summary with `seconds`, and for each of documents, sources, passages a `rows` and `rowsPerSecond` above 0, and a re-run with no change prints `delta: 0 documents changed, 0 documents new` with no write statement sent",
   "red_input": "a delta that prints no timing, or prints one total with no per-table rows per second, so Sprint 07 cannot extrapolate against its 10-minute pause bound",
   "test_tier": "integration",
   "verification_service": "the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the summary times the process start instead of the writes, so seconds is nearly equal on 5 and on 500 rows",
      "a no-change run still sends every document, so a second run costs as much as the first",
      "rowsPerSecond is computed from rows planned, not rows sent",
      "the step under test is a no-op that reports success while the real store stays empty"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the delta reports measured seconds and rates per table, and a no-change delta sends nothing",
     "examples": [
      "the JSON summary"
     ]
    },
    "cases": [
     {
      "start_ref": "imported_corpus_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the delta loader on the identical 40-document export",
        "run it again on the 42-document export from the apply case"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first run prints `delta: 0 documents changed, 0 documents new` and its summary shows `statementsSent` of `0`",
        "the second run's summary shows `seconds` above `0` and `rowsPerSecond` above `0` for documents, sources and passages"
       ],
       "must_not_observe": [
        "`statementsSent` above `0` on the no-change run",
        "a `rowsPerSecond` of `0` on a run that wrote rows"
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
   "description": "Documents count 42 when the second export is applied.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-APPLY\"",
   "positive_example": "`42`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The 3 edited documents hold revision 2 when the delta has run.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-APPLY\"",
   "positive_example": "3 rows with `revision` `2`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`vector_tombstones` counts the passages the 3 edited documents had before the edit when the delta has run.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-APPLY\"",
   "positive_example": "equal counts"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Exactly 5 embedding jobs exist when the delta has run.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-APPLY\"",
   "positive_example": "5 rows"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "Every embedding job is pending when the delta has run.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-APPLY\"",
   "positive_example": "no `complete` or `failed` row"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The 3 untouched documents' `updated_at` is byte-identical when read before and after the delta.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-APPLY\"",
   "positive_example": "identical strings"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The run prints `delta: 0 documents changed, 0 documents new` when the export is identical.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-TIMING\"",
   "positive_example": "the line and `statementsSent` `0`"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "No statement is sent when the export is identical.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-TIMING\"",
   "positive_example": "`statementsSent` of `0`"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "`rowsPerSecond` is above 0 for documents, sources and passages when rows were written.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-TIMING\"",
   "positive_example": "three values above `0`"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "`seconds` is above 0 when the delta wrote rows.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-delta.test.ts -t \"LOAD-DELTA-TIMING\"",
   "positive_example": "`seconds` above `0`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/migrate/load/d1-delta.ts (NEW)",
   "packages/platform/tests/integration/migrate/load-d1-delta.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/platform/src/migrate/*.ts outside load/ - MOVE's modules",
   "packages/platform/src/migrate/load/d1-import.ts - LOAD-002's; call it, do not edit it",
   "packages/archive/** - read, never changed",
   "packages/platform/src/cli/** and `stage-list.ts` - this task registers no stage and no command; MOVE-008 calls `applyDelta`"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->

## Handoff

```json
{
  "task": "LOAD-003",
  "commit_sha": "22a3da4a1918d7c309c1809e8809361405710dfc",
  "done": "F-LOAD-003-1 is fixed: the retire and the insert now name one passage set. A changed document DELETEs only the ids the destination holds and the export no longer carries (`DELETE FROM passages WHERE document_id = ? AND id IN (?, ...)`, ids cut to D1's 90-bound-parameter cap, mirroring `MAX_BOUND_PARAMETERS` in the archive door) and still inserts only the ids the destination lacks, so a passage id the export restates is never removed. `planDelta` now reads the destination's passage ids per document instead of per-document counts, and `writeDocument` sends no DELETE at all when nothing is retired. A new integration case, `LOAD-DELTA-APPLY-TITLE-ONLY`, drives the trigger the reviewer named — an export whose only difference is one document's `title` and `updated_at`, with every passage id already present — against a real private stack: RED before the fix (7 passages held, 0 after the delta), GREEN after (7 held, `vector_tombstones` 0, passages table count 516 unchanged, FTS5 still returns the body, 2 statements = one UPDATE plus one job, zero DELETEs, revision 2, untouched rows and `updated_at` byte-identical). Both prior cases re-ran against the fix and reproduce the reviewer's numbers exactly: 42 documents, 3 at revision 2, 25 tombstones, 5 pending jobs, untouched `updated_at` identical, 0 statements and 0 batches on an identical export, 67 statements and 5 batches on the changed one (seconds 0.751, passages 77 rows). Advisory F-LOAD-003-2 is closed: every case's `.case-log.tsv` and `.log` now sit beside its vitest log in this cycle's evidence cut and are cited per row, and the cycle-1 case logs were preserved into `implementer-cycle-1/green/` before any new run truncated them. Repo typecheck, root lint, scoped lint, boundaries and the lefthook pre-commit hooks all pass; the diff is exactly the two WRITE-ALLOWED files and the tree is clean.",
  "deviations": [
    "AC-2's proof row cites `implementer-cycle-2/red/AC-2.cycle-1.red.log`, the cycle-1 RED of record copied into this cycle's cut, because this fix does not touch the timing path and a fresh pre-fix run of the `LOAD-DELTA-TIMING` command passes (exit 0); AC-1's row cites a fresh cycle-2 pre-fix run, which fails on the new case.",
    "The regression case is named `LOAD-DELTA-APPLY-TITLE-ONLY` on purpose, so the task's verbatim AC-1 verify command (`-t \"LOAD-DELTA-APPLY\"`) executes it beside the original case; the task file is fixed, so the case carries no TC id of its own and its 7 substantive read-backs are reported under AC-1 rather than as new criteria."
  ],
  "concerns": [
    "Pre-existing, not introduced here and not part of this finding: a document whose passages span more than one chunk sends its first chunk in the head transaction and the rest afterwards, so a run killed mid-way can leave a partial passage set that a later delta skips (the `torn` repair only fires when the destination holds zero passages for the document). Worth a separate task if cutover needs crash-convergence rather than restart-from-scratch.",
    "Pre-existing: the door's title edit also rewrites `sources.title` (`UPDATE_SOURCE_TITLE_SQL`), and the delta writes no existing source row because a source has no `updated_at` identity. The new case therefore holds its source row as the store has it, so it exercises the document path the finding names without asserting that gap either way."
  ],
  "findings": [],
  "scope_impact": [
    {
      "target": "LOAD-003",
      "found": "planDelta set the insert set to the export ids the destination lacked while writeDocument deleted every passage row the changed document owned, so an export that restated a passage id (a title-only edit, which moves updated_at and no passage) deleted the whole passage set and re-inserted nothing, leaving the document at revision 2 with no passages, a pending job with nothing to embed, tombstones for every row and no body for search.",
      "change": "The retire now deletes exactly the destination ids the export no longer carries (`DELETE FROM passages WHERE document_id = ? AND id IN (?, ...)`, chunked to the bound-parameter cap) and the insert remains the genuinely absent ids, so the two sets can no longer disagree; a change that restates every passage retires nothing. Added `LOAD-DELTA-APPLY-TITLE-ONLY` to `load-d1-delta.test.ts`, which fails on the pre-fix code (7 passages before, 0 after) and passes on the fix, asserting the document keeps every exported passage row byte for byte (text, ordinal, token_count, situating_header), zero tombstones, an unchanged passages count, a working FTS5 hit, one pending job at revision 2, and a client trace with no DELETE in it. Both existing cases re-ran unchanged in numbers."
    }
  ],
  "feedback": [
    "F-LOAD-003-2 is addressed: every case's `<case>.case-log.tsv` and `<case>.log` now sit beside its vitest log under `implementer-cycle-2/red|green/` and each proof row cites the case-log path and the row it relies on. The cycle-1 case logs were also copied into `implementer-cycle-1/green/` so the earlier cut no longer depends on hand preservation.",
    "The fix keeps the reviewer's verified behaviour intact: `LOAD-DELTA-APPLY` and `LOAD-DELTA-TIMING` reproduce 42/3-at-revision-2/25 tombstones/5 pending jobs/0 statements on an identical export/67 timed statements on the changed one, exactly as before."
  ]
}
```
