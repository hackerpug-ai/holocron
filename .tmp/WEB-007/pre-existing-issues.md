# Pre-Existing Issues — WEB-007

All issues below were proven pre-existing by `git stash` → re-run → identical
failure → `git stash pop` (both proofs executed during this task), and none
originate from this task's three files.

## 1. Typecheck: 31 errors in `e2e/figure-treatment.spec.ts` (RESOLVED at final base)

- At the original base (3778cc4a): `pnpm --filter @holocron/web typecheck`
  failed with 31 TS errors, ALL in `e2e/figure-treatment.spec.ts`
  (TS2307 `@playwright/test` unresolvable + cascading implicit-any), because
  DESIGN-002 landed playwright-importing specs while WEB-008's dependency
  provisioning (df2a0112) was still unmerged.
- Stash proof: 31 errors with this task's changes stashed; 31 with them
  applied; zero errors name this task's files.
- Resolution: supervisor advanced this branch's base to main's tip
  (5b0d9f56), which includes WEB-008's `@playwright/test` 1.62.1. Final
  harvest typecheck: exit 0.

## 2. Unit lane: missing generated fixture (REPAIRED in-environment)

- First commit attempt was blocked by pre-commit `repo-test`
  (`pnpm test:unit`): `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`
  asserts `existsSync('.tmp/S-UPLOAD-01/test-fixture.jpg')` — a fixture that
  is (a) untracked and (b) has no generator script in the repo, so every fresh
  worktree fails this test. Stash proof: identical single failure with this
  task's changes stashed (1 failed / 570 passed).
- Repair: materialized a REAL 800×600 JPEG at the exact demanded path
  (`sips -s format jpeg -z 600 800 packages/mobile/assets/icon.png --out
  .tmp/S-UPLOAD-01/test-fixture.jpg`). Unit lane after repair: 90 files /
  571 tests passed, 0 failed. The file lives in gitignored `.tmp/` and is not
  part of this commit; the underlying test-design issue belongs to the mobile
  surface, not this task.

## 3. Lint warnings (non-blocking, repo-wide)

- `pnpm lint` (root biome) exits 0 with 589 pre-existing warnings across 1400
  files. This task's three files are biome-clean (`biome check` on exactly
  those paths reports no diagnostics).
