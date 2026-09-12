# TASK: FIX-READ06-003-7 — withdrawn-page holds the same withdrawn-window mutex so the full suite is deterministic

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 1 · **Wave:** D‴ (the last harness-green lane)
> **Status:** ✅ Completed
> **Commit:** e645c617c27b7514a9b172e50e2da66b1ee8dccf
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (FIX-READ06-003-5's reviewer-approved prescription)
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does (the reviewer's exact prescription)

 withdrawn-page's uncontended precondition GETs still interleave withdrawn-edge-cache's window (diag-attribution: Received 4 = 1 real fill + 3 sibling direct GETs). Fix:

1. **Hoist** `withWithdrawnWindowMutex` + its two helpers (`windowMutexOwnerPidAlive`, `readWindowMutexOwner`) + the `WINDOW_MUTEX_DIR` / `WINDOW_MUTEX_OWNER_FILE` constants from `packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts` into `packages/web/e2e/sprint-05/fixtures/revocation.ts` — the shared lane helper BOTH specs already import, and the task-sanctioned home for mutex helpers. **Same `withdrawn-window-mutex` dir name — one namespace, one lock.**
2. **withdrawn-edge-cache.spec.ts** imports the mutex back from the fixture (its behaviour byte-unchanged).
3. **withdrawn-page.spec.ts** wraps its **WHOLE test body** (the FLOW_ID test, ~line 212) in the mutex — NOT just the precondition: its `openWithdrawn` GETs traverse the shared worker and can fill the edge for the token, so precondition-only wrapping is insufficient.

With both files holding the lock, the writer set of `/article/share-e2e-revoked` is fully serialized and the full cold `pnpm e2e:web` run is deterministic for this cluster.

## Why

READ06-003's AC-2 requires the full managed harness to report 0 failed. This is the last known red.

## How to verify

- **AC-1:** FULL `pnpm e2e:web` cold start → `0 failed`, journey pass green, corpus restored. This is the run the whole FIX batch has been converging on.
- **AC-2:** withdrawn-edge-cache + withdrawn-page both green in BOTH projects in their real scheduled positions.
- **AC-3:** `pnpm typecheck` exit 0; scoped biome clean; diff confined to WRITE-ALLOWED; no assertion changed anywhere.

## CRITICAL CONSTRAINTS (Never tier)

- No nesting risk (withdrawn-page uses no blob mutex) — do NOT introduce lock reordering beyond the prescription.
- Budget ceiling (REGATE R1 lesson): the serialized chain observed ~10-12s total; if the held page-level section would grow toward tens of seconds, report rather than grow it.
- No assertion changes anywhere; no product source; harness.mjs READ-ONLY.

## WRITE-ALLOWED:

- `packages/web/e2e/sprint-05/withdrawn-page.spec.ts`
- `packages/web/e2e/sprint-05/fixtures/revocation.ts`
- `packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts` (import-back only)
- `.tmp/FIX-READ06-003-7/**` (evidence)

**WRITE-PROHIBITED:**

- Everything else.

## SPECIFICATION

**Objective.** The full managed harness reports 0 failed deterministically.

**Success state.** AC-1's 0-failed cold-start run; both sprint-05 files green in both projects; clean diff.
