# FUL-INFRA-006 — Resume a partially completed cycle after Mastra and scheduler-worker restart
> Status: ✅ Completed
> Cycle: 1
> Commit: 14d342b12522dcbec5acf511943876e1c8e35499
> Reviewer: mastra-reviewer
> Completed: 2026-09-05T06:14:36Z

> **Sprint:** [sprint-02-wake-to-a-resilient-evidence-brief](./SPRINT.md) · **Wave:** D
> **Assignee:** devops-engineer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 3 · **Type:** INFRA
> **Proposed by:** devops-engineer
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Resume a partially run cycle after service restart without duplicate commits or hidden lease loss.

## Why

Resume a partially run cycle after service restart without duplicate commits or hidden lease loss.

## How to verify

Primary acceptance criterion **AC-1** runs against real services:

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t "AC-1"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/src/mission/runtime.ts
- packages/platform/src/queue/scheduler-worker.ts
- packages/platform/tests/integration/fulcrum-restart-recovery.test.ts
- packages/platform/tests/integration/mission-engine-red.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-INFRA-006 - Resume a partially completed cycle after Mastra and scheduler-worker restart
================================================================================

TASK_TYPE:  INFRA
STATUS:     Backlog
PRIORITY:   P0
POINTS:     3
AGENT:      implementer=devops-engineer | reviewer=mastra-reviewer
SPRINT:     sprint-02-wake-to-a-resilient-evidence-brief (wave D)
PROPOSED_BY:devops-engineer
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t "AC-1"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/mission/runtime.ts packages/platform/src/queue/scheduler-worker.ts packages/platform/tests/integration/fulcrum-restart-recovery.test.ts packages/platform/tests/integration/mission-engine-red.test.ts

PROGRESS: 0/2 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Resume a partially run cycle after service restart without duplicate commits or hidden lease loss.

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

- [x] AC-1 (PRIMARY): A cycle resumes cleanly after a real Mastra plus scheduler-worker restart, with only the in-flight lease potentially lost.
- [x] AC-2: An expired lease is reclaimable after restart but a live lease is never stolen.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- On restart, reload lease state from Postgres and resume only the in-flight work item.
- When a lease is expired, allow reclamation; when it is live, do not steal it.
- Preserve run identity and idempotency across the restart boundary.
- Record the recovery outcome on the mission run so the replay is auditable.

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------

depends_on: FUL-INFRA-005
blocks: FUL-INFRA-009
touches_capabilities: CAP-COMMIT-01
prd_requirements: UC-CYC-06, T-CYC-025, CAP-COMMIT-01

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: A cycle resumes cleanly after a real Mastra plus scheduler-worker restart, with only the in-flight lease potentially lost. [PRIMARY]
  GIVEN: Real Mastra and scheduler launchd services with one in-flight Postgres-backed fulcrum:cycle lease.
  WHEN:  Kickstart the real Mastra and scheduler launchd services during an in-flight cycle, then query recovery and commit rows.
  THEN:  the restarted worker reloads the same 1 run id; exactly 1 final commit exists; the recovery event contains `source:postgres`

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-restart-recovery.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t "AC-1"
  NEGATIVE_CONTROL:     Restart the worker without killing the live lease holder; the active lease must remain owned by the original process until expiry.
  EVIDENCE:             Postgres lease rows plus the unique mission_runs idempotency record.

AC-2: An expired lease is reclaimable after restart but a live lease is never stolen.
  GIVEN: Real Mastra and scheduler launchd services with one in-flight Postgres-backed fulcrum:cycle lease.
  WHEN:  Kickstart the real Mastra and scheduler launchd services during an in-flight cycle, then query recovery and commit rows.
  THEN:  an expired lease gets exactly 1 replacement token; a live lease keeps its original `lease_owner`; 0 live leases are stolen before expiry

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-restart-recovery.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t "AC-2"
  NEGATIVE_CONTROL:     Shorten the live lease TTL only in the process and not in Postgres; the recovery path must still respect the database row.
  EVIDENCE:             lease_owner, lease_token, and lease_expires_at before and after restart.

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/mission/runtime.ts
- packages/platform/src/queue/scheduler-worker.ts
- packages/platform/tests/integration/fulcrum-restart-recovery.test.ts
- packages/platform/tests/integration/mission-engine-red.test.ts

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
2. 10-e2e-testing-criteria.md#uc-cyc-06
3. 09-technical-requirements/08-capability-chains.md#cap-commit-01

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
  "task_id": "FUL-INFRA-006",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "inflight_restart": {
      "description": "Real Mastra and scheduler launchd services with one in-flight Postgres-backed fulcrum:cycle lease.",
      "seed_method": "cli",
      "records": [
        "1 in-flight run id",
        "1 live lease token",
        "1 idempotency key"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN Real Mastra and scheduler launchd services with one in-flight Postgres-backed fulcrum:cycle lease. WHEN Kickstart the real Mastra and scheduler launchd services during an in-flight cycle, then query recovery and commit rows. THEN A cycle resumes cleanly after a real Mastra plus scheduler-worker restart, with only the in-flight lease potentially lost.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t \"AC-1\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-006-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Restart the worker without killing the live lease holder; the active lease must remain owned by the original process until expiry.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "inflight_restart",
            "action": {
              "actor": "platform_operator",
              "steps": [
                "Kickstart the real Mastra and scheduler launchd services during an in-flight cycle, then query recovery and commit rows.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t \"AC-1\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the restarted worker reloads the same 1 run id",
                "1 captured assertion proves: exactly 1 final commit exists",
                "1 captured assertion proves: the recovery event contains `source:postgres`"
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
      "description": "GIVEN Real Mastra and scheduler launchd services with one in-flight Postgres-backed fulcrum:cycle lease. WHEN Kickstart the real Mastra and scheduler launchd services during an in-flight cycle, then query recovery and commit rows. THEN An expired lease is reclaimable after restart but a live lease is never stolen.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t \"AC-2\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-006-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Shorten the live lease TTL only in the process and not in Postgres; the recovery path must still respect the database row.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "inflight_restart",
            "action": {
              "actor": "platform_operator",
              "steps": [
                "Kickstart the real Mastra and scheduler launchd services during an in-flight cycle, then query recovery and commit rows.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t \"AC-2\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: an expired lease gets exactly 1 replacement token",
                "1 captured assertion proves: a live lease keeps its original `lease_owner`",
                "1 captured assertion proves: 0 live leases are stolen before expiry"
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
      "description": "A cycle resumes cleanly after a real Mastra plus scheduler-worker restart, with only the in-flight lease potentially lost. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t \"AC-1\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "An expired lease is reclaimable after restart but a live lease is never stolen. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t \"AC-2\"",
      "maps_to_ac": "AC-2"
    }
  ]
}
-->
</details>
