# LOAD-004 — Upload every file object's bytes to the rehearsal bucket and prove each by reading it back and hashing it in full

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Wave: C
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0

Commit: fcf04b1901d329b83f1e4340e4d9e12939b7e72e
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** The new archive must hold the bytes of all 1,155 file objects (503,549,928 bytes) so a shared link's figure still opens after the move. A byte count or a successful `put` is not proof: only an object read back and hashed in full against the row's `content_hash` is.

**Why it matters.** Gate steps 11, 12, 15, 26, 27 and 30 observe this uploader: the `r2-upload:` stage line, its rerun, the bucket counters, and the drop-one-file-and-restore drill in which a rerun must upload exactly the one missing object.

**Current.** `packages/platform/src/migrate/load/r2-upload.ts` does not exist. MOVE-004 writes the snapshot's `blobs/<aa>/<bb>/<content_hash>` tree, LOAD-002 loads the `file_objects` rows, and LOAD-001 supplies the R2 wrappers.

**Desired.** `uploadBlobs(snapshotDir, target)` reads each `file_objects` row from the target D1, finds its bytes under the snapshot's `blobs/` tree, uploads to `files/<content_hash>`, reads the object back and hashes it in full, and sets `r2_key` only after that check. It is registered as stage `r2-upload` at order 30.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Put each file at `files/<content_hash>` and set `file_objects.r2_key` only after the object read back from the bucket hashes to the row's `content_hash` and has the row's `byte_size`.
- MUST: Refuse a changed file with `HASH_MISMATCH <file_object_id>` before the upload, leave its `r2_key` NULL, upload the other files and exit 1.
- MUST: Name a missing source as `SOURCE_FILE_MISSING <file_object_id> <path>`, count it as `not uploaded`, and exit 1.
- MUST: Print one summary line `uploaded <u> of <n>, already verified <a>, verified <t> of <total>` where `<n>` is the number of objects that needed an upload, adding `re-uploaded <r>` after the first count when an object whose `r2_key` was set failed its read-back, and `not uploaded <x>` when a source was missing or refused.
- MUST: Make `verify` pass only when every `file_objects` row has an `r2_key` whose object reads back with the row's sha256 and size, so a complete bucket prints the runner's `already complete — nothing changed`.
- NEVER: Write under `deliveries/`, the delivery-staging prefix.
- NEVER: Trust the `put` response or compare size only.
- NEVER: Skip a mismatched or missing file and exit 0, or upload anything from outside the snapshot's `blobs/` tree.
- STRICTLY: Stage entries are `{name, order, run, verify}` and the runner sorts them by `order`, so landing order never changes run order.
- STRICTLY: The bytes are found only at `<snapshotDir>/blobs/<hash[0:2]>/<hash[2:4]>/<hash>`; this task reads no manifest file and no path on the old system.
- STRICTLY: R2 bucket counters trail the objects by a few minutes: tests read objects back, and only gate step 15 reads counters.
- STRICTLY: Numbers of 1,000 or more print with thousands separators in the stage line.

## SPECIFICATION

**Objective:** Upload every file object's bytes into the rehearsal bucket under their content address and prove each one by reading it back and hashing it in full, so a rerun repairs exactly what is missing.

**Success state:** `load-r2-upload.test.ts` passes its three cases on a private bucket: 11 real files upload and each independently computed sha256 equals the row's `content_hash`; a file with its last byte changed is refused with `HASH_MISMATCH` and exit 1 while the other 10 upload; a missing source exits 1 with `SOURCE_FILE_MISSING`, a rerun uploads only that file, and a deleted verified object is re-uploaded.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **private_stack** (cli): A private Cloudflare stack the test builds for itself through the LOAD-001 factory: D1 `holocron-archive-it-<run>` with migrations 0001, 0002 and 0003 applied by `wrangler d1 migrations apply --remote`, a Vectorize index `holocron-archive-it-<run>` (1024 dimensions, cosine, metadata indexes category, research_type, status), and an R2 bucket `holocron-files-it-<run>`. All three are deleted in afterAll.
  - 0 rows in documents, sources, passages, file_objects, document_assets and embedding_jobs
  - vectorCount 0 on the index
  - 0 objects in the bucket
- **snapshot_blobs_world** (migration_fixture): A temp snapshot directory whose `blobs/<aa>/<bb>/<content_hash>` tree (MOVE-010's layout) holds 11 real files already in the working tree: the 6 PNGs under `packages/mobile/assets` and the 5 SVGs under `packages/web/public`, with the SHA-256 and size computed from each file's own bytes, and 11 matching `file_objects` rows (r2_key NULL) written through the D1 REST client of LOAD-001 into the private D1.
  - 11 files under the temp snapshot's blobs/ tree
  - 11 rows in file_objects with r2_key NULL
  - 0 objects in the private bucket

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Every file object is uploaded and proven by a full read-back [PRIMARY]

**GIVEN** a private stack and a temp snapshot whose `blobs/` tree holds 11 real files with 11 matching `file_objects` rows (`snapshot_blobs_world`)  
**WHEN** the uploader runs, the test reads each object back with wrangler and hashes it, and the stage list is read  
**THEN** the uploader exits 0 printing `uploaded 11 of 11, already verified 0, verified 11 of 11`, every independent sha256 and byte length equals the row's, every `r2_key` is `files/<content_hash>`, and `stage-list.ts` lists `r2-upload` after `d1-import`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-r2-upload.test.ts` |
| Test function | `LOAD-R2-VERIFIED` |
| Tier | `integration` |
| Verification service | the real Cloudflare R2 bucket and D1 of a private stack from the LOAD-001 factory, uploading 11 real image files from the working tree with the real wrangler CLI |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-VERIFIED"` |
| Positive example | 11 files uploaded: the summary prints `uploaded 11 of 11, already verified 0, verified 11 of 11`; reading each object back from the bucket and hashing it gives the row's `content_hash`; every `file_objects.r2_key` reads `files/<content_hash>` `stage-list.ts` lists `r2-upload` after `d1-import`, and its `verify` is false after one object is deleted from the bucket and true after the rerun. |
| RED input | an uploader that records `r2_key` straight after `put` and checks only the byte size lets a truncated or wrong object read as verified |

SCENARIO_SUMMARY: 11 real files upload, each is hashed independently and matches, and the stage sits at order 30.

### AC-2 — A file whose bytes changed is refused, not uploaded

**GIVEN** the same world with the last byte of one file flipped in the temp `blobs/` tree  
**WHEN** the uploader runs and the test lists the bucket and reads the rows  
**THEN** exit 1 with one `HASH_MISMATCH <file_object_id>` line, exactly 10 objects in the bucket, the corrupted file's `r2_key` NULL and the other 10 set

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-r2-upload.test.ts` |
| Test function | `LOAD-R2-CORRUPT` |
| Tier | `integration` |
| Verification service | the real Cloudflare R2 bucket and D1 of a private stack from the LOAD-001 factory, uploading 11 real image files from the working tree with the real wrangler CLI |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-CORRUPT"` |
| Positive example | the uploader refuses that file with `HASH_MISMATCH <file_object_id>`, puts nothing for it, leaves its `r2_key` NULL, uploads the other 10, and exits `1` |
| RED input | one source file's last byte is changed after the row's `content_hash` was taken; an uploader that does not re-hash before sending puts the wrong bytes under the right key |

SCENARIO_SUMMARY: A changed file puts nothing in the bucket, leaves its row without a key, and fails the run.

### AC-3 — A missing file is named and a rerun repairs only what is missing

**GIVEN** the same world with one file moved out of the `blobs/` tree  
**WHEN** the uploader runs, the file is put back and it runs again, then one verified object is deleted from the bucket and it runs a third time  
**THEN** run 1 exits 1 with `SOURCE_FILE_MISSING <id> <path>` and `not uploaded 1`; run 2 prints `already verified 10` and `verified 11 of 11`; run 3 prints `re-uploaded 1` and `verified 11 of 11`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-r2-upload.test.ts` |
| Test function | `LOAD-R2-MISSING-SOURCE` |
| Tier | `integration` |
| Verification service | the real Cloudflare R2 bucket and D1 of a private stack from the LOAD-001 factory, uploading 11 real image files from the working tree with the real wrangler CLI |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-MISSING-SOURCE"` |
| Positive example | the missing file is named `SOURCE_FILE_MISSING <file_object_id> <path>`, the summary reads `not uploaded 1`, the exit is `1`; after the file is restored a rerun uploads only that one (`already verified 10`) and ends `verified 11 of 11` |
| RED input | a `file_objects` row whose bytes are absent from `blobs/` is skipped silently, so the summary reads `uploaded 10 of 10` |

SCENARIO_SUMMARY: A missing source is never dropped from the count, and a rerun touches only the file that needs it.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The uploader prints `uploaded 11 of 11, already verified 0, verified 11 of 11` when it runs on the 11-file world. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-VERIFIED"` |
| TC-2 | Each object's independently computed sha256 equals the row's `content_hash` when the test reads it back with wrangler. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-VERIFIED"` |
| TC-3 | Every `r2_key` equals `files/` followed by the row's `content_hash` when the uploader has finished. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-VERIFIED"` |
| TC-4 | `stage-list.ts` lists `r2-upload` after `d1-import` when the test reads the stage list. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-VERIFIED"` |
| TC-5 | The stage `verify` is false when one object has been deleted from the bucket. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-VERIFIED"` |
| TC-6 | The stage `verify` is true when the rerun has restored the deleted object. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-VERIFIED"` |
| TC-7 | The run exits 1 with one `HASH_MISMATCH` line naming the file object when one file's last byte was changed. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-CORRUPT"` |
| TC-8 | The bucket holds exactly 10 objects when one file was refused. | AC-2 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-CORRUPT"` |
| TC-9 | The corrupted file's `r2_key` is NULL when the run has finished. | AC-2 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-CORRUPT"` |
| TC-10 | Run 1 prints `SOURCE_FILE_MISSING` with the id and path when one file is absent. | AC-3 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-MISSING-SOURCE"` |
| TC-11 | Run 1 prints `not uploaded 1` when one file is absent. | AC-3 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-MISSING-SOURCE"` |
| TC-12 | Run 2 prints `already verified 10` when the file is put back. | AC-3 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-MISSING-SOURCE"` |
| TC-13 | Run 2 prints `verified 11 of 11` when the file is put back. | AC-3 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-MISSING-SOURCE"` |
| TC-14 | Run 3 prints `re-uploaded 1` when one verified object was deleted from the bucket. | AC-3 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-MISSING-SOURCE"` |
| TC-15 | Run 1 never prints `uploaded 10 of 10` when one file is absent. | AC-3 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-MISSING-SOURCE"` |

## READING LIST (canonical pattern first)

- packages/archive/migrations/0001_door_v1.sql :154-183 — document_assets and file_objects: content_hash is the unique content address, r2_key names the object
- packages/archive/src/door/tools/deliver.ts :340-350 — the delivery staging key scheme `deliveries/<documentId>/<ordinal>-<filename>`; migrated bytes use `files/<content_hash>` so they never share a prefix with staging
- packages/archive/wrangler.jsonc :55-113 — the preview block's R2 binding FILES, restated for env.rehearsal in LOAD-001

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/load/r2-upload.ts (NEW)
- packages/platform/src/migrate/stage-list.ts (MODIFY)
- packages/platform/tests/integration/migrate/load-r2-upload.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/migrate/*.ts outside load/ and stage-list.ts - MOVE's modules; this task adds one registration line to stage-list.ts and nothing else there
- packages/archive/** - read, never changed
- packages/platform/src/cli/** - this task registers no command
- packages/web/** - untouched

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01
- **prd**: UC-MIGR-01 AC-2, T-MIGR-002, CAP-MIGR-01, CAP-SHAR-01, risk 3
- **provide**: `uploadBlobs(snapshotDir, target)`: puts each file at `files/<content_hash>`, reads every object back and hashes it in full against `content_hash` and `byte_size`, sets `file_objects.r2_key` only after that check, reruns skip rows already verified by re-reading, and returns `{uploaded, verified, notUploaded[]}`
- **provide**: Stage `r2-upload` registered in `stage-list.ts` at order 30. Its `run` calls `uploadBlobs` with the snapshot directory and prints `uploaded <u> of <u>, already verified <a>, verified <t> of <t>`; its `verify` passes only when every `file_objects` row has an `r2_key` whose object reads back with the row's sha256 and size, so a rerun on a complete bucket makes the runner print `already complete — nothing changed`, and a rerun after one deleted object prints `uploaded 1 of 1, already verified <t-1>, verified <t> of <t>`.
- **consume**: a snapshot directory in MOVE-010's layout whose `blobs/<aa>/<bb>/<content_hash>` tree holds each file object's bytes (MOVE-004 writes it), and the `file_objects` rows LOAD-002 already loaded into the target D1
- **boundary_contract**: the key is `files/<content_hash>`: content-addressed, so a repeated upload of the same bytes is the same object
- **boundary_contract**: no object is ever written under `deliveries/`, the delivery staging prefix
- **boundary_contract**: a hash mismatch or missing source fails the run with exit 1 and a named id; it is never skipped
- **boundary_contract**: the bytes are found only at `<snapshotDir>/blobs/<hash[0:2]>/<hash[2:4]>/<hash>`; this task reads no manifest file and no path from the old system

## DESIGN / CODE PATTERN

- Reference: packages/archive/migrations/0001_door_v1.sql (file_objects, document_assets)
- Reference: ~/Projects/brain/.rosetta/docs/cloudflare-workers/bindings.md (R2 object get and put)
- Reference: .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md
- CONTENT ADDRESS: `file_objects.content_hash` is unique, so two rows never share an object and a repeated upload of the same bytes is the same object.
- READ-BACK: `wrangler r2 object get <bucket>/files/<hash> --remote --pipe` streams the object; hash it with SHA-256 as it streams so a 90 MB file is never held whole in memory.
- RERUN: `verify` re-reads, it does not trust `r2_key`. An object deleted by hand (gate step 26) fails its read-back and is re-uploaded; the other 1,154 print as `already verified`.
- OPEN MEASUREMENT for the first RED: `wrangler r2 bucket info` counters lag; repeat until settled in any bucket-counter assertion.

## AGENT INSTRUCTIONS (TDD Flow)

Read migration 0001 (file_objects) and the delivery-staging key scheme in `deliver.ts`. Write `load-r2-upload.test.ts` first, building a temp snapshot `blobs/` tree from 11 real files in the working tree, and capture each case's RED: an uploader that trusts `put`, one that skips a changed file, one that drops a missing source from the denominator. Then write `r2-upload.ts` and the one line in `stage-list.ts` and turn the three cases GREEN.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-VERIFIED"` | exit non-zero: an uploader that records `r2_key` straight after `put` lets a truncated object read as verified | the tree as it stands before this task's code, with the test written |
| RED AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-CORRUPT"` | exit non-zero: a changed file is uploaded under the right key and the run exits 0 | the tree as it stands before this task's code, with the test written |
| RED AC-3 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-MISSING-SOURCE"` | exit non-zero: a missing source is skipped and the summary reads `uploaded 10 of 10` | the tree as it stands before this task's code, with the test written |
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-VERIFIED"` | exit 0 | 11 files uploaded: the summary prints `uploaded 11 of 11, already verified 0, verified 11 of 11`; reading each object back from the bucket and hashing it gives the row's `content_hash`; every `file_objects.r2_key` reads `files/<content_hash>` `stage-list.ts` lists `r2-upload` after `d1-import`, and its `verify` is false after one object is deleted from the bucket and true after the rerun. |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-CORRUPT"` | exit 0 | the uploader refuses that file with `HASH_MISMATCH <file_object_id>`, puts nothing for it, leaves its `r2_key` NULL, uploads the other 10, and exits `1` |
| GREEN AC-3 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t "LOAD-R2-MISSING-SOURCE"` | exit 0 | the missing file is named `SOURCE_FILE_MISSING <file_object_id> <path>`, the summary reads `not uploaded 1`, the exit is `1`; after the file is restored a rerun uploads only that one (`already verified 10`) and ends `verified 11 of 11` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/load/r2-upload.ts packages/platform/src/migrate/stage-list.ts packages/platform/tests/integration/migrate/load-r2-upload.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports nothing from `packages/archive` source |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Streaming file bytes into R2 and proving them by reading back and hashing is Cloudflare R2 work through wrangler, with the same stage registration as the D1 loader.

## EVIDENCE GATES

- the three cases' RED and GREEN logs under `.tmp/LOAD-004/cycle-N/`
- the independent sha256 list and the bucket listing for each case
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- `r2_key` is written only after the full read-back hash and size match
- the upload key is `files/<content_hash>` and nothing is written under `deliveries/`
- a mismatch or missing source fails the run with exit 1 and a named id; nothing is skipped silently
- `verify` re-reads objects and does not trust `r2_key`
- the only edit in `stage-list.ts` is the `r2-upload` entry at order 30
- `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** LOAD-001 (the wrangler wrapper for r2 object put and get in cf-api.ts and the private-stack factory), MOVE-011 (the stage list `r2-upload` is registered in)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/.rosetta/docs/cloudflare-workers/README.md
- ~/Projects/brain/.rosetta/docs/cloudflare-workers/anti-patterns.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

OPEN OWNER QUESTION (not decided): the token-permission question named in LOAD-001; R2 object writes need Edit permission.

The earlier plan read a separate `blobs.ndjson` manifest. MOVE-004 now writes the bytes at `<snapshot>/blobs/<aa>/<bb>/<sha256>` and MOVE-002 checksums them, so this uploader reads each row's own `content_hash` and that path; there is no second manifest.

In gate step 27 the restore prints `uploaded 1 of 1, re-uploaded 1, already verified 1,154, verified 1,155 of 1,155`: the dropped object still had its `r2_key` set, so it counts as a re-upload as well as an upload. A fresh bucket prints `re-uploaded` nowhere.

Gate steps that observe this task: 11, 12, 15, 25, 26 (the drop), 27 (the restore) and 30.

Sprint 01 and Sprint 02 tests this task changes: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LOAD-004",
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
  "snapshot_blobs_world": {
   "description": "A temp snapshot directory whose `blobs/<aa>/<bb>/<content_hash>` tree (MOVE-010's layout) holds 11 real files already in the working tree: the 6 PNGs under `packages/mobile/assets` and the 5 SVGs under `packages/web/public`, with the SHA-256 and size computed from each file's own bytes, and 11 matching `file_objects` rows (r2_key NULL) written through the D1 REST client of LOAD-001 into the private D1.",
   "seed_method": "migration_fixture",
   "records": [
    "11 files under the temp snapshot's blobs/ tree",
    "11 rows in file_objects with r2_key NULL",
    "0 objects in the private bucket"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a private stack and a temp snapshot whose `blobs/` tree holds 11 real files with 11 matching `file_objects` rows (`snapshot_blobs_world`) WHEN the uploader runs, the test reads each object back with wrangler and hashes it, and the stage list is read THEN the uploader exits 0 printing `uploaded 11 of 11, already verified 0, verified 11 of 11`, every independent sha256 and byte length equals the row's, every `r2_key` is `files/<content_hash>`, and `stage-list.ts` lists `r2-upload` after `d1-import`",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-r2-upload.test.ts",
   "test_function": "LOAD-R2-VERIFIED",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-VERIFIED\"",
   "positive_example": "11 files uploaded: the summary prints `uploaded 11 of 11, already verified 0, verified 11 of 11`; reading each object back from the bucket and hashing it gives the row's `content_hash`; every `file_objects.r2_key` reads `files/<content_hash>` `stage-list.ts` lists `r2-upload` after `d1-import`, and its `verify` is false after one object is deleted from the bucket and true after the rerun.",
   "red_input": "an uploader that records `r2_key` straight after `put` and checks only the byte size lets a truncated or wrong object read as verified",
   "test_tier": "integration",
   "verification_service": "the real Cloudflare R2 bucket and D1 of a private stack from the LOAD-001 factory, uploading 11 real image files from the working tree with the real wrangler CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real Cloudflare R2 bucket and D1 of a private stack from the LOAD-001 factory, uploading 11 real image files from the working tree with the real wrangler CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the uploader trusts the put response and never reads the object back, so a wrong object is marked verified",
      "r2_key is written before verification, so a row can point at unverified bytes",
      "only the size is compared, so a same-size wrong file passes",
      "the uploader uploads nothing and prints success while the bucket stays empty",
      "the stage is not registered, so `holo migrate rehearse` never uploads a file"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "file_artifact",
      "db_query"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves each object in the bucket hashes to its catalog hash and a row names the key only after that check",
     "examples": [
      "a second sha256 of each object read back by the test",
      "r2_key read-back"
     ]
    },
    "cases": [
     {
      "start_ref": "snapshot_blobs_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the uploader on the temp snapshot directory with the private bucket and D1",
        "for each of the 11 file objects, run `wrangler r2 object get <bucket>/files/<hash> --remote --pipe` in the test and hash the bytes with `shasum -a 256`",
        "read `SELECT id, r2_key FROM file_objects ORDER BY id`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the uploader exits `0` and prints `uploaded 11 of 11, already verified 0, verified 11 of 11`",
        "each independently computed sha256 equals the row's `content_hash` and each byte length equals `byte_size`",
        "all 11 `r2_key` values equal `files/` followed by that row's `content_hash`",
        "`stage-list.ts` lists `r2-upload` after `d1-import`, and its `verify` is false after one object is deleted from the bucket and true after the rerun."
       ],
       "must_not_observe": [
        "an `r2_key` of NULL on any of the 11 rows",
        "fewer than 11 objects listed in the bucket",
        "the start state unchanged: an empty store with `0` rows written"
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
   "description": "GIVEN the same world with the last byte of one file flipped in the temp `blobs/` tree WHEN the uploader runs and the test lists the bucket and reads the rows THEN exit 1 with one `HASH_MISMATCH <file_object_id>` line, exactly 10 objects in the bucket, the corrupted file's `r2_key` NULL and the other 10 set",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-r2-upload.test.ts",
   "test_function": "LOAD-R2-CORRUPT",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-CORRUPT\"",
   "positive_example": "the uploader refuses that file with `HASH_MISMATCH <file_object_id>`, puts nothing for it, leaves its `r2_key` NULL, uploads the other 10, and exits `1`",
   "red_input": "one source file's last byte is changed after the row's `content_hash` was taken; an uploader that does not re-hash before sending puts the wrong bytes under the right key",
   "test_tier": "integration",
   "verification_service": "the real Cloudflare R2 bucket and D1 of a private stack from the LOAD-001 factory, uploading 11 real image files from the working tree with the real wrangler CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real Cloudflare R2 bucket and D1 of a private stack from the LOAD-001 factory, uploading 11 real image files from the working tree with the real wrangler CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the uploader hashes the file after reading it for upload and compares to nothing, so a changed file uploads",
      "the uploader marks the mismatched file as skipped and exits 0, so the move reads complete",
      "a partial object stays in the bucket under the right key after the refusal",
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
     "range": "anything that proves a source file whose bytes no longer match its catalog hash is refused by id and leaves no object and no key",
     "examples": [
      "the refusal line",
      "bucket listing and r2_key read-back"
     ]
    },
    "cases": [
     {
      "start_ref": "snapshot_blobs_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "copy the 11 files into a temp snapshot's `blobs/<aa>/<bb>/<content_hash>` tree and flip the last byte of one copy",
        "run the uploader",
        "list the bucket and read `SELECT id, r2_key FROM file_objects`"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `1` and one line `HASH_MISMATCH` followed by that file_object_id",
        "exactly 10 objects in the bucket",
        "the corrupted file's `r2_key` is NULL and the other 10 hold `files/<content_hash>`"
       ],
       "must_not_observe": [
        "an object `files/<content_hash>` for the corrupted file",
        "exit code `0`"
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
   "description": "GIVEN the same world with one file moved out of the `blobs/` tree WHEN the uploader runs, the file is put back and it runs again, then one verified object is deleted from the bucket and it runs a third time THEN run 1 exits 1 with `SOURCE_FILE_MISSING <id> <path>` and `not uploaded 1`; run 2 prints `already verified 10` and `verified 11 of 11`; run 3 prints `re-uploaded 1` and `verified 11 of 11`",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-r2-upload.test.ts",
   "test_function": "LOAD-R2-MISSING-SOURCE",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-MISSING-SOURCE\"",
   "positive_example": "the missing file is named `SOURCE_FILE_MISSING <file_object_id> <path>`, the summary reads `not uploaded 1`, the exit is `1`; after the file is restored a rerun uploads only that one (`already verified 10`) and ends `verified 11 of 11`",
   "red_input": "a `file_objects` row whose bytes are absent from `blobs/` is skipped silently, so the summary reads `uploaded 10 of 10`",
   "test_tier": "integration",
   "verification_service": "the real Cloudflare R2 bucket and D1 of a private stack from the LOAD-001 factory, uploading 11 real image files from the working tree with the real wrangler CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real Cloudflare R2 bucket and D1 of a private stack from the LOAD-001 factory, uploading 11 real image files from the working tree with the real wrangler CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a missing source is dropped from the denominator, so 10 of 10 reads complete",
      "the rerun re-uploads all 11 files instead of only the missing one",
      "the rerun trusts r2_key without re-reading, so a deleted object stays marked verified"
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
     "range": "anything that proves a missing source is counted against the total, named, and fixed by a rerun that touches only that file",
     "examples": [
      "summary lines of both runs"
     ]
    },
    "cases": [
     {
      "start_ref": "snapshot_blobs_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "move one file out of the temp snapshot's `blobs/` tree and run the uploader",
        "move it back and run the uploader again",
        "delete one verified object from the bucket with `wrangler r2 object delete`, run the uploader a third time, and read `SELECT count(*) FROM file_objects WHERE r2_key IS NULL`"
       ]
      },
      "end_state": {
       "must_observe": [
        "run 1 exits `1`, prints `SOURCE_FILE_MISSING` with the id and path and `not uploaded 1`",
        "run 2 prints `already verified 10` and `verified 11 of 11` and exits `0`",
        "run 3 prints `re-uploaded 1` because the deleted object failed its read-back, then `verified 11 of 11`"
       ],
       "must_not_observe": [
        "`uploaded 10 of 10` in run 1",
        "`already verified 11` in run 3",
        "a count of `0` objects in the bucket after run 2"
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
   "description": "The uploader prints `uploaded 11 of 11, already verified 0, verified 11 of 11` when it runs on the 11-file world.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-VERIFIED\"",
   "positive_example": "exit `0` and the summary"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Each object's independently computed sha256 equals the row's `content_hash` when the test reads it back with wrangler.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-VERIFIED\"",
   "positive_example": "11 of 11 equal"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Every `r2_key` equals `files/` followed by the row's `content_hash` when the uploader has finished.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-VERIFIED\"",
   "positive_example": "no NULL `r2_key`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`stage-list.ts` lists `r2-upload` after `d1-import` when the test reads the stage list.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-VERIFIED\"",
   "positive_example": "`export`, `d1-import`, `r2-upload`"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The stage `verify` is false when one object has been deleted from the bucket.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-VERIFIED\"",
   "positive_example": "false"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The stage `verify` is true when the rerun has restored the deleted object.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-VERIFIED\"",
   "positive_example": "true"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The run exits 1 with one `HASH_MISMATCH` line naming the file object when one file's last byte was changed.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-CORRUPT\"",
   "positive_example": "exit `1`"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The bucket holds exactly 10 objects when one file was refused.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-CORRUPT\"",
   "positive_example": "10 listed"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "The corrupted file's `r2_key` is NULL when the run has finished.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-CORRUPT\"",
   "positive_example": "NULL for that id"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "Run 1 prints `SOURCE_FILE_MISSING` with the id and path when one file is absent.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-MISSING-SOURCE\"",
   "positive_example": "the id and path"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "Run 1 prints `not uploaded 1` when one file is absent.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-MISSING-SOURCE\"",
   "positive_example": "`not uploaded 1` and exit `1`"
  },
  {
   "id": "TC-12",
   "type": "test_criterion",
   "description": "Run 2 prints `already verified 10` when the file is put back.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-MISSING-SOURCE\"",
   "positive_example": "`already verified 10`"
  },
  {
   "id": "TC-13",
   "type": "test_criterion",
   "description": "Run 2 prints `verified 11 of 11` when the file is put back.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-MISSING-SOURCE\"",
   "positive_example": "`verified 11 of 11` and exit `0`"
  },
  {
   "id": "TC-14",
   "type": "test_criterion",
   "description": "Run 3 prints `re-uploaded 1` when one verified object was deleted from the bucket.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-MISSING-SOURCE\"",
   "positive_example": "`re-uploaded 1`"
  },
  {
   "id": "TC-15",
   "type": "test_criterion",
   "description": "Run 1 never prints `uploaded 10 of 10` when one file is absent.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-r2-upload.test.ts -t \"LOAD-R2-MISSING-SOURCE\"",
   "positive_example": "absent from output"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/migrate/load/r2-upload.ts (NEW)",
   "packages/platform/src/migrate/stage-list.ts (MODIFY)",
   "packages/platform/tests/integration/migrate/load-r2-upload.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/platform/src/migrate/*.ts outside load/ and stage-list.ts - MOVE's modules; this task adds one registration line to stage-list.ts and nothing else there",
   "packages/archive/** - read, never changed",
   "packages/platform/src/cli/** - this task registers no command",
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
  "task": "LOAD-004",
  "commit_sha": "c68af3239e6b77d566355df5e401e3338697958a",
  "done": "LOAD-004 lands `packages/platform/src/migrate/load/r2-upload.ts` and registers `r2-upload` at order 30. `uploadBlobs(snapshotDir, target)` reads each file_objects row from the target D1, locates the bytes at `<snapshot>/blobs/<aa>/<bb>/<content_hash>` (via `snapshotBlobPath`, no manifest), hashes the source in full and refuses a changed file with `HASH_MISMATCH <id>` before sending anything, refuses an absent source with `SOURCE_FILE_MISSING <id> <path>` while keeping it in the denominator, puts the bytes at `files/<content_hash>`, reads the object back through `wrangler r2 object get --remote --pipe` hashing the stream as it arrives, and only then writes `file_objects.r2_key`. A rerun re-reads every row that already has a key (never trusting it): an object deleted by hand is re-uploaded and counted `re-uploaded`, everything that still reads back counts `already verified`. The summary is `uploaded <u> of <n>[, re-uploaded <r>], already verified <a>, verified <t> of <total>[, not uploaded <x>]`; any refusal throws `UploadRefusedError` (a `MigrateError` with `exitCode` 1). The stage's `verify` re-reads every object, so a complete bucket makes the runner print `already complete — nothing changed`. Proved on three fresh private stacks (D1 + R2 + Vectorize, deleted afterwards) over 11 real files from the working tree: 11/11 uploaded and independently sha256-verified by `shasum -a 256` over `wrangler --pipe` output, a flipped last byte refused with exit 1 and exactly 10 objects, and the missing-source → repair → delete → re-upload sequence printing `not uploaded 1`, `already verified 10`, then `re-uploaded 1`.",
  "deviations": [
    "Exit 1 is observed as the refusal's `exitCode` (the number the `holo migrate` group returns and `holo.ts` exits with) rather than a spawned process's status, because this task registers no CLI command (cli/ is WRITE-PROHIBITED) and the stage interface returns a line, not a code.",
    "TC-4's `after d1-import` is asserted in the form that holds today: `order === 30`, every registered lower-order stage precedes `r2-upload` in the sorted list, and position-after-`d1-import` is checked only when that stage is registered. LOAD-002 has not landed on this branch, so the live list is `export@10, r2-upload@30`.",
    "`exactly 10 objects in the bucket` (TC-8) is proved by reading back all 11 content addresses — ten present with their own bytes, the refused one absent — because `cf-api` exposes no object-listing call and the uploader is this world's only writer.",
    "Two extra refusal kinds were added beyond the two the task mandates: `READBACK_MISMATCH <id> <key>` (a put that does not read back as its row) and `CONTENT_HASH_INVALID <id>`; both fail closed and neither replaces a mandated line.",
    "`verify` is stricter than the stated minimum: it also requires `r2_key === files/<content_hash>`, since content addressing is the boundary contract.",
    "The read-back spawns the pinned wrangler directly with `--pipe` and hashes the stream (as the DESIGN section directs, so a 90 MB file is never buffered) instead of calling `cf-api.r2Get`, which writes to a file and `readFileSync`s it whole. Writes and D1 access still go through `api.r2Put` / `api.rows` / `api.batch`."
  ],
  "concerns": [
    "`verify` reads every object back on every pass. Measured at ~0.8 s per `--pipe` read, the real 1,155-object world costs roughly 15 minutes per rehearsal pass; the contract demands the re-read, but gate step 30 should be budgeted for it. No concurrency was added (Cloudflare throttles after a burst).",
    "LOAD-001's `private-stack.destroy()` deletes an R2 bucket but does not empty one, so a case that uploads must delete its objects first or `destroy()` throws. Each case here empties the bucket in `finally`; the factory could do this itself since it knows the bucket name.",
    "The `-t \"<name>\"` filter makes vitest print `2 skipped`; nothing in the suite calls `.skip`, and each case throws its own refusal without `PLATFORM_IT=1`.",
    "`cf-api` has no object-listing surface, so a bucket-wide count can only be taken per key.",
    "This file is a large diff (519 lines) for one stage; the header doc carries the ordering rationale so the next reader does not reorder the hash-before-put / read-back-before-key steps."
  ],
  "findings": [
    "RED bit for the exact reasons the task names: the naive probe (trust `put`, no source re-hash, silent skip) put the corrupted bytes under the right key and printed `uploaded 11 of 11, already verified 0, verified 11 of 11` at exit 0, and over the missing-source world printed `uploaded 10 of 10` at exit 0.",
    "A `Readable.pipe()` plus a `shasum.on('close')` listener installed inside the producer's `close` handler can miss the consumer's already-fired close and hang forever; awaiting both children independently fixes it. Hit once in the test harness and cost a 30-minute stall.",
    "`tsgo -p packages/platform/tsconfig.src.json` is stricter than the root `pnpm typecheck`: a D1 row declared as an `interface` fails the `D1Row` constraint (an implicit index signature needs a type alias), and `createReadStream().on('data')` is typed `string | Buffer`, not `Buffer`.",
    "A private stack plus 11 puts and 11 `--pipe` reads costs 35–85 s per case, so all three cases fit comfortably inside the gate budget.",
    "Server-side refusal lines (HASH_MISMATCH / SOURCE_FILE_MISSING / READBACK_MISMATCH) go to stdout from the stage's `run`, and the summary line is the runner's `r2-upload: <line>`; on a refusal the summary travels as the `MigrateError` message so the operator sees it once."
  ],
  "scope_impact": [],
  "feedback": [
    "Gate steps 11/12/26/27/30 should plan ~15 minutes of wall clock for the 1,155-object `verify`/`run` re-reads (1,155 sequential wrangler `--pipe` calls at ~0.8 s).",
    "A future LOAD-001 follow-up could add an object-listing helper and have `private-stack.destroy()` empty its own bucket; both would simplify any later upload case.",
    "The 503 MB fixture copy remains unnecessary — the 3-object world plus these 11 small real files cover every branch of the uploader."
  ]
}
```
