# FUL-INFRA-005 — Persist `fulcrum:cycle` lease ownership and stop new launches on budget, breaker, or thermal trip
> Status: ✅ Completed
> Cycle: 1
> Commit: 1c006ff68240578d38057983dd8f4853780b7f6b
> Reviewer: mastra-reviewer
> Completed: 2026-09-05T05:42:06Z

> **Sprint:** [sprint-02-wake-to-a-resilient-evidence-brief](./SPRINT.md) · **Wave:** C
> **Assignee:** devops-engineer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 5 · **Type:** INFRA
> **Proposed by:** devops-engineer
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Keep the perpetual scheduler honest: one lease, one dispatch, explicit stop reasons, and thermal backpressure.

## Why

Keep the perpetual scheduler honest: one lease, one dispatch, explicit stop reasons, and thermal backpressure.

## How to verify

Primary acceptance criterion **AC-1** runs against real services:

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts -t "AC-1"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/src/queue/scheduler-worker.ts
- packages/platform/src/mission/runtime.ts
- packages/platform/src/db/schema/mission.ts
- packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts
- packages/platform/tests/integration/fulcrum-budget-breaker.test.ts
- packages/platform/tests/integration/fulcrum-thermal-limit.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-INFRA-005 - Persist `fulcrum:cycle` lease ownership and stop new launches on budget, breaker, or thermal trip
================================================================================

TASK_TYPE:  INFRA
STATUS:     Backlog
PRIORITY:   P0
POINTS:     5
AGENT:      implementer=devops-engineer | reviewer=mastra-reviewer
SPRINT:     sprint-02-wake-to-a-resilient-evidence-brief (wave C)
PROPOSED_BY:devops-engineer
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts -t "AC-1"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/queue/scheduler-worker.ts packages/platform/src/mission/runtime.ts packages/platform/src/db/schema/mission.ts packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts packages/platform/tests/integration/fulcrum-budget-breaker.test.ts packages/platform/tests/integration/fulcrum-thermal-limit.test.ts

PROGRESS: 0/3 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Keep the perpetual scheduler honest: one lease, one dispatch, explicit stop reasons, and thermal backpressure.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS
--------------------------------------------------------------------------------

- MUST use real Postgres, real HTTP or filesystem boundaries, and the real service process named by each AC.
- MUST preserve router-truthful identity and fail closed when required evidence is absent.
- NEVER stub, mock, hardcode, or synthesize core behavior or success evidence.
- NEVER change Wi-Fi, network interfaces, or host network settings during outage playback.
- STRICTLY write only the declared writeAllowed paths.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [x] AC-1 (PRIMARY): The scheduler claims a real lease for `fulcrum:cycle` from Postgres and writes lease_owner, lease_token, and lease_expires_at before dispatch.
- [x] AC-2: A daily budget cap or breaker trip stops new launches and records the explicit reason on mission_runs.
- [x] AC-3: The thermal duty-cycle limit prevents sustained pegging while the loop still reports the limiter state.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- Use the persisted mission_runs lease fields as the only ownership oracle for `fulcrum:cycle`.
- Record a machine-readable reason when a new cycle is not launched.
- Apply the daily budget cap before dispatch and the thermal limit before repeated launches.
- Keep scheduler-worker and mission runtime behavior fail-closed if lease rows are missing or stale.

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------

depends_on: FUL-PLAT-013, FUL-PLAT-014
blocks: FUL-INFRA-006, FUL-INFRA-007, FUL-PLAT-015
touches_capabilities: CAP-COMMIT-01
prd_requirements: UC-CYC-06, T-CYC-023, T-CYC-024, T-CYC-026, T-CYC-027, CAP-COMMIT-01

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: The scheduler claims a real lease for `fulcrum:cycle` from Postgres and writes lease_owner, lease_token, and lease_expires_at before dispatch. [PRIMARY]
  GIVEN: A real due fulcrum:cycle row, real lease columns, daily budget data, breaker state, and scheduler-worker process.
  WHEN:  Start the real scheduler-worker against Postgres, tick the due cycle, and read the persisted lease and stop-reason rows.
  THEN:  exactly 1 `fulcrum:cycle` lease row exists; `lease_owner`, `lease_token`, and `lease_expires_at` are non-empty; dispatch starts after the lease timestamp

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts -t "AC-1"
  NEGATIVE_CONTROL:     Run the same worker tick with no due row; no new lease must appear.
  EVIDENCE:             The live mission_runs row and the scheduler log for the same run id.

AC-2: A daily budget cap or breaker trip stops new launches and records the explicit reason on mission_runs.
  GIVEN: A real due fulcrum:cycle row, real lease columns, daily budget data, breaker state, and scheduler-worker process.
  WHEN:  Start the real scheduler-worker against Postgres, tick the due cycle, and read the persisted lease and stop-reason rows.
  THEN:  the run records `stop_reason:budget_exceeded` or `stop_reason:breaker_open`; 0 new cycles launch after the stop; raising the limit permits exactly 1 next launch

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-budget-breaker.test.ts -t "AC-2"
  NEGATIVE_CONTROL:     Raise the budget cap again and verify the scheduler launches the next due cycle.
  EVIDENCE:             Budget-exceeded or breaker-open rows plus the absence of a new dispatch.

AC-3: The thermal duty-cycle limit prevents sustained pegging while the loop still reports the limiter state.
  GIVEN: A real due fulcrum:cycle row, real lease columns, daily budget data, breaker state, and scheduler-worker process.
  WHEN:  Start the real scheduler-worker against Postgres, tick the due cycle, and read the persisted lease and stop-reason rows.
  THEN:  the run records `stop_reason:thermal_limit`; launch cadence drops below the configured numeric ceiling; the scheduler performs 0 unbounded retries

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-thermal-limit.test.ts -t "AC-3"
  NEGATIVE_CONTROL:     Disable the thermal limiter in the fixture and confirm the test fails because the host pegs or the limiter record disappears.
  EVIDENCE:             Run telemetry, mission_runs reason fields, and the observed scheduler cadence.

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/queue/scheduler-worker.ts
- packages/platform/src/mission/runtime.ts
- packages/platform/src/db/schema/mission.ts
- packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts
- packages/platform/tests/integration/fulcrum-budget-breaker.test.ts
- packages/platform/tests/integration/fulcrum-thermal-limit.test.ts

writeProhibited:
- packages/mobile/**
- packages/web/**
- .spec/prds/fulcrum/**
- Any file not explicitly listed in writeAllowed

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

✅ Always:
- Write one failing real-boundary test before implementation for each AC.
- Preserve real-service evidence and correlate it to persisted run identifiers.
- Restore every deliberately stopped service and verify health before finishing.

⚠️ Ask First:
- Add a new dependency or modify a schema beyond this task's stated contract.
- Change a public API or CLI contract not named in an AC.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. 05-uc-cyc.md#uc-cyc-06
2. 07-uc-gate.md#uc-gate-04
3. 10-e2e-testing-criteria.md#uc-cyc-06
4. 09-technical-requirements/08-capability-chains.md#cap-commit-01

--------------------------------------------------------------------------------
EVIDENCE GATES
--------------------------------------------------------------------------------

1. RED evidence: each focused test fails for the missing behavior, not environment setup.
2. GREEN evidence: each focused test passes against the real dependency.
3. Root typecheck: `pnpm typecheck`.
4. Root unit gate: `pnpm test:unit`.
5. Boundary gate: `pnpm fallow:boundaries`.
6. Scope gate: `git diff --name-only` lists only writeAllowed paths.
7. Stub scan: touched production code and tests contain no fake success, placeholder transport, runtime skip, or TODO deferral.
```

<!-- REQUIREMENT-CONTRACT v1
-->
<!--
{
  "version": "1",
  "task_id": "FUL-INFRA-005",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "due_cycle_with_limits": {
      "description": "A real due fulcrum:cycle row, real lease columns, daily budget data, breaker state, and scheduler-worker process.",
      "seed_method": "migration_fixture",
      "records": [
        "1 due cycle row",
        "1 daily budget ceiling",
        "1 persisted breaker state",
        "1 thermal duty-cycle window"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN A real due fulcrum:cycle row, real lease columns, daily budget data, breaker state, and scheduler-worker process. WHEN Start the real scheduler-worker against Postgres, tick the due cycle, and read the persisted lease and stop-reason rows. THEN The scheduler claims a real lease for `fulcrum:cycle` from Postgres and writes lease_owner, lease_token, and lease_expires_at before dispatch.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts -t \"AC-1\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-005-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Run the same worker tick with no due row; no new lease must appear.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "due_cycle_with_limits",
            "action": {
              "actor": "platform_operator",
              "steps": [
                "Start the real scheduler-worker against Postgres, tick the due cycle, and read the persisted lease and stop-reason rows.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts -t \"AC-1\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: exactly 1 `fulcrum:cycle` lease row exists",
                "1 captured assertion proves: `lease_owner`, `lease_token`, and `lease_expires_at` are non-empty",
                "1 captured assertion proves: dispatch starts after the lease timestamp"
              ],
              "must_not_observe": [
                "0 fake, empty, stubbed, or disconnected success artifacts",
                "the literal `status:success` without persisted causal evidence"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN A real due fulcrum:cycle row, real lease columns, daily budget data, breaker state, and scheduler-worker process. WHEN Start the real scheduler-worker against Postgres, tick the due cycle, and read the persisted lease and stop-reason rows. THEN A daily budget cap or breaker trip stops new launches and records the explicit reason on mission_runs.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-budget-breaker.test.ts -t \"AC-2\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-005-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Raise the budget cap again and verify the scheduler launches the next due cycle.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "due_cycle_with_limits",
            "action": {
              "actor": "platform_operator",
              "steps": [
                "Start the real scheduler-worker against Postgres, tick the due cycle, and read the persisted lease and stop-reason rows.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-budget-breaker.test.ts -t \"AC-2\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the run records `stop_reason:budget_exceeded` or `stop_reason:breaker_open`",
                "1 captured assertion proves: 0 new cycles launch after the stop",
                "1 captured assertion proves: raising the limit permits exactly 1 next launch"
              ],
              "must_not_observe": [
                "0 fake, empty, stubbed, or disconnected success artifacts",
                "the literal `status:success` without persisted causal evidence"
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
      "description": "GIVEN A real due fulcrum:cycle row, real lease columns, daily budget data, breaker state, and scheduler-worker process. WHEN Start the real scheduler-worker against Postgres, tick the due cycle, and read the persisted lease and stop-reason rows. THEN The thermal duty-cycle limit prevents sustained pegging while the loop still reports the limiter state.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-thermal-limit.test.ts -t \"AC-3\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-005-AC-3",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Disable the thermal limiter in the fixture and confirm the test fails because the host pegs or the limiter record disappears.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "due_cycle_with_limits",
            "action": {
              "actor": "platform_operator",
              "steps": [
                "Start the real scheduler-worker against Postgres, tick the due cycle, and read the persisted lease and stop-reason rows.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-thermal-limit.test.ts -t \"AC-3\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the run records `stop_reason:thermal_limit`",
                "1 captured assertion proves: launch cadence drops below the configured numeric ceiling",
                "1 captured assertion proves: the scheduler performs 0 unbounded retries"
              ],
              "must_not_observe": [
                "0 fake, empty, stubbed, or disconnected success artifacts",
                "the literal `status:success` without persisted causal evidence"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "The scheduler claims a real lease for `fulcrum:cycle` from Postgres and writes lease_owner, lease_token, and lease_expires_at before dispatch. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts -t \"AC-1\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "A daily budget cap or breaker trip stops new launches and records the explicit reason on mission_runs. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-budget-breaker.test.ts -t \"AC-2\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "The thermal duty-cycle limit prevents sustained pegging while the loop still reports the limiter state. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-thermal-limit.test.ts -t \"AC-3\"",
      "maps_to_ac": "AC-3"
    }
  ]
}
-->
</details>
