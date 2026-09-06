# FIX-FUL-INFRA-007-1 — Single-mini outage journey drives stop→cycle→restore and regenerates the daily brief
> Status: ✅ Completed
> Cycle: 1
> Commit: 84de0e7dcffef83a1a8139cf078709f56300fec5
> Reviewer: mastra-reviewer (APPROVED; role-derivation deviation endorsed)
> Cycle: 0
> Reviewer: mastra-reviewer

> **Sprint:** [sprint-02-wake-to-a-resilient-evidence-brief](./SPRINT.md) · **Wave:** GATE-FIX (follows gate run 2026-09-05T16:27:50Z, step 4 FAIL)
> **Assignee:** devops-engineer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 2 · **Type:** TEST-DELIVERY
> **Proposed by:** kb-run-sprint orchestrator (from gate-results.json + run_flow evidence)
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes

## What this does

Repair the locked journey flow `FLOW-FULCRUM-SINGLE-MINI-OUTAGE` (gate step 4) in
`packages/platform/tests/integration/service/infer-degraded-transition.test.ts` so its
playback passes `run_flow` green: the census tolerates the operator-induced outage as the
journey subject, the exercised role is one the surviving mini actually serves, and the
journey ends with the real daily-brief regeneration so `.holocron/fulcrum/briefs/latest.md`
is freshly written by the playback.

## Why (verbatim gate findings)

From `gate-results.json` step 4 (run 2026-09-05T16:27:50Z):

- `e2e exit_code=1 (the playback went RED)` — `AI_APICallError: litellm.NotFoundError:
  Model 'lmstudio-community/Qwen3.6-35B-A3B-MLX-8bit' not found. Available models:
  Muse-Glimmer-30B-4bit, Qwen3-Embedding-0.6B-4bit-DWQ, Qwen3.8-27B-8bit. Received Model
  Group=implementer` — the hardcoded role's model lived only on the stopped mini, so the
  surviving mini could not serve it.
- `artifact is STALE (older than the latest source change)` and `artifact was not created
  or changed by this playback` — the test writes only `.tmp` evidence JSON; the locked
  artifact `.holocron/fulcrum/briefs/latest.md` is never regenerated.
- Existing census precondition (`survivingMinis.length` expected exactly 1, AC-1 assertion
  "stop exactly one mini") assumes the operator already stopped a mini and breaks when the
  fleet is healthy.

Remedy hypothesis recorded by the gate (confirmed by orchestrator reading the test):
census must tolerate the pre-down mini as the outage subject, and the flow must end with
the real brief-generation leg (fulcrum:brief) so the locked artifact is freshly written
from post-outage state.

## How to verify

Primary acceptance criterion runs the locked flow through the real gate tooling:

```bash
export DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod
python3 ~/Projects/brain/tools/gate-evidence/run_flow.py \
  --sprint-dir .spec/prds/fulcrum/tasks/sprint-02-wake-to-a-resilient-evidence-brief \
  --root "$PWD" --step 4
```

Expected: `→ PASS` with `exit=0 artifact_fresh=True surface_ok=True coldboot_ok=True
red_proof_ok=True`. The gate driver stops inference1's oMLX before this command and the
flow's restore leg brings it back — see Operator choreography below.

Full gate also runs `pnpm typecheck` and `pnpm test:unit` before commit.

## Required journey shape (AC-1)

The test must play the real human journey of SPRINT.md gate step 4 without faking state:

1. **Census tolerance (precondition):** run the real per-backend census
   (`probeRoleBackends` over the real router/minis). Accept exactly one mini unavailable
   as the outage subject (the operator stopped it — playback starts from the state a real
   operator has). If BOTH minis are available, fail with a precise precondition message
   telling the operator to stop exactly one mini first — never induce the outage inside
   the test (the coldboot policy bans `pkill -f omlx` in this file; see
   `.spec/e2e-policy/fulcrum-degraded-coldboot.json`).
2. **Role from census truth (assumption, recorded):** the exercised role must be one the
   SURVIVING mini serves per the router census — derive it from `/model/info` truth, never
   hardcode a role whose model only the stopped mini carries (that mismatch is the
   NotFoundError). Record this derivation in the `.tmp` flow evidence JSON.
3. **Real cycle during outage:** `runFleetModelCall` succeeds; requested role string is
   unchanged end-to-end; every `x-litellm-model-api-base` response header names a
   census-alive, non-cloud backend (the surviving mini); network capture holds zero cloud
   requests.
4. **Restore leg:** bring the stopped mini back with the real restore command
   (`ssh inference1 'bash ~/start-omlx-node.sh'` — starting is NOT a banned pattern; only
   `pkill -f omlx` is), wait for its health endpoint to return 200, and re-census: both
   minis available again.
5. **Brief regeneration leg (artifact freshness):** end the journey with the real
   operator surface — the `holo fulcrum:brief` CLI subprocess (pattern:
   `fulcrum-daily-brief.test.ts` lines 609–629, `runHolo` helper at line 127; mission
   fixture pattern: `tests/integration/helpers/fulcrum-test-mission.ts`) — so
   `.holocron/fulcrum/briefs/latest.md` is freshly rewritten from post-outage state.
   Assert the brief's Loop health section reflects the post-restore fleet state (the
   outage role recorded the outage and is healthy/normal again after restore).
6. **RED before GREEN:** capture a watched RED proof via
   `run_flow.py --step 4 --expect red` (the tool promotes a failing run to the locked
   red_proof path) against the pre-fix behavior — e.g., run before wiring the
   brief-regeneration leg so artifact freshness genuinely fails. Never weaken an
   assertion to force RED; never fake the proof.

## Assumptions recorded (per kb-run-sprint judgment)

- "Cycles continue on the surviving mini" is exercised through a role the surviving mini
  serves (census-derived). The PRD does not settle which role a surviving mini must serve;
  this choice keeps real behavior: the router serves what the surviving backend actually
  carries, and the cycle continues.
- The outage itself remains an operator action (real ssh pkill by the gate driver), keeping
  the coldboot policy's "never pre-injected outage state" honest.

## Scope (allowed files)

- packages/platform/tests/integration/service/infer-degraded-transition.test.ts
- .tmp/FUL-INFRA-007/** (flow evidence JSON, committed)
- .spec/prds/fulcrum/tasks/sprint-02-wake-to-a-resilient-evidence-brief/e2e-evidence/FLOW-FULCRUM-SINGLE-MINI-OUTAGE.* (red proof / run log, committed)

No production source changes. No mock of any seam under test (`vi.mock`, `test.skip`,
`test.fixme` are banned by the surface policy). No network disruption techniques.
