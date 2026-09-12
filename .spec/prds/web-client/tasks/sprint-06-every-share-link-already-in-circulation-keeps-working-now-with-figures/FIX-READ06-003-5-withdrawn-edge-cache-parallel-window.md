# TASK: FIX-READ06-003-5 — Make withdrawn-edge-cache's byte-mark window parallelism-safe under the full managed suite

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 2 · **Wave:** D″ (last harness-green gate)
> **Status:** ✅ Completed
> **Commit:** d349e914ee1b7bb7bbda7c7a06c8aab84f2bebb2
> **Priority:** P1 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (from FIX-READ06-003-1's full-suite finding, wire-proven)
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

After FIX-READ06-003-1's path fix, `withdrawn-edge-cache.spec.ts` still fails ONE assertion under the FULL suite (chromium): its `<=1 fill` byte-mark window counts 6 log lines because cross-project parallel workers interleave SIBLING tests' origin-direct precondition GETs (e.g. `ensureRevokedViaPlatformApi`) into the shared window. The wire capture proves only 2 real edge fills happened in the whole run — the negative cache works; the ORACLE cannot distinguish this spec's fills from other tests' unrelated origin traffic inside a window measured in shared bytes.

Fix the oracle's isolation, minimally: either (a) serialize the window with a cross-project mutex (the repo has a `withBlobMutex` precedent) around this spec's fill-counting region, (b) de-duplicate/pre-warm the sibling precondition so it does not fire mid-window, or (c) scope the window's byte-marks to entries attributable to this spec (e.g. mark before/after with a spec-owned sentinel request whose log line brackets the window). Whichever you choose: the assertion's STRENGTH stays equal — it must still prove exactly ≤1 real edge fill for the withdrawn token's repeat and still fail if the negative cache regresses.

## Why

This is the last known harness-green blocker: READ06-003's AC-2 requires `pnpm e2e:web` to report 0 failed, and a suite that fails only under its real (parallel) scheduling is a false red that erodes trust in the gate.

## How to verify

- **AC-1:** `pnpm e2e:web` FULL cold start: withdrawn-edge-cache passes in BOTH projects, in its real scheduled position, alongside everything else — with the sibling FIXes landed this is the 0-failed run.
- **AC-2:** the oracle still bites: artificially induce a second real fill (e.g. re-warm the token live before the repeat) and show the assertion FAILS — then restore. (Scaffolding only; nothing left in the commit.)
- **AC-3:** `pnpm typecheck` exit 0; scoped biome clean; diff confined to WRITE-ALLOWED.

## CRITICAL CONSTRAINTS (Never tier)

- Assertion strength byte-equal; no skip, no widened bound (≤1 must not become ≤N).
- If the right fix requires touching a SIBLING spec (e.g. de-duplicating its precondition), report the exact change as a blocker instead of editing it — the driver dispatches that.
- No product source changes; harness.mjs is READ-ONLY (mutex helpers, if needed, live in the spec or an existing shared helper).

## WRITE-ALLOWED:

- `packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts`
- `.tmp/FIX-READ06-003-5/**` (evidence)

**WRITE-PROHIBITED:**

- Everything else.

## SPECIFICATION

**Objective.** withdrawn-edge-cache's fill-window oracle is correct under the full parallel suite and still fails on a real regression.

**Success state.** AC-1's 0-failed full run (both projects), AC-2's bite-proof, AC-3 clean.
