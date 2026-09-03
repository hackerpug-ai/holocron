# FUL-FIX-004: Make every Fulcrum platform suite fail closed instead of skipping to green

> Status: ✅ Completed
> Commit: bf872cae
> Completed: 2026-09-03T05:53:58Z
> Assignee: mastra-implementer
> Priority: P0
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-004
TYPE:                 FEATURE
POINTS:               3
WAVE:                 R4
PROPOSED BY:          mastra-planner
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------



--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------


--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- packages/platform/tests/integration/fulcrum-mission-contract.test.ts (MODIFY — guard placement only)
- packages/platform/tests/integration/helpers/require-platform-it.ts (NEW)
- packages/platform/tests/integration/fulcrum-fail-closed.test.ts (NEW)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): 
- [ ] AC-2: 
- [ ] AC-3: 
- [ ] pnpm test:integration passes + pnpm tsgo --noEmit clean
- [ ] Only writeAllowed files modified (git diff --name-only)

AC-1: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real child vitest process with PLATFORM_IT removed from its environment
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real child vitest process with PLATFORM_IT removed from its environment
    NEGATIVE_CONTROL: the `itLive = PLATFORM_IT ? it : it.skip` construct is unchanged so the child exits 0 reporting 5 skipped-green tests; the guard is placed inside each `it` body so the file still registers and reports passing tests; the child process is mocked and its exit code is asserted from a static expectation; `ensureRedTestEnvironment` is imported but the early `return` before it is not removed
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: rewired_mission_contract_suite
        ACTOR:     cli_user
        STEP:      spawn a real child `pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-mission-contract.test.ts` with `PLATFORM_IT` deleted from the child environment
        STEP:      capture the child's exit code, stdout and stderr
        STEP:      parse the reported passed, failed and skipped counts from the child output
        MUST_OBSERVE:     the child exit code is 1
        MUST_OBSERVE:     the captured output contains the literal `refusing skip-to-green`
        MUST_OBSERVE:     the reported skipped count reads 0
        MUST_OBSERVE:     the reported passed count reads 0
        MUST_OBSERVE:     the captured stdout is longer than 200 characters, proving the child actually ran
        MUST_NOT_OBSERVE: a child exit code of 0
        MUST_NOT_OBSERVE: a reported skipped count of 5
        MUST_NOT_OBSERVE: the literal `Tests 5 skipped (5)` in the captured output
        MUST_NOT_OBSERVE: an empty captured stdout

AC-2: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real child vitest process + real Postgres holocron_nonprod
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real child vitest process + real Postgres holocron_nonprod
    NEGATIVE_CONTROL: the fail-closed guard is too broad and refuses even with `PLATFORM_IT=1`, so the suite is effectively deleted; the assertion counter is omitted so a passing-but-empty test is indistinguishable from a real one; the child result is read from a static fixture instead of the real process output; the AC count is hardcoded to 1 so 4 missing ACs go unnoticed
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: rewired_mission_contract_suite
        ACTOR:     cli_user
        STEP:      spawn a real child vitest run of the suite with `PLATFORM_IT=1` and a live `DATABASE_URL`
        STEP:      capture the child's exit code and the per-test pass/fail state
        STEP:      capture the executed assertion count for each of the 5 named ACs
        MUST_OBSERVE:     the child exit code is 0
        MUST_OBSERVE:     5 tests named `AC-1` through `AC-5` are reported as passed
        MUST_OBSERVE:     the reported skipped count reads 0
        MUST_OBSERVE:     every one of the 5 ACs records an executed assertion count of at least 1
        MUST_NOT_OBSERVE: any of the 5 ACs recording an executed assertion count of 0
        MUST_NOT_OBSERVE: a reported skipped count greater than 0
        MUST_NOT_OBSERVE: an empty per-test result list
        MUST_NOT_OBSERVE: fewer than 5 ACs collected

AC-3: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real filesystem read of the owned Fulcrum suite files
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             holdout
    TOPOLOGY:         single-node
    SERVICE:          real filesystem read of the owned Fulcrum suite files
    NEGATIVE_CONTROL: the skip construct is renamed rather than removed, so the literal grep passes while the behaviour is unchanged; the scan reads a static string list instead of the file on disk; the scanned file list is empty so every count trivially reads 0; the early return is moved one line later, leaving `ensureRedTestEnvironment` still unreachable
    EVIDENCE:         file_artifact (required_capture=True)
    CASES:
      - START_REF: rewired_mission_contract_suite
        ACTOR:     cli_user
        STEP:      read `fulcrum-mission-contract.test.ts` from disk
        STEP:      count occurrences of `it.skip`, of `PLATFORM_IT ? it` and of `ensureRedTestEnvironment`
        STEP:      assert the first `ensureRedTestEnvironment` call is not preceded by an unconditional `return` inside the same block
        MUST_OBSERVE:     the file contains 0 occurrences of `it.skip`
        MUST_OBSERVE:     the file contains 0 occurrences of the construct `PLATFORM_IT ? it`
        MUST_OBSERVE:     the file contains at least 1 reachable call to `ensureRedTestEnvironment`
        MUST_OBSERVE:     the scanned file is longer than 100 lines
        MUST_NOT_OBSERVE: an empty file read, which would make the 0 counts meaningless
        MUST_NOT_OBSERVE: 0 occurrences of `ensureRedTestEnvironment`, which would mean the helper was deleted rather than reached
        MUST_NOT_OBSERVE: an `it.skip` occurrence anywhere in the scanned file
        MUST_NOT_OBSERVE: a `return` statement guarding the `ensureRedTestEnvironment` call

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: FUL-FIX-003
- Blocks: None

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-FIX-004",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "rewired_mission_contract_suite": {
      "description": "fulcrum-mission-contract.test.ts after the guard is moved so ensureRedTestEnvironment runs before any test registers, with the itLive skip construct removed",
      "seed_method": "migration_fixture",
      "records": [
        "the suite file is present on disk and longer than 100 lines",
        "0 occurrences of `it.skip` in the file",
        "at least 1 reachable `ensureRedTestEnvironment` call"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "primary": true,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": true,
        "topology": "single-node",
        "verification_service": "real child vitest process with PLATFORM_IT removed from its environment",
        "negative_control": {
          "would_fail_if": [
            "the `itLive = PLATFORM_IT ? it : it.skip` construct is unchanged so the child exits 0 reporting 5 skipped-green tests",
            "the guard is placed inside each `it` body so the file still registers and reports passing tests",
            "the child process is mocked and its exit code is asserted from a static expectation",
            "`ensureRedTestEnvironment` is imported but the early `return` before it is not removed"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "rewired_mission_contract_suite",
            "action": {
              "actor": "cli_user",
              "steps": [
                "spawn a real child `pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-mission-contract.test.ts` with `PLATFORM_IT` deleted from the child environment",
                "capture the child's exit code, stdout and stderr",
                "parse the reported passed, failed and skipped counts from the child output"
              ]
            },
            "end_state": {
              "must_observe": [
                "the child exit code is 1",
                "the captured output contains the literal `refusing skip-to-green`",
                "the reported skipped count reads 0",
                "the reported passed count reads 0",
                "the captured stdout is longer than 200 characters, proving the child actually ran"
              ],
              "must_not_observe": [
                "a child exit code of 0",
                "a reported skipped count of 5",
                "the literal `Tests 5 skipped (5)` in the captured output",
                "an empty captured stdout"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "primary": false,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real child vitest process + real Postgres holocron_nonprod",
        "negative_control": {
          "would_fail_if": [
            "the fail-closed guard is too broad and refuses even with `PLATFORM_IT=1`, so the suite is effectively deleted",
            "the assertion counter is omitted so a passing-but-empty test is indistinguishable from a real one",
            "the child result is read from a static fixture instead of the real process output",
            "the AC count is hardcoded to 1 so 4 missing ACs go unnoticed"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "rewired_mission_contract_suite",
            "action": {
              "actor": "cli_user",
              "steps": [
                "spawn a real child vitest run of the suite with `PLATFORM_IT=1` and a live `DATABASE_URL`",
                "capture the child's exit code and the per-test pass/fail state",
                "capture the executed assertion count for each of the 5 named ACs"
              ]
            },
            "end_state": {
              "must_observe": [
                "the child exit code is 0",
                "5 tests named `AC-1` through `AC-5` are reported as passed",
                "the reported skipped count reads 0",
                "every one of the 5 ACs records an executed assertion count of at least 1"
              ],
              "must_not_observe": [
                "any of the 5 ACs recording an executed assertion count of 0",
                "a reported skipped count greater than 0",
                "an empty per-test result list",
                "fewer than 5 ACs collected"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "primary": false,
      "scenario": {
        "tier": "holdout",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real filesystem read of the owned Fulcrum suite files",
        "negative_control": {
          "would_fail_if": [
            "the skip construct is renamed rather than removed, so the literal grep passes while the behaviour is unchanged",
            "the scan reads a static string list instead of the file on disk",
            "the scanned file list is empty so every count trivially reads 0",
            "the early return is moved one line later, leaving `ensureRedTestEnvironment` still unreachable"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "rewired_mission_contract_suite",
            "action": {
              "actor": "cli_user",
              "steps": [
                "read `fulcrum-mission-contract.test.ts` from disk",
                "count occurrences of `it.skip`, of `PLATFORM_IT ? it` and of `ensureRedTestEnvironment`",
                "assert the first `ensureRedTestEnvironment` call is not preceded by an unconditional `return` inside the same block"
              ]
            },
            "end_state": {
              "must_observe": [
                "the file contains 0 occurrences of `it.skip`",
                "the file contains 0 occurrences of the construct `PLATFORM_IT ? it`",
                "the file contains at least 1 reachable call to `ensureRedTestEnvironment`",
                "the scanned file is longer than 100 lines"
              ],
              "must_not_observe": [
                "an empty file read, which would make the 0 counts meaningless",
                "0 occurrences of `ensureRedTestEnvironment`, which would mean the helper was deleted rather than reached",
                "an `it.skip` occurrence anywhere in the scanned file",
                "a `return` statement guarding the `ensureRedTestEnvironment` call"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
