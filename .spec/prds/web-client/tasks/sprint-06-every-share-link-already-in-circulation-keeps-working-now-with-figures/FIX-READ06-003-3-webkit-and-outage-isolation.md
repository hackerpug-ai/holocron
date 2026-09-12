# TASK: FIX-READ06-003-3 — Isolate the origin-outage leg from the in-harness suite (and the webkit-only circulating-links failure)

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 2 · **Wave:** D″ (gates READ06-003 AC-2's full-harness half)
> **Status:** ✅ Completed
> **Commit:** 752bea42067f4e9855972afde4a65f53aaf93fa9
> **Priority:** P1 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (from READ06-003's reviewer-confirmed harness-wide failure clusters [4]+[6])
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

Two independent harness-wide failures, one lane:

**[4] `packages/web/e2e/sprint-04/opengraph-image-route.spec.ts:372` (origin-outage, both projects):** fail-closed by design — it refuses to fabricate an outage and demands a stopped origin, which the managed harness never provides mid-suite. Prescription: move the outage leg OUT of the in-harness suite into its own gated invocation (e.g. a separate spec file the harness does not collect, run by its own documented command), or — if you can implement it cleanly — a controlled origin-stop window in the harness's pass orchestration. Keep the fail-closed stance either way: the test must still REFUSE to run against a live origin. Its standalone stopped-origin run (EDGE-005's approved evidence, tc8-origin-outage.green.log) remains the proof.

**[6] `packages/web/e2e/sprint-06/circulating-links.spec.ts:82` (webkit only):** passes chromium in-suite, fails webkit. Diagnose the webkit-specific behavior at that line and fix it in-file (selector, timing, or engine quirk) — the twelve-token sweep's assertions must stay byte-equal in strength for BOTH projects.

## Why

READ06-003's AC-2 requires `pnpm e2e:web` to report 0 failed; these are the last two clusters (after FIX-READ06-003-1 and -2) standing between the harness and trustworthy green.

## How to verify

- **AC-1:** full managed harness (`pnpm e2e:web` cold start) reports 0 failed for BOTH clusters' files in BOTH projects — origin-outage no longer collected in-suite (its gated invocation still passes when run by its own command against a stopped origin), circulating-links webkit green.
- **AC-2:** the outage leg still refuses to run against a live origin (fail-closed intact — prove by attempting the gated invocation with the origin up and showing the refusal).
- **AC-3:** `pnpm typecheck` exit 0; scoped biome clean; diff confined to WRITE-ALLOWED.

## CRITICAL CONSTRAINTS (Never tier)

- The outage test's fail-closed refusal must survive in equivalent strength.
- The circulating-links assertions must not weaken for either project.
- No product source changes.

## WRITE-ALLOWED:

- `packages/web/e2e/sprint-04/opengraph-image-route.spec.ts` (outage leg isolation)
- `packages/web/e2e/sprint-06/circulating-links.spec.ts` (webkit fix)
- `scripts/lib/e2e-web/harness.mjs` (ONLY if you choose the orchestration-window route; READ06-003's two-pass design at :1174-1420 and EXPECTED_SEED at ~:162-166 are READ-ONLY)
- `packages/web/playwright.config.ts` (only if the isolation requires a testIgnore/testMatch adjustment)
- `.tmp/FIX-READ06-003-3/**` (evidence)

**WRITE-PROHIBITED:**

- All other specs; `packages/web/e2e/sprint-06/canonical-origin.spec.ts` (FIX-READ06-003-2's file); product source.

## SPECIFICATION

**Objective.** The managed harness reaches 0 failed with the outage leg preserved as a gated, fail-closed invocation and circulating-links green in both projects.

**Success state.** AC-1..AC-3 hold from your own cold-start harness run.
