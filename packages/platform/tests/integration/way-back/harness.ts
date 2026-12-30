import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { z } from 'zod';
import {
  assertExclusiveDoorSupport,
  createLocalArchive,
  type DoorClosureReceipt,
  DoorOwnershipError,
  readDoorBootDiagnostics,
  resolveExclusiveDoorOption,
  startDoor,
} from '../../../../archive/tests/harness/door-harness.ts';
import { holo } from '../../../../archive/tests/harness/holo-cli.ts';
import { BlobStore } from '../../../src/blob/store.ts';
import { sha256Hex } from '../../../src/blob/utils.ts';
import { createSql, type Sql } from '../../../src/db/client.ts';
import { writeDocumentCorpus } from '../../../src/etl/corpus-write.ts';
import {
  collectJournal,
  pauseArchive,
  resumeArchive,
  startJournal,
} from '../../../src/migrate/archive-journal.ts';
import {
  toArchiveDocument,
  toArchiveDocumentAsset,
  toArchiveFileObject,
  toArchivePassage,
  toArchiveSource,
} from '../../../src/migrate/transform.ts';
import {
  type OldSide,
  restoreOldSide,
  setServingSide,
} from '../../../src/migrate/way-back/old-side.ts';
import { finalizeWayBackRoot, resolveEvidenceDir, type TestOutcome } from './fixture-evidence.ts';
import { withDatabase } from './old-system/database.ts';

const archiveConfig = resolve(import.meta.dirname, '../../../../archive/wrangler.jsonc');

/** Connect just for this work: a copy needs a source nobody else is connected to. */
export async function using<T>(url: string, work: (sql: Sql) => Promise<T>): Promise<T> {
  const sql = createSql(url, { max: 1 });
  try {
    return await work(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

type SeedDocument = {
  title: string;
  content: string;
  shareToken?: string;
  micros?: number;
  writer?: 'mcp' | 'etl';
};

async function seedDocument(
  sql: Sql,
  { title, content, shareToken, micros = 0, writer = 'mcp' }: SeedDocument
) {
  // The MCP writer rounds at half a millisecond. ETL drops the fraction.
  const [doc] = await sql<{ id: string; ms: number }[]>`
    INSERT INTO documents (title, content, status, category, is_public, share_token, created_at)
    VALUES (${title}, ${content}, 'published', 'notes', ${Boolean(shareToken)},
      ${shareToken ?? null}, date_trunc('milliseconds', now() - interval '1 day')
        + ${micros} * interval '1 microsecond')
    RETURNING id::text, CASE WHEN ${writer === 'etl'} THEN floor(extract(epoch FROM created_at) * 1000)
      ELSE (extract(epoch FROM created_at) * 1000)::bigint END::float8 AS ms`;
  if (!doc) throw new Error('No document seeded');
  await writeDocumentCorpus(sql, { id: doc.id, title, content, created_at_ms: doc.ms });
  return doc.id;
}

/** What the old system held before the switch, written with its own code. */
export async function seedOldSystem(url: string, blobs: BlobStore, keptToken?: string) {
  return using(url, async (sql) => {
    const withdrawnToken = `mcp-${randomUUID()}`;
    const kept = await seedDocument(sql, {
      title: 'Kept',
      content: 'Nobody touched the walrus',
      shareToken: keptToken,
    });
    const updated = await seedDocument(sql, {
      title: 'Updated',
      content: 'A heron, first draft',
      micros: 500,
    });
    const imported = await seedDocument(sql, {
      title: 'Imported',
      content: 'An earlier starling',
      micros: 750,
      writer: 'etl',
    });
    const withdrawn = await seedDocument(sql, {
      title: 'Withdrawn',
      micros: 499,
      content: 'Public until the archive took the link down',
      shareToken: withdrawnToken,
    });
    const text = 'Herons stand still for a long time';
    const [webSource] = await sql<{ id: string }[]>`
      INSERT INTO sources (source_kind, document_id, title, url, normalized_text, content_hash)
      VALUES ('web', ${updated}, 'Heron field guide', 'https://example.test/heron', ${text},
        ${sha256Hex(Buffer.from(text))})
      RETURNING id::text`;
    const bytes = Buffer.from('the figure the old system already held');
    const blob = await blobs.put(bytes);
    const [file] = await sql<{ id: string }[]>`
      INSERT INTO file_objects (content_hash, mime_type, byte_size, storage_path, original_name)
      VALUES (${blob.sha256}, 'image/png', ${blob.byteLength}, ${blob.relativePath}, 'kept.png')
      RETURNING id::text`;
    if (!file || !webSource) throw new Error('No file or source seeded');
    await sql`INSERT INTO document_assets (document_id, file_object_id) VALUES (${kept}, ${file.id})`;
    return {
      kept,
      imported,
      updated,
      withdrawn,
      withdrawnToken,
      webSourceId: webSource.id,
      heldFile: { id: file.id, bytes, sha256: blob.sha256 },
    };
  });
}

/** Load the same rows into a local archive, as the forward move does, before any window opens. */
async function loadArchive(persistTo: string, url: string, blobs: BlobStore) {
  const proxy = await getPlatformProxy<{ DB: D1Database; FILES: R2Bucket }>({
    configPath: archiveConfig,
    remoteBindings: false,
    persist: { path: join(persistTo, 'v3') },
  });
  try {
    const { DB, FILES } = proxy.env;
    await using(url, async (sql) => {
      const read = (table: string) =>
        sql.unsafe<Record<string, unknown>[]>(`SELECT * FROM ${table}`);
      const load = async (table: string, rows: Record<string, unknown>[]) => {
        for (const row of rows) {
          const columns = Object.keys(row);
          await DB.prepare(
            `INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`
          )
            .bind(...Object.values(row))
            .run();
        }
      };
      await load('documents', (await read('documents')).map(toArchiveDocument));
      await load('sources', (await read('sources')).map(toArchiveSource));
      await load('passages', (await read('passages')).map(toArchivePassage));
      const files = [];
      for (const row of await read('file_objects')) {
        const hash = String(row.content_hash);
        const {
          blob_path: _,
          sha256,
          ...file
        } = toArchiveFileObject(row, {
          blob_path: 'unused',
          sha256: hash,
        });
        const r2_key = `files/${sha256}`;
        await FILES.put(r2_key, new Uint8Array(blobs.get(hash)));
        files.push({ ...file, r2_key });
      }
      await load('file_objects', files);
      await load('document_assets', (await read('document_assets')).map(toArchiveDocumentAsset));
    });
  } finally {
    await proxy.dispose();
  }
}

const Answer = z.object({ documentId: z.string(), shareToken: z.string().nullish() });

export type DoorTracker = {
  logs?: string;
  closureReceipt?: DoorClosureReceipt | null;
  teardownFailed: boolean;
  teardownError?: string | null;
  secrets: string[];
};

export type WayBackWorldOptions = {
  exclusiveDoor?: boolean;
  evidenceDir?: string;
  requireRetention?: boolean;
  getTestOutcome?: () => TestOutcome;
};

/** Preserves both the original work/boot failure and a subsequent teardown failure. */
export function combineWorkAndTeardownErrors(workError: unknown, teardownError: unknown): unknown {
  const workMsg = workError instanceof Error ? workError.message : String(workError);
  const tearMsg = teardownError instanceof Error ? teardownError.message : String(teardownError);
  return new AggregateError(
    [workError, teardownError],
    `work and teardown both failed: ${workMsg}; ${tearMsg}`
  );
}

/** Runs `work` and always executes `teardown`, preserving both errors if both throw. */
export async function runWithTrackedTeardown<T>(
  work: () => Promise<T>,
  teardown: () => Promise<void>
): Promise<T> {
  let workError: unknown;
  let hasWorkError = false;
  let result: T | undefined;
  try {
    result = await work();
  } catch (error) {
    workError = error;
    hasWorkError = true;
  }

  let teardownError: unknown;
  let hasTeardownError = false;
  try {
    await teardown();
  } catch (error) {
    teardownError = error;
    hasTeardownError = true;
  }

  if (hasWorkError && hasTeardownError) {
    throw combineWorkAndTeardownErrors(workError, teardownError);
  }
  if (hasWorkError) throw workError;
  if (hasTeardownError) throw teardownError;
  return result as T;
}

/** Starts a door while recording teardown state, receipt, and logs on boot failure (including clean stops). */
export async function startDoorTracked<T>(
  start: () => Promise<T>,
  tracker?: DoorTracker
): Promise<T> {
  try {
    return await start();
  } catch (error) {
    const diag = readDoorBootDiagnostics(error);
    if (tracker && diag) {
      if (diag.teardownFailed) {
        tracker.teardownFailed = true;
        tracker.teardownError = error instanceof Error ? error.message : String(error);
      }
      if (diag.receipt !== undefined) {
        tracker.closureReceipt = diag.receipt;
      }
      if (diag.doorLogs !== undefined) {
        tracker.logs = diag.doorLogs;
      }
    }
    throw error;
  }
}

export async function stopDoorTracked(
  door: Pick<Awaited<ReturnType<typeof startDoor>>, 'stop' | 'stopChecked' | 'logs'>,
  tracker?: DoorTracker
): Promise<void> {
  try {
    if (door.stopChecked) {
      const receipt = await door.stopChecked();
      if (tracker) tracker.closureReceipt = receipt;
    } else {
      await door.stop();
    }
  } catch (error) {
    if (tracker) {
      tracker.teardownFailed = true;
      tracker.teardownError = error instanceof Error ? error.message : String(error);
      if (error instanceof DoorOwnershipError && error.receipt !== undefined) {
        tracker.closureReceipt = error.receipt;
      }
    }
    throw error;
  } finally {
    if (tracker) tracker.logs = door.logs();
  }
}

async function closeCopyTracked(copy: OldSide, tracker: DoorTracker): Promise<void> {
  try {
    await copy.close();
    await dropDatabase(copy.databaseUrl);
  } catch (error) {
    tracker.teardownFailed = true;
    tracker.teardownError = error instanceof Error ? error.message : String(error);
    throw error;
  }
}

/** Every change goes through the archive's real door, or through `holo clients revoke`. */
async function changeArchive(
  persistTo: string,
  old: Awaited<ReturnType<typeof seedOldSystem>>,
  root: string,
  visit?: (window: ArchiveWindow) => Promise<void>,
  doorOptions?: { exclusiveDoor?: boolean; tracker?: DoorTracker }
) {
  const target = { persistTo };
  const clients = (...args: string[]) => {
    const result = holo(['clients', ...args, '--local'], target);
    if (result.status !== 0) throw new Error(`Client command ${args[0]} failed`);
    return result.stdout;
  };
  const issue = (name: string) => {
    const scopes = 'archive:read,archive:write,share:manage,research:operate';
    const key = /^secret: (.+)$/m.exec(clients('issue', name, '--scopes', scopes))?.[1];
    if (!key) throw new Error('No client key');
    return key;
  };
  const key = issue('editor');
  const revokedKey = issue('laptop');
  const laterKey = issue('tablet');
  doorOptions?.tracker?.secrets.push(key, revokedKey, laterKey);
  const { windowId } = await startJournal(target);
  if (!windowId) throw new Error('No journal window');
  const exclusive = resolveExclusiveDoorOption(doorOptions?.exclusiveDoor);
  const door = await startDoorTracked(
    () => startDoor({ ...target, ...(exclusive ? { exclusive: true } : {}) }),
    doorOptions?.tracker
  );
  const call = async (name: string, args: Record<string, unknown>) => {
    const res = await fetch(door.url, {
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
    const text = await res.text();
    const data = text.split('\n').find((line) => line.startsWith('data:'));
    const result = JSON.parse(data?.slice(5) ?? text).result;
    if (!res.ok || !result || result.isError) throw new Error(`Archive tool ${name} failed`);
    return Answer.parse(result.structuredContent);
  };
  const deliver = (title: string, sources: { title: string; url: string }[], figure: Buffer) =>
    call('research_deliver', {
      deliveryId: randomUUID(),
      localRunId: 'no run: made by a test',
      document: { title, content: `${title}: what the osprey survey found` },
      sources,
      figures: [
        { filename: 'chart.png', contentType: 'image/png', dataBase64: figure.toString('base64') },
      ],
    });
  return await runWithTrackedTeardown(
    async () => {
      const saved = await call('store_document', {
        title: 'Saved',
        content: 'A new kingfisher note',
      });
      const { shareToken } = await call('share_document', { documentId: saved.documentId });
      if (!shareToken) throw new Error('No share token');
      doorOptions?.tracker?.secrets.push(shareToken);
      await call('update_document', {
        documentId: old.updated,
        title: 'Updated on the archive',
        content: 'A cormorant, second draft',
      });
      await call('unshare_document', { documentId: old.withdrawn });
      const figure = Buffer.from('the figure delivered to the archive');
      const delivered = await deliver(
        'Delivered',
        [
          { title: 'Osprey count', url: 'https://example.test/osprey' },
          { title: 'Nest map', url: 'https://example.test/nests' },
        ],
        figure
      );
      const reused = await deliver('Delivered again', [], old.heldFile.bytes);
      clients('revoke', 'laptop');
      if (visit) {
        await visit({
          persistTo,
          windowId,
          door: door.url,
          key,
          revokedKey,
          saved: saved.documentId,
          savedToken: shareToken,
          delivered: delivered.documentId,
          figure,
          call,
        });
        return;
      }
      await pauseArchive(target);
      const first = join(root, 'first');
      await collectJournal(target, first);

      await resumeArchive(target);
      await call('update_document', { documentId: saved.documentId, content: 'A pelican instead' });
      const late = await call('store_document', {
        title: 'Late',
        content: 'Saved after the first',
      });
      clients('revoke', 'tablet');
      await pauseArchive(target);
      const second = join(root, 'second');
      await collectJournal(target, second);

      await resumeArchive(target);
      await call('update_document', { documentId: old.kept, title: 'Renamed on the archive' });
      await call('update_document', { documentId: old.imported, content: 'An imported tern' });
      await call('update_document', { documentId: old.withdrawn, content: 'The revised puffin' });
      await pauseArchive(target);
      const third = join(root, 'third');
      await collectJournal(target, third);
      return {
        first,
        second,
        third,
        saved: saved.documentId,
        savedToken: shareToken,
        delivered: delivered.documentId,
        reused: reused.documentId,
        late: late.documentId,
        figure,
        keys: { revokedKey, laterKey },
      };
    },
    () => stopDoorTracked(door, doorOptions?.tracker)
  );
}

export async function dropDatabase(url: string) {
  const admin = new URL(url);
  const name = admin.pathname.slice(1);
  admin.pathname = '/postgres';
  await using(admin.href, (sql) => sql`DROP DATABASE IF EXISTS ${sql(name)} WITH (FORCE)`);
}

type ArchiveWindow = {
  persistTo: string;
  windowId: string;
  door: string;
  key: string;
  revokedKey: string;
  saved: string;
  savedToken: string;
  delivered: string;
  figure: Buffer;
  call(name: string, args: Record<string, unknown>): Promise<z.infer<typeof Answer>>;
};

type Base = Awaited<ReturnType<typeof seedOldSystem>> & {
  /** The old system before the switch. Nothing may write to it. */
  url: string;
  blobs: string;
  root: string;
  /** A fresh copy of it, dropped after the work. */
  withCopy: <T>(work: (copy: OldSide, dir: string) => Promise<T>) => Promise<T>;
};

type World = Base & NonNullable<Awaited<ReturnType<typeof changeArchive>>>;
export type RollbackWorld = Base & ArchiveWindow;

export async function withWorld(
  work: (world: World) => Promise<void>,
  options: WayBackWorldOptions = {}
) {
  const exclusive = resolveExclusiveDoorOption(options.exclusiveDoor);
  if (exclusive) {
    assertExclusiveDoorSupport();
  }
  await withBase(
    async (base, persistTo, tracker) => {
      const changes = await changeArchive(persistTo, base, base.root, undefined, {
        exclusiveDoor: exclusive,
        tracker,
      });
      if (!changes) throw new Error('No collections');
      await work({ ...base, ...changes });
    },
    {
      evidenceDir: options.evidenceDir,
      requireRetention: options.requireRetention,
      getTestOutcome: options.getTestOutcome,
    }
  );
}

/** Keep the local door running. Every fresh copy names this open archive window. */
export async function withRollbackWorld(
  work: (world: RollbackWorld) => Promise<void>,
  options: WayBackWorldOptions = {}
) {
  const exclusive = resolveExclusiveDoorOption(options.exclusiveDoor);
  // When exclusive ownership is requested (F1 proof path or HOLO_DOOR_EXCLUSIVE=1),
  // fail closed before any DB, archive, pidfile, port probe, or spawn work.
  if (exclusive) {
    assertExclusiveDoorSupport();
  }
  await withBase(
    async (base, persistTo, tracker) => {
      await changeArchive(
        persistTo,
        base,
        base.root,
        async (window) => {
          await work({
            ...base,
            ...window,
            withCopy: (use) =>
              base.withCopy(async (copy, dir) => {
                await setServingSide(copy, 'archive', window.windowId);
                return use(copy, dir);
              }),
          });
        },
        { exclusiveDoor: exclusive, tracker }
      );
    },
    {
      evidenceDir: options.evidenceDir,
      requireRetention: options.requireRetention,
      getTestOutcome: options.getTestOutcome,
    }
  );
}

export type RehearsalWorld = Base & {
  persistTo: string;
  door: string;
  key: string;
  keptToken: string;
  stopDoor: () => Promise<void>;
};

/** A loaded archive with no window yet. The untouched link is safe to watch throughout. */
export async function withRehearsalWorld(
  work: (world: RehearsalWorld) => Promise<void>,
  {
    windowBeforeLoad = false,
    beforeLoad,
    exclusiveDoor,
    evidenceDir,
    requireRetention,
    getTestOutcome,
  }: {
    windowBeforeLoad?: boolean;
    beforeLoad?: (sql: Sql) => Promise<void>;
    exclusiveDoor?: boolean;
    evidenceDir?: string;
    requireRetention?: boolean;
    getTestOutcome?: () => TestOutcome;
  } = {}
) {
  const keptToken = `mcp-${randomUUID()}`;
  const exclusive = resolveExclusiveDoorOption(exclusiveDoor);
  if (exclusive) {
    assertExclusiveDoorSupport();
  }
  await withBase(
    async (base, persistTo, tracker) => {
      const operator = holo(
        ['clients', 'issue', 'operator', '--scopes', 'archive:read,archive:write', '--local'],
        { persistTo }
      );
      const key = /^secret: (.+)$/m.exec(operator.stdout)?.[1];
      if (operator.status || !key) throw new Error('Cannot issue pause probe key');
      tracker.secrets.push(key);
      const door = await startDoorTracked(
        () => startDoor({ persistTo, ...(exclusive ? { exclusive: true } : {}) }),
        tracker
      );
      await runWithTrackedTeardown(
        () => work({ ...base, persistTo, door: door.url, key, keptToken, stopDoor: door.stop }),
        () => stopDoorTracked(door, tracker)
      );
    },
    { keptToken, windowBeforeLoad, beforeLoad, evidenceDir, requireRetention, getTestOutcome }
  );
}

/**
 * Coordinates `withBase` work and teardown: preserves root and archive on door
 * or retention failure, always surfaces retention errors (even if door teardown
 * also failed), tracks suite task outcomes via `getTestOutcome` (recording
 * `'unknown'` rather than false pass when unavailable), and preserves root +
 * door.log on failed or unknown outcomes without an evidence directory.
 */
export async function runWayBackBaseLifecycle(params: {
  readonly fixtureId: string;
  readonly root: string;
  readonly evidenceDir?: string;
  readonly requireRetention?: boolean;
  readonly getTestOutcome?: () => TestOutcome;
  readonly tracker: DoorTracker;
  readonly disposeArchive: () => void;
  readonly work: () => Promise<void>;
}): Promise<void> {
  let workThrew = false;
  await runWithTrackedTeardown(
    async () => {
      try {
        await params.work();
      } catch (error) {
        workThrew = true;
        throw error;
      }
    },
    async () => {
      const testOutcome: TestOutcome = workThrew
        ? 'failed'
        : params.getTestOutcome
          ? params.getTestOutcome()
          : 'unknown';

      const teardown = finalizeWayBackRoot({
        fixtureId: params.fixtureId,
        sourceRoot: params.root,
        evidenceDir: resolveEvidenceDir(params.evidenceDir),
        requireRetention:
          params.requireRetention ?? process.env.HOLO_REQUIRE_FIXTURE_EVIDENCE === '1',
        testOutcome,
        doorLogs: params.tracker.logs,
        doorClosureReceipt: params.tracker.closureReceipt ?? null,
        teardownFailed: params.tracker.teardownFailed,
        teardownError: params.tracker.teardownError,
        extraSecrets: params.tracker.secrets,
      });

      const canDisposeArchive =
        !params.tracker.teardownFailed &&
        teardown.retentionError === null &&
        (teardown.rootDeleted || teardown.preservedForOutcome);

      if (canDisposeArchive) {
        params.disposeArchive();
      }

      if (teardown.retentionError !== null) {
        const rootStatus = teardown.rootDeleted
          ? `root already deleted at ${params.root}`
          : `root preserved at ${params.root}`;
        throw new Error(
          `way-back evidence retention failed (${rootStatus}): ${teardown.retentionError}`
        );
      }
      if (
        !teardown.rootDeleted &&
        !params.tracker.teardownFailed &&
        !teardown.preservedForOutcome &&
        teardown.preservedReason
      ) {
        throw new Error(
          `way-back evidence retention failed (root preserved at ${params.root}): ${teardown.preservedReason}`
        );
      }
    }
  );
}

async function withBase(
  work: (base: Base, persistTo: string, tracker: DoorTracker) => Promise<void>,
  {
    keptToken,
    windowBeforeLoad,
    beforeLoad,
    evidenceDir,
    requireRetention,
    getTestOutcome,
  }: {
    keptToken?: string;
    windowBeforeLoad?: boolean;
    beforeLoad?: (sql: Sql) => Promise<void>;
    evidenceDir?: string;
    requireRetention?: boolean;
    getTestOutcome?: () => TestOutcome;
  } = {}
) {
  if (process.env.DOOR_TARGET_URL) throw new Error('Only local archives are allowed');
  await withDatabase(async ({ url }) => {
    const root = mkdtempSync(join(tmpdir(), 'awb001-'));
    const fixtureId = randomUUID();
    const tracker: DoorTracker = {
      teardownFailed: false,
      teardownError: null,
      secrets: keptToken ? [keptToken] : [],
    };
    const archive = await createLocalArchive();
    await runWayBackBaseLifecycle({
      fixtureId,
      root,
      evidenceDir,
      requireRetention,
      getTestOutcome,
      tracker,
      disposeArchive: () => archive.dispose(),
      work: async () => {
        const blobs = new BlobStore(join(root, 'blobs'));
        const old = await seedOldSystem(url, blobs, keptToken);
        tracker.secrets.push(old.withdrawnToken);
        if (beforeLoad) await using(url, beforeLoad);
        if (windowBeforeLoad) await startJournal({ persistTo: archive.persistTo });
        await loadArchive(archive.persistTo, url, blobs);
        const withCopy: Base['withCopy'] = async (use) => {
          const dir = join(root, `copy-${randomUUID()}`);
          const copy = await restoreOldSide({ source: url, blobs: blobs.root, dir });
          return await runWithTrackedTeardown(
            () => use(copy, dir),
            () => closeCopyTracked(copy, tracker)
          );
        };
        await work({ ...old, url, blobs: blobs.root, root, withCopy }, archive.persistTo, tracker);
      },
    });
  });
}
