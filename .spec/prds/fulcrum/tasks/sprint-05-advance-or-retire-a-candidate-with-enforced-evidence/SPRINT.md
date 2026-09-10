---
sprint: 5
sequence: 5
slug: advance-or-retire-a-candidate-with-enforced-evidence
timeline: Phase 5
status: Planned
fidelity: committed
prd: .spec/prds/fulcrum/README.md
roadmap: .spec/prds/fulcrum/ROADMAP.md
planned_from_roadmap_sha: 4b6e6b5d781c6ee382d5a7b00fa5f4b356989669500243920f58a90d149497f1
planned_from_source_sha: 49c389dfeb562b25397efd3e12b1e2311ae03e07
source_kind: git-head
planned_at: 2026-09-09T21:07:18Z
planned_by: kb-sprint-tasks-plan v4.11
proposed_by: mastra-planner + devops-engineer
---

# Sprint 05: Advance or retire a candidate with enforced evidence

**Status:** Planned

## Overview

- Stand up the Sprint 05 verdict lane: isolated-Postgres operator-journey fixtures, live-service boot, and the verdict/probe surface policy.
- Ship the `holo fulcrum verdict` CLI journey over the inherited verdicts API.
- Apply candidate-stage transitions and the verdict touches row inside the verdict transaction.
- Surface the uncited-kill rejection journey end to end.
- Record every verdict as a fit-vs-validity calibration signal.
- Write and render the kill retirement closeout with preserved ledger lineage.
- Prove the boost verdict moves selection (boost→selector handoff).
- Enforce WIP=1 on candidate active build in the verdict path.
- Record reality probes and gate advance→validated on a probes row.

## Human Testing Gate

**Gate:** Using `holo fulcrum verdict <runId> <kill|advance|redirect|boost>` across candidates with and without cited claims, persisted probes, and an existing active build returns the literal accepted or rejection status required by each transition, preserves WIP=1, and produces a non-empty retirement closeout for an accepted kill.

**Entrypoint:** holo fulcrum verdict <runId> <kill|advance|redirect|boost>

**Before:** Observed 2026-09-09: `./bin/holo` usage lists only colon-form fulcrum verbs (fulcrum:brief, fulcrum:ack-brief, fulcrum:select, ...) plus the goal-runner `fulcrum <goal>`; there is no `fulcrum verdict` and no `fulcrum probe` subcommand — the `case 'fulcrum'` dispatch in packages/platform/src/cli/holo.ts treats the first positional as a mission goal, so the bare space-form gate entrypoint would launch an evidence-research run, not a verdict. The inherited POST /api/missions/:id/verdicts exists (appendMissionVerdictFromHttp) with transaction and rejection-replay primitives, and migration 0025's trigger enforces uncited-kill (UNCITED_KILL_REJECTED, citation must be a current beliefs row), a run-level WIP-one partial index, and advance→validated gated on a committed research.plan@1 stage run — NOT a probes row. But the verdict route writes no touches row, nothing anywhere transitions candidates.stage, POST /api/missions/:id/probes does not exist, and the sprint-02 selector's boost input (touches WHERE touch_type='verdict' AND source='boost') is never written by any code path.

**Demonstrates:** UC-GATE-03

## Human Test Deliverable

<!-- TESTING-GATE-START -->
- [ ] 1. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE` — expect exit code 0; passes only when all four verdicts (kill, advance, redirect, boost) issued through the real `./bin/holo fulcrum verdict <runId> <kind>` return the literal accepted status, each persists a real mission_verdicts row plus mission_events row plus a touches row with touch_type='verdict', and each applies its candidate stage transition on real Postgres. exercises: FUL-PLAT-029, FUL-PLAT-030 `exercises: FUL-INFRA-014, FUL-PLAT-029, FUL-PLAT-030`
- [ ] 2. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED` — expect exit code 0; passes only when a kill without `--cite` through the real CLI prints the literal rejection UNCITED_KILL_REJECTED, exits nonzero, writes no mission_verdicts row (only the rejection audit row), and leaves the candidate stage and ledger rows unchanged. exercises: FUL-PLAT-029, FUL-PLAT-032 `exercises: FUL-INFRA-014, FUL-PLAT-029, FUL-PLAT-032`
- [ ] 3. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED` — expect exit code 0; passes only when, with one candidate already in active build, advancing a second candidate prints the literal rejection WIP_ONE_EXCEEDED with no state change, and exactly one candidate remains in active build. exercises: FUL-PLAT-033 `exercises: FUL-INFRA-014, FUL-PLAT-033`
- [ ] 4. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION` — expect exit code 0; passes only when advance→validated without a probes row prints the literal rejection PROBE_REQUIRED_FOR_VALIDATED, and after the real `./bin/holo fulcrum probe <candidateId> --kind smoke_test --result <text>` records a probes row the same verdict is accepted. exercises: FUL-PLAT-034 `exercises: FUL-INFRA-014, FUL-PLAT-034`
- [ ] 5. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED` — expect exit code 0; passes only when every accepted verdict records its calibration kind (fit or validity) in mission_verdicts.payload_json and the verdict touches row, and the CLI output names the kind so fit and validity are distinguishable. exercises: FUL-PLAT-031 `exercises: FUL-INFRA-014, FUL-PLAT-031`
- [ ] 6. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-kill-retirement-closeout.test.ts -t FLOW-FULCRUM-KILL-RETIREMENT-CLOSEOUT` — expect exit code 0; passes only when an accepted cited kill retires the candidate, leaves every pre-existing belief_scores/claims/relations row byte-identical, sets candidates.closeout_claim_id to a real disconfirming claim, and renders a non-empty queryable closeout. exercises: FUL-PLAT-030, FUL-PLAT-032, FUL-PLAT-035 `exercises: FUL-INFRA-014, FUL-PLAT-030, FUL-PLAT-032, FUL-PLAT-035`
- [ ] 7. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-boost-selection-effect.test.ts -t FLOW-FULCRUM-BOOST-SELECTION-EFFECT` — expect exit code 0; passes only when a real `./bin/holo fulcrum verdict <runId> boost` writes the boost touches row and the real `holo fulcrum:select` then picks the boosted candidate ahead of a higher-baseline rival, with the persisted selection payload showing a nonzero boost contribution and zero model calls. exercises: FUL-PLAT-030, FUL-PLAT-036 `exercises: FUL-INFRA-014, FUL-PLAT-030, FUL-PLAT-036`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Points | Wave | Status |
|---|---|---|---|---|---|
| FUL-INFRA-014 | Stand up the Sprint 05 verdict lane: isolated-Postgres operator-journey fixtures, live-service boot, and the verdict/probe surface policy | devops-engineer | 5 | A | ⬜ Pending |
| FUL-PLAT-029 | Ship the `holo fulcrum verdict` CLI journey over the inherited verdicts API | mastra-implementer | 5 | B | ⬜ Pending |
| FUL-PLAT-030 | Apply candidate-stage transitions and the verdict touches row inside the verdict transaction | mastra-implementer | 5 | C | ⬜ Pending |
| FUL-PLAT-032 | Surface the uncited-kill rejection journey end to end | mastra-implementer | 3 | C | ⬜ Pending |
| FUL-PLAT-031 | Record every verdict as a fit-vs-validity calibration signal | mastra-implementer | 3 | D | ⬜ Pending |
| FUL-PLAT-035 | Write and render the kill retirement closeout with preserved ledger lineage | mastra-implementer | 5 | D | ⬜ Pending |
| FUL-PLAT-036 | Prove the boost verdict moves selection (boost→selector handoff) | mastra-implementer | 3 | D | ⬜ Pending |
| FUL-PLAT-033 | Enforce WIP=1 on candidate active build in the verdict path | mastra-implementer | 3 | E | ⬜ Pending |
| FUL-PLAT-034 | Record reality probes and gate advance→validated on a probes row | mastra-implementer | 5 | F | ⬜ Pending |

**Waves:** A(1) → B(1) → C(2) → D(3) → E(1) → F(1)

**Sizing:** 9 tasks · 37 points; original provisional band: approximately 7 items and 21–34 points (3 points over the high bound, recorded honestly at the [1.8.4] commit gate).

**Dark tasks:** 5/37 points (13.5%).
- FUL-INFRA-014: Prerequisite lane/fixtures/policy work with no stranger-verbatim product surface of its own — every sprint-05 flow replay (gate steps 1–7) executes inside this lane, and the product tasks own the visible accepted/rejected outcomes those steps assert; mirroring sprint-04's FUL-INFRA-012, which was dark for the same reason at 5 pts.

## Source Coverage

- `03-functional-groups.md`: Missions and Human Gate
- `07-uc-gate.md`: UC-GATE-03
- `09-technical-requirements/03-data-schema.md`
- `09-technical-requirements/04-api-design.md`
- `09-technical-requirements/08-capability-chains.md`: CAP-GATE-01
- `09-technical-requirements/09-e2e-testing.md`
- `10-e2e-testing-criteria.md`: T-GATE-007 through T-GATE-012
- `10-e2e-testing-criteria.md`: T-CYC-009

## Capability Coverage

- CAP-GATE-01: The legal verdict and probe CLIs reach the inherited live API and Postgres transaction, issue all four verdicts, reject invalid transitions, require cited kill and probe-before-validation, enforce WIP=1, distinguish fit from validity, apply boost to selection, and preserve ledger lineage in retirement closeout.

## Dependencies

- Dependent on: Sprint 04
- Blocks: None

## Planning evidence

- Current-source baseline: `49c389dfeb562b25397efd3e12b1e2311ae03e07`.
- RED observed live 2026-09-09 by both lenses: `fulcrum:verdict` and `fulcrum:probe` exit 2 `unknown command`; the bare space-form entrypoint mis-routes into the `case 'fulcrum'` goal-runner.
- Fusion: one concur-or-amend round — both lenses concur FUL-PLAT-036 owns the boost journey, FUL-INFRA-015 dropped, standalone per-sprint lane config preserves the verified Sprint 04 lane.
- Human flows are locked in `human-flows.json`; implementation and integration must supply the required runtime proof.

## Task Detail Files

Generated by `/kb-sprint-tasks-plan` on 2026-09-10T01:22:04Z

- [FUL-INFRA-014-stand-up-the-sprint-05-verdict-lane-isolated-postgres-operator-journey-fixtures-live-service-boot-and-the-verdict-probe-surface-policy](./FUL-INFRA-014-stand-up-the-sprint-05-verdict-lane-isolated-postgres-operator-journey-fixtures-live-service-boot-and-the-verdict-probe-surface-policy.md)
- [FUL-PLAT-029-ship-the-holo-fulcrum-verdict-cli-journey-over-the-inherited-verdicts-api](./FUL-PLAT-029-ship-the-holo-fulcrum-verdict-cli-journey-over-the-inherited-verdicts-api.md)
- [FUL-PLAT-030-apply-candidate-stage-transitions-and-the-verdict-touches-row-inside-the-verdict-transaction](./FUL-PLAT-030-apply-candidate-stage-transitions-and-the-verdict-touches-row-inside-the-verdict-transaction.md)
- [FUL-PLAT-031-record-every-verdict-as-a-fit-vs-validity-calibration-signal](./FUL-PLAT-031-record-every-verdict-as-a-fit-vs-validity-calibration-signal.md)
- [FUL-PLAT-032-surface-the-uncited-kill-rejection-journey-end-to-end](./FUL-PLAT-032-surface-the-uncited-kill-rejection-journey-end-to-end.md)
- [FUL-PLAT-033-enforce-wip-1-on-candidate-active-build-in-the-verdict-path](./FUL-PLAT-033-enforce-wip-1-on-candidate-active-build-in-the-verdict-path.md)
- [FUL-PLAT-034-record-reality-probes-and-gate-advance-validated-on-a-probes-row](./FUL-PLAT-034-record-reality-probes-and-gate-advance-validated-on-a-probes-row.md)
- [FUL-PLAT-035-write-and-render-the-kill-retirement-closeout-with-preserved-ledger-lineage](./FUL-PLAT-035-write-and-render-the-kill-retirement-closeout-with-preserved-ledger-lineage.md)
- [FUL-PLAT-036-prove-the-boost-verdict-moves-selection-boost-to-selector-handoff](./FUL-PLAT-036-prove-the-boost-verdict-moves-selection-boost-to-selector-handoff.md)

## Automated Functional Coverage

| Flow ID | Kind | Gate step(s) | Owner task/AC | Test file/function | Replay |
|---|---|---|---|---|---|
| FLOW-FULCRUM-VERDICT-STAGE-MACHINE | core | 1 | FUL-PLAT-030/AC-1 | tests/sprint-05/fulcrum-verdict-stage-machine.test.ts :: FLOW-FULCRUM-VERDICT-STAGE-MACHINE | task |
| FLOW-FULCRUM-UNCITED-KILL-REJECTED | edge | 2 | FUL-PLAT-032/AC-1 | tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts :: FLOW-FULCRUM-UNCITED-KILL-REJECTED | task |
| FLOW-FULCRUM-WIP-ONE-ENFORCED | edge | 3 | FUL-PLAT-033/AC-1 | tests/sprint-05/fulcrum-wip-one-enforced.test.ts :: FLOW-FULCRUM-WIP-ONE-ENFORCED | task |
| FLOW-FULCRUM-PROBE-GATED-VALIDATION | edge | 4 | FUL-PLAT-034/AC-1 | tests/sprint-05/fulcrum-probe-gated-validation.test.ts :: FLOW-FULCRUM-PROBE-GATED-VALIDATION | task |
| FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED | core | 5 | FUL-PLAT-031/AC-1 | tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts :: FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED | task |
| FLOW-FULCRUM-KILL-RETIREMENT-CLOSEOUT | journey | 6 | FUL-PLAT-035 (post-integration) | tests/sprint-05/fulcrum-kill-retirement-closeout.test.ts :: FLOW-FULCRUM-KILL-RETIREMENT-CLOSEOUT | post-integration |
| FLOW-FULCRUM-BOOST-SELECTION-EFFECT | journey | 7 | FUL-PLAT-036 (post-integration) | tests/sprint-05/fulcrum-boost-selection-effect.test.ts :: FLOW-FULCRUM-BOOST-SELECTION-EFFECT | post-integration |
