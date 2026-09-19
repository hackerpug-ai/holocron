---
roadmap: 1
project: "Fulcrum Sprint-03 Red-Hat Remediation"
generated: 2026-09-19T04:20:00Z
prd: .spec/prds/fulcrum-s03-redhat-remediation/README.md
sprint_count: 4
commit_horizon: 4
pr_sequencing: true
---

# Sprint Roadmap: Fulcrum Sprint-03 Red-Hat Remediation

## Overview

**Sprints:** 4 (4 committed)
**Total Tasks:** 12 (committed sprints)
**Current Sprint:** Sprint 01 — planned; execution not started.

> Remediation of the functional defects a red-hat review found in sprint-03.
> Findings regrouped by the user-observable CLI behavior they repair — never
> one-sprint-per-finding. Findings/changes: `.spec/reviews/red-hat-2026-09-19T035653Z.md`.

> **Substrate already landed** (committed, not re-planned as tasks): migration
> 0050 (`mission_contract_generations`, `weight_versions.source_rules_json`/
> `cadence_json`, `belief_scores.score_source`/`score_raw`,
> `mission_reconsider_sets`) and migration 0051 (unique indexes on
> `domain_tier_versions`/`domain_tiers`), applied to `holocron_nonprod`.
> Sprints 01–03 consume these columns/tables.

> PR sequencing enabled. Lifecycle: 🔵 Planned → 🟠 In flight → 🟣 In review →
> ✅ Completed → 🔴 Blocked.

## Sprint Sequence

| # | Milestone | Sprint | Gate | Tasks | Dependencies | Status | Branch | PR |
|---|-----------|--------|------|-------|--------------|--------|--------|----|
| 1 | — | [Sprint 01: Contract edits version the full contract and never silently drop policy](#sprint-01-contract-edits-version-full-contract) | An operator re-applying a governance-only change sees a new `weight_version`, and re-applying the unchanged contract after a `tier-add` is refused with `FULCRUM_LADDER_DOMAIN_DROPPED` naming the dropped domain. | 3 | — | 🔵 Planned | `—` | — |
| 2 | — | [Sprint 02: Reassay and rescore append consistent, raw-comparable score history](#sprint-02-reassay-rescore-consistent-history) | The brief's `Reconsider` lists exactly the rescore-persisted set, and a second reassay with no ladder change admits nothing new. | 4 | Sprint 01 | 🔵 Planned | `—` | — |
| 3 | — | [Sprint 03: holo fulcrum '<goal>' runs the applied mission and the dossier renders without crashing](#sprint-03-holo-fulcrum-runs-applied-mission) | `holo fulcrum '<goal>'` commits the applied mission's own contract with a `dossier_path=`, and `fulcrum:brief` prints `brief written: <relpath>`. | 2 | Sprint 01, Sprint 02 | 🔵 Planned | `—` | — |
| 4 | — | [Sprint 04: Make the sprint-03 gate truthful and deploy the fixed platform live](#sprint-04-gate-truth-and-deploy) | The deployed release returns `status=completed` + non-empty `dossier_path=` on the holocron host, and `gate-steps.log`/`gate-results.json` agree. | 3 | Sprint 03 | 🔵 Planned | `—` | — |

---

## Per-Sprint Details

### Sprint 01: Contract edits version the full contract and never silently drop policy

**Sequence:** 1
**Timeline:** Phase 1
**Status:** Planned
**Fidelity:** committed
**Proposed by:** mastra-planner
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** An operator who re-applies a contract that changed only its governance (ban-list / courtesy delay / cadence) sees `holo fulcrum:mission-apply` print a new `weight_version`, and who re-applies the unchanged contract after a `fulcrum:tier-add` is refused with `FULCRUM_LADDER_DOMAIN_DROPPED` naming the dropped domain instead of silently reverting it.
**Entrypoint:** `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1`
**Before:** Re-applying a contract whose only edit is `sourceRules.banList` prints the SAME `weight_version` and exits 0 (a silent no-op — the governance fields are never persisted), and re-applying the unchanged v1 contract after `fulcrum:tier-add sleep-discipline plos.org academic 0.8` silently reverts the ladder (prints a fresh `domain_tier_version` that drops `plos.org`) with no refusal.
**Demonstrates:** mission-apply-versions-full-contract, tier-add-survives-reapply

**Test Steps:** *(as many as coverage requires — no numeric cap; each runnable by a stranger verbatim)*
1. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1` — exits 0 and prints `mission=sleep-discipline contract_version=<n> weight_version=<n> domain_tier_version=<n>`.   `exercises: RMED-A1`
2. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/governance-edit` — exits 0 and prints a `weight_version` exactly one greater than the previous step's `weight_version` (a governance-only edit advances the version; it is not a no-op).   `exercises: RMED-A1`
3. Run `./bin/holo fulcrum:tier-add sleep-discipline plos.org academic 0.8` — exits 0 and prints `domain_tier_version=<n> domain=plos.org tier=academic`.   `exercises: RMED-A2`
4. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1 --json` (no `--replace-ladder`) — exits non-zero and prints a JSON body with `"code": "FULCRUM_LADDER_DOMAIN_DROPPED"` whose `error` names `plos.org`.   `exercises: RMED-A2`
5. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1 --replace-ladder` — exits 0 and prints `domain_tier_version=<n>` (an explicit ladder replacement succeeds).   `exercises: RMED-A2`
6. First contact — in a fresh terminal on your own machine with `holocron_nonprod` as it is, run `./bin/holo fulcrum:tier-add sleep-discipline pubmed.ncbi.nlm.nih.gov official 0.9`, then run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1 --json` without `--replace-ladder`, and stop there. Promise (mission-apply-versions-full-contract): "an operator re-applying a contract changed only in governance sees a new weight_version, and re-applying the unchanged contract after a tier-add is refused with FULCRUM_LADDER_DOMAIN_DROPPED naming the dropped domain instead of silently reverting it."   `exercises: RMED-A2`

**Dark tasks:** RMED-A3 (3 pts) — atomic registration is only observable under a forced mid-apply failure; the happy-path CLI output is unchanged. 3 of 13 committed points (23%), below the 30% ceiling.

#### Tasks

| ID | Title | Agent | Points | Wave | Status |
| ---- | ------- | ------- | -------- | ------ | -------- |
| RMED-A1 | Fold sourceRules and cadence into the contract delta key and persist them | mastra-implementer | 5 | A | ⬜ Pending |
| RMED-A2 | Carry the active ladder forward and fail-closed on dropped domains | mastra-implementer | 5 | B | ⬜ Pending |
| RMED-A3 | Register the template inside the ladder transaction | mastra-implementer | 3 | C | ⬜ Pending |

**Waves:** A(1) → B(1) → C(1) — 3 waves over 3 tasks

#### Dependencies

- Blocks: Sprint 02, Sprint 03
- Dependent on: None

#### PRD Coverage

- .spec/prds/fulcrum-s03-redhat-remediation/README.md
- .spec/reviews/red-hat-2026-09-19T035653Z.md: CHG-003, CHG-012

#### Capability Coverage

- No CAP-* chains in this remediation. Closes red-hat changes CHG-003 (governance delta + ladder fail-closed) and CHG-012 (atomic registration).

---

### Sprint 02: Reassay and rescore append consistent, raw-comparable score history

**Sequence:** 2
**Timeline:** Phase 2
**Status:** Planned
**Fidelity:** committed
**Proposed by:** mastra-planner
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** After `holo fulcrum:reassay sleep-discipline` and `holo fulcrum:rescore sleep-discipline`, the `holo fulcrum:brief sleep-discipline` Reconsider section lists exactly the candidates the rescore persisted, and a second reassay with no ladder change admits nothing new.
**Entrypoint:** `./bin/holo fulcrum:reassay sleep-discipline`
**Before:** `reassay` writes a single claim's admission grade into `belief_scores.score` (a second, incompatible definition vs rescore's component sum), is non-transactional, and overwrites the prior admission decision in place; `rescore` clamps before the leader comparison so a raw-negative retired candidate is never reconsidered; and the brief recomputes the reconsider set independently instead of consuming what rescore produced.
**Demonstrates:** reassay-append-only-idempotent, rescore-raw-comparable-history, brief-consumes-persisted-reconsider-set

**Test Steps:** *(as many as coverage requires — no numeric cap; each runnable by a stranger verbatim)*
1. With a mission seeded by the sprint-03 harness (apply the sleep-discipline ladder, seed one candidate with an admitted `demand`/`support` claim and one candidate with a `domain_unclassified` provisional claim, as the `tier-reassay` integration flow does against real `holocron_nonprod`), run `./bin/holo fulcrum:reassay sleep-discipline --json` — exits 0 and prints `reassayed=<n> admitted=<k>` with `admitted` greater than zero.   `exercises: RMED-B1`
2. Run `./bin/holo fulcrum:reassay sleep-discipline` a second time with no ladder change — exits 0 and prints `reassayed=<n> admitted=0` (the admitted decision is not re-flipped or overwritten).   `exercises: RMED-B1`
3. Run `./bin/holo fulcrum:rescore sleep-discipline --json` — exits 0 and prints `rescored=<n> inference_calls=0` with a `reconsiderSet` array and per-candidate `score` plus an unclamped `score_raw` field.   `exercises: RMED-B2`
4. Run `./bin/holo fulcrum:brief sleep-discipline --json` — exits 0; its `sectionLineCounts.Reconsider` is non-zero and the brief markdown's `## Reconsider` entries name exactly the candidate ids in the previous rescore step's `reconsiderSet` (not an independent recomputation).   `exercises: RMED-B3, RMED-B4`
5. Run `./bin/holo fulcrum:brief sleep-discipline --json` before any rescore (immediately after reassay) — the candidate score reads come only from component-sum rows: a candidate with only a reassay `claim_grade` row is not listed as a Mover and shows `components 0` in the seed pool.   `exercises: RMED-B3`
6. First contact — in a fresh terminal on your own machine with `holocron_nonprod` as it is, run `./bin/holo fulcrum:rescore sleep-discipline --json`, then `./bin/holo fulcrum:brief sleep-discipline --json`, and stop there. Promise (brief-consumes-persisted-reconsider-set): "the brief's Reconsider section lists exactly the candidates the rescore persisted, not an independent recomputation."   `exercises: RMED-B4`

**Dark tasks:** None. Every task is exercised by at least one stranger-verbatim product step.

#### Tasks

| ID | Title | Agent | Points | Wave | Status |
| ---- | ------- | ------- | -------- | ------ | -------- |
| RMED-B1 | Make reassay transactional, per-component, and append-only on the admission decision | mastra-implementer | 5 | A | ⬜ Pending |
| RMED-B2 | Persist and compare the raw score for the reconsider set | mastra-implementer | 3 | A | ⬜ Pending |
| RMED-B3 | Stamp and filter one score definition with a score_source discriminator | mastra-implementer | 5 | B | ⬜ Pending |
| RMED-B4 | Persist one reconsider set and consume it from the brief | mastra-implementer | 3 | C | ⬜ Pending |

**Waves:** A(2) → B(1) → C(1) — 3 waves over 4 tasks

#### Dependencies

- Blocks: Sprint 03
- Dependent on: Sprint 01

#### PRD Coverage

- .spec/prds/fulcrum-s03-redhat-remediation/README.md
- .spec/reviews/red-hat-2026-09-19T035653Z.md: CHG-004, CHG-005, CHG-008, CHG-010, CHG-011

#### Capability Coverage

- No CAP-* chains in this remediation. Closes red-hat changes CHG-004 (transactional reassay), CHG-005 (score_source), CHG-008 (persisted reconsider set), CHG-010 (per-component policy), CHG-011 (raw leader comparison).

---

### Sprint 03: holo fulcrum '<goal>' runs the applied mission and the dossier renders without crashing

**Sequence:** 3
**Timeline:** Phase 3
**Status:** Planned
**Fidelity:** committed
**Proposed by:** mastra-planner
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** An operator who applies the sleep-discipline mission and runs `holo fulcrum '<goal>'` sees the run commit with that mission's own contract and a `dossier_path=` printed, and `holo fulcrum:brief sleep-discipline` prints `brief written: <relpath>`.
**Entrypoint:** `./bin/holo fulcrum '<goal>' --claims packages/platform/tests/fixtures/research/claims.json --components 2`
**Before:** `holo fulcrum '<goal>'` hardcodes `templateKey:'evidence-research'` and never resolves the applied mission's compiled contract, so every mission runs the identical evidence-research definition; dossier regeneration throws mission-wide and exits 1 (no `status=`/`dossier_path=` printed) when any candidate has a current-generation score but no prior-generation score; and `holo fulcrum:brief` prints `brief: <path>` but the string `brief written:` exists nowhere in the binary.
**Demonstrates:** holo-fulcrum-runs-applied-mission, dossier-renders-per-candidate-history, brief-written-stdout

**Test Steps:** *(as many as coverage requires — no numeric cap; each runnable by a stranger verbatim)*
1. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1` — exits 0 and prints `mission=sleep-discipline`.   `exercises: RMED-C2`
2. Run `./bin/holo fulcrum 'sleep-discipline goal' --claims packages/platform/tests/fixtures/research/claims.json --components 2` — exits 0 and prints `missionId: sleep-discipline` plus `status=completed` (the run consumes the applied mission's compiled contract, not a hardcoded evidence-research template).   `exercises: RMED-C2`
3. Run the same `holo fulcrum '<goal>'` for a mission whose candidate has a score only at the current contract generation — exits 0 and prints `dossier_path=.holocron/fulcrum/dossiers/sleep-discipline.md` (the dossier renders a per-candidate `(none — no prior generation recorded)` marker instead of throwing mission-wide).   `exercises: RMED-C1`
4. Run `./bin/holo fulcrum:brief sleep-discipline` — exits 0 and prints a line `brief written: .holocron/fulcrum/briefs/<YYYY-MM-DD>.md` (the literal `brief written:` string, not the old `brief:` field).   `exercises: RMED-C2`
5. First contact — in a fresh terminal on your own machine with `holocron_nonprod` as it is, run `./bin/holo fulcrum '<your-goal>' --claims packages/platform/tests/fixtures/research/claims.json --components 2` and then `./bin/holo fulcrum:brief sleep-discipline`, stopping there. Promise (holo-fulcrum-runs-applied-mission): "holo fulcrum '<goal>' runs the applied mission's own contract and the dossier renders without crashing."   `exercises: RMED-C1, RMED-C2`

**Dark tasks:** None. Every task is exercised by at least one stranger-verbatim product step.

#### Tasks

| ID | Title | Agent | Points | Wave | Status |
| ---- | ------- | ------- | -------- | ------ | -------- |
| RMED-C1 | Resolve the dossier prior score per candidate instead of throwing mission-wide | mastra-implementer | 5 | A | ⬜ Pending |
| RMED-C2 | Bind the applied mission's contract and print `brief written:` | mastra-implementer | 5 | A | ⬜ Pending |

**Waves:** A(2) — 1 wave over 2 tasks

#### Dependencies

- Blocks: Sprint 04
- Dependent on: Sprint 01, Sprint 02

#### PRD Coverage

- .spec/prds/fulcrum-s03-redhat-remediation/README.md
- .spec/reviews/red-hat-2026-09-19T035653Z.md: CHG-001, CHG-002 (brief written: half), CHG-006

#### Capability Coverage

- No CAP-* chains in this remediation. Closes red-hat changes CHG-001 (mission binding), CHG-006 (per-candidate dossier history), and the `brief written:` half of CHG-002.

---

### Sprint 04: Make the sprint-03 gate truthful and deploy the fixed platform live

**Sequence:** 4
**Timeline:** Phase 4
**Status:** Planned
**Fidelity:** committed
**Proposed by:** devops-engineer
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** A human running `./bin/holo fulcrum 'Which sleep-discipline intervention improves next-day cognitive performance fastest?' --components 2 --claims packages/platform/tests/fixtures/research/claims.json --fresh` on the holocron host against the freshly deployed release observes `status=completed` and a non-empty `dossier_path=`, the one proof that the redeployed fix — not the stale schema — is live on the canonical host.
**Entrypoint:** `./bin/holo fulcrum 'Which sleep-discipline intervention improves next-day cognitive performance fastest?' --components 2 --claims packages/platform/tests/fixtures/research/claims.json --fresh`
**Before:** The sprint-03 gate is recorded `verdict: pass, steps_passed: 18` while its own `gate-steps.log` records 11/18 steps FAIL and `gate-results.json` stores substituted evidence — step 11 claims `brief written:`, a string the binary never emitted, and steps 2/6 promise `status=committed` when the run status enum is `completed`. The functional fixes exist only in the laptop clone; the holocron host still serves the stale schema.
**Demonstrates:** gate-truth, deploy-verify

**Test Steps:** *(as many as coverage requires — no numeric cap; each runnable by a stranger verbatim)*
1. Run `./bin/holo fulcrum 'Which sleep-discipline intervention improves next-day cognitive performance fastest?' --components 2 --claims packages/platform/tests/fixtures/research/claims.json --fresh` — stdout contains `status=completed` and a non-empty `dossier_path=` (the corrected step-2/6 oracle, no longer `status=committed`).   `exercises: RMED-DEPLOY-01`
2. Run `./bin/holo fulcrum:reassay sleep-discipline` — stdout prints `reassayed=<n> admitted=<n>` with `<n>` equal to the corrected step-5 oracle now written in SPRINT.md.   `exercises: RMED-DEPLOY-01, RMED-DEPLOY-02`
3. Run `./bin/holo fulcrum:rescore sleep-discipline` — stdout prints `rescored=<n> inference_calls=0` with `<n>` equal to the corrected step-10 oracle and `inference_calls=0`.   `exercises: RMED-DEPLOY-01, RMED-DEPLOY-02`
4. Run `./bin/holo fulcrum:brief sleep-discipline` — stdout contains `brief written: .holocron/fulcrum/briefs/`.   `exercises: RMED-DEPLOY-01`
5. With `DATABASE_URL` loaded from `.env` (`set -a; source .env; set +a`), run `psql "$DATABASE_URL" -tAc "select count(*) from pg_indexes where indexname in ('domain_tier_versions_mission_version_uidx','domain_tiers_version_domain_uidx')"` — prints `2` (migration 0051 applied).   `exercises: RMED-DEPLOY-02`
6. Run `./bin/fulcrum-second-mission-gate.sh` — prints `T-GATE-003: PASS engine_diff_files=0 missions_committed=2`.   `exercises: RMED-DEPLOY-02`
7. Run `grep -c 'status=FAIL' .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/gate-steps.log` — prints `0`; then run `jq -r .verdict .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/gate-results.json` — prints `pass`.   `exercises: RMED-DEPLOY-02`
8. On the holocron host, run `scripts/stage-holocron-release.sh --source-revision "$(git rev-parse HEAD)" --out ".tmp/DEPLOY-gate-truth-and-deploy/stage-$(git rev-parse --short HEAD)" --previous-image "$(docker inspect holocron-production-mastra-1 --format '{{.Config.Image}}')"` — exits 0 and writes `image-lock.json` under the stage directory.   `exercises: RMED-DEPLOY-03`
9. On the holocron host, run `export HOLO_SECRET_STORE_ROOT="$HOME/Projects/holocron/services/platform/config"; bun services/platform/src/cli/holo.ts deploy:apply --authorize --release .tmp/DEPLOY-gate-truth-and-deploy/stage-$(git rev-parse --short HEAD)/image-lock.json --base-url "https://holocron.tail011a51.ts.net:44111" --target holocron --json` — exits 0 and prints a deploy record with non-empty `imageDigest` and `sourceRevision` (migrations 0050/0051 applied to the host DB).   `exercises: RMED-DEPLOY-03`
10. On the holocron host, run `bun services/platform/src/cli/holo.ts deploy:verify --portable --json` — exits 0 and prints `"ok": true` with `serve_health_status` 200.   `exercises: RMED-DEPLOY-03`
11. First contact — on the holocron host, run `./bin/holo fulcrum 'Which sleep-discipline intervention improves next-day cognitive performance fastest?' --components 2 --claims packages/platform/tests/fixtures/research/claims.json --fresh` against the freshly deployed release — observe `status=completed` and a non-empty `dossier_path=` returned by the deployed service, the person's own launch of the redeployed product on the canonical host.   `exercises: RMED-DEPLOY-03`

**Dark tasks:** None. Every task is exercised by at least one stranger-verbatim product step.

#### Tasks

| ID | Title | Agent | Points | Wave | Status |
| ---- | ------- | ------- | -------- | ------ | -------- |
| RMED-DEPLOY-01 | Correct SPRINT.md oracles to real product output | devops-engineer | 3 | A | ⬜ Pending |
| RMED-DEPLOY-02 | Re-run the 18-step human gate and regenerate gate-steps.log + gate-results.json in agreement | devops-engineer | 8 | B | ⬜ Pending |
| RMED-DEPLOY-03 | Stage + apply + verify the release on the holocron host (db:migrate 0050/0051 inclusive) | devops-engineer | 5 | C | ⬜ Pending |

**Waves:** A(1) → B(1) → C(1) — 3 waves over 3 tasks

#### Dependencies

- Blocks: None
- Dependent on: Sprint 03

#### PRD Coverage

- .spec/prds/fulcrum-s03-redhat-remediation/README.md
- .spec/reviews/red-hat-2026-09-19T035653Z.md: CHG-002, F-002
- AGENTS.md Deploy Policy

#### Capability Coverage

- No CAP-* chains in this remediation. Closes red-hat change CHG-002 (gate oracles) and finding F-002 (gate artifact reconciliation), and owns the server deploy (AGENTS.md Deploy Policy).
