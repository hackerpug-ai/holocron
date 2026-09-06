---
sprint: 2
sequence: 2
slug: wake-to-a-resilient-evidence-brief
timeline: Phase 2
status: In Progress
fidelity: committed
prd: .spec/prds/fulcrum/README.md
roadmap: .spec/prds/fulcrum/ROADMAP.md
planned_from_roadmap_sha: 8d2ccb26ddba0a7b1022a645068f3d4603105c1861d86fecdc48649c76b0b636
planned_from_source_sha: afb896dd50754a27567b4d4f46685fd48fea4772
source_kind: git-head
planned_at: 2026-09-01T19:02:13Z
planned_by: kb-sprint-tasks-plan v4.8
proposed_by: mastra-planner + devops-engineer
task_count: 8
points_total: 35
---

# Sprint 02: Wake to a resilient evidence brief

**Status:** In Progress
> Progress: 8/8 tasks completed · updated 2026-09-05T08:20:06Z
> Status-Note: 8 original + 3 GATE-FIX tasks LANDED and reviewed. Human gate 6/6 PASS (run 2026-09-06T01:00:32Z, flows re-verified fresh 01:54). sprint-goal-state=goal:blocked — cross-sprint repo contention only: sibling web-client session's tracked-file edits keep outrunning brief-artifact mtimes (repo-wide staleness rule), and 20 orphan branches from PRIOR sprints block trunk consolidation. No fulcrum work is stranded (stranded=0, tasks.all_completed=true).
**Sequence:** 2
**Timeline:** Phase 2
**Fidelity:** committed
**Proposed by:** mastra-planner + devops-engineer

## Overview

Sprint 02 turns the Sprint 01 dossier path into a persistent research loop that wakes on schedule, selects work deterministically, survives service and fleet degradation, and produces one honest daily evidence brief.

The eight-task slice owns EVoI selection, discovery/deepening cadence, kill-question attribution, persisted lease and limiter state, restart recovery, per-role degraded dispatch, daily brief acknowledgement, regenerated dossiers, aggregate telemetry, and real stop/restore playback. The orchestrator consolidated two overlapping devops proposals into the four Mastra tasks instead of creating duplicate file ownership.

## Where this code lives

All production work stays in `packages/platform`, where Fulcrum runs in process with Mastra, Hono, and Postgres. The two inference minis remain external real services reached through the existing fleet/router boundary. Commands run from the monorepo root. No task may add a separate Fulcrum package, write to `.spec/prd/`, or use network disruption as a test technique.

## Human Testing Gate

**Gate:** The generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md` surface contains non-empty `Movers`, `Seed pool`, `Discovery wildcard`, `Retired this cycle`, and `Loop health` sections, links to a regenerated dossier, identifies an aged or boosted item selected by the loop, attributes a later admitted refutation to its queued kill-question, reports every inference role and serving backend, and shows the literal value `Cloud fallback: disabled` after real degradation and restart playback.

**Entrypoint:** generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md`

**Before (RED at sprint start):** Fulcrum's Sprint 01 ledger, gate, cycle, CLI, publish, and router-attested inference seams exist, but no Sprint 02 EVoI selector, persisted discovery/deepening cadence, kill-question follow-up attribution, leased `fulcrum:cycle` budget/thermal/restart control, per-role outage state, daily brief/touch ceiling/ack path, aggregate loop-health telemetry, or brief-to-regenerated-dossier journey exists.

**Demonstrates:** UC-LIS-04, UC-LIS-05, UC-CYC-02, UC-CYC-03, UC-CYC-05, UC-CYC-06, UC-GATE-02, UC-GATE-04, UC-GATE-05

## Human Test Deliverable

1. Run `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --fresh --json` against the deployed platform and allow the due `fulcrum:cycle` job to run. Inspect the persisted selection and cycle history: an aged or boosted item was selected, both discovery and deepening modes appear, and a later admitted refutation names its earlier queued kill-question.
   `exercises: FUL-PLAT-013, FUL-PLAT-014, FUL-INFRA-005`
2. Open the generated daily brief. All five required sections are non-empty; it has at most three nominations and at least one discovery wildcard; its dossier link resolves to a readable regenerated file; and reading the file creates zero touch rows.
   `exercises: FUL-PLAT-015, FUL-PLAT-016`
3. Run `holo fulcrum ack-brief <runId> <briefId>`, then read the brief and touch rows again. Exactly one `brief_ack` row exists, while repeated file reads create zero additional touches.
   `exercises: FUL-PLAT-015`
4. Stop only inference1 with `ssh inference1 'pkill -f "omlx serve"'`, allow a cycle, then restore it with `ssh inference1 'bash ~/start-omlx-node.sh'`. The brief keeps every requested role unchanged, names inference2 from router-truthful headers, and later records inference1 healthy.
   `exercises: FUL-INFRA-007, FUL-PLAT-016, FUL-INFRA-009`
5. Stop both real oMLX processes while cloud fallback is disabled, allow a cycle, then restore both launchers. The brief contains an explicit reduced or skipped state and `Cloud fallback: disabled`; captured traffic shows zero cloud requests and zero cross-role substitutions. Do not change Wi-Fi, interfaces, or host network settings.
   `exercises: FUL-INFRA-007, FUL-PLAT-016, FUL-INFRA-009`
6. During one in-flight leased cycle, kickstart `gui/$(id -u)/holocron-mastra` and `gui/$(id -u)/holocron-scheduler`. The same run resumes from Postgres, no live lease is stolen, and exactly one final commit, brief, and linked dossier exist.
   `exercises: FUL-INFRA-005, FUL-INFRA-006, FUL-PLAT-015, FUL-PLAT-016`

**Dark tasks:** None. Every task is exercised by at least one stranger-verbatim product step.

## Tasks

| ID | Title | Agent | Points | Wave | Status |
|----|-------|-------|--------|------|--------|
| FUL-PLAT-013 | Select the next Fulcrum work item from Postgres with EVoI and anti-starvation | mastra-implementer | 5 | A | ✅ Completed |
| FUL-PLAT-014 | Add discovery/deepening cadence and preserve repeated CHALLENGE attribution | mastra-implementer | 5 | B | ✅ Completed |
| FUL-INFRA-005 | Persist `fulcrum:cycle` lease ownership and stop new launches on budget, breaker, or thermal trip | devops-engineer | 5 | C | ✅ Completed |
| FUL-INFRA-006 | Resume a partially completed cycle after Mastra and scheduler-worker restart | devops-engineer | 3 | D | ✅ Completed |
| FUL-INFRA-007 | Make degraded dispatch per role and forbid silent substitution or implicit cloud fallback | devops-engineer | 5 | D | ✅ Completed |
| FUL-PLAT-015 | Generate the daily brief with seed pool, discovery wildcard, and touch ceiling | mastra-implementer | 5 | E | ✅ Completed |
| FUL-PLAT-016 | Regenerate dossiers, link them from the brief, and surface aggregate telemetry and evals | mastra-implementer | 5 | F | ✅ Completed |
| FUL-INFRA-009 | Prove live oMLX stop-and-restore playback with exact preflight, ownership, and fail-closed evidence | devops-engineer | 2 | G | ✅ Completed |

**Total:** 8 tasks · 35 points

### Dependency waves

- Wave A: FUL-PLAT-013
- Wave B: FUL-PLAT-014 after FUL-PLAT-013
- Wave C: FUL-INFRA-005 after FUL-PLAT-013 and FUL-PLAT-014
- Wave D: FUL-INFRA-006 and FUL-INFRA-007 in parallel after FUL-INFRA-005
- Wave E: FUL-PLAT-015 after selection, cadence, lease control, and degraded dispatch
- Wave F: FUL-PLAT-016 after attribution, brief generation, and degraded telemetry
- Wave G: FUL-INFRA-009 after restart recovery, degradation, brief, and dossier telemetry

## Capability Coverage

- **CAP-COMMIT-01:** A persisted lease owns each scheduled cycle; deterministic selection, breakers, restart recovery, and acknowledgement mutation are durable and replayable.
- **CAP-INFER-01:** Requested roles remain fixed while router-truthful evidence records the surviving backend or an explicit reduced/skipped state with cloud disabled.
- **CAP-EVIDENCE-01:** Discovery and deepening use the same gate, and later admitted refutations retain their queued kill-question attribution.
- **CAP-PUBLISH-01:** Material changes regenerate dossiers and one daily brief with seed-pool, wildcard, touch, telemetry, and loop-health evidence.

## Source Coverage

- `03-functional-groups.md`: Local Inference Substrate, Cycle Loop Engine, Missions and Human Gate
- `04-uc-lis.md`: UC-LIS-04, UC-LIS-05
- `05-uc-cyc.md`: UC-CYC-02, UC-CYC-03, UC-CYC-05, UC-CYC-06
- `07-uc-gate.md`: UC-GATE-02, UC-GATE-04, UC-GATE-05
- `09-technical-requirements/02-system-components.md`
- `09-technical-requirements/04-api-design.md`
- `09-technical-requirements/07-technical-risks.md`
- `09-technical-requirements/08-capability-chains.md`: CAP-COMMIT-01, CAP-INFER-01, CAP-EVIDENCE-01, CAP-PUBLISH-01
- `09-technical-requirements/09-e2e-testing.md`
- `10-e2e-testing-criteria.md`: T-LIS-015 through T-LIS-026; T-CYC-006 through T-CYC-013, T-CYC-018 through T-CYC-028; T-GATE-005, T-GATE-006, T-GATE-013 through T-GATE-023

## Blocks

- Blocks: Sprint 03, Sprint 04, Sprint 05
- Dependent on: Sprint 01

## Task Detail Files

Generated by `/kb-sprint-tasks-plan` on 2026-09-01T19:02:13Z. The merge retained eight non-overlapping tasks from ten specialist candidates: devops FUL-INFRA-004 was consolidated into FUL-PLAT-013/014, and devops FUL-INFRA-008 was consolidated into FUL-PLAT-015/016.

- FUL-PLAT-013-select-the-next-fulcrum-work-item-from-postgres-with-evoi-and-anti-starvation.md
- FUL-PLAT-014-add-discovery-deepening-cadence-and-preserve-repeated-challenge-attribution.md
- FUL-INFRA-005-persist-fulcrum-cycle-lease-ownership-and-stop-new-launches-on-budget-breaker-or-thermal-trip.md
- FUL-INFRA-006-resume-a-partially-completed-cycle-after-mastra-and-scheduler-worker-restart.md
- FUL-INFRA-007-make-degraded-dispatch-per-role-and-forbid-silent-substitution-or-implicit-cloud-fallback.md
- FUL-PLAT-015-generate-the-daily-brief-with-seed-pool-discovery-wildcard-and-touch-ceiling.md
- FUL-PLAT-016-regenerate-dossiers-link-them-from-the-brief-and-surface-aggregate-telemetry-and-evals.md
- FUL-INFRA-009-prove-live-omlx-stop-and-restore-playback-with-exact-preflight-ownership-and-fail-closed-evidence.md
