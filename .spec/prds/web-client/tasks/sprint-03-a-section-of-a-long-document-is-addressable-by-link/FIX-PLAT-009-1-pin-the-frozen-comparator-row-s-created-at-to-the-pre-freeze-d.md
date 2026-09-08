# FIX-PLAT-009-1: Pin the frozen comparator row's `created_at` to the pre-freeze date so the live 4026-byte/sha256 literal holds on any calendar day

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `mastra-implementer` · **Type:** FIX · **Points:** 1 · **Wave:** B
> **Status:** ✅ Completed
> **Commit:** e8f17fa0820c9948a8cef58ddcb4bf1618e07282 · **Priority:** P0
> **Proposed By:** orchestrator (from PLAT-009 cycle-1 review findings)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** `packages/platform/src/db/seed-e2e.ts` inserts every loop document with
`created_at = now()`. The Sprint 29 byte-frozen cutover comparator — document 1, share token
`e2e-share-token-00000000-0000-4000-8000-000000000001` — was captured with
`createdAt = Date.UTC(2026, 7, 2)` (see `FROZEN_COMPARATOR_DOC` in
`packages/platform/tests/integration/service/article-provenance-projection.test.ts:44`), which is
exactly why the unit-level PLAT-006 AC-5 test passes byte-exact while the LIVE origin render
drifts with today's date (4030 bytes / `04f693…` on 2026-09-07, vs the frozen 4026 /
`8774761a…`). PLAT-009's review proved the divergence is pre-existing (identical on the pre-edit
baseline commit) and write-prohibited for that task. This task pins the comparator row's
`created_at` to `2026-08-02T00:00:00Z` so the live curl gates (PLAT-009 TC-1/TC-2, gate step 6)
reproduce the committed fixture literals on any day, from any fresh reseed.

**Success state.** After `pnpm seed:e2e --reset`, a real running origin serves the comparator
token at exactly 4026 bytes with sha256 `8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9`
(read from the committed fixture JSON at verification time, never hardcoded in the test), and the
existing PLAT-005 / PLAT-009 / PLAT-006 test blocks pass unedited.

## Critical constraints

**MUST**
- Derive the expected byteLength and sha256 in every new assertion by reading
  `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json` at run time.
- Pin ONLY the document-1 comparator row. Every other seeded row keeps its current
  `created_at = now()` behavior.
- Export the pinned timestamp as a named constant from `seed-e2e.ts` so the unit suite derives it
  through one code path (same pattern as `e2eDerivedShareToken`).

**NEVER**
- Never touch `packages/platform/src/http/article.ts` (PLAT-009 owns it, already landed).
- Never edit the committed baseline fixture JSON or any test asserting on it.
- Never weaken, delete, or skip any existing assertion in `seed-e2e.test.ts` or
  `article-provenance-projection.test.ts`.

**STRICTLY**
- Only `packages/platform/src/db/seed-e2e.ts`, `packages/platform/src/cli/__tests__/seed-e2e.test.ts`,
  and `.tmp/FIX-PLAT-009-1/**` may change.

## Acceptance criteria

#### AC-1 — A fresh reseed makes the live origin byte-reproduce the frozen comparator on any day

**GIVEN** a freshly reset seeded `holocron_nonprod` and a real origin running this worktree's code
**WHEN** `curl -s http://127.0.0.1:<port>/article/e2e-share-token-00000000-0000-4000-8000-000000000001` runs
**THEN** the response is exactly 4026 bytes and its sha256 equals the fixture JSON's `sha256` value

- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** `FIX-PLAT-009-1 AC-1 fresh reseed renders the frozen comparator byte-exact on the live origin`
- **VERIFY:** `PLATFORM_IT=1 pnpm --filter @holocron/platform vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "FIX-PLAT-009-1 AC-1"`

#### AC-2 — Only the comparator row is pinned; the seed report and every existing block stay green unedited

**GIVEN** the full `seed-e2e.test.ts` suite and the PLAT-005/PLAT-009 describe blocks
**WHEN** the suite runs
**THEN** every pre-existing test passes with a zero-line diff on its assertions (git diff may only
add the new block and the pinned constant)

- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** full-file run, all green
- **VERIFY:** `pnpm --filter @holocron/platform vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts && git diff -- packages/platform/tests/integration/service/article-provenance-projection.test.ts | wc -l` (prints 0)

## Guardrails

- **write_allowed:**
  - `packages/platform/src/db/seed-e2e.ts`
  - `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
  - `.tmp/FIX-PLAT-009-1/**`
- **write_prohibited:** everything else, including `packages/platform/src/http/article.ts` and
  `packages/platform/tests/fixtures/sprint29/**`.
- G-1: `git diff --name-only` is a subset of write_allowed.
- G-2: RED evidence under `.tmp/FIX-PLAT-009-1/cycle-1/red/` shows AC-1 failing before the pin
  (today's live render drifting from the fixture), GREEN after.
- **depends_on:** ['PLAT-009']
