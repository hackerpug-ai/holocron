# FUL-PLAT-013 — pre-existing issues (proof recorded)

## 1. `packages/mobile` unit test fails without the S-UPLOAD-01 fixture

- Symptom: `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`
  asserts `existsSync(.tmp/S-UPLOAD-01/test-fixture.jpg)` — the gitignored
  fixture is absent in this fresh worktree.
- Proof (git stash && rerun): with all FUL-PLAT-013 changes stashed
  (stash 5bff8591f66ee986edf2b8a1f7ce86a6beb761b7), the test fails identically:
  `1 failed` — same missing-fixture assertion. Re-run WITH the changes restored
  and the fixture copied from the primary checkout's `.tmp/S-UPLOAD-01/`
  (800×600 JPEG, untracked ephemera): `pnpm test:unit` → 595 passed, 0 failed.
- Resolution: environment provisioning only (copied the fixture into the
  worktree's gitignored `.tmp/`). No `packages/mobile/**` source touched
  (writeProhibited respected).

## 2. Platform-package strict typecheck caught during pre-commit

- `packages/platform` owns `tsconfig.src.json` (noUncheckedIndexedAccess); the
  first hook run flagged `ranking[0]`/`aged[0]` as possibly-undefined in
  `src/fulcrum/selector.ts`.
- Resolution: replaced index accesses with `.at(0)` + an explicit fail-closed
  throw, and `ranking.find(...)` for the aged winner — behavior-identical;
  full selector IT suite re-run green afterwards (see full-suite-green.txt).

## 3. Postgres mission_runs retention purge (environment observation)

- Minutes after test runs, a background process on this host deletes
  `mission_runs` rows (seeded `candidates` persist; `mission_runs` /
  `mission_events` for those runs are purged). The selector's persisted
  selection events are re-creatable per run and were captured in-run in the
  committed artifacts (`*-seeded-artifact.json`, `seeded-value-proof.txt` —
  queried immediately after a fresh run). Not caused by this task; flagged for
  the orchestrator.
