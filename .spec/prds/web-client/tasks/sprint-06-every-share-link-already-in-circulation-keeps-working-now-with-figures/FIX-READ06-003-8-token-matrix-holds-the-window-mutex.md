# TASK: FIX-READ06-003-8 — token-path-outcomes' preconditions hold the withdrawn-window mutex (the third unlocked writer)

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 1 · **Wave:** D‴ (harness-green batch)
> **Status:** ✅ Completed
> **Commit:** 5ab25923ef6f3a295655cba431406cd62a018add
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (from FIX-READ06-003-7's wire-attributed finding)
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

FIX-READ06-003-7's full run wire-attributed the remaining withdrawn-edge-cache window contamination to a THIRD unlocked origin writer that postdates the -5 prescription: `packages/web/e2e/sprint-06/fixtures/token-matrix.ts`'s `ensureTokenMatrixPreconditions` (called from `token-path-outcomes.spec.ts`) fires `ensureRevokedViaPlatformApi` (2 origin lines) PLUS one extra origin-direct `GET /article/share-e2e-revoked` — 3 unlocked lines per call, landing inside withdrawn-edge-cache's byte-mark window (observed: 4 lines = 1 real fill + 3 sibling GETs).

Fix: the mutex is now EXPORTED from `packages/web/e2e/sprint-05/fixtures/revocation.ts` (FIX-READ06-003-7 landed the hoist). Wrap token-path-outcomes' **whole sweep** — not just the precondition — in `withWithdrawnWindowMutex`: its own Worker-side GETs of `/d/share-e2e-revoked` can fill on a cold 60s TTL into an open window, so precondition-only wrapping is insufficient. Assertions byte-unchanged.

## Why

The managed harness must report 0 failed deterministically (READ06-003 AC-2). Coordination is the only deterministic fix — the origin request record carries no request identity.

## How to verify

- **AC-1:** FULL `pnpm e2e:web` cold start (DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod explicitly) → withdrawn-edge-cache green in BOTH projects in its real scheduled position. Residuals from the OTHER tracked cluster (canonical-origin :357, FIX-READ06-003-9's lane) are not yours — name them if present.
- **AC-2:** token-path-outcomes green in BOTH projects, serialized inside the mutex; assertions byte-unchanged (normalized expect-diff empty).
- **AC-3:** `pnpm typecheck` exit 0; scoped biome clean; diff confined to WRITE-ALLOWED.

## CRITICAL CONSTRAINTS (Never tier)

- No assertion changes; no product source; harness.mjs READ-ONLY.
- Budget ceiling (REGATE R1): the serialized chain grows by this lane's sweep (~seconds) — if the held region would approach tens of seconds, report rather than grow it.
- If ANOTHER unlocked writer surfaces, STOP at that boundary and report it with wire attribution — the driver dispatches the next hold.

## WRITE-ALLOWED:

- `packages/web/e2e/sprint-06/fixtures/token-matrix.ts`
- `packages/web/e2e/sprint-06/token-path-outcomes.spec.ts`
- `.tmp/FIX-READ06-003-8/**` (evidence)

**WRITE-PROHIBITED:**

- Everything else (sprint-05 files, harness, product source).

## SPECIFICATION

**Objective.** The withdrawn-window writer set is fully serialized across all three lanes.

**Success state.** AC-1's withdrawn-edge-cache green in-suite both projects; AC-2's serialized sweep green; clean diff.
