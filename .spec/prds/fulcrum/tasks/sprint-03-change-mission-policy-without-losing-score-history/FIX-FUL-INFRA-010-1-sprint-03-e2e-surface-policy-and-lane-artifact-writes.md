---
# FIX-FUL-INFRA-010-1 — Sprint-03 e2e surface policy refresh + lane artifact writes
> Status: ✅ Completed
> Commit: c6058e280bb6c9231475b0801508ec3a18ba5c27

> **Sprint:** [sprint-03-change-mission-policy-without-losing-score-history](./SPRINT.md) · **Wave:** D-followup
> **Assignee:** devops-engineer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 2 · **Type:** FIX
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes

## What this does

Two concrete gaps block the sprint-03 e2e evidence layer from passing the deterministic checker:

1. **Stale surface policy.** `.spec/e2e-policy/fulcrum-surface.json` was authored for sprint-02's flows: its `require_any` names only `fulcrum:select` / `runFulcrumCadenceCycle(` / `runFulcrumSelection(` and its `require_product_target_any` names only sprint-02 product targets (`stage:CHALLENGE`, `fulcrum.cadence@1`, `kill_question_id`, `ADMISSION_GATE_VERSION`, `resolveFulcrumAttributions`). Sprint-03's flows drive the sprint-03 command surface (`fulcrum:mission-apply`, `fulcrum:tier-add`, `fulcrum:reassay`, `fulcrum:rescore`, `fulcrum:brief`) through real `bun holo.ts` subprocesses, so every sprint-03 flow fails the surface lint (`SURFACE_DRIVER_MISSING`, `PRODUCT_TARGET_MISSING`). Fix: EXTEND (never remove) the policy's `require_any` with the sprint-03 CLI command patterns the lanes actually invoke, and extend `require_product_target_any` with sprint-03 product-owned targets (e.g. `mission_template_versions`, `weight_versions`, `domain_tier_versions`, `belief_scores`, `Admission:`, `reassayed=`, `rescored=`, `inference_calls=0`). Sprint-02's patterns stay (the policy is an OR list; sprint-02's evidence is already harvested and unaffected).

2. **Lanes do not write their declared flow artifacts.** Each locked flow in `human-flows.json` declares an `artifact` under `.spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/` (FLOW-*.log; for FLOW-FULCRUM-SCORE-HISTORY-PRESERVED the declared artifact is `MIGRATION-0045-SAFETY.log`). The playback checker requires the declared artifact to be created or changed BY the run (`artifact_fresh`). The six lanes currently write only to `.tmp/FUL-INFRA-010/...`. Fix: each lane test writes/appends its real run summary (the same tamper-evident content style it already writes) to its flow's declared artifact path during the run, so a green playback refreshes it honestly. score-history.test.ts appends to `MIGRATION-0045-SAFETY.log` (its declared artifact — thematically the migration-safety evidence home).

## How to verify

```bash
python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history --all
```

Expected: every flow's `surface_ok=true` and `artifact_fresh=true` (exit codes reflect the lanes' real pass/fail — they must stay green).

## Scope

- .spec/e2e-policy/fulcrum-surface.json (MODIFY)
- packages/platform/tests/integration/sprint-03/mission-contract.test.ts (MODIFY — artifact write only)
- packages/platform/tests/integration/sprint-03/tier-reassay.test.ts (MODIFY — artifact write only)
- packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts (MODIFY — artifact write only)
- packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts (MODIFY — artifact write only)
- packages/platform/tests/integration/sprint-03/second-mission.test.ts (MODIFY — artifact write only)
- packages/platform/tests/integration/sprint-03/score-history.test.ts (MODIFY — artifact write only)
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/ (refreshed artifacts)

## Constraints

- NEVER weaken an assertion, delete a test, or change a lane's behavioral checks — this fix only ADDS artifact writes and EXTENDS the policy's OR lists.
- NEVER remove sprint-02 patterns from the policy.
- RED before GREEN: capture the run_flow --all output BEFORE the change (flows failing surface/artifact sub-gates is the RED), and after (GREEN).
- Real services only; no network disruption.

## DONE WHEN

- [ ] run_flow --all shows surface_ok=true and artifact_fresh=true for all six flows
- [ ] All six lanes still pass (exit_code=0)
- [ ] pnpm typecheck passes
- [ ] Commit lists only the scoped files
