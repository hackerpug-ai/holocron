import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  createReadStream,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { localRows, namedArchives, type ShareTarget } from '../web/share-state.ts';
import {
  DocumentAssetRowSchema,
  DocumentRowSchema,
  FileObjectRowSchema,
  SourceRowSchema,
} from './bundle.ts';
import { ARCHIVE_CONFIG_PATH, CfApiError, createCfApi, parseJsonc } from './load/cf-api.ts';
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
  const saves = new Set<string>();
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
    if (row.op === 'save') saves.add(row.subjectId);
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
  for await (const row of rows('sources')) {
    if (!row.document_id || !documents.has(row.document_id)) damaged('sources.jsonl');
    saves.delete(row.document_id);
  }
  if (saves.size) damaged('sources.jsonl');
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

type Archive = ReturnType<typeof archive>;

function writer(dir: string) {
  const hashes = new Map(parts.map((part) => [part, createHash('sha256')]));
  const counts = {
    journal: 0,
    documents: 0,
    sources: 0,
    document_assets: 0,
    file_objects: 0,
    client_keys: 0,
    deliveries: 0,
  };
  for (const part of parts) writeFileSync(join(dir, `${part}.jsonl`), '', { mode: 0o600 });
  function append<P extends Part>(part: P, row: Row<P>) {
    const bytes = Buffer.from(`${JSON.stringify(row)}\n`);
    appendFileSync(join(dir, `${part}.jsonl`), bytes);
    hashes.get(part)?.update(bytes);
    counts[part]++;
  }
  function finish() {
    return Array.from(hashes, ([part, hash]) => ({
      file: `${part}.jsonl`,
      rows: counts[part],
      sha256: hash.digest('hex'),
    }));
  }
  return { dir, append, counts, finish };
}

type Writer = ReturnType<typeof writer>;

// Only report identifiers, never payloads, R2 keys, operator paths or raw diagnostics.
function subject(id: string) {
  return /^[a-zA-Z0-9_-]{1,36}$/.test(id)
    ? id
    : `id starting ${id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 8)}…`;
}

type Missing = Set<string>;
const pageSize = 100;

// A timestamp can straddle the boundary because the Worker and D1 use different
// clocks. Subtract matches from the WHOLE journal, including earlier commits.
// Match the exact file or revoked key generation, not just the subject.
async function checkRecording(query: Query, started: string, missing: Missing) {
  const sql = `WITH changes(kind,id,file,hash,revoked) AS (
    SELECT 'content',id,'','','' FROM documents WHERE created_at>=?1
    UNION ALL SELECT 'asset',document_id,file_object_id,'','' FROM document_assets WHERE created_at>=?1
    UNION ALL SELECT 'client-key',clientId,'',key_hash,revoked_at FROM client_keys WHERE revoked_at>=?1
  ), absent AS (
    SELECT * FROM changes
    EXCEPT
    SELECT class,subject_id,
      iif(class='asset',json_extract(payload,'$.fileObjectId'),''),
      iif(class='client-key',json_extract(payload,'$.keyHash'),''),
      iif(class='client-key',json_extract(payload,'$.revokedAt'),'')
    FROM mutation_journal WHERE json_valid(payload) AND
      ((class='content' AND op='save') OR (class='asset' AND op='file') OR (class='client-key' AND op='revoke'))
  )
  SELECT kind,id,file FROM absent WHERE (kind,id,file)>(?2,?3,?4)
    ORDER BY kind,id,file LIMIT ?5`;
  let cursor = ['', '', ''];
  for (;;) {
    const rows = z
      .array(
        z.object({ kind: z.enum(['asset', 'content', 'client-key']), id: text, file: z.string() })
      )
      .parse(await query(sql, started, ...cursor, pageSize));
    for (const { kind, id, file } of rows) {
      missing.add(
        `missing ${kind}: ${subject(id)}${file ? ` ${subject(file)}` : ''} has no journal row`
      );
      cursor = [kind, id, file];
    }
    if (rows.length < pageSize) break;
  }
}

async function fetchBlob(db: Archive, key: string, path: string) {
  // Both paths use the pinned Wrangler. A missing object is a known gap,
  // while permission errors and unavailable storage must remain exit 4.
  const absent = 'The specified key does not exist.';
  if (db.api) {
    try {
      await db.api.r2Get(db.bucket, key, path);
    } catch (error) {
      if (
        error instanceof CfApiError &&
        error.code === 'CF_API_REQUEST' &&
        error.message.includes(absent)
      )
        return false;
      throw new Error('Archive R2 read failed');
    }
  } else {
    const cwd = dirname(ARCHIVE_CONFIG_PATH);
    const result = spawnSync(
      resolve(cwd, '../../node_modules/.bin/wrangler'),
      [
        'r2',
        'object',
        'get',
        `${db.bucket}/${key}`,
        '--local',
        '--persist-to',
        resolve(db.persistTo),
        '--file',
        path,
      ],
      {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
        timeout: 240_000,
      }
    );
    if (result.error || result.status !== 0) {
      if (`${result.stdout}${result.stderr}`.includes(absent)) return false;
      throw new Error('Local R2 read failed');
    }
  }
  chmodSync(path, 0o600);
  return true;
}

async function collectAsset(
  db: Archive,
  output: Writer,
  row: Extract<JournalEntry, { class: 'asset' }>,
  seen: Set<string>,
  missing: Missing
) {
  const { fileObjectId, sha256, byteSize } = row.payload;
  const problem = `missing asset: ${subject(row.subjectId)} file ${subject(fileObjectId)}`;
  const [record] = await db.query(
    `SELECT f.*, a.created_at AS attachedAt FROM document_assets a
    JOIN file_objects f ON f.id=a.file_object_id WHERE a.document_id=?1 AND a.file_object_id=?2`,
    row.subjectId,
    fileObjectId
  );
  const { attachedAt, ...fields } = z.record(z.string(), z.unknown()).parse(record ?? {});
  const asset = DocumentAssetRowSchema.safeParse({
    document_id: row.subjectId,
    file_object_id: fileObjectId,
    created_at: attachedAt,
  });
  const file = FileObjectRowSchema.safeParse({ ...fields, blob_path: `blobs/${sha256}`, sha256 });
  if (
    !asset.success ||
    !file.success ||
    !matchesFile(file.data, row.payload) ||
    !file.data.r2_key
  ) {
    missing.add(`${problem} (attachment, file metadata or R2 key)`);
    return;
  }
  output.append('document_assets', asset.data);
  if (seen.has(fileObjectId)) return;
  const path = join(output.dir, file.data.blob_path);
  if (
    !(await fetchBlob(db, file.data.r2_key, path)) ||
    !(await validBlob(path, sha256, byteSize))
  ) {
    missing.add(`${problem} (missing bytes or wrong size or SHA-256)`);
    return;
  }
  seen.add(fileObjectId);
  output.append('file_objects', file.data);
}

type DocumentChanges = { kinds: Set<JournalEntry['class']>; saved: boolean };
const documentColumns = Object.keys(DocumentRowSchema.shape).join(',');
async function collectDocument(
  query: Query,
  output: Writer,
  id: string,
  { kinds, saved }: DocumentChanges,
  missing: Missing
) {
  const [record] = await query(`SELECT ${documentColumns} FROM documents WHERE id=?1`, id);
  const doc = DocumentRowSchema.safeParse(record);
  if (!doc.success) {
    for (const kind of kinds) missing.add(`missing ${kind}: document ${subject(id)}`);
    return;
  }
  output.append('documents', doc.data);
  // A source can itself contain large normalized text. Advance on the
  // (document_id,rowid) index without buffering all sources for this document.
  let cursor: number | null = null;
  for (;;) {
    const [source] = await query(
      `SELECT s.*,s.rowid AS position,
      EXISTS(SELECT 1 FROM sources n WHERE n.document_id=?1 AND n.rowid>s.rowid) AS more
      FROM sources s WHERE document_id=?1 AND (?2 IS NULL OR s.rowid>?2) ORDER BY s.rowid LIMIT 1`,
      id,
      cursor
    );
    if (!source) {
      // Both store_document and research_deliver create at least one source
      // atomically. An older imported document may legitimately have none.
      if (saved || cursor !== null)
        missing.add(`missing content: source of document ${subject(id)}`);
      break;
    }
    const { position, more, ...fields } = z.record(z.string(), z.unknown()).parse(source);
    const parsed = SourceRowSchema.safeParse(fields);
    if (!parsed.success) missing.add(`missing content: source of document ${subject(id)}`);
    else output.append('sources', parsed.data);
    if (!more) break;
    const next = z.int().parse(position);
    if (cursor !== null && next <= cursor) throw new Error('Source cursor did not advance');
    cursor = next;
  }

  // A committed staging attempt is durable evidence of a delivery even if
  // its bookkeeping row has disappeared.
  const deliveries = await query(
    `SELECT deliveryId,documentId,deliveredAt FROM fulcrum_deliveries
    WHERE documentId=?1 AND status='delivered'
    UNION ALL SELECT a.deliveryId,a.documentId,NULL FROM delivery_staging_attempts a
      WHERE a.documentId=?1 AND a.state='committed' AND NOT EXISTS (
        SELECT 1 FROM fulcrum_deliveries d WHERE d.deliveryId=a.deliveryId
          AND d.documentId=a.documentId AND d.status='delivered')
    ORDER BY deliveryId`,
    id
  );
  for (const delivery of deliveries) {
    const parsed = schemas.deliveries.safeParse(delivery);
    if (!parsed.success) missing.add(`missing content: delivery of document ${subject(id)}`);
    else output.append('deliveries', parsed.data);
  }
}

const journalRow = event.extend({ class: z.string(), op: z.string(), payload: z.string() });
function parseEntry(raw: z.infer<typeof journalRow>) {
  try {
    return journal.parse({ ...raw, payload: JSON.parse(raw.payload) });
  } catch {
    return null;
  }
}

async function collectWindow(
  db: Archive,
  output: Writer,
  start: number,
  state: ArchiveStatus,
  missing: Missing
) {
  const documents = new Map<string, DocumentChanges>();
  const files = new Set<string>();
  let cursor = start;
  while (cursor < state.lastSeq) {
    const page = z.array(journalRow).parse(
      await db.query(
        `SELECT seq,class,op,subject_id AS subjectId,
      payload,recorded_at AS recordedAt FROM mutation_journal
      WHERE seq>?1 AND seq<=?2 ORDER BY seq LIMIT ?3`,
        cursor,
        state.lastSeq,
        pageSize
      )
    );
    if (!page.length) break;
    for (const raw of page) {
      if (raw.seq <= cursor) throw new Error('Journal cursor did not advance');
      if (raw.seq !== cursor + 1)
        missing.add(`missing journal: seq ${cursor + 1} through ${raw.seq - 1}`);
      cursor = raw.seq;
      const row = parseEntry(raw);
      if (!row) {
        const kind = Object.hasOwn(state.counts, raw.class) ? raw.class : 'journal';
        missing.add(`missing ${kind}: ${subject(raw.subjectId)} invalid entry at seq ${raw.seq}`);
        continue;
      }
      output.append('journal', row);
      if (row.class === 'client-key') {
        // Reissuing the name can replace the digest on the current client.
        output.append('client_keys', { clientId: row.subjectId, ...row.payload });
        continue;
      }
      const changes = documents.get(row.subjectId) ?? {
        kinds: new Set<JournalEntry['class']>(),
        saved: false,
      };
      changes.kinds.add(row.class);
      if (row.op === 'save') changes.saved = true;
      documents.set(row.subjectId, changes);
      if (row.class === 'asset') await collectAsset(db, output, row, files, missing);
    }
  }
  if (cursor !== state.lastSeq)
    missing.add(`missing journal: seq ${cursor + 1} through ${state.lastSeq}`);
  if (output.counts.journal !== state.rowCount)
    missing.add(`missing journal: expected ${state.rowCount} rows, read ${output.counts.journal}`);
  for (const [id, changes] of documents)
    await collectDocument(db.query, output, id, changes, missing);
}

function requireNew(path: string) {
  if (lstatSync(path, { throwIfNoEntry: false }))
    throw new ArchiveError('Use --out with a new directory');
}

export async function collectJournal(
  target: ShareTarget,
  outDir: string
): Promise<CollectionManifest> {
  const db = archive(target);
  const state = await status(db.query);
  const { windowId, windowStartedAt, startSeq, pausedAt } = state;
  if (!windowId || !windowStartedAt || startSeq === null)
    throw new ArchiveError('JOURNAL_NOT_STARTED');
  if (!pausedAt) throw new ArchiveError('ARCHIVE_NOT_PAUSED');
  const out = resolve(outDir);
  requireNew(out);
  mkdirSync(dirname(out), { recursive: true, mode: 0o700 });
  const temp = mkdtempSync(join(dirname(out), '.way-back-'));
  try {
    mkdirSync(join(temp, 'blobs'), { mode: 0o700 });
    const output = writer(temp);
    const missing: Missing = new Set();
    await checkRecording(db.query, windowStartedAt, missing);
    await collectWindow(db, output, startSeq, state, missing);
    if (missing.size) throw new ArchiveError([...missing].join('\n'), MIGRATE_EXIT.notDone);
    const manifest: CollectionManifest = {
      format: 'holocron-way-back/v1',
      target,
      windowId,
      windowStartedAt,
      startSeq,
      throughSeq: state.lastSeq,
      pausedAt,
      collectedAt: new Date().toISOString(),
      counts: { byClass: state.counts, ...output.counts },
      parts: output.finish(),
      notReconciled: { fulcrum_deliveries: output.counts.deliveries },
    };
    writeFileSync(join(temp, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, {
      mode: 0o600,
    });
    await openCollection(temp);
    const end = await status(db.query);
    if (JSON.stringify(end) !== JSON.stringify(state))
      throw new ArchiveError('ARCHIVE_CHANGED: check the window and pause again');
    requireNew(out);
    renameSync(temp, out);
    return manifest;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
