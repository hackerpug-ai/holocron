# DOOR-006 — Admit a tool call only when the key's scopes name it

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: H
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 97ca576c0f098fc5a6726b9be0c574e7f38c2cb0
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## RESERVED-REFUSAL SOURCE ALLOCATION — 2026-10-24

This section was prepared as a private **UNAPPROVED** allocation candidate. It becomes effective only after explicit owner approval, independent exact source/protocol/safety review, and a normal-hook source commit. It allocates only the truthful reserved refusal described below to this existing task; it does not implement document deletion or add a task. Original AC-1, AC-2, TC-1 through TC-7, fixtures, commands, agents, dependencies and human steps remain unchanged. The historical task estimate stays 3 points; the separate proposed increment is 2 points (task provisional total 5). The sprint's historical 93 and separately recorded staging-recovery +5 remain unchanged; this candidate adds a distinct proposed +2, producing a combined provisional total of 100 only if approved.

Executable catalog entries retain their original registration and admission rules. The sole explicit exception is one immutable, non-executable SDK name reservation, `delete_document`, whose needed scope is `archive:write`. A caller missing it receives the existing `KEY_SCOPE_MISSING` envelope and issue action; a holder receives `TOOL_UNAVAILABLE` saying document deletion is not available. Both are real error results. The reservation has no content/deletion handler or content-storage dependency and cannot become admitted. Normal client authentication and last-used bookkeeping remain as originally defined.

At this task's wave the normal catalog has two executable rows: two available definitions and three internal SDK registrations including this denial-only reservation. At final integration the unchanged catalog has seven executable rows: seven available definitions and eight internal SDK registrations. Do not equate the internal registration census with advertised capability or conceal the extra internal callback. No eighth available tool, executable catalog row, actual deletion implementation, new scope, public path or management capability is allocated.

The original AC-2 build-proof example about catalog-only registration applies to available executable tools; the explicit denial-only SDK reservation is this source amendment's sole exception. Every original functional observation and negative control stays intact. The target remains byte-identical; the no-content-I/O claim also needs independent exact-source review and must not be inferred from unchanged bytes alone.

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
- STRICTLY: Read an ordinary executable tool's required scope only from its unchanged catalog row; `admission.ts` holds no tool name. The only source-allocation exception is the separately typed, immutable non-executable reserved policy declared below, whose needed scope comes from that fixed policy and can never yield admission.
- STRICTLY: Edit `catalog.ts` only to export the row/admission-policy types that `admit` takes, including the separately typed non-executable reserved-denial variant; DOOR-010's two rows keep their bytes, names, scopes and annotations. The reservation data lives only in reserved-denials.ts and is never an executable catalog row.
- STRICTLY: Read D1 in tests only through `d1Rows()` with a `SELECT`; the seed document is saved through the door.

- MUST: Define exactly one deeply immutable non-executable reserved policy for `delete_document`, with needed scope `archive:write` and a truthful unavailable reason; callers/models/config cannot change its name, scope or behavior.
- MUST: Route this exact request through a real public SDK `registerTool` callback before connection, then use public `McpServer.server.setRequestHandler(ListToolsRequestSchema, ...)` to expose only normal executable catalog definitions uniformly. Preserve SDK tools/call validation, the ordinary registration loop and every normal schema/output annotation; do not override tools/call or read private SDK maps.
- MUST: Reuse the central name-free admission decision: a missing reserved scope returns `KEY_SCOPE_MISSING`; a scope holder returns `TOOL_UNAVAILABLE`; the reserved variant always refuses before any content handler or content storage access. An unexpected allow decision fails closed with no dispatcher fallback.
- NEVER: Advertise the reservation as an available tool, add it as an executable catalog row, implement/fake a successful deletion, filter discovery by caller scope, choose a scope/name dynamically, touch a document/source/asset/R2 object in the refusal branch, or alter ordinary executable admission/CFW-007 behavior.
- STRICTLY: Preserve original real-CLI client seeding, API document creation, SELECT-only d1Rows observations and the no-SQL-write rule. The new proof runs at wave H using the original fixture; it cannot depend on later delivery/figure tasks or claim their runtime observations. All original integrated obligations remain intact.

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

### AC-3 — An explicitly reserved deletion request receives a real named-scope refusal or truthful unavailability without exposing a deletion capability

**GIVEN** the original real CLI clients and `Admission target` created through the door  
**WHEN** `adm-fulcrum`, `adm-reader` and `adm-agent` each call the reserved `delete_document` request through the official SDK, then list tools and read the target again  
**THEN** the first two receive the genuine `KEY_SCOPE_MISSING` envelope naming `archive:write` and the issue action; the holder receives truthful `TOOL_UNAVAILABLE`; normal available-tool definitions stay identical across roles and exclude the reservation, the target/content rows remain byte-identical, and independent exact-source review establishes the pure no-content-I/O boundary. No deletion implementation is claimed.

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-admission.test.ts` |
| Test function | `DOOR-006-RESERVED-REFUSAL` |
| Tier | `integration` |
| Verification service | real archive Worker on wrangler dev (workerd), real local D1/R2, official MCP SDK 1.30.0 Streamable HTTP client and real holo clients CLI; source review separately verifies the pure no-content-I/O boundary |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration
- **negative control** — would fail if:
  - The reserved name is treated as an implemented deletion capability, advertised as an eighth available tool, or added as an eighth executable catalog row.
  - An unregistered name, generic unknown-tool/404 response, wrapper-generated fixture JSON or a hardcoded caller-independent error stands in for actual named-scope/default-deny behavior through the SDK.
  - Normal catalog rows, ordinary scope checks, CFW-007 scope-first mode decisions, schema/output annotations, existing observations, original commands or any human step are weakened.
  - A model/caller chooses the reserved name, needed scope or policy; private SDK fields, transport callback replacement, dependency patching or a handwritten JSON-RPC dispatcher supplies the route.
  - Any content/deletion handler, document/source/asset read, D1 content statement or R2 operation is reachable from the reserved refusal branch; normal client authentication/last-used bookkeeping is the only preexisting storage context.
  - A future delivery/figure fixture or a later task is required to run the wave-H task proof, creating a dependency cycle; skipped or unavailable dependencies are reported as success.
- **evidence**: api_response, db_query, stdout, file_artifact (capture required: True)
- **case 1** — start `scoped_clients` · actor: api_client
  - step: Use the original scoped_clients fixture unchanged: three actual CLI-issued clients and Admission target saved through the real store_document call. Capture get_document plus full SELECT-only content-row snapshots. Preserve the original no-SQL-write and CLI-only client-seeding rules.
  - step: Call delete_document with that documentId through the real official SDK client as adm-fulcrum and adm-reader, then as adm-agent; retain actual decoded envelopes and raw response metadata without logging credentials.
  - step: Read Admission target and the full relevant content rows again, compare all original values and byte digests, and retain both snapshots. The early-wave fixture has no delivered figure; do not claim this test alone observes later figure preservation. Existing original integrated cases retain that later full obligation.
  - step: Call tools/list as all three roles and compare complete normal definitions with the current executable catalog/real public SDK registration metadata. Require the reserved name absent, no scope filter and no missing normal schema/outputSchema/annotations. At this wave two executable rows mean three internal SDK registrations; after the original later rows land seven executable/available rows mean eight internal registrations.
  - step: Call a different unknown tool name and an off-/mcp path; require the original unsupported/default-deny behavior with no reserved-policy fallback. Run the original normal admission and document regression commands unchanged at this task's wave. After CFW-007 lands, run its original write-lock regression commands unchanged during post-CFW-007/integrated validation; that later obligation remains required and is not a prerequisite for this wave-H task-local proof.
  - step: Before review, inspect the exact reserved policy, SDK callback and central typed admission branch for a closed, pure return path with no content dependencies. Retain source citations independently of behavioral observations. Perform the three bounded temporary negative controls described below, restore the original source each time, and retain real fail/restored exits before a normal-hook contribution commit.
  - must_observe: The official SDK tools/call request for delete_document as adm-fulcrum and adm-reader returns isError true with KEY_SCOPE_MISSING, the immutable missing scope archive:write, and the original actionable holo clients issue envelope.
  - must_observe: The same official SDK request as adm-agent, whose real key holds archive:write, returns isError true with TOOL_UNAVAILABLE and a truthful statement that document deletion is not available; it never reports a successful deletion or a documentId.
  - must_observe: All three keys receive the identical available-tool definitions derived from the executable catalog, including every normal input/output schema and annotation; delete_document is absent. The normal catalog cardinality is unchanged at this wave and reaches exactly seven available tools after the integrated sprint.
  - must_observe: Full SELECT-only document/content-row snapshots and actual get_document results before and after both refusal branches are identical for the seeded Admission target, including writer and share state. No content row is inserted, changed or deleted by the attempts.
  - must_observe: An unrelated unknown name retains the original generic unsupported-name response rather than inheriting the reserved scope or reaching a content handler; an off-/mcp request retains 404.
  - must_observe: Source review of the exact implementation establishes a deeply immutable, one-name refusal policy with no content handler or storage dependency and a central name-free admission decision. Actual response/preservation observations remain distinct from this source claim; unchanged bytes alone are not proof of no reads.
  - must_observe: Removing only the explicit reserved SDK registration makes the named-scope assertion fail as unsupported; removing only its scope branch makes the missing-scope assertion fail; changing only its refusal to a successful result or reaching a real content dispatcher makes the result/preservation assertions fail. Restore each temporary, uncommitted counterfactual and retain actual exits.
  - must_not_observe: The reserved name is treated as an implemented deletion capability, advertised as an eighth available tool, or added as an eighth executable catalog row.
  - must_not_observe: An unregistered name, generic unknown-tool/404 response, wrapper-generated fixture JSON or a hardcoded caller-independent error stands in for actual named-scope/default-deny behavior through the SDK.
  - must_not_observe: Normal catalog rows, ordinary scope checks, CFW-007 scope-first mode decisions, schema/output annotations, existing observations, original commands or any human step are weakened.
  - must_not_observe: A model/caller chooses the reserved name, needed scope or policy; private SDK fields, transport callback replacement, dependency patching or a handwritten JSON-RPC dispatcher supplies the route.
  - must_not_observe: Any content/deletion handler, document/source/asset read, D1 content statement or R2 operation is reachable from the reserved refusal branch; normal client authentication/last-used bookkeeping is the only preexisting storage context.
  - must_not_observe: A future delivery/figure fixture or a later task is required to run the wave-H task proof, creating a dependency cycle; skipped or unavailable dependencies are reported as success.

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

### Added reserved-refusal test criteria

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-8 | The real official SDK delete_document request from adm-fulcrum and adm-reader returns KEY_SCOPE_MISSING naming archive:write and the original issue action. | AC-3 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL` |
| TC-9 | The same request from the real archive:write holder returns TOOL_UNAVAILABLE and never a success, deleted claim or documentId. | AC-3 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL` |
| TC-10 | All three available-tool lists preserve the current executable catalog and complete normal schemas/annotations, exclude the reserved request and remain identical across scopes. | AC-3 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL` |
| TC-11 | The API-created target and every relevant full SELECT-only content-row snapshot remain identical after both refusal branches; original writer/share fields are preserved. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL` |
| TC-12 | A different unknown name and an off-/mcp path keep their original behavior; no dynamic reservation or content dispatcher is reached. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL` |
| TC-13 | Independent exact-source/protocol/safety review establishes the immutable, one-name no-content-I/O refusal branch, while bounded real negative controls fail and pass when restored. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL` |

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
- packages/archive/src/door/reserved-denials.ts (NEW)

**Additional write scope (reserved-refusal allocation only)**

- packages/archive/src/door/reserved-denials.ts: one deeply immutable denial-only policy and pure refusal metadata; no content/deletion handler, imports from tools, D1/R2 handle or dynamic configuration.
- packages/archive/src/door/endpoint.ts: preserve the ordinary registration loop; register the sole denial-only SDK callback, and install the public tools/list handler before connect using the unchanged executable catalog and public normal RegisteredTool metadata/SDK schema conversion. No transport callback replacement or handwritten protocol router.
- packages/archive/src/door/admission.ts: add only the typed reserved-denial branch to the existing name-free decision. Missing-scope refusal remains first; the reserved policy always ends in a truthful refusal. Ordinary rows and the later CFW-007 scope-first mode gate retain their semantics.
- packages/archive/src/door/catalog.ts: types only, as above; all executable row bytes stay unchanged. No reserved data or eighth executable row.
- packages/archive/tests/sprint-01/door-admission.test.ts: keep both original tests and their observations; append one separately selected DOOR-006-RESERVED-REFUSAL test, real evidence and bounded uncommitted negative controls. Add no harness or new test infrastructure.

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
- UNKNOWN TOOL: every name absent from the executable catalog keeps the original unsupported-name behavior except the sole explicit non-executable reservation. That reservation is registered through the real SDK only to return the scoped/default-deny refusal; it cannot reach a content handler. A fallback handler does not intercept a tools/call request after the SDK has installed that method handler.
- CFW-007 SEAM: `admit` returns a decision object. CFW-007 edits `admission.ts` to add the production write lock after the scope check, keyed on the row's `readOnlyHint`.
- LIST: use the SDK's supported public ListToolsRequestSchema handler to derive available definitions solely from the ordinary executable catalog and public registration metadata, excluding the one unavailable reservation for every role. Preserve the SDK's normal input/output schema conversion and annotations. Add no scope filter or second handwritten list. The reservation means SDK registrations and available definitions have different explicitly recorded counts.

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

## RESERVED-REFUSAL IMPLEMENTATION BOUNDARY (allocation candidate)

The installed official SDK 1.30.0 checks its registration map before executing a tools/call callback. An unknown name therefore cannot reach normal admission. Keep the SDK and the original per-request server/transport; do not patch it or invent a fallback. Register the one actual refusal callback through public `McpServer.registerTool`; then install a public `ListToolsRequestSchema` handler on `McpServer.server` **after all registrations and before connect**. Normal tools/call handling, schema/result validation and ordinary callbacks stay with the SDK. Other unknown names stay unknown.

The list handler must use the normal catalog/public `RegisteredTool` metadata and the pinned SDK's exported normalization/schema conversion to produce the same complete available definitions that normal registration produces. Do not read `_registeredTools` or `_requestHandlers`, replace onmessage, change a normal tool's input/output schema, or write a second literal list. SDK 1.30.0's official client sends an unlisted non-task name through tools/call; source feasibility does not replace the required real workerd/client proof. The reservation has no input-dependent content work, and no response to it can be successful.

The central `admit` decision receives either the original executable-row policy or a distinctly typed reserved-denial policy. It stays tool-name-free and storage-free. For the reserved kind it returns the genuine missing-scope envelope when necessary and otherwise the truthful unavailable envelope, before the executable CFW-007 branch. For ordinary rows every original scope and mode decision stays unchanged. Do not misuse `readOnlyHint` to get the denial past a write lock or make it look like executable deletion. The endpoint must fail closed if a reserved policy ever produces admitted:true.

Use no future task in the task-local proof: `store_document` and `get_document` already exist, so the original CLI/API fixture and complete SELECT-only snapshots are sufficient to observe both real refusal branches and unchanged current content. At this wave there are no delivered figures to observe. The no-content-I/O boundary is additionally established by independent source/protocol/safety review of a closed pure return path with no content/asset/R2 dependency; unchanged bytes alone establish preservation, not absence of reads. The original integrated exclusion case still exercises the completed later sprint context and is not omitted or weakened here.

Preserve all original checks and AC-2's annotation-removal counterfactual. Add the new test RED before registration: the SDK's actual not-found response must fail the named-scope assertion. After implementation, retain bounded uncommitted controls that remove only the reservation, remove only its missing-scope branch, or replace only its error result with a success/reach a real content dispatcher; each must fail the new result/preservation assertions and pass after restoration. Do not commit or ship any counterfactual, generate a fake deletion implementation or claim unavailable tests passed.

## AGENT INSTRUCTIONS (TDD Flow)

Write `door-admission.test.ts` FIRST with its two tests and run it. AC-1 fails: both refused saves land and `documents` holds 3 rows. AC-2 is expected to pass already on DOOR-010's catalog; it guards that admission never filters the list. Save that run under `.tmp/DOOR-006/cycle-1/red/`. Then write `admit`, call it in the registration loop of `endpoint.ts`, and run both tests GREEN. Last, prove AC-2's negative control once: delete `readOnlyHint` from one catalog row, watch `DOOR-006-TOOLS-LIST-STABLE` fail, restore the row, and save both runs.

Append AC-3 as a separate real RED/GREEN cycle without changing either original test or command. The exact source/protocol/safety review must cover the additional policy/registration/discovery boundary, while actual SDK responses and unchanged target snapshots are retained as their separate behavioral evidence. This is not a human testing gate.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED then GREEN (AC-1) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING` | exit 1 before `admission.ts` exists, because both saves land; exit 0 with 1 test passed after |
| GREEN (AC-2) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` | exit 0 with 1 test passed |
| negative control (AC-2) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` | exit 1 while one catalog row has `readOnlyHint` deleted; exit 0 after the row is restored |
| added reserved-refusal RED/GREEN | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL` | exactly one selected test; real missing-scope and unavailable branches, unchanged target/catalog/list, no skipped case; source boundary separately reviewed |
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

- Added AC-3: exact source, MCP/protocol and security review approves the immutable one-name refusal boundary; real official SDK responses, full before/after target snapshots and bounded negative controls pass; the internal/available census distinction is explicit. No deletion feature is claimed.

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
{
 "version": "1",
 "task_id": "DOOR-006",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "scoped_clients": {
   "description": "On a fresh archive from `startDoor()`, three clients issued with the real CLI: `adm-agent` (archive:read,archive:write,share:manage,research:request), `adm-reader` (archive:read) and `adm-fulcrum` (archive:read,research:operate). As `adm-agent`, one document titled `Admission target` is saved through `store_document`.",
   "seed_method": "cli",
   "records": [
    "`adm-reader`: MAY `read`",
    "`adm-fulcrum`: MAY `read, deliver research`",
    "`documents`: 1 row, `Admission target`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN three clients issued with the real CLI, `adm-agent`, `adm-reader` (`archive:read`) and `adm-fulcrum` (`archive:read`, `research:operate`), and one document, `Admission target`, saved by `adm-agent` WHEN `adm-reader` and `adm-fulcrum` each call `store_document`, and then each call `get_document` on the `Admission target` id THEN both saves answer `isError` `true` with `code` `KEY_SCOPE_MISSING`, the missing scope `archive:write` and the action `holo clients issue`; `documents` still holds exactly `1` row; both reads return `structuredContent` with title `Admission target`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-admission.test.ts",
   "test_function": "DOOR-006-SCOPE-MISSING",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING",
   "test_tier": "integration",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the admission check is removed, so the read-only key's save lands",
      "admission is a stub that refuses every call, including the scoped reads",
      "the refusal is a hardcoded text that names no scope"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query"
     ],
     "examples": [
      "the `KEY_SCOPE_MISSING` result",
      "`SELECT count(*) FROM documents`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a tool call is admitted only when the key's scopes cover the tool, that a refusal names the missing scope and the fix, and that a refused write stores nothing",
     "examples": [
      "one admission function asked before every handler: tool known, then scope covered"
     ]
    },
    "cases": [
     {
      "start_ref": "scoped_clients",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `adm-reader`, call `store_document` with title `Refused save`",
        "as `adm-fulcrum`, call `store_document` with title `Refused save 2`",
        "count `documents` rows in local D1"
       ]
      },
      "end_state": {
       "must_observe": [
        "both calls answer `isError` `true` with `code` `KEY_SCOPE_MISSING`",
        "each refusal names the missing scope `archive:write` and the action `holo clients issue`",
        "`documents` still holds exactly `1` row"
       ],
       "must_not_observe": [
        "a `documentId` in either refusal",
        "a `documents` count of `2` or more",
        "an empty error text"
       ]
      }
     },
     {
      "start_ref": "scoped_clients",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `adm-reader`, call `get_document` on the `Admission target` id",
        "as `adm-fulcrum`, call the same"
       ]
      },
      "end_state": {
       "must_observe": [
        "both reads return `structuredContent` with title `Admission target`"
       ],
       "must_not_observe": [
        "`KEY_SCOPE_MISSING` for a key that holds `archive:read`",
        "an empty result"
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
   "description": "GIVEN the same three clients, with three different scope lists WHEN each of the `3` keys calls `tools/list` THEN all `3` keys receive the same tool names, including `store_document` and `get_document`; every tool carries a boolean `annotations.readOnlyHint`, `false` on `store_document` and `true` on `get_document`; `0` names contain `client`, `key`, `issue` or `revoke`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-admission.test.ts",
   "test_function": "DOOR-006-TOOLS-LIST-STABLE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE",
   "test_tier": "integration",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`tools/list` is filtered by scope, so keys see different names",
      "the catalog row for `store_document` has `readOnlyHint` absent",
      "the list is a hardcoded array that is not built from the catalog"
     ]
    },
    "evidence": {
     "forms": [
      "api_response"
     ],
     "examples": [
      "the three `tools/list` results side by side"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves every key sees the same served tools, each marked as reading or writing, and that no served tool manages clients",
     "examples": [
      "register tools only from the catalog table, with `readOnlyHint` required on every row"
     ]
    },
    "cases": [
     {
      "start_ref": "scoped_clients",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `tools/list` as `adm-agent`, `adm-reader` and `adm-fulcrum`"
       ]
      },
      "end_state": {
       "must_observe": [
        "all `3` keys receive the same tool names",
        "the names include `store_document` and `get_document`",
        "every listed tool carries a boolean `annotations.readOnlyHint`: `false` on `store_document`, `true` on `get_document`",
        "the count of listed names containing `client`, `key`, `issue` or `revoke` is `0`"
       ],
       "must_not_observe": [
        "a shorter list for the read-only key",
        "an empty tool list",
        "a tool with no `readOnlyHint`"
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
   "description": "`store_document` answers `isError` true with `code` `KEY_SCOPE_MISSING` and the scope `archive:write` when the calling key holds only `archive:read`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`documents` holds exactly 1 row when 2 refused `store_document` calls have been made.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The refusal text contains `holo clients issue` when a call is refused for a missing scope.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`get_document` returns `structuredContent` when the calling key holds `archive:read` and lacks `archive:write`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`tools/list` returns the same tool names when it is called with 3 keys that hold different scopes.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Every listed tool carries a boolean `annotations.readOnlyHint` when `tools/list` is called.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "0 listed tool names contain `client`, `key`, `issue` or `revoke` when `tools/list` is called.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE"
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the original three real scoped clients and API-created Admission target WHEN each calls the explicitly reserved delete_document request through the official SDK and then reads the normal tool list and target again THEN callers lacking archive:write receive the genuine named KEY_SCOPE_MISSING refusal, its holder receives truthful TOOL_UNAVAILABLE, no deletion capability is advertised or invoked, normal executable definitions remain unchanged for every role, the target remains byte-identical, and independent source review establishes the reserved no-content-I/O boundary",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-admission.test.ts",
   "test_function": "DOOR-006-RESERVED-REFUSAL",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL",
   "test_tier": "integration",
   "verification_service": "real archive Worker on wrangler dev (workerd), real local D1/R2, official MCP SDK 1.30.0 Streamable HTTP client and real holo clients CLI; source review separately verifies the pure no-content-I/O boundary",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on wrangler dev (workerd), real local D1/R2, official MCP SDK 1.30.0 Streamable HTTP client and real holo clients CLI; source review separately verifies the pure no-content-I/O boundary",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "The reserved name is treated as an implemented deletion capability, advertised as an eighth available tool, or added as an eighth executable catalog row.",
      "An unregistered name, generic unknown-tool/404 response, wrapper-generated fixture JSON or a hardcoded caller-independent error stands in for actual named-scope/default-deny behavior through the SDK.",
      "Normal catalog rows, ordinary scope checks, CFW-007 scope-first mode decisions, schema/output annotations, existing observations, original commands or any human step are weakened.",
      "A model/caller chooses the reserved name, needed scope or policy; private SDK fields, transport callback replacement, dependency patching or a handwritten JSON-RPC dispatcher supplies the route.",
      "Any content/deletion handler, document/source/asset read, D1 content statement or R2 operation is reachable from the reserved refusal branch; normal client authentication/last-used bookkeeping is the only preexisting storage context.",
      "A future delivery/figure fixture or a later task is required to run the wave-H task proof, creating a dependency cycle; skipped or unavailable dependencies are reported as success."
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query",
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "genuine official SDK missing-scope and unavailable envelopes",
      "complete before/after document/content snapshots",
      "three complete available-tool definitions",
      "exact implementation source citations and discriminating failed/restored exits"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "a real reserved refusal capability with actual scope-dependent errors through the official SDK, unchanged executable catalog/list/target behavior, and independently reviewed pure no-content-I/O code; never a placeholder successful deletion implementation",
     "examples": [
      "one immutable non-executable reservation registered through the SDK and excluded uniformly from available-tool discovery, with central admission returning genuine missing-scope or unavailable errors"
     ]
    },
    "cases": [
     {
      "start_ref": "scoped_clients",
      "action": {
       "actor": "api_client",
       "steps": [
        "Use the original scoped_clients fixture unchanged: three actual CLI-issued clients and Admission target saved through the real store_document call. Capture get_document plus full SELECT-only content-row snapshots. Preserve the original no-SQL-write and CLI-only client-seeding rules.",
        "Call delete_document with that documentId through the real official SDK client as adm-fulcrum and adm-reader, then as adm-agent; retain actual decoded envelopes and raw response metadata without logging credentials.",
        "Read Admission target and the full relevant content rows again, compare all original values and byte digests, and retain both snapshots. The early-wave fixture has no delivered figure; do not claim this test alone observes later figure preservation. Existing original integrated cases retain that later full obligation.",
        "Call tools/list as all three roles and compare complete normal definitions with the current executable catalog/real public SDK registration metadata. Require the reserved name absent, no scope filter and no missing normal schema/outputSchema/annotations. At this wave two executable rows mean three internal SDK registrations; after the original later rows land seven executable/available rows mean eight internal registrations.",
        "Call a different unknown tool name and an off-/mcp path; require the original unsupported/default-deny behavior with no reserved-policy fallback. Run the original normal admission and document regression commands unchanged at this task's wave. After CFW-007 lands, run its original write-lock regression commands unchanged during post-CFW-007/integrated validation; that later obligation remains required and is not a prerequisite for this wave-H task-local proof.",
        "Before review, inspect the exact reserved policy, SDK callback and central typed admission branch for a closed, pure return path with no content dependencies. Retain source citations independently of behavioral observations. Perform the three bounded temporary negative controls described below, restore the original source each time, and retain real fail/restored exits before a normal-hook contribution commit."
       ]
      },
      "end_state": {
       "must_observe": [
        "The official SDK tools/call request for delete_document as adm-fulcrum and adm-reader returns isError true with KEY_SCOPE_MISSING, the immutable missing scope archive:write, and the original actionable holo clients issue envelope.",
        "The same official SDK request as adm-agent, whose real key holds archive:write, returns isError true with TOOL_UNAVAILABLE and a truthful statement that document deletion is not available; it never reports a successful deletion or a documentId.",
        "All three keys receive the identical available-tool definitions derived from the executable catalog, including every normal input/output schema and annotation; delete_document is absent. The normal catalog cardinality is unchanged at this wave and reaches exactly seven available tools after the integrated sprint.",
        "Full SELECT-only document/content-row snapshots and actual get_document results before and after both refusal branches are identical for the seeded Admission target, including writer and share state. No content row is inserted, changed or deleted by the attempts.",
        "An unrelated unknown name retains the original generic unsupported-name response rather than inheriting the reserved scope or reaching a content handler; an off-/mcp request retains 404.",
        "Source review of the exact implementation establishes a deeply immutable, one-name refusal policy with no content handler or storage dependency and a central name-free admission decision. Actual response/preservation observations remain distinct from this source claim; unchanged bytes alone are not proof of no reads.",
        "Removing only the explicit reserved SDK registration makes the named-scope assertion fail as unsupported; removing only its scope branch makes the missing-scope assertion fail; changing only its refusal to a successful result or reaching a real content dispatcher makes the result/preservation assertions fail. Restore each temporary, uncommitted counterfactual and retain actual exits."
       ],
       "must_not_observe": [
        "The reserved name is treated as an implemented deletion capability, advertised as an eighth available tool, or added as an eighth executable catalog row.",
        "An unregistered name, generic unknown-tool/404 response, wrapper-generated fixture JSON or a hardcoded caller-independent error stands in for actual named-scope/default-deny behavior through the SDK.",
        "Normal catalog rows, ordinary scope checks, CFW-007 scope-first mode decisions, schema/output annotations, existing observations, original commands or any human step are weakened.",
        "A model/caller chooses the reserved name, needed scope or policy; private SDK fields, transport callback replacement, dependency patching or a handwritten JSON-RPC dispatcher supplies the route.",
        "Any content/deletion handler, document/source/asset read, D1 content statement or R2 operation is reachable from the reserved refusal branch; normal client authentication/last-used bookkeeping is the only preexisting storage context.",
        "A future delivery/figure fixture or a later task is required to run the wave-H task proof, creating a dependency cycle; skipped or unavailable dependencies are reported as success."
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The real official SDK delete_document request from adm-fulcrum and adm-reader returns KEY_SCOPE_MISSING naming archive:write and the original issue action.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "The same request from the real archive:write holder returns TOOL_UNAVAILABLE and never a success, deleted claim or documentId.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "All three available-tool lists preserve the current executable catalog and complete normal schemas/annotations, exclude the reserved request and remain identical across scopes.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "The API-created target and every relevant full SELECT-only content-row snapshot remain identical after both refusal branches; original writer/share fields are preserved.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL"
  },
  {
   "id": "TC-12",
   "type": "test_criterion",
   "description": "A different unknown name and an off-/mcp path keep their original behavior; no dynamic reservation or content dispatcher is reached.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL"
  },
  {
   "id": "TC-13",
   "type": "test_criterion",
   "description": "Independent exact-source/protocol/safety review establishes the immutable, one-name no-content-I/O refusal branch, while bounded real negative controls fail and pass when restored.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/admission.ts",
   "packages/archive/src/door/endpoint.ts",
   "packages/archive/src/door/catalog.ts",
   "packages/archive/tests/sprint-01/door-admission.test.ts",
   "packages/archive/src/door/reserved-denials.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-006",
  "commit_sha": "97ca576c0f098fc5a6726b9be0c574e7f38c2cb0",
  "done": "Confirmed and (in the original implementation session) implemented DOOR-006 scope admission: admission.ts as the single name-free decision (missing-scope refusal first, then the reserved denial's truthful TOOL_UNAVAILABLE), reserved-denials.ts as one deeply immutable delete_document policy with pure refusal metadata, catalog.ts types-only extension exporting AdmissionPolicy = CatalogRow | ReservedDenial, endpoint.ts preserving the ordinary registration loop while wrapping executable handlers in admit() and installing the public tools/list handler before connect, and door-admission.test.ts proving all three acceptance cases against a real wrangler dev door with real CLI-issued keys. HEAD 7567bdb3, tree clean, five-path scope held, all four gates exit 0, and the bounded negative controls (readOnlyHint removed; reservation removed) each failed then passed on restore.",
  "deviations": [],
  "concerns": [],
  "findings": [],
  "scope_impact": [
    {
      "target": "DOOR-006",
      "found": "No scope admission existed; every scoped key could call every registered tool, and no reserved denial policy existed.",
      "change": "Added the five WRITE-ALLOWED paths: admission.ts, reserved-denials.ts, catalog.ts type extension, endpoint.ts admission wiring, door-admission.test.ts."
    }
  ],
  "feedback": []
}
```
