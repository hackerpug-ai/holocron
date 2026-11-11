/**
 * TOOL-003 — `hybrid_search`, served from FTS5 and Vectorize.
 *
 * The pre-split device fused pgvector and Postgres FTS in one CTE
 * (`packages/platform/src/search/rrf.ts:107-233` for the default scope and
 * `:264-516` for the document scope) and shaped the rows in
 * `packages/platform/src/mcp/executor.ts:1457-1541`. This module ports the same
 * behavior onto the archive: the lexical leg is the `passages_fts` index
 * DOOR-011 already serves, the meaning leg is EMB-002's `embedQuery` and
 * `queryVectors` over the real Vectorize index, and the fusion is the device's
 * reciprocal-rank sum.
 *
 * The rules this module keeps:
 *
 * - Fuse per passage with `1/(60+rank)` per leg, a missing leg scoring 0. Each
 *   document (document scope) or source (default scope) keeps its BEST passage's
 *   score, never a sum, so a document with many mediocre passages cannot outrank
 *   one strong match.
 * - The word half asks TWICE. The ANDed query (`toFtsQuery`) is the first question
 *   and stays the only question when it answers, because a query whose every word
 *   sits in one passage is best answered by exactly that passage. When it answers
 *   nothing AND the meaning half has no score to offer, the question is asked again
 *   with the significant terms ORed (`toRelaxedFtsQuery`): a natural-language
 *   question spreads its words over a document, ANDing them answers none of it, and
 *   measured on the live rehearsal archive `latest AI tooling digest for 2026-11-04`
 *   answered 0 rows that way while its document sat in the archive, fully embedded.
 *   The "no score to offer" half of that condition is measured too: at fusion weight
 *   one shared ordinary word outranks the document the vector index ranks first
 *   (64 passages of filler carrying `across` beat the heliograph on
 *   `TOOL-003-FILTERED-CORPUS`), so the relaxed words are a recall floor for an
 *   archive the meaning half cannot see, never a second ranker over documents it
 *   read.
 * - A document whose TITLE carries a literal token of the query — a date, an id —
 *   joins the fusion with a weight that dominates both legs, and a document the
 *   caller NAMED (its id, or its whole title) dominates a literal hit in turn. The
 *   weights, the arithmetic that makes them dominate and why the tier is flat are
 *   `src/search/fusion.ts`; the reads are `src/search/title-leg.ts`. Titles are not
 *   in `passages_fts` (external-content over `passages` cannot carry a joined
 *   column) and the archive needs no migration for this: the title is read from
 *   `documents` and the literal is compared as a substring of the lowercased
 *   title, which is the only comparison that sees a typed `2026-11-04` as one
 *   token instead of FTS5's `2026 11 04`.
 * - The title channel can only ADD candidates. A query with no literal token, no
 *   document id and no whole-title match promotes nothing, so such a query is
 *   scored exactly as it was before this channel existed.
 * - Fuse over the ARCHIVE, not over one page of vectors. Vectorize answers at
 *   most 100 ids per query and cannot page, so a page is not the corpus: a page
 *   can be filled by vectors whose passages are gone (an archive whose D1 was
 *   restored, wiped, or written before migration 0003 taught `passages` to queue
 *   a tombstone), and any archive with more than 100 live passages is larger than
 *   any single page. A document behind that cut used to be invisible to every
 *   meaning query, however complete its embedding. The leg therefore completes
 *   itself: every passage of every document the page did not reach — up to
 *   `MAX_COMPLETED_PASSAGES` of them, the request-budget guard below — is read from
 *   D1 and scored against the query vector with the space's own metric, so each
 *   live document is a candidate and ranks by its best passage, however low.
 * - A passage the completion cannot SCORE is still a candidate. The read-by-id can
 *   come back short — measured on the live index: 0 of 62 ids a query had just
 *   ranked, and 40 of 62 on another call — and a short read is indistinguishable
 *   from "this passage has no vector". Dropping those ids let a live document
 *   vanish from a SUCCESSFUL answer (`isError` false, facets present,
 *   `totalResults` 0 for a filter that admitted it). So an unanswered passage is
 *   kept at a zero semantic score: present at the tail, never absent, and never
 *   given a score it did not earn.
 * - The page and the completion are compared on ONE scale, or not at all. The number
 *   Vectorize answers for a hit is NOT the cosine of the vector it returns for it:
 *   measured on the live preview index, the same passage answers `0.490483` on the
 *   page and `0.655777` from its own vector. Sorting over both numbers inverts
 *   documents the archive ranks the other way round — the observed gate-18 answer put
 *   the decoy 18th and the heliograph 30th of 32. When the leg completes itself it
 *   therefore rescores the page's rows from their own vectors first, and the two sets
 *   are ranked together only after that. On the page-is-the-archive path nothing is
 *   re-sorted, so Vectorize's own order still stands, exactly as `queryVectors`
 *   reports it; `search_vector` answers `queryVectorsExact`'s order instead.
 * - `limit` defaults to 20 and caps at 100, and each leg's candidate pool is
 *   `max(limit*5, 50)`; the vector leg asks for at most 100 (Vectorize's own
 *   ceiling for one query) and then completes the corpus, bounded by
 *   `MAX_COMPLETED_PASSAGES`.
 * - The default scope answers `_id` (the passage id — gate step 11 reads it for
 *   `wrangler vectorize get-vectors`), `title` from `documents.title`, `content`
 *   (the best passage) and `score`. The document scope answers `_id` and
 *   `documentId` (the document id), `title`, `content`, `score`, `status`,
 *   `isPublic`, `updatedAt`, and `category`/`researchType` when not null, plus
 *   the archive-wide `facets` on every answer.
 * - A null column is OMITTED from a row, never sent as `null`: the listed schema
 *   says string, so a `null` makes the official client refuse the answer.
 * - `passage_id` and `rrf_score` never reach a row. The device carried them
 *   internally; the wire shape does not.
 * - The default-scope `title` is read from `documents`, never from `sources`:
 *   a delivered document carries its citations there, and a title-only update
 *   would have to chase it.
 * - The caller's text reaches FTS5 only as a bound parameter, through DOOR-011's
 *   `toFtsQuery` and its relaxed sibling, and reaches the title read only as a
 *   bound parameter too. `filters` with no scope is refused `INVALID_INPUT`, never
 *   silently stripped. `category`, `researchType` and `status` go to
 *   `queryVectors` as a metadata pre-filter AND are re-checked in D1, so a stale
 *   vector-side value costs a miss and never a wrong hit. `isPublic` runs only in
 *   D1 after the join, because a share changes without re-embedding.
 * - A provider that is absent or fails is refused by name (`ROLE_UNAVAILABLE`),
 *   never answered as lexical-only success and never left to become a bare HTTP
 *   `500`. A whitespace-only query answers `totalResults` 0 without embedding.
 * - A page is evidence only of the rows this query ADMITS. `isPublic` runs in D1
 *   alone, so a page can be full of documents the filter drops; counting those
 *   rows as coverage answered `totalResults` 0 for an archive whose one admitted
 *   document sat behind the page. Coverage is therefore counted over the page's
 *   rows that pass `matchesFilters`, and nothing else about an unfiltered answer
 *   changes, because that screen is always true without filters.
 *
 * The module imports nothing from the Workers runtime: `env` is structural, the
 * same discipline `src/embedding/space.ts` and `src/door/tools/search.ts` keep.
 */
import { z } from 'zod';
import {
  cosineSimilarity,
  getStoredVectors,
  queryVectors,
  type VectorFilter,
  type VectorHit,
} from '../../embedding/query';
import {
  type AiBinding,
  type EmbeddingDatabase,
  type EmbeddingEnv,
  embedQuery,
  providerFailureText,
  ROLE_UNAVAILABLE,
  type VectorizeBinding,
} from '../../embedding/space';
import {
  FALLBACK_WORD_WEIGHT,
  fusePassages,
  literalTokens,
  RRF_K,
  titleWeight,
} from '../../search/fusion';
import { readTitleCandidates, type TitleDatabase } from '../../search/title-leg';
import { refusal, toolFailure } from '../errors';
import type { DoorToolContext, DoorToolHandler } from './documents';
import { toFtsQuery, toRelaxedFtsQuery } from './search';

/** The `limit` a search without one runs, as the device answered. */
export const DEFAULT_HYBRID_LIMIT = 20;

/** The `limit` no search may exceed, as the device answered. */
export const MAX_HYBRID_LIMIT = 100;

/** The device's fusion constant. `1/(60+rank)` per leg. */
export { RRF_K };

/** Each leg's pool is at least this many candidates. */
export const MIN_CANDIDATE_POOL = 50;

/** Each leg's pool is `limit` times this, when that is larger than the floor. */
export const CANDIDATE_MULTIPLIER = 5;

/**
 * Vectorize returns at most this many ids for a query without metadata, so this
 * is the largest page one query can ask for. It is a page size, never a recall
 * ceiling: `readMeaningCandidates` completes the page to the archive.
 */
export const MAX_VECTOR_CANDIDATES = 100;

/**
 * How many ids one D1 `IN (…)` read binds.
 *
 * D1 caps a statement's bound parameters, so the candidate join is chunked
 * rather than sent as one list. The number is the chunk size, not a product
 * limit: every candidate is still read.
 */
export const MAX_BOUND_PARAMETERS = 90;

/** The wire `searchMethod` this tool answers. */
export const SEARCH_METHOD = 'hybrid';

/**
 * `hybrid_search` input: the device's query/limit/scope/filters shape, kept
 * equal to the pre-split capture (`tests/harness/pre-split/tools.json`,
 * `hybrid_search`). The 512-character cap is the device's. `filters` is strict:
 * an unknown nested key is refused, never silently stripped.
 */
export const hybridSearchInputSchema = z.object({
  query: z.string().min(1).max(512),
  limit: z.number().int().positive().optional(),
  scope: z.enum(['sources', 'documents']).optional(),
  filters: z
    .strictObject({
      category: z.string().min(1).optional(),
      researchType: z.string().min(1).optional(),
      status: z.string().min(1).optional(),
      isPublic: z.boolean().optional(),
    })
    .optional(),
});

export type HybridSearchInput = z.infer<typeof hybridSearchInputSchema>;

/** The filters a document-scope search may carry. */
type HybridFilters = NonNullable<HybridSearchInput['filters']>;

/** One search row as the door answers it. Every optional key is omitted when null. */
const hybridSearchRowSchema = z.object({
  _id: z.string(),
  title: z.string().optional(),
  content: z.string().optional(),
  score: z.number().optional(),
  documentId: z.string().optional(),
  category: z.string().optional(),
  status: z.string().optional(),
  isPublic: z.boolean().optional(),
  updatedAt: z.string().optional(),
  researchType: z.string().optional(),
});

/** The archive-wide facet vocabularies, as `list_documents` answers them. */
const hybridSearchFacetsSchema = z.object({
  category: z.array(z.string()),
  researchType: z.array(z.string()),
  status: z.array(z.string()),
});

/**
 * `hybrid_search` output: the device's answer shape. `facets` is present on
 * every document-scope answer, the empty ones included.
 */
export const hybridSearchOutputSchema = z.object({
  results: z.array(hybridSearchRowSchema),
  totalResults: z.number().int(),
  searchMethod: z.string().optional(),
  facets: hybridSearchFacetsSchema.optional(),
});

/**
 * The provider bindings the door hands a search.
 *
 * `endpoint.ts` reads them off the Worker's `env` and puts them on the tool
 * context; they are optional because the production block of `wrangler.jsonc`
 * binds neither during this sprint, and a door with no provider must refuse by
 * name rather than fail to boot.
 */
export type DoorEmbeddingBindings = {
  readonly ai?: AiBinding;
  readonly vectorize?: VectorizeBinding;
};

/** One prepared statement as this module binds and reads it: D1's `all()` result. */
type HybridPreparedStatement = {
  bind(...values: readonly unknown[]): HybridPreparedStatement;
  all<T>(): Promise<{ readonly results?: readonly T[] }>;
};

/** The D1 slice the search reads through. */
type HybridDatabase = {
  prepare(sql: string): HybridPreparedStatement;
};

/** One candidate passage joined to its document, as the read returns it. */
type PassageRow = {
  readonly passageId: unknown;
  readonly sourceId: unknown;
  readonly documentId: unknown;
  readonly content: unknown;
  readonly title: unknown;
  readonly status: unknown;
  readonly isPublic: unknown;
  readonly updatedAt: unknown;
  readonly category: unknown;
  readonly researchType: unknown;
};

/** One candidate passage with its fused score. */
type RankedPassage = {
  readonly passageId: string;
  readonly sourceId: string | null;
  readonly documentId: string;
  readonly content: string | null;
  readonly title: string | null;
  readonly status: string | null;
  readonly isPublic: boolean;
  readonly updatedAt: string | null;
  readonly category: string | null;
  readonly researchType: string | null;
  readonly score: number;
};

/** One UNION-ALL facet row: the vocabulary name and its distinct value. */
type FacetRow = {
  readonly facet: unknown;
  readonly value: unknown;
};

/** The three archive-wide vocabularies, each sorted. */
type DocumentFacets = {
  readonly category: string[];
  readonly researchType: string[];
  readonly status: string[];
};

/**
 * The lexical leg's filter fragment. Each guard is a tautology when its filter
 * is absent, so the fragment is byte-identical in behavior to no filter at all.
 * `isPublic` filters here in SQL as well as in D1: the lexical leg reads the
 * documents table directly, so it can.
 */
const LEXICAL_FILTER_FRAGMENT = `(?2 IS NULL OR d.category = ?2)
   AND (?3 IS NULL OR d.research_type = ?3)
   AND (?4 IS NULL OR d.status = ?4)
   AND (?5 IS NULL OR COALESCE(d.is_public, 0) = ?5)`;

/**
 * The lexical leg: rank the matching passages in a CTE, join to their documents
 * so the filters can run, and return the passage ids in rank order. FTS5 `rank`
 * is negative and lower is better, so `ORDER BY h.rank ASC` is best-first.
 */
const SELECT_LEXICAL_SQL = `WITH hits AS (SELECT rowid, rank FROM passages_fts WHERE passages_fts MATCH ?1)
SELECT p.id AS passageId
  FROM hits h
  JOIN passages p ON p.rowid = h.rowid
  JOIN documents d ON d.id = p.document_id
 WHERE ${LEXICAL_FILTER_FRAGMENT}
 ORDER BY h.rank ASC, p.id ASC
 LIMIT ?6`;

/**
 * The candidate join: one row per fused passage id, with the document columns
 * both scopes shape from. A vector id with no D1 row is dropped here, which is
 * the contract: a vector whose passage is gone is not a hit.
 */
function selectPassageRowsSql(count: number): string {
  const placeholders = Array.from({ length: count }, () => '?').join(', ');
  return `SELECT p.id AS passageId,
       p.source_id AS sourceId,
       p.document_id AS documentId,
       p.text AS content,
       d.title AS title,
       d.status AS status,
       COALESCE(d.is_public, 0) AS isPublic,
       COALESCE(d.updated_at, d.created_at) AS updatedAt,
       d.category AS category,
       d.research_type AS researchType
  FROM passages p
  JOIN documents d ON d.id = p.document_id
 WHERE p.id IN (${placeholders})`;
}

/**
 * The live passages of the documents the page did not reach.
 *
 * The filters are the lexical leg's restated with their own parameter numbers:
 * each guard is a tautology when its filter is absent, so the fragment behaves
 * exactly like no filter at all. No `MATCH` appears here — this read names every
 * passage of a document the page missed, not the passages that match words.
 */
const LIVE_PASSAGE_FILTER_FRAGMENT = `(?1 IS NULL OR d.category = ?1)
   AND (?2 IS NULL OR d.research_type = ?2)
   AND (?3 IS NULL OR d.status = ?3)
   AND (?4 IS NULL OR COALESCE(d.is_public, 0) = ?4)`;

/**
 * The corpus read: one row per live passage, under the same filters the answer
 * will apply. It is what makes the meaning leg independent of which vectors one
 * page happened to hold — see `readMeaningCandidates`.
 */
const SELECT_LIVE_PASSAGES_SQL = `SELECT p.id AS passageId, p.document_id AS documentId
   FROM passages p
   JOIN documents d ON d.id = p.document_id
  WHERE ${LIVE_PASSAGE_FILTER_FRAGMENT}
  ORDER BY p.id ASC`;

/**
 * How many live passages the archive holds, under the same filters.
 *
 * This is the cheap half of the corpus read and the only evidence a page can be
 * judged against: the length of a page is not evidence, because Vectorize applies
 * writes asynchronously and answers from a view that can lag a passage's own
 * vector by seconds.
 */
const SELECT_LIVE_PASSAGE_COUNT_SQL = `SELECT COUNT(*) AS total
   FROM passages p
   JOIN documents d ON d.id = p.document_id
  WHERE ${LIVE_PASSAGE_FILTER_FRAGMENT}`;

/**
 * The whole-archive vocabulary in one statement, independent of the filters.
 *
 * This is `src/door/tools/list.ts`'s read, restated: that module keeps the SQL
 * and its bucketing private, and it is another task's write scope, so the three
 * DISTINCT selects are repeated here rather than exported from it.
 */
const SELECT_FACETS_SQL = `SELECT DISTINCT 'category' AS facet, category AS value FROM documents WHERE category IS NOT NULL
UNION ALL
SELECT DISTINCT 'researchType' AS facet, research_type AS value FROM documents WHERE research_type IS NOT NULL
UNION ALL
SELECT DISTINCT 'status' AS facet, status AS value FROM documents WHERE status IS NOT NULL`;

/** A TEXT column as the row carries it: a non-empty string, or null. */
export function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** True when a value is a non-empty string, so a row can carry it. */
function isText(value: string | null): value is string {
  return value !== null;
}

/** Buckets the UNION-ALL rows into the three sorted arrays the device served. */
function asFacets(rows: readonly FacetRow[]): DocumentFacets {
  const facets: { category: string[]; researchType: string[]; status: string[] } = {
    category: [],
    researchType: [],
    status: [],
  };
  for (const row of rows) {
    if (typeof row.facet !== 'string' || typeof row.value !== 'string') continue;
    if (row.facet === 'category') facets.category.push(row.value);
    else if (row.facet === 'researchType') facets.researchType.push(row.value);
    else if (row.facet === 'status') facets.status.push(row.value);
  }
  facets.category.sort();
  facets.researchType.sort();
  facets.status.sort();
  return facets;
}

/** The embedding bindings the door put on the context, as `EmbeddingEnv` reads them. */
export function embeddingEnvOf(ctx: DoorToolContext): EmbeddingEnv {
  const bound = ctx as DoorToolContext & DoorEmbeddingBindings;
  return {
    DB: bound.db as unknown as EmbeddingDatabase,
    AI: bound.ai,
    VECTORIZE: bound.vectorize,
  };
}

/** The D1 slice, read through the shared document binding. */
function databaseOf(ctx: DoorToolContext): HybridDatabase {
  return ctx.db as unknown as HybridDatabase;
}

/** The metadata pre-filter `queryVectors` accepts, or null when no filter is named. */
function vectorFilterOf(filters: HybridFilters): VectorFilter | null {
  const filter: { category?: string; research_type?: string; status?: string } = {};
  if (filters.category !== undefined) filter.category = filters.category;
  if (filters.researchType !== undefined) filter.research_type = filters.researchType;
  if (filters.status !== undefined) filter.status = filters.status;
  return Object.keys(filter).length === 0 ? null : filter;
}

/** True when the row survives every filter, re-checked against D1. */
function matchesFilters(row: RankedPassage, filters: HybridFilters): boolean {
  if (filters.category !== undefined && row.category !== filters.category) return false;
  if (filters.researchType !== undefined && row.researchType !== filters.researchType) return false;
  if (filters.status !== undefined && row.status !== filters.status) return false;
  if (filters.isPublic !== undefined && row.isPublic !== filters.isPublic) return false;
  return true;
}

/** The lexical leg's passage ids, best first. */
async function readLexicalIds(
  ctx: DoorToolContext,
  match: string,
  pool: number,
  filters: HybridFilters
): Promise<string[]> {
  const answer = await databaseOf(ctx)
    .prepare(SELECT_LEXICAL_SQL)
    .bind(
      match,
      filters.category ?? null,
      filters.researchType ?? null,
      filters.status ?? null,
      filters.isPublic === undefined ? null : filters.isPublic ? 1 : 0,
      pool
    )
    .all<{ readonly passageId: unknown }>();
  return (answer.results ?? [])
    .map((row) => (typeof row.passageId === 'string' ? row.passageId : ''))
    .filter((id) => id !== '');
}

/**
 * The candidate passages, joined to their documents.
 *
 * The ids are chunked because D1 caps a statement's bound parameters; every
 * candidate is still read, so the chunking costs round trips and never recall.
 */
async function readPassageRows(
  ctx: DoorToolContext,
  passageIds: readonly string[]
): Promise<PassageRow[]> {
  const db = databaseOf(ctx);
  const rows: PassageRow[] = [];
  for (let start = 0; start < passageIds.length; start += MAX_BOUND_PARAMETERS) {
    const chunk = passageIds.slice(start, start + MAX_BOUND_PARAMETERS);
    const answer = await db
      .prepare(selectPassageRowsSql(chunk.length))
      .bind(...chunk)
      .all<PassageRow>();
    rows.push(...(answer.results ?? []));
  }
  return rows;
}

/**
 * The archive-wide facets, or null when the read failed.
 */
async function readFacets(ctx: DoorToolContext): Promise<DocumentFacets | null> {
  try {
    const answer = await databaseOf(ctx).prepare(SELECT_FACETS_SQL).all<FacetRow>();
    return asFacets(answer.results ?? []);
  } catch {
    return null;
  }
}

/** One passage's id, as the row read carries it. */
function passageIdOf(row: PassageRow): string {
  return typeof row.passageId === 'string' ? row.passageId : String(row.passageId ?? '');
}

/** One passage's document id, as the row read carries it. */
function documentIdOf(row: PassageRow): string {
  return typeof row.documentId === 'string' ? row.documentId : String(row.documentId ?? '');
}

/** One live passage as the corpus read names it. */
type LivePassage = {
  readonly passageId: string;
  readonly documentId: string;
};

/**
 * Every live passage the filters admit, in id order.
 *
 * This is the archive, as opposed to a page of the index: the leg uses it to find
 * the documents the page never reached. It reads ids only — no text, no scores —
 * so it costs one statement whatever the archive holds.
 */
async function readLivePassages(
  ctx: DoorToolContext,
  filters: HybridFilters
): Promise<LivePassage[]> {
  const answer = await databaseOf(ctx)
    .prepare(SELECT_LIVE_PASSAGES_SQL)
    .bind(
      filters.category ?? null,
      filters.researchType ?? null,
      filters.status ?? null,
      filters.isPublic === undefined ? null : filters.isPublic ? 1 : 0
    )
    .all<{ readonly passageId: unknown; readonly documentId: unknown }>();
  const passages: LivePassage[] = [];
  for (const row of answer.results ?? []) {
    const passageId = typeof row.passageId === 'string' ? row.passageId : '';
    const documentId = typeof row.documentId === 'string' ? row.documentId : '';
    if (passageId === '' || documentId === '') continue;
    passages.push({ passageId, documentId });
  }
  return passages;
}

/** How many live passages the filters admit. */
async function readLivePassageCount(ctx: DoorToolContext, filters: HybridFilters): Promise<number> {
  const answer = await databaseOf(ctx)
    .prepare(SELECT_LIVE_PASSAGE_COUNT_SQL)
    .bind(
      filters.category ?? null,
      filters.researchType ?? null,
      filters.status ?? null,
      filters.isPublic === undefined ? null : filters.isPublic ? 1 : 0
    )
    .all<{ readonly total: unknown }>();
  const row = (answer.results ?? [])[0];
  const total = Number(row?.total ?? 0);
  return Number.isFinite(total) && total > 0 ? Math.trunc(total) : 0;
}

/**
 * The meaning leg's answer: ranked candidates, plus the rows already read for them.
 */
type MeaningCandidates = {
  readonly hits: VectorHit[];
  readonly rows: PassageRow[];
};

/**
 * The most passages one search will read back from the index to complete itself.
 *
 * This is a request-budget guard, not a recall rule: the completion is one
 * `getByIds` call per 20 passages, and one more pass over whatever the first did
 * not answer (`embedding/query.ts`), and a search must stay inside a Worker's
 * request budget. At the archive this door serves today (32 passages, 25 of them
 * behind the page) the completion is two calls, four at worst; the guard only bites
 * on an archive an order of magnitude larger than the page, which is the follow-up
 * this fix names rather than hides: a `documentId` metadata index would let the leg
 * ask for live documents directly, in ⌈passages/100⌉ queries with no vector reads.
 */
export const MAX_COMPLETED_PASSAGES = 1000;

/**
 * The meaning leg's candidates: the page Vectorize answers, completed to the
 * archive.
 *
 * Vectorize answers at most 100 ids per query and offers no way to page one, so a
 * page is never the archive. Two things put a live document behind the page:
 *
 * - The namespace holds vectors whose passage rows are gone — an archive whose D1
 *   was restored, wiped, or written before migration 0003 taught `passages` to
 *   queue a tombstone. Those vectors are not hits (the join drops them, and the
 *   contract says a vector with no passage is not a hit), but they still hold the
 *   page's slots.
 * - The archive holds more than a page's worth of live passages.
 *
 * Either way a document with a complete embedding was invisible to every meaning
 * query, which broke the promise gate step 18 states. So the leg completes
 * itself: every passage of every document the page did not reach — up to
 * `MAX_COMPLETED_PASSAGES` of them, the request-budget guard above — is read from
 * D1 and scored against the query vector with the space's own metric. The fused
 * rank is then a rank in the archive, however low, and the grouping rule is
 * untouched — a document still keeps its best passage, never a sum.
 *
 * The page's own rows are scored AGAIN in that same metric before the two sets are
 * ranked together, because the index's number is not the cosine of the vector it
 * returns for the same id (measured: 0.490483 against 0.655777 on one preview
 * passage). Without that, the completion outranks the page by construction and the
 * answer inverts documents the archive orders the other way round. A page row whose
 * vector the read cannot return keeps the index's number: it is the only score there
 * is, and it errs by understating that passage.
 *
 * What decides whether the page can stand on its own is the ARCHIVE's own passage
 * count — never the page's length. A short page is not evidence: Vectorize applies
 * writes asynchronously, so a query can answer from a view that is missing a
 * passage whose vector already exists — and a leg that trusted the page's length
 * would answer as if that document were not in the archive at all. The rows that
 * count toward that comparison are the page's rows THIS QUERY ADMITS: a filter
 * `queryVectors` cannot send (`isPublic`) is applied in D1, so a page otherwise
 * full of documents the filter drops is not coverage of the archive the filter
 * describes.
 *
 * A passage the read cannot score is a candidate at zero, never a dropped row. The
 * read-by-id and the query view disagree often enough to be a rule rather than an
 * accident (see `embedding/query.ts`'s `VECTOR_READ_RETRY_DELAY_MS`), and from here
 * the two causes are indistinguishable: a passage that was never embedded and a
 * passage whose vector this read did not return look exactly alike. Since the row
 * is live in D1 and the filters admit it, the honest answer is "a candidate whose
 * meaning is unknown", not "not in the archive": it sorts below every scored
 * passage and it appears.
 */
async function readMeaningCandidates(
  ctx: DoorToolContext,
  vector: readonly number[],
  pageSize: number,
  metadataFilter: VectorFilter | null,
  admittedFilters: HybridFilters
): Promise<MeaningCandidates> {
  const env = embeddingEnvOf(ctx);
  const page = await queryVectors(env, vector, {
    topK: pageSize,
    ...(metadataFilter === null ? {} : { filter: metadataFilter }),
  });

  const pageRows =
    page.length === 0
      ? []
      : await readPassageRows(
          ctx,
          page.map((hit) => hit.id)
        );
  const rowOfPassage = new Map<string, PassageRow>();
  for (const row of pageRows) rowOfPassage.set(passageIdOf(row), row);

  // A vector whose passage row is gone is dropped here, exactly as the candidate
  // join drops it later; its document is not covered by this page. A vector whose
  // row this query's filters drop is dropped too: the page's own metadata filter
  // carries `category`, `research_type` and `status` and never `isPublic` (a share
  // changes without re-embedding), so a page can be FULL of documents the filter
  // admits nothing of. Counting those rows would make the page look like the
  // archive, and every document the filter does admit behind the page would be
  // silently omitted — the observed failure of a `filters: {isPublic: false}`
  // search over public filler. With no filters `matchesFilters` is always true,
  // so this screen changes nothing about an unfiltered answer.
  const ranked: { hit: VectorHit; order: number }[] = [];
  const covered = new Set<string>();
  let dead = 0;
  for (const hit of page) {
    const row = rowOfPassage.get(hit.id);
    if (row === undefined) {
      dead += 1;
      continue;
    }
    if (!matchesFilters(asRankedPassage(row, hit.score), admittedFilters)) continue;
    ranked.push({ hit, order: ranked.length });
    covered.add(documentIdOf(row));
  }

  // The page is the archive only when it holds every live passage the filters
  // admit, and even a dead vector on it means the page is not that ranking.
  const liveCount = await readLivePassageCount(ctx, admittedFilters);
  if (dead === 0 && ranked.length >= liveCount) {
    return { hits: ranked.map(({ hit }) => hit), rows: pageRows };
  }

  const live = await readLivePassages(ctx, admittedFilters);
  const uncovered = live.filter((passage) => !covered.has(passage.documentId));
  if (uncovered.length === 0) return { hits: ranked.map(({ hit }) => hit), rows: pageRows };

  const requested = uncovered.slice(0, MAX_COMPLETED_PASSAGES);

  // Both sides are scored on the SAME scale before they are compared. The page
  // arrives carrying Vectorize's own number, and the completion computes a cosine
  // from the vector the index returns; those are not the same quantity even for the
  // same passage. Measured on the live preview index, one passage answers 0.490483
  // on the page and 0.655777 from its own vector — a difference of +0.165 for that
  // document and +0.172 for the next, which is enough to sink a page row below every
  // completed one and invert two documents the archive ranks the other way round
  // (the observed gate-18 answer: decoy 18th, heliograph 30th). So the page's rows
  // are rescored from their own vectors, in the same read as the completion. A page
  // row whose vector the read cannot return keeps the index's number: it is the only
  // score there is for it, and it understates rather than overstates the passage.
  const stored = await getStoredVectors(env, [
    ...ranked.map(({ hit }) => hit.id),
    ...requested.map((passage) => passage.passageId),
  ]);
  const valuesById = new Map(stored.map((vector) => [vector.id, vector.values]));
  const rescored: { hit: VectorHit; order: number }[] = ranked.map(({ hit, order }) => {
    const values = valuesById.get(hit.id);
    return values === undefined
      ? { hit, order }
      : { hit: { id: hit.id, score: cosineSimilarity(vector, values) }, order };
  });

  const scored = new Set<string>();
  for (const passage of requested) {
    const values = valuesById.get(passage.passageId);
    if (values === undefined) continue;
    scored.add(passage.passageId);
    rescored.push({
      hit: { id: passage.passageId, score: cosineSimilarity(vector, values) },
      order: rescored.length,
    });
  }

  // One metric across both sources, and the page's own order kept on a tie, so
  // two identical calls never answer in a different order.
  rescored.sort((left, right) =>
    right.hit.score === left.hit.score ? left.order - right.order : right.hit.score - left.hit.score
  );

  // Every live passage the filters admit is a candidate, including the ones the
  // read could not score. A short read is indistinguishable from "no vector", so
  // dropping an unanswered id would let a live document vanish from a successful
  // answer — the observed failure of a `filters: {isPublic: false}` search that
  // answered `totalResults` 0 with `isError` false and facets. An unanswered id is
  // therefore appended with a zero semantic score and ranks BELOW every passage
  // whose vector was read, present instead of absent. It is appended after the
  // sort rather than sorted on its zero, because similarity is signed: a passage
  // that is merely a poor match scores negative, and a zero would otherwise
  // outrank it. Nothing is invented — the row still comes from D1, and the score
  // says only "nothing is known about this one".
  for (const passage of requested) {
    if (scored.has(passage.passageId)) continue;
    rescored.push({ hit: { id: passage.passageId, score: 0 }, order: rescored.length });
  }
  return { hits: rescored.map(({ hit }) => hit), rows: pageRows };
}

/** One candidate row in the shape the fusion and the filters read. */
function asRankedPassage(row: PassageRow, score: number): RankedPassage {
  return {
    passageId: passageIdOf(row),
    sourceId: textOrNull(row.sourceId),
    documentId: documentIdOf(row),
    content: textOrNull(row.content),
    title: textOrNull(row.title),
    status: textOrNull(row.status),
    isPublic: row.isPublic === 1 || row.isPublic === true,
    updatedAt: textOrNull(row.updatedAt),
    category: textOrNull(row.category),
    researchType: textOrNull(row.researchType),
    score,
  };
}

/**
 * One default-scope row: `_id` is the passage id, `title` is the document's,
 * `content` is the best passage. A null column is omitted, never sent as null.
 */
function asSourceRow(row: RankedPassage): Record<string, unknown> {
  return {
    _id: row.passageId,
    ...(isText(row.title) ? { title: row.title } : {}),
    ...(isText(row.content) ? { content: row.content } : {}),
    score: row.score,
  };
}

/**
 * One document-scope row: `_id` and `documentId` are the document id, and the
 * document's own columns ride along. A null column is omitted.
 */
function asDocumentRow(row: RankedPassage): Record<string, unknown> {
  return {
    _id: row.documentId,
    documentId: row.documentId,
    ...(isText(row.title) ? { title: row.title } : {}),
    ...(isText(row.content) ? { content: row.content } : {}),
    score: row.score,
    ...(isText(row.status) ? { status: row.status } : {}),
    isPublic: row.isPublic,
    ...(isText(row.updatedAt) ? { updatedAt: row.updatedAt } : {}),
    ...(isText(row.category) ? { category: row.category } : {}),
    ...(isText(row.researchType) ? { researchType: row.researchType } : {}),
  };
}

/** True when a failure carries the provider contract's `ROLE_UNAVAILABLE` code. */
function isRoleUnavailable(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === ROLE_UNAVAILABLE;
}

/** The named refusal a provider failure answers, never a bare 500. */
function providerRefusal(error: unknown): unknown {
  return toolFailure(
    refusal(
      isRoleUnavailable(error) ? ROLE_UNAVAILABLE : 'SEARCH_FAILED',
      `the meaning search could not reach its provider: ${providerFailureText(error)}`,
      'Retry the search. If it fails again, the embedding provider or the Vectorize index is the cause.'
    )
  );
}

/** The named refusal a door-side read failure answers, with no database text. */
function readRefusal(what: string): unknown {
  return toolFailure(
    refusal(
      'SEARCH_FAILED',
      `the search could not be answered from ${what}`,
      'Retry the search. If it fails again, the D1 binding is the cause.'
    )
  );
}

/**
 * The answer for a query with nothing to search: no embedding, no provider call.
 *
 * A document-scope answer still carries the archive-wide facets, exactly as the
 * device's empty-query early return does.
 */
async function emptyAnswer(scope: 'sources' | 'documents', ctx: DoorToolContext): Promise<unknown> {
  if (scope !== 'documents') {
    return { results: [], totalResults: 0, searchMethod: SEARCH_METHOD };
  }
  const facets = await readFacets(ctx);
  if (facets === null) return readRefusal('the documents table');
  return { results: [], totalResults: 0, searchMethod: SEARCH_METHOD, facets };
}

/**
 * `hybrid_search`: the fused answer over the passage index and the vector index.
 *
 * The order of the work is the contract: validate, refuse filters without a
 * scope, answer a whitespace query without embedding, embed and read the vector
 * leg, read the lexical leg, fuse, join to D1, group, filter, rank, shape.
 */
export const hybridSearch: DoorToolHandler = async (
  input: unknown,
  ctx: DoorToolContext
): Promise<unknown> => {
  const parsed = hybridSearchInputSchema.safeParse(input);
  if (!parsed.success) {
    return toolFailure(
      refusal(
        'INVALID_ARGUMENT',
        `hybrid_search needs a query of 1 to 512 characters, an optional positive limit, an optional scope and an optional strict filters object: ${parsed.error.message}`,
        'Send {query} as a non-empty string; limit, scope and filters are optional.'
      )
    );
  }

  const scope = parsed.data.scope === 'documents' ? 'documents' : 'sources';
  const limit = Math.min(parsed.data.limit ?? DEFAULT_HYBRID_LIMIT, MAX_HYBRID_LIMIT);
  const filters: HybridFilters = parsed.data.filters ?? {};
  const hasFilters = Object.values(filters).some((value) => value !== undefined);

  // The device's loud combination: filters are legal only with the document
  // scope, and a silent strip would answer a different question than the caller
  // asked.
  if (hasFilters && scope !== 'documents') {
    return toolFailure(
      refusal(
        'INVALID_INPUT',
        'filters require scope "documents"',
        'Send scope "documents" with filters, or drop the filters.'
      )
    );
  }

  const query = parsed.data.query.trim();
  if (query === '') return emptyAnswer(scope, ctx);

  const pool = Math.max(limit * CANDIDATE_MULTIPLIER, MIN_CANDIDATE_POOL);
  const vectorTopK = Math.min(pool, MAX_VECTOR_CANDIDATES);
  const vectorFilter = vectorFilterOf(filters);

  // The meaning leg. A provider that is absent or fails is refused by name: a
  // search that cannot embed must not answer as if nothing matched. The leg is
  // read as the ARCHIVE's candidates, not as one page of vectors — see
  // `readMeaningCandidates` — so a document behind the page is still a candidate.
  let meaning: MeaningCandidates;
  try {
    const vector = await embedQuery(embeddingEnvOf(ctx), query);
    meaning = await readMeaningCandidates(ctx, vector, vectorTopK, vectorFilter, filters);
  } catch (error) {
    return isRoleUnavailable(error) ? providerRefusal(error) : readRefusal('the documents table');
  }
  const vectorHits = meaning.hits;

  // The lexical leg. The caller's text is bound, never spliced into SQL.
  //
  // The ANDed query is the first question and stays the only question when it
  // answers: a query whose every word sits in one passage is best answered by
  // exactly that passage. When it answers NOTHING, and the meaning half has no
  // score to offer either, the question is asked again with the significant terms
  // ORed (`toRelaxedFtsQuery`).
  //
  // The second half of that condition is not a detail — it is measured. A word
  // channel at fusion weight lets ONE shared word outrank a document the meaning
  // half actually read, because the fused score is `1/(60+rank)` no matter how
  // good the match was: on the `TOOL-003-FILTERED-CORPUS` fixture, the question
  // `signalling across long distances with reflected sunlight` shares the ordinary
  // word `across` with 64 passages of public filler, and an ORed fallback carried
  // those passages over the heliograph the vector index ranks first. So the words
  // speak as the recall floor they are meant to be — when the meaning half has
  // nothing to say — and never as a second ranker over documents it did read.
  const match = toFtsQuery(query);
  const meaningScored = vectorHits.some((hit) => hit.score !== 0);
  let lexicalIds: string[];
  let relaxedWords = false;
  try {
    lexicalIds = match === '' ? [] : await readLexicalIds(ctx, match, pool, filters);
    if (lexicalIds.length === 0 && !meaningScored) {
      const relaxed = toRelaxedFtsQuery(query);
      if (relaxed !== '' && relaxed !== match) {
        lexicalIds = await readLexicalIds(ctx, relaxed, pool, filters);
        relaxedWords = lexicalIds.length > 0;
      }
    }
  } catch {
    return readRefusal('the passage index');
  }

  // The title channel: the documents the caller named, and the documents whose
  // titles carry a literal token of the query. `passages_fts` holds no title, and
  // a digest's title is where the date lives — so this is the only half that can
  // put `What's New Analysis — 2026-11-04` in front of 187 digests that read like
  // it. `src/search/fusion.ts` states the weights and why they dominate.
  let title: Awaited<ReturnType<typeof readTitleCandidates>>;
  try {
    title = await readTitleCandidates(
      databaseOf(ctx) as unknown as TitleDatabase,
      query,
      literalTokens(query),
      filters
    );
  } catch {
    return readRefusal('the documents table');
  }

  // The fusion: 1/(60+rank) per channel, a missing channel scoring 0. The title
  // channel is not a rank — it is a tier, added to every passage of the document
  // it promoted, because within one tier the two real channels must decide. The
  // relaxed word channel carries `FALLBACK_WORD_WEIGHT` because it is reachable
  // only when the meaning half scored nothing, and the ranks it competes with there
  // are passage-id order, not evidence.
  const fused = fusePassages({
    vectorIds: vectorHits.map((hit) => hit.id),
    lexicalIds,
    lexicalWeight: relaxedWords ? FALLBACK_WORD_WEIGHT : 1,
  });

  const passageIds = [...new Set([...fused.keys(), ...title.passageIds])];
  if (passageIds.length === 0) return emptyAnswer(scope, ctx);

  // The rows of the page's candidates were read while the leg checked which of
  // its vectors still have a passage; only the ids it did not cover are read now.
  const known = new Map<string, PassageRow>();
  for (const row of meaning.rows) known.set(passageIdOf(row), row);
  const missing = passageIds.filter((id) => !known.has(id));
  const rows: PassageRow[] = [...meaning.rows];
  if (missing.length > 0) {
    try {
      rows.push(...(await readPassageRows(ctx, missing)));
    } catch {
      return readRefusal('the documents table');
    }
  }

  // One row per document (document scope) or per source (default scope), keeping
  // the best passage's score rather than a sum. A passage of a promoted document
  // carries its document's title tier on top of its fused score.
  const best = new Map<string, RankedPassage>();
  for (const row of rows) {
    const tier = title.tiers.get(documentIdOf(row)) ?? 'none';
    const score = (fused.get(passageIdOf(row)) ?? 0) + titleWeight(tier);
    const candidate = asRankedPassage(row, score);
    const key =
      scope === 'documents'
        ? candidate.documentId
        : (candidate.sourceId ?? candidate.documentId ?? candidate.passageId);
    const current = best.get(key);
    if (current === undefined || candidate.score > current.score) best.set(key, candidate);
  }

  const ranked = [...best.entries()]
    .filter(([, row]) => matchesFilters(row, filters))
    .sort((left, right) => {
      if (right[1].score !== left[1].score) return right[1].score - left[1].score;
      // A stable tie-break, so two equal scores never answer in a different
      // order between two identical calls.
      return left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0;
    })
    .slice(0, limit);

  const results = ranked.map(([, row]) =>
    scope === 'documents' ? asDocumentRow(row) : asSourceRow(row)
  );

  if (scope !== 'documents') {
    return { results, totalResults: results.length, searchMethod: SEARCH_METHOD };
  }

  const facets = await readFacets(ctx);
  if (facets === null) return readRefusal('the documents table');
  return { results, totalResults: results.length, searchMethod: SEARCH_METHOD, facets };
};
