# FUL-INFRA-007 — Make degraded dispatch per role and forbid silent substitution or implicit cloud fallback
> Status: ✅ Completed
> Cycle: 1
> Commit: 92adafcb (landed merge; original branch sha 9a9f2391 recorded for lineage)
> Reviewer: mastra-reviewer
> Completed: 2026-09-05T06:26:22Z

> **Sprint:** [sprint-02-wake-to-a-resilient-evidence-brief](./SPRINT.md) · **Wave:** D
> **Assignee:** devops-engineer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 5 · **Type:** INFRA
> **Proposed by:** devops-engineer
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

When a role loses a backend, degrade that role only, never silently substitute or fall back to cloud.

## Why

When a role loses a backend, degrade that role only, never silently substitute or fall back to cloud.

## How to verify

Primary acceptance criterion **AC-1** runs against real services:

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-transition.test.ts -t "AC-1"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/src/inference/degraded-mode-controller.ts
- packages/platform/src/inference/resolve-model.ts
- packages/platform/src/inference/telemetry.ts
- packages/platform/tests/integration/service/infer-degraded-transition.test.ts
- packages/platform/tests/integration/service/infer-degraded-resume.test.ts
- packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-INFRA-007 - Make degraded dispatch per role and forbid silent substitution or implicit cloud fallback
================================================================================

TASK_TYPE:  INFRA
STATUS:     Backlog
PRIORITY:   P0
POINTS:     5
AGENT:      implementer=devops-engineer | reviewer=mastra-reviewer
SPRINT:     sprint-02-wake-to-a-resilient-evidence-brief (wave D)
PROPOSED_BY:devops-engineer
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-transition.test.ts -t "AC-1"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/inference/degraded-mode-controller.ts packages/platform/src/inference/resolve-model.ts packages/platform/src/inference/telemetry.ts packages/platform/tests/integration/service/infer-degraded-transition.test.ts packages/platform/tests/integration/service/infer-degraded-resume.test.ts packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts

PROGRESS: 0/3 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

When a role loses a backend, degrade that role only, never silently substitute or fall back to cloud.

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

- [x] AC-1 (PRIMARY): A one-mini outage keeps cycles running on the surviving mini, and the requested role name never changes silently.
- [x] AC-2: A two-mini outage with cloud fallback off enters a reduced or skipped mode and never contacts cloud.
- [x] AC-3: Per-role availability and the resolved backend identity are recorded for the loop-health surface.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- Read x-litellm-model-api-base and x-litellm-model-id, then cross-check GET /model/info for resolved identity.
- Preserve a fixed requested role vocabulary across outage and recovery paths.
- Emit a reduced-mode state with an explicit reason when no backend is reachable.
- Allow cloud fallback only when the operator has explicitly enabled it.

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------

depends_on: FUL-INFRA-005
blocks: FUL-PLAT-015, FUL-PLAT-016, FUL-INFRA-009
touches_capabilities: CAP-INFER-01
prd_requirements: UC-LIS-04, UC-LIS-05, T-LIS-015, T-LIS-016, T-LIS-017, T-LIS-019, T-LIS-020, T-LIS-021, T-LIS-022, T-LIS-023, T-LIS-025, T-LIS-026, CAP-INFER-01

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: A one-mini outage keeps cycles running on the surviving mini, and the requested role name never changes silently. [PRIMARY]
  GIVEN: Both real inference nodes are driven through their own SSH process entrypoints, with router headers and model-info snapshots captured before degradation.
  WHEN:  Drive both real nodes through their own SSH stop/restore entrypoints, run the real inference path, and inspect router-truthful telemetry.
  THEN:  one stopped node yields exactly 1 surviving backend; the requested role string is unchanged; router headers name `inference1` or `inference2`

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + both real inference nodes
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/service/infer-degraded-transition.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-transition.test.ts -t "AC-1"
  NEGATIVE_CONTROL:     If the code changes the requested role name on retry, the test must fail.
  EVIDENCE:             Captured headers, resolved model info, and the degraded-state artifact.

AC-2: A two-mini outage with cloud fallback off enters a reduced or skipped mode and never contacts cloud.
  GIVEN: Both real inference nodes are driven through their own SSH process entrypoints, with router headers and model-info snapshots captured before degradation.
  WHEN:  Drive both real nodes through their own SSH stop/restore entrypoints, run the real inference path, and inspect router-truthful telemetry.
  THEN:  two stopped nodes yield `mode:reduced` or `mode:skipped`; the state contains `Cloud fallback: disabled`; the network capture contains 0 cloud requests

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + both real inference nodes
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/service/infer-degraded-transition.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts -t "AC-2"
  NEGATIVE_CONTROL:     Re-enable cloud fallback in the fixture; the no-cloud assertion must no longer hold.
  EVIDENCE:             Network capture, degraded-mode state, and the persisted reason row.

AC-3: Per-role availability and the resolved backend identity are recorded for the loop-health surface.
  GIVEN: Both real inference nodes are driven through their own SSH process entrypoints, with router headers and model-info snapshots captured before degradation.
  WHEN:  Drive both real nodes through their own SSH stop/restore entrypoints, run the real inference path, and inspect router-truthful telemetry.
  THEN:  each requested role has 1 availability value; each served stage stores `x-litellm-model-api-base`; body model fields provide 0 identity attestations

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + both real inference nodes
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/service/infer-degraded-transition.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-resume.test.ts -t "AC-3"
  NEGATIVE_CONTROL:     Swap in a fake header or body-only identity source; the test must reject it.
  EVIDENCE:             Telemetry rows plus the loop-health artifact that reads them.

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/inference/degraded-mode-controller.ts
- packages/platform/src/inference/resolve-model.ts
- packages/platform/src/inference/telemetry.ts
- packages/platform/tests/integration/service/infer-degraded-transition.test.ts
- packages/platform/tests/integration/service/infer-degraded-resume.test.ts
- packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts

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
2. 04-uc-lis.md#uc-lis-05
3. 10-e2e-testing-criteria.md#uc-lis-04
4. 10-e2e-testing-criteria.md#uc-lis-05
5. 09-technical-requirements/08-capability-chains.md#cap-infer-01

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
  "task_id": "FUL-INFRA-007",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "real_fleet_degradation": {
      "description": "Both real inference nodes are driven through their own SSH process entrypoints, with router headers and model-info snapshots captured before degradation.",
      "seed_method": "recorded_external",
      "records": [
        "inference1 real oMLX process",
        "inference2 real oMLX process",
        "cloud fallback disabled",
        "fixed requested role vocabulary"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN Both real inference nodes are driven through their own SSH process entrypoints, with router headers and model-info snapshots captured before degradation. WHEN Drive both real nodes through their own SSH stop/restore entrypoints, run the real inference path, and inspect router-truthful telemetry. THEN A one-mini outage keeps cycles running on the surviving mini, and the requested role name never changes silently.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-transition.test.ts -t \"AC-1\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-007-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "multi-node",
        "verification_service": "real Holo platform, real Postgres, real router, and both real inference nodes",
        "negative_control": {
          "would_fail_if": [
            "If the code changes the requested role name on retry, the test must fail.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_fleet_degradation",
            "action": {
              "actor": "platform_operator",
              "steps": [
                "Drive both real nodes through their own SSH stop/restore entrypoints, run the real inference path, and inspect router-truthful telemetry.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-transition.test.ts -t \"AC-1\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: one stopped node yields exactly 1 surviving backend",
                "1 captured assertion proves: the requested role string is unchanged",
                "1 captured assertion proves: router headers name `inference1` or `inference2`"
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
      "description": "GIVEN Both real inference nodes are driven through their own SSH process entrypoints, with router headers and model-info snapshots captured before degradation. WHEN Drive both real nodes through their own SSH stop/restore entrypoints, run the real inference path, and inspect router-truthful telemetry. THEN A two-mini outage with cloud fallback off enters a reduced or skipped mode and never contacts cloud.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts -t \"AC-2\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-007-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "multi-node",
        "verification_service": "real Holo platform, real Postgres, real router, and both real inference nodes",
        "negative_control": {
          "would_fail_if": [
            "Re-enable cloud fallback in the fixture; the no-cloud assertion must no longer hold.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_fleet_degradation",
            "action": {
              "actor": "platform_operator",
              "steps": [
                "Drive both real nodes through their own SSH stop/restore entrypoints, run the real inference path, and inspect router-truthful telemetry.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts -t \"AC-2\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: two stopped nodes yield `mode:reduced` or `mode:skipped`",
                "1 captured assertion proves: the state contains `Cloud fallback: disabled`",
                "1 captured assertion proves: the network capture contains 0 cloud requests"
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
      "description": "GIVEN Both real inference nodes are driven through their own SSH process entrypoints, with router headers and model-info snapshots captured before degradation. WHEN Drive both real nodes through their own SSH stop/restore entrypoints, run the real inference path, and inspect router-truthful telemetry. THEN Per-role availability and the resolved backend identity are recorded for the loop-health surface.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-resume.test.ts -t \"AC-3\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-007-AC-3",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "multi-node",
        "verification_service": "real Holo platform, real Postgres, real router, and both real inference nodes",
        "negative_control": {
          "would_fail_if": [
            "Swap in a fake header or body-only identity source; the test must reject it.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "real_fleet_degradation",
            "action": {
              "actor": "platform_operator",
              "steps": [
                "Drive both real nodes through their own SSH stop/restore entrypoints, run the real inference path, and inspect router-truthful telemetry.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-resume.test.ts -t \"AC-3\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: each requested role has 1 availability value",
                "1 captured assertion proves: each served stage stores `x-litellm-model-api-base`",
                "1 captured assertion proves: body model fields provide 0 identity attestations"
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
      "description": "A one-mini outage keeps cycles running on the surviving mini, and the requested role name never changes silently. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-transition.test.ts -t \"AC-1\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "A two-mini outage with cloud fallback off enters a reduced or skipped mode and never contacts cloud. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts -t \"AC-2\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Per-role availability and the resolved backend identity are recorded for the loop-health surface. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-resume.test.ts -t \"AC-3\"",
      "maps_to_ac": "AC-3"
    }
  ]
}
-->
</details>
