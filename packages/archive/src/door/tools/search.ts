/**
 * DOOR-011 — `search_fts`, served from the FTS5 passage index.
 *
 * The pre-split device answered this tool from Postgres
 * (`packages/platform/src/mcp/executor.ts:1441-1456`):
 * `websearch_to_tsquery` over `documents.search_vector`, `limit` default 20
 * and cap 100, one row per document keyed `_id`, `title`, `content` and
 * `score` (`:147-160`). This module ports the same shape onto the archive's
 * FTS5 index over passages (`migrations/0001_door_v1.sql`), which DOOR-010's
 * save fills through the `passages_fts` triggers.
 *
 * The rules this module keeps:
 *
 * - One result per document, never one per passage. The FTS5 rows are ranked
 *   in an inner query (`rowid`, `rank`) and grouped by document outside it:
 *   an FTS5 auxiliary value such as `rank` cannot be read inside an aggregate,
 *   so the CTE carries it and `-MIN(h.rank)` collapses a document's passages
 *   to its best score. FTS5 `rank` is negative and lower is better, so its
 *   negation is higher-is-better, as `ts_rank` was on the device.
 * - The caller's text reaches SQLite only as a bound parameter, never spliced
 *   into SQL. Before binding it is turned into a safe FTS5 query the way the
 *   device's `websearch_to_tsquery` answered odd text: split on whitespace,
 *   strip every double quote, drop empty terms, wrap each term in double
 *   quotes. `Cape "Sorrel` becomes `"Cape" "Sorrel"` and answers; a raw
 *   unbalanced quote would be an FTS5 syntax error, so the quoting is the
 *   promise, and the query itself is answered without running when no term
 *   survives.
 * - A database fault is a named refusal whose text carries no database
 *   message: no answer ever holds `fts5: syntax error` or `SQLITE_ERROR`.
 * - The answer object (`results`, `totalResults`) is placed by the door's one
 *   placement helper (`endpoint.ts`): `structuredContent` plus canonical JSON
 *   text.
 */
import { z } from 'zod';
import { significantTerms } from '../../search/fusion';
import { refusal, toolFailure } from '../errors';
import type { DoorToolContext, DoorToolHandler } from './documents';

/** The `limit` a search without one runs, as the device answered. */
export const DEFAULT_SEARCH_LIMIT = 20;

/** The `limit` no search may exceed, as the device answered. */
export const MAX_SEARCH_LIMIT = 100;

/**
 * `search_fts` input: the device's query/limit shape, kept equal to the
 * pre-split capture (`tests/harness/pre-split/tools.json`, `search_fts`).
 */
export const searchFtsInputSchema = z.object({
  query: z.string().min(1),
  limit: z.number().int().positive().optional(),
});

/**
 * One passage hit as the CTE returns it: the FTS5 row key, its document, and
 * its rank. D1 returns these as strings and a number.
 */
type PassageHitRow = {
  readonly _id: unknown;
  readonly title: unknown;
  readonly content: unknown;
  readonly score: unknown;
};

/**
 * One search hit as the device's `asSearchResultRow` shaped it
 * (`executor.ts:147-160`): `_id` required, `title` only when a non-empty
 * string, `content` only when a string, `score` always numeric.
 */
function asSearchHit(row: PassageHitRow): {
  _id: string;
  title?: string;
  content?: string;
  score: number;
} {
  const score = Number(row.score);
  return {
    _id: String(row._id ?? ''),
    ...(typeof row.title === 'string' && row.title.length > 0 ? { title: row.title } : {}),
    ...(typeof row.content === 'string' ? { content: row.content } : {}),
    score: Number.isFinite(score) ? score : 0,
  };
}

/**
 * Turns the caller's text into a safe FTS5 query: split on whitespace, remove
 * every double quote, drop empty terms, wrap each term in double quotes and
 * join the terms with spaces. Text that leaves no term returns the empty
 * string, and the handler answers without running a query.
 */
export function toFtsQuery(text: string): string {
  return text
    .split(/\s+/)
    .map((term) => term.replaceAll('"', ''))
    .filter((term) => term.length > 0)
    .map((term) => `"${term}"`)
    .join(' ');
}

/**
 * The same text as a RELAXED FTS5 query: the significant terms, each quoted, joined
 * by `OR`.
 *
 * Adjacent quoted terms are ANDed, so `toFtsQuery` answers only a query whose every
 * word sits in ONE passage — which is the right first question, and the wrong only
 * question. A natural-language question spreads its words across a document, so the
 * ANDed query answers NOTHING for it, and "no passage holds every word" is a recall
 * failure rather than an empty archive. `hybrid_search` therefore asks with
 * `toFtsQuery` first and asks with this only when that answered nothing AND the
 * meaning half has no score to offer — because a word channel at fusion weight lets
 * one shared ordinary word outrank a document the vector index read (the measured
 * `TOOL-003-FILTERED-CORPUS` answer), and the words are a recall floor, not a
 * second ranker. `hybrid.ts` states that condition where it decides it.
 *
 * Function words are dropped (`significantTerms`, `src/search/fusion.ts`) because
 * ORing `for` or `the` would summon every passage; FTS5's own bm25 `rank` then does
 * the rest of the work, because its inverse document frequency weights a term by how
 * few rows hold it — the "drop to the rarest terms" rule, computed by the index. A
 * query made only of function words keeps its own words, so the fallback never
 * answers nothing for a reason the caller cannot see.
 *
 * Quoting is the promise, exactly as in `toFtsQuery`: the terms come from
 * `significantTerms`, which already removed every double quote, so the result is
 * always a legal FTS5 expression.
 */
export function toRelaxedFtsQuery(text: string): string {
  return significantTerms(text)
    .map((term) => `"${term}"`)
    .join(' OR ');
}

/**
 * The search: rank the matching passages in a CTE, join to their documents,
 * and group by document so one document answers once. Two bound parameters
 * only — the quoted query and the limit — never the caller's text itself.
 */
export const SELECT_SEARCH_SQL = `WITH hits AS (SELECT rowid, rank FROM passages_fts WHERE passages_fts MATCH ?)
SELECT d.id AS _id, d.title, d.content, -MIN(h.rank) AS score
FROM hits h JOIN passages p ON p.rowid = h.rowid JOIN documents d ON d.id = p.document_id
GROUP BY d.id ORDER BY score DESC, d.created_at DESC LIMIT ?`;

/**
 * One prepared statement as this module binds and reads it: D1's `all()`
 * result. The shared document slice (`documents.ts`) declares `first` and
 * `run` but not `all`, and that file is another wave's write scope, so the
 * search declares the one method it needs — the same local-slice discipline
 * `auth.ts` and `documents.ts` each keep over the same binding.
 */
type SearchPreparedStatement = {
  bind(...values: readonly unknown[]): SearchPreparedStatement;
  all<T>(): Promise<{ readonly results?: readonly T[] }>;
};

/** The D1 slice the search reads through. */
type SearchDatabase = {
  prepare(sql: string): SearchPreparedStatement;
};

/** `search_fts`: the passage index's answer, one row per document. */
export const searchFts: DoorToolHandler = async (
  input: unknown,
  ctx: DoorToolContext
): Promise<unknown> => {
  const parsed = searchFtsInputSchema.safeParse(input);
  if (!parsed.success) {
    return toolFailure(
      refusal(
        'INVALID_ARGUMENT',
        `search_fts needs a non-empty query: ${parsed.error.message}`,
        'Send {query} as a non-empty string; limit is an optional positive integer.'
      )
    );
  }

  const match = toFtsQuery(parsed.data.query);
  if (match === '') {
    // No term survived the quoting: the device answered such text with an
    // empty result, and so does the door, without running a query.
    return { results: [], totalResults: 0 };
  }
  const limit = Math.min(parsed.data.limit ?? DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT);

  // The real D1 binding carries `all()`; the shared document slice simply does
  // not declare it (`endpoint.ts` casts the same binding to its own union).
  const db = ctx.db as unknown as SearchDatabase;
  let rows: readonly PassageHitRow[];
  try {
    const answer = await db.prepare(SELECT_SEARCH_SQL).bind(match, limit).all<PassageHitRow>();
    rows = answer.results ?? [];
  } catch {
    // The caller's text is bound, so an error here is a door-side fault and
    // its database text names the door's internals: the refusal states the
    // failure and carries no database message at all.
    return toolFailure(
      refusal(
        'SEARCH_FAILED',
        'the search could not be answered from the passage index',
        'Retry the search. If it fails again, the D1 binding is the cause.'
      )
    );
  }

  const results = rows.map(asSearchHit);
  return { results, totalResults: results.length };
};
