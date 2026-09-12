# TASK: FIX-READ06-003-9 — Diagnose and fix the absent-binding guard regression (`the document answers 200 while unbound`)

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 2 · **Wave:** D‴ (harness-green batch)
> **Status:** ✅ Completed
> **Commit:** 0957679c1165fee9c3c64541fe5df62040f126ed
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (from FIX-READ06-003-7's full-run finding)
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

`canonical-origin.spec.ts:357` (`EDGE-005/absent-binding-falls-back-to-the-serving-request`) fails FAST (309ms chromium / 112ms webkit) in BOTH projects under the full managed harness with `Error: the document answers 200 while unbound` — a guard assertion, not the fallback oracle itself. This test was GREEN when FIX-READ06-003-2 (Gate 7b unbound boot) was approved; something landed since broke the unbound posture.

**Diagnose first.** Suspects in landing order after Gate 7b's approval (bc22c010):
1. **EDGE-007's wrangler.jsonc changes** (workers_dev:false + routes/custom_domain) — do they alter Gate 7b's unbound boot (`--var PUBLIC_DOCS_ORIGIN:` / `--var SELF:` neutering semantics, or how `wrangler dev` treats a routes-carrying config)?
2. The `_next`/asset or document fetch inside the test hitting something other than the unbound instance (a pinned-fill or canonical-pinning interaction with the empty-string var — does `canonicalDocumentOrigin() ?? url.origin` in proxy.ts behave differently when the var is empty-string vs absent under `--var`?).
3. FIX-READ06-003-3/-4/-5 spec or fixture changes that mutated shared state the unbound boot observes.

Then fix minimally at the ROOT CAUSE: if the neutering semantics broke (empty-string var vs absent under the current config shape), fix the harness Gate 7b boot flags or the test's guard — NEVER by weakening what the guard protects (the fallback oracle must still discriminate: bound → literal; unbound → serving origin; and "unbound" must mean the binding is GENUINELY absent, per the FIX-READ06-003-2 standard).

## Why

The absent-binding fallback is a real product behavior whose oracle must run green inside the managed harness; a guard that cannot hold makes the whole canonical-origin file red and blocks the harness 0-failed goal.

## How to verify

- **AC-1:** FULL `pnpm e2e:web` cold start (DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod explicitly) → canonical-origin green in BOTH projects including absent-binding. Residuals from the OTHER tracked cluster (withdrawn-edge-cache window, FIX-READ06-003-8's lane) are not yours.
- **AC-2:** root cause documented with evidence in `.tmp/FIX-READ06-003-9/` (which landed change broke it, the mechanism, and why your fix is at the root).
- **AC-3:** the discrimination proof still holds (bound stack → literal; unbound → serving origin; the guard's protected invariant intact). `pnpm typecheck` exit 0; scoped biome clean; diff confined to WRITE-ALLOWED.

## CRITICAL CONSTRAINTS (Never tier)

- NEVER weaken the guard or the fallback oracle; never make "unbound" mean anything less than a genuinely binding-less Worker.
- `packages/web/wrangler.jsonc` is owned by EDGE-006/006-1/007 — if the root cause requires changing IT, report the exact change as a blocker instead of editing; the driver routes it.
- harness.mjs: the Gate 7b boot region is EDIT-ALLOWED; READ06-003's two-pass region (:1174-1420) and the EXPECTED_SEED region are READ-ONLY.
- No product source changes (proxy.ts/env.server.ts are landed, reviewed surfaces — report, don't touch).

## WRITE-ALLOWED:

- `packages/web/e2e/sprint-06/canonical-origin.spec.ts`
- `scripts/lib/e2e-web/harness.mjs` (Gate 7b boot region only)
- `.tmp/FIX-READ06-003-9/**` (evidence)

**WRITE-PROHIBITED:**

- `packages/web/wrangler.jsonc`, `packages/web/proxy.ts`, `packages/web/lib/**`, every other spec, the two-pass/EXPECTED_SEED harness regions.

## SPECIFICATION

**Objective.** The absent-binding oracle runs green inside the managed harness with its guard intact, and the regression's root cause is on record.

**Success state.** AC-1's green full run (both projects); AC-2's documented root cause; AC-3's intact discrimination.
