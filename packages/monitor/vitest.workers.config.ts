import { createRequire } from 'node:module';
import { cloudflareTest } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

// DPRB-001 — the repo installs with pnpm's hoisted linker, so storybook's
// transitive `@vitest/expect@3.x` wins the root slot while vitest 4 keeps its own
// 4.x copy under `node_modules/vitest/node_modules`. workerd resolves the bare
// specifier from the root and links 3.x against vitest 4's `@vitest/utils`, which
// fails with "does not provide an export named 'assertTypes'". Resolve the
// matcher library the way vitest itself does, so the lane runs the pair vitest
// ships — the same alias packages/archive/vitest.workers.config.ts carries.
const VITEST_EXPECT = createRequire(import.meta.resolve('vitest')).resolve('@vitest/expect');

// MON-001 — the `@holocron/monitor` in-workerd lane (`pnpm test:workerd`).
//
// Beside the package's node-pool `vitest.config.ts`, this file runs tests INSIDE
// workerd through `@cloudflare/vitest-pool-workers`, exactly as
// packages/archive/vitest.workers.config.ts does for the door: `env` is built
// from this package's own `wrangler.jsonc`, so `env.DB` is workerd's local D1 for
// the `holocron-monitor` database and `env.DOOR_PROBE_URL` /
// `env.CANARY_MARKER` are the real vars, not test doubles.
//
// No `wrangler dev` is started here: the pool does not spawn one. The config
// exists now so every later monitor task runs under the same settings instead of
// inventing its own.
//
// DPRB-001 — `globalSetup` is the one entry this lane needs from outside: a
// case inside workerd can mint nothing and read no file, so the Node side issues
// the run's preview key with real `bin/holo`, counts the door with one raw
// `tools/list`, provides both through vitest `provide`, and revokes the client
// in its teardown.
export default defineConfig({
  resolve: {
    alias: { '@vitest/expect': VITEST_EXPECT },
  },
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })],
  test: {
    include: ['tests/integration/workerd/**/*.test.ts'],
    exclude: ['node_modules', '.wrangler'],
    globalSetup: ['./tests/integration/workerd/door-key.setup.ts'],
    // The repo-wide flake policy: failures are real and never retried.
    retry: 0,
    fileParallelism: false,
    // DPRB-001 — the lane's stdout IS its evidence, exactly as the node lane's
    // config says of its own: the default reporter hides a passing case's
    // console output, which would leave the workerd verdict out of the very log
    // the sprint's gates read.
    reporters: ['verbose'],
    // A cold workerd boot compiles the Worker, and the scheduled handler waits on
    // real wall-clock minutes in the heartbeat proofs.
    testTimeout: 600_000,
    hookTimeout: 300_000,
  },
});
