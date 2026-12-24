import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { expect, it } from 'vitest';
import { applyMigrations, MIGRATIONS_DIR, parseMigrationOrdinal } from '../../../src/db/migrate.ts';
import { readInventory } from '../../../src/migrate/inventory.ts';
import { openSource } from '../../../src/migrate/source.ts';
import { withOldDatabase } from './harness.ts';

it('AC-6 upgrades 0053 in place and can replay the standalone file without changing a document', async () => {
  const before = await mkdtemp(join(tmpdir(), 'awb-0053-'));
  try {
    await cp(MIGRATIONS_DIR, before, {
      recursive: true,
      filter: (path) => (parseMigrationOrdinal(basename(path)) ?? -1) < 54,
    });
    await withOldDatabase(async ({ url, root, sql }) => {
      await sql`insert into documents(title,content) values ('before','untouched')`;
      const original = await sql`select to_jsonb(d) as doc from documents d`;
      const upgrade = await applyMigrations({ databaseUrl: url });
      expect(upgrade.errors).toEqual([]);
      const file = '0054_way_back_fallback.sql';
      expect(upgrade.migrationsApplied).toContain(file);
      expect((await applyMigrations({ databaseUrl: url })).migrationsApplied).toEqual([]);
      await sql.unsafe(await readFile(join(MIGRATIONS_DIR, file), 'utf8'));
      expect(await sql`select to_jsonb(d) as doc from documents d`).toEqual(original);
      const tables = ['way_back_state', 'way_back_documents'];
      for (const table of tables) {
        for (const privilege of ['SELECT', 'INSERT', 'UPDATE']) {
          const [row] =
            await sql`select has_table_privilege('holocron_app',${table},${privilege}) as allowed`;
          expect(row?.allowed).toBe(true);
        }
      }
      const blobs = join(root, 'blobs');
      await mkdir(blobs);
      const source = await openSource(url);
      try {
        const inventory = await readInventory(source, { blobs });
        expect(inventory.staysBehind.flatMap((entry) => entry.tables)).toEqual(
          expect.arrayContaining(tables)
        );
        for (const table of tables)
          expect(inventory.unknown.flatMap((entry) => entry.tables)).not.toContain(table);
      } finally {
        await source.close();
      }
    }, before);
  } finally {
    await rm(before, { recursive: true, force: true });
  }
}, 60000);
