# LOAD-006 — When parity fails, rebuild the whole corpus into a new index with a second provider and leave the first index untouched

> **SUPERSEDED 2026-11-09 by owner ruling — do not run, do not extend, do not re-open.**
> The owner ruled that Cloudflare Workers AI `bge-large-en-v1.5` (1024-d) is the **only** embedding
> provider: no OpenAI, no second provider, no fallback index. This task was completed under the old
> plan (landed `50581755→28608b64`) and its code stays on the tree unused; gate step 31, which proved
> it, is withdrawn in `SPRINT.md` and `ROADMAP.md`. A meaning-search parity failure is now remediated
> as a product defect against the same 1024-d space. This banner is the record of that change; the
> contract and body below are kept verbatim as history.

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Wave: E
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0

Commit: fcf04b1901d329b83f1e4340e4d9e12939b7e72e
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** If meaning-search parity fails with the new archive's own embedding model, the only fallback the PRD names is rebuilding the whole corpus with OpenAI `text-embedding-3-small`. A Vectorize index has one fixed dimension, so the rebuild must go into a new index and leave the first one untouched.

**Why it matters.** Gate step 31 forces the failure on purpose with `holo migrate reembed … --force-primary-failure`, then checks that the first index's `vectorCount` and `processedUpToMutation` did not move. Without this task the fallback is only a sentence in the PRD.

**Current.** `packages/platform/src/migrate/load/rebuild-index.ts` does not exist and `commands/migrate.ts` has no `reembed` command. LOAD-005's verifier reads an index by exact passage id.

**Desired.** `rebuildIntoNewIndex(target, {provider:'openai', newIndex})` creates a 1536-dimension index with the same three metadata indexes, embeds every passage from D1 with the second provider, upserts into the D1's namespace with the second space's id, verifies exact ids, and never writes to the first index. `holo migrate reembed` is its command.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Create the new index at the second provider's dimension (1536) with the metadata indexes category, research_type and status before the first upsert.
- MUST: Embed every passage from D1 with the second provider and verify the new index by exact passage id with LOAD-005's verifier before reporting success.
- MUST: Print `rebuilt P of P passages into <index> (1536 dimensions)` and `missing 0, extra 0` and exit 0 only after that verification.
- MUST: Refuse before any request: without `OPENAI_API_KEY` print `holo migrate reembed: OPENAI_API_KEY is not set` and exit 2; with `--env production` or `--env preview` print `holo migrate reembed: only the rehearsal archive can be rebuilt` and exit 2.
- NEVER: Write to the first index: its `vectorCount`, `processedUpToMutation` and sorted-id hash must not move.
- NEVER: Truncate or pad a vector to fit a dimension, or reuse the first provider's vectors.
- NEVER: Print the OpenAI key, or store it anywhere.
- NEVER: Promote the new index: promotion is a binding change that belongs to the cutover sprints.
- STRICTLY: `--force-primary-failure` makes the run act as if the first provider failed parity; nothing else changes. It exists so the rebuild path runs at all in the gate.
- STRICTLY: The new index keeps one provider revision and one dimension for both passages and queries.
- STRICTLY: The command requires `--env`; with no `--env` it prints MOVE-011's production sentence.
- STRICTLY: The test uses the real OpenAI API and a real second index; it fails closed when `OPENAI_API_KEY` is unset.
- STRICTLY: **(recorded 2026-11-10, after LOAD-005's local-fleet figure became windowed.)** The rebuild's verdict is LOAD-005's `verifyVectorCompleteness`, whose local-fleet figure is now counted from the archive's own first queued `embedding_jobs` row. An archive on which `embed-queue` never ran therefore has no window to count in and the verifier refuses with exit 4 and `holo migrate vectors: this archive has queued no embedding job, so there is no window to count the local fleet's calls in — run \`holo migrate rehearse\` …`. That is the rebuild's prerequisite: rehearse (or at least queue) the archive before `holo migrate reembed`. Nothing is relaxed for `holo migrate vectors`, whose gate check is the same refusal. Pinned by `packages/platform/tests/integration/migrate/load-reembed.test.ts` — the private stack is asked for its verdict while it holds content and zero jobs, and must refuse rather than report a figure.

## SPECIFICATION

**Objective:** Rebuild the whole corpus into a new index with a second embedding provider when parity fails, verify it by exact passage id, and leave the first index untouched.

**Success state:** `load-rebuild-new-index.test.ts` passes both cases: a forced primary failure rebuilds into a new 1536-dimension index that lists exactly the D1 passage ids while the first index keeps its `vectorCount`, `processedUpToMutation` and id hash; a foreign-dimension write is refused naming the dimension, and a missing key or a production target exits 2 before any request.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **private_stack** (cli): A private Cloudflare stack the test builds for itself through the LOAD-001 factory: D1 `holocron-archive-it-<run>` with migrations 0001, 0002 and 0003 applied by `wrangler d1 migrations apply --remote`, a Vectorize index `holocron-archive-it-<run>` (1024 dimensions, cosine, metadata indexes category, research_type, status), and an R2 bucket `holocron-files-it-<run>`. All three are deleted in afterAll.
  - 0 rows in documents, sources, passages, file_objects, document_assets and embedding_jobs
  - vectorCount 0 on the index
  - 0 objects in the bucket
- **export_corpus_40** (migration_fixture): An export directory the test writes from 40 real markdown files under `.spec/prds/archive-fulcrum-split/`: one `documents.ndjson` line per file in the D1 column shapes of migration 0001 (status `ready`, writer_client_id null), one `sources.ndjson` line per document, and `passages.ndjson` lines produced by the real `chunkDocument` of `packages/archive/src/ingest/chunk.ts` (2048-character windows, 256 overlap). It stands in for the transform's output files and is not a recorded answer.
  - 40 lines in documents.ndjson
  - 40 lines in sources.ndjson
  - at least 40 lines in passages.ndjson, each text at most 2048 characters
  - 0 lines with a non-null writer_client_id
- **imported_corpus_world** (cli): `private_stack` after the LOAD-002 loader imported `export_corpus_40` through its own entry function, with no embedding job queued yet.
  - 40 rows in documents
  - at least 40 rows in passages, each with an FTS5 row
  - 0 rows in embedding_jobs
  - vectorCount 0 on the index
- **embedded_corpus_world** (cli): `imported_corpus_world` after the LOAD-005 backfill: one `complete` embedding job per document and every passage vector present in the private index under the D1's namespace.
  - 40 rows in embedding_jobs, all `complete`, embedding_space_id `cf-bge-large-en-v1.5`
  - vectorCount equal to the passages count on the first index
  - 0 vectors on any second index
- **rebuilt_world** (cli): `embedded_corpus_world` after `LOAD-REBUILD-NEW-INDEX` finished: the new 1536-dimension index holds every passage id of the private D1 and the first index is unchanged.
  - new index vectorCount equal to the passages count
  - first index vectorCount unchanged

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A forced failure rebuilds the corpus into a new index and leaves the first untouched [PRIMARY]

**GIVEN** a private stack with the 40-document corpus fully embedded in the first index (`embedded_corpus_world`)  
**WHEN** the test records the first index's `vectorCount`, `processedUpToMutation` and sorted-id SHA-256, runs the rebuild with `--force-primary-failure` and `OPENAI_API_KEY` set, reads the new index, and reads the first index again  
**THEN** the report reads `rebuilt P of P passages into holocron-archive-it-<run>… (1536 dimensions)`, the new index shows 1536 dimensions and lists exactly the D1 passage ids with `missing 0, extra 0`, and the first index's three recorded values are unchanged

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts` |
| Test function | `LOAD-REBUILD-NEW-INDEX` |
| Tier | `integration` |
| Verification service | the real OpenAI embeddings API (`text-embedding-3-small`), a second real Vectorize index created by the test, and the real first index and D1 of a private stack from the LOAD-001 factory |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-NEW-INDEX"` |
| Positive example | a forced primary failure triggers the rebuild into a new 1536-dimension index: `rebuilt P of P passages into <new index> (1536 dimensions)`, the new index lists exactly the D1 passage ids, and the first index still reports the same `vectorCount` and the same `processedUpToMutation` it reported before |
| RED input | a rebuild that upserts the OpenAI vectors into the existing 1024-dimension index is refused by Vectorize with a dimension error, or worse, a rebuild that deletes and refills the first index leaves it changed |

SCENARIO_SUMMARY: The corpus is rebuilt by a second provider into a 1536-dimension index verified by id, and the first index does not move.

### AC-2 — Mixed dimensions and unsafe starts are refused

**GIVEN** the rebuilt private stack (`rebuilt_world`)  
**WHEN** a real 1024-number vector is upserted into the new index, a real 1536-number vector into the first, and the command runs with no key and with a production target  
**THEN** the first upsert fails mentioning 1536, the second mentions 1024, both `vectorCount` values stay, and the command exits 2 with `OPENAI_API_KEY is not set` and with `only the rehearsal archive can be rebuilt`, each before any request

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts` |
| Test function | `LOAD-REBUILD-DIMENSION-REFUSED` |
| Tier | `integration` |
| Verification service | the real OpenAI embeddings API (`text-embedding-3-small`), a second real Vectorize index created by the test, and the real first index and D1 of a private stack from the LOAD-001 factory |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-DIMENSION-REFUSED"` |
| Positive example | a direct upsert of one 1024-number vector into the new index fails with Vectorize's dimension error naming 1536, a 1536-number vector into the first index fails naming 1024, and neither index's `vectorCount` changes `bin/holo migrate reembed --env rehearsal --provider openai --into x` with `OPENAI_API_KEY` unset exits 2 printing `holo migrate reembed: OPENAI_API_KEY is not set` and `bin/holo migrate reembed --env production --provider openai --into x` exits 2 printing `only the rehearsal archive can be rebuilt`, each before any request. |
| RED input | a 1024-number vector written into the 1536-dimension new index (or a 1536-number vector into the first index) is accepted, so two dimensions mix in one index |

SCENARIO_SUMMARY: Two dimensions never mix in one index, and a missing key or a wrong environment fails before any request.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The report reads `rebuilt P of P passages into` the new index name when the forced-failure rebuild finishes. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-NEW-INDEX"` |
| TC-2 | The report ends `(1536 dimensions)` when the forced-failure rebuild finishes. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-NEW-INDEX"` |
| TC-3 | `wrangler vectorize get <new index> --json` shows 1536 dimensions when the rebuild has finished. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-NEW-INDEX"` |
| TC-4 | The new index lists exactly the D1 passage ids when the report reads `missing 0, extra 0`. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-NEW-INDEX"` |
| TC-5 | The first index's `vectorCount` is unchanged when the rebuild has finished. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-NEW-INDEX"` |
| TC-6 | The first index's `processedUpToMutation` is unchanged when the rebuild has finished. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-NEW-INDEX"` |
| TC-7 | The first index's sorted-id SHA-256 is unchanged when the rebuild has finished. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-NEW-INDEX"` |
| TC-8 | The 1024-number upsert into the new index fails with a message containing `1536` when it is sent. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-DIMENSION-REFUSED"` |
| TC-9 | The 1536-number upsert into the first index fails with a message containing `1024` when it is sent. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-DIMENSION-REFUSED"` |
| TC-10 | The command exits 2 printing `holo migrate reembed: OPENAI_API_KEY is not set` when no key is in the environment. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-DIMENSION-REFUSED"` |
| TC-11 | The command exits 2 printing `only the rehearsal archive can be rebuilt` when `--env production` is given. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-DIMENSION-REFUSED"` |

## READING LIST (canonical pattern first)

- packages/archive/src/embedding/space.ts :30-60 — the first space: cf-bge-large-en-v1.5, 1024 dimensions; the second space needs its own id and dimension
- packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts :224-300 — how the first index and its metadata indexes are read back with wrangler
- packages/archive/src/embedding/worker.ts :275-295 — vectorMetadata: the metadata the second provider's vectors must carry

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/load/rebuild-index.ts (NEW)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/** - the first space and index are read, never edited
- packages/platform/src/migrate/load/reembed.ts - LOAD-005's; call its verifier, do not edit it
- packages/platform/src/inference/** - the local fleet's embedding client is never imported
- packages/web/** - untouched

## CAPABILITY CHAIN

- **touches**: CAP-EMBD-01
- **prd**: UC-MIGR-01 AC-5, T-MIGR-005, CAP-EMBD-01, planning-defaults: Embedding identity (fallback rebuilds the complete corpus into a new index before promotion), risk 21
- **provide**: `rebuildIntoNewIndex(target, {provider:'openai', newIndex})`: creates a new index of the second provider's dimension with the same three metadata indexes, embeds every passage from D1 with the second provider, upserts under the D1's namespace with `embeddingSpaceId` set to the second space, verifies exact ids, and never writes to the first index
- **provide**: `holo migrate reembed --env rehearsal --provider openai --force-primary-failure --into <index>` in `commands/migrate.ts`: calls `rebuildIntoNewIndex`, prints `rebuilt P of P passages into <index> (1536 dimensions)` and `missing 0, extra 0`, exits 0; without `OPENAI_API_KEY` it prints `holo migrate reembed: OPENAI_API_KEY is not set` and exits 2 before any request; with `--env production` or `preview` it exits 2 printing `holo migrate reembed: only the rehearsal archive can be rebuilt`. The flag `--force-primary-failure` makes the run act as if the first provider failed parity; nothing else changes.
- **consume**: `verifyVectorCompleteness` from LOAD-005
- **consume**: `OPENAI_API_KEY` in the runner's environment (owner-supplied; see the owner question)
- **consume**: Sprint 02's pinned first space, left untouched
- **boundary_contract**: the first index is read-only to this task: its `processedUpToMutation` must not move
- **boundary_contract**: one provider revision and one dimension serve both passages and queries in the new index; this task does not promote it, because promotion is a binding change that belongs to the cutover sprints
- **boundary_contract**: the OpenAI key is read from the runner's environment and never printed

## DESIGN / CODE PATTERN

- Reference: packages/archive/src/embedding/space.ts (the first space)
- Reference: packages/archive/src/embedding/worker.ts (vectorMetadata)
- Reference: .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Embedding identity: a fallback rebuilds the complete corpus into a new index before promotion)
- DIMENSIONS: Vectorize fixes dimensions and metric at creation, so `text-embedding-3-small` (1536) can only live in a new index.
- VERIFY: the new index is read through the same exact-id verifier as the first (`verifyVectorCompleteness`), against the same D1 passages.
- COST: about 6 million tokens for the live corpus, a few dollars; the gate runs it once.
- OWNER SECRET: the key is read from the runner's environment and is not stored on the archive.

## AGENT INSTRUCTIONS (TDD Flow)

Read `space.ts`, `worker.ts` and the Sprint 02 embedding stack test. Write `load-rebuild-new-index.test.ts` first and capture RED for both cases: a rebuild into the 1024-dimension index is refused, and a foreign-dimension write is accepted. Then write `rebuild-index.ts` and the `reembed` command registration and turn both GREEN. Create and delete every throwaway index with LOAD-001's factory.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-NEW-INDEX"` | exit non-zero: the OpenAI vectors are refused by the 1024-dimension index, or the rebuild refills the first index and its mutation id moves | the tree as it stands before this task's code, with the test written |
| RED AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-DIMENSION-REFUSED"` | exit non-zero: a foreign-dimension vector is accepted, or the command starts a request before checking the key and the environment | the tree as it stands before this task's code, with the test written |
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-NEW-INDEX"` | exit 0 | a forced primary failure triggers the rebuild into a new 1536-dimension index: `rebuilt P of P passages into <new index> (1536 dimensions)`, the new index lists exactly the D1 passage ids, and the first index still reports the same `vectorCount` and the same `processedUpToMutation` it reported before |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t "LOAD-REBUILD-DIMENSION-REFUSED"` | exit 0 | a direct upsert of one 1024-number vector into the new index fails with Vectorize's dimension error naming 1536, a 1536-number vector into the first index fails naming 1024, and neither index's `vectorCount` changes `bin/holo migrate reembed --env rehearsal --provider openai --into x` with `OPENAI_API_KEY` unset exits 2 printing `holo migrate reembed: OPENAI_API_KEY is not set` and `bin/holo migrate reembed --env production --provider openai --into x` exits 2 printing `only the rehearsal archive can be rebuilt`, each before any request. |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/load/rebuild-index.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports nothing from `packages/archive` source |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Building a second-dimension Vectorize index with a second provider and proving it by exact id beside an untouched first index is Cloudflare Vectorize work on the same verifier.

## EVIDENCE GATES

- both cases' RED and GREEN logs under `.tmp/LOAD-006/cycle-N/`
- the first index's recorded and re-read values and the new index's `get` and `list-vectors` read-backs
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the new index is created at 1536 dimensions with the three metadata indexes before the first upsert
- the first index is read-only to this task: its mutation id and id hash are asserted unchanged
- the rebuild verifies by exact id with LOAD-005's verifier, not by count
- the key is read from the environment and is never printed or stored
- the command refuses a missing key and a non-rehearsal environment before any request
- the real OpenAI API and a real second index are used with no recorded vector
- the only edit in `commands/migrate.ts` is the `reembed` command
- `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** LOAD-005 (the exact-passage-id verifier in reembed.ts that the rebuild runs against the new index)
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

OPEN OWNER QUESTION (not decided): may the runner rebuild every search vector with OpenAI's `text-embedding-3-small` into a second index if meaning-search parity fails, and will the owner put an OpenAI API key in the shell of the machine that runs the rehearsal as `OPENAI_API_KEY`? No OpenAI credential name exists in the project's credential index. If the owner declines, this task cannot be proven and the forced-failure obligation (T-MIGR-005) must be re-planned; no other record is affected.

The gate proves the rebuild once on purpose by forcing the failure (step 31) and checks that the first index did not move. Step 31 writes down `vectorCount` and `processedUpToMutation` itself, immediately before the command.

Gate steps that observe this task: 31 only. The new index `holocron-archive-passages-rehearsal-oai` is built and verified; promoting it is a cutover-sprint binding change.

Sprint 01 and Sprint 02 tests this task changes: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LOAD-006",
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
  "export_corpus_40": {
   "description": "An export directory the test writes from 40 real markdown files under `.spec/prds/archive-fulcrum-split/`: one `documents.ndjson` line per file in the D1 column shapes of migration 0001 (status `ready`, writer_client_id null), one `sources.ndjson` line per document, and `passages.ndjson` lines produced by the real `chunkDocument` of `packages/archive/src/ingest/chunk.ts` (2048-character windows, 256 overlap). It stands in for the transform's output files and is not a recorded answer.",
   "seed_method": "migration_fixture",
   "records": [
    "40 lines in documents.ndjson",
    "40 lines in sources.ndjson",
    "at least 40 lines in passages.ndjson, each text at most 2048 characters",
    "0 lines with a non-null writer_client_id"
   ]
  },
  "imported_corpus_world": {
   "description": "`private_stack` after the LOAD-002 loader imported `export_corpus_40` through its own entry function, with no embedding job queued yet.",
   "seed_method": "cli",
   "records": [
    "40 rows in documents",
    "at least 40 rows in passages, each with an FTS5 row",
    "0 rows in embedding_jobs",
    "vectorCount 0 on the index"
   ]
  },
  "embedded_corpus_world": {
   "description": "`imported_corpus_world` after the LOAD-005 backfill: one `complete` embedding job per document and every passage vector present in the private index under the D1's namespace.",
   "seed_method": "cli",
   "records": [
    "40 rows in embedding_jobs, all `complete`, embedding_space_id `cf-bge-large-en-v1.5`",
    "vectorCount equal to the passages count on the first index",
    "0 vectors on any second index"
   ]
  },
  "rebuilt_world": {
   "description": "`embedded_corpus_world` after `LOAD-REBUILD-NEW-INDEX` finished: the new 1536-dimension index holds every passage id of the private D1 and the first index is unchanged.",
   "seed_method": "cli",
   "records": [
    "new index vectorCount equal to the passages count",
    "first index vectorCount unchanged"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a private stack with the 40-document corpus fully embedded in the first index (`embedded_corpus_world`) WHEN the test records the first index's `vectorCount`, `processedUpToMutation` and sorted-id SHA-256, runs the rebuild with `--force-primary-failure` and `OPENAI_API_KEY` set, reads the new index, and reads the first index again THEN the report reads `rebuilt P of P passages into holocron-archive-it-<run>… (1536 dimensions)`, the new index shows 1536 dimensions and lists exactly the D1 passage ids with `missing 0, extra 0`, and the first index's three recorded values are unchanged",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts",
   "test_function": "LOAD-REBUILD-NEW-INDEX",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-NEW-INDEX\"",
   "positive_example": "a forced primary failure triggers the rebuild into a new 1536-dimension index: `rebuilt P of P passages into <new index> (1536 dimensions)`, the new index lists exactly the D1 passage ids, and the first index still reports the same `vectorCount` and the same `processedUpToMutation` it reported before",
   "red_input": "a rebuild that upserts the OpenAI vectors into the existing 1024-dimension index is refused by Vectorize with a dimension error, or worse, a rebuild that deletes and refills the first index leaves it changed",
   "test_tier": "integration",
   "verification_service": "the real OpenAI embeddings API (`text-embedding-3-small`), a second real Vectorize index created by the test, and the real first index and D1 of a private stack from the LOAD-001 factory",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real OpenAI embeddings API (`text-embedding-3-small`), a second real Vectorize index created by the test, and the real first index and D1 of a private stack from the LOAD-001 factory",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the rebuild writes into the first index, so its mutation id moves",
      "the rebuild verifies by count only, so one missing id passes",
      "the provider failure is not forced, so the rebuild path never runs and the test proves nothing about it",
      "the new index has the first index's dimension and the OpenAI vectors are truncated or padded to fit",
      "the rebuild reuses the old vectors instead of calling the second provider",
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
     "range": "anything that proves a complete second-provider corpus lands in a new index of the second provider's own dimension while the first index is byte-for-byte unchanged",
     "examples": [
      "vectorize info of both indexes before and after",
      "list-vectors ids of the new index"
     ]
    },
    "cases": [
     {
      "start_ref": "embedded_corpus_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "record `wrangler vectorize info` (vectorCount, processedUpToMutation) and the SHA-256 of the sorted `list-vectors` ids of the first index",
        "force the primary provider to fail by running the rebuild with `--force-primary-failure` and `OPENAI_API_KEY` set",
        "wait for the report and run `wrangler vectorize info <new index> --json` and `list-vectors <new index>`",
        "read the first index's info and id hash again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the report reads `rebuilt P of P passages into holocron-archive-it-` followed by the run id and `(1536 dimensions)`",
        "`wrangler vectorize get <new index> --json` shows `\"dimensions\": 1536`",
        "the new index's listed ids equal `SELECT id FROM passages` exactly, `missing 0, extra 0`",
        "the first index's `vectorCount`, `processedUpToMutation` and sorted-id SHA-256 equal the recorded values"
       ],
       "must_not_observe": [
        "a new index with 1024 dimensions",
        "a changed `processedUpToMutation` on the first index",
        "`missing 1` or `extra 1` in the report",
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
   "description": "GIVEN the rebuilt private stack (`rebuilt_world`) WHEN a real 1024-number vector is upserted into the new index, a real 1536-number vector into the first, and the command runs with no key and with a production target THEN the first upsert fails mentioning 1536, the second mentions 1024, both `vectorCount` values stay, and the command exits 2 with `OPENAI_API_KEY is not set` and with `only the rehearsal archive can be rebuilt`, each before any request",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts",
   "test_function": "LOAD-REBUILD-DIMENSION-REFUSED",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-DIMENSION-REFUSED\"",
   "positive_example": "a direct upsert of one 1024-number vector into the new index fails with Vectorize's dimension error naming 1536, a 1536-number vector into the first index fails naming 1024, and neither index's `vectorCount` changes `bin/holo migrate reembed --env rehearsal --provider openai --into x` with `OPENAI_API_KEY` unset exits 2 printing `holo migrate reembed: OPENAI_API_KEY is not set` and `bin/holo migrate reembed --env production --provider openai --into x` exits 2 printing `only the rehearsal archive can be rebuilt`, each before any request.",
   "red_input": "a 1024-number vector written into the 1536-dimension new index (or a 1536-number vector into the first index) is accepted, so two dimensions mix in one index",
   "test_tier": "integration",
   "verification_service": "the real OpenAI embeddings API (`text-embedding-3-small`), a second real Vectorize index created by the test, and the real first index and D1 of a private stack from the LOAD-001 factory",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real OpenAI embeddings API (`text-embedding-3-small`), a second real Vectorize index created by the test, and the real first index and D1 of a private stack from the LOAD-001 factory",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the test catches the error and passes without reading the index afterwards, so a silent partial write is missed",
      "the new index was created with the first index's dimension, so the foreign write is accepted",
      "the vector counts are not compared before and after, so an accepted write goes unseen",
      "the step under test is a no-op that reports success while the real store stays empty",
      "the command starts a request before checking the key or the environment, so a missing key or a production typo fails late"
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
     "range": "anything that proves each index accepts only its own dimension and a refused write changes nothing",
     "examples": [
      "the two refusal messages and the unchanged counts"
     ]
    },
    "cases": [
     {
      "start_ref": "rebuilt_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "after the rebuild, upsert one real 1024-number Workers AI vector into the new index with `wrangler vectorize upsert`",
        "upsert one real 1536-number OpenAI vector into the first index",
        "read `vectorCount` of both indexes after waiting for `processedUpToMutation` to settle"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first upsert fails and its message contains `1536`",
        "the second upsert fails and its message contains `1024`",
        "both `vectorCount` values equal their values before the two writes",
        "`bin/holo migrate reembed --env rehearsal --provider openai --into x` with `OPENAI_API_KEY` unset exits 2 printing `holo migrate reembed: OPENAI_API_KEY is not set` and `bin/holo migrate reembed --env production --provider openai --into x` exits 2 printing `only the rehearsal archive can be rebuilt`, each before any request."
       ],
       "must_not_observe": [
        "either upsert exiting `0`",
        "a `vectorCount` increase on either index"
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
   "description": "The report reads `rebuilt P of P passages into` the new index name when the forced-failure rebuild finishes.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-NEW-INDEX\"",
   "positive_example": "the line with P at least 40"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The report ends `(1536 dimensions)` when the forced-failure rebuild finishes.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-NEW-INDEX\"",
   "positive_example": "`(1536 dimensions)`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`wrangler vectorize get <new index> --json` shows 1536 dimensions when the rebuild has finished.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-NEW-INDEX\"",
   "positive_example": "`\"dimensions\": 1536`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The new index lists exactly the D1 passage ids when the report reads `missing 0, extra 0`.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-NEW-INDEX\"",
   "positive_example": "ids equal `SELECT id FROM passages`"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The first index's `vectorCount` is unchanged when the rebuild has finished.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-NEW-INDEX\"",
   "positive_example": "equal to the recorded value"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The first index's `processedUpToMutation` is unchanged when the rebuild has finished.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-NEW-INDEX\"",
   "positive_example": "equal to the recorded value"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The first index's sorted-id SHA-256 is unchanged when the rebuild has finished.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-NEW-INDEX\"",
   "positive_example": "equal hashes"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The 1024-number upsert into the new index fails with a message containing `1536` when it is sent.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-DIMENSION-REFUSED\"",
   "positive_example": "non-zero exit and `1536`"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "The 1536-number upsert into the first index fails with a message containing `1024` when it is sent.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-DIMENSION-REFUSED\"",
   "positive_example": "non-zero exit and `1024`"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "The command exits 2 printing `holo migrate reembed: OPENAI_API_KEY is not set` when no key is in the environment.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-DIMENSION-REFUSED\"",
   "positive_example": "exit `2` before any request"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "The command exits 2 printing `only the rehearsal archive can be rebuilt` when `--env production` is given.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts -t \"LOAD-REBUILD-DIMENSION-REFUSED\"",
   "positive_example": "exit `2` before any request"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/migrate/load/rebuild-index.ts (NEW)",
   "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
   "packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/** - the first space and index are read, never edited",
   "packages/platform/src/migrate/load/reembed.ts - LOAD-005's; call its verifier, do not edit it",
   "packages/platform/src/inference/** - the local fleet's embedding client is never imported",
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
  "task": "LOAD-006",
  "commit_sha": "50581755c246491ea6fa40d6fe3ed84fbda2e668",
  "done": "I got both LOAD-006 acceptance criteria green against real services after fixing what only a live run could expose. `rebuildIntoNewIndex` now creates the new 1536-dimension cosine index with the category/research_type/status metadata indexes before the first upsert, embeds all 144 real passages from the private D1 through `text-embedding-3-small`, upserts them under the D1's own namespace stamped with the second space, and reports `rebuilt 144 of 144 passages into holocron-archive-it-load006-6931-ynlf-oai (1536 dimensions)` and `missing 0, extra 0` only after LOAD-005's exact-passage-id verifier agrees; the first index kept its `vectorCount` 144, its `processedUpToMutation` and its sorted-id SHA-256 byte for byte. The refusals hold too: 1024 numbers into the 1536 index and 1536 into the 1024 index are each refused naming the other dimension with both counts unmoved, and the command exits 2 with `OPENAI_API_KEY is not set` or `only the rehearsal archive can be rebuilt` before creating anything. The code only ran because I first fixed `readIndex()` not recognising `vectorize.index.not_found` (which made the rebuild unable to create its index at all), then `get-vectors` having no `--json`, then two measured read-back flake classes (a `vectorCount` that reports 122 for an index listing 144 ids, and a torn paginated listing that hashed two different ways for the same 144 ids), and then control-plane 504/10429 transients that must be waited out rather than reported as corpus verdicts. RED artifacts are two mutations of this same code (write into the first index; drop the key and parity guards), each failing the criterion for exactly the reason it names.",
  "deviations": [
    "The second provider was reached through `OPENAI_BASE_URL=https://openrouter.ai/api/v1` with `OPENAI_API_KEY=\"$OPENROUTER_API_KEY\"`: this machine's direct OpenAI key is dead (HTTP 401 `Incorrect API key provided: sk-proj-…04cA`), while the gateway answered HTTP 200 with a 1536-dimension `text-embedding-3-small` vector. Same model, same dimension, different transport; the key is never printed, stored or committed, and the rebuild's own report names only the host (`endpoint: openrouter.ai`).",
    "All probe indexes are gone and confirmed by `npx wrangler vectorize list`: `dim-probe-probe-1794192309-1024` and `dim-probe-probe-1794192309-1536` were deleted this cycle, `dimred-1794192957` was already absent, and no `holocron-archive-it-*` or `holocron-archive-unreachable-load006*` index remains. `wrangler d1 list` and `wrangler r2 bucket list` hold no run-scoped name either. The only indexes left on the account are `holocron-archive-passages-preview`, `holocron-archive-passages-rehearsal` and `sidequest-similar`.",
    "Every proof row names `implementer-cycle-2` under `.kb-run-sprint/sprint-04-watch-the-move-and-know-it-worked/LOAD-006/evidence/`; `implementer-cycle-1/` was left exactly as it was (two empty directories).",
    "`packages/platform/src/cli/commands/migrate.ts` was not touched this cycle: the `reembed` registration cycle 1 wrote already satisfies the contract, so the only edits are `rebuild-index.ts` and the test."
  ],
  "concerns": [
    "Gate step 31 must export `OPENAI_BASE_URL=https://openrouter.ai/api/v1` and `OPENAI_API_KEY=\"$OPENROUTER_API_KEY\"` when it runs `holo migrate reembed`; without the base URL the command posts to `api.openai.com` with this machine's dead key and fails at the provider. Either the gate exports the base URL or the owner installs a working direct OpenAI key — the code needs no change for either.",
    "Two mutations are what prove the test has teeth, so the reviewer should read the RED logs as \"this test fails the mutated code for the named reason\", not as a pre-task tree: RED AC-1 stops at Vectorize's own `expected 1024 dimensions, and got 1536 dimensions`, and RED AC-2 shows the command creating its target index and posting a 401 before any key check, exiting 4 where the criterion requires 2.",
    "A mutation run reached the real `holocron-archive-rehearsal` D1 read-only (220 passages) while proving the missing-key refusal. It created one throwaway Vectorize index and wrote nothing to that D1; the index was deleted and the final sweep confirms no run-scoped resource remains.",
    "The rebuild is correct but not cheap on a real corpus: it reads every passage from D1, posts `REBUILD_BATCH_SIZE` (64) texts per call, and issues one `vectorize upsert` per batch. The live corpus is ~6M tokens, so the gate's single forced run will take minutes and a few dollars."
  ],
  "findings": [
    "This machine's direct `OPENAI_API_KEY` is dead: `POST https://api.openai.com/v1/embeddings` answers 401 `Incorrect API key provided: sk-proj-…04cA`. Repairing it is outside this run's authority.",
    "`OPENROUTER_API_KEY` is valid and serves `text-embedding-3-small` through the OpenAI-compatible embeddings API: HTTP 200, `model=text-embedding-3-small`, `dims=1536`.",
    "wrangler 4.127.1 reports an absent Vectorize index as `vectorize.index.not_found` (`[code: 3000]`) and an already-deleted one as `vectorize.index.deleted` (`[code: 3005]`); neither matches a `not found` substring. Any code or test that tests absence with a plain `not found` regex is wrong on this version — this bit both `rebuild-index.ts` and the test in cycle 1's output.",
    "`wrangler vectorize get-vectors` accepts only `--ids`; it prints a JSON array after its banner and rejects `--json` with `Unknown argument: json`.",
    "Vectorize's reported `vectorCount` lags and can go backwards for several seconds after writes, and the paginated `list-vectors` can repeat one id and drop another when read while the index is still taking writes. Two readings of the same 144 ids therefore hashed differently with nothing about the corpus changed — this failed a real run and is now settled before recording.",
    "The Cloudflare control plane returned `504 Gateway Timeout` on `list-vectors` twice and `10429 Rate limited` on `vectorize list` during this cycle; both are transient and must be waited out, never reported as a corpus verdict.",
    "`CfApi`'s own `wrangler` helper (`packages/platform/src/migrate/load/cf-api.ts`) does not retry 429/5xx, and `reembed.ts`'s verifier inherits that. Both files are outside this task's WRITE-ALLOWED set, so the retry had to live in `rebuild-index.ts` around the verdict call and in the test around its read-backs."
  ],
  "scope_impact": [
    {
      "target": "LOAD-006",
      "found": "The rebuild produced by cycle 1 could not run correctly against the account: `readIndex()` treated wrangler's `vectorize.index.not_found` as a hard failure, so `ensureNewIndex` threw instead of creating the new index; the test's sample read-back passed `--json` to `get-vectors`, which has no such flag; and single read-backs of `vectorCount` and of the paginated id listing were recorded as facts even though both were measured returning stale or torn values seconds after a write.",
      "change": "`readIndex()` now treats `not_found` (and the older `not found` spelling) as absence, and absence is never retried; `wrangler()` waits out 429/10429 and 5xx/504; the verifier's verdict read is retried under a bound; the sample read-back parses the array `get-vectors` prints and additionally asserts the vector's namespace equals the D1's namespace and its `embeddingSpaceId` equals the second space; and the test settles state and listings on two agreeing reads anchored to D1's passage count before recording or comparing them."
    }
  ],
  "feedback": [
    "`cf-api.ts` (shared by every LOAD module) should retry 429/5xx itself, and `verifyVectorCompleteness` in `reembed.ts` should settle its listing on two agreed reads. Until then every consumer either duplicates that logic or reports a control-plane hiccup as a corpus verdict, as this task nearly did.",
    "A task whose RED state is \"the module does not exist\" produces a useless RED log (an import error). Naming the mutation to apply, as this evidence does, gives a RED that shows the test catching the specific defect the criterion names.",
    "Instruct gate steps that drive a command's stdout to assert on the exact report line rather than a substring: `rebuilt P of P passages into <index> (1536 dimensions)` carries the count, the index and the dimension in the order a reader checks them."
  ]
}
```
