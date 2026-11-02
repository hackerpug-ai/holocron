/**
 * DOOR-023 (AC-1) — the archive Worker's in-runtime lane.
 *
 * This file runs INSIDE workerd through `@cloudflare/vitest-pool-workers`
 * (`packages/archive/vitest.workers.config.ts`). `env.DB` is workerd's own
 * local D1 with `migrations/0001_door_v1.sql` applied by
 * `tests/harness/apply-migrations.ts`, and `env.FILES` is workerd's own local
 * R2 bucket — both declared by `wrangler.jsonc`. Nothing here is mocked: the
 * tables are read from SQLite's own catalogue and the object is round-tripped
 * through the real bucket binding.
 *
 * The proof has to fail if the lane is absent (no workerd runtime), if the
 * migrations are never applied (0 tables, `no such table`), or if the R2 read
 * is not the byte that was written.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

/** The eight tables `migrations/0001_door_v1.sql` creates. */
const EIGHT_TABLES = [
  'client_keys',
  'documents',
  'passages',
  'sources',
  'document_assets',
  'file_objects',
  'fulcrum_deliveries',
  'embedding_jobs',
] as const;

describe('DOOR-023 runtime lane', () => {
  it('DOOR-023-RUNTIME lists the 8 migration tables and round-trips R2', async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
    ).all<{ name: string }>();

    const tables = results.map((row) => row.name);
    console.log(`DOOR-023-RUNTIME tables: ${tables.join(', ')}`);
    expect(tables.length).toBeGreaterThanOrEqual(EIGHT_TABLES.length);
    for (const table of EIGHT_TABLES) {
      expect(tables).toContain(table);
    }

    await env.FILES.put('lane/probe', 'zq');
    const object = await env.FILES.get('lane/probe');
    expect(object).not.toBeNull();
    const text = await object?.text();
    console.log(`DOOR-023-RUNTIME r2 lane/probe: ${text}`);
    expect(text).toBe('zq');
  });
});
