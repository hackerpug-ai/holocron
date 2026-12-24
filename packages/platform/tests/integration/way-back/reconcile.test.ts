import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { BlobStore } from '../../../src/blob/store.ts';
import { sha256Hex } from '../../../src/blob/utils.ts';
import type { Sql } from '../../../src/db/client.ts';
import { createSql } from '../../../src/db/client.ts';
import { applyMigrations, MIGRATIONS_DIR, parseMigrationOrdinal } from '../../../src/db/migrate.ts';
import { selectDocumentAsset, selectPublicArticle } from '../../../src/http/article.ts';
import { readInventory } from '../../../src/migrate/inventory.ts';
import { openSource } from '../../../src/migrate/source.ts';
import {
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
  reconcileTransaction,
} from '../../../src/way-back/old-system-pause.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import {
  collectWindow,
  dropCopy,
  figure,
  sharedBytes,
  type WindowChanges,
  withCopy,
  withOldDatabase,
} from './harness.ts';

requirePlatformIt('archive return');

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

// Compare every persisted row without including tokens, hashes or document text
// in an assertion's diagnostic.
async function fingerprint(sql: Sql) {
  const rows = [];
  for (const table of [
    'documents',
    'sources',
    'passages',
    'document_assets',
    'file_objects',
    'way_back_control',
    'way_back_state',
    'way_back_documents',
    'revoked_client_keys',
    'queue_jobs',
  ]) {
    const [row] =
      await sql`select md5(string_agg(to_jsonb(r)::text,'' order by to_jsonb(r)::text)) as digest from ${sql(table)} r`;
    rows.push(row?.digest);
  }
  return rows.join('/');
}

describe('real archive window', () => {
  let changes: WindowChanges;
  beforeAll(async () => {
    const root = await mkdtemp(join(tmpdir(), 'awb-window-'));
    try {
      changes = await collectWindow(root);
      return () => rm(root, { recursive: true, force: true });
    } catch (error) {
      await rm(root, { recursive: true, force: true });
      throw error;
    }
  }, 420000);

  it('AC-1/2/5 returns all four classes on a paused copy, preserving old rows and shared bytes', async () => {
    await withCopy(changes, async (copy, otherFile) => {
      const { sql, blobs, databaseUrl } = copy;
      const { first, oldLink, newLink, edited, saved, delivered } = changes;
      const before = await fingerprint(sql);
      const hash = sha256Hex(Buffer.from(figure));
      await expect(reconcile(copy, first)).rejects.toThrow(/not paused/i);
      expect(blobs.exists(hash)).toBe(false);
      expect(await fingerprint(sql)).toBe(before);
      expect((await selectPublicArticle(sql, oldLink))?.title).toBe('Withdrawn');
      const originals = await sql`select id,to_jsonb(d) as doc from documents d`;
      const [corpus] = await sql`select to_jsonb(s) as source,to_jsonb(p) as passage
        from sources s join passages p on p.source_id=s.id where s.document_id=${edited}`;
      await pauseOldSystem(databaseUrl);
      const result = await reconcile(copy, first);
      const [history] = await sql`select exists (
        select from way_back_documents w,jsonb_array_elements(w.prior_returns) a
        where w.document_id=${edited} and a->'corpus'->'source'=${sql.json(corpus?.source)}
          and ${sql.json(corpus?.passage)}=any(array(select jsonb_array_elements(a->'corpus'->'passages')))
      ) as kept`;
      expect(history?.kept).toBe(true);
      expect(result.counts).toEqual({ content: 3, share: 2, asset: 2, 'client-key': 1 });
      expect(result.waitingForSearch).toBe(0);
      expect(await readServingSide(copy)).toBe('old-system');
      expect((await readOldSystemState(databaseUrl)).paused).toBe(true);
      expect(await selectPublicArticle(sql, oldLink)).toBeNull();
      expect((await selectPublicArticle(sql, newLink))?.content).toBe('Searchable marzipan');
      for await (const doc of first.rows('documents')) {
        const [row] =
          await sql`select d.content=${doc.content} and date_trunc('milliseconds',d.created_at)=${doc.created_at}
          and d.share_token is not distinct from ${doc.share_token} and d.is_public=${doc.is_public === 1}
          and w.archive_row->>'writer_client_id'=${doc.writer_client_id} and not w.archive_row ? 'content' as matches
          from documents d join way_back_documents w on w.document_id=d.id where d.id=${doc.id}`;
        expect(row?.matches, doc.id).toBe(true);
      }
      for (const original of originals) {
        const [kept] =
          await sql`select to_jsonb(d)=${sql.json(original.doc)} or w.displaced_row=${sql.json(original.doc)} as present
          from documents d left join way_back_documents w on w.document_id=d.id where d.id=${original.id}`;
        expect(kept?.present, original.id).toBe(true);
      }
      expect(
        await sql`select document_id from passages where search_vector @@ websearch_to_tsquery('english','jasmine')`
      ).toEqual([{ document_id: edited }]);
      expect(
        await sql`select document_id from passages where search_vector @@ websearch_to_tsquery('english','marzipan')`
      ).toEqual([{ document_id: saved }]);
      expect(
        await sql`select title from sources where document_id=${delivered} and source_kind='web' order by title`
      ).toEqual([{ title: 'First' }, { title: 'Second' }]);
      expect(
        await sql`select id from queue_jobs where name='document-embedding-backfill'`
      ).toHaveLength(4);
      for await (const file of first.rows('file_objects')) {
        const id = file.sha256 === hash ? file.id : otherFile;
        expect((await selectDocumentAsset(sql, delivered, id))?.content_hash === file.sha256).toBe(
          true
        );
        expect(blobs.get(file.sha256).toString()).toBe(id === otherFile ? sharedBytes : figure);
      }
      expect(await sql`select original_name from file_objects where id=${otherFile}`).toEqual([
        { original_name: 'original.png' },
      ]);
      for await (const key of first.rows('client_keys')) {
        const [row] =
          await sql`select key_hash=${key.keyHash} as matches,to_regclass('way_back_revoked_keys') as second from revoked_client_keys where client_id=${key.clientId}`;
        expect(row).toEqual({ matches: true, second: null });
      }
    });
  }, 60000);

  it('AC-1 preserves sub-millisecond creation times and reuses the old door’s search IDs', async () => {
    await withCopy(changes, async (copy) => {
      const { edited, withdrawn, first } = changes;
      const { sql } = copy;
      const corpus = () => sql`select d.id,d.created_at::text as created,
        (extract(epoch from d.created_at)*1000)::bigint as seed,
        s.id as source,p.id as passage from documents d
        join sources s on s.document_id=d.id::text and s.source_kind='document'
        join passages p on p.source_id=s.id and p.text<>''
        where d.id in (${edited},${withdrawn}) order by d.id`;
      const initial = await corpus();
      expect(initial).toHaveLength(2);
      for (const row of initial) {
        const doc = changes.initial.find((item) => item.id === row.id);
        expect(Number(row.seed)).toBe(Date.parse(doc?.created_at ?? '') + 1);
      }
      await pauseOldSystem(copy.databaseUrl);
      await reconcile(copy, first);
      expect(
        await sql`select document_id from passages where search_vector @@ websearch_to_tsquery('english','Original')`
      ).toEqual([]);
      expect(await corpus()).toEqual(initial);
      const history = await sql`select document_id::text as id from way_back_documents w,
        jsonb_array_elements(w.prior_returns) a where a ? 'corpus'`;
      expect(history).toEqual([{ id: edited }]);
      expect((await compareWithCollection(copy, first)).differences).toEqual([]);
    });
  }, 60000);

  it('AC-4 reports a leftover corpus and stale searchable passage independently', async () => {
    await withCopy(changes, async (copy) => {
      const { saved, delivered, first } = changes;
      const { sql } = copy;
      await pauseOldSystem(copy.databaseUrl);
      await reconcile(copy, first);
      const [extra] = await sql`insert into sources(source_kind,document_id,title,url)
        values ('document',${saved},'Old version',${`holocron://document/${saved}`}) returning id`;
      const [passage] = await sql`update passages set text='superseded text'
        where document_id=${delivered} returning source_id`;
      const result = await compareWithCollection(copy, first);
      expect(result.ok).toBe(false);
      expect(result.differences).toEqual(
        expect.arrayContaining([
          { kind: 'source', id: extra?.id, documentId: saved },
          { kind: 'source', id: passage?.source_id, documentId: delivered },
        ])
      );
    });
  }, 60000);

  it('AC-1 withdraws a link without rewriting the unchanged corpus cited by a claim', async () => {
    await withCopy(changes, async (copy) => {
      const { withdrawn, first, oldLink } = changes;
      await copy.sql`insert into claims(source_id,claim_text,status)
        select id::text,'Cited','admitted' from sources where document_id=${withdrawn}`;
      await pauseOldSystem(copy.databaseUrl);
      await reconcile(copy, first);
      expect(await selectPublicArticle(copy.sql, oldLink)).toBeNull();
      expect((await compareWithCollection(copy, first)).ok).toBe(true);
    });
  }, 60000);

  it('AC-2 names the document when an admitted claim prevents changing its corpus', async () => {
    await withCopy(changes, async (copy) => {
      const { edited, first } = changes;
      await copy.sql`insert into claims(source_id,claim_text,status)
        select id::text,'Cited','admitted' from sources where document_id=${edited} and source_kind='document'`;
      await pauseOldSystem(copy.databaseUrl);
      const before = await fingerprint(copy.sql);
      await expect(reconcile(copy, first)).rejects.toThrow(edited);
      expect(await fingerprint(copy.sql)).toBe(before);
    });
  }, 60000);

  it('AC-1/4 retitles an existing registered source with a hash and keeps the complete prior row', async () => {
    await withCopy(changes, async (copy) => {
      const { first, edited, registered } = changes;
      const { sql } = copy;
      const [before] =
        await sql`select to_jsonb(s) as original from sources s where id=${registered}`;
      await pauseOldSystem(copy.databaseUrl);
      const result = await reconcile(copy, first);
      expect(result.reusedSources).not.toContain(registered);
      expect(await sql`select title from sources where id=${registered}`).toEqual([
        { title: 'Edited' },
      ]);
      const [history] = await sql`select exists (select from way_back_documents w,
        jsonb_array_elements(w.prior_returns) a where w.document_id=${edited}
        and a->'source'=${sql.json(before?.original)}) as kept`;
      expect(history?.kept).toBe(true);
      expect((await compareWithCollection(copy, first)).differences).toEqual([]);
      const after = await fingerprint(sql);
      expect((await reconcile(copy, first)).reusedSources).not.toContain(registered);
      expect(await fingerprint(sql)).toBe(after);
    });
  }, 60000);

  it('AC-2 names a source hash held under a different id without retitling that row', async () => {
    await withCopy(changes, async (copy) => {
      const { first, registered } = changes;
      const other = randomUUID();
      await copy.sql`update sources set id=${other} where id=${registered}`;
      await pauseOldSystem(copy.databaseUrl);
      expect((await reconcile(copy, first)).reusedSources).toEqual([registered]);
      expect(await copy.sql`select title from sources where id=${other}`).toEqual([
        { title: 'Registered title' },
      ]);
      expect((await compareWithCollection(copy, first)).differences).toContainEqual({
        kind: 'source',
        id: registered,
        documentId: changes.edited,
      });
    });
  }, 60000);

  it('AC-2 refuses every independent edit by id before changing anything', async () => {
    await withCopy(changes, async (copy) => {
      const { edited, withdrawn, first } = changes;
      await copy.sql`update documents set title='Independent edit' where id in (${edited},${withdrawn})`;
      await pauseOldSystem(copy.databaseUrl);
      const before = await fingerprint(copy.sql);
      const result = await reconcile(copy, first).catch((e: Error) => e.message);
      expect(result).toContain(edited);
      expect(result).toContain(withdrawn);
      expect(result).toMatch(/save.*text.*agree.*again/i);
      expect(copy.blobs.exists(sha256Hex(Buffer.from(figure)))).toBe(false);
      expect(await fingerprint(copy.sql)).toBe(before);
    });
  }, 60000);

  it('AC-3 kills the writer at revocation, then repeats and extends without losing a version', async () => {
    await withCopy(changes, async (copy) => {
      const { sql, databaseUrl } = copy;
      const { first, later, edited } = changes;
      await pauseOldSystem(databaseUrl);
      const before = await fingerprint(sql);
      await sql.begin(async (tx) => {
        await tx`lock table revoked_client_keys in share mode`;
        const child = spawn(
          'bun',
          [
            '-e',
            `
          import { openOldSide } from './packages/platform/src/migrate/way-back/old-side.ts';
          import { reconcile } from './packages/platform/src/migrate/way-back/reconcile.ts';
          import { openCollection } from './packages/platform/src/migrate/archive-journal.ts';
          const copy=await openOldSide(process.env.COPY_DIR);
          try {await reconcile(copy,await openCollection(process.env.COLLECTION_DIR));}
          finally {await copy.close();}
        `,
          ],
          {
            cwd: resolve(import.meta.dirname, '../../../../..'),
            stdio: 'ignore',
            env: { ...process.env, COPY_DIR: dirname(copy.blobs.root), COLLECTION_DIR: first.dir },
          }
        );
        const stopped = once(child, 'exit');
        try {
          const deadline = Date.now() + 15000;
          let waiting = false;
          while (Date.now() < deadline && child.exitCode === null) {
            const [row] = await sql`select pid from pg_stat_activity
              where datname=current_database() and wait_event_type='Lock' and query ilike '%insert into public.revoked_client_keys%'`;
            if (row) {
              waiting = true;
              break;
            }
            await delay(20);
          }
          expect(waiting).toBe(true);
        } finally {
          if (child.exitCode === null) child.kill('SIGKILL');
          await stopped;
        }
        expect(child.signalCode).toBe('SIGKILL');
      });
      expect(await fingerprint(sql)).toBe(before);
      await reconcile(copy, first);
      const firstResult = await fingerprint(sql);
      await reconcile(copy, first);
      expect(await fingerprint(sql)).toBe(firstResult);
      await reconcile(copy, later);
      expect(
        await sql`select d.content,w.displaced_row->>'content' as original,
        w.prior_returns->0->>'content' as previous from documents d join way_back_documents w on w.document_id=d.id
        where d.id=${edited}`
      ).toEqual([
        {
          content: 'Later archive version',
          original: 'Original',
          previous: 'Jasmine from archive',
        },
      ]);
      expect(
        await sql`select id from queue_jobs where name='document-embedding-backfill'`
      ).toHaveLength(6);
      expect((await compareWithCollection(copy, later)).differences).toEqual([]);
      const prior = await sql`select a->'source'->>'title' as title from way_back_documents,
        jsonb_array_elements(prior_returns) a where document_id=${changes.delivered} and a ? 'source' order by title`;
      expect(prior).toEqual([{ title: 'First' }, { title: 'Second' }]);
      const twice = await fingerprint(sql);
      await expect(reconcile(copy, first)).rejects.toThrow(/older/i);
      expect(await fingerprint(sql)).toBe(twice);
    });
  }, 60000);

  it('AC-1 rebuilds the corpus on an eight-table snapshot and reports unqueued search work', async () => {
    await withCopy(
      changes,
      async (copy) => {
        await pauseOldSystem(copy.databaseUrl);
        const result = await reconcile(copy, changes.first);
        expect(result.waitingForSearch).toBe(4);
        expect((await reconcile(copy, changes.first)).waitingForSearch).toBe(4);
        expect(
          await copy.sql`select document_id from passages where search_vector @@ websearch_to_tsquery('english','jasmine')`
        ).toEqual([{ document_id: changes.edited }]);
      },
      true
    );
  }, 60000);

  it('AC-4 compares all rows and bytes, naming each change without leaking the old or new link', async () => {
    await withCopy(changes, async (copy, otherFile) => {
      const { first, saved, withdrawn, oldLink, newLink, delivered } = changes;
      const { sql, databaseUrl, blobs } = copy;
      await pauseOldSystem(databaseUrl);
      await reconcile(copy, first);
      const before = await fingerprint(sql);
      const clean = await compareWithCollection(copy, first);
      expect(clean).toEqual({
        ok: true,
        counts: { content: 3, share: 2, asset: 2, 'client-key': 1 },
        differences: [],
      });
      expect(await fingerprint(sql)).toBe(before);
      const broken = async (kind: string, id: string) => {
        const result = await compareWithCollection(copy, first);
        expect(result.ok).toBe(false);
        expect(result.differences).toContainEqual(expect.objectContaining({ kind, id }));
        for (const link of [oldLink, newLink])
          expect(JSON.stringify(result).includes(link)).toBe(false);
        return result;
      };
      await reconcileTransaction(databaseUrl, async (tx) => {
        await tx`update documents set is_public=true,share_token=${oldLink} where id=${withdrawn}`;
      });
      expect((await broken('document', withdrawn)).counts.share).toBe(1);
      await reconcileTransaction(databaseUrl, async (tx) => {
        await tx`update documents set content='unexpected' where id=${saved}`;
        await tx`delete from document_assets where document_id=${delivered} and file_object_id=${otherFile}`;
      });
      const lost =
        await sql`delete from sources where document_id=${delivered} and title='First' returning id`;
      const altered =
        await sql`update sources set url='https://example.test/wrong' where document_id=${delivered} and title='Second' returning id`;
      const hash = sha256Hex(Buffer.from(figure));
      await writeFile(blobs.resolvePath(hash), 'changed figure');
      const [file] = await sql`select id from file_objects where content_hash=${hash}`;
      const result = await broken('document', saved);
      expect(result.differences).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'source', id: lost[0]?.id }),
          expect.objectContaining({ kind: 'source', id: altered[0]?.id }),
          expect.objectContaining({ kind: 'file', id: file?.id }),
          expect.objectContaining({ kind: 'document', id: withdrawn }),
        ])
      );
      expect(result.counts.asset).toBe(0);
      expect(result.differences.filter((d) => d.kind === 'file')).toHaveLength(2);
    });
  }, 60000);

  it('AC-2/3 protects an independent edit made after a successful return', async () => {
    await withCopy(changes, async (copy) => {
      await pauseOldSystem(copy.databaseUrl);
      await reconcile(copy, changes.first);
      await reconcileTransaction(copy.databaseUrl, async (tx) => {
        await tx`update documents set category='local change' where id=${changes.edited}`;
      });
      const before = await fingerprint(copy.sql);
      await expect(reconcile(copy, changes.later)).rejects.toThrow(changes.edited);
      expect(await fingerprint(copy.sql)).toBe(before);
    });
  }, 60000);

  it('AC-2 refuses a link collision without disclosing its value in the database error', async () => {
    await withCopy(changes, async (copy) => {
      await copy.sql`update documents set share_token=${changes.newLink},is_public=true where title='Untouched'`;
      await pauseOldSystem(copy.databaseUrl);
      const before = await fingerprint(copy.sql);
      const error = await reconcile(copy, changes.first).then(
        () => null,
        (failure: unknown) => failure
      );
      expect(error instanceof Error).toBe(true);
      expect(JSON.stringify(error).includes(changes.newLink)).toBe(false);
      expect(String(error).includes(changes.newLink)).toBe(false);
      expect(await fingerprint(copy.sql)).toBe(before);
    });
  }, 60000);

  it('AC-4 refuses changes to regenerated source fields even when the document still matches', async () => {
    await withCopy(changes, async (copy) => {
      await pauseOldSystem(copy.databaseUrl);
      await reconcile(copy, changes.first);
      await copy.sql`update sources set self_sourced=true,source_domain='other' where document_id=${changes.saved}`;
      const result = await compareWithCollection(copy, changes.first);
      expect(result.ok).toBe(false);
      expect(result.differences).toContainEqual(
        expect.objectContaining({ kind: 'source', documentId: changes.saved })
      );
    });
  }, 60000);
});
