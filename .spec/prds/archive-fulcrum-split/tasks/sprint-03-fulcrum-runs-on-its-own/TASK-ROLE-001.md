# ROLE-001 — The minis serve the fleet's roles live: inference1's router answers the hive's three roles from both minis, measured beside implementer

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Sequence: 3 · Wave: B
> Repo: models
> Repo Root: /Users/justinrich/models
> Assignee: python-implementer
> Priority: P0
> AGENT: planner=python-planner | implementer=python-implementer | reviewer=python-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: python-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=python-planner | implementer=python-implementer | reviewer=python-reviewer

Proposed By: python-planner

## BACKGROUND

**Problem.** ROLE-003 changes what the fleet document says, but the minis keep serving the old set until it is installed: inference1's keyed router on `:4546` lists only `implementer`, `implementer-mlx`, `orchestrator` and `qwen3-embedding`, so a `divergent` call answers `HTTP/1.1 400 Bad Request` and `embed` answers `Invalid model name passed in model=embed`.

**Why it matters.** Every hive run (HIVE-005, HIVE-006) calls `divergent`, `convergent` and `embed` through inference1's router, and the gate reads `served_by` naming only the two minis. PRD risk 28 also requires measuring a run's load on a 64 GB mini beside `implementer`: on 2026-09-22 the same mix wedged inference1 (models commit 38cd0d1).

**Current.** Both minis run oMLX 0.5.7 main servers on `:8003` (memory-guard aggressive, 8 GB hot cache) and keyed LiteLLM routers on `:4546`, from `~/.fleet/config.json` at digest `sha256:0a064449…`. inference1's `:8003` has run since 2026-09-22; both minis have been up 86 days.

**Desired.** Both minis run ROLE-003's documents. inference1's router answers `divergent`, `convergent` and `embed` from both minis, `reviewer` and `verifier` from inference2, and refuses a name in no pool. A run's worth of research calls answers beside a busy `implementer` without wedging a mini, and the measurement is on record.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Install only ROLE-003's landed documents, synced from models `main` with `bash scripts/sync-fleet-to-node.sh inference1` and `inference2`, never from a worktree or an unlanded branch.
- MUST: On each mini, in the owner's window, run in this order: `fleet validate`, `fleet init --replace`, `fleet farm --server main`, `fleet stop --only main` then `fleet start --only main`, then restart that mini's router (inference1 through `launchctl kickstart -k gui/$(id -u)/com.justinrich.fleet-router` when that job is loaded, otherwise `fleet stop --only router` then `fleet start --only router`; inference2 always the latter).
- MUST: Leave `~/models/fleet/fleet.<node>.json` and `~/.fleet/config.json` on each mini at one `fleet_digest`, with `node_id` intact: FLEET-001's job and HIVE-010 read `~/.fleet/config.json`, and `holo hive` with `HOLO_HIVE_HOST=local` takes `host` from its `node_id`.
- MUST: Read the router key only inside the remote shell (`. ~/.config/fleet/router.env`); never print, copy, log or commit it.
- NEVER: Run `fleet start --only router` on inference1 while `com.justinrich.fleet-router` is loaded; it would race the job.
- NEVER: Count an HTTP 507, a timeout or a wedge as a pass, and never choose a timeout: ROLE-003 fixed 600 s. If the slowest call needs more than 540 s, stop and report BLOCKED with the measured numbers.
- NEVER: Edit a launch job, remove anything, or touch a weight file on either mini; those belong to FLEET-001, HIVE-003 and ROLE-004.
- STRICTLY: Both proofs carry `@pytest.mark.live`, and the load proof runs only while this task holds `fleet-load:inference1` and `fleet-load:inference2`, so no hive live test runs at the same time.

## SPECIFICATION

**Objective:** Install ROLE-003's fleet documents on both minis and prove inference1's router serves the hive's three roles from both minis and the moved roles from inference2, measured under coding load.

**Success state:** `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles` passes: 13 names, 6 hive pairs at `http://127.0.0.1:8003/v1` and `http://inference2.tail011a51.ts.net:8003/v1`, divergent 200 from a mini, embed 1024, reviewer and verifier 200 from `http://inference2.tail011a51.ts.net:8003/v1`, `qwen3-reranker` 400, one digest per mini. `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load` passes with every call under 600 s, implementer 200 from both minis afterwards and no wedge, and `.tmp/ROLE-001/memory-under-load.json` records memory per mini.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **pool_router_live** (cli): inference1's keyed LiteLLM router on 127.0.0.1:4546, started from the fleet document its launch job names, after `bash scripts/sync-fleet-to-node.sh inference1` and `fleet init --config ~/models/fleet/fleet.inference1.json --replace` left ~/models/fleet/fleet.inference1.json and ~/.fleet/config.json at one digest; the oMLX main servers on inference1:8003 and inference2:8003 started by `fleet start --only main` over farms rebuilt by `fleet farm --server main`
  - both minis hold mlx-community/Qwen3.8-27B-8bit (28G), mlx-community/Muse-Glimmer-30B-4bit (18G), mlx-community/Qwen3-Embedding-0.6B-4bit-DWQ and lmstudio-community/Qwen3.6-35B-A3B-MLX-8bit; inference2 also holds lmstudio-community/Qwen3.6-27B-MLX-8bit and mlx-community/Devstral-Small-2505-4bit once ROLE-004 lands (on inference1 those two folders exist but are empty, read 2026-11-04)
  - the router key stays in ~/.config/fleet/router.env on each mini and is read there by the remote shell, never copied off the host or printed
  - the laptop's :4545 router and :8003 server are not in inference1's router node_set
- **implementer_busy_pool** (public_api): pool_router_live plus one streaming implementer chat completion (max_tokens 2048) in flight on each mini, sent through inference1's keyed router before the research calls start and confirmed on both bases by the x-litellm-model-api-base header
  - 2 implementer streams open, 1 answered from http://127.0.0.1:8003/v1 and 1 from http://inference2.tail011a51.ts.net:8003/v1
  - each mini's oMLX 0.5.7 main server runs with --memory-guard aggressive, --hot-cache-max-size 8GB, --max-concurrent-requests 4 on a 64 GB Apple M4 Pro

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — inference1's router answers the hive's roles from both minis and the moved roles from inference2 [PRIMARY]

**GIVEN** both minis running ROLE-003's documents after the install (`pool_router_live`)  
**WHEN** the test reads `/v1/models` and `/model/info` on inference1's keyed router, calls `divergent`, `convergent`, `embed`, `reviewer`, `verifier` and `qwen3-reranker` through it, and reads `fleet_digest` from both copies on each mini  
**THEN** the router lists exactly 13 names; `divergent`, `convergent` and `embed` sit at `http://127.0.0.1:8003/v1` and `http://inference2.tail011a51.ts.net:8003/v1` only; divergent and convergent answer 200 with a header naming one of those bases; embed returns 1024 numbers; reviewer and verifier answer 200 from `http://inference2.tail011a51.ts.net:8003/v1`; `qwen3-reranker` answers 400 naming itself; both copies on each mini carry the repo's new digest

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `tests/integration/test_hive_role_pool.py` |
| Test function | `ROLE001_pool_serves_hive_roles` |
| Tier | `integration` |
| Verification service | inference1's keyed LiteLLM router on 127.0.0.1:4546 reached over real SSH, with the oMLX main servers on inference1:8003 and inference2:8003 |
| Surface policy | `null` |
| Verify | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles` |
| Positive example | after ROLE-003's documents are installed on both minis: /v1/models lists the 13 names; a divergent call returns 200 with x-litellm-model-api-base http://127.0.0.1:8003/v1 or http://inference2.tail011a51.ts.net:8003/v1; embed returns a 1024-length vector; reviewer and verifier return 200 from http://inference2.tail011a51.ts.net:8003/v1; model=qwen3-reranker returns 400; on both minis ~/models/fleet/fleet.<node>.json and ~/.fleet/config.json carry the new digest |
| RED input | models cb096c2 as installed today: inference1:4546 /v1/models lists only implementer, implementer-mlx, orchestrator, qwen3-embedding, so the divergent call answers HTTP 400 `Invalid model name` and the test fails naming divergent |

Gate steps 5, 7, 8, 9, 10, 11 and 32 read this outcome; steps 13, 15, 16, 21, 25, 28, 34, 37 and 39 need it for every hive run and `served_by` read.

SCENARIO_SUMMARY: Read the 13 names and 6 hive pairs on inference1's router, call every role through it and see each answered by its mini, and the unknown name refused.

### AC-2 — A run's worth of research calls answers beside a busy implementer without wedging a mini

**GIVEN** one streaming `implementer` call open on each mini (`implementer_busy_pool`)  
**WHEN** two rounds of `divergent` then `convergent` (about 6,000-token prompts, max_tokens 4096) and 32 `embed` calls go through inference1's router while memory and ssh round trips are sampled every 5 s on both minis  
**THEN** every call answers 200 from a mini in under 600 s, an `implementer` call then answers 200 from each mini, `ssh inference1 true` never takes longer than 10 s, and the artifact records each mini's minimum free memory and maximum swap

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `tests/integration/test_hive_role_pool.py` |
| Test function | `ROLE001_research_beside_implementer_load` |
| Tier | `integration` |
| Verification service | both minis' oMLX 0.5.7 main servers (64 GB, memory-guard aggressive) reached through inference1's keyed router on :4546, with memory sampled on each mini over real SSH |
| Surface policy | `null` |
| Verify | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load` |
| Positive example | with an implementer stream open on each mini, divergent, convergent, divergent, convergent (max_tokens 4096) and 32 embeds all return 200 from the two minis inside 600 s each, an implementer call then answers 200 from each mini, and .tmp/ROLE-001/memory-under-load.json records each mini's minimum memory_free_pct and maximum swap_used_mb |
| RED input | models cb096c2: divergent is not served by the pool (HTTP 400); and with request_timeout_s still 20, a 4096-token divergent call on a mini would be cut at 20 s, so the test fails naming the role and the limit |

Gate step 17 repeats the coexistence check by hand after the first full run.

SCENARIO_SUMMARY: Load both minis with implementer, run a run's worth of research calls through the router, and read every call answered in time with memory recorded.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | inference1's `/v1/models` lists exactly the 13 names `compat-spike`, `convergent`, `divergent`, `embed`, `implementer`, `implementer-mlx`, `orchestrator`, `qwen-coder`, `qwen3-embedding`, `research`, `reviewer`, `reviewer-mlx`, `verifier` after the install. | AC-1 | happy_path | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles` |
| TC-2 | inference1's `/model/info` pairs for `divergent`, `convergent` and `embed` are exactly those names at `http://127.0.0.1:8003/v1` and `http://inference2.tail011a51.ts.net:8003/v1`. | AC-1 | happy_path | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles` |
| TC-3 | A `divergent` call through inference1's router answers HTTP 200 with an `x-litellm-model-api-base` of one of the two mini bases. | AC-1 | happy_path | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles` |
| TC-4 | An `embed` call through inference1's router returns a vector of length 1024. | AC-1 | happy_path | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles` |
| TC-5 | `reviewer` and `verifier` calls through inference1's router answer HTTP 200 with `x-litellm-model-api-base: http://inference2.tail011a51.ts.net:8003/v1`. | AC-1 | happy_path | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles` |
| TC-6 | A `qwen3-reranker` call through inference1's router answers HTTP 400 with a message containing `model=qwen3-reranker`. | AC-1 | error | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles` |
| TC-7 | On each mini, `~/models/fleet/fleet.<node>.json` and `~/.fleet/config.json` record the repo's new `fleet_digest`. | AC-1 | edge_case | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles` |
| TC-8 | Every research and embed call in the load test answers in under 600 seconds when an implementer stream is open on each mini. | AC-2 | boundary | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load` |
| TC-9 | An `implementer` call answers HTTP 200 from each mini's base after the research rounds. | AC-2 | happy_path | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load` |
| TC-10 | `ssh inference1 true` returns within 10 seconds in every sample taken during the load test. | AC-2 | boundary | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load` |

## READING LIST (canonical pattern first)

- fleet/render/router_pool.py :80-158 — derive_role_pool (self renders as 127.0.0.1, peers as <node>.tail011a51.ts.net) and filter_role_pool by node_set
- fleet/README.md :55-73, 107-138 — deploy to minis (sync-fleet-to-node.sh, validate), node_id as the only per-node key, router start and readiness
- fleet/cli.py :382-440, 948-990 — the digest record flag and the init install flag (installs ~/.fleet/config.json, archives the previous one by digest)
- fleet/launch/server.py :132-165 — a main server counts as running only when it advertises exactly the expected basenames, so the farm must be rebuilt before restart
- scripts/sync-fleet-to-node.sh :1-15 — copying fleet/ to a mini by SSH alias
- conftest.py :19-31, 86-91 — live-test marking by filename; the new file marks its live tests with @pytest.mark.live instead
- tests/fleet/test_shadow_lifecycle.py :203-258 — a live test that renders the Mac's router and expects 12 names; after ROLE-003 it has 13 and every backend is a mini
- tests/fleet/test_router_json_litellm_boot.py :40-70, 255-320 — a live test that pins `embed` as hidden
- tests/fleet/test_model_server_models.py :80-110 — a live test that expects 4 servers including laptop:8003 and laptop:8004; after ROLE-003 there are 2

## GUARDRAILS

**WRITE-ALLOWED**

- tests/integration/test_hive_role_pool.py (NEW)
- tests/fleet/test_router_json_litellm_boot.py (MODIFY)
- tests/fleet/test_shadow_lifecycle.py (MODIFY)
- tests/fleet/test_model_server_models.py (MODIFY)

**WRITE-PROHIBITED**

- fleet/** - ROLE-003's documents and FLEET-001's code; this task installs them and never edits them
- tests/fleet/** except the three live files in WRITE-ALLOWED - ROLE-003's re-pins and the declared debt
- tests/integration/test_fleet_topology.py (ROLE-003), tests/integration/router_launch_job_test.py (FLEET-001), tests/integration/test_inference2_role_weights.py (ROLE-004)
- scripts/**, conftest.py and .githooks/pre-commit - used as they are
- DEVICES.md and the untracked deep-research-*.md ledgers - the owner's
- on the minis: launch job plists, weight folders and anything a `holocron-*` job owns - FLEET-001's, ROLE-004's and HIVE-003's

**SUPERSEDES** (existing tests this task edits)

- tests/fleet/test_router_json_litellm_boot.py
- tests/fleet/test_shadow_lifecycle.py
- tests/fleet/test_model_server_models.py

**EXCLUSIVE RESOURCES**

- `fleet-load:inference1`
- `fleet-load:inference2`

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **prd**: 06-uc-hive.md UC-HIVE-01 AC-4; 12-e2e-testing-criteria.md T-HIVE-018; 11-technical-requirements/00-planning-defaults.md § Inference host (Pool, Source of truth, Machine names); 11-technical-requirements/08-technical-risks.md risk 24; 11-technical-requirements/08-technical-risks.md risk 28; 11-technical-requirements/09-capability-chains.md CAP-HOST-01
- **provide**: CONTRACT-FLEET-HIVE-ROLES-1: on inference1, the keyed LiteLLM router at 127.0.0.1:<fleet.nodes.inference1.router.port = 4546> (Bearer key from the variable named by master_key_env, FLEET_ROUTER_MASTER_KEY, in ~/.config/fleet/router.env) lists divergent, convergent and embed among 13 names at GET /v1/models and /model/info; every deployment of those three has api_base http://127.0.0.1:8003/v1 (inference1 itself) or http://inference2.tail011a51.ts.net:8003/v1; reviewer, qwen-coder and verifier are answered by inference2 only; every answer carries x-litellm-model-api-base; a name outside every pool answers HTTP 400 with no fallback; embed returns 1024-length vectors; divergent and convergent are bounded per call at 600 s. On each mini ~/models/fleet/fleet.<node>.json and ~/.fleet/config.json carry one fleet_digest
- **boundary_contract**: CONTRACT-FLEET-HIVE-ROLES-1 — runtime HTTP contract plus the installed fleet document; no code is shared across repos; provider models:ROLE-001, consumer holocron: the hive's role-only model client and its served_by translation (mastra-planner lens)

## DESIGN / CODE PATTERN

**References**

- /Users/justinrich/Projects/holocron/.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Inference host: Router, Pool, Machine names)
- /Users/justinrich/Projects/holocron/.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risk 28: measure a full run under that load)
- /Users/justinrich/Projects/holocron/.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md (T-HIVE-018)

**Interaction notes**

- SELF RENDERS AS LOOPBACK: on inference1's router its own server is `http://127.0.0.1:8003/v1` and inference2 is `http://inference2.tail011a51.ts.net:8003/v1` (fleet/render/router_pool.py). The hive's `served_by` translates `127.0.0.1` to `inference1`.
- FARM COUNTS after the install: inference1 main 4 links for 6 roles (35B-A3B, Qwen3.8-27B-8bit, Muse-Glimmer, embedding); inference2 main 6 links for 9 roles (adds the 27B reviewer and Devstral). `fleet start --only main` is ready only when the server advertises exactly those basenames.
- MEMORY (about 48 GB usable per mini): the hive's run set fits alone (47 GB); implementer with divergent (63 GB) or convergent (53 GB) does not, so oMLX unloads by last use. A model it cannot load while another is in use is refused by oMLX 0.5.7 with HTTP 507; the router then tries the other mini (num_retries 2). The test records any 507 it sees; it never counts one as a pass.
- TIMEOUT: ROLE-003 sets `request_timeout_s` 600 on divergent and convergent, equal to the hive's per-call limit; today's 20 s would cut off every real Fulcrum call.
- KEY HANDLING: every router call runs on the mini as `ssh inferenceN '. ~/.config/fleet/router.env; curl … -H "Authorization: Bearer $FLEET_ROUTER_MASTER_KEY" …'`; the key expands in the remote shell only.
- MEMORY SAMPLES per mini every 5 s: `memory_pressure -Q` (free %), `sysctl -n vm.swapusage`, the main server's RSS from `~/.fleet/.run/<node>/main.pid`, and an `ssh <mini> true` round trip.

**Pattern source:** tests/fleet/test_sync_fleet_to_node.py (real ssh to the mini aliases); fleet/launch/server.py:132-165 (exact advertised set)

**Anti-pattern:** A key in a test, log or argv on the Mac; `fleet start --only router` racing the launch job; a 507 or timeout counted as a pass; a timeout value chosen after the fact; an install from an unlanded worktree.

## AGENT INSTRUCTIONS (TDD Flow)

RED. Write tests/integration/test_hive_role_pool.py with the two tests (`ROLE001_pool_serves_hive_roles`, `ROLE001_research_beside_implementer_load`), both `@pytest.mark.live`. Run both verify commands before the install: each fails on `divergent` answering HTTP 400. Save the output under `.tmp/ROLE-001/cycle-1/red/`.

INSTALL, in the owner's window, with ROLE-003 landed on models main and ROLE-004's weights on inference2: `bash scripts/sync-fleet-to-node.sh inference1` and `bash scripts/sync-fleet-to-node.sh inference2`. On each mini N: `ssh inferenceN 'python3 ~/models/fleet/bin/fleet validate --config ~/models/fleet/fleet.inferenceN.json --node inferenceN'`, then `… fleet init --config ~/models/fleet/fleet.inferenceN.json --replace`, then `… fleet farm --config ~/.fleet/config.json --node inferenceN --server main`, then `… fleet stop --only main` and `… fleet start --only main`.

ROUTERS. On inference1: if `ssh inference1 'launchctl print gui/$(id -u)/com.justinrich.fleet-router >/dev/null 2>&1'` exits 0, run `ssh inference1 'launchctl kickstart -k gui/$(id -u)/com.justinrich.fleet-router'`; otherwise `ssh inference1 'python3 ~/models/fleet/bin/fleet stop --only router && python3 ~/models/fleet/bin/fleet start --only router'`. On inference2 run the stop/start pair. The window's order is this install, then FLEET-001's install and crash proof, then the gate's restart, then the reboot proof.

GREEN. Run `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles`, then re-pin and run the three live files, then `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load` last. Keep the outputs and `.tmp/ROLE-001/memory-under-load.json` under `.tmp/ROLE-001/cycle-N/green/`. Commit through the hook (ROLE-003 made it green on the Mac).

ROLLBACK if the install breaks a mini: on that mini run `python3 ~/models/fleet/bin/fleet init --config ~/.fleet/config-history/sha256:0a064449f94114e1ca7bb379212b23a951c76c557670d30257c59b24507bd609.json --replace`, rebuild the farm and restart main and the router the same way.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 (live) | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles` | exit 0 | 13 names, 6 hive pairs, every role answered by its mini, qwen3-reranker refused |
| GREEN AC-2 (live, about 20-30 minutes) | `python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load` | exit 0 | every call under 600 s, implementer 200 from both minis afterwards, no ssh sample over 10 s |
| live re-pin: boot | `python3 -m pytest tests/fleet/test_router_json_litellm_boot.py` | exit 0 | the laptop-rendered router boots with `embed` among its exposed names and only mini backends |
| live re-pin: shadow | `python3 -m pytest tests/fleet/test_shadow_lifecycle.py` | exit 0 | the shadow router lists 13 names and its implementer completion is answered by a mini |
| live re-pin: servers | `python3 -m pytest tests/fleet/test_model_server_models.py` | exit 0 | 2 live servers, inference1:8003 and inference2:8003, each matching a direct GET |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the new test and the three live re-pins changed |

The `.githooks/pre-commit` hook (`python3 -m pytest -m "not live"`) runs on every commit. It is not a gate command here; never bypass it.

## AGENT ASSIGNMENT

- planner `python-planner` / implementer `python-implementer` / reviewer `python-reviewer`
- Rationale: Installing a fleet document (sync, `fleet init`, `fleet farm`, `fleet start`) and proving its router pools live is the python suite's fleet config and render domain; the launch job it restarts through is FLEET-001's and is only called here.
- Standing `models` reviewers (AGENTS.md): `security-reviewer` on fleet work and `test-quality-reviewer` always; the task's reviewer of record stays `python-reviewer`.

## EVIDENCE GATES

- RED and GREEN outputs for both tokens under `.tmp/ROLE-001/cycle-N/`
- `.tmp/ROLE-001/pool-serves-roles.json` and `.tmp/ROLE-001/memory-under-load.json`, holding status, seconds and api_base per call and memory samples per mini, and holding no key
- each mini's `fleet start --only main` ready line and the router restart output from the install
- every 507 or non-200 the load test saw, quoted with its body

## REVIEW CRITERIA

- Both proofs ran against the real minis after the install, through the real keyed router
- The 13 names, the 6 hive pairs and the reviewer/verifier base match the gate steps' literals
- No 507, timeout or wedge was counted as a pass, and no timeout value was chosen
- Both copies of the fleet document carry one digest on each mini, with `node_id` intact
- No key appears in any committed file or log
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** ROLE-003 (the landed fleet documents and fixtures it syncs to the minis, installs with fleet init and asserts against)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- FLEET-SPEC.md
- pytest.ini
- ~/Projects/brain/docs/PYTHON-VALIDATION-GATES.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

OWNER DECISION (2026-11-04, decided): "these models should be served on inference1 and inference2 ... they can be accessed via herdr". This task makes it real on the machines.

OPEN OWNER QUESTION this task waits on: question 1, the machine window, items (d) the model server and router on both minis restart once, about 2 minutes each, when the new document is installed, and (e) a load test of about 30 minutes keeps `implementer` busy on both minis. It is open, not decided; nothing on the minis changes before the answer.

NOT PROVEN HERE: the hive's named failure for an HTTP 507 is HIVE-005's mapping and lands with no machine proof this sprint. This task records whether a 507 happens under load and must not report the mapping as proven.

SETTLED WITH FLEET-001: its launch job renders inference1's router from `~/.fleet/config.json` (`--config /Users/inference1/.fleet/config.json`), the same file HIVE-010 reads. Gate steps 5 and 32 (`fleet status` router line `state=listen-alive-and-matching`) also need FLEET-001's keyed, node-scoped status.

KNOWN LIMIT (declared by local-first-daemon-planner): inference2 alone serves reviewer, qwen-coder and verifier, and has no automatic login; if inference2's `:8003` crashes or inference2 restarts, those three stay down until someone runs `fleet start --only main` there or logs in at its screen.

NOT THIS TASK: the decoy server on the Mac for FLOW-HIVE01-models-from-pool-only case 1 belongs to HIVE-005's test. Seven live tests that check the Mac's own servers or `fleet baseline` (tests/fleet/test_baseline_readonly_guard.py, test_baseline_schema_compare.py, test_baseline_show_guard.py, test_baseline_show_views.py, test_router_baseline_probe.py, test_configured_down_routers.py, test_model_server_bind.py) are declared debt and untouched.

EXISTING TESTS (owner decision 3): the three live files in WRITE-ALLOWED are listed as (MODIFY) and in SUPERSEDES; the plan checker reports TEST_PATH_OUTSIDE_SPRINT_LANE on them until brain issue #44 lands.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "ROLE-001", "repo": "models", "task_type": "FEATURE", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"pool_router_live": {"description": "inference1's keyed LiteLLM router on 127.0.0.1:4546, started from the fleet document its launch job names, after `bash scripts/sync-fleet-to-node.sh inference1` and `fleet init --config ~/models/fleet/fleet.inference1.json --replace` left ~/models/fleet/fleet.inference1.json and ~/.fleet/config.json at one digest; the oMLX main servers on inference1:8003 and inference2:8003 started by `fleet start --only main` over farms rebuilt by `fleet farm --server main`", "seed_method": "cli", "records": ["both minis hold mlx-community/Qwen3.8-27B-8bit (28G), mlx-community/Muse-Glimmer-30B-4bit (18G), mlx-community/Qwen3-Embedding-0.6B-4bit-DWQ and lmstudio-community/Qwen3.6-35B-A3B-MLX-8bit; inference2 also holds lmstudio-community/Qwen3.6-27B-MLX-8bit and mlx-community/Devstral-Small-2505-4bit once ROLE-004 lands (on inference1 those two folders exist but are empty, read 2026-11-04)", "the router key stays in ~/.config/fleet/router.env on each mini and is read there by the remote shell, never copied off the host or printed", "the laptop's :4545 router and :8003 server are not in inference1's router node_set"]}, "implementer_busy_pool": {"description": "pool_router_live plus one streaming implementer chat completion (max_tokens 2048) in flight on each mini, sent through inference1's keyed router before the research calls start and confirmed on both bases by the x-litellm-model-api-base header", "seed_method": "public_api", "records": ["2 implementer streams open, 1 answered from http://127.0.0.1:8003/v1 and 1 from http://inference2.tail011a51.ts.net:8003/v1", "each mini's oMLX 0.5.7 main server runs with --memory-guard aggressive, --hot-cache-max-size 8GB, --max-concurrent-requests 4 on a 64 GB Apple M4 Pro"]}}, "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN both minis running ROLE-003's documents after the install (`pool_router_live`) WHEN the test reads `/v1/models` and `/model/info` on inference1's keyed router, calls `divergent`, `convergent`, `embed`, `reviewer`, `verifier` and `qwen3-reranker` through it, and reads `fleet_digest` from both copies on each mini THEN the router lists exactly 13 names; `divergent`, `convergent` and `embed` sit at `http://127.0.0.1:8003/v1` and `http://inference2.tail011a51.ts.net:8003/v1` only; divergent and convergent answer 200 with a header naming one of those bases; embed returns 1024 numbers; reviewer and verifier answer 200 from `http://inference2.tail011a51.ts.net:8003/v1`; `qwen3-reranker` answers 400 naming itself; both copies on each mini carry the repo's new digest", "flow_ref": null, "test_file": "tests/integration/test_hive_role_pool.py", "test_function": "ROLE001_pool_serves_hive_roles", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles", "positive_example": "after ROLE-003's documents are installed on both minis: /v1/models lists the 13 names; a divergent call returns 200 with x-litellm-model-api-base http://127.0.0.1:8003/v1 or http://inference2.tail011a51.ts.net:8003/v1; embed returns a 1024-length vector; reviewer and verifier return 200 from http://inference2.tail011a51.ts.net:8003/v1; model=qwen3-reranker returns 400; on both minis ~/models/fleet/fleet.<node>.json and ~/.fleet/config.json carry the new digest", "red_input": "models cb096c2 as installed today: inference1:4546 /v1/models lists only implementer, implementer-mlx, orchestrator, qwen3-embedding, so the divergent call answers HTTP 400 `Invalid model name` and the test fails naming divergent", "test_tier": "integration", "verification_service": "inference1's keyed LiteLLM router on 127.0.0.1:4546 reached over real SSH, with the oMLX main servers on inference1:8003 and inference2:8003", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "inference1's keyed LiteLLM router on 127.0.0.1:4546 reached over real SSH, with the oMLX main servers on inference1:8003 and inference2:8003", "topology": "multi-node", "negative_control": {"would_fail_if": ["the minis' main servers are left serving only implementer, orchestrator and qwen3-embedding (document unchanged), so divergent answers HTTP 400", "the embed alias stays hidden (exposed false), so embed answers HTTP 400", "a stub or static listener stands on :4546 instead of LiteLLM, so no x-litellm-model-api-base header comes back", "the router is disconnected from the pool, or the laptop or the holocron device enters it, so an api_base outside the two minis appears", "a mock completion is returned, so the content is empty or the vector length is not 1024"]}, "evidence": {"forms": ["api_response", "stdout", "file_artifact"], "examples": ["`.tmp/ROLE-001/pool-serves-roles.json` holding the /v1/models ids, the six /model/info pairs, and each call's HTTP status and x-litellm-model-api-base"], "required_capture": true}, "build_proof": {"range": "anything that proves inference1's keyed router answers divergent, convergent and embed with real output from inference1 or inference2 only, and refuses a name its pool does not serve", "examples": ["serves entries for divergent and convergent on both minis' main server plus an exposed embed alias, synced, installed with fleet init and served after a farm rebuild and restart"]}, "cases": [{"start_ref": "pool_router_live", "action": {"actor": "cli_user", "steps": ["over ssh inference1, with the key read from ~/.config/fleet/router.env by the remote shell, GET http://127.0.0.1:4546/v1/models and GET /model/info", "POST /v1/chat/completions model=divergent, one user message 'Name the largest planet in one word.', max_tokens 32", "POST /v1/chat/completions model=convergent with the same message", "POST /v1/embeddings model=embed input='passage: Fulcrum runs on its own'", "on each mini read `fleet_digest` from ~/models/fleet/fleet.<node>.json and from ~/.fleet/config.json"]}, "end_state": {"must_observe": ["`/v1/models` ids are exactly the 13 names `compat-spike`, `convergent`, `divergent`, `embed`, `implementer`, `implementer-mlx`, `orchestrator`, `qwen-coder`, `qwen3-embedding`, `research`, `reviewer`, `reviewer-mlx`, `verifier`", "the /model/info pairs for those 3 names are exactly 6: each name at `http://127.0.0.1:8003/v1` and at `http://inference2.tail011a51.ts.net:8003/v1`", "the divergent and convergent calls each return HTTP 200 with non-empty `choices[0].message.content` and an `x-litellm-model-api-base` header equal to one of those 2 bases", "the embed call returns HTTP 200 with an embedding of length 1024", "on each mini, ~/models/fleet/fleet.<node>.json and ~/.fleet/config.json record the same `fleet_digest` as the repo's 4 authored copies"], "must_not_observe": ["`/v1/models` ids exactly `['implementer', 'implementer-mlx', 'orchestrator', 'qwen3-embedding']` (the start signature on cb096c2)", "HTTP 400 `Invalid model name` for divergent, convergent or embed", "an api_base containing `laptop.`, `holocron.` or `:4545`", "an empty completion or an empty embedding", "`sha256:0a064449f94114e1ca7bb379212b23a951c76c557670d30257c59b24507bd609` in either copy on either mini"]}}, {"start_ref": "pool_router_live", "action": {"actor": "cli_user", "steps": ["POST /v1/chat/completions model=qwen3-reranker (the hive's retired rerank model, served by no machine) through the same keyed router"]}, "end_state": {"must_observe": ["HTTP 400 whose error message contains `model=qwen3-reranker`"], "must_not_observe": ["HTTP 200", "an `x-litellm-model-api-base` header", "an empty error body"]}}, {"start_ref": "pool_router_live", "action": {"actor": "cli_user", "steps": ["POST /v1/chat/completions model=reviewer, then model=verifier, each one user message 'Reply with the word ready.', max_tokens 16, through inference1's keyed router"]}, "end_state": {"must_observe": ["both calls return HTTP 200 with non-empty content and `x-litellm-model-api-base: http://inference2.tail011a51.ts.net:8003/v1`"], "must_not_observe": ["`x-litellm-model-api-base: http://127.0.0.1:8003/v1` (inference1 does not serve reviewer or verifier)", "HTTP 400 `Invalid model name` for reviewer (the start signature on cb096c2)", "an empty completion"]}}], "primary": true}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN one streaming `implementer` call open on each mini (`implementer_busy_pool`) WHEN two rounds of `divergent` then `convergent` (about 6,000-token prompts, max_tokens 4096) and 32 `embed` calls go through inference1's router while memory and ssh round trips are sampled every 5 s on both minis THEN every call answers 200 from a mini in under 600 s, an `implementer` call then answers 200 from each mini, `ssh inference1 true` never takes longer than 10 s, and the artifact records each mini's minimum free memory and maximum swap", "flow_ref": null, "test_file": "tests/integration/test_hive_role_pool.py", "test_function": "ROLE001_research_beside_implementer_load", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load", "positive_example": "with an implementer stream open on each mini, divergent, convergent, divergent, convergent (max_tokens 4096) and 32 embeds all return 200 from the two minis inside 600 s each, an implementer call then answers 200 from each mini, and .tmp/ROLE-001/memory-under-load.json records each mini's minimum memory_free_pct and maximum swap_used_mb", "red_input": "models cb096c2: divergent is not served by the pool (HTTP 400); and with request_timeout_s still 20, a 4096-token divergent call on a mini would be cut at 20 s, so the test fails naming the role and the limit", "test_tier": "integration", "verification_service": "both minis' oMLX 0.5.7 main servers (64 GB, memory-guard aggressive) reached through inference1's keyed router on :4546, with memory sampled on each mini over real SSH", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "both minis' oMLX 0.5.7 main servers (64 GB, memory-guard aggressive) reached through inference1's keyed router on :4546, with memory sampled on each mini over real SSH", "topology": "multi-node", "negative_control": {"would_fail_if": ["the 20-second request_timeout_s on divergent and convergent is kept, so a 4096-token call on a mini is cut at 20 s with a timeout instead of a completion", "a backend wedges and the router waits silently, so a call is still open 30 s after its role's request_timeout_s", "the mini thrashes, so `ssh inference1 true` takes longer than 10 s or :8003 stops answering /v1/models", "implementer cannot be loaded again after the research calls (a disconnected or stub server)", "the measurement artifact is empty or static, with no memory samples"]}, "evidence": {"forms": ["file_artifact", "api_response", "stdout"], "examples": ["`.tmp/ROLE-001/memory-under-load.json` with per-call {role, status, seconds, api_base} and per-mini samples {memory_free_pct, swap_used_mb, omlx_rss_mb, ssh_rtt_s}"], "required_capture": true}, "build_proof": {"range": "anything that proves a mini that serves implementer also serves divergent, convergent and embed for a run's worth of calls, every call answered within its limit or refused by name, with coding calls still answered afterwards", "examples": ["the installed documents' request_timeout_s 600, with the slowest observed call recorded beside it"]}, "cases": [{"start_ref": "implementer_busy_pool", "action": {"actor": "cli_user", "steps": ["while both implementer streams run, send through inference1:4546 two rounds of divergent then convergent, each a prompt of about 6,000 tokens with max_tokens 4096, and 32 embed calls", "every 5 s sample `memory_pressure -Q`, `sysctl -n vm.swapusage`, the main server's RSS and an `ssh <mini> true` round trip on both minis", "after the rounds, send implementer calls through the router until each of the 2 bases has answered one"]}, "end_state": {"must_observe": ["all 4 divergent and convergent calls return HTTP 200 with non-empty content from `http://127.0.0.1:8003/v1` or `http://inference2.tail011a51.ts.net:8003/v1`", "all 32 embed calls return HTTP 200 with vectors of length 1024", "every call's seconds is below 600, the `request_timeout_s` ROLE-003 sets for divergent and convergent", "the artifact names the slowest divergent call and the slowest convergent call, each with a seconds value above 0 and below 600", "after the rounds an implementer call returns HTTP 200 from each of the 2 bases", "the artifact records at least 1 sample per mini per 5 s of the run and each mini's minimum `memory_free_pct` and maximum `swap_used_mb`"], "must_not_observe": ["a call with no response 30 s after its role's limit", "HTTP 400 `Invalid model name`", "`request_timeout_s` 20 on divergent or convergent", "`ssh inference1 true` taking longer than 10 s", "an empty samples list"]}}], "primary": false}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "inference1's `/v1/models` lists exactly the 13 names `compat-spike`, `convergent`, `divergent`, `embed`, `implementer`, `implementer-mlx`, `orchestrator`, `qwen-coder`, `qwen3-embedding`, `research`, `reviewer`, `reviewer-mlx`, `verifier` after the install.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles", "positive_example": "the router rendered from ROLE-003's documents, keyed, on 127.0.0.1:4546"}, {"id": "TC-2", "type": "test_criterion", "description": "inference1's `/model/info` pairs for `divergent`, `convergent` and `embed` are exactly those names at `http://127.0.0.1:8003/v1` and `http://inference2.tail011a51.ts.net:8003/v1`.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles", "positive_example": "6 pairs, no laptop, holocron or :4545 base"}, {"id": "TC-3", "type": "test_criterion", "description": "A `divergent` call through inference1's router answers HTTP 200 with an `x-litellm-model-api-base` of one of the two mini bases.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles", "positive_example": "`Name the largest planet in one word.` with max_tokens 32 answers 200 from inference1 or inference2"}, {"id": "TC-4", "type": "test_criterion", "description": "An `embed` call through inference1's router returns a vector of length 1024.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles", "positive_example": "`passage: Fulcrum runs on its own` returns 1024 numbers"}, {"id": "TC-5", "type": "test_criterion", "description": "`reviewer` and `verifier` calls through inference1's router answer HTTP 200 with `x-litellm-model-api-base: http://inference2.tail011a51.ts.net:8003/v1`.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles", "positive_example": "`Reply with the word ready.` with max_tokens 16 answers 200 from inference2 for both"}, {"id": "TC-6", "type": "test_criterion", "description": "A `qwen3-reranker` call through inference1's router answers HTTP 400 with a message containing `model=qwen3-reranker`.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles", "positive_example": "the retired rerank name, served by no machine, is refused with no fallback"}, {"id": "TC-7", "type": "test_criterion", "description": "On each mini, `~/models/fleet/fleet.<node>.json` and `~/.fleet/config.json` record the repo's new `fleet_digest`.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles", "positive_example": "both copies on both minis carry the digest ROLE-003 recorded"}, {"id": "TC-8", "type": "test_criterion", "description": "Every research and embed call in the load test answers in under 600 seconds when an implementer stream is open on each mini.", "maps_to_ac": "AC-2", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load", "positive_example": "two rounds of divergent and convergent at max_tokens 4096 plus 32 embeds all answer 200 in time"}, {"id": "TC-9", "type": "test_criterion", "description": "An `implementer` call answers HTTP 200 from each mini's base after the research rounds.", "maps_to_ac": "AC-2", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load", "positive_example": "implementer reloads on both minis after the research models ran"}, {"id": "TC-10", "type": "test_criterion", "description": "`ssh inference1 true` returns within 10 seconds in every sample taken during the load test.", "maps_to_ac": "AC-2", "verify": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load", "positive_example": "no wedge: every 5-second sample's ssh round trip stays under 10 s"}], "guardrails": {"write_allowed": ["tests/integration/test_hive_role_pool.py (NEW)", "tests/fleet/test_router_json_litellm_boot.py (MODIFY)", "tests/fleet/test_shadow_lifecycle.py (MODIFY)", "tests/fleet/test_model_server_models.py (MODIFY)"], "write_prohibited": ["fleet/** - ROLE-003's documents and FLEET-001's code; this task installs them and never edits them", "tests/fleet/** except the three live files in WRITE-ALLOWED - ROLE-003's re-pins and the declared debt", "tests/integration/test_fleet_topology.py (ROLE-003), tests/integration/router_launch_job_test.py (FLEET-001), tests/integration/test_inference2_role_weights.py (ROLE-004)", "scripts/**, conftest.py and .githooks/pre-commit - used as they are", "DEVICES.md and the untracked deep-research-*.md ledgers - the owner's", "on the minis: launch job plists, weight folders and anything a `holocron-*` job owns - FLEET-001's, ROLE-004's and HIVE-003's"]}, "exclusive_resources": ["fleet-load:inference1", "fleet-load:inference2"], "verification_gates": [{"gate": "GREEN AC-1 (live)", "command": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_pool_serves_hive_roles", "expected": "exit 0", "positive_example": "13 names, 6 hive pairs, every role answered by its mini, qwen3-reranker refused"}, {"gate": "GREEN AC-2 (live, about 20-30 minutes)", "command": "python3 -m pytest tests/integration/test_hive_role_pool.py -k ROLE001_research_beside_implementer_load", "expected": "exit 0", "positive_example": "every call under 600 s, implementer 200 from both minis afterwards, no ssh sample over 10 s"}, {"gate": "live re-pin: boot", "command": "python3 -m pytest tests/fleet/test_router_json_litellm_boot.py", "expected": "exit 0", "positive_example": "the laptop-rendered router boots with `embed` among its exposed names and only mini backends"}, {"gate": "live re-pin: shadow", "command": "python3 -m pytest tests/fleet/test_shadow_lifecycle.py", "expected": "exit 0", "positive_example": "the shadow router lists 13 names and its implementer completion is answered by a mini"}, {"gate": "live re-pin: servers", "command": "python3 -m pytest tests/fleet/test_model_server_models.py", "expected": "exit 0", "positive_example": "2 live servers, inference1:8003 and inference2:8003, each matching a direct GET"}, {"gate": "scope", "command": "git diff --name-only", "expected": "a subset of WRITE-ALLOWED", "positive_example": "only the new test and the three live re-pins changed"}], "integration_obligations": []}
-->
