import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import postgres from 'postgres';
import { z } from 'zod';
import { type Sql, type TransactionSql, toSqlJsonValue } from '../../db/client.ts';
import { sha256Text, writeDocumentCorpus } from '../../etl/corpus-write.ts';
import { deterministicUuidV7 } from '../../etl/deterministic-uuidv7.ts';
import { enqueue } from '../../queue/priority.ts';
import { readOldSystemState, reconcileTransaction } from '../../way-back/old-system-pause.ts';
import { recordRevokedKeys } from '../../way-back/revoked-keys.ts';
import { openCollection } from '../archive-journal.ts';
import type { BundleRow } from '../bundle.ts';
import { toArchiveDocument } from '../transform.ts';
import { assertOldSide, type OldSide } from './old-side.ts';

export type Collection = Awaited<ReturnType<typeof openCollection>>;
type Document = BundleRow<'documents'>;
type Job = { documentId: string; sourceId: string; pendingEmbeddingCount: number };

export async function checkedCollection(input: Collection) {
  const collection = await openCollection(input.dir);
  if (!isDeepStrictEqual(collection.manifest, input.manifest))
    throw new Error('Collection changed. Open it again.');
  // The archive represents ids as text. Only return old-system UUIDs in
  // diagnostics and never let the driver echo a malformed value.
  for (const part of ['documents', 'sources', 'file_objects'] as const) {
    for await (const row of collection.rows(part)) {
      if (!z.uuid().safeParse(row.id).success) throw new Error(`Invalid id in ${part}.`);
    }
  }
  return collection;
}

// Postgres errors carry DETAIL and bind values, including link tokens on
// unique violations. Only the SQLSTATE and a safe explanation may escape.
export function databaseRefusal(error: unknown, documentId?: string): never {
  if (error instanceof postgres.PostgresError) {
    if (documentId && error.code === 'P0001' && error.message.startsWith('SOURCE_EVIDENCE_FROZEN:'))
      throw new Error(
        `An admitted claim prevents changing source evidence for document ${documentId}.`
      );
    if (error.constraint_name === 'documents_share_token_live_unique')
      throw new Error(
        'A share link already belongs to another document. Resolve the collision and run again.'
      );
    throw new Error(`Old-system database operation failed (SQLSTATE ${error.code}).`);
  }
  throw error;
}

export function documentValues(doc: Document) {
  const { updated_at, writer_client_id, last_editor_client_id, ...values } = doc;
  return { ...values, is_public: doc.is_public === null ? null : doc.is_public === 1 };
}

export function archiveRow(doc: Document) {
  const { content, ...metadata } = doc;
  return metadata;
}

export function corpusSource(source: BundleRow<'sources'>) {
  return (
    source.source_kind === 'document' &&
    (source.self_sourced === 1 || source.url === `holocron://document/${source.document_id}`)
  );
}

export function corpusIdentity(doc: Document, createdAtMs: number) {
  return {
    id: deterministicUuidV7(createdAtMs, `source:${doc.id}`),
    legacy: doc.legacy_convex_id,
    hash: sha256Text(`${doc.id}\0${doc.content ?? ''}`),
  };
}

// A writer holds the pause row throughout. Check every document before
// changing the first one, retaining only ids between the two streaming passes.
async function plan(tx: TransactionSql, collection: Collection) {
  const { windowId, windowStartedAt, throughSeq } = collection.manifest;
  const [newer] =
    await tx`select 1 from way_back_documents where window_id=${windowId} and through_seq>${throughSeq} limit 1`;
  if (newer)
    throw new Error('This collection is older than a return already recorded for the window.');
  const conflicts: string[] = [];
  const changed = new Set<string>();
  for await (const doc of collection.rows('documents')) {
    const [old] = await tx`
      select d.*, d.updated_at > ${windowStartedAt} as recent,
        w.written_digest=encode(sha256(convert_to(to_jsonb(d)::text,'UTF8')),'hex') as ours,
        w.archive_row=${JSON.stringify(archiveRow(doc))}::text::jsonb as same_archive
      from documents d left join way_back_documents w on w.document_id=d.id and w.window_id=${windowId}
      where d.id=${doc.id} for update of d`;
    const matches =
      old && isDeepStrictEqual(documentValues(toArchiveDocument(old)), documentValues(doc));
    if (old?.recent && !matches && !old.ours) conflicts.push(doc.id);
    else if (!matches || !old?.ours || !old.same_archive) changed.add(doc.id);
  }
  if (conflicts.length)
    throw new Error(
      `Conflicting old-system documents: ${conflicts.join(', ')}. Save the old text elsewhere, make both versions agree and run again.`
    );
  return changed;
}

async function returnDocument(tx: TransactionSql, doc: Document, collection: Collection) {
  const { windowId, throughSeq } = collection.manifest;
  const { id, created_at, ...values } = documentValues(doc);
  // Export truncates to milliseconds. Keep the original instant whenever
  // the export agrees, then use the old door's rounded seed for every ID.
  const [before] = await tx`select to_jsonb(d)::text as original,
    date_trunc('milliseconds',d.created_at)=${created_at}::timestamptz as same_instant
    from documents d where id=${id}`;
  const seed = tx`(extract(epoch from created_at) * 1000)::bigint as "createdAtMs"`;
  const [written] = before
    ? await tx`update documents set ${tx(before.same_instant ? values : { ...values, created_at })} where id=${id} returning ${seed}`
    : await tx`insert into documents ${tx({ id, ...values, created_at, updated_at: doc.updated_at ?? created_at })} returning ${seed}`;
  if (!written) throw new Error(`Could not return document ${id}.`);
  const createdAtMs = Number(written.createdAtMs);
  // Keep the exact Postgres row (including microseconds and generated fields).
  // The trigger owns updated_at. The archive's timestamp lives in archive_row.
  await tx`insert into way_back_documents as history
      (document_id,window_id,through_seq,archive_row,displaced_row,written_digest)
    select id,${windowId},${throughSeq},${JSON.stringify(archiveRow(doc))}::text::jsonb,
      ${before?.original ?? null}::text::jsonb,encode(sha256(convert_to(to_jsonb(d)::text,'UTF8')),'hex')
    from documents d where id=${id}
    on conflict (document_id,window_id) do update set
      through_seq=excluded.through_seq, archive_row=excluded.archive_row,
      prior_returns=jsonb_build_array(excluded.displaced_row) || history.prior_returns,
      written_digest=excluded.written_digest,returned_at=now()`;

  const identity = corpusIdentity(doc, createdAtMs);
  const existing = await tx`select id,document_id,source_kind,url,content_hash,title from sources
    where id=${identity.id} or content_hash=${identity.hash} for update`;
  if (existing.some((row) => row.document_id !== id || row.source_kind !== 'document'))
    throw new Error(`Existing source conflicts with document ${id}.`);
  // A share change needs no corpus update. Even a no-op SQL update would
  // trigger the immutability guard on evidence cited by an admitted claim.
  if (
    existing.some(
      (row) =>
        row.url === `holocron://document/${id}` &&
        row.content_hash === identity.hash &&
        row.title === doc.title
    )
  )
    return;
  // The corpus writer can replace this source, invalidate an embedding or
  // clear a stale passage. Keep those rows whole, including generated fields,
  // without moving vectors or passage text out of Postgres.
  await tx`with previous as (
      select * from sources where id=${identity.id} or content_hash=${identity.hash}
      order by (id=${identity.id}) desc limit 1 for update
    )
    update way_back_documents set prior_returns=prior_returns || jsonb_build_array(
      jsonb_build_object('corpus',jsonb_build_object('source',to_jsonb(s),'passages',
        (select coalesce(jsonb_agg(p),'[]'::jsonb) from (select * from passages where source_id=s.id for update) p))))
    from previous s where way_back_documents.document_id=${id} and window_id=${windowId}`;
  // The corpus helper declares a pool but only calls its SQL tag. Give it
  // this transaction's tag so the source and every passage roll back too.
  await writeDocumentCorpus(tx as unknown as Sql, {
    id,
    title: doc.title,
    content: doc.content,
    legacy_convex_id: doc.legacy_convex_id,
    created_at_ms: createdAtMs,
  }).catch((error) => databaseRefusal(error, id));
}

async function prepareCorpus(tx: TransactionSql) {
  const [tables] = await tx`select to_regclass('public.claims') as claims,
    to_regclass('public.claim_evidence_bindings') as bindings`;
  if (!tables?.claims && !tables?.bindings) {
    // A content-only snapshot has zero claims and still carries 0042's
    // trigger. Supply its two absent relations just for this transaction.
    // Never shadow a real ledger or change the source immutability trigger.
    await tx`create temporary table claims(id uuid,source_id text,status text) on commit drop`;
    await tx`create temporary table claim_evidence_bindings(source_id text,claim_id text) on commit drop`;
  }
}

function jsonMetadata(tx: TransactionSql, value: string | null) {
  if (value === null) return null;
  try {
    return tx.json(toSqlJsonValue(JSON.parse(value)));
  } catch {
    throw new Error('Invalid JSON in collected metadata.');
  }
}

async function returnSources(tx: TransactionSql, collection: Collection) {
  const reusedSources: string[] = [];
  for await (const source of collection.rows('sources')) {
    if (corpusSource(source)) continue;
    const [existing] = await tx`select id from sources where content_hash=${source.content_hash}`;
    if (existing && existing.id !== source.id) {
      reusedSources.push(source.id);
      continue;
    }
    const row = {
      ...source,
      self_sourced: source.self_sourced === 1,
      metadata_json: jsonMetadata(tx, source.metadata_json),
    };
    const inserted =
      await tx`insert into sources ${tx(row)} on conflict(id) do nothing returning id`;
    // Even a content-only edit retitles every source in the archive.
    // Match both IDs so an unrelated row can never be retitled by hash.
    if (inserted.length || !source.document_id) continue;
    const [previous] = await tx`select to_jsonb(s)::text as original from sources s
      where id=${source.id} and document_id=${source.document_id}
        and title is distinct from ${source.title} for update`;
    if (!previous) continue;
    await tx`update way_back_documents set prior_returns = prior_returns ||
      jsonb_build_array(jsonb_build_object('source',${previous.original}::text::jsonb))
      where document_id=${source.document_id} and window_id=${collection.manifest.windowId}`;
    await tx`update sources set title=${source.title} where id=${source.id}`.catch((error) =>
      databaseRefusal(error, source.document_id ?? undefined)
    );
  }
  return reusedSources;
}

async function returnAssets(
  tx: TransactionSql,
  collection: Collection,
  paths: Map<string, string>
) {
  const ids = new Map<string, string>();
  for await (const file of collection.rows('file_objects')) {
    const { sha256, blob_path, r2_key, ...fields } = file;
    const [row] =
      await tx`insert into file_objects ${tx({ ...fields, storage_path: paths.get(file.id), metadata_json: jsonMetadata(tx, file.metadata_json) })}
      on conflict(content_hash) do nothing returning id`;
    const current = row ?? (await tx`select id from file_objects where content_hash=${sha256}`)[0];
    if (!current) throw new Error(`Could not attach file ${file.id}.`);
    ids.set(file.id, current.id);
  }
  for await (const asset of collection.rows('document_assets')) {
    const id = ids.get(asset.file_object_id);
    if (!id) throw new Error(`Missing file ${asset.file_object_id}.`);
    await tx`insert into document_assets(document_id,file_object_id,created_at)
      values(${asset.document_id},${id},${asset.created_at}) on conflict do nothing`;
  }
}

// Recover also from a stop just after commit. A document keeps its own
// through_seq until it changes, so a later collection cannot duplicate its job.
async function queueSearch(handle: OldSide, collection: Collection) {
  const { sql, databaseUrl } = handle;
  const { windowId } = collection.manifest;
  const [row] = await sql`select to_regclass('public.queue_jobs') as jobs`;
  const pending = await sql<(Job & { sequence: string })[]>`
    select p.document_id as "documentId",p.source_id as "sourceId",
      count(*)::int as "pendingEmbeddingCount",w.through_seq::text as sequence
    from way_back_documents w join passages p on p.document_id=w.document_id::text
    join sources s on s.id=p.source_id
    where w.window_id=${windowId} and p.embedding is null and p.text<>''
      and s.url='holocron://document/' || p.document_id
    group by p.document_id,p.source_id,w.through_seq`;
  if (!row?.jobs) return pending.length;
  let waiting = 0;
  for (const { sequence, ...job } of pending) {
    const key = `way-back:${windowId}:${sequence}:${job.documentId}`;
    const [queued] = await sql`select 1 from queue_jobs where key=${key}`;
    if (queued) continue;
    try {
      await enqueue({
        name: 'document-embedding-backfill',
        lane: 'background',
        databaseUrl,
        payload: job,
        key,
      });
    } catch {
      waiting++;
    }
  }
  return waiting;
}

async function stageFiles(handle: OldSide, collection: Collection) {
  const paths = new Map<string, string>();
  for await (const file of collection.rows('file_objects')) {
    try {
      const blob = await handle.blobs.putFile(join(collection.dir, file.blob_path), {
        expectedSha256: file.sha256,
        expectedByteLength: file.byte_size ?? undefined,
      });
      paths.set(file.id, blob.relativePath);
    } catch {
      throw new Error(`Could not verify bytes for file ${file.id}.`);
    }
  }
  return paths;
}

export async function reconcile(handle: OldSide, input: Collection) {
  await assertOldSide(handle);
  if (!(await readOldSystemState(handle.databaseUrl)).paused)
    throw new Error('Old system is not paused.');
  const collection = await checkedCollection(input);
  const result = await reconcileTransaction(handle.databaseUrl, async (tx) => {
    const changed = await plan(tx, collection);
    // The locked pause cannot be released between the admission check
    // and writing bytes. A rollback can leave only verified CAS objects.
    const paths = await stageFiles(handle, collection);
    if (changed.size) await prepareCorpus(tx);
    for await (const doc of collection.rows('documents')) {
      if (!changed.has(doc.id)) continue;
      await returnDocument(tx, doc, collection);
    }
    const reusedSources = await returnSources(tx, collection);
    await returnAssets(tx, collection, paths);
    await recordRevokedKeys(tx, collection.rows('client_keys'));
    return { reusedSources };
  }).catch(databaseRefusal);
  const waitingForSearch = await queueSearch(handle, collection);
  return {
    counts: collection.manifest.counts.byClass,
    reusedSources: result.reusedSources,
    waitingForSearch,
  };
}
