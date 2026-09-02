# Pre-Existing Issue Blocking the First Commit Attempt (RESOLVED)

## Root vitest unit failure — S-UPLOAD-01 mobile unit test

- **Failure**: `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`
  > "renders test-fixture.jpg at 800x600 with attach-preview mounted and non-empty URI"
  > `AssertionError: missing fixture .../.tmp/S-UPLOAD-01/test-fixture.jpg: expected false to be true`
- **Impact on this task**: the root lefthook `repo-test` gate runs the whole
  root vitest suite; this one failure rejected the first commit attempt.
- **Pre-existing proof (stash protocol)**: `git stash -u` → re-ran the failing
  test on CLEAN HEAD (`51866d8b`, before any FIX-E2E-MUTEX change) →
  identical failure → `git stash pop`. The failure does not involve any file
  this task touches (packages/web/e2e/**, scripts/lib/e2e-web/**).
- **Root cause**: the unit test hard-depends on an UNTRACKED, worktree-local
  fixture at `.tmp/S-UPLOAD-01/test-fixture.jpg`, which another task's
  (S-UPLOAD-01) flow plants. A fresh worktree never has it. The bytes are
  committed at `packages/mobile/assets/e2e/test-fixture.jpg` ("same bytes as
  packages/platform/tests/fixtures/test-fixture.jpg", per the fixture-uri
  lib header).
- **Resolution**: provisioned the fixture from the committed bundled asset —
  `cp packages/mobile/assets/e2e/test-fixture.jpg .tmp/S-UPLOAD-01/` —
  byte-identical to the primary checkout's copy (sha256 `963d26ebe28dcc92225480f44d6ba79e4c6b099e`
  on both). No tracked file touched. Root `repo-test` gate green afterward
  (1 failed → 0 failed, 595 passed).
- **Residual risk for the team**: every fresh worktree/clone will hit this
  until either the test skips when the fixture is absent, a setup script
  plants it, or the test generates it. Suggested follow-up task:
  make `preview-thumbnail.test.ts` self-provision from the committed bundled
  asset (or fail with a copy-paste remedy naming the bundled source path).
