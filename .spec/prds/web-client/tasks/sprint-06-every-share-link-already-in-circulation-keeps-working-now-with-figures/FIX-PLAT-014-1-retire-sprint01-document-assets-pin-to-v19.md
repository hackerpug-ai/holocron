# TASK: FIX-PLAT-014-1 — Retire sprint-01's seed-report document_assets pin from 3 to the correct v19 value

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** mastra-implementer · **Type:** INFRA · **Points:** 1 · **Wave:** B (after PLAT-014 lands)
> **Status:** ✅ Completed
> **Commit:** 66a7f4c99462ce5a8de29896931b151cad98e5ed
> **Priority:** P0 · **Assignee:** mastra-implementer · **Proposed by:** kb-run-sprint driver (judgment table, earlier-lane row)
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

PLAT-014 correctly moved the seeded corpus to `seed_version: 19` / `document_assets: 6`. Three pins in this earlier-sprint test still assert the v18-era `document_assets: 3` seed report and now fail against a correctly seeded database:

- `packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts:229` — `expect(firstReport?.document_assets, 'seed --json document_assets').toBe(3);`
- `packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts:391` — `expect(firstReport?.document_assets, 'first report document_assets').toBe(3);`
- `packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts:393` — `expect(second.report.document_assets, 'second report document_assets').toBe(3);`

Retire those three pins from `3` to `6`. Nothing else in the file moves: the document-12-scoped join pin (`figuresAssetJoin` → `document_assets still exactly 3` around :397) is scoped to document 12's own three assets, which are unchanged by the retokening, and MUST stay `3`.

## Why

The v19 seed genuinely carries six `document_assets` rows (document 12's three + document 7's three new join rows). Leaving the pin at 3 makes every later broad lane that touches this file fail against a CORRECTLY seeded database — the same leftover-state failure mode that cost sprint-03 two review cycles.

## How to verify

- **AC-1:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` — exit 0, all tests passed (this verify selects only this task's WRITE-ALLOWED file; it is not a copy of any parent serial-chain AC)

## CRITICAL CONSTRAINTS (Never tier)

- MUST NOT touch any file other than `packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts`.
- MUST NOT weaken, skip, or delete any other assertion in that file. Only the three named literal pins move `3` → `6` (plus their assertion messages if they name the count).
- MUST NOT change any product source. PLAT-014's seed change is already correct; this task only retires stale expectations.
- The document-12 join pin and content-hash assertions stay byte-identical.

## WRITE-ALLOWED:

- `packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts`

**WRITE-PROHIBITED:**

- Everything else, including `packages/platform/src/db/seed-e2e.ts` and all `packages/web/**`.
- Any file not explicitly listed in WRITE-ALLOWED

## SPECIFICATION

**Objective.** The sprint-01 seeded-public-article integration suite passes against the v19 seed with no weakened assertions.

**Success state.** AC-1's verify exits 0 with every test passing, and `git diff` shows exactly the three pin literals changed.
