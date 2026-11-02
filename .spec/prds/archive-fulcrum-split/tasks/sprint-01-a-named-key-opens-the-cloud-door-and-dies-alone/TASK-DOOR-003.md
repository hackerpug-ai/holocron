# DOOR-003 — Create the D1 schema for clients, documents, passages, sources, figures, deliveries and embedding intent

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: C
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 00498f7c58ee2b3e2b77dd86b1326fe59a83427b

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** The door has no tables. **Why it matters.** Every tool, the CLI and the later import read these columns. **Current.** The device schema lives in packages/platform/src/db/schema (Postgres). **Desired.** A forward-only SQLite migration with the device's names.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: keep the device's column names so the later import is a dialect change, not a rename: uuid and timestamps become TEXT, jsonb becomes JSON TEXT, vector columns drop
- MUST: make `client_keys.name` and `fulcrum_deliveries.deliveryId` unique; `client_keys` holds `clientId, name, scopes, key_hash, key_hint, created_at, last_used_at, revoked_at`; `documents` holds `writer_client_id`
- MUST: build the FTS5 index over `passages` with the external-content pattern, plus insert, update and delete triggers that keep it in step
- MUST: create `embedding_jobs` keyed by document revision and embedding-space revision (`embeddingSpaceRevision`)
- MUST: apply migration 0001 to the local, preview and production databases and keep the output under .tmp/DOOR-003/
- MUST: name the test with the token `DOOR-003-MIGRATION` at the start of its it() title so `-t` selects exactly one test
- NEVER: store a key secret anywhere: only `key_hash`; `key_hint` is `holo_` plus an ellipsis and the last four characters of an issued secret, or the literal `imported`
- NEVER: write a rollback migration: migrations are forward-only
- NEVER: add `research_requests`, `hive_reports` or `mutation_journal`; the sprints that first use them add them
- NEVER: edit packages/platform or packages/web
- STRICTLY: only migrations/0001_door_v1.sql and the test file are written
- STRICTLY: the test uses a temp `--persist-to` directory per run, never the shared `.wrangler` state, and never the remote databases

## SPECIFICATION

**Objective:** Write migration 0001 for the door: clients, documents with their writer, passages with an FTS5 index, sources, document assets, file objects, deliveries and embedding jobs.

**Success state:** On a fresh local D1, `wrangler d1 migrations apply DB --local` creates the 8 tables; duplicate client names and duplicate delivery ids are refused; an FTS5 match returns the inserted passage; a second apply reports 0 migrations to apply; the same migration is applied to preview and production.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **fresh_local_d1** (cli): fresh local D1 persisted to a temp dir, no migrations applied, no tables
  - 0 tables in sqlite_master

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Migration 0001 builds the schema on a real local D1 and enforces its keys

**GIVEN** fresh_local_d1 and DOOR-002, DOOR-021 and DOOR-016 landed
**WHEN** the test applies migration 0001 with `wrangler d1 migrations apply DB --local`, inserts two clients named `gate-a`, two deliveries with id `gate-d1`, one document and passage, and applies the migrations a second time
**THEN** the 8 tables exist, both duplicate inserts fail with the named UNIQUE errors, the FTS5 match for `heliograph` returns 1 row, `client_keys` has no secret column, and the second apply reports 0 migrations to apply

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door003-migration.test.ts` |
| Test function | `DOOR-003-MIGRATION` |
| Tier | `integration` |
| Verification service | `wrangler local D1 (miniflare SQLite) driven by the real wrangler CLI` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: wrangler local D1 (miniflare SQLite) driven by the real wrangler CLI
- **negative control** — would fail if:
  - migration omits the unique constraint on client_keys.name
  - the FTS5 index is not created or not populated
  - migration is not forward-only and re-applies
  - schema stores the plaintext secret
- **evidence**: stdout, db_query (capture required: True)
- **case 1** — start `fresh_local_d1` · actor: cli_user
  - step: wrangler d1 migrations apply DB --local --persist-to <tmp> --config packages/archive/wrangler.jsonc
  - step: wrangler d1 execute: INSERT client_keys name 'gate-a' with key_hash = sha256 of 'holo_probe' and key_hint 'holo_…wxyz'; INSERT a second client_keys row named 'gate-a'
  - step: INSERT two fulcrum_deliveries rows with deliveryId 'gate-d1'
  - step: INSERT a documents row and a passages row with text 'heliograph relay', then SELECT from the FTS5 table MATCH 'heliograph'
  - step: re-run migrations apply
  - must_observe: 8 tables exist: `client_keys`, `documents`, `passages`, `sources`, `document_assets`, `file_objects`, `fulcrum_deliveries`, `embedding_jobs`
  - must_observe: second client_keys insert fails with 'UNIQUE constraint failed: client_keys.name'
  - must_observe: second fulcrum_deliveries insert fails with 'UNIQUE constraint failed: fulcrum_deliveries.deliveryId'
  - must_observe: FTS5 MATCH 'heliograph' returns 1 row
  - must_observe: `client_keys` has columns `key_hash`, `key_hint`, `last_used_at`, `revoked_at` and no column named `secret`
  - must_observe: second migrations apply reports 0 migrations to apply
  - must_not_observe: no such table
  - must_not_observe: a second row named gate-a
  - must_not_observe: FTS5 MATCH returns 0 rows

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | All 8 named tables exist after the first apply. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION` |
| TC-2 | A second client named gate-a fails with UNIQUE constraint failed: client_keys.name. | AC-1 | error_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION` |
| TC-3 | A second delivery with id gate-d1 fails with UNIQUE constraint failed: fulcrum_deliveries.deliveryId. | AC-1 | error_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION` |
| TC-4 | The FTS5 match for heliograph returns 1 row after a passage insert. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION` |
| TC-5 | client_keys stores key_hash and key_hint and has no plaintext secret column. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION` |
| TC-6 | Applying migrations twice leaves the schema unchanged and reports 0 to apply. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION` |

## READING LIST (canonical pattern first)

- `.spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md` :1-64 - table list, unique keys, D1 limits
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :1-138 - Authority, Delivery, Embedding identity
- `packages/platform/src/db/schema/documents.ts` :1-60 - device column names to keep
- `packages/platform/src/db/schema/fulcrum.ts` :1-60 - delivery-adjacent device columns
- `packages/web/wrangler.jsonc` :37-49 - how this repo declares a D1 binding
- `packages/archive/wrangler.jsonc` :whole file - binding DB and migrations_dir written by DOOR-002

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/migrations/0001_door_v1.sql (NEW)
- packages/archive/tests/sprint-01/door003-migration.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/**
- packages/web/**

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01, CAP-DELIV-01, CAP-EMBD-01
- **provide**: client_keys (clientId, unique name, scopes, key_hash, key_hint, created_at, last_used_at, revoked_at)
- **provide**: documents with writer_client_id; passages with an FTS5 index; sources, document_assets, file_objects
- **provide**: fulcrum_deliveries with a unique deliveryId and a payload digest
- **provide**: embedding_jobs keyed by document revision and embedding-space revision
- **consume**: production D1 binding (DOOR-002)
- **consume**: preview D1 binding (DOOR-021)
- **consume**: device table shapes in packages/platform/src/db
- **boundary_contract**: migrations are forward-only, so a code rollback never needs a schema rollback
- **boundary_contract**: key secrets are stored only as hashes; key_hint holds a display string, never enough of a secret to use it

## DESIGN / CODE PATTERN

- ORDER: write the test, capture RED (no tables), write the migration, GREEN, then apply to preview and production and keep the outputs.
- REMOTE APPLY: `pnpm -C packages/archive exec wrangler d1 migrations apply DB --env preview --remote`, then the same without `--env` for production. Gate step 2 (`holo clients issue`) proves the tables on preview; DOOR-018 proves production.

**Pattern:** One numbered SQL migration applied by wrangler; the test drives the real wrangler CLI against a temp local D1.

**Pattern source:** packages/platform/src/db/schema/documents.ts:1-60 (names to keep); wrangler d1 migrations documentation

**Anti-pattern:** a plaintext key column; a unique index added in a later migration; testing against an in-memory SQLite that is not D1.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/DOOR-003/cycle-1/red/`, then the migration, then refactor. Never write the migration before its RED is on disk. The test runs through packages/archive/vitest.config.ts (DOOR-016): it must collect tests/sprint-01/*.test.ts and must not start wrangler dev for this file.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION` | 1 test passes, 0 fail |
| preview apply | `pnpm -C packages/archive exec wrangler d1 migrations list DB --env preview --remote` | 0 migrations to apply |
| production apply | `pnpm -C packages/archive exec wrangler d1 migrations list DB --remote` | 0 migrations to apply |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/tests/sprint-01/door003-migration.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Owns D1 migrations; every door tool in this sprint reads or writes these tables.

## EVIDENCE GATES

- RED and GREEN logs under .tmp/DOOR-003/cycle-N/
- preview and production apply outputs captured
- no stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- unique constraints exist in migration 0001 itself
- no plaintext secret column
- FTS5 uses the external-content pattern with sync triggers
- the test used a temp persist dir and the real wrangler CLI
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-002, DOOR-021, DOOR-016
- Blocks: DOOR-005, DOOR-013, DOOR-023, CLI-102, DOOR-007

## CODING STANDARDS

- packages/archive/AGENTS.md if present
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: issued-client-persists-in-list. Gate steps 1, 2 and 6 exercise this task.
- FUSION F4: the test runs through `pnpm -C packages/archive exec vitest run`, which reads DOOR-016's packages/archive/vitest.config.ts; DOOR-016 is therefore in depends_on.
- The remote apply is an action with captured evidence, not a separate AC: its proof is gate step 2 on preview and DOOR-018 on production.
- Credential note: the remote apply needs the operator's Cloudflare login with D1 scope.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-003",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "fresh_local_d1": {
   "description": "fresh local D1 persisted to a temp dir, no migrations applied, no tables",
   "seed_method": "cli",
   "records": [
    "0 tables in sqlite_master"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN fresh_local_d1 and DOOR-002, DOOR-021 and DOOR-016 landed WHEN the test applies migration 0001 with `wrangler d1 migrations apply DB --local`, inserts two clients named `gate-a`, two deliveries with id `gate-d1`, one document and passage, and applies the migrations a second time THEN the 8 tables exist, both duplicate inserts fail with the named UNIQUE errors, the FTS5 match for `heliograph` returns 1 row, `client_keys` has no secret column, and the second apply reports 0 migrations to apply",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door003-migration.test.ts",
   "test_function": "DOOR-003-MIGRATION",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION",
   "test_tier": "integration",
   "verification_service": "wrangler local D1 (miniflare SQLite) driven by the real wrangler CLI",
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "wrangler local D1 (miniflare SQLite) driven by the real wrangler CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "migration omits the unique constraint on client_keys.name",
      "the FTS5 index is not created or not populated",
      "migration is not forward-only and re-applies",
      "schema stores the plaintext secret"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "db_query"
     ],
     "examples": [
      "wrangler d1 execute --json output rows"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "fresh_local_d1",
      "action": {
       "actor": "cli_user",
       "steps": [
        "wrangler d1 migrations apply DB --local --persist-to <tmp> --config packages/archive/wrangler.jsonc",
        "wrangler d1 execute: INSERT client_keys name 'gate-a' with key_hash = sha256 of 'holo_probe' and key_hint 'holo_\u2026wxyz'; INSERT a second client_keys row named 'gate-a'",
        "INSERT two fulcrum_deliveries rows with deliveryId 'gate-d1'",
        "INSERT a documents row and a passages row with text 'heliograph relay', then SELECT from the FTS5 table MATCH 'heliograph'",
        "re-run migrations apply"
       ]
      },
      "end_state": {
       "must_observe": [
        "8 tables exist: `client_keys`, `documents`, `passages`, `sources`, `document_assets`, `file_objects`, `fulcrum_deliveries`, `embedding_jobs`",
        "second client_keys insert fails with 'UNIQUE constraint failed: client_keys.name'",
        "second fulcrum_deliveries insert fails with 'UNIQUE constraint failed: fulcrum_deliveries.deliveryId'",
        "FTS5 MATCH 'heliograph' returns 1 row",
        "`client_keys` has columns `key_hash`, `key_hint`, `last_used_at`, `revoked_at` and no column named `secret`",
        "second migrations apply reports 0 migrations to apply"
       ],
       "must_not_observe": [
        "no such table",
        "a second row named gate-a",
        "FTS5 MATCH returns 0 rows"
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
   "description": "All 8 named tables exist after the first apply.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "A second client named gate-a fails with UNIQUE constraint failed: client_keys.name.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "A second delivery with id gate-d1 fails with UNIQUE constraint failed: fulcrum_deliveries.deliveryId.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The FTS5 match for heliograph returns 1 row after a passage insert.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "client_keys stores key_hash and key_hint and has no plaintext secret column.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Applying migrations twice leaves the schema unchanged and reports 0 to apply.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/migrations/0001_door_v1.sql",
   "packages/archive/tests/sprint-01/door003-migration.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-003",
  "commit_sha": "00498f7c58ee2b3e2b77dd86b1326fe59a83427b",
  "done": "Added the door's first forward-only D1 schema in packages/archive/migrations/0001_door_v1.sql and its integration proof in packages/archive/tests/sprint-01/door003-migration.test.ts. The migration creates client_keys (unique name, key_hash/key_hint only, no plaintext secret), documents with writer_client_id, passages with an external-content FTS5 index plus insert/update/delete sync triggers, sources, document_assets, file_objects (content address + r2_key), fulcrum_deliveries with a unique deliveryId and payload digest, and embedding_jobs keyed by documentRevision plus embeddingSpaceRevision. RED was captured against a fresh local D1 with no migration, then GREEN through the real wrangler 4.127.1 CLI; the test uses a run-scoped --persist-to temp directory and never the shared .wrangler state or a remote database. Migration 0001 was then applied to the local persisted D1, preview D1 holocron-archive-preview, and production D1 holocron-archive; both remote listings now report no migrations to apply, and both remote databases expose passages_fts with its three triggers. Lint and typecheck pass, and the commit carries only the two WRITE-ALLOWED files.",
  "deviations": [],
  "concerns": [
    "Sprint 02's EMB-001 plans snake_case retry columns on embedding_jobs (embedding_space_id, last_error, completed_at, next_attempt_at). Migration 0001 already carries camelCase attempts/lastError/completedAt/embeddingSpaceId, so EMB-001 must map or reuse those rather than add duplicate concept columns when it reads the landed migration.",
    "The unique index on client_keys.key_hash is stricter than the task's named constraints; it makes bearer resolution unambiguous. A future flow that deliberately lets two client names share one hash would require a forward migration.",
    "The second-apply assertion matches the real wrangler wording '✅ No migrations to apply!' case-insensitively; a future wrangler rewording would need the test updated, not the schema."
  ],
  "findings": [
    "Cloudflare D1 accepts FTS5 external-content tables with the porter unicode61 tokenizer and insert/update/delete triggers: the same 33-command migration applied on both remote databases, and passages_fts plus passages_fts_ai/ad/au are present on preview and production.",
    "Both remote databases were empty (0 tables) before the apply and remain consistent with the file; the second apply on local, preview and production all report 0 migrations to apply."
  ],
  "scope_impact": [
    {
      "target": "packages/archive",
      "found": "No migrations directory and no door schema existed; wrangler.jsonc from DOOR-002 already declared the DB binding, migrations_dir and the preview environment from DOOR-021, and both remote D1 databases had 0 tables.",
      "change": "Added migrations/0001_door_v1.sql (8 named tables, the two named UNIQUE keys, FTS5 external-content index over passages with insert/update/delete triggers, embedding_jobs composite key) and tests/sprint-01/door003-migration.test.ts; applied 0001 to the local, preview and production D1 databases and verified both remotes report 0 migrations to apply."
    }
  ],
  "feedback": []
}
```
