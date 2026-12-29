import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import type { D1Database } from '@cloudflare/workers-types';
import { expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { createLocalArchive } from '../../../../archive/tests/harness/door-harness.ts';
import { openBundle, writeBundle } from '../../../src/migrate/bundle.ts';
import type { D1Row } from '../../../src/migrate/load/cf-api.ts';
import {
  type ImportApi,
  importBundle,
  verifyImported,
} from '../../../src/migrate/load/d1-import.ts';
import { toArchiveDocument } from '../../../src/migrate/transform.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';

requirePlatformIt('S9 D1 import comparison page boundaries');

const configPath = resolve(import.meta.dirname, '../../../../archive/wrangler.jsonc');
const target = {
  label: 'local',
  accountId: 'local',
  databaseId: 'local',
  databaseName: 'local',
};
const created_at = '2026-01-01T00:00:00.000Z';
const sha256 = createHash('sha256').update('synthetic attachment').digest('hex');

it.each([
  { table: 'documents', count: 101 },
  { table: 'documents', count: 100 },
  { table: 'document_assets', count: 51 },
  { table: 'document_assets', count: 50 },
] as const)('S9 compares $count $table and preserves resume identity', async ({ table, count }) => {
  const archive = await createLocalArchive();
  try {
    const proxy = await getPlatformProxy<{ DB: D1Database }>({
      configPath,
      remoteBindings: false,
      persist: { path: join(archive.persistTo, 'v3') },
    });
    try {
      const { DB } = proxy.env;
      // The transport binds every production statement unchanged to real Workerd D1.
      const api: ImportApi = {
        async rows<T extends D1Row>(_id: string, sql: string, params: readonly unknown[] = []) {
          const { results } = await DB.prepare(sql)
            .bind(...params)
            .all<T>();
          return results;
        },
        async batch(_id, statements) {
          await DB.batch(statements.map(({ sql, params = [] }) => DB.prepare(sql).bind(...params)));
        },
      };
      const documents = Array.from({ length: count }, (_, n) =>
        toArchiveDocument({
          id: `document-${n}`,
          title: `Synthetic document ${n}`,
          content: `Private fixture body ${n}`,
          status: 'ready',
          is_public: false,
          created_at,
        })
      );
      const file_objects =
        table === 'document_assets'
          ? [
              {
                id: 'file',
                legacy_convex_id: null,
                content_hash: sha256,
                mime_type: 'text/plain',
                byte_size: 20,
                storage_path: null,
                r2_key: null,
                original_name: null,
                metadata_json: null,
                created_at,
                blob_path: 'synthetic.txt',
                sha256,
              },
            ]
          : [];
      const document_assets = file_objects.length
        ? documents.map(({ id }) => ({ document_id: id, file_object_id: 'file', created_at }))
        : [];
      const dir = join(archive.persistTo, 'bundle');
      writeBundle(dir, {
        taken_at: created_at,
        rows: { documents, file_objects, document_assets, sources: [], passages: [] },
      });
      const bundle = openBundle(dir);
      const loaded = await importBundle(bundle, target, { api });
      expect(loaded.inserted[table]).toBe(count);
      const verified = await verifyImported(bundle, target, { api });
      expect(verified).toMatchObject({ ok: true, integrity: 'ok' });
      expect(verified.tables).toEqual(
        expect.arrayContaining(
          Object.entries(loaded.rows).map(([table, rows]) =>
            expect.objectContaining({ table, expected: rows, actual: rows, matches: true })
          )
        )
      );
      expect(await importBundle(bundle, target, { api })).toMatchObject({
        sentChunks: 0,
        skippedChunks: loaded.sentChunks,
      });

      const id = `document-${count - 1}`;
      const change =
        table === 'documents'
          ? DB.prepare('UPDATE documents SET content = ? WHERE id = ?').bind('Different body', id)
          : DB.prepare(
              'UPDATE document_assets SET created_at = ? WHERE document_id = ? AND file_object_id = ?'
            ).bind('2026-01-02T00:00:00.000Z', id, 'file');
      await change.run();
      const different = await verifyImported(bundle, target, { api });
      expect(different.ok).toBe(false);
      expect(different.tables.find((part) => part.table === table)).toMatchObject({
        expected: count,
        actual: count,
        matches: false,
        diverged: 1,
        missing: 0,
        extra: 0,
      });
      await expect(importBundle(bundle, target, { api })).rejects.toMatchObject({
        code: 'IMPORT_DESTINATION_DIVERGED',
      });
      expect(await verifyImported(bundle, target, { api })).toEqual(different);

      const removal =
        table === 'documents'
          ? DB.prepare('DELETE FROM documents WHERE id = ?').bind(id)
          : DB.prepare(
              'DELETE FROM document_assets WHERE document_id = ? AND file_object_id = ?'
            ).bind(id, 'file');
      await removal.run();
      const missing = await verifyImported(bundle, target, { api });
      expect(missing.ok).toBe(false);
      expect(missing.tables.find((part) => part.table === table)).toMatchObject({
        expected: count,
        actual: count - 1,
        matches: false,
        diverged: 0,
        missing: 1,
        extra: 0,
      });
      expect((await importBundle(bundle, target, { api })).inserted[table]).toBe(1);
      expect(await verifyImported(bundle, target, { api })).toEqual(verified);
    } finally {
      await proxy.dispose();
    }
  } finally {
    archive.dispose();
  }
}, 60_000);
