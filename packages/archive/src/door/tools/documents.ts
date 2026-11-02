/**
 * DOOR-010 — `store_document` and `get_document`, served from D1.
 *
 * The pre-split device answered these two tools from Postgres in
 * `packages/platform/src/mcp/executor.ts` (get_document :1672-1714,
 * store_document :1820-1883). This module ports the same shapes onto the
 * archive's D1 schema (`migrations/0001_door_v1.sql`) with the one additive
 * field the split promises: `writer`.
 *
 * The rules this module keeps:
 *
 * - The writer comes only from the authenticated client. `writer_client_id` is
 *   bound from `ctx.client.clientId` on every save; a `writer` or
 *   `writer_client_id` in the caller's `metadata` is accepted as data and never
 *   consulted for identity. `get_document` reads the writer name through
 *   `client_keys`, so a revoked client's documents still name it.
 * - A save is one `db.batch()`. The document row, its source row, every passage
 *   row (whose FTS5 triggers write the index rows in the same transaction) and
 *   exactly one pending `embedding_jobs` row commit together or not at all. A
 *   batch that does not land stores nothing and returns a named reason.
 * - The content's byte length is compared with `MAX_ROW_BYTES` from `limits.ts`
 *   BEFORE any statement is prepared. An oversize save answers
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
import type { DoorClient } from '../auth';
import { refusal, toolFailure } from '../errors';
import { MAX_ROW_BYTES } from '../limits';

/**
 * The embedding-space revision stamped on a save's pending job.
 *
 * No embedding space is pinned in Sprint 1 — Vectorize lands with the
 * meaning-search sprint — so the revision is honestly `unassigned`: a later job
 * carrying the pinned space's revision cannot collide with (or be mistaken for)
 * this intent. The column is NOT NULL, so a value is required; this one states
 * the truth instead of guessing a version.
 */
export const EMBEDDING_SPACE_REVISION = 'unassigned';

/** The embedding-space id stamped on a save's pending job. Null: no space yet. */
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

/** The read's SELECT: the device's twelve columns plus the writer's name. */
export const SELECT_DOCUMENT_SQL = `SELECT d.id AS documentId, d.title, d.content, d.status,
       COALESCE(d.is_public, 0) AS isPublic, d.share_token AS shareToken,
       d.date, d.created_at AS createdAt, d.category, d.research_type AS researchType,
       d.published_at AS publishedAt, d.updated_at AS updatedAt, c.name AS writer
  FROM documents d
  LEFT JOIN client_keys c ON c.clientId = d.writer_client_id
 WHERE d.id = ?`;

/** A refusal's text, as the door states every expected failure. */
function namedRefusal(code: string, message: string, action: string): unknown {
  return toolFailure(refusal(code, message, action));
}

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
  };
}
