# Gate Results: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference

## ✅ VERIFIED — recomputed `fail` == claimed `fail`; 5/5 steps recomputed; 0 discrepancies

> proof: `gate-verification.json` (`verified:true`, `method: verify-gate-evidence.sh:recompute@b7a58510f9bd`, `written_at: 2026-09-12T20:15:02Z`)
> The claimed verdict matches the raw evidence exactly. **The verdict is FAIL (0/5).** The failures today are not the same as on 2026-09-03. See "What changed since 2026-09-03".

- **Date / run_id:** 2026-09-12 · `2026-09-12T20:07:27Z`
- **Sprint identity:** `/Users/justinrich/Projects/holocron/.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference`
- **Database:** `holocron_nonprod` (`postgres://127.0.0.1:5432/holocron_nonprod`, no credentials in the URL), exported inside every step's hashed `literal_cmd`
- **Environment:** repo root `/Users/justinrich/Projects/holocron` · Postgres :5432 reused (not started by this run) · LiteLLM router :4545 reused; `/v1/models` lists `divergent`, `convergent`, `qwen3-embedding` among 12 ids · host load average about 213
- **Exec pane:** `surface:511` (UUID `61A5CE90-71A6-44E9-B7E3-5B75F0DFDE43`), closed after the run
- **QA surface:** `2A41E467-71E3-48F7-855F-E5BFF30F172B`
- **UI driver:** `none` (all 5 steps are real CLI or observer steps)
- **Command resolution:** `holo fulcrum '<goal>'` resolves to `bin/holo`, which runs `bun packages/platform/src/cli/holo.ts`

## Which database, and why

The repo `.env` and interactive shells set `DATABASE_URL` to `mortal_context`. The Fulcrum CLI cannot use that database:

- The mission runtime fails closed to `holocron_nonprod`. `resolveHolocronNonprodDatabaseUrl` throws for any other database name (`packages/platform/src/db/connection.ts:123-141,164-175`). The runtime calls it at `packages/platform/src/mission/runtime.ts:4199`, and `holo fulcrum` calls it again at `packages/platform/src/cli/holo.ts:1541-1547`.
- `holocron_nonprod` holds the Fulcrum tables (6 `fulcrum_*` tables). `mortal_context` has none.
- The sprint-02 gate, which passed, exported `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod`.

## What changed since 2026-09-03

On 2026-09-03, steps 1, 3, and 5 failed in about 2 seconds with `MISSION_RUNTIME_FAILED` / `mission request failed`. That run's pre-steps sourced `.env`, which points at `mortal_context`. The nonprod guard already existed at that commit (`6757c37c`, `runtime.ts:4157`). It throws a plain `Error` with no `code`, and `missionErrorPayload` (`holo.ts:1510-1522`) masks any such error as exactly `MISSION_RUNTIME_FAILED` / `mission request failed`. **Inference:** the 09-03 failure was most likely the wrong-database guard, not missing Fulcrum capability. The 09-03 evidence does not record which database the pane used, so this is inferred from the code and the matching symptom, not observed.

With the correct database, the run gets further and fails on real product gaps.

## Summary

| Result | Count |
|---|---|
| ✅ Pass | 0 |
| ❌ Fail | 5 |
| 🔧 Wiring gap | 0 |

**Verdict: `fail`.** Every step ran its planned literal command, and `cmd_sha` fidelity was verified on each one. No step was skipped, substituted, or run as a test suite.

## Per-Step Results

| # | Gate step | Method | Result | Evidence | Duration |
|---|---|---|---|---|---|
| 1 | `holo fulcrum '<goal>'` prints `status=committed`, `template=evidence-research`, `admission=admitted`, `candidate_id`, `dossier_path` | real-cli | ❌ fail | `step1.log`: `error code: MISSION_RETRIEVE_EMPTY`, "hybrid search returned no results … (empty corpus or no matching passages)", holo-exit=1 | 23,499 ms |
| 2 | Dossier file carries the admission, quote, score, role, model, backend, and embedding literals | real-cli (observer) | ❌ fail | `step2.log`: `dossier_path=` empty, `GATE2-LITERALS-MISSING` | 1,210 ms |
| 3 | Same `--idempotency-key fulcrum-human-gate-01 --json` twice gives `"replay":true` and identical ids | real-cli | ❌ fail | `step3.log`: first call `MISSION_RETRIEVE_EMPTY` with no `runId`; second call `replay:true`, `status:failed`, `runId 01a0973c-a1b2-7d39-bacc-f6780cc4bb1c`, no `candidateId` or `dossierPath` | 31,534 ms |
| 4 | `--budget-usd 0.000001 --fresh --json` gives `"status":"budget_exceeded"` | real-cli | ❌ fail | `step4.log`: holo-exit=2, `unknown flag: --budget-usd` | 3,263 ms |
| 5 | `--claims /tmp/fulcrum-canned.json --fresh --json` gives `"errorCode":"FULCRUM_CORPUS_ONLY"` | real-cli | ❌ fail | `step5.log` (retry): `MISSION_RUNTIME_FAILED` / `mission request failed`; `step5.attempt1.log`: `write CONNECT_TIMEOUT 127.0.0.1:5432` | 10,540 ms (attempt 1: 33,729 ms) |

Evidence directory: `.gate-evidence/2026-09-12T20:07:27Z/`

## Failures

Each failure lists the deterministic expected and actual values first. Lines labeled **HYPOTHESIS** are code-reading leads, not proof.

### Step 1: the corpus that hybrid search reads is empty (root failure)

- **expected:** exit 0 and `GATE1-LITERALS-OK`
- **actual:** exit 1, `MISSION_RETRIEVE_EMPTY`. The run row `01a0973c-3ab3-79f6-bedf-d99f3bd4c2e2` in `mission_runs` has `status=failed`.
- **evidence_pointer:** `step1.log:4-6`, `step1.stdout`
- **HYPOTHESIS (cause):** The retrieve stage throws at `packages/platform/src/mission/runtime.ts:917-921`. `rrfHybridSearch` (`packages/platform/src/search/rrf.ts:106-133`) reads only the `passages` table. In `holocron_nonprod`, `passages` has **0 rows** and `documents` has 19. Every goal therefore returns empty.
- **HYPOTHESIS (second gap):** Even with a corpus, the success path prints `status=`, `missionId`, `runId`, and `dossier_path=`, but never `template=`, `admission=`, or `candidate_id=` (`holo.ts:8229-8239`). The run status would be `completed`. `committed` exists only as a stage-row status (`runtime.ts:3347`).
- **HYPOTHESIS (remedy):** Ingest and embed the governed corpus into `passages` (FUL-PLAT-006), then land the FUL-PLAT-012 stdout contract.

### Step 2: no dossier, and the renderer lacks most required literals

- **expected:** exit 0 and `GATE2-LITERALS-OK`
- **actual:** exit 1, `dossier_path` empty
- **evidence_pointer:** `step2.log:3-4`
- **HYPOTHESIS (cause):** Inherits step 1. On its own, `renderFulcrumDossier` (`packages/platform/src/fulcrum/dossier-regenerator.ts:172-310`) prints `Admission:` and `Domain tier version:`. It prints no `Verified quote:`, `Belief score:`, roles, model identities, serving backends, or `Embedding dimensions:`. It names the file by mission ID (`dossier-regenerator.ts:374`), not candidate ID. Run provenance also resolves `divergent` and `convergent` to the same model revision (`Qwen3.6-35B-A3B-MLX-8bit`), so "distinct model identities" cannot hold today.

### Step 3: replay works, but only for a failed run with no candidate

- **expected:** exit 0 and `GATE3-REPLAY-OK`
- **actual:** The first response has no `runId`. The second response has `replay:true` for a failed run and no `candidateId` or `dossierPath`.
- **evidence_pointer:** `step3.log`, first and second response blocks
- **HYPOTHESIS (cause):** The first call fails like step 1. Its error payload (`holo.ts:8242-8250`) carries no `runId`. The replay payload `buildMissionPayload` (`runtime.ts:2492-2521`) has no `candidateId` or `dossierPath` keys.

### Step 4: `--budget-usd` is not a flag

- **expected:** exit 0 and `GATE4-BUDGET-EXCEEDED-OK`
- **actual:** holo-exit=2, `unknown flag: --budget-usd`
- **evidence_pointer:** `step4.log:3-4`
- **HYPOTHESIS (cause):** `parseArgs` has no `--budget-usd` case and falls through to `exitUnknownFlag` (`holo.ts:1460`, message at `holo.ts:761`).
- **Capability elsewhere:** A `budget_exceeded` outcome exists, but only from the template's compiled budget (`packages/platform/src/mission/templates/evidence-research.ts:113` `{wallMs:180000, tokens:12000, cost:0, maxSteps:12}` → `compiler.ts:266` → `runtime.ts:2395` and `3966-3990`). `holo budget:set --ceiling <usd>` (`holo.ts:5868-5903`) sets the global inference escape ceiling, not a per-run budget. No command sets a per-run budget.

### Step 5: canned claims are refused by accident, with a masked error

- **expected:** exit 0 and `GATE5-CORPUS-ONLY-OK`
- **actual:** Retry exit 1 with `MISSION_RUNTIME_FAILED` / `mission request failed`, and no `mission_runs` row created. Attempt 1 failed on a Postgres connect timeout.
- **evidence_pointer:** `step5.log:3-9`, `step5.attempt1.log`
- **HYPOTHESIS (cause):** `--claims` is read and passed as `researchEvidence` (`holo.ts:8183-8186,8215`). The strict `MissionGoalArgsSchema` types `researchEvidence` as `EvidenceGateInputSchema` (`packages/platform/src/mission/args.ts:58`). It rejects the `[{claim}]` shape at `runtime.ts:4416`, before any row is written. The Zod error has no string `code`, so `missionErrorPayload` masks it. A canned file in the correct shape is still seeded as evidence (`runtime.ts:880-887`).
- **Capability elsewhere:** `FULCRUM_CORPUS_ONLY` appears nowhere in `packages/platform/src`. The admission gate rejects a quote that is not an exact substring of its source text (`packages/platform/src/fulcrum/gate/admission.ts:120`, reason `quote_unverified`). That is a per-claim admission reason, not an invocation-level refusal. Contract compile refuses unregistered tool grants (`FULCRUM_TOOL_GRANT_UNREGISTERED`, `fulcrum/contract-compile.ts:10-11`), which is also not a canned-claims refusal.

## Session Video

This gate has no UI steps, so no video was recorded. The exec pane carried the run.

## Wiring Gaps

None. All five documented steps had real, executable entry points (`bin/holo fulcrum …`).

## Run anomalies

- **Host load:** The load average was about 213 during the run. Postgres connections intermittently hit connect timeouts although `pg_isready` passed.
- **Step 5 retried once:** Attempt 1 died on `write CONNECT_TIMEOUT 127.0.0.1:5432`, which is an environment failure, not product behavior. Its evidence is kept as `step5.attempt1.{log,exit,exec.json,assertion.json,command.sh,json}`. The retry ran the identical literal command in the same pane, and its `step5.log` is what the verifier recomputed.
- **Langfuse noise:** Each run printed `langfuse_export_failed` / `ECONNREFUSED`. This did not affect any outcome.
- **Replayable failed runs:** This run created two failed rows in `holocron_nonprod`: `01a0973c-3ab3-79f6-bedf-d99f3bd4c2e2` (default key) and `01a0973c-a1b2-7d39-bacc-f6780cc4bb1c` (`fulcrum-human-gate-01`). A future rerun without `--fresh` will replay these failures until the rows are cleared or new keys are used.
- **Verifier output:** `verify-gate-evidence.sh` prints its proof to stdout only. The first capture read the stale 2026-09-03 file. The proof was rewritten from a fresh recompute, and `gate-verification.json` now carries `written_at 2026-09-12T20:15:02Z`.

## Artifacts

- Machine verdict: `gate-results.json` (verdict `fail`, `verified:true` mirror, `database_used: holocron_nonprod`)
- Proof: `gate-verification.json` (`verified:true`, 5/5 recomputed, 0 discrepancies)
- Plan: `gate-plan.json` (planned_at `2026-09-12T20:07:27Z`)
- Raw evidence: `.gate-evidence/2026-09-12T20:07:27Z/`

## Human Testing Steps

These are the five steps this run executed, written so a stranger can replay them.

### Pre-steps

Complete these once before testing:

- [ ] Work from the holocron repo root: `cd /Users/justinrich/Projects/holocron`
- [ ] Confirm Postgres is listening: `pg_isready -h 127.0.0.1 -p 5432` — expect `accepting connections`
- [ ] Confirm the router is up: `curl -s http://127.0.0.1:4545/v1/models | jq -r '.data[].id'` — expect `divergent`, `convergent`, and `qwen3-embedding` in the list
- [ ] Point the CLI at the Fulcrum database. Do **not** source `.env`, because it points at `mortal_context`:
  ```bash
  export DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod
  ```
- [ ] Confirm the corpus has passages: `psql "$DATABASE_URL" -Atc "select count(*) from passages"` — a number above 0 is required for step 1 to pass. This run saw `0`.

### Step-by-Step Instructions

**Step 1: Committed dossier run**
```bash
bin/holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin'

# Output this run (2026-09-12):
# error code: MISSION_RETRIEVE_EMPTY
# hybrid search returned no results for topic "…" (empty corpus or no matching passages)
# (exit 1)
#
# Expected when the sprint is done:
# status=committed
# template=evidence-research
# admission=admitted
# candidate_id=<non-empty>
# dossier_path=<non-empty>
```

**Step 2: Open the named dossier**
```bash
cat <dossier_path printed in Step 1>

# This run: no dossier_path, so there was nothing to open.
# Expected when done, the file contains:
# Admission: admitted
# Verified quote: true
# Belief score: <number>
# Domain tier version: <number>
# a verbatim quote and its source URL
# divergent and convergent, with distinct model identities
# inference1 or inference2 for every chat stage
# Embedding dimensions: 1024
```

**Step 3: Idempotent replay**
```bash
bin/holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --idempotency-key fulcrum-human-gate-01 --json
bin/holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --idempotency-key fulcrum-human-gate-01 --json

# Output this run:
# first:  {"ok":false,"errorCode":"MISSION_RETRIEVE_EMPTY",…}   (no runId)
# second: {"replay":true,"status":"failed","runId":"01a0973c-a1b2-7d39-bacc-f6780cc4bb1c",…}
#
# Expected when done: the second response has "replay": true and the same
# non-empty runId, candidateId, and dossierPath as the first.
```

**Step 4: Budget exhaustion is non-partial**
```bash
bin/holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --budget-usd 0.000001 --fresh --json

# Output this run:
# unknown flag: --budget-usd
# (exit 2)
#
# Expected when done: "status": "budget_exceeded", and no candidateId or dossierPath.
```

**Step 5: Canned claims are refused**
```bash
printf '[{"claim":"invented success"}]' > /tmp/fulcrum-canned.json
bin/holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --claims /tmp/fulcrum-canned.json --fresh --json

# Output this run:
# {"ok":false,"errorCode":"MISSION_RUNTIME_FAILED","error":"mission request failed"}
#
# Expected when done: "errorCode": "FULCRUM_CORPUS_ONLY", and no candidateId or dossierPath.
```

### Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `MISSION_RUNTIME_FAILED` / `mission request failed` in about 2 s on every step | `DATABASE_URL` names a database other than `holocron_nonprod`, and the runtime guard's error is masked | `export DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod` |
| `write CONNECT_TIMEOUT 127.0.0.1:5432` | Postgres could not accept a connection in time, usually under heavy host load | Wait for load to drop, then rerun the step |
| Step 1 or 3 replays an old failure | A failed run with the same idempotency key already exists | Use `--fresh` or a new `--idempotency-key` |
