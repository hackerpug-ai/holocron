# PLATFORM-REQLOG — pre-existing issues encountered

## 1. Mobile unit test fails in a fresh worktree (missing gitignored fixture)

- **Symptom**: `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`
  fails with `missing fixture .tmp/S-UPLOAD-01/test-fixture.jpg` when the
  repo-wide unit lane runs in this kb worktree.
- **Proof of pre-existence**: with all PLATFORM-REQLOG changes stashed
  (`git stash -u`) the test still fails on the clean tree (exit=1, 1 failed).
  Restoring the changes and copying the committed canonical fixture
  (`packages/platform/tests/fixtures/test-fixture.jpg`, byte-pinned by
  `packages/mobile/tests/e2e/fixture-uri.test.ts`) to the expected gitignored
  path fixes it. Unit lane then passes: 90 files / 571 tests green.
- **Resolution**: root-cause fix (restore expected local fixture bytes); no
  test or product code changed for this.

## 2. platform-typecheck fails if `packages/platform/node_modules` is absent

- **Symptom**: `tsgo --noEmit -p tsconfig.src.json` reports pre-existing
  `LanguageModelV4`/`LanguageModelV3` drift in `src/inference/budget-ledger.ts`
  and `src/inference/telemetry.ts` — only when package-local dependency
  resolution is missing (an earlier `git stash -u` in this session removed the
  kb-worktree node_modules mirror; restored afterwards).
- **Proof**: with the per-package `node_modules` restored (mirroring the
  primary checkout's real install layout), `pnpm --dir packages/platform
  typecheck` exits 0 and the lefthook `platform-typecheck` job passes
  (commit aada32c9 hook log: ✔️ platform-typecheck).
- **Resolution**: environment restore only; no source change. The type drift
  itself is pre-existing on the primary install's platform-local dependency
  versions and out of PLATFORM-REQLOG scope.

## 3. Shared-database flake hazard (documented, mitigated in-suite)

- `holocron_nonprod` is shared across concurrent kb worktree runs; sibling
  suites reseed public tables mid-flight (observed once as a transient 404 on
  the `share-e2e-plain` fixture during an earlier GREEN attempt). The
  PLATFORM-REQLOG suite mitigates this by seeding run-unique published rows
  and re-asserting the row before each fetch (idempotent re-insert), so no
  externally-triggered reset can flake the suite. Three consecutive full
  GREEN runs after the fix (exit=0 each).
