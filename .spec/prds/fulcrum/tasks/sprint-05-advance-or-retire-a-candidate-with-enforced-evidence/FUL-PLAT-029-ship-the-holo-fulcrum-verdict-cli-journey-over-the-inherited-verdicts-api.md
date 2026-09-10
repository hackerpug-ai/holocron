================================================================================
TASK: FUL-PLAT-029 - Ship the `holo fulcrum verdict` CLI journey over the inherited verdicts API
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

`holo fulcrum verdict <runId> <kind>` runs against real Postgres and prints the literal accepted status or the literal r

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- [MUST] RED first: the stage-machine lane test fails at HEAD
- [MUST] Call the real HTTP route; never construct rows client-side
- [NEVER] Never stub the HTTP transport or mock the verdicts route
- [NEVER] Never let a rejection exit 0
- [STRICTLY] Argv validation rejects bad uuid/kind before any HTTP call

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1: GIVEN a candidate-bound run
- [ ] AC-2: GIVEN a rejected verdict (uncited kill)
- [ ] AC-3: GIVEN the goal-runner contract
- [ ] AC-4: GIVEN malformed argv (bad uuid or unknown kind)
- [ ] All AC verifies pass + typecheck clean
- [ ] Only SCOPE.writeAllowed files modified (git diff --name-only)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: GIVEN a candidate-bound run, WHEN the operator runs `./bin/h
  GIVEN a candidate-bound run, WHEN the operator runs `./bin/holo fulcrum verdict <runId> <kind> --json` for all four kinds, THEN each call exits 0 printing the literal accepted status and POSTs to the live /api/missions/:id/verd...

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
        - the CLI prints accepted without POSTing to the live route (stubbed transport)
      EVIDENCE: stdout (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <runA> kill --cite <beliefId> --json
            - holo fulcrum verdict advance|redirect|boost on 3 sibling runs --json
          MUST_OBSERVE:
            - 4 mission_verdicts rows for the 4 runs
            - stdout contains 'verdict accepted' plus a verdictId per call
          MUST_NOT_OBSERVE:
            - no exit 0 without a persisted verdict row

AC-2: GIVEN a rejected verdict (uncited kill), WHEN the CLI render
  GIVEN a rejected verdict (uncited kill), WHEN the CLI renders it, THEN it prints the literal errorCode and exits 1.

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
        - rejections are swallowed into exit 0 (fake-success stub)
      EVIDENCE: stdout (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict <runId> kill --json
          MUST_OBSERVE:
            - stdout contains 'UNCITED_KILL_REJECTED'
            - exit code is 1
          MUST_NOT_OBSERVE:
            - no mission_verdicts row for the rejected requestKey

AC-3: GIVEN the goal-runner contract, WHEN the second positional i
  GIVEN the goal-runner contract, WHEN the second positional is not verdict or probe, THEN dispatch still routes to the goal-runner and usage lists both surfaces.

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
        - nested dispatch breaks the goal-runner (branch removed)
      EVIDENCE: stdout (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum --help
          MUST_OBSERVE:
            - usage lists 'fulcrum verdict <runId> <kill|advance|redirect|boost>'
            - usage still lists the goal-runner 'fulcrum <goal>'
          MUST_NOT_OBSERVE:
            - no dropped goal-runner flag

AC-4: GIVEN malformed argv (bad uuid or unknown kind), WHEN the su
  GIVEN malformed argv (bad uuid or unknown kind), WHEN the subcommand runs, THEN it exits 2 with a usage line and performs no HTTP call.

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
        - invalid argv is sent to the API anyway (client validation mocked)
      EVIDENCE: stdout (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_scored_candidates
          ACTION (operator):
            - holo fulcrum verdict not-a-uuid explode --json
          MUST_OBSERVE:
            - exit code is 2
            - stderr contains 'Usage: holo fulcrum verdict'
          MUST_NOT_OBSERVE:
            - no mission_verdicts row written

--------------------------------------------------------------------------------
TEST CRITERIA (boolean rows — machine rows in REQUIREMENT-CONTRACT below)
--------------------------------------------------------------------------------

- TC-1: All four kinds via the real CLI exit 0 with the literal accepted status and leave exactly 4 mission_verdicts rows on real Postgres.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE
- TC-2: A rejected verdict prints its literal errorCode and exits 1.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE
- TC-3: The goal-runner still dispatches when the second positional is not verdict/probe and usage lists both.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE
- TC-4: Malformed argv exits 2 with usage and performs no HTTP call.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/cli/commands/fulcrum-verdict.ts (NEW)
- packages/platform/src/cli/holo.ts (MODIFY)
- MODIFY .spec/e2e-policy/fulcrum-surface.json (fulcrum verdict surface + mission_verdicts target)
- tests/sprint-05/fulcrum-verdict-stage-machine.test.ts (NEW)
writeProhibited:
- packages/platform/src/http/missions.ts — reason: boundary contract
- packages/platform/src/http/hono-app.ts — reason: boundary contract
- packages/platform/src/db/migrations/** — reason: boundary contract

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. [PRIMARY PATTERN] packages/platform/src/cli/holo.ts L7976-8021 (case 'fulcrum' goal-runner — positional[1] sea
2. packages/platform/src/http/missions.ts L1026-1192 (appendMissionVerdictFromHttp)
3. packages/platform/src/http/hono-app.ts L1187 (verdicts route)

--------------------------------------------------------------------------------
CAPABILITY CHAIN
--------------------------------------------------------------------------------

touches_capabilities: ['CAP-GATE-01']
provides: The named verb `holo fulcrum verdict <runId> <kill|advance|redirect|boost> [--cite <id>] [--rationale] [--target-status validated] [--json]`: nested d
consumes: appendMissionVerdictFromHttp transaction; MissionVerdictBodySchema (strict); missionRuleViolationCode literal 
boundary_contracts: Flags map onto the strict body schema with no unknown keys; accepted prints literal accepted + verdictId; rejected prints the literal errorCode and exits nonzero; goal-runner untouched when the second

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

Depends on: none
Blocks:     FUL-PLAT-030, FUL-PLAT-031, FUL-PLAT-032, FUL-PLAT-033, FUL-PLAT-034

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

**Current state:** appendMissionVerdictFromHttp transaction; MissionVerdictBodySchema (strict); missionRuleViolationCode literal 
**Gap:** Deliver the named verdict CLI verb over the inherited verdicts route so the gate entrypoint exists e

--------------------------------------------------------------------------------
BRIEF (specialist authoring intent — full fidelity)
--------------------------------------------------------------------------------



<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-029",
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
      "primary": false,
      "description": "GIVEN a candidate-bound run, WHEN the operator runs `./bin/holo fulcrum verdict <runId> <kind> --json` for all four kinds, THEN each call exits 0 printing the literal accepted status and POSTs to the live /api/missions/:id/verd...",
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
            "the CLI prints accepted without POSTing to the live route (stubbed transport)"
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
                "holo fulcrum verdict <runA> kill --cite <beliefId> --json",
                "holo fulcrum verdict advance|redirect|boost on 3 sibling runs --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "4 mission_verdicts rows for the 4 runs",
                "stdout contains 'verdict accepted' plus a verdictId per call"
              ],
              "must_not_observe": [
                "no exit 0 without a persisted verdict row"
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
      "description": "GIVEN a rejected verdict (uncited kill), WHEN the CLI renders it, THEN it prints the literal errorCode and exits 1.",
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
            "rejections are swallowed into exit 0 (fake-success stub)"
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
                "holo fulcrum verdict <runId> kill --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "stdout contains 'UNCITED_KILL_REJECTED'",
                "exit code is 1"
              ],
              "must_not_observe": [
                "no mission_verdicts row for the rejected requestKey"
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
      "description": "GIVEN the goal-runner contract, WHEN the second positional is not verdict or probe, THEN dispatch still routes to the goal-runner and usage lists both surfaces.",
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
            "nested dispatch breaks the goal-runner (branch removed)"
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
                "holo fulcrum --help"
              ]
            },
            "end_state": {
              "must_observe": [
                "usage lists 'fulcrum verdict <runId> <kill|advance|redirect|boost>'",
                "usage still lists the goal-runner 'fulcrum <goal>'"
              ],
              "must_not_observe": [
                "no dropped goal-runner flag"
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
      "description": "GIVEN malformed argv (bad uuid or unknown kind), WHEN the subcommand runs, THEN it exits 2 with a usage line and performs no HTTP call.",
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
            "invalid argv is sent to the API anyway (client validation mocked)"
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
                "holo fulcrum verdict not-a-uuid explode --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code is 2",
                "stderr contains 'Usage: holo fulcrum verdict'"
              ],
              "must_not_observe": [
                "no mission_verdicts row written"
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
      "description": "All four kinds via the real CLI exit 0 with the literal accepted status and leave exactly 4 mission_verdicts rows on real Postgres.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "A rejected verdict prints its literal errorCode and exits 1.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The goal-runner still dispatches when the second positional is not verdict/probe and usage lists both.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "Malformed argv exits 2 with usage and performs no HTTP call.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE"
    }
  ]
}
-->
