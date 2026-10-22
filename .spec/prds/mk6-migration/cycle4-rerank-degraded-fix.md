# Cycle 4 — Rerank degradation must not abort research (degraded_sense_only fix)

## Root cause (evidence-backed)

Fresh depth run `01a0377f-c47f-7b1f-a689-a7afa40145de` stopped after **1 of 3 rounds**
with `stopReason: degraded_sense_only`, coverage `0.333`, `admitted: false`.

Host `inference_telemetry` for that run shows the failure is **transient**, not fleet-down:

| step | status | error | wall_ms | at |
|------|--------|-------|---------|-----|
| rerank | error | `RERANK_FAILED` "The operation timed out." | 30009 | 05:59:36Z |
| rerank | success | — | 16044 | 06:00:20Z |

The same `qwen3-reranker` role succeeded 44s after one 30s timeout. The fleet was healthy
(`/health` fleetReady true, unavailableRoles []).

The pipeline escalates that single transient timeout into a fatal stop:

1. `rerank.ts` `rerankCandidates(..., mode:'labeled-degraded')` collapses **both** a
   `resolveModel` failure (role genuinely unavailable) **and** a transient batch timeout
   into a single `degraded: true` return — and in labeled-degraded mode it *still returns
   usable original-order results* rather than throwing.
2. `round.ts:406-407` treats any `ranked.degraded` as fatal:
   `ledger = { ...ledger, degraded: true, gaps: [..., 'rerank_degraded'] }`.
3. `decide-stop.ts:29` checks `if (ledger.degraded) return 'degraded_sense_only'` **first**,
   before round-cap / wall-budget, so round 1 aborts the whole research.

## Why the fix is safe (fleet-down still detected)

Rerank is a **ranking optimization** with a graceful fallback (original candidate order).
It is not a correctness gate — admitted findings still pass through the judge/entailment
step. Genuine fleet-down is still surfaced by the two reasoning steps that use fleet roles:

- `query_plan` (divergent extract) → `query_plan_degraded` → `degraded: true`
- `acquireAdmissibleEvidence` (judge) → `acquire_failed` / `RESEARCH_JUDGE_DISCRIMINATION_FAILED`
  → `degraded: true`

So demoting rerank degradation to a recorded gap does **not** mask fleet unreachability.

## Change (limited, single file)

`services/platform/src/research/workflow/round.ts` (~line 406):

```ts
// BEFORE
if (ranked.degraded) {
  ledger = { ...ledger, degraded: true, gaps: [...ledger.gaps, 'rerank_degraded'] };
}
// AFTER
if (ranked.degraded) {
  // Rerank degrades gracefully (labeled-degraded returns original-order results), so a
  // transient timeout/fallback must not abort the whole research. Fleet-down is still
  // detected by the query-plan (divergent) and acquire/entailment (judge) steps.
  ledger = { ...ledger, gaps: [...ledger.gaps, 'rerank_degraded'] };
}
```

## Regression test

Add a source-audit tripwire to `round-pipeline-contract.test.ts` (matches the existing
test style for round.ts invariants): assert the rerank branch still records `rerank_degraded`
but no longer co-sets `degraded: true`.

## In scope

This is squarely inside the mk6-migration **INFER** group ("the pi-free research engine with a
deterministic evidence gate" + "a defined degraded mode when the fleet is unreachable"). No
changes outside the platform research/inference layer.

## Verification (deploy gate, after merge)

Redeploy and re-run a depth research; require: completes >1 round, no `degraded_sense_only`
stop, evidence gate admits (or reaches a legitimate round/wall cap with multi-component coverage).
