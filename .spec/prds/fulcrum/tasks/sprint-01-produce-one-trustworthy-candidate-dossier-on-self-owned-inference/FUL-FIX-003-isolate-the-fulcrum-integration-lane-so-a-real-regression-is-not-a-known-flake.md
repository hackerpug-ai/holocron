# FUL-FIX-003: Isolate the Fulcrum integration lane so a real regression is not a known flake

> Status: Backlog
> Assignee: mastra-implementer
> Reviewer: test-quality-reviewer
> Priority: P0
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-003
TYPE:                 FEATURE
POINTS:               8
WAVE:                 R3
PROPOSED BY:          mastra-planner
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

Every Fulcrum integration suite seeds and asserts under its own generated mission_id, resets only its own rows through the sanctioned helper, and the whole lane runs green 5 consecutive times under default parallel vitest workers — with compileResilient deleted.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST derive each suite's mission_id from a per-run unique value — a per-FILE constant is insufficient because the same file runs concurrently under --retry and repeat invocations
- MUST route every ledger reset through resetFulcrumLedger() from FUL-FIX-002, scoped to the suite's own mission_id
- MUST delete compileResilient (fulcrum-mission-contract.test.ts:62-82) — a retry that no longer fires is indistinguishable from one still hiding contention
- MUST prove isolation by running the lane: AC-1's evidence is 5 consecutive WHOLE-LANE runs, not 5 single -t runs
- NEVER serialize the whole integration project as the fix — that hides the coupling and costs every non-Fulcrum suite
- NEVER weaken an assertion, lower an expected count, or add --retry to make a run green
- NEVER modify packages/platform/src/** — tests and test helpers only
- NEVER edit fulcrum-substrate-roles.test.ts — owned by FUL-INFRA-001

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- packages/platform/tests/integration/helpers/fulcrum-test-mission.ts (NEW)
- packages/platform/tests/integration/fulcrum-admission.test.ts (MODIFY — mission scoping and reset path only)
- packages/platform/tests/integration/fulcrum-ledger-contract.test.ts (MODIFY — mission scoping and reset path only)
- packages/platform/tests/integration/fulcrum-mission-contract.test.ts (MODIFY — scoping, reset path, deletion of compileResilient)
- packages/platform/tests/integration/fulcrum-lane-isolation.test.ts (NEW)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): 
- [ ] AC-2: 
- [ ] AC-3: 
- [ ] AC-4: 
- [ ] pnpm test:integration passes + pnpm tsgo --noEmit clean
- [ ] Only writeAllowed files modified (git diff --name-only)

AC-1: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod + a real child vitest process running the whole integration lane
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod + a real child vitest process running the whole integration lane
    NEGATIVE_CONTROL: the suites still share `mission_id = 'dev-revenue'` so a concurrent run reads another suite's rows and the counts differ across the 5 runs; the harness runs a single `-t 'AC-N'` selection instead of the whole lane, so cross-file contention is absent from the measurement; the run count is hardcoded to 1 so an intermittent failure is never sampled; the child process exit codes are ignored and a green report is emitted from a static expectation
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: rewired_fulcrum_lane
        ACTOR:     cli_user
        STEP:      spawn a real child `pnpm vitest run --project integration` process over the whole integration lane, 5 times in sequence
        STEP:      capture each run's exit code, passed count and failed count from the child stdout
        STEP:      collect the set of distinct Fulcrum passed-counts across the 5 runs
        MUST_OBSERVE:     5 child runs completed, each with exit code 0
        MUST_OBSERVE:     the failed count reads 0 in all 5 runs
        MUST_OBSERVE:     the set of distinct Fulcrum passed-counts across the 5 runs has size 1
        MUST_OBSERVE:     the Fulcrum passed-count in every run is greater than 20
        MUST_NOT_OBSERVE: any run reporting a non-zero failed count
        MUST_NOT_OBSERVE: a Fulcrum passed-count of 0 in any run
        MUST_NOT_OBSERVE: fewer than 5 child runs recorded in the captured log
        MUST_NOT_OBSERVE: an empty exit-code list in the captured evidence

AC-2: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod with 2 concurrent seeded mission scopes
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             holdout
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod with 2 concurrent seeded mission scopes
    NEGATIVE_CONTROL: both suites fall back to the shared literal `dev-revenue` so the distinct mission count reads 1 and the isolation claim is unchanged from today; the second scope is seeded but never queried, so cross-contamination is absent from the assertion; the mission id generator is hardcoded to a constant, giving two identical scopes; the concurrency is simulated in-process rather than by two real concurrent connections (mocked pool)
    EVIDENCE:         db_query (required_capture=True)
    CASES:
      - START_REF: two_concurrent_mission_scopes
        ACTOR:     cli_user
        STEP:      seed scope A with 3 admitted claims and scope B with 5 admitted claims, each under its own generated `mission_id`
        STEP:      run both seeds concurrently on 2 distinct connections
        STEP:      SELECT count(*) FROM claims WHERE mission_id = scope A, then the same for scope B
        STEP:      SELECT count(DISTINCT mission_id) FROM claims for the two seeded scopes
        MUST_OBSERVE:     `SELECT count(*) FROM claims WHERE mission_id = scope A` returns 3
        MUST_OBSERVE:     `SELECT count(*) FROM claims WHERE mission_id = scope B` returns 5
        MUST_OBSERVE:     `SELECT count(DISTINCT mission_id)` across the two seeded scopes returns 2
        MUST_OBSERVE:     the 2 generated `mission_id` values are distinct strings and neither equals `dev-revenue`
        MUST_NOT_OBSERVE: `SELECT count(DISTINCT mission_id)` returning 1
        MUST_NOT_OBSERVE: either scope reading a claim count of 0
        MUST_NOT_OBSERVE: a generated `mission_id` equal to the shared default `dev-revenue`
        MUST_NOT_OBSERVE: an empty scope-id list in the captured evidence

AC-3: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod + real filesystem read of the suite file
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod + real filesystem read of the suite file
    NEGATIVE_CONTROL: `compileResilient` is renamed rather than deleted, so the retry is unchanged and the grep passes on a new name; the retry is moved into the shared helper so it is absent from the scanned file but still live; the run count is hardcoded to 1, so a first-attempt failure is never sampled; the file scan reads a static string list instead of the real file on disk
    EVIDENCE:         file_artifact (required_capture=True)
    CASES:
      - START_REF: rewired_fulcrum_lane
        ACTOR:     cli_user
        STEP:      read `fulcrum-mission-contract.test.ts` from disk and count occurrences of `compileResilient` and of `immutable mission template conflict`
        STEP:      run the 5 FUL-PLAT-005 ACs 3 consecutive times in a real child vitest process
        STEP:      capture each AC's attempt count and pass/fail state per run
        MUST_OBSERVE:     the file contains 0 occurrences of `compileResilient`
        MUST_OBSERVE:     the file contains 0 occurrences of the retry predicate `immutable mission template conflict`
        MUST_OBSERVE:     all 5 FUL-PLAT-005 ACs pass in each of the 3 runs
        MUST_OBSERVE:     every AC records exactly 1 attempt per run
        MUST_NOT_OBSERVE: any AC recording more than 1 attempt, which would mean a retry survived
        MUST_NOT_OBSERVE: an empty file read, which would make the 0 counts meaningless
        MUST_NOT_OBSERVE: 0 ACs collected from the child run
        MUST_NOT_OBSERVE: fewer than 3 runs recorded

AC-4: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod with statement logging enabled for the test session
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             holdout
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod with statement logging enabled for the test session
    NEGATIVE_CONTROL: a suite widens the opt-in and issues an unscoped TRUNCATE, leaving the barrier decorative and behaviour unchanged from today; the statement capture is a no-op so the 0 count comes from an empty log rather than from clean behaviour; the scan looks for the literal `TRUNCATE` in the test source instead of in the executed statement log, so a helper-issued TRUNCATE is absent from the result; the reset path is stubbed out entirely so no reset runs and nothing can be observed
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: rewired_fulcrum_lane
        ACTOR:     cli_user
        STEP:      enable statement logging for the test session and run the 3 rewired Fulcrum suites
        STEP:      collect every executed statement matching `TRUNCATE` against the 8 append-only ledger tables
        STEP:      for each collected statement, record whether the enclosing transaction had set `fulcrum.allow_ledger_reset` and which `mission_id` it scoped
        MUST_OBSERVE:     the count of unscoped `TRUNCATE` statements against the 8 ledger tables reads 0
        MUST_OBSERVE:     the total number of statements captured in the log is greater than 100
        MUST_OBSERVE:     every captured reset call names a `mission_id` that is not `dev-revenue`
        MUST_OBSERVE:     the number of distinct `mission_id` values in the captured resets is 3
        MUST_NOT_OBSERVE: an empty statement log, which would make the 0 count meaningless
        MUST_NOT_OBSERVE: a captured `TRUNCATE` with no `mission_id` scope
        MUST_NOT_OBSERVE: 0 reset calls captured across the 3 suites
        MUST_NOT_OBSERVE: a reset scoped to the shared default `dev-revenue`

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: FUL-FIX-002
- Blocks: FUL-FIX-004, FUL-PLAT-003, FUL-PLAT-004

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-FIX-003",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "rewired_fulcrum_lane": {
      "description": "the three landed Fulcrum integration suites after rewiring onto per-run generated mission_id scopes and resetFulcrumLedger(), with compileResilient deleted",
      "seed_method": "migration_fixture",
      "records": [
        "3 Fulcrum suite files present on disk and rewired",
        "migration 0043 applied and `fulcrum.allow_ledger_reset` available",
        "0 occurrences of the literal `dev-revenue` as a hardcoded suite mission_id"
      ]
    },
    "two_concurrent_mission_scopes": {
      "description": "two generated mission scopes seeded through the corpus ingest and admission CLI paths \u2014 scope A with 3 admitted claims, scope B with 5",
      "seed_method": "cli",
      "records": [
        "scope A holds 3 `claims` rows with `status` = 'admitted'",
        "scope B holds 5 `claims` rows with `status` = 'admitted'",
        "the 2 `mission_id` values are distinct and neither is `dev-revenue`"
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
        "verification_service": "real Postgres holocron_nonprod + a real child vitest process running the whole integration lane",
        "negative_control": {
          "would_fail_if": [
            "the suites still share `mission_id = 'dev-revenue'` so a concurrent run reads another suite's rows and the counts differ across the 5 runs",
            "the harness runs a single `-t 'AC-N'` selection instead of the whole lane, so cross-file contention is absent from the measurement",
            "the run count is hardcoded to 1 so an intermittent failure is never sampled",
            "the child process exit codes are ignored and a green report is emitted from a static expectation"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "rewired_fulcrum_lane",
            "action": {
              "actor": "cli_user",
              "steps": [
                "spawn a real child `pnpm vitest run --project integration` process over the whole integration lane, 5 times in sequence",
                "capture each run's exit code, passed count and failed count from the child stdout",
                "collect the set of distinct Fulcrum passed-counts across the 5 runs"
              ]
            },
            "end_state": {
              "must_observe": [
                "5 child runs completed, each with exit code 0",
                "the failed count reads 0 in all 5 runs",
                "the set of distinct Fulcrum passed-counts across the 5 runs has size 1",
                "the Fulcrum passed-count in every run is greater than 20"
              ],
              "must_not_observe": [
                "any run reporting a non-zero failed count",
                "a Fulcrum passed-count of 0 in any run",
                "fewer than 5 child runs recorded in the captured log",
                "an empty exit-code list in the captured evidence"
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
        "tier": "holdout",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real Postgres holocron_nonprod with 2 concurrent seeded mission scopes",
        "negative_control": {
          "would_fail_if": [
            "both suites fall back to the shared literal `dev-revenue` so the distinct mission count reads 1 and the isolation claim is unchanged from today",
            "the second scope is seeded but never queried, so cross-contamination is absent from the assertion",
            "the mission id generator is hardcoded to a constant, giving two identical scopes",
            "the concurrency is simulated in-process rather than by two real concurrent connections (mocked pool)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "two_concurrent_mission_scopes",
            "action": {
              "actor": "cli_user",
              "steps": [
                "seed scope A with 3 admitted claims and scope B with 5 admitted claims, each under its own generated `mission_id`",
                "run both seeds concurrently on 2 distinct connections",
                "SELECT count(*) FROM claims WHERE mission_id = scope A, then the same for scope B",
                "SELECT count(DISTINCT mission_id) FROM claims for the two seeded scopes"
              ]
            },
            "end_state": {
              "must_observe": [
                "`SELECT count(*) FROM claims WHERE mission_id = scope A` returns 3",
                "`SELECT count(*) FROM claims WHERE mission_id = scope B` returns 5",
                "`SELECT count(DISTINCT mission_id)` across the two seeded scopes returns 2",
                "the 2 generated `mission_id` values are distinct strings and neither equals `dev-revenue`"
              ],
              "must_not_observe": [
                "`SELECT count(DISTINCT mission_id)` returning 1",
                "either scope reading a claim count of 0",
                "a generated `mission_id` equal to the shared default `dev-revenue`",
                "an empty scope-id list in the captured evidence"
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
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real Postgres holocron_nonprod + real filesystem read of the suite file",
        "negative_control": {
          "would_fail_if": [
            "`compileResilient` is renamed rather than deleted, so the retry is unchanged and the grep passes on a new name",
            "the retry is moved into the shared helper so it is absent from the scanned file but still live",
            "the run count is hardcoded to 1, so a first-attempt failure is never sampled",
            "the file scan reads a static string list instead of the real file on disk"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "rewired_fulcrum_lane",
            "action": {
              "actor": "cli_user",
              "steps": [
                "read `fulcrum-mission-contract.test.ts` from disk and count occurrences of `compileResilient` and of `immutable mission template conflict`",
                "run the 5 FUL-PLAT-005 ACs 3 consecutive times in a real child vitest process",
                "capture each AC's attempt count and pass/fail state per run"
              ]
            },
            "end_state": {
              "must_observe": [
                "the file contains 0 occurrences of `compileResilient`",
                "the file contains 0 occurrences of the retry predicate `immutable mission template conflict`",
                "all 5 FUL-PLAT-005 ACs pass in each of the 3 runs",
                "every AC records exactly 1 attempt per run"
              ],
              "must_not_observe": [
                "any AC recording more than 1 attempt, which would mean a retry survived",
                "an empty file read, which would make the 0 counts meaningless",
                "0 ACs collected from the child run",
                "fewer than 3 runs recorded"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "primary": false,
      "scenario": {
        "tier": "holdout",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real Postgres holocron_nonprod with statement logging enabled for the test session",
        "negative_control": {
          "would_fail_if": [
            "a suite widens the opt-in and issues an unscoped TRUNCATE, leaving the barrier decorative and behaviour unchanged from today",
            "the statement capture is a no-op so the 0 count comes from an empty log rather than from clean behaviour",
            "the scan looks for the literal `TRUNCATE` in the test source instead of in the executed statement log, so a helper-issued TRUNCATE is absent from the result",
            "the reset path is stubbed out entirely so no reset runs and nothing can be observed"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "rewired_fulcrum_lane",
            "action": {
              "actor": "cli_user",
              "steps": [
                "enable statement logging for the test session and run the 3 rewired Fulcrum suites",
                "collect every executed statement matching `TRUNCATE` against the 8 append-only ledger tables",
                "for each collected statement, record whether the enclosing transaction had set `fulcrum.allow_ledger_reset` and which `mission_id` it scoped"
              ]
            },
            "end_state": {
              "must_observe": [
                "the count of unscoped `TRUNCATE` statements against the 8 ledger tables reads 0",
                "the total number of statements captured in the log is greater than 100",
                "every captured reset call names a `mission_id` that is not `dev-revenue`",
                "the number of distinct `mission_id` values in the captured resets is 3"
              ],
              "must_not_observe": [
                "an empty statement log, which would make the 0 count meaningless",
                "a captured `TRUNCATE` with no `mission_id` scope",
                "0 reset calls captured across the 3 suites",
                "a reset scoped to the shared default `dev-revenue`"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
