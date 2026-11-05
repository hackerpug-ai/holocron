# EMB-002 — Embed every saved document through a D1-owned retry worker, started at save time and by cron, and expose the query helpers the door compiles against

> Sprint: [`sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`](./SPRINT.md) · Wave: B
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** After Sprint 01 a save leaves one pending `embedding_jobs` row and nothing ever embeds it, so no document can be found by meaning and a vector from the wrong model cannot be told from the right one. **Why it matters.** `hybrid_search` (TOOL-003) and `search_vector` (TOOL-004) read vectors this task writes, through helpers this task exports; the gate's meaning query must succeed on the real provider inside five minutes. **Current.** The device embeds with Qwen3 on the local fleet through `packages/platform/src/inference/embed.ts`; the archive has no embedding code, `packages/archive` is not on disk, and `scheduled` exists only as DOOR-014's recovery sweep. **Desired.** A D1-owned worker with a lease claim, retry with backoff capped at 120 seconds, a stale-revision guard and a tombstone drain, started by each /mcp request and by the cron, plus the space constants and the namespaced query helper.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Export from src/embedding/space.ts: `EMBEDDING_SPACE_ID = 'cf-bge-large-en-v1.5'`, `EMBEDDING_SPACE_REVISION = 1`, `EMBEDDING_MODEL = '@cf/baai/bge-large-en-v1.5'`, `EMBEDDING_DIMENSIONS = 1024`, `embedQuery(env, text): Promise<number[]>` (prepends bge's query instruction `Represent this sentence for searching relevant passages: `), `embedPassages(env, texts): Promise<number[][]>` (no prefix, at most 50 texts per call) and `getVectorNamespace(db): Promise<string>`.
- MUST: Export from src/embedding/query.ts: `queryVectors(env, vector, opts?: { topK?: number; filter?: { category?: string; research_type?: string; status?: string } }): Promise<{ id: string; score: number }[]>`. topK defaults to 20 and is capped at 100 because no metadata is requested; ids are passage ids; the namespace is resolved inside; it does not join D1.
- MUST: Export from src/embedding/worker.ts: `runEmbeddingJobs(env, opts?: { model?: string; now?: Date })` and `nextAttemptDelaySeconds(attempts)` = min(120, 10 * 2^(attempts-1)). `env` is structurally `{ DB: D1Database; AI?: Ai; VECTORIZE?: VectorizeIndex }` and the module imports nothing from `cloudflare:workers`, so a Node test can import it.
- MUST: Claim a job by lease: `UPDATE embedding_jobs SET next_attempt_at = <now + 120 s> WHERE id = ? AND status = 'pending' AND (next_attempt_at IS NULL OR next_attempt_at <= <now>)` and proceed only when one row changed. This keeps the request-started run and the cron from embedding one job twice.
- MUST: Per claimed job: if documents.revision differs from the job's document revision, close it `complete` with last_error `SUPERSEDED_BY_REVISION <n>` and make no provider or Vectorize call. Otherwise read the document's passages in ordinal order, embed them with embedPassages, upsert them in batches of at most 1000 with id = passage id, the namespace from getVectorNamespace, and metadata documentId, revision, embeddingSpaceId plus category, research_type and status when not null, then close the job `complete` with completed_at and attempts incremented.
- MUST: Classify errors: Workers AI model-not-found or invalid-input rejections are permanent (status `failed`, last_error naming the cause, never retried); every other provider, network and Vectorize error is retryable (status stays `pending`, attempts + 1, next_attempt_at = now + nextAttemptDelaySeconds(attempts), last_error naming the cause). Derive the permanent set from the real error captured in the RED run for the unknown model, and treat anything unrecognised as retryable.
- MUST: When the AI or VECTORIZE binding is absent, leave every job pending with last_error `EMBEDDING_PROVIDER_UNBOUND`, change neither attempts nor next_attempt_at, and throw nothing: production runs this on the top-level cron where this sprint adds no binding.
- MUST: Before claiming jobs, drain vector_tombstones: read up to 100 rows, call deleteByIds on them in the archive's namespace, and delete the tombstone rows only after the call succeeds.
- MUST: In src/index.ts, after the door answers any /mcp request, start `ctx.waitUntil(runEmbeddingJobs(env))`; and in the `scheduled` export DOOR-014 created, call `runEmbeddingJobs(env)` beside DOOR-014's sweep without replacing or reordering it. waitUntil only accelerates; D1 owns completion.
- MUST: getVectorNamespace reads embedding_state key `vector_namespace`; when absent it runs `INSERT OR IGNORE` of `ns-<uuid>` and re-reads, so two racing callers agree.
- MUST: Name the eight cases with the tokens EMB-002-SAVE-TO-FINDABLE, EMB-002-SAVE-REACHES-COMPLETE, EMB-002-STALE-REVISION, EMB-002-RETRY-PENDING, EMB-002-PERMANENT-FAILED, EMB-002-BACKOFF, EMB-002-NAMESPACE-ISOLATED and EMB-002-TOMBSTONE at the start of their it() titles so `-t` selects exactly one.
- MUST: UNIT_TEST_JUSTIFIED: This task involves pure logic with zero I/O — unit tests justified because the delay function maps an attempt number to seconds and the 120 second cap is a number the PRD pins.
- NEVER: Mock, stub or fake Workers AI, Vectorize or D1; no recorded vector closes any case.
- NEVER: Write `is_public` into vector metadata, or add a second cron, or replace DOOR-014's sweep.
- NEVER: Hardcode the space id outside src/embedding/space.ts (TOOL-002's job insert must not carry a second copy).
- NEVER: Write a vector id longer than 64 bytes or metadata above 10 KiB.
- NEVER: Join D1 inside queryVectors, or add a search_vector or hybrid_search handler: TOOL-003 and TOOL-004 own those.
- NEVER: Edit packages/web, packages/platform, the migration or wrangler.jsonc.
- STRICTLY: Poll with a 300 second ceiling wherever the proof waits on Vectorize: it applies writes asynchronously and a read straight after an upsert is wrong.
- STRICTLY: Use a temp --persist-to directory per run for local D1 and never the shared .wrangler state.
- STRICTLY: `getPlatformProxy` with remote bindings supplies the real AI and Vectorize bindings in the Node cases; confirm on wrangler 4.127.1 that it honours `remote: true` for Vectorize, and use `unstable_startWorker` if it does not.

## SPECIFICATION

**Objective:** Make a save findable by meaning: a D1-owned worker embeds every pending job with Workers AI bge-large-en-v1.5 and upserts the vectors into a per-database Vectorize namespace, started by the save request and by the cron, plus the space constants and the namespaced query helper that the door's meaning search compiles against.

**Success state:** All eight cases pass with 0 retries: a seeded pending job completes with 3 vectors of 1024 numbers found by their own text; a store_document through a local door reaches `complete` with no test-side call; a stale-revision job closes superseded; a Vectorize refusal leaves the job pending with attempts 1; an unknown model ends failed; the delay caps at 120; two archives never see each other's vectors; and a deleted passage loses its vector.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **unembedded_cape_sorrel_document** (cli): A local D1 (temp --persist-to, migrations 0001-0003 applied) holding the rows store_document writes in one batch: one document at revision 1 titled `Cape Sorrel signal station` with 3 passages (the first reads `The heliograph relay at Cape Sorrel flashed its last message in 1911.`), their FTS rows and one `embedding_jobs` row with status `pending` for revision 1 of embedding space `cf-bge-large-en-v1.5` revision 1. Vectorize index `holocron-archive-passages-preview` holds no vector for those 3 passage ids.
- **stale_revision_world** (cli): Local D1 with one document at revision 2 whose single passage reads `Glacier meltwater feeds the Kangerlussuaq fjord every July.` and two pending `embedding_jobs` rows: revision 2 created first, revision 1 created second, so a worker that ignores revisions processes revision 1 last and overwrites revision 2. Vectorize holds no vector for the passage id.
- **pending_job_vectorize_missing** (cli): The same shape as unembedded_cape_sorrel_document, plus one `embedding_state` row whose key is `vector_namespace` and whose value is a 100-byte namespace (`ns-` followed by 97 characters), past Vectorize's 64-byte namespace cap. The worker runs with the real Workers AI and Vectorize bindings from the preview config, so the embedding provider answers and the real upsert is refused with `VECTOR_UPSERT_ERROR (code = 40013): namespace too long ... max is 64 bytes, got 100 bytes`. The id is kept from the original plan; the world it names is a namespace Vectorize refuses, not a missing index, because a Vectorize binding never names its index to the worker: the account refuses such a binding at remote-session creation with `10159 Vectorize binding 'VECTORIZE' references index 'holocron-archive-passages-missing' which was not found`, before any Worker exists, so no test-only wrangler config can put a missing index in front of the worker.
- **pending_job_unknown_model** (cli): The same shape as unembedded_cape_sorrel_document. The worker is called with model `@cf/baai/bge-model-that-does-not-exist`, so the real Workers AI binding rejects the call.
- **backoff_attempts** (cli): Attempt numbers 1 through 8 passed to the delay function.
- **fresh_archive_pair** (cli): Two fresh local D1 databases A and B (separate temp --persist-to directories, migrations 0001-0003 applied), each holding one document seeded the way store_document writes it with the text `The heliograph relay at Cape Sorrel flashed its last message in 1911.`, one pending embedding_jobs row each, and different passage ids.
- **embedded_three_passage_document** (cli): The unembedded_cape_sorrel_document world after runEmbeddingJobs has completed its job: 3 passages with vectors in the archive's namespace, job complete.
- **door_preview_env_clean** (cli): A fresh local archive from startDoor() with CLOUDFLARE_ENV=preview, and one client `emb-agent` issued by the real holo CLI with scopes archive:read,archive:write. No call to runEmbeddingJobs is made by the test.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A pending job becomes complete: 3 vectors of 1024 numbers with provenance metadata, found by their own sentence

**GIVEN** unembedded_cape_sorrel_document
**WHEN** runEmbeddingJobs(env) runs with the real Workers AI and Vectorize bindings until the job is no longer pending, for at most 300 seconds
**THEN** the job row is `complete` with attempts at least 1, Vectorize returns 3 vectors of length 1024 whose metadata holds documentId, revision 1 and embeddingSpaceId `cf-bge-large-en-v1.5`, and a query for the heliograph sentence returns its passage id first with a score above 0.7

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts` |
| Test function | `EMB-002-SAVE-TO-FINDABLE` |
| Tier | `integration` |
| Verification service | `the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-TO-FINDABLE` |
| Positive example | With the worker implemented, running it once on unembedded_cape_sorrel_document leaves the job `complete`, 3 vectors of length 1024 in Vectorize, and a Vectorize query for the embedded sentence returns the first passage id. |

SCENARIO_SUMMARY: Real Workers AI embeds the 3 seeded passages and real Vectorize stores them under the archive's namespace; read-back shows 3 vectors of 1024, the metadata, and the heliograph passage first.

### AC-2 — A save through a local door reaches complete with no cron and no test-side call

**GIVEN** door_preview_env_clean
**WHEN** store_document is called through the MCP client on a door started with CLOUDFLARE_ENV=preview and D1 is polled every 5 seconds for at most 300 seconds
**THEN** the save answers embeddingStatus `pending`, the job row reaches `complete` within 300 seconds without the test calling runEmbeddingJobs, and queryVectors for the saved sentence returns the passage id read from D1 with a score above 0.7

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts` |
| Test function | `EMB-002-SAVE-REACHES-COMPLETE` |
| Tier | `integration` |
| Verification service | `a real wrangler dev archive Worker (CLOUDFLARE_ENV=preview) on a fresh local D1 with remote Workers AI and Vectorize, called by the official MCP SDK client over Streamable HTTP` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-REACHES-COMPLETE` |
| Positive example | With the save-time acceleration in index.ts, a store_document through a local door with CLOUDFLARE_ENV=preview ends with its embedding_jobs row `complete` within 300 seconds and the test never calls runEmbeddingJobs. |

SCENARIO_SUMMARY: A real wrangler dev door with remote AI and Vectorize completes the job started by the save request itself; the test only polls.

### AC-3 — A job for a revision the document has moved past writes nothing and closes as superseded

**GIVEN** stale_revision_world
**WHEN** runEmbeddingJobs(env) runs until neither job is pending, for at most 300 seconds
**THEN** the revision-2 job is `complete`, the revision-1 job is `complete` with last_error starting `SUPERSEDED`, the passage's vector metadata holds revision 2, and a query for the revision-2 text returns that passage id with a score above 0.7

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts` |
| Test function | `EMB-002-STALE-REVISION` |
| Tier | `integration` |
| Verification service | `the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-STALE-REVISION` |
| Positive example | With the revision guard, running the worker on stale_revision_world leaves the revision-1 job `complete` with last_error naming SUPERSEDED, and the passage's vector metadata reads revision 2. |

SCENARIO_SUMMARY: Two pending jobs for one passage, the stale one created last; after the run the vector is labelled revision 2 and the stale job is closed superseded, not failed.

### AC-4 — A retryable failure leaves the job pending with a counted attempt and a bounded next attempt time

**GIVEN** pending_job_vectorize_missing
**WHEN** runEmbeddingJobs(env) runs once with the real Workers AI and Vectorize bindings against a database whose embedding_state vector_namespace is 100 bytes, then runs again at once
**THEN** the job is `pending` with attempts 1, next_attempt_at 10 to 120 seconds after the first run and a last_error containing `VECTOR_UPSERT_ERROR`, `40013` and `namespace too long`, and the second run leaves attempts at 1

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts` |
| Test function | `EMB-002-RETRY-PENDING` |
| Tier | `integration` |
| Verification service | `the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-RETRY-PENDING` |
| Positive example | With retry handling, one run on pending_job_vectorize_missing leaves the job `pending`, attempts 1, next_attempt_at between 10 and 120 seconds after the run, and a last_error carrying Vectorize's own `VECTOR_UPSERT_ERROR` code 40013 and the too-long namespace; the same run on unembedded_cape_sorrel_document with the real index ends `complete`. |

SCENARIO_SUMMARY: The provider answers and real Vectorize refuses the seeded 100-byte namespace; the job stays pending, counts one attempt and is not due again at once.

### AC-5 — A provider rejection that retrying cannot fix closes the job as visibly failed

**GIVEN** pending_job_unknown_model
**WHEN** runEmbeddingJobs(env, { model: '@cf/baai/bge-model-that-does-not-exist' }) runs twice
**THEN** the job is `failed` with a last_error containing `bge-model-that-does-not-exist`, and attempts reads 1 after the first run and still 1 after the second

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts` |
| Test function | `EMB-002-PERMANENT-FAILED` |
| Tier | `integration` |
| Verification service | `the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-PERMANENT-FAILED` |
| Positive example | Running the worker with the unknown model name on pending_job_unknown_model leaves the job `failed` with last_error naming the model, and a second run does not change attempts. |

SCENARIO_SUMMARY: The real Workers AI binding rejects an unknown model; the job ends failed with the reason and is not retried.

### AC-6 — The retry delay doubles from 10 seconds and never exceeds 120

**GIVEN** backoff_attempts
**WHEN** nextAttemptDelaySeconds is called for attempts 1 through 8
**THEN** attempt 1 gives 10, attempt 4 gives 80, attempt 5 gives 120 and attempt 8 gives 120, and no value exceeds 120

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts` |
| Test function | `EMB-002-BACKOFF` |
| Tier | `unit` |
| Verification service | `the pure function nextAttemptDelaySeconds` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-BACKOFF` |
| Positive example | nextAttemptDelaySeconds(1) is 10, (2) 20, (3) 40, (4) 80, (5) 120, and (8) 120. |

SCENARIO_SUMMARY: A pure function: 10, 20, 40, 80, 120, 120, 120, 120.

### AC-7 — Each archive database owns its Vectorize namespace, so test runs never crowd the live index

**GIVEN** fresh_archive_pair
**WHEN** runEmbeddingJobs runs for archive A and for archive B, then queryVectors is called for each with the embedding of the shared sentence
**THEN** the two embedding_state vector_namespace values differ and both start with `ns-`, A's query contains A's passage id and not B's, B's contains B's and not A's, and getVectorNamespace called 2 times on A returns the identical string

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts` |
| Test function | `EMB-002-NAMESPACE-ISOLATED` |
| Tier | `integration` |
| Verification service | `the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-NAMESPACE-ISOLATED` |
| Positive example | Two fresh archives embed the same sentence; queryVectors on archive A returns A's passage id and never B's, and the two embedding_state vector_namespace values differ. |

SCENARIO_SUMMARY: Two fresh D1 databases embed the same sentence into the real index; each query sees only its own passage id.

### AC-8 — A passage deleted from D1 has its vector deleted by the worker

**GIVEN** embedded_three_passage_document
**WHEN** one passage row is deleted with SQL, vector_tombstones is read, runEmbeddingJobs runs, and queryVectors is polled for at most 300 seconds
**THEN** vector_tombstones holds 1 row naming the deleted id before the run and 0 rows after it, queryVectors for the deleted text returns 0 hits whose id equals the deleted id, and the other 2 passages are each returned at rank 1 by their own text

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts` |
| Test function | `EMB-002-TOMBSTONE` |
| Tier | `integration` |
| Verification service | `the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-TOMBSTONE` |
| Positive example | Deleting one passage row of an embedded document leaves one vector_tombstones row; after the next run that row is gone and queryVectors for that passage's text no longer returns its id while the other two ids remain. |

SCENARIO_SUMMARY: The trigger from migration 0003 writes the tombstone; the worker deletes the vector, then the row.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | A pending job completes with 3 provenance-tagged 1024-number vectors that their own text finds. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-TO-FINDABLE` |
| TC-2 | A store_document on a local door ends with its job complete, started by the request and not by the test. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-REACHES-COMPLETE` |
| TC-3 | A stale-revision job is closed superseded and cannot replace the current vector. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-STALE-REVISION` |
| TC-4 | A Vectorize refusal leaves the job pending with attempts 1 and a bounded next attempt. | AC-4 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-RETRY-PENDING` |
| TC-5 | A permanent provider rejection ends failed with its reason and is not retried. | AC-5 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-PERMANENT-FAILED` |
| TC-6 | nextAttemptDelaySeconds is capped at 120 seconds. | AC-6 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-BACKOFF` |
| TC-7 | Two archives never see each other's vectors. | AC-7 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-NAMESPACE-ISOLATED` |
| TC-8 | A deleted passage's vector is removed and its tombstone cleared. | AC-8 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-TOMBSTONE` |

## READING LIST (canonical pattern first)

- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :35-40, 66-77 - readiness bound, backoff cap, permanent rejection, embedding identity
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md` :123-141 - CAP-EMBD-01 hops and failure modes
- `.spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-010.md` :24-45 - the batch that writes the document, passages, FTS rows and one pending embedding_jobs row; creates src/ingest/chunk.ts
- `.spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-003.md` :18-30, 120-130 - migration 0001 creates embedding_jobs keyed by document revision and embeddingSpaceRevision; columns are not pinned
- `.spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-016.md` :36-52 - startDoor and DOOR_TARGET_URL contract
- `packages/platform/src/inference/chunk.ts` :1-160 - 2048-character passages with 256 overlap: how long one passage is against the model's 512-token input
- `packages/platform/src/etl/ingest-document.ts` :37-80 - embeddingStatus is derived from real pending work, never a constant
- `packages/platform/src/inference/embed.ts` :1-60 - the device embed call: 1024-d, query/document prefix asymmetry the new provider does not share
- `.tmp/kb-sprint-tasks-plan/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door-round/notes.md` :69-144 - what the device really does: embedding failure fails closed as ROLE_UNAVAILABLE (C), shrinking update must delete old vectors (E)

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/embedding/space.ts (NEW)
- packages/archive/src/embedding/query.ts (NEW)
- packages/archive/src/embedding/worker.ts (NEW)
- packages/archive/src/index.ts (MODIFY)
- packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts (NEW)
- packages/archive/tests/sprint-02/fixtures/wrangler.vectorize-missing.jsonc (DELETE: no test-only config can put a missing index in front of the worker, so AC-4 no longer uses it)

**WRITE-PROHIBITED**

- packages/web/**
- packages/platform/**
- packages/archive/wrangler.jsonc
- packages/archive/migrations/**
- packages/archive/src/door/**

## CAPABILITY CHAIN

- **touches**: CAP-EMBD-01
- **provide**: src/embedding/space.ts: EMBEDDING_SPACE_ID ('cf-bge-large-en-v1.5'), EMBEDDING_SPACE_REVISION (1), EMBEDDING_MODEL ('@cf/baai/bge-large-en-v1.5'), EMBEDDING_DIMENSIONS (1024), embedQuery(env, text), embedPassages(env, texts), getVectorNamespace(db)
- **provide**: src/embedding/query.ts: queryVectors(env, vector, opts)
- **provide**: src/embedding/worker.ts: runEmbeddingJobs(env, opts), nextAttemptDelaySeconds(attempts)
- **provide**: src/index.ts: the fetch handler starts runEmbeddingJobs under ctx.waitUntil after each /mcp request; a scheduled handler calls it every minute
- **consume**: DOOR-003 (embedding_jobs, documents and passages tables from migration 0001)
- **consume**: DOOR-010 (the save batch that writes one pending embedding_jobs row)
- **consume**: DOOR-014 (the `scheduled` export and the shared sweep in src/index.ts)
- **consume**: DOOR-016 (startDoor, createLocalArchive, connectClient)
- **consume**: CLI-102 (holo() and d1Rows() in tests/harness/holo-cli.ts)
- **consume**: EMB-001 (bindings, index, migration 0003; a Sprint 02 dependency)
- **boundary_contract**: Embedding identity: work is keyed by document revision and embedding-space revision; a stale job writes nothing
- **boundary_contract**: Embedding readiness: pending with backoff capped at 120 seconds, permanent rejection stays failed, ready within 5 minutes
- **boundary_contract**: vector id is the passage id, at most 64 bytes
- **boundary_contract**: Vectors live in a per-database namespace stored in embedding_state, so a local door never writes into the namespace the preview door reads
- **boundary_contract**: A passage deleted from D1 leaves a vector_tombstones row (trigger from migration 0003); the worker deletes the vector, then the row
- **boundary_contract**: Metadata written on each vector: documentId, revision, embeddingSpaceId, and category, research_type, status when not null; is_public is never written because it changes on every share
- **boundary_contract**: Provider absent or failing: embedQuery and queryVectors throw an Error whose `code` is ROLE_UNAVAILABLE (fail closed, as the device does); the worker leaves jobs pending
- **boundary_contract**: A job with an empty embedding_space_id is treated as the pinned space (Sprint 01's insert does not name the column)

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Embedding readiness, Embedding identity)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-EMBD-01)
- .tmp/kb-sprint-tasks-plan/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door-round/notes.md (mastra-planner C, E; cloudflare-workers-planner cross_lens_notes)
- https://developers.cloudflare.com/vectorize/platform/limits/
- https://developers.cloudflare.com/workers-ai/models/bge-large-en-v1.5/

**Interaction notes**

- READ FIRST, once Sprint 01 has landed: migrations 0001, 0002 and EMB-001's 0003 for the real embedding_jobs column names (job id, document id, document revision, created_at), `src/index.ts` for DOOR-014's `scheduled` export and its sweep, `src/door/tools/documents.ts` for the save batch, and `tests/harness/door-harness.ts` for startDoor.
- HOW A SAVE REACHES `complete`: the fetch handler starts runEmbeddingJobs under ctx.waitUntil after each /mcp request, so store_document, update_document and research_deliver need no per-handler code. Crons do not fire under wrangler dev. Set `process.env.CLOUDFLARE_ENV = 'preview'` before startDoor() so the preview bindings are selected (an unflagged door has no provider and its jobs stay pending under EMBEDDING_PROVIDER_UNBOUND).
- `scheduled` can also be driven locally: with plain `wrangler dev`, `GET /cdn-cgi/local/scheduled` ran the handler on wrangler 4.127.1 in a scratch Worker (mcp-planner probe). The deployed proof is TOOL-007's TOOL-007-CRON-COMPLETES, not this task's.
- RUN ISOLATION: each D1 database owns a namespace `ns-<uuid>` in embedding_state, so a local door with remote bindings never writes into the namespace the preview door reads. No deletion of abandoned namespaces is needed: they are invisible to every query and cost storage only.
- METADATA: category, research_type and status exist as Vectorize metadata indexes (EMB-001). A stale value there costs a miss and never a wrong hit, because TOOL-003 re-checks every filter in D1 after the join. is_public is never written.
- UPDATE_DOCUMENT (TOOL-002) bumps documents.revision only when passage text changes, inserts a job with the new revision in the same batch, and relies on the passages AFTER DELETE trigger for tombstones; this task writes no Vectorize call for it.
- RED: run each case against Sprint 01's code: no worker exists, so jobs stay pending. Save the RED output under .tmp/EMB-002/cycle-1/red/.
- TIMING: a 300 second poll is the readiness bound (PRD planning defaults, 5 minutes). Vectorize applies writes asynchronously.

**Pattern:**

```ts
// packages/archive/src/embedding/worker.ts (names of D1 columns come from the landed migrations)
export const nextAttemptDelaySeconds = (attempts: number) => Math.min(120, 10 * 2 ** (attempts - 1));

export async function runEmbeddingJobs(env: EmbeddingEnv, opts: { model?: string; now?: Date } = {}) {
  if (!env.AI || !env.VECTORIZE) return markUnbound(env.DB);
  await drainTombstones(env);
  for (const job of await claimDueJobs(env.DB, opts.now ?? new Date())) {
    try { await embedOneJob(env, job, opts.model ?? EMBEDDING_MODEL); }
    catch (e) { await recordFailure(env.DB, job, e); } // permanent -> failed, otherwise pending + backoff
  }
}
```

**Pattern source:** packages/platform/src/etl/ingest-document.ts:37-80 (embeddingStatus derived from real pending work) and the Sprint 01 DOOR-014 scheduled sweep for the claim-by-lease style

**Anti-pattern:** Awaiting the worker inside the request; a constant embeddingStatus; one shared Vectorize namespace for every database; a vector id built from document id and ordinal longer than 64 bytes; swallowing a provider error and marking the job complete; retrying a permanent rejection forever; a mocked AI binding or a recorded vector.

## AGENT INSTRUCTIONS (TDD Flow)

Write the eight cases FIRST in tests/sprint-02/emb002-embedding-worker.test.ts and run each against Sprint 01's code: every case fails because no worker exists. Save RED under `.tmp/EMB-002/cycle-1/red/`. Then write space.ts, worker.ts, query.ts and the src/index.ts wiring and turn AC-1 GREEN first, then AC-2, and the rest in order. Save GREEN under `.tmp/EMB-002/cycle-1/green/`. Seed local D1 with the CLI as fixtures describe, never with a mocked binding. A case that needs a credential fails closed when none is present; it never skips.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-TO-FINDABLE` | exit 0 and 1 passed; the THEN of AC-1 holds | a pending job leaves `complete` with 3 vectors of length 1024 that their own sentence finds |
| AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-REACHES-COMPLETE` | exit 0 and 1 passed; the THEN of AC-2 holds | a local-door save ends `complete` within 300 seconds with no test-side run |
| AC-3 | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-STALE-REVISION` | exit 0 and 1 passed; the THEN of AC-3 holds | the revision-1 job closes complete with SUPERSEDED and the vector reads revision 2 |
| AC-4 | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-RETRY-PENDING` | exit 0 and 1 passed; the THEN of AC-4 holds | the job stays pending, attempts 1, next attempt 10 to 120 seconds on, last_error carrying 40013 |
| AC-5 | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-PERMANENT-FAILED` | exit 0 and 1 passed; the THEN of AC-5 holds | the job ends failed naming the model and attempts does not change on the second run |
| AC-6 | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-BACKOFF` | exit 0 and 1 passed; the THEN of AC-6 holds | 10, 20, 40, 80, 120 and 120 for attempt 8 |
| AC-7 | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-NAMESPACE-ISOLATED` | exit 0 and 1 passed; the THEN of AC-7 holds | archive A's query returns A's passage id and never B's |
| AC-8 | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-TOMBSTONE` | exit 0 and 1 passed; the THEN of AC-8 holds | the tombstone row is cleared and the deleted passage's id is no longer returned |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/embedding/space.ts packages/archive/src/embedding/query.ts packages/archive/src/embedding/worker.ts packages/archive/src/index.ts packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Workers AI and Vectorize bindings, D1-owned retry work, scheduled handlers and waitUntil are Cloudflare Workers platform work.

## EVIDENCE GATES

- RED and GREEN logs under .tmp/EMB-002/cycle-N/
- the GREEN log holds the Vectorize read-backs and the job rows, and no key
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- each case proven against real Workers AI, Vectorize and D1 with its negative control failing the stated way
- the verify command of every AC selects this task's own test file and exactly one token
- runEmbeddingJobs claims by lease, is idempotent under overlapping runs, and leaves jobs pending without error when no binding exists
- DOOR-014's sweep in the scheduled export is intact and runEmbeddingJobs runs beside it
- vector ids are passage ids, metadata never holds is_public, and every upsert and query uses the database's namespace
- src/index.ts changes only the waitUntil start and the one call in scheduled
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** EMB-001 (the bindings, minute cron, migration 0003 tables embedding_state and vector_tombstones, and the three metadata indexes this worker writes against)
- **Blocks:** TOOL-003, TOOL-004, TOOL-007

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- Owner decisions 2026-11-02, binding: the account is on Workers Paid; passages stay at 2048 characters and a tail past the model's 512-token input is accepted for now, which Sprint 04 can revisit at the re-embed.
- Consumes from Sprint 01: DOOR-003 (tables), DOOR-010 (the pending job row), DOOR-014 (`scheduled` and its sweep in src/index.ts), DOOR-016 (startDoor) and CLI-102 (holo, d1Rows). Their files are not on disk yet; read them as they landed.
- `src/index.ts` is a shared Sprint 01 file: this task edits only the fetch wrapper's waitUntil start and one call inside DOOR-014's `scheduled`. TOOL-003 and TOOL-004 import `src/embedding/space.ts` and `src/embedding/query.ts`; keep the exports named exactly as listed.
- Known gaps, stated plainly: a live provider outage cannot be produced without a fake, so EMB-002-RETRY-PENDING seeds a 100-byte namespace that real Vectorize refuses with `VECTOR_UPSERT_ERROR` code 40013 — a real refusal of a real request, not a simulated outage — and the production drill (commit a save during a real provider failure, replace the Worker, recover) stays in Sprint 08. A missing index cannot be the world: a Vectorize binding never names its index to the worker, and the account refuses such a binding at remote-session creation with `10159 ... which was not found`, before any Worker exists. `wrangler vectorize get-vectors` takes ids and no namespace; if it does not return a namespaced id, tell mcp-planner and read vectors with queryVectors.
- A single indexed select per /mcp request is the cost of the waitUntil start when no job is due. Add a cheaper trigger only if that cost matters.
- Sprint 01 tests this task changes: none. The catalog and tools/list assertions moved to the TOOL records. This task's write boundary gains any Sprint 01 test it must change when Sprint 01 has landed and the task file is refreshed.
- The RED and GREEN logs under .tmp/EMB-002/** are not in write_allowed; they are flagged for the orchestrator.
- Exclusive resource: `port:archive-dev` because EMB-002-SAVE-REACHES-COMPLETE boots startDoor on the fixed dev.port from wrangler.jsonc; TOOL-001 to TOOL-006 claim the same token, so they never run at once.

## Amendments

### Machine-readable guardrails (owner-authorized, ask-amend-EMB-002)

**Authorization:** the owner's in-session answer "Fix both, keep task IDs (Recommended)", saved at `.kb-run-sprint/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door/owner-answers/toolu_01N2R398CMPbuEm2oXuWx8y7-q2.json` (sha256 `3aa0d879f6f3124fff063b9949dcb40e82a3d439fc4af620843a433dc2a42e1d`), item 1.

**Change:** the REQUIREMENT-CONTRACT block gains the `guardrails` key (`write_allowed` and `write_prohibited`), copied exactly from this task's planner JSON and the GUARDRAILS section above. `sprint_graph.py check` had reported `write_paths_missing` for EMB-002 because the block omitted it. The task id, objective, acceptance criteria, test criteria, scenarios, verify commands, points, Depends on and owned flows are unchanged.

### AC-4 names a world the account can produce (ask-amend-EMB-002-ac4)

**Authorization:** the orchestrator's ask `ask-amend-EMB-002-ac4`, raised after reviewer finding `F-EMB-002-1` (cycle 1, `NEEDS_FIXES`, `blocks_approval: true`) and the implementer's cycle-2 blocked report, both saved under `.kb-run-sprint/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door/EMB-002/`.

**Evidence:** the reviewer found that AC-4's THEN requires `last_error` to contain `holocron-archive-passages-missing`, and that no real Vectorize call produces that string. The implementer proved it: a deleted index answers `VECTOR_UPSERT_ERROR (code = 40027): index deleted` and `describe()` answers `INDEX_GET_ERROR (code = 40027): index deleted`; the only error that names the index is the account's `10159 Vectorize binding 'VECTORIZE' references index 'holocron-archive-passages-missing' which was not found`, raised at remote-session creation, which never reaches the worker. The fixture's config also could not drive the worker: its `env.preview.name` was `holocron-archive-vectorize-missing`, a script that is not deployed, so the preview-token exchange failed before the index was ever validated.

**Change:** AC-4 and the `pending_job_vectorize_missing` fixture now name the overlong-namespace world, which the account produces and which the implementer already proved passing: a seeded 100-byte `embedding_state.vector_namespace` makes the real upsert answer `VECTOR_UPSERT_ERROR (code = 40013): namespace too long ... max is 64 bytes, got 100 bytes`. The behavioural THEN is unchanged — `pending`, attempts 1, `next_attempt_at` 10 to 120 seconds after the first run, and a second immediate run leaving attempts at 1 — and only the unobservable `last_error` substring changed, to Vectorize's own code and cause. The deleted-index lane was rejected: it mutates the account on every run and needs about 10 to 15 seconds to propagate after the delete. The fixture id is kept so TC-4 and the contract's fixture key stay untouched. The test-only config `tests/sprint-02/fixtures/wrangler.vectorize-missing.jsonc` is now unused and is deleted; its write path stays allowed so the deletion is inside the boundary. No other AC, TC, fixture, dependency, verify command, points value or `Depends on:` line changed.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"EMB-002","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"unembedded_cape_sorrel_document":{"description":"A local D1 (temp --persist-to, migrations 0001-0003 applied) holding the rows store_document writes in one batch: one document at revision 1 titled `Cape Sorrel signal station` with 3 passages (the first reads `The heliograph relay at Cape Sorrel flashed its last message in 1911.`), their FTS rows and one `embedding_jobs` row with status `pending` for revision 1 of embedding space `cf-bge-large-en-v1.5` revision 1. Vectorize index `holocron-archive-passages-preview` holds no vector for those 3 passage ids.","seed_method":"cli","records":["documents: 1 row, revision 1","passages: 3 rows","embedding_jobs: 1 row, status pending, document_revision 1","Vectorize getByIds on the 3 passage ids: 0 vectors"]},"stale_revision_world":{"description":"Local D1 with one document at revision 2 whose single passage reads `Glacier meltwater feeds the Kangerlussuaq fjord every July.` and two pending `embedding_jobs` rows: revision 2 created first, revision 1 created second, so a worker that ignores revisions processes revision 1 last and overwrites revision 2. Vectorize holds no vector for the passage id.","seed_method":"cli","records":["documents: 1 row, revision 2","embedding_jobs: 2 rows, both pending, document_revision 2 and 1","Vectorize getByIds on the passage id: 0 vectors"]},"pending_job_vectorize_missing":{"description":"The same shape as unembedded_cape_sorrel_document, plus one `embedding_state` row whose key is `vector_namespace` and whose value is a 100-byte namespace (`ns-` followed by 97 characters), past Vectorize's 64-byte namespace cap. The worker runs with the real Workers AI and Vectorize bindings from the preview config, so the embedding provider answers and the real upsert is refused with `VECTOR_UPSERT_ERROR (code = 40013): namespace too long ... max is 64 bytes, got 100 bytes`. The id is kept from the original plan; the world it names is a namespace Vectorize refuses, not a missing index, because a Vectorize binding never names its index to the worker: the account refuses such a binding at remote-session creation with `10159 Vectorize binding 'VECTORIZE' references index 'holocron-archive-passages-missing' which was not found`, before any Worker exists, so no test-only wrangler config can put a missing index in front of the worker.","seed_method":"cli","records":["embedding_jobs: 1 row, status pending, attempts 0","embedding_state: vector_namespace = a 100-byte `ns-` value, past Vectorize's 64-byte cap","Vectorize: no vector for the 3 passage ids"]},"pending_job_unknown_model":{"description":"The same shape as unembedded_cape_sorrel_document. The worker is called with model `@cf/baai/bge-model-that-does-not-exist`, so the real Workers AI binding rejects the call.","seed_method":"cli","records":["embedding_jobs: 1 row, status pending, attempts 0"]},"backoff_attempts":{"description":"Attempt numbers 1 through 8 passed to the delay function.","seed_method":"cli","records":["attempts 1..8"]},"fresh_archive_pair":{"description":"Two fresh local D1 databases A and B (separate temp --persist-to directories, migrations 0001-0003 applied), each holding one document seeded the way store_document writes it with the text `The heliograph relay at Cape Sorrel flashed its last message in 1911.`, one pending embedding_jobs row each, and different passage ids.","seed_method":"cli","records":["A: 1 document, 1 passage, 1 pending job","B: 1 document, 1 passage, 1 pending job","embedding_state: no vector_namespace row in either"]},"embedded_three_passage_document":{"description":"The unembedded_cape_sorrel_document world after runEmbeddingJobs has completed its job: 3 passages with vectors in the archive's namespace, job complete.","seed_method":"cli","records":["passages: 3 rows","embedding_jobs: 1 row, complete","vector_tombstones: 0 rows"]},"door_preview_env_clean":{"description":"A fresh local archive from startDoor() with CLOUDFLARE_ENV=preview, and one client `emb-agent` issued by the real holo CLI with scopes archive:read,archive:write. No call to runEmbeddingJobs is made by the test.","seed_method":"cli","records":["client_keys: 1 row, emb-agent","embedding_jobs: 0 rows"]}},"exclusive_resources":["port:archive-dev"],"verification_gates":[{"gate":"AC-1","phase":"task","owner_task_id":"EMB-002","command":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-TO-FINDABLE","expected":"exit 0 and 1 passed; the THEN of AC-1 holds","positive_example":"a pending job leaves `complete` with 3 vectors of length 1024 that their own sentence finds"},{"gate":"AC-2","phase":"task","owner_task_id":"EMB-002","command":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-REACHES-COMPLETE","expected":"exit 0 and 1 passed; the THEN of AC-2 holds","positive_example":"a local-door save ends `complete` within 300 seconds with no test-side run"},{"gate":"AC-3","phase":"task","owner_task_id":"EMB-002","command":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-STALE-REVISION","expected":"exit 0 and 1 passed; the THEN of AC-3 holds","positive_example":"the revision-1 job closes complete with SUPERSEDED and the vector reads revision 2"},{"gate":"AC-4","phase":"task","owner_task_id":"EMB-002","command":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-RETRY-PENDING","expected":"exit 0 and 1 passed; the THEN of AC-4 holds","positive_example":"the job stays pending, attempts 1, next attempt 10 to 120 seconds on, last_error carrying 40013"},{"gate":"AC-5","phase":"task","owner_task_id":"EMB-002","command":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-PERMANENT-FAILED","expected":"exit 0 and 1 passed; the THEN of AC-5 holds","positive_example":"the job ends failed naming the model and attempts does not change on the second run"},{"gate":"AC-6","phase":"task","owner_task_id":"EMB-002","command":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-BACKOFF","expected":"exit 0 and 1 passed; the THEN of AC-6 holds","positive_example":"10, 20, 40, 80, 120 and 120 for attempt 8"},{"gate":"AC-7","phase":"task","owner_task_id":"EMB-002","command":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-NAMESPACE-ISOLATED","expected":"exit 0 and 1 passed; the THEN of AC-7 holds","positive_example":"archive A's query returns A's passage id and never B's"},{"gate":"AC-8","phase":"task","owner_task_id":"EMB-002","command":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-TOMBSTONE","expected":"exit 0 and 1 passed; the THEN of AC-8 holds","positive_example":"the tombstone row is cleared and the deleted passage's id is no longer returned"},{"gate":"lint (root)","phase":"task","owner_task_id":"EMB-002","command":"pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/embedding/space.ts packages/archive/src/embedding/query.ts packages/archive/src/embedding/worker.ts packages/archive/src/index.ts packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts","expected":"exit 0","positive_example":"a clean run on the files this task wrote exits 0"},{"gate":"typecheck (root)","phase":"task","owner_task_id":"EMB-002","command":"pnpm typecheck","expected":"exit 0","positive_example":"a clean run on the files this task wrote exits 0"},{"gate":"boundaries (root)","phase":"task","owner_task_id":"EMB-002","command":"pnpm fallow:boundaries","expected":"exit 0","positive_example":"a clean run on the files this task wrote exits 0"}],"integration_obligations":[],"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":true,"description":"GIVEN unembedded_cape_sorrel_document WHEN runEmbeddingJobs(env) runs with the real Workers AI and Vectorize bindings until the job is no longer pending, for at most 300 seconds THEN the job row is `complete` with attempts at least 1, Vectorize returns 3 vectors of length 1024 whose metadata holds documentId, revision 1 and embeddingSpaceId `cf-bge-large-en-v1.5`, and a query for the heliograph sentence returns its passage id first with a score above 0.7","flow_ref":null,"test_file":"packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts","test_function":"EMB-002-SAVE-TO-FINDABLE","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-TO-FINDABLE","positive_example":"With the worker implemented, running it once on unembedded_cape_sorrel_document leaves the job `complete`, 3 vectors of length 1024 in Vectorize, and a Vectorize query for the embedded sentence returns the first passage id.","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","surface_policy":null,"scenario":{"primary":true,"tier":"visible","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","topology":"single-node","negative_control":{"would_fail_if":["no worker exists, so the job stays `pending` and Vectorize holds 0 vectors (RED input: unembedded_cape_sorrel_document, nothing ran)","the worker marks the job complete without upserting vectors","the worker stores vectors without the document id, revision and space id in metadata","vectors are not 1024 long","the implementation is a stub or mock that returns a static success with an empty result and never calls the real service"]},"evidence":{"forms":["db_query","api_response","stdout"],"examples":["captured command output","D1 and Vectorize read-back"],"required_capture":true},"build_proof":{"range":"anything that proves the worker reads the pending job and its passages from D1, embeds them with the pinned model, upserts them with provenance metadata and closes the job","examples":["a function that claims pending jobs oldest first","an AI.run call with the pinned model name","an upsert call carrying the metadata","a status update after the upsert"]},"cases":[{"start_ref":"unembedded_cape_sorrel_document","action":{"actor":"cli_user","steps":["call runEmbeddingJobs(env) with the real bindings until the job is no longer pending, for at most 300 seconds (the readiness bound)","read embedding_jobs for the document with wrangler d1 execute","call VECTORIZE.getByIds with the 3 passage ids, and VECTORIZE.query with the real embedding of `The heliograph relay at Cape Sorrel flashed its last message`"]},"end_state":{"must_observe":["embedding_jobs row status `complete` with attempts at least 1","getByIds returns 3 vectors, each of length 1024","each vector's metadata holds documentId, revision 1 and embeddingSpaceId `cf-bge-large-en-v1.5`","the query's first match is the passage id whose text is the heliograph sentence, with score above 0.7"],"must_not_observe":["status `pending` after the run","fewer than 3 vectors","a vector of length other than 1024","an empty result (0 rows, 0 vectors)"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":false,"description":"GIVEN door_preview_env_clean WHEN store_document is called through the MCP client on a door started with CLOUDFLARE_ENV=preview and D1 is polled every 5 seconds for at most 300 seconds THEN the save answers embeddingStatus `pending`, the job row reaches `complete` within 300 seconds without the test calling runEmbeddingJobs, and queryVectors for the saved sentence returns the passage id read from D1 with a score above 0.7","flow_ref":null,"test_file":"packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts","test_function":"EMB-002-SAVE-REACHES-COMPLETE","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-REACHES-COMPLETE","positive_example":"With the save-time acceleration in index.ts, a store_document through a local door with CLOUDFLARE_ENV=preview ends with its embedding_jobs row `complete` within 300 seconds and the test never calls runEmbeddingJobs.","test_tier":"integration","verification_service":"a real wrangler dev archive Worker (CLOUDFLARE_ENV=preview) on a fresh local D1 with remote Workers AI and Vectorize, called by the official MCP SDK client over Streamable HTTP","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"a real wrangler dev archive Worker (CLOUDFLARE_ENV=preview) on a fresh local D1 with remote Workers AI and Vectorize, called by the official MCP SDK client over Streamable HTTP","topology":"single-node","negative_control":{"would_fail_if":["nothing starts the worker on a local door, so the job stays `pending` for the full 300 seconds (RED input: a save through startDoor with the Sprint 01 code)","the worker runs only from the cron, which never fires under wrangler dev","the test itself calls runEmbeddingJobs, which hides the missing wiring","the implementation is a stub or mock that returns a static success with an empty result and never calls the real service"]},"evidence":{"forms":["db_query","api_response"],"examples":["captured command output","D1 and Vectorize read-back"],"required_capture":true},"build_proof":{"range":"anything that proves a request to the Worker starts the embedding run in the background so the job completes without a cron or a test-side call","examples":["a ctx.waitUntil around runEmbeddingJobs in the fetch handler of src/index.ts","a due-job select that returns at once when nothing is pending"]},"cases":[{"start_ref":"door_preview_env_clean","action":{"actor":"agent_client","steps":["call store_document with title `Gate-embed-lamp` and content `The heliograph relay at Cape Sorrel flashed its last message in 1911.`","poll embedding_jobs through wrangler d1 execute every 5 seconds for at most 300 seconds","call queryVectors(env, await embedQuery(env, 'The heliograph relay at Cape Sorrel')) with the proxy env"]},"end_state":{"must_observe":["the save answers embeddingStatus `pending`","the job row reaches status `complete` within 300 seconds","queryVectors' first id equals the passage id read from D1, with score above 0.7"],"must_not_observe":["status `pending` at 300 seconds","status `failed`","an empty result (0 rows, 0 vectors)"]}}]},"maps_to_ac":null},{"id":"AC-3","type":"acceptance_criterion","primary":false,"description":"GIVEN stale_revision_world WHEN runEmbeddingJobs(env) runs until neither job is pending, for at most 300 seconds THEN the revision-2 job is `complete`, the revision-1 job is `complete` with last_error starting `SUPERSEDED`, the passage's vector metadata holds revision 2, and a query for the revision-2 text returns that passage id with a score above 0.7","flow_ref":null,"test_file":"packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts","test_function":"EMB-002-STALE-REVISION","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-STALE-REVISION","positive_example":"With the revision guard, running the worker on stale_revision_world leaves the revision-1 job `complete` with last_error naming SUPERSEDED, and the passage's vector metadata reads revision 2.","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","topology":"single-node","negative_control":{"would_fail_if":["the worker ignores document_revision and processes the revision-1 job last, so the vector metadata reads revision 1 (RED input: stale_revision_world)","the worker deletes or skips the revision-2 job","the stale job is reported `failed`","the implementation is a stub or mock that returns a static success with an empty result and never calls the real service"]},"evidence":{"forms":["db_query","api_response"],"examples":["captured command output","D1 and Vectorize read-back"],"required_capture":true},"build_proof":{"range":"anything that proves a job whose document_revision differs from the document's current revision writes no vector and is closed as superseded","examples":["a revision comparison before the provider call","a closing update that records SUPERSEDED"]},"cases":[{"start_ref":"stale_revision_world","action":{"actor":"cli_user","steps":["call runEmbeddingJobs(env) until neither job is pending, for at most 300 seconds","read both embedding_jobs rows","call VECTORIZE.getByIds with the passage id","call VECTORIZE.query with the real embedding of `Glacier meltwater feeds the Kangerlussuaq fjord every July.`"]},"end_state":{"must_observe":["the revision-2 job is `complete`","the revision-1 job is `complete` and its last_error starts with `SUPERSEDED`","the passage's vector metadata holds revision 2","the query's first match has the passage id read in step 3 and a score above 0.7"],"must_not_observe":["metadata revision 1","a `failed` job","two upserts for the passage id","an empty result (0 rows, 0 vectors)"]}}]},"maps_to_ac":null},{"id":"AC-4","type":"acceptance_criterion","primary":false,"description":"GIVEN pending_job_vectorize_missing WHEN runEmbeddingJobs(env) runs once with the real Workers AI and Vectorize bindings against a database whose embedding_state vector_namespace is 100 bytes, then runs again at once THEN the job is `pending` with attempts 1, next_attempt_at 10 to 120 seconds after the first run and a last_error containing `VECTOR_UPSERT_ERROR`, `40013` and `namespace too long`, and the second run leaves attempts at 1","flow_ref":null,"test_file":"packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts","test_function":"EMB-002-RETRY-PENDING","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-RETRY-PENDING","positive_example":"With retry handling, one run on pending_job_vectorize_missing leaves the job `pending`, attempts 1, next_attempt_at between 10 and 120 seconds after the run, and a last_error carrying Vectorize's own `VECTOR_UPSERT_ERROR` code 40013 and the too-long namespace; the same run on unembedded_cape_sorrel_document with the real index ends `complete`.","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","topology":"single-node","negative_control":{"would_fail_if":["the worker marks the job `failed` on the first Vectorize refusal (RED input: pending_job_vectorize_missing)","the worker leaves attempts at 0 and next_attempt_at empty","the worker retries in the same run in a tight loop","the worker marks the job `complete` although nothing was stored","the implementation is a stub or mock that returns a static success with an empty result and never calls the real service"]},"evidence":{"forms":["db_query","stdout"],"examples":["captured command output","D1 and Vectorize read-back"],"required_capture":true},"build_proof":{"range":"anything that proves a retryable store failure leaves the job pending with a counted attempt and a bounded next attempt time, and that a job not yet due is skipped","examples":["an attempts counter","a next_attempt_at column compared with now in the claim query"]},"cases":[{"start_ref":"pending_job_vectorize_missing","action":{"actor":"cli_user","steps":["call runEmbeddingJobs(env) once with the real bindings against the seeded 100-byte namespace","read the embedding_jobs row","call runEmbeddingJobs(env) again immediately"]},"end_state":{"must_observe":["status `pending`","attempts 1","next_attempt_at is between 10 and 120 seconds after the first run","last_error contains `VECTOR_UPSERT_ERROR`, `40013` and `namespace too long`","the second immediate run leaves attempts at 1 (the job is not due)"],"must_not_observe":["status `failed`","status `complete`","attempts 0","an empty result (0 rows, 0 vectors)"]}}]},"maps_to_ac":null},{"id":"AC-5","type":"acceptance_criterion","primary":false,"description":"GIVEN pending_job_unknown_model WHEN runEmbeddingJobs(env, { model: '@cf/baai/bge-model-that-does-not-exist' }) runs twice THEN the job is `failed` with a last_error containing `bge-model-that-does-not-exist`, and attempts reads 1 after the first run and still 1 after the second","flow_ref":null,"test_file":"packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts","test_function":"EMB-002-PERMANENT-FAILED","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-PERMANENT-FAILED","positive_example":"Running the worker with the unknown model name on pending_job_unknown_model leaves the job `failed` with last_error naming the model, and a second run does not change attempts.","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","topology":"single-node","negative_control":{"would_fail_if":["the job stays `pending` and is retried forever after the provider rejects the model (RED input: pending_job_unknown_model)","the failure is swallowed and the job is marked `complete`","last_error is empty","the implementation is a stub or mock that returns a static success with an empty result and never calls the real service"]},"evidence":{"forms":["db_query","stdout"],"examples":["captured command output","D1 and Vectorize read-back"],"required_capture":true},"build_proof":{"range":"anything that proves a provider rejection that retrying cannot fix closes the job as visibly failed and is not retried","examples":["a classifier of provider errors into retryable and permanent","a failed status carrying last_error"]},"cases":[{"start_ref":"pending_job_unknown_model","action":{"actor":"cli_user","steps":["call runEmbeddingJobs(env, { model: '@cf/baai/bge-model-that-does-not-exist' }) once","read the embedding_jobs row","call it a second time and read the row again"]},"end_state":{"must_observe":["status `failed`","last_error contains the literal text `bge-model-that-does-not-exist`","attempts reads 1 after the first run and still 1 after the second"],"must_not_observe":["status `pending`","status `complete`","an empty result (0 rows, 0 vectors)"]}}]},"maps_to_ac":null},{"id":"AC-6","type":"acceptance_criterion","primary":false,"description":"GIVEN backoff_attempts WHEN nextAttemptDelaySeconds is called for attempts 1 through 8 THEN attempt 1 gives 10, attempt 4 gives 80, attempt 5 gives 120 and attempt 8 gives 120, and no value exceeds 120","flow_ref":null,"test_file":"packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts","test_function":"EMB-002-BACKOFF","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-BACKOFF","positive_example":"nextAttemptDelaySeconds(1) is 10, (2) 20, (3) 40, (4) 80, (5) 120, and (8) 120.","test_tier":"unit","verification_service":"the pure function nextAttemptDelaySeconds","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"unit","verification_service":"the pure function nextAttemptDelaySeconds","topology":"single-node","negative_control":{"would_fail_if":["the delay grows without a cap (RED input: attempts 8 gives 1280)","the delay is constant 10","the implementation is a stub or mock that returns a static success with an empty result and never calls the real service"]},"evidence":{"forms":["stdout"],"examples":["captured command output"],"required_capture":true},"build_proof":{"range":"anything that proves the delay doubles from 10 seconds and never exceeds 120","examples":["a min(120, 10 * 2^(n-1)) expression"]},"cases":[{"start_ref":"backoff_attempts","action":{"actor":"cli_user","steps":["call nextAttemptDelaySeconds for attempts 1 through 8"]},"end_state":{"must_observe":["attempt 1 gives 10","attempt 4 gives 80","attempt 5 gives 120","attempt 8 gives 120"],"must_not_observe":["any value above 120","attempt 1 giving the same value as attempt 4","an empty result (0 rows, 0 vectors)"]}}],"unit_test_justified":"This proof involves pure arithmetic with zero I/O: a delay function of the attempt number. A unit test is justified because the cap of 120 seconds is a number the PRD pins and no service is needed to compute it."},"maps_to_ac":null},{"id":"AC-7","type":"acceptance_criterion","primary":false,"description":"GIVEN fresh_archive_pair WHEN runEmbeddingJobs runs for archive A and for archive B, then queryVectors is called for each with the embedding of the shared sentence THEN the two embedding_state vector_namespace values differ and both start with `ns-`, A's query contains A's passage id and not B's, B's contains B's and not A's, and getVectorNamespace called 2 times on A returns the identical string","flow_ref":null,"test_file":"packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts","test_function":"EMB-002-NAMESPACE-ISOLATED","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-NAMESPACE-ISOLATED","positive_example":"Two fresh archives embed the same sentence; queryVectors on archive A returns A's passage id and never B's, and the two embedding_state vector_namespace values differ.","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","topology":"single-node","negative_control":{"would_fail_if":["both archives write into one shared namespace, so archive A's query returns archive B's passage id (RED input: fresh_archive_pair, same text, shared namespace)","the namespace is a constant string in code","getVectorNamespace changes between two calls on one archive","the implementation is a stub or mock that returns a static success with an empty result and never calls the real service"]},"evidence":{"forms":["db_query","api_response"],"examples":["captured command output","D1 and Vectorize read-back"],"required_capture":true},"build_proof":{"range":"anything that proves each archive database owns a generated Vectorize namespace so test runs cannot crowd the live index","examples":["an INSERT OR IGNORE of a generated namespace into embedding_state","a namespace argument on upsert and query"]},"cases":[{"start_ref":"fresh_archive_pair","action":{"actor":"cli_user","steps":["run runEmbeddingJobs for archive A, then for archive B","read embedding_state.vector_namespace from each D1","call queryVectors for A with the embedding of the sentence, then for B"]},"end_state":{"must_observe":["the two vector_namespace values differ and both start with `ns-`","queryVectors for A contains A's passage id and not B's","queryVectors for B contains B's passage id and not A's","getVectorNamespace called 2 times on A returns the identical string both times"],"must_not_observe":["B's passage id in A's results","A's passage id in B's results","an empty result (0 rows, 0 vectors)"]}}]},"maps_to_ac":null},{"id":"AC-8","type":"acceptance_criterion","primary":false,"description":"GIVEN embedded_three_passage_document WHEN one passage row is deleted with SQL, vector_tombstones is read, runEmbeddingJobs runs, and queryVectors is polled for at most 300 seconds THEN vector_tombstones holds 1 row naming the deleted id before the run and 0 rows after it, queryVectors for the deleted text returns 0 hits whose id equals the deleted id, and the other 2 passages are each returned at rank 1 by their own text","flow_ref":null,"test_file":"packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts","test_function":"EMB-002-TOMBSTONE","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-TOMBSTONE","positive_example":"Deleting one passage row of an embedded document leaves one vector_tombstones row; after the next run that row is gone and queryVectors for that passage's text no longer returns its id while the other two ids remain.","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"the real Cloudflare account: Workers AI bge-large-en-v1.5 and Vectorize index holocron-archive-passages-preview through remote bindings, with a local D1 (wrangler getPlatformProxy)","topology":"single-node","negative_control":{"would_fail_if":["deleted passages keep matching in Vectorize because nothing removes their vectors (RED input: DELETE FROM passages for one id, then run)","the trigger on passages is missing so no tombstone is written","the worker deletes the tombstone row without deleting the vector","the implementation is a stub or mock that returns a static success with an empty result and never calls the real service"]},"evidence":{"forms":["db_query","api_response"],"examples":["captured command output","D1 and Vectorize read-back"],"required_capture":true},"build_proof":{"range":"anything that proves a passage deleted from D1 has its vector deleted by the D1-owned worker with the tombstone retained until deletion succeeds","examples":["an AFTER DELETE trigger on passages inserting a tombstone","a deleteByIds call followed by removal of the tombstone rows"]},"cases":[{"start_ref":"embedded_three_passage_document","action":{"actor":"cli_user","steps":["read the 3 passage ids; DELETE FROM passages WHERE id = <second id> with wrangler d1 execute","read vector_tombstones","run runEmbeddingJobs","poll queryVectors for the deleted passage's own text for at most 300 seconds until its id is absent","read vector_tombstones again"]},"end_state":{"must_observe":["vector_tombstones holds 1 row naming the second id before the run","after the run vector_tombstones holds 0 rows","queryVectors for the deleted text returns 0 hits whose id equals the deleted id","queryVectors for the first and third passages' own text each returns that passage id at rank 1 (2 of 2)"],"must_not_observe":["the deleted id still returned at 300 seconds","vector_tombstones holding 1 row after the run","an empty result (0 rows, 0 vectors)"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","description":"A pending job completes with 3 provenance-tagged 1024-number vectors that their own text finds.","maps_to_ac":"AC-1","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-TO-FINDABLE","positive_example":"With the worker implemented, running it once on unembedded_cape_sorrel_document leaves the job `complete`, 3 vectors of length 1024 in Vectorize, and a Vectorize query for the embedded sentence returns the first passage id."},{"id":"TC-2","type":"test_criterion","description":"A store_document on a local door ends with its job complete, started by the request and not by the test.","maps_to_ac":"AC-2","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-SAVE-REACHES-COMPLETE","positive_example":"With the save-time acceleration in index.ts, a store_document through a local door with CLOUDFLARE_ENV=preview ends with its embedding_jobs row `complete` within 300 seconds and the test never calls runEmbeddingJobs."},{"id":"TC-3","type":"test_criterion","description":"A stale-revision job is closed superseded and cannot replace the current vector.","maps_to_ac":"AC-3","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-STALE-REVISION","positive_example":"With the revision guard, running the worker on stale_revision_world leaves the revision-1 job `complete` with last_error naming SUPERSEDED, and the passage's vector metadata reads revision 2."},{"id":"TC-4","type":"test_criterion","description":"A Vectorize refusal leaves the job pending with attempts 1 and a bounded next attempt.","maps_to_ac":"AC-4","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-RETRY-PENDING","positive_example":"With retry handling, one run on pending_job_vectorize_missing leaves the job `pending`, attempts 1, next_attempt_at between 10 and 120 seconds after the run, and a last_error naming the Vectorize refusal; the same run on unembedded_cape_sorrel_document with the real index ends `complete`."},{"id":"TC-5","type":"test_criterion","description":"A permanent provider rejection ends failed with its reason and is not retried.","maps_to_ac":"AC-5","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-PERMANENT-FAILED","positive_example":"Running the worker with the unknown model name on pending_job_unknown_model leaves the job `failed` with last_error naming the model, and a second run does not change attempts."},{"id":"TC-6","type":"test_criterion","description":"nextAttemptDelaySeconds is capped at 120 seconds.","maps_to_ac":"AC-6","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-BACKOFF","positive_example":"nextAttemptDelaySeconds(1) is 10, (2) 20, (3) 40, (4) 80, (5) 120, and (8) 120."},{"id":"TC-7","type":"test_criterion","description":"Two archives never see each other's vectors.","maps_to_ac":"AC-7","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-NAMESPACE-ISOLATED","positive_example":"Two fresh archives embed the same sentence; queryVectors on archive A returns A's passage id and never B's, and the two embedding_state vector_namespace values differ."},{"id":"TC-8","type":"test_criterion","description":"A deleted passage's vector is removed and its tombstone cleared.","maps_to_ac":"AC-8","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb002-embedding-worker.test.ts -t EMB-002-TOMBSTONE","positive_example":"Deleting one passage row of an embedded document leaves one vector_tombstones row; after the next run that row is gone and queryVectors for that passage's text no longer returns its id while the other two ids remain."}],"guardrails":{"write_allowed":["packages/archive/src/embedding/space.ts (NEW)","packages/archive/src/embedding/query.ts (NEW)","packages/archive/src/embedding/worker.ts (NEW)","packages/archive/src/index.ts (MODIFY)","packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts (NEW)","packages/archive/tests/sprint-02/fixtures/wrangler.vectorize-missing.jsonc (DELETE: no test-only config can put a missing index in front of the worker, so AC-4 no longer uses it)"],"write_prohibited":["packages/web/**","packages/platform/**","packages/archive/wrangler.jsonc","packages/archive/migrations/**","packages/archive/src/door/**"]}}
-->

## Handoff

```json
{
  "task": "EMB-002",
  "commit_sha": "50a5e396af076210a9844eee27c827d640767a69",
  "done": "Applied the planner's AC-4 amendment. Deleted `packages/archive/tests/sprint-02/fixtures/wrangler.vectorize-missing.jsonc` and removed every reference to it from the test file: the `MISSING_INDEX_CONFIG` and `MISSING_INDEX` constants, the `openPlatform(..., MISSING_INDEX_CONFIG)` probe, the `preview token` and fixture-script assertions that only existed to record the 10159 refusal, and `openPlatform`'s now-unused `configPath` parameter. The AC-4 case no longer opens that config; it seeds the 100-byte `embedding_state.vector_namespace` and drives the real Workers AI and Vectorize bindings, so the provider answers and the real upsert is refused. Also replaced the `VECTOR_UPSERT_ERROR|namespace too long` alternation with three explicit assertions, because the amended THEN requires all three substrings and an OR would pass on either one. The behavioural THEN is otherwise untouched: status `pending`, attempts 1, `next_attempt_at` 10 to 120 seconds after the first run, and a second immediate run leaving attempts at 1. The `EMB-002-PROVIDER-UNBOUND` case from cycle 2 is retained. All eight AC verifies pass against the real account, and lint, typecheck and fallow:boundaries exit 0.",
  "deviations": [
    "Replaced AC-4's `VECTOR_UPSERT_ERROR|namespace too long` alternation with three explicit assertions, because the amended THEN requires all three substrings and an alternation would pass on either one; nothing was weakened, skipped or deleted.",
    "Dropped `openPlatform`'s `configPath` parameter, which became unused once the deleted fixture config was the only caller that passed one.",
    "Each green log runs the verbatim verify command and then the same command with `--reporter=verbose`, because vitest's default reporter hides console output in a non-TTY capture and the task's EVIDENCE GATES require the job rows and Vectorize read-backs in the log; the suite and token are identical and both runs exit 0."
  ],
  "concerns": [
    "AC-4's negative control is a request-shape refusal (a namespace over the 64-byte cap), not an index-level one, so it proves the retry classification but not that a missing or deleted index is classified the same way; the deleted-index lane I proved in cycle 2 answers `VECTOR_UPSERT_ERROR (code = 40027): index deleted` and would exercise that, if a later sprint wants it.",
    "The `got 100 bytes` assertion pins Vectorize's exact wording for the byte count, so a service-side rephrasing would fail the case for a reason unrelated to the worker."
  ],
  "findings": [
    "The mutation RED for AC-4 is at implementer-cycle-3/red/AC-emb002-RETRY-PENDING-mutation.log: with `recordFailure` writing a generic reason instead of the provider's own words the case fails on `expected 'EMBEDDING_FAILED' to contain 'VECTOR_UPSERT_ERROR'`, so the amended three-way assertion bites.",
    "`packages/archive/tests/sprint-02/fixtures/` held only the deleted config and is now gone; no other test in the package referenced it."
  ],
  "scope_impact": [],
  "feedback": [
    "The task's EVIDENCE GATES require the GREEN log to hold the job rows and read-backs, but the verbatim verify command's default reporter hides console output in a non-TTY capture; the task should say to add `--reporter=verbose` to the capture."
  ]
}
```
