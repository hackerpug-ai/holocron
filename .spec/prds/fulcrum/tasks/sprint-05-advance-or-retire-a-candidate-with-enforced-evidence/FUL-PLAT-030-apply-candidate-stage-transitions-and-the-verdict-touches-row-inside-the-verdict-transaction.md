================================================================================
TASK: FUL-PLAT-030 - Apply candidate-stage transitions and the verdict touches row inside the verdict transaction
================================================================================

TASK_TYPE:  FEATURE
STATUS:     Backlog
PRIORITY:   P1
POINTS:     5   # Fibonacci story points — see Effort Sizing
AGENT:      implementer=mastra-implementer | reviewer=mastra-reviewer
PROPOSED-BY: mastra-planner
TDD_MODE:   red_first | RED_GREEN_REQUIRED: yes
SPRINT:     sprint-05-advance-or-retire-a-candidate-with-enforced-evidence
> Status: ⬜ Pending

--------------------------------------------------------------------------------
OUTCOME (1 sentence — observable success)
--------------------------------------------------------------------------------

Every accepted verdict on real Postgres transitions its candidate, writes exactly one touches row, and carries the resol

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- [MUST] RED first: extend the stage-machine test before reducer code
- [MUST] Fail closed on unresolvable runs
- [NEVER] Never fabricate a candidate to satisfy resolution
- [NEVER] Never write the touches row outside the verdict transaction
- [STRICTLY] Stage mapping: kill->killed, advance->developing (validated only via targetStatu

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1: GIVEN a run bound to a candidate via its latest belief_scores row [PRIMARY]
- [ ] AC-2: GIVEN a run with no candidate binding
- [ ] AC-3: GIVEN a replayed accepted verdict (same derived requestKey)
- [ ] AC-4: GIVEN an induced mid-transaction abort (HOLO_TEST_MISSION_VERDICT_CRASH_AT)
- [ ] All AC verifies pass + typecheck clean
- [ ] Only SCOPE.writeAllowed files modified (git diff --name-only)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: GIVEN a run bound to a candidate via its latest belief_score [PRIMARY]
  GIVEN a run bound to a candidate via its latest belief_scores row, WHEN an accepted verdict commits, THEN one transaction leaves the mission_verdicts row, 1 mission_events row (event_type 'verdict'), one touches row (touch_type...

  FLOW_REF:              FLOW-FULCRUM-VERDICT-STAGE-MACHINE
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-verdict-stage-machine.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-VERDICT-STAGE-MACHINE
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - the touches row is inserted outside the transaction (partial-commit stub)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <runA> kill --cite <beliefId> --json
            - holo fulcrum verdict <runB> advance --json
          MUST_OBSERVE:
            - touches row with touch_type='verdict' and source='kill' and ref_id=<candidateA>
            - candidates.stage = 'killed' for A and = 'developing' for B
            - mission_verdicts.payload_json key 'candidateId' matches the resolved candidates.id
          MUST_NOT_OBSERVE:
            - no touches row without its mission_verdicts row

AC-2: GIVEN a run with no candidate binding, WHEN a verdict is iss
  GIVEN a run with no candidate binding, WHEN a verdict is issued, THEN it fails closed printing the literal 'FULCRUM_CANDIDATE_UNRESOLVABLE' and writes no verdict, event, or touches row.

  FLOW_REF:              FLOW-FULCRUM-VERDICT-STAGE-MACHINE
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-verdict-stage-machine.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-VERDICT-STAGE-MACHINE
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - an unresolvable run silently no-ops (reducer skipped)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <unboundRunId> boost --json
          MUST_OBSERVE:
            - stdout contains 'FULCRUM_CANDIDATE_UNRESOLVABLE'
            - mission_verdicts count for the unbound run = 0
          MUST_NOT_OBSERVE:
            - no fabricated candidates row

AC-3: GIVEN a replayed accepted verdict (same derived requestKey),
  GIVEN a replayed accepted verdict (same derived requestKey), WHEN re-issued, THEN the persisted verdict returns with no second touches row and no second stage write.

  FLOW_REF:              FLOW-FULCRUM-VERDICT-STAGE-MACHINE
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-verdict-stage-machine.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-VERDICT-STAGE-MACHINE
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - replay duplicates the touches row (idempotency mocked)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <runB> advance --json (issued twice, identical body)
          MUST_OBSERVE:
            - touches count for the candidate = 1 after replay
            - stdout contains 'replay: true'
          MUST_NOT_OBSERVE:
            - no second mission_events row on replay

AC-4: GIVEN an induced mid-transaction abort (HOLO_TEST_MISSION_VE
  GIVEN an induced mid-transaction abort (HOLO_TEST_MISSION_VERDICT_CRASH_AT), WHEN the transaction rolls back, THEN zero partial state exists.

  FLOW_REF:              FLOW-FULCRUM-VERDICT-STAGE-MACHINE
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-verdict-stage-machine.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-VERDICT-STAGE-MACHINE
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - stage applies while the verdict insert rolls back (partial-commit stub)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - issue a verdict with HOLO_TEST_MISSION_VERDICT_CRASH_AT=after_violation_before_r
            - re-run without the env after the abort
          MUST_OBSERVE:
            - mission_verdicts count for the aborted requestKey = 0
            - candidates.stage stays 'contender' (seeded value)
          MUST_NOT_OBSERVE:
            - no orphan touches row

--------------------------------------------------------------------------------
TEST CRITERIA (boolean rows — machine rows in REQUIREMENT-CONTRACT below)
--------------------------------------------------------------------------------

- TC-1: Each accepted verdict persists verdict + event + touches row (touch_type='verdict', source=<kind>, ref_id=<candidateId>) and applies its sta
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE
- TC-2: A verdict on a candidate-unbound run fails closed with 'FULCRUM_CANDIDATE_UNRESOLVABLE' and writes nothing.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE
- TC-3: A replayed accepted verdict writes no second touches row and reports replay.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE
- TC-4: An aborted transaction leaves zero verdict/touches rows and unchanged stage.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/http/missions.ts (MODIFY)
- packages/platform/src/fulcrum/verdict-reducer.ts (NEW)
- tests/sprint-05/fulcrum-verdict-stage-machine.test.ts (MODIFY)
writeProhibited:
- packages/platform/src/cli/holo.ts — reason: boundary contract
- packages/platform/src/fulcrum/selector.ts — reason: boundary contract
- packages/platform/src/db/migrations/** — reason: boundary contract

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. [PRIMARY PATTERN] packages/platform/src/http/missions.ts L1058-1162 (the sql.begin block the reducer extends)
2. packages/platform/src/http/missions.ts L1202-1304 (recordMissionTouchFromHttp: mission_id resolution + touches
3. packages/platform/src/fulcrum/selector.ts L252-264 (loadBoostCounts consumed shape)

--------------------------------------------------------------------------------
CAPABILITY CHAIN
--------------------------------------------------------------------------------

touches_capabilities: ['CAP-GATE-01']
provides: The candidate-stage reducer: resolve runId->candidate via real ledger rows, carry the resolved candidate on the verdict payload, apply the stage trans
consumes: FUL-PLAT-029 CLI; candidates/belief_scores/touches schema (migration 0041); selector boost-count contract (tou
boundary_contracts: Verdict + event + touches + stage commit together or not at all; unresolvable runs fail closed with a literal error; candidates is not append-only (stage updates legal) while touches stays INSERT-only

--------------------------------------------------------------------------------
DESIGN
--------------------------------------------------------------------------------

- reference: .spec/prds/fulcrum/09-technical-requirements/04-api-design.md
- pattern: command module + thin nested dispatch (fulcrum-substrate-check.ts pattern)
- pattern_source: packages/platform/src/cli/commands/fulcrum-substrate-check.ts
- anti_pattern: no second client-side verdict/gate implementation
- interaction_notes: CLI wraps the inherited verdicts transaction; Postgres stays the enforcement point.

--------------------------------------------------------------------------------
VERIFICATION GATES
--------------------------------------------------------------------------------

- scenario_validation: validate_scenario.py over task scenarios exits 0
- red_evidence: the task's lane run_cmd fails at HEAD 49c389df (verdict/probe subcommands absent)

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

Depends on: FUL-PLAT-029, FUL-INFRA-014
Blocks:     FUL-PLAT-031, FUL-PLAT-033, FUL-PLAT-034, FUL-PLAT-035, FUL-PLAT-036

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

**Current state:** FUL-PLAT-029 CLI; candidates/belief_scores/touches schema (migration 0041); selector boost-count contract (tou
**Gap:** Make accepted verdicts move candidate stage and write the calibration/boost touches row in the same 

--------------------------------------------------------------------------------
BRIEF (specialist authoring intent — full fidelity)
--------------------------------------------------------------------------------



<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-030",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "applied_mission_with_scored_candidates": {
      "description": "Applied Fulcrum mission (holo fulcrum:mission-apply) with 2 candidates bound to completed runs via belief_scores rows, on the isol",
      "seed_method": "public_api",
      "records": "1 mission contract, 2 candidates (stages raw/contender), 2 completed mission_runs, 2 belief_scores (candidate->run_id)"
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN a run bound to a candidate via its latest belief_scores row, WHEN an accepted verdict commits, THEN one transaction leaves the mission_verdicts row, 1 mission_events row (event_type 'verdict'), one touches row (touch_type...",
      "flow_ref": "FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "test_file": "tests/sprint-05/fulcrum-verdict-stage-machine.test.ts",
      "test_function": "FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the touches row is inserted outside the transaction (partial-commit stub)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "applied_mission_with_scored_candidates",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum verdict <runA> kill --cite <beliefId> --json",
                "holo fulcrum verdict <runB> advance --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "touches row with touch_type='verdict' and source='kill' and ref_id=<candidateA>",
                "candidates.stage = 'killed' for A and = 'developing' for B",
                "mission_verdicts.payload_json key 'candidateId' matches the resolved candidates.id"
              ],
              "must_not_observe": [
                "no touches row without its mission_verdicts row"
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
      "description": "GIVEN a run with no candidate binding, WHEN a verdict is issued, THEN it fails closed printing the literal 'FULCRUM_CANDIDATE_UNRESOLVABLE' and writes no verdict, event, or touches row.",
      "flow_ref": "FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "test_file": "tests/sprint-05/fulcrum-verdict-stage-machine.test.ts",
      "test_function": "FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "an unresolvable run silently no-ops (reducer skipped)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "applied_mission_with_scored_candidates",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum verdict <unboundRunId> boost --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "stdout contains 'FULCRUM_CANDIDATE_UNRESOLVABLE'",
                "mission_verdicts count for the unbound run = 0"
              ],
              "must_not_observe": [
                "no fabricated candidates row"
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
      "description": "GIVEN a replayed accepted verdict (same derived requestKey), WHEN re-issued, THEN the persisted verdict returns with no second touches row and no second stage write.",
      "flow_ref": "FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "test_file": "tests/sprint-05/fulcrum-verdict-stage-machine.test.ts",
      "test_function": "FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "replay duplicates the touches row (idempotency mocked)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "applied_mission_with_scored_candidates",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum verdict <runB> advance --json (issued twice, identical body)"
              ]
            },
            "end_state": {
              "must_observe": [
                "touches count for the candidate = 1 after replay",
                "stdout contains 'replay: true'"
              ],
              "must_not_observe": [
                "no second mission_events row on replay"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN an induced mid-transaction abort (HOLO_TEST_MISSION_VERDICT_CRASH_AT), WHEN the transaction rolls back, THEN zero partial state exists.",
      "flow_ref": "FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "test_file": "tests/sprint-05/fulcrum-verdict-stage-machine.test.ts",
      "test_function": "FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "stage applies while the verdict insert rolls back (partial-commit stub)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "applied_mission_with_scored_candidates",
            "action": {
              "actor": "operator",
              "steps": [
                "issue a verdict with HOLO_TEST_MISSION_VERDICT_CRASH_AT=after_violation_before_r",
                "re-run without the env after the abort"
              ]
            },
            "end_state": {
              "must_observe": [
                "mission_verdicts count for the aborted requestKey = 0",
                "candidates.stage stays 'contender' (seeded value)"
              ],
              "must_not_observe": [
                "no orphan touches row"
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
      "description": "Each accepted verdict persists verdict + event + touches row (touch_type='verdict', source=<kind>, ref_id=<candidateId>) and applies its sta",
      "maps_to_ac": "AC-1",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "A verdict on a candidate-unbound run fails closed with 'FULCRUM_CANDIDATE_UNRESOLVABLE' and writes nothing.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "A replayed accepted verdict writes no second touches row and reports replay.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "An aborted transaction leaves zero verdict/touches rows and unchanged stage.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    }
  ]
}
-->
