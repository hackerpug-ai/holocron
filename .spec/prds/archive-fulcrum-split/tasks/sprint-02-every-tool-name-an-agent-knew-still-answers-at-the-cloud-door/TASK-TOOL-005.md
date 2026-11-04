# TOOL-005 — `deep_research` and `quick_research` leave a request at the archive and `deep_research_result` reads it back

> Sprint: [`sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`](./SPRINT.md) · Sequence: 2 · Wave: B
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P1
> Status: ✅ Completed

Commit: d81d211bf8f9ebfb4a24f4c7fc61bafe076633f2
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** `deep_research`, `quick_research` and `deep_research_result` do not exist at the door, so an agent cannot leave a research request at the archive.

**Why it matters.** These names survive the split with the same shapes, and T-RETR-004 fails if they disappear. Gate steps 30 to 33 read them. Sprint 13 and Sprint 16 build the hive's side on the same rows.

**Current.** The device starts an in-process workflow at `packages/platform/src/mcp/executor.ts` lines 472-499 and reads a session snapshot at lines 500-668. `research_requests` arrives with EMB-001's migration 0003.

**Desired.** Each kickoff stores a request and answers at once in the device's shape plus `hiveLastSeen`. `deep_research_result` reads it back. A repeat returns the same session, and no workflow runs in the Worker.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Register the three tools as catalog rows, each scoped `research:request`, with the device's input schemas and output schemas plus optional `hiveLastSeen`. `readOnlyHint` is `false` on the two kickoffs and `true` on `deep_research_result`.
- MUST: Resolve `mode` as the device does: a trimmed topic under 40 characters with no focus is `quick`, otherwise `depth`; an explicit mode wins. `mode` is never `auto` on the wire.
- MUST: Use the device's numbers: `maxRounds` quick 1, breadth 5, depth 3, cap 20; `estimatedMs` quick 180000, breadth rounds x 45000, depth rounds x 40000; `pollAfterMs` quick 500, otherwise 1500.
- MUST: Answer the same `sessionId` and `existing` true for the same mode, lowercased trimmed topic and conversationId while the first request is not terminal.
- MUST: Store topic, mode, maxRounds, focus, onBudgetExhausted and conversationId on the row, because the hive that reads them arrives later.
- MUST: Export `researchResultState(status, mode)`: `terminal` is true for delivered, cancelled and failed, and `gate` is always emitted.
- MUST: Answer a blank topic with code `INVALID_ARGUMENT` and add no row: the schema's `min(1)` lets three spaces through.
- NEVER: Start a workflow, a queue message or an outbound call from these handlers: the request waits for the hive.
- NEVER: Omit `gate` because the schema marks it optional: agents read it, and a schema diff alone would not catch its loss.
- NEVER: Report a status the row does not hold. `hiveLastSeen` is `null` until a later sprint adds check-ins, because no hive can report yet.
- STRICTLY: UNIT_TEST_JUSTIFIED: `TOOL-005-RESULT-STATE` is a pure table of the six request statuses with zero I/O, because no real entrypoint can create a delivered, failed or claimed request until the hive tools of later sprints; queued and cancelled are also proven live.
- STRICTLY: Never write a `research_requests` row by SQL in a test. Read it only through `d1Rows()` with a `SELECT`.
- STRICTLY: `waitMs` is a plain sleep before one read, capped at 60000. Agents really send it.
- STRICTLY: The test sets `process.env.CLOUDFLARE_ENV = 'preview'` before `startDoor()`, so the door has no `DOOR_MODE`.

## SPECIFICATION

**Objective:** Let an agent leave a research request at the archive through `deep_research` or `quick_research` and read it back through `deep_research_result`, in the pre-split shape, with no workflow started in the Worker.

**Success state:** `TOOL-005-QUEUE-READ` passes: `deep_research` answers a uuid `sessionId`, `status` `queued`, `mode` `depth`, `pollAfterMs` `1500`, `estimatedMs` `120000` and `hiveLastSeen` `null`; a repeat answers the same `sessionId` and `existing` `true`; a blank topic answers `INVALID_ARGUMENT` and adds `0` rows. `TOOL-005-RESULT-STATE` passes for all six statuses.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **research_world** (cli): The test sets `process.env.CLOUDFLARE_ENV = 'preview'`, then starts a fresh archive with `startDoor()`. `rsch-agent` (archive:read,archive:write,share:manage,research:request) and `rsch-reader` (archive:read) are issued with the real CLI. No hive exists in this sprint.
  - 2 `client_keys` rows
  - `research_requests` holds 0 rows
- **six_statuses** (cli): The six `research_requests` statuses passed to the pure function.
  - queued, claimed, cancel_requested, delivered, cancelled, failed

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A research request is stored and read back in the pre-split shape [PRIMARY]

**GIVEN** a fresh door on the preview bindings, with `rsch-agent` and `rsch-reader` issued by the real CLI and no hive  
**WHEN** `rsch-agent` calls `deep_research`, `quick_research` and `deep_research_result`, repeats a topic, sends explicit options and a blank topic; `rsch-reader` tries `deep_research`  
**THEN** `deep_research` answers `status` `queued`, `mode` `depth`, `pollAfterMs` `1500`, `estimatedMs` `120000`, `hiveLastSeen` `null`; `research_requests` holds that row; a repeat answers the same `sessionId` and `existing` `true`; the reader reads `KEY_SCOPE_MISSING` naming `research:request`; a blank topic reads `INVALID_ARGUMENT` and adds `0` rows

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-research-request.test.ts` |
| Test function | `TOOL-005-QUEUE-READ` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `null` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ` |
| Positive example | `deep_research` with a 40-character topic answers `status` `queued`, and `deep_research_result` with that `sessionId` reads the same request |
| RED input | on base `deep_research` answers `Tool deep_research not found` |

SCENARIO_SUMMARY: An agent with `research:request` leaves a request on a door with no hive, and reads back a queued request in the device's shape, with one row per open topic.

### AC-2 — Delivered, cancelled and failed end the poll

**GIVEN** the six `research_requests` statuses  
**WHEN** `researchResultState` is called for each status in modes `quick` and `depth`  
**THEN** delivered, cancelled and failed answer `terminal` `true` and `nextPollAfterMs` `0`; the other three answer `terminal` `false` and `500` or `1500`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-research-request.test.ts` |
| Test function | `TOOL-005-RESULT-STATE` |
| Tier | `unit` |
| Verification service | the pure function researchResultState |
| Surface policy | `null` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-RESULT-STATE` |
| Positive example | `researchResultState('delivered', 'depth')` answers `terminal` `true` and `nextPollAfterMs` `0` |
| RED input | the device's terminal list (completed, failed, cancelled), which answers `terminal` `false` for `delivered` |

SCENARIO_SUMMARY: A pure table maps each of the six statuses to its `terminal` flag, poll delay and reason, so agents that poll until terminal stop on `delivered`.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `deep_research` answers `status` `queued` and `hiveLastSeen` `null` when `rsch-agent` sends a topic of 40 characters or more. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ` |
| TC-2 | `research_requests` holds `1` row with that topic when `deep_research` has answered. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ` |
| TC-3 | `deep_research_result` answers `gate.reasonCode` `in_progress` when the request is queued. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ` |
| TC-4 | A repeat answers the same `sessionId` and `existing` `true` when its lowercased trimmed topic matches an open request. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ` |
| TC-5 | `deep_research` answers `mode` `quick` when the topic is under 40 characters with no focus. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ` |
| TC-6 | `estimatedMs` reads `90000` when the mode is `breadth` and maxRounds is `2`. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ` |
| TC-7 | `deep_research_result` answers after at least `1000` milliseconds when `waitMs` is `1000`. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ` |
| TC-8 | The reader answers code `KEY_SCOPE_MISSING` naming `research:request` when it calls `deep_research`. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ` |
| TC-9 | A blank topic answers code `INVALID_ARGUMENT` and adds `0` rows when `rsch-agent` sends three spaces. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ` |
| TC-10 | `researchResultState('delivered', 'depth')` answers `terminal` `true` when called. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-RESULT-STATE` |
| TC-11 | `researchResultState('queued', 'quick')` answers `nextPollAfterMs` `500` when called. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-RESULT-STATE` |

## READING LIST (canonical pattern first)

- packages/platform/src/mcp/executor.ts :472-499 — the device kickoff inputs
- packages/platform/src/mcp/executor.ts :500-668 — the `deep_research_result` keys, including the terminal and gate rules
- packages/platform/src/research/kickoff.ts :60-100 — mode, rounds, poll and estimate defaults, and the idempotency key
- packages/platform/src/tools/schemas/research.ts :78-158 — input and output schemas
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :19-20 — the two contracts: `status` plus `hiveLastSeen`
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :27 — `research_requests`
- packages/platform/src/research/kickoff.ts :145-147 — a blank topic is refused after the schema's `min(1)` has passed

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/research.ts (NEW)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/tests/sprint-02/door-research-request.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/src/door/endpoint.ts and packages/archive/src/door/admission.ts - rows are registered and admitted by the existing loop
- packages/archive/migrations/** - EMB-001 owns `research_requests`
- packages/archive/src/door/tools/research-control.ts - TOOL-006's
- packages/archive/tests/harness/** - shared helpers are used as they are
- packages/platform/** and packages/web/** - read as the pattern, never changed

## CAPABILITY CHAIN

- **touches**: none
- **prd**: UC-RETR-02, T-RETR-004, 04-api-design.md#tool-contracts
- **provide**: `deep_research`, `quick_research` and `deep_research_result` over `research_requests`, each scoped `research:request`; the output schemas are the pre-split schemas plus optional `hiveLastSeen`
- **provide**: `hiveLastSeen` `null` until a later sprint adds check-ins: truthful, because no hive can report yet
- **provide**: a repeat with the same mode, lowercased trimmed topic and conversationId answers the same `sessionId` and `existing` `true` while the first is not terminal
- **provide**: `researchResultState(status, mode)`: `terminal` is true for delivered, cancelled and failed; `gate` is always emitted
- **consume**: the `research_requests` table and its open-key unique index (EMB-001)
- **consume**: `catalog.ts`, `admit` (DOOR-006); `startDoor()`, `connectClient()` (DOOR-016); `holo()`, `d1Rows()` (CLI-102)
- **boundary_contract**: no research workflow runs in the Worker: the request waits for the hive
- **boundary_contract**: `status` is `queued` or `cancelled` in this sprint; claimed and delivered need the hive tools of later sprints

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Tool contracts)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (`research_requests`)

**Interaction notes**

- IDEMPOTENCY: EMB-001's partial unique index on `idempotency_key`, for statuses `queued`, `claimed` and `cancel_requested`, gives the repeat rule. Compute the key as the device does at `kickoff.ts` lines 89-100, with the door's SHA-256 from Web Crypto.
- DEVICE KEYS: required on the result are `sessionId`, `status`, `terminal`, `mode`, `progress` (6 integers), `elapsedMs` and `nextPollAfterMs`. `gate` with no evidence is `admitted` false, `missingComponents` `[]`, `independentSourceCount` 0.
- ID: `sessionId` is `crypto.randomUUID()`, because the output schema says uuid. An unknown id answers `NOT_FOUND: research session does not exist`.
- CATALOG TYPE: `DoorScope` gains `research:request`.

**Pattern:**

```ts
export function researchResultState(status: RequestStatus, mode: ResearchMode) {
  const terminal = status === 'delivered' || status === 'cancelled' || status === 'failed';
  return { terminal, nextPollAfterMs: terminal ? 0 : mode === 'quick' ? 500 : 1_500, reasonCode: REASON[status] };
}
```

**Pattern source:** packages/platform/src/mcp/executor.ts:500-668; packages/platform/src/research/kickoff.ts:60-100

**Anti-pattern:** The device's terminal list of completed, failed and cancelled, which leaves `delivered` polling forever; an in-process workflow; a queued answer with no row behind it; a second row for an open topic.

## AGENT INSTRUCTIONS (TDD Flow)

Read migration 0003 as EMB-001 left it and `catalog.ts` as the earlier tasks left it. Write `door-research-request.test.ts` first and run both verify commands: `TOOL-005-QUEUE-READ` fails because `deep_research` answers `Tool deep_research not found`, and `TOOL-005-RESULT-STATE` fails because the function does not exist. Save the RED output under `.tmp/TOOL-005/cycle-1/red/`, then write the handlers and rows and turn both GREEN, saving under `.tmp/TOOL-005/cycle-1/green/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ` | exit 0 | `deep_research` with a 40-character topic answers `status` `queued`, and `deep_research_result` with that `sessionId` reads the same request |
| GREEN AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-RESULT-STATE` | exit 0 | `researchResultState('delivered', 'depth')` answers `terminal` `true` and `nextPollAfterMs` `0` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/tools/research.ts packages/archive/src/door/catalog.ts packages/archive/tests/sprint-02/door-research-request.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/archive` imports nothing from `packages/platform` or `packages/web` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: These are tool contracts at the door: names, schemas and answers. The table they read is EMB-001's foundation.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/TOOL-005/cycle-N/`
- the GREEN log holds the answers and the `research_requests` rows, and holds no key
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- `TOOL-005-QUEUE-READ` ran against the real Worker on `wrangler dev` with real local D1, with each negative control failing the stated way
- No handler starts a workflow, and no test writes a `research_requests` row by SQL
- `terminal` is true for delivered, cancelled and failed
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** EMB-001 (the research_requests table and open-key index these handlers read and write)
- **Blocks:** TOOL-006, TOOL-007

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

NOT BUILT HERE: `claimed`, `delivered` and `cancel_requested` cannot occur until the hive tools of later sprints exist. Sprint 11 and Sprint 16 prove `terminal` on them live, so the unit proof stands alone only until then.

PROOF OWNERSHIP: TOOL-006 proves a cancelled request reads `terminal` `true` through `deep_research_result`, because the cancel is its handler.

Sprint 01 tests this task changes (this task's write boundary gains them when Sprint 01 has landed and the task file is refreshed):

- DOOR-018 `tests/sprint-01/door018-reference-flow.e2e.test.ts` `DOOR-018-REFERENCE-FLOW`: `tools/list` names exactly 7 tools becomes 50 names.
- DOOR-006 `tests/sprint-01/door-admission.test.ts` `DOOR-006-RESERVED-REFUSAL`: seven available tools and eight registrations become 50 and 59.
- DOOR-014 `door-deliver.test.ts`: the catalog holds seven tools, if the test asserts that count.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "TOOL-005",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "research_world": {
   "description": "The test sets `process.env.CLOUDFLARE_ENV = 'preview'`, then starts a fresh archive with `startDoor()`. `rsch-agent` (archive:read,archive:write,share:manage,research:request) and `rsch-reader` (archive:read) are issued with the real CLI. No hive exists in this sprint.",
   "seed_method": "cli",
   "records": [
    "2 `client_keys` rows",
    "`research_requests` holds 0 rows"
   ]
  },
  "six_statuses": {
   "description": "The six `research_requests` statuses passed to the pure function.",
   "seed_method": "cli",
   "records": [
    "queued, claimed, cancel_requested, delivered, cancelled, failed"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a fresh door on the preview bindings, with `rsch-agent` and `rsch-reader` issued by the real CLI and no hive WHEN `rsch-agent` calls `deep_research`, `quick_research` and `deep_research_result`, repeats a topic, sends explicit options and a blank topic; `rsch-reader` tries `deep_research` THEN `deep_research` answers `status` `queued`, `mode` `depth`, `pollAfterMs` `1500`, `estimatedMs` `120000`, `hiveLastSeen` `null`; `research_requests` holds that row; a repeat answers the same `sessionId` and `existing` `true`; the reader reads `KEY_SCOPE_MISSING` naming `research:request`; a blank topic reads `INVALID_ARGUMENT` and adds `0` rows",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-research-request.test.ts",
   "test_function": "TOOL-005-QUEUE-READ",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ",
   "positive_example": "`deep_research` with a 40-character topic answers `status` `queued`, and `deep_research_result` with that `sessionId` reads the same request",
   "red_input": "on base `deep_research` answers `Tool deep_research not found`",
   "test_tier": "integration",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the handler returns a static `sessionId` and writes no `research_requests` row",
      "`deep_research_result` is a stub that answers `queued` for any id",
      "`hiveLastSeen` is left out, so an agent cannot tell that no hive has been heard from",
      "the repeat check is removed, so a retrying agent queues a second request",
      "`gate` is omitted because the schema marks it optional",
      "a topic of spaces passes the schema's `min(1)` and is queued, so the hive later receives a blank request"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query"
     ],
     "examples": [
      "the `deep_research` and `deep_research_result` answers",
      "`SELECT` rows from `research_requests`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a research request is stored and answered at once in the pre-split shape, with no workflow started inside the Worker",
     "examples": [
      "catalog rows over a handler that inserts one row and returns the device's numbers"
     ]
    },
    "cases": [
     {
      "start_ref": "research_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `rsch-agent`, call `deep_research` with topic `How heliograph relays shaped colonial telegraph networks`",
        "read `research_requests` through `d1Rows()`",
        "call `deep_research_result` with the returned `sessionId`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`deep_research` answers a uuid `sessionId`, `status` `queued`, `mode` `depth`, `pollAfterMs` `1500`, `estimatedMs` `120000`, `hiveLastSeen` `null`",
        "`research_requests` holds `1` row with status `queued` and that topic",
        "`deep_research_result` answers `status` `queued`, `terminal` `false`, `mode` `depth`, `progress.maxRounds` `3`, `nextPollAfterMs` `1500`",
        "its `gate` is `admitted` `false`, `missingComponents` `[]`, `independentSourceCount` `0`, `reasonCode` `in_progress`"
       ],
       "must_not_observe": [
        "an empty `sessionId`",
        "`terminal` `true` on a queued request"
       ]
      }
     },
     {
      "start_ref": "research_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `quick_research` with topic `Cape Sorrel relay history`",
        "call `quick_research` again with topic `  cape sorrel RELAY history `",
        "call `deep_research` with the short topic `Short topic`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`mode` is `quick`, `pollAfterMs` is `500`, `estimatedMs` is `180000`",
        "the second call answers the same `sessionId` and `existing` `true`, and `research_requests` gains `1` row only",
        "`deep_research` with a topic under 40 characters and no focus answers `mode` `quick`, never `auto`"
       ],
       "must_not_observe": [
        "a second `sessionId` for the same open request",
        "an empty `research_requests` table"
       ]
      }
     },
     {
      "start_ref": "research_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `deep_research` with mode `breadth`, maxRounds `2`, focus `[\"mirrors\"]` and onBudgetExhausted `partial`",
        "read that row through `d1Rows()`",
        "call `deep_research_result` for it with `waitMs` `1000`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the answer has `mode` `breadth` and `estimatedMs` `90000`",
        "the row keeps mode `breadth`, max rounds `2`, focus `mirrors` and on-budget-exhausted `partial` for the hive that reads them later",
        "`deep_research_result` answers after at least `1000` milliseconds"
       ],
       "must_not_observe": [
        "a null `focus` on the row",
        "an empty `mode`"
       ]
      }
     },
     {
      "start_ref": "research_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `rsch-reader`, call `deep_research` with topic `Refused request`",
        "as `rsch-agent`, call `deep_research_result` with an unknown uuid",
        "as `rsch-agent`, call `deep_research` and `quick_research` with the topic `   ` and count `research_requests`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the reader answers code `KEY_SCOPE_MISSING` naming `research:request`, and the topic `Refused request` is in 0 rows",
        "the unknown id answers code `NOT_FOUND`",
        "both blank topics answer code `INVALID_ARGUMENT`, and `research_requests` gains `0` rows"
       ],
       "must_not_observe": [
        "a `sessionId` in the refusal",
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
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the six `research_requests` statuses WHEN `researchResultState` is called for each status in modes `quick` and `depth` THEN delivered, cancelled and failed answer `terminal` `true` and `nextPollAfterMs` `0`; the other three answer `terminal` `false` and `500` or `1500`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-research-request.test.ts",
   "test_function": "TOOL-005-RESULT-STATE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-RESULT-STATE",
   "positive_example": "`researchResultState('delivered', 'depth')` answers `terminal` `true` and `nextPollAfterMs` `0`",
   "red_input": "the device's terminal list (completed, failed, cancelled), which answers `terminal` `false` for `delivered`",
   "test_tier": "unit",
   "verification_service": "the pure function researchResultState",
   "unit_test_justified": "This proof is a pure table of the six request statuses with zero I/O. A unit test is justified because no real entrypoint can create a delivered, failed or claimed request until the hive tools of later sprints; queued and cancelled are also proven live in this record and TOOL-006.",
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "unit",
    "verification_service": "the pure function researchResultState",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`terminal` keeps the device's hardcoded list, so `delivered` answers `false` and agents that poll until terminal poll forever",
      "the function is a stub with a constant answer, so `queued` and `cancelled` read the same"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "the vitest line for `TOOL-005-RESULT-STATE`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves delivered, cancelled and failed end the poll and that the other three statuses do not",
     "examples": [
      "a pure function exported from `research.ts`"
     ]
    },
    "cases": [
     {
      "start_ref": "six_statuses",
      "action": {
       "actor": "cli_user",
       "steps": [
        "call `researchResultState` for each of `queued`, `claimed`, `cancel_requested`, `delivered`, `cancelled`, `failed`, in modes `quick` and `depth`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`delivered`, `cancelled` and `failed` answer `terminal` `true` and `nextPollAfterMs` `0`",
        "`queued`, `claimed` and `cancel_requested` answer `terminal` `false`, and `nextPollAfterMs` `500` in mode `quick` and `1500` in mode `depth`",
        "`cancelled` answers `reasonCode` `cancelled`, `stopReason` `cancelled` and `partial` `true`; `failed` answers `reasonCode` `failed`"
       ],
       "must_not_observe": [
        "`terminal` `false` for `delivered`",
        "an empty `reasonCode`"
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
   "description": "`deep_research` answers `status` `queued` and `hiveLastSeen` `null` when `rsch-agent` sends a topic of 40 characters or more.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ",
   "positive_example": "topic `How heliograph relays shaped colonial telegraph networks`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`research_requests` holds `1` row with that topic when `deep_research` has answered.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ",
   "positive_example": "the same call, read through `d1Rows()`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`deep_research_result` answers `gate.reasonCode` `in_progress` when the request is queued.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ",
   "positive_example": "`deep_research_result` with the returned `sessionId`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "A repeat answers the same `sessionId` and `existing` `true` when its lowercased trimmed topic matches an open request.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ",
   "positive_example": "`  cape sorrel RELAY history `"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`deep_research` answers `mode` `quick` when the topic is under 40 characters with no focus.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ",
   "positive_example": "topic `Short topic`"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "`estimatedMs` reads `90000` when the mode is `breadth` and maxRounds is `2`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ",
   "positive_example": "mode `breadth`, maxRounds `2`"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "`deep_research_result` answers after at least `1000` milliseconds when `waitMs` is `1000`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ",
   "positive_example": "`waitMs` `1000`"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The reader answers code `KEY_SCOPE_MISSING` naming `research:request` when it calls `deep_research`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ",
   "positive_example": "`rsch-reader` with topic `Refused request`"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "A blank topic answers code `INVALID_ARGUMENT` and adds `0` rows when `rsch-agent` sends three spaces.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-QUEUE-READ",
   "positive_example": "topic `   `"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "`researchResultState('delivered', 'depth')` answers `terminal` `true` when called.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-RESULT-STATE",
   "positive_example": "`researchResultState('delivered', 'depth')`"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "`researchResultState('queued', 'quick')` answers `nextPollAfterMs` `500` when called.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-request.test.ts -t TOOL-005-RESULT-STATE",
   "positive_example": "`researchResultState('queued', 'quick')`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/tools/research.ts (NEW)",
   "packages/archive/src/door/catalog.ts (MODIFY)",
   "packages/archive/tests/sprint-02/door-research-request.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/src/door/endpoint.ts and packages/archive/src/door/admission.ts - rows are registered and admitted by the existing loop",
   "packages/archive/migrations/** - EMB-001 owns `research_requests`",
   "packages/archive/src/door/tools/research-control.ts - TOOL-006's",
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
  "task": "TOOL-005",
  "commit_sha": "d81d211bf8f9ebfb4a24f4c7fc61bafe076633f2",
  "done": "Added `packages/archive/src/door/tools/research.ts`, which serves `deep_research`, `quick_research` and `deep_research_result` over EMB-001's `research_requests` table: each kickoff resolves the mode exactly as the device does (explicit mode wins, a trimmed topic under 40 characters with no focus is `quick`, otherwise `depth`; `quick_research` always forces `quick`), computes the device's `maxRounds`/`estimatedMs`/`pollAfterMs` numbers and its `rk-<mode>-<sha256>` idempotency key, answers an open request with the same key as `existing: true`, and otherwise stores one row (topic, mode, maxRounds, focus, onBudgetExhausted, conversationId, requested_by_client_id) and answers `status: queued` with `hiveLastSeen: null`. `deep_research_result` sleeps `waitMs` (capped at 60000) then reads that row back in the pre-split shape with the six progress integers, `elapsedMs`, `nextPollAfterMs` and a `gate` that is always emitted. `researchResultState` is the one table of the six statuses, whose terminal list is delivered/cancelled/failed. `catalog.ts` gains `research:request` on `DoorScope` and the three rows, `readOnlyHint` false on the two kickoffs and true on the result read. No handler starts a workflow, a queue message or an outbound call. `TOOL-005-QUEUE-READ` drives the real Worker on `wrangler dev` over Streamable HTTP with keys issued by the real `holo clients` CLI and reads `research_requests` only through `d1Rows()`; `TOOL-005-RESULT-STATE` proves the pure table. Lint, root typecheck and `fallow:boundaries` all pass.",
  "deviations": [
    "The three output schemas (`researchKickoffOutputSchema`, `deepResearchOutputSchema`, `quickResearchOutputSchema`, `deepResearchResultOutputSchema`) are exported from `research.ts` but not registered, because `CatalogRow` has no `outputSchema` field and `endpoint.ts` is write-prohibited; declaring one in `catalog.ts` alone would advertise a schema nothing reads.",
    "Evidence is written under the orchestrator's evidence root (`.../TOOL-005/evidence/implementer-cycle-1/`) instead of the task file's `.tmp/TOOL-005/cycle-1/`, which is outside `write_allowed`.",
    "`researchResultState` returns `stopReason` and `partial` in addition to the pattern's `terminal`/`nextPollAfterMs`/`reasonCode`, to satisfy AC-2's scenario `must_observe`.",
    "`deepResearchResultOutputSchema` keeps `gate` optional, as the pre-split schema has it, while the handler emits it on every answer — the constraint forbids omitting it, not marking it required."
  ],
  "concerns": [
    "`DOOR-018-REFERENCE-FLOW` (`packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts:448`) asserts `tools/list` names exactly the seven served tools, so it now fails with ten; the task's NOTES predict this and the write boundary does not include that file.",
    "The archive lane's fixed dev port 8791 is shared by every door test, so two worktrees running a door proof at once collide; `startDoor()` refuses rather than killing a port its pidfile did not record.",
    "`deep_research_result`'s `elapsedMs` is measured from `created_at` to now (or `updated_at` when terminal) because `research_requests` has no `started_at`/`completed_at`; a hive that reports progress will need one of them for a truthful elapsed time.",
    "The lost-race path in `kickoff()` re-reads the open row after a failed insert; it is exercised only by a genuine concurrent duplicate, which this test does not create."
  ],
  "findings": [
    "`research_requests` (migration 0003) has no `started_at` or `completed_at` column, so the device's `elapsedMs` — which reads both (`packages/platform/src/mcp/executor.ts:546-550`) — can only be approximated from `created_at`/`updated_at`.",
    "`CatalogRow` has no `outputSchema`, so no door tool advertises an output schema today, while the device's registry (`packages/platform/src/tools/registry.ts:126-160`) registered one for every tool.",
    "`research_requests.progress` is TEXT, not JSON, so the result read parses it defensively and falls back to the row's `max_rounds` when the column is null.",
    "The worktree arrived with no `node_modules`; `pnpm install --frozen-lockfile` was required before any door lane could boot `wrangler dev`.",
    "`CLOUDFLARE_ENV=preview` does select the preview bindings (the boot log shows the preview D1 and the remote Vectorize binding resolving), so the constraint's instruction is safe to follow."
  ],
  "scope_impact": [
    {
      "target": "TOOL-005",
      "found": "The MUST to register the three tools 'with the device's input schemas and output schemas' cannot be met inside the write boundary: `CatalogRow` (`packages/archive/src/door/catalog.ts:49-56`) has no `outputSchema` field, and `packages/archive/src/door/endpoint.ts:206-218` — the only `registerTool` call site — is write-prohibited, so the output schemas are exported from `research.ts` but never advertised.",
      "change": "Say the output schemas are exported from `research.ts` as the contract, and that advertising them needs a later task to add `outputSchema` to `CatalogRow` and pass it in `endpoint.ts`."
    }
  ],
  "feedback": [
    "The AGENT INSTRUCTIONS name `.tmp/TOOL-005/cycle-1/` for evidence, which is outside `write_allowed`; the orchestrator's evidence root is the correct place and the task file should say so.",
    "The MUST to register output schemas cannot be met inside the write boundary, because `CatalogRow` has no `outputSchema` and `endpoint.ts` is write-prohibited.",
    "The STRICTLY note says setting `CLOUDFLARE_ENV=preview` leaves the door with no `DOOR_MODE`, but `startDoor()` always passes `--var DOOR_MODE:live` (`packages/archive/tests/harness/door-harness.ts:416`); the env var is harmless, but the stated reason is not what makes the writes admitted.",
    "The task's NOTES list `DOOR-014 door-deliver.test.ts` as possibly asserting the catalog's tool count; it does not, so only `DOOR-018` needs the refresh."
  ]
}
```
