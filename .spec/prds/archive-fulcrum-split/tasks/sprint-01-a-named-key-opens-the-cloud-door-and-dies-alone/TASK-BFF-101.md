# BFF-101 — Pin the cockpit's search-row contract from the device's `hybrid_search` on the search-corpus world

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: B
> AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> Proposed By: trpc-planner
> POINTS: 2 · TYPE: FEATURE · PRIORITY: P2
> Status: ✅ Completed

Commit: 030821210a11538c08367efdd890a167d3f05e99

> PROPOSED-BY: trpc-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer

## BACKGROUND

**Problem.** The cockpit's search rows fail closed: a row without `category`, `score` or `updatedAt` turns the Library search into a bad-gateway error. BFF-001 cannot record the device's search rows, because the default seed writes no passages and document search returns zero rows there. **Why it matters.** Risk 7 asks for the pin before the archive's search handler is written, and the device it is recorded from retires at cutover. **Current.** After BFF-001 the hold script knows one world, and the fixtures hold no `hybrid_search` answer. **Desired.** A second world on the same hold script, one more test in the same lane, and one more recorded answer.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: add `--search-corpus` to the hold script: database `holocron_test_origin_contract`, the seed's `--search-corpus` flag, and `HOLO_DANGEROUS_ALLOW_PROD_DB=1` on the origin
- MUST: preflight the fleet before seeding: `GET http://127.0.0.1:4545/v1/models` lists an embed model, or the script fails closed with a message that names `fleet-start`
- MUST: add the test `BFF-101/search-pin` to `origin-contract.test.mjs`; it starts and ends its own `--search-corpus` hold
- MUST: record the first query's raw answer under the key `hybrid_search` in `origin-contract.fixtures.json` with `ORIGIN_CONTRACT_RECORD=1`
- NEVER: skip the test or substitute a vector when the fleet is down
- NEVER: seed the search corpus into `holocron_nonprod` or the shared `:5432` Postgres
- NEVER: change what the hold script does with no flag: its world, its printed line and its exit codes stay as BFF-001 left them
- NEVER: use the bare no-match query as the zero-row case: without the category filter the vector arm returns a full page
- STRICTLY: the three write_allowed paths only, each a MODIFY of a file BFF-001 created
- STRICTLY: the search-row table is a hand copy of `mapSearchRow` and `parseDeviceSearch` (`packages/web/server/device/mcp.ts` lines 367-435)

## SPECIFICATION

**Objective:** Record what the device answers for a document search, on a world that has embedded passages, and pin every search-row key the cockpit reads.

**Success state:** With the fleet up, the `BFF-101/search-pin` test passes: the known-hit query returns at least 1 row with every pinned key, the filtered no-match query returns 0 rows with `facets`, the table refuses a row without `category`, and the recorded `hybrid_search` answer passes the table.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **seeded_search_corpus_device** (cli): The hold script started with `--search-corpus`: a run-scoped private Postgres 18 cluster with database `holocron_test_origin_contract`, seeded by `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` through the local fleet's embed role, and the real Hono origin started with `HOLO_DANGEROUS_ALLOW_PROD_DB=1` under a run-scoped web key
  - seed self-report: documents 200, document_assets 6, nullEmbeddingCount 0
  - the document titled `Edge Inference Cost Curves` is in category `research`
  - GET http://127.0.0.1:4545/v1/models lists an embed model

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The device's hybrid_search rows on the search-corpus world pass the cockpit's search-row table

**GIVEN** the hold script started with `--search-corpus` (200 documents, 6 document assets, 0 null embeddings) and the fleet's embed role up  
**WHEN** the lane calls `hybrid_search` with scope `documents` for a known-hit query and for a filtered no-match query, edits one row of a copy, and reads the recorded fixture  
**THEN** the known-hit answer has `searchMethod` `hybrid`, at least 1 row, one row titled `Edge Inference Cost Curves`, and every row with all pinned keys and `category` `research`; the filtered no-match answer has 0 rows and still carries `facets`; the copy without `category` is refused naming `results[0].category`; and the recorded answer passes the table

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/contracts/origin-contract.test.mjs` |
| Test function | `BFF-101/search-pin` |
| Tier | `integration` |
| Verification service | real device stack on the search-corpus world: a run-scoped private Postgres 18 cluster seeded by `holo seed:e2e --reset --search-corpus --json`, the real Hono origin `/mcp`, and the local fleet's embed role at http://127.0.0.1:4545 |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-101/search-pin"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real device stack on the search-corpus world: a run-scoped private Postgres 18 cluster seeded by `holo seed:e2e --reset --search-corpus --json`, the real Hono origin `/mcp`, and the local fleet's embed role at http://127.0.0.1:4545
- **negative control** — would fail if:
  - the fleet's embed role is down and the lane substitutes a stub vector or skips the call (the query is never embedded)
  - the hold script seeds the default world, which writes no passages (empty `results` for every query)
  - the lane reads the committed fixture instead of calling the held origin (a static answer)
  - the table is a stub that accepts a row with `category` absent
- **evidence**: api_response, file_artifact, stdout (capture required: True)
  - example: `.tmp/BFF-101/search-pin.json` holding the raw `hybrid_search` answer and its per-row verdict
  - example: the hold script's first stdout line reporting `documents` 200
- **build proof**: anything that proves a real `hybrid_search` with scope `documents` was answered by the held device origin on a world with embedded passages, and that every key `mapSearchRow` and `parseDeviceSearch` read was checked for name and type
  - example: the hold script gains `--search-corpus`: database `holocron_test_origin_contract`, the seed's `--search-corpus` flag, `HOLO_DANGEROUS_ALLOW_PROD_DB=1` on the origin, and a fleet preflight that fails closed naming `fleet-start`
  - example: with no flag the hold script's world, printed line and exit codes are unchanged
- **case 1** — start `seeded_search_corpus_device` · actor: api_client
  - step: start `node packages/web/e2e/contracts/hold-device-stack.mjs --search-corpus` and read the `/mcp` URL and the key from its first stdout line
  - step: call `tools/call hybrid_search` with `{"query": "cost per token across providers", "limit": 20, "scope": "documents", "filters": {"category": "research"}}`
  - must_observe: `structuredContent.searchMethod` is `hybrid`, and `totalResults` equals the number of rows in `results` and is at least 1
  - must_observe: one row has `title` `Edge Inference Cost Curves`, and every row has `category` `research`
  - must_observe: every row carries `documentId` as a string, `title` as a string, `content` as a string, `score` as a finite number, `status` as a string, `isPublic` as a boolean and `updatedAt` as a string
  - must_observe: `facets` holds the three string arrays `category`, `researchType` and `status`
  - must_not_observe: an empty `results` array or `totalResults` 0
  - must_not_observe: a row with `category` `null` or absent
  - must_not_observe: rows carried only as JSON text in `content`, with `structuredContent` absent
- **case 2** — start `seeded_search_corpus_device` · actor: api_client
  - step: call `tools/call hybrid_search` with `{"query": "quarterly amphibian logistics", "limit": 20, "scope": "documents", "filters": {"category": "category-no-document-carries"}}`
  - must_observe: `results` is `[]`, `totalResults` is 0, `searchMethod` is `hybrid`, and `facets` still holds the three string arrays
  - must_not_observe: an answer with no facets block on the zero-row result
  - must_not_observe: an `isError` answer
- **case 3** — start `seeded_search_corpus_device` · actor: api_client
  - step: delete `category` from the first row of a copy of the live answer to the first query and run the table on the copy
  - must_observe: the table refuses the copy and its message names `results[0].category`
  - must_not_observe: an empty refusal message with no key name
- **case 4** — start `seeded_search_corpus_device` · actor: api_client
  - step: record once with `ORIGIN_CONTRACT_RECORD=1` set, which adds the raw answer to the first query to `packages/web/e2e/contracts/origin-contract.fixtures.json` under the key `hybrid_search`
  - step: run again without it: the lane reads that recorded answer and runs it through the same table
  - must_observe: the recorded `hybrid_search` answer holds at least 1 row and passes the table
  - must_not_observe: an empty `results` array in the recorded answer
  - must_not_observe: the run-scoped key or any `Authorization` value in the file

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `hybrid_search` returns at least 1 row when the query is `cost per token across providers` under scope `documents` with the category filter `research`. | AC-1 | happy_path | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-101/search-pin"` |
| TC-2 | Every returned row carries `category` `research` when the category filter is `research`. | AC-1 | happy_path | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-101/search-pin"` |
| TC-3 | `hybrid_search` returns `totalResults` 0 with `facets` present when the category filter names a category no document carries. | AC-1 | edge_case | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-101/search-pin"` |
| TC-4 | The table's refusal names `results[0].category` when `category` is deleted from the first row. | AC-1 | error_case | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-101/search-pin"` |
| TC-5 | The recorded `hybrid_search` answer passes the search-row table when the lane runs without `ORIGIN_CONTRACT_RECORD`. | AC-1 | happy_path | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-101/search-pin"` |

## READING LIST (canonical pattern first)

- `packages/web/server/device/mcp.ts` :367-435 - `mapSearchRow` and `parseDeviceSearch`: the search-row keys and types to pin; `category` must be a string
- `packages/platform/src/mcp/executor.ts` :1457-1523 - device `hybrid_search` with scope `documents`: the row keys it emits, `searchMethod` `hybrid`, and `facets`
- `packages/platform/src/search/rrf.ts` :264-290 - `rrfHybridDocumentSearch` embeds the query through the fleet before any SQL runs
- `packages/platform/src/db/seed-e2e.ts` :724-734 - the default seed writes no passages, so document search returns zero rows on the default world
- `packages/platform/src/db/seed-e2e.ts` :1086-1110 - `--search-corpus` guards: it refuses `holocron_nonprod` and fails closed when the fleet is down
- `packages/web/e2e/sprint-09/bff-009-search.test.mjs` :296-320 - the fleet preflight to copy: an embed model must be listed, else the lane names `fleet-start`
- `packages/web/e2e/sprint-09/bff-009-search.test.mjs` :461-531 - the database-name rule and the `seed:e2e --reset --search-corpus --json` command
- `packages/web/e2e/sprint-09/bff-009-search.test.mjs` :584-600 - the origin env on this world: `HOLO_DANGEROUS_ALLOW_PROD_DB=1`
- `packages/web/e2e/sprint-09/bff-009-search.test.mjs` :60-80 - the 200 and 6 self-report and the known-hit query this proof reuses
- `packages/web/e2e/sprint-09/bff-009-search.test.mjs` :864-888 - the only real zero-row answer: the query under a category no document carries; without that filter the vector arm returns a full page

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/e2e/contracts/origin-contract.test.mjs (MODIFY)
- packages/web/e2e/contracts/hold-device-stack.mjs (MODIFY)
- packages/web/e2e/contracts/origin-contract.fixtures.json (MODIFY)

**WRITE-PROHIBITED**

- packages/web/server/**
- packages/platform/**

## CAPABILITY CHAIN

- **touches**: CAP-CUT-01
- **provide**: the `hybrid_search` answer (scope `documents`) in `packages/web/e2e/contracts/origin-contract.fixtures.json`, with its search-row table
- **provide**: `hold-device-stack.mjs --search-corpus`: the 200-document world with embedded passages, held and released the same way as the default world
- **consume**: BFF-001's lane, table function, hold script and fixtures file
- **consume**: the local fleet's embed role at http://127.0.0.1:4545 (`qwen3-embedding`)
- **consume**: `holo seed:e2e --reset --search-corpus --json` (200 documents, 6 document assets, 0 null embeddings)
- **boundary_contract**: holocron-web to origin, search rows: the row id (`documentId`), `title`, `content`, `score`, `category`, `status`, `isPublic` and `updatedAt` keep their names and types, and `category` is always a string
- **boundary_contract**: the answer envelope: `results`, `totalResults`, `searchMethod` and `facets` are read from `structuredContent` only
- **boundary_contract**: with no flag the hold script's world, printed line and exit codes are unchanged: DOOR-001 and BFF-001 rely on them

## DESIGN / CODE PATTERN

- reference: SPRINT.md: no gate step calls `hybrid_search`, so this task is dark
- reference: .spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risk 7)
- reference: .spec/prds/archive-fulcrum-split/11-technical-requirements/07-ui-infrastructure.md (BFF surface change)
- ORDER: RED test first (it fails because the hold script has no search-corpus world yet), then the flag, then the search-row table, then record with `ORIGIN_CONTRACT_RECORD=1`, then GREEN without it.
- The corpus seed embeds every passage through the fleet. Give that boot a 600-second deadline, as bff-009 does.

**Pattern:** Add one world to the hold script and one test to the lane. The world is bff-009's: a fleet preflight, a `holocron_test_*` database, `seed:e2e --reset --search-corpus --json`, and `HOLO_DANGEROUS_ALLOW_PROD_DB=1` on the origin. The test reuses BFF-001's call helper and table function with a search-row table.

**Pattern source:** packages/web/e2e/sprint-09/bff-009-search.test.mjs:296-320, 461-531 and 584-600

**Anti-pattern:** storing one document through the door to get a hit (a door-stored document has no category, so its row fails the cockpit's check); the bare no-match query as the empty case; a second hold script.

## AGENT INSTRUCTIONS (TDD Flow)

Add the `BFF-101/search-pin` test FIRST and run its verify from the repository root with the fleet up: it must fail, because the hold script has no search-corpus world. Capture that RED under `.tmp/BFF-101/cycle-1/red/`. Then add `--search-corpus` to the hold script with the fleet preflight, add the search-row table, record the answer once with `ORIGIN_CONTRACT_RECORD=1`, commit it, and turn the test GREEN without it. Then re-run BFF-001's three proofs: they must still pass.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (test written first, before the search-corpus world exists) | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-101/search-pin"` | non-zero exit: the test fails because the hold script has no search-corpus world yet |
| AC-1 | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-101/search-pin"` | every selected test passes, 0 fail |
| default world unchanged | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/hold-releases"` | passes as before: the no-flag first line still reports 19 documents, and the exit codes are still 0 and 143 |
| BFF-001 pins unchanged | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/pins"` | every `BFF-001/pins` test still passes with the fixtures file holding one more key |
| lint (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error e2e/contracts/origin-contract.test.mjs e2e/contracts/hold-device-stack.mjs e2e/contracts/origin-contract.fixtures.json` | exit 0 |
| typecheck (web) | `pnpm --filter @holocron/web typecheck` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `trpc-planner` / implementer `trpc-implementer` / reviewer `trpc-reviewer`
- Rationale: Same lane and the same mapper family as BFF-001: `mapSearchRow` is the BFF's fail-closed search-row contract.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/BFF-101/cycle-N/`
- `.tmp/BFF-101/search-pin.json` from the GREEN run
- no stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- the answers came from a live `hybrid_search` on the held search-corpus origin with the fleet's embed role up; nothing is replayed
- the search-row table matches `mapSearchRow` and `parseDeviceSearch` key for key (`mcp.ts` 367-435)
- the negative controls fail the stated way: stop the fleet and the boot fails closed naming `fleet-start`; seed the default world and the known-hit query returns no row
- BFF-001's three proofs still pass on the same commit
- `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: BFF-001
- Blocks: none

## CODING STANDARDS

- packages/web/AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/TDD-METHODOLOGY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- DARK: no gate step calls `hybrid_search`. In this sprint the archive serves `search_fts` only, so no committed step can exercise the search-row pin. It is recorded now because the device origin it is recorded from retires at cutover.
- RECONCILE add: split from BFF-001. Search rows need the 200-document world and the fleet; inside BFF-001 that would put a fleet dependency on the wave-A task that unblocks DOOR-001.
- Precondition: the local fleet. It does not start itself; start it with `fleet-start`. Observed on 2026-10-13: the router at http://127.0.0.1:4545 listed `qwen3-embedding`.
- FUSION F7: this task depends on BFF-001, and the two are the only writers of the three files. DOOR-001 runs the hold script with no flag in the same wave and does not write it.
- FUSION, nextjs-planner: the `web-lint` commit hook rewrites the staged fixtures file with biome. The lane parses the file and never compares it by bytes or by hash.
- Later sprints point this test at the archive through BFF-001's target switch once the archive serves `hybrid_search`. This task proves the device side only.
- Evidence file: `.tmp/BFF-101/search-pin.json`. It holds no key.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "BFF-101",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "seeded_search_corpus_device": {
   "description": "The hold script started with `--search-corpus`: a run-scoped private Postgres 18 cluster with database `holocron_test_origin_contract`, seeded by `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` through the local fleet's embed role, and the real Hono origin started with `HOLO_DANGEROUS_ALLOW_PROD_DB=1` under a run-scoped web key",
   "seed_method": "cli",
   "records": [
    "seed self-report: documents 200, document_assets 6, nullEmbeddingCount 0",
    "the document titled `Edge Inference Cost Curves` is in category `research`",
    "GET http://127.0.0.1:4545/v1/models lists an embed model"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the hold script started with `--search-corpus` (200 documents, 6 document assets, 0 null embeddings) and the fleet's embed role up WHEN the lane calls `hybrid_search` with scope `documents` for a known-hit query and for a filtered no-match query, edits one row of a copy, and reads the recorded fixture THEN the known-hit answer has `searchMethod` `hybrid`, at least 1 row, one row titled `Edge Inference Cost Curves`, and every row with all pinned keys and `category` `research`; the filtered no-match answer has 0 rows and still carries `facets`; the copy without `category` is refused naming `results[0].category`; and the recorded answer passes the table",
   "flow_ref": null,
   "test_file": "packages/web/e2e/contracts/origin-contract.test.mjs",
   "test_function": "BFF-101/search-pin",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-101/search-pin\"",
   "test_tier": "integration",
   "verification_service": "real device stack on the search-corpus world: a run-scoped private Postgres 18 cluster seeded by `holo seed:e2e --reset --search-corpus --json`, the real Hono origin `/mcp`, and the local fleet's embed role at http://127.0.0.1:4545",
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real device stack on the search-corpus world: a run-scoped private Postgres 18 cluster seeded by `holo seed:e2e --reset --search-corpus --json`, the real Hono origin `/mcp`, and the local fleet's embed role at http://127.0.0.1:4545",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the fleet's embed role is down and the lane substitutes a stub vector or skips the call (the query is never embedded)",
      "the hold script seeds the default world, which writes no passages (empty `results` for every query)",
      "the lane reads the committed fixture instead of calling the held origin (a static answer)",
      "the table is a stub that accepts a row with `category` absent"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "file_artifact",
      "stdout"
     ],
     "examples": [
      "`.tmp/BFF-101/search-pin.json` holding the raw `hybrid_search` answer and its per-row verdict",
      "the hold script's first stdout line reporting `documents` 200"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a real `hybrid_search` with scope `documents` was answered by the held device origin on a world with embedded passages, and that every key `mapSearchRow` and `parseDeviceSearch` read was checked for name and type",
     "examples": [
      "the hold script gains `--search-corpus`: database `holocron_test_origin_contract`, the seed's `--search-corpus` flag, `HOLO_DANGEROUS_ALLOW_PROD_DB=1` on the origin, and a fleet preflight that fails closed naming `fleet-start`",
      "with no flag the hold script's world, printed line and exit codes are unchanged"
     ]
    },
    "cases": [
     {
      "start_ref": "seeded_search_corpus_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "start `node packages/web/e2e/contracts/hold-device-stack.mjs --search-corpus` and read the `/mcp` URL and the key from its first stdout line",
        "call `tools/call hybrid_search` with `{\"query\": \"cost per token across providers\", \"limit\": 20, \"scope\": \"documents\", \"filters\": {\"category\": \"research\"}}`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`structuredContent.searchMethod` is `hybrid`, and `totalResults` equals the number of rows in `results` and is at least 1",
        "one row has `title` `Edge Inference Cost Curves`, and every row has `category` `research`",
        "every row carries `documentId` as a string, `title` as a string, `content` as a string, `score` as a finite number, `status` as a string, `isPublic` as a boolean and `updatedAt` as a string",
        "`facets` holds the three string arrays `category`, `researchType` and `status`"
       ],
       "must_not_observe": [
        "an empty `results` array or `totalResults` 0",
        "a row with `category` `null` or absent",
        "rows carried only as JSON text in `content`, with `structuredContent` absent"
       ]
      }
     },
     {
      "start_ref": "seeded_search_corpus_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `tools/call hybrid_search` with `{\"query\": \"quarterly amphibian logistics\", \"limit\": 20, \"scope\": \"documents\", \"filters\": {\"category\": \"category-no-document-carries\"}}`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`results` is `[]`, `totalResults` is 0, `searchMethod` is `hybrid`, and `facets` still holds the three string arrays"
       ],
       "must_not_observe": [
        "an answer with no facets block on the zero-row result",
        "an `isError` answer"
       ]
      }
     },
     {
      "start_ref": "seeded_search_corpus_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "delete `category` from the first row of a copy of the live answer to the first query and run the table on the copy"
       ]
      },
      "end_state": {
       "must_observe": [
        "the table refuses the copy and its message names `results[0].category`"
       ],
       "must_not_observe": [
        "an empty refusal message with no key name"
       ]
      }
     },
     {
      "start_ref": "seeded_search_corpus_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "record once with `ORIGIN_CONTRACT_RECORD=1` set, which adds the raw answer to the first query to `packages/web/e2e/contracts/origin-contract.fixtures.json` under the key `hybrid_search`",
        "run again without it: the lane reads that recorded answer and runs it through the same table"
       ]
      },
      "end_state": {
       "must_observe": [
        "the recorded `hybrid_search` answer holds at least 1 row and passes the table"
       ],
       "must_not_observe": [
        "an empty `results` array in the recorded answer",
        "the run-scoped key or any `Authorization` value in the file"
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
   "description": "`hybrid_search` returns at least 1 row when the query is `cost per token across providers` under scope `documents` with the category filter `research`.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-101/search-pin\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Every returned row carries `category` `research` when the category filter is `research`.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-101/search-pin\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`hybrid_search` returns `totalResults` 0 with `facets` present when the category filter names a category no document carries.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-101/search-pin\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The table's refusal names `results[0].category` when `category` is deleted from the first row.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-101/search-pin\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The recorded `hybrid_search` answer passes the search-row table when the lane runs without `ORIGIN_CONTRACT_RECORD`.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-101/search-pin\""
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/web/e2e/contracts/origin-contract.test.mjs",
   "packages/web/e2e/contracts/hold-device-stack.mjs",
   "packages/web/e2e/contracts/origin-contract.fixtures.json"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "BFF-101",
  "commit_sha": "030821210a11538c08367efdd890a167d3f05e99",
  "done": "BFF-101 landed on the task branch: hold-device-stack.mjs gained --search-corpus (fleet preflight FIRST failing closed naming fleet-start, database holocron_test_origin_contract, seed:e2e --reset --search-corpus --json under a 600s deadline asserting documents 200/document_assets 6/nullEmbeddingCount 0, and HOLO_DANGEROUS_ALLOW_PROD_DB=1 on the origin; no-flag behavior byte-identical, proven by BFF-001/hold-releases still exiting 0 and 143 on the 19-document world); origin-contract.test.mjs gained BFF-101/search-pin, which starts and releases its own corpus hold and pins the search-row table as a hand copy of mapSearchRow/parseDeviceSearch (mcp.ts:367-435, structuredContent only, score a finite number, category a required string, researchType the one tolerated-absent key, facets required on every answer including the zero-row one) over the live known-hit query, the filtered no-match query, the category-deleted drift copy, and the recorded fixture; hybrid_search was recorded once with ORIGIN_CONTRACT_RECORD=1 from the live corpus origin (20 rows, searchMethod hybrid, Edge Inference Cost Curves b00000000012 first at score 0.0287, all rows category research) and passes the table on plain runs. RED captured first (documents 19 != 200), full lane 16/16 pass, biome and web typecheck clean.",
  "deviations": [],
  "concerns": [
    "The recorded hybrid_search fixture is corpus-world-specific: if the corpus seed content changes, the table/length assertions will refuse the stale fixture and the answer must be re-recorded with ORIGIN_CONTRACT_RECORD=1 (fail-loud, by design)",
    "hybrid_search rows carry NO researchType key (executor.ts omits it when undefined), so the cockpit's mapSearchRow fabricates null for it on every row; the pin marks it optional to mirror that tolerance exactly",
    "The fixtures file grew ~130KB (raw answer + its content-text mirror); the lane parses it, never compares by bytes"
  ],
  "findings": [
    "The corpus world's known-hit query returns a full 20-row page whose top row is Edge Inference Cost Curves (documentId b00000000012, score 0.0287) — the category=research SQL equality guarantees every row's category",
    "The filtered no-match query (quarterly amphibian logistics under category-no-document-carries) returns results [] with totalResults 0 AND the full facets block — facets are required on the zero-row answer, never dropped",
    "Corpus-world facets differ from the default world (adds digest/transcript categories, 3 researchType values, archived/draft/published statuses) — all string arrays, so the shape table is world-agnostic",
    "The RED run failed in the exact negative-control way: the un-flagged hold script seeded the default world (documents 19) and the corpus assertion refused it before any search call",
    "BFF-001/pins fixtures now judges 8/8 keys including hybrid_search on every default-world run, so the recorded search answer is re-validated even when only the BFF-001 lane is selected"
  ],
  "scope_impact": [
    {
      "target": "BFF-101",
      "found": "hold-device-stack.mjs booted only the default world; origin-contract.test.mjs had no search case; origin-contract.fixtures.json held seven answers and no hybrid_search",
      "change": "added the --search-corpus world with fleet preflight + holocron_test_origin_contract + HOLO_DANGEROUS_ALLOW_PROD_DB=1, the BFF-101/search-pin test with the search-row table and its own hold lifecycle, and the recorded hybrid_search answer under the eighth fixture key"
    }
  ],
  "feedback": [
    "Recording and verifying in the same test (read-modify-write of only the hybrid_search key) makes the record run safe under -t filtering and keeps the other seven fixture keys intact; other fixture-recording tasks may want the same pattern"
  ]
}
```
