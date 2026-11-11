# DPRB-001 — The monitor's door probe opens the archive door as a real MCP client with its own key and names every way the door can fail

> Sprint: [`sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Sequence: 6 · Wave: B
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** Nothing watches the agent door. `packages/monitor` does not exist, and no `monitor` client exists on production or preview (`bin/holo clients list` lists only `agents (shared key)`, `web` and `operator-cli`, observed 2026-11-04). So an MCP-only failure, with the door down and the pages up, is invisible.

**Why it matters.** UC-ARCH-05 AC-3 and T-ARCH-021 require that a failure of only the door reaches the operator as a message naming the door. The holocron-monitor row of 02-system-components.md specifies the probe: POST MCP initialize and tools/list. MON-003 counts these verdicts and raises `holocron: DOOR`. Gate steps 9, 10 and 39-42 read the result on production.

**Current.** The repo's MCP clients are the web BFF's (packages/web/server/device/mcp.ts) and the door lanes' harness (`connectClient`). Neither can run in the monitor Worker, and the obvious SDK call, `client.listTools()`, throws `EvalError` inside workerd because of the door's outputSchema rows.

**Desired.** One module, `packages/monitor/src/door-probe.ts`, runs in Node and in workerd. It opens the door the way a real agent does, never throws, and names every way the door can fail, so MON-003 can tell a door-only break from a pages break.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Open the door with the official `@modelcontextprotocol/sdk` 1.30.0 `Client` and `StreamableHTTPClientTransport`, presenting `key` as `authorization: Bearer <key>` through `requestInit.headers`. Pass a `fetch` wrapper that sets `redirect: 'manual'` and `signal: AbortSignal.any([init.signal, AbortSignal.timeout(timeoutMs)])` with `timeoutMs` defaulting to 10000. Keep the SDK's own signal in the `any`, so `client.close()` still aborts the background GET stream. Pass `{ timeout: timeoutMs }` to `connect` and to the `tools/list` request. Never hand-build JSON-RPC: the probe must fail where a real agent client fails.
- MUST: Send `tools/list` as `client.request({ method: 'tools/list', params: {} }, ListToolsResultSchema, { timeout: timeoutMs })`, never `client.listTools()`. In SDK 1.30.0 `listTools()` compiles an AJV validator for each advertised outputSchema, which workerd refuses: `EvalError: Code generation from strings disallowed for this context`, reproduced 2026-11-04 in a local workerd. The door advertises outputSchema on 12 of its 14 catalog rows.
- MUST: Resolve and never reject. `await client.close()` in a `finally` that swallows only its own error. Return exactly one verdict shaped as BOUNDARY CONTRACTS states: `ok: true` only when serverInfo name is `holocron-archive` and `tools/list` answers at least 1 tool.
- MUST: Scrub before returning: replace any occurrence of `key` in `detail` with `[key]`, then cut `detail` to 200 characters.
- NEVER: Call `client.listTools()`, send any `tools/call`, or read a document. An admitted handshake already reads `client_keys` and stamps `last_used_at` (auth.ts lines 210-221), so it is the PRD's D1 sanity check.
- NEVER: Put the key, the Authorization header or a whole response body in a verdict or a log line. No test sends a real key to any host other than the archive's own workers.dev addresses: every non-door case uses the literal `holo_not_a_real_key`.
- NEVER: Write `packages/monitor/src/targets.ts`, the alert, incident or index modules, `packages/monitor/package.json`, `packages/monitor/wrangler.jsonc` or `pnpm-lock.yaml`. MON-001 and MON-003 own them, and MON-003's `MON-DOOR-ONLY-ALERT` owns the door-only alert proof.
- NEVER: Reach any address other than the `url` given. No service binding, no Fulcrum host, no fallback address.
- STRICTLY: Classify by phase. During `connect` (initialize): `StreamableHTTPError` with `code` 401 is `DOOR_KEY_REFUSED`, with detail `<code> <message>` read from the door's JSON body inside the error message. Any other `StreamableHTTPError` `code` (3xx, 404, 5xx, Cloudflare 1042) is `DOOR_HTTP`, with detail `HTTP <status>` then up to 80 body characters. A `TypeError`, `AbortError`, `TimeoutError`, or `McpError` with `ErrorCode.RequestTimeout` (walk `cause` as packages/web/server/device/mcp.ts lines 238-260 do) is `DOOR_UNREACHABLE`. Anything else, and a serverInfo name other than `holocron-archive`, is `DOOR_NOT_MCP`. During `tools/list`, any failure, or 0 tools, is `DOOR_NO_TOOLS`, with detail `tools/list: <cause>`.
- STRICTLY: Node proofs spawn `bin/holo` from an argv array with the repository found from `import.meta.url`, read the one `secret: holo_…` line into memory, and revoke the client before the case ends, on every exit path. A raw `tools/list` POST sends `accept: application/json, text/event-stream` and reads the SSE `data:` line.
- STRICTLY: The workerd proof gets its key and count only through `inject`, from `tests/integration/workerd/door-key.setup.ts` registered as `globalSetup` in `vitest.workers.config.ts`. vitest-pool-workers 0.23.0 forwards the provided context into the worker (dist/pool/index.mjs spreads `message.context.providedContext`). The setup revokes the client in its teardown. Declare `dprbDoorKey: string` and `dprbToolCount: number` on vitest's `ProvidedContext` in the setup file.
- STRICTLY: The production address is MON-001's `DOOR_PROBE_URL` var, `https://holocron-archive.justin-d51.workers.dev/mcp`, because `https://mcp.holocrnlib.com/mcp` answers 302 to the Cloudflare Access login until Sprint 09 (observed 2026-11-04). Sprint 09 repoints the var. AC-3's 302 case is what such an early repoint would read.

## SPECIFICATION

**Objective:** `probeDoor({ url, key, timeoutMs })` in packages/monitor/src/door-probe.ts opens the archive door with the official `@modelcontextprotocol/sdk` 1.30.0 `Client` over `StreamableHTTPClientTransport`, presenting `key` as a bearer, runs `initialize` and then `tools/list`, closes the client, and resolves exactly one verdict: `{ ok: true, server, toolCount, ms }` when a server named `holocron-archive` lists at least 1 tool, or `{ ok: false, reason, detail, ms }` with `reason` one of `DOOR_UNREACHABLE`, `DOOR_KEY_REFUSED`, `DOOR_HTTP`, `DOOR_NOT_MCP`, `DOOR_NO_TOOLS`.

**Success state:** Against the preview door with a fresh `archive:read` key the verdict is `ok: true`, server `holocron-archive`, and a toolCount equal to a raw `tools/list` count (50 at fcf04b190). The same key, once revoked, reads `DOOR_KEY_REFUSED` with `KEY_REVOKED`. The archive root, the Access-guarded hostname, a refused port and another vendor's MCP server each read their own failure. The same healthy verdict comes back inside workerd. After the lead's monitor deploys with it, `bin/holo clients list` shows the production `monitor` client's LAST USED advancing every minute.

**What counts as a door failure** (the five reasons, in classification order):

| Reason | When |
|---|---|
| `DOOR_UNREACHABLE` | fetch threw (DNS, connect refused, TLS, reset) or a request passed `timeoutMs` (default 10000 ms); detail `connect: <message>` or `timeout after <n> ms` |
| `DOOR_KEY_REFUSED` | HTTP 401 from the door; detail is the door's JSON `code` then `message`, for example `KEY_REVOKED Client monitor was revoked on 2026-11-05 UTC.` |
| `DOOR_HTTP` | any other non-2xx status, 3xx included because redirects are never followed; detail `HTTP <status>` then up to 80 body characters, so Cloudflare's `error code: 1042` or `1101` stays visible |
| `DOOR_NOT_MCP` | a 2xx answer that is not a valid MCP initialize result, an unsupported protocol version, or a serverInfo name other than `holocron-archive`; detail names what was seen, for example `server DeepWiki` |
| `DOOR_NO_TOOLS` | `tools/list` failed after a good initialize, or answered 0 tools |

**Address:** The monitor probes `https://holocron-archive.justin-d51.workers.dev/mcp`, the archive Worker's own workers.dev address, through its `DOOR_PROBE_URL` var, because `https://mcp.holocrnlib.com/mcp` stays behind Cloudflare Access until Sprint 09 (observed 2026-11-04: POST answers 302 to the Access login). Sprint 09 must repoint `DOOR_PROBE_URL`. A probe pointed there before Access is lifted reads `DOOR_HTTP` `HTTP 302`, never a pass.

**Signature:**

```ts
export type DoorFailure = 'DOOR_UNREACHABLE' | 'DOOR_KEY_REFUSED' | 'DOOR_HTTP' | 'DOOR_NOT_MCP' | 'DOOR_NO_TOOLS';
export type DoorVerdict =
  | { readonly ok: true; readonly server: string; readonly toolCount: number; readonly ms: number }
  | { readonly ok: false; readonly reason: DoorFailure; readonly detail: string; readonly ms: number };
export function probeDoor(input: { readonly url: string; readonly key: string; readonly timeoutMs?: number }): Promise<DoorVerdict>;
```

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **preview_door_fresh_key** (cli): the deployed preview door `https://holocron-archive-preview.justin-d51.workers.dev/mcp` (real D1 `holocron-archive-preview`), plus one client `dprb-<run>` that the case issues itself with `bin/holo clients issue dprb-<run> --scopes archive:read --env preview` and revokes when it ends
  - client `dprb-<run>` shows MAY `read` and LAST USED `never` in `bin/holo clients list --env preview`
  - a raw `tools/list` POST to the preview door with that key answers 50 tools at fcf04b190 (14 served catalog rows + 36 listed retired names)
- **preview_door_refused_keys** (cli): the deployed preview door, plus one client `dprb-r-<run>` issued with `bin/holo clients issue dprb-r-<run> --scopes archive:read --env preview` and then revoked with `bin/holo clients revoke dprb-r-<run> --env preview`, plus the literal bearer `holo_not_a_real_key` that matches no client row
  - `bin/holo clients list --env preview` shows `dprb-r-<run>` with today's UTC date under REVOKED
  - a keyless POST to the preview door answers HTTP 401 `KEY_UNKNOWN`
- **doors_not_serving** (public_api): four real addresses that do not serve the archive door correctly, observed 2026-11-04: `https://holocron-archive.justin-d51.workers.dev/` (the production archive Worker, a path it does not route), `https://mcp.holocrnlib.com/mcp` (behind Cloudflare Access until Sprint 09), `http://127.0.0.1:9/mcp` (nothing listens), and `https://mcp.deepwiki.com/mcp` (another vendor's MCP server). Every case sends the literal bearer `holo_not_a_real_key`, never a real key
  - POST to the archive root answers HTTP `404` with body `not_found`
  - POST to `https://mcp.holocrnlib.com/mcp` answers HTTP `302` to `hackerpug.cloudflareaccess.com`
  - a connect to `127.0.0.1:9` is refused
  - initialize at `https://mcp.deepwiki.com/mcp` answers serverInfo name `DeepWiki`
- **workerd_preview_key** (cli): the lane's Node global setup `tests/integration/workerd/door-key.setup.ts` issues `dprb-wd-<run>` with `bin/holo clients issue dprb-wd-<run> --scopes archive:read --env preview`, counts the preview door's tools with one raw `tools/list` POST, hands the key and the count to the workerd test through vitest `provide`, and revokes the client in its teardown
  - client `dprb-wd-<run>` MAY `read`, LAST USED `never` before the case
  - the provided raw tool count is 50 at fcf04b190

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A working door opened with an active key reads healthy, with the door's own name and tool count [PRIMARY]

**GIVEN** the deployed preview door `https://holocron-archive-preview.justin-d51.workers.dev/mcp` and a fresh preview client `dprb-<run>` (`archive:read`) issued by the case with the real `bin/holo`  
**WHEN** the case counts the door's tools with one raw `tools/list` POST, then calls `probeDoor({ url, key, timeoutMs: 10000 })`, then reads `bin/holo clients list --env preview`  
**THEN** the verdict is `{ ok: true, server: 'holocron-archive', toolCount: <the raw count, 50 at fcf04b190> }`, and the `dprb-<run>` row shows a LAST USED UTC time instead of `never`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/door-probe.test.ts` |
| Test function | `DPRB-HEALTHY` |
| Tier | `integration` |
| Verification service | the real deployed preview archive door `holocron-archive-preview` on workers.dev (real D1 `holocron-archive-preview`), reached by the official `@modelcontextprotocol/sdk` 1.30.0 Client over Streamable HTTP; real `bin/holo clients issue\|revoke\|list --env preview` against the operator's Cloudflare account |
| Surface policy | `null` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-HEALTHY` |
| Positive example | `probeDoor({ url: 'https://holocron-archive-preview.justin-d51.workers.dev/mcp', key: <fresh dprb-<run> archive:read secret> })` resolves `{ ok: true, server: 'holocron-archive', toolCount: 50 }` at fcf04b190, equal to the raw `tools/list` count, and `bin/holo clients list --env preview` then shows `dprb-<run>` with a LAST USED UTC time |
| RED input | on base packages/monitor/src/door-probe.ts does not exist, so the import fails and the case is red. A probe that returns `ok:true` without calling the door also fails: its `toolCount` does not equal the raw `tools/list` count, and the client's LAST USED stays `never`. |

SCENARIO_SUMMARY: A fresh read key opens the real preview door through the probe, and the verdict carries the door's own name and the same tool count a raw request sees.

### AC-2 — A refused key reads as a key refusal naming the door's code, and the key never appears in the verdict

**GIVEN** the preview door, a client `dprb-r-<run>` issued and then revoked with the real `bin/holo`, and the literal bearer `holo_not_a_real_key`  
**WHEN** the case probes the preview door with the revoked secret, then with the literal bearer, and serializes each verdict  
**THEN** the first verdict reads `DOOR_KEY_REFUSED` with `KEY_REVOKED` and `dprb-r-<run>` in `detail`, and the second reads `DOOR_KEY_REFUSED` with `KEY_UNKNOWN`; neither serialized verdict contains any part of either key

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/door-probe.test.ts` |
| Test function | `DPRB-KEY-REFUSED` |
| Tier | `integration` |
| Verification service | the real deployed preview archive door `holocron-archive-preview` on workers.dev (real D1 `holocron-archive-preview`), reached by the official `@modelcontextprotocol/sdk` 1.30.0 Client over Streamable HTTP; real `bin/holo clients issue\|revoke\|list --env preview` against the operator's Cloudflare account |
| Surface policy | `null` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-KEY-REFUSED` |
| Positive example | a revoked `dprb-r-<run>` key resolves `{ ok: false, reason: 'DOOR_KEY_REFUSED', detail: 'KEY_REVOKED Client dprb-r-<run> was revoked on <today> UTC.' }` and the serialized verdict holds no part of the secret. `holo_not_a_real_key` resolves `DOOR_KEY_REFUSED` with `KEY_UNKNOWN`. |
| RED input | a probe that classifies by `error.message` text, or that treats every HTTP error alike, reads the revoked key as `DOOR_HTTP` and loses `KEY_REVOKED`. A probe that echoes the request headers puts the secret into `detail`. Either makes the case red. |

SCENARIO_SUMMARY: A revoked key and an unknown key each read as a key refusal carrying the door's own code, with no trace of the key in the verdict.

### AC-3 — Every other way an address fails to be the working door reads as its own named failure, and the probe never throws

**GIVEN** four real addresses that are not the working door: the archive root, `https://mcp.holocrnlib.com/mcp` behind Access, `http://127.0.0.1:9/mcp`, and DeepWiki's public MCP server; every probe sends `holo_not_a_real_key`  
**WHEN** the case awaits `probeDoor` on each address  
**THEN** the archive root reads `DOOR_HTTP` with `detail` starting `HTTP 404`, the Access host reads `DOOR_HTTP` with `detail` starting `HTTP 302`, the refused port resolves `DOOR_UNREACHABLE`, and DeepWiki reads `DOOR_NOT_MCP` naming `DeepWiki`; no call rejects

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/door-probe.test.ts` |
| Test function | `DPRB-NOT-SERVING` |
| Tier | `integration` |
| Verification service | real endpoints that do not serve the archive door correctly: the production archive Worker's root path (answers 404 `not_found`), `https://mcp.holocrnlib.com/mcp` (answers 302 to the Cloudflare Access login), a refused TCP port `127.0.0.1:9`, and DeepWiki's public MCP server `https://mcp.deepwiki.com/mcp` (a conformant MCP server named `DeepWiki`) |
| Surface policy | `null` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-NOT-SERVING` |
| Positive example | the archive root reads `DOOR_HTTP` `HTTP 404 not_found`; `https://mcp.holocrnlib.com/mcp` reads `DOOR_HTTP` `HTTP 302`; `http://127.0.0.1:9/mcp` resolves `DOOR_UNREACHABLE`; `https://mcp.deepwiki.com/mcp` reads `DOOR_NOT_MCP` with `server DeepWiki` |
| RED input | the SDK's default fetch follows redirects, so `https://mcp.holocrnlib.com/mcp` lands on the Access login page and reads `DOOR_NOT_MCP` instead of `DOOR_HTTP` `HTTP 302`. A probe with no serverInfo name check passes `https://mcp.deepwiki.com/mcp` as healthy. A probe that lets the connect error escape rejects on `127.0.0.1:9`. Each makes the case red. |

SCENARIO_SUMMARY: Four real non-doors (a 404 path, an Access redirect, a refused port, another vendor's MCP server) each resolve their own named door failure, never a pass or a throw.

### AC-4 — The same probe reads the working door as healthy when it runs inside workerd

**GIVEN** the workerd lane's Node global setup has issued `dprb-wd-<run>` on preview and counted the door's tools with a raw `tools/list`, and provided both through vitest `provide`  
**WHEN** the workerd test reads them with `inject('dprbDoorKey')` and `inject('dprbToolCount')` and calls `probeDoor({ url: 'https://holocron-archive-preview.justin-d51.workers.dev/mcp', key })` inside workerd  
**THEN** the verdict is `{ ok: true, server: 'holocron-archive', toolCount: <the provided count> }`, with no `EvalError` anywhere, and the setup's teardown revokes `dprb-wd-<run>`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/workerd/door-probe.test.ts` |
| Test function | `DPRB-WORKERD` |
| Tier | `integration` |
| Verification service | a real local workerd started by `@cloudflare/vitest-pool-workers`, making real outbound HTTP to the deployed preview archive door with a key issued by real `bin/holo clients issue --env preview` in the lane's Node global setup |
| Surface policy | `null` |
| Verify | `pnpm -C packages/monitor exec vitest run -c vitest.workers.config.ts tests/integration/workerd/door-probe.test.ts -t DPRB-WORKERD` |
| Positive example | inside workerd, `probeDoor({ url: preview door, key: inject('dprbDoorKey') })` resolves `{ ok: true, server: 'holocron-archive', toolCount: inject('dprbToolCount') }` (50 at fcf04b190) |
| RED input | a probe built on `client.listTools()` resolves inside workerd `{ ok: false, reason: 'DOOR_NOT_MCP' }` (or `DOOR_NO_TOOLS`) with `EvalError: Code generation from strings disallowed for this context`, because SDK 1.30.0 compiles AJV validators for the door's outputSchema rows. On base the test file and module do not exist. |

SCENARIO_SUMMARY: Inside a real workerd, the monitor's own probe reads the real preview door as healthy, which proves it compiles no validator at run time.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The verdict's `ok` is true when the probe opens the preview door with an active `archive:read` key. | AC-1 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-HEALTHY` |
| TC-2 | The verdict's `toolCount` equals the `tools` array length of a raw `tools/list` POST with the same key. | AC-1 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-HEALTHY` |
| TC-3 | The probing client's LAST USED in `bin/holo clients list --env preview` is a UTC time when the probe has run once. | AC-1 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-HEALTHY` |
| TC-4 | The verdict's `reason` is `DOOR_KEY_REFUSED` with `KEY_REVOKED` in `detail` when the key was revoked before the probe. | AC-2 | error | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-KEY-REFUSED` |
| TC-5 | The serialized verdict contains no part of the key when the door refuses that key. | AC-2 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-KEY-REFUSED` |
| TC-6 | The verdict's `detail` starts with `HTTP 302` when the url is `https://mcp.holocrnlib.com/mcp`. | AC-3 | error | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-NOT-SERVING` |
| TC-7 | The probe resolves with reason `DOOR_UNREACHABLE` when the url is `http://127.0.0.1:9/mcp`. | AC-3 | error | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-NOT-SERVING` |
| TC-8 | The verdict's `reason` is `DOOR_NOT_MCP` when the url is `https://mcp.deepwiki.com/mcp`. | AC-3 | error | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-NOT-SERVING` |
| TC-9 | The verdict's `ok` is true when the probe runs inside workerd against the preview door. | AC-4 | happy_path | `pnpm -C packages/monitor exec vitest run -c vitest.workers.config.ts tests/integration/workerd/door-probe.test.ts -t DPRB-WORKERD` |

## READING LIST (canonical pattern first)

- packages/archive/src/door/endpoint.ts :337-380 — handleDoor: stateless Streamable HTTP, required vars read before the key check, no mcp-session-id
- packages/archive/src/door/endpoint.ts :267-279 — tools/list is one unfiltered list for every admitted key, so an `archive:read` key sees every tool
- packages/archive/src/door/auth.ts :183-221 — the 401 JSON refusal body and resolveClient reading and stamping D1 on every call
- packages/web/server/device/mcp.ts :238-260 — transportFacts: the repo's existing taxonomy of MCP client transport errors
- packages/web/server/device/mcp.ts :560-601 — fetch wrapper with redirect manual and AbortSignal.timeout, connect, close in finally
- packages/archive/tests/harness/door-harness.ts :478-517 — connectClient and rawPost: how the door lanes present a bearer to the SDK client
- node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js :523-560 — listTools calls cacheToolMetadata, which compiles a validator per outputSchema (the workerd EvalError)
- node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js :13-18 — StreamableHTTPError carries the HTTP status as `code`
- packages/platform/src/cli/commands/clients.ts :320-358 — `holo clients issue` prints the secret once as a `secret:` line
- packages/archive/vitest.workers.config.ts :20-60 — the repo's cloudflareTest lane shape and the @vitest/expect alias it needs
- .spec/prds/archive-fulcrum-split/11-technical-requirements/02-system-components.md :25 — holocron-monitor: POST MCP initialize/tools/list, sanity-check D1, MCP-only failures alert
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :57 — T-ARCH-021: the MCP-only alert names the door
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md :97-102 — probe every minute, alert after two consecutive failures, five-minute receipt bound

## GUARDRAILS

**WRITE-ALLOWED**

- packages/monitor/src/door-probe.ts (NEW)
- packages/monitor/tests/integration/door-probe.test.ts (NEW)
- packages/monitor/tests/integration/workerd/door-probe.test.ts (NEW)
- packages/monitor/tests/integration/workerd/door-key.setup.ts (NEW)
- packages/monitor/vitest.workers.config.ts (MODIFY)
- AGENTS.md (MODIFY)

**WRITE-PROHIBITED**

- packages/monitor/package.json, packages/monitor/wrangler.jsonc, packages/monitor/vitest.config.ts, packages/monitor/migrations/** and pnpm-lock.yaml - MON-001's
- packages/monitor/src/targets.ts, packages/monitor/src/probe.ts, packages/monitor/src/incident.ts, packages/monitor/src/alert.ts and packages/monitor/src/index.ts - MON-003's; it imports probeDoor
- packages/monitor/tests/integration/page-alerts.test.ts - MON-003's, holding MON-DOOR-ONLY-ALERT
- packages/archive/** - the door is read as the contract, never changed
- packages/web/** and packages/platform/** - read as the pattern, never changed

**EXCLUSIVE RESOURCES:** none

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: UC-ARCH-05 AC-3, T-ARCH-021 (the MCP-only failure, the alert names the door), 02-system-components.md holocron-monitor row (POST MCP initialize/tools/list, sanity-check D1), 01-architecture-posture.md stance 9 (the watch covers the agent door, including an MCP-only failure), 09-capability-chains.md CAP-DEPL-01 (MCP-only failure mode), 00-planning-defaults.md Five-minute receipt bound, remediation-ledger.md CHG-008
- **provide**: `probeDoor({ url, key, timeoutMs? }): Promise<DoorVerdict>` from packages/monitor/src/door-probe.ts, with `DoorVerdict = { ok: true; server: string; toolCount: number; ms: number } | { ok: false; reason: 'DOOR_UNREACHABLE' | 'DOOR_KEY_REFUSED' | 'DOOR_HTTP' | 'DOOR_NOT_MCP' | 'DOOR_NO_TOOLS'; detail: string; ms: number }`. It never rejects and resolves within 3 x timeoutMs + 1 s (initialize, notifications/initialized, tools/list). MON-003's src/targets.ts imports it; DPRB-001 does not write that file
- **provide**: the production `monitor` door client (`archive:read` only) and its secret in the monitor Worker's `DOOR_PROBE_KEY`, issued once by merged gate step 7 straight into `wrangler secret put` after the monitor's first deploy
- **consume**: MON-001's packages/monitor scaffold: package.json (SDK 1.30.0, zod 4.4.3, wrangler 4.127.1, vitest-pool-workers 0.23.0), a node vitest.config.ts that collects tests/integration/**/*.test.ts and excludes tests/integration/workerd/**, and a vitest.workers.config.ts that collects tests/integration/workerd/**/*.test.ts, to which DPRB-001 adds only its globalSetup entry
- **consume**: Sprint 01 door admission (packages/archive/src/door/auth.ts): 401 JSON `{code, message, action}` with `WWW-Authenticate: Bearer`. A contract, not an edge
- **consume**: Sprint 01 `bin/holo clients issue|revoke|list` with `--env preview` (DOOR-007, DOOR-008, CLI-101) and the deployed preview door (DOOR-021)
- **boundary_contract**: Door verdict (DPRB-001 to MON-003): MON-003 calls `probeDoor({ url: env.DOOR_PROBE_URL, key: env.DOOR_PROBE_KEY })` once per cron tick and counts door verdicts apart from page verdicts. Two consecutive `ok:false` door verdicts raise exactly one `holocron: DOOR` message carrying `reason` and `detail`. No door verdict raises `holocron: PAGES` or `holocron: WRONG CONTENT`, and no page verdict raises `holocron: DOOR`. `DOOR_KEY_REFUSED` is a door alert: it means the monitor can no longer see the door. The door-only alert proof is MON-003's MON-DOOR-ONLY-ALERT. DPRB-001 owns no alert proof and writes no alert, incident or targets file.
- **boundary_contract**: Address: `DOOR_PROBE_URL` = `https://holocron-archive.justin-d51.workers.dev/mcp`, a var of the monitor Worker, until Sprint 09 repoints it to `https://mcp.holocrnlib.com/mcp` after Access is lifted. The probe goes out over the public internet, never through a service binding, so it sees what an outside agent sees.
- **boundary_contract**: Key: production client `monitor` with scope `archive:read` only. `tools/list` is not filtered by scope (endpoint.ts lines 267-279), so no write or share scope is needed. The secret exists only in the monitor Worker's secret `DOOR_PROBE_KEY`; nobody holds a copy. To replace it, run `holo clients revoke monitor`, then run the issue-and-pipe step again.
- **boundary_contract**: D1 sanity: each admitted request reads `client_keys` and writes `last_used_at` (auth.ts lines 210-221). A healthy minute therefore advances the `monitor` row's LAST USED, and a D1 failure surfaces as `DOOR_HTTP` `HTTP 500`.
- **boundary_contract**: Runtime: the module imports only web-standard APIs and the SDK, so it runs in Node (these lanes, any caller on the laptop) and in workerd (the monitor). MON-001 sets the monitor's `compatibility_flags: ["global_fetch_strictly_public"]`. Cloudflare's error table says that without it a fetch from one Worker to another on the same zone answers error 1042. The probe would then read `DOOR_HTTP` `HTTP 404 error code: 1042` while the door is healthy, which merged step 9's `door ok` would expose.

## DESIGN / CODE PATTERN

**References**

- ~/Projects/brain/docs/mcp-rules/transport.md (Streamable HTTP, stateless mode)
- ~/Projects/brain/docs/mcp-rules/security.md (bearer handling, never log the key)
- ~/Projects/brain/docs/mcp-rules/testing.md (SDK client against the real transport)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/02-system-components.md (holocron-monitor row)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Five-minute receipt bound)

**Interaction notes**

- SDK AND TRANSPORT: the official `@modelcontextprotocol/sdk` 1.30.0 (MON-001 pins it, the door's own version) as a Streamable HTTP client. The door is stateless, so the client keeps no session. After `notifications/initialized` (HTTP 202) the SDK opens a background GET event stream, and `close()` must abort it. Auth is the door's Sprint 01 named bearer key, not OAuth. The `monitor` client holds `archive:read` only, and `tools/list` is not filtered by scope (endpoint.ts lines 267-279).
- ERRORS THE SDK RAISES: a non-2xx POST throws `StreamableHTTPError` with the HTTP status as `code`, and its message ends with the response body (streamableHttp.js lines 13-18 and 365). `connect` throws a plain `Error` naming the protocol version when the server's is unsupported. A request past `timeout` throws `McpError` with `code` -32001, which is a JSON-RPC code and not an HTTP status, so test `instanceof StreamableHTTPError` before reading `code`.
- REAL TARGETS, observed 2026-11-04: `https://holocron-archive.justin-d51.workers.dev/` answers 404 `not_found`; `https://mcp.holocrnlib.com/mcp` answers 302 to `hackerpug.cloudflareaccess.com`; `https://mcp.deepwiki.com/mcp` answers initialize with serverInfo `DeepWiki` 4.0.2; `https://holocron-web.justin-d51.workers.dev/` answers 404 `error code: 1042`, which is the body MON-001's `global_fetch_strictly_public` flag keeps away from the deployed probe.
- DEEPWIKI is a real third-party service. If it is down, AC-3 turns red on that case, which is honest. Report it and do not swap in another host without the reviewer.
- WORKERD LANE: MON-001 creates `vitest.workers.config.ts` with the cloudflareTest plugin and the monitor's wrangler.jsonc. This task adds only `test.globalSetup: ['./tests/integration/workerd/door-key.setup.ts']`. If the lane fails with `does not provide an export named 'assertTypes'`, add the `@vitest/expect` alias that packages/archive/vitest.workers.config.ts lines 33-46 use, in the same file.
- BOUNDARIES: packages/monitor sits in no fallow zone today, and this module imports only the SDK and web-standard APIs, never `packages/archive`.

**Pattern:**

```ts
const transport = new StreamableHTTPClientTransport(new URL(url), {
  requestInit: { headers: { authorization: `Bearer ${key}` } },
  fetch: (input, init) => fetch(input, { ...init, redirect: 'manual',
    signal: AbortSignal.any([init?.signal, AbortSignal.timeout(timeoutMs)].filter(Boolean)) }),
});
const client = new Client({ name: 'holocron-monitor', version: '1.0.0' });
let phase: 'initialize' | 'tools/list' = 'initialize';
try {
  await client.connect(transport, { timeout: timeoutMs });
  const server = client.getServerVersion()?.name;
  if (server !== 'holocron-archive') return failed('DOOR_NOT_MCP', `server ${server ?? 'unnamed'}`);
  phase = 'tools/list';
  const { tools } = await client.request({ method: 'tools/list', params: {} }, ListToolsResultSchema, { timeout: timeoutMs });
  return tools.length > 0 ? { ok: true, server, toolCount: tools.length, ms: since() } : failed('DOOR_NO_TOOLS', 'tools/list: 0 tools');
} catch (error) { return classify(error, phase); } finally { await client.close().catch(() => {}); }
```

**Pattern source:** packages/web/server/device/mcp.ts:560-601; packages/archive/tests/harness/door-harness.ts:478-492

**Anti-pattern:** `client.listTools()` in the probe; a `fetch` wrapper that replaces the SDK's signal; following redirects; reading `error.code` as an HTTP status without `instanceof StreamableHTTPError`; a probe that throws; the key in a log line.

## AGENT INSTRUCTIONS (TDD Flow)

Read MON-001's `packages/monitor` scaffold as it landed, `endpoint.ts` and `auth.ts` for the door's answers, and packages/web/server/device/mcp.ts lines 238-260 and 560-601 for the repo's client pattern. Write `tests/integration/door-probe.test.ts`, `tests/integration/workerd/door-probe.test.ts` and `tests/integration/workerd/door-key.setup.ts` first, add the setup to `vitest.workers.config.ts` `globalSetup`, and run all four verify commands. On base each fails because `src/door-probe.ts` does not exist. Save the RED output in the orchestrator's evidence root for this task and cycle, never under a repo path outside WRITE-ALLOWED. Then write `src/door-probe.ts`, turn all four GREEN, and save that output in the same evidence root. As a one-time negative check, swap the `tools/list` request for `client.listTools()` and confirm AC-4 reads `EvalError`, then put it back. Record the RED line in the evidence. Add the `DOOR_PROBE_KEY` line to AGENTS.md's secret index.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-HEALTHY` | exit 0 | `probeDoor({ url: 'https://holocron-archive-preview.justin-d51.workers.dev/mcp', key: <fresh dprb-<run> archive:read secret> })` resolves `{ ok: true, server: 'holocron-archive', toolCount: 50 }` at fcf04b190, equal to the raw `tools/list` count, and `bin/holo clients list --env preview` then shows `dprb-<run>` with a LAST USED UTC time |
| GREEN AC-2 | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-KEY-REFUSED` | exit 0 | a revoked `dprb-r-<run>` key resolves `{ ok: false, reason: 'DOOR_KEY_REFUSED', detail: 'KEY_REVOKED Client dprb-r-<run> was revoked on <today> UTC.' }` and the serialized verdict holds no part of the secret. `holo_not_a_real_key` resolves `DOOR_KEY_REFUSED` with `KEY_UNKNOWN`. |
| GREEN AC-3 | `pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-NOT-SERVING` | exit 0 | the archive root reads `DOOR_HTTP` `HTTP 404 not_found`; `https://mcp.holocrnlib.com/mcp` reads `DOOR_HTTP` `HTTP 302`; `http://127.0.0.1:9/mcp` resolves `DOOR_UNREACHABLE`; `https://mcp.deepwiki.com/mcp` reads `DOOR_NOT_MCP` with `server DeepWiki` |
| GREEN AC-4 | `pnpm -C packages/monitor exec vitest run -c vitest.workers.config.ts tests/integration/workerd/door-probe.test.ts -t DPRB-WORKERD` | exit 0 | inside workerd, `probeDoor({ url: preview door, key: inject('dprbDoorKey') })` resolves `{ ok: true, server: 'holocron-archive', toolCount: inject('dprbToolCount') }` (50 at fcf04b190) |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/monitor/src/door-probe.ts packages/monitor/tests/integration/door-probe.test.ts packages/monitor/tests/integration/workerd/door-probe.test.ts packages/monitor/tests/integration/workerd/door-key.setup.ts packages/monitor/vitest.workers.config.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules and tests compile under the root `tsgo --noEmit` |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where no listed zone imports a package it is not allowed to |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: The probe is an MCP client, and the meaning of the door's answers (handshake, refusal codes, tool list) is the MCP suite's domain. The cron, the failure count and the alert path that consume its verdict are MON-003's.

## EVIDENCE GATES

- RED and GREEN logs in the orchestrator's evidence root for DPRB-001
- the GREEN log holds the healthy verdict with `toolCount` equal to the raw count, both refusal verdicts, the four not-serving verdicts and the workerd verdict
- the one-time `client.listTools()` swap's `EvalError` line inside workerd
- no log line holds a `holo_` secret
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Every case ran against a real address: the deployed preview door with clients issued and revoked by the real `bin/holo`, the real Access host, a refused port, the real DeepWiki server, and a real workerd
- `client.listTools()` appears nowhere in `src/door-probe.ts`
- The fetch wrapper keeps the SDK's own signal and sets `redirect: 'manual'`
- No call path rejects, and no verdict or log line holds a key
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED, and MON-001's and MON-003's files are untouched apart from the one `globalSetup` entry

## DEPENDENCIES

- **Depends on:** MON-001 (the packages/monitor package.json with the SDK 1.30.0 and zod 4.4.3 pins, and the node and workerd vitest configs this module and its tests build and run under)
- **Blocks:** MON-003

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/transport.md
- ~/Projects/brain/docs/mcp-rules/security.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

OWNER QUESTIONS: OPEN owner question (SPRINT.md, question 4): may the plan add the two read-only production door clients `monitor` and `promotion`? Until it is answered no gate step issues either client. This task's own proofs run only on the preview door with run-scoped clients, so they do not wait on it. Gate step 7, which pipes the `monitor` client straight into `DOOR_PROBE_KEY`, waits on it, and so do steps 9, 10 and 39-42. Question 2 (the production drill window) is also OPEN; steps 38-42 break and restore the production door inside it.

GATE STEPS that exercise this task: 7 (the `monitor` client is issued once, straight into the monitor's secret), 9 (`door ok` from the deployed monitor), 10 (`monitor` LAST USED advances every minute), 39 (exactly one `holocron: DOOR` within 300 seconds and no pages message), 40 (`door ok` after the rollback), 41 and 42 (the drill's totals). Steps 39 and 40 read MON-003's alert path, which consumes this task's verdict.

FUSION RULINGS folded in. F5: MON-003 owns the door-only alert proof `MON-DOOR-ONLY-ALERT`, whose two cases read `DOOR_HTTP HTTP 500` and `DOOR_KEY_REFUSED KEY_REVOKED` from this module. This task adds no alert proof and writes no targets file. F8: this task depends on MON-001, which pins SDK 1.30.0 and zod 4.4.3, sets `global_fetch_strictly_public`, `DOOR_PROBE_URL` and the `DOOR_PROBE_KEY` secret, and creates both vitest configs. This task's only config edit is the workerd `globalSetup`.

LAST USED ALONE IS NOT ENOUGH: initialize is admitted, and stamps D1, before `tools/list` runs. So a probe broken at `tools/list` still advances the `monitor` row's LAST USED. Step 9's `door ok`, read from MON-004's status of stored verdicts, is the production check that the whole probe passes.

MCP RULES: `~/Projects/brain/docs/mcp-rules/transport.md` line 80 says the official SDK needs Node APIs that Workers lack. The SDK 1.30.0 `Client` constructs and runs in workerd (spike, 2026-11-04). The one trap is AJV code generation, which the MUST above removes.

STANDING REVIEW: security-reviewer covers this task, because it handles the production `monitor` key, which lives only in the monitor Worker's `DOOR_PROBE_KEY` secret, and because a verdict must never carry a key. The task's reviewer stays mcp-reviewer.

RESIDUAL: each run leaves revoked `dprb-*` rows in `holo clients list --env preview`, because the CLI has no DELETE.

AGENTS.md: add `DOOR_PROBE_KEY` (the monitor Worker's secret holding the `monitor` door client's key, set only by `wrangler secret put` in gate step 7) to the value-free secret index.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DPRB-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "preview_door_fresh_key": {
   "description": "the deployed preview door `https://holocron-archive-preview.justin-d51.workers.dev/mcp` (real D1 `holocron-archive-preview`), plus one client `dprb-<run>` that the case issues itself with `bin/holo clients issue dprb-<run> --scopes archive:read --env preview` and revokes when it ends",
   "seed_method": "cli",
   "records": [
    "client `dprb-<run>` shows MAY `read` and LAST USED `never` in `bin/holo clients list --env preview`",
    "a raw `tools/list` POST to the preview door with that key answers 50 tools at fcf04b190 (14 served catalog rows + 36 listed retired names)"
   ]
  },
  "preview_door_refused_keys": {
   "description": "the deployed preview door, plus one client `dprb-r-<run>` issued with `bin/holo clients issue dprb-r-<run> --scopes archive:read --env preview` and then revoked with `bin/holo clients revoke dprb-r-<run> --env preview`, plus the literal bearer `holo_not_a_real_key` that matches no client row",
   "seed_method": "cli",
   "records": [
    "`bin/holo clients list --env preview` shows `dprb-r-<run>` with today's UTC date under REVOKED",
    "a keyless POST to the preview door answers HTTP 401 `KEY_UNKNOWN`"
   ]
  },
  "doors_not_serving": {
   "description": "four real addresses that do not serve the archive door correctly, observed 2026-11-04: `https://holocron-archive.justin-d51.workers.dev/` (the production archive Worker, a path it does not route), `https://mcp.holocrnlib.com/mcp` (behind Cloudflare Access until Sprint 09), `http://127.0.0.1:9/mcp` (nothing listens), and `https://mcp.deepwiki.com/mcp` (another vendor's MCP server). Every case sends the literal bearer `holo_not_a_real_key`, never a real key",
   "seed_method": "public_api",
   "records": [
    "POST to the archive root answers HTTP `404` with body `not_found`",
    "POST to `https://mcp.holocrnlib.com/mcp` answers HTTP `302` to `hackerpug.cloudflareaccess.com`",
    "a connect to `127.0.0.1:9` is refused",
    "initialize at `https://mcp.deepwiki.com/mcp` answers serverInfo name `DeepWiki`"
   ]
  },
  "workerd_preview_key": {
   "description": "the lane's Node global setup `tests/integration/workerd/door-key.setup.ts` issues `dprb-wd-<run>` with `bin/holo clients issue dprb-wd-<run> --scopes archive:read --env preview`, counts the preview door's tools with one raw `tools/list` POST, hands the key and the count to the workerd test through vitest `provide`, and revokes the client in its teardown",
   "seed_method": "cli",
   "records": [
    "client `dprb-wd-<run>` MAY `read`, LAST USED `never` before the case",
    "the provided raw tool count is 50 at fcf04b190"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the deployed preview door `https://holocron-archive-preview.justin-d51.workers.dev/mcp` and a fresh preview client `dprb-<run>` (`archive:read`) issued by the case with the real `bin/holo` WHEN the case counts the door's tools with one raw `tools/list` POST, then calls `probeDoor({ url, key, timeoutMs: 10000 })`, then reads `bin/holo clients list --env preview` THEN the verdict is `{ ok: true, server: 'holocron-archive', toolCount: <the raw count, 50 at fcf04b190> }`, and the `dprb-<run>` row shows a LAST USED UTC time instead of `never`",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/door-probe.test.ts",
   "test_function": "DPRB-HEALTHY",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-HEALTHY",
   "positive_example": "`probeDoor({ url: 'https://holocron-archive-preview.justin-d51.workers.dev/mcp', key: <fresh dprb-<run> archive:read secret> })` resolves `{ ok: true, server: 'holocron-archive', toolCount: 50 }` at fcf04b190, equal to the raw `tools/list` count, and `bin/holo clients list --env preview` then shows `dprb-<run>` with a LAST USED UTC time",
   "red_input": "on base packages/monitor/src/door-probe.ts does not exist, so the import fails and the case is red. A probe that returns `ok:true` without calling the door also fails: its `toolCount` does not equal the raw `tools/list` count, and the client's LAST USED stays `never`.",
   "test_tier": "integration",
   "verification_service": "the real deployed preview archive door `holocron-archive-preview` on workers.dev (real D1 `holocron-archive-preview`), reached by the official `@modelcontextprotocol/sdk` 1.30.0 Client over Streamable HTTP; real `bin/holo clients issue|revoke|list --env preview` against the operator's Cloudflare account",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real deployed preview archive door `holocron-archive-preview` on workers.dev (real D1 `holocron-archive-preview`), reached by the official `@modelcontextprotocol/sdk` 1.30.0 Client over Streamable HTTP; real `bin/holo clients issue|revoke|list --env preview` against the operator's Cloudflare account",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the probe is a stub that returns `ok:true` without contacting the door",
      "the door address is disconnected or wrong, so no initialize answer arrives",
      "`tools/list` is never sent, so `toolCount` is a static or empty value",
      "the bearer is not sent, so the door answers 401 and the verdict is a refusal"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "vitest stdout printing the verdict `{ ok: true, server: 'holocron-archive', toolCount: 50 }`",
      "`bin/holo clients list --env preview` row `dprb-<run>` with a LAST USED UTC time"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the probe really opens the archive door with the given key, completes an MCP initialize and a tools/list, and reports the door's own name and tool count",
     "examples": [
      "the SDK Client connected through StreamableHTTPClientTransport with a bearer header, then a tools/list request validated by ListToolsResultSchema"
     ]
    },
    "cases": [
     {
      "start_ref": "preview_door_fresh_key",
      "action": {
       "actor": "background_job",
       "steps": [
        "issue `dprb-<run>` with `bin/holo clients issue dprb-<run> --scopes archive:read --env preview` and keep its `secret:` value in memory only",
        "POST `{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}` to `https://holocron-archive-preview.justin-d51.workers.dev/mcp` with that bearer and count the `tools` array",
        "call `probeDoor({ url: 'https://holocron-archive-preview.justin-d51.workers.dev/mcp', key, timeoutMs: 10000 })`",
        "run `bin/holo clients list --env preview`, then revoke `dprb-<run>`"
       ]
      },
      "end_state": {
       "must_observe": [
        "verdict `ok` is `true`",
        "verdict `server` is `holocron-archive`",
        "verdict `toolCount` equals the raw `tools/list` count (`50` at fcf04b190)",
        "row `dprb-<run>` shows a LAST USED UTC time such as `2026-11-05 14:03 UTC`"
       ],
       "must_not_observe": [
        "verdict `ok` `false`",
        "`toolCount` `0`",
        "LAST USED `never` on `dprb-<run>`"
       ]
      }
     }
    ],
    "primary": true
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the preview door, a client `dprb-r-<run>` issued and then revoked with the real `bin/holo`, and the literal bearer `holo_not_a_real_key` WHEN the case probes the preview door with the revoked secret, then with the literal bearer, and serializes each verdict THEN the first verdict reads `DOOR_KEY_REFUSED` with `KEY_REVOKED` and `dprb-r-<run>` in `detail`, and the second reads `DOOR_KEY_REFUSED` with `KEY_UNKNOWN`; neither serialized verdict contains any part of either key",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/door-probe.test.ts",
   "test_function": "DPRB-KEY-REFUSED",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-KEY-REFUSED",
   "positive_example": "a revoked `dprb-r-<run>` key resolves `{ ok: false, reason: 'DOOR_KEY_REFUSED', detail: 'KEY_REVOKED Client dprb-r-<run> was revoked on <today> UTC.' }` and the serialized verdict holds no part of the secret. `holo_not_a_real_key` resolves `DOOR_KEY_REFUSED` with `KEY_UNKNOWN`.",
   "red_input": "a probe that classifies by `error.message` text, or that treats every HTTP error alike, reads the revoked key as `DOOR_HTTP` and loses `KEY_REVOKED`. A probe that echoes the request headers puts the secret into `detail`. Either makes the case red.",
   "test_tier": "integration",
   "verification_service": "the real deployed preview archive door `holocron-archive-preview` on workers.dev (real D1 `holocron-archive-preview`), reached by the official `@modelcontextprotocol/sdk` 1.30.0 Client over Streamable HTTP; real `bin/holo clients issue|revoke|list --env preview` against the operator's Cloudflare account",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real deployed preview archive door `holocron-archive-preview` on workers.dev (real D1 `holocron-archive-preview`), reached by the official `@modelcontextprotocol/sdk` 1.30.0 Client over Streamable HTTP; real `bin/holo clients issue|revoke|list --env preview` against the operator's Cloudflare account",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the probe is a stub that reports every door healthy",
      "a 401 is read as `DOOR_HTTP` or `DOOR_UNREACHABLE`, so the door's own refusal code is lost",
      "the probe copies the bearer or the Authorization header into `detail`",
      "the door is disconnected, so no 401 body arrives to read the code from"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "vitest stdout printing `{ ok: false, reason: 'DOOR_KEY_REFUSED', detail: 'KEY_REVOKED Client dprb-r-… was revoked on 2026-11-05 UTC.' }`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a door refusal of the monitor's key is reported as a key refusal carrying the door's own code, and that the key itself never appears in the report",
     "examples": [
      "reading the 401 status and the JSON `code` the SDK transport error carries"
     ]
    },
    "cases": [
     {
      "start_ref": "preview_door_refused_keys",
      "action": {
       "actor": "background_job",
       "steps": [
        "issue `dprb-r-<run>`, keep its secret in memory, then revoke it with `bin/holo clients revoke dprb-r-<run> --env preview`",
        "call `probeDoor({ url: 'https://holocron-archive-preview.justin-d51.workers.dev/mcp', key: <the revoked secret> })`",
        "serialize the verdict with `JSON.stringify`"
       ]
      },
      "end_state": {
       "must_observe": [
        "verdict `reason` is `DOOR_KEY_REFUSED`",
        "verdict `detail` contains `KEY_REVOKED` and `dprb-r-<run>`",
        "the serialized verdict contains `0` occurrences of the revoked secret's text"
       ],
       "must_not_observe": [
        "verdict `ok` `true`",
        "reason `DOOR_HTTP`",
        "the secret text inside `detail`",
        "an empty `detail`"
       ]
      }
     },
     {
      "start_ref": "preview_door_refused_keys",
      "action": {
       "actor": "background_job",
       "steps": [
        "call `probeDoor({ url: 'https://holocron-archive-preview.justin-d51.workers.dev/mcp', key: 'holo_not_a_real_key' })`"
       ]
      },
      "end_state": {
       "must_observe": [
        "verdict `reason` is `DOOR_KEY_REFUSED`",
        "verdict `detail` contains `KEY_UNKNOWN`"
       ],
       "must_not_observe": [
        "verdict `ok` `true`",
        "`holo_not_a_real_key` inside `detail`",
        "an empty `detail`"
       ]
      }
     }
    ],
    "primary": false
   }
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN four real addresses that are not the working door: the archive root, `https://mcp.holocrnlib.com/mcp` behind Access, `http://127.0.0.1:9/mcp`, and DeepWiki's public MCP server; every probe sends `holo_not_a_real_key` WHEN the case awaits `probeDoor` on each address THEN the archive root reads `DOOR_HTTP` with `detail` starting `HTTP 404`, the Access host reads `DOOR_HTTP` with `detail` starting `HTTP 302`, the refused port resolves `DOOR_UNREACHABLE`, and DeepWiki reads `DOOR_NOT_MCP` naming `DeepWiki`; no call rejects",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/door-probe.test.ts",
   "test_function": "DPRB-NOT-SERVING",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-NOT-SERVING",
   "positive_example": "the archive root reads `DOOR_HTTP` `HTTP 404 not_found`; `https://mcp.holocrnlib.com/mcp` reads `DOOR_HTTP` `HTTP 302`; `http://127.0.0.1:9/mcp` resolves `DOOR_UNREACHABLE`; `https://mcp.deepwiki.com/mcp` reads `DOOR_NOT_MCP` with `server DeepWiki`",
   "red_input": "the SDK's default fetch follows redirects, so `https://mcp.holocrnlib.com/mcp` lands on the Access login page and reads `DOOR_NOT_MCP` instead of `DOOR_HTTP` `HTTP 302`. A probe with no serverInfo name check passes `https://mcp.deepwiki.com/mcp` as healthy. A probe that lets the connect error escape rejects on `127.0.0.1:9`. Each makes the case red.",
   "test_tier": "integration",
   "verification_service": "real endpoints that do not serve the archive door correctly: the production archive Worker's root path (answers 404 `not_found`), `https://mcp.holocrnlib.com/mcp` (answers 302 to the Cloudflare Access login), a refused TCP port `127.0.0.1:9`, and DeepWiki's public MCP server `https://mcp.deepwiki.com/mcp` (a conformant MCP server named `DeepWiki`)",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real endpoints that do not serve the archive door correctly: the production archive Worker's root path (answers 404 `not_found`), `https://mcp.holocrnlib.com/mcp` (answers 302 to the Cloudflare Access login), a refused TCP port `127.0.0.1:9`, and DeepWiki's public MCP server `https://mcp.deepwiki.com/mcp` (a conformant MCP server named `DeepWiki`)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the probe is a stub that reports `ok:true` for any address",
      "a redirect is followed, so the Access login page is read instead of the 302",
      "any MCP server is accepted, so DeepWiki passes as the archive door",
      "a refused connect throws out of the probe instead of resolving a verdict"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "vitest stdout printing one verdict per address with its `reason` and `detail`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves each way an address can fail to be the working archive door resolves to its own named door failure instead of a pass or a thrown error",
     "examples": [
      "a fetch wrapper with `redirect: 'manual'` and `AbortSignal.timeout`, and a serverInfo name check after initialize"
     ]
    },
    "cases": [
     {
      "start_ref": "doors_not_serving",
      "action": {
       "actor": "background_job",
       "steps": [
        "call `probeDoor({ url: 'https://holocron-archive.justin-d51.workers.dev/', key: 'holo_not_a_real_key' })`"
       ]
      },
      "end_state": {
       "must_observe": [
        "verdict `reason` is `DOOR_HTTP`",
        "verdict `detail` starts with `HTTP 404`"
       ],
       "must_not_observe": [
        "verdict `ok` `true`",
        "reason `DOOR_UNREACHABLE`",
        "an empty `detail`"
       ]
      }
     },
     {
      "start_ref": "doors_not_serving",
      "action": {
       "actor": "background_job",
       "steps": [
        "call `probeDoor({ url: 'https://mcp.holocrnlib.com/mcp', key: 'holo_not_a_real_key' })`"
       ]
      },
      "end_state": {
       "must_observe": [
        "verdict `reason` is `DOOR_HTTP`",
        "verdict `detail` starts with `HTTP 302`"
       ],
       "must_not_observe": [
        "verdict `ok` `true`",
        "reason `DOOR_NOT_MCP` (a followed redirect would read the login page)",
        "an empty `detail`"
       ]
      }
     },
     {
      "start_ref": "doors_not_serving",
      "action": {
       "actor": "background_job",
       "steps": [
        "call `probeDoor({ url: 'http://127.0.0.1:9/mcp', key: 'holo_not_a_real_key' })` and await it"
       ]
      },
      "end_state": {
       "must_observe": [
        "the call resolves (does not reject) with verdict `reason` `DOOR_UNREACHABLE`"
       ],
       "must_not_observe": [
        "verdict `ok` `true`",
        "an unhandled rejection",
        "an empty `reason`"
       ]
      }
     },
     {
      "start_ref": "doors_not_serving",
      "action": {
       "actor": "background_job",
       "steps": [
        "call `probeDoor({ url: 'https://mcp.deepwiki.com/mcp', key: 'holo_not_a_real_key' })`"
       ]
      },
      "end_state": {
       "must_observe": [
        "verdict `reason` is `DOOR_NOT_MCP`",
        "verdict `detail` names the server `DeepWiki`"
       ],
       "must_not_observe": [
        "verdict `ok` `true`",
        "server `holocron-archive`",
        "an empty `detail`"
       ]
      }
     }
    ],
    "primary": false
   }
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the workerd lane's Node global setup has issued `dprb-wd-<run>` on preview and counted the door's tools with a raw `tools/list`, and provided both through vitest `provide` WHEN the workerd test reads them with `inject('dprbDoorKey')` and `inject('dprbToolCount')` and calls `probeDoor({ url: 'https://holocron-archive-preview.justin-d51.workers.dev/mcp', key })` inside workerd THEN the verdict is `{ ok: true, server: 'holocron-archive', toolCount: <the provided count> }`, with no `EvalError` anywhere, and the setup's teardown revokes `dprb-wd-<run>`",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/workerd/door-probe.test.ts",
   "test_function": "DPRB-WORKERD",
   "verify": "pnpm -C packages/monitor exec vitest run -c vitest.workers.config.ts tests/integration/workerd/door-probe.test.ts -t DPRB-WORKERD",
   "positive_example": "inside workerd, `probeDoor({ url: preview door, key: inject('dprbDoorKey') })` resolves `{ ok: true, server: 'holocron-archive', toolCount: inject('dprbToolCount') }` (50 at fcf04b190)",
   "red_input": "a probe built on `client.listTools()` resolves inside workerd `{ ok: false, reason: 'DOOR_NOT_MCP' }` (or `DOOR_NO_TOOLS`) with `EvalError: Code generation from strings disallowed for this context`, because SDK 1.30.0 compiles AJV validators for the door's outputSchema rows. On base the test file and module do not exist.",
   "test_tier": "integration",
   "verification_service": "a real local workerd started by `@cloudflare/vitest-pool-workers`, making real outbound HTTP to the deployed preview archive door with a key issued by real `bin/holo clients issue --env preview` in the lane's Node global setup",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "a real local workerd started by `@cloudflare/vitest-pool-workers`, making real outbound HTTP to the deployed preview archive door with a key issued by real `bin/holo clients issue --env preview` in the lane's Node global setup",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the probe calls `client.listTools()`, whose AJV validator compile throws `EvalError: Code generation from strings disallowed for this context` in workerd",
      "the probe is a stub that never leaves workerd",
      "the door is disconnected, so the workerd fetch gets no answer",
      "the probe imports a Node-only module, so the workerd bundle fails to load"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "workerd lane stdout printing `{ ok: true, server: 'holocron-archive', toolCount: 50 }`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the same probe the monitor runs returns a healthy verdict for the real door when it executes inside workerd",
     "examples": [
      "`client.request({ method: 'tools/list', params: {} }, ListToolsResultSchema)` instead of `listTools()`"
     ]
    },
    "cases": [
     {
      "start_ref": "workerd_preview_key",
      "action": {
       "actor": "background_job",
       "steps": [
        "inside workerd, read the key and the raw count with `inject('dprbDoorKey')` and `inject('dprbToolCount')`",
        "call `probeDoor({ url: 'https://holocron-archive-preview.justin-d51.workers.dev/mcp', key })`"
       ]
      },
      "end_state": {
       "must_observe": [
        "verdict `ok` is `true`",
        "verdict `server` is `holocron-archive`",
        "verdict `toolCount` equals the provided raw count (`50` at fcf04b190)"
       ],
       "must_not_observe": [
        "verdict `ok` `false`",
        "`EvalError` in `detail`",
        "`toolCount` `0`"
       ]
      }
     }
    ],
    "primary": false
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The verdict's `ok` is true when the probe opens the preview door with an active `archive:read` key.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-HEALTHY",
   "positive_example": "a fresh `dprb-<run>` `archive:read` key against the preview door resolves `ok: true`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The verdict's `toolCount` equals the `tools` array length of a raw `tools/list` POST with the same key.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-HEALTHY",
   "positive_example": "`toolCount` 50 equals the raw `tools/list` count 50 at fcf04b190"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The probing client's LAST USED in `bin/holo clients list --env preview` is a UTC time when the probe has run once.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-HEALTHY",
   "positive_example": "`bin/holo clients list --env preview` shows `dprb-<run>` with a LAST USED such as `2026-11-05 14:03 UTC`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The verdict's `reason` is `DOOR_KEY_REFUSED` with `KEY_REVOKED` in `detail` when the key was revoked before the probe.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-KEY-REFUSED",
   "positive_example": "a revoked `dprb-r-<run>` key resolves `DOOR_KEY_REFUSED` with `KEY_REVOKED Client dprb-r-<run> was revoked on <today> UTC.`"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The serialized verdict contains no part of the key when the door refuses that key.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-KEY-REFUSED",
   "positive_example": "`JSON.stringify(verdict)` for the revoked key contains 0 occurrences of its secret"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The verdict's `detail` starts with `HTTP 302` when the url is `https://mcp.holocrnlib.com/mcp`.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-NOT-SERVING",
   "positive_example": "`https://mcp.holocrnlib.com/mcp` resolves `DOOR_HTTP` with `detail` beginning `HTTP 302`"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The probe resolves with reason `DOOR_UNREACHABLE` when the url is `http://127.0.0.1:9/mcp`.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-NOT-SERVING",
   "positive_example": "`http://127.0.0.1:9/mcp` resolves `DOOR_UNREACHABLE` and does not reject"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The verdict's `reason` is `DOOR_NOT_MCP` when the url is `https://mcp.deepwiki.com/mcp`.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/door-probe.test.ts -t DPRB-NOT-SERVING",
   "positive_example": "`https://mcp.deepwiki.com/mcp` resolves `DOOR_NOT_MCP` with `detail` `server DeepWiki`"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "The verdict's `ok` is true when the probe runs inside workerd against the preview door.",
   "maps_to_ac": "AC-4",
   "verify": "pnpm -C packages/monitor exec vitest run -c vitest.workers.config.ts tests/integration/workerd/door-probe.test.ts -t DPRB-WORKERD",
   "positive_example": "inside workerd the preview door with the injected key resolves `ok: true` and `toolCount` 50"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/monitor/src/door-probe.ts (NEW)",
   "packages/monitor/tests/integration/door-probe.test.ts (NEW)",
   "packages/monitor/tests/integration/workerd/door-probe.test.ts (NEW)",
   "packages/monitor/tests/integration/workerd/door-key.setup.ts (NEW)",
   "packages/monitor/vitest.workers.config.ts (MODIFY)",
   "AGENTS.md (MODIFY)"
  ],
  "write_prohibited": [
   "packages/monitor/package.json, packages/monitor/wrangler.jsonc, packages/monitor/vitest.config.ts, packages/monitor/migrations/** and pnpm-lock.yaml - MON-001's",
   "packages/monitor/src/targets.ts, packages/monitor/src/probe.ts, packages/monitor/src/incident.ts, packages/monitor/src/alert.ts and packages/monitor/src/index.ts - MON-003's; it imports probeDoor",
   "packages/monitor/tests/integration/page-alerts.test.ts - MON-003's, holding MON-DOOR-ONLY-ALERT",
   "packages/archive/** - the door is read as the contract, never changed",
   "packages/web/** and packages/platform/** - read as the pattern, never changed"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->

## Handoff

```json
{"task":"DPRB-001","commit_sha":"e6adfcef44bbaf900ec0668f90104601cd5a99d7","done":"`probeDoor({url, key, timeoutMs?})` landed in `packages/monitor/src/door-probe.ts`: it opens the archive door with the official MCP SDK 1.30.0 `Client` over `StreamableHTTPClientTransport`, runs `initialize` then `tools/list` through `client.request(..., ListToolsResultSchema)` and never the `listTools()` helper, closes in a `finally`, and resolves exactly one `DoorVerdict` instead of throwing — `DOOR_KEY_REFUSED` (the door's own `{code,message}`), `DOOR_HTTP` (status plus 80 body chars), `DOOR_UNREACHABLE` (connect/timeout), `DOOR_NOT_MCP` (wrong serverInfo), `DOOR_NO_TOOLS` — with `detail` scrubbed to one line, the key replaced by `[key]`, cut to 200 chars; the Node lane tests hit the real deployed preview door and the real Cloudflare Access host plus a refused port and DeepWiki, the workerd lane test bundles the same module and reads the real door with a key minted and revoked by a Node globalSetup, `AGENTS.md` gained the `DOOR_PROBE_KEY` secret-index entry, and the reviewed state `e6adfcef44bbaf900ec0668f90104601cd5a99d7` (product change `c4e6b9e0`) merged to `main` as `6a6c29bbcc8007412f875697c755c6449eab2d25`.","deviations":["`packages/monitor/vitest.workers.config.ts` carries a `@vitest/expect` alias and `reporters: ['verbose']` beyond the task's stated scope; both are load-bearing for the workerd lane and were kept.","The AC-1 remediation added a second run-scoped client `dprb-raw-<run>` so the raw `tools/list` count no longer shares `dprb-<run>` with `probeDoor`, a scope addition introduced after the first review blocked AC-1.","The probe's healthy-path `toolCount` assertion compares against a same-run raw count rather than a hardcoded 50, and the door's UTC day stamp is accepted within 36 hours rather than the same day, both to avoid a flake at a midnight crossing."],"concerns":["AC-4's `EvalError` premise cannot hold in the `@cloudflare/vitest-pool-workers` 0.23.0 lane because that lane backs `Function` with an unsafe-eval binding, so the `listTools()` negative control is unprovable there even though the ban still holds for the deployed Worker.","TC-2's wording still says the raw count is taken 'with the same key', while the repair takes it with a second client `dprb-raw-<run>`, which is exactly what makes the stamp attributable.","`AGENTS.md` records `DOOR_PROBE_KEY` as existing only as a Worker secret put by `wrangler secret put`, so a missing or stale secret cannot be detected from the repo and surfaces only as a door verdict at cron time.","This record is a substitute author's account written from the two reports on file after the original implementer's session became unreachable, so nothing in it was re-verified against the working tree in this session."],"findings":["First review blocked AC-1 because the case's own raw `tools/list` POST with the same client already stamped LAST USED, so a constant-healthy stub passed and the case could not tell a probe that opened the door from one that never left.","`c4e6b9e0` mints `dprb-raw-<run>` for the raw count, keeps `dprb-<run>` exclusive to `probeDoor`, asserts the raw client's own stamp landed, asserts the probe client is still `never` immediately before the probe, asserts the stamp afterwards, and revokes both in nested `finally` blocks.","Re-review confirmed the constant stub now fails on the LAST USED assertion while the unmutated run passes, and that all four ACs plus nine TCs pass at `e6adfcef44bbaf900ec0668f90104601cd5a99d7`.","Healthy `toolCount` is compared to a same-run raw count rather than a hardcoded 50, keeping the assertion honest if the door's tool surface changes.","The door's UTC day stamp is accepted within 36 hours so a midnight crossing is not a flake."],"scope_impact":[{"target":"DPRB-001","found":"The monitor had no probe that could prove the archive door was healthy from the outside, and the first AC-1 test could not distinguish an opened door from an unvisited one.","change":"`packages/monitor/src/door-probe.ts` now exports `probeDoor` with five verdict classes and a scrubbed `detail`, verified in a Node lane against the real preview door and in a workerd lane with a minted-then-revoked key, merged to `main` as `6a6c29bbcc8007412f875697c755c6449eab2d25`."},{"target":"AGENTS.md","found":"The secret index had no entry for the monitor door client's credential.","change":"A `DOOR_PROBE_KEY` entry states the credential exists only as a Worker secret put by `wrangler secret put`, is never a `vars` entry or a file here, and is replaced via `holo clients revoke monitor` plus re-issue."},{"target":"ROADMAP","found":"DPRB-001 is approved and merged, with two advisories that outlive the task (the workerd `EvalError` limit and the TC-2 wording).","change":"Recommend recording DPRB-001 done at `e6adfcef44bbaf900ec0668f90104601cd5a99d7` and carrying both advisories forward rather than closing them silently."}],"feedback":["The AC-1 block was a real catch worth reusing: any probe of an external side effect must keep a separate identity for its own setup work, or the test cannot attribute the effect it observes.","The rescue pattern from `c4e6b9e0` — second client for the baseline, assert the baseline stamp, assert the probe identity is still `never` immediately before the call, assert the stamp after, revoke both in nested `finally` — generalizes to every door, webhook, or rate-limit probe.","Keep the `@vitest/expect` alias and `reporters: ['verbose']` in `packages/monitor/vitest.workers.config.ts`; dropping either breaks the workerd lane even though neither is named in the task.","Update TC-2's wording to say the raw count is taken with a second client, so the test text names the mechanism that makes the stamp attributable.","Add a standing note that a secret-index entry describing a Worker-only secret should say plainly that its absence is undetectable from the repo, so the next operator does not read the entry as proof the secret is set."]}
```
