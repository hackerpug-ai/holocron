# DOOR-008 — Add `holo clients revoke`: one client alone, refused at the door by name within the bound

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: G
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: fa3d43491734e7834cbd973a4066f1d9d4e9292e
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** A client's access cannot be ended. Today revoking a key means editing secrets on the device and redeploying it, and that ends every client sharing the key.

**Why it matters.** This is the sprint's gate sentence: after `holo clients revoke gate-a`, that key's next call within 60 seconds is refused `KEY_REVOKED` naming the client and the date, while `gate-b` still gets in (gate steps 27 to 29 and 33).

**Current.** At HEAD 4f6ff66ec there is no `revoke`. The device compares four env keys by string equality (packages/platform/src/http/middleware/scoped-key.ts), with no named client and no revoked state. DOOR-005 cannot make a revoked row before this task exists, so its `KEY_REVOKED` branch has a unit proof only.

**Desired.** `revoke <name>` sets `revoked_at` on that one active row and prints the stored UTC date. The running door refuses that key at its next request, by name, and still admits every other key. The action the refusal names, `holo clients issue <name>`, gives the same client a new working key.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: add `revoke <name>` inside `commands/clients.ts`: one `UPDATE client_keys SET revoked_at = <utc now> WHERE name = <name> AND revoked_at IS NULL RETURNING name, revoked_at`, and print `revoked <name> <YYYY-MM-DD> UTC` from the returned `revoked_at`
- MUST: exit non-zero and change nothing for an unknown name; for a name already revoked print `revoked <name>` with its existing date and change nothing
- MUST: start the door once per test file with `startDoor({ persistTo })` and issue both clients with `holo()` while it runs
- MUST: assert that an admitted `tools/list` answers HTTP 200 with a JSON-RPC `result` whose `tools` is an array; never assert its length (fusion ruling F1 a)
- MUST: read the 401 body as JSON: `code` `KEY_REVOKED`, a `message` that holds the client name and `<YYYY-MM-DD> UTC`, and an `action` that holds `holo clients issue <name>` (ruling F1 b)
- NEVER: restart the door between the revoke and the replay, or between any two calls of a test
- NEVER: delete a client row, or revoke by SQL in a test: the operator-CLI policies refuse an `UPDATE client_keys`
- NEVER: edit holo.ts or any file under `packages/archive/src/**`
- NEVER: drop the `KEY_UNKNOWN` oracle from DOOR-008-reissue-after-revoke: it is the only proof of that case (ruling F1 c)
- STRICTLY: the printed date comes from D1, never from the laptop clock; the test compares it with the UTC clock it reads itself
- STRICTLY: each test title starts with its token: `FLOW-CLIENT01-revoke-one-alone`, `FLOW-CLIENT01-revoke-propagation-bound` or `DOOR-008-reissue-after-revoke`

## SPECIFICATION

**Objective:** Let the operator end one client's access with one command, and prove the running door refuses that client by name inside 60 seconds while every other client keeps working.

**Success state:** `holo clients revoke revoke-a --local` exits 0 and prints `revoked revoke-a <today, UTC> UTC`. With no door restart, revoke-a's key gets HTTP 401 `KEY_REVOKED` naming `revoke-a`, the date and `holo clients issue revoke-a`, less than 60 seconds after the command exits; revoke-b's key gets HTTP 200. `list` shows the date on that one row. Re-issuing `revoke-a` gives a new working secret and the old one answers `KEY_UNKNOWN`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **two_working_clients** (cli): the archive door running on `wrangler dev` over a run-scoped local state directory, and two clients the real CLI issued into that same directory while the door was running
  - `holo clients issue revoke-a --scopes archive:read --local` printed 1 `secret:` line
  - `holo clients issue revoke-b --scopes archive:read --local` printed 1 `secret:` line
  - a `tools/list` request with each of the 2 keys answers HTTP 200 before any revoke

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — revoking one client leaves the others working

**GIVEN** the door running on `wrangler dev` and two clients, `revoke-a` and `revoke-b`, issued by the real CLI into the same run directory, both answering HTTP 200  
**WHEN** the operator runs `holo clients revoke revoke-a --local` and, in the same minute with no door restart, each key sends `tools/list`  
**THEN** revoke exits 0 and prints `revoked revoke-a <YYYY-MM-DD> UTC` with the current UTC date; the door answers HTTP 401 to revoke-a's key and HTTP 200 with a JSON-RPC `result` to revoke-b's key, less than 60 seconds after the revoke; `list` shows that date under REVOKED on the `revoke-a` row only and `revoked_at` is set on exactly 1 row; an unknown name exits with a code of 1 or higher and a second revoke of `revoke-a` prints the first date, and neither changes a row

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `FLOW-CLIENT01-revoke-one-alone` |
| Test file | `packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts` |
| Test function | `FLOW-CLIENT01-revoke-one-alone` |
| Tier | `e2e` |
| Verification service | the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI |
| Surface policy | `.spec/e2e-policy/operator-cli-surface.json` |
| Verify | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts -t FLOW-CLIENT01-revoke-one-alone` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI
- **negative control** — would fail if:
  - revoke is a no-op that prints the line but does not persist `revoked_at`
  - the WHERE clause is removed, so every client row is revoked
  - the door is disconnected from the state directory the CLI writes
  - the door is restarted between calls, so a cached key row is never exercised
- **evidence**: stdout, api_response, db_query (capture required: True)
- **build proof**: anything that proves revoking one named client changes that one row and nothing else, and that the running door acts on it at its next request
- **case 1** — start `two_working_clients` · actor: cli_user
  - step: run `holo clients revoke revoke-a --local`
  - step: within the same minute, with no door restart, POST `tools/list` to the door with revoke-a's key and then with revoke-b's key
  - step: run `holo clients list --local`
  - step: read `SELECT name, revoked_at FROM client_keys` through `wrangler d1 execute --local --json`
  - must_observe: revoke exits 0 and prints `revoked revoke-a <YYYY-MM-DD> UTC`, the date equal to the current UTC date
  - must_observe: the door answers HTTP 401 to revoke-a's key
  - must_observe: the door answers HTTP 200 with a JSON-RPC `result` to revoke-b's key, less than 60 seconds after the revoke
  - must_observe: `list` shows the current UTC date under REVOKED on the `revoke-a` row and nothing under REVOKED on the `revoke-b` row
  - must_observe: `revoked_at` is set on exactly 1 row
  - must_not_observe: HTTP 200 for revoke-a's key after the revoke
  - must_not_observe: HTTP 401 for revoke-b's key
  - must_not_observe: no REVOKED date on the `revoke-a` row, the start state
- **case 2** — start `two_working_clients` · actor: cli_user
  - step: run `holo clients revoke nobody --local`
  - step: POST `tools/list` to the door with each of the two keys
  - must_observe: revoke exits with a code of 1 or higher and names `nobody` as not a client
  - must_observe: both keys still get HTTP 200
  - must_not_observe: a line starting `revoked nobody`
  - must_not_observe: HTTP 401 for either key: no working key is the failure
- **case 3** — start `two_working_clients` · actor: cli_user
  - step: run `holo clients revoke revoke-a --local` and read the stored `revoked_at`
  - step: run `holo clients revoke revoke-a --local` a second time and read `revoked_at` again
  - must_observe: the second run prints `revoked revoke-a` with the date the first run stored
  - must_observe: `revoked_at` after the second run == `revoked_at` after the first run
  - must_not_observe: a changed `revoked_at`
  - must_not_observe: no date on the `revoke-a` row

</details>

### AC-2 — a revoked key is refused inside the bound, in words the operator can act on

**GIVEN** the same running door and the two working clients  
**WHEN** the operator runs `holo clients revoke revoke-a --local` and replays revoke-a's key at once with a `tools/list` POST, with no door restart  
**THEN** the HTTP status is 401 and the reply arrives less than 60 seconds after the revoke command exited; the body's `code` reads `KEY_REVOKED`; the body names the client `revoke-a` and the revoked date as `<YYYY-MM-DD> UTC`, equal to the current UTC date; the body's `action` contains `holo clients issue revoke-a`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `FLOW-CLIENT01-revoke-propagation-bound` |
| Test file | `packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts` |
| Test function | `FLOW-CLIENT01-revoke-propagation-bound` |
| Tier | `e2e` |
| Verification service | the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI |
| Surface policy | `.spec/e2e-policy/operator-cli-surface.json` |
| Verify | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts -t FLOW-CLIENT01-revoke-propagation-bound` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI
- **negative control** — would fail if:
  - the door caches the key row instead of reading D1 on every call, so the refusal is absent on the next request
  - revoke does not persist `revoked_at`
  - the refusal is a static 401 with the client name omitted
  - the door is restarted between the revoke and the replay
- **evidence**: api_response, stdout (capture required: True)
- **build proof**: anything that proves a revoked key's very next request is refused inside the 60-second bound, in words that name the client, the date and what the operator does next
- **case 1** — start `two_working_clients` · actor: cli_user
  - step: run `holo clients revoke revoke-a --local` and note the moment it exits
  - step: at once, with no door restart, POST `{"jsonrpc":"2.0","id":1,"method":"tools/list"}` to the door with `Authorization: Bearer <revoke-a's secret>`
  - must_observe: the HTTP status is 401 and the reply arrives less than 60 seconds after the revoke command exited
  - must_observe: the response body's `code` reads `KEY_REVOKED`
  - must_observe: the body names the client `revoke-a` and the revoked date as `<YYYY-MM-DD> UTC`, equal to the current UTC date
  - must_observe: the body's `action` contains `holo clients issue revoke-a`
  - must_not_observe: HTTP 200 for the revoked key
  - must_not_observe: `KEY_UNKNOWN`, or a 401 body with no client name
  - must_not_observe: a Cloudflare error page or an empty body

</details>

### AC-3 — the action the refusal names gives the same client a new key

**GIVEN** the same running door and the two working clients, with revoke-a's `clientId` read first  
**WHEN** the operator revokes `revoke-a`, runs `holo clients issue revoke-a --scopes archive:read,archive:write --local`, and sends `tools/list` with the new secret and then the old one  
**THEN** the re-issue exits 0 and prints exactly 1 `secret:` line that differs from the first secret; the door answers HTTP 200 to the new secret and HTTP 401 `KEY_UNKNOWN` to the old one; `list` prints exactly 1 `revoke-a` row with MAY `read, write` and nothing under REVOKED; `clientId` equals its value before the revoke

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts` |
| Test function | `DOOR-008-reissue-after-revoke` |
| Tier | `integration` |
| Verification service | the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI |
| Surface policy | `None` |
| Verify | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts -t DOOR-008-reissue-after-revoke` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI
- **negative control** — would fail if:
  - the re-issue path is removed, so a revoked name is refused like an active one
  - re-issue inserts a second row instead of updating the revoked one in place
  - `revoked_at` is left unchanged after the re-issue, so the new key is refused
- **evidence**: stdout, api_response, db_query (capture required: True)
- **build proof**: anything that proves the action a `KEY_REVOKED` refusal names is true: running it gives the same client a new working key and leaves the old one dead
- **case 1** — start `two_working_clients` · actor: cli_user
  - step: read revoke-a's `clientId`, then run `holo clients revoke revoke-a --local`
  - step: run `holo clients issue revoke-a --scopes archive:read,archive:write --local`, the action the refusal names
  - step: POST `tools/list` to the door with the new secret and then with the old secret
  - step: run `holo clients list --local` and read revoke-a's `clientId` again
  - must_observe: the re-issue exits 0 and prints exactly 1 `secret:` line whose value differs from the first secret
  - must_observe: the door answers HTTP 200 to the new secret
  - must_observe: the door answers HTTP 401 with `KEY_UNKNOWN` to the old secret
  - must_observe: `list` prints exactly 1 `revoke-a` row, with MAY `read, write` and nothing under REVOKED
  - must_observe: `clientId` after the re-issue == `clientId` before the revoke
  - must_not_observe: 2 rows named `revoke-a`
  - must_not_observe: `KEY_REVOKED` for the new secret
  - must_not_observe: 0 `secret:` lines from the re-issue

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The door answers HTTP 401 to revoke-a's key when `holo clients revoke revoke-a --local` has exited. | AC-1 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts -t FLOW-CLIENT01-revoke-one-alone` |
| TC-2 | The door answers HTTP 200 to revoke-b's key when revoke-a was revoked less than 60 seconds earlier. | AC-1 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts -t FLOW-CLIENT01-revoke-one-alone` |
| TC-3 | The 401 body's `code` equals `KEY_REVOKED` when a revoked key is replayed less than 60 seconds after the revoke. | AC-2 | edge_case | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts -t FLOW-CLIENT01-revoke-propagation-bound` |
| TC-4 | The door answers HTTP 401 `KEY_UNKNOWN` to the old secret when `revoke-a` was re-issued. | AC-3 | edge_case | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts -t DOOR-008-reissue-after-revoke` |

## READING LIST (canonical pattern first)

- .spec/scenarios/uc-client-01/FLOW-CLIENT01-revoke-one-alone.scenario.md :1-13 — the core flow this record owns
- .spec/scenarios/uc-client-01/FLOW-CLIENT01-revoke-propagation-bound.scenario.md :1-13 — the edge flow that bounds the same behaviour
- .spec/prds/archive-fulcrum-split/ROADMAP.md :126-132 — gate steps 27 to 29 and 33: the printed line, the 401 body, the untouched second client, the REVOKED column
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :35-39 — revoke sets revoked_at; the next request gets 401 KEY_REVOKED with the date and the re-issue action
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :68-69 — T-CLIENT-003 and T-CLIENT-004 pass and fail wording
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :63-77 — reference flow 4, and the ledger entries on wrangler dev port races and orphaned children
- packages/platform/src/http/middleware/scoped-key.ts :1-40 — today's device keys: four env values compared by string equality, with no revoke

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/cli/commands/clients.ts (MODIFY)
- packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts (NEW)
- packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts (NEW)
- packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/cli/holo.ts — the group has parsed its own arguments since DOOR-007
- packages/archive/src/** — a wrong door answer goes back to DOOR-005
- packages/archive/tests/harness/** — DOOR-016's and CLI-102's
- packages/web/** and .spec/e2e-policy/**

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01
- **prd**: UC-CLIENT-01, T-CLIENT-003, T-CLIENT-004, 04-api-design.md (Client identity and key lifecycle), 00-planning-defaults.md (Authority)
- **provide**: `holo clients revoke <name>`: `revoked_at` set on exactly one client row
- **provide**: `revoked <name> <YYYY-MM-DD> UTC` on stdout, the date read from the stored value
- **provide**: the first integration proof of the door's `KEY_REVOKED` refusal, and the only proof that a re-issued name's old secret answers `KEY_UNKNOWN`
- **consume**: the self-parsing `clients` group, its D1 access, `issue` and the full `list` (DOOR-007, CLI-101)
- **consume**: key resolution at the door: 200 for an admitted key, 401 `KEY_REVOKED` and 401 `KEY_UNKNOWN` bodies (DOOR-005)
- **consume**: `createLocalArchive()` and `startDoor({ persistTo })` (DOOR-016); `holo()`, `d1Rows()` and the lane config (CLI-102)
- **boundary_contract**: revoking one client changes no other row
- **boundary_contract**: revocation needs no deploy and no door restart, and applies on that client's next request
- **boundary_contract**: there is no delete: a revoked client stays in the list with its date until `issue` re-issues it
- **boundary_contract**: a wrong door answer is fixed in DOOR-005's auth.ts, never worked around in the CLI or the test

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/05-uc-client.md (UC-CLIENT-01, criteria 3 and 4)
- .spec/prds/archive-fulcrum-split/ROADMAP.md (gate steps 27 to 29 and 33)
- .tmp/kb-sprint-tasks-plan/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone-round/notes.md (mcp-planner's ruling F1, items a to d)

**Interaction notes**

- DOOR CALL: `fetch(door.url, { method: 'POST', headers: { authorization: `Bearer <secret>`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' })`, the request gate step 28 sends with curl.
- BOUND: take a timestamp when `holo()` returns from the revoke and another when the 401 arrives; assert the difference is under 60000 ms and write both to the evidence.
- ONE DOOR PER FILE: `beforeAll` calls `startDoor({ persistTo })` on a directory from `createLocalArchive()`; `afterAll` calls `stop`. Each of the three files boots its own door, so no file depends on another's state.

**Pattern:**

```sql
UPDATE client_keys
SET revoked_at = '<utc iso time>'
WHERE name = '<name>' AND revoked_at IS NULL
RETURNING name, revoked_at;
-- one row: print `revoked <name> <date part of revoked_at> UTC`
-- no row: SELECT revoked_at for that name; print its date if it is revoked, otherwise exit non-zero naming the client
```

**Pattern source:** `packages/platform/src/cli/commands/clients.ts (DOOR-007's `issue`: the same wrangler child process and RETURNING read)`

**Anti-pattern:** a DELETE; an UPDATE without the `revoked_at IS NULL` guard, which moves an old date; a date from `new Date()` on the laptop; restarting `wrangler dev` so the door re-reads its rows; asserting the number of tools; a 401 check that reads only the status and not the body.

## AGENT INSTRUCTIONS (TDD Flow)

Write the two flow tests first and capture each RED with `run_flow.py --expect red`: both fail because `revoke` is an unknown subcommand. Write `cli-reissue-after-revoke.test.ts` next; it fails the same way. Then add `revoke` and turn all three GREEN. If a test fails on what the door answers, stop and report it against DOOR-005; do not change the assertion.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (both flows, before `revoke` exists) | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone --flow FLOW-CLIENT01-revoke-one-alone --expect red` | the run fails because `revoke` is unknown; repeat with `--flow FLOW-CLIENT01-revoke-propagation-bound`; both captures are saved as red_proof |
| GREEN (AC-1, locked run_cmd) | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts -t FLOW-CLIENT01-revoke-one-alone` | exit 0 |
| GREEN (AC-2, locked run_cmd) | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts -t FLOW-CLIENT01-revoke-propagation-bound` | exit 0 |
| GREEN (AC-3) | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts -t DOOR-008-reissue-after-revoke` | exit 0 |
| no leftover door | `pgrep -f 'wrangler dev'` | lists no process the tests started |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/cli/commands/clients.ts packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: Same owner as DOOR-007: the `clients` group lives in packages/platform. The fusion round gave this task both revoke flows, because a real test of the bound needs the real `holo clients revoke`.

## EVIDENCE GATES

- both flows' RED captures and GREEN evidence under `.tmp/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/e2e-evidence/`
- the 401 response body and the elapsed milliseconds from the bound flow's GREEN run
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- All three proofs run the real CLI and the real Worker on `wrangler dev` over one shared local D1, with no door restart
- Exactly one row changes on a revoke; the unknown-name and already-revoked cases change nothing
- The `KEY_UNKNOWN` oracle is present in the re-issue proof; security-reviewer also reviews the revoke path

## DEPENDENCIES

- Depends on: CLI-101, DOOR-005, DOOR-016
- Blocks: DOOR-017, DOOR-018, DOOR-020

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

Fusion ruling F1: this task owns `FLOW-CLIENT01-revoke-one-alone` and `FLOW-CLIENT01-revoke-propagation-bound`; DOOR-005 owns no flow. Order changed from the committed plan: this task now follows DOOR-005, because its flows need the door to refuse one key and admit another. Per ruling F1 d, a failure on the door's answer is fixed in DOOR-005's auth.ts, which is outside this task's write paths. These tests send `tools/list`, not `search_fts`, so they do not wait for DOOR-011. The re-issue upsert is DOOR-007's; if AC-3 fails on the CLI side, fix it in `commands/clients.ts`.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-008",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "two_working_clients": {
   "description": "the archive door running on `wrangler dev` over a run-scoped local state directory, and two clients the real CLI issued into that same directory while the door was running",
   "seed_method": "cli",
   "records": [
    "`holo clients issue revoke-a --scopes archive:read --local` printed 1 `secret:` line",
    "`holo clients issue revoke-b --scopes archive:read --local` printed 1 `secret:` line",
    "a `tools/list` request with each of the 2 keys answers HTTP 200 before any revoke"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the door running on `wrangler dev` and two clients, `revoke-a` and `revoke-b`, issued by the real CLI into the same run directory, both answering HTTP 200 WHEN the operator runs `holo clients revoke revoke-a --local` and, in the same minute with no door restart, each key sends `tools/list` THEN revoke exits 0 and prints `revoked revoke-a <YYYY-MM-DD> UTC` with the current UTC date; the door answers HTTP 401 to revoke-a's key and HTTP 200 with a JSON-RPC `result` to revoke-b's key, less than 60 seconds after the revoke; `list` shows that date under REVOKED on the `revoke-a` row only and `revoked_at` is set on exactly 1 row; an unknown name exits with a code of 1 or higher and a second revoke of `revoke-a` prints the first date, and neither changes a row",
   "maps_to_ac": null,
   "flow_ref": "FLOW-CLIENT01-revoke-one-alone",
   "test_file": "packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts",
   "test_function": "FLOW-CLIENT01-revoke-one-alone",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts -t FLOW-CLIENT01-revoke-one-alone",
   "test_tier": "e2e",
   "verification_service": "the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-cli-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "revoke is a no-op that prints the line but does not persist `revoked_at`",
      "the WHERE clause is removed, so every client row is revoked",
      "the door is disconnected from the state directory the CLI writes",
      "the door is restarted between calls, so a cached key row is never exercised"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response",
      "db_query"
     ],
     "examples": [
      "captured stdout of `holo clients revoke revoke-a --local`",
      "the two HTTP status lines the door returned for the two keys",
      "rows of `SELECT name, revoked_at FROM client_keys`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves revoking one named client changes that one row and nothing else, and that the running door acts on it at its next request",
     "examples": [
      "one `UPDATE client_keys SET revoked_at = \u2026 WHERE name = ? AND revoked_at IS NULL RETURNING name, revoked_at` through the wrangler child process",
      "the printed date taken from the stored `revoked_at`, never from the laptop clock"
     ]
    },
    "cases": [
     {
      "start_ref": "two_working_clients",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `holo clients revoke revoke-a --local`",
        "within the same minute, with no door restart, POST `tools/list` to the door with revoke-a's key and then with revoke-b's key",
        "run `holo clients list --local`",
        "read `SELECT name, revoked_at FROM client_keys` through `wrangler d1 execute --local --json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "revoke exits 0 and prints `revoked revoke-a <YYYY-MM-DD> UTC`, the date equal to the current UTC date",
        "the door answers HTTP 401 to revoke-a's key",
        "the door answers HTTP 200 with a JSON-RPC `result` to revoke-b's key, less than 60 seconds after the revoke",
        "`list` shows the current UTC date under REVOKED on the `revoke-a` row and nothing under REVOKED on the `revoke-b` row",
        "`revoked_at` is set on exactly 1 row"
       ],
       "must_not_observe": [
        "HTTP 200 for revoke-a's key after the revoke",
        "HTTP 401 for revoke-b's key",
        "no REVOKED date on the `revoke-a` row, the start state"
       ]
      }
     },
     {
      "start_ref": "two_working_clients",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `holo clients revoke nobody --local`",
        "POST `tools/list` to the door with each of the two keys"
       ]
      },
      "end_state": {
       "must_observe": [
        "revoke exits with a code of 1 or higher and names `nobody` as not a client",
        "both keys still get HTTP 200"
       ],
       "must_not_observe": [
        "a line starting `revoked nobody`",
        "HTTP 401 for either key: no working key is the failure"
       ]
      }
     },
     {
      "start_ref": "two_working_clients",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `holo clients revoke revoke-a --local` and read the stored `revoked_at`",
        "run `holo clients revoke revoke-a --local` a second time and read `revoked_at` again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the second run prints `revoked revoke-a` with the date the first run stored",
        "`revoked_at` after the second run == `revoked_at` after the first run"
       ],
       "must_not_observe": [
        "a changed `revoked_at`",
        "no date on the `revoke-a` row"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the same running door and the two working clients WHEN the operator runs `holo clients revoke revoke-a --local` and replays revoke-a's key at once with a `tools/list` POST, with no door restart THEN the HTTP status is 401 and the reply arrives less than 60 seconds after the revoke command exited; the body's `code` reads `KEY_REVOKED`; the body names the client `revoke-a` and the revoked date as `<YYYY-MM-DD> UTC`, equal to the current UTC date; the body's `action` contains `holo clients issue revoke-a`",
   "maps_to_ac": null,
   "flow_ref": "FLOW-CLIENT01-revoke-propagation-bound",
   "test_file": "packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts",
   "test_function": "FLOW-CLIENT01-revoke-propagation-bound",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts -t FLOW-CLIENT01-revoke-propagation-bound",
   "test_tier": "e2e",
   "verification_service": "the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-cli-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the door caches the key row instead of reading D1 on every call, so the refusal is absent on the next request",
      "revoke does not persist `revoked_at`",
      "the refusal is a static 401 with the client name omitted",
      "the door is restarted between the revoke and the replay"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout"
     ],
     "examples": [
      "the full HTTP response to the replayed `tools/list` request",
      "the elapsed milliseconds between the revoke command's exit and the 401"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a revoked key's very next request is refused inside the 60-second bound, in words that name the client, the date and what the operator does next",
     "examples": [
      "the Worker reading the client_keys row by key hash on every request",
      "a JSON body `{code, message, action}` on the 401 response"
     ]
    },
    "cases": [
     {
      "start_ref": "two_working_clients",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `holo clients revoke revoke-a --local` and note the moment it exits",
        "at once, with no door restart, POST `{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}` to the door with `Authorization: Bearer <revoke-a's secret>`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the HTTP status is 401 and the reply arrives less than 60 seconds after the revoke command exited",
        "the response body's `code` reads `KEY_REVOKED`",
        "the body names the client `revoke-a` and the revoked date as `<YYYY-MM-DD> UTC`, equal to the current UTC date",
        "the body's `action` contains `holo clients issue revoke-a`"
       ],
       "must_not_observe": [
        "HTTP 200 for the revoked key",
        "`KEY_UNKNOWN`, or a 401 body with no client name",
        "a Cloudflare error page or an empty body"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the same running door and the two working clients, with revoke-a's `clientId` read first WHEN the operator revokes `revoke-a`, runs `holo clients issue revoke-a --scopes archive:read,archive:write --local`, and sends `tools/list` with the new secret and then the old one THEN the re-issue exits 0 and prints exactly 1 `secret:` line that differs from the first secret; the door answers HTTP 200 to the new secret and HTTP 401 `KEY_UNKNOWN` to the old one; `list` prints exactly 1 `revoke-a` row with MAY `read, write` and nothing under REVOKED; `clientId` equals its value before the revoke",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts",
   "test_function": "DOOR-008-reissue-after-revoke",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts -t DOOR-008-reissue-after-revoke",
   "test_tier": "integration",
   "verification_service": "the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real `holo` binary, the real wrangler 4.127.1 binary, and the archive Worker on `wrangler dev` (workerd) sharing one run-scoped local D1 state directory with the CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the re-issue path is removed, so a revoked name is refused like an active one",
      "re-issue inserts a second row instead of updating the revoked one in place",
      "`revoked_at` is left unchanged after the re-issue, so the new key is refused"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response",
      "db_query"
     ],
     "examples": [
      "stdout of the re-issue",
      "the door's replies to the new and the old secret",
      "the `revoke-a` row before the revoke and after the re-issue"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the action a `KEY_REVOKED` refusal names is true: running it gives the same client a new working key and leaves the old one dead",
     "examples": [
      "the `ON CONFLICT(name) DO UPDATE \u2026 WHERE revoked_at IS NOT NULL` branch of the issue statement",
      "the same `clientId` before and after"
     ]
    },
    "cases": [
     {
      "start_ref": "two_working_clients",
      "action": {
       "actor": "cli_user",
       "steps": [
        "read revoke-a's `clientId`, then run `holo clients revoke revoke-a --local`",
        "run `holo clients issue revoke-a --scopes archive:read,archive:write --local`, the action the refusal names",
        "POST `tools/list` to the door with the new secret and then with the old secret",
        "run `holo clients list --local` and read revoke-a's `clientId` again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the re-issue exits 0 and prints exactly 1 `secret:` line whose value differs from the first secret",
        "the door answers HTTP 200 to the new secret",
        "the door answers HTTP 401 with `KEY_UNKNOWN` to the old secret",
        "`list` prints exactly 1 `revoke-a` row, with MAY `read, write` and nothing under REVOKED",
        "`clientId` after the re-issue == `clientId` before the revoke"
       ],
       "must_not_observe": [
        "2 rows named `revoke-a`",
        "`KEY_REVOKED` for the new secret",
        "0 `secret:` lines from the re-issue"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The door answers HTTP 401 to revoke-a's key when `holo clients revoke revoke-a --local` has exited.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts -t FLOW-CLIENT01-revoke-one-alone"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The door answers HTTP 200 to revoke-b's key when revoke-a was revoked less than 60 seconds earlier.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts -t FLOW-CLIENT01-revoke-one-alone"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The 401 body's `code` equals `KEY_REVOKED` when a revoked key is replayed less than 60 seconds after the revoke.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts -t FLOW-CLIENT01-revoke-propagation-bound"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The door answers HTTP 401 `KEY_UNKNOWN` to the old secret when `revoke-a` was re-issued.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts -t DOOR-008-reissue-after-revoke"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/cli/commands/clients.ts",
   "packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts",
   "packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts",
   "packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-008",
  "commit_sha": "fa3d43491734e7834cbd973a4066f1d9d4e9292e",
  "done": "Added `holo clients revoke <name>` to `packages/platform/src/cli/commands/clients.ts` as one guarded statement — `UPDATE client_keys SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE name = ? AND revoked_at IS NULL RETURNING name, revoked_at` — so the printed `revoked <name> <YYYY-MM-DD> UTC` comes from D1's own stored instant and never from the laptop clock; a name the guard does not match reads its stored `revoked_at` back and either repeats the first revoke's date unchanged (already revoked) or exits 1 naming the client as not a client (no row), and there is no DELETE. `requireName` now takes its subcommand so both `issue` and `revoke` report which command needs a name, and the usage/unknown-subcommand text covers all three subcommands. Three new e2e/integration files boot ONE real `wrangler dev` door each on a `createLocalArchive()` directory via `startDoor({ persistTo })`, issue `revoke-a`/`revoke-b` with the real `bin/holo` WHILE that door runs, and never restart it: AC-1 proves the printed date, 401 for the revoked key, 200 + JSON-RPC `result` (array `tools`, never its length) for the other key 8 ms after the command exited, the REVOKED column on that one row, exactly one row carrying `revoked_at`, an unknown name exiting 1 with both keys still 200, and a second revoke repeating the identical stored instant; AC-2 proves the 401 body is `{code:'KEY_REVOKED', message:'Client revoke-a was revoked on 2026-11-02 UTC.', action:'holo clients issue revoke-a --scopes archive:read'}` in 4 ms; AC-3 proves the named action gives a new working secret (200), leaves the old one `KEY_UNKNOWN` (401), keeps one row with MAY `read, write`, no REVOKED date, and the same `clientId`. Both locked flows were captured RED first (the CLI answered `unknown subcommand: revoke`) and then PASS through `run_flow.py` with artifact_fresh, surface_ok, coldboot_ok and red_proof_ok; root `pnpm typecheck`, `pnpm biome check` and the CLI lane's issue/list/harness regressions are green; the tree is clean at HEAD.",
  "deviations": [
    "AC-1's three scenario cases run as three sequential beats inside one `it` in `cli-revoke-one-alone.test.ts` (unknown name first, then the revoke, then the second revoke), because the contract fixes ONE door per file and forbids a restart; running case 2 first is what lets 'both keys still get HTTP 200' be asserted against a genuine start state instead of after the revoke. Case 3 therefore compares against the `revoked_at` value captured immediately after the first revoke.",
    "The re-issue artifact at `.tmp/.../e2e-evidence/DOOR-008-reissue-after-revoke.json` stores the printed secret line masked (`secret: holo_…XXXX`) even though the in-memory assertion still compares the real values; the count of `secret:` lines stays visible."
  ],
  "concerns": [
    "The worktree shipped without `packages/platform/node_modules`, so the platform pre-commit hook resolved AI SDK types from the hoisted root install and failed on 6 pre-existing errors in `src/inference/telemetry.ts` and `src/inference/budget-ledger.ts` (proved by `git stash --include-untracked` reproducing exit 2 with my change absent, while the primary checkout passes). I fixed the environment, not the gate: symlinked `packages/platform/node_modules` to the primary checkout's install (gitignored path, no tracked file touched), after which the hook and a direct `pnpm typecheck` in `packages/platform` both exit 0. Other worktrees created this sprint will hit the same thing.",
    "The `revoke` already-revoked branch issues a second `SELECT revoked_at` only when the guarded UPDATE returns no row; a concurrent re-issue landing between the two statements would surface as 'active but no revocation was recorded — run the command again' rather than a wrong date. Not exercised by any test."
  ],
  "findings": [
    "The package's dev port is 8791 (`wrangler.jsonc` `dev.port`), not 8787, so the CLI's `door:` line and the harness agree without any override. — observation [packages/archive/wrangler.jsonc, packages/platform/src/cli/commands/clients.ts]",
    "DOOR-005's `KEY_REVOKED` action carries the client's stored scopes (`holo clients issue revoke-a --scopes archive:read`), which satisfies 'contains `holo clients issue revoke-a`' while also telling the operator exactly what to run. — observation [packages/archive/src/door/auth.ts, packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts]",
    "Issuing a client from a separate `wrangler d1 execute` child while `wrangler dev` is running is visible to the very next request, so the single-door-per-file rule costs no staleness. — observation [packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts, packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts]"
  ],
  "scope_impact": [
    {
      "target": "DOOR-008",
      "found": "`holo clients` had only `issue` and `list`: there was no way to end one client's access, so DOOR-005's `KEY_REVOKED` branch had a unit proof only and revoking meant editing device secrets and redeploying, which ends every client sharing the key.",
      "change": "Added `revoke <name>` (one guarded UPDATE with `revoked_at IS NULL`, RETURNING read, stored-date read-back for the already-revoked case, non-zero exit naming the client for an unknown name, plus the third subcommand in usage and `requireName`), and added `packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts`, `cli-revoke-propagation-bound.test.ts` and `cli-reissue-after-revoke.test.ts` as the first integration proofs of the running door refusing one named client while admitting the other, inside the 60-second bound, with no restart."
    }
  ],
  "feedback": []
}
```
