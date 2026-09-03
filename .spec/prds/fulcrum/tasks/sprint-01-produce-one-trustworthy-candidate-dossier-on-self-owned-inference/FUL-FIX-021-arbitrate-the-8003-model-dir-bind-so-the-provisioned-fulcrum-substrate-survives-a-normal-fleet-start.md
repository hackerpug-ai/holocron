# FUL-FIX-021: Arbitrate the :8003 model-dir bind so the provisioned Fulcrum substrate survives a normal fleet start

> Status: ✅ Completed
> Commit: 46f0efb0
> Completed: 2026-09-03T05:53:58Z
> Assignee: devops-engineer
> Priority: P0
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-021
TYPE:                 FEATURE
POINTS:               5
WAVE:                 R2
PROPOSED BY:          devops-engineer
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

> AMENDS: FUL-INFRA-002 AC-3, FUL-INFRA-003 AC-4

--------------------------------------------------------------------------------
OUTCOME / BRIEF
--------------------------------------------------------------------------------

`holo fleet:bind-check --json` (wired in `packages/platform/src/cli/holo.ts` the same way `fleet:backend-check` is wired) issues one GET to each mini `:8003/v1/models` and one SSH directory listing of each `$HOME/models/fulcrum`, then prints unconditional per-node `bind_entries` / `served_ids` / `drift` rows. On the live equal-bind fleet that is `bind_entries=3 served_ids=3 drift=0` and `exit=0` on both nodes.

The operator launcher on pointer-written inference2 binds `--model-dir` to `$HOME/models/fulcrum` across a normal start and across `omlx-bind.sh restore`. The same resolver is inert on pointer-absent inference1 (resolves `$HOME/models`, changes 0 pids). Inference1 stays the surviving-node holdout and is never stopped.

--------------------------------------------------------------------------------
WHY
--------------------------------------------------------------------------------

A normal `~/start-omlx-node.sh` start used to re-bind oMLX to `$HOME/models` (the operator root) instead of the provisioned Fulcrum directory, so a fleet start could widen the served set. AC-2 is the read-only reporter of bind-vs-served drift. Cycle-1 review (`f874119c`) failed because the contract still required inference1 `served_ids=5 drift=2 exit=1` while the live fleet is equal-bind `served_ids=3 drift=0 exit=0` on both nodes, and because `holo.ts` was omitted from WRITE-ALLOWED so `fleet:bind-check` stayed a standalone `import.meta.main`.

Live-probed this repair (read-only GET over Tailscale + `ssh inferenceN 'ls "$HOME/models/fulcrum"`): both nodes HTTP 200 with ids `Muse-Glimmer-30B-4bit`, `Qwen3-Embedding-0.6B-4bit-DWQ`, `Qwen3.8-27B-8bit`; both Fulcrum dirs list those same 3 entries; inference2 Tailscale `$HOME` is `/Users/inference1` and its pointer is `/Users/inference1/models/fulcrum`; `/Users/inference2` does not exist. Do not invent `drift=2`.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST wire `case 'fleet:bind-check'` in `packages/platform/src/cli/holo.ts` the same way `fleet:backend-check` is wired (dynamic import of `./commands/fleet-bind-check.ts`, print `result.text`, `process.exit(result.ok ? 0 : 1)`). NEVER leave the operator surface as standalone `import.meta.main` because `holo.ts` was previously write-prohibited.
- MUST keep AC-2 oracles unconditional literals of the live equal-bind fleet: `node=inference1 bind_entries=3 served_ids=3 drift=0`, `node=inference2 bind_entries=3 served_ids=3 drift=0`, `exit=0`. NEVER derive `expectedExit` from live extra-id counts. NEVER wrap `drift=0` / `exit=0` / `exit=1` assertions in `if (extra.length > 0)`.
- MUST take every AC-2 served-set verdict from a real GET to that node's own `:8003/v1/models` and every bind-entry count from a real `ssh inferenceN 'ls -1 "$HOME/models/fulcrum"'`. NEVER hardcode the served list. NEVER copy inference2's verdict onto inference1.
- MUST keep AC-1, AC-3, and AC-4 product behavior: inference2 operator-launcher restart stays on the Fulcrum bind; inference1 `--print-model-dir` is a dry run that changes 0 pids; `omlx-bind.sh restore --node inference2` restores the pre-degrade 3-id set. Inference1 remains the surviving-node holdout.
- MUST use inference2 path literals under `/Users/inference1/models/...` because that node's Tailscale `$HOME` is `/Users/inference1` (`~/models/DEVICES.md`). NEVER write `/Users/inference2/models/...` — that path does not exist on the live mini.
- NEVER stop, `pkill`, restart, or network-disrupt inference1. NEVER disable Wi-Fi or Tailscale. NEVER fake a 5-id drift reporter. AC-2 is read-only: no process is started or stopped to establish `live_equal_bind_fleet`.
- NEVER weaken AC-1 / AC-3 / AC-4 restart, restore, or holdout behavior to make AC-2 easier.
- STRICTLY keep writes inside WRITE-ALLOWED.

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- packages/platform/deploy/fleet/omlx-bind.sh
- packages/platform/deploy/fleet/provision-fulcrum-roles.sh
- packages/platform/src/cli/commands/fleet-bind-check.ts
- packages/platform/src/cli/holo.ts (MODIFY — register `fleet:bind-check` the same way `fleet:backend-check` is wired; do not rework unrelated commands)
- packages/platform/tests/integration/fleet-bind-arbitration.test.ts

**WRITE-PROHIBITED**
- Any file not explicitly listed in WRITE-ALLOWED
- `.spec/**` — the orchestrator owns sprint artifacts
- `packages/platform/src/db/**` — FUL-PLAT-001 owns the ledger
- `packages/platform/src/inference/resolve-model.ts` — FUL-PLAT-007 owns it
- `packages/platform/deploy/compose/**` — FUL-INFRA-002 owns the router compose unit
- Stopping, restarting, or `pkill` of oMLX on inference1

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1: on pointer-written inference2, `~/start-omlx-node.sh` restart serves the Fulcrum bind (`served_ids=3`), not the operator models root; inference1 stays reachable
- [ ] AC-2: `holo fleet:bind-check --json` reports live equal-bind `bind_entries=3 served_ids=3 drift=0` and `exit=0` on both minis from real `:8003/v1/models` GETs
- [ ] AC-3: `~/start-omlx-node.sh --print-model-dir` on pointer-absent inference1 resolves `/Users/inference1/models` and changes 0 pids
- [ ] AC-4: `omlx-bind.sh restore --node inference2` restores the pre-degrade 3-id served set with `served_set_delta=0`; inference1 stays reachable
- [ ] pnpm test:integration passes + pnpm tsgo --noEmit clean
- [ ] Only writeAllowed files modified (git diff --name-only)

AC-1:

  TEST_TIER:            integration
  VERIFICATION_SERVICE: oMLX 0.5.7 on inference2 (:8003) over Tailscale, with inference1 live as the surviving node
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          oMLX 0.5.7 on inference2 (:8003) over Tailscale, with inference1 live as the surviving node
    NEGATIVE_CONTROL: the pointer read is omitted from the launcher so `--model-dir` stays the hardcoded `$HOME/models` root; the restart is mocked and no oMLX process is actually replaced on the node; the served set is read from the LiteLLM router alias list, which is static with respect to which node model-dir is bound; the pointer file is written but does not persist across the restart, leaving the served set unchanged from the pre-fix root
    EVIDENCE:         stdout (required_capture=True)
    CASES:
      - START_REF: pointer_written_node
        ACTOR:     cli_user
        STEP:      confirm inference1 :8003/v1/models answers 200 — the surviving-node precondition; abort the case if it does not
        STEP:      on inference2 only: stop oMLX on :8003, then start it through the operator path `~/start-omlx-node.sh` — NOT through provision-fulcrum-roles.sh
        STEP:      GET inference2 :8003/v1/models and print the resolved model dir the launcher logged
        MUST_OBSERVE:     `pointer_file=/Users/inference1/models/.omlx-model-dir`
        MUST_OBSERVE:     `pointer_value=/Users/inference1/models/fulcrum`
        MUST_OBSERVE:     `launcher=~/start-omlx-node.sh model_dir_used=/Users/inference1/models/fulcrum`
        MUST_OBSERVE:     `served_ids=3`
        MUST_OBSERVE:     `served=Muse-Glimmer-30B-4bit,Qwen3-Embedding-0.6B-4bit-DWQ,Qwen3.8-27B-8bit`
        MUST_OBSERVE:     `inference1_reachable=true` on the same probe pass
        MUST_NOT_OBSERVE: `served_ids=5` — the operator `$HOME/models` root default re-applied by the restart
        MUST_NOT_OBSERVE: `model_dir_used=/Users/inference1/models` as the exact resolved directory — the pre-fix default root, distinct from `.../models/fulcrum`
        MUST_NOT_OBSERVE: `pointer_value=` resolving to an empty string
        MUST_NOT_OBSERVE: `served_ids=0`
        MUST_NOT_OBSERVE: `nothing` listening on `:8003` after the restart completes

AC-2:

  TEST_TIER:            integration
  VERIFICATION_SERVICE: oMLX 0.5.7 on inference1 and inference2 (:8003) over Tailscale — read-only, no process started or stopped
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         multi-node
    SERVICE:          oMLX 0.5.7 on inference1 and inference2 (:8003) over Tailscale — read-only, no process started or stopped
    NEGATIVE_CONTROL: the served set is a hardcoded list instead of a real GET to each node `:8003/v1/models`; the bind entries are mocked rather than a real directory listing of each node `~/models/fulcrum`; the second node probe is omitted and its verdict copied from the first; a transport error is swallowed so the drift count stays a static 0; the `fleet:bind-check` case is omitted from holo.ts so the operator must run a standalone import.meta.main; expectedExit is derived from live extra-id counts so the oracle is conditional
    EVIDENCE:         stdout (required_capture=True)
    CASES:
      - START_REF: live_equal_bind_fleet
        ACTOR:     cli_user
        STEP:      run `holo fleet:bind-check --json` through the `holo` CLI (`packages/platform/src/cli/holo.ts` `case 'fleet:bind-check'`), which issues one GET to each mini `:8003/v1/models` and one directory listing of each `~/models/fulcrum` over the documented SSH alias for both nodes
        MUST_OBSERVE:     `node=inference1 bind_entries=3 served_ids=3 drift=0`
        MUST_OBSERVE:     `node=inference2 bind_entries=3 served_ids=3 drift=0`
        MUST_OBSERVE:     `"served":["Muse-Glimmer-30B-4bit","Qwen3-Embedding-0.6B-4bit-DWQ","Qwen3.8-27B-8bit"]` on both nodes
        MUST_OBSERVE:     `"command":"holo fleet:bind-check"`
        MUST_OBSERVE:     `exit=0`
        MUST_NOT_OBSERVE: `node=inference1 bind_entries=3 served_ids=5 drift=2`
        MUST_NOT_OBSERVE: `drift_id: Qwen3.5-9B-MLX-4bit@inference1`
        MUST_NOT_OBSERVE: `drift_id: Qwen3.8-27B-MLX-8bit@inference1`
        MUST_NOT_OBSERVE: `served_ids=0` on either node
        MUST_NOT_OBSERVE: `bind_entries=0` on either node
        MUST_NOT_OBSERVE: `exit=1`
        MUST_NOT_OBSERVE: an empty drift table with `none` of the two nodes listed

AC-3:

  TEST_TIER:            integration
  VERIFICATION_SERVICE: inference1 filesystem and launcher over Tailscale — dry run only, :8003 untouched
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             holdout
    TOPOLOGY:         single-node
    SERVICE:          inference1 filesystem and launcher over Tailscale — dry run only, :8003 untouched
    NEGATIVE_CONTROL: the resolver returns an empty string when the pointer file is absent, so `--model-dir` would be passed blank; the default is hardcoded to the Fulcrum bind, silently re-pointing an operator node that was never provisioned; the dry run is a no-op that prints a canned path without reading the node filesystem; the pointer existence check is mocked so a deleted pointer file still reports present
    EVIDENCE:         stdout (required_capture=True)
    CASES:
      - START_REF: pointer_absent_node
        ACTOR:     cli_user
        STEP:      record the pid holding `:8003` on inference1
        STEP:      run `~/start-omlx-node.sh --print-model-dir` on inference1 — resolves and prints, starts and stops nothing
        STEP:      record the pid holding `:8003` on inference1 again
        MUST_OBSERVE:     `pointer_present=false`
        MUST_OBSERVE:     `model_dir_resolved=/Users/inference1/models`
        MUST_OBSERVE:     `pids_changed=0`
        MUST_OBSERVE:     `exit=0`
        MUST_NOT_OBSERVE: `model_dir_resolved=` resolving to an empty string
        MUST_NOT_OBSERVE: `pids_changed=1` — the dry run must change `nothing` on the node
        MUST_NOT_OBSERVE: `model_dir_resolved=/Users/inference1/models/fulcrum` substituted as a placeholder while the pointer is absent
        MUST_NOT_OBSERVE: `served_ids=0` after the dry run

AC-4:

  TEST_TIER:            integration
  VERIFICATION_SERVICE: oMLX 0.5.7 on inference2 (:8003) over Tailscale, with inference1 live as the surviving node
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          oMLX 0.5.7 on inference2 (:8003) over Tailscale, with inference1 live as the surviving node
    NEGATIVE_CONTROL: the restore step invokes the operator launcher directly, so the post-restore served set is unchanged from the `$HOME/models` root rather than the provisioned bind; the pre-degrade served set is a hardcoded expectation instead of a probe taken before the stop; the restore is mocked and oMLX is never actually restarted on the node; the post-restore probe is omitted and success is assumed from the restore command exit status
    EVIDENCE:         stdout (required_capture=True)
    CASES:
      - START_REF: pointer_written_node
        ACTOR:     cli_user
        STEP:      confirm inference1 :8003/v1/models answers 200 — abort the case if it does not
        STEP:      probe and record inference2 :8003/v1/models as the pre-degrade served set
        STEP:      on inference2 only: stop oMLX on :8003 — the exact degradation FUL-INFRA-002 AC-3 and FUL-INFRA-003 AC-4 perform
        STEP:      restore with `packages/platform/deploy/fleet/omlx-bind.sh restore --node inference2` — the shared helper those two ACs must call instead of the operator launcher
        STEP:      re-probe inference2 :8003/v1/models and diff it against the pre-degrade set
        MUST_OBSERVE:     `restore_helper=packages/platform/deploy/fleet/omlx-bind.sh`
        MUST_OBSERVE:     `pre_degrade_served_ids=3 post_restore_served_ids=3`
        MUST_OBSERVE:     `post_restore_model_dir=/Users/inference1/models/fulcrum`
        MUST_OBSERVE:     `served_set_delta=0`
        MUST_OBSERVE:     `inference1_reachable=true` at both probe points
        MUST_NOT_OBSERVE: `post_restore_model_dir=/Users/inference1/models` as the exact restored directory — the operator default root, distinct from `.../models/fulcrum`
        MUST_NOT_OBSERVE: `served_set_delta=2` — a restore that widens the served set must change `nothing`
        MUST_NOT_OBSERVE: `post_restore_served_ids=0`
        MUST_NOT_OBSERVE: an empty restore log with `none` of the probe points recorded

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: None
- Blocks: None

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-FIX-021",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "live_equal_bind_fleet": {
      "description": "The two minis exactly as they run today: both serve exactly their Fulcrum bind (3 ids, drift=0). Read-only — no process is started or stopped.",
      "seed_method": "cli",
      "records": [
        "inference1 :8003/v1/models returns 3 ids: Muse-Glimmer-30B-4bit, Qwen3-Embedding-0.6B-4bit-DWQ, Qwen3.8-27B-8bit",
        "ls $HOME/models/fulcrum on inference1 returns 3 entries: Muse-Glimmer-30B-4bit, Qwen3-Embedding-0.6B-4bit-DWQ, Qwen3.8-27B-8bit",
        "inference2 :8003/v1/models returns exactly those same 3 ids",
        "ls $HOME/models/fulcrum on inference2 returns the same 3 entries",
        "read-only precondition \u2014 no process is started or stopped to establish this fixture"
      ]
    },
    "pointer_written_node": {
      "description": "One mini (inference2) after provisioning has written the bind pointer, with the pointer-aware operator launcher installed and the pre-edit launcher backed up on the node. inference2 Tailscale $HOME is /Users/inference1.",
      "seed_method": "cli",
      "records": [
        "~/models/.omlx-model-dir on inference2 contains the single line /Users/inference1/models/fulcrum",
        "~/start-omlx-node.sh on inference2 resolves MODEL_DIR from that pointer, defaulting to $HOME/models when the file is absent",
        "~/start-omlx-node.sh.pre-FUL-FIX-021 exists on inference2",
        "inference1 :8003 answers /v1/models throughout \u2014 the surviving-node precondition"
      ]
    },
    "pointer_absent_node": {
      "description": "A mini with no bind pointer file \u2014 the operator's untouched default, used to prove the change is inert on a non-Fulcrum node.",
      "seed_method": "cli",
      "records": [
        "~/models/.omlx-model-dir does not exist on inference1",
        "~/start-omlx-node.sh on inference1 supports --print-model-dir, which resolves and prints without starting or stopping anything",
        "the oMLX pid holding :8003 on inference1 is recorded before and after the dry run"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "scenario": {
        "tier": "visible",
        "topology": "single-node",
        "test_tier": "integration",
        "verification_service": "oMLX 0.5.7 on inference2 (:8003) over Tailscale, with inference1 live as the surviving node",
        "negative_control": {
          "would_fail_if": [
            "the pointer read is omitted from the launcher so `--model-dir` stays the hardcoded `$HOME/models` root",
            "the restart is mocked and no oMLX process is actually replaced on the node",
            "the served set is read from the LiteLLM router alias list, which is static with respect to which node model-dir is bound",
            "the pointer file is written but does not persist across the restart, leaving the served set unchanged from the pre-fix root"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "pointer_written_node",
            "action": {
              "actor": "cli_user",
              "steps": [
                "confirm inference1 :8003/v1/models answers 200 \u2014 the surviving-node precondition; abort the case if it does not",
                "on inference2 only: stop oMLX on :8003, then start it through the operator path `~/start-omlx-node.sh` \u2014 NOT through provision-fulcrum-roles.sh",
                "GET inference2 :8003/v1/models and print the resolved model dir the launcher logged"
              ]
            },
            "end_state": {
              "must_observe": [
                "`pointer_file=/Users/inference1/models/.omlx-model-dir`",
                "`pointer_value=/Users/inference1/models/fulcrum`",
                "`launcher=~/start-omlx-node.sh model_dir_used=/Users/inference1/models/fulcrum`",
                "`served_ids=3`",
                "`served=Muse-Glimmer-30B-4bit,Qwen3-Embedding-0.6B-4bit-DWQ,Qwen3.8-27B-8bit`",
                "`inference1_reachable=true` on the same probe pass"
              ],
              "must_not_observe": [
                "`served_ids=5` \u2014 the operator `$HOME/models` root default re-applied by the restart",
                "`model_dir_used=/Users/inference1/models` as the exact resolved directory \u2014 the pre-fix default root, distinct from `.../models/fulcrum`",
                "`pointer_value=` resolving to an empty string",
                "`served_ids=0`",
                "`nothing` listening on `:8003` after the restart completes"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "scenario": {
        "tier": "visible",
        "topology": "multi-node",
        "test_tier": "integration",
        "verification_service": "oMLX 0.5.7 on inference1 and inference2 (:8003) over Tailscale \u2014 read-only, no process started or stopped",
        "negative_control": {
          "would_fail_if": [
            "the served set is a hardcoded list instead of a real GET to each node `:8003/v1/models`",
            "the bind entries are mocked rather than a real directory listing of each node `~/models/fulcrum`",
            "the second node probe is omitted and its verdict copied from the first",
            "a transport error is swallowed so the drift count stays a static 0",
            "the `fleet:bind-check` case is omitted from holo.ts so the operator must run a standalone import.meta.main",
            "expectedExit is derived from live extra-id counts so the oracle is conditional"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "live_equal_bind_fleet",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run `holo fleet:bind-check --json` through the `holo` CLI (`packages/platform/src/cli/holo.ts` `case 'fleet:bind-check'`), which issues one GET to each mini `:8003/v1/models` and one directory listing of each `~/models/fulcrum` over the documented SSH alias for both nodes"
              ]
            },
            "end_state": {
              "must_observe": [
                "`node=inference1 bind_entries=3 served_ids=3 drift=0`",
                "`node=inference2 bind_entries=3 served_ids=3 drift=0`",
                "`\"served\":[\"Muse-Glimmer-30B-4bit\",\"Qwen3-Embedding-0.6B-4bit-DWQ\",\"Qwen3.8-27B-8bit\"]` on both nodes",
                "`\"command\":\"holo fleet:bind-check\"`",
                "`exit=0`"
              ],
              "must_not_observe": [
                "`node=inference1 bind_entries=3 served_ids=5 drift=2`",
                "`drift_id: Qwen3.5-9B-MLX-4bit@inference1`",
                "`drift_id: Qwen3.8-27B-MLX-8bit@inference1`",
                "`served_ids=0` on either node",
                "`bind_entries=0` on either node",
                "`exit=1`",
                "an empty drift table with `none` of the two nodes listed"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "scenario": {
        "tier": "holdout",
        "topology": "single-node",
        "test_tier": "integration",
        "verification_service": "inference1 filesystem and launcher over Tailscale \u2014 dry run only, :8003 untouched",
        "negative_control": {
          "would_fail_if": [
            "the resolver returns an empty string when the pointer file is absent, so `--model-dir` would be passed blank",
            "the default is hardcoded to the Fulcrum bind, silently re-pointing an operator node that was never provisioned",
            "the dry run is a no-op that prints a canned path without reading the node filesystem",
            "the pointer existence check is mocked so a deleted pointer file still reports present"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "pointer_absent_node",
            "action": {
              "actor": "cli_user",
              "steps": [
                "record the pid holding `:8003` on inference1",
                "run `~/start-omlx-node.sh --print-model-dir` on inference1 \u2014 resolves and prints, starts and stops nothing",
                "record the pid holding `:8003` on inference1 again"
              ]
            },
            "end_state": {
              "must_observe": [
                "`pointer_present=false`",
                "`model_dir_resolved=/Users/inference1/models`",
                "`pids_changed=0`",
                "`exit=0`"
              ],
              "must_not_observe": [
                "`model_dir_resolved=` resolving to an empty string",
                "`pids_changed=1` \u2014 the dry run must change `nothing` on the node",
                "`model_dir_resolved=/Users/inference1/models/fulcrum` substituted as a placeholder while the pointer is absent",
                "`served_ids=0` after the dry run"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "scenario": {
        "tier": "visible",
        "topology": "single-node",
        "test_tier": "integration",
        "verification_service": "oMLX 0.5.7 on inference2 (:8003) over Tailscale, with inference1 live as the surviving node",
        "negative_control": {
          "would_fail_if": [
            "the restore step invokes the operator launcher directly, so the post-restore served set is unchanged from the `$HOME/models` root rather than the provisioned bind",
            "the pre-degrade served set is a hardcoded expectation instead of a probe taken before the stop",
            "the restore is mocked and oMLX is never actually restarted on the node",
            "the post-restore probe is omitted and success is assumed from the restore command exit status"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "pointer_written_node",
            "action": {
              "actor": "cli_user",
              "steps": [
                "confirm inference1 :8003/v1/models answers 200 \u2014 abort the case if it does not",
                "probe and record inference2 :8003/v1/models as the pre-degrade served set",
                "on inference2 only: stop oMLX on :8003 \u2014 the exact degradation FUL-INFRA-002 AC-3 and FUL-INFRA-003 AC-4 perform",
                "restore with `packages/platform/deploy/fleet/omlx-bind.sh restore --node inference2` \u2014 the shared helper those two ACs must call instead of the operator launcher",
                "re-probe inference2 :8003/v1/models and diff it against the pre-degrade set"
              ]
            },
            "end_state": {
              "must_observe": [
                "`restore_helper=packages/platform/deploy/fleet/omlx-bind.sh`",
                "`pre_degrade_served_ids=3 post_restore_served_ids=3`",
                "`post_restore_model_dir=/Users/inference1/models/fulcrum`",
                "`served_set_delta=0`",
                "`inference1_reachable=true` at both probe points"
              ],
              "must_not_observe": [
                "`post_restore_model_dir=/Users/inference1/models` as the exact restored directory \u2014 the operator default root, distinct from `.../models/fulcrum`",
                "`served_set_delta=2` \u2014 a restore that widens the served set must change `nothing`",
                "`post_restore_served_ids=0`",
                "an empty restore log with `none` of the probe points recorded"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
