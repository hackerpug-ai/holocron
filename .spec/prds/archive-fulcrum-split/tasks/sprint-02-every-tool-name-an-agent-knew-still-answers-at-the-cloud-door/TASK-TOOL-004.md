# TOOL-004 — `search_vector` queries a matching embedding space and refuses any other by name

> Sprint: [`sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`](./SPRINT.md) · Sequence: 2 · Wave: C
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P1
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** The device's `search_vector` searches any raw vector with no provenance, so a same-length vector from another model silently returns wrong neighbours.

**Why it matters.** 04-api-design.md makes this the one documented exception to address-and-key-only migration: a matching space is queried, and anything else is refused by name. Gate steps 20 to 23 read it.

**Current.** `packages/platform/src/mcp/executor.ts` lines 1267-1280 take `embedding` and `limit`. EMB-002 provides `EMBEDDING_SPACE_ID`, `EMBEDDING_DIMENSIONS` and `queryVectors`.

**Desired.** Only a declared, matching space reaches the index. Each refusal names why, on a door with or without a binding. Rows keep the device's per-passage shape, including the situating header as `title`.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Declare `embeddingSpaceId` optional in Zod, enforce it in the handler and say in its description that it is required: if Zod required it, the SDK would answer `Input validation error` before the handler runs.
- MUST: Check the space before the dimension. An absent or foreign id answers `EMBEDDING_SPACE_MISMATCH` naming the live space `cf-bge-large-en-v1.5`, and a foreign id is named too. A wrong length answers `EMBEDDING_DIMENSION_MISMATCH` naming both lengths.
- MUST: Answer one row per passage: `_id` the passage id, `title` built as `Document: <title> | Passage i/n` from `documents.title` and the passage's position, `content` the passage text, `score` the Vectorize cosine score. `limit` defaults to 20 and caps at 100.
- MUST: Answer `isError` true with code `ROLE_UNAVAILABLE` when `queryVectors` throws that code.
- NEVER: Query Vectorize for a refused call.
- NEVER: Read the stored `situating_header` for `title`: a title-only update would leave it stale, and building it at read time needs no `revision` bump.
- NEVER: Accept a same-length vector because its length matches: dimension alone is not identity.
- STRICTLY: `scope` is `archive:read` and `readOnlyHint` is `true`.
- STRICTLY: `vector_world` selects `preview` with `process.env.CLOUDFLARE_ENV`. `vector_bare_door` deletes that variable before `startDoor()`, so a refusal is proven to run on a door with no binding.
- STRICTLY: Read the real stored vector with `wrangler vectorize get-vectors`. No recorded vector stands in for it.

## SPECIFICATION

**Objective:** Serve `search_vector` so that it queries a matching embedding space and refuses an absent or foreign space, or a wrong length, by name.

**Success state:** `TOOL-004-SPACE` passes: an absent id and `qwen3-embedding-1024` answer `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5`; 3 numbers answer `EMBEDDING_DIMENSION_MISMATCH` naming `1024` and `3`; the stored vector returns its own passage first with `title` `Document: Vector target | Passage 1/1` and `score` above `0.99`; the bare door refuses the same way and answers `ROLE_UNAVAILABLE` for a call it would otherwise run.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **vector_world** (cli): The test sets `process.env.CLOUDFLARE_ENV = 'preview'`, then starts a fresh archive with `startDoor()`. `vec-agent` (archive:read,archive:write,share:manage,research:request) and `vec-reader` (archive:read) are issued with the real CLI. `vec-agent` saves `Vector target` with content `The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqvector.` through `store_document`, and the test waits until `hybrid_search` finds it, at most 5 minutes.
  - 2 `client_keys` rows
  - `documents`: 1 row, `Vector target`
- **vector_bare_door** (cli): A fresh archive from `startDoor()` with no wrangler environment selected, so the Worker has no AI or Vectorize binding. `vec-bare` (archive:read) is issued with the real CLI.
  - 1 `client_keys` row: `vec-bare`
  - `documents` holds 0 rows

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Only a matching space reaches the index, and each refusal names why [PRIMARY]

**GIVEN** a fresh door on the preview bindings with `Vector target` saved and findable, and a second door with no wrangler environment selected  
**WHEN** `vec-reader` calls `search_vector` with no space, a foreign space and a wrong length, then with the passage's stored vector; `vec-bare` repeats the refusals and a full call on the bare door  
**THEN** the refusals read `EMBEDDING_SPACE_MISMATCH` and `EMBEDDING_DIMENSION_MISMATCH` with their names and lengths; the stored vector returns that passage first with `title` `Document: Vector target | Passage 1/1` and `score` above `0.99`; the bare door refuses the same way and answers `ROLE_UNAVAILABLE` for the full call

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts` |
| Test function | `TOOL-004-SPACE` |
| Tier | `e2e` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| Positive example | the stored vector of a saved passage with the live `embeddingSpaceId` returns that passage first |
| RED input | on base `search_vector` answers `Tool search_vector not found`; on the device a raw vector with no space id is searched |

SCENARIO_SUMMARY: A read-only key sends absent, foreign, wrong-length and real vectors, reading each named refusal and then the saved passage ranked first.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | An absent `embeddingSpaceId` answers code `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5` when `vec-reader` calls. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| TC-2 | A foreign id answers code `EMBEDDING_SPACE_MISMATCH` naming `qwen3-embedding-1024` when the vector has 1024 numbers. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| TC-3 | A wrong length answers code `EMBEDDING_DIMENSION_MISMATCH` naming `1024` and `3` when the space matches. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| TC-4 | The first row's `_id` is the passage id and its `score` is above `0.99` when the passage's stored vector is sent. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| TC-5 | The first row's `title` reads `Document: Vector target | Passage 1/1` when the passage's stored vector is sent. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| TC-6 | `totalResults` equals the number of rows when limit is `3`. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| TC-7 | The bare door answers code `EMBEDDING_SPACE_MISMATCH` when `vec-bare` sends no space. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |
| TC-8 | The bare door answers code `ROLE_UNAVAILABLE` when `vec-bare` sends 1024 numbers with the live space. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` |

## READING LIST (canonical pattern first)

- packages/platform/src/mcp/executor.ts :1267-1280 — row keys: `_id` passage id, `title` situating header, `content` text, `score` is cosine similarity
- packages/platform/src/tools/schemas/search.ts :16-21 — today's input: `embedding` and `limit`, no space id
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :79-82 — the documented exception and the two codes
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md :66-76 — a caller that changes only address and key is refused by name
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :50-56 — dimension alone is not identity
- .spec/prds/archive-fulcrum-split/remediation-ledger.md :53 — CHG-013
- packages/platform/src/inference/chunk.ts :52-63 — the exact header format

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/vector.ts (NEW)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/src/embedding/** - EMB-002's; this task imports from it
- packages/archive/migrations/** and packages/archive/wrangler.jsonc - EMB-001's
- packages/archive/src/door/endpoint.ts - the row is registered by the existing loop
- packages/archive/tests/harness/** - shared helpers are used as they are
- packages/platform/** and packages/web/** - read as the pattern, never changed

## CAPABILITY CHAIN

- **touches**: CAP-EMBD-01
- **prd**: UC-RETR-02, CHG-013, CAP-EMBD-01
- **provide**: `search_vector` with `embeddingSpaceId`: declared optional in Zod and enforced by the handler, so a missing id gets `EMBEDDING_SPACE_MISMATCH` instead of the SDK's generic validation error; its description says it is required
- **provide**: `EMBEDDING_SPACE_MISMATCH` naming the live space, and `EMBEDDING_DIMENSION_MISMATCH` naming both lengths
- **provide**: rows per passage, not grouped: `_id` the passage id, `title` the device's situating header `Document: <title> | Passage i/n`, built at read time from `documents.title` and the passage's position so a title-only update keeps it right without touching `revision`, `content` the passage text, `score` the Vectorize cosine score; limit defaults to 20 and caps at 100
- **consume**: `EMBEDDING_SPACE_ID` and `EMBEDDING_DIMENSIONS` from `src/embedding/space.ts` and `queryVectors(env, vector, { topK })` from `src/embedding/query.ts` (EMB-002); hits are passage ids and scores, joined to D1 here
- **consume**: `startDoor()`, `connectClient()` (DOOR-016); `holo()`, `d1Rows()` (CLI-102)
- **boundary_contract**: the space is checked before the dimension
- **boundary_contract**: a refused call makes no Vectorize query
- **boundary_contract**: read-only: `archive:read` is enough and `readOnlyHint` is `true`

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Breaking changes)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Embedding identity)

**Interaction notes**

- POSITION: `passages` has an `ordinal` column from migration 0001. `i` is `ordinal + 1`, and `n` is the count of that document's passages.
- ARRAY ARGUMENTS: Inspector 2.2.0 carries a 1024-number array through `--tool-arg`. I ran it on a scratch SDK 1.30.0 server in both Python's list form and `json.dumps` of floats, and the server saw length 1024, all numbers. Gate steps 21 and 23 keep `door`.
- `get-vectors` takes ids and no namespace. I could not run it against a namespaced vector at planning time, because the index did not exist. If it returns nothing for a namespaced id, stop and report it as a blocker: this proof and gate step 11 both read that command.
- WAIT: the fixture waits until `hybrid_search` finds the document, for at most 5 minutes, so the vector exists before the proof reads it. If TOOL-003 has not landed, poll the job row through `d1Rows()` instead.

**Pattern:**

```ts
const parsed = input as SearchVectorInput;
if (parsed.embeddingSpaceId !== EMBEDDING_SPACE_ID) return toolFailure(refusal('EMBEDDING_SPACE_MISMATCH', spaceMessage(parsed.embeddingSpaceId), spaceAction));
if (parsed.embedding.length !== EMBEDDING_DIMENSIONS) return toolFailure(refusal('EMBEDDING_DIMENSION_MISMATCH', dimensionMessage(parsed.embedding.length), dimensionAction));
const hits = await queryVectors(env, parsed.embedding, { topK: Math.min(parsed.limit ?? 20, 100) });
```

**Pattern source:** packages/platform/src/mcp/executor.ts:1267-1280; packages/platform/src/inference/chunk.ts:52-63

**Anti-pattern:** A required `embeddingSpaceId` in Zod; a dimension check before the space check; a same-length vector accepted on its length; a `title` read from the stored header.

## AGENT INSTRUCTIONS (TDD Flow)

Read `space.ts` and `query.ts` as EMB-002 left them. Write `door-search-vector.e2e.test.ts` first and run the verify command: it fails because `search_vector` answers `Tool search_vector not found`. Save the RED output under `.tmp/TOOL-004/cycle-1/red/`, then write the handler and the row and turn it GREEN, saving under `.tmp/TOOL-004/cycle-1/green/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` | exit 0 | the stored vector of a saved passage with the live `embeddingSpaceId` returns that passage first |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/tools/vector.ts packages/archive/src/door/catalog.ts packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/archive` imports nothing from `packages/platform` or `packages/web` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: `search_vector`'s input change and its named refusals are tool-surface behaviour, and the space id it checks comes from EMB-002's module.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/TOOL-004/cycle-N/`
- the GREEN log holds each refusal and the matching row, and holds no key
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- `TOOL-004-SPACE` ran on the real index with a vector the real provider produced
- Each refusal also answered on the door with no binding, so it runs before any index call
- `title` is built at read time, so a title-only update keeps it right
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** EMB-002 (EMBEDDING_SPACE_ID and queryVectors this handler imports from src/embedding)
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

ONE PROOF: EMB-003 was withdrawn in the fusion round. This record folds in its refusal on a door with no binding and its check that `totalResults` equals the row count.

FLOWS LEFT FOR LATER: the production-side proofs of this behaviour belong to Sprint 08.

Sprint 01 tests this task changes (this task's write boundary gains them when Sprint 01 has landed and the task file is refreshed):

- DOOR-018 `tests/sprint-01/door018-reference-flow.e2e.test.ts` `DOOR-018-REFERENCE-FLOW`: `tools/list` names exactly 7 tools becomes 50 names.
- DOOR-006 `tests/sprint-01/door-admission.test.ts` `DOOR-006-RESERVED-REFUSAL`: seven available tools and eight registrations become 50 and 59.
- DOOR-014 `door-deliver.test.ts`: the catalog holds seven tools, if the test asserts that count.
- DOOR-011 `door-search.test.ts` and its check `grep -c -e hybrid_search -e search_vector packages/archive/src/door/catalog.ts` prints 0: both stop being true when this row lands.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "TOOL-004",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "vector_world": {
   "description": "The test sets `process.env.CLOUDFLARE_ENV = 'preview'`, then starts a fresh archive with `startDoor()`. `vec-agent` (archive:read,archive:write,share:manage,research:request) and `vec-reader` (archive:read) are issued with the real CLI. `vec-agent` saves `Vector target` with content `The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqvector.` through `store_document`, and the test waits until `hybrid_search` finds it, at most 5 minutes.",
   "seed_method": "cli",
   "records": [
    "2 `client_keys` rows",
    "`documents`: 1 row, `Vector target`"
   ]
  },
  "vector_bare_door": {
   "description": "A fresh archive from `startDoor()` with no wrangler environment selected, so the Worker has no AI or Vectorize binding. `vec-bare` (archive:read) is issued with the real CLI.",
   "seed_method": "cli",
   "records": [
    "1 `client_keys` row: `vec-bare`",
    "`documents` holds 0 rows"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a fresh door on the preview bindings with `Vector target` saved and findable, and a second door with no wrangler environment selected WHEN `vec-reader` calls `search_vector` with no space, a foreign space and a wrong length, then with the passage's stored vector; `vec-bare` repeats the refusals and a full call on the bare door THEN the refusals read `EMBEDDING_SPACE_MISMATCH` and `EMBEDDING_DIMENSION_MISMATCH` with their names and lengths; the stored vector returns that passage first with `title` `Document: Vector target | Passage 1/1` and `score` above `0.99`; the bare door refuses the same way and answers `ROLE_UNAVAILABLE` for the full call",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts",
   "test_function": "TOOL-004-SPACE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "the stored vector of a saved passage with the live `embeddingSpaceId` returns that passage first",
   "red_input": "on base `search_vector` answers `Tool search_vector not found`; on the device a raw vector with no space id is searched",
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
      "the space check is absent, so a same-length foreign vector is searched",
      "`embeddingSpaceId` is required in Zod, so a missing id reads `Input validation error` instead of the named refusal",
      "the handler is a stub that refuses everything, so the matching call finds nothing",
      "a refusal is checked after the index call, so the door with no binding answers `ROLE_UNAVAILABLE` for a foreign space",
      "the row's `title` is left out because no sample pins it, so an agent reading `search_vector` loses the document name it gets today"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout"
     ],
     "examples": [
      "each refusal's `{code, message, action}`",
      "the first row of the matching call"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves only a declared, matching embedding space reaches the index and that each refusal names why",
     "examples": [
      "a handler that checks the space, then the length, then calls `queryVectors` and joins D1"
     ]
    },
    "cases": [
     {
      "start_ref": "vector_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `vec-reader`, call `search_vector` with `{\"embedding\":[0.1,0.2,0.3]}` and no `embeddingSpaceId`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`isError` is `true` and code is `EMBEDDING_SPACE_MISMATCH`, and `message` names `cf-bge-large-en-v1.5`"
       ],
       "must_not_observe": [
        "`Input validation error`",
        "an empty `results` array"
       ]
      }
     },
     {
      "start_ref": "vector_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `search_vector` with 1024 numbers and `embeddingSpaceId` `qwen3-embedding-1024`"
       ]
      },
      "end_state": {
       "must_observe": [
        "code is `EMBEDDING_SPACE_MISMATCH`, and `message` names `qwen3-embedding-1024` and `cf-bge-large-en-v1.5`"
       ],
       "must_not_observe": [
        "a `results` key",
        "an empty `message`"
       ]
      }
     },
     {
      "start_ref": "vector_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `search_vector` with `{\"embedding\":[0.1,0.2,0.3]}` and `embeddingSpaceId` `cf-bge-large-en-v1.5`"
       ]
      },
      "end_state": {
       "must_observe": [
        "code is `EMBEDDING_DIMENSION_MISMATCH`, and `message` names `1024` and `3`"
       ],
       "must_not_observe": [
        "a `results` key",
        "an empty `message`"
       ]
      }
     },
     {
      "start_ref": "vector_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "read the passage id with `d1Rows()`, then its stored values with `wrangler vectorize get-vectors`",
        "call `search_vector` with those values, `embeddingSpaceId` `cf-bge-large-en-v1.5` and limit 3"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first row's `_id` is that passage id, its `title` reads `Document: Vector target | Passage 1/1`, and its `content` holds `Cape Sorrel`",
        "its `score` is above `0.99`, and `totalResults` equals the number of rows, at least `1` and at most `3`"
       ],
       "must_not_observe": [
        "`totalResults` `0`",
        "a row with no `title`",
        "an empty `results` array"
       ]
      }
     },
     {
      "start_ref": "vector_bare_door",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `vec-bare`, call `search_vector` with `{\"embedding\":[0.1,0.2,0.3]}` and no `embeddingSpaceId`",
        "call `search_vector` with 3 numbers and `embeddingSpaceId` `cf-bge-large-en-v1.5`",
        "call `search_vector` with 1024 numbers and `embeddingSpaceId` `cf-bge-large-en-v1.5`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first answers code `EMBEDDING_SPACE_MISMATCH` and the second code `EMBEDDING_DIMENSION_MISMATCH`: both refuse before any binding is touched, on a door that has none",
        "the third answers code `ROLE_UNAVAILABLE`"
       ],
       "must_not_observe": [
        "a bare HTTP `500`",
        "an empty error text"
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
   "description": "An absent `embeddingSpaceId` answers code `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5` when `vec-reader` calls.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "`{\"embedding\":[0.1,0.2,0.3]}`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "A foreign id answers code `EMBEDDING_SPACE_MISMATCH` naming `qwen3-embedding-1024` when the vector has 1024 numbers.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "1024 numbers with `qwen3-embedding-1024`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "A wrong length answers code `EMBEDDING_DIMENSION_MISMATCH` naming `1024` and `3` when the space matches.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "3 numbers with `cf-bge-large-en-v1.5`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The first row's `_id` is the passage id and its `score` is above `0.99` when the passage's stored vector is sent.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "the values from `wrangler vectorize get-vectors`"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The first row's `title` reads `Document: Vector target | Passage 1/1` when the passage's stored vector is sent.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "the same call"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "`totalResults` equals the number of rows when limit is `3`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "limit `3`"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The bare door answers code `EMBEDDING_SPACE_MISMATCH` when `vec-bare` sends no space.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "`vector_bare_door`"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The bare door answers code `ROLE_UNAVAILABLE` when `vec-bare` sends 1024 numbers with the live space.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "positive_example": "`vector_bare_door`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/tools/vector.ts (NEW)",
   "packages/archive/src/door/catalog.ts (MODIFY)",
   "packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/src/embedding/** - EMB-002's; this task imports from it",
   "packages/archive/migrations/** and packages/archive/wrangler.jsonc - EMB-001's",
   "packages/archive/src/door/endpoint.ts - the row is registered by the existing loop",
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
  "task": "TOOL-004",
  "commit_sha": "518078b80c8d1b30818957bab7aaac4436167c5a",
  "done": "TOOL-004 is done and re-verified against the real services rather than trusted from the earlier attempt's commit (`cf7a95337`). The committed handler (`packages/archive/src/door/tools/vector.ts`) keeps `search_vector`'s pre-split name and `embedding`/`limit` shape, declares `embeddingSpaceId` optional in Zod while requiring it in the handler and saying so in the description, checks the space before the dimension, and refuses by name (`EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5` and the foreign id; `EMBEDDING_DIMENSION_MISMATCH` naming `1024` and the sent length) without ever touching Vectorize; a matching vector goes to `queryVectors`, joins D1 per passage, and builds each `title` at read time as `Document: <title> | Passage i/n`; an absent provider answers `ROLE_UNAVAILABLE`, never a bare 500. The catalog row is `archive:read` with `readOnlyHint: true`. I ran the task's own e2e proof (`TOOL-004-SPACE`) on the real preview stack — local D1 on a run-scoped `--persist-to`, client rows from the real `holo clients` CLI, real Workers AI bge-large-en-v1.5, real Vectorize — and it passes: the passage's stored vector, read back with `wrangler vectorize get-vectors`, returns that passage first at score 0.99999917 with `Document: Vector target | Passage 1/1`; the bare door (no `CLOUDFLARE_ENV`, no AI/Vectorize binding) answers both refusals identically and `ROLE_UNAVAILABLE` for a full call. My only code change is in the test file: `refusalOf()` now names the case where the door does not serve the tool at all, so the RED reads `MCP error -32602: Tool search_vector not found` instead of a bare `SyntaxError: Unexpected token 'M'`.",
  "deviations": [
    "RED was captured late, as the dispatch anticipated: `cf7a95337` already made every requirement green, so the RED comes from a scratch tree materialised with `git archive b13db5ddb | tar -x -C \"$D\"` plus this task's test file, and not from the working tree. No working code was broken to obtain it.",
    "The RED base is `b13db5ddb` (branch parent) rather than the dispatch's `4bf11d1cd`: `4bf11d1cd` has no `hybrid_search`, so the fixture's readiness poll could never reach the `search_vector` call the task's red_input describes.",
    "I moved the earlier attempt's evidence files to `*.prior-attempt.*` inside `implementer-cycle-1/` because that stale green described the pre-edit tree; no other cycle directory was touched."
  ],
  "concerns": [
    "Unexplained: at 09:37:32 the test file was reverted to HEAD's content while the green run started, after my first edit to it. I re-applied the edit, watched it persist through a 3 s check and a full 119 s green run, and committed immediately. If some external cleaner reverts uncommitted work on this worktree, later edits without an immediate commit are at risk.",
    "Every run writes real vectors into the shared preview Vectorize index under a freshly minted per-database namespace, so the index accumulates rows across runs; nothing prunes them, and only the namespace keeps them out of a given door's answers.",
    "The `title` is built from `documents.title` and a live `COUNT(*)` of the document's passages — correct for a title-only update, but a document whose passages are re-chunked while a caller reads could see `n` change between two calls."
  ],
  "findings": [
    "The planner's open question about `wrangler vectorize get-vectors` and namespaced ids is answered: it returns the vector for a namespaced id, with its `namespace` and `metadata.embeddingSpaceId` intact (green log line `[TOOL-004-SPACE] the stored vector {\"id\":\"705d06bc-…\",\"namespace\":\"ns-7e0b34e5-…\",\"dimensions\":1024,…}`). Gate steps 11, 21 and 23 can rely on it.",
    "`tests/sprint-01/door-search.test.ts:336` asserts `search_vector stays absent`, which this row falsifies — expected by the task file, and outside my write boundary, so it still fails. It already failed at line 335 on TOOL-003's `hybrid_search` row.",
    "The task file's AGENT INSTRUCTIONS tell the implementer to save logs under `.tmp/TOOL-004/cycle-1/…` inside the worktree, which contradicts the dispatch rule (and the scope gate) that evidence is never committed and lives outside the worktree. The dispatch rule won."
  ],
  "scope_impact": [
    {
      "target": "TOOL-004",
      "found": "The earlier attempt left its full implementation committed but never reported, and its only RED capture died as `SyntaxError: Unexpected token 'M'` without naming the missing tool.",
      "change": "Re-verified `vector.ts` and the `catalog.ts` row end to end against the real preview stack (no source change to either), and changed only `tests/sprint-02/door-search-vector.e2e.test.ts` so an absent tool is reported as `MCP error -32602: Tool search_vector not found`. Nothing outside the three WRITE-ALLOWED paths was touched."
    }
  ],
  "feedback": [
    "The dispatch's literal RED base `4bf11d1cd548b8f6515cfb5e4fefa8066e49b323` predates TOOL-003, so the fixture (`hybrid_search` readiness poll) cannot run there; the next cycle of this task should name the branch parent as the start state.",
    "AGENT INSTRUCTIONS and EVIDENCE GATES in the task file still name `.tmp/TOOL-004/cycle-N/`; they should point at the harness's out-of-worktree evidence root to remove the contradiction.",
    "The task file maps nine ids to one test function and one verify command, which forces either nine duplicate receipts or one receipt claimed nine times; a note saying which is expected would remove the ambiguity."
  ]
}
```
