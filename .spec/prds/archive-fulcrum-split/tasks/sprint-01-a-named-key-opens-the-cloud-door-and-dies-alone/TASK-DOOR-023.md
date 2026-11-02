# DOOR-023 — Provision the archive Worker's in-runtime harness and the per-PR workflow with the door contract job

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: D
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 3 · TYPE: INFRA · PRIORITY: P1
> Status: ✅ Completed

Commit: a9a0570f1a89d6c3282cbff2413bfaa66ee25427

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** The write-lock proof (CFW-007) must run inside workerd against local D1 and R2, and nothing yet runs the archive tests on a pull request. **Why it matters.** Risk 4 asks for the bundle-size check from week one, and CAP-DEPL-01 needs a per-PR lane. **Current.** No packages/archive lane and no archive workflow exist. **Desired.** One lane, one workflow, one measured bundle check.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: install `@cloudflare/vitest-pool-workers` 0.23.0 in packages/archive only; its peer range `vitest ^4.1.0` is already met because the lockfile resolves vitest 4.1.0, so no task changes the vitest version
- MUST: vitest.workers.config.ts: pool-workers config with `retry: 0`, the wrangler config path, and the migrations from packages/archive/migrations read by `readD1Migrations` and passed as a binding; tests/harness/apply-migrations.ts applies them with `applyD1Migrations` before the tests
- MUST: write archive-door.yml with SHA-pinned actions like ci-fast.yml and three jobs: the in-workerd lane, the door contract lane (the `test:door` script DOOR-016 documents in packages/archive/package.json), and the bundle check that dry-deploys with `--outdir`, gzips the total, fails above 10485760 bytes and warns above 7340032 bytes, with both thresholds read from env vars `BUNDLE_FAIL_BYTES` and `BUNDLE_WARN_BYTES`
- MUST: name the smoke test with the token `DOOR-023-RUNTIME`
- MUST: name the config cases with the tokens `DOOR-023-RETRY`, `DOOR-023-ACTIONLINT` and `DOOR-023-BUNDLE`
- NEVER: start `wrangler dev` for the in-workerd lane
- NEVER: retry a failing test
- NEVER: pin an action to a tag or branch
- NEVER: edit packages/web or packages/platform
- STRICTLY: the seven write_allowed paths only (the six lane paths and the config-case test file); packages/archive/package.json and pnpm-lock.yaml are edited AFTER DOOR-002 and DOOR-016 (depends_on)
- STRICTLY: DOOR-101 is folded into this task: the door contract job is a job of this workflow; DOOR-017 appends the CLI lane afterwards

## SPECIFICATION

**Objective:** Provide the in-workerd test lane with local D1 and R2 and migration 0001 applied, and the per-PR workflow that runs it, the door contract suite and the bundle-size check.

**Success state:** The smoke test passes inside workerd with 8 migration tables and a working R2 round trip; the lane pins retry 0; actionlint passes on a workflow with 3 jobs; the bundle check reports a real gzip size and names its thresholds.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **no_runtime_lane** (cli): packages/archive after DOOR-003 and DOOR-016: migration 0001 exists, no workerd lane, no per-PR workflow
  - packages/archive/vitest.workers.config.ts does not exist
  - `.github/workflows/archive-door.yml` does not exist
- **runtime_lane** (cli): the lane and workflow as this task leaves them
  - packages/archive/vitest.workers.config.ts applies migration 0001 to workerd's local D1
  - `.github/workflows/archive-door.yml` holds three jobs

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A test inside workerd sees the migrated D1 and a working R2 bucket

**GIVEN** no_runtime_lane
**WHEN** the smoke test `DOOR-023-RUNTIME` runs through vitest.workers.config.ts
**THEN** `env.DB` lists the 8 migration tables and an R2 put then get of `zq` returns `zq`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door023-runtime-lane.test.ts` |
| Test function | `DOOR-023-RUNTIME` |
| Tier | `integration` |
| Verification service | `workerd via @cloudflare/vitest-pool-workers with real local D1 and R2` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/door023-runtime-lane.test.ts -t DOOR-023-RUNTIME` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: workerd via @cloudflare/vitest-pool-workers with real local D1 and R2
- **negative control** — would fail if:
  - migrations are not applied so env.DB is empty
  - env.DB is a mock object instead of workerd's local D1
  - the R2 get returns a canned value
- **evidence**: stdout (capture required: True)
- **case 1** — start `no_runtime_lane` · actor: api_client
  - step: run the smoke test inside workerd
  - step: list sqlite_master tables through env.DB
  - step: put `zq` into env.FILES at key `lane/probe`, then get it
  - must_observe: 8 tables listed: `client_keys`, `documents`, `passages`, `sources`, `document_assets`, `file_objects`, `fulcrum_deliveries`, `embedding_jobs`
  - must_observe: R2 get returns the text `zq`
  - must_observe: 1 test passes, 0 fail
  - must_not_observe: 0 tables listed
  - must_not_observe: `no such table`
  - must_not_observe: an R2 get that returns null
  - must_not_observe: an empty answer from the service

</details>

### AC-2 — The lane pins retries to 0

**GIVEN** runtime_lane
**WHEN** vitest.workers.config.ts is searched for the retry setting
**THEN** it contains `retry: 0` exactly once

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door023-lane-config.test.ts` |
| Test function | `DOOR-023-RETRY` |
| Tier | `integration` |
| Verification service | `the real packages/archive/vitest.workers.config.ts` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-RETRY` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real packages/archive/vitest.workers.config.ts
- **negative control** — would fail if:
  - retries are left to the runner default
  - the config is a placeholder file
  - the answer is a static canned value instead of real service output
- **evidence**: stdout (capture required: True)
- **case 1** — start `runtime_lane` · actor: cli_user
  - step: run the vitest case `DOOR-023-RETRY`, which spawns the real commands listed below and asserts their output
  - step: run the grep count
  - must_observe: a count of `1`
  - must_not_observe: a count of `0`
  - must_not_observe: a retry value above 0
  - must_not_observe: an empty answer from the service

</details>

### AC-3 — The workflow passes actionlint with three SHA-pinned jobs

**GIVEN** runtime_lane
**WHEN** actionlint 1.7.7 runs on the workflow and the jobs are counted
**THEN** actionlint exits 0 and `runs-on: ubuntu-latest` appears 3 times

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door023-lane-config.test.ts` |
| Test function | `DOOR-023-ACTIONLINT` |
| Tier | `integration` |
| Verification service | `actionlint 1.7.7, the linter ci-fast.yml runs, on the real workflow file` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-ACTIONLINT` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: actionlint 1.7.7, the linter ci-fast.yml runs, on the real workflow file
- **negative control** — would fail if:
  - the workflow is an empty file that lints clean
  - a job runs a no-op echo instead of the lane
  - an action is pinned to a moving tag
  - the answer is a static canned value instead of real service output
- **evidence**: stdout (capture required: True)
- **case 1** — start `runtime_lane` · actor: cli_user
  - step: run the vitest case `DOOR-023-ACTIONLINT`, which spawns the real commands listed below and asserts their output
  - step: download actionlint 1.7.7
  - step: lint .github/workflows/archive-door.yml
  - step: count the jobs
  - must_observe: actionlint exit code 0
  - must_observe: a job count of `3`: the in-workerd lane, the door contract lane, the bundle check
  - must_observe: every `uses:` line ends in a 40-character commit SHA
  - must_not_observe: actionlint error output
  - must_not_observe: a job count of `0`
  - must_not_observe: a `uses:` line pinned to a tag
  - must_not_observe: an empty answer from the service

</details>

### AC-4 — The bundle check measures the real gzipped Worker and names its thresholds

**GIVEN** runtime_lane
**WHEN** a dry deploy of the archive Worker is gzipped and the workflow is searched for the thresholds
**THEN** the gzipped size prints as an integer below 7000000, and the workflow names `BUNDLE_FAIL_BYTES` and `BUNDLE_WARN_BYTES`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door023-lane-config.test.ts` |
| Test function | `DOOR-023-BUNDLE` |
| Tier | `integration` |
| Verification service | `wrangler's own bundler on the real Worker, then gzip and grep on the real workflow` |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-BUNDLE` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: wrangler's own bundler on the real Worker, then gzip and grep on the real workflow
- **negative control** — would fail if:
  - the size is read from a canned file instead of the bundler
  - the thresholds are hardcoded in a comment and never used
  - the bundle directory is empty
- **evidence**: stdout (capture required: True)
- **case 1** — start `runtime_lane` · actor: cli_user
  - step: run the vitest case `DOOR-023-BUNDLE`, which spawns the real commands listed below and asserts their output
  - step: run the dry deploy into .tmp/DOOR-023/bundle
  - step: gzip the bundle and count bytes
  - step: count the threshold lines in the workflow
  - must_observe: an integer gzip size above 1000 and below 7000000
  - must_observe: a threshold line count of `2` or more
  - must_observe: the workflow fails the job at 10485760 bytes and warns at 7340032 bytes
  - must_not_observe: a gzip size of 0
  - must_not_observe: a threshold line count of `0`
  - must_not_observe: an empty bundle directory

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | A workerd test sees the 8 migration tables through env.DB. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/door023-runtime-lane.test.ts -t DOOR-023-RUNTIME` |
| TC-2 | An R2 put then get of zq returns zq inside workerd. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/door023-runtime-lane.test.ts -t DOOR-023-RUNTIME` |
| TC-3 | The lane config pins retry 0. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-RETRY` |
| TC-4 | actionlint exits 0 and the workflow holds 3 jobs. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-ACTIONLINT` |
| TC-5 | The real gzipped bundle is an integer below 7000000 and the thresholds are named. | AC-4 | error_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-BUNDLE` |

## READING LIST (canonical pattern first)

- `.github/workflows/ci-fast.yml` :1-60 - SHA-pinned actions and the actionlint job to copy
- `vitest.workspace.ts` :1-40 - root vitest 4.1 project model the lane sits beside
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md` :15-25 - archive Worker lane and CI lanes
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md` :84-100 - flake policy and CI lanes
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md` :1-57 - risk 4: bundle size

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/vitest.workers.config.ts (NEW)
- packages/archive/tests/harness/apply-migrations.ts (NEW)
- packages/archive/tests/sprint-01/door023-runtime-lane.test.ts (NEW)
- packages/archive/package.json (MODIFY)
- .github/workflows/archive-door.yml (NEW)
- pnpm-lock.yaml (MODIFY)
- packages/archive/tests/sprint-01/door023-lane-config.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/**
- packages/platform/**

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **provide**: Vitest lane on `@cloudflare/vitest-pool-workers` with local D1 and R2 and migrations applied
- **provide**: per-PR workflow with `wrangler deploy --dry-run --outdir` as the bundle-size check on the gzipped size
- **consume**: door endpoint (DOOR-004)
- **consume**: D1 migration 0001 (DOOR-003)
- **boundary_contract**: retries pinned to 0
- **boundary_contract**: the bundle check fails the PR above the 10 MB compressed cap and warns above 7 MB
- **boundary_contract**: workflow actions are SHA-pinned and pass the repo's actionlint job
- **boundary_contract**: the pool-workers version is one that supports the repo's vitest major, verified at install

## DESIGN / CODE PATTERN

- ORDER: RED smoke test (config absent), config and setup file, GREEN, then the workflow, then actionlint and the dry-deploy check.

**Pattern:** A pool-workers vitest config beside the plain vitest config, a setup file that applies D1 migrations, and a small per-PR workflow.

**Pattern source:** .github/workflows/ci-fast.yml:1-60 (workflow shape and pinned actions); @cloudflare/vitest-pool-workers D1 migrations guide

**Anti-pattern:** mocking env.DB; a bundle check that reads a number from a file; an action pinned to a tag.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC-1: write the failing smoke test FIRST and capture RED under `.tmp/DOOR-023/cycle-1/red/`. AC-2 to AC-4 are cases of packages/archive/tests/sprint-01/door023-lane-config.test.ts: write each failing case first and capture RED too. That file runs through DOOR-016's packages/archive/vitest.config.ts (node pool); the smoke test runs through vitest.workers.config.ts. DOOR-017 appends the CLI lane to the workflow afterwards.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/door023-runtime-lane.test.ts -t DOOR-023-RUNTIME` | `env.DB` lists the 8 migration tables and an R2 put then get of `zq` returns `zq` |
| AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-RETRY` | it contains `retry: 0` exactly once |
| AC-3 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-ACTIONLINT` | actionlint exits 0 and `runs-on: ubuntu-latest` appears 3 times |
| AC-4 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-BUNDLE` | the gzipped size prints as an integer below 7000000, and the workflow names `BUNDLE_FAIL_BYTES` and `BUNDLE_WARN_BYTES` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/vitest.workers.config.ts packages/archive/tests` | exit 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: The fusion kept the pool-workers harness with the hosting suite and gave the real-MCP-client suite to mcp-implementer (DOOR-016).

## EVIDENCE GATES

- RED and GREEN logs under .tmp/DOOR-023/cycle-N/
- no stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- env.DB in the smoke test is workerd's own D1 with migrations applied
- retry is 0
- every action is SHA-pinned
- thresholds are read from env
- git diff --name-only is a subset of WRITE-ALLOWED
- the three config cases run real actionlint and a real dry deploy

## DEPENDENCIES

- Depends on: DOOR-004, DOOR-003, DOOR-016
- Blocks: CFW-007, DOOR-017

## CODING STANDARDS

- AGENTS.md Deploy Policy
- .github/workflows/ci-fast.yml
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: oversized-worker-bundle-blocked-before-deploy.
- DARK: A test lane and a CI check; neither is a product surface in this PRD.
- FUSION F4: this task writes only tests/harness/apply-migrations.ts in the harness directory; the local-archive boot function belongs to DOOR-016 and nothing here imports it.
- FUSION F5: DOOR-023 absorbs the door contract job; DOOR-101 is withdrawn.
- The oversize block itself fires in CI: the job exits 1 above BUNDLE_FAIL_BYTES; this task proves the number is real and the thresholds exist.
- WRITE_ALLOWED_ADDED: packages/archive/tests/sprint-01/door023-lane-config.test.ts — AC-2 to AC-4 were shell checks the plan checker refuses; the three named cases read the lane config, run actionlint 1.7.7 and run the dry deploy with gzip, and assert the same values.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-023",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "no_runtime_lane": {
   "description": "packages/archive after DOOR-003 and DOOR-016: migration 0001 exists, no workerd lane, no per-PR workflow",
   "seed_method": "cli",
   "records": [
    "packages/archive/vitest.workers.config.ts does not exist",
    "`.github/workflows/archive-door.yml` does not exist"
   ]
  },
  "runtime_lane": {
   "description": "the lane and workflow as this task leaves them",
   "seed_method": "cli",
   "records": [
    "packages/archive/vitest.workers.config.ts applies migration 0001 to workerd's local D1",
    "`.github/workflows/archive-door.yml` holds three jobs"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN no_runtime_lane WHEN the smoke test `DOOR-023-RUNTIME` runs through vitest.workers.config.ts THEN `env.DB` lists the 8 migration tables and an R2 put then get of `zq` returns `zq`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door023-runtime-lane.test.ts",
   "test_function": "DOOR-023-RUNTIME",
   "verify": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/door023-runtime-lane.test.ts -t DOOR-023-RUNTIME",
   "test_tier": "integration",
   "verification_service": "workerd via @cloudflare/vitest-pool-workers with real local D1 and R2",
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "workerd via @cloudflare/vitest-pool-workers with real local D1 and R2",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "migrations are not applied so env.DB is empty",
      "env.DB is a mock object instead of workerd's local D1",
      "the R2 get returns a canned value"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "stdout"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "no_runtime_lane",
      "action": {
       "actor": "api_client",
       "steps": [
        "run the smoke test inside workerd",
        "list sqlite_master tables through env.DB",
        "put `zq` into env.FILES at key `lane/probe`, then get it"
       ]
      },
      "end_state": {
       "must_observe": [
        "8 tables listed: `client_keys`, `documents`, `passages`, `sources`, `document_assets`, `file_objects`, `fulcrum_deliveries`, `embedding_jobs`",
        "R2 get returns the text `zq`",
        "1 test passes, 0 fail"
       ],
       "must_not_observe": [
        "0 tables listed",
        "`no such table`",
        "an R2 get that returns null",
        "an empty answer from the service"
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
   "description": "GIVEN runtime_lane WHEN vitest.workers.config.ts is searched for the retry setting THEN it contains `retry: 0` exactly once",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door023-lane-config.test.ts",
   "test_function": "DOOR-023-RETRY",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-RETRY",
   "test_tier": "integration",
   "verification_service": "the real packages/archive/vitest.workers.config.ts",
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real packages/archive/vitest.workers.config.ts",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "retries are left to the runner default",
      "the config is a placeholder file",
      "the answer is a static canned value instead of real service output"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "stdout"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "runtime_lane",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the vitest case `DOOR-023-RETRY`, which spawns the real commands listed below and asserts their output",
        "run the grep count"
       ]
      },
      "end_state": {
       "must_observe": [
        "a count of `1`"
       ],
       "must_not_observe": [
        "a count of `0`",
        "a retry value above 0",
        "an empty answer from the service"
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
   "description": "GIVEN runtime_lane WHEN actionlint 1.7.7 runs on the workflow and the jobs are counted THEN actionlint exits 0 and `runs-on: ubuntu-latest` appears 3 times",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door023-lane-config.test.ts",
   "test_function": "DOOR-023-ACTIONLINT",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-ACTIONLINT",
   "test_tier": "integration",
   "verification_service": "actionlint 1.7.7, the linter ci-fast.yml runs, on the real workflow file",
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "actionlint 1.7.7, the linter ci-fast.yml runs, on the real workflow file",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the workflow is an empty file that lints clean",
      "a job runs a no-op echo instead of the lane",
      "an action is pinned to a moving tag",
      "the answer is a static canned value instead of real service output"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "stdout"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "runtime_lane",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the vitest case `DOOR-023-ACTIONLINT`, which spawns the real commands listed below and asserts their output",
        "download actionlint 1.7.7",
        "lint .github/workflows/archive-door.yml",
        "count the jobs"
       ]
      },
      "end_state": {
       "must_observe": [
        "actionlint exit code 0",
        "a job count of `3`: the in-workerd lane, the door contract lane, the bundle check",
        "every `uses:` line ends in a 40-character commit SHA"
       ],
       "must_not_observe": [
        "actionlint error output",
        "a job count of `0`",
        "a `uses:` line pinned to a tag",
        "an empty answer from the service"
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
   "description": "GIVEN runtime_lane WHEN a dry deploy of the archive Worker is gzipped and the workflow is searched for the thresholds THEN the gzipped size prints as an integer below 7000000, and the workflow names `BUNDLE_FAIL_BYTES` and `BUNDLE_WARN_BYTES`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door023-lane-config.test.ts",
   "test_function": "DOOR-023-BUNDLE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-BUNDLE",
   "test_tier": "integration",
   "verification_service": "wrangler's own bundler on the real Worker, then gzip and grep on the real workflow",
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "wrangler's own bundler on the real Worker, then gzip and grep on the real workflow",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the size is read from a canned file instead of the bundler",
      "the thresholds are hardcoded in a comment and never used",
      "the bundle directory is empty"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "stdout"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "runtime_lane",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the vitest case `DOOR-023-BUNDLE`, which spawns the real commands listed below and asserts their output",
        "run the dry deploy into .tmp/DOOR-023/bundle",
        "gzip the bundle and count bytes",
        "count the threshold lines in the workflow"
       ]
      },
      "end_state": {
       "must_observe": [
        "an integer gzip size above 1000 and below 7000000",
        "a threshold line count of `2` or more",
        "the workflow fails the job at 10485760 bytes and warns at 7340032 bytes"
       ],
       "must_not_observe": [
        "a gzip size of 0",
        "a threshold line count of `0`",
        "an empty bundle directory"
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
   "description": "A workerd test sees the 8 migration tables through env.DB.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/door023-runtime-lane.test.ts -t DOOR-023-RUNTIME"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "An R2 put then get of zq returns zq inside workerd.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/door023-runtime-lane.test.ts -t DOOR-023-RUNTIME"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The lane config pins retry 0.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-RETRY"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "actionlint exits 0 and the workflow holds 3 jobs.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-ACTIONLINT"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The real gzipped bundle is an integer below 7000000 and the thresholds are named.",
   "maps_to_ac": "AC-4",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-BUNDLE"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/vitest.workers.config.ts",
   "packages/archive/tests/harness/apply-migrations.ts",
   "packages/archive/tests/sprint-01/door023-runtime-lane.test.ts",
   "packages/archive/package.json",
   ".github/workflows/archive-door.yml",
   "pnpm-lock.yaml",
   "packages/archive/tests/sprint-01/door023-lane-config.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-023",
  "commit_sha": "a9a0570f1a89d6c3282cbff2413bfaa66ee25427",
  "done": "DOOR-023 is implemented at f85f79676. packages/archive gains a second Vitest lane (vitest.workers.config.ts) that runs inside workerd through @cloudflare/vitest-pool-workers 0.23.0: wrangler.jsonc supplies the real DB (D1) and FILES (R2) bindings, readD1Migrations parses migrations/ in Node and passes TEST_MIGRATIONS into workerd, and tests/harness/apply-migrations.ts applies that list with applyD1Migrations before each file; retries are pinned to 0 and no wrangler dev is started. The smoke test DOOR-023-RUNTIME observed all eight migration tables through env.DB and round-tripped lane/probe => 'zq' through env.FILES. .github/workflows/archive-door.yml adds three SHA-pinned jobs (in-workerd lane, DOOR-016's test:door contract suite, and the bundle check that dry-deploys, gzips the emitted bundle and compares it against BUNDLE_FAIL_BYTES=10485760 and BUNDLE_WARN_BYTES=7340032 from env); actionlint 1.7.7 lints it clean and sees exactly 3 runs-on lines, and the real bundler measures 402560 gzipped bytes with the fail/warn branches shown to fire. All four acceptance criteria and five test criteria pass at the committed tree; root typecheck and Biome pass; git diff HEAD~1 is exactly the seven WRITE-ALLOWED paths.",
  "deviations": [
    "Added @cloudflare/workers-types 5.20260815.1 as a second archive devDependency although the contract named only pool-workers: without it the cloudflare:test declaration (env: Cloudflare.Env plus D1Database/R2Bucket/Fetcher references) cannot typecheck, and both tsconfig.json and a new .d.ts are outside WRITE-ALLOWED.",
    "vitest.workers.config.ts aliases @vitest/expect to the copy vitest itself resolves (createRequire(import.meta.resolve('vitest')).resolve('@vitest/expect')). The repo installs with pnpm's hoisted linker, so storybook's transitive @vitest/expect 3.2.4 occupies the root slot while vitest 4 keeps 4.1.0 nested; workerd linked 3.2.4 against vitest 4's @vitest/utils and the run died with \"The requested module '@vitest/utils' does not provide an export named 'assertTypes'\". No dependency version was changed; the pinned pool-workers and vitest versions are untouched.",
    "RED evidence was captured from the contract's own verify commands before any lane file existed (AC-1: 'Cannot resolve entry module vitest.workers.config.ts'; AC-2: ENOENT on vitest.workers.config.ts; AC-3: actionlint exit 3 on the missing workflow; AC-4: real bundle measured at 402560 bytes then ENOENT on the missing workflow)."
  ],
  "concerns": [
    "The door-contract job (pnpm run test:door) is wired exactly as the contract specifies but is currently RED on a pre-existing stale assertion: tests/harness/harness-boot.test.ts expects /mcp to answer 501 {error:'door_not_built'} while DOOR-004 already replaced that seam with the MCP handshake (200). DOOR-023 may not edit that file (not in WRITE-ALLOWED), so the job will fail in CI until its owner refreshes it; the same staleness makes door002-scaffold.e2e.test.ts expect 501 and receive 406 from /mcp.",
    "A bare 'pnpm -C packages/archive exec vitest run' (node config) now collects tests/sprint-01/door023-runtime-lane.test.ts and cannot resolve 'cloudflare:test' in Node. No gate runs that bare command - test:door filters by file-name substring, the new workerd job passes -c vitest.workers.config.ts, and the root vitest lanes never include packages/archive - but the one-line fix is an exclude in packages/archive/vitest.config.ts, which WRITE-ALLOWED forbids here.",
    "@cloudflare/vitest-pool-workers 0.23.0 is deprecated upstream in favour of @cloudflare/vitest-plugin; the contract pins the former, so every run prints its rename banner. Worth a follow-up task when the sprint allows a package migration.",
    "The bundle check sums the gzip of every emitted file (index.js plus index.js.map plus wrangler's README.md) rather than gzipping only the entry module, so the number is an upper bound; it is still measured from wrangler's real bundler output (402560 bytes) and the fail/warn branches were proven to fire with overridden env values."
  ],
  "findings": [
    "DOOR-004 (f5f8dd778) replaced the /mcp 501 seam with the Streamable HTTP handshake but left two landed assertions asserting the seam: harness-boot.test.ts (introduced earlier by DOOR-016, 1db22fd3d, an ancestor of f5f8dd778) and door002-scaffold.e2e.test.ts. Proven pre-existing: this commit touched neither file nor packages/archive/src (empty git diff over those paths), and the ancestry check shows the assertion predates the source change.",
    "pnpm's hoisted linker plus a storybook devDependency leaves @vitest/expect 3.2.4 at the repo root while vitest 4.1.0 keeps 4.1.0 nested; any workerd/ESM consumer that resolves the bare specifier from the root links the wrong pair. The lane alias is the local fix; a repo-level resolution would be a separate decision.",
    "A bare node-pool run of packages/archive cannot collect workerd-only tests because vitest.config.ts's include glob covers tests/sprint-*/**/*.test.ts; adding one exclude line there is the durable fix."
  ],
  "scope_impact": [
    {
      "target": "packages/archive/package.json",
      "found": "devDependencies held only vitest ^4.1.0 and wrangler 4.127.1; no workerd test runner and no Workers ambient types",
      "change": "added @cloudflare/vitest-pool-workers 0.23.0 (contract) and @cloudflare/workers-types 5.20260815.1 (required to type cloudflare:test without editing tsconfig); vitest stayed ^4.1.0 and wrangler 4.127.1"
    },
    {
      "target": "pnpm-lock.yaml",
      "found": "no pool-workers entry; archive importer lacked the two new specifiers",
      "change": "regenerated for the two additions. Verified with pnpm install --frozen-lockfile --filter @holocron/archive (exit 0). Only one unrelated version moved: bun-types 1.4.2 -> 1.4.4 (patch, dev types); two stale duplicates were consolidated upward (es-module-lexer 2.0.0 dropped in favour of 1.7.0/2.3.1, picomatch 4.0.3 dropped in favour of 4.0.5); no package was removed and no version went backwards"
    },
    {
      "target": "packages/archive/vitest.workers.config.ts",
      "found": "did not exist; only the node-pool vitest.config.ts was present",
      "change": "new pool-workers lane: cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' }, miniflare: { bindings: { TEST_MIGRATIONS } } }), setupFiles tests/harness/apply-migrations.ts, retry: 0 exactly once, no wrangler dev. Also aliases @vitest/expect to the copy vitest 4 ships (see deviations)"
    },
    {
      "target": "packages/archive/tests/harness/apply-migrations.ts",
      "found": "did not exist",
      "change": "new setup file that declares the Cloudflare.Env augmentation for DB/FILES/TEST_MIGRATIONS and awaits applyD1Migrations(env.DB, env.TEST_MIGRATIONS) inside workerd"
    },
    {
      "target": "packages/archive/tests/sprint-01/door023-runtime-lane.test.ts",
      "found": "did not exist",
      "change": "new AC-1 integration proof: lists sqlite_master through env.DB, asserts the eight migration tables, puts 'zq' at lane/probe in env.FILES and reads it back as 'zq'"
    },
    {
      "target": "packages/archive/tests/sprint-01/door023-lane-config.test.ts",
      "found": "did not exist",
      "change": "new AC-2/AC-3/AC-4 proof file on the node pool: counts 'retry: 0' once in the lane config; downloads and runs real actionlint 1.7.7 (and prints its version) over the real workflow, asserting exit 0, 3 runs-on lines and 40-char SHA pins; dry-deploys the real Worker into .tmp/DOOR-023/bundle, gzips the emitted files (402560 bytes) and asserts the workflow names both env thresholds and the 10485760/7340032 values"
    },
    {
      "target": ".github/workflows/archive-door.yml",
      "found": "did not exist",
      "change": "new per-PR workflow, name archive-door, push+pull_request, contents:read, concurrency cancel-in-progress, env BUNDLE_FAIL_BYTES/BUNDLE_WARN_BYTES, three ubuntu-latest jobs (archive workerd lane, archive door contract running pnpm run test:door, archive bundle size) with actions/checkout, actions/setup-node and pnpm/action-setup pinned to full commit SHAs copied from ci-fast.yml"
    }
  ],
  "feedback": [
    "WRITE-ALLOWED should have included packages/archive/vitest.config.ts (to exclude the workerd file from the node lane) or tsconfig/worker type declarations (to type cloudflare:test without adding a second devDependency), because both were forced into workarounds that the reviewer will have to accept or reject.",
    "The contract's success state says '8 migration tables'; workerd's local D1 always also exposes d1_migrations plus FTS5 shadow tables, so the assertion had to be 'contains the eight' rather than 'exactly eight'. Worth stating in the task so the next implementer does not write an exact-equality assertion that cannot pass."
  ]
}
```
