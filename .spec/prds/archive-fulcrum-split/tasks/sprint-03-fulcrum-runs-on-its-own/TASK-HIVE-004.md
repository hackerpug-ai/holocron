# HIVE-004 — Give every hive test its own private hive world on inference1

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Assignee: mastra-implementer
> Priority: P0
> Repo: holocron
> Repo Root: /Users/justinrich/Projects/holocron

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** All four locked hive flows boot a real hive on the real host. Without a private home, database and launch label per run, they would share the production hive's waiting delivery and collide with each other; the shared non-production database has already been wiped by a test's seed reset once.

**Why it matters.** HIVE-005, HIVE-006, HIVE-007 and HIVE-008 import this module for every one of their fixtures (`pool_hive_world`, `offline_hive_world`, `running_private_hive`, `stopped_private_hive`, `two_waiting_private_hive`). HIVE-007's refusals need a home that was never started, which `openPrivateHive()` returns.

**Current.** `packages/archive/tests/harness/holo-cli.ts` (43-135) is the sibling pattern for spawning the real `holo`. There is no hive harness. The device-mode embedding client probes its router without the key (`resolve-model.ts` 137-172), so against the keyed router on `inference1` its health check answers `401` unless the caller passes `skipHealth`.

**Desired.** One call gives a test a seeded, never-started private hive world on `inference1`, and one call (or the test's own death) removes all of it.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Build each world from scratch: `createdb fulcrum_it_<run>` on the hive cluster, ship the worktree with `HOLO_HIVE_HOST=inference1 HOLO_HIVE_HOME=~/fulcrum-it/<run> bash scripts/hive-release.sh --id <run>-a --worktree <repo root>`, apply the survivor set with `<home>/current/bin/holo db:migrate --json` (`HOLO_MIGRATIONS_DIR=<home>/current/packages/platform/src/hive/migrations`), and write `<home>/hive.env` with `DATABASE_URL=postgres://127.0.0.1:5433/fulcrum_it_<run>` and `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp`.
- MUST: Seed three sources through the reusable ingestion path on the host: `writeDocumentCorpus` for a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit, then `embedRun` with `embedFn` set to the real `embed(text, mode, { skipHealth: true, endpointOverride: 'http://127.0.0.1:<router port>', apiKey })`, the port and key read on the host from `~/.fleet/config.json` and `~/.config/fleet/router.env`.
- MUST: Make `close()` idempotent and run it from `afterAll`, `process.once('SIGINT')`, `process.once('SIGTERM')` and process exit: boot out `gui/<uid>/fulcrum-hive.<run>` when loaded, delete its plist, `dropdb --if-exists --force fulcrum_it_<run>`, and remove `~/fulcrum-it/<run>`, then read the host back and throw when anything remains.
- MUST: Throw `PRIVATE_HIVE_UNAVAILABLE: <what is missing>` when `inference1` does not answer over SSH within 10 s, the cluster on 5433 does not answer `pg_isready`, or a provisioning step exits non-zero.
- NEVER: Insert sources, passages or embeddings with SQL, or write any `hive_*`, `inference_telemetry` or `mission_runs` row: fixtures go through the real ingestion path, and runs only through `holo hive run` in the consumer tests.
- NEVER: Point a world at `~/fulcrum`, the database `fulcrum`, the shared `holocron_nonprod`, or the label `fulcrum-hive`.
- NEVER: Print or return the router key; it stays inside the seeding process on the host.
- NEVER: Import a product module from `holo-hive.ts`, or call `holo hive stop` from `close()` (that command lands in HIVE-008, which depends on this task).
- STRICTLY: Run ids are `r` plus 12 lowercase hex characters, so the database name, home and label are valid and unique.
- STRICTLY: Name the harness's cases `HIVE-HARNESS-PRIVATE-WORLD` at the start of their `it()` titles, and fail closed when `PLATFORM_IT` is not `1`; never skip.

## SPECIFICATION

**Objective:** Give every hive test its own seeded, never-started private hive world on `inference1`, and remove all of it when the test ends however it ends.

**Success state:** `HIVE-HARNESS-PRIVATE-WORLD` passes: `openPrivateHive()` returns a home whose database holds `3` sources and at least `3` passages with a non-null embedding, and whose `hive.env` names `fulcrum_it_<run>` and `http://127.0.0.1:9/mcp`; after `close()`, and separately after SIGINT to a child process group that opened a world, the host has no `<run>` directory, no `fulcrum_it_<run>` database and no `fulcrum-hive.<run>` label.

## WHY REQUIRED

FLOW-HIVE01-offline-run, -outbound-only, -lifecycle-independent and -models-from-pool-only all boot a real hive on the real host; without a private home, database and launch label per run they would share the production hive's waiting delivery and collide with each other (never the shared nonprod database). HIVE-007's proofs need a never-started private home, which `openPrivateHive()` returns.

## IMPLEMENTATION STEPS

1. Write `harness/private-hive.ts`. `openPrivateHive({ seed = true } = {})`: check SSH (`ssh -o BatchMode=yes -o ConnectTimeout=10 inference1 true`) and `/opt/homebrew/opt/postgresql@18/bin/pg_isready -h 127.0.0.1 -p 5433` on the host; pick the run id; register `close()` for SIGINT, SIGTERM and exit before the first host change; then createdb, ship, migrate and write `hive.env` as CRITICAL CONSTRAINTS say. Every host command runs through `hostExec(script, { input? })` (`ssh -T -o BatchMode=yes -o ConnectTimeout=10 inference1 'bash -s'` with the script on stdin, absolute binary paths) and returns `{ status, stdout, stderr }`.
2. Seed: write a seed script to `<home>/seed-fixture.ts` through `hostExec` and run it with `$HOME/.bun/bin/bun` and `DATABASE_URL` set to the private database. The script reads the router port (`fleet.nodes[node_id].router.port`) and key variable name (`router.master_key_env`) from `~/.fleet/config.json` and the key value from `~/.config/fleet/router.env` itself, calls `writeDocumentCorpus` (imported from `<home>/current/packages/platform/src/etl/corpus-write.ts`) for the three documents, then `embedRun({ databaseUrl, embedFn })` with the real `embed()` as CRITICAL CONSTRAINTS say, and prints only counts. Each document is two or three plain paragraphs stated as fact, held as constants in the harness.
3. `hostPsql(sql)`: a read helper running `/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d <database> -Atc <sql>` through `hostExec`; consumer tests use it for reads only.
4. `close()`: as CRITICAL CONSTRAINTS say, then list `~/fulcrum-it`, `psql -l` and `launchctl list` on the host and throw `PRIVATE_HIVE_LEFTOVER: <what remains>` when the run id still appears. Calling it twice is a no-op.
5. Write `harness/holo-hive.ts` after `packages/archive/tests/harness/holo-cli.ts`: `holoHive(args, { home, env, input, timeoutMs = 25 * 60_000 })` spawns `<repo root>/bin/holo hive …args` with `HOLO_HIVE_HOST=inference1`, `HOLO_HIVE_HOME=<home>` and any `env` entries (an `undefined` value deletes the key), passes `input` on stdin, and returns `{ status, stdout, stderr }`, with `status` `-1` when the process never started.
6. Write `harness.test.ts` with two cases titled `HIVE-HARNESS-PRIVATE-WORLD …`. Case one opens a world, counts sources and embedded passages with `hostPsql`, reads `hive.env`, calls `close()` and lists the host. Case two spawns a detached child (`bun -e` importing `./harness/private-hive.ts`, calling `openPrivateHive()`, printing `PRIVATE_HIVE_READY <run>` and waiting), reads the run id, sends SIGINT to the child's process group, waits for it to exit, and lists the host.
7. Run the test and the lint, typecheck and boundaries gates, and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **hive_cluster_ready** (cli): `inference1` after HIVE-002's prepare script: the `fulcrum-postgres` job answers on 127.0.0.1:5433; the keyed router serves its embedding model group; `~/fulcrum-it` holds no directory for this run.
  - 0 `fulcrum_it_<run>` databases
  - 0 `fulcrum-hive.<run>` labels

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Each test gets a private, seeded hive world on the real host, and nothing of it survives the test [PRIMARY]

**GIVEN** `inference1` after HIVE-002's prepare script, with the cluster on `127.0.0.1:5433`, the keyed router serving its embedding model group, and no `~/fulcrum-it/<run>` (`hive_cluster_ready`)  
**WHEN** a test calls `openPrivateHive()` and then `close()`, and in a second case a child process that opened a world is sent SIGINT  
**THEN** the private database holds `3` sources and at least `3` embedded passages, `hive.env` names `fulcrum_it_<run>` and `http://127.0.0.1:9/mcp`, and after `close()` or SIGINT no `<run>` directory, `fulcrum_it_<run>` database or `fulcrum-hive.<run>` label remains

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/harness.test.ts` |
| Test function | `HIVE-HARNESS-PRIVATE-WORLD` |
| Tier | `integration` |
| Verification service | real `inference1` over real SSH: hive Postgres cluster, launchd user domain, real release tree, real embeddings through the host's keyed router |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` |
| Positive example | `openPrivateHive()` returns a home `~/fulcrum-it/<run>` whose database holds 3 `sources`; after `close()` the host holds no `fulcrum_it_<run>` database and no `<run>` directory |
| RED input | today the import of `./harness/private-hive.ts` fails: the module does not exist |

SCENARIO_SUMMARY: The real harness builds a world on `inference1` over SSH, the seeded rows are counted there, and the host is listed again after `close()` and after a SIGINT to a child that opened a world.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- After `close()`, `ssh inference1 'ls ~/fulcrum-it'` lists no directory for the run and `psql -l` lists no `fulcrum_it_<run>`.
- Killing the test process group with SIGINT mid-run still leaves no run directory, database or loaded label.
- `grep -n 'insert into' packages/platform/tests/integration/hive/harness/*.ts` finds nothing (case-insensitive).
- `holo-hive.ts` imports only `node:` modules.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | The private database holds 3 sources after `openPrivateHive()` returns. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | `hostPsql('select count(*) from sources')` prints `3` |
| TC-2 | At least 3 passages in the private database have a non-null embedding after `openPrivateHive()` returns. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | `select count(*) from passages where embedding is not null` prints `3` or more |
| TC-3 | The private `hive.env` names database `fulcrum_it_<run>`, never `fulcrum`. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | `cat ~/fulcrum-it/r0a1b2c3d4e5f/hive.env` holds `DATABASE_URL=postgres://127.0.0.1:5433/fulcrum_it_r0a1b2c3d4e5f` |
| TC-4 | No `fulcrum_it_<run>` database remains on the host when the process group that opened it receives SIGINT. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | after the SIGINT, `psql -l` on the host lists no `fulcrum_it_<run>` for the child's run id |

## READING LIST (canonical pattern first)

- `packages/archive/tests/harness/holo-cli.ts` :43-135 - the sibling harness: spawning the real `bin/holo` with an env map and returning status, stdout and stderr
- `packages/platform/src/etl/corpus-write.ts` :64-215 - writeDocumentCorpus writes sources and passages with NULL embeddings
- `packages/platform/src/inference/embed-run.ts` :88-175 - embedRun fills NULL embeddings and takes an injectable embedFn
- `packages/platform/src/inference/embed.ts` :26-35, 88-128 - EmbedOptions carries ResolveModelOptions (skipHealth, endpointOverride) and the apiKey
- `packages/platform/src/inference/resolve-model.ts` :30-45, 137-172, 376-388 - the unkeyed health probe that a keyed router answers 401, and skipHealth
- `packages/platform/tests/integration/seed-e2e-reset-scope.test.ts` :1-21 - why worlds are private: the shared non-production reset incident
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :85-87 - test lanes never open the router to the network

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/tests/integration/hive/harness/private-hive.ts (NEW)
- packages/platform/tests/integration/hive/harness/holo-hive.ts (NEW)
- packages/platform/tests/integration/hive/harness.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/** - the harness changes no product code
- packages/archive/**
- packages/web/**
- scripts/** - the harness calls the release script, it does not change it

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **provide**: `packages/platform/tests/integration/hive/harness/private-hive.ts`: `openPrivateHive(opts?)` returning `{ runId, home, label, databaseName, hostExec, hostPsql, close }` for a private home `~/fulcrum-it/<run>`, database `fulcrum_it_<run>` built by the survivor migrations, launch label `fulcrum-hive.<run>`, a `hive.env` naming that database and `http://127.0.0.1:9/mcp`, and three embedded sources; `close()` leaves nothing behind on every terminal path
- **provide**: `packages/platform/tests/integration/hive/harness/holo-hive.ts`: `holoHive(args, { home, env?, input?, timeoutMs? })` running the real `bin/holo hive …` as a subprocess with `HOLO_HIVE_HOST=inference1` and `HOLO_HIVE_HOME=<home>`, returning `{ status, stdout, stderr }`
- **provide**: the named failure `PRIVATE_HIVE_UNAVAILABLE`, naming what is missing, thrown instead of a skip
- **consume**: the survivor migrations and the runner's hive branch (HIVE-001)
- **consume**: `scripts/hive-release.sh --worktree` and the hive cluster on `127.0.0.1:5433` (HIVE-002)
- **consume**: the reusable ingestion path `writeDocumentCorpus` and `embedRun` with the real `embed()` client, run on the host from the shipped tree
- **consume**: the host router's own embedding model group (`qwen3-embedding` today), reached with the port from `~/.fleet/config.json` and the key from `~/.config/fleet/router.env`
- **boundary_contract**: a test never touches the production home `~/fulcrum`, the database `fulcrum`, or a label other than its own `fulcrum-hive.<run>`
- **boundary_contract**: nothing of a private world survives the test: no home, no database, no label, also after SIGINT or a thrown assertion
- **boundary_contract**: `holoHive` imports no product module; it only spawns `bin/holo`
- **boundary_contract**: the harness's fixture seeding is not the hive: it uses today's device-mode client against the host router and needs neither HIVE-005's role routing nor ROLE-001's `embed` group

## DESIGN / CODE PATTERN

**References**

- packages/archive/tests/harness/holo-cli.ts (spawn pattern)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Inference host)
- HIVE-001 and HIVE-002 task files (migrations, release script, cluster)

**Interaction notes**

- ORDER: hostExec, openPrivateHive without seeding, close with its read-back, seeding, holoHive, then the two cases.
- RED input, for the record (TDD_MODE skipped): today the import of `./harness/private-hive.ts` fails because the module does not exist.
- Seeding passes `skipHealth: true` because the device client's health probe sends no key and the keyed router answers it `401` (risk 26). The embedding call itself is real, keyed, and served by the router's own pool.
- Seeding writes `inference_telemetry` rows under `embedRun`'s own random run ids. No hive run id is used, so the flows that read one run's rows never see them.
- Consumers start a world with `holoHive(['start'], { home })` (HIVE-008) when their fixture is a running hive; `openPrivateHive()` itself never loads a label.

**Pattern:**

```ts
// harness/private-hive.ts — the seeding call, run on inference1 from the shipped tree
await writeDocumentCorpus(sql, { id: 'fixture-fts5-bm25', title: 'SQLite FTS5 bm25 ranking', content: FTS5_NOTE, created_at_ms: T0 });
// …the HNSW and D1 notes the same way
const { processed, remainingNull } = await embedRun({
  databaseUrl,
  embedFn: (text, mode) => embed(text, mode, { skipHealth: true, endpointOverride: `http://127.0.0.1:${port}`, apiKey, databaseUrl }),
});
if (remainingNull !== 0) throw new Error(`PRIVATE_HIVE_UNAVAILABLE: ${remainingNull} passages not embedded`);
console.log(JSON.stringify({ processed }));
```

**Pattern source:** packages/platform/src/inference/embed-run.ts:88-91 (embedFn) and packages/archive/tests/harness/holo-cli.ts:43-135

**Anti-pattern:** SQL-inserted passages with fake vectors; a world that reuses `~/fulcrum` or the shared database; cleanup only on success; a harness that imports the hive's product modules; calling `holo hive stop` from `close()`; printing the key while seeding.

## AGENT INSTRUCTIONS (TDD Flow)

TDD_MODE is skipped for this INFRA task. Write `harness.test.ts` first and keep its first failing run (the module does not exist) under `.tmp/HIVE-004/`. Build `hostExec`, the world and `close()` before seeding, and prove `close()` on a world with no seeding before adding it. Every run creates and removes real objects on `inference1`; after each run, list `~/fulcrum-it`, `psql -l` and `launchctl list` on the host yourself and clean any leftover by hand before the next run.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | exit 0: `3` sources and at least `3` embedded passages, `hive.env` names the private database and the dead archive address, and nothing of either run remains on the host | `openPrivateHive()` returns a home `~/fulcrum-it/<run>` whose database holds 3 `sources`; after `close()` the host holds no `fulcrum_it_<run>` database and no `<run>` directory |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/hive/harness/private-hive.ts packages/platform/tests/integration/hive/harness/holo-hive.ts packages/platform/tests/integration/hive/harness.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: Every hive flow test boots a real Mastra hive in a private world on the real host; the harness that builds and removes that world is the foundation the mastra implementer's flow tests import.

## EVIDENCE GATES

- the two test case outputs under `.tmp/HIVE-004/`
- the host listings after `close()` and after SIGINT
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- every world gets its own home, database and label, and none of them is the production one
- sources and embeddings come from `writeDocumentCorpus` and `embedRun` with the real `embed()`; no SQL inserts
- `close()` runs on success, failure, SIGINT and SIGTERM and verifies the host is clean
- the router key is read on the host and never printed or returned
- `holo-hive.ts` spawns `bin/holo` and imports no product module
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** HIVE-001 (the survivor migrations each private database is built from), HIVE-002 (the release script and home layout the harness provisions through)
- **Blocks:** HIVE-005, HIVE-006, HIVE-007, HIVE-008

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/INFRA-TASK-TEMPLATE.md

## NOTES

- Changed from the record's step: `close()` boots out the private label with `launchctl` instead of running `holo hive stop`, because that command lands in HIVE-008, which depends on this task. The effect on the host is the same.
- Added to the record's step: the private database is built by the survivor migrations through `bin/holo db:migrate` (HIVE-001's runner branch), and seeding passes `skipHealth` to the real `embed()`, because the device client's unkeyed health probe answers `401` against the keyed router.
- Dark task, as approved: a test harness has no behaviour a person can watch; its own test proves it on the real host.
- surface_policy is null: this is an integration-tier task-local proof of the harness itself. The hive surface and cold-boot policies apply to the flow tests that import it; the harness writes no row they forbid.
- Open owner questions this task waits on: none. Its runs create and remove private objects on `inference1` only.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-004", "repo": "holocron", "tdd_mode": "skipped", "verification_policy": {"requires_tests": false, "requires_red_evidence": false, "requires_seeded_evidence": true}, "fixtures": {"hive_cluster_ready": {"description": "`inference1` after HIVE-002's prepare script: the `fulcrum-postgres` job answers on 127.0.0.1:5433; the keyed router serves its embedding model group; `~/fulcrum-it` holds no directory for this run.", "seed_method": "cli", "records": ["0 `fulcrum_it_<run>` databases", "0 `fulcrum-hive.<run>` labels"]}}, "guardrails": {"write_allowed": ["packages/platform/tests/integration/hive/harness/private-hive.ts (NEW)", "packages/platform/tests/integration/hive/harness/holo-hive.ts (NEW)", "packages/platform/tests/integration/hive/harness.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/** - the harness changes no product code", "packages/archive/**", "packages/web/**", "scripts/** - the harness calls the release script, it does not change it"]}, "exclusive_resources": [], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-004", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "expected": "exit 0: `3` sources and at least `3` embedded passages, `hive.env` names the private database and the dead archive address, and nothing of either run remains on the host", "positive_example": "`openPrivateHive()` returns a home `~/fulcrum-it/<run>` whose database holds 3 `sources`; after `close()` the host holds no `fulcrum_it_<run>` database and no `<run>` directory"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-004", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/hive/harness/private-hive.ts packages/platform/tests/integration/hive/harness/holo-hive.ts packages/platform/tests/integration/hive/harness.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-004", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-004", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN `inference1` after HIVE-002's prepare script, with the cluster on `127.0.0.1:5433`, the keyed router serving its embedding model group, and no `~/fulcrum-it/<run>` (`hive_cluster_ready`) WHEN a test calls `openPrivateHive()` and then `close()`, and in a second case a child process that opened a world is sent SIGINT THEN the private database holds `3` sources and at least `3` embedded passages, `hive.env` names `fulcrum_it_<run>` and `http://127.0.0.1:9/mcp`, and after `close()` or SIGINT no `<run>` directory, `fulcrum_it_<run>` database or `fulcrum-hive.<run>` label remains", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/harness.test.ts", "test_function": "HIVE-HARNESS-PRIVATE-WORLD", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "`openPrivateHive()` returns a home `~/fulcrum-it/<run>` whose database holds 3 `sources`; after `close()` the host holds no `fulcrum_it_<run>` database and no `<run>` directory", "red_input": "today the import of `./harness/private-hive.ts` fails: the module does not exist", "test_tier": "integration", "verification_service": "real `inference1` over real SSH: hive Postgres cluster, launchd user domain, real release tree, real embeddings through the host's keyed router", "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "real `inference1` over real SSH: hive Postgres cluster, launchd user domain, real release tree, real embeddings through the host's keyed router", "topology": "single-node", "negative_control": {"would_fail_if": ["`close()` only runs on success, so a failed test leaves `fulcrum_it_<run>` behind", "sources are inserted by SQL instead of the ingestion path, so `passages.embedding` is null", "the harness points at the production home `~/fulcrum`, so `hive.env` names database `fulcrum`", "`openPrivateHive()` is a stub that returns a home path without creating it, so the database is absent"]}, "evidence": {"forms": ["stdout", "db_query"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves each test gets a private home, database and label on the real host and that nothing of it survives the test", "examples": ["a TypeScript module driving SSH, `createdb`, `scripts/hive-release.sh` and `launchctl`"]}, "cases": [{"start_ref": "hive_cluster_ready", "action": {"actor": "cli_user", "steps": ["`openPrivateHive()`", "count `sources` and embedded `passages` in its database over SSH", "`close()`", "list `~/fulcrum-it` and `psql -l` on the host"]}, "end_state": {"must_observe": ["the private database holds `3` sources and at least `3` passages with a non-null `embedding`", "its `hive.env` names `fulcrum_it_<run>` and `http://127.0.0.1:9/mcp`", "after close: no `<run>` directory and no `fulcrum_it_<run>` database"], "must_not_observe": ["`hive.env` naming database `fulcrum`", "0 sources", "a `fulcrum_it_<run>` database after close"]}}, {"start_ref": "hive_cluster_ready", "action": {"actor": "cli_user", "steps": ["`openPrivateHive()`", "send SIGINT to the test process group", "list the host as above"]}, "end_state": {"must_observe": ["no `<run>` directory, no `fulcrum_it_<run>` database and no `fulcrum-hive.<run>` label remain"], "must_not_observe": ["a leftover `fulcrum_it_<run>`", "an empty host listing (0 lines read, so nothing was checked)"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The private database holds 3 sources after `openPrivateHive()` returns.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "`hostPsql('select count(*) from sources')` prints `3`"}, {"id": "TC-2", "type": "test_criterion", "description": "At least 3 passages in the private database have a non-null embedding after `openPrivateHive()` returns.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "`select count(*) from passages where embedding is not null` prints `3` or more"}, {"id": "TC-3", "type": "test_criterion", "description": "The private `hive.env` names database `fulcrum_it_<run>`, never `fulcrum`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "`cat ~/fulcrum-it/r0a1b2c3d4e5f/hive.env` holds `DATABASE_URL=postgres://127.0.0.1:5433/fulcrum_it_r0a1b2c3d4e5f`"}, {"id": "TC-4", "type": "test_criterion", "description": "No `fulcrum_it_<run>` database remains on the host when the process group that opened it receives SIGINT.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "after the SIGINT, `psql -l` on the host lists no `fulcrum_it_<run>` for the child's run id"}]}
-->
