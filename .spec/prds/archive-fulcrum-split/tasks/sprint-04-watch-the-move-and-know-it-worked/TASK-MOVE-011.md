# MOVE-011 — The copy contract: the import bundle, the stage runner that checkpoints and resumes a rehearsal, and the read-only reader of a rehearsal archive

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Sequence: 4 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** No reader of a Cloudflare archive exists in `packages/platform` (the only D1 reader is the archive lane's local `d1Rows()`), nothing records which stage of a rehearsal finished, and no shape says what the export writes and the load stages read.

**Why it matters.** FLOW-MIGR01-counts-side-by-side and FLOW-MIGR01-mismatch-holds read each destination count from the rehearsal D1, bucket and index; the mismatch flow's restore case needs `holo migrate rehearse` to fill exactly the one missing object on a rerun; and the export (MOVE-005) and the cloudflare-workers lens's D1 import, R2 upload and embed queue can only be built at the same time against one bundle and one runner.

**Current.** `packages/archive/tests/harness/holo-cli.ts` reads a local `--persist-to` D1 through `d1Rows()` with a SELECT-only guard; `clients.ts` reads `wrangler.jsonc` as data with `Bun.JSONC.parse` (clients.ts:735-737) and spawns wrangler with piped stdio (clients.ts:780-830). Preview held 100 documents, 4,564 passages and 5,026 vectors on 2026-11-04; the rehearsal stack does not exist until LOAD-001.

**Desired.** One bundle module names what moves and how each row looks; one runner runs the registered stages in `order`, checkpoints after each, and on a rerun re-checks every stage against the destination; one reader answers a named environment's counts and refuses production.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Keep `MOVING_TABLES` and `LEFT_ON_OLD_SYSTEM` in `bundle.ts` as the only statement of what moves; MOVE-001's inventory, MOVE-005's export and MOVE-006's verdict import them.
- MUST: Sort the registered stages by `order` and call each stage's `verify(ctx)` before its `run` on every rerun; print `<name>: already complete — nothing changed` only when that verify passes.
- MUST: Write `<snapshot>/rehearsal/<env>.json` after each stage through a temporary file and a rename, so a kill during the write leaves the previous checkpoint whole.
- MUST: Refuse a bundle part whose sha256 differs from the manifest, naming the part.
- MUST: Page `wrangler vectorize list-vectors` to its last page, so an index above 1,000 vectors is counted whole.
- NEVER: Read or write the top-level (production) configuration: a call with no env answers `holo migrate: production is never read or written by a rehearsal command; pass --env <rehearsal stack>` and reads nothing.
- NEVER: Send a statement that does not start with `SELECT` through `readDestination`.
- NEVER: Print or log `CLOUDFLARE_API_TOKEN`.
- STRICTLY: Bundle row columns are copied from `packages/archive/migrations/0001_door_v1.sql`; `file_objects` rows add the bundle-only fields `blob_path` and `sha256`; `passages` rows carry no `embedding`.
- STRICTLY: The runner never waits for embedding; `rehearse` (MOVE-005) is its only caller.
- STRICTLY: Write only the five paths in WRITE-ALLOWED.

## SPECIFICATION

**Objective:** Fix the one shape every rehearsal stage meets: the bundle the export writes and the loaders read, the stage runner that runs, checkpoints and resumes the stages in `order`, and the read-only reader of a rehearsal archive's D1, bucket and index.

**Success state:** `MOVE-COPY-DESTINATION-READER` passes: `readDestination('preview')` answers the preview D1's own documents count and a Vectorize id count equal to `wrangler vectorize list-vectors holocron-archive-passages-preview`'s, and with no env refuses with `production is never read or written by a rehearsal command`. `MOVE-COPY-STAGE-RESUME` passes: a two-stage run killed with SIGKILL during stage 2 reruns with `stage-1: already complete — nothing changed` and finishes stage 2; deleting stage 1's output reruns stage 1 and prints `stage-2: already complete — nothing changed`.

## WHY REQUIRED

FLOW-MIGR01-counts-side-by-side and FLOW-MIGR01-mismatch-holds read each destination count from the rehearsal D1, R2 bucket and Vectorize index, and no reader of a Cloudflare archive exists in packages/platform (the only D1 reader is the archive lane's local `d1Rows()`). FLOW-MIGR01-counts-side-by-side's restore case needs `holo migrate rehearse` to fill a gap on rerun, and every stage the rehearse command runs (MOVE-005's export, and the cloudflare-workers lens's D1 import, R2 upload and re-embed) meets one bundle shape and one checkpoint file; without them the export and the importer cannot be built in parallel and an interrupted rehearsal cannot resume.

## IMPLEMENTATION STEPS

1. Add `packages/platform/src/migrate/bundle.ts`: export `MOVING_TABLES` (`documents`, `document_assets`, `sources`, `passages`, `file_objects`) and `LEFT_ON_OLD_SYSTEM` (`[{label: 'chat history', tables: ['conversations', 'chat_messages']}, {label: 'citations', tables: ['citations']}]`, each with the reason `the new archive has no table for them yet; the old system keeps them and every snapshot holds a copy`). These two lists are the only place that says what moves; MOVE-001's inventory, MOVE-005's export and MOVE-006's verdict import them. Then zod schemas for each moving table's SQLite row, column names copied from `packages/archive/migrations/0001_door_v1.sql` (documents with `writer_client_id` and `last_editor_client_id`, sources, passages without `embedding`, document_assets, file_objects with `r2_key` plus the bundle-only fields `blob_path` and `sha256`); a JSONL part writer and reader; the bundle manifest (per-table row count, sha256 of each part, the snapshot's `taken_at`). A part whose sha256 differs from the manifest is refused naming the part.
2. Add `packages/platform/src/migrate/stages.ts`: the stage runner. A stage is `{name, order, run(ctx), verify(ctx)}` with `ctx = {snapshotDir, env, bundle}` (`bundle` is bundle.ts's reader); `run` returns one plain summary line and its counts, which the runner prints as `<name>: <line>`. The runner sorts the registered stages by `order` (export is 10), so the order the stage records land in never changes the run order, and writes `<snapshot>/rehearsal/<env>.json` after each. On a rerun it calls `verify(ctx)` first: a stage whose verify passes against the destination prints `<name>: already complete — nothing changed`; one that fails runs again and fills the gap. A checkpoint never replaces the verify. After a kill mid-stage, the rerun starts at the first stage whose verify fails. `rehearse` (MOVE-005) is the only caller; the runner never waits for embedding.
3. Add `packages/platform/src/migrate/stage-list.ts`: the registration array; each stage record adds its own entry with its own `order`.
4. Add `packages/platform/src/migrate/destination.ts`: `readDestination(env)` for a named environment of `packages/archive/wrangler.jsonc` (read as data, like clients.ts): per-table `count(*)` through `wrangler d1 execute <database> --env <env> --remote --json` with a SELECT-only guard; the env's R2 objects (key and size) through Cloudflare's R2 list API with the account token the CLI already uses; the Vectorize ids through `wrangler vectorize list-vectors <index>`, paged to the end. It refuses the top-level (production) configuration by name: `holo migrate: production is never read or written by a rehearsal command; pass --env <rehearsal stack>`.
5. Write `packages/platform/tests/integration/migrate/copy-contract.test.ts` with the two proofs below.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **preview_stack** (recorded_external): The deployed preview archive as it is: D1 `holocron-archive-preview`, bucket `holocron-files-preview`, Vectorize index `holocron-archive-passages-preview`. Read only; on 2026-11-04 its D1 held 100 documents, every one with a creation writer, 4,564 passages and 1 file object.
  - documents 100 (2026-11-04)
  - passages 4,564
  - file objects 1
- **stage_scratch** (cli): An empty run directory and two stages that each write one line to their own file, run by the real stage runner in a real child process.
  - no checkpoint file
  - no stage output files

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A rehearsal command reads a named archive's counts from that archive's own D1, bucket and index, and refuses production [PRIMARY]

**GIVEN** the deployed preview archive as it is, read only (`preview_stack`): D1 `holocron-archive-preview`, bucket `holocron-files-preview`, index `holocron-archive-passages-preview`  
**WHEN** the test counts preview documents with `wrangler d1 execute holocron-archive-preview --env preview --remote --json --command "select count(*) as n from documents"`, then calls `readDestination('preview')`, then calls `readDestination()` with no env  
**THEN** `readDestination('preview')` answers `documents` equal to wrangler's `n` (100 on 2026-11-04) and a Vectorize id count equal to `wrangler vectorize list-vectors holocron-archive-passages-preview`'s count; the no-env call fails with `production is never read or written by a rehearsal command` and reads no row from `holocron-archive`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/copy-contract.test.ts` |
| Test function | `MOVE-COPY-DESTINATION-READER` |
| Tier | `integration` |
| Verification service | the real preview D1 `holocron-archive-preview`, R2 bucket `holocron-files-preview` and Vectorize index `holocron-archive-passages-preview` on the Cloudflare account, read only |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-DESTINATION-READER"` |
| Positive example | `readDestination('preview')` answers `documents: 100` when `wrangler d1 execute holocron-archive-preview --env preview --remote` counts 100, and its Vectorize id count equals `wrangler vectorize list-vectors holocron-archive-passages-preview`'s count |
| RED input | today `packages/platform/src/migrate/destination.ts` does not exist; the only D1 reader is `d1Rows()` in packages/archive/tests/harness/holo-cli.ts, which reads a local `--persist-to` directory |

SCENARIO_SUMMARY: The reader asks the real preview D1, R2 bucket and Vectorize index for their counts, agrees with wrangler's own count and listing, pages past 1,000 vector ids, and refuses a call that names no environment.

### AC-2 — An interrupted rehearsal resumes at the first stage whose result is missing, in `order`, never trusting its checkpoint

**GIVEN** an empty run directory with no checkpoint and two stages that each write one line to their own file (`stage_scratch`), registered stage-2 (`order: 20`) before stage-1 (`order: 10`)  
**WHEN** the real stage runner runs both stages in a child process and the test sends SIGKILL once `stage-1:` has printed; the test reruns; then deletes stage 1's output file and reruns again  
**THEN** the first run prints `stage-1:` before `stage-2:`; the first rerun prints `stage-1: already complete — nothing changed`, leaves stage 1's file at its first mtime and finishes stage 2 with its file holding 1 line; the second rerun runs stage 1 again (its file holds 1 line) and prints `stage-2: already complete — nothing changed`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/copy-contract.test.ts` |
| Test function | `MOVE-COPY-STAGE-RESUME` |
| Tier | `integration` |
| Verification service | a real child process running the stage runner over the real filesystem, killed with a real SIGKILL |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-STAGE-RESUME"` |
| Positive example | a run of two stages killed with SIGKILL during stage 2 is rerun and prints `stage-1: already complete — nothing changed` and then stage 2's line, and stage 1's output file keeps its first mtime |
| RED input | today `packages/platform/src/migrate/stages.ts` does not exist, so nothing records which stage of a rehearsal finished |

SCENARIO_SUMMARY: A real child process running the real runner is killed with SIGKILL mid-stage; the reruns skip only stages whose own verify passes and rebuild the one whose output was deleted, in `order` sequence.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- `readDestination('preview')` answers the preview D1's own documents count (100 on 2026-11-04) and a Vectorize id count equal to `wrangler vectorize list-vectors holocron-archive-passages-preview`'s.
- `readDestination` with no env refuses with the production sentence.
- a two-stage run killed with SIGKILL during stage 2 reruns with `stage-1: already complete — nothing changed` and finishes stage 2.
- a bundle part edited by one byte is refused naming the part.
- two stages registered in the list as order 20 then order 10 run as order 10 first.
- `LEFT_ON_OLD_SYSTEM` names chat history and citations and no moving table.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | `readDestination('preview')` answers `documents` equal to the `n` that `wrangler d1 execute holocron-archive-preview --env preview --remote --json` prints. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-DESTINATION-READER"` | `documents: 100` beside wrangler's `"n": 100` (2026-11-04) |
| TC-2 | The Vectorize id count from `readDestination('preview')` equals the count `wrangler vectorize list-vectors holocron-archive-passages-preview` lists when the index holds more than 1,000 vectors. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-DESTINATION-READER"` | 5,026 ids on both sides (preview, 2026-11-04) |
| TC-3 | `readDestination()` with no env fails with `production is never read or written by a rehearsal command`. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-DESTINATION-READER"` | `holo migrate: production is never read or written by a rehearsal command; pass --env <rehearsal stack>` |
| TC-4 | The first run prints `stage-1:` before `stage-2:` when stage-2 was registered first with `order: 20`. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-STAGE-RESUME"` | `stage-1: wrote 1 line` printed on a line above `stage-2:` |
| TC-5 | The rerun prints `stage-1: already complete — nothing changed` when the first run was killed during stage 2. | AC-2 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-STAGE-RESUME"` | `stage-1: already complete — nothing changed` |
| TC-6 | Stage 1's output file keeps its first mtime when the rerun follows a kill during stage 2. | AC-2 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-STAGE-RESUME"` | the mtime read before the kill equals the mtime read after the rerun |
| TC-7 | Stage 1 runs again when its output file was deleted before the rerun. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-STAGE-RESUME"` | stage 1's file holds 1 line and `stage-2: already complete — nothing changed` prints |
| TC-8 | The bundle reader refuses a part whose bytes differ from the manifest's sha256, naming that part. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-STAGE-RESUME"` | one byte of the `documents` part edited makes the reader throw an error that names the `documents` part |

## READING LIST (canonical pattern first)

- `packages/archive/migrations/0001_door_v1.sql` :1-180 - the D1 columns the bundle rows copy; writer_client_id; file_objects.r2_key; FTS5 external content
- `packages/archive/migrations/0003_embedding_and_research.sql` :1-60 - embedding_state and vector tombstones the load stages meet
- `packages/archive/wrangler.jsonc` :1-113 - env blocks: D1, R2, Vectorize names per environment; production has no Vectorize
- `packages/platform/src/cli/commands/clients.ts` :780-830 - spawning wrangler with piped stdio so a missing credential fails closed
- `packages/archive/tests/harness/holo-cli.ts` :1-60 - the SELECT-only guard on wrangler d1 execute
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md` :55-70 - CAP-MIGR-01 hops and the idempotent re-run failure mode

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/bundle.ts (NEW)
- packages/platform/src/migrate/stages.ts (NEW)
- packages/platform/src/migrate/stage-list.ts (NEW)
- packages/platform/src/migrate/destination.ts (NEW)
- packages/platform/tests/integration/migrate/copy-contract.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/** - read as data, never changed or imported
- packages/platform/src/cli/** - this task registers no command; the group is MOVE-010's and `rehearse` is MOVE-005's
- packages/platform/src/migrate/load/** - the cloudflare-workers lens's stages
- packages/platform/src/migrate/source.ts, local-cluster.ts, snapshot-layout.ts - MOVE-010's

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01
- **prd**: UC-MIGR-01 AC-2
- **prd**: UC-MIGR-01 AC-3
- **prd**: T-MIGR-002
- **prd**: T-MIGR-003
- **prd**: CAP-MIGR-01 (checkpointed D1 import; an idempotent re-run fills the gap)
- **provide**: `bundle.ts`: `MOVING_TABLES` (`documents`, `document_assets`, `sources`, `passages`, `file_objects`) and `LEFT_ON_OLD_SYSTEM` (chat history: `conversations`, `chat_messages`; citations: `citations`) with the reason `the new archive has no table for them yet; the old system keeps them and every snapshot holds a copy`, the only statement of what moves; a zod schema per moving table's D1 row; a JSONL part writer and reader; the bundle manifest (per-table rows, each part's sha256, the snapshot's `taken_at`)
- **provide**: `stages.ts`: the runner over `{name, order, run(ctx), verify(ctx)}` with `ctx = {snapshotDir, env, bundle}`; it sorts by `order`, prints `<name>: <line>`, checkpoints to `<snapshot>/rehearsal/<env>.json`, and on a rerun prints `<name>: already complete — nothing changed` for each stage whose verify passes
- **provide**: `stage-list.ts`: the registration array, created empty; MOVE-005 adds `export` (10), LOAD-002 `d1-import` (20), LOAD-004 `r2-upload` (30), LOAD-005 `embed-queue` (40)
- **provide**: `readDestination(env)` in `destination.ts`: per-table D1 counts, R2 objects (key and size) and Vectorize ids of a named environment; refuses production by name
- **consume**: `packages/archive/wrangler.jsonc`, read as data: env names, the D1 binding `DB` and database name, bucket and index names, `account_id`
- **consume**: the pinned wrangler CLI (`wrangler d1 execute --remote --json`, `wrangler vectorize list-vectors`) and Cloudflare's R2 list-objects API with `CLOUDFLARE_API_TOKEN`
- **consume**: `packages/archive/migrations/0001_door_v1.sql` column names, read as the bundle row shape
- **boundary_contract**: a stage is done only when its verify passes against the destination; a checkpoint never replaces the verify
- **boundary_contract**: run order is `order`, never registration order, so the landing order of the stage records never changes a rehearsal
- **boundary_contract**: `readDestination` sends SELECT statements only and refuses the top-level (production) configuration and any environment wrangler.jsonc does not name
- **boundary_contract**: `packages/platform` never imports `packages/archive` code; wrangler.jsonc and the migrations are read as data
- **boundary_contract**: the Cloudflare token is read from the environment and never printed

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-MIGR-01: the idempotent re-run)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (the D1 tables the bundle rows copy)
- packages/archive/migrations/0001_door_v1.sql (column names)
- packages/platform/src/cli/commands/clients.ts (wrangler.jsonc read as data; wrangler spawned with piped stdio)

**Interaction notes**

- ORDER: `bundle.ts` (lists, schemas, part writer and reader, manifest), then `stages.ts` and the empty `stage-list.ts`, then `destination.ts`, then `copy-contract.test.ts`.
- RED input, for the record (TDD_MODE skipped): today `packages/platform/src/migrate/destination.ts` does not exist; the only D1 reader is `d1Rows()` in packages/archive/tests/harness/holo-cli.ts, which reads a local `--persist-to` directory; today `packages/platform/src/migrate/stages.ts` does not exist, so nothing records which stage of a rehearsal finished.
- STAGE RECORD: `{name, order, run(ctx), verify(ctx)}` with `ctx = {snapshotDir, env, bundle}` exactly as the cloudflare-workers lens asked at fusion (a)-(c); `run` returns one plain summary line and its counts, which the runner prints as `<name>: <line>`. The runner reads the list from `stage-list.ts` and also accepts a list passed to it, which is how the test runs its two file-writing stages through the real runner.
- KILL TIMING: make the test's stage 2 wait for a file the test never creates, so the SIGKILL always lands inside stage 2; spawn the child with `bun` on a small entry written into the run directory, which imports the real `stages.ts`.
- WRANGLER CONFIG: `readArchiveConfig()` in clients.ts is not exported, and clients.ts has MOVE-007 as its only writer this sprint; `destination.ts` reads `packages/archive/wrangler.jsonc` with `Bun.JSONC.parse` the same way (clients.ts:735-737) and spawns wrangler with piped stdio, `CI=1` and `WRANGLER_SEND_METRICS=false`, so a missing credential fails closed instead of opening a login prompt (clients.ts:780-800).
- D1 COUNTS: `wrangler d1 execute DB --env <env> --remote --json --command "select count(*) as n from <table>"` from `packages/archive`; the guard refuses any statement that does not start with `SELECT`, as `d1Rows()` does (packages/archive/tests/harness/holo-cli.ts:14-21).
- R2 LISTING: wrangler has no object listing, so `readDestination` calls `GET https://api.cloudflare.com/client/v4/accounts/<account_id>/r2/buckets/<bucket>/objects` with `Authorization: Bearer $CLOUDFLARE_API_TOKEN` and follows its cursor to the last page; `account_id` comes from wrangler.jsonc.
- VECTOR IDS: `wrangler vectorize list-vectors <index>` pages at most 1,000 ids; follow its cursor to the end. On 2026-11-04 the cloudflare-workers lens saw its `totalCount` (5,026) equal `vectorCount` on preview, namespaced vectors included.
- Production is the top-level block of wrangler.jsonc (D1 `holocron-archive`, bucket `holocron-files`, no Vectorize); an env that `env` does not name is refused the same way, before any network call.

**Pattern:**

```ts
// packages/platform/src/migrate/stages.ts
export type Stage = { name: string; order: number; run(ctx: StageCtx): Promise<StageResult>; verify(ctx: StageCtx): Promise<boolean> };
for (const stage of [...stages].sort((a, b) => a.order - b.order)) {
  if (await stage.verify(ctx)) { print(`${stage.name}: already complete — nothing changed`); continue; }
  const result = await stage.run(ctx);
  print(`${stage.name}: ${result.line}`);
  writeCheckpoint(ctx, stage.name, result); // temp file + rename
}
```

**Pattern source:** packages/platform/src/cli/commands/clients.ts:735-830 (config as data, wrangler with piped stdio); packages/archive/tests/harness/holo-cli.ts:1-60 (the SELECT-only guard)

**Anti-pattern:** Trusting the checkpoint and skipping verify; running stages in list order; a verify that returns true; counts typed into the reader; stopping `list-vectors` at its first page; a call with no `--env` falling back to the top-level configuration; importing archive code into packages/platform.

## AGENT INSTRUCTIONS (TDD Flow)

TDD_MODE is skipped for this INFRA task, but write `copy-contract.test.ts` first and keep its first failing run (no `destination.ts`, no `stages.ts`) under `.tmp/MOVE-011/`. Then write the bundle module, the runner, the empty list and the reader, and run both cases until they pass. The reader case reads the deployed preview archive: send it SELECT statements and list calls only.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-DESTINATION-READER"` | exit 0: preview's documents count equals wrangler's, the Vectorize id count equals `list-vectors`'s, and the no-env call refuses with the production sentence | `readDestination('preview')` answers `documents: 100` when `wrangler d1 execute holocron-archive-preview --env preview --remote` counts 100, and its Vectorize id count equals `wrangler vectorize list-vectors holocron-archive-passages-preview`'s count |
| AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t "MOVE-COPY-STAGE-RESUME"` | exit 0: `stage-1:` prints before `stage-2:`; the rerun after SIGKILL prints `stage-1: already complete — nothing changed`; the rerun after deleting stage 1's file rebuilds it; an edited bundle part is refused by name | a run of two stages killed with SIGKILL during stage 2 is rerun and prints `stage-1: already complete — nothing changed` and then stage 2's line, and stage 1's output file keeps its first mtime |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/bundle.ts packages/platform/src/migrate/stages.ts packages/platform/src/migrate/stage-list.ts packages/platform/src/migrate/destination.ts packages/platform/tests/integration/migrate/copy-contract.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports no code from `packages/archive` exits 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the paths listed under WRITE-ALLOWED changed |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The bundle, the stage runner and the destination reader are the runner's own contract between the export (MOVE-005) and the cloudflare-workers lens's load stages; the mastra implementer owns the runner's modules this sprint.

## EVIDENCE GATES

- the first failing run and the passing runs of `MOVE-COPY-DESTINATION-READER` and `MOVE-COPY-STAGE-RESUME` under `.tmp/MOVE-011/`
- every verification gate run and its output captured, with no Cloudflare token in any log
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the destination counts come from the preview archive at run time and agree with wrangler's own answers, never from a constant
- `list-vectors` and the R2 listing follow their cursors to the last page
- a call with no env, or an env wrangler.jsonc does not name, is refused before any network call
- the runner calls verify on every rerun, sorts by `order`, and writes its checkpoint with a temporary file and a rename
- `MOVING_TABLES` and `LEFT_ON_OLD_SYSTEM` share no table, and nothing else in the diff lists which tables move
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** LOAD-002, LOAD-004, LOAD-005, MOVE-001, MOVE-005, MOVE-006, MOVE-008

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/INFRA-TASK-TEMPLATE.md

## NOTES

- Open owner questions this task waits on (open; the run asks them before START): question 6, whether chat history (137 conversations, 1,171 chat messages) and citations (164) stay on the old system this sprint, as `LEFT_ON_OLD_SYSTEM` is written, or move now, which empties that list and adds one LOAD record; question 8, whether the `CLOUDFLARE_API_TOKEN` on the machine that runs the rehearsal carries D1, R2 and Vectorize permission on account `d5110b1895ee190e145c0c8756f49879` (the R2 listing in `readDestination` needs it).
- Wiring (lead ruling F3): this task creates `stage-list.ts` empty; MOVE-005 registers `export` (order 10), LOAD-002 `d1-import` (20), LOAD-004 `r2-upload` (30), LOAD-005 `embed-queue` (40). Each record adds its own entry; the landing order never changes the run order because the runner sorts by `order`.
- Gate steps that exercise this task: 2 and 7 (the inventory's moving and left-behind lists), 10 and 25 (the `left on the old system:` line), 11 and 12 (stage lines and `already complete — nothing changed`), 26 and 27 (the rerun that uploads exactly the one dropped object).
- The rehearsal stack (`env.rehearsal`) does not exist until LOAD-001 lands, so this task's proof reads preview; MOVE-006 and LOAD-005 read rehearsal through the same function.
- The test compares against wrangler's answer at run time; 100 documents and 5,026 vectors are preview's numbers on 2026-11-04, not constants.
- MOVE-006's share-token and vector-identity rows need more than counts (each token, each passage id); those reads belong to MOVE-006 and SHR-001 and live in their own files; `destination.ts` stays this task's alone.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "MOVE-011", "tdd_mode": "skipped", "verification_policy": {"requires_tests": false, "requires_red_evidence": false, "requires_seeded_evidence": true}, "fixtures": {"preview_stack": {"description": "The deployed preview archive as it is: D1 `holocron-archive-preview`, bucket `holocron-files-preview`, Vectorize index `holocron-archive-passages-preview`. Read only; on 2026-11-04 its D1 held 100 documents, every one with a creation writer, 4,564 passages and 1 file object.", "seed_method": "recorded_external", "records": ["documents 100 (2026-11-04)", "passages 4,564", "file objects 1"]}, "stage_scratch": {"description": "An empty run directory and two stages that each write one line to their own file, run by the real stage runner in a real child process.", "seed_method": "cli", "records": ["no checkpoint file", "no stage output files"]}}, "guardrails": {"write_allowed": ["packages/platform/src/migrate/bundle.ts (NEW)", "packages/platform/src/migrate/stages.ts (NEW)", "packages/platform/src/migrate/stage-list.ts (NEW)", "packages/platform/src/migrate/destination.ts (NEW)", "packages/platform/tests/integration/migrate/copy-contract.test.ts (NEW)"], "write_prohibited": ["packages/archive/** - read as data, never changed or imported", "packages/platform/src/cli/** - this task registers no command; the group is MOVE-010's and `rehearse` is MOVE-005's", "packages/platform/src/migrate/load/** - the cloudflare-workers lens's stages", "packages/platform/src/migrate/source.ts, local-cluster.ts, snapshot-layout.ts - MOVE-010's"]}, "exclusive_resources": [], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "MOVE-011", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-DESTINATION-READER\"", "expected": "exit 0: preview's documents count equals wrangler's, the Vectorize id count equals `list-vectors`'s, and the no-env call refuses with the production sentence", "positive_example": "`readDestination('preview')` answers `documents: 100` when `wrangler d1 execute holocron-archive-preview --env preview --remote` counts 100, and its Vectorize id count equals `wrangler vectorize list-vectors holocron-archive-passages-preview`'s count"}, {"gate": "AC-2", "phase": "task", "owner_task_id": "MOVE-011", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-STAGE-RESUME\"", "expected": "exit 0: `stage-1:` prints before `stage-2:`; the rerun after SIGKILL prints `stage-1: already complete — nothing changed`; the rerun after deleting stage 1's file rebuilds it; an edited bundle part is refused by name", "positive_example": "a run of two stages killed with SIGKILL during stage 2 is rerun and prints `stage-1: already complete — nothing changed` and then stage 2's line, and stage 1's output file keeps its first mtime"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "MOVE-011", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/bundle.ts packages/platform/src/migrate/stages.ts packages/platform/src/migrate/stage-list.ts packages/platform/src/migrate/destination.ts packages/platform/tests/integration/migrate/copy-contract.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "MOVE-011", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a tree where the task's modules compile exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "MOVE-011", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a tree where `packages/platform` imports no code from `packages/archive` exits 0"}, {"gate": "scope", "phase": "task", "owner_task_id": "MOVE-011", "command": "git diff --name-only", "expected": "a subset of WRITE-ALLOWED", "positive_example": "only the paths listed under WRITE-ALLOWED changed"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the deployed preview archive as it is, read only (`preview_stack`): D1 `holocron-archive-preview`, bucket `holocron-files-preview`, index `holocron-archive-passages-preview` WHEN the test counts preview documents with `wrangler d1 execute holocron-archive-preview --env preview --remote --json --command \"select count(*) as n from documents\"`, then calls `readDestination('preview')`, then calls `readDestination()` with no env THEN `readDestination('preview')` answers `documents` equal to wrangler's `n` (100 on 2026-11-04) and a Vectorize id count equal to `wrangler vectorize list-vectors holocron-archive-passages-preview`'s count; the no-env call fails with `production is never read or written by a rehearsal command` and reads no row from `holocron-archive`", "flow_ref": null, "test_file": "packages/platform/tests/integration/migrate/copy-contract.test.ts", "test_function": "MOVE-COPY-DESTINATION-READER", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-DESTINATION-READER\"", "positive_example": "`readDestination('preview')` answers `documents: 100` when `wrangler d1 execute holocron-archive-preview --env preview --remote` counts 100, and its Vectorize id count equals `wrangler vectorize list-vectors holocron-archive-passages-preview`'s count", "red_input": "today `packages/platform/src/migrate/destination.ts` does not exist; the only D1 reader is `d1Rows()` in packages/archive/tests/harness/holo-cli.ts, which reads a local `--persist-to` directory", "test_tier": "integration", "verification_service": "the real preview D1 `holocron-archive-preview`, R2 bucket `holocron-files-preview` and Vectorize index `holocron-archive-passages-preview` on the Cloudflare account, read only", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "the real preview D1, R2 bucket and Vectorize index on the Cloudflare account, read only", "topology": "single-node", "negative_control": {"would_fail_if": ["the reader returns hard-coded counts, so they disagree with wrangler's own `count(*)`", "the Vectorize listing stops after the first page, so a count above 1,000 is short", "the production guard is absent, so a call without `--env` reads `holocron-archive`"]}, "evidence": {"forms": ["stdout", "api_response"], "examples": ["`documents: 100`"], "required_capture": true}, "build_proof": {"range": "anything that proves a rehearsal command reads each content count of a named Cloudflare archive from that archive's own D1, bucket and index, and refuses production", "examples": ["wrangler d1 execute --remote SELECTs", "a paged list-vectors reader"]}, "cases": [{"start_ref": "preview_stack", "action": {"actor": "cli_user", "steps": ["count preview documents with `wrangler d1 execute holocron-archive-preview --env preview --remote --json --command \"select count(*) as n from documents\"`", "call `readDestination('preview')`", "call `readDestination()` with no env"]}, "end_state": {"must_observe": ["`documents` equal to wrangler's `n` (100 on 2026-11-04)", "a Vectorize id count equal to `wrangler vectorize list-vectors holocron-archive-passages-preview`'s count", "the no-env call fails with `production is never read or written by a rehearsal command`"], "must_not_observe": ["documents 0", "an empty id list", "any row read from `holocron-archive`"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN an empty run directory with no checkpoint and two stages that each write one line to their own file (`stage_scratch`), registered stage-2 (`order: 20`) before stage-1 (`order: 10`) WHEN the real stage runner runs both stages in a child process and the test sends SIGKILL once `stage-1:` has printed; the test reruns; then deletes stage 1's output file and reruns again THEN the first run prints `stage-1:` before `stage-2:`; the first rerun prints `stage-1: already complete — nothing changed`, leaves stage 1's file at its first mtime and finishes stage 2 with its file holding 1 line; the second rerun runs stage 1 again (its file holds 1 line) and prints `stage-2: already complete — nothing changed`", "flow_ref": null, "test_file": "packages/platform/tests/integration/migrate/copy-contract.test.ts", "test_function": "MOVE-COPY-STAGE-RESUME", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-STAGE-RESUME\"", "positive_example": "a run of two stages killed with SIGKILL during stage 2 is rerun and prints `stage-1: already complete — nothing changed` and then stage 2's line, and stage 1's output file keeps its first mtime", "red_input": "today `packages/platform/src/migrate/stages.ts` does not exist, so nothing records which stage of a rehearsal finished", "test_tier": "integration", "verification_service": "a real child process running the stage runner over the real filesystem, killed with a real SIGKILL", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "a real child process running the stage runner over the real filesystem, killed with a real SIGKILL", "topology": "single-node", "negative_control": {"would_fail_if": ["the runner trusts the checkpoint and never calls verify, so a deleted stage-1 output is not rebuilt", "the checkpoint is not persisted, so the rerun repeats stage 1 and its output mtime changes", "verify is a no-op returning true, so a gap is reported `already complete`", "the runner runs stages in list order, so stage-2 (order 20) runs before stage-1 (order 10)"]}, "evidence": {"forms": ["stdout", "file_artifact"], "examples": ["`stage-1: already complete — nothing changed`"], "required_capture": true}, "build_proof": {"range": "anything that proves a rehearsal resumes at the first stage whose result is not present in the destination, and re-checks finished stages instead of trusting a log", "examples": ["a checkpoint file plus a per-stage verify"]}, "cases": [{"start_ref": "stage_scratch", "action": {"actor": "cli_user", "steps": ["register stage-2 (`order: 20`) before stage-1 (`order: 10`) in the list; run both file-writing stages in a child process; SIGKILL it after stage 1's line", "rerun"]}, "end_state": {"must_observe": ["the first run prints `stage-1:` before `stage-2:`", "`stage-1: already complete — nothing changed`", "stage 2's file present with 1 line after the rerun"], "must_not_observe": ["stage 1 running twice", "no stage-2 file"]}}, {"start_ref": "stage_scratch", "action": {"actor": "cli_user", "steps": ["delete stage 1's output file", "rerun"]}, "end_state": {"must_observe": ["stage 1 runs again and its file holds 1 line", "`stage-2: already complete — nothing changed`"], "must_not_observe": ["`stage-1: already complete`", "an empty stage-1 file"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`readDestination('preview')` answers `documents` equal to the `n` that `wrangler d1 execute holocron-archive-preview --env preview --remote --json` prints.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-DESTINATION-READER\"", "positive_example": "`documents: 100` beside wrangler's `\"n\": 100` (2026-11-04)"}, {"id": "TC-2", "type": "test_criterion", "description": "The Vectorize id count from `readDestination('preview')` equals the count `wrangler vectorize list-vectors holocron-archive-passages-preview` lists when the index holds more than 1,000 vectors.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-DESTINATION-READER\"", "positive_example": "5,026 ids on both sides (preview, 2026-11-04)"}, {"id": "TC-3", "type": "test_criterion", "description": "`readDestination()` with no env fails with `production is never read or written by a rehearsal command`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-DESTINATION-READER\"", "positive_example": "`holo migrate: production is never read or written by a rehearsal command; pass --env <rehearsal stack>`"}, {"id": "TC-4", "type": "test_criterion", "description": "The first run prints `stage-1:` before `stage-2:` when stage-2 was registered first with `order: 20`.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-STAGE-RESUME\"", "positive_example": "`stage-1: wrote 1 line` printed on a line above `stage-2:`"}, {"id": "TC-5", "type": "test_criterion", "description": "The rerun prints `stage-1: already complete — nothing changed` when the first run was killed during stage 2.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-STAGE-RESUME\"", "positive_example": "`stage-1: already complete — nothing changed`"}, {"id": "TC-6", "type": "test_criterion", "description": "Stage 1's output file keeps its first mtime when the rerun follows a kill during stage 2.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-STAGE-RESUME\"", "positive_example": "the mtime read before the kill equals the mtime read after the rerun"}, {"id": "TC-7", "type": "test_criterion", "description": "Stage 1 runs again when its output file was deleted before the rerun.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-STAGE-RESUME\"", "positive_example": "stage 1's file holds 1 line and `stage-2: already complete — nothing changed` prints"}, {"id": "TC-8", "type": "test_criterion", "description": "The bundle reader refuses a part whose bytes differ from the manifest's sha256, naming that part.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/copy-contract.test.ts -t \"MOVE-COPY-STAGE-RESUME\"", "positive_example": "one byte of the `documents` part edited makes the reader throw an error that names the `documents` part"}]}
-->

## Handoff

```json
{
  "task": "MOVE-011",
  "commit_sha": "5c3944ff77978aac904faa3eb9e52c6511deffd8",
  "done": "The commit adds the five WRITE-ALLOWED files and nothing else (5 files, +1746 lines, clean tree at e93079e). bundle.ts declares MOVING_TABLES (documents, document_assets, sources, passages, file_objects) and LEFT_ON_OLD_SYSTEM (chat history: conversations, chat_messages; citations: citations) as the only statement of what moves, gives each moving table a strict zod row schema copied column-for-column from packages/archive/migrations/0001_door_v1.sql (passages without embedding, file_objects with the bundle-only blob_path and sha256), and writes/reads one JSONL part per table plus manifest.json carrying taken_at, per-part row counts and sha256, refusing a part whose bytes differ by naming it. stages.ts runs registered stages sorted by order, calls verify(ctx) before run on every pass, prints 'already complete — nothing changed' only when verify passes, and writes <snapshot>/rehearsal/<env>.json after each stage through a temp file and rename, treating the checkpoint as a log rather than an input. stage-list.ts is the empty registry MOVE-005/LOAD-002/004/005 will fill. destination.ts implements readDestination(env) against a named environment of packages/archive/wrangler.jsonc read as data: per-table count(*) through 'wrangler d1 execute --remote --json' behind a SELECT-only guard, the R2 bucket through Cloudflare's list API with cursor paging, and Vectorize ids through 'wrangler vectorize list-vectors' paged to the last page, refusing production or an unnamed environment with the required sentence before any network call and never printing the token. copy-contract.test.ts carries the two proofs: a live read of the preview archive (D1, R2 and Vectorize) cross-checked against wrangler's and Cloudflare's own answers, and a real child-process two-stage run killed with a real SIGKILL and rerun twice.",
  "deviations": [
    "The RED for AC-1, AC-2 and TC-1..TC-8 was captured by the earlier session of this same task (evidence/implementer-cycle-1/red/) before any implementation existed; this session re-ran only the green side. The RED files cited per row are ac-1-modules-absent.txt and ac-2-modules-absent.txt, which show the test file present and the run failing with 'Test Files 1 failed (1) / Tests no tests / exit=1' because destination.ts and stages.ts did not exist; the sibling ac-1-destination-reader.txt and ac-2-stage-resume.txt are the earlier capture taken before the test file itself existed ('No test files found, exiting with code 1').",
    "The RED artifacts live under evidence/implementer-cycle-1/red/ rather than .tmp/MOVE-011/ as the task's AGENT INSTRUCTIONS line suggested; the run's evidence layout replaced that path, and the orchestrator asked me to cite the cycle-1 red files.",
    "No commit was made in cycle-1b: every verify passed unchanged, so there was nothing to fix and the tree remains clean at e93079e.",
    "TC-6 and TC-8 print no witness line of their own, so I added two throwaway probes under /tmp (TC-6-stage-1-mtime-probe.txt, TC-8-bundle-sha256-refusal-probe.txt) that call the committed modules against real files and print the observed values; they are not part of the diff and were not added to the repository.",
    "destination.ts parses packages/archive/wrangler.jsonc with a hand-written JSONC scanner instead of Bun.JSONC.parse as the design note suggested, so the module runs under Node as well as Bun; the live run proves the parse yields the right database, bucket and index names.",
    "copy-contract.test.ts re-derives 'process.env.PLATFORM_IT === 1' locally instead of importing PLATFORM_IT from tests/integration/service/harness.ts; the semantics are identical to that harness constant (harness.ts:41), and importing it would drag the service harness into a test that needs no Postgres."
  ],
  "concerns": [
    "Preview's live numbers have drifted from the task's fixture: documents 57 (fixture: 100 on 2026-11-04), passages 57 (4,564), sources 239, document_assets 2, file_objects 1, Vectorize ids 13,029 (5,026). AC-1 passes because it compares against wrangler at run time, but the sprint gate steps and downstream tasks that quote 100 / 4,564 / 5,026 (LOAD-002, LOAD-004, LOAD-005, MOVE-006, gate steps 11/12/26/27) are reading stale numbers and should be re-recorded or made live.",
    "The index holds 13,029 vectors against 57 passages in D1 — a five-figure surplus that looks like vector tombstones or orphans from deleted passages. readDestination reports it correctly, but FLOW-MIGR01-mismatch-holds and LOAD-005 will see this as a real delta, not a rounding artifact, and should decide deliberately whether the surplus is expected.",
    "AC-1 is gated by PLATFORM_IT=1 and therefore SKIPS in a plain integration lane; archive drift on preview is only caught when the gate is set, which is repo convention here but leaves the live proof opt-in.",
    "The stored wrangler OAuth token expires 2026-11-08T05:52:47Z. All ten of my runs finished by 05:16:23Z, inside that window; after it, AC-1 will fail until 'wrangler whoami' refreshes the token or CLOUDFLARE_API_TOKEN is set. Whoever runs this later must check the clock first.",
    "cloudflareBearerToken() is resolved after the five D1 counts, so a missing or expired credential fails after the D1 work rather than before it. It still fails closed with an actionable message; the ordering is only wasted work, not a wrong answer.",
    "The test pins MOVING_TABLES and LEFT_ON_OLD_SYSTEM as literals in its assertions (lines 558-573). That is the oracle, not a second source of truth — no production module repeats the lists — but a reviewer applying 'nothing else in the diff lists which tables move' literally will find those literals and should rule on them knowingly.",
    "The boundaries gate prints '2 test-only dependencies (drizzle-kit, eventsource)' while exiting 0; those notices are repo-wide and pre-existing — the diff touches no package.json, only the five source/test files."
  ],
  "findings": [
    "Live preview values read twice, independently: the test's own wrangler path and my separate one-off reads agreed on every table — documents 57, passages 57, sources 239, document_assets 2, file_objects 1, and 1 R2 object — so five table counts and the bucket agree on both sides, not just inside one code path.",
    "Vectorize's first page reports totalCount 13029, isTruncated true and a nextCursor, and the reader returned exactly 13,029 ids whose sorted set equals wrangler's; stopping at the first page would have reported 1,000, so the paging requirement is observed, not assumed.",
    "The five row schemas match 0001_door_v1.sql column for column: documents 21/21 including the eight-value status enum and the nullable 0|1 is_public, sources 14/14 including the six-value source_kind enum and the non-nullable self_sourced flag, passages 10/10 with no embedding column, document_assets 3/3, file_objects 10/10 plus blob_path and sha256. A drifting schema would have refused rows at export time, so this is the check that keeps MOVE-005 honest.",
    "The tampered-part refusal names the part and the digests: 'bundle part documents failed its sha256 check: .../documents.jsonl holds 9c038cd2..., the manifest names df7ffb54...'.",
    "Stage 1's output survived the rerun untouched: mtimeNs 1794115080609402059 before and after a rerun that printed 'stage-1: already complete — nothing changed', and the same run rebuilt the file after deletion (mtimeNs 1794115080663660796), proving verify — not the checkpoint — decides.",
    "No CLOUDFLARE_API_TOKEN bytes appear in any artifact: all 14 green files were compared against the machine's stored token and scanned for Bearer/JWT shapes with no hit; the token reaches only the R2 Authorization header.",
    "No archive code is imported: packages/platform/src/migrate references packages/archive only as a filesystem path to wrangler.jsonc, and a stub/mock scan of the five files found no vi.mock, no .only, no TODO/FIXME and no fake-success path — the only match for 'stub' is the test's comment stating nothing is stubbed.",
    "The other three protocol gates also pass on this tree: lint 'Checked 5 files in 30ms. No fixes applied.' exit 0; 'tsgo --noEmit' exit 0; 'fallow dead-code --boundary-violations' exit 0. Artifacts: implementer-cycle-1b/green/gate-lint.txt, gate-typecheck.txt, gate-boundaries.txt, gate-scope.txt; the scope gate shows only the five WRITE-ALLOWED paths in main...HEAD and an empty working-tree diff."
  ],
  "scope_impact": [],
  "feedback": [
    "Re-record the preview fixture before the sprint's human gate, and say plainly in the gate steps that the counts are read live; today's 57 documents / 13,029 vectors will otherwise read as failures to whoever runs gate steps 11/12/26/27 next.",
    "Ask the MOVE-006 owner whether the 13,029-vector / 57-passage surplus is an expected tombstone backlog before the mismatch flow treats it as a restore defect.",
    "Refresh the wrangler login (or export CLOUDFLARE_API_TOKEN) before any later live run; the stored token expires 2026-11-08T05:52:47Z.",
    "Consider having the test itself print the mtime pair and the thrown sha256 message as witness lines, so TC-6 and TC-8 evidence comes from the gated run rather than from a separate probe like the two I used."
  ]
}
```
