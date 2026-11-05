# HIVE-003 — Retire the leftover Holocron stack on inference1 after the owner's answer

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Assignee: mastra-implementer
> Priority: P0
> Repo: holocron
> Repo Root: /Users/justinrich/Projects/holocron

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** On 2026-11-04 `inference1` still runs eight `holocron-*` launch jobs (backup-alert-sweep, mastra, docker-disk-guard, base-backup, wal-archive, zerocache, postgres, scheduler). `holocron-mastra` serves `:4111` from the August clone `~/Projects/holocron` at `1fdea17b`, and a 50 GB Postgres 18 data directory runs with `archive_mode=always`.

**Why it matters.** Risk 25 makes their retirement a blocking precondition: a leftover that answers on the host can serve a hive call or confuse the hive's checks, and FLOW-HIVE01-models-from-pool-only fails if any process other than the host's router answers. Gate step 1 expects `0` loaded `holocron-*` jobs, `1` rogueone proxy, and `000` from `:4111`.

**Current.** Nothing lists or retires these items; `scripts/install-launchd.sh --unload` boots out four `holocron-*` labels on the machine it runs on, which is the device's own installer, not a remote retirement.

**Desired.** An inventory the owner reads, and a retirement that acts only on what the owner approved, leaving the other systems' jobs and the hive's own cluster loaded and the fleet router answering.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Write the inventory first and remove nothing until the owner's approved list exists; `retire` refuses with `LEFTOVERS_NOT_APPROVED` and exit 2 when `--approved` is missing or names a file that does not exist.
- MUST: Act in `retire` only on lines of the approved file that are a `holocron-*` launch label or a path the inventory listed; any other line is refused by name and nothing runs.
- MUST: Make `retire` idempotent: an item already retired prints `already retired: <item>` and the run exits 0.
- MUST: Prove in the test that the keyed fleet router answers `200` before and after `retire`, reading its port from `~/.fleet/config.json` and its key from `~/.config/fleet/router.env` inside the host's own shell.
- NEVER: Touch `rogueone.local-loop-fleet-proxy`, `com.justnr.omlx`, `com.justinrich.fleet-router`, `fulcrum-postgres`, or anything under `~/fulcrum*`.
- NEVER: Delete anything: a retired plist moves to `~/Library/LaunchAgents/retired-<date>/`, an approved data directory or clone moves to `~/holocron-retired-<date>/` on the same volume.
- NEVER: Print the router key or any secret; the test's host commands keep the key inside the remote shell.
- NEVER: Run `retire` outside the owner's window or before the owner's answer.
- STRICTLY: Name the one case `HIVE-LEFTOVERS-RETIRED` at the start of its `it()` title, and fail closed when `PLATFORM_IT` is not `1`, `inference1` does not answer, or the approved file is missing; never skip.
- STRICTLY: Write the inventory to `.tmp/sprint-03-fulcrum-runs-on-its-own/inference1-leftovers.txt`; the orchestrator writes the owner's answer beside it as `inference1-leftovers.approved.txt`.

## SPECIFICATION

**Objective:** Retire, with the owner's approval, the leftover Holocron stack on `inference1` so that nothing but the fleet router and the hive's own processes can answer a hive call there.

**Success state:** `HIVE-LEFTOVERS-RETIRED` passes: on `inference1`, `launchctl list` holds `0` `holocron-*` labels, `1` `rogueone.local-loop-fleet-proxy` and `1` `com.justnr.omlx`; `127.0.0.1:4111/health` prints `000`; the keyed router answers `200` before and after an idempotent `retire`. Gate step 1 prints `0`, `1`, `000`.

## WHY REQUIRED

FLOW-HIVE01-models-from-pool-only fails if any other process on the host answers a hive call; on `inference1` eight `holocron-*` launch jobs still run an August clone on `:4111` and a scheduler, and risk 25 makes their retirement a blocking precondition for the hive (gate step 1).

## IMPLEMENTATION STEPS

1. Write `scripts/hive-host-leftovers.sh` (bash, `set -euo pipefail`, reads `HOLO_HIVE_HOST`, exit 2 `host_not_set` when unset) with two verbs. `inventory`: over `ssh -T -o BatchMode=yes` list each `holocron-*` label from `launchctl list` with the `ProgramArguments` of its plist in `~/Library/LaunchAgents`, the leftover cluster's data directory with `du -sh` and its database names (`/opt/homebrew/opt/postgresql@18/bin/psql -p 5432 -Atc 'select datname from pg_database'`), the clone `~/Projects/holocron` with `git -C … rev-parse --short HEAD` and `du -sh`, and `lsof -nP -iTCP:4111 -iTCP:5432 -sTCP:LISTEN`; print it and write it to `.tmp/sprint-03-fulcrum-runs-on-its-own/inference1-leftovers.txt`. It changes nothing on the host.
2. Run `inventory` against `inference1` and hand the file to the orchestrator for the owner's answer. Stop here until the approved file exists.
3. `retire --approved <file>`: read one item per line; refuse the whole run when any line is neither a `holocron-*` label nor a path in the inventory, or names a protected label or `~/fulcrum*`. For each label: `launchctl bootout gui/$(id -u)/<label>` and move its plist to `~/Library/LaunchAgents/retired-<yyyymmdd>/`. For each path: stop what serves from it first (its label is in the same file), then `mv` it to `~/holocron-retired-<yyyymmdd>/`. Print `retired: <item>` or `already retired: <item>` per line.
4. Inside the owner's window, run `retire --approved .tmp/sprint-03-fulcrum-runs-on-its-own/inference1-leftovers.approved.txt` once and keep the output.
5. Write `packages/platform/tests/integration/hive/host-leftovers.test.ts` with one case `HIVE-LEFTOVERS-RETIRED`: probe the keyed router on the host (`. ~/.config/fleet/router.env` and the port from `~/.fleet/config.json`, printing only the status code), run `retire` again with the approved file (a no-op), probe the router again, then count the labels and probe `:4111/health` over SSH.
6. Run the test and the lint, typecheck and boundaries gates, and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **host_with_leftovers** (recorded_external): `inference1` as read on 2026-11-04 before retirement: 8 `holocron-*` labels loaded (backup-alert-sweep, mastra, docker-disk-guard, base-backup, wal-archive, zerocache, postgres, scheduler), `:4111/health` answers `200` from clone `1fdea17b`, plus the owner's approved retirement list written by `inventory` and the owner's answer.
  - 8 `holocron-*` labels
  - 1 `rogueone.local-loop-fleet-proxy` label
  - `:4111/health` → `200`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The owner-approved leftovers no longer load or listen, and the other systems' jobs and the router stay [PRIMARY]

**GIVEN** `inference1` as read on 2026-11-04 with its eight `holocron-*` labels, `:4111` answering, and the owner's approved retirement list (`host_with_leftovers`)  
**WHEN** the test probes the keyed router, runs `retire --approved` (already applied once in the owner's window, so a no-op), probes the router again, and reads the host's launch jobs and `:4111`  
**THEN** `0` `holocron-*` labels are loaded, the rogueone proxy and `com.justnr.omlx` each count `1`, `:4111/health` prints `000`, and the keyed router answers `200` both times

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/hive/host-leftovers.test.ts` |
| Test function | `HIVE-LEFTOVERS-RETIRED` |
| Tier | `integration` |
| Verification service | real `inference1` over real SSH: its launchd user domain and its loopback listeners |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t "HIVE-LEFTOVERS-RETIRED"` |
| Positive example | after `retire`, `launchctl list` on `inference1` holds 0 `holocron-*` labels and 1 `rogueone.local-loop-fleet-proxy`, and `:4111` refuses |
| RED input | today `ssh inference1 'launchctl list | grep -c holocron-'` prints `8` and `:4111/health` answers `200` |

SCENARIO_SUMMARY: Real SSH reads of `inference1`'s launchd user domain and loopback listeners, with the keyed router probed on either side of the retirement.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- `ssh inference1 'launchctl list | grep -c holocron-'` prints `0` (or the count of items the owner kept).
- `ssh inference1 'launchctl list | grep -c rogueone.local-loop-fleet-proxy'` prints `1`.
- `ssh inference1 'curl -s -o /dev/null -m 5 -w "%{http_code}" http://127.0.0.1:4111/health'` prints `000`.
- `ssh inference1 'ls ~/Library/LaunchAgents/retired-*'` lists the retired plists, and nothing was deleted.
- `ssh inference1 'launchctl list | grep -c -E "com.justnr.omlx|fulcrum-postgres"'` prints `2`.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | `launchctl list` on `inference1` holds 0 `holocron-*` labels after the approved retirement. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t "HIVE-LEFTOVERS-RETIRED"` | `launchctl list | grep -c holocron-` prints `0` |
| TC-2 | `launchctl list` on `inference1` still holds 1 `rogueone.local-loop-fleet-proxy` after the retirement. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t "HIVE-LEFTOVERS-RETIRED"` | `launchctl list | grep -c rogueone.local-loop-fleet-proxy` prints `1` |
| TC-3 | `127.0.0.1:4111/health` on `inference1` prints `000` after the retirement. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t "HIVE-LEFTOVERS-RETIRED"` | `curl -s -o /dev/null -m 5 -w '%{http_code}' http://127.0.0.1:4111/health` prints `000` |
| TC-4 | The keyed fleet router answers `200` after `retire` runs. | AC-1 | boundary | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t "HIVE-LEFTOVERS-RETIRED"` | the keyed `GET /v1/models` on the router port from `~/.fleet/config.json` prints `200` |

## READING LIST (canonical pattern first)

- `scripts/install-launchd.sh` :60-90 - how the device's own installer names and boots out `holocron-*` labels in the gui domain
- `packages/platform/deploy/launchd/README.md` :1-60 - what each `holocron-*` job does, for the inventory's descriptions
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md` :21-22 - risks 25 and 26: the leftover stack and the different program on 4545
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :37-51 - host and router rules the cleared host must satisfy

## GUARDRAILS

**WRITE-ALLOWED**

- scripts/hive-host-leftovers.sh (NEW)
- packages/platform/tests/integration/hive/host-leftovers.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/** - this task adds no product code
- scripts/install-launchd.sh - the device's own installer stays as it is

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **provide**: `scripts/hive-host-leftovers.sh inventory`: a read-only list of every `holocron-*` launch job on `HOLO_HIVE_HOST` with its program path, the leftover Postgres data directory with size and databases, the clone with its commit and size, and the listeners on 4111 and 5432
- **provide**: `scripts/hive-host-leftovers.sh retire --approved <file>`: boots out and moves aside only the items in the owner's approved file; idempotent
- **provide**: `inference1` with no owner-approved leftover loaded or listening
- **consume**: the owner's answer to the leftovers question, written by the orchestrator as an approved list file
- **consume**: the fleet document `~/.fleet/config.json` and key file `~/.config/fleet/router.env` on the host, read only to prove the router still answers
- **boundary_contract**: acts only on `holocron-*` labels and the paths the owner approved
- **boundary_contract**: never touches `rogueone.local-loop-fleet-proxy`, `com.justnr.omlx`, `com.justinrich.fleet-router`, `fulcrum-postgres` or `~/fulcrum*`
- **boundary_contract**: deletes nothing: retired plists, data and the clone are moved aside, recoverable

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risk 25)
- scripts/install-launchd.sh (bootout in the gui domain)

**Interaction notes**

- ORDER: inventory, owner's answer, retire once in the window, then the test.
- RED input, for the record (TDD_MODE skipped): today `ssh inference1 'launchctl list | grep -c holocron-'` prints `8` and `:4111/health` answers `200`.
- The leftover cluster on 5432 is not the hive's: the hive's cluster is `fulcrum-postgres` on 5433 (HIVE-002) and is protected here.
- `inference1` had 48 GB free on 2026-11-04. Moving the 50 GB data directory and the 19 GB clone aside frees nothing; freeing that space is the owner's own deletion after the gate passes.

**Pattern:**

```bash
# scripts/hive-host-leftovers.sh retire — the refusal comes before any action
PROTECTED='^(rogueone\.local-loop-fleet-proxy|com\.justnr\.omlx|com\.justinrich\.fleet-router|fulcrum-postgres)$'
while IFS= read -r item; do
  [[ -z "$item" ]] && continue
  [[ "$item" =~ $PROTECTED || "$item" == *fulcrum* ]] && { echo "refused: $item is protected" >&2; exit 2; }
  [[ "$item" == holocron-* ]] || grep -qxF "$item" "$INVENTORY_PATHS" || { echo "refused: $item is not in the inventory" >&2; exit 2; }
done < "$APPROVED"
# only now act, item by item: bootout + move the plist aside, or move the path aside
```

**Pattern source:** scripts/install-launchd.sh:75-80 (bootout loop over holocron-* labels)

**Anti-pattern:** `rm -rf` of the data directory or the clone; matching labels with a loose `grep holocron` that also hits `fulcrum` or the router; retiring before the owner answers; a test that only reads the count without proving the router still answers.

## AGENT INSTRUCTIONS (TDD Flow)

TDD_MODE is skipped for this INFRA task. Write the test first and keep its first failing run (8 labels loaded) under `.tmp/HIVE-003/`. Write and run `inventory`, then stop and report so the orchestrator can carry the inventory to the owner. Run `retire` only inside the owner's window with the approved file, keep its output, and then run the test until it passes. If the owner keeps any `holocron-*` job, stop and ask for the planner update described in NOTES rather than editing the expected count.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t "HIVE-LEFTOVERS-RETIRED"` | exit 0: `0` `holocron-*` labels, `1` rogueone proxy, `1` `com.justnr.omlx`, `:4111` prints `000`, the router answers `200` before and after | after `retire`, `launchctl list` on `inference1` holds 0 `holocron-*` labels and 1 `rogueone.local-loop-fleet-proxy`, and `:4111` refuses |
| gate step 1 | `ssh inference1 'launchctl list | grep -c "holocron-"; launchctl list | grep -c "rogueone.local-loop-fleet-proxy"; curl -s -o /dev/null -m 5 -w "%{http_code}\n" http://127.0.0.1:4111/health'` | three lines: `0`, `1`, `000` (the first line is the kept count if the owner kept any) | after the approved retirement the host prints `0`, `1`, `000` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/hive/host-leftovers.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: Clearing the host of the device's leftover Mastra stack is a precondition of the hive's own launch and router checks; the mastra implementer who builds the hive on this host owns what may still answer there.

## EVIDENCE GATES

- the inventory file and the `retire` output under `.tmp/HIVE-003/` and `.tmp/sprint-03-fulcrum-runs-on-its-own/`
- the test run output
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- `retire` refuses a protected label, a `fulcrum` path or an item outside the inventory before acting on anything
- nothing was deleted on the host; retired plists and paths sit in the dated folders
- the router answers `200` before and after `retire` in the test, with the key never printed
- `rogueone.local-loop-fleet-proxy`, `com.justnr.omlx`, `com.justinrich.fleet-router` and `fulcrum-postgres` are still loaded
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/INFRA-TASK-TEMPLATE.md

## NOTES

- OPEN owner question this task waits on: which leftover Holocron items on `inference1` may be removed (the eight `holocron-*` jobs, the 50 GB data directory, the 19 GB clone). Nothing is retired until it is answered.
- OPEN owner question that bounds when `retire` may run: the window for interrupting the machines.
- If the owner keeps any `holocron-*` job, the scenario's `0` and gate step 1's first line become that kept count through a planner update before review; the implementer does not edit the expected value.
- The inventory and approved files under `.tmp/sprint-03-fulcrum-runs-on-its-own/` are run artifacts, not repository files, and are not in write_allowed.
- surface_policy is null: this is an integration-tier task-local proof of host state, not a hive surface test.
- Fusion confirmed: this task and HIVE-008 never touch the fleet router's job `com.justinrich.fleet-router` (FLEET-001's).

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-003", "repo": "holocron", "tdd_mode": "skipped", "verification_policy": {"requires_tests": false, "requires_red_evidence": false, "requires_seeded_evidence": true}, "fixtures": {"host_with_leftovers": {"description": "`inference1` as read on 2026-11-04 before retirement: 8 `holocron-*` labels loaded (backup-alert-sweep, mastra, docker-disk-guard, base-backup, wal-archive, zerocache, postgres, scheduler), `:4111/health` answers `200` from clone `1fdea17b`, plus the owner's approved retirement list written by `inventory` and the owner's answer.", "seed_method": "recorded_external", "records": ["8 `holocron-*` labels", "1 `rogueone.local-loop-fleet-proxy` label", "`:4111/health` → `200`"]}}, "guardrails": {"write_allowed": ["scripts/hive-host-leftovers.sh (NEW)", "packages/platform/tests/integration/hive/host-leftovers.test.ts (NEW)"], "write_prohibited": ["packages/** - this task adds no product code", "scripts/install-launchd.sh - the device's own installer stays as it is"]}, "exclusive_resources": [], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-003", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t \"HIVE-LEFTOVERS-RETIRED\"", "expected": "exit 0: `0` `holocron-*` labels, `1` rogueone proxy, `1` `com.justnr.omlx`, `:4111` prints `000`, the router answers `200` before and after", "positive_example": "after `retire`, `launchctl list` on `inference1` holds 0 `holocron-*` labels and 1 `rogueone.local-loop-fleet-proxy`, and `:4111` refuses"}, {"gate": "gate step 1", "phase": "task", "owner_task_id": "HIVE-003", "command": "ssh inference1 'launchctl list | grep -c \"holocron-\"; launchctl list | grep -c \"rogueone.local-loop-fleet-proxy\"; curl -s -o /dev/null -m 5 -w \"%{http_code}\\n\" http://127.0.0.1:4111/health'", "expected": "three lines: `0`, `1`, `000` (the first line is the kept count if the owner kept any)", "positive_example": "after the approved retirement the host prints `0`, `1`, `000`"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-003", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/hive/host-leftovers.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-003", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-003", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN `inference1` as read on 2026-11-04 with its eight `holocron-*` labels, `:4111` answering, and the owner's approved retirement list (`host_with_leftovers`) WHEN the test probes the keyed router, runs `retire --approved` (already applied once in the owner's window, so a no-op), probes the router again, and reads the host's launch jobs and `:4111` THEN `0` `holocron-*` labels are loaded, the rogueone proxy and `com.justnr.omlx` each count `1`, `:4111/health` prints `000`, and the keyed router answers `200` both times", "flow_ref": null, "test_file": "packages/platform/tests/integration/hive/host-leftovers.test.ts", "test_function": "HIVE-LEFTOVERS-RETIRED", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t \"HIVE-LEFTOVERS-RETIRED\"", "positive_example": "after `retire`, `launchctl list` on `inference1` holds 0 `holocron-*` labels and 1 `rogueone.local-loop-fleet-proxy`, and `:4111` refuses", "red_input": "today `ssh inference1 'launchctl list | grep -c holocron-'` prints `8` and `:4111/health` answers `200`", "test_tier": "integration", "verification_service": "real `inference1` over real SSH: its launchd user domain and its loopback listeners", "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "real `inference1` over real SSH: its launchd user domain and its loopback listeners", "topology": "single-node", "negative_control": {"would_fail_if": ["`retire` boots jobs out but leaves their plists, so they load again at the next login", "`retire` also removes `rogueone.local-loop-fleet-proxy`, so its label count is 0", "the August clone keeps serving, so `:4111/health` answers `200`", "`retire` also boots out the fleet router, so its port stops answering"]}, "evidence": {"forms": ["stdout"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves the owner-approved leftovers no longer load or listen on the host while the other systems' jobs stay", "examples": ["a bash script that boots out and moves aside the approved plists"]}, "cases": [{"start_ref": "host_with_leftovers", "action": {"actor": "cli_user", "steps": ["read `launchctl list` and `~/Library/LaunchAgents` on `inference1` over SSH", "probe `127.0.0.1:4111/health` and `127.0.0.1:5432` on the host", "read the router port from `~/.fleet/config.json` and send a keyed `GET /v1/models` to it on the host, before and after `retire`"]}, "end_state": {"must_observe": ["`holocron-` label count is `0`", "`rogueone.local-loop-fleet-proxy` label count is `1`", "`com.justnr.omlx` label count is `1`", "`:4111/health` prints `000`", "the keyed router answers `200` both before and after `retire`"], "must_not_observe": ["`holocron-mastra` loaded", "`:4111/health` printing `200`", "`rogueone.local-loop-fleet-proxy` count `0`", "a router answer other than `200` after `retire`"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`launchctl list` on `inference1` holds 0 `holocron-*` labels after the approved retirement.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t \"HIVE-LEFTOVERS-RETIRED\"", "positive_example": "`launchctl list | grep -c holocron-` prints `0`"}, {"id": "TC-2", "type": "test_criterion", "description": "`launchctl list` on `inference1` still holds 1 `rogueone.local-loop-fleet-proxy` after the retirement.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t \"HIVE-LEFTOVERS-RETIRED\"", "positive_example": "`launchctl list | grep -c rogueone.local-loop-fleet-proxy` prints `1`"}, {"id": "TC-3", "type": "test_criterion", "description": "`127.0.0.1:4111/health` on `inference1` prints `000` after the retirement.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t \"HIVE-LEFTOVERS-RETIRED\"", "positive_example": "`curl -s -o /dev/null -m 5 -w '%{http_code}' http://127.0.0.1:4111/health` prints `000`"}, {"id": "TC-4", "type": "test_criterion", "description": "The keyed fleet router answers `200` after `retire` runs.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/host-leftovers.test.ts -t \"HIVE-LEFTOVERS-RETIRED\"", "positive_example": "the keyed `GET /v1/models` on the router port from `~/.fleet/config.json` prints `200`"}]}
-->
