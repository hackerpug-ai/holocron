# FUL-PLAT-015 pre-existing issues

- `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`
  failed under `pnpm test:unit` (missing untracked fixture
  `.tmp/S-UPLOAD-01/test-fixture.jpg`). PROVEN pre-existing: with all FUL-PLAT-015
  changes `git stash -u`'d, the test still failed. Root cause: fresh sprint
  worktree lacks the generated fixture that exists in the main checkout
  (2026-08-24). Unblocked by copying that generated fixture into gitignored
  `.tmp/` — no tracked file changed. Unit gate after restore: 595 passed / 0 failed.
- Host Postgres (postgresql@18, brew) dropped mid-run (~00:50, stale postmaster
  after an external stop). Restored via brew services restart; data intact
  (holocron_nonprod reachable, candidate count preserved). Unrelated to this diff.
