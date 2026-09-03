# SPEC-REPAIR-FUL-FIX-003-AC-4: Count refused FUL-PLAT-001 probes instead of hiding them

> Status: ✅ Completed
> Commit: 5e031694
> Completed: 2026-09-03T05:53:59Z
> Assignee: mastra-planner
> Priority: P0
> Type: SPEC-REPAIR
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference
> Classification: spec_drift
> TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Depends on: None
> Blocks: FUL-FIX-003

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

FUL-FIX-003 AC-4 observes 0 `TRUNCATE` against the 8 append-only tables, 0 `resetFulcrumLedger()` calls, and reports every captured `DELETE`/`UPDATE` against those tables as a refused `TABLE_APPEND_ONLY` FUL-PLAT-001 barrier probe (the four shapes in `fulcrum-ledger-contract.test.ts:471-537`). The isolation helper must not drop those statements to force a 0 count.

--------------------------------------------------------------------------------
BLOCKER EVIDENCE
--------------------------------------------------------------------------------

FUL-FIX-003 review cycle 2 (GREEN `b9bc3b9b`, mastra-reviewer) NEEDS_FIXES / fakeability_gate on AC-4:

- Harvest `AC-4-seeded-artifact.json` reports `truncate=0 delete=0 update=0 hits=[]`.
- Raw log `statements-39916.jsonl` contains 8 executed statements: `UPDATE belief_scores SET score`, `DELETE FROM belief_scores`, `UPDATE weight_components SET weight`, `DELETE FROM domain_tiers` (2 each), issued by FUL-PLAT-001 barrier probes that MUST stay in the three-suite lane.
- GREEN added `isAppendOnlyBarrierProbe` (`fulcrum-test-mission.ts:141-157`) which `continue`s those statements before the 0-count.

Removing the filter makes current AC-4 (`MUST_OBSERVE` 0 DELETE and 0 UPDATE, `MUST_NOT_OBSERVE` a captured DELETE or UPDATE) fail with no legal way to delete the probes (ledger-contract is WRITE-ALLOWED for mission-scoping only). Hiding the log is a stub.

--------------------------------------------------------------------------------
REPAIR APPLIED
--------------------------------------------------------------------------------

Rewrote FUL-FIX-003 AC-4 (prose + REQUIREMENT-CONTRACT) onto reset model 2 without hiding FUL-PLAT-001 probes:

- `TRUNCATE` against the 8 append-only tables still reads 0.
- Captured `DELETE`/`UPDATE` against those tables MUST be reported (count greater than 0). Each hit is a refused `TABLE_APPEND_ONLY` FUL-PLAT-001 barrier probe of one of the four shapes in `fulcrum-ledger-contract.test.ts:471-537`: `UPDATE belief_scores SET score`, `DELETE FROM belief_scores`, `UPDATE weight_components SET weight`, `DELETE FROM domain_tiers`.
- AC-4 no longer requires unconditional 0 `DELETE` and 0 `UPDATE`.
- Negative control still fails on an empty log, unscoped `TRUNCATE`, `resetFulcrumLedger()`, and `isAppendOnlyBarrierProbe` filtering the log to emit 0.
- AC-1/AC-2/AC-3 oracles, `compileResilient` deletion, per-run unique `mission_id`, and reset model 2 are unchanged.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS
--------------------------------------------------------------------------------

**MUST**

- Keep reset model 2: unique per-run `mission_id`, never call `resetFulcrumLedger()`, never unscoped `TRUNCATE`.
- Reword AC-4 so:
  - `TRUNCATE` against the 8 tables reads 0
  - every captured `DELETE`/`UPDATE` against the 8 tables is one of the four refused FUL-PLAT-001 probe shapes and the captured count of those probes is greater than 0 (the 8-hit log is the proof they were not hidden)
  - statement log is non-empty (>100 statements)
  - distinct generated `mission_id` values ≥ 3 and none equal `dev-revenue`
- Negative control must still catch: empty log, unscoped TRUNCATE, `resetFulcrumLedger()`, filtering the log to emit 0 DELETE/UPDATE.
- validate_scenario.py on repaired FUL-FIX-003 must exit 0 with ok true.
- Keep AC-1/AC-2/AC-3 oracles and compileResilient deletion.

**NEVER**

- Never edit product code or tests. Only FUL-FIX-003.md and this SPEC-REPAIR file.
- Never keep AC-4 requiring 0 captured DELETE/UPDATE while the three-suite lane still contains FUL-PLAT-001 barrier probes.
- Never authorize hiding statements via `isAppendOnlyBarrierProbe`.

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**

- `.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/SPEC-REPAIR-FUL-FIX-003-AC-4.md`
- `.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/FUL-FIX-003-isolate-the-fulcrum-integration-lane-so-a-real-regression-is-not-a-known-flake.md`

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1: FUL-FIX-003 AC-4 observes 0 TRUNCATE, reports refused barrier probes, and validate_scenario exits 0

AC-1:

  TEST_TIER:            unit
  VERIFICATION_SERVICE: on-disk FUL-FIX-003 task contract + canonical validate_scenario.py
  TDD_STATE:            skipped

  SCENARIO:
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          FUL-FIX-003 task file on disk
    NEGATIVE_CONTROL: AC-4 still requires 0 captured DELETE/UPDATE so the helper must stub the log; validate_scenario skipped
    EVIDENCE:         file_artifact
    CASES:
      - START_REF: ac4_hides_barrier_probes
        ACTOR:     planner
        STEP:      rewrite FUL-FIX-003 AC-4 must_observe / must_not_observe
        STEP:      validate_scenario the repaired contract
        MUST_OBSERVE:     AC-4 still requires `TRUNCATE` count 0 against the 8 tables
        MUST_OBSERVE:     AC-4 requires the captured FUL-PLAT-001 barrier-probe count to be greater than 0
        MUST_OBSERVE:     AC-4 no longer requires the literal `the count of DELETE statements against the 8 ledger tables reads 0` as an unconditional 0
        MUST_OBSERVE:     validate_scenario.py exits 0 with ok true
        MUST_NOT_OBSERVE: empty WRITE-ALLOWED list
        MUST_NOT_OBSERVE: AC-4 still forbidding any captured DELETE via `MUST_NOT_OBSERVE: a captured DELETE or UPDATE against any of the 8 ledger tables`
        MUST_NOT_OBSERVE: validate_scenario non-zero
        MUST_NOT_OBSERVE: product-code paths in the git diff

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: None
- Blocks: FUL-FIX-003

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "SPEC-REPAIR-FUL-FIX-003-AC-4",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": false,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false
  },
  "fixtures": {
    "ac4_hides_barrier_probes": {
      "description": "FUL-FIX-003 AC-4 requires 0 DELETE and 0 UPDATE against the 8 append-only tables while the three-suite lane still issues refused FUL-PLAT-001 barrier probes",
      "seed_method": "migration_fixture",
      "records": [
        "AC-4 must_observe includes the count of DELETE statements against the 8 ledger tables reads 0",
        "fulcrum-ledger-contract.test.ts still contains UPDATE belief_scores SET score barrier probes"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "scenario": {
        "tier": "visible",
        "test_tier": "unit",
        "primary": true,
        "unit_test_justified": "UNIT_TEST_JUSTIFIED: This task involves pure contract-text repair with zero product I/O — unit tests justified because the proof is the on-disk FUL-FIX-003 markdown + validate_scenario.py.",
        "topology": "single-node",
        "verification_service": "on-disk FUL-FIX-003 task contract + canonical validate_scenario.py",
        "negative_control": {
          "would_fail_if": [
            "AC-4 still requires 0 captured DELETE/UPDATE so the helper must stub the log",
            "validate_scenario skipped"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "ac4_hides_barrier_probes",
            "action": {
              "actor": "planner",
              "steps": [
                "rewrite FUL-FIX-003 AC-4 must_observe / must_not_observe",
                "validate_scenario the repaired contract"
              ]
            },
            "end_state": {
              "must_observe": [
                "AC-4 still requires `TRUNCATE` count 0 against the 8 tables",
                "AC-4 requires the captured FUL-PLAT-001 barrier-probe count to be greater than 0",
                "AC-4 no longer requires the literal `the count of DELETE statements against the 8 ledger tables reads 0` as an unconditional 0",
                "validate_scenario.py exits 0 with ok true"
              ],
              "must_not_observe": [
                "empty WRITE-ALLOWED list",
                "AC-4 still forbidding any captured DELETE via MUST_NOT_OBSERVE a captured DELETE or UPDATE against any of the 8 ledger tables",
                "validate_scenario non-zero",
                "product-code paths in the git diff"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
