import { z } from 'zod';
import {
  documentFacetsSchema,
  documentFiltersSchema,
  SearchResultItemSchema,
  SearchResultsOutputSchema,
} from './common.ts';

export const searchFtsInputSchema = z.object({
  query: z.string().min(1),
  limit: z.number().int().positive().optional(),
});

export const searchFtsOutputSchema = SearchResultsOutputSchema;

export const searchVectorInputSchema = z.object({
  embedding: z.array(z.number()),
  limit: z.number().int().positive().optional(),
});

export const searchVectorOutputSchema = SearchResultsOutputSchema;

/**
 * hybrid_search input (FR-BFF-11 / LIB09-001).
 *
 * ADDITIVE ONLY: scope omitted / 'sources' keeps the pre-change wire behavior
 * byte-identical. scope:'documents' routes the document-scoped RRF sibling;
 * filters are WHERE predicates on the joined documents row and are legal ONLY
 * with scope:'documents' (the executor rejects the loud-combination named
 * error — never a silent strip).
 *
 * The 512-char query cap tightens an unbounded field: over-cap input fails
 * Zod cleanly before any SQL round trip (verified callers all send short
 * queries, so no consumer breaks). Top-level unknown keys (the packages/mcp
 * stdio caller's {query, limit, category} shape) stay Zod-stripped exactly
 * as before.
 */
export const hybridSearchScopeSchema = z.enum(['sources', 'documents']);

/**
 * LIB10-002: the nested filters object IS list_documents' strict
 * documentFiltersSchema (LIB10-001) — all four chip keys (category,
 * researchType, status, isPublic). Unknown nested keys are refused by the
 * MCP SDK's Zod gate with `Unrecognized key: "<key>" at filters`, never
 * silently stripped. The top-level input object stays in strip mode so the
 * packages/mcp stdio caller's {query, limit, category} shape keeps working.
 */
export const hybridSearchFiltersSchema = documentFiltersSchema;

export const hybridSearchInputSchema = z.object({
  query: z.string().min(1).max(512),
  limit: z.number().int().positive().optional(),
  scope: hybridSearchScopeSchema.optional(),
  filters: hybridSearchFiltersSchema.optional(),
});

export const hybridSearchOutputSchema = z.object({
  results: z.array(SearchResultItemSchema),
  totalResults: z.number().int(),
  searchMethod: z.string().optional(),
  /** LIB10-002: archive-wide facet vocabularies — scope:'documents' answers only. */
  facets: documentFacetsSchema.optional(),
});
