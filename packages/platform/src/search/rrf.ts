/**
 * RRF hybrid search — single-CTE fusion of pgvector HNSW KNN + FTS.
 *
 * search-3 / CAP-EMB-01 / T-DATA-013 / UC-DATA-04:
 *   Embed the query via fleet embed(..., 'query'), then issue ONE Postgres
 *   CTE that fuses HNSW cosine KNN over passages.embedding with FTS over
 *   passages.search_vector using reciprocal-rank fusion k=60
 *   (1.0/(60+rank) per leg — NEVER the old Convex 0.7/0.3 normalize-by-max).
 *
 * Passage hits are aggregated up to the source/document for display.
 */

import type { Db, Sql } from '../db/client';
import { type EmbedMode, embed as fleetEmbed } from '../inference/embed';

/** Reciprocal-rank constant (Cormack et al.). NEVER normalize-by-max. */
export const RRF_K = 60;

/** Qwen3-Embedding dimension — reject any other length. */
export const EMBEDDING_DIM = 1024;

export type EmbedFn = (text: string, mode: EmbedMode) => Promise<number[]>;

export type RrfHybridSearchOptions = {
  query: string;
  /** Max document-level results (default 10). */
  limit?: number;
  /**
   * Optional embed override. Production / integration tests leave this unset
   * so the shared fleet embed() helper is used (QUERY mode).
   */
  embed?: EmbedFn;
  /** Candidate pool size per leg before fusion (default max(limit*5, 50)). */
  candidateLimit?: number;
};

export type RrfSearchResultItem = {
  _id: string;
  title?: string;
  content?: string;
  score?: number;
  /** Best-matching passage id (source-level aggregation still exposes it). */
  passage_id?: string;
  document_id?: string | null;
  /** Alias of score — explicit RRF sum of 1/(k+rank) legs. */
  rrf_score?: number;
};

export type RrfHybridSearchResult = {
  results: RrfSearchResultItem[];
  totalResults: number;
  searchMethod: 'rrf';
};

/**
 * WHERE predicates on the joined documents row (FR-BFF-11 filters; LIB10-002
 * widened to the full four-key chip set — category, researchType, status,
 * isPublic with COALESCE semantics on the NULLable is_public column).
 */
export type RrfDocumentFilters = {
  category?: string;
  researchType?: string;
  status?: string;
  isPublic?: boolean;
};

export type RrfDocumentSearchResultItem = RrfSearchResultItem & {
  /** Joined documents columns — Library row fields. */
  category?: string;
  status?: string;
  is_public?: boolean;
  updated_at?: string;
  research_type?: string;
};

export type RrfDocumentSearchOptions = RrfHybridSearchOptions & {
  /** Filters apply INSIDE the SQL (WHERE on the joined documents row). */
  filters?: RrfDocumentFilters;
};

export type RrfDocumentSearchResult = {
  results: RrfDocumentSearchResultItem[];
  totalResults: number;
  searchMethod: 'rrf';
};

function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}

type RawRrfRow = {
  _id: string;
  title: string | null;
  content: string | null;
  score: number | string;
  passage_id: string;
  document_id: string | null;
};

/**
 * Hybrid retrieval: fleet QUERY embed → single CTE (vec FULL OUTER JOIN fts)
 * → document/source aggregation → top-k by RRF score.
 *
 * Empty legs are fine: COALESCE(1.0/(60+rank), 0) keeps single-leg hits.
 * Empty result set resolves to { results: [], totalResults: 0, searchMethod: 'rrf' }.
 */
export async function rrfHybridSearch(
  _db: Db,
  sql: Sql,
  options: RrfHybridSearchOptions
): Promise<RrfHybridSearchResult> {
  const query = options.query?.trim() ?? '';
  if (!query) {
    return { results: [], totalResults: 0, searchMethod: 'rrf' };
  }

  const limit = Math.max(1, options.limit ?? 10);
  const candidateLimit = Math.max(options.candidateLimit ?? limit * 5, 50);
  const embedFn: EmbedFn = options.embed ?? ((text, mode) => fleetEmbed(text, mode));

  // MUST embed in QUERY mode (prefixPolicy.query) before the SQL leg.
  const queryVector = await embedFn(query, 'query');
  if (!Array.isArray(queryVector) || queryVector.length !== EMBEDDING_DIM) {
    throw new Error(
      `rrfHybridSearch: query embedding dimension mismatch: got ${
        Array.isArray(queryVector) ? queryVector.length : 0
      }, expected ${EMBEDDING_DIM}`
    );
  }
  if (queryVector.every((v) => v === 0)) {
    throw new Error('rrfHybridSearch: refused all-zero query embedding');
  }

  const vectorLiteral = toVectorLiteral(queryVector);

  // ONE round-trip: vector KNN + FTS fused via 1.0/(60+rank) inside a single CTE.
  // NEVER two sequential SQL statements. NEVER 0.7/0.3 normalize-by-max.
  const rows = await sql<RawRrfRow[]>`
    WITH vec AS (
      SELECT
        p.id,
        p.source_id,
        p.document_id,
        p.text,
        ROW_NUMBER() OVER (
          ORDER BY p.embedding <=> ${vectorLiteral}::vector
        ) AS rank
      FROM passages p
      WHERE p.embedding IS NOT NULL
      ORDER BY p.embedding <=> ${vectorLiteral}::vector
      LIMIT ${candidateLimit}
    ),
    fts AS (
      SELECT
        p.id,
        p.source_id,
        p.document_id,
        p.text,
        ROW_NUMBER() OVER (
          ORDER BY ts_rank_cd(
            p.search_vector,
            websearch_to_tsquery('english', ${query})
          ) DESC
        ) AS rank
      FROM passages p
      WHERE p.search_vector @@ websearch_to_tsquery('english', ${query})
      ORDER BY ts_rank_cd(
        p.search_vector,
        websearch_to_tsquery('english', ${query})
      ) DESC
      LIMIT ${candidateLimit}
    ),
    fused AS (
      SELECT
        COALESCE(v.id, f.id) AS passage_id,
        COALESCE(v.source_id, f.source_id) AS source_id,
        COALESCE(v.document_id, f.document_id) AS document_id,
        COALESCE(v.text, f.text) AS text,
        COALESCE(1.0 / (${RRF_K} + v.rank), 0)
          + COALESCE(1.0 / (${RRF_K} + f.rank), 0) AS rrf_score
      FROM vec v
      FULL OUTER JOIN fts f ON v.id = f.id
    ),
    doc_best AS (
      SELECT
        f.passage_id,
        f.source_id,
        f.document_id,
        f.text,
        f.rrf_score,
        ROW_NUMBER() OVER (
          PARTITION BY COALESCE(
            f.source_id::text,
            f.document_id,
            f.passage_id::text
          )
          ORDER BY f.rrf_score DESC
        ) AS rn
      FROM fused f
    )
    SELECT
      COALESCE(s.id::text, d.source_id::text, d.passage_id::text) AS _id,
      s.title AS title,
      d.text AS content,
      d.rrf_score AS score,
      d.passage_id::text AS passage_id,
      d.document_id AS document_id
    FROM doc_best d
    LEFT JOIN sources s ON s.id = d.source_id
    WHERE d.rn = 1
    ORDER BY d.rrf_score DESC
    LIMIT ${limit}
  `;

  const results: RrfSearchResultItem[] = (rows ?? []).map((row) => {
    const score = typeof row.score === 'number' ? row.score : Number(row.score);
    return {
      _id: row._id,
      title: row.title ?? undefined,
      content: row.content ?? undefined,
      score: Number.isFinite(score) ? score : 0,
      rrf_score: Number.isFinite(score) ? score : 0,
      passage_id: row.passage_id,
      document_id: row.document_id,
    };
  });

  return {
    results,
    totalResults: results.length,
    searchMethod: 'rrf',
  };
}

type RawRrfDocumentRow = {
  _id: string;
  title: string | null;
  content: string | null;
  score: number | string;
  passage_id: string;
  document_id: string;
  category: string | null;
  status: string | null;
  is_public: boolean | null;
  updated_at: Date | string | null;
  research_type: string | null;
};

/**
 * Document-scoped sibling of rrfHybridSearch (FR-BFF-11 / LIB09-001).
 *
 * Same single-CTE RRF discipline — NEVER two sequential SQL statements, NEVER
 * 0.7/0.3 normalize-by-max, same k=60 fusion — with the document extension:
 *   - both legs constrain to document_id IS NOT NULL,
 *   - doc_best partitions by document_id (one row per document),
 *   - the final SELECT emits _id = document id and LEFT JOINs the documents
 *     row (title/category/status/is_public/updated_at/research_type),
 *   - content stays the best passage's text (body-derived snippet),
 *   - filters are WHERE predicates on the joined row INSIDE the SQL — never
 *     post-query list filtering (the risk-#9 forbidden workaround).
 *
 * Empty / whitespace query resolves to an empty result without SQL.
 */
export async function rrfHybridDocumentSearch(
  _db: Db,
  sql: Sql,
  options: RrfDocumentSearchOptions
): Promise<RrfDocumentSearchResult> {
  const query = options.query?.trim() ?? '';
  if (!query) {
    return { results: [], totalResults: 0, searchMethod: 'rrf' };
  }

  const limit = Math.max(1, options.limit ?? 10);
  const candidateLimit = Math.max(options.candidateLimit ?? limit * 5, 50);
  const embedFn: EmbedFn = options.embed ?? ((text, mode) => fleetEmbed(text, mode));

  // MUST embed in QUERY mode (prefixPolicy.query) before the SQL leg.
  const queryVector = await embedFn(query, 'query');
  if (!Array.isArray(queryVector) || queryVector.length !== EMBEDDING_DIM) {
    throw new Error(
      `rrfHybridDocumentSearch: query embedding dimension mismatch: got ${
        Array.isArray(queryVector) ? queryVector.length : 0
      }, expected ${EMBEDDING_DIM}`
    );
  }
  if (queryVector.every((v) => v === 0)) {
    throw new Error('rrfHybridDocumentSearch: refused all-zero query embedding');
  }

  const vectorLiteral = toVectorLiteral(queryVector);
  const filterCategory =
    typeof options.filters?.category === 'string' ? options.filters.category : null;
  const filterResearchType =
    typeof options.filters?.researchType === 'string' ? options.filters.researchType : null;
  const filterStatus = typeof options.filters?.status === 'string' ? options.filters.status : null;
  const filterIsPublic =
    typeof options.filters?.isPublic === 'boolean' ? options.filters.isPublic : null;
  const hasFilters =
    filterCategory !== null ||
    filterResearchType !== null ||
    filterStatus !== null ||
    filterIsPublic !== null;

  // ONE round-trip: vec + fts fused via 1.0/(60+rank), partitioned per
  // document, joined to documents, filtered inside the statement.
  //
  // LIB10-002: with ANY filter entry present, BOTH candidate legs read from
  // one MATERIALIZED filtered-passages CTE — the predicates run BEFORE the
  // candidate LIMIT, so a narrow cell that loses every global top-candidate
  // race is still returned whole (recall 1 while the filtered passage count
  // stays at or below candidateLimit). The MATERIALIZED fence is load-bearing
  // under enable_seqscan=off: it keeps the planner from reaching for
  // passages_embedding_hnsw (hnsw.ef_search default 40 < candidateLimit 50)
  // and post-filtering the index scan below k rows.
  // ponytail: exact scan over the filtered subset — upgrade to
  // hnsw.iterative_scan if filtered subsets outgrow roughly 50k passages.
  // With NO filter entries the statement below is byte-identical to the
  // pre-LIB10-002 unfiltered statement (never re-shape it).
  let rows: RawRrfDocumentRow[];
  if (hasFilters) {
    rows = await sql<RawRrfDocumentRow[]>`
      WITH filtered_passages AS MATERIALIZED (
        SELECT
          p.id,
          p.document_id,
          p.text,
          p.embedding,
          p.search_vector
        FROM passages p
        INNER JOIN documents d ON d.id::text = p.document_id
        WHERE (${filterCategory}::text IS NULL OR d.category = ${filterCategory})
          AND (${filterResearchType}::text IS NULL OR d.research_type = ${filterResearchType})
          AND (${filterStatus}::text IS NULL OR d.status = ${filterStatus})
          AND (${filterIsPublic}::boolean IS NULL OR COALESCE(d.is_public, false) = ${filterIsPublic})
      ),
      vec AS (
        SELECT
          fp.id,
          fp.document_id,
          fp.text,
          ROW_NUMBER() OVER (
            ORDER BY fp.embedding <=> ${vectorLiteral}::vector
          ) AS rank
        FROM filtered_passages fp
        WHERE fp.embedding IS NOT NULL
        ORDER BY fp.embedding <=> ${vectorLiteral}::vector
        LIMIT ${candidateLimit}
      ),
      fts AS (
        SELECT
          fp.id,
          fp.document_id,
          fp.text,
          ROW_NUMBER() OVER (
            ORDER BY ts_rank_cd(
              fp.search_vector,
              websearch_to_tsquery('english', ${query})
            ) DESC
          ) AS rank
        FROM filtered_passages fp
        WHERE fp.search_vector @@ websearch_to_tsquery('english', ${query})
        ORDER BY ts_rank_cd(
          fp.search_vector,
          websearch_to_tsquery('english', ${query})
        ) DESC
        LIMIT ${candidateLimit}
      ),
      fused AS (
        SELECT
          COALESCE(v.id, f.id) AS passage_id,
          COALESCE(v.document_id, f.document_id) AS document_id,
          COALESCE(v.text, f.text) AS text,
          COALESCE(1.0 / (${RRF_K} + v.rank), 0)
            + COALESCE(1.0 / (${RRF_K} + f.rank), 0) AS rrf_score
        FROM vec v
        FULL OUTER JOIN fts f ON v.id = f.id
      ),
      doc_best AS (
        SELECT
          f.passage_id,
          f.document_id,
          f.text,
          f.rrf_score,
          ROW_NUMBER() OVER (
            PARTITION BY f.document_id
            ORDER BY f.rrf_score DESC
          ) AS rn
        FROM fused f
      )
      SELECT
        db.document_id AS _id,
        d.title AS title,
        db.text AS content,
        db.rrf_score AS score,
        db.passage_id::text AS passage_id,
        db.document_id AS document_id,
        d.category AS category,
        d.status AS status,
        COALESCE(d.is_public, false) AS is_public,
        d.updated_at AS updated_at,
        d.research_type AS research_type
      FROM doc_best db
      LEFT JOIN documents d ON d.id::text = db.document_id
      WHERE db.rn = 1
      ORDER BY db.rrf_score DESC
      LIMIT ${limit}
    `;
  } else {
    rows = await sql<RawRrfDocumentRow[]>`
    WITH vec AS (
      SELECT
        p.id,
        p.document_id,
        p.text,
        ROW_NUMBER() OVER (
          ORDER BY p.embedding <=> ${vectorLiteral}::vector
        ) AS rank
      FROM passages p
      WHERE p.embedding IS NOT NULL
        AND p.document_id IS NOT NULL
      ORDER BY p.embedding <=> ${vectorLiteral}::vector
      LIMIT ${candidateLimit}
    ),
    fts AS (
      SELECT
        p.id,
        p.document_id,
        p.text,
        ROW_NUMBER() OVER (
          ORDER BY ts_rank_cd(
            p.search_vector,
            websearch_to_tsquery('english', ${query})
          ) DESC
        ) AS rank
      FROM passages p
      WHERE p.document_id IS NOT NULL
        AND p.search_vector @@ websearch_to_tsquery('english', ${query})
      ORDER BY ts_rank_cd(
        p.search_vector,
        websearch_to_tsquery('english', ${query})
      ) DESC
      LIMIT ${candidateLimit}
    ),
    fused AS (
      SELECT
        COALESCE(v.id, f.id) AS passage_id,
        COALESCE(v.document_id, f.document_id) AS document_id,
        COALESCE(v.text, f.text) AS text,
        COALESCE(1.0 / (${RRF_K} + v.rank), 0)
          + COALESCE(1.0 / (${RRF_K} + f.rank), 0) AS rrf_score
      FROM vec v
      FULL OUTER JOIN fts f ON v.id = f.id
    ),
    doc_best AS (
      SELECT
        f.passage_id,
        f.document_id,
        f.text,
        f.rrf_score,
        ROW_NUMBER() OVER (
          PARTITION BY f.document_id
          ORDER BY f.rrf_score DESC
        ) AS rn
      FROM fused f
    )
    SELECT
      db.document_id AS _id,
      d.title AS title,
      db.text AS content,
      db.rrf_score AS score,
      db.passage_id::text AS passage_id,
      db.document_id AS document_id,
      d.category AS category,
      d.status AS status,
      d.is_public AS is_public,
      d.updated_at AS updated_at,
      d.research_type AS research_type
    FROM doc_best db
    LEFT JOIN documents d ON d.id::text = db.document_id
    WHERE db.rn = 1
      AND (${filterCategory}::text IS NULL OR d.category = ${filterCategory})
      AND (${filterStatus}::text IS NULL OR d.status = ${filterStatus})
    ORDER BY db.rrf_score DESC
    LIMIT ${limit}
  `;
  }

  const results: RrfDocumentSearchResultItem[] = (rows ?? []).map((row) => {
    const score = typeof row.score === 'number' ? row.score : Number(row.score);
    const numericScore = Number.isFinite(score) ? score : 0;
    return {
      _id: row._id,
      title: row.title ?? undefined,
      content: row.content ?? undefined,
      score: numericScore,
      rrf_score: numericScore,
      passage_id: row.passage_id,
      document_id: row.document_id,
      category: row.category ?? undefined,
      status: row.status ?? undefined,
      is_public: row.is_public ?? undefined,
      updated_at:
        row.updated_at instanceof Date
          ? row.updated_at.toISOString()
          : (row.updated_at ?? undefined),
      research_type: row.research_type ?? undefined,
    };
  });

  return {
    results,
    totalResults: results.length,
    searchMethod: 'rrf',
  };
}
