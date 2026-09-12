# TASK: FIX-EDGE-005-1 — Re-root `no-figure-unfurl.spec.ts`'s head-derived card fetches onto the serving base

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 1 · **Wave:** C
> **Status:** ✅ Completed
> **Commit:** 31669d175a4cb84639946c3a51b34ebd2d545b8a
> **Priority:** P1 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (from EDGE-005 cycle-1 blocker: the harness now binds PUBLIC_DOCS_ORIGIN, and this out-of-write-set spec fetches the head's og:image absolutely)
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

EDGE-005 bound the managed harness's built Worker to `PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com` and re-rooted the card fetches of its FOUR in-scope sprint-04 head specs onto the serving base. `packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts` was NOT in EDGE-005's write set and still fetches the head's `og:image` absolutely (`fetchCardPng(request, plainOgImageUrl)` twice), so under the bound harness it targets `https://docs.holocrnlib.com/...` and fails. Apply the same serving-base re-rooting the four in-scope specs received — derive the expected card URL from the harness's serving origin (`E2E_BASE_URL`), assertion strength unchanged.

## Why

The bound harness is now the managed truth (the unbound module-scope read is deleted). Every head-derived absolute fetch that assumes the harness origin must derive from the serving base instead, or the spec red-herrings a correct binding as a failure.

## How to verify

- **AC-1:** run the spec under the managed harness (same recipe as the four sprint-04 head specs: harness hold-mode or the standard e2e boot, with the bound `.dev.vars` in place) — all tests passed, and a grep of the changed file shows no hard-coded `docs.holocrnlib.com` expectation derived from anything but the serving base.
- **AC-2:** `pnpm typecheck` and lint (scoped to the touched file) exit 0; no other file changed.

## CRITICAL CONSTRAINTS (Never tier)

- ONLY `packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts` may be edited. Assertion strength unchanged — the ONLY semantic change is where the card URL is derived from.
- Do NOT edit harness.mjs, devvars.mjs, or any other spec.

## WRITE-ALLOWED:

- `packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts`
- `.tmp/FIX-EDGE-005-1/**` (evidence)

**WRITE-PROHIBITED:**

- Everything else.

## SPECIFICATION

**Objective.** The un-touched-by-EDGE-005 head spec works under the bound harness exactly as the four re-rooted ones do.

**Success state.** AC-1 passes under the bound harness; the diff is derivation-only.
