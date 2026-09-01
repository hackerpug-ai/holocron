# Pre-Existing Issues (WEB-006)

## Lint — `packages/web` package-local `biome check` fails on a file this task never touched

- `packages/web/components/ui/ai-elements/prompt-input.tsx` — 4× `lint/performance/noImgElement`
  (lines 320, 354) and 4× `lint/suspicious/noExplicitAny` (lines 1070–1076), among the diagnostics
  in that file. This is vendored AI Elements source committed by
  `2e3edba2 feat(web-client): vendor ai-elements prompt-input, wrap it in Composer`.

Proof of pre-existence: `git status --porcelain` for this task shows exactly two authored paths
(`packages/web/app/(public)/d/[token]/assets/` — the new route — and
`packages/web/e2e/public-asset-route.spec.ts`) plus benign untracked caches
(`.vinext/`, `.wrangler/`). `prompt-input.tsx` is unmodified in this worktree.

- The task's harvest lint command (`pnpm lint` at repo root = `biome check .`) exits **0**
  (592 pre-existing warnings, non-blocking at the root config; captured in lint-output.txt).
- This task's two authored files pass `biome check` cleanly.

## No TypeScript issues

`pnpm --filter @holocron/web typecheck` (tsgo --noEmit) exits 0. Root `pnpm typecheck` exits 0.

## Root `pnpm test` (vitest full suite) — 129 test files fail, all live-service platform integration tests

Harvest's `project_commands.test` runs the root vitest suite: `129 failed | 165 passed`. Every
failing file is a `packages/platform/tests/integration/*` (or platform live-service) spec requiring
live docker/mastra/fleet services this sandbox does not run (signatures: `deploy:verify refused:
portable receipt verification failed: live_services, live_volumes…`, `git cat-file blob …` fixture
fetches). `packages/web` contributes zero failing files — vitest does not execute Playwright specs.

Stash proof (`git stash -u`, re-run, `git stash pop`):
`packages/platform/tests/integration/docker-resilience.test.ts` fails **identically** without this
task's files: `Tests 3 failed | 6 passed (9)` both with and without the WEB-006 diff present.

The actual pre-commit unit gate (`pnpm test:unit`) is **green**: `89 passed | 5 skipped (94 files)`,
`563 passed | 30 skipped`. One environment repair was needed to get there: the mobile test
`preview-thumbnail.test.ts` expects a gitignored local fixture at `.tmp/S-UPLOAD-01/test-fixture.jpg`
(absent in a fresh worktree); provisioned by copying the repo's committed fixture
`packages/platform/tests/fixtures/test-fixture.jpg` (untracked path, no repo change).
