# TC-8 cycle-2 — live/integration lane WITHOUT global serialization (revert applied)

## Command (TC-8 pinned verify, PLATFORM_IT=1 + DATABASE_URL=holocron_nonprod)
$ pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts

## Result: 1 file FAILED (exit 1) — the two files race the shared DB in parallel
```
[2m Test Files [22m [1m[31m1 failed[39m[22m[2m | [22m[1m[32m1 passed[39m[22m[90m (2)[39m
[2m      Tests [22m [1m[32m14 passed[39m[22m[2m | [22m[33m5 skipped[39m[90m (19)[39m
```

## Root-cause failure (exact, from tc-8-output.txt):
  AssertionError: seed:e2e #1 must exit 0 ...
  errors: [ "duplicate key value violates unique constraint \"file_objects_pkey\"" ]
  at packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts:171

## Isolation controls — each file ALONE passes (proves the failure is the PARALLEL interaction):
  sprint01-seeded-public-article.test.ts alone ->  Test Files  1 passed (1)
  seed-e2e.test.ts alone                           ->  Test Files  1 passed (1)

## Cycle-1 contrast: with fileParallelism:false (commit 285e1e40) TC-8 passed '2 passed | 19 tests'.

## Conclusion
Reverting the out-of-scope fileParallelism:false re-exposes a genuine intra-run race:
both pinned files run `holo seed:e2e --reset` against the SAME holocron_nonprod, and
concurrent resets collide on the deterministic file_objects insert (duplicate key).
This is NOT fixed by re-adding global serialization (out of scope; also cannot stop
CROSS-worktree sibling reseeds). The correct infra fix is per-suite DB namespacing.
