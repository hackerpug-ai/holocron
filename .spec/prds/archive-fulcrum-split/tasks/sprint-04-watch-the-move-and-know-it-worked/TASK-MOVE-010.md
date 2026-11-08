# MOVE-010 — The `holo migrate` command group, the read-only reader of the old system, and the private Postgres cluster every snapshot and lane starts

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Sequence: 4 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** `./bin/holo migrate inventory`, and every other `holo migrate` subcommand, prints `unknown command: migrate` followed by the general help and exits 2 (observed 2026-11-04 at `fcf04b190`). Nothing in `packages/platform` reads the old system read-only, starts a private Postgres cluster, or defines what a snapshot directory holds.

**Why it matters.** Every MOVE flow and proof runs `bin/holo migrate …` and reads the old system through one path: the inventory reads the holocron host over SSH, the counts and the known-answer searches read a snapshot's restored cluster, and every lane test reads the fixture world. A reader that could write would put the production database at risk on the gate's first step.

**Current.** `holo.ts` hands only `clients …` to a self-parsing group (holo.ts:1610-1617) and sends every other unknown word to `unknown command:` (holo.ts:9290-9293). The old system's database is in container `holocron-production-postgres-1` on the host reached as `ssh holocron`: 1,886 documents, 11,895 passages and about 114 GB of queue bookkeeping (read-only probes, 2026-11-05). `seed:e2e --search-corpus` builds the pinned 200-document world only in a `holocron_test*` database.

**Desired.** `holo migrate` is a group with a subcommand table; `openSource` reads `ssh://holocron`, a `postgres://` URL or a snapshot directory, each statement inside a read-only transaction; `startCluster` runs a private Postgres 18 on loopback; `buildFixtureWorld` gives each lane test the old system's own data model filled by its own tools.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Hand `migrate …` to the group in `holo.ts` `main()` before `parseArgs` runs, the way `clients` is handed off at holo.ts:1610-1617; the group parses its own flags.
- MUST: Run every `openSource` statement inside `BEGIN TRANSACTION READ ONLY`, in all three forms, so a write is refused by Postgres (`cannot execute INSERT in a read-only transaction`), never by matching SQL text.
- MUST: Take each table's bytes from `pg_total_relation_size` and its row count from `pg_class.reltuples`, marked as an estimate, in `tableSizes()`; run an exact `count(*)` only on content tables, because a `count(*)` over the 114 GB of queue bookkeeping reads all of it on the production host.
- MUST: Answer an unreachable host with `holo migrate: cannot reach the old system: ssh <alias> failed (<first line of ssh's error>). Nothing was read.` and exit code 4.
- NEVER: Bring the old system's database credential to this machine or print it: `$POSTGRES_USER` expands inside the container, never in the host's shell or on the laptop.
- NEVER: Write to the old system: no INSERT, UPDATE, DELETE or DDL that can succeed, and no `docker` command that changes a container.
- NEVER: Skip a test when the fleet's `embed` role or the holocron host is down; fail with the seed's or SSH's own refusal.
- STRICTLY: The private cluster binds `127.0.0.1` on a free port with its socket directory inside the run directory, and `startCluster` refuses a data directory whose `PG_VERSION` is not `18`.
- STRICTLY: Exit codes for the group (lead ruling F2): 0 done or read, 1 checked and not done, 2 refused or malformed request, 3 the old system is being written, 4 could not check; the group maps an error's code to the process exit code and never parses prose.
- STRICTLY: Write only the seven paths in WRITE-ALLOWED.

## SPECIFICATION

**Objective:** Give the operator CLI a `holo migrate` command group and one read-only way to read the old system (over SSH, by URL, or from a snapshot), plus the private Postgres cluster and the fixture world every MOVE task builds on.

**Success state:** `MOVE-FOUNDATION-SOURCE` passes: `bin/holo migrate frobnicate` exits 2 naming `frobnicate`; the fixture world answers 200 documents through `openSource`, refuses an INSERT with `cannot execute INSERT in a read-only transaction` and still holds 200; `openSource('ssh://holocron')` answers 1,825 or more documents and refuses an UPDATE with `cannot execute UPDATE in a read-only transaction`; an unreachable host fails with `cannot reach the old system`.

## WHY REQUIRED

Every MOVE flow and proof runs `bin/holo migrate ...`, which today prints `unknown command: migrate` and exits 2, and every one reads the old system through one read-only path: FLOW-MIGR01-inventory-before-move reads the old system on the holocron host over SSH and the fixture world in a private cluster; FLOW-MIGR01-counts-side-by-side and FLOW-MIGR01-parity-searches read a snapshot's restored cluster. No such group, reader, cluster helper, snapshot layout or fixture world exists today.

## IMPLEMENTATION STEPS

1. Add `packages/platform/src/cli/commands/migrate.ts`: the `holo migrate` group parses its own flags and holds a subcommand table that each feature task adds its entry to. `bin/holo migrate` alone prints each registered subcommand with one plain sentence and exits 2; an unregistered subcommand prints `holo migrate: unknown subcommand '<name>'. Known: <list>.` and exits 2. In `packages/platform/src/cli/holo.ts` `main()`, hand `migrate ...` to the group before the global parser runs, exactly as `clients` is handed off at holo.ts:1610-1617.
2. Add `packages/platform/src/migrate/source.ts` with `openSource(spec)` for three forms: `ssh://<alias>` (the old system: every statement runs as `ssh <alias> 'export PATH=/usr/local/bin:$PATH; docker exec holocron-production-postgres-1 psql -U "$POSTGRES_USER" -d holocron ...'` inside `BEGIN TRANSACTION READ ONLY`, so the database credential never leaves the host), `postgres://...` (postgres.js, every query inside `BEGIN TRANSACTION READ ONLY`), and a snapshot directory (starts `<dir>/pg` through local-cluster.ts). It exposes `query(sql)`, `tableSizes()` (every table's row count and `pg_total_relation_size`) and `close()`. A write through any form is refused by Postgres itself (`cannot execute INSERT in a read-only transaction`), never by matching SQL text. The default source is `ssh://holocron`. An unreachable host answers `holo migrate: cannot reach the old system: ssh holocron failed (<first line of ssh's error>). Nothing was read.` and exit 4.
3. Add `packages/platform/src/migrate/local-cluster.ts`: `startCluster(dir)` runs `initdb` when `dir` is empty, then `pg_ctl start` on a free loopback port and returns `{url, stop}`; `stop` runs on every terminal path (success, throw, SIGINT, SIGTERM). It refuses a directory whose `PG_VERSION` is not 18 and needs Homebrew Postgres 18 with pgvector.
4. Add `packages/platform/src/migrate/snapshot-layout.ts`: the snapshot directory contract. `manifest.json` (zod schema: `dataset` fixture|snapshot, `source`, `taken_at`, `watermark`, per-table rows and bytes of the copied tables, a `stays` list of every table not copied with its bytes and a one-line reason, share tokens live and withdrawn, the largest byte length of `documents.content` and of `passages.text`, file objects count and bytes), `pg/` (the restored cluster), `blobs/<aa>/<bb>/<sha256>`, `bundle/`, `rehearsal/<env>.json`.
5. Add the lane fixture builder `packages/platform/tests/integration/migrate/harness/fixture-world.ts`: `buildFixtureWorld(runDir)` starts a cluster with local-cluster.ts, creates `holocron_test_migrate_<run>`, runs `bin/holo db:migrate` and `bin/holo seed:e2e --reset --search-corpus` with `HOLO_BLOB_ROOT=<runDir>/blobs`, and returns `{databaseUrl, blobDir, stop}`. When the fleet's `embed` role does not answer it fails with the seed's own refusal; it never skips.
6. Write `packages/platform/tests/integration/migrate/foundation.test.ts` with the proof below.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **fixture_world** (cli): The old system's own data model, filled by the old system's own tools: a throwaway Postgres 18 cluster (initdb into the run directory, pg_ctl on a free loopback port, Homebrew pgvector) whose database `holocron_test_migrate_<run>` is built by `bin/holo db:migrate` and filled by `bin/holo seed:e2e --reset --search-corpus` with `HOLO_BLOB_ROOT=<run>/blobs` and `FLEET_URL` serving the Qwen3 1024-dimension `embed` role (the seed's own preflight refuses otherwise).
  - exactly 200 documents (the seed's own live check pins the 200-document world)
  - document 20 shares none of the words of the query `cost per token across providers`; document 18 holds the sentence `Batch size above 32 stops improving throughput on the smaller node`
  - sources and passages for those documents, each passage carrying an old-system embedding from the fleet
  - three committed PNG file objects (`e2e-chart-2400x1600.png`, `e2e-figure-a-1200x800.png`, `e2e-figure-b-1200x800.png`) with their bytes under `<run>/blobs/<aa>/<bb>/<sha256>` and their document links
  - conversations, chat messages and citations from the seed's standing fixtures
  - live share tokens on the public documents
  - rows in retired-workload tables (`subscription_content`, `whats_new_reports`, `feed_items`) and empty queue bookkeeping tables (`queue_jobs`, `job_runs`)
- **old_system_host** (recorded_external): The real old system as it is, read only: the production Postgres in container `holocron-production-postgres-1` on the host reached as `ssh holocron`, and the Docker volume `holocron-blobs` on that host. Nothing is seeded; measured 2026-11-05: 1,886 documents, 11,895 passages, 1,155 file objects totalling 503,549,928 bytes, 72 share tokens (all live), 0 document links, queue bookkeeping about 114 GB, container `holocron-production-scheduler-1` writing about 32,000 job rows an hour.
  - documents 1,886 or more
  - file objects 1,155 with byte total 503,549,928
  - Docker volume `holocron-blobs` 503.5 MB, mounted by no container; the live server's `HOLO_BLOB_ROOT` mount is empty

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The `holo migrate` group answers, and every read of the old system is refused a write by Postgres itself [PRIMARY]

**GIVEN** the fixture world on a private Postgres 18 cluster, filled by the old system's own `db:migrate` and `seed:e2e --reset --search-corpus` (`fixture_world`), and the old system on the holocron host as it is (`old_system_host`)  
**WHEN** the test runs `bin/holo migrate` and `bin/holo migrate frobnicate`; opens the fixture world through `openSource`, asserts the reader's role is read-only (`SHOW default_transaction_read_only` answers `on`; a role that is not read-only fails closed before any write), counts documents, sends `INSERT INTO documents (id) VALUES (gen_random_uuid())` through it and counts again; then opens `ssh://holocron` through `openSource`, counts documents and sends `UPDATE documents SET title = title WHERE false`  
**THEN** `bin/holo migrate frobnicate` exits 2 with stderr containing `unknown subcommand 'frobnicate'` and no `unknown command: migrate`; the fixture world answers `200` documents before and after, and the INSERT fails with `cannot execute INSERT in a read-only transaction`; the old system answers 1,825 or more documents and the UPDATE fails with `cannot execute UPDATE in a read-only transaction`

**NOTE** The deliberate INSERT and UPDATE are action-under-test probes: record that exemption in the surface policy so the coldboot/surface policy does not read them as violations.

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/foundation.test.ts` |
| Test function | `MOVE-FOUNDATION-SOURCE` |
| Tier | `integration` |
| Verification service | a real throwaway Postgres 18 cluster filled by the old system's real seed CLI, and the real old-system Postgres on the holocron host over real SSH (read only) |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t "MOVE-FOUNDATION-SOURCE"` |
| Positive example | on the fixture world `openSource(<fixture url>).query('select count(*) from documents')` answers `200`, and `INSERT INTO documents (id) VALUES (gen_random_uuid())` through it fails with `cannot execute INSERT in a read-only transaction`; `openSource('ssh://holocron')` answers `1886` or more |
| RED input | today `bin/holo migrate` prints `unknown command: migrate` followed by the 353-line general help and exits 2, and `packages/platform/src/migrate/source.ts` does not exist |

SCENARIO_SUMMARY: The real CLI answers `holo migrate` through its own group, and one reader opens a seeded private cluster and the real old system over SSH, where Postgres refuses a write inside the read-only transaction and the counts stay 200 and 1,825 or more.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- `bin/holo migrate` exits 2 and lists the registered subcommands; `bin/holo migrate frobnicate` exits 2 and names `frobnicate`.
- `openSource('postgres://...holocron_test_migrate_<run>')` answers 200 for `select count(*) from documents`; an `INSERT INTO documents` through it fails with `cannot execute INSERT in a read-only transaction` and the count stays 200.
- `openSource('ssh://holocron')` answers 1825 or more documents and refuses an `UPDATE documents` with the read-only error.
- `openSource('ssh://no-such-host-<run>')` exits the command with code 4 and the sentence `cannot reach the old system`.
- `ps` shows no `postgres` process started by the test after it finishes, on a pass and on a forced failure.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | `bin/holo migrate frobnicate` exits 2 with stderr naming `frobnicate` when the subcommand is not registered. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t "MOVE-FOUNDATION-SOURCE"` | `holo migrate: unknown subcommand 'frobnicate'. Known: …` on stderr and exit code 2 |
| TC-2 | `bin/holo migrate` prints no `unknown command: migrate` line when it runs with no subcommand. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t "MOVE-FOUNDATION-SOURCE"` | the group's own usage on stderr and exit code 2 |
| TC-3 | `openSource(<fixture url>)` answers `200` for `select count(*) from documents` when the fixture world is seeded. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t "MOVE-FOUNDATION-SOURCE"` | `documents=200` |
| TC-4 | An `INSERT INTO documents` sent through `openSource(<fixture url>)` fails with `cannot execute INSERT in a read-only transaction`. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t "MOVE-FOUNDATION-SOURCE"` | `INSERT INTO documents (id) VALUES (gen_random_uuid())` refused with `cannot execute INSERT in a read-only transaction` |
| TC-5 | The fixture world's document count is `200` after the refused INSERT. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t "MOVE-FOUNDATION-SOURCE"` | `select count(*) from documents` answers `200` a second time |
| TC-6 | `openSource('ssh://holocron')` answers 1,825 or more documents when it reads the old system. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t "MOVE-FOUNDATION-SOURCE"` | `1886` (measured 2026-11-05) |
| TC-7 | An `UPDATE documents SET title = title WHERE false` sent through `openSource('ssh://holocron')` fails with `cannot execute UPDATE in a read-only transaction`. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t "MOVE-FOUNDATION-SOURCE"` | the UPDATE refused with `cannot execute UPDATE in a read-only transaction`, never `UPDATE 0` |
| TC-8 | `openSource('ssh://no-such-host-<run>')` fails with `cannot reach the old system` when the SSH host does not resolve. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t "MOVE-FOUNDATION-SOURCE"` | `holo migrate: cannot reach the old system: ssh no-such-host-<run> failed (ssh: Could not resolve hostname …). Nothing was read.` with exit code 4 |

## READING LIST (canonical pattern first)

- `packages/platform/src/cli/holo.ts` :1607-1622 - how `clients` is handed off before the global parser; `migrate` follows the same shape
- `packages/platform/src/cli/holo.ts` :9290-9293 - today's `unknown command:` path that `migrate` hits
- `packages/platform/src/cli/commands/clients.ts` :1-75 - a self-parsing command group, packages/archive read as data, never imported
- `packages/platform/src/db/migrate.ts` :155-200 - applyMigrations, the device schema the fixture world is built from
- `packages/platform/src/db/seed-e2e.ts` :1086-1110 - the search-corpus seed refuses non-`holocron_test*` databases and a down fleet
- `packages/platform/src/db/fixtures/search-corpus.ts` :1-60 - the pinned 200-document world: document 20 shares no query words, document 18 holds the sentence
- `packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts` :1-60 - a private `holocron_test_*` lane database seeded by the real seed CLI
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md` :1-40 - migration rehearsal surface: real runner, pinned fixture and restored snapshot

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/cli/holo.ts (MODIFY)
- packages/platform/src/cli/commands/migrate.ts (NEW)
- packages/platform/src/migrate/source.ts (NEW)
- packages/platform/src/migrate/local-cluster.ts (NEW)
- packages/platform/src/migrate/snapshot-layout.ts (NEW)
- packages/platform/tests/integration/migrate/harness/fixture-world.ts (NEW)
- packages/platform/tests/integration/migrate/foundation.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/** - read as data, never changed or imported
- packages/web/**
- packages/platform/src/db/** - the old system's schema, migrations and seed are used as they are
- packages/platform/src/cli/commands/clients.ts - read as the pattern; MOVE-007 is its only writer this sprint
- packages/platform/src/migrate/bundle.ts, stages.ts, stage-list.ts, destination.ts - MOVE-011's

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01
- **prd**: UC-MIGR-01 AC-1
- **prd**: T-MIGR-001
- **prd**: CAP-MIGR-01 (precondition gate: the old system is read, never written)
- **prd**: 11-technical-requirements/11-e2e-testing.md (migration rehearsal surface: real runner, pinned fixture, restored snapshot)
- **provide**: the `holo migrate` group in `packages/platform/src/cli/commands/migrate.ts`: a subcommand table each feature task adds one entry to, handed `migrate …` by `holo.ts` before the global parser
- **provide**: `openSource(spec)` for `ssh://<alias>`, `postgres://…` and a snapshot directory, returning `{query(sql), tableSizes(), close()}`, every statement inside a read-only transaction; default source `ssh://holocron`
- **provide**: `startCluster(dir)` returning `{url, stop}`: a private Postgres 18 cluster on a free loopback port, stopped on every terminal path
- **provide**: the snapshot directory contract in `snapshot-layout.ts`: the `manifest.json` zod schema, `pg/`, `blobs/<aa>/<bb>/<sha256>`, `bundle/`, `rehearsal/<env>.json`
- **provide**: `buildFixtureWorld(runDir)` returning `{databaseUrl, blobDir, stop}` for every MOVE lane test
- **consume**: `bin/holo db:migrate` and `bin/holo seed:e2e --reset --search-corpus`, the old system's own tools, for the fixture world
- **consume**: the fleet's `embed` role (Qwen3, 1024 dimensions), which the search-corpus seed probes and embeds passages with
- **consume**: Homebrew `postgresql@18` under `/opt/homebrew/opt/postgresql@18/bin` with the pgvector extension
- **consume**: the host reached as `ssh holocron` and its container `holocron-production-postgres-1`
- **boundary_contract**: every read of the old system runs inside a read-only transaction, so Postgres itself refuses a write
- **boundary_contract**: the database credential never leaves the holocron host: the `ssh://` form runs `psql` inside the container
- **boundary_contract**: the private cluster listens on loopback only and is stopped on success, throw, SIGINT and SIGTERM
- **boundary_contract**: `packages/platform` reads `packages/archive` files as data and never imports archive code

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (migration rehearsal surface)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-MIGR-01)
- packages/platform/src/cli/commands/clients.ts (a self-parsing command group that reads packages/archive as data)
- packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts (a private `holocron_test_*` lane database seeded by the real seed CLI)

**Interaction notes**

- ORDER: `local-cluster.ts`, then `source.ts` (the `postgres://` form, then the snapshot directory, then `ssh://`), then `snapshot-layout.ts`, then the group and its hand-off in `holo.ts`, then `fixture-world.ts` and `foundation.test.ts`.
- RED input, for the record (TDD_MODE skipped): today `bin/holo migrate` prints `unknown command: migrate` followed by the 353-line general help and exits 2, and `packages/platform/src/migrate/source.ts` does not exist.
- SSH QUOTING: in `ssh holocron '… docker exec … psql -U "$POSTGRES_USER" …'` the host's shell expands `$POSTGRES_USER` before `docker exec` runs, and the host has no such variable. Run `docker exec -i holocron-production-postgres-1 sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d holocron'` so the container expands it, and send the statement (with its `BEGIN TRANSACTION READ ONLY` and `COMMIT`) on stdin, so no SQL text passes through two shells' quoting.
- ROWS BACK: wrap each statement as `SELECT coalesce(json_agg(q), '[]') FROM (<statement>) q` and read one JSON text with `psql -At`, so the `ssh://` and `postgres://` forms return the same typed rows.
- The host's non-interactive SSH shell has no `/usr/local/bin` on PATH, which is where `docker` lives; every host command starts `export PATH=/usr/local/bin:$PATH;`.
- Some CLI paths refuse any database not named `holocron_nonprod` (packages/platform/src/db/connection.ts:123-141); the existing private-lane test runs with `HOLO_DANGEROUS_ALLOW_PROD_DB=1` (sprint-13 list-documents-cursor.test.ts:15-19). Pass that variable only to the fixture world's own `db:migrate` and `seed:e2e` child processes, pointed at the private loopback cluster; never to the runner under test or any other process.
- `seed:e2e --search-corpus` refuses any database not named `holocron_test*` and probes the fleet's `embed` role before writing (seed-e2e.ts:1086-1110); start the fleet before the lane, and let its refusal fail the test.
- Postgres 18 only: `job_runs.id` defaults to `uuidv7()` (packages/platform/src/db/migrations/0012_job_runs.sql:5), a Postgres 18 function, so `db:migrate` fails on an older cluster. Homebrew's `postgresql@18` ships `vector.control` under `/opt/homebrew/opt/postgresql@18/share/postgresql/extension/`.
- The private cluster runs `initdb` into an empty directory, then `pg_ctl start -o "-c listen_addresses=127.0.0.1 -p <port> -c unix_socket_directories=<dir>"`; a socket in the run directory never collides with the laptop's own cluster on `/tmp`.
- The production probe is `UPDATE documents SET title = title WHERE false`: Postgres raises the read-only error before it scans a row, and even if the guard were missing it would change no row.
- `tableSizes()` feeds MOVE-001's `What stays behind on purpose` (queue bookkeeping at 79 GB or more, gate step 2) and MOVE-004's manifest `stays`; their numbers are bytes, so an estimated row count costs them nothing.

**Pattern:**

```ts
// packages/platform/src/cli/holo.ts main(), beside the clients hand-off
if (argv[0] === 'migrate') {
  const { runMigrateGroup } = await import('./commands/migrate.ts');
  process.exit(await runMigrateGroup(argv.slice(1)));
}

// packages/platform/src/migrate/source.ts, the postgres:// form
const rows = await sql.begin('read only', (tx) => tx.unsafe(statement));
```

**Pattern source:** packages/platform/src/cli/holo.ts:1610-1617 (the clients hand-off); packages/platform/src/cli/commands/clients.ts:1-75 (a group that parses its own flags)

**Anti-pattern:** Refusing writes by scanning SQL text for INSERT or UPDATE; one long-lived read-write connection; an exact `count(*)` over every table on the production host; a fixture world built by SQL inserts instead of the old system's seed CLI; a skipped test when the fleet or the host is down; expanding `$POSTGRES_USER` in the host's shell.

## AGENT INSTRUCTIONS (TDD Flow)

TDD_MODE is skipped for this INFRA task, but write `foundation.test.ts` first and keep its first failing run (`unknown command: migrate`, no `source.ts`) under `.tmp/MOVE-010/`. Then build the cluster helper, the reader, the layout, the group and the fixture world, and run `MOVE-FOUNDATION-SOURCE` until it passes. The `ssh://holocron` case reads production: reach it only through `openSource`, and stop and report if any statement there is refused for a reason other than the read-only transaction.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t "MOVE-FOUNDATION-SOURCE"` | exit 0: `frobnicate` exits 2 naming it; the fixture world answers 200 before and after the refused INSERT; `ssh://holocron` answers 1,825 or more and refuses the UPDATE with the read-only error | on the fixture world `openSource(<fixture url>).query('select count(*) from documents')` answers `200`, and `INSERT INTO documents (id) VALUES (gen_random_uuid())` through it fails with `cannot execute INSERT in a read-only transaction`; `openSource('ssh://holocron')` answers `1886` or more |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/cli/holo.ts packages/platform/src/cli/commands/migrate.ts packages/platform/src/migrate/source.ts packages/platform/src/migrate/local-cluster.ts packages/platform/src/migrate/snapshot-layout.ts packages/platform/tests/integration/migrate/harness/fixture-world.ts packages/platform/tests/integration/migrate/foundation.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports no code from `packages/archive` exits 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the paths listed under WRITE-ALLOWED changed |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The migration runner is a TypeScript CLI on Bun that reads the old system's Postgres and shapes what later stages copy; the mastra implementer owns the runner's modules this sprint, and every MOVE task builds on this group, reader and fixture world.

## EVIDENCE GATES

- the first failing run and the passing run of `MOVE-FOUNDATION-SOURCE` under `.tmp/MOVE-010/`
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- a write through each of the three source forms is refused by Postgres with the read-only error, never by a text match
- the `ssh://` form never brings the database credential to the laptop: `$POSTGRES_USER` expands inside the container
- `tableSizes()` runs no exact `count(*)` on a queue bookkeeping table
- `stop()` runs on success, throw, SIGINT and SIGTERM; no `postgres` process from the run survives the test
- the fixture world is built only by `bin/holo db:migrate` and `bin/holo seed:e2e`, and `HOLO_DANGEROUS_ALLOW_PROD_DB` reaches only those two child processes
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** LOAD-001, MOVE-001, MOVE-002, MOVE-003, MOVE-004, MOVE-005, MOVE-006, MOVE-007

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/INFRA-TASK-TEMPLATE.md

## NOTES

- Open owner questions this task waits on: none. The `ssh://holocron` case reads the production database read-only, as gate steps 1, 2, 3 and 32 do.
- Gate steps that exercise this task: 1, 2, 3, 6, 7, 21 and 32. Step 32 (first contact) shows the cannot-reach line: one line starting `holo migrate: cannot reach the old system` naming the SSH error and `Nothing was read.`, then `exit=4`.
- Unknown subcommand: the asserted string stays this record's `holo migrate: unknown subcommand '<name>'. Known: <list>.` (exit 2). frontend-designer's wording B (a usage block ending with `reads only:` and `writes:` lines) was left to this record's owner at fusion; the usage may add those two lines without breaking any step.
- `packages/platform/src/cli/commands/migrate.ts` has 12 writers this sprint (lead ruling F3): this task creates the table empty; inventory MOVE-001, blobs MOVE-002, writers MOVE-003, snapshot MOVE-004, export and rehearse MOVE-005, parity MOVE-006, searches MOVE-007, delta-time MOVE-008, reset LOAD-001, vectors LOAD-005 and reembed LOAD-006 each add one entry and keep the others. `holo.ts` is this task's alone.
- JSON keys in every `holo migrate --json` document are snake_case (lead ruling F2).
- The fixture world's three PNGs sit under `<run>/blobs/<aa>/<bb>/<sha256>`, the layout `BlobStore` uses (packages/platform/src/blob/store.ts:43-45); MOVE-002 checks them there.
- The fixture world's INSERT is an action under test against a read-only transaction, not a seed: the migration-runner cold-boot policy bans content written by SQL, and this proof writes nothing because Postgres refuses it. `foundation.test.ts` carries no surface policy (integration tier, task-local).

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "MOVE-010", "tdd_mode": "skipped", "verification_policy": {"requires_tests": false, "requires_red_evidence": false, "requires_seeded_evidence": true}, "fixtures": {"fixture_world": {"description": "The old system's own data model, filled by the old system's own tools: a throwaway Postgres 18 cluster (initdb into the run directory, pg_ctl on a free loopback port, Homebrew pgvector) whose database `holocron_test_migrate_<run>` is built by `bin/holo db:migrate` and filled by `bin/holo seed:e2e --reset --search-corpus` with `HOLO_BLOB_ROOT=<run>/blobs` and `FLEET_URL` serving the Qwen3 1024-dimension `embed` role (the seed's own preflight refuses otherwise).", "seed_method": "cli", "records": ["exactly 200 documents (the seed's own live check pins the 200-document world)", "document 20 shares none of the words of the query `cost per token across providers`; document 18 holds the sentence `Batch size above 32 stops improving throughput on the smaller node`", "sources and passages for those documents, each passage carrying an old-system embedding from the fleet", "three committed PNG file objects (`e2e-chart-2400x1600.png`, `e2e-figure-a-1200x800.png`, `e2e-figure-b-1200x800.png`) with their bytes under `<run>/blobs/<aa>/<bb>/<sha256>` and their document links", "conversations, chat messages and citations from the seed's standing fixtures", "live share tokens on the public documents", "rows in retired-workload tables (`subscription_content`, `whats_new_reports`, `feed_items`) and empty queue bookkeeping tables (`queue_jobs`, `job_runs`)"]}, "old_system_host": {"description": "The real old system as it is, read only: the production Postgres in container `holocron-production-postgres-1` on the host reached as `ssh holocron`, and the Docker volume `holocron-blobs` on that host. Nothing is seeded; measured 2026-11-05: 1,886 documents, 11,895 passages, 1,155 file objects totalling 503,549,928 bytes, 72 share tokens (all live), 0 document links, queue bookkeeping about 114 GB, container `holocron-production-scheduler-1` writing about 32,000 job rows an hour.", "seed_method": "recorded_external", "records": ["documents 1,886 or more", "file objects 1,155 with byte total 503,549,928", "Docker volume `holocron-blobs` 503.5 MB, mounted by no container; the live server's `HOLO_BLOB_ROOT` mount is empty"]}}, "guardrails": {"write_allowed": ["packages/platform/src/cli/holo.ts (MODIFY)", "packages/platform/src/cli/commands/migrate.ts (NEW)", "packages/platform/src/migrate/source.ts (NEW)", "packages/platform/src/migrate/local-cluster.ts (NEW)", "packages/platform/src/migrate/snapshot-layout.ts (NEW)", "packages/platform/tests/integration/migrate/harness/fixture-world.ts (NEW)", "packages/platform/tests/integration/migrate/foundation.test.ts (NEW)"], "write_prohibited": ["packages/archive/** - read as data, never changed or imported", "packages/web/**", "packages/platform/src/db/** - the old system's schema, migrations and seed are used as they are", "packages/platform/src/cli/commands/clients.ts - read as the pattern; MOVE-007 is its only writer this sprint", "packages/platform/src/migrate/bundle.ts, stages.ts, stage-list.ts, destination.ts - MOVE-011's"]}, "exclusive_resources": [], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "MOVE-010", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t \"MOVE-FOUNDATION-SOURCE\"", "expected": "exit 0: `frobnicate` exits 2 naming it; the fixture world answers 200 before and after the refused INSERT; `ssh://holocron` answers 1,825 or more and refuses the UPDATE with the read-only error", "positive_example": "on the fixture world `openSource(<fixture url>).query('select count(*) from documents')` answers `200`, and `INSERT INTO documents (id) VALUES (gen_random_uuid())` through it fails with `cannot execute INSERT in a read-only transaction`; `openSource('ssh://holocron')` answers `1886` or more"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "MOVE-010", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/cli/holo.ts packages/platform/src/cli/commands/migrate.ts packages/platform/src/migrate/source.ts packages/platform/src/migrate/local-cluster.ts packages/platform/src/migrate/snapshot-layout.ts packages/platform/tests/integration/migrate/harness/fixture-world.ts packages/platform/tests/integration/migrate/foundation.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "MOVE-010", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a tree where the task's modules compile exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "MOVE-010", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a tree where `packages/platform` imports no code from `packages/archive` exits 0"}, {"gate": "scope", "phase": "task", "owner_task_id": "MOVE-010", "command": "git diff --name-only", "expected": "a subset of WRITE-ALLOWED", "positive_example": "only the paths listed under WRITE-ALLOWED changed"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the fixture world on a private Postgres 18 cluster, filled by the old system's own `db:migrate` and `seed:e2e --reset --search-corpus` (`fixture_world`), and the old system on the holocron host as it is (`old_system_host`) WHEN the test runs `bin/holo migrate` and `bin/holo migrate frobnicate`; opens the fixture world through `openSource`, asserts the reader's role is read-only (`SHOW default_transaction_read_only` answers `on`; a role that is not read-only fails closed before any write), counts documents, sends `INSERT INTO documents (id) VALUES (gen_random_uuid())` through it and counts again; then opens `ssh://holocron` through `openSource`, counts documents and sends `UPDATE documents SET title = title WHERE false` THEN `bin/holo migrate frobnicate` exits 2 with stderr containing `unknown subcommand 'frobnicate'` and no `unknown command: migrate`; the fixture world answers `200` documents before and after, and the INSERT fails with `cannot execute INSERT in a read-only transaction`; the old system answers 1,825 or more documents and the UPDATE fails with `cannot execute UPDATE in a read-only transaction`", "flow_ref": null, "test_file": "packages/platform/tests/integration/migrate/foundation.test.ts", "test_function": "MOVE-FOUNDATION-SOURCE", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t \"MOVE-FOUNDATION-SOURCE\"", "positive_example": "on the fixture world `openSource(<fixture url>).query('select count(*) from documents')` answers `200`, and `INSERT INTO documents (id) VALUES (gen_random_uuid())` through it fails with `cannot execute INSERT in a read-only transaction`; `openSource('ssh://holocron')` answers `1886` or more", "red_input": "today `bin/holo migrate` prints `unknown command: migrate` followed by the 353-line general help and exits 2, and `packages/platform/src/migrate/source.ts` does not exist", "test_tier": "integration", "verification_service": "a real throwaway Postgres 18 cluster filled by the old system's real seed CLI, and the real old-system Postgres on the holocron host over real SSH (read only)", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "a real throwaway Postgres 18 cluster filled by the old system's real seed CLI, and the real old-system Postgres on the holocron host over real SSH (read only)", "topology": "single-node", "negative_control": {"would_fail_if": ["the reader opens a read-write transaction, so the test's INSERT is not refused and the count becomes 201", "the SSH form is a stub returning a constant, so the holocron count is not 1825 or more", "the group hand-off is omitted from holo.ts, so `bin/holo migrate` still prints `unknown command: migrate`"]}, "evidence": {"forms": ["stdout", "db_query"], "examples": ["`documents=200`", "`cannot execute INSERT in a read-only transaction`"], "required_capture": true}, "build_proof": {"range": "anything that proves the operator CLI has a `migrate` group and that every read of the old system goes through a read-only transaction on a real Postgres, local or on the holocron host", "examples": ["a group module handed off from holo.ts", "a source reader wrapping each query in BEGIN TRANSACTION READ ONLY"]}, "cases": [{"start_ref": "fixture_world", "action": {"actor": "cli_user", "steps": ["run `bin/holo migrate` and `bin/holo migrate frobnicate`", "open the fixture world through `openSource`, count documents, attempt `INSERT INTO documents (id) VALUES (gen_random_uuid())`, count again"]}, "end_state": {"must_observe": ["`bin/holo migrate frobnicate` exit code 2 with stderr containing `unknown subcommand 'frobnicate'`", "document count `200` before and after", "the INSERT fails with `cannot execute INSERT in a read-only transaction`"], "must_not_observe": ["`unknown command: migrate`", "document count `201`", "document count 0"]}}, {"start_ref": "old_system_host", "action": {"actor": "cli_user", "steps": ["open `ssh://holocron` through `openSource`, count documents, attempt `UPDATE documents SET title = title WHERE false`"]}, "end_state": {"must_observe": ["document count of 1825 or more", "the UPDATE fails with `cannot execute UPDATE in a read-only transaction`"], "must_not_observe": ["document count 0", "an empty answer", "`UPDATE 0`"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`bin/holo migrate frobnicate` exits 2 with stderr naming `frobnicate` when the subcommand is not registered.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t \"MOVE-FOUNDATION-SOURCE\"", "positive_example": "`holo migrate: unknown subcommand 'frobnicate'. Known: …` on stderr and exit code 2"}, {"id": "TC-2", "type": "test_criterion", "description": "`bin/holo migrate` prints no `unknown command: migrate` line when it runs with no subcommand.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t \"MOVE-FOUNDATION-SOURCE\"", "positive_example": "the group's own usage on stderr and exit code 2"}, {"id": "TC-3", "type": "test_criterion", "description": "`openSource(<fixture url>)` answers `200` for `select count(*) from documents` when the fixture world is seeded.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t \"MOVE-FOUNDATION-SOURCE\"", "positive_example": "`documents=200`"}, {"id": "TC-4", "type": "test_criterion", "description": "An `INSERT INTO documents` sent through `openSource(<fixture url>)` fails with `cannot execute INSERT in a read-only transaction`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t \"MOVE-FOUNDATION-SOURCE\"", "positive_example": "`INSERT INTO documents (id) VALUES (gen_random_uuid())` refused with `cannot execute INSERT in a read-only transaction`"}, {"id": "TC-5", "type": "test_criterion", "description": "The fixture world's document count is `200` after the refused INSERT.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t \"MOVE-FOUNDATION-SOURCE\"", "positive_example": "`select count(*) from documents` answers `200` a second time"}, {"id": "TC-6", "type": "test_criterion", "description": "`openSource('ssh://holocron')` answers 1,825 or more documents when it reads the old system.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t \"MOVE-FOUNDATION-SOURCE\"", "positive_example": "`1886` (measured 2026-11-05)"}, {"id": "TC-7", "type": "test_criterion", "description": "An `UPDATE documents SET title = title WHERE false` sent through `openSource('ssh://holocron')` fails with `cannot execute UPDATE in a read-only transaction`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t \"MOVE-FOUNDATION-SOURCE\"", "positive_example": "the UPDATE refused with `cannot execute UPDATE in a read-only transaction`, never `UPDATE 0`"}, {"id": "TC-8", "type": "test_criterion", "description": "`openSource('ssh://no-such-host-<run>')` fails with `cannot reach the old system` when the SSH host does not resolve.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/foundation.test.ts -t \"MOVE-FOUNDATION-SOURCE\"", "positive_example": "`holo migrate: cannot reach the old system: ssh no-such-host-<run> failed (ssh: Could not resolve hostname …). Nothing was read.` with exit code 4"}]}
-->

## Handoff

```json
{
  "task": "MOVE-010",
  "commit_sha": "8fa92c282a53eb1a42be0a5e574dd6f5fbfc37a5",
  "done": "Built the foundation every MOVE task stands on: `bin/holo migrate` is now a group (`packages/platform/src/cli/commands/migrate.ts`) whose empty `MIGRATE_SUBCOMMANDS` table later tasks fill, handed off from `holo.ts` before `parseArgs` runs exactly as `clients` is, with the lead-ruling-F2 exit codes (0/1/2/3/4) mapped from an error's own `exitCode` and never from prose. `packages/platform/src/migrate/source.ts` gives `openSource(spec)` in three forms — `ssh://<alias>` (default `ssh://holocron`, where `$POSTGRES_USER` is expanded inside the container and the statement arrives on psql's stdin), `postgres://…`, and a snapshot directory — with every statement inside `BEGIN TRANSACTION READ ONLY` and every session born read-only, so Postgres itself refuses a write (SQLSTATE 25006) and returns rows through one JSON envelope so both forms agree on types; `tableSizes()` takes bytes from `pg_total_relation_size` and runs an exact `count(*)` only on the content tables. `local-cluster.ts` starts a private Postgres 18 (initdb into an empty dir, `pg_ctl` on a free loopback port with its socket in the run directory, refuses a `PG_VERSION` that is not 18, stops on success, throw, SIGINT and SIGTERM). `snapshot-layout.ts` states the snapshot contract with a snake_case zod manifest. `tests/integration/migrate/harness/fixture-world.ts` builds the fixture world only through `bin/holo db:migrate` and `bin/holo seed:e2e --reset --search-corpus`. `foundation.test.ts` proves it all end to end: 8 tests green twice, the group answering, the fixture world answering 200 and refusing the INSERT itself with the count still 200, a not-read-only reader failing closed, the real old system answering 1,887 documents and refusing the UPDATE, an unresolvable alias saying `cannot reach the old system` with exit 4, the three seeded PNGs where BlobStore puts them, a Postgres 16 directory refused, and no postmaster surviving the lane.",
  "deviations": [
    "The AC-1 test body carries assertions beyond the eight TCs — the not-read-only negative control, `tableSizes()` exactness, the three seeded PNGs at `blobs/<aa>/<bb>/<sha256>`, the Postgres 16 refusal and the surviving-postmaster check — because they cover this task's own STRICTLY constraints and the `fixture_world` contract that later tasks read. The command is unchanged, not widened.",
    "`green/AC-1.log` holds two runs: the gate command verbatim, then the same selection with `--reporter=verbose`, because vitest's default reporter hides console output for passing tests and the evidence examples (`documents=200`, the refusal sentences) are exactly those lines.",
    "RED is `implementer-cycle-1/red/AC-1.log`, captured before any file existed: `No test files found` plus `bin/holo migrate` printing `unknown command: migrate` and exiting 2 — the task's own RED input.",
    "The old-system count assertion is the contract's floor (`>= 1825`); the measured answer today is 1,887, not the 1,886 the task records from 2026-11-05."
  ],
  "concerns": [
    "The `ssh://` form spends one ssh round trip per statement, so `tableSizes()` against the old system is ~22 extra round trips plus an exact `count(*)` over `passages` (243 MB). Correct but slow; MOVE-001 will feel it.",
    "`pg_class.reltuples` is -1 before ANALYZE, and this reader reports 0 for that (`queue_jobs` on the freshly seeded fixture showed `rowCount: 0, exact: false`). A downstream task must read `exact: false` as 'not counted', never as 'empty'.",
    "A `postgres://` URL that carries `default_transaction_read_only=off` overrides the reader's startup parameter — which is exactly what makes the fail-closed guard provable, but it also means any other GUC in a caller's URL reaches the session. Only the read-only setting can weaken the reader, and it is checked before the reader is returned.",
    "The fixture world's fleet dependency is a live one: with the `embed` role down the seed refuses and every MOVE lane fails. That is the intended fail-closed behaviour, but it makes the sprint dependent on the fleet being up.",
    "`startCluster` registers a fresh set of signal hooks per call; stopping one cluster does not unhook another. Fine for one cluster per process, worth knowing if a lane ever starts two."
  ],
  "findings": [
    "The local inference fleet was DOWN on this machine when I started: nothing listened on 127.0.0.1:4545 and the laptop has no MLX weights under ~/models, so `seed:e2e --search-corpus` would have refused before writing. Both minis are up and serve `Qwen3-Embedding-0.6B-4bit-DWQ` (1024-d) on :8003, so I started an owned temporary router with `~/models/fleet/bin/fleet router shadow start --instance move010 --format yaml --port 4545`, whose rendered pool routes `qwen3-embedding` to inference1/inference2 at weight 100 each. It is STILL RUNNING so the gate can be re-run; stop it with `fleet router shadow stop --instance move010`. The operator's real router must be up (or this shadow) for any MOVE lane to pass.",
    "The old system now holds 1,887 documents and 11,895+ passages; queue bookkeeping measured 37 GB (`queue_jobs`), 28 GB (`queue_outbox`), 22 GB (`queue_effects`), 19.5 GB (`job_runs`) and 17 GB (`queue_inbox`) — about 124 GB, which is why no exact count may run there.",
    "The old system has no `share_tokens` table: live and withdrawn share tokens live on `documents.share_token` (+ `is_public`), so the manifest's `share_tokens` counts are a column predicate, not a table count.",
    "`psql` reports the SQLSTATE only with `-v VERBOSITY=verbose`; without it the `ssh://` form could only classify a refusal by its prose. The reader sets it so a write is recognised by `25006`, a machine code, not by matching words.",
    "`packages/platform/tsconfig.src.json` covers production sources only, and the repo-wide `tsgo --noEmit` already carries 523 error lines in other test files; this task's files contribute zero, so the meaningful gate for these modules is `tsgo -p tsconfig.src.json` (exit 0), which I ran in addition to the prescribed root `pnpm typecheck`.",
    "Root `pnpm typecheck` excludes `packages/platform/**`, so it does not typecheck any of this task's code — a gate that passes without touching the work. Worth knowing before trusting it for platform tasks.",
    "`postgres.js` 3.4.9 types `connection.default_transaction_read_only` as a boolean and merges URL query parameters after the `connection` object, which is what let the fail-closed branch be exercised with a real URL rather than a test-only switch."
  ],
  "scope_impact": [],
  "feedback": [
    "The task file points at `holo.ts:1610-1617` for the `clients` hand-off; on this base it is at 1625 (the file grew). The shape is unchanged, but the line numbers are stale.",
    "The `tableSizes()` MUST says 'row count from `pg_class.reltuples`, marked as an estimate'. On a freshly migrated cluster `reltuples` is -1, so an estimate of 0 is indistinguishable from an empty table unless the caller also reads the exact/estimated flag; the contract may want an explicit `analyzed` marker.",
    "All nine requirement rows share one verify command, so one failing assertion hides which TC broke. Naming each TC's assertion in the test title (as this test does) is the only way the log shows it."
  ]
}
```
