================================================================================
TASK: FUL-PLAT-034 - Record reality probes and gate advance->validated on a probes row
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

Validation without this candidate's probes row is impossible at the data layer; a recorded probe via the CLI unlocks it;

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- [MUST] RED first: probe lane test fails until route+CLI+gate land
- [MUST] Operator types the observed result — no tooling
- [NEVER] Never fabricate or auto-generate probe results
- [NEVER] Never gate validation on a mission-wide probe
- [STRICTLY] Probes are append-only with requestKey replay

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1: GIVEN a candidate-bound run with 0 probes rows [PRIMARY]
- [ ] AC-2: GIVEN the same candidate
- [ ] AC-3: GIVEN a probes row for a DIFFERENT candidate of the same mission
- [ ] AC-4: GIVEN the probes route
- [ ] All AC verifies pass + typecheck clean
- [ ] Only SCOPE.writeAllowed files modified (git diff --name-only)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: GIVEN a candidate-bound run with 0 probes rows, WHEN `holo f [PRIMARY]
  GIVEN a candidate-bound run with 0 probes rows, WHEN `holo fulcrum verdict <runId> advance --target-status validated --json` is issued, THEN the CLI prints the literal 'PROBE_REQUIRED_FOR_VALIDATED', exits 1, 0 mission_verdicts...

  FLOW_REF:              FLOW-FULCRUM-PROBE-GATED-VALIDATION
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-probe-gated-validation.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-PROBE-GATED-VALIDATION
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - validation gated on the stage-run check alone (probe gate omitted)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: unvalidated_candidate_run
          ACTION (operator):
            - holo fulcrum verdict <runId> advance --target-status validated --json
          MUST_OBSERVE:
            - stdout contains 'PROBE_REQUIRED_FOR_VALIDATED'
            - mission_verdicts count for the requestKey = 0
            - candidates.stage stays 'contender' (seeded value)
          MUST_NOT_OBSERVE:
            - no touches row for the rejected validation

AC-2: GIVEN the same candidate, WHEN `holo fulcrum probe <candidat
  GIVEN the same candidate, WHEN `holo fulcrum probe <candidateId> --kind smoke_test --result 'scaffold builds and serves /health 200' --json` records a real probe and the same verdict is re-issued, THEN 1 probes row exists (kind...

  FLOW_REF:              FLOW-FULCRUM-PROBE-GATED-VALIDATION
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-probe-gated-validation.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-PROBE-GATED-VALIDATION
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - the probe CLI fabricates a passing result without operator input (hardcoded result)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: unvalidated_candidate_run
          ACTION (operator):
            - holo fulcrum probe <candidateId> --kind smoke_test --result 'scaffold builds and
            - holo fulcrum verdict <runId> advance --target-status validated --json
          MUST_OBSERVE:
            - probes count for the candidate = 1 with kind='smoke_test' and recordedBy set
            - the verdict stdout contains 'verdict accepted'
            - candidates.stage = 'validated'
          MUST_NOT_OBSERVE:
            - no second probes row on verdict replay

AC-3: GIVEN a probes row for a DIFFERENT candidate of the same mis
  GIVEN a probes row for a DIFFERENT candidate of the same mission, WHEN this candidate's validation verdict is issued, THEN it is still rejected with the literal code.

  FLOW_REF:              FLOW-FULCRUM-PROBE-GATED-VALIDATION
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-probe-gated-validation.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-PROBE-GATED-VALIDATION
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - any mission-wide probes row unlocks every candidate (candidate scoping omitted)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum probe <candidateB> --kind calls --result '3 intro calls logged' --j
            - holo fulcrum verdict <runA> advance --target-status validated --json
          MUST_OBSERVE:
            - stdout for runA contains 'PROBE_REQUIRED_FOR_VALIDATED'
            - probes count for candidateA = 0
          MUST_NOT_OBSERVE:
            - no cross-candidate unlock

AC-4: GIVEN the probes route, WHEN a probe POST replays with the s
  GIVEN the probes route, WHEN a probe POST replays with the same requestKey or carries kind=pilot_survey, THEN the replay returns the persisted row (no second row) and the off-enum kind is rejected 422 with no row.

  FLOW_REF:              FLOW-FULCRUM-PROBE-GATED-VALIDATION
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-probe-gated-validation.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-PROBE-GATED-VALIDATION
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - probe replays duplicate rows (replay stubbed)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: unvalidated_candidate_run
          ACTION (operator):
            - holo fulcrum probe <candidateId> --kind calls --result 'replay' --json (same req
            - POST an off-enum kind=pilot_survey body
          MUST_OBSERVE:
            - probes count after replay = 1
            - the off-enum POST returns 422
          MUST_NOT_OBSERVE:
            - no second probes row on identical replay

--------------------------------------------------------------------------------
TEST CRITERIA (boolean rows — machine rows in REQUIREMENT-CONTRACT below)
--------------------------------------------------------------------------------

- TC-1: advance->validated without a probes row prints 'PROBE_REQUIRED_FOR_VALIDATED', exits nonzero, and changes nothing.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION
- TC-2: A real `holo fulcrum probe` recording unlocks the same validation verdict, which sets stage 'validated'.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION
- TC-3: A probes row for a different candidate does not unlock this candidate's validation.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION
- TC-4: Probe requestKey replay collapses to one row and an off-enum kind is rejected 422.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- MODIFY packages/platform/src/http/hono-app.ts (probes route next to touches)
- MODIFY packages/platform/src/http/missions.ts (recordMissionProbeFromHttp)
- packages/platform/src/cli/commands/fulcrum-probe.ts (NEW)
- MODIFY packages/platform/src/cli/holo.ts (probe subcommand + help)
- NEW packages/platform/src/db/migrations/0049_fulcrum_probe_gated_validation.sql (next free number, after FUL-PLAT-033's migration)
- MODIFY .spec/e2e-policy/fulcrum-surface.json (probe surface + probes product target)
- tests/sprint-05/fulcrum-probe-gated-validation.test.ts (NEW)
writeProhibited:
- packages/platform/src/fulcrum/selector.ts — reason: boundary contract
- packages/platform/src/fulcrum/brief-renderer.ts — reason: boundary contract

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. [PRIMARY PATTERN] packages/platform/src/db/migrations/0025_deterministic_human_gate.sql L35-47 (the advance->v
2. packages/platform/src/http/missions.ts L1202-1304 (route posture recordMissionProbeFromHttp mirrors)
3. packages/platform/src/http/hono-app.ts L1230 (touches route — probes lands beside it)

--------------------------------------------------------------------------------
CAPABILITY CHAIN
--------------------------------------------------------------------------------

touches_capabilities: ['CAP-GATE-01']
provides: POST /api/missions/:id/probes (append-only probes row, requestKey replay, candidate-vs-mission validation, kind enum), the `holo fulcrum probe` CLI ve
consumes: probes table (migration 0041, INSERT-only, kind CHECK); enforce_mission_human_gate family (0025/0027); FUL-PLA
boundary_contracts: Recording is in scope; probe tooling is NOT; the inherited research.plan@1 check is preserved or explicitly reconciled in the task file — the probes row is the hard requirement yielding the literal PR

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

Depends on: FUL-PLAT-029, FUL-PLAT-030, FUL-PLAT-033
Blocks:     FUL-PLAT-035, FUL-PLAT-036

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

**Current state:** probes table (migration 0041, INSERT-only, kind CHECK); enforce_mission_human_gate family (0025/0027); FUL-PLA
**Gap:** Make reality-probe recording a first-class operator action and the Postgres-enforced precondition fo

--------------------------------------------------------------------------------
BRIEF (specialist authoring intent — full fidelity)
--------------------------------------------------------------------------------



<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-034",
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
    },
    "unvalidated_candidate_run": {
      "description": "FX1 scoped to one candidate-bound run with zero probes rows.",
      "seed_method": "public_api",
      "records": "FX1 records + 0 probes rows for the target candidate"
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN a candidate-bound run with 0 probes rows, WHEN `holo fulcrum verdict <runId> advance --target-status validated --json` is issued, THEN the CLI prints the literal 'PROBE_REQUIRED_FOR_VALIDATED', exits 1, 0 mission_verdicts...",
      "flow_ref": "FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "test_file": "tests/sprint-05/fulcrum-probe-gated-validation.test.ts",
      "test_function": "FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "validation gated on the stage-run check alone (probe gate omitted)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "unvalidated_candidate_run",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum verdict <runId> advance --target-status validated --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "stdout contains 'PROBE_REQUIRED_FOR_VALIDATED'",
                "mission_verdicts count for the requestKey = 0",
                "candidates.stage stays 'contender' (seeded value)"
              ],
              "must_not_observe": [
                "no touches row for the rejected validation"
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
      "description": "GIVEN the same candidate, WHEN `holo fulcrum probe <candidateId> --kind smoke_test --result 'scaffold builds and serves /health 200' --json` records a real probe and the same verdict is re-issued, THEN 1 probes row exists (kind...",
      "flow_ref": "FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "test_file": "tests/sprint-05/fulcrum-probe-gated-validation.test.ts",
      "test_function": "FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the probe CLI fabricates a passing result without operator input (hardcoded result)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "unvalidated_candidate_run",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum probe <candidateId> --kind smoke_test --result 'scaffold builds and",
                "holo fulcrum verdict <runId> advance --target-status validated --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "probes count for the candidate = 1 with kind='smoke_test' and recordedBy set",
                "the verdict stdout contains 'verdict accepted'",
                "candidates.stage = 'validated'"
              ],
              "must_not_observe": [
                "no second probes row on verdict replay"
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
      "description": "GIVEN a probes row for a DIFFERENT candidate of the same mission, WHEN this candidate's validation verdict is issued, THEN it is still rejected with the literal code.",
      "flow_ref": "FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "test_file": "tests/sprint-05/fulcrum-probe-gated-validation.test.ts",
      "test_function": "FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "any mission-wide probes row unlocks every candidate (candidate scoping omitted)"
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
                "holo fulcrum probe <candidateB> --kind calls --result '3 intro calls logged' --j",
                "holo fulcrum verdict <runA> advance --target-status validated --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "stdout for runA contains 'PROBE_REQUIRED_FOR_VALIDATED'",
                "probes count for candidateA = 0"
              ],
              "must_not_observe": [
                "no cross-candidate unlock"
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
      "description": "GIVEN the probes route, WHEN a probe POST replays with the same requestKey or carries kind=pilot_survey, THEN the replay returns the persisted row (no second row) and the off-enum kind is rejected 422 with no row.",
      "flow_ref": "FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "test_file": "tests/sprint-05/fulcrum-probe-gated-validation.test.ts",
      "test_function": "FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "probe replays duplicate rows (replay stubbed)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "unvalidated_candidate_run",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum probe <candidateId> --kind calls --result 'replay' --json (same req",
                "POST an off-enum kind=pilot_survey body"
              ]
            },
            "end_state": {
              "must_observe": [
                "probes count after replay = 1",
                "the off-enum POST returns 422"
              ],
              "must_not_observe": [
                "no second probes row on identical replay"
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
      "description": "advance->validated without a probes row prints 'PROBE_REQUIRED_FOR_VALIDATED', exits nonzero, and changes nothing.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "A real `holo fulcrum probe` recording unlocks the same validation verdict, which sets stage 'validated'.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "A probes row for a different candidate does not unlock this candidate's validation.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "Probe requestKey replay collapses to one row and an off-enum kind is rejected 422.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION"
    }
  ]
}
-->
