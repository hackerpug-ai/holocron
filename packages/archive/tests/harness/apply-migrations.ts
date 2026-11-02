/// <reference types="@cloudflare/workers-types" />
/// <reference types="@cloudflare/vitest-pool-workers/types" />
/**
 * DOOR-023 — the migrations the workerd lane needs, applied before any test.
 *
 * `vitest.workers.config.ts` reads every file in `packages/archive/migrations`
 * in Node and passes the parsed list into workerd as the `TEST_MIGRATIONS`
 * binding. This setup file runs inside workerd, once per test file (the pool's
 * isolated storage gives each file its own D1), and applies that list to the
 * Worker's own `DB` binding with the SDK's `applyD1Migrations`.
 *
 * The binding and the database are the ones `wrangler.jsonc` declares: nothing
 * here invents a second database, seeds rows, or mocks the schema.
 */
import { applyD1Migrations, env } from 'cloudflare:test';
import type { D1Migration } from '@cloudflare/vitest-pool-workers';

declare global {
  namespace Cloudflare {
    interface Env {
      readonly DB: D1Database;
      readonly FILES: R2Bucket;
      readonly DOOR_URL: string;
      readonly PUBLIC_DOCS_ORIGIN: string;
      readonly TEST_MIGRATIONS: D1Migration[];
    }
  }
}

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
