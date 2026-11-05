# HIVE-001 — Build the hive's survivor-only database from its own migrations

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Assignee: mastra-implementer
> Priority: P0

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** The hive needs a Postgres that holds only Fulcrum's survivor graph and its own run and outbox tables. The only migration set today, `packages/platform/src/db/migrations` (53 files), builds the whole device schema, `documents` and the retired ETL tables included. And `applyMigrations` judges every directory against the device's list: it reports `ok: false`, prints `status: FAIL` and exits 1 unless all of `DOMAIN_TABLE_NAMES` exist and at least 55 tables do (`packages/platform/src/db/migrate.ts` 286-299), so a smaller set fails even when every file applied.

**Why it matters.** Every hive flow runs on a database built by this set. Gate step 3 reads the host's database and expects no `documents`, `etl_stage` or `convex_id_map` table and an empty outbox; step 9 reads the outbox's `status`, `reason` and `archive_document_id`; step 11 reads its `attempts`, `last_attempt_at` and `next_attempt_at`. HIVE-006 commits into `hive_runs`, `hive_artifacts` and `hive_delivery_outbox`; DLV-001 reads and updates the outbox's retry columns; HIVE-005 writes `served_by`; HIVE-009 loads the survivor rows of the host's own source database into it.

**Current.** There is no `packages/platform/src/hive/` folder. `HOLO_MIGRATIONS_DIR` already overrides the runner's directory (`migrate.ts` 54-56), but not its success rule.

**Desired.** On an empty Postgres 18 database with pgvector, `HOLO_MIGRATIONS_DIR=packages/platform/src/hive/migrations bin/holo db:migrate --json` applies two files and reports `ok: true` with exit 0; a rerun applies nothing; the database holds the survivor tables and the five hive tables and none of the retired ones; and the outbox can hold a delivery only as `waiting` or `delivered`, never `failed`.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Build the set as two ordinal files, `0000_survivor.sql` and `0001_hive_runs_outbox.sql`, in `packages/platform/src/hive/migrations/`, applied only through the existing runner (`bin/holo db:migrate` with `HOLO_MIGRATIONS_DIR`), and passing `checkMigrationOrdinals`.
- MUST: Create exactly these 42 survivor tables in `0000`: `sources`, `passages`, `claims`, `entities`, `relations`, `beliefs`, `citations`, `candidates`, `belief_scores`, `weight_versions`, `weight_components`, `domain_tier_versions`, `domain_tiers`, `touches`, `probes`, `claim_evidence_bindings`, `mission_contract_generations`, `mission_reconsider_sets`, `fulcrum_binding_packs`, `fulcrum_binding_captures`, `fulcrum_binding_invocations`, `fulcrum_binding_attempts`, `fulcrum_kill_questions`, `fulcrum_cycle_bindings`, `mission_templates`, `mission_template_versions`, `mission_runs`, `mission_scheduler_limits`, `mission_run_tags`, `mission_stage_runs`, `mission_checkpoints`, `mission_commits`, `mission_events`, `mission_steering`, `mission_verdicts`, `mission_verdict_rejections`, `budget_ledger`, `inference_telemetry`, `research_sessions`, `research_iterations`, `research_findings`, `research_web_calls`. Take each one's final shape after all 53 device migrations: column names, types, defaults, check constraints, indexes, triggers and the trigger functions they call.
- MUST: Give `hive_delivery_outbox` every column the delivery client reads or writes, with these defaults: `delivery_id uuid` primary key; `local_run_id uuid not null unique references hive_runs`; `payload_digest text null`; `status text not null default 'waiting'` checked to `waiting|delivered` (no `failed` and no `expired`: the owner decided on 2026-11-04 that a delivery is never dropped, expired or marked failed); `reason text null`; `reason_detail text null`; `attempts integer not null default 0` with no upper bound; `last_attempt_at timestamptz null`; `next_attempt_at timestamptz not null default now()`; `archive_document_id text null`; `created_at timestamptz not null default now()`.
- MUST: Teach `applyMigrations` the hive set's own success rule: when the resolved directory is `HIVE_MIGRATIONS_DIR`, the expected tables are `HIVE_SURVIVOR_TABLES` (47 names), the table floor is 47, and each table of `HIVE_RETIRED_TABLES` that exists adds the error `retired table present: <name>`. Every other directory keeps `DOMAIN_TABLE_NAMES` and the 55-table floor byte for byte.
- NEVER: Create any of `documents`, `document_assets`, `etl_stage`, `etl_runs`, `convex_id_map`, `subscription_sources`, `feed_items`, `whats_new_reports`, `shop_sessions`, `toolbelt_tools`, `audio_jobs`, `queue_outbox`, or a foreign key that points at one of them; a `document_id` column stays as plain `text`.
- NEVER: Edit a file under `packages/platform/src/db/migrations/` or `packages/platform/src/db/schema/`, or change how the device set is judged.
- NEVER: Create a role, a grant or a row-level policy in the hive set, except a role a copied trigger function tests for, created with the same `IF NOT EXISTS` guard the device migration uses.
- NEVER: Run the test against a shared database: not `holocron`, not `holocron_nonprod`, and not any database in the hive host's `fulcrum-hive-pg` container. The test never reaches the hive's host and needs no Herdr.
- NEVER: Name a machine (`kamino`, `inference1`, `inference2`, `holocron`) in the migration set, the runner branch or the test.
- STRICTLY: The test makes its own throwaway Postgres 18 cluster (`initdb` from `PG_BIN` when it is set, else Homebrew `/opt/homebrew/opt/postgresql@18/bin`, into a temp directory, started on a free loopback port, with pgvector), fails naming `PG_BIN` when no Postgres 18 `initdb` is found, and stops and deletes the cluster in `afterAll` and on a thrown assertion.
- STRICTLY: Name the one case `HIVE-SURVIVOR-SCHEMA` at the start of its `it()` title, and fail closed when `PLATFORM_IT` is not `1`; never skip.

## SPECIFICATION

**Objective:** Give the hive a migration set that turns an empty Postgres into exactly the survivor schema plus the five hive tables, applied and judged by the existing runner.

**Success state:** `HIVE-SURVIVOR-SCHEMA` passes on a throwaway Postgres 18 cluster: `HOLO_MIGRATIONS_DIR=packages/platform/src/hive/migrations bin/holo db:migrate --json` exits 0 with `"ok": true` and `migrationsApplied` naming `0000_survivor.sql` and `0001_hive_runs_outbox.sql`; the database holds `passages`, `sources`, `claims`, `mission_runs`, `inference_telemetry` with `served_by`, and the five hive tables, and no `documents`, `etl_stage` or `convex_id_map`; a second run applies no file; an outbox row given only its two ids reads `waiting`, `0` attempts, a null `reason` and a set `next_attempt_at`; a second row for the same run fails with SQLSTATE `23505`; setting that row's `status` to `failed` fails with SQLSTATE `23514`.

## WHY REQUIRED

FLOW-HIVE01-offline-run needs a private Postgres with exactly the survivor schema and no retired ETL path, and gate steps 3, 9 and 11 read the host's database as survivor-only with its outbox columns. No migration set builds that schema today: `packages/platform/src/db/migrations` builds the whole device schema, `documents` included, and the runner fails any set that lacks the device's 55 tables.

## IMPLEMENTATION STEPS

1. Read the shape to copy. Make a scratch throwaway cluster (Postgres 18 `initdb` from `PG_BIN`, else Homebrew), apply the device set to it with `bin/holo db:migrate`, and read each survivor table with `pg_dump --schema-only --no-owner --no-privileges --table=<name>`; read the trigger functions those tables call from the same dump (`--schema-only` of the whole database, `CREATE FUNCTION` blocks). This gives the device's final shape after all 53 files, not the first migration's.
2. Write `0000_survivor.sql`: `CREATE EXTENSION IF NOT EXISTS vector`, then the 42 tables in foreign-key order with their indexes, checks, triggers and trigger functions. Remove every foreign key whose target is a retired table or a table outside the list; keep the column. `citations` comes from the device's `documents.ts` file but is a survivor table: drop its foreign key to `documents` and keep `document_id` as text.
3. Write `0001_hive_runs_outbox.sql`: `ALTER TABLE inference_telemetry ADD COLUMN served_by text` (the machine name a call was served by; null only on a failed call); `hive_runs` (`local_run_id uuid primary key`, `topic text not null` stored as given, `status text not null default 'queued'` checked to `queued|running|finished|failed`, `error_code text null`, `created_at timestamptz not null default now()`, `finished_at timestamptz null`); `hive_artifacts` (`id uuid primary key default gen_random_uuid()`, `local_run_id uuid not null references hive_runs`, `kind text not null` checked to `report|dossier|brief|figure`, `content_type text not null`, `bytes bytea not null`, `sha256 text not null`, `created_at timestamptz not null default now()`); `hive_delivery_outbox` with the columns in CRITICAL CONSTRAINTS and `CHECK (status IN ('waiting','delivered'))`; `hive_survivor_copy` (`watermark timestamptz not null`, `copied_at timestamptz not null default now()`, `source text not null`, `table_counts jsonb not null`); `hive_boots` (`booted_at timestamptz not null default now()`, `version text not null`, `registered_jobs jsonb not null`, `mission_templates jsonb not null`).
4. In `packages/platform/src/db/migrate.ts` add `HIVE_MIGRATIONS_DIR = join(HERE, '../hive/migrations')`, `HIVE_SURVIVOR_TABLES` (the 42 names plus `hive_runs`, `hive_artifacts`, `hive_delivery_outbox`, `hive_survivor_copy`, `hive_boots`) and `HIVE_RETIRED_TABLES` (the 12 retired names), all exported. In the success check, compare `resolve(migrationsDir)` with `resolve(HIVE_MIGRATIONS_DIR)` and pick the expected list, the floor and the retired-table errors from it; leave every other line of the rule as it is.
5. Write `packages/platform/tests/integration/hive/survivor-schema.test.ts` with one case `HIVE-SURVIVOR-SCHEMA`. Follow `seed-e2e-reset-scope.test.ts`: resolve `PG_BIN` the same way, `initdb`, `pg_ctl start` on a free loopback port, `CREATE DATABASE fulcrum_schema_<run>`, then spawn `bin/holo db:migrate --json` twice with `DATABASE_URL`, `DATABASE_URL_OWNER` and `HOLO_MIGRATIONS_DIR` (absolute path) set, parse both JSON outputs, list `pg_tables` and the outbox columns with `psql`, insert one `hive_runs` row and two outbox rows with `psql`, update the first outbox row's `status` to `failed` and read the SQLSTATE, then stop and delete the cluster.
6. Run the test and the lint, typecheck and boundaries gates, and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **empty_cluster** (cli): A throwaway Postgres 18 cluster created by `initdb` (from `PG_BIN`, else Homebrew postgresql@18) in a temp directory and started on a free loopback port, with pgvector available and no database objects yet.
  - 0 tables in schema `public` of a fresh database `fulcrum_schema_<run>`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — An empty Postgres becomes exactly the survivor schema plus the hive tables through the real runner [PRIMARY]

**GIVEN** an empty database `fulcrum_schema_<run>` on a throwaway Postgres 18 cluster with pgvector (`empty_cluster`)  
**WHEN** `bin/holo db:migrate --json` runs twice with `HOLO_MIGRATIONS_DIR` set to the hive set, identity-only outbox rows are inserted for one run, and the first row's status is set to `failed`  
**THEN** the first run applies both files with `ok: true`, the schema holds the survivor and hive tables and no retired table, the second run applies nothing, the outbox defaults hold, a second row for one run fails `23505`, and the `failed` status fails `23514`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/survivor-schema.test.ts` |
| Test function | `HIVE-SURVIVOR-SCHEMA` |
| Tier | `integration` |
| Verification service | a throwaway real Postgres 18 cluster with pgvector, migrated by the real `bin/holo db:migrate` |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t "HIVE-SURVIVOR-SCHEMA"` |
| Positive example | on an empty cluster the survivor set applies, `to_regclass('public.documents')` is null, `hive_delivery_outbox` exists, and a rerun applies 0 migrations |
| RED input | today `HOLO_MIGRATIONS_DIR=packages/platform/src/hive/migrations bin/holo db:migrate` fails because the directory does not exist, and the device set builds `documents` |

SCENARIO_SUMMARY: A throwaway cluster is migrated twice by the real `bin/holo db:migrate`; the table list, the outbox columns and defaults, the one-row-per-run constraint and the refused `failed` status are read back with `psql`.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- A fresh database holds every survivor table and the five hive tables, and none of `documents`, `document_assets`, `etl_stage`, `etl_runs`, `convex_id_map`, `subscription_sources`, `feed_items`, `whats_new_reports`, `shop_sessions`, `toolbelt_tools`, `audio_jobs`, `queue_outbox`.
- A second `db:migrate` run reports 0 migrations applied and exits 0.
- Inserting a second outbox row for one `local_run_id` is refused by the unique constraint (SQLSTATE `23505`).
- An outbox row inserted with only `delivery_id` and `local_run_id` reads `status` `waiting`, `attempts` `0`, `reason` null and a non-null `next_attempt_at`.
- `git diff packages/platform/src/db/migrate.ts` changes only the expected-table choice and adds the three exports; the device branch of the rule is unchanged.
- Setting an outbox row's `status` to `failed` is refused by the status check (SQLSTATE `23514`).

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | `bin/holo db:migrate --json` exits 0 with `ok: true` when the hive set is applied to an empty database. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t "HIVE-SURVIVOR-SCHEMA"` | the first run's JSON shows `"ok": true` and `migrationsApplied` `["0000_survivor.sql", "0001_hive_runs_outbox.sql"]` |
| TC-2 | No table named `documents` exists in the database after the hive set is applied. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t "HIVE-SURVIVOR-SCHEMA"` | `select to_regclass('public.documents')` prints an empty value |
| TC-3 | A second `bin/holo db:migrate --json` run applies 0 migrations when the hive set is already applied. | AC-1 | boundary | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t "HIVE-SURVIVOR-SCHEMA"` | the second run's JSON shows `"migrationsApplied": []` and 2 entries in `alreadyApplied` |
| TC-4 | A second outbox row naming the same `local_run_id` is refused with SQLSTATE `23505`. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t "HIVE-SURVIVOR-SCHEMA"` | the second insert fails with `duplicate key value violates unique constraint` and SQLSTATE `23505` |
| TC-5 | Setting an outbox row's `status` to `failed` is refused with SQLSTATE `23514`. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t "HIVE-SURVIVOR-SCHEMA"` | `update hive_delivery_outbox set status = 'failed'` fails with `violates check constraint` and SQLSTATE `23514`, and the row still reads `waiting` |

## READING LIST (canonical pattern first)

- `packages/platform/src/db/migrate.ts` :14-16, 54-56, 155-315 - MIGRATIONS_DIR, the HOLO_MIGRATIONS_DIR override, the ordinal gate and the success rule at 286-299 this task branches for the hive set
- `packages/platform/src/cli/holo.ts` :2420-2447 - `db:migrate`: `--json` prints the whole result, and the exit code follows `ok`
- `packages/platform/tests/integration/seed-e2e-reset-scope.test.ts` :63-110, 162-200 - the throwaway cluster pattern: initdb, pg_ctl on a free loopback port, spawning holo with DATABASE_URL, teardown
- `packages/platform/src/db/schema/evidence.ts` :1-206 - sources, passages (vector(1024)), claims, entities, relations, beliefs
- `packages/platform/src/db/schema/documents.ts` :1-119 - citations lives here beside the retired documents tables; its foreign key to documents is dropped
- `packages/platform/src/db/schema/fulcrum.ts` :1-193 - the Fulcrum ledger tables
- `packages/platform/src/db/schema/fulcrum-bindings.ts` :1-215 - the binding ledger tables
- `packages/platform/src/db/schema/mission.ts` :1-410 - the mission_* tables the run path writes
- `packages/platform/src/db/schema/research.ts` :1-217 - the research trail tables
- `packages/platform/src/db/schema/inference.ts` :1-54 - inference_telemetry, which gains served_by
- `packages/platform/src/db/migrations/0008_budget_ledger.sql` :1-51 - budget_ledger exists only as SQL, not in a schema file
- `packages/platform/src/db/migrations/0004_beliefs_immutability_revise.sql` :1-40 - role guards and trigger functions the beliefs table carries
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md` :34-51 - retired tables; the Fulcrum local Postgres entities, outbox and local run identity
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :70-72, 143-161 - bytes stored in Postgres with the outbox entry; the survivor set and its one-time copy

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/hive/migrations/0000_survivor.sql (NEW)
- packages/platform/src/hive/migrations/0001_hive_runs_outbox.sql (NEW)
- packages/platform/src/hive/migrations/meta/_journal.json (NEW)
- packages/platform/tests/integration/hive/survivor-schema.test.ts (NEW)
- packages/platform/src/db/migrate.ts (MODIFY)

**WRITE-PROHIBITED**

- packages/platform/src/db/migrations/** - the device set stays as it is
- packages/platform/src/db/schema/** - the device schema is not edited
- packages/archive/**
- packages/web/**
- scripts/**

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-CUT-01
- **touches**: CAP-DELIV-01
- **provide**: `packages/platform/src/hive/migrations/0000_survivor.sql`: the 42 survivor tables with the device's final column types, defaults, checks, indexes and triggers (`passages.embedding vector(1024)` and its HNSW index), and no foreign key to a retired table
- **provide**: `packages/platform/src/hive/migrations/0001_hive_runs_outbox.sql`: `inference_telemetry.served_by`, `hive_runs`, `hive_artifacts`, `hive_delivery_outbox` (status `waiting|delivered` only), `hive_survivor_copy`, `hive_boots`
- **provide**: `HIVE_MIGRATIONS_DIR`, `HIVE_SURVIVOR_TABLES` (the 42 survivor tables plus the 5 hive tables) and `HIVE_RETIRED_TABLES` exported from `packages/platform/src/db/migrate.ts`, and `applyMigrations` judging the hive set by that list
- **consume**: the existing runner `applyMigrations` / `checkMigrationOrdinals` (`packages/platform/src/db/migrate.ts`) and `bin/holo db:migrate`, which honour `HOLO_MIGRATIONS_DIR`
- **boundary_contract**: the device migration set and the way it is judged (`DOMAIN_TABLE_NAMES`, the 55-table floor) do not change
- **boundary_contract**: one outbox row per local run: `local_run_id` is unique and `delivery_id` is unique
- **boundary_contract**: no retired table and no foreign key to one exists in a hive database
- **boundary_contract**: survivor column names and types equal the device's, so a data-only copy of a device-shaped database's survivor tables loads row for row (HIVE-009)
- **boundary_contract**: a delivery's status is only ever `waiting` or `delivered`; the schema refuses any other value

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (Fulcrum local Postgres, retired tables)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Fulcrum survivor; What the database holds)
- packages/platform/src/db/migrate.ts (the runner and its success rule)

**Interaction notes**

- ORDER: read the device shape from a scratch database, write 0000, write 0001, branch the success rule, write the test, run it.
- RED input, for the record (TDD_MODE skipped): today `HOLO_MIGRATIONS_DIR=packages/platform/src/hive/migrations bin/holo db:migrate` fails because the directory does not exist, and the device set builds `documents`.
- The hive set holds 47 tables; the device floor of 55 is the device's, never the hive's.
- pg-boss creates its own `pgboss` schema when the hive starts (HIVE-006); the set does not create queue tables.

**Pattern:**

```ts
// packages/platform/src/db/migrate.ts — the only change to the device runner
export const HIVE_MIGRATIONS_DIR = join(HERE, '../hive/migrations');
export const HIVE_SURVIVOR_TABLES = [/* the 42 survivor tables */, 'hive_runs', 'hive_artifacts', 'hive_delivery_outbox', 'hive_survivor_copy', 'hive_boots'] as const;
export const HIVE_RETIRED_TABLES = ['documents', 'document_assets', 'etl_stage', 'etl_runs', 'convex_id_map', 'subscription_sources', 'feed_items', 'whats_new_reports', 'shop_sessions', 'toolbelt_tools', 'audio_jobs', 'queue_outbox'] as const;

const hiveSet = resolve(migrationsDir) === resolve(HIVE_MIGRATIONS_DIR);
const expected: readonly string[] = hiveSet ? HIVE_SURVIVOR_TABLES : DOMAIN_TABLE_NAMES;
const floor = hiveSet ? HIVE_SURVIVOR_TABLES.length : 55;
const missingTables = expected.filter((t) => !present.has(t));
for (const t of hiveSet ? HIVE_RETIRED_TABLES : []) if (present.has(t)) errors.push(`retired table present: ${t}`);
```

**Pattern source:** packages/platform/src/db/migrate.ts:279-299 (present-table read and success rule)

**Anti-pattern:** Reusing the device migrations and dropping tables after; editing a device migration; skipping the ordinal gate; accepting `status: FAIL` with exit 1 as a pass; writing the survivor tables by hand from the first migration instead of the device's final shape.

## AGENT INSTRUCTIONS (TDD Flow)

TDD_MODE is skipped for this INFRA task, but write the test first anyway and keep its first failing run (the directory does not exist) under `.tmp/HIVE-001/`. Then derive the survivor DDL from a scratch device database, write the two files, branch the success rule, and run until the case passes. The test spawns the real `bin/holo` and the real Postgres binaries; it fails closed without `PLATFORM_IT=1` or a Postgres 18 `initdb` (from `PG_BIN`, else Homebrew), and never skips.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t "HIVE-SURVIVOR-SCHEMA"` | exit 0: both files apply with `ok: true`, the hive tables exist, `documents` does not, the rerun applies 0, the outbox defaults hold, the duplicate row fails `23505` and the `failed` status fails `23514` | on an empty cluster the survivor set applies, `to_regclass('public.documents')` is null, `hive_delivery_outbox` exists, and a rerun applies 0 migrations |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/db/migrate.ts packages/platform/tests/integration/hive/survivor-schema.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The hive's Mastra runtime keeps its runs, artifacts, outbox and model-call rows in this schema, and the runner this task teaches the survivor set to is the platform's own Postgres migration runner; the mastra implementer owns the hive's storage.

## EVIDENCE GATES

- the test run output and both `db:migrate --json` outputs under `.tmp/HIVE-001/`
- the table list read back from the migrated throwaway database
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the two files apply through `bin/holo db:migrate` and report `ok: true` on an empty database
- the 42 survivor tables match the device's final column types (spot-check `passages.embedding` `vector(1024)` and `mission_runs`) and no foreign key targets a retired table
- `hive_delivery_outbox` has every column and default in CRITICAL CONSTRAINTS, `local_run_id` is unique, and `status` is checked to `waiting|delivered`
- the device branch of the success rule is byte-unchanged and no file under `packages/platform/src/db/migrations/` changed
- the test makes and removes its own cluster and touches no shared database
- git diff --name-only is a subset of WRITE-ALLOWED
- no machine name appears in the two migration files, the runner branch or the test

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** DLV-001, HIVE-004, HIVE-005, HIVE-006, HIVE-007, HIVE-009

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/INFRA-TASK-TEMPLATE.md

## NOTES

- FLAGGED WRITE PATH: `packages/platform/src/db/migrate.ts (MODIFY)` is added to the record's write_allowed. Without it the runner fails the survivor set by design (it requires the device's 55 tables and `documents`), so `bin/holo db:migrate` would exit 1 here, in HIVE-004's private worlds, in HIVE-008's `holo hive start` and in HIVE-009's copy. The change is one branch keyed to the hive directory.
- `packages/platform/src/hive/migrations/meta/_journal.json` stays allowed from the record but is not written: the runner reads only `*.sql` files (`migrate.ts` 150-153), and the device journal already lags its own folder (26 entries for 53 files).
- The 42 survivor tables are the record's groups (evidence graph, Fulcrum ledger, mission tables, budget ledger, telemetry, research trail) resolved against today's schema files. If HIVE-006's run writes a table outside this list, its test fails with `relation … does not exist`; the fix is a new ordinal file here through a planner update, never a retired table.
- surface_policy is null: this is an integration-tier task-local proof. The hive policies govern the e2e hive surface and ban SQL writes to hive tables, which this schema test needs in order to prove the constraints. This file is not a flow test.
- Sprint 01 or 02 tests this task changes: none. `packages/platform/src/db/__tests__/schema-invariants.test.ts` reads `DOMAIN_TABLE_NAMES`, which does not change.
- Open owner questions this task waits on: none.
- Re-planned 2026-11-04 after the roadmap delta `fcf04b190`: the sprint is one repository and the hive's host is a parameter (`HOLO_HIVE_HOST`). This task is unchanged in substance: it names no host, its test runs on whichever machine runs the test lane with its own throwaway cluster and never reaches the hive's host. The gate steps that read this schema are now 3, 9 and 11.
- One schema change from the earlier plan: the outbox `status` check drops `failed`. The owner decided on 2026-11-04 that a delivery is never dropped, expired or marked failed; it stays `waiting` with `ARCHIVE_UNREACHABLE` under the same `deliveryId` and retries without a cap. The schema now refuses the state instead of trusting every writer. `attempts` stays an unbounded integer, so no attempt cap is needed by the schema. A later sprint that needs a terminal delivery state adds it in a new ordinal file.
- The test resolves Postgres 18 as `seed-e2e-reset-scope.test.ts` already does: `PG_BIN` when set, else Homebrew `postgresql@18`. A test lane on a Linux machine sets `PG_BIN`; the test fails naming `PG_BIN` instead of skipping.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-001", "tdd_mode": "skipped", "verification_policy": {"requires_tests": false, "requires_red_evidence": false, "requires_seeded_evidence": true}, "fixtures": {"empty_cluster": {"description": "A throwaway Postgres 18 cluster created by `initdb` (from `PG_BIN`, else Homebrew postgresql@18) in a temp directory and started on a free loopback port, with pgvector available and no database objects yet.", "seed_method": "cli", "records": ["0 tables in schema `public` of a fresh database `fulcrum_schema_<run>`"]}}, "guardrails": {"write_allowed": ["packages/platform/src/hive/migrations/0000_survivor.sql (NEW)", "packages/platform/src/hive/migrations/0001_hive_runs_outbox.sql (NEW)", "packages/platform/src/hive/migrations/meta/_journal.json (NEW)", "packages/platform/tests/integration/hive/survivor-schema.test.ts (NEW)", "packages/platform/src/db/migrate.ts (MODIFY)"], "write_prohibited": ["packages/platform/src/db/migrations/** - the device set stays as it is", "packages/platform/src/db/schema/** - the device schema is not edited", "packages/archive/**", "packages/web/**", "scripts/**"]}, "exclusive_resources": [], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-001", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t \"HIVE-SURVIVOR-SCHEMA\"", "expected": "exit 0: both files apply with `ok: true`, the hive tables exist, `documents` does not, the rerun applies 0, the outbox defaults hold, the duplicate row fails `23505` and the `failed` status fails `23514`", "positive_example": "on an empty cluster the survivor set applies, `to_regclass('public.documents')` is null, `hive_delivery_outbox` exists, and a rerun applies 0 migrations"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-001", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/db/migrate.ts packages/platform/tests/integration/hive/survivor-schema.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-001", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-001", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN an empty database `fulcrum_schema_<run>` on a throwaway Postgres 18 cluster with pgvector (`empty_cluster`) WHEN `bin/holo db:migrate --json` runs twice with `HOLO_MIGRATIONS_DIR` set to the hive set, identity-only outbox rows are inserted for one run, and the first row's status is set to `failed` THEN the first run applies both files with `ok: true`, the schema holds the survivor and hive tables and no retired table, the second run applies nothing, the outbox defaults hold, a second row for one run fails `23505`, and the `failed` status fails `23514`", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/survivor-schema.test.ts", "test_function": "HIVE-SURVIVOR-SCHEMA", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t \"HIVE-SURVIVOR-SCHEMA\"", "positive_example": "on an empty cluster the survivor set applies, `to_regclass('public.documents')` is null, `hive_delivery_outbox` exists, and a rerun applies 0 migrations", "red_input": "today `HOLO_MIGRATIONS_DIR=packages/platform/src/hive/migrations bin/holo db:migrate` fails because the directory does not exist, and the device set builds `documents`", "test_tier": "integration", "verification_service": "a throwaway real Postgres 18 cluster with pgvector, migrated by the real `bin/holo db:migrate`", "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "a throwaway real Postgres 18 cluster with pgvector, migrated by the real `bin/holo db:migrate`", "topology": "single-node", "negative_control": {"would_fail_if": ["the migration directory is empty, so no `hive_delivery_outbox` table exists", "the device migrations are reused, so `documents` and `etl_stage` are present", "the unique constraint on `local_run_id` is removed, so a second outbox row is accepted", "`reason_detail` or the `attempts` default is missing, so the delivery client's first update fails", "the outbox status check still allows `failed`, so a delivery can be marked failed"]}, "evidence": {"forms": ["db_query", "stdout"], "examples": ["the two `bin/holo db:migrate --json` outputs", "the `pg_tables` listing of schema `public`", "the SQLSTATE `23505` and `23514` errors printed by `psql`"], "required_capture": true}, "build_proof": {"range": "anything that proves an empty Postgres becomes exactly the survivor schema plus the hive tables through the real migration runner", "examples": ["an ordinal SQL set applied by `applyMigrations` with `migrationsDir`"]}, "cases": [{"start_ref": "empty_cluster", "action": {"actor": "cli_user", "steps": ["`HOLO_MIGRATIONS_DIR=packages/platform/src/hive/migrations DATABASE_URL=<throwaway> bin/holo db:migrate`", "list `pg_tables` in schema `public`", "run `db:migrate` a second time"]}, "end_state": {"must_observe": ["tables `passages`, `sources`, `claims`, `mission_runs`, `inference_telemetry`, `hive_runs`, `hive_artifacts`, `hive_delivery_outbox`, `hive_survivor_copy`, `hive_boots` all present", "`inference_telemetry` has a column `served_by`", "`hive_delivery_outbox` has the columns `reason`, `reason_detail`, `attempts`, `last_attempt_at` and `next_attempt_at`", "the second run prints `migrationsApplied: []`"], "must_not_observe": ["a table named `documents`", "a table named `etl_stage`", "a table named `convex_id_map`", "0 tables in schema `public`"]}}, {"start_ref": "empty_cluster", "action": {"actor": "cli_user", "steps": ["after migrating, insert one `hive_runs` row with topic `x` through `psql`", "insert one `hive_delivery_outbox` row giving only `delivery_id` and that `local_run_id`, and read it back", "insert a second outbox row naming the same `local_run_id`", "update that first outbox row's `status` to `failed`"]}, "end_state": {"must_observe": ["the first outbox row reads `status` `waiting`, `attempts` `0`, `reason` null and a non-null `next_attempt_at`", "the second insert fails with SQLSTATE `23505` (unique violation)", "the update to `failed` fails with SQLSTATE `23514` (check violation) and the row still reads `waiting`"], "must_not_observe": ["2 outbox rows for one local run", "`0` errors from the second insert", "an outbox row whose `status` is `failed`"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`bin/holo db:migrate --json` exits 0 with `ok: true` when the hive set is applied to an empty database.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t \"HIVE-SURVIVOR-SCHEMA\"", "positive_example": "the first run's JSON shows `\"ok\": true` and `migrationsApplied` `[\"0000_survivor.sql\", \"0001_hive_runs_outbox.sql\"]`"}, {"id": "TC-2", "type": "test_criterion", "description": "No table named `documents` exists in the database after the hive set is applied.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t \"HIVE-SURVIVOR-SCHEMA\"", "positive_example": "`select to_regclass('public.documents')` prints an empty value"}, {"id": "TC-3", "type": "test_criterion", "description": "A second `bin/holo db:migrate --json` run applies 0 migrations when the hive set is already applied.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t \"HIVE-SURVIVOR-SCHEMA\"", "positive_example": "the second run's JSON shows `\"migrationsApplied\": []` and 2 entries in `alreadyApplied`"}, {"id": "TC-4", "type": "test_criterion", "description": "A second outbox row naming the same `local_run_id` is refused with SQLSTATE `23505`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t \"HIVE-SURVIVOR-SCHEMA\"", "positive_example": "the second insert fails with `duplicate key value violates unique constraint` and SQLSTATE `23505`"}, {"id": "TC-5", "type": "test_criterion", "description": "Setting an outbox row's `status` to `failed` is refused with SQLSTATE `23514`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/survivor-schema.test.ts -t \"HIVE-SURVIVOR-SCHEMA\"", "positive_example": "`update hive_delivery_outbox set status = 'failed'` fails with `violates check constraint` and SQLSTATE `23514`, and the row still reads `waiting`"}]}
-->

## Handoff

```json
{
  "task": "HIVE-001",
  "commit_sha": "26b3fe3e30f8fc4cc5ecb3598e6bb83225a460cf",
  "done": "Built the hive's own Postgres migration set and taught the platform runner to judge it. `packages/platform/src/hive/migrations/0000_survivor.sql` holds the 42 survivor tables in the device set's final shape, read back from a database the real `bin/holo db:migrate` migrated: columns, defaults, check constraints, indexes, the HNSW index on `passages.embedding vector(1024)`, 24 triggers, their three trigger functions, and the four belief functions the survivor evidence path calls. Four foreign keys whose target is retired or outside the set are removed and their columns kept as plain data (`citations.document_id`, `research_sessions.document_id|conversation_id|task_id`); no retired table and no FK to one exists. `0001_hive_runs_outbox.sql` adds `inference_telemetry.served_by`, `hive_runs`, `hive_artifacts`, `hive_delivery_outbox` (one entry per run, `status` checked to `waiting|delivered` only, uncapped `attempts`), `hive_survivor_copy` and `hive_boots`. `db/migrate.ts` exports `HIVE_MIGRATIONS_DIR`, `HIVE_SURVIVOR_TABLES` (47) and `HIVE_RETIRED_TABLES`, picks the expected list, the 47-table floor and the `retired table present: <name>` errors when the resolved directory is the hive set, and leaves the device branch on `DOMAIN_TABLE_NAMES` with the 55-table floor. `packages/platform/tests/integration/hive/survivor-schema.test.ts` migrates its own throwaway Postgres 18 cluster twice through the real `bin/holo`, then reads back the table list, the outbox columns and defaults, the duplicate entry (23505) and the refused `failed` status (23514) with `psql`. A device-vs-hive `pg_dump` comparison of all 42 tables shows only the four removed FKs and the added `served_by` column.",
  "deviations": [
    "RED was captured LATE, against the start state of base commit 667ae83f70acee11d84282d1024fdc8cf85184d0 in a scratch copy under the system temp directory (`git archive <base> | tar -x`), with the finished test file copied in and node_modules symlinked from this worktree so the failure is the missing behaviour and not a missing dependency. It fails with `ENOENT: no such file or directory, scandir .../packages/platform/src/hive/migrations`; the scratch copy was deleted afterwards.",
    "`0000_survivor.sql` keeps the device's own `inference_telemetry_provider_check` value list (`'fleet','deepseek'`) and the copied human-gate trigger's `holocron.test_human_gate_crash_boundary` GUC name, because both are part of the device's final shape the set must equal. They are a provider value list and a setting name, not a machine, model or router port, and the hive set adds no host of its own.",
    "`meta/_journal.json` was not written, per the task NOTES: the runner reads only `*.sql` files."
  ],
  "concerns": [
    "A relative `HOLO_MIGRATIONS_DIR` resolves against the caller's cwd, so a hive path given relatively from another directory falls through to the device rule and fails closed rather than silently mis-judging the set.",
    "`0000_survivor.sql` uses `uuidv7()`, so the set needs Postgres 18; on 16 or 17 it fails loudly in the first transaction (the runner rolls the file back and reports `migration failed`).",
    "The schema refuses a delivery status other than `waiting|delivered`, but trusts the writers with `attempts`; a negative count would be stored. The owner's contract asked for no bound, so none is enforced."
  ],
  "findings": [
    "The device set has foreign keys FROM non-survivor tables INTO survivor tables (`chat_messages.session_id → research_sessions`, and others); filtering only by target still emitted a constraint against a table the set never creates, which the first real run caught. The set now filters by owning table as well.",
    "The device's belief immutability lives in role grants plus SECURITY DEFINER functions, not in any trigger on `beliefs`; the hive set therefore keeps the functions and cannot keep the grants, so the hive's guard against forged closed belief history is the functions plus a single superuser session rather than table privileges.",
    "A `pg_dump --schema-only` comparison of all 42 survivor tables between the device database and a hive-built one differs in exactly two ways: the four removed foreign keys, and `inference_telemetry.served_by`."
  ],
  "scope_impact": [],
  "feedback": [
    "The EVIDENCE GATES ask for the run output under `.tmp/HIVE-001/`, but the sprint protocol sends evidence to the run's evidence root and `.tmp/` is never committed. Naming both locations would avoid splitting the proof.",
    "The WRITE-ALLOWED list names the two SQL files and the test but not the new directory `packages/platform/src/hive/`; creating a directory is unavoidable for a NEW file, so it may be worth noting that directories are implied."
  ]
}
```
