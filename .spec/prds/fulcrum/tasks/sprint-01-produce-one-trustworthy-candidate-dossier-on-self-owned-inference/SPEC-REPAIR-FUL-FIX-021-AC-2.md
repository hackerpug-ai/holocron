# SPEC-REPAIR-FUL-FIX-021-AC-2: Rewrite AC-2 oracles to the live equal-bind fleet and authorize holo.ts wiring

> Status: ✅ Completed
> Commit: 0d6a5be1
> Completed: 2026-09-03T05:53:58Z
> Assignee: mastra-planner
> Priority: P0
> Type: SPEC-REPAIR
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference
> Classification: spec_drift
> TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Depends on: None
> Blocks: FUL-FIX-021

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

FUL-FIX-021 AC-2 matches the live fleet (or a legal non-read-only drift fixture that never stops inference1), `packages/platform/src/cli/holo.ts` is on WRITE-ALLOWED so `holo fleet:bind-check` can be wired, and AC-2 oracles are unconditional.

--------------------------------------------------------------------------------
BLOCKER EVIDENCE
--------------------------------------------------------------------------------

Classification: `spec_drift`. FUL-FIX-021 review cycle 1 (GREEN `f874119c`, reviewer mastra-reviewer) failed AC-2:

- Live probes: both nodes `served_ids=3 drift=0 exit=0` (equal-bind). Contract fixture `live_split_brain_fleet` still requires `served_ids=5 drift=2 exit=1` on inference1.
- AC-2 is read-only and cannot recreate split-brain without stopping a node. Inference1 is the surviving-node holdout and must not be stopped.
- WRITE-ALLOWED omitted `packages/platform/src/cli/holo.ts` while AC-2 requires `holo fleet:bind-check --json`. Implementer left the command as standalone `import.meta.main` because `holo.ts` was write-prohibited.
- GREEN tests eroded oracles (`expectedExit` derived from live extra counts; `if (extra1.length > 0)` around drift=0/exit=1). Do not keep that.

Unblock condition: rewrite AC-2 oracles to the live equal-bind fleet **or** a legal non-read-only drift fixture that does not stop inference1; add `holo.ts` to WRITE-ALLOWED; require wiring `case 'fleet:bind-check'` like `fleet:backend-check`; restore unconditional oracles.

--------------------------------------------------------------------------------
REPAIR APPLIED
--------------------------------------------------------------------------------

Chose the live equal-bind fleet (not a synthetic drift fixture). Read-only Tailscale probes this repair:

- GET `http://inference{1,2}.tail011a51.ts.net:8003/v1/models` → HTTP 200, `served_ids=3` both nodes (`Muse-Glimmer-30B-4bit`, `Qwen3-Embedding-0.6B-4bit-DWQ`, `Qwen3.8-27B-8bit`)
- `ssh inference{1,2} 'ls -1 "$HOME/models/fulcrum"'` → those same 3 entries (`bind_entries=3`, implied `drift=0`)
- inference2 Tailscale `$HOME=/Users/inference1`; pointer `/Users/inference1/models/fulcrum`; `/Users/inference2` does not exist
- Did not invent `drift=2`. Did not stop inference1. Did not disable Wi-Fi/Tailscale.

FUL-FIX-021 changes: renamed `live_split_brain_fleet` → `live_equal_bind_fleet`; AC-2 oracles are unconditional `bind_entries=3 served_ids=3 drift=0` + `exit=0` on both nodes; added `packages/platform/src/cli/holo.ts` to WRITE-ALLOWED; inference2 path literals now use `/Users/inference1/models/...`. AC-1/AC-3/AC-4 product behavior kept.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS
--------------------------------------------------------------------------------

**MUST**

- Re-probe live `:8003/v1/models` on both minis over Tailscale before choosing oracles. Do not invent `drift=2`.
- Rewrite FUL-FIX-021 AC-2 `must_observe` / `must_not_observe` and the `live_split_brain_fleet` fixture (rename if the fleet is no longer split-brain) so they match the chosen legal start.
- Add `packages/platform/src/cli/holo.ts` to FUL-FIX-021 WRITE-ALLOWED / Scope so the implementer can wire `case 'fleet:bind-check'` the same way `fleet:backend-check` is wired (~holo.ts:7225).
- Keep AC-2 oracles unconditional. No `if (extra.length > 0)` / live-count-derived expectedExit in the contract.
- Keep AC-1, AC-3, AC-4 product behavior. Path literals may change from `/Users/inference2/models/...` to `/Users/inference1/models/...` because inference2's Tailscale `$HOME` is `/Users/inference1` (see `~/models/DEVICES.md`).
- Re-run `validate_scenario.py` on the repaired FUL-FIX-021 REQUIREMENT-CONTRACT and require `ok: true`.

**NEVER**

- Never edit product code, tests, evidence, SPRINT.md, ROADMAP.md, or any task other than FUL-FIX-021 and this SPEC-REPAIR file.
- Never fake a 5-id drift reporter. Never stop, pkill, or network-disrupt inference1. Never disable Wi-Fi/Tailscale.
- Never weaken AC-1/AC-3/AC-4 restart/restore/holdout behavior to make AC-2 easier.

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**

- `.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/SPEC-REPAIR-FUL-FIX-021-AC-2.md`
- `.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/FUL-FIX-021-arbitrate-the-8003-model-dir-bind-so-the-provisioned-fulcrum-substrate-survives-a-normal-fleet-start.md`

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1: FUL-FIX-021 AC-2 oracles and fixture match a legal live start; holo.ts is write-allowed; validate_scenario exits 0

AC-1:

  TEST_TIER:            unit
  VERIFICATION_SERVICE: on-disk FUL-FIX-021 task contract + canonical validate_scenario.py
  TDD_STATE:            skipped

  SCENARIO:
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          FUL-FIX-021 task file on disk
    NEGATIVE_CONTROL: AC-2 still requires inference1 `served_ids=5 drift=2 exit=1`; holo.ts stays omitted from WRITE-ALLOWED; validate_scenario is skipped
    EVIDENCE:         file_artifact
    CASES:
      - START_REF: stale_split_brain_contract
        ACTOR:     planner
        STEP:      probe live inference1 and inference2 `:8003/v1/models` (read-only)
        STEP:      rewrite FUL-FIX-021 AC-2 + fixture and add holo.ts to WRITE-ALLOWED
        STEP:      validate_scenario the repaired contract
        MUST_OBSERVE:     `packages/platform/src/cli/holo.ts` appears in FUL-FIX-021 WRITE-ALLOWED
        MUST_OBSERVE:     AC-2 must_observe no longer requires `served_ids=5` or `drift=2` on inference1 unless a live probe actually showed that split
        MUST_OBSERVE:     validate_scenario.py on the FUL-FIX-021 contract exits 0 with ok true
        MUST_OBSERVE:     AC-2 still requires `holo fleet:bind-check --json` against real `:8003/v1/models`
        MUST_NOT_OBSERVE: WRITE-ALLOWED omitting holo.ts
        MUST_NOT_OBSERVE: empty WRITE-ALLOWED list
        MUST_NOT_OBSERVE: holo.ts count (0)
        MUST_NOT_OBSERVE: AC-2 oracles that can only pass by fabricating drift=2
        MUST_NOT_OBSERVE: validate_scenario non-zero
        MUST_NOT_OBSERVE: product-code paths in the git diff

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: None
- Blocks: FUL-FIX-021

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "SPEC-REPAIR-FUL-FIX-021-AC-2",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": false,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false
  },
  "fixtures": {
    "stale_split_brain_contract": {
      "description": "FUL-FIX-021 AC-2 still encodes live_split_brain_fleet (inference1 served_ids=5 drift=2) and omits holo.ts from WRITE-ALLOWED",
      "seed_method": "migration_fixture",
      "records": [
        "FUL-FIX-021 AC-2 must_observe includes node=inference1 bind_entries=3 served_ids=5 drift=2",
        "WRITE-ALLOWED does not list packages/platform/src/cli/holo.ts"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "scenario": {
        "tier": "visible",
        "test_tier": "unit",
        "primary": true,
        "unit_test_justified": "UNIT_TEST_JUSTIFIED: This task involves pure contract-text repair with zero product I/O — unit tests justified because the proof is the on-disk FUL-FIX-021 markdown + validate_scenario.py.",
        "topology": "single-node",
        "verification_service": "on-disk FUL-FIX-021 task contract + canonical validate_scenario.py",
        "negative_control": {
          "would_fail_if": [
            "AC-2 still requires inference1 served_ids=5 drift=2 exit=1",
            "holo.ts stays omitted from WRITE-ALLOWED",
            "validate_scenario is skipped"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "stale_split_brain_contract",
            "action": {
              "actor": "planner",
              "steps": [
                "probe live inference1 and inference2 :8003/v1/models (read-only)",
                "rewrite FUL-FIX-021 AC-2 + fixture and add holo.ts to WRITE-ALLOWED",
                "validate_scenario the repaired contract"
              ]
            },
            "end_state": {
              "must_observe": [
                "packages/platform/src/cli/holo.ts appears in FUL-FIX-021 WRITE-ALLOWED",
                "AC-2 must_observe no longer requires served_ids=5 or drift=2 on inference1 unless a live probe actually showed that split",
                "validate_scenario.py on the FUL-FIX-021 contract exits 0 with ok true",
                "AC-2 still requires holo fleet:bind-check --json against real :8003/v1/models"
              ],
              "must_not_observe": [
                "WRITE-ALLOWED omitting holo.ts",
                "empty WRITE-ALLOWED list",
                "holo.ts count (0)",
                "AC-2 oracles that can only pass by fabricating drift=2",
                "validate_scenario non-zero",
                "product-code paths in the git diff"
              ]
            }
          }
        ]
      },
      "verify": "python3 .tmp/SPEC-REPAIR-FUL-FIX-021-AC-2/validate-repaired-contract.py"
    }
  ]
}
-->
