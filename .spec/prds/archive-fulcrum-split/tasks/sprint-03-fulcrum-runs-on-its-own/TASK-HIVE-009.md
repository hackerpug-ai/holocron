# HIVE-009 — The hive's host database holds the survivor tables, copied once from the host's own database with a recorded watermark

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: C
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Assignee: mastra-implementer
> Priority: P0

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** The hive's database `fulcrum` on its host is empty after HIVE-002 prepares the host: a research run finds no passages to retrieve from, and gate step 3 expects sources, embedded passages and one recorded copy. The earlier plan loaded it from the holocron device's production database; the owner withdrew that permission on 2026-11-04 ("one read-only prod DB copy: NOT authorised. Use the device's own database."), so nothing may be read from the holocron device.

**Why it matters.** Gate step 3 reads `fulcrum` and expects `t|t|t|t|0`: no retired table, at least one source, exactly one `hive_survivor_copy` row, at least one embedded passage, and no delivery yet. The copy and its watermark are also the mechanism the later copy from the device runs on, so it must be proven on the device's own schema now.

**Current.** The hive's host (`HOLO_HIVE_HOST`, `kamino` this sprint) held no database of ours on 2026-11-04. Nothing builds a source or copies survivor tables. The repository holds one committed corpus written for the reusable ingestion path: `SEARCH_CORPUS_DOCUMENTS` in `packages/platform/src/db/fixtures/search-corpus.ts`, 181 authored documents that `seed:e2e --search-corpus` already writes through `writeDocumentCorpus` and `embedRun`.

**Desired.** The host builds its own device-shaped source database `hive_source` inside `fulcrum-hive-pg`, with the device's own migrations, the reusable ingestion path and embeddings from its own router's `embed` role. One script copies the survivor tables, and only they, from that source into `fulcrum` in one snapshot with one watermark row, and refuses a second copy.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Read the host from `HOLO_HIVE_HOST` and act on it only through Herdr (`hc exec --on "$HOLO_HIVE_HOST" --timeout <s> -- …`, never above 600 s per call), or in-process when it is `local`. Unset, print `hive-survivor-copy: host_not_set: set HOLO_HIVE_HOST` to stderr, exit 2 and contact nothing.
- MUST: Build the source only through `source`: create the database in `fulcrum-hive-pg` when absent, apply the device migration set with `bin/holo db:migrate` (no `HOLO_MIGRATIONS_DIR`), write `SEARCH_CORPUS_DOCUMENTS` through `writeDocumentCorpus` with deterministic ids `hive-source-<n>`, and fill every NULL embedding with `embedRun` whose `embedFn` posts to `http://127.0.0.1:<port>/v1/embeddings` with model `embed`, the `authorization()` header from `readHiveRouter()` and the manifest's `passage: ` prefix applied by `applyEmbedPrefix`.
- MUST: Copy exactly the names in `HIVE_SURVIVOR_TABLES` (HIVE-001) other than the five `hive_*` tables and `inference_telemetry`, read on the host with `bun` from the shipped tree, so the list has one source.
- MUST: Take the whole copy as one `pg_dump --data-only --no-owner --no-privileges --disable-triggers` run (one snapshot) piped into one `psql --single-transaction -v ON_ERROR_STOP=1`, both inside `fulcrum-hive-pg` as user `fulcrum`, with the `hive_survivor_copy` insert in the same transaction.
- MUST: Record one `hive_survivor_copy` row: `watermark` = the source's `now()` read just before the dump starts, `copied_at` = `now()`, `source` = `host:<source db>`, and `table_counts` = the per-table row counts in the target after the load.
- MUST: Refuse a second copy before writing anything: when the target's `hive_survivor_copy` holds a row, print `SURVIVOR_ALREADY_COPIED: the target already holds a survivor copy taken at <watermark>` and exit 1.
- MUST: Load the host's `fulcrum` exactly once in this task, from `hive_source` built by `source` with every corpus document, after the test passes; keep both outputs.
- NEVER: Read, copy from, or connect to the holocron device or its production database; that permission was withdrawn on 2026-11-04.
- NEVER: Copy `queue_jobs` or any other queue bookkeeping, `documents`, a retired table, `inference_telemetry` or a `hive_*` table.
- NEVER: Insert a passage or a vector with SQL; every source passage comes from `writeDocumentCorpus` and every vector from the host's router.
- NEVER: Print a database password or the router key; output names databases only.
- NEVER: Name a machine (`kamino`, `inference1`, `inference2`, `holocron`) in the script, the loader or the test; the test reads the host from `HOLO_HIVE_HOST`, fails naming it when unset, never skips and never falls back.
- NEVER: Write to the host's `fulcrum` from the test; only `HIVE-SURVIVOR-LOADED` reads it.
- NEVER: Restart, reconfigure or load-test the host's router or a pool machine; the loader only calls `embed` through the router.
- STRICTLY: The `HIVE-SURVIVOR-COPY` case builds its own `fulcrum_src_<run>` and `fulcrum_dst_<run>` in `fulcrum-hive-pg` and its own release home `~/fulcrum-it/<run>` on the host, and drops both databases and removes the home in `afterAll` and on SIGINT and SIGTERM.
- STRICTLY: Name the cases `HIVE-SURVIVOR-COPY` and `HIVE-SURVIVOR-LOADED` at the start of their `it()` titles, and fail closed when `PLATFORM_IT` is not `1`, when `HOLO_HIVE_HOST` is unset, or when the host does not answer; never skip.

## SPECIFICATION

**Objective:** Load the hive host's database `fulcrum` once with survivor tables copied from a device-shaped database the host builds itself, embeddings intact, and record the watermark a later top-up starts from.

**Success state:** `HIVE-SURVIVOR-COPY` passes on the host named by `HOLO_HIVE_HOST`: copying a host-built source with 3 corpus documents, their embedded passages, 2 `research_sessions` and 5 `queue_jobs` leaves the target with `sources` 3, the same number of passages all embedded, `research_sessions` 2, no `queue_jobs` and no `documents` table, and one `hive_survivor_copy` row whose `table_counts` equal the source counts and whose `source` is `host:fulcrum_src_<run>`; the second run exits 1 with `SURVIVOR_ALREADY_COPIED`; an unset host exits 2 with `host_not_set`. `HIVE-SURVIVOR-LOADED` passes on the host's `fulcrum`: gate step 3's columns read `t|t|t|t` and its one copy row names `host:hive_source`.

## IMPLEMENTATION STEPS

1. Write `packages/platform/tests/integration/hive/survivor-copy.test.ts` first and keep its failing run under `.tmp/HIVE-009/cycle-1/red/` (the script does not exist). Case `HIVE-SURVIVOR-COPY`: read `HOLO_HIVE_HOST` (unset: throw naming it); check the host answers with `docker exec fulcrum-hive-pg pg_isready -U fulcrum` through Herdr (or in-process when `local`), failing closed with what is missing; register cleanup for `afterAll`, SIGINT and SIGTERM before the first host change; ship the worktree with `HOLO_HIVE_HOME=~/fulcrum-it/<run> bash scripts/hive-release.sh --worktree <repo root>` and copy `~/fulcrum/hive.env` into `~/fulcrum-it/<run>/` on the host; `createdb -U fulcrum fulcrum_dst_<run>` in the container; run `source --db fulcrum_src_<run> --documents 3`; add 2 `research_sessions` with `startResearchSession` (explicit `sql` client on the source) and 5 jobs with `enqueue` (`databaseUrl` = the source) from the shipped tree with `bun`; run `copy` with `HOLO_HIVE_HOST` unset, then set, count both sides, then run `copy` again. Case `HIVE-SURVIVOR-LOADED`: read the host's `fulcrum` with gate step 3's query and the copy row, writing nothing.
2. Write `packages/platform/src/hive/survivor-source.ts`, run on the host as `bun <tree>/packages/platform/src/hive/survivor-source.ts --documents <n>` with `DATABASE_URL` set to the source: for each of the first `<n>` corpus documents call `writeDocumentCorpus(sql, { id: 'hive-source-<n>', title, content: body, created_at_ms: <fixed epoch + n * 1000> }, { embeddingMetaSource: 'hive:survivor-source', embeddingMeta: { modelId: 'embed', modelRevision: <the manifest embed revision>, provider: 'fleet', endpoint: 'http://127.0.0.1:<port>', embeddingDimension: 1024 } })`, then `embedRun({ sql, embedFn })` with the `embedFn` in CRITICAL CONSTRAINTS; print the source, passage and unembedded counts as JSON. It reads the router through `readHiveRouter()` and never prints the key.
3. Write `scripts/hive-survivor-copy.sh` (bash, `set -euo pipefail`) with verbs `source` and `copy`. A `host` function runs a command through `hc exec --on "$HOLO_HIVE_HOST" --timeout 600 -- sh -c` or locally for `local`. The tree on the host is `<HOLO_HIVE_HOME>/current` (default `~/fulcrum`); the connection is `DATABASE_URL` from `<HOLO_HIVE_HOME>/hive.env` with its database name replaced, read on the host and never printed.
4. `source`: create the database when `psql -lqt` does not list it, run `bin/holo db:migrate --json` against it with no `HOLO_MIGRATIONS_DIR` and stop on a non-zero exit, then run the loader. If a call reaches Herdr's 600 s cap, running `source` again resumes: `writeDocumentCorpus` upserts by deterministic id and `embedRun` embeds only NULL rows.
5. `copy`: refuse first (read `select count(*), max(watermark) from hive_survivor_copy` when the table exists); apply the survivor set with `HOLO_MIGRATIONS_DIR=<tree>/packages/platform/src/hive/migrations bin/holo db:migrate --json`; read the table list with `bun -e` importing `HIVE_SURVIVOR_TABLES` from `<tree>/packages/platform/src/db/migrate.ts`; read the watermark with `select now()` on the source; then one `docker exec -i fulcrum-hive-pg sh -c '{ pg_dump …; printf "INSERT …"; } | psql --single-transaction -v ON_ERROR_STOP=1 -U fulcrum -d <target>'`; print `copied <n> tables, <passages> passages, watermark <watermark>`.
6. Run the test until both cases pass, except that `HIVE-SURVIVOR-LOADED` stays red until the next step.
7. Load the host's `fulcrum` once, from this worktree without touching `~/fulcrum/current`: ship the worktree with `HOLO_HIVE_HOME=~/fulcrum-it/hive-009-load bash scripts/hive-release.sh --worktree <worktree>`, copy `~/fulcrum/hive.env` into that home, run `HOLO_HIVE_HOST=kamino HOLO_HIVE_HOME=~/fulcrum-it/hive-009-load bash scripts/hive-survivor-copy.sh source --db hive_source` (again until it prints `0 without embedding`), then `… copy --source-db hive_source --target-db fulcrum` once, keep both outputs under `.tmp/HIVE-009/`, and remove `~/fulcrum-it/hive-009-load`. Then run `HIVE-SURVIVOR-LOADED` and gate step 3.
8. Run the lint, typecheck and boundaries gates and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **host_device_source** (cli): On the hive host named by `HOLO_HIVE_HOST`, inside `fulcrum-hive-pg`: a private source `fulcrum_src_<run>` built by `hive-survivor-copy.sh source --db fulcrum_src_<run> --documents 3` (the device's own migrations, the first 3 corpus documents through `writeDocumentCorpus`, every passage embedded by the host router's `embed` role), plus 2 `research_sessions` written by the session writer and 5 `queue_jobs` written by the real queue's `enqueue`; and an empty private target `fulcrum_dst_<run>` made with `createdb`.
  - source: 3 `sources`, at least 3 `passages`, 0 passages without an embedding, 2 `research_sessions`, 5 `queue_jobs`
  - target: 0 tables in schema `public`
- **host_loaded_database** (cli): The hive host's `fulcrum` after this task's one production load: `source --db hive_source` with every corpus document, then `copy --source-db hive_source --target-db fulcrum`.
  - 1 `hive_survivor_copy` row with `source` `host:hive_source`
  - more than 0 `sources` and more than 0 embedded `passages`
  - no `documents`, `etl_stage` or `convex_id_map` table

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The survivor tables, and only they, land whole in an empty hive database from a source the host built itself, with a watermark, once [PRIMARY]

**GIVEN** on the host named by `HOLO_HIVE_HOST`, a private source `fulcrum_src_<run>` built by `hive-survivor-copy.sh source` (device migrations, 3 corpus documents, every passage embedded by the host router's `embed` role) plus 2 `research_sessions` and 5 `queue_jobs`, and an empty private target `fulcrum_dst_<run>` (`host_device_source`)  
**WHEN** `scripts/hive-survivor-copy.sh copy --source-db fulcrum_src_<run> --target-db fulcrum_dst_<run>` runs, the rows are counted on both sides, it runs a second time, and it runs once with `HOLO_HIVE_HOST` unset  
**THEN** `sources` 3 = 3, passages equal on both sides with every embedding present, `research_sessions` 2 = 2, no `queue_jobs` and no `documents` table in the target, one `hive_survivor_copy` row whose `table_counts` equal the source counts and whose `source` is `host:fulcrum_src_<run>`; the second run exits 1 with `SURVIVOR_ALREADY_COPIED`, and the unset run exits 2 with `host_not_set` and writes nothing

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/survivor-copy.test.ts` |
| Test function | `HIVE-SURVIVOR-COPY` |
| Tier | `integration` |
| Verification service | the real hive host named by `HOLO_HIVE_HOST`, reached over real Herdr: two private databases in its real `fulcrum-hive-pg` container, a source built by the device's own migrations and filled through the real ingestion path with embeddings from the host's own router, and an empty target, copied by the real `scripts/hive-survivor-copy.sh` |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` |
| Positive example | copying a host-built source with 3 sources, their embedded passages, 2 `research_sessions` and 5 `queue_jobs` leaves the target with equal source, passage and session counts, every passage embedded, no `queue_jobs` table, and 1 `hive_survivor_copy` row whose `table_counts` match and whose `source` is `host:fulcrum_src_<run>`; the second copy prints `SURVIVOR_ALREADY_COPIED` and exits 1 |
| RED input | today `bash scripts/hive-survivor-copy.sh` fails `No such file or directory`, so no private target ever holds a passage or a copy row |

SCENARIO_SUMMARY: On the real host, the real script builds a device-shaped source through the ingestion path and the host's router, copies its survivor tables into an empty private database, and both sides are counted; the second run and the unset-host run are refused by name.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-2 — The hive host's own database holds the survivor tables from exactly one recorded copy of the host's own source

**GIVEN** the host's `fulcrum` after this task's one production load: `source --db hive_source`, then `copy --source-db hive_source --target-db fulcrum` (`host_loaded_database`)  
**WHEN** the test reads `fulcrum` through `hc exec --on "$HOLO_HIVE_HOST" -- docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum` with gate step 3's query and the copy row, writing nothing  
**THEN** the step 3 columns read `t|t|t|t`, the one `hive_survivor_copy` row names `host:hive_source` with a watermark earlier than its `copied_at`, and the embedded passages number at least the copy's passage count, which is above 0

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/survivor-copy.test.ts` |
| Test function | `HIVE-SURVIVOR-LOADED` |
| Tier | `integration` |
| Verification service | the hive host's real `fulcrum` database in its real `fulcrum-hive-pg` container, read over real Herdr |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-LOADED"` |
| Positive example | on the loaded host the gate step 3 query prints `t\|t\|t\|t` before its outbox count, and the one `hive_survivor_copy` row reads `source` `host:hive_source` with a `watermark` earlier than its `copied_at` |
| RED input | today `hc exec --on "$HOLO_HIVE_HOST" -- docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -c 'select 1'` fails because no `fulcrum-hive-pg` container exists, and after HIVE-002 alone `fulcrum` holds 0 `hive_survivor_copy` rows |

SCENARIO_SUMMARY: The test reads the host's own `fulcrum` over Herdr, read-only, with gate step 3's query and the copy row it was loaded with.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | The target holds 3 `sources` after the copy of a source holding 3. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | `select count(*) from sources` prints `3` on both databases |
| TC-2 | Every passage copied into the target has a non-null embedding and the passage counts are equal. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | `select count(*) filter (where embedding is null) from passages` prints `0` on the target, and the passage count equals the source's |
| TC-3 | The target's `hive_survivor_copy` holds 1 row whose `table_counts` equal the source counts and whose `source` is `host:fulcrum_src_<run>`. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | `table_counts->>'sources'` is `3`, `table_counts->>'research_sessions'` is `2`, and `source` is `host:fulcrum_src_<run>` |
| TC-4 | The target holds no `queue_jobs` table and no `documents` table after copying a source that holds 5 queue jobs. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | `to_regclass('public.queue_jobs')` and `to_regclass('public.documents')` print empty values on the target |
| TC-5 | A second copy into the same target exits 1 with `SURVIVOR_ALREADY_COPIED` and leaves 1 copy row. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | stderr `SURVIVOR_ALREADY_COPIED: the target already holds a survivor copy taken at …`, exit `1`, and still 1 copy row |
| TC-6 | With `HOLO_HIVE_HOST` unset, the script exits 2 with `host_not_set` and writes no copy row. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | stderr `hive-survivor-copy: host_not_set: set HOLO_HIVE_HOST`, exit `2`, and the target's copy row count unchanged |
| TC-7 | The host's `fulcrum` reads `t\|t\|t\|t` on gate step 3's columns and holds one copy row naming `host:hive_source`. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-LOADED"` | the step 3 query prints `t\|t\|t\|t\|0` before any run and the copy row's `source` reads `host:hive_source` |

## READING LIST (canonical pattern first)

- `packages/platform/src/db/seed-e2e.ts` :1640-1730 - the canonical pattern: the committed corpus written through `writeDocumentCorpus` with fixed epochs, then `embedRun` and `embedVerify` through the real fleet
- `packages/platform/src/db/fixtures/search-corpus.ts` :1-60, 2540-2557 - `SearchCorpusDocument` and `SEARCH_CORPUS_DOCUMENTS`, the 181 committed documents the source is built from
- `packages/platform/src/etl/corpus-write.ts` :18-130 - `writeDocumentCorpus`: deterministic source and passage ids, upsert on re-run, `embeddingMeta` to skip the laptop model lookup
- `packages/platform/src/inference/embed-run.ts` :1-120 - `embedRun` and its `embedFn` and `sql` options; per-passage commits, so an interrupted run resumes
- `packages/platform/src/inference/embed.ts` :60-90 - `applyEmbedPrefix`, the document-mode prefix the loader applies
- `packages/platform/fleet/manifest.json` :56-79 - the embed role's 1024 dimension and `passage: ` / `query: ` prefix policy
- `packages/platform/src/research/session-writer.ts` :145-200 - `startResearchSession`, which the test uses to put 2 research sessions in its source
- `packages/platform/src/queue/priority.ts` :25-60 - `enqueue` with `databaseUrl`, which the test uses to put 5 queue jobs in its source
- `packages/platform/src/db/migrate.ts` :50-60, 155-175 - `HOLO_MIGRATIONS_DIR` and `applyMigrations`; the device set is the default directory
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :145-161 - copied once, queue bookkeeping never copied, the watermark the later top-up starts from
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md` :36-51 - the survivor tables of the hive's local Postgres

## GUARDRAILS

**WRITE-ALLOWED**

- scripts/hive-survivor-copy.sh (NEW)
- packages/platform/src/hive/survivor-source.ts (NEW)
- packages/platform/tests/integration/hive/survivor-copy.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/db/** - the migration sets, the runner and the corpus are read, not edited
- packages/platform/src/hive/fleet-router.ts - HIVE-010's reader is used, not edited
- packages/platform/src/etl/** - the ingestion path is reused as it is
- packages/platform/src/inference/** - the embedding code is reused as it is
- scripts/hive-release.sh - HIVE-002's
- packages/archive/**
- packages/web/**

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- hive-host:pg-5433

## CAPABILITY CHAIN

- **touches**: CAP-CUT-01
- **provide**: `scripts/hive-survivor-copy.sh source --db <name> [--documents <n>]`: on `HOLO_HIVE_HOST`, creates `<name>` in `fulcrum-hive-pg` when absent, applies the device migration set to it, writes the first `<n>` (default every one) documents of the committed corpus through the reusable ingestion path, embeds every passage through the host router's `embed` role, and prints `source <name>: <s> sources, <p> passages, <z> without embedding`; a rerun resumes and changes nothing once `<z>` is 0
- **provide**: `scripts/hive-survivor-copy.sh copy --source-db <name> --target-db <name>`: refuses a second copy with `SURVIVOR_ALREADY_COPIED`, applies the survivor migration set to the target, copies the survivor tables only in one snapshot and one transaction with one `hive_survivor_copy` row (`watermark`, `copied_at`, `source` = `host:<source db>`, `table_counts`), and prints `copied <n> tables, <p> passages, watermark <ts>`; with `HOLO_HIVE_HOST` unset it prints `hive-survivor-copy: host_not_set: set HOLO_HIVE_HOST` and exits 2
- **provide**: `packages/platform/src/hive/survivor-source.ts`: the corpus loader the `source` verb runs on the host with `bun`, writing through `writeDocumentCorpus` and embedding through `embedRun` with an `embedFn` that calls the host router's `embed` role
- **provide**: the hive host's `fulcrum` loaded once from its own `hive_source`, holding one `hive_survivor_copy` row (gate step 3)
- **consume**: the survivor migration set, `HIVE_SURVIVOR_TABLES` and the `hive_survivor_copy` table (HIVE-001)
- **consume**: the `fulcrum-hive-pg` container with user `fulcrum` and database `fulcrum`, the hive home's `hive.env` `DATABASE_URL`, and `scripts/hive-release.sh --worktree` with `HOLO_HIVE_HOME` (HIVE-002)
- **consume**: `readHiveRouter()`: the host router's port and `authorization()` read from the host's fleet document and key file (HIVE-010)
- **consume**: the existing ingestion path `writeDocumentCorpus`, `embedRun` with its `embedFn` option, `applyEmbedPrefix`, the embed role's prefix policy in `packages/platform/fleet/manifest.json`, and the committed corpus `SEARCH_CORPUS_DOCUMENTS`
- **boundary_contract**: nothing on the holocron device is read, connected to or written; its database stays whole
- **boundary_contract**: queue bookkeeping, retired tables, `inference_telemetry` and the `hive_*` tables are never copied
- **boundary_contract**: the copy row's `source` names the host database it came from, never a URL, a password or a machine, so a later copy from the device is never mistaken for this one
- **boundary_contract**: every model call the loader makes is an `embed` call to the host's own router on loopback; it never calls a pool machine's model server directly

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Fulcrum survivor)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (Fulcrum local Postgres)
- HIVE-001 task file (`HIVE_SURVIVOR_TABLES`, `hive_survivor_copy`)
- HIVE-002 task file (`fulcrum-hive-pg`, the hive home, `scripts/hive-release.sh`)
- HIVE-010 task file (`readHiveRouter()`)

**Interaction notes**

- ORDER: the test first (RED: the script does not exist), then the loader, the `source` verb, the refusal, the migration step, the table list, the dump and load, then the one production load.
- RED: before the task, `bash scripts/hive-survivor-copy.sh` fails `No such file or directory`, and the host's `fulcrum` holds 0 `hive_survivor_copy` rows. Save it under `.tmp/HIVE-009/cycle-1/red/`.
- `--disable-triggers` keeps the beliefs triggers from rejecting historical rows during the load; it needs a superuser or the tables' owner, and `fulcrum` is both in `fulcrum-hive-pg`.
- Applying the device set to a source creates the cluster-wide roles `holocron_app` and `holocron_owner` in `fulcrum-hive-pg` (device migrations 0004 and 0041); they stay after the test drops its databases and own nothing in `fulcrum`.
- The watermark is read just before `pg_dump` takes its snapshot, so a row committed in between is newer than the watermark and a later top-up copies it again; the watermark is never later than the snapshot.
- The device embedding client (`embed()`) asks for `qwen3-embedding` at the laptop router; the host's router serves only `divergent`, `convergent` and `embed`, so the loader passes `embedRun` its own `embedFn` for the `embed` role.

**Pattern:**

```bash
# scripts/hive-survivor-copy.sh copy — the body run on the host in one Herdr call: one snapshot, one transaction, the watermark inside it
WM=$(docker exec fulcrum-hive-pg psql -U fulcrum -d "$SRC" -Atc 'select now()')
{
  docker exec fulcrum-hive-pg pg_dump -U fulcrum -d "$SRC" --data-only --no-owner --no-privileges --disable-triggers $(printf -- '--table=public.%s ' "${TABLES[@]}")
  printf "INSERT INTO hive_survivor_copy (watermark, source, table_counts) SELECT '%s', 'host:%s', jsonb_build_object(%s);\n" "$WM" "$SRC" "$COUNTS_SQL"
} | docker exec -i fulcrum-hive-pg psql -U fulcrum -d "$DST" --single-transaction -v ON_ERROR_STOP=1
```

**Pattern source:** packages/platform/src/db/seed-e2e.ts:1653-1720 (the corpus through writeDocumentCorpus and embedRun) and packages/platform/tests/integration/seed-e2e-reset-scope.test.ts:63-110 (real Postgres binaries spawned by a test)

**Anti-pattern:** Reading from the holocron device; inserting passages or vectors with SQL; copying table by table in separate transactions; `pg_dump` of the whole database; copying `queue_*`; an `INSERT … SELECT` over `dblink` that skips the embeddings; a watermark written in a second transaction; a test that writes to the host's `fulcrum`; a machine name as a default for `HOLO_HIVE_HOST`.

## AGENT INSTRUCTIONS (TDD Flow)

Write the failing vitest cases FIRST and capture RED under `.tmp/HIVE-009/cycle-1/red/` (the script does not exist), then write the loader and the script until `HIVE-SURVIVOR-COPY` is GREEN. The test drives the real host named by `HOLO_HIVE_HOST` through real Herdr, the real `fulcrum-hive-pg` container and the real router; it fails closed without `PLATFORM_IT=1`, without `HOLO_HIVE_HOST` or without an answering host, and never skips. Then run the one production load into the host's `fulcrum` and turn `HIVE-SURVIVOR-LOADED` GREEN; keep every output under `.tmp/HIVE-009/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | exit 0: equal source, passage and session counts with every embedding present, no `queue_jobs` or `documents` table, 1 copy row matching the counts and naming `host:fulcrum_src_<run>`, `SURVIVOR_ALREADY_COPIED` on the second run and `host_not_set` with exit 2 when the host is unset | copying a host-built source with 3 sources, their embedded passages, 2 `research_sessions` and 5 `queue_jobs` leaves the target with equal source, passage and session counts, every passage embedded, no `queue_jobs` table, and 1 `hive_survivor_copy` row whose `table_counts` match and whose `source` is `host:fulcrum_src_<run>`; the second copy prints `SURVIVOR_ALREADY_COPIED` and exits 1 |
| AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-LOADED"` | exit 0: the host's `fulcrum` reads `t\|t\|t\|t` on gate step 3's columns and its one copy row names `host:hive_source` | on the loaded host the gate step 3 query prints `t\|t\|t\|t` before its outbox count, and the one `hive_survivor_copy` row reads `source` `host:hive_source` with a `watermark` earlier than its `copied_at` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/hive/survivor-source.ts packages/platform/tests/integration/hive/survivor-copy.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The survivor copy fills the Mastra hive's own database with the evidence its research runs retrieve from, through the platform's own ingestion and embedding code; the mastra implementer owns the hive's data and the script that loads it.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/HIVE-009/cycle-N/`
- the row counts read on both private databases in the test output
- the production `source` and `copy` outputs and the gate step 3 output read after them
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the table list comes from `HIVE_SURVIVOR_TABLES` and excludes the `hive_*` tables and `inference_telemetry`
- the dump, the load and the copy row are one snapshot and one transaction
- the refusal runs before any write and leaves the target unchanged
- the source is built only by the device migrations, `writeDocumentCorpus` and `embedRun` through the host's router; no SQL-inserted passage or vector
- nothing in the diff names a machine or contacts the holocron device; an unset `HOLO_HIVE_HOST` exits 2 with `host_not_set`
- the test builds and drops its own two databases and home and never writes to `fulcrum`
- no password or key appears in the script's output
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** HIVE-001 (the survivor migration set, `HIVE_SURVIVOR_TABLES` and the `hive_survivor_copy` table the copy reads and loads into), HIVE-002 (the `fulcrum-hive-pg` container, the hive home's `hive.env` and `scripts/hive-release.sh --worktree` the script and its test run through), HIVE-010 (`readHiveRouter`, the router port and authorization the loader's embedding calls use)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- DECISION (re-plan 2026-11-04): the host's survivor data comes from the host itself. The source is `hive_source`, a database the host builds inside its own `fulcrum-hive-pg` with the device's own migration set, filled through the reusable ingestion path (`writeDocumentCorpus`, `embedRun`) from the repository's committed corpus `SEARCH_CORPUS_DOCUMENTS` (181 documents), every passage embedded by the pool through the host's own router's `embed` role. The copy then moves its survivor tables into `fulcrum` once, with a watermark. Reasons: (1) the owner withdrew the production database copy and said "Use the device's own database"; the Herdr device is the hive's host, which held no database of ours, so the host must build its own; (2) gate step 3 needs sources, embedded passages and exactly one copy row, and a copy needs a source; (3) building the source with the device's own migrations proves the copy on the exact schema a later copy from the device will read, so that copy reuses this script unchanged; (4) the corpus is committed prose already written for this ingestion path, so nothing is invented, nothing is SQL-inserted and the counts are deterministic; (5) the embeddings come from the pool through the same router and role the hive retrieves with, so research on `fulcrum` can use them.
- What the decision does not give: the device's real evidence graph (more than 11000 embedded passages on 2026-11-04) is not on the host after this sprint. Copying it needs the owner's permission to read the device, which was withdrawn. The copy row's `source` reads `host:hive_source`, so nothing mistakes this copy for one from the device; a later copy from the device goes into a fresh database, because this `fulcrum` already holds its one copy row and the script refuses a second.
- Removed from the earlier plan: `--source-device` and its `ssh holocron 'docker exec holocron-production-postgres-1 …'` path, the open owner question about reading the live device database, the production gate that expected more than 11000 passages, and every `inference1` path (the old cluster on `inference1`, Homebrew paths on the host, the SSH tunnel). The hive's host is `HOLO_HIVE_HOST`; this sprint's value is `kamino`, which appears only in the production-load step.
- Dependencies: HIVE-010 is a new edge. The loader embeds through the host's router, and the router's port and key are read only through HIVE-010's `readHiveRouter()`; reading the fleet document a second time here would duplicate that reader. With HIVE-002 and HIVE-010 as needs, this task computes to wave C, not the roadmap's B. Nothing waits on it: gate step 3 reads its result and no task depends on it.
- `exclusive_resources` holds `hive-host:pg-5433` because the one production load migrates and writes the host's `fulcrum`. The test itself only creates and drops private databases in that container.
- `inference_telemetry` is in the survivor schema because the hive writes it, but it is not copied: the hive's call history starts with its first run. The loader's own embedding calls go through `embedFn` and write no telemetry.
- surface_policy is null on both ACs: they are integration-tier task-local proofs of a data load, not hive surface tests. This task owns no locked flow.
- Sprint 01 or 02 tests this task changes: none. Open owner questions this task waits on: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-009", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"host_device_source": {"description": "On the hive host named by `HOLO_HIVE_HOST`, inside `fulcrum-hive-pg`: a private source `fulcrum_src_<run>` built by `hive-survivor-copy.sh source --db fulcrum_src_<run> --documents 3` (the device's own migrations, the first 3 corpus documents through `writeDocumentCorpus`, every passage embedded by the host router's `embed` role), plus 2 `research_sessions` written by the session writer and 5 `queue_jobs` written by the real queue's `enqueue`; and an empty private target `fulcrum_dst_<run>` made with `createdb`.", "seed_method": "cli", "records": ["source: 3 `sources`, at least 3 `passages`, 0 passages without an embedding, 2 `research_sessions`, 5 `queue_jobs`", "target: 0 tables in schema `public`"]}, "host_loaded_database": {"description": "The hive host's `fulcrum` after this task's one production load: `source --db hive_source` with every corpus document, then `copy --source-db hive_source --target-db fulcrum`.", "seed_method": "cli", "records": ["1 `hive_survivor_copy` row with `source` `host:hive_source`", "more than 0 `sources` and more than 0 embedded `passages`", "no `documents`, `etl_stage` or `convex_id_map` table"]}}, "guardrails": {"write_allowed": ["scripts/hive-survivor-copy.sh (NEW)", "packages/platform/src/hive/survivor-source.ts (NEW)", "packages/platform/tests/integration/hive/survivor-copy.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/db/** - the migration sets, the runner and the corpus are read, not edited", "packages/platform/src/hive/fleet-router.ts - HIVE-010's reader is used, not edited", "packages/platform/src/etl/** - the ingestion path is reused as it is", "packages/platform/src/inference/** - the embedding code is reused as it is", "scripts/hive-release.sh - HIVE-002's", "packages/archive/**", "packages/web/**"]}, "exclusive_resources": ["hive-host:pg-5433"], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-009", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "expected": "exit 0: equal source, passage and session counts with every embedding present, no `queue_jobs` or `documents` table, 1 copy row matching the counts and naming `host:fulcrum_src_<run>`, `SURVIVOR_ALREADY_COPIED` on the second run and `host_not_set` with exit 2 when the host is unset", "positive_example": "copying a host-built source with 3 sources, their embedded passages, 2 `research_sessions` and 5 `queue_jobs` leaves the target with equal source, passage and session counts, every passage embedded, no `queue_jobs` table, and 1 `hive_survivor_copy` row whose `table_counts` match and whose `source` is `host:fulcrum_src_<run>`; the second copy prints `SURVIVOR_ALREADY_COPIED` and exits 1"}, {"gate": "AC-2", "phase": "task", "owner_task_id": "HIVE-009", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-LOADED\"", "expected": "exit 0: the host's `fulcrum` reads `t|t|t|t` on gate step 3's columns and its one copy row names `host:hive_source`", "positive_example": "on the loaded host the gate step 3 query prints `t|t|t|t` before its outbox count, and the one `hive_survivor_copy` row reads `source` `host:hive_source` with a `watermark` earlier than its `copied_at`"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-009", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/hive/survivor-source.ts packages/platform/tests/integration/hive/survivor-copy.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-009", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-009", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN on the host named by `HOLO_HIVE_HOST`, a private source `fulcrum_src_<run>` built by `hive-survivor-copy.sh source` (device migrations, 3 corpus documents, every passage embedded by the host router's `embed` role) plus 2 `research_sessions` and 5 `queue_jobs`, and an empty private target `fulcrum_dst_<run>` (`host_device_source`) WHEN `scripts/hive-survivor-copy.sh copy --source-db fulcrum_src_<run> --target-db fulcrum_dst_<run>` runs, the rows are counted on both sides, it runs a second time, and it runs once with `HOLO_HIVE_HOST` unset THEN `sources` 3 = 3, passages equal on both sides with every embedding present, `research_sessions` 2 = 2, no `queue_jobs` and no `documents` table in the target, one `hive_survivor_copy` row whose `table_counts` equal the source counts and whose `source` is `host:fulcrum_src_<run>`; the second run exits 1 with `SURVIVOR_ALREADY_COPIED`, and the unset run exits 2 with `host_not_set` and writes nothing", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/survivor-copy.test.ts", "test_function": "HIVE-SURVIVOR-COPY", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "copying a host-built source with 3 sources, their embedded passages, 2 `research_sessions` and 5 `queue_jobs` leaves the target with equal source, passage and session counts, every passage embedded, no `queue_jobs` table, and 1 `hive_survivor_copy` row whose `table_counts` match and whose `source` is `host:fulcrum_src_<run>`; the second copy prints `SURVIVOR_ALREADY_COPIED` and exits 1", "red_input": "today `bash scripts/hive-survivor-copy.sh` fails `No such file or directory`, so no private target ever holds a passage or a copy row", "test_tier": "integration", "verification_service": "the real hive host named by `HOLO_HIVE_HOST`, reached over real Herdr: two private databases in its real `fulcrum-hive-pg` container, a source built by the device's own migrations and filled through the real ingestion path with embeddings from the host's own router, and an empty target, copied by the real `scripts/hive-survivor-copy.sh`", "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "the real hive host named by `HOLO_HIVE_HOST`, reached over real Herdr: two private databases in its real `fulcrum-hive-pg` container, a source built by the device's own migrations and filled through the real ingestion path with embeddings from the host's own router, and an empty target, copied by the real `scripts/hive-survivor-copy.sh`", "topology": "single-node", "negative_control": {"would_fail_if": ["the copy includes queue bookkeeping, so a `queue_jobs` table or row arrives in the target", "embeddings are dropped in transit, so a target passage has a null `embedding`", "no watermark is recorded, so `hive_survivor_copy` holds 0 rows", "a second run appends a second copy instead of refusing", "the copy is a stub that only writes the watermark row, so 0 passages arrive", "the source is built from SQL-inserted rows with made-up vectors instead of the ingestion path and the host router, so the source passages carry no real embedding", "the script falls back to a machine when `HOLO_HIVE_HOST` is unset instead of refusing"]}, "evidence": {"forms": ["db_query", "stdout"], "examples": ["the row counts read on both databases", "the script's `copied <n> tables, <p> passages, watermark <ts>` line", "the second run's `SURVIVOR_ALREADY_COPIED` line and exit code"], "required_capture": true}, "build_proof": {"range": "anything that proves the survivor tables, and only they, move from a device-shaped database the host built itself into an empty hive database in one snapshot with one watermark row, and that a second copy is refused before it writes", "examples": ["`pg_dump --data-only` of the survivor tables piped into one `psql --single-transaction` that also inserts the copy row", "a refusal that reads `hive_survivor_copy` before any write"]}, "cases": [{"start_ref": "host_device_source", "action": {"actor": "cli_user", "steps": ["`HOLO_HIVE_HOST=<host> HOLO_HIVE_HOME=~/fulcrum-it/<run> bash scripts/hive-survivor-copy.sh copy --source-db fulcrum_src_<run> --target-db fulcrum_dst_<run>`", "count `sources`, `passages`, passages with an embedding and `research_sessions` on both databases, and read the target's `hive_survivor_copy` row", "run the same `copy` command a second time"]}, "end_state": {"must_observe": ["the first run exits 0 and prints `copied <n> tables, <p> passages, watermark <ts>`", "`sources` 3 = 3, `passages` equal on both sides with every target passage embedded, `research_sessions` 2 = 2", "the target's `hive_survivor_copy` holds 1 row whose `table_counts` equal the source counts and whose `source` is `host:fulcrum_src_<run>`", "the second run exits 1 with `SURVIVOR_ALREADY_COPIED: the target already holds a survivor copy taken at <watermark>`"], "must_not_observe": ["0 passages in the target", "a target passage with a null `embedding`", "a `queue_jobs` table in the target", "a `documents` table in the target", "2 `hive_survivor_copy` rows", "a password or the router key in the script's output"]}}, {"start_ref": "host_device_source", "action": {"actor": "cli_user", "steps": ["`env -u HOLO_HIVE_HOST bash scripts/hive-survivor-copy.sh copy --source-db fulcrum_src_<run> --target-db fulcrum_dst_<run>`"]}, "end_state": {"must_observe": ["exit 2 and the stderr line `hive-survivor-copy: host_not_set: set HOLO_HIVE_HOST`", "the target's `hive_survivor_copy` row count is unchanged by the command"], "must_not_observe": ["exit 0", "a new `hive_survivor_copy` row"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the host's `fulcrum` after this task's one production load: `source --db hive_source`, then `copy --source-db hive_source --target-db fulcrum` (`host_loaded_database`) WHEN the test reads `fulcrum` through `hc exec --on \"$HOLO_HIVE_HOST\" -- docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum` with gate step 3's query and the copy row, writing nothing THEN the step 3 columns read `t|t|t|t`, the one `hive_survivor_copy` row names `host:hive_source` with a watermark earlier than its `copied_at`, and the embedded passages number at least the copy's passage count, which is above 0", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/survivor-copy.test.ts", "test_function": "HIVE-SURVIVOR-LOADED", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-LOADED\"", "positive_example": "on the loaded host the gate step 3 query prints `t|t|t|t` before its outbox count, and the one `hive_survivor_copy` row reads `source` `host:hive_source` with a `watermark` earlier than its `copied_at`", "red_input": "today `hc exec --on \"$HOLO_HIVE_HOST\" -- docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -c 'select 1'` fails because no `fulcrum-hive-pg` container exists, and after HIVE-002 alone `fulcrum` holds 0 `hive_survivor_copy` rows", "test_tier": "integration", "verification_service": "the hive host's real `fulcrum` database in its real `fulcrum-hive-pg` container, read over real Herdr", "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "the hive host's real `fulcrum` database in its real `fulcrum-hive-pg` container, read over real Herdr", "topology": "single-node", "negative_control": {"would_fail_if": ["the one production load never ran, so `hive_survivor_copy` holds 0 rows and `sources` 0", "the load is a stub that writes only the copy row, so `fulcrum` stays empty of passages", "the load copied from a source whose passages were never embedded, so 0 passages are embedded", "the host database was built with the device migrations, so a `documents` table exists", "a second copy appended to it, so 2 copy rows exist", "the host database was loaded from somewhere other than the host's own source, so the copy row's `source` does not name `hive_source`"]}, "evidence": {"forms": ["db_query", "stdout"], "examples": ["the gate step 3 query's output read over Herdr", "the `hive_survivor_copy` row's `source`, `watermark` and `copied_at`"], "required_capture": true}, "build_proof": {"range": "anything that proves the hive host's own database holds the survivor tables, embeddings included, from exactly one recorded copy of the host's own source", "examples": ["the one `copy --source-db hive_source --target-db fulcrum` run's output kept under `.tmp/HIVE-009/`"]}, "cases": [{"start_ref": "host_loaded_database", "action": {"actor": "cli_user", "steps": ["read the host's `fulcrum` with `hc exec --on \"$HOLO_HIVE_HOST\" -- docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -Atc \"select to_regclass('public.documents') is null and to_regclass('public.etl_stage') is null and to_regclass('public.convex_id_map') is null, (select count(*) from sources) > 0, (select count(*) from hive_survivor_copy) = 1, (select count(*) from passages where embedding is not null) > 0\"`", "read `select source, watermark < copied_at, (table_counts->>'passages')::int from hive_survivor_copy` and the count of embedded passages the same way"]}, "end_state": {"must_observe": ["the step 3 columns read `t|t|t|t`", "the one copy row reads `source` `host:hive_source` and `t` for `watermark < copied_at`", "embedded passages in `fulcrum` are at least the copy row's `table_counts` passages, which is above 0"], "must_not_observe": ["a `documents`, `etl_stage` or `convex_id_map` table", "0 `hive_survivor_copy` rows", "2 `hive_survivor_copy` rows", "a copy row whose `source` names the holocron device or a URL"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The target holds 3 `sources` after the copy of a source holding 3.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "`select count(*) from sources` prints `3` on both databases"}, {"id": "TC-2", "type": "test_criterion", "description": "Every passage copied into the target has a non-null embedding and the passage counts are equal.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "`select count(*) filter (where embedding is null) from passages` prints `0` on the target, and the passage count equals the source's"}, {"id": "TC-3", "type": "test_criterion", "description": "The target's `hive_survivor_copy` holds 1 row whose `table_counts` equal the source counts and whose `source` is `host:fulcrum_src_<run>`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "`table_counts->>'sources'` is `3`, `table_counts->>'research_sessions'` is `2`, and `source` is `host:fulcrum_src_<run>`"}, {"id": "TC-4", "type": "test_criterion", "description": "The target holds no `queue_jobs` table and no `documents` table after copying a source that holds 5 queue jobs.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "`to_regclass('public.queue_jobs')` and `to_regclass('public.documents')` print empty values on the target"}, {"id": "TC-5", "type": "test_criterion", "description": "A second copy into the same target exits 1 with `SURVIVOR_ALREADY_COPIED` and leaves 1 copy row.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "stderr `SURVIVOR_ALREADY_COPIED: the target already holds a survivor copy taken at …`, exit `1`, and still 1 copy row"}, {"id": "TC-6", "type": "test_criterion", "description": "With `HOLO_HIVE_HOST` unset, the script exits 2 with `host_not_set` and writes no copy row.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "stderr `hive-survivor-copy: host_not_set: set HOLO_HIVE_HOST`, exit `2`, and the target's copy row count unchanged"}, {"id": "TC-7", "type": "test_criterion", "description": "The host's `fulcrum` reads `t|t|t|t` on gate step 3's columns and holds one copy row naming `host:hive_source`.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-LOADED\"", "positive_example": "the step 3 query prints `t|t|t|t|0` before any run and the copy row's `source` reads `host:hive_source`"}]}
-->

## Handoff

```json
{
  "task": "HIVE-009",
  "commit_sha": "045cb48de9b80519f71ecf67343b84aab5176e1d",
  "done": "Built the hive's own survivor source and the one copy into its database: `packages/platform/src/hive/survivor-source.ts` runs on the host from the shipped tree with `bun`, writes the first `<n>` committed corpus documents through `writeDocumentCorpus` with deterministic ids `hive-source-<n>` and a fixed epoch, then fills every NULL passage with `embedRun` and an `embedFn` that POSTs to the host router's `/v1/embeddings` for the `embed` role with the manifest's `passage: ` prefix, the port and key coming only from HIVE-010's `readHiveRouter()`, and prints one JSON line of counts; `scripts/hive-survivor-copy.sh` has `source` (create the database when absent, apply the DEVICE migration set with no `HOLO_MIGRATIONS_DIR`, run the loader) and `copy` (refuse a second copy before writing, apply the SURVIVOR set, read the table list from HIVE-001's `HIVE_SURVIVOR_TABLES` minus the five `hive_*` tables and `inference_telemetry`, then one `pg_dump --data-only --no-owner --no-privileges --disable-triggers` snapshot piped into one `psql --single-transaction` with the single `hive_survivor_copy` row inserted in the same transaction); with `HOLO_HIVE_HOST` unset it prints `hive-survivor-copy: host_not_set: set HOLO_HIVE_HOST` and exits 2 touching nothing, and no URL or password reaches output because `db:migrate --json` is read from a temp file and only its counts are echoed. `packages/platform/tests/integration/hive/survivor-copy.test.ts` proves it on the real host over real Herdr: `HIVE-SURVIVOR-COPY` builds a private device-shaped source and an empty private target in the real `fulcrum-hive-pg`, adds 2 `research_sessions` through the real session writer and 5 `queue_jobs` through the real `enqueue`, counts both sides, compares the copy row's whole 41-table `table_counts` with the source, and checks the second-copy refusal and the unset-host exit; `HIVE-SURVIVOR-LOADED` reads the host's own `fulcrum` with gate step 3's query and the copy row, writing nothing. Both cases fail closed without `PLATFORM_IT=1` or `HOLO_HIVE_HOST`, never skip, and remove their two databases and home on success, failure, SIGINT and SIGTERM. The one production load ran on the host: `source --db hive_source` wrote 181 documents and embedded 183 passages in 52 s, `copy --source-db hive_source --target-db fulcrum` moved 41 tables and recorded `host:hive_source`, gate step 3 now reads `t|t|t|t|0`, and the load home was removed. Lint, root typecheck, the platform package typecheck and the boundaries gate all exit 0 (implementer-cycle-1/green/gates.log).",
  "deviations": [
    "The test does not call the harness's `openPrivateHive()`: that opens a database with the HIVE migration set and seeds its own three-document fixture, while this task's source must be built by the DEVICE migration set through `source`. The case composes the harness's exported transport instead (`hostExec`, `hostFileRead`, `hostFileWrite`, `hostListing`) and does its own database and home removal, read back through `hostListing`.",
    "RED is the AC's own command run with the test present and `scripts/hive-survivor-copy.sh` absent (`bash: …/hive-survivor-copy.sh: No such file or directory`, exit 127) rather than a bare `bash scripts/hive-survivor-copy.sh`; that run also shows the release, `hive.env` copy and `createdb` steps succeeding, so the failure is the missing behaviour and not infrastructure.",
    "The dump pipe omits `docker exec -i` from the task's sketch (see assumptions); the whole pipe still runs inside `fulcrum-hive-pg` as `fulcrum`, in one snapshot and one transaction.",
    "`copy` prints `no survivor copy in <target> yet` and `target <target>: migrations applied <n>, tables <n>` before its contract line `copied <n> tables, <p> passages, watermark <ts>`; those two extra lines are the refusal check and the survivor-set apply reporting, and the contract line is the last thing the verb prints so a caller can read it with `tail -1`.",
    "Two follow-up commits after the feature: `b13e41464` rewords the loader docstring and the script header so neither names the machine the copy does not read (the never tier forbids naming it in the script or the loader), and `1c3f5d1e3` removes two directory variables the script computed and never used. `045cb48de` strengthens the case to compare every recorded count with the source, table for table, instead of four of them."
  ],
  "concerns": [
    "`hive_survivor_copy` has no unique constraint, so the second-copy refusal (a read before the load) is not atomic with the load: two `copy` runs started at the same instant could both pass the check and leave two rows. One row per copy is the contract and HIVE-001 owns the schema, but a `UNIQUE` on `source` or moving the check inside the load transaction would close it.",
    "The watermark is the source's `now()` read immediately before `pg_dump`; a row committed between that read and the snapshot is inside the copy but newer than the watermark, so a later top-up would copy that row twice. The task accepts this direction (the watermark is never later than the snapshot), but any top-up must be idempotent per row.",
    "A full 181-document build took 52 s here and resumes correctly (a rerun printed `migrations applied 0` and the same counts with `0 without embedding`), but a corpus large enough to reach Herdr's 600 s cap fails on whichever call is cut off and needs a rerun; nothing in the output says how many documents were finished, only the counts at the end.",
    "A refused embed call fails the whole `embedRun` at the first passage and names only `HIVE_SOURCE_ROUTER_UNAVAILABLE`, not which passage or document was being embedded, so an operator diagnosing the router sees a state but not the row.",
    "The cleanup assertion reads `hostListing(runId)`, which matches any home, database, unit or process whose name contains the run id; a sibling session that happened to pick the same twelve hex characters would make that line noisy even though nothing leaked (the last two runs' censuses print nothing for their ids).",
    "The test's own `2 research_sessions` land in the private source only; nothing here writes to the host's `fulcrum`, so AC-2's copy row records `research_sessions` 0 and the loaded database carries the corpus' 181 sources and 183 passages with no research trail."
  ],
  "findings": [
    "`packages/platform/node_modules` does not exist in a fresh kb worktree, so `packages/platform`'s `pnpm typecheck` resolves `ai` and `@ai-sdk` from the root store and reports six false errors in `src/inference/telemetry.ts` and `src/inference/budget-ledger.ts`; with the package's own `node_modules` linked from the primary checkout — as the primary has it — the same command is clean. Nothing in the repo says a worktree must link it, and the pre-commit hook would have failed on those phantom errors.",
    "`packages/platform/lefthook.yml` globs `packages/platform/src/**/*.ts`, so the two new integration test files are typechecked by no gate at all; `packages/platform` has a `typecheck:all` script that is documented as red, which leaves the test tier with no compile gate.",
    "`bin/holo db:migrate --json` prints `MigrateResult.databaseUrl` verbatim, so any script that echoes that JSON publishes the connection string — with a password wherever the hive home carries one. HIVE-004's harness passes the same JSON straight into its error text.",
    "Applying the DEVICE migration set inside `fulcrum-hive-pg` creates the cluster roles `holocron_app` and `holocron_owner` (device migrations 0004 and 0041) and they survive the database being dropped, so every private test run mutates cluster-wide state in the hive's container. The task predicted the roles; that they are cluster-scoped, not per-database, is the part worth knowing.",
    "`pg_dump --data-only --table=…` emitted no `setval` statements for the 41 tables because the survivor schema owns no sequence (`0000_survivor.sql` has no `serial`/`CREATE SEQUENCE`), so the one-transaction load needs no sequence handling; a survivor table that later gains a sequence would need the target's sequence aligned.",
    "A passing vitest case's `console.log` output is dropped by the default reporter, so the interior progress lines (`[release]`, `[cleanup]`, `[both sides]`) exist only in a failing run's log; the `HIVE-SURVIVOR-*` observation lines use `process.stdout.write` and therefore survive, which is why they carry the counts, the copy row and the refusals."
  ],
  "scope_impact": [],
  "feedback": [
    "The AC table's verify commands do not name `HOLO_HIVE_HOST`; run verbatim by anyone who has not exported it, both cases throw the beforeAll refusal naming the variable, which reads like a defect in the test rather than missing setup. HIVE-010 raised the same point.",
    "EVIDENCE GATES asks for `.tmp/HIVE-009/cycle-N/` while the sprint protocol sends evidence to the run's evidence root and `.tmp/` is never committed; naming both locations, or only the evidence root, avoids splitting the proof.",
    "The RED instruction keeps the failing run of the whole case, which spends about two minutes shipping the worktree to the host before reaching the absent script; saying the RED may be the absent file alone (or asserting on it first) would cost seconds and prove the same absence.",
    "The never tier says output 'names databases only' while implementation steps 4 and 5 say to run `bin/holo db:migrate --json`, whose payload carries `databaseUrl`; the two need reconciling the way HIVE-010 had to reconcile 'never return the port' with 'return the port'.",
    "The CRITICAL CONSTRAINTS' `pg_dump … | psql` sketch carries `docker exec -i`, but under Herdr `-i` forwards the caller's stdin, which neither side of the pipe reads; saying so would stop the next implementer from copying a flag that can hang the call.",
    "STEP 7 fixes the production home as `~/fulcrum-it/hive-009-load`; a run-scoped name (or a note that the home is removed) would let two sessions of this task coexist without one deleting the other's release."
  ]
}
```
