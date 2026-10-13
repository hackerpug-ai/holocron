# DOOR-006 — Admit a tool call only when the key's scopes name it

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: H
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: Backlog
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** After DOOR-010 any authenticated key can call any served tool. A read-only key can save a document, and a Fulcrum key can do everything the owner's agent can.

**Why it matters.** CAP-KEY-01 promises that a key does only what its scopes name. Gate steps 11, 19, 20 and 21 each read `KEY_SCOPE_MISSING` with the missing scope, step 31 reads the tool list as the Fulcrum key, and CFW-007's production write lock needs one decision point to extend.

**Current.** At HEAD 4f6ff66ec the device's only scope rule is a per-path table in `packages/platform/src/http/middleware/scoped-key.ts` (lines 90-114): a key is allowed a URL prefix, not a tool. No `admission.ts` exists. `catalog.ts` arrives with DOOR-010 and records each tool's required scope without checking it.

**Desired.** One admission function runs before every tool handler. A call whose scope the key lacks is refused with `KEY_SCOPE_MISSING`, the missing scope and the command that fixes it, and reaches no handler. A covered call proceeds. Every key sees the same tool list.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Ask one admission function before every tool handler, in the registration loop of `endpoint.ts`: the key's scopes hold the required scope of the tool's catalog row.
- MUST: Answer a missing scope as a tool result with `isError: true` and `code` `KEY_SCOPE_MISSING`, in DOOR-004's `{code, message, action}` envelope, naming the missing scope.
- MUST: Build the action as `holo clients issue <name> --scopes` followed by the key's scopes plus the missing one.
- MUST: Return the same `tools/list` to every key, built from the catalog, with a boolean `readOnlyHint` on every tool.
- MUST: Export `admit` as the single decision point, so that CFW-007 adds its production write lock after the scope check without a second gate.
- NEVER: Never run a handler or a D1 statement for a refused call.
- NEVER: Never filter `tools/list` by scope.
- NEVER: Never serve a tool that reads or changes a client row: no issue, list, revoke or key tool at the door.
- NEVER: Never write a client row with SQL in a test: the only writer is the real `holo clients issue --local`.
- STRICTLY: Read the required scope only from the tool's catalog row; `admission.ts` holds no tool name.
- STRICTLY: Edit `catalog.ts` only to export the row type that `admit` takes; DOOR-010's two rows keep their names, scopes and annotations.
- STRICTLY: Read D1 in tests only through `d1Rows()` with a `SELECT`; the seed document is saved through the door.

## SPECIFICATION

**Objective:** Admit a tool call at the cloud door only when the calling key's scopes hold the tool's required scope, refuse every other call by naming the missing scope and the fix, and show every key the same tool list.

**Success state:** `door-admission.test.ts` passes 2 tests: `adm-reader` and `adm-fulcrum` are each refused `store_document` with `KEY_SCOPE_MISSING` naming `archive:write` and `holo clients issue`, `documents` stays at 1 row and both still read `Admission target`; and all 3 keys receive the same tool names, each with a boolean `readOnlyHint`, with 0 client-management names.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **scoped_clients** (cli): On a fresh archive from `startDoor()`, three clients issued with the real CLI: `adm-agent` (archive:read,archive:write,share:manage,research:request), `adm-reader` (archive:read) and `adm-fulcrum` (archive:read,research:operate). As `adm-agent`, one document titled `Admission target` is saved through `store_document`.
  - `adm-reader`: MAY `read`
  - `adm-fulcrum`: MAY `read, deliver research`
  - `documents`: 1 row, `Admission target`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A key without the tool's scope is refused by name and stores nothing, while a key with the scope is served

**GIVEN** three clients issued with the real CLI, `adm-agent`, `adm-reader` (`archive:read`) and `adm-fulcrum` (`archive:read`, `research:operate`), and one document, `Admission target`, saved by `adm-agent`  
**WHEN** `adm-reader` and `adm-fulcrum` each call `store_document`, and then each call `get_document` on the `Admission target` id  
**THEN** both saves answer `isError` `true` with `code` `KEY_SCOPE_MISSING`, the missing scope `archive:write` and the action `holo clients issue`; `documents` still holds exactly `1` row; both reads return `structuredContent` with title `Admission target`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-admission.test.ts` |
| Test function | `DOOR-006-SCOPE-MISSING` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - the admission check is removed, so the read-only key's save lands
  - admission is a stub that refuses every call, including the scoped reads
  - the refusal is a hardcoded text that names no scope
- **evidence**: api_response, db_query (capture required: True)
- **build proof**: anything that proves a tool call is admitted only when the key's scopes cover the tool, that a refusal names the missing scope and the fix, and that a refused write stores nothing
- **case 1** — start `scoped_clients` · actor: api_client
  - step: as `adm-reader`, call `store_document` with title `Refused save`
  - step: as `adm-fulcrum`, call `store_document` with title `Refused save 2`
  - step: count `documents` rows in local D1
  - must_observe: both calls answer `isError` `true` with `code` `KEY_SCOPE_MISSING`
  - must_observe: each refusal names the missing scope `archive:write` and the action `holo clients issue`
  - must_observe: `documents` still holds exactly `1` row
  - must_not_observe: a `documentId` in either refusal
  - must_not_observe: a `documents` count of `2` or more
  - must_not_observe: an empty error text
- **case 2** — start `scoped_clients` · actor: api_client
  - step: as `adm-reader`, call `get_document` on the `Admission target` id
  - step: as `adm-fulcrum`, call the same
  - must_observe: both reads return `structuredContent` with title `Admission target`
  - must_not_observe: `KEY_SCOPE_MISSING` for a key that holds `archive:read`
  - must_not_observe: an empty result

</details>

### AC-2 — Every key sees the same served tools, each marked as reading or writing, and none manages clients

**GIVEN** the same three clients, with three different scope lists  
**WHEN** each of the `3` keys calls `tools/list`  
**THEN** all `3` keys receive the same tool names, including `store_document` and `get_document`; every tool carries a boolean `annotations.readOnlyHint`, `false` on `store_document` and `true` on `get_document`; `0` names contain `client`, `key`, `issue` or `revoke`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-admission.test.ts` |
| Test function | `DOOR-006-TOOLS-LIST-STABLE` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - `tools/list` is filtered by scope, so keys see different names
  - the catalog row for `store_document` has `readOnlyHint` absent
  - the list is a hardcoded array that is not built from the catalog
- **evidence**: api_response (capture required: True)
- **build proof**: anything that proves every key sees the same served tools, each marked as reading or writing, and that no served tool manages clients
- **case 1** — start `scoped_clients` · actor: api_client
  - step: call `tools/list` as `adm-agent`, `adm-reader` and `adm-fulcrum`
  - must_observe: all `3` keys receive the same tool names
  - must_observe: the names include `store_document` and `get_document`
  - must_observe: every listed tool carries a boolean `annotations.readOnlyHint`: `false` on `store_document`, `true` on `get_document`
  - must_observe: the count of listed names containing `client`, `key`, `issue` or `revoke` is `0`
  - must_not_observe: a shorter list for the read-only key
  - must_not_observe: an empty tool list
  - must_not_observe: a tool with no `readOnlyHint`

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `store_document` answers `isError` true with `code` `KEY_SCOPE_MISSING` and the scope `archive:write` when the calling key holds only `archive:read`. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING` |
| TC-2 | `documents` holds exactly 1 row when 2 refused `store_document` calls have been made. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING` |
| TC-3 | The refusal text contains `holo clients issue` when a call is refused for a missing scope. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING` |
| TC-4 | `get_document` returns `structuredContent` when the calling key holds `archive:read` and lacks `archive:write`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING` |
| TC-5 | `tools/list` returns the same tool names when it is called with 3 keys that hold different scopes. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` |
| TC-6 | Every listed tool carries a boolean `annotations.readOnlyHint` when `tools/list` is called. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` |
| TC-7 | 0 listed tool names contain `client`, `key`, `issue` or `revoke` when `tools/list` is called. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :47-52 — admission is default-deny: a tool is allowed only when a table names it for that credential
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :66-70 — T-CLIENT-005: a Fulcrum key pushes, searches and reads, and is refused share, withdraw and delete by missing scope
- packages/platform/src/http/middleware/scoped-key.ts :90-114 — today's per-path scope table, the coarse rule that per-tool scopes replace
- packages/platform/src/mcp/gateway.ts :15-69 — where a handler is invoked and how a refusal becomes an isError result with a code

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/admission.ts (NEW)
- packages/archive/src/door/endpoint.ts (MODIFY)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/tests/sprint-01/door-admission.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/** - the cockpit is untouched
- packages/platform/src/mcp/** and packages/platform/src/http/** - the device door is read as the pattern, never changed
- packages/platform/src/cli/** - the CLI is mastra-planner's; a client row is written only by running it
- packages/archive/src/door/auth.ts, packages/archive/src/door/tools/** - DOOR-005's and DOOR-010's; admission wraps the handlers and edits none
- packages/archive/tests/harness/** - shared helpers are used as they are
- packages/archive/migrations/** - DOOR-003's schema is read, never changed

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01
- **provide**: `admit(client, row)`: the one decision asked before every tool handler
- **provide**: `KEY_SCOPE_MISSING` as an `isError` tool result naming the missing scope and the action `holo clients issue`
- **provide**: `tools/list` identical for every key, with a boolean `readOnlyHint` on every tool
- **provide**: the one decision point that CFW-007 extends, after the scope check, with the production write lock
- **consume**: the authenticated client context with its scopes (DOOR-005)
- **consume**: `catalog.ts`: each tool's required scope and annotations (DOOR-010)
- **consume**: `store_document` and `get_document` (DOOR-010), the real tools that admission refuses and admits
- **consume**: the `{code, message, action}` refusal envelope from `errors.ts` (DOOR-004)
- **consume**: `startDoor()` and `connectClient()` (DOOR-016); `holo()` and `d1Rows()` (CLI-102); `holo clients issue --local` (DOOR-007)
- **boundary_contract**: admission is default-deny: a tool is served only when the catalog names it and the key's scopes hold its required scope
- **boundary_contract**: a refused call runs no handler and stores nothing
- **boundary_contract**: `tools/list` is the same for every key; the refusal happens at the call
- **boundary_contract**: the refusal is a tool result with `isError: true`, not an HTTP status: the key itself is valid
- **boundary_contract**: no served tool reads or changes a client row; clients are managed by the CLI alone

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Admission is default-deny)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-KEY-01)
- ~/Projects/brain/docs/mcp-rules/security.md (a scope per tool)
- ~/Projects/brain/docs/mcp-rules/tools.md (isError for expected failures, annotations)

**Interaction notes**

- ORDER IN THE ENDPOINT: the key check (DOOR-005), then `admit(client, row)`, then the handler. A refused call returns before the handler is invoked.
- ONE WRAP: call `admit` inside the registration loop, so a tool added to the catalog later is covered with no new code.
- UNKNOWN TOOL: a name the catalog does not hold is never registered, so the SDK refuses it before any handler runs. That is the default-deny half; `admit` adds the scope half.
- CFW-007 SEAM: `admit` returns a decision object. CFW-007 edits `admission.ts` to add the production write lock after the scope check, keyed on the row's `readOnlyHint`.
- LIST: `tools/list` comes from the SDK's registered tools. Add no scope filter to it.

**Pattern:**

```ts
export function admit(client: Client, row: CatalogRow): Admission {
  if (!client.scopes.includes(row.scope)) {
    return { admitted: false, refusal: {
      code: 'KEY_SCOPE_MISSING',
      message: `Client ${client.name} lacks the scope ${row.scope}, which ${row.name} requires.`,
      action: `holo clients issue ${client.name} --scopes ${[...client.scopes, row.scope].join(',')}` } };
  }
  return { admitted: true };
}
// endpoint.ts, inside the registration loop
const decision = admit(ctx.client, row);
return decision.admitted ? place(row.handler(input, ctx)) : refuse(decision.refusal);
```

**Pattern source:** `packages/platform/src/mcp/gateway.ts:15-69 (where a handler is invoked and a refusal becomes an isError result); packages/platform/src/http/middleware/scoped-key.ts:90-114 (the per-path table this replaces)`

**Anti-pattern:** A scope check inside each handler; a `tools/list` filtered per key; a refusal thrown as a protocol error or sent as HTTP `403`; a list of tool names inside `admission.ts`; a second gate for CFW-007 beside `admit`; a client-management tool at the door.

## AGENT INSTRUCTIONS (TDD Flow)

Write `door-admission.test.ts` FIRST with its two tests and run it. AC-1 fails: both refused saves land and `documents` holds 3 rows. AC-2 is expected to pass already on DOOR-010's catalog; it guards that admission never filters the list. Save that run under `.tmp/DOOR-006/cycle-1/red/`. Then write `admit`, call it in the registration loop of `endpoint.ts`, and run both tests GREEN. Last, prove AC-2's negative control once: delete `readOnlyHint` from one catalog row, watch `DOOR-006-TOOLS-LIST-STABLE` fail, restore the row, and save both runs.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED then GREEN (AC-1) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING` | exit 1 before `admission.ts` exists, because both saves land; exit 0 with 1 test passed after |
| GREEN (AC-2) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` | exit 0 with 1 test passed |
| negative control (AC-2) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` | exit 1 while one catalog row has `readOnlyHint` deleted; exit 0 after the row is restored |
| regression (documents) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER` | exit 0: a key that holds `archive:write` still saves and reads |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/admission.ts packages/archive/src/door/endpoint.ts packages/archive/src/door/catalog.ts packages/archive/tests/sprint-01/door-admission.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: CAP-KEY-01 names mcp-implementer; per-tool admission at the MCP door is this suite's role.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-006/cycle-N/`
- the `KEY_SCOPE_MISSING` result and the `SELECT count(*) FROM documents` row from the GREEN run
- the three `tools/list` results side by side
- the failing and restored runs of AC-2's negative control
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Both ACs ran against the real `wrangler dev` Worker with clients issued by the real CLI, and their negative controls fail the stated way
- One admission function, called in the registration loop before every handler; no scope check lives in a handler
- A refused call reaches no handler and no D1 statement
- `tools/list` is not filtered by scope, and no served tool manages clients
- security-reviewer has reviewed this task: it is the door's authorization boundary (CAP-KEY-01)
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-010
- Blocks: CFW-007, DOOR-011

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/mcp-rules/security.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- GATE STEPS: steps 7, 9, 11, 13, 14, 19, 20, 21, 24, 31 and 35 exercise this task. Steps 11 and 21 read `KEY_SCOPE_MISSING` and `archive:write`; steps 19 and 20 read it with `share:manage`; step 31 reads the tool list as the Fulcrum key.
- AC-2 AT RED: `DOOR-006-TOOLS-LIST-STABLE` is expected to pass on DOOR-010's catalog before any code of this task exists. The RED evidence of this task is AC-1; AC-2's negative control is proven by the one-row mutation in the agent instructions.
- NO-SCOPE CLIENT: `holo clients issue` refuses an empty scope list, so a client with no scope cannot be seeded here. The fusion round moved that case to DOOR-020, which seeds it with `import-legacy --scopes none`.
- ORDER: this task lands one wave after DOOR-010, so that admission has a real write tool to refuse. From this task on, no key can call a tool that its scopes do not cover.
- CFW-007: the production write lock is CFW-007's edit to `admission.ts`, after the scope check. This task adds no lock.
- REVIEW: the committed plan asks security-reviewer to review this task beside mcp-reviewer.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "DOOR-006", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"scoped_clients": {"description": "On a fresh archive from `startDoor()`, three clients issued with the real CLI: `adm-agent` (archive:read,archive:write,share:manage,research:request), `adm-reader` (archive:read) and `adm-fulcrum` (archive:read,research:operate). As `adm-agent`, one document titled `Admission target` is saved through `store_document`.", "seed_method": "cli", "records": ["`adm-reader`: MAY `read`", "`adm-fulcrum`: MAY `read, deliver research`", "`documents`: 1 row, `Admission target`"]}}, "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN three clients issued with the real CLI, `adm-agent`, `adm-reader` (`archive:read`) and `adm-fulcrum` (`archive:read`, `research:operate`), and one document, `Admission target`, saved by `adm-agent` WHEN `adm-reader` and `adm-fulcrum` each call `store_document`, and then each call `get_document` on the `Admission target` id THEN both saves answer `isError` `true` with `code` `KEY_SCOPE_MISSING`, the missing scope `archive:write` and the action `holo clients issue`; `documents` still holds exactly `1` row; both reads return `structuredContent` with title `Admission target`", "flow_ref": null, "test_file": "packages/archive/tests/sprint-01/door-admission.test.ts", "test_function": "DOOR-006-SCOPE-MISSING", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING", "test_tier": "integration", "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI", "topology": "single-node", "negative_control": {"would_fail_if": ["the admission check is removed, so the read-only key's save lands", "admission is a stub that refuses every call, including the scoped reads", "the refusal is a hardcoded text that names no scope"]}, "evidence": {"forms": ["api_response", "db_query"], "examples": ["the `KEY_SCOPE_MISSING` result", "`SELECT count(*) FROM documents`"], "required_capture": true}, "build_proof": {"range": "anything that proves a tool call is admitted only when the key's scopes cover the tool, that a refusal names the missing scope and the fix, and that a refused write stores nothing", "examples": ["one admission function asked before every handler: tool known, then scope covered"]}, "cases": [{"start_ref": "scoped_clients", "action": {"actor": "api_client", "steps": ["as `adm-reader`, call `store_document` with title `Refused save`", "as `adm-fulcrum`, call `store_document` with title `Refused save 2`", "count `documents` rows in local D1"]}, "end_state": {"must_observe": ["both calls answer `isError` `true` with `code` `KEY_SCOPE_MISSING`", "each refusal names the missing scope `archive:write` and the action `holo clients issue`", "`documents` still holds exactly `1` row"], "must_not_observe": ["a `documentId` in either refusal", "a `documents` count of `2` or more", "an empty error text"]}}, {"start_ref": "scoped_clients", "action": {"actor": "api_client", "steps": ["as `adm-reader`, call `get_document` on the `Admission target` id", "as `adm-fulcrum`, call the same"]}, "end_state": {"must_observe": ["both reads return `structuredContent` with title `Admission target`"], "must_not_observe": ["`KEY_SCOPE_MISSING` for a key that holds `archive:read`", "an empty result"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the same three clients, with three different scope lists WHEN each of the `3` keys calls `tools/list` THEN all `3` keys receive the same tool names, including `store_document` and `get_document`; every tool carries a boolean `annotations.readOnlyHint`, `false` on `store_document` and `true` on `get_document`; `0` names contain `client`, `key`, `issue` or `revoke`", "flow_ref": null, "test_file": "packages/archive/tests/sprint-01/door-admission.test.ts", "test_function": "DOOR-006-TOOLS-LIST-STABLE", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE", "test_tier": "integration", "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI", "topology": "single-node", "negative_control": {"would_fail_if": ["`tools/list` is filtered by scope, so keys see different names", "the catalog row for `store_document` has `readOnlyHint` absent", "the list is a hardcoded array that is not built from the catalog"]}, "evidence": {"forms": ["api_response"], "examples": ["the three `tools/list` results side by side"], "required_capture": true}, "build_proof": {"range": "anything that proves every key sees the same served tools, each marked as reading or writing, and that no served tool manages clients", "examples": ["register tools only from the catalog table, with `readOnlyHint` required on every row"]}, "cases": [{"start_ref": "scoped_clients", "action": {"actor": "api_client", "steps": ["call `tools/list` as `adm-agent`, `adm-reader` and `adm-fulcrum`"]}, "end_state": {"must_observe": ["all `3` keys receive the same tool names", "the names include `store_document` and `get_document`", "every listed tool carries a boolean `annotations.readOnlyHint`: `false` on `store_document`, `true` on `get_document`", "the count of listed names containing `client`, `key`, `issue` or `revoke` is `0`"], "must_not_observe": ["a shorter list for the read-only key", "an empty tool list", "a tool with no `readOnlyHint`"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`store_document` answers `isError` true with `code` `KEY_SCOPE_MISSING` and the scope `archive:write` when the calling key holds only `archive:read`.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING"}, {"id": "TC-2", "type": "test_criterion", "description": "`documents` holds exactly 1 row when 2 refused `store_document` calls have been made.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING"}, {"id": "TC-3", "type": "test_criterion", "description": "The refusal text contains `holo clients issue` when a call is refused for a missing scope.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING"}, {"id": "TC-4", "type": "test_criterion", "description": "`get_document` returns `structuredContent` when the calling key holds `archive:read` and lacks `archive:write`.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING"}, {"id": "TC-5", "type": "test_criterion", "description": "`tools/list` returns the same tool names when it is called with 3 keys that hold different scopes.", "maps_to_ac": "AC-2", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE"}, {"id": "TC-6", "type": "test_criterion", "description": "Every listed tool carries a boolean `annotations.readOnlyHint` when `tools/list` is called.", "maps_to_ac": "AC-2", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE"}, {"id": "TC-7", "type": "test_criterion", "description": "0 listed tool names contain `client`, `key`, `issue` or `revoke` when `tools/list` is called.", "maps_to_ac": "AC-2", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE"}]}
-->
