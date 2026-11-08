# MOVE-002 — The runner finds every file object's bytes on the old system and checks each one's size and sha256

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Sequence: 4 · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** The old system's 1,155 file objects (503,549,928 bytes) are not where the live server looks: its `HOLO_BLOB_ROOT` mount `/var/lib/holocron/blobs` is an empty release-tree directory, while the Docker volume `holocron-blobs`, mounted by no container, holds 503.5 MB, the exact byte total of `file_objects` (read-only probes, 2026-11-05). Nothing checks that each object's bytes exist and match its row.

**Why it matters.** Risk 1 and the migration rehearsal gates require a checksummed inventory of every object's bytes before anything is copied: an unlocated object must stop the move by name, never be migrated around. MOVE-001 prints its file-object line from this check and MOVE-004 copies only bytes this check found.

**Current.** `bin/holo migrate blobs` prints `unknown command: migrate`. `BlobStore` lays bytes out as `<aa>/<bb>/<sha256>` under `HOLO_BLOB_ROOT` (packages/platform/src/blob/store.ts:39-60); `file_objects` holds `content_hash`, `byte_size` and `storage_path` (packages/platform/src/db/schema/media.ts:18-36).

**Desired.** `holo migrate blobs` searches the places the old system keeps bytes, hashes every object where its bytes sit (on the host for `ssh://`), names where they were found and which object is missing or altered, and writes nothing.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Check every object's sha256, never a sample (risk 1, migration rehearsal gates).
- MUST: Compute the sha256 on the holocron host (`sha256sum` inside a throwaway container that mounts `holocron-blobs` read-only, from an image already on the host) so the check moves no bytes; NEVER pull an image.
- MUST: Write nothing: no file in the blob store, no row in the database.
- MUST: Report an unlocated object as unknown; NEVER skip it and report the rest as complete.
- STRICTLY: Exit codes (lead ruling F2): 0 every object found and matching; 1 an object missing or altered, named by id; 4 the old system cannot be reached.
- STRICTLY: The human summary line ends `every sha256 matches (503.5 MB)` on the old system, because gate step 1 matches that text; the exact byte count may print on its own line, never inside those parentheses.
- STRICTLY: `--json` keys are snake_case (lead ruling F2): per object `id`, `byte_size`, `sha256`, `found`, `matches`, and `found_in` for the place the bytes were found.

## SPECIFICATION

**Objective:** `holo migrate blobs` finds where the old system keeps each file object's bytes and checks every object's byte size and sha256 against its `file_objects` row, writing nothing.

**Success state:** On the old system it prints `1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)`, names the Docker volume `holocron-blobs` as where they were found and the live server's blob mount as empty; a missing or altered object is named by id and the command exits 1.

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

### AC-1 — Every file object's bytes are found and checked by size and sha256, and a missing or altered one is named [PRIMARY]

**GIVEN** the fixture world (`fixture_world`): three committed PNG file objects with their bytes under `<run>/blobs/<aa>/<bb>/<sha256>`  
**WHEN** the operator runs `bin/holo migrate blobs --source <fixture url> --blobs <run>/blobs`; then the test deletes the blob file of `e2e-figure-b-1200x800.png`, overwrites the first 5 bytes of `e2e-figure-a-1200x800.png`'s blob file, and runs the same command again  
**THEN** the first run prints `3 file objects: bytes found for 3 of 3, every sha256 matches` and exits 0; the second prints `bytes found for 2 of 3`, a line naming figure-b's file object id with `no bytes found` and a line naming figure-a's with `sha256 does not match`, prints no `every sha256 matches`, and exits 1

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/blobs.test.ts` |
| Test function | `MOVE-BLOBS-CHECKSUM` |
| Tier | `e2e` |
| Verification service | the real `bin/holo` CLI over a real throwaway Postgres 18 cluster filled by the old system's seed CLI, with its real blob directory |
| Surface policy | `.spec/e2e-policy/migration-runner-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t "MOVE-BLOBS-CHECKSUM"` |
| Positive example | on the fixture world it prints `3 file objects: bytes found for 3 of 3, every sha256 matches` and exits 0 |
| RED input | today `bin/holo migrate blobs --source <fixture url> --blobs <run>/blobs` prints `unknown command: migrate` and exits 2 |

SCENARIO_SUMMARY: The real CLI checks the fixture world's three blobs by size and sha256, then names the one the test deleted and the one it altered, and exits 1 instead of 0.

### AC-2 — On the old system the bytes of all 1,155 file objects are found in the Docker volume and checked on the host

**GIVEN** the old system as it is (`old_system_host`): 1,155 file objects totalling 503,549,928 bytes, the Docker volume `holocron-blobs` mounted by no container, and the live server's empty blob mount  
**WHEN** the operator runs `bin/holo migrate blobs`  
**THEN** it prints `1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)`, `found in: Docker volume holocron-blobs on holocron`, and the live server's mount `/var/lib/holocron/blobs` with `0 of 1,155`, and never `bytes found for 0 of 1,155`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/blobs.test.ts` |
| Test function | `MOVE-BLOBS-OLD-SYSTEM` |
| Tier | `e2e` |
| Verification service | the real old system on the holocron host over real SSH: production Postgres (read only) and the Docker volume `holocron-blobs` mounted read-only in a throwaway container |
| Surface policy | `.spec/e2e-policy/migration-runner-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t "MOVE-BLOBS-OLD-SYSTEM"` |
| Positive example | `bin/holo migrate blobs` prints `1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)` and `found in: Docker volume holocron-blobs on holocron` |
| RED input | today the live server's `HOLO_BLOB_ROOT` mount `/var/lib/holocron/blobs` holds 0 files, so reading it finds 0 of 1,155, and `bin/holo migrate blobs` prints `unknown command: migrate` |

SCENARIO_SUMMARY: Against the real holocron host, the runner hashes every object's bytes inside a read-only throwaway container and reports all 1,155 found in the Docker volume, the empty live mount beside it.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | `bin/holo migrate blobs` exits 0 with `bytes found for 3 of 3, every sha256 matches` when the fixture world's three blobs are intact. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t "MOVE-BLOBS-CHECKSUM"` | `3 file objects: bytes found for 3 of 3, every sha256 matches` and exit code 0 |
| TC-2 | `bin/holo migrate blobs` exits 1 naming the altered object's id when one blob's bytes are changed. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t "MOVE-BLOBS-CHECKSUM"` | figure-a's file object id with `sha256 does not match` after its first 5 bytes are overwritten, and exit code 1 |
| TC-3 | `bin/holo migrate blobs` reports `bytes found for 1,155 of 1,155` when run against the old system on the holocron host. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t "MOVE-BLOBS-OLD-SYSTEM"` | `1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)` |
| TC-4 | `bin/holo migrate blobs` names figure-b's file object id with `no bytes found` when figure-b's blob file is deleted. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t "MOVE-BLOBS-CHECKSUM"` | a line holding figure-b's file object id and `no bytes found`, and `bytes found for 2 of 3` |
| TC-5 | `bin/holo migrate blobs` reports the live server's blob mount `/var/lib/holocron/blobs` with `0 of 1,155` when run against the old system. | AC-2 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t "MOVE-BLOBS-OLD-SYSTEM"` | `also searched: /var/lib/holocron/blobs — 0 of 1,155` |

## READING LIST (canonical pattern first)

- `packages/platform/src/blob/store.ts` :39-60 - content-addressed layout `<aa>/<bb>/<sha256>` and the `HOLO_BLOB_ROOT` default
- `packages/platform/src/db/schema/media.ts` :18-36 - file_objects: content_hash, byte_size, storage_path
- `packages/platform/src/blob/verify.ts` :1-60 - an existing sha256 verify over the blob store
- `packages/platform/src/db/seed-e2e.ts` :1395-1450 - the seed puts three PNGs through BlobStore into HOLO_BLOB_ROOT
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md` :12-24 - risk 1: locate the bytes, checksummed inventory, abort never migrate around

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/blobs.ts (NEW)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/migrate/blobs.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/blob/** - read as the layout and the sha256 helper, never changed
- packages/platform/src/migrate/source.ts, local-cluster.ts, snapshot-layout.ts - MOVE-010's; this task calls them
- packages/platform/src/cli/holo.ts - MOVE-010's hand-off is the only change there
- packages/archive/** and packages/web/**

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01
- **prd**: UC-MIGR-01 AC-1
- **prd**: T-MIGR-001
- **prd**: CAP-MIGR-01 (precondition gate)
- **prd**: risk 1
- **prd**: 00-planning-defaults.md Still open: blob discovery
- **provide**: `checkBlobs(source, {blobs?})` → per-object {id, byte_size, sha256, found, matches} plus where the bytes were found; `holo migrate blobs [--source ...] [--blobs <dir>] [--json]`
- **provide**: `streamBlobs(source, ids)` used by the snapshot to copy bytes it has checked
- **consume**: MOVE-010 `openSource()` and the `holo migrate` group
- **consume**: the Docker volume `holocron-blobs` on the holocron host (found 2026-11-05: 503.5 MB, the exact byte total of `file_objects.byte_size`)
- **boundary_contract**: reads only: no write to the blob store or the database
- **boundary_contract**: the throwaway container mounts the volume `:ro` and is removed (`--rm`)
- **boundary_contract**: no image is pulled onto the holocron host

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risk 1: locate the bytes, checksummed inventory, abort, never migrate around)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Still open: blob discovery)
- packages/platform/src/blob/store.ts (the content-addressed layout)

**Interaction notes**

- ORDER: write `blobs.test.ts` and keep its RED (`unknown command: migrate`); write `blobs.ts` with the local `--blobs <dir>` form; register `blobs` in `commands/migrate.ts`; then the `ssh://` form.
- NO WRITES: `BlobStore`'s constructor creates its root directory (packages/platform/src/blob/store.ts:50-53). Build each path with the same `<aa>/<bb>/<sha256>` rule (store.ts:43-45) and read it, without constructing a `BlobStore`, because a check must create nothing.
- ON THE HOST: `ssh holocron 'export PATH=/usr/local/bin:$PATH; docker run --rm -i --pull=never -v holocron-blobs:/blobs:ro <image> sh -s'` with the script on stdin (`find /blobs -type f -exec sha256sum {} +` then `find /blobs -type f -exec stat -c '%s %n' {} +`) hashes and sizes every file without moving a byte, and no script text passes through two shells' quoting. Pick `<image>` from `docker image ls` on the host (one already there, for example the database container's); `--pull=never` makes a missing image a refusal instead of a download. Join the listing to each `file_objects` row by `content_hash`.
- DISCOVERY for `ssh://` sources searches two places and reports both: the live server's `HOLO_BLOB_ROOT` mount `/var/lib/holocron/blobs` (empty on 2026-11-05) and the Docker volume `holocron-blobs`. `found in:` names the place that held the bytes (`found in: Docker volume holocron-blobs on holocron`), and every other place searched prints on its own line with its count, for example `also searched: /var/lib/holocron/blobs — 0 of 1,155` (frontend-designer D).
- A missing object prints `<id> "<file name>" — no bytes found in <places searched>`; an altered one prints `<id> "<file name>" — sha256 does not match (expected <first 12>…, found <first 12>…)`. Both are counted, never skipped, and the summary reads `bytes found for <a> of <n>` from the checked rows.
- `streamBlobs(source, ids)` is for MOVE-004: for `ssh://` it streams the checked files as one `tar` stream out of the same read-only throwaway container; `blobs` itself never calls it.
- The fixture world's bytes sit under `<run>/blobs` because `buildFixtureWorld` seeds with `HOLO_BLOB_ROOT=<run>/blobs` (MOVE-010); the seed puts its three PNGs through `BlobStore` (packages/platform/src/db/seed-e2e.ts:1395-1450).
- The surface policy `.spec/e2e-policy/migration-runner-surface.json` needs the test to run `bin/holo` and to read `bytes found for`; it bans `vi.mock(`, `.skip(` and SQL inserts into content tables. Deleting and altering a blob file are actions under test, not seeds.

**Pattern:**

```ts
// packages/platform/src/migrate/blobs.ts, the local form; the ssh:// form gets the same {hash, size} rows from sha256sum on the host
const path = join(blobs, row.content_hash.slice(0, 2), row.content_hash.slice(2, 4), row.content_hash);
const bytes = existsSync(path) ? readFileSync(path) : null;
const found = bytes !== null;
const matches = found && bytes.length === row.byte_size && sha256Hex(bytes) === row.content_hash;
```

**Pattern source:** packages/platform/src/blob/store.ts:39-60 (layout); packages/platform/src/blob/utils.ts:4 (`sha256Hex`); packages/platform/src/blob/verify.ts:1-60 (an existing sha256 verify over the blob store)

**Anti-pattern:** Comparing byte sizes only; hashing a sample; skipping an unlocated object and reporting the rest as complete; constructing `BlobStore` (it creates a directory); pulling an image or mounting the volume read-write; copying 503.5 MB to the laptop to hash it; a summary line built from a constant.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC, write the failing case in `blobs.test.ts` FIRST and capture RED under `.tmp/MOVE-002/cycle-1/red/` (`unknown command: migrate`, exit 2), then build `blobs.ts`, register `blobs`, and run until GREEN under `.tmp/MOVE-002/cycle-1/green/`. AC-2 runs a read-only throwaway container on the production host: do not run it before the owner answers question 3, and stop and report if the host has no image to run it from.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t "MOVE-BLOBS-CHECKSUM"` | exit 0: `bytes found for 3 of 3, every sha256 matches` and exit 0 on the intact world; `bytes found for 2 of 3`, figure-b `no bytes found`, figure-a `sha256 does not match` and exit 1 after the test's two changes | on the fixture world it prints `3 file objects: bytes found for 3 of 3, every sha256 matches` and exits 0 |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t "MOVE-BLOBS-OLD-SYSTEM"` | exit 0: `bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)`, `found in: Docker volume holocron-blobs on holocron`, and `/var/lib/holocron/blobs` with `0 of 1,155` | `bin/holo migrate blobs` prints `1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)` and `found in: Docker volume holocron-blobs on holocron` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/blobs.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/blobs.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports no code from `packages/archive` exits 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the paths listed under WRITE-ALLOWED changed |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: Locating and checksumming the old system's file bytes is a step of the migration runner the mastra implementer owns this sprint; it builds on MOVE-010's reader and group.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/MOVE-002/cycle-N/`
- the GREEN log of AC-2 holds the 1,155-of-1,155 line and the `found in:` line
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- every `file_objects` row is counted in the summary; none is skipped
- the comparison checks both byte size and sha256 of every object
- the throwaway container runs with `--rm`, `--pull=never` and a `:ro` mount, and nothing else touches the host
- nothing is written: no directory is created under `--blobs`, and no row changes
- the summary comes from the checked rows, never a constant
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MOVE-010 (the read-only source reader and the migrate group it registers in)
- **Blocks:** MOVE-001, MOVE-004

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

- Open owner question this task waits on (open; the run asks it before START): question 3, whether the runner may read the file bytes from the Docker volume `holocron-blobs` through a temporary read-only container (`docker run --rm -v holocron-blobs:/blobs:ro <an image already on the host>`), which pulls nothing and writes nothing. AC-2 and gate step 1 run that container.
- Gate steps that exercise this task: 1 (the blob check), 2 and 32 (the inventory's file-object line, `bytes found for 1,155 of 1,155`), and 6 (the snapshot copies through `streamBlobs`).
- frontend-designer D proposed `(503.5 MB, 503,549,928 bytes)` in the summary line; gate step 1 matches `every sha256 matches (503.5 MB)`, so the exact bytes go on their own line if printed. Its proposed `byteSize` JSON key was not adopted: the lead fixed snake_case for every `holo migrate --json` document (F2).
- The old system links none of its 1,155 file objects to a document (0 attachments); which document each belongs to is MOVE-001's `What is still unknown` line, not this check's.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "MOVE-002", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"fixture_world": {"description": "The old system's own data model, filled by the old system's own tools: a throwaway Postgres 18 cluster (initdb into the run directory, pg_ctl on a free loopback port, Homebrew pgvector) whose database `holocron_test_migrate_<run>` is built by `bin/holo db:migrate` and filled by `bin/holo seed:e2e --reset --search-corpus` with `HOLO_BLOB_ROOT=<run>/blobs` and `FLEET_URL` serving the Qwen3 1024-dimension `embed` role (the seed's own preflight refuses otherwise).", "seed_method": "cli", "records": ["exactly 200 documents (the seed's own live check pins the 200-document world)", "document 20 shares none of the words of the query `cost per token across providers`; document 18 holds the sentence `Batch size above 32 stops improving throughput on the smaller node`", "sources and passages for those documents, each passage carrying an old-system embedding from the fleet", "three committed PNG file objects (`e2e-chart-2400x1600.png`, `e2e-figure-a-1200x800.png`, `e2e-figure-b-1200x800.png`) with their bytes under `<run>/blobs/<aa>/<bb>/<sha256>` and their document links", "conversations, chat messages and citations from the seed's standing fixtures", "live share tokens on the public documents", "rows in retired-workload tables (`subscription_content`, `whats_new_reports`, `feed_items`) and empty queue bookkeeping tables (`queue_jobs`, `job_runs`)"]}, "old_system_host": {"description": "The real old system as it is, read only: the production Postgres in container `holocron-production-postgres-1` on the host reached as `ssh holocron`, and the Docker volume `holocron-blobs` on that host. Nothing is seeded; measured 2026-11-05: 1,886 documents, 11,895 passages, 1,155 file objects totalling 503,549,928 bytes, 72 share tokens (all live), 0 document links, queue bookkeeping about 114 GB, container `holocron-production-scheduler-1` writing about 32,000 job rows an hour.", "seed_method": "recorded_external", "records": ["documents 1,886 or more", "file objects 1,155 with byte total 503,549,928", "Docker volume `holocron-blobs` 503.5 MB, mounted by no container; the live server's `HOLO_BLOB_ROOT` mount is empty"]}}, "guardrails": {"write_allowed": ["packages/platform/src/migrate/blobs.ts (NEW)", "packages/platform/src/cli/commands/migrate.ts (MODIFY)", "packages/platform/tests/integration/migrate/blobs.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/blob/** - read as the layout and the sha256 helper, never changed", "packages/platform/src/migrate/source.ts, local-cluster.ts, snapshot-layout.ts - MOVE-010's; this task calls them", "packages/platform/src/cli/holo.ts - MOVE-010's hand-off is the only change there", "packages/archive/** and packages/web/**"]}, "exclusive_resources": [], "verification_gates": [{"gate": "GREEN AC-1", "phase": "task", "owner_task_id": "MOVE-002", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t \"MOVE-BLOBS-CHECKSUM\"", "expected": "exit 0: `bytes found for 3 of 3, every sha256 matches` and exit 0 on the intact world; `bytes found for 2 of 3`, figure-b `no bytes found`, figure-a `sha256 does not match` and exit 1 after the test's two changes", "positive_example": "on the fixture world it prints `3 file objects: bytes found for 3 of 3, every sha256 matches` and exits 0"}, {"gate": "GREEN AC-2", "phase": "task", "owner_task_id": "MOVE-002", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t \"MOVE-BLOBS-OLD-SYSTEM\"", "expected": "exit 0: `bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)`, `found in: Docker volume holocron-blobs on holocron`, and `/var/lib/holocron/blobs` with `0 of 1,155`", "positive_example": "`bin/holo migrate blobs` prints `1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)` and `found in: Docker volume holocron-blobs on holocron`"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "MOVE-002", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/blobs.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/blobs.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "MOVE-002", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a tree where the task's modules compile exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "MOVE-002", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a tree where `packages/platform` imports no code from `packages/archive` exits 0"}, {"gate": "scope", "phase": "task", "owner_task_id": "MOVE-002", "command": "git diff --name-only", "expected": "a subset of WRITE-ALLOWED", "positive_example": "only the paths listed under WRITE-ALLOWED changed"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the fixture world (`fixture_world`): three committed PNG file objects with their bytes under `<run>/blobs/<aa>/<bb>/<sha256>` WHEN the operator runs `bin/holo migrate blobs --source <fixture url> --blobs <run>/blobs`; then the test deletes the blob file of `e2e-figure-b-1200x800.png`, overwrites the first 5 bytes of `e2e-figure-a-1200x800.png`'s blob file, and runs the same command again THEN the first run prints `3 file objects: bytes found for 3 of 3, every sha256 matches` and exits 0; the second prints `bytes found for 2 of 3`, a line naming figure-b's file object id with `no bytes found` and a line naming figure-a's with `sha256 does not match`, prints no `every sha256 matches`, and exits 1", "flow_ref": null, "test_file": "packages/platform/tests/integration/migrate/blobs.test.ts", "test_function": "MOVE-BLOBS-CHECKSUM", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t \"MOVE-BLOBS-CHECKSUM\"", "positive_example": "on the fixture world it prints `3 file objects: bytes found for 3 of 3, every sha256 matches` and exits 0", "red_input": "today `bin/holo migrate blobs --source <fixture url> --blobs <run>/blobs` prints `unknown command: migrate` and exits 2", "test_tier": "e2e", "verification_service": "the real `bin/holo` CLI over a real throwaway Postgres 18 cluster filled by the old system's seed CLI, with its real blob directory", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/migration-runner-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "the real `bin/holo` CLI over a real throwaway Postgres 18 cluster filled by the old system's seed CLI, with its real blob directory", "topology": "single-node", "negative_control": {"would_fail_if": ["the check compares only byte sizes, so the altered blob is reported as matching", "a missing blob is skipped instead of named, so the summary says `3 of 3`", "the summary is hardcoded or stubbed, so a deleted blob leaves it unchanged at `3 of 3`"]}, "evidence": {"forms": ["stdout"], "examples": ["`bytes found for 3 of 3, every sha256 matches`"], "required_capture": true}, "build_proof": {"range": "anything that proves every file object row is matched to bytes whose sha256 and size equal the row's, and every unmatched row is named", "examples": ["a sha256 listing of the blob store joined to file_objects"]}, "cases": [{"start_ref": "fixture_world", "action": {"actor": "cli_user", "steps": ["`bin/holo migrate blobs --source <fixture url> --blobs <run>/blobs`"]}, "end_state": {"must_observe": ["`3 file objects: bytes found for 3 of 3, every sha256 matches`", "exit code 0"], "must_not_observe": ["`bytes found for 0 of 3`", "`unknown command: migrate`"]}}, {"start_ref": "fixture_world", "action": {"actor": "cli_user", "steps": ["the test deletes the blob file of `e2e-figure-b-1200x800.png` and overwrites the first 5 bytes of `e2e-figure-a-1200x800.png`'s blob file", "`bin/holo migrate blobs --source <fixture url> --blobs <run>/blobs`"]}, "end_state": {"must_observe": ["`bytes found for 2 of 3`", "a line naming figure-b's file object id with `no bytes found`", "a line naming figure-a's file object id with `sha256 does not match`", "exit code 1"], "must_not_observe": ["`every sha256 matches`", "`bytes found for 3 of 3`", "exit code 0"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the old system as it is (`old_system_host`): 1,155 file objects totalling 503,549,928 bytes, the Docker volume `holocron-blobs` mounted by no container, and the live server's empty blob mount WHEN the operator runs `bin/holo migrate blobs` THEN it prints `1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)`, `found in: Docker volume holocron-blobs on holocron`, and the live server's mount `/var/lib/holocron/blobs` with `0 of 1,155`, and never `bytes found for 0 of 1,155`", "flow_ref": null, "test_file": "packages/platform/tests/integration/migrate/blobs.test.ts", "test_function": "MOVE-BLOBS-OLD-SYSTEM", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t \"MOVE-BLOBS-OLD-SYSTEM\"", "positive_example": "`bin/holo migrate blobs` prints `1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)` and `found in: Docker volume holocron-blobs on holocron`", "red_input": "today the live server's `HOLO_BLOB_ROOT` mount `/var/lib/holocron/blobs` holds 0 files, so reading it finds 0 of 1,155, and `bin/holo migrate blobs` prints `unknown command: migrate`", "test_tier": "e2e", "verification_service": "the real old system on the holocron host over real SSH: production Postgres (read only) and the Docker volume `holocron-blobs` mounted read-only in a throwaway container", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/migration-runner-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "the real old system on the holocron host over real SSH: production Postgres (read only) and the Docker volume `holocron-blobs` mounted read-only in a throwaway container", "topology": "single-node", "negative_control": {"would_fail_if": ["discovery reads only the live server's empty mount, so it reports `bytes found for 0 of 1,155`", "the throwaway container mounts the volume read-write, which the test detects in `docker inspect` output captured by the command", "the summary is hard-coded, so the byte total is not 503,549,928"]}, "evidence": {"forms": ["stdout"], "examples": ["`bytes found for 1,155 of 1,155`"], "required_capture": true}, "build_proof": {"range": "anything that proves the 1,155 file objects' bytes were located on the holocron host and each one's sha256 and size were checked", "examples": ["sha256sum over the volume compared with file_objects.content_hash"]}, "cases": [{"start_ref": "old_system_host", "action": {"actor": "cli_user", "steps": ["`bin/holo migrate blobs`"]}, "end_state": {"must_observe": ["`1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)`", "`found in: Docker volume holocron-blobs`", "the live server's mount reported with `0 of 1,155`"], "must_not_observe": ["`bytes found for 0 of 1,155`", "`unknown command: migrate`"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`bin/holo migrate blobs` exits 0 with `bytes found for 3 of 3, every sha256 matches` when the fixture world's three blobs are intact.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t \"MOVE-BLOBS-CHECKSUM\"", "positive_example": "`3 file objects: bytes found for 3 of 3, every sha256 matches` and exit code 0"}, {"id": "TC-2", "type": "test_criterion", "description": "`bin/holo migrate blobs` exits 1 naming the altered object's id when one blob's bytes are changed.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t \"MOVE-BLOBS-CHECKSUM\"", "positive_example": "figure-a's file object id with `sha256 does not match` after its first 5 bytes are overwritten, and exit code 1"}, {"id": "TC-3", "type": "test_criterion", "description": "`bin/holo migrate blobs` reports `bytes found for 1,155 of 1,155` when run against the old system on the holocron host.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t \"MOVE-BLOBS-OLD-SYSTEM\"", "positive_example": "`1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)`"}, {"id": "TC-4", "type": "test_criterion", "description": "`bin/holo migrate blobs` names figure-b's file object id with `no bytes found` when figure-b's blob file is deleted.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t \"MOVE-BLOBS-CHECKSUM\"", "positive_example": "a line holding figure-b's file object id and `no bytes found`, and `bytes found for 2 of 3`"}, {"id": "TC-5", "type": "test_criterion", "description": "`bin/holo migrate blobs` reports the live server's blob mount `/var/lib/holocron/blobs` with `0 of 1,155` when run against the old system.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/blobs.test.ts -t \"MOVE-BLOBS-OLD-SYSTEM\"", "positive_example": "`also searched: /var/lib/holocron/blobs — 0 of 1,155`"}]}
-->

## Handoff

```json
{
  "task": "MOVE-002",
  "commit_sha": "6236e1027a0cf29c7cbcb8b5d3582c435dda568f",
  "done": "`holo migrate blobs` lands: it reads every `file_objects` row through MOVE-010's read-only reader, locates each object's bytes (a local directory at BlobStore's `<aa>/<bb>/<sha256>` layout, or — for `ssh://` — hashed where they sit on the holocron host inside one `--rm --pull=never -v holocron-blobs:/blobs:ro` container that prints `sha256sum` and `stat` for every file, plus the live server's own `/var/lib/holocron/blobs` inside the running container), compares BOTH byte size and sha256 for every row with none skipped, names each missing object `no bytes found` and each altered one `sha256 does not match` by id, prints `found in:` the place that held the bytes and `also searched:` every other place with its count, and writes nothing (no BlobStore constructed, no row touched, volume mounted `:ro`). Exit codes follow the group's F2 table: 0 all found and matching, 1 an object missing or altered, 2 malformed request, 4 the old system or its bytes cannot be reached. Verified against real services only: the fixture world (real Postgres 18 cluster + the old system's own seed + the three committed PNG blobs) prints `3 file objects: bytes found for 3 of 3, every sha256 matches (159.4 KB)` and exits 0, then after the test deletes figure-b's bytes and overwrites figure-a's first 5 bytes prints `bytes found for 2 of 3`, names both ids, prints no `every sha256 matches`, and exits 1; against the real holocron host it prints `1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)`, `found in: Docker volume holocron-blobs on holocron`, and `also searched: /var/lib/holocron/blobs — 0 of 1,155` in 7.3 s. `streamBlobs(source, ids)` ships the checked bytes as one real tar stream (174,080 bytes carrying the three fixture digests in AC-1); its ssh/tar branch is MOVE-004's copy path.",
  "deviations": [
    "The task's RED input says `unknown command: migrate`; with MOVE-010 landed the product RED today is `holo migrate: unknown subcommand 'blobs'. Known: (none registered).` exit 2 and the test's assertion failure `expected 2 to be +0`. Both are captured verbatim in `implementer-cycle-1/red/ac-1-product.txt` and `ac-1-verify.txt`.",
    "Evidence lives at the prompt's root `evidence/implementer-cycle-1/{red,green}/` and is mirrored to `.tmp/MOVE-002/cycle-1/{red,green}/` (the path the task file names). It is untracked and added to `.git/info/exclude` so the scope audit stays clean; nothing under `evidence/` is committed.",
    "The committed test writes its transcript with `process.stdout.write` rather than `console.log`. This lane's reporter intercepts console output and flushes it only for a FAILING test (verified with a throwaway passing probe: `console.log` invisible, `process.stdout.write` visible), which would have left the GREEN log with no CLI output for a reviewer to read. The assertions are unchanged; only the evidence channel changed.",
    "The `streamBlobs` proof inside AC-1 and the `out()` helper were added after the first GREEN (REFACTOR). RED was captured against the same test file without those two additions.",
    "`streamBlobs` landed here as the capability chain requires, but the gate exercises only its local `--blobs` form (real `tar -cf -` stream, 174,080 bytes). Its `ssh://` tar-out-of-container branch is real code that no gate in this task exercises — MOVE-004 owns that copy path."
  ],
  "concerns": [
    "The Docker volume holds 1,157 files, not 1,155: two 9-byte `d08-09/d08-09-sentinel-*.txt` files from another lane's probe sit beside the content-addressed objects. The check joins by `content_hash`, so it correctly reports 1,155 of 1,155 and never counts the sentinels — but a future copy must also select by row, not by directory listing.",
    "AC-2 pins the literal `1,155` / `503.5 MB`, so a new file object on the old system fails the gate by design; the summary is computed from the checked rows, never a constant.",
    "The failure summary reads `bytes found for 2 of 3, 2 not matching` (rows failing either check); the AC's required substring `bytes found for 2 of 3` is present, and no `every sha256 matches` is printed.",
    "The `--blobs`-missing-on-a-`postgres://`-source refusal (exit 2, `a postgres source cannot say where the old system keeps its bytes`) is real code but was not exercised against a live database in this run; the probe against `postgres://127.0.0.1:1/none` fails earlier at connection.",
    "If the host's Postgres image is later pruned, the check refuses (exit 4) rather than pulling — intended by `--pull=never`, but it means the gate depends on an existing image."
  ],
  "findings": [
    "Read-only probes of the real old system, 2026-11-07/08: `file_objects` = 1,155 rows totalling 503,549,928 bytes; volume `holocron-blobs` at `/var/lib/docker/volumes/holocron-blobs/_data` = 503.5 MB in 1,157 files; the live server's `/var/lib/holocron/blobs` holds 0 files and is a bind of the empty release-tree directory, exactly as the task records.",
    "Hashing all 503.5 MB on the host inside the throwaway container takes ~3.4 s; the whole `bin/holo migrate blobs` run over SSH completes in 7.3 s, so gate step 1 is cheap.",
    "The container image already on the host (pgvector/pgvector@sha256:6916…) carries `find`, `sha256sum`, `stat` and `tar`, so one image serves both the check and MOVE-004's copy.",
    "`docker exec -i <container> sh -s` with the listing script on stdin is enough to hash the live mount — no mount and no quoting through two shells, matching MOVE-010's stdin discipline."
  ],
  "scope_impact": [],
  "feedback": [
    "The RED input text predates MOVE-010's hand-off and should say `unknown subcommand 'blobs'`; small but it made the RED log differ from the spec's wording.",
    "`-t \"<TEST-FUNCTION>\"` filters on the describe/test name: a suite whose name does not match runs zero tests and reports green (2 tests, 1 skipped) — the gate is only meaningful because both describes carry their id as the describe name."
  ]
}
```
