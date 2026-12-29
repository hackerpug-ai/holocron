import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { cp, readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { z } from 'zod';
import { BlobStore } from '../../blob/store.ts';
import { createSql, type Sql } from '../../db/client.ts';
import { MIGRATIONS_DIR } from '../../db/migrate.ts';
import { prepareOldSystem, readOldSystemState } from '../../way-back/old-system-pause.ts';
import { type LocalCluster, startCluster } from '../local-cluster.ts';
import { readSnapshotManifest, snapshotPaths } from '../snapshot-layout.ts';
import { MIGRATE_EXIT, MigrateError, SNAPSHOT_DATABASE } from '../source.ts';

/** A writable copy of the old system. Only restoreOldSide makes one. */
export type OldSide = {
  databaseUrl: string;
  sql: Sql;
  blobs: BlobStore;
  close(): Promise<void>;
};
export type ServingSide = 'old-system' | 'archive';

const RECORD_FILE = 'old-side.json';
const COPY_NAME = /^holocron_way_back_[0-9a-f]{32}$/;
const openCopies = new WeakMap<OldSide, string>();
const recordSchema = z.strictObject({
  format: z.literal('holocron-old-side/v1'),
  database: z.string().regex(COPY_NAME),
  systemId: z.uuid(),
  // A restored snapshot has its own cluster, on a new port each time it starts.
  databaseUrl: z.string().nullable(),
});

function refuse(message: string): never {
  throw new MigrateError(message, MIGRATE_EXIT.refused);
}

// Never quote the address: it can hold a password.
function loopback(address: string) {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  )
    refuse('The old side must be a snapshot directory or a postgres:// database on this machine.');
  url.search = '';
  url.hash = '';
  return url;
}

function onDatabase(address: string, database: string) {
  const url = new URL(address);
  url.pathname = `/${database}`;
  return url.href;
}

/** Refuse, before connecting, any database whose name restoreOldSide did not give. */
export function assertCopyAddress(databaseUrl: string) {
  const url = loopback(databaseUrl);
  if (url.href !== databaseUrl || !COPY_NAME.test(url.pathname.slice(1)))
    refuse('This is not a copy restoreOldSide made. Nothing was opened for writing.');
}

async function withSql<T>(databaseUrl: string, work: (sql: Sql) => Promise<T>) {
  const sql = createSql(databaseUrl, { max: 1 });
  try {
    return await work(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Read the copy's state over a read-only connection, or name the tables it lacks. */
export async function readPreparedState(databaseUrl: string) {
  assertCopyAddress(databaseUrl);
  const url = new URL(databaseUrl);
  url.searchParams.set('default_transaction_read_only', 'on');
  const missing = await withSql(url.href, async (sql) => {
    // A TEMPLATE clone can inherit the control id and every table. The database
    // comment belongs to the newly created database alone.
    const [copy] = await sql`
      SELECT 1 FROM pg_database WHERE datname = current_database()
        AND shobj_description(oid, 'pg_database') = 'holocron-old-side/v1'`;
    if (!copy) refuse('This database is not a copy restoreOldSide made.');
    return sql<{ name: string }[]>`
      SELECT name FROM unnest(ARRAY['way_back_control','revoked_client_keys','way_back_state',
        'way_back_documents']) AS name WHERE to_regclass('public.' || name) IS NULL`;
  });
  if (missing.length)
    refuse(`Old system is not prepared. Missing: ${missing.map((row) => row.name).join(', ')}.`);
  return readOldSystemState(url.href);
}

/** Keep the URL, connection and file store together across both write entry points. */
export async function requireOpenCopy(handle: OldSide) {
  const expected = openCopies.get(handle);
  if (!expected) refuse('Open a restored copy before writing.');
  const state = await readPreparedState(handle.databaseUrl);
  if (state.systemId !== expected) refuse('The restored database has changed identity.');
  return state;
}

async function prepareCopy(databaseUrl: string, database: string) {
  await withSql(databaseUrl, async (sql) => {
    // A copy of a prepared database holds its source's id and pause. verifyInForce
    // tells doors apart by that id, so the copy needs a new one.
    await sql`DROP TABLE IF EXISTS public.way_back_control`;
  });
  await prepareOldSystem(databaseUrl);
  const fallback = await readFile(join(MIGRATIONS_DIR, '0055_way_back_fallback.sql'), 'utf8');
  await withSql(databaseUrl, async (sql) => {
    await sql.begin((tx) => tx.unsafe(fallback));
    // The guard reads tables a snapshot leaves behind, so there it fails every update.
    const [guard] = await sql`SELECT to_regclass('public.claims') IS NULL
      OR to_regclass('public.claim_evidence_bindings') IS NULL AS broken`;
    if (guard?.broken) {
      await sql`DROP TRIGGER IF EXISTS sources_evidence_frozen_guard ON public.sources`;
      process.stderr.write(
        'Dropped trigger sources_evidence_frozen_guard on the copy: the claims it reads are not in a snapshot.\n'
      );
    }
    await sql`COMMENT ON DATABASE ${sql(database)} IS 'holocron-old-side/v1'`;
  });
}

function openHandle(
  databaseUrl: string,
  dir: string,
  systemId: string,
  cluster?: LocalCluster
): OldSide {
  const sql = createSql(databaseUrl);
  const handle: OldSide = Object.freeze({
    databaseUrl,
    sql,
    blobs: Object.freeze(new BlobStore(join(dir, 'blobs'))),
    close: async () => {
      openCopies.delete(handle);
      try {
        await sql.end({ timeout: 5 });
      } finally {
        await cluster?.stop();
      }
    },
  });
  openCopies.set(handle, systemId);
  return handle;
}

/** The path with every link in its existing part resolved. */
function realPath(path: string): string {
  return existsSync(path) ? realpathSync(path) : join(realPath(dirname(path)), basename(path));
}

function contains(parent: string, path: string) {
  const inside = relative(realPath(parent), realPath(path));
  return inside !== '..' && !inside.startsWith(`..${sep}`) && !isAbsolute(inside);
}

// A copied symlink would still direct writes into the source tree.
function copyEntry(path: string) {
  if (lstatSync(path).isSymbolicLink()) refuse('A restore cannot copy symbolic links.');
  return true;
}

function checkSnapshot(source: string) {
  const paths = snapshotPaths(source);
  try {
    readSnapshotManifest(paths.root);
  } catch {
    refuse(`${paths.root} is not a snapshot directory.`);
  }
  if (existsSync(join(paths.pg, 'postmaster.pid')))
    refuse(`Postgres still runs on ${paths.pg}. Stop it first. Nothing was copied.`);
  return paths;
}

/**
 * Copy the old system into a new directory, prepared and not paused.
 * `source` is a snapshot directory or a loopback postgres:// URL, and is only read.
 */
export async function restoreOldSide(options: {
  source: string;
  /** Where the source keeps its file bytes. A snapshot's own by default. */
  blobs?: string;
  dir: string;
}): Promise<OldSide> {
  const address = /^[a-z][a-z\d+.-]*:/i.test(options.source) ? loopback(options.source) : null;
  const snapshot = address ? null : checkSnapshot(options.source);
  const blobs = options.blobs ?? snapshot?.blobs;
  if (!blobs || !lstatSync(blobs, { throwIfNoEntry: false })?.isDirectory())
    refuse('Name the directory that holds the old side’s files.');
  const dir = resolve(options.dir);
  if (existsSync(dir)) refuse(`${dir} already exists. Name a new directory.`);
  for (const read of [blobs, ...(snapshot ? [snapshot.root] : [])])
    if (contains(read, dir)) refuse(`${dir} is inside ${read}, which must not change.`);

  const database = `holocron_way_back_${randomUUID().replaceAll('-', '')}`;
  const server = address ? onDatabase(address.href, 'postgres') : null;
  let created = false;
  let cluster: LocalCluster | undefined;
  mkdirSync(dirname(dir), { recursive: true });
  mkdirSync(dir, { mode: 0o700 });
  try {
    await cp(blobs, join(dir, 'blobs'), { recursive: true, filter: copyEntry });
    if (snapshot) {
      const pg = join(dir, 'pg');
      const sockets = join(snapshot.pg, 'sockets');
      await cp(snapshot.pg, pg, {
        recursive: true,
        filter: (path) => path !== sockets && copyEntry(path),
      });
      chmodSync(pg, 0o700);
      cluster = await startCluster(pg);
      await withSql(
        cluster.url,
        (sql) => sql`ALTER DATABASE ${sql(SNAPSHOT_DATABASE)} RENAME TO ${sql(database)}`
      );
    } else if (address && server) {
      const template = decodeURIComponent(address.pathname.slice(1));
      await withSql(
        server,
        (sql) => sql`CREATE DATABASE ${sql(database)} TEMPLATE ${sql(template)}`
      ).catch((error) => {
        if (error?.code === '55006')
          refuse('Something is still connected to the source database. Close it and run again.');
        throw error;
      });
      created = true;
    }
    const databaseUrl = onDatabase(cluster?.url ?? address?.href ?? '', database);
    await prepareCopy(databaseUrl, database);
    const { systemId } = await readPreparedState(databaseUrl);
    const record = recordSchema.parse({
      format: 'holocron-old-side/v1',
      database,
      systemId,
      databaseUrl: snapshot ? null : databaseUrl,
    });
    // Publish only after the record is complete, so an interrupted restore stays closed.
    const recordPath = join(dir, RECORD_FILE);
    const temporaryRecord = `${recordPath}.tmp`;
    writeFileSync(temporaryRecord, `${JSON.stringify(record, null, 2)}\n`, {
      mode: 0o600,
      flag: 'wx',
    });
    renameSync(temporaryRecord, recordPath);
    return openHandle(databaseUrl, dir, record.systemId, cluster);
  } catch (error) {
    await cluster?.stop();
    if (server && created)
      await withSql(
        server,
        (sql) => sql`DROP DATABASE IF EXISTS ${sql(database)} WITH (FORCE)`
      ).catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

/** Open a copy restoreOldSide made in `dir`. */
export async function openOldSide(path: string): Promise<OldSide> {
  const dir = resolve(path);
  let record: z.infer<typeof recordSchema>;
  try {
    record = recordSchema.parse(JSON.parse(readFileSync(join(dir, RECORD_FILE), 'utf8')));
  } catch {
    return refuse('The directory holds no copy restoreOldSide made.');
  }
  if (record.databaseUrl !== null) {
    assertCopyAddress(record.databaseUrl);
    if (new URL(record.databaseUrl).pathname !== `/${record.database}`)
      refuse('The copy record names two different databases.');
  }
  for (const name of record.databaseUrl === null ? ['pg', 'blobs'] : ['blobs']) {
    if (!lstatSync(join(dir, name), { throwIfNoEntry: false })?.isDirectory())
      refuse('The restore directory is incomplete or linked.');
  }
  const cluster = record.databaseUrl === null ? await startCluster(join(dir, 'pg')) : undefined;
  try {
    const databaseUrl = record.databaseUrl ?? onDatabase(cluster?.url ?? '', record.database);
    assertCopyAddress(databaseUrl);
    const { systemId } = await readPreparedState(databaseUrl);
    if (systemId !== record.systemId)
      refuse('This database is not the copy restoreOldSide made here.');
    return openHandle(databaseUrl, dir, record.systemId, cluster);
  } catch (error) {
    await cluster?.stop();
    throw error;
  }
}

export async function readServingSide({ sql }: OldSide) {
  const [row] = await sql<{ side: ServingSide; windowId: string; changedAt: Date }[]>`
    SELECT side, window_id::text AS "windowId", changed_at AS "changedAt"
    FROM public.way_back_state WHERE id = 1`;
  return row
    ? { ...row, changedAt: row.changedAt.toISOString() }
    : { side: 'old-system' as const, windowId: null, changedAt: null };
}

export async function setServingSide(handle: OldSide, side: ServingSide, windowId: string) {
  await requireOpenCopy(handle);
  await handle.sql`
    INSERT INTO public.way_back_state (id, side, window_id) VALUES (1, ${side}, ${windowId})
    ON CONFLICT (id) DO UPDATE
    SET side = EXCLUDED.side, window_id = EXCLUDED.window_id, changed_at = now()`;
  return readServingSide(handle);
}
