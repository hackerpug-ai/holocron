# TASK: FIX-READ06-003-6 — Diagnose and fix the public-reader-server-only 30s-timeout failure under the full managed harness

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 2 · **Wave:** D″ (last harness-green gate)
> **Status:** ✅ Completed
> **Commit:** 0ba59959eac85128af18e535441b0c0c5c12146a
> **Priority:** P1 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (from FIX-READ06-003-4's full-run finding: `public-reader-server-only.spec.ts:338` failed with a 30s timeout in BOTH of its full-harness runs)
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

`public-reader-server-only.spec.ts` (~:338) fails with a 30-second timeout under the FULL managed harness — it was not in READ06-003's original 13-failure inventory (it surfaced in later full runs after the earlier clusters were fixed or absorbed). Two independent full runs saw it; it is a real harness-green blocker.

Diagnose first (root cause with evidence: what is it waiting on — a selector that never appears because of the hero-stamp/card-cache poisoning family FIX-READ06-003-4 just fixed? an origin-log precondition? a port/wire capture dependency? genuine parallel interference?), then fix minimally in-file. If the root cause turns out to be ALREADY RESOLVED by a sibling lane landing (e.g. the hero-stamp settle logic changing the route's cache behavior), prove that with a full-harness run and say so — a no-op fix report with evidence is an acceptable completion.

## Why

`pnpm e2e:web` must reach 0 failed for READ06-003's AC-2 and for the harness to be a trustworthy gate; this is the last known unassigned red.

## How to verify

- **AC-1:** FULL `pnpm e2e:web` cold start: public-reader-server-only passes in BOTH projects in its real scheduled position.
- **AC-2:** root cause (or already-resolved proof) documented with evidence in `.tmp/FIX-READ06-003-6/`.
- **AC-3:** `pnpm typecheck` exit 0; scoped biome clean; diff confined to WRITE-ALLOWED; no assertion weakened, nothing skipped.

## CRITICAL CONSTRAINTS (Never tier)

- If the root cause requires touching a SIBLING spec or the harness, STOP at that boundary and report the exact change as a blocker.
- No product source changes.

## WRITE-ALLOWED:

- `packages/web/e2e/public-reader-server-only.spec.ts` (or wherever that spec lives — locate it first; if the path differs, note it and proceed within this file's scope)
- `.tmp/FIX-READ06-003-6/**` (evidence)

**WRITE-PROHIBITED:**

- Every other spec, harness.mjs, product source.

## SPECIFICATION

**Objective.** public-reader-server-only is green under the full managed harness, with the root cause named.

**Success state.** AC-1's green full run (both projects), AC-2's documented cause, AC-3 clean.
