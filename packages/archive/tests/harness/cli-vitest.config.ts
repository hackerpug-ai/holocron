import { defineConfig } from 'vitest/config';

// CLI-102 — the sprint's CLI lane.
//
// Every `run_cmd` of the operator-CLI flows (DOOR-007, CLI-101, DOOR-008,
// DOOR-017) starts with this file, so it is the lane that selects them and
// nothing else:
//
// - It is a standalone `defineConfig`, exactly like
//   `tests/harness/fulcrum-vitest.config.ts` — deliberately NOT `extends: true`
//   off the root config, and run with `--config`. No react-native plugin, no
//   `@` → packages/mobile alias and no setup file, because these cases run real
//   subprocesses (`bin/holo` and `wrangler`), not mobile components.
// - The root config's projects cannot collect this package, so the lane has to
//   name its own files. It names `cli-harness.test.ts` itself, so the door
//   harness self-tests in `harness-boot.test.ts` are never collected here.
// - `HOLO_CLI_TARGET=preview` swaps the set to the preview probes only, so a
//   rehearsal can run against the preview stack without also running the local
//   cases that would boot a Worker on the same port.
// - Retries are pinned to 0: the repo's flake policy treats a flaky door proof
//   as a broken door proof. Files run one at a time because a case boots a
//   Worker on the package's fixed dev port.
export default defineConfig({
  test: {
    name: 'cli',
    retry: 0,
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 120_000,
    include:
      process.env.HOLO_CLI_TARGET === 'preview'
        ? ['packages/archive/tests/sprint-*/preview-*.test.ts']
        : [
            'packages/archive/tests/harness/cli-harness.test.ts',
            'packages/archive/tests/sprint-*/cli-*.test.ts',
          ],
  },
});
