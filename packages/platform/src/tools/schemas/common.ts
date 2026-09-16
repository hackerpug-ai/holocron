/**
 * Shared Zod primitives for the platform tool registry.
 * No z.any() — use z.unknown() for open values.
 */
import { z } from 'zod';

export const SourceTypeEnum = z.enum([
  'youtube',
  'newsletter',
  'changelog',
  'reddit',
  'ebay',
  'whats-new',
  'github',
]);

export const ToolSourceTypeEnum = z.enum([
  'github',
  'npm',
  'pypi',
  'website',
  'cargo',
  'go',
  'other',
]);

export const ToolCategoryEnum = z.enum([
  'libraries',
  'cli',
  'framework',
  'service',
  'database',
  'tool',
]);

export const ToolStatusEnum = z.enum(['complete', 'draft', 'archived']);

/** Open JSON object (metadata bags) — never z.any(). */
export const JsonRecordSchema = z.record(z.string(), z.unknown());

/**
 * Generic document / result row used by search tools.
 *
 * LIB09-001 (FR-BFF-11): the optional Library-row fields below are carried
 * ONLY by hybrid_search scope:'documents' rows — every other consumer (and
 * the scope-omitted / scope:'sources' paths) omits them, so strict parses of
 * pre-change payloads are unaffected. Schema declaration and executor
 * emission landed in the SAME change; the executor never emits an undeclared
 * field (strictOutputParse in the production tool audit fails those).
 */
export const SearchResultItemSchema = z.object({
  _id: z.string(),
  title: z.string().optional(),
  score: z.number().optional(),
  content: z.string().optional(),
  /** documents.id — the document-scoped row's identity (scope:'documents'). */
  documentId: z.string().optional(),
  category: z.string().optional(),
  status: z.string().optional(),
  isPublic: z.boolean().optional(),
  updatedAt: z.string().optional(),
  researchType: z.string().optional(),
});

export const SearchResultsOutputSchema = z.object({
  results: z.array(SearchResultItemSchema),
  totalResults: z.number().int(),
});

/** Nullable opaque record for get_* tools that may return null. */
export const NullableRecordSchema = z.record(z.string(), z.unknown()).nullable();
