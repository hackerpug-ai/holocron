# TASK: FIX-EDGE-005-2 — Fix the `response.status` → `response.status()` API artifact in canonical-origin.spec.ts's spoofed-proto case

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 1 · **Wave:** C
> **Status:** ✅ Completed
> **Commit:** b73fd73371f84f06cedea1391dec23f1a83ed75b (branch head bc22c010 carries the main fold)
> **Priority:** P1 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (from FIX-EDGE-006-1's amended verification, 2026-09-12)
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

`packages/web/e2e/sprint-06/canonical-origin.spec.ts:306` (the `EDGE-005/head-is-invariant-under-host-spoofing` spec's x-forwarded-proto sub-case) reads Playwright `APIResponse`'s status as a PROPERTY: `expect(response.status, …)`. `APIResponse.status` is a METHOD — the assertion receives `'[Function status]'` and fails against ANY worker, including a fully correct one. FIX-EDGE-006-1's amended build proves the SUBSTANCE green (200, no `javascript:` in the head, canonical still the `https://docs.holocrnlib.com` literal — captured at FIX-EDGE-006-1's worktree `.tmp/FIX-EDGE-006-1/ac-edge005-ac2-substance.json`), so the only remaining defect is the spec's API usage.

Change `response.status` → `response.status()` at that site (and check the whole spec file for any other property-style reads of APIResponse methods — `status()`, `text()`, `headers()` are methods on APIResponse; property-style reads are latent failures). Assertion semantics unchanged.

## Why

EDGE-005's AC-2 oracle must be able to go green once the proxy fix lands — a spec-side API artifact would keep a correct Worker red forever.

## How to verify

- **AC-1:** with FIX-EDGE-006-1's pinned build deployed (or the current preview if it serves the pinned version), run `pnpm --filter @holocron/web exec playwright test e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/head-is-invariant-under-host-spoofing"` — 1 passed, exit 0 (both sub-cases: spoofed Host byte-identical heads AND the proto sub-case).
- **AC-2:** `pnpm typecheck` exit 0; diff touches ONLY the one spec file; no assertion semantics changed beyond the method-call fix.

## CRITICAL CONSTRAINTS (Never tier)

- ONLY `packages/web/e2e/sprint-06/canonical-origin.spec.ts` may be edited.
- The fix is the method-call correction — do NOT relax, skip, or reword any assertion.

## WRITE-ALLOWED:

- `packages/web/e2e/sprint-06/canonical-origin.spec.ts`
- `.tmp/FIX-EDGE-005-2/**` (evidence)

**WRITE-PROHIBITED:**

- Everything else, including `packages/web/proxy.ts` (FIX-EDGE-006-1's file).

## SPECIFICATION

**Objective.** The host-spoof oracle is mechanically able to pass against a correct Worker.

**Success state.** AC-1's grep run passes with both sub-cases green; the diff is the API-usage fix only.
