# MOVE-003 — The runner names the process writing the old system's database and refuses to take a snapshot while it writes

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Sequence: 4 · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** The old system's database is written all the time: container `holocron-production-scheduler-1` (`bun src/queue/scheduler-worker.ts`) holds 40 sessions and writes about 32,600 `job_runs` rows an hour (read-only probes, 2026-11-04). A snapshot taken while it writes is not one instant, and nothing in the repository names that process.

**Why it matters.** CAP-MIGR-01's boundary contract refuses to export against a live scheduler (risk 15, and the 11-e2e-testing landmine: the rehearsal preflight asserts the scheduler is stopped). MOVE-004's snapshot calls this check first, and gate steps 3 to 5 show the operator who writes, the refusal, and the quiet answer once he stops it.

**Current.** `bin/holo migrate writers` prints `unknown command: migrate`. The scheduler's cadence and poll are set by `HOLO_SCHEDULER_CADENCE_MS` and `HOLO_SCHEDULER_POLL_MS` (packages/platform/src/queue/scheduler-worker.ts:60-62); its janitor jobs fire every 2 minutes (jobs-registry.ts:45-180) and write `job_runs` rows (migration 0012).

**Desired.** `holo migrate writers` watches the database's changed-row statistics twice across a window, names who wrote and which jobs, exits 3 while anything changed and 0 when nothing did, and writes and stops nothing.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Judge writing by rows changed in the window (the sum of `n_tup_ins`, `n_tup_upd`, `n_tup_del` across user tables, read twice), never by sessions alone: idle sessions are not writers.
- MUST: Name the writer by what the host can prove: for `ssh://` sources the client address mapped to its container name and command through `docker inspect`; for `postgres://` sources the application name and client address.
- MUST: Write nothing and stop nothing: the operator stops the writer, never the runner.
- NEVER: Parse the refusal's prose to drive control flow; the exit code is 3 while writing and 0 when quiet.
- STRICTLY: The default watch window is 30 seconds (`--watch <seconds>` changes it), and the quiet line names the window it watched: `no one is writing the old system's database (watched <n> seconds)`.
- STRICTLY: The writing report's first line is `the old system's database is being written right now` (gate step 3), followed by who writes and which jobs.
- STRICTLY: Exit 4 when the old system cannot be reached (MOVE-010's `cannot reach the old system` line).

## SPECIFICATION

**Objective:** `holo migrate writers` watches the old system's database for a short window and either names who is writing it, or says no one is; the snapshot calls the same check and refuses while anyone writes.

**Success state:** Against the old system today it exits 3 naming container `holocron-production-scheduler-1` (`bun src/queue/scheduler-worker.ts`), its open sessions and the job names whose rows it wrote in the window; once that writer stops it exits 0 with `no one is writing the old system's database (watched 30 seconds)`.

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

### AC-1 — The runner sees rows being written and reports quiet only when nothing changed in the window [PRIMARY]

**GIVEN** the fixture world (`fixture_world`) with the old system's real scheduler `bun packages/platform/src/queue/scheduler-worker.ts` writing it from its own process group (`DATABASE_URL=<fixture url>`, `HOLO_SCHEDULER_CADENCE_MS=1000`, `HOLO_SCHEDULER_POLL_MS=200`) until `select count(*) from job_runs` is above 0  
**WHEN** the operator runs `bin/holo migrate writers --source <fixture url> --watch 10`; then the test stops the scheduler's process group, confirms `pg_stat_activity` shows 0 sessions from it, and runs the same command again  
**THEN** the first run exits 3 with `the old system's database is being written` and at least one job the scheduler fired (for example `toolcall-timeout`) or the table `job_runs`, and no `no one is writing`; the second exits 0 with `no one is writing the old system's database (watched 10 seconds)` and no `is being written`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/writers.test.ts` |
| Test function | `MOVE-WRITERS-GUARD` |
| Tier | `e2e` |
| Verification service | the real `bin/holo` CLI, a real throwaway Postgres 18 cluster filled by the old system's seed CLI, and the old system's real scheduler process `bun packages/platform/src/queue/scheduler-worker.ts` writing it |
| Surface policy | `.spec/e2e-policy/migration-runner-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t "MOVE-WRITERS-GUARD"` |
| Positive example | with the old system's real scheduler running against the fixture world, `bin/holo migrate writers --source <fixture url> --watch 10` exits 3 and names `job_runs`; after the scheduler's process group is stopped the same command exits 0 with `no one is writing` |
| RED input | today `bin/holo migrate writers --source <fixture url> --watch 10` prints `unknown command: migrate` and exits 2 whether or not the scheduler runs |

SCENARIO_SUMMARY: The real scheduler writes a private copy of the old system while the real CLI watches it twice across a window; it exits 3 naming what was written, then 0 once that process group is stopped.

### AC-2 — On the old system the runner names the scheduler container and the jobs it writes

**GIVEN** the old system as it is (`old_system_host`), with container `holocron-production-scheduler-1` (`bun src/queue/scheduler-worker.ts`) running and writing about 32,000 job rows an hour  
**WHEN** the operator runs `bin/holo migrate writers`  
**THEN** it exits 3 naming `holocron-production-scheduler-1`, `scheduler-worker.ts` and at least 1 of `voice-session-timeout`, `toolcall-timeout`, `audio-transcript-job-processor`, and never `no one is writing` or `unknown command: migrate`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/writers.test.ts` |
| Test function | `MOVE-WRITERS-OLD-SYSTEM` |
| Tier | `e2e` |
| Verification service | the real old system on the holocron host over real SSH: production Postgres statistics (read only) and `docker inspect` of its containers |
| Surface policy | `.spec/e2e-policy/migration-runner-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t "MOVE-WRITERS-OLD-SYSTEM"` |
| Positive example | `bin/holo migrate writers` exits 3 naming `holocron-production-scheduler-1` and at least one of `voice-session-timeout`, `toolcall-timeout`, `audio-transcript-job-processor` |
| RED input | today nothing in the repository names the process behind the janitor storm: `bin/holo migrate writers` prints `unknown command: migrate` |

SCENARIO_SUMMARY: Against the real production database the runner maps the writing sessions' client address to its container through `docker inspect` and names the scheduler and its janitor jobs.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | `bin/holo migrate writers` exits 3 when the old system's scheduler is writing the fixture world. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t "MOVE-WRITERS-GUARD"` | exit code 3 with `the old system's database is being written` |
| TC-2 | `bin/holo migrate writers` exits 0 with `no one is writing` when the scheduler's process group is stopped. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t "MOVE-WRITERS-GUARD"` | `no one is writing the old system's database (watched 10 seconds)` and exit code 0 |
| TC-3 | `bin/holo migrate writers` names `holocron-production-scheduler-1` when run against the old system on the holocron host. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t "MOVE-WRITERS-OLD-SYSTEM"` | `writer: container holocron-production-scheduler-1 (bun src/queue/scheduler-worker.ts)` |
| TC-4 | `bin/holo migrate writers` prints at least one `job_runs.job_name` the scheduler wrote in the window when the scheduler writes the fixture world. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t "MOVE-WRITERS-GUARD"` | `toolcall-timeout` among the jobs seen in the 10-second window |
| TC-5 | `bin/holo migrate writers` prints `scheduler-worker.ts` when run against the old system. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t "MOVE-WRITERS-OLD-SYSTEM"` | `(bun src/queue/scheduler-worker.ts)` beside the container name |

## READING LIST (canonical pattern first)

- `packages/platform/src/queue/scheduler-worker.ts` :1-70 - the scheduler the production container runs; its test hooks for cadence and poll
- `packages/platform/src/queue/jobs-registry.ts` :45-180 - the janitor jobs on 2-minute intervals that fire thousands of times an hour
- `packages/platform/src/db/schema/queue.ts` :18-50 - queue_jobs columns the job-name sample reads
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md` :25-45 - risk 15: scheduler stopped, source frozen, refuse to export against a live scheduler

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/writers.ts (NEW)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/migrate/writers.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/queue/** - the scheduler is run by the test as it is, never changed
- packages/platform/src/migrate/source.ts, local-cluster.ts, snapshot-layout.ts - MOVE-010's; this task calls them
- packages/platform/src/cli/holo.ts - MOVE-010's hand-off is the only change there
- packages/archive/** and packages/web/**

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01
- **prd**: CAP-MIGR-01 boundary contract: refuse to export against a live scheduler
- **prd**: risk 15
- **prd**: 11-e2e-testing.md landmine: rehearsal preflight asserts the scheduler is stopped
- **prd**: 00-planning-defaults.md Still open: scheduler identification
- **provide**: `findWriters(source, {watchSeconds})` → {writing, writers[{name, command?, sessions}], tables[{name, changedRows}], jobs[{name, count}]}
- **provide**: `assertNoWriters(source)` that the snapshot calls first
- **provide**: `holo migrate writers [--source ...] [--watch <seconds>]`, exit 3 writing / 0 quiet
- **consume**: MOVE-010 `openSource()` and the `holo migrate` group
- **boundary_contract**: reads statistics and `docker inspect` only; stops nothing
- **boundary_contract**: the refusal text names the writer, the job names and `Nothing was copied.`

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risk 15: scheduler stopped, source frozen)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (landmine: the rehearsal preflight asserts the scheduler is stopped)
- https://www.postgresql.org/docs/18/monitoring-stats.html (`pg_stat_user_tables`, `pg_stat_activity`, `stats_fetch_consistency`)

**Interaction notes**

- ORDER: write `writers.test.ts` and keep its RED (`unknown command: migrate`); write `writers.ts` against the `postgres://` form; register `writers` in `commands/migrate.ts`; then the `ssh://` naming through `docker inspect`; then `assertNoWriters`.
- STATISTICS SNAPSHOT TRAP: read `pg_stat_user_tables` at the start and at the end of the window in two separate transactions (two `openSource` queries), or call `pg_stat_clear_snapshot()` between the reads. Under the default `stats_fetch_consistency = cache`, a second read inside one transaction returns the first read's numbers, so a steady writer reads as quiet.
- Writing is the sum of `n_tup_ins + n_tup_upd + n_tup_del` across user tables changing between the two reads. A writing session flushes its counts when it goes idle, about once a second for short transactions, so read twice across the window, never once.
- JOB NAMES: group `job_runs.job_name` over rows whose `created_at` falls inside the window (`job_runs_created_at_idx`, packages/platform/src/db/migrations/0012_job_runs.sql:26), with their counts, for example `jobs seen: voice-session-timeout 412 rows, toolcall-timeout 38 rows (in 30 seconds)` (frontend-designer E). A writer that writes no `job_runs` row is still named by its sessions and the tables it changed.
- NAMING: take the client backends in `pg_stat_activity` other than the runner's own (`pid <> pg_backend_pid()`) whose `state_change` falls inside the window. For `ssh://` sources map each `client_addr` to the container holding that address through `docker inspect` (`.Name`, `.Path` and `.Args`, every `.NetworkSettings.Networks.*.IPAddress`); for `postgres://` sources print `application_name` and `client_addr`. The container name is never written into the code.
- THE FIXTURE SCHEDULER: start `bun packages/platform/src/queue/scheduler-worker.ts` with `DATABASE_URL=<fixture url>`, `HOLO_SCHEDULER_CADENCE_MS=1000` and `HOLO_SCHEDULER_POLL_MS=200`, without `HOLO_SCHEDULER_FULCRUM` (that tick resolves its database through `resolveHolocronNonprodDatabaseUrl`, scheduler-worker.ts:567, and refuses any name but `holocron_nonprod`). Spawn it `detached` and stop it with `process.kill(-pid)`, then poll `pg_stat_activity` until none of its sessions remain before the quiet run.
- The queue backend keeps an idle session open; idle sessions are not writers, which is why the verdict is changed rows and never session count.
- MOVE-004 calls `assertNoWriters(source)` before it creates anything; its refusal names the writer and the job names and ends `Nothing was copied.` (gate step 4).
- The surface policy `.spec/e2e-policy/migration-runner-surface.json` needs the test to run `bin/holo` and to read `is being written` and `no one is writing`.

**Pattern:**

```ts
// packages/platform/src/migrate/writers.ts
const CHANGED = `select coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0)::bigint as n from pg_stat_user_tables`;
const before = await source.query(CHANGED);            // its own read-only transaction
await sleep(watchSeconds * 1000);
const after = await source.query(CHANGED);             // a second transaction: fresh statistics
const writing = Number(after[0].n) > Number(before[0].n);
```

**Pattern source:** packages/platform/src/queue/scheduler-worker.ts:1-70 (the writer and its test hooks); packages/platform/src/db/schema/queue.ts:18-50 (queue_jobs columns)

**Anti-pattern:** Counting sessions instead of changed rows; one read of the statistics; two reads inside one transaction; a container name written into the code; parsing the refusal's prose to decide the exit code; stopping or starting a container from the runner or the test.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC, write the failing case in `writers.test.ts` FIRST and capture RED under `.tmp/MOVE-003/cycle-1/red/` (`unknown command: migrate`, exit 2 whether or not the scheduler runs), then build `writers.ts`, register `writers`, and run until GREEN under `.tmp/MOVE-003/cycle-1/green/`. AC-2 reads the production database's statistics and runs `docker inspect` on the host; it expects the production scheduler to be running, so never run it inside the owner's snapshot window, and never stop or start a production container from the test.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t "MOVE-WRITERS-GUARD"` | exit 0: exit 3 with `is being written` while the scheduler runs; exit 0 with `no one is writing the old system's database (watched 10 seconds)` after its process group stops | with the old system's real scheduler running against the fixture world, `bin/holo migrate writers --source <fixture url> --watch 10` exits 3 and names `job_runs`; after the scheduler's process group is stopped the same command exits 0 with `no one is writing` |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t "MOVE-WRITERS-OLD-SYSTEM"` | exit 0: exit 3 naming `holocron-production-scheduler-1`, `scheduler-worker.ts` and at least one of `voice-session-timeout`, `toolcall-timeout`, `audio-transcript-job-processor` | `bin/holo migrate writers` exits 3 naming `holocron-production-scheduler-1` and at least one of `voice-session-timeout`, `toolcall-timeout`, `audio-transcript-job-processor` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/writers.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/writers.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports no code from `packages/archive` exits 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the paths listed under WRITE-ALLOWED changed |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The writer check is the migration runner's precondition gate; the mastra implementer owns the runner's modules this sprint and builds it on MOVE-010's reader.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/MOVE-003/cycle-N/`
- the GREEN log of AC-2 holds the container name and the job names
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the verdict is changed rows across two reads in two transactions, never session count
- the writer is named from `pg_stat_activity` and `docker inspect`, and no container name is written into the code
- the exit code is 3 while writing and 0 when quiet, and no prose is parsed to decide it
- nothing is written or stopped on the source; the test stops only its own scheduler process group
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MOVE-010 (the read-only source reader and the migrate group it registers in)
- **Blocks:** MOVE-004

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

- Open owner question this task waits on (open; the run asks it before START): question 3, whether the operator may stop the old system's scheduler for the snapshot window with `ssh holocron 'export PATH=/usr/local/bin:$PATH; docker stop holocron-production-scheduler-1'` and start it again a few minutes later. Gate step 5 is that stop and this check's quiet answer; the runner itself never stops anything.
- Gate steps that exercise this task: 3 (who is writing, `exit=3`), 4 (the snapshot refusal), 5 (`no one is writing the old system's database (watched 30 seconds)`, `exit=0`) and 7 (the scheduler started again).
- frontend-designer E's report lines (`writer: container … (…), <n> open sessions` and `jobs seen: …`) are adopted in DESIGN; the asserted strings stay the record's and the steps'.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "MOVE-003", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"fixture_world": {"description": "The old system's own data model, filled by the old system's own tools: a throwaway Postgres 18 cluster (initdb into the run directory, pg_ctl on a free loopback port, Homebrew pgvector) whose database `holocron_test_migrate_<run>` is built by `bin/holo db:migrate` and filled by `bin/holo seed:e2e --reset --search-corpus` with `HOLO_BLOB_ROOT=<run>/blobs` and `FLEET_URL` serving the Qwen3 1024-dimension `embed` role (the seed's own preflight refuses otherwise).", "seed_method": "cli", "records": ["exactly 200 documents (the seed's own live check pins the 200-document world)", "document 20 shares none of the words of the query `cost per token across providers`; document 18 holds the sentence `Batch size above 32 stops improving throughput on the smaller node`", "sources and passages for those documents, each passage carrying an old-system embedding from the fleet", "three committed PNG file objects (`e2e-chart-2400x1600.png`, `e2e-figure-a-1200x800.png`, `e2e-figure-b-1200x800.png`) with their bytes under `<run>/blobs/<aa>/<bb>/<sha256>` and their document links", "conversations, chat messages and citations from the seed's standing fixtures", "live share tokens on the public documents", "rows in retired-workload tables (`subscription_content`, `whats_new_reports`, `feed_items`) and empty queue bookkeeping tables (`queue_jobs`, `job_runs`)"]}, "old_system_host": {"description": "The real old system as it is, read only: the production Postgres in container `holocron-production-postgres-1` on the host reached as `ssh holocron`, and the Docker volume `holocron-blobs` on that host. Nothing is seeded; measured 2026-11-05: 1,886 documents, 11,895 passages, 1,155 file objects totalling 503,549,928 bytes, 72 share tokens (all live), 0 document links, queue bookkeeping about 114 GB, container `holocron-production-scheduler-1` writing about 32,000 job rows an hour.", "seed_method": "recorded_external", "records": ["documents 1,886 or more", "file objects 1,155 with byte total 503,549,928", "Docker volume `holocron-blobs` 503.5 MB, mounted by no container; the live server's `HOLO_BLOB_ROOT` mount is empty"]}}, "guardrails": {"write_allowed": ["packages/platform/src/migrate/writers.ts (NEW)", "packages/platform/src/cli/commands/migrate.ts (MODIFY)", "packages/platform/tests/integration/migrate/writers.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/queue/** - the scheduler is run by the test as it is, never changed", "packages/platform/src/migrate/source.ts, local-cluster.ts, snapshot-layout.ts - MOVE-010's; this task calls them", "packages/platform/src/cli/holo.ts - MOVE-010's hand-off is the only change there", "packages/archive/** and packages/web/**"]}, "exclusive_resources": [], "verification_gates": [{"gate": "GREEN AC-1", "phase": "task", "owner_task_id": "MOVE-003", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t \"MOVE-WRITERS-GUARD\"", "expected": "exit 0: exit 3 with `is being written` while the scheduler runs; exit 0 with `no one is writing the old system's database (watched 10 seconds)` after its process group stops", "positive_example": "with the old system's real scheduler running against the fixture world, `bin/holo migrate writers --source <fixture url> --watch 10` exits 3 and names `job_runs`; after the scheduler's process group is stopped the same command exits 0 with `no one is writing`"}, {"gate": "GREEN AC-2", "phase": "task", "owner_task_id": "MOVE-003", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t \"MOVE-WRITERS-OLD-SYSTEM\"", "expected": "exit 0: exit 3 naming `holocron-production-scheduler-1`, `scheduler-worker.ts` and at least one of `voice-session-timeout`, `toolcall-timeout`, `audio-transcript-job-processor`", "positive_example": "`bin/holo migrate writers` exits 3 naming `holocron-production-scheduler-1` and at least one of `voice-session-timeout`, `toolcall-timeout`, `audio-transcript-job-processor`"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "MOVE-003", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/writers.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/writers.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "MOVE-003", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a tree where the task's modules compile exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "MOVE-003", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a tree where `packages/platform` imports no code from `packages/archive` exits 0"}, {"gate": "scope", "phase": "task", "owner_task_id": "MOVE-003", "command": "git diff --name-only", "expected": "a subset of WRITE-ALLOWED", "positive_example": "only the paths listed under WRITE-ALLOWED changed"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the fixture world (`fixture_world`) with the old system's real scheduler `bun packages/platform/src/queue/scheduler-worker.ts` writing it from its own process group (`DATABASE_URL=<fixture url>`, `HOLO_SCHEDULER_CADENCE_MS=1000`, `HOLO_SCHEDULER_POLL_MS=200`) until `select count(*) from job_runs` is above 0 WHEN the operator runs `bin/holo migrate writers --source <fixture url> --watch 10`; then the test stops the scheduler's process group, confirms `pg_stat_activity` shows 0 sessions from it, and runs the same command again THEN the first run exits 3 with `the old system's database is being written` and at least one job the scheduler fired (for example `toolcall-timeout`) or the table `job_runs`, and no `no one is writing`; the second exits 0 with `no one is writing the old system's database (watched 10 seconds)` and no `is being written`", "flow_ref": null, "test_file": "packages/platform/tests/integration/migrate/writers.test.ts", "test_function": "MOVE-WRITERS-GUARD", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t \"MOVE-WRITERS-GUARD\"", "positive_example": "with the old system's real scheduler running against the fixture world, `bin/holo migrate writers --source <fixture url> --watch 10` exits 3 and names `job_runs`; after the scheduler's process group is stopped the same command exits 0 with `no one is writing`", "red_input": "today `bin/holo migrate writers --source <fixture url> --watch 10` prints `unknown command: migrate` and exits 2 whether or not the scheduler runs", "test_tier": "e2e", "verification_service": "the real `bin/holo` CLI, a real throwaway Postgres 18 cluster filled by the old system's seed CLI, and the old system's real scheduler process `bun packages/platform/src/queue/scheduler-worker.ts` writing it", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/migration-runner-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "the real `bin/holo` CLI, a real throwaway Postgres 18 cluster filled by the old system's seed CLI, and the old system's real scheduler process writing it", "topology": "single-node", "negative_control": {"would_fail_if": ["the check counts sessions instead of changed rows, so the idle pg-boss session after the scheduler stops still reads as a writer", "the check is a no-op returning quiet, so the running scheduler is not reported", "the window reads the statistics once instead of twice, so a steady writer reads as quiet"]}, "evidence": {"forms": ["stdout", "db_query"], "examples": ["exit code 3 with `job_runs` named"], "required_capture": true}, "build_proof": {"range": "anything that proves the runner detects rows being changed in the source during a watch window, names who changes them, and reports quiet only when nothing changed", "examples": ["two pg_stat_user_tables reads plus pg_stat_activity"]}, "cases": [{"start_ref": "fixture_world", "action": {"actor": "cli_user", "steps": ["start `bun packages/platform/src/queue/scheduler-worker.ts` with `DATABASE_URL=<fixture url>`, `HOLO_SCHEDULER_CADENCE_MS=1000` and `HOLO_SCHEDULER_POLL_MS=200` in its own process group; wait until `select count(*) from job_runs` is above 0", "`bin/holo migrate writers --source <fixture url> --watch 10`"]}, "end_state": {"must_observe": ["exit code 3", "`the old system's database is being written`", "at least 1 job name the scheduler fired (for example `toolcall-timeout`) or the table name `job_runs`"], "must_not_observe": ["`no one is writing`", "exit code 0"]}}, {"start_ref": "fixture_world", "action": {"actor": "cli_user", "steps": ["stop the scheduler's process group; confirm `pg_stat_activity` shows 0 sessions from it", "`bin/holo migrate writers --source <fixture url> --watch 10`"]}, "end_state": {"must_observe": ["exit code 0", "`no one is writing the old system's database (watched 10 seconds)`"], "must_not_observe": ["exit code 3", "`is being written`", "an empty watch window (`watched 0 seconds`)"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the old system as it is (`old_system_host`), with container `holocron-production-scheduler-1` (`bun src/queue/scheduler-worker.ts`) running and writing about 32,000 job rows an hour WHEN the operator runs `bin/holo migrate writers` THEN it exits 3 naming `holocron-production-scheduler-1`, `scheduler-worker.ts` and at least 1 of `voice-session-timeout`, `toolcall-timeout`, `audio-transcript-job-processor`, and never `no one is writing` or `unknown command: migrate`", "flow_ref": null, "test_file": "packages/platform/tests/integration/migrate/writers.test.ts", "test_function": "MOVE-WRITERS-OLD-SYSTEM", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t \"MOVE-WRITERS-OLD-SYSTEM\"", "positive_example": "`bin/holo migrate writers` exits 3 naming `holocron-production-scheduler-1` and at least one of `voice-session-timeout`, `toolcall-timeout`, `audio-transcript-job-processor`", "red_input": "today nothing in the repository names the process behind the janitor storm: `bin/holo migrate writers` prints `unknown command: migrate`", "test_tier": "e2e", "verification_service": "the real old system on the holocron host over real SSH: production Postgres statistics (read only) and `docker inspect` of its containers", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/migration-runner-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "the real old system on the holocron host over real SSH: production Postgres statistics (read only) and `docker inspect` of its containers", "topology": "single-node", "negative_control": {"would_fail_if": ["the container name is hard-coded, so a stopped scheduler is still named", "the client address is not mapped through `docker inspect`, so only `postgres.js` and an IP are printed", "the window is empty because the statistics are read once, so the command reports quiet"]}, "evidence": {"forms": ["stdout"], "examples": ["`holocron-production-scheduler-1`"], "required_capture": true}, "build_proof": {"range": "anything that proves the runner names, on the real host, the container whose sessions changed rows during the window", "examples": ["client_addr 172.18.0.13 mapped to holocron-production-scheduler-1"]}, "cases": [{"start_ref": "old_system_host", "action": {"actor": "cli_user", "steps": ["`bin/holo migrate writers`"]}, "end_state": {"must_observe": ["exit code 3", "`holocron-production-scheduler-1`", "`scheduler-worker.ts`", "at least 1 of `voice-session-timeout`, `toolcall-timeout`, `audio-transcript-job-processor`"], "must_not_observe": ["`no one is writing`", "exit code 0", "`unknown command: migrate`"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`bin/holo migrate writers` exits 3 when the old system's scheduler is writing the fixture world.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t \"MOVE-WRITERS-GUARD\"", "positive_example": "exit code 3 with `the old system's database is being written`"}, {"id": "TC-2", "type": "test_criterion", "description": "`bin/holo migrate writers` exits 0 with `no one is writing` when the scheduler's process group is stopped.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t \"MOVE-WRITERS-GUARD\"", "positive_example": "`no one is writing the old system's database (watched 10 seconds)` and exit code 0"}, {"id": "TC-3", "type": "test_criterion", "description": "`bin/holo migrate writers` names `holocron-production-scheduler-1` when run against the old system on the holocron host.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t \"MOVE-WRITERS-OLD-SYSTEM\"", "positive_example": "`writer: container holocron-production-scheduler-1 (bun src/queue/scheduler-worker.ts)`"}, {"id": "TC-4", "type": "test_criterion", "description": "`bin/holo migrate writers` prints at least one `job_runs.job_name` the scheduler wrote in the window when the scheduler writes the fixture world.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t \"MOVE-WRITERS-GUARD\"", "positive_example": "`toolcall-timeout` among the jobs seen in the 10-second window"}, {"id": "TC-5", "type": "test_criterion", "description": "`bin/holo migrate writers` prints `scheduler-worker.ts` when run against the old system.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts -t \"MOVE-WRITERS-OLD-SYSTEM\"", "positive_example": "`(bun src/queue/scheduler-worker.ts)` beside the container name"}]}
-->

## Handoff

```json
{"task":"MOVE-003","commit_sha":"fdd628b34cf466d84f20785b0a1a72000754f59f","done":"AC-2 is green against the live old system now that the operator started the scheduler, and AC-1 re-verified green at the same commit: the whole verify selection (`PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/writers.test.ts`) exits 0 with 3 of 3 tests passing in 215 s. `bin/holo migrate writers` (default 30 s window) exits 3 and answers `the old system's database is being written right now`, `watched 30 seconds: 2286 rows changed in 5 tables`, `writer: container holocron-production-scheduler-1 (bun src/queue/scheduler-worker.ts), 8 open sessions` plus its second session group, `changed: queue_jobs 762 rows, queue_outbox 762 rows, job_runs 254 rows, queue_effects 254 rows, queue_inbox 254 rows` and `jobs seen: audio-transcript-job-processor 71 rows, voice-session-timeout 70 rows, toolcall-timeout 69 rows, agent-plan-timeout 24 rows, task-timeout-worker 4 rows (in 30 seconds)` — so both the container, its command and three of the four contract job names appear. That exposed one genuine in-scope defect: the third describe-level test (an extra negative control the contract does not name) asserted the scheduler container was absent from the host's container map, which was only ever true because that container happened to be Exited; gate step 7 starts it, so the assertion encoded today's container lineup and went red for a reason unrelated to the runner. I changed it to read Docker's own state beside the map — the map must equal exactly the containers `docker ps` reports up, every one of them must hold an address, and any container Docker reports exited/created/dead must never be named (10 such containers exist on the host today and none is named) — and committed that as `2de4c5b0a`. Lint, typecheck, boundaries and scope all exit 0 at that commit; the working tree is clean and main (`ef9791ce2`) did not move.","deviations":["The RED cited for AC-1/TC-1/TC-2/TC-4 is `implementer-cycle-1/red/MOVE-WRITERS-GUARD.log` and for AC-2/TC-3/TC-5 is `implementer-cycle-1/red/MOVE-WRITERS-OLD-SYSTEM.log`, both captured in cycle 1 before `writers` existed: `holo migrate: unknown subcommand 'writers'. Known: (none registered).` at exit 2 (the contract's `unknown command: migrate` one level deeper, since MOVE-010 landed the migrate group). Cycle 1b re-ran only the green half; no new RED was manufactured for a lane that had already been red.","Cycle 1's `implementer-cycle-1/green/MOVE-WRITERS-OLD-SYSTEM.log` was actually a failing run whose cause the first report names (scheduler `Exited (0) 2 days ago`). The green cited here is the fresh run at commit `2de4c5b0a`, which names the scheduler.","I edited one test the contract does not name — the third case in the AC-2 describe block — because AC-2's own verify selection (`-t \"MOVE-WRITERS-OLD-SYSTEM\"`) runs it, and it asserted live host state rather than behavior. The two contract cases (AC-2/TC-3/TC-5) were not touched.","The AC-2 lane's green logs are not byte-identical to each other across cycles (8 sessions in the committed-tree run, 7 in an earlier one) because the scheduler's session pool and amplification vary; every assertion is on the container, the command and the job names, never on a count.","The per-AC green logs were regenerated after `biome check --write` reformatted the test file, so the cited evidence describes exactly the committed tree rather than the pre-format one."],"concerns":["AC-2's first test is, by construction, a live-state assertion: it requires `holocron-production-scheduler-1` to be running. The operator's gate step 5 stops it, so that lane goes red the moment step 5 is performed and stays red until gate step 7 starts it again. This is the AC's own GIVEN, not a defect, but the gate run order matters: run AC-2 while the scheduler is up.","Gate step 5 (`no one is writing the old system's database (watched 30 seconds)`, exit 0) still depends on more than the scheduler: `holocron-production-mastra-1` writes a `version` row every 10–30 s, and every AC-2 window showed `version 1 rows` even beside the scheduler's thousands. With the scheduler stopped, mastra remains and a 30-second window will often name it — the runner is answering correctly, and no honest change to it can hide a real write.","The container-map equality (`map == docker ps -a --format` running set) could in principle flap if a container changes state between the two SSH reads inside that test. The reads are about a second apart and the host is quiet, so this did not occur in any of the four runs; if it ever does, the fix is to read both facts in one `docker ps`/`docker inspect` invocation rather than widen the assertion.","`bin/holo migrate writers` currently prints two `writer: container holocron-production-scheduler-1 ...` lines in different session groups (8 sessions and 1 session). It is faithful — `pg_stat_activity` groups by address and application name and the scheduler's pool connects in two shapes — but a reader may take it for a duplicate.","Nothing in this cycle changes the runner, so the reviewer's cycle-1 findings against `writers.ts` and `commands/migrate.ts` remain exactly as they were; the diff for this cycle is test-only."],"findings":["Live answer, 30-second default window, committed tree: exits 3; first line `the old system's database is being written right now`; `watched 30 seconds: 2286 rows changed in 5 tables`; `writer: container holocron-production-scheduler-1 (bun src/queue/scheduler-worker.ts), 8 open sessions`; `writer: container holocron-production-mastra-1 (bun src/index.ts), 1 open session`; a second `holocron-production-scheduler-1 ... 1 open session` group; `changed: queue_jobs 762 rows, queue_outbox 762 rows, job_runs 254 rows, queue_effects 254 rows, queue_inbox 254 rows`; `jobs seen: audio-transcript-job-processor 71 rows, voice-session-timeout 70 rows, toolcall-timeout 69 rows, agent-plan-timeout 24 rows, task-timeout-worker 4 rows (in 30 seconds)`.","Rate check against the record: 254 `job_runs` rows in 30 s is about 30,500 rows an hour, which matches the task's measured `about 32,600 job_runs rows an hour`. The total row churn is roughly 6–7x that because the queue backend writes `queue_jobs`, `queue_outbox`, `queue_effects` and `queue_inbox` beside `job_runs`.","The scheduler's client address after the operator's restart is 172.18.0.5 — cycle 1 measured `.4`/`.3`/`.2` on the same network with the scheduler absent. A hard-coded or cached address would have named the wrong container; the map is read fresh from `docker inspect` each run.","Negative control, with real stopped containers present: `docker ps -a` on the host lists 10 address-less containers (`holocron-production-otel-collector-1`, three langfuse-* services, `holocron-production-zero-cache-1`, `holocron-production-langfuse-clickhouse-1/-postgres-1/-redis-1/-minio-1`, `holocron-router-litellm-router-1`, `holocron-registry`) and the container map names none of them.","The fixture lane still behaves as cycle 1 described: the real scheduler against a throwaway Postgres 18 cluster writes `job_runs=60` before the first watch; the running watch exits 3 with 399 `job_runs` rows and `voice-session-timeout 135 / audio-transcript-job-processor 133 / toolcall-timeout 132` in a 10-second window, and names the writer through the `postgres://` form (`holocron-pg-boss`, `postgres.js` at 127.0.0.1). After `process.kill(-pid)` and `pg_stat_activity sessions from the stopped scheduler=0`, the same command exits 0 with `no one is writing the old system's database (watched 10 seconds)`.","The busted assertion was a real defect class worth naming for later tasks: a test that pins a live container's state as `stopped` passes today and fails exactly when the sprint's own gate makes it `running`. The replacement derives the expectation from Docker on every run, so both gate directions pass.","Gate logs at commit `2de4c5b0a`: lint `Checked 3 files in 32ms. No fixes applied.` exit 0; typecheck exit 0; `fallow:boundaries` exit 0 (its two reported test-only production dependencies, `drizzle-kit` and `eventsource`, are unchanged from baseline and pre-date this task); `git diff --name-only main...HEAD` lists exactly the three WRITE-ALLOWED paths and the working tree is clean."],"scope_impact":[{"target":"MOVE-003 / AC-2 against the live old system","found":"`holocron-production-scheduler-1` is `Up 23 minutes (healthy)` after the operator's start, holding client address 172.18.0.5 on the production network, and writes 2286 rows across 5 tables in a 30-second window (254 of them `job_runs`).","change":"No product change was needed: the committed `writers.ts` names it from real `pg_stat_activity` plus real `docker inspect`, with `(bun src/queue/scheduler-worker.ts)` derived from the container's `.Path`/`.Args` and the janitor job names read from `job_runs` inside the window. AC-2, TC-3 and TC-5 move from red to green with no edit to the runner."},{"target":"packages/platform/tests/integration/migrate/writers.test.ts — the AC-2 negative-control test","found":"Its third assertion (`expect(names).not.toContain('holocron-production-scheduler-1')`) hard-coded the live host state `the scheduler container is stopped`, which the sprint's own gate step 7 falsifies by starting it; the whole verify selection could therefore never be green in the state the gate requires for steps 3 and 4.","change":"The control now reads Docker's `docker ps -a` state list over the same SSH alias and asserts properties that hold in either direction: the map equals exactly the containers Docker reports up, every mapped container holds at least one address, and each exited/created/dead container is never named. Committed as `2de4c5b0a`."},{"target":"gate evidence for MOVE-003","found":"Cycle 1's green directory held a red AC-2 log and no fresh run at the new tree; biome reformatted the test after my first green runs, so evidence captured before formatting would not have described the committed file byte for byte.","change":"Re-ran the whole file and both `-t` selections at commit `2de4c5b0a`, plus lint, typecheck, boundaries and scope, and wrote all of it under `evidence/implementer-cycle-1b/green/`."}],"feedback":["The reviewer should re-read only the test diff in `2de4c5b0a`; `writers.ts` and `commands/migrate.ts` are byte-identical to cycle 1's commit and their findings stand from that report.","For the human gate, run AC-2 while the scheduler is up (steps 3 and 4). If step 5 must read `no one is writing` deterministically, that is a planner decision about whether mastra's zero-cache `version` write counts — it is a real write to the old system's database, so today the honest answer at step 5 is sometimes `holocron-production-mastra-1`.","MOVE-004 should call `assertNoWriters(source)` as its first statement and let the thrown `MigrateError` (exitCode 3, message ending `Nothing was copied.`) carry gate step 4's text; the window defaults to 30 s and tests can shorten it with `{ watchSeconds }`.","Future tasks that assert on a container's presence in that map should read `docker ps -a` state beside it, as this test now does, rather than assuming a container is up or down."]}
```
