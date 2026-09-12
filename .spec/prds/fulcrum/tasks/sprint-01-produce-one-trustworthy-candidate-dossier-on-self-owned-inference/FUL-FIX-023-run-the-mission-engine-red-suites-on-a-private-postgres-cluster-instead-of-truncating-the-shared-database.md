# FUL-FIX-023: Run the mission-engine RED suites on a private Postgres cluster instead of truncating the shared database

> Status: Backlog
> Assignee: mastra-implementer · Reviewer: mastra-reviewer + test-quality-reviewer
> Priority: P0 · Points: 5 · Wave: RC0
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference
> Planned by: FUL01-RECONCILE (mastra-planner), 2026-09-12 · Context: [FUL01-RECONCILIATION.md](./FUL01-RECONCILIATION.md)

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-023
TYPE:                 FEATURE
POINTS:               5
WAVE:                 RC0
PROPOSED BY:          mastra-planner (FUL01-RECONCILE)
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

`truncateMissionTables()` can only empty a private Postgres 18 cluster that the running test process started for itself, with a database named `holocron_nonprod`. `mission-engine-red.test.ts` and every other suite that reaches it run on that cluster, and the shared `holocron_nonprod` on 127.0.0.1:5432 keeps its mission rows whatever the caller environment points at.

--------------------------------------------------------------------------------
WHY (evidence at HEAD ad73d75aa)
--------------------------------------------------------------------------------

- `mission-engine-red.test.ts` empties every mission table before each test (`beforeEach`, lines 473-475) and again in the `fulcrum-alias-uses-existing-template` case (line 4069), through `truncateMissionTables()` (`packages/platform/tests/integration/mission-red.helpers.ts:680-692`): one `TRUNCATE … RESTART IDENTITY CASCADE` on whatever `DATABASE_URL` resolves to.
- That URL is fixed at import time from the caller environment and defaults to the shared cluster (`mission-red.helpers.ts:39-50`). `ensureRedTestEnvironment()` exports it to child processes (`:575-590`). The only guard checks the database name (`packages/platform/src/db/connection.ts:123-141`), and the shared `postgres://127.0.0.1:5432/holocron_nonprod` passes it.
- The truncation is shared, not local. `truncateMissionTables()` has 16 call sites in 12 test files, and `resetMissionState()` (`pipes-4-red.helpers.ts:93-95`) reaches it from 4 more suites. Every sprint-01 task finishes with `pnpm test:integration`, which runs all 16 suites against the database the Fulcrum gate uses. Moving only one suite would leave the collision in place.
- Sprint 04's harness does not fit: `createFulcrumTestContext` creates `holocron_fulcrum_s04_*` databases on the shared cluster (`tests/harness/fulcrum-fixtures.ts:86-94,185-243`), and these suites require the name `holocron_nonprod`. `startPostgresCluster` (`packages/platform/src/cutover/isolated-lifecycle.ts:166-251`) already starts a Postgres 18 cluster on a free port, creates `holocron_nonprod`, and migrates it, but it is not exported.
- The shared-database collision has two sources. Web-client sprint-06 task FIX-GATE06-5 owns the `seed:e2e --reset` source; this task owns the Fulcrum source.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST: Start the private cluster through `startPostgresCluster` (`packages/platform/src/cutover/isolated-lifecycle.ts:166-251`, exported by this task with no behavior change): Postgres 18 binaries, a free port, database `holocron_nonprod`, migrations applied.
- MUST: Start it inside `ensureRedTestEnvironment()` (`mission-red.helpers.ts:575`) before anything reads the database, and point `DATABASE_URL`, `DATABASE_URL_OWNER`, and the helper's exported URL binding at it, so `withSql`, `runHolo`, and every child process use it.
- MUST: Make `truncateMissionTables()` refuse with `MISSION_TRUNCATE_OUTSIDE_PRIVATE_CLUSTER`, before any SQL runs, when its target is not the cluster this process started. Compare host, port, and the recorded data directory, not the database name.
- MUST: Stop the cluster and remove its data directory after the suite, including when a test fails or the process is interrupted. Kill the whole process group.
- NEVER: Connect to 127.0.0.1:5432 for any truncation, and never set `HOLO_DANGEROUS_ALLOW_PROD_DB`.
- NEVER: Weaken the name guard in `packages/platform/src/db/connection.ts`, or edit `packages/platform/src/db/seed-e2e.ts` (FIX-GATE06-5 owns it) or `tests/harness/**` (sprint 04).
- NEVER: Create sentinel or setup rows with hand-written SQL; use the real `bin/holo` CLI. Never add `.skip` to a suite.
- STRICTLY: Change a caller suite only to `await ensureRedTestEnvironment()` before its first truncation, where it does not already.

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- packages/platform/tests/integration/mission-red.helpers.ts (MODIFY — private-cluster start in `ensureRedTestEnvironment`, rebinding of the exported `DATABASE_URL`, the truncation refusal, teardown)
- packages/platform/tests/integration/helpers/private-nonprod-cluster.ts (NEW — start, ownership record, stop)
- packages/platform/src/cutover/isolated-lifecycle.ts (MODIFY — add `export` to `startPostgresCluster` only)
- packages/platform/tests/integration/mission-red-private-cluster.test.ts (NEW — the AC-1 to AC-4 proof)
- packages/platform/tests/integration/mission-engine-red.test.ts (MODIFY — only if its setup must change to reach the private cluster)
- packages/platform/tests/integration/{evidence-research-template, sprint31-pipeline-real-retrieval, business-report-template, gate-fix-s22-infer-trace-runid, redhat-fix-1-cap-emb-retrieve, redhat-fix-2-cli-idempotency-defaults, redhat-fix-3-infer-trace, redhat-fix-4-subscriptions-no-claims, redhat-fix-5-behavioral-green-fleet-down, pipeline-templates, sprint28-fire-drill-mission-contract, red-evidence-research, red-business-report, red-whatsnew, red-sub-workflow-publish}.test.ts (MODIFY — only to `await ensureRedTestEnvironment()` before the first truncation, where missing)
- .tmp/FUL-FIX-023/** (evidence)

**WRITE-PROHIBITED**
- packages/platform/src/db/connection.ts
- packages/platform/src/db/seed-e2e.ts (web-client FIX-GATE06-5)
- packages/platform/src/db/migrations/**
- tests/harness/** (sprint 04)
- packages/platform/tests/integration/pipes-4-red.helpers.ts (it reaches the refusal through `truncateMissionTables()`; no change needed)

--------------------------------------------------------------------------------
GATE MAPPING
--------------------------------------------------------------------------------

- Steps 1 and 3: no `pnpm test:integration` run during implementation, review, or the rerun can empty `mission_runs` in the shared database between gate steps.
- Hard prerequisite of the gate rerun (pre-step 1 in FUL01-RECONCILIATION.md).

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): mission-engine-red runs on its own cluster and leaves the database its caller points at untouched
- [ ] AC-2: truncateMissionTables refuses any database the process did not start
- [ ] AC-3: Every other suite that reaches truncateMissionTables behaves as before and leaves the caller database untouched
- [ ] AC-4: Private clusters are torn down after success and after interruption
- [ ] `pnpm test:integration` passes and `pnpm tsgo --noEmit` is clean
- [ ] Only WRITE-ALLOWED files modified (`git diff --name-only`)

AC-1: mission-engine-red runs on its own cluster and leaves the database its caller points at untouched [PRIMARY]
  GIVEN: a stand-in for the shared database: private cluster B started by the proof test, holding one real failed mission run created by `bin/holo fulcrum` with `FLEET_URL=http://127.0.0.1:9/v1`; and a baseline of passed and failed test names recorded by running the pre-change suite against another private cluster (`.tmp/FUL-FIX-023/baseline/`)
  WHEN:  the proof test spawns a real child `pnpm vitest run --project integration packages/platform/tests/integration/mission-engine-red.test.ts` with `PLATFORM_IT=1`, the `HOLO_KEY_*` test keys, and `DATABASE_URL` and `DATABASE_URL_OWNER` pointed at cluster B
  THEN:  cluster B keeps the sentinel run and every mission_* count; the suite artifact `suite-truncated-mission-tables.json` names a port that is neither B's nor 5432; no test that passed in the baseline fails

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real child vitest process + two real private Postgres 18 clusters named holocron_nonprod + real bin/holo CLI
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/mission-red-private-cluster.test.ts -t 'AC-1'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real child vitest process + two real private Postgres 18 clusters named holocron_nonprod + real bin/holo CLI
    NEGATIVE_CONTROL: would fail if the suite still truncates whatever DATABASE_URL names, so the sentinel run in B disappears; the private cluster starts but withSql or child CLI processes keep the import-time URL; the baseline is recorded after the change, which hides a newly failing test; the sentinel is inserted with hand-written SQL instead of the real CLI
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: standin_cluster_with_sentinel
        ACTOR:     cli_user
        STEP:      start cluster B with startPostgresCluster, then run `bin/holo fulcrum '<per-run goal>' --idempotency-key ful-fix-023-sentinel-<ts> --json` with DATABASE_URL=B and FLEET_URL=http://127.0.0.1:9/v1
        STEP:      record count(*) for every mission_* table in B and the sentinel run id
        STEP:      spawn the child vitest run with DATABASE_URL and DATABASE_URL_OWNER set to B; capture its exit code, per-test results, and suite artifacts
        STEP:      record the same counts in B again
        MUST_OBSERVE:     the sentinel run still exists in B with status failed
        MUST_OBSERVE:     every recorded mission_* count in B is unchanged
        MUST_OBSERVE:     suite-truncated-mission-tables.json names a port different from B and from 5432
        MUST_OBSERVE:     every test that passed in the baseline passes again
        MUST_OBSERVE:     the child reports 0 skipped tests
        MUST_NOT_OBSERVE: 0 mission_runs rows in B after the child run
        MUST_NOT_OBSERVE: a truncation artifact naming B's port or 5432
        MUST_NOT_OBSERVE: a test that passed in the baseline now failing

AC-2: truncateMissionTables refuses any database the process did not start
  GIVEN: cluster B with its sentinel run, and a fresh process that points the helper at B without calling ensureRedTestEnvironment()
  WHEN:  the proof test calls truncateMissionTables() in that process
  THEN:  the call throws MISSION_TRUNCATE_OUTSIDE_PRIVATE_CLUSTER before any SQL runs and B keeps every row; on the pre-change code the same call empties B (RED, saved under .tmp/FUL-FIX-023/red/)

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real private Postgres 18 cluster + real helper module in a real child process
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/mission-red-private-cluster.test.ts -t 'AC-2'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real private Postgres 18 cluster + real helper module in a real child process
    NEGATIVE_CONTROL: would fail if the refusal compares only the database name, which the shared cluster also passes; the refusal fires after TRUNCATE has already run; no RED capture exists, so the guard was never shown to matter
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: standin_cluster_with_sentinel
        ACTOR:     cli_user
        STEP:      in a fresh child process with DATABASE_URL=B, import the helper and call truncateMissionTables() without ensureRedTestEnvironment()
        STEP:      capture the error
        STEP:      count mission_runs rows in B and read the sentinel run
        MUST_OBSERVE:     errorCode `MISSION_TRUNCATE_OUTSIDE_PRIVATE_CLUSTER`
        MUST_OBSERVE:     the sentinel run still exists in B
        MUST_OBSERVE:     a RED log under .tmp/FUL-FIX-023/red/ in which the pre-change call emptied B
        MUST_NOT_OBSERVE: a resolved promise from truncateMissionTables()
        MUST_NOT_OBSERVE: 0 mission_runs rows in B

AC-3: Every other suite that reaches truncateMissionTables behaves as before and leaves the caller database untouched
  GIVEN: cluster B with its sentinel run, and per-suite baselines for the 15 other suites recorded on pre-change code against a private cluster
  WHEN:  the proof test runs each of the 15 suites (the 11 remaining direct callers and the 4 resetMissionState callers) as a real child vitest process with DATABASE_URL and DATABASE_URL_OWNER pointed at B
  THEN:  B keeps its sentinel run and mission_* counts after every suite, and no suite has a test that passed in its baseline and now fails

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real child vitest processes + real private Postgres 18 clusters
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/mission-red-private-cluster.test.ts -t 'AC-3'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real child vitest processes + real private Postgres 18 clusters
    NEGATIVE_CONTROL: would fail if only mission-engine-red was moved, so a sibling suite still truncates B; a suite is skipped or filtered out to keep the run green; a baseline comes from a different commit than the task base
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: standin_cluster_with_sentinel
        ACTOR:     cli_user
        STEP:      for each of: evidence-research-template, sprint31-pipeline-real-retrieval, business-report-template, gate-fix-s22-infer-trace-runid, redhat-fix-1-cap-emb-retrieve, redhat-fix-2-cli-idempotency-defaults, redhat-fix-3-infer-trace, redhat-fix-4-subscriptions-no-claims, redhat-fix-5-behavioral-green-fleet-down, pipeline-templates, sprint28-fire-drill-mission-contract, red-evidence-research, red-business-report, red-whatsnew, red-sub-workflow-publish, spawn the child vitest run with DATABASE_URL and DATABASE_URL_OWNER set to B
        STEP:      after each suite, count mission_* rows in B and read the sentinel run
        STEP:      compare each suite result with its baseline and save the table to .tmp/FUL-FIX-023/green/suites.json
        MUST_OBSERVE:     15 suite runs recorded
        MUST_OBSERVE:     the sentinel run and every mission_* count in B unchanged after each run
        MUST_OBSERVE:     no test that passed in its baseline now fails
        MUST_NOT_OBSERVE: fewer than 15 suite runs
        MUST_NOT_OBSERVE: a suite with 0 collected tests
        MUST_NOT_OBSERVE: a changed mission_* count in B

AC-4: Private clusters are torn down after success and after interruption
  GIVEN: the proof test records every data directory and postmaster PID the helper starts
  WHEN:  one child suite finishes normally, and a second child suite receives SIGTERM on its process group after its cluster is up
  THEN:  within 30 seconds of each exit, no recorded postmaster PID is alive and no recorded data directory remains

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real private Postgres 18 clusters + real child processes
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/mission-red-private-cluster.test.ts -t 'AC-4'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real private Postgres 18 clusters + real child processes
    NEGATIVE_CONTROL: would fail if teardown runs only in afterAll, so an interrupted suite leaks its cluster; the helper kills only the parent PID and leaves the postmaster running; teardown removes a data directory it did not create
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: recorded_private_clusters
        ACTOR:     cli_user
        STEP:      run one passing child suite and record its cluster data directory and PID
        STEP:      start a second child suite, send SIGTERM to its process group once its cluster is up, and record its data directory and PID
        STEP:      poll `kill -0 <pid>` and the recorded data directories for up to 30 seconds
        MUST_OBSERVE:     every recorded PID reports not alive
        MUST_OBSERVE:     every recorded data directory is absent
        MUST_OBSERVE:     no data directory outside the recorded set was removed
        MUST_NOT_OBSERVE: a postgres process whose -D matches a recorded data directory
        MUST_NOT_OBSERVE: a recorded data directory still on disk after 30 seconds

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: none. Land first (RC0): every later task runs `pnpm test:integration`.
- Blocks: FUL-FIX-022 (same test file), every RC1+ task that runs `pnpm test:integration`, the gate rerun (pre-step 1)
- Waits for sprint 04: none (tests/harness is read-only for this task)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-FIX-023",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "standin_cluster_with_sentinel": {
      "description": "private Postgres 18 cluster B (database holocron_nonprod, free port) started by the proof test, holding one failed mission run created by the real bin/holo CLI with the embed role on a closed loopback port",
      "seed_method": "cli",
      "records": [
        "1 mission_runs row with status failed and idempotency key ful-fix-023-sentinel-<ts>"
      ]
    },
    "recorded_private_clusters": {
      "description": "the data directories and postmaster PIDs the helper reports for each child suite",
      "seed_method": "cli",
      "records": [
        "1 data directory and 1 PID per child suite"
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
        "verification_service": "real child vitest process + two real private Postgres 18 clusters named holocron_nonprod + real bin/holo CLI",
        "negative_control": {
          "would_fail_if": [
            "the suite still truncates whatever DATABASE_URL names, so the sentinel run in B disappears",
            "the private cluster starts but withSql or child CLI processes keep the import-time URL",
            "the baseline is recorded after the change, which hides a newly failing test",
            "the sentinel is inserted with hand-written SQL instead of the real CLI"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "standin_cluster_with_sentinel",
            "action": {
              "actor": "cli_user",
              "steps": [
                "start cluster B with startPostgresCluster, then run `bin/holo fulcrum '<per-run goal>' --idempotency-key ful-fix-023-sentinel-<ts> --json` with DATABASE_URL=B and FLEET_URL=http://127.0.0.1:9/v1",
                "record count(*) for every mission_* table in B and the sentinel run id",
                "spawn the child vitest run with DATABASE_URL and DATABASE_URL_OWNER set to B; capture its exit code, per-test results, and suite artifacts",
                "record the same counts in B again"
              ]
            },
            "end_state": {
              "must_observe": [
                "the sentinel run still exists in B with status failed",
                "every recorded mission_* count in B is unchanged",
                "suite-truncated-mission-tables.json names a port different from B and from 5432",
                "every test that passed in the baseline passes again",
                "the child reports 0 skipped tests"
              ],
              "must_not_observe": [
                "0 mission_runs rows in B after the child run",
                "a truncation artifact naming B's port or 5432",
                "a test that passed in the baseline now failing"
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
        "verification_service": "real private Postgres 18 cluster + real helper module in a real child process",
        "negative_control": {
          "would_fail_if": [
            "the refusal compares only the database name, which the shared cluster also passes",
            "the refusal fires after TRUNCATE has already run",
            "no RED capture exists, so the guard was never shown to matter"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "standin_cluster_with_sentinel",
            "action": {
              "actor": "cli_user",
              "steps": [
                "in a fresh child process with DATABASE_URL=B, import the helper and call truncateMissionTables() without ensureRedTestEnvironment()",
                "capture the error",
                "count mission_runs rows in B and read the sentinel run"
              ]
            },
            "end_state": {
              "must_observe": [
                "errorCode `MISSION_TRUNCATE_OUTSIDE_PRIVATE_CLUSTER`",
                "the sentinel run still exists in B",
                "a RED log under .tmp/FUL-FIX-023/red/ in which the pre-change call emptied B"
              ],
              "must_not_observe": [
                "a resolved promise from truncateMissionTables()",
                "0 mission_runs rows in B"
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
        "verification_service": "real child vitest processes + real private Postgres 18 clusters",
        "negative_control": {
          "would_fail_if": [
            "only mission-engine-red was moved, so a sibling suite still truncates B",
            "a suite is skipped or filtered out to keep the run green",
            "a baseline comes from a different commit than the task base"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "standin_cluster_with_sentinel",
            "action": {
              "actor": "cli_user",
              "steps": [
                "for each of: evidence-research-template, sprint31-pipeline-real-retrieval, business-report-template, gate-fix-s22-infer-trace-runid, redhat-fix-1-cap-emb-retrieve, redhat-fix-2-cli-idempotency-defaults, redhat-fix-3-infer-trace, redhat-fix-4-subscriptions-no-claims, redhat-fix-5-behavioral-green-fleet-down, pipeline-templates, sprint28-fire-drill-mission-contract, red-evidence-research, red-business-report, red-whatsnew, red-sub-workflow-publish, spawn the child vitest run with DATABASE_URL and DATABASE_URL_OWNER set to B",
                "after each suite, count mission_* rows in B and read the sentinel run",
                "compare each suite result with its baseline and save the table to .tmp/FUL-FIX-023/green/suites.json"
              ]
            },
            "end_state": {
              "must_observe": [
                "15 suite runs recorded",
                "the sentinel run and every mission_* count in B unchanged after each run",
                "no test that passed in its baseline now fails"
              ],
              "must_not_observe": [
                "fewer than 15 suite runs",
                "a suite with 0 collected tests",
                "a changed mission_* count in B"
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
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real private Postgres 18 clusters + real child processes",
        "negative_control": {
          "would_fail_if": [
            "teardown runs only in afterAll, so an interrupted suite leaks its cluster",
            "the helper kills only the parent PID and leaves the postmaster running",
            "teardown removes a data directory it did not create"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "recorded_private_clusters",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run one passing child suite and record its cluster data directory and PID",
                "start a second child suite, send SIGTERM to its process group once its cluster is up, and record its data directory and PID",
                "poll `kill -0 <pid>` and the recorded data directories for up to 30 seconds"
              ]
            },
            "end_state": {
              "must_observe": [
                "every recorded PID reports not alive",
                "every recorded data directory is absent",
                "no data directory outside the recorded set was removed"
              ],
              "must_not_observe": [
                "a postgres process whose -D matches a recorded data directory",
                "a recorded data directory still on disk after 30 seconds"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
