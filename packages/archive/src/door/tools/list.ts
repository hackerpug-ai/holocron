/**
 * DOOR-019 — `list_documents`, served from D1.
 *
 * The pre-split device answered this tool from Postgres
 * (`packages/platform/src/mcp/executor.ts:1715-1819`): a keyset cursor over
 * `(created_at, id)` both descending, one filter fragment feeding BOTH the
 * page SELECT and the count, archive-wide facets on every answer, `limit`
 * default 50 and cap 100, and a fixed refusal for a malformed cursor. This
 * module ports the same behavior onto the archive's D1 `documents` table
 * (`migrations/0001_door_v1.sql`), which DOOR-010's save fills.
 *
 * The rules this module keeps:
 *
 * - Rows come back newest first — `ORDER BY created_at DESC, id DESC` — and
 *   carry the creation writer alongside the keys the pre-split sample shows
 *   (`tests/harness/pre-split/samples/list_documents.json`): `id`, `title`,
 *   `content`, `status`, `isPublic` as a JSON boolean, `date`, `category`,
 *   `researchType` and `createdAt`. D1 stores booleans as `0`/`1`, so
 *   `isPublic` is converted, never echoed raw.
 * - The cursor is the base64url of the JSON `{c, i}`: `c` is the last
 *   returned row's `created_at` TEXT exactly as D1 stores it
 *   (`YYYY-MM-DDTHH:MM:SS.SSSZ`, the format DOOR-010 writes), `i` its id.
 *   It is decoded and fully validated BEFORE any SQL runs, and every
 *   malformed input — a non-decodable string, a wrong shape, the empty
 *   string — takes the one fixed refusal, which never echoes the caller's
 *   cursor and never carries a database message.
 * - The optional writer filter matches the key name exactly, even after revocation.
 *   One parameterized filter fragment feeds the page SELECT and the
 *   `count(*)`, so `totalCount` is the count under the same filters on every
 *   page of a walk. The keyset predicate joins the page query only.
 * - `facets` lists archive-wide categories, research types, statuses and writer
 *   names in one statement. Even an empty page reports every available value.
 * - `nextCursor` is a non-empty string exactly when `hasMore` is true, and
 *   `null` otherwise.
 * - An expected failure is a `toolFailure(refusal(...))` result, never a
 *   thrown error (`errors.ts`); a thrown database error must not reach the
 *   caller, so a faulting batch is a named refusal without database text.
 */
import { z } from 'zod';
import { refusal, toolFailure } from '../errors';
import { type DoorToolContext, type DoorToolHandler, WRITER_NOT_RECORDED } from './documents';

/** The `limit` a list without one runs, as the device answered. */
export const DEFAULT_LIST_LIMIT = 50;

/** The `limit` no list may exceed, as the device answered. */
export const MAX_LIST_LIMIT = 100;

/**
 * The one fixed cursor refusal. Every malformed cursor answers with exactly
 * this sentence: it names no caller input and no database internals.
 */
export const CURSOR_REFUSAL_TEXT = 'INVALID_ARGUMENT: cursor is not a list_documents cursor';

/**
 * The `created_at` TEXT shape this door stores: `YYYY-MM-DDTHH:MM:SS.SSSZ`.
 * DOOR-010 saves write `new Date().toISOString()`, and the migration's
 * `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')` default prints the same shape, so a
 * cursor minted from a row this door returned always matches.
 */
const STORED_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** The `id` shape the save path mints: a UUID. */
const DOCUMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The captured limit/cursor/filters input plus an optional writer name.
 * Strict filters keep refusing unknown keys.
 */
export const listDocumentsInputSchema = z.object({
  limit: z.number().int().positive().optional(),
  cursor: z.string().optional(),
  filters: z
    .strictObject({
      category: z.string().min(1).optional(),
      researchType: z.string().min(1).optional(),
      status: z.string().min(1).optional(),
      isPublic: z.boolean().optional(),
      writer: z.string().min(1).optional(),
    })
    .optional(),
});

export type ListDocumentsInput = z.infer<typeof listDocumentsInputSchema>;

/** The two parts of one cursor, as the JSON under the base64url carries them. */
type CursorParts = {
  readonly c: string;
  readonly i: string;
};

/**
 * Decodes the caller's cursor, or returns null for no cursor. Any malformed
 * input throws the one fixed refusal text, which the handler converts to the
 * door's `isError` result before any SQL runs.
 *
 * The codec is the Workers-native `atob`, not Node's `Buffer`: the Worker runs
 * without `nodejs_compat`. The cursor payload is pure ASCII — a timestamp and
 * a UUID — so `atob`'s latin1 decoding is exact.
 */
function decodeCursor(raw: string | undefined): CursorParts | null {
  if (raw === undefined) return null;
  try {
    const base64 = raw.replaceAll('-', '+').replaceAll('_', '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const parsed = JSON.parse(atob(padded)) as {
      c?: unknown;
      i?: unknown;
    };
    if (
      typeof parsed?.c === 'string' &&
      STORED_TIMESTAMP.test(parsed.c) &&
      typeof parsed?.i === 'string' &&
      DOCUMENT_ID.test(parsed.i)
    ) {
      return { c: parsed.c, i: parsed.i };
    }
  } catch {
    // Fall through to the fixed refusal.
  }
  throw new Error(CURSOR_REFUSAL_TEXT);
}

/**
 * Encodes the last returned row's cursor parts as the next page's input:
 * base64url of the JSON `{c, i}`, padding stripped, `+`/`/` swapped for the
 * URL-safe pair. The payload is pure ASCII, so `btoa` is exact.
 */
function encodeCursor(parts: CursorParts): string {
  return btoa(JSON.stringify({ c: parts.c, i: parts.i }))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** One `documents` row as the page SELECT returns it: D1's strings, numbers and nulls. */
type DocumentsListRow = {
  readonly id: unknown;
  readonly title: unknown;
  readonly content: unknown;
  readonly status: unknown;
  readonly isPublic: unknown;
  readonly date: unknown;
  readonly category: unknown;
  readonly researchType: unknown;
  readonly createdAt: unknown;
  readonly writer: unknown;
};

/**
 * One captured list row plus its creation writer. `isPublic` is a JSON boolean.
 */
type ListDocumentsRow = {
  readonly id: string;
  readonly title: string | null;
  readonly content: string | null;
  readonly status: string | null;
  readonly isPublic: boolean;
  readonly date: string | null;
  readonly category: string | null;
  readonly researchType: string | null;
  readonly createdAt: string;
  readonly writer: string;
};

/** A TEXT column as the row carries it: a string, or null. */
function nullableText(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** Converts one D1 row into the list shape: the boolean converted, keys kept. */
function asListRow(row: DocumentsListRow): ListDocumentsRow {
  return {
    id: typeof row.id === 'string' ? row.id : String(row.id ?? ''),
    title: nullableText(row.title),
    content: nullableText(row.content),
    status: nullableText(row.status),
    isPublic: row.isPublic === 1 || row.isPublic === true,
    date: nullableText(row.date),
    category: nullableText(row.category),
    researchType: nullableText(row.researchType),
    createdAt: typeof row.createdAt === 'string' ? row.createdAt : '',
    writer: nullableText(row.writer) || WRITER_NOT_RECORDED,
  };
}

/** One UNION-ALL facet row: the vocabulary name and its distinct value. */
type FacetRow = {
  readonly facet: unknown;
  readonly value: unknown;
};

/** The four archive-wide vocabularies, each sorted. */
type DocumentFacets = {
  readonly category: string[];
  readonly researchType: string[];
  readonly status: string[];
  readonly writer: string[];
};

/** Groups and sorts values from the archive-wide UNION ALL. */
function asFacets(rows: readonly FacetRow[]): DocumentFacets {
  const facets: DocumentFacets = {
    category: [],
    researchType: [],
    status: [],
    writer: [],
  };
  for (const row of rows) {
    if (typeof row.facet !== 'string' || typeof row.value !== 'string') continue;
    if (row.facet === 'category') facets.category.push(row.value);
    else if (row.facet === 'researchType') facets.researchType.push(row.value);
    else if (row.facet === 'status') facets.status.push(row.value);
    else if (row.facet === 'writer') facets.writer.push(row.value);
  }
  facets.category.sort();
  facets.researchType.sort();
  facets.status.sort();
  facets.writer.sort();
  return facets;
}

/**
 * Both page and count use the same filters. Append the writer equality only
 * when requested so SQLite can seek documents_writer_client_id_idx. The
 * unique name lookup includes revoked keys and returns NULL for unknown names.
 */
const FILTER_FRAGMENT = `WHERE (?1 IS NULL OR d.category = ?1)
   AND (?2 IS NULL OR d.research_type = ?2)
   AND (?3 IS NULL OR d.status = ?3)
   AND (?4 IS NULL OR COALESCE(d.is_public, 0) = ?4)`;
const WRITER_FILTER =
  ' AND d.writer_client_id = (SELECT clientId FROM client_keys WHERE name = ?5)';

/** A missing key leaves the row intact. clientId is the primary key. */
const SELECT_LIST_PAGE_SQL = `SELECT d.id, d.title, d.content, d.status, COALESCE(d.is_public, 0) AS isPublic,
       d.date, d.category, d.research_type AS researchType, d.created_at AS createdAt, c.name AS writer
  FROM documents d
  LEFT JOIN client_keys c ON c.clientId = d.writer_client_id`;

/**
 * Client names are unique. EXISTS probes the writer index once per key and
 * stops at its first document, without another scan of the archive.
 */
const SELECT_FACETS_SQL = `SELECT DISTINCT 'category' AS facet, category AS value FROM documents WHERE category IS NOT NULL
UNION ALL
SELECT DISTINCT 'researchType' AS facet, research_type AS value FROM documents WHERE research_type IS NOT NULL
UNION ALL
SELECT DISTINCT 'status' AS facet, status AS value FROM documents WHERE status IS NOT NULL
UNION ALL
SELECT 'writer' AS facet, c.name AS value FROM client_keys c
 WHERE c.name <> '' AND c.name <> ?1
   AND EXISTS (SELECT 1 FROM documents d WHERE d.writer_client_id = c.clientId)`;

/**
 * One prepared statement as this module binds and reads it: D1's `all()`
 * result. The shared document slice (`documents.ts`) declares `first` and
 * `run` but not `all`, and that file is another wave's write scope, so the
 * list declares the methods it needs — the same local-slice discipline
 * `auth.ts`, `documents.ts` and `search.ts` each keep over the same binding.
 */
type ListPreparedStatement = {
  bind(...values: readonly unknown[]): ListPreparedStatement;
  all<T>(): Promise<{ readonly results?: readonly T[] }>;
};

/** The D1 slice the list reads through: prepared statements plus `batch()`. */
type ListDatabase = {
  prepare(sql: string): ListPreparedStatement;
  batch(statements: readonly ListPreparedStatement[]): Promise<readonly unknown[]>;
};

/** One batch answer as the list reads it: D1's `results` array, optional. */
type BatchAnswer<T> = {
  readonly results?: readonly T[];
};

/** `list_documents`: the newest-first page, its total, and archive-wide facets. */
export const listDocuments: DoorToolHandler = async (
  input: unknown,
  ctx: DoorToolContext
): Promise<unknown> => {
  const parsed = listDocumentsInputSchema.safeParse(input);
  if (!parsed.success) {
    return toolFailure(
      refusal(
        'INVALID_ARGUMENT',
        `list_documents needs limit as a positive integer, cursor as a string, and filters as the strict {category, researchType, status, isPublic, writer} object: ${parsed.error.message}`,
        'Send no arguments, or {limit}, {cursor} and {filters} as the tool schema defines them.'
      )
    );
  }

  const limit = Math.min(parsed.data.limit ?? DEFAULT_LIST_LIMIT, MAX_LIST_LIMIT);

  // The cursor is fully validated BEFORE any SQL runs, and every malformed
  // input takes the one fixed refusal — no caller text, no database text.
  let cursor: CursorParts | null;
  try {
    cursor = decodeCursor(parsed.data.cursor);
  } catch {
    return toolFailure(
      refusal(
        'INVALID_ARGUMENT',
        CURSOR_REFUSAL_TEXT,
        'Send the nextCursor the previous page returned, or no cursor for the first page.'
      )
    );
  }

  const filters = parsed.data.filters ?? {};
  const where = filters.writer === undefined ? FILTER_FRAGMENT : FILTER_FRAGMENT + WRITER_FILTER;
  const filterBinds = [
    filters.category ?? null,
    filters.researchType ?? null,
    filters.status ?? null,
    filters.isPublic === undefined ? null : filters.isPublic ? 1 : 0,
  ];
  if (filters.writer !== undefined) {
    // The fallback is a display label only. Equality against NULL matches no row.
    filterBinds.push(filters.writer === WRITER_NOT_RECORDED ? null : filters.writer);
  }
  // Anonymous parameters follow the four or five filter binds. Only the
  // page uses the keyset and the extra row that determines hasMore.
  const after = cursor ? ' AND (d.created_at, d.id) < (?, ?)' : '';

  // The real D1 binding carries `batch()` and `all()`; the shared document
  // slice simply does not declare them (`endpoint.ts` casts the same binding
  // to its own union).
  const db = ctx.db as unknown as ListDatabase;
  let pageAnswer: BatchAnswer<DocumentsListRow> | undefined;
  let countAnswer: BatchAnswer<{ readonly n: unknown }> | undefined;
  let facetAnswer: BatchAnswer<FacetRow> | undefined;
  try {
    const answers = await db.batch([
      db
        .prepare(
          `${SELECT_LIST_PAGE_SQL} ${where}${after} ORDER BY d.created_at DESC, d.id DESC LIMIT ?`
        )
        .bind(...filterBinds, ...(cursor ? [cursor.c, cursor.i] : []), limit + 1),
      db.prepare(`SELECT count(*) AS n FROM documents d ${where}`).bind(...filterBinds),
      db.prepare(SELECT_FACETS_SQL).bind(WRITER_NOT_RECORDED),
    ]);
    pageAnswer = answers[0] as BatchAnswer<DocumentsListRow> | undefined;
    countAnswer = answers[1] as BatchAnswer<{ readonly n: unknown }> | undefined;
    facetAnswer = answers[2] as BatchAnswer<FacetRow> | undefined;
  } catch {
    // Every caller value is bound, so an error here is a door-side fault and
    // its database text names the door's internals: the refusal states the
    // failure and carries no database message at all.
    return toolFailure(
      refusal(
        'LIST_FAILED',
        'the list could not be answered from the documents table',
        'Retry the list. If it fails again, the D1 binding is the cause.'
      )
    );
  }

  const fetched = pageAnswer?.results ?? [];
  const hasMore = fetched.length > limit;
  const rows = fetched.slice(0, limit).map(asListRow);
  const last = rows.at(-1);
  const total = countAnswer?.results?.[0]?.n;

  return {
    documents: rows,
    hasMore,
    nextCursor: hasMore && last ? encodeCursor({ c: last.createdAt, i: last.id }) : null,
    totalCount: typeof total === 'number' ? total : 0,
    facets: asFacets(facetAnswer?.results ?? []),
  };
};
