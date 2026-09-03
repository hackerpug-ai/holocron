# Gate Results: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference

## ✅ VERIFIED — recomputed `fail` == claimed `fail`; 5/5 steps recomputed; 0 discrepancies

> proof: `gate-verification.json` (`verified:true`, `method: verify-gate-evidence.sh:recompute@cb1de9eef49f`)
> The claimed verdict is exactly what the raw evidence shows. **The verdict itself is FAIL** — this is still the sprint's documented RED-at-start state (SPRINT.md "Before": *no deployed path can route the complete Fulcrum cycle…*). FUL-FIX-001/020/002/021/003/004 landed; FUL-PLAT-002 through FUL-PLAT-012 and FUL-INFRA-002/003 remain pending. `holo fulcrum` is still the inherited evidence-research alias.

- **Date / run_id:** 2026-09-03 · `2026-09-03T19:31:58Z`
- **Sprint identity:** `/Users/justinrich/Projects/holocron/.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference` (`sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference`)
- **Environment:** repo root `/Users/justinrich/Projects/holocron` · Postgres localhost:5432 (already running, reused) · LiteLLM router :4545 healthy with 11 models · local oMLX :8003 listening
- **Exec pane:** `surface:248` (UUID `5F6A2173-B53E-43D5-8534-C3C567012D24`) — commands ran visibly via `exec-step.sh`
- **QA surface:** `23E853A5-1702-46DF-BF0F-49A0CC9C54CA`
- **UI driver:** `none` (no UI steps — all 5 steps are real-CLI / observer)
- **Command resolution:** gate entrypoint `holo fulcrum '<goal>'` → repo's shipped operator CLI `bin/holo` (root package.json `bin`), which execs `bun packages/platform/src/cli/holo.ts`. Bare `holo` is not on the gate shell PATH.

## Summary

| Result | Count |
|---|---|
| ✅ Pass | 0 |
| ❌ Fail | 5 |
| 🔧 Wiring gap | 0 |

**Verdict: `fail`** (all 5 steps executed the literal planned commands — `cmd_sha` fidelity verified on every step — and every one failed its deterministic assertion). No step was skipped; nothing was substituted; no test suite was run.

## Per-Step Results

| # | Gate step | Method | Result | Evidence | Duration |
|---|---|---|---|---|---|
| 1 | `holo fulcrum '<gate goal>'` prints `status=committed`, `template=evidence-research`, `admission=admitted`, non-empty `candidate_id` + `dossier_path` | real-cli | ❌ fail | `step1.log` — `error code: MISSION_RUNTIME_FAILED` / `mission request failed` / `GATE1-LITERALS-MISSING`; holo-exit=1 | 2148 ms |
| 2 | Dossier at `.holocron/fulcrum/dossiers/{candidateId}.md` carries Admission / Verified quote / Belief score / Domain tier / quote+URL / roles / models / backends / Embedding dimensions: 1024 | real-cli (observer) | ❌ fail | `step2.log` — `dossier_path=` (empty; step 1 produced none) / `GATE2-LITERALS-MISSING` | 1125 ms |
| 3 | Same `--idempotency-key fulcrum-human-gate-01 --json` twice → `"replay":true` + identical non-empty `runId` / `candidateId` / `dossierPath` | real-cli | ❌ fail | `step3.log` + `step3a.json`/`step3b.json` — both `{ok:false, errorCode:MISSION_RUNTIME_FAILED}`; ids empty; `GATE3-REPLAY-MISSING` | 2157 ms |
| 4 | `--budget-usd 0.000001 --fresh --json` → `"status":"budget_exceeded"`, no candidate keys | real-cli | ❌ fail | `step4.log` — holo-exit=2, **`unknown flag: --budget-usd`**; `GATE4-BUDGET-EXCEEDED-MISSING` | 1138 ms |
| 5 | `--claims /tmp/fulcrum-canned.json --fresh --json` → `"errorCode":"FULCRUM_CORPUS_ONLY"`, no candidate keys | real-cli | ❌ fail | `step5.log` — `--claims` still injected; `MISSION_RUNTIME_FAILED`; `GATE5-CORPUS-ONLY-MISSING` | 1139 ms |

Evidence directory: `.gate-evidence/2026-09-03T19:31:58Z/` (per-step `.log` / `.exit` / `.assertion.json` + captured `step1.stdout`, `step3a/b.json`, `step4.json`, `step5.json` — committed with the sprint, not `/tmp`).

## Failures

### Step 1 — the committed run (root failure; steps 2–3 inherit it)

- **expected:** exit 0 + `GATE1-LITERALS-OK` (all five literals from the gate sentence)
- **actual:** exit 1; `MISSION_RUNTIME_FAILED` / `mission request failed` within ~2 s, before any inference
- **evidence_pointer:** `step1.log:3-6`; `step1.stdout`
- **HYPOTHESIS (root cause):** the fulcrum alias dispatches the inherited evidence-research template (`holo.ts` `runMissionTemplate`, `instantiation=fulcrum`) and it throws an uncoded error that `missionErrorPayload` masks as `MISSION_RUNTIME_FAILED` — consistent with the RED state: FUL-PLAT-005/008/009/012 pending, no deployed path routes the typed Fulcrum cycle.
- **HYPOTHESIS (remedy):** complete sprint waves B–I (mission contract → typed cycle → commit/replay → CLI surface), then re-arm this gate. Guess: `packages/platform/src/cli/holo.ts` fulcrum case + `packages/platform/src/mission/runtime.ts`.

### Step 4 — budget flag is not implemented

- **expected:** exit 0 + `GATE4-BUDGET-EXCEEDED-OK` (`"status":"budget_exceeded"`, no candidate keys)
- **actual:** holo-exit=2, `unknown flag: --budget-usd`
- **evidence_pointer:** `step4.log`; `step4.json`
- **HYPOTHESIS (remedy):** `--budget-usd` parsing + fixed-budget enforcement + `budget_exceeded` non-partial JSON outcome are FUL-PLAT-008 / FUL-PLAT-012 scope (both pending). Guess: `holo.ts` parseArgs + `packages/platform/src/fulcrum/`.

### Step 5 — canned claims are not rejected

- **expected:** exit 0 + `GATE5-CORPUS-ONLY-OK` (`"errorCode":"FULCRUM_CORPUS_ONLY"`, no candidate keys)
- **actual:** `--claims` read as a fixture and injected as `researchEvidence`; run then fails like step 1
- **evidence_pointer:** `step5.log`; `step5.json`
- **HYPOTHESIS (remedy):** corpus-only rejection is FUL-PLAT-006 / FUL-PLAT-012 scope. Guess: `holo.ts` claimsPath handling.

### Step 3 — replay contract absent (inherits step 1)

- Both keyed runs die pre-ledger; FUL-PLAT-009 pending.

### Step 2 — no dossier to open (inherits step 1)

- No `dossier_path`; renderer FUL-PLAT-010 pending.

## Session Video

No UI steps in this gate → no video recorded (nothing to watch in a browser; the exec pane above carried the run).

## Wiring Gaps

None. All five documented steps had real, executable production entry points (`bin/holo fulcrum …`); every failure is a product-capability gap owned by pending sprint tasks, not a missing invocation.

## Run anomalies (documented for honesty)

- The first setup send to the exec pane landed *before* the login shell finished (`Last login` overwrote it; `pane-ready` timed out at 20 s). Setup was re-sent after the prompt appeared (`GATE-PANE-READY`), then every gate step ran. The successful runs' evidence is what the verdict recomputes from.
- LiteLLM router health (11 models) did **not** influence this outcome — every step failed before any inference call.

## Artifacts

- Machine verdict: `gate-results.json` (verdict `fail`, `verified:true` mirror)
- Proof: `gate-verification.json` — `verified:true`, 5/5 recomputed, 0 discrepancies
- Plan (assertion manifest): `gate-plan.json`
- Raw evidence: `.gate-evidence/2026-09-03T19:31:58Z`

## Human Testing Steps

These are the same five steps this run executed, written so a stranger can replay them.

### Pre-steps

Complete these ONCE before testing:

- [ ] Work from the holocron repo root: `/Users/justinrich/Projects/holocron`
- [ ] Confirm Postgres is listening on 5432: `lsof -nP -iTCP:5432 -sTCP:LISTEN` — expect a `postgres` LISTEN line
- [ ] Confirm the LiteLLM router is up: `curl -sf http://127.0.0.1:4545/health/readiness` — expect `"status":"healthy"`
- [ ] Confirm `bin/holo` is executable: `ls -l bin/holo`
- [ ] Load operator secrets (do not print values): `set -a; [ -f .env ] && . ./.env; set +a; export HOLOCRON_SECRETS_PATH=/Users/justinrich/Projects/holocron/packages/platform/config/secrets.yaml`

### Step-by-Step Instructions

**Step 1: Committed dossier run**
```bash
# From directory: /Users/justinrich/Projects/holocron
bin/holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin'

# Expected output (this run, 2026-09-03):
# error code: MISSION_RUNTIME_FAILED
# mission request failed
# (exit 1)
#
# Expected output when the sprint is actually done:
# status=committed
# template=evidence-research
# admission=admitted
# candidate_id=<non-empty>
# dossier_path=<non-empty>
```

**Step 2: Open the named dossier**
```bash
# From directory: /Users/justinrich/Projects/holocron
# Use the dossier_path printed in Step 1.
cat .holocron/fulcrum/dossiers/{candidateId}.md

# Expected output when the sprint is done: the file contains
# Admission: admitted
# Verified quote: true
# Belief score: <number>
# Domain tier version: <number>
# divergent and convergent
# distinct model identities
# inference1 or inference2
# a source URL
# Embedding dimensions: 1024
#
# This run: dossier_path was empty because Step 1 did not commit.
```

**Step 3: Idempotent replay**
```bash
# From directory: /Users/justinrich/Projects/holocron
bin/holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --idempotency-key fulcrum-human-gate-01 --json
bin/holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --idempotency-key fulcrum-human-gate-01 --json

# Expected output (this run): both
# {"ok":false,"errorCode":"MISSION_RUNTIME_FAILED",...}
#
# Expected output when the sprint is done: second response contains
# "replay": true
# and the same non-empty runId, candidateId, dossierPath as the first.
```

**Step 4: Budget exhaustion is non-partial**
```bash
# From directory: /Users/justinrich/Projects/holocron
bin/holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --budget-usd 0.000001 --fresh --json

# Expected output (this run):
# unknown flag: --budget-usd
# (holo exit 2)
#
# Expected output when the sprint is done:
# "status": "budget_exceeded"
# and no candidateId / dossierPath.
```

**Step 5: Canned claims are refused**
```bash
# From directory: /Users/justinrich/Projects/holocron
printf '[{"claim":"invented success"}]' > /tmp/fulcrum-canned.json
bin/holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --claims /tmp/fulcrum-canned.json --fresh --json

# Expected output (this run):
# {"ok":false,"errorCode":"MISSION_RUNTIME_FAILED",...}
#
# Expected output when the sprint is done:
# "errorCode": "FULCRUM_CORPUS_ONLY"
# and no candidateId / dossierPath.
```
