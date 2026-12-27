import { isDeepStrictEqual } from 'node:util';
import { sha256Hex } from '../../blob/utils.ts';
import { chunkDocument } from '../../inference/chunk.ts';
import { safeLabel } from '../../way-back/revoked-keys.ts';
import type { BundleRow } from '../bundle.ts';
import type { SourceRow } from '../source.ts';
import { toArchiveFileObject, toArchiveSource } from '../transform.ts';
import type { OldSide } from './old-side.ts';
import {
  type ClassCounts,
  type Collection,
  changedDocuments,
  currentDocumentSource,
  documentDifferences,
  isSelfSource,
} from './reconcile.ts';

type Difference = {
  kind: 'document' | 'source' | 'file';
  id: string;
  documentId: string;
  title: string;
  found: string;
};
type Named = { title: string; plainTitle: string | null; ownSourceId: string | undefined };

// A correct source hash alone cannot prove that earlier text has left search.
// Ignore the cleared ordinals left by writeDocumentCorpus and unrelated sources.
async function passageDifferences(
  sql: OldSide['sql'],
  doc: BundleRow<'documents'>,
  sourceId: string
) {
  const expected = chunkDocument(doc.content ?? '', { title: doc.title ?? 'Untitled' });
  const live = await sql<
    { id: string; source_id: string; document_id: string; ordinal: number; text: string }[]
  >`
    SELECT p.id, p.source_id, p.document_id, p.ordinal, p.text
    FROM public.passages p JOIN public.sources s ON s.id = p.source_id
    WHERE s.document_id = ${doc.id} AND s.source_kind = 'document'
      AND (s.id = ${sourceId}::uuid OR s.url = ${`holocron://document/${doc.id}`} OR s.self_sourced)
      AND (p.text <> '' OR p.embedding IS NOT NULL)
    ORDER BY p.ordinal, p.id`;
  const differences: { id: string; found: string }[] = [];
  const seen = new Set<number>();
  for (const row of live) {
    if (
      row.source_id !== sourceId ||
      row.document_id !== doc.id ||
      seen.has(row.ordinal) ||
      expected[row.ordinal]?.text !== row.text
    ) {
      differences.push({ id: row.source_id, found: `stale passage ${row.id}` });
    }
    if (row.source_id === sourceId && expected[row.ordinal]) seen.add(row.ordinal);
  }
  if (seen.size !== expected.length)
    differences.push({ id: sourceId, found: 'missing document passages' });
  return differences;
}

function sameMetadata(left: string | null, right: string | null) {
  return isDeepStrictEqual(JSON.parse(left ?? 'null'), JSON.parse(right ?? 'null'));
}

function sourceDifferences(held: SourceRow, source: BundleRow<'sources'>, docTitle: string | null) {
  const row = toArchiveSource(held);
  return (Object.keys(source) as (keyof typeof source)[]).filter((column) => {
    // A matching hash permits reuse of a local id. Still check the source and its document.
    if (column === 'id' && row.content_hash !== null && row.content_hash === source.content_hash)
      return false;
    // jsonb reorders keys.
    if (column === 'metadata_json') return !sameMetadata(row.metadata_json, source.metadata_json);
    // update_document on the archive gives every source its document's title. The
    // old side keeps the source's own, which is not a difference in the source.
    if (column === 'title' && source.title === docTitle) return false;
    return row[column] !== source[column];
  });
}

function fileDifference(held: SourceRow, file: BundleRow<'file_objects'>) {
  const row = toArchiveFileObject(held, file);
  if (row.byte_size !== file.byte_size && (row.byte_size !== null || row.id === file.id))
    return 'differs in byte_size';
  // A file reused by hash keeps its own name and metadata. For the archive's
  // own id compare all portable fields. Storage paths belong to each store.
  if (row.id !== file.id) return null;
  for (const field of ['legacy_convex_id', 'mime_type', 'original_name', 'created_at'] as const)
    if (row[field] !== file[field]) return `differs in ${field}`;
  return sameMetadata(row.metadata_json, file.metadata_json) ? null : 'differs in metadata_json';
}

/**
 * Read every document, source and file of the collection back from the old side.
 * Whether withdrawals and revocations are in force is verifyInForce's verdict, not
 * this one's: a missing revocation shows here only as a lower client-key count.
 */
export async function compareWithCollection(
  { sql, blobs, databaseUrl }: OldSide,
  collection: Collection
) {
  const counts: ClassCounts = { content: 0, asset: 0, share: 0, 'client-key': 0 };
  const differences: Difference[] = [];
  const docs = new Map<string, Named>();
  const report = (kind: Difference['kind'], id: string, documentId: string, found: string) =>
    differences.push({ kind, id, documentId, title: docs.get(documentId)?.title ?? '', found });

  const changed = await changedDocuments(collection);
  for await (const doc of collection.rows('documents')) {
    const ownSourceId = await currentDocumentSource(sql, doc);
    docs.set(doc.id, {
      title: safeLabel(doc.title ?? '(untitled)', databaseUrl, [doc.share_token ?? '']),
      plainTitle: doc.title,
      ownSourceId,
    });
    if (ownSourceId && changed.content.has(doc.id)) {
      for (const difference of await passageDifferences(sql, doc, ownSourceId))
        report('source', difference.id, doc.id, difference.found);
    }
    const [held] = await sql<
      SourceRow[]
    >`SELECT * FROM public.documents WHERE id = ${doc.id}::uuid`;
    // Name the columns only: their values can hold a share token.
    const columns = held ? documentDifferences(held, doc) : [];
    if (!held) report('document', doc.id, doc.id, 'missing');
    else if (columns.length) report('document', doc.id, doc.id, `differs in ${columns.join(', ')}`);
    else {
      if (changed.content.has(doc.id)) counts.content++;
      if (changed.share.has(doc.id)) counts.share++;
    }
  }

  for await (const source of collection.rows('sources')) {
    const documentId = source.document_id ?? '';
    const doc = docs.get(documentId);
    if (isSelfSource(source)) {
      if (doc?.ownSourceId) continue;
      // A share-only change can retain the original legacy source.
      if (!changed.content.has(documentId)) {
        const [legacy] = await sql`
          SELECT 1 FROM public.sources WHERE document_id = ${documentId} AND source_kind = 'document'
            AND id = ${source.id}::uuid AND url IS NOT DISTINCT FROM ${source.url}
            AND content_hash IS NOT DISTINCT FROM ${source.content_hash}`;
        if (legacy) continue;
      }
      report('source', source.id, documentId, 'missing: the source of its own text');
      continue;
    }
    const [held] = await sql<SourceRow[]>`
      SELECT * FROM public.sources
      WHERE id = ${source.id}::uuid OR content_hash = ${source.content_hash}
      ORDER BY id = ${source.id}::uuid DESC LIMIT 1`;
    if (!held) report('source', source.id, documentId, 'missing');
    else {
      const columns = sourceDifferences(held, source, doc?.plainTitle ?? null);
      if (columns.length)
        report('source', source.id, documentId, `differs in ${columns.join(', ')}`);
    }
  }

  const files = new Map<string, BundleRow<'file_objects'>>();
  for await (const file of collection.rows('file_objects')) files.set(file.id, file);
  for await (const asset of collection.rows('document_assets')) {
    const file = files.get(asset.file_object_id);
    if (!file) throw new Error(`File ${asset.file_object_id} is not in the collection`);
    // By hash: the old side may hold the same bytes under its own id.
    const [held] = await sql<SourceRow[]>`
      SELECT f.*, a.created_at AS attached_at FROM public.document_assets a
      JOIN public.file_objects f ON f.id::text = a.file_object_id
      WHERE a.document_id = ${asset.document_id} AND f.content_hash = ${file.sha256}`;
    let found = held ? fileDifference(held, file) : 'not attached to its document';
    if (
      !found &&
      held?.attached_at instanceof Date &&
      held.attached_at.toISOString() !== asset.created_at
    )
      found = 'differs in attachment time';
    if (!found && !blobs.exists(file.sha256)) found = 'its bytes are missing';
    if (!found && sha256Hex(blobs.get(file.sha256)) !== file.sha256)
      found = 'its bytes do not match its hash';
    if (found) report('file', file.id, asset.document_id, found);
    else counts.asset++;
  }

  for await (const key of collection.rows('client_keys')) {
    const [row] = await sql`
      SELECT 1 FROM public.revoked_client_keys WHERE key_hash = ${key.keyHash}`;
    if (row) counts['client-key']++;
  }
  return { counts, differences };
}
