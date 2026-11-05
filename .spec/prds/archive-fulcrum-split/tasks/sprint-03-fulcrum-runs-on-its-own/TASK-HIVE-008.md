# HIVE-008 — `holo hive start` and `holo hive stop` act on the hive's launch job on its host, and a stop holds through a reboot

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: D
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Assignee: mastra-implementer
> Priority: P0
> Repo: holocron
> Repo Root: /Users/justinrich/Projects/holocron

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** No launch job runs a hive on `inference1`, so nothing restarts it after a crash or a reboot, and nothing lets the operator stop it so that it stays stopped. `holo hive start` and `holo hive stop` answer `unknown command: hive`.

**Why it matters.** UC-HIVE-01 AC-3 and Planning defaults § Supervision: the hive starts at boot and after a crash, a person never starts it after a reboot, and `holo hive stop` holds through a crash or reboot until `holo hive start`, all without touching the archive. Gate steps 23, 26 and 27 bind FLOW-HIVE01-lifecycle-independent; steps 30 to 39 reboot and cut off the host.

**Current.** `holocron-mastra.plist` is the shape of an existing LaunchAgent; `scripts/install-launchd.sh` 60-160 renders placeholders and boots jobs out and in in the gui domain. HIVE-007's dispatcher loads `hive-lifecycle.ts` by name; HIVE-010 provides the role check; FLEET-001 runs the router under `com.justinrich.fleet-router`.

**Desired.** A per-home LaunchAgent with RunAtLoad and KeepAlive, a `start` that migrates, checks the router and enables the job, and a `stop` that disables and boots out the hive's own job only, so the router keeps running and a stop holds through a reboot.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Render the plist per home: label `fulcrum-hive` for `~/fulcrum` and `fulcrum-hive.<name>` for `~/fulcrum-it/<name>`, RunAtLoad, KeepAlive, an absolute PATH of `/opt/homebrew/bin` and `~/.bun/bin`, running `<home>/current/packages/platform/src/hive/main.ts` with `HOLO_HIVE_HOME`.
- MUST: Make `start` apply pending survivor migrations to the home's database, run `checkHiveRoles()`, then install the plist and `launchctl enable` and `bootstrap` it, and exit 0 only after a hive pid is read, printing `started hive on <host> (pid <pid>, version <version>)`. A router refusal passes its UPPER_SNAKE code through with the suffix ` The hive was not started.` and loads nothing.
- MUST: Make `stop` run `launchctl disable` then `bootout` on the hive's own label only, printing `stopped hive on <host>; it stays stopped through a reboot until holo hive start`; already stopped prints `hive already stopped on <host>; nothing changed` and exits 0.
- MUST: Make a second `start` on a running hive print `hive already running on <host> (pid <pid>, version <version>); nothing changed` and exit 0; a `down` hive gets a `kickstart` and a wait for its pid, and no pid within 15 s answers `hive_not_running`, exit 1.
- NEVER: Touch the router's job `com.justinrich.fleet-router` or any label but the home's own.
- NEVER: Call the archive, need an archive key or setting, or deploy anything from `start`, `stop` or the release script.
- NEVER: Remove the plist on `stop`: a stopped hive is a disabled job, so a reboot does not start it and `start` re-enables it.
- NEVER: Reboot or cut off `inference1` outside the owner's window or by a method the owner has not approved.
- STRICTLY: Run the flow case's operator-side commands inside a `sandbox-exec` profile that allows outbound TCP only to port 22, and the host side inside one that allows only loopback.
- STRICTLY: Name the cases `FLOW-HIVE01-lifecycle-independent`, `HIVE-STOP-HOLDS-REBOOT`, `HIVE-REBOOT-BRINGS-BACK`, `HIVE-CRASH-RESTART`, `HIVE-START-REFUSES-ROUTER` and `HIVE-HOST-UNREACHABLE` at the start of their `it()` titles, and fail closed when `PLATFORM_IT` is not `1`; never skip.

## SPECIFICATION

**Objective:** Let the operator start and stop the hive on its host through its own launch job, so a crash or a reboot brings a running hive back and a stopped hive stays stopped, without touching the archive.

**Success state:** `FLOW-HIVE01-lifecycle-independent` passes: inside the SSH-only sandbox, stop, release `<run>-b` and start all exit 0, status reads `"version": "<run>-b"`, and the waiting `deliveryId` is unchanged. The five task-local cases pass: a stop holds through a real reboot while the router comes back; a running hive comes back by itself after a reboot; `kill -9` brings a new pid within 15 s and a stopped hive stays down; start refuses a dead router port and the rogueone proxy by name; a cut-off host answers `host_unreachable` with no counts, and the real count returns with the host.

## IMPLEMENTATION STEPS

1. Write `packages/platform/deploy/launchd/fulcrum-hive.plist` from `holocron-mastra.plist`: `@LABEL@`, `@HOME@`, `@HIVE_HOME@` placeholders, ProgramArguments `@HOME@/.bun/bin/bun @HIVE_HOME@/current/packages/platform/src/hive/main.ts`, EnvironmentVariables `HOLO_HIVE_HOME=@HIVE_HOME@` and the absolute PATH, RunAtLoad, KeepAlive, ThrottleInterval 5, logs under `@HOME@/Library/Logs/fulcrum/`.
2. Write `packages/platform/src/cli/commands/hive-lifecycle.ts` (the host side of `start` and `stop`, loaded by HIVE-007's dispatcher): `start` reads `<home>/hive.env`, runs `<home>/current/bin/holo db:migrate --json` with the hive migrations directory, calls `checkHiveRoles()` (the first missing role in the order divergent, convergent, embed is named), renders the plist into `~/Library/LaunchAgents/<label>.plist`, runs `launchctl enable gui/<uid>/<label>` and `launchctl bootstrap gui/<uid> <plist>`, and polls `launchctl print` for a pid for 15 s; `stop` runs `launchctl disable` and `launchctl bootout`. With `--json` both print `{"host","state","pid","version"}` with status's meanings.
3. Write `packages/platform/tests/integration/hive/lifecycle.test.ts` with the six cases on worlds from `openPrivateHive()`: `running_private_hive` (started from release `<run>-a`, one run finished through `holoHive(['run', …])`), `stopped_private_hive` (never started) and `two_waiting_private_hive` (two finished runs). The reboot cases run `sudo -n /sbin/shutdown -r now` on the host under the owner-approved rule and compare `kern.boottime`; the cut-off case uses the owner-approved method with a timed restore.
4. Inside the owner's window, run the reboot and cut-off cases once each, keep their output, and run the lint, typecheck and boundaries gates.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **running_private_hive** (cli): A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit. The hive was started with `holo hive start` from release `<run>-a` and has 1 run finished with `holo hive run`, waiting.
  - 3 rows in `sources`
  - at least 3 embedded rows in `passages`
  - 1 row in `hive_delivery_outbox` with status `waiting`
  - 1 running hive `pid` under `fulcrum-hive.<run>`
- **stopped_private_hive** (cli): A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit. The hive was never started: no `fulcrum-hive.<run>` label is installed or loaded.
  - 3 rows in `sources`
  - at least 3 embedded rows in `passages`
  - 0 rows in `hive_runs`
  - 0 rows in `hive_delivery_outbox`
  - no `documents`, `etl_stage` or `convex_id_map` table
- **two_waiting_private_hive** (cli): A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit. The hive was started with `holo hive start` and ran 2 topics to `finished` with `holo hive run`.
  - 3 rows in `sources`
  - at least 3 embedded rows in `passages`
  - 2 rows in `hive_delivery_outbox` with status `waiting`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Stop, update and start act only on the hive's host, and the waiting delivery stays [PRIMARY]

**GIVEN** a private hive on `inference1` started from release `<run>-a` with one finished run waiting (`running_private_hive`)  
**WHEN** inside the SSH-only sandbox the operator runs `holo hive stop`, `scripts/hive-release.sh --id <run>-b`, and `holo hive start`, reading status and deliveries before and after  
**THEN** stop reads `stopped` with `router.state` `ready`, the release prints `released <run>-b to inference1` and nothing starts, start reads `idle` with `"version": "<run>-b"`, the same `deliveryId` waits, and the sandbox refused nothing

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-HIVE01-lifecycle-independent` |
| Test file | `packages/platform/tests/integration/hive/lifecycle.test.ts` |
| Test function | `FLOW-HIVE01-lifecycle-independent` |
| Tier | `e2e` |
| Verification service | real launchd on `inference1` (a private `fulcrum-hive.<run>` LaunchAgent), real release trees shipped by `scripts/hive-release.sh`, the real `bin/holo hive` on the operator Mac run inside a `sandbox-exec` profile that permits outbound TCP only to port 22, and the host side inside a profile that permits only loopback |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "FLOW-HIVE01-lifecycle-independent"` |
| Positive example | inside the SSH-only sandbox, `holo hive stop`, `scripts/hive-release.sh --id <run>-b` and `holo hive start` all exit 0; status then reads `"state":"idle"` and `"version":"<run>-b"`, and the waiting `deliveryId` is unchanged |
| RED input | today `holo hive stop` and `holo hive start` answer `unknown command: hive`, and no hive launch job exists |

SCENARIO_SUMMARY: The real CLI and release script, confined to SSH on the Mac and loopback on the host, stop, update and start a real hive while its waiting delivery is read before and after.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-2 — A stopped hive stays stopped through a reboot while the router comes back

**GIVEN** a running private hive (`running_private_hive`)  
**WHEN** `holo hive stop` runs, `inference1` reboots, and status, `pgrep` and the keyed `/model/info` are read, then `holo hive start` runs  
**THEN** `kern.boottime` is newer; after the reboot status reads `stopped` with `router.state` `ready` and the three roles `true`, `pgrep` counts `0`; `start` alone brings `idle` with a numeric pid

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/lifecycle.test.ts` |
| Test function | `HIVE-STOP-HOLDS-REBOOT` |
| Tier | `e2e` |
| Verification service | real `inference1` rebooted for real (`sudo -n /sbin/shutdown -r now` under the owner-approved rule) inside the owner's window, its real launchd jobs for the router (`com.justinrich.fleet-router`) and the hive, read from the operator Mac with the real `bin/holo hive` |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-STOP-HOLDS-REBOOT"` |
| Positive example | after `holo hive stop` and a reboot, `kern.boottime` is newer, `router.state` is `ready`, status reads `"state": "stopped"`; `holo hive start` alone then reads `"state": "idle"` |
| RED input | today no hive launch job exists and `holo hive stop` is `unknown command: hive` |

SCENARIO_SUMMARY: A real reboot of `inference1` with the hive stopped, read back through the real CLI.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-3 — A running hive comes back by itself after a reboot, with its waiting delivery

**GIVEN** a running private hive with one waiting delivery (`running_private_hive`)  
**WHEN** `inference1` reboots and nobody issues a hive command; status is polled every 5 s for 5 minutes, then deliveries  
**THEN** status reaches `idle` with a new pid and `router.state` `ready`, never `stopped`, and the same `deliveryId` waits

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/lifecycle.test.ts` |
| Test function | `HIVE-REBOOT-BRINGS-BACK` |
| Tier | `e2e` |
| Verification service | real `inference1` rebooted for real (`sudo -n /sbin/shutdown -r now` under the owner-approved rule) inside the owner's window, its real launchd jobs for the router (`com.justinrich.fleet-router`) and the hive, read from the operator Mac with the real `bin/holo hive` |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-REBOOT-BRINGS-BACK"` |
| Positive example | with the hive running and nobody touching the host after a reboot, status reaches `"state": "idle"` within 5 minutes with a new `pid` and the waiting `deliveryId` unchanged |
| RED input | today nothing restarts a hive after a reboot of `inference1` |

SCENARIO_SUMMARY: A real reboot with the hive running and nobody touching the host afterwards.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-4 — launchd restarts a crashed hive and never a stopped one

**GIVEN** a running private hive (`running_private_hive`)  
**WHEN** the hive pid is killed with `kill -9`, status is polled for 15 s, then `holo hive stop` runs and is run again  
**THEN** a new pid reads `idle` within 15 s and never `stopped` in between; after stop the hive stays `stopped` for 15 s; the second stop prints `hive already stopped on inference1; nothing changed` and exits 0

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/lifecycle.test.ts` |
| Test function | `HIVE-CRASH-RESTART` |
| Tier | `e2e` |
| Verification service | real launchd on `inference1` with the private hive's LaunchAgent, read from the operator Mac with the real `bin/holo hive` |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-CRASH-RESTART"` |
| Positive example | `kill -9 <pid>` on the host is followed within 15 seconds by `"state": "idle"` with a new `pid`, reading `down` and never `stopped` in between; after `holo hive stop` nothing restarts, and a second stop prints `hive already stopped on inference1; nothing changed` and exits 0 |
| RED input | today no hive launch job exists, so a killed hive stays dead |

SCENARIO_SUMMARY: A real `kill -9` and real launchd supervision, then a stop that holds against KeepAlive.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-5 — Start refuses by name when the router is not running or is not the fleet's

**GIVEN** a never-started private hive (`stopped_private_hive`)  
**WHEN** `holo hive start` runs with the home's fleet document copy pointing at port 4598, then at 4545  
**THEN** 4598 exits `1` with `FULCRUM_ROUTER_NOT_RUNNING`, `inference1` and `The hive was not started`; 4545 exits `1` with `FULCRUM_ROUTER_NOT_FLEET`; 0 labels are loaded and no output names a port or `rogueone`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/lifecycle.test.ts` |
| Test function | `HIVE-START-REFUSES-ROUTER` |
| Tier | `e2e` |
| Verification service | real `inference1`: the real hive start path against a port nothing listens on and against the real `rogueone.local-loop-fleet-proxy` on 4545, with real launchd |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-START-REFUSES-ROUTER"` |
| Positive example | with the private home's router port pointed at 4598, `holo hive start` exits 1 with `FULCRUM_ROUTER_NOT_RUNNING`, `inference1` and `The hive was not started`, and the label stays unloaded; at 4545 the answer is `FULCRUM_ROUTER_NOT_FLEET` |
| RED input | today `holo hive start` prints `unknown command: hive` and exits 2 |

SCENARIO_SUMMARY: The real start path meets a dead port and the real rogueone proxy and loads nothing.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-6 — A silent host is named, the commands fail, and no counts are shown

**GIVEN** a private hive with two finished runs waiting (`two_waiting_private_hive`)  
**WHEN** `inference1` is cut off from the Mac for 180 s by the owner-approved method, status and deliveries run, and deliveries runs again after the host is back  
**THEN** while cut off both exit `3` within 20 s with exactly `{"error":"host_unreachable","host":"inference1"}` and the sentence `inference1 did not answer over SSH within 20 s, so no counts are shown`; after the restore deliveries reads `"waiting": 2`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/lifecycle.test.ts` |
| Test function | `HIVE-HOST-UNREACHABLE` |
| Tier | `e2e` |
| Verification service | real `bin/holo hive` on the operator Mac over real SSH to `inference1`, with a private hive holding 2 finished runs; the cut-off is a real loss of the tailnet path to `inference1` inside the owner's window, by the owner-approved method |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-HOST-UNREACHABLE"` |
| Positive example | with `inference1` cut off for 3 minutes, `status --json` and `deliveries --json` each exit 3 within 20 seconds with exactly `{"error":"host_unreachable","host":"inference1"}` and no count; once it is back, deliveries prints `"waiting": 2` |
| RED input | today `HOLO_HIVE_HOST=inference1 bin/holo hive deliveries --json` prints `unknown command: hive`; nothing names an unreachable host |

SCENARIO_SUMMARY: A real loss of the tailnet path to the host, read through the real CLI before and after.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | `holo hive status --json` reads `"version": "<run>-b"` after stop, release and start run inside the SSH-only sandbox. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "FLOW-HIVE01-lifecycle-independent"` | status after start shows `"state": "idle"` and `"version": "r0a1b2c3d4e5f-b"` |
| TC-2 | The waiting `deliveryId` read after start equals the one read before stop. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "FLOW-HIVE01-lifecycle-independent"` | both deliveries reads name the same 36-character `deliveryId` |
| TC-3 | Status reads `stopped` after a reboot that followed `holo hive stop`. | AC-2 | boundary | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-STOP-HOLDS-REBOOT"` | `"state": "stopped"`, `"pid": null` and `router.state` `ready` with a newer `kern.boottime` |
| TC-4 | A killed hive shows a new pid with `"state": "idle"` within 15 seconds. | AC-4 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-CRASH-RESTART"` | pid `4412` before `kill -9`, pid `4530` read at 6 s |
| TC-5 | `holo hive start` exits 1 with `FULCRUM_ROUTER_NOT_FLEET` when the router port is the rogueone proxy's 4545. | AC-5 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-START-REFUSES-ROUTER"` | stderr ends `The hive was not started.` and 0 `fulcrum-hive.<run>` labels are loaded |
| TC-6 | `holo hive deliveries --json` exits 3 with `host_unreachable` and no counts while the host is cut off. | AC-6 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-HOST-UNREACHABLE"` | stdout exactly `{"error":"host_unreachable","host":"inference1"}` within 20 s |

## READING LIST (canonical pattern first)

- `packages/platform/deploy/launchd/holocron-mastra.plist` :1-50 - an existing LaunchAgent shape; the hive's plist adds RunAtLoad, KeepAlive and an absolute Homebrew PATH
- `scripts/install-launchd.sh` :60-160 - bootout/bootstrap in the gui domain
- `packages/platform/src/cli/holo.ts` :1607-1622 - where the `hive` group is handed off
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :64-70 - Supervision: a stop holds through a crash or reboot until start
- `.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md` :90-94 - T-HIVE-003 and T-HIVE-021
- `.spec/scenarios/UC-HIVE-01/FLOW-HIVE01-lifecycle-independent.scenario.md` :1-15 - the locked flow

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/cli/commands/hive-lifecycle.ts (NEW)
- packages/platform/deploy/launchd/fulcrum-hive.plist (NEW)
- packages/platform/tests/integration/hive/lifecycle.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/cli/commands/hive.ts - HIVE-007's table is not edited
- packages/platform/src/hive/** - the process and router module belong to other tasks
- scripts/** - the release script is HIVE-002's
- packages/archive/**
- packages/web/**

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- `reboot:inference1`
- `network-cut:inference1`
- `fleet-load:inference1`

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **provide**: `packages/platform/deploy/launchd/fulcrum-hive.plist`: template rendered per home (label `fulcrum-hive` for `~/fulcrum`, `fulcrum-hive.<name>` otherwise), RunAtLoad, KeepAlive, absolute `/opt/homebrew/bin` and `~/.bun/bin` PATH, running `<home>/current/packages/platform/src/hive/main.ts` with `HOLO_HIVE_HOME`
- **provide**: host side of `holo hive start` (`hive-lifecycle.ts`): apply pending survivor migrations to the home's database, `checkHiveRoles()`, render and install the plist, `launchctl enable` then `bootstrap`, and exit 0 only after a hive pid is read, printing `started hive on <host> (pid <pid>, version <version>)`; already up: `hive already running on <host> (pid <pid>, version <version>); nothing changed` (exit 0); state `down`: kicks the job and waits for a pid; no pid within 15 s: `hive_not_running` (exit 1); a router refusal passes its UPPER_SNAKE code through with the suffix ` The hive was not started.` and names the first missing role in the order divergent, convergent, embed
- **provide**: host side of `holo hive stop`: `launchctl disable` then `bootout` of the hive's own label only, printing `stopped hive on <host>; it stays stopped through a reboot until holo hive start`; already stopped: `hive already stopped on <host>; nothing changed` (exit 0); the router's job `com.justinrich.fleet-router` is never touched
- **provide**: with `--json`, start and stop print `{"host","state","pid","version"}` with status's meanings
- **consume**: the `holo hive` dispatcher, transport and failure table (HIVE-007)
- **consume**: `checkHiveRoles()` (HIVE-010)
- **consume**: `holo hive run` and `commitFinishedRun`, through which every fixture's waiting delivery is made (HIVE-006)
- **consume**: `scripts/hive-release.sh` and the home layout (HIVE-002)
- **consume**: the router's boot-time launch job `com.justinrich.fleet-router` (FLEET-001, models repo): the reboot proofs read the router back after each reboot
- **boundary_contract**: start, stop and update need no archive deploy, setting or key
- **boundary_contract**: only one hive label per home is ever loaded

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Supervision; An unreachable host)
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md (T-HIVE-003, T-HIVE-021)
- packages/platform/deploy/launchd/holocron-mastra.plist
- HIVE-007 task file (the failure table)

**Interaction notes**

- ORDER: the plist, `start` and `stop`, the crash and refusal cases (no reboot), then the flow case, then the reboot and cut-off cases inside the owner's window.
- RED: before the task, `holo hive start` answers `unknown command: hive` and no hive launch job exists. Save it under `.tmp/HIVE-008/cycle-1/red/`.
- `stopped` means the job is disabled or was never installed; `down` means it is enabled with no process. The crash case relies on that difference.
- LaunchAgents start only after the user logs in: the reboot cases assume `inference1` keeps automatic login and FileVault off, as read on 2026-11-04.
- Without the owner's sudo rule the two reboot cases cannot run by machine; the restart is then seen only in the human gate and those two ACs are reported not yet proven.

**Pattern:**

```bash
# hive-lifecycle.ts host side, as shell — stop holds because the job is disabled, not removed
launchctl disable "gui/$(id -u)/$LABEL"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
echo "stopped hive on $HOST; it stays stopped through a reboot until holo hive start"
# start: migrate, checkHiveRoles(), then
launchctl enable "gui/$(id -u)/$LABEL"
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/$LABEL.plist"
```

**Pattern source:** scripts/install-launchd.sh:60-160 (gui-domain bootout and bootstrap)

**Anti-pattern:** `stop` that only kills the process (KeepAlive restarts it); `stop` that removes the plist; booting out the router's job; `start` that enables before the role check; a reboot by a method the owner did not approve.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing case FIRST and capture RED under `.tmp/HIVE-008/cycle-1/red/`, then implement until GREEN. Run the crash, refusal and flow cases first; they change only the private world. Run the reboot and cut-off cases only inside the owner's window, by the owner's approved methods, one at a time, and check after each that the router job and the production hive are as they were.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "FLOW-HIVE01-lifecycle-independent"` | exit 0: stop, release and start exit 0, `"version": "<run>-b"`, the same `deliveryId` | inside the SSH-only sandbox, `holo hive stop`, `scripts/hive-release.sh --id <run>-b` and `holo hive start` all exit 0; status then reads `"state":"idle"` and `"version":"<run>-b"`, and the waiting `deliveryId` is unchanged |
| AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-STOP-HOLDS-REBOOT"` | exit 0: newer boot time, `stopped` and the router `ready` after the reboot, `idle` after start | after `holo hive stop` and a reboot, `kern.boottime` is newer, `router.state` is `ready`, status reads `"state": "stopped"`; `holo hive start` alone then reads `"state": "idle"` |
| AC-3 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-REBOOT-BRINGS-BACK"` | exit 0: `idle` with a new pid within 5 minutes of the reboot and the same `deliveryId` | with the hive running and nobody touching the host after a reboot, status reaches `"state": "idle"` within 5 minutes with a new `pid` and the waiting `deliveryId` unchanged |
| AC-4 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-CRASH-RESTART"` | exit 0: a new pid within 15 s, a stop that holds, and the idempotent second stop | `kill -9 <pid>` on the host is followed within 15 seconds by `"state": "idle"` with a new `pid`, reading `down` and never `stopped` in between; after `holo hive stop` nothing restarts, and a second stop prints `hive already stopped on inference1; nothing changed` and exits 0 |
| AC-5 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-START-REFUSES-ROUTER"` | exit 0: `FULCRUM_ROUTER_NOT_RUNNING` at 4598, `FULCRUM_ROUTER_NOT_FLEET` at 4545, 0 labels | with the private home's router port pointed at 4598, `holo hive start` exits 1 with `FULCRUM_ROUTER_NOT_RUNNING`, `inference1` and `The hive was not started`, and the label stays unloaded; at 4545 the answer is `FULCRUM_ROUTER_NOT_FLEET` |
| AC-6 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "HIVE-HOST-UNREACHABLE"` | exit 0: exit `3` with `host_unreachable` and no counts while cut off, `"waiting": 2` after | with `inference1` cut off for 3 minutes, `status --json` and `deliveries --json` each exit 3 within 20 seconds with exactly `{"error":"host_unreachable","host":"inference1"}` and no count; once it is back, deliveries prints `"waiting": 2` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/cli/commands/hive-lifecycle.ts packages/platform/tests/integration/hive/lifecycle.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: Starting, stopping and supervising the Mastra hive process under its own launch job on its host is the hive's lifecycle; the mastra implementer owns it.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/HIVE-008/cycle-N/`
- status and deliveries before and after each stop, start, kill, reboot and cut-off
- the `kern.boottime` values on either side of each reboot
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- `stop` disables and boots out only the home's label, and the router stays `ready`
- `start` migrates and checks the router before it enables the job, and refuses by name
- the flow's operator side runs inside the SSH-only sandbox with nothing refused
- the reboot and cut-off cases ran for real inside the owner's window, or are reported not yet proven
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** HIVE-004 (the private hive world module its test imports), HIVE-006 (the run verb and commit its fixtures make their waiting deliveries through), HIVE-007 (the dispatcher that loads `hive-lifecycle.ts` by name, and its host transport), HIVE-010 (the role check start runs before enabling the job), FLEET-001 (the router launch job its reboot proofs read back after each reboot) — CROSS-REPO
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- OPEN owner questions this task waits on: the window for interrupting the machines; the sudo rule for `/sbin/shutdown -r now`; how a test may cut `inference1` off; and whether automatic login and FileVault off stay as they are until the gate passes.
- Repair round: the reboot proof's role check requires the three roles each `true`, not equality with the router's 13-name list.
- FLEET-001 is a cross-repo need on the models repo: the reboot proofs read the router job back after each reboot.
- Fusion: this task and HIVE-003 never touch `com.justinrich.fleet-router`.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-008", "repo": "holocron", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"running_private_hive": {"description": "A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit. The hive was started with `holo hive start` from release `<run>-a` and has 1 run finished with `holo hive run`, waiting.", "seed_method": "cli", "records": ["3 rows in `sources`", "at least 3 embedded rows in `passages`", "1 row in `hive_delivery_outbox` with status `waiting`", "1 running hive `pid` under `fulcrum-hive.<run>`"]}, "stopped_private_hive": {"description": "A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit. The hive was never started: no `fulcrum-hive.<run>` label is installed or loaded.", "seed_method": "cli", "records": ["3 rows in `sources`", "at least 3 embedded rows in `passages`", "0 rows in `hive_runs`", "0 rows in `hive_delivery_outbox`", "no `documents`, `etl_stage` or `convex_id_map` table"]}, "two_waiting_private_hive": {"description": "A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit. The hive was started with `holo hive start` and ran 2 topics to `finished` with `holo hive run`.", "seed_method": "cli", "records": ["3 rows in `sources`", "at least 3 embedded rows in `passages`", "2 rows in `hive_delivery_outbox` with status `waiting`"]}}, "guardrails": {"write_allowed": ["packages/platform/src/cli/commands/hive-lifecycle.ts (NEW)", "packages/platform/deploy/launchd/fulcrum-hive.plist (NEW)", "packages/platform/tests/integration/hive/lifecycle.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/cli/commands/hive.ts - HIVE-007's table is not edited", "packages/platform/src/hive/** - the process and router module belong to other tasks", "scripts/** - the release script is HIVE-002's", "packages/archive/**", "packages/web/**"]}, "exclusive_resources": ["reboot:inference1", "network-cut:inference1", "fleet-load:inference1"], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-008", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"FLOW-HIVE01-lifecycle-independent\"", "expected": "exit 0: stop, release and start exit 0, `\"version\": \"<run>-b\"`, the same `deliveryId`", "positive_example": "inside the SSH-only sandbox, `holo hive stop`, `scripts/hive-release.sh --id <run>-b` and `holo hive start` all exit 0; status then reads `\"state\":\"idle\"` and `\"version\":\"<run>-b\"`, and the waiting `deliveryId` is unchanged"}, {"gate": "AC-2", "phase": "task", "owner_task_id": "HIVE-008", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-STOP-HOLDS-REBOOT\"", "expected": "exit 0: newer boot time, `stopped` and the router `ready` after the reboot, `idle` after start", "positive_example": "after `holo hive stop` and a reboot, `kern.boottime` is newer, `router.state` is `ready`, status reads `\"state\": \"stopped\"`; `holo hive start` alone then reads `\"state\": \"idle\"`"}, {"gate": "AC-3", "phase": "task", "owner_task_id": "HIVE-008", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-REBOOT-BRINGS-BACK\"", "expected": "exit 0: `idle` with a new pid within 5 minutes of the reboot and the same `deliveryId`", "positive_example": "with the hive running and nobody touching the host after a reboot, status reaches `\"state\": \"idle\"` within 5 minutes with a new `pid` and the waiting `deliveryId` unchanged"}, {"gate": "AC-4", "phase": "task", "owner_task_id": "HIVE-008", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-CRASH-RESTART\"", "expected": "exit 0: a new pid within 15 s, a stop that holds, and the idempotent second stop", "positive_example": "`kill -9 <pid>` on the host is followed within 15 seconds by `\"state\": \"idle\"` with a new `pid`, reading `down` and never `stopped` in between; after `holo hive stop` nothing restarts, and a second stop prints `hive already stopped on inference1; nothing changed` and exits 0"}, {"gate": "AC-5", "phase": "task", "owner_task_id": "HIVE-008", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-START-REFUSES-ROUTER\"", "expected": "exit 0: `FULCRUM_ROUTER_NOT_RUNNING` at 4598, `FULCRUM_ROUTER_NOT_FLEET` at 4545, 0 labels", "positive_example": "with the private home's router port pointed at 4598, `holo hive start` exits 1 with `FULCRUM_ROUTER_NOT_RUNNING`, `inference1` and `The hive was not started`, and the label stays unloaded; at 4545 the answer is `FULCRUM_ROUTER_NOT_FLEET`"}, {"gate": "AC-6", "phase": "task", "owner_task_id": "HIVE-008", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-HOST-UNREACHABLE\"", "expected": "exit 0: exit `3` with `host_unreachable` and no counts while cut off, `\"waiting\": 2` after", "positive_example": "with `inference1` cut off for 3 minutes, `status --json` and `deliveries --json` each exit 3 within 20 seconds with exactly `{\"error\":\"host_unreachable\",\"host\":\"inference1\"}` and no count; once it is back, deliveries prints `\"waiting\": 2`"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-008", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/cli/commands/hive-lifecycle.ts packages/platform/tests/integration/hive/lifecycle.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-008", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-008", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [{"id": "IO-FLOW-HIVE01-lifecycle-independent", "owner_task_id": "HIVE-008", "flow_ref": "FLOW-HIVE01-lifecycle-independent", "phase": "post-integration", "mandatory": true, "completion_rule": "Passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"FLOW-HIVE01-lifecycle-independent\"` exits 0 on the trunk, with stop, release and start exiting 0 inside the sandboxes and the same `deliveryId` waiting after start.", "available_after": ["holocron:HIVE-002", "holocron:HIVE-007", "holocron:HIVE-008"], "required_by": [], "recheck_on": [], "recheck_paths": ["packages/platform/src/cli/commands/hive-lifecycle.ts", "packages/platform/deploy/launchd/fulcrum-hive.plist", "scripts/hive-release.sh", "packages/platform/tests/integration/hive/lifecycle.test.ts"], "build_identity": {"kind": "interpreted-source"}, "verification_gates": [], "requirements": [], "owner_bindings": [{"owner_task_id": "HIVE-008", "flow_ref": "FLOW-HIVE01-lifecycle-independent", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"FLOW-HIVE01-lifecycle-independent\""}]}], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN a private hive on `inference1` started from release `<run>-a` with one finished run waiting (`running_private_hive`) WHEN inside the SSH-only sandbox the operator runs `holo hive stop`, `scripts/hive-release.sh --id <run>-b`, and `holo hive start`, reading status and deliveries before and after THEN stop reads `stopped` with `router.state` `ready`, the release prints `released <run>-b to inference1` and nothing starts, start reads `idle` with `\"version\": \"<run>-b\"`, the same `deliveryId` waits, and the sandbox refused nothing", "flow_ref": "FLOW-HIVE01-lifecycle-independent", "test_file": "packages/platform/tests/integration/hive/lifecycle.test.ts", "test_function": "FLOW-HIVE01-lifecycle-independent", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"FLOW-HIVE01-lifecycle-independent\"", "positive_example": "inside the SSH-only sandbox, `holo hive stop`, `scripts/hive-release.sh --id <run>-b` and `holo hive start` all exit 0; status then reads `\"state\":\"idle\"` and `\"version\":\"<run>-b\"`, and the waiting `deliveryId` is unchanged", "red_input": "today `holo hive stop` and `holo hive start` answer `unknown command: hive`, and no hive launch job exists", "test_tier": "e2e", "verification_service": "real launchd on `inference1` (a private `fulcrum-hive.<run>` LaunchAgent), real release trees shipped by `scripts/hive-release.sh`, the real `bin/holo hive` on the operator Mac run inside a `sandbox-exec` profile that permits outbound TCP only to port 22, and the host side inside a profile that permits only loopback", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real launchd on `inference1` (a private `fulcrum-hive.<run>` LaunchAgent), real release trees shipped by `scripts/hive-release.sh`, the real `bin/holo hive` on the operator Mac run inside a `sandbox-exec` profile that permits outbound TCP only to port 22, and the host side inside a profile that permits only loopback", "topology": "single-node", "negative_control": {"would_fail_if": ["`stop` only kills the process, so launchd's `KeepAlive` restarts it and status reads `idle` after stop", "`stop` boots out the router's job too, so status reads every role `false`", "`start` or the release script calls the archive (a deploy, a key check), so the sandbox refuses it and the command exits non-zero", "the update replaces the database, so the waiting `deliveryId` is gone", "`stop` is a no-op stub, so the label stays loaded and `pid` is unchanged"]}, "evidence": {"forms": ["stdout", "event_log"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves stopping, updating and starting the hive acts only on its host and leaves its waiting work intact", "examples": ["a host-side lifecycle module calling `launchctl disable`/`bootout` and `enable`/`bootstrap` on the hive's own label"]}, "cases": [{"start_ref": "running_private_hive", "action": {"actor": "cli_user", "steps": ["read status and deliveries", "inside the SSH-only sandbox: `holoHive(['stop'])`", "inside it: `scripts/hive-release.sh --id <run>-b --worktree <worktree>`", "inside it: `holoHive(['start'])`", "read status and deliveries again"]}, "end_state": {"must_observe": ["stop prints `stopped hive on inference1; it stays stopped through a reboot until holo hive start`", "after stop: `\"state\": \"stopped\"`, `\"pid\": null`, `router.state` `ready`", "the release prints `released <run>-b to inference1` and status still reads `stopped`", "start prints a line beginning `started hive on inference1 (pid `; status then reads `\"state\": \"idle\"` and `\"version\": \"<run>-b\"`", "`\"waiting\": 1` with the same `deliveryId` as before stop"], "must_not_observe": ["`\"waiting\": 0`", "`Operation not permitted` from the sandbox", "a router role reading `false`", "`\"version\":\"<run>-a\"` after start"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN a running private hive (`running_private_hive`) WHEN `holo hive stop` runs, `inference1` reboots, and status, `pgrep` and the keyed `/model/info` are read, then `holo hive start` runs THEN `kern.boottime` is newer; after the reboot status reads `stopped` with `router.state` `ready` and the three roles `true`, `pgrep` counts `0`; `start` alone brings `idle` with a numeric pid", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/lifecycle.test.ts", "test_function": "HIVE-STOP-HOLDS-REBOOT", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-STOP-HOLDS-REBOOT\"", "positive_example": "after `holo hive stop` and a reboot, `kern.boottime` is newer, `router.state` is `ready`, status reads `\"state\": \"stopped\"`; `holo hive start` alone then reads `\"state\": \"idle\"`", "red_input": "today no hive launch job exists and `holo hive stop` is `unknown command: hive`", "test_tier": "e2e", "verification_service": "real `inference1` rebooted for real (`sudo -n /sbin/shutdown -r now` under the owner-approved rule) inside the owner's window, its real launchd jobs for the router (`com.justinrich.fleet-router`) and the hive, read from the operator Mac with the real `bin/holo hive`", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real `inference1` rebooted for real (`sudo -n /sbin/shutdown -r now` under the owner-approved rule) inside the owner's window, its real launchd jobs for the router (`com.justinrich.fleet-router`) and the hive, read from the operator Mac with the real `bin/holo hive`", "topology": "single-node", "negative_control": {"would_fail_if": ["`stop` only boots the job out without `launchctl disable`, so the hive is back after the reboot", "`stop` sets nothing durable and `stopped` means only no process, so a hive still booting reads `stopped` (the `down` state is what separates them)", "`stop` is a no-op stub, so the label is unchanged and runs after the reboot"]}, "evidence": {"forms": ["stdout", "event_log"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves a stopped hive stays stopped through a reboot while the router comes back, and that `holo hive start` alone brings it back", "examples": []}, "cases": [{"start_ref": "running_private_hive", "action": {"actor": "cli_user", "steps": ["`holoHive(['stop'])`", "record `kern.boottime`; reboot `inference1`; wait until SSH answers", "`holoHive(['status','--json'])`, `pgrep -f fulcrum-it/<run>/current` on the host, and the keyed `/model/info` groups", "`holoHive(['start'])`, then status"]}, "end_state": {"must_observe": ["`kern.boottime` after is greater than before", "after reboot: `\"state\": \"stopped\"`, `\"pid\": null`, `router.state` `ready` with `router.roles` `divergent`, `convergent` and `embed` each `true`, `pgrep` count `0`", "after start: `\"state\": \"idle\"` with a numeric `pid`"], "must_not_observe": ["`\"state\": \"idle\"` before `start`", "`router.state` other than `ready` after the reboot", "an unchanged `kern.boottime`", "an empty `pid` after start"]}}]}, "maps_to_ac": null}, {"id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN a running private hive with one waiting delivery (`running_private_hive`) WHEN `inference1` reboots and nobody issues a hive command; status is polled every 5 s for 5 minutes, then deliveries THEN status reaches `idle` with a new pid and `router.state` `ready`, never `stopped`, and the same `deliveryId` waits", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/lifecycle.test.ts", "test_function": "HIVE-REBOOT-BRINGS-BACK", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-REBOOT-BRINGS-BACK\"", "positive_example": "with the hive running and nobody touching the host after a reboot, status reaches `\"state\": \"idle\"` within 5 minutes with a new `pid` and the waiting `deliveryId` unchanged", "red_input": "today nothing restarts a hive after a reboot of `inference1`", "test_tier": "e2e", "verification_service": "real `inference1` rebooted for real (`sudo -n /sbin/shutdown -r now` under the owner-approved rule) inside the owner's window, its real launchd jobs for the router (`com.justinrich.fleet-router`) and the hive, read from the operator Mac with the real `bin/holo hive`", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real `inference1` rebooted for real (`sudo -n /sbin/shutdown -r now` under the owner-approved rule) inside the owner's window, its real launchd jobs for the router (`com.justinrich.fleet-router`) and the hive, read from the operator Mac with the real `bin/holo hive`", "topology": "single-node", "negative_control": {"would_fail_if": ["the plist lacks `RunAtLoad`, so after the reboot status reads `stopped`", "the hive starts but loses its outbox, so `\"waiting\": 0`", "the plist is removed at stop time, so nothing is left to load at boot"]}, "evidence": {"forms": ["stdout", "event_log"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves the hive and the router come back after a reboot with nobody starting them, and the waiting work is intact", "examples": []}, "cases": [{"start_ref": "running_private_hive", "action": {"actor": "cli_user", "steps": ["record `pid`, `deliveryId` and `kern.boottime`", "reboot `inference1`; wait until SSH answers; issue no hive command", "poll `holoHive(['status','--json'])` every 5 s for up to 5 minutes, then `holoHive(['deliveries','--json'])`"]}, "end_state": {"must_observe": ["`\"state\": \"idle\"` and a `pid` different from before", "`router.state` `ready`", "`\"waiting\": 1` with the same `deliveryId`"], "must_not_observe": ["`\"state\": \"stopped\"` at any poll", "`\"waiting\": 0`", "an empty `pid`"]}}]}, "maps_to_ac": null}, {"id": "AC-4", "type": "acceptance_criterion", "primary": false, "description": "GIVEN a running private hive (`running_private_hive`) WHEN the hive pid is killed with `kill -9`, status is polled for 15 s, then `holo hive stop` runs and is run again THEN a new pid reads `idle` within 15 s and never `stopped` in between; after stop the hive stays `stopped` for 15 s; the second stop prints `hive already stopped on inference1; nothing changed` and exits 0", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/lifecycle.test.ts", "test_function": "HIVE-CRASH-RESTART", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-CRASH-RESTART\"", "positive_example": "`kill -9 <pid>` on the host is followed within 15 seconds by `\"state\": \"idle\"` with a new `pid`, reading `down` and never `stopped` in between; after `holo hive stop` nothing restarts, and a second stop prints `hive already stopped on inference1; nothing changed` and exits 0", "red_input": "today no hive launch job exists, so a killed hive stays dead", "test_tier": "e2e", "verification_service": "real launchd on `inference1` with the private hive's LaunchAgent, read from the operator Mac with the real `bin/holo hive`", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real launchd on `inference1` with the private hive's LaunchAgent, read from the operator Mac with the real `bin/holo hive`", "topology": "single-node", "negative_control": {"would_fail_if": ["the plist lacks `KeepAlive`, so status reads `stopped` after the kill", "`stop` leaves `KeepAlive` armed, so a killed stopped hive comes back", "the restart is a static sleep in the test, so a `pid` is read unchanged"]}, "evidence": {"forms": ["stdout", "event_log"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves launchd restarts a crashed hive and never restarts a stopped one", "examples": []}, "cases": [{"start_ref": "running_private_hive", "action": {"actor": "cli_user", "steps": ["`kill -9 <pid>` over SSH", "poll `holoHive(['status','--json'])` every second for 15 seconds", "`holoHive(['stop'])`, wait 15 seconds, read status, then `holoHive(['stop'])` again"]}, "end_state": {"must_observe": ["a new numeric `pid` with `\"state\": \"idle\"` within `15` seconds", "after stop: `\"state\": \"stopped\"` still after `15` seconds", "the second stop prints `hive already stopped on inference1; nothing changed` and exits `0`"], "must_not_observe": ["the old `pid`", "`\"state\": \"stopped\"` at any poll between the kill and the new `pid`", "`\"state\": \"idle\"` after stop", "an empty `pid` within the 15 seconds"]}}]}, "maps_to_ac": null}, {"id": "AC-5", "type": "acceptance_criterion", "primary": false, "description": "GIVEN a never-started private hive (`stopped_private_hive`) WHEN `holo hive start` runs with the home's fleet document copy pointing at port 4598, then at 4545 THEN 4598 exits `1` with `FULCRUM_ROUTER_NOT_RUNNING`, `inference1` and `The hive was not started`; 4545 exits `1` with `FULCRUM_ROUTER_NOT_FLEET`; 0 labels are loaded and no output names a port or `rogueone`", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/lifecycle.test.ts", "test_function": "HIVE-START-REFUSES-ROUTER", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-START-REFUSES-ROUTER\"", "positive_example": "with the private home's router port pointed at 4598, `holo hive start` exits 1 with `FULCRUM_ROUTER_NOT_RUNNING`, `inference1` and `The hive was not started`, and the label stays unloaded; at 4545 the answer is `FULCRUM_ROUTER_NOT_FLEET`", "red_input": "today `holo hive start` prints `unknown command: hive` and exits 2", "test_tier": "e2e", "verification_service": "real `inference1`: the real hive start path against a port nothing listens on and against the real `rogueone.local-loop-fleet-proxy` on 4545, with real launchd", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real `inference1`: the real hive start path against a port nothing listens on and against the real `rogueone.local-loop-fleet-proxy` on 4545, with real launchd", "topology": "single-node", "negative_control": {"would_fail_if": ["start enables the job before checking the router, so the label is loaded", "the refusal names the port instead of the router state", "the router check is a stub that always passes, so start exits `0`"]}, "evidence": {"forms": ["stdout", "event_log"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves `holo hive start` refuses in plain words, naming the router state or the role, and starts nothing", "examples": []}, "cases": [{"start_ref": "stopped_private_hive", "action": {"actor": "cli_user", "steps": ["write `HIVE_FLEET_CONFIG=<copy of ~/.fleet/config.json with router port 4598>` into the private `hive.env`", "`holoHive(['start'])`", "`launchctl list` on the host and `holoHive(['status','--json'])`"]}, "end_state": {"must_observe": ["exit `1`; output holds `FULCRUM_ROUTER_NOT_RUNNING`, `inference1` and `The hive was not started`", "0 `fulcrum-hive.<run>` labels loaded and `\"state\": \"stopped\"`"], "must_not_observe": ["`4598`, `4546` or `127.0.0.1` in any output", "exit `0`", "`sk-` in any output"]}}, {"start_ref": "stopped_private_hive", "action": {"actor": "cli_user", "steps": ["set the copy's router port to 4545", "`holoHive(['start'])`"]}, "end_state": {"must_observe": ["exit `1` and `FULCRUM_ROUTER_NOT_FLEET`", "0 `fulcrum-hive.<run>` labels loaded"], "must_not_observe": ["`4545` or `rogueone` in any output", "exit `0`", "no error code"]}}]}, "maps_to_ac": null}, {"id": "AC-6", "type": "acceptance_criterion", "primary": false, "description": "GIVEN a private hive with two finished runs waiting (`two_waiting_private_hive`) WHEN `inference1` is cut off from the Mac for 180 s by the owner-approved method, status and deliveries run, and deliveries runs again after the host is back THEN while cut off both exit `3` within 20 s with exactly `{\"error\":\"host_unreachable\",\"host\":\"inference1\"}` and the sentence `inference1 did not answer over SSH within 20 s, so no counts are shown`; after the restore deliveries reads `\"waiting\": 2`", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/lifecycle.test.ts", "test_function": "HIVE-HOST-UNREACHABLE", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-HOST-UNREACHABLE\"", "positive_example": "with `inference1` cut off for 3 minutes, `status --json` and `deliveries --json` each exit 3 within 20 seconds with exactly `{\"error\":\"host_unreachable\",\"host\":\"inference1\"}` and no count; once it is back, deliveries prints `\"waiting\": 2`", "red_input": "today `HOLO_HIVE_HOST=inference1 bin/holo hive deliveries --json` prints `unknown command: hive`; nothing names an unreachable host", "test_tier": "e2e", "verification_service": "real `bin/holo hive` on the operator Mac over real SSH to `inference1`, with a private hive holding 2 finished runs; the cut-off is a real loss of the tailnet path to `inference1` inside the owner's window, by the owner-approved method", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real `bin/holo hive` on the operator Mac over real SSH to `inference1`, with a private hive holding 2 finished runs; the cut-off is a real loss of the tailnet path to `inference1` inside the owner's window, by the owner-approved method", "topology": "single-node", "negative_control": {"would_fail_if": ["an SSH failure is caught and rendered as an empty hive, so the command prints `\"waiting\": 0`", "no connect timeout or deadline, so the command hangs past 20 seconds", "ssh's own error line is relayed, so an IP address or `Operation timed out` appears", "the command is a stub printing canned JSON, so the cut-off changes nothing in the output"]}, "evidence": {"forms": ["stdout"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves a silent host is reported as unreachable by name with no counts, and that the real count returns with the host", "examples": []}, "cases": [{"start_ref": "two_waiting_private_hive", "action": {"actor": "cli_user", "steps": ["cut `inference1` off from the operator Mac's tailnet path for 180 seconds (owner-approved method, timed restore)", "run `holoHive(['status','--json'])` and `holoHive(['deliveries','--json'])`", "wait until `ssh -o ConnectTimeout=5 inference1 true` succeeds", "run `holoHive(['deliveries','--json'])`"]}, "end_state": {"must_observe": ["while cut off: both exit `3` within `20` seconds; each stdout parses to exactly `{\"error\":\"host_unreachable\",\"host\":\"inference1\"}`; status and deliveries stderr hold `inference1 did not answer over SSH within 20 s, so no counts are shown`", "after restore: `\"waiting\": 2`"], "must_not_observe": ["`\"waiting\": 0`", "`\"waiting\"` or `\"failed\"` in either cut-off output", "an IPv4 address, `Operation timed out` or `Permission denied` in any output", "exit `0` while cut off"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`holo hive status --json` reads `\"version\": \"<run>-b\"` after stop, release and start run inside the SSH-only sandbox.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"FLOW-HIVE01-lifecycle-independent\"", "positive_example": "status after start shows `\"state\": \"idle\"` and `\"version\": \"r0a1b2c3d4e5f-b\"`"}, {"id": "TC-2", "type": "test_criterion", "description": "The waiting `deliveryId` read after start equals the one read before stop.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"FLOW-HIVE01-lifecycle-independent\"", "positive_example": "both deliveries reads name the same 36-character `deliveryId`"}, {"id": "TC-3", "type": "test_criterion", "description": "Status reads `stopped` after a reboot that followed `holo hive stop`.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-STOP-HOLDS-REBOOT\"", "positive_example": "`\"state\": \"stopped\"`, `\"pid\": null` and `router.state` `ready` with a newer `kern.boottime`"}, {"id": "TC-4", "type": "test_criterion", "description": "A killed hive shows a new pid with `\"state\": \"idle\"` within 15 seconds.", "maps_to_ac": "AC-4", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-CRASH-RESTART\"", "positive_example": "pid `4412` before `kill -9`, pid `4530` read at 6 s"}, {"id": "TC-5", "type": "test_criterion", "description": "`holo hive start` exits 1 with `FULCRUM_ROUTER_NOT_FLEET` when the router port is the rogueone proxy's 4545.", "maps_to_ac": "AC-5", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-START-REFUSES-ROUTER\"", "positive_example": "stderr ends `The hive was not started.` and 0 `fulcrum-hive.<run>` labels are loaded"}, {"id": "TC-6", "type": "test_criterion", "description": "`holo hive deliveries --json` exits 3 with `host_unreachable` and no counts while the host is cut off.", "maps_to_ac": "AC-6", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t \"HIVE-HOST-UNREACHABLE\"", "positive_example": "stdout exactly `{\"error\":\"host_unreachable\",\"host\":\"inference1\"}` within 20 s"}]}
-->
