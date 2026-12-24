import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { expect, it } from 'vitest';
import { BlobStore } from '../../../src/blob/store.ts';
import { createSql } from '../../../src/db/client.ts';
import { applyMigrations, MIGRATIONS_DIR, parseMigrationOrdinal } from '../../../src/db/migrate.ts';
import { readInventory } from '../../../src/migrate/inventory.ts';
import { openSource } from '../../../src/migrate/source.ts';
import {
  openOldSide,
  readServingSide,
  restoreOldSide,
  setServingSide,
} from '../../../src/migrate/way-back/old-side.ts';
import { pauseOldSystem, readOldSystemState } from '../../../src/way-back/old-system-pause.ts';
import { dropCopy, withOldDatabase } from './harness.ts';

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

it('AC-5/6 only reopens a prepared, private copy and never writes back to the source', async () => {
  await withOldDatabase(async ({ url, root, sql }) => {
    const dir = join(root, 'copy');
    const blobs = new BlobStore(join(root, 'bytes'));
    const original = await blobs.put(Buffer.from('old bytes'));
    const options = { dir, source: url, blobs: blobs.root };
    for (const source of [
      'ssh://old',
      'postgres://elsewhere.invalid/old',
      `${url}?database=other`,
    ]) {
      await expect(restoreOldSide({ ...options, source })).rejects.toThrow(/loopback/i);
    }
    await expect(openOldSide(url)).rejects.toThrow(/copy/i);
    await sql`insert into documents(title) values ('source')`;
    await sql`insert into revoked_client_keys values (repeat('0',64),'old','old',now())`;
    const state = await pauseOldSystem(url);
    await sql.end();
    const copy = await restoreOldSide(options);
    try {
      expect((await stat(dir)).mode & 0o077).toBe(0);
      expect((await stat(join(dir, 'old-side.json'))).mode & 0o077).toBe(0);
      expect((await readOldSystemState(copy.databaseUrl)).systemId).not.toBe(state.systemId);
      expect((await readOldSystemState(copy.databaseUrl)).paused).toBe(false);
      expect(await copy.sql`select name from revoked_client_keys`).toEqual([{ name: 'old' }]);
      expect(copy.blobs.get(original.sha256).toString()).toBe('old bytes');
      copy.blobs.delete(original.sha256);
      await copy.sql`update documents set title='copy'`;
      expect(await readServingSide(copy)).toBe('old-system');
      const windowId = randomUUID();
      await setServingSide(copy, 'archive', windowId);
      await copy.close();
      const reopened = await openOldSide(dir);
      try {
        expect(await readServingSide(reopened)).toBe('archive');
        await setServingSide(reopened, 'old-system', windowId);
        expect(await readServingSide(reopened)).toBe('old-system');
        await reopened.sql`drop table way_back_documents`;
      } finally {
        await reopened.close();
      }
      await expect(openOldSide(dir)).rejects.toThrow(/not prepared.*way_back_documents/i);
      const marker = join(dir, 'old-side.json');
      const record = JSON.parse(await readFile(marker, 'utf8'));
      const other = new URL(url);
      other.pathname = `/holocron_way_back_${randomUUID().replaceAll('-', '')}`;
      const admin = createSql(new URL('/postgres', url).href);
      try {
        await admin`create database ${admin(other.pathname.slice(1))} template ${admin(new URL(url).pathname.slice(1))}`;
        for (const databaseUrl of [
          url,
          other.href,
          `postgres://elsewhere.invalid${other.pathname}`,
        ]) {
          await writeFile(marker, JSON.stringify({ ...record, databaseUrl }));
          await expect(openOldSide(dir)).rejects.toThrow(/copy|loopback/i);
        }
      } finally {
        await admin.end();
        await dropCopy(other.href);
      }
      expect(await readOldSystemState(url)).toEqual(state);
      expect(blobs.get(original.sha256).toString()).toBe('old bytes');
      const source = createSql(url);
      try {
        expect(await source`select title from documents`).toEqual([{ title: 'source' }]);
      } finally {
        await source.end();
      }
    } finally {
      await copy.close();
      await dropCopy(copy.databaseUrl);
    }
  });
}, 60000);
