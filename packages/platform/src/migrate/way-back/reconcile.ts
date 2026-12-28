import { join } from 'node:path';
import type { Sql, TransactionSql } from '../../db/client.ts';
import { sha256Text, writeDocumentCorpus } from '../../etl/corpus-write.ts';
import { deterministicUuidV7 } from '../../etl/deterministic-uuidv7.ts';
import { enqueue } from '../../queue/priority.ts';
import { reconcileTransaction } from '../../way-back/old-system-pause.ts';
import { recordRevokedKeys, safeLabel } from '../../way-back/revoked-keys.ts';
import type { openCollection } from '../archive-journal.ts';
import { type BundleRow, DocumentRowSchema } from '../bundle.ts';
import { MIGRATE_EXIT, MigrateError, type SourceRow } from '../source.ts';
import { toArchiveDocument } from '../transform.ts';
import { type OldSide, requireOpenCopy } from './old-side.ts';

export type Collection = Awaited<ReturnType<typeof openCollection>>;
export type ClassCounts = Collection['manifest']['counts']['byClass'];
type ArchiveDocument = BundleRow<'documents'>;

/** Something the old side already held, left as it is. */
type Kept = { kind: 'source' | 'file'; id: string; heldAs: string };
type Conflict = { id: string; title: string };
export type ReconcileResult =
  | {
      ok: true;
      /** What this run changed on the old side. A repeated run changes nothing. */
      counts: ClassCounts;
      kept: Kept[];
      /** Returned documents that meaning search cannot find yet. */
      waitingForMeaningSearch: number;
      /** How many of those this run queued for embedding. */
      queued: number;
    }
  | { ok: false; conflicts: Conflict[]; message: string };

// The old system has no column for the writers, and its trigger owns updated_at.
const COMPARED = (Object.keys(DocumentRowSchema.shape) as (keyof ArchiveDocument)[]).filter(
  (column) => !['updated_at', 'writer_client_id', 'last_editor_client_id'].includes(column)
);
const SHARE_COLUMNS: string[] = ['is_public', 'share_token'];

/** The columns in which the old side's row is not the archive's document. */
export function documentDifferences(held: SourceRow, doc: ArchiveDocument): string[] {
  const row = toArchiveDocument(held);
  return COMPARED.filter((column) => row[column] !== doc[column]);
}

function digest(held: SourceRow) {
  const row = toArchiveDocument(held);
  return sha256Text(JSON.stringify(COMPARED.map((column) => row[column])));
}

/** The documents whose text or share state the window changed. */
export async function changedDocuments(collection: Collection) {
  const changed = { content: new Set<string>(), share: new Set<string>() };
  for await (const row of collection.rows('journal'))
    if (row.class === 'content' || row.class === 'share') changed[row.class].add(row.subjectId);
  return changed;
}

/** The hash writeDocumentCorpus gives the source of a document's own text. */
export function selfSourceHash(doc: ArchiveDocument) {
  return sha256Text(`${doc.id}\0${doc.content ?? ''}`);
}

/** A manual correction to documents need not have updated the search corpus. */
export async function currentDocumentSource(sql: Sql | TransactionSql, doc: ArchiveDocument) {
  const [source] = await sql<{ id: string }[]>`
    SELECT id::text FROM public.sources
    WHERE document_id = ${doc.id} AND source_kind = 'document'
      AND content_hash = ${selfSourceHash(doc)}
      AND url = ${`holocron://document/${doc.id}`}
      AND title IS NOT DISTINCT FROM ${doc.title}`;
  return source?.id;
}

// The archive timestamp lost the sub-millisecond digits. MCP rounds them in
// Postgres, while ETL floors them. Reuse the seed of the existing corpus so
// writeDocumentCorpus replaces the same passages and shrinks stale ordinals.
async function corpusMilliseconds(tx: TransactionSql, id: string) {
  const [time] = await tx<{ rounded: number; floored: number }[]>`
    SELECT (extract(epoch FROM created_at) * 1000)::bigint::float8 AS rounded,
      floor(extract(epoch FROM created_at) * 1000)::float8 AS floored
    FROM public.documents WHERE id = ${id}::uuid`;
  if (!time) throw new Error(`Missing creation time for document ${id}`);
  if (time.rounded === time.floored) return time.rounded;

  const roundedId = deterministicUuidV7(time.rounded, `source:${id}`);
  const flooredId = deterministicUuidV7(time.floored, `source:${id}`);
  const [existing] = await tx<{ id: string }[]>`
    SELECT id FROM public.sources WHERE document_id = ${id}
      AND id IN (${roundedId}::uuid, ${flooredId}::uuid)
    ORDER BY id = ${roundedId}::uuid DESC LIMIT 1`;
  return existing?.id === flooredId ? time.floored : time.rounded;
}

/** The archive's row for its own text. writeDocumentCorpus makes the old system's. */
export function isSelfSource(source: BundleRow<'sources'>) {
  return (
    source.source_kind === 'document' &&
    (source.self_sourced === 1 || source.url === `holocron://document/${source.document_id}`)
  );
}

async function readDocument(
  tx: TransactionSql,
  doc: ArchiveDocument,
  manifest: Collection['manifest']
) {
  const [held] = await tx<(SourceRow & { whole: string; edited_in_window: boolean })[]>`
    SELECT d.*, to_jsonb(d)::text AS whole,
      d.updated_at >= ${manifest.windowStartedAt}::timestamptz AS edited_in_window
    FROM public.documents d WHERE id = ${doc.id}::uuid`;
  const returned = await tx<{ window_id: string; through_seq: number; written_sha256: string }[]>`
    SELECT window_id::text, through_seq::float8, written_sha256
    FROM public.way_back_documents WHERE document_id = ${doc.id}::uuid
    ORDER BY through_seq DESC LIMIT 1`;
  const changed: string[] = held ? documentDifferences(held, doc) : COMPARED;
  const ours = held && returned[0]?.written_sha256 === digest(held);
  // Any row we recorded in this window and no longer recognize was edited since,
  // whatever the two clocks say.
  const edited =
    held?.edited_in_window || returned.some((row) => row.window_id === manifest.windowId);
  return {
    held,
    changed,
    conflict: Boolean(held && changed.length && edited && !ours),
    // Journal numbers never restart, so they order collections across windows too.
    older: changed.length > 0 && returned.some((row) => row.through_seq > manifest.throughSeq),
  };
}

async function findConflicts(tx: TransactionSql, handle: OldSide, collection: Collection) {
  const conflicts: Conflict[] = [];
  for await (const doc of collection.rows('documents')) {
    const { held, conflict, older } = await readDocument(tx, doc, collection.manifest);
    if (older)
      throw new MigrateError(
        `A later collection than this one is already back (document ${doc.id}). Use the later collection. Nothing was changed.`,
        MIGRATE_EXIT.refused
      );
    if (!conflict) continue;
    const tokens = [doc.share_token, held?.share_token].filter((t) => typeof t === 'string');
    const title = safeLabel(String(held?.title ?? '(untitled)'), handle.databaseUrl, tokens);
    conflicts.push({ id: doc.id, title });
  }
  return conflicts;
}

async function returnFiles(
  tx: TransactionSql,
  handle: OldSide,
  collection: Collection,
  kept: Kept[]
) {
  const heldAs = new Map<string, string>();
  for await (const file of collection.rows('file_objects')) {
    const blob = await handle.blobs.putFile(join(collection.dir, file.blob_path), {
      expectedSha256: file.sha256,
      expectedByteLength: file.byte_size ?? undefined,
    });
    await tx`
      INSERT INTO public.file_objects (id, legacy_convex_id, content_hash, mime_type, byte_size,
        storage_path, original_name, metadata_json, created_at)
      VALUES (${file.id}, ${file.legacy_convex_id}, ${file.content_hash}, ${file.mime_type},
        ${file.byte_size}, ${blob.relativePath}, ${file.original_name},
        ${file.metadata_json}::text::jsonb, ${file.created_at})
      ON CONFLICT (content_hash) DO NOTHING`;
    const [row] = await tx<{ id: string }[]>`
      SELECT id::text FROM public.file_objects WHERE content_hash = ${file.content_hash}`;
    if (!row) throw new Error(`File ${file.id} was not written`);
    heldAs.set(file.id, row.id);
    if (row.id !== file.id) kept.push({ kind: 'file', id: file.id, heldAs: row.id });
  }
  let attached = 0;
  for await (const asset of collection.rows('document_assets')) {
    const rows = await tx`
      INSERT INTO public.document_assets (document_id, file_object_id, created_at)
      VALUES (${asset.document_id}, ${heldAs.get(asset.file_object_id) ?? asset.file_object_id},
        ${asset.created_at})
      ON CONFLICT DO NOTHING RETURNING 1`;
    attached += rows.length;
  }
  return attached;
}

async function returnDocument(
  tx: TransactionSql,
  doc: ArchiveDocument,
  manifest: Collection['manifest'],
  textChanged: boolean
) {
  const { held, changed } = await readDocument(tx, doc, manifest);
  const wrote = changed.length > 0;
  if (wrote) {
    const { writer_client_id: _w, last_editor_client_id: _e, ...row } = doc;
    const { id, created_at, updated_at, ...values } = {
      ...row,
      is_public: doc.is_public === null ? null : doc.is_public === 1,
    };
    if (held) await tx`UPDATE public.documents SET ${tx(values)} WHERE id = ${id}::uuid`;
    else
      await tx`INSERT INTO public.documents
        ${tx({ ...values, id, created_at, updated_at: updated_at ?? created_at })}`;
  }
  const [now] = await tx<SourceRow[]>`SELECT * FROM public.documents WHERE id = ${doc.id}::uuid`;
  if (!now || documentDifferences(now, doc).length)
    throw new Error(`Document ${doc.id} did not read back as it was collected`);

  const { content: _content, ...archiveRow } = doc;
  await tx`
    INSERT INTO public.way_back_documents AS w
      (document_id, window_id, through_seq, archive_row, displaced_row, written_sha256)
    VALUES (${doc.id}, ${manifest.windowId}, ${manifest.throughSeq},
      ${JSON.stringify(archiveRow)}::text::jsonb, ${held?.whole ?? null}::text::jsonb,
      ${digest(now)})
    -- Preserve the first displaced row. Record the latest agreed digest even
    -- when the operator resolved a conflict by hand before this run.
    ON CONFLICT (document_id, window_id) DO UPDATE
    SET through_seq = EXCLUDED.through_seq, archive_row = EXCLUDED.archive_row,
      written_sha256 = EXCLUDED.written_sha256,
      returned_at = CASE WHEN ${wrote} THEN EXCLUDED.returned_at ELSE w.returned_at END
    WHERE w.through_seq < EXCLUDED.through_seq OR ${wrote}
      OR w.written_sha256 <> EXCLUDED.written_sha256`;

  if (
    !held ||
    changed.includes('title') ||
    changed.includes('content') ||
    (textChanged && !(await currentDocumentSource(tx, doc)))
  )
    await writeDocumentCorpus(tx as unknown as Sql, {
      id: doc.id,
      legacy_convex_id: doc.legacy_convex_id,
      title: doc.title,
      content: doc.content,
      created_at_ms: await corpusMilliseconds(tx, doc.id),
    });
  return {
    content: changed.some((column) => !SHARE_COLUMNS.includes(column)),
    // A new document that was never public has no share state to bring back.
    share: held ? changed.some((column) => SHARE_COLUMNS.includes(column)) : doc.is_public === 1,
  };
}

/** Sources are only added. One the old side holds keeps its title and text. */
async function returnSources(tx: TransactionSql, collection: Collection, kept: Kept[]) {
  for await (const source of collection.rows('sources')) {
    if (isSelfSource(source)) continue;
    const metadata = source.metadata_json === null ? null : JSON.parse(source.metadata_json);
    const row = {
      ...source,
      self_sourced: source.self_sourced === 1,
      metadata_json: metadata === null ? null : tx.json(metadata),
    };
    const added = await tx`
      INSERT INTO public.sources ${tx(row)} ON CONFLICT DO NOTHING RETURNING id`;
    if (added.length) continue;
    const [held] = await tx<{ id: string }[]>`
      SELECT id::text FROM public.sources
      WHERE id = ${source.id}::uuid OR content_hash = ${source.content_hash}
      ORDER BY id = ${source.id}::uuid DESC LIMIT 1`;
    if (held && held.id !== source.id)
      kept.push({ kind: 'source', id: source.id, heldAs: held.id });
  }
}

async function returnKeys(tx: TransactionSql, collection: Collection) {
  const count = async () => {
    const [row] = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM public.revoked_client_keys`;
    return row?.n ?? 0;
  };
  const before = await count();
  await recordRevokedKeys(tx, collection.rows('client_keys'));
  return (await count()) - before;
}

// After the commit, and from what the copy holds, so a run stopped between the
// two is made good by the next one.
async function queueMeaningSearch({ sql, databaseUrl }: OldSide, ids: Set<string>) {
  const waiting = await sql<{ documentId: string; sourceId: string; n: number }[]>`
    SELECT document_id AS "documentId", source_id::text AS "sourceId", count(*)::int AS n
    FROM public.passages
    WHERE document_id = ANY(${[...ids]}::text[]) AND embedding IS NULL AND text <> ''
    GROUP BY 1, 2`;
  const waitingForMeaningSearch = new Set(waiting.map((row) => row.documentId)).size;
  const [queue] = await sql`SELECT to_regclass('public.queue_jobs') IS NOT NULL AS present`;
  let queued = 0;
  if (queue?.present) {
    for (const { documentId, sourceId, n } of waiting) {
      const name = 'document-embedding-backfill';
      const [already] = await sql`
        SELECT 1 FROM public.queue_jobs WHERE name = ${name}
          AND status IN ('pending', 'leased') AND payload->>'sourceId' = ${sourceId}`;
      if (already) continue;
      await enqueue({
        name,
        lane: 'background',
        databaseUrl,
        payload: { documentId, sourceId, pendingEmbeddingCount: n },
        key: `${name}:${documentId}:${Date.now()}`,
      });
      queued++;
    }
  }
  return { waitingForMeaningSearch, queued };
}

/** Put a checked collection into a paused copy: every row in one transaction, or none. */
export async function reconcile(handle: OldSide, collection: Collection): Promise<ReconcileResult> {
  const state = await requireOpenCopy(handle);
  if (!state.paused)
    throw new MigrateError(
      'Old system is not paused. Pause it first. Nothing was changed.',
      MIGRATE_EXIT.refused
    );
  const kept: Kept[] = [];
  const changed = await changedDocuments(collection);
  const refused = new Error('Conflicting edits on the old system');
  let conflicts: Conflict[] = [];
  const outcome = await reconcileTransaction(handle.databaseUrl, async (tx) => {
    conflicts = await findConflicts(tx, handle, collection);
    // Roll back the temporary change to the pause record as well.
    if (conflicts.length) throw refused;
    // Bytes before the rows that name them. A run that stops here leaves only
    // content-addressed extras.
    const asset = await returnFiles(tx, handle, collection, kept);
    const counts: ClassCounts = { content: 0, asset, share: 0, 'client-key': 0 };
    for await (const doc of collection.rows('documents')) {
      const brought = await returnDocument(
        tx,
        doc,
        collection.manifest,
        changed.content.has(doc.id)
      );
      if (brought.content) counts.content++;
      if (brought.share) counts.share++;
    }
    await returnSources(tx, collection, kept);
    counts['client-key'] = await returnKeys(tx, collection);
    return { counts };
  }).catch((error) => {
    if (error === refused) return { conflicts };
    // Postgres puts row values, share tokens among them, in an error's detail.
    if (error?.name !== 'PostgresError') throw error;
    throw new MigrateError(
      `Nothing was changed. ${error.message}`,
      MIGRATE_EXIT.notDone,
      error.code
    );
  });
  if ('conflicts' in outcome) {
    const names = conflicts.map((doc) => `${doc.id} (${doc.title})`).join(', ');
    return {
      ok: false,
      conflicts,
      message: `Changed on the old system after the window started, and different on the archive: ${names}. Nothing was changed. To go on, save the old system's text of each one elsewhere, make the two sides agree, and run again.`,
    };
  }
  return {
    ok: true,
    counts: outcome.counts,
    kept,
    ...(await queueMeaningSearch(handle, changed.content)),
  };
}
