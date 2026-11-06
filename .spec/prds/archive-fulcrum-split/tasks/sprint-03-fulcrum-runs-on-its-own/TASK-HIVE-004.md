# HIVE-004 — Give every hive test its own private hive world on the hive's host

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** All four locked hive flows boot a real hive on the real host. Without a private home, database and systemd user unit per run, they would share the production hive's waiting delivery and collide with each other; the shared non-production database has already been wiped once by a test's seed reset.

**Why it matters.** HIVE-005, HIVE-006, HIVE-007 and HIVE-008 build every fixture on this module (`pool_hive_world`, `offline_hive_world`, `running_private_hive`, `stopped_private_hive`). HIVE-007's refusals need a home that was never started, which `openPrivateHive()` returns.

**Current.** `packages/archive/tests/harness/holo-cli.ts` (43-135) is the sibling pattern for spawning the real `holo`. There is no hive harness. The hive's host is a setting, `HOLO_HIVE_HOST`, reached through Herdr; the host this sprint uses runs Linux with systemd user units and lingering on for its account, Docker, and `bun` on the PATH of `hc exec` (read 2026-11-04). The device-mode embedding client asks the router for the manifest's model group `qwen3-embedding` and probes health without the key (`resolve-model.ts` 137-172), while the host's router serves only the role groups `divergent`, `convergent` and `embed` and answers an unkeyed probe `401`.

**Desired.** One call gives a test a seeded, never-started private hive world on the host named by `HOLO_HIVE_HOST`, and one call, or the test process's death, removes all of it.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Read the host only from `HOLO_HIVE_HOST`; when it is unset or empty, throw `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set` before any host call. Run every host command through `hc exec --on <host> -i --timeout <s> -- bash -s` with the script on stdin, or through a local `bash -s` when the value is `local`.
- MUST: Build each world from scratch: `docker exec fulcrum-hive-pg createdb -U fulcrum fulcrum_it_<run>` on the host; fill the host's offline pnpm store for the worktree's `pnpm-lock.yaml` with `HOLO_HIVE_HOST=<host> bash scripts/hive-host-prepare.sh --worktree <repo root>` (HIVE-002's script, the only step allowed to fetch from the network; it prints `already present` for a lockfile it has seen); then ship the worktree with `HOLO_HIVE_HOME=~/fulcrum-it/<run> bash scripts/hive-release.sh --id <run>-a --worktree <repo root>` under the test's own `HOLO_HIVE_HOST`; apply the survivor set with `<home>/current/bin/holo db:migrate --json` (`HOLO_MIGRATIONS_DIR=<home>/current/packages/platform/src/hive/migrations`); write `<home>/hive.env` with exactly two lines: `DATABASE_URL` in the connection form HIVE-002 writes into `~/fulcrum/hive.env` with only the database name changed to `fulcrum_it_<run>`, and `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp`.
- MUST: Seed three sources through the reusable ingestion path on the host: `writeDocumentCorpus` for a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit, then `embedRun` with `embedFn` set to the real `embed(text, mode, { skipHealth: true, endpointOverride: 'http://127.0.0.1:<router port>', apiKey, manifest })`, where the port, the key variable and its value are read on the host from its fleet document and `~/.config/fleet/router.env`, and `manifest` is the platform manifest with the `embed` role's `litellmModelId` set to `embed`.
- MUST: Make `close()` idempotent and run it from `afterAll`, `process.once('SIGINT')`, `process.once('SIGTERM')` and process exit: for every user unit whose name holds the run id, `systemctl --user disable --now` it and delete its file under `~/.config/systemd/user/`, then `systemctl --user daemon-reload` and `reset-failed`; `docker exec fulcrum-hive-pg dropdb -U fulcrum --if-exists --force fulcrum_it_<run>`; remove `~/fulcrum-it/<run>`; then read the host back and throw `PRIVATE_HIVE_LEFTOVER: <what remains>` when the run id still appears.
- MUST: Throw `PRIVATE_HIVE_UNAVAILABLE: <what is missing>` when the host does not answer `hc exec --on <host> --timeout 10 -- true`, `docker exec fulcrum-hive-pg pg_isready -U fulcrum` fails, or a provisioning step exits non-zero; a release that stops with `release_store_incomplete` is reported with the release's own line after `PRIVATE_HIVE_UNAVAILABLE: `.
- NEVER: Insert sources, passages or embeddings with SQL, or write any `hive_*`, `inference_telemetry` or `mission_runs` row: fixtures go through the real ingestion path, and runs only through `holo hive run` in the consumer tests.
- NEVER: Point a world at `~/fulcrum`, the database `fulcrum`, the shared `holocron_nonprod`, or the unit `fulcrum-hive.service`; never start, stop, restart or reconfigure the host's router or the `fulcrum-hive-pg` container, and never delete or edit the host's pnpm store (`HIVE_PNPM_STORE`, default `~/.local/share/fulcrum-pnpm/store`), which HIVE-002's preparation owns and every world shares.
- NEVER: Print or return the router key; it stays inside the seeding process on the host.
- NEVER: Import a product module from `holo-hive.ts`, call `holo hive stop` from `close()` (that command lands in HIVE-008, which depends on this task), or open a terminal on the host with `hc run`: the harness uses only `hc exec` and `hc file`.
- NEVER: Name a machine in the harness, fall back to one when `HOLO_HIVE_HOST` is unset, or skip a case.
- STRICTLY: Run ids are `r` plus 12 lowercase hex characters, so the database name, home and unit name are valid and unique.
- STRICTLY: Name the harness's cases `HIVE-HARNESS-PRIVATE-WORLD` at the start of their `it()` titles, and fail closed when `PLATFORM_IT` is not `1`.
- STRICTLY: Keep every host call under Herdr's 600-second cap: the store preparation, the release, the migration and the seeding each run as their own step.

## SPECIFICATION

**Objective:** Give every hive test its own seeded, never-started private hive world on the host named by `HOLO_HIVE_HOST`, and remove all of it, home, database and any systemd user unit under its name, when the test ends however it ends.

**Success state:** `HIVE-HARNESS-PRIVATE-WORLD` passes: `openPrivateHive()` returns a home whose database holds `3` sources and at least `3` passages with a non-null embedding, and whose `hive.env` names `fulcrum_it_<run>` and `http://127.0.0.1:9/mcp`; after `close()` with a live `fulcrum-hive.<run>.service` running, and separately after SIGINT to a child process group that opened a world, the host has no `<run>` directory, no `fulcrum_it_<run>` database and no unit file, loaded unit or process matching the run id; with `HOLO_HIVE_HOST` unset the call fails by name and creates nothing.

## WHY REQUIRED

FLOW-HIVE01-offline-run, -outbound-only, -lifecycle-independent and -models-from-pool-only all boot a real hive on the hive's host; without a private home, database and unit per run they would share the production hive's waiting delivery and collide with each other (never the shared nonprod database). HIVE-007's proofs need a never-started private home, which `openPrivateHive()` returns.

## IMPLEMENTATION STEPS

1. Write `harness/private-hive.ts`. `hiveHost()` returns `HOLO_HIVE_HOST` or throws `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set`. `hostExec(script, { timeoutS = 120 })` runs `hc exec --on <host> -i --timeout <timeoutS> -- bash -s` with the script on stdin (a local `bash -s` when the value is `local`) and returns `{ status, stdout, stderr }`. `openPrivateHive({ seed = true } = {})`: check `hc exec --on <host> --timeout 10 -- true` and `docker exec fulcrum-hive-pg pg_isready -U fulcrum`; pick the run id; register `close()` for SIGINT, SIGTERM and exit before the first host change; then create the database, run `HOLO_HIVE_HOST=<host> bash scripts/hive-host-prepare.sh --worktree <repo root>`, ship with `scripts/hive-release.sh`, migrate and write `hive.env` as CRITICAL CONSTRAINTS say. The preparation and the release run as subprocesses on the machine that runs the test, with the test's own `HOLO_HIVE_HOST`.
2. Seed: write a seed script to `<home>/seed-fixture.ts` with `hc file write --on <host>` and run it with the host's `bun` and `DATABASE_URL` set to the private database. The script reads the router port (`fleet.nodes[node_id].router.port`) and key variable name (`router.master_key_env`) from the host's fleet document and the key value from `~/.config/fleet/router.env` itself, builds `manifest` from `getFleetManifest()` with the `embed` role's `litellmModelId` set to `embed`, calls `writeDocumentCorpus` (imported from `<home>/current/packages/platform/src/etl/corpus-write.ts`) for the three documents, then `embedRun({ databaseUrl, embedFn })` with the real `embed()` as CRITICAL CONSTRAINTS say, and prints only counts. Each document is two or three plain paragraphs stated as fact, held as constants in the harness.
3. `hostPsql(sql)`: a read helper running `docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum_it_<run> -Atc <sql>` through `hostExec`; consumer tests use it for reads only.
4. `close()`: as CRITICAL CONSTRAINTS say, then list `~/fulcrum-it`, `docker exec fulcrum-hive-pg psql -U fulcrum -Atc 'select datname from pg_database'`, `systemctl --user list-units --all --no-legend` and `systemctl --user list-unit-files --no-legend` on the host, and throw `PRIVATE_HIVE_LEFTOVER: <what remains>` when the run id still appears after one more removal pass 5 seconds later. Calling it twice is a no-op.
5. Write `harness/holo-hive.ts` after `packages/archive/tests/harness/holo-cli.ts`: `holoHive(args, { home, env, input, timeoutMs = 25 * 60_000 })` spawns `<repo root>/bin/holo hive …args` with the parent environment, `HOLO_HIVE_HOST` from the test's environment, `HOLO_HIVE_HOME=<home>`, then any `env` entries (an `undefined` value deletes the key); with the host unset and not deleted by the caller it throws `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set`; it passes `input` on stdin and returns `{ status, stdout, stderr }`, with `status` `-1` when the process never started.
6. Write `harness.test.ts` with three cases titled `HIVE-HARNESS-PRIVATE-WORLD …`. Case one opens a world, counts sources and embedded passages with `hostPsql`, reads `hive.env`, writes and starts a unit `fulcrum-hive.<run>.service` whose program is `sleep infinity` (the harness test's own occupant, so `close()` meets a live unit), calls `close()` and lists the host. Case two spawns a detached child (`bun -e` importing `./harness/private-hive.ts`, calling `openPrivateHive()`, printing `PRIVATE_HIVE_READY <run>` and waiting), reads the run id, sends SIGINT to the child's process group, waits for it to exit, and lists the host. Case three spawns a child with `HOLO_HIVE_HOST` removed and reads its failure and the host listing.
7. Run the test and the lint, typecheck and boundaries gates, and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **hive_host_ready** (cli): The host named by `HOLO_HIVE_HOST` after HIVE-002's preparation: the `fulcrum-hive-pg` container (Postgres 18 + pgvector) answers on `127.0.0.1:5433`; the host's keyed router, on the port its fleet document `~/.fleet/config.json` names, serves its `embed` role; `~/fulcrum-it` holds no directory for this run.
  - 0 `fulcrum_it_<run>` databases
  - 0 user units whose name holds the run id

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Each test gets a private, seeded hive world on the hive's host, and nothing of it survives the test [PRIMARY]

**GIVEN** the host named by `HOLO_HIVE_HOST` after HIVE-002's preparation, with `fulcrum-hive-pg` answering on `127.0.0.1:5433`, the host's keyed router serving its `embed` role, and no `~/fulcrum-it/<run>` (`hive_host_ready`)  
**WHEN** a test calls `openPrivateHive()`, starts a real systemd user unit under the world's name, and calls `close()`; in a second case a child process that opened a world is sent SIGINT to its process group; in a third a child with `HOLO_HIVE_HOST` unset calls `openPrivateHive()`  
**THEN** the private database holds `3` sources and at least `3` embedded passages, `hive.env` names `fulcrum_it_<run>` and `http://127.0.0.1:9/mcp`; after `close()` or the SIGINT no `<run>` directory, `fulcrum_it_<run>` database, `fulcrum-hive.<run>.service` unit file, loaded unit or process remains; with the host unset the call fails with `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set` and nothing is created on the host

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/harness.test.ts` |
| Test function | `HIVE-HARNESS-PRIVATE-WORLD` |
| Tier | `integration` |
| Verification service | the real host named by `HOLO_HIVE_HOST`, reached through Herdr (`hc exec --on <host>`, `hc file --on <host>`): its `fulcrum-hive-pg` Postgres 18 + pgvector container on `127.0.0.1:5433`, the host account's systemd user manager, a real release tree shipped by `scripts/hive-release.sh`, and real embeddings through the host's keyed router |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` |
| Positive example | `openPrivateHive()` returns a home `~/fulcrum-it/<run>` whose database holds 3 `sources`; after `close()` the host holds no `fulcrum_it_<run>` database, no `<run>` directory and no `fulcrum-hive.<run>.service` unit |
| RED input | today the import of `./harness/private-hive.ts` fails: the module does not exist |

SCENARIO_SUMMARY: The real harness builds a world on the host named by `HOLO_HIVE_HOST` through Herdr, the seeded rows are counted there, and the host is listed again after `close()` with a live unit, after a SIGINT to a child that opened a world, and after a child with the host unset.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- After `close()`, `hc exec --on "$HOLO_HIVE_HOST" -- sh -c 'ls ~/fulcrum-it'` lists no directory for the run and the container's `pg_database` lists no `fulcrum_it_<run>`.
- After `close()`, `hc exec --on "$HOLO_HIVE_HOST" -- systemctl --user list-unit-files --no-legend` lists no unit holding the run id.
- Killing the test process group with SIGINT mid-run still leaves no run directory, database or unit.
- `grep -n -i 'insert into' packages/platform/tests/integration/hive/harness/*.ts` finds nothing.
- `holo-hive.ts` imports only `node:` modules.
- No harness file holds a machine name that `hc machine ls` lists.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | The private database holds 3 sources after `openPrivateHive()` returns. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | `hostPsql('select count(*) from sources')` prints `3` |
| TC-2 | At least 3 passages in the private database have a non-null embedding after `openPrivateHive()` returns. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | `select count(*) from passages where embedding is not null` prints `3` or more |
| TC-3 | The private `hive.env` names database `fulcrum_it_<run>` when `openPrivateHive()` returns. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | `hc file read --on "$HOLO_HIVE_HOST" fulcrum-it/r0a1b2c3d4e5f/hive.env` shows a `DATABASE_URL` ending `/fulcrum_it_r0a1b2c3d4e5f` |
| TC-4 | No `fulcrum_it_<run>` database remains on the host when the process group that opened it receives SIGINT. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | after the SIGINT, the container's `pg_database` lists no `fulcrum_it_<run>` for the child's run id |
| TC-5 | No unit matching the run id is listed by the host's user manager after `close()` stops a running `fulcrum-hive.<run>.service`. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | `systemctl --user list-unit-files --no-legend 'fulcrum-hive.r0a1b2c3d4e5f*'` prints nothing after `close()` |
| TC-6 | `openPrivateHive()` rejects with `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set` when `HOLO_HIVE_HOST` is unset. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | the child's stderr holds `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set` and it exits 1 |

## READING LIST (canonical pattern first)

- `packages/archive/tests/harness/holo-cli.ts` :43-135 - the sibling harness: spawning the real `bin/holo` with an env map (an `undefined` value deletes a key) and returning status, stdout and stderr
- `packages/platform/src/etl/corpus-write.ts` :64-215 - writeDocumentCorpus writes sources and passages with NULL embeddings
- `packages/platform/src/inference/embed-run.ts` :88-175 - embedRun fills NULL embeddings and takes an injectable embedFn
- `packages/platform/src/inference/embed.ts` :25-35, 88-128 - EmbedOptions carries ResolveModelOptions (skipHealth, endpointOverride, manifest) and the apiKey
- `packages/platform/src/inference/resolve-model.ts` :25-45, 137-172 - the manifest and endpoint overrides, and the unkeyed health probe that a keyed router answers 401
- `packages/platform/src/fleet/manifest.ts` :40-108 - getFleetManifest, whose `embed` role names the model group `qwen3-embedding` the seeding replaces with `embed`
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
- **provide**: `packages/platform/tests/integration/hive/harness/private-hive.ts`: `openPrivateHive(opts?)` returning `{ runId, home, unit, databaseName, hostExec, hostPsql, close }` for a private home `~/fulcrum-it/<run>` on the host named by `HOLO_HIVE_HOST`, a database `fulcrum_it_<run>` in `fulcrum-hive-pg` built by the survivor migrations, the reserved unit name `fulcrum-hive.<run>.service`, a `hive.env` naming that database and `http://127.0.0.1:9/mcp`, and three embedded sources; `close()` leaves nothing behind on every terminal path
- **provide**: `packages/platform/tests/integration/hive/harness/holo-hive.ts`: `holoHive(args, { home, env?, input?, timeoutMs? })` running the real `bin/holo hive …` as a subprocess with the test's own `HOLO_HIVE_HOST` and `HOLO_HIVE_HOME=<home>`, returning `{ status, stdout, stderr }`; an `env` entry set to `undefined` removes that key, so a test can run a verb with the host unset
- **provide**: the named failure `PRIVATE_HIVE_UNAVAILABLE`, naming what is missing (the unset `HOLO_HIVE_HOST`, an unanswering host, an unready database, a failed provisioning step), thrown instead of a skip
- **consume**: the survivor migrations and the runner's hive branch (HIVE-001)
- **consume**: `scripts/hive-host-prepare.sh --worktree`, which fills the host's offline pnpm store for that worktree's lockfile, `scripts/hive-release.sh --id --worktree` with `HOLO_HIVE_HOME`, which installs from that store only, the `fulcrum-hive-pg` container on `127.0.0.1:5433`, and the host's keyed router with its fleet document and `router.env` (HIVE-002)
- **consume**: the reusable ingestion path `writeDocumentCorpus` and `embedRun` with the real `embed()` client, run on the host from the shipped tree
- **consume**: Herdr's `hc exec --on <host>` and `hc file write --on <host>` on the machine that runs the test
- **boundary_contract**: a test never touches the production home `~/fulcrum`, the database `fulcrum`, the unit `fulcrum-hive.service`, the host's router, the `fulcrum-hive-pg` container's settings, or the host's pnpm store
- **boundary_contract**: nothing of a private world survives the test: no home, no database, no unit, also after SIGINT or a thrown assertion
- **boundary_contract**: `holoHive` imports no product module; it only spawns `bin/holo`
- **boundary_contract**: no machine name appears in the harness: the host comes only from `HOLO_HIVE_HOST`
- **boundary_contract**: the harness's fixture seeding is not the hive: it uses today's device-mode client against the host router's `embed` role and needs none of HIVE-005's role routing

## DESIGN / CODE PATTERN

**References**

- packages/archive/tests/harness/holo-cli.ts (spawn pattern)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Inference host)
- HIVE-001 and HIVE-002 task files (migrations, release script, the `fulcrum-hive-pg` container, the host router)

**Interaction notes**

- ORDER: hostExec, openPrivateHive without seeding, close with its read-back, seeding, holoHive, then the three cases.
- RED input, for the record (TDD_MODE skipped): today the import of `./harness/private-hive.ts` fails because the module does not exist.
- Seeding passes `skipHealth: true` because the device client's health probe sends no key and the keyed router answers it `401` (risk 26), and a manifest whose `embed` role names the router's `embed` group because the host's router serves only its three role groups (gate step 1). The embedding call itself is real, keyed, and served by the router's pool.
- Seeding writes `inference_telemetry` rows under `embedRun`'s own random run ids. No hive run id is used, so the flows that read one run's rows never see them.
- Consumers start a world with `holoHive(['start'], { home })` (HIVE-008) when their fixture is a running hive; `openPrivateHive()` itself never starts a unit. The unit name it reserves, `fulcrum-hive.<run>.service`, is the one HIVE-008's `start` installs for `~/fulcrum-it/<run>`.
- `hc exec` ends what it started when a call times out; a unit started with `systemctl --user` belongs to the user manager and outlives the call, which is why `close()` stops units by name.
- The store preparation is the harness's only step that fetches from the network, and it runs before anything is traced. A SIGINT during it can leave the shared store partly filled; HIVE-002's script is idempotent and completes it on the next run, and `close()` never touches the store, so the world's own leftover check is unchanged.

**Pattern:**

```ts
// harness/private-hive.ts — the seeding call, run on the hive's host from the shipped tree
const base = getFleetManifest();
const manifest = { ...base, roles: { ...base.roles, embed: { ...base.roles.embed, litellmModelId: 'embed' } } };
await writeDocumentCorpus(sql, { id: 'fixture-fts5-bm25', title: 'SQLite FTS5 bm25 ranking', content: FTS5_NOTE, created_at_ms: T0 });
// …the HNSW and D1 notes the same way
const { processed, remainingNull } = await embedRun({
  databaseUrl,
  embedFn: (text, mode) => embed(text, mode, { skipHealth: true, endpointOverride: `http://127.0.0.1:${port}`, apiKey, manifest, databaseUrl }),
});
if (remainingNull !== 0) throw new Error(`PRIVATE_HIVE_UNAVAILABLE: ${remainingNull} passages not embedded`);
console.log(JSON.stringify({ processed }));
```

**Pattern source:** packages/platform/src/inference/embed-run.ts:88-91 (embedFn) and packages/archive/tests/harness/holo-cli.ts:43-135

**Anti-pattern:** SQL-inserted passages with fake vectors; a world that reuses `~/fulcrum` or the shared database; cleanup only on success; a `close()` that removes the home but leaves the unit; a harness that imports the hive's product modules; calling `holo hive stop` from `close()`; a default machine when `HOLO_HIVE_HOST` is unset; printing the key while seeding; shipping before `hive-host-prepare.sh --worktree`; removing or editing the shared pnpm store in `close()`.

## AGENT INSTRUCTIONS (TDD Flow)

TDD_MODE is skipped for this INFRA task. Write `harness.test.ts` first and keep its first failing run (the module does not exist) under `.tmp/HIVE-004/`. Build `hostExec`, the world and `close()` before seeding, and prove `close()` on a world with no seeding before adding it. Every run creates and removes real objects on the host named by `HOLO_HIVE_HOST`; after each run, list `~/fulcrum-it`, the container's databases and the user manager's units on the host yourself and clean any leftover by hand before the next run.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t "HIVE-HARNESS-PRIVATE-WORLD"` | exit 0: `3` sources and at least `3` embedded passages, `hive.env` names the private database and the dead archive address, nothing of the closed or interrupted world remains on the host, and an unset host fails by name | `openPrivateHive()` returns a home `~/fulcrum-it/<run>` whose database holds 3 `sources`; after `close()` the host holds no `fulcrum_it_<run>` database, no `<run>` directory and no `fulcrum-hive.<run>.service` unit |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/hive/harness/private-hive.ts packages/platform/tests/integration/hive/harness/holo-hive.ts packages/platform/tests/integration/hive/harness.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: Every hive flow test boots a real Mastra hive in a private world on the hive's host; the harness that builds and removes that world is the foundation the mastra implementer's flow tests import.

## EVIDENCE GATES

- the three test case outputs under `.tmp/HIVE-004/`
- the host listings after `close()` and after SIGINT
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- every world gets its own home, database and unit name, and none of them is the production one
- `openPrivateHive()` runs `scripts/hive-host-prepare.sh --worktree` before `scripts/hive-release.sh`, and `close()` leaves the shared pnpm store alone
- sources and embeddings come from `writeDocumentCorpus` and `embedRun` with the real `embed()`; no SQL inserts
- `close()` runs on success, failure, SIGINT and SIGTERM, stops and removes units by the run id, and verifies the host is clean
- the host comes only from `HOLO_HIVE_HOST`; unset fails by name; no machine name in the harness
- the router key is read on the host and never printed or returned
- `holo-hive.ts` spawns `bin/holo` and imports no product module
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** HIVE-001 (the survivor migrations each private database is built from), HIVE-002 (the host-prepare script and release script and fulcrum-hive-pg container and host router the harness provisions and seeds through)
- **Blocks:** DLV-001, HIVE-005, HIVE-006, HIVE-007, HIVE-008

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/INFRA-TASK-TEMPLATE.md

## NOTES

- Re-planned 2026-11-04 after the roadmap delta: the hive's host is the setting `HOLO_HIVE_HOST`, reached through Herdr; the world's supervisor is a systemd user unit; Postgres is HIVE-002's `fulcrum-hive-pg` container. The value this sprint uses is `kamino`, read only from the environment; the earlier plan's SSH to `inference1`, Homebrew paths and launchd label are gone.
- `close()` stops and removes the private unit with `systemctl --user` instead of running `holo hive stop`, because that command lands in HIVE-008, which depends on this task. The effect on the host is the same.
- Seeding passes `skipHealth` and a manifest whose `embed` role names the router's `embed` group, because the device client's unkeyed probe answers `401` and the host's router serves only its three role groups. No product file changes.
- The harness test starts a real unit under the world's name whose program is `sleep`, only so `close()` has a live unit to remove. It stands in for nothing the product does: the hive's own unit is HIVE-008's.
- Dark task, as approved: a test harness has no behaviour a person can watch; its own test proves it on the real host.
- surface_policy is null: this is an integration-tier task-local proof of the harness itself. The hive surface and cold-boot policies apply to the flow tests that import it; the harness writes no row they forbid.
- No exclusive resource: the test works only inside its own private world and never restarts or reconfigures the host's router, recreates `fulcrum-hive-pg`, or touches the hive's real unit.
- Open owner questions: none. Withdrawn permissions needed: none; every step runs inside the host account with no `sudo`.
- Follow-up to the HIVE-002 repair (2026-11-04): the release installs dependencies on the host offline only, so `openPrivateHive()` first runs `scripts/hive-host-prepare.sh --worktree <repo root>`, which fills the host's pnpm store for the worktree's lockfile. That script is HIVE-002's and is called, not edited. The store is shared host state, not part of a world, so `close()` and the leftover check do not include it.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-004", "tdd_mode": "skipped", "verification_policy": {"requires_tests": false, "requires_red_evidence": false, "requires_seeded_evidence": true}, "fixtures": {"hive_host_ready": {"description": "The host named by `HOLO_HIVE_HOST` after HIVE-002's preparation: the `fulcrum-hive-pg` container (Postgres 18 + pgvector) answers on `127.0.0.1:5433`; the host's keyed router, on the port its fleet document `~/.fleet/config.json` names, serves its `embed` role; `~/fulcrum-it` holds no directory for this run.", "seed_method": "cli", "records": ["0 `fulcrum_it_<run>` databases", "0 user units whose name holds the run id"]}}, "guardrails": {"write_allowed": ["packages/platform/tests/integration/hive/harness/private-hive.ts (NEW)", "packages/platform/tests/integration/hive/harness/holo-hive.ts (NEW)", "packages/platform/tests/integration/hive/harness.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/** - the harness changes no product code", "packages/archive/**", "packages/web/**", "scripts/** - the harness calls the release script, it does not change it"]}, "exclusive_resources": [], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-004", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "expected": "exit 0: `3` sources and at least `3` embedded passages, `hive.env` names the private database and the dead archive address, nothing of the closed or interrupted world remains on the host, and an unset host fails by name", "positive_example": "`openPrivateHive()` returns a home `~/fulcrum-it/<run>` whose database holds 3 `sources`; after `close()` the host holds no `fulcrum_it_<run>` database, no `<run>` directory and no `fulcrum-hive.<run>.service` unit"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-004", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/hive/harness/private-hive.ts packages/platform/tests/integration/hive/harness/holo-hive.ts packages/platform/tests/integration/hive/harness.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-004", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-004", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the host named by `HOLO_HIVE_HOST` after HIVE-002's preparation, with `fulcrum-hive-pg` answering on `127.0.0.1:5433`, the host's keyed router serving its `embed` role, and no `~/fulcrum-it/<run>` (`hive_host_ready`) WHEN a test calls `openPrivateHive()`, starts a real systemd user unit under the world's name, and calls `close()`; in a second case a child process that opened a world is sent SIGINT to its process group; in a third a child with `HOLO_HIVE_HOST` unset calls `openPrivateHive()` THEN the private database holds `3` sources and at least `3` embedded passages, `hive.env` names `fulcrum_it_<run>` and `http://127.0.0.1:9/mcp`; after `close()` or the SIGINT no `<run>` directory, `fulcrum_it_<run>` database, `fulcrum-hive.<run>.service` unit file, loaded unit or process remains; with the host unset the call fails with `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set` and nothing is created on the host", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/harness.test.ts", "test_function": "HIVE-HARNESS-PRIVATE-WORLD", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "`openPrivateHive()` returns a home `~/fulcrum-it/<run>` whose database holds 3 `sources`; after `close()` the host holds no `fulcrum_it_<run>` database, no `<run>` directory and no `fulcrum-hive.<run>.service` unit", "red_input": "today the import of `./harness/private-hive.ts` fails: the module does not exist", "test_tier": "integration", "verification_service": "the real host named by `HOLO_HIVE_HOST`, reached through Herdr (`hc exec --on <host>`, `hc file --on <host>`): its `fulcrum-hive-pg` Postgres 18 + pgvector container on `127.0.0.1:5433`, the host account's systemd user manager, a real release tree shipped by `scripts/hive-release.sh`, and real embeddings through the host's keyed router", "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "the real host named by `HOLO_HIVE_HOST`, reached through Herdr (`hc exec --on <host>`, `hc file --on <host>`): its `fulcrum-hive-pg` Postgres 18 + pgvector container on `127.0.0.1:5433`, the host account's systemd user manager, a real release tree shipped by `scripts/hive-release.sh`, and real embeddings through the host's keyed router", "topology": "single-node", "negative_control": {"would_fail_if": ["`close()` only runs on success, so a failed or interrupted test leaves `fulcrum_it_<run>` behind", "`close()` removes the home and the database but not the unit, so `systemctl --user list-unit-files` still lists `fulcrum-hive.<run>.service`", "sources are inserted by SQL instead of the ingestion path, so `passages.embedding` is null", "the harness points at the production home `~/fulcrum`, so `hive.env` names database `fulcrum`", "an unset `HOLO_HIVE_HOST` falls back to a fixed machine, so a world is created instead of the call failing", "`openPrivateHive()` is a stub that returns a home path without creating it, so the database is absent", "`openPrivateHive()` ships before preparing the host's store, so the release stops with `release_store_incomplete` and the database holds 0 sources"]}, "evidence": {"forms": ["stdout", "db_query"], "examples": ["`select count(*) from sources` on `fulcrum_it_<run>` printing `3`", "the host listing after `close()`: `~/fulcrum-it` with no `<run>` entry, no `fulcrum_it_<run>` in `pg_database`, and no unit matching the run id"], "required_capture": true}, "build_proof": {"range": "anything that proves each test gets a private home, database and unit name on the real host and that nothing of it survives the test, however the test ends", "examples": ["a TypeScript module driving `hc exec --on <host>`, `docker exec fulcrum-hive-pg createdb`, `scripts/hive-host-prepare.sh --worktree`, `scripts/hive-release.sh` and `systemctl --user`", "a `close()` registered for SIGINT, SIGTERM and exit that reads the host back after removing"]}, "cases": [{"start_ref": "hive_host_ready", "action": {"actor": "cli_user", "steps": ["`openPrivateHive()`", "count `sources` and embedded `passages` in its database and read its `hive.env` through Herdr", "write a unit `fulcrum-hive.<run>.service` whose program is `sleep infinity` with `hc file write`, then `systemctl --user enable --now` it and read its `MainPID`", "`close()`", "list `~/fulcrum-it`, the container's databases and the user manager's units on the host"]}, "end_state": {"must_observe": ["the private database holds `3` sources and at least `3` passages with a non-null `embedding`", "its `hive.env` names `fulcrum_it_<run>` and `http://127.0.0.1:9/mcp`", "before close the unit reads `ActiveState=active` with a non-zero `MainPID`", "after close: no `<run>` directory, no `fulcrum_it_<run>` database, no unit file or loaded unit matching the run id, and no process of that unit"], "must_not_observe": ["`hive.env` naming database `fulcrum`", "0 sources", "a `fulcrum_it_<run>` database after close", "`fulcrum-hive.<run>.service` listed by `systemctl --user list-unit-files` after close"]}}, {"start_ref": "hive_host_ready", "action": {"actor": "cli_user", "steps": ["spawn a detached child that calls `openPrivateHive()` and prints `PRIVATE_HIVE_READY <run>`", "send SIGINT to the child's process group and wait for it to exit", "list the host as above"]}, "end_state": {"must_observe": ["no `<run>` directory, no `fulcrum_it_<run>` database and no unit matching the run id remain"], "must_not_observe": ["a leftover `fulcrum_it_<run>`", "an empty host listing (0 lines read, so nothing was checked)"]}}, {"start_ref": "hive_host_ready", "action": {"actor": "cli_user", "steps": ["spawn a child with `HOLO_HIVE_HOST` removed from its environment that calls `openPrivateHive()`", "read its stderr and exit code, then list `~/fulcrum-it` on the host"]}, "end_state": {"must_observe": ["the child exits non-zero with `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set`", "`~/fulcrum-it` holds the same entries as before the child ran"], "must_not_observe": ["`PRIVATE_HIVE_READY`", "a machine name in the child's output", "an empty stderr (0 bytes), so the failure named nothing"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The private database holds 3 sources after `openPrivateHive()` returns.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "`hostPsql('select count(*) from sources')` prints `3`"}, {"id": "TC-2", "type": "test_criterion", "description": "At least 3 passages in the private database have a non-null embedding after `openPrivateHive()` returns.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "`select count(*) from passages where embedding is not null` prints `3` or more"}, {"id": "TC-3", "type": "test_criterion", "description": "The private `hive.env` names database `fulcrum_it_<run>` when `openPrivateHive()` returns.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "`hc file read --on \"$HOLO_HIVE_HOST\" fulcrum-it/r0a1b2c3d4e5f/hive.env` shows a `DATABASE_URL` ending `/fulcrum_it_r0a1b2c3d4e5f`"}, {"id": "TC-4", "type": "test_criterion", "description": "No `fulcrum_it_<run>` database remains on the host when the process group that opened it receives SIGINT.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "after the SIGINT, the container's `pg_database` lists no `fulcrum_it_<run>` for the child's run id"}, {"id": "TC-5", "type": "test_criterion", "description": "No unit matching the run id is listed by the host's user manager after `close()` stops a running `fulcrum-hive.<run>.service`.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "`systemctl --user list-unit-files --no-legend 'fulcrum-hive.r0a1b2c3d4e5f*'` prints nothing after `close()`"}, {"id": "TC-6", "type": "test_criterion", "description": "`openPrivateHive()` rejects with `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set` when `HOLO_HIVE_HOST` is unset.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t \"HIVE-HARNESS-PRIVATE-WORLD\"", "positive_example": "the child's stderr holds `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set` and it exits 1"}]}
-->

## Handoff

```json
{
  "task": "HIVE-004",
  "commit_sha": "02413a0793f971ba56edaed317e8b855602b22be",
  "done": "Built the HIVE-004 private hive world harness: `harness/private-hive.ts` gives each test a seeded, never-started hive world on the host named by `HOLO_HIVE_HOST` (its own `~/fulcrum-it/<run>` home, `fulcrum_it_<run>` database in the `fulcrum-hive-pg` Postgres 18 + pgvector container, and reserved `fulcrum-hive.<run>.service` unit name) and `close()` removes all of it idempotently on success, failure, SIGINT and SIGTERM, then reads the host back and throws `PRIVATE_HIVE_LEFTOVER` if anything remains; `harness/holo-hive.ts` spawns the real `bin/holo hive …` as a subprocess with `HOLO_HIVE_HOME` and the test's own host, imports only `node:` modules, and deletes `HOLO_HIVE_HOST` when a caller passes `undefined` so a verb can run with no host; `harness.test.ts` runs three `HIVE-HARNESS-PRIVATE-WORLD` cases against the real host and fails closed when `PLATFORM_IT` is not `1` or the host is unset. Verified end-to-end on `kamino`: case one reported 3 sources, 3 passages and 3 embedded, `hive.env` naming `fulcrum_it_rbe06dc4b6965` and `http://127.0.0.1:9/mcp`, a real unit `active` before `close()` and absent after; case two SIGINT to the child's process group left no directory, database or unit; case three with no host exited 1 with `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set` and created nothing. All four gates exit 0 (integration 3/3 in 273 s, biome 0 fixes, typecheck, fallow boundaries).",
  "deviations": [],
  "concerns": [
    "`close()` registers its cleanup for SIGINT/SIGTERM/exit and `removeWorld` shells out to `systemctl --user` and `docker exec`; on a host where the user manager is not lingering-enabled the unit removal path would fall back to `systemctl --user stop`, so a future host change could surface as a `PRIVATE_HIVE_LEFTOVER` rather than a silent leak.",
    "The seeding script reads the router port and key variable name from `~/.fleet/config.json` and the key from `~/.config/fleet/router.env` on the host; a fleet document rename or a moved key variable would fail the seeding with `PRIVATE_HIVE_UNAVAILABLE`, not a partial seed."
  ],
  "findings": [
    "The prior RED receipt was captured against base commit e4eb74249c29ac373bcbe2f88cedf8d58982a90d with only `harness.test.ts` present; the module `./harness/private-hive` did not exist, matching the task's stated RED input.",
    "The host's `~/fulcrum-it` already contained an unrelated pre-existing directory `hivemw3750tnbqcn`; the leftover check matches on the run id only, so that directory neither blocks nor is disturbed by a run.",
    "`hc exec` without `-i` does not forward stdin to `bash -s`, so every host script call in the harness passes `-i`; the first host-observation attempt in this cycle produced empty output until the flag was added."
  ],
  "scope_impact": [],
  "feedback": [
    "The task's EVIDENCE GATES section asks for the three test case outputs under `.tmp/HIVE-004/`, but the sprint protocol sends evidence to the run's evidence root and `.tmp/` is never committed; naming both locations would avoid splitting the proof.",
    "The task's WRITE-ALLOWED list names the three new files but not the new directory `packages/platform/tests/integration/hive/harness/`; creating a directory is unavoidable for a NEW file, so it may be worth noting that directories are implied."
  ]
}
```
