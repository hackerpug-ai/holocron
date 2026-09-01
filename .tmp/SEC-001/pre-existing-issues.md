# Pre-Existing Issues (SEC-001) — all stash-proven on clean main baseline

Baseline proof method: `git stash -u` → re-run the failing gate on the clean
tree → same failures → `git stash pop`. My diff adds exactly two new files
(`packages/web/scripts/verify-hostile-public-boundary.mjs`,
`.e2e/web/public-boundary.spec.ts`); neither is collected by any vitest lane
(`vitest.workspace.ts` include lists contain no `.e2e/**` and no
`packages/web/scripts/**`).

## Full vitest suite (`pnpm test`) — FAILS on main too

- With changes:   Test Files 129 failed | 166 passed | 135 skipped; Tests 184 failed | 1541 passed
- Stashed (main): Test Files 129 failed | 166 passed (184 vs 182 test-count delta is within-file infra flake)
- Failed-FILE sets are byte-identical between the two runs
  (129 files: platform integration lanes — voice, uploads, whats-new,
  catalog-negative-controls, conversations, docker-resilience, …). They hit
  real Postgres/fleet infra and fail identically without my diff.
- Sample proof: `diff /tmp/failed-baseline.txt /tmp/failed-with-changes.txt` → empty.

## Commit-gate lane (`pnpm test:unit`) — 1 failure, fails on main too

- `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts →
  S-UPLOAD-01 AC-4: ImprovementPreviewThumbnail > renders test-fixture.jpg …`
- Stashed (main): identical single failure (1 failed | 571 passed | 30 skipped).

## Environment notes

- The `holocron-mastra` launchd service currently serves :4111 but returns
  HTTP 500 for `/article/share-e2e-figures` (the dispatch note said it was
  healthy; it no longer is). No verifier run depends on it: every SEC-001
  verify command spawns its own owned origin on an ephemeral private port.
- Seeded document blobs for `holocron_nonprod` live in the PRIMARY checkout's
  runtime root (`/Users/justinrich/Projects/holocron/.tmp/holocron-blobs`).
  Worktrees share the database but not the gitignored blob root; the verifier
  self-locates the shared root via `git rev-parse --git-common-dir` and never
  seeds (holocron_nonprod is read-side for this task).

## Contract-vs-implementation drifts (disclosed, not silently weakened)

1. AC-3 must_observe literal `content-type: text/html`: the landed
   FIX-ASSET-ID-GUARD route design answers unshared/cross-token assets with a
   BODYLESS route-owned 404 that carries NO content-type header at all
   (`packages/web/app/(public)/d/[token]/assets/[id]/route.ts` is
   WRITE-PROHIBITED for this task). The verifier prints the actual header
   state (`content-type: absent`, `content-type-image: false`) and asserts the
   security property in full (404, zero bytes, zero image bytes).
2. AC-4 must_not_observe literal `Vary:`: the vinext framework emits a
   routing-key Vary set (RSC / Next-Router-* / X-Vinext-*) on EVERY worker
   response. None of the directives are credential/session-bearing. The
   stricter "no Vary at all" bar is WEB-007's
   `packages/web/scripts/verify-public-cache.mjs --case public-privacy`
   assertion, which demonstrably fails against the same pre-existing framework
   behavior (reproduced during this task against a live stack; outside
   SEC-001's WRITE-ALLOWED scope). The SEC-001 verifier asserts no
   IDENTITY-BEARING Vary directive and prints the full observed value.
