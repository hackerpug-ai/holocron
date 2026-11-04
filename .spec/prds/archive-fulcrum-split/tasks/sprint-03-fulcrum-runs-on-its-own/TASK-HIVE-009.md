# HIVE-009 — The host's fresh database holds the device's survivor tables, copied once with a recorded watermark

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Assignee: mastra-implementer
> Priority: P0
> Repo: holocron
> Repo Root: /Users/justinrich/Projects/holocron

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** The hive's database on `inference1` is empty after HIVE-002 and HIVE-001: a research run on it stops at retrieval because there are no passages. The device's database holds the passages, claims, research trail and Fulcrum ledger, inside 112 GB that is almost all queue bookkeeping, while the host had 48 GB free on 2026-11-04.

**Why it matters.** Gate step 12 reads the host database and expects more than 11000 embedded passages from one recorded copy and no delivery yet. Planning defaults says the survivor tables are copied once, the queue bookkeeping never, and the copy's watermark is what the later top-up starts from before the device is switched off.

**Current.** Nothing copies the survivor tables. `pg_dump` and `psql` 18 exist on the operator Mac (`/opt/homebrew/opt/postgresql@18/bin`) and on `inference1`; the device's database runs in the `holocron-production-postgres-1` container on the `holocron` host.

**Desired.** One script that copies the survivor tables, and only they, from a device-shaped database into an empty hive database in one snapshot with their embeddings, records one watermark row, and refuses to run a second time.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Copy exactly the survivor tables named by `HIVE_SURVIVOR_TABLES` (HIVE-001) other than the five `hive_*` tables and `inference_telemetry`, read from the shipped tree with `bun` so the list has one source; never a table outside it.
- MUST: Take the whole copy in one `pg_dump --data-only --no-owner --no-privileges --disable-triggers` run (one snapshot) piped into one `psql --single-transaction -v ON_ERROR_STOP=1` on the target, with the `hive_survivor_copy` insert in that same transaction.
- MUST: Record one `hive_survivor_copy` row: `watermark` = the source's `now()` read just before the dump starts, `copied_at` = `now()`, `source` = a label naming the source database (never a password), and `table_counts` = the per-table row counts in the target after the load.
- MUST: Refuse a second copy before writing anything: when the target's `hive_survivor_copy` holds a row, print `SURVIVOR_ALREADY_COPIED: the target already holds a survivor copy taken at <watermark>` and exit 1.
- NEVER: Write to the source database; the device's database stays whole and unshrunk.
- NEVER: Copy `queue_jobs` or any other queue bookkeeping, `documents`, or a retired table.
- NEVER: Run the production copy before the owner says yes to reading the live device database.
- NEVER: Print a database password or key; URLs in output show host, port and database name only.
- STRICTLY: The test builds its own source and target databases (`fulcrum_src_<run>`, `fulcrum_dst_<run>`) on the hive cluster on `inference1`, never touches the database `fulcrum`, and drops both on every terminal path.
- STRICTLY: Name the one case `HIVE-SURVIVOR-COPY` at the start of its `it()` title, and fail closed when `PLATFORM_IT` is not `1` or `inference1` does not answer; never skip.

## SPECIFICATION

**Objective:** Load the hive's fresh database once with the device's survivor tables, embeddings intact, and record the watermark a later top-up starts from.

**Success state:** `HIVE-SURVIVOR-COPY` passes: copying a device-shaped source with 3 sources, their embedded passages, 2 `research_sessions` and 5 `queue_jobs` leaves the target with `sources` 3, the same number of passages all with an embedding, `research_sessions` 2, no `queue_jobs` row and no `documents` table, and one `hive_survivor_copy` row whose `table_counts` equal the source counts; a second run exits non-zero with `SURVIVOR_ALREADY_COPIED`. After the owner's yes, the production database `fulcrum` on `inference1` holds more than 11000 embedded passages and one copy row.

## IMPLEMENTATION STEPS

1. Write `scripts/hive-survivor-copy.sh` (bash, `set -euo pipefail`) with `--target-url <url>` and exactly one of `--source-url <url>` or `--source-device`. `PG_BIN` defaults to `/opt/homebrew/opt/postgresql@18/bin`. `--source-device` reads from the device over `ssh -T -o BatchMode=yes holocron "docker exec holocron-production-postgres-1 sh -c '…'"`, running `pg_dump` and `psql` inside the container with its own `$POSTGRES_USER` and `$POSTGRES_DB`.
2. Refuse first: read `select count(*), max(watermark) from hive_survivor_copy` on the target when that table exists, and stop with `SURVIVOR_ALREADY_COPIED` when the count is not 0.
3. Apply pending survivor migrations to the target: `HOLO_MIGRATIONS_DIR=<tree>/packages/platform/src/hive/migrations DATABASE_URL=<target> DATABASE_URL_OWNER=<target> <tree>/bin/holo db:migrate --json`, where `<tree>` is the script's own repository root; stop on a non-zero exit.
4. Read the table list with `bun -e` importing `HIVE_SURVIVOR_TABLES` from `<tree>/packages/platform/src/db/migrate.ts`, minus `hive_*` and `inference_telemetry`. Read the watermark with `select now()` on the source.
5. Pipe `pg_dump --data-only --no-owner --no-privileges --disable-triggers --table=public.<t> …` of the source, followed by one `INSERT INTO hive_survivor_copy (watermark, source, table_counts) SELECT '<watermark>', '<label>', jsonb_build_object('<t>', (select count(*) from <t>), …)`, into `psql --single-transaction -v ON_ERROR_STOP=1 <target>`. Print `copied <n> tables, <passages> passages, watermark <watermark>`.
6. Write `packages/platform/tests/integration/hive/survivor-copy.test.ts` with one case `HIVE-SURVIVOR-COPY`: ship the worktree to `~/fulcrum-it/<run>` with `scripts/hive-release.sh --worktree`; on the host create `fulcrum_src_<run>` and apply the device set to it with `bin/holo db:migrate`; seed it from the shipped tree with `writeDocumentCorpus` (3 sources), `embedRun` with the real `embed()` (`skipHealth`, the router port and key read on the host, as HIVE-004 does), `startResearchSession` twice (passing an explicit `sql` client on the source, which bypasses the session writer's `holocron_nonprod` fence) and `enqueue` five times (`databaseUrl` = the source); create `fulcrum_dst_<run>` and apply the survivor set; run the script on the host; count rows on both sides; run the script again; drop both databases and remove the home in `afterAll`.
7. Inside the owner's answer: open `ssh -N -L 15433:127.0.0.1:5433 inference1` from the operator Mac and run `bash scripts/hive-survivor-copy.sh --source-device --target-url postgres://127.0.0.1:15433/fulcrum` once; keep its output. Then run the production gate below.
8. Run the test and the lint, typecheck and boundaries gates, and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **device_shaped_source** (cli): On the hive cluster: a private source database `fulcrum_src_<run>` built by the device's own migrations (`applyMigrations` over `packages/platform/src/db/migrations`) holding 3 sources and passages written by `writeDocumentCorpus`, 2 `research_sessions` written by the session writer and 5 `queue_jobs` written by the real queue's enqueue; and an empty private target `fulcrum_dst_<run>` built by the survivor migrations.
  - source: 3 `sources`, at least 3 embedded `passages`, 2 `research_sessions`, 5 `queue_jobs`
  - target: 0 rows in every table

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The survivor tables, and only they, land whole in the hive database with a watermark, once [PRIMARY]

**GIVEN** on the hive cluster, a device-shaped source `fulcrum_src_<run>` with 3 sources, embedded passages, 2 `research_sessions` and 5 `queue_jobs`, and an empty survivor target `fulcrum_dst_<run>` (`device_shaped_source`)  
**WHEN** `scripts/hive-survivor-copy.sh --source-url <source> --target-url <target>` runs on the host, the rows are counted on both sides, and the script runs a second time  
**THEN** `sources` 3 = 3, passages equal on both sides with every embedding present, `research_sessions` 2 = 2, no `queue_jobs` row and no `documents` table in the target, one `hive_survivor_copy` row whose `table_counts` equal the source counts, and the second run exits non-zero with `SURVIVOR_ALREADY_COPIED`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/survivor-copy.test.ts` |
| Test function | `HIVE-SURVIVOR-COPY` |
| Tier | `integration` |
| Verification service | two real Postgres databases on the hive's cluster on `inference1`: a source built by the device's own migrations and an empty survivor database, copied by the real `scripts/hive-survivor-copy.sh` |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` |
| Positive example | copying a device-schema source with 3 sources, their passages, 2 `research_sessions` and 5 `queue_jobs` leaves the survivor database with equal source, passage and session counts, 0 `queue_jobs` rows anywhere, and 1 `hive_survivor_copy` row whose `table_counts` match |
| RED input | today `bash scripts/hive-survivor-copy.sh` fails `No such file or directory`, and the survivor database holds 0 `passages` |

SCENARIO_SUMMARY: The real copy script moves a device-shaped database's survivor tables into an empty hive database on `inference1`; both sides are counted and the second run is refused by name.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | The target holds 3 `sources` after the copy of a source holding 3. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | `select count(*) from sources` prints `3` on both databases |
| TC-2 | Every passage copied into the target has a non-null embedding. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | `select count(*) filter (where embedding is null) from passages` prints `0` on the target, and the passage count equals the source's |
| TC-3 | The target's `hive_survivor_copy` holds 1 row whose `table_counts` equal the source's counts after the copy. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | `table_counts->>'sources'` is `3` and `table_counts->>'research_sessions'` is `2` |
| TC-4 | The target holds no `queue_jobs` row after copying a source that holds 5. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | `to_regclass('public.queue_jobs')` is empty on the target |
| TC-5 | A second copy into the same target exits non-zero with `SURVIVOR_ALREADY_COPIED`. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | stderr `SURVIVOR_ALREADY_COPIED: the target already holds a survivor copy taken at …` and exit `1`, with still 1 copy row |

## READING LIST (canonical pattern first)

- `packages/platform/src/db/schema/evidence.ts` :39-101 - sources and passages column shapes the copy carries, embeddings included
- `packages/platform/src/etl/corpus-write.ts` :64-120 - the reusable ingestion path the test's source is written with
- `packages/platform/src/db/migrate.ts` :155-175 - applyMigrations with a migrations directory
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :143-161 - copied once, queue bookkeeping never copied, watermark for the later top-up
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md` :36-51 - the survivor table list

## GUARDRAILS

**WRITE-ALLOWED**

- scripts/hive-survivor-copy.sh (NEW)
- packages/platform/tests/integration/hive/survivor-copy.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/** - the copy adds no product code; the table list is HIVE-001's
- packages/archive/**
- packages/web/**

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-CUT-01
- **provide**: `scripts/hive-survivor-copy.sh --source-url <url> --target-url <url>` (the production run takes its source over `ssh holocron 'docker exec holocron-production-postgres-1 pg_dump …'`): applies the survivor migrations to an empty target first, copies the survivor tables only, one snapshot, embeddings intact, one `hive_survivor_copy` row (watermark, copied_at, source, table_counts); refuses a second copy with `SURVIVOR_ALREADY_COPIED`
- **provide**: the production database `fulcrum` on `inference1` loaded once from the holocron device
- **consume**: the survivor migrations and `hive_survivor_copy` (HIVE-001)
- **consume**: the hive Postgres cluster on `inference1` (HIVE-002)
- **boundary_contract**: reads the device's database only; never writes it
- **boundary_contract**: queue bookkeeping and retired tables are never copied
- **boundary_contract**: the device's database stays whole

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Fulcrum survivor)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (Fulcrum local Postgres)
- HIVE-001 task file (`HIVE_SURVIVOR_TABLES`, `hive_survivor_copy`)

**Interaction notes**

- ORDER: the test first (RED: the script does not exist), then the refusal, the migration step, the table list, the dump and load, then the production copy after the owner's yes.
- RED: before the task, `bash scripts/hive-survivor-copy.sh` fails `No such file or directory`, and the survivor database holds 0 `passages`. Save it under `.tmp/HIVE-009/cycle-1/red/`.
- `--disable-triggers` keeps the beliefs triggers from rejecting historical rows during the load; it needs the target's owner, which is the host user that ran `initdb`.
- Applying the device set to the test's source creates the cluster-wide roles `holocron_app` and `holocron_owner` on the hive cluster (device migrations 0004 and 0041); they stay after the test drops its databases and own nothing in `fulcrum`.
- The production copy runs on the operator Mac through an SSH tunnel to the host's loopback-only cluster, so `inference1` needs no access to the `holocron` host.

**Pattern:**

```bash
# scripts/hive-survivor-copy.sh — one snapshot, one transaction, the watermark inside it
WM=$(src_psql -Atc 'select now()')
{
  src_dump --data-only --no-owner --no-privileges --disable-triggers $(printf -- '--table=public.%s ' "${TABLES[@]}")
  printf "INSERT INTO hive_survivor_copy (watermark, source, table_counts) SELECT '%s', '%s', jsonb_build_object(%s);\n" "$WM" "$LABEL" "$COUNTS_SQL"
} | "$PG_BIN/psql" --single-transaction -v ON_ERROR_STOP=1 "$TARGET_URL"
```

**Pattern source:** packages/platform/tests/integration/seed-e2e-reset-scope.test.ts:63-110 (PG_BIN resolution and real Postgres binaries)

**Anti-pattern:** Copying table by table in separate transactions; `pg_dump` of the whole database; copying `queue_*`; an `INSERT … SELECT` over `dblink` that skips the embeddings; a watermark written in a second transaction; a test that reads the production `fulcrum` database.

## AGENT INSTRUCTIONS (TDD Flow)

Write the failing vitest case FIRST and capture RED under `.tmp/HIVE-009/cycle-1/red/` (the script does not exist), then write the script until GREEN. The test spawns the real scripts over SSH and the real Postgres binaries on `inference1`; it fails closed without `PLATFORM_IT=1` or an answering host, and never skips. Do not run the production copy until the orchestrator relays the owner's yes; when it does, run it once, keep the output under `.tmp/HIVE-009/`, and run the production gate.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"` | exit 0: equal source, passage and session counts with every embedding present, 0 `queue_jobs` rows, 1 copy row matching the counts, and `SURVIVOR_ALREADY_COPIED` on the second run | copying a device-schema source with 3 sources, their passages, 2 `research_sessions` and 5 `queue_jobs` leaves the survivor database with equal source, passage and session counts, 0 `queue_jobs` rows anywhere, and 1 `hive_survivor_copy` row whose `table_counts` match |
| production copy (after the owner yes; gate step 12 reads it) | `ssh inference1 '/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d fulcrum -Atc "select to_regclass(\$\$public.documents\$\$) is null, (select count(*) from passages where embedding is not null) > 11000, (select count(*) from hive_survivor_copy)"'` | prints `t|t|1` | the production database holds the device passages from one recorded copy and no `documents` table |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/hive/survivor-copy.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The survivor copy fills the Mastra hive's own database with the evidence its research runs retrieve from; the mastra implementer owns the hive's data and the script that loads it.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/HIVE-009/cycle-N/`
- the row counts read on both sides in the test output
- the production copy output and the production gate output, after the owner's yes
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the table list comes from `HIVE_SURVIVOR_TABLES` and excludes the hive tables and `inference_telemetry`
- the dump, the load and the copy row are one snapshot and one transaction
- the refusal runs before any write and leaves the target unchanged
- the test builds and drops its own two databases and never reads `fulcrum`
- no password or key appears in the script's output
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** HIVE-001 (the survivor schema and `hive_survivor_copy` it loads into)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- OPEN owner question this task waits on: may the survivor copy read the live production database on the holocron device once (`pg_dump` of the survivor tables inside `holocron-production-postgres-1`, read-only, a few GB)? The script and its test do not wait on it; the production copy and its gate do.
- `inference_telemetry` is in the survivor schema because the hive writes it, but it is not copied: the hive's call history starts with its first run.
- The source passages in the test are embedded through the real router exactly as HIVE-004 seeds its worlds; this task does not import HIVE-004's harness, so it has no edge to it.
- surface_policy is null: this is an integration-tier task-local proof of a data copy, not a hive surface test.
- Sprint 01 or 02 tests this task changes: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-009", "repo": "holocron", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"device_shaped_source": {"description": "On the hive cluster: a private source database `fulcrum_src_<run>` built by the device's own migrations (`applyMigrations` over `packages/platform/src/db/migrations`) holding 3 sources and passages written by `writeDocumentCorpus`, 2 `research_sessions` written by the session writer and 5 `queue_jobs` written by the real queue's enqueue; and an empty private target `fulcrum_dst_<run>` built by the survivor migrations.", "seed_method": "cli", "records": ["source: 3 `sources`, at least 3 embedded `passages`, 2 `research_sessions`, 5 `queue_jobs`", "target: 0 rows in every table"]}}, "guardrails": {"write_allowed": ["scripts/hive-survivor-copy.sh (NEW)", "packages/platform/tests/integration/hive/survivor-copy.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/** - the copy adds no product code; the table list is HIVE-001's", "packages/archive/**", "packages/web/**"]}, "exclusive_resources": [], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-009", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "expected": "exit 0: equal source, passage and session counts with every embedding present, 0 `queue_jobs` rows, 1 copy row matching the counts, and `SURVIVOR_ALREADY_COPIED` on the second run", "positive_example": "copying a device-schema source with 3 sources, their passages, 2 `research_sessions` and 5 `queue_jobs` leaves the survivor database with equal source, passage and session counts, 0 `queue_jobs` rows anywhere, and 1 `hive_survivor_copy` row whose `table_counts` match"}, {"gate": "production copy (after the owner yes; gate step 12 reads it)", "phase": "task", "owner_task_id": "HIVE-009", "command": "ssh inference1 '/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d fulcrum -Atc \"select to_regclass(\\$\\$public.documents\\$\\$) is null, (select count(*) from passages where embedding is not null) > 11000, (select count(*) from hive_survivor_copy)\"'", "expected": "prints `t|t|1`", "positive_example": "the production database holds the device passages from one recorded copy and no `documents` table"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-009", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/hive/survivor-copy.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-009", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-009", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN on the hive cluster, a device-shaped source `fulcrum_src_<run>` with 3 sources, embedded passages, 2 `research_sessions` and 5 `queue_jobs`, and an empty survivor target `fulcrum_dst_<run>` (`device_shaped_source`) WHEN `scripts/hive-survivor-copy.sh --source-url <source> --target-url <target>` runs on the host, the rows are counted on both sides, and the script runs a second time THEN `sources` 3 = 3, passages equal on both sides with every embedding present, `research_sessions` 2 = 2, no `queue_jobs` row and no `documents` table in the target, one `hive_survivor_copy` row whose `table_counts` equal the source counts, and the second run exits non-zero with `SURVIVOR_ALREADY_COPIED`", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/survivor-copy.test.ts", "test_function": "HIVE-SURVIVOR-COPY", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "copying a device-schema source with 3 sources, their passages, 2 `research_sessions` and 5 `queue_jobs` leaves the survivor database with equal source, passage and session counts, 0 `queue_jobs` rows anywhere, and 1 `hive_survivor_copy` row whose `table_counts` match", "red_input": "today `bash scripts/hive-survivor-copy.sh` fails `No such file or directory`, and the survivor database holds 0 `passages`", "test_tier": "integration", "verification_service": "two real Postgres databases on the hive's cluster on `inference1`: a source built by the device's own migrations and an empty survivor database, copied by the real `scripts/hive-survivor-copy.sh`", "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "two real Postgres databases on the hive's cluster on `inference1`: a source built by the device's own migrations and an empty survivor database, copied by the real `scripts/hive-survivor-copy.sh`", "topology": "single-node", "negative_control": {"would_fail_if": ["the copy includes queue bookkeeping, so `queue_jobs` rows arrive", "embeddings are dropped in transit, so `passages.embedding` is null", "no watermark is recorded, so `hive_survivor_copy` holds 0 rows", "a second run appends duplicates instead of refusing", "the copy is a stub that only writes the watermark, so 0 passages arrive"]}, "evidence": {"forms": ["db_query", "stdout"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves the survivor tables, and only they, land whole in the hive's database with a watermark a later top-up can start from", "examples": ["`pg_dump --data-only` of the survivor tables in one snapshot piped into `psql`"]}, "cases": [{"start_ref": "device_shaped_source", "action": {"actor": "cli_user", "steps": ["`bash scripts/hive-survivor-copy.sh --source-url <source> --target-url <survivor>`", "count rows on both sides", "run the script a second time"]}, "end_state": {"must_observe": ["`sources` 3 = 3, `passages` equal on both sides with non-null `embedding`, `research_sessions` 2 = 2", "`hive_survivor_copy` holds 1 row whose `table_counts` equal the source counts", "the second run exits non-zero with `SURVIVOR_ALREADY_COPIED`"], "must_not_observe": ["0 passages in the target", "a `queue_jobs` row in the target", "a `documents` table in the target", "2 `hive_survivor_copy` rows"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The target holds 3 `sources` after the copy of a source holding 3.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "`select count(*) from sources` prints `3` on both databases"}, {"id": "TC-2", "type": "test_criterion", "description": "Every passage copied into the target has a non-null embedding.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "`select count(*) filter (where embedding is null) from passages` prints `0` on the target, and the passage count equals the source's"}, {"id": "TC-3", "type": "test_criterion", "description": "The target's `hive_survivor_copy` holds 1 row whose `table_counts` equal the source's counts after the copy.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "`table_counts->>'sources'` is `3` and `table_counts->>'research_sessions'` is `2`"}, {"id": "TC-4", "type": "test_criterion", "description": "The target holds no `queue_jobs` row after copying a source that holds 5.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "`to_regclass('public.queue_jobs')` is empty on the target"}, {"id": "TC-5", "type": "test_criterion", "description": "A second copy into the same target exits non-zero with `SURVIVOR_ALREADY_COPIED`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-copy.test.ts -t \"HIVE-SURVIVOR-COPY\"", "positive_example": "stderr `SURVIVOR_ALREADY_COPIED: the target already holds a survivor copy taken at …` and exit `1`, with still 1 copy row"}]}
-->
