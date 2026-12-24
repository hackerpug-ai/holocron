import { randomUUID } from 'node:crypto';
import { chmod, cp, lstat, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import postgres from 'postgres';
import { z } from 'zod';
import { BlobStore } from '../../blob/store.ts';
import { createSql, type Sql } from '../../db/client.ts';
import { MIGRATIONS_DIR } from '../../db/migrate.ts';
import { prepareOldSystem } from '../../way-back/old-system-pause.ts';
import { type LocalCluster, startCluster } from '../local-cluster.ts';
import { snapshotPaths } from '../snapshot-layout.ts';
import { SNAPSHOT_DATABASE } from '../source.ts';

const record = z.strictObject({
  databaseUrl: z.string(),
  systemId: z.uuid(),
  privateCluster: z.boolean(),
});
type Copy = z.infer<typeof record>;
export type OldSide = Readonly<{
  sql: Sql;
  blobs: BlobStore;
  databaseUrl: string;
  close(): Promise<void>;
}>;
const handles = new WeakMap<OldSide, string>();

function localAddress(value: string) {
  const refused = new Error(
    'Use a loopback Postgres address without connection overrides or a stopped snapshot.'
  );
  let url: URL;
  try {
    url = new URL(value);
    decodeURIComponent(url.password);
    decodeURIComponent(url.username);
  } catch {
    throw refused;
  }
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.search ||
    url.hash ||
    !/^\/[a-zA-Z0-9_-]{1,63}$/.test(url.pathname)
  )
    throw refused;
  // Pin the actual endpoint, including across subsequent opens.
  url.hostname = '127.0.0.1';
  if (!url.port) url.port = '5432';
  return url;
}

function copyAddress(value: string) {
  const url = localAddress(value);
  if (!/^\/holocron_way_back_[a-f0-9]{32}$/.test(url.pathname))
    throw new Error('Not a restored old-system copy.');
  return url;
}

// Check the database's own identity with a read-only session before handing
// out a writable pool. A prefix or a copied JSON file alone proves nothing.
async function checkCopy(databaseUrl: string, systemId: string) {
  const sql = postgres(copyAddress(databaseUrl).href, {
    max: 1,
    prepare: false,
    connection: { default_transaction_read_only: true },
  });
  try {
    const [row] = await sql`
      SELECT shobj_description(oid,'pg_database') AS marker FROM pg_database
      WHERE datname = current_database()`;
    if (row?.marker !== `holocron-way-back/${systemId}`)
      throw new Error('Not a restored old-system copy.');
    const missing = await sql`
      SELECT name FROM unnest(ARRAY['way_back_control','revoked_client_keys','way_back_state','way_back_documents']) name
      WHERE to_regclass('public.' || name) IS NULL`;
    if (missing.length)
      throw new Error(
        `Old-system copy not prepared. Missing ${missing.map((r) => r.name).join(', ')}.`
      );
    const [identity] = await sql`select system_id from public.way_back_control where id=1`;
    if (identity?.system_id !== systemId) throw new Error('Old-system copy identity changed.');
  } finally {
    await sql.end();
  }
}

export async function assertOldSide(handle: OldSide) {
  const systemId = handles.get(handle);
  if (!systemId) throw new Error('Open a restored old-system copy first.');
  await checkCopy(handle.databaseUrl, systemId);
}

async function handleFor(dir: string, copy: Copy, cluster?: LocalCluster) {
  const { databaseUrl, systemId } = copy;
  await checkCopy(databaseUrl, systemId);
  const blobs = new BlobStore(join(dir, 'blobs'));
  const sql = createSql(databaseUrl);
  const handle: OldSide = Object.freeze({
    sql,
    blobs,
    databaseUrl,
    async close() {
      if (!handles.delete(handle)) return;
      try {
        await sql.end({ timeout: 5 });
      } finally {
        await cluster?.stop();
      }
    },
  });
  handles.set(handle, systemId);
  return handle;
}

async function privatePath(path: string, directory: boolean) {
  const info = await lstat(path);
  if (
    !(directory ? info.isDirectory() : info.isFile()) ||
    info.mode & 0o077 ||
    info.uid !== process.getuid?.()
  )
    throw new Error('Use the private directory created by restoreOldSide.');
}

export async function openOldSide(dir: string): Promise<OldSide> {
  let copy: Copy;
  try {
    const file = join(dir, 'old-side.json');
    await privatePath(dir, true);
    await privatePath(file, false);
    await privatePath(join(dir, 'blobs'), true);
    copy = record.parse(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    throw new Error('Expected a private restored old-system copy.');
  }
  const url = copyAddress(copy.databaseUrl);
  let cluster: LocalCluster | undefined;
  try {
    if (copy.privateCluster) {
      const pg = join(dir, 'pg');
      await privatePath(pg, true);
      await lstat(join(pg, 'PG_VERSION'));
      cluster = await startCluster(pg);
      url.port = String(cluster.port);
    }
    return await handleFor(dir, { ...copy, databaseUrl: url.href }, cluster);
  } catch (error) {
    await cluster?.stop();
    throw error;
  }
}

async function prepareCopy(databaseUrl: string) {
  const sql = createSql(databaseUrl);
  try {
    // TEMPLATE inherits the source's pause and door identity. Preserve its
    // revocations, but let 0053 mint a new control row on this copy alone.
    await sql`drop table if exists public.way_back_control`;
    const state = await prepareOldSystem(databaseUrl);
    if (!state.systemId || state.paused) throw new Error('Could not prepare old-system copy.');
    const fallback = await readFile(join(MIGRATIONS_DIR, '0054_way_back_fallback.sql'), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(fallback);
    });
    return z.uuid().parse(state.systemId);
  } finally {
    await sql.end();
  }
}

async function cloneDatabase(source: URL, privateCluster: boolean): Promise<Copy> {
  const template = source.pathname.slice(1);
  if (['postgres', 'template0', 'template1'].includes(template))
    throw new Error('Choose an application database.');
  const name = `holocron_way_back_${randomUUID().replaceAll('-', '')}`;
  const databaseUrl = new URL(`/${name}`, source).href;
  const admin = createSql(new URL('/postgres', source).href, { max: 1 });
  try {
    await admin`create database ${admin(name)} template ${admin(template)}`;
    try {
      const systemId = await prepareCopy(databaseUrl);
      // COMMENT takes a literal. Both components are generated here and the
      // identity read back from 0053 has been checked as a UUID.
      await admin.unsafe(`COMMENT ON DATABASE "${name}" IS 'holocron-way-back/${systemId}'`);
      return { databaseUrl, systemId, privateCluster };
    } catch (error) {
      await admin`drop database ${admin(name)}`;
      throw error;
    }
  } finally {
    await admin.end();
  }
}

async function copyTree(from: string, to: string) {
  await cp(from, to, {
    recursive: true,
    filter: async (path) => {
      const info = await lstat(path);
      if (!info.isDirectory() && !info.isFile())
        throw new Error('The copy requires ordinary files and directories.');
      return true;
    },
  });
}

export async function restoreOldSide({
  source,
  blobs,
  dir,
}: {
  source: string;
  blobs?: string;
  dir: string;
}): Promise<OldSide> {
  const address = source.includes('://') ? localAddress(source) : null;
  const snapshot = address ? null : snapshotPaths(source);
  const bytes = blobs ?? snapshot?.blobs;
  if (!bytes || !(await lstat(bytes)).isDirectory())
    throw new Error('Give the old system file directory.');
  const dest = join(await realpath(dirname(resolve(dir))), basename(resolve(dir)));
  for (const from of [bytes, ...(snapshot ? [snapshot.root] : [])]) {
    const root = await realpath(from);
    if (dest === root || dest.startsWith(root + sep))
      throw new Error('Keep the copy outside the source.');
  }
  await mkdir(dest, { mode: 0o700 });
  let cluster: LocalCluster | undefined;
  let copy: Copy | undefined;
  try {
    await copyTree(bytes, join(dest, 'blobs'));
    await chmod(join(dest, 'blobs'), 0o700);
    if (snapshot) {
      // Start only a private duplicate. Even PostgreSQL startup writes WAL
      // and control files, so the original snapshot must remain stopped.
      await lstat(join(snapshot.pg, 'PG_VERSION'));
      if (await lstat(join(snapshot.pg, 'postmaster.pid')).catch(() => null))
        throw new Error('Stop the snapshot before copying it.');
      await copyTree(snapshot.pg, join(dest, 'pg'));
      cluster = await startCluster(join(dest, 'pg'));
    }
    const template = address ?? new URL(`/${SNAPSHOT_DATABASE}`, cluster?.url);
    copy = await cloneDatabase(template, !!cluster);
    await writeFile(join(dest, 'old-side.json'), JSON.stringify(copy), { flag: 'wx', mode: 0o600 });
    return await handleFor(dest, copy, cluster);
  } catch (error) {
    await cluster?.stop();
    if (!copy) await rm(dest, { recursive: true, force: true });
    throw error;
  }
}

type Side = 'old-system' | 'archive';
export async function readServingSide(handle: OldSide): Promise<Side> {
  await assertOldSide(handle);
  const [row] = await handle.sql<
    { side: Side }[]
  >`select side from public.way_back_state where id=1`;
  return row?.side ?? 'old-system';
}

export async function setServingSide(handle: OldSide, side: Side, windowId: string) {
  await assertOldSide(handle);
  await handle.sql`insert into public.way_back_state(id,side,window_id) values (1,${side},${windowId})
    on conflict (id) do update set side=excluded.side,window_id=excluded.window_id,changed_at=now()
    where (way_back_state.side,way_back_state.window_id) is distinct from (excluded.side,excluded.window_id)`;
}
