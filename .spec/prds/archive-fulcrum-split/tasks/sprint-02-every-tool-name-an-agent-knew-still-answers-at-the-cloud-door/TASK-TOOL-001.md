# TOOL-001 — A tool that moved or retired answers by name at the door

> Sprint: [`sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`](./SPRINT.md) · Sequence: 2 · Wave: A
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 39b9a202bba57d3aef91571027cbe9314b3d5047
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** After Sprint 01 the door lists seven tools. Every other pre-split name answers `MCP error -32602: Tool <name> not found`, the bare unknown-tool error UC-RETR-02 forbids.

**Why it matters.** T-RETR-005 and T-RETR-006 need a stated answer from each of the 36 names that no longer run. Gate steps 37 to 42 and first-contact step 43 read those answers.

**Current.** `createDoorServer` in `packages/archive/src/door/endpoint.ts` registers only catalog rows, and `packages/platform/src/tools/registry.ts` holds 49 names. I ran Inspector 2.2.0 against a scratch SDK 1.30.0 server: a name missing from `tools/list` answers `tool_not_found` from the client, exit 5, and no request is sent.

**Desired.** One frozen table names the 2 moved names, the 34 retired names and the 6 retired aliases. The 36 names stay in `tools/list`, marked as moved or retired, and each answers by name. Any other unknown name keeps the SDK default.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Create `packages/archive/src/door/dispositions.ts` as one frozen table with one row per name: name, kind, workload or destination, answer.
- MUST: Answer each row with `toolFailure(refusal(code, message, action))` from `errors.ts`: `isError` true, code `TOOL_RETIRED` or `TOOL_MOVED`.
- MUST: Put the tool's own name, its workload and the words `will not return` in every `TOOL_RETIRED` message.
- MUST: Name `hybrid_search` in the message and the action of both moved answers. The `get_research_session` message says a pre-split session id cannot be looked up here, and its action names `hybrid_search`, the word `topic` and `deep_research_result`.
- MUST: List the 36 names in `tools/list`, each with `readOnlyHint: true` and a description that starts `[RETIRED` or `[MOVED`. Register the 42 names through the public `server.registerTool`, in `createDoorServer`, before `connect`.
- MUST: Retire `assimilate_creator`, `get_creator_transcripts` and `regenerate_transcript`, as the owner decided on 2026-11-02. The retired count is 34. Keep the camelCase spelling of `findRecommendations`.
- NEVER: Run a statement against document, passage or research rows from a dead-name answer, or add a scope check to it.
- NEVER: Add a catch-all for unknown names: `no_such_tool` keeps the SDK's own answer.
- NEVER: List an alias or `delete_document`, read a private SDK field, or tell a caller to pass a pre-split session id on.
- NEVER: Register a dead name with an input schema: a call with missing arguments would answer `Input validation error` instead of the stated answer.
- STRICTLY: The key check stays first: a bad key gets HTTP `401` `KEY_UNKNOWN`, never a dead-name answer.
- STRICTLY: Run this proof with no wrangler environment selected. It needs no provider and no write, and it holds on a door whose `DOOR_MODE` is `read-only`, because the answers write nothing.
- STRICTLY: Read the 49 names from `tests/harness/pre-split/tools.json` in the test, so the sweep covers the capture and not a second copy of the list.
- STRICTLY: Match on the text and the code: an unknown name is also `isError` true, so `isError` alone cannot tell retired from unknown.

## SPECIFICATION

**Objective:** Make each of the 36 pre-split names that no longer run, and the 6 retired aliases, answer at the door by name, saying where the tool moved or that it will not return.

**Success state:** `door-tool-answers.test.ts` passes both flows: `search_research` and `get_research_session` answer `TOOL_MOVED` naming `hybrid_search`; 34 of 34 retired names and 6 of 6 aliases answer `TOOL_RETIRED` with their own name and `will not return`; `documents` still holds 0 rows; `no_such_tool` answers `MCP error -32602: Tool no_such_tool not found`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **dead_name_door** (cli): A fresh archive from `startDoor()` with no wrangler environment selected: this proof needs no provider and no write. `holo clients issue ans-reader --scopes archive:read --local` has printed one `secret:` line.
  - 1 `client_keys` row: `ans-reader`
  - `documents` holds 0 rows
  - `tools.json` from DOOR-001 holds 49 entries

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A moved tool says where it went [PRIMARY]

**GIVEN** a fresh door with no wrangler environment selected and one client, `ans-reader`, issued with `archive:read` by the real CLI  
**WHEN** `ans-reader` calls `search_research` with a query, and `get_research_session` with and without a session id, then lists the tools  
**THEN** each call answers `isError` true and code `TOOL_MOVED`, naming `hybrid_search`; the session answer says to search by topic; `tools/list` holds 2 entries that start `[MOVED`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-RETR02-moved-tool-answers-where` |
| Test file | `packages/archive/tests/sprint-02/door-tool-answers.test.ts` |
| Test function | `FLOW-RETR02-moved-tool-answers-where` |
| Tier | `e2e` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where` |
| Positive example | `search_research` with `{"query":"heliograph"}` answers code `TOOL_MOVED` naming `hybrid_search` |
| RED input | on the Sprint 01 door each moved name answers `MCP error -32602: Tool <name> not found` |

SCENARIO_SUMMARY: A read-only key on a fresh door calls both moved names and reads `TOOL_MOVED` naming `hybrid_search`, with both names still listed.

### AC-2 — A retired tool says it will not return, and nothing else is swept up [PRIMARY]

**GIVEN** the same door and client, and the 49 names in `tests/harness/pre-split/tools.json`  
**WHEN** `ans-reader` calls each of the 34 retired names and the 6 retired aliases, then `add_subscription` and `shop_products` with real arguments, then `no_such_tool`, and a bad key calls `add_subscription`  
**THEN** 40 of 40 names answer code `TOOL_RETIRED` with `will not return`; `documents` still holds `0` rows; `no_such_tool` answers `MCP error -32602: Tool no_such_tool not found`; the bad key answers HTTP `401` `KEY_UNKNOWN`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-RETR02-retired-tool-plain` |
| Test file | `packages/archive/tests/sprint-02/door-tool-answers.test.ts` |
| Test function | `FLOW-RETR02-retired-tool-plain` |
| Tier | `e2e` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain` |
| Positive example | `add_subscription` with `{"sourceType":"youtube","identifier":"heliograph"}` answers code `TOOL_RETIRED` with `will not return` |
| RED input | on the Sprint 01 door `add_subscription` answers `MCP error -32602: Tool add_subscription not found` |

SCENARIO_SUMMARY: A read-only key sweeps 34 retired names and 6 aliases, each reading `TOOL_RETIRED` and `will not return`, while an unrelated name and a bad key keep their own answers.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | Code `TOOL_MOVED` and the name `hybrid_search` are in the answer when `ans-reader` calls `search_research` with a query. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where` |
| TC-2 | The action names `hybrid_search`, `topic` and `deep_research_result` when `ans-reader` calls `get_research_session` with a session id. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where` |
| TC-3 | `get_research_session` answers code `TOOL_MOVED` when it is called with no arguments. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where` |
| TC-4 | `tools/list` holds 2 entries whose description starts `[MOVED` when `ans-reader` lists the tools. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where` |
| TC-5 | 34 of 34 retired names answer code `TOOL_RETIRED` with their own name and `will not return` when called with no arguments. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain` |
| TC-6 | 6 of 6 aliases answer code `TOOL_RETIRED` when called through the SDK client. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain` |
| TC-7 | `tools/list` holds 0 alias names when `ans-reader` lists the tools. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain` |
| TC-8 | `documents` holds `0` rows when `add_subscription` has answered a call with real arguments. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain` |
| TC-9 | `no_such_tool` answers `MCP error -32602: Tool no_such_tool not found` when `ans-reader` calls it. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain` |
| TC-10 | A bad key answers HTTP `401` with `KEY_UNKNOWN` when it posts `tools/call` for `add_subscription`. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain` |

## READING LIST (canonical pattern first)

- packages/platform/src/tools/registry.ts :56-73 — the alias table; only the six aliases 04-api-design names retire here
- packages/platform/src/tools/registry.ts :125-426 — all 49 names, grouped by the workload that names each retirement
- packages/platform/src/mcp/gateway.ts :12-73 — the device registers listTools ids only, so an alias answers not found there today
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :72-85 — the classification this table copies
- .spec/prds/archive-fulcrum-split/09-uc-retr.md :30-38 — UC-RETR-02 and its 3 acceptance criteria
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :190-196 — T-RETR-005 and T-RETR-006
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-006.md :44-52 — how `delete_document` registers through the SDK and how the public list handler is built; this task extends that list
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-004.md :23-33 — the `{code, message, action}` envelope in errors.ts
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-001.md :40-48 — tools.json, the source of the 49 names

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/dispositions.ts (NEW)
- packages/archive/src/door/endpoint.ts (MODIFY)
- packages/archive/tests/sprint-02/door-tool-answers.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/src/door/catalog.ts - a dead name is never an executable catalog row
- packages/archive/src/door/admission.ts and packages/archive/src/door/reserved-denials.ts - DOOR-006's; `delete_document` stays unlisted and unchanged
- packages/archive/src/door/tools/** - a dead-name answer reaches no tool handler
- packages/archive/tests/harness/** - shared helpers and DOOR-001's capture are used as they are
- packages/platform/** and packages/web/** - the device and the cockpit are read, never changed

## CAPABILITY CHAIN

- **touches**: none
- **prd**: UC-RETR-02, T-RETR-005, T-RETR-006, 04-api-design.md#breaking-changes
- **provide**: `dispositions.ts`: one frozen row for each of the 2 moved names, 34 retired names and 6 retired aliases: name, kind, workload or destination, answer
- **provide**: `tools/list` entries for the 36 dead names, each with `readOnlyHint: true` and a `[MOVED`/`[RETIRED` description; aliases are not listed
- **consume**: `createDoorServer`, its public `tools/list` handler and the reserved-name registration in `endpoint.ts` (DOOR-004, DOOR-006)
- **consume**: `refusal` and `toolFailure`, the `{code, message, action}` envelope in `errors.ts` (DOOR-004)
- **consume**: `tests/harness/pre-split/tools.json` (DOOR-001)
- **consume**: `startDoor()`, `connectClient()`, `rawPost()` (DOOR-016); `holo()`, `d1Rows()` (CLI-102)
- **boundary_contract**: the key check runs first: a bad key gets `KEY_UNKNOWN`, never a retired answer
- **boundary_contract**: a dead-name answer reads and writes no content and needs no scope
- **boundary_contract**: `delete_document` stays unlisted and unchanged
- **boundary_contract**: any other unknown name keeps the SDK default
- **boundary_contract**: `get_research_session`'s answer never tells a caller to pass the old id on: the archive cannot resolve it

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Breaking changes)
- ~/Projects/brain/docs/mcp-rules/maintenance.md (Deprecation Flow)
- ~/Projects/brain/docs/mcp-rules/tools.md (isError for expected failures, annotations)

**Interaction notes**

- THE TABLE, BY WORKLOAD. subscriptions: `add_subscription`, `remove_subscription`, `list_subscriptions`, `check_subscriptions`, `get_subscription_content`, `set_subscription_filter`, `get_subscription_filters`, plus aliases `subscribe`, `unsubscribe`. toolbelt: `store_tool`, `search_tools`, `get_tool`, `list_tools`, `update_tool`, `remove_tool`, plus alias `create_plan`. shop: `shop_products`, `get_shop_session`, `get_shop_listings`, plus alias `shop_search`. what's new: `get_whats_new_report`, `list_whats_new_reports`, plus alias `whats_new`. assimilation: `start_assimilation`, `approve_assimilation_plan`, `reject_assimilation_plan`, `get_assimilation_status`, `cancel_assimilation`, `steer_assimilation`, plus alias `assimilate`. audio transcripts: `assimilate_creator`, `get_creator_transcripts`, `regenerate_transcript`. improvements: `search_improvements`, `get_improvement`, `list_improvements`, `add_improvement`, `close_improvement`, `set_improvement_status`. recommendations: `findRecommendations`. moved: `search_research`, `get_research_session`.
- WHY LISTED: a client that checks the list before calling never reaches the door, so an unlisted dead name reads as a bare unknown-tool error. Aliases stay unlisted, as on the device, so gate steps 13 and 40 reach them with `curl`.
- NO INPUT SCHEMA: the handler reads no input, so the row registers with no `inputSchema` and a call answers with or without arguments. A loose Zod object would refuse a call that omits `arguments`, because `validateToolInput` parses it. List these names with `{ type: 'object' }`.
- ANSWER WORDS: a retired `action` reads `Remove <name> from your workflow; nothing replaces it.` `search_research`'s action says to call `hybrid_search` with the same query. A retired message must not contain the words `not found`, because gate step 40 checks for them.

**Pattern:**

```ts
// packages/archive/src/door/dispositions.ts
export type Disposition = { readonly name: string; readonly listed: boolean; readonly description: string; readonly answer: DoorRefusal };
export const dispositions: readonly Disposition[] = Object.freeze(rows);

// endpoint.ts, in createDoorServer, beside the catalog loop
for (const dead of dispositions) {
  server.registerTool(dead.name, { description: dead.description, annotations: { readOnlyHint: true } }, async () => toolFailure(dead.answer));
}
// the public tools/list handler: catalog definitions, then dispositions.filter((d) => d.listed)
```

**Pattern source:** packages/platform/src/tools/registry.ts:56-73 and 125-426 (the names); packages/archive/src/door/errors.ts (`refusal`, `toolFailure`)

**Anti-pattern:** A catch-all answer for every unknown name; a dead name with its old input schema; a scope check on a dead name; a second copy of the 49 names in the test; an answer that reads D1.

## AGENT INSTRUCTIONS (TDD Flow)

Read `endpoint.ts`, `errors.ts` and `tests/harness/pre-split/tools.json` as Sprint 01 left them. Write `door-tool-answers.test.ts` first and capture each flow's RED with `run_flow.py --expect red`: both fail because each dead name answers `Tool <name> not found`. Then write the table and the registration, and turn both GREEN with the locked commands. Never write the table before both REDs are on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED FLOW-RETR02-moved-tool-answers-where | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door --flow FLOW-RETR02-moved-tool-answers-where --expect red` | exit non-zero: `search_research` answers `Tool search_research not found` | the door as it stands before this task's code, with the test written |
| RED FLOW-RETR02-retired-tool-plain | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door --flow FLOW-RETR02-retired-tool-plain --expect red` | exit non-zero: `add_subscription` answers `Tool add_subscription not found` | the door as it stands before this task's code, with the test written |
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where` | exit 0 | `search_research` with `{"query":"heliograph"}` answers code `TOOL_MOVED` naming `hybrid_search` |
| GREEN AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain` | exit 0 | `add_subscription` with `{"sourceType":"youtube","identifier":"heliograph"}` answers code `TOOL_RETIRED` with `will not return` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/dispositions.ts packages/archive/src/door/endpoint.ts packages/archive/tests/sprint-02/door-tool-answers.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/archive` imports nothing from `packages/platform` or `packages/web` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: The door's tool surface is the MCP suite's domain, and this task is one table plus its SDK registration on the Sprint 01 endpoint.

## EVIDENCE GATES

- both flows' RED captures and GREEN evidence under `.tmp/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door/e2e-evidence/`
- the GREEN log holds one answer per dead name and holds no key
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Both flows ran against the real Worker on `wrangler dev` through the official SDK client, with each negative control failing the stated way
- The table holds exactly 2 moved names, 34 retired names and 6 aliases; `delete_document` is absent from `tools/list`
- A dead-name path reads no document, passage or research row: read the code, and the `documents` count in the proof
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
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

OWNER RULING, 2026-11-02: `assimilate_creator`, `get_creator_transcripts` and `regenerate_transcript` retire with the audio-transcripts workload. The retired count is 34.

CODE CHOICE: 04-api-design.md names no code for a moved tool and files it under the retired paragraph. The gate separates the two answers, so a moved name answers `TOOL_MOVED` in the same envelope.

COST OF LISTING: `tools/list` stays at 50 names instead of shrinking to 14. Today's device already lists 49, so no agent pays more than it does now.

ALIASES LEFT OUT: `searchTool`, `searchtool`, `browse_category`, `knowledge_base_stats`, `answer_question`, `find_recommendations` and `save_document` get no row. 04-api-design.md names none of them and the MCP door has never served them.

Sprint 01 tests this task changes (this task's write boundary gains them when Sprint 01 has landed and the task file is refreshed):

- DOOR-018 `tests/sprint-01/door018-reference-flow.e2e.test.ts` `DOOR-018-REFERENCE-FLOW`: `tools/list` names exactly 7 tools becomes 50 names on any door carrying this sprint.
- DOOR-006 `tests/sprint-01/door-admission.test.ts` `DOOR-006-RESERVED-REFUSAL`: available tools reach exactly seven and internal SDK registrations eight. Those counts become 50 available names and 59 registrations (50, plus `delete_document`, plus 8 aliases). The refusal is unchanged.
- DOOR-006 `DOOR-006-TOOLS-LIST-STABLE`: if it derives the expected names from the executable catalog alone, it must add the 36 dead names. No name of the 49 contains `client`, `key`, `issue` or `revoke`, and every dead name carries a boolean `readOnlyHint`.
- DOOR-006 `DOOR-006-RESERVED-REFUSAL` unknown-name case: its unrelated name must not be one of the 42 dead names or 2 aliases.
- Sprint 01 human steps 31 and 34 name seven tools, for anyone re-running that gate after this sprint.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "TOOL-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "dead_name_door": {
   "description": "A fresh archive from `startDoor()` with no wrangler environment selected: this proof needs no provider and no write. `holo clients issue ans-reader --scopes archive:read --local` has printed one `secret:` line.",
   "seed_method": "cli",
   "records": [
    "1 `client_keys` row: `ans-reader`",
    "`documents` holds 0 rows",
    "`tools.json` from DOOR-001 holds 49 entries"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a fresh door with no wrangler environment selected and one client, `ans-reader`, issued with `archive:read` by the real CLI WHEN `ans-reader` calls `search_research` with a query, and `get_research_session` with and without a session id, then lists the tools THEN each call answers `isError` true and code `TOOL_MOVED`, naming `hybrid_search`; the session answer says to search by topic; `tools/list` holds 2 entries that start `[MOVED`",
   "flow_ref": "FLOW-RETR02-moved-tool-answers-where",
   "test_file": "packages/archive/tests/sprint-02/door-tool-answers.test.ts",
   "test_function": "FLOW-RETR02-moved-tool-answers-where",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where",
   "positive_example": "`search_research` with `{\"query\":\"heliograph\"}` answers code `TOOL_MOVED` naming `hybrid_search`",
   "red_input": "on the Sprint 01 door each moved name answers `MCP error -32602: Tool <name> not found`",
   "test_tier": "e2e",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the disposition table is removed, so each moved name answers `MCP error -32602: Tool <name> not found`",
      "a static answer names no destination, so `hybrid_search` is absent from the message",
      "a moved name is left out of `tools/list`, so a client that checks the list never reaches the door"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout"
     ],
     "examples": [
      "the JSON text of the `search_research` answer",
      "the two `[MOVED` entries from `tools/list`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a real MCP client calling a moved name reads where it went, by name, and can then call that destination",
     "examples": [
      "a frozen table of dead names registered through `server.registerTool` and listed by the public list handler"
     ]
    },
    "cases": [
     {
      "start_ref": "dead_name_door",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `ans-reader`, call `search_research` with `{\"query\":\"heliograph\"}` through `connectClient()`",
        "parse the JSON in `content[0].text`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`isError` is `true` and `code` is `TOOL_MOVED`",
        "`message` names `search_research` and `hybrid_search`",
        "`action` names `hybrid_search`"
       ],
       "must_not_observe": [
        "`MCP error -32602`",
        "an empty `action`",
        "code `TOOL_RETIRED` on a moved name"
       ]
      }
     },
     {
      "start_ref": "dead_name_door",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `ans-reader`, call `get_research_session` with `{\"sessionId\":\"00000000-0000-4000-8000-000000000001\"}`",
        "call `get_research_session` again with no arguments",
        "call `tools/list` and read both moved entries"
       ]
      },
      "end_state": {
       "must_observe": [
        "both calls answer code `TOOL_MOVED`; `message` says a pre-split session id cannot be looked up here, and `action` names `hybrid_search`, the word `topic` and `deep_research_result`",
        "`tools/list` holds 2 entries whose `description` starts `[MOVED`, each with `readOnlyHint` `true`"
       ],
       "must_not_observe": [
        "`Input validation error`",
        "an empty `description`",
        "`KEY_SCOPE_MISSING`"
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
   "primary": true,
   "description": "GIVEN the same door and client, and the 49 names in `tests/harness/pre-split/tools.json` WHEN `ans-reader` calls each of the 34 retired names and the 6 retired aliases, then `add_subscription` and `shop_products` with real arguments, then `no_such_tool`, and a bad key calls `add_subscription` THEN 40 of 40 names answer code `TOOL_RETIRED` with `will not return`; `documents` still holds `0` rows; `no_such_tool` answers `MCP error -32602: Tool no_such_tool not found`; the bad key answers HTTP `401` `KEY_UNKNOWN`",
   "flow_ref": "FLOW-RETR02-retired-tool-plain",
   "test_file": "packages/archive/tests/sprint-02/door-tool-answers.test.ts",
   "test_function": "FLOW-RETR02-retired-tool-plain",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain",
   "positive_example": "`add_subscription` with `{\"sourceType\":\"youtube\",\"identifier\":\"heliograph\"}` answers code `TOOL_RETIRED` with `will not return`",
   "red_input": "on the Sprint 01 door `add_subscription` answers `MCP error -32602: Tool add_subscription not found`",
   "test_tier": "e2e",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the disposition table is removed, so each name answers `Tool <name> not found`",
      "a stub answers `TOOL_RETIRED` for every unknown name, so `no_such_tool` answers it too",
      "a hardcoded answer names no tool, so the name check fails",
      "a retired name is checked for a scope, so the read-only key reads `KEY_SCOPE_MISSING`"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout",
      "db_query"
     ],
     "examples": [
      "34 lines of `<name> TOOL_RETIRED`",
      "`SELECT count(*) AS n FROM documents` reading 0"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves every retired pre-split name answers a stated will-not-return refusal and that other unknown names are not swept up",
     "examples": [
      "the same table holding the 6 alias rows, registered and left out of the list"
     ]
    },
    "cases": [
     {
      "start_ref": "dead_name_door",
      "action": {
       "actor": "api_client",
       "steps": [
        "read the 49 names from `packages/archive/tests/harness/pre-split/tools.json`, remove the 13 surviving names and the 2 moved names",
        "as `ans-reader`, call each remaining name with no arguments through `connectClient()`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`34` names remain and `34` of 34 answers have `isError` `true` and code `TOOL_RETIRED`",
        "each `message` holds that tool's own name and `will not return`"
       ],
       "must_not_observe": [
        "`Tool <name> not found`",
        "`KEY_SCOPE_MISSING`",
        "an empty `message`"
       ]
      }
     },
     {
      "start_ref": "dead_name_door",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `ans-reader`, call each of `subscribe`, `unsubscribe`, `create_plan`, `shop_search`, `whats_new`, `assimilate` with the SDK client, which does not check the list",
        "call `tools/list`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`6` of 6 aliases answer code `TOOL_RETIRED`",
        "`tools/list` holds 0 of those 6 alias names and 34 entries whose `description` starts `[RETIRED`"
       ],
       "must_not_observe": [
        "`Tool subscribe not found`",
        "an empty `tools` array"
       ]
      }
     },
     {
      "start_ref": "dead_name_door",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `ans-reader`, call `add_subscription` with `{\"sourceType\":\"youtube\",\"identifier\":\"heliograph\"}` and `shop_products` with `{\"query\":\"heliograph mirror\"}`",
        "run `SELECT count(*) AS n FROM documents` through `d1Rows()`"
       ]
      },
      "end_state": {
       "must_observe": [
        "both answer code `TOOL_RETIRED`",
        "`documents` still holds `0` rows"
       ],
       "must_not_observe": [
        "a `sessionId` or `documentId` in either answer",
        "an empty answer"
       ]
      }
     },
     {
      "start_ref": "dead_name_door",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `ans-reader`, call `no_such_tool` through the SDK client",
        "POST `tools/call` for `add_subscription` with the bearer `holo_not-a-real-key` through `rawPost()`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`no_such_tool` answers `MCP error -32602: Tool no_such_tool not found`",
        "the bad key answers HTTP `401` with `KEY_UNKNOWN`"
       ],
       "must_not_observe": [
        "`TOOL_RETIRED` in either answer",
        "an empty body"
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
   "description": "Code `TOOL_MOVED` and the name `hybrid_search` are in the answer when `ans-reader` calls `search_research` with a query.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where",
   "positive_example": "`search_research` with `{\"query\":\"heliograph\"}`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The action names `hybrid_search`, `topic` and `deep_research_result` when `ans-reader` calls `get_research_session` with a session id.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where",
   "positive_example": "`get_research_session` with a uuid"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`get_research_session` answers code `TOOL_MOVED` when it is called with no arguments.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where",
   "positive_example": "`callTool({ name: 'get_research_session' })`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`tools/list` holds 2 entries whose description starts `[MOVED` when `ans-reader` lists the tools.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where",
   "positive_example": "`tools/list` on the SDK client"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "34 of 34 retired names answer code `TOOL_RETIRED` with their own name and `will not return` when called with no arguments.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain",
   "positive_example": "each name left after removing 13 surviving and 2 moved names from the capture"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "6 of 6 aliases answer code `TOOL_RETIRED` when called through the SDK client.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain",
   "positive_example": "`subscribe` through `client.callTool`"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "`tools/list` holds 0 alias names when `ans-reader` lists the tools.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain",
   "positive_example": "`tools/list` on the SDK client"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "`documents` holds `0` rows when `add_subscription` has answered a call with real arguments.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain",
   "positive_example": "`add_subscription` with `{\"sourceType\":\"youtube\",\"identifier\":\"heliograph\"}`"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "`no_such_tool` answers `MCP error -32602: Tool no_such_tool not found` when `ans-reader` calls it.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain",
   "positive_example": "`callTool({ name: 'no_such_tool' })`"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "A bad key answers HTTP `401` with `KEY_UNKNOWN` when it posts `tools/call` for `add_subscription`.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain",
   "positive_example": "`rawPost` with the bearer `holo_not-a-real-key`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/dispositions.ts (NEW)",
   "packages/archive/src/door/endpoint.ts (MODIFY)",
   "packages/archive/tests/sprint-02/door-tool-answers.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/src/door/catalog.ts - a dead name is never an executable catalog row",
   "packages/archive/src/door/admission.ts and packages/archive/src/door/reserved-denials.ts - DOOR-006's; `delete_document` stays unlisted and unchanged",
   "packages/archive/src/door/tools/** - a dead-name answer reaches no tool handler",
   "packages/archive/tests/harness/** - shared helpers and DOOR-001's capture are used as they are",
   "packages/platform/** and packages/web/** - the device and the cockpit are read, never changed"
  ]
 },
 "exclusive_resources": [
  "port:archive-dev"
 ],
 "integration_obligations": [
  {
   "id": "IO-FLOW-RETR02-moved-tool-answers-where",
   "owner_task_id": "TOOL-001",
   "flow_ref": "FLOW-RETR02-moved-tool-answers-where",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when the locked command for FLOW-RETR02-moved-tool-answers-where exits 0 on the trunk, with both moved names answering `TOOL_MOVED` and naming `hybrid_search`.",
   "available_after": [
    "TOOL-001"
   ],
   "required_by": [],
   "recheck_on": [],
   "recheck_paths": [
    "packages/archive/src/door/dispositions.ts",
    "packages/archive/src/door/endpoint.ts",
    "packages/archive/tests/sprint-02/door-tool-answers.test.ts"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "TOOL-001",
     "flow_ref": "FLOW-RETR02-moved-tool-answers-where",
     "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-moved-tool-answers-where"
    }
   ]
  },
  {
   "id": "IO-FLOW-RETR02-retired-tool-plain",
   "owner_task_id": "TOOL-001",
   "flow_ref": "FLOW-RETR02-retired-tool-plain",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when the locked command for FLOW-RETR02-retired-tool-plain exits 0 on the trunk, with 34 retired names and 6 aliases answering `TOOL_RETIRED` and `no_such_tool` keeping the SDK answer.",
   "available_after": [
    "TOOL-001"
   ],
   "required_by": [],
   "recheck_on": [],
   "recheck_paths": [
    "packages/archive/src/door/dispositions.ts",
    "packages/archive/src/door/endpoint.ts",
    "packages/archive/tests/sprint-02/door-tool-answers.test.ts"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "TOOL-001",
     "flow_ref": "FLOW-RETR02-retired-tool-plain",
     "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-tool-answers.test.ts -t FLOW-RETR02-retired-tool-plain"
    }
   ]
  }
 ]
}
-->

## Handoff

```json
{
  "task": "TOOL-001",
  "commit_sha": "39b9a202bba57d3aef91571027cbe9314b3d5047",
  "done": "Remediation of both blocking evidence findings; behavior is unchanged. Each flow in `packages/archive/tests/sprint-02/door-tool-answers.test.ts` now writes its declared artifact (`.tmp/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door/e2e-evidence/<flow-id>.json`) after its assertions pass, built only from what the run observed: the moved flow records the three moved answers (`search_research` with a query, `get_research_session` with the pre-split session id and with no arguments) plus the two `[MOVED` list entries with their `readOnlyHint`; the retired flow records all 34 retired answers, all 6 alias answers, the list counts (`retired_entries`, `alias_names_listed`, `delete_document_listed`, `retired_names_missing`), the two with-real-arguments answers, the `SELECT count(*) AS n FROM documents` rows before and after, and both negative controls (`no_such_tool` text, bad-key 401 `KEY_UNKNOWN`). Nothing is canned and no key, hash or bearer is written. The RED proofs were produced by the locked runner, not by hand: a throwaway worktree at base fb4ff638ac976fc81f3990aa026bf90a3c2b2c59 carrying only the delivered test ran `run_flow.py --expect red`, which captured both `RUN-FLOW ... expect=red cmd_sha=... @@GATE-EXIT=1@@` logs at their declared `red_proof` paths; those two captures were copied to the same declared paths under the candidate. With both in place, the locked runner at the candidate reports `exit=0 artifact_fresh=True surface_ok=True coldboot_ok=True red_proof_ok=True → PASS` for both owned flows at head 1f5e2188, and both AC verify commands exit 0 with their artifacts written. `pnpm typecheck` and `pnpm lint` exit 0; the change is confined to the test file.",
  "deviations": [
    "The cycle-2 change is test-only: `dispositions.ts` and `endpoint.ts` are untouched, so the committed behavior is exactly the cycle-1 behavior the reviewer reproduced.",
    "The artifact writer runs after the assertions rather than in `afterAll` as `tests/sprint-01/cli-list-clients.test.ts` does, so an artifact on disk is by construction the product of a passing run; a failing run leaves the previous file untouched rather than writing a partial capture."
  ],
  "concerns": [
    "The fixed dev port 8791 is still the one fragility of this lane: two worktrees running these flows at once collide, and the harness refuses to kill a port it did not record. The RED capture for this cycle had to run in its own window for that reason.",
    "Run `run_flow` green last before a gate reads the evidence: its receipt overwrites the same file the test writes, so the declared path holds the observed artifact only until the next playback."
  ],
  "findings": [
    "`run_flow`'s evidence writer and the flow's declared `artifact` are the same path (`<root>/.tmp/<sprint-id>/e2e-evidence/<flow-id>.json`), so a green playback ends with the receipt on top of the test's own artifact. Freshness is unaffected because the fingerprint is taken before the receipt write, but anyone reading that file after a playback sees the receipt, not the capture.",
    "`red_proof_status` also accepts a copy at `<sprint_dir>/e2e-evidence/<flow-id>.red`. I deliberately did not write into `.spec/prds/.../sprint-02-.../` because that path is neither gitignored nor in this task's `write_allowed`; the declared `.tmp` path is sufficient and is what the reviewer named."
  ],
  "scope_impact": [],
  "feedback": [
    "The task's EVIDENCE GATES sentence ('.tmp/sprint-02-.../e2e-evidence/') and its per-AC `Verify` fields never say the test itself must write the artifact — only `human-flows.json` and `run_flow` know that. One line in the task file's AGENT INSTRUCTIONS ('the test writes its flow's declared artifact from what it observed') would have prevented the cycle-1 shortfall.",
    "Likewise, the AGENT INSTRUCTIONS say to capture each flow's RED with `run_flow.py --expect red`, while the `Verify` fields give the bare vitest command; following the second alone silently produces a red proof `run_flow` cannot read. Naming the runner as the only acceptable RED capture in the `Verify` column would close that gap."
  ]
}
```
