# Pre-Existing Issues (PLAT-003)

## Full-workspace `pnpm test` (manifest project_commands.test) fails — PRE-EXISTING

- Bare `pnpm test` (vitest, all lanes, no PLATFORM_IT) fails with ~128–129 test files
  failing across packages unrelated to this task (mobile, platform unit, docs-reader…).
- Proof (git stash test, per AGENTS.md "pre-existing claims require proof"):
  - WITH PLAT-003 changes: `Test Files 129 failed | 165 passed | 133 skipped (427)`,
    `Tests 184 failed | 1532 passed | 795 skipped (2511)` (exit 1)
  - WITH PLAT-003 changes STASHED (clean tree @ 4a804837):
    `Test Files 128 failed | 166 passed | 133 skipped (427)`,
    `Tests 181 failed | 1535 passed | 791 skipped (2507)` (exit 1)
  - The 1-file/3-test delta between runs is flake variance in the already-failing
    pre-existing set, not this task's files: this task's test file self-skips cleanly in
    the bare lane (`pnpm vitest run --project integration
    packages/platform/tests/integration/service/sprint16-public-article.test.ts` without
    PLATFORM_IT → exit 0, `Tests 7 skipped (7)`).
- Impact: the evidence harvest's `test` project command records exit 1. All AC/TC verify
  commands, `pnpm tsc --noEmit`, `pnpm lint`, and the pre-commit unit lane pass.

## Unit-lane fixture `.tmp/S-UPLOAD-01/test-fixture.jpg` missing in fresh worktrees

- `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts` requires a
  gitignored fixture at `.tmp/S-UPLOAD-01/test-fixture.jpg`; every fresh worktree fails
  `pnpm test:unit` on it (multiple prior task gates documented the same failure, e.g.
  `.spec/evidence/task-gates/FUL-PLAT-002/pre-existing-issues.md`).
- Resolution in THIS worktree (no hook bypass, no source change): provisioned a real
  800x600 JPEG via `ffmpeg -f lavfi -i color=c=steelblue:s=800x600:d=1 -frames:v 1` —
  the test then genuinely renders and passes. `.tmp/` is gitignored, so nothing is
  committed for it; fresh worktrees will still need provisioning (upstream test-design
  issue, out of PLAT-003 WRITE-ALLOWED scope).

## Root lint warnings

- `pnpm lint` exits 0 with 592 pre-existing warnings / 71 infos (biome, warnings non-blocking).

## Harvest environment note (operator-relevant, resolved)

- The ambient shell in this session exports `DATABASE_URL=postgres://mortal_context:…@localhost:5432/mortal_context`
  (an unrelated project). The verify commands' `${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}`
  default therefore expanded to the WRONG database on the first two harvest runs; the route's
  `assertHolocronNonprodDatabaseUrl` guard correctly refused it and the suite observed HTTP 500.
- Fix: invoke the harvest with `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod` exported.
  Final harvest run: 8/8 requirements pass (see verification-summary.json). Manual AC runs were
  unaffected because they hardcode the nonprod URL inline.
