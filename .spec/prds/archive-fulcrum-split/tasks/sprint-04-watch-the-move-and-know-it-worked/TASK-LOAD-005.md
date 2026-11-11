# LOAD-005 — Re-create every passage vector through the remote embedding service before the switch and prove the index holds exactly the migrated passages

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Wave: D
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0

Commit: fcf04b1901d329b83f1e4340e4d9e12939b7e72e
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** The old system's search vectors do not move: the new archive re-creates every passage vector through its own remote embedding service before the switch. The proof that the move worked needs the index to hold exactly the migrated passages, by id, and needs the local fleet to have been asked for none of them.

**Why it matters.** Gate steps 16 to 19 observe this task: the queue wait, `vectorCount`, the jobs by status and space, and `holo migrate vectors`. Step 20 asks the door for one migrated passage by its own re-created vector; steps 21 to 25 compare search results.

**Current.** `packages/platform/src/migrate/load/reembed.ts` does not exist and `stage-list.ts` has no `embed-queue` entry. Sprint 02's D1-owned worker (`runEmbeddingJobs`, minute cron, 25 jobs a pass) already embeds a pending job's passages into the pinned space `cf-bge-large-en-v1.5`.

**Desired.** `enqueueEmbeddingBackfill` inserts one pending job per document that lacks one and is registered as stage `embed-queue` at order 40; `verifyVectorCompleteness` polls Vectorize and compares D1's passage ids with the index's ids; `holo migrate vectors --env rehearsal` prints the report.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Enqueue with one set-based statement that inserts a pending `embedding_jobs` row at the document's current revision for every document that lacks one, so it can run twice.
- MUST: Compare exact passage ids, not counts: `SELECT id FROM passages` against the pages of `wrangler vectorize list-vectors --json` read in the D1's namespace from `embedding_state`.
- MUST: Poll Vectorize for up to 300 seconds until `vectorCount` and `processedUpToMutation` stop changing before calling any vector missing.
- MUST: Print `vectors: P of P passages, missing 0, extra 0` and `local-fleet embedding calls: 0` and exit 0 only when both id lists are empty; otherwise print `vectors: P of Q passages, missing m, extra x` and `vectors: not complete` and exit 1.
- MUST: Register stage `embed-queue` in `stage-list.ts` at order 40 with `run` returning `queued <n> documents for embedding` and a `verify` that every document has a job at its current revision.
- NEVER: Copy a vector or an embedding column from the old system.
- NEVER: Import `inference/embed`, `inference/resolve-model` or `inference/telemetry` anywhere under `packages/platform/src/migrate/load/`.
- NEVER: Wait for the embedding inside `rehearse`: the stage only queues, and the rehearsal Worker's cron embeds.
- NEVER: Accept a count match as proof of completeness.
- STRICTLY: Stage entries are `{name, order, run, verify}` and the runner sorts them by `order`, so landing order never changes run order.
- STRICTLY: `holo migrate vectors` requires `--env`; with no `--env` it prints the production sentence of MOVE-011, and with `--env production` or `--env preview` it exits 2 printing `holo migrate vectors: only the rehearsal archive can be checked` before any request.
- STRICTLY: The local-fleet figure comes from the private Postgres `inference_telemetry` rows with role `embed`; the gate reads `local-fleet embedding calls: 0` from the same table.
- STRICTLY: That figure is counted only inside THIS archive's own window — `since` the instant its first `embedding_jobs` row was queued, `until` the instant the report read the ledger — and both ends are printed (`embedding window: since <iso> until <iso> — the first job this archive queued, to the moment this report read the ledger`) and carried in `--json` as `local_fleet_window_start` and `local_fleet_window_end`. An unscoped count is a property of whichever database `DATABASE_URL` names: measured 2026-11-10, the platform's ledger held 321 `embed` rows from other work and made a correct 220-of-220 rehearsal read `vectors: not complete`.
- STRICTLY: Residual the operator must know, and the reason both ends are printed: `inference_telemetry` has no column naming an archive, so a local-fleet call the platform made **for its own work** inside that interval is attributed to the move and fails a correct rehearsal. A nonzero figure is therefore read against the two printed instants; the real fix is a scoped ledger column, not a wider allowance. An archive that has queued no embedding job, or whose window would open before its own oldest content, refuses with exit 4 rather than printing a figure it did not measure.
- STRICTLY: The vectors are made only by the rehearsal Worker's minute cron; the flow test drives the real `runEmbeddingJobs` against the private stack.

## SPECIFICATION

**Objective:** Queue every migrated document for re-embedding through the remote service and prove, by exact passage id, that the index holds exactly the migrated passages with no embedding call to the local fleet.

**Success state:** `load-reembed.test.ts` passes both cases: after the backfill and the real worker's passes on a 40-document private corpus the report reads `vectors: P of P passages, missing 0, extra 0` and `local-fleet embedding calls: 0`, a gap with one missing and one extra id reads `vectors: not complete` with exit 1, and no file under `load/` imports the local fleet's embedding code.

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
- **embedded_corpus_world** (cli): `imported_corpus_world` after the LOAD-005 backfill: one `complete` embedding job per document and every passage vector present in the private index under the D1's namespace.
  - 40 rows in embedding_jobs, all `complete`, embedding_space_id `cf-bge-large-en-v1.5`
  - vectorCount equal to the passages count on the first index
  - 0 vectors on any second index

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Every migrated passage gets a remote vector and the index is checked by exact id [PRIMARY]

**GIVEN** the imported 40-document corpus in a private stack (`imported_corpus_world`) with no job queued, then the same corpus fully embedded (`embedded_corpus_world`) with one vector deleted and one foreign vector added  
**WHEN** the backfill runs, the real worker drains the queue, the verifier runs and the query is embedded and searched; then the verifier runs on the tampered index  
**THEN** the enqueue line reads `embedding jobs queued: 40`, every job is `complete` in `cf-bge-large-en-v1.5`, the report reads `vectors: P of P passages, missing 0, extra 0` and `local-fleet embedding calls: 0`, a query sharing no word with `00-planning-defaults.md` returns its passage in the top 10, and the tampered index reads `missing 1`, `extra 1`, `vectors: not complete` with exit 1

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-MIGR01-vectors-remote-before-switch` |
| Test file | `packages/platform/tests/integration/migrate/load-reembed.test.ts` |
| Test function | `FLOW-MIGR01-vectors-remote-before-switch` |
| Tier | `e2e` |
| Verification service | the real Workers AI model `@cf/baai/bge-large-en-v1.5` and the real Vectorize index of a private stack from the LOAD-001 factory, a real private D1, the real `runEmbeddingJobs` of packages/archive/src/embedding/worker.ts, and a real private Postgres database holding the platform `inference_telemetry` table |
| Surface policy | `.spec/e2e-policy/migrate-load-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| Positive example | after the backfill and the cron drain on the 40-document corpus, `vectors: P of P passages, missing 0, extra 0` and `local-fleet embedding calls: 0`; a query that shares no word with `00-planning-defaults.md` still returns one of its passages in the top 10 The same test reads `stage-list.ts` and finds `embed-queue` at order 40, and `bin/holo migrate vectors --env production` exits 2 printing `only the rehearsal archive can be checked`. |
| RED input | on the base tree `bin/holo migrate vectors --env production` prints the general migrate usage instead of the refusal, `stage-list.ts` has no `embed-queue`, and a backfill that enqueues only documents without passages leaves most passages without a vector |

SCENARIO_SUMMARY: Every passage has a remote vector by exact id, the local fleet saw no call, and a swapped id reads not complete although the counts match.

### AC-2 — No file in the loader can reach the local fleet

**GIVEN** the imported corpus world and the platform source tree  
**WHEN** ripgrep searches `packages/platform/src/migrate/load` and, as a control, `packages/platform/src/etl` for the fleet's embedding imports  
**THEN** the first search finds 0 lines and exits 1, and the control finds at least 1 line and exits 0

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-reembed.test.ts` |
| Test function | `LOAD-EMBED-NO-FLEET-IMPORT` |
| Tier | `integration` |
| Verification service | the real repository tree searched with the real ripgrep, beside the real telemetry count in the flow's test |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "LOAD-EMBED-NO-FLEET-IMPORT"` |
| Positive example | `rg -n "inference/(embed\|resolve-model\|telemetry)" packages/platform/src/migrate/load` prints no match and exits 1, while the same pattern over `packages/platform/src/etl` prints matches (the pattern can see imports at all) |
| RED input | a `reembed.ts` or any file under `packages/platform/src/migrate/load/` that imports `inference/embed`, `inference/resolve-model` or `inference/telemetry` can reach the local fleet |

SCENARIO_SUMMARY: The check can see imports at all, and the loader has none.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The enqueue line reads `embedding jobs queued: 40` when the backfill runs on the imported 40-document corpus. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| TC-2 | Every `embedding_jobs` row is `complete` with space `cf-bge-large-en-v1.5` when the real worker has drained the queue. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| TC-3 | The report reads `vectors: P of P passages, missing 0, extra 0` when the index holds exactly the passage ids. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| TC-4 | `wrangler vectorize info` shows `vectorCount` equal to P when the verifier has finished. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| TC-5 | The top 10 includes a passage of `00-planning-defaults.md` when the query shares no word with that document. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| TC-6 | The report line `local-fleet embedding calls: 0` is printed when the telemetry read returns no `embed` row. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| TC-7 | The report reads `missing 1` and names the deleted passage id when one vector is deleted. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| TC-8 | The report reads `extra 1` and names `zz-not-a-passage` when one foreign vector is added. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| TC-9 | The exit code is 1 when the counts match and one id is missing and one is extra. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| TC-10 | `bin/holo migrate vectors --env production` exits 2 printing `only the rehearsal archive can be checked` when it runs. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| TC-11 | `stage-list.ts` lists `embed-queue` at order 40 when the test reads the stage list. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` |
| TC-12 | The search over `packages/platform/src/migrate/load` finds 0 lines when the loader is written. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "LOAD-EMBED-NO-FLEET-IMPORT"` |
| TC-13 | The control search over `packages/platform/src/etl` finds at least 1 line when the pattern is run. | AC-2 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "LOAD-EMBED-NO-FLEET-IMPORT"` |

## READING LIST (canonical pattern first)

- packages/archive/src/embedding/worker.ts :302-380 — embedOneJob: reads passages by document, embeds 50 per call, upserts with the D1's namespace, closes the job complete
- packages/archive/src/embedding/worker.ts :60-75 — MAX_JOBS_PER_PASS 25: one cron minute drains at most 25 documents, so 1,886 documents take about 76 minutes
- packages/archive/src/embedding/space.ts :30-60 — EMBEDDING_SPACE_ID, model and dimensions the vectors must carry
- packages/archive/src/embedding/query.ts :1-60 — queryVectors resolves the namespace from embedding_state; the verifier must read the same namespace
- packages/archive/src/door/tools/documents.ts :160-185 — INSERT job shape and EMBEDDING_SPACE_REVISION 'unassigned' the backfill must copy
- packages/platform/src/inference/telemetry.ts :380-410 — inference_telemetry columns: role, created_at; embed calls to the local fleet are the rows with role 'embed'
- packages/platform/tests/integration/db-migrate.test.ts :1-40 — applyMigrations and createSql for the private Postgres database

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/load/reembed.ts (NEW)
- packages/platform/src/migrate/stage-list.ts (MODIFY)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/migrate/load-reembed.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/** - Sprint 02's worker, space and query helpers are consumed, never edited; raise the 25-per-pass constant there if the owner wants it faster, not here
- packages/platform/src/inference/** - the local fleet's embedding client is never imported
- packages/platform/src/migrate/*.ts outside load/ and stage-list.ts - MOVE's modules; this task adds one registration line to stage-list.ts and one command registration to commands/migrate.ts
- packages/web/** - untouched

## CAPABILITY CHAIN

- **touches**: CAP-EMBD-01, CAP-MIGR-01
- **prd**: UC-MIGR-01 AC-5, T-MIGR-005, CAP-EMBD-01, CAP-MIGR-01, planning-defaults: Embedding identity, risk 1, risk 18, FLOW-MIGR01-vectors-remote-before-switch
- **provide**: `enqueueEmbeddingBackfill(target)`: one set-based statement that inserts a pending `embedding_jobs` row at the document's current revision for every document that lacks one, so it can be run twice
- **provide**: `verifyVectorCompleteness(target)`: polls until Vectorize has processed every write, then compares the exact passage ids in D1 with the ids listed by the index and returns `{passages, vectors, missing[], extra[], jobsByStatus, localFleetEmbeddingCalls}`
- **provide**: Stage `embed-queue` registered in `stage-list.ts` at order 40: `run` calls `enqueueEmbeddingBackfill` and returns `queued <n> documents for embedding`; `verify` passes when every document has an `embedding_jobs` row at its current revision. And `holo migrate vectors --env rehearsal` in `commands/migrate.ts`: runs `verifyVectorCompleteness`, prints `vectors: P of P passages, missing 0, extra 0` and `local-fleet embedding calls: 0`, exits 0 only when both lists are empty, otherwise prints `vectors: P of Q passages, missing m, extra x` and exits 1; with no `--env` it prints MOVE-011's production sentence and with `--env production` or `preview` exits 2 printing `holo migrate vectors: only the rehearsal archive can be checked`.
- **consume**: Sprint 02's `runEmbeddingJobs`, `EMBEDDING_SPACE_ID`, `embedQuery` and `queryVectors` (consumed through the deployed rehearsal Worker's cron in the gate and imported directly in the test)
- **consume**: the private Postgres `inference_telemetry` table
- **consume**: the D1 REST client from LOAD-001 and the corpus loader from LOAD-002
- **boundary_contract**: no vector is copied from the device: the importer never reads or writes an embedding column
- **boundary_contract**: a count match alone never passes; exact passage ids must match
- **boundary_contract**: Vectorize writes are asynchronous, so the verifier polls up to 300 seconds before it calls a vector missing
- **boundary_contract**: the completeness report fails with exit 1 when any id is missing or extra

## DESIGN / CODE PATTERN

- Reference: packages/archive/src/embedding/worker.ts (embedOneJob, MAX_JOBS_PER_PASS)
- Reference: packages/archive/src/embedding/space.ts (EMBEDDING_SPACE_ID)
- Reference: packages/archive/src/embedding/query.ts (queryVectors resolves the namespace from embedding_state)
- Reference: .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Embedding identity)
- TIME: the rehearsal Worker's minute cron embeds 25 documents a pass, about 76 minutes for 1,886 documents; this wait is gate step 16, not part of `rehearse`.
- OPEN MEASUREMENT for the first RED: whether `list-vectors` returns ids for every namespace in the index; the fallback is `getByIds` through the remote binding in batches.
- STRANGER CHECK (step 20): `search_vector` with the live space id answers a migrated passage's own vector first; that is a property of this re-embed.
- COLUMN NAMES: migration 0001 names the job columns in camelCase (`documentId`, `documentRevision`); copy the door's insert.

## AGENT INSTRUCTIONS (TDD Flow)

Read `worker.ts`, `space.ts`, `query.ts` and the job insert in `documents.ts`. Write `load-reembed.test.ts` first and capture the flow's RED with `run_flow.py --expect red` and the no-fleet-import case's RED: both fail because `reembed.ts`, the `embed-queue` stage and `holo migrate vectors` do not exist. Then write `reembed.ts`, the stage line and the command registration, and turn both cases GREEN with the locked flow command. The flow test uses a real private stack, the real Workers AI model, the real `runEmbeddingJobs`, `embedQuery` and `queryVectors`, and a real private Postgres for the telemetry read.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED FLOW-MIGR01-vectors-remote-before-switch | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-04-watch-the-move-and-know-it-worked --flow FLOW-MIGR01-vectors-remote-before-switch --expect red` | exit non-zero: `holo migrate vectors` is not a command, `embed-queue` is not in the stage list and no verifier exists | the tree as it stands before this task's code, with the test written |
| RED AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "LOAD-EMBED-NO-FLEET-IMPORT"` | exit non-zero in the control: the pattern finds the import it is meant to find in `packages/platform/src/etl`, and the check file does not exist | the tree as it stands before this task's code, with the test written |
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch"` | exit 0 | after the backfill and the cron drain on the 40-document corpus, `vectors: P of P passages, missing 0, extra 0` and `local-fleet embedding calls: 0`; a query that shares no word with `00-planning-defaults.md` still returns one of its passages in the top 10 The same test reads `stage-list.ts` and finds `embed-queue` at order 40, and `bin/holo migrate vectors --env production` exits 2 printing `only the rehearsal archive can be checked`. |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "LOAD-EMBED-NO-FLEET-IMPORT"` | exit 0 | `rg -n "inference/(embed\|resolve-model\|telemetry)" packages/platform/src/migrate/load` prints no match and exits 1, while the same pattern over `packages/platform/src/etl` prints matches (the pattern can see imports at all) |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/load/reembed.ts packages/platform/src/migrate/stage-list.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/load-reembed.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports nothing from `packages/archive` source |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Queueing embedding jobs for the D1-owned Workers AI worker, polling Vectorize and comparing exact passage ids is Cloudflare Workers, D1 and Vectorize work.

## EVIDENCE GATES

- the flow's RED capture and GREEN artifact under `.tmp/sprint-04-watch-the-move-and-know-it-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.*`
- the second case's RED and GREEN logs under `.tmp/LOAD-005/cycle-N/`
- the `vectorize info` and `list-vectors` read-backs and the jobs table read-back
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- completeness compares exact ids and polls Vectorize's lag; a count match alone never passes
- the backfill enqueues every document lacking a job, including documents that already have passages
- no vector is copied from the old system and no local-fleet embedding code is imported
- `embed-queue` queues only, and its `verify` checks the jobs exist at the current revision
- the command refuses production and preview before any request and requires `--env`
- the flow test uses the real Workers AI, Vectorize, D1 and Postgres telemetry with no recorded vector
- the only edits in `stage-list.ts` and `commands/migrate.ts` are this task's entry and command
- `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** LOAD-001 (the Cloudflare API client's D1 reads and Vectorize info and list-vectors wrappers), LOAD-002 (the loader entry the test uses to build the imported corpus in the private D1), MOVE-011 (the stage list `embed-queue` is registered in)
- **Blocks:** LOAD-006

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/.rosetta/docs/cloudflare-workers/README.md
- ~/Projects/brain/.rosetta/docs/cloudflare-workers/anti-patterns.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

INTEGRATION OBLIGATION: this task owns `FLOW-MIGR01-vectors-remote-before-switch`; its gate steps are 16, 17, 18 and 19 on the frozen 32-step list.

OPEN OWNER QUESTIONS (not decided): the token-permission question named in LOAD-001; and the OpenAI key question belongs to LOAD-006, not this task.

WORDING: `rehearse` never claims vectors exist. Its last line reads `rehearsal copied — vectors are made in the background; holo migrate vectors --env rehearsal says when every passage has one`, and the vectors line uses the unformatted counts of step 19 (`11895 of 11895`).

Gate step 17 no longer writes down `processedUpToMutation`: LOAD-006's step 31 notes both values itself, because delta-time (step 30) moves the counter.

Step 20 (a migrated passage found first by `search_vector` in the pinned space) and steps 21 to 25 also read what this task re-created.

Sprint 01 and Sprint 02 tests this task changes: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LOAD-005",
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
  },
  "embedded_corpus_world": {
   "description": "`imported_corpus_world` after the LOAD-005 backfill: one `complete` embedding job per document and every passage vector present in the private index under the D1's namespace.",
   "seed_method": "cli",
   "records": [
    "40 rows in embedding_jobs, all `complete`, embedding_space_id `cf-bge-large-en-v1.5`",
    "vectorCount equal to the passages count on the first index",
    "0 vectors on any second index"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the imported 40-document corpus in a private stack (`imported_corpus_world`) with no job queued, then the same corpus fully embedded (`embedded_corpus_world`) with one vector deleted and one foreign vector added WHEN the backfill runs, the real worker drains the queue, the verifier runs and the query is embedded and searched; then the verifier runs on the tampered index THEN the enqueue line reads `embedding jobs queued: 40`, every job is `complete` in `cf-bge-large-en-v1.5`, the report reads `vectors: P of P passages, missing 0, extra 0` and `local-fleet embedding calls: 0`, a query sharing no word with `00-planning-defaults.md` returns its passage in the top 10, and the tampered index reads `missing 1`, `extra 1`, `vectors: not complete` with exit 1",
   "flow_ref": "FLOW-MIGR01-vectors-remote-before-switch",
   "test_file": "packages/platform/tests/integration/migrate/load-reembed.test.ts",
   "test_function": "FLOW-MIGR01-vectors-remote-before-switch",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "after the backfill and the cron drain on the 40-document corpus, `vectors: P of P passages, missing 0, extra 0` and `local-fleet embedding calls: 0`; a query that shares no word with `00-planning-defaults.md` still returns one of its passages in the top 10 The same test reads `stage-list.ts` and finds `embed-queue` at order 40, and `bin/holo migrate vectors --env production` exits 2 printing `only the rehearsal archive can be checked`.",
   "red_input": "on the base tree `bin/holo migrate vectors --env production` prints the general migrate usage instead of the refusal, `stage-list.ts` has no `embed-queue`, and a backfill that enqueues only documents without passages leaves most passages without a vector",
   "test_tier": "e2e",
   "verification_service": "the real Workers AI model `@cf/baai/bge-large-en-v1.5` and the real Vectorize index of a private stack from the LOAD-001 factory, a real private D1, the real `runEmbeddingJobs` of packages/archive/src/embedding/worker.ts, and a real private Postgres database holding the platform `inference_telemetry` table",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/migrate-load-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real Workers AI model `@cf/baai/bge-large-en-v1.5` and the real Vectorize index of a private stack from the LOAD-001 factory, a real private D1, the real `runEmbeddingJobs` of packages/archive/src/embedding/worker.ts, and a real private Postgres database holding the platform `inference_telemetry` table",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the backfill enqueues jobs only for documents without passages, so most passages never get a vector",
      "the verifier compares counts only, so one missing and one extra vector read as complete",
      "a vector is copied from the old system instead of re-created, so a vector exists with no Workers AI call",
      "the verifier reads once straight after the upsert and misses Vectorize's asynchronous lag, so it reports missing vectors that arrive a minute later",
      "the telemetry read points at the live device database, so local-fleet calls from other work show up or are never seen",
      "the run is a stub that prints `vectors: N of N` without querying the index",
      "`embed-queue` is not registered or `holo migrate vectors` is missing, so the gate can neither queue the embedding nor check it"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response",
      "db_query"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves every passage of the imported corpus has a vector produced by the remote embedding service in the pinned space, checked by count and by exact passage id, with no local-fleet embedding call",
     "examples": [
      "wrangler vectorize info and list-vectors read-backs",
      "jobs table read-back",
      "telemetry count"
     ]
    },
    "cases": [
     {
      "start_ref": "imported_corpus_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `enqueueEmbeddingBackfill` on the private D1 and read its printed `embedding jobs queued` line",
        "call the real `runEmbeddingJobs` with the real remote Workers AI and Vectorize bindings until `SELECT count(*) FROM embedding_jobs WHERE status != 'complete'` is `0`, at most 20 passes",
        "run `verifyVectorCompleteness`, which polls Vectorize for up to 300 seconds until `vectorCount` and `processedUpToMutation` stop changing, then compares `SELECT id FROM passages` with the pages of `wrangler vectorize list-vectors --json`",
        "embed the query `longest stretch during which nobody can store anything while the library moves to a new home` with the real `embedQuery` and run the real `queryVectors` with topK 10 in this D1's namespace",
        "read `inference_telemetry` rows with role `embed` in the private Postgres database the runner was given"
       ]
      },
      "end_state": {
       "must_observe": [
        "the enqueue line reads `embedding jobs queued: 40`",
        "every `embedding_jobs` row is `complete` with `embedding_space_id` `cf-bge-large-en-v1.5`",
        "the report reads `vectors: P of P passages, missing 0, extra 0` where P equals `SELECT count(*) FROM passages` and is at least 40",
        "`wrangler vectorize info` shows `vectorCount` equal to P",
        "the top 10 hits include a passage whose document is `00-planning-defaults.md`, and no query word (after Porter stemming) occurs in that document's text",
        "the report line `local-fleet embedding calls: 0` and the telemetry query returns `0`",
        "`stage-list.ts` lists `embed-queue`, and `bin/holo migrate vectors --env production` exits `2` with `only the rehearsal archive can be checked`"
       ],
       "must_not_observe": [
        "`vectors: 0 of`",
        "any `embedding_jobs` row with status `pending` or `failed`",
        "a vector whose metadata `embeddingSpaceId` is anything but `cf-bge-large-en-v1.5`",
        "`SUPERSEDED_BY_REVISION` in any job's last_error"
       ]
      }
     },
     {
      "start_ref": "embedded_corpus_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "delete one passage vector with `wrangler vectorize delete-vectors <index> --ids <that passage id>` and wait until `vectorCount` is P minus 1",
        "embed the text `an unrelated sentence that is not in the corpus` with the real Workers AI and upsert it into the same namespace under the id `zz-not-a-passage`, then wait until `vectorCount` is P again",
        "run `verifyVectorCompleteness`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`vectorCount` equals P, the same as the passages count",
        "the report reads `missing 1` and names the deleted passage id, and `extra 1` and names `zz-not-a-passage`",
        "the verdict line reads `vectors: not complete` and the exit code is `1`"
       ],
       "must_not_observe": [
        "`missing 0` in the report",
        "the line `vectors: P of P passages, missing 0, extra 0`",
        "exit code `0`"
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
   "description": "GIVEN the imported corpus world and the platform source tree WHEN ripgrep searches `packages/platform/src/migrate/load` and, as a control, `packages/platform/src/etl` for the fleet's embedding imports THEN the first search finds 0 lines and exits 1, and the control finds at least 1 line and exits 0",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-reembed.test.ts",
   "test_function": "LOAD-EMBED-NO-FLEET-IMPORT",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"LOAD-EMBED-NO-FLEET-IMPORT\"",
   "positive_example": "`rg -n \"inference/(embed|resolve-model|telemetry)\" packages/platform/src/migrate/load` prints no match and exits 1, while the same pattern over `packages/platform/src/etl` prints matches (the pattern can see imports at all)",
   "red_input": "a `reembed.ts` or any file under `packages/platform/src/migrate/load/` that imports `inference/embed`, `inference/resolve-model` or `inference/telemetry` can reach the local fleet",
   "test_tier": "integration",
   "verification_service": "the real repository tree searched with the real ripgrep, beside the real telemetry count in the flow's test",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real repository tree searched with the real ripgrep, beside the real telemetry count in the flow's test",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the search is run on the wrong directory, so it finds nothing even when an import exists",
      "the pattern is mistyped, so it never matches the control directory either",
      "the check is removed, so a fleet import lands unnoticed"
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
     "range": "anything that proves no load module can call the local fleet, and that the search pattern is able to match",
     "examples": [
      "ripgrep output on both directories"
     ]
    },
    "cases": [
     {
      "start_ref": "imported_corpus_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run ripgrep with the pattern over `packages/platform/src/migrate/load`",
        "run the identical pattern over `packages/platform/src/etl` as the control"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first search finds `0` lines and exits `1`",
        "the control search finds at least 1 line and exits `0`"
       ],
       "must_not_observe": [
        "a match in `packages/platform/src/migrate/load`",
        "a control search with `0` matches"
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
   "description": "The enqueue line reads `embedding jobs queued: 40` when the backfill runs on the imported 40-document corpus.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "the line"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Every `embedding_jobs` row is `complete` with space `cf-bge-large-en-v1.5` when the real worker has drained the queue.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "40 complete rows"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The report reads `vectors: P of P passages, missing 0, extra 0` when the index holds exactly the passage ids.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "the line with P at least 40"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`wrangler vectorize info` shows `vectorCount` equal to P when the verifier has finished.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "`vectorCount` P"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The top 10 includes a passage of `00-planning-defaults.md` when the query shares no word with that document.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "document present in 10"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The report line `local-fleet embedding calls: 0` is printed when the telemetry read returns no `embed` row.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "telemetry count `0`"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The report reads `missing 1` and names the deleted passage id when one vector is deleted.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "`missing 1`"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The report reads `extra 1` and names `zz-not-a-passage` when one foreign vector is added.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "`extra 1`"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "The exit code is 1 when the counts match and one id is missing and one is extra.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "exit `1`"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "`bin/holo migrate vectors --env production` exits 2 printing `only the rehearsal archive can be checked` when it runs.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "exit `2`"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "`stage-list.ts` lists `embed-queue` at order 40 when the test reads the stage list.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\"",
   "positive_example": "`embed-queue` after `r2-upload`"
  },
  {
   "id": "TC-12",
   "type": "test_criterion",
   "description": "The search over `packages/platform/src/migrate/load` finds 0 lines when the loader is written.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"LOAD-EMBED-NO-FLEET-IMPORT\"",
   "positive_example": "exit `1`"
  },
  {
   "id": "TC-13",
   "type": "test_criterion",
   "description": "The control search over `packages/platform/src/etl` finds at least 1 line when the pattern is run.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"LOAD-EMBED-NO-FLEET-IMPORT\"",
   "positive_example": "exit `0`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/migrate/load/reembed.ts (NEW)",
   "packages/platform/src/migrate/stage-list.ts (MODIFY)",
   "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
   "packages/platform/tests/integration/migrate/load-reembed.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/** - Sprint 02's worker, space and query helpers are consumed, never edited; raise the 25-per-pass constant there if the owner wants it faster, not here",
   "packages/platform/src/inference/** - the local fleet's embedding client is never imported",
   "packages/platform/src/migrate/*.ts outside load/ and stage-list.ts - MOVE's modules; this task adds one registration line to stage-list.ts and one command registration to commands/migrate.ts",
   "packages/web/** - untouched"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": [
  {
   "id": "IO-FLOW-MIGR01-vectors-remote-before-switch",
   "owner_task_id": "LOAD-005",
   "flow_ref": "FLOW-MIGR01-vectors-remote-before-switch",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when the locked command for FLOW-MIGR01-vectors-remote-before-switch exits 0 on the trunk, with `vectors: P of P passages, missing 0, extra 0` and `local-fleet embedding calls: 0` in the report and a swapped-id index reading `vectors: not complete`.",
   "available_after": [
    "LOAD-001",
    "LOAD-005"
   ],
   "required_by": [],
   "recheck_on": [],
   "recheck_paths": [
    "packages/platform/src/migrate/load/reembed.ts",
    "packages/platform/src/migrate/stage-list.ts",
    "packages/platform/src/cli/commands/migrate.ts",
    "packages/platform/tests/integration/migrate/load-reembed.test.ts"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "LOAD-005",
     "flow_ref": "FLOW-MIGR01-vectors-remote-before-switch",
     "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FLOW-MIGR01-vectors-remote-before-switch\""
    }
   ]
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LOAD-005",
  "commit_sha": "8cfcf3e06d9d3d7d92c7bb3587328b9c3e4c8412",
  "done": "Fixed F-LOAD-005-1 by removing the `idsAreExactly` short-circuit: every `verifyVectorCompleteness` verdict now passes through `waitForVectorizeSettled`, and the ids it judges come from a listing that joined the settle test (identical AND consistent with the reported `vectorCount`). Measuring the live service first showed that a poll-count window is not enough — `nrt`-style metadata served the pre-delete world (`vectorCount: 5` beside a listing still naming the deleted id) for about fifteen seconds and then flapped before converging at ~47 s — so agreement must now hold for a 45 s quiet window (`VECTORIZE_QUIET_MS`), still bounded by the 300 s budget. The tampered case also waits for `list-vectors` to stop naming the deleted id before asking for a verdict, as the remediation permits. RED reproduced deterministically on the pre-fix code with a probe over a private stack (real D1, real load, real `runEmbeddingJobs` through real Workers AI, real Vectorize, real Postgres telemetry): immediate tamper → `missing 0, extra 0`, exit 0, settled 15 s, clean report printing a bogus `vectorCount: 0`. The same probe at the fix → `missing 1, extra 1`, exit 1, settled 138 s, clean report `vectorCount: 5`. The locked flow then passed twice consecutively at f2d1a461d with a clean tree (349 s and 322 s), each reading `exit=0 artifact_fresh=True surface_ok=True coldboot_ok=True red_proof_ok=True → PASS`; the second receipt was copied to evidence/.tmp/.../FLOW-MIGR01-vectors-remote-before-switch.json (sha256 7bd87a78979d4cd9bfaac6cb717513fc84bdf554a7dc9f47d3ace1eeacfa61dd). AC-2 still holds green (control 4 lines exit 0, loader 0 lines exit 1) and was re-proven red by two mutations (a fleet-import line under migrate/load, and a pattern nothing can match), each reverted to the identical blob.",
  "deviations": [
    "The remediation said to re-read `listVectorIds` after settling; a post-settle re-read is subject to the same replica lag (measured), so the verdict instead takes its ids from the poll whose listing was stable and count-consistent, and that agreement must hold for a 45 s quiet window rather than a poll count. This is strictly stronger than a re-read and stays inside the 300 s budget."
  ],
  "concerns": [
    "Vectorize's `vectorize info` and `list-vectors` expose no watermark and are served from replicas: measured `count` 5→4→5→4→5 and `listed` 5→4→5→4→5 over 95 s around one delete plus one upsert. No API-only strategy can prove a snapshot is fresh; the quiet window makes a stale view very unlikely and the test now establishes the converged world first, but a stale view that stays stable for longer than 45 s would still read as settled.",
    "Each verdict now costs a 45 s quiet window (measured 62 s clean, 138 s tampered when the metadata flapped). The flow takes ~330 s of its 780 s test budget and 900 s flow budget, so a badly flapping index twice in one run would approach the timeout.",
    "Uncertainty U-LOAD-005-1 was not acted on: the test still asserts what was accepted (0 FTS hits for that document, target passage in the top 10 at hit 6)."
  ],
  "findings": [
    "Measured on a private index: after one delete and one upsert, both metadata endpoints served the pre-delete world for ~15 s, with a fresh view only from ~28 s and stable convergence from ~47 s; the worker-side point lookup (`getByIds`) dropped the deleted id at ~23 s, i.e. it is fresher than the listing but still lags."
  ],
  "scope_impact": [
    {
      "target": "LOAD-005 | GATE:FLOW-MIGR01-vectors-remote-before-switch",
      "found": "verifyVectorCompleteness returned exit 0 with `missing 0, extra 0` on an index that had swapped a migrated passage for `zz-not-a-passage`, because a single `list-vectors` read that happened to list exactly the passage ids was reused as the verdict; the same short-circuit printed `vectorCount: 0` on a clean index holding 144 vectors. The locked flow was therefore not deterministic (1 failure in 3 at cdf67fb06).",
      "change": "reembed.ts: dropped the short-circuit, verdict always settles; `waitForVectorizeSettled` gained `readIds` so the listing must stay unchanged for a 45 s quiet window and agree with `vectorCount`, and the verdict's ids are that settled listing. load-reembed.test.ts: the tampered case waits for the listing to drop the deleted id and name the foreign one before asking. Flow now passes twice consecutively at f2d1a461d; diff is exactly the two WRITE-ALLOWED files."
    }
  ],
  "feedback": []
}
```
