# FUL-INFRA-009 — Prove live oMLX stop-and-restore playback with exact preflight, ownership, and fail-closed evidence
> Status: ✅ Completed
> Cycle: 1
> Commit: 84a88104
> Reviewer: mastra-reviewer
> Completed: 2026-09-05T08:20:05Z

> **Sprint:** [sprint-02-wake-to-a-resilient-evidence-brief](./SPRINT.md) · **Wave:** G
> **Assignee:** devops-engineer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 2 · **Type:** INFRA
> **Proposed by:** devops-engineer
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Record a real stop-and-restore playback for oMLX and prove the evidence artifact is based on actual process state.

## Why

Record a real stop-and-restore playback for oMLX and prove the evidence artifact is based on actual process state.

## How to verify

Primary acceptance criterion **AC-1** runs against real services:

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-playback.test.ts -t "AC-1"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/tests/integration/service/infer-degraded-playback.test.ts
- packages/platform/tests/integration/service/infer-network-capture.ts
- packages/platform/tests/integration/mission-red.helpers.ts
- packages/platform/tests/integration/fulcrum-live-playback.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-INFRA-009 - Prove live oMLX stop-and-restore playback with exact preflight, ownership, and fail-closed evidence
================================================================================

TASK_TYPE:  INFRA
STATUS:     Backlog
PRIORITY:   P0
POINTS:     2
AGENT:      implementer=devops-engineer | reviewer=mastra-reviewer
SPRINT:     sprint-02-wake-to-a-resilient-evidence-brief (wave G)
PROPOSED_BY:devops-engineer
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-playback.test.ts -t "AC-1"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/service/infer-degraded-playback.test.ts packages/platform/tests/integration/service/infer-network-capture.ts packages/platform/tests/integration/mission-red.helpers.ts packages/platform/tests/integration/fulcrum-live-playback.test.ts

PROGRESS: 0/2 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Record a real stop-and-restore playback for oMLX and prove the evidence artifact is based on actual process state.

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

- [x] AC-1 (PRIMARY): The playback artifact records the exact preflight, owner PID, stop command, restore command, and post-restore health.
- [x] AC-2: The harness fails closed if stop or restore cannot be proven from real state.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- Capture the preflight state, the owning PID, the stop command, the restore command, and the post-restore health evidence.
- Use only the real inference mini processes and the live scheduler logs.
- Persist the playback evidence so a later reviewer can replay the exact sequence.
- Reject the run if any step is missing or ambiguous.

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------

depends_on: FUL-INFRA-006, FUL-INFRA-007, FUL-PLAT-015, FUL-PLAT-016
blocks: None
touches_capabilities: CAP-INFER-01, CAP-PUBLISH-01
prd_requirements: UC-LIS-04, UC-CYC-06, T-LIS-015, T-LIS-019, T-LIS-020, T-CYC-025, CAP-INFER-01, CAP-PUBLISH-01

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: The playback artifact records the exact preflight, owner PID, stop command, restore command, and post-restore health. [PRIMARY]
  GIVEN: Both real inference nodes are driven from their own SSH entrypoints; one scoped oMLX process is stopped and restored while ownership evidence is captured.
  WHEN:  Drive both real nodes through their own SSH entrypoints, stop and restore the scoped oMLX process, and capture process plus health evidence.
  THEN:  the artifact contains 2 node preflight snapshots; the stopped service records 1 owner PID; the restore probe returns `healthy:true`

  TEST_TIER:            e2e
  VERIFICATION_SERVICE: real platform + real Postgres + both real inference nodes
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/service/infer-degraded-playback.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-playback.test.ts -t "AC-1"
  NEGATIVE_CONTROL:     Replace the real stop with a fake no-op; the evidence assertion must fail.
  EVIDENCE:             The persisted playback artifact and the live process log on the scoped mini.

AC-2: The harness fails closed if stop or restore cannot be proven from real state.
  GIVEN: Both real inference nodes are driven from their own SSH entrypoints; one scoped oMLX process is stopped and restored while ownership evidence is captured.
  WHEN:  Drive both real nodes through their own SSH entrypoints, stop and restore the scoped oMLX process, and capture process plus health evidence.
  THEN:  an omitted stop or restore yields `playback_status:failed`; the harness records 0 green results on ambiguous ownership; the final evidence contains 1 explicit fail-closed reason

  TEST_TIER:            e2e
  VERIFICATION_SERVICE: real platform + real Postgres + both real inference nodes
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/service/infer-degraded-playback.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-playback.test.ts -t "AC-2"
  NEGATIVE_CONTROL:     Delete the restore step from the fixture; the harness must refuse to pass.
  EVIDENCE:             The fail-closed error plus the incomplete playback record.

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/tests/integration/service/infer-degraded-playback.test.ts
- packages/platform/tests/integration/service/infer-network-capture.ts
- packages/platform/tests/integration/mission-red.helpers.ts
- packages/platform/tests/integration/fulcrum-live-playback.test.ts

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

1. 04-uc-lis.md#uc-lis-04
2. 05-uc-cyc.md#uc-cyc-06
3. 10-e2e-testing-criteria.md#uc-lis-04
4. 10-e2e-testing-criteria.md#uc-cyc-06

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
  "task_id": "FUL-INFRA-009",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "scoped_omlx_playback": {
      "description": "Both real inference nodes are driven from their own SSH entrypoints; one scoped oMLX process is stopped and restored while ownership evidence is captured.",
      "seed_method": "cli",
      "records": [
        "2 real node preflight snapshots",
        "1 scoped owner PID",
        "1 stop command",
        "1 restore command"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN Both real inference nodes are driven from their own SSH entrypoints; one scoped oMLX process is stopped and restored while ownership evidence is captured. WHEN Drive both real nodes through their own SSH entrypoints, stop and restore the scoped oMLX process, and capture process plus health evidence. THEN The playback artifact records the exact preflight, owner PID, stop command, restore command, and post-restore health.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-playback.test.ts -t \"AC-1\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-009-AC-1",
        "primary": true,
        "test_tier": "e2e",
        "tier": "visible",
        "topology": "multi-node",
        "verification_service": "real Holo platform, real Postgres, real router, and both real inference nodes",
        "negative_control": {
          "would_fail_if": [
            "Replace the real stop with a fake no-op; the evidence assertion must fail.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "scoped_omlx_playback",
            "action": {
              "actor": "platform_operator",
              "steps": [
                "Drive both real nodes through their own SSH entrypoints, stop and restore the scoped oMLX process, and capture process plus health evidence.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-playback.test.ts -t \"AC-1\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the artifact contains 2 node preflight snapshots",
                "1 captured assertion proves: the stopped service records 1 owner PID",
                "1 captured assertion proves: the restore probe returns `healthy:true`"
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
      "description": "GIVEN Both real inference nodes are driven from their own SSH entrypoints; one scoped oMLX process is stopped and restored while ownership evidence is captured. WHEN Drive both real nodes through their own SSH entrypoints, stop and restore the scoped oMLX process, and capture process plus health evidence. THEN The harness fails closed if stop or restore cannot be proven from real state.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-playback.test.ts -t \"AC-2\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-009-AC-2",
        "primary": false,
        "test_tier": "e2e",
        "tier": "visible",
        "topology": "multi-node",
        "verification_service": "real Holo platform, real Postgres, real router, and both real inference nodes",
        "negative_control": {
          "would_fail_if": [
            "Delete the restore step from the fixture; the harness must refuse to pass.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "scoped_omlx_playback",
            "action": {
              "actor": "platform_operator",
              "steps": [
                "Drive both real nodes through their own SSH entrypoints, stop and restore the scoped oMLX process, and capture process plus health evidence.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-playback.test.ts -t \"AC-2\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: an omitted stop or restore yields `playback_status:failed`",
                "1 captured assertion proves: the harness records 0 green results on ambiguous ownership",
                "1 captured assertion proves: the final evidence contains 1 explicit fail-closed reason"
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
      "description": "The playback artifact records the exact preflight, owner PID, stop command, restore command, and post-restore health. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-playback.test.ts -t \"AC-1\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "The harness fails closed if stop or restore cannot be proven from real state. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-playback.test.ts -t \"AC-2\"",
      "maps_to_ac": "AC-2"
    }
  ]
}
-->
</details>
