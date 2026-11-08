# LOAD-001 — The rehearsal stack exists apart from preview and production, with a Cloudflare API client, a command that empties it again, and a private-stack factory the load tests build on

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Wave: B
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0

Commit: fcf04b1901d329b83f1e4340e4d9e12939b7e72e
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** The gate compares the old system's counts with the new archive's counts, so the new archive must start empty and hold only the migrated corpus. Preview cannot serve: it already holds 100 documents, 4,564 passages and 5,026 vectors from the Sprint 01 and Sprint 02 gates (read-only SELECT and `wrangler vectorize info`, 2026-11-04), and the door has no delete tool to empty it.

**Why it matters.** Steps 8 to 31 of the gate run against `--env rehearsal`, and every other LOAD task builds its test stack with this task's factory and talks to Cloudflare through this task's API client. Without a command that empties the rehearsal archive, no step can be walked twice.

**Current.** `packages/archive/wrangler.jsonc` declares production and `env.preview` only, and `check-deploy-migrations.mjs` checks two environments. No resource named `holocron-archive-rehearsal`, `holocron-files-rehearsal` or `holocron-archive-passages-rehearsal` exists, `packages/platform/src/migrate/load/` does not exist, and `bin/holo migrate reset` is not a command.

**Desired.** An `env.rehearsal` block restates every binding and var and names its own D1, bucket and index. The three resources exist, carry the production schema (migrations 0001 to 0003) and are empty. A D1 REST client sends bound-parameter batches in one transaction. `createPrivateStack(runId)` builds and destroys a throwaway stack. `holo migrate reset --env rehearsal` returns the rehearsal archive to empty and refuses every other environment.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Add `env.rehearsal` to `packages/archive/wrangler.jsonc` and restate every binding and var in it, because wrangler inherits none: name `holocron-archive-rehearsal`, `workers_dev` true, the every-minute cron `* * * * *`, D1 `DB` on `holocron-archive-rehearsal` with `migrations_dir` `migrations`, R2 `FILES` on `holocron-files-rehearsal`, Vectorize `VECTORIZE` on `holocron-archive-passages-rehearsal` with `remote` true, the `AI` binding, and the vars `DOOR_URL` and `PUBLIC_DOCS_ORIGIN`.
- MUST: Create the three metadata indexes `category`, `research_type` and `status` (string) before any vector exists: Vectorize indexes metadata only for vectors written after the index is created.
- MUST: Send every D1 write through the REST client as `{sql, params}` statements with bound parameters in one transaction per batch, and retry HTTP 429 and 5xx with backoff, naming the final failure.
- MUST: Make `resetArchive` delete in an order that leaves no tombstone behind, keep `client_keys`, `embedding_state`, `fulcrum_deliveries`, `delivery_staging_*` and `research_requests`, and wait until `vectorCount` reads 0 before it prints success.
- NEVER: Set `DOOR_MODE` in `env.rehearsal`, reuse the preview database id, or name a preview or production resource anywhere in the rehearsal block.
- NEVER: Print `CLOUDFLARE_API_TOKEN`, a bearer header or any key in output, logs or an evidence file.
- NEVER: Let `reset` run against production or preview: refuse before any request.
- NEVER: Delete, recreate or alter a preview or production resource from this task or its tests.
- STRICTLY: Create the real rehearsal resources once, on the operator's account, only after the open token question below is answered; the tests then read them, they do not recreate them.
- STRICTLY: Fail closed when `CLOUDFLARE_API_TOKEN` or the Wrangler login is missing: a skipped test is a failed task.
- STRICTLY: Name every throwaway resource `holocron-archive-it-<run>` or `holocron-files-it-<run>` so `destroy()` and a leftover sweep can find it.
- STRICTLY: Keep `packages/platform` free of imports from `packages/archive` source: read `wrangler.jsonc` as data.

## SPECIFICATION

**Objective:** Give the rehearsal its own D1, R2 bucket and Vectorize index in the operator's Cloudflare account, a Cloudflare API client, a private-stack factory for the load tests, and a command that empties the rehearsal archive again.

**Success state:** `load-foundation.test.ts` passes its three cases: the account reads back the 1024-dimension cosine index with its three metadata indexes and a database that is not preview's; a 150,000-byte value round-trips through one bound parameter and a failed batch commits nothing; `resetArchive` empties a loaded private stack but keeps its `client_keys`, and `bin/holo migrate reset --env production` exits 2.

## WHY REQUIRED

Every gate step that reads the rehearsal archive (steps 0 to 11 of this lens) and every record LOAD-002 to LOAD-006 need a D1, an R2 bucket and a Vectorize index that start empty and hold only the migrated corpus. Preview cannot serve: it already holds 100 documents, 4,564 passages and 5,026 vectors from the Sprint 01 and Sprint 02 gates, so the gate's source-equals-destination counts could never read equal there, and the door has no delete tool to empty it. The gate also starts the load from an empty archive more than once, and the door has no delete tool, so `holo migrate reset --env rehearsal` (step 8 of the final list) is how the rehearsal returns to empty; no step can run twice without it.

## IMPLEMENTATION STEPS

1. Add an `env.rehearsal` block to `packages/archive/wrangler.jsonc` that restates every binding and var, because wrangler inherits none of them: name `holocron-archive-rehearsal`, `workers_dev` true, the every-minute cron `* * * * *`, D1 binding `DB` on database `holocron-archive-rehearsal` with `migrations_dir` `migrations`, R2 binding `FILES` on bucket `holocron-files-rehearsal`, Vectorize binding `VECTORIZE` on index `holocron-archive-passages-rehearsal` with `remote` true, the `AI` binding, and vars `DOOR_URL` `https://holocron-archive-rehearsal.justin-d51.workers.dev/mcp` and `PUBLIC_DOCS_ORIGIN` `https://docs.holocrnlib.com`. Do not set `DOOR_MODE`.
2. Create the resources in the operator's account: `wrangler d1 create holocron-archive-rehearsal`, `wrangler r2 bucket create holocron-files-rehearsal`, `wrangler vectorize create holocron-archive-passages-rehearsal --dimensions=1024 --metric=cosine`, then `wrangler vectorize create-metadata-index` for `category`, `research_type` and `status` (type string) before any vector exists, because Vectorize indexes metadata only for vectors written after the index is created. Write the returned D1 id into the block.
3. Apply the schema with `npx wrangler d1 migrations apply DB --env rehearsal --remote`, then deploy with `npx wrangler deploy --env rehearsal`. Leave the content tables empty.
4. Add `{ label: 'rehearsal', args: ['--env', 'rehearsal'] }` to `ENVIRONMENTS` in `packages/archive/scripts/check-deploy-migrations.mjs` so a rehearsal that is behind `migrations/` fails the check.
5. Write `packages/platform/src/migrate/load/cf-api.ts`: a client that reads `CLOUDFLARE_API_TOKEN` and the account id from `packages/archive/wrangler.jsonc`, sends a batch of `{sql, params}` statements to the D1 REST `query` endpoint in one transaction with bound parameters, retries HTTP 429 and 5xx with backoff and names the final failure, and wraps `wrangler vectorize info` and `list-vectors --json` (cursor pages of 1000) and `wrangler r2 object put` and `get --remote`. It never prints the token.
6. Write `packages/platform/tests/integration/migrate/harness/private-stack.ts`: `createPrivateStack(runId)` creates the throwaway D1, Vectorize index (with its three metadata indexes) and R2 bucket of fixture `private_stack`, applies the package migrations, and returns the names with a `destroy()` that deletes all three and is called in afterAll.
7. Write `packages/platform/src/migrate/load/reset.ts`: `resetArchive(target)` deletes the R2 objects named by the target D1's `file_objects.r2_key` (`wrangler r2 object delete --remote`), then deletes rows from `document_assets`, `embedding_jobs`, `passages`, `sources`, `documents`, `file_objects` and `vector_tombstones` in that order through the D1 REST client, then deletes every vector id that `list-vectors` pages through (`wrangler vectorize delete-vectors`, batches of 100) and polls `vectorize info` up to 300 seconds until `vectorCount` is 0. It leaves `client_keys`, `embedding_state`, `fulcrum_deliveries`, `delivery_staging_*` and `research_requests` untouched.
8. Register `holo migrate reset --env <name>` in `packages/platform/src/cli/commands/migrate.ts` (MOVE-010 created the group). It accepts only `--env rehearsal`; with no `--env` it prints MOVE-011's production sentence, and with `--env production` or `--env preview` it exits 2 printing `holo migrate reset: only the rehearsal archive can be emptied` before any network call. On success it prints `rehearsal archive emptied: documents 0, passages 0, file objects 0, vectors 0` and exits 0.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **private_stack** (cli): A private Cloudflare stack the test builds for itself through the LOAD-001 factory: D1 `holocron-archive-it-<run>` with migrations 0001, 0002 and 0003 applied by `wrangler d1 migrations apply --remote`, a Vectorize index `holocron-archive-it-<run>` (1024 dimensions, cosine, metadata indexes category, research_type, status), and an R2 bucket `holocron-files-it-<run>`. All three are deleted in afterAll.
  - 0 rows in documents, sources, passages, file_objects, document_assets and embedding_jobs
  - vectorCount 0 on the index
  - 0 objects in the bucket
- **private_stack_absent** (cli): The operator's Cloudflare account before LOAD-001: wrangler.jsonc declares production and env.preview only, and no resource named holocron-archive-rehearsal, holocron-files-rehearsal or holocron-archive-passages-rehearsal exists.
  - 0 resources with a `-rehearsal` suffix in `wrangler d1 list`, `wrangler r2 bucket list` and `wrangler vectorize list`
  - `env.rehearsal` absent from wrangler.jsonc
- **reset_world** (cli): The LOAD-001 private stack after a small load written through the D1 REST client and wrangler: 3 documents, 5 passages, 1 file_objects row whose `files/<content_hash>` object is in the private bucket, 1 embedding_jobs row, 1 vector (a 1024-number vector written with `wrangler vectorize insert`), and the 1 client_keys row the migrations seed or the test adds.
  - 3 rows in documents, 5 in passages, 1 in file_objects, 1 in embedding_jobs, 1 in client_keys
  - vectorCount 1 on the index
  - 1 object in the private bucket

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The rehearsal stack exists apart from preview and production [PRIMARY]

**GIVEN** the operator's account before this task, where `wrangler.jsonc` declares production and `env.preview` only and no `-rehearsal` resource exists  
**WHEN** `env.rehearsal` is added, the D1, bucket and index are created with their metadata indexes, migrations 0001 to 0003 are applied and the Worker is deployed  
**THEN** the account reads back a 1024-dimension cosine index with the metadata indexes category, research_type and status, `No migrations to apply!`, and a database id that is neither preview's nor production's; `env.rehearsal` names no `DOOR_MODE`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-foundation.test.ts` |
| Test function | `LOAD-001-STACK` |
| Tier | `integration` |
| Verification service | the operator's real Cloudflare account through the pinned wrangler CLI: D1, R2, Vectorize and the deployed `holocron-archive-rehearsal` Worker |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-STACK"` |
| Positive example | with the stack created, `wrangler vectorize get holocron-archive-passages-rehearsal --json` shows `"dimensions": 1024` and `"metric": "cosine"`, `list-metadata-index` shows category, research_type and status, `wrangler d1 info holocron-archive-rehearsal` exits 0, and the config names no `DOOR_MODE` var in `env.rehearsal` |
| RED input | today `env.rehearsal` is absent from wrangler.jsonc and `npx wrangler vectorize get holocron-archive-passages-rehearsal` exits non-zero with an index-not-found error |

SCENARIO_SUMMARY: Real wrangler reads back the rehearsal index, database and migrations from the account and the config names no DOOR_MODE.

### AC-2 — The Cloudflare API client sends bound parameters in one transaction and the factory leaves nothing behind

**GIVEN** a private stack from `createPrivateStack(runId)`  
**WHEN** the client sends a two-statement batch whose second statement repeats a primary key, then a single 150,000-byte row, then `destroy()` runs  
**THEN** the failed batch leaves `n` 0 and names `UNIQUE constraint failed: documents.id`, the single row reads back `150000` bytes, a wrong token names `CF_API_AUTH` without the token, and no `holocron-archive-it-` name is listed afterwards

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-foundation.test.ts` |
| Test function | `LOAD-001-CF-API` |
| Tier | `integration` |
| Verification service | the real Cloudflare D1 REST API against a private D1 the factory creates, and the real wrangler CLI for Vectorize and R2 |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-CF-API"` |
| Positive example | `createPrivateStack` then the client's batch writes one row whose 150,000-byte TEXT value travels as a bound parameter, and `SELECT length(CAST(payload AS BLOB))` reads back `150000`; a deliberately wrong token yields a named `CF_API_AUTH` failure with no token text |
| RED input | today `packages/platform/src/migrate/load/cf-api.ts` does not exist, and a literal `INSERT` of a 150 KB string through `wrangler d1 execute --file` is refused by D1 with a statement-too-long error |

SCENARIO_SUMMARY: A 150 KB value travels as one bound parameter, a failed batch commits nothing, and the factory deletes its three resources.

### AC-3 — The rehearsal archive can be emptied again and only the rehearsal archive

**GIVEN** the private stack loaded with 3 documents, 5 passages, 1 file object with its bucket object, 1 embedding job, 1 vector and 1 client key (`reset_world`)  
**WHEN** `resetArchive` runs on it, then `bin/holo migrate reset --env production` and `--env preview` run  
**THEN** every content table, `vector_tombstones` and the index read 0, the bucket object is gone, `client_keys` still counts 1, and both refusals exit 2 printing `only the rehearsal archive can be emptied` before any request

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-foundation.test.ts` |
| Test function | `LOAD-001-RESET` |
| Tier | `integration` |
| Verification service | a real private D1, Vectorize index and R2 bucket from the LOAD-001 factory, the real Cloudflare D1 REST API and wrangler, and the real `bin/holo` binary for the refusal |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-RESET"` |
| Positive example | after `resetArchive` on the loaded private stack, `SELECT count(*)` is 0 for documents, passages, file_objects, embedding_jobs and vector_tombstones, `wrangler vectorize info` reads `vectorCount` 0, the bucket no longer holds the object, `client_keys` still has its 1 row, and `bin/holo migrate reset --env production` exits 2 printing `only the rehearsal archive can be emptied` |
| RED input | today `bin/holo migrate reset --env rehearsal` is not a command, and a private stack loaded with 3 documents, 5 passages, 1 file object and 1 vector keeps all of them; a reset that deletes `documents` before `passages`, or that skips the vector listing, leaves passages, a tombstone or a vector behind |

SCENARIO_SUMMARY: A loaded private stack is emptied in the order that leaves no tombstone, keeps its client key, and the two non-rehearsal environments are refused.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- `npx wrangler vectorize get holocron-archive-passages-rehearsal --json` reports 1024 dimensions and cosine, and `list-metadata-index` lists exactly category, research_type and status
- `npx wrangler d1 migrations list DB --env rehearsal --remote` prints `No migrations to apply!`
- `node packages/archive/scripts/check-deploy-migrations.mjs` exits 0 and names three environments
- `createPrivateStack` followed by `destroy()` leaves no `holocron-archive-it-` name in `wrangler d1 list`, `wrangler vectorize list` or `wrangler r2 bucket list`
- the D1 REST client writes a 100 KB string through one bound parameter and reads it back byte for byte
- `resetArchive` on a loaded private stack leaves 0 rows in documents, passages, file_objects, embedding_jobs and vector_tombstones, `vectorCount` 0, the loaded object gone from the bucket, and the same number of `client_keys` and `embedding_state` rows as before
- `bin/holo migrate reset --env production` and `--env preview` each exit 2 with `only the rehearsal archive can be emptied` and send no request

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `wrangler vectorize get holocron-archive-passages-rehearsal --json` reports 1024 dimensions when the stack exists. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-STACK"` |
| TC-2 | `wrangler vectorize get holocron-archive-passages-rehearsal --json` reports metric cosine when the stack exists. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-STACK"` |
| TC-3 | `list-metadata-index` names exactly category, research_type and status when it is run on the rehearsal index. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-STACK"` |
| TC-4 | `env.rehearsal` holds no `DOOR_MODE` var when `wrangler.jsonc` is read as data. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-STACK"` |
| TC-5 | The rehearsal `database_id` differs from the preview id when `wrangler.jsonc` is read as data. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-STACK"` |
| TC-6 | The rehearsal `database_id` differs from the production id when `wrangler.jsonc` is read as data. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-STACK"` |
| TC-7 | `wrangler d1 migrations list DB --env rehearsal --remote` prints `No migrations to apply!` when it runs after the deploy. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-STACK"` |
| TC-8 | The batch names `UNIQUE constraint failed: documents.id` when its second statement repeats the first row's id. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-CF-API"` |
| TC-9 | `n` is 0 after the batch when its second statement repeats the first row's id. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-CF-API"` |
| TC-10 | A 150,000-byte value reads back as `bytes` `150000` when it is sent as one bound parameter. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-CF-API"` |
| TC-11 | The client names `CF_API_AUTH` when it is given a wrong token. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-CF-API"` |
| TC-12 | The client prints no token text when it is given a wrong token. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-CF-API"` |
| TC-13 | No `holocron-archive-it-` name is listed by the three `list` commands when `destroy()` has run. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-CF-API"` |
| TC-14 | Every content table counts 0 when `resetArchive` has run on the loaded private stack. | AC-3 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-RESET"` |
| TC-15 | `vectorCount` reads 0 when `resetArchive` returns. | AC-3 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-RESET"` |
| TC-16 | `client_keys` keeps its 1 row when `resetArchive` has run. | AC-3 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-RESET"` |
| TC-17 | `bin/holo migrate reset --env production` exits 2 printing `only the rehearsal archive can be emptied` when it runs. | AC-3 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-RESET"` |
| TC-18 | `bin/holo migrate reset --env preview` exits 2 printing `only the rehearsal archive can be emptied` when it runs. | AC-3 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-RESET"` |

## READING LIST (canonical pattern first)

- packages/archive/wrangler.jsonc :55-113 — the preview block: every binding and var env.rehearsal restates
- packages/archive/scripts/check-deploy-migrations.mjs :40-85 — ENVIRONMENTS and the remote migration check that gains a rehearsal entry
- packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts :224-300 — how the index and its metadata indexes are created and read back with wrangler
- packages/archive/migrations/0001_door_v1.sql :23-37 — client_keys, the table reset must keep
- packages/archive/migrations/0003_embedding_and_research.sql :40-72 — embedding_state and the vector_tombstones table and delete trigger that fix reset's delete order
- packages/platform/src/cli/holo.ts :1-60 — how the CLI dispatches a top-level command to a commands/ module
- packages/platform/src/cli/commands/clients.ts :1-60 — how `--env` resolves a door and a D1 from wrangler.jsonc

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/wrangler.jsonc (MODIFY)
- packages/archive/scripts/check-deploy-migrations.mjs (MODIFY)
- packages/platform/src/migrate/load/cf-api.ts (NEW)
- packages/platform/src/migrate/load/reset.ts (NEW)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/migrate/harness/private-stack.ts (NEW)
- packages/platform/tests/integration/migrate/load-foundation.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/src/** - the door and the embedding worker are Sprint 01 and Sprint 02's; this task adds no Worker code
- packages/archive/migrations/** - the rehearsal takes migrations 0001 to 0003 as they are
- packages/platform/src/migrate/*.ts outside load/ - MOVE's modules
- packages/web/** - untouched
- any preview or production resource - read-only

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01, CAP-EMBD-01
- **prd**: UC-MIGR-01 AC-2, T-MIGR-002, CAP-MIGR-01, risk 1
- **provide**: `env.rehearsal` in `packages/archive/wrangler.jsonc`: D1 `holocron-archive-rehearsal`, R2 `holocron-files-rehearsal`, Vectorize `holocron-archive-passages-rehearsal` (1024 dimensions, cosine, metadata indexes category, research_type, status), Worker `holocron-archive-rehearsal`, `DOOR_URL` `https://holocron-archive-rehearsal.justin-d51.workers.dev/mcp`
- **provide**: `packages/platform/src/migrate/load/cf-api.ts`: the D1 REST batch client (bound parameters, one transaction), D1 reads, Vectorize `info`, `list-vectors` and `delete-vectors` wrappers, R2 `object put`, `get` and `delete` wrappers
- **provide**: `createPrivateStack(runId)` and its `destroy()` in `tests/integration/migrate/harness/private-stack.ts`
- **provide**: `resetArchive(target)` in `load/reset.ts` and `holo migrate reset --env rehearsal`, which prints `rehearsal archive emptied: documents 0, passages 0, file objects 0, vectors 0`
- **consume**: the `holo migrate` command group in `packages/platform/src/cli/commands/migrate.ts` (MOVE-010)
- **consume**: Sprint 01's `holo clients issue --env <name>`, which resolves the rehearsal door from `env.rehearsal` with no code change
- **consume**: migrations 0001 to 0003 of `packages/archive/migrations/` and Sprint 02's `EMBEDDING_SPACE_ID` space (read, never edited)
- **boundary_contract**: the rehearsal archive shares no resource with preview or production
- **boundary_contract**: `reset` never deletes `client_keys`: the read key issued at gate step 9 survives a second reset
- **boundary_contract**: `reset` removes the R2 objects that the D1 rows it is about to delete name; it does not list the bucket (wrangler has no object listing)
- **boundary_contract**: every throwaway resource is deleted by `destroy()` in afterAll

## DESIGN / CODE PATTERN

- Reference: packages/archive/wrangler.jsonc (env.preview)
- Reference: ~/Projects/brain/.rosetta/docs/cloudflare-workers/d1.md (REST query endpoint, 30 s limit, bound parameters)
- Reference: .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Embedding identity)
- ORDER: read env.preview; create D1, bucket and index; create the three metadata indexes; write the env.rehearsal block with the returned D1 id; apply migrations 0001 to 0003 with `wrangler d1 migrations apply DB --env rehearsal --remote`; deploy with `wrangler deploy --env rehearsal`.
- WHY REST AND NOT `wrangler d1 execute --file`: DOOR-013 measured that a literal statement caps at 100 KB while one bound parameter carries 8,388,608 bytes; a batch is one transaction, so a chunk commits whole or not at all.
- RESET ORDER: R2 objects named by `file_objects.r2_key`, then `document_assets`, `embedding_jobs`, `passages`, `sources`, `documents`, `file_objects`, then `vector_tombstones` (the passages delete trigger writes them), then every vector id that `list-vectors` pages through, in `delete-vectors` batches of 100, then poll `vectorize info` up to 300 seconds until `vectorCount` is 0.
- CEILING: an R2 object never recorded in D1 survives a reset; gate step 15's bucket counters would show it.

## AGENT INSTRUCTIONS (TDD Flow)

Read `wrangler.jsonc`, `check-deploy-migrations.mjs` and the Sprint 02 embedding stack test as they are on main. This task is INFRA with `tdd_mode` skipped, but capture each proof's RED input anyway before you write its code: `LOAD-001-STACK` before the resources exist, `LOAD-001-CF-API` before `cf-api.ts` exists, `LOAD-001-RESET` before `reset.ts` exists. Create the real resources once, then write the client, the factory and `reset`, and run the three cases with the commands below. The test file spawns real wrangler and fails closed without a Cloudflare login.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-STACK"` | exit non-zero: `env.rehearsal` is absent and `wrangler vectorize get holocron-archive-passages-rehearsal` reports no such index | the tree as it stands before this task's code, with the test written |
| RED AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-CF-API"` | exit non-zero: `cf-api.ts` does not exist; a literal 150 KB INSERT through `wrangler d1 execute --file` is refused as too long | the tree as it stands before this task's code, with the test written |
| RED AC-3 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-RESET"` | exit non-zero: `bin/holo migrate reset` is not a command and the loaded private stack keeps its rows | the tree as it stands before this task's code, with the test written |
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-STACK"` | exit 0 | with the stack created, `wrangler vectorize get holocron-archive-passages-rehearsal --json` shows `"dimensions": 1024` and `"metric": "cosine"`, `list-metadata-index` shows category, research_type and status, `wrangler d1 info holocron-archive-rehearsal` exits 0, and the config names no `DOOR_MODE` var in `env.rehearsal` |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-CF-API"` | exit 0 | `createPrivateStack` then the client's batch writes one row whose 150,000-byte TEXT value travels as a bound parameter, and `SELECT length(CAST(payload AS BLOB))` reads back `150000`; a deliberately wrong token yields a named `CF_API_AUTH` failure with no token text |
| GREEN AC-3 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t "LOAD-001-RESET"` | exit 0 | after `resetArchive` on the loaded private stack, `SELECT count(*)` is 0 for documents, passages, file_objects, embedding_jobs and vector_tombstones, `wrangler vectorize info` reads `vectorCount` 0, the bucket no longer holds the object, `client_keys` still has its 1 row, and `bin/holo migrate reset --env production` exits 2 printing `only the rehearsal archive can be emptied` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/wrangler.jsonc packages/archive/scripts/check-deploy-migrations.mjs packages/platform/src/migrate/load/cf-api.ts packages/platform/src/migrate/load/reset.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/harness/private-stack.ts packages/platform/tests/integration/migrate/load-foundation.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports nothing from `packages/archive` source |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: A rehearsal D1, R2 bucket and Vectorize index, the D1 REST client and the empty-again command are Cloudflare Workers platform work on wrangler environments and account resources.

## EVIDENCE GATES

- the three cases' logs under `.tmp/LOAD-001/cycle-N/`, each holding the wrangler read-backs and no token
- `wrangler d1 list`, `wrangler vectorize list` and `wrangler r2 bucket list` output after `destroy()`, holding no `holocron-archive-it-` name
- the remote migration apply and deploy output for `env.rehearsal`
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- `env.rehearsal` restates every binding, names no `DOOR_MODE`, and shares no resource id with preview or production
- the Vectorize index was created at 1024 dimensions, cosine, with its three metadata indexes before any vector
- every D1 write in `cf-api.ts` is a bound parameter inside one transaction; no literal value is built into SQL
- `reset` refuses production and preview before a request, deletes in the order that leaves no tombstone, and never touches `client_keys`
- no file under `packages/platform` imports `packages/archive` source (`pnpm fallow:boundaries`)
- `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MOVE-010 (the `holo migrate` group in commands/migrate.ts that `reset` registers in)
- **Blocks:** LOAD-002, LOAD-004, LOAD-005, MOVE-008

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/.rosetta/docs/cloudflare-workers/README.md
- ~/Projects/brain/.rosetta/docs/cloudflare-workers/anti-patterns.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

OPEN OWNER QUESTION (not decided): does the `CLOUDFLARE_API_TOKEN` on the machine that runs the rehearsal carry Edit permission for D1, R2 and Vectorize on account `d5110b1895ee190e145c0c8756f49879`? The D1 REST client needs it, and Wrangler's browser login alone does not give a script that token. The implementer asks it before creating resources.

WHY A NEW `env.rehearsal` AND NOT A RESET OF PREVIEW: preview holds another sprint's gate evidence and Sprint 02 is still running against it; the door has no delete tool; and the second-provider rebuild in LOAD-006 needs a second index anyway.

`reset` is the one wire in `packages/platform/src/cli/commands/migrate.ts` this task owns. MOVE-010 creates the group; the other records each register one command of their own and keep the others.

Gate steps that observe this task: 8 (reset), 9 (the read key on the empty rehearsal archive), 10, 19 (`vectors`), 20 and 21 (the door's answers on the rehearsal door).

WORDING: the reset line and the refusal are the strings steps 8 asserts. The step-8 sentence names no secret. Numbers of 1,000 or more are written with thousands separators in human lines.

Sprint 01 tests this task changes: none. `check-deploy-migrations.mjs` gains a rehearsal entry; no Sprint 01 test asserts the count of environments.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LOAD-001",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": false,
  "requires_red_evidence": false,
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
  "private_stack_absent": {
   "description": "The operator's Cloudflare account before LOAD-001: wrangler.jsonc declares production and env.preview only, and no resource named holocron-archive-rehearsal, holocron-files-rehearsal or holocron-archive-passages-rehearsal exists.",
   "seed_method": "cli",
   "records": [
    "0 resources with a `-rehearsal` suffix in `wrangler d1 list`, `wrangler r2 bucket list` and `wrangler vectorize list`",
    "`env.rehearsal` absent from wrangler.jsonc"
   ]
  },
  "reset_world": {
   "description": "The LOAD-001 private stack after a small load written through the D1 REST client and wrangler: 3 documents, 5 passages, 1 file_objects row whose `files/<content_hash>` object is in the private bucket, 1 embedding_jobs row, 1 vector (a 1024-number vector written with `wrangler vectorize insert`), and the 1 client_keys row the migrations seed or the test adds.",
   "seed_method": "cli",
   "records": [
    "3 rows in documents, 5 in passages, 1 in file_objects, 1 in embedding_jobs, 1 in client_keys",
    "vectorCount 1 on the index",
    "1 object in the private bucket"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the operator's account before this task, where `wrangler.jsonc` declares production and `env.preview` only and no `-rehearsal` resource exists WHEN `env.rehearsal` is added, the D1, bucket and index are created with their metadata indexes, migrations 0001 to 0003 are applied and the Worker is deployed THEN the account reads back a 1024-dimension cosine index with the metadata indexes category, research_type and status, `No migrations to apply!`, and a database id that is neither preview's nor production's; `env.rehearsal` names no `DOOR_MODE`",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-foundation.test.ts",
   "test_function": "LOAD-001-STACK",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-STACK\"",
   "positive_example": "with the stack created, `wrangler vectorize get holocron-archive-passages-rehearsal --json` shows `\"dimensions\": 1024` and `\"metric\": \"cosine\"`, `list-metadata-index` shows category, research_type and status, `wrangler d1 info holocron-archive-rehearsal` exits 0, and the config names no `DOOR_MODE` var in `env.rehearsal`",
   "red_input": "today `env.rehearsal` is absent from wrangler.jsonc and `npx wrangler vectorize get holocron-archive-passages-rehearsal` exits non-zero with an index-not-found error",
   "test_tier": "integration",
   "verification_service": "the operator's real Cloudflare account through the pinned wrangler CLI: D1, R2, Vectorize and the deployed `holocron-archive-rehearsal` Worker",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the operator's real Cloudflare account through the pinned wrangler CLI: D1, R2, Vectorize and the deployed `holocron-archive-rehearsal` Worker",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "env.rehearsal is missing or shares the preview database id, so rehearsal rows land in preview",
      "the Vectorize index was created without its metadata indexes, so a filtered search later returns nothing",
      "the check reads wrangler.jsonc only and never asks the account, so a block that names resources which do not exist passes",
      "the Worker deploys with DOOR_MODE read-only inherited, so no rehearsal write is ever accepted",
      "the step under test is a no-op that reports success while the real store stays empty"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the three rehearsal resources exist in the account, are empty of content, carry the production schema and are distinct from preview",
     "examples": [
      "wrangler JSON read-back of the index",
      "d1 migrations list output"
     ]
    },
    "cases": [
     {
      "start_ref": "private_stack_absent",
      "action": {
       "actor": "cli_user",
       "steps": [
        "read `packages/archive/wrangler.jsonc` with `Bun.JSONC` and take `env.rehearsal`",
        "run `npx wrangler vectorize get holocron-archive-passages-rehearsal --json`, `npx wrangler vectorize list-metadata-index holocron-archive-passages-rehearsal --json`, `npx wrangler d1 info holocron-archive-rehearsal --json` and `npx wrangler r2 bucket info holocron-files-rehearsal`",
        "run `npx wrangler d1 migrations list DB --env rehearsal --remote`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`env.rehearsal.d1_databases[0].database_name` is `holocron-archive-rehearsal` and its `database_id` differs from the preview id `e79af9cc-4b2f-474d-900d-05d55d2a9bd4` and the production id `118d915f-2bfc-4b6c-aae5-8664d4d38925`",
        "the Vectorize read-back shows `\"dimensions\": 1024`, `\"metric\": \"cosine\"` and the metadata indexes `category`, `research_type`, `status`",
        "the migrations list prints `No migrations to apply!`",
        "`env.rehearsal.vars` holds `DOOR_URL` ending `/holocron-archive-rehearsal.justin-d51.workers.dev/mcp` and no `DOOR_MODE`"
       ],
       "must_not_observe": [
        "`DOOR_MODE` anywhere in `env.rehearsal`",
        "the preview bucket name `holocron-files-preview` in `env.rehearsal`",
        "an index-not-found or database-not-found message from wrangler",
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
   "description": "GIVEN a private stack from `createPrivateStack(runId)` WHEN the client sends a two-statement batch whose second statement repeats a primary key, then a single 150,000-byte row, then `destroy()` runs THEN the failed batch leaves `n` 0 and names `UNIQUE constraint failed: documents.id`, the single row reads back `150000` bytes, a wrong token names `CF_API_AUTH` without the token, and no `holocron-archive-it-` name is listed afterwards",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-foundation.test.ts",
   "test_function": "LOAD-001-CF-API",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-CF-API\"",
   "positive_example": "`createPrivateStack` then the client's batch writes one row whose 150,000-byte TEXT value travels as a bound parameter, and `SELECT length(CAST(payload AS BLOB))` reads back `150000`; a deliberately wrong token yields a named `CF_API_AUTH` failure with no token text",
   "red_input": "today `packages/platform/src/migrate/load/cf-api.ts` does not exist, and a literal `INSERT` of a 150 KB string through `wrangler d1 execute --file` is refused by D1 with a statement-too-long error",
   "test_tier": "integration",
   "verification_service": "the real Cloudflare D1 REST API against a private D1 the factory creates, and the real wrangler CLI for Vectorize and R2",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real Cloudflare D1 REST API against a private D1 the factory creates, and the real wrangler CLI for Vectorize and R2",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the client builds literal SQL, so a 150 KB value is refused by the 100 KB statement cap",
      "a failed batch commits half its statements, so the read-back count is not 0 after a deliberate constraint failure",
      "the client prints the Authorization header on failure",
      "the factory never deletes, so a `holocron-archive-it-` name remains after afterAll"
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
     "range": "anything that proves the client sends bound parameters in a transaction, names its failures without the token, and the factory leaves nothing behind",
     "examples": [
      "a read-back of the byte length through the same client",
      "wrangler list output after destroy"
     ]
    },
    "cases": [
     {
      "start_ref": "private_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "create the stack, then send one batch of two statements: an INSERT into `documents` with a 150,000-byte `content` bound parameter, and an INSERT into `documents` that repeats the first row's `id` so it violates the primary key",
        "read back `SELECT count(*) AS n FROM documents`",
        "send one batch with the 150,000-byte row alone and read `SELECT length(CAST(content AS BLOB)) AS bytes FROM documents`",
        "call `destroy()` and list D1, Vectorize and R2 names"
       ]
      },
      "end_state": {
       "must_observe": [
        "after the two-statement batch `n` is `0` and the failure names `UNIQUE constraint failed: documents.id`",
        "after the single-row batch `bytes` is `150000`",
        "after `destroy()` no name starting `holocron-archive-it-` is listed by `wrangler d1 list`, `wrangler vectorize list` or `wrangler r2 bucket list`"
       ],
       "must_not_observe": [
        "`n` of `1` after the failed batch",
        "the token value in any output line",
        "a statement-too-long error on the bound-parameter write",
        "the start state unchanged: an empty store with `0` rows written"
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
   "description": "GIVEN the private stack loaded with 3 documents, 5 passages, 1 file object with its bucket object, 1 embedding job, 1 vector and 1 client key (`reset_world`) WHEN `resetArchive` runs on it, then `bin/holo migrate reset --env production` and `--env preview` run THEN every content table, `vector_tombstones` and the index read 0, the bucket object is gone, `client_keys` still counts 1, and both refusals exit 2 printing `only the rehearsal archive can be emptied` before any request",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-foundation.test.ts",
   "test_function": "LOAD-001-RESET",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-RESET\"",
   "positive_example": "after `resetArchive` on the loaded private stack, `SELECT count(*)` is 0 for documents, passages, file_objects, embedding_jobs and vector_tombstones, `wrangler vectorize info` reads `vectorCount` 0, the bucket no longer holds the object, `client_keys` still has its 1 row, and `bin/holo migrate reset --env production` exits 2 printing `only the rehearsal archive can be emptied`",
   "red_input": "today `bin/holo migrate reset --env rehearsal` is not a command, and a private stack loaded with 3 documents, 5 passages, 1 file object and 1 vector keeps all of them; a reset that deletes `documents` before `passages`, or that skips the vector listing, leaves passages, a tombstone or a vector behind",
   "test_tier": "integration",
   "verification_service": "a real private D1, Vectorize index and R2 bucket from the LOAD-001 factory, the real Cloudflare D1 REST API and wrangler, and the real `bin/holo` binary for the refusal",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "a real private D1, Vectorize index and R2 bucket from the LOAD-001 factory, the real Cloudflare D1 REST API and wrangler, and the real `bin/holo` binary for the refusal",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the reset deletes documents first, so the passages delete trigger writes vector_tombstones that stay behind",
      "the reset skips the vector listing, so the index keeps a vector for a passage that no longer exists and the later completeness check reads `extra 1`",
      "the reset deletes `client_keys`, so the migration-parity key stops working",
      "the reset accepts `--env production` or `--env preview`, so one typo empties a live archive",
      "the step under test is a no-op that prints the success line while the store keeps its rows"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "db_query",
      "api_response"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves every migrated table, the bucket objects and the vectors are gone, the keys survive, and a non-rehearsal environment is refused before any request",
     "examples": [
      "count read-backs through the D1 REST client",
      "wrangler vectorize info output",
      "bin/holo refusal output"
     ]
    },
    "cases": [
     {
      "start_ref": "reset_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "call `resetArchive` on the private stack",
        "read `SELECT count(*)` for documents, passages, file_objects, embedding_jobs, vector_tombstones and client_keys, run `wrangler vectorize info` and list the bucket",
        "run `bin/holo migrate reset --env production` and `bin/holo migrate reset --env preview`"
       ]
      },
      "end_state": {
       "must_observe": [
        "every content table counts `0`, `vector_tombstones` counts `0`, `client_keys` counts `1`",
        "`vectorCount` is `0`",
        "the bucket listing no longer names the `files/<content_hash>` object",
        "both refusals exit `2` and print `only the rehearsal archive can be emptied`"
       ],
       "must_not_observe": [
        "a passages or vector_tombstones row after the reset",
        "a request sent to Cloudflare by either refusal",
        "the start state unchanged: 3 documents still present, a store that is not empty after the reset"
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
   "description": "`wrangler vectorize get holocron-archive-passages-rehearsal --json` reports 1024 dimensions when the stack exists.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-STACK\"",
   "positive_example": "`\"dimensions\": 1024`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`wrangler vectorize get holocron-archive-passages-rehearsal --json` reports metric cosine when the stack exists.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-STACK\"",
   "positive_example": "`\"metric\": \"cosine\"`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`list-metadata-index` names exactly category, research_type and status when it is run on the rehearsal index.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-STACK\"",
   "positive_example": "three names and no `is_public`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`env.rehearsal` holds no `DOOR_MODE` var when `wrangler.jsonc` is read as data.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-STACK\"",
   "positive_example": "`env.rehearsal.vars` holds `DOOR_URL` and `PUBLIC_DOCS_ORIGIN` only"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The rehearsal `database_id` differs from the preview id when `wrangler.jsonc` is read as data.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-STACK\"",
   "positive_example": "not `e79af9cc-4b2f-474d-900d-05d55d2a9bd4`"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The rehearsal `database_id` differs from the production id when `wrangler.jsonc` is read as data.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-STACK\"",
   "positive_example": "not `118d915f-2bfc-4b6c-aae5-8664d4d38925`"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "`wrangler d1 migrations list DB --env rehearsal --remote` prints `No migrations to apply!` when it runs after the deploy.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-STACK\"",
   "positive_example": "the line `No migrations to apply!`"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The batch names `UNIQUE constraint failed: documents.id` when its second statement repeats the first row's id.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-CF-API\"",
   "positive_example": "the constraint name in the failure"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "`n` is 0 after the batch when its second statement repeats the first row's id.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-CF-API\"",
   "positive_example": "`n` of `0` after the failed batch"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "A 150,000-byte value reads back as `bytes` `150000` when it is sent as one bound parameter.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-CF-API\"",
   "positive_example": "`SELECT length(CAST(content AS BLOB))` returns `150000`"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "The client names `CF_API_AUTH` when it is given a wrong token.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-CF-API\"",
   "positive_example": "one `CF_API_AUTH` line"
  },
  {
   "id": "TC-12",
   "type": "test_criterion",
   "description": "The client prints no token text when it is given a wrong token.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-CF-API\"",
   "positive_example": "no token characters in any output"
  },
  {
   "id": "TC-13",
   "type": "test_criterion",
   "description": "No `holocron-archive-it-` name is listed by the three `list` commands when `destroy()` has run.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-CF-API\"",
   "positive_example": "empty lists for the prefix"
  },
  {
   "id": "TC-14",
   "type": "test_criterion",
   "description": "Every content table counts 0 when `resetArchive` has run on the loaded private stack.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-RESET\"",
   "positive_example": "documents, passages, file_objects, embedding_jobs and vector_tombstones all `0`"
  },
  {
   "id": "TC-15",
   "type": "test_criterion",
   "description": "`vectorCount` reads 0 when `resetArchive` returns.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-RESET\"",
   "positive_example": "`vectorize info` shows `vectorCount` 0"
  },
  {
   "id": "TC-16",
   "type": "test_criterion",
   "description": "`client_keys` keeps its 1 row when `resetArchive` has run.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-RESET\"",
   "positive_example": "`SELECT count(*) FROM client_keys` is `1`"
  },
  {
   "id": "TC-17",
   "type": "test_criterion",
   "description": "`bin/holo migrate reset --env production` exits 2 printing `only the rehearsal archive can be emptied` when it runs.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-RESET\"",
   "positive_example": "exit `2` and no request sent"
  },
  {
   "id": "TC-18",
   "type": "test_criterion",
   "description": "`bin/holo migrate reset --env preview` exits 2 printing `only the rehearsal archive can be emptied` when it runs.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-foundation.test.ts -t \"LOAD-001-RESET\"",
   "positive_example": "exit `2` and no request sent"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/wrangler.jsonc (MODIFY)",
   "packages/archive/scripts/check-deploy-migrations.mjs (MODIFY)",
   "packages/platform/src/migrate/load/cf-api.ts (NEW)",
   "packages/platform/src/migrate/load/reset.ts (NEW)",
   "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
   "packages/platform/tests/integration/migrate/harness/private-stack.ts (NEW)",
   "packages/platform/tests/integration/migrate/load-foundation.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/src/** - the door and the embedding worker are Sprint 01 and Sprint 02's; this task adds no Worker code",
   "packages/archive/migrations/** - the rehearsal takes migrations 0001 to 0003 as they are",
   "packages/platform/src/migrate/*.ts outside load/ - MOVE's modules",
   "packages/web/** - untouched",
   "any preview or production resource - read-only"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->

## Handoff

```json
{"task":"LOAD-001","commit_sha":"9cb1f87d96d1b26ed8745820849f1ac5b5958748","done":"Re-verified LOAD-001's committed work in place at b094985 (branch kb-run-sprint/sprint-04-watch-the-move-and-know-it-worked/LOAD-001, clean tree, no new commit, no product edit) by re-running each of the three AC verify commands verbatim against the real account. All three exit 0: LOAD-001-STACK reads env.rehearsal back from packages/archive/wrangler.jsonc as data (D1 holocron-archive-rehearsal at 59ca8df2-df62-419a-bc5f-0e985383be24, R2 holocron-files-rehearsal, Vectorize holocron-archive-passages-rehearsal bound remote, the AI binding, the every-minute cron, DOOR_URL/PUBLIC_DOCS_ORIGIN and no DOOR_MODE) and then asks the account itself, which reports the index at 1024 dimensions cosine with exactly the category/research_type/status string metadata indexes, `No migrations to apply!` on `--env rehearsal --remote`, a database uuid equal to the id the block names and different from preview's and production's, an empty bucket, and the rehearsal Worker deployed at version fe829d6e-2c5b-4744-a233-52a9b02ee258 at 100%; LOAD-001-CF-API builds a throwaway stack through createPrivateStack, proves one D1 REST batch is one transaction (a repeated primary key is refused with `UNIQUE constraint failed: documents.id` and count(*) then reads 0), round-trips 150000 bytes through one bound parameter, names a wrong token `CF_API_AUTH` with no token text, and leaves no `holocron-archive-it-` name after destroy(); LOAD-001-RESET loads a private stack (3 documents, 5 passages, 1 source, 1 file object plus its bucket object, 1 embedding job, 1 vector, 1 client key), empties it through resetArchive to 0 rows in every content table and 0 tombstones with vectorCount 0 and the bucket object gone while client_keys keeps its row, proves a second reset is a no-op, refuses `--env production` and `--env preview` with exit 2 printing `holo migrate reset: only the rehearsal archive can be emptied`, and runs the real `bin/holo migrate reset --env rehearsal` to exit 0 printing `rehearsal archive emptied: documents 0, passages 0, file objects 0, vectors 0`. Lint, `pnpm typecheck` and `pnpm fallow:boundaries` also exit 0 at this commit, `git diff --name-only main...HEAD` is exactly the seven WRITE-ALLOWED paths, and a live account sweep now shows the three rehearsal resources and no `-it-` leftovers. One verification-checklist item still cannot read exit 0: `node packages/archive/scripts/check-deploy-migrations.mjs` refuses on production because production's D1 is missing 0003_embedding_and_research.sql, which this task may not fix (preview and rehearsal both pass).","deviations":["The RED artifacts in implementer-cycle-1/red/ were captured by the earlier session of this same task (cycle 1), not re-captured here: re-taking a RED now would require deleting the real rehearsal resources, which this task forbids. Each RED is genuine — LOAD-001-STACK failed with `wrangler.jsonc declares env.rehearsal: expected undefined to be defined` plus wrangler's bucket-not-exist refusal; LOAD-001-CF-API failed with `Cannot find module '../../../src/migrate/load/cf-api.ts'`; LOAD-001-RESET failed with `Cannot find module '../../../src/migrate/load/reset.ts'`.","No new commit: the tree is clean at b094985, every verify passed, and no product code was edited in this session.","AC-3 additionally runs `bin/holo migrate reset --env rehearsal` against the real (empty) rehearsal archive and asserts the exact success line, which the AC's own THEN clause does not require — the success branch would otherwise be unproven.","AC-1 logs the rehearsal content counts (all 0 today) without asserting them, so a later gate run that loads the archive does not break the case; the AC's must_observe list contains no emptiness assertion.","reset does not return on the first `vectorCount` of 0: measured on wrangler 4.127.1 a delete enqueued at T read 0 immediately and read 1 again a moment later. It requires three consecutive reads that agree with an empty `list-vectors` before returning, still inside the spec's 300-second poll.","check-deploy-migrations.mjs gained a `--rehearsal` selector alongside the environment entry, to keep `--preview`/`--production` symmetric.","The reset fixture inserts one `sources` row (passages need a source_id) in addition to the listed 3 documents / 5 passages / 1 file object / 1 embedding job / 1 vector / 1 client key.","Not deployed to production. The change adds an environment and a script entry; it alters no production binding, var or Worker code, and the task forbids altering a production resource. Only the rehearsal Worker was deployed, and it is still live at version fe829d6e at 100%.","Evidence files for this session live under evidence/implementer-cycle-1b/green/ (three verbatim verify logs, three raw case logs copied out of .tmp/LOAD-001/cycle-1/, and four supplementary gates)."],"concerns":["Checklist item `node packages/archive/scripts/check-deploy-migrations.mjs exits 0` is still NOT met: production's D1 `holocron-archive` is missing `0003_embedding_and_research.sql` (preview and rehearsal both print `No migrations to apply!`). This is not this task's doing and not this task's to fix (NEVER alter a production resource). Repair when authorized: `cd packages/archive && npx wrangler d1 apply DB --remote` — precisely, `npx wrangler d1 migrations apply DB --remote`. Until then the sprint's three-environment checklist item cannot read exit 0.","LOAD-001-RESET's last step empties the REAL rehearsal archive (`bin/holo migrate reset --env rehearsal`). It was empty when this ran (it printed 0/0/0/0), but any later task that runs this case after the gate has loaded the rehearsal corpus will wipe that corpus. Run LOAD-001-RESET only against a rehearsal archive that is meant to be emptied.","`wrangler` now prints, on every rehearsal command, a warning that the top-level `DOOR_MODE` var is not restated in `env.rehearsal.vars`. That is deliberate and required by the task (a rehearsal that carried the write lock would answer ARCHIVE_READ_ONLY), but a later reader will mistake the warning for misconfiguration.","`reset` deletes only the R2 objects named by `file_objects.r2_key` (wrangler has no object listing), so an object never recorded in D1 survives — the ceiling the task itself records for gate step 15.","Vectorize `vectorCount` is not monotonic while a mutation is pending (observed 1 -> 0 -> 1 after a delete here), which any later LOAD task that polls the count must allow for; `reset` already compensates with three agreeing reads.","The private-stack factory writes a per-run wrangler config into `.tmp/LOAD-001/private-stacks/<run>/` and applies migrations with `--remote --config`; `destroy()` removes that directory, so it never edits the package's own wrangler.jsonc."],"findings":["At b094985 the three verify commands exit 0 against the real account in 6.7 s (STACK), 16.6 s (CF-API) and 108.1 s (RESET), not in a fast local lane: the runs create and delete real D1 databases, Vectorize indexes with metadata indexes, and R2 buckets on account d5110b1895ee190e145c0c8756f49879.","Fresh account read-back after the runs: `wrangler vectorize get holocron-archive-passages-rehearsal --json` returns `\"dimensions\": 1024`, `\"metric\": \"cosine\"`; `list-metadata-index` returns exactly category, research_type, status, all String; `wrangler d1 info holocron-archive-rehearsal --json` returns uuid 59ca8df2-df62-419a-bc5f-0e985383be24 with 19 tables; `wrangler r2 bucket info holocron-files-rehearsal` returns `object_count: 0`; `wrangler deployments status --name holocron-archive-rehearsal --json` returns version fe829d6e-2c5b-4744-a233-52a9b02ee258 at 100%.","No throwaway resource survived: `wrangler d1 list --json` and `wrangler vectorize list --json` filtered to `-it-` return nothing, and `wrangler r2 bucket list` names only holocron-files-rehearsal — matching the in-case `throwaway names after destroy() → []`.","The owner question in NOTES is answered for this machine: the stored wrangler OAuth login is accepted as a bearer on `POST /accounts/<id>/d1/database/<uuid>/query`, so no CLOUDFLARE_API_TOKEN is required here; `CLOUDFLARE_API_TOKEN` still takes precedence when set.","A D1 REST `batch` is one transaction as documented: this run's repeated primary key returned HTTP 400 with `UNIQUE constraint failed: documents.id: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_PRIMARYKEY)` and `SELECT count(*)` then read `{\"n\":0}`.","`wrangler r2 bucket list` has no `--json` in 4.127.1 and `wrangler d1 create` has no `--json` either — the factory parses `database_id` out of the create output and the leftover sweep parses `name:` lines.","`pnpm typecheck` (tsgo --noEmit), `pnpm fallow:boundaries` and the task's biome lint line all exit 0 at this commit; biome reported `Checked 7 files … No fixes applied`, so the lint gate is a no-op on an already-clean tree."],"scope_impact":[{"target":"packages/archive/wrangler.jsonc","found":"MODIFY","change":"adds env.rehearsal restating every binding and var; shares no id, bucket or index with preview or production; carries no DOOR_MODE"},{"target":"packages/archive/scripts/check-deploy-migrations.mjs","found":"MODIFY","change":"ENVIRONMENTS gains a `rehearsal` entry (and a `--rehearsal` selector), so a behind-migrations rehearsal fails the deploy check"},{"target":"packages/platform/src/migrate/load/cf-api.ts","found":"NEW","change":"D1 REST batch client with bound {sql, params} in one transaction, 429/5xx backoff, CF_API_AUTH on a missing or refused credential with the token never printed, plus wrangler-backed Vectorize/R2 wrappers; archive config is read as JSONC data, never imported"},{"target":"packages/platform/src/migrate/load/reset.ts","found":"NEW","change":"resetArchive(target) deletes named R2 objects, then one transaction in the order document_assets, embedding_jobs, passages, sources, documents, file_objects, vector_tombstones, then every listed vector in batches of 100, then waits for a stable empty index, leaving client_keys/embedding_state/fulcrum_deliveries/delivery_staging_*/research_requests untouched"},{"target":"packages/platform/src/cli/commands/migrate.ts","found":"MODIFY","change":"registers `reset`, refuses production/preview before any request with exit 2, prints the step-8 success line"},{"target":"packages/platform/tests/integration/migrate/harness/private-stack.ts","found":"NEW","change":"createPrivateStack(runId) with a real destroy() over D1/index/bucket, names prefixed holocron-archive-it-/holocron-files-it-"},{"target":"packages/platform/tests/integration/migrate/load-foundation.test.ts","found":"NEW","change":"LOAD-001-STACK, LOAD-001-CF-API, LOAD-001-RESET against real services, failing closed without PLATFORM_IT=1"}],"feedback":["Record in the task's NOTES that this machine needs no CLOUDFLARE_API_TOKEN for the D1 REST client (the stored wrangler OAuth login works), and that the real blocker for the sprint checklist is production's missing 0003 — otherwise a later session will re-litigate both.","Add to the Cloudflare Workers KB that Vectorize `vectorCount` is non-monotonic while a mutation is pending: a single zero is not proof that an index is empty; three reads that agree with `list-vectors` are.","Add to the sprint's gate notes that LOAD-001-RESET empties the real rehearsal archive as its last step, so it must not be re-run between a load and the gate steps that measure that load."]}
```
