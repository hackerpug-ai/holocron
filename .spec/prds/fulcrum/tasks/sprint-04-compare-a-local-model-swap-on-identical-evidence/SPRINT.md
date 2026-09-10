---
sprint: 4
sequence: 4
slug: compare-a-local-model-swap-on-identical-evidence
timeline: Phase 4
status: Planned
fidelity: committed
prd: .spec/prds/fulcrum/README.md
roadmap: .spec/prds/fulcrum/ROADMAP.md
planned_from_roadmap_sha: e448d47afc64fa9d1dee92456394a125f199d8a0ad487fa39a7651b70ea298ce
planned_from_source_sha: f0f28fff109d1fbf9ed5294410e03b252b19286f
source_kind: git-head
planned_at: 2026-09-07T16:30:22Z
planned_by: kb-sprint-tasks-plan v4.11
proposed_by: mastra-planner + devops-engineer
task_count: 9
points_total: 34
---

# Sprint 04: Compare a local model swap on identical evidence

**Status:** in_progress

## Overview

- Implement the dedicated Sprint 04 harness and reusable real CLI, isolated Postgres and exclusive router-lifecycle fixtures consumed by all later tasks.
- Implement the real pinned-pack capture producer and its CLI, PostgreSQL schema, runtime extraction and provider-provenance seams.
- Implement a database-only capture loader, pure ratio/comparability kernel and binding-measure CLI for subsequent domain metrics.
- Persist and expose actual model binding attribution for every committed Fulcrum cycle using the capture producer and a shared deterministic guard.
- Add an explicit ASSAY quote-check metric to the database-only binding measurement API and CLI.
- Add a pure CHALLENGE refuter gate-pass metric to the binding measurement API and real CLI.
- Wire real later question-driven retrieval/admission to immutable queue origins and add the later-disconfirm metric to the database-only measurement surface.
- Add an actual same-evidence Binding comparison to the existing daily brief and own its post-integration end-to-end journey proof.
- Implement the real config-only model-swap operator proof on the owned Sprint 04 lane, including same-evidence measurement and verified restoration after success and failure.

## Human Testing Gate

**Gate:** The generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md` surface contains a non-empty `Binding comparison` naming both resolved bindings and showing `ASSAY attempts: 20 or more`, `CHALLENGE attempts: 10 or more`, quote-check pass rate, refuting-claim gate-pass rate, later admitted-disconfirm rate, and the literal state `insufficient_n` whenever a required denominator is not met.

**Entrypoint:** generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md`

**Before:** Today, `holo fulcrum:brief <mission-id>` renders Movers, Seed pool, Discovery wildcard, Nominations, Retired this cycle, and Loop health, plus optional Reconsider, but it does not render a `Binding comparison` section or any side-by-side binding totals.

**Demonstrates:** UC-LIS-03

## Human Test Deliverable

<!-- TESTING-GATE-START -->
- [ ] 1. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` — passes only when the measurement helper reports `inference_calls=0` and the static audit finds no `generateText`, fleet role, or `judge` usage. `exercises: FUL-PLAT-025`
- [ ] 2. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` — passes when each committed cycle row names the resolved binding that produced it. `exercises: FUL-PLAT-026`
- [ ] 3. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR` — passes on a held-out pack with at least 5 sources and 20 attempts, or returns `insufficient_n` below the floor. `exercises: FUL-PLAT-022`
- [ ] 4. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR` — passes on 10 or more refuter attempts, or returns `insufficient_n` below the floor. `exercises: FUL-PLAT-023`
- [ ] 5. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM` — passes when the later admitted disconfirm is tied back to the queued kill-question. `exercises: FUL-PLAT-024`
- [ ] 6. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-binding-comparison.test.ts -t FLOW-FULCRUM-BINDING-COMPARISON-SIDE-BY-SIDE` — passes when the brief shows `Binding comparison` with both resolved bindings, `ASSAY attempts: 20 or more`, `CHALLENGE attempts: 10 or more`, and `insufficient_n` wherever a floor is missed. `exercises: FUL-PLAT-027`
- [ ] 7. Run the real proof lane with `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`; the required observations are identical source-pack digest across A/B, changed resolved binding after rebind, and restored identity after rollback. `exercises: FUL-INFRA-013`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Points | Wave | Status |
|---|---|---|---|---|---|
| FUL-INFRA-012 | Build isolated real-service fixtures and the Sprint 04 harness lane | devops-engineer | 5 | A | ⬜ Pending |
| FUL-PLAT-028 | Capture a version-pinned held-out pack, emitted attempts, and digests | mastra-implementer | 5 | B | ✅ Completed |
| FUL-PLAT-025 | Measure a pinned binding pack without model calls | mastra-implementer | 2 | C | ✅ Completed |
| FUL-PLAT-026 | Record resolved binding attribution on every cycle | mastra-implementer | 3 | D | ✅ Completed |
| FUL-PLAT-022 | Compute ASSAY quote-check measurements with source and attempt floors | mastra-implementer | 3 | E | ⬜ Pending |
| FUL-PLAT-023 | Compute CHALLENGE refuting-claim measurements with the denominator floor | mastra-implementer | 3 | F | ⬜ Pending |
| FUL-PLAT-024 | Preserve queued kill-question attribution into the later admitted disconfirm metric | mastra-implementer | 3 | G | ⬜ Pending |
| FUL-PLAT-027 | Render the binding comparison section in the daily brief | mastra-implementer | 5 | H | ⬜ Pending |
| FUL-INFRA-013 | Measure the router-config-only role swap on the owned Sprint 04 lane and restore the prior binding | devops-engineer | 5 | I | ⬜ Pending |

**Waves:** A(1) → B(1) → C(1) → D(1) → E(1) → F(1) → G(1) → H(1) → I(1)

**Sizing:** 9 tasks · 34 points; original provisional band: approximately 6 items and 21–34 points.

**Dark tasks:** 10/34 points (29.4%).
- FUL-INFRA-012: This is prerequisite harness work with no visible proof surface yet; it exists to make the later real-service role-swap proof runnable.
- FUL-PLAT-028: Capturing a version-pinned held-out pack, the attempt counts, and the source-diff detector is not user-visible, but it is required before any measured comparison can be trusted.

## Source Coverage

- `04-uc-lis.md`: UC-LIS-03
- `09-technical-requirements/00-architecture-decisions.md`: model swap oracle
- `09-technical-requirements/06-external-dependencies.md`
- `09-technical-requirements/07-technical-risks.md`: model drift and curation
- `09-technical-requirements/08-capability-chains.md`: CAP-INFER-01, CAP-EVIDENCE-01, CAP-PUBLISH-01
- `10-e2e-testing-criteria.md`: T-LIS-009 through T-LIS-014, T-LIS-028

## Capability Coverage

| Task | Touches | Provides | Consumes | Boundary contract |
|---|---|---|---|---|
| FUL-INFRA-012 | CAP-INFER-01 | dedicated Sprint 04 Vitest lane, createFulcrumTestContext, worktree-bound runHolo, real isolated PostgreSQL lifecycle, withExclusiveRouterBinding, fresh read-only fleet/config probes | vitest.config.ts, vitest.workspace.ts, packages/platform/src/cli/holo.ts, packages/platform/src/cli/commands/fulcrum-substrate-check.ts, packages/platform/deploy/fleet/omlx-bind.sh | [9 contract clauses](./FUL-INFRA-012-build-isolated-real-service-fixtures-and-the-sprint-04-harness-lane.md#capability-coverage) |
| FUL-PLAT-028 | CAP-INFER-01, CAP-EVIDENCE-01 | BindingCaptureV1 PostgreSQL producer, actual emitted attempts and rejection outcomes, pinned pack CLI, response-backed ResolvedBindingV1, durable kill-question origin IDs | existing sources fetch artifacts, runMissionTemplate evidence-research runtime, runFleetModelCall telemetry, Fulcrum deterministic quote/admission gates | [12 contract clauses](./FUL-PLAT-028-capture-a-version-pinned-held-out-pack-emitted-attempts-and-digests.md#capability-coverage) |
| FUL-PLAT-025 | CAP-INFER-01, CAP-EVIDENCE-01 | loadBindingMeasurementInput, ratioFromCounts, assertComparableBindings, database-only binding-measure CLI | BindingCaptureV1 and immutable PostgreSQL rows from FUL-PLAT-028 | [12 contract clauses](./FUL-PLAT-025-measure-a-pinned-binding-pack-without-model-calls.md#capability-coverage) |
| FUL-PLAT-026 | CAP-INFER-01, CAP-EVIDENCE-01 | loadCycleBindingAttribution, immutable per-cycle binding snapshots, header-derived ASSAY/CHALLENGE distinctness guard, binding-attribution CLI | BindingInvocationV1 and BindingCaptureV1, actual mission run/stage transaction context, pure capture integrity validation | [12 contract clauses](./FUL-PLAT-026-record-resolved-binding-attribution-on-every-cycle.md#capability-coverage) |
| FUL-PLAT-022 | CAP-INFER-01, CAP-EVIDENCE-01 | measureAssayQuoteChecks, BindingMeasurement.assay | BindingCaptureV1 actual ASSAY attempt rows, ratioFromCounts, immutable normalized source bytes | [11 contract clauses](./FUL-PLAT-022-compute-assay-quote-check-measurements-with-source-and-attempt-floors.md#capability-coverage) |
| FUL-PLAT-023 | CAP-INFER-01, CAP-EVIDENCE-01 | measureChallengeRefuters, BindingMeasurement.challenge | actual CHALLENGE emitted attempt and gate outcome records, ratioFromCounts, BindingMeasurement raw input and binding identity | [11 contract clauses](./FUL-PLAT-023-compute-challenge-refuting-claim-measurements-with-the-denominator-floor.md#capability-coverage) |
| FUL-PLAT-024 | CAP-INFER-01, CAP-EVIDENCE-01 | measureLaterDisconfirm, BindingMeasurement.laterDisconfirm, immutable question-to-later-admitted-refute events, binding-capture --question follow-up entrypoint | actual 028 queuedQuestions with origin IDs, existing cadence attribution/admission service, actual later capture attempt and cycle binding snapshots, ratioFromCounts | [14 contract clauses](./FUL-PLAT-024-preserve-queued-kill-question-attribution-into-the-later-admitted-disconfirm-metric.md#capability-coverage) |
| FUL-PLAT-027 | CAP-INFER-01, CAP-EVIDENCE-01, CAP-PUBLISH-01 | Binding comparison daily brief section, loadBindingComparison, post-integration FLOW-FULCRUM-BINDING-COMPARISON-SIDE-BY-SIDE owner | real A/B BindingMeasurement results, asOf/outcomeDigest later evidence snapshots, existing brief publishDocumentForRun path, 012 real A/B fixture | [27 contract clauses](./FUL-PLAT-027-render-the-binding-comparison-section-in-the-daily-brief.md#capability-coverage) |
| FUL-INFRA-013 | CAP-INFER-01 | config-only actual A/B/A operator evidence, finally restoration after real product failure, historical binding preservation across actual rebind | withExclusiveRouterBinding, real capture/measurement/attribution/brief CLI surfaces | [23 contract clauses](./FUL-INFRA-013-measure-the-router-config-only-role-swap-on-the-owned-sprint-04-lane-and-restore-the-prior-binding.md#capability-coverage) |

## Dependencies

- Dependent on: Sprint 03
- Blocks: Sprint 05

## Planning evidence

- Current-source baseline: `f0f28fff109d1fbf9ed5294410e03b252b19286f`.
- Read-only readiness probe: `./bin/holo fulcrum:substrate-check --json` passed for two real fleet nodes.
- Read-only Postgres query reached `holocron_nonprod`; no runtime model-swap proof was executed during planning.
- Human flows are locked in `human-flows.json`; implementation and integration must supply the required runtime proof.

## Task Detail Files

Generated by `/kb-sprint-tasks-plan` on 2026-09-07T16:30:22Z

- [FUL-INFRA-012: Build isolated real-service fixtures and the Sprint 04 harness lane](./FUL-INFRA-012-build-isolated-real-service-fixtures-and-the-sprint-04-harness-lane.md)
- [FUL-PLAT-028: Capture a version-pinned held-out pack, emitted attempts, and digests](./FUL-PLAT-028-capture-a-version-pinned-held-out-pack-emitted-attempts-and-digests.md)
- [FUL-PLAT-025: Measure a pinned binding pack without model calls](./FUL-PLAT-025-measure-a-pinned-binding-pack-without-model-calls.md)
- [FUL-PLAT-026: Record resolved binding attribution on every cycle](./FUL-PLAT-026-record-resolved-binding-attribution-on-every-cycle.md)
- [FUL-PLAT-022: Compute ASSAY quote-check measurements with source and attempt floors](./FUL-PLAT-022-compute-assay-quote-check-measurements-with-source-and-attempt-floors.md)
- [FUL-PLAT-023: Compute CHALLENGE refuting-claim measurements with the denominator floor](./FUL-PLAT-023-compute-challenge-refuting-claim-measurements-with-the-denominator-floor.md)
- [FUL-PLAT-024: Preserve queued kill-question attribution into the later admitted disconfirm metric](./FUL-PLAT-024-preserve-queued-kill-question-attribution-into-the-later-admitted-disconfirm-metric.md)
- [FUL-PLAT-027: Render the binding comparison section in the daily brief](./FUL-PLAT-027-render-the-binding-comparison-section-in-the-daily-brief.md)
- [FUL-INFRA-013: Measure the router-config-only role swap on the owned Sprint 04 lane and restore the prior binding](./FUL-INFRA-013-measure-the-router-config-only-role-swap-on-the-owned-sprint-04-lane-and-restore-the-prior-binding.md)

## Automated Functional Coverage

| Flow ID | Kind | Gate step(s) | Owner task/AC | Test file/function | Replay |
|---|---|---|---|---|---|
| FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR | edge | 3 | FUL-PLAT-022/AC-1 | `tests/sprint-04/fulcrum-assay-floor.test.ts` :: `FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR` | task |
| FLOW-FULCRUM-BINDING-COMPARISON-SIDE-BY-SIDE | journey | 6 | FUL-PLAT-027 | `tests/sprint-04/fulcrum-binding-comparison.test.ts` :: `FLOW-FULCRUM-BINDING-COMPARISON-SIDE-BY-SIDE` | post-integration |
| FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR | edge | 4 | FUL-PLAT-023/AC-1 | `tests/sprint-04/fulcrum-challenge-floor.test.ts` :: `FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR` | task |
| FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION | core | 2 | FUL-PLAT-026/AC-1 | `tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts` :: `FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` | task |
| FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM | edge | 5 | FUL-PLAT-024/AC-1 | `tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts` :: `FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM` | task |
| FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL | edge | 1 | FUL-PLAT-025/AC-1 | `tests/sprint-04/fulcrum-measurement-no-model-call.test.ts` :: `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` | task |
| FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING | core | 7 | FUL-INFRA-013/AC-1 | `tests/sprint-04/role-swap.test.ts` :: `FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING` | task |
