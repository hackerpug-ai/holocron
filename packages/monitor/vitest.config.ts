import { defineConfig } from 'vitest/config';

// MON-001 — the `@holocron/monitor` node lane.
//
// This is the lane the sprint's e2e proofs run under (`pnpm test:e2e`). It is a
// standalone `defineConfig`, exactly like packages/archive/vitest.config.ts, and
// deliberately NOT `extends: true` off the root config: the root config loads the
// react-native plugin, the `@` → packages/mobile alias and tests/setup/react-native.ts,
// none of which a Cloudflare Worker's proofs want.
//
// Every case here drives a real dependency from Node — `wrangler` itself, a local
// D1, a probed URL — so nothing is shared between files:
//
// - `retry: 0` — the repo-wide flake policy. A flaky watch proof is a broken
//   watch proof, so a failure is never retried into a pass.
// - `fileParallelism: false` — the cases deploy, boot and probe, and two of them
//   at once would race for the same D1 state or the same stage.
// - the long timeouts — crons fire on real wall-clock minutes and a deployed
//   probe waits on the edge, not on a fake clock.
export default defineConfig({
  test: {
    globals: true,
    include: ['tests/integration/**/*.test.ts'],
    exclude: ['node_modules', '.wrangler', 'tests/integration/workerd/**'],
    // The lane's stdout IS its evidence: a monitor case observes live values
    // (the crons wrangler parsed, the tables the migration built) and records
    // them, and the default reporter hides a passing case's stdout — leaving the
    // run's log saying only "1 passed". `verbose` keeps those observations in the
    // log of the very command the sprint's gates run.
    reporters: ['verbose'],
    retry: 0,
    fileParallelism: false,
    testTimeout: 600_000,
    hookTimeout: 300_000,
  },
});
