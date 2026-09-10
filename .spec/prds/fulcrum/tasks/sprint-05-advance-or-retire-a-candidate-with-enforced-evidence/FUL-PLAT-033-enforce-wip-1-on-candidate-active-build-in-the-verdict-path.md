================================================================================
TASK: FUL-PLAT-033 - Enforce WIP=1 on candidate active build in the verdict path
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

A second advance into an occupied build is impossible at the data layer and prints WIP_ONE_EXCEEDED; the slot frees on k

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- [MUST] RED first: the WIP lane test fails until the index lands
- [MUST] Hand-write the migration (never drizzle-kit generate)
- [NEVER] Never enforce WIP in the handler only
- [NEVER] Never widen the index predicate past the active-build stage
- [STRICTLY] Index name candidates_active_build_wip_one_uidx

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1: GIVEN candidate A already in active build (stage 'developing') [PRIMARY]
- [ ] AC-2: GIVEN a free WIP slot
- [ ] AC-3: GIVEN the slot occupied by A
- [ ] AC-4: GIVEN the new candidates_active_build_wip_one_uidx index
- [ ] All AC verifies pass + typecheck clean
- [ ] Only SCOPE.writeAllowed files modified (git diff --name-only)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: GIVEN candidate A already in active build (stage 'developing [PRIMARY]
  GIVEN candidate A already in active build (stage 'developing'), WHEN the operator advances candidate B, THEN the CLI prints the literal 'WIP_ONE_EXCEEDED', exits 1, 0 mission_verdicts rows exist for B's requestKey, B's stage is...

  FLOW_REF:              FLOW-FULCRUM-WIP-ONE-ENFORCED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-wip-one-enforced.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-WIP-ONE-ENFORCED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - the handler pre-checks WIP in JS and the partial index is absent (gate bypassable)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: active_build_occupied
          ACTION (operator):
            - holo fulcrum verdict <runB> advance --json
          MUST_OBSERVE:
            - stdout contains 'WIP_ONE_EXCEEDED'
            - candidates.stage for B stays 'contender' (seeded value)
            - mission_verdicts count for B's requestKey = 0
          MUST_NOT_OBSERVE:
            - no second developing-stage candidate

AC-2: GIVEN a free WIP slot, WHEN two advances race in concurrent 
  GIVEN a free WIP slot, WHEN two advances race in concurrent transactions, THEN exactly one commits and the other surfaces 'WIP_ONE_EXCEEDED'.

  FLOW_REF:              FLOW-FULCRUM-WIP-ONE-ENFORCED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-wip-one-enforced.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-WIP-ONE-ENFORCED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - two concurrent advances both commit (partial index absent)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - issue two advance calls concurrently for candidates A and B
          MUST_OBSERVE:
            - developing-stage candidates count = 1
            - one stdout contains 'verdict accepted' and the other 'WIP_ONE_EXCEEDED'
          MUST_NOT_OBSERVE:
            - no both-accepted outcome

AC-3: GIVEN the slot occupied by A, WHEN A is killed and B is adva
  GIVEN the slot occupied by A, WHEN A is killed and B is advanced, THEN the kill is accepted and B occupies the single active-build slot.

  FLOW_REF:              FLOW-FULCRUM-WIP-ONE-ENFORCED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-wip-one-enforced.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-WIP-ONE-ENFORCED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - the slot never frees (kill stage update stubbed)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: active_build_occupied
          ACTION (operator):
            - holo fulcrum verdict <runA> kill --cite <beliefId> --json
            - holo fulcrum verdict <runB> advance --json
          MUST_OBSERVE:
            - B's stdout contains 'verdict accepted'
            - candidates.stage for B = 'developing'
            - developing-stage candidates count = 1
          MUST_NOT_OBSERVE:
            - no killed candidate counted as active build

AC-4: GIVEN the new candidates_active_build_wip_one_uidx index, WH
  GIVEN the new candidates_active_build_wip_one_uidx index, WHEN direct SQL sets a second candidate to 'developing', THEN Postgres raises the constraint name and the code maps it to the literal 'WIP_ONE_EXCEEDED'.

  FLOW_REF:              FLOW-FULCRUM-WIP-ONE-ENFORCED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-wip-one-enforced.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-WIP-ONE-ENFORCED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - the code maps the constraint to a generic 500 (mapping entry omitted)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: active_build_occupied
          ACTION (operator):
            - UPDATE candidates SET stage='developing' for B via the test SQL context (expect 
            - re-issue the CLI advance and read the printed code
          MUST_OBSERVE:
            - the SQL error names 'candidates_active_build_wip_one_uidx'
            - the CLI prints 'WIP_ONE_EXCEEDED'
          MUST_NOT_OBSERVE:
            - no generic MISSION_RUNTIME_FAILED on the WIP path

--------------------------------------------------------------------------------
TEST CRITERIA (boolean rows — machine rows in REQUIREMENT-CONTRACT below)
--------------------------------------------------------------------------------

- TC-1: A second advance into an occupied active build prints 'WIP_ONE_EXCEEDED', exits nonzero, and changes no state.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED
- TC-2: Two racing advances commit exactly one; the loser surfaces 'WIP_ONE_EXCEEDED'.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED
- TC-3: After the occupant is killed, the next advance is accepted into the single slot.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED
- TC-4: A direct-SQL violation raises the constraint name and maps to the literal 'WIP_ONE_EXCEEDED'.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- NEW packages/platform/src/db/migrations/0048_fulcrum_candidate_wip_one.sql (next free number at implementation time)
- MODIFY packages/platform/src/http/missions.ts (map the new constraint name to WIP_ONE_EXCEEDED in missionRuleViolationCode)
- tests/sprint-05/fulcrum-wip-one-enforced.test.ts (NEW)
writeProhibited:
- packages/platform/src/cli/** — reason: boundary contract
- packages/platform/src/fulcrum/selector.ts — reason: boundary contract

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. [PRIMARY PATTERN] packages/platform/src/db/migrations/0025_deterministic_human_gate.sql L4-7 (run-level WIP-on
2. packages/platform/src/http/missions.ts L226-256 (missionRuleViolationCode constraint detection)
3. packages/platform/src/fulcrum/contract.ts L105-110 (wip field)

--------------------------------------------------------------------------------
CAPABILITY CHAIN
--------------------------------------------------------------------------------

touches_capabilities: ['CAP-GATE-01']
provides: Postgres-enforced WIP=1 at the candidate level: a hand-written migration adds a mission-scoped partial unique index over the active-build stage (mirro
consumes: Mission contract wip field (contract.ts:110, wip=1); existing WIP_ONE_EXCEEDED mapping in missionRuleViolation
boundary_contracts: Enforcement lives in Postgres, not the handler; the violation maps to the literal code; the index is hand-written; accepted advances still work when the slot is free; kill frees the slot.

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

Depends on: FUL-PLAT-030, FUL-INFRA-014
Blocks:     FUL-PLAT-034

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

**Current state:** Mission contract wip field (contract.ts:110, wip=1); existing WIP_ONE_EXCEEDED mapping in missionRuleViolation
**Gap:** Enforce the mission's WIP=1 invariant on candidate active build in Postgres, surfaced through the in

--------------------------------------------------------------------------------
BRIEF (specialist authoring intent — full fidelity)
--------------------------------------------------------------------------------



<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-033",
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
    "active_build_occupied": {
      "description": "FX1 after candidate A was advanced into active build (stage developing), occupying the single WIP slot.",
      "seed_method": "public_api",
      "records": "FX1 records with candidate A stage 'developing', candidate B stage 'contender', 1 accepted advance verdict row for A"
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN candidate A already in active build (stage 'developing'), WHEN the operator advances candidate B, THEN the CLI prints the literal 'WIP_ONE_EXCEEDED', exits 1, 0 mission_verdicts rows exist for B's requestKey, B's stage is...",
      "flow_ref": "FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "test_file": "tests/sprint-05/fulcrum-wip-one-enforced.test.ts",
      "test_function": "FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the handler pre-checks WIP in JS and the partial index is absent (gate bypassable)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "active_build_occupied",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum verdict <runB> advance --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "stdout contains 'WIP_ONE_EXCEEDED'",
                "candidates.stage for B stays 'contender' (seeded value)",
                "mission_verdicts count for B's requestKey = 0"
              ],
              "must_not_observe": [
                "no second developing-stage candidate"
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
      "description": "GIVEN a free WIP slot, WHEN two advances race in concurrent transactions, THEN exactly one commits and the other surfaces 'WIP_ONE_EXCEEDED'.",
      "flow_ref": "FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "test_file": "tests/sprint-05/fulcrum-wip-one-enforced.test.ts",
      "test_function": "FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "two concurrent advances both commit (partial index absent)"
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
                "issue two advance calls concurrently for candidates A and B"
              ]
            },
            "end_state": {
              "must_observe": [
                "developing-stage candidates count = 1",
                "one stdout contains 'verdict accepted' and the other 'WIP_ONE_EXCEEDED'"
              ],
              "must_not_observe": [
                "no both-accepted outcome"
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
      "description": "GIVEN the slot occupied by A, WHEN A is killed and B is advanced, THEN the kill is accepted and B occupies the single active-build slot.",
      "flow_ref": "FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "test_file": "tests/sprint-05/fulcrum-wip-one-enforced.test.ts",
      "test_function": "FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the slot never frees (kill stage update stubbed)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "active_build_occupied",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum verdict <runA> kill --cite <beliefId> --json",
                "holo fulcrum verdict <runB> advance --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "B's stdout contains 'verdict accepted'",
                "candidates.stage for B = 'developing'",
                "developing-stage candidates count = 1"
              ],
              "must_not_observe": [
                "no killed candidate counted as active build"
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
      "description": "GIVEN the new candidates_active_build_wip_one_uidx index, WHEN direct SQL sets a second candidate to 'developing', THEN Postgres raises the constraint name and the code maps it to the literal 'WIP_ONE_EXCEEDED'.",
      "flow_ref": "FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "test_file": "tests/sprint-05/fulcrum-wip-one-enforced.test.ts",
      "test_function": "FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the code maps the constraint to a generic 500 (mapping entry omitted)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "active_build_occupied",
            "action": {
              "actor": "operator",
              "steps": [
                "UPDATE candidates SET stage='developing' for B via the test SQL context (expect ",
                "re-issue the CLI advance and read the printed code"
              ]
            },
            "end_state": {
              "must_observe": [
                "the SQL error names 'candidates_active_build_wip_one_uidx'",
                "the CLI prints 'WIP_ONE_EXCEEDED'"
              ],
              "must_not_observe": [
                "no generic MISSION_RUNTIME_FAILED on the WIP path"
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
      "description": "A second advance into an occupied active build prints 'WIP_ONE_EXCEEDED', exits nonzero, and changes no state.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "Two racing advances commit exactly one; the loser surfaces 'WIP_ONE_EXCEEDED'.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "After the occupant is killed, the next advance is accepted into the single slot.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "A direct-SQL violation raises the constraint name and maps to the literal 'WIP_ONE_EXCEEDED'.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED"
    }
  ]
}
-->
