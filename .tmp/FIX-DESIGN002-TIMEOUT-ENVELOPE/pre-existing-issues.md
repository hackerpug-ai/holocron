# Pre-Existing Issues (verified, not introduced by this task)

## repo-test unit-lane failures in this fresh worktree (verified pre-existing via git stash)

- The lefthook `repo-test` job (vitest unit lane) runs repo-wide once ANY
  non-web/mcp/docs-reader file is staged — this evidence bundle triggers it.
- Structural (reproduces on clean HEAD, stash-proof 2026-09-02T08:26Z):
  `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`
  requires the gitignored generated fixture `.tmp/S-UPLOAD-01/test-fixture.jpg`
  (800x600) which a fresh worktree never has. Provisioned by copying the
  canonical fixture bit-identical from the primary checkout (verified 800x600
  via sips) — local `.tmp` provisioning only, no source change. Any future
  fresh worktree hitting this should do the same; the long-term fix (commit
  the fixture or make the test self-skip) belongs to the mobile owners.
- Intermittent-under-I/O-storm (failed during a storm spike, passed on the
  stash-proof re-run minutes later — same tree contents for those packages):
  `mission-json-errors.test.ts`, `verify-decommission-inventory.test.ts`,
  `verify-no-convex-client.test.ts` (x2) — all four spawn bun/holo
  subprocesses with 5s test timeouts that the machine's disk storm (see
  io-storm-log.txt) can blow. Not reproducible on a quiet machine; not
  related to this bundle's content.

## Biome lint fails on packages/web at HEAD (pre-existing; also recorded by REGATE-WEB-009-R4)

- `pnpm --filter @holocron/web lint` (biome check) exits 1 with 3 errors,
  14 warnings, 1 info.
- Proof it is pre-existing: `git stash` + re-run on clean HEAD fails
  identically (stash round-trip captured in the session log; R4's stamped
  verification-summary.json records the same `"lint": {"exit_code": 1,
  "warnings": 14}` with `pre_existing_issues: true`).
- Proof my file is not implicated: zero diagnostics for
  `packages/web/e2e/figure-treatment.spec.ts` in the lint output
  (grep count 0). Affected files:
  `packages/web/components/ui/ai-elements/prompt-input.tsx`,
  `packages/web/components/ui/scroll-area.tsx`,
  `packages/web/components/ui/sidebar.tsx`,
  `packages/web/scripts/verify-hostile-public-boundary.mjs`.
- The repo's lefthook pre-commit gate (which is what actually blocks
  commits) scopes web lint to STAGED files with `--diagnostic-level=error`;
  my staged file passes clean. Commit 413d2888 landed through all hooks.

## public-asset-route.spec.ts REPO_ROOT overshoot (pre-existing; OUT OF SCOPE — external fix)

- `packages/web/e2e/public-asset-route.spec.ts:69` resolves REPO_ROOT by
  climbing FOUR levels from `e2e/` (copied from `e2e/fixtures/`'s
  four-level form per the FIX-E2E-MUTEX "alignment" comment), but this
  file sits one level shallower — so REPO_ROOT lands at
  `.kb-run-sprint/worktrees/` (the worktrees PARENT) in any worktree,
  and the blob-root fallback looks one directory too high.
- The primary checkout masks it: `holocron/packages/web/e2e` up-4 IS the
  repo root. R4-era greens were unaffected.
- Consequence in worktrees: WEB-006 AC-1/AC-4 fail with "Resolved seeded
  blob does not exist on the real filesystem" (seen in failed-pair-1).
- NOT fixed here (file outside WRITE-ALLOWED scope). Runs use the spec's
  own documented `E2E_BLOB_ROOT` override instead — the same remedy line
  the dispatch packet's REQ-2 verify specifies
  (`E2E_BLOB_ROOT=$PWD/.tmp/holocron-blobs`), already used by REGATE-R3/R4
  and FIX-E2E-MUTEX greens, and sanctioned by the supervisor mid-run.
- Already flagged by the FIX-E2E-MUTEX reviewer as a suggested
  EXTERNAL-FIX. Suggested follow-up: one-level fix (three-level climb in
  public-asset-route.spec.ts, or move the constant into
  canonical-reader-fixture.ts) + a worktree-path e2e smoke.

## Worker-side infra flake (observed once, first pair run-2)

- wrangler 4.127.1 dev process exited 1 mid-suite with
  `Error inside ProxyWorker ... cause: Network connection lost.`
  (crash log: ~/Library/Preferences/.wrangler/logs/wrangler-2026-09-02_06-24-59_750.log),
  killing the workerd serving 24731 and cascading ECONNREFUSED failures.
  Harness cleanup still verified 3/3 owned descendants. Unrelated to the
  committed change (run-1's worker served the full phase; the change only
  alters test-side waits). Classified as infra flake per supervisor ack;
  did not recur in the canonical pair.
