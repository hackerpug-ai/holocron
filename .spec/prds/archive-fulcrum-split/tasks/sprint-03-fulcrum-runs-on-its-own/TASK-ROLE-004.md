# ROLE-004 — Put the reviewer and verifier weights on inference2

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Sequence: 3 · Wave: A
> Repo: models
> Repo Root: /Users/justinrich/models
> Assignee: python-implementer
> Priority: P1
> AGENT: planner=python-planner | implementer=python-implementer | reviewer=python-reviewer
> POINTS: 2 · TYPE: INFRA · PRIORITY: P1
> PROPOSED-BY: python-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no

AGENT: planner=python-planner | implementer=python-implementer | reviewer=python-reviewer

Proposed By: python-planner

## BACKGROUND

**Problem.** After ROLE-003, inference2's main server serves `reviewer`, `qwen-coder` (Qwen3.6-27B-MLX-8bit) and `verifier` (Devstral-Small-2505-4bit), but those weights exist on no fleet machine: inference2 has neither folder, and inference1's two folders are empty (0 bytes, created 2026-08-19).

**Why it matters.** `fleet validate` and `fleet init` on inference2 block, with exit 2, while a role its own server serves has no weights, so ROLE-001 cannot install the new document there, and gate step 11 (reviewer answered by inference2) cannot pass.

**Current.** On 2026-11-04 inference2 holds Qwen3.6-35B-A3B-MLX-8bit (35G), Qwen3.8-27B-8bit (28G), Muse-Glimmer-30B-4bit (18G) and Qwen3-Embedding-0.6B-4bit-DWQ (335M), and has 124 GiB free. It has `huggingface_hub` 1.8.0 for Python but no `hf` CLI.

**Desired.** inference2 holds complete copies of lmstudio-community/Qwen3.6-27B-MLX-8bit (29.5 GB, 19 files) and mlx-community/Devstral-Small-2505-4bit (13.3 GB, 12 files) under /Users/inference1/models, and still has at least 60 GiB free.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Download on inference2 itself, into `/Users/inference1/models/lmstudio-community/Qwen3.6-27B-MLX-8bit` and `/Users/inference1/models/mlx-community/Devstral-Small-2505-4bit`: the paths `fleet.roles.reviewer.weights` and `fleet.roles.verifier.weights` resolve to under inference2's home.
- MUST: Stop and report before downloading when `ssh inference2 'df -h /'` shows fewer than 60 GiB free.
- NEVER: Download to the Mac or to inference1, or stream weights through the Mac (its disk has 23 GiB free and it serves no model).
- NEVER: Restart inference2's model server or router, or edit any fleet document: ROLE-001 installs and restarts once, in the owner's window.
- NEVER: Commit weights (AGENTS.md rule 1); `tests/integration/test_inference2_role_weights.py` is the only committed file.
- STRICTLY: The proof reads inference2 over the `ssh inference2` alias, never an IP (AGENTS.md rule 6), and prints no token or key.

## SPECIFICATION

**Objective:** Put complete copies of the reviewer and verifier weights on inference2 at the paths the fleet document resolves, so inference2 can serve the roles the owner moved off the Mac.

**Success state:** `python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights` exits 0: Qwen3.6-27B-MLX-8bit holds config.json and safetensors totalling at least 28 GB, Devstral-Small-2505-4bit at least 12 GB, both under /Users/inference1/models on inference2.

## WHY REQUIRED

ROLE-001 installs ROLE-003's documents on inference2, where the main server now serves reviewer, qwen-coder and verifier. `fleet validate` and `fleet init` on inference2 block (exit 2) while a role its own server serves has no weights, and ROLE-001's AC-1 reviewer/verifier case calls both. Neither weight exists on any fleet machine today: inference2 has no folder, and inference1's two folders are empty (created 2026-08-19).

## IMPLEMENTATION STEPS

1. Check `ssh inference2 'df -h /'`. It showed 124 GiB free on 2026-11-04; stop and report if fewer than 60 GiB are free. Never touch inference1's disk, which has 48 GiB free and must hold the hive's database.
2. On inference2, download with the installed huggingface_hub 1.8.0 (there is no `hf` CLI there): `ssh inference2 'python3 -c "from huggingface_hub import snapshot_download; snapshot_download(\"lmstudio-community/Qwen3.6-27B-MLX-8bit\", local_dir=\"/Users/inference1/models/lmstudio-community/Qwen3.6-27B-MLX-8bit\")"'`, then the same for mlx-community/Devstral-Small-2505-4bit. The repositories were checked on 2026-11-04: 29.5 GB in 19 files and 13.3 GB in 12 files.
3. Do not restart inference2's model server here: ROLE-001 restarts it once in the owner window.
4. Write tests/integration/test_inference2_role_weights.py, marked @pytest.mark.live, and commit only that file.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **inference2_models_today** (recorded_external): inference2's /Users/inference1/models on 2026-11-04: Qwen3.6-35B-A3B-MLX-8bit (35G), Qwen3.8-27B-8bit (28G), Muse-Glimmer-30B-4bit (18G) and Qwen3-Embedding-0.6B-4bit-DWQ (335M) present; lmstudio-community/Qwen3.6-27B-MLX-8bit and mlx-community/Devstral-Small-2505-4bit missing; 124 GiB free
  - read over `ssh inference2` with du -shL

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — inference2 holds complete reviewer and verifier weights at the fleet's paths [PRIMARY]

**GIVEN** inference2 as read on 2026-11-04, without either folder (`inference2_models_today`)  
**WHEN** the test lists config.json, counts *.safetensors and sums their bytes in both folders over `ssh inference2`  
**THEN** Qwen3.6-27B-MLX-8bit has config.json and at least 1 *.safetensors file totalling at least 28 GB, and Devstral-Small-2505-4bit has config.json and at least 1 *.safetensors file totalling at least 12 GB

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `tests/integration/test_inference2_role_weights.py` |
| Test function | `ROLE004_inference2_reviewer_verifier_weights` |
| Tier | `integration` |
| Verification service | inference2's real filesystem under /Users/inference1/models, read over the real `ssh inference2` alias |
| Surface policy | `null` |
| Verify | `python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights` |
| Positive example | after the downloads: Qwen3.6-27B-MLX-8bit holds config.json and safetensors totalling about 29.5 GB, and Devstral-Small-2505-4bit about 13.3 GB |
| RED input | inference2 on 2026-11-04: `ls ~/models/lmstudio-community/Qwen3.6-27B-MLX-8bit` answers `No such file or directory`, so the test fails on the first folder |

Gate step 11 (the reviewer answered by inference2) needs this task's output.

SCENARIO_SUMMARY: Read both weight folders on inference2 over ssh and see config.json plus at least 28 GB and 12 GB of safetensors.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- `python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights` exits 0
- `ssh inference2 'df -h /'` still shows at least 60 GiB free
- no weight file is staged in ~/models on the Mac (AGENTS.md rule 1)

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | lmstudio-community/Qwen3.6-27B-MLX-8bit on inference2 holds config.json and *.safetensors totalling at least 28 GB. | AC-1 | happy_path | `python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights` |
| TC-2 | mlx-community/Devstral-Small-2505-4bit on inference2 holds config.json and *.safetensors totalling at least 12 GB. | AC-1 | happy_path | `python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights` |
| TC-3 | Both folders sit under /Users/inference1/models on inference2, the root fleet/fleet.inference2.json resolves for reviewer and verifier. | AC-1 | edge_case | `python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights` |

## READING LIST (canonical pattern first)

- fleet/fleet.json :29-36, 61-68 — reviewer and verifier weights: lmstudio-community/Qwen3.6-27B-MLX-8bit and mlx-community/Devstral-Small-2505-4bit
- fleet/fleet.json :190-193 — inference2's home is /Users/inference1, so its model root is /Users/inference1/models
- AGENTS.md :14-20 — rule 1: never commit weights
- conftest.py :19-31, 86-91 — live marking; the new test carries @pytest.mark.live

## GUARDRAILS

**WRITE-ALLOWED**

- tests/integration/test_inference2_role_weights.py (NEW)

**WRITE-PROHIBITED**

- fleet/** - documents and product code are ROLE-003's and FLEET-001's
- tests/fleet/** - existing tests are ROLE-003's and ROLE-001's
- lmstudio-community/**, mlx-community/** in the Mac's ~/models - no weights on the Mac
- DEVICES.md and the untracked deep-research-*.md ledgers - the owner's

**SUPERSEDES** (existing tests this task edits)

- none

**EXCLUSIVE RESOURCES**

- none

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **prd**: 06-uc-hive.md UC-HIVE-01 (the owner's 2026-11-04 placement decision); 11-technical-requirements/00-planning-defaults.md § Inference host (Source of truth)

## DESIGN / CODE PATTERN

**References**

- /Users/justinrich/Projects/holocron/.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Inference host: Source of truth)
- Hugging Face repositories lmstudio-community/Qwen3.6-27B-MLX-8bit and mlx-community/Devstral-Small-2505-4bit (checked 2026-11-04: 19 files 29.5 GB; 12 files 13.3 GB)

**Interaction notes**

- NO CLI ON inference2: `hf` and `huggingface-cli` are absent there; `python3 -c 'import huggingface_hub'` reports 1.8.0. Use `snapshot_download(repo_id, local_dir=...)`.
- inference1's empty folders `lmstudio-community/Qwen3.6-27B-MLX-8bit` and `mlx-community/Devstral-Small-2505-4bit` stay as they are: after ROLE-003 inference1 serves neither role, so the validator never stats them as its own.
- The download runs while the minis serve other agent loops: inference2's network and disk are busy for its duration (owner question 1, item f).

**Pattern source:** tests/fleet/test_sync_fleet_to_node.py (a live test that runs real ssh to the mini aliases)

**Anti-pattern:** A size check satisfied by an empty or partial folder; weights downloaded to the Mac and copied over; a test that reads a local path instead of inference2.

## AGENT INSTRUCTIONS (TDD Flow)

This task has no RED/GREEN ceremony (INFRA). Still write the test first and run it once before downloading: it fails on `No such file or directory`. Keep that output under `.tmp/ROLE-004/cycle-1/before/`.

Run the implementation steps in order, then the verify command. Keep its output under `.tmp/ROLE-004/cycle-1/after/`, with each folder's file count and total bytes.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 (live) | `python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights` | exit 0 | both folders complete on inference2: about 29.5 GB and 13.3 GB with config.json |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only tests/integration/test_inference2_role_weights.py added |

The `.githooks/pre-commit` hook (`python3 -m pytest -m "not live"`) runs on every commit. It is not a gate command here; never bypass it.

## AGENT ASSIGNMENT

- planner `python-planner` / implementer `python-implementer` / reviewer `python-reviewer`
- Rationale: The weights land at the paths the fleet document resolves for inference2 (`$HOME/models` with home `/Users/inference1`), and the proof reads them the way the repo's live tests read the minis; that is the python suite's config and farm domain.
- Standing `models` reviewers (AGENTS.md): `security-reviewer` on fleet work and `test-quality-reviewer` always; the task's reviewer of record stays `python-reviewer`.

## EVIDENCE GATES

- the before and after outputs of the verify command under `.tmp/ROLE-004/cycle-N/`
- inference2's `df -h /` before and after the downloads
- no key or token in any log

## REVIEW CRITERIA

- The test read inference2 over ssh, not a local path
- Both folders meet the size floors and hold config.json
- Nothing on the Mac or inference1 changed; no weight file is staged
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- FLEET-SPEC.md
- pytest.ini
- ~/Projects/brain/docs/PYTHON-VALIDATION-GATES.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

OWNER DECISION (2026-11-04, decided): "these models should be served on inference1 and inference2 ... they can be accessed via herdr". ROLE-003 places reviewer, qwen-coder and verifier on inference2 only: inference1 is the hive host and has 48 GiB free, while inference2 has 124 GiB.

OPEN OWNER QUESTION this task waits on: question 1, the machine window, item (f): about 43 GB of reviewer and verifier weights download to inference2, with no interruption, but its network and disk are busy meanwhile. It is open, not decided.

ORDER: no code edge. ROLE-001 needs this task's output (the weights on inference2) before it installs ROLE-003's documents there, and gate step 11 reads it.

COST, stated at approval: the dense 27B reviewer answers several times slower on an M4 Pro mini than it did on the Mac, and reviewer and verifier have no second backend.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "ROLE-004", "repo": "models", "task_type": "INFRA", "tdd_mode": "skipped", "verification_policy": {"requires_tests": false, "requires_red_evidence": false, "requires_seeded_evidence": true}, "fixtures": {"inference2_models_today": {"description": "inference2's /Users/inference1/models on 2026-11-04: Qwen3.6-35B-A3B-MLX-8bit (35G), Qwen3.8-27B-8bit (28G), Muse-Glimmer-30B-4bit (18G) and Qwen3-Embedding-0.6B-4bit-DWQ (335M) present; lmstudio-community/Qwen3.6-27B-MLX-8bit and mlx-community/Devstral-Small-2505-4bit missing; 124 GiB free", "seed_method": "recorded_external", "records": ["read over `ssh inference2` with du -shL"]}}, "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN inference2 as read on 2026-11-04, without either folder (`inference2_models_today`) WHEN the test lists config.json, counts *.safetensors and sums their bytes in both folders over `ssh inference2` THEN Qwen3.6-27B-MLX-8bit has config.json and at least 1 *.safetensors file totalling at least 28 GB, and Devstral-Small-2505-4bit has config.json and at least 1 *.safetensors file totalling at least 12 GB", "flow_ref": null, "test_file": "tests/integration/test_inference2_role_weights.py", "test_function": "ROLE004_inference2_reviewer_verifier_weights", "verify": "python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights", "positive_example": "after the downloads: Qwen3.6-27B-MLX-8bit holds config.json and safetensors totalling about 29.5 GB, and Devstral-Small-2505-4bit about 13.3 GB", "red_input": "inference2 on 2026-11-04: `ls ~/models/lmstudio-community/Qwen3.6-27B-MLX-8bit` answers `No such file or directory`, so the test fails on the first folder", "test_tier": "integration", "verification_service": "inference2's real filesystem under /Users/inference1/models, read over the real `ssh inference2` alias", "unit_test_justified": null, "surface_policy": null, "scenario": {"tier": "visible", "test_tier": "integration", "verification_service": "inference2's real filesystem under /Users/inference1/models, read over the real `ssh inference2` alias", "topology": "multi-node", "negative_control": {"would_fail_if": ["the two folders stay missing (empty), as on 2026-11-04", "a folder is a static placeholder with no *.safetensors file, like the empty folders on inference1", "a partial download leaves a folder far smaller than the published repository", "the probe is a stub that never connects to inference2 (disconnected)"]}, "evidence": {"forms": ["stdout"], "examples": ["per folder: config.json present, *.safetensors count and total size in GB, read on inference2"], "required_capture": true}, "build_proof": {"range": "anything that proves inference2 holds complete copies of the reviewer and verifier weights at the paths the fleet document resolves", "examples": ["a huggingface_hub snapshot_download run on inference2 into ~/models"]}, "cases": [{"start_ref": "inference2_models_today", "action": {"actor": "cli_user", "steps": ["ssh inference2 and, for lmstudio-community/Qwen3.6-27B-MLX-8bit and mlx-community/Devstral-Small-2505-4bit under ~/models, list config.json, count *.safetensors files and sum their bytes"]}, "end_state": {"must_observe": ["Qwen3.6-27B-MLX-8bit has config.json and at least 1 *.safetensors file, totalling at least 28 GB", "Devstral-Small-2505-4bit has config.json and at least 1 *.safetensors file, totalling at least 12 GB"], "must_not_observe": ["`No such file or directory` (the start signature on 2026-11-04)", "0 *.safetensors files", "an empty folder"]}}], "primary": true}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "lmstudio-community/Qwen3.6-27B-MLX-8bit on inference2 holds config.json and *.safetensors totalling at least 28 GB.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights", "positive_example": "the 19-file repository downloaded in full, about 29.5 GB"}, {"id": "TC-2", "type": "test_criterion", "description": "mlx-community/Devstral-Small-2505-4bit on inference2 holds config.json and *.safetensors totalling at least 12 GB.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights", "positive_example": "the 12-file repository downloaded in full, about 13.3 GB"}, {"id": "TC-3", "type": "test_criterion", "description": "Both folders sit under /Users/inference1/models on inference2, the root fleet/fleet.inference2.json resolves for reviewer and verifier.", "maps_to_ac": "AC-1", "verify": "python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights", "positive_example": "`/Users/inference1/models/lmstudio-community/Qwen3.6-27B-MLX-8bit` and `/Users/inference1/models/mlx-community/Devstral-Small-2505-4bit` exist on inference2"}], "guardrails": {"write_allowed": ["tests/integration/test_inference2_role_weights.py (NEW)"], "write_prohibited": ["fleet/** - documents and product code are ROLE-003's and FLEET-001's", "tests/fleet/** - existing tests are ROLE-003's and ROLE-001's", "lmstudio-community/**, mlx-community/** in the Mac's ~/models - no weights on the Mac", "DEVICES.md and the untracked deep-research-*.md ledgers - the owner's"]}, "exclusive_resources": [], "verification_gates": [{"gate": "GREEN AC-1 (live)", "command": "python3 -m pytest tests/integration/test_inference2_role_weights.py -k ROLE004_inference2_reviewer_verifier_weights", "expected": "exit 0", "positive_example": "both folders complete on inference2: about 29.5 GB and 13.3 GB with config.json"}, {"gate": "scope", "command": "git diff --name-only", "expected": "a subset of WRITE-ALLOWED", "positive_example": "only tests/integration/test_inference2_role_weights.py added"}], "integration_obligations": []}
-->
