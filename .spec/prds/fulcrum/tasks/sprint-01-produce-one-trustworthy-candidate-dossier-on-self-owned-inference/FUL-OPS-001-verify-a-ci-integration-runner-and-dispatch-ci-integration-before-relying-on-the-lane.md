# FUL-OPS-001: BLOCKED-ON-OPERATOR-PUSH: verify a CI integration runner and dispatch ci-integration.yml before relying on the lane

> Status: Backlog
> Label: BLOCKED-ON-OPERATOR-PUSH — operator follow-up with its own status; no RC wave waits on it; never claimed done without a real run URL
> Assignee: operator · Reviewer: devops-engineer
> Priority: P0 · Points: 1 · Wave: OPS (outside the RC waves; no wave waits on it)
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference
> Planned by: FUL01-RECONCILE (mastra-planner), 2026-09-12 · Context: [FUL01-RECONCILIATION.md](./FUL01-RECONCILIATION.md)

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-OPS-001
TYPE:                 FEATURE
POINTS:               1
WAVE:                 OPS (outside the RC waves; no wave waits on it)
PROPOSED BY:          mastra-planner (FUL01-RECONCILE)
TDD_MODE:             not applicable (operator verification)
RED_GREEN_REQUIRED:   no
SEEDED_EVIDENCE:      run URL and driver output

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

Before anyone relies on the CI integration lane again, a self-hosted runner labelled `self-hosted`, `holocron`, `integration` is online, its real host passes the smoke driver, and a real dispatched `ci-integration.yml` run logs the `integration lane cluster:` line. The run URL is recorded.

--------------------------------------------------------------------------------
WHY (evidence at HEAD ad73d75aa)
--------------------------------------------------------------------------------

- Operator follow-up recorded by FUL01-RECONCILE (team-lead ruling, 2026-09-12): GitHub lists 0 repository and 0 organization runners; the 8 newest `ci-integration.yml` runs never got a runner (7 cancelled after a day queued, 1 still queued); `inference1-s20` is labelled `e2e` and idle since 2026-07-25. The integration lane has not run since at least 2026-09-05, independent of this plan.
- FUL-FIX-024 moves `pnpm test:integration` onto a lane-local Postgres 18 cluster started by `startPostgresCluster`. That path has never run in CI, because CI always set `DATABASE_URL`. FUL-FIX-024 AC-7 proves it locally; this item proves it on a CI runner.
- Registration gotcha: `scripts/ci/register-runner.sh:6` defaults `GITHUB_REPOSITORY` to `hackerpug-ai/holocron-client`; set `GITHUB_REPOSITORY=hackerpug-ai/holocron`.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST: Never claim this item done without a real run URL of the form https://github.com/hackerpug-ai/holocron/actions/runs/<id>.
- MUST: Push and dispatch only with the operator's explicit go-ahead. Agents never push or dispatch on their own.
- MUST: Register the runner against `hackerpug-ai/holocron` by exporting `GITHUB_REPOSITORY=hackerpug-ai/holocron`.
- NEVER: Edit `.github/workflows/**` or `scripts/ci/**` under this item.
- NEVER: Let this item block FUL-FIX-024 or any RC wave.

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- .tmp/FUL-OPS-001/** (evidence only)

**WRITE-PROHIBITED**
- .github/workflows/**
- scripts/ci/**
- every source and test file

--------------------------------------------------------------------------------
GATE MAPPING
--------------------------------------------------------------------------------

- No sprint-01 gate step. It restores trust in the CI integration lane, which has not run since at least 2026-09-05.

--------------------------------------------------------------------------------
PREREQUISITE RUNBOOK (operator; run in order)
--------------------------------------------------------------------------------

1. Register a runner on a host that has postgresql@18 and pgvector (inference1 and the laptop had both on 2026-09-12). Extract the GitHub Actions runner package into the runner directory first; `scripts/ci/register-runner.sh` refuses to run without it.

   ```bash
   export GITHUB_REPOSITORY=hackerpug-ai/holocron   # register-runner.sh:6 defaults to hackerpug-ai/holocron-client
   export RUNNER_DIR="$HOME/actions-runner-integration"
   export RUNNER_LABELS=self-hosted,holocron,integration
   export RUNNER_TOKEN='<registration token from repo Settings > Actions > Runners; never echo or commit>'
   ./scripts/ci/register-runner.sh
   cd "$RUNNER_DIR" && ./run.sh   # or install it as a service with ./svc.sh
   ```

2. Confirm GitHub sees it online. Expect one runner with all three labels and status `online`; the repository probe exits 0:

   ```bash
   gh api repos/hackerpug-ai/holocron/actions/runners --jq '.runners[] | {name, status, labels: [.labels[].name]}'
   GITHUB_TOKEN="$(gh auth token)" GITHUB_REPOSITORY=hackerpug-ai/holocron bin/holo ci runner:status --json
   ```

3. After the operator pushes main, verify the runner host from the laptop. Expect `RUNNER_HOST_SMOKE: PASS` (AC-1):

   ```bash
   bash tests/lane-isolation/runner-host-smoke.sh --host <ssh-alias> --commit "$(git rev-parse origin/main)"
   ```

4. Dispatch and read the run. Expect a `integration lane cluster:` line on a port other than 5432 and no `INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE`; record the run URL in `.tmp/FUL-OPS-001/ci-dispatch.json` (AC-2):

   ```bash
   gh workflow run ci-integration.yml --repo hackerpug-ai/holocron --ref main
   gh run list --repo hackerpug-ai/holocron --workflow ci-integration.yml --limit 1 --json databaseId,url
   gh run watch <run-id> --repo hackerpug-ai/holocron
   gh run view <run-id> --repo hackerpug-ai/holocron --log | grep -E 'integration lane cluster:|INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE'
   ```

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): BLOCKED-ON-OPERATOR-PUSH: an online integration runner passes the smoke driver on its real host
- [ ] AC-2: BLOCKED-ON-OPERATOR-PUSH: a real dispatched ci-integration run starts the lane cluster on the verified runner
- [ ] A real run URL is recorded in `.tmp/FUL-OPS-001/ci-dispatch.json`
- [ ] No file outside `.tmp/FUL-OPS-001/` changed

AC-1: BLOCKED-ON-OPERATOR-PUSH: an online integration runner passes the smoke driver on its real host [PRIMARY]
  GIVEN: the operator has registered and started a runner labelled self-hosted, holocron, integration (runbook step 1) and pushed a main that contains FUL-FIX-024
  WHEN:  `gh api repos/hackerpug-ai/holocron/actions/runners` lists the runner online, then `bash tests/lane-isolation/runner-host-smoke.sh --host <ssh-alias> --commit <pushed main sha>` runs from the laptop
  THEN:  the driver prints `RUNNER_HOST_SMOKE: PASS`, naming the runner, the host whose `.runner` agentName matches it, the Postgres 18 versions, and the `vector` extension version; runner configuration and services are byte-identical before and after

  TEST_TIER:            integration
  VERIFICATION_SERVICE: GitHub runner API (read-only) + real runner host over SSH + real Postgres 18 cluster started by startPostgresCluster
  TDD_STATE:            none
  VERIFY:               bash tests/lane-isolation/runner-host-smoke.sh --host <ssh-alias> --commit <pushed main sha>

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          GitHub runner API (read-only) + real runner host over SSH + real Postgres 18 cluster started by startPostgresCluster
    NEGATIVE_CONTROL: would fail if the runner was registered to hackerpug-ai/holocron-client because GITHUB_REPOSITORY kept the register-runner.sh default; the smoke runs on a host whose `.runner` agentName does not match the online runner; the driver changes the runner directory, a service unit, or Homebrew state
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: registered_integration_runner
        ACTOR:     cli_user
        STEP:      read the runner list and keep online runners that carry all three labels
        STEP:      run the driver in `--host` mode against the host whose `.runner` agentName matches
        STEP:      compare the driver before and after snapshots
        MUST_OBSERVE:     1 online runner with self-hosted, holocron, and integration
        MUST_OBSERVE:     `RUNNER_HOST_SMOKE: PASS`
        MUST_OBSERVE:     byte-identical before and after snapshots
        MUST_NOT_OBSERVE: a runner that exists only under hackerpug-ai/holocron-client
        MUST_NOT_OBSERVE: `RUNNER_HOST_SMOKE: PASS` while 0 matching runners are online

AC-2: BLOCKED-ON-OPERATOR-PUSH: a real dispatched ci-integration run starts the lane cluster on the verified runner
  GIVEN: AC-1 passed for the runner that will take the job; the operator has pushed a main that contains FUL-FIX-024 and approved the dispatch
  WHEN:  `gh workflow run ci-integration.yml --repo hackerpug-ai/holocron --ref main` (the workflow declares workflow_dispatch at ci-integration.yml:7), then `gh run watch <run-id>` and `gh run view <run-id> --log` for the `real-service integration (fail-closed)` job
  THEN:  the job ran on that runner; the `Real-service integration suite` step log has a `integration lane cluster:` line with a port other than 5432 and no INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE; the run URL, head sha, and runner name are saved to .tmp/FUL-OPS-001/ci-dispatch.json

  TEST_TIER:            e2e
  VERIFICATION_SERVICE: GitHub Actions workflow_dispatch + the real self-hosted integration runner
  TDD_STATE:            none
  VERIFY:               gh run view <run-id> --repo hackerpug-ai/holocron --json url,headSha,jobs --jq '{url, headSha, jobs: [.jobs[] | {name, conclusion, runnerName}]}'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          GitHub Actions workflow_dispatch + the real self-hosted integration runner
    NEGATIVE_CONTROL: would fail if the check is reported done without a real run URL; a queued or cancelled job with a null runnerName is counted as a pass; the run head sha does not contain the FUL-FIX-024 commit; the agent pushes or dispatches without the operator's go-ahead
    EVIDENCE:         api_response (required_capture=True)
    CASES:
      - START_REF: operator_pushed_main
        ACTOR:     cli_user
        STEP:      confirm with the operator that main is pushed and the dispatch is approved
        STEP:      dispatch, watch the run, and download the integration job log
        STEP:      search the suite step log for the `integration lane cluster:` line and for INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE
        STEP:      check `git merge-base --is-ancestor <FUL-FIX-024 commit> <headSha>` and save url, headSha, runnerName, and the matched log lines
        MUST_OBSERVE:     a run URL of the form https://github.com/hackerpug-ai/holocron/actions/runs/<id>
        MUST_OBSERVE:     a non-null runnerName on the integration job
        MUST_OBSERVE:     the head sha contains the FUL-FIX-024 commit
        MUST_OBSERVE:     a `integration lane cluster:` line naming a port other than 5432
        MUST_NOT_OBSERVE: INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE in the step log
        MUST_NOT_OBSERVE: a done claim without .tmp/FUL-OPS-001/ci-dispatch.json

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: FUL-FIX-024 on local main; the operator pushes main (not authorized on 2026-09-12) and registers an integration runner
- Blocks: no RC wave; anyone who wants to rely on the CI integration lane again
- Waits for sprint 04: none

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-OPS-001",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "registered_integration_runner": {
      "description": "an online self-hosted runner labelled self-hosted, holocron, integration, registered by the operator against hackerpug-ai/holocron on a host with postgresql@18 and pgvector",
      "seed_method": "cli",
      "records": [
        "1 runner name, labels, and online status",
        "1 host and the account that owns the runner directory"
      ]
    },
    "operator_pushed_main": {
      "description": "a GitHub main that contains the FUL-FIX-024 commit, pushed by the operator, with the operator's go-ahead to dispatch ci-integration.yml",
      "seed_method": "cli",
      "records": [
        "the pushed head sha",
        "the operator approval note"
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
        "verification_service": "GitHub runner API (read-only) + real runner host over SSH + real Postgres 18 cluster started by startPostgresCluster",
        "negative_control": {
          "would_fail_if": [
            "the runner was registered to hackerpug-ai/holocron-client because GITHUB_REPOSITORY kept the register-runner.sh default",
            "the smoke runs on a host whose `.runner` agentName does not match the online runner",
            "the driver changes the runner directory, a service unit, or Homebrew state"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "registered_integration_runner",
            "action": {
              "actor": "cli_user",
              "steps": [
                "read the runner list and keep online runners that carry all three labels",
                "run the driver in `--host` mode against the host whose `.runner` agentName matches",
                "compare the driver before and after snapshots"
              ]
            },
            "end_state": {
              "must_observe": [
                "1 online runner with self-hosted, holocron, and integration",
                "`RUNNER_HOST_SMOKE: PASS`",
                "byte-identical before and after snapshots"
              ],
              "must_not_observe": [
                "a runner that exists only under hackerpug-ai/holocron-client",
                "`RUNNER_HOST_SMOKE: PASS` while 0 matching runners are online"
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
        "test_tier": "e2e",
        "primary": false,
        "topology": "single-node",
        "verification_service": "GitHub Actions workflow_dispatch + the real self-hosted integration runner",
        "negative_control": {
          "would_fail_if": [
            "the check is reported done without a real run URL",
            "a queued or cancelled job with a null runnerName is counted as a pass",
            "the run head sha does not contain the FUL-FIX-024 commit",
            "the agent pushes or dispatches without the operator's go-ahead"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "operator_pushed_main",
            "action": {
              "actor": "cli_user",
              "steps": [
                "confirm with the operator that main is pushed and the dispatch is approved",
                "dispatch, watch the run, and download the integration job log",
                "search the suite step log for the `integration lane cluster:` line and for INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE",
                "check `git merge-base --is-ancestor <FUL-FIX-024 commit> <headSha>` and save url, headSha, runnerName, and the matched log lines"
              ]
            },
            "end_state": {
              "must_observe": [
                "a run URL of the form https://github.com/hackerpug-ai/holocron/actions/runs/<id>",
                "a non-null runnerName on the integration job",
                "the head sha contains the FUL-FIX-024 commit",
                "a `integration lane cluster:` line naming a port other than 5432"
              ],
              "must_not_observe": [
                "INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE in the step log",
                "a done claim without .tmp/FUL-OPS-001/ci-dispatch.json"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
