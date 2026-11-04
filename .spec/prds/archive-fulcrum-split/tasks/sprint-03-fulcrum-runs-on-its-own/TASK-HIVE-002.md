# HIVE-002 — Prepare inference1 as the hive's host and ship a release to it

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: A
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

**Problem.** `inference1` has no hive: nothing listens on `127.0.0.1:5433`, there is no `~/fulcrum`, and nothing can put a Holocron tree there except the August clone at `~/Projects/holocron`. Its non-interactive SSH PATH has no `/opt/homebrew/bin`, so `bun`, `psql` and `pnpm` resolve only by absolute path.

**Why it matters.** Every hive flow runs on this host. Gate step 12 reads the database `fulcrum` on `127.0.0.1:5433`, gate step 26 ships an update with `scripts/hive-release.sh` while the hive is stopped, and HIVE-004, HIVE-008, HIVE-009 and HIVE-010 ship the candidate tree through the same script.

**Current.** No file under `scripts/` names `HOLO_HIVE_HOST`; `scripts/install-launchd.sh` installs the device's own `holocron-*` jobs on the machine it runs on; `holocron-postgres.plist` is a Postgres 18 LaunchAgent template with `@PG_BIN@`, `@PGDATA@` and `@HOME@` placeholders.

**Desired.** One idempotent prepare script and one release script, both driven from the operator's machine over SSH: after them `inference1` runs a loopback-only Postgres 18 for the hive under its own launch job, and `~/fulcrum/current` is a runnable release of the candidate tree.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Drive both scripts from the operator's machine over `ssh -T -o BatchMode=yes -o ConnectTimeout=10 "$HOLO_HIVE_HOST"`; exit 2 with `host_not_set` when `HOLO_HIVE_HOST` is unset, and call every host binary by absolute path (`/opt/homebrew/opt/postgresql@18/bin/…`, `/opt/homebrew/bin/pnpm`, `$HOME/.bun/bin/bun`).
- MUST: Make `hive-host-prepare.sh` idempotent: each step checks before it acts (cluster directory, launch job loaded, database, extension, `hive.env` content), and a second run changes nothing and exits 0.
- MUST: Bind the cluster to `listen_addresses='127.0.0.1'`, `port=5433`, with `pg_hba.conf` trusting only the host user over the Unix socket and `127.0.0.1/32`.
- MUST: Make `hive-release.sh` print exactly `released <id> to <host>` on success, where `<id>` defaults to `git rev-parse --short HEAD` (with `--worktree`, the worktree's HEAD plus `-wt`) and `<host>` is the value of `HOLO_HIVE_HOST`; repoint `<home>/current` by renaming a new link over the old one with rename(2) semantics.
- NEVER: Print, copy or write a secret: `hive.env` holds `DATABASE_URL=postgres://127.0.0.1:5433/fulcrum` and `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp` and nothing else.
- NEVER: Start, stop, load or migrate anything in `hive-release.sh`; it ships files and installs dependencies only.
- NEVER: Touch `~/Projects/holocron`, the leftover `holocron-postgres` cluster on 5432, or any `holocron-*`, `rogueone.*`, `com.justnr.omlx` or `com.justinrich.fleet-router` launch job on the host.
- NEVER: Use BSD `mv` to swap the `current` link: it follows a link that points at a directory and moves the new link inside the old release.
- STRICTLY: The test ships only to a private home `~/fulcrum-it/<run>` and reads a private database `fulcrum_it_<run>`; it never writes `~/fulcrum` or the database `fulcrum`, and it removes the home and drops the database on every terminal path.
- STRICTLY: Name the one case `HIVE-HOST-PREPARE` at the start of its `it()` title, and fail closed when `PLATFORM_IT` is not `1` or `inference1` does not answer; never skip.

## SPECIFICATION

**Objective:** Prepare `inference1` once as the hive's host and give the operator one command that ships a runnable release of the candidate tree there without starting anything.

**Success state:** `ssh inference1 '/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d fulcrum -Atc "select 1"'` prints `1`; `launchctl list` on the host holds one `fulcrum-postgres`; `HIVE-HOST-PREPARE` passes: `HOLO_HIVE_HOST=inference1 HOLO_HIVE_HOME=~/fulcrum-it/<run> bash scripts/hive-release.sh --id <run>-a` prints `released <run>-a to inference1`, `current` ends `releases/<run>-a` and then `releases/<run>-b`, `current/bin/holo --help` prints `holo — holocron operator CLI`, the database `fulcrum` has the `vector` extension, and no launch job containing `<run>` was loaded.

## WHY REQUIRED

Every hive flow (FLOW-HIVE01-offline-run, -outbound-only, -lifecycle-independent, -models-from-pool-only) runs on `inference1`, which today has no hive Postgres cluster, no hive home and no way to receive a release. Gate step 12 reads the host database and gate step 26 ships an update.

## IMPLEMENTATION STEPS

1. Write `packages/platform/deploy/launchd/fulcrum-postgres.plist` from `holocron-postgres.plist`: label `fulcrum-postgres`, program `@PG_BIN@/postgres -D @PGDATA@`, RunAtLoad, KeepAlive, ThrottleInterval 5, logs under `@HOME@/Library/Logs/fulcrum/`, absolute PATH `@PG_BIN@:/usr/bin:/bin:/usr/sbin:/sbin`.
2. Write `scripts/hive-host-prepare.sh` (bash, `set -euo pipefail`, reads `HOLO_HIVE_HOST`): over SSH, check `/opt/homebrew/opt/postgresql@18/bin/postgres --version` prints 18 and stop with a named error when it does not; `initdb -D ~/fulcrum-pg -E UTF8 --auth-local=trust --auth-host=reject` when the directory is absent; write `listen_addresses = '127.0.0.1'` and `port = 5433` into `postgresql.conf` and a `host all <user> 127.0.0.1/32 trust` line into `pg_hba.conf`; render the plist into `~/Library/LaunchAgents/fulcrum-postgres.plist` (`@PG_BIN@`, `@PGDATA@`, `@HOME@`) and `launchctl bootstrap gui/$(id -u)` it when it is not loaded; wait for `pg_isready -h 127.0.0.1 -p 5433`; `createdb fulcrum` and `CREATE EXTENSION IF NOT EXISTS vector` when absent; write `~/fulcrum/hive.env` with the two lines in CRITICAL CONSTRAINTS. Print one line per step: `created …` or `already present …`.
3. Write `scripts/hive-release.sh [--id <id>] [--worktree <path>]` (reads `HOLO_HIVE_HOST`, `HOLO_HIVE_HOME` default `~/fulcrum`): without `--worktree`, stream `git archive --format=tar HEAD` into `ssh … 'mkdir -p <home>/releases/<id> && tar -x -C <home>/releases/<id>'`; with `--worktree`, stream `git -C <path> ls-files -z --cached --others --exclude-standard` through `tar --null -T - -c` the same way, so tracked and modified files ship; refuse an `<id>` that already exists under `releases/`; on the host run `/opt/homebrew/bin/pnpm install --frozen-lockfile --filter 'platform...'` in the release (the platform package is named `platform`); then `ln -s releases/<id> <home>/current.next` and rename it over `<home>/current` with rename(2) (for example `$HOME/.bun/bin/bun -e` calling `fs.renameSync`); print `released <id> to <host>`.
4. Run `HOLO_HIVE_HOST=inference1 bash scripts/hive-host-prepare.sh` once, then a second time to see it change nothing, then `HOLO_HIVE_HOST=inference1 bash scripts/hive-release.sh` to ship the first release to `~/fulcrum`; keep all three outputs.
5. Write `packages/platform/tests/integration/hive/host-prepare.test.ts` with one case `HIVE-HOST-PREPARE`: create `fulcrum_it_<run>` with `createdb` on the host, ship twice to `~/fulcrum-it/<run>` (`--id <run>-a`, then `--id <run>-b`), read `current` and `--help` and the `vector` extension over SSH, list `launchctl list` for `<run>`, then remove the home and drop the database in `afterAll`.
6. Run the test and the lint, typecheck and boundaries gates, and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **bare_host_home** (cli): `inference1` after `scripts/hive-host-prepare.sh` ran: the `fulcrum-postgres` launch job answers on 127.0.0.1:5433; the test created an empty private database `fulcrum_it_<run>` with `createdb` and has no `~/fulcrum-it/<run>` directory yet.
  - 0 entries under `~/fulcrum-it/<run>`
  - 0 tables in `fulcrum_it_<run>`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A release of the candidate tree lands under the hive home, runnable, and nothing starts [PRIMARY]

**GIVEN** `inference1` after `hive-host-prepare.sh` ran, with an empty private database `fulcrum_it_<run>` and no `~/fulcrum-it/<run>` (`bare_host_home`)  
**WHEN** the operator machine runs `scripts/hive-release.sh` twice against the private home, with ids `<run>-a` and `<run>-b`  
**THEN** each run prints `released <id> to inference1`, `current` names the newest release, its `bin/holo --help` runs on the host, the database `fulcrum` has `vector`, and no launch job for `<run>` is loaded

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/host-prepare.test.ts` |
| Test function | `HIVE-HOST-PREPARE` |
| Tier | `integration` |
| Verification service | real `inference1` over real SSH: its launchd, its Postgres 18 cluster on 127.0.0.1:5433, and a real release tree with real `pnpm install` |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t "HIVE-HOST-PREPARE"` |
| Positive example | `HOLO_HIVE_HOST=inference1 HOLO_HIVE_HOME=~/fulcrum-it/r1 bash scripts/hive-release.sh --id r1-a` prints `released r1-a to inference1` and `readlink ~/fulcrum-it/r1/current` ends `releases/r1-a` |
| RED input | today `bash scripts/hive-release.sh` fails `No such file or directory`, and `ssh inference1 '/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d fulcrum -c "select 1"'` cannot connect |

SCENARIO_SUMMARY: The real release script ships the worktree twice over SSH to a private home; `current`, a host-side `holo --help`, the `vector` extension and the host's loaded launch jobs are read back.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- `ssh inference1 '/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d fulcrum -Atc "select 1"'` prints `1`.
- `ssh inference1 'launchctl list | grep -c fulcrum-postgres'` prints `1`.
- `ssh inference1 'readlink ~/fulcrum/current'` names the release the script printed, and `~/fulcrum/current/bin/holo --help` exits 0 on the host.
- A second `hive-host-prepare.sh` run prints only `already present` lines and exits 0.
- `ssh inference1 'lsof -nP -iTCP:5433 -sTCP:LISTEN'` shows only `127.0.0.1:5433`.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | `scripts/hive-release.sh` prints `released <id> to inference1` when it ships to a private home. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t "HIVE-HOST-PREPARE"` | `released r1-a to inference1` |
| TC-2 | `<home>/current` names the newest release after a second release ships. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t "HIVE-HOST-PREPARE"` | `readlink ~/fulcrum-it/r1/current` ends `releases/r1-b` |
| TC-3 | `<home>/current/bin/holo --help` prints `holo — holocron operator CLI` on the host after a release. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t "HIVE-HOST-PREPARE"` | the first line of `--help` read over SSH is `holo — holocron operator CLI` |
| TC-4 | No launch job whose label contains `<run>` is loaded on the host after the releases ship. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t "HIVE-HOST-PREPARE"` | `launchctl list | grep -c <run>` prints `0` |

## READING LIST (canonical pattern first)

- `packages/platform/deploy/launchd/holocron-postgres.plist` :1-43 - the Postgres 18 LaunchAgent template and its @PG_BIN@ / @PGDATA@ / @HOME@ placeholders, the shape fulcrum-postgres.plist copies
- `scripts/install-launchd.sh` :60-160 - placeholder substitution with portable sed, bootout/bootstrap in the gui domain
- `bin/holo` :1-53 - how a release tree's bin/holo finds its root and its node_modules
- `packages/platform/src/cli/holo.ts` :388-395 - the --help first line the test reads
- `packages/platform/package.json` :1-10 - the package is named `platform`, so the pnpm filter is `platform...`
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :37-83 - host, loopback rules, supervision, and what preparing a host once means

## GUARDRAILS

**WRITE-ALLOWED**

- scripts/hive-host-prepare.sh (NEW)
- scripts/hive-release.sh (NEW)
- packages/platform/deploy/launchd/fulcrum-postgres.plist (NEW)
- packages/platform/tests/integration/hive/host-prepare.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/** - this task adds no product code
- packages/archive/**
- packages/web/**
- scripts/install-launchd.sh - the device's own launch jobs stay as they are

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **provide**: `scripts/hive-host-prepare.sh`: idempotent preparation of `HOLO_HIVE_HOST`: the `~/fulcrum-pg` Postgres 18 cluster on `127.0.0.1:5433` under the `fulcrum-postgres` launch job, the empty database `fulcrum` with pgvector, and `~/fulcrum/hive.env` naming `DATABASE_URL` and `FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp`
- **provide**: `scripts/hive-release.sh [--id <release-id>] [--worktree <path>]`: ships the candidate tree to `<HOLO_HIVE_HOME>/releases/<id>` on `HOLO_HIVE_HOST`, installs its dependencies there, repoints `<home>/current`, prints `released <id> to <host>`, and starts, stops or migrates nothing
- **provide**: `packages/platform/deploy/launchd/fulcrum-postgres.plist`: the cluster's LaunchAgent template (RunAtLoad, KeepAlive, absolute paths)
- **provide**: the production host `inference1` prepared once and holding a first release under `~/fulcrum/current`
- **consume**: the host `inference1` reached by its SSH alias, with Homebrew postgresql@18, pgvector and Bun installed (observed 2026-11-04)
- **consume**: the launchd install pattern of `scripts/install-launchd.sh` and `holocron-postgres.plist`
- **boundary_contract**: the release script needs no archive deploy, setting or key, and starts, stops or migrates nothing
- **boundary_contract**: the hive's Postgres listens on loopback only, port 5433, beside and apart from the leftover `holocron-postgres` on 5432
- **boundary_contract**: `hive.env` holds addresses only, never a secret value
- **boundary_contract**: the host clone `~/Projects/holocron` on `inference1` is not a release source and is not touched

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Inference host)
- packages/platform/deploy/launchd/holocron-postgres.plist
- scripts/install-launchd.sh

**Interaction notes**

- ORDER: plist template, prepare script, release script, run prepare twice and ship the first release, then the test.
- RED input, for the record (TDD_MODE skipped): today `bash scripts/hive-release.sh` fails `No such file or directory`, and `ssh inference1 '/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d fulcrum -c "select 1"'` cannot connect.
- The non-interactive SSH PATH on `inference1` lacks `/opt/homebrew/bin` and `~/.bun/bin`; every host command names its binary by absolute path.
- `inference1` had 48 GB free on 2026-11-04. Each release with its dependencies takes a few GB; this task prunes nothing, and the test removes its own private home.
- Survivor migrations are applied later by HIVE-009's copy and by `holo hive start` (HIVE-008); this task only creates the empty database with `vector`.

**Pattern:**

```bash
# scripts/hive-release.sh — the ship and the swap, run from the operator's machine
: "${HOLO_HIVE_HOST:?host_not_set}"
HOME_DIR="${HOLO_HIVE_HOME:-~/fulcrum}"
ssh -T -o BatchMode=yes -o ConnectTimeout=10 "$HOLO_HIVE_HOST" "test ! -e $HOME_DIR/releases/$ID" || { echo "release $ID already exists" >&2; exit 1; }
git archive --format=tar HEAD | ssh -T -o BatchMode=yes "$HOLO_HIVE_HOST" "mkdir -p $HOME_DIR/releases/$ID && tar -x -C $HOME_DIR/releases/$ID"
ssh -T -o BatchMode=yes "$HOLO_HIVE_HOST" "cd $HOME_DIR/releases/$ID && /opt/homebrew/bin/pnpm install --frozen-lockfile --filter 'platform...' >/dev/null && ln -sfn releases/$ID $HOME_DIR/current.next && \$HOME/.bun/bin/bun -e 'require(\"fs\").renameSync(process.argv.at(-2), process.argv.at(-1))' $HOME_DIR/current.next $HOME_DIR/current"
echo "released $ID to $HOLO_HIVE_HOST"
```

**Pattern source:** scripts/install-launchd.sh:60-160 (launchd and substitution conventions); the swap is new

**Anti-pattern:** Pulling on the host from `~/Projects/holocron`; `mv current.next current` (follows the old link); writing a key into `hive.env`; binding Postgres to `*`; starting the hive or migrating from the release script; a test that writes `~/fulcrum`.

## AGENT INSTRUCTIONS (TDD Flow)

TDD_MODE is skipped for this INFRA task, but write the test first and keep its first failing run (the script does not exist) under `.tmp/HIVE-002/`. Then write the plist, the two scripts, prepare the real host and ship the first release, and run the test until it passes. Preparing `inference1` changes a real machine: run it once, keep the output, and stop and report if the host's postgresql@18 or pgvector is missing rather than installing anything.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t "HIVE-HOST-PREPARE"` | exit 0: both releases print `released <id> to inference1`, `current` ends `releases/<run>-b`, `--help` prints `holo — holocron operator CLI`, the extension query prints `vector`, and no `<run>` label is loaded | `HOLO_HIVE_HOST=inference1 HOLO_HIVE_HOME=~/fulcrum-it/r1 bash scripts/hive-release.sh --id r1-a` prints `released r1-a to inference1` and `readlink ~/fulcrum-it/r1/current` ends `releases/r1-a` |
| host database answers (gate step 12 precondition) | `ssh inference1 '/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d fulcrum -Atc "select 1"'` | prints `1` | the prepared cluster answers `1` on loopback port 5433 |
| cluster launch job loaded | `ssh inference1 'launchctl list | grep -c fulcrum-postgres'` | prints `1` | one `fulcrum-postgres` label is loaded in the host user domain |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/hive/host-prepare.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The hive's host layout, its Postgres launch job and the release it runs from are the Mastra hive's runtime ground; the mastra implementer owns how the hive is shipped and where it lives.

## EVIDENCE GATES

- the two prepare runs (first and idempotent second) and the first release output under `.tmp/HIVE-002/`
- the test run output
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the cluster listens only on `127.0.0.1:5433` and runs under `fulcrum-postgres` with RunAtLoad and KeepAlive
- `hive.env` holds the two address lines and no secret
- the release script repoints `current` with a rename, never `mv`, and loads, starts and migrates nothing
- a second prepare run changes nothing
- the test writes only `~/fulcrum-it/<run>` and `fulcrum_it_<run>` and removes both
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** HIVE-004, HIVE-010

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/INFRA-TASK-TEMPLATE.md

## NOTES

- The record's step named the pnpm filter `@holocron/platform...`; the platform package is named `platform` (`packages/platform/package.json`), so the filter is `platform...`. A filter that matches nothing installs nothing and `holo --help` fails on a missing module.
- Migrations were taken out of the release script in fusion: they apply in HIVE-009's copy (an empty target) and in `holo hive start` (HIVE-008), never at ship time.
- `FULCRUM_ARCHIVE_URL` is the one archive address setting (fusion F2); this sprint writes the dead address `http://127.0.0.1:9/mcp`. DLV-001 owns the `ARCHIVE_DOOR_NOT_SET` refusal when it is missing.
- surface_policy is null: this is an integration-tier task-local proof of host preparation, not a hive surface test.
- Open owner questions this task waits on: none. It changes `inference1` by adding a cluster and a launch job beside the leftovers HIVE-003 retires.
- The `why_required` gate step numbers are updated to the frozen 40-step list (step 12 reads the database, step 26 ships an update).

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-002", "repo": "holocron", "tdd_mode": "skipped", "verification_policy": {"requires_tests": false, "requires_red_evidence": false, "requires_seeded_evidence": true}, "fixtures": {"bare_host_home": {"description": "`inference1` after `scripts/hive-host-prepare.sh` ran: the `fulcrum-postgres` launch job answers on 127.0.0.1:5433; the test created an empty private database `fulcrum_it_<run>` with `createdb` and has no `~/fulcrum-it/<run>` directory yet.", "seed_method": "cli", "records": ["0 entries under `~/fulcrum-it/<run>`", "0 tables in `fulcrum_it_<run>`"]}}, "guardrails": {"write_allowed": ["scripts/hive-host-prepare.sh (NEW)", "scripts/hive-release.sh (NEW)", "packages/platform/deploy/launchd/fulcrum-postgres.plist (NEW)", "packages/platform/tests/integration/hive/host-prepare.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/** - this task adds no product code", "packages/archive/**", "packages/web/**", "scripts/install-launchd.sh - the device's own launch jobs stay as they are"]}, "exclusive_resources": [], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-002", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t \"HIVE-HOST-PREPARE\"", "expected": "exit 0: both releases print `released <id> to inference1`, `current` ends `releases/<run>-b`, `--help` prints `holo — holocron operator CLI`, the extension query prints `vector`, and no `<run>` label is loaded", "positive_example": "`HOLO_HIVE_HOST=inference1 HOLO_HIVE_HOME=~/fulcrum-it/r1 bash scripts/hive-release.sh --id r1-a` prints `released r1-a to inference1` and `readlink ~/fulcrum-it/r1/current` ends `releases/r1-a`"}, {"gate": "host database answers (gate step 12 precondition)", "phase": "task", "owner_task_id": "HIVE-002", "command": "ssh inference1 '/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d fulcrum -Atc \"select 1\"'", "expected": "prints `1`", "positive_example": "the prepared cluster answers `1` on loopback port 5433"}, {"gate": "cluster launch job loaded", "phase": "task", "owner_task_id": "HIVE-002", "command": "ssh inference1 'launchctl list | grep -c fulcrum-postgres'", "expected": "prints `1`", "positive_example": "one `fulcrum-postgres` label is loaded in the host user domain"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-002", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/hive/host-prepare.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-002", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-002", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN `inference1` after `hive-host-prepare.sh` ran, with an empty private database `fulcrum_it_<run>` and no `~/fulcrum-it/<run>` (`bare_host_home`) WHEN the operator machine runs `scripts/hive-release.sh` twice against the private home, with ids `<run>-a` and `<run>-b` THEN each run prints `released <id> to inference1`, `current` names the newest release, its `bin/holo --help` runs on the host, the database `fulcrum` has `vector`, and no launch job for `<run>` is loaded", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/host-prepare.test.ts", "test_function": "HIVE-HOST-PREPARE", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t \"HIVE-HOST-PREPARE\"", "positive_example": "`HOLO_HIVE_HOST=inference1 HOLO_HIVE_HOME=~/fulcrum-it/r1 bash scripts/hive-release.sh --id r1-a` prints `released r1-a to inference1` and `readlink ~/fulcrum-it/r1/current` ends `releases/r1-a`", "red_input": "today `bash scripts/hive-release.sh` fails `No such file or directory`, and `ssh inference1 '/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d fulcrum -c \"select 1\"'` cannot connect", "test_tier": "integration", "verification_service": "real `inference1` over real SSH: its launchd, its Postgres 18 cluster on 127.0.0.1:5433, and a real release tree with real `pnpm install`", "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "real `inference1` over real SSH: its launchd, its Postgres 18 cluster on 127.0.0.1:5433, and a real release tree with real `pnpm install`", "topology": "single-node", "negative_control": {"would_fail_if": ["the release script only copies files and never repoints `current`, so `readlink` still names the previous release", "the prepare script binds Postgres to `*`, so `lsof` shows a non-loopback listener on 5433", "dependencies are not installed in the release, so `<home>/current/bin/holo --help` fails with a missing module", "the release script is a stub that prints `released` without copying, so `current` is absent"]}, "evidence": {"forms": ["stdout", "db_query"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves a release of the candidate tree lands on the host under the hive home, runnable, without starting anything", "examples": ["a bash script piping `git archive` over SSH and an atomic `ln -sfn`"]}, "cases": [{"start_ref": "bare_host_home", "action": {"actor": "cli_user", "steps": ["`HOLO_HIVE_HOST=inference1 HOLO_HIVE_HOME=~/fulcrum-it/<run> bash scripts/hive-release.sh --id <run>-a`", "`ssh inference1 'readlink ~/fulcrum-it/<run>/current; PATH=/opt/homebrew/bin:$PATH ~/fulcrum-it/<run>/current/bin/holo --help | head -1'`", "`ssh inference1 '/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d fulcrum -Atc \"select extname from pg_extension where extname = \\$\\$vector\\$\\$\"'`", "ship again with `--id <run>-b` and read `current` again"]}, "end_state": {"must_observe": ["the script prints `released <run>-a to inference1`", "`current` ends `releases/<run>-a`, then `releases/<run>-b`", "`--help` prints `holo — holocron operator CLI`", "the extension query prints `vector`"], "must_not_observe": ["`current` missing", "an empty extension list", "a loaded label containing `<run>` after the release (nothing was started)"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`scripts/hive-release.sh` prints `released <id> to inference1` when it ships to a private home.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t \"HIVE-HOST-PREPARE\"", "positive_example": "`released r1-a to inference1`"}, {"id": "TC-2", "type": "test_criterion", "description": "`<home>/current` names the newest release after a second release ships.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t \"HIVE-HOST-PREPARE\"", "positive_example": "`readlink ~/fulcrum-it/r1/current` ends `releases/r1-b`"}, {"id": "TC-3", "type": "test_criterion", "description": "`<home>/current/bin/holo --help` prints `holo — holocron operator CLI` on the host after a release.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t \"HIVE-HOST-PREPARE\"", "positive_example": "the first line of `--help` read over SSH is `holo — holocron operator CLI`"}, {"id": "TC-4", "type": "test_criterion", "description": "No launch job whose label contains `<run>` is loaded on the host after the releases ship.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t \"HIVE-HOST-PREPARE\"", "positive_example": "`launchctl list | grep -c <run>` prints `0`"}]}
-->
