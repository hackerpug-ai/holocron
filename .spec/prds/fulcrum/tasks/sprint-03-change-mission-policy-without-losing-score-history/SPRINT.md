---
sprint: 3
sequence: 3
slug: change-mission-policy-without-losing-score-history
timeline: Phase 3
status: Completed
fidelity: committed
prd: .spec/prds/fulcrum/README.md
roadmap: .spec/prds/fulcrum/ROADMAP.md
planned_from_roadmap_sha: 81ab6917b841c4b2715d3be678e1082c6c1f349e69166c92aca2116ffcb98694
planned_from_source_sha: 10e2f7f0f3d62ada7642c7a902cfa9bf76781ab9
source_kind: git-head
planned_at: 2026-09-06T20:58:02Z
planned_by: kb-sprint-tasks-plan v4.8
proposed_by: mastra-planner + devops-engineer
task_count: 7
points_total: 28
---

# Sprint 03: Change mission policy without losing score history

**Status:** completed (integration landed at a6350113; goal-state blocked on one e2e red-proof miss — see .tmp/sprint-goal-state.json)
**Sprint branch:** sprint/sprint-03-change-mission-policy-without-losing-score-history — .kb-run-sprint/worktrees/sprint-03-change-mission-policy-without-losing-score-history/_base
**Sequence:** 3
**Timeline:** Phase 3
**Fidelity:** committed
**Proposed by:** mastra-planner + devops-engineer

## Overview

Sprint 03 makes the mission fitness contract operator-editable and versioned, and proves that policy changes never destroy score history.

The seven-task slice owns the transactional contract compile service (mission folder to versioned template + weight/tier rows), the belief_scores contract-version stamp (migration 0045), the single-domain tier-add and deterministic re-assay paths, the zero-inference bulk rescore with its reconsider set, the dossier score-history and brief Reconsider rendering, the four-command CLI surface with data-driven active-mission resolution, and the devops-owned verification substrate: a red-first sprint-03 lane, count-fixing fixture missions (sleep-discipline v1→v2→v3 and zone2-training), the second-mission engine-diff gate script, and live migration-safety plus restart-continuity evidence.

The spec was fused from two specialist promotions through a concur-or-amend fusion; both lenses concurred on the final surface, and all write paths are verified against HEAD.

## Where this code lives

All production work stays in `packages/platform`, where Fulcrum runs in process with Mastra, Hono, and Postgres. Commands run from the monorepo root through the existing `./bin/holo` CLI. No task may add a separate Fulcrum package, write to `.spec/prd/` (singular), or use network disruption as a test technique; the only service action in the sprint is one local `launchctl kickstart -k` restart of holocron-mastra.

## Human Testing Gate

**Gate:** Running `holo fulcrum '<goal>'` for a mission whose versioned contract adds a previously missing domain tier returns `status=committed` and a non-empty `dossier_path`, and the generated dossier shows the formerly provisional evidence admitted under non-empty `Contract version`, `Domain tier version`, and `Weight version` values while preserving non-empty `Prior score` and `Current score` entries.

**Entrypoint:** holo fulcrum '<goal>'

**Before (RED at sprint start):** At HEAD 10e2f7f0 the versioned substrate exists (weight/tier version tables and belief_scores), but the CLI exposes only select/brief/ack-brief/authorable-check/substrate-check plus the `holo fulcrum '<goal>'` alias hardcoded to the inherited evidence-research template, and belief_scores carries no contract stamp — an operator cannot author or edit a mission fitness contract, publish a domain tier, re-assay unclassified evidence, or rescore without engine code changes.

**Demonstrates:** UC-LED-01, UC-LED-06, UC-GATE-01

## Human Test Deliverable

<!-- TESTING-GATE-START -->
- [ ] 1. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1` — expected: stdout contains `mission=sleep-discipline contract_version=1 weight_version=1 domain_tier_version=1` `exercises: FUL-PLAT-017, FUL-PLAT-021`
- [ ] 2. Run `./bin/holo fulcrum 'Test whether consistent sleep windows lower next-day cortisol'` — expected: stdout contains `status=committed` and a non-empty `dossier_path=` value `exercises: FUL-PLAT-017, FUL-PLAT-021`
- [ ] 3. Open the dossier at the `dossier_path` printed in step 2 — expected: contains `Admission: provisional` for the `plos.org` evidence item `exercises: FUL-PLAT-020`
- [ ] 4. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v2` (identical to v1 except the domain-tier ladder adds a tier for `plos.org`) — expected: stdout contains `contract_version=2 weight_version=1 domain_tier_version=2` `exercises: FUL-PLAT-017, FUL-PLAT-018, FUL-PLAT-021`
- [ ] 5. Run `./bin/holo fulcrum:reassay sleep-discipline` — expected: stdout contains `reassayed=1 admitted=1` `exercises: FUL-PLAT-018, FUL-PLAT-021`
- [ ] 6. Run `./bin/holo fulcrum 'Test whether consistent sleep windows lower next-day cortisol'` again — expected: stdout contains `status=committed` and a new non-empty `dossier_path=` value `exercises: FUL-PLAT-017, FUL-PLAT-021`
- [ ] 7. Open the new dossier at the `dossier_path` printed in step 6 — expected: contains `Admission: admitted` for the formerly provisional `plos.org` evidence, plus `Contract version: 2`, `Domain tier version: 2`, and `Weight version: 1`, each with a non-empty value `exercises: FUL-PLAT-017, FUL-PLAT-020`
- [ ] 8. Read the score-history block of the same dossier — expected: `Prior score:` and `Current score:` are both present, each followed by a non-empty value `exercises: FUL-PLAT-019, FUL-PLAT-020`
- [ ] 9. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v3` (identical to v2 except one evidence-component weight changes) — expected: stdout contains `contract_version=3 weight_version=2 domain_tier_version=2` `exercises: FUL-PLAT-017, FUL-PLAT-021`
- [ ] 10. Run `./bin/holo fulcrum:rescore sleep-discipline` — expected: stdout contains `rescored=1 inference_calls=0` `exercises: FUL-PLAT-019, FUL-PLAT-021`
- [ ] 11. Run `./bin/holo fulcrum:brief sleep-discipline` — expected: stdout contains `brief written: .holocron/fulcrum/briefs/` `exercises: FUL-PLAT-020, FUL-PLAT-021`
- [ ] 12. Open the newest file under `.holocron/fulcrum/briefs/` — expected: contains a `Reconsider` entry naming candidate `sleep-window-cortisol-01` `exercises: FUL-PLAT-020`
- [ ] 13. With `DATABASE_URL` loaded for holocron_nonprod from `.env` (`set -a; source .env; set +a`), run `psql "$DATABASE_URL" -tAc 'select (select count(*) from belief_scores) = (select count(*) from belief_scores where contract_version is not null);'` — expected: prints `t` (every historical row backfilled and stamped, none dropped) `exercises: FUL-PLAT-017, FUL-INFRA-011`
- [ ] 14. Run `./bin/fulcrum-second-mission-gate.sh` — expected: prints `T-GATE-003: PASS engine_diff_files=0 missions_committed=2` `exercises: FUL-INFRA-010, FUL-PLAT-017, FUL-PLAT-021`
- [ ] 15. Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t "FLOW-FULCRUM-CONTRACT-EDIT-RESCORE"` — expected: exit code 0 `exercises: FUL-INFRA-010, FUL-PLAT-019`
- [ ] 16. Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t "FLOW-FULCRUM-TIER-ADD-REASSAY"` — expected: exit code 0 `exercises: FUL-INFRA-010, FUL-PLAT-018`
- [ ] 17. Run `launchctl kickstart -k gui/$(id -u)/holocron-mastra` — expected: exit code 0 (local service restart only; no network or ssh degradation anywhere in this sprint) `exercises: FUL-INFRA-011`
- [ ] 18. Run `./bin/holo fulcrum:brief sleep-discipline` after the restart — expected: a fresh brief is written (newest mtime under `.holocron/fulcrum/briefs/`) and contains `Movers`, proving the platform and `fulcrum:cycle` lease substrate survived migration + restart with history intact `exercises: FUL-INFRA-011, FUL-PLAT-021`
<!-- TESTING-GATE-END -->

**Dark tasks:** None. Every task is exercised by at least one stranger-verbatim product step.

## Tasks

| ID | Title | Agent | Points | Wave | Status |
|----|-------|-------|--------|------|--------|
| FUL-PLAT-017 | Versioned fitness-contract compile service + belief_scores contract stamp (migration 0045) | mastra-implementer | 5 | A | ⬜ Pending |
| FUL-PLAT-018 | Tier publish + re-assay: unclassified evidence becomes gradeable | mastra-implementer | 5 | B | ⬜ Pending |
| FUL-PLAT-019 | Zero-inference rescore + leader-comparison reconsider set | mastra-implementer | 5 | B | ⬜ Pending |
| FUL-PLAT-020 | Dossier score-history block + brief Reconsider section | mastra-implementer | 3 | C | ⬜ Pending |
| FUL-PLAT-021 | Sprint-03 CLI surface + active-mission resolution for `holo fulcrum` | mastra-implementer | 3 | C | ⬜ Pending |
| FUL-INFRA-010 | Sprint-03 integration lane, fixtures, second-mission human-gate runner, evidence pipeline | devops-engineer | 5 | D | ⬜ Pending |
| FUL-INFRA-011 | Migration 0045 live-apply safety + host service continuity verification | devops-engineer | 2 | D | ⬜ Pending |

**Total:** 7 tasks · 28 points

### Dependency waves

- Wave A: FUL-PLAT-017
- Wave B: FUL-PLAT-018 and FUL-PLAT-019 in parallel after FUL-PLAT-017
- Wave C: FUL-PLAT-020 and FUL-PLAT-021 in parallel after the engine services (020 after 017+019; 021 after 017+018+019)
- Wave D: FUL-INFRA-010 and FUL-INFRA-011 in parallel after the CLI surface (010 after 021; 011 after 017+021)

## Capability Coverage

- **CAP-COMMIT-01:** A mission compiles from its versioned contract folder, a second mission instantiates purely from data with an empty engine diff, and `holo fulcrum '<goal>'` resolves the last-applied mission with an evidence-research fallback.
- **CAP-EVIDENCE-01:** Adding a domain tier makes previously unclassified evidence gradeable on re-assay, and contract, tier, weight, component, and score versions append without mutating history.
- **CAP-PUBLISH-01:** The regenerated dossier presents prior and current score history with version stamps, and the brief surfaces a non-empty reconsideration item when a retired candidate now outranks its leader.

## Source Coverage

- `03-functional-groups.md`: Evidence Ledger and Gate, Missions and Human Gate
- `06-uc-led.md`: UC-LED-01, UC-LED-06
- `07-uc-gate.md`: UC-GATE-01
- `09-technical-requirements/03-data-schema.md`
- `09-technical-requirements/04-api-design.md`
- `09-technical-requirements/08-capability-chains.md`: CAP-EVIDENCE-01, CAP-COMMIT-01, CAP-PUBLISH-01
- `10-e2e-testing-criteria.md`: T-LED-001 through T-LED-005, T-LED-023 through T-LED-026; T-GATE-001 through T-GATE-004

## Blocks

- Blocks: Sprint 04, Sprint 05
- Dependent on: Sprint 02

## Task Detail Files

Generated by `/kb-sprint-tasks-plan` on 2026-09-06T20:58:02Z. The committed slice was fused from two specialist promotions (mastra-planner 8-step/27-pt; devops-engineer 17-step/28-pt) via a concur-or-amend fusion; mastra FUL-PLAT-022/023 collapsed into FUL-PLAT-020 and FUL-INFRA-010 to avoid double-owned write paths.

- FUL-PLAT-017-versioned-fitness-contract-compile-service-belief-scores-contract-stamp-migration-0045.md
- FUL-PLAT-018-tier-publish-re-assay-unclassified-evidence-becomes-gradeable.md
- FUL-PLAT-019-zero-inference-rescore-leader-comparison-reconsider-set.md
- FUL-PLAT-020-dossier-score-history-block-brief-reconsider-section.md
- FUL-PLAT-021-sprint-03-cli-surface-active-mission-resolution-for-holo-fulcrum.md
- FUL-INFRA-010-sprint-03-integration-lane-fixtures-second-mission-human-gate-runner-evidence-pipeline.md
- FUL-INFRA-011-migration-0045-live-apply-safety-host-service-continuity-verification.md
