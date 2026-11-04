# FLEET-001 — Start inference1's model router at boot and bring it back after a crash, under its own launch job

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Sequence: 3 · Wave: B
> AGENT: planner=local-first-daemon-planner | implementer=local-first-daemon-implementer | reviewer=local-first-daemon-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P1
> PROPOSED-BY: local-first-daemon-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Repo: models
> Repo Root: /Users/justinrich/models

AGENT: planner=local-first-daemon-planner | implementer=local-first-daemon-implementer | reviewer=local-first-daemon-reviewer

Proposed By: local-first-daemon-planner

## BACKGROUND

**Problem.** Nothing brings inference1's fleet router on `127.0.0.1:4546` back after a crash or a reboot. `fleet start --only router` spawns LiteLLM in a new session and exits, so a launchd job could supervise only the short-lived starter. At login `com.justnr.omlx` runs `fleet start` for every component, which can start a router that nothing supervises. `fleet status` probes the keyed router without its key and against the fleet-wide name list, so a healthy router reads `advertised=[]` and `state=listen-alive-but-wrong-models`.

**Why it matters.** Planning defaults, Inference host, Supervision: the router and the hive start at boot and restart after a crash on the host, and a person never has to start them after a reboot. PRD risk 29 names this gap and says the foreground launch form is `~/models` work. Gate steps 4, 5, 6, 13, 24, 30, 31, 32, 33, 35 and 36 read this task's job and router.

**Current.** At models `cb096c2`, `fleet router` has only `shadow` (fleet/cli.py:441-480), so `fleet router run` exits 2 with `invalid choice: 'run'`, and `fleet launchd` has only `uninstall-legacy` (fleet/cli.py:482-505). `spawn_runtime` starts LiteLLM with `start_new_session=True` (fleet/launch/process.py:199-207). The router status line compares against `exposed_model_bindings` with an unkeyed probe (fleet/launch/status.py:62-91). On inference1, read 2026-11-04: the keyed router answers `401` without its key; no launch job runs it (only `com.justnr.omlx` and the rogueone proxy are loaded); the host logs in to `inference1` automatically at boot; FileVault is Off.

**Desired.** A per-user LaunchAgent `com.justinrich.fleet-router` runs `fleet router run --config /Users/inference1/.fleet/config.json`, so the process launchd starts is the router itself. It starts at login after a boot and comes back within 60 s of a `kill -9`. It keeps no secret in its definition, and `fleet start` never starts a second router beside it. `fleet status` reads the keyed router as `state=listen-alive-and-matching`.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Add `fleet router run [--config PATH] [--runtime-bin PATH]`. It runs the preflight of `fleet start --only router`, in the same order: digest guard, master key, home fit for the default document, runtime executable, rendered `router.yaml` with a non-empty `model_name` set. It refuses an occupied port with `ERROR: port <P> is occupied; refusing to start` and exit 1. It writes `router.pid` and the `router.json` receipt with its own pid, then replaces itself with LiteLLM through `os.execve`.
- MUST: Add `fleet launchd install-router [--config PATH]`. The default document is `~/.fleet/config.json`; when it is missing, refuse, naming `fleet init`. On every run, write `~/Library/LaunchAgents/com.justinrich.fleet-router.plist` with these keys: `ProgramArguments` [the installer's absolute `sys.executable`, the absolute `fleet/bin/fleet`, `router`, `run`, `--config`, the absolute document path]; `RunAtLoad` true; `KeepAlive` true; `ThrottleInterval` 10; `ProcessType` Interactive; `StandardOutPath` and `StandardErrorPath` set to `$HOME/.fleet/.run/<node_id>/router.log`. Stop a receipt-owned detached router, and refuse a foreign listener on the port. Boot out a loaded copy, then bootstrap into `gui/<uid>`. Wait for keyed readiness, then print `router :<port> ready  bind=127.0.0.1  node_id=<node_id>`; on failure print `ERROR: router readiness failed  missing=[…]` and exit 1.
- MUST: In `fleet start`, defer the router step whenever `launchctl print gui/<uid>/com.justinrich.fleet-router` exits 0. Print `router :<port> already running` when it serves, otherwise `router :<port> supervised by com.justinrich.fleet-router`, and spawn nothing.
- MUST: In `fleet status`, build the router's expected names from this node's `render_router_config` rows. Probe with `Authorization: Bearer` only when the node declares `master_key_env`.
- NEVER: Put the master key or any secret into the plist, a log line, stdout or a task artifact. The key is read from `~/.config/fleet/router.env` at each start.
- NEVER: Install as root or as a LaunchDaemon. Never bind anything but `127.0.0.1`.
- NEVER: Touch a `holocron-*` launch job, `com.justnr.omlx`, the rogueone proxy, or inference2's router.
- NEVER: Sync code to inference1 from an unlanded worktree. AC-2 and AC-3 run on models `main`, synced with `bash scripts/sync-fleet-to-node.sh inference1` inside the owner's window.
- STRICTLY: Real LiteLLM, real launchd and real `ssh inference1` only: no mock, no stub, no skip. A live proof whose precondition is missing fails with a named message.
- STRICTLY: The keyless laptop output of `fleet status` and `fleet start` stays byte-identical.

## SPECIFICATION

**Objective:** Put inference1's fleet router under a per-user launch job that launchd starts at login and restarts after a crash, with `fleet start` deferring to it and `fleet status` reading it as it is.

**Success state:** `test_foreground_router_owns_listener` passes in the worktree. On inference1, `test_inference1_router_job_ready_and_restarts` shows the job's pid as the only `127.0.0.1:4546` listener, and a new job pid listening within 60 s of a `kill -9`. `test_inference1_router_back_after_reboot` shows the job back after a restart nobody touched. Gate steps 4, 6, 31 read `state = running`, and steps 5, 24, 32 read `state=listen-alive-and-matching`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **inference1_shaped_config_free_port** (cli): a temp copy of fleet/fleet.inference1.json (node_id `inference1`, keyed router with master_key_env `FLEET_ROUTER_MASTER_KEY`, node_set inference1 + inference2) with nodes.inference1.router.port set to a free 127.0.0.1 port P and the digest re-recorded with fleet.config.schema.fleet_digest. The harness test key `sk-router-harness-test` is in the child env, HOME is sandboxed to <tmp>/.testhome, the runtime is the real LiteLLM from tests/fleet/harness.py resolve_litellm_binary, and 0 listeners are on P
  - node_id `inference1`
  - router.port = free loopback port P
  - keyed router
  - 0 LISTEN pids on 127.0.0.1:P
  - rendered router.yaml model_name set includes `implementer` (4 names on cb096c2, 13 after ROLE-003)
- **foreign_listener_on_port** (cli): the same document, with a different real program (tests/fleet/bin/model-list-server, started through tests/fleet/router_harness.py start_model_list_server) already listening on 127.0.0.1:P
  - 1 LISTEN pid on 127.0.0.1:P that is not a fleet router
- **inference1_router_synced** (cli): inference1 after FLEET-001 landed on models main, `bash scripts/sync-fleet-to-node.sh inference1` copied it to /Users/inference1/models, and ~/.fleet/config.json holds the node's installed document (`fleet init`, kept at one digest with fleet.inference1.json by ROLE-001). A router may already hold 127.0.0.1:4546 from an earlier `fleet start` (today's state) or an earlier install
  - /Users/inference1/models/fleet/bin/fleet present
  - ~/.fleet/config.json node_id `inference1`, router.port 4546, master_key_env `FLEET_ROUTER_MASTER_KEY`
  - master key in ~/.config/fleet/router.env (0600), never printed
  - oMLX on inference1 and inference2 serving the embed target `qwen3-embedding`
- **inference1_rebooted_untouched** (cli): the inference1_router_synced state after `fleet launchd install-router` printed its ready line; then the owner restarted inference1 in the agreed window. Since boot nobody has run any command on it except the read-only probes in this proof; `com.justnr.omlx` ran its own boot-time `fleet start`
  - plist ~/Library/LaunchAgents/com.justinrich.fleet-router.plist written before the boot
  - automatic login user `inference1`
  - `FileVault is Off.`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The router a supervisor starts with `fleet router run` is the listener, dies with its pid, reads as matching, and refuses a held port [PRIMARY]

**GIVEN** a temp copy of fleet/fleet.inference1.json on a free loopback port with a sandboxed HOME and the real LiteLLM, and the same document with a foreign program already on that port  
**WHEN** `fleet router run` is started as its own session the way launchd starts a job, `fleet status` reads it, and its pid receives SIGKILL; then `fleet router run` is started while the foreign program holds the port  
**THEN** the started pid is the only listener, a keyed /v1/models lists the rendered set including `implementer`, `fleet status` ends `state=listen-alive-and-matching`, the receipt names that pid, and the port is empty within 5 s of the SIGKILL; the second start exits 1 with `ERROR: port <P> is occupied; refusing to start` and the foreign program keeps the port

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `tests/integration/router_launch_job_test.py` |
| Test function | `test_foreground_router_owns_listener` |
| Tier | `integration` |
| Verification service | real LiteLLM at ~/.local/bin/litellm started through the real `fleet router run` CLI on the laptop with a real master key value in the child env, observed with real lsof, real HTTP on 127.0.0.1 and the real `fleet status`; the foreign program is the real tests/fleet/bin/model-list-server process |
| Surface policy | `null` |
| Verify | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_foreground_router_owns_listener` |
| Positive example | with FLEET-001 landed: `fleet router run --config <cfg> --runtime-bin ~/.local/bin/litellm`, started as its own session, stays running. `lsof -nP -iTCP:<P> -sTCP:LISTEN -t` prints exactly its pid. A keyed GET /v1/models returns 200 with id `implementer` and the rest of the rendered set, and `fleet status --config <cfg> --node inference1` prints a router line ending `state=listen-alive-and-matching`. After `kill -9 <pid>`, lsof prints nothing within 5 s. With model-list-server already on <P>, it exits 1 with `ERROR: port <P> is occupied; refusing to start` |
| RED input | base cb096c2: `python3 fleet/bin/fleet router run --config <temp copy of fleet/fleet.inference1.json on a free port> --runtime-bin ~/.local/bin/litellm` exits 2 with argparse `invalid choice: 'run'`, so no listener appears. Even with a router up, `fleet status` on that keyed inference1 document reads `advertised=[]` and `state=listen-alive-but-wrong-models`: its probe sends no key, and it expects the fleet-wide names instead of the node's own |

SCENARIO_SUMMARY: A foreground router started the way launchd starts a job is itself the keyed listener, reads as matching in `fleet status`, leaves no orphan when killed, and refuses a port another program holds.

### AC-2 — On inference1 the launch job runs the keyed router, and a killed router comes back by itself with no second router beside it

**GIVEN** inference1 with this task's code synced and its installed document at ~/.fleet/config.json  
**WHEN** `fleet launchd install-router` runs over ssh, then the job's pid receives `kill -9` and `fleet start --only router` runs at once  
**THEN** the installer prints `router :4546 ready  bind=127.0.0.1  node_id=inference1`, `launchctl print` shows `state = running`, the job pid is the only `127.0.0.1:4546` listener, the plist has RunAtLoad and KeepAlive true and no `sk-`, `fleet status` ends `state=listen-alive-and-matching`, and the embed probe prints `status=200 dims=1024` from `127.0.0.1` or inference2; after the kill, `fleet start` exits 0 as supervised or already running, and within 60 s a new job pid is the only listener and the status line matches again

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `tests/integration/router_launch_job_test.py` |
| Test function | `test_inference1_router_job_ready_and_restarts` |
| Tier | `integration` |
| Verification service | real launchd gui domain and real LiteLLM router on inference1 over `ssh inference1`, real keyed /v1/models and /v1/embeddings on 127.0.0.1:4546, real `fleet start` and `fleet status` on the host, real oMLX on inference1 and inference2 |
| Surface policy | `null` |
| Verify | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_job_ready_and_restarts` |
| Positive example | after FLEET-001 is landed, synced and installed: the installer's last line is `router :4546 ready  bind=127.0.0.1  node_id=inference1`. `launchctl print` shows `state = running` and `pid = 81234`. lsof shows one listener, `127.0.0.1:4546`, pid 81234. The status line ends `state=listen-alive-and-matching`, and the embed probe prints `status=200 dims=1024 api_base=http://127.0.0.1:8003/v1`. After `kill -9 81234`, an immediate `fleet start --only router` prints `router :4546 supervised by com.justinrich.fleet-router` and exits 0; within 60 s `pid = 81377` is the only listener and the status line matches again |
| RED input | base: inference1 synced from cb096c2 has no installer, so `ssh inference1 'python3 ~/models/fleet/bin/fleet launchd install-router'` exits 2 with `invalid choice: 'install-router'`. `launchctl print gui/$(id -u)/com.justinrich.fleet-router` answers `Could not find service`, and the `fleet status` router line reads `advertised=[] ... state=listen-alive-but-wrong-models` |

SCENARIO_SUMMARY: The operator installs the job on inference1, reads it running as the only keyed loopback listener with no secret in its plist, kills it, and reads a new job pid serving within 60 s while `fleet start` starts nothing.

### AC-3 — After a restart of inference1 that nobody touches, the router is back under its job and answers a role

**GIVEN** inference1 restarted by the owner after the last install and untouched since boot  
**WHEN** the proof reads the boot time, the plist mtime, `launchctl print`, the 4546 listener, `fleet status` and a keyed embeddings call  
**THEN** the boot time is later than the plist mtime, the job shows `state = running`, its pid is the only `127.0.0.1:4546` listener, the router line ends `state=listen-alive-and-matching`, and the probe prints `status=200 dims=1024`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `tests/integration/router_launch_job_test.py` |
| Test function | `test_inference1_router_back_after_reboot` |
| Tier | `integration` |
| Verification service | real reboot of inference1 performed by the owner, real launchd gui domain after automatic login, real LiteLLM router and oMLX pool, observed over `ssh inference1` |
| Surface policy | `null` |
| Verify | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_back_after_reboot` |
| Positive example | after the owner restarts inference1 with nobody touching it: boot time 1793000000 is later than plist mtime 1792990000, `state = running`, and the only listener on 127.0.0.1:4546 is the job pid, even though `com.justnr.omlx` ran `fleet start` at boot. The status line ends `state=listen-alive-and-matching`, and the embed probe prints `status=200 dims=1024` |
| RED input | base: `launchctl print gui/$(id -u)/com.justinrich.fleet-router` answers `Could not find service`. After a restart, any router on 4546 is a detached child of `com.justnr.omlx`'s boot `fleet start`, not a job pid. On a host where the job was installed but not restarted since, the boot time is older than the plist mtime and the test fails naming `no reboot since install` |

SCENARIO_SUMMARY: Right after a restart nobody touched, the operator reads the router on inference1 running as its job's own pid with a matching role set and a real 1024-dimension embedding.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The `fleet router run` pid is the only LISTEN pid on 127.0.0.1:<P> when it is started from the free-port inference1-shaped document. | AC-1 | happy_path | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_foreground_router_owns_listener` |
| TC-2 | No LISTEN pid remains on 127.0.0.1:<P> within 5 s when the `fleet router run` pid receives SIGKILL. | AC-1 | edge_case | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_foreground_router_owns_listener` |
| TC-3 | The `fleet status --config <cfg> --node inference1` router line ends `state=listen-alive-and-matching` when the keyed router serves its rendered set. | AC-1 | happy_path | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_foreground_router_owns_listener` |
| TC-4 | `fleet router run` exits 1 with `ERROR: port <P> is occupied; refusing to start` when model-list-server already holds the port. | AC-1 | error | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_foreground_router_owns_listener` |
| TC-5 | The only 127.0.0.1:4546 LISTEN pid equals the job's `pid =` value when the installer has printed `router :4546 ready  bind=127.0.0.1  node_id=inference1`. | AC-2 | happy_path | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_job_ready_and_restarts` |
| TC-6 | `grep -c sk-` on the installed plist prints `0` when the installer has run. | AC-2 | security | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_job_ready_and_restarts` |
| TC-7 | A job pid different from the killed one is the only 127.0.0.1:4546 listener within 60 s when the job's pid receives `kill -9`. | AC-2 | edge_case | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_job_ready_and_restarts` |
| TC-8 | `fleet start --only router` exits 0 without starting a second 4546 listener when the job is loaded. | AC-2 | edge_case | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_job_ready_and_restarts` |
| TC-9 | The only 127.0.0.1:4546 LISTEN pid equals the job's `pid =` value when inference1 has restarted with nobody touching it. | AC-3 | happy_path | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_back_after_reboot` |
| TC-10 | A keyed embeddings call through 127.0.0.1:4546 prints `status=200 dims=1024` when inference1 has restarted with nobody touching it. | AC-3 | happy_path | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_back_after_reboot` |

## READING LIST (canonical pattern first)

- fleet/launch/router.py :97-142 — _runtime_env: the explicit child env the foreground form must reuse
- fleet/launch/router.py :201-258 — router.env read and master-key refusal: the key stays out of the plist
- fleet/launch/router.py :261-345 — _start_router preflight to share with `fleet router run` before exec
- fleet/launch/process.py :180-245 — spawn_runtime start_new_session=True (why launchd cannot supervise today) and stop_owned
- fleet/launch/node.py :132-218 — _start_router_component: where `fleet start` must defer to a loaded router job
- fleet/launch/node.py :336-507 — _start_node Tier 2 router step, reached at boot by `com.justnr.omlx`'s `fleet start`
- fleet/launch/node.py :570-644 — stop ownership: receipt pid must equal the listener pid, so the exec form keeps the pid
- fleet/launch/identity.py :23-33 — installed_config_path ~/.fleet/config.json: the document the job renders from
- fleet/launch/status.py :62-157 — router status line: fleet-wide expected names and an unkeyed probe
- fleet/render/router_config.py :148-237 — exposed_model_bindings (fleet-wide) vs render_router_config (this node's model_name rows)
- fleet/launch/readiness.py :78-202 — probe_model_ids with bearer, wait_for_ready, already_serving
- fleet/launch/state.py :29-38 — run_directory $HOME/.fleet/.run/<node_id>: the job's log and receipt location
- fleet/launchd/legacy.py :36-104 — existing LaunchAgent helpers: launch_agents_dir, gui/<uid> via PATH launchctl
- fleet/cli.py :441-507 — router and launchd subparsers to extend with `router run` and `launchd install-router`
- fleet/cli.py :1003-1020 — launchd handler pattern
- fleet/fleet.inference1.json :1-5, 104-128, 166-189 — node_id `inference1`, the `embed` alias, and the keyed router entry the laptop proof copies
- fleet/render/router_pool.py :75-123 — self backend is loopback, peers are `<node>.tail011a51.ts.net` (expected api_base values)
- tests/fleet/harness.py :109-243 — run_tool, litellm_child_env, resolve_litellm_binary, spawn_child (own session, like launchd), terminate_child
- tests/fleet/router_harness.py :41-302 — free_loopback_port, start_model_list_server, sandboxed_home, listen_pids, kill_listeners, run_start test key
- tests/fleet/test_router_supervisor_boot.py :59-126 — real LiteLLM boot assertion pattern
- tests/fleet/test_status_listen_models.py :36-110 — status line parsing pattern
- tests/fleet/test_sync_fleet_to_node.py :17-66 — real ssh to inference1 through run_tool; no mocks
- scripts/sync-fleet-to-node.sh :all — how landed fleet code reaches /Users/inference1/models
- FLEET-SPEC.md :146-160 — Ports table row for 4546, to change to the launch job
- AGENTS.md :151-165 — service-lifecycle suite and standing reviewers

## GUARDRAILS

**WRITE-ALLOWED**

- fleet/launch/router.py (MODIFY)
- fleet/launch/node.py (MODIFY)
- fleet/launchd/router_job.py (NEW)
- fleet/cli.py (MODIFY)
- fleet/launch/status.py (MODIFY)
- FLEET-SPEC.md (MODIFY)
- tests/integration/router_launch_job_test.py (NEW)

**WRITE-PROHIBITED**

- fleet/fleet.json, fleet/fleet.inference1.json, fleet/fleet.inference2.json, fleet/fleet.holocron.json and fleet/fixtures/** - ROLE-003's role assignments and digest
- fleet/render/** - read as the pattern; the status change calls render_router_config as it is
- fleet/launchd/legacy.py - the legacy uninstall stays as it is
- tests/fleet/** - existing tests; ROLE-003 re-pins them and this task edits none
- scripts/** and fleet/shims/** - the sync and shim scripts are used as they are
- AGENTS.md, DEVICES.md and the owner's untracked research ledgers - never touched by this task

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **prd**: UC-HIVE-01, 00-planning-defaults.md Inference host (Router, Supervision), 08-technical-risks.md risk 29, CAP-HOST-01, T-HIVE-021 (router half)
- **provide**: fleet-router-launch-job: LaunchAgent `com.justinrich.fleet-router` in gui/<uid> on inference1 runs `fleet router run --config /Users/inference1/.fleet/config.json`. RunAtLoad and KeepAlive are true. The router listens on 127.0.0.1:<router.port of ~/.fleet/config.json> (4546) and requires the master key from ~/.config/fleet/router.env. While the job is loaded, `fleet start` never spawns a router on that node. Restart it with `launchctl kickstart -k gui/$(id -u)/com.justinrich.fleet-router`. It is ready when keyed GET /v1/models equals the node's rendered model_name set; `fleet status` reports this as `state=listen-alive-and-matching`
- **consume**: installed fleet document ~/.fleet/config.json on inference1 (router port, node_set, master_key_env, role bindings), re-read at every job start
- **boundary_contract**: the router binds 127.0.0.1 only and requires its master key (00-planning-defaults Router)
- **boundary_contract**: no `holo hive` command and no retirement of `holocron-*` launch jobs boots out, disables or edits `com.justinrich.fleet-router`
- **boundary_contract**: the job's plist holds no secret; the key is read from ~/.config/fleet/router.env at each start

## DESIGN / CODE PATTERN

**References**

- /Users/justinrich/Projects/holocron/.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Inference host: Router, Supervision)
- /Users/justinrich/Projects/holocron/.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risk 29)
- /Users/justinrich/Projects/holocron/.spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-HOST-01)
- launchd.plist(5): RunAtLoad, KeepAlive, ThrottleInterval, ProcessType, StandardOutPath

**Interaction notes**

- LABEL: `com.justinrich.fleet-router` does not start with `com.justinrich.holocron-`, so HIVE-003's retirement, which counts `holocron-` labels, and HIVE-008's `holo hive stop`, which acts only on `fulcrum-hive*` labels, never touch it.
- DOCUMENT: the job renders from `~/.fleet/config.json`. That is the document `fleet init` installs and HIVE-010 reads, and ROLE-001 keeps it at one digest with `fleet/fleet.inference1.json`.
- KEEPALIVE: plain `true`, not `{SuccessfulExit: false}`. After `os.execve`, the job's exit status is LiteLLM's, and its status on SIGTERM depends on its uvicorn version. The router has no finished state on the host. As a result, on inference1 `fleet stop --only router`, the laptop's `fleet-stop` and `scripts/stop-inference-router.sh` each cause a restart within about 10 s. `launchctl bootout gui/$(id -u)/com.justinrich.fleet-router` takes the router down on purpose, and `fleet launchd install-router` puts it back.
- RESTART: after a fleet document change, run `launchctl kickstart -k gui/$(id -u)/com.justinrich.fleet-router`; the job re-renders from the document at each start. ROLE-001 uses this once FLEET-001 has landed.
- BOOT RACE: `com.justnr.omlx` (RunAtLoad, KeepAlive false) runs `fleet start` for every component at login. Both agents load at login before either runs, so `launchctl print` already answers for this label when that `fleet start` reaches its router step. The deferral then makes it spawn nothing.
- LAUNCHD ENVIRONMENT: agents get PATH `/usr/bin:/bin:/usr/sbin:/sbin`, which finds `lsof` and `launchctl`. The plist names the interpreter by absolute path, and the runtime path comes from the document. The non-interactive SSH PATH on inference1 has no `/opt/homebrew/bin`.
- PLIST WRITE: rewrite the plist with `plistlib` on every install, mode 0644, so its mtime is the install time; AC-3 compares that mtime against the boot time.
- READINESS: launchd sends no readiness notice. The installer waits with `wait_for_ready` against the keyed `/v1/models` and the rendered set, then prints the existing `ready_line(port, node_id)`.
- STATUS: the expected names are the unique `model_name` values of `render_router_config(config, node_id)`, in first-seen order. At cb096c2 every one of the 12 fleet-wide names has a laptop backend, so the keyless laptop line is unchanged. After ROLE-003, inference1's router renders 13 names.
- API BASES on inference1's router: its own server is `http://127.0.0.1:8003/v1`, and inference2 is `http://inference2.tail011a51.ts.net:8003/v1`.
- EMBED PROBE: a python3 script piped to `ssh inference1 python3 -` reads the key from `~/.config/fleet/router.env` on the host. It posts to `127.0.0.1:4546/v1/embeddings` with the target of the installed document's `embed` alias, and prints only `status=<code> dims=<n> api_base=<header>`.

**Pattern:**

```python
def run_router_foreground(*, config_path, runtime_bin) -> int:
    loaded, node_id, port, runtime, yaml_path = _router_preflight(config_path, runtime_bin)  # refusals of _start_router, same order
    if listener_pids(port):
        raise RouterStartError(f'port {port} is occupied; refusing to start', exit_code=1)
    argv = [str(runtime), '--config', str(yaml_path), '--host', BIND, '--port', str(port)]
    paths = component_paths(run_directory(config_path, node_id), 'router')
    write_pid_file(paths['pid'], os.getpid())
    write_receipt(paths['receipt'], new_receipt(name='router', kind='router', port=port, pid=os.getpid(), argv=argv, log_path=paths['log'], pid_path=paths['pid']))
    print('argv: ' + ' '.join(argv), flush=True)
    os.execve(str(runtime), argv, _runtime_env(loaded.document))

def router_job_loaded() -> bool:
    launchctl = shutil.which('launchctl')
    if not launchctl:
        return False
    done = subprocess.run([launchctl, 'print', f'gui/{os.getuid()}/{ROUTER_LABEL}'], capture_output=True, check=False)
    return done.returncode == 0
```

**Pattern source:** fleet/launch/router.py:261-345; fleet/launch/node.py:132-218; fleet/launchd/legacy.py:36-104

**Anti-pattern:** a Python wrapper that spawns LiteLLM in a new session and waits on it; `KeepAlive {SuccessfulExit: false}` with an exec'd LiteLLM; the master key in `EnvironmentVariables`; parsing `launchctl print` text to drive control flow instead of its exit status; a plist written only when its content changed.

## AGENT INSTRUCTIONS (TDD Flow)

1. Start after ROLE-003 has landed on models `main`, in this task's worktree.
2. Write `tests/integration/router_launch_job_test.py` with the three tests. Use the helpers in `tests/fleet/harness.py` and `tests/fleet/router_harness.py`, and real `ssh inference1` through `run_tool`. Mark the two inference1 tests `@pytest.mark.live`; the first test runs in the commit hook.
3. RED: run AC-1's verify. It fails with `invalid choice: 'run'`. Save the output under `.tmp/FLEET-001/cycle-1/red/`.
4. Write `fleet router run`, write `fleet/launchd/router_job.py` with `fleet launchd install-router`, and make the `fleet start` and `fleet status` changes. Turn AC-1 GREEN, save under `.tmp/FLEET-001/cycle-1/green/`, and commit through `.githooks/pre-commit`.
5. Change the 4546 row of FLEET-SPEC.md's Ports table: started by `com.justinrich.fleet-router` (launchd), stopped by `launchctl bootout gui/$(id -u)/com.justinrich.fleet-router`, restarted by `launchctl kickstart -k`.
6. After the orchestrator lands the task, inside the owner's window: run `bash scripts/sync-fleet-to-node.sh inference1` from models `main`, then run AC-2's verify. Before the sync, the same verify answers `invalid choice: 'install-router'` on inference1, which is its RED. AC-2 installs the job and runs the crash drill.
7. Run AC-3's verify right after the first restart of inference1 that follows the last install: HIVE-008's automated restart proof, or gate step 30. Run it before anyone starts anything on inference1. Until AC-2 and AC-3 pass, the task is landed, not proven.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_foreground_router_owns_listener` | exit 0 | the started pid is the only listener on the free port and `fleet status` ends `state=listen-alive-and-matching` |
| GREEN AC-2 (live, owner window, after landing and sync) | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_job_ready_and_restarts` | exit 0 | `router :4546 ready  bind=127.0.0.1  node_id=inference1`, then a new job pid listening within 60 s of `kill -9` |
| GREEN AC-3 (live, after the restart) | `python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_back_after_reboot` | exit 0 | boot time later than the plist mtime and the job pid as the only 4546 listener |
| commit hook | `.githooks/pre-commit` (runs `python3 -m pytest -m "not live"`) | exit 0 on the task's commit | ROLE-003's re-pinned router and status tests pass with this task's code |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `local-first-daemon-planner` / implementer `local-first-daemon-implementer` / reviewer `local-first-daemon-reviewer`
- Rationale: service lifecycle on the host (a per-user LaunchAgent, a foreground form launchd can supervise, readiness, restart after a crash) is the local-first-daemon domain in models AGENTS.md.
- Standing reviewers from models AGENTS.md: `security-reviewer` (loopback bind, no secret in the plist, the key never printed by any probe) and `test-quality-reviewer` (the proofs observe the real launchd pid, a real restart and a real 1024-dimension embedding).

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/FLEET-001/cycle-N/`
- the AC-2 and AC-3 GREEN logs hold the ready line, the `launchctl print` state and pid, the 4546 listener table and the probe's `status=… dims=… api_base=…` line, and hold no key
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- AC-1 ran the real LiteLLM, and its listener pid was the started pid
- AC-2 and AC-3 ran on inference1 against the installed job from models `main`, and AC-3's boot time was later than the plist mtime
- the plist, `router.log` and every captured log hold 0 occurrences of `sk-` other than the harness test value in the laptop proof's child env
- the keyless laptop `fleet status` and `fleet start` output is unchanged, so the commit hook's existing tests pass
- scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** ROLE-003 (the re-pinned tests/fleet/harness.py its new test imports and the green non-live suite its commit hook runs)
- **Blocks:** HIVE-008 — CROSS-REPO

## CODING STANDARDS

- AGENTS.md
- FLEET-SPEC.md
- pytest.ini
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

OPEN OWNER QUESTIONS this task waits on (still open, not decided):

- The interruption window, items (a) and (c). The router on inference1 stops for about a minute when it is handed to its job, and again when AC-2 kills it; AC-3 reads one of inference1's restarts.
- Whether inference1 keeps automatic login for `inference1` and FileVault Off until the gate has passed; both were read so on 2026-11-04. If either changes, AC-3 fails and names it.

PRIMARY: AC-1 is the primary AC because it is the one proof this task's worktree can run from RED to GREEN without the shared host. AC-2 and AC-3 are live proofs on inference1, run on models `main` inside the owner's window.

OUT OF SCOPE: restarting either mini's `:8003` after a crash. Planning defaults' Supervision names the router and the hive, and the hive's three roles have both minis behind them (CAP-HOST-01: with one mini down, the router cools it and uses the other). After ROLE-003, `reviewer`, `qwen-coder` and `verifier` live only on inference2, which has no automatic login (risk 29). If inference2's `:8003` crashes or inference2 restarts, those three stay down until someone runs `fleet start --only main` there or logs in at its screen. A foreground oMLX form and per-server jobs are a later fleet-ops item.

SHARED FILE: ROLE-003 also edits FLEET-SPEC.md. This task changes only the 4546 row of its Ports table, and git merges the two.

EXISTING TESTS: this task edits no existing models test, so supersedes is empty. ROLE-003 re-pins five files that cover router.py and status.py: tests/fleet/test_router_master_key.py, test_router_supervisor_boot.py, test_router_readiness_contract.py, test_router_leftover_occupied.py and test_status_listen_models.py. The commit hook re-runs them on this task's code. If one fails because of this change, stop and report it, and never edit it silently.

HIVE-008 depends on this task: its reboot proofs read this job back after each restart.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "FLEET-001",
 "repo": "models",
 "tdd_mode": "red_first",
 "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true},
 "fixtures": {"inference1_shaped_config_free_port": {"description": "a temp copy of fleet/fleet.inference1.json (node_id `inference1`, keyed router with master_key_env `FLEET_ROUTER_MASTER_KEY`, node_set inference1 + inference2) with nodes.inference1.router.port set to a free 127.0.0.1 port P and the digest re-recorded with fleet.config.schema.fleet_digest. The harness test key `sk-router-harness-test` is in the child env, HOME is sandboxed to <tmp>/.testhome, the runtime is the real LiteLLM from tests/fleet/harness.py resolve_litellm_binary, and 0 listeners are on P", "seed_method": "cli", "records": ["node_id `inference1`", "router.port = free loopback port P", "keyed router", "0 LISTEN pids on 127.0.0.1:P", "rendered router.yaml model_name set includes `implementer` (4 names on cb096c2, 13 after ROLE-003)"]}, "foreign_listener_on_port": {"description": "the same document, with a different real program (tests/fleet/bin/model-list-server, started through tests/fleet/router_harness.py start_model_list_server) already listening on 127.0.0.1:P", "seed_method": "cli", "records": ["1 LISTEN pid on 127.0.0.1:P that is not a fleet router"]}, "inference1_router_synced": {"description": "inference1 after FLEET-001 landed on models main, `bash scripts/sync-fleet-to-node.sh inference1` copied it to /Users/inference1/models, and ~/.fleet/config.json holds the node's installed document (`fleet init`, kept at one digest with fleet.inference1.json by ROLE-001). A router may already hold 127.0.0.1:4546 from an earlier `fleet start` (today's state) or an earlier install", "seed_method": "cli", "records": ["/Users/inference1/models/fleet/bin/fleet present", "~/.fleet/config.json node_id `inference1`, router.port 4546, master_key_env `FLEET_ROUTER_MASTER_KEY`", "master key in ~/.config/fleet/router.env (0600), never printed", "oMLX on inference1 and inference2 serving the embed target `qwen3-embedding`"]}, "inference1_rebooted_untouched": {"description": "the inference1_router_synced state after `fleet launchd install-router` printed its ready line; then the owner restarted inference1 in the agreed window. Since boot nobody has run any command on it except the read-only probes in this proof; `com.justnr.omlx` ran its own boot-time `fleet start`", "seed_method": "cli", "records": ["plist ~/Library/LaunchAgents/com.justinrich.fleet-router.plist written before the boot", "automatic login user `inference1`", "`FileVault is Off.`"]}},
 "requirements": [
  {"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN a temp copy of fleet/fleet.inference1.json on a free loopback port with a sandboxed HOME and the real LiteLLM, and the same document with a foreign program already on that port WHEN `fleet router run` is started as its own session the way launchd starts a job, `fleet status` reads it, and its pid receives SIGKILL; then `fleet router run` is started while the foreign program holds the port THEN the started pid is the only listener, a keyed /v1/models lists the rendered set including `implementer`, `fleet status` ends `state=listen-alive-and-matching`, the receipt names that pid, and the port is empty within 5 s of the SIGKILL; the second start exits 1 with `ERROR: port <P> is occupied; refusing to start` and the foreign program keeps the port", "flow_ref": null, "test_file": "tests/integration/router_launch_job_test.py", "test_function": "test_foreground_router_owns_listener", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_foreground_router_owns_listener", "positive_example": "with FLEET-001 landed: `fleet router run --config <cfg> --runtime-bin ~/.local/bin/litellm`, started as its own session, stays running. `lsof -nP -iTCP:<P> -sTCP:LISTEN -t` prints exactly its pid. A keyed GET /v1/models returns 200 with id `implementer` and the rest of the rendered set, and `fleet status --config <cfg> --node inference1` prints a router line ending `state=listen-alive-and-matching`. After `kill -9 <pid>`, lsof prints nothing within 5 s. With model-list-server already on <P>, it exits 1 with `ERROR: port <P> is occupied; refusing to start`", "red_input": "base cb096c2: `python3 fleet/bin/fleet router run --config <temp copy of fleet/fleet.inference1.json on a free port> --runtime-bin ~/.local/bin/litellm` exits 2 with argparse `invalid choice: 'run'`, so no listener appears. Even with a router up, `fleet status` on that keyed inference1 document reads `advertised=[]` and `state=listen-alive-but-wrong-models`: its probe sends no key, and it expects the fleet-wide names instead of the node's own", "test_tier": "integration", "verification_service": "real LiteLLM at ~/.local/bin/litellm started through the real `fleet router run` CLI on the laptop with a real master key value in the child env, observed with real lsof, real HTTP on 127.0.0.1 and the real `fleet status`; the foreign program is the real tests/fleet/bin/model-list-server process", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "real LiteLLM via the real `fleet router run` CLI; real lsof; real HTTP on 127.0.0.1; real `fleet status`", "topology": "single-node", "negative_control": {"would_fail_if": ["`fleet router run` is missing (base: argparse `invalid choice: 'run'`), so the port stays empty", "the run form spawns a detached child and exits, as `fleet start --only router` does today, so the listener pid is not the started pid and survives a kill -9 of it", "a static or stub server answers /v1/models instead of LiteLLM", "the status probe omits the key, or compares against the fleet-wide name list, so a healthy keyed router reads `advertised=[]`", "the port-occupied check is empty, so a second router reports ready next to a foreign program"]}, "evidence": {"forms": ["stdout", "event_log", "api_response", "file_artifact"], "examples": ["lsof -t output equal to the started pid", "keyed GET /v1/models 200 listing `implementer`", "`router listen=true advertised=[…] expected=[…] state=listen-alive-and-matching`", "stderr `ERROR: port 54321 is occupied; refusing to start`"], "required_capture": true}, "build_proof": {"range": "anything that proves the process a supervisor starts with `fleet router run` is itself the long-lived keyed router on the document's loopback port, dies with it, records itself as the owner, is reported matching by `fleet status` against the node's own rendered set, and refuses a port another program holds", "examples": ["an argparse `router run` subcommand with `--config` and `--runtime-bin`", "the detached start path's preflight followed by os.execve of LiteLLM", "pid file and receipt written with the run pid before exec", "status comparing the router against render_router_config's model_name set with the key"]}, "cases": [{"start_ref": "inference1_shaped_config_free_port", "action": {"actor": "background_job", "steps": ["start `python3 fleet/bin/fleet router run --config <cfg> --runtime-bin <resolve_litellm_binary()>` as its own session with HOME=<tmp>/.testhome and FLEET_ROUTER_MASTER_KEY=sk-router-harness-test, the way launchd starts a job", "poll `lsof -nP -iTCP:<P> -sTCP:LISTEN -t` and a keyed GET http://127.0.0.1:<P>/v1/models for up to 60 s", "run `python3 fleet/bin/fleet status --config <cfg> --node inference1` with the same HOME and key", "send SIGKILL to the started pid only, not its group", "poll lsof for up to 5 s"]}, "end_state": {"must_observe": ["exactly 1 LISTEN pid on 127.0.0.1:<P>, equal to the started pid", "keyed GET /v1/models returns 200 with an id set equal to the rendered router.yaml model_name set, including `implementer`", "`fleet status` router line ends `state=listen-alive-and-matching`", "the started process is still running at the 60 s mark (it did not exit 0)", "<tmp>/.testhome/.fleet/.run/inference1/router.json has `pid` equal to the started pid", "0 LISTEN pids on 127.0.0.1:<P> within 5 s of the SIGKILL"], "must_not_observe": ["`invalid choice: 'run'`", "0 LISTEN pids before the SIGKILL (empty port: no router came up)", "an empty `advertised=[]` router line from `fleet status`", "the started process exits 0 while a listener stays on the port", "a LISTEN pid on the port after the SIGKILL"]}}, {"start_ref": "foreign_listener_on_port", "action": {"actor": "background_job", "steps": ["start `python3 fleet/bin/fleet router run --config <cfg> --runtime-bin <resolve_litellm_binary()>` while model-list-server holds 127.0.0.1:<P>", "wait up to 15 s for it to exit"]}, "end_state": {"must_observe": ["exit code 1", "stderr `ERROR: port <P> is occupied; refusing to start`", "the foreign pid is still the only 1 LISTEN pid on 127.0.0.1:<P>"], "must_not_observe": ["exit code 0", "a `ready` line", "a second LISTEN pid on the port", "0 LISTEN pids on the port (the foreign program was killed)"]}}], "primary": true}, "maps_to_ac": null},
  {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN inference1 with this task's code synced and its installed document at ~/.fleet/config.json WHEN `fleet launchd install-router` runs over ssh, then the job's pid receives `kill -9` and `fleet start --only router` runs at once THEN the installer prints `router :4546 ready  bind=127.0.0.1  node_id=inference1`, `launchctl print` shows `state = running`, the job pid is the only `127.0.0.1:4546` listener, the plist has RunAtLoad and KeepAlive true and no `sk-`, `fleet status` ends `state=listen-alive-and-matching`, and the embed probe prints `status=200 dims=1024` from `127.0.0.1` or inference2; after the kill, `fleet start` exits 0 as supervised or already running, and within 60 s a new job pid is the only listener and the status line matches again", "flow_ref": null, "test_file": "tests/integration/router_launch_job_test.py", "test_function": "test_inference1_router_job_ready_and_restarts", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_job_ready_and_restarts", "positive_example": "after FLEET-001 is landed, synced and installed: the installer's last line is `router :4546 ready  bind=127.0.0.1  node_id=inference1`. `launchctl print` shows `state = running` and `pid = 81234`. lsof shows one listener, `127.0.0.1:4546`, pid 81234. The status line ends `state=listen-alive-and-matching`, and the embed probe prints `status=200 dims=1024 api_base=http://127.0.0.1:8003/v1`. After `kill -9 81234`, an immediate `fleet start --only router` prints `router :4546 supervised by com.justinrich.fleet-router` and exits 0; within 60 s `pid = 81377` is the only listener and the status line matches again", "red_input": "base: inference1 synced from cb096c2 has no installer, so `ssh inference1 'python3 ~/models/fleet/bin/fleet launchd install-router'` exits 2 with `invalid choice: 'install-router'`. `launchctl print gui/$(id -u)/com.justinrich.fleet-router` answers `Could not find service`, and the `fleet status` router line reads `advertised=[] ... state=listen-alive-but-wrong-models`", "test_tier": "integration", "verification_service": "real launchd gui domain and real LiteLLM router on inference1 over `ssh inference1`, real keyed /v1/models and /v1/embeddings on 127.0.0.1:4546, real `fleet start` and `fleet status` on the host, real oMLX on inference1 and inference2", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "real launchd + real LiteLLM on inference1 over ssh; real oMLX pool", "topology": "single-node", "negative_control": {"would_fail_if": ["no launch job exists (empty: base has none, `Could not find service`)", "the job runs the detached starter, so the 4546 listener is not the job's pid and a kill -9 leaves nothing to restart it", "`fleet start` still spawns a detached router while the job is loaded, so it wins the port and the job refuses in a loop", "the status probe omits the key, so a healthy keyed router reads an empty `advertised=[]`", "the router is disconnected from the pool, or a stub answers, so the embeddings call does not return a 1024-length vector"]}, "evidence": {"forms": ["stdout", "api_response", "event_log", "file_artifact"], "examples": ["launchctl print `state = running` / `pid = 81234`", "`status=200 dims=1024 api_base=http://127.0.0.1:8003/v1`", "plutil JSON of the installed plist", "`router :4546 supervised by com.justinrich.fleet-router`"], "required_capture": true}, "build_proof": {"range": "anything that proves a per-user launch job on inference1 runs the keyed loopback router itself, comes back by itself after it is killed with no second router started beside it, keeps no secret in its definition, and reports ready only when the router advertises its full rendered model set", "examples": ["a plistlib-rendered LaunchAgent with RunAtLoad and KeepAlive", "launchctl bootstrap into gui/<uid> followed by a keyed readiness wait", "`fleet start` deferring the router to a loaded job", "fleet status probing the router with its master key"]}, "cases": [{"start_ref": "inference1_router_synced", "action": {"actor": "cli_user", "steps": ["`ssh inference1 'python3 ~/models/fleet/bin/fleet launchd install-router'` and read its last stdout line", "`ssh inference1 'launchctl print gui/$(id -u)/com.justinrich.fleet-router'` and read `state` and `pid`", "`ssh inference1 'lsof -nP -iTCP:4546 -sTCP:LISTEN'`", "`ssh inference1 'plutil -convert json -o - ~/Library/LaunchAgents/com.justinrich.fleet-router.plist'` and `ssh inference1 'grep -c sk- ~/Library/LaunchAgents/com.justinrich.fleet-router.plist'`", "`ssh inference1 'python3 ~/models/fleet/bin/fleet status'`", "a one-shot python3 script piped to `ssh inference1 python3 -` reads FLEET_ROUTER_MASTER_KEY from ~/.config/fleet/router.env, POSTs /v1/embeddings to 127.0.0.1:4546 with model = the target of the installed document's `embed` alias and input `fulcrum`, and prints only `status=<code> dims=<n> api_base=<x-litellm-model-api-base>`, never the key"]}, "end_state": {"must_observe": ["installer last line `router :4546 ready  bind=127.0.0.1  node_id=inference1`", "`state = running` in launchctl print", "exactly 1 LISTEN row for port 4546, on `127.0.0.1:4546`, whose pid equals the job's `pid =` value", "plist `RunAtLoad` = true, `KeepAlive` = true, `ProgramArguments` containing `router`, `run`, `--config`, `/Users/inference1/.fleet/config.json`, and `grep -c sk-` printing `0`", "router status line ends `state=listen-alive-and-matching`", "`status=200 dims=1024` with `api_base` naming `127.0.0.1` or `inference2.tail011a51.ts.net`"], "must_not_observe": ["`invalid choice: 'install-router'`", "`Could not find service`", "0 LISTEN rows on port 4546 (empty port: the start state with no router)", "an empty `advertised=[]` router line", "`state=listen-alive-but-wrong-models`", "a LISTEN row on `*:4546`", "an `api_base` naming any machine other than inference1 or inference2"]}}, {"start_ref": "inference1_router_synced", "action": {"actor": "cli_user", "steps": ["after the first case, note the job pid N", "`ssh inference1 'kill -9 N'`", "immediately `ssh inference1 'python3 ~/models/fleet/bin/fleet start --only router'` and read its exit code and last line", "poll launchctl print, lsof on 4546 and `fleet status` for up to 60 s", "`ssh inference1 'grep -c \"is occupied; refusing to start\" ~/.fleet/.run/inference1/router.log'` before and after the drill"]}, "end_state": {"must_observe": ["`fleet start --only router` exits 0 with last line `router :4546 supervised by com.justinrich.fleet-router` or `router :4546 already running`", "within 60 s, `state = running` with a `pid =` value different from N", "exactly 1 LISTEN pid on `127.0.0.1:4546`, equal to the new job pid", "router status line `state=listen-alive-and-matching` again", "the `is occupied; refusing to start` count in router.log is the same after the drill as before it"], "must_not_observe": ["0 LISTEN pids on `127.0.0.1:4546` at the 60 s mark (empty port: nothing brought the router back)", "pid N still listening", "a 4546 listener whose pid is not the job pid (a detached router started by `fleet start`)", "an empty `advertised=[]` router line at the 60 s mark"]}}], "primary": false}, "maps_to_ac": null},
  {"id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN inference1 restarted by the owner after the last install and untouched since boot WHEN the proof reads the boot time, the plist mtime, `launchctl print`, the 4546 listener, `fleet status` and a keyed embeddings call THEN the boot time is later than the plist mtime, the job shows `state = running`, its pid is the only `127.0.0.1:4546` listener, the router line ends `state=listen-alive-and-matching`, and the probe prints `status=200 dims=1024`", "flow_ref": null, "test_file": "tests/integration/router_launch_job_test.py", "test_function": "test_inference1_router_back_after_reboot", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_back_after_reboot", "positive_example": "after the owner restarts inference1 with nobody touching it: boot time 1793000000 is later than plist mtime 1792990000, `state = running`, and the only listener on 127.0.0.1:4546 is the job pid, even though `com.justnr.omlx` ran `fleet start` at boot. The status line ends `state=listen-alive-and-matching`, and the embed probe prints `status=200 dims=1024`", "red_input": "base: `launchctl print gui/$(id -u)/com.justinrich.fleet-router` answers `Could not find service`. After a restart, any router on 4546 is a detached child of `com.justnr.omlx`'s boot `fleet start`, not a job pid. On a host where the job was installed but not restarted since, the boot time is older than the plist mtime and the test fails naming `no reboot since install`", "test_tier": "integration", "verification_service": "real reboot of inference1 performed by the owner, real launchd gui domain after automatic login, real LiteLLM router and oMLX pool, observed over `ssh inference1`", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "real launchd + real LiteLLM on inference1 after a real reboot", "topology": "single-node", "negative_control": {"would_fail_if": ["no launch job exists (empty: base has none)", "the job is installed without RunAtLoad, so nothing starts the router at login", "the boot-time `fleet start` from `com.justnr.omlx` spawns a detached router that wins the port, so the listener is not the job pid", "the router was reinstalled by hand after boot (plist mtime newer than the boot time)", "a static or stub program answers on 4546 instead of the launchd LiteLLM"]}, "evidence": {"forms": ["stdout", "api_response", "event_log", "file_artifact"], "examples": ["`{ sec = 1793000000, usec = 0 }` from kern.boottime", "launchctl print `state = running`", "`status=200 dims=1024`"], "required_capture": true}, "build_proof": {"range": "anything that proves the router on inference1 is serving its full role set after a restart, is the process its launch job started at login, and was not reinstalled by any person after the boot", "examples": ["a LaunchAgent with RunAtLoad loaded at automatic login", "`fleet start` deferring the router to the loaded job at boot"]}, "cases": [{"start_ref": "inference1_rebooted_untouched", "action": {"actor": "cli_user", "steps": ["fail with a named message, never skip, when `ssh inference1 'defaults read /Library/Preferences/com.apple.loginwindow autoLoginUser'` is not `inference1` or `ssh inference1 'fdesetup status'` is not `FileVault is Off.`", "`ssh inference1 'sysctl -n kern.boottime'` and `ssh inference1 'stat -f %m ~/Library/LaunchAgents/com.justinrich.fleet-router.plist'`", "`ssh inference1 'launchctl print gui/$(id -u)/com.justinrich.fleet-router'` and `ssh inference1 'lsof -nP -iTCP:4546 -sTCP:LISTEN'`", "`ssh inference1 'python3 ~/models/fleet/bin/fleet status'`", "the same keyed embeddings one-shot as the previous proof"]}, "end_state": {"must_observe": ["boot time `sec` is greater than the plist mtime", "`state = running`, and the only 1 LISTEN pid on `127.0.0.1:4546` equals the job's `pid =` value", "router status line ends `state=listen-alive-and-matching`", "`status=200 dims=1024`"], "must_not_observe": ["`Could not find service`", "0 LISTEN pids on `127.0.0.1:4546` after the restart (empty port: nothing brought the router back)", "an empty `advertised=[]` router line", "a 4546 listener whose pid is not the job pid", "boot time older than the plist mtime"]}}], "primary": false}, "maps_to_ac": null},
  {"id": "TC-1", "type": "test_criterion", "description": "The `fleet router run` pid is the only LISTEN pid on 127.0.0.1:<P> when it is started from the free-port inference1-shaped document.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_foreground_router_owns_listener", "positive_example": "`inference1_shaped_config_free_port` with the real LiteLLM"},
  {"id": "TC-2", "type": "test_criterion", "description": "No LISTEN pid remains on 127.0.0.1:<P> within 5 s when the `fleet router run` pid receives SIGKILL.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_foreground_router_owns_listener", "positive_example": "SIGKILL sent to the started pid only"},
  {"id": "TC-3", "type": "test_criterion", "description": "The `fleet status --config <cfg> --node inference1` router line ends `state=listen-alive-and-matching` when the keyed router serves its rendered set.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_foreground_router_owns_listener", "positive_example": "`FLEET_ROUTER_MASTER_KEY=sk-router-harness-test` in the child env of both commands"},
  {"id": "TC-4", "type": "test_criterion", "description": "`fleet router run` exits 1 with `ERROR: port <P> is occupied; refusing to start` when model-list-server already holds the port.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_foreground_router_owns_listener", "positive_example": "`foreign_listener_on_port`"},
  {"id": "TC-5", "type": "test_criterion", "description": "The only 127.0.0.1:4546 LISTEN pid equals the job's `pid =` value when the installer has printed `router :4546 ready  bind=127.0.0.1  node_id=inference1`.", "maps_to_ac": "AC-2", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_job_ready_and_restarts", "positive_example": "`fleet launchd install-router` run over `ssh inference1` on models main"},
  {"id": "TC-6", "type": "test_criterion", "description": "`grep -c sk-` on the installed plist prints `0` when the installer has run.", "maps_to_ac": "AC-2", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_job_ready_and_restarts", "positive_example": "the plist the installer wrote at ~/Library/LaunchAgents/com.justinrich.fleet-router.plist"},
  {"id": "TC-7", "type": "test_criterion", "description": "A job pid different from the killed one is the only 127.0.0.1:4546 listener within 60 s when the job's pid receives `kill -9`.", "maps_to_ac": "AC-2", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_job_ready_and_restarts", "positive_example": "`kill -9` of the pid `launchctl print` reports"},
  {"id": "TC-8", "type": "test_criterion", "description": "`fleet start --only router` exits 0 without starting a second 4546 listener when the job is loaded.", "maps_to_ac": "AC-2", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_job_ready_and_restarts", "positive_example": "`fleet start --only router` run right after the kill"},
  {"id": "TC-9", "type": "test_criterion", "description": "The only 127.0.0.1:4546 LISTEN pid equals the job's `pid =` value when inference1 has restarted with nobody touching it.", "maps_to_ac": "AC-3", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_back_after_reboot", "positive_example": "`inference1_rebooted_untouched`"},
  {"id": "TC-10", "type": "test_criterion", "description": "A keyed embeddings call through 127.0.0.1:4546 prints `status=200 dims=1024` when inference1 has restarted with nobody touching it.", "maps_to_ac": "AC-3", "verify": "python3 -m pytest tests/integration/router_launch_job_test.py -k test_inference1_router_back_after_reboot", "positive_example": "the one-shot embeddings probe right after the restart"}
 ],
 "guardrails": {"write_allowed": ["fleet/launch/router.py (MODIFY)", "fleet/launch/node.py (MODIFY)", "fleet/launchd/router_job.py (NEW)", "fleet/cli.py (MODIFY)", "fleet/launch/status.py (MODIFY)", "FLEET-SPEC.md (MODIFY)", "tests/integration/router_launch_job_test.py (NEW)"], "write_prohibited": ["fleet/fleet.json, fleet/fleet.inference1.json, fleet/fleet.inference2.json, fleet/fleet.holocron.json and fleet/fixtures/** - ROLE-003's role assignments and digest", "fleet/render/** - read as the pattern; the status change calls render_router_config as it is", "fleet/launchd/legacy.py - the legacy uninstall stays as it is", "tests/fleet/** - existing tests; ROLE-003 re-pins them and this task edits none", "scripts/** and fleet/shims/** - the sync and shim scripts are used as they are", "AGENTS.md, DEVICES.md and the owner's untracked research ledgers - never touched by this task"]},
 "exclusive_resources": ["fleet-load:inference1", "reboot:inference1"],
 "integration_obligations": []
}
-->
