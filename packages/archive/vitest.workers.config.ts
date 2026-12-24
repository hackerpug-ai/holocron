/**
 * DOOR-023 — the `@holocron/archive` in-workerd lane.
 *
 * Beside the package's node-pool `vitest.config.ts` (DOOR-002), this file runs
 * tests INSIDE workerd through `@cloudflare/vitest-pool-workers`: `env.DB` is
 * workerd's own local D1 built from `wrangler.jsonc`, `env.FILES` is its own
 * local R2 bucket, and `tests/harness/apply-migrations.ts` applies every file
 * in `migrations/` before the first assertion.
 *
 * Two settings are deliberate:
 *
 * - retries are pinned to zero — the repo-wide flake policy. A flaky door proof
 *   is a broken door proof, so a failure is never retried into a pass.
 * - `testTimeout` — a cold workerd boot compiles the Worker and applies the
 *   schema, which is slower than the node lane's default.
 *
 * No `wrangler dev` is started here: the pool does not spawn one.
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

const MIGRATIONS_DIR = path.join(import.meta.dirname, 'migrations');

// CFW-007 — the Worker's own `wrangler.jsonc` text, read here in Node and handed
// into workerd as a binding so a lane test can prove the production vars carry
// `DOOR_MODE` and the preview vars do not. workerd has no filesystem.
const WRANGLER_JSONC = readFileSync(path.join(import.meta.dirname, 'wrangler.jsonc'), 'utf8');

// The repo installs with pnpm's hoisted linker, so storybook's transitive
// `@vitest/expect@3.x` wins the root slot while vitest 4 keeps its own 4.x copy
// under `node_modules/vitest/node_modules`. workerd resolves the bare specifier
// from the root and links 3.x against vitest 4's `@vitest/utils`, which fails
// with "does not provide an export named 'assertTypes'". Resolve the matcher
// library the way vitest itself does, so the lane runs the pair vitest ships.
const VITEST_EXPECT = createRequire(import.meta.resolve('vitest')).resolve('@vitest/expect');

export default defineConfig(async () => {
  const migrations = await readD1Migrations(MIGRATIONS_DIR);
  return {
    resolve: {
      alias: { '@vitest/expect': VITEST_EXPECT },
    },
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        additionalExports: { PublicReader: 'WorkerEntrypoint' },
        miniflare: {
          bindings: { TEST_MIGRATIONS: migrations, WRANGLER_JSONC },
          serviceBindings: {
            READER: { name: 'holocron-archive', entrypoint: 'PublicReader' },
          },
        },
      }),
    ],
    test: {
      include: [
        'tests/sprint-01/door023-runtime-lane.test.ts',
        'tests/sprint-01/cfw007-write-lock.e2e.test.ts',
        'tests/sprint-01/door-required-vars.test.ts',
        'tests/workerd/**/*.test.ts',
      ],
      setupFiles: ['./tests/harness/apply-migrations.ts'],
      // The repo-wide flake policy: failures are real and never retried.
      retry: 0,
      testTimeout: 60_000,
      hookTimeout: 120_000,
    },
  };
});
