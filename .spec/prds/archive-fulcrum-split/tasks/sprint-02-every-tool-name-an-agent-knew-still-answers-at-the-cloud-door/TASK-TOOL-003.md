# TOOL-003 — `hybrid_search` finds a saved document by meaning, in the pre-split shape, with its two aliases

> Sprint: [`sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`](./SPRINT.md) · Sequence: 2 · Wave: C
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** The door answers `Tool hybrid_search not found`, so no agent can search by meaning, and the gate's central claim has nothing behind it.

**Why it matters.** The gate needs the saved document found by a query that shares no word with it. The vector leg has no minimum score, so an unrelated query still returns rows, and only rank separates real meaning search from a stub.

**Current.** The device fuses pgvector and FTS in one CTE (`packages/platform/src/search/rrf.ts`) and shapes rows in `packages/platform/src/mcp/executor.ts` lines 1457-1541. EMB-002 provides `embedQuery` and `queryVectors`, and DOOR-011 provides `toFtsQuery`.

**Desired.** `hybrid_search` and its two aliases answer in the device's shapes over FTS5 and real Vectorize. A saved document ranks first for a query about its meaning, and a missing provider is refused by name.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Fuse per passage with 1/(60+rank) per leg, a missing leg scoring 0. Each document or source keeps its best passage's score, not a sum. `limit` defaults to 20 and caps at 100, and each leg's pool is max(limit*5, 50), capped at 100 on the vector leg.
- MUST: Answer default-scope rows with `_id` (the passage id, which gate step 11 reads), `title` from `documents.title`, `content` (the best passage) and `score`, with `searchMethod` `hybrid`.
- MUST: Answer document-scope rows with `_id` and `documentId` (the document id), `title`, `content`, `score`, `status`, `isPublic`, `updatedAt`, and `category` and `researchType` when not null, with archive-wide `facets` on every answer.
- MUST: Omit a null column from a row: the listed schema says string, so a `null` makes the official client refuse the answer.
- MUST: Register `search` and `search_knowledge_base` from the same catalog row and leave them unlisted, and pass each row's `outputSchema` through the registration in `endpoint.ts`, so every row of this sprint lists its schema.
- MUST: Answer `isError` true with code `ROLE_UNAVAILABLE` when `embedQuery` or `queryVectors` throws that code. Answer a whitespace-only query with `totalResults` `0` without embedding.
- NEVER: Answer lexical-only success when the provider is missing or fails, or let it become a bare HTTP `500`.
- NEVER: Leak `passage_id` or `rrf_score` into a row.
- NEVER: Accept a recorded vector in this proof: the real provider and the real index are the point.
- NEVER: Read a default-scope `title` from `sources`: delivered documents carry citations there, and a title-only update would have to chase it.
- STRICTLY: The query reaches FTS5 as a bound parameter through DOOR-011's `toFtsQuery`.
- STRICTLY: `filters` with no scope documents answers code `INVALID_INPUT`. `category`, `researchType` and `status` go to `queryVectors` as a pre-filter and are re-checked in D1, so a stale metadata value costs a miss and never a wrong hit. `isPublic` runs only in D1.
- STRICTLY: The test compares word sets directly: `search_fts` answering `0` shows only that no document holds all the words, because it ANDs its terms.
- STRICTLY: `meaning_world` selects `preview` with `process.env.CLOUDFLARE_ENV`. `no_provider_door` deletes that variable before `startDoor()`, so the Worker has no binding at all: a real disconnected provider.

## SPECIFICATION

**Objective:** Serve `hybrid_search`, with its aliases `search` and `search_knowledge_base`, over FTS5 and Vectorize in the pre-split shape, so that a saved document is found by meaning.

**Success state:** `TOOL-003-MEANING` passes on the real provider and index: the query shares `0` words with `Heliograph target`, `search_fts` answers `0`, and inside 300 seconds `hybrid_search`'s first row is that document, while `bread fermentation using wild yeast` puts `Sourdough decoy` first. `TOOL-003-SHAPE` passes both scopes, the aliases, the filters and the `ROLE_UNAVAILABLE` refusal.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **meaning_world** (cli): The test sets `process.env.CLOUDFLARE_ENV = 'preview'`, then starts a fresh archive with `startDoor()`. `hyb-agent` (archive:read,archive:write,share:manage,research:request) is issued with the real `holo clients issue --local` and saves two documents through `store_document`: `Heliograph target` with content `The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqmeaning.` and `Sourdough decoy` with content `Feed a sourdough starter twice a day with equal weights of flour and water. Marker zqdecoy.`. Measured 2026-11-02 on this account's real bge-large-en-v1.5 with the query prefix: first query scores 0.657 target against 0.510 decoy; second query 0.389 target against 0.616 decoy.
  - 2 `documents` rows
  - 1 `client_keys` row: `hyb-agent`
- **no_provider_door** (cli): A fresh archive from `startDoor()` with no wrangler environment selected, so the Worker has no AI or Vectorize binding: a real disconnected provider, not a mock. `hyb-bare` (archive:read) is issued with the real CLI.
  - 1 `client_keys` row: `hyb-bare`
  - `documents` holds 0 rows

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A saved document is found by a query that shares no word with it, ranked by meaning [PRIMARY]

**GIVEN** a fresh door on the preview bindings, with `Heliograph target` and `Sourdough decoy` saved through `store_document`  
**WHEN** the test compares the query's words with the saved text, calls `search_fts`, polls `hybrid_search` with scope `documents` for up to 300 seconds, then runs the bread query  
**THEN** the words overlap `0` times and `search_fts` answers `0`; `hybrid_search`'s first row is `Heliograph target` above `Sourdough decoy`; for the bread query `Sourdough decoy` is first

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts` |
| Test function | `TOOL-003-MEANING` |
| Tier | `e2e` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-MEANING` |
| Positive example | query `signalling across long distances with reflected sunlight` shares no word with the saved heliograph document and ranks it above the sourdough decoy, while `bread fermentation using wild yeast` ranks the decoy above it |
| RED input | on base `hybrid_search` answers `Tool hybrid_search not found` |

SCENARIO_SUMMARY: Two saved documents on a fresh door rank opposite ways for two queries through the real provider and index, one query sharing no word with its document.

### AC-2 — Both scopes, the aliases and a missing provider answer in the device's shape

**GIVEN** the same seeded door, and a second door with no wrangler environment selected  
**WHEN** the test calls `hybrid_search` in both scopes with each filter, calls both aliases and `tools/list`, then calls `hybrid_search` on the bare door with a query and with spaces  
**THEN** default rows hold `title` `Heliograph target` and a `score` no greater than `0.033`, with 0 internal keys; document rows hold no `category` key and the answer holds `facets`; aliases answer the same row ids and stay unlisted; the bare door answers `ROLE_UNAVAILABLE`, and spaces answer `totalResults` `0`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts` |
| Test function | `TOOL-003-SHAPE` |
| Tier | `e2e` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE` |
| Positive example | `search` and `search_knowledge_base` answer the marker query with the same rows as `hybrid_search`; scope `documents` adds `facets` |
| RED input | on base each of the three names answers `Tool <name> not found` |

SCENARIO_SUMMARY: A client that listed the tools reads both scopes, each filter and both aliases on a seeded door, and a door with no provider refuses by name.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The query and the `Heliograph target` title and body share `0` words when compared. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-MEANING` |
| TC-2 | `search_fts` answers `totalResults` `0` when called with that query. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-MEANING` |
| TC-3 | `hybrid_search`'s first row is `Heliograph target` inside 300 seconds when polled with that query and scope `documents`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-MEANING` |
| TC-4 | `hybrid_search`'s first row is `Sourdough decoy` when called with the bread query. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-MEANING` |
| TC-5 | A default-scope row's `title` reads `Heliograph target` when `hybrid_search` is called with `zqmeaning`. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE` |
| TC-6 | Rows hold 0 `documentId`, `rrf_score` and `passage_id` keys when the scope is the default. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE` |
| TC-7 | A document-scope row has no `category` key when that column is empty. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE` |
| TC-8 | `isPublic` `true` answers `totalResults` `0` and still holds `facets` when no saved document is public. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE` |
| TC-9 | Filters with no scope answer code `INVALID_INPUT` when `hybrid_search` is called. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE` |
| TC-10 | `search` and `search_knowledge_base` answer the same row ids when called with the same query. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE` |
| TC-11 | The bare door answers code `ROLE_UNAVAILABLE` when `hyb-bare` calls `hybrid_search` with `heliograph`. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE` |
| TC-12 | The bare door answers `totalResults` `0` with `isError` not `true` when the query is only spaces. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE` |

## READING LIST (canonical pattern first)

- packages/platform/src/mcp/executor.ts :1457-1541 — scope routing, filters refusal, row key stripping, `searchMethod` `hybrid`, `facets`
- packages/platform/src/search/rrf.ts :107-233 — default scope: k=60, candidate pool, one row per source or document, `_id` falls back to the passage id
- packages/platform/src/search/rrf.ts :264-516 — document scope: `_id` is the document id; filters run before the candidate limit
- packages/platform/src/tools/schemas/search.ts :24-63 — input and output schemas, including the 512-character cap
- packages/web/server/device/mcp.ts :367-435 — the keys the cockpit requires on a document-scope row and on the answer
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :44-46 — the acceptance lane: real provider, zero lexical matches
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-011.md :23-32 — `toFtsQuery` and the FTS5 query this reuses
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-BFF-101.md :45-50 — the search-row pin and the filtered no-match query
- packages/platform/src/etl/corpus-write.ts :95-141 — the device writes one source row per saved document, titled with the document's title, which is why its default-scope row always has a `title`

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/hybrid.ts (NEW)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/src/door/endpoint.ts (MODIFY)
- packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/src/embedding/** - EMB-002's; this task imports `embedQuery` and `queryVectors`
- packages/archive/migrations/** and packages/archive/wrangler.jsonc - EMB-001's
- packages/archive/src/door/tools/search.ts - DOOR-011's; `toFtsQuery` is imported
- packages/archive/tests/harness/** - shared helpers are used as they are
- packages/platform/** and packages/web/** - read as the pattern, never changed

## CAPABILITY CHAIN

- **touches**: CAP-EMBD-01
- **prd**: UC-RETR-02, T-RETR-004, CHG-015, CAP-EMBD-01
- **provide**: `hybrid_search` at the door, RRF in this one module: per passage 1/(60+rank) per leg, a missing leg scoring 0, each document or source keeping its best passage's score; limit defaults to 20 and caps at 100; the wire `searchMethod` is `hybrid`
- **provide**: default scope rows hold `_id` (the passage id), `title` (always `documents.title`), `content` and `score`; document scope rows add `documentId`, `category`, `status`, `isPublic`, `updatedAt` and `researchType`, with null columns omitted, plus archive-wide `facets` on every answer
- **provide**: `search` and `search_knowledge_base`, registered from the same catalog row and left unlisted
- **provide**: `ROLE_UNAVAILABLE` when the provider is missing or fails, mapped from the error code `embedQuery` and `queryVectors` throw: never lexical-only success and never a bare 500
- **provide**: `row.outputSchema` passed through the registration in `endpoint.ts`, so every catalog row that has one lists it
- **consume**: `embedQuery(env, text)` from `src/embedding/space.ts` and `queryVectors(env, vector, { topK, filter })` from `src/embedding/query.ts` (EMB-002); hits are passage ids and scores, joined to D1 here
- **consume**: `toFtsQuery` (DOOR-011); the facet read in `src/door/tools/list.ts` (DOOR-019)
- **consume**: `startDoor()`, `connectClient()` (DOOR-016); `holo()`, `d1Rows()` (CLI-102)
- **boundary_contract**: read-only: `archive:read` is enough and `readOnlyHint` is `true`
- **boundary_contract**: the query is a bound parameter in the lexical leg
- **boundary_contract**: a recorded vector cannot close this proof
- **boundary_contract**: RECALL CEILING: each leg's pool is max(limit*5, 50), and the vector leg is capped at 100 by Vectorize where the device reached 500. `category`, `researchType` and `status` go to `queryVectors` as a pre-filter and are re-checked in D1, so a stale metadata value costs a miss and never a wrong hit. `isPublic` runs only in D1 after the join, so a narrow `isPublic` filter can miss a vector-only hit the device would find; the lexical leg still filters in SQL
- **boundary_contract**: vector ids with no D1 row are dropped at the join

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Tool contracts)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (Embeddings acceptance lane)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-EMBD-01)

**Interaction notes**

- MEASURED: on 2026-11-02 a scratch local Worker on this account's Workers AI returned 1024 dimensions from `bge-large-en-v1.5`. With the query prefix, the first query scored the heliograph body 0.657 and the sourdough decoy 0.510; the bread query scored 0.389 and 0.616.
- SCORE: the top possible fused score is 2/61, about 0.0328, so a `score` above 0.033 means the merger is not running.
- ISOLATION: EMB-002 gives each D1 database its own Vectorize namespace, so `meaning_world` holds only its two documents. Vectorize writes are asynchronous, so every poll has a 300 second ceiling.
- TWO DOORS IN ONE FILE: both use the fixed `dev.port`. Stop the first door in a `finally` block before starting the second.
- FACETS: reuse the facet read in `src/door/tools/list.ts`. Sprint 01 pins no exported name for it, so read the landed file.
- ENDPOINT: the alias loop and the `outputSchema` pass-through are this task's only edits to `endpoint.ts`.

**Pattern:**

```ts
const vector = await embedQuery(env, query);
const hits = await queryVectors(env, vector, { topK: Math.min(Math.max(limit * 5, 50), 100), filter });
const fused = new Map<string, number>();
hits.forEach((h, i) => fused.set(h.id, (fused.get(h.id) ?? 0) + 1 / (RRF_K + i + 1)));
ftsHits.forEach((p, i) => fused.set(p.id, (fused.get(p.id) ?? 0) + 1 / (RRF_K + i + 1)));
```

**Pattern source:** packages/platform/src/search/rrf.ts:107-233 and 264-516; packages/platform/src/mcp/executor.ts:1457-1541

**Anti-pattern:** A keyword-only fallback; a `null` column in a row; a cosine score on the wire; a title from `sources`; a proof that passes because the saved document appears anywhere in the results.

## AGENT INSTRUCTIONS (TDD Flow)

Read `space.ts` and `query.ts` as EMB-002 left them, and `tools/search.ts`, `tools/list.ts`, `catalog.ts` and `endpoint.ts` as the earlier tasks left them. Write `door-hybrid-search.e2e.test.ts` first and run both verify commands: each fails because the names answer `Tool <name> not found`. Save the RED output under `.tmp/TOOL-003/cycle-1/red/`, then write the handler, the row, the aliases and the pass-through, and turn both GREEN, saving under `.tmp/TOOL-003/cycle-1/green/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-MEANING` | exit 0 | query `signalling across long distances with reflected sunlight` shares no word with the saved heliograph document and ranks it above the sourdough decoy, while `bread fermentation using wild yeast` ranks the decoy above it |
| GREEN AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE` | exit 0 | `search` and `search_knowledge_base` answer the marker query with the same rows as `hybrid_search`; scope `documents` adds `facets` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/tools/hybrid.ts packages/archive/src/door/catalog.ts packages/archive/src/door/endpoint.ts packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/archive` imports nothing from `packages/platform` or `packages/web` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: The tool's name, shape and aliases are the MCP suite's domain. The RRF merger stays in this one module, because a merger with no door is half a feature.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/TOOL-003/cycle-N/`
- the GREEN log holds both ranked answers and the word comparison, and holds no key
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- `TOOL-003-MEANING` ran on the real Workers AI provider and the real Vectorize index; a recorded vector is a rejection
- Rank is asserted both ways, so a handler returning every document in a fixed order fails
- A provider failure answers `ROLE_UNAVAILABLE`, and no answer leaks an internal key
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** EMB-002 (embedQuery and queryVectors this handler imports from src/embedding)
- **Blocks:** TOOL-007

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

RECALL CEILING, stated plainly: the vector leg reaches 100 candidates where the device reached 500. `isPublic` filters after the join, so a narrow `isPublic` filter can miss a vector-only hit the device would find; the lexical leg still filters in SQL. Metadata indexes exist for `category`, `research_type` and `status`.

PLAN-TIME DRIFT: DOOR-010 as landed writes one `sources` row per save, as the device does. `_id` stays the passage id because gate step 11 reads it for `wrangler vectorize get-vectors`; neither that id nor the device's source id resolves in `get_document`.

DECLINED HERE: tokenizer parity is Sprint 01's choice, and 03-data-schema.md puts it at migration rehearsal. The lexical leg ANDs unstemmed terms, so natural-language queries hit it less often than on the device, and the vector leg carries them. The cockpit's refusal of a row with no `category` is the web sprint's to meet; the device has the same fault.

Sprint 01 tests this task changes (this task's write boundary gains them when Sprint 01 has landed and the task file is refreshed):

- DOOR-018 `tests/sprint-01/door018-reference-flow.e2e.test.ts` `DOOR-018-REFERENCE-FLOW`: `tools/list` names exactly 7 tools becomes 50 names.
- DOOR-006 `tests/sprint-01/door-admission.test.ts` `DOOR-006-RESERVED-REFUSAL`: seven available tools and eight registrations become 50 and 59.
- DOOR-014 `door-deliver.test.ts`: the catalog holds seven tools, if the test asserts that count.
- DOOR-011 `door-search.test.ts` and its check `grep -c -e hybrid_search -e search_vector packages/archive/src/door/catalog.ts` prints 0: both stop being true when this row lands.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "TOOL-003",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "meaning_world": {
   "description": "The test sets `process.env.CLOUDFLARE_ENV = 'preview'`, then starts a fresh archive with `startDoor()`. `hyb-agent` (archive:read,archive:write,share:manage,research:request) is issued with the real `holo clients issue --local` and saves two documents through `store_document`: `Heliograph target` with content `The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqmeaning.` and `Sourdough decoy` with content `Feed a sourdough starter twice a day with equal weights of flour and water. Marker zqdecoy.`. Measured 2026-11-02 on this account's real bge-large-en-v1.5 with the query prefix: first query scores 0.657 target against 0.510 decoy; second query 0.389 target against 0.616 decoy.",
   "seed_method": "cli",
   "records": [
    "2 `documents` rows",
    "1 `client_keys` row: `hyb-agent`"
   ]
  },
  "no_provider_door": {
   "description": "A fresh archive from `startDoor()` with no wrangler environment selected, so the Worker has no AI or Vectorize binding: a real disconnected provider, not a mock. `hyb-bare` (archive:read) is issued with the real CLI.",
   "seed_method": "cli",
   "records": [
    "1 `client_keys` row: `hyb-bare`",
    "`documents` holds 0 rows"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a fresh door on the preview bindings, with `Heliograph target` and `Sourdough decoy` saved through `store_document` WHEN the test compares the query's words with the saved text, calls `search_fts`, polls `hybrid_search` with scope `documents` for up to 300 seconds, then runs the bread query THEN the words overlap `0` times and `search_fts` answers `0`; `hybrid_search`'s first row is `Heliograph target` above `Sourdough decoy`; for the bread query `Sourdough decoy` is first",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts",
   "test_function": "TOOL-003-MEANING",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-MEANING",
   "positive_example": "query `signalling across long distances with reflected sunlight` shares no word with the saved heliograph document and ranks it above the sourdough decoy, while `bread fermentation using wild yeast` ranks the decoy above it",
   "red_input": "on base `hybrid_search` answers `Tool hybrid_search not found`",
   "test_tier": "e2e",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the vector leg is disconnected, so a query with no shared word answers `totalResults` `0`",
      "a recorded or static vector stands in for the provider, so the two queries rank the documents the same way",
      "the handler returns every document in a fixed order, so the decoy is not ranked below the target",
      "the retry worker never completes, so the document never becomes findable inside 5 minutes"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout",
      "db_query"
     ],
     "examples": [
      "both `hybrid_search` answers in rank order",
      "the empty word overlap and the `search_fts` answer"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a saved document is found by a query sharing no word with it, through the real provider and the real index, ranked by meaning",
     "examples": [
      "a handler that embeds the query, queries the index, fuses with FTS5 and joins D1"
     ]
    },
    "cases": [
     {
      "start_ref": "meaning_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "compare the query's words with the words of the `Heliograph target` title and body",
        "call `search_fts` with `signalling across long distances with reflected sunlight`",
        "poll `hybrid_search` with `signalling across long distances with reflected sunlight`, scope `documents`, limit 10 every 15 seconds for up to 5 minutes"
       ]
      },
      "end_state": {
       "must_observe": [
        "the query and the `Heliograph target` title and body share `0` words",
        "`search_fts` answers `totalResults` `0`, which shows only that no document holds all the words",
        "inside 300 seconds `hybrid_search`'s first row has the `Heliograph target` id as `documentId`, and `Sourdough decoy` ranks below it",
        "`searchMethod` is `hybrid`"
       ],
       "must_not_observe": [
        "`totalResults` `0` from `hybrid_search` after 300 seconds",
        "an empty `results` array"
       ]
      }
     },
     {
      "start_ref": "meaning_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `hybrid_search` with `bread fermentation using wild yeast`, scope `documents`, limit 10"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first row is `Sourdough decoy`, and `Heliograph target` ranks below it: order depends on the query"
       ],
       "must_not_observe": [
        "the same first row as the heliograph query",
        "an empty `results` array"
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
   "description": "GIVEN the same seeded door, and a second door with no wrangler environment selected WHEN the test calls `hybrid_search` in both scopes with each filter, calls both aliases and `tools/list`, then calls `hybrid_search` on the bare door with a query and with spaces THEN default rows hold `title` `Heliograph target` and a `score` no greater than `0.033`, with 0 internal keys; document rows hold no `category` key and the answer holds `facets`; aliases answer the same row ids and stay unlisted; the bare door answers `ROLE_UNAVAILABLE`, and spaces answer `totalResults` `0`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts",
   "test_function": "TOOL-003-SHAPE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE",
   "positive_example": "`search` and `search_knowledge_base` answer the marker query with the same rows as `hybrid_search`; scope `documents` adds `facets`",
   "red_input": "on base each of the three names answers `Tool <name> not found`",
   "test_tier": "e2e",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "internal keys leak, so `rrf_score` or `passage_id` appears in a row",
      "the aliases are absent, so `search` answers `Tool search not found`",
      "`facets` is omitted, so the cockpit's parser refuses the answer",
      "a missing provider is swallowed, so the door with no AI binding answers empty success",
      "a null column is sent as `null`, so the official client refuses the answer at `results[0].category`",
      "`score` is a cosine value instead of the k=60 fusion, so it exceeds `0.033`",
      "the default-scope title is read from a `sources` row, so a document saved through the door answers with no `title`, or a delivered document answers with a citation's title"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout"
     ],
     "examples": [
      "one answer per scope and filter",
      "the `ROLE_UNAVAILABLE` answer from the bare door"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the default and document scopes answer the keys the device and the cockpit read, and that a missing provider is refused by name",
     "examples": [
      "row shaping that omits null columns and reads `documents.title`"
     ]
    },
    "cases": [
     {
      "start_ref": "meaning_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `hybrid_search` with `zqmeaning` and no scope",
        "call `search` and `search_knowledge_base` with the same query through the SDK client",
        "call `tools/list`"
       ]
      },
      "end_state": {
       "must_observe": [
        "a row's `content` holds `Cape Sorrel`, its `title` reads `Heliograph target`, its `score` is a number no greater than `0.033`, and `searchMethod` is `hybrid`",
        "the rows hold 0 `documentId`, `rrf_score` and `passage_id` keys",
        "both aliases answer the same row ids, and `tools/list` holds 0 alias names"
       ],
       "must_not_observe": [
        "`Tool search not found`",
        "a row with no `title`",
        "an empty `results` array"
       ]
      }
     },
     {
      "start_ref": "meaning_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "on a client that has called `tools/list`, call `hybrid_search` with `zqmeaning`, scope `documents`",
        "call it again with each filter in turn: status equal to the saved document's `status`, `isPublic` `false`, `isPublic` `true`, and category `category-no-document-carries`",
        "call `hybrid_search` with `zqmeaning` and filter status `draft` and no scope"
       ]
      },
      "end_state": {
       "must_observe": [
        "the row carries `_id` and `documentId` equal to the document id, and `title`, `status`, `isPublic` and `updatedAt`, and has no `category` key because that column is empty",
        "the first answer's `facets` holds the arrays `category`, `researchType` and `status`",
        "the status filter and `isPublic` `false` each answer that row",
        "`isPublic` `true` and the absent category each answer `totalResults` `0` and still hold `facets`",
        "filters with no scope answer code `INVALID_INPUT`"
       ],
       "must_not_observe": [
        "a `category` key with the value `null`",
        "a missing `facets` key",
        "an empty `title` on the hit row"
       ]
      }
     },
     {
      "start_ref": "no_provider_door",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `hyb-bare`, call `hybrid_search` with `heliograph`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`isError` is `true` and code is `ROLE_UNAVAILABLE`, naming the embedding provider"
       ],
       "must_not_observe": [
        "an empty `results` array with `isError` not `true`",
        "a bare HTTP `500`"
       ]
      }
     },
     {
      "start_ref": "no_provider_door",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `hyb-bare`, call `hybrid_search` with the query `   `"
       ]
      },
      "end_state": {
       "must_observe": [
        "`isError` is not `true` and `totalResults` is `0`: a whitespace query answers without embedding"
       ],
       "must_not_observe": [
        "`ROLE_UNAVAILABLE`",
        "an empty error text"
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
   "description": "The query and the `Heliograph target` title and body share `0` words when compared.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-MEANING",
   "positive_example": "`signalling across long distances with reflected sunlight`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`search_fts` answers `totalResults` `0` when called with that query.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-MEANING",
   "positive_example": "the same query on `search_fts`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`hybrid_search`'s first row is `Heliograph target` inside 300 seconds when polled with that query and scope `documents`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-MEANING",
   "positive_example": "the same query with scope `documents`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`hybrid_search`'s first row is `Sourdough decoy` when called with the bread query.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-MEANING",
   "positive_example": "`bread fermentation using wild yeast`"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "A default-scope row's `title` reads `Heliograph target` when `hybrid_search` is called with `zqmeaning`.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE",
   "positive_example": "`zqmeaning` with no scope"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Rows hold 0 `documentId`, `rrf_score` and `passage_id` keys when the scope is the default.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE",
   "positive_example": "`zqmeaning` with no scope"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "A document-scope row has no `category` key when that column is empty.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE",
   "positive_example": "`zqmeaning` with scope `documents`"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "`isPublic` `true` answers `totalResults` `0` and still holds `facets` when no saved document is public.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE",
   "positive_example": "filter `isPublic` `true`"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "Filters with no scope answer code `INVALID_INPUT` when `hybrid_search` is called.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE",
   "positive_example": "filter status `draft` and no scope"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "`search` and `search_knowledge_base` answer the same row ids when called with the same query.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE",
   "positive_example": "`zqmeaning` on both aliases"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "The bare door answers code `ROLE_UNAVAILABLE` when `hyb-bare` calls `hybrid_search` with `heliograph`.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE",
   "positive_example": "`heliograph` on `no_provider_door`"
  },
  {
   "id": "TC-12",
   "type": "test_criterion",
   "description": "The bare door answers `totalResults` `0` with `isError` not `true` when the query is only spaces.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-hybrid-search.e2e.test.ts -t TOOL-003-SHAPE",
   "positive_example": "the query `   ` on `no_provider_door`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/tools/hybrid.ts (NEW)",
   "packages/archive/src/door/catalog.ts (MODIFY)",
   "packages/archive/src/door/endpoint.ts (MODIFY)",
   "packages/archive/tests/sprint-02/door-hybrid-search.e2e.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/src/embedding/** - EMB-002's; this task imports `embedQuery` and `queryVectors`",
   "packages/archive/migrations/** and packages/archive/wrangler.jsonc - EMB-001's",
   "packages/archive/src/door/tools/search.ts - DOOR-011's; `toFtsQuery` is imported",
   "packages/archive/tests/harness/** - shared helpers are used as they are",
   "packages/platform/** and packages/web/** - read as the pattern, never changed"
  ]
 },
 "exclusive_resources": [
  "port:archive-dev"
 ]
}
-->

## Handoff

```json
{
  "task": "TOOL-003",
  "commit_sha": "10a81ddb2b87fb0e6cd16c875b8004184813b895",
  "done": "Added `packages/archive/src/door/tools/hybrid.ts`, which serves `hybrid_search` by fusing the `passages_fts` lexical leg (through DOOR-011's `toFtsQuery`, bound as a parameter) with EMB-002's `embedQuery`/`queryVectors` meaning leg at 1/(60+rank) per leg, a missing leg scoring 0, each document or source keeping its best passage's score. `limit` defaults to 20 and caps at 100; each leg's pool is max(limit*5, 50) with the vector leg capped at 100. The default scope answers `_id` (the passage id), `title` from `documents.title`, `content` and `score`; the document scope adds `documentId`, `status`, `isPublic`, `updatedAt` and `category`/`researchType` when not null, plus archive-wide `facets` on every document-scope answer, with null columns omitted and no `passage_id`/`rrf_score` on the wire. A missing or failing provider is refused `ROLE_UNAVAILABLE` by name, a whitespace query answers `totalResults` 0 without embedding, and `filters` without `scope: \"documents\"` is refused `INVALID_INPUT`. `catalog.ts` gained optional `outputSchema` and `aliases` on a row; `endpoint.ts` passes the schema through the registration (so the SDK validates the answer and `tools/list` advertises it), registers `search` and `search_knowledge_base` from the same row and leaves them unlisted, and hands the Worker's optional `AI`/`VECTORIZE` bindings to the tool context. The new e2e file proves it on the real Workers AI model and the real Vectorize index: a query sharing 0 words with the saved heliograph document, for which `search_fts` answers 0, still ranks that document first, while the bread query ranks the sourdough decoy first; a second door booted with no wrangler environment has no provider at all and refuses by name.",
  "deviations": [
    "`updatedAt` falls back to `created_at` (`hybrid.ts` `selectPassageRowsSql`) because no door write sets `documents.updated_at`; the AC requires the key and a null must be omitted.",
    "`facets` is answered on document-scope answers only, matching the device's executor rather than a literal reading of the MUST's \"on every answer\".",
    "The candidate join is chunked at `MAX_BOUND_PARAMETERS = 90` ids per statement because D1 caps a statement's bound parameters; every candidate is still read, so the chunking costs round trips and never recall.",
    "The facet read (`SELECT_FACETS_SQL` and its bucketing) is restated in `hybrid.ts` rather than imported: `src/door/tools/list.ts` keeps both private and is another task's write scope.",
    "A stable tie-break on the group key is added after the score sort, so two equal scores never answer in a different order between two identical calls; the device's SQL leaves ties to the database.",
    "Evidence is written under the dispatch's evidence root, not the task file's `.tmp/TOOL-003/cycle-1/` path, which is outside `write_allowed`."
  ],
  "concerns": [
    "The MEANING case took 77s on one run and 197s on another: Vectorize's asynchronous write plus a 15s poll interval makes the duration vary a lot inside the 300s ceiling, so a slow account could approach the case timeout.",
    "`providerRefusal` maps any non-`ROLE_UNAVAILABLE` throw from the provider leg to `SEARCH_FAILED`; both `embedQuery` and `queryVectors` only throw `ROLE_UNAVAILABLE` today, so that branch is unexercised.",
    "The fixed dev port 8791 means two worktrees running this file at once collide; the harness refuses rather than killing a foreign process, so a concurrent run fails loudly instead of flaking."
  ],
  "findings": [
    "`CatalogRow` on trunk has no `outputSchema` field — TOOL-002's branch adds it but is not landed — so this task added the field itself; TOOL-002 will conflict on `catalog.ts` when it lands.",
    "`packages/archive/tests/sprint-01/door-search.test.ts:335` fails after this change (`hybrid_search stays absent`), exactly as the task NOTES predicted.",
    "`packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts` pins the seven-tool list and will fail against a deployed preview door once this row ships.",
    "`door-admission.test.ts` and `door-endpoint.test.ts` do NOT assert a tool count, contrary to the task NOTES' \"seven available tools and eight registrations become 50 and 59\" — they assert membership only, so they still pass.",
    "`documents.updated_at` is never written by `store_document`, so a document-scope row's `updatedAt` has no source but `created_at`.",
    "D1 caps a statement's bound parameters, so one `IN (…)` over the fused candidate set (up to ~600 ids) is not possible; the join must be chunked."
  ],
  "scope_impact": [
    {
      "target": "TOOL-003",
      "found": "Sprint 01 has landed, but the task file's write boundary was not refreshed as its NOTES promised, so `packages/archive/tests/sprint-01/door-search.test.ts:335` still asserts `hybrid_search` stays absent and `door018-reference-flow.e2e.test.ts:59-67` still pins the seven-tool list; both fail once this row lands.",
      "change": "Add `packages/archive/tests/sprint-01/door-search.test.ts` and `packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts` to WRITE-ALLOWED so this task can update the two assertions its own row invalidates."
    }
  ],
  "feedback": [
    "The AGENT INSTRUCTIONS name `.tmp/TOOL-003/cycle-1/` for evidence, which is outside `write_allowed`; the dispatch's evidence root is the right place and the task file should say so.",
    "The NOTES' claim that `door-admission.test.ts` asserts \"seven available tools and eight registrations\" is wrong on trunk — it asserts membership only, so only `door-search.test.ts` and `door018` actually break.",
    "AC-2's `must_observe` requires `updatedAt` on a document-scope row, but no door write sets `updated_at`; the contract should name the column it means (or say `created_at` is the fallback)."
  ]
}
```
