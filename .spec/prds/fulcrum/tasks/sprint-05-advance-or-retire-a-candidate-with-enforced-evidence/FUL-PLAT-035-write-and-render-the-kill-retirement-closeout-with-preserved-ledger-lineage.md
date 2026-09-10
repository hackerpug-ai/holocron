================================================================================
TASK: FUL-PLAT-035 - Write and render the kill retirement closeout with preserved ledger lineage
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

A cited kill retires the candidate, sets closeout_claim_id to a real refuting claim, renders a non-empty Closeout, and leaves pre-existing rows byte-identical.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- [MUST] RED first: the step-6 journey lane test fails until the closeout lands
- [MUST] Closeout selection derived from real ledger rows only
- [NEVER] Never fabricate a closeout claim when none exists
- [NEVER] Never rewrite or delete history rows (append-only ledger)
- [STRICTLY] Deterministic ordering: admitted refute claims ranked by confidence/grade, ties broken by claim id

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1: GIVEN a candidate with an admitted refuting claim and a current citation
- [ ] AC-2: GIVEN the seeded ledger rows (belief_scores
- [ ] AC-3: GIVEN a candidate with zero disconfirming claims (no admitted refute claim)
- [ ] AC-4: GIVEN a kill that is rejected (uncited)
- [ ] All AC verifies pass + typecheck clean
- [ ] Only SCOPE.writeAllowed files modified (git diff --name-only)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: GIVEN a candidate with an admitted refuting claim and a curr
  GIVEN a candidate with an admitted refuting claim and a current citation, WHEN the operator issues `holo fulcrum verdict <runId> kill --cite <beliefId> --json`, THEN the candidate leaves the active pool (stage 'killed'), candidates.closeout_claim_id is set to the strongest disconfirming claim, and the regenerated dossier renders a non-empty Closeout section naming the cited reason and the claim.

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
        - the closeout is hardcoded prose instead of derived from the ledger claim (stubbed renderer)
        - closeout_claim_id is set without a real refuting claim row (mock selection)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_current_belief
          ACTION (operator):
            - holo fulcrum verdict <runId> kill --cite <beliefId> --json
            - regenerate the candidate dossier
          MUST_OBSERVE:
            - candidates.stage = 'killed'
            - candidates.closeout_claim_id equals the seeded refute claim id (claim row polarity='refute')
            - dossier file contains 'Closeout' plus the cited kill reason and the claim id
          MUST_NOT_OBSERVE:
            - no empty Closeout section
            - no fabricated closeout claim id

AC-2: GIVEN the seeded ledger rows (belief_scores, claims, relatio
  GIVEN the seeded ledger rows (belief_scores, claims, relations, claim_evidence_bindings), WHEN the cited kill retires the candidate, THEN every pre-existing row is byte-identical after the kill — lineage is preserved, only candidates.stage/closeout_claim_id and the verdict/touches rows change.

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
        - the retirement deletes or rewrites history rows (append-only guards absent)
        - lineage preservation is asserted only by absence of errors (no byte comparison)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_current_belief
          ACTION (operator):
            - snapshot the ledger rows
            - holo fulcrum verdict <runId> kill --cite <beliefId> --json
            - re-read and compare the snapshot
          MUST_OBSERVE:
            - snapshot equal on all pre-existing rows (row counts unchanged, belief_scores '1 row before and after')
            - 1 mission_verdicts row and 1 touches row with source='kill' added
          MUST_NOT_OBSERVE:
            - no rewritten claims row
            - no deleted belief_scores row

AC-3: GIVEN a candidate with zero disconfirming claims (no admitte
  GIVEN a candidate with zero disconfirming claims (no admitted refute claim), WHEN a cited kill is accepted, THEN the candidate retires with the explicit empty-closeout marker in the render and candidates.closeout_claim_id stays NULL — no claim is fabricated.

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
        - a supportive or neutral claim is dressed up as the closeout (fabricated disconfirmation)
        - closeout_claim_id is left set to a placeholder string (stub marker)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_current_belief
          ACTION (operator):
            - holo fulcrum verdict <runIdNoDisconfirms> kill --cite <beliefId> --json
          MUST_OBSERVE:
            - candidates.closeout_claim_id IS NULL (marker text 'no disconfirming claim recorded')
            - dossier renders the literal marker 'Closeout: no disconfirming claim recorded'
          MUST_NOT_OBSERVE:
            - no fabricated closeout_claim_id
            - no invented refute claim row

AC-4: GIVEN a kill that is rejected (uncited), WHEN the rejection 
  GIVEN a kill that is rejected (uncited), WHEN the rejection returns UNCITED_KILL_REJECTED, THEN no retirement happens: stage unchanged, closeout_claim_id untouched, no closeout rendered, and the dossier regenerates identical to before.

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
        - a rejected kill still flips the stage to killed (state changed on rejection)
        - the closeout renders even though the verdict was refused (stubbed gating)
      EVIDENCE: db_query (required_capture=true)
      CASES:
        - START_REF: applied_mission_with_current_belief
          ACTION (operator):
            - holo fulcrum verdict <runId> kill --json (no --cite: rejected)
          MUST_OBSERVE:
            - stdout contains 'UNCITED_KILL_REJECTED'
            - candidates.stage stays 'contender' (seeded value)
            - candidates.closeout_claim_id IS NULL (marker text 'no disconfirming claim recorded')
          MUST_NOT_OBSERVE:
            - no closeout section added on the rejected kill
            - no touches row for the rejected requestKey

--------------------------------------------------------------------------------
TEST CRITERIA (boolean rows — machine rows in REQUIREMENT-CONTRACT below)
--------------------------------------------------------------------------------

- TC-1: An accepted cited kill retires the candidate, sets closeout_claim_id to the strongest admitted refuting claim, and renders a non-empty Closeout section.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED
- TC-2: Every pre-existing belief_scores/claims/relations row is byte-identical after the retirement.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED
- TC-3: A kill on a candidate with zero disconfirming claims retires with the explicit empty-closeout marker and closeout_claim_id NULL.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED
- TC-4: A rejected (uncited) kill performs no retirement and renders no closeout.
  VERIFY: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- MODIFY packages/platform/src/fulcrum/verdict-reducer.ts (closeout selection on kill)
- packages/platform/src/fulcrum/dossier-regenerator.ts (MODIFY)
- packages/platform/src/fulcrum/brief-renderer.ts (MODIFY)
- tests/sprint-05/fulcrum-kill-retirement-closeout.test.ts (NEW)
- tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts (MODIFY)
writeProhibited:
- packages/platform/src/http/missions.ts — reason: boundary contract
- packages/platform/src/db/migrations/** — reason: boundary contract
- packages/platform/src/cli/** — reason: boundary contract

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. [PRIMARY PATTERN] packages/platform/src/fulcrum/dossier-regenerator.ts L1-80 (dossier render surface the Closeout section joins)
2. packages/platform/src/fulcrum/brief-renderer.ts L139/L385-395 (retired/killed skip + closeout_claim_id metadata reads)
3. packages/platform/src/db/schema/fulcrum.ts L42-60 (candidates.closeout_claim_id) and evidence.ts claims columns (polarity/status)
4. packages/platform/src/db/migrations/0041_fulcrum_ledger.sql L209-262 (append-only guards the byte-identity assertion leans on)

--------------------------------------------------------------------------------
CAPABILITY CHAIN
--------------------------------------------------------------------------------

touches_capabilities: ['CAP-GATE-01']
provides: On an accepted cited kill: the candidate leaves the active pool to the kill terminal stage with candidates.closeout_claim_id set to its strongest disconfirming claim (deterministic, zero model calls), a queryable closeout, and a non-empty rendered Closeout section in the dossier and the brief's retired-this-cycle section — while every pre-existing ledger row stays byte-identical. Post-integration owner of FLOW-FULCRUM-KILL-RETIREMENT-CLOSEOUT (gate step 6).
consumes: FUL-PLAT-030 reducer kill transition and candidates.closeout_claim_id column; claims polarity/status/confidence columns; dossier-regenerator + brief-renderer retired-candidate handling; FUL-PLAT-032 cited-kill journey.
boundary_contracts: Closeout selection is deterministic and model-free (no generateText, no fleet role); lineage preservation is proven by byte-comparison of pre-existing rows, not absence of errors; a kill with zero disconfirming claims retires with an explicit empty-closeout marker rather than fabricating a claim; closeout writes ride the FUL-PLAT-030 verdict transaction (same commit, no follow-up writer).

--------------------------------------------------------------------------------
DESIGN
--------------------------------------------------------------------------------

- reference: .spec/prds/fulcrum/07-uc-gate.md UC-GATE-03 AC-6
- reference: .spec/prds/fulcrum/09-technical-requirements/04-api-design.md
- pattern: deterministic ledger query + existing Markdown renderers (brief/dossier), zero model calls
- pattern_source: packages/platform/src/fulcrum/rescore.ts (zero-inference ledger derivation posture)
- anti_pattern: no model-generated closeout prose; no post-commit follow-up writer
- interaction_notes: Closeout selection is a pure ledger query inside the FUL-PLAT-030 kill transaction; the renderers only read what the transaction committed.

--------------------------------------------------------------------------------
VERIFICATION GATES
--------------------------------------------------------------------------------

- journey_lane: pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-kill-retirement-closeout.test.ts -t FLOW-FULCRUM-KILL-RETIREMENT-CLOSEOUT (locked step-6 run_cmd; must exit 0 post-integration)
- scenario_validation: validate_scenario.py over the task scenarios exits 0
- red_evidence: the step-6 journey lane run_cmd fails at HEAD 49c389df (no closeout write/render exists; no retirement transition exists)

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

Depends on: FUL-PLAT-030, FUL-PLAT-032
Blocks:     none

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

**Current state:** FUL-PLAT-030 reducer kill transition and candidates.closeout_claim_id column; claims polarity/status/confidence columns; dossier-regenerator + brief-renderer retired-candidate handling; FUL-PLAT-032 c
**Gap:** Make an accepted kill leave a queryable, non-empty retirement closeout that names the candidate's strongest disconfirming claim without touching history.

--------------------------------------------------------------------------------
BRIEF (specialist authoring intent — full fidelity)
--------------------------------------------------------------------------------



<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-035",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "applied_mission_with_current_belief": {
      "description": "Applied Fulcrum mission (holo fulcrum:mission-apply) with a candidate bound to a completed run via belief_scores, plus an admitted claim with a current (tx_to IS NULL) beliefs row as the legal kill citation, on the isolated sprint-05 test Postgres.",
      "seed_method": "public_api",
      "records": "1 mission contract, 1 candidate (stage contender), 1 completed run, 1 belief_scores row, 1 admitted claims row (polarity refute), 1 beliefs row (tx_to NULL), 1 claim_evidence_bindings row"
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a candidate with an admitted refuting claim and a current citation, WHEN the operator issues `holo fulcrum verdict <runId> kill --cite <beliefId> --json`, THEN the candidate leaves the active pool (stage 'killed'), candidates.closeout_claim_id is set to the strongest disconfirming claim, and the regenerated dossier renders a non-empty Closeout section naming the cited reason and the claim.",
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
            "the closeout is hardcoded prose instead of derived from the ledger claim (stubbed renderer)",
            "closeout_claim_id is set without a real refuting claim row (mock selection)"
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
                "holo fulcrum verdict <runId> kill --cite <beliefId> --json",
                "regenerate the candidate dossier"
              ]
            },
            "end_state": {
              "must_observe": [
                "candidates.stage = 'killed'",
                "candidates.closeout_claim_id equals the seeded refute claim id (claim row polarity='refute')",
                "dossier file contains 'Closeout' plus the cited kill reason and the claim id"
              ],
              "must_not_observe": [
                "no empty Closeout section",
                "no fabricated closeout claim id"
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
      "description": "GIVEN the seeded ledger rows (belief_scores, claims, relations, claim_evidence_bindings), WHEN the cited kill retires the candidate, THEN every pre-existing row is byte-identical after the kill — lineage is preserved, only candidates.stage/closeout_claim_id and the verdict/touches rows change.",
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
            "the retirement deletes or rewrites history rows (append-only guards absent)",
            "lineage preservation is asserted only by absence of errors (no byte comparison)"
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
                "snapshot the ledger rows",
                "holo fulcrum verdict <runId> kill --cite <beliefId> --json",
                "re-read and compare the snapshot"
              ]
            },
            "end_state": {
              "must_observe": [
                "snapshot equal on all pre-existing rows (row counts unchanged, belief_scores '1 row before and after')",
                "1 mission_verdicts row and 1 touches row with source='kill' added"
              ],
              "must_not_observe": [
                "no rewritten claims row",
                "no deleted belief_scores row"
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
      "description": "GIVEN a candidate with zero disconfirming claims (no admitted refute claim), WHEN a cited kill is accepted, THEN the candidate retires with the explicit empty-closeout marker in the render and candidates.closeout_claim_id stays NULL — no claim is fabricated.",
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
            "a supportive or neutral claim is dressed up as the closeout (fabricated disconfirmation)",
            "closeout_claim_id is left set to a placeholder string (stub marker)"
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
                "holo fulcrum verdict <runIdNoDisconfirms> kill --cite <beliefId> --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "candidates.closeout_claim_id IS NULL (marker text 'no disconfirming claim recorded')",
                "dossier renders the literal marker 'Closeout: no disconfirming claim recorded'"
              ],
              "must_not_observe": [
                "no fabricated closeout_claim_id",
                "no invented refute claim row"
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
      "description": "GIVEN a kill that is rejected (uncited), WHEN the rejection returns UNCITED_KILL_REJECTED, THEN no retirement happens: stage unchanged, closeout_claim_id untouched, no closeout rendered, and the dossier regenerates identical to before.",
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
            "a rejected kill still flips the stage to killed (state changed on rejection)",
            "the closeout renders even though the verdict was refused (stubbed gating)"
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
                "holo fulcrum verdict <runId> kill --json (no --cite: rejected)"
              ]
            },
            "end_state": {
              "must_observe": [
                "stdout contains 'UNCITED_KILL_REJECTED'",
                "candidates.stage stays 'contender' (seeded value)",
                "candidates.closeout_claim_id IS NULL (marker text 'no disconfirming claim recorded')"
              ],
              "must_not_observe": [
                "no closeout section added on the rejected kill",
                "no touches row for the rejected requestKey"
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
      "description": "An accepted cited kill retires the candidate, sets closeout_claim_id to the strongest admitted refuting claim, and renders a non-empty Closeout section.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "Every pre-existing belief_scores/claims/relations row is byte-identical after the retirement.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "A kill on a candidate with zero disconfirming claims retires with the explicit empty-closeout marker and closeout_claim_id NULL.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "A rejected (uncited) kill performs no retirement and renders no closeout.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED"
    }
  ]
}
-->
