import { cloudflareTest } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

// MON-001 — the `@holocron/monitor` in-workerd lane (`pnpm test:workerd`).
//
// Beside the package's node-pool `vitest.config.ts`, this file runs tests INSIDE
// workerd through `@cloudflare/vitest-pool-workers`, exactly as
// packages/archive/vitest.workers.config.ts does for the door: `env` is built
// from this package's own `wrangler.jsonc`, so `env.DB` is workerd's local D1 for
// the `holocron-monitor` database and `env.DOOR_PROBE_URL` /
// `env.CANARY_MARKER` are the real vars, not test doubles.
//
// No `wrangler dev` is started here: the pool does not spawn one. The lane is
// empty until MON-002 and DPRB-001 add `tests/integration/workerd/**`; the config
// exists now so every later monitor task runs under the same settings instead of
// inventing its own.
export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })],
  test: {
    include: ['tests/integration/workerd/**/*.test.ts'],
    exclude: ['node_modules', '.wrangler'],
    // The repo-wide flake policy: failures are real and never retried.
    retry: 0,
    fileParallelism: false,
    // A cold workerd boot compiles the Worker, and the scheduled handler waits on
    // real wall-clock minutes in the heartbeat proofs.
    testTimeout: 600_000,
    hookTimeout: 300_000,
  },
});
