# TOOL-006 — `deep_research_control` cancels or steers a queued request at once

> Sprint: [`sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`](./SPRINT.md) · Sequence: 2 · Wave: C
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P1
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** The door answers `Tool deep_research_control not found`, so an agent cannot cancel or steer a request it left at the archive.

**Why it matters.** The PRD keeps both actions on this tool, and dropping steering would be a silent regression. Gate steps 34 to 36 read it.

**Current.** The device cancels and steers an in-process session at `packages/platform/src/mcp/executor.ts` lines 669-779. TOOL-005 stores queued rows in `research_requests`.

**Desired.** A queued cancel ends the request in one write. A steer is stored for the later check-in. A repeated control request replays, and a request after a cancel opens a new session.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Set a queued request to `cancelled` in one write, and answer `accepted` true, `status` `cancelled` and `replay` false.
- MUST: Store a steer on `research_requests.pending_controls` and answer `accepted` true, `status` `queued`, `replay` false and `appliesAtRound` 1.
- MUST: Default `controlRequestKey` to the first 32 hex characters of SHA-256 over the JSON of sessionId, action, note, addSubQuestions, dropSubQuestions, stop and extendBudget with null defaults, as on the device.
- MUST: Answer a repeated key with `replay` true and the current status. Answer a new-key cancel of a cancelled request with `accepted` true and `status` `cancelled`.
- MUST: Scope the row `research:request`, with `readOnlyHint` false and the device's output schema.
- NEVER: Build the running-cancel or already-delivered branches: no claimed or delivered row can exist in this sprint, and Sprint 16 and Sprint 11 own them.
- NEVER: Answer `accepted` true on a steer of a cancelled request: it answers code `INVALID_STATE`.
- NEVER: Write a `research_requests` row by SQL in a test.
- STRICTLY: An unknown id answers code `NOT_FOUND`.
- STRICTLY: The test seeds its two requests through `quick_research`, and reads the row only through `d1Rows()` with a `SELECT`.
- STRICTLY: The test sets `process.env.CLOUDFLARE_ENV = 'preview'` before `startDoor()`, so the door has no `DOOR_MODE`.

## SPECIFICATION

**Objective:** Serve `deep_research_control` for queued requests: cancel at once in one write, store a steer for the later check-in, and replay a repeated control request.

**Success state:** `TOOL-006-CANCEL-STEER` passes: a cancel answers `status` `cancelled`, its repeat answers `replay` `true`, and `deep_research_result` reads `terminal` `true`; a steer answers `appliesAtRound` `1` and the row holds the note `prefer primary sources`; a steer after the cancel answers `INVALID_STATE`; an unknown id answers `NOT_FOUND`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **queued_request** (public_api): The test sets `process.env.CLOUDFLARE_ENV = 'preview'`, then starts a fresh archive with `startDoor()`. `ctl-agent` (archive:read,archive:write,share:manage,research:request) is issued with the real CLI and leaves two requests through `quick_research`: topics `Control target one` and `Control target two`.
  - 2 `research_requests` rows with status `queued`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A queued request can be cancelled at once or steered, and a repeat replays [PRIMARY]

**GIVEN** a fresh door on the preview bindings, with `ctl-agent` holding two queued requests left through `quick_research`  
**WHEN** `ctl-agent` cancels the first with key `c1`, repeats it, cancels with `c2`, reads the result and asks for the same topic again; then steers the second with no key, repeats, cancels, steers again, and cancels an unknown id  
**THEN** the cancel answers `status` `cancelled` then `replay` `true`; the result reads `terminal` `true`, `stopReason` `cancelled`, `gate.reasonCode` `cancelled`; the new request gets a different `sessionId`; the steer answers `appliesAtRound` `1` with a 32-character key and its note is stored; the late steer reads `INVALID_STATE`; the unknown id reads `NOT_FOUND`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-research-control.test.ts` |
| Test function | `TOOL-006-CANCEL-STEER` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `null` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER` |
| Positive example | `deep_research_control` with action `cancel` on a queued request answers `status` `cancelled`, and `deep_research_result` then reads `terminal` `true` |
| RED input | on base `deep_research_control` answers `Tool deep_research_control not found` |

SCENARIO_SUMMARY: An agent cancels and steers queued requests on a seeded door, reading each answer and the stored control, with repeats replaying and terminal requests refusing a steer.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The first cancel answers `accepted` `true`, `status` `cancelled` and `replay` `false` when the request is queued. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER` |
| TC-2 | A repeated key answers `replay` `true` when the same control request is sent again. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER` |
| TC-3 | A new-key cancel answers `accepted` `true` and `status` `cancelled` when the request is already cancelled. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER` |
| TC-4 | `deep_research_result` answers `terminal` `true` and `nextPollAfterMs` `0` when the request is cancelled. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER` |
| TC-5 | A new `quick_research` answers a different `sessionId` and no `existing` key when the same topic's request is cancelled. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER` |
| TC-6 | A steer answers `appliesAtRound` `1` and a 32-character hex key when no key is sent. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER` |
| TC-7 | The row holds `1` stored control with the note `prefer primary sources` when the steer has answered. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER` |
| TC-8 | A steer answers code `INVALID_STATE` when the request is cancelled. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER` |
| TC-9 | An unknown uuid answers code `NOT_FOUND` when `ctl-agent` cancels it. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER` |

## READING LIST (canonical pattern first)

- packages/platform/src/mcp/executor.ts :669-779 — result keys, the default control key and replay
- packages/platform/src/research/kickoff.ts :224-275 — a repeated cancel is latched, not refused
- packages/platform/src/tools/schemas/research.ts :160-179 — input and output schemas
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :21 — the contract; its running-cancel and delivered branches wait for Sprint 16 and Sprint 11
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :27 — a queued cancel sets `cancelled` in the same write

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/research-control.ts (NEW)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/tests/sprint-02/door-research-control.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/src/door/tools/research.ts - TOOL-005's; its row mapper is imported
- packages/archive/migrations/** - EMB-001 owns `research_requests`
- packages/archive/src/door/endpoint.ts and packages/archive/src/door/admission.ts - the row is registered and admitted by the existing loop
- packages/archive/tests/harness/** - shared helpers are used as they are
- packages/platform/** and packages/web/** - read as the pattern, never changed

## CAPABILITY CHAIN

- **touches**: none
- **prd**: UC-RETR-02, T-RETR-004, 04-api-design.md#tool-contracts
- **provide**: `deep_research_control` on queued requests: cancel in one write, steer stored as a pending control for the later check-in, replay by `controlRequestKey`, which defaults to the first 32 hex characters of sha256 over the request, as on the device
- **consume**: `research_requests.pending_controls` and its open-key index (EMB-001)
- **consume**: `startDoor()`, `connectClient()` (DOOR-016); `holo()`, `d1Rows()` (CLI-102)
- **boundary_contract**: no claimed or delivered row can exist in this sprint, so those branches are not built here

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (`deep_research_control`)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (`research_requests`)

**Interaction notes**

- REPLAY: store every accepted control, cancels included, on `pending_controls` with its key, as the device stores them on `plan.controlRequests`.
- OPEN KEY: the cancel moves the row out of the partial unique index on `idempotency_key`, so the same topic can open a new request.
- HASH: Web Crypto's `crypto.subtle.digest` gives the SHA-256; the Worker has no `node:crypto` by default.

**Pattern:**

```ts
const prior = controls.find((c) => c.controlRequestKey === key && c.action === action);
if (prior) return { sessionId, action, accepted: true, status: row.status, controlRequestKey: key, replay: true };
await db.prepare('UPDATE research_requests SET status = ?, pending_controls = ?, updated_at = ? WHERE id = ?').bind('cancelled', json, now, sessionId).run();
```

**Pattern source:** packages/platform/src/mcp/executor.ts:669-779; packages/platform/src/research/kickoff.ts:224-275

**Anti-pattern:** A cancel that answers `accepted` and leaves the row `queued`; a steer dropped because no hive exists yet; a second write to cancel; a key derived differently from the device.

## AGENT INSTRUCTIONS (TDD Flow)

Read `research.ts` as TOOL-005 left it. Write `door-research-control.test.ts` first and run the verify command: it fails because `deep_research_control` answers `Tool deep_research_control not found`. Save the RED output under `.tmp/TOOL-006/cycle-1/red/`, then write the handler and the row and turn it GREEN, saving under `.tmp/TOOL-006/cycle-1/green/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER` | exit 0 | `deep_research_control` with action `cancel` on a queued request answers `status` `cancelled`, and `deep_research_result` then reads `terminal` `true` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/tools/research-control.ts packages/archive/src/door/catalog.ts packages/archive/tests/sprint-02/door-research-control.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/archive` imports nothing from `packages/platform` or `packages/web` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: `deep_research_control` is a surviving tool with a stated contract at the door, and it reads the row mapper TOOL-005 writes.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/TOOL-006/cycle-N/`
- the GREEN log holds each control answer and the stored control, and holds no key
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- `TOOL-006-CANCEL-STEER` ran against the real Worker on `wrangler dev` with real local D1, with each negative control failing the stated way
- A steer is stored, not dropped
- No running-cancel or delivered branch was added
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** TOOL-005 (the research_requests row mapper this handler reads)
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

NOT BUILT HERE: `cancel_requested` and `already delivered: <documentId>` wait for rows that only the hive tools of Sprint 16 and Sprint 11 can create.

Sprint 01 tests this task changes (this task's write boundary gains them when Sprint 01 has landed and the task file is refreshed):

- DOOR-018 `tests/sprint-01/door018-reference-flow.e2e.test.ts` `DOOR-018-REFERENCE-FLOW`: `tools/list` names exactly 7 tools becomes 50 names.
- DOOR-006 `tests/sprint-01/door-admission.test.ts` `DOOR-006-RESERVED-REFUSAL`: seven available tools and eight registrations become 50 and 59.
- DOOR-014 `door-deliver.test.ts`: the catalog holds seven tools, if the test asserts that count.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "TOOL-006",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "queued_request": {
   "description": "The test sets `process.env.CLOUDFLARE_ENV = 'preview'`, then starts a fresh archive with `startDoor()`. `ctl-agent` (archive:read,archive:write,share:manage,research:request) is issued with the real CLI and leaves two requests through `quick_research`: topics `Control target one` and `Control target two`.",
   "seed_method": "public_api",
   "records": [
    "2 `research_requests` rows with status `queued`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a fresh door on the preview bindings, with `ctl-agent` holding two queued requests left through `quick_research` WHEN `ctl-agent` cancels the first with key `c1`, repeats it, cancels with `c2`, reads the result and asks for the same topic again; then steers the second with no key, repeats, cancels, steers again, and cancels an unknown id THEN the cancel answers `status` `cancelled` then `replay` `true`; the result reads `terminal` `true`, `stopReason` `cancelled`, `gate.reasonCode` `cancelled`; the new request gets a different `sessionId`; the steer answers `appliesAtRound` `1` with a 32-character key and its note is stored; the late steer reads `INVALID_STATE`; the unknown id reads `NOT_FOUND`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-research-control.test.ts",
   "test_function": "TOOL-006-CANCEL-STEER",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER",
   "positive_example": "`deep_research_control` with action `cancel` on a queued request answers `status` `cancelled`, and `deep_research_result` then reads `terminal` `true`",
   "red_input": "on base `deep_research_control` answers `Tool deep_research_control not found`",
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
      "the cancel answers `accepted` true and leaves the row `queued`",
      "the steer note is not stored, so `pending_controls` stays empty",
      "the replay check is removed, so a repeated key answers `replay` `false`",
      "the open-key index ignores status, so a request after a cancel gets the cancelled `sessionId`"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query"
     ],
     "examples": [
      "the control answers in order",
      "the row's stored control from `d1Rows()`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a queued cancel ends the request in that one write and that a steering action is stored for the hive",
     "examples": [
      "a handler that updates one row and reads `pending_controls` for the replay"
     ]
    },
    "cases": [
     {
      "start_ref": "queued_request",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `deep_research_control` with action `cancel` and `controlRequestKey` `c1`",
        "call it again with the same key, then with `controlRequestKey` `c2`",
        "call `deep_research_result`",
        "call `quick_research` again with the same topic"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first call answers `accepted` `true`, `status` `cancelled`, `replay` `false`",
        "the same key answers `replay` `true`; `c2` answers `accepted` `true`, `status` `cancelled`, `replay` `false`",
        "`deep_research_result` answers `terminal` `true`, `stopReason` `cancelled`, `partial` `true`, `nextPollAfterMs` `0`, `gate.reasonCode` `cancelled`",
        "the new `quick_research` answers a different `sessionId`, `status` `queued` and no `existing` key"
       ],
       "must_not_observe": [
        "`status` `queued` after the cancel",
        "an empty `controlRequestKey`"
       ]
      }
     },
     {
      "start_ref": "queued_request",
      "action": {
       "actor": "api_client",
       "steps": [
        "on a second queued request, call with action `steer` and note `prefer primary sources`, sending no `controlRequestKey`",
        "repeat the same call",
        "read that row's stored control through `d1Rows()`",
        "cancel it, then call with action `steer` again",
        "call with action `cancel` and an unknown uuid"
       ]
      },
      "end_state": {
       "must_observe": [
        "the steer answers `accepted` `true`, `status` `queued`, `replay` `false`, `appliesAtRound` `1` and a 32-character hex `controlRequestKey`",
        "the repeat answers the same `controlRequestKey` and `replay` `true`",
        "the row holds `1` stored control with the note `prefer primary sources`",
        "the steer after the cancel answers code `INVALID_STATE`",
        "the unknown uuid answers code `NOT_FOUND`"
       ],
       "must_not_observe": [
        "`accepted` `true` on a cancelled request",
        "an empty stored control"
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
   "description": "The first cancel answers `accepted` `true`, `status` `cancelled` and `replay` `false` when the request is queued.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER",
   "positive_example": "action `cancel`, key `c1`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "A repeated key answers `replay` `true` when the same control request is sent again.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER",
   "positive_example": "action `cancel`, key `c1` again"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "A new-key cancel answers `accepted` `true` and `status` `cancelled` when the request is already cancelled.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER",
   "positive_example": "action `cancel`, key `c2`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`deep_research_result` answers `terminal` `true` and `nextPollAfterMs` `0` when the request is cancelled.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER",
   "positive_example": "`deep_research_result` after the cancel"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "A new `quick_research` answers a different `sessionId` and no `existing` key when the same topic's request is cancelled.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER",
   "positive_example": "topic `Control target one` again"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "A steer answers `appliesAtRound` `1` and a 32-character hex key when no key is sent.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER",
   "positive_example": "action `steer`, note `prefer primary sources`"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The row holds `1` stored control with the note `prefer primary sources` when the steer has answered.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER",
   "positive_example": "the same call, read through `d1Rows()`"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "A steer answers code `INVALID_STATE` when the request is cancelled.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER",
   "positive_example": "action `steer` after the cancel"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "An unknown uuid answers code `NOT_FOUND` when `ctl-agent` cancels it.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-research-control.test.ts -t TOOL-006-CANCEL-STEER",
   "positive_example": "action `cancel` with an unknown uuid"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/tools/research-control.ts (NEW)",
   "packages/archive/src/door/catalog.ts (MODIFY)",
   "packages/archive/tests/sprint-02/door-research-control.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/src/door/tools/research.ts - TOOL-005's; its row mapper is imported",
   "packages/archive/migrations/** - EMB-001 owns `research_requests`",
   "packages/archive/src/door/endpoint.ts and packages/archive/src/door/admission.ts - the row is registered and admitted by the existing loop",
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
  "task": "TOOL-006",
  "commit_sha": "22514d99030bc137b236d765f5f259251d53fabf",
  "done": "Served the pre-split `deep_research_control` at the cloud door. New `packages/archive/src/door/tools/research-control.ts` keeps the device's input and output schemas unchanged and writes only `research_requests`: a queued cancel sets `status='cancelled'`, appends its control and bumps `updated_at` in ONE `UPDATE`; a steer appends a control object (note, add/drop sub-questions, stop, extendBudget, appliesAtRound, createdAt) to `pending_controls` for the hive check-in of a later sprint; every accepted control, cancels included, is stored with its `controlRequestKey`, which is what the replay lookup reads, and a missing key is derived exactly as the device derives it (first 32 hex chars of SHA-256 over {sessionId, action, note, addSubQuestions, dropSubQuestions, stop, extendBudget} with null defaults, via Web Crypto because this Worker has no nodejs_compat). Read order follows the device per action: a cancel replays before it writes, a steer checks the request's state before it looks for a replay, so a repeated steer of a cancelled request answers `INVALID_STATE`; an unknown id answers `NOT_FOUND`. The running-cancel and already-delivered branches are deliberately not built — those statuses answer `INVALID_STATE` and are not written. One catalog row scoped `research:request`, `readOnlyHint: false`, with the device's output schema. The proof boots the real Worker on `wrangler dev` with real local D1, seeds two requests through `quick_research`, and reads every row back only through `d1Rows()` with a `SELECT`.",
  "deviations": [
    "`destructiveHint: true` and `idempotentHint: true` on the row: the task fixed only the scope, `readOnlyHint: false` and the output schema, so the other two hints were my call.",
    "`appliesAtRound` reads the row's `progress.round` instead of being the constant 1; the answered value this sprint is identical (1).",
    "The cancel latches an already-cancelled row by writing the row again (one UPDATE) rather than short-circuiting with no write, so a second-key cancel really appends its control, as the device appends to `plan.controlRequests`."
  ],
  "concerns": [
    "The cancel is a read-then-write with no compare-and-swap on the status: two simultaneous cancels with DIFFERENT keys on one row would let the later write drop the earlier control from `pending_controls` (last writer wins). Neither answer nor status is wrong, and no fixture can reach it, but the fence belongs with the hive work that can race.",
    "I did not add a `tools/list` schema-equality assertion against `tests/harness/pre-split/tools.json`; I compared the capture field-for-field by reading it (all 8 input properties and the 6 required output fields match). A hidden holdout that diffs the served schema is the first place any drift would surface.",
    "`deep_research_control` now counts in `tools/list`, so the sprint-01 lane's declared totals (DOOR-018's 7/50 names, DOOR-006's 7 available / 8 registered against 50/59) move again by one. Those files are outside my write boundary and already red at trunk for `hybrid_search`/`search_vector`.",
    "`packages/archive/tests/sprint-02/door-tool-answers.test.ts` (TOOL-001's, not mine) failed once when both of its cases ran in one process — `ECONNREFUSED 127.0.0.1:8791` after the second boot printed its banner — and passed when its failing case ran alone (`-t FLOW-RETR02-retired-tool-plain`, exit 0). That looks like a two-boot teardown flake in the shared door lane, not an assertion about my catalog row."
  ],
  "findings": [
    "The worktree had no `node_modules`, so no verify command could run until `pnpm install --prefer-offline` was executed inside it (32s, from the store).",
    "The two actions check state in DIFFERENT orders on the device (`executor.ts:669-779` vs `kickoff.ts:290-381`): a cancel replays before the state check, a steer checks state before the replay. Reversing either breaks a stated criterion — a repeated steer of a cancelled request would answer `replay: true` instead of `INVALID_STATE` (TC-8), which is exactly the call the fixture makes (same arguments, no key, so the same derived key).",
    "`research_requests.pending_controls` (migration 0003) is plain TEXT with no JSON constraint, so the replay lookup is a read-and-parse of that column, not an index.",
    "A prior `workerd` was left listening on 8791 after the failed two-boot run; the next `startDoor()` killed it via the pidfile and the run was clean, which matches the harness's documented behaviour but means the port must be re-checked between lanes."
  ],
  "scope_impact": [
    {
      "target": "TOOL-006",
      "found": "The door had no `deep_research_control` row, so an agent that left a request at the archive received the bare `Tool deep_research_control not found` error and could neither cancel nor steer it.",
      "change": "Added `packages/archive/src/door/tools/research-control.ts` (handler, both device schemas, the device's key derivation, the one-write cancel and the stored steer), one catalog row in `packages/archive/src/door/catalog.ts`, and the integration proof `packages/archive/tests/sprint-02/door-research-control.test.ts`."
    }
  ],
  "feedback": [
    "AGENT INSTRUCTIONS § 'AGENT INSTRUCTIONS (TDD Flow)' tells the implementer to save the RED/GREEN logs under `.tmp/TOOL-006/cycle-1/` — inside the worktree and outside WRITE-ALLOWED, so committing them would fail the scope gate. The dispatch's evidence root is the correct location; the task file should name it instead of `.tmp/`.",
    "AC-1 and TC-1..TC-9 share one verify command and one test function, so 'one evidence file per requirement id' can only mean the same run filed ten times. The task (or the evidence contract) should say that explicitly, or give the TCs distinct `-t` filters.",
    "The ORCHESTRATOR VERIFICATION PROTOCOL's lint gate uses `--write`, which mutates tracked files during verification; because it ran after my GREEN, I had to re-run the green so the receipt post-dates the last edit to the files it exercises. A `--no-errors-on-unmatched` check without `--write` would avoid that ordering trap."
  ]
}
```
