# Gate Results: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference

## ✅ VERIFIED — recomputed `fail` == claimed `fail`; 5/5 steps recomputed; 0 discrepancies

> proof: `gate-verification.json` (`verified:true`, `method: verify-gate-evidence.sh:recompute@ef36f22263e5`)
> The claimed verdict is exactly what the raw evidence shows. **The verdict itself is FAIL — this is the sprint's documented RED-at-start state** (SPRINT.md "Before": *no deployed path can route the complete Fulcrum cycle…*). 13 of 15 tasks are pending; `holo fulcrum` is currently the inherited evidence-research alias.

- **Date / run_id:** 2026-08-31 · `2026-08-31T15:41:35Z`
- **Sprint:** sprint-01 (Fulcrum, Phase 1) — `2/15 tasks completed` per SPRINT.md at run time
- **Environment:** repo root `/Users/justinrich/Projects/holocron` · Postgres localhost:5432 (already running, reused) · LiteLLM router :4545 up but **0/17 endpoints healthy** at plan time · sprint task files all `STATUS: Backlog` vs SPRINT.md's 2 ✅
- **Exec pane:** `surface:114` (UUID `EFD7525A-084C-4E75-9ED6-A6F216FCFA21`) — commands ran visibly via `exec-step.sh`
- **UI driver:** `none` (no UI steps in this gate — all 5 steps are real-CLI/observer)
- **Command resolution:** gate entrypoint `holo fulcrum '<goal>'` → repo's shipped operator CLI `bin/holo` (root package.json `bin`), which execs `bun packages/platform/src/cli/holo.ts`. Exec bit on `bin/holo` restored during provisioning (repo tracks 100644). Bare `holo` is not on the gate shell's PATH.

## Summary

| Result | Count |
|---|---|
| ✅ Pass | 0 |
| ❌ Fail | 5 |
| 🔧 Wiring gap | 0 |

**Verdict: `fail`** (all 5 steps executed the literal planned commands — `cmd_sha` fidelity verified on every step — and every one failed its deterministic assertion). No step was skipped; nothing was substituted; no test suite was run.

## Per-Step Results

| # | Gate step | Method | Result | Evidence (log:lines) | Duration |
|---|---|---|---|---|---|
| 1 | `holo fulcrum '<gate goal>'` prints `status=committed`, `template=evidence-research`, `admission=admitted`, non-empty `candidate_id` + `dossier_path` | real-cli | ❌ fail | `step1.log:3-5` — `error code: MISSION_RUNTIME_FAILED` / `mission request failed` / `GATE1-LITERALS-MISSING`; holo-exit=1 | 1073 ms |
| 2 | Dossier at `.holocron/fulcrum/dossiers/{candidateId}.md` carries all ten literal markers (Admission/Verified quote/Belief score/Domain tier version/quote+URL/roles/models/backends/Embedding dimensions: 1024) | real-cli (observer) | ❌ fail | `step2.log:3-4` — `dossier_path=` (empty; step 1 produced none) / `GATE2-LITERALS-MISSING` | 1206 ms |
| 3 | Same `--idempotency-key fulcrum-human-gate-01 --json` twice → `"replay":true` + identical non-empty `runId`/`candidateId`/`dossierPath` | real-cli | ❌ fail | `step3.log:3-19` + `step3a.json`/`step3b.json` — both responses `{"ok":false,"errorCode":"MISSION_RUNTIME_FAILED"}`; all ids empty; `GATE3-REPLAY-MISSING` | 2083 ms |
| 4 | `--budget-usd 0.000001 --fresh --json` → `"status":"budget_exceeded"`, no candidate keys | real-cli | ❌ fail | `step4.log:3-6` — holo-exit=2, **`unknown flag: --budget-usd`**; no status payload; `GATE4-BUDGET-EXCEEDED-MISSING` | 1078 ms |
| 5 | `--claims /tmp/fulcrum-canned.json --fresh --json` → `"errorCode":"FULCRUM_CORPUS_ONLY"`, no candidate keys | real-cli | ❌ fail | `step5.log:3-11` — `--claims` currently feeds the fixture into the mission (no corpus-only rejection); `MISSION_RUNTIME_FAILED`; `GATE5-CORPUS-ONLY-MISSING` | 1079 ms |

Evidence directory: `.gate-evidence/2026-08-31T15:41:35Z/` (per-step `.log` / `.exit` / `.assertion.json` + captured `step1.stdout`, `step3a/b.json`, `step4.json`, `step5.json` — committed with the sprint, not /tmp).

## Failures

### Step 1 — the committed run (root failure; steps 2–3 inherit it)
- **expected:** exit 0 + `GATE1-LITERALS-OK` (all five literals from the gate sentence)
- **actual:** exit 1; `MISSION_RUNTIME_FAILED` / `mission request failed` within ~1 s, before any inference
- **evidence_pointer:** `step1.log:3-5`
- **HYPOTHESIS (root cause):** the fulcrum alias dispatches the inherited evidence-research template (`holo.ts:7310` `runMissionTemplate`, `instantiation=fulcrum`) and it throws an uncoded error that `missionErrorPayload` masks as `MISSION_RUNTIME_FAILED` — consistent with the RED state: FUL-PLAT-005/008/009/012 pending, no deployed path routes the typed Fulcrum cycle.
- **HYPOTHESIS (remedy):** complete sprint waves B–I (mission contract → typed cycle → commit/replay → CLI surface), then re-arm this gate. Guess: `packages/platform/src/cli/holo.ts:7273-7350` + `packages/platform/src/mission/runtime.ts`.

### Step 4 — budget flag is not implemented
- **expected:** exit 0 + `GATE4-BUDGET-EXCEEDED-OK` (`"status":"budget_exceeded"`, no candidate keys)
- **actual:** holo-exit=2, `unknown flag: --budget-usd`
- **evidence_pointer:** `step4.log:3-6`
- **HYPOTHESIS (remedy):** `--budget-usd` parsing + fixed-budget enforcement + `budget_exceeded` non-partial JSON outcome are FUL-PLAT-008 / FUL-PLAT-012 scope (both Backlog). Guess: `holo.ts` parseArgs + `packages/platform/src/fulcrum/`.

### Step 5 — canned claims are not rejected
- **expected:** exit 0 + `GATE5-CORPUS-ONLY-OK` (`"errorCode":"FULCRUM_CORPUS_ONLY"`, no candidate keys)
- **actual:** `--claims` read as a fixture and injected as `researchEvidence` (`holo.ts:7316-7319`); run then fails like step 1
- **evidence_pointer:** `step5.log:3-11`
- **HYPOTHESIS (remedy):** corpus-only rejection is FUL-PLAT-006 / FUL-PLAT-012 scope. Guess: `holo.ts:7316` claimsPath handling.

### Step 3 — replay contract absent (inherits step 1)
- expected/actual/pointers in `gate-results.json` steps[2].failure — both keyed runs die pre-ledger; FUL-PLAT-009 pending.

### Step 2 — no dossier to open (inherits step 1)
- expected/actual/pointers in `gate-results.json` steps[1].failure — no `dossier_path`; renderer FUL-PLAT-010 pending.

## Session Video

No UI steps in this gate → no video recorded (nothing to watch in a browser; the exec pane above carried the run).

## Wiring Gaps

None. All five documented steps had real, executable production entry points (`bin/holo fulcrum …`); every failure is a product-capability gap owned by pending sprint tasks, not a missing invocation.

## Run anomalies (documented for honesty)

- The **first dispatch of step 1 was a lost pane send** — the wrapper never started (no `step1.raw`; `exec-step.sh` reported `timed_out:true` at 600 s). A pane-health probe (`probe1.log`) confirmed the pane was fine, and step 1 was re-dispatched with the same `cmd_sha` and completed in 1073 ms. The successful run's evidence is what the verdict recomputes from.
- LiteLLM router health (0/17) did **not** influence this outcome — every step failed before any inference call.

## Artifacts

- Machine verdict: `gate-results.json` (verdict `fail`, `verified:true` mirror)
- Proof: `gate-verification.json` — `verified:true`, 5/5 recomputed, 0 discrepancies
- Plan (assertion manifest): `gate-plan.json`
- Raw evidence: `.gate-evidence/2026-08-31T15:41:35Z/`
