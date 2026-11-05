# ROLE-003 — Every fleet role moves to the two minis and none stays on the Mac

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Sequence: 3 · Wave: A
> Repo: models
> Repo Root: /Users/justinrich/models
> Assignee: python-implementer
> Priority: P0
> AGENT: planner=python-planner | implementer=python-implementer | reviewer=python-reviewer
> POINTS: 13 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: python-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=python-planner | implementer=python-implementer | reviewer=python-reviewer

Proposed By: python-planner

## BACKGROUND

**Problem.** The fleet document still gives the operator's Mac (node `laptop`) a model server with 8 roles and a research server, but the Mac holds none of those weights and has not run either server since 2026-09-23. As a result `fleet validate --config fleet/fleet.json --node laptop` blocks 17 times and exits 2, and `.githooks/pre-commit` (`python3 -m pytest -m "not live"`) fails 105 of 436 tests, so no `~/models` commit can land.

**Why it matters.** The owner decided on 2026-11-04: "these models should be served on inference1 and inference2 ... they can be accessed via herdr". The hive's router on inference1 needs `divergent`, `convergent` and `embed` from both minis (UC-HIVE-01 AC-4, PRD risk 24), and ROLE-001 and FLEET-001 cannot commit until the hook is green. Gate steps 2, 7 and 11 read the result.

**Current.** At models `cb096c2` the minis' main servers serve only `implementer`, `orchestrator` and `qwen3-embedding`; the alias `embed` is `exposed: false`; `divergent` and `convergent` carry `request_timeout_s: 20`; every copy records `sha256:0a064449f94114e1ca7bb379212b23a951c76c557670d30257c59b24507bd609`. The test suite treats the Mac as a serving node with real weights and a running `:8003`.

**Desired.** The four authored node copies and six fixtures give the Mac no servers. Both minis serve `implementer`, `orchestrator`, `qwen3-embedding` (exposed as `embed`), `divergent`, `research` and `convergent`; inference2 also serves `reviewer`, `qwen-coder` and `verifier`. `divergent` and `convergent` carry `request_timeout_s: 600`. The non-live suite passes on a Mac that holds no weights, runs no model server and reaches no mini.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: In all four authored node copies (fleet/fleet.json, fleet.inference1.json, fleet.inference2.json, fleet.holocron.json) and all six fixtures, remove `servers` from `fleet.nodes.laptop` and keep its `class`, `home` and `router` keys unchanged.
- MUST: Set both minis' `servers.main.serves` to `implementer`, `orchestrator`, `qwen3-embedding`, `divergent`, `research` and `convergent`, each at weight 100; add `reviewer`, `qwen-coder` and `verifier` at weight 100 to inference2's only; set `fleet.aliases.embed.exposed` to `true`; set `request_timeout_s` to `600` on `divergent` and `convergent`.
- MUST: The four node copies differ only in `node_id`. Record each copy's `fleet_digest` with `python3 fleet/bin/fleet digest --config <copy> --record`, never by hand. Each fixture except `adds-inference3.json` records the new authored digest (so `drifted-fleet-key.json` stays stale against its own content); `adds-inference3.json` records its own computed digest.
- MUST: The task's own commit passes `.githooks/pre-commit` unmodified on the operator's Mac, which holds no weight folder under `/Users/justinrich/models`.
- MUST: Keep every name `tests/fleet/harness.py` exports today, with the same signature: FLEET-001's new test imports it. Add the temp-world builder; rename nothing.
- NEVER: Skip, xfail or delete a test, weaken an assertion, or point a test at an empty folder to make the hook pass. A test moves to the live lane only when its point is that a real machine holds real weights, and then it checks a mini over `ssh inference1` or `ssh inference2`.
- NEVER: Edit product code under `fleet/` (`*.py`), `conftest.py` or `.githooks/pre-commit`; this task changes documents, docs and tests only.
- NEVER: Put weights, farm links or any model server on the Mac, and never read `~/.config/fleet/router.env` or print any key.
- STRICTLY: A temp world is a real copy of `fleet/fleet.inference2.json` (or another node copy) under pytest's `tmp_path`, with that node's `home` pointed at the temp folder, its `servers.main.port` rewritten to a free closed port, real directories holding `config.json` and one `*.safetensors` file per resolved weight, and its digest re-recorded through the real `fleet digest --record`. A test never edits an authored document.
- STRICTLY: `ROLE003_mac_validates_without_weights` carries `@pytest.mark.live`; the other two proofs in tests/integration/test_fleet_topology.py are not live.

## SPECIFICATION

**Objective:** Move every fleet role off the Mac onto inference1 and inference2 in the authored fleet documents, and re-pin the repo's checks so the commit gate passes on a Mac that holds no weights.

**Success state:** `ROLE003_routers_render_mini_pools` and `ROLE003_mini_missing_own_weights_refused` pass on the Mac; `ROLE003_mac_validates_without_weights` passes with both minis up and prints `OK: 9 roles resolved, node laptop class=laptop; 0 blocking, 9 warnings, 0 roles unreachable`; the task's commit passes `.githooks/pre-commit` (`python3 -m pytest -m "not live"`) with 0 failed.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **authored_fleet_docs** (cli): the four authored node copies fleet/fleet.json, fleet/fleet.inference1.json, fleet/fleet.inference2.json and fleet/fleet.holocron.json in the checkout under test, identical except node_id; at models cb096c2 the laptop node declares servers main (8 roles) and omlx-research (research), the minis' main servers serve implementer, orchestrator and qwen3-embedding, alias embed is exposed:false, divergent and convergent carry request_timeout_s 20, and every copy records sha256:0a064449f94114e1ca7bb379212b23a951c76c557670d30257c59b24507bd609
  - fleet.nodes.laptop.servers (main :8003, omlx-research :8004) and fleet.nodes.laptop.router (:4545)
  - fleet.nodes.inference1.servers.main.serves and fleet.nodes.inference2.servers.main.serves
  - fleet.nodes.inference1.router and fleet.nodes.inference2.router: port 4546, node_set [inference1, inference2], master_key_env FLEET_ROUTER_MASTER_KEY
  - fleet_digest recorded by `python3 fleet/bin/fleet digest --config <copy> --record`
- **mac_models_root_today** (recorded_external): /Users/justinrich/models on the operator's Mac at models cb096c2: no lmstudio-community/ or mlx-community/ folder exists, so `fleet validate --config fleet/fleet.json --node laptop` prints `9 roles resolved against /Users/justinrich/models, 3 classes, 2 servers; 17 blocking, 0 warnings, 6 roles unreachable` and exits 2 (observed 2026-11-04)
  - no weight folder under /Users/justinrich/models
  - laptop :8003, :8004 and :4545 not listening since 2026-09-23
- **temp_inference2_world** (cli): a temp copy of the authored fleet.inference2.json whose fleet.nodes.inference2.home points at a temp folder, written by the test harness in tests/fleet/harness.py; the folder holds models/<publisher>/<name>/ directories, each with a config.json and one *.safetensors file, for the 6 weights inference2's main server resolves to after the change, and the copy's fleet.nodes.inference2.servers.main.port is rewritten to a free, closed port, so no listener on the Mac (for example HIVE-005's decoy on :8003) changes the result, and the copy's fleet_digest is re-recorded with `fleet digest --record`
  - 6 weight folders: lmstudio-community/Qwen3.6-35B-A3B-MLX-8bit, lmstudio-community/Qwen3.6-27B-MLX-8bit, mlx-community/Qwen3.8-27B-8bit, mlx-community/Muse-Glimmer-30B-4bit, mlx-community/Devstral-Small-2505-4bit, mlx-community/Qwen3-Embedding-0.6B-4bit-DWQ
  - the copy is a real file in a temp directory; the authored documents are never edited by the test

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The authored documents give every role to the two minis and none to the Mac [PRIMARY]

**GIVEN** the four authored node copies as committed at cb096c2 (`authored_fleet_docs`)  
**WHEN** the real `fleet` CLI renders inference1's, inference2's and the laptop's router documents and prints each copy's digest  
**THEN** inference1's router has `divergent`, `convergent` and `embed` at `http://127.0.0.1:8003/v1` and `http://inference2.tail011a51.ts.net:8003/v1` (6 rows), `reviewer`, `qwen-coder` and `verifier` once each at `http://inference2.tail011a51.ts.net:8003/v1`, and 13 names; the laptop's router has no `127.0.0.1` row; the four copies print one digest, equal to each recorded `fleet_digest` and different from `sha256:0a064449…`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `tests/integration/test_fleet_topology.py` |
| Test function | `ROLE003_routers_render_mini_pools` |
| Tier | `integration` |
| Verification service | the real `fleet` CLI (`python3 fleet/bin/fleet render` and `fleet digest`) run as a subprocess against the four authored fleet documents in the checkout |
| Surface policy | `null` |
| Verify | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools` |
| Positive example | after the change: inference1's render has divergent, convergent and embed at http://127.0.0.1:8003/v1 and http://inference2.tail011a51.ts.net:8003/v1, reviewer/qwen-coder/verifier only at inference2, 13 names; the laptop's render has no 127.0.0.1 row; the 4 copies print one new digest |
| RED input | the authored documents at cb096c2: inference1's render has 0 divergent rows and the laptop's render has rows at http://127.0.0.1:8003/v1, so the test fails on its first assertion |

Gate steps 7 and 11 read this outcome live once ROLE-001 installs it.

SCENARIO_SUMMARY: Render three routers and four digests from the authored documents and read the minis-only pools, 13 names and one new digest.

### AC-2 — The Mac validates with no weights while every role reaches a mini

**GIVEN** the operator's Mac with no weight folder under `/Users/justinrich/models` (`mac_models_root_today`) and both minis up  
**WHEN** `cd ~/models && python3 fleet/bin/fleet validate --config fleet/fleet.json --node laptop` runs on the Mac  
**THEN** it exits 0 and its last line is `OK: 9 roles resolved, node laptop class=laptop; 0 blocking, 9 warnings, 0 roles unreachable`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `tests/integration/test_fleet_topology.py` |
| Test function | `ROLE003_mac_validates_without_weights` |
| Tier | `integration` |
| Verification service | the real `fleet validate` CLI run as a subprocess on the operator's Mac against the authored fleet/fleet.json and the Mac's real /Users/justinrich/models, with reachability probes to the real minis |
| Surface policy | `null` |
| Verify | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mac_validates_without_weights` |
| Positive example | after the change, the same command on the same Mac prints `OK: 9 roles resolved, node laptop class=laptop; 0 blocking, 9 warnings, 0 roles unreachable` and exits 0 (observed on a scratch copy 2026-11-04) |
| RED input | cb096c2 on the operator's Mac: `fleet validate --config fleet/fleet.json --node laptop` prints `17 blocking, 0 warnings, 6 roles unreachable` and exits 2 |

Gate step 2 runs this exact command and reads these two lines.

SCENARIO_SUMMARY: Validate the Mac's node and read 0 blocking, 9 warnings and 0 unreachable roles with exit 0.

### AC-3 — A mini missing a role it serves is refused by name

**GIVEN** a temp copy of `fleet.inference2.json` whose inference2 home is a temp folder holding the 6 weight directories (`temp_inference2_world`)  
**WHEN** `fleet validate --node inference2` runs with all 6 folders, then again with the Devstral-Small-2505-4bit folder removed  
**THEN** the first run names no weight problem; the second adds exactly `ERROR: role verifier weights missing at <tmp>/models/mlx-community/Devstral-Small-2505-4bit` and one more blocking (4 to 5 in the 2026-11-04 scratch run)

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `tests/integration/test_fleet_topology.py` |
| Test function | `ROLE003_mini_missing_own_weights_refused` |
| Tier | `integration` |
| Verification service | the real `fleet validate` CLI run as a subprocess against a temp copy of fleet.inference2.json whose inference2 home is a real temp folder of weight directories |
| Surface policy | `null` |
| Verify | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mini_missing_own_weights_refused` |
| Positive example | after the change: with all 6 folders the temp inference2 world names no weight problem (4 blocking from the unreachable temp port in the 2026-11-04 scratch run); without the Devstral folder it adds exactly `ERROR: role verifier weights missing at <tmp>/models/mlx-community/Devstral-Small-2505-4bit` and 5 blocking |
| RED input | cb096c2: inference2's main server does not serve verifier, so removing the Devstral folder from a temp inference2 world adds no `weights missing` line and the test fails on that missing line |

SCENARIO_SUMMARY: Validate a temp inference2 world before and after removing Devstral and read the one added verifier refusal.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | inference1's rendered router has exactly 6 rows for `divergent`, `convergent` and `embed` when rendered from fleet/fleet.inference1.json. | AC-1 | happy_path | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools` |
| TC-2 | `reviewer`, `qwen-coder` and `verifier` each have exactly 1 row at `http://inference2.tail011a51.ts.net:8003/v1` when inference1's router is rendered. | AC-1 | happy_path | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools` |
| TC-3 | Every rendered `divergent` and `convergent` row carries `timeout` 600 when inference1's router is rendered. | AC-1 | happy_path | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools` |
| TC-4 | The laptop's rendered router holds no api_base `http://127.0.0.1:8003/v1` or `http://127.0.0.1:8004/v1` when rendered from fleet/fleet.json. | AC-1 | edge_case | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools` |
| TC-5 | The four authored copies print one digest that equals each recorded `fleet_digest` when `fleet digest --config <copy>` runs. | AC-1 | happy_path | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools` |
| TC-6 | `fleet validate --config fleet/fleet.json --node laptop` exits 0 on the Mac with a last line containing `0 blocking` when both minis are up. | AC-2 | happy_path | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mac_validates_without_weights` |
| TC-7 | Removing the Devstral-Small-2505-4bit folder from a temp inference2 world adds exactly one `ERROR: role verifier weights missing at` line. | AC-3 | error | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mini_missing_own_weights_refused` |
| TC-8 | The blocking count rises by exactly 1 when the Devstral folder is removed from a temp inference2 world. | AC-3 | error | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mini_missing_own_weights_refused` |

## READING LIST (canonical pattern first)

- fleet/fleet.json :28-214 — roles, aliases (embed exposed:false), the laptop's two servers, the minis' main servers and routers
- fleet/config/schema.py :1-41 — the digest covers everything except node_id and fleet_digest, so all node copies and fixtures change together
- fleet/render/router_pool.py :80-158 — pools derive from serves maps; self renders as 127.0.0.1; node_set filters
- fleet/render/router_config.py :148-174 — a hidden alias never reaches model_list
- fleet/config/capacity.py :70-94 — the per-role check against usable_capacity_gb 48 (each role fits alone; the sum is not checked)
- fleet/fixtures/README.md :1-30 — fixtures are the authored document plus one documented deviation; keep drifted-fleet-key stale
- tests/fleet/harness.py :1-80 — the shared helpers the re-pinned tests import; the temp-home world builder goes here
- tests/fleet/test_farm_reset_main.py :1-60 — a typical test written around the Mac's main server and its 6 links; inference2's main server now has the same 6 weights
- tests/fleet/test_shared_weights_assertion.py :1-60 — the shared-weights INFO lines; on inference2 the pairs are reviewer/qwen-coder, implementer/orchestrator and divergent/research
- .githooks/pre-commit :1-9 — the commit gate this task must turn green on a Mac with no weights
- AGENTS.md :44-60, 134-138 — the model table and the 'Don't add minis to the reviewer pool' pitfall that the owner's 2026-11-04 answer overrides
- FLEET-SPEC.md :20-75, 273-279 — the authoritative topology, written around the laptop, and the memory budget
- README.md :8-40 — the human summary's laptop rows

## GUARDRAILS

**WRITE-ALLOWED**

- fleet/fleet.json (MODIFY)
- fleet/fleet.inference1.json (MODIFY)
- fleet/fleet.inference2.json (MODIFY)
- fleet/fleet.holocron.json (MODIFY)
- fleet/fixtures/adds-inference3.json (MODIFY)
- fleet/fixtures/bad-schema-version.json (MODIFY)
- fleet/fixtures/changed-node-id.json (MODIFY)
- fleet/fixtures/drifted-fleet-key.json (MODIFY)
- fleet/fixtures/node-overrides-role.json (MODIFY)
- fleet/fixtures/unknown-node-in-node-set.json (MODIFY)
- FLEET-SPEC.md (MODIFY)
- AGENTS.md (MODIFY)
- README.md (MODIFY)
- fleet/README.md (MODIFY)
- tests/integration/test_fleet_topology.py (NEW)
- tests/fleet/harness.py (MODIFY)
- tests/fleet/test_config_fixtures.py (MODIFY)
- tests/fleet/test_config_loader.py (MODIFY)
- tests/fleet/test_declared_server_inventory.py (MODIFY)
- tests/fleet/test_digest_cli.py (MODIFY)
- tests/fleet/test_farm_materializer.py (MODIFY)
- tests/fleet/test_farm_reset_main.py (MODIFY)
- tests/fleet/test_farm_reset.py (MODIFY)
- tests/fleet/test_fleet_config_authored.py (MODIFY)
- tests/fleet/test_fleet_digest.py (MODIFY)
- tests/fleet/test_forbidden_bind_keys.py (MODIFY)
- tests/fleet/test_gate_step14_diff.py (MODIFY)
- tests/fleet/test_hardware_classes.py (MODIFY)
- tests/fleet/test_invocation_ledger.py (MODIFY)
- tests/fleet/test_missing_weights_refuse.py (MODIFY)
- tests/fleet/test_node_launch_verdict.py (MODIFY)
- tests/fleet/test_node_supervisor_lifecycle.py (MODIFY)
- tests/fleet/test_omlx_argv_render.py (MODIFY)
- tests/fleet/test_peer_reachability_warns.py (MODIFY)
- tests/fleet/test_render_digest_guard.py (MODIFY)
- tests/fleet/test_role_table.py (MODIFY)
- tests/fleet/test_router_config_render.py (MODIFY)
- tests/fleet/test_router_leftover_occupied.py (MODIFY)
- tests/fleet/test_router_master_key.py (MODIFY)
- tests/fleet/test_router_node_set_filter.py (MODIFY)
- tests/fleet/test_router_pool_derivation.py (MODIFY)
- tests/fleet/test_router_readiness_contract.py (MODIFY)
- tests/fleet/test_router_supervisor_boot.py (MODIFY)
- tests/fleet/test_server_readiness_contract.py (MODIFY)
- tests/fleet/test_severity_contract.py (MODIFY)
- tests/fleet/test_shared_weights_assertion.py (MODIFY)
- tests/fleet/test_single_run_dir.py (MODIFY)
- tests/fleet/test_status_listen_models.py (MODIFY)
- tests/fleet/test_usable_capacity_refuse.py (MODIFY)
- tests/fleet/test_validator_core.py (MODIFY)

**WRITE-PROHIBITED**

- fleet/**/*.py - product code; this task changes documents, docs and tests only
- fleet/launch/** and fleet/launchd/** - FLEET-001's
- .githooks/pre-commit and conftest.py - the commit gate is turned green, never edited
- tests/fleet/router_harness.py - used as it is; FLEET-001 imports it
- tests/fleet/test_router_json_litellm_boot.py, tests/fleet/test_shadow_lifecycle.py and tests/fleet/test_model_server_models.py - ROLE-001's live re-pins
- tests/integration/router_launch_job_test.py - FLEET-001's
- the seven declared-debt live tests named in NOTES - untouched
- DEVICES.md and the four untracked deep-research-*.md ledgers - the owner's uncommitted files in the main checkout
- lmstudio-community/**, mlx-community/** and .farm/** - no weights or farm links on the Mac

**SUPERSEDES** (existing tests this task edits)

- 35 existing tests: every `tests/fleet/...` path marked (MODIFY) under WRITE-ALLOWED; the bare list is `supersedes` in the task's sidecar

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **prd**: 11-technical-requirements/00-planning-defaults.md § Inference host (Pool, Source of truth); 11-technical-requirements/08-technical-risks.md risk 24; 11-technical-requirements/08-technical-risks.md risk 28; 06-uc-hive.md UC-HIVE-01 AC-4
- **provide**: FLEET-DOC-MINIS-ONLY-1: the authored fleet documents give the Mac no servers; inference1's and inference2's main servers both serve implementer, orchestrator, qwen3-embedding (alias embed, now exposed), divergent, research and convergent; inference2's also serves reviewer, qwen-coder and verifier; divergent and convergent carry request_timeout_s 600

## DESIGN / CODE PATTERN

**References**

- /Users/justinrich/Projects/holocron/.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Inference host: Pool, Source of truth)
- /Users/justinrich/Projects/holocron/.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risks 24 and 28)
- models commit 38cd0d1 (the last time roles moved between the Mac and the minis: 24 files, same digest re-record pattern)

**Interaction notes**

- SCRATCH RUN (2026-11-04, on a `git archive` export of cb096c2 with this change applied): `python3 -m pytest -m "not live"` failed 158 tests and errored 7, in exactly the 34 tests/fleet files in WRITE-ALLOWED; 105 of those already fail at cb096c2 because the old suite needed the Mac to hold weights and run its own `:8003`.
- SUBJECT MOVE: inference2's main server now resolves the same 6 weights the Mac's main server did (35B-A3B, 27B reviewer, Qwen3.8-27B-8bit, Muse-Glimmer, Devstral, embedding), plus `research` on the divergent weights. A test whose subject was `laptop`/`main` moves to `inference2`/`main` in a temp world: 6 links stay 6, 8 roles become 9, and paths become `<tmp>/models/...`.
- RESEARCH SERVER: the Mac's single-model `omlx-research` server leaves the document. A test of single-model server behaviour (farm isolation, argv) uses a temp document that declares such a server on a temp-home node, because the renderer and farm still support it.
- OWN-SERVER PROBE: `fleet validate --node <mini>` on the Mac also probes that node's own server at `127.0.0.1:<port>`. A temp world rewrites the port to a free closed one, so the probe result is the same whatever listens on the Mac's `:8003` (for example HIVE-005's decoy).
- DIGEST: compute it with the CLI. A scratch simulation printed `sha256:5b80e6239d355e21b68aeb93f6ab36121b6ce121734eecad0eef076f386b194b`; the committed value is whatever `fleet digest --record` prints for the real edit.
- HIDDEN ALIASES: after the change `embed` is exposed; `researcher` and `embedding` stay hidden. Tests that list hidden names drop `embed`; the rendered laptop and mini routers list 13 names.
- FLEET-SPEC.md: keep the strings tests/fleet/test_fleet_spec_truth.py reads (the `**4545**` row with `127.0.0.1` and `loopback`; the `**4546**` row with `optional` and `on-mini-only`; `ONLY day-to-day client entry`; no `memory-guard safe`, no `also reachable on tailnet if bound open`).
- AGENTS.md: the model table moves `reviewer`, `qwen-coder`, `verifier` to inference2 and `research` to both minis; the pitfall 'Don't add minis to the reviewer pool' is replaced by the owner's 2026-11-04 decision and its cost (the dense 27B answers several times slower on an M4 Pro than it did on the Mac).
- THE LAPTOP ROUTER stays in the document (port 4545, no node_set). If started on the Mac it reaches only the minis' `:8003`; this task starts nothing.

**Pattern source:** models commit 38cd0d1 (roles moved and digests re-recorded across 4 copies, 6 fixtures and the pinned tests); fleet/config/record.py:43-63; fleet/render/router_pool.py:80-158

**Anti-pattern:** A hand-written digest; a node copy that differs in more than `node_id`; a test skipped, xfailed or pointed at an empty folder to turn the hook green; weights or farm links put back on the Mac; a non-live test that needs a mini, a model server or the network.

## AGENT INSTRUCTIONS (TDD Flow)

RED. Write tests/integration/test_fleet_topology.py with three tests whose names contain `ROLE003_routers_render_mini_pools`, `ROLE003_mac_validates_without_weights` (decorated `@pytest.mark.live`) and `ROLE003_mini_missing_own_weights_refused`. Each runs the real `python3 fleet/bin/fleet` as a subprocess with an explicit child environment. Run the three verify commands on the unchanged documents: AC-1 fails on 0 `divergent` rows, AC-2 on exit 2 with `17 blocking`, AC-3 on the missing verifier line. Save the outputs under `.tmp/ROLE-003/cycle-1/red/`.

GREEN, documents. Edit fleet/fleet.json once, copy it to the three node copies changing only `node_id`, then run `python3 fleet/bin/fleet digest --config <copy> --record` on each. Apply the same change to the six fixtures, giving each the new authored digest except `adds-inference3.json`, which records its own. Check the fixture deviation manifest (fleet/fixtures/README.md) still matches: the deviations themselves do not change.

GREEN, tests. Add the temp-world builder to tests/fleet/harness.py next to the existing helpers. Re-pin the 34 files: move each laptop-subject test to an inference2 temp world, re-pin counts, names and the digest, and move only the 'this machine holds the real weights' assertions to live checks over `ssh inference2`. Run `python3 -m pytest -m "not live"` until it reports 0 failed and 0 errors, then the three verify commands.

GREEN, docs. Update FLEET-SPEC.md, AGENTS.md, README.md and fleet/README.md to the minis-only topology and keep tests/fleet/test_fleet_spec_truth.py green.

COMMIT through the hook. Never use `--no-verify`. Keep the hook's summary line (`N passed`, `0 failed`) in `.tmp/ROLE-003/cycle-N/green/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools` | exit 0 | the changed documents render the minis-only pools, 13 names and one new digest |
| GREEN AC-2 (live, both minis up) | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mac_validates_without_weights` | exit 0 | `OK: 9 roles resolved, node laptop class=laptop; 0 blocking, 9 warnings, 0 roles unreachable` with exit 0 |
| GREEN AC-3 | `python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mini_missing_own_weights_refused` | exit 0 | the verifier refusal appears only after Devstral is removed, and blocking rises by 1 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed documents, docs and tests changed |

The `.githooks/pre-commit` hook (`python3 -m pytest -m "not live"`) runs on every commit. It is not a gate command here; never bypass it.

## AGENT ASSIGNMENT

- planner `python-planner` / implementer `python-implementer` / reviewer `python-reviewer`
- Rationale: The change is a fleet-document edit plus the pytest suite that pins it: config schema, render, digest and farm logic are the python suite's declared domain in models AGENTS.md.
- Standing `models` reviewers (AGENTS.md): `security-reviewer` on fleet work and `test-quality-reviewer` always; the task's reviewer of record stays `python-reviewer`.

## EVIDENCE GATES

- RED and GREEN logs for the three tokens under `.tmp/ROLE-003/cycle-N/`
- the GREEN log holds the rendered inference1, inference2 and laptop router JSON, the four digest lines and both validate outputs, and holds no key
- the non-live suite summary from the task's own commit hook run, with 0 failed and 0 errors
- no `pytest.mark.skip`, `xfail`, deleted test or loosened literal anywhere in the diff

## REVIEW CRITERIA

- The three tokens ran the real CLI against the real documents; AC-2 ran on the Mac against both live minis
- The four node copies differ only in `node_id`; every digest came from `fleet digest --record`; `drifted-fleet-key.json` is still stale
- Every re-pinned test still asserts its original behaviour on a temp world or a live mini, never on an empty folder; the live-lane moves check a mini over ssh
- The hook passed on the task's own commit on a Mac with no weights
- AGENTS.md, FLEET-SPEC.md, README.md and fleet/README.md describe the minis-only topology; test_fleet_spec_truth.py passes
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** ROLE-001, FLEET-001

## CODING STANDARDS

- AGENTS.md
- FLEET-SPEC.md
- pytest.ini
- ~/Projects/brain/docs/PYTHON-VALIDATION-GATES.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

OWNER DECISION (2026-11-04, decided): "these models should be served on inference1 and inference2 ... they can be accessed via herdr". The Mac serves no model. This task writes that into the fleet document; ROLE-001 installs it on the minis; ROLE-004 puts the reviewer and verifier weights on inference2.

CARRIED DEBT: FUSION finding F5. At cb096c2 `python3 -m pytest -m "not live"` fails 105 of 436 tests on the Mac, in the working checkout and on a clean export alike, all because the Mac holds none of the weights the document assigns it. pytest 9.0.3 is installed in the Mac's default Python 3.15 (owner decision 2).

OPEN OWNER QUESTIONS: none wait on this task. It touches no machine.

EXISTING TESTS (owner decision 3): the 34 tests/fleet files and tests/fleet/harness.py are listed as (MODIFY) and in SUPERSEDES. The plan checker reports TEST_PATH_OUTSIDE_SPRINT_LANE on them until brain issue #44 lands; that one finding is expected.

ORDER: ROLE-001 and FLEET-001 depend on this task. Until it lands, no `~/models` commit passes the hook. After it lands nothing changes on the minis until ROLE-001 installs it in the owner's window.

DECLARED DEBT, not this task: seven live tests that check the Mac's own servers or `fleet baseline`'s hard-coded Mac router (tests/fleet/test_baseline_readonly_guard.py, tests/fleet/test_baseline_schema_compare.py, tests/fleet/test_baseline_show_guard.py, tests/fleet/test_baseline_show_views.py, tests/fleet/test_router_baseline_probe.py, tests/fleet/test_configured_down_routers.py, tests/fleet/test_model_server_bind.py) stay as they are; they have been red since 2026-09-23 and are not in the hook.

MEMORY (PRD risk 28): each mini has about 48 GB usable. The hive's run set (divergent + convergent + embed, 47 GB) fits alone; implementer with divergent (63 GB) or convergent (53 GB) does not, nor reviewer with divergent (56 GB). The validator checks each role alone (fleet/config/capacity.py), so this document is legal; ROLE-001 measures the behaviour live.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "ROLE-003", "repo": "models", "task_type": "FEATURE", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"authored_fleet_docs": {"description": "the four authored node copies fleet/fleet.json, fleet/fleet.inference1.json, fleet/fleet.inference2.json and fleet/fleet.holocron.json in the checkout under test, identical except node_id; at models cb096c2 the laptop node declares servers main (8 roles) and omlx-research (research), the minis' main servers serve implementer, orchestrator and qwen3-embedding, alias embed is exposed:false, divergent and convergent carry request_timeout_s 20, and every copy records sha256:0a064449f94114e1ca7bb379212b23a951c76c557670d30257c59b24507bd609", "seed_method": "cli", "records": ["fleet.nodes.laptop.servers (main :8003, omlx-research :8004) and fleet.nodes.laptop.router (:4545)", "fleet.nodes.inference1.servers.main.serves and fleet.nodes.inference2.servers.main.serves", "fleet.nodes.inference1.router and fleet.nodes.inference2.router: port 4546, node_set [inference1, inference2], master_key_env FLEET_ROUTER_MASTER_KEY", "fleet_digest recorded by `python3 fleet/bin/fleet digest --config <copy> --record`"]}, "mac_models_root_today": {"description": "/Users/justinrich/models on the operator's Mac at models cb096c2: no lmstudio-community/ or mlx-community/ folder exists, so `fleet validate --config fleet/fleet.json --node laptop` prints `9 roles resolved against /Users/justinrich/models, 3 classes, 2 servers; 17 blocking, 0 warnings, 6 roles unreachable` and exits 2 (observed 2026-11-04)", "seed_method": "recorded_external", "records": ["no weight folder under /Users/justinrich/models", "laptop :8003, :8004 and :4545 not listening since 2026-09-23"]}, "temp_inference2_world": {"description": "a temp copy of the authored fleet.inference2.json whose fleet.nodes.inference2.home points at a temp folder, written by the test harness in tests/fleet/harness.py; the folder holds models/<publisher>/<name>/ directories, each with a config.json and one *.safetensors file, for the 6 weights inference2's main server resolves to after the change, and the copy's fleet.nodes.inference2.servers.main.port is rewritten to a free, closed port, so no listener on the Mac (for example HIVE-005's decoy on :8003) changes the result, and the copy's fleet_digest is re-recorded with `fleet digest --record`", "seed_method": "cli", "records": ["6 weight folders: lmstudio-community/Qwen3.6-35B-A3B-MLX-8bit, lmstudio-community/Qwen3.6-27B-MLX-8bit, mlx-community/Qwen3.8-27B-8bit, mlx-community/Muse-Glimmer-30B-4bit, mlx-community/Devstral-Small-2505-4bit, mlx-community/Qwen3-Embedding-0.6B-4bit-DWQ", "the copy is a real file in a temp directory; the authored documents are never edited by the test"]}}, "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the four authored node copies as committed at cb096c2 (`authored_fleet_docs`) WHEN the real `fleet` CLI renders inference1's, inference2's and the laptop's router documents and prints each copy's digest THEN inference1's router has `divergent`, `convergent` and `embed` at `http://127.0.0.1:8003/v1` and `http://inference2.tail011a51.ts.net:8003/v1` (6 rows), `reviewer`, `qwen-coder` and `verifier` once each at `http://inference2.tail011a51.ts.net:8003/v1`, and 13 names; the laptop's router has no `127.0.0.1` row; the four copies print one digest, equal to each recorded `fleet_digest` and different from `sha256:0a064449…`", "flow_ref": null, "test_file": "tests/integration/test_fleet_topology.py", "test_function": "ROLE003_routers_render_mini_pools", "verify": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools", "positive_example": "after the change: inference1's render has divergent, convergent and embed at http://127.0.0.1:8003/v1 and http://inference2.tail011a51.ts.net:8003/v1, reviewer/qwen-coder/verifier only at inference2, 13 names; the laptop's render has no 127.0.0.1 row; the 4 copies print one new digest", "red_input": "the authored documents at cb096c2: inference1's render has 0 divergent rows and the laptop's render has rows at http://127.0.0.1:8003/v1, so the test fails on its first assertion", "test_tier": "integration", "verification_service": "the real `fleet` CLI (`python3 fleet/bin/fleet render` and `fleet digest`) run as a subprocess against the four authored fleet documents in the checkout", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "the real `fleet` CLI (`python3 fleet/bin/fleet render` and `fleet digest`) run as a subprocess against the four authored fleet documents in the checkout", "topology": "single-node", "negative_control": {"would_fail_if": ["the authored documents are unchanged, so the Mac still declares servers and the minis' routers have an empty pool for divergent, convergent, embed, reviewer and verifier", "one node copy is edited without the others, so a static stale digest disagrees with the computed one", "the embed alias stays hidden, so no embed row is rendered", "a stub renderer returns a canned document instead of deriving it from the serves maps"]}, "evidence": {"forms": ["stdout", "file_artifact"], "examples": ["the rendered router JSON for inference1, inference2 and laptop written by `--out`, and the 4 `fleet digest` lines"], "required_capture": true}, "build_proof": {"range": "anything that proves the authored fleet documents give every role to inference1 and inference2 and none to the Mac, with the hive's three roles on both minis and one digest in every node copy", "examples": ["the laptop's servers removed, the minis' serves maps extended, the embed alias exposed, re-recorded with `fleet digest --record` in all four copies and the fixtures"]}, "cases": [{"start_ref": "authored_fleet_docs", "action": {"actor": "cli_user", "steps": ["python3 fleet/bin/fleet render --config fleet/fleet.inference1.json --node inference1 --what router --format json --out <tmp>/i1.json"]}, "end_state": {"must_observe": ["6 rows for `divergent`, `convergent` and `embed`, at api_base exactly `http://127.0.0.1:8003/v1` and `http://inference2.tail011a51.ts.net:8003/v1`", "`reviewer`, `qwen-coder` and `verifier` each have exactly 1 row, at `http://inference2.tail011a51.ts.net:8003/v1`", "13 distinct model_name values"], "must_not_observe": ["0 rows for `divergent` (the start signature on cb096c2)", "an api_base containing `laptop.` or `holocron.`"]}}, {"start_ref": "authored_fleet_docs", "action": {"actor": "cli_user", "steps": ["python3 fleet/bin/fleet render --config fleet/fleet.json --node laptop --what router --format json --out <tmp>/laptop.json"]}, "end_state": {"must_observe": ["every api_base names `inference1.tail011a51.ts.net:8003` or `inference2.tail011a51.ts.net:8003`", "13 distinct model_name values"], "must_not_observe": ["an api_base of `http://127.0.0.1:8003/v1` or `http://127.0.0.1:8004/v1` (the Mac's own servers, the start signature)"]}}, {"start_ref": "authored_fleet_docs", "action": {"actor": "cli_user", "steps": ["python3 fleet/bin/fleet digest --config <copy> for each of fleet/fleet.json, fleet/fleet.inference1.json, fleet/fleet.inference2.json, fleet/fleet.holocron.json"]}, "end_state": {"must_observe": ["4 identical `sha256:` lines, each equal to that file's recorded `fleet_digest`"], "must_not_observe": ["`sha256:0a064449f94114e1ca7bb379212b23a951c76c557670d30257c59b24507bd609` (the cb096c2 digest)", "2 different digests across the 4 copies", "an empty digest line"]}}], "primary": true}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the operator's Mac with no weight folder under `/Users/justinrich/models` (`mac_models_root_today`) and both minis up WHEN `cd ~/models && python3 fleet/bin/fleet validate --config fleet/fleet.json --node laptop` runs on the Mac THEN it exits 0 and its last line is `OK: 9 roles resolved, node laptop class=laptop; 0 blocking, 9 warnings, 0 roles unreachable`", "flow_ref": null, "test_file": "tests/integration/test_fleet_topology.py", "test_function": "ROLE003_mac_validates_without_weights", "verify": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mac_validates_without_weights", "positive_example": "after the change, the same command on the same Mac prints `OK: 9 roles resolved, node laptop class=laptop; 0 blocking, 9 warnings, 0 roles unreachable` and exits 0 (observed on a scratch copy 2026-11-04)", "red_input": "cb096c2 on the operator's Mac: `fleet validate --config fleet/fleet.json --node laptop` prints `17 blocking, 0 warnings, 6 roles unreachable` and exits 2", "test_tier": "integration", "verification_service": "the real `fleet validate` CLI run as a subprocess on the operator's Mac against the authored fleet/fleet.json and the Mac's real /Users/justinrich/models, with reachability probes to the real minis", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "the real `fleet validate` CLI run as a subprocess on the operator's Mac against the authored fleet/fleet.json and the Mac's real /Users/justinrich/models, with reachability probes to the real minis", "topology": "multi-node", "negative_control": {"would_fail_if": ["the Mac still declares servers in the document, so its absent weight folders block (exit 2)", "a stub validate that exits 0 without statting folders or probing backends", "the minis are disconnected, so roles show as unreachable"]}, "evidence": {"forms": ["stdout"], "examples": ["the last line `OK: 9 roles resolved, node laptop class=laptop; 0 blocking, 9 warnings, 0 roles unreachable` and exit status 0"], "required_capture": true}, "build_proof": {"range": "anything that proves the fleet document no longer asks the Mac to hold or serve any model, while every role still resolves to a reachable mini", "examples": ["no `servers` under fleet.nodes.laptop"]}, "cases": [{"start_ref": "mac_models_root_today", "action": {"actor": "cli_user", "steps": ["cd ~/models && python3 fleet/bin/fleet validate --config fleet/fleet.json --node laptop"]}, "end_state": {"must_observe": ["exit status 0", "a last line containing `9 roles resolved`, `node laptop` and `0 blocking`", "`0 roles unreachable`"], "must_not_observe": ["`17 blocking` (the start signature on cb096c2)", "exit status 2", "`ERROR: role reviewer weights missing at /Users/justinrich/models`", "empty output"]}}], "primary": false}, "maps_to_ac": null}, {"id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN a temp copy of `fleet.inference2.json` whose inference2 home is a temp folder holding the 6 weight directories (`temp_inference2_world`) WHEN `fleet validate --node inference2` runs with all 6 folders, then again with the Devstral-Small-2505-4bit folder removed THEN the first run names no weight problem; the second adds exactly `ERROR: role verifier weights missing at <tmp>/models/mlx-community/Devstral-Small-2505-4bit` and one more blocking (4 to 5 in the 2026-11-04 scratch run)", "flow_ref": null, "test_file": "tests/integration/test_fleet_topology.py", "test_function": "ROLE003_mini_missing_own_weights_refused", "verify": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mini_missing_own_weights_refused", "positive_example": "after the change: with all 6 folders the temp inference2 world names no weight problem (4 blocking from the unreachable temp port in the 2026-11-04 scratch run); without the Devstral folder it adds exactly `ERROR: role verifier weights missing at <tmp>/models/mlx-community/Devstral-Small-2505-4bit` and 5 blocking", "red_input": "cb096c2: inference2's main server does not serve verifier, so removing the Devstral folder from a temp inference2 world adds no `weights missing` line and the test fails on that missing line", "test_tier": "integration", "verification_service": "the real `fleet validate` CLI run as a subprocess against a temp copy of fleet.inference2.json whose inference2 home is a real temp folder of weight directories", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "the real `fleet validate` CLI run as a subprocess against a temp copy of fleet.inference2.json whose inference2 home is a real temp folder of weight directories", "topology": "single-node", "negative_control": {"would_fail_if": ["inference2's main server does not serve verifier in the document, so a missing Devstral folder is only a warning", "a stub validate that never stats the folders", "an empty temp world with no folders, which must block on every role instead of naming one"]}, "evidence": {"forms": ["stdout"], "examples": ["`ERROR: role verifier weights missing at <tmp>/models/mlx-community/Devstral-Small-2505-4bit` and a blocking count one higher than the run with all 6 folders, which shows no `weights missing` line"], "required_capture": true}, "build_proof": {"range": "anything that proves a mini that is assigned a role refuses by name to validate while that role's weights are absent, and names no weight problem once they are present", "examples": ["verifier in inference2's serves map, checked by the existing blocking rule for a node's own roles"]}, "cases": [{"start_ref": "temp_inference2_world", "action": {"actor": "cli_user", "steps": ["python3 fleet/bin/fleet validate --config <tmp>/fleet.inference2.json --node inference2 with all 6 folders present"]}, "end_state": {"must_observe": ["a summary line containing `9 roles resolved against <tmp>/models`", "a blocking count B recorded for comparison (on 2026-11-04 in a scratch run, B was 4: the own server and the 3 inference2-only roles are unreachable because no model server runs on the temp port)"], "must_not_observe": ["any line containing `weights missing`", "an empty summary"]}}, {"start_ref": "temp_inference2_world", "action": {"actor": "cli_user", "steps": ["remove the Devstral-Small-2505-4bit folder from the temp world", "python3 fleet/bin/fleet validate --config <tmp>/fleet.inference2.json --node inference2"]}, "end_state": {"must_observe": ["exit status 2", "exactly 1 line `ERROR: role verifier weights missing at <tmp>/models/mlx-community/Devstral-Small-2505-4bit`", "a blocking count of B + 1 (5 in the 2026-11-04 scratch run)"], "must_not_observe": ["exit status 0", "a `weights missing` line for any role other than verifier"]}}], "primary": false}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "inference1's rendered router has exactly 6 rows for `divergent`, `convergent` and `embed` when rendered from fleet/fleet.inference1.json.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools", "positive_example": "the changed fleet.inference1.json renders those 6 rows at http://127.0.0.1:8003/v1 and http://inference2.tail011a51.ts.net:8003/v1"}, {"id": "TC-2", "type": "test_criterion", "description": "`reviewer`, `qwen-coder` and `verifier` each have exactly 1 row at `http://inference2.tail011a51.ts.net:8003/v1` when inference1's router is rendered.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools", "positive_example": "the changed fleet.inference1.json renders reviewer, qwen-coder and verifier once each at http://inference2.tail011a51.ts.net:8003/v1"}, {"id": "TC-3", "type": "test_criterion", "description": "Every rendered `divergent` and `convergent` row carries `timeout` 600 when inference1's router is rendered.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools", "positive_example": "the changed document's request_timeout_s 600 appears as timeout 600.0 on each of the 4 rows"}, {"id": "TC-4", "type": "test_criterion", "description": "The laptop's rendered router holds no api_base `http://127.0.0.1:8003/v1` or `http://127.0.0.1:8004/v1` when rendered from fleet/fleet.json.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools", "positive_example": "the changed fleet.json, whose laptop node has no servers, renders only inference1 and inference2 api_bases"}, {"id": "TC-5", "type": "test_criterion", "description": "The four authored copies print one digest that equals each recorded `fleet_digest` when `fleet digest --config <copy>` runs.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools", "positive_example": "four copies re-recorded with `fleet digest --record` print the same sha256 line"}, {"id": "TC-6", "type": "test_criterion", "description": "`fleet validate --config fleet/fleet.json --node laptop` exits 0 on the Mac with a last line containing `0 blocking` when both minis are up.", "maps_to_ac": "AC-2", "verify": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mac_validates_without_weights", "positive_example": "`OK: 9 roles resolved, node laptop class=laptop; 0 blocking, 9 warnings, 0 roles unreachable` with exit 0"}, {"id": "TC-7", "type": "test_criterion", "description": "Removing the Devstral-Small-2505-4bit folder from a temp inference2 world adds exactly one `ERROR: role verifier weights missing at` line.", "maps_to_ac": "AC-3", "verify": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mini_missing_own_weights_refused", "positive_example": "the temp world without Devstral prints `ERROR: role verifier weights missing at <tmp>/models/mlx-community/Devstral-Small-2505-4bit` once"}, {"id": "TC-8", "type": "test_criterion", "description": "The blocking count rises by exactly 1 when the Devstral folder is removed from a temp inference2 world.", "maps_to_ac": "AC-3", "verify": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mini_missing_own_weights_refused", "positive_example": "4 blocking with all 6 folders and 5 without Devstral, as in the 2026-11-04 scratch run"}], "guardrails": {"write_allowed": ["fleet/fleet.json (MODIFY)", "fleet/fleet.inference1.json (MODIFY)", "fleet/fleet.inference2.json (MODIFY)", "fleet/fleet.holocron.json (MODIFY)", "fleet/fixtures/adds-inference3.json (MODIFY)", "fleet/fixtures/bad-schema-version.json (MODIFY)", "fleet/fixtures/changed-node-id.json (MODIFY)", "fleet/fixtures/drifted-fleet-key.json (MODIFY)", "fleet/fixtures/node-overrides-role.json (MODIFY)", "fleet/fixtures/unknown-node-in-node-set.json (MODIFY)", "FLEET-SPEC.md (MODIFY)", "AGENTS.md (MODIFY)", "README.md (MODIFY)", "fleet/README.md (MODIFY)", "tests/integration/test_fleet_topology.py (NEW)", "tests/fleet/harness.py (MODIFY)", "tests/fleet/test_config_fixtures.py (MODIFY)", "tests/fleet/test_config_loader.py (MODIFY)", "tests/fleet/test_declared_server_inventory.py (MODIFY)", "tests/fleet/test_digest_cli.py (MODIFY)", "tests/fleet/test_farm_materializer.py (MODIFY)", "tests/fleet/test_farm_reset_main.py (MODIFY)", "tests/fleet/test_farm_reset.py (MODIFY)", "tests/fleet/test_fleet_config_authored.py (MODIFY)", "tests/fleet/test_fleet_digest.py (MODIFY)", "tests/fleet/test_forbidden_bind_keys.py (MODIFY)", "tests/fleet/test_gate_step14_diff.py (MODIFY)", "tests/fleet/test_hardware_classes.py (MODIFY)", "tests/fleet/test_invocation_ledger.py (MODIFY)", "tests/fleet/test_missing_weights_refuse.py (MODIFY)", "tests/fleet/test_node_launch_verdict.py (MODIFY)", "tests/fleet/test_node_supervisor_lifecycle.py (MODIFY)", "tests/fleet/test_omlx_argv_render.py (MODIFY)", "tests/fleet/test_peer_reachability_warns.py (MODIFY)", "tests/fleet/test_render_digest_guard.py (MODIFY)", "tests/fleet/test_role_table.py (MODIFY)", "tests/fleet/test_router_config_render.py (MODIFY)", "tests/fleet/test_router_leftover_occupied.py (MODIFY)", "tests/fleet/test_router_master_key.py (MODIFY)", "tests/fleet/test_router_node_set_filter.py (MODIFY)", "tests/fleet/test_router_pool_derivation.py (MODIFY)", "tests/fleet/test_router_readiness_contract.py (MODIFY)", "tests/fleet/test_router_supervisor_boot.py (MODIFY)", "tests/fleet/test_server_readiness_contract.py (MODIFY)", "tests/fleet/test_severity_contract.py (MODIFY)", "tests/fleet/test_shared_weights_assertion.py (MODIFY)", "tests/fleet/test_single_run_dir.py (MODIFY)", "tests/fleet/test_status_listen_models.py (MODIFY)", "tests/fleet/test_usable_capacity_refuse.py (MODIFY)", "tests/fleet/test_validator_core.py (MODIFY)"], "write_prohibited": ["fleet/**/*.py - product code; this task changes documents, docs and tests only", "fleet/launch/** and fleet/launchd/** - FLEET-001's", ".githooks/pre-commit and conftest.py - the commit gate is turned green, never edited", "tests/fleet/router_harness.py - used as it is; FLEET-001 imports it", "tests/fleet/test_router_json_litellm_boot.py, tests/fleet/test_shadow_lifecycle.py and tests/fleet/test_model_server_models.py - ROLE-001's live re-pins", "tests/integration/router_launch_job_test.py - FLEET-001's", "the seven declared-debt live tests named in NOTES - untouched", "DEVICES.md and the four untracked deep-research-*.md ledgers - the owner's uncommitted files in the main checkout", "lmstudio-community/**, mlx-community/** and .farm/** - no weights or farm links on the Mac"]}, "exclusive_resources": [], "verification_gates": [{"gate": "GREEN AC-1", "command": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_routers_render_mini_pools", "expected": "exit 0", "positive_example": "the changed documents render the minis-only pools, 13 names and one new digest"}, {"gate": "GREEN AC-2 (live, both minis up)", "command": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mac_validates_without_weights", "expected": "exit 0", "positive_example": "`OK: 9 roles resolved, node laptop class=laptop; 0 blocking, 9 warnings, 0 roles unreachable` with exit 0"}, {"gate": "GREEN AC-3", "command": "python3 -m pytest tests/integration/test_fleet_topology.py -k ROLE003_mini_missing_own_weights_refused", "expected": "exit 0", "positive_example": "the verifier refusal appears only after Devstral is removed, and blocking rises by 1"}, {"gate": "scope", "command": "git diff --name-only", "expected": "a subset of WRITE-ALLOWED", "positive_example": "only the listed documents, docs and tests changed"}], "integration_obligations": []}
-->
