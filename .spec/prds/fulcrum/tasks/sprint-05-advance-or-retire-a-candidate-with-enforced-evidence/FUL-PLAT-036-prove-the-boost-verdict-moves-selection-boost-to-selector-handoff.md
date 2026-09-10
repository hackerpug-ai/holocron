================================================================================
TASK: FUL-PLAT-036 - Prove the boost verdict moves selection (boost-to-selector handoff)
================================================================================

TASK_TYPE:  FEATURE
STATUS:     Backlog
PRIORITY:   P1
POINTS:     3   # Fibonacci story points — see Effort Sizing
AGENT:      implementer=mastra-implementer | reviewer=mastra-reviewer
PROPOSED-BY: mastra-planner
TDD_MODE:   red_first | RED_GREEN_REQUIRED: yes
SPRINT:     sprint-05-advance-or-retire-a-candidate-with-enforced-evidence
> Status: ⬜ Pending

--------------------------------------------------------------------------------
OUTCOME (1 sentence — observable success)
--------------------------------------------------------------------------------

A boost verdict flips the next real selection to the boosted candidate with a positive, weight-exact boost contribution and zero model calls.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- [MUST] RED first: the step-7 journey lane test fails until the boost handoff lands
- [MUST] Pre/post selection comparison on the same mission
- [NEVER] Never seed the selection outcome instead of driving the real selector
- [NEVER] Never boost via a model call or a score rewrite
- [STRICTLY] Touches shape exactly touch_type='verdict', source='boost', ref_id=<candidateId>

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1: GIVEN a mission where the rival outranks the target on a recorded pre-boost selection
- [ ] AC-2: GIVEN the same mission before any boost
- [ ] AC-3: GIVEN the boost verdict and the re-run selection
- [ ] AC-4: GIVEN a boost verdict on an unresolvable run
- [ ] All AC verifies pass + typecheck clean
- [ ] Only SCOPE.writeAllowed files modified (git diff --name-only)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: GIVEN a mission where the rival outranks the target on a rec
  GIVEN a mission where the rival outranks the target on a recorded pre-boost selection, WHEN the operator issues `holo fulcrum verdict <runTarget> boost --json` and re-runs the real `holo fulcrum:select <mission>`, THEN the boost touches row lands in the selector-consumed shape and the target wins the post-boost selection with a positive boost contribution.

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
        - the touches row is written in a shape loadBoostCounts never reads (mocked boost input)
        - selection is flipped by test code instead of the real selector query
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <runTarget> boost --json
            - holo fulcrum:select <mission> --json
          MUST_OBSERVE:
            - touches row with touch_type='verdict' and source='boost' and ref_id=<target candidateId>
            - post-boost selection.candidate_id equals the target id (payload key 'candidate_id')
            - post-boost contributions.boost > 0 for the target
          MUST_NOT_OBSERVE:
            - no boost effect without the recorded touches row
            - no fabricated ranking row

AC-2: GIVEN the same mission before any boost, WHEN `holo fulcrum:
  GIVEN the same mission before any boost, WHEN `holo fulcrum:select` runs as the control, THEN the rival wins the pre-boost selection and the target's boost contribution is 0 — proving the post-boost flip is caused by the boost touch, not by seeding.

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
        - the pre/post comparison is skipped and only the post-boost winner is asserted (static oracle)
        - the fixture seeds the target as winner from the start (seeded outcome)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum:select <mission> --json (pre-boost control)
          MUST_OBSERVE:
            - pre-boost selection.candidate_id equals the rival id (payload key 'candidate_id')
            - pre-boost contributions.boost = 0 for the target
          MUST_NOT_OBSERVE:
            - no pre-boost selection naming the target
            - no invented baseline scores

AC-3: GIVEN the boost verdict and the re-run selection, WHEN the s
  GIVEN the boost verdict and the re-run selection, WHEN the selection run persists, THEN it makes zero model calls (telemetry row with NULL role/model) and the target's evoi_score rises by exactly the boost-axis contribution (weight 2 per FULCRUM_SELECTOR_WEIGHTS).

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
        - the selection path gains a model call (boost reranking done by an LLM)
        - the score delta is hardcoded instead of computed from the frozen weights (wrong constant)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <runTarget> boost --json
            - holo fulcrum:select <mission> --json
          MUST_OBSERVE:
            - mission_stage_runs role IS NULL and model_revision IS NULL (columns 'role','model_revision')
            - target evoi_score = pre-boost score + 2 (the boost weight)
          MUST_NOT_OBSERVE:
            - no telemetry role set on the selection run
            - no score jump larger than the boost weight

AC-4: GIVEN a boost verdict on an unresolvable run, WHEN the CLI c
  GIVEN a boost verdict on an unresolvable run, WHEN the CLI call is rejected with 'FULCRUM_CANDIDATE_UNRESOLVABLE', THEN no touches row is written and the next `holo fulcrum:select` returns the same winner as the control — no boost effect without the recorded touch.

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
        - a rejected boost still writes a touches row (state changed on rejection)
        - selection output is stubbed to echo the target regardless of ledger state
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <unboundRun> boost --json
            - holo fulcrum:select <mission> --json
          MUST_OBSERVE:
            - stdout contains 'FULCRUM_CANDIDATE_UNRESOLVABLE'
            - touches rows with source='boost' count = 0
            - selection.candidate_id equals the rival id (unchanged from control, payload key 'candidate_id')
          MUST_NOT_OBSERVE:
            - no boost touches row for the unbound run
            - no stage or score change from the rejected boost

--------------------------------------------------------------------------------
TEST CRITERIA (boolean rows — machine rows in REQUIREMENT-CONTRACT below)
--------------------------------------------------------------------------------

- TC-1: A boost verdict writes the selector-consumed touches row and the real holo fulcrum:select then picks the boosted candidate with contributions.boost > 0.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE
- TC-2: The pre-boost control selection still names the rival with boost contribution 0 for the target.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE
- TC-3: The post-boost selection run makes zero model calls and the target's evoi_score rises by exactly the boost weight 2.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE
- TC-4: A rejected boost writes no touches row and leaves the selection winner unchanged.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- tests/sprint-05/fulcrum-boost-selection-effect.test.ts (NEW)
- MODIFY packages/platform/src/fulcrum/selector.ts (ONLY if the journey exposes a real consumption defect; otherwise prohibited)
- tests/sprint-05/fulcrum-verdict-stage-machine.test.ts (MODIFY)
writeProhibited:
- packages/platform/src/http/missions.ts — reason: boundary contract
- packages/platform/src/cli/holo.ts — reason: boundary contract
- packages/platform/src/db/migrations/** — reason: boundary contract

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. [PRIMARY PATTERN] packages/platform/src/fulcrum/selector.ts L39-58 (FULCRUM_SELECTOR_WEIGHTS.boost=2, FULCRUM_BOOST_WINDOW_DAYS) and L252-264 (loadBoostCounts consumed shape)
2. packages/platform/src/fulcrum/selector.ts L360-460 (selection persistence: NULL role/model telemetry row)
3. packages/platform/src/cli/holo.ts L7810 (fulcrum:select dispatch this journey drives pre/post)
4. tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts L142-207 (fixture + runHolo pattern)

--------------------------------------------------------------------------------
CAPABILITY CHAIN
--------------------------------------------------------------------------------

touches_capabilities: ['CAP-GATE-01']
provides: The post-integration journey proof that `holo fulcrum verdict <runId> boost` writes exactly the touches row the sprint-02 EVoI selector counts (touch_type='verdict', source='boost', ref_id=<candidateId>, inside the boost window) and the boosted candidate is then selected sooner — the real `holo fulcrum:select` picks it ahead of a higher-baseline rival, with the persisted selection payload showing a nonzero boost contribution and zero model calls.
consumes: FUL-PLAT-013 selector (runFulcrumSelection, loadBoostCounts, FULCRUM_SELECTOR_WEIGHTS.boost, FULCRUM_BOOST_WINDOW_DAYS); FUL-PLAT-030 touches-row write; FUL-PLAT-029 boost verdict CLI.
boundary_contracts: No selector weight or algorithm changes are planned — the boost axis already exists; only if the journey exposes a real defect in boost consumption may selector.ts change, and then the task file must name the defect and fix; selection stays zero model calls (the NULL-role telemetry row is the durable proof); the effect assertion compares a real pre-boost and post-boost selection on the same mission, never a fabricated ranking.

--------------------------------------------------------------------------------
DESIGN
--------------------------------------------------------------------------------

- reference: .spec/prds/fulcrum/05-uc-cyc.md UC-CYC-02 AC-4
- reference: .spec/prds/fulcrum/09-technical-requirements/04-api-design.md (selector.next contract)
- pattern: journey proof over the landed zero-model-call selector, pre/post comparison on one mission
- pattern_source: packages/platform/src/fulcrum/selector.ts (FUL-PLAT-013, the consumed contract)
- anti_pattern: no selector weight changes to manufacture the effect; no test-side ranking
- interaction_notes: The write side (verdict touches row) belongs to FUL-PLAT-030; this task proves the landed selector consumes it and only touches selector.ts for a named defect.

--------------------------------------------------------------------------------
VERIFICATION GATES
--------------------------------------------------------------------------------

- journey_lane: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-boost-selection-effect.test.ts -t FLOW-FULCRUM-BOOST-SELECTION-EFFECT (locked step-7 run_cmd; must exit 0 post-integration)
- scenario_validation: validate_scenario.py over the task scenarios exits 0
- red_evidence: the step-7 journey lane run_cmd fails at HEAD 49c389df (no boost touches row is ever written; the flip cannot occur)

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

Depends on: FUL-PLAT-030
Blocks:     none

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

**Current state:** FUL-PLAT-013 selector (runFulcrumSelection, loadBoostCounts, FULCRUM_SELECTOR_WEIGHTS.boost, FULCRUM_BOOST_WINDOW_DAYS); FUL-PLAT-030 touches-row write; FUL-PLAT-029 boost verdict CLI.
**Gap:** Prove the operator's boost verdict is the write-side input the landed EVoI selector already consumes, end to end on real Postgres.

--------------------------------------------------------------------------------
BRIEF (specialist authoring intent — full fidelity)
--------------------------------------------------------------------------------



<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-036",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "applied_mission_with_scored_candidates": {
      "description": "Applied Fulcrum mission with two comparable pool candidates (stage contender), each bound to a completed run via belief_scores rows, where the rival outranks the target on a pre-boost holo fulcrum:select run, on the isolated sprint-05 test Postgres.",
      "seed_method": "public_api",
      "records": "1 mission contract, 2 candidates (stage contender), 2 completed mission_runs, 2 belief_scores rows (rival's components coverage higher), 1 recorded pre-boost selection event naming the rival"
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a mission where the rival outranks the target on a recorded pre-boost selection, WHEN the operator issues `holo fulcrum verdict <runTarget> boost --json` and re-runs the real `holo fulcrum:select <mission>`, THEN the boost touches row lands in the selector-consumed shape and the target wins the post-boost selection with a positive boost contribution.",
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
            "the touches row is written in a shape loadBoostCounts never reads (mocked boost input)",
            "selection is flipped by test code instead of the real selector query"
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
                "holo fulcrum verdict <runTarget> boost --json",
                "holo fulcrum:select <mission> --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "touches row with touch_type='verdict' and source='boost' and ref_id=<target candidateId>",
                "post-boost selection.candidate_id equals the target id (payload key 'candidate_id')",
                "post-boost contributions.boost > 0 for the target"
              ],
              "must_not_observe": [
                "no boost effect without the recorded touches row",
                "no fabricated ranking row"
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
      "description": "GIVEN the same mission before any boost, WHEN `holo fulcrum:select` runs as the control, THEN the rival wins the pre-boost selection and the target's boost contribution is 0 — proving the post-boost flip is caused by the boost touch, not by seeding.",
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
            "the pre/post comparison is skipped and only the post-boost winner is asserted (static oracle)",
            "the fixture seeds the target as winner from the start (seeded outcome)"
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
                "holo fulcrum:select <mission> --json (pre-boost control)"
              ]
            },
            "end_state": {
              "must_observe": [
                "pre-boost selection.candidate_id equals the rival id (payload key 'candidate_id')",
                "pre-boost contributions.boost = 0 for the target"
              ],
              "must_not_observe": [
                "no pre-boost selection naming the target",
                "no invented baseline scores"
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
      "description": "GIVEN the boost verdict and the re-run selection, WHEN the selection run persists, THEN it makes zero model calls (telemetry row with NULL role/model) and the target's evoi_score rises by exactly the boost-axis contribution (weight 2 per FULCRUM_SELECTOR_WEIGHTS).",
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
            "the selection path gains a model call (boost reranking done by an LLM)",
            "the score delta is hardcoded instead of computed from the frozen weights (wrong constant)"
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
                "holo fulcrum verdict <runTarget> boost --json",
                "holo fulcrum:select <mission> --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "mission_stage_runs role IS NULL and model_revision IS NULL (columns 'role','model_revision')",
                "target evoi_score = pre-boost score + 2 (the boost weight)"
              ],
              "must_not_observe": [
                "no telemetry role set on the selection run",
                "no score jump larger than the boost weight"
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
      "description": "GIVEN a boost verdict on an unresolvable run, WHEN the CLI call is rejected with 'FULCRUM_CANDIDATE_UNRESOLVABLE', THEN no touches row is written and the next `holo fulcrum:select` returns the same winner as the control — no boost effect without the recorded touch.",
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
            "a rejected boost still writes a touches row (state changed on rejection)",
            "selection output is stubbed to echo the target regardless of ledger state"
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
                "holo fulcrum verdict <unboundRun> boost --json",
                "holo fulcrum:select <mission> --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "stdout contains 'FULCRUM_CANDIDATE_UNRESOLVABLE'",
                "touches rows with source='boost' count = 0",
                "selection.candidate_id equals the rival id (unchanged from control, payload key 'candidate_id')"
              ],
              "must_not_observe": [
                "no boost touches row for the unbound run",
                "no stage or score change from the rejected boost"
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
      "description": "A boost verdict writes the selector-consumed touches row and the real holo fulcrum:select then picks the boosted candidate with contributions.boost > 0.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The pre-boost control selection still names the rival with boost contribution 0 for the target.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The post-boost selection run makes zero model calls and the target's evoi_score rises by exactly the boost weight 2.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "A rejected boost writes no touches row and leaves the selection winner unchanged.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    }
  ]
}
-->
