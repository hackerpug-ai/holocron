================================================================================
TASK: FUL-PLAT-031 - Record every verdict as a fit-vs-validity calibration signal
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

Every verdict — accepted or rejected — persists and prints its kind, and kinds participate in idempotency derivation.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- [MUST] RED first: calibration lane test fails until the kind persists
- [MUST] Widen the strict schema in lockstep with the CLI flag
- [NEVER] Never add a kind column (payload_json only)
- [NEVER] Never let two kinds share one requestKey
- [STRICTLY] Enum exactly {fit, validity}

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1: GIVEN two candidate-bound runs [PRIMARY]
- [ ] AC-2: GIVEN a rejected verdict issued with a kind
- [ ] AC-3: GIVEN two otherwise-identical verdicts differing only in kind
- [ ] AC-4: GIVEN --kind vibe (off-enum)
- [ ] All AC verifies pass + typecheck clean
- [ ] Only SCOPE.writeAllowed files modified (git diff --name-only)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: GIVEN two candidate-bound runs, WHEN verdicts are issued wit [PRIMARY]
  GIVEN two candidate-bound runs, WHEN verdicts are issued with `--kind fit` and `--kind validity`, THEN both are accepted and each mission_verdicts.payload_json and touches row carries its kind ('fit' / 'validity') and the CLI p...

  FLOW_REF:              FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - kind printed but not persisted (UI-only stub)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <runA> redirect --kind fit --json
            - holo fulcrum verdict <runB> advance --kind validity --json
          MUST_OBSERVE:
            - payload_json.kind = 'fit' on runA and = 'validity' on runB
            - stdout names 'kind: fit' and 'kind: validity'
          MUST_NOT_OBSERVE:
            - no accepted verdict with a missing kind key

AC-2: GIVEN a rejected verdict issued with a kind, WHEN the reject
  GIVEN a rejected verdict issued with a kind, WHEN the rejection persists, THEN mission_verdict_rejections.payload_json retains the kind.

  FLOW_REF:              FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - rejected verdicts drop the kind (empty rejection payload)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <runId> kill --kind validity --json  (uncited: rejected)
          MUST_OBSERVE:
            - mission_verdict_rejections.payload_json carries kind='validity'
            - error_code = 'UNCITED_KILL_REJECTED'
          MUST_NOT_OBSERVE:
            - no mission_verdicts row for the rejected kind

AC-3: GIVEN two otherwise-identical verdicts differing only in kin
  GIVEN two otherwise-identical verdicts differing only in kind, WHEN both derive requestKeys, THEN the keys differ and both persist.

  FLOW_REF:              FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - kind excluded from the canonical payload so both kinds replay one verdict (hash stub)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <runA> boost --kind fit --json
            - holo fulcrum verdict <runA> boost --kind validity --json
          MUST_OBSERVE:
            - 2 distinct mission_verdicts rows for runA
            - 2 touches rows with source='boost'
          MUST_NOT_OBSERVE:
            - no replay collapse on the second distinct-kind call

AC-4: GIVEN --kind vibe (off-enum), WHEN the CLI validates argv, T
  GIVEN --kind vibe (off-enum), WHEN the CLI validates argv, THEN it exits 2 with usage naming fit|validity and issues no HTTP call.

  FLOW_REF:              FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - an invalid kind is forwarded as an unknown body key (client validation mocked)
      EVIDENCE: stdout (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <runId> boost --kind vibe --json
          MUST_OBSERVE:
            - exit code is 2
            - stderr contains '--kind <fit|validity>'
          MUST_NOT_OBSERVE:
            - no mission_verdicts row

--------------------------------------------------------------------------------
TEST CRITERIA (boolean rows — machine rows in REQUIREMENT-CONTRACT below)
--------------------------------------------------------------------------------

- TC-1: Verdicts issued with kinds fit and validity persist their kinds in payload_json and touches rows and print them.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
- TC-2: A rejected verdict's mission_verdict_rejections payload retains the requested kind.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
- TC-3: Verdicts differing only in kind derive distinct requestKeys and both persist.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
- TC-4: An invalid --kind exits 2 with usage and performs no HTTP call.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- MODIFY packages/platform/src/http/missions.ts (MissionVerdictBodySchema + payload assembly)
- MODIFY packages/platform/src/cli/commands/fulcrum-verdict.ts (--kind + output)
- tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts (NEW)
writeProhibited:
- packages/platform/src/db/migrations/** — reason: boundary contract
- packages/platform/src/http/hono-app.ts — reason: boundary contract
- packages/platform/src/fulcrum/selector.ts — reason: boundary contract

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. [PRIMARY PATTERN] packages/platform/src/http/missions.ts L69-78 (MissionVerdictBodySchema strict object)
2. packages/platform/src/http/missions.ts L1039-1050 (requestPayloadBase/controlRequestKey)
3. packages/platform/src/http/missions.ts L443-486 (rejection payload persistence)

--------------------------------------------------------------------------------
CAPABILITY CHAIN
--------------------------------------------------------------------------------

touches_capabilities: ['CAP-GATE-01']
provides: The --kind fit|validity flag on the verdict CLI, recorded on every accepted verdict's payload and touches row, included in the canonical requestKey pa
consumes: MissionVerdictBodySchema (strict, widened in lockstep); controlRequestKey derivation; FUL-PLAT-029 CLI module;
boundary_contracts: kind is exactly fit|validity; it participates in the canonical payload so requestKeys never collide across kinds; rejected verdicts still carry it; no DB migration — payload_json/touches metadata only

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

Depends on: FUL-PLAT-029, FUL-PLAT-030
Blocks:     FUL-PLAT-035

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

**Current state:** MissionVerdictBodySchema (strict, widened in lockstep); controlRequestKey derivation; FUL-PLAT-029 CLI module;
**Gap:** Make every verdict a queryable calibration signal distinguishing fit from validity judgments.

--------------------------------------------------------------------------------
BRIEF (specialist authoring intent — full fidelity)
--------------------------------------------------------------------------------



<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-031",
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
      "description": "GIVEN two candidate-bound runs, WHEN verdicts are issued with `--kind fit` and `--kind validity`, THEN both are accepted and each mission_verdicts.payload_json and touches row carries its kind ('fit' / 'validity') and the CLI p...",
      "flow_ref": "FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "test_file": "tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts",
      "test_function": "FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "kind printed but not persisted (UI-only stub)"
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
                "holo fulcrum verdict <runA> redirect --kind fit --json",
                "holo fulcrum verdict <runB> advance --kind validity --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "payload_json.kind = 'fit' on runA and = 'validity' on runB",
                "stdout names 'kind: fit' and 'kind: validity'"
              ],
              "must_not_observe": [
                "no accepted verdict with a missing kind key"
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
      "description": "GIVEN a rejected verdict issued with a kind, WHEN the rejection persists, THEN mission_verdict_rejections.payload_json retains the kind.",
      "flow_ref": "FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "test_file": "tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts",
      "test_function": "FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "rejected verdicts drop the kind (empty rejection payload)"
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
                "holo fulcrum verdict <runId> kill --kind validity --json  (uncited: rejected)"
              ]
            },
            "end_state": {
              "must_observe": [
                "mission_verdict_rejections.payload_json carries kind='validity'",
                "error_code = 'UNCITED_KILL_REJECTED'"
              ],
              "must_not_observe": [
                "no mission_verdicts row for the rejected kind"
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
      "description": "GIVEN two otherwise-identical verdicts differing only in kind, WHEN both derive requestKeys, THEN the keys differ and both persist.",
      "flow_ref": "FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "test_file": "tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts",
      "test_function": "FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "kind excluded from the canonical payload so both kinds replay one verdict (hash stub)"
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
                "holo fulcrum verdict <runA> boost --kind fit --json",
                "holo fulcrum verdict <runA> boost --kind validity --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "2 distinct mission_verdicts rows for runA",
                "2 touches rows with source='boost'"
              ],
              "must_not_observe": [
                "no replay collapse on the second distinct-kind call"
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
      "description": "GIVEN --kind vibe (off-enum), WHEN the CLI validates argv, THEN it exits 2 with usage naming fit|validity and issues no HTTP call.",
      "flow_ref": "FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "test_file": "tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts",
      "test_function": "FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "an invalid kind is forwarded as an unknown body key (client validation mocked)"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "applied_mission_with_scored_candidates",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum verdict <runId> boost --kind vibe --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code is 2",
                "stderr contains '--kind <fit|validity>'"
              ],
              "must_not_observe": [
                "no mission_verdicts row"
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
      "description": "Verdicts issued with kinds fit and validity persist their kinds in payload_json and touches rows and print them.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "A rejected verdict's mission_verdict_rejections payload retains the requested kind.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "Verdicts differing only in kind derive distinct requestKeys and both persist.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "An invalid --kind exits 2 with usage and performs no HTTP call.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED"
    }
  ]
}
-->
