# MOVE-004 — `holo migrate snapshot` takes a consistent copy of the old system's content and file bytes onto this machine, and refuses while the old system is being written

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Sequence: 4 · Wave: C
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** There is no copy of the old system's content that the rest of the move can work from without touching production: its database is 115 GB, of which queue bookkeeping is about 114 GB, while the content the move needs is about 300 MB of tables and 503.5 MB of file bytes (read-only probes, 2026-11-04/05).

**Why it matters.** The rehearsal (MOVE-005), the counts (MOVE-006), the known-answer searches (MOVE-007) and the catch-up timing (MOVE-008) all read one consistent instant of the old system; CAP-MIGR-01's snapshot hop records per-table counts, share tokens with their state and the largest body sizes (risk 13); and a copy taken while the scheduler writes is not one instant (risk 15).

**Current.** `bin/holo migrate snapshot` prints `unknown command: migrate`. The content tables are `documents`, `document_assets`, `citations` (packages/platform/src/db/schema/documents.ts:31-110), `sources` and `passages` (evidence.ts:39-101), `file_objects` (media.ts:18-36), `conversations` and `chat_messages` (chat.ts:27-70). `packages/platform/src/backup/restore.ts` restores into a fresh target and refuses a non-empty one.

**Desired.** `holo migrate snapshot --to <dir>` checks for writers, copies the content tables with one `pg_dump` into a private cluster under `<dir>/pg`, copies and re-hashes every checked file object's bytes under `<dir>/blobs`, writes `manifest.json`, and refuses before creating anything while the source is written or when `<dir>` already holds a snapshot.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Call MOVE-003's `assertNoWriters()` first; while it reports writing, exit 3 and create nothing at `<dir>`.
- MUST: Copy content tables (documents, document_assets, sources, passages, citations, file_objects, conversations, chat_messages) with ONE `pg_dump` so every table comes from the same instant; for `ssh://` sources run `pg_dump` inside `holocron-production-postgres-1` and stream it, so no credential leaves the host.
- MUST: Refuse a `<dir>` that already holds a manifest, changing nothing in it.
- NEVER: Copy queue bookkeeping or retired-workload tables; record each in `manifest.json` `stays` with its bytes.
- STRICTLY: Exit codes (lead ruling F2): 0 snapshot ready; 1 a copied blob that does not hash to its `content_hash`, named by id; 2 a refused request (a `--to` that already holds a manifest, a bad flag); 3 the source is being written; 4 the old system cannot be reached.
- STRICTLY: The writing refusal ends with the sentence `Nothing was copied.` (gate step 4, exact); a next-step clause may come before it, and it never prints a `docker stop` command.
- STRICTLY: The ready line is `snapshot ready: <absolute dir> (dataset <fixture|snapshot>)`, with the directory written out in full (gate step 6 expects `$HOME/holocron-snapshot` expanded).

## SPECIFICATION

**Objective:** `holo migrate snapshot --to <dir>` copies the content tables of the old system with one consistent `pg_dump`, restores them into a private Postgres cluster under `<dir>/pg`, copies every checked file object's bytes under `<dir>/blobs`, and writes `manifest.json`; it refuses before copying anything while the source is being written.

**Success state:** On the old system (scheduler stopped) it prints each copied table's rows, `file objects 1,155 — bytes copied, every sha256 matches`, the largest document and passage byte lengths, and `snapshot ready: <dir> (dataset snapshot)`; the copy needs about 1 GB because queue bookkeeping is listed in the manifest as staying behind and never copied.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **fixture_world** (cli): The old system's own data model, filled by the old system's own tools: a throwaway Postgres 18 cluster (initdb into the run directory, pg_ctl on a free loopback port, Homebrew pgvector) whose database `holocron_test_migrate_<run>` is built by `bin/holo db:migrate` and filled by `bin/holo seed:e2e --reset --search-corpus` with `HOLO_BLOB_ROOT=<run>/blobs` and `FLEET_URL` serving the Qwen3 1024-dimension `embed` role (the seed's own preflight refuses otherwise).
  - exactly 200 documents (the seed's own live check pins the 200-document world)
  - document 20 shares none of the words of the query `cost per token across providers`; document 18 holds the sentence `Batch size above 32 stops improving throughput on the smaller node`
  - sources and passages for those documents, each passage carrying an old-system embedding from the fleet
  - three committed PNG file objects (`e2e-chart-2400x1600.png`, `e2e-figure-a-1200x800.png`, `e2e-figure-b-1200x800.png`) with their bytes under `<run>/blobs/<aa>/<bb>/<sha256>` and their document links
  - conversations, chat messages and citations from the seed's standing fixtures
  - live share tokens on the public documents
  - rows in retired-workload tables (`subscription_content`, `whats_new_reports`, `feed_items`) and empty queue bookkeeping tables (`queue_jobs`, `job_runs`)

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A snapshot is a consistent restored copy with checked bytes, refused while the source is written or when the target already holds one [PRIMARY]

**GIVEN** the fixture world (`fixture_world`) with no writer  
**WHEN** the operator runs `bin/holo migrate snapshot --source <fixture url> --blobs <run>/blobs --to <run>/snap` and the test counts every copied table through `openSource('<run>/snap')` and the fixture URL and hashes each file under `<run>/snap/blobs`; then the test starts the old system's scheduler against the fixture world, waits for a `job_runs` row, and the operator runs it with `--to <run>/snap2`; then the test stops the scheduler and the operator runs it with `--to <run>/snap` again  
**THEN** the first run exits 0 printing `documents 200`, `file objects 3 — bytes copied, every sha256 matches` and `snapshot ready: <run>/snap (dataset fixture)`; the restored cluster answers 200 documents, every copied table's `count(*)` equals the fixture database's, the 3 blob files hash to their `content_hash`, the restored cluster has no `queue_jobs` table and `manifest.json` `stays` lists `queue_jobs` with its bytes; the second run exits 3 with stderr naming the writer and ending `Nothing was copied.`, and `<run>/snap2` does not exist; the third exits 2 with `already holds a snapshot taken at` and the first manifest's sha256 unchanged

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/snapshot.test.ts` |
| Test function | `MOVE-SNAPSHOT` |
| Tier | `e2e` |
| Verification service | the real `bin/holo` CLI, a real throwaway Postgres 18 source filled by the old system's seed CLI, real pg_dump and pg_restore into a real private cluster, and the old system's real scheduler as the writer |
| Surface policy | `.spec/e2e-policy/migration-runner-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t "MOVE-SNAPSHOT"` |
| Positive example | with no writer, the command prints `documents 200`, `file objects 3 — bytes copied, every sha256 matches` and `snapshot ready: <run>/snap (dataset fixture)`; `openSource('<run>/snap')` answers 200 documents |
| RED input | today `bin/holo migrate snapshot --source <fixture url> --blobs <run>/blobs --to <run>/snap` prints `unknown command: migrate`, exits 2, and `<run>/snap` is never created |

SCENARIO_SUMMARY: The real CLI takes one `pg_dump` of the fixture world's content tables into a private cluster with re-hashed bytes and a manifest, refuses to start while the real scheduler writes, and refuses to overwrite a snapshot.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | The restored cluster under `<run>/snap/pg` answers 200 documents when `bin/holo migrate snapshot` has run on the quiet fixture world. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t "MOVE-SNAPSHOT"` | `openSource('<run>/snap')` answers `200` for `select count(*) from documents` |
| TC-2 | Every blob copied under `<run>/snap/blobs` has the sha256 of its `file_objects.content_hash`. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t "MOVE-SNAPSHOT"` | 3 files under `<run>/snap/blobs/<aa>/<bb>/<sha256>`, each hashing to its own name |
| TC-3 | `bin/holo migrate snapshot` exits 3 and creates no directory when the scheduler is writing the source. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t "MOVE-SNAPSHOT"` | exit code 3, stderr ending `Nothing was copied.`, and `<run>/snap2` absent |
| TC-4 | `bin/holo migrate snapshot` exits 2 when `--to` already holds a manifest. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t "MOVE-SNAPSHOT"` | exit code 2 with `already holds a snapshot taken at` |
| TC-5 | `manifest.json` `stays` lists `queue_jobs` with its bytes when the snapshot has run on the fixture world. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t "MOVE-SNAPSHOT"` | a `stays` entry for `queue_jobs` with a byte count and a one-line reason |
| TC-6 | The restored cluster holds no `queue_jobs` table when the snapshot has run. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t "MOVE-SNAPSHOT"` | `select to_regclass('queue_jobs')` answers null on the restored cluster |
| TC-7 | The first manifest's sha256 is unchanged when a second snapshot to the same `--to` is refused. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t "MOVE-SNAPSHOT"` | the sha256 of `<run>/snap/manifest.json` read before and after the refused run are equal |

## READING LIST (canonical pattern first)

- `packages/platform/src/db/schema/documents.ts` :31-110 - documents, document_assets, citations: three of the copied tables
- `packages/platform/src/db/schema/evidence.ts` :39-101 - sources and passages (passages.embedding vector(1024) comes along for the old-system search)
- `packages/platform/src/db/schema/media.ts` :18-36 - file_objects
- `packages/platform/src/db/schema/chat.ts` :27-70 - conversations and chat_messages
- `packages/platform/src/backup/restore.ts` :1-80 - an existing restore path into a fresh target, for its refusal habits
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md` :55-70 - CAP-MIGR-01: the snapshot hop

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/snapshot.ts (NEW)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/migrate/snapshot.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/migrate/source.ts, local-cluster.ts, snapshot-layout.ts - MOVE-010's; this task calls them
- packages/platform/src/migrate/blobs.ts - MOVE-002's; this task calls `checkBlobs` and `streamBlobs`
- packages/platform/src/migrate/writers.ts - MOVE-003's; this task calls `assertNoWriters`
- packages/platform/src/db/** and packages/platform/src/backup/** - read as the schema and the restore habits, never changed
- packages/archive/** and packages/web/**

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01
- **touches**: CAP-SHAR-01
- **prd**: CAP-MIGR-01 (snapshot hop: per-table counts, share tokens with state, max body sizes)
- **prd**: risk 13 (max sizes measured)
- **prd**: risk 15
- **prd**: 11-e2e-testing.md pre-cutover snapshot rehearsal
- **prd**: 00-planning-defaults.md Fulcrum survivor (the device database stays whole)
- **provide**: `holo migrate snapshot --to <dir> [--source ssh://holocron|postgres://...] [--blobs <dir>]`, exit 0 ready / 3 writing / 2 refused
- **provide**: a snapshot directory per MOVE-010's layout: `pg/`, `blobs/`, `manifest.json` with `dataset`, `watermark`, per-table counts, stays, share tokens and max byte lengths
- **consume**: MOVE-010 `openSource()`, `startCluster()`, snapshot layout
- **consume**: MOVE-002 `checkBlobs()` and `streamBlobs()`
- **consume**: MOVE-003 `assertNoWriters()`
- **boundary_contract**: reads the old system only (pg_dump in a read-only snapshot; blobs from a `:ro` mount)
- **boundary_contract**: the device database stays whole: nothing is shrunk, deleted or written
- **boundary_contract**: queue bookkeeping is never copied
- **boundary_contract**: the snapshot directory lives where the operator says; nothing is written elsewhere

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-MIGR-01: the snapshot hop)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risks 13 and 15)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (pre-cutover snapshot rehearsal)
- https://www.postgresql.org/docs/18/app-pgdump.html (one dump runs in one snapshot)

**Interaction notes**

- ORDER: write `snapshot.test.ts` and keep its RED (`unknown command: migrate`, exit 2, no `<run>/snap`); write `snapshot.ts` against the `postgres://` form; register `snapshot` in `commands/migrate.ts`; then the `ssh://` form.
- REFUSE FIRST: call `assertNoWriters(source)` (MOVE-003), then check `<dir>/manifest.json`, and only then create `<dir>`; a refusal leaves no directory, so gate step 4's `ls` prints `No such file or directory`.
- ONE INSTANT: one `pg_dump -Fc` with a `-t` for each of the eight content tables runs in one snapshot, so every table comes from the same instant. With no writer (checked first), `select now()` read on the source just before the dump starts is the manifest's `watermark`. For `ssh://` run it inside the container (`docker exec -i holocron-production-postgres-1 sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d holocron -t documents …'`) and pipe its stdout over SSH into `pg_restore` on the private cluster, so no credential leaves the host and no dump file is left behind.
- PGVECTOR: a table-limited dump carries no `CREATE EXTENSION`; run `CREATE EXTENSION vector` in the restored database before `pg_restore`, or `passages.embedding vector(1024)` fails to restore. The embedding comes along because MOVE-007's old-system side searches the snapshot with it.
- DATASET: the manifest's `dataset` is `snapshot` for an `ssh://` source and `fixture` for a `postgres://` source; `rehearse --dataset` (MOVE-005) refuses a mismatch. The record leaves the rule open; this file fixes it so the fixture proof prints `(dataset fixture)` and gate step 6 prints `(dataset snapshot)`.
- PRINTED COUNTS come from the restored cluster, not the source, so the numbers are the copy's: one line per copied table with its label (`documents`, `sources`, `passages`, `attachments`, `file objects`, and `chat history` and `citations`, which the snapshot keeps a copy of), `file objects <n> — bytes copied, every sha256 matches`, `share tokens <n>` with how many are live, and `largest document body <a> bytes; largest passage <b> bytes` (`max(octet_length(content))` of `documents` and `max(octet_length(text))` of `passages`; 90,630 and 3,806 on 2026-11-05).
- SHARE TOKENS in the manifest: live is a non-null `share_token` with `is_public` true; withdrawn is a kept token with `is_public` false. The old system's unshare erases the token (packages/platform/src/mcp/executor.ts:1996-1999), so withdrawn reads 0 there today.
- STAYS: every table `tableSizes()` (MOVE-010) lists that is not copied goes into `manifest.json` `stays` with its bytes and a one-line reason. The five queue bookkeeping tables (`queue_jobs`, `queue_outbox`, `queue_effects`, `job_runs`, `queue_inbox`) share the reason `queue bookkeeping`, which the human output lists as staying behind (gate step 6); every other table gets `not a content table; the snapshot copies content tables only`. MOVE-001's inventory groups and words them for the operator.
- BYTES: copy through `streamBlobs` (MOVE-002) only the ids `checkBlobs` found, write each under `<dir>/blobs/<aa>/<bb>/<sha256>`, then hash every copied file again; one that differs fails the snapshot with exit 1 naming the id.
- SIZE: for the old system the copy is about 1 GB (content tables about 300 MB, file bytes 503.5 MB); gate step 6 expects `du -sh` under `2.0G`. The restored cluster is stopped when the command ends; `openSource(<dir>)` starts it again on read.
- The surface policy `.spec/e2e-policy/migration-runner-surface.json` needs the test to run `bin/holo` and to read `snapshot ready`; the cold-boot policy bans a hand-written `manifest.json`, so the test only reads the manifest the runner wrote.

**Pattern:**

```ts
// packages/platform/src/migrate/snapshot.ts
await assertNoWriters(source);                       // exit 3, nothing created
if (existsSync(join(dir, 'manifest.json'))) refuse(2, `${dir} already holds a snapshot taken at ${takenAt}`);
const watermark = (await source.query('select now() as at'))[0].at;
const cluster = await startCluster(join(dir, 'pg'));
await cluster.sql`CREATE EXTENSION IF NOT EXISTS vector`;
await pipeDumpIntoRestore(source, CONTENT_TABLES, cluster.url); // pg_dump -Fc -t … | pg_restore -d …
```

**Pattern source:** packages/platform/src/backup/restore.ts:1-80 (restore into a fresh target and its refusal habits)

**Anti-pattern:** Dumping table by table in separate transactions; copying queue bookkeeping or retired-workload tables; creating `<dir>` before the writer check; trusting copied bytes without hashing them again; overwriting an existing snapshot; a credential in a command line on the laptop; printing a `docker stop` command.

## AGENT INSTRUCTIONS (TDD Flow)

Write the failing `MOVE-SNAPSHOT` case FIRST and capture RED under `.tmp/MOVE-004/cycle-1/red/` (`unknown command: migrate`, exit 2, no `<run>/snap`), then build `snapshot.ts`, register `snapshot`, and run until GREEN under `.tmp/MOVE-004/cycle-1/green/`. The test copies only the fixture world; the production snapshot is gate step 6, taken by the operator in the window the owner approves.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t "MOVE-SNAPSHOT"` | exit 0: the quiet run prints `snapshot ready: <run>/snap (dataset fixture)` with every copied count equal to the source and 3 matching blobs; the writing run exits 3 and leaves no `<run>/snap2`; the repeat run exits 2 and leaves the manifest's sha256 unchanged | with no writer, the command prints `documents 200`, `file objects 3 — bytes copied, every sha256 matches` and `snapshot ready: <run>/snap (dataset fixture)`; `openSource('<run>/snap')` answers 200 documents |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/snapshot.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/snapshot.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports no code from `packages/archive` exits 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the paths listed under WRITE-ALLOWED changed |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The snapshot is the migration runner's copy of the old system on the operator's machine; the mastra implementer owns the runner's modules this sprint and builds it from MOVE-010's reader and cluster, MOVE-002's byte stream and MOVE-003's writer check.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/MOVE-004/cycle-N/`
- the GREEN log holds the `snapshot ready` line, the restored counts beside the source counts, and the three blob hashes
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the eight content tables come from one `pg_dump` in one snapshot, and no queue bookkeeping table is copied
- the writer check and the existing-manifest check both run before `<dir>` is created
- every copied blob is hashed again after the copy
- for `ssh://`, `pg_dump` runs inside the container and its stream goes straight into `pg_restore`; no credential and no dump file reach the laptop
- the printed counts come from the restored cluster
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MOVE-010 (the source reader, local cluster and snapshot layout), MOVE-002 (the blob check and byte stream it copies through), MOVE-003 (the writer check it calls before copying)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

- Open owner questions this task waits on (open; the run asks them before START): question 2, when the full snapshot rehearsal runs and whether the copy may live on the laptop at `~/holocron-snapshot` (about 1 GB; the 114 GB of queue bookkeeping stays on the host); question 3, whether the operator may stop `holocron-production-scheduler-1` for the snapshot window and whether the runner may read `holocron-blobs` through a temporary read-only container; question 4, whether the owner will share at least one document that carries a figure before the production snapshot (today 0 attachments link any document to any of the 1,155 files).
- Gate steps that exercise this task: 4 (the refusal while the scheduler writes, `Nothing was copied.`, `exit=3`, and no directory) and 6 (the snapshot: one line per copied table, `file objects 1,155 — bytes copied, every sha256 matches`, `share tokens 72` (all live), `largest document body 90,630 bytes; largest passage 3,806 bytes`, queue bookkeeping staying behind, `snapshot ready: $HOME/holocron-snapshot (dataset snapshot)` with the home directory written out, `exit=0`, `du` under `2.0G`).
- The device database stays whole (00-planning-defaults.md, Fulcrum survivor): nothing on the old system is shrunk, deleted or written.
- frontend-designer E proposed `holo migrate: $HOME/holocron-snapshot already exists — nothing was copied.` for a used `--to`; the asserted string stays the record's `already holds a snapshot taken at` (exit 2), and E's next-step clause may follow it.
- Chat history and citations are copied into the snapshot even though they do not move this sprint: every snapshot keeps a copy, and MOVE-005 exports only `MOVING_TABLES`.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "MOVE-004", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"fixture_world": {"description": "The old system's own data model, filled by the old system's own tools: a throwaway Postgres 18 cluster (initdb into the run directory, pg_ctl on a free loopback port, Homebrew pgvector) whose database `holocron_test_migrate_<run>` is built by `bin/holo db:migrate` and filled by `bin/holo seed:e2e --reset --search-corpus` with `HOLO_BLOB_ROOT=<run>/blobs` and `FLEET_URL` serving the Qwen3 1024-dimension `embed` role (the seed's own preflight refuses otherwise).", "seed_method": "cli", "records": ["exactly 200 documents (the seed's own live check pins the 200-document world)", "document 20 shares none of the words of the query `cost per token across providers`; document 18 holds the sentence `Batch size above 32 stops improving throughput on the smaller node`", "sources and passages for those documents, each passage carrying an old-system embedding from the fleet", "three committed PNG file objects (`e2e-chart-2400x1600.png`, `e2e-figure-a-1200x800.png`, `e2e-figure-b-1200x800.png`) with their bytes under `<run>/blobs/<aa>/<bb>/<sha256>` and their document links", "conversations, chat messages and citations from the seed's standing fixtures", "live share tokens on the public documents", "rows in retired-workload tables (`subscription_content`, `whats_new_reports`, `feed_items`) and empty queue bookkeeping tables (`queue_jobs`, `job_runs`)"]}}, "guardrails": {"write_allowed": ["packages/platform/src/migrate/snapshot.ts (NEW)", "packages/platform/src/cli/commands/migrate.ts (MODIFY)", "packages/platform/tests/integration/migrate/snapshot.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/migrate/source.ts, local-cluster.ts, snapshot-layout.ts - MOVE-010's; this task calls them", "packages/platform/src/migrate/blobs.ts - MOVE-002's; this task calls `checkBlobs` and `streamBlobs`", "packages/platform/src/migrate/writers.ts - MOVE-003's; this task calls `assertNoWriters`", "packages/platform/src/db/** and packages/platform/src/backup/** - read as the schema and the restore habits, never changed", "packages/archive/** and packages/web/**"]}, "exclusive_resources": [], "verification_gates": [{"gate": "GREEN AC-1", "phase": "task", "owner_task_id": "MOVE-004", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t \"MOVE-SNAPSHOT\"", "expected": "exit 0: the quiet run prints `snapshot ready: <run>/snap (dataset fixture)` with every copied count equal to the source and 3 matching blobs; the writing run exits 3 and leaves no `<run>/snap2`; the repeat run exits 2 and leaves the manifest's sha256 unchanged", "positive_example": "with no writer, the command prints `documents 200`, `file objects 3 — bytes copied, every sha256 matches` and `snapshot ready: <run>/snap (dataset fixture)`; `openSource('<run>/snap')` answers 200 documents"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "MOVE-004", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/snapshot.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/snapshot.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "MOVE-004", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a tree where the task's modules compile exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "MOVE-004", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a tree where `packages/platform` imports no code from `packages/archive` exits 0"}, {"gate": "scope", "phase": "task", "owner_task_id": "MOVE-004", "command": "git diff --name-only", "expected": "a subset of WRITE-ALLOWED", "positive_example": "only the paths listed under WRITE-ALLOWED changed"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the fixture world (`fixture_world`) with no writer WHEN the operator runs `bin/holo migrate snapshot --source <fixture url> --blobs <run>/blobs --to <run>/snap` and the test counts every copied table through `openSource('<run>/snap')` and the fixture URL and hashes each file under `<run>/snap/blobs`; then the test starts the old system's scheduler against the fixture world, waits for a `job_runs` row, and the operator runs it with `--to <run>/snap2`; then the test stops the scheduler and the operator runs it with `--to <run>/snap` again THEN the first run exits 0 printing `documents 200`, `file objects 3 — bytes copied, every sha256 matches` and `snapshot ready: <run>/snap (dataset fixture)`; the restored cluster answers 200 documents, every copied table's `count(*)` equals the fixture database's, the 3 blob files hash to their `content_hash`, the restored cluster has no `queue_jobs` table and `manifest.json` `stays` lists `queue_jobs` with its bytes; the second run exits 3 with stderr naming the writer and ending `Nothing was copied.`, and `<run>/snap2` does not exist; the third exits 2 with `already holds a snapshot taken at` and the first manifest's sha256 unchanged", "flow_ref": null, "test_file": "packages/platform/tests/integration/migrate/snapshot.test.ts", "test_function": "MOVE-SNAPSHOT", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t \"MOVE-SNAPSHOT\"", "positive_example": "with no writer, the command prints `documents 200`, `file objects 3 — bytes copied, every sha256 matches` and `snapshot ready: <run>/snap (dataset fixture)`; `openSource('<run>/snap')` answers 200 documents", "red_input": "today `bin/holo migrate snapshot --source <fixture url> --blobs <run>/blobs --to <run>/snap` prints `unknown command: migrate`, exits 2, and `<run>/snap` is never created", "test_tier": "e2e", "verification_service": "the real `bin/holo` CLI, a real throwaway Postgres 18 source filled by the old system's seed CLI, real pg_dump and pg_restore into a real private cluster, and the old system's real scheduler as the writer", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/migration-runner-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "the real `bin/holo` CLI, a real throwaway Postgres 18 source filled by the old system's seed CLI, real pg_dump and pg_restore into a real private cluster, and the old system's real scheduler as the writer", "topology": "single-node", "negative_control": {"would_fail_if": ["the snapshot skips the writer check, so it copies while the scheduler writes and `<run>/snap` exists", "tables are dumped one by one in separate transactions, which the manifest's single `watermark` and the restored counts expose", "blob copies are not re-hashed, so a corrupted copy is reported as matching", "the restore is a stub, so the restored cluster answers 0 documents"]}, "evidence": {"forms": ["stdout", "db_query", "file_artifact"], "examples": ["`snapshot ready: <run>/snap (dataset fixture)`"], "required_capture": true}, "build_proof": {"range": "anything that proves the runner makes, on this machine, a consistent restored copy of the old system's content tables and checked file bytes, and refuses while the source is written", "examples": ["pg_dump -Fc of the content tables restored into a local cluster", "a manifest recording stays with their sizes"]}, "cases": [{"start_ref": "fixture_world", "action": {"actor": "cli_user", "steps": ["`bin/holo migrate snapshot --source <fixture url> --blobs <run>/blobs --to <run>/snap`", "count every copied table through `openSource('<run>/snap')` and through the fixture URL", "sha256 each file under `<run>/snap/blobs`"]}, "end_state": {"must_observe": ["exit code 0 and `snapshot ready: <run>/snap (dataset fixture)`", "`documents 200` printed, and 200 from the restored cluster", "every copied table's `count(*)` equal between the restored cluster and the fixture database", "3 blob files whose sha256 equal their `content_hash`", "`manifest.json` `stays` listing `queue_jobs` with its bytes", "the restored cluster has no `queue_jobs` table"], "must_not_observe": ["restored documents 0", "a missing blob file", "`queue_jobs` rows in the restored cluster"]}}, {"start_ref": "fixture_world", "action": {"actor": "cli_user", "steps": ["start the old system's scheduler against the fixture world (as in MOVE-WRITERS-GUARD) and wait for a `job_runs` row", "`bin/holo migrate snapshot --source <fixture url> --blobs <run>/blobs --to <run>/snap2`"]}, "end_state": {"must_observe": ["exit code 3", "stderr naming the writer and ending `Nothing was copied.`", "`<run>/snap2` does not exist"], "must_not_observe": ["`snapshot ready`", "exit code 0", "a `<run>/snap2/manifest.json`"]}}, {"start_ref": "fixture_world", "action": {"actor": "cli_user", "steps": ["stop the scheduler", "`bin/holo migrate snapshot --source <fixture url> --blobs <run>/blobs --to <run>/snap` again"]}, "end_state": {"must_observe": ["exit code 2", "`already holds a snapshot taken at`", "the first manifest's sha256 unchanged"], "must_not_observe": ["`snapshot ready`", "a changed manifest", "an empty `<run>/snap/pg` directory"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The restored cluster under `<run>/snap/pg` answers 200 documents when `bin/holo migrate snapshot` has run on the quiet fixture world.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t \"MOVE-SNAPSHOT\"", "positive_example": "`openSource('<run>/snap')` answers `200` for `select count(*) from documents`"}, {"id": "TC-2", "type": "test_criterion", "description": "Every blob copied under `<run>/snap/blobs` has the sha256 of its `file_objects.content_hash`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t \"MOVE-SNAPSHOT\"", "positive_example": "3 files under `<run>/snap/blobs/<aa>/<bb>/<sha256>`, each hashing to its own name"}, {"id": "TC-3", "type": "test_criterion", "description": "`bin/holo migrate snapshot` exits 3 and creates no directory when the scheduler is writing the source.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t \"MOVE-SNAPSHOT\"", "positive_example": "exit code 3, stderr ending `Nothing was copied.`, and `<run>/snap2` absent"}, {"id": "TC-4", "type": "test_criterion", "description": "`bin/holo migrate snapshot` exits 2 when `--to` already holds a manifest.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t \"MOVE-SNAPSHOT\"", "positive_example": "exit code 2 with `already holds a snapshot taken at`"}, {"id": "TC-5", "type": "test_criterion", "description": "`manifest.json` `stays` lists `queue_jobs` with its bytes when the snapshot has run on the fixture world.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t \"MOVE-SNAPSHOT\"", "positive_example": "a `stays` entry for `queue_jobs` with a byte count and a one-line reason"}, {"id": "TC-6", "type": "test_criterion", "description": "The restored cluster holds no `queue_jobs` table when the snapshot has run.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t \"MOVE-SNAPSHOT\"", "positive_example": "`select to_regclass('queue_jobs')` answers null on the restored cluster"}, {"id": "TC-7", "type": "test_criterion", "description": "The first manifest's sha256 is unchanged when a second snapshot to the same `--to` is refused.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/snapshot.test.ts -t \"MOVE-SNAPSHOT\"", "positive_example": "the sha256 of `<run>/snap/manifest.json` read before and after the refused run are equal"}]}
-->

## Handoff

```json
{
  "task": "MOVE-004",
  "commit_sha": "275c2afef3d50a0f54f42254e25dee16068148bb",
  "done": "Resolved the one merge conflict in packages/platform/src/cli/commands/migrate.ts as a strict union: main's `reset` registration (with its cf-api/reset imports and its runReset body) and this task's `snapshot` registration/import are both present, every other registration (blobs, writers, export, rehearse) untouched, and every run function's exit-code mapping untouched. Committed with `git commit --no-edit` (pre-commit gates all green), confirmed `git rev-parse main` is still 1ab1e97cf5b4c2c1ef9829eee03e9ccaa8e9599f, then re-ran the task's verify verbatim (MOVE-SNAPSHOT) against a throwaway Postgres 18 fixture and the live local fleet `embed` role: exit 0, 3 tests passed, `[snapshot] exit 0` with documents 200 / file objects 3 — bytes copied, every sha256 matches. `./bin/holo migrate` lists all six subcommands and exits 2; `pnpm typecheck` exit 0; biome clean on the merged file; `git status --porcelain` empty.",
  "deviations": [
    "The first verify attempt with TMPDIR pointed straight at the run directory failed in beforeAll (ClusterRefusedError: pg_ctl could not start server) because of Postgres's 103-byte Unix-socket path limit; the successful run used TMPDIR=/tmp/move004/, a symlink to <runDir>/tmp, so the fixture copy still lived under the run directory and was deleted afterwards (the lane's own afterAll plus my cleanup). Both facts are recorded in evidence, not smoothed over."
  ],
  "concerns": [
    "A dangling zero-byte symlink remains at /tmp/move004 (it names the now-removed <runDir>/tmp). The kb-state guard refuses my `rm`/`unlink` of it because the link resolves under .kb-run-sprint, so the orchestrator must remove it: `unlink /tmp/move004`. It holds no data.",
    "The merge commit is HEAD (275c2afe); the task's own work commit b7b72a870ae884455ebb350357f6e12527e2ed81 is now an ancestor. Any review should read the union diff, not only the task commit: evidence/implementer-cycle-2/green/union-diff.log shows `git diff main HEAD` touches only the snapshot import + entry, and `git diff b7b72a87 HEAD` touches only main's reset import/entry/body."
  ],
  "findings": [
    "Postgres 18 refuses to start when `<socketDir>/.s.PGSQL.<port>` exceeds 103 bytes (`FATAL: could not create any Unix-domain sockets`), and startCluster() keeps the socket inside `<runDir>/pg/sockets`, so any lane run from a deep worktree path must use a short temp root or a short symlink to the real directory.",
    "The local fleet's `embed` role is up and real: http://127.0.0.1:4545/v1/embeddings with model `qwen3-embedding` answered HTTP 200 with a 1024-dimension vector before the run, and the seed embedded 220 passages without falling back.",
    "`./bin/holo migrate` post-merge lists blobs, writers, snapshot, reset, export, rehearse and exits 2; `holo migrate reset` and `holo migrate reset --env production` each still refuse with exit 2, so main's grammar survived the union."
  ],
  "scope_impact": [],
  "feedback": []
}
```
