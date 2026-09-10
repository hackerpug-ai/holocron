================================================================================
TASK: FUL-PLAT-032 - Surface the uncited-kill rejection journey end to end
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

Uncited or bogus-citation kills through the real CLI reject with the literal code and leave the ledger untouched; cited 

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- [MUST] RED first: the lane test fails until the CLI journey exists
- [MUST] State-unchanged proven by comparing seeded rows
- [NEVER] Never weaken or bypass the 0025 trigger
- [NEVER] Never accept a well-formed but non-current citation client-side
- [STRICTLY] Rejection persistence stays in Postgres

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1: GIVEN a candidate-bound run [PRIMARY]
- [ ] AC-2: GIVEN the same uncited kill re-issued verbatim
- [ ] AC-3: GIVEN a resolved current citation (admitted claim with tx_to-NULL belief; the claim-id/belief-id unit is reconciled per the boundary contract)
- [ ] AC-4: GIVEN --cite <randomUuid> that matches no current belief
- [ ] All AC verifies pass + typecheck clean
- [ ] Only SCOPE.writeAllowed files modified (git diff --name-only)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: GIVEN a candidate-bound run, WHEN `holo fulcrum verdict <run [PRIMARY]
  GIVEN a candidate-bound run, WHEN `holo fulcrum verdict <runId> kill --json` is issued with no --cite, THEN the CLI prints the literal 'UNCITED_KILL_REJECTED', exits 1, exactly 1 mission_verdict_rejections row exists for the re...

  FLOW_REF:              FLOW-FULCRUM-UNCITED-KILL-REJECTED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-UNCITED-KILL-REJECTED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - the uncited kill is accepted by client-side omission (stubbed gate)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_current_belief
          ACTION (operator):
            - holo fulcrum verdict <runId> kill --json
          MUST_OBSERVE:
            - stdout contains 'UNCITED_KILL_REJECTED'
            - mission_verdict_rejections count for the requestKey = 1
            - candidates.stage stays 'contender' (seeded value)
          MUST_NOT_OBSERVE:
            - no mission_verdicts row for the requestKey

AC-2: GIVEN the same uncited kill re-issued verbatim, WHEN the rep
  GIVEN the same uncited kill re-issued verbatim, WHEN the replay path runs, THEN the persisted rejection returns with no second rejection row.

  FLOW_REF:              FLOW-FULCRUM-UNCITED-KILL-REJECTED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-UNCITED-KILL-REJECTED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - replay inserts a duplicate rejection row (guard removed)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_current_belief
          ACTION (operator):
            - re-issue the identical uncited kill CLI call
          MUST_OBSERVE:
            - mission_verdict_rejections count for the requestKey stays 1
            - stdout still contains 'UNCITED_KILL_REJECTED'
          MUST_NOT_OBSERVE:
            - no second rejection row

AC-3: GIVEN a resolved current citation (admitted claim with tx_to
  GIVEN a resolved current citation (admitted claim with tx_to-NULL belief; the claim-id/belief-id unit is reconciled per the boundary contract), WHEN the kill cites it, THEN the kill is accepted.

  FLOW_REF:              FLOW-FULCRUM-UNCITED-KILL-REJECTED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-UNCITED-KILL-REJECTED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - a fabricated citation uuid passes the gate (gate check stubbed client-side)
      EVIDENCE: stdout (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_current_belief
          ACTION (operator):
            - holo fulcrum verdict <runId> kill --cite <resolvedCitationId> --json
          MUST_OBSERVE:
            - stdout contains 'verdict accepted'
            - mission_verdicts count for the run = 1
          MUST_NOT_OBSERVE:
            - no rejection row for the cited requestKey

AC-4: GIVEN --cite <randomUuid> that matches no current belief, WH
  GIVEN --cite <randomUuid> that matches no current belief, WHEN the kill is issued, THEN it is rejected with the literal code and the ledger is unchanged.

  FLOW_REF:              FLOW-FULCRUM-UNCITED-KILL-REJECTED
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  isolated Postgres + live Hono service + real CLI
  SURFACE_POLICY:        .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:             none
  TEST_FILE:             tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts
  TEST_FUNCTION:         FLOW-FULCRUM-UNCITED-KILL-REJECTED
  VERIFY:                pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED

    SCENARIO (proof — must pass validate_scenario, zero CRITICAL):
      TIER: visible | TOPOLOGY: single-node | TEST_TIER: integration
      NEGATIVE_CONTROL: would fail if —
        - any well-formed uuid is accepted without existence checking (validation mocked)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_current_belief
          ACTION (operator):
            - holo fulcrum verdict <runId> kill --cite <randomUuid> --json
          MUST_OBSERVE:
            - stdout contains 'UNCITED_KILL_REJECTED'
            - exit code is 1
          MUST_NOT_OBSERVE:
            - no mission_verdicts row for the random-citation requestKey

--------------------------------------------------------------------------------
TEST CRITERIA (boolean rows — machine rows in REQUIREMENT-CONTRACT below)
--------------------------------------------------------------------------------

- TC-1: An uncited kill prints 'UNCITED_KILL_REJECTED', exits nonzero, persists only one rejection audit row, and changes nothing.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED
- TC-2: A verbatim replay returns the persisted rejection without a second row.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED
- TC-3: A kill citing a resolved current ledger claim is accepted.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED
- TC-4: A kill citing a non-existent or non-current uuid is rejected with 'UNCITED_KILL_REJECTED'.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- MODIFY packages/platform/src/cli/commands/fulcrum-verdict.ts (citation resolution if claim-id chosen)
- tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts (NEW)
writeProhibited:
- packages/platform/src/db/migrations/** — reason: boundary contract
- packages/platform/src/http/hono-app.ts — reason: boundary contract
- packages/platform/src/http/missions.ts — reason: boundary contract

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. [PRIMARY PATTERN] packages/platform/src/db/migrations/0025_deterministic_human_gate.sql L17-33 (kill citation 
2. packages/platform/src/http/missions.ts L275-303 (422 mapping) and L443-486 (rejection persistence)
3. packages/platform/src/db/migrations/0027_mission_human_gate_crash_boundary.sql (trigger test seam)

--------------------------------------------------------------------------------
CAPABILITY CHAIN
--------------------------------------------------------------------------------

touches_capabilities: ['CAP-GATE-01']
provides: The uncited-kill operator journey: uncited kill via the real CLI prints the literal UNCITED_KILL_REJECTED, exits nonzero, persists only the rejection 
consumes: Migration 0025 trigger (current-belief citation); missionRuleViolationCode 422 mapping; persistMissionVerdictR
boundary_contracts: The citation-unit mismatch is reconciled and documented in the task file (trigger validates a current belief id while the PRD names --cite <claimId>): resolve claim->current belief before the call or 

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

Depends on: FUL-PLAT-029
Blocks:     FUL-PLAT-035

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

**Current state:** Migration 0025 trigger (current-belief citation); missionRuleViolationCode 422 mapping; persistMissionVerdictR
**Gap:** Prove the operator-side uncited-kill rejection journey against the inherited Postgres gate with zero

--------------------------------------------------------------------------------
BRIEF (specialist authoring intent — full fidelity)
--------------------------------------------------------------------------------



<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-032",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "applied_mission_with_current_belief": {
      "description": "FX1 plus one admitted claim with a current (tx_to IS NULL) beliefs row as a legal kill citation.",
      "seed_method": "public_api",
      "records": "FX1 records + 1 admitted claims row + 1 beliefs row (tx_to NULL) + 1 claim_evidence_bindings row"
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN a candidate-bound run, WHEN `holo fulcrum verdict <runId> kill --json` is issued with no --cite, THEN the CLI prints the literal 'UNCITED_KILL_REJECTED', exits 1, exactly 1 mission_verdict_rejections row exists for the re...",
      "flow_ref": "FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "test_file": "tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts",
      "test_function": "FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the uncited kill is accepted by client-side omission (stubbed gate)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "applied_mission_with_current_belief",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum verdict <runId> kill --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "stdout contains 'UNCITED_KILL_REJECTED'",
                "mission_verdict_rejections count for the requestKey = 1",
                "candidates.stage stays 'contender' (seeded value)"
              ],
              "must_not_observe": [
                "no mission_verdicts row for the requestKey"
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
      "description": "GIVEN the same uncited kill re-issued verbatim, WHEN the replay path runs, THEN the persisted rejection returns with no second rejection row.",
      "flow_ref": "FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "test_file": "tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts",
      "test_function": "FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "replay inserts a duplicate rejection row (guard removed)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "applied_mission_with_current_belief",
            "action": {
              "actor": "operator",
              "steps": [
                "re-issue the identical uncited kill CLI call"
              ]
            },
            "end_state": {
              "must_observe": [
                "mission_verdict_rejections count for the requestKey stays 1",
                "stdout still contains 'UNCITED_KILL_REJECTED'"
              ],
              "must_not_observe": [
                "no second rejection row"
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
      "description": "GIVEN a resolved current citation (admitted claim with tx_to-NULL belief; the claim-id/belief-id unit is reconciled per the boundary contract), WHEN the kill cites it, THEN the kill is accepted.",
      "flow_ref": "FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "test_file": "tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts",
      "test_function": "FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "a fabricated citation uuid passes the gate (gate check stubbed client-side)"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "applied_mission_with_current_belief",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum verdict <runId> kill --cite <resolvedCitationId> --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "stdout contains 'verdict accepted'",
                "mission_verdicts count for the run = 1"
              ],
              "must_not_observe": [
                "no rejection row for the cited requestKey"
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
      "description": "GIVEN --cite <randomUuid> that matches no current belief, WHEN the kill is issued, THEN it is rejected with the literal code and the ledger is unchanged.",
      "flow_ref": "FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "test_file": "tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts",
      "test_function": "FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "test_tier": "integration",
      "verification_service": "isolated Postgres + live Hono service + real CLI",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED",
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "isolated Postgres + live Hono service + real CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "any well-formed uuid is accepted without existence checking (validation mocked)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "applied_mission_with_current_belief",
            "action": {
              "actor": "operator",
              "steps": [
                "holo fulcrum verdict <runId> kill --cite <randomUuid> --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "stdout contains 'UNCITED_KILL_REJECTED'",
                "exit code is 1"
              ],
              "must_not_observe": [
                "no mission_verdicts row for the random-citation requestKey"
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
      "description": "An uncited kill prints 'UNCITED_KILL_REJECTED', exits nonzero, persists only one rejection audit row, and changes nothing.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "A verbatim replay returns the persisted rejection without a second row.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "A kill citing a resolved current ledger claim is accepted.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "A kill citing a non-existent or non-current uuid is rejected with 'UNCITED_KILL_REJECTED'.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED"
    }
  ]
}
-->
