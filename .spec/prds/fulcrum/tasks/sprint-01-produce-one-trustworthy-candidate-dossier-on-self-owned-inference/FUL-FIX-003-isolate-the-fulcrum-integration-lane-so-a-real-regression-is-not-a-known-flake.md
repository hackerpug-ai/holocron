# FUL-FIX-003: Isolate the Fulcrum integration lane so a real regression is not a known flake

> Status: ✅ Completed
> Commit: 3a130c80
> Completed: 2026-09-03T05:53:58Z
> Assignee: mastra-implementer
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
RESET_MODEL:          2 (no append-only reset)

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

Every Fulcrum integration suite seeds and asserts under its own generated per-run `mission_id`, never resets the 8 append-only ledger tables, and the three-suite lane runs green 5 consecutive times under default parallel vitest workers — with `compileResilient` deleted. AC-4 observes 0 `TRUNCATE` against those 8 tables and reports every captured `DELETE`/`UPDATE` as a refused `TABLE_APPEND_ONLY` FUL-PLAT-001 barrier probe (captured probe count greater than 0).

--------------------------------------------------------------------------------
CHOSEN RESET MODEL (SPEC-REPAIR-FUL-FIX-003)
--------------------------------------------------------------------------------

**Model 2 — no append-only reset.** Isolation is a unique per-run `mission_id` plus mission-scoped assertions. Do not call `resetFulcrumLedger()`. Today's helper takes no `mission_id` and `TRUNCATE`s all 8 append-only tables; PostgreSQL `TRUNCATE` has no `WHERE`. Migration 0043 unlocks `TRUNCATE` only; 0041 still raises `TABLE_APPEND_ONLY` on `DELETE`/`UPDATE`.

Model 1 (scoped `resetFulcrumLedger(sql, { missionId })` + a GUC-authorized DELETE migration) is out of scope: this task MUST NOT modify `packages/platform/src/**` and MUST NOT edit `fulcrum-ledger-reset.ts`.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST derive each suite's mission_id from a per-run unique value — a per-FILE constant is insufficient because the same file runs concurrently under --retry and repeat invocations
- MUST isolate every suite by that per-run unique mission_id plus mission-scoped assertions. Count admitted claims with `claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id = $1`. Filter ladder rows by `weight_versions.mission_id` / `domain_tier_versions.mission_id`. `claims` has no `mission_id` column.
- MUST keep the FUL-PLAT-001 append-only barrier probes in `fulcrum-ledger-contract.test.ts` (`UPDATE belief_scores SET score`, `DELETE FROM belief_scores`, `UPDATE weight_components SET weight`, `DELETE FROM domain_tiers`) and report each captured hit in the AC-4 statement log; the captured probe count MUST be greater than 0
- MUST delete compileResilient (fulcrum-mission-contract.test.ts:62-82) — a retry that no longer fires is indistinguishable from one still hiding contention
- MUST prove isolation by running the lane: AC-1's evidence is 5 consecutive WHOLE-LANE runs of the three Fulcrum suites (`fulcrum-admission.test.ts`, `fulcrum-ledger-contract.test.ts`, `fulcrum-mission-contract.test.ts`), not 5 single `-t` runs and not `pnpm test:integration` of the entire integration project
- NEVER call `resetFulcrumLedger()` from the three suites or from `fulcrum-lane-isolation.test.ts` — the landed helper issues an unscoped `TRUNCATE` of all 8 tables
- NEVER issue `TRUNCATE` against the 8 append-only ledger tables (`belief_scores`, `weight_versions`, `weight_components`, `domain_tier_versions`, `domain_tiers`, `touches`, `probes`, `claim_evidence_bindings`)
- NEVER drop captured `DELETE`/`UPDATE` against those 8 tables via `isAppendOnlyBarrierProbe` (or any other log filter) to force a 0 count — those statements are refused FUL-PLAT-001 barrier probes and MUST stay in the three-suite lane log
- NEVER use isolation-helper `DELETE`/`UPDATE` against those 8 tables; the only legal captured hits are the four refused FUL-PLAT-001 probe shapes (`UPDATE belief_scores SET score`, `DELETE FROM belief_scores`, `UPDATE weight_components SET weight`, `DELETE FROM domain_tiers`)
- NEVER treat `SET LOCAL fulcrum.allow_ledger_reset` plus an unscoped `TRUNCATE` as isolation
- NEVER stub `resetFulcrumLedger` as a no-op
- NEVER serialize the whole integration project as the fix — that hides the coupling and costs every non-Fulcrum suite
- NEVER weaken an assertion, lower an expected count, or add --retry to make a run green
- NEVER modify packages/platform/src/** — tests and test helpers only
- NEVER edit fulcrum-substrate-roles.test.ts — owned by FUL-INFRA-001

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- packages/platform/tests/integration/helpers/fulcrum-test-mission.ts (NEW)
- packages/platform/tests/integration/fulcrum-admission.test.ts (MODIFY — mission scoping only; no ledger reset)
- packages/platform/tests/integration/fulcrum-ledger-contract.test.ts (MODIFY — mission scoping only; no ledger reset; keep the FUL-PLAT-001 barrier probes)
- packages/platform/tests/integration/fulcrum-mission-contract.test.ts (MODIFY — scoping, deletion of compileResilient; no ledger reset)
- packages/platform/tests/integration/fulcrum-lane-isolation.test.ts (NEW)

**WRITE-PROHIBITED**
- packages/platform/tests/integration/helpers/fulcrum-ledger-reset.ts
- packages/platform/src/**
- packages/platform/src/db/migrations/**
- packages/platform/tests/integration/fulcrum-substrate-roles.test.ts

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): 5 consecutive whole-lane runs of the three Fulcrum suites are green
- [ ] AC-2: admitted claims counted via JOIN `claims` → `candidates.mission_id`
- [ ] AC-3: `compileResilient` deleted (not renamed) and the 5 FUL-PLAT-005 ACs pass on first attempt
- [ ] AC-4: statement log shows 0 `TRUNCATE` against the 8 append-only tables and a captured FUL-PLAT-001 barrier-probe `DELETE`/`UPDATE` count greater than 0
- [ ] the three Fulcrum suite files pass under default parallel vitest workers + `pnpm tsgo --noEmit` clean
- [ ] Only writeAllowed files modified (git diff --name-only)

AC-1: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod + a real child vitest process running the three Fulcrum suites
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod + a real child vitest process running the three Fulcrum suites
    NEGATIVE_CONTROL: the suites still share `mission_id = 'dev-revenue'` so a concurrent run reads another suite's rows and the counts differ across the 5 runs; the harness runs a single `-t 'AC-N'` selection instead of the whole lane, so cross-file contention is absent from the measurement; the child command is `pnpm test:integration` with no file filter so the measurement is the entire ~159-file integration project; the run count is hardcoded to 1 so an intermittent failure is never sampled; the child process exit codes are ignored and a green report is emitted from a static expectation
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: rewired_fulcrum_lane
        ACTOR:     cli_user
        STEP:      spawn a real child `pnpm vitest run --project integration` process whose file list is exactly `packages/platform/tests/integration/fulcrum-admission.test.ts`, `packages/platform/tests/integration/fulcrum-ledger-contract.test.ts`, and `packages/platform/tests/integration/fulcrum-mission-contract.test.ts`, 5 times in sequence, under default parallel vitest workers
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
        MUST_NOT_OBSERVE: a child command of `pnpm test:integration` or `pnpm vitest run --project integration` with no file filter
        MUST_NOT_OBSERVE: the child command includes `--no-file-parallelism` or `--maxWorkers=1` to serialize the whole integration project
        MUST_NOT_OBSERVE: the child command includes `fulcrum-lane-isolation.test.ts`

AC-2: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod with 2 concurrent seeded mission scopes
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             holdout
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod with 2 concurrent seeded mission scopes
    NEGATIVE_CONTROL: both suites fall back to the shared literal `dev-revenue` so the distinct mission count reads 1 and the isolation claim is unchanged from today; the second scope is seeded but never queried, so cross-contamination is absent from the assertion; the mission id generator is hardcoded to a constant, giving two identical scopes; the concurrency is simulated in-process rather than by two real concurrent connections (mocked pool); the query is `SELECT count(*) FROM claims WHERE mission_id = $1` with no JOIN, which cannot run because `claims` has no `mission_id` column
    EVIDENCE:         db_query (required_capture=True)
    CASES:
      - START_REF: two_concurrent_mission_scopes
        ACTOR:     cli_user
        STEP:      seed scope A with 3 admitted claims and scope B with 5 admitted claims, each under its own generated `mission_id`
        STEP:      run both seeds concurrently on 2 distinct connections
        STEP:      run `SELECT count(*) FROM claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id = $1 AND c.status = 'admitted'` with $1 = scope A, then the same with $1 = scope B
        STEP:      run `SELECT count(DISTINCT cand.mission_id) FROM claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id IN ($1, $2) AND c.status = 'admitted'` for the two seeded scopes
        MUST_OBSERVE:     `SELECT count(*) FROM claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id = $1 AND c.status = 'admitted'` with $1 = scope A returns 3
        MUST_OBSERVE:     `SELECT count(*) FROM claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id = $1 AND c.status = 'admitted'` with $1 = scope B returns 5
        MUST_OBSERVE:     `SELECT count(DISTINCT cand.mission_id) FROM claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id IN ($1, $2) AND c.status = 'admitted'` returns 2
        MUST_OBSERVE:     the 2 generated `mission_id` values are distinct strings and neither equals `dev-revenue`
        MUST_NOT_OBSERVE: `SELECT count(*) FROM claims WHERE mission_id = scope A` with no JOIN
        MUST_NOT_OBSERVE: `SELECT count(DISTINCT cand.mission_id)` returning 1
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
    NEGATIVE_CONTROL: a suite issues an unscoped `TRUNCATE` against the 8 ledger tables, leaving behaviour unchanged from today; the statement capture is a no-op so the TRUNCATE 0 count comes from an empty log rather than from clean behaviour; the isolation helper stubs the statement log via `isAppendOnlyBarrierProbe` so the reported DELETE/UPDATE count reads 0; the isolation helper still calls `resetFulcrumLedger()`, so the log is unchanged from today's unscoped TRUNCATE; the 3 suites still share the hardcoded `mission_id` `dev-revenue` so the distinct mission_id count reads 1
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: rewired_fulcrum_lane
        ACTOR:     cli_user
        STEP:      enable statement logging for the test session and run the 3 rewired Fulcrum suites
        STEP:      collect every executed statement matching `TRUNCATE`, `DELETE`, or `UPDATE` against the 8 append-only ledger tables — do not drop FUL-PLAT-001 barrier probes
        STEP:      classify each captured `DELETE`/`UPDATE` against those tables as a refused `TABLE_APPEND_ONLY` FUL-PLAT-001 barrier probe of one of the four shapes in `fulcrum-ledger-contract.test.ts:471-537`
        STEP:      collect the distinct per-run `mission_id` values the 3 suites generated (from the helper return values, not from a hardcoded list)
        MUST_OBSERVE:     the count of `TRUNCATE` statements against the 8 ledger tables reads 0
        MUST_OBSERVE:     the captured count of refused `TABLE_APPEND_ONLY` FUL-PLAT-001 barrier-probe `DELETE`/`UPDATE` statements against the 8 ledger tables is greater than 0
        MUST_OBSERVE:     every captured `DELETE`/`UPDATE` against the 8 ledger tables is one of the four refused `TABLE_APPEND_ONLY` FUL-PLAT-001 barrier-probe shapes: `UPDATE belief_scores SET score`, `DELETE FROM belief_scores`, `UPDATE weight_components SET weight`, `DELETE FROM domain_tiers`
        MUST_OBSERVE:     the total number of statements captured in the log is greater than 100
        MUST_OBSERVE:     the number of distinct generated `mission_id` values from the 3 suites is greater than or equal to 3
        MUST_OBSERVE:     none of those generated `mission_id` values equals `dev-revenue`
        MUST_NOT_OBSERVE: an empty statement log, which would make the TRUNCATE 0 count meaningless
        MUST_NOT_OBSERVE: a captured `TRUNCATE` against any of the 8 ledger tables
        MUST_NOT_OBSERVE: a captured ledger `DELETE`/`UPDATE` whose SQL is not one of `UPDATE belief_scores SET score` / `DELETE FROM belief_scores` / `UPDATE weight_components SET weight` / `DELETE FROM domain_tiers`
        MUST_NOT_OBSERVE: the captured FUL-PLAT-001 barrier-probe count reading 0
        MUST_NOT_OBSERVE: a call to `resetFulcrumLedger()` from the three suites or `fulcrum-lane-isolation.test.ts`
        MUST_NOT_OBSERVE: the number of distinct generated `mission_id` values reading 1
        MUST_NOT_OBSERVE: a generated `mission_id` equal to the shared default `dev-revenue`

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
      "description": "the three landed Fulcrum integration suites after rewiring onto per-run unique mission_id scopes, with compileResilient deleted and with no call to resetFulcrumLedger()",
      "seed_method": "migration_fixture",
      "records": [
        "3 Fulcrum suite files present on disk and rewired",
        "0 calls to resetFulcrumLedger() from the three suites or fulcrum-lane-isolation.test.ts",
        "0 occurrences of the literal `dev-revenue` as a hardcoded suite mission_id",
        "fulcrum-ledger-contract.test.ts still issues the four refused FUL-PLAT-001 barrier probes"
      ]
    },
    "two_concurrent_mission_scopes": {
      "description": "two generated mission scopes seeded through the corpus ingest and admission CLI paths — scope A with 3 admitted claims, scope B with 5",
      "seed_method": "cli",
      "records": [
        "scope A holds 3 `claims` rows with `status` = 'admitted' joined to `candidates.mission_id`",
        "scope B holds 5 `claims` rows with `status` = 'admitted' joined to `candidates.mission_id`",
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
        "verification_service": "real Postgres holocron_nonprod + a real child vitest process running the three Fulcrum suites",
        "negative_control": {
          "would_fail_if": [
            "the suites still share `mission_id = 'dev-revenue'` so a concurrent run reads another suite's rows and the counts differ across the 5 runs",
            "the harness runs a single `-t 'AC-N'` selection instead of the whole lane, so cross-file contention is absent from the measurement",
            "the child command is `pnpm test:integration` with no file filter so the measurement is the entire ~159-file integration project",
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
                "spawn a real child `pnpm vitest run --project integration` process whose file list is exactly `packages/platform/tests/integration/fulcrum-admission.test.ts`, `packages/platform/tests/integration/fulcrum-ledger-contract.test.ts`, and `packages/platform/tests/integration/fulcrum-mission-contract.test.ts`, 5 times in sequence, under default parallel vitest workers",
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
                "an empty exit-code list in the captured evidence",
                "a child command of `pnpm test:integration` or `pnpm vitest run --project integration` with no file filter",
                "the child command includes `--no-file-parallelism` or `--maxWorkers=1` to serialize the whole integration project",
                "the child command includes `fulcrum-lane-isolation.test.ts`"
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
            "the concurrency is simulated in-process rather than by two real concurrent connections (mocked pool)",
            "the query is `SELECT count(*) FROM claims WHERE mission_id = $1` with no JOIN, which cannot run because `claims` has no `mission_id` column"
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
                "run `SELECT count(*) FROM claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id = $1 AND c.status = 'admitted'` with $1 = scope A, then the same with $1 = scope B",
                "run `SELECT count(DISTINCT cand.mission_id) FROM claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id IN ($1, $2) AND c.status = 'admitted'` for the two seeded scopes"
              ]
            },
            "end_state": {
              "must_observe": [
                "`SELECT count(*) FROM claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id = $1 AND c.status = 'admitted'` with $1 = scope A returns 3",
                "`SELECT count(*) FROM claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id = $1 AND c.status = 'admitted'` with $1 = scope B returns 5",
                "`SELECT count(DISTINCT cand.mission_id) FROM claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id IN ($1, $2) AND c.status = 'admitted'` returns 2",
                "the 2 generated `mission_id` values are distinct strings and neither equals `dev-revenue`"
              ],
              "must_not_observe": [
                "`SELECT count(*) FROM claims WHERE mission_id = scope A` with no JOIN",
                "`SELECT count(DISTINCT cand.mission_id)` returning 1",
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
            "a suite issues an unscoped `TRUNCATE` against the 8 ledger tables, leaving behaviour unchanged from today",
            "the statement capture is a no-op so the TRUNCATE 0 count comes from an empty log rather than from clean behaviour",
            "the isolation helper stubs the statement log via `isAppendOnlyBarrierProbe` so the reported DELETE/UPDATE count reads 0",
            "the isolation helper still calls `resetFulcrumLedger()`, so the log is unchanged from today's unscoped TRUNCATE",
            "the 3 suites still share the hardcoded `mission_id` `dev-revenue` so the distinct mission_id count reads 1"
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
                "collect every executed statement matching `TRUNCATE`, `DELETE`, or `UPDATE` against the 8 append-only ledger tables — do not drop FUL-PLAT-001 barrier probes",
                "classify each captured `DELETE`/`UPDATE` against those tables as a refused `TABLE_APPEND_ONLY` FUL-PLAT-001 barrier probe of one of the four shapes in `fulcrum-ledger-contract.test.ts:471-537`",
                "collect the distinct per-run `mission_id` values the 3 suites generated (from the helper return values, not from a hardcoded list)"
              ]
            },
            "end_state": {
              "must_observe": [
                "the count of `TRUNCATE` statements against the 8 ledger tables reads 0",
                "the captured count of refused `TABLE_APPEND_ONLY` FUL-PLAT-001 barrier-probe `DELETE`/`UPDATE` statements against the 8 ledger tables is greater than 0",
                "every captured `DELETE`/`UPDATE` against the 8 ledger tables is one of the four refused `TABLE_APPEND_ONLY` FUL-PLAT-001 barrier-probe shapes: `UPDATE belief_scores SET score`, `DELETE FROM belief_scores`, `UPDATE weight_components SET weight`, `DELETE FROM domain_tiers`",
                "the total number of statements captured in the log is greater than 100",
                "the number of distinct generated `mission_id` values from the 3 suites is greater than or equal to 3",
                "none of those generated `mission_id` values equals `dev-revenue`"
              ],
              "must_not_observe": [
                "an empty statement log, which would make the TRUNCATE 0 count meaningless",
                "a captured `TRUNCATE` against any of the 8 ledger tables",
                "a captured ledger `DELETE`/`UPDATE` whose SQL is not one of `UPDATE belief_scores SET score` / `DELETE FROM belief_scores` / `UPDATE weight_components SET weight` / `DELETE FROM domain_tiers`",
                "the captured FUL-PLAT-001 barrier-probe count reading 0",
                "a call to `resetFulcrumLedger()` from the three suites or `fulcrum-lane-isolation.test.ts`",
                "the number of distinct generated `mission_id` values reading 1",
                "a generated `mission_id` equal to the shared default `dev-revenue`"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
