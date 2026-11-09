# MOVE-001 — `holo migrate inventory` tells the operator, before anything moves, what will move, what stays behind on purpose and what is still unknown

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Sequence: 4 · Wave: C
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** Before any copy, the operator has no way to see what the move will carry, what it leaves behind on purpose and what nobody knows yet. `./bin/holo migrate inventory` prints `unknown command: migrate` followed by the general help and exits 2 (observed 2026-11-04 at `fcf04b190`).

**Why it matters.** UC-MIGR-01 AC-1 and T-MIGR-001 ask for a plain inventory of what moves, what is left behind on purpose and what is still unknown, before anything moves; T-MIGR-001 fails on a missing bucket or jargon-only output. Gate steps 2 and 7 read it, and first contact (step 32) runs it on the operator's own Mac with nothing seeded.

**Current.** MOVE-010 provides the read-only reader of the old system (`openSource()`, `tableSizes()`) and the `holo migrate` group; MOVE-002 provides `checkBlobs()`; MOVE-011's `bundle.ts` holds `MOVING_TABLES` and `LEFT_ON_OLD_SYSTEM`. On the holocron host (read-only, 2026-11-04/05) the old system holds 1,886 documents, 1,869 sources, 11,895 passages, 0 attachments, 1,155 file objects totalling 503,549,928 bytes (their bytes are in the Docker volume `holocron-blobs`, mounted by no container), 72 share tokens (all live), 137 conversations, 1,171 chat messages and 164 citations; queue bookkeeping is about 114 GB of a 115 GB database.

**Desired.** `holo migrate inventory [--source …] [--blobs …] [--json]` prints a `source:` line and three headed sections in plain words, changes nothing anywhere, and exits 0; when the old system cannot be reached it says so in one line and exits 4.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Read only, through MOVE-010's `openSource()`, whose every statement runs inside a read-only transaction; the inventory never opens an archive.
- MUST: Take the content types that move, and the ones left on the old system with their reason, from MOVE-011's `bundle.ts` (`MOVING_TABLES`, `LEFT_ON_OLD_SYSTEM`), so the inventory, the export and the move verdict can never disagree; put every other source table in stays with a reason, and list an unclassified table under `What is still unknown` by name.
- MUST: Take the file-object line from MOVE-002's `checkBlobs()`, so an object whose bytes were not found is listed as unknown, never as moving.
- MUST: Print the first line `source: <where> (<when>)`: `source: ssh://holocron (the old system, read <UTC time>)`, `source: snapshot <absolute dir> (taken <UTC time>)`, or `source: postgres://<user>@<host>:<port>/<db> (read <UTC time>)`.
- MUST: Print all three headings every time; a heading with nothing under it prints `nothing`.
- NEVER: Print a withdrawn-link count: the old system's unshare erases the token (`packages/platform/src/mcp/executor.ts:1996-1999`), so `withdrawn share links` is listed under `What is still unknown` with that reason.
- NEVER: Print a table name on its own: every table name sits in parentheses beside a plain label, for example `attachments (document_assets)` (T-MIGR-001 fails on jargon-only output).
- NEVER: Print a password, a key or a whole share token: a `postgres://` source prints as `postgres://<user>@<host>:<port>/<db>`.
- NEVER: Write a row, a file or a directory on this Mac, on the old system or on any archive.
- STRICTLY: Human numbers carry thousands separators (`1,886`) and `--json` numbers are plain integers (`1886`); a size prints one human size and its exact bytes: `503.5 MB (503,549,928 bytes)`.
- STRICTLY: `--json` keys are snake_case: `source`, `read_at`, `will_move`, `stays_behind`, `unknown`, `changed`.
- STRICTLY: Exit 0 when the inventory was read; exit 4 when the old system cannot be reached, with MOVE-010's line starting `holo migrate: cannot reach the old system` and `Nothing was read.`

## SPECIFICATION

**Objective:** `holo migrate inventory` reads the old system (or a snapshot of it) and prints, in plain words, what will move, what stays behind on purpose and what is still unknown, changing nothing.

**Success state:** On the old system it prints `source: ssh://holocron (…)`, `What will move` (documents, sources, passages, attachments, file objects with their bytes check and exact byte size, share tokens with how many are live), `What stays behind on purpose` (queue bookkeeping about 114 GB, retired-workload tables, old search vectors, and chat history and citations because the new archive has no table for them yet), `What is still unknown` (withdrawn share links; which document each of the 1,155 file objects belongs to), then `Nothing was changed.`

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

### AC-1 — Before anything moves, the inventory names what moves, what stays and what is unknown, and changes nothing [PRIMARY]

**GIVEN** the fixture world (a throwaway Postgres 18 cluster built by `bin/holo db:migrate` and filled by the old system's own `bin/holo seed:e2e --reset --search-corpus`: 200 documents, three file objects with their bytes under `<run>/blobs`), with the bytes of `e2e-figure-b-1200x800.png` deleted from `<run>/blobs`  
**WHEN** the operator runs `bin/holo migrate inventory --source <fixture url> --blobs <run>/blobs`, then puts figure-b's bytes back and runs the same command again  
**THEN** the first run prints a first line starting `source: postgres://` with no password, `What will move` with `documents 200` and `file objects 3 — … bytes found for 2 of 3`, `What stays behind on purpose` naming `queue_jobs` and `subscription_content` with their sizes and chat history and citations with `the new archive has no table for them yet`, `What is still unknown` naming figure-b's file object with `no bytes found` and `withdrawn share links`, and `Nothing was changed.` with exit 0, while the fixture database's documents checksum is unchanged; the second run reads `bytes found for 3 of 3` and figure-b is no longer unknown

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-MIGR01-inventory-before-move` |
| Test file | `packages/platform/tests/integration/migrate/inventory.test.ts` |
| Test function | `FLOW-MIGR01-inventory-before-move` |
| Tier | `e2e` |
| Verification service | the real `bin/holo` CLI over a real throwaway Postgres 18 cluster filled by the old system's own seed CLI, with its real blob directory |
| Surface policy | `.spec/e2e-policy/migration-runner-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t "FLOW-MIGR01-inventory-before-move"` |
| Positive example | on the fixture world with figure-b's blob removed: `What will move` … `documents 200` … `file objects 3 — … bytes found for 2 of 3`; `What stays behind on purpose` … `chat history` … `the new archive has no table for them yet`; `What is still unknown` … `<figure-b id> "e2e-figure-b-1200x800.png" — no bytes found`; `Nothing was changed.`; exit 0 |
| RED input | today `bin/holo migrate inventory --source <fixture url> --blobs <run>/blobs` prints `unknown command: migrate` and the general help, and exits 2 |

SCENARIO_SUMMARY: On a 200-document fixture world with one file's bytes removed, the operator reads the three plain-word sections, the missing file named as unknown, and `Nothing was changed.`, and the database checksum is identical afterwards.

### AC-2 — The inventory reads the real old system on the holocron host

**GIVEN** the old system as it is on the host the operator's own `ssh holocron` reaches (production Postgres in `holocron-production-postgres-1`, the Docker volume `holocron-blobs`), with nothing seeded  
**WHEN** the operator runs `bin/holo migrate inventory` with no flags  
**THEN** it prints `source: ssh://holocron`, `documents` with a count of 1,825 or more, `file objects 1,155 — 503.5 MB (503,549,928 bytes)` with `bytes found for 1,155 of 1,155`, `queue bookkeeping` with a size of 79 GB or more naming `queue_jobs`, `0 attachments` and `withdrawn share links` under `What is still unknown`, and `Nothing was changed.`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/inventory.test.ts` |
| Test function | `MOVE-INVENTORY-OLD-SYSTEM` |
| Tier | `e2e` |
| Verification service | the real old system on the holocron host over real SSH: production Postgres read in a read-only transaction and the Docker volume `holocron-blobs` read-only |
| Surface policy | `.spec/e2e-policy/migration-runner-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t "MOVE-INVENTORY-OLD-SYSTEM"` |
| Positive example | `bin/holo migrate inventory` prints `source: ssh://holocron (the old system, read <UTC time>)`, `documents 1,886` or more, `file objects 1,155 — 503.5 MB (503,549,928 bytes); bytes found for 1,155 of 1,155`, `share tokens 72 (the public links in circulation; all 72 are live)`, `queue bookkeeping` with 79 GB or more, chat history and citations under `What stays behind on purpose`, and under `What is still unknown` `withdrawn share links` and `which document each of the 1,155 file objects belongs to — the old system links none of them to a document (0 attachments)` |
| RED input | today `bin/holo migrate inventory` prints `unknown command: migrate` and exits 2 |

SCENARIO_SUMMARY: Against the real old system over real SSH, read only, the operator reads at least 1,825 documents, every one of the 1,155 file objects' bytes found, the queue bookkeeping as staying behind, and the two real unknowns.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `bin/holo migrate inventory` prints `documents 200` under `What will move` when run against the fixture world. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t "FLOW-MIGR01-inventory-before-move"` |
| TC-2 | `bin/holo migrate inventory` names a file object under `What is still unknown` when that object's bytes are missing. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t "FLOW-MIGR01-inventory-before-move"` |
| TC-3 | The fixture database's documents checksum is unchanged when `bin/holo migrate inventory` has run. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t "FLOW-MIGR01-inventory-before-move"` |
| TC-4 | `bin/holo migrate inventory` names `queue bookkeeping` with 79 GB or more when run against the old system on the holocron host. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t "MOVE-INVENTORY-OLD-SYSTEM"` |
| TC-5 | `bin/holo migrate inventory` lists chat history and citations under `What stays behind on purpose` when run against the fixture world. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t "FLOW-MIGR01-inventory-before-move"` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/08-uc-migr.md :19-30 — UC-MIGR-01 and AC-1 wording
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :154-158 — T-MIGR-001: moves, stays and unknowns in plain words
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :12-35 — which tables are ported and which are dropped
- packages/platform/src/db/schema/documents.ts :31-80 — documents.share_token and is_public
- packages/platform/src/http/article.ts :30-50 — a live share is `share_token = ? AND is_public = true`
- packages/platform/src/db/schema/chat.ts :27-70 — conversations and chat_messages: chat history, left on the old system this sprint (owner question)

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/inventory.ts (NEW)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/migrate/inventory.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/migrate/source.ts and packages/platform/src/migrate/local-cluster.ts - MOVE-010's reader; used as it is
- packages/platform/src/migrate/blobs.ts - MOVE-002's blob check; used as it is
- packages/platform/src/migrate/bundle.ts - MOVE-011's two lists are the only place that says what moves
- packages/platform/src/cli/holo.ts - MOVE-010 hands `migrate` to the group
- packages/archive/** - the inventory never opens an archive

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01, CAP-SHAR-01
- **prd**: UC-MIGR-01 AC-1; T-MIGR-001; OBL-MIGR01-1; CAP-MIGR-01 (precondition gate); 03-data-schema.md (ported and dropped tables); J-MIGRATION-WATCH inventory leg
- **provide**: `holo migrate inventory [--source ssh://holocron|postgres://...|<snapshot dir>] [--blobs <dir>] [--json]`, exit 0 read / 4 cannot reach the old system, read only
- **provide**: the table-to-bucket map (moves / stays with reason) the snapshot reuses to choose what to copy
- **consume**: MOVE-010 `openSource()`, `tableSizes()` and the `holo migrate` group
- **consume**: MOVE-002 `checkBlobs()`
- **consume**: MOVE-011 `MOVING_TABLES` and `LEFT_ON_OLD_SYSTEM` in `bundle.ts`
- **boundary_contract**: writes nothing on the old system or on any archive
- **boundary_contract**: every table is in moves, stays or unknown; none is silently dropped
- **boundary_contract**: share tokens are counted as live (`is_public` true) and private (`is_public` false with a kept token); withdrawn links leave no token and are listed as unknown, never counted
- **boundary_contract**: `--json` keys are snake_case: `source`, `read_at`, `will_move`, `stays_behind`, `unknown`, `changed`

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md (T-MIGR-001)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (ported and dropped tables)
- frontend-designer wording, sections A and C (round `proposals/frontend-designer.part1.json`, adopted by the lead at fusion)

**Interaction notes**

- THE LINES. `What will move` (two-space indent, a plain gloss the first time a label appears): `documents 1,886`; `sources 1,869 (where each document came from)`; `passages 11,895 (the searchable pieces each document is cut into)`; `attachments 0 (links from a document to one of its files)`; `file objects 1,155 — 503.5 MB (503,549,928 bytes); bytes found for 1,155 of 1,155`; `share tokens 72 (the public links in circulation; all 72 are live)`, or `(70 live, 2 private)` when some are private with a kept token.
- `What stays behind on purpose`, each with a size and a why: `queue bookkeeping 114 GB — records of background jobs the old system ran; the new archive runs none of them (queue_jobs, queue_outbox, queue_effects, job_runs, queue_inbox)`; `retired workloads <n> GB — tables for features the new archive does not carry (<table names>)`; `old search vectors 11,895 — the new archive makes a fresh one for every passage, so none are copied`; `chat history 137 conversations, 1,171 chat messages — the new archive has no table for them yet; the old system keeps them and every snapshot holds a copy`; `citations 164 — ` with the same reason.
- `What is still unknown`, each saying what and why: `withdrawn share links — the old system keeps no record of a link once it is withdrawn, so how many were withdrawn before today cannot be counted`; `which document each of the 1,155 file objects belongs to — the old system links none of them to a document (0 attachments)`; a missing file: `<id> "<file name>" — no bytes found in <the places searched>`.
- THE LAST LINE is always `Nothing was changed.`; exit 0.
- `--source <snapshot dir>` (gate step 7) reads the snapshot's restored cluster through the same `openSource()` and prints `source: snapshot <absolute dir> (taken <the manifest's taken_at>)`. The shell expands `~` before the runner sees it, so every printed path is absolute.

**Pattern:**

```ts
// packages/platform/src/migrate/inventory.ts
import { LEFT_ON_OLD_SYSTEM, MOVING_TABLES } from './bundle';
export type Bucket = 'will_move' | 'stays_behind' | 'unknown';
export async function readInventory(source: Source, blobs: BlobCheck): Promise<Inventory> {
  const sizes = await source.tableSizes(); // every table: rows and pg_total_relation_size
  // MOVING_TABLES → will_move; LEFT_ON_OLD_SYSTEM → stays_behind with its reason;
  // STAYS (queue bookkeeping, retired workloads, old vectors) → stays_behind with its reason;
  // any other table → unknown, by name
}
// commands/migrate.ts registers `inventory`: print source line, three headings, `Nothing was changed.`
```

**Pattern source:** packages/platform/src/cli/commands/clients.ts (the `key: value` stdout voice and the one-line stderr refusal the migrate group copies)

**Anti-pattern:** A second hard-coded list of moving tables; copying `holo etl:reconcile`'s camelCase fields (`unexplainedVariance`, `fkOrphans`, holo.ts:1927-1940); counting withdrawn links; dropping an empty heading; reading through a read-write connection.

## AGENT INSTRUCTIONS (TDD Flow)

Read `source.ts`, `blobs.ts`, `bundle.ts` and `commands/migrate.ts` as MOVE-010, MOVE-002 and MOVE-011 left them. Write `packages/platform/tests/integration/migrate/inventory.test.ts` first with both tokens and capture the flow's RED with `run_flow.py --expect red`: it fails because `bin/holo migrate inventory` prints `unknown command: migrate`. Then write `inventory.ts` and register `inventory` in `commands/migrate.ts`, and turn both GREEN with the commands below. Never write `inventory.ts` before the RED is on disk. The old-system proof (AC-2) runs over the operator's real `ssh holocron`; it reads only.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED FLOW-MIGR01-inventory-before-move | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-04-watch-the-move-and-know-it-worked --flow FLOW-MIGR01-inventory-before-move --expect red` | exit non-zero: `bin/holo migrate inventory` prints `unknown command: migrate` | the tree as it stands before this task's code, with the test written |
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t "FLOW-MIGR01-inventory-before-move"` | exit 0 | on the fixture world with figure-b's blob removed: `What will move` … `documents 200` … `file objects 3 — … bytes found for 2 of 3`; `What stays behind on purpose` … `chat history` … `the new archive has no table for them yet`; `What is still unknown` … `<figure-b id> "e2e-figure-b-1200x800.png" — no bytes found`; `Nothing was changed.`; exit 0 |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t "MOVE-INVENTORY-OLD-SYSTEM"` | exit 0 | `bin/holo migrate inventory` prints `source: ssh://holocron (the old system, read <UTC time>)`, `documents 1,886` or more, `file objects 1,155 — 503.5 MB (503,549,928 bytes); bytes found for 1,155 of 1,155`, `share tokens 72 (the public links in circulation; all 72 are live)`, `queue bookkeeping` with 79 GB or more, chat history and citations under `What stays behind on purpose`, and under `What is still unknown` `withdrawn share links` and `which document each of the 1,155 file objects belongs to — the old system links none of them to a document (0 attachments)` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/inventory.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/inventory.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports no code from `packages/archive` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The migration runner on the operator CLI is the mastra lens's domain in this sprint, and this task is one read-only command composed from the source reader, the blob check and the moving-table lists.

## EVIDENCE GATES

- the flow's RED capture `.tmp/sprint-04-watch-the-move-and-know-it-worked/e2e-evidence/FLOW-MIGR01-inventory-before-move.red.log` and GREEN evidence `.tmp/sprint-04-watch-the-move-and-know-it-worked/e2e-evidence/FLOW-MIGR01-inventory-before-move.json`
- the AC-2 run's stdout from the real holocron host, holding no password, key or whole share token
- no stub, no mock, no skipped test and no fake success anywhere in the diff
- integration obligation `IO-FLOW-MIGR01-inventory-before-move` (post-integration, mandatory): The obligation passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t "FLOW-MIGR01-inventory-before-move"` exits 0 on the trunk, with the fixture world's inventory naming `documents 200`, the missing file as unknown, chat history and citations as staying behind, and `Nothing was changed.` Available after: MOVE-001, MOVE-002, MOVE-003, MOVE-010, MOVE-011.

## REVIEW CRITERIA

- The flow ran the real `bin/holo` CLI against a real throwaway Postgres 18 cluster filled by the old system's own seed CLI, and each negative control fails the stated way
- AC-2 ran against the real old system over real SSH, read only, and its output names at least 1,825 documents and `bytes found for 1,155 of 1,155`
- `inventory.ts` imports `MOVING_TABLES` and `LEFT_ON_OLD_SYSTEM` from `bundle.ts` and holds no second list of moving tables
- Every printed table name sits beside a plain label; no line reads `0 withdrawn`; all three headings print even when empty
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MOVE-010 (the read-only source reader, table sizes and the migrate group), MOVE-002 (the blob check that decides the file-object line), MOVE-011 (the moving-table and left-on-the-old-system lists in bundle.ts)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- lefthook.yml
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE-COMMON.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

OWNER QUESTION 6 ANSWERED 2026-11-05: chat history and citations stay on the old system this sprint (the plan as written) or move now. If the owner says move them, MOVE-011's `LEFT_ON_OLD_SYSTEM` empties and those lines move to `What will move` with no change to this task's code. Question 3, whether the runner may read the Docker volume `holocron-blobs` through a temporary read-only container: MOVE-002 reads the bytes that way, and AC-2's `bytes found for 1,155 of 1,155` depends on it.

WORDING RULING (frontend-designer sections A and C, adopted by the lead at fusion, 2026-11-04): the lines in DESIGN are the strings the tests assert and the gate steps print. `document links` is renamed `attachments` everywhere; the share-token line never claims a withdrawn count.

SHARE TOKENS (F7): the frozen gate sentence says 67; the old system held 72 on 2026-11-04, all live. The inventory prints the old system's own count; the gate sentence is not changed here (owner question 5).

FIXTURE COUNTS: the fixture world's chat history and citations come from the seed's standing fixtures; the flow asserts their lines by label and reason, not by a fixed count.

GATE STEPS: 2 and 7 act out FLOW-MIGR01-inventory-before-move; step 32 (first contact) runs `holo migrate inventory` on the operator's own Mac with nothing seeded and is bound by no flow.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "MOVE-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "fixture_world": {
   "description": "The old system's own data model, filled by the old system's own tools: a throwaway Postgres 18 cluster (initdb into the run directory, pg_ctl on a free loopback port, Homebrew pgvector) whose database `holocron_test_migrate_<run>` is built by `bin/holo db:migrate` and filled by `bin/holo seed:e2e --reset --search-corpus` with `HOLO_BLOB_ROOT=<run>/blobs` and `FLEET_URL` serving the Qwen3 1024-dimension `embed` role (the seed's own preflight refuses otherwise).",
   "seed_method": "cli",
   "records": [
    "exactly 200 documents (the seed's own live check pins the 200-document world)",
    "document 20 shares none of the words of the query `cost per token across providers`; document 18 holds the sentence `Batch size above 32 stops improving throughput on the smaller node`",
    "sources and passages for those documents, each passage carrying an old-system embedding from the fleet",
    "three committed PNG file objects (`e2e-chart-2400x1600.png`, `e2e-figure-a-1200x800.png`, `e2e-figure-b-1200x800.png`) with their bytes under `<run>/blobs/<aa>/<bb>/<sha256>` and their document links",
    "conversations, chat messages and citations from the seed's standing fixtures",
    "live share tokens on the public documents",
    "rows in retired-workload tables (`subscription_content`, `whats_new_reports`, `feed_items`) and empty queue bookkeeping tables (`queue_jobs`, `job_runs`)"
   ]
  },
  "old_system_host": {
   "description": "The real old system as it is, read only: the production Postgres in container `holocron-production-postgres-1` on the host reached as `ssh holocron`, and the Docker volume `holocron-blobs` on that host. Nothing is seeded; measured 2026-11-05: 1,886 documents, 11,895 passages, 1,155 file objects totalling 503,549,928 bytes, 72 share tokens (all live), 0 document links, queue bookkeeping about 114 GB, container `holocron-production-scheduler-1` writing about 32,000 job rows an hour.",
   "seed_method": "recorded_external",
   "records": [
    "documents 1,886 or more",
    "file objects 1,155 with byte total 503,549,928",
    "Docker volume `holocron-blobs` 503.5 MB, mounted by no container; the live server's `HOLO_BLOB_ROOT` mount is empty"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the fixture world (a throwaway Postgres 18 cluster built by `bin/holo db:migrate` and filled by the old system's own `bin/holo seed:e2e --reset --search-corpus`: 200 documents, three file objects with their bytes under `<run>/blobs`), with the bytes of `e2e-figure-b-1200x800.png` deleted from `<run>/blobs` WHEN the operator runs `bin/holo migrate inventory --source <fixture url> --blobs <run>/blobs`, then puts figure-b's bytes back and runs the same command again THEN the first run prints a first line starting `source: postgres://` with no password, `What will move` with `documents 200` and `file objects 3 — … bytes found for 2 of 3`, `What stays behind on purpose` naming `queue_jobs` and `subscription_content` with their sizes and chat history and citations with `the new archive has no table for them yet`, `What is still unknown` naming figure-b's file object with `no bytes found` and `withdrawn share links`, and `Nothing was changed.` with exit 0, while the fixture database's documents checksum is unchanged; the second run reads `bytes found for 3 of 3` and figure-b is no longer unknown",
   "flow_ref": "FLOW-MIGR01-inventory-before-move",
   "test_file": "packages/platform/tests/integration/migrate/inventory.test.ts",
   "test_function": "FLOW-MIGR01-inventory-before-move",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t \"FLOW-MIGR01-inventory-before-move\"",
   "positive_example": "on the fixture world with figure-b's blob removed: `What will move` … `documents 200` … `file objects 3 — … bytes found for 2 of 3`; `What stays behind on purpose` … `chat history` … `the new archive has no table for them yet`; `What is still unknown` … `<figure-b id> \"e2e-figure-b-1200x800.png\" — no bytes found`; `Nothing was changed.`; exit 0",
   "red_input": "today `bin/holo migrate inventory --source <fixture url> --blobs <run>/blobs` prints `unknown command: migrate` and the general help, and exits 2",
   "test_tier": "e2e",
   "verification_service": "the real `bin/holo` CLI over a real throwaway Postgres 18 cluster filled by the old system's own seed CLI, with its real blob directory",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/migration-runner-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real `bin/holo` CLI over a real throwaway Postgres 18 cluster filled by the old system's own seed CLI, with its real blob directory",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the inventory prints canned numbers, so it does not say `documents 200` for the 200-document world",
      "an object with no bytes is counted as moving, so `What is still unknown` stays empty after the blob is removed",
      "the stays section is omitted, so `queue_jobs` and `subscription_content` are never named",
      "the reader opens a read-write transaction and touches a row, so the documents checksum changes",
      "the inventory keeps its own list of moving tables, so it says chat history moves while the bundle and the move verdict leave it behind"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "db_query",
      "file_artifact"
     ],
     "examples": [
      "`What will move` ... `documents 200`",
      "`Nothing was changed.`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the operator can read, before any copy, every content type that will move with its count, every table left behind on purpose with its size and reason, and every item still unknown, and that reading it changes nothing",
     "examples": [
      "three headed sections built from source counts, table sizes and the blob check"
     ]
    },
    "cases": [
     {
      "start_ref": "fixture_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "record `select md5(string_agg(id::text || coalesce(updated_at::text,''), ',' order by id)) from documents` and the sorted listing of `<run>/blobs`",
        "delete the blob file of `e2e-figure-b-1200x800.png` from `<run>/blobs`",
        "`bin/holo migrate inventory --source <fixture url> --blobs <run>/blobs`",
        "read the documents checksum and the blob listing again"
       ]
      },
      "end_state": {
       "must_observe": [
        "a first line starting `source: postgres://` that holds no password",
        "a `What will move` section with `documents 200`",
        "`file objects 3` with `bytes found for 2 of 3`",
        "a `What stays behind on purpose` section naming `queue_jobs` and `subscription_content` with their sizes, and `chat history` and `citations` with `the new archive has no table for them yet`",
        "a `What is still unknown` section naming figure-b's file object id with `no bytes found`, and `withdrawn share links`",
        "the line `Nothing was changed.` and exit code 0",
        "the documents `md5` checksum identical before and after, and the `<run>/blobs` listing identical except the 1 file the test deleted"
       ],
       "must_not_observe": [
        "`documents 0`",
        "an empty `What is still unknown` section",
        "`0 withdrawn`",
        "`chat history` or `citations` under `What will move`",
        "`unknown command: migrate`",
        "any row added, changed or deleted in the fixture database"
       ]
      }
     },
     {
      "start_ref": "fixture_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "put figure-b's bytes back from `packages/platform/src/db/fixtures/e2e-figure-b-1200x800.png` at their content-addressed path",
        "`bin/holo migrate inventory --source <fixture url> --blobs <run>/blobs`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`bytes found for 3 of 3`",
        "`What is still unknown` without figure-b's id"
       ],
       "must_not_observe": [
        "`no bytes found`",
        "`bytes found for 2 of 3`"
       ]
      }
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the old system as it is on the host the operator's own `ssh holocron` reaches (production Postgres in `holocron-production-postgres-1`, the Docker volume `holocron-blobs`), with nothing seeded WHEN the operator runs `bin/holo migrate inventory` with no flags THEN it prints `source: ssh://holocron`, `documents` with a count of 1,825 or more, `file objects 1,155 — 503.5 MB (503,549,928 bytes)` with `bytes found for 1,155 of 1,155`, `queue bookkeeping` with a size of 79 GB or more naming `queue_jobs`, `0 attachments` and `withdrawn share links` under `What is still unknown`, and `Nothing was changed.`",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/inventory.test.ts",
   "test_function": "MOVE-INVENTORY-OLD-SYSTEM",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t \"MOVE-INVENTORY-OLD-SYSTEM\"",
   "positive_example": "`bin/holo migrate inventory` prints `source: ssh://holocron (the old system, read <UTC time>)`, `documents 1,886` or more, `file objects 1,155 — 503.5 MB (503,549,928 bytes); bytes found for 1,155 of 1,155`, `share tokens 72 (the public links in circulation; all 72 are live)`, `queue bookkeeping` with 79 GB or more, chat history and citations under `What stays behind on purpose`, and under `What is still unknown` `withdrawn share links` and `which document each of the 1,155 file objects belongs to — the old system links none of them to a document (0 attachments)`",
   "red_input": "today `bin/holo migrate inventory` prints `unknown command: migrate` and exits 2",
   "test_tier": "e2e",
   "verification_service": "the real old system on the holocron host over real SSH: production Postgres read in a read-only transaction and the Docker volume `holocron-blobs` read-only",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/migration-runner-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real old system on the holocron host over real SSH: production Postgres read in a read-only transaction and the Docker volume `holocron-blobs` read-only",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the inventory reads the fixture or a stub instead of the host, so documents is not 1,825 or more",
      "the stays section omits the queue bookkeeping, so no GB figure for `queue_jobs` is printed",
      "the attachments unknown is dropped, so `0 attachments` is not named",
      "the share-token line claims a withdrawn count, so `0 withdrawn` is printed for links the old system kept no record of"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "`file objects 1,155 — 503.5 MB (503,549,928 bytes); bytes found for 1,155 of 1,155`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the inventory reads the real old system and names its real moves, stays and unknowns",
     "examples": [
      "the same three sections printed from the holocron host"
     ]
    },
    "cases": [
     {
      "start_ref": "old_system_host",
      "action": {
       "actor": "cli_user",
       "steps": [
        "`bin/holo migrate inventory`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`source: ssh://holocron`",
        "`documents` with a count of 1,825 or more",
        "`file objects 1,155 — 503.5 MB (503,549,928 bytes)` with `bytes found for 1,155 of 1,155`",
        "`queue bookkeeping` with a size of 79 GB or more naming `queue_jobs`",
        "`0 attachments` and `withdrawn share links` under `What is still unknown`",
        "`Nothing was changed.`"
       ],
       "must_not_observe": [
        "`documents 0`",
        "`bytes found for 0 of 1,155`",
        "`0 withdrawn`",
        "`unknown command: migrate`"
       ]
      }
     }
    ],
    "primary": false
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "`bin/holo migrate inventory` prints `documents 200` under `What will move` when run against the fixture world.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t \"FLOW-MIGR01-inventory-before-move\"",
   "positive_example": "the 200-document fixture world reads `documents 200` under `What will move`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`bin/holo migrate inventory` names a file object under `What is still unknown` when that object's bytes are missing.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t \"FLOW-MIGR01-inventory-before-move\"",
   "positive_example": "with figure-b's bytes deleted: `<figure-b id> \"e2e-figure-b-1200x800.png\" — no bytes found` under `What is still unknown`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The fixture database's documents checksum is unchanged when `bin/holo migrate inventory` has run.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t \"FLOW-MIGR01-inventory-before-move\"",
   "positive_example": "the `md5(string_agg(id || updated_at))` of `documents` read before and after the run is the same value"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`bin/holo migrate inventory` names `queue bookkeeping` with 79 GB or more when run against the old system on the holocron host.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t \"MOVE-INVENTORY-OLD-SYSTEM\"",
   "positive_example": "on the holocron host: `queue bookkeeping 114 GB — records of background jobs the old system ran; the new archive runs none of them (queue_jobs, queue_outbox, queue_effects, job_runs, queue_inbox)`"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`bin/holo migrate inventory` lists chat history and citations under `What stays behind on purpose` when run against the fixture world.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t \"FLOW-MIGR01-inventory-before-move\"",
   "positive_example": "`chat history <c> conversations, <m> chat messages — the new archive has no table for them yet; the old system keeps them and every snapshot holds a copy` under `What stays behind on purpose`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/migrate/inventory.ts (NEW)",
   "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
   "packages/platform/tests/integration/migrate/inventory.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/platform/src/migrate/source.ts and packages/platform/src/migrate/local-cluster.ts - MOVE-010's reader; used as it is",
   "packages/platform/src/migrate/blobs.ts - MOVE-002's blob check; used as it is",
   "packages/platform/src/migrate/bundle.ts - MOVE-011's two lists are the only place that says what moves",
   "packages/platform/src/cli/holo.ts - MOVE-010 hands `migrate` to the group",
   "packages/archive/** - the inventory never opens an archive"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": [
  {
   "id": "IO-FLOW-MIGR01-inventory-before-move",
   "owner_task_id": "MOVE-001",
   "flow_ref": "FLOW-MIGR01-inventory-before-move",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t \"FLOW-MIGR01-inventory-before-move\"` exits 0 on the trunk, with the fixture world's inventory naming `documents 200`, the missing file as unknown, chat history and citations as staying behind, and `Nothing was changed.`",
   "available_after": [
    "MOVE-001",
    "MOVE-002",
    "MOVE-003",
    "MOVE-010",
    "MOVE-011"
   ],
   "required_by": [],
   "recheck_on": [],
   "recheck_paths": [
    "packages/platform/src/migrate/inventory.ts",
    "packages/platform/src/cli/commands/migrate.ts",
    "packages/platform/tests/integration/migrate/inventory.test.ts",
    "packages/platform/src/migrate/source.ts",
    "packages/platform/src/migrate/blobs.ts",
    "packages/platform/src/migrate/bundle.ts"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "MOVE-001",
     "flow_ref": "FLOW-MIGR01-inventory-before-move",
     "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/inventory.test.ts -t \"FLOW-MIGR01-inventory-before-move\""
    }
   ]
  }
 ]
}
-->

## Handoff

```json
{
  "task": "MOVE-001",
  "commit_sha": "890119fbce1e6b657b0db59cd99ce31d3e37f8b8",
  "done": "The locked flow's declared artifact now exists: FLOW-MIGR01-inventory-before-move declares `.tmp/sprint-04-watch-the-move-and-know-it-worked/e2e-evidence/FLOW-MIGR01-inventory-before-move.json`, and `run_flow.py` decides `artifact_fresh` by fingerprinting that path before and after `run_cmd`. The flow test wrote nothing there, so every playback read fresh=false however green it was. The test now records exactly what it read off the operator's stdout — the `source:` line, the three headings with the number of lines under each, the labelled counts (documents 200, sources 200, passages 220, attachments 6, file objects 3, bytes found 2 of 3, share tokens 19, old search vectors 220), the three sections verbatim, the `Nothing was changed.` line and the second run's `3 of 3` — and writes that JSON to the declared path as its last act, after every assertion, so a run that failed leaves no artifact behind. No assertion was touched. The RED was then captured with `run_flow.py --expect red` on the pre-task tree (the two files this task wrote reverted to their state before `983ae20ef`: no `inventoryCommand` registration, no `migrate/inventory.ts`) while the committed test stayed in place — a genuine failing playback of the same command (`exit=1`, `unknown subcommand 'inventory'`, `expected 2 to be +0`), not an infra death. Green at the commit with a clean tree reads `exit=0 artifact_fresh=True surface_ok=True coldboot_ok=True red_proof_ok=True → PASS`, and a second back-to-back run reads the same, so freshness is not a one-shot size change.",
  "deviations": [
    "RED was captured in this worktree by transiently reverting the two files MOVE-001 wrote to their pre-task state (`git checkout 983ae20ef^ -- packages/platform/src/cli/commands/migrate.ts`, `rm packages/platform/src/migrate/inventory.ts`), then restoring with `git checkout HEAD --` under a shell trap; `git status --short` was empty afterwards and the restore reported 0 differing paths. This was chosen over a scratch `git archive` tree because the lane needs the real throwaway Postgres 18 cluster, the fleet `embed` role and this worktree's node_modules, and a scratch copy would have to reproduce all three. `run_flow.py` wrote the proof itself — no hand-written receipt.",
    "The red proof header records `head=e57974754…+dirty`, because during the capture the two reverted files differed from HEAD. That marker is the honest record of a pre-task tree; `check_red_proof` validates the header's expect/cmd_sha and the non-zero trailer, all of which hold.",
    "Also captured, in the same reverted tree, a plain-vitest RED for the AC-2 lane (`-t MOVE-INVENTORY-OLD-SYSTEM`) and for the AC-1/TC lane, so each id has its own red evidence file rather than sharing the flow capture."
  ],
  "concerns": [
    "The old system's own numbers moved since the task file was written: AC-2 now reads 1,887 documents and 125.4 GB of queue bookkeeping (1,886 / 114 GB measured 2026-11-05), and the host keeps writing ~32,000 job rows an hour. The lane's thresholds (≥1,825 documents, ≥79 GB) absorb that; the prose examples in the task file and the gate sentence do not.",
    "`run_flow.py` replaces the test-written artifact with its receipt on every green run, so the observation the test made is only durable because it is preserved separately (evidence/implementer-cycle-3/green/flow-artifact.written-by-the-test.json, sha256 cba4bd348ab6fcf4396da27503b4aa5d96652decaae52687e14da8649cb7d001).",
    "`pnpm typecheck:tests` fails repo-wide on packages/platform/src/hive/fleet-router.ts:328 (ImportMeta.main). Proven pre-existing: the same single error at HEAD with this change stashed. The task's named gate, `pnpm typecheck`, exits 0."
  ],
  "findings": [
    "run_flow's freshness test is a posix fingerprint (dev, inode, size, mtime_ns, ctime_ns), so a test that rewrites an unchanged artifact would still read fresh — but a test that writes nothing can never read fresh. The gate therefore enforces 'the playback wrote its evidence', not 'the evidence changed', which is the weaker contract.",
    "Both governed lints re-verified after the change: surface_ok=true and coldboot_ok=true (the coldboot policy forbids `writeFileSync(…manifest.json`, so the artifact deliberately goes to `.tmp/…/e2e-evidence/FLOW-….json`).",
    "`bin/holo` resolves its root from its own path and falls back to the primary checkout's platform node_modules only when the worktree lacks them, which is why the same lane runs unchanged inside a linked worktree."
  ],
  "scope_impact": [
    {
      "target": "MOVE-001",
      "found": "The flow test wrote no artifact at its declared path, so run_flow's before/after fingerprint was identical and every playback reported artifact_fresh=false at any head.",
      "change": "packages/platform/tests/integration/migrate/inventory.test.ts now builds a FlowObservation from the stdout it already asserts on (`sectionLines`, `printedCounts`, the three headings, the promise, the second run's byte check) and writes it to FLOW_ARTIFACT as its final act; run_flow green at e57974754 reads artifact_fresh=True, twice consecutively."
    },
    {
      "target": "GATE:FLOW-MIGR01-inventory-before-move",
      "found": "red_proof_ok=false — 'no red-before-green proof (an always-green test proves nothing)': the two earlier RED captures were plain vitest logs, not run_flow captures bound to the flow's cmd_sha.",
      "change": "`run_flow.py --expect red` produced a capture of this flow's exact run_cmd (cmd_sha af77731a…) at the declared `.red.log` path and in the evidence store; the green run now reads red_proof_ok=True with an empty reason."
    }
  ],
  "feedback": [
    "For the next maintenance pass on the gate tooling: let a lane discover its declared artifact path from the environment (run_flow already knows `fl['artifact']`) instead of hard-coding the sprint id in the test — a renamed sprint would silently break freshness again.",
    "The task file's RED input sentence ('prints `unknown command: migrate`') is now stale relative to MOVE-010's group; the ladder still fails the same way (exit 2, command absent), but a planner reading it could conclude the RED was fabricated."
  ]
}
```
