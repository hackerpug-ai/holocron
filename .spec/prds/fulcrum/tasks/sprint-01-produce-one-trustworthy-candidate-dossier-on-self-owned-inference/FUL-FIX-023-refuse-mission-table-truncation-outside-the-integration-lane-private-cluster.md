# FUL-FIX-023: Refuse mission-table truncation outside the integration lane's private cluster

> Status: Backlog
> Assignee: mastra-implementer · Reviewer: mastra-reviewer
> Priority: P0 · Points: 2 · Wave: RC1
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference
> Planned by: FUL01-RECONCILE (mastra-planner), 2026-09-12 · Context: [FUL01-RECONCILIATION.md](./FUL01-RECONCILIATION.md)

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-023
TYPE:                 FEATURE
POINTS:               2
WAVE:                 RC1
PROPOSED BY:          mastra-planner (FUL01-RECONCILE)
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

`truncateMissionTables()` truncates only the integration lane cluster recorded by FUL-FIX-024 (`HOLOCRON_IT_PRIVATE_CLUSTER`), matched by host, port, and data directory. Called anywhere else, it refuses before any TRUNCATE runs. This is defense in depth behind the lane isolation.

--------------------------------------------------------------------------------
WHY (evidence at HEAD ad73d75aa)
--------------------------------------------------------------------------------

- `truncateMissionTables()` (`packages/platform/tests/integration/mission-red.helpers.ts:680-692`) runs one `TRUNCATE … RESTART IDENTITY CASCADE` on every mission table of whatever `DATABASE_URL` resolved to at import time (`:39-50`). The only guard checks the database name (`packages/platform/src/db/connection.ts:123-141`), which the shared `holocron_nonprod` also passes.
- It is reached by 16 suites: 16 call sites in 12 test files, plus `resetMissionState()` (`pipes-4-red.helpers.ts:93-95`) in 4 more.
- FUL-FIX-024 puts the whole integration lane on a private cluster. This guard covers runs that bypass the lane: a single file run through another config, a script that imports the helper, or a lane whose cluster record is missing.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST: Read the lane cluster record from `HOLOCRON_IT_PRIVATE_CLUSTER` (FUL-FIX-024) and truncate only when the target connection matches its host, port, and data directory. The only statement allowed before that decision is reading `current_setting('data_directory')` on the target.
- MUST: Throw `MISSION_TRUNCATE_OUTSIDE_PRIVATE_CLUSTER` when the record is missing or any of host, port, or data directory differs.
- NEVER: Decide by database name alone; the shared cluster has the same name.
- NEVER: Edit `vitest.workspace.ts`, `tests/setup/**`, or the suites (FUL-FIX-024 owns the lane); never create sentinel rows with hand-written SQL.

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- packages/platform/tests/integration/mission-red.helpers.ts (MODIFY — the refusal inside `truncateMissionTables()` only)
- tests/lane-isolation/truncate-refusal.test.ts (NEW — runs in the FUL-FIX-024 proof lane, outside the integration project)
- .tmp/FUL-FIX-023/** (evidence)

**WRITE-PROHIBITED**
- vitest.workspace.ts, tests/setup/**, tests/lane-isolation/vitest.config.ts (FUL-FIX-024)
- packages/platform/tests/integration/pipes-4-red.helpers.ts and every suite file
- packages/platform/src/db/connection.ts

--------------------------------------------------------------------------------
GATE MAPPING
--------------------------------------------------------------------------------

- Steps 1 and 3: a truncation outside the lane cannot empty `mission_runs` in the shared database.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): truncateMissionTables refuses any database other than the recorded lane cluster (RED then GREEN)
- [ ] AC-2: Inside the lane, truncation of the lane cluster still works
- [ ] `pnpm test:integration` passes and `pnpm tsgo --noEmit` is clean
- [ ] Only WRITE-ALLOWED files modified (`git diff --name-only`)

AC-1: truncateMissionTables refuses any database other than the recorded lane cluster (RED then GREEN) [PRIMARY]
  GIVEN: a stand-in cluster B (startPostgresCluster, database holocron_nonprod) holding one failed mission run created by `bin/holo fulcrum` with FLEET_URL=http://127.0.0.1:9/v1
  WHEN:  the proof test calls truncateMissionTables() in fresh child processes with DATABASE_URL=B and: (a) no record; (b) a record for the same host and a different port; (c) a record with B’s host and port but a different dataDir
  THEN:  each call throws MISSION_TRUNCATE_OUTSIDE_PRIVATE_CLUSTER before any TRUNCATE and B keeps its sentinel run; on the pre-change code call (a) empties B (RED, saved under .tmp/FUL-FIX-023/red/)

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real private Postgres 18 cluster + real helper module in real child processes
  TDD_STATE:            none
  VERIFY:               pnpm vitest run --config tests/lane-isolation/vitest.config.ts tests/lane-isolation/truncate-refusal.test.ts -t 'AC-1'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real private Postgres 18 cluster + real helper module in real child processes
    NEGATIVE_CONTROL: would fail if the refusal compares only the database name, which the shared cluster also passes; the refusal fires after TRUNCATE has already run; case (c) passes because only host and port are compared; no RED capture exists
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: standin_cluster_with_sentinel
        ACTOR:     cli_user
        STEP:      run the three child processes and capture each error
        STEP:      after each, count mission_runs rows in B and read the sentinel run
        MUST_OBSERVE:     three errors with errorCode `MISSION_TRUNCATE_OUTSIDE_PRIVATE_CLUSTER`
        MUST_OBSERVE:     the sentinel run still exists in B after every call
        MUST_OBSERVE:     a RED log under .tmp/FUL-FIX-023/red/ in which the pre-change call (a) emptied B
        MUST_NOT_OBSERVE: a resolved promise from truncateMissionTables() in any case
        MUST_NOT_OBSERVE: 0 mission_runs rows in B

AC-2: Inside the lane, truncation of the lane cluster still works
  GIVEN: FUL-FIX-024 on main and its AC-3 baseline results
  WHEN:  `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/mission-engine-red.test.ts` runs, then each of the other 15 suites that reach truncateMissionTables()
  THEN:  each suite keeps its FUL-FIX-024 baseline outcome, and mission-engine-red’s suite-truncated-mission-tables.json names the lane cluster port

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real integration lane on its private Postgres 18 cluster
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/mission-engine-red.test.ts

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real integration lane on its private Postgres 18 cluster
    NEGATIVE_CONTROL: would fail if the guard also refuses the lane cluster, so every mission suite now fails; the comparison uses a baseline other than FUL-FIX-024 AC-3
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: lane_cluster
        ACTOR:     cli_user
        STEP:      run mission-engine-red and each of: evidence-research-template, sprint31-pipeline-real-retrieval, business-report-template, gate-fix-s22-infer-trace-runid, redhat-fix-1-cap-emb-retrieve, redhat-fix-2-cli-idempotency-defaults, redhat-fix-3-infer-trace, redhat-fix-4-subscriptions-no-claims, redhat-fix-5-behavioral-green-fleet-down, pipeline-templates, sprint28-fire-drill-mission-contract, red-evidence-research, red-business-report, red-whatsnew, red-sub-workflow-publish
        STEP:      compare each result with the FUL-FIX-024 baseline entry
        STEP:      read suite-truncated-mission-tables.json
        MUST_OBSERVE:     16 suite runs recorded
        MUST_OBSERVE:     no test that passed in its baseline now fails
        MUST_OBSERVE:     the truncation artifact names the lane cluster port
        MUST_NOT_OBSERVE: `MISSION_TRUNCATE_OUTSIDE_PRIVATE_CLUSTER` inside the lane
        MUST_NOT_OBSERVE: a suite with 0 collected tests

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: FUL-FIX-024
- Blocks: none
- Waits for sprint 04: none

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
      "description": "private Postgres 18 cluster B (holocron_nonprod) holding one failed mission run from the real bin/holo CLI with the embed role on a closed loopback port",
      "seed_method": "cli",
      "records": [
        "1 mission_runs row with status failed"
      ]
    },
    "lane_cluster": {
      "description": "the private cluster FUL-FIX-024 starts for an integration run",
      "seed_method": "cli",
      "records": [
        "1 cluster record per run"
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
        "verification_service": "real private Postgres 18 cluster + real helper module in real child processes",
        "negative_control": {
          "would_fail_if": [
            "the refusal compares only the database name, which the shared cluster also passes",
            "the refusal fires after TRUNCATE has already run",
            "case (c) passes because only host and port are compared",
            "no RED capture exists"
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
                "run the three child processes and capture each error",
                "after each, count mission_runs rows in B and read the sentinel run"
              ]
            },
            "end_state": {
              "must_observe": [
                "three errors with errorCode `MISSION_TRUNCATE_OUTSIDE_PRIVATE_CLUSTER`",
                "the sentinel run still exists in B after every call",
                "a RED log under .tmp/FUL-FIX-023/red/ in which the pre-change call (a) emptied B"
              ],
              "must_not_observe": [
                "a resolved promise from truncateMissionTables() in any case",
                "0 mission_runs rows in B"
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
        "verification_service": "real integration lane on its private Postgres 18 cluster",
        "negative_control": {
          "would_fail_if": [
            "the guard also refuses the lane cluster, so every mission suite now fails",
            "the comparison uses a baseline other than FUL-FIX-024 AC-3"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "lane_cluster",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run mission-engine-red and each of: evidence-research-template, sprint31-pipeline-real-retrieval, business-report-template, gate-fix-s22-infer-trace-runid, redhat-fix-1-cap-emb-retrieve, redhat-fix-2-cli-idempotency-defaults, redhat-fix-3-infer-trace, redhat-fix-4-subscriptions-no-claims, redhat-fix-5-behavioral-green-fleet-down, pipeline-templates, sprint28-fire-drill-mission-contract, red-evidence-research, red-business-report, red-whatsnew, red-sub-workflow-publish",
                "compare each result with the FUL-FIX-024 baseline entry",
                "read suite-truncated-mission-tables.json"
              ]
            },
            "end_state": {
              "must_observe": [
                "16 suite runs recorded",
                "no test that passed in its baseline now fails",
                "the truncation artifact names the lane cluster port"
              ],
              "must_not_observe": [
                "`MISSION_TRUNCATE_OUTSIDE_PRIVATE_CLUSTER` inside the lane",
                "a suite with 0 collected tests"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
