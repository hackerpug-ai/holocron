# TASK: FIX-READ05-001-2 — Coldboot lint reads negating prose: reword the withdrawn-page spec's two comment mentions of the edge-state directory

> **Sprint:** [sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge](./SPRINT.md)
> **Agent:** — · **Type:** FIX · **Points:** 1 · **Wave:** D'' (after FIX-EDGE-004-1 merges; before the human gate re-run)
> **Status:** ✅ Completed
> **Commit:** 67168987772434473dcd49c7963d17e7654cce46 (reviewer APPROVED cycle 1; merged to main as 5dece4eee)
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** orchestrator (kb-run-sprint judgment table; escalated by the human-gate run 2026-09-11)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

The human gate's own governed lint fails on PROSE, not behavior:

`python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` → exit 1

```
packages/web/e2e/sprint-05/withdrawn-page.spec.ts:58: forbidden seed matched /\.wrangler/state/ ('.wrangler/state') — start from the human's cold-boot state, not a seeded world
packages/web/e2e/sprint-05/withdrawn-page.spec.ts:192: forbidden seed matched /\.wrangler/state/ ('.wrangler/state') — start from the human's cold-boot state, not a seeded world
```

Both lines are BLOCK COMMENTS whose meaning is the exact opposite of a violation: they state the spec "never purging .wrangler/state, never restarting the Worker". The checker (by policy design — see `.spec/e2e-policy/coldboot.json` `$comment`) scans test sources raw and cannot parse negation. The spec is compliant; its prose carries the forbidden literal. Fix: reword the two comment lines so the constraint is stated without the literal token (e.g. "the Worker's local edge-state directory"), changing NOTHING else.

## Why

Gate step 13's second command targets `withdrawn-edge-cache.spec.ts` (passes), and run_flow's per-flow coldboot lint targets BOTH lane specs — the page flow can therefore never grade `coldboot_ok=true`, so `UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page` can never PASS the gate evidence check and the human gate is unreachable. Evidence: `.gate-evidence/2026-09-11T02:09:00Z/step1.log` (coldboot_ok=False on the page flow with the lint output above), reproduced manually 2026-09-11.

## How to verify

- **RED:** the lint command above exits 1 on trunk (`main`) with the two matches quoted.
- **GREEN:** the same command exits 0 (`coldboot_ok=true`), AND the governed surface lint `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --policy .spec/e2e-policy/surface.json --governed` still exits 0, AND the locked page lane still exits 0 (1 passed): `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"`.
- **Scope:** `git diff --name-only` — exactly one file.

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-05/withdrawn-page.spec.ts` (MODIFY — the two comment lines at ~58 and ~192 ONLY; every assertion, selector, literal, timeout, and code statement byte-identical)
- `.tmp/FIX-READ05-001-2/**` (NEW — RED/GREEN evidence, committed `git add -f`)

**WRITE-PROHIBITED:**

- `.spec/e2e-policy/**` — the locked policy is the gate; weakening a pattern to pass is the cardinal sin
- `~/Projects/brain/tools/e2e-surface/**` — shared gate tooling, outside this sprint
- every assertion-bearing line of the spec — a weakened or deleted assertion is an automatic rejection
- any file not listed above

## CRITICAL CONSTRAINTS (Never tier)

- MUST: the two comments keep their meaning (the spec does not arrange cold-boot state; the Worker is never restarted or purged from inside the test) — only the literal token `.wrangler/state` disappears from the prose.
- MUST: `git diff` shows exactly the two comment hunks and nothing else.
- NEVER: no policy edit, no checker edit, no assertion edit, no `eslint-disable`-style suppression.

## DEPENDENCIES

- Depends on: FIX-EDGE-004-1 (merged)
- Blocks: the human testing gate (step 13's lint class + the page flow's coldboot_ok)
