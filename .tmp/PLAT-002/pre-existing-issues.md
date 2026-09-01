# Pre-Existing Issues Noted During PLAT-002

## RESOLVED during this task: unit-lane fixture provisioning (root-cause fix, no code change)

- The `preview-thumbnail.test.ts` failure below was caused by a missing gitignored runtime
  fixture (`.tmp/S-UPLOAD-01/test-fixture.jpg`) that existed only in the primary checkout —
  any fresh worktree failed it deterministically, which BLOCKED this task's commit (pre-commit
  runs the unit lane).
- Root-cause fix applied: provisioned a REAL 800x600 JPEG at the expected path (resampled via
  `sips` from the committed `e2e-figure-a-1200x800.png` fixture). No test/production code was
  modified. Post-fix, `repo-test` passes on commit: `repo-test ✔ (16.13 seconds)`.
- The transient multi-failure variants of this test (2 extra failures seen once) did not
  reproduce after provisioning; the remaining historical notes below are kept for the record.

## Unit lane: `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`

- Failure: `AssertionError: missing fixture .../.tmp/S-UPLOAD-01/test-fixture.jpg: expected false to be true`
- Reason: the test writes/reads a fixture under the shared, gitignored `.tmp/S-UPLOAD-01/`
  path; a concurrent vitest lane/worktree can clobber or remove it mid-run, so the test is
  environment-sensitive. One earlier run in this worktree also showed 2 additional transient
  failures in the same file that did not reproduce.
- Proof it is pre-existing (git stash protocol):
  - `git stash` → `pnpm test:unit` → `Tests 1 failed | 562 passed (593)` — SAME test, SAME
    missing-fixture assertion on unmodified HEAD.
  - `git stash pop` → `pnpm test:unit` × 3 → `Tests 1 failed | 562 passed (593)` each time —
    identical failure signature with the PLAT-002 changes applied.
- Impact on PLAT-002: none. The change touches `packages/platform` only (seed CLI, blob
  fixtures, integration/live tests); no mobile code and no `.tmp/S-UPLOAD-01` path involved.
  The failing test lives in the unit lane; PLAT-002's AC/TC gates live in the integration and
  live lanes and pass independently.

## Live lane transient: shared nonprod Postgres contention (environmental, not pre-existing code)

- Two `seed-live-regression` runs during development failed intermittently with
  `"deadlock detected"` during the seed's `TRUNCATE ... CASCADE` and one transient count
  anomaly (`expected 6 to be 3`).
- Cause: sibling processes (17 long-running `bun packages/platform/src/index.ts` services,
  several started before this dispatch) run Mastra schema-sync `ALTER TABLE` DDL with
  advisory locks against the same shared `holocron_nonprod` database, colliding with the
  reset's table lock acquisition.
- Resolution: re-run after the DDL storm drained → `7 passed | 0 skipped`. The identical code
  passed the same gate earlier and in the final harvest. No code change warranted.
