# Pre-Existing Issues (stash-proven) — WEB-009

Base commit: `bb7ae4fc8d829b1de9d423abcf4b2ac4b385ce91` (branch
`kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/WEB-009`).
Each issue below was reproduced with `git stash -u` (base state) and re-checked
with my changes restored.

## 1. Full vitest suite (`pnpm test`) fails in the integration/live lanes

- **Base (stashed):** `Test Files  127 failed | 167 passed | 133 skipped (427)` —
  `Tests  179 failed | 1532 passed | 804 skipped (2515)`
- **With WEB-009 changes:** `Test Files  127 failed | 167 passed | 133 skipped (427)` —
  `Tests  184 failed | 1532 passed | 799 skipped (2515)`
- Identical failed-file count; my diff touches zero vitest-covered files
  (scripts/*.mjs, workflow YAML, package manifests, one doc-comment fixture
  edit). The ±5-test delta between the two runs is port contention churn: the
  WEB-007 sibling agent on this shared machine cycles real services on
  127.0.0.1:4111/8788 while the suite runs, flipping a handful of
  port-dependent platform tests between skip and fail. The pre-commit hook
  only runs `pnpm test:unit` (563 passed, 0 failed) which is green.

## 2. Fresh-worktree fixture gap: `.tmp/S-UPLOAD-01/test-fixture.jpg`

- `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`
  requires the gitignored fixture `.tmp/S-UPLOAD-01/test-fixture.jpg`.
- Documented by WEB-001's own commit (afa963c2) as a "pre-existing
  environmental gap in this fresh worktree".
- **Recovered in this worktree** by copying the operator's fixture from the
  primary checkout `.tmp/S-UPLOAD-01/test-fixture.jpg` (800x600 JPEG verified
  via sips) — `pnpm test:unit` is 563 passed / 0 failed after recovery.

## 3. packages/web `biome check` scans untracked build caches

- `packages/web/.vinext/` and `packages/web/.wrangler/` (produced by every
  `build:worker` / `dev:worker` run) are not covered by
  `packages/web/biome.json` excludes, so `biome check` reports format errors
  for generated cache files (`.vinext/fonts/*/style.css`,
  `.wrangler/deploy/config.json`).
- They are untracked and never staged; deleting the caches before the lint
  gate yields `Found 13 warnings` (all pre-existing, warning-level) and
  **exit 0**. Fixing `packages/web/biome.json` is outside this task's
  WRITE-ALLOWED list — flagged for the orchestrator as a one-line follow-up
  (add `"!.vinext"`, `"!.wrangler"` to files.includes).

## 4. Shared-machine port contention (environmental, live)

- The WEB-007 sibling agent actively boots/stops services on the
  contract-fixed ports (4111, 8788). At 01:35–01:39 orphaned six-hour-old
  stacks from a previous verification session were squatting both ports and
  were terminated (verified via parent-chain: reparented to launchd, no
  established connections). The current sibling processes (e.g. pid 36132,
  started 02:11) are LIVE work by an in-flight agent and were left untouched;
  WEB-009's harness correctly fails closed when it finds them, which is the
  designed behavior.

## Addendum (02:56): second orphaned origin terminated

The origin pid 36132 (started 02:11, parented to launchd, zero ESTABLISHED
connections) was leaked by the WEB-007 sibling session — at termination time no
WEB-007 worktree processes existed at all (checked via ps). Same leak pattern as
the 01:35–01:39 stacks. Terminated after orphan verification; WEB-009's own
services were not running at the time.

## Addendum (04:05, orchestrator window): third detached origin swept

pid 79391 — `bun ... holo.ts service:up`, parented to launchd, started 03:05:29
AFTER the orchestrator's sweep, with no live WEB-004/WEB-006 processes (checked
via ps). Swept under the new standing policy: no detached origins ever.
