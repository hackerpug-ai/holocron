import { defineConfig } from 'vitest/config';

// DOOR-002 — the `@holocron/archive` package's own Vitest lane.
//
// The root vitest.config.ts lists its `include` globs per lane (vitest.workspace.ts)
// and none of them reaches `packages/archive`, so `pnpm -C packages/archive exec
// vitest run <file>` would collect nothing: without this file the four DOOR-002
// cases fail with "No test files found" before an assertion runs. The lane is a
// standalone `defineConfig`, exactly like tests/harness/fulcrum-vitest.config.ts —
// deliberately NOT `extends: true` off the root config, so the react-native
// plugin, the `@` → packages/mobile alias and tests/setup/react-native.ts never
// load for a Cloudflare Worker's e2e proofs.
//
// It starts nothing: no shared setup phase and no setup file, because the cases
// that run here own their own subprocesses (a `wrangler dev` per case, killed
// on every terminal path) and must not share one booted door.
export default defineConfig({
  test: {
    globals: true,
    include: ['tests/sprint-*/**/*.test.ts', 'tests/harness/harness-boot.test.ts'],
    exclude: ['node_modules', 'dist', '.wrangler'],
    // The repo-wide flake policy: a flaky door proof is a broken door proof, so
    // failures are real and never retried.
    retry: 0,
    // One case boots a Worker on the package's fixed dev port, so two files must
    // never run at once or the second one loses the port.
    fileParallelism: false,
    // Real `wrangler d1 info`, `wrangler dev` boots and `pnpm install` measure in
    // tens of seconds. A case's own timeout argument overrides these defaults.
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
