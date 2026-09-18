/**
 * LIB10-001 — archive-wide document facet vocabularies.
 *
 * DISTINCT non-null values per column over the WHOLE documents table, read in
 * one statement, independent of any list_documents filters (a filtered page
 * still reports the archive's full vocabulary). Sorted with the JS default
 * sort so the order never depends on database collation.
 *
 * LIB10-002 (hybrid_search facets) reuses this helper.
 */
import type { Sql } from '../db/client.ts';

export type DocumentFacets = {
  category: string[];
  researchType: string[];
  status: string[];
};

export async function readDocumentFacets(sql: Sql): Promise<DocumentFacets> {
  const rows = (await sql<{ facet: string; value: string }[]>`
    SELECT DISTINCT 'category' AS facet, category AS value FROM documents WHERE category IS NOT NULL
    UNION ALL
    SELECT DISTINCT 'researchType' AS facet, research_type AS value FROM documents WHERE research_type IS NOT NULL
    UNION ALL
    SELECT DISTINCT 'status' AS facet, status AS value FROM documents WHERE status IS NOT NULL
  `) as Array<{ facet: string; value: string }>;

  const facets: DocumentFacets = { category: [], researchType: [], status: [] };
  for (const row of rows ?? []) {
    const bucket = facets[row.facet as keyof DocumentFacets];
    if (bucket) bucket.push(row.value);
  }
  facets.category.sort();
  facets.researchType.sort();
  facets.status.sort();
  return facets;
}
