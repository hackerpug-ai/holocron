# MON-002 — A run-scoped monitor stack of real Workers (monitor, target, sink, own database) can be built, driven and torn down by a test

> Sprint: [`sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Wave: B
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** No test can flip a page or read an alert: the production canary cannot be broken from a test, a test must not fire the cron by hand, and nothing records the monitor's alert POSTs.

**Why it matters.** FLOW-ARCH05-health-alert-pages, FLOW-ARCH05-wrong-content-alert, the heartbeat proofs, MON-DOOR-ONLY-ALERT and J-OPERATE all need a target page whose answer the test can change, a sink that records real alert POSTs, and a door Worker to break. Gate steps 14 and 37 run what this builds.

**Current.** `packages/monitor` has only MON-001's scaffold. `packages/archive/tests/harness/door-harness.ts` and `holo-cli.ts` show how the archive's tests start doors and issue clients; the preview stack from Sprint 01 provides real D1, R2, Vectorize and AI bindings.

**Desired.** `openMonitorStack(options)` builds, on the operator's Cloudflare account, a run-scoped target Worker, sink Worker, monitor Worker with its own D1 database and, with `door: true`, a run-scoped copy of the archive door and its read-only client. Every resource carries the prefix `hm-e2e-<run id>` and is removed on every exit path.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Export `openMonitorStack(options)` from `packages/monitor/tests/integration/harness/monitor-stack.ts`, returning `{ target, sink, monitor, setTargetMode(mode), messages(), probeRows(), teardown() }`. Every Worker and the monitor's D1 database carries the name prefix `hm-e2e-<run id>`, so parallel runs never share one.
- MUST: The target Worker answers `GET /d/canary` by mode: `ok` HTTP 200 with a page holding the marker `holocron-canary-serving`; `wrong` HTTP 200 with a page without it; `down` HTTP 503. A control route `PUT /__mode`, guarded by a per-run shared secret, switches the mode.
- MUST: The sink Worker records the `Title` header, body and arrival time of each `POST /` in a Durable Object with SQLite storage and returns them from `GET /messages`; a control route makes the next POST answer HTTP 500.
- MUST: `deployMonitor(secrets)` deploys `packages/monitor` with `wrangler deploy --name hm-e2e-<run>-monitor` and a generated temporary config pointing at the run-scoped database, applies the migration, and sets `ALERT_WEBHOOK_URL` and `CANARY_URL` with `wrangler secret put`. `HEARTBEAT_EVERY_MINUTES` comes from options.
- MUST: With `door: true`, deploy the archive door as `hm-e2e-<run>-door` using `wrangler deploy --env preview --name hm-e2e-<run>-door --triggers false` from `packages/archive`, issue a read-only client `monitor-e2e-<run>` with `holo clients issue --scopes archive:read --env preview`, set it as the monitor's `DOOR_PROBE_KEY` and point `DOOR_PROBE_URL` at the door's `/mcp`.
- MUST: `teardown()` deletes every Worker with `wrangler delete`, the D1 database, the door Worker and revokes the door client, on every terminal path including a failed boot and SIGINT.
- NEVER: A manual cron route, `--test-scheduled`, or any call that fires the monitor's scheduled handler by hand: the flows depend on the real cron.
- NEVER: A Worker or database name without the run prefix, or a name that matches `holocron-monitor`, `holocron-archive` or `holocron-web`.
- NEVER: A secret value printed in a log or written to a file.
- NEVER: A canned sink response: the sink returns what was POSTed.
- STRICTLY: Name the one case `MON-STACK-ROUND-TRIP` at the start of its `it()` title and fail closed when `wrangler` is not logged in; never skip.
- STRICTLY: The door Worker uses the preview stack's bindings: its client row lives in the preview database and is revoked in teardown.

## SPECIFICATION

**Objective:** Provide a run-scoped stack of real Workers (monitor, target page, alert sink, optional door) that a test can build, drive and tear down.

**Success state:** `MON-STACK-ROUND-TRIP` passes: the target answers 200 with the marker in mode `ok`, 200 without it in `wrong` and 503 in `down`; a POST titled `holocron: PAGES` is read back from the sink once with an equal body; an unkeyed POST to the door answers 401; after teardown wrangler reports the three Workers as not existing.

## WHY REQUIRED

FLOW-ARCH05-health-alert-pages, FLOW-ARCH05-wrong-content-alert, the heartbeat proof and J-OPERATE need a target page whose answer the test can flip and a sink that records the monitor's real alert POSTs; the production canary cannot be broken from a test, and a test must not fire the cron by hand.

## IMPLEMENTATION STEPS

1. Write tests/integration/harness/monitor-stack.ts exporting openMonitorStack(options) -> { target, sink, monitor, setTargetMode(mode), messages(), probeRows(), teardown() }. Every Worker, and the monitor's D1 database, carries the name prefix `hm-e2e-<run id>` so parallel runs never share one.
2. Write tests/integration/harness/workers/target.ts: GET /d/canary answers per mode: `ok` HTTP 200 with a page holding the marker `holocron-canary-serving`; `wrong` HTTP 200 with a page without it; `down` HTTP 503; a control route PUT /__mode selected by a per-run shared secret.
3. Write tests/integration/harness/workers/sink.ts: POST / records the request's Title header, body and arrival time in a Durable Object with SQLite storage; GET /messages returns them; a control route makes the next POST answer HTTP 500; teardown deletes everything.
4. openMonitorStack deploys target and sink with `wrangler deploy`, creates the run-scoped D1 database with `wrangler d1 create`, applies the monitor migration, and exposes deployMonitor(secrets) that runs `wrangler deploy` for packages/monitor with `--name hm-e2e-<run>-monitor` and a generated temporary config pointing at that database, setting ALERT_WEBHOOK_URL and CANARY_URL with `wrangler secret put` and HEARTBEAT_EVERY_MINUTES from options. It never calls a manual-cron route.
5. teardown deletes the Workers (`wrangler delete`) and the D1 database on every terminal path, including a failed boot and SIGINT.
6. Add the option door: true. It deploys the archive door from packages/archive as `hm-e2e-<run>-door` with `wrangler deploy --env preview --name hm-e2e-<run>-door --triggers false`, issues a read-only client `monitor-e2e-<run>` with `holo clients issue --scopes archive:read --env preview`, sets it as the monitor's DOOR_PROBE_KEY with DOOR_PROBE_URL at the door's /mcp, and removes the Worker and revokes the client in teardown.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **harness_stack** (cli): A run-scoped target Worker, sink Worker and door Worker built by `openMonitorStack({ monitor: false, door: true })` on the operator's Cloudflare account.
  - 1 target Worker in mode `ok`
  - 1 sink Worker holding 0 messages

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A test can flip a throwaway page, read a real alert POST back and tear everything down [PRIMARY]

**GIVEN** A run-scoped target Worker, sink Worker and door Worker built by `openMonitorStack({ monitor: false, door: true })` on the operator's Cloudflare account.  
**WHEN** build the stack with openMonitorStack({ monitor: false, door: true }); read the target in each of the 3 modes; POST a message titled `holocron: PAGES` to the sink and read /messages; call teardown and ask wrangler for the target Worker  
**THEN** the target answers `200` with `holocron-canary-serving` in mode `ok`; mode `wrong` answers `200` without that marker and mode `down` answers `503`; the sink returns 1 message whose title is `holocron: PAGES` and whose body equals the POSTed body; an unkeyed POST to the door Worker built with `door: true` answers `401`; after teardown wrangler reports 3 Workers (target, sink, door) as not existing

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/harness-stack.test.ts` |
| Test function | `MON-STACK-ROUND-TRIP` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account (a run-scoped target Worker and sink Worker) driven with wrangler, with HTTP calls to their real workers.dev addresses |
| Surface policy | `.spec/e2e-policy/monitor-alert-surface.json` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/harness-stack.test.ts -t MON-STACK-ROUND-TRIP` |
| Positive example | in mode `ok` the target body holds `holocron-canary-serving`; in `wrong` it answers 200 without it; in `down` it answers 503; a POST titled `holocron: PAGES` is read back from the sink once |
| RED input | without the harness no test can flip a page or read an alert; a harness that records nothing would let every alert test pass vacuously |

SCENARIO_SUMMARY: The test builds the throwaway target, sink and door, reads the target in all three modes, POSTs a titled message to the sink and reads it back, then tears down and asks wrangler for the Workers.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- harness-stack.test.ts: target answers 200 with the marker in mode `ok`, 200 without it in `wrong`, 503 in `down`
- harness-stack.test.ts: a POST with Title `holocron: PAGES` is read back from the sink as one message with that title; a refused-once POST is recorded as refused
- harness-stack.test.ts: with door: true an unkeyed POST to the door's /mcp answers 401 and the door client appears in `holo clients list --env preview`; teardown revokes it
- harness-stack.test.ts: after teardown `wrangler deployments list --name <target>` says the Worker does not exist

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | the target answers `200` with `holocron-canary-serving` in mode `ok`. | AC-1 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/harness-stack.test.ts -t MON-STACK-ROUND-TRIP` |
| TC-2 | mode `wrong` answers `200` without that marker and mode `down` answers `503`. | AC-1 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/harness-stack.test.ts -t MON-STACK-ROUND-TRIP` |
| TC-3 | the sink returns 1 message whose title is `holocron: PAGES` and whose body equals the POSTed body. | AC-1 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/harness-stack.test.ts -t MON-STACK-ROUND-TRIP` |
| TC-4 | an unkeyed POST to the door Worker built with `door: true` answers `401`. | AC-1 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/harness-stack.test.ts -t MON-STACK-ROUND-TRIP` |

## READING LIST (canonical pattern first)

- packages/archive/tests/harness/door-harness.ts :365-380 — DOOR_TARGET_URL and how a test points at a deployed door
- packages/archive/tests/harness/holo-cli.ts :1-60 — how tests run the real holo clients CLI
- packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts :1-60 — how a deployed door is driven with a CLI-issued key
- packages/archive/wrangler.jsonc :58-113 — the preview environment this harness deploys the door copy with
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :55-58 — T-ARCH-019 to T-ARCH-022

## GUARDRAILS

**WRITE-ALLOWED**

- packages/monitor/tests/integration/harness/monitor-stack.ts (NEW)
- packages/monitor/tests/integration/harness/workers/target.ts (NEW)
- packages/monitor/tests/integration/harness/workers/sink.ts (NEW)
- packages/monitor/tests/integration/harness-stack.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/monitor/src/** - MON-003 and MON-004 write the Worker's code
- packages/monitor/package.json, wrangler.jsonc and vitest configs - MON-001's
- packages/archive/** and packages/web/** - read as the pattern, never changed

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: UC-ARCH-05, CAP-DEPL-01

## DESIGN / CODE PATTERN

**References**

- packages/archive/tests/harness/door-harness.ts (DOOR_TARGET_URL and how a test points at a deployed door)
- packages/archive/tests/harness/holo-cli.ts (how tests run the real holo clients CLI)
- packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts (how a deployed door is driven with a CLI-issued key)

**Interaction notes**

- DOOR OPTION: the archive door is deployed from `packages/archive` with the name overridden; it reads and writes the preview stack's D1 and R2 only for its client table, and the harness never saves a document through it.
- NAMES: a run id is the UTC timestamp plus 4 random hex characters, so two runs started in the same second differ.
- REAL CRON: the monitor deployed here runs on Cloudflare's cron like the production one, which is why every flow waits minutes.

**Pattern:**

```
const stack = await openMonitorStack({ door: true });
await stack.setTargetMode('down');
const messages = await stack.messages(); // read back from the sink Worker over HTTP
await stack.teardown();
```

**Pattern source:** packages/archive/tests/harness/door-harness.ts lines 365-380; packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts lines 1-60

**Anti-pattern:** A mocked fetch; a sink that returns a fixed list; a harness that fires the cron by hand; resources named without the run prefix.

## AGENT INSTRUCTIONS (TDD Flow)

Read MON-001's package and the archive's door harness. Write `harness-stack.test.ts` first and run its verify command: it fails because `openMonitorStack` does not exist. Save the RED output under `.tmp/MON-002/cycle-1/red/`, then build the harness and turn it GREEN, saving under `.tmp/MON-002/cycle-1/green/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/monitor exec vitest run tests/integration/harness-stack.test.ts -t MON-STACK-ROUND-TRIP` | exit 0 | in mode `ok` the target body holds `holocron-canary-serving`; in `wrong` it answers 200 without it; in `down` it answers 503; a POST titled `holocron: PAGES` is read back from the sink once |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/monitor/tests/integration/harness/monitor-stack.ts packages/monitor/tests/integration/harness/workers/target.ts packages/monitor/tests/integration/harness/workers/sink.ts packages/monitor/tests/integration/harness-stack.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where packages/monitor and packages/archive import nothing from packages/platform or packages/web |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Real Workers deployed to a real account, driven with wrangler, are the Cloudflare Workers domain; the harness is the foundation every monitor flow stands on.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/MON-002/cycle-N/`
- the GREEN logs hold the observations the scenarios name and hold no key, webhook address or token
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- The sink returns what was POSTed, proven by a read-back of a distinct body
- Teardown ran on a failed boot and left no Worker, database or client behind
- No manual cron route anywhere in the harness
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MON-001 (the package, vitest config, wrangler.jsonc and migration the harness deploys the monitor from)
- **Blocks:** MON-003

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

WAITS ON: no open owner question for the harness itself; the door option needs the `monitor`/`promotion` clients question (question 4) only in the gate, not here, because it issues its own run-scoped client on the preview stack.

FUSION: the `door` option is new in the fusion round (F5): MON-003's `MON-DOOR-ONLY-ALERT` and MON-005 use it. Every Worker is run-scoped, so this task declares no exclusive resource.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "MON-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "harness_stack": {
   "description": "A run-scoped target Worker, sink Worker and door Worker built by `openMonitorStack({ monitor: false, door: true })` on the operator's Cloudflare account.",
   "seed_method": "cli",
   "records": [
    "1 target Worker in mode `ok`",
    "1 sink Worker holding 0 messages"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN A run-scoped target Worker, sink Worker and door Worker built by `openMonitorStack({ monitor: false, door: true })` on the operator's Cloudflare account. WHEN build the stack with openMonitorStack({ monitor: false, door: true }); read the target in each of the 3 modes; POST a message titled `holocron: PAGES` to the sink and read /messages; call teardown and ask wrangler for the target Worker THEN the target answers `200` with `holocron-canary-serving` in mode `ok`; mode `wrong` answers `200` without that marker and mode `down` answers `503`; the sink returns 1 message whose title is `holocron: PAGES` and whose body equals the POSTed body; an unkeyed POST to the door Worker built with `door: true` answers `401`; after teardown wrangler reports 3 Workers (target, sink, door) as not existing",
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/harness-stack.test.ts",
   "test_function": "MON-STACK-ROUND-TRIP",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/harness-stack.test.ts -t MON-STACK-ROUND-TRIP",
   "positive_example": "in mode `ok` the target body holds `holocron-canary-serving`; in `wrong` it answers 200 without it; in `down` it answers 503; a POST titled `holocron: PAGES` is read back from the sink once",
   "red_input": "without the harness no test can flip a page or read an alert; a harness that records nothing would let every alert test pass vacuously",
   "test_tier": "e2e",
   "verification_service": "real Cloudflare Workers on the operator's account (a run-scoped target Worker and sink Worker) driven with wrangler, with HTTP calls to their real workers.dev addresses",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/monitor-alert-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real Cloudflare Workers on the operator's account (a run-scoped target Worker and sink Worker) driven with wrangler, with HTTP calls to their real workers.dev addresses",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the sink returns a canned message list instead of what was POSTed, so the read-back is static",
      "the target ignores its mode, so every mode answers 200 with the marker",
      "teardown is a no-op, so the Workers remain on the account"
     ],
     "red_input": "without the harness no test can flip a page or read an alert; a harness that records nothing would let every alert test pass vacuously"
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the target changes its answer by mode and the sink stores and returns what was POSTed, with the Workers removed afterwards",
     "examples": [
      "an HTTP read of the target in 3 modes",
      "a POST then a GET /messages on the sink"
     ]
    },
    "cases": [
     {
      "start_ref": "harness_stack",
      "action": {
       "actor": "test",
       "steps": [
        "build the stack with openMonitorStack({ monitor: false, door: true })",
        "read the target in each of the 3 modes",
        "POST a message titled `holocron: PAGES` to the sink and read /messages",
        "call teardown and ask wrangler for the target Worker"
       ]
      },
      "end_state": {
       "must_observe": [
        "the target answers `200` with `holocron-canary-serving` in mode `ok`",
        "mode `wrong` answers `200` without that marker and mode `down` answers `503`",
        "the sink returns 1 message whose title is `holocron: PAGES` and whose body equals the POSTed body",
        "an unkeyed POST to the door Worker built with `door: true` answers `401`",
        "after teardown wrangler reports 3 Workers (target, sink, door) as not existing"
       ],
       "must_not_observe": [
        "an empty message list after a POST",
        "a Worker left on the account after teardown"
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
   "description": "the target answers `200` with `holocron-canary-serving` in mode `ok`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/harness-stack.test.ts -t MON-STACK-ROUND-TRIP",
   "positive_example": "in mode `ok` the target body holds `holocron-canary-serving`; in `wrong` it answers 200 without it; in `down` it answers 503; a POST titled `holocron: PAGES` is read back from the sink once"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "mode `wrong` answers `200` without that marker and mode `down` answers `503`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/harness-stack.test.ts -t MON-STACK-ROUND-TRIP",
   "positive_example": "in mode `ok` the target body holds `holocron-canary-serving`; in `wrong` it answers 200 without it; in `down` it answers 503; a POST titled `holocron: PAGES` is read back from the sink once"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "the sink returns 1 message whose title is `holocron: PAGES` and whose body equals the POSTed body.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/harness-stack.test.ts -t MON-STACK-ROUND-TRIP",
   "positive_example": "in mode `ok` the target body holds `holocron-canary-serving`; in `wrong` it answers 200 without it; in `down` it answers 503; a POST titled `holocron: PAGES` is read back from the sink once"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "an unkeyed POST to the door Worker built with `door: true` answers `401`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/harness-stack.test.ts -t MON-STACK-ROUND-TRIP",
   "positive_example": "in mode `ok` the target body holds `holocron-canary-serving`; in `wrong` it answers 200 without it; in `down` it answers 503; a POST titled `holocron: PAGES` is read back from the sink once"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/monitor/tests/integration/harness/monitor-stack.ts (NEW)",
   "packages/monitor/tests/integration/harness/workers/target.ts (NEW)",
   "packages/monitor/tests/integration/harness/workers/sink.ts (NEW)",
   "packages/monitor/tests/integration/harness-stack.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/monitor/src/** - MON-003 and MON-004 write the Worker's code",
   "packages/monitor/package.json, wrangler.jsonc and vitest configs - MON-001's",
   "packages/archive/** and packages/web/** - read as the pattern, never changed"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->
