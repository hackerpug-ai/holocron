# DOOR-005 — Resolve the named client from its bearer key on every call

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: F
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: b50bacfef278a70744bb3e1807a34c1010dd5ec0
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** The cloud door admits anyone: DOOR-004's endpoint answers every request. The device matches four env-var keys by string equality, with no named client, no last-used time and no way to revoke one key alone.

**Why it matters.** CAP-KEY-01 depends on the door resolving a named client on every call. Without it nothing can be attributed, scoped or revoked, and gate steps 28 and 30 cannot pass.

**Current.** At HEAD 4f6ff66ec `packages/platform/src/http/middleware/scoped-key.ts` compares the bearer with four env values (lines 58-65). No `auth.ts` exists. `client_keys` arrives with DOOR-003 and `holo clients issue` with DOOR-007.

**Desired.** Every request to `/mcp` is hashed and looked up in `client_keys`. No row: `401 KEY_UNKNOWN`. A revoked row: `401 KEY_REVOKED` naming the client, the UTC date and the re-issue command. An active row: the call proceeds and `last_used_at` is stamped.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Hash the bearer with SHA-256 and look the digest up in `client_keys` on every request, with no cache.
- MUST: Answer both refusals as a JSON body `{code, message, action}` on the HTTP response with status `401` and a `WWW-Authenticate: Bearer` header.
- MUST: Build the `KEY_REVOKED` message from `revoked_at` as `YYYY-MM-DD UTC`, and its action as `holo clients issue <name> --scopes` followed by the scope list.
- MUST: Make `tools/list` answer a JSON-RPC `result` with a `tools` array while no tool is registered (fusion ruling: DOOR-008's flow tests read it, and the SDK alone answers `Method not found`).
- MUST: UNIT_TEST_JUSTIFIED: turning one client row into admitted, KEY_UNKNOWN or the KEY_REVOKED body is pure logic with zero I/O. A revoked row can only be made by the real `holo clients revoke`, which lands in DOOR-008 after this task, so the integration proof of this branch is DOOR-008's flow FLOW-CLIENT01-revoke-propagation-bound.
- NEVER: Never store, log or echo a secret or the `Authorization` header.
- NEVER: Never cache a key row between requests, and never restart the door to make a test pass.
- NEVER: Never write a client row with SQL in a test: the only writer is the real `holo clients issue --local`.
- NEVER: Never edit `packages/platform/src/cli/**` or any file of the CLI lane.
- STRICTLY: Take the revoked date from `revoked_at`, never from a local clock.
- STRICTLY: Read D1 in tests only through `d1Rows()` with a `SELECT`.
- STRICTLY: Edit `door-endpoint.test.ts` only to send an issued key; DOOR-004's assertions stay as they are.

## SPECIFICATION

**Objective:** Resolve the named client from its bearer key on every request to the door: refuse an unknown or revoked key by name and code, admit an active key, and stamp its last-used time.

**Success state:** `door-auth.test.ts` and `door-auth-refusal.test.ts` pass 3 tests: a made-up key gets `401 KEY_UNKNOWN` while `auth-a`'s secret gets `200` and a `tools` array; one admitted call moves only `used-a`'s `last_used_at`; and the decision function turns a revoked row into `KEY_REVOKED` naming `bound-a`, `2026-03-02 UTC` and `holo clients issue bound-a --scopes`. DOOR-004's handshake test still passes with an issued key.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **one_client** (cli): On a fresh archive from `startDoor()`, `holo clients issue auth-a --scopes archive:read --local` has printed one `secret:` line. The CLI runs through `holo()` from `tests/harness/holo-cli.ts` with `persistTo` set to the door's state directory.
  - `client_keys`: 1 row, `auth-a`, active
- **two_clients** (cli): On a fresh archive from `startDoor()`, `holo clients issue used-a --scopes archive:read --local` and `holo clients issue idle-b --scopes archive:read --local` have each printed one `secret:` line. `SELECT name, last_used_at FROM client_keys` returns `null` for both.
  - `used-a`: `last_used_at` null
  - `idle-b`: `last_used_at` null
- **revoked_row** (public_api): A client row object built in the test, in the shape a `client_keys` SELECT returns: name `bound-a`, scopes `archive:read`, `revoked_at` `2026-03-02T01:30:00.000Z`. That instant is 2026-03-01 in Los Angeles and 2026-03-02 in UTC.
  - `name`: `bound-a`
  - `revoked_at`: `2026-03-02T01:30:00.000Z`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A bearer that matches no client is refused by code, and a key the CLI issued is admitted

**GIVEN** one client, `auth-a`, issued with the real CLI on a fresh archive, and the door running  
**WHEN** the test POSTs `tools/list` with a made-up key, with no `Authorization` header, and with `auth-a`'s secret  
**THEN** the made-up key and the missing header each get HTTP `401`, the first with `code` `KEY_UNKNOWN` and a `WWW-Authenticate: Bearer` header; `auth-a`'s secret gets HTTP `200` with a JSON-RPC `result` whose `tools` is an array; no key text appears in the Worker log

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-auth.test.ts` |
| Test function | `DOOR-005-UNKNOWN-KEY` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - the auth check is removed, so any bearer is admitted
  - the key table is a hardcoded env-var list as in `scoped-key.ts`
  - the lookup is a stub that compares raw secrets, so the hashed row never matches
- **evidence**: api_response, stdout (capture required: True)
- **build proof**: anything that proves a bearer matching no client row is refused by code before any MCP handling, while a key the CLI issued is admitted and gets a real `tools/list` answer even when no tool exists yet
- **case 1** — start `one_client` · actor: api_client
  - step: POST JSON-RPC `tools/list` to `<door>/mcp` with `Authorization: Bearer holo_not-a-real-key`
  - step: POST the same body with no `Authorization` header
  - step: POST the same body with `auth-a`'s secret
  - step: read the Worker log text from `logs()`
  - must_observe: the made-up key answers HTTP `401` with JSON `code` `KEY_UNKNOWN` and string fields `message` and `action`
  - must_observe: that `401` carries a `WWW-Authenticate` header starting with `Bearer`
  - must_observe: the request with no header answers HTTP `401`
  - must_observe: `auth-a`'s secret answers HTTP `200` with a JSON-RPC `result` whose `tools` is an array, before any tool exists
  - must_not_observe: HTTP `200` for the made-up key
  - must_not_observe: an empty `401` body
  - must_not_observe: a JSON-RPC `error` such as `Method not found` for the admitted `tools/list`
  - must_not_observe: the text `holo_not-a-real-key` or `auth-a`'s secret in the Worker log

</details>

### AC-2 — An admitted call, and only an admitted call, stamps the caller's last-used time

**GIVEN** two clients, `used-a` and `idle-b`, issued with the real CLI, both with `last_used_at` null  
**WHEN** `used-a`'s secret completes one MCP `initialize` and a made-up key is refused once  
**THEN** `used-a`'s `last_used_at` is a UTC time within `120` seconds of the test clock; `idle-b`'s is still `null`; `client_keys` still holds `2` rows

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-auth.test.ts` |
| Test function | `DOOR-005-LAST-USED` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-LAST-USED` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - the door never writes `last_used_at` (no-op)
  - the door updates every row instead of the caller's row
  - `last_used_at` is a hardcoded value that does not come from the admitted call
- **evidence**: db_query, api_response (capture required: True)
- **build proof**: anything that proves an admitted call, and only an admitted call, stamps the calling client's last-used time in UTC
- **case 1** — start `two_clients` · actor: api_client
  - step: read `SELECT name, last_used_at FROM client_keys` with `d1Rows`
  - step: complete one MCP `initialize` with `used-a`'s secret
  - step: POST one `tools/list` with the made-up key `holo_not-a-real-key`
  - step: read the same `SELECT` again
  - must_observe: the `used-a` row's `last_used_at` is an ISO-8601 UTC time within `120` seconds of the test's own clock
  - must_observe: the `idle-b` row's `last_used_at` is still `null`
  - must_observe: `client_keys` still holds exactly `2` rows
  - must_not_observe: `null` on the `used-a` row after the call
  - must_not_observe: a third row created by the refused call
  - must_not_observe: an empty result set

</details>

### AC-3 — The refusal for a revoked row is built from that row alone: its name, its revoked date in UTC, and the re-issue command

**GIVEN** a client row object built in the test with name `bound-a` and `revoked_at` `2026-03-02T01:30:00.000Z`  
**WHEN** the exported decision function of `auth.ts` is called with that row, with the same row made active, and with no row  
**THEN** the revoked row gives `401` `KEY_REVOKED` whose `message` holds `bound-a` and `2026-03-02 UTC` and whose `action` holds `holo clients issue bound-a --scopes`; the active row is admitted; no row gives `401` `KEY_UNKNOWN`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-auth-refusal.test.ts` |
| Test function | `DOOR-005-REVOKED-REFUSAL` |
| Tier | `unit` |
| Verification service | none: a pure function with no I/O |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth-refusal.test.ts -t DOOR-005-REVOKED-REFUSAL` |
| Unit test justified | UNIT_TEST_JUSTIFIED: turning one client row into admitted, KEY_UNKNOWN or the KEY_REVOKED body is pure logic with zero I/O. A revoked row can only be made by the real `holo clients revoke`, which lands in DOOR-008 after this task, so the integration proof of this branch is DOOR-008's flow FLOW-CLIENT01-revoke-propagation-bound. |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: unit · **service**: none: a pure function with no I/O
- **negative control** — would fail if:
  - the date is taken from the local clock instead of `revoked_at`
  - the body is a hardcoded generic refusal with the client name absent
  - the revoked check is removed, so a revoked row is admitted
- **evidence**: stdout (capture required: True)
- **build proof**: anything that proves the refusal for a revoked row is built only from that row: its name, its `revoked_at` date in UTC, and the re-issue command
- **case 1** — start `revoked_row` · actor: api_client
  - step: set the process time zone to `America/Los_Angeles`
  - step: call the exported decision function of `packages/archive/src/door/auth.ts` with the revoked row
  - must_observe: the decision is a refusal with HTTP status `401` and `code` `KEY_REVOKED`
  - must_observe: `message` contains `bound-a` and `2026-03-02 UTC`
  - must_observe: `action` contains `holo clients issue bound-a --scopes`
  - must_not_observe: the local date `2026-03-01` in the message
  - must_not_observe: an empty `message`
  - must_not_observe: an admitted decision for the revoked row
- **case 2** — start `revoked_row` · actor: api_client
  - step: call the function with the same row after setting `revoked_at` to `null`
  - step: call the function with no row
  - must_observe: the active row is admitted as client `bound-a` with scopes `archive:read`
  - must_observe: no row gives a refusal with status `401` and `code` `KEY_UNKNOWN`
  - must_not_observe: `KEY_REVOKED` for the active row
  - must_not_observe: an empty decision

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The door answers HTTP 401 with `code` `KEY_UNKNOWN` when the bearer matches no client row. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY` |
| TC-2 | The door answers HTTP 200 with a JSON-RPC `result` whose `tools` is an array when a key issued by the CLI calls `tools/list` before any tool exists. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY` |
| TC-3 | The Worker log holds 0 occurrences of a bearer key when admitted and refused calls have been made. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY` |
| TC-4 | `last_used_at` of the calling client is a UTC time within 120 seconds of the call when the call was admitted. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-LAST-USED` |
| TC-5 | `last_used_at` of every other client is unchanged when a call was refused. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-LAST-USED` |
| TC-6 | The refusal message contains `2026-03-02 UTC` when `revoked_at` is `2026-03-02T01:30:00.000Z` and the process time zone is `America/Los_Angeles`. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth-refusal.test.ts -t DOOR-005-REVOKED-REFUSAL` |

## READING LIST (canonical pattern first)

- packages/platform/src/http/middleware/scoped-key.ts :37-65 — today's match: four env-var keys compared by string equality, and keyFingerprint as the only log-safe form of a key
- packages/platform/src/http/middleware/scoped-key.ts :130-181 — bearer extraction and the 401 JSON answers this task replaces with KEY_UNKNOWN and KEY_REVOKED
- packages/platform/src/mcp/gateway.ts :12-23 — tools are registered in a loop; the SDK answers `Method not found` to `tools/list` until one tool is registered, so the endpoint must answer an empty `tools` array itself while the door serves none
- packages/platform/src/mcp/gateway.ts :79-90 — the per-request entry: the key check runs here, before a server or transport is built
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :27-53 — key lifecycle: hashed rows, D1 read on every call, 401 KEY_REVOKED with date and re-issue action, an admitted in-flight call may finish
- .spec/scenarios/uc-client-01/FLOW-CLIENT01-revoke-propagation-bound.scenario.md :1-13 — the locked flow DOOR-008 owns; it is the first integration proof of this task's KEY_REVOKED branch

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/auth.ts (NEW)
- packages/archive/src/door/endpoint.ts (MODIFY)
- packages/archive/tests/sprint-01/door-auth.test.ts (NEW)
- packages/archive/tests/sprint-01/door-auth-refusal.test.ts (NEW)
- packages/archive/tests/sprint-01/door-endpoint.test.ts (MODIFY)

**WRITE-PROHIBITED**

- packages/web/** - the cockpit is untouched
- packages/platform/src/mcp/** and packages/platform/src/http/** - the device door is read as the pattern, never changed
- packages/platform/src/cli/** - the CLI is mastra-planner's; a client row is written only by running it
- packages/archive/tests/harness/** - DOOR-016's and CLI-102's helpers are used as they are
- packages/archive/migrations/** - DOOR-003's schema is read, never changed
- .spec/e2e-policy/** - this task owns no flow and no policy

**SUPERSEDES**

- packages/archive/tests/sprint-01/door-endpoint.test.ts

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01
- **provide**: the authenticated client context (`clientId`, `name`, `scopes`) on every request
- **provide**: `401 KEY_UNKNOWN` and `401 KEY_REVOKED` as a JSON body `{code, message, action}` on the HTTP response, readable with curl and with no MCP handshake
- **provide**: `last_used_at` written in UTC on each admitted call
- **provide**: `tools/list` answering a JSON-RPC `result` with a `tools` array while the door serves no tool
- **consume**: `client_keys` rows (DOOR-003)
- **consume**: the door endpoint (DOOR-004)
- **consume**: `startDoor()`, `connectClient()`, `rawPost()` and `logs()` (DOOR-016)
- **consume**: `holo clients issue --local` (DOOR-007), run through `holo()` and read through `d1Rows()` from `tests/harness/holo-cli.ts` (CLI-102)
- **boundary_contract**: hashed keys only: the Worker compares SHA-256 digests and never stores or logs a secret
- **boundary_contract**: the key row is read from D1 on every call, so revocation applies on the next request
- **boundary_contract**: a call that already authenticated may finish
- **boundary_contract**: dates are stated in UTC, the only clock a Worker has
- **boundary_contract**: a re-issued name carries a new hash, so its old secret is then unknown, not revoked

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Client identity and key lifecycle)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-KEY-01)
- ~/Projects/brain/docs/mcp-rules/security.md (WWW-Authenticate on 401, no key in a URL, Authorization redacted from logs)

**Interaction notes**

- ORDER IN THE HANDLER: extract the bearer, hash it, read the row, decide. Only an admitted request reaches the MCP server and transport.
- ONE DECISION FUNCTION: export a pure function from `auth.ts` that takes the row, or null, and returns the decision. The handler and AC-3's unit test both call it.
- EMPTY TOOL LIST: while the catalog is empty, register a `tools/list` handler that answers `{ tools: [] }`. DOOR-010 replaces it when it registers the first tools; the SDK refuses two handlers for one method.
- AUTH MODEL: named static bearer keys, as PRD stance 4 decides. This departs from the OAuth 2.1 default in `security.md`; the other rules of that file stand.

**Pattern:**

```ts
export function decide(row: ClientRow | null): Decision {
  if (!row) return refuse('KEY_UNKNOWN', 'This key matches no client.', 'holo clients issue <name> --scopes <list>');
  if (row.revoked_at) {
    const day = row.revoked_at.slice(0, 10);
    return refuse('KEY_REVOKED', `Client ${row.name} was revoked on ${day} UTC.`,
      `holo clients issue ${row.name} --scopes ${row.scopes.join(',')}`);
  }
  return { admitted: true, client: { clientId: row.clientId, name: row.name, scopes: row.scopes } };
}
```

**Pattern source:** `packages/platform/src/http/middleware/scoped-key.ts:130-181 (bearer extraction and 401 bodies this replaces)`

**Anti-pattern:** Comparing raw secrets; an in-memory key map; `new Date()` for the revoked date; a generic `401` with no code; logging the header to debug; a SQL insert of a client row in a test; answering the refusal as an MCP tool error instead of an HTTP `401`.

## AGENT INSTRUCTIONS (TDD Flow)

Write `door-auth.test.ts` and `door-auth-refusal.test.ts` FIRST. Run them: AC-1 fails because the made-up key gets `200`, AC-2 fails because `last_used_at` stays null, and AC-3 fails because `auth.ts` does not exist. Save that RED run under `.tmp/DOOR-005/cycle-1/red/`. Then write the pure decision function, the lookup and the `last_used_at` update, and wire them into `endpoint.ts` before the transport. Last, give DOOR-004's handshake test an issued key and run it again.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED then GREEN (AC-1) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY` | exit 1 before `auth.ts` exists; exit 0 with 1 test passed after |
| GREEN (AC-2) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-LAST-USED` | exit 0 with 1 test passed |
| GREEN (AC-3, unit) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth-refusal.test.ts -t DOOR-005-REVOKED-REFUSAL` | exit 0 with 1 test passed |
| regression (DOOR-004 handshake with a key) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE` | exit 0 with 1 test passed |
| curl, as gate step 30 | `curl -s -i -X POST http://127.0.0.1:<dev.port>/mcp -H 'Authorization: Bearer holo_not-a-real-key' -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'` | the status line reads `401` and the body contains `KEY_UNKNOWN` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/auth.ts packages/archive/src/door/endpoint.ts packages/archive/tests/sprint-01/door-auth.test.ts packages/archive/tests/sprint-01/door-auth-refusal.test.ts packages/archive/tests/sprint-01/door-endpoint.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: CAP-KEY-01 names mcp-implementer; auth enforcement at the MCP door is this suite's role.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-005/cycle-N/`
- the `401` body and headers from the curl gate
- the before and after `SELECT name, last_used_at FROM client_keys` rows
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- AC-1 and AC-2 ran against the real `wrangler dev` Worker with clients issued by the real CLI, and their negative controls fail the stated way
- The key row is read on every request: no cache, no module-level map
- No secret and no `Authorization` header appears in any log line, test output or committed file
- security-reviewer has reviewed this task: it is the door's trust boundary (CAP-KEY-01)
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-003, DOOR-004, DOOR-016, DOOR-007
- Blocks: DOOR-008, DOOR-010, DOOR-017, DOOR-020

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/mcp-rules/security.md
- ~/Projects/brain/docs/mcp-rules/logging-and-progress.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- GATE STEPS: steps 7, 9, 12, 26, 28, 29, 30 and 34 exercise this task. Step 28 reads `401`, `KEY_REVOKED`, the client name, the UTC date and `holo clients issue`; step 30 reads `401` and `KEY_UNKNOWN`.
- FLOW OWNERSHIP: the fusion round gave `FLOW-CLIENT01-revoke-propagation-bound` to DOOR-008. A revoked row can only be made by the real `holo clients revoke`, which lands after this task, so AC-3 proves the `KEY_REVOKED` branch as pure logic and DOOR-008's flow is its first integration proof.
- FIX ROUTING: if a DOOR-008 revoke flow fails on the door's answer, the fix belongs in this task's `auth.ts`, which is outside DOOR-008's write paths.
- SUPERSEDES: `door-endpoint.test.ts` is DOOR-004's. This task edits it only to send an issued key, because the door now refuses a request with none.
- LIST COLUMNS: between DOOR-007 and CLI-101 `holo clients list` prints no LAST USED column, so AC-2 reads `last_used_at` with `d1Rows()`.
- REVIEW: the committed plan asks security-reviewer to review this task beside mcp-reviewer.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-005",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "one_client": {
   "description": "On a fresh archive from `startDoor()`, `holo clients issue auth-a --scopes archive:read --local` has printed one `secret:` line. The CLI runs through `holo()` from `tests/harness/holo-cli.ts` with `persistTo` set to the door's state directory.",
   "seed_method": "cli",
   "records": [
    "`client_keys`: 1 row, `auth-a`, active"
   ]
  },
  "two_clients": {
   "description": "On a fresh archive from `startDoor()`, `holo clients issue used-a --scopes archive:read --local` and `holo clients issue idle-b --scopes archive:read --local` have each printed one `secret:` line. `SELECT name, last_used_at FROM client_keys` returns `null` for both.",
   "seed_method": "cli",
   "records": [
    "`used-a`: `last_used_at` null",
    "`idle-b`: `last_used_at` null"
   ]
  },
  "revoked_row": {
   "description": "A client row object built in the test, in the shape a `client_keys` SELECT returns: name `bound-a`, scopes `archive:read`, `revoked_at` `2026-03-02T01:30:00.000Z`. That instant is 2026-03-01 in Los Angeles and 2026-03-02 in UTC.",
   "seed_method": "public_api",
   "records": [
    "`name`: `bound-a`",
    "`revoked_at`: `2026-03-02T01:30:00.000Z`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN one client, `auth-a`, issued with the real CLI on a fresh archive, and the door running WHEN the test POSTs `tools/list` with a made-up key, with no `Authorization` header, and with `auth-a`'s secret THEN the made-up key and the missing header each get HTTP `401`, the first with `code` `KEY_UNKNOWN` and a `WWW-Authenticate: Bearer` header; `auth-a`'s secret gets HTTP `200` with a JSON-RPC `result` whose `tools` is an array; no key text appears in the Worker log",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-auth.test.ts",
   "test_function": "DOOR-005-UNKNOWN-KEY",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY",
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
      "the auth check is removed, so any bearer is admitted",
      "the key table is a hardcoded env-var list as in `scoped-key.ts`",
      "the lookup is a stub that compares raw secrets, so the hashed row never matches"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout"
     ],
     "examples": [
      "the `401` body and its `WWW-Authenticate` header",
      "the `200` body of the admitted `tools/list`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a bearer matching no client row is refused by code before any MCP handling, while a key the CLI issued is admitted and gets a real `tools/list` answer even when no tool exists yet",
     "examples": [
      "hash the bearer with SHA-256 and look the digest up in `client_keys` on every request"
     ]
    },
    "cases": [
     {
      "start_ref": "one_client",
      "action": {
       "actor": "api_client",
       "steps": [
        "POST JSON-RPC `tools/list` to `<door>/mcp` with `Authorization: Bearer holo_not-a-real-key`",
        "POST the same body with no `Authorization` header",
        "POST the same body with `auth-a`'s secret",
        "read the Worker log text from `logs()`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the made-up key answers HTTP `401` with JSON `code` `KEY_UNKNOWN` and string fields `message` and `action`",
        "that `401` carries a `WWW-Authenticate` header starting with `Bearer`",
        "the request with no header answers HTTP `401`",
        "`auth-a`'s secret answers HTTP `200` with a JSON-RPC `result` whose `tools` is an array, before any tool exists"
       ],
       "must_not_observe": [
        "HTTP `200` for the made-up key",
        "an empty `401` body",
        "a JSON-RPC `error` such as `Method not found` for the admitted `tools/list`",
        "the text `holo_not-a-real-key` or `auth-a`'s secret in the Worker log"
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
   "description": "GIVEN two clients, `used-a` and `idle-b`, issued with the real CLI, both with `last_used_at` null WHEN `used-a`'s secret completes one MCP `initialize` and a made-up key is refused once THEN `used-a`'s `last_used_at` is a UTC time within `120` seconds of the test clock; `idle-b`'s is still `null`; `client_keys` still holds `2` rows",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-auth.test.ts",
   "test_function": "DOOR-005-LAST-USED",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-LAST-USED",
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
      "the door never writes `last_used_at` (no-op)",
      "the door updates every row instead of the caller's row",
      "`last_used_at` is a hardcoded value that does not come from the admitted call"
     ]
    },
    "evidence": {
     "forms": [
      "db_query",
      "api_response"
     ],
     "examples": [
      "`SELECT name, last_used_at FROM client_keys` before and after the call"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves an admitted call, and only an admitted call, stamps the calling client's last-used time in UTC",
     "examples": [
      "an `UPDATE client_keys SET last_used_at` for the resolved client id after admission"
     ]
    },
    "cases": [
     {
      "start_ref": "two_clients",
      "action": {
       "actor": "api_client",
       "steps": [
        "read `SELECT name, last_used_at FROM client_keys` with `d1Rows`",
        "complete one MCP `initialize` with `used-a`'s secret",
        "POST one `tools/list` with the made-up key `holo_not-a-real-key`",
        "read the same `SELECT` again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the `used-a` row's `last_used_at` is an ISO-8601 UTC time within `120` seconds of the test's own clock",
        "the `idle-b` row's `last_used_at` is still `null`",
        "`client_keys` still holds exactly `2` rows"
       ],
       "must_not_observe": [
        "`null` on the `used-a` row after the call",
        "a third row created by the refused call",
        "an empty result set"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN a client row object built in the test with name `bound-a` and `revoked_at` `2026-03-02T01:30:00.000Z` WHEN the exported decision function of `auth.ts` is called with that row, with the same row made active, and with no row THEN the revoked row gives `401` `KEY_REVOKED` whose `message` holds `bound-a` and `2026-03-02 UTC` and whose `action` holds `holo clients issue bound-a --scopes`; the active row is admitted; no row gives `401` `KEY_UNKNOWN`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-auth-refusal.test.ts",
   "test_function": "DOOR-005-REVOKED-REFUSAL",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth-refusal.test.ts -t DOOR-005-REVOKED-REFUSAL",
   "test_tier": "unit",
   "verification_service": "none: a pure function with no I/O",
   "unit_test_justified": "UNIT_TEST_JUSTIFIED: turning one client row into admitted, KEY_UNKNOWN or the KEY_REVOKED body is pure logic with zero I/O. A revoked row can only be made by the real `holo clients revoke`, which lands in DOOR-008 after this task, so the integration proof of this branch is DOOR-008's flow FLOW-CLIENT01-revoke-propagation-bound.",
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "unit",
    "verification_service": "none: a pure function with no I/O",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the date is taken from the local clock instead of `revoked_at`",
      "the body is a hardcoded generic refusal with the client name absent",
      "the revoked check is removed, so a revoked row is admitted"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "the asserted refusal object"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the refusal for a revoked row is built only from that row: its name, its `revoked_at` date in UTC, and the re-issue command",
     "examples": [
      "one exported pure function in `auth.ts` that takes the row, or null, and returns the decision"
     ]
    },
    "cases": [
     {
      "start_ref": "revoked_row",
      "action": {
       "actor": "api_client",
       "steps": [
        "set the process time zone to `America/Los_Angeles`",
        "call the exported decision function of `packages/archive/src/door/auth.ts` with the revoked row"
       ]
      },
      "end_state": {
       "must_observe": [
        "the decision is a refusal with HTTP status `401` and `code` `KEY_REVOKED`",
        "`message` contains `bound-a` and `2026-03-02 UTC`",
        "`action` contains `holo clients issue bound-a --scopes`"
       ],
       "must_not_observe": [
        "the local date `2026-03-01` in the message",
        "an empty `message`",
        "an admitted decision for the revoked row"
       ]
      }
     },
     {
      "start_ref": "revoked_row",
      "action": {
       "actor": "api_client",
       "steps": [
        "call the function with the same row after setting `revoked_at` to `null`",
        "call the function with no row"
       ]
      },
      "end_state": {
       "must_observe": [
        "the active row is admitted as client `bound-a` with scopes `archive:read`",
        "no row gives a refusal with status `401` and `code` `KEY_UNKNOWN`"
       ],
       "must_not_observe": [
        "`KEY_REVOKED` for the active row",
        "an empty decision"
       ]
      }
     }
    ],
    "unit_test_justified": "UNIT_TEST_JUSTIFIED: turning one client row into admitted, KEY_UNKNOWN or the KEY_REVOKED body is pure logic with zero I/O. A revoked row can only be made by the real `holo clients revoke`, which lands in DOOR-008 after this task, so the integration proof of this branch is DOOR-008's flow FLOW-CLIENT01-revoke-propagation-bound."
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The door answers HTTP 401 with `code` `KEY_UNKNOWN` when the bearer matches no client row.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The door answers HTTP 200 with a JSON-RPC `result` whose `tools` is an array when a key issued by the CLI calls `tools/list` before any tool exists.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The Worker log holds 0 occurrences of a bearer key when admitted and refused calls have been made.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`last_used_at` of the calling client is a UTC time within 120 seconds of the call when the call was admitted.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-LAST-USED"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`last_used_at` of every other client is unchanged when a call was refused.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-LAST-USED"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The refusal message contains `2026-03-02 UTC` when `revoked_at` is `2026-03-02T01:30:00.000Z` and the process time zone is `America/Los_Angeles`.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth-refusal.test.ts -t DOOR-005-REVOKED-REFUSAL"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/auth.ts",
   "packages/archive/src/door/endpoint.ts",
   "packages/archive/tests/sprint-01/door-auth.test.ts",
   "packages/archive/tests/sprint-01/door-auth-refusal.test.ts",
   "packages/archive/tests/sprint-01/door-endpoint.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-005",
  "commit_sha": "b50bacfef278a70744bb3e1807a34c1010dd5ec0",
  "done": "DOOR-005 lands the door's client identity. `packages/archive/src/door/auth.ts` hashes the bearer with SHA-256, reads `client_keys` on every request through D1 (no cache, no module state), and returns one pure `decide(row|null)` result: `KEY_UNKNOWN` for no row, `KEY_REVOKED` built from `revoked_at` (its UTC day, the client name and `holo clients issue <name> --scopes <list>`) for a revoked row, and an admitted `{clientId, name, scopes}` for an active one; both refusals are a `{code, message, action}` JSON body with status 401 and `WWW-Authenticate: Bearer`, and an admitted call stamps that client's `last_used_at` with SQLite's UTC clock. `endpoint.ts` checks the key before any MCP server or transport exists, and registers the `tools` capability plus an empty `tools/list` handler so an admitted list answers `{\"tools\":[]}` instead of `Method not found` (DOOR-010 replaces it). DOOR-004's handshake test now issues its client through the real CLI; every DOOR-004 assertion is untouched. Verified on real `wrangler dev` (workerd) + real local D1/R2 with client rows written only by `bin/holo`, RED evidence first for all three ACs, plus the curl gate step 30 on a live dev door.",
  "deviations": [
    "`createDoorServer()` now passes `{ capabilities: { tools: {} } }`: the SDK's `Server.setRequestHandler` refuses a `tools/list` handler on a server that does not advertise the tools capability, so the empty list could not be registered otherwise. No criterion changes."
  ],
  "concerns": [
    "`tests/harness/harness-boot.test.ts` (HARNESS-BOOT) and `tests/sprint-01/door002-scaffold.e2e.test.ts` (DOOR-002-DEFAULT-DENY) still assert DOOR-002's `501 {error:'door_not_built'}` seam that DOOR-004 replaced. Both fail identically at HEAD with this commit stashed (`.tmp/DOOR-005/cycle-1/red/baseline-*.log`), they are outside this task's WRITE-ALLOWED, so they are left untouched and remain red for the same pre-existing reason; DOOR-002-PIN also fails at HEAD on a lockfile check.",
    "DOOR-008's `FLOW-CLIENT01-revoke-propagation-bound` is the first integration proof of the `KEY_REVOKED` branch, as the task's UNIT_TEST_JUSTIFIED note records; `auth.ts` is the fix site if that flow fails on the door's answer."
  ],
  "findings": [],
  "scope_impact": [
    {
      "target": "DOOR-005",
      "found": "`/mcp` admitted every request; the only key model was the device's four-env-var string comparison in `packages/platform/src/http/middleware/scoped-key.ts`; `tools/list` answered JSON-RPC `-32601 Method not found` because the SDK installs that handler only after the first `registerTool`",
      "change": "New `src/door/auth.ts` (SHA-256 hash, per-request D1 lookup, one pure `decide()`, `{code,message,action}` 401 with `WWW-Authenticate: Bearer`, UTC `last_used_at` stamp); `src/door/endpoint.ts` gates the request before building a server/transport and answers `{\"tools\":[]}`; two new test files plus DOOR-004's file given an issued key"
    }
  ],
  "feedback": []
}
```
