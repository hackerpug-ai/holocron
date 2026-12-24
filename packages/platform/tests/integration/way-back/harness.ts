import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { createLocalArchive, startDoor } from '../../../../archive/tests/harness/door-harness.ts';
import { d1Rows, holo } from '../../../../archive/tests/harness/holo-cli.ts';
import { BlobStore } from '../../../src/blob/store.ts';
import { createSql, type Sql } from '../../../src/db/client.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';
import { writeDocumentCorpus } from '../../../src/etl/corpus-write.ts';
import {
  collectJournal,
  openCollection,
  pauseArchive,
  resumeArchive,
  startJournal,
} from '../../../src/migrate/archive-journal.ts';
import { type OldSide, restoreOldSide } from '../../../src/migrate/way-back/old-side.ts';
import { localRows } from '../../../src/web/share-state.ts';

export async function withOldDatabase(
  work: (db: { url: string; root: string; sql: Sql }) => Promise<void>,
  migrationsDir?: string
) {
  if (process.env.PLATFORM_IT !== '1' || !process.env.DATABASE_URL)
    throw new Error('Set PLATFORM_IT=1 and DATABASE_URL for local PostgreSQL 18');
  const target = new URL(process.env.DATABASE_URL);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) || target.search)
    throw new Error('Only a local test server is allowed');
  const root = await mkdtemp(join(tmpdir(), 'awb-'));
  target.pathname = '/postgres';
  const admin = createSql(target.href);
  const name = `awb_${randomUUID().replaceAll('-', '')}`;
  try {
    await admin`create database ${admin(name)}`;
    target.pathname = `/${name}`;
    const sql = createSql(target.href);
    try {
      const result = await applyMigrations({ databaseUrl: target.href, migrationsDir });
      if (!result.ok) throw new Error(result.errors.join('\n'));
      await work({ url: target.href, root, sql });
    } finally {
      await sql.end({ timeout: 5 });
      await admin`drop database ${admin(name)} with (force)`;
    }
  } finally {
    await admin.end({ timeout: 5 });
    await rm(root, { recursive: true, force: true });
  }
}

export async function dropCopy(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const name = url.pathname.slice(1);
  if (
    !/^holocron_way_back_[a-f0-9]+$/.test(name) ||
    !['localhost', '127.0.0.1'].includes(url.hostname)
  )
    throw new Error('Refusing unexpected copy');
  url.pathname = '/postgres';
  const admin = createSql(url.href);
  try {
    await admin`drop database ${admin(name)} with (force)`;
  } finally {
    await admin.end({ timeout: 5 });
  }
}

export const figure = 'archive figure';
export const sharedBytes = 'existing figure';

// All journal events come from the named client's tools and operator CLI.
export async function collectWindow(root: string) {
  if (process.env.DOOR_TARGET_URL) throw new Error('Only local archives are allowed');
  const { persistTo, dispose } = await createLocalArchive();
  const target = { persistTo };
  const clients = (...args: string[]) => {
    const result = holo(['clients', ...args, '--local'], target);
    if (result.status !== 0) throw new Error('Local client command failed');
    return result.stdout;
  };
  try {
    const issue = clients(
      'issue',
      'editor',
      '--scopes',
      'archive:read,archive:write,share:manage,research:operate'
    );
    const key = /^secret: (.+)$/m.exec(issue)?.[1];
    if (!key) throw new Error('Missing editor key');
    clients('issue', 'retired', '--scopes', 'archive:read');
    const door = await startDoor(target);
    try {
      const call = async (name: string, args: Record<string, unknown>) => {
        const response = await fetch(door.url, {
          method: 'POST',
          headers: {
            connection: 'close',
            authorization: `Bearer ${key}`,
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name, arguments: args },
          }),
        });
        const body = await response.text();
        const frame = body.split('\n').find((line) => line.startsWith('data:'));
        const result = JSON.parse(frame?.slice(5) ?? body).result;
        if (!response.ok || !result || result.isError) throw new Error(`Local tool ${name} failed`);
        return z
          .object({ documentId: z.uuid(), shareToken: z.string().nullish() })
          .parse(result.structuredContent);
      };
      const { documentId: edited } = await call('store_document', {
        title: 'Edited',
        content: 'Original',
      });
      const { documentId: withdrawn } = await call('store_document', {
        title: 'Withdrawn',
        content: 'Formerly public',
      });
      const oldLink = (await call('share_document', { documentId: withdrawn })).shareToken;
      if (!oldLink) throw new Error('Missing original link');
      const initial = z
        .array(
          z.object({
            id: z.uuid(),
            created_at: z.string(),
            title: z.string(),
            content: z.string(),
            share_token: z.string().nullable(),
          })
        )
        .parse(d1Rows(persistTo, 'SELECT id,created_at,title,content,share_token FROM documents'));
      // Model a pre-window evidence:register-doc row on both sides. The
      // content-only edit below retitles this source through the real door.
      const registered = randomUUID();
      localRows(
        persistTo,
        `insert into sources
        (id,source_kind,document_id,content_hash,title,url,self_sourced,created_at)
        values ('${registered}','self_sourced','${edited}','holocron-internal-doc:${edited}',
         'Registered title','holocron://internal/doc/${edited}',0,'2026-01-01T00:00:00.000Z')`
      );
      await startJournal(target);
      const { documentId: saved } = await call('store_document', {
        title: 'Saved',
        content: 'Searchable marzipan',
      });
      const newLink = (await call('share_document', { documentId: saved })).shareToken;
      if (!newLink) throw new Error('Missing new link');
      await call('update_document', { documentId: edited, content: 'Jasmine from archive' });
      await call('unshare_document', { documentId: withdrawn });
      const { documentId: delivered } = await call('research_deliver', {
        deliveryId: 'awb-return',
        localRunId: 'awb-return',
        document: { title: 'Delivery', content: 'Returned report' },
        sources: [
          { title: 'First', url: 'https://example.test/first' },
          { title: 'Second', url: 'https://example.test/second' },
        ],
        figures: [figure, sharedBytes].map((bytes, i) => ({
          filename: `figure${i}.png`,
          contentType: 'image/png',
          dataBase64: btoa(bytes),
        })),
      });
      clients('revoke', 'retired');
      const collect = async (name: string) => {
        await pauseArchive(target);
        const path = join(root, name);
        await collectJournal(target, path);
        return openCollection(path);
      };
      const first = await collect('first');
      await resumeArchive(target);
      await call('update_document', { documentId: edited, content: 'Later archive version' });
      await call('update_document', { documentId: delivered, title: 'Retitled delivery' });
      const later = await collect('later');
      return {
        first,
        later,
        initial,
        edited,
        registered,
        withdrawn,
        oldLink,
        newLink,
        saved,
        delivered,
      };
    } finally {
      await door.stop();
    }
  } finally {
    dispose();
  }
}

export type WindowChanges = Awaited<ReturnType<typeof collectWindow>>;

export async function withCopy(
  changes: WindowChanges,
  work: (copy: OldSide, otherFile: string) => Promise<void>,
  snapshot = false
) {
  await withOldDatabase(async ({ url, root, sql }) => {
    for (const doc of changes.initial) {
      // The export drops fractional milliseconds. The old door instead
      // rounds the full Postgres timestamp for its deterministic corpus IDs.
      const micros = doc.id === changes.edited ? 600 : 500;
      const [stored] =
        await sql`insert into documents(id,title,content,is_public,share_token,created_at,updated_at)
       values(${doc.id},${doc.title},${doc.content},${!!doc.share_token},${doc.share_token},
         ${doc.created_at}::timestamptz + ${micros} * interval '1 microsecond',${doc.created_at})
       returning (extract(epoch from created_at) * 1000)::bigint as "createdAtMs"`;
      if (!stored) throw new Error('Failed to seed old document.');
      await writeDocumentCorpus(sql, { ...doc, created_at_ms: Number(stored.createdAtMs) });
    }
    await sql`insert into sources(id,source_kind,document_id,content_hash,title,url,created_at)
      values (${changes.registered},'self_sourced',${changes.edited},${`holocron-internal-doc:${changes.edited}`},
        'Registered title',${`holocron://internal/doc/${changes.edited}`},'2026-01-01T00:00:00Z')`;
    await sql`insert into documents(title,content) values ('Untouched','Keep me')`;
    const blobs = new BlobStore(join(root, 'bytes'));
    const existing = await blobs.put(Buffer.from(sharedBytes));
    const otherFile = randomUUID();
    await sql`insert into file_objects(id,content_hash,byte_size,original_name,mime_type)
          values(${otherFile},${existing.sha256},${existing.byteLength},'original.png','image/png')`;
    if (snapshot) {
      const tables =
        await sql`select tablename from pg_tables where schemaname='public' and tablename not in
        ('documents','passages','sources','file_objects','document_assets','citations','conversations','chat_messages')`;
      for (const { tablename } of tables)
        await sql`drop table if exists public.${sql(tablename)} cascade`;
    }
    await sql.end();
    const copy = await restoreOldSide({ source: url, dir: join(root, 'copy'), blobs: blobs.root });
    try {
      await work(copy, otherFile);
    } finally {
      await copy.close();
      await dropCopy(copy.databaseUrl);
    }
  });
}
