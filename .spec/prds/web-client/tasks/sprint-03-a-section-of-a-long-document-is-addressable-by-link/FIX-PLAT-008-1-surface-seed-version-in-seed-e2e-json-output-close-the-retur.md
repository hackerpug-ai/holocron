# FIX-PLAT-008-1: Surface `seed_version` in `seed:e2e --json` output — close the return-object and CLI-serializer halves together

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `mastra-implementer` · **Type:** FIX · **Points:** 1 · **Wave:** B
> **Status:** ✅ Completed
> **Commit:** f9b6c0c0a0c7c6383409e2257b3b6b286e8bd6ba · **Priority:** P0
> **Proposed By:** orchestrator (from PLAT-008 cycle-1 review findings)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** PLAT-008's cycle-1 review proved that `pnpm seed:e2e --json` prints **no
`seed_version` key at all** (`jq -r '.seed_version'` → `null`), while this sprint's gate step 1
and PLAT-008's own AC-4/TC-9/G-4 pin `"seed_version": 16` verbatim. The hole has two halves, both
pre-existing at base d1a10a17: (1) `seedE2eDatabase`'s success-path return object
(`packages/platform/src/db/seed-e2e.ts`, ~line 1434) never sets `seed_version`; (2) the
`case 'seed:e2e':` JSON serializer in `packages/platform/src/cli/holo.ts` (~lines 4807-4828)
hand-picks fields and never includes it. This task closes both halves so the printed value always
equals the module's current `E2E_SEED_VERSION`.

**Success state.** `pnpm seed:e2e --json | jq -r '.documents, .seed_version'` prints `18` and then
the value of `E2E_SEED_VERSION` at that revision (read from the module, never hardcoded in the
test), against the real `holocron_nonprod` Postgres.

## Critical constraints

**MUST**
- Derive the expected value at verification time from the module's exported `E2E_SEED_VERSION`
  (import it; do not paste `15` or `16` into assertions).
- Set `seed_version` on BOTH the success and error-path returns of `seedE2eDatabase` (error path
  may report the attempted version).

**NEVER**
- Never alter the corpus wiring, changelog, or any other seed-e2e.ts content PLAT-008 owns — this
  task touches exactly the return object(s) and the CLI serializer line(s).
- Never weaken or skip any existing test.

**STRICTLY**
- Only `packages/platform/src/db/seed-e2e.ts` (return objects only), `packages/platform/src/cli/holo.ts`
  (the seed:e2e JSON serializer only), `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
  (additive assertions), and `.tmp/FIX-PLAT-008-1/**` may change.

## Acceptance criteria

#### AC-1 — `seed:e2e --json` reports the module's seed_version against the real database

**GIVEN** a real `holocron_nonprod` Postgres reachable via the worktree's configured credentials
**WHEN** `pnpm seed:e2e --json` runs and its stdout is parsed as JSON
**THEN** `.seed_version` equals the module's exported `E2E_SEED_VERSION` and `.documents` equals 18

- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** `FIX-PLAT-008-1 AC-1 seed:e2e --json reports the module seed_version`
- **VERIFY:** `PLATFORM_IT=1 pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "FIX-PLAT-008-1 AC-1"`

#### AC-2 — The existing suite stays green, additively

**GIVEN** the full seed-e2e test file
**WHEN** it runs
**THEN** every pre-existing test outcome is unchanged and the diff on the two source files is
confined to the return objects and the serializer

- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** full-file run
- **VERIFY:** `pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts && git diff --stat`

## Guardrails

- **write_allowed:**
  - `packages/platform/src/db/seed-e2e.ts`
  - `packages/platform/src/cli/holo.ts`
  - `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
  - `.tmp/FIX-PLAT-008-1/**`
- G-1: RED evidence under `.tmp/FIX-PLAT-008-1/cycle-1/red/` shows `.seed_version` null today;
  GREEN shows it equal to the module value.
- G-2: `git diff --name-only` is a subset of write_allowed.
- **depends_on:** ['PLAT-009']
