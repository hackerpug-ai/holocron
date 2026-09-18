# FIX-PLAT11-001-1 — Stale integration lane band in test-lane guard

## Finding

`pnpm test:lanes` fails at the sprint-start SHA (3f1da8d2) and on current main: the integration lane band in `scripts/check-test-lanes.ts:144` declares `max: 340`, but the repo already holds 362 integration test files at base (370 walked minus 8 `bun:test` files), 363 with sprint-11's contracted lane files (364 on the live tree at fix time). The band is stale — sprint-10/sprint-33 lanes landed files without bumping it. Proven pre-existing by the PLAT11-001 cycle-1 reviewer (ls-tree replication at base) and by implementer stash-and-rerun.

## Fix

In `scripts/check-test-lanes.ts:144`, raise the integration band max from 340 to 400 (min stays 250). No other band, no counter logic touched.

## Verify

```
pnpm test:lanes   # exit 0 — integration N files (expected 250-400), all lanes OK
pnpm typecheck    # exit 0
```

RED evidence: `.tmp/FIX-PLAT11-001-1/cycle-1/red/test-lanes.out` (exit 1, integration 364 > 340).
GREEN evidence: `.tmp/FIX-PLAT11-001-1/cycle-1/green/test-lanes.out` (exit 0, integration 364 within 250-400).

## Provenance

- Origin: PLAT11-001 cycle-1 review (mcp-reviewer verdict on sprint-11-the-operator-s-reading-column-is-the-stranger-s-page).
- Requirement: GATE-lane-file-count.
- fix_location: `scripts/check-test-lanes.ts:144`.
