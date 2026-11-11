/**
 * TOOL-003's title channel: the documents the caller named, or whose titles carry
 * the literal token the caller typed.
 *
 * Why this channel exists, measured on the live rehearsal archive: the word half
 * reads `passages_fts`, which indexes a passage's text and situating header and
 * NOT its document's title, and a digest's title is where the date lives
 * (`What's New Analysis — 2026-11-04`). `latest AI tooling digest for 2026-11-04`
 * therefore answered 0 rows from the word half, and the meaning half ranked 187
 * near-identical digests with a date-blind embedding: the right digest was not in
 * the first 100. The date, alone, matched 4 passage rows — so the token is
 * discriminative, and the title is where it is spelled.
 *
 * The rules this module keeps:
 *
 * - Titles are read from `documents`, not from an FTS5 index. `passages_fts` is
 *   external-content over `passages` and cannot carry a joined column, and a new
 *   virtual table would be a schema change this fix does not need: the archive
 *   holds one row per document, so the literal is matched as a substring of the
 *   lowercased title, which is also the only way to compare a typed date —
 *   `2026-11-04`, hyphens included — against a title, whereas FTS5 would compare
 *   the tokenized `2026 11 04` and match every digest that merely mentions the
 *   day in prose.
 * - Three tiers, in the caller's own words: `exact` when the query IS the
 *   document id or IS the whole title (one document is named, so that document
 *   answers first), `literal` when the title contains a literal token of the
 *   query, `none` otherwise. The weights live in `fusion.ts` and dominate both
 *   other channels.
 * - The tier is per DOCUMENT and every one of that document's passages carries
 *   it, because the grouping rule keeps a document's best passage: a bonus that
 *   reached only some passages would make a document's rank depend on which of
 *   its passages happened to be the best one.
 * - The reads are bounded. At most `MAX_TITLE_DOCUMENTS` documents join the tier,
 *   and at most `MAX_PASSAGES_PER_DOCUMENT` passages per document are offered as
 *   candidates — a bound on the request budget, never a bound on the document: a
 *   document that joins the tier is present through any of its passages.
 * - The filters are applied HERE as well as after the join: a filtered search
 *   must not spend its title slots on documents the answer will drop anyway.
 *   `isPublic` is applied in SQL too, because this read is on `documents` itself.
 * - Every value is a bound parameter. No query text, literal or filter ever
 *   reaches SQL as a string.
 *
 * This module imports nothing from the Workers runtime: the D1 slice it needs is
 * declared here, the same local-slice discipline `auth.ts`, `documents.ts` and
 * `hybrid.ts` each keep over the same binding.
 */

/**
 * How a document joined the title channel.
 *
 * `exact` — the query is that document's id, or its whole title.
 * `literal` — the document's title contains a literal token of the query.
 * `none` — it did not join.
 */
export type TitleTier = 'none' | 'exact' | 'literal';

/** The filters a title read admits, in the door's own shape. */
export type TitleFilters = {
  readonly category?: string;
  readonly researchType?: string;
  readonly status?: string;
  readonly isPublic?: boolean;
};

/** The most documents one search may promote to the title tier. */
export const MAX_TITLE_DOCUMENTS = 20;

/** The most passages one promoted document may offer as candidates. */
export const MAX_PASSAGES_PER_DOCUMENT = 20;

/** What the channel answered: each document's tier, and the passages to score. */
export type TitleCandidates = {
  /** Document id → tier. A document with no entry was not promoted. */
  readonly tiers: ReadonlyMap<string, TitleTier>;
  /** The promoted documents' passages, in id order per document. */
  readonly passageIds: readonly string[];
};

/** One prepared statement as this module binds and reads it: D1's `all()` result. */
type TitlePreparedStatement = {
  bind(...values: readonly unknown[]): TitlePreparedStatement;
  all<T>(): Promise<{ readonly results?: readonly T[] }>;
};

/** The D1 slice the channel reads through. */
export type TitleDatabase = {
  prepare(sql: string): TitlePreparedStatement;
};

/** One row of the title read. */
type TitleRow = {
  readonly documentId: unknown;
  readonly tier: unknown;
};

/** One row of the promoted passages' read. */
type PromotedPassageRow = {
  readonly passageId: unknown;
  readonly documentId: unknown;
};

/** `?n` for the nth parameter, 1-based. */
function param(index: number): string {
  return `?${String(index)}`;
}

/**
 * The promoted-document read.
 *
 * `?1` is the query as the caller sent it, `?2`… are the query's literal tokens,
 * then the four filters in the order `category`, `researchType`, `status`,
 * `isPublic`, and last the document cap. The identity tests are the first two:
 * an id and a whole title are the two ways a caller names exactly one document.
 */
export function selectTitleMatchesSql(literalCount: number): string {
  // `?1` and `?2` are both the query — the id test and the whole-title test — so
  // the literals start at `?3` and the filters start after them.
  const firstLiteral = 3;
  const filterBase = firstLiteral + literalCount;
  const literalClauses = Array.from(
    { length: literalCount },
    (_, index) => `instr(lower(d.title), ${param(firstLiteral + index)}) > 0`
  );
  const matched = [`d.id = ?1`, `lower(trim(d.title)) = lower(trim(?2))`, ...literalClauses];
  return `SELECT d.id AS documentId,
       CASE
         WHEN d.id = ?1 THEN 'exact'
         WHEN lower(trim(d.title)) = lower(trim(?2)) THEN 'exact'
         ELSE 'literal'
       END AS tier
  FROM documents d
 WHERE (${param(filterBase)} IS NULL OR d.category = ${param(filterBase)})
   AND (${param(filterBase + 1)} IS NULL OR d.research_type = ${param(filterBase + 1)})
   AND (${param(filterBase + 2)} IS NULL OR d.status = ${param(filterBase + 2)})
   AND (${param(filterBase + 3)} IS NULL OR COALESCE(d.is_public, 0) = ${param(filterBase + 3)})
   AND (${matched.join('\n     OR ')})
 ORDER BY CASE
            WHEN d.id = ?1 THEN 0
            WHEN lower(trim(d.title)) = lower(trim(?2)) THEN 1
            ELSE 2
          END ASC,
          d.id ASC
 LIMIT ${param(filterBase + 4)}`;
}

/**
 * The promoted documents' passages, capped per document.
 *
 * The window function is what makes the cap fair: the first
 * `MAX_PASSAGES_PER_DOCUMENT` passages of EACH promoted document are offered, so a
 * document with many passages cannot eat another document's candidates and no
 * promoted document is ever left out of the fusion.
 */
export function selectPromotedPassagesSql(documentCount: number): string {
  const placeholders = Array.from({ length: documentCount }, (_, index) => param(index + 1)).join(
    ', '
  );
  const filterBase = documentCount + 1;
  return `WITH ranked AS (
  SELECT p.id AS passageId,
         p.document_id AS documentId,
         ROW_NUMBER() OVER (PARTITION BY p.document_id ORDER BY p.id ASC) AS n
    FROM passages p
    JOIN documents d ON d.id = p.document_id
   WHERE p.document_id IN (${placeholders})
     AND (${param(filterBase)} IS NULL OR d.category = ${param(filterBase)})
     AND (${param(filterBase + 1)} IS NULL OR d.research_type = ${param(filterBase + 1)})
     AND (${param(filterBase + 2)} IS NULL OR d.status = ${param(filterBase + 2)})
     AND (${param(filterBase + 3)} IS NULL OR COALESCE(d.is_public, 0) = ${param(filterBase + 3)})
)
SELECT passageId, documentId FROM ranked WHERE n <= ${param(filterBase + 4)}`;
}

/** The filter values in the order both statements bind them. */
function filterValues(filters: TitleFilters): readonly unknown[] {
  return [
    filters.category ?? null,
    filters.researchType ?? null,
    filters.status ?? null,
    filters.isPublic === undefined ? null : filters.isPublic ? 1 : 0,
  ];
}

/** One stored tier as the type reads it; anything else is not a promotion. */
function asTier(value: unknown): TitleTier {
  return value === 'exact' ? 'exact' : value === 'literal' ? 'literal' : 'none';
}

/**
 * The title channel's answer for one query.
 *
 * A query with no literal token still reads: the caller may have typed a document
 * id or a whole title, and those are matched by identity whether or not anything
 * in them looks like a date.
 */
export async function readTitleCandidates(
  db: TitleDatabase,
  query: string,
  literals: readonly string[],
  filters: TitleFilters
): Promise<TitleCandidates> {
  const matchRows = (
    await db
      .prepare(selectTitleMatchesSql(literals.length))
      .bind(query, query, ...literals, ...filterValues(filters), MAX_TITLE_DOCUMENTS)
      .all<TitleRow>()
  ).results;

  const tiers = new Map<string, TitleTier>();
  for (const row of matchRows ?? []) {
    const documentId = typeof row.documentId === 'string' ? row.documentId : '';
    const tier = asTier(row.tier);
    if (documentId === '' || tier === 'none') continue;
    const current = tiers.get(documentId);
    if (current === 'exact') continue;
    tiers.set(documentId, tier);
  }
  if (tiers.size === 0) return { tiers, passageIds: [] };

  const documentIds = [...tiers.keys()];
  const passageRows = (
    await db
      .prepare(selectPromotedPassagesSql(documentIds.length))
      .bind(...documentIds, ...filterValues(filters), MAX_PASSAGES_PER_DOCUMENT)
      .all<PromotedPassageRow>()
  ).results;

  const passageIds: string[] = [];
  for (const row of passageRows ?? []) {
    const passageId = typeof row.passageId === 'string' ? row.passageId : '';
    if (passageId !== '') passageIds.push(passageId);
  }
  return { tiers, passageIds };
}
