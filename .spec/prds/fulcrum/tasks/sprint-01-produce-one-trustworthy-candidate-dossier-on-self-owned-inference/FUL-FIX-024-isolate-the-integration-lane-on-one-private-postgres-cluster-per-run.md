# FUL-FIX-024: Isolate the integration lane on one private Postgres cluster per run

> Status: Backlog
> Assignee: mastra-implementer · Reviewer: mastra-reviewer + test-quality-reviewer
> Priority: P0 · Points: 8 · Wave: RC0
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference
> Planned by: FUL01-RECONCILE (mastra-planner), 2026-09-12 · Context: [FUL01-RECONCILIATION.md](./FUL01-RECONCILIATION.md)

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-024
TYPE:                 FEATURE
POINTS:               8
WAVE:                 RC0
PROPOSED BY:          mastra-planner (FUL01-RECONCILE)
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

Every `pnpm test:integration` (`vitest run --project integration`) run starts one private Postgres 18 cluster with a database named `holocron_nonprod`, migrates and seeds it, and points every integration suite and child process at it. A test file that would still reach 127.0.0.1:5432 fails before it runs, with a named remedy. The shared `holocron_nonprod` keeps its corpus and mission rows through every routine AC check.

--------------------------------------------------------------------------------
WHY (evidence at HEAD ad73d75aa)
--------------------------------------------------------------------------------

- `sprint14-etl-and-blob.test.ts:204-230` (`truncateSprint14Tables`) and `sprint29-cutover-etl.test.ts:213-239` (`truncateEtlTables`) run `TRUNCATE … RESTART IDENTITY CASCADE` on `passages`, `sources`, `documents`, `conversations`, and about 30 more tables. Both default `DATABASE_URL` to the shared `postgres://127.0.0.1:5432/holocron_nonprod` (`sprint14-etl-and-blob.test.ts:60-61`, `sprint29-cutover-etl.test.ts:89-90`) and are gated only by `PLATFORM_IT=1` (review verdict R4d, cycle 2).
- They are not alone: 24 files in the integration project contain TRUNCATE, `truncateMissionTables()` reaches 16 suites, and 129 files contain a `127.0.0.1:5432` or `localhost:5432` literal. A per-suite fix keeps missing the next suite.
- Every sprint-01 task finishes with `pnpm test:integration`, which runs the whole integration project (`vitest.workspace.ts:10-18`, about 159 files). So any routine AC check can wipe the corpus FUL-FIX-005 ingests, not only a run during the gate window.
- Vitest 4.1.0 supports `globalSetup` per project. Verified on this repo's installed Vitest under both the forks and threads pools: a value set in a project `globalSetup` reaches worker `process.env` before test imports and reaches child processes, `provide`/`inject` works from a `setupFiles` entry, root `setupFiles` still run beside project ones, and the teardown runs.
- `startPostgresCluster` (`packages/platform/src/cutover/isolated-lifecycle.ts:166-251`) already starts a Postgres 18 cluster on a free port, creates `holocron_nonprod`, enables `vector` (pgvector for Postgres 18 is installed at `/opt/homebrew/share/postgresql@18/extension/vector.control`), and runs `db:migrate`. It is not exported.
- CI runs `holo db seed --reset --json` and then `pnpm test:integration` against `NONPROD_DATABASE_URL` (`.github/workflows/ci-integration.yml:77-118`), so the suites expect a seeded database.
- The integration job runs on `[self-hosted, holocron, integration]` (`.github/workflows/ci-integration.yml:47`). `startPostgresCluster` has never executed in CI, because CI always sets `DATABASE_URL`, so nothing proves the runner has postgresql@18 and pgvector. Planning-time evidence (2026-09-12, read-only): GitHub lists 0 repository and 0 organization runners; the 8 newest `ci-integration.yml` runs (2026-09-05 to 2026-09-12) never got a runner (7 cancelled after a day queued, 1 still queued, `runnerName` null); the only runner installation found, `inference1-s20` at `/Users/inference1/actions-runner-s20`, was registered on 2026-07-20 with `self-hosted,holocron,e2e` (no `integration`) and last listened for jobs on 2026-07-25.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST: In `tests/setup/integration-database.global-setup.ts`, start exactly one cluster per integration run through `startPostgresCluster`, then run `bun packages/platform/src/cli/holo.ts db seed --reset --json` against it, the same precondition CI establishes.
- MUST: In the global setup, set `DATABASE_URL` and `DATABASE_URL_OWNER` to the private URL and `HOLOCRON_IT_PRIVATE_CLUSTER` to JSON `{host, port, dataDir, pid}`, and `provide` the same record. Ignore any inherited `DATABASE_URL`, logging only its host, port, and database name (never credentials).
- MUST: Fail closed with `INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE` and the remedy `brew install postgresql@18 pgvector` when the cluster cannot start or migrate. Never fall back to the inherited URL.
- MUST: In `tests/setup/integration-database.setup.ts` (runs for each test file before its imports), throw `INTEGRATION_SHARED_DATABASE_REFUSED` when the effective `DATABASE_URL` or `DATABASE_URL_OWNER` resolves to port 5432 on 127.0.0.1, localhost, or ::1 (an omitted port counts as 5432), when it does not match the recorded cluster host and port, or when no record exists. The message names the remedy: run through `pnpm test:integration` or `vitest run --project integration` so the lane cluster is used.
- MUST: Tear the cluster down on normal completion (the global-setup teardown), on SIGINT, and on SIGTERM: `pg_ctl -D <dataDir> stop -m immediate`, then kill the postmaster process group if it is still alive, then remove only the recorded temporary root.
- STRICTLY: Existing VERIFY commands that prefix `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod` keep working unchanged; the global setup replaces that value before any worker starts.
- NEVER: Connect to 127.0.0.1:5432 from the setup files or the proof, or set `HOLO_DANGEROUS_ALLOW_PROD_DB`.
- NEVER: Edit the root `vitest.config.ts`, any CI workflow, `packages/platform/src/db/connection.ts`, `packages/platform/src/db/seed-e2e.ts` (web-client FIX-GATE06-5), migrations, `tests/harness/**` (sprint 04), or any human-flows.json.
- NEVER: Exclude, skip, or filter a suite to keep the lane green, and never create sentinel rows with hand-written SQL.
- MUST: Before merge, pass AC-7 on the real host of the online runner that carries `self-hosted`, `holocron`, and `integration`, identified from the GitHub runner API and run history, never by assumption. If no such runner is online or its host refuses SSH, record AC-7 as BLOCKED and do not merge.
- NEVER: `git push`, or dispatch any workflow, without the operator's explicit go-ahead. AC-8 is operator-gated.
- NEVER: Change the runner host's runner directory, service units, Homebrew packages, or login configuration. AC-7 works only inside a temporary directory it removes.

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- vitest.workspace.ts (MODIFY — the `integration` project only: add `globalSetup` and one `setupFiles` entry)
- tests/setup/integration-database.global-setup.ts (NEW)
- tests/setup/integration-database.setup.ts (NEW — per-file binding check and tripwire)
- packages/platform/src/cutover/isolated-lifecycle.ts (MODIFY — add `export` to `startPostgresCluster` only)
- tests/lane-isolation/vitest.config.ts (NEW — standalone proof lane; collected by no unit, integration, or live glob)
- tests/lane-isolation/integration-lane-isolation.test.ts (NEW — the AC-1 to AC-6 proof)
- tests/lane-isolation/fixtures/shared-port-probe.test.ts (NEW — trivial file used only by AC-5)
- packages/platform/tests/integration/** and tests/integration/** files that the AC-6 audit classifies as `connection` (MODIFY — replace the hardcoded 127.0.0.1:5432 URL with the lane `DATABASE_URL` only)
- tests/lane-isolation/runner-host-smoke.sh (NEW — AC-7 driver, run from the laptop)
- tests/lane-isolation/runner-host-smoke.ts (NEW — one-shot cluster smoke, run on the runner host from the cloned task commit)
- .tmp/FUL-FIX-024/** (evidence)

**WRITE-PROHIBITED**
- vitest.config.ts (root)
- .github/workflows/**
- packages/platform/src/db/connection.ts
- packages/platform/src/db/seed-e2e.ts (web-client FIX-GATE06-5)
- packages/platform/src/db/migrations/**
- packages/platform/tests/integration/mission-red.helpers.ts (FUL-FIX-023)
- tests/harness/** (sprint 04)
- .spec/prds/**/human-flows.json
- scripts/ci/** (runner registration is operator work)

--------------------------------------------------------------------------------
GATE MAPPING
--------------------------------------------------------------------------------

- Steps 1-3: the corpus FUL-FIX-005 ingests (`sources`, `passages`) and the gate mission runs survive every `pnpm test:integration` run during the plan and the rerun.
- Hard prerequisite of every task whose AC runs the integration project (RC1 onward) and of gate pre-step 1.
- Merge gate: AC-7 (real integration runner host, no push). Completion gate: AC-8 (BLOCKED-ON-OPERATOR-PUSH, real run URL).

--------------------------------------------------------------------------------
DEFINITION OF DONE
--------------------------------------------------------------------------------

- Merge gate: AC-1 to AC-7 pass. AC-7 runs on the real host of the `integration` self-hosted runner, over SSH, without pushing.
- If AC-7 is BLOCKED (no online runner carries `self-hosted`, `holocron`, and `integration`, or its host refuses SSH), FUL-FIX-024 does not merge, and every task whose AC runs `pnpm test:integration` stays blocked.
- Completion gate: AC-8 (BLOCKED-ON-OPERATOR-PUSH) passes with a real run URL saved in `.tmp/FUL-FIX-024/ci-dispatch.json`. Until then, report the task as "landed; AC-8 open, blocked on operator push", never as Completed.
- Planning-time state (2026-09-12): AC-7 is BLOCKED. Planning-time evidence (2026-09-12, read-only): GitHub lists 0 repository and 0 organization runners; the 8 newest `ci-integration.yml` runs (2026-09-05 to 2026-09-12) never got a runner (7 cancelled after a day queued, 1 still queued, `runnerName` null); the only runner installation found, `inference1-s20` at `/Users/inference1/actions-runner-s20`, was registered on 2026-07-20 with `self-hosted,holocron,e2e` (no `integration`) and last listened for jobs on 2026-07-25.
- Unblocking AC-7 needs an operator to register and start a runner labelled `self-hosted`, `holocron`, `integration` on a host with postgresql@18 and pgvector. At planning time inference1 and the laptop had both; inference2 and the `holocron` application host had neither at the checked paths. `scripts/ci/register-runner.sh:6` defaults `GITHUB_REPOSITORY` to `hackerpug-ai/holocron-client`, so the operator must set `GITHUB_REPOSITORY=hackerpug-ai/holocron`.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): On pre-change code, sprint14-etl-and-blob destroys sentinel rows in the database its caller points at (RED)
- [ ] AC-2: The same sentinel rows survive a full pnpm test:integration run (GREEN)
- [ ] AC-3: Suite outcomes match a pre-change baseline on an identically provisioned private cluster
- [ ] AC-4: An interrupted lane leaves no cluster process or data directory behind
- [ ] AC-5: A test file bound to 127.0.0.1:5432 fails fast with a named remedy
- [ ] AC-6: No integration file connects to a hardcoded shared-port URL
- [ ] AC-7: The real integration runner host can start the lane cluster from the task commit (merge gate; no push)
- [ ] AC-8: BLOCKED-ON-OPERATOR-PUSH: a real ci-integration run starts the lane cluster on the self-hosted runner (completion gate)
- [ ] `pnpm test:integration` passes and `pnpm tsgo --noEmit` is clean
- [ ] Only WRITE-ALLOWED files modified (`git diff --name-only`)

AC-1: On pre-change code, sprint14-etl-and-blob destroys sentinel rows in the database its caller points at (RED) [PRIMARY]
  GIVEN: the task base commit; a stand-in cluster B started with startPostgresCluster (database holocron_nonprod, free port); sentinel rows written by real commands with DATABASE_URL=B: `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` (documents, conversations, chat_messages, research_sessions) and `bun packages/platform/src/cli/holo.ts evidence:seed --json` (sources, passages)
  WHEN:  the implementer runs `PLATFORM_IT=1 DATABASE_URL=<B> pnpm vitest run --project integration packages/platform/tests/integration/sprint14-etl-and-blob.test.ts` on the pre-change code, before writing any production change (red_first)
  THEN:  B holds 0 rows in sources, passages, and documents afterward; the counts before and after and the run log are saved under .tmp/FUL-FIX-024/red/, and the proof test verifies that capture

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real child vitest process on the task base commit + real private Postgres 18 cluster + real bin/holo seed commands
  TDD_STATE:            none
  VERIFY:               pnpm vitest run --config tests/lane-isolation/vitest.config.ts tests/lane-isolation/integration-lane-isolation.test.ts -t 'AC-1'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real child vitest process on the task base commit + real private Postgres 18 cluster + real bin/holo seed commands
    NEGATIVE_CONTROL: would fail if the RED run is executed on the post-change tree, where the lane cluster hides the effect; the sentinel rows are inserted with hand-written SQL; the RED run points at 127.0.0.1:5432; the saved capture has no before/after counts
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: standin_cluster_with_sentinels
        ACTOR:     cli_user
        STEP:      record count(*) for sources, passages, documents, conversations, chat_messages, research_sessions in B
        STEP:      run sprint14-etl-and-blob.test.ts on the task base commit with DATABASE_URL=B and capture its log
        STEP:      record the same counts again and save both snapshots to .tmp/FUL-FIX-024/red/counts.json
        MUST_OBSERVE:     the before snapshot shows more than 0 rows in sources, passages, and documents
        MUST_OBSERVE:     the after snapshot shows 0 rows in sources, passages, and documents
        MUST_OBSERVE:     the capture names the base commit sha and B’s port
        MUST_NOT_OBSERVE: a capture whose port is 5432
        MUST_NOT_OBSERVE: a capture taken on a commit that contains the global setup

AC-2: The same sentinel rows survive a full pnpm test:integration run (GREEN)
  GIVEN: the post-change tree and a fresh stand-in cluster B with the AC-1 sentinel rows plus one failed mission run created by `bin/holo fulcrum` with FLEET_URL=http://127.0.0.1:9/v1
  WHEN:  the proof test runs `PLATFORM_IT=1 DATABASE_URL=<B> DATABASE_URL_OWNER=<B> FLEET_URL=http://127.0.0.1:4545/v1 pnpm test:integration --reporter=json --outputFile=.tmp/FUL-FIX-024/green/results.json` as a child process
  THEN:  every sentinel count in B is unchanged; the lane log records a private cluster port that is neither B’s nor 5432 and one ignored-inherited-URL line naming B

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real child pnpm test:integration run + real private Postgres 18 clusters + fleet LiteLLM router 127.0.0.1:4545
  TDD_STATE:            none
  VERIFY:               pnpm vitest run --config tests/lane-isolation/vitest.config.ts tests/lane-isolation/integration-lane-isolation.test.ts -t 'AC-2'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real child pnpm test:integration run + real private Postgres 18 clusters + fleet LiteLLM router 127.0.0.1:4545
    NEGATIVE_CONTROL: would fail if the global setup is wired to a project other than integration, so the suites still read DATABASE_URL=B; the cluster starts but workers or child processes keep the inherited URL; the run is narrowed to a subset of files
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: standin_cluster_with_sentinels
        ACTOR:     cli_user
        STEP:      record count(*) for sources, passages, documents, conversations, chat_messages, research_sessions, mission_runs in B
        STEP:      run the full lane as a child process with DATABASE_URL and DATABASE_URL_OWNER set to B
        STEP:      record the same counts again and read the lane log
        MUST_OBSERVE:     every recorded count in B is identical before and after
        MUST_OBSERVE:     the lane log names a cluster port different from B’s and from 5432
        MUST_OBSERVE:     the lane log contains one ignored-inherited-URL line naming B’s port
        MUST_OBSERVE:     results.json lists every integration test file the project collects
        MUST_NOT_OBSERVE: any count in B lower after the run
        MUST_NOT_OBSERVE: a lane log naming port 5432 as its database

AC-3: Suite outcomes match a pre-change baseline on an identically provisioned private cluster
  GIVEN: a baseline taken before the change: the full lane on the task base commit with DATABASE_URL pointed at a private cluster C provisioned with `db:migrate` then `db seed --reset --json`, saved to .tmp/FUL-FIX-024/baseline/results.json; files the AC-6 audit marks `connection` on the base commit are excluded from the baseline run and listed
  WHEN:  the post-change lane result (AC-2 results.json) is compared file by file with the baseline
  THEN:  every file whose status changed is explained in .tmp/FUL-FIX-024/lane-diff.md; the skipped count does not rise; the table lists these files explicitly with both outcomes: the fulcrum sprint-02 and sprint-03 locked-flow suites (fulcrum-cadence-challenge, fulcrum-daily-brief, service/infer-degraded-transition, service/infer-red-degraded-no-cloud, fulcrum-restart-recovery, sprint-03/contract-edit-rescore, sprint-03/mission-contract, sprint-03/reconsider-brief, sprint-03/score-history, sprint-03/second-mission, sprint-03/tier-reassay), the web-client service suites (service/sprint01-seeded-public-article, service/sprint16-public-article, service/article-provenance-projection, service/slug-divergence-corpus, service/long-form-gate-heading), sprint27-alert-sweep-launchd, sprint14-etl-and-blob, sprint29-cutover-etl, and mission-engine-red

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real child vitest runs on the base and post-change commits + real private Postgres 18 clusters
  TDD_STATE:            none
  VERIFY:               pnpm vitest run --config tests/lane-isolation/vitest.config.ts tests/lane-isolation/integration-lane-isolation.test.ts -t 'AC-3'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real child vitest runs on the base and post-change commits + real private Postgres 18 clusters
    NEGATIVE_CONTROL: would fail if the baseline is recorded on the post-change tree, hiding a regression; the baseline cluster is provisioned differently from the lane cluster; a newly failing file has no explanation or a one-line blanket explanation; a skip, exclude, or -t filter is added to a suite
    EVIDENCE:         file_artifact (required_capture=True)
    CASES:
      - START_REF: pre_change_baseline
        ACTOR:     cli_user
        STEP:      load baseline/results.json and green/results.json
        STEP:      compute per-file status changes and total skipped counts
        STEP:      read lane-diff.md and match its headings to the changed files
        STEP:      scan the diff of the task for new `.skip`, `exclude`, or `-t` filters in suites
        MUST_OBSERVE:     every changed file has its own explanation section in lane-diff.md
        MUST_OBSERVE:     the post-change skipped count is at most the baseline skipped count
        MUST_OBSERVE:     the table contains every explicitly named file with its baseline and post-change status
        MUST_OBSERVE:     0 new skip, exclude, or filter lines in suite files
        MUST_NOT_OBSERVE: a changed file absent from lane-diff.md
        MUST_NOT_OBSERVE: an empty baseline results file
        MUST_NOT_OBSERVE: a baseline recorded on a commit that contains the global setup

AC-4: An interrupted lane leaves no cluster process or data directory behind
  GIVEN: the post-change tree
  WHEN:  the proof test starts `PLATFORM_IT=1 pnpm test:integration` as a child, waits until the lane cluster record exists, sends SIGINT to the child process group; then repeats with SIGTERM; then lets a third run finish normally
  THEN:  within 30 seconds of each exit, the recorded postmaster PID is not alive and the recorded temporary root is absent

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real child pnpm test:integration processes + real private Postgres 18 clusters
  TDD_STATE:            none
  VERIFY:               pnpm vitest run --config tests/lane-isolation/vitest.config.ts tests/lane-isolation/integration-lane-isolation.test.ts -t 'AC-4'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real child pnpm test:integration processes + real private Postgres 18 clusters
    NEGATIVE_CONTROL: would fail if teardown runs only in the global-setup teardown, which an interrupt skips; only the parent PID is killed and the postmaster keeps running; teardown removes a directory other than the recorded root
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: lane_cluster_record
        ACTOR:     cli_user
        STEP:      for SIGINT, SIGTERM, and normal completion: start the lane, read the cluster record (port, dataDir, pid), then deliver the signal or wait for exit
        STEP:      poll `kill -0 <pid>` and the recorded root for up to 30 seconds
        STEP:      list postgres processes whose -D names the recorded dataDir
        MUST_OBSERVE:     the recorded PID is not alive in all three cases
        MUST_OBSERVE:     the recorded temporary root is absent in all three cases
        MUST_OBSERVE:     0 postgres processes name a recorded dataDir
        MUST_NOT_OBSERVE: a recorded root still on disk after 30 seconds
        MUST_NOT_OBSERVE: a removed directory outside the recorded root

AC-5: A test file bound to 127.0.0.1:5432 fails fast with a named remedy
  GIVEN: tests/lane-isolation/vitest.config.ts loading only tests/setup/integration-database.setup.ts (no global setup) over tests/lane-isolation/fixtures/shared-port-probe.test.ts
  WHEN:  the proof test runs that child vitest process three times: DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod with no record; DATABASE_URL=postgres://localhost/holocron_nonprod (no port) with no record; and a record for port N with DATABASE_URL on port N+1
  THEN:  each run exits non-zero before any test body executes, and its output contains INTEGRATION_SHARED_DATABASE_REFUSED and the remedy text

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real child vitest processes
  TDD_STATE:            none
  VERIFY:               pnpm vitest run --config tests/lane-isolation/vitest.config.ts tests/lane-isolation/integration-lane-isolation.test.ts -t 'AC-5'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real child vitest processes
    NEGATIVE_CONTROL: would fail if the tripwire checks only the literal string 127.0.0.1:5432, so localhost or an omitted port passes; the tripwire checks only that a record exists, not that the URL matches it; the probe test body runs before the refusal
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: shared_port_probe
        ACTOR:     cli_user
        STEP:      run the three child processes and capture exit codes and output
        STEP:      check whether the probe test wrote its marker file
        MUST_OBSERVE:     three non-zero exit codes
        MUST_OBSERVE:     each output contains `INTEGRATION_SHARED_DATABASE_REFUSED` and the remedy `pnpm test:integration`
        MUST_OBSERVE:     the probe marker file was never written
        MUST_NOT_OBSERVE: exit code 0 for any run
        MUST_NOT_OBSERVE: a passed test in any run

AC-6: No integration file connects to a hardcoded shared-port URL
  GIVEN: the post-change tree
  WHEN:  the proof test reads every file under packages/platform/tests/integration and tests/integration that contains 127.0.0.1:5432 or localhost:5432 and classifies each occurrence as env-fallback (used only when DATABASE_URL is unset), string-under-test (asserted as a string, never connected), comment, or connection
  THEN:  .tmp/FUL-FIX-024/port-5432-audit.json lists every occurrence with its class and 0 occurrences are `connection`; the scanned file count equals a fresh `rg -l` of the same pattern and is greater than 0

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real filesystem read of the integration project sources
  TDD_STATE:            none
  VERIFY:               pnpm vitest run --config tests/lane-isolation/vitest.config.ts tests/lane-isolation/integration-lane-isolation.test.ts -t 'AC-6'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real filesystem read of the integration project sources
    NEGATIVE_CONTROL: would fail if the audit reads a static file list instead of scanning the tree; a hardcoded connection string is reclassified as env-fallback without an env check in the code; the scanned count is 0, making the zero-connection result vacuous
    EVIDENCE:         file_artifact (required_capture=True)
    CASES:
      - START_REF: lane_cluster_record
        ACTOR:     cli_user
        STEP:      scan both trees for the two patterns and classify each occurrence
        STEP:      compare the scanned file set with `rg -l` output
        STEP:      for each env-fallback entry, record the line that reads the environment variable
        MUST_OBSERVE:     0 occurrences classified as connection
        MUST_OBSERVE:     the scanned file set equals the rg -l file set
        MUST_OBSERVE:     every env-fallback entry cites the environment read on the same or preceding statement
        MUST_NOT_OBSERVE: a scanned file count of 0
        MUST_NOT_OBSERVE: an env-fallback entry without a cited environment read

AC-7: The real integration runner host can start the lane cluster from the task commit (merge gate; no push)
  GIVEN: the task commit on the local branch; nothing pushed; ~/models/DEVICES.md lists the fleet hosts and their SSH aliases
  WHEN:  the implementer runs `bash tests/lane-isolation/runner-host-smoke.sh --commit "$(git rev-parse HEAD)"` from the laptop
  THEN:  the driver names the runner and host from authoritative sources, records Postgres 18 and pgvector on that host, starts and stops a cluster there through startPostgresCluster from the cloned task commit, leaves the runner configuration and services byte-identical, and prints `RUNNER_HOST_SMOKE: PASS`; when no online runner carries the three labels or the host refuses SSH, it prints `RUNNER_HOST_SMOKE: BLOCKED` with the reason and the task does not merge

  TEST_TIER:            integration
  VERIFICATION_SERVICE: GitHub runner API and run history (read-only) + real runner host over SSH + real Postgres 18 cluster started by startPostgresCluster
  TDD_STATE:            none
  VERIFY:               bash tests/lane-isolation/runner-host-smoke.sh --commit "$(git rev-parse HEAD)"

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          GitHub runner API and run history (read-only) + real runner host over SSH + real Postgres 18 cluster started by startPostgresCluster
    NEGATIVE_CONTROL: would fail if the host is chosen by convenience (for example, the laptop) instead of from a GitHub runner record; PASS is printed while the runner API lists 0 matching online runners; the smoke runs code other than the task commit, or Postgres binaries other than the postgresql@18 directory startPostgresCluster resolves; the smoke changes the runner directory, a service unit, or Homebrew state; the transcript contains git push or gh workflow run
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: runner_host
        ACTOR:     cli_user
        STEP:      GET repos/hackerpug-ai/holocron/actions/runners and orgs/hackerpug-ai/actions/runners and keep online runners whose labels include self-hosted, holocron, and integration; GET the newest ci-integration.yml integration job runnerName; match the runner name to a `.runner` agentName found over SSH on the DEVICES.md hosts; save the chain to .tmp/FUL-FIX-024/runner-host/sources.json
        STEP:      if no online runner matches or its host refuses SSH, write `RUNNER_HOST_SMOKE: BLOCKED` with the reason and stop
        STEP:      over SSH as the account that owns the runner directory, record `initdb --version` and `pg_ctl --version` from the postgresql@18 bin directory and the vector.control path in that installation
        STEP:      snapshot sha256 of the runner directory `.runner`, `.env`, and `.path` files, the runner service unit files, and `brew services list` output
        STEP:      create a `git bundle` of the task commit, copy it with scp into a `mktemp -d` directory on the host, clone it, run `pnpm install --frozen-lockfile`, and run `bun tests/lane-isolation/runner-host-smoke.ts`, which starts a cluster through startPostgresCluster, reads `select extversion from pg_extension where extname = 'vector'`, and stops it
        STEP:      remove the temporary directory, list postgres processes naming it, and take the snapshot again
        MUST_OBSERVE:     sources.json names the runner, its labels, and its online status from the GitHub API, and the host from a matching `.runner` agentName
        MUST_OBSERVE:     Postgres 18 initdb and pg_ctl versions and a vector.control path recorded from that host
        MUST_OBSERVE:     smoke output names a started cluster on a port other than 5432, a non-empty vector extension version, and a clean stop
        MUST_OBSERVE:     the cloned HEAD sha equals the task commit
        MUST_OBSERVE:     the before and after snapshots are byte-identical
        MUST_OBSERVE:     0 postgres processes name the temporary directory, and the directory is absent
        MUST_NOT_OBSERVE: `RUNNER_HOST_SMOKE: PASS` when the runner API lists 0 matching online runners
        MUST_NOT_OBSERVE: a host without a GitHub runner record
        MUST_NOT_OBSERVE: `git push` or `gh workflow run` in the transcript

AC-8: BLOCKED-ON-OPERATOR-PUSH: a real ci-integration run starts the lane cluster on the self-hosted runner (completion gate)
  GIVEN: the operator has pushed a main that contains FUL-FIX-024 and approved a dispatch; AC-7 passed for the runner that will take the job
  WHEN:  `gh workflow run ci-integration.yml --repo hackerpug-ai/holocron --ref main` (the workflow declares workflow_dispatch at ci-integration.yml:7), then `gh run watch <run-id>` and `gh run view <run-id> --log` for the `real-service integration (fail-closed)` job
  THEN:  the job ran on a named runner carrying all three labels; the `Real-service integration suite` step log shows the lane global setup starting a private cluster on a port other than 5432 and no INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE; the run URL, head sha, and runner name are saved to .tmp/FUL-FIX-024/ci-dispatch.json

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
        STEP:      search the suite step log for the lane cluster start line and for INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE
        STEP:      check `git merge-base --is-ancestor <FUL-FIX-024 commit> <headSha>` and save url, headSha, runnerName, and the matched log lines
        MUST_OBSERVE:     a run URL of the form https://github.com/hackerpug-ai/holocron/actions/runs/<id>
        MUST_OBSERVE:     a non-null runnerName on the integration job
        MUST_OBSERVE:     the head sha contains the FUL-FIX-024 commit
        MUST_OBSERVE:     a lane cluster start line naming a port other than 5432
        MUST_NOT_OBSERVE: INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE in the step log
        MUST_NOT_OBSERVE: a done claim without .tmp/FUL-FIX-024/ci-dispatch.json

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: none in this sprint. External: an online self-hosted runner labelled `self-hosted`, `holocron`, `integration` whose host accepts SSH (none on 2026-09-12; see Definition of Done).
- Blocks: every task whose AC runs `pnpm test:integration` (RC1 onward, including FUL-FIX-023) and gate pre-step 1
- Waits for sprint 04: none: no pending sprint-04 task lists vitest.workspace.ts, tests/setup, or isolated-lifecycle.ts, and the sprint-04 lane uses the standalone tests/harness/fulcrum-vitest.config.ts, which this task does not touch

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-FIX-024",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "standin_cluster_with_sentinels": {
      "description": "private Postgres 18 cluster B (holocron_nonprod, free port) seeded by the real seed:e2e and evidence:seed commands, plus a failed mission run from the real bin/holo CLI for AC-2",
      "seed_method": "cli",
      "records": [
        "rows in sources, passages, documents, conversations, chat_messages, research_sessions",
        "1 failed mission_runs row (AC-2)"
      ]
    },
    "pre_change_baseline": {
      "description": "vitest JSON results for the full integration lane on the task base commit against private cluster C provisioned with db:migrate and db seed --reset",
      "seed_method": "cli",
      "records": [
        "one entry per collected integration test file with its status"
      ]
    },
    "lane_cluster_record": {
      "description": "the HOLOCRON_IT_PRIVATE_CLUSTER record (host, port, dataDir, pid) the global setup writes for a lane run",
      "seed_method": "cli",
      "records": [
        "1 record per lane run"
      ]
    },
    "shared_port_probe": {
      "description": "tests/lane-isolation/fixtures/shared-port-probe.test.ts, which writes a marker file if its body runs",
      "seed_method": "cli",
      "records": [
        "0 marker files before the runs"
      ]
    },
    "runner_host": {
      "description": "the host of the online GitHub self-hosted runner labelled self-hosted, holocron, integration, resolved from the runner API and run history and matched to a .runner agentName over SSH",
      "seed_method": "cli",
      "records": [
        "1 runner name, its labels and online status",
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
        "verification_service": "real child vitest process on the task base commit + real private Postgres 18 cluster + real bin/holo seed commands",
        "negative_control": {
          "would_fail_if": [
            "the RED run is executed on the post-change tree, where the lane cluster hides the effect",
            "the sentinel rows are inserted with hand-written SQL",
            "the RED run points at 127.0.0.1:5432",
            "the saved capture has no before/after counts"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "standin_cluster_with_sentinels",
            "action": {
              "actor": "cli_user",
              "steps": [
                "record count(*) for sources, passages, documents, conversations, chat_messages, research_sessions in B",
                "run sprint14-etl-and-blob.test.ts on the task base commit with DATABASE_URL=B and capture its log",
                "record the same counts again and save both snapshots to .tmp/FUL-FIX-024/red/counts.json"
              ]
            },
            "end_state": {
              "must_observe": [
                "the before snapshot shows more than 0 rows in sources, passages, and documents",
                "the after snapshot shows 0 rows in sources, passages, and documents",
                "the capture names the base commit sha and B’s port"
              ],
              "must_not_observe": [
                "a capture whose port is 5432",
                "a capture taken on a commit that contains the global setup"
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
        "verification_service": "real child pnpm test:integration run + real private Postgres 18 clusters + fleet LiteLLM router 127.0.0.1:4545",
        "negative_control": {
          "would_fail_if": [
            "the global setup is wired to a project other than integration, so the suites still read DATABASE_URL=B",
            "the cluster starts but workers or child processes keep the inherited URL",
            "the run is narrowed to a subset of files"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "standin_cluster_with_sentinels",
            "action": {
              "actor": "cli_user",
              "steps": [
                "record count(*) for sources, passages, documents, conversations, chat_messages, research_sessions, mission_runs in B",
                "run the full lane as a child process with DATABASE_URL and DATABASE_URL_OWNER set to B",
                "record the same counts again and read the lane log"
              ]
            },
            "end_state": {
              "must_observe": [
                "every recorded count in B is identical before and after",
                "the lane log names a cluster port different from B’s and from 5432",
                "the lane log contains one ignored-inherited-URL line naming B’s port",
                "results.json lists every integration test file the project collects"
              ],
              "must_not_observe": [
                "any count in B lower after the run",
                "a lane log naming port 5432 as its database"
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
        "verification_service": "real child vitest runs on the base and post-change commits + real private Postgres 18 clusters",
        "negative_control": {
          "would_fail_if": [
            "the baseline is recorded on the post-change tree, hiding a regression",
            "the baseline cluster is provisioned differently from the lane cluster",
            "a newly failing file has no explanation or a one-line blanket explanation",
            "a skip, exclude, or -t filter is added to a suite"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "pre_change_baseline",
            "action": {
              "actor": "cli_user",
              "steps": [
                "load baseline/results.json and green/results.json",
                "compute per-file status changes and total skipped counts",
                "read lane-diff.md and match its headings to the changed files",
                "scan the diff of the task for new `.skip`, `exclude`, or `-t` filters in suites"
              ]
            },
            "end_state": {
              "must_observe": [
                "every changed file has its own explanation section in lane-diff.md",
                "the post-change skipped count is at most the baseline skipped count",
                "the table contains every explicitly named file with its baseline and post-change status",
                "0 new skip, exclude, or filter lines in suite files"
              ],
              "must_not_observe": [
                "a changed file absent from lane-diff.md",
                "an empty baseline results file",
                "a baseline recorded on a commit that contains the global setup"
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
        "verification_service": "real child pnpm test:integration processes + real private Postgres 18 clusters",
        "negative_control": {
          "would_fail_if": [
            "teardown runs only in the global-setup teardown, which an interrupt skips",
            "only the parent PID is killed and the postmaster keeps running",
            "teardown removes a directory other than the recorded root"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "lane_cluster_record",
            "action": {
              "actor": "cli_user",
              "steps": [
                "for SIGINT, SIGTERM, and normal completion: start the lane, read the cluster record (port, dataDir, pid), then deliver the signal or wait for exit",
                "poll `kill -0 <pid>` and the recorded root for up to 30 seconds",
                "list postgres processes whose -D names the recorded dataDir"
              ]
            },
            "end_state": {
              "must_observe": [
                "the recorded PID is not alive in all three cases",
                "the recorded temporary root is absent in all three cases",
                "0 postgres processes name a recorded dataDir"
              ],
              "must_not_observe": [
                "a recorded root still on disk after 30 seconds",
                "a removed directory outside the recorded root"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-5",
      "primary": false,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real child vitest processes",
        "negative_control": {
          "would_fail_if": [
            "the tripwire checks only the literal string 127.0.0.1:5432, so localhost or an omitted port passes",
            "the tripwire checks only that a record exists, not that the URL matches it",
            "the probe test body runs before the refusal"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "shared_port_probe",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run the three child processes and capture exit codes and output",
                "check whether the probe test wrote its marker file"
              ]
            },
            "end_state": {
              "must_observe": [
                "three non-zero exit codes",
                "each output contains `INTEGRATION_SHARED_DATABASE_REFUSED` and the remedy `pnpm test:integration`",
                "the probe marker file was never written"
              ],
              "must_not_observe": [
                "exit code 0 for any run",
                "a passed test in any run"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-6",
      "primary": false,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real filesystem read of the integration project sources",
        "negative_control": {
          "would_fail_if": [
            "the audit reads a static file list instead of scanning the tree",
            "a hardcoded connection string is reclassified as env-fallback without an env check in the code",
            "the scanned count is 0, making the zero-connection result vacuous"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "lane_cluster_record",
            "action": {
              "actor": "cli_user",
              "steps": [
                "scan both trees for the two patterns and classify each occurrence",
                "compare the scanned file set with `rg -l` output",
                "for each env-fallback entry, record the line that reads the environment variable"
              ]
            },
            "end_state": {
              "must_observe": [
                "0 occurrences classified as connection",
                "the scanned file set equals the rg -l file set",
                "every env-fallback entry cites the environment read on the same or preceding statement"
              ],
              "must_not_observe": [
                "a scanned file count of 0",
                "an env-fallback entry without a cited environment read"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-7",
      "primary": false,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "GitHub runner API and run history (read-only) + real runner host over SSH + real Postgres 18 cluster started by startPostgresCluster",
        "negative_control": {
          "would_fail_if": [
            "the host is chosen by convenience (for example, the laptop) instead of from a GitHub runner record",
            "PASS is printed while the runner API lists 0 matching online runners",
            "the smoke runs code other than the task commit, or Postgres binaries other than the postgresql@18 directory startPostgresCluster resolves",
            "the smoke changes the runner directory, a service unit, or Homebrew state",
            "the transcript contains git push or gh workflow run"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "runner_host",
            "action": {
              "actor": "cli_user",
              "steps": [
                "GET repos/hackerpug-ai/holocron/actions/runners and orgs/hackerpug-ai/actions/runners and keep online runners whose labels include self-hosted, holocron, and integration; GET the newest ci-integration.yml integration job runnerName; match the runner name to a `.runner` agentName found over SSH on the DEVICES.md hosts; save the chain to .tmp/FUL-FIX-024/runner-host/sources.json",
                "if no online runner matches or its host refuses SSH, write `RUNNER_HOST_SMOKE: BLOCKED` with the reason and stop",
                "over SSH as the account that owns the runner directory, record `initdb --version` and `pg_ctl --version` from the postgresql@18 bin directory and the vector.control path in that installation",
                "snapshot sha256 of the runner directory `.runner`, `.env`, and `.path` files, the runner service unit files, and `brew services list` output",
                "create a `git bundle` of the task commit, copy it with scp into a `mktemp -d` directory on the host, clone it, run `pnpm install --frozen-lockfile`, and run `bun tests/lane-isolation/runner-host-smoke.ts`, which starts a cluster through startPostgresCluster, reads `select extversion from pg_extension where extname = 'vector'`, and stops it",
                "remove the temporary directory, list postgres processes naming it, and take the snapshot again"
              ]
            },
            "end_state": {
              "must_observe": [
                "sources.json names the runner, its labels, and its online status from the GitHub API, and the host from a matching `.runner` agentName",
                "Postgres 18 initdb and pg_ctl versions and a vector.control path recorded from that host",
                "smoke output names a started cluster on a port other than 5432, a non-empty vector extension version, and a clean stop",
                "the cloned HEAD sha equals the task commit",
                "the before and after snapshots are byte-identical",
                "0 postgres processes name the temporary directory, and the directory is absent"
              ],
              "must_not_observe": [
                "`RUNNER_HOST_SMOKE: PASS` when the runner API lists 0 matching online runners",
                "a host without a GitHub runner record",
                "`git push` or `gh workflow run` in the transcript"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-8",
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
                "search the suite step log for the lane cluster start line and for INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE",
                "check `git merge-base --is-ancestor <FUL-FIX-024 commit> <headSha>` and save url, headSha, runnerName, and the matched log lines"
              ]
            },
            "end_state": {
              "must_observe": [
                "a run URL of the form https://github.com/hackerpug-ai/holocron/actions/runs/<id>",
                "a non-null runnerName on the integration job",
                "the head sha contains the FUL-FIX-024 commit",
                "a lane cluster start line naming a port other than 5432"
              ],
              "must_not_observe": [
                "INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE in the step log",
                "a done claim without .tmp/FUL-FIX-024/ci-dispatch.json"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
