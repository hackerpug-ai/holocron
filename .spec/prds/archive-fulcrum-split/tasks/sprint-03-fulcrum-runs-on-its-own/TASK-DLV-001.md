# DLV-001 — Retry a waiting delivery at the archive door on the hive's own clock, and record every attempt no archive answers as ARCHIVE_UNREACHABLE

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Sequence: 3 · Wave: D
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Repo: holocron
> Repo Root: /Users/justinrich/Projects/holocron

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** A finished Fulcrum run that cannot reach the archive has no delivery attempt and no reason today. Nothing on the hive side opens a session at the archive door, and no file under `packages/`, `scripts/` or `bin/` contains `ARCHIVE_UNREACHABLE`.

**Why it matters.** The sprint gate reads one waiting delivery with reason `ARCHIVE_UNREACHABLE` on `inference1`, before and after a stop, a start and a reboot. CAP-DELIV-01's hive side says an unreachable archive leaves the entry waiting and retried with backoff under the same `deliveryId`, and that an HTTP redirect (the Cloudflare Access login's 302 at `mcp.holocrnlib.com`) reads as `ARCHIVE_UNREACHABLE`, never as a delivery. Gate steps 16, 18, 19, 25, 28, 34 and 39 read this task's outcome.

**Current.** Observed 2026-11-04 at holocron `a64904388`: a keyless MCP `initialize` POST to `https://mcp.holocrnlib.com/mcp` answers HTTP 302 `text/html` to the Cloudflare Access login; the same POST to the preview door (`env.preview.vars.DOOR_URL` in `packages/archive/wrangler.jsonc`) answers HTTP 401 `application/json` with code `KEY_UNKNOWN`; `http://127.0.0.1:9/mcp` refuses the connection. HIVE-001 adds the `hive_delivery_outbox` table with every column this task reads and writes. HIVE-006 adds `createHiveRun`, `commitFinishedRun` and the `hive/jobs.ts` allowlist that `hive/main.ts` starts at boot.

**Desired.** Every waiting entry whose next attempt time has passed is attempted at `FULCRUM_ARCHIVE_URL` on the hive's own 5-second clock under its unchanged `delivery_id`. The entry keeps `waiting` and records a named reason: `ARCHIVE_UNREACHABLE` when no archive door answers, the door's own code when it refuses, and `ARCHIVE_DOOR_NOT_SET` when the setting is missing. The next attempt is 5 s later, doubling per failure, never more than 120 s apart.

**Scope this sprint.** The attempt ends at the door's admission. The hive holds no `fulcrum` key until Sprint 11, so a live door refuses it by name before any delivery could be handled, and no research content leaves the host. The `research_deliver` call, the key and the stored confirmation are Sprint 11's.

## CRITICAL CONSTRAINTS (Never tier)

- MUST open the door session with the official `@modelcontextprotocol/sdk` 1.30.0 `Client` and `StreamableHTTPClientTransport` (the workspace-root version the door itself serves). Its fetch wrapper sets `redirect: 'manual'` and `AbortSignal.timeout(10_000)`, as packages/web/server/device/mcp.ts lines 570-582 already do.
- MUST record `ARCHIVE_UNREACHABLE` for every attempt no archive door answers: connection refused, DNS or TLS failure, reset, timeout, any 3xx (never followed), any status other than the door's 401 refusal, a body that is not the door's JSON, or an MCP session admitted without a key (the Sprint 01 door admits no request without one). The mapping covers both Node's error shapes (the test lane) and Bun's (the hive on the host).
- MUST record a door refusal (HTTP 401 with a JSON body carrying a string `code`, packages/archive/src/door/auth.ts lines 17-19) under that exact `code`, with the entry kept `waiting`. NEVER read it as `ARCHIVE_UNREACHABLE`.
- NEVER send a key, a research payload or a `research_deliver` call in this sprint. The attempt ends at the door's admission; the `fulcrum` key, the delivery call and the confirmation record belong to Sprint 11.
- NEVER change `delivery_id` or the artifact, never create a second outbox entry, never give `FULCRUM_ARCHIVE_URL` a default, never open a listening socket, and never write an address, host, port, path, header, key, door `message` or door `action` text into `reason_detail`: it names only the class (`connection refused`, `no answer within 10 s`, `HTTP 302 redirect, not followed`, `HTTP 401 from the archive door`, `FULCRUM_ARCHIVE_URL is not set`).
- MUST pass the delivery codes through verbatim in UPPER_SNAKE (`ARCHIVE_UNREACHABLE`, `ARCHIVE_DOOR_NOT_SET`, the door's own `KEY_UNKNOWN`), and leave `reason` and `reason_detail` null until the first attempt, so a never-attempted entry reads as one (frontend-designer's CLI contract; HIVE-007 renders them as `reason` and `reasonDetail`).
- STRICTLY: the tests build their own throwaway Postgres 18 cluster on the test machine and remove it on every terminal path. NEVER the shared nonprod database, and NEVER the hive's database on inference1.
- STRICTLY: the waiting entry is made only through HIVE-006's `createHiveRun(sql, { topic })` and `commitFinishedRun(sql, { localRunId, report })`. NEVER an outbox row, reason or attempt count written by SQL in the test, and NEVER a mock fetch, a local stand-in server or a skipped case. With no network to Cloudflare the test fails; it does not skip.

## SPECIFICATION

**Objective:** Each `hive_delivery_outbox` entry with status `waiting` whose `next_attempt_at` has passed is attempted at `FULCRUM_ARCHIVE_URL` on the hive's own 5-second clock under its unchanged `delivery_id`. The outcome is stored in `reason` as `ARCHIVE_UNREACHABLE`, `ARCHIVE_DOOR_NOT_SET` or the door's own refusal code, with a class-only `reason_detail`; `attempts` grows by 1; and `next_attempt_at` is set 5 s after the first failure, doubling per consecutive failure, capped at 120 s.

**Success state:** With `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp` in the hive's `hive.env` on inference1, `holo hive deliveries --json` shows the run's one delivery `waiting` with reason `ARCHIVE_UNREACHABLE` within 2 minutes of the commit, and its `attempts` keeps growing under the same `deliveryId`, before and after a restart and a reboot.

**Exports:** From packages/platform/src/hive/deliver.ts: `runDeliveryTick(sql): Promise<number>` (attempts every due entry once, one at a time, and returns how many) and `startDeliveryLoop({ sql }): { stop(): Promise<void> }` (runs a tick every 5 s, never re-enters a running tick, and `stop` waits for it). DLV-001 adds the `hive.deliver` entry to HIVE-006's `packages/platform/src/hive/jobs.ts`, and that entry starts and stops the loop. HIVE-006's `main.ts` starts every allowlisted entry at boot and stops them on SIGTERM, so `main.ts` imports nothing from DLV-001. `FULCRUM_ARCHIVE_URL` is read from the process environment at each attempt.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **waiting_delivery_entry** (public_api): A throwaway Postgres 18 cluster on the test machine (initdb into a temp dir, pg_ctl on a free loopback port, Homebrew pgvector), migrated by `HOLO_MIGRATIONS_DIR=packages/platform/src/hive/migrations bin/holo db:migrate` to exactly the survivor schema. It holds one finished run committed through the hive's own `commitFinishedRun`: its `hive_artifacts` report row and one `hive_delivery_outbox` entry with status `waiting`, `attempts` 0, reason null, and the `delivery_id` that commit minted. Each case starts from a fresh commit.
  - 1 `hive_delivery_outbox` entry: status `waiting`, `attempts` 0, reason null, `next_attempt_at` at commit time
  - 1 `hive_artifacts` row of kind `report` with a body of more than 2,000 characters and its `sha256`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — An attempt no archive answers reads ARCHIVE_UNREACHABLE, and the door's own refusal keeps its code [PRIMARY]

**GIVEN** a waiting `hive_delivery_outbox` entry committed through `createHiveRun` and `commitFinishedRun` on a throwaway Postgres 18 cluster built only by the hive migrations  
**WHEN** one delivery tick runs with `FULCRUM_ARCHIVE_URL` set to the closed loopback port `http://127.0.0.1:9/mcp`, then to the Access-protected `https://mcp.holocrnlib.com/mcp`, then to the preview door read from `packages/archive/wrangler.jsonc`, then unset, each on a fresh entry  
**THEN** each entry stays `waiting` with `attempts` 1 and its unchanged `delivery_id`, and reads reason `ARCHIVE_UNREACHABLE` (`connection refused`), `ARCHIVE_UNREACHABLE` (HTTP `302`, not followed), `KEY_UNKNOWN` (HTTP `401` from the archive door) and `ARCHIVE_DOOR_NOT_SET` (naming `FULCRUM_ARCHIVE_URL`); no `reason_detail` holds an address, a port or the door's own text

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/delivery-attempt.test.ts` |
| Test function | `DLV001-unreachable-classes` |
| Tier | `integration` |
| Verification service | the delivery tick against a real throwaway Postgres outbox entry, with a closed loopback port, the real Cloudflare Access login in front of `mcp.holocrnlib.com`, and the real deployed preview archive door |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-unreachable-classes"` |
| Positive example | The same command after DLV-001 lands: 4 cases pass, with reasons `ARCHIVE_UNREACHABLE` (closed loopback port, `connection refused`), `ARCHIVE_UNREACHABLE` (HTTP 302 from the Access login, not followed), `KEY_UNKNOWN` (the preview door's 401), `ARCHIVE_DOOR_NOT_SET` (`FULCRUM_ARCHIVE_URL` unset). |
| RED input | On base the file and packages/platform/src/hive/deliver.ts do not exist, so the run fails resolving `runDeliveryTick`. A classifier that maps every failed attempt to `ARCHIVE_UNREACHABLE` fails case 3, because the preview door's `KEY_UNKNOWN` must be kept. |

SCENARIO_SUMMARY: Four fresh waiting entries meet a dead port, the real Access login, the real preview door and an unset setting, and each reads its own named reason with no address in the detail.

### AC-2 — A waiting delivery is retried on the hive's own clock under one delivery id, and the schedule survives a new loop

**GIVEN** the same kind of waiting entry, with `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp`  
**WHEN** `startDeliveryLoop({ sql })` runs until the entry reads `attempts` 3, is stopped, and a new loop on a new database connection runs until it reads `attempts` 4  
**THEN** `attempts` reads 1, 2, 3, 4, the 1st within 10 seconds of the commit; the 2nd starts at least 5 seconds after the 1st and the 3rd at least 10 seconds after the 2nd; the 4th starts no earlier than the `next_attempt_at` stored after the 3rd; every read shows the same `delivery_id`, and the run has exactly 1 outbox entry

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/delivery-attempt.test.ts` |
| Test function | `DLV001-backoff-same-id` |
| Tier | `integration` |
| Verification service | the delivery loop on real timers against a real throwaway Postgres outbox entry and the closed loopback archive address |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-backoff-same-id"` |
| Positive example | The same command after DLV-001 lands: `attempts` reads 1, 2, 3 with gaps of at least 5 s and 10 s, then 4 from a new loop instance no earlier than the stored `next_attempt_at`, under one unchanged `delivery_id` and exactly 1 outbox entry. |
| RED input | On base `startDeliveryLoop` does not exist. A loop that retries every tick puts the 2nd attempt under 5 s after the 1st. A loop that keeps retry state in memory restarts at `attempts` 1. Either one fails. |

SCENARIO_SUMMARY: One entry behind a dead address is attempted four times on real timers with doubling gaps, across a loop restart, under one unchanged delivery id.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | An attempt at `http://127.0.0.1:9/mcp` records reason `ARCHIVE_UNREACHABLE`. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-unreachable-classes"` | `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp` and one tick on a fresh waiting entry |
| TC-2 | An attempt at `https://mcp.holocrnlib.com/mcp` records reason `ARCHIVE_UNREACHABLE` when that address answers HTTP 302. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-unreachable-classes"` | `FULCRUM_ARCHIVE_URL=https://mcp.holocrnlib.com/mcp`, which answers 302 to the Cloudflare Access login today |
| TC-3 | An attempt at the preview door records reason `KEY_UNKNOWN` when the hive sends no key. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-unreachable-classes"` | `FULCRUM_ARCHIVE_URL` set to `env.preview.vars.DOOR_URL` from `packages/archive/wrangler.jsonc`, with no key sent |
| TC-4 | An attempt records reason `ARCHIVE_DOOR_NOT_SET` when `FULCRUM_ARCHIVE_URL` is unset. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-unreachable-classes"` | `FULCRUM_ARCHIVE_URL` deleted from the process environment before one tick |
| TC-5 | `reason_detail` holds no address, port or door `action` text when any attempt is recorded. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-unreachable-classes"` | the four entries the AC-1 cases leave, each `reason_detail` read back from the database |
| TC-6 | The 2nd attempt starts at least 5 seconds after the 1st when the archive address is dead. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-backoff-same-id"` | the loop started on a fresh entry with `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp`, the entry read each second |
| TC-7 | The entry's `delivery_id` is identical at attempts 1 through 4 when the archive address is dead. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-backoff-same-id"` | the same loop run, `delivery_id` compared at every read against the value `commitFinishedRun` returned |
| TC-8 | A new loop instance records `attempts` 4 when it takes over an entry left at `attempts` 3. | AC-2 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-backoff-same-id"` | the first loop stopped at `attempts` 3 and a new `startDeliveryLoop` started on a new database connection |

## READING LIST (canonical pattern first)

- packages/archive/src/door/auth.ts :1-30, 53-82 — the door's admission refusal: HTTP 401, JSON `{code, message, action}`, `WWW-Authenticate: Bearer`; `KEY_UNKNOWN` for a missing or unknown key. This is the only answer a keyless hive can get from a live door
- packages/archive/src/door/tools/deliver.ts :1-57, 104-149 — the autonomous `research_deliver` form and same-deliveryId idempotency that Sprint 11 sends with this entry's `delivery_id`. Read only; nothing here is called in this sprint
- packages/web/server/device/mcp.ts :1-36, 555-611 — repo precedent: an SDK Streamable HTTP client with `redirect: "manual"`, `AbortSignal.timeout`, and classified transport failures
- node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js :290-410 — a non-OK POST throws `StreamableHTTPError(status)` with the body in its message; a wrong content type throws code -1. Observed under Bun on 2026-11-04: closed port gives `TypeError` code `ConnectionRefused`, Access gives 302, preview door gives 401, unroutable gives `TimeoutError`
- packages/archive/wrangler.jsonc :45-110 — `env.preview.vars.DOOR_URL` (line 108) is the preview door address case 3 reads; never a literal workers.dev address
- packages/platform/tests/integration/sprint-11/document-asset-route.test.ts :150-185 — repo precedent for a throwaway Postgres 18 cluster in a test (initdb, pg_ctl on its own port)
- vitest.workspace.ts :115-135 — the integration project includes packages/platform/tests/integration/** under Node, with a 180 s default test timeout
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md :13-35 — CAP-DELIV-01 hops and failure modes; this sprint carries the hive side's first failure mode only
- .spec/prds/archive-fulcrum-split/ROADMAP.md :519, 1199 — this sprint's CAP-DELIV-01 segment (a redirect reads as ARCHIVE_UNREACHABLE, never as a delivery) and Sprint 11's intent that a Sprint 03 run can only wait
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md :18-28, 37-76 — the only timings the PRD defines (5 s active interval; 120 s embedding backoff cap) and the inference-host rules
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :36-50 — the delivery outbox: written in the same local commit, carries retry state and reasons

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/hive/deliver.ts (NEW)
- packages/platform/src/hive/jobs.ts (MODIFY)
- packages/platform/tests/integration/hive/delivery-attempt.test.ts (NEW)

`packages/platform/src/hive/jobs.ts` is HIVE-006's file. This task adds exactly one entry to it, `hive.deliver`, and changes no other line.

**WRITE-PROHIBITED**

- packages/platform/src/hive/main.ts and packages/platform/src/hive/commit-run.ts - HIVE-006's; used as they are
- packages/platform/src/hive/migrations/** - HIVE-001's; the outbox columns are used as they are
- packages/platform/src/cli/** - HIVE-007 prints the reasons; this task only writes them
- packages/platform/tests/integration/hive/harness/** - HIVE-004's private host world; this task does not use it
- packages/archive/** - the door is read as the contract, never changed
- packages/web/** - the client precedent is read, never changed
- .spec/e2e-policy/** - this task owns no flow and needs no policy

**EXCLUSIVE RESOURCES:** none. The tests bind a free loopback port they pick at run time and touch neither `inference1` nor the laptop's fleet.

## CAPABILITY CHAIN

- **touches**: CAP-DELIV-01
- **prd**: 06-uc-hive.md UC-HIVE-01 AC-1 (needs the archive only for the final delivery); 11-technical-requirements/09-capability-chains.md CAP-DELIV-01; 11-technical-requirements/02-system-components.md Fulcrum delivery client; ROADMAP.md line 519
- **provide**: `runDeliveryTick(sql)` and `startDeliveryLoop({ sql })` from packages/platform/src/hive/deliver.ts, and the `hive.deliver` entry in packages/platform/src/hive/jobs.ts that starts and stops the loop with the hive
- **provide**: outbox reasons for `holo hive deliveries --json`: `ARCHIVE_UNREACHABLE`, `ARCHIVE_DOOR_NOT_SET`, or the door's own refusal code (`KEY_UNKNOWN` in this sprint, because the hive holds no key), each with a class-only `reason_detail`
- **provide**: the first attempt within 10 seconds of a commit, so FLOW-HIVE01-offline-run reads `ARCHIVE_UNREACHABLE` within its 60-second window
- **consume**: HIVE-001: the `hive_delivery_outbox` columns in boundary_contracts
- **consume**: HIVE-006: `commitFinishedRun(sql, run)`, through which the fixture commits its waiting entry, and the `hive/jobs.ts` allowlist that `main.ts` starts at boot
- **consume**: HIVE-002 and HIVE-004: `FULCRUM_ARCHIVE_URL` written into `<home>/hive.env` (`http://127.0.0.1:9/mcp` this sprint); the setting's value only, no code
- **consume**: Sprint 01 door admission (packages/archive/src/door/auth.ts): 401 JSON `{code, message, action}`. This is a contract, not an edge
- **boundary_contract**: `hive_delivery_outbox` (HIVE-001 owns the table and its migration) carries every column DLV-001 reads or writes: `delivery_id` uuid not null unique, minted in the local commit and never updated; `local_run_id` unique; `status` text not null default `waiting`, one of `waiting`, `delivered`, `failed`; `reason` text null; `reason_detail` text null; `attempts` integer not null default 0; `last_attempt_at` timestamptz null; `next_attempt_at` timestamptz not null default now(). DLV-001 updates only `reason`, `reason_detail`, `attempts`, `last_attempt_at` and `next_attempt_at`. HIVE-001's list lacks `reason_detail` today and must add it.
- **boundary_contract**: `commitFinishedRun(sql, run)` (HIVE-006) commits a finished run on a freshly migrated survivor database with nothing else written first. If it needs a `hive_runs` row to exist, HIVE-006 names the exported function that creates it, and DLV-001's fixture calls that function; neither is written by SQL.
- **boundary_contract**: Door answer (Sprint 01). A request with no key is answered HTTP 401 with a JSON body whose string `code` names the refusal. DLV-001 records that code verbatim and keeps the entry waiting. Every other outcome, including every 3xx, is `ARCHIVE_UNREACHABLE`.
- **boundary_contract**: Retry timing: the 2nd attempt comes 5 s after the 1st failure, the delay doubles per consecutive failure, and it is capped at 120 s. Planning defaults state no delivery timing (see the owner question).

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-DELIV-01)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Hive control timing; Inference host)
- packages/web/server/device/mcp.ts (callDeviceTool)
- packages/archive/src/door/auth.ts (the 401 refusal)

**Interaction notes**

- OBSERVED 2026-11-04 under Bun with `@modelcontextprotocol/sdk` 1.30.0 and `redirect: 'manual'`: `http://127.0.0.1:9/mcp` throws `TypeError` with code `ConnectionRefused` in about 1 ms; `https://mcp.holocrnlib.com/mcp` throws `StreamableHTTPError` code 302 (`text/html`, a `Location` header to `hackerpug.cloudflareaccess.com`, never fetched); the preview door throws `StreamableHTTPError` code 401 with `application/json` `{"code":"KEY_UNKNOWN",…}`; `http://192.0.2.1/mcp` throws `TimeoutError` at the timeout. Under Node (the vitest lane) a refused connection is `TypeError: fetch failed` with `cause.code` `ECONNREFUSED`.
- READ THE DOOR'S ANSWER IN THE FETCH WRAPPER: the SDK folds the 401 body into its error message. Capture the status, content type and body of the response inside the wrapper, and decide from that, never by parsing the SDK's message text.
- BACKOFF: delay after the n-th consecutive failure is `min(120 s, 5 s × 2^(n-1))`: 5, 10, 20, 40, 80, 120, 120 … The entry stores `next_attempt_at`, so a restart of the hive keeps the schedule.
- TICK: every 5 s; a tick selects `status = 'waiting' AND next_attempt_at <= now()` ordered by `next_attempt_at` and attempts them one at a time. A commit's `next_attempt_at` defaults to now(), so the first attempt comes within one tick.
- ponytail: no row lock, because the PRD runs one hive at a time; add `FOR UPDATE SKIP LOCKED` if two loops ever share a database.

**Pattern:**

```ts
export async function runDeliveryTick(sql: Sql): Promise<number> {
  const due = await sql`select delivery_id, attempts from hive_delivery_outbox
    where status = 'waiting' and next_attempt_at <= now() order by next_attempt_at`;
  for (const entry of due) {
    const { reason, detail } = await attemptAdmission(process.env.FULCRUM_ARCHIVE_URL);
    const delayMs = Math.min(120_000, 5_000 * 2 ** entry.attempts);
    await sql`update hive_delivery_outbox set reason = ${reason}, reason_detail = ${detail},
      attempts = attempts + 1, last_attempt_at = now(),
      next_attempt_at = now() + ${delayMs} * interval '1 millisecond'
      where delivery_id = ${entry.delivery_id} and status = 'waiting'`;
  }
  return due.length;
}
// attemptAdmission: no URL -> ARCHIVE_DOOR_NOT_SET; else Client.connect over StreamableHTTPClientTransport whose
// fetch sets redirect:'manual' + AbortSignal.timeout(10_000) and keeps the response status/type/body;
// a 401 JSON body with a string `code` -> that code; connect() succeeding or anything else -> ARCHIVE_UNREACHABLE;
// always client.close() in finally.
```

**Pattern source:** packages/web/server/device/mcp.ts:561-611; packages/archive/src/door/auth.ts:17-19

**Anti-pattern:** Following the 302; reading a 401 as unreachable; parsing the SDK's error message for the door's code; keeping attempts or the next time in memory; a default archive address; an address or the door's `action` text in `reason_detail`; a test that seeds the outbox by SQL or skips when Cloudflare is out of reach.

## AGENT INSTRUCTIONS (TDD Flow)

1. Read HIVE-001's `hive_delivery_outbox` migration and HIVE-006's `commit-run.ts` and `jobs.ts` as they landed. Use their names; change none of them except the one `hive.deliver` entry.
2. Write `delivery-attempt.test.ts` first. Its `beforeAll` builds a throwaway cluster: `/opt/homebrew/opt/postgresql@18/bin/initdb` into a temp dir with `-A trust`, `pg_ctl` on a free loopback port, `CREATE EXTENSION vector`, then `HOLO_MIGRATIONS_DIR=packages/platform/src/hive/migrations bin/holo db:migrate` against it. Its `afterAll` and every failure path stop the cluster and delete the directory. Each case makes its own entry with `createHiveRun` and `commitFinishedRun` and reads that entry back by its `localRunId`. Case 3 reads `env.preview.vars.DOOR_URL` from `packages/archive/wrangler.jsonc` as data; no literal workers.dev address appears in the test.
3. RED: run both verify commands. They fail resolving `runDeliveryTick` and `startDeliveryLoop`, because `packages/platform/src/hive/deliver.ts` does not exist. Save the output under `.tmp/DLV-001/cycle-1/red/`.
4. GREEN: write `deliver.ts` and the `hive.deliver` entry, run both verify commands, and save the output under `.tmp/DLV-001/cycle-1/green/`. The GREEN log shows each case's `reason`, `reason_detail`, `attempts` and `delivery_id`, and the AC-2 attempt times.
5. Run the lint, typecheck and boundaries gates below, then confirm `git diff --name-only` lists only WRITE-ALLOWED paths.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-unreachable-classes"` | exit 0 | The same command after DLV-001 lands: 4 cases pass, with reasons `ARCHIVE_UNREACHABLE` (closed loopback port, `connection refused`), `ARCHIVE_UNREACHABLE` (HTTP 302 from the Access login, not followed), `KEY_UNKNOWN` (the preview door's 401), `ARCHIVE_DOOR_NOT_SET` (`FULCRUM_ARCHIVE_URL` unset). |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t "DLV001-backoff-same-id"` | exit 0 | The same command after DLV-001 lands: `attempts` reads 1, 2, 3 with gaps of at least 5 s and 10 s, then 4 from a new loop instance no earlier than the stored `next_attempt_at`, under one unchanged `delivery_id` and exactly 1 outbox entry. |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/hive/deliver.ts packages/platform/src/hive/jobs.ts packages/platform/tests/integration/hive/delivery-attempt.test.ts` | exit 0 | the task's three files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where `deliver.ts`, the `hive.deliver` entry and the test compile against HIVE-001's and HIVE-006's landed code |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform/src/hive/deliver.ts` imports nothing from `packages/archive` or `packages/web` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the three listed paths changed |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: The work is an MCP client meeting the archive's door: the official SDK's Streamable HTTP transport, the door's 401 refusal contract from Sprint 01, and a redirect that must never be followed. That is the mcp suite's surface; the outbox and the hive process it runs in are HIVE-001's and HIVE-006's.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DLV-001/cycle-N/`
- the GREEN log holds, per AC-1 case, the entry's `reason`, `reason_detail` and `attempts`, and for AC-2 the four `last_attempt_at` values and the `delivery_id` read at each attempt
- the logs hold no secret; this task sends no key
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- AC-1 ran against the real addresses: a closed loopback port, the real Access login in front of `mcp.holocrnlib.com`, and the real preview door. Case 3 reads `KEY_UNKNOWN`, which proves the classifier does not call every failure unreachable.
- The 302's `Location` was never fetched: case 2's `reason_detail` names `302` and `not followed`, never `200` or `text/html`.
- No `reason_detail` holds an address, a port, a host, or the door's `message` or `action` text.
- The schedule lives in the database: AC-2's 4th attempt comes from a new loop instance and respects the stored `next_attempt_at`.
- `jobs.ts` gained exactly one entry, and `main.ts` and `commit-run.ts` are untouched.
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED.

## DEPENDENCIES

- **Depends on:** HIVE-001 (the `hive_delivery_outbox` columns the loop reads and updates), HIVE-006 (the `hive/jobs.ts` allowlist that `hive.deliver` is added to, and `commitFinishedRun`, which the tests commit their waiting entry through)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/transport.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

OPEN OWNER QUESTION (needed by DLV-001, not yet answered): the PRD's Planning defaults give no retry timing for a waiting delivery. The plan proposes retrying 5 seconds after a failed attempt, doubling after each further failure, never more than 2 minutes apart, and retrying for as long as the result waits on the host. This task builds those numbers. If the owner names others, only the two constants and AC-2's gap literals change.

SETTLED IN FUSION: the setting is `FULCRUM_ARCHIVE_URL`, which HIVE-002 and HIVE-004 write into `<home>/hive.env` (`http://127.0.0.1:9/mcp` this sprint), and its refusal is `ARCHIVE_DOOR_NOT_SET`. The setting has no default and names the archive's address, never a fleet machine; `HOLO_HIVE_HOST` stays the only setting that names a machine. This task reads the value from the process environment; loading `hive.env` into that environment is HIVE-006's and HIVE-008's.

CLI CONTRACT (frontend-designer, binding): the delivery reasons are UPPER_SNAKE product refusals, passed through verbatim. `holo hive deliveries --json` (HIVE-007) prints each entry's columns as `reason`, `reasonDetail`, `attempts`, `lastAttemptAt` and `nextAttemptAt`, oldest commit first, so `.deliveries[0]` is stable. `reason` and `reasonDetail` are null until the first attempt. No output holds a router or model-server address or port, or `127.0.0.1:<port>`; this task goes one step further and keeps every address out of `reason_detail`.

GATE STEPS that exercise this task: 16 (the waiting delivery reads `ARCHIVE_UNREACHABLE` within 2 minutes of the run), 18 (two reads 180 s apart: same `deliveryId`, `ARCHIVE_UNREACHABLE`, a larger `attempts`), 19 (the hive made its delivery attempts and owns no listening socket), and 25, 28, 34, 39 (the waiting delivery is unchanged across a stop, an update, a reboot and a network cut-off). HIVE-006 owns `FLOW-HIVE01-offline-run` and `FLOW-HIVE01-outbound-only`; both replay this task's attempts on the host, and the outbound-only sampling runs until the entry reads `attempts` 1 or more.

RUNTIMES: the test lane runs under Node (vitest) and the hive runs under Bun on `inference1`. The classifier handles both runtimes' error shapes. HIVE-006's offline-run flow replays the Bun path on the host with the dead address.

REAL SERVICES: AC-1 needs outbound internet from the test machine to Cloudflare (the Access hostname and the preview door). Without it, cases 2 and 3 fail; they never skip. The tests never use the shared nonprod database, where a seed reset has wiped other lanes' data before.

LATER SUPERSEDES: Sprint 08 moves `mcp.holocrnlib.com` off Cloudflare Access, which changes AC-1 case 2. Sprint 11 gives the hive its `fulcrum` key, which changes AC-1 case 3 and adds the confirmation record. Those sprints list `packages/platform/tests/integration/hive/delivery-attempt.test.ts` under `supersedes`.

SHAPE: this task owns no locked flow, so AC-1 is its one PRIMARY criterion and AC-2 is a second task-local criterion on the same file. `integration_obligations` is empty for the same reason.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DLV-001",
 "repo": "holocron",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "waiting_delivery_entry": {
   "description": "A throwaway Postgres 18 cluster on the test machine (initdb into a temp dir, pg_ctl on a free loopback port, Homebrew pgvector), migrated by `HOLO_MIGRATIONS_DIR=packages/platform/src/hive/migrations bin/holo db:migrate` to exactly the survivor schema. It holds one finished run committed through the hive's own `commitFinishedRun`: its `hive_artifacts` report row and one `hive_delivery_outbox` entry with status `waiting`, `attempts` 0, reason null, and the `delivery_id` that commit minted. Each case starts from a fresh commit.",
   "seed_method": "public_api",
   "records": [
    "1 `hive_delivery_outbox` entry: status `waiting`, `attempts` 0, reason null, `next_attempt_at` at commit time",
    "1 `hive_artifacts` row of kind `report` with a body of more than 2,000 characters and its `sha256`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a waiting `hive_delivery_outbox` entry committed through `createHiveRun` and `commitFinishedRun` on a throwaway Postgres 18 cluster built only by the hive migrations WHEN one delivery tick runs with `FULCRUM_ARCHIVE_URL` set to the closed loopback port `http://127.0.0.1:9/mcp`, then to the Access-protected `https://mcp.holocrnlib.com/mcp`, then to the preview door read from `packages/archive/wrangler.jsonc`, then unset, each on a fresh entry THEN each entry stays `waiting` with `attempts` 1 and its unchanged `delivery_id`, and reads reason `ARCHIVE_UNREACHABLE` (`connection refused`), `ARCHIVE_UNREACHABLE` (HTTP `302`, not followed), `KEY_UNKNOWN` (HTTP `401` from the archive door) and `ARCHIVE_DOOR_NOT_SET` (naming `FULCRUM_ARCHIVE_URL`); no `reason_detail` holds an address, a port or the door's own text",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/hive/delivery-attempt.test.ts",
   "test_function": "DLV001-unreachable-classes",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t \"DLV001-unreachable-classes\"",
   "positive_example": "The same command after DLV-001 lands: 4 cases pass, with reasons `ARCHIVE_UNREACHABLE` (closed loopback port, `connection refused`), `ARCHIVE_UNREACHABLE` (HTTP 302 from the Access login, not followed), `KEY_UNKNOWN` (the preview door's 401), `ARCHIVE_DOOR_NOT_SET` (`FULCRUM_ARCHIVE_URL` unset).",
   "red_input": "On base the file and packages/platform/src/hive/deliver.ts do not exist, so the run fails resolving `runDeliveryTick`. A classifier that maps every failed attempt to `ARCHIVE_UNREACHABLE` fails case 3, because the preview door's `KEY_UNKNOWN` must be kept.",
   "test_tier": "integration",
   "verification_service": "the delivery tick against a real throwaway Postgres outbox entry, with a closed loopback port, the real Cloudflare Access login in front of `mcp.holocrnlib.com`, and the real deployed preview archive door",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the delivery tick against a real throwaway Postgres outbox entry, with a closed loopback port, the real Cloudflare Access login in front of `mcp.holocrnlib.com`, and the real deployed preview archive door",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the attempt is a no-op or a stub, so the entry keeps `attempts` 0 and reason null",
      "every failed attempt is mapped to `ARCHIVE_UNREACHABLE`, so the preview door's own `KEY_UNKNOWN` answer is lost",
      "the 302 is followed, so the detail names a `200` `text/html` page instead of the redirect",
      "a mock fetch or a local stand-in server replaces the real addresses"
     ]
    },
    "evidence": {
     "forms": [
      "db_query",
      "stdout"
     ],
     "examples": [
      "db_query: `reason`, `reason_detail` and `attempts` of the entry after each case"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves an attempt no archive answers is recorded as `ARCHIVE_UNREACHABLE`, and an answer the archive door gives is recorded under the door's own code",
     "examples": [
      "an MCP client whose fetch never follows redirects and has a timeout",
      "a classifier over the transport's error and the door's 401 JSON body",
      "one UPDATE of the entry's reason, detail, attempts and next attempt time"
     ]
    },
    "cases": [
     {
      "start_ref": "waiting_delivery_entry",
      "action": {
       "actor": "background_job",
       "steps": [
        "set `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp`",
        "run `runDeliveryTick(sql)` once",
        "read the entry"
       ]
      },
      "end_state": {
       "must_observe": [
        "status `waiting`",
        "reason `ARCHIVE_UNREACHABLE`",
        "`attempts` 1",
        "`reason_detail` reads `connection refused`",
        "the same `delivery_id` as at commit"
       ],
       "must_not_observe": [
        "reason null with `attempts` 0, the start signature",
        "`127.0.0.1:9`, `mcp.holocrnlib.com`, `workers.dev` or the door's `action` text inside `reason_detail`"
       ]
      }
     },
     {
      "start_ref": "waiting_delivery_entry",
      "action": {
       "actor": "background_job",
       "steps": [
        "set `FULCRUM_ARCHIVE_URL=https://mcp.holocrnlib.com/mcp`",
        "run `runDeliveryTick(sql)` once",
        "read the entry"
       ]
      },
      "end_state": {
       "must_observe": [
        "status `waiting`",
        "reason `ARCHIVE_UNREACHABLE`",
        "`reason_detail` names HTTP `302` and `not followed`"
       ],
       "must_not_observe": [
        "reason null with `attempts` 0, the start signature",
        "`reason_detail` naming `200` or `text/html`",
        "status `delivered`",
        "`127.0.0.1:9`, `mcp.holocrnlib.com`, `workers.dev` or the door's `action` text inside `reason_detail`"
       ]
      }
     },
     {
      "start_ref": "waiting_delivery_entry",
      "action": {
       "actor": "background_job",
       "steps": [
        "set `FULCRUM_ARCHIVE_URL` to `env.preview.vars.DOOR_URL` read from `packages/archive/wrangler.jsonc`",
        "run `runDeliveryTick(sql)` once",
        "read the entry"
       ]
      },
      "end_state": {
       "must_observe": [
        "status `waiting`",
        "reason `KEY_UNKNOWN`",
        "`reason_detail` names HTTP `401`",
        "`attempts` 1"
       ],
       "must_not_observe": [
        "reason `ARCHIVE_UNREACHABLE`",
        "reason null with `attempts` 0, the start signature",
        "`127.0.0.1:9`, `mcp.holocrnlib.com`, `workers.dev` or the door's `action` text inside `reason_detail`"
       ]
      }
     },
     {
      "start_ref": "waiting_delivery_entry",
      "action": {
       "actor": "background_job",
       "steps": [
        "unset `FULCRUM_ARCHIVE_URL`",
        "run `runDeliveryTick(sql)` once",
        "read the entry"
       ]
      },
      "end_state": {
       "must_observe": [
        "status `waiting`",
        "reason `ARCHIVE_DOOR_NOT_SET`",
        "`reason_detail` names the setting `FULCRUM_ARCHIVE_URL`"
       ],
       "must_not_observe": [
        "reason null with `attempts` 0, the start signature",
        "reason `ARCHIVE_UNREACHABLE`"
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
   "description": "GIVEN the same kind of waiting entry, with `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp` WHEN `startDeliveryLoop({ sql })` runs until the entry reads `attempts` 3, is stopped, and a new loop on a new database connection runs until it reads `attempts` 4 THEN `attempts` reads 1, 2, 3, 4, the 1st within 10 seconds of the commit; the 2nd starts at least 5 seconds after the 1st and the 3rd at least 10 seconds after the 2nd; the 4th starts no earlier than the `next_attempt_at` stored after the 3rd; every read shows the same `delivery_id`, and the run has exactly 1 outbox entry",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/hive/delivery-attempt.test.ts",
   "test_function": "DLV001-backoff-same-id",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t \"DLV001-backoff-same-id\"",
   "positive_example": "The same command after DLV-001 lands: `attempts` reads 1, 2, 3 with gaps of at least 5 s and 10 s, then 4 from a new loop instance no earlier than the stored `next_attempt_at`, under one unchanged `delivery_id` and exactly 1 outbox entry.",
   "red_input": "On base `startDeliveryLoop` does not exist. A loop that retries every tick puts the 2nd attempt under 5 s after the 1st. A loop that keeps retry state in memory restarts at `attempts` 1. Either one fails.",
   "test_tier": "integration",
   "verification_service": "the delivery loop on real timers against a real throwaway Postgres outbox entry and the closed loopback archive address",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the delivery loop on real timers against a real throwaway Postgres outbox entry and the closed loopback archive address",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the loop retries on every tick with no backoff, so a second attempt lands less than 5 seconds after the first",
      "a retry mints a new delivery id or a second outbox entry",
      "retry state lives in memory, so a new loop instance starts again at `attempts` 1 or attempts at once",
      "the loop is a stub that never attempts, so the entry stays at `attempts` 0"
     ]
    },
    "evidence": {
     "forms": [
      "db_query",
      "stdout"
     ],
     "examples": [
      "db_query: `delivery_id`, `attempts`, `last_attempt_at`, `next_attempt_at` read after each attempt"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a waiting delivery is retried on the hive's own clock with growing gaps under one unchanged delivery id, and that the schedule survives a new loop instance",
     "examples": [
      "a next-attempt time stored on the entry",
      "a delay that doubles per consecutive failure and is capped",
      "a loop that selects only entries whose next attempt time has passed"
     ]
    },
    "cases": [
     {
      "start_ref": "waiting_delivery_entry",
      "action": {
       "actor": "background_job",
       "steps": [
        "set `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp` and start `startDeliveryLoop({ sql })`",
        "read the entry each second until `attempts` reaches 3",
        "stop the loop, start a new loop instance on a new database connection, and read the entry until `attempts` reaches 4"
       ]
      },
      "end_state": {
       "must_observe": [
        "`attempts` 1, then 2, then 3, then 4 at successive reads, the 1st within `10` seconds of the commit",
        "the 2nd attempt's `last_attempt_at` is at least `5` seconds after the 1st, and the 3rd at least `10` seconds after the 2nd",
        "the 4th attempt's `last_attempt_at` is not earlier than the `next_attempt_at` stored after the 3rd",
        "the same `delivery_id` at every read, and exactly `1` outbox entry for the run"
       ],
       "must_not_observe": [
        "`attempts` 0 after 10 seconds",
        "a changed `delivery_id`",
        "`2` outbox entries for the run",
        "the 4th attempt starting at `attempts` 1"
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
   "description": "An attempt at `http://127.0.0.1:9/mcp` records reason `ARCHIVE_UNREACHABLE`.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t \"DLV001-unreachable-classes\"",
   "positive_example": "`FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp` and one tick on a fresh waiting entry"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "An attempt at `https://mcp.holocrnlib.com/mcp` records reason `ARCHIVE_UNREACHABLE` when that address answers HTTP 302.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t \"DLV001-unreachable-classes\"",
   "positive_example": "`FULCRUM_ARCHIVE_URL=https://mcp.holocrnlib.com/mcp`, which answers 302 to the Cloudflare Access login today"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "An attempt at the preview door records reason `KEY_UNKNOWN` when the hive sends no key.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t \"DLV001-unreachable-classes\"",
   "positive_example": "`FULCRUM_ARCHIVE_URL` set to `env.preview.vars.DOOR_URL` from `packages/archive/wrangler.jsonc`, with no key sent"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "An attempt records reason `ARCHIVE_DOOR_NOT_SET` when `FULCRUM_ARCHIVE_URL` is unset.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t \"DLV001-unreachable-classes\"",
   "positive_example": "`FULCRUM_ARCHIVE_URL` deleted from the process environment before one tick"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`reason_detail` holds no address, port or door `action` text when any attempt is recorded.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t \"DLV001-unreachable-classes\"",
   "positive_example": "the four entries the AC-1 cases leave, each `reason_detail` read back from the database"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The 2nd attempt starts at least 5 seconds after the 1st when the archive address is dead.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t \"DLV001-backoff-same-id\"",
   "positive_example": "the loop started on a fresh entry with `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp`, the entry read each second"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The entry's `delivery_id` is identical at attempts 1 through 4 when the archive address is dead.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t \"DLV001-backoff-same-id\"",
   "positive_example": "the same loop run, `delivery_id` compared at every read against the value `commitFinishedRun` returned"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "A new loop instance records `attempts` 4 when it takes over an entry left at `attempts` 3.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/delivery-attempt.test.ts -t \"DLV001-backoff-same-id\"",
   "positive_example": "the first loop stopped at `attempts` 3 and a new `startDeliveryLoop` started on a new database connection"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/hive/deliver.ts (NEW)",
   "packages/platform/src/hive/jobs.ts (MODIFY)",
   "packages/platform/tests/integration/hive/delivery-attempt.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/platform/src/hive/main.ts and packages/platform/src/hive/commit-run.ts - HIVE-006's; used as they are",
   "packages/platform/src/hive/migrations/** - HIVE-001's; the outbox columns are used as they are",
   "packages/platform/src/cli/** - HIVE-007 prints the reasons; this task only writes them",
   "packages/platform/tests/integration/hive/harness/** - HIVE-004's private host world; this task does not use it",
   "packages/archive/** - the door is read as the contract, never changed",
   "packages/web/** - the client precedent is read, never changed",
   ".spec/e2e-policy/** - this task owns no flow and needs no policy"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->
