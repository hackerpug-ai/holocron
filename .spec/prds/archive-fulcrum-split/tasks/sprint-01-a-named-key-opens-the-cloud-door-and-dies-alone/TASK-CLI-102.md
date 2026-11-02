# CLI-102 — Provision the CLI test lane: the lane config, the real `holo` subprocess helper and the D1 read helper

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: D
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 1 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: b15da60ae03a6c1a8ef88a8e0290b22e76431533
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** Four locked flows and the journey name a lane config and a `holo()` helper that do not exist. No root vitest project collects `packages/archive`.

**Why it matters.** Every `run_cmd` of DOOR-007, CLI-101, DOOR-008 and DOOR-017 starts with `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts`. Until that file and the helper exist none of those proofs can be written RED, and the door proofs have no way to run the CLI.

**Current.** At HEAD 4f6ff66ec `packages/archive` does not exist. The precedent for a standalone lane is `tests/harness/fulcrum-vitest.config.ts`. The only CLI helper, `runHolo` in packages/platform/tests/integration/mission-red.helpers.ts, runs `bun holo.ts` from the repository root, which hides a working-directory bug.

**Desired.** One lane config, one helper file with `holo()` and `d1Rows()`, a three-test self-check and the root script `test:cli`. The local archive and the door boot come from DOOR-016's door-harness.ts (fusion ruling F4).

## CRITICAL CONSTRAINTS (Never tier)

- MUST: follow the seven implementation steps below as written; they are the record
- MUST: find the repository from the helper file's own location, never from `process.cwd()`
- NEVER: write a local-archive function or a door boot here: tests take `createLocalArchive()` and `startDoor()` from DOOR-016's door-harness.ts
- NEVER: let `d1Rows()` run a statement that does not start with `SELECT`, mock wrangler, or return a canned result from either helper
- NEVER: create or edit a file under `.spec/e2e-policy/`, or edit `vitest.workspace.ts`, `scripts/check-test-lanes.ts` or door-harness.ts
- STRICTLY: the two `d1Rows` tests are titled `CLI-102-D1ROWS …` and the helper test `CLI-102-HOLO-HELP …`, so each `-t` token selects its own tests

## SPECIFICATION

**Objective:** Give the sprint's CLI proofs one lane: a vitest config that selects them, a helper that runs the real `holo` binary, and a read-only helper that queries the run's local D1.

**Success state:** `pnpm test:cli` exits 0 and reports project `cli`. The self-check proves `d1Rows` reads the table `client_keys` from a migrated run directory and refuses a `DROP`, and that `holo(['--help'])` exits 0 from outside the repository with `holo — holocron operator CLI` as its first line.

**Why required:** FLOW-CLIENT01-issue-secret-once (DOOR-007), FLOW-CLIENT01-list-clients (CLI-101), FLOW-CLIENT01-revoke-one-alone and FLOW-CLIENT01-revoke-propagation-bound (DOOR-008) and J-CLIENT-ACCESS (DOOR-017) cannot run without it. Each run_cmd names this lane config, and each test runs the real CLI through the `holo()` helper this task writes. The door proofs of DOOR-005, DOOR-006 and DOOR-020 import the same `holo()` and `d1Rows()`.

**Implementation steps**

1. Create `packages/archive/tests/harness/cli-vitest.config.ts` as a standalone `defineConfig`, following `tests/harness/fulcrum-vitest.config.ts`: no `extends`, no react-native plugin, no setup file. Set `name: 'cli'`, `retry: 0`, `fileParallelism: false`, `testTimeout: 180_000` and `hookTimeout: 120_000`. `include` is `packages/archive/tests/harness/cli-harness.test.ts` plus `packages/archive/tests/sprint-*/cli-*.test.ts`; when `HOLO_CLI_TARGET` is `preview` it is `packages/archive/tests/sprint-*/preview-*.test.ts` only. The include names `cli-harness.test.ts` itself, so DOOR-016's `harness-boot.test.ts` is not collected.
2. Create `packages/archive/tests/harness/holo-cli.ts` with two exports. `holo(args, { persistTo, env, cwd })` runs `bin/holo` with `spawnSync` from an argv array, sets `HOLO_ARCHIVE_PERSIST_TO` to `persistTo`, uses a directory outside the repository as the default `cwd`, and returns `{ status, stdout, stderr }`. `d1Rows(persistTo, sql)` runs the wrangler binary at `node_modules/.bin/wrangler` as `d1 execute <binding> --local --persist-to <dir> --json --command <sql>` with its working directory at `packages/archive`, reads the binding name from `packages/archive/wrangler.jsonc`, throws when `sql` does not start with `SELECT`, and returns the rows.
3. Write no local-archive function and no door boot here. A test takes `createLocalArchive()` and `startDoor({ persistTo })` from DOOR-016's `packages/archive/tests/harness/door-harness.ts` and passes the returned `persistTo` to `holo()` and `d1Rows()`.
4. Import nothing from `packages/platform` in the harness. A test reaches the CLI only through `bin/holo`.
5. Create `packages/archive/tests/harness/cli-harness.test.ts` with three tests: on a directory from `createLocalArchive()`, `d1Rows(persistTo, "SELECT name FROM sqlite_master WHERE name = 'client_keys'")` returns 1 row; `holo(['--help'])` exits 0 and its first line reads `holo — holocron operator CLI`; `d1Rows` throws on a statement that starts with `DROP`.
6. Add the root script `"test:cli": "vitest run --config packages/archive/tests/harness/cli-vitest.config.ts"` to `package.json`.
7. Do not create or edit `.spec/e2e-policy/operator-cli-surface.json` or `.spec/e2e-policy/operator-cli-coldboot.json`; the plan wrote both. The cold-boot lint's built-in guards reject a flow test that contains a name such as `seedData` or `seed_state`, or a call such as `setEnv('CLOUDFLARE_API_TOKEN'`; the helper names above avoid both.

**Dark work:** A test lane config and two test helpers. No product surface shows them, so no gate step can run them. Every CLI step in the gate passes only if the behaviour this lane proves is real.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **migrated_local_archive** (cli): a run-scoped local archive directory made by `createLocalArchive()` from DOOR-016's packages/archive/tests/harness/door-harness.ts: the real wrangler applied migration 0001 and no client is issued
  - `createLocalArchive()` returned `{ persistTo, dispose }`
  - the table `client_keys` exists and holds 0 rows
- **outside_repo_cwd** (cli): the repository checkout with its `bin/holo`, and a working directory outside it (the OS temp directory)
  - `./bin/holo --help` run from the repository root exits 0 and prints `holo — holocron operator CLI` first (observed at HEAD 4f6ff66ec)

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — `d1Rows` reads the run's real local D1 and cannot write to it

**GIVEN** a run directory from `createLocalArchive()` with migration 0001 applied  
**WHEN** a test calls `d1Rows` with the `sqlite_master` query for `client_keys`, then with `DROP TABLE client_keys`, then with the first query again  
**THEN** the first call returns exactly 1 row named `client_keys`; the `DROP` call throws an error whose message contains `SELECT`; the last call still returns exactly 1 row

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/harness/cli-harness.test.ts` |
| Test function | `CLI-102-D1ROWS` |
| Tier | `integration` |
| Verification service | the real wrangler 4.127.1 binary and a run-scoped local D1 database migrated by packages/archive/migrations/0001_door_v1.sql |
| Surface policy | `None` |
| Verify | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-D1ROWS` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real wrangler 4.127.1 binary and a run-scoped local D1 database migrated by packages/archive/migrations/0001_door_v1.sql
- **negative control** — would fail if:
  - `d1Rows` returns a hardcoded row array without running wrangler
  - the wrangler call omits `--persist-to`, so it reads a different, empty database
  - the SELECT-only guard is removed and the `DROP` statement runs
- **evidence**: stdout, db_query (capture required: True)
- **build proof**: anything that proves a test can read the real local D1 state the CLI and the door share, and cannot change it through this helper
- **case 1** — start `migrated_local_archive` · actor: cli_user
  - step: call `d1Rows(persistTo, "SELECT name FROM sqlite_master WHERE name = 'client_keys'")`
  - must_observe: the call returns exactly 1 row and its `name` reads `client_keys`
  - must_not_observe: an empty result: 0 rows
  - must_not_observe: a thrown error
- **case 2** — start `migrated_local_archive` · actor: cli_user
  - step: call `d1Rows(persistTo, "DROP TABLE client_keys")`
  - step: call the `sqlite_master` query again
  - must_observe: the first call throws an error whose message contains `SELECT`
  - must_observe: the second call still returns exactly 1 row named `client_keys`
  - must_not_observe: 0 rows after the refused statement: the table removed
  - must_not_observe: no error from the `DROP` call

</details>

### AC-2 — `holo()` runs the real binary from outside the repository

**GIVEN** the repository checkout and a working directory outside it  
**WHEN** a test calls `holo(['--help'])` with no `cwd` option  
**THEN** `status` is 0 and the first line of `stdout` reads `holo — holocron operator CLI`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/harness/cli-harness.test.ts` |
| Test function | `CLI-102-HOLO-HELP` |
| Tier | `integration` |
| Verification service | the real `bin/holo` wrapper on the bun runtime, started as a child process from a directory outside the repository |
| Surface policy | `None` |
| Verify | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-HOLO-HELP` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real `bin/holo` wrapper on the bun runtime, started as a child process from a directory outside the repository
- **negative control** — would fail if:
  - `holo()` returns a static `{ status: 0 }` without starting `bin/holo`
  - the helper finds `bin/holo` from the working directory, so a call from outside the repository starts nothing and `stdout` is empty
- **evidence**: stdout (capture required: True)
- **build proof**: anything that proves a test runs the same `bin/holo` an operator runs, as a real child process, from any directory
- **case 1** — start `outside_repo_cwd` · actor: cli_user
  - step: call `holo(['--help'])` with no `cwd` option, so the helper uses its default directory outside the repository
  - must_observe: `status` is 0
  - must_observe: the first line of `stdout` reads `holo — holocron operator CLI`
  - must_not_observe: `holo: platform CLI not found`
  - must_not_observe: an empty `stdout`

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `d1Rows` returns exactly 1 row named `client_keys` when it queries `sqlite_master` on a migrated run directory. | AC-1 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-D1ROWS` |
| TC-2 | `d1Rows` throws an error whose message contains `SELECT` when the statement starts with `DROP`. | AC-1 | error | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-D1ROWS` |
| TC-3 | The first stdout line reads `holo — holocron operator CLI` when `holo(['--help'])` runs from outside the repository. | AC-2 | happy_path | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-HOLO-HELP` |

## READING LIST (canonical pattern first)

- tests/harness/fulcrum-vitest.config.ts :1-22 — canonical pattern: a standalone lane config with no `extends`, run with `--config`
- packages/platform/tests/integration/mission-red.helpers.ts :274-300 — `runHolo`: the existing spawnSync shape; the new helper differs by running `bin/holo` from outside the repository
- bin/holo :1-49 — the operator entrypoint the helper runs; it keeps the caller's working directory
- .spec/e2e-policy/operator-cli-surface.json :1-35 — the driver patterns `holo[(]` and `bin/holo` every flow test must match; do not edit
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :84-97 — flake policy (retries 0) and the per-PR CLI lane
- .fallowrc.jsonc :52-60 — zone rules: no import from packages/platform into another package

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/tests/harness/cli-vitest.config.ts (NEW)
- packages/archive/tests/harness/holo-cli.ts (NEW)
- packages/archive/tests/harness/cli-harness.test.ts (NEW)
- package.json (MODIFY)

**WRITE-PROHIBITED**

- packages/archive/tests/harness/door-harness.ts, harness-boot.test.ts and packages/archive/vitest.config.ts — DOOR-016's
- .spec/e2e-policy/** — written with the plan
- vitest.workspace.ts and scripts/check-test-lanes.ts — the lane is standalone
- packages/platform/** and packages/archive/tests/sprint-01/** — other tasks' work

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01
- **prd**: 11-e2e-testing.md (Reality gate: CLI; flake policy; CI lanes), T-CLIENT-001
- **provide**: `pnpm test:cli` and the lane config `packages/archive/tests/harness/cli-vitest.config.ts`
- **provide**: `holo(args, { persistTo, env, cwd })` returning `{ status, stdout, stderr }` from the real `bin/holo`
- **provide**: `d1Rows(persistTo, sql)` returning rows from the run's local D1, for `SELECT` statements only
- **provide**: the `HOLO_CLI_TARGET=preview` switch, which collects `preview-*.test.ts` and nothing else
- **consume**: `createLocalArchive()` and `startDoor({ persistTo })` from packages/archive/tests/harness/door-harness.ts (DOOR-016)
- **consume**: the D1 binding name in packages/archive/wrangler.jsonc and the wrangler binary (DOOR-002); migration 0001 (DOOR-003)
- **boundary_contract**: retries pinned to 0; files run one at a time
- **boundary_contract**: the harness imports nothing from packages/platform; a test reaches the CLI only through `bin/holo`
- **boundary_contract**: `d1Rows` is read-only: it throws on any statement that does not start with `SELECT`
- **boundary_contract**: the door proofs of DOOR-005, DOOR-006 and DOOR-020 import `holo()` and `d1Rows()` with these signatures

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (Reality gate: CLI; flake policy)
- .tmp/kb-sprint-tasks-plan/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone-round/notes.md (fusion rulings F2 and F4)

**Interaction notes**

- ENV: `holo()` passes `process.env` plus `HOLO_ARCHIVE_PERSIST_TO` plus the caller's `env`; the default `cwd` is `os.tmpdir()`.
- WRANGLER OUTPUT: `--json` prints an array with one object; the rows are `[0].results`. A failed statement exits 1 with a JSON error on stderr (measured on 4.127.1); throw with that text.
- DOOR CONFIG: packages/archive/vitest.config.ts includes `tests/sprint-*/**/*.test.ts`, so an unfiltered run of that config also collects the `cli-*` and `preview-*` files. The locked flows name this lane, not that one.

**Pattern:**

```ts
import { defineConfig } from 'vitest/config';

const preview = process.env.HOLO_CLI_TARGET === 'preview';

export default defineConfig({
  test: {
    name: 'cli',
    retry: 0,
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 120_000,
    include: preview
      ? ['packages/archive/tests/sprint-*/preview-*.test.ts']
      : [
          'packages/archive/tests/harness/cli-harness.test.ts',
          'packages/archive/tests/sprint-*/cli-*.test.ts',
        ],
  },
});
```

**Pattern source:** `tests/harness/fulcrum-vitest.config.ts:1-22`

**Anti-pattern:** a root vitest project in `vitest.workspace.ts`; `extends: true`; a second copy of `createLocalArchive()`; a `d1Rows` that accepts writes; a `holo()` that runs `bun holo.ts` from the repository root; an `include` glob that collects `harness-boot.test.ts`; retries above 0.

## AGENT INSTRUCTIONS (TDD Flow)

Write `cli-harness.test.ts` first and run both verify commands: they fail because `holo-cli.ts` and the lane config do not exist. Save that RED run under `.tmp/CLI-102/cycle-1/red/`. Then write the config, the two helpers and the root script, and turn the three tests GREEN. Import `createLocalArchive` from `./door-harness`; do not copy it.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (before the helpers exist) | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-D1ROWS` | fails: the lane config or `holo-cli.ts` cannot be resolved |
| GREEN (d1Rows) | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-D1ROWS` | exit 0 with 2 tests passed |
| GREEN (holo) | `pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-HOLO-HELP` | exit 0 with 1 test passed |
| lane | `pnpm test:cli` | exit 0, project name `cli`, and the file list does not include `harness-boot.test.ts` |
| no leftover process | `pgrep -f wrangler` | lists no process the test started |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/holo-cli.ts packages/archive/tests/harness/cli-harness.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --stat` | only WRITE-ALLOWED paths; no change to `vitest.workspace.ts`, `scripts/check-test-lanes.ts`, door-harness.ts or any file under `.spec/e2e-policy/` |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The lane drives the `holo` CLI that mastra-implementer builds in DOOR-007, CLI-101 and DOOR-008, so the same suite owns its test helpers.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/CLI-102/cycle-N/`
- the `pnpm test:cli` file list from the GREEN run
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Both ACs run the real wrangler and the real `bin/holo`; neither helper can return a canned result
- The config collects `cli-harness.test.ts`, `cli-*.test.ts` and, only under `HOLO_CLI_TARGET=preview`, `preview-*.test.ts`
- No second local-archive function exists; `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-002, DOOR-003, DOOR-016
- Blocks: DOOR-007

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

This is the fused record (ruling F4): DOOR-016 owns `createLocalArchive()` and `startDoor()`; this task keeps `holo()` and `d1Rows()`. The two operator-CLI policy files were returned as plan files (ruling F2) and are on disk. The helper signatures are a contract: mcp-planner's door proofs import them.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "CLI-102",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "migrated_local_archive": {
   "description": "a run-scoped local archive directory made by `createLocalArchive()` from DOOR-016's packages/archive/tests/harness/door-harness.ts: the real wrangler applied migration 0001 and no client is issued",
   "seed_method": "cli",
   "records": [
    "`createLocalArchive()` returned `{ persistTo, dispose }`",
    "the table `client_keys` exists and holds 0 rows"
   ]
  },
  "outside_repo_cwd": {
   "description": "the repository checkout with its `bin/holo`, and a working directory outside it (the OS temp directory)",
   "seed_method": "cli",
   "records": [
    "`./bin/holo --help` run from the repository root exits 0 and prints `holo \u2014 holocron operator CLI` first (observed at HEAD 4f6ff66ec)"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a run directory from `createLocalArchive()` with migration 0001 applied WHEN a test calls `d1Rows` with the `sqlite_master` query for `client_keys`, then with `DROP TABLE client_keys`, then with the first query again THEN the first call returns exactly 1 row named `client_keys`; the `DROP` call throws an error whose message contains `SELECT`; the last call still returns exactly 1 row",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "packages/archive/tests/harness/cli-harness.test.ts",
   "test_function": "CLI-102-D1ROWS",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-D1ROWS",
   "test_tier": "integration",
   "verification_service": "the real wrangler 4.127.1 binary and a run-scoped local D1 database migrated by packages/archive/migrations/0001_door_v1.sql",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real wrangler 4.127.1 binary and a run-scoped local D1 database migrated by packages/archive/migrations/0001_door_v1.sql",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`d1Rows` returns a hardcoded row array without running wrangler",
      "the wrangler call omits `--persist-to`, so it reads a different, empty database",
      "the SELECT-only guard is removed and the `DROP` statement runs"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "db_query"
     ],
     "examples": [
      "the rows `d1Rows` returned for the `sqlite_master` query"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a test can read the real local D1 state the CLI and the door share, and cannot change it through this helper",
     "examples": [
      "`spawnSync` of the wrangler binary with `d1 execute <binding> --local --persist-to <dir> --json --command <sql>`"
     ]
    },
    "cases": [
     {
      "start_ref": "migrated_local_archive",
      "action": {
       "actor": "cli_user",
       "steps": [
        "call `d1Rows(persistTo, \"SELECT name FROM sqlite_master WHERE name = 'client_keys'\")`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the call returns exactly 1 row and its `name` reads `client_keys`"
       ],
       "must_not_observe": [
        "an empty result: 0 rows",
        "a thrown error"
       ]
      }
     },
     {
      "start_ref": "migrated_local_archive",
      "action": {
       "actor": "cli_user",
       "steps": [
        "call `d1Rows(persistTo, \"DROP TABLE client_keys\")`",
        "call the `sqlite_master` query again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first call throws an error whose message contains `SELECT`",
        "the second call still returns exactly 1 row named `client_keys`"
       ],
       "must_not_observe": [
        "0 rows after the refused statement: the table removed",
        "no error from the `DROP` call"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the repository checkout and a working directory outside it WHEN a test calls `holo(['--help'])` with no `cwd` option THEN `status` is 0 and the first line of `stdout` reads `holo \u2014 holocron operator CLI`",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "packages/archive/tests/harness/cli-harness.test.ts",
   "test_function": "CLI-102-HOLO-HELP",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-HOLO-HELP",
   "test_tier": "integration",
   "verification_service": "the real `bin/holo` wrapper on the bun runtime, started as a child process from a directory outside the repository",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real `bin/holo` wrapper on the bun runtime, started as a child process from a directory outside the repository",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`holo()` returns a static `{ status: 0 }` without starting `bin/holo`",
      "the helper finds `bin/holo` from the working directory, so a call from outside the repository starts nothing and `stdout` is empty"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "the `status` and the first stdout line that `holo(['--help'])` returned"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a test runs the same `bin/holo` an operator runs, as a real child process, from any directory",
     "examples": [
      "`spawnSync(<repository>/bin/holo, args, { cwd, env })`"
     ]
    },
    "cases": [
     {
      "start_ref": "outside_repo_cwd",
      "action": {
       "actor": "cli_user",
       "steps": [
        "call `holo(['--help'])` with no `cwd` option, so the helper uses its default directory outside the repository"
       ]
      },
      "end_state": {
       "must_observe": [
        "`status` is 0",
        "the first line of `stdout` reads `holo \u2014 holocron operator CLI`"
       ],
       "must_not_observe": [
        "`holo: platform CLI not found`",
        "an empty `stdout`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "`d1Rows` returns exactly 1 row named `client_keys` when it queries `sqlite_master` on a migrated run directory.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-D1ROWS"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`d1Rows` throws an error whose message contains `SELECT` when the statement starts with `DROP`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-D1ROWS"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The first stdout line reads `holo \u2014 holocron operator CLI` when `holo(['--help'])` runs from outside the repository.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-HOLO-HELP"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/tests/harness/cli-vitest.config.ts",
   "packages/archive/tests/harness/holo-cli.ts",
   "packages/archive/tests/harness/cli-harness.test.ts",
   "package.json"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "CLI-102",
  "commit_sha": "b15da60ae03a6c1a8ef88a8e0290b22e76431533",
  "done": "Provisioned the standalone CLI lane exactly as the seven steps prescribe. `packages/archive/tests/harness/cli-vitest.config.ts` is a `defineConfig` run with `--config` (no extends, no react-native plugin, no setup file), project name `cli`, `retry: 0`, `fileParallelism: false`, `testTimeout: 180_000`, `hookTimeout: 120_000`, and an `include` that names `cli-harness.test.ts` plus `packages/archive/tests/sprint-*/cli-*.test.ts` — only `preview-*.test.ts` when `HOLO_CLI_TARGET=preview` — so DOOR-016's `harness-boot.test.ts` is never collected. `packages/archive/tests/harness/holo-cli.ts` exports the two contracted helpers: `holo(args, { persistTo, env, cwd })` spawns the real `bin/holo` from an argv array with `HOLO_ARCHIVE_PERSIST_TO` set and `os.tmpdir()` as the default working directory, returning `{ status, stdout, stderr }`; `d1Rows(persistTo, sql)` reads the D1 binding from `packages/archive/wrangler.jsonc`, runs the pinned `node_modules/.bin/wrangler d1 execute DB --local --persist-to <dir> --json --command <sql>` with its working directory at `packages/archive`, throws before spawning on any statement that does not start with `SELECT`, and returns `[0].results`. The repository is resolved from `import.meta.url` in both helpers, never `process.cwd()`, and the file imports nothing from `packages/platform`. `cli-harness.test.ts` splits AC-1 into two `CLI-102-D1ROWS …` cases (read the one `client_keys` row; refuse the `DROP` and prove the table survives — matching the gate's '2 tests passed' and the 'two d1Rows tests' wording) plus `CLI-102-HOLO-HELP`, and takes its archive from DOOR-016's `createLocalArchive()` with no boot code of its own. `package.json` gains `test:cli`. Measured on wrangler 4.127.1: a local `DROP TABLE` exits 0 and really drops the table, so the SELECT guard is the only thing making `d1Rows` read-only — removing it fails the DROP case with `expected [Function] to throw an error`, which is captured as the negative control.",
  "deviations": [],
  "concerns": [
    "`HOLO_CLI_TARGET=preview pnpm test:cli` exits 1 today with vitest's `No test files found`, because no `packages/archive/tests/sprint-*/preview-*.test.ts` exists yet (DOOR-021/023 own those). The selector itself is correct; I deliberately did not add `--passWithNoTests`, since a lane that passes with zero files is a fake green. Once a preview file lands, the same command collects it.",
    "A sibling sprint session ran `pnpm install --filter @holocron/archive --lockfile-only` in the primary checkout mid-run and transiently emptied the shared `node_modules`, which made one wrangler spawn fail with `Cannot find module 'blake3-wasm'` and one `pnpm vitest` invocation fail with `Command \"vitest\" not found`. I did not touch that session; I waited for node_modules to restore (1298 entries) and re-ran, and the committed tree is green. `pgrep -f wrangler` still lists `wrangler dev` processes owned by an unrelated `project-writer` worktree, not by this task."
  ],
  "findings": [
    "wrangler 4.127.1 `d1 execute --local --json` returns exit 0 and `success: true` for `DROP TABLE client_keys`, and the table is really gone afterwards. Any helper that forwards arbitrary SQL to it is a write path, which is why the SELECT guard — not the database — is the read-only boundary here.",
    "`wrangler d1 execute --json` writes its decorative `🌀`/`🚣` lines to stderr and only the `[{\"results\":…,\"success\":…,\"meta\":…}]` array to stdout when `CI=1` and `WRANGLER_SEND_METRICS=false`, so a plain `JSON.parse` on stdout is the normal path; the helper keeps a bracketed-slice fallback for a future version that mixes streams instead of inventing a value."
  ],
  "scope_impact": [
    {
      "target": "CLI-102",
      "found": "No CLI lane existed: `packages/archive/tests/harness/` held only `door-harness.ts` and `harness-boot.test.ts`, `package.json` had no `test:cli`, and `packages/archive/node_modules` does not exist so the wrangler binary lives at the symlinked root `node_modules/.bin/wrangler` (4.127.1).",
      "change": "Added `cli-vitest.config.ts` (standalone `defineConfig`, project `cli`, retry 0, one file at a time, `HOLO_CLI_TARGET=preview` switch naming only `preview-*.test.ts`), `holo-cli.ts` (`holo()` spawning real `bin/holo` from an argv array with `HOLO_ARCHIVE_PERSIST_TO`, `d1Rows()` running real `wrangler d1 execute --json` with a SELECT-only guard), `cli-harness.test.ts` (three real-service cases, archive from DOOR-016's `createLocalArchive()`), and the root `test:cli` script. Four WRITE-ALLOWED paths only; `vitest.workspace.ts`, `scripts/check-test-lanes.ts`, `door-harness.ts` and `.spec/e2e-policy/**` are untouched."
    }
  ],
  "feedback": []
}
```
