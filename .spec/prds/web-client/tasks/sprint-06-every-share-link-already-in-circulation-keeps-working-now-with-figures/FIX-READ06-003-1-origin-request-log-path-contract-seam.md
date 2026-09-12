# TASK: FIX-READ06-003-1 — Fix withdrawn-edge-cache's origin-request-log path to honour the harness's run-scoped channel

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 1 · **Wave:** D′ (gates READ06-003 AC-2's full-harness half)
> **Status:** ✅ Completed
> **Commit:** 04ac92ebb8540c5f1928d7a248e4179dbb6560e4
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (from READ06-003's reviewer-confirmed harness-wide failure cluster [1])
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

`packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts` (the failing assertions at ~:238 and ~:440, both projects) hard-pins `packages/platform/.origin-request-log.jsonl` (~:85), while the managed harness writes the origin request log to the run-scoped observation channel exported as `HOLO_ORIGIN_REQUEST_LOG_PATH` (surfaced to specs as `process.env.E2E_ORIGIN_REQUEST_LOG`). Under the managed harness — which is now the only place the suite runs, since READ06-003 un-quarantined it — the spec reads a stale-or-absent file and fails.

Fix the SPEC (the reviewer's explicit prescription — NOT a harness dual-write shim, which would be a second drifting log channel): resolve the log path as `process.env.E2E_ORIGIN_REQUEST_LOG` with the legacy literal path as fallback, the same pattern the re-rooted head specs use for serving-base derivation. Assertion semantics unchanged.

## Why

The harness-wide run must reach `0 failed` for READ06-003's AC-2 and for the managed harness to be a trustworthy gate. The spec ignoring the documented run-scoped env is the defect.

## How to verify

- **AC-1:** under the managed harness (cold start, `pnpm e2e:web` or the hold-mode recipe), `withdrawn-edge-cache.spec.ts` passes in BOTH projects; the log assertions still prove real growth + zero out-of-scope paths against the run-scoped file.
- **AC-2:** standalone (outside the harness, no env var set) the spec still passes using the legacy fallback path — the fix must not break the standalone recipe.
- **AC-3:** `pnpm typecheck` exit 0; diff touches ONLY the one spec file; no assertion semantics changed beyond the path resolution.

## CRITICAL CONSTRAINTS (Never tier)

- ONLY `packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts` may be edited.
- The harness is NOT to be edited (no dual-write shim); assertions stay byte-equal in strength.

## WRITE-ALLOWED:

- `packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts`
- `.tmp/FIX-READ06-003-1/**` (evidence)

**WRITE-PROHIBITED:**

- Everything else, including `scripts/lib/e2e-web/harness.mjs` and any product file.

## SPECIFICATION

**Objective.** The sprint-05 edge-cache spec honours the harness's run-scoped origin-request-log channel while keeping its standalone recipe working.

**Success state.** AC-1 green in-harness (both projects), AC-2 green standalone, AC-3's derivation-only diff.
