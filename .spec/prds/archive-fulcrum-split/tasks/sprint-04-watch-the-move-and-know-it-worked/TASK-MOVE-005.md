# MOVE-005 — `holo migrate rehearse` turns the snapshot into archive rows with no creation writer and runs the copy stage by stage

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Sequence: 4 · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** Nothing turns the old system's content into archive rows. `bin/holo migrate export` and `bin/holo migrate rehearse` print `unknown command: migrate` (observed 2026-11-04 at `fcf04b190`), and the only transform in the repo maps Convex documents into Postgres (`packages/platform/src/etl/transform.ts`).

**Why it matters.** CAP-MIGR-01 needs an export and a dialect transform before any import; the Authority rule keeps every imported document's creation writer null ('writer not recorded (before the split)'); CAP-SHAR-01 carries `share_token` and the live state byte for byte. Gate steps 11, 12, 13, 14, 21, 23, 25 and 27 read this task's lines and rows on the full snapshot.

**Current.** MOVE-010 provides the snapshot layout and `openSource(<snapshot dir>)`. MOVE-011 provides `bundle.ts` (`MOVING_TABLES`: documents, document_assets, sources, passages, file_objects; JSONL parts and a manifest), the stage runner in `stages.ts` that sorts stages by `order` and passes `ctx = {snapshotDir, env, bundle}`, and the empty `stage-list.ts`. LOAD-002, LOAD-004 and LOAD-005 register `d1-import` (order 20), `r2-upload` (order 30) and `embed-queue` (order 40) in the same list.

**Desired.** `holo migrate export --snapshot <dir> [--since <iso>] [--until <iso>]` writes the bundle with no creation writer and every share link unchanged, and `holo migrate rehearse --dataset fixture|snapshot --snapshot <dir> --env <name>` runs every registered stage in order and ends with a line that never claims the vectors exist.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Set `writer_client_id` and `last_editor_client_id` to null on every exported document; never the importer's own client (Authority: a pre-split null stays null).
- MUST: Carry `share_token` and `is_public` byte for byte (CAP-SHAR-01): booleans become 0 or 1, uuid and timestamptz become TEXT in the form `2026-11-02T00:00:00.000Z`, jsonb becomes JSON text, and `embedding` and `search_vector` are dropped.
- MUST: Write to the bundle only `MOVING_TABLES` from `bundle.ts`; chat history and citations stay in the snapshot (owner question 6).
- MUST: Let `export` take a row window (`--since`, `--until`) so MOVE-008 replays exactly the rows the old system wrote in a window.
- MUST: Register the export stage in `stage-list.ts` as `{name: 'export', order: 10, run, verify}`, whose verify checks that the bundle's digest matches the snapshot.
- NEVER: Print `rehearsal complete` or that passages are embedded: the `embed-queue` stage only queues jobs and the rehearsal Worker's cron makes the vectors, so `rehearse` ends `rehearsal copied — vectors are made in the background; holo migrate vectors --env <name> says when every passage has one`.
- NEVER: Target the top-level production configuration: `rehearse` with no `--env` exits 2 with MOVE-011's sentence `holo migrate: production is never read or written by a rehearsal command; pass --env <rehearsal stack>` before any network call.
- NEVER: Regenerate or mint a share token, or call anything that shares a document.
- STRICTLY: Refuse `rehearse --dataset snapshot` on a manifest whose `dataset` is `fixture`, and the reverse, with exit 2 and `this snapshot was taken from the fixture world (dataset fixture)` (or `… (dataset snapshot)`), writing nothing to the environment.
- STRICTLY: Each stage line prints as `<name>: <line>`; the export line reads `export: <n> documents, <n> sources, <n> passages, <n> attachments, <n> file objects written to <absolute dir>/bundle — creation writer recorded on 0 of <n> documents`, with thousands separators.

## SPECIFICATION

**Objective:** `holo migrate export --snapshot <dir>` writes the import bundle from a snapshot's restored cluster in the archive's SQLite dialect, and `holo migrate rehearse --dataset <fixture|snapshot> --snapshot <dir> --env <name>` runs the export and then every registered load stage through MOVE-011's stage runner.

**Success state:** The bundle holds every row of the moving tables (documents, document_assets, sources, passages, file_objects) with `writer_client_id` and `last_editor_client_id` null, share tokens and `is_public` exactly as the old system had them, no vector or tsvector field, ISO-8601 UTC timestamps; `export` prints each table's rows and `creation writer recorded on 0 of <n> documents`; `rehearse` prints one line per stage in `order` and ends `rehearsal copied — vectors are made in the background; holo migrate vectors --env <name> says when every passage has one`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **fixture_snapshot** (cli): A snapshot directory `<run>/snap` made by the real runner from the fixture world: `bin/holo migrate snapshot --source postgres://127.0.0.1:<port>/holocron_test_migrate_<run> --blobs <run>/blobs --to <run>/snap` (MOVE-004), holding the restored private cluster `<run>/snap/pg`, the three blobs under `<run>/snap/blobs`, and `manifest.json` with `dataset: fixture`.
  - the restored cluster answers 200 for `select count(*) from documents`
  - three blobs whose sha256 equal their `file_objects.content_hash`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Every exported document carries no creation writer and its share link unchanged, and a rehearsal refuses the wrong dataset [PRIMARY]

**GIVEN** a fixture snapshot `<run>/snap` made by the real `bin/holo migrate snapshot` from the 200-document fixture world, whose `manifest.json` says `dataset: fixture`  
**WHEN** the operator runs `bin/holo migrate export --snapshot <run>/snap`, the test reads `<run>/snap/bundle/` and the restored cluster's `documents`, then the operator runs `bin/holo migrate rehearse --dataset snapshot --snapshot <run>/snap --env rehearsal`  
**THEN** export exits 0 printing `documents 200 rows` and `creation writer recorded on 0 of 200 documents`; all 200 bundle documents carry `writer_client_id` and `last_editor_client_id` null and the restored cluster's own `share_token` and `is_public` (0 or 1); no passage row carries `embedding`; every `created_at` reads like `2026-11-02T00:00:00.000Z`; the manifest's row counts equal the cluster's; no chat or citations part exists; the rehearse exits 2 naming `this snapshot was taken from the fixture world (dataset fixture)` and writes nothing to the rehearsal archive

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/export.test.ts` |
| Test function | `MOVE-EXPORT-TRANSFORM` |
| Tier | `e2e` |
| Verification service | the real `bin/holo` CLI reading a real snapshot's restored Postgres 18 cluster and writing the real bundle on the filesystem |
| Surface policy | `.spec/e2e-policy/migration-runner-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/export.test.ts -t "MOVE-EXPORT-TRANSFORM"` |
| Positive example | `bin/holo migrate export --snapshot <run>/snap` prints `documents 200 rows` and `creation writer recorded on 0 of 200 documents`; every documents bundle row has `writer_client_id: null` and the share token the restored cluster holds for that id |
| RED input | today `bin/holo migrate export --snapshot <run>/snap` prints `unknown command: migrate` and exits 2; the only transform in the repo (`packages/platform/src/etl/transform.ts`) maps Convex documents into Postgres, not Postgres into D1 |

SCENARIO_SUMMARY: The operator exports a 200-document fixture snapshot and reads no creation writer and every share link unchanged in the bundle, and a rehearsal of the wrong dataset is refused before anything is written.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | Every documents row in the bundle has `writer_client_id` null when `bin/holo migrate export` has run on the fixture snapshot. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/export.test.ts -t "MOVE-EXPORT-TRANSFORM"` |
| TC-2 | Every bundle document's `share_token` equals the restored cluster's for the same id when `bin/holo migrate export` has run. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/export.test.ts -t "MOVE-EXPORT-TRANSFORM"` |
| TC-3 | `bin/holo migrate rehearse --dataset snapshot` exits 2 when the snapshot's manifest says `dataset: fixture`. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/export.test.ts -t "MOVE-EXPORT-TRANSFORM"` |

## READING LIST (canonical pattern first)

- packages/archive/migrations/0001_door_v1.sql :1-75 — the stated Postgres-to-SQLite rules and the documents columns incl. writer_client_id
- packages/archive/src/door/limits.ts :33-62 — MAX_ROW_BYTES the importer guard reads; real rows are far below it
- packages/platform/src/etl/transform.ts :1-131 — the retired Convex-to-Postgres transform: a pattern, not a path to reuse
- packages/platform/src/db/schema/documents.ts :31-67 — the device columns and their types
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md :160-172 — Authority: creation writer assigned once, pre-split null stays null

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/export.ts (NEW)
- packages/platform/src/migrate/transform.ts (NEW)
- packages/platform/src/migrate/rehearse.ts (NEW)
- packages/platform/src/migrate/stage-list.ts (MODIFY)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/migrate/export.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/migrate/bundle.ts, packages/platform/src/migrate/stages.ts and packages/platform/src/migrate/destination.ts - MOVE-011's copy contract; used as it is
- packages/platform/src/migrate/load/** - the cloudflare-workers lens's stages register themselves
- packages/platform/src/migrate/snapshot.ts and packages/platform/src/migrate/source.ts - MOVE-004's and MOVE-010's
- packages/platform/src/migrate/counts.ts and packages/platform/src/migrate/parity.ts - MOVE-006's verdict
- packages/archive/** - the export never touches the archive package; the import writes through LOAD-002

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01, CAP-SHAR-01
- **prd**: CAP-MIGR-01 (export, dialect transform); CAP-SHAR-01 (share_token and withdrawn state carried verbatim); 00-planning-defaults.md Authority (creation writer); 03-data-schema.md (writer_client_id null pre-split); 11-e2e-testing.md reference flow 5
- **provide**: `holo migrate export --snapshot <dir> [--since <iso>] [--until <iso>]` → `<dir>/bundle/` per MOVE-011's contract
- **provide**: `holo migrate rehearse --dataset fixture|snapshot --snapshot <dir> --env <name>` running `stage-list.ts` through the stage runner, last line `rehearsal copied — …`
- **provide**: the export stage registered as `{name: 'export', order: 10}` in `stage-list.ts`, with a verify that the bundle digest matches the snapshot
- **consume**: MOVE-010 snapshot layout and `openSource(<dir>)`
- **consume**: MOVE-011 bundle contract (`MOVING_TABLES`), stage runner and stage list
- **consume**: LOAD-002 `d1-import` (order 20), LOAD-004 `r2-upload` (order 30), LOAD-005 `embed-queue` (order 40), each registered in `stage-list.ts` by its own record (run-time, not compile-time)
- **boundary_contract**: writer_client_id and last_editor_client_id null on every imported document
- **boundary_contract**: share_token and is_public unchanged
- **boundary_contract**: the largest document body is 90,630 bytes and the largest passage 3,806 bytes on 2026-11-05, far under DOOR-013's `MAX_ROW_BYTES` 8,323,072, so no R2-pointer path is built; the importer's row guard (cloudflare-workers lens) refuses an oversize row by name
- **boundary_contract**: rehearse never targets the top-level production configuration

## DESIGN / CODE PATTERN

**References**

- packages/archive/migrations/0001_door_v1.sql (the D1 columns the bundle rows copy)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Authority)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (reference flow 5)

**Interaction notes**

- MODULE CONTRACT WITH LOAD (fusion F3, 2026-11-04): a stage is `{name, order, run(ctx), verify(ctx)}` with `ctx = {snapshotDir, env, bundle}`. `export` is order 10; `d1-import` 20 (LOAD-002), `r2-upload` 30 (LOAD-004), `embed-queue` 40 (LOAD-005). The runner sorts by `order`, so the order the records land in never changes the run order. `rehearse` is the only caller of the list and never waits for embedding; gate step 16 waits for it.
- THE REHEARSE OUTPUT (gate step 11): `export: 1,886 documents, 1,869 sources, 11,895 passages, 0 attachments, 1,155 file objects written to <dir>/bundle — creation writer recorded on 0 of 1,886 documents`, then the `d1-import:`, `r2-upload:` and `embed-queue:` lines the load stages return, then `rehearsal copied — vectors are made in the background; holo migrate vectors --env rehearsal says when every passage has one`; exit 0. A rerun prints `<name>: already complete — nothing changed` for every stage (gate step 12).
- THE EXPORT OUTPUT (`holo migrate export` on its own): one line per table, `documents 200 rows`, then `creation writer recorded on 0 of 200 documents`.

**Pattern:**

```ts
// packages/platform/src/migrate/transform.ts
export function toArchiveDocument(row: SourceDocument): ArchiveDocumentRow {
  return { ...copyColumns(row), writer_client_id: null, last_editor_client_id: null,
           share_token: row.share_token, is_public: row.is_public ? 1 : 0,
           created_at: row.created_at.toISOString() };
}
// packages/platform/src/migrate/stage-list.ts (this task's entry)
export const stages = [{ name: 'export', order: 10, run: runExport, verify: bundleMatchesSnapshot } /* LOAD entries follow */];
```

**Pattern source:** packages/archive/migrations/0001_door_v1.sql:1-75 (the stated Postgres-to-SQLite rules) and packages/platform/src/etl/transform.ts:1-131 (a row transform's shape, not a path to reuse)

**Anti-pattern:** Stamping the importer's client as writer; regenerating a share token; copying `embedding`; a `rehearsal complete` line printed while jobs are queued; reusing the retired Convex transform; exporting chat history or citations into the bundle.

## AGENT INSTRUCTIONS (TDD Flow)

Read `snapshot-layout.ts`, `source.ts`, `bundle.ts`, `stages.ts` and `stage-list.ts` as MOVE-010 and MOVE-011 left them. Write `packages/platform/tests/integration/migrate/export.test.ts` first and run its verify on the base tree: it fails because `bin/holo migrate export` prints `unknown command: migrate`; keep that output as RED evidence. Then write `transform.ts`, `export.ts` and `rehearse.ts`, register `export` and `rehearse` in `commands/migrate.ts` and the export stage in `stage-list.ts`, and turn AC-1 GREEN. The creation writer on the new archive itself is asserted by MOVE-006's counts flow once MOVE-006 and the load stages land; nothing here runs against a stand-in.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/export.test.ts -t "MOVE-EXPORT-TRANSFORM"` | exit non-zero: `bin/holo migrate export --snapshot <run>/snap` prints `unknown command: migrate` | the tree as it stands before this task's code, with the test written |
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/export.test.ts -t "MOVE-EXPORT-TRANSFORM"` | exit 0 | `bin/holo migrate export --snapshot <run>/snap` prints `documents 200 rows` and `creation writer recorded on 0 of 200 documents`; every documents bundle row has `writer_client_id: null` and the share token the restored cluster holds for that id |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/export.ts packages/platform/src/migrate/transform.ts packages/platform/src/migrate/rehearse.ts packages/platform/src/migrate/stage-list.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/export.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports no code from `packages/archive` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The export, the dialect transform and the `rehearse` command are the migration runner's own code (mastra lens); the load stages it runs are registered by the cloudflare-workers lens's records.

## EVIDENCE GATES

- AC-1's RED output and GREEN run log, with the bundle's documents rows and the restored cluster's share columns side by side for at least 3 ids
- no stub, no mock, no skipped test and no fake success anywhere in the diff; no whole share token printed in a log

## REVIEW CRITERIA

- AC-1 ran the real `bin/holo` CLI against a real snapshot's restored Postgres 18 cluster and wrote a real bundle; each negative control fails the stated way
- No path in `transform.ts` or `export.ts` writes a non-null `writer_client_id`, mints a share token or copies `embedding`
- `rehearse` prints no `rehearsal complete` and no `embedded` line, and refuses a missing `--env` before any network call
- The export stage is registered with `order: 10` and a verify that checks the bundle digest
- Standing reviewer `security-reviewer` reviews alongside `mastra-reviewer`: share tokens are carried, never minted, and never printed whole
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MOVE-010 (the snapshot layout and the reader of a snapshot's restored cluster), MOVE-011 (the bundle schema, stage runner and stage list it writes into)
- **Blocks:** MOVE-008

## CODING STANDARDS

- AGENTS.md
- biome.json
- lefthook.yml
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE-COMMON.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

OPEN OWNER QUESTIONS (not answered; the run asks them before it starts): question 6, whether chat history and citations stay on the old system this sprint (the plan as written: the export leaves them out because `MOVING_TABLES` does) or move now; question 2, when the full snapshot rehearsal runs and where the snapshot lives (gate steps 11 to 27 need it); question 5, the gate's 67 share tokens against the 72 the old system held on 2026-11-04 (the export carries whatever the snapshot holds).

WORDING RULING (frontend-designer section F, adopted by the lead at fusion): `rehearse` never claims vectors exist; its last line is the `rehearsal copied — …` sentence above.

REPLAYED ELSEWHERE: the record's `bound_to_flows` entry (imported documents carry no creation writer on the new archive, `creation writer recorded on 0 of 200 imported documents` read from the rehearsal D1) is asserted by FLOW-MIGR01-counts-side-by-side, whose locked test is MOVE-006's `counts.test.ts`. This task does not own that file, so it carries no criterion on it; gate steps 13 and 25 list MOVE-005 in their exercises, and the flow's obligation names MOVE-005 in `available_after`.

SIZE: the largest document body on the old system is 90,630 bytes and the largest passage 3,806 bytes (2026-11-05), far under DOOR-013's `MAX_ROW_BYTES` 8,323,072, so no oversize path is built here; LOAD-002's row guard refuses an oversize row by name.

GATE STEPS that exercise this task: 11, 12, 13, 14, 21, 23, 25, 27.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "MOVE-005",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "fixture_snapshot": {
   "description": "A snapshot directory `<run>/snap` made by the real runner from the fixture world: `bin/holo migrate snapshot --source postgres://127.0.0.1:<port>/holocron_test_migrate_<run> --blobs <run>/blobs --to <run>/snap` (MOVE-004), holding the restored private cluster `<run>/snap/pg`, the three blobs under `<run>/snap/blobs`, and `manifest.json` with `dataset: fixture`.",
   "seed_method": "cli",
   "records": [
    "the restored cluster answers 200 for `select count(*) from documents`",
    "three blobs whose sha256 equal their `file_objects.content_hash`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a fixture snapshot `<run>/snap` made by the real `bin/holo migrate snapshot` from the 200-document fixture world, whose `manifest.json` says `dataset: fixture` WHEN the operator runs `bin/holo migrate export --snapshot <run>/snap`, the test reads `<run>/snap/bundle/` and the restored cluster's `documents`, then the operator runs `bin/holo migrate rehearse --dataset snapshot --snapshot <run>/snap --env rehearsal` THEN export exits 0 printing `documents 200 rows` and `creation writer recorded on 0 of 200 documents`; all 200 bundle documents carry `writer_client_id` and `last_editor_client_id` null and the restored cluster's own `share_token` and `is_public` (0 or 1); no passage row carries `embedding`; every `created_at` reads like `2026-11-02T00:00:00.000Z`; the manifest's row counts equal the cluster's; no chat or citations part exists; the rehearse exits 2 naming `this snapshot was taken from the fixture world (dataset fixture)` and writes nothing to the rehearsal archive",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/export.test.ts",
   "test_function": "MOVE-EXPORT-TRANSFORM",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/export.test.ts -t \"MOVE-EXPORT-TRANSFORM\"",
   "positive_example": "`bin/holo migrate export --snapshot <run>/snap` prints `documents 200 rows` and `creation writer recorded on 0 of 200 documents`; every documents bundle row has `writer_client_id: null` and the share token the restored cluster holds for that id",
   "red_input": "today `bin/holo migrate export --snapshot <run>/snap` prints `unknown command: migrate` and exits 2; the only transform in the repo (`packages/platform/src/etl/transform.ts`) maps Convex documents into Postgres, not Postgres into D1",
   "test_tier": "e2e",
   "verification_service": "the real `bin/holo` CLI reading a real snapshot's restored Postgres 18 cluster and writing the real bundle on the filesystem",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/migration-runner-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real `bin/holo` CLI reading a real snapshot's restored Postgres 18 cluster and writing the real bundle on the filesystem",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the transform stamps the importer's client as writer, so `creation writer recorded on 200 of 200 documents`",
      "share tokens are regenerated, so a bundle row's `share_token` differs from the restored cluster's for the same id",
      "the `embedding` column is copied, so a passage row carries a 1024-number array",
      "the dataset guard is absent, so `rehearse --dataset snapshot` proceeds on a fixture snapshot"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "file_artifact",
      "db_query"
     ],
     "examples": [
      "`creation writer recorded on 0 of 200 documents`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves every row of the snapshot becomes an archive row with no creation writer and its share token and live state unchanged, and that a rehearsal cannot run on the wrong dataset",
     "examples": [
      "a Postgres-to-SQLite row transform writing JSONL parts and a manifest"
     ]
    },
    "cases": [
     {
      "start_ref": "fixture_snapshot",
      "action": {
       "actor": "cli_user",
       "steps": [
        "`bin/holo migrate export --snapshot <run>/snap`",
        "read `<run>/snap/bundle/documents.jsonl`, `passages.jsonl` and the bundle manifest",
        "read `select id::text, share_token, is_public from documents` through `openSource('<run>/snap')`"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code 0",
        "`documents 200 rows`",
        "`creation writer recorded on 0 of 200 documents`",
        "200 documents rows, each with `writer_client_id: null` and `last_editor_client_id: null`",
        "for every id, the bundle's `share_token` and `is_public` (0/1) equal the restored cluster's `share_token` and `is_public`",
        "no passages row with an `embedding` key",
        "every `created_at` matching `^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$`",
        "the bundle manifest's `rows` per table equal the restored cluster's `count(*)`"
       ],
       "must_not_observe": [
        "`documents 0 rows`",
        "a documents row with a non-null `writer_client_id`",
        "a share token absent from the restored cluster",
        "a `chat_messages.jsonl`, `conversations.jsonl` or `citations.jsonl` part in the bundle"
       ]
      }
     },
     {
      "start_ref": "fixture_snapshot",
      "action": {
       "actor": "cli_user",
       "steps": [
        "`bin/holo migrate rehearse --dataset snapshot --snapshot <run>/snap --env rehearsal`"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code 2",
        "`this snapshot was taken from the fixture world (dataset fixture)`"
       ],
       "must_not_observe": [
        "`rehearsal copied`",
        "any `rehearsal/rehearsal.json` checkpoint written",
        "a rehearsal D1 documents count above 0"
       ]
      }
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "Every documents row in the bundle has `writer_client_id` null when `bin/holo migrate export` has run on the fixture snapshot.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/export.test.ts -t \"MOVE-EXPORT-TRANSFORM\"",
   "positive_example": "200 rows in `<run>/snap/bundle/documents.jsonl`, each with `\"writer_client_id\": null`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Every bundle document's `share_token` equals the restored cluster's for the same id when `bin/holo migrate export` has run.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/export.test.ts -t \"MOVE-EXPORT-TRANSFORM\"",
   "positive_example": "for each id, the bundle's `share_token` and `is_public` equal `select share_token, is_public from documents` on the restored cluster"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`bin/holo migrate rehearse --dataset snapshot` exits 2 when the snapshot's manifest says `dataset: fixture`.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/export.test.ts -t \"MOVE-EXPORT-TRANSFORM\"",
   "positive_example": "`this snapshot was taken from the fixture world (dataset fixture)` and exit 2, with the rehearsal D1 still at 0 documents"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/migrate/export.ts (NEW)",
   "packages/platform/src/migrate/transform.ts (NEW)",
   "packages/platform/src/migrate/rehearse.ts (NEW)",
   "packages/platform/src/migrate/stage-list.ts (MODIFY)",
   "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
   "packages/platform/tests/integration/migrate/export.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/platform/src/migrate/bundle.ts, packages/platform/src/migrate/stages.ts and packages/platform/src/migrate/destination.ts - MOVE-011's copy contract; used as it is",
   "packages/platform/src/migrate/load/** - the cloudflare-workers lens's stages register themselves",
   "packages/platform/src/migrate/snapshot.ts and packages/platform/src/migrate/source.ts - MOVE-004's and MOVE-010's",
   "packages/platform/src/migrate/counts.ts and packages/platform/src/migrate/parity.ts - MOVE-006's verdict",
   "packages/archive/** - the export never touches the archive package; the import writes through LOAD-002"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->
