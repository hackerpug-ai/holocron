# FIX-GATE-23-1 — `search_vector` reports the exact cosine of each row's own stored vector, so gate step 23 reads above 0.99

> Sprint: [`sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`](./SPRINT.md) · Sequence: 2 · Wave: D (remediation)
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FIX · PRIORITY: P0
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** `search_vector` reports Vectorize's compressed query score as each row's `score`, so the passage whose own stored vector was sent scores about `0.805` instead of the `1.0` its own contract and the sprint's locked gate step 23 both require.

Gate step 23 (`SPRINT.md`, step 23; `TASK-TOOL-004.md` AC-1) reads a passage's stored vector with `wrangler vectorize get-vectors holocron-archive-passages-preview --ids $PASSAGE`, sends it to `search_vector`, and requires the first row to be that passage with `score` above `0.99`. Measured today at the live preview door, twice and identically (`0.80537343`; gate run `.gate-judge/20261108T010829Z`, step `S23`, pane `step-S23-2.pane.txt`). The right row comes first; only the number is wrong.

**Why it matters.** This is not a new requirement: at task time TOOL-004's own case printed `"score":0.99999917` for the same check (`.kb-run-sprint/sprint-02-.../TOOL-004/evidence/implementer-cycle-1/green/AC-1.log`). Today's number is a regression against the contract this sprint already accepted, and it blocks the sprint's gate on a zero-cost, deterministic failure — so the sprint cannot close until a row's score is the similarity the tool says it is.

**Current.** `packages/archive/src/door/tools/vector.ts:289` calls `queryVectors(embeddingEnvOf(ctx), embedding, { topK: limit })`, and `:320` writes `score: hit.score`; `packages/archive/src/embedding/query.ts:130-135` passes `match.score` straight through. Vectorize's cheaper query path does not answer the cosine of the vector it holds for that id.

Measured directly against the live index (`holocron-archive-passages-preview`, 1024 / cosine, this database's namespace):

| Pair | Vectorize's reported score | Exact cosine of the stored vector | Ratio |
|---|---|---|---|
| the gate's passage (S23) | 0.80537343 | 1.0 | 0.8054 |
| sibling passage | 0.80615 | 1.0 | 0.8062 |
| sibling passage | 0.80697 | 1.0 | 0.8070 |
| sibling passage | 0.80889 | 1.0 | 0.8089 |
| near pair | 0.796974 | 0.984283 | 0.8097 |
| near pair | 0.79495 | 0.981728 | 0.8097 |

The stored vector `getByIds` returns is unit-norm (`|v| = 0.999861`, `v·v = 0.999723`), so the cosine of that vector with itself is exactly `1.0`. Querying the index with **`returnValues: true`** returns the same match with **`score 1.000000`** and the stored values in each match: exact at `topK` 3, 20 and 50, and **HTTP 400 at `topK` 51 and above**.

**Desired.** Every row's `score` is the cosine between the caller's embedding and the stored vector this archive's index holds for that row's passage, computed by this package; rows are ordered by that number, descending; `limit` still defaults to 20 and still caps at 100 and can still fill a page bigger than 50 rows; every other `queryVectors` caller is unaffected; the refusals TOOL-004 accepted answer unchanged; and the preview door serves the fix live.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: the reported `score` for a row is the cosine between the caller's `embedding` and the stored vector the index holds for that row's passage id, computed in this package as `dot/(‖a‖·‖b‖)` over the stored values. No other quantity reaches `score`.
- MUST: rows are ordered by that reported score, descending, ties keeping Vectorize's returned order so two identical calls never answer differently. A caller reading the answer top-down therefore reads a non-increasing sequence.
- MUST: keep the candidate SET as Vectorize's page. `search_vector` has never been a corpus scan — completing the corpus is `hybrid_search`'s job (`tools/hybrid.ts`, `readMeaningCandidates`) — so this fix changes the number and the order *within* the page, never which ids are candidates.
- MUST: `limit` keeps TOOL-004's contract — default 20, cap 100, one row per passage, `_id` / `title` / `content` built exactly as they are now — and a `limit` of 100 must still be able to answer more than 50 rows.
- MUST: the `returnValues` page ceiling never leaks out. A call that asks Vectorize to return stored values stays at `topK` 50 or below; ids past that limit are scored from a read-by-id (`getStoredVectors`, 20 ids per call, its existing one-retry bound) or by another path that also returns them. No `HTTP 400` may appear, and the answer may never be silently clamped to 50 rows.
- MUST: every other `queryVectors` caller keeps working at `topK` up to 100. `hybrid_search`'s vector leg asks for up to `MAX_VECTOR_CANDIDATES` (100) on every search, so a fix that puts `returnValues` inside `queryVectors` must keep that request at 50 or below and still answer 100 ids.
- MUST: a hit whose stored vector the index does not return — a short read after `getStoredVectors`' one retry — keeps Vectorize's own number and STAYS in the answer, exactly as `tools/hybrid.ts` decides it. Dropping a live passage is a recall loss and inventing a number is worse; the kept number understates. This is why the contract reads "exact cosine, except a row whose vector could not be read".
- MUST: keep the check order — validate, space, dimension, then the provider — so a refused call still touches nothing. `EMBEDDING_SPACE_MISMATCH`, `EMBEDDING_DIMENSION_MISMATCH` and `ROLE_UNAVAILABLE` answer byte-identically to TOOL-004's accepted text, including the bare door's `search_vector could not reach its provider: ROLE_UNAVAILABLE the Vectorize binding is absent` and its `action`.
- MUST: `search_vector`'s listed `inputSchema`, `outputSchema`, `description`, `scope` and annotations do not change, so `tools/list` stays byte-identical.
- MUST: stay inside a Worker request budget: at most 1 query call plus `⌈limit/20⌉` read-by-id calls (≤ 6 at `limit` 100), plus the read's own single retry pass. No unbounded loop, no per-row call.
- NEVER: divide Vectorize's number by a fitted constant. The measured ratios span `0.8054`–`0.8097` across the six pairs above: a lookalike, not the metric, and AC-2's `1e-3` tolerance is narrower than that spread.
- NEVER: clamp or round a score to `1.0`, substitute `1` when the ids match, or otherwise special-case the top row.
- NEVER: stub, mock, record or synthesise a vector, and never stand a recorded value in for the live read. The proof reads the index with `wrangler vectorize get-vectors` and scores against the real remote index.
- NEVER: read the stored vectors of a refused call.
- NEVER: weaken `TOOL-004-SPACE`'s body (its `0.99` assertion is the contract this fix restores), `door-hybrid-search.e2e.test.ts`, or any `tests/sprint-01` file to obtain a pass.
- NEVER: touch `catalog.ts`, `endpoint.ts`, `errors.ts`, `wrangler.jsonc` or `migrations/**`.
- STRICTLY: the write-allowed paths below, and nothing else.

## SPECIFICATION

**Objective:** Serve `search_vector` rows whose `score` is the exact cosine of that row's own stored vector, at the pre-split `limit` contract, without disturbing `hybrid_search` or any refusal.

**Success state:** `TOOL-004-SPACE` passes with its body unedited (a stored vector returns its own passage first at `score` above `0.99`; today it is `0.80537343`); three distinct self pairs each read within `1e-3` of `1.0` and a mid-range cross pair reads within `1e-3` of its computed cosine; a 57-passage archive answers 20 rows by default, more than 50 at `limit` 100 and at most 100 at `limit` 1000; `TOOL-003-CORPUS-COVERAGE` still passes unedited; the four refusal envelopes are unchanged; and the preview door answers a freshly saved passage's own stored vector above `0.99`.

### Two routes, one contract

The mechanism is the implementer's. Both routes below satisfy every constraint above; say in the report which one you took. `queryVectorsExact` is shorthand, not a required name.

| | **Route A (expected): an exact path beside `queryVectors`** | **Route B (permitted): `queryVectors` itself returns the exact number** |
|---|---|---|
| Where | a new export in `embedding/query.ts` — the query at `topK` (≤ 100, no `returnValues`), then `getStoredVectors` for the returned ids, then the cosine — called only by `vector.ts` | `queryVectors` rescores every hit it returns |
| Vectorize calls at `limit` 100 | 1 query + 5 reads | 1 query with `returnValues` at `topK` 50 + 1 query at `topK` 100 + 3 reads for ids 51–100 |
| Blast radius | `queryVectors` untouched, so `hybrid_search` and its measured comments stay true | every caller's number changes; `hybrid.ts`'s comments at `:37-46`, `:604-608` and `:691-699` become stale and must be corrected |
| Extra condition | none | `hybrid.ts` enters write-allowed for comments only, and **all six** of its cases must be re-run and pass, not just AC-4's one |
| Cost at `limit` 20 | 1 query + 1 read | 1 query (exact path, no reads) |

Route B's first half cannot simply become `topK: limit`: 51 and above with `returnValues` is a measured `HTTP 400`.

**Why a fitted constant is not the fix.** Dividing the reported number by `0.807` would make self pairs read `~1.0` and pass a naive check. It is rejected three ways: it is not the metric (the ratio is not constant — `0.8054` to `0.8097` across six measured pairs); AC-2's `1e-3` tolerance on a mid-range pair is narrower than that spread, so the fitted constant dies there; and a caller asking "how similar is my vector to this passage" would still get an answer derived from a compressor rather than from the vectors.

**Semver verdict (maintenance):** **PATCH**. No tool name, input field, output field, default or scope changes — `tools/list` is byte-identical — and the only observable difference is the value of `score` and the resulting order, both of which the sprint's already-accepted contract (`TASK-TOOL-004.md` AC-1, gate step 23) required. This restores the documented behavior; it does not change it (`~/Projects/brain/docs/mcp-rules/maintenance.md` § Semver Policy).

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **vector_world** (cli): Unchanged from TOOL-004. The file sets `process.env.CLOUDFLARE_ENV = 'preview'`, then starts a fresh archive with `startDoor()`. `vec-agent` (archive:read,archive:write,share:manage,research:request) and `vec-reader` (archive:read) are issued with the real CLI. `vec-agent` saves `Vector target` with content `The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqvector.` through `store_document`, and the test waits until `hybrid_search` finds it, at most 5 minutes.
  - 2 `client_keys` rows
  - `documents`: 1 row, `Vector target`
- **vector_bare_door** (cli): Unchanged from TOOL-004. A fresh archive from `startDoor()` with no wrangler environment selected, so the Worker has no AI or Vectorize binding. `vec-bare` (archive:read) is issued with the real CLI.
  - 1 `client_keys` row: `vec-bare`
  - `documents` holds 0 rows
- **vector_exact_world** (cli): The page-ceiling world. `CLOUDFLARE_ENV = 'preview'` for the file; `createLocalArchive()`; `exact-agent` (archive:read,archive:write,share:manage,research:request) issued with the real CLI; `startDoor({ persistTo })`. 14 filler documents are saved through `store_document`, each four ~1746-character sections of tower prose, and the case asserts each answered `passageCount` 4 — so the archive holds 56 filler passages; then `Exact target` is saved (one passage). 57 live passages is more than the 50 a `returnValues` page can carry, which is what makes AC-3's ceiling real. The case waits until `search_vector` at `limit` 100 answers more than 50 rows, at most 5 minutes.
  - 1 `client_keys` row: `exact-agent`
  - `documents`: 15 rows
  - `passages`: 57 rows

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A passage's own stored vector returns that passage first above 0.99 [PRIMARY]

**GIVEN** a fresh door on the preview bindings with `Vector target` saved and findable, and a second door with no wrangler environment selected  
**WHEN** `vec-reader` sends that passage's own stored vector, read with `wrangler vectorize get-vectors`, with `embeddingSpaceId` `cf-bge-large-en-v1.5` and `limit` 3; and `vec-bare` sends its refusals and a full call  
**THEN** the first row is that passage, titled `Document: Vector target \| Passage 1/1`, containing `Cape Sorrel`, with `score` above `0.99` — today `0.80537343`, so this run is RED at the task's start state — while the bare door refuses the same way and answers `ROLE_UNAVAILABLE` for the full call

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts` |
| Test function | `TOOL-004-SPACE` (unchanged body) |
| Tier | `e2e` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with a run-scoped local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; vectors read back with the real `wrangler vectorize get-vectors`; scores against the real remote preview index `holocron-archive-passages-preview` |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| Positive example | the stored vector of a saved passage with the live `embeddingSpaceId` returns that passage first |
| RED input | at the start state the same call answers `0.80537343`, twice, identically (gate `S23`, `.gate-judge/20261108T010829Z`) |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real Worker on `wrangler dev`, real `holo clients` CLI, real `get-vectors`, real remote preview index
- **negative control** — would fail if:
  - the handler still writes Vectorize's own number as the row's `score`
  - a constant fitted to the self pairs is divided into that number instead of the cosine being computed
  - the score is clamped to `1`, so a near pair also reads `1`
  - the answer is ordered by Vectorize's page instead of by the reported score
  - the test's `0.99` assertion is edited down to fit the number
- **evidence**: api_response, stdout (capture required: True)
- **case** — start `vector_world` · actor: api_client
  - step: read the passage id with `d1Rows()`, then its stored values with `wrangler vectorize get-vectors`
  - step: `search_vector` with those values, `embeddingSpaceId` `cf-bge-large-en-v1.5`, `limit` 3
  - must_observe: the first row is that passage, `title` `Document: Vector target | Passage 1/1`, `content` holds `Cape Sorrel`, `score` above `0.99`
  - must_not_observe: a score near `0.805`, a row without a title

</details>

SCENARIO_SUMMARY: A read-only key sends a saved passage's own stored vector and reads that passage back first, at the cosine of the vector with itself.

### AC-2 — The score is the cosine, and reverting to Vectorize's number fails

**GIVEN** `vector_exact_world` with 57 embedded passages  
**WHEN** three distinct passages are each sent as their own query at `limit` 3, then one of them is sent at `limit` 100 and another passage's row is read out of that same answer  
**THEN** each of the three returns itself first with `\|1 − score\|` at most `1e-3`, and the cross row's score equals `cos(A,B)` — computed by the test from both `get-vectors` reads — within `1e-3`, with that cosine at least `0.25` so the pair is informative

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts` |
| Test function | `FIX-GATE-23-1-EXACT` (new, inside the file's existing `describe`) |
| Tier | `e2e` |
| Verification service | as AC-1 |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT` |
| Positive example | a query equal to a stored vector scores `1.0`; a query near but not equal to one scores the cosine of the two stores |
| RED input | at the start state the three self pairs read about `0.805`–`0.809` instead of `1.0` |

**What each assertion kills.** `score` kept from Vectorize → the three self pairs read `~0.805`–`0.809` and die on `1e-3`. A constant divided into it → the cross pair is off by `≈4e-3` at a `0.9`-ish cosine, because the measured ratio is not constant (`0.8054`–`0.8097`), and dies on `1e-3`. Scoring only the first row and leaving the page on the other scale → the cross row dies. A clamp-to-1 mutant is *indistinguishable* from the metric at a tolerance we can prove, so it is forbidden by CRITICAL CONSTRAINTS and caught in review, not by a case; say so rather than pretending otherwise.

### AC-3 — `limit`, the page ceiling and the row shape survive

**GIVEN** `vector_exact_world`  
**WHEN** `search_vector` is called with no `limit`, with `limit` 100 and with `limit` 1000  
**THEN** the first answers exactly 20 rows, the second more than 50 and at most 100, the third at most 100; every `totalResults` equals its row count; every `_id` is a passage id D1 holds and appears once; every title matches `Document: <title> \| Passage i/n`; and the reported scores are non-increasing and inside `-1` to `1.000001`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts` |
| Test function | `FIX-GATE-23-1-EXACT` (same case as AC-2, one boot) |
| Tier | `e2e` |
| Verification service | as AC-1 |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT` |
| Positive example | 57 live passages; `limit` 100 answers a page of more than 50 rows |
| RED input | green at the start state — this AC guards the contract against a fix that clamps the page at the 50-value ceiling |

### AC-4 — `hybrid_search` still answers at the top of its range

**GIVEN** the archive `TOOL-003-CORPUS-COVERAGE` builds, whose vector leg asks for `MAX_VECTOR_CANDIDATES` (100) ids  
**WHEN** that case runs unedited after the fix  
**THEN** it passes: the vector leg still asks for a 100-id page, no `HTTP 400` appears, and its answer is unchanged

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts` (unedited) |
| Test function | `TOOL-003-CORPUS-COVERAGE` |
| Tier | `e2e` |
| Verification service | as AC-1, over a 110-passage corpus |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-CORPUS-COVERAGE` |
| Positive example | the meaning query over the corpus still ranks the decoy below the heliograph |
| RED input | green at the start state — the standing proof that the `returnValues` ceiling did not become `hybrid_search`'s ceiling |

### AC-5 — The four refusals answer unchanged

**GIVEN** the same two doors AC-1 uses  
**WHEN** an absent space, a foreign space, a three-number vector and a full call on the bare door are sent  
**THEN** `EMBEDDING_SPACE_MISMATCH`, `EMBEDDING_DIMENSION_MISMATCH` and `ROLE_UNAVAILABLE` answer exactly as TOOL-004 accepted them, each before any provider call, with the bare door's `ROLE_UNAVAILABLE` message and action byte-identical

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts` |
| Test function | `TOOL-004-SPACE` (same command as AC-1) |
| Tier | `e2e` |
| Verification service | as AC-1 |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| Positive example | an absent `embeddingSpaceId` answers `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5` |
| RED input | green at the start state |

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The first row is the passage whose stored vector was sent, its title reads `Document: Vector target \| Passage 1/1`, its content contains `Cape Sorrel`, and its `score` is above `0.99`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| TC-2 | Three distinct passages, each sent as its own query, each return themselves first with `\|1 − score\|` at most `1e-3`. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT` |
| TC-3 | A cross pair scores within `1e-3` of the cosine the test computes from the two `get-vectors` reads, and that cosine is at least `0.25`. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT` |
| TC-4 | No `limit` answers exactly 20 rows, `limit` 100 answers more than 50 and at most 100, `limit` 1000 answers at most 100, and every `totalResults` equals its row count. | AC-3 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT` |
| TC-5 | Every row is one passage: unique `_id`, each an id D1 holds, a built title, and scores non-increasing and inside `-1` to `1.000001`. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT` |
| TC-6 | `TOOL-003-CORPUS-COVERAGE` passes unedited, so `hybrid_search`'s 100-id vector page still answers. | AC-4 | regression | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-CORPUS-COVERAGE` |
| TC-7 | `EMBEDDING_SPACE_MISMATCH`, `EMBEDDING_DIMENSION_MISMATCH` and `ROLE_UNAVAILABLE` answer unchanged on both doors, the bare door's message and action byte-identical. | AC-5 | regression | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| TC-8 | The preview door passes the gate step 23 claim live: a passage saved through the deployed door, its own stored vector read with `get-vectors`, answered first with `score` above `0.99` at the preview address. | AC-1 | live | `cd packages/archive && pnpm run check:deploy-migrations && npx wrangler deploy --env preview && pnpm run check:deploy-migrations` |

## READING LIST (canonical pattern first)

- `packages/archive/src/door/tools/hybrid.ts` :538-559, :689-744 — the package's own exact-cosine rescoring of a page, and the rule for a passage whose vector the read cannot return. This is the pattern, and the precedent for every trade below.
- `packages/archive/src/embedding/query.ts` :1-32, :109-139, :141-213 — `queryVectors` (default 20 / `MAX_TOP_K` 100 / namespace from `embedding_state`), `getStoredVectors` (20 ids per call, one 250 ms retry), `MAX_VECTOR_READ_IDS`
- `packages/archive/src/door/tools/vector.ts` :244-325 — the handler: check order, `score: hit.score` at :320, the drop-a-dead-passage rule
- `packages/archive/src/embedding/space.ts` :112-149 — `VectorizeMatch` already carries `values?` and `VectorizeQueryOptions` already carries `returnValues`; this is why an empty `space.ts` diff is expected
- `packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts` :287-305, :432-501 — `storedVectorOf()` and the `0.99` assertion this fix restores
- `packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts` :169-174, :227-245, :270-291, :1318-1440 — the tower-prose fixture that chunks into exactly four passages, and the 100-id page AC-4 relies on
- `.spec/prds/archive-fulcrum-split/tasks/sprint-02-.../SPRINT.md` :54 — locked gate step 23
- `.spec/prds/archive-fulcrum-split/tasks/sprint-02-.../TASK-TOOL-004.md` AC-1 — the accepted contract this restores
- `AGENTS.md` § Deploy Policy → Archive Worker — the deploy and live-verification bar TC-8 states
- `~/Projects/brain/docs/mcp-rules/tools.md` § 3, § 4 — `isError` for expected failures, `outputSchema` unchanged
- `~/Projects/brain/docs/mcp-rules/maintenance.md` § Semver Policy — the PATCH verdict

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/embedding/query.ts (MODIFY)
- packages/archive/src/door/tools/vector.ts (MODIFY)
- packages/archive/src/embedding/space.ts (MODIFY — types only; an empty diff is expected and is the pass condition)
- packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts (MODIFY — add `FIX-GATE-23-1-EXACT` below the existing case; `TOOL-004-SPACE`'s body does not change)
- packages/archive/src/door/tools/hybrid.ts (MODIFY — comments only, and only on route B)

**WRITE-PROHIBITED**

- packages/archive/src/door/catalog.ts - the listed schema, description and annotations must stay byte-identical
- packages/archive/src/door/endpoint.ts, packages/archive/src/door/errors.ts
- packages/archive/wrangler.jsonc, packages/archive/migrations/** - EMB-001's
- packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts - AC-4 is a proof only if it is unedited
- packages/archive/tests/harness/** - `createLocalArchive()`, `startDoor()`, `connectClient()`, `d1Rows()`, `holo()` are used as they are
- packages/archive/tests/sprint-01/** - see NOTES for the one pre-existing failure
- packages/platform/** and packages/web/** - read as the pattern, never changed
- .spec/e2e-policy/**

## CAPABILITY CHAIN

- **touches**: CAP-EMBD-01
- **prd**: UC-RETR-02, CHG-013, CAP-EMBD-01
- **provide**: a `search_vector` row whose `score` is the exact cosine of the caller's vector and that passage's stored vector, ordered by that number
- **provide**: the same exactness at every `limit` the tool accepts, with the page able to exceed 50 rows and no `HTTP 400`
- **provide**: a preview door that serves it (TC-8), so the sprint's locked step 23 reads above `0.99`
- **consume**: `queryVectors`, `getStoredVectors`, `MAX_TOP_K`, `DEFAULT_TOP_K`, `MAX_VECTOR_READ_IDS` (EMB-002)
- **consume**: the handler's check order, row shape and refusals (TOOL-004)
- **consume**: `cosineSimilarity` as `tools/hybrid.ts` already computes it — the same metric, stated once more where `search_vector` can reach it
- **boundary_contract**: the candidate set stays Vectorize's page; completing the corpus remains `hybrid_search`'s job
- **boundary_contract**: a hit whose vector the read cannot return keeps the index's number and stays in the answer
- **boundary_contract**: a refused call still touches no provider
- **boundary_contract**: `tools/list` is byte-identical, so the sprint's catalog assertions cannot move

## DESIGN / CODE PATTERN

- ORDER: RED first (the existing case at the start state, then the new case at the start state), then the scoring path, then GREEN on the four commands, then the deploy, then the gates.
- The RED capture and AC-1 share one command, so the evidence pair is the same experiment run twice.

**Pattern:**

```ts
// Route A, sketched: score first, order by the score, join afterwards.
const hits = await queryVectors(env, embedding, { topK: limit });            // Vectorize's page, unchanged
const stored = await getStoredVectors(env, hits.map((hit) => hit.id));      // 20 ids per call, one retry
const valuesById = new Map(stored.map((vector) => [vector.id, vector.values]));
const scored = hits
  .map((hit, order) => {
    const values = valuesById.get(hit.id);
    return { hit: values === undefined ? hit : { id: hit.id, score: cosine(embedding, values) }, order };
  })
  .sort((left, right) =>
    right.hit.score === left.hit.score ? left.order - right.order : right.hit.score - left.hit.score
  );
```

**Pattern source:** `packages/archive/src/door/tools/hybrid.ts:689-744` — the page rescored from its own vectors, one metric across both sources, page order kept on a tie.

**Anti-pattern:** `score: hit.score` with a comment; dividing by a measured `0.807`; `Math.min(score, 1)`; `topK: limit` with `returnValues` (a `400` above 50); a second `queryVectors` at `topK` 51+; dropping a row whose vector the read could not return.

### Measured facts (do not re-derive, do not weaken)

Everything in BACKGROUND's table was measured today against the live preview index. Two of them decide the design: the ratio is **not** constant (`0.8054`–`0.8097`), and `returnValues: true` is exact at `topK` ≤ 50 and `HTTP 400` at 51+. If a measurement contradicts either while implementing, stop and report it rather than fitting the code to it.

### Rejected alternatives

| Option | Why rejected |
|---|---|
| Divide Vectorize's number by the measured ratio | Not the metric; the spread (`0.8054`–`0.8097`) is wider than AC-2's `1e-3`, so the mutant dies; a caller would still read a compressor's artifact |
| Clamp or round anything above `0.99` to `1.0` | Fakes the top row only, cannot distinguish a near pair, and is forbidden by CRITICAL CONSTRAINTS |
| `returnValues: true` at `topK: limit` | `HTTP 400` at 51+; and it would cap the answer at 50 rows, breaking TOOL-004's cap of 100 |
| Cap `search_vector` at 50 rows | Breaks AC-3 and the pre-split `limit` contract, and would hide the ceiling rather than lift it |
| Scan the whole corpus here | That is `hybrid_search`'s job, already built; `search_vector`'s candidate set has always been the page, and gate step 23's passage is on it |
| Lower the test's `0.99` to fit `0.805` | The exact failure this task exists to prevent |
| Move the gate's threshold | The gate is locked; it records what the sprint accepted at TOOL-004 |

## AGENT INSTRUCTIONS (TDD Flow)

1. **RED, existing case.** Run AC-1's command at the start state, with no edits. Expect 1 failed at `expected 0.805… to be greater than 0.99`. Save the log under the harness's out-of-worktree evidence root (`.tmp/FIX-GATE-23-1/red/ac-1.log` by convention; it is never committed).
2. **RED, new case.** Write `FIX-GATE-23-1-EXACT` and run it before touching product code. Expect the three self pairs to fail near `0.805`–`0.809`. Save it. Its `observe()` lines must carry the passage id, namespace, dimensions, each score and the computed cross cosine: they are the receipt.
3. **Choose the route** (A or B above) and write down which one, and why, in your report.
4. **Implement** the scoring path in `embedding/query.ts` and the handler's use of it in `door/tools/vector.ts`. Keep the check order, the row shape and `tools/list` untouched.
5. **GREEN.** Run AC-1's command and the new case; save both. Then AC-4's command, unedited. AC-5 is inside AC-1's command; quote its four envelopes from that log.
6. **Deploy and verify live (TC-8).** Deploy the Worker to preview per `AGENTS.md` § Deploy Policy → Archive Worker, then prove the deployed door serves the fix: `holo clients issue fix-gate23-<ts> --scopes archive:read,archive:write --env preview`, save one document through the preview door, wait until its vector is readable with `wrangler vectorize get-vectors`, call `search_vector` at the door with that vector and observe `score` above `0.99`. Quote the deploy's version id, both migration checks and the live answer's first row. If the gate's own step-23 re-run lands inside this task's window, its receipt (with its exact score line) may stand as this proof instead.
7. **Gates.** `pnpm typecheck`, the biome command in the protocol, `pnpm fallow:boundaries`, and `git diff --name-only`.
8. **Report** the route, the two RED paths, the four GREEN exits, the deploy receipt, and the scope listing.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` at the start state | 1 failed, the assertion naming `0.805…` vs `0.99` | the same call the gate made at `S23` |
| RED AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT` before the fix | failed on the three self pairs | `~0.805`–`0.809` in the log |
| GREEN AC-1/AC-5 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` | 1 passed | the stored vector returning its own passage above `0.99` |
| GREEN AC-2/AC-3 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT` | 1 passed | three self pairs at `1.0` within `1e-3`, a 50+ row page |
| GREEN AC-4 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-CORPUS-COVERAGE` | 1 passed, file unedited | no `400` in the log |
| LIVE TC-8 | the deploy sequence in `AGENTS.md` § Archive Worker, then the door call with a freshly saved passage's stored vector | `score` above `0.99` at the preview address | the same shape as gate step 23 |
| lint | `pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/embedding/query.ts packages/archive/src/door/tools/vector.ts packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts` | exit 0 | no error-level diagnostic on the touched files |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the touched modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | `packages/archive` importing nothing from `packages/platform` or `packages/web` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: this is a tool-surface number that every MCP client reads, its contract is stated by the tool's own listed schema, and the change lands in the MCP handler and the embedding query module below it.

## EVIDENCE GATES

- the two RED logs and the four GREEN logs, from the commands above, captured before any log is reformatted
- the GREEN log for AC-1 carries the stored vector line (id, namespace, dimensions, `embeddingSpaceId`) and the answer's first row, so a reader can see the live index was hit
- the GREEN log for AC-2 carries each self score, the cross row's score, the cosine the test computed, and both namespaces
- the deploy's version id, both `check:deploy-migrations` exits, and the live door answer's first row and score
- no stub, no mock, no recorded or synthetic vector, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- the reported `score` is computed in this package from the stored vector; nothing is divided by a measured factor and nothing is clamped
- the three self pairs and the cross pair are on one scale, so the ordering is a consequence of the reported number
- `limit` still defaults to 20 and caps at 100, and a 57-passage archive answers more than 50 rows at `limit` 100 — the `returnValues` ceiling did not become the answer's ceiling
- `TOOL-003-CORPUS-COVERAGE` passed unedited, so no other `queryVectors` caller lost its `topK` range
- `git diff` on the test file adds `FIX-GATE-23-1-EXACT` and does not touch `TOOL-004-SPACE`'s body — the `0.99` assertion is intact
- `search_vector`'s listed schema, description, scope and annotations are unchanged; `catalog.ts` is untouched
- the four refusal envelopes are byte-identical, and a refused call still makes no provider call
- the preview door was deployed and shows the fix live (TC-8)
- scope held: `git diff --name-only` is a subset of WRITE-ALLOWED, and route B's comment-only `hybrid.ts` edit came with all six of that file's cases re-run

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** this sprint's locked gate step 23, and therefore the sprint's closure
- **Supersedes:** nothing — `TASK-TOOL-004.md` AC-1 stays valid verbatim; this task restores it.

## CODING STANDARDS

- AGENTS.md (Archive Worker deploy policy; no stubs)
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/maintenance.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-v1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

ONE COMMAND, SEVERAL IDS: AC-1 and AC-5 share `TOOL-004-SPACE`, and AC-2 and AC-3 share `FIX-GATE-23-1-EXACT`. That is deliberate — one receipt, quoted for each id it proves, not four duplicate runs. TOOL-004's own report asked for this note; do not answer it with repeated receipts.

NO NEW INTEGRATION OBLIGATION: the deploy in TC-8 goes to the same preview door the sprint already deploys to (TOOL-007), on the same surface, with no new environment and no cross-sprint dependency. `integration_obligations` is empty on purpose.

NO NEW GATE STEP: gate step 23 stays `exercises: TOOL-004`, and `SPRINT.md`'s Automated Functional Coverage table gains no row — this fix proves a claim that step already makes. Do not edit `human-flows.json`, the gate plan, or the step text.

TWO COSINES, ONE METRIC: `tools/hybrid.ts` keeps its private `cosineSimilarity` after this task. Deduplicating it is a follow-up, not this fix: that file is pinned by six live cases, and re-running them is the cost of touching it. Route B pays that cost because it changes what the file's comments describe; route A does not need to at all.

KNOWN PRE-EXISTING, NOT THIS FIX: `packages/archive/tests/sprint-01/door-search.test.ts:336` asserts `search_vector stays absent`, which TOOL-004's row already falsified (and which already failed one line earlier on TOOL-003's row). It is out of scope here, it is not a regression from this fix, and it needs its own task.

COST: `FIX-GATE-23-1-EXACT` builds a 57-passage archive through 15 real `store_document` calls and waits for the vectors to land, so it is the file's slow case; give it its own `600_000` ms timeout and run it with `-t` when iterating. Do not shorten it by lowering the passage count or the readiness ceiling — the count is what makes the 50-value ceiling real.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "FIX-GATE-23-1",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "vector_world": {
   "description": "Unchanged from TOOL-004. The file sets process.env.CLOUDFLARE_ENV = 'preview'; startDoor() boots the real Worker on a run-scoped local D1; vec-agent and vec-reader are issued with the real CLI; vec-agent saves `Vector target` and the case waits until hybrid_search finds it, at most 5 minutes.",
   "seed_method": "cli",
   "records": [
    "2 `client_keys` rows",
    "`documents`: 1 row, `Vector target`"
   ]
  },
  "vector_bare_door": {
   "description": "Unchanged from TOOL-004. A fresh archive from startDoor() with CLOUDFLARE_ENV deleted, so the Worker has no AI and no Vectorize binding; vec-bare is issued with the real CLI.",
   "seed_method": "cli",
   "records": [
    "1 `client_keys` row: `vec-bare`",
    "`documents` holds 0 rows"
   ]
  },
  "vector_exact_world": {
   "description": "The page-ceiling world. CLOUDFLARE_ENV = 'preview' for the file; createLocalArchive(); `exact-agent` (archive:read,archive:write,share:manage,research:request) issued with the real CLI; startDoor({persistTo}). 14 filler documents are saved through store_document, each four ~1746-character sections of tower prose, and the case asserts each answered passageCount 4, so the archive holds 56 filler passages; then `Exact target` is saved (one passage). 57 live passages is more than the 50 a returnValues page can carry. The case waits until search_vector at limit 100 answers more than 50 rows, at most 5 minutes.",
   "seed_method": "cli",
   "records": [
    "1 `client_keys` row: `exact-agent`",
    "`documents`: 15 rows",
    "`passages`: 57 rows"
   ]
  }
 },
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/embedding/query.ts",
   "packages/archive/src/door/tools/vector.ts",
   "packages/archive/src/embedding/space.ts (types only; an empty diff is expected)",
   "packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts (add the new case only; the TOOL-004-SPACE case does not change)",
   "packages/archive/src/door/tools/hybrid.ts (comments only, and only on route B; see SPECIFICATION)"
  ],
  "write_prohibited": [
   "packages/archive/src/door/catalog.ts",
   "packages/archive/src/door/endpoint.ts",
   "packages/archive/src/door/errors.ts",
   "packages/archive/wrangler.jsonc",
   "packages/archive/migrations",
   "packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts",
   "packages/archive/tests/harness",
   "packages/archive/tests/sprint-01",
   "packages/platform",
   "packages/web",
   ".spec/e2e-policy"
  ]
 },
 "exclusive_resources": [
  "port:archive-dev"
 ],
 "verification_gates": [
  {
   "gate": "AC-1",
   "phase": "task",
   "owner_task_id": "FIX-GATE-23-1",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "expected": "1 passed: the passage's own stored vector is the first row with score above 0.99 (0.805 at the start state)"
  },
  {
   "gate": "AC-2",
   "phase": "task",
   "owner_task_id": "FIX-GATE-23-1",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT",
   "expected": "1 passed: three self pairs within 1e-3 of 1.0 and a cross pair within 1e-3 of its computed cosine"
  },
  {
   "gate": "AC-3",
   "phase": "task",
   "owner_task_id": "FIX-GATE-23-1",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT",
   "expected": "1 passed: default 20 rows, limit 100 answers more than 50 rows, limit 1000 still at most 100, one row per passage, non-increasing scores"
  },
  {
   "gate": "AC-4",
   "phase": "task",
   "owner_task_id": "FIX-GATE-23-1",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-CORPUS-COVERAGE",
   "expected": "1 passed unedited: the vector leg still asks for 100 ids with no HTTP 400"
  },
  {
   "gate": "AC-5",
   "phase": "task",
   "owner_task_id": "FIX-GATE-23-1",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "expected": "1 passed: EMBEDDING_SPACE_MISMATCH, EMBEDDING_DIMENSION_MISMATCH and ROLE_UNAVAILABLE answer as TOOL-004 accepted them"
  },
  {
   "gate": "TC-8",
   "phase": "task",
   "owner_task_id": "FIX-GATE-23-1",
   "command": "cd packages/archive && pnpm run check:deploy-migrations && npx wrangler deploy --env preview && pnpm run check:deploy-migrations",
   "expected": "the preview Worker serves this commit, and `search_vector` at the preview door answers a freshly saved passage's own stored vector with score above 0.99"
  },
  {
   "gate": "repository gate (typecheck)",
   "phase": "task",
   "owner_task_id": "FIX-GATE-23-1",
   "command": "pnpm typecheck",
   "expected": "exit 0"
  },
  {
   "gate": "repository gate (lint)",
   "phase": "task",
   "owner_task_id": "FIX-GATE-23-1",
   "command": "pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/embedding/query.ts packages/archive/src/door/tools/vector.ts packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts",
   "expected": "exit 0"
  },
  {
   "gate": "repository gate (boundaries)",
   "phase": "task",
   "owner_task_id": "FIX-GATE-23-1",
   "command": "pnpm fallow:boundaries",
   "expected": "exit 0"
  },
  {
   "gate": "scope",
   "phase": "task",
   "owner_task_id": "FIX-GATE-23-1",
   "command": "git diff --name-only",
   "expected": "a subset of the write-allowed paths"
  }
 ],
 "integration_obligations": [],
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a fresh preview door holding `Vector target` with its passage vector in the live preview index WHEN vec-reader sends that passage's own stored vector, read with wrangler vectorize get-vectors, with embeddingSpaceId cf-bge-large-en-v1.5 and limit 3 THEN the first row is that passage, titled `Document: Vector target | Passage 1/1`, containing Cape Sorrel, with score above 0.99 — the run is RED at the task's start state at 0.80537343, and the test's body does not change in this task",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts",
   "test_function": "TOOL-004-SPACE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "the stored vector of a saved passage with the live embeddingSpaceId returns that passage first",
   "red_input": "at the task's start state the same call answers score 0.80537343 for the same passage, twice, identically (gate run .gate-judge/20261108T010829Z step S23)",
   "test_tier": "e2e",
   "verification_service": "real archive Worker on wrangler dev (workerd) with a run-scoped local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real holo clients CLI; vectors read back with the real wrangler vectorize get-vectors; scores against the real remote preview index holocron-archive-passages-preview",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "evidence": [
    "the stored vector line: passage id, namespace, 1024 dimensions, embeddingSpaceId cf-bge-large-en-v1.5",
    "the answer's results array with the first row's _id, title and score",
    "the failing assertion line naming 0.80537343 in the RED log"
   ],
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real archive Worker on wrangler dev (workerd) with a run-scoped local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real holo clients CLI; vectors read back with the real wrangler vectorize get-vectors; scores against the real remote preview index holocron-archive-passages-preview",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the handler still writes Vectorize's own number as the row's score",
      "a fitted constant is divided into that number instead of computing the cosine",
      "the row's score is clamped to 1, so a near pair also reads 1 and the answer stops distinguishing rows",
      "the answer is ordered by Vectorize's page instead of by the reported score"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout"
     ],
     "examples": [
      "the stored vector observation line",
      "the matching answer's first row"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "only the exact cosine of the stored vector reaches a row's score field",
     "examples": [
      "a scoring path that reads each hit's stored vector and computes the cosine in code"
     ]
    },
    "cases": [
     {
      "start_ref": "vector_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "read the passage id with d1Rows()",
        "read its stored values with wrangler vectorize get-vectors",
        "call search_vector with those values, embeddingSpaceId cf-bge-large-en-v1.5 and limit 3"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first row is that passage with score above 0.99 and title `Document: Vector target | Passage 1/1`"
       ],
       "must_not_observe": [
        "a score below 0.99 for that row",
        "a row with no title"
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
   "description": "GIVEN vector_exact_world with 57 embedded passages WHEN three distinct passages are each sent as their own query at limit 3, and then one of them is sent at limit 100 and a different passage's row is read out of that same answer THEN each of the three returns itself first with |1 - score| at most 1e-3, and the cross row's score equals the cosine of the two stored vectors, computed by the test from both get-vectors reads, within 1e-3, with that cosine at least 0.25 so the pair is informative",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts",
   "test_function": "FIX-GATE-23-1-EXACT",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT",
   "positive_example": "a query equal to a stored vector scores 1.0; a query near but not equal to one scores the cosine of the two stores",
   "red_input": "at the start state the three self pairs read about 0.805 to 0.809 instead of 1.0",
   "test_tier": "e2e",
   "verification_service": "real archive Worker on wrangler dev (workerd) with a run-scoped local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real holo clients CLI; vectors read back with the real wrangler vectorize get-vectors; scores against the real remote preview index holocron-archive-passages-preview",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "evidence": [
    "the three stored-vector observation lines with their namespaces",
    "each self answer's first row and score",
    "the cross answer's row for the second passage with its score, and the cosine the test computed from the two reads"
   ],
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real archive Worker on wrangler dev (workerd) with a run-scoped local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real holo clients CLI; vectors read back with the real wrangler vectorize get-vectors; scores against the real remote preview index holocron-archive-passages-preview",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the fix keeps Vectorize's number (0.805 to 0.809 for a self pair)",
      "the fix divides that number by a constant fitted to the self pairs (the measured ratio spans 0.8054 to 0.8097, wider than the 1e-3 tolerance)",
      "the fix rounds or clamps a score of 0.99 or more to 1.0",
      "the fix scores only the first row and leaves the page's other rows on Vectorize's scale"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout"
     ],
     "examples": [
      "three self pairs at 1.0 within 1e-3",
      "one cross pair equal to its computed cosine"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "every row's score is the cosine of the caller's vector and that row's stored vector",
     "examples": [
      "the same scoring function applied to every hit of the page"
     ]
    },
    "cases": [
     {
      "start_ref": "vector_exact_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "pick three passage ids from D1 whose vectors the index holds, read each with get-vectors",
        "send each stored vector as its own search_vector query at limit 3",
        "send the first one at limit 100 and read the second row"
       ]
      },
      "end_state": {
       "must_observe": [
        "each self answer's first row is the passage whose vector was sent, with score within 1e-3 of 1.0",
        "the cross row's score is within 1e-3 of cos(A,B) computed from the two get-vectors reads"
       ],
       "must_not_observe": [
        "a self score near 0.805",
        "a cross score equal to a constant times its cosine"
       ]
      }
     }
    ],
    "primary": false
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN vector_exact_world WHEN search_vector is called with no limit, with limit 100 and with limit 1000 THEN the first answers exactly 20 rows, the second answers more than 50 and at most 100, the third answers at most 100; every answer's totalResults equals its row count, every _id is a passage id D1 holds and appears once, every title matches Document: <title> | Passage i/n, and the reported scores are non-increasing and inside -1 to 1.000001",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts",
   "test_function": "FIX-GATE-23-1-EXACT",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT",
   "positive_example": "57 live passages, limit 100 answers 100-capable page of more than 50 rows",
   "red_input": "green at the start state: this AC guards the limit contract against a fix that clamps the page to the 50-value ceiling",
   "test_tier": "e2e",
   "verification_service": "real archive Worker on wrangler dev (workerd) with a run-scoped local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real holo clients CLI; vectors read back with the real wrangler vectorize get-vectors; scores against the real remote preview index holocron-archive-passages-preview",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "evidence": [
    "the three answers' row counts and totalResults",
    "the live passage count read from D1",
    "the first and last row of the limit-100 answer"
   ],
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real archive Worker on wrangler dev (workerd) with a run-scoped local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real holo clients CLI; vectors read back with the real wrangler vectorize get-vectors; scores against the real remote preview index holocron-archive-passages-preview",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the fix caps search_vector at 50 rows because that is the returnValues ceiling",
      "the fix answers a page whose scores are not ordered by the reported number",
      "the fix collapses rows by document instead of answering one row per passage",
      "the fix changes the default limit away from 20 or the cap away from 100"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query"
     ],
     "examples": [
      "row counts at each limit",
      "the passages count"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "the pre-split limit contract survives an exact rescoring",
     "examples": [
      "a page bigger than 50 rows still answered"
     ]
    },
    "cases": [
     {
      "start_ref": "vector_exact_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call search_vector with a stored vector and no limit",
        "call it with limit 100",
        "call it with limit 1000",
        "read the passages count from D1"
       ]
      },
      "end_state": {
       "must_observe": [
        "20 rows, then more than 50 rows, then at most 100 rows",
        "unique passage ids and built titles on every row",
        "non-increasing scores"
       ],
       "must_not_observe": [
        "a 400 from the door",
        "50 rows for a limit of 100",
        "a repeated _id"
       ]
      }
     }
    ],
    "primary": false
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the archive the TOOL-003-CORPUS-COVERAGE case builds, whose vector leg asks for MAX_VECTOR_CANDIDATES 100 ids WHEN the case runs unedited after the fix THEN it passes: hybrid_search's vector leg still asks for a 100-id page with no HTTP 400 and no change to its answer",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts",
   "test_function": "TOOL-003-CORPUS-COVERAGE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-CORPUS-COVERAGE",
   "positive_example": "the meaning query over a 110-passage corpus still ranks the decoy below the heliograph",
   "red_input": "green at the start state: this AC is the standing proof that the returnValues ceiling did not become hybrid_search's ceiling",
   "test_tier": "e2e",
   "verification_service": "real archive Worker on wrangler dev (workerd) with a run-scoped local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real holo clients CLI; vectors read back with the real wrangler vectorize get-vectors; scores against the real remote preview index holocron-archive-passages-preview",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "evidence": [
    "the case's own observation lines for both queries",
    "its exit line"
   ],
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real archive Worker on wrangler dev (workerd) with a run-scoped local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real holo clients CLI; vectors read back with the real wrangler vectorize get-vectors; scores against the real remote preview index holocron-archive-passages-preview",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "queryVectors sends returnValues at a page above 50, so the leg answers HTTP 400"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout"
     ],
     "examples": [
      "both ranked answers"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "every other queryVectors caller keeps its topK range",
     "examples": [
      "hybrid_search at a 100-id vector page"
     ]
    },
    "cases": [
     {
      "start_ref": "none",
      "action": {
       "actor": "api_client",
       "steps": [
        "run the case unedited"
       ]
      },
      "end_state": {
       "must_observe": [
        "1 passed"
       ],
       "must_not_observe": [
        "HTTP 400 anywhere in the log",
        "a skipped case"
       ]
      }
     }
    ],
    "primary": false
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-5",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the same two doors AC-1 uses WHEN an absent space, a foreign space, a three-number vector and a full call on the bare door are sent THEN EMBEDDING_SPACE_MISMATCH, EMBEDDING_DIMENSION_MISMATCH and ROLE_UNAVAILABLE answer exactly as TOOL-004 accepted them, each before any provider call, with the bare door's ROLE_UNAVAILABLE message and action byte-identical",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts",
   "test_function": "TOOL-004-SPACE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "an absent embeddingSpaceId answers EMBEDDING_SPACE_MISMATCH naming cf-bge-large-en-v1.5",
   "red_input": "green at the start state: same command as AC-1",
   "test_tier": "e2e",
   "verification_service": "real archive Worker on wrangler dev (workerd) with a run-scoped local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real holo clients CLI; vectors read back with the real wrangler vectorize get-vectors; scores against the real remote preview index holocron-archive-passages-preview",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "evidence": [
    "each refusal's code, message and action",
    "the bare door's ROLE_UNAVAILABLE message verbatim"
   ],
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real archive Worker on wrangler dev (workerd) with a run-scoped local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real holo clients CLI; vectors read back with the real wrangler vectorize get-vectors; scores against the real remote preview index holocron-archive-passages-preview",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a stored-vector read is added before the space and length checks, so a refused call touches the provider",
      "a refusal is reworded while the scoring changes"
     ]
    },
    "evidence": {
     "forms": [
      "api_response"
     ],
     "examples": [
      "the four envelopes"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "the refusals are untouched",
     "examples": [
      "the four envelopes as TOOL-004 shipped them"
     ]
    },
    "cases": [
     {
      "start_ref": "vector_bare_door",
      "action": {
       "actor": "api_client",
       "steps": [
        "send an absent space, a three-number vector and a full call on the bare door"
       ]
      },
      "end_state": {
       "must_observe": [
        "EMBEDDING_SPACE_MISMATCH, EMBEDDING_DIMENSION_MISMATCH, ROLE_UNAVAILABLE"
       ],
       "must_not_observe": [
        "a bare HTTP 500",
        "a changed message"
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
   "description": "The first row is the passage whose stored vector was sent, its title reads `Document: Vector target | Passage 1/1`, its content contains Cape Sorrel, and its score is above 0.99.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "the values from wrangler vectorize get-vectors",
   "evidence": [
    "the answer's results[0]"
   ]
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Three distinct passages, each sent as its own query, each return themselves first with |1 - score| at most 1e-3.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT",
   "positive_example": "three filler passages of vector_exact_world",
   "evidence": [
    "three scores within 1e-3 of 1.0"
   ]
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "A cross pair scores within 1e-3 of the cosine the test computes from the two get-vectors reads, and that cosine is at least 0.25.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT",
   "positive_example": "the second row of a limit-100 answer",
   "evidence": [
    "the reported score and the computed cosine side by side"
   ]
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "No limit answers exactly 20 rows, limit 100 answers more than 50 and at most 100, limit 1000 answers at most 100, and every totalResults equals its row count.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT",
   "positive_example": "57 live passages",
   "evidence": [
    "the three row counts"
   ]
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "Every row is one passage: unique _id, each an id D1 holds, a built title, and scores non-increasing and inside -1 to 1.000001.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t FIX-GATE-23-1-EXACT",
   "positive_example": "the limit-100 answer",
   "evidence": [
    "the id set and the score sequence"
   ]
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "TOOL-003-CORPUS-COVERAGE passes unedited, so hybrid_search's 100-id vector page still answers.",
   "maps_to_ac": "AC-4",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-CORPUS-COVERAGE",
   "positive_example": "the case's own corpus",
   "evidence": [
    "1 passed, no 400"
   ]
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "EMBEDDING_SPACE_MISMATCH, EMBEDDING_DIMENSION_MISMATCH and ROLE_UNAVAILABLE answer unchanged on both doors, the bare door's message and action byte-identical.",
   "maps_to_ac": "AC-5",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "the same four envelopes TOOL-004 accepted",
   "evidence": [
    "the four envelopes"
   ]
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The preview door passes the gate step 23 claim live: a passage saved through the deployed door, its own stored vector read with get-vectors, answered first with score above 0.99 at the preview address.",
   "maps_to_ac": "AC-1",
   "verify": "cd packages/archive && pnpm run check:deploy-migrations && npx wrangler deploy --env preview && pnpm run check:deploy-migrations",
   "positive_example": "the same call the gate makes at its step 23",
   "evidence": [
    "the deploy's version id and both migration checks",
    "the live answer's first row and score"
   ]
  }
 ]
}
-->
