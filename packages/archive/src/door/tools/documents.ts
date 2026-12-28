/**
 * DOOR-010 / TOOL-002 — `store_document`, `get_document` and `update_document`,
 * served from D1.
 *
 * The pre-split device answered these three tools from Postgres in
 * `packages/platform/src/mcp/executor.ts` (get_document :1672-1714,
 * store_document :1820-1883, update_document :1884-1935). This module ports the
 * same shapes onto the archive's D1 schema (`migrations/0001_door_v1.sql`) with
 * the additive fields the split promises: `writer` on a save and a read, and
 * `data_plane`/`source` on a read.
 *
 * The rules this module keeps:
 *
 * - The writer comes only from the authenticated client. `writer_client_id` is
 *   bound from `ctx.client.clientId` on every save; a `writer` or
 *   `writer_client_id` in the caller's `metadata` is accepted as data and never
 *   consulted for identity. `get_document` reads the writer name through
 *   `client_keys`, so a revoked client's documents still name it. No statement
 *   in this module ever names `writer_client_id` on an update: the creation
 *   writer survives every edit, including when it is null.
 * - A save is one `db.batch()`. The document row, its source row, every passage
 *   row (whose FTS5 triggers write the index rows in the same transaction) and
 *   exactly one pending `embedding_jobs` row commit together or not at all. A
 *   batch that does not land stores nothing and returns a named reason.
 * - An update that changes the passage text is one `db.batch()` too: the
 *   revision and `updated_at` move, the passages are replaced, and one pending
 *   `embedding_jobs` row names the new revision. A title-only change moves
 *   `updated_at` and bumps nothing, because a new title needs no new vectors.
 * - The content's byte length is compared with `MAX_ROW_BYTES` from `limits.ts`
 *   BEFORE any statement is prepared. An oversize save or update answers
 *   `PAYLOAD_TOO_LARGE` naming that byte count and writes nothing.
 * - A hit is an object, so the door's placement helper mirrors it into
 *   `structuredContent` and JSON text. A miss returns the bare `null`, which
 *   the helper places as text only — the one shape the cockpit's mapper reads
 *   as "not found" (`packages/web/server/device/mcp.ts:455-541`).
 * - An expected failure is a `toolFailure(refusal(...))` result, never a thrown
 *   error (`errors.ts`), so a refusal reaches the caller as `isError: true`
 *   with a named code.
 */
import { z } from 'zod';
import { chunkDocument, type PassageChunk } from '../../ingest/chunk';
import { archiveFenceFailure } from '../archive-state';
import type { DoorClient } from '../auth';
import { namedRefusal } from '../errors';
import { MAX_ROW_BYTES } from '../limits';

/**
 * The embedding-space revision stamped on a save's and an update's pending job.
 *
 * This module states the value a job row carries, not the space's identity: the
 * pinned space lives in `embedding/space.ts` and is never copied here. The
 * revision is honestly `unassigned` — a later job carrying the pinned space's
 * revision cannot collide with (or be mistaken for) this intent — and the
 * column is NOT NULL, so a value is required. EMB-002's worker fills the pinned
 * space id on completion, which is why an empty id here is not a lie.
 */
export const EMBEDDING_SPACE_REVISION = 'unassigned';

/** The embedding-space id stamped on a save's or an update's pending job. */
export const EMBEDDING_SPACE_ID: string | null = null;

/** What `writer` reads for a row saved before the split (`writer_client_id` null). */
export const WRITER_NOT_RECORDED = 'writer not recorded (before the split)';

/** One prepared statement as this module binds and runs it. */
export type DoorPreparedStatement = {
  bind(...values: readonly unknown[]): DoorPreparedStatement;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
};

/**
 * The D1 slice a document tool uses: prepared statements plus the one
 * transactional `batch()`. Declared locally for the same reason `auth.ts`
 * declares its own slice — no Workers ambient types are imported into this
 * package's typecheck.
 */
export type DoorDocumentDatabase = {
  prepare(sql: string): DoorPreparedStatement;
  batch(statements: readonly DoorPreparedStatement[]): Promise<unknown>;
};

/** Everything a document handler receives from the door. */
export type DoorToolContext = {
  readonly db: DoorDocumentDatabase;
  /** The admitted client: the only source of a save's writer identity. */
  readonly client: DoorClient;
  /** The public reader origin `shareUrl` is built from, as `wrangler.jsonc` states it. */
  readonly publicDocsOrigin: string;
};

/** A tool handler: validated input plus the door's context, in; a result out. */
export type DoorToolHandler = (input: unknown, ctx: DoorToolContext) => Promise<unknown>;

/** `store_document` input: the device's title/content/metadata shape. */
export const storeDocumentInputSchema = z.object({
  title: z.string().min(1),
  content: z.string().min(1),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/** `store_document` output: documentId and title, with the ingestion counters optional. */
export const storeDocumentOutputSchema = z.object({
  documentId: z.string(),
  title: z.string(),
  embeddingStatus: z.string().optional(),
  pendingEmbeddingCount: z.number().int().nonnegative().optional(),
  passageCount: z.number().int().nonnegative().optional(),
  embeddingJobId: z.string().nullable().optional(),
  /**
   * The additive field the split promises. Optional because the pre-split
   * schema is the contract: a client that listed the tools accepts a save
   * whether or not the answer carries it.
   */
  writer: z.string().optional(),
});

/** `update_document` input: the device's shape, unchanged. */
export const updateDocumentInputSchema = z.object({
  documentId: z.string().min(1),
  title: z.string().min(1).optional(),
  content: z.string().min(1).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/** `update_document` output: the device's six keys, unchanged. */
export const updateDocumentOutputSchema = z.object({
  documentId: z.string(),
  updated: z.boolean(),
  embeddingStatus: z.string().optional(),
  pendingEmbeddingCount: z.number().int().nonnegative().optional(),
  passageCount: z.number().int().nonnegative().optional(),
  embeddingJobId: z.string().nullable().optional(),
});

/** `get_document` input: the device's single-id shape. */
export const getDocumentInputSchema = z.object({
  documentId: z.string().min(1),
});

/** One `documents` row joined to its writer, as the read's SELECT returns it. */
export type DoorDocumentRow = {
  readonly documentId: string;
  readonly title: string | null;
  readonly content: string | null;
  readonly status: string | null;
  readonly isPublic: number | boolean | null;
  readonly shareToken: string | null;
  readonly date: string | null;
  readonly createdAt: string | null;
  readonly category: string | null;
  readonly researchType: string | null;
  readonly publishedAt: string | null;
  readonly updatedAt: string | null;
  readonly writer: string | null;
};

/** The document row a save inserts: draft, not public, writer set from the client. */
export const INSERT_DOCUMENT_SQL =
  'INSERT INTO documents (id, title, content, status, is_public, created_at, writer_client_id) VALUES (?, ?, ?, ?, 0, ?, ?)';

/** The one source row a save inserts. `passages.source_id` is NOT NULL. */
export const INSERT_SOURCE_SQL =
  "INSERT INTO sources (id, source_kind, document_id, title, self_sourced, created_at) VALUES (?, 'document', ?, ?, 1, ?)";

/** One passage row. The `passages_fts` triggers index it in the same transaction. */
export const INSERT_PASSAGE_SQL =
  'INSERT INTO passages (id, source_id, document_id, ordinal, text, token_count, situating_header, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';

/** The one pending embedding intent. Document revision 1: the row's first save. */
export const INSERT_EMBEDDING_JOB_SQL =
  "INSERT INTO embedding_jobs (id, documentId, documentRevision, embeddingSpaceId, embeddingSpaceRevision, status, createdAt) VALUES (?, ?, 1, ?, ?, 'pending', ?)";

/**
 * The one pending embedding intent a content change writes.
 *
 * The same columns as `INSERT_EMBEDDING_JOB_SQL`, with the new revision bound
 * instead of the literal 1: `embedding_jobs` is unique on
 * `(documentId, documentRevision, embeddingSpaceRevision)`, so a new revision
 * gets its own row and a stale job can never be mistaken for current work.
 */
export const INSERT_UPDATE_JOB_SQL =
  "INSERT INTO embedding_jobs (id, documentId, documentRevision, embeddingSpaceId, embeddingSpaceRevision, status, createdAt) VALUES (?, ?, ?, ?, ?, 'pending', ?)";

/** The row an update reads before it decides what to write. */
export const SELECT_DOCUMENT_FOR_UPDATE_SQL = `SELECT d.id AS documentId, d.title, d.content, d.revision,
       (SELECT s.id FROM sources s WHERE s.document_id = d.id ORDER BY s.created_at, s.id LIMIT 1) AS sourceId
  FROM documents d
 WHERE d.id = ?`;

/**
 * The content change: the row's text, its revision and its `updated_at` move
 * together. `writer_client_id` is deliberately absent — an update never
 * replaces the creation writer, including when it is null.
 */
export const UPDATE_DOCUMENT_TEXT_SQL = `UPDATE documents
   SET title = ?, content = ?, revision = revision + 1, updated_at = ?
 WHERE id = ?`;

/** A title-only change: `updated_at` moves, the revision does not. */
export const UPDATE_DOCUMENT_TITLE_SQL =
  'UPDATE documents SET title = ?, updated_at = ? WHERE id = ?';

/**
 * The source row's title follows the document's, because the save wrote the
 * document's title there and a reader of `sources` must not see a stale one.
 */
export const UPDATE_SOURCE_TITLE_SQL = 'UPDATE sources SET title = ? WHERE document_id = ?';

/**
 * The passages a content change replaces. The `passages_fts` triggers rebuild
 * the index rows in the same transaction, and EMB-001's AFTER DELETE trigger
 * leaves a `vector_tombstones` row for every removed passage, which EMB-002's
 * worker drains. This module never calls Vectorize.
 */
export const DELETE_PASSAGES_SQL = 'DELETE FROM passages WHERE document_id = ?';

/**
 * The state an update answers from: the current revision's embedding intent and
 * the document's passage count, read after the write so the answer is a real
 * count and never a constant.
 */
export const SELECT_UPDATE_STATE_SQL = `SELECT
  (SELECT count(*) FROM embedding_jobs WHERE documentId = ? AND documentRevision = ? AND status = 'pending') AS pendingCount,
  (SELECT count(*) FROM embedding_jobs WHERE documentId = ? AND documentRevision = ? AND status = 'failed') AS failedCount,
  (SELECT id FROM embedding_jobs WHERE documentId = ? AND documentRevision = ? AND status = 'pending' ORDER BY createdAt DESC, id DESC LIMIT 1) AS pendingJobId,
  (SELECT count(*) FROM passages WHERE document_id = ?) AS passageCount`;

/** The read's SELECT: the device's twelve columns plus the writer's name. */
export const SELECT_DOCUMENT_SQL = `SELECT d.id AS documentId, d.title, d.content, d.status,
       COALESCE(d.is_public, 0) AS isPublic, d.share_token AS shareToken,
       d.date, d.created_at AS createdAt, d.category, d.research_type AS researchType,
       d.published_at AS publishedAt, d.updated_at AS updatedAt, c.name AS writer
  FROM documents d
  LEFT JOIN client_keys c ON c.clientId = d.writer_client_id
 WHERE d.id = ?`;

/** The content's byte length, which is what D1's row cap is measured in. */
function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

/** `store_document`: one transactional batch, or a named refusal and nothing stored. */
export async function storeDocument(input: unknown, ctx: DoorToolContext): Promise<unknown> {
  const parsed = storeDocumentInputSchema.safeParse(input);
  if (!parsed.success) {
    return namedRefusal(
      'INVALID_ARGUMENT',
      `store_document needs a non-empty title and content: ${parsed.error.message}`,
      'Send {title, content} as non-empty strings; metadata is optional.'
    );
  }
  const { title, content } = parsed.data;
  // `metadata` is accepted for shape compatibility and deliberately not used for
  // identity: the writer below comes only from the authenticated client. The
  // device's own store_document also inserts title and content only, so a
  // spoofed `writer` in metadata cannot reach the row or the response.

  // The size check comes before any statement is prepared or run. A cap the door
  // does not name is a cap the caller cannot act on, so the refusal states it.
  const contentBytes = byteLength(content);
  if (contentBytes > MAX_ROW_BYTES) {
    return namedRefusal(
      'PAYLOAD_TOO_LARGE',
      `content is ${contentBytes} bytes; the door's document cap is ${MAX_ROW_BYTES} bytes (limits.ts MAX_ROW_BYTES)`,
      'Send a smaller content value, or split the document before saving it.'
    );
  }

  const documentId = crypto.randomUUID();
  const sourceId = crypto.randomUUID();
  const embeddingJobId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const chunks: PassageChunk[] = chunkDocument(content, { title });
  const hasPendingWork = chunks.length > 0;

  const statements: DoorPreparedStatement[] = [
    ctx.db
      .prepare(INSERT_DOCUMENT_SQL)
      .bind(documentId, title, content, 'draft', createdAt, ctx.client.clientId),
    ctx.db.prepare(INSERT_SOURCE_SQL).bind(sourceId, documentId, title, createdAt),
    ...chunks.map((chunk) =>
      ctx.db
        .prepare(INSERT_PASSAGE_SQL)
        .bind(
          crypto.randomUUID(),
          sourceId,
          documentId,
          chunk.ordinal,
          chunk.text,
          chunk.tokenCount,
          chunk.situatingHeader,
          createdAt
        )
    ),
    // Embedding intent commits with the content. A whitespace-only body has no
    // passages to embed, so it writes no job and honestly reports `complete`.
    ...(hasPendingWork
      ? [
          ctx.db
            .prepare(INSERT_EMBEDDING_JOB_SQL)
            .bind(
              embeddingJobId,
              documentId,
              EMBEDDING_SPACE_ID,
              EMBEDDING_SPACE_REVISION,
              createdAt
            ),
        ]
      : []),
  ];

  try {
    await ctx.db.batch(statements);
  } catch (error) {
    const fenced = archiveFenceFailure(error);
    if (fenced) return fenced;
    const reason = error instanceof Error ? error.message : String(error);
    return namedRefusal(
      'SAVE_FAILED',
      `the document batch did not commit, so nothing was stored: ${reason.slice(0, 300)}`,
      'Retry the save. If it fails again, the D1 binding or the row size is the cause.'
    );
  }

  return {
    documentId,
    title,
    embeddingStatus: hasPendingWork ? 'pending' : 'complete',
    pendingEmbeddingCount: hasPendingWork ? 1 : 0,
    passageCount: chunks.length,
    embeddingJobId: hasPendingWork ? embeddingJobId : null,
    // The additive field the split promises, read from the authenticated client
    // that wrote the row — never from the caller's input.
    writer: ctx.client.name,
  };
}

/** `get_document`: the pre-split hit shape plus `writer`, or the bare `null` miss. */
export async function getDocument(input: unknown, ctx: DoorToolContext): Promise<unknown> {
  const parsed = getDocumentInputSchema.safeParse(input);
  if (!parsed.success) {
    return namedRefusal(
      'INVALID_ARGUMENT',
      `get_document needs a documentId: ${parsed.error.message}`,
      'Send {documentId} as a non-empty string.'
    );
  }

  const row = await ctx.db
    .prepare(SELECT_DOCUMENT_SQL)
    .bind(parsed.data.documentId)
    .first<DoorDocumentRow>();
  if (row === null || row === undefined) {
    // The device's exact miss: `return null` from the executor. The door's
    // placement helper turns that into one text item whose text is `null`, with
    // no `structuredContent` and no `isError` — the only miss the cockpit's
    // mapper accepts (`packages/web/server/device/mcp.ts`).
    return null;
  }

  const isPublic = row.isPublic === 1 || row.isPublic === true;
  const shareToken =
    typeof row.shareToken === 'string' && row.shareToken.length > 0 ? row.shareToken : null;
  // A URL exists only for a public row carrying a token, exactly as the device
  // builds it. A not-public row never gets one, and the read is never
  // share-gated. The URL is never re-derived from a request host.
  const shareUrl = isPublic && shareToken ? `${ctx.publicDocsOrigin}/d/${shareToken}` : null;

  return {
    documentId: row.documentId,
    title: row.title,
    content: row.content,
    status: row.status,
    isPublic,
    shareToken,
    date: row.date,
    createdAt: row.createdAt,
    category: row.category,
    researchType: row.researchType,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
    shareUrl,
    // The additive field the split promises. Null pre-split is stated in words,
    // never as a fabricated client name.
    writer: row.writer === null || row.writer === '' ? WRITER_NOT_RECORDED : row.writer,
    // The pre-split key set with a true value: this answer came from D1, and the
    // device's `postgres` is never copied onto it.
    data_plane: 'd1',
    source: 'd1',
  };
}

/** One `documents` row as the update's pre-read returns it. */
export type DoorUpdateRow = {
  readonly documentId: string;
  readonly title: string | null;
  readonly content: string | null;
  readonly revision: number | null;
  readonly sourceId: string | null;
};

/** The state an update answers from, read after the write. */
export type DoorUpdateState = {
  readonly pendingCount: number | null;
  readonly failedCount: number | null;
  readonly pendingJobId: string | null;
  readonly passageCount: number | null;
};

/** A count column as D1 returns it: a number, or null when the subquery is empty. */
function countOf(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : 0;
}

/**
 * The embedding state of one revision, as the answer states it.
 *
 * `embeddingStatus` is derived from a real count of the revision's job rows —
 * never a constant — so a title-only change on a settled document answers
 * `complete`, 0 and null, and a content change answers `pending`, 1 and the
 * job's id. A revision whose only job failed answers `failed` rather than
 * claiming the work is done.
 */
function embeddingStateOf(state: DoorUpdateState): {
  readonly embeddingStatus: string;
  readonly pendingEmbeddingCount: number;
  readonly embeddingJobId: string | null;
} {
  const pending = countOf(state.pendingCount);
  const failed = countOf(state.failedCount);
  const jobId = typeof state.pendingJobId === 'string' ? state.pendingJobId : null;
  if (pending > 0) {
    return { embeddingStatus: 'pending', pendingEmbeddingCount: pending, embeddingJobId: jobId };
  }
  return {
    embeddingStatus: failed > 0 ? 'failed' : 'complete',
    pendingEmbeddingCount: 0,
    embeddingJobId: null,
  };
}

/**
 * `update_document`: the device's six keys, with the archive's own write rules.
 *
 * The device (`packages/platform/src/mcp/executor.ts:1884-1935`) updated the
 * title and the content, re-ingested the corpus and answered the ingest
 * counters. This port keeps that shape and adds the one thing D1 needs: a
 * revision. When the passage text actually changes, ONE `db.batch()` bumps
 * `documents.revision`, moves `updated_at`, replaces the passages and inserts
 * one pending `embedding_jobs` row for the new revision — so a stale job can
 * never overwrite the current vectors, and EMB-002's worker has work to claim.
 * A title-only change moves `updated_at` and bumps nothing, because a new title
 * needs no new vectors. A call that names neither writes nothing at all.
 *
 * `writer_client_id` is never named by any statement here: the creation writer
 * survives every update, including when it is null. `metadata` is accepted for
 * shape compatibility and deliberately dropped, exactly as the device dropped
 * it. Vectorize is never called: a removed passage row leaves a tombstone by
 * EMB-001's trigger and EMB-002's worker deletes its vector.
 */
export async function updateDocument(input: unknown, ctx: DoorToolContext): Promise<unknown> {
  const parsed = updateDocumentInputSchema.safeParse(input);
  if (!parsed.success) {
    return namedRefusal(
      'INVALID_ARGUMENT',
      `update_document needs a documentId: ${parsed.error.message}`,
      'Send {documentId} plus an optional non-empty title and content; metadata is accepted and ignored.'
    );
  }
  const { documentId, title, content } = parsed.data;

  let row: DoorUpdateRow | null;
  try {
    row = await ctx.db
      .prepare(SELECT_DOCUMENT_FOR_UPDATE_SQL)
      .bind(documentId)
      .first<DoorUpdateRow>();
  } catch (error) {
    // The read runs before any statement is prepared or written, so a failure
    // here really did change nothing and can say so. Throwing would leave the
    // caller with workerd's `500` and no answer to act on.
    const reason = error instanceof Error ? error.message : String(error);
    return namedRefusal(
      'UPDATE_FAILED',
      `the update's read did not complete, so nothing changed: ${reason.slice(0, 300)}`,
      'Retry the update. If it fails again, the D1 binding is the cause.'
    );
  }
  if (row === null || row === undefined) {
    // The device's exact miss: `NOT_FOUND: document does not exist`.
    return namedRefusal(
      'NOT_FOUND',
      'document does not exist',
      'Send the documentId a store_document answer carried; get_document confirms an id before updating it.'
    );
  }

  const currentRevision = Number.isFinite(Number(row.revision)) ? Number(row.revision) : 1;
  const currentTitle = row.title ?? '';
  const currentContent = row.content ?? '';
  const nextTitle = typeof title === 'string' ? title : currentTitle;
  const contentChanged = typeof content === 'string' && content !== currentContent;
  const titleChanged = typeof title === 'string' && title !== currentTitle;

  // The size check comes before any statement is prepared or run, exactly as a
  // save's does: a cap the door does not name is a cap the caller cannot act on.
  if (contentChanged) {
    const contentBytes = byteLength(content);
    if (contentBytes > MAX_ROW_BYTES) {
      return namedRefusal(
        'PAYLOAD_TOO_LARGE',
        `content is ${contentBytes} bytes; the door's document cap is ${MAX_ROW_BYTES} bytes (limits.ts MAX_ROW_BYTES)`,
        'Send a smaller content value, or split the document before updating it.'
      );
    }
  }

  const now = new Date().toISOString();
  const nextRevision = contentChanged ? currentRevision + 1 : currentRevision;
  const statements: DoorPreparedStatement[] = [];

  if (contentChanged) {
    const chunks: PassageChunk[] = chunkDocument(content, { title: nextTitle });
    // The save wrote one source row; an update reuses it so the passages keep
    // their provenance. A row that somehow has none gets one in the same batch.
    const sourceId = row.sourceId ?? crypto.randomUUID();
    if (row.sourceId === null) {
      statements.push(ctx.db.prepare(INSERT_SOURCE_SQL).bind(sourceId, documentId, nextTitle, now));
    }
    statements.push(
      ctx.db.prepare(UPDATE_DOCUMENT_TEXT_SQL).bind(nextTitle, content, now, documentId),
      ctx.db.prepare(UPDATE_SOURCE_TITLE_SQL).bind(nextTitle, documentId),
      ctx.db.prepare(DELETE_PASSAGES_SQL).bind(documentId),
      ...chunks.map((chunk) =>
        ctx.db
          .prepare(INSERT_PASSAGE_SQL)
          .bind(
            crypto.randomUUID(),
            sourceId,
            documentId,
            chunk.ordinal,
            chunk.text,
            chunk.tokenCount,
            chunk.situatingHeader,
            now
          )
      )
    );
    // A whitespace-only body has no passages to embed, so it writes no job and
    // honestly reports `complete` — the same rule a save keeps.
    if (chunks.length > 0) {
      statements.push(
        ctx.db
          .prepare(INSERT_UPDATE_JOB_SQL)
          .bind(
            crypto.randomUUID(),
            documentId,
            nextRevision,
            EMBEDDING_SPACE_ID,
            EMBEDDING_SPACE_REVISION,
            now
          )
      );
    }
  } else if (titleChanged) {
    statements.push(
      ctx.db.prepare(UPDATE_DOCUMENT_TITLE_SQL).bind(nextTitle, now, documentId),
      ctx.db.prepare(UPDATE_SOURCE_TITLE_SQL).bind(nextTitle, documentId)
    );
  }

  if (statements.length > 0) {
    try {
      await ctx.db.batch(statements);
    } catch (error) {
      const fenced = archiveFenceFailure(error);
      if (fenced) return fenced;
      const reason = error instanceof Error ? error.message : String(error);
      return namedRefusal(
        'UPDATE_FAILED',
        `the update batch did not commit, so nothing changed: ${reason.slice(0, 300)}`,
        'Retry the update. If it fails again, the D1 binding or the row size is the cause.'
      );
    }
  }

  const state = await ctx.db
    .prepare(SELECT_UPDATE_STATE_SQL)
    .bind(documentId, nextRevision, documentId, nextRevision, documentId, nextRevision, documentId)
    .first<DoorUpdateState>();
  const embedding = embeddingStateOf(
    state ?? { pendingCount: 0, failedCount: 0, pendingJobId: null, passageCount: 0 }
  );

  return {
    documentId,
    updated: true,
    embeddingStatus: embedding.embeddingStatus,
    pendingEmbeddingCount: embedding.pendingEmbeddingCount,
    passageCount: countOf(state?.passageCount),
    embeddingJobId: embedding.embeddingJobId,
  };
}
