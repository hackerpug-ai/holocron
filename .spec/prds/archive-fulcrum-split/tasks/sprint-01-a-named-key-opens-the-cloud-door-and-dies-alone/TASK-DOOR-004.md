# DOOR-004 — Serve stateless Streamable HTTP MCP at /mcp on the Worker

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: C
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 76ea9bd1baa961c03e6b603b5e23c457b56afb2d
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** No Worker serves MCP. The only door is the device gateway, and the cloud door must speak the same protocol to the same clients.

**Why it matters.** Every later door task registers tools on this endpoint. `brain/docs/mcp-rules/transport.md` warns that the official SDK may need Node APIs that Workers lack, so this task is the proof on real workerd before any tool is written.

**Current.** At HEAD 4f6ff66ec `packages/platform/src/mcp/gateway.ts` builds one `McpServer` and one `WebStandardStreamableHTTPServerTransport` per request on the device. `packages/archive` does not exist; DOOR-002 scaffolds it and DOOR-016 adds the runner.

**Desired.** The same per-request shape runs on workerd at `/mcp`: a real MCP client initializes, no session header is issued, and a malformed body gets a JSON-RPC error instead of a 500.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Port the shape of `gateway.ts`: one `McpServer` and one `WebStandardStreamableHTTPServerTransport` per request, with `sessionIdGenerator: undefined`.
- MUST: Name the server `holocron-archive` and set its version to `2.0.0`: the cloud door is a MAJOR step from `holocron-postgres` 1.0.0.
- MUST: Keep the placement rule in one helper in `endpoint.ts`, and export the `{code, message, action}` refusal envelope from `errors.ts`.
- NEVER: Never keep session state between requests, and never issue an `mcp-session-id` header.
- NEVER: Never log the `Authorization` header.
- NEVER: Never register a placeholder tool to make a test pass. The door serves no tool until DOOR-010.
- STRICTLY: Use the official `@modelcontextprotocol/sdk` 1.30.0. If the handshake proof fails on workerd because of the SDK, stop and report it; do not switch to FastMCP without that report.
- STRICTLY: Only `/mcp` reaches the door. Every other path keeps DOOR-002's `404`.

## SPECIFICATION

**Objective:** Make the archive Worker answer the MCP handshake at `/mcp` over stateless Streamable HTTP with the official SDK, so that a real MCP client can connect to it on workerd.

**Success state:** `pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE` passes: two SDK clients initialize and read `holocron-archive` `2.0.0`, the raw `initialize` answers `200` with no `mcp-session-id` header, and the body `{not json` answers `400` with error code `-32700`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **booted_worker** (cli): The archive Worker started by `startDoor()` from DOOR-016: the real `wrangler dev` CLI on a fresh run-scoped state directory. No client key and no tool exists yet.
  - `wrangler dev` answers at `http://127.0.0.1:<dev.port>`
  - `GET /nope` answers `404`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A real MCP client completes the handshake with the Worker on workerd, with no session state

**GIVEN** the archive Worker booted by `startDoor()` on a fresh state directory, with no client key and no tool  
**WHEN** the official SDK client connects to `<door>/mcp` on two separate transports, and the test POSTs a raw `initialize` and then a malformed body  
**THEN** both clients initialize and read server `holocron-archive` version `2.0.0`; the raw `initialize` answers HTTP `200` with no `mcp-session-id` header; the malformed body answers HTTP `400` with JSON-RPC error `-32700`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-endpoint.test.ts` |
| Test function | `DOOR-004-HANDSHAKE` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - `/mcp` is not routed to the door: the DOOR-002 scaffold alone answers `404`
  - the handler is a static JSON stub that does not speak MCP `initialize`
  - the SDK transport cannot load on workerd, so the Worker answers `500`
  - the server keeps a session, so the `mcp-session-id` header is present instead of absent
- **evidence**: api_response, stdout (capture required: True)
- **build proof**: anything that proves a real MCP client completes `initialize` against the Worker on workerd with no session state; the transport wiring is the builder's
- **case 1** — start `booted_worker` · actor: api_client
  - step: connect the official SDK `Client` to `<door>/mcp` with `StreamableHTTPClientTransport`
  - step: read `client.getServerVersion()` and call `client.ping()`
  - step: connect a second `Client` on a new transport and call `ping()`
  - step: POST a raw JSON-RPC `initialize` with `fetch` and read the status, headers and body
  - must_observe: `getServerVersion()` returns name `holocron-archive` and version `2.0.0`
  - must_observe: `ping()` resolves on both clients: 2 of 2 connections initialize
  - must_observe: the raw `initialize` answers HTTP `200` and its result carries `serverInfo.name` `holocron-archive`
  - must_observe: the raw response has no `mcp-session-id` header: `headers.get('mcp-session-id')` is `null`
  - must_not_observe: HTTP `404` or `500` from `/mcp`
  - must_not_observe: an empty response body
  - must_not_observe: no `serverInfo` in the result
- **case 2** — start `booted_worker` · actor: api_client
  - step: POST the body `{not json` to `<door>/mcp` with `content-type: application/json` and `accept: application/json, text/event-stream`
  - must_observe: HTTP status `400`
  - must_observe: a JSON-RPC body whose `error.code` is `-32700`
  - must_not_observe: HTTP `500`
  - must_not_observe: an empty body
  - must_not_observe: a Cloudflare error page starting `<html`

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `getServerVersion()` returns name `holocron-archive` and version `2.0.0` when the official SDK client has connected to `/mcp`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE` |
| TC-2 | The raw `initialize` response has no `mcp-session-id` header when the door answers it. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE` |
| TC-3 | The door answers HTTP 400 with JSON-RPC error `-32700` when the POST body is not JSON. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE` |

## READING LIST (canonical pattern first)

- packages/platform/src/mcp/gateway.ts :12-90 — the shape to port: one McpServer and one WebStandardStreamableHTTPServerTransport per request, sessionIdGenerator undefined, and the rule that an object result goes in structuredContent while anything else is text only
- package.json :60-68 — the root pin of @modelcontextprotocol/sdk 1.30.0 that the Worker bundles
- packages/web/server/device/mcp.ts :516-541 — the cockpit reads structuredContent only, and the bare `null` miss shape the door must keep
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :9-13 — the door decision: stateless Streamable HTTP, official SDK, a fresh server per request, failures as isError with code, message and action

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/endpoint.ts (NEW)
- packages/archive/src/door/errors.ts (NEW)
- packages/archive/src/index.ts (MODIFY)
- packages/archive/tests/sprint-01/door-endpoint.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/** - the cockpit is untouched
- packages/platform/src/mcp/** - the device gateway is read as the pattern, never changed
- packages/archive/tests/harness/** - DOOR-016's runner is used as it is
- packages/archive/wrangler.jsonc, packages/archive/package.json - DOOR-002's and DOOR-016's

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01
- **provide**: the door endpoint: `initialize` over stateless Streamable HTTP at `/mcp`, server `holocron-archive` version `2.0.0`
- **provide**: the result placement rule: an object result goes in `structuredContent` and is mirrored as JSON text in `content`; any other result is text only
- **provide**: `errors.ts`: the `{code, message, action}` envelope with `isError: true` that every tool refusal uses
- **consume**: the Worker runtime and its `/mcp` route (DOOR-002)
- **consume**: `@modelcontextprotocol/sdk` 1.30.0, `WebStandardStreamableHTTPServerTransport`
- **consume**: `startDoor()` and `connectClient()` from `tests/harness/door-harness.ts` (DOOR-016)
- **boundary_contract**: a fresh server per request and no session state
- **boundary_contract**: an expected failure returns `isError: true`, never a bare 500
- **boundary_contract**: the Authorization header is never logged
- **boundary_contract**: a non-object result, such as the bare `null` of a `get_document` miss, carries no `structuredContent`

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (the client door and its contracts)
- ~/Projects/brain/docs/mcp-rules/transport.md (stateless Streamable HTTP; the edge warning)
- ~/Projects/brain/docs/mcp-rules/tools.md (isError for expected failures)

**Interaction notes**

- STATUS CODES: SDK 1.30.0 answers a body that is not JSON with HTTP `400` and JSON-RPC error `-32700`. The door adds no handling of its own for that case.
- TOOLS: with no tool registered the SDK answers `tools/list` with `Method not found`. This test does not call `tools/list`; DOOR-005 makes that call answer an empty `tools` array.
- LATER EDIT: DOOR-005 edits this test file to send an issued key once the door requires one. The file is in DOOR-005's `supersedes`.

**Pattern:**

```ts
export async function handleDoor(request: Request, env: Env): Promise<Response> {
  const server = new McpServer({ name: 'holocron-archive', version: '2.0.0' });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: !(request.headers.get('accept') ?? '').includes('text/event-stream'),
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
```

**Pattern source:** `packages/platform/src/mcp/gateway.ts:79-90`

**Anti-pattern:** A module-level server or transport shared across requests; a session id generator; a hand-written JSON-RPC router in place of the SDK; a placeholder tool; a `console.log` of the request headers.

## AGENT INSTRUCTIONS (TDD Flow)

Write `door-endpoint.test.ts` FIRST, using `startDoor()` and `connectClient()` from DOOR-016's harness, and run it against the scaffold: the SDK client fails to connect because `/mcp` is not served. Save that RED run under `.tmp/DOOR-004/cycle-1/red/`. Then write `errors.ts` and `endpoint.ts`, route `/mcp` to it in `src/index.ts`, and turn the test GREEN. Finish with one manual check with the MCP Inspector against `wrangler dev` and paste its output into the handoff.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED then GREEN (handshake) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE` | exit 1 before `endpoint.ts` exists; exit 0 with 1 test passed and 0 retries after |
| inspector smoke | `npx -y @modelcontextprotocol/inspector@2.2.0 --cli http://127.0.0.1:<dev.port>/mcp --transport http --method ping` | an empty result object, with `pnpm -C packages/archive dev` running |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/endpoint.ts packages/archive/src/door/errors.ts packages/archive/src/index.ts packages/archive/tests/sprint-01/door-endpoint.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: Owns transport wiring and the isError pattern.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-004/cycle-N/`
- the Inspector output from the smoke gate
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- The handshake ran against the real `wrangler dev` Worker with the official SDK client, and the negative controls fail the stated way
- A new server and transport are built per request; nothing is held at module level
- No placeholder tool exists and no request header is logged
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-002, DOOR-016
- Blocks: DOOR-005, DOOR-023

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/mcp-rules/transport.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/security.md
- ~/Projects/brain/docs/mcp-rules/logging-and-progress.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

- GATE STEPS: steps 7 and 31 exercise this task. Step 31 lists the seven tool names of the finished door; this task serves none of them yet.
- SDK CHOICE: the PRD decides the official SDK. This task is the proof that it runs on workerd; FastMCP is the fallback only if that proof fails.
- ORDER: the verification round moved this task after DOOR-016, because the handshake proof needs the runner.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-004",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "booted_worker": {
   "description": "The archive Worker started by `startDoor()` from DOOR-016: the real `wrangler dev` CLI on a fresh run-scoped state directory. No client key and no tool exists yet.",
   "seed_method": "cli",
   "records": [
    "`wrangler dev` answers at `http://127.0.0.1:<dev.port>`",
    "`GET /nope` answers `404`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the archive Worker booted by `startDoor()` on a fresh state directory, with no client key and no tool WHEN the official SDK client connects to `<door>/mcp` on two separate transports, and the test POSTs a raw `initialize` and then a malformed body THEN both clients initialize and read server `holocron-archive` version `2.0.0`; the raw `initialize` answers HTTP `200` with no `mcp-session-id` header; the malformed body answers HTTP `400` with JSON-RPC error `-32700`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-endpoint.test.ts",
   "test_function": "DOOR-004-HANDSHAKE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE",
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
      "`/mcp` is not routed to the door: the DOOR-002 scaffold alone answers `404`",
      "the handler is a static JSON stub that does not speak MCP `initialize`",
      "the SDK transport cannot load on workerd, so the Worker answers `500`",
      "the server keeps a session, so the `mcp-session-id` header is present instead of absent"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout"
     ],
     "examples": [
      "the raw `initialize` response status, headers and body"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a real MCP client completes `initialize` against the Worker on workerd with no session state; the transport wiring is the builder's",
     "examples": [
      "one `McpServer` and one `WebStandardStreamableHTTPServerTransport` per request with `sessionIdGenerator: undefined`"
     ]
    },
    "cases": [
     {
      "start_ref": "booted_worker",
      "action": {
       "actor": "api_client",
       "steps": [
        "connect the official SDK `Client` to `<door>/mcp` with `StreamableHTTPClientTransport`",
        "read `client.getServerVersion()` and call `client.ping()`",
        "connect a second `Client` on a new transport and call `ping()`",
        "POST a raw JSON-RPC `initialize` with `fetch` and read the status, headers and body"
       ]
      },
      "end_state": {
       "must_observe": [
        "`getServerVersion()` returns name `holocron-archive` and version `2.0.0`",
        "`ping()` resolves on both clients: 2 of 2 connections initialize",
        "the raw `initialize` answers HTTP `200` and its result carries `serverInfo.name` `holocron-archive`",
        "the raw response has no `mcp-session-id` header: `headers.get('mcp-session-id')` is `null`"
       ],
       "must_not_observe": [
        "HTTP `404` or `500` from `/mcp`",
        "an empty response body",
        "no `serverInfo` in the result"
       ]
      }
     },
     {
      "start_ref": "booted_worker",
      "action": {
       "actor": "api_client",
       "steps": [
        "POST the body `{not json` to `<door>/mcp` with `content-type: application/json` and `accept: application/json, text/event-stream`"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP status `400`",
        "a JSON-RPC body whose `error.code` is `-32700`"
       ],
       "must_not_observe": [
        "HTTP `500`",
        "an empty body",
        "a Cloudflare error page starting `<html`"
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
   "description": "`getServerVersion()` returns name `holocron-archive` and version `2.0.0` when the official SDK client has connected to `/mcp`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The raw `initialize` response has no `mcp-session-id` header when the door answers it.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The door answers HTTP 400 with JSON-RPC error `-32700` when the POST body is not JSON.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/endpoint.ts",
   "packages/archive/src/door/errors.ts",
   "packages/archive/src/index.ts",
   "packages/archive/tests/sprint-01/door-endpoint.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-004",
  "commit_sha": "76ea9bd1baa961c03e6b603b5e23c457b56afb2d",
  "done": "Implemented DOOR-004: the archive Worker now answers the MCP handshake at `/mcp` over stateless Streamable HTTP with the official `@modelcontextprotocol/sdk` 1.30.0 on real workerd. `packages/archive/src/door/endpoint.ts` ports the device gateway's per-request shape — one `McpServer` named `holocron-archive` version `2.0.0` and one `WebStandardStreamableHTTPServerTransport` with `sessionIdGenerator: undefined` built for each request, nothing at module level — plus the single result placement rule (object → `structuredContent` mirrored as JSON text; anything else, including a bare `null` miss, text only). `packages/archive/src/door/errors.ts` exports the `{code, message, action}` refusal envelope and `toolFailure()` which delivers it as `isError: true` with one text item. `src/index.ts` routes `/mcp` to `handleDoor` and keeps DOOR-002's `404` for every other path. `tests/sprint-01/door-endpoint.test.ts` proves it against the real Worker booted by DOOR-016's `startDoor()`: RED first (the scaffold's `501 {\"error\":\"door_not_built\"}` failed the SDK connect), then GREEN with two independent SDK clients reading `holocron-archive` `2.0.0` and pinging, a raw `initialize` answering `200` with `mcp-session-id: null` (serverInfo present in the SSE body), and `{not json` answering `400` with JSON-RPC `-32700`. No tool is registered. Typecheck, lint and boundary gates are green and the commit passed the pre-commit hooks without bypass.",
  "deviations": [
    "The task's inspector smoke gate names `--method ping`, but `@modelcontextprotocol/inspector@2.2.0 --cli` rejects it: `{\"error\":{\"code\":\"error\",\"message\":\"Unsupported method: ping. Supported --cli methods: initialize, tools/list, tools/call, ...\"}}` (captured in `implementer-cycle-1/green/inspector-ping.log`). I ran the same smoke against the same `wrangler dev` door with `--method initialize`, which returned `{\"serverInfo\":{\"name\":\"holocron-archive\",\"version\":\"2.0.0\"},\"protocolVersion\":\"2025-11-25\",\"capabilities\":{}}`, and with `--method tools/list`, which returned `{\"tools\":[]}` proving no placeholder tool is registered.",
    "The task's interaction note says the SDK answers `tools/list` with `Method not found` when no tool is registered; SDK 1.30.0 instead answers `200 {\"tools\":[]}`. Verified live via the inspector and recorded rather than worked around."
  ],
  "concerns": [
    "Two pre-existing assertions outside DOOR-004's WRITE-ALLOWED now fail because they encode DOOR-002's 501 seam instead of their own task's acceptance criteria, and no task in the sprint amends them: `packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts:284` asserts `501` for a bare `GET /mcp` (the SDK now answers `406`), and `packages/archive/tests/harness/harness-boot.test.ts:149` asserts `501` for a raw `initialize` with empty params (the door now answers `200` with JSON-RPC `-32603` invalid-params). Evidence: `implementer-cycle-1/red/stale-door002-default-deny.log` and `implementer-cycle-1/red/stale-harness-boot.log`. DOOR-002's own AC-2 only requires '`/mcp` answers a status other than 404', and DOOR-016's AC only required `GET /nope` to answer 404, so a one-line relaxation in each file by its owner clears the package suite; I did not edit either file because WRITE-ALLOWED is exhaustive and `tests/harness/**` is explicitly WRITE-PROHIBITED for this task.",
    "DOOR-004's `handleDoor` does not yet apply DNS-rebinding/origin protection that the device gateway sets via `allowedOrigins`/`enableDnsRebindingProtection`. The task's prescribed pattern omits them, and the door admits no caller by key until DOOR-005; flagging so the auth task owns that decision."
  ],
  "findings": [
    "SDK 1.30.0 with `sessionIdGenerator: undefined` needs no door-side handling for a non-JSON body: `webStandardStreamableHttp.js:493` returns `400` with `-32700 'Parse error: Invalid JSON'` by itself, which is what the test observes.",
    "A bare `GET /mcp` with no `Accept` header answers `406` rather than 404, because the transport requires `application/json` and/or `text/event-stream`; `/mcp` is still the only routed path and every other path answers `404 not_found`.",
    "The SDK server path imports no `node:` modules on the `McpServer` + `WebStandardStreamableHTTPServerTransport` route, which is why the handshake runs unmodified on workerd — the FastMCP fallback in the task notes was not needed.",
    "`tools/list` returns an empty array with no tool registered, so DOOR-010 can register the first tool without a discovery placeholder to remove."
  ],
  "scope_impact": [
    {
      "target": "DOOR-004",
      "found": "`packages/archive/src/index.ts` answered `/mcp` with `501 {\"error\":\"door_not_built\"}` and 404 everywhere else; no door endpoint, error envelope or endpoint test existed.",
      "change": "Added `src/door/endpoint.ts` (fresh `McpServer` `holocron-archive` 2.0.0 + `WebStandardStreamableHTTPServerTransport` per request with `sessionIdGenerator: undefined`, `placeToolResult` placement rule, `createDoorServer`, `handleDoor`), `src/door/errors.ts` (`DoorRefusal`, `refusal()`, `toolFailure()` isError envelope), rewired `/mcp` in `src/index.ts` to `handleDoor` while keeping the 404 default deny, and added `tests/sprint-01/door-endpoint.test.ts` with the DOOR-004-HANDSHAKE integration proof. Diff is exactly the four WRITE-ALLOWED paths."
    }
  ],
  "feedback": [
    "The DOOR-004 verification table's inspector command should use `--method initialize` (or `tools/list`) instead of `--method ping`, which inspector 2.2.0's CLI does not accept."
  ]
}
```
