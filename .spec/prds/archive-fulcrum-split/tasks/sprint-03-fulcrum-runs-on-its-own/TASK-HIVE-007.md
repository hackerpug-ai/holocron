# HIVE-007 — `holo hive` checks its host setting first, then reads the hive's state on that host, and refuses by name with no counts when it cannot

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: C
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

**Problem.** `holo hive status --json` answers `unknown command: hive` and exits 2 on the operator's Mac today, and no file reads `HOLO_HIVE_HOST`. Nothing tells the operator whether a hive runs on its host, what waits there, or why a command did nothing.

**Why it matters.** T-HIVE-023 and Planning defaults: the host setting has no default and an unset one answers `host_not_set` touching no machine; an unreachable host names itself and prints no counts. Gate steps 13, 16, 20, 21, 33, 36, 38 and 40 read these commands, and HIVE-006 and HIVE-008 hang their verbs on this dispatcher.

**Current.** `holo.ts` 1607-1622 hands `clients` off before the global parser; `commands/clients.ts` holds the house stderr form `holo clients: <message>` (181-213). HIVE-010 provides `checkHiveRoles()` and `servedByFromApiBase()`; HIVE-004 provides `openPrivateHive()` and `holoHive()`.

**Desired.** One `holo hive` group whose words, exit codes and transport come from one table that no later task edits, and two read verbs that report the hive's state and deliveries from its host, or refuse by name with no counts.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Check in this order and stop at the first failure: verb and flags (exit 2), `HOLO_HIVE_HOST` (unset or empty → `host_not_set`, exit 2; not matching `^[A-Za-z0-9][A-Za-z0-9._-]*$` and not `local` → `host_invalid`, exit 2, value never echoed), `HOLO_HIVE_HOME` (default `~/fulcrum`; anything but `~/` or `/` followed by `[A-Za-z0-9._/-]` → `home_invalid`, exit 2), then the transport.
- MUST: Spawn ssh from an argv array with no local shell: `ssh -T -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=5 -o ServerAliveCountMax=2 -- <alias> '<remote line>'`, where the remote line is `env HOLO_HIVE_HOST=local HOLO_HIVE_HOME=<home> PATH=/opt/homebrew/bin:$HOME/.bun/bin:/usr/bin:/bin <home>/current/bin/holo hive <verb> --json`, built only from the closed verb set and the validated home; free text travels as JSON on stdin.
- MUST: Map exits: 0 done; 1 the host answered and refused or failed; 2 refused on this machine before any host was contacted; 3 the host did not answer (ssh 255, or the read verbs' 20 s deadline) → `host_unreachable`; ssh 127 → `hive_not_installed`. Never relay ssh's own stderr.
- MUST: Print `status --json` keys exactly in the order `host`, `state`, `pid`, `version`, `router`, `activeRuns`, `waiting`, `failed`, `missionTemplates`, `registeredJobs`, and `deliveries --json` as `{host, waiting, failed, delivered, deliveries[]}` with `served_by` read through the run's mission (`mission_runs.idempotency_key` = the local run id).
- NEVER: Give `HOLO_HIVE_HOST` a default, or contact any machine when it is unset or invalid.
- NEVER: Print a count (`waiting`, `failed`, `delivered`, `activeRuns`) in an error object or line.
- NEVER: Print a router or model-server address or port, a `*.ts.net` name, the key or any `sk-` value; name a machine in source.
- NEVER: Edit the failure table from another task: `run`, `start` and `stop` live in `hive-run.ts` (HIVE-006) and `hive-lifecycle.ts` (HIVE-008), loaded by name.
- STRICTLY: Load each verb's host module by name through a variable path (`run` → `hive-run.ts`, `start`/`stop` → `hive-lifecycle.ts`, `status`/`deliveries` → `hive-read.ts`); a module not yet landed answers `verb_unavailable`, exit 1.
- STRICTLY: Name the cases `HIVE-HOST-NOT-SET`, `HIVE-STATUS-READ` and `HIVE-TRANSPORT-SAFE` at the start of their `it()` titles, drive only the real `bin/holo` (`holoHive()` or a direct spawn), and fail closed when `PLATFORM_IT` is not `1`; never skip.

## SPECIFICATION

**Objective:** Give the operator one `holo hive` group that checks its host setting first, reads the hive's state and deliveries on that host, and refuses by name with no counts when it cannot.

**Success state:** `HIVE-HOST-NOT-SET` passes: with `HOLO_HIVE_HOST` unset or empty, `status --json`, `deliveries --json`, `start` and `stop` each exit 2 with `{"error":"host_not_set","setting":"HOLO_HIVE_HOST"}` and contact no machine. `HIVE-STATUS-READ` passes: on a never-started private home status prints the ten keys in order with `"state": "stopped"`, `"pid": null`, the shipped `version` and the router's three roles, deliveries prints `"waiting": 0`, an absent home answers `hive_not_installed`, and a dead router port reads `not_running`. `HIVE-TRANSPORT-SAFE` passes: a hostile host, home or topic runs nothing on either machine.

## IMPLEMENTATION STEPS

1. In `holo.ts`, hand `hive` off before the global parser exactly as `clients` is (1607-1622): `await import('./commands/hive.ts')` and `process.exit(await runHive(argv.slice(1)))`; add the six help lines from frontend-designer's table to the usage listing (393-400).
2. Write `commands/hive.ts`: the closed verb set, flag parsing, the check order, the failure table (codes, exits, stdout JSON objects and the stderr sentences word for word from frontend-designer's table), and the dispatch. With `HOLO_HIVE_HOST=local` it imports the verb's host module and runs it in-process; otherwise it calls `hive-host.ts`.
3. Write `commands/hive-host.ts`: the argv-only ssh spawn, the remote line, stdin for `run`'s topic, the 20 s overall deadline for the read verbs (kill the ssh child, answer `host_unreachable`), the exit mapping, and parsing the host's one JSON object; a missing required field is `hive_answer_unreadable`.
4. Write `commands/hive-read.ts` (the host side of `status` and `deliveries`): read `<home>/hive.env` (`DATABASE_URL`, optional `HIVE_FLEET_CONFIG`); `hive_not_installed` when `<home>/current` is absent; derive the label (`fulcrum-hive` for `~/fulcrum`, `fulcrum-hive.<name>` for `~/fulcrum-it/<name>`) and read `launchctl print gui/<uid>/<label>` for the enabled state and pid; read `checkHiveRoles()` for `router` (`ready`, `not_running`, `not_fleet`; roles all false unless ready); read counts, the latest `hive_boots` row and the outbox with `served_by` from that run's telemetry; `host` is `readHiveRouter().nodeId`. A database that does not answer is `hive_database_unavailable`.
5. Write `packages/platform/tests/integration/hive/hive-commands.test.ts` with the three cases on `never_started_private_hive` from `openPrivateHive()`, comparing the role map with a keyed `/model/info` read on the host in the same test.
6. Run the three cases and the lint, typecheck and boundaries gates, and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **never_started_private_hive** (cli): A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit. The hive was never started: no `fulcrum-hive.<run>` plist is installed or loaded, and its `hive_runs`, `hive_delivery_outbox` and `hive_boots` hold 0 rows.
  - 3 rows in `sources`
  - at least 3 embedded rows in `passages`
  - 0 rows in `hive_runs`
  - 0 rows in `hive_delivery_outbox`
  - no `documents`, `etl_stage` or `convex_id_map` table

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — With no host setting, every verb refuses on this machine and contacts nothing [PRIMARY]

**GIVEN** a never-started private hive home on `inference1` (`never_started_private_hive`)  
**WHEN** `status --json`, `deliveries --json`, `start` and `stop` run with `HOLO_HIVE_HOST` removed, then set empty, and status is read with the host set  
**THEN** each command exits `2` with `{"error":"host_not_set","setting":"HOLO_HIVE_HOST"}` and the sentence `HOLO_HIVE_HOST is not set, so no machine was contacted`, no output holds a count or `inference1`, and the hive still reads `stopped` with 0 labels loaded

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/hive-commands.test.ts` |
| Test function | `HIVE-HOST-NOT-SET` |
| Tier | `e2e` |
| Verification service | real `bin/holo hive` on the operator Mac over real SSH to `inference1`, against a never-started private hive home (release shipped, database migrated, no launch job) and the host's real keyed router |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t "HIVE-HOST-NOT-SET"` |
| Positive example | with `HOLO_HIVE_HOST` unset or empty, each of `status --json`, `deliveries --json`, `start`, `stop` exits 2, prints `{"error":"host_not_set","setting":"HOLO_HIVE_HOST"}` on stdout and `holo hive: host_not_set: HOLO_HIVE_HOST is not set, so no machine was contacted.` on stderr, and the private hive's label is still not loaded |
| RED input | today `env -u HOLO_HIVE_HOST bin/holo hive status --json` prints `unknown command: hive` and exits 2 |

SCENARIO_SUMMARY: The real `bin/holo` with the setting unset and empty, then the host read back to prove nothing was started.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-2 — Status and deliveries read the hive's real state on its host

**GIVEN** the same never-started home, with the shipped release, the migrated database and the host's keyed router (`never_started_private_hive`)  
**WHEN** `status --json` and `deliveries --json` run, the keyed `/model/info` is read on the host, then status runs against an absent home and against a fleet document copy with a dead router port  
**THEN** status prints the ten keys in order with `"host": "inference1"`, `"state": "stopped"`, `"pid": null`, the shipped `version` and each role true exactly when `/model/info` lists it; deliveries prints `"waiting": 0`; the absent home answers `hive_not_installed` with exit `1`; the dead port reads `not_running` with every role false

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/hive-commands.test.ts` |
| Test function | `HIVE-STATUS-READ` |
| Tier | `e2e` |
| Verification service | real `bin/holo hive` on the operator Mac over real SSH to `inference1`, against a never-started private hive home (release shipped, database migrated, no launch job) and the host's real keyed router |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t "HIVE-STATUS-READ"` |
| Positive example | on a never-started private home `status --json` exits 0 with exactly the status keys in order, `"host": "inference1"`, `"state": "stopped"`, `"pid": null`, `version` equal to the shipped release, `router.state` `ready` and roles equal to the router's keyed `/model/info` groups; `deliveries --json` exits 0 with `"waiting": 0` and `"deliveries": []` |
| RED input | today `HOLO_HIVE_HOST=inference1 bin/holo hive status --json` prints `unknown command: hive` and exits 2 |

SCENARIO_SUMMARY: The real CLI reads a real never-started hive over real SSH, and two real misconfigurations are named.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-3 — No hostile setting or topic runs anything on either machine

**GIVEN** the same never-started home (`never_started_private_hive`)  
**WHEN** a host of `-oProxyCommand=touch <tmp>/hive-injected`, a home with a quote, and a topic with a quote and `touch ~/hive-injected` are tried  
**THEN** the host answers `host_invalid` and the home `home_invalid`, both with exit `2`; the topic run exits `1`; neither `<tmp>/hive-injected` nor `~/hive-injected` on the host exists

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/hive-commands.test.ts` |
| Test function | `HIVE-TRANSPORT-SAFE` |
| Tier | `e2e` |
| Verification service | real `bin/holo hive` on the operator Mac over real SSH to `inference1`, against a never-started private hive home (release shipped, database migrated, no launch job) and the host's real keyed router |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t "HIVE-TRANSPORT-SAFE"` |
| Positive example | `HOLO_HIVE_HOST='-oProxyCommand=touch <tmp>/hive-injected'` exits 2 with `host_invalid` and the file is absent; a `HOLO_HIVE_HOME` with a quote exits 2 with `home_invalid`; `holo hive run "x'; touch ~/hive-injected; echo '"` exits 1 and `~/hive-injected` does not exist on the host |
| RED input | today `HOLO_HIVE_HOST='-oProxyCommand=touch <tmp>/hive-injected' bin/holo hive status --json` prints `unknown command: hive`; no setting is validated |

SCENARIO_SUMMARY: Real injection attempts through the real CLI, with both machines checked for the planted file.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | `holo hive status --json` exits 2 with `host_not_set` when `HOLO_HIVE_HOST` is unset. | AC-1 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t "HIVE-HOST-NOT-SET"` | stdout `{"error": "host_not_set", "setting": "HOLO_HIVE_HOST"}` and exit `2` |
| TC-2 | `holo hive status --json` prints its ten keys in the fixed order for a never-started hive. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t "HIVE-STATUS-READ"` | keys `host, state, pid, version, router, activeRuns, waiting, failed, missionTemplates, registeredJobs` with `"state": "stopped"` |
| TC-3 | Each of `divergent`, `convergent` and `embed` in `router.roles` is true exactly when the keyed `/model/info` lists it. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t "HIVE-STATUS-READ"` | `router.roles` `{"divergent": true, "convergent": true, "embed": true}` while `/model/info` lists 13 groups |
| TC-4 | `holo hive status --json` exits 1 with `hive_not_installed` when the home has no release. | AC-2 | error_handling | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t "HIVE-STATUS-READ"` | stdout `{"error": "hive_not_installed", "host": "inference1", "home": "~/fulcrum-it/<run>-absent"}` |
| TC-5 | A `HOLO_HIVE_HOST` beginning with `-o` exits 2 with `host_invalid` and runs no command. | AC-3 | security | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t "HIVE-TRANSPORT-SAFE"` | `<tmp>/hive-injected` is absent after `HOLO_HIVE_HOST='-oProxyCommand=touch <tmp>/hive-injected'` |

## READING LIST (canonical pattern first)

- `packages/platform/src/cli/holo.ts` :1607-1622 - `clients` is handed off before the global parser; `hive` follows the same pattern
- `packages/platform/src/cli/holo.ts` :393-400 - the usage listing gains the `hive` lines
- `packages/platform/src/cli/commands/clients.ts` :181-213 - the house stderr form `holo clients: <message>` the hive group copies
- `packages/platform/src/cli/commands/clients.ts` :301-316 - usage to stderr on a non-zero exit
- `bin/holo` :1-57 - the wrapper the operator's PATH link runs; on the host the release's own `bin/holo` runs
- `scripts/install-holo-cli.sh` :1-58 - how `holo` reaches PATH (already linked on this Mac)
- `packages/archive/tests/harness/holo-cli.ts` :43-135 - subprocess pattern for driving the real CLI in a test
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :30-72 - local commands, Host setting, Machine names, An unreachable host
- `.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md` :124-125 - T-HIVE-022 and T-HIVE-023

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/cli/holo.ts (MODIFY)
- packages/platform/src/cli/commands/hive.ts (NEW)
- packages/platform/src/cli/commands/hive-host.ts (NEW)
- packages/platform/src/cli/commands/hive-read.ts (NEW)
- packages/platform/tests/integration/hive/hive-commands.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/cli/commands/hive-run.ts - HIVE-006's verb
- packages/platform/src/cli/commands/hive-lifecycle.ts - HIVE-008's verb
- packages/platform/src/hive/** - the hive process and router module belong to other tasks
- packages/archive/**
- packages/web/**

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **provide**: `holo hive <verb>` dispatch (`packages/platform/src/cli/commands/hive.ts`) holding the whole failure table, so no later task edits it: the closed verb set `start`, `stop`, `status`, `deliveries`, `run`, each verb's host module loaded by name through a variable path (`run` → `hive-run.ts`, `start`/`stop` → `hive-lifecycle.ts`, `status`/`deliveries` → `hive-read.ts`; a module not yet landed answers `verb_unavailable`, exit 1). Check order: verb and flags (exit 2), then `HOLO_HIVE_HOST`, then `HOLO_HIVE_HOME`, then the transport.
- **provide**: Streams and exit codes: stdout carries only the result, and with `--json` exactly one JSON object (`JSON.stringify(x, null, 2)`); `status` and `deliveries` always print JSON; every failure also writes one stderr line `holo hive: <code>: <sentence>`; usage goes to stdout only for `--help`. Exit 0 done; 1 the host answered and refused or failed; 2 refused on this machine before any host was contacted; 3 the host did not answer (ssh 255 → 3, ssh 127 → `hive_not_installed`). Lowercase codes are this command's own failures; UPPER_SNAKE product codes (`FULCRUM_ROUTER_NOT_RUNNING`, `FULCRUM_ROUTER_NOT_FLEET`, `FULCRUM_MODEL_GROUP_MISSING`, and the delivery reasons `ARCHIVE_UNREACHABLE`, `ARCHIVE_DOOR_NOT_SET`, `KEY_UNKNOWN`) pass through verbatim; the code sits in `error` and there is no `ok` key.
- **provide**: Failure table (code | exit | stdout JSON): `host_not_set` | 2 | `{"error":"host_not_set","setting":"HOLO_HIVE_HOST"}` (an empty value is unset); `host_invalid` | 2 | `{"error":"host_invalid","setting":"HOLO_HIVE_HOST"}` (valid is `^[A-Za-z0-9][A-Za-z0-9._-]*$` or `local`, value never echoed); `home_invalid` | 2 | `{"error":"home_invalid","setting":"HOLO_HIVE_HOME"}`; `host_unreachable` | 3 | `{"error":"host_unreachable","host":"<alias>"}` (status/deliveries: `<alias> did not answer over SSH within 20 s, so no counts are shown. Check the connection with: ssh <alias> true`; start/stop/run: `<alias> did not answer over SSH, so this command cannot say what happened there. Once it answers, read the hive with holo hive status --json`); `hive_not_installed` | 1 | `{"error":"hive_not_installed","host","home"}`; `hive_database_unavailable` | 1; `hive_answer_unreadable` | 1 (also a host release lacking a needed field); `verb_unavailable` | 1; the stderr sentences are frontend-designer's table word for word. No error object or line holds `waiting`, `failed`, `delivered` or `activeRuns`.
- **provide**: `holo hive status --json`: keys in this order, never omitted (unknown is null): `host`, `state` (`running` a run in progress; `idle` up with no run; `down` job enabled but no process; `stopped` job disabled by `holo hive stop` or never started), `pid` (integer when running or idle, else null), `version` (the running release, else `<home>/current`, else null), `router` `{state: ready|not_running|not_fleet, roles: {divergent, convergent, embed}}` (roles all false unless `ready`), `activeRuns`, `waiting`, `failed`, `missionTemplates` and `registeredJobs` (sorted name arrays from the latest `hive_boots` row, `[]` before a first boot). Exit 0 whenever the host answered with its data.
- **provide**: `holo hive deliveries --json`: `{host, waiting, failed, delivered, deliveries: [{deliveryId, localRunId, status, reason, reasonDetail, attempts, lastAttemptAt, nextAttemptAt, served_by}]}`, entries oldest commit first then by `deliveryId`; times are `toISOString()` UTC; `reason` and `reasonDetail` null until the first attempt; `served_by` the sorted unique node names from that run's telemetry, `unknown` for an unmapped address, `[]` only for a run with no model call.
- **provide**: Machine names: in JSON only as `host` and inside `served_by`; with an answering host `host` is its `node_id` from `~/.fleet/config.json` (so `local` on the host reads `inference1`), otherwise the alias as typed; no output holds a router or model-server address or port, `*.ts.net`, the key or any `sk-` value; no source string names a machine.
- **provide**: Transport: ssh spawned from an argv array with no local shell: `ssh -T -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=5 -o ServerAliveCountMax=2 -- <alias> '<home>/current/bin/holo hive <verb> --json'` with an absolute Homebrew PATH; the remote line is built only from the closed verb set and a validated home; free text (the run topic) travels as JSON on stdin; read verbs have a 20 s overall deadline, then `host_unreachable`; ssh's own stderr is never relayed.
- **provide**: Help: `holo hive --help` (exit 0, stdout, reads no setting) and `holo --help` gain the six lines in frontend-designer's table (`hive start | stop`, `hive status [--json]`, `hive deliveries [--json]`, `hive run "<topic>"`, `HOLO_HIVE_HOST`, `HOLO_HIVE_HOME`).
- **consume**: the hive tables, `hive_boots` included (HIVE-001)
- **consume**: `checkHiveRoles()` and `servedByFromApiBase()` (HIVE-010)
- **consume**: the never-started private home from `openPrivateHive()` (HIVE-004)
- **consume**: frontend-designer's failure table, streams and shapes (taken in whole above)
- **boundary_contract**: `HOLO_HIVE_HOST` is the only Holocron setting that names a machine and has no default
- **boundary_contract**: machine names appear only in `host` and `served_by`
- **boundary_contract**: no output prints the router address or key
- **boundary_contract**: no operator-supplied value reaches a shell on either machine

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Host setting, Machine names, An unreachable host)
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md (T-HIVE-022, T-HIVE-023)
- frontend-designer's CLI table (taken whole into this task's provides)
- packages/platform/src/cli/commands/clients.ts (house stderr form)

**Interaction notes**

- ORDER: the dispatcher and its table (HIVE-HOST-NOT-SET needs no host), the transport, `hive-read.ts`, then the other two cases.
- RED: before the task, `env -u HOLO_HIVE_HOST bin/holo hive status --json` prints `unknown command: hive` and exits 2. Save it under `.tmp/HIVE-007/cycle-1/red/`.
- `HOLO_HIVE_HOST=local` runs the host side in-process; the remote line sets it, so the host's own `bin/holo` never needs a host setting from its login shell.
- Fusion: the dispatcher loads verb modules by a variable path, so HIVE-006 and HIVE-008 add their files without editing `hive.ts`; HIVE-006 has no edge to this task.
- The topic-injection case answers `hive_not_running` once HIVE-006 lands and `verb_unavailable` before; both are exit `1`.

**Pattern:**

```ts
// commands/hive-host.ts — argv only, no local shell, the topic on stdin
const remote = `env HOLO_HIVE_HOST=local HOLO_HIVE_HOME=${home} PATH=/opt/homebrew/bin:$HOME/.bun/bin:/usr/bin:/bin ${home}/current/bin/holo hive ${verb} --json`;
const child = spawn('ssh', ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=5', '-o', 'ServerAliveCountMax=2', '--', alias, remote], { stdio: ['pipe', 'pipe', 'pipe'] });
if (input !== undefined) child.stdin.end(JSON.stringify(input)); else child.stdin.end();
// 255 → host_unreachable (exit 3), 127 → hive_not_installed (exit 1); ssh's stderr is read, never relayed
```

**Pattern source:** packages/platform/src/cli/holo.ts:1607-1622 (the `clients` hand-off) and packages/platform/src/cli/commands/clients.ts:181-213 (stderr form)

**Anti-pattern:** A default host; `exec` or `spawn` with `shell: true`; the topic in the remote command line; relaying ssh's `Operation timed out`; an error object with `"waiting": 0`; a second error envelope in a verb module.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing case FIRST and capture RED under `.tmp/HIVE-007/cycle-1/red/`, then implement until GREEN. HIVE-HOST-NOT-SET needs no host; the other two use a real never-started world on `inference1` from `openPrivateHive()`. Take every sentence and code from frontend-designer's table as written in `provides`; do not reword them.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t "HIVE-HOST-NOT-SET"` | exit 0: 4 commands × 2 settings each exit `2` with `host_not_set`, and the hive stays stopped | with `HOLO_HIVE_HOST` unset or empty, each of `status --json`, `deliveries --json`, `start`, `stop` exits 2, prints `{"error":"host_not_set","setting":"HOLO_HIVE_HOST"}` on stdout and `holo hive: host_not_set: HOLO_HIVE_HOST is not set, so no machine was contacted.` on stderr, and the private hive's label is still not loaded |
| AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t "HIVE-STATUS-READ"` | exit 0: ten keys in order, `stopped`, roles matching `/model/info`, `"waiting": 0`, `hive_not_installed`, `not_running` | on a never-started private home `status --json` exits 0 with exactly the status keys in order, `"host": "inference1"`, `"state": "stopped"`, `"pid": null`, `version` equal to the shipped release, `router.state` `ready` and roles equal to the router's keyed `/model/info` groups; `deliveries --json` exits 0 with `"waiting": 0` and `"deliveries": []` |
| AC-3 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t "HIVE-TRANSPORT-SAFE"` | exit 0: `host_invalid`, `home_invalid`, exit `1` on the topic, and no planted file on either machine | `HOLO_HIVE_HOST='-oProxyCommand=touch <tmp>/hive-injected'` exits 2 with `host_invalid` and the file is absent; a `HOLO_HIVE_HOME` with a quote exits 2 with `home_invalid`; `holo hive run "x'; touch ~/hive-injected; echo '"` exits 1 and `~/hive-injected` does not exist on the host |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/cli/holo.ts packages/platform/src/cli/commands/hive.ts packages/platform/src/cli/commands/hive-host.ts packages/platform/src/cli/commands/hive-read.ts packages/platform/tests/integration/hive/hive-commands.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: `holo hive` is the operator's only door to the Mastra hive on its host: the dispatcher, its failure table and the read verbs report the hive's state and deliveries, so the mastra implementer who builds the hive owns its CLI.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/HIVE-007/cycle-N/`
- the status and deliveries JSON read from the never-started world, and the keyed `/model/info` group list beside it
- the planted-file checks on both machines
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the check order holds and an unset, empty or invalid host contacts no machine
- ssh is spawned from an argv array and the topic travels on stdin
- status and deliveries keys and order match the table, and no error object holds a count
- no output holds an address, port, `*.ts.net`, the key or `sk-`
- verb modules load by a variable path and answer `verb_unavailable` before they land
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** HIVE-001 (the hive tables status and deliveries read), HIVE-004 (the private hive world module its test imports), HIVE-010 (the role check status prints)
- **Blocks:** HIVE-008

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- Added for the host side: the remote line sets `HOLO_HIVE_HOST=local` and `HOLO_HIVE_HOME`, so the host's `bin/holo` acts locally; without it the host would answer `host_not_set` to itself.
- `served_by` for a delivery is read through the run's mission (`mission_runs.idempotency_key` = the local run id, which HIVE-006 sets), because model-call rows carry the mission run's id.
- frontend-designer's failure table, streams and shapes are taken whole in `provides` (fusion F9).
- Open owner questions this task waits on: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-007", "repo": "holocron", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"never_started_private_hive": {"description": "A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit. The hive was never started: no `fulcrum-hive.<run>` plist is installed or loaded, and its `hive_runs`, `hive_delivery_outbox` and `hive_boots` hold 0 rows.", "seed_method": "cli", "records": ["3 rows in `sources`", "at least 3 embedded rows in `passages`", "0 rows in `hive_runs`", "0 rows in `hive_delivery_outbox`", "no `documents`, `etl_stage` or `convex_id_map` table"]}}, "guardrails": {"write_allowed": ["packages/platform/src/cli/holo.ts (MODIFY)", "packages/platform/src/cli/commands/hive.ts (NEW)", "packages/platform/src/cli/commands/hive-host.ts (NEW)", "packages/platform/src/cli/commands/hive-read.ts (NEW)", "packages/platform/tests/integration/hive/hive-commands.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/cli/commands/hive-run.ts - HIVE-006's verb", "packages/platform/src/cli/commands/hive-lifecycle.ts - HIVE-008's verb", "packages/platform/src/hive/** - the hive process and router module belong to other tasks", "packages/archive/**", "packages/web/**"]}, "exclusive_resources": [], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-007", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t \"HIVE-HOST-NOT-SET\"", "expected": "exit 0: 4 commands × 2 settings each exit `2` with `host_not_set`, and the hive stays stopped", "positive_example": "with `HOLO_HIVE_HOST` unset or empty, each of `status --json`, `deliveries --json`, `start`, `stop` exits 2, prints `{\"error\":\"host_not_set\",\"setting\":\"HOLO_HIVE_HOST\"}` on stdout and `holo hive: host_not_set: HOLO_HIVE_HOST is not set, so no machine was contacted.` on stderr, and the private hive's label is still not loaded"}, {"gate": "AC-2", "phase": "task", "owner_task_id": "HIVE-007", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t \"HIVE-STATUS-READ\"", "expected": "exit 0: ten keys in order, `stopped`, roles matching `/model/info`, `\"waiting\": 0`, `hive_not_installed`, `not_running`", "positive_example": "on a never-started private home `status --json` exits 0 with exactly the status keys in order, `\"host\": \"inference1\"`, `\"state\": \"stopped\"`, `\"pid\": null`, `version` equal to the shipped release, `router.state` `ready` and roles equal to the router's keyed `/model/info` groups; `deliveries --json` exits 0 with `\"waiting\": 0` and `\"deliveries\": []`"}, {"gate": "AC-3", "phase": "task", "owner_task_id": "HIVE-007", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t \"HIVE-TRANSPORT-SAFE\"", "expected": "exit 0: `host_invalid`, `home_invalid`, exit `1` on the topic, and no planted file on either machine", "positive_example": "`HOLO_HIVE_HOST='-oProxyCommand=touch <tmp>/hive-injected'` exits 2 with `host_invalid` and the file is absent; a `HOLO_HIVE_HOME` with a quote exits 2 with `home_invalid`; `holo hive run \"x'; touch ~/hive-injected; echo '\"` exits 1 and `~/hive-injected` does not exist on the host"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-007", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/cli/holo.ts packages/platform/src/cli/commands/hive.ts packages/platform/src/cli/commands/hive-host.ts packages/platform/src/cli/commands/hive-read.ts packages/platform/tests/integration/hive/hive-commands.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-007", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-007", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN a never-started private hive home on `inference1` (`never_started_private_hive`) WHEN `status --json`, `deliveries --json`, `start` and `stop` run with `HOLO_HIVE_HOST` removed, then set empty, and status is read with the host set THEN each command exits `2` with `{\"error\":\"host_not_set\",\"setting\":\"HOLO_HIVE_HOST\"}` and the sentence `HOLO_HIVE_HOST is not set, so no machine was contacted`, no output holds a count or `inference1`, and the hive still reads `stopped` with 0 labels loaded", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/hive-commands.test.ts", "test_function": "HIVE-HOST-NOT-SET", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t \"HIVE-HOST-NOT-SET\"", "positive_example": "with `HOLO_HIVE_HOST` unset or empty, each of `status --json`, `deliveries --json`, `start`, `stop` exits 2, prints `{\"error\":\"host_not_set\",\"setting\":\"HOLO_HIVE_HOST\"}` on stdout and `holo hive: host_not_set: HOLO_HIVE_HOST is not set, so no machine was contacted.` on stderr, and the private hive's label is still not loaded", "red_input": "today `env -u HOLO_HIVE_HOST bin/holo hive status --json` prints `unknown command: hive` and exits 2", "test_tier": "e2e", "verification_service": "real `bin/holo hive` on the operator Mac over real SSH to `inference1`, against a never-started private hive home (release shipped, database migrated, no launch job) and the host's real keyed router", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real `bin/holo hive` on the operator Mac over real SSH to `inference1`, against a never-started private hive home (release shipped, database migrated, no launch job) and the host's real keyed router", "topology": "single-node", "negative_control": {"would_fail_if": ["an unset host defaults to `local`, so `status` reports the operator Mac's empty hive with `\"waiting\": 0`", "`start` runs before the host check, so the private label is loaded afterwards", "the refusal exits 0, so a script reads it as success", "the command is a stub printing canned JSON, so the host is never consulted"]}, "evidence": {"forms": ["stdout"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves every hive command checks the host setting first and contacts no machine when it is missing", "examples": []}, "cases": [{"start_ref": "never_started_private_hive", "action": {"actor": "cli_user", "steps": ["with `HOLO_HIVE_HOST` removed from the environment, run `bin/holo hive status --json`, `deliveries --json`, `start` and `stop`", "with the host set, run `holoHive(['status','--json'])` and `launchctl list` on the host"]}, "end_state": {"must_observe": ["each of the 4 commands exits `2`; `status --json` and `deliveries --json` stdout parse to exactly `{\"error\":\"host_not_set\",\"setting\":\"HOLO_HIVE_HOST\"}`", "each stderr holds `HOLO_HIVE_HOST is not set, so no machine was contacted`", "afterwards status reads `\"state\": \"stopped\"` and `launchctl list` holds 0 `fulcrum-hive.<run>` labels"], "must_not_observe": ["`\"waiting\"` or `\"failed\"` in any of the 4 outputs", "`inference1` in any of the 4 outputs (a default host)", "exit `0`", "`unknown command: hive`"]}}, {"start_ref": "never_started_private_hive", "action": {"actor": "cli_user", "steps": ["set `HOLO_HIVE_HOST=` (empty) and run the same 4 commands"]}, "end_state": {"must_observe": ["the same 4 answers: exit `2` and `host_not_set`"], "must_not_observe": ["exit `0`", "an empty stdout with exit `0`"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the same never-started home, with the shipped release, the migrated database and the host's keyed router (`never_started_private_hive`) WHEN `status --json` and `deliveries --json` run, the keyed `/model/info` is read on the host, then status runs against an absent home and against a fleet document copy with a dead router port THEN status prints the ten keys in order with `\"host\": \"inference1\"`, `\"state\": \"stopped\"`, `\"pid\": null`, the shipped `version` and each role true exactly when `/model/info` lists it; deliveries prints `\"waiting\": 0`; the absent home answers `hive_not_installed` with exit `1`; the dead port reads `not_running` with every role false", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/hive-commands.test.ts", "test_function": "HIVE-STATUS-READ", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t \"HIVE-STATUS-READ\"", "positive_example": "on a never-started private home `status --json` exits 0 with exactly the status keys in order, `\"host\": \"inference1\"`, `\"state\": \"stopped\"`, `\"pid\": null`, `version` equal to the shipped release, `router.state` `ready` and roles equal to the router's keyed `/model/info` groups; `deliveries --json` exits 0 with `\"waiting\": 0` and `\"deliveries\": []`", "red_input": "today `HOLO_HIVE_HOST=inference1 bin/holo hive status --json` prints `unknown command: hive` and exits 2", "test_tier": "e2e", "verification_service": "real `bin/holo hive` on the operator Mac over real SSH to `inference1`, against a never-started private hive home (release shipped, database migrated, no launch job) and the host's real keyed router", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real `bin/holo hive` on the operator Mac over real SSH to `inference1`, against a never-started private hive home (release shipped, database migrated, no launch job) and the host's real keyed router", "topology": "single-node", "negative_control": {"would_fail_if": ["status reads the operator Mac instead of the host, so `version` is null for an installed release", "the router is probed without the key, so `router.state` reads `not_running` while the router is up", "ssh's exit 127 for a missing release is rendered as an empty hive with `\"waiting\": 0`", "status is a stub printing canned JSON, so a dead router port still reads `ready`"]}, "evidence": {"forms": ["stdout"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves status and deliveries report the named host's real hive and router state in the fixed shape, and never a count when the host's hive cannot be read", "examples": []}, "cases": [{"start_ref": "never_started_private_hive", "action": {"actor": "cli_user", "steps": ["`holoHive(['status','--json'])`", "`holoHive(['deliveries','--json'])`", "read the keyed `/model/info` group list on the host in the same test"]}, "end_state": {"must_observe": ["status exits `0`; its top-level keys are exactly `host`, `state`, `pid`, `version`, `router`, `activeRuns`, `waiting`, `failed`, `missionTemplates`, `registeredJobs`, in that order", "`\"host\": \"inference1\"`, `\"state\": \"stopped\"`, `\"pid\": null`, `version` equal to the shipped release id, `router.state` `ready`, and each of `divergent`, `convergent`, `embed` true exactly when `/model/info` lists it", "deliveries exits `0` with keys `host`, `waiting`, `failed`, `delivered`, `deliveries` and `\"waiting\": 0`, `\"deliveries\": []`"], "must_not_observe": ["`4546`, `8003` or `127.0.0.1` in any output", "`FLEET_ROUTER_MASTER_KEY` or any `sk-` value", "`unknown command: hive`", "an empty `router.roles`"]}}, {"start_ref": "never_started_private_hive", "action": {"actor": "cli_user", "steps": ["run `holoHive(['status','--json'])` with `HOLO_HIVE_HOME=~/fulcrum-it/<run>-absent`"]}, "end_state": {"must_observe": ["exit `1` and stdout exactly `{\"error\":\"hive_not_installed\",\"host\":\"inference1\",\"home\":\"~/fulcrum-it/<run>-absent\"}`"], "must_not_observe": ["`\"waiting\": 0`", "exit `0`", "no error code"]}}, {"start_ref": "never_started_private_hive", "action": {"actor": "cli_user", "steps": ["write `HIVE_FLEET_CONFIG=<copy of ~/.fleet/config.json with router port 4598>` into the private `hive.env`", "`holoHive(['status','--json'])`"]}, "end_state": {"must_observe": ["exit `0`, `router.state` `not_running`, and `divergent`, `convergent`, `embed` all false"], "must_not_observe": ["`4598` or `127.0.0.1` in the output", "`router.state` `ready`", "an empty `router` object"]}}]}, "maps_to_ac": null}, {"id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the same never-started home (`never_started_private_hive`) WHEN a host of `-oProxyCommand=touch <tmp>/hive-injected`, a home with a quote, and a topic with a quote and `touch ~/hive-injected` are tried THEN the host answers `host_invalid` and the home `home_invalid`, both with exit `2`; the topic run exits `1`; neither `<tmp>/hive-injected` nor `~/hive-injected` on the host exists", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/hive-commands.test.ts", "test_function": "HIVE-TRANSPORT-SAFE", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t \"HIVE-TRANSPORT-SAFE\"", "positive_example": "`HOLO_HIVE_HOST='-oProxyCommand=touch <tmp>/hive-injected'` exits 2 with `host_invalid` and the file is absent; a `HOLO_HIVE_HOME` with a quote exits 2 with `home_invalid`; `holo hive run \"x'; touch ~/hive-injected; echo '\"` exits 1 and `~/hive-injected` does not exist on the host", "red_input": "today `HOLO_HIVE_HOST='-oProxyCommand=touch <tmp>/hive-injected' bin/holo hive status --json` prints `unknown command: hive`; no setting is validated", "test_tier": "e2e", "verification_service": "real `bin/holo hive` on the operator Mac over real SSH to `inference1`, against a never-started private hive home (release shipped, database migrated, no launch job) and the host's real keyed router", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real `bin/holo hive` on the operator Mac over real SSH to `inference1`, against a never-started private hive home (release shipped, database migrated, no launch job) and the host's real keyed router", "topology": "single-node", "negative_control": {"would_fail_if": ["the host value reaches ssh as an option, so the ProxyCommand creates the local file", "the home value is pasted into the remote command, so the host's shell creates `~/hive-injected`", "the run topic is pasted into the remote command line instead of stdin, so the host's shell runs it", "validation is a stub that accepts every value, so `host_invalid` never appears"]}, "evidence": {"forms": ["stdout", "file_artifact"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves no operator-supplied value can become an ssh option or a shell command on either machine", "examples": []}, "cases": [{"start_ref": "never_started_private_hive", "action": {"actor": "cli_user", "steps": ["run `bin/holo hive status --json` with `HOLO_HIVE_HOST='-oProxyCommand=touch <tmp>/hive-injected'`", "check `<tmp>/hive-injected` on the operator Mac"]}, "end_state": {"must_observe": ["exit `2` and stdout exactly `{\"error\":\"host_invalid\",\"setting\":\"HOLO_HIVE_HOST\"}`", "`test -e <tmp>/hive-injected` exits `1`"], "must_not_observe": ["exit `0`", "the file `<tmp>/hive-injected` present", "no error code"]}}, {"start_ref": "never_started_private_hive", "action": {"actor": "cli_user", "steps": ["run `holoHive(['status','--json'])` with `HOLO_HIVE_HOME=\"~/x'; touch ~/hive-injected; '\"`", "`ssh inference1 test -e ~/hive-injected`"]}, "end_state": {"must_observe": ["exit `2` and stdout exactly `{\"error\":\"home_invalid\",\"setting\":\"HOLO_HIVE_HOME\"}`", "the ssh test exits `1`"], "must_not_observe": ["exit `0`", "`~/hive-injected` present on the host", "no error code"]}}, {"start_ref": "never_started_private_hive", "action": {"actor": "cli_user", "steps": ["`holoHive(['run',\"x'; touch ~/hive-injected; echo '\"])` on the never-started home", "`ssh inference1 test -e ~/hive-injected`"]}, "end_state": {"must_observe": ["exit `1` (`hive_not_running`, or `verb_unavailable` before HIVE-006 lands)", "the ssh test exits `1`"], "must_not_observe": ["exit `0`", "`~/hive-injected` present on the host", "an empty stderr"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`holo hive status --json` exits 2 with `host_not_set` when `HOLO_HIVE_HOST` is unset.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t \"HIVE-HOST-NOT-SET\"", "positive_example": "stdout `{\"error\": \"host_not_set\", \"setting\": \"HOLO_HIVE_HOST\"}` and exit `2`"}, {"id": "TC-2", "type": "test_criterion", "description": "`holo hive status --json` prints its ten keys in the fixed order for a never-started hive.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t \"HIVE-STATUS-READ\"", "positive_example": "keys `host, state, pid, version, router, activeRuns, waiting, failed, missionTemplates, registeredJobs` with `\"state\": \"stopped\"`"}, {"id": "TC-3", "type": "test_criterion", "description": "Each of `divergent`, `convergent` and `embed` in `router.roles` is true exactly when the keyed `/model/info` lists it.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t \"HIVE-STATUS-READ\"", "positive_example": "`router.roles` `{\"divergent\": true, \"convergent\": true, \"embed\": true}` while `/model/info` lists 13 groups"}, {"id": "TC-4", "type": "test_criterion", "description": "`holo hive status --json` exits 1 with `hive_not_installed` when the home has no release.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t \"HIVE-STATUS-READ\"", "positive_example": "stdout `{\"error\": \"hive_not_installed\", \"host\": \"inference1\", \"home\": \"~/fulcrum-it/<run>-absent\"}`"}, {"id": "TC-5", "type": "test_criterion", "description": "A `HOLO_HIVE_HOST` beginning with `-o` exits 2 with `host_invalid` and runs no command.", "maps_to_ac": "AC-3", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t \"HIVE-TRANSPORT-SAFE\"", "positive_example": "`<tmp>/hive-injected` is absent after `HOLO_HIVE_HOST='-oProxyCommand=touch <tmp>/hive-injected'`"}]}
-->
