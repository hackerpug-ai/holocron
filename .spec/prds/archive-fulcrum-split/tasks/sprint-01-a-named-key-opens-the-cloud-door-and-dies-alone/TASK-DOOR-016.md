# DOOR-016 — Provision the real-MCP-client door contract suite on wrangler dev

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: B
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 1db22fd3d5330689afe4ade15d1e02a6761fa0ba
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** No runner exists that boots the archive Worker and connects a real MCP client, and `packages/archive` has no test config. Every door proof in this sprint needs both.

**Why it matters.** Without it DOOR-004's handshake proof cannot run. Each door task would also write its own boot code, which the PRD names as a landmine: `wrangler dev` port races and orphaned children.

**Current.** At HEAD 4f6ff66ec `packages/archive` does not exist; DOOR-002 creates it in wave A. The root lanes in `vitest.workspace.ts` do not collect `packages/archive/**`.

**Desired.** One file creates a local archive and boots the door. One config runs any file under `tests/sprint-*` and starts nothing. One script, `test:door`, runs the door contract files only.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: `door-harness.ts` is the only place in the repository that creates a local archive state directory or starts `wrangler dev` for a test (fusion ruling F4). CLI-102, DOOR-008 and DOOR-017 import both functions from it.
- MUST: `createLocalArchive()` and `startDoor({ persistTo })` are plain importable functions. The config has no `globalSetup` and no setup file: a test file boots its own door.
- MUST: The package script is named `test:door` and equals `vitest run tests/harness/harness-boot tests/sprint-01/door- tests/sprint-01/clients-import-legacy` (fusion ruling F5).
- MUST: Declare `@modelcontextprotocol/sdk` 1.30.0, `zod` 4.4.3 and `vitest` `^4.1.0` in `packages/archive/package.json` only. The root `package.json` stays unchanged.
- NEVER: Never mock or stub the Worker, D1, R2 or the MCP client.
- NEVER: Never leave a `wrangler` or `workerd` process alive after `stop()`, and never kill a process the pidfile does not record.
- NEVER: Never write a `holo` helper or a D1 query helper here: `holo()` and `d1Rows()` are CLI-102's, in `tests/harness/holo-cli.ts`.
- NEVER: Never add an unfiltered run of this config to CI: it also collects the CLI lane's files and credential-gated proofs.
- STRICTLY: `retry: 0` and `fileParallelism: false`. Default timeouts are 60 seconds a test and 120 seconds a hook; a test's own timeout argument overrides them.
- STRICTLY: Spawn `wrangler` from an argv array, never a shell string, with its working directory at `packages/archive`.

## SPECIFICATION

**Objective:** Provide the one harness that creates a run-scoped local archive, boots the archive Worker on it with the real `wrangler dev`, and connects a real MCP client, plus the vitest config and the `test:door` script that every door proof runs through.

**Success state:** `pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts` passes 4 tests with 0 retries: a door boots and answers `404` on `/nope`; it boots on a directory the caller made and leaves it in place; it boots again on the same port after a `SIGKILL`; and with `DOOR_TARGET_URL` set it spawns nothing.

**Implementation steps:**

1. In `packages/archive/package.json` add `@modelcontextprotocol/sdk` 1.30.0 and `zod` 4.4.3 (the root pins) under `dependencies`, `vitest` `^4.1.0` under `devDependencies`, and the script `test:door`. Declare them in this package only; the root `package.json` is not edited. Update `pnpm-lock.yaml`.
2. The script is `test:door` = `vitest run tests/harness/harness-boot tests/sprint-01/door- tests/sprint-01/clients-import-legacy`. The three path filters select the harness self-test and the door contract files only, so the per-PR job never runs a credential-gated proof.
3. Write `packages/archive/vitest.config.ts`: include `tests/sprint-*/**/*.test.ts` and `tests/harness/harness-boot.test.ts`, `retry: 0`, `fileParallelism: false`, default `testTimeout` 60 seconds and `hookTimeout` 120 seconds. The config starts nothing: no `globalSetup` and no setup file. A test's own timeout argument overrides the defaults.
4. Write `packages/archive/tests/harness/door-harness.ts`. Export `createLocalArchive()`: it makes a new state directory with `mkdtemp` under the OS temp directory; if `packages/archive/migrations/` holds a `.sql` file it runs `wrangler d1 migrations apply <binding> --local --persist-to <dir>` from `packages/archive`, reading the binding name from `wrangler.jsonc`; it returns `{ persistTo, dispose }`. This is the only function in the repository that creates a local archive.
5. Export `startDoor({ persistTo })`: with no `persistTo` it calls `createLocalArchive()`. It spawns `wrangler dev --port <dev.port> --persist-to <dir>` from an argv array as its own process group, waits until the Worker answers an HTTP request, and returns `{ url, persistTo, logs, stop }`. `url` ends in `/mcp`. `logs()` returns the Worker output captured so far.
6. `stop()` kills the process group and, when `startDoor()` created the directory, removes it. Register it for normal exit, `SIGINT`, `SIGTERM` and a failed boot. Write the child's process-group id to a pidfile named for the port; `startDoor()` first kills the group recorded there if it is still alive, so a run killed with `SIGKILL` cannot block the next one.
7. When `DOOR_TARGET_URL` is set, `startDoor()` spawns nothing and returns that URL, so the same suite runs against a deployed door.
8. In the same file export `connectClient(url, key)` (the official SDK `Client` over `StreamableHTTPClientTransport` with an `Authorization: Bearer` header), `rawPost(url, key, body)` (a plain `fetch` POST that returns status, headers and parsed body) and `r2Object(persistTo, key)` (reads one object from local R2 with `wrangler r2 object get --local --persist-to <dir>`). The file runs no `holo` command and no D1 query: `holo()` and `d1Rows()` are CLI-102's, in `tests/harness/holo-cli.ts`.
9. Write `packages/archive/tests/harness/harness-boot.test.ts` with the four self-tests named in the checklist.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **scaffold_worker** (cli): The `@holocron/archive` package as DOOR-002 leaves it: `wrangler.jsonc` with a fixed `dev.port`, and `src/index.ts` answering `404` on every path it does not route. No door process is running.
  - `packages/archive/wrangler.jsonc` names `dev.port`
  - the dev port has 0 listeners

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The harness boots the real Worker on a new state directory and removes both when stopped

**GIVEN** the DOOR-002 scaffold, with no door running and no listener on the dev port  
**WHEN** a test calls `startDoor()` with no argument, requests `GET <origin>/nope`, and then calls `stop()`  
**THEN** `startDoor()` returns a `url` ending in `/mcp` and a `persistTo` directory that exists; `GET /nope` answers `404` from the Worker; after `stop()` the dev port has `0` listeners and the directory is gone

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/harness/harness-boot.test.ts` |
| Test function | `HARNESS-BOOT` |
| Tier | `integration` |
| Verification service | real `wrangler dev` (workerd) on a run-scoped state directory, over real HTTP |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-BOOT` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real `wrangler dev` (workerd) on a run-scoped state directory, over real HTTP
- **negative control** — would fail if:
  - `startDoor()` is a stub that returns a URL and spawns nothing
  - the answer comes from a static in-process handler instead of `wrangler dev` (a mock Worker)
  - `stop()` is a no-op, so the listener and the directory remain
- **evidence**: stdout, api_response (capture required: True)
- **build proof**: anything that proves the harness starts the real Worker on a run-scoped directory and removes the process and the directory when stopped
- **case 1** — start `scaffold_worker` · actor: api_client
  - step: call `startDoor()` with no argument and request `GET <origin>/nope`
  - step: call `stop()`, then count listeners on the dev port and check the `persistTo` path
  - must_observe: `url` starts `http://127.0.0.1:` and ends `/mcp`
  - must_observe: `GET <origin>/nope` answers HTTP `404`
  - must_observe: after `stop()` the dev port has `0` listeners and the `persistTo` directory is gone
  - must_not_observe: a connection error on `GET /nope`
  - must_not_observe: an empty `url`

</details>

### AC-2 — The harness boots on a directory the caller made and leaves that directory in place

**GIVEN** the DOOR-002 scaffold, with no door running  
**WHEN** a test calls `createLocalArchive()`, then `startDoor({ persistTo })` with that directory, then `stop()`, then `dispose()`  
**THEN** the door reports the same `persistTo`; `stop()` leaves the directory in place; `dispose()` removes it

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/harness/harness-boot.test.ts` |
| Test function | `HARNESS-GIVEN-DIR` |
| Tier | `integration` |
| Verification service | real `wrangler dev` (workerd) on a run-scoped state directory, over real HTTP |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-GIVEN-DIR` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real `wrangler dev` (workerd) on a run-scoped state directory, over real HTTP
- **negative control** — would fail if:
  - `startDoor` ignores the given directory and makes its own (hardcoded behavior)
  - `stop()` removes a directory it did not create
  - `dispose()` is a no-op
- **evidence**: stdout, api_response (capture required: True)
- **build proof**: anything that proves the door runs on exactly the directory a caller created, so the CLI and the door can share one local D1
- **case 1** — start `scaffold_worker` · actor: api_client
  - step: call `createLocalArchive()`, then `startDoor({ persistTo })`, and request `GET <origin>/nope`
  - step: call `stop()` and check the directory
  - step: call `dispose()` and check the directory
  - must_observe: `startDoor({ persistTo })` returns the same `persistTo`, and `GET <origin>/nope` answers `404`
  - must_observe: after `stop()` the directory still exists: `1` directory
  - must_observe: after `dispose()` the directory is gone
  - must_not_observe: the caller's directory removed by `stop()`
  - must_not_observe: an empty `persistTo`

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `GET <origin>/nope` answers 404 when `startDoor()` has booted the Worker. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-BOOT` |
| TC-2 | The dev port has 0 listeners when `stop()` has returned. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-BOOT` |
| TC-3 | The directory from `createLocalArchive()` still exists when `stop()` has returned. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-GIVEN-DIR` |
| TC-4 | `startDoor()` boots on the dev port and the pidfile names a new process group when an earlier harness process was killed with SIGKILL. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-SECOND-BOOT` |
| TC-5 | `startDoor()` returns `https://example.invalid/mcp` and spawns 0 processes when `DOOR_TARGET_URL` is set to that address. | AC-1 | edge_case | `DOOR_TARGET_URL=https://example.invalid/mcp pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-TARGET-SWITCH` |

## READING LIST (canonical pattern first)

- tests/harness/fulcrum-vitest.config.ts :1-22 — the repository's precedent for a standalone lane config: a plain defineConfig with its own include and timeouts
- packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs :95-130 — canonical pattern: spawn a service detached as its own process group, then SIGTERM and SIGKILL the group by negative pid
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :16-24 — the door surface row: real-MCP-client contract tests against wrangler dev
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :70-90 — landmine ledger (port races, orphaned children) and the flake policy: retries pinned to 0
- vitest.workspace.ts :39-70 — the root lanes list their includes by path; none covers packages/archive

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/tests/harness/door-harness.ts (NEW)
- packages/archive/tests/harness/harness-boot.test.ts (NEW)
- packages/archive/vitest.config.ts (NEW)
- packages/archive/package.json (MODIFY)
- pnpm-lock.yaml (MODIFY)

**WRITE-PROHIBITED**

- packages/web/** - the cockpit is untouched
- packages/platform/** - the device and the CLI are untouched
- package.json - the root manifest and its vitest range stay as they are
- packages/archive/tests/harness/holo-cli.ts, cli-vitest.config.ts, cli-harness.test.ts - CLI-102's
- packages/archive/tests/harness/apply-migrations.ts, packages/archive/vitest.workers.config.ts - DOOR-023's
- packages/archive/tests/harness/pre-split/** - DOOR-001's
- packages/archive/src/**, packages/archive/wrangler.jsonc - DOOR-002's and the door tasks'
- .github/workflows/** - DOOR-023 adds the door job

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **provide**: `createLocalArchive()` and `startDoor({ persistTo })` in `packages/archive/tests/harness/door-harness.ts`
- **provide**: `connectClient(url, key)`, `rawPost(url, key, body)` and `r2Object(persistTo, key)`
- **provide**: `packages/archive/vitest.config.ts` and the package script `test:door`, which DOOR-023's per-PR job runs
- **provide**: the target switch `DOOR_TARGET_URL`, so the same suite runs against a deployed door
- **consume**: the `@holocron/archive` package, its `wrangler.jsonc` (`dev.port`, the D1 and R2 bindings) and its pinned wrangler (DOOR-002)
- **consume**: `@modelcontextprotocol/sdk` 1.30.0, the root pin
- **boundary_contract**: retries pinned to 0
- **boundary_contract**: real D1 and R2 through `wrangler dev`; no storage outcome is mocked
- **boundary_contract**: the door is never restarted between calls to make a test pass
- **boundary_contract**: one writer for local-archive creation and door boot; every other lane imports these two functions

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md
- ~/Projects/brain/docs/mcp-rules/testing.md (integration tests: the SDK client against a real transport)

**Interaction notes**

- READINESS: poll a real HTTP request until the Worker answers. Any HTTP status counts as ready; a connection error does not.
- LOGS: `logs()` returns the Worker output captured so far. DOOR-005 reads it to prove that no bearer key is logged.

**Pattern:**

```ts
export async function startDoor(opts: { persistTo?: string } = {}) {
  if (process.env.DOOR_TARGET_URL) return target(process.env.DOOR_TARGET_URL);
  const persistTo = opts.persistTo ?? (await createLocalArchive()).persistTo;
  await killGroupFromPidfile(port);
  const child = spawn(wrangler, ['dev', '--port', String(port), '--persist-to', persistTo],
    { cwd: archiveDir, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  writePidfile(port, child.pid!);
  await untilHttpAnswer(`http://127.0.0.1:${port}/`);
  return { url: `http://127.0.0.1:${port}/mcp`, persistTo, logs, stop };
}
```

**Pattern source:** `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs:95-130; tests/harness/fulcrum-vitest.config.ts:1-22`

**Anti-pattern:** A vitest `globalSetup` that boots one shared door; a shell-string spawn; a fixed sleep instead of a readiness probe; killing whatever holds the port; a second copy of local-archive creation in another file; `retry` above 0.

## AGENT INSTRUCTIONS (TDD Flow)

Write `harness-boot.test.ts` FIRST with its four tests and run it: all four fail, because `door-harness.ts` does not exist. Save that RED run under `.tmp/DOOR-016/cycle-1/red/`. Then add the manifest entries, the config and the harness, and turn the tests GREEN in AC order. Run the install check after `pnpm install`. Do not start DOOR-004's endpoint here: the scaffold's `404` is all these tests need.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED then GREEN (harness self-tests) | `pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts` | exit 1 with 4 failed tests before `door-harness.ts` exists; exit 0 with 4 passed and 0 retries after |
| config | `grep -c "retry: 0" packages/archive/vitest.config.ts; grep -c globalSetup packages/archive/vitest.config.ts` | prints `1` then `0` |
| script name | `jq -r '.scripts["test:door"]' packages/archive/package.json` | prints `vitest run tests/harness/harness-boot tests/sprint-01/door- tests/sprint-01/clients-import-legacy` |
| install check | `git diff pnpm-lock.yaml; jq -r .version node_modules/@modelcontextprotocol/sdk/package.json node_modules/vitest/package.json packages/web/node_modules/zod/package.json` | no changed line under the `packages/web` importer; prints `1.30.0`, `4.1.0`, `3.25.76` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/tests/harness/door-harness.ts packages/archive/tests/harness/harness-boot.test.ts packages/archive/vitest.config.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: Owns MCP contract testing: the runner connects the official SDK client to the door. The fusion round also gave it the one local-archive boot function that every lane imports.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-016/cycle-N/`
- the output of every verification gate above
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Each of the four tests ran against the real `wrangler dev` process, and each AC's negative control fails the stated way
- Every `verify` selects `harness-boot.test.ts` and exactly one test
- `door-harness.ts` exports exactly `createLocalArchive`, `startDoor`, `connectClient`, `rawPost` and `r2Object`
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-002
- Blocks: CLI-102, DOOR-003, DOOR-004, DOOR-005, DOOR-008, DOOR-017, DOOR-020, DOOR-023, DOOR-024

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- DARK: A test lane is not a product surface in this PRD, so no gate step can run it. Every door step in the gate passes only if the behavior this lane guards is real.
- RECORD CHECKLIST: item 1 is AC-1, item 2 is AC-2, item 3 is TC-4 and item 4 is TC-5. Items 5 to 7 (config, script name, install check) are verification gates, because a requirement's `verify` must select this task's own test file.
- UNFILTERED RUNS: the config includes `tests/sprint-*/**/*.test.ts`, so a run with no filter also collects the CLI lane's files and a proof that needs a Cloudflare credential. Only `test:door` and single-file commands run in CI.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-016",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "scaffold_worker": {
   "description": "The `@holocron/archive` package as DOOR-002 leaves it: `wrangler.jsonc` with a fixed `dev.port`, and `src/index.ts` answering `404` on every path it does not route. No door process is running.",
   "seed_method": "cli",
   "records": [
    "`packages/archive/wrangler.jsonc` names `dev.port`",
    "the dev port has 0 listeners"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the DOOR-002 scaffold, with no door running and no listener on the dev port WHEN a test calls `startDoor()` with no argument, requests `GET <origin>/nope`, and then calls `stop()` THEN `startDoor()` returns a `url` ending in `/mcp` and a `persistTo` directory that exists; `GET /nope` answers `404` from the Worker; after `stop()` the dev port has `0` listeners and the directory is gone",
   "flow_ref": null,
   "test_file": "packages/archive/tests/harness/harness-boot.test.ts",
   "test_function": "HARNESS-BOOT",
   "verify": "pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-BOOT",
   "test_tier": "integration",
   "verification_service": "real `wrangler dev` (workerd) on a run-scoped state directory, over real HTTP",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real `wrangler dev` (workerd) on a run-scoped state directory, over real HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`startDoor()` is a stub that returns a URL and spawns nothing",
      "the answer comes from a static in-process handler instead of `wrangler dev` (a mock Worker)",
      "`stop()` is a no-op, so the listener and the directory remain"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "the `404` status of `GET /nope`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the harness starts the real Worker on a run-scoped directory and removes the process and the directory when stopped",
     "examples": [
      "spawn `wrangler dev` from an argv array as its own process group and wait for a real HTTP answer"
     ]
    },
    "cases": [
     {
      "start_ref": "scaffold_worker",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `startDoor()` with no argument and request `GET <origin>/nope`",
        "call `stop()`, then count listeners on the dev port and check the `persistTo` path"
       ]
      },
      "end_state": {
       "must_observe": [
        "`url` starts `http://127.0.0.1:` and ends `/mcp`",
        "`GET <origin>/nope` answers HTTP `404`",
        "after `stop()` the dev port has `0` listeners and the `persistTo` directory is gone"
       ],
       "must_not_observe": [
        "a connection error on `GET /nope`",
        "an empty `url`"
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
   "description": "GIVEN the DOOR-002 scaffold, with no door running WHEN a test calls `createLocalArchive()`, then `startDoor({ persistTo })` with that directory, then `stop()`, then `dispose()` THEN the door reports the same `persistTo`; `stop()` leaves the directory in place; `dispose()` removes it",
   "flow_ref": null,
   "test_file": "packages/archive/tests/harness/harness-boot.test.ts",
   "test_function": "HARNESS-GIVEN-DIR",
   "verify": "pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-GIVEN-DIR",
   "test_tier": "integration",
   "verification_service": "real `wrangler dev` (workerd) on a run-scoped state directory, over real HTTP",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real `wrangler dev` (workerd) on a run-scoped state directory, over real HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`startDoor` ignores the given directory and makes its own (hardcoded behavior)",
      "`stop()` removes a directory it did not create",
      "`dispose()` is a no-op"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "the two `persistTo` values"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the door runs on exactly the directory a caller created, so the CLI and the door can share one local D1",
     "examples": [
      "`createLocalArchive()` returns `{ persistTo, dispose }` and `startDoor({ persistTo })` passes it to `--persist-to`"
     ]
    },
    "cases": [
     {
      "start_ref": "scaffold_worker",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `createLocalArchive()`, then `startDoor({ persistTo })`, and request `GET <origin>/nope`",
        "call `stop()` and check the directory",
        "call `dispose()` and check the directory"
       ]
      },
      "end_state": {
       "must_observe": [
        "`startDoor({ persistTo })` returns the same `persistTo`, and `GET <origin>/nope` answers `404`",
        "after `stop()` the directory still exists: `1` directory",
        "after `dispose()` the directory is gone"
       ],
       "must_not_observe": [
        "the caller's directory removed by `stop()`",
        "an empty `persistTo`"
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
   "description": "`GET <origin>/nope` answers 404 when `startDoor()` has booted the Worker.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-BOOT"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The dev port has 0 listeners when `stop()` has returned.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-BOOT"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The directory from `createLocalArchive()` still exists when `stop()` has returned.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-GIVEN-DIR"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`startDoor()` boots on the dev port and the pidfile names a new process group when an earlier harness process was killed with SIGKILL.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-SECOND-BOOT"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`startDoor()` returns `https://example.invalid/mcp` and spawns 0 processes when `DOOR_TARGET_URL` is set to that address.",
   "maps_to_ac": "AC-1",
   "verify": "DOOR_TARGET_URL=https://example.invalid/mcp pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-TARGET-SWITCH"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/tests/harness/door-harness.ts",
   "packages/archive/tests/harness/harness-boot.test.ts",
   "packages/archive/vitest.config.ts",
   "packages/archive/package.json",
   "pnpm-lock.yaml"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-016",
  "commit_sha": "1db22fd3d5330689afe4ade15d1e02a6761fa0ba",
  "done": "DOOR-016 is landed on kb-run-sprint/sprint-01-.../DOOR-016 as 1db22fd3d: packages/archive/tests/harness/door-harness.ts is now the repository's single writer for a local archive state directory and a booted door (createLocalArchive, startDoor with pidfile-recorded process-group recovery, DOOR_TARGET_URL pass-through, plus connectClient/rawPost/r2Object), packages/archive/tests/harness/harness-boot.test.ts pins the four contracts (HARNESS-BOOT, HARNESS-GIVEN-DIR, HARNESS-SECOND-BOOT, HARNESS-TARGET-SWITCH), the package carries @modelcontextprotocol/sdk 1.30.0 + zod 4.4.3 + vitest ^4.1.0 and the test:door script with a 40-line lockfile addition, and the lane config keeps retry: 0 / fileParallelism: false / 60s-120s timeouts with no shared setup. RED was exit 1 with 4 failed tests (module absent); GREEN is exit 0 with 4 passed, 0 retries, against a real wrangler dev answering real HTTP on 127.0.0.1:8791; seven negative controls each killed exactly its case; biome, pnpm typecheck, pnpm fallow:boundaries, the config/script/install gates and pre-commit hooks all pass and the tree is clean with no leftover wrangler, workerd, pidfile or state directory.",
  "deviations": [
    "Step 3 (write packages/archive/vitest.config.ts) was a two-line comment edit rather than a new file: DOOR-002 landed the lane config in wave A with the exact settings required.",
    "The install-check gate command as written cannot resolve its third path inside a kb worktree (packages/web/node_modules is not materialised); the same reading was taken in the primary checkout instead, and the lockfile diff proves packages/web is untouched.",
    "DOOR-002's tests/sprint-01/door002-scaffold.e2e.test.ts was not run: it is credential-gated against the operator's Cloudflare account and is not one of this task's gates. Nothing in this task touches packages/archive/src or wrangler.jsonc."
  ],
  "concerns": [
    "Readiness means 'the port answers HTTP', not 'our child answers'. The pre-spawn port check refuses a port held by a process the pidfile does not record, and HARNESS-SECOND-BOOT asserts the listener pid actually changed, so the lane fails closed — but a reviewer should confirm that combination is enough for DOOR-004/DOOR-005.",
    "The two `test:door` filters `tests/sprint-01/door-` and `tests/sprint-01/clients-import-legacy` match no file until DOOR-004 and DOOR-017 land. Vitest tolerates that today (verified: exit 0, 4 passed), but the script proves nothing about those lanes until they exist.",
    "The dev port is fixed at 8791 by wrangler.jsonc, so two concurrent runs of this suite from two worktrees would race. fileParallelism: false only serialises files inside one run.",
    "pnpm fallow:boundaries reports '2 test-only dependencies' (drizzle-kit, eventsource) and exits 0; proved pre-existing at HEAD by stashing this change and re-running."
  ],
  "findings": [
    "Mutating away the pidfile group kill left the abandoned group alive and `startDoor()` still returned: on this macOS host a second wrangler dev appears able to bind 127.0.0.1:8791 while the first still holds it (workerd likely sets SO_REUSEPORT), so 'the port is busy' is not by itself a reliable boot-failure signal. HARNESS-SECOND-BOOT therefore asserts process-group identity and listener-pid change rather than bind failure.",
    "`wrangler dev` on this machine reaches 'Ready on' and answers HTTP in about 0.7-1.5s, so the 60s default test timeout is generous headroom rather than a load-bearing number."
  ],
  "scope_impact": [
    {
      "target": "DOOR-016",
      "found": "packages/archive had no harness, no test lane could boot the Worker, and the door proofs (DOOR-004, DOOR-005, CLI-102, DOOR-008, DOOR-017, DOOR-023) had no shared boot or state-directory creator; packages/archive/vitest.config.ts already existed from DOOR-002 with retry 0, fileParallelism false, 60s/120s timeouts and no setup phase.",
      "change": "none — the capability is now provided: createLocalArchive(), startDoor({ persistTo }), connectClient(), rawPost(), r2Object() in packages/archive/tests/harness/door-harness.ts; the four self-tests; the test:door script; the dependency declarations and their lockfile entries."
    },
    {
      "target": "packages/archive/vitest.config.ts",
      "found": "DOOR-002's lane config already carried every setting step 3 asks for, but its comment contained the literal token 'globalSetup', which made the task's gate 'grep -c globalSetup' print 1 instead of 0.",
      "change": "reworded that comment to 'no shared setup phase' (two lines) so the config satisfies both the requirement and the mechanical gate; no behavioral change."
    },
    {
      "target": "pnpm-lock.yaml",
      "found": "The archive importer had no dependencies and no vitest, and the lockfile is behind pnpm's own resolution of the workspace's 'latest' specifiers (any pnpm write rewrites 373 lines, including under the packages/web importer).",
      "change": "40 inserted lines only: the packages/archive importer (sdk 1.30.0, zod 4.4.3, vitest ^4.1.0) and the single vitest@4.1.0 peer snapshot that importer references. No other importer touched; frozen-lockfile check exits 0."
    }
  ],
  "feedback": [
    "The task's install-check gate should name a path that exists in a kb worktree (root node_modules/zod is 4.4.3; the web-specific 3.25.76 reading requires the primary checkout), otherwise the row is unrunnable in the environment the sprint actually runs in.",
    "A dependency-addition task in this repo cannot use `pnpm install --lockfile-only` in a kb worktree: the symlinked node_modules triggers a purge prompt, and answering it re-resolves every 'latest' specifier. Worth a repo-level note so the next task does not discover it by nearly wiping a shared 1298-entry node_modules."
  ]
}
```
