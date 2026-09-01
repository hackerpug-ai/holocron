# Pre-Existing Issues (WEB-005)

## Root `pnpm test` (vitest full suite) — mass failures in live-service platform integration tests

Harvest's `project_commands.test` runs the root vitest suite. It fails on
`packages/platform/tests/integration/*` live-service specs requiring docker /
mastra / fleet services this sandbox does not run — the same incident WEB-006
documented in this sprint.

Stash proof (run 2026-09-01, this worktree):

- WITH this task's diff present: `119 failed | 176 passed | 135 skipped (430 files)`
- WITHOUT (git stash -u, re-run, stash pop): `126 failed | 169 passed | 135 skipped (430 files)`

The two runs differ only by sibling-agent churn on the shared `holocron_nonprod`
database (these integration tests read live services); both runs fail on the
same class of live-service specs. `packages/web` contributes zero failing
files — vitest does not execute Playwright specs. No failing file is authored
or modified by this task.

## The actual pre-commit gates are green

- Root `pnpm test:unit` (the repo-test pre-commit gate for `packages/platform`):
  `90 files passed | 5 skipped`, `571 passed | 30 skipped` — green with this
  task's `seed-e2e.ts` change present.
- Root `pnpm tsc --noEmit`: exit 0.
- Root `pnpm lint` (biome): exit 0 (589 pre-existing warnings at root
  severity threshold; captured in `lint-output.txt`).
- `pnpm --filter @holocron/web typecheck` (tsgo): exit 0.
- `pnpm --filter @holocron/web lint` (biome): clean on both authored files.

## Known collision introduced by the supervisor-granted seed addendum (follow-up required)

`packages/platform/src/cli/__tests__/seed-e2e.test.ts` (WRITE-PROHIBITED to
this task) pins the seeded corpus at **17 documents** and the `share-e2e%`
token list to exactly `['share-e2e-figures', 'share-e2e-plain']`
(PLAT-001 AC-1/AC-3/AC-4, `itLive`-gated: skipped unless `PLATFORM_IT=1`).
The supervisor-granted WEB-005 addendum adds an 18th document with token
`share-e2e-hostile`, so the next `PLATFORM_IT=1` live run of that spec will
fail on those pins until they are updated (17→18, token list + 1 entry).
Unit lane (`pnpm test:unit`, the pre-commit gate) skips these tests, so the
commit gates stay green. Orchestrator follow-up: update the PLAT-001 pins.
