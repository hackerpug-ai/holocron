import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { aroundAll, expect, it, onTestFinished, vi } from 'vitest';
import { BlobStore } from '../../../src/blob/store.ts';
import type { Sql } from '../../../src/db/client.ts';
import { applyMigrations, MIGRATIONS_DIR } from '../../../src/db/migrate.ts';
import { writeDocumentCorpus } from '../../../src/etl/corpus-write.ts';
import { selectPublicArticle, selectPublicArticleAsset } from '../../../src/http/article.ts';
import { executePostgresMcpTool } from '../../../src/mcp/executor.ts';
import { openCollection } from '../../../src/migrate/archive-journal.ts';
import { readInventory } from '../../../src/migrate/inventory.ts';
import { SNAPSHOT_TABLES, takeSnapshot } from '../../../src/migrate/snapshot.ts';
import { openSource } from '../../../src/migrate/source.ts';
import {
  type OldSide,
  openOldSide,
  readServingSide,
  restoreOldSide,
  setServingSide,
} from '../../../src/migrate/way-back/old-side.ts';
import { reconcile } from '../../../src/migrate/way-back/reconcile.ts';
import { compareWithCollection } from '../../../src/migrate/way-back/verify.ts';
import {
  pauseOldSystem,
  readOldSystemState,
  resumeOldSystem,
} from '../../../src/way-back/old-system-pause.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { dropDatabase, seedOldSystem, using, withWorld } from './harness.ts';
import { withDatabase } from './old-system/database.ts';

requirePlatformIt('AWB-001 way back');

let world: Parameters<Parameters<typeof withWorld>[0]>[0];
aroundAll(async (run) => {
  await withWorld(async (made) => {
    world = made;
    await run();
  });
}, 900_000);

const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const tables = [
  'documents',
  'document_assets',
  'sources',
  'passages',
  'file_objects',
  'revoked_client_keys',
  'way_back_documents',
  'way_back_state',
  'queue_jobs',
];
/** Every row with the transaction that wrote it, so a rewrite with equal values shows too. */
async function everyRow(sql: Sql, only = tables) {
  const rows: Record<string, unknown[]> = {};
  // Keep share tokens and key hashes out of assertion diagnostics.
  for (const table of only)
    rows[table] = await sql.unsafe(`SELECT xmin::text, to_jsonb(t)->>'id' AS id,
      sha256(convert_to(to_jsonb(t)::text, 'UTF8')) AS fingerprint
      FROM ${table} t ORDER BY t::text`);
  return rows;
}
/** Every file with its digest and change time. */
function everyFile(dir: string) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name);
      return `${path} ${hash(readFileSync(path))} ${statSync(path).mtimeMs}`;
    })
    .sort();
}
async function reconciled(copy: OldSide, dir: string) {
  const result = await reconcile(copy, await openCollection(dir));
  if (!result.ok) throw new Error(result.message);
  return result;
}
const compare = async (copy: OldSide, dir: string) =>
  compareWithCollection(copy, await openCollection(dir));

it('AC-1 brings back every kind of change, as the old system itself reads it', async () => {
  await world.withCopy(async (copy) => {
    const { sql, blobs, databaseUrl } = copy;
    const before = await sql`SELECT * FROM documents WHERE id=${world.kept}`;
    const files = everyFile(blobs.root);
    const [original] =
      await sql`SELECT to_jsonb(d) AS row FROM documents d WHERE id=${world.updated}`;
    await pauseOldSystem(databaseUrl);
    const paused = await readOldSystemState(databaseUrl);
    const result = await reconciled(copy, world.first);
    expect(result.counts).toEqual({ content: 4, asset: 2, share: 2, 'client-key': 1 });
    expect(await readOldSystemState(databaseUrl)).toEqual(paused);

    const collection = await openCollection(world.first);
    for await (const doc of collection.rows('documents')) {
      const [held] = await sql`SELECT * FROM documents WHERE id=${doc.id}`;
      expect(held).toMatchObject({
        title: doc.title,
        content: doc.content,
        is_public: doc.is_public === 1,
      });
      expect(held?.share_token === doc.share_token).toBe(true);
      expect(held?.created_at.toISOString()).toBe(doc.created_at);
    }
    expect(await selectPublicArticle(sql, world.savedToken)).toMatchObject({ title: 'Saved' });
    expect(await selectPublicArticle(sql, world.withdrawnToken)).toBeNull();

    vi.stubEnv('HOLO_DANGEROUS_ALLOW_PROD_DB', '1');
    onTestFinished(() => void vi.unstubAllEnvs());
    const search = async (query: string) => {
      const found = await executePostgresMcpTool('search_fts', { query }, { databaseUrl });
      return JSON.stringify(found);
    };
    expect(await search('cormorant')).toContain(world.updated);
    expect(await search('heron')).not.toContain(world.updated);
    expect(await search('kingfisher')).toContain(world.saved);
    const passages = await sql`SELECT text FROM passages WHERE document_id=${world.updated}`;
    expect(passages.map((row) => row.text).join()).toContain('cormorant');
    expect(passages.map((row) => row.text).join()).not.toContain('heron');

    const sources = await sql`
      SELECT id::text, title, url FROM sources
      WHERE document_id=${world.delivered} AND source_kind='web' ORDER BY title`;
    expect(sources.map((row) => row.title)).toEqual(['Nest map', 'Osprey count']);
    const collected = new Set<string>();
    for await (const source of collection.rows('sources')) collected.add(source.id);
    for (const source of sources) expect(collected).toContain(source.id);
    // The archive's own self-source row is not copied beside the old system's.
    expect(await sql`SELECT 1 FROM sources WHERE document_id=${world.saved}`).toHaveLength(1);

    const [figure] = await sql<{ file_object_id: string }[]>`
      SELECT file_object_id FROM document_assets WHERE document_id=${world.delivered}`;
    const [file] = await sql`SELECT * FROM file_objects WHERE id=${figure?.file_object_id ?? null}`;
    expect(file).toMatchObject({ content_hash: hash(world.figure), mime_type: 'image/png' });
    expect(blobs.get(hash(world.figure))).toEqual(world.figure);
    // Public again only for this read: the door's own figure query finds it.
    await resumeOldSystem(databaseUrl);
    await sql`UPDATE documents SET is_public=true, share_token='t' WHERE id=${world.delivered}`;
    expect(await selectPublicArticleAsset(sql, 't', figure?.file_object_id ?? '')).toMatchObject({
      content_hash: hash(world.figure),
    });

    expect(
      await sql`SELECT name FROM revoked_client_keys
      WHERE key_hash = ${hash(world.keys.revokedKey)}`
    ).toEqual([{ name: 'laptop' }]);
    expect(
      await sql`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename ~ 'revok'`
    ).toEqual([{ tablename: 'revoked_client_keys' }]);

    // AC-2: unnamed rows and existing bytes stay, and the replaced version is held whole.
    expect(await sql`SELECT * FROM documents WHERE id=${world.kept}`).toEqual(before);
    expect(everyFile(blobs.root)).toEqual(expect.arrayContaining(files));
    const [record] = await sql`SELECT * FROM way_back_documents WHERE document_id=${world.updated}`;
    expect(record?.displaced_row).toEqual(original?.row);
    expect(record?.archive_row).toMatchObject({ last_editor_client_id: null });
    expect(record?.archive_row.updated_at).toBeTruthy();
    expect(record?.archive_row).not.toHaveProperty('content');
    const [saved] = await sql`SELECT * FROM way_back_documents WHERE document_id=${world.saved}`;
    expect(saved?.displaced_row).toBeNull();
    expect(saved?.archive_row.writer_client_id).toBeTruthy();
    // The archive renamed this source with its document. The old title is not lost.
    expect(await sql`SELECT title FROM sources WHERE id=${world.webSourceId}`).toEqual([
      { title: 'Heron field guide' },
    ]);

    expect(result.waitingForMeaningSearch).toBe(4);
    const jobs = await sql`SELECT payload->>'documentId' AS id FROM queue_jobs`;
    expect(jobs.map((job) => job.id).sort()).toEqual(
      [world.saved, world.updated, world.delivered, world.reused].sort()
    );
  });
});

it('AC-1 reuses rounded and floored source IDs and leaves only the new passages searchable', async () => {
  await world.withCopy(async (copy) => {
    const { sql, databaseUrl } = copy;
    const ids = [world.updated, world.imported, world.withdrawn];
    const identities = () => sql`
      SELECT s.document_id, s.id, p.id AS passage_id FROM sources s
      JOIN passages p ON p.source_id=s.id
      WHERE s.document_id=ANY(${ids}::text[]) AND s.source_kind='document'
      ORDER BY s.document_id, p.id`;
    const before = await identities();
    expect(before).toHaveLength(3);
    await pauseOldSystem(databaseUrl);
    await reconciled(copy, world.third);
    const search = (id: string, query: string) => sql`
      SELECT text FROM passages WHERE document_id=${id}
        AND search_vector @@ websearch_to_tsquery('english', ${query})`;
    for (const [id, previous, current] of [
      [world.updated, 'heron', 'cormorant'],
      [world.imported, 'starling', 'tern'],
      [world.withdrawn, 'public', 'puffin'],
    ] as const) {
      expect.soft(await search(id, previous)).toHaveLength(0);
      expect(await search(id, current)).toHaveLength(1);
    }
    expect.soft(await identities()).toEqual(before);
    expect((await compare(copy, world.third)).differences).toEqual([]);
    await resumeOldSystem(databaseUrl);
    vi.stubEnv('HOLO_DANGEROUS_ALLOW_PROD_DB', '1');
    onTestFinished(() => void vi.unstubAllEnvs());
    await executePostgresMcpTool(
      'update_document',
      { documentId: world.updated, title: 'Renamed after return' },
      { databaseUrl }
    );
    expect(
      await sql`SELECT title FROM sources WHERE document_id=${world.updated} AND source_kind='document'`
    ).toEqual([{ title: 'Renamed after return' }]);
    expect.soft(await identities()).toEqual(before);
  });
});

it('AC-4 names stale live passages even when the new document source is intact', async () => {
  await world.withCopy(async (copy) => {
    const { sql, databaseUrl } = copy;
    await pauseOldSystem(databaseUrl);
    await reconciled(copy, world.first);
    await resumeOldSystem(databaseUrl);
    // Recreate the two identities left by a return using the wrong millisecond.
    const [doc] = await sql`SELECT created_at FROM documents WHERE id=${world.saved}`;
    const stale = await writeDocumentCorpus(sql, {
      id: world.saved,
      title: 'Saved',
      content: 'The earlier draft',
      created_at_ms: doc?.created_at.getTime() + 1,
    });
    const { differences } = await compare(copy, world.first);
    expect(differences).toContainEqual(
      expect.objectContaining({
        kind: 'source',
        documentId: world.saved,
        id: stale.sourceId,
        found: expect.stringMatching(/passage/i),
      })
    );
  });
});

it('AC-4 refuses stale passage text under the current document source', async () => {
  await world.withCopy(async (copy) => {
    await pauseOldSystem(copy.databaseUrl);
    await reconciled(copy, world.first);
    await resumeOldSystem(copy.databaseUrl);
    await copy.sql`UPDATE passages SET text='The earlier draft' WHERE document_id=${world.saved}`;
    expect((await compare(copy, world.first)).differences).toMatchObject([
      { kind: 'source', documentId: world.saved, found: expect.stringMatching(/passage/i) },
    ]);
  });
});

it('AC-2 repairs the source after a title-only conflict is resolved by hand', async () => {
  await world.withCopy(async (copy) => {
    const { sql, databaseUrl } = copy;
    await sql`UPDATE documents SET title='Edited locally' WHERE id=${world.kept}`;
    await pauseOldSystem(databaseUrl);
    const before = await everyRow(sql);
    expect(await reconcile(copy, await openCollection(world.third))).toMatchObject({
      ok: false,
      conflicts: [{ id: world.kept }],
    });
    expect(await everyRow(sql)).toEqual(before);
    await resumeOldSystem(databaseUrl);
    await sql`UPDATE documents SET title='Renamed on the archive' WHERE id=${world.kept}`;
    await pauseOldSystem(databaseUrl);
    await reconciled(copy, world.third);
    expect(await sql`SELECT title FROM sources WHERE document_id=${world.kept}`).toEqual([
      { title: 'Renamed on the archive' },
    ]);
    expect((await compare(copy, world.third)).differences).toEqual([]);
    const done = await everyRow(sql);
    expect((await reconciled(copy, world.third)).counts).toEqual({
      content: 0,
      asset: 0,
      share: 0,
      'client-key': 0,
    });
    expect(await everyRow(sql)).toEqual(done);
    expect((await compare(copy, world.third)).differences).toEqual([]);
  });
});

it('AC-2 stops on every conflicting old-side edit and changes nothing', async () => {
  await world.withCopy(async (copy) => {
    const { sql, blobs, databaseUrl } = copy;
    const token = `mcp-${randomUUID()}`;
    await sql`UPDATE documents SET content='Edited on the old side' WHERE id=${world.updated}`;
    await sql`UPDATE documents SET share_token=${token} WHERE id=${world.withdrawn}`;
    await sql`UPDATE documents SET content='Not named by the collection' WHERE id=${world.kept}`;
    await pauseOldSystem(databaseUrl);
    const allTables = [...tables, 'way_back_control'];
    const rows = await everyRow(sql, allTables);
    const files = everyFile(blobs.root);
    const refused = await reconcile(copy, await openCollection(world.first));
    if (refused.ok) throw new Error('Not refused');
    expect(refused.conflicts.map((doc) => doc.id).sort()).toEqual(
      [world.updated, world.withdrawn].sort()
    );
    for (const id of [world.updated, world.withdrawn]) expect(refused.message).toContain(id);
    expect(refused.message).toMatch(/save .*agree.*run again/i);
    expect(JSON.stringify(refused)).not.toContain(token);
    expect(await everyRow(sql, allTables)).toEqual(rows);
    expect(everyFile(blobs.root)).toEqual(files);

    // The operator makes the two agree. The row they left is the one kept whole.
    await resumeOldSystem(databaseUrl);
    await sql`UPDATE documents SET is_public=false, share_token=NULL WHERE id=${world.withdrawn}`;
    await sql`UPDATE documents SET title='Updated on the archive', content='A cormorant, second draft'
      WHERE id=${world.updated}`;
    const agreed = await sql`SELECT * FROM documents WHERE id=${world.updated}`;
    await pauseOldSystem(databaseUrl);
    await reconciled(copy, world.first);
    expect(await sql`SELECT * FROM documents WHERE id=${world.updated}`).toEqual(agreed);
    expect((await compare(copy, world.first)).differences).toEqual([]);
    const passages = await sql`SELECT text FROM passages WHERE document_id=${world.updated}`;
    expect(passages.map((row) => row.text).join()).toContain('cormorant');
  });
});

it('AC-3 leaves nothing of a killed run, repeats safely and takes a later collection', async () => {
  await world.withCopy(async (copy, dir) => {
    const { sql, databaseUrl } = copy;
    await pauseOldSystem(databaseUrl);
    const rows = await everyRow(sql);
    const module = (name: string) =>
      JSON.stringify(resolve(import.meta.dirname, '../../../src/migrate', name));
    const child = spawn(
      'bun',
      [
        '-e',
        `const { openOldSide } = await import(${module('way-back/old-side.ts')});
        const { reconcile } = await import(${module('way-back/reconcile.ts')});
        const { openCollection } = await import(${module('archive-journal.ts')});
        await reconcile(await openOldSide(${JSON.stringify(dir)}), await openCollection(${JSON.stringify(world.first)}));`,
      ],
      { stdio: 'inherit' }
    );
    const exited = once(child, 'exit');
    // Hold the last table the run writes, so it is killed with every document written.
    await using(databaseUrl, (lock) =>
      lock.begin(async (tx) => {
        await tx`LOCK TABLE revoked_client_keys IN EXCLUSIVE MODE`;
        await expect
          .poll(
            async () => {
              const [row] = await sql`SELECT count(*)::int AS n FROM pg_stat_activity
                WHERE datname=current_database() AND cardinality(pg_blocking_pids(pid)) > 0`;
              return row?.n;
            },
            { timeout: 60_000 }
          )
          .toBe(1);
        child.kill('SIGKILL');
        await exited;
      })
    );
    await expect
      .poll(async () => {
        const [row] = await sql`SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE datname=current_database() AND state='idle in transaction'`;
        return row?.n;
      })
      .toBe(0);
    expect(await everyRow(sql)).toEqual(rows);
    expect((await readOldSystemState(databaseUrl)).paused).toBe(true);

    await reconciled(copy, world.first);
    const done = await everyRow(sql);
    const again = await reconciled(copy, world.first);
    expect(again.counts).toEqual({ content: 0, asset: 0, share: 0, 'client-key': 0 });
    expect(await everyRow(sql)).toEqual(done);

    const later = await reconciled(copy, world.second);
    expect(later.counts).toEqual({ content: 2, asset: 0, share: 0, 'client-key': 1 });
    expect((await compare(copy, world.second)).differences).toEqual([]);
    const untouched = (rows: Awaited<ReturnType<typeof everyRow>>) =>
      (rows.documents as { id: string }[]).filter(
        (row) => ![world.saved, world.late].includes(row.id)
      );
    expect(untouched(await everyRow(sql))).toEqual(untouched(done));

    // The earlier collection would undo the later one.
    const latest = await everyRow(sql);
    await expect(reconciled(copy, world.first)).rejects.toThrow(/later collection/i);
    expect(await everyRow(sql)).toEqual(latest);

    // An edit after the reconcile is a conflict again, even in the same window.
    await resumeOldSystem(databaseUrl);
    await sql`UPDATE documents SET content='Edited after the return' WHERE id=${world.saved}`;
    await pauseOldSystem(databaseUrl);
    expect(await reconcile(copy, await openCollection(world.second))).toMatchObject({
      ok: false,
      conflicts: [{ id: world.saved }],
    });
  });
});

it('AC-3 treats an edit back to an older version as a conflict after manual agreement', async () => {
  await world.withCopy(async (copy) => {
    const { databaseUrl, sql } = copy;
    await pauseOldSystem(databaseUrl);
    await reconciled(copy, world.first);
    await resumeOldSystem(databaseUrl);
    await sql`UPDATE documents SET content='A pelican instead' WHERE id=${world.saved}`;
    await pauseOldSystem(databaseUrl);
    await reconciled(copy, world.second);
    await resumeOldSystem(databaseUrl);
    await sql`UPDATE documents SET content='A new kingfisher note' WHERE id=${world.saved}`;
    await pauseOldSystem(databaseUrl);
    const result = await reconcile(copy, await openCollection(world.second));
    expect(result).toMatchObject({ ok: false, conflicts: [{ id: world.saved }] });
    expect(await sql`SELECT content FROM documents WHERE id=${world.saved}`).toEqual([
      { content: 'A new kingfisher note' },
    ]);
  });
});

it('AC-4 passes a whole return and names each document, source or file that differs', async () => {
  await world.withCopy(async (copy) => {
    const { sql, blobs, databaseUrl } = copy;
    await pauseOldSystem(databaseUrl);
    const nothing = await compare(copy, world.first);
    expect(nothing.differences.map((item) => item.id)).toContain(world.saved);
    await reconciled(copy, world.first);
    await resumeOldSystem(databaseUrl);
    expect(await compare(copy, world.first)).toEqual({
      counts: { content: 4, asset: 2, share: 2, 'client-key': 1 },
      differences: [],
    });
    const refused = async (kind: string, id: string, undo: () => Promise<unknown>) => {
      const { differences } = await compare(copy, world.first);
      expect(differences).toEqual([expect.objectContaining({ kind, id })]);
      expect(JSON.stringify(differences)).not.toContain(world.savedToken);
      await undo();
      expect((await compare(copy, world.first)).differences).toEqual([]);
    };
    const [doc] = await sql`SELECT content FROM documents WHERE id=${world.updated}`;
    await sql`UPDATE documents SET content='altered' WHERE id=${world.updated}`;
    await refused(
      'document',
      world.updated,
      () => sql`UPDATE documents SET content=${doc?.content} WHERE id=${world.updated}`
    );

    await sql`UPDATE documents SET is_public=true, share_token=${world.withdrawnToken} WHERE id=${world.withdrawn}`;
    await refused(
      'document',
      world.withdrawn,
      () => sql`UPDATE documents SET is_public=false, share_token=NULL WHERE id=${world.withdrawn}`
    );

    const [source] = await sql`
      DELETE FROM sources WHERE document_id=${world.delivered} AND title='Nest map'
      RETURNING id::text, title, url, document_id, created_at`;
    await refused(
      'source',
      source?.id,
      () => sql`INSERT INTO sources (id,source_kind,document_id,title,url,created_at)
        VALUES (${source?.id},'web',${source?.document_id},${source?.title},${source?.url},${source?.created_at})`
    );

    const [asset] = await sql`SELECT * FROM document_assets WHERE document_id=${world.delivered}`;
    const path = blobs.resolvePath(hash(world.figure));
    writeFileSync(path, 'altered');
    await refused('file', asset?.file_object_id, async () => writeFileSync(path, world.figure));
    await sql`DELETE FROM document_assets WHERE document_id=${world.delivered}`;
    await refused(
      'file',
      asset?.file_object_id,
      () => sql`INSERT INTO document_assets ${sql(asset ?? {})}`
    );
  });
});

it('AC-1 keeps and names what the old side already holds under another id', async () => {
  await world.withCopy(async (copy) => {
    const { sql, blobs, databaseUrl } = copy;
    const blob = await blobs.put(world.figure);
    const [own] = await sql<{ id: string }[]>`
      INSERT INTO file_objects (content_hash, byte_size, original_name)
      VALUES (${blob.sha256}, ${blob.byteLength}, 'own.png') RETURNING id::text`;
    const held = await sql`SELECT * FROM file_objects WHERE id=${own?.id ?? null}`;
    const [source] = await sql<{ id: string }[]>`
      UPDATE sources SET id=uuidv7(), title='Own title' WHERE id=${world.webSourceId}
      RETURNING id::text`;
    await pauseOldSystem(databaseUrl);
    const result = await reconciled(copy, world.first);
    expect(result.kept).toEqual([
      { kind: 'file', id: expect.any(String), heldAs: own?.id },
      { kind: 'source', id: world.webSourceId, heldAs: source?.id },
    ]);
    expect(await sql`SELECT title FROM sources WHERE id=${source?.id ?? null}`).toEqual([
      { title: 'Own title' },
    ]);
    expect(await sql`SELECT * FROM file_objects WHERE id=${own?.id ?? null}`).toEqual(held);
    expect(
      await sql`SELECT file_object_id FROM document_assets WHERE document_id=${world.delivered}`
    ).toEqual([{ file_object_id: own?.id }]);
    expect((await compare(copy, world.first)).differences).toEqual([]);
  });
});

it('AC-4 checks the document, URL and text of a source reused by hash', async () => {
  await world.withCopy(async (copy) => {
    const { sql, databaseUrl } = copy;
    const localId = randomUUID();
    await sql`UPDATE sources SET id=${localId} WHERE id=${world.webSourceId}`;
    await pauseOldSystem(databaseUrl);
    await reconciled(copy, world.first);
    expect((await compare(copy, world.first)).differences).toEqual([]);

    // The stored hash still matches even if the row loses its text and attribution.
    await resumeOldSystem(databaseUrl);
    await sql`UPDATE sources SET document_id=${world.kept}, url=NULL, normalized_text=NULL
      WHERE id=${localId}`;
    const { differences } = await compare(copy, world.first);
    expect(differences).toMatchObject([
      { kind: 'source', id: world.webSourceId, documentId: world.updated },
    ]);
    for (const field of ['document_id', 'url', 'normalized_text'])
      expect(differences[0]?.found).toContain(field);
  });
});

it('AC-4 refuses altered file metadata even when the bytes still match', async () => {
  await world.withCopy(async (copy) => {
    await pauseOldSystem(copy.databaseUrl);
    await reconciled(copy, world.first);
    await resumeOldSystem(copy.databaseUrl);
    const [file] = await copy.sql`
      UPDATE file_objects SET mime_type='text/plain' WHERE content_hash=${hash(world.figure)}
      RETURNING id::text`;
    const result = await compare(copy, world.first);
    expect(result.differences).toMatchObject([{ kind: 'file', id: file?.id }]);
    expect(result.counts.asset).toBe(1);
  });
});

it('AC-4 refuses a document source that no longer points at its text', async () => {
  await world.withCopy(async (copy) => {
    await pauseOldSystem(copy.databaseUrl);
    await reconciled(copy, world.first);
    await copy.sql`UPDATE sources SET url=NULL WHERE document_id=${world.saved}`;
    expect((await compare(copy, world.first)).differences).toMatchObject([
      { kind: 'source', documentId: world.saved },
    ]);
  });
});

it('AC-5 refuses an independently created database even with a matching name and control id', async () => {
  await world.withCopy(async (copy, dir) => {
    const database = `holocron_way_back_${randomUUID().replaceAll('-', '')}`;
    const other = new URL(world.url);
    other.pathname = `/${database}`;
    await using(
      world.url.replace(/[^/]+$/, 'postgres'),
      (sql) =>
        sql`CREATE DATABASE ${sql(database)} TEMPLATE ${sql(new URL(world.url).pathname.slice(1))}`
    );
    try {
      const { systemId } = await pauseOldSystem(other.href);
      const record = join(dir, 'old-side.json');
      writeFileSync(
        record,
        JSON.stringify({
          ...JSON.parse(readFileSync(record, 'utf8')),
          database,
          databaseUrl: other.href,
          systemId,
        })
      );
      const opened = await openOldSide(dir).then(
        async (handle) => {
          await handle.close();
          return 'opened';
        },
        (error) => error.exitCode
      );
      expect(opened).toBe(2);
      const collection = await openCollection(world.first);
      const mixed = { ...copy, databaseUrl: other.href };
      await expect(reconcile(mixed, collection)).rejects.toMatchObject({ exitCode: 2 });
      await expect(
        setServingSide(mixed, 'archive', collection.manifest.windowId)
      ).rejects.toMatchObject({ exitCode: 2 });
      expect((await readServingSide(copy)).side).toBe('old-system');
    } finally {
      await dropDatabase(other.href);
    }
  });
});

it('AC-5 refuses a linked blob directory before a copy can write through it', async () => {
  const linked = join(world.root, 'linked-blobs');
  symlinkSync(world.blobs, linked);
  const outcome = await restoreOldSide({
    source: world.url,
    blobs: linked,
    dir: join(world.root, 'linked-copy'),
  }).then(
    async (copy) => {
      await copy.close();
      await dropDatabase(copy.databaseUrl);
      return 'opened';
    },
    (error) => error.exitCode
  );
  expect(outcome).toBe(2);
});

it('AC-5 rejects an address supplied as a copy directory without printing its password', async () => {
  const address = new URL(world.url);
  address.password = randomUUID();
  const refusal = await openOldSide(address.href).catch((error) => error);
  expect(refusal.exitCode).toBe(2);
  expect(refusal.message.includes(address.password)).toBe(false);
});

it('AC-5 refuses anything but a copy the restore step made', async () => {
  const made = () => join(world.root, `refused-${randomUUID()}`);
  for (const source of [
    'ssh://holocron',
    'postgres://holocron:s3cret@holocron.example.test:5432/holocron',
    'mysql://127.0.0.1/holocron',
    'postgres://127.0.0.1,db.example.test/holocron',
    join(world.root, 'no-such-snapshot'),
  ]) {
    const dir = made();
    const error = await restoreOldSide({ source, blobs: world.blobs, dir }).catch((e) => e);
    expect(error, source).toMatchObject({ exitCode: 2 });
    expect(error.message).not.toContain('s3cret');
    expect(existsSync(dir)).toBe(false);
  }

  await world.withCopy(async (copy, dir) => {
    await expect(
      restoreOldSide({ source: world.url, blobs: world.blobs, dir })
    ).rejects.toMatchObject({ exitCode: 2 });
    expect(statSync(dir).mode & 0o077).toBe(0);
    expect(statSync(join(dir, 'old-side.json')).mode & 0o077).toBe(0);
    const record = JSON.parse(readFileSync(join(dir, 'old-side.json'), 'utf8'));
    const forged = async (databaseUrl: string) => {
      const other = made();
      mkdirSync(other);
      writeFileSync(join(other, 'old-side.json'), JSON.stringify({ ...record, databaseUrl }));
      await expect(openOldSide(other), databaseUrl).rejects.toMatchObject({ exitCode: 2 });
    };
    const remote = new URL(copy.databaseUrl);
    remote.hostname = 'holocron.example.test';
    await forged(remote.href);
    await forged(world.url);
    // The right kind of name on a database nobody restored.
    const imposter = new URL(world.url);
    imposter.pathname = `/holocron_way_back_${randomUUID().replaceAll('-', '')}`;
    await using(
      world.url.replace(/[^/]+$/, 'postgres'),
      (sql) =>
        sql`CREATE DATABASE ${sql(imposter.pathname.slice(1))} TEMPLATE ${sql(new URL(world.url).pathname.slice(1))}`
    );
    try {
      await forged(imposter.href);
    } finally {
      await dropDatabase(imposter.href);
    }
    const collection = await openCollection(world.first);
    await expect(reconcile({ ...copy, databaseUrl: world.url }, collection)).rejects.toMatchObject({
      exitCode: 2,
    });

    const rows = await everyRow(copy.sql);
    const files = everyFile(copy.blobs.root);
    await expect(reconcile(copy, collection)).rejects.toThrow(/not paused/i);
    expect(await everyRow(copy.sql)).toEqual(rows);
    expect(everyFile(copy.blobs.root)).toEqual(files);

    const reopened = await openOldSide(dir);
    try {
      expect(await readServingSide(reopened)).toMatchObject({
        side: 'old-system',
        windowId: null,
      });
      const { windowId } = collection.manifest;
      await setServingSide(reopened, 'archive', windowId);
      expect(await readServingSide(copy)).toMatchObject({ side: 'archive', windowId });
      await setServingSide(reopened, 'old-system', windowId);
      expect(await readServingSide(copy)).toMatchObject({ side: 'old-system', windowId });
    } finally {
      await reopened.close();
    }
  });
});

it('AC-5 leaves a prepared, paused source as it was and gives the copy its own identity', async () => {
  await withDatabase(async ({ url }) => {
    const root = mkdtempSync(join(tmpdir(), 'awb001-prepared-'));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    const blobs = new BlobStore(join(root, 'blobs'));
    await seedOldSystem(url, blobs);
    await using(
      url,
      (sql) => sql`INSERT INTO revoked_client_keys VALUES (${hash('key')}, 'c', 'old', now())`
    );
    await pauseOldSystem(url);
    const before = await using(url, (sql) => everyRow(sql));
    const files = everyFile(blobs.root);
    const state = await readOldSystemState(url);
    const dir = join(root, 'copy');
    // Another connection to the source is named, and leaves nothing behind.
    await using(url, async (sql) => {
      await sql`SELECT 1`;
      await expect(restoreOldSide({ source: url, blobs: blobs.root, dir })).rejects.toThrow(
        /connect/i
      );
      expect(existsSync(dir)).toBe(false);
    });
    const copy = await restoreOldSide({ source: url, blobs: blobs.root, dir });
    try {
      const own = await readOldSystemState(copy.databaseUrl);
      expect(own).toMatchObject({ prepared: true, paused: false });
      expect(own.systemId).not.toBe(state.systemId);
      expect(await copy.sql`SELECT name FROM revoked_client_keys`).toEqual([{ name: 'old' }]);
      expect(await readOldSystemState(url)).toEqual(state);
      expect(await using(url, (sql) => everyRow(sql))).toEqual(before);
      expect(everyFile(blobs.root)).toEqual(files);
      await copy.sql`DROP TABLE way_back_documents`;
      await expect(openOldSide(dir)).rejects.toThrow(/not prepared.*way_back_documents/i);
      await pauseOldSystem(copy.databaseUrl);
      await expect(reconcile(copy, await openCollection(world.first))).rejects.toThrow(
        /not prepared.*way_back_documents/i
      );
    } finally {
      await copy.close();
      await dropDatabase(copy.databaseUrl);
    }
  });
});

it('AC-6 prepares a database at 0054 without changing a row, twice, and names its tables', async () => {
  await withDatabase(async ({ url }) => {
    const root = mkdtempSync(join(tmpdir(), 'awb001-migrations-'));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    await seedOldSystem(url, new BlobStore(join(root, 'blobs')));
    const file = '0055_way_back_fallback.sql';
    // Back to 0054: what 0055 made goes, and so does its ledger row.
    await using(url, async (sql) => {
      await sql`DROP TABLE way_back_state, way_back_documents`;
      await sql`DELETE FROM drizzle_migrations WHERE hash=${file}`;
    });
    const content = tables.filter((table) => !/^way_back_/.test(table));
    const before = await using(url, (sql) => everyRow(sql, content));
    expect(await applyMigrations({ databaseUrl: url })).toMatchObject({
      ok: true,
      migrationsApplied: [file],
    });
    expect(await applyMigrations({ databaseUrl: url })).toMatchObject({
      ok: true,
      migrationsApplied: [],
    });
    await using(url, async (sql) => {
      await sql.unsafe(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
      expect(await everyRow(sql, content)).toEqual(before);
      for (const table of ['way_back_state', 'way_back_documents']) {
        const asApp = (statement: string) =>
          sql.begin(async (tx) => {
            await tx`SET LOCAL ROLE holocron_app`;
            return tx.unsafe(statement);
          });
        expect(await asApp(`SELECT * FROM ${table}`)).toHaveLength(0);
        for (const change of [
          `INSERT INTO ${table} DEFAULT VALUES`,
          `UPDATE ${table} SET window_id=NULL`,
          `DELETE FROM ${table}`,
        ])
          await expect(asApp(change)).rejects.toThrow(/permission denied/);
      }
    });
    const source = await openSource(url);
    try {
      const inventory = await readInventory(source, { blobs: join(root, 'blobs') });
      const named = inventory.staysBehind.flatMap((entry) => entry.tables);
      const unknown = JSON.stringify(inventory.unknown);
      for (const table of ['way_back_state', 'way_back_documents']) {
        expect(named).toContain(table);
        expect(unknown).not.toContain(table);
      }
    } finally {
      await source.close();
    }
  });
});

it('AC-1 works on a copy that holds only the eight tables of a snapshot', async () => {
  await withDatabase(async ({ url }) => {
    const root = mkdtempSync(join(tmpdir(), 'awb001-eight-'));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    // The world's own rows, so its collection updates documents this copy holds.
    await dropDatabase(url);
    await using(url.replace(/[^/]+$/, 'postgres'), (sql) => {
      const name = (of: string) => sql(new URL(of).pathname.slice(1));
      return sql`CREATE DATABASE ${name(url)} TEMPLATE ${name(world.url)}`;
    });
    await using(url, async (sql) => {
      const keep = new Set<string>(SNAPSHOT_TABLES);
      for (const {
        tablename,
      } of await sql`SELECT tablename FROM pg_tables WHERE schemaname='public'`)
        if (!keep.has(tablename)) await sql`DROP TABLE IF EXISTS ${sql(tablename)} CASCADE`;
    });
    const stderr = vi.spyOn(process.stderr, 'write');
    onTestFinished(() => stderr.mockRestore());
    const copy = await restoreOldSide({ source: url, blobs: world.blobs, dir: join(root, 'copy') });
    try {
      expect(stderr.mock.calls.join()).toContain('sources_evidence_frozen_guard');
      await pauseOldSystem(copy.databaseUrl);
      const result = await reconciled(copy, world.first);
      expect(result).toMatchObject({ waitingForMeaningSearch: 4, queued: 0 });
      expect((await compare(copy, world.first)).differences).toEqual([]);
      await reconciled(copy, world.second);
      expect((await compare(copy, world.second)).differences).toEqual([]);
    } finally {
      await copy.close();
      await dropDatabase(copy.databaseUrl);
    }
  });
});

it('AC-5 restores from a snapshot directory and writes nothing in it', async () => {
  const root = mkdtempSync(join(tmpdir(), 'awb-snap-'));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const snapshot = join(root, 'snapshot');
  await takeSnapshot({
    source: world.url,
    blobs: world.blobs,
    to: snapshot,
    watchSeconds: 1,
    print: () => {},
  });
  const before = everyFile(snapshot);
  const dir = join(root, 'copy');
  const copy = await restoreOldSide({ source: snapshot, dir });
  try {
    expect(new URL(copy.databaseUrl).pathname).toMatch(/^\/holocron_way_back_/);
    await pauseOldSystem(copy.databaseUrl);
    await reconciled(copy, world.first);
  } finally {
    await copy.close();
  }
  expect(existsSync(join(dir, 'pg/postmaster.pid'))).toBe(false);
  const reopened = await openOldSide(dir);
  try {
    expect((await compare(reopened, world.first)).differences).toEqual([]);
  } finally {
    await reopened.close();
  }
  expect(everyFile(snapshot)).toEqual(before);

  const refused = { exitCode: 2 };
  await expect(
    restoreOldSide({ source: snapshot, dir: join(snapshot, 'copy') })
  ).rejects.toMatchObject(refused);
  // A postmaster still runs on a snapshot: its files may not be copied.
  const running = join(root, 'running');
  cpSync(snapshot, running, { recursive: true });
  writeFileSync(join(running, 'pg/postmaster.pid'), '1');
  await expect(restoreOldSide({ source: running, dir: join(root, 'other') })).rejects.toMatchObject(
    refused
  );
  expect(existsSync(join(root, 'other'))).toBe(false);
}, 300_000);
