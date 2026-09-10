---
roadmap: 1
project: "Fulcrum — Autonomous Research Loop"
generated: 2026-08-26T00:59:47Z
prd: .spec/prds/fulcrum/README.md
sprint_count: 5
commit_horizon: 1
pr_sequencing: true
---

# Sprint Roadmap: Fulcrum — Autonomous Research Loop

## Overview

**Sprints:** 5  (5 committed)
**Total Tasks:** 48  (committed sprints)
**Current Sprint:** Sprint 04 — task planning expanded; execution not started.

> **PR sequencing enabled.** Lifecycle: 🔵 Planned → 🟠 In flight → 🟣 In review → ✅ Completed → 🔴 Blocked. PR cell required for Completed status. See [`~/Projects/brain/docs/PR-SEQUENCING.md`](~/Projects/brain/docs/PR-SEQUENCING.md) for the full convention.

## Sprint Sequence

| # | Milestone | Sprint | Gate | Tasks | Dependencies | Status | Branch | PR |
|---|-----------|--------|------|-------|--------------|--------|--------|----|
| 1 | — | [Sprint 01: Produce one trustworthy candidate dossier on self-owned inference](#sprint-01-real-evidence-dossier) | Running `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin'` against the deployed platform returns the literal values `status=committed`, `template=evidence-research`, and `admission=admitted` with non-empty `candidate_id` and `dossier_path` values. | 15 | — | ✅ Completed | `main` | — |
| 2 | — | [Sprint 02: Wake to a resilient evidence brief](#sprint-02-resilient-daily-brief) | The generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md` surface contains non-empty `Movers`, `Seed pool`, `Discovery wildcard`, `Retired this cycle`, and `Loop health` sections, links to a regenerated dossier, identifies an aged or boosted item selected by the loop, attributes a later admitted refutation to its queued kill-question, reports every inference role and serving backend, and shows the literal value `Cloud fallback: disabled` after real degradation and restart playback. | 8 | Sprint 01 | 🟠 In flight | `—` | — |
| 3 | — | [Sprint 03: Change mission policy without losing score history](#sprint-03-versioned-mission-policy) | Running `holo fulcrum '<goal>'` for a mission whose versioned contract adds a previously missing domain tier returns `status=committed` and a non-empty `dossier_path`, and the generated dossier shows the formerly provisional evidence admitted under non-empty `Contract version`, `Domain tier version`, and `Weight version` values while preserving non-empty `Prior score` and `Current score` entries. | 7 | Sprint 02 | 🔵 Planned | `—` | — |
| 4 | — | [Sprint 04: Compare a local model swap on identical evidence](#sprint-04-measured-role-binding) | The generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md` surface contains a non-empty `Binding comparison` naming both resolved bindings and showing `ASSAY attempts: 20 or more`, `CHALLENGE attempts: 10 or more`, quote-check pass rate, refuting-claim gate-pass rate, later admitted-disconfirm rate, and the literal state `insufficient_n` whenever a required denominator is not met. | 9 | Sprint 03 | 🟠 In flight | `—` | — |
| 5 | — | [Sprint 05: Advance or retire a candidate with enforced evidence](#sprint-05-governed-operator-verdict) | Using `holo fulcrum verdict <runId> <kill|advance|redirect|boost>` across candidates with and without cited claims, persisted probes, and an existing active build returns the literal accepted or rejection status required by each transition, preserves WIP=1, and produces a non-empty retirement closeout for an accepted kill. | 9 | Sprint 04 | 🔵 Planned | `—` | — |

---

## Per-Sprint Details

### Sprint 01: Produce one trustworthy candidate dossier on self-owned inference

**Sequence:** 1
**Timeline:** Phase 1
**Status:** Completed
**Fidelity:** committed
**Proposed by:** mastra-planner + devops-engineer
**Milestone:** —
**Branch:** `main`
**PR:** —

Human closed 2026-09-03T19:56:45Z. The verified human gate is still **fail** 0/5 (`tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/GATE-RESULTS.md`). Original FUL-PLAT-002..012 and FUL-INFRA-002/003 remain Pending in the task table; they were not marked complete.

#### Human Testing Gate

**Gate:** Running `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin'` against the deployed platform returns the literal values `status=committed`, `template=evidence-research`, and `admission=admitted` with non-empty `candidate_id` and `dossier_path` values.
**Entrypoint:** holo fulcrum '<goal>'
**Before:** The existing Fulcrum alias can invoke inherited evidence-research behavior, but no deployed path can route the complete Fulcrum cycle through compliant local roles, persist the Fulcrum ledger and deterministic gate, atomically commit the result, or return an admitted candidate dossier.
**Demonstrates:** UC-LIS-01, UC-LIS-02, UC-CYC-01, UC-CYC-04, UC-LED-02, UC-LED-03, UC-LED-04, UC-LED-05

**Test Steps:** *(as many as coverage requires — no numeric cap; each runnable by a stranger verbatim)*
1. Run `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin'` with real Postgres, the real corpus, and the deployed local inference fleet — the command prints `status=committed`, `template=evidence-research`, `admission=admitted`, a non-empty `candidate_id`, and a non-empty `dossier_path`.   `exercises: FUL-INFRA-001, FUL-INFRA-002, FUL-PLAT-001, FUL-PLAT-005, FUL-PLAT-006, FUL-PLAT-007, FUL-PLAT-008, FUL-PLAT-009, FUL-PLAT-012`
2. Open the generated `.holocron/fulcrum/dossiers/{candidateId}.md` surface named by `dossier_path` — it contains the literal values `Admission: admitted` and `Verified quote: true`, a non-empty numeric `Belief score`, a non-empty `Domain tier version`, a verbatim quote, its source URL, requested roles `divergent` and `convergent`, distinct non-empty resolved model identities, a serving backend of `inference1` or `inference2` for every chat stage, and `Embedding dimensions: 1024`.   `exercises: FUL-INFRA-001, FUL-INFRA-002, FUL-PLAT-001, FUL-PLAT-002, FUL-PLAT-003, FUL-PLAT-004, FUL-PLAT-007, FUL-PLAT-010, FUL-PLAT-011, FUL-PLAT-012`
3. Run `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --idempotency-key fulcrum-human-gate-01 --json` twice — the second response contains `"replay":true` and returns the same non-empty `runId`, `candidateId`, and `dossierPath` as the first response.   `exercises: FUL-PLAT-009, FUL-PLAT-011, FUL-PLAT-012`
4. Run `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --budget-usd 0.000001 --fresh --json` — the response contains `"status":"budget_exceeded"` and contains no `candidateId` or `dossierPath`.   `exercises: FUL-PLAT-008, FUL-PLAT-009, FUL-PLAT-012`
5. Create `/tmp/fulcrum-canned.json` containing `[{"claim":"invented success"}]`, then run `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --claims /tmp/fulcrum-canned.json --fresh --json` — the response contains `"errorCode":"FULCRUM_CORPUS_ONLY"` and contains no `candidateId` or `dossierPath`.   `exercises: FUL-PLAT-006, FUL-PLAT-012`

**Dark tasks:** FUL-INFRA-003 (8 pts) — No stranger-verbatim product step invokes a test runner, fault injector, or evaluation harness. This task is intentionally dark because it independently rejects false product success against real services. It is 8 of 69 committed points, or 11.6%, below the 30% ceiling.

#### Tasks

| ID | Title | Agent | Points | Wave | Status |
| ---- | ------- | ------- | -------- | ------ | -------- |
| FUL-INFRA-001 | Provision compliant Fulcrum roles on both inference minis | devops-engineer | 5 | A | ✅ Completed |
| FUL-INFRA-002 | Embed the Fulcrum LiteLLM router in the platform image | devops-engineer | 5 | B | ⬜ Pending |
| FUL-PLAT-001 | Install the append-only Fulcrum ledger contract | mastra-implementer | 5 | A | ✅ Completed |
| FUL-PLAT-002 | Decide deterministic claim admission | mastra-implementer | 5 | B | ⬜ Pending |
| FUL-PLAT-003 | Enforce provenance independence | mastra-implementer | 3 | C | ⬜ Pending |
| FUL-PLAT-004 | Compute the deterministic belief score | mastra-implementer | 3 | D | ⬜ Pending |
| FUL-PLAT-005 | Compile the versioned Fulcrum mission contract | mastra-implementer | 3 | B | ⬜ Pending |
| FUL-PLAT-006 | Retrieve one governed corpus fetch artifact | mastra-implementer | 5 | C | ⬜ Pending |
| FUL-PLAT-007 | Attest every Fulcrum inference call from router-truthful metadata | mastra-implementer | 5 | C | ⬜ Pending |
| FUL-PLAT-008 | Execute the typed Fulcrum cycle | mastra-implementer | 8 | E | ⬜ Pending |
| FUL-PLAT-009 | Commit the cycle atomically and replay safely | mastra-implementer | 5 | F | ⬜ Pending |
| FUL-PLAT-010 | Render the committed candidate dossier | mastra-implementer | 3 | G | ⬜ Pending |
| FUL-PLAT-011 | Publish and embed the dossier idempotently | mastra-implementer | 3 | H | ⬜ Pending |
| FUL-PLAT-012 | Return the committed dossier through the Fulcrum CLI | mastra-implementer | 3 | I | ⬜ Pending |
| FUL-INFRA-003 | Verify the dossier with real-service playback and evals | devops-engineer | 8 | J | ⬜ Pending |

**Waves:** A(2) → B(3) → C(3) → D(1) → E(1) → F(1) → G(1) → H(1) → I(1) → J(1) — 10 waves over 15 tasks

**Next Sprint Tasks:** *(generated 2026-08-28T06:06:27Z by `/kb-sprint-tasks-plan` — 15 tasks, 75 ACs, 122 TCs, 197 tracked requirements; validate_scenario exit 0 / 0 violations)*
- FUL-INFRA-001-provision-compliant-fulcrum-roles-on-both-inference-minis.md
- FUL-INFRA-002-embed-the-fulcrum-litellm-router-in-the-platform-image.md
- FUL-PLAT-001-install-the-append-only-fulcrum-ledger-contract.md
- FUL-PLAT-002-decide-deterministic-claim-admission.md
- FUL-PLAT-003-enforce-provenance-independence.md
- FUL-PLAT-004-compute-the-deterministic-belief-score.md
- FUL-PLAT-005-compile-the-versioned-fulcrum-mission-contract.md
- FUL-PLAT-006-retrieve-one-governed-corpus-fetch-artifact.md
- FUL-PLAT-007-attest-every-fulcrum-inference-call-from-router-truthful-metadata.md
- FUL-PLAT-008-execute-the-typed-fulcrum-cycle.md
- FUL-PLAT-009-commit-the-cycle-atomically-and-replay-safely.md
- FUL-PLAT-010-render-the-committed-candidate-dossier.md
- FUL-PLAT-011-publish-and-embed-the-dossier-idempotently.md
- FUL-PLAT-012-return-the-committed-dossier-through-the-fulcrum-cli.md
- FUL-INFRA-003-verify-the-dossier-with-real-service-playback-and-evals.md

#### Dependencies

- Blocks: Sprint 02, Sprint 03, Sprint 04, Sprint 05
- Dependent on: None

#### PRD Coverage

- README.md
- 00-overview.md
- 01-scope.md
- 02-roles.md
- 03-functional-groups.md
- 04-uc-lis.md: UC-LIS-01, UC-LIS-02
- 05-uc-cyc.md: UC-CYC-01, UC-CYC-04
- 06-uc-led.md: UC-LED-02, UC-LED-03, UC-LED-04, UC-LED-05
- 08-team-contributions.md: Mastra/backend and devops/inference contributions
- 09-technical-requirements/00-architecture-decisions.md
- 09-technical-requirements/01-architecture-posture.md
- 09-technical-requirements/02-system-components.md
- 09-technical-requirements/03-data-schema.md
- 09-technical-requirements/04-api-design.md
- 09-technical-requirements/05-architecture-diagram.md
- 09-technical-requirements/06-external-dependencies.md
- 09-technical-requirements/07-technical-risks.md
- 09-technical-requirements/08-capability-chains.md: CAP-COMMIT-01, CAP-INFER-01, CAP-EVIDENCE-01, CAP-PUBLISH-01
- 09-technical-requirements/09-e2e-testing.md
- 09-technical-requirements/README.md
- 10-e2e-testing-criteria.md: T-LIS-001 through T-LIS-008, T-LIS-022, T-LIS-027; T-CYC-001 through T-CYC-005, T-CYC-014 through T-CYC-017; T-LED-006 through T-LED-022

#### Capability Coverage

- CAP-COMMIT-01: One legal mission invocation produces a complete transactional cycle result, while budget failure and idempotent replay produce explicit non-partial outcomes.
- CAP-INFER-01: The cycle uses the image-local router and only divergent, convergent, and embed across the minis, with actual serving identity proven from response headers plus `/model/info`.
- CAP-EVIDENCE-01: A named corpus fetch artifact becomes an exact verified quote, recorded admission decision, independence result, and deterministic version-stamped score.
- CAP-PUBLISH-01: The committed dossier is generated, idempotently published through the inherited document path, embedded at 1024 dimensions, and marked self-sourced for later retrieval.

---

### Sprint 02: Wake to a resilient evidence brief

**Sequence:** 2
**Timeline:** Phase 2
**Status:** In Progress
**Fidelity:** committed
**Proposed by:** mastra-planner + devops-engineer
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** The generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md` surface contains non-empty `Movers`, `Seed pool`, `Discovery wildcard`, `Retired this cycle`, and `Loop health` sections, links to a regenerated dossier, identifies an aged or boosted item selected by the loop, attributes a later admitted refutation to its queued kill-question, reports every inference role and serving backend, and shows the literal value `Cloud fallback: disabled` after real degradation and restart playback.
**Entrypoint:** generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md`
**Before:** Fulcrum's Sprint 01 ledger, gate, cycle, CLI, publish, and router-attested inference seams exist, but no Sprint 02 EVoI selector, persisted discovery/deepening cadence, kill-question follow-up attribution, leased `fulcrum:cycle` budget/thermal/restart control, per-role outage state, daily brief/touch ceiling/ack path, aggregate loop-health telemetry, or brief-to-regenerated-dossier journey exists.
**Demonstrates:** UC-LIS-04, UC-LIS-05, UC-CYC-02, UC-CYC-03, UC-CYC-05, UC-CYC-06, UC-GATE-02, UC-GATE-04, UC-GATE-05

**Sizing (committed):** 8 items · 35 pts — The two specialist proposals contained 10 candidate tasks. The orchestrator consolidated the devops selector/cadence proposal into FUL-PLAT-013 and FUL-PLAT-014, and consolidated the devops rendering proposal into FUL-PLAT-015 and FUL-PLAT-016. The committed slice retains leased scheduling, restart recovery, per-role degradation, and live stop/restore playback as distinct infrastructure ownership.

#### Test Steps

1. Run `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --fresh --json` against the deployed platform and allow the due `fulcrum:cycle` job to run — the persisted selection reason identifies an aged or boosted item, the cycle history contains both discovery and deepening modes, and a later admitted refutation points to its earlier queued kill-question. `exercises: FUL-PLAT-013, FUL-PLAT-014, FUL-INFRA-005`
2. Open the generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md` — `Movers`, `Seed pool`, `Discovery wildcard`, `Retired this cycle`, and `Loop health` are non-empty; there are at most three nominations and at least one discovery wildcard; the brief links to a readable regenerated dossier; and reading the file does not create a touch row. `exercises: FUL-PLAT-015, FUL-PLAT-016`
3. Run `holo fulcrum ack-brief <runId> <briefId>`, then read the brief and its Postgres touch rows again — exactly one `brief_ack` touch exists for the acknowledgement, while repeated file reads create zero additional touches. `exercises: FUL-PLAT-015`
4. Run `ssh inference1 'pkill -f "omlx serve"'`, allow one cycle, then restore the process with `ssh inference1 'bash ~/start-omlx-node.sh'` — the brief records inference1 unavailable, keeps each requested role unchanged, names inference2 as the serving backend from router-truthful headers, and later records inference1 healthy after restore. `exercises: FUL-INFRA-007, FUL-PLAT-016, FUL-INFRA-009`
5. Run `ssh inference1 'pkill -f "omlx serve"'` and `ssh inference2 'pkill -f "omlx serve"'` while cloud fallback remains disabled, allow one cycle, then restore both with `ssh inference1 'bash ~/start-omlx-node.sh'` and `ssh inference2 'bash ~/start-omlx-node.sh'` — the brief reports an explicit reduced or skipped state and the literal `Cloud fallback: disabled`, with zero cloud requests and no cross-role substitution. Do not change Wi-Fi, interfaces, or host network settings. `exercises: FUL-INFRA-007, FUL-PLAT-016, FUL-INFRA-009`
6. During one in-flight leased cycle, run `launchctl kickstart -k "gui/$(id -u)/holocron-mastra"` and `launchctl kickstart -k "gui/$(id -u)/holocron-scheduler"` — after both services return, the same run resumes from Postgres, no live lease is stolen, and exactly one final commit, brief, and linked dossier exist. `exercises: FUL-INFRA-005, FUL-INFRA-006, FUL-PLAT-015, FUL-PLAT-016`

**Dark tasks:** None. Every task is exercised by at least one stranger-verbatim product step above.

#### Tasks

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

#### Dependencies

- Blocks: Sprint 03, Sprint 04, Sprint 05
- Dependent on: Sprint 01

#### PRD Coverage

- 03-functional-groups.md: Local Inference Substrate, Cycle Loop Engine, Missions and Human Gate
- 04-uc-lis.md: UC-LIS-04, UC-LIS-05
- 05-uc-cyc.md: UC-CYC-02, UC-CYC-03, UC-CYC-05, UC-CYC-06
- 07-uc-gate.md: UC-GATE-02, UC-GATE-04, UC-GATE-05
- 09-technical-requirements/02-system-components.md
- 09-technical-requirements/04-api-design.md
- 09-technical-requirements/07-technical-risks.md
- 09-technical-requirements/08-capability-chains.md: CAP-COMMIT-01, CAP-INFER-01, CAP-PUBLISH-01
- 09-technical-requirements/09-e2e-testing.md
- 10-e2e-testing-criteria.md: T-LIS-015 through T-LIS-026; T-CYC-006 through T-CYC-013, T-CYC-018 through T-CYC-028; T-GATE-005, T-GATE-006, T-GATE-013 through T-GATE-023

#### Capability Coverage

- CAP-COMMIT-01: The leased `fulcrum:cycle` job selects work by the deterministic EVoI rule, resumes from Postgres after process death, and records explicit budget, breaker, touch-ceiling, or role-unavailable outcomes.
- CAP-INFER-01: One-mini loss uses only the surviving backend for the same role; two-mini loss produces explicit per-role reduced or skipped state without laptop, cloud, judge, or cross-role substitution.
- CAP-EVIDENCE-01: Discovery and deepening cycles admit support and refute claims under the same gate, preserve query history, and attribute a later admitted disconfirmation to its queued kill-question.
- CAP-PUBLISH-01: Material loop changes regenerate one daily brief and linked dossiers idempotently, and only explicit `ack-brief` writes the brief acknowledgement touch.

---

### Sprint 03: Change mission policy without losing score history

**Sequence:** 3
**Timeline:** Phase 3
**Status:** 🔵 Planned
**Fidelity:** committed
**Proposed by:** mastra-planner + devops-engineer
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** Running `holo fulcrum '<goal>'` for a mission whose versioned contract adds a previously missing domain tier returns `status=committed` and a non-empty `dossier_path`, and the generated dossier shows the formerly provisional evidence admitted under non-empty `Contract version`, `Domain tier version`, and `Weight version` values while preserving non-empty `Prior score` and `Current score` entries.
**Entrypoint:** holo fulcrum '<goal>'
**Before:** Fulcrum cannot yet create and edit versioned fitness contracts, run a second mission without engine code changes, re-assay an unclassified domain, append new scoring policy, preserve historical scores, or resurface retired candidates after deterministic rescoring.
**Demonstrates:** UC-LED-01, UC-LED-06, UC-GATE-01

**Sizing (committed):** 7 items · 28 pts — Fused from two specialist promotions (mastra-planner 8-step/27-pt; devops-engineer 17-step/28-pt) through a concur-or-amend fusion: the atomic `mission-apply`/`tier-add` command surface and the fixture-mission gate model were adopted, the per-ladder publishes were rejected as redundant with mastra's weight-version coverage preserved via a v3 weight-delta fixture, and both devops-owned verification tasks were retained.

#### Test Steps

1. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1` — expected: stdout contains `mission=sleep-discipline contract_version=1 weight_version=1 domain_tier_version=1` `exercises: FUL-PLAT-017, FUL-PLAT-021`
2. Run `./bin/holo fulcrum 'Test whether consistent sleep windows lower next-day cortisol'` — expected: stdout contains `status=committed` and a non-empty `dossier_path=` value `exercises: FUL-PLAT-017, FUL-PLAT-021`
3. Open the dossier at the `dossier_path` printed in step 2 — expected: contains `Admission: provisional` for the `plos.org` evidence item `exercises: FUL-PLAT-020`
4. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v2` (identical to v1 except the domain-tier ladder adds a tier for `plos.org`) — expected: stdout contains `contract_version=2 weight_version=1 domain_tier_version=2` `exercises: FUL-PLAT-017, FUL-PLAT-018, FUL-PLAT-021`
5. Run `./bin/holo fulcrum:reassay sleep-discipline` — expected: stdout contains `reassayed=1 admitted=1` `exercises: FUL-PLAT-018, FUL-PLAT-021`
6. Run `./bin/holo fulcrum 'Test whether consistent sleep windows lower next-day cortisol'` again — expected: stdout contains `status=committed` and a new non-empty `dossier_path=` value `exercises: FUL-PLAT-017, FUL-PLAT-021`
7. Open the new dossier at the `dossier_path` printed in step 6 — expected: contains `Admission: admitted` for the formerly provisional `plos.org` evidence, plus `Contract version: 2`, `Domain tier version: 2`, and `Weight version: 1`, each with a non-empty value `exercises: FUL-PLAT-017, FUL-PLAT-020`
8. Read the score-history block of the same dossier — expected: `Prior score:` and `Current score:` are both present, each followed by a non-empty value `exercises: FUL-PLAT-019, FUL-PLAT-020`
9. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v3` (identical to v2 except one evidence-component weight changes) — expected: stdout contains `contract_version=3 weight_version=2 domain_tier_version=2` `exercises: FUL-PLAT-017, FUL-PLAT-021`
10. Run `./bin/holo fulcrum:rescore sleep-discipline` — expected: stdout contains `rescored=1 inference_calls=0` `exercises: FUL-PLAT-019, FUL-PLAT-021`
11. Run `./bin/holo fulcrum:brief sleep-discipline` — expected: stdout contains `brief written: .holocron/fulcrum/briefs/` `exercises: FUL-PLAT-020, FUL-PLAT-021`
12. Open the newest file under `.holocron/fulcrum/briefs/` — expected: contains a `Reconsider` entry naming candidate `sleep-window-cortisol-01` `exercises: FUL-PLAT-020`
13. With `DATABASE_URL` loaded for holocron_nonprod from `.env` (`set -a; source .env; set +a`), run `psql "$DATABASE_URL" -tAc 'select (select count(*) from belief_scores) = (select count(*) from belief_scores where contract_version is not null);'` — expected: prints `t` (every historical row backfilled and stamped, none dropped) `exercises: FUL-PLAT-017, FUL-INFRA-011`
14. Run `./bin/fulcrum-second-mission-gate.sh` — expected: prints `T-GATE-003: PASS engine_diff_files=0 missions_committed=2` `exercises: FUL-INFRA-010, FUL-PLAT-017, FUL-PLAT-021`
15. Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t "FLOW-FULCRUM-CONTRACT-EDIT-RESCORE"` — expected: exit code 0 `exercises: FUL-INFRA-010, FUL-PLAT-019`
16. Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t "FLOW-FULCRUM-TIER-ADD-REASSAY"` — expected: exit code 0 `exercises: FUL-INFRA-010, FUL-PLAT-018`
17. Run `launchctl kickstart -k gui/$(id -u)/holocron-mastra` — expected: exit code 0 (local service restart only; no network or ssh degradation anywhere in this sprint) `exercises: FUL-INFRA-011`
18. Run `./bin/holo fulcrum:brief sleep-discipline` after the restart — expected: a fresh brief is written (newest mtime under `.holocron/fulcrum/briefs/`) and contains `Movers`, proving the platform and `fulcrum:cycle` lease substrate survived migration + restart with history intact `exercises: FUL-INFRA-011, FUL-PLAT-021`

**Dark tasks:** None. Every task is exercised by at least one stranger-verbatim product step above.

#### Tasks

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


#### Dependencies

- Blocks: Sprint 04, Sprint 05
- Dependent on: Sprint 02

#### PRD Coverage

- 03-functional-groups.md: Evidence Ledger and Gate, Missions and Human Gate
- 06-uc-led.md: UC-LED-01, UC-LED-06
- 07-uc-gate.md: UC-GATE-01
- 09-technical-requirements/03-data-schema.md
- 09-technical-requirements/04-api-design.md
- 09-technical-requirements/08-capability-chains.md: CAP-EVIDENCE-01, CAP-COMMIT-01
- 10-e2e-testing-criteria.md: T-LED-001 through T-LED-005, T-LED-023 through T-LED-026; T-GATE-001 through T-GATE-004

#### Capability Coverage

- CAP-COMMIT-01: A second mission compiles from its versioned contract and runs through the same engine without a Fulcrum engine source edit.
- CAP-EVIDENCE-01: Adding a domain tier makes previously unclassified evidence gradeable on re-assay, while new contract, tier, weight, component, and score versions append without mutating history.
- CAP-PUBLISH-01: The regenerated dossier presents prior and current score history and a non-empty reconsideration item when a retired candidate now outranks its leader.

---

### Sprint 04: Compare a local model swap on identical evidence

**Sequence:** 4
**Timeline:** Phase 4
**Status:** In Progress
**Fidelity:** committed
**Proposed by:** mastra-planner + devops-engineer
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** The generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md` surface contains a non-empty `Binding comparison` naming both resolved bindings and showing `ASSAY attempts: 20 or more`, `CHALLENGE attempts: 10 or more`, quote-check pass rate, refuting-claim gate-pass rate, later admitted-disconfirm rate, and the literal state `insufficient_n` whenever a required denominator is not met.
**Entrypoint:** generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md`
**Before:** Changing the model behind a role has no same-source comparison, denominator guard, deterministic quality oracle, kill-question outcome metric, source-diff detector, or durable binding history.
**Demonstrates:** UC-LIS-03

**Test Steps:**
1. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-measurement-no-model-call.test.ts -t FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` — passes only when the measurement helper reports `inference_calls=0` and the static audit finds no `generateText`, fleet role, or `judge` usage. `exercises: FUL-PLAT-025`
2. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` — passes when each committed cycle row names the resolved binding that produced it. `exercises: FUL-PLAT-026`
3. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-assay-floor.test.ts -t FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR` — passes on a held-out pack with at least 5 sources and 20 attempts, or returns `insufficient_n` below the floor. `exercises: FUL-PLAT-022`
4. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-challenge-floor.test.ts -t FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR` — passes on 10 or more refuter attempts, or returns `insufficient_n` below the floor. `exercises: FUL-PLAT-023`
5. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-kill-question-disconfirm.test.ts -t FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM` — passes when the later admitted disconfirm is tied back to the queued kill-question. `exercises: FUL-PLAT-024`
6. Run `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/fulcrum-binding-comparison.test.ts -t FLOW-FULCRUM-BINDING-COMPARISON-SIDE-BY-SIDE` — passes when the brief shows `Binding comparison` with both resolved bindings, `ASSAY attempts: 20 or more`, `CHALLENGE attempts: 10 or more`, and `insufficient_n` wherever a floor is missed. `exercises: FUL-PLAT-027`
7. Run the real proof lane with `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/role-swap.test.ts -t FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING`; the required observations are identical source-pack digest across A/B, changed resolved binding after rebind, and restored identity after rollback. `exercises: FUL-INFRA-013`

#### Tasks

| ID | Title | Agent | Points | Wave | Status |
|---|---|---|---|---|---|
| FUL-INFRA-012 | Build isolated real-service fixtures and the Sprint 04 harness lane | devops-engineer | 5 | A | ⬜ Pending |
| FUL-PLAT-028 | Capture a version-pinned held-out pack, emitted attempts, and digests | mastra-implementer | 5 | B | ⬜ Pending |
| FUL-PLAT-025 | Measure a pinned binding pack without model calls | mastra-implementer | 2 | C | ⬜ Pending |
| FUL-PLAT-026 | Record resolved binding attribution on every cycle | mastra-implementer | 3 | D | ⬜ Pending |
| FUL-PLAT-022 | Compute ASSAY quote-check measurements with source and attempt floors | mastra-implementer | 3 | E | ⬜ Pending |
| FUL-PLAT-023 | Compute CHALLENGE refuting-claim measurements with the denominator floor | mastra-implementer | 3 | F | ⬜ Pending |
| FUL-PLAT-024 | Preserve queued kill-question attribution into the later admitted disconfirm metric | mastra-implementer | 3 | G | ⬜ Pending |
| FUL-PLAT-027 | Render the binding comparison section in the daily brief | mastra-implementer | 5 | H | ⬜ Pending |
| FUL-INFRA-013 | Measure the router-config-only role swap on the owned Sprint 04 lane and restore the prior binding | devops-engineer | 5 | I | ⬜ Pending |

**Sizing:** 9 tasks · 34 points.

**Dark tasks:** FUL-INFRA-012 (5 pts): This is prerequisite harness work with no visible proof surface yet; it exists to make the later real-service role-swap proof runnable.; FUL-PLAT-028 (5 pts): Capturing a version-pinned held-out pack, the attempt counts, and the source-diff detector is not user-visible, but it is required before any measured comparison can be trusted.

#### Dependencies

- Blocks: Sprint 05
- Dependent on: Sprint 03

#### PRD Coverage

- 04-uc-lis.md: UC-LIS-03
- 09-technical-requirements/00-architecture-decisions.md: model swap oracle
- 09-technical-requirements/06-external-dependencies.md
- 09-technical-requirements/07-technical-risks.md: model drift and curation
- 09-technical-requirements/08-capability-chains.md: CAP-INFER-01, CAP-EVIDENCE-01
- 10-e2e-testing-criteria.md: T-LIS-009 through T-LIS-014, T-LIS-028

#### Capability Coverage

- CAP-INFER-01: A router-config-only role rebind runs against identical held-out source material, records the actual resolved binding on every cycle, and requires no Fulcrum source edit or redeploy.
- CAP-EVIDENCE-01: Pure ledger-derived measurement reports quote-check, refuter admission, and later kill-question disconfirmation rates with the PRD denominator floors and no model call.
- CAP-PUBLISH-01: The daily brief presents both named bindings and all three comparable metrics side by side.

#### Next Sprint Tasks

Generated by `/kb-sprint-tasks-plan` on 2026-09-07T16:30:22Z

- [FUL-INFRA-012-build-isolated-real-service-fixtures-and-the-sprint-04-harness-lane.md](./tasks/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-INFRA-012-build-isolated-real-service-fixtures-and-the-sprint-04-harness-lane.md)
- [FUL-PLAT-028-capture-a-version-pinned-held-out-pack-emitted-attempts-and-digests.md](./tasks/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-PLAT-028-capture-a-version-pinned-held-out-pack-emitted-attempts-and-digests.md)
- [FUL-PLAT-025-measure-a-pinned-binding-pack-without-model-calls.md](./tasks/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-PLAT-025-measure-a-pinned-binding-pack-without-model-calls.md)
- [FUL-PLAT-026-record-resolved-binding-attribution-on-every-cycle.md](./tasks/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-PLAT-026-record-resolved-binding-attribution-on-every-cycle.md)
- [FUL-PLAT-022-compute-assay-quote-check-measurements-with-source-and-attempt-floors.md](./tasks/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-PLAT-022-compute-assay-quote-check-measurements-with-source-and-attempt-floors.md)
- [FUL-PLAT-023-compute-challenge-refuting-claim-measurements-with-the-denominator-floor.md](./tasks/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-PLAT-023-compute-challenge-refuting-claim-measurements-with-the-denominator-floor.md)
- [FUL-PLAT-024-preserve-queued-kill-question-attribution-into-the-later-admitted-disconfirm-metric.md](./tasks/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-PLAT-024-preserve-queued-kill-question-attribution-into-the-later-admitted-disconfirm-metric.md)
- [FUL-PLAT-027-render-the-binding-comparison-section-in-the-daily-brief.md](./tasks/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-PLAT-027-render-the-binding-comparison-section-in-the-daily-brief.md)
- [FUL-INFRA-013-measure-the-router-config-only-role-swap-on-the-owned-sprint-04-lane-and-restore-the-prior-binding.md](./tasks/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-INFRA-013-measure-the-router-config-only-role-swap-on-the-owned-sprint-04-lane-and-restore-the-prior-binding.md)

---

### Sprint 05: Advance or retire a candidate with enforced evidence

**Sequence:** 5
**Timeline:** Phase 5
**Status:** 🔵 Planned
**Fidelity:** committed
**Proposed by:** mastra-planner + devops-engineer
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** Using `holo fulcrum verdict <runId> <kill|advance|redirect|boost>` across candidates with and without cited claims, persisted probes, and an existing active build returns the literal accepted or rejection status required by each transition, preserves WIP=1, and produces a non-empty retirement closeout for an accepted kill.
**Entrypoint:** holo fulcrum verdict <runId> <kill|advance|redirect|boost>
**Before:** Observed 2026-09-09: `./bin/holo` usage lists only colon-form fulcrum verbs (fulcrum:brief, fulcrum:ack-brief, fulcrum:select, ...) plus the goal-runner `fulcrum <goal>`; there is no `fulcrum verdict` and no `fulcrum probe` subcommand — the `case 'fulcrum'` dispatch in packages/platform/src/cli/holo.ts treats the first positional as a mission goal, so the bare space-form gate entrypoint would launch an evidence-research run, not a verdict. The inherited POST /api/missions/:id/verdicts exists (appendMissionVerdictFromHttp) with transaction and rejection-replay primitives, and migration 0025's trigger enforces uncited-kill (UNCITED_KILL_REJECTED, citation must be a current beliefs row), a run-level WIP-one partial index, and advance→validated gated on a committed research.plan@1 stage run — NOT a probes row. But the verdict route writes no touches row, nothing anywhere transitions candidates.stage, POST /api/missions/:id/probes does not exist, and the sprint-02 selector's boost input (touches WHERE touch_type='verdict' AND source='boost') is never written by any code path.
**Demonstrates:** UC-GATE-03

**Sizing (committed):** 9 items · 37 pts — Fused from both specialist promotions after a concur-or-amend round: the boost-selection journey stays with the platform task (FUL-PLAT-036) because a failed journey remediates in platform code an infra task cannot touch, the duplicate infra measurement task (FUL-INFRA-015) was dropped, and the test lane is a standalone per-sprint config preserving the verified Sprint 04 lane byte-for-byte. 37 pts vs the sketch band 21–34 is recorded honestly (3 over the high bound), driven by the three-seam probe gate (route + CLI + trigger migration) and the kill-citation-unit reconciliation.

#### Test Steps

1. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-stage-machine.test.ts -t FLOW-FULCRUM-VERDICT-STAGE-MACHINE` — passes only when all four verdicts (kill, advance, redirect, boost) issued through the real `./bin/holo fulcrum verdict <runId> <kind>` return the literal accepted status, each persists a real mission_verdicts row plus mission_events row plus a touches row with touch_type='verdict', and each applies its candidate stage transition on real Postgres.   `exercises: FUL-INFRA-014, FUL-PLAT-029, FUL-PLAT-030`
2. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-uncited-kill-rejected.test.ts -t FLOW-FULCRUM-UNCITED-KILL-REJECTED` — passes only when a kill without `--cite` through the real CLI prints the literal rejection UNCITED_KILL_REJECTED, exits nonzero, writes no mission_verdicts row (only the rejection audit row), and leaves the candidate stage and ledger rows unchanged.   `exercises: FUL-INFRA-014, FUL-PLAT-029, FUL-PLAT-032`
3. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-wip-one-enforced.test.ts -t FLOW-FULCRUM-WIP-ONE-ENFORCED` — passes only when, with one candidate already in active build, advancing a second candidate prints the literal rejection WIP_ONE_EXCEEDED with no state change, and exactly one candidate remains in active build.   `exercises: FUL-INFRA-014, FUL-PLAT-033`
4. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-probe-gated-validation.test.ts -t FLOW-FULCRUM-PROBE-GATED-VALIDATION` — passes only when advance→validated without a probes row prints the literal rejection PROBE_REQUIRED_FOR_VALIDATED, and after the real `./bin/holo fulcrum probe <candidateId> --kind smoke_test --result <text>` records a probes row the same verdict is accepted.   `exercises: FUL-INFRA-014, FUL-PLAT-034`
5. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-verdict-calibration-recorded.test.ts -t FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED` — passes only when every accepted verdict records its calibration kind (fit or validity) in mission_verdicts.payload_json and the verdict touches row, and the CLI output names the kind so fit and validity are distinguishable.   `exercises: FUL-INFRA-014, FUL-PLAT-031`
6. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-kill-retirement-closeout.test.ts -t FLOW-FULCRUM-KILL-RETIREMENT-CLOSEOUT` — passes only when an accepted cited kill retires the candidate, leaves every pre-existing belief_scores/claims/relations row byte-identical, sets candidates.closeout_claim_id to a real disconfirming claim, and renders a non-empty queryable closeout.   `exercises: FUL-INFRA-014, FUL-PLAT-030, FUL-PLAT-032, FUL-PLAT-035`
7. Run `pnpm vitest run --config tests/harness/fulcrum-sprint05-vitest.config.ts tests/sprint-05/fulcrum-boost-selection-effect.test.ts -t FLOW-FULCRUM-BOOST-SELECTION-EFFECT` — passes only when a real `./bin/holo fulcrum verdict <runId> boost` writes the boost touches row and the real `holo fulcrum:select` then picks the boosted candidate ahead of a higher-baseline rival, with the persisted selection payload showing a nonzero boost contribution and zero model calls.   `exercises: FUL-INFRA-014, FUL-PLAT-030, FUL-PLAT-036`

**Dark tasks:** FUL-INFRA-014 (5 pts) — Prerequisite lane/fixtures/policy work with no stranger-verbatim product surface of its own; every sprint-05 flow replay (gate steps 1–7) executes inside this lane, and the product tasks own the visible accepted/rejected outcomes those steps assert. 5 of 37 committed points, 13.5%, below the 30% ceiling.

#### Tasks

| ID | Title | Agent | Points | Wave | Status |
|---|---|---|---|---|---|
| FUL-INFRA-014 | Stand up the Sprint 05 verdict lane: isolated-Postgres operator-journey fixtures, live-service boot, and the verdict/probe surface policy | devops-engineer | 5 | A | ⬜ Pending |
| FUL-PLAT-029 | Ship the `holo fulcrum verdict` CLI journey over the inherited verdicts API | mastra-implementer | 5 | B | ⬜ Pending |
| FUL-PLAT-030 | Apply candidate-stage transitions and the verdict touches row inside the verdict transaction | mastra-implementer | 5 | C | ⬜ Pending |
| FUL-PLAT-032 | Surface the uncited-kill rejection journey end to end | mastra-implementer | 3 | C | ⬜ Pending |
| FUL-PLAT-031 | Record every verdict as a fit-vs-validity calibration signal | mastra-implementer | 3 | D | ⬜ Pending |
| FUL-PLAT-036 | Prove the boost verdict moves selection (boost→selector handoff) | mastra-implementer | 3 | D | ⬜ Pending |
| FUL-PLAT-035 | Write and render the kill retirement closeout with preserved ledger lineage | mastra-implementer | 5 | D | ⬜ Pending |
| FUL-PLAT-033 | Enforce WIP=1 on candidate active build in the verdict path | mastra-implementer | 3 | E | ⬜ Pending |
| FUL-PLAT-034 | Record reality probes and gate advance→validated on a probes row | mastra-implementer | 5 | F | ⬜ Pending |

**Waves:** A(1) → B(1) → C(2) → D(3) → E(1) → F(1) — 6 waves over 9 tasks

**Total:** 9 tasks · 37 points


#### Next Sprint Tasks

Generated by `/kb-sprint-tasks-plan` on 2026-09-10T01:22:36Z

- [FUL-INFRA-014-stand-up-the-sprint-05-verdict-lane-isolated-postgres-operator-journey-fixtures-live-service-boot-and-the-verdict-probe-surface-policy.md](./tasks/sprint-05-advance-or-retire-a-candidate-with-enforced-evidence/FUL-INFRA-014-stand-up-the-sprint-05-verdict-lane-isolated-postgres-operator-journey-fixtures-live-service-boot-and-the-verdict-probe-surface-policy.md)
- [FUL-PLAT-029-ship-the-holo-fulcrum-verdict-cli-journey-over-the-inherited-verdicts-api.md](./tasks/sprint-05-advance-or-retire-a-candidate-with-enforced-evidence/FUL-PLAT-029-ship-the-holo-fulcrum-verdict-cli-journey-over-the-inherited-verdicts-api.md)
- [FUL-PLAT-030-apply-candidate-stage-transitions-and-the-verdict-touches-row-inside-the-verdict-transaction.md](./tasks/sprint-05-advance-or-retire-a-candidate-with-enforced-evidence/FUL-PLAT-030-apply-candidate-stage-transitions-and-the-verdict-touches-row-inside-the-verdict-transaction.md)
- [FUL-PLAT-031-record-every-verdict-as-a-fit-vs-validity-calibration-signal.md](./tasks/sprint-05-advance-or-retire-a-candidate-with-enforced-evidence/FUL-PLAT-031-record-every-verdict-as-a-fit-vs-validity-calibration-signal.md)
- [FUL-PLAT-032-surface-the-uncited-kill-rejection-journey-end-to-end.md](./tasks/sprint-05-advance-or-retire-a-candidate-with-enforced-evidence/FUL-PLAT-032-surface-the-uncited-kill-rejection-journey-end-to-end.md)
- [FUL-PLAT-033-enforce-wip-1-on-candidate-active-build-in-the-verdict-path.md](./tasks/sprint-05-advance-or-retire-a-candidate-with-enforced-evidence/FUL-PLAT-033-enforce-wip-1-on-candidate-active-build-in-the-verdict-path.md)
- [FUL-PLAT-034-record-reality-probes-and-gate-advance-validated-on-a-probes-row.md](./tasks/sprint-05-advance-or-retire-a-candidate-with-enforced-evidence/FUL-PLAT-034-record-reality-probes-and-gate-advance-validated-on-a-probes-row.md)
- [FUL-PLAT-035-write-and-render-the-kill-retirement-closeout-with-preserved-ledger-lineage.md](./tasks/sprint-05-advance-or-retire-a-candidate-with-enforced-evidence/FUL-PLAT-035-write-and-render-the-kill-retirement-closeout-with-preserved-ledger-lineage.md)
- [FUL-PLAT-036-prove-the-boost-verdict-moves-selection-boost-to-selector-handoff.md](./tasks/sprint-05-advance-or-retire-a-candidate-with-enforced-evidence/FUL-PLAT-036-prove-the-boost-verdict-moves-selection-boost-to-selector-handoff.md)

#### Dependencies

- Blocks: None
- Dependent on: Sprint 04

#### PRD Coverage

- 03-functional-groups.md: Missions and Human Gate
- 07-uc-gate.md: UC-GATE-03
- 09-technical-requirements/03-data-schema.md
- 09-technical-requirements/04-api-design.md
- 09-technical-requirements/08-capability-chains.md: CAP-GATE-01
- 09-technical-requirements/09-e2e-testing.md
- 10-e2e-testing-criteria.md: T-GATE-007 through T-GATE-012
- 10-e2e-testing-criteria.md: T-CYC-009

#### Capability Coverage

- CAP-GATE-01: The legal verdict and probe CLIs reach the inherited live API and Postgres transaction, issue all four verdicts, reject invalid transitions, require cited kill and probe-before-validation, enforce WIP=1, distinguish fit from validity, apply boost to selection, and preserve ledger lineage in retirement closeout.

---
