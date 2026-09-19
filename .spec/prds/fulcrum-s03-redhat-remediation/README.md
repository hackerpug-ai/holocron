---
title: Fulcrum Sprint-03 Red-Hat Remediation
version: 1.0.0
scope_posture: full
pr_sequencing: true
source: review
depends_on: fulcrum
---

# Fulcrum Sprint-03 Red-Hat Remediation — PRD

Remediate the functional defects an adversarial red-hat review found in the
sprint-03 implementation (`.spec/reviews/red-hat-2026-09-19T035653Z.md`). Every
task here closes one or more root-cause changes (`CHG-NNN`) from that review and
is scoped to `packages/platform`, where Fulcrum runs in-process with Mastra,
Hono, and Postgres.

## Why

Sprint-03 was marked `Completed` on a "gate VERIFIED pass", but its own
committed artifacts contradict that: `gate-steps.log` records 11 of 18
human-testing-gate steps as FAIL while `gate-results.json` records 18/18 pass
with substituted evidence. The review isolated the functional root causes:

1. `holo fulcrum '<goal>'` never resolves or executes the applied mission's
   fitness contract — mission selection is hardcoded to the shared
   `evidence-research` template (CHG-001).
2. The contract's `sourceRules` (ban-list / courtesy delay) and `cadence` are
   silently discarded on edit, and a later `mission-apply` reverts an operator
   `tier-add` (CHG-003).
3. `reassay` is non-transactional and overwrites the prior admission decision
   in place (CHG-004).
4. `belief_scores.score` carries two incompatible definitions (claim grade vs
   component sum) (CHG-005).
5. Dossier regeneration throws mission-wide when a candidate lacks a
   prior-generation score, failing `holo fulcrum` after a successful run
   (CHG-006).
6. `contractVersion` is a derived `weight+tier-1` arithmetic that drifts
   (CHG-007); the reconsider set is duplicated and unpersisted (CHG-008);
   `tier-add` is racy with no DB guard (CHG-009); the admission policy picks an
   arbitrary component (CHG-010); rescore clamps before the leader comparison
   (CHG-011); template registration is non-atomic with the ladder (CHG-012).

## Locked decisions

| Question | Decision |
|---|---|
| CHG-001 depth | **Mission binding (A)** — the run carries the active `missionId` in `args_json` + idempotency key; distinguishability proven per-mission. NOT mission-scoped template keys (keeps FUL-PLAT-005 AC-5's pinned shared template). |
| Ladder carry-forward | **Fail-closed** — a re-apply that omits an active-ladder domain throws `FULCRUM_LADDER_DOMAIN_DROPPED` unless the explicit `--replace-ladder` override is passed. |
| Reassay score rows | **`score_source` discriminator** — keeps FUL-PLAT-018 AC-1's "new belief_scores row" clause; readers filter it out of candidate-score reads. |
| LOW items | Included (T3 atomic registration, T6 raw-score comparison). |

## Schema notes

- `belief_scores` is append-only (trigger in migration 0041), so migration 0050
  must NOT UPDATE legacy rows. New rows are stamped explicitly by writers;
  readers additionally treat `components_json IS NULL` rows as legacy
  claim-grade equivalents.
- Migrations 0046–0049 are already taken; new migrations are **0050** and
  **0051**.

## Tasks (11, five waves)

### Wave A — Schema substrate
- **T1 — Migrations 0050 + 0051** (closes CHG-007, CHG-009; substrate for T4–T6, T8)
  - `0050_fulcrum_contract_generation.sql`: `mission_contract_generations(mission_id text PK, generation int NOT NULL)`, backfilled `weight + tier − 1`; `weight_versions.source_rules_json` / `cadence_json`; `belief_scores.score_source` / `score_raw`; `mission_reconsider_sets`.
  - `0051_domain_tier_uniqueness.sql`: unique indexes on `domain_tier_versions(mission_id, version)` and `domain_tiers(domain_tier_version_id, registrable_domain)`.
  - Verify: post-`tier-add`, new score rows stamp the unchanged generation; concurrent tier-adds → 1 row + 1 typed refusal.

### Wave B — Compile service
- **T2 — Governance-aware apply + ladder guard** (closes CHG-003): fold `sourceRules`/`cadence` into the delta key and persist them; fail-closed on dropped ladder domains unless `--replace-ladder`.
- **T3 — Atomic template+ladder registration** (closes CHG-012): thread the ladder tx into `registerCompiledMissionTemplate`.

### Wave C — Reassay / rescore
- **T4 — Transactional, append-only reassay** (closes CHG-004): `sql.begin` around the loop; `admissionHistory` append instead of in-place `admission` replace; skip no-change writes.
- **T5 — One score definition + per-component policy** (closes CHG-005, CHG-010): `score_source` stamps; readers exclude claim-grade rows; policy resolved per `claims.component`.
- **T6 — Raw-score leader comparison** (closes CHG-011): persist `score_raw`; compare raw values.

### Wave D — Renderers
- **T7 — Per-candidate score history** (closes CHG-006): prior = candidate's own latest row under an older generation; render `(none — no prior generation recorded)` instead of throwing; fix "latest claim" ordering.
- **T8 — Persisted reconsider set** (closes CHG-008): rescore writes `mission_reconsider_sets`; brief reads it; delete the duplicated algorithm.

### Wave E — CLI honesty + gate reconciliation
- **T9 — Mission binding + `brief written:`** (closes CHG-001, half of CHG-002): `runMissionTemplate` gains `missionId`; `fulcrum:brief` prints `brief written: <relpath>`.
- **T10 — Gate truth** (closes CHG-002, F-002): correct SPRINT.md oracles; re-run all 18 gate steps; regenerate `gate-steps.log` + `gate-results.json` in agreement.
- **T11 — Deploy** (AGENTS.md mandate): `stage-holocron-release.sh` → `deploy:apply` → live verify (migrations applied, `deploy:verify --portable`).

**Order:** T1 → (T2 ∥ T3) → (T4, T5+T6) → (T7 ∥ T8) → T9 → T10 → T11.
**Agents:** mastra-implementer/reviewer for T1–T9; devops-engineer for T11.
**TDD:** every task red-first, ACs derived from its Verify column.

## Where this code lives

All production work stays in `packages/platform`. Commands run from the monorepo
root through `./bin/holo`. No new package; no writes to `.spec/prd/` (singular);
no network disruption as a test technique.

## Source of truth

Findings and change set: `.spec/reviews/red-hat-2026-09-19T035653Z.md`.
Downstream `ROADMAP.md` and `tasks/` are generated by the kb pipeline
(`/kb-sprint-plan` → `/kb-sprint-tasks-plan`).
