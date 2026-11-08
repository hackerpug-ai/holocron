# LOAD-002 — Load the exported archive content into the rehearsal D1 in resumable chunks, with search rebuilt after the load and no creation writer

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Wave: C
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0

Commit: fcf04b1901d329b83f1e4340e4d9e12939b7e72e
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** The rehearsal archive must hold exactly the old system's documents, sources, passages, file objects and attachments before any count can be compared. The loader must survive being killed mid-load, must refuse a row the archive cannot hold, and must leave every imported document with no creation writer.

**Why it matters.** Gate steps 11 to 14 read what this loader wrote: the `d1-import:` stage line, the rerun line `already complete — nothing changed`, the document count with `with_writer` 0, and the full-text hit and tombstone counts. Counts, the share-link check and the vector check all start from these rows.

**Current.** `packages/platform/src/migrate/load/d1-import.ts` does not exist. MOVE-011 creates the import bundle reader and the empty `stage-list.ts`, and LOAD-001 creates the D1 REST client. Today nothing writes bundle rows into D1.

**Desired.** `importExport(bundleDir, target)` loads each moving table in dependency order through bound-parameter batches of at most 2 MB, skips chunks already committed, refuses an over-limit or writer-carrying row before any send, rebuilds and integrity-checks `passages_fts` after the last chunk, and is registered as stage `d1-import` at order 20.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Insert with `ON CONFLICT(id) DO NOTHING`, never `INSERT OR REPLACE`: a replace fires the passages delete trigger and writes `vector_tombstones`.
- MUST: Measure the row guard in bytes with `MAX_ROW_BYTES` read from `packages/archive/src/door/limits.ts` (8,323,072), refuse an over-limit document before any chunk is sent, and name its id and both numbers.
- MUST: Leave `writer_client_id` and `last_editor_client_id` NULL on every imported document, and refuse a bundle line that carries either, naming the line.
- MUST: Rebuild `passages_fts` and run its `integrity-check` after the last chunk, and make `verify` compare each table's destination count with the bundle manifest's `rows`.
- MUST: Register stage `d1-import` in `stage-list.ts` at order 20 and return the summary `<n> documents, <n> sources, <n> passages, <n> file objects, <n> attachments loaded; full-text index rebuilt (integrity ok)`.
- NEVER: Import `client_keys`, `fulcrum_deliveries`, `research_requests` or any embedding column.
- NEVER: Mint or change a share token: `share_token` and `is_public` are copied from the bundle row byte for byte, never through `share_document`.
- NEVER: Truncate content to fit, or skip a refused row and continue.
- STRICTLY: Stage entries are `{name, order, run, verify}` and the runner sorts them by `order`, so landing order never changes run order. Read rows only through MOVE-011's `bundle.ts` reader.
- STRICTLY: A re-run on a loaded archive writes nothing and the runner prints `already complete — nothing changed`; after one deleted row it loads only that row.
- STRICTLY: The platform zone may not import `packages/archive` code: read `wrangler.jsonc` as data and talk to D1 through the REST client.

## SPECIFICATION

**Objective:** Load the bundle's documents, sources, passages, file objects and attachments into the rehearsal D1 in resumable chunks, refuse any row the archive cannot hold, rebuild the full-text index afterwards, and leave every imported document with no creation writer.

**Success state:** `load-d1-import.test.ts` passes its three cases on a private D1: a killed load resumes with the exact line counts and no duplicate id; a document one byte over the limit is refused with exit 1 and nothing written, and one at the limit loads; every imported document has `writer_client_id` NULL, the tombstone table stays empty and `passages_fts` answers a word search.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **private_stack** (cli): A private Cloudflare stack the test builds for itself through the LOAD-001 factory: D1 `holocron-archive-it-<run>` with migrations 0001, 0002 and 0003 applied by `wrangler d1 migrations apply --remote`, a Vectorize index `holocron-archive-it-<run>` (1024 dimensions, cosine, metadata indexes category, research_type, status), and an R2 bucket `holocron-files-it-<run>`. All three are deleted in afterAll.
  - 0 rows in documents, sources, passages, file_objects, document_assets and embedding_jobs
  - vectorCount 0 on the index
  - 0 objects in the bucket
- **export_corpus_40** (migration_fixture): An export directory the test writes from 40 real markdown files under `.spec/prds/archive-fulcrum-split/`: one `documents.jsonl` line per file in the D1 column shapes of migration 0001 (status `ready`, writer_client_id null), one `sources.jsonl` line per document, and `passages.jsonl` lines produced by the real `chunkDocument` of `packages/archive/src/ingest/chunk.ts` (2048-character windows, 256 overlap). It stands in for the transform's output files and is not a recorded answer.
  - 40 lines in documents.jsonl
  - 40 lines in sources.jsonl
  - at least 40 lines in passages.jsonl, each text at most 2048 characters
  - 0 lines with a non-null writer_client_id

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A killed load resumes without a duplicate and the stage is registered [PRIMARY]

**GIVEN** a private stack and a 40-document bundle (`export_corpus_40`) written through `bundle.ts`  
**WHEN** the loader runs in a child process with a chunk budget that gives at least 6 passages chunks, is killed with SIGKILL after some passages are committed, and is started again on the same bundle  
**THEN** the second run exits 0 printing a `skipped` line with a chunk count above 0, documents 40, sources 40 and passages equal the bundle's line count, no id repeats, and `stage-list.ts` lists `d1-import` directly after `export`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-d1-import.test.ts` |
| Test function | `LOAD-IMPORT-RESUME` |
| Tier | `integration` |
| Verification service | the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, loaded by the real loader from NDJSON files built from real PRD markdown with the real chunker |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-RESUME"` |
| Positive example | the loader is killed with SIGKILL after about half the passages chunks; the rerun prints `skipped` for the committed chunks, finishes, and `SELECT count(*)` for documents, sources and passages equals the line counts of the three NDJSON files `stage-list.ts` lists `d1-import` directly after `export`, and its `verify` is false after one row is deleted and true after the rerun. |
| RED input | a loader that re-sends every chunk on a second run fails with `UNIQUE constraint failed: documents.id`, or doubles the rows of a table that has no unique key |

SCENARIO_SUMMARY: A load killed half way finishes on rerun with exact counts, and the stage sits at order 20.

### AC-2 — A row the archive cannot hold is refused by name before anything is sent

**GIVEN** the same private stack and a bundle whose one document body is 8,323,073 bytes of 2-byte characters  
**WHEN** the loader runs, then runs again on a fresh stack with the body at exactly 8,323,072 bytes  
**THEN** the first run exits 1 naming the document id with `8323073` and `8323072` and leaves 0 documents; the second run exits 0 and reads back `8323072` bytes

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-d1-import.test.ts` |
| Test function | `LOAD-IMPORT-ROW-GUARD` |
| Tier | `integration` |
| Verification service | the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, loaded by the real loader from NDJSON files built from real PRD markdown with the real chunker |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-ROW-GUARD"` |
| Positive example | the same export with that document refused before any send: exit 1, output names the document id with `8323073` and `8323072`, and the destination holds 0 rows; with the content at exactly 8,323,072 bytes the document loads and reads back `8323072` bytes |
| RED input | a document whose `content` is 8,323,073 bytes (one past `MAX_ROW_BYTES`) is sent to D1 and comes back `SQLITE_TOOBIG`, after earlier chunks already committed |

SCENARIO_SUMMARY: A document one byte over the limit is refused before any send and one at the limit loads.

### AC-3 — Imported documents keep no creation writer and search is rebuilt

**GIVEN** the same private stack and the 40-document bundle  
**WHEN** the loader runs, the FTS5 `rebuild` and `integrity-check` run, and a second bundle with a `writer_client_id` on one line is loaded on a fresh stack  
**THEN** the writer query and the tombstone query return 0, a word search on `passages_fts` returns at least 1 hit, both FTS commands complete, and the edited run exits 1 naming that line and `writer_client_id`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-d1-import.test.ts` |
| Test function | `LOAD-IMPORT-WRITER-NULL-FTS` |
| Tier | `integration` |
| Verification service | the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, loaded by the real loader from NDJSON files built from real PRD markdown with the real chunker |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-WRITER-NULL-FTS"` |
| Positive example | after the load, `writer_client_id` and `last_editor_client_id` are NULL on all 40 documents, `INSERT INTO passages_fts(passages_fts) VALUES('rebuild')` and then `INSERT INTO passages_fts(passages_fts, rank) VALUES('integrity-check', 1)` both succeed, and `SELECT count(*) FROM passages_fts WHERE passages_fts MATCH 'archive'` is at least 1; an export line carrying a non-null `writer_client_id` is refused naming that line |
| RED input | a loader that fills `writer_client_id` with its own client id, or never rebuilds `passages_fts`, so `SELECT count(*) FROM documents WHERE writer_client_id IS NOT NULL` is above 0 or a word search finds nothing |

SCENARIO_SUMMARY: No imported document names a writer, no tombstone appears, and the word index answers after the load.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The second run exits 0 when the first run was killed after some passages committed. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-RESUME"` |
| TC-2 | The second run prints a `skipped` line with a chunk count above 0 when the first run was killed after some passages committed. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-RESUME"` |
| TC-3 | Documents count 40 when the second run has finished. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-RESUME"` |
| TC-4 | Passages equal the bundle's line count when the second run has finished. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-RESUME"` |
| TC-5 | No passage id repeats when the second run has finished. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-RESUME"` |
| TC-6 | `stage-list.ts` lists `d1-import` directly after `export` when the test reads the stage list. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-RESUME"` |
| TC-7 | The stage `verify` is false when one document row has been deleted. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-RESUME"` |
| TC-8 | The stage `verify` is true when the rerun has restored the deleted row. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-RESUME"` |
| TC-9 | The run exits 1 when one body is one byte over the limit. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-ROW-GUARD"` |
| TC-10 | The output names the document id, `8323073` and `8323072` when one body is one byte over the limit. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-ROW-GUARD"` |
| TC-11 | The destination holds 0 documents when the over-limit bundle was refused. | AC-2 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-ROW-GUARD"` |
| TC-12 | The document reads back `8323072` bytes when its body is exactly at the limit. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-ROW-GUARD"` |
| TC-13 | The writer query returns 0 when the 40-document bundle is loaded. | AC-3 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-WRITER-NULL-FTS"` |
| TC-14 | `vector_tombstones` counts 0 when the load has finished. | AC-3 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-WRITER-NULL-FTS"` |
| TC-15 | `passages_fts` returns at least 1 hit for `archive` when the rebuild has run. | AC-3 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-WRITER-NULL-FTS"` |
| TC-16 | The run exits 1 when a bundle line carries a writer id. | AC-3 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-WRITER-NULL-FTS"` |
| TC-17 | The output names the line number and `writer_client_id` when a bundle line carries a writer id. | AC-3 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-WRITER-NULL-FTS"` |

## READING LIST (canonical pattern first)

- packages/archive/migrations/0001_door_v1.sql :42-152 — documents, sources, passages tables and the passages_fts external-content table with its three triggers
- packages/archive/src/door/limits.ts :1-65 — DOOR-013's measured row cap: MAX_ROW_BYTES 8,323,072 through one bound parameter; literal statements cap at 100 KB
- packages/archive/migrations/0003_embedding_and_research.sql :46-72 — vector_tombstones and its delete trigger, which an INSERT OR REPLACE would fire; the importer must use ON CONFLICT DO NOTHING
- packages/archive/src/door/tools/documents.ts :160-185 — the exact INSERT statements the door writes, to keep column spelling identical

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/load/d1-import.ts (NEW)
- packages/platform/src/migrate/stage-list.ts (MODIFY)
- packages/platform/tests/integration/migrate/load-d1-import.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/migrate/*.ts outside load/ and stage-list.ts - MOVE's modules; this task adds one registration line to stage-list.ts and nothing else there
- packages/archive/** - the archive's schema and code are read, never changed
- packages/platform/src/cli/** - this task registers no command; the runner calls its stage
- packages/web/** - untouched

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01
- **prd**: UC-MIGR-01 AC-2, T-MIGR-002, CAP-MIGR-01, planning-defaults: Authority (imported rows carry no creation writer), risk 13
- **provide**: `importExport(dir, target)`: loads documents, sources, passages, file_objects and document_assets NDJSON into a D1 in dependency order through bound-parameter batches of at most 2 MB, skips chunks already committed, refuses an over-limit or writer-carrying row before any send, runs the FTS5 rebuild and integrity-check after the last chunk, and returns per-table row counts and rows per second
- **provide**: Stage `d1-import` registered in `stage-list.ts` at order 20 (after `export`, before `r2-upload`). Its `run` calls `importExport` and returns the summary `<n> documents, <n> sources, <n> passages, <n> file objects, <n> attachments loaded; full-text index rebuilt (integrity ok)`. Its `verify` passes only when every table's destination row count equals the bundle manifest's `rows` and `integrity-check` on `passages_fts` is ok, so a rerun on a loaded archive makes the runner print `already complete — nothing changed`, and a rerun after one deleted row loads only that row.
- **consume**: the transform's NDJSON files in the D1 column shapes of `migrations/0001_door_v1.sql` (documents, sources, passages, file_objects, document_assets), one JSON object per line
- **consume**: `MAX_ROW_BYTES` from `packages/archive/src/door/limits.ts` (DOOR-013)
- **consume**: MOVE-011's `bundle.ts` reader of `<snapshot>/bundle/` and its stage runner and `stage-list.ts` registration shape (`{name, order, run, verify}`)
- **boundary_contract**: rows are inserted with ON CONFLICT(id) DO NOTHING, never INSERT OR REPLACE, so the passages delete trigger and `vector_tombstones` stay untouched
- **boundary_contract**: `writer_client_id` and `last_editor_client_id` stay NULL on every imported document
- **boundary_contract**: no `client_keys`, `fulcrum_deliveries` or `research_requests` row is ever imported
- **boundary_contract**: the test writes its bundle through MOVE-011's `bundle.ts` writer and loads it through the reader; it never hand-writes bundle files, and it reads the stage back from `stage-list.ts` by name

## DESIGN / CODE PATTERN

- Reference: packages/archive/migrations/0001_door_v1.sql (documents, sources, passages, passages_fts triggers)
- Reference: packages/archive/src/door/limits.ts (MAX_ROW_BYTES)
- Reference: .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Authority: imported rows carry no creation writer)
- CHUNKS: tables load in dependency order documents, sources, passages, file_objects, document_assets. A chunk is one D1 batch, at most 2 MB of bound parameters; the committed-chunk record lives in the destination (ON CONFLICT plus a count read), so the loader never trusts its own send counter.
- RESUME: a killed run reads the destination, skips committed chunks, prints a line starting `skipped` with the chunk count, and finishes. `verify` is the same destination read.
- FTS: the open measurement for the first RED is whether D1 accepts `INSERT INTO passages_fts(passages_fts) VALUES('rebuild')` and `INSERT INTO passages_fts(passages_fts, rank) VALUES('integrity-check', 1)` over the REST endpoint.
- SIZE: the largest document body is 90,630 bytes and the largest passage 3,806, far below the limit, so the guard never trips on real data; it exists so a future oversize row fails by name.

## AGENT INSTRUCTIONS (TDD Flow)

Read migration 0001, `limits.ts` and the document INSERT statements in `documents.ts`. Write `load-d1-import.test.ts` first and capture each case's RED: a loader that re-sends every chunk, a guard that counts characters, and a loader that stamps its own client id. Then write `d1-import.ts` and the one line in `stage-list.ts`, and turn the three cases GREEN. The test builds its bundle through MOVE-011's `bundle.ts` writer from 40 real PRD markdown files and the real `chunkDocument`; it never hand-writes bundle files.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-RESUME"` | exit non-zero: a second run duplicates rows or fails with `UNIQUE constraint failed: documents.id` | the tree as it stands before this task's code, with the test written |
| RED AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-ROW-GUARD"` | exit non-zero: the 8,323,073-byte document is sent and D1 answers `SQLITE_TOOBIG` after earlier chunks committed | the tree as it stands before this task's code, with the test written |
| RED AC-3 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-WRITER-NULL-FTS"` | exit non-zero: the loader stamps a writer id, skips the FTS rebuild or copies a writer-carrying line | the tree as it stands before this task's code, with the test written |
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-RESUME"` | exit 0 | the loader is killed with SIGKILL after about half the passages chunks; the rerun prints `skipped` for the committed chunks, finishes, and `SELECT count(*)` for documents, sources and passages equals the line counts of the three NDJSON files `stage-list.ts` lists `d1-import` directly after `export`, and its `verify` is false after one row is deleted and true after the rerun. |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-ROW-GUARD"` | exit 0 | the same export with that document refused before any send: exit 1, output names the document id with `8323073` and `8323072`, and the destination holds 0 rows; with the content at exactly 8,323,072 bytes the document loads and reads back `8323072` bytes |
| GREEN AC-3 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t "LOAD-IMPORT-WRITER-NULL-FTS"` | exit 0 | after the load, `writer_client_id` and `last_editor_client_id` are NULL on all 40 documents, `INSERT INTO passages_fts(passages_fts) VALUES('rebuild')` and then `INSERT INTO passages_fts(passages_fts, rank) VALUES('integrity-check', 1)` both succeed, and `SELECT count(*) FROM passages_fts WHERE passages_fts MATCH 'archive'` is at least 1; an export line carrying a non-null `writer_client_id` is refused naming that line |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/load/d1-import.ts packages/platform/src/migrate/stage-list.ts packages/platform/tests/integration/migrate/load-d1-import.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports nothing from `packages/archive` source |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: A checkpointed bound-parameter D1 loader with a row guard and an FTS5 rebuild is Cloudflare D1 work, and its stage registration follows the Workers CLI the same record family already owns.

## EVIDENCE GATES

- the three cases' RED and GREEN logs under `.tmp/LOAD-002/cycle-N/`
- the kill-and-resume log holding the `skipped` line and the final counts
- the FTS `rebuild` and `integrity-check` output
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the INSERTs use `ON CONFLICT(id) DO NOTHING` and no `INSERT OR REPLACE` exists in `d1-import.ts`
- the guard measures bytes, reads `MAX_ROW_BYTES` from `limits.ts` and refuses before the first send
- `verify` reads the destination and compares it with the bundle manifest; it does not count its own sends
- no writer id is ever set and a writer-carrying line is refused
- the only edit in `stage-list.ts` is the `d1-import` entry at order 20
- no import of `packages/archive` source (`pnpm fallow:boundaries`)
- `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** LOAD-001 (the D1 REST batch client in cf-api.ts and the private-stack factory its test builds a D1 with), MOVE-011 (the bundle reader and the stage list `d1-import` is registered in)
- **Blocks:** LOAD-003, LOAD-005

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/.rosetta/docs/cloudflare-workers/README.md
- ~/Projects/brain/.rosetta/docs/cloudflare-workers/anti-patterns.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

OPEN OWNER QUESTIONS (not decided): (1) the token permission question named in LOAD-001; (2) the gate sentence says 67 share tokens, the device held 72 on 2026-11-04 and the importer carries whatever the bundle holds, so the question is which number the gate reads; (3) chat history (137 conversations, 1,171 chat messages) and citations (164) have no destination table. The plan leaves them on the old system and MOVE-011's `LEFT_ON_OLD_SYSTEM` is the only list; this loader imports no such table. If the owner answers "move them now", this lens adds one record (a table migration and the import), about 5 points, and `d1-import` gains those tables.

WORDING: the stage line says `attachments` (the one label everywhere) and uses thousands separators from 1,000 up (`1,886 documents`). Steps 11 and 14 assert the counts by value.

The `delta:` and `import rate:` lines of the earlier plan are gone from `rehearse`. This function returns rows per second per table as data; LOAD-003 and MOVE-008 print timings.

Gate steps that observe this task: 11, 12, 13, 14, 20, 21, 22, 23, 25 and 30.

Sprint 01 and Sprint 02 tests this task changes: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LOAD-002",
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
   "description": "An export directory the test writes from 40 real markdown files under `.spec/prds/archive-fulcrum-split/`: one `documents.jsonl` line per file in the D1 column shapes of migration 0001 (status `ready`, writer_client_id null), one `sources.jsonl` line per document, and `passages.jsonl` lines produced by the real `chunkDocument` of `packages/archive/src/ingest/chunk.ts` (2048-character windows, 256 overlap). It stands in for the transform's output files and is not a recorded answer.",
   "seed_method": "migration_fixture",
   "records": [
    "40 lines in documents.jsonl",
    "40 lines in sources.jsonl",
    "at least 40 lines in passages.jsonl, each text at most 2048 characters",
    "0 lines with a non-null writer_client_id"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a private stack and a 40-document bundle (`export_corpus_40`) written through `bundle.ts` WHEN the loader runs in a child process with a chunk budget that gives at least 6 passages chunks, is killed with SIGKILL after some passages are committed, and is started again on the same bundle THEN the second run exits 0 printing a `skipped` line with a chunk count above 0, documents 40, sources 40 and passages equal the bundle's line count, no id repeats, and `stage-list.ts` lists `d1-import` directly after `export`",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-d1-import.test.ts",
   "test_function": "LOAD-IMPORT-RESUME",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-RESUME\"",
   "positive_example": "the loader is killed with SIGKILL after about half the passages chunks; the rerun prints `skipped` for the committed chunks, finishes, and `SELECT count(*)` for documents, sources and passages equals the line counts of the three NDJSON files `stage-list.ts` lists `d1-import` directly after `export`, and its `verify` is false after one row is deleted and true after the rerun.",
   "red_input": "a loader that re-sends every chunk on a second run fails with `UNIQUE constraint failed: documents.id`, or doubles the rows of a table that has no unique key",
   "test_tier": "integration",
   "verification_service": "the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, loaded by the real loader from NDJSON files built from real PRD markdown with the real chunker",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, loaded by the real loader from NDJSON files built from real PRD markdown with the real chunker",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the loader keeps no committed-chunk record and the destination has no ON CONFLICT guard, so the rerun duplicates or fails",
      "each chunk is several transactions, so a kill leaves half a chunk and the count is off by a few rows",
      "the loader counts its own sends instead of reading the destination, so a lost chunk is never noticed",
      "the loader reports success when the process was killed before the last chunk",
      "the step under test is a no-op that reports success while the real store stays empty",
      "the stage is not registered, so `holo migrate rehearse` exports and never loads the archive"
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
     "range": "anything that proves a killed import resumes to exactly the source row counts with no duplicate and no gap",
     "examples": [
      "destination counts equal NDJSON line counts after the rerun",
      "the rerun's skipped-chunk line"
     ]
    },
    "cases": [
     {
      "start_ref": "export_corpus_40",
      "action": {
       "actor": "cli_user",
       "steps": [
        "create the private stack and start the loader on the export directory in a child process, passing a chunk byte budget small enough to give at least 6 chunks for passages",
        "poll the destination until `SELECT count(*) FROM passages` is above 0 and below the passages line count, then SIGKILL the child",
        "start the loader again on the same directory and wait for exit",
        "read `SELECT count(*) FROM documents`, `sources`, `passages` and `SELECT count(*) FROM (SELECT id FROM passages GROUP BY id HAVING count(*) > 1)`"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `0` on the second run and a line starting `skipped` with a chunk count above 0",
        "documents `40`, sources `40`, and passages equal to the line count of `passages.jsonl`",
        "the duplicate-id query returns `0`",
        "`stage-list.ts` lists `d1-import` directly after `export`, and its `verify` is false after one row is deleted and true after the rerun."
       ],
       "must_not_observe": [
        "a destination count above its NDJSON line count",
        "`UNIQUE constraint failed` in the second run's output",
        "a destination passages count of `0`"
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
   "description": "GIVEN the same private stack and a bundle whose one document body is 8,323,073 bytes of 2-byte characters WHEN the loader runs, then runs again on a fresh stack with the body at exactly 8,323,072 bytes THEN the first run exits 1 naming the document id with `8323073` and `8323072` and leaves 0 documents; the second run exits 0 and reads back `8323072` bytes",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-d1-import.test.ts",
   "test_function": "LOAD-IMPORT-ROW-GUARD",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-ROW-GUARD\"",
   "positive_example": "the same export with that document refused before any send: exit 1, output names the document id with `8323073` and `8323072`, and the destination holds 0 rows; with the content at exactly 8,323,072 bytes the document loads and reads back `8323072` bytes",
   "red_input": "a document whose `content` is 8,323,073 bytes (one past `MAX_ROW_BYTES`) is sent to D1 and comes back `SQLITE_TOOBIG`, after earlier chunks already committed",
   "test_tier": "integration",
   "verification_service": "the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, loaded by the real loader from NDJSON files built from real PRD markdown with the real chunker",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, loaded by the real loader from NDJSON files built from real PRD markdown with the real chunker",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the guard measures characters, so a multibyte document passes the guard and D1 refuses it",
      "the guard runs per chunk after earlier chunks were sent, leaving a partial load",
      "the limit is typed as a literal instead of read from `MAX_ROW_BYTES`, so a re-measurement never reaches the importer",
      "the loader truncates the content to fit instead of refusing",
      "the step under test is a no-op that reports success while the real store stays empty"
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
     "range": "anything that proves an over-limit row is refused whole, by id, before anything is written, and a row at the limit loads byte-identical",
     "examples": [
      "the refusal line with both numbers",
      "the byte-length read-back"
     ]
    },
    "cases": [
     {
      "start_ref": "export_corpus_40",
      "action": {
       "actor": "cli_user",
       "steps": [
        "replace one document's `content` in `documents.jsonl` with 8,323,073 bytes made of 2-byte characters so the character count is under the limit and the byte count is over it",
        "run the loader and read `SELECT count(*) FROM documents`",
        "replace the content with exactly 8,323,072 bytes, run the loader on a fresh private stack, and read `SELECT length(CAST(content AS BLOB)) AS bytes FROM documents WHERE id = '<that id>'`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first run exits `1`, names the document id, and prints `8323073` and `8323072`",
        "the first run leaves `0` rows in documents",
        "the second run exits `0` and `bytes` is `8323072`"
       ],
       "must_not_observe": [
        "`SQLITE_TOOBIG` in any output",
        "a documents count above `0` after the refused run"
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
   "description": "GIVEN the same private stack and the 40-document bundle WHEN the loader runs, the FTS5 `rebuild` and `integrity-check` run, and a second bundle with a `writer_client_id` on one line is loaded on a fresh stack THEN the writer query and the tombstone query return 0, a word search on `passages_fts` returns at least 1 hit, both FTS commands complete, and the edited run exits 1 naming that line and `writer_client_id`",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-d1-import.test.ts",
   "test_function": "LOAD-IMPORT-WRITER-NULL-FTS",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-WRITER-NULL-FTS\"",
   "positive_example": "after the load, `writer_client_id` and `last_editor_client_id` are NULL on all 40 documents, `INSERT INTO passages_fts(passages_fts) VALUES('rebuild')` and then `INSERT INTO passages_fts(passages_fts, rank) VALUES('integrity-check', 1)` both succeed, and `SELECT count(*) FROM passages_fts WHERE passages_fts MATCH 'archive'` is at least 1; an export line carrying a non-null `writer_client_id` is refused naming that line",
   "red_input": "a loader that fills `writer_client_id` with its own client id, or never rebuilds `passages_fts`, so `SELECT count(*) FROM documents WHERE writer_client_id IS NOT NULL` is above 0 or a word search finds nothing",
   "test_tier": "integration",
   "verification_service": "the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, loaded by the real loader from NDJSON files built from real PRD markdown with the real chunker",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real Cloudflare D1 REST API against a private D1 from the LOAD-001 factory, loaded by the real loader from NDJSON files built from real PRD markdown with the real chunker",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the loader stamps its own client id as writer, so imported documents read as written after the split",
      "the FTS rebuild is skipped, so lexical search returns nothing after the load",
      "the loader accepts an export line with a writer id and copies it through",
      "the vector_tombstones table gains rows because the loader deletes and re-inserts passages"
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
     "range": "anything that proves imported rows keep a null creation writer, the lexical index answers after the load, and nothing was deleted",
     "examples": [
      "db read-backs of the writer columns",
      "the FTS MATCH count"
     ]
    },
    "cases": [
     {
      "start_ref": "export_corpus_40",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the loader on the 40-document export",
        "read `SELECT count(*) FROM documents WHERE writer_client_id IS NOT NULL OR last_editor_client_id IS NOT NULL`, `SELECT count(*) FROM vector_tombstones`, and `SELECT count(*) AS hits FROM passages_fts WHERE passages_fts MATCH 'archive'`",
        "run the FTS5 `rebuild` and `integrity-check` commands through the client",
        "edit one `documents.jsonl` line to carry `\"writer_client_id\":\"c-importer\"` and run the loader on a fresh private stack"
       ]
      },
      "end_state": {
       "must_observe": [
        "the writer query returns `0` and the tombstone query returns `0`",
        "`hits` is at least `1`",
        "`rebuild` and `integrity-check` complete without an error",
        "the edited run exits `1` and names that line number and `writer_client_id`"
       ],
       "must_not_observe": [
        "a `writer_client_id` of `c-importer` in the destination",
        "`hits` of `0`"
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
   "description": "The second run exits 0 when the first run was killed after some passages committed.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-RESUME\"",
   "positive_example": "exit `0`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The second run prints a `skipped` line with a chunk count above 0 when the first run was killed after some passages committed.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-RESUME\"",
   "positive_example": "a `skipped` line with a count above `0`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Documents count 40 when the second run has finished.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-RESUME\"",
   "positive_example": "documents `40`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Passages equal the bundle's line count when the second run has finished.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-RESUME\"",
   "positive_example": "passages equal the line count"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "No passage id repeats when the second run has finished.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-RESUME\"",
   "positive_example": "the duplicate-id query returns `0`"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "`stage-list.ts` lists `d1-import` directly after `export` when the test reads the stage list.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-RESUME\"",
   "positive_example": "`export`, then `d1-import`"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The stage `verify` is false when one document row has been deleted.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-RESUME\"",
   "positive_example": "false"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The stage `verify` is true when the rerun has restored the deleted row.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-RESUME\"",
   "positive_example": "true"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "The run exits 1 when one body is one byte over the limit.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-ROW-GUARD\"",
   "positive_example": "exit `1`"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "The output names the document id, `8323073` and `8323072` when one body is one byte over the limit.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-ROW-GUARD\"",
   "positive_example": "id and both numbers"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "The destination holds 0 documents when the over-limit bundle was refused.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-ROW-GUARD\"",
   "positive_example": "documents `0`"
  },
  {
   "id": "TC-12",
   "type": "test_criterion",
   "description": "The document reads back `8323072` bytes when its body is exactly at the limit.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-ROW-GUARD\"",
   "positive_example": "`bytes` is `8323072`"
  },
  {
   "id": "TC-13",
   "type": "test_criterion",
   "description": "The writer query returns 0 when the 40-document bundle is loaded.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-WRITER-NULL-FTS\"",
   "positive_example": "`writer_client_id` NULL on all 40"
  },
  {
   "id": "TC-14",
   "type": "test_criterion",
   "description": "`vector_tombstones` counts 0 when the load has finished.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-WRITER-NULL-FTS\"",
   "positive_example": "tombstones `0`"
  },
  {
   "id": "TC-15",
   "type": "test_criterion",
   "description": "`passages_fts` returns at least 1 hit for `archive` when the rebuild has run.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-WRITER-NULL-FTS\"",
   "positive_example": "`hits` of at least `1`"
  },
  {
   "id": "TC-16",
   "type": "test_criterion",
   "description": "The run exits 1 when a bundle line carries a writer id.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-WRITER-NULL-FTS\"",
   "positive_example": "exit `1`"
  },
  {
   "id": "TC-17",
   "type": "test_criterion",
   "description": "The output names the line number and `writer_client_id` when a bundle line carries a writer id.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-d1-import.test.ts -t \"LOAD-IMPORT-WRITER-NULL-FTS\"",
   "positive_example": "line number and column name"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/migrate/load/d1-import.ts (NEW)",
   "packages/platform/src/migrate/stage-list.ts (MODIFY)",
   "packages/platform/tests/integration/migrate/load-d1-import.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/platform/src/migrate/*.ts outside load/ and stage-list.ts - MOVE's modules; this task adds one registration line to stage-list.ts and nothing else there",
   "packages/archive/** - the archive's schema and code are read, never changed",
   "packages/platform/src/cli/** - this task registers no command; the runner calls its stage",
   "packages/web/** - untouched"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->

## Handoff

```json
{
  "task": "LOAD-002",
  "commit_sha": "860a1ccefaa25aa3a1dbc7962f8e61eeddb9391a",
  "done": "Built LOAD-002: `packages/platform/src/migrate/load/d1-import.ts` (NEW), the `d1-import` stage registered in `stage-list.ts` at order 20, and `packages/platform/tests/integration/migrate/load-d1-import.test.ts` (NEW) with the three named cases. `importExport(bundleDir, target)` / `importBundle(bundle, target)` load documents, sources, passages, file_objects and document_assets in dependency order through bound-parameter batches of at most 2 MB — one REST `batch` per chunk, so a chunk commits whole or not at all. The committed-chunk record is the destination: a rerun reads the key columns out of D1, counts the chunks whose every row is already there, prints the `skipped` line and sends only the rest; every insert is `ON CONFLICT(id) DO NOTHING` (composite key on document_assets) and no `INSERT OR REPLACE` exists. A bundle is refused whole, before the first send, when a `document.content` exceeds `MAX_ROW_BYTES` (read as data out of `packages/archive/src/door/limits.ts` = 8,323,072) or a document carries `writer_client_id`/`last_editor_client_id` — by id and both numbers, or by line number. After the last chunk `passages_fts` is rebuilt and integrity-checked; the stage's `verify` compares each table's destination count with the bundle manifest's `rows` plus that integrity check. All three cases were RED against the tree before the module existed (collection failure, exit 1, per case) and GREEN after, each verifying through real D1 queries against its own throwaway stack, with every stack and bucket deleted (leftover sweep clean). Root typecheck, platform-src typecheck, biome and fallow:boundaries all exit 0 on the committed tree.",
  "deviations": [
    "The fixture `export_corpus_40` carries one file object and one `document_assets` row beyond the three parts its description names (justified under assumptions); every named record still holds and is asserted.",
    "The row-guard case's oversize document keeps the passages of its original text instead of re-chunking the 8 MB body."
  ],
  "concerns": [
    "The reused LOAD-001 harness writes its per-run `wrangler.jsonc` under `.tmp/LOAD-001/private-stacks`, so a LOAD-002 run leaves a LOAD-001-named scratch directory. The harness is outside this task's WRITE-ALLOWED set, so it was used unmodified.",
    "`importBundle` holds every row of a table in memory (`openBundle` already parses the whole bundle eagerly) and reads the table's key set into a `Set` before sending. Fine for the measured corpus (1,886 documents) but it is not a streaming loader; a much larger archive would want the key read paginated.",
    "`verifyImported` runs the FTS5 `integrity-check` on every call, including a rerun that is about to be skipped. It is one statement, but on a much larger passage set it is a scan the runner pays at the top of every stage pass.",
    "A Cloudflare non-SQL failure inside the child process (e.g. `CF_API_AUTH`) exits 1, the same code a bundle refusal uses; the message distinguishes them, the exit code does not."
  ],
  "findings": [
    "D1 accepts the FTS5 special commands over the REST endpoint — the task's stated open measurement: `INSERT INTO passages_fts(passages_fts) VALUES('rebuild')` and `INSERT INTO passages_fts(passages_fts, rank) VALUES('integrity-check', 1)` both complete through one `batch`, and `SELECT count(*) FROM passages_fts WHERE passages_fts MATCH 'archive'` returned 480 hits post-load.",
    "A `document.content` of exactly 8,323,072 bytes travels through one bound parameter shaped as `{batch:[{sql,params}]}`, is accepted, and reads back as `length(CAST(content AS BLOB)) = 8323072`; the door's 64 KiB headroom assumption holds for these row shapes on this stack. The same body is 4,161,536 characters, so a character-counting guard would have passed it — the byte measurement is what refuses the 8,323,073-byte twin.",
    "One batch per chunk plus `ON CONFLICT DO NOTHING` makes the resume exact: killing the loader after 31 of 516 passages left 20 passages chunks of which the rerun skipped 15 and sent 5, produced `skipped 15 committed chunk(s)`, 516 passages, and 0 repeated ids.",
    "The row guard before the first send is what keeps a refusal clean: the over-limit run exited 1 naming `document 00000000-0000-4000-8000-000000000007` with `8323073`/`8323072` and left `0` documents, so no earlier chunk of the 40-document table committed."
  ],
  "scope_impact": [],
  "feedback": [
    "One stale throwaway D1 from an earlier LOAD-001 cycle is still on the account: `holocron-archive-it-verified-157s-mw7tlzwu` (uuid `cf68b2fd-209d-447e-ad86-20b80ef58f1d`). It is not this task's resource and was left alone; the sprint sweep should delete it.",
    "The private-stack harness hardcodes `.tmp/LOAD-001/private-stacks` as its scratch root, so every later LOAD task's runs are filed under LOAD-001. A one-line `scratchRoot` option would let each task keep its own, but the file is outside this task's WRITE-ALLOWED set."
  ]
}
```
