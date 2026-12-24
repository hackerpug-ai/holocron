import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { localRows, namedArchives, type ShareTarget } from '../web/share-state.ts';
import {
  DocumentAssetRowSchema,
  DocumentRowSchema,
  FileObjectRowSchema,
  SourceRowSchema,
} from './bundle.ts';
import { ARCHIVE_CONFIG_PATH, createCfApi, parseJsonc } from './load/cf-api.ts';
import { MIGRATE_EXIT } from './source.ts';

export class ArchiveError extends Error {
  constructor(
    message: string,
    readonly exitCode: number = MIGRATE_EXIT.refused
  ) {
    super(message);
  }
}

type Param = string | number | null;
type Query = (sql: string, ...params: Param[]) => Promise<unknown[]>;

// Wrangler d1 execute takes SQL text only. Encode strings as UTF-8 hex so even
// persisted identifiers cannot introduce SQL syntax or statement separators.
function localStatement(sql: string, params: Param[]) {
  return sql.replace(/\?(\d+)/g, (_, index) => {
    const value = params[Number(index) - 1];
    if (value === null) return 'NULL';
    if (typeof value === 'string') return `CAST(X'${Buffer.from(value).toString('hex')}' AS TEXT)`;
    if (!Number.isSafeInteger(value)) throw new Error('Invalid query parameter');
    return String(value);
  });
}

function archive(target: ShareTarget) {
  const config = parseJsonc(readFileSync(ARCHIVE_CONFIG_PATH, 'utf8'));
  const [bucket] = z.array(z.object({ bucket_name: z.string().min(1) })).parse(config.r2_buckets);
  if (!bucket) throw new Error('Missing R2 configuration');
  if ('persistTo' in target && !('env' in target) && target.persistTo.trim()) {
    const query: Query = async (sql, ...params) =>
      localRows(target.persistTo, localStatement(sql, params));
    return { query, bucket: bucket.bucket_name, persistTo: target.persistTo };
  }
  const named = namedArchives().find(
    (entry) => 'env' in target && !('persistTo' in target) && entry.label === target.env
  );
  if (!named || named.bucketName === bucket.bucket_name)
    throw new ArchiveError('Unknown or refused archive');
  const api = createCfApi({ accountId: named.accountId });
  const query: Query = (sql, ...params) => api.rows(named.databaseId, sql, params);
  return { query, bucket: named.bucketName, api };
}

const count = z.int().nonnegative();
const timestamp = z.iso.datetime();
const statusRow = z.object({
  windowId: z.uuid().nullable(),
  windowStartedAt: timestamp.nullable(),
  startSeq: count.nullable(),
  pausedAt: timestamp.nullable(),
  lastSeq: count,
  rowCount: count,
  content: count,
  asset: count,
  share: count,
  'client-key': count,
});

// One statement sees a consistent boundary. AUTOINCREMENT remembers even a
// lost final row, which max(seq) alone would silently omit.
const endSeq = "coalesce((SELECT seq FROM sqlite_sequence WHERE name='mutation_journal'),0)";
const now = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
async function status(query: Query) {
  const [row] = await query(`SELECT c.window_id AS windowId, c.window_started_at AS windowStartedAt,
    c.window_start_seq AS startSeq, c.paused_at AS pausedAt, ${endSeq} AS lastSeq,
    count(j.seq) AS rowCount,
    count(*) FILTER (WHERE j.class='content') AS content,
    count(*) FILTER (WHERE j.class='asset') AS asset,
    count(*) FILTER (WHERE j.class='share') AS share,
    count(*) FILTER (WHERE j.class='client-key') AS "client-key"
    FROM (SELECT 1) LEFT JOIN archive_control c ON c.id=1
    LEFT JOIN mutation_journal j ON j.seq > c.window_start_seq`);
  const { content, asset, share, 'client-key': keys, ...state } = statusRow.parse(row);
  return { ...state, counts: { content, asset, share, 'client-key': keys } };
}

export type ArchiveStatus = Awaited<ReturnType<typeof status>>;

export async function readArchiveStatus(target: ShareTarget) {
  return status(archive(target).query);
}

export async function pauseArchive(target: ShareTarget) {
  const { query } = archive(target);
  await query(`INSERT INTO archive_control(id,paused_at) VALUES(1,${now})
    ON CONFLICT(id) DO UPDATE SET paused_at=excluded.paused_at WHERE paused_at IS NULL`);
  return status(query);
}

export async function resumeArchive(target: ShareTarget) {
  const { query } = archive(target);
  await query('UPDATE archive_control SET paused_at=NULL WHERE id=1 AND paused_at IS NOT NULL');
  return status(query);
}

export async function startJournal(target: ShareTarget, options: { replace?: string } = {}) {
  const { query } = archive(target);
  const id = randomUUID();
  const replace = options.replace ?? null;
  // Gate the replacement and read the end in the same write. A competing
  // start, pause or append cannot slip between admission and the new boundary.
  await query(
    `INSERT INTO archive_control(id,window_id,window_started_at,window_start_seq)
    SELECT 1,?1,${now},${endSeq} WHERE ?2 IS NULL OR EXISTS
      (SELECT 1 FROM archive_control WHERE id=1 AND window_id=?2)
    ON CONFLICT(id) DO UPDATE SET window_id=excluded.window_id,
      window_started_at=excluded.window_started_at, window_start_seq=excluded.window_start_seq
    WHERE paused_at IS NULL AND (window_id IS NULL OR
      (window_id=?2 AND window_start_seq <> excluded.window_start_seq))`,
    id,
    replace
  );
  const state = await status(query);
  if (state.pausedAt) throw new ArchiveError('ARCHIVE_PAUSED');
  if (!state.windowId) throw new ArchiveError('JOURNAL_NOT_STARTED');
  if (
    state.windowId !== id &&
    (state.startSeq !== state.lastSeq || (replace && replace !== state.windowId))
  ) {
    throw new ArchiveError(
      `JOURNAL_WINDOW_OPEN ${state.windowId} (${state.rowCount} rows). Use --replace with the current window id.`
    );
  }
  return state;
}

const text = z.string().min(1);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const revoke = z.strictObject({ name: text, keyHash: digest, revokedAt: timestamp });
const figure = z.strictObject({ fileObjectId: text, sha256: digest, byteSize: count });
const event = z.strictObject({ seq: count, subjectId: text, recordedAt: timestamp });
const journal = z.union([
  event.extend({
    class: z.literal('content'),
    op: z.enum(['save', 'update']),
    payload: z.strictObject({ revision: count }),
  }),
  event.extend({ class: z.literal('asset'), op: z.literal('file'), payload: figure }),
  event.extend({ class: z.literal('client-key'), op: z.literal('revoke'), payload: revoke }),
  event.extend({
    class: z.literal('share'),
    op: z.literal('share'),
    payload: z.strictObject({ shareToken: text }),
  }),
  // A private legacy document can go from NULL to 0 without ever having a link.
  event.extend({
    class: z.literal('share'),
    op: z.literal('withdraw'),
    payload: z.strictObject({ shareToken: text.nullable() }),
  }),
]);
export type JournalEntry = z.infer<typeof journal>;

const schemas = {
  journal,
  documents: DocumentRowSchema,
  sources: SourceRowSchema,
  document_assets: DocumentAssetRowSchema,
  file_objects: FileObjectRowSchema,
  client_keys: revoke.extend({ clientId: text }),
  deliveries: z.strictObject({ deliveryId: text, documentId: text, deliveredAt: timestamp }),
};
type Part = keyof typeof schemas;
type Row<P extends Part> = z.infer<(typeof schemas)[P]>;
const parts = Object.keys(schemas) as Part[];
const manifestSchema = z.strictObject({
  format: z.literal('holocron-way-back/v1'),
  target: z.union([z.strictObject({ env: text }), z.strictObject({ persistTo: text })]),
  windowId: z.uuid(),
  windowStartedAt: timestamp,
  startSeq: count,
  throughSeq: count,
  pausedAt: timestamp,
  collectedAt: timestamp,
  counts: z.strictObject({
    byClass: z.strictObject({ content: count, asset: count, share: count, 'client-key': count }),
    journal: count,
    documents: count,
    sources: count,
    document_assets: count,
    file_objects: count,
    client_keys: count,
    deliveries: count,
  }),
  parts: z.array(z.strictObject({ file: text, rows: count, sha256: digest })).length(parts.length),
  notReconciled: z.strictObject({ fulcrum_deliveries: count }),
});
export type CollectionManifest = z.infer<typeof manifestSchema>;

function damaged(file: string): never {
  throw new ArchiveError(`Invalid collection part ${file}`, MIGRATE_EXIT.notDone);
}

function readManifest(dir: string) {
  try {
    const file = join(dir, 'manifest.json');
    if (
      !lstatSync(dir).isDirectory() ||
      !lstatSync(file).isFile() ||
      !lstatSync(join(dir, 'blobs')).isDirectory()
    )
      damaged('manifest.json');
    const manifest = manifestSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
    const { counts, throughSeq, startSeq, notReconciled } = manifest;
    if (
      throughSeq - startSeq !== counts.journal ||
      notReconciled.fulcrum_deliveries !== counts.deliveries
    )
      damaged('manifest.json');
    archive(manifest.target); // Resolve the allowlist without contacting either archive.
    return manifest;
  } catch {
    return damaged('manifest.json');
  }
}

async function validBlob(path: string, sha256: string, size: number) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size !== size) return false;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex') === sha256;
}

// Hash original bytes, including line endings. Keep only the unfinished line
// between chunks, even for collections with many multi-megabyte documents.
async function* readPart<P extends Part>(
  dir: string,
  manifest: CollectionManifest,
  part: P
): AsyncGenerator<Row<P>> {
  const name = `${part}.jsonl`;
  const path = join(dir, name);
  const entry = manifest.parts.find((item) => item.file === name);
  if (!entry || entry.rows !== manifest.counts[part]) damaged(name);
  try {
    if (!lstatSync(path).isFile()) damaged(name);
    const hash = createHash('sha256');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let tail = '';
    let n = 0;
    for await (const chunk of createReadStream(path)) {
      hash.update(chunk);
      const lines = (tail + decoder.decode(chunk, { stream: true })).split('\n');
      tail = lines.pop() ?? '';
      for (const line of lines) {
        n++;
        yield schemas[part].parse(JSON.parse(line)) as Row<P>;
      }
    }
    if (tail || decoder.decode() || n !== entry.rows || hash.digest('hex') !== entry.sha256)
      damaged(name);
  } catch {
    damaged(name);
  }
}

const assetId = (documentId: string, fileId: string) => JSON.stringify([documentId, fileId]);

function matchesFile(file: Row<'file_objects'>, expected: z.infer<typeof figure>) {
  return (
    file.id === expected.fileObjectId &&
    file.content_hash === expected.sha256 &&
    file.sha256 === expected.sha256 &&
    file.blob_path === `blobs/${expected.sha256}` &&
    file.byte_size === expected.byteSize &&
    !!file.r2_key
  );
}

/** Checks every part before handing the runner a streaming, typed reader. */
export async function openCollection(dir: string) {
  const manifest = readManifest(dir);
  const rows = <P extends Part>(part: P) => readPart(dir, manifest, part);
  const documents = new Set<string>();
  const assets = new Set<string>();
  const files = new Map<string, z.infer<typeof figure>>();
  const keys = createHash('sha256');
  const counts = { content: 0, share: 0, asset: 0, 'client-key': 0 };
  let seq = manifest.startSeq;
  for await (const row of rows('journal')) {
    if (row.seq !== ++seq) damaged('journal.jsonl');
    counts[row.class]++;
    if (row.class === 'client-key') {
      keys.update(JSON.stringify({ ...row.payload, clientId: row.subjectId }));
      continue;
    }
    documents.add(row.subjectId);
    if (row.class === 'asset') {
      const { fileObjectId, sha256, byteSize } = row.payload;
      const previous = files.get(fileObjectId);
      if (previous && (previous.sha256 !== sha256 || previous.byteSize !== byteSize))
        damaged('journal.jsonl');
      files.set(fileObjectId, row.payload);
      assets.add(assetId(row.subjectId, fileObjectId));
    }
  }
  for (const kind of Object.keys(counts) as (keyof typeof counts)[]) {
    if (counts[kind] !== manifest.counts.byClass[kind]) damaged('journal.jsonl');
  }
  const actualKeys = createHash('sha256');
  for await (const key of rows('client_keys')) actualKeys.update(JSON.stringify(key));
  if (actualKeys.digest('hex') !== keys.digest('hex')) damaged('client_keys.jsonl');
  for await (const row of rows('sources'))
    if (!row.document_id || !documents.has(row.document_id)) damaged('sources.jsonl');
  for await (const row of rows('deliveries'))
    if (!documents.has(row.documentId)) damaged('deliveries.jsonl');
  for await (const row of rows('documents'))
    if (!documents.delete(row.id)) damaged('documents.jsonl');
  if (documents.size) damaged('documents.jsonl');
  for await (const row of rows('document_assets')) {
    if (!assets.delete(assetId(row.document_id, row.file_object_id)))
      damaged('document_assets.jsonl');
  }
  if (assets.size || manifest.counts.document_assets !== counts.asset)
    damaged('document_assets.jsonl');
  for await (const file of rows('file_objects')) {
    const expected = files.get(file.id);
    if (!expected || !matchesFile(file, expected)) damaged('file_objects.jsonl');
    if (!(await validBlob(join(dir, file.blob_path), file.sha256, expected.byteSize)))
      damaged('file_objects.jsonl (blobs)');
    files.delete(file.id);
  }
  if (files.size) damaged('file_objects.jsonl');
  return { dir, manifest, rows };
}
