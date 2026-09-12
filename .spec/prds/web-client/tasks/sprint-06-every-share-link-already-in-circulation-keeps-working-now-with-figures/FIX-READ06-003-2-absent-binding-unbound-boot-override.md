# TASK: FIX-READ06-003-2 — Give canonical-origin's absent-binding proof an unbound boot so it can run inside the managed harness

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 2 · **Wave:** D″ (gates READ06-003 AC-2's full-harness half)
> **Status:** ✅ Completed
> **Commit:** 3ef7944c76bd2be73b86c029c25dd2fa9f85ce87
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (from READ06-003's reviewer-confirmed harness-wide failure clusters [2]+[3])
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

`packages/web/e2e/sprint-06/canonical-origin.spec.ts:339` (the `EDGE-005/absent-binding-falls-back-to-the-serving-request` test, failing in BOTH projects under the managed harness) requires a Worker booted WITHOUT `PUBLIC_DOCS_ORIGIN`. It is structurally unpassable in-harness since EDGE-005/EDGE-006 always bind `PUBLIC_DOCS_ORIGIN` (harness `.dev.vars` + `wrangler.jsonc` vars) — and it now fails standalone too, because the var lives in `wrangler.jsonc` itself.

Prescription (reviewer): an **unbound-boot override** — a harness variant that boots the Worker with a `.dev.vars` (and/or env) that omits/neuters the binding for THIS spec — or a unit-level redesign of the fallback proof. Do NOT weaken the assertion: the test must still prove the fallback oracle discriminates (bound stack → literal; unbound stack → serving origin).

ALSO verify-first: failure cluster [3] (host-spoofing at ~:251, `Received: [Function status]`) is the same class FIX-EDGE-005-2 already fixed at :306 on trunk — re-run the host-spoofing grep on the current tree FIRST. If any property-style APIResponse read remains anywhere in the file, fix it in the same pass (same file is WRITE-ALLOWED). If it is already green, say so and move on.

## Why

The absent-binding fallback is a real product behavior (EDGE-005 AC-3, verified green on an unbound posture) whose oracle must be runnable by the managed harness — the harness is now the only place the suite runs.

## How to verify

- **AC-1:** under the managed harness, the full `canonical-origin.spec.ts` file passes in BOTH projects — including absent-binding (via the unbound-boot override) and host-spoofing.
- **AC-2:** host-spoofing cluster [3] status: either confirmed already-green on trunk (cite your run) or fixed in this diff (cite the line).
- **AC-3:** the absent-binding oracle still discriminates (fails on the value against a bound stack) — assertion strength unchanged.
- **AC-4:** `pnpm typecheck` exit 0; scoped biome clean; diff confined to WRITE-ALLOWED.

## CRITICAL CONSTRAINTS (Never tier)

- WRITE-ALLOWED files only (below). `scripts/lib/e2e-web/harness.mjs` — if the override requires a harness flag/variant, you MAY edit harness.mjs's boot/provisioning region (READ06-003's two-pass design at :1174-1420 and PLAT-014's EXPECTED_SEED region at ~:162-166 are READ-ONLY).
- Do NOT weaken/skip any assertion; do NOT touch any other spec.

## WRITE-ALLOWED:

- `packages/web/e2e/sprint-06/canonical-origin.spec.ts`
- `scripts/lib/e2e-web/harness.mjs` (boot/provisioning region only, for the unbound-boot variant)
- `.tmp/FIX-READ06-003-2/**` (evidence)

**WRITE-PROHIBITED:**

- `packages/web/e2e/sprint-04/**`, `packages/web/e2e/sprint-05/**`, other sprint-06 specs, all product source.

## SPECIFICATION

**Objective.** Every test in canonical-origin.spec.ts runs green inside the managed harness in both projects, with the absent-binding oracle still discriminating.

**Success state.** AC-1..AC-4 hold; cluster [3] confirmed resolved or fixed.
