# Failed pair 1 (superseded; preserved outcome-keyed, never overwritten)

Both runs of the first back-to-back attempt FAILED for causes OUTSIDE the
task's committed change (413d2888 — figure-treatment.spec.ts budget/waits
only). DESIGN-002 AC-3 itself PASSED in both runs.

## run-1 (52 passed / 4 failed / 0 skipped, exit 1)
Sole failure family (4 tests, both engines): WEB-006 AC-1 + AC-4 —
`Error: Resolved seeded blob does not exist on the real filesystem:
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/.tmp/holocron-blobs/...`

Cause: PRE-EXISTING REPO_ROOT overshoot in `public-asset-route.spec.ts` —
the spec sits in `e2e/` (one level shallower than `e2e/fixtures/`) but
climbs FOUR levels (copied from the fixture's four-level form per the
FIX-E2E-MUTEX "alignment" comment), so its REPO_ROOT lands at
`.kb-run-sprint/worktrees/` (the worktrees PARENT), not the worktree root.
The primary checkout masks this: `holocron/packages/web/e2e` up-4 IS the
repo root. Worktrees expose it. Out of this task's WRITE-ALLOWED scope —
NOT modified. Remedy: the spec's own documented `E2E_BLOB_ROOT` override,
set to the harness-provisioned root (harness.mjs:350:
`HOLO_BLOB_ROOT ?? <repoRoot>/.tmp/holocron-blobs`; seed.log confirms the
seed wrote the 3 figure blobs exactly there).

## run-2 (23 passed, then worker death mid-suite; exit 1)
Playwright phase 59.2s: 23 passed, then a cascade of
`page.goto: Could not connect` / `ECONNREFUSED 127.0.0.1:24731`.
Cause: the run's wrangler 4.127.1 dev process exited 1 at 2026-06-02
06:25:17Z with `Error inside ProxyWorker ... cause: Network connection
lost.` (crash log: ~/Library/Preferences/.wrangler/logs/wrangler-2026-09-02_06-24-59_750.log)
— the wrangler↔workerd control connection dropped, killing the worker
mid-suite. Infrastructure flake; unrelated to the committed change (run-1's
worker served the full phase; the change only alters test-side waits).
