# TASK: FIX-PLAT-012-1 — Retire the seed-v18 corpus pins in sprint01-seeded-public-article.test.ts (documents 18 → 19)

> **Sprint:** [sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge](./SPRINT.md)
> **Agent:** — · **Type:** INFRA · **Points:** 1 · **Wave:** B (dispatched after PLAT-012 merges)
> **Status:** ✅ Completed
> **Commit:** 10dcd4768690133a6d1585b85bb3ce5b460ae54b (APPROVED cycle 1; merged 481a2c38). Full-file lane run judged a strengthening over the -t slice. Environment note for future sessions: bare `pnpm lint` under the rtk wrapper can crash biome children (exit 254) — proven environmental, identical on pristine main; the lefthook pre-commit biome (outside rtk) is the authoritative gate and passed.
> **Priority:** P1 · **Assignee:** mastra-implementer · **Proposed by:** orchestrator (kb-run-sprint judgment table)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Retires the three stale documents-18 pins in `packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` (lines ~230, ~390, ~392: `toBe(18)` on `firstReport?.documents` / `second.report.documents`, plus the `'corpus remains 18 documents'` message) to the seed-v18 corpus of 19 documents, so the platform integration lane returns to green after PLAT-012's seed growth.

## Why

PLAT-012 grew the e2e seed to 19 documents / seed_version 18 (verdict-observed: two failures, both `expected 19 to be 18`, 3 passed / 2 failed on this file's lane). The file is outside PLAT-012's write-allowed set, so the orchestrator charters this follow-up. Without it the platform integration lane stays red for every later run.

## How to verify

- **RED (against the pre-fix file, post-PLAT-012 trunk):** run the file's live integration lane — it fails with `expected 19 to be 18` at the pins. Capture the output under `.tmp/FIX-PLAT-012-1/cycle-1/red/`.
- **GREEN:** the same lane exits 0, 0 failed, after the pins read 19.
- **Scope:** `git diff --name-only` — only `packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` (+ committed `.tmp/FIX-PLAT-012-1` evidence).
- **typecheck:** `pnpm --filter platform typecheck` — exit 0.

## Scope

**WRITE-ALLOWED:**

- `packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` (MODIFY — the documents-18 pins and their failure messages only)
- `.tmp/FIX-PLAT-012-1/**` (NEW — RED/GREEN evidence, committed with `git add -f`)

**WRITE-PROHIBITED:**

- `packages/platform/src/db/seed-e2e.ts` and every other PLAT-012 file — the seed change is landed; never touch it here
- any other test file — if you find ANOTHER stale documents-18 pin outside this file, do NOT edit it; name it in `blockers`
- **The database: NEVER run `pnpm seed:e2e` or any seed CLI from this task.** Your worktree's seed code is whatever trunk carries after the PLAT-012 merge (v18), but reseeding is PLAT-012's gate's job, not yours; the lane you run seeds via its own subprocess (`startLiveService` + runHolo), which is the only sanctioned seeding in this task.

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Retire ONLY the stale documents-18 pins in this one file to the v18 corpus (19 documents), message strings included — no assertion may be weakened below what PLAT-012 proves (19 documents, seed_version 18)
- MUST: Capture the pre-fix failing run (RED) and the post-fix passing run (GREEN) under `.tmp/FIX-PLAT-012-1/cycle-1/{red,green}/`
- MUST: Run the file's live integration lane exactly as the file's own header/convention runs it (PLATFORM_IT-gated live lane; the same command PLAT-012's implementer used when it observed `expected 19 to be 18`)
- NEVER: Never weaken, delete, or skip any other assertion in the file (the document_assets = 3 pin stays; the double-reset convergence structure stays)
- NEVER: Never touch the seed, the fixture, the database out-of-band, or any file outside WRITE-ALLOWED
- NEVER: Never mark complete while the lane is red or evidence is missing
- STRICTLY: This task exists because the file was outside PLAT-012's write set — the fix is mechanical pin retirement; anything larger is a new blocker, not scope creep

## SPECIFICATION

**Objective:** After PLAT-012 lands (trunk seed = v18, 19 documents), update this integration file's corpus pins so its live lane passes again.

**Success state:** The file's lane exits 0 with the pins reading 19; RED captured before the edit; no other file changed.

## ACCEPTANCE CRITERIA

### AC-1: The file's live integration lane is green with v18 pins [PRIMARY]
  GIVEN: trunk carries PLAT-012's v18 seed
  WHEN:  the file's live integration lane runs
  THEN:  exit 0, 0 failed — the corpus pins read 19 and every other assertion passes unchanged

  TEST_TIER:             integration
  VERIFICATION_SERVICE:  real seeded Postgres (holocron_nonprod) via the file's own subprocess-seeded live lane
  TEST_FILE:             packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts
  VERIFY:                the file's live lane command as documented in the file (PLATFORM_IT-gated), e.g. `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` — confirm the exact lane name from `vitest.workspace.ts` before running

## DEPENDENCIES

- Depends on: PLAT-012 (the RED is only real against the v18 seed)
- Blocks: — (the sprint gate needs a green integration lane before the human gate runs)

</details>
