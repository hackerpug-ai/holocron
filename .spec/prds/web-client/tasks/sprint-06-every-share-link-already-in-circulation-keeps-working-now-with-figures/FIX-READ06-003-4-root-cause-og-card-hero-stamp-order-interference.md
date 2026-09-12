# TASK: FIX-READ06-003-4 — Root-cause and fix og-card-variants' hero-stamp order interference under the managed harness

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 2 · **Wave:** D″ (gates READ06-003 AC-2's full-harness half)
> **Status:** ✅ Completed
> **Commit:** df2a3c95dc9b3985fdfa4bcc036f97af7194339d
> **Priority:** P1 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (from READ06-003's reviewer-confirmed harness-wide failure cluster [5])
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

`packages/web/e2e/sprint-04/og-card-variants.spec.ts:301` (hero-stamp, BOTH projects) passes standalone (reviewer verified: 5 passed, 2.1s) but fails among the harness's 171 tests — the og route received `x-holocron-hero: none`, i.e. it saw a hero-less document at that moment. This is ORDER INTERFERENCE: some earlier suite member leaves state (cache or DB) that changes what the og route serves for the card document.

Root-cause the interference (candidate per the reviewer: state/cache mutation of share-e2e-figures by another suite member — READ06-002's revoked-row revocation, the journey's share-e2e-long revocation + Gate 10 re-seed, or an edge-cache entry for the figures document warmed under a different body are the obvious suspects), then fix it minimally: make the hero-stamp assertion (and the file) independent of run order — e.g. derive expectations from the live corpus at run time, reset the specific state the route depends on before the assertion, or key the assertion to a document no other suite member touches. Whichever mechanism, assertion STRENGTH stays equal: the test must still prove the hero stamp reflects the document's real state.

## Why

The managed harness must be order-independent to be a trustworthy gate — a suite that only passes in a lucky order is a false green waiting to happen.

## How to verify

- **AC-1:** `pnpm e2e:web` full cold-start harness: og-card-variants passes in BOTH projects in its real in-suite position — run the FULL harness, not the file alone (the file alone was already green; the failing condition IS the order).
- **AC-2:** root cause documented with evidence (which spec/order-position mutates what, observed via the route's response) and the fix mechanism named; assertion strength unchanged (grep the diff: no expect weakened, no skip).
- **AC-3:** `pnpm typecheck` exit 0; scoped biome clean; diff confined to WRITE-ALLOWED.

## CRITICAL CONSTRAINTS (Never tier)

- If the root cause turns out to be ANOTHER spec file that must change (not og-card-variants itself), STOP editing at that boundary: report the exact file/line/mechanism as a blocker with evidence and let the driver dispatch the follow-up — do not silently widen into another lane's file.
- NEVER fix by weakening the hero-stamp assertion or by deleting the test.
- No product source changes; the fix is test-side isolation/derivation only.

## WRITE-ALLOWED:

- `packages/web/e2e/sprint-04/og-card-variants.spec.ts`
- `.tmp/FIX-READ06-003-4/**` (evidence, including the root-cause trace)

**WRITE-PROHIBITED:**

- Every other spec, harness.mjs, product source.

## SPECIFICATION

**Objective.** og-card-variants is order-independent under the managed harness, with the root cause named and the hero-stamp oracle at full strength.

**Success state.** AC-1's FULL harness run passes both projects; AC-2's root cause documented; AC-3 clean.
