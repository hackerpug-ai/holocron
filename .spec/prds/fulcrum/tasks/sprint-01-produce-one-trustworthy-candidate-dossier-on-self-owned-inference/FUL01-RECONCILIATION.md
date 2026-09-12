# Fulcrum sprint 01: reconciliation of pending tasks

| | |
|---|---|
| Run | FUL01-RECONCILE, 2026-09-12 (cycle 5: AC-7 re-ruled; CI lane is an operator follow-up) |
| Branch | `task/FUL01-RECONCILE` |
| Evidence base | HEAD `ad73d75aa`; read-only queries against `holocron_nonprod`; gate rerun `.gate-evidence/2026-09-12T20:07:27Z/`; web-client FIX-GATE06-5 as planned on main at `c5e6b095f`; a Vitest 4.1.0 propagation experiment run in a scratch directory; read-only GitHub runner and run-history queries and a read-only SSH runner probe (cycle 4) |
| Tests run | None of the product suites. "Met" verdicts come from code, git history, and the red-hat verdicts already in each task file. |

## Summary

`holo fulcrum '<goal>'` still runs the old seven-stage evidence-research path. That path writes no candidate, claim, admission decision, or belief score. The sprint-01 pieces mostly exist, but in the wrong places:

- **Two tasks already landed.** FUL-PLAT-002 and FUL-PLAT-005 merged on 2026-08-28, but the tracker still lists them as Pending.
- **Later sprints built the rest for other commands.** Sprints 02–04 built scoring, dossier rendering, and header-truthful model identity. They wired those into `holo fulcrum:rescore`, `holo fulcrum:brief`, and `holo mission:cycle`, not into `holo fulcrum`.
- **Routine work erases the database the gate runs on.** Two sources empty tables in the shared `holocron_nonprod`:
  - web-client `holo seed:e2e --reset`, which recurred at 21:16:47Z on 2026-09-12;
  - integration suites that TRUNCATE whatever `DATABASE_URL` names. Every task's AC runs those suites through `pnpm test:integration`.

This plan does five things:

1. **Cuts eight tasks to their unfinished part.** Each task file now carries a *Reconciliation amendment*.
2. **Keeps four tasks as written.** Each file has a *Reconciliation note* listing the spec repairs it needs.
3. **Supersedes one task.** FUL-INFRA-002 carries a *SUPERSEDED-BY* note.
4. **Adds five fix tasks** for gaps no task owned:
   - [FUL-FIX-024](./FUL-FIX-024-isolate-the-integration-lane-on-one-private-postgres-cluster-per-run.md): runs the whole integration project on one private cluster per run.
   - [FUL-FIX-023](./FUL-FIX-023-refuse-mission-table-truncation-outside-the-integration-lane-private-cluster.md): refuses mission-table truncation anywhere else.
   - [FUL-FIX-005](./FUL-FIX-005-ingest-a-pinned-public-record-corpus-with-origin-provenance-and-embedded-passages.md): corpus ingest.
   - [FUL-FIX-006](./FUL-FIX-006-retire-a-failed-mission-run-idempotency-key-through-a-supported-operator-command.md): retiring failed runs.
   - [FUL-FIX-022](./FUL-FIX-022-move-the-passed-sprint-03-second-mission-gate-and-the-fulcrum-alias-red-test-off-canned-claims.md): moving sprint 03's passed gate off canned claims.
5. **Names the external owner of the seed reset.** That is web-client sprint-06 task **FIX-GATE06-5**. Its landing is a hard prerequisite for the corpus-ingest pre-step and the gate rerun.

The work runs as seventeen tasks in twelve waves (RC0–RC11). FUL-FIX-024 lands alone in RC0, before any task whose AC runs the integration project. Waves RC4 through RC10 edit files that sprint 04's pending FUL-PLAT-024 and FUL-PLAT-027 also edit, so those waves wait for that work to merge.

**RC0 is not blocked.** The CI integration lane has no runner at all: GitHub lists 0 repository and 0 organization runners, and the last eight `ci-integration.yml` runs never got one. FUL-FIX-024 therefore cannot turn a running check red. The team lead re-ruled AC-7 on 2026-09-12: it is a local proof on the host that runs the lane today. Verifying a CI runner and dispatching `ci-integration.yml` is a separate operator follow-up, [FUL-OPS-001](./FUL-OPS-001-verify-a-ci-integration-runner-and-dispatch-ci-integration-before-relying-on-the-lane.md) (BLOCKED-ON-OPERATOR-PUSH). It has its own status, and no wave waits on it. See [CI runner prerequisite](#ci-runner-prerequisite).

## Status legend

| Code | Meaning | What changed in the task file |
|---|---|---|
| (a) | Still needed as written | *Reconciliation note*: spec repairs where the spec cannot be built as written |
| (b) | Partly landed | *Reconciliation amendment*: landed evidence, remaining delta, new Scope list, amended ACs |
| (c) | Fully superseded | *SUPERSEDED-BY* line under the status line, plus supersession evidence |

Status lines were not edited; they are runner-owned.

## Tracker drift

FUL-PLAT-002 (merge `a70ca3346`, GREEN `e0568005b`) and FUL-PLAT-005 (merge `cb7623876`, GREEN `ea5156f90`) are ancestors of `main`, yet `SPRINT.md` lists both as Pending and both files say Backlog. Before dispatch, the runner should record those landing commits, then dispatch only the amended deltas.

## Task summary

| Task | Status | Landed evidence | Gate steps | Sprint-04 overlap | Wave |
|---|---|---|---|---|---|
| FUL-INFRA-002 | (c) | ADR-007; `843c73f05` | — | none | — |
| FUL-FIX-024 | new | — | 1–3 (shared-database safety) | none | RC0 |
| FUL-OPS-001 | operator follow-up (BLOCKED-ON-OPERATOR-PUSH) | — | none (CI lane only) | none | outside the waves |
| FUL-FIX-023 | new | — | 1, 3 (defense in depth) | none | RC1 |
| FUL-PLAT-002 | (b) | `e0568005b`, merge `a70ca3346` | 1, 2 | none | RC1 |
| FUL-PLAT-003 | (a) | none | 1, 2 (trust only) | none | RC1 |
| FUL-FIX-005 | new | — | 1, 2 | `holo.ts` | RC1 |
| FUL-PLAT-004 | (b) | `b576c156b` (FUL-PLAT-019) | 2 | none | RC2 |
| FUL-FIX-006 | new | — | 1, 3 | `holo.ts` | RC2 |
| FUL-PLAT-005 | (b) | `ea5156f90`, merge `cb7623876`; `85c4a1862`; `e5eeca40e` | 1, 2 | `holo.ts`; migration number | RC3 |
| FUL-PLAT-006 | (a) | none | 1, 2 | `runtime.ts` | RC4 |
| FUL-PLAT-007 | (b) | `6e10a652e`, `98b5b8fdb`, `a0325cc83`, `92adafcbf`, `843c73f05` | 2 | `runtime.ts`; router rebind | RC5 |
| FUL-PLAT-008 | (a) | none (sprint-15 scaffolding `11ea14d23`) | 1, 4 | `runtime.ts`, `registry.ts` | RC6 |
| FUL-PLAT-009 | (b) | `4ed144997`, `11ea14d23` | 1, 3, 4 | `runtime.ts`, `admission-writer.ts` | RC7 |
| FUL-PLAT-010 | (b) | `758af6dc3` (FUL-PLAT-016), `100f826d2` (FUL-PLAT-020) | 2 | none | RC8 |
| FUL-FIX-022 | new | — | 5 (unblocks) | none | RC8 |
| FUL-PLAT-011 | (b) | `d4ae96bd4`, `283bfdb6f` (publish seam) | 2 | none | RC9 |
| FUL-PLAT-012 | (b) | `e5eeca40e` (FUL-PLAT-021), `f41a75a53` | 1, 3, 4, 5 | `holo.ts`, `runtime.ts` | RC10 |
| FUL-INFRA-003 | (a) | none | dark; re-proves 1, 2, 4, 5 | `holo.ts`; router rebind | RC11 |

External prerequisite, not a sprint-01 task: **FIX-GATE06-5** (web-client sprint 06, planned at `c5e6b095f`, implementation in progress).

## Gate failures and owners

Each row is one cause, not one symptom. The five 2026-09-12 failures split into these causes.

| Step | Failure | Root cause | Closed by |
|---|---|---|---|
| 1, 2, 3 | Corpus, runs, and ledger rows vanish between setup and the gate (web-client reset) | Web-client `holo seed:e2e --reset` truncates every public table outside an 11-entry exclusion list in the shared `holocron_nonprod` (`db/seed-e2e.ts:989-1012`); recurred at 21:16:47Z on 2026-09-12 | **FIX-GATE06-5** (web-client sprint 06; hard prerequisite) |
| 1, 2, 3 | Any task's routine `pnpm test:integration` empties the corpus and mission tables | Integration suites TRUNCATE whatever `DATABASE_URL` names, defaulting to the shared cluster. Examples: `sprint14-etl-and-blob.test.ts:204-230`, `sprint29-cutover-etl.test.ts:213-239` (`passages`, `sources`, `documents`, …), `truncateMissionTables()` in 16 suites. 24 integration files contain TRUNCATE. | **FUL-FIX-024** (lane isolation) + FUL-FIX-023 (defense in depth) |
| 1 | `MISSION_RETRIEVE_EMPTY` | `rrfHybridSearch` reads only `passages` (`search/rrf.ts:106-133`), which the resets above emptied. No supported path can refill it with admissible evidence; see [Corpus prerequisite](#corpus-prerequisite). | **FUL-FIX-005** + gate pre-step |
| 1 | Nothing would be admitted even with passages | Corpus sources carry `holocron://document/<id>` URLs and no domain (`etl/corpus-write.ts:72-73`), so admission records `domain_unclassified` (`fulcrum/gate/admission.ts:124-127`). The active mission is a test fixture, not dev-revenue. | FUL-FIX-005, FUL-PLAT-006, **FUL-PLAT-005** + gate pre-step |
| 1 | A bare run suspends without `--components` | The old research gate (sprint 03 `gate-results.json`, amendments) | FUL-PLAT-008 |
| 1 | No candidate or admission written | The commit stage is a pass-through (`mission/runtime.ts:1156-1164`) | FUL-PLAT-009 (wires FUL-PLAT-002, 003, 004) |
| 1 | `template=`, `admission=`, `candidate_id=` never printed; status is `completed` | `holo.ts:8229-8233`; `mission_runs` CHECK has no `committed` (`0018_mission_run_status_suspended.sql:20`) | FUL-PLAT-012 |
| 1 | A rerun replays a failed default-key run | Terminal replay (`runtime.ts:4226-4227`) | **FUL-FIX-006** + gate pre-step |
| 2 | No candidate-keyed dossier; literals missing | Mission-keyed renderer (`fulcrum/dossier-regenerator.ts:172-310,374`) | FUL-PLAT-010 |
| 2 | No `Belief score` | No per-cycle score writer | FUL-PLAT-004, FUL-PLAT-009 |
| 2 | One model for both roles; no serving backend | Stage rows copy manifest strings (`runtime.ts:3188-3189,3239-3241`); chat calls hit coder groups (`fleet/manifest.json:5-26`) | **FUL-PLAT-007** |
| 2 | No `Embedding dimensions` | Checked in memory only (`inference/telemetry.ts:1022-1026`) | FUL-PLAT-007 (value), FUL-PLAT-010 (render) |
| 2 | No https source URL | Same corpus URL cause as step 1 | FUL-FIX-005 |
| 3 | First response has no `runId` | Catch payload lacks it (`holo.ts:8242-8250`); `{ ...result, ...dossier }` overwrites it (`holo.ts:8227`) | FUL-PLAT-012 |
| 3 | Replay lacks `candidateId`, `dossierPath` | `buildMissionPayload` (`runtime.ts:2492-2521`) | FUL-PLAT-009 |
| 3 | A failed `fulcrum-human-gate-01` run replays | Terminal replay | **FUL-FIX-006** + gate pre-step |
| 4 | `unknown flag: --budget-usd` | No parser case (`holo.ts:1460`) | FUL-PLAT-012 |
| 4 | A cost cap cannot fire on local inference | Cost is summed from the cloud-escape `budget_ledger` (`runtime.ts:3272-3282`); the template cap is `cost: 0` | FUL-PLAT-008 (spec repair) |
| 4 | No candidate effects on a budget stop | — | FUL-PLAT-009 |
| 5 | `FULCRUM_CORPUS_ONLY` exists nowhere; the parse error is masked | Strict parse (`runtime.ts:4416`); `missionErrorPayload` (`holo.ts:1510-1530`) | FUL-PLAT-012 (AC-3 moved from FUL-PLAT-006) |
| 5 | The refusal would break sprint 03's passed gate | `bin/fulcrum-second-mission-gate.sh:50` and `mission-engine-red.test.ts:4073` pass `--claims` | **FUL-FIX-022** |

**Previously unowned, now owned.** Bold owners in the table closed a gap no task owned:

- The web-client seed reset: FIX-GATE06-5 (web-client, external).
- Truncation by integration suites: FUL-FIX-024 at the lane level, with FUL-FIX-023 as the mission-table guard.
- Corpus ingest with provenance: FUL-FIX-005.
- Retiring a failed run: FUL-FIX-006.
- `--claims` consumers: FUL-FIX-022.
- Re-activating a mission: FUL-PLAT-005 amendment.
- Coder-group routing: FUL-PLAT-007 amendment. Its original writeProhibited excluded the runtime files.
- Wiring the Fulcrum gate chain into the cycle: FUL-PLAT-009 amendment. Neither FUL-PLAT-008 nor FUL-PLAT-009 consumed FUL-PLAT-002 or FUL-PLAT-003.

**Not owned by this plan.** One item remains, and it causes no gate failure: the laptop in the router's embed group (see [Risks and assumptions](#risks-and-assumptions)).

## Shared-database collision

`holocron_nonprod` is the only database the mission runtime accepts (`db/connection.ts:123-141`). Web-client lanes, sprint-04 sessions, CI, and this sprint all use it. Two independent sources erase tables in it.

| Source | What it erases | Evidence | Owner | Prerequisite for |
|---|---|---|---|---|
| Web-client `holo seed:e2e --reset` | Every public table outside an 11-entry exclusion list: `mission_*`, `fulcrum_binding_*`, `passages`, `sources`, `claims` | `db/seed-e2e.ts:989-1012`; incident 21:16:47Z on 2026-09-12 | **FIX-GATE06-5** (web-client sprint 06) | Corpus-ingest pre-step and gate rerun |
| Integration suites run by `pnpm test:integration` | Whatever the suite truncates in the database `DATABASE_URL` names, which defaults to the shared cluster | `sprint14-etl-and-blob.test.ts:204-230` and `:60-61`; `sprint29-cutover-etl.test.ts:213-239` and `:89-90`; `truncateMissionTables()` (`mission-red.helpers.ts:680-692`) in 16 suites; 24 files with TRUNCATE; 129 files with a `:5432` literal | **FUL-FIX-024** (RC0), plus FUL-FIX-023 (RC1) | Every task whose AC runs the integration project, and the gate rerun |

**The exclusion list.** The list at `db/seed-e2e.ts:995-1007` has 11 entries:
- `drizzle_migrations`;
- `data_plane_ponr`;
- `candidates`;
- the eight tables migration 0043 guards against TRUNCATE: `belief_scores`, `weight_versions`, `weight_components`, `domain_tier_versions`, `domain_tiers`, `touches`, `probes`, and `claim_evidence_bindings`.

**Live state after the 21:16:47Z recurrence** (read-only query):

| Table | Rows |
|---|---|
| `mission_runs` | 0 |
| The four `fulcrum_binding_*` tables | 0 |
| `passages` | 0 |
| `sources` | 0 |
| `candidates` | 1,083 |
| `belief_scores` | 583 |

### How FUL-FIX-024 isolates the lane

The fix sits where every integration suite passes through: the `integration` project in `vitest.workspace.ts`. A per-suite fix would keep missing the next suite.

1. **Global setup** (`tests/setup/integration-database.global-setup.ts`, new):
   - starts one private Postgres 18 cluster per run through `startPostgresCluster` (`cutover/isolated-lifecycle.ts:166-251`), which creates `holocron_nonprod`, enables `vector`, and runs `db:migrate`;
   - runs `db seed --reset --json`, the precondition CI already establishes (`ci-integration.yml:77-93`);
   - sets `DATABASE_URL`, `DATABASE_URL_OWNER`, and a cluster record (`HOLOCRON_IT_PRIVATE_CLUSTER`: host, port, data directory, PID).
   - It ignores an inherited `DATABASE_URL`, so existing VERIFY commands that prefix `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod` run on the private cluster unchanged.
2. **Per-file setup** (`tests/setup/integration-database.setup.ts`, new): before each test file's imports, it throws `INTEGRATION_SHARED_DATABASE_REFUSED` with a remedy when the effective URL resolves to port 5432 on loopback or does not match the cluster record.
3. **Teardown:** the cluster stops on normal completion, SIGINT, and SIGTERM. Only the recorded directory is removed.
4. **Audit:** every `:5432` literal in the integration trees is classified. None may be a hardcoded connection.

**Verified mechanism.** A scratch experiment on this repo's installed Vitest 4.1.0, under both the forks and threads pools, showed:
- a value set in a project `globalSetup` reaches worker `process.env` before test imports, and reaches child processes;
- `provide`/`inject` works from a `setupFiles` entry;
- root `setupFiles` still run beside project ones;
- the global-setup teardown runs.

**Proof.** FUL-FIX-024's proof lane (`tests/lane-isolation/`) is collected by no unit, integration, or live glob. It carries these ACs:
- AC-1, RED: `sprint14-etl-and-blob` on pre-change code empties seeded sentinel rows in a stand-in cluster.
- AC-2, GREEN: the same sentinel rows survive a full `pnpm test:integration`.
- AC-3: file-by-file comparison with a pre-change baseline on an identically provisioned cluster, with no new skips.
- AC-4: interrupt teardown.
- AC-5: the tripwire.
- AC-6: the hardcoded-port audit.

**FUL-FIX-023's role.** It keeps the reviewed refusal design, comparing host, port, and data directory, now keyed to FUL-FIX-024's cluster record. It covers truncation outside the lane.

### Cross-PRD and CI impact of FUL-FIX-024

| Consumer | Today | After FUL-FIX-024 | Handling |
|---|---|---|---|
| Web-client task ACs (22 spec files): single-file integration runs of `service/sprint01-seeded-public-article`, `service/sprint16-public-article`, `service/article-provenance-projection`, `service/slug-divergence-corpus`, `service/long-form-gate-heading`; 7 references to `pnpm test:integration` | Run against the shared database. `sprint01-seeded-public-article` itself runs `seed:e2e --reset` "against the shared DB" (`service/sprint01-seeded-public-article.test.ts:103-112`). | Run on the lane cluster; they stop resetting the shared database | FUL-FIX-024 AC-3 lists these suites with baseline and post-change outcomes. A web-client step that relied on one of them seeding the shared database would surface there. |
| Web-client FIX-GATE06-5 guard test (`packages/platform/tests/integration/seed-e2e-reset-scope.test.ts`) | Not yet landed | Runs on the lane cluster; its spec already requires a private database | No file overlap: FIX-GATE06-5 writes only `seed-e2e.ts` and its test. |
| Web-client e2e (`scripts/e2e-web.mjs`, `packages/web/vitest.config.ts`, `e2e-web.yml`) | Separate from the integration project | Unchanged | none |
| CI `ci-integration.yml` (`runs-on: [self-hosted, holocron, integration]`) | The integration job never runs: no runner carries those labels, and the last eight runs were cancelled or are still queued with no runner | Once a runner exists, the suite runs on a runner-local private cluster; the seed step no longer feeds it (the global setup reseeds its own cluster); the live-lane seed step is unchanged | Before anyone relies on this lane again, FUL-OPS-001 (BLOCKED-ON-OPERATOR-PUSH) verifies the runner host with the smoke driver and records a real dispatched run. It does not gate FUL-FIX-024. No workflow edit is in scope. See [CI runner prerequisite](#ci-runner-prerequisite). |
| Fulcrum sprint-02 and sprint-03 locked flows (12 flows, `run_cmd` = `pnpm vitest run --project integration <file>`) | Run against the shared database | Run on the lane cluster with the same commands and files | AC-3 lists each flow's suite. FUL-FIX-022 makes `bin/fulcrum-second-mission-gate.sh` prefer an inherited `DATABASE_URL` over `.env`, so FLOW-FULCRUM-SECOND-MISSION reaches the lane cluster. |
| Sprint 04 (`tests/harness/fulcrum-vitest.config.ts`, standalone) | Creates `holocron_fulcrum_s04_*` databases on the cluster `DATABASE_URL` names | Unchanged; not part of the integration project | No pending sprint-04 task lists `vitest.workspace.ts`, `tests/setup/**`, or `isolated-lifecycle.ts` |

## CI runner prerequisite

FUL-FIX-024 moves `pnpm test:integration` onto a runner-local Postgres 18 cluster. In CI, the self-hosted runner must therefore have `postgresql@18` and `pgvector`. Nothing proved that: `startPostgresCluster` has never run in CI, because CI always sets `DATABASE_URL`.

### What exists today

Read-only checks on 2026-09-12:

| Source | Finding |
|---|---|
| `.github/workflows/ci-integration.yml:47` | The integration job needs a runner labelled `self-hosted`, `holocron`, `integration`. The workflow declares `workflow_dispatch` (`:7`). |
| GitHub API `repos/hackerpug-ai/holocron/actions/runners` and `orgs/hackerpug-ai/actions/runners` | 0 runners in both |
| `gh run list` and `gh run view` for `ci-integration.yml` | The 8 newest runs (2026-09-05 to 2026-09-12) never got a runner: 7 cancelled after a day in the queue, 1 still queued. `runnerName` is null on every integration job. |
| `docs/ci/self-hosted-runner.md`, `docs/ci/runner-labels.md` | Label contract and registration steps; no host named |
| inference1 `/Users/inference1/actions-runner-s20` (`.runner`, `_diag`) | Agent `inference1-s20`, registered 2026-07-20 with `self-hosted,holocron,e2e` (no `integration`); last "Listening for Jobs" 2026-07-25; no runner process or service now. Has postgresql@18 `initdb` and `pg_ctl` and pgvector for Postgres 18. |
| laptop, inference2, `holocron` application host | No runner installation. The laptop has postgresql@18 and pgvector; inference2 and the `holocron` host have neither at the checked paths. |
| `scripts/ci/register-runner.sh:6` | Defaults `GITHUB_REPOSITORY` to `hackerpug-ai/holocron-client`, a different repository |

**Consequence.** The integration CI lane does not run at all today. FUL-FIX-024 therefore cannot turn a running check red, and it also cannot prove its prerequisite on a runner that does not exist.

### Ruling (2026-09-12)

The team lead re-ruled FUL-FIX-024's AC-7. The CI integration lane has no runner at all, so FUL-FIX-024 cannot turn a running check red, and a merge gate that waits on an unregistered host would block 16 tasks for a risk that does not exist today. Registering a runner is the operator's decision.

| Check | Proves | How | Gate | Status |
|---|---|---|---|---|
| FUL-FIX-024 AC-7 (local proof) | The private-cluster path works end to end from the task commit on the host that runs the lane today | `runner-host-smoke.sh --local`, from a clean clone of the task commit: record postgresql@18 `initdb`, `pg_ctl`, and pgvector; run `PLATFORM_IT=1 pnpm test:integration`, whose global setup starts the cluster through `startPostgresCluster`, migrates, and logs a `integration lane cluster:` line with the port, data directory, PID, and `vector` version; confirm teardown. Host services and runner configuration stay byte-identical. No GitHub, runner, or SSH dependency. | Merge and completion gate of FUL-FIX-024 | Pending with FUL-FIX-024 (RC0) |
| FUL-OPS-001 (BLOCKED-ON-OPERATOR-PUSH) | A CI integration runner exists, its host passes the smoke driver, and a real dispatched run starts the lane cluster | The runbook below | None; own status; no wave waits on it | Open. Never claimed done without a real run URL. |

### Before anyone relies on the CI integration lane again

Complete FUL-OPS-001. Run these steps in order.

1. **Register a runner** on a host that has postgresql@18 and pgvector. inference1 and the laptop had both on 2026-09-12. Extract the GitHub Actions runner package into the runner directory first; `scripts/ci/register-runner.sh` refuses to run without it.
   ```bash
   export GITHUB_REPOSITORY=hackerpug-ai/holocron   # register-runner.sh:6 defaults to hackerpug-ai/holocron-client
   export RUNNER_DIR="$HOME/actions-runner-integration"
   export RUNNER_LABELS=self-hosted,holocron,integration
   export RUNNER_TOKEN='<registration token from repo Settings > Actions > Runners; never echo or commit>'
   ./scripts/ci/register-runner.sh
   cd "$RUNNER_DIR" && ./run.sh   # or install it as a service with ./svc.sh
   ```
2. **Confirm GitHub sees it online.** Expect one runner with all three labels and status `online`, and exit 0 from the repository probe:
   ```bash
   gh api repos/hackerpug-ai/holocron/actions/runners --jq '.runners[] | {name, status, labels: [.labels[].name]}'
   GITHUB_TOKEN="$(gh auth token)" GITHUB_REPOSITORY=hackerpug-ai/holocron bin/holo ci runner:status --json
   ```
3. **Verify the runner host** from the laptop, after the operator pushes main. Expect `RUNNER_HOST_SMOKE: PASS`:
   ```bash
   bash tests/lane-isolation/runner-host-smoke.sh --host <ssh-alias> --commit "$(git rev-parse origin/main)"
   ```
4. **Dispatch and read the run.** Expect a `integration lane cluster:` line on a port other than 5432 and no `INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE`. Record the run URL in `.tmp/FUL-OPS-001/ci-dispatch.json`:
   ```bash
   gh workflow run ci-integration.yml --repo hackerpug-ai/holocron --ref main
   gh run list --repo hackerpug-ai/holocron --workflow ci-integration.yml --limit 1 --json databaseId,url
   gh run watch <run-id> --repo hackerpug-ai/holocron
   gh run view <run-id> --repo hackerpug-ai/holocron --log | grep -E 'integration lane cluster:|INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE'
   ```

## Per-task reconciliation

Full deltas and amended ACs live in each task file. This section is the index.

### FUL-INFRA-002

- **Status:** (c) superseded.
- **Evidence:**
  - ADR-007 (`09-technical-requirements/00-architecture-decisions.md:23,117-125`) makes Fulcrum a client of the fleet's packaged loopback router, pinned to inference1 and inference2.
  - FIX-FUL-PLAT-028-1 (`843c73f05`) put that router on `127.0.0.1:4545`. It serves `divergent` and `convergent` from the two minis (`~/.fleet/.run/laptop/router.yaml:80-106`), matching `deploy/fleet/fulcrum-roles.json:5-12`.
  - The `:4547` image router exists only on the unmerged `archive/kb-run-sprint/sprint-01/FUL-INFRA-002-pre-monorepo` (`e7fe64b7b`).
- **Delta:** none. The "request fleet role names, not coder groups" guarantee moved to FUL-PLAT-007.

### FUL-PLAT-002

- **Status:** (b) landed under its own id; 2 points remain.
- **Evidence:** AC-1–AC-3 hold in code (`fulcrum/gate/admission.ts:120-143`, `admission-writer.ts:159-166`).
- **Delta:** two test fixes, both in the test file only.
  - AC-4 must test `gradeByRecencyWindow` (`gate/grade.ts:48-56`, called at `admission.ts:133`).
  - AC-5 must follow imports; `gate/verify-quote.ts:11` reaches `research/quote-match.ts`.
- **Gate:** 1, 2 (via FUL-PLAT-009). **Conflict:** none; FUL-PLAT-024 edits `admission-writer.ts`, this delta does not.

### FUL-PLAT-003

- **Status:** (a) still needed.
- **Evidence:** no Scope file exists; only review commits name it.
- **Repairs before dispatch:**
  - Carry `provenance_group` at INSERT; `claim_evidence_bindings` is append-only (`0041_fulcrum_ledger.sql:258`).
  - `sources.self_sourced` is boolean (`0041:174`).
  - Use the landed dev-revenue components.
- **Gate:** no literal. **Conflict:** none.

### FUL-PLAT-004

- **Status:** (b) arithmetic landed as FUL-PLAT-019.
- **Evidence:** `computeComponentBreakdown`, `fulcrum/rescore.ts:73-104`, `b576c156b`.
- **Delta:**
  - A per-cycle writer on the caller's transaction.
  - Record UNKNOWN instead of omitting it (`rescore.ts:234`).
  - Fixtures from the dev-revenue contract.
  - Keep weighted `disconfirmation_total` (`rescore.ts:237`).
- **Gate:** 2. **Conflict:** none.

### FUL-PLAT-005

- **Status:** (b) landed under its own id.
- **Delta:**
  - Ship `missions/dev-revenue/contract.json`. None exists, and `holocron_nonprod` has 0 dev-revenue ladder rows.
  - Record an append-only activation on every apply. A no-op re-apply writes 0 rows (`contract-compile.ts:340-356`), so the resolver (`holo.ts:1532-1563`) keeps returning the newest fixture mission.
  - AC-4: accept `rubric_json` as the location.
  - AC-5: moved to FUL-PLAT-008.
- **Gate:** 1, 2, and the apply pre-step. **Conflict:** `holo.ts` import (FUL-PLAT-024, FUL-PLAT-027); migration number `0050`.

### FUL-PLAT-006

- **Status:** (a) still needed.
- **Evidence:**
  - The retrieve executor writes no `sources` row (`runtime.ts:868-945`).
  - The quote still verifies against its own 280-character slice (`runtime.ts:367-386`, from `5182f06d9`).
- **Changes:**
  - Fixtures come from FUL-FIX-005.
  - Bind the ingested provenance source rather than inserting another.
  - Count rows per run.
  - AC-3 moved to FUL-PLAT-012.
  - AC-4 restated.
- **Gate:** 1, 2. **Conflict:** `runtime.ts` (FUL-PLAT-024).

### FUL-PLAT-007

- **Status:** (b) attestation landed for `holo mission:cycle` only.
- **Evidence:** `fulcrum/model-client.ts:130` and `fulcrum/cycle-attribution.ts:43`, used only from `mission/cycle.ts:489-661`.
- **Delta:** on the fulcrum path,
  - route chat stages through those exports;
  - persist served model and node on stage rows;
  - enforce real distinctness;
  - fail closed without identity headers;
  - persist the measured query-embedding length.
- **Gate:** 2. **Conflict:** `runtime.ts` (FUL-PLAT-024); the AC-2 router rebind conflicts in time with FUL-INFRA-013.

### FUL-PLAT-008

- **Status:** (a) still needed; the template still has 7 stages (`templates/evidence-research.ts:49-106`).
- **Repairs:**
  - Resolve the MAP/gate order.
  - Meter local cost and accept a per-run cap; today's cap cannot fire.
  - Own the registry grant relaxation (`registry.ts:953-956`).
  - Stop using `evaluateEvidenceGate` as the admission record.
  - Commit without `--components`.
- **Gate:** 1, 4. **Conflict:** `runtime.ts`, `registry.ts` (FUL-PLAT-024).

### FUL-PLAT-009

- **Status:** (b) idempotency and atomic finalize landed in sprint 15.
- **Delta:**
  - The commit writes candidate, claims, admission, provenance, score, and relations in one transaction.
  - `candidateId` and `dossierPath` go on the commit and the replay.
  - Add the SIGKILL test.
  - AC-4 narrowed; AC-2's uniqueness half dropped.
- **Gate:** 1, 3, 4. **Conflict:** `runtime.ts`, `admission-writer.ts` (FUL-PLAT-024).

### FUL-PLAT-010

- **Status:** (b) a mission-level renderer landed in sprints 02 and 03.
- **Delta:**
  - An additive `{candidateId}.md` with the step-2 literals in an injection-safe header.
  - UNKNOWN and prior rendered per the landed contract.
  - `FULCRUM_DOSSIER_NOT_COMMITTED` for an unscored candidate.
  - Byte-stable output.
  - Sprint-02 dossier and brief surfaces unchanged.
- **Gate:** 2. **Conflict:** none.

### FUL-PLAT-011

- **Status:** (b) publish seam and fail-closed embed helper exist.
- **Delta:**
  - Publish the candidate dossier under the cycle run, with inline 1024-dim passages.
  - Set `self_sourced = true`.
  - Use a refused-connect fixture instead of stopping minis.
  - Assert on role-only telemetry.
- **Gate:** 2 (exercised). **Conflict:** none; it follows FUL-FIX-005 on `corpus-write.ts`.

### FUL-PLAT-012

- **Status:** (b) FUL-PLAT-021 gave `holo fulcrum` a partial surface.
- **Delta:**
  - Print the literals from the run's own commit.
  - Fix the `runId` overwrite.
  - Add `--budget-usd`.
  - Add the runtime corpus-only guard for both `holo fulcrum` and `mission resume`.
  - Add `holo fulcrum dossier`.
- **Gate:** 1, 3, 4, 5. **Conflict:** `holo.ts` (FUL-PLAT-024, FUL-PLAT-027); `runtime.ts` (FUL-PLAT-024).

### FUL-INFRA-003

- **Status:** (a) still needed.
- **Changes:**
  - Retarget `:4547` to `:4545`.
  - Use the landed error codes.
  - Build AC-3 on sprint 04's exclusive router binding fixture.
  - Build AC-4 on sprint 02's FUL-INFRA-009 stop/restore playback.
  - AC-6 counts executed tests.
- **Gate:** dark. **Conflict:** `holo.ts`; router timing with FUL-INFRA-013.

### FUL-FIX-024 (new, cycle 3)

Puts the whole `integration` project on one private Postgres 18 cluster per run (database `holocron_nonprod`), through a `globalSetup` and a per-file tripwire, and tears the cluster down on exit and interrupt. See [How FUL-FIX-024 isolates the lane](#how-ful-fix-024-isolates-the-lane).

- **WRITE-ALLOWED:**
  - `vitest.workspace.ts` (integration project only);
  - two new files under `tests/setup/`;
  - the `export` on `startPostgresCluster`;
  - a new proof lane under `tests/lane-isolation/`;
  - any integration file the AC-6 audit classifies as a hardcoded `connection`.
- **Gate:** protects steps 1–3; hard prerequisite of RC1+ and the rerun.
- **Conflict:** none with sprint 04.
- **Definition of Done (cycle 5):**
  - *Merge and completion gate:* AC-1 to AC-7. AC-7 is a local proof on the host that runs the lane today, with no GitHub, runner, or SSH dependency.
  - *Not a gate:* the CI integration lane, which has no runner. Before anyone relies on it again, complete FUL-OPS-001 (BLOCKED-ON-OPERATOR-PUSH).

### FUL-FIX-023 (new, narrowed in cycle 3)

`truncateMissionTables()` truncates only the lane cluster recorded by FUL-FIX-024, matched by host, port, and data directory, and refuses everywhere else. This is defense in depth for runs that bypass the lane.

- **Gate:** protects steps 1 and 3.
- **Conflict:** none.

### FUL-FIX-005 (new)

`holo fulcrum:corpus-ingest --manifest` reuses sprint 04's pinned-capture manifest schema. It writes provenance `sources` rows plus 1024-dim embedded passages in one transaction, and ships a dev-revenue corpus of US federal public-record captures.

- **Gate:** 1, 2; also a pre-step, which requires FIX-GATE06-5.
- **Conflict:** one `holo.ts` case.

### FUL-FIX-006 (new, unchanged since cycle 1 in scope)

`holo mission retire <runId>` re-keys a `failed` run's idempotency key and appends an audit event. It refuses every other status.

The two stale rows from 2026-09-12 are already gone, erased by the reset. The runtime still replays any terminal run, so every failed gate attempt recreates the trap.

- **Gate:** 1, 3; also a pre-step.
- **Conflict:** one `holo.ts` branch.

### FUL-FIX-022 (new)

Moves `bin/fulcrum-second-mission-gate.sh` and the `fulcrum-alias-uses-existing-template` test case from `--claims` to ingested corpora, so FUL-PLAT-012's refusal cannot regress sprint 03.

- **Cycle 3 addition:** the script keeps an inherited `DATABASE_URL` and reads `.env` only when it is unset, so the locked flow run inside the lane reaches the lane cluster.
- **Depends on:** FUL-FIX-024.
- **Gate:** 5.
- **Conflict:** none.

### FUL-OPS-001 (operator follow-up, cycle 5)

An operator registers a runner labelled `self-hosted`, `holocron`, `integration` against `hackerpug-ai/holocron`, verifies its host with `runner-host-smoke.sh --host`, and, after pushing main, dispatches `ci-integration.yml` and records a real run URL. See the runbook in [CI runner prerequisite](#ci-runner-prerequisite).

- **Status:** its own; labelled BLOCKED-ON-OPERATOR-PUSH. Never claimed done without a real run URL.
- **Gate:** none. No RC wave waits on it.
- **Conflict:** none; it writes only `.tmp/FUL-OPS-001/`.

## Corpus prerequisite

**Decision: a task (FUL-FIX-005) plus an operator pre-step.** The pre-step waits for FIX-GATE06-5. FUL-FIX-024 protects the corpus from routine test runs.

### Why the corpus is empty

Both sources in [Shared-database collision](#shared-database-collision) can empty `passages` and `sources` in the shared `holocron_nonprod`. The 19 `documents` left are E2E seed fixtures without passages.

### Why no existing supported path is enough

| Supported path | Why it cannot seed an admissible corpus |
|---|---|
| `holo etl:vectors` | Needs a succeeded `etl_runs` row (`etl/latest-run.ts:41-43`); `holocron_nonprod` has none. It regenerates passages from a cutover export, not a research corpus. |
| MCP `store_document` → `ingestDocument` → `writeDocumentCorpus`, then `holo embed:run` | Produces passages, but the source row has `url = holocron://document/<id>`, a document-id-salted hash, and no `normalized_text`, `source_domain`, or `retrieved_at` (`etl/corpus-write.ts:72-73,121-133`). Admission then records `domain_unclassified`, and step 2 has no https URL. |
| `holo evidence:seed` | Development fixture seed for the evidence ledger. It is not the real corpus. |
| `holo fulcrum:binding-pack import` (sprint 04) | Writes provenance `sources` rows from a sha256-pinned manifest, but marks them self-sourced and writes no passages (`fulcrum/binding-capture.ts:215-245`). |

### What FUL-FIX-005 adds

- **Command:** `holo fulcrum:corpus-ingest --manifest <file>`. It reuses `BindingImportManifestSchema` (`fulcrum/binding-contract.ts:169-187`).
- **Writes, in one transaction:** documents, provenance sources (https url, verified registrable domain, capture-time `retrieved_at`, full text, bound hash), and passages embedded at 1024 dimensions.
- **Shipped corpus:** a pinned dev-revenue manifest of US federal public-record pages (sec.gov, irs.gov). Those pages are public domain.

### Freshness

Admission ages evidence from `retrieved_at` (`fulcrum/gate/admission.ts:128`). The grade is `round2(tier × (1 − age/window))` (`gate/grade.ts:48-56`). Under dev-revenue's demand component (90-day window, floor 0.3), a sec.gov capture (tier 1.0) admits only while it is at most 63 days old. Recapture older artifacts before a rerun.

### Operator pre-step

After FIX-GATE06-5, FUL-FIX-024, FUL-FIX-005, and FUL-PLAT-005 are on `main`, apply dev-revenue, then ingest the manifest in the same sitting as the gate. See [Gate rerun pre-steps](#gate-rerun-pre-steps).

## Stale mission runs

| Run id | Idempotency key | Status on 2026-09-12 20:08Z | Now |
|---|---|---|---|
| `01a0973c-3ab3-79f6-bedf-d99f3bd4c2e2` | `fulcrum:Assess whether usage-based AI support automation can sustain 70% gross margin:default` | failed, `MISSION_RETRIEVE_EMPTY` | gone (21:16:47Z reset) |
| `01a0973c-a1b2-7d39-bacc-f6780cc4bb1c` | `fulcrum-human-gate-01` | failed, `MISSION_RETRIEVE_EMPTY` | gone (21:16:47Z reset) |

- **Why a failed run blocks a rerun.** Gate steps 1 and 3 run without `--fresh`. `createMissionRun` returns the existing run for the key (`runtime.ts:2795-2830`), and a terminal run comes back as a replay (`runtime.ts:4226-4227`). Any failed attempt under a gate key recreates this trap.
- **Supported way today: none.**
  - No CLI command, API, or runtime function cancels, retires, or re-keys a run. `holo mission` has only `template:register`, `run`, `resume`, `status`, `runner:status`, and `seed` (`holo.ts:8259-9024`).
  - Hand-written SQL is not a supported path.
  - A web-client seed reset erased these two rows, but only by wiping the shared database; that is the collision above, not a cleanup method.
- **Plan.** FUL-FIX-006 adds `holo mission retire <runId>`. Before the rerun, retire every failed run under the two gate keys (pre-step 8). An empty lookup needs no action.

## Execution waves

Implementer and reviewer per task. A wave starts only after its dependencies merge.

| Wave | Tasks (parallel within a wave) | Agents | Depends on | Waits for sprint 04 or other PRDs |
|---|---|---|---|---|
| RC0 | FUL-FIX-024 | mastra-implementer → mastra-reviewer + test-quality-reviewer | — | no; lands before any task whose AC runs `pnpm test:integration`. AC-7 is a local proof (re-ruled 2026-09-12). |
| RC1 | FUL-FIX-023, FUL-PLAT-002 (delta), FUL-PLAT-003, FUL-FIX-005 | mastra-implementer → mastra-reviewer (add test-quality-reviewer for FUL-PLAT-002) | FUL-FIX-024 | FUL-FIX-005's `holo.ts` case: land before FUL-PLAT-024 starts, or rebase after FUL-PLAT-027 |
| RC2 | FUL-PLAT-004 (delta), FUL-FIX-006 | mastra-implementer → mastra-reviewer | FUL-PLAT-003; FUL-FIX-005 | FUL-FIX-006: same as RC1 |
| RC3 | FUL-PLAT-005 (delta) | mastra-implementer → mastra-reviewer | FUL-FIX-006 (`holo.ts` merge order) | Same as RC1; coordinate migration number with FUL-PLAT-024 |
| RC4 | FUL-PLAT-006 | mastra-implementer → mastra-reviewer | FUL-FIX-005, FUL-PLAT-005 | **Yes:** FUL-PLAT-024 merged |
| RC5 | FUL-PLAT-007 (delta) | mastra-implementer → mastra-reviewer | FUL-PLAT-006 (`runtime.ts` order) | **Yes:** FUL-PLAT-024; never alongside FUL-INFRA-013 |
| RC6 | FUL-PLAT-008 | mastra-implementer → mastra-reviewer | FUL-PLAT-004, 005, 006, 007 | **Yes:** FUL-PLAT-024 |
| RC7 | FUL-PLAT-009 (delta) | mastra-implementer → mastra-reviewer | FUL-PLAT-002, 003, 004, 008 | **Yes:** FUL-PLAT-024 |
| RC8 | FUL-PLAT-010 (delta), FUL-FIX-022 | mastra-implementer → mastra-reviewer; devops-engineer → mastra-reviewer | FUL-PLAT-004, 007, 009; FUL-FIX-005, FUL-FIX-024, FUL-PLAT-009 | FUL-FIX-022 AC-1 uses the shared database: after FIX-GATE06-5 |
| RC9 | FUL-PLAT-011 (delta) | mastra-implementer → mastra-reviewer | FUL-PLAT-003, 010; FUL-FIX-005 | no |
| RC10 | FUL-PLAT-012 (delta) | mastra-implementer → mastra-reviewer | FUL-PLAT-006, 008, 009, 010, 011; FUL-FIX-022 | **Yes:** FUL-PLAT-024 and FUL-PLAT-027 merged |
| RC11 | FUL-INFRA-003 | devops-engineer → mastra-reviewer | all of the above | not during FUL-INFRA-013 |
| Gate | Pre-steps below, then the unchanged five steps (`kb-run-human-tests`) | — | RC11, **web-client FIX-GATE06-5 on main** | not during FUL-INFRA-013 |

FUL-INFRA-002 is not dispatched. FUL-OPS-001 is an operator follow-up outside the waves; no wave waits on it.

## Sprint-04 conflicts

Sprint 04 is in progress in another session. At `ad73d75aa`:

- FUL-PLAT-022 is `in_progress`; its status line is uncommitted in the main checkout.
- FUL-PLAT-023, FUL-PLAT-024, FUL-PLAT-027, and FUL-INFRA-013 are Backlog.

Sprint-04 sessions also write to the shared database; the 21:16:47Z reset erased a concurrent sprint-04 session's state.

| Shared resource | Sprint-01 writers | Sprint-04 writers | Resolution |
|---|---|---|---|
| `packages/platform/src/mission/runtime.ts` | FUL-PLAT-006, 007, 008, 009, 012 | FUL-PLAT-024 | RC4 starts after FUL-PLAT-024 merges |
| `packages/platform/src/mission/registry.ts` | FUL-PLAT-008 | FUL-PLAT-024 | Same |
| `packages/platform/src/fulcrum/admission-writer.ts` | FUL-PLAT-009 (transaction type only, if needed) | FUL-PLAT-024 | Same |
| `packages/platform/src/cli/holo.ts` | FUL-FIX-005, FUL-FIX-006, FUL-PLAT-005, FUL-PLAT-012, FUL-INFRA-003 | FUL-PLAT-024, FUL-PLAT-027 | RC1–RC3 are additive and land before FUL-PLAT-024 starts or rebase after FUL-PLAT-027; FUL-PLAT-012 waits for FUL-PLAT-027 |
| `vitest.workspace.ts`, `tests/setup/**`, `cutover/isolated-lifecycle.ts`, `tests/lane-isolation/**` | FUL-FIX-024 (FUL-FIX-023 adds one proof file) | none; sprint 04 runs its own standalone config | No conflict |
| Migration numbers | FUL-PLAT-005 (`0050`) | FUL-PLAT-024 names `0048_fulcrum_kill_question_outcomes.sql`, but `0048_documents_updated_at.sql` and `0049_…` exist | Assign numbers at merge time |
| `tests/harness/**` | none (FUL-PLAT-007 AC-2 imports only) | FUL-INFRA-012 (landed) | No conflict |
| Router on `127.0.0.1:4545` (runtime, not a file) | FUL-PLAT-007 AC-2, FUL-INFRA-003, the gate rerun | FUL-INFRA-013 rebinds roles during its proof | Never run concurrently |
| `binding-measure.ts`, `fulcrum-binding-measure.ts` | none | FUL-PLAT-022, 023 | No conflict |

## Gate rerun pre-steps

Run these after RC11 lands. The five gate steps in `SPRINT.md` stay unchanged.

### Pre-steps

1. **Hard prerequisite: confirm the shared-database fixes are on `main`.**
   ```bash
   cd /Users/justinrich/Projects/holocron
   git log --oneline -1 main -- packages/platform/tests/integration/seed-e2e-reset-scope.test.ts
   git log --oneline -1 main -- tests/setup/integration-database.global-setup.ts
   git log --oneline -1 main -- tests/lane-isolation/truncate-refusal.test.ts
   PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/seed-e2e-reset-scope.test.ts
   ```
   Expect:
   - a commit line from each `git log`, for FIX-GATE06-5, FUL-FIX-024, and FUL-FIX-023;
   - exit 0 from the FIX-GATE06-5 guard test;
   - a lane log that names a private cluster port, not 5432.

   If any `git log` prints nothing, stop: do not ingest the corpus or run the gate.
2. Point the CLI at the Fulcrum database. Do not source `.env`; it names `mortal_context`.
   ```bash
   export DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod
   ```
3. Confirm the services. Expect `accepting connections`, then a list that includes `divergent`, `convergent`, and `qwen3-embedding`:
   ```bash
   pg_isready -h 127.0.0.1 -p 5432
   curl -s http://127.0.0.1:4545/v1/models | jq -r '.data[].id'
   ```
4. Belt-and-braces: confirm nothing that still writes to or rebinds shared state is mid-run. Expect no output.
   ```bash
   pgrep -fl 'seed:e2e|role-swap.test.ts'
   ```
   - `seed:e2e` covers a web-client harness boot or lane, now narrowed by FIX-GATE06-5.
   - `role-swap.test.ts` is sprint-04 FUL-INFRA-013, which rebinds the router.
   - `pnpm test:integration` runs are safe after FUL-FIX-024, because they use a private cluster, and need not be stopped.

   This check backs up pre-step 1; it does not replace it.
5. Make dev-revenue the active mission. Expect stdout containing `mission=dev-revenue contract_version=`:
   ```bash
   bin/holo fulcrum:mission-apply packages/platform/src/fulcrum/missions/dev-revenue
   ```
6. Ingest the gate corpus. Expect exit 0:
   ```bash
   bin/holo fulcrum:corpus-ingest --manifest packages/platform/src/fulcrum/missions/dev-revenue/corpus/manifest.json
   ```
7. Check the corpus. Expect a count above 0, then a count of at least 1:
   ```bash
   psql "$DATABASE_URL" -Atc "select count(*) from passages where embedding is not null"
   psql "$DATABASE_URL" -Atc "select count(*) from sources where url like 'https://%' and source_domain in ('sec.gov','irs.gov') and retrieved_at > now() - interval '60 days'"
   ```
   If the second count is 0, the captures are too old to admit; recapture them before continuing.
8. Retire stale failed runs under the two gate keys. Expect `retired: true` for each id the query prints; an empty result needs no action.
   ```bash
   psql "$DATABASE_URL" -Atc "select id from mission_runs where template_key='evidence-research' and status='failed' and idempotency_key in ('fulcrum-human-gate-01','fulcrum:Assess whether usage-based AI support automation can sustain 70% gross margin:default')" \
     | while read -r id; do bin/holo mission retire "$id" --json; done
   ```

### Step-by-step

Run gate steps 1–5 exactly as written in [SPRINT.md](./SPRINT.md#test-steps), in the same sitting as the pre-steps.

## Risks and assumptions

### Risk table

| Risk | Evidence | Owner or check | Status on 2026-09-12 |
|---|---|---|---|
| The CI integration lane is dead (operator follow-up) | GitHub lists 0 repository and 0 organization runners; the 8 newest `ci-integration.yml` runs never got a runner (7 cancelled after a day queued, 1 still queued); `inference1-s20` is labelled `e2e` and idle since 2026-07-25. The integration lane has not run since at least 2026-09-05, independent of this plan. | Operator: register and verify an `integration` runner, then dispatch `ci-integration.yml` (FUL-OPS-001, BLOCKED-ON-OPERATOR-PUSH) | Open (operator). Blocks no wave. |
| The first CI run on a new runner cannot start the lane cluster | `startPostgresCluster` has never run in CI; FUL-FIX-024 fails closed with `INTEGRATION_PRIVATE_CLUSTER_UNAVAILABLE` | FUL-FIX-024 AC-7 proves the path locally; FUL-OPS-001 verifies the runner host with `runner-host-smoke.sh --host` before anyone relies on the lane | Open until FUL-OPS-001 records a real run URL |
| The runner registration script targets another repository | `scripts/ci/register-runner.sh:6` defaults `GITHUB_REPOSITORY` to `hackerpug-ai/holocron-client` | FUL-OPS-001 runbook step 1 sets `GITHUB_REPOSITORY=hackerpug-ai/holocron`; `scripts/ci/**` is outside every task's scope | Open (operator) |
| The web-client seed reset erases the corpus and runs | `db/seed-e2e.ts:989-1012`; incident at 21:16:47Z | FIX-GATE06-5 (web-client sprint 06); hard prerequisite of the corpus-ingest pre-step and the rerun | Planned at `c5e6b095f`, in progress. Until it lands, sprint-01 tests that deliberately write to the shared database (FUL-FIX-005's CLI ingest, FUL-FIX-006, FUL-FIX-022 AC-1) can lose rows mid-run. |
| Integration suites truncate the shared database | 24 files with TRUNCATE; `sprint14-etl-and-blob.test.ts:204-230`, `sprint29-cutover-etl.test.ts:213-239` | FUL-FIX-024 (lane isolation, AC-1 to AC-6); FUL-FIX-023 (mission-table refusal) | Planned in RC0 and RC1 |
| Lane-isolation limits | A connection string built at runtime from other variables evades both the AC-6 source audit and the per-file tripwire, which checks only `DATABASE_URL` and `DATABASE_URL_OWNER`; commands outside the integration project (the standalone sprint-04 lane, ad hoc `bin/holo` calls) are not isolated | Accepted limits, named in FUL-FIX-024 | Accepted |
| Web-client suites relied on seeding the shared database | Service suites that web-client tasks run through the integration project move to the lane cluster | FUL-FIX-024 AC-3 lists them with baseline and post-change outcomes | Surfaces in AC-3 |
| Sprint 04 stalls | Waves RC4–RC10 edit files that FUL-PLAT-024 and FUL-PLAT-027 also edit | Orchestrator negotiates file locks if sprint 04 stalls | Waiting on sprint 04 |
| Amended REQUIREMENT-CONTRACT JSON is stale | Amended task files keep their original contract blocks | Regenerate the contracts before any `validate_scenario` audit; the amendment sections govern | Open |
| Laptop in the router's embed group | The live router's `qwen3-embedding` group includes `127.0.0.1:8003`, contrary to ADR-007 | Not owned by this plan; fleet configuration | Open; fails no gate literal |

### Assumptions

- **Evidence limits.** Evidence is HEAD `ad73d75aa`, read-only queries on 2026-09-12, read-only GitHub API and run-history queries, and a read-only SSH probe. No product tests were re-run, so the "met" verdicts for FUL-PLAT-002 and FUL-PLAT-005 rest on code reading, merge history, and red-hat notes.
- **Gate text.** The five gate steps stay unchanged, and the plan targets them as written.
- **Mission.** dev-revenue is the intended mission for the gate goal; the FUL-PLAT-006, 008, and 009 fixtures all name it.
- **Licensing.** Captured sec.gov, irs.gov, nih.gov, cdc.gov, and health.gov pages are US federal government works, so committing their text is permitted.

## Flow coverage check

Sprint 01 has no `human-flows.json`, so it does not use locked flows and the check does not apply. The run, verbatim:

```text
$ python3 ~/Projects/brain/tools/flow-coverage/flow_coverage_check.py \
    --sprint .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference \
    --sprint-file .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/SPRINT.md
HUMAN_FLOWS_REQUIRED: --sprint requires --human-flows
exit=2
```

## Files changed by this reconciliation

- `FUL01-RECONCILIATION.md` (this file).
- New tasks: FUL-FIX-005, FUL-FIX-006, FUL-FIX-022, FUL-FIX-023, FUL-FIX-024.
- Reconciliation amendments, with a replaced Scope list: FUL-PLAT-002, 004, 005, 007, 009, 010, 011, 012.
- Reconciliation notes, with the original Scope kept: FUL-PLAT-003, 006, 008, FUL-INFRA-003.
- SUPERSEDED-BY: FUL-INFRA-002.
- `SPRINT.md`: a Reconciliation section, five new task rows, and a waves pointer. No existing status cell changed.
- Cycle 2:
  - the exclusion list has 11 entries;
  - FIX-GATE06-5 named as owner and prerequisite;
  - stale reset wording removed from the FUL-PLAT-005 amendment.
- Cycle 3:
  - new FUL-FIX-024 (lane isolation, RC0);
  - FUL-FIX-023 narrowed to the refusal guard and moved to RC1, with a new file name;
  - FUL-FIX-022 depends on FUL-FIX-024 and prefers an inherited `DATABASE_URL` over `.env`;
  - pre-steps 1 and 4 updated.
- Cycle 4:
  - FUL-FIX-024 gains AC-7 (runner-host smoke, merge gate), AC-8 (BLOCKED-ON-OPERATOR-PUSH, completion gate), a Definition of Done, and 8 points;
  - a CI runner prerequisite section, a risk table, and the RC0 blocker in this file and in `SPRINT.md`.
- Cycle 5 (team-lead ruling: re-rule AC-7):
  - FUL-FIX-024 AC-7 is a local proof on the host that runs the lane today; the global setup logs an `integration lane cluster:` line; points 8 to 6;
  - the CI dispatch check moved to operator follow-up FUL-OPS-001 (BLOCKED-ON-OPERATOR-PUSH) with a prerequisite runbook;
  - RC0 unblocked; the dead CI lane recorded as an operator follow-up in the risk table.
