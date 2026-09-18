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

/**
 * LIB10-001: the ONE nested filters object the device tools share
 * (list_documents today; hybrid_search reuses it in LIB10-002).
 *
 * Strict on purpose: an unknown nested key (e.g. {tag: 'x'}) is refused by
 * the MCP SDK's Zod gate with `Unrecognized key: "tag" at filters`, never
 * silently stripped. The top-level tool input objects stay in strip mode so
 * legacy aliases sending a bare top-level `category` keep working.
 */
export const documentFiltersSchema = z
  .object({
    category: z.string().min(1).optional(),
    researchType: z.string().min(1).optional(),
    status: z.string().min(1).optional(),
    isPublic: z.boolean().optional(),
  })
  .strict();

/**
 * LIB10-001: archive-wide facet vocabularies — value lists only.
 * No counts, no archive total, no share-state array (the Share group is a
 * fixed Shared/Unshared pair). Keys are exactly these three: tools/list
 * advertises the object without additionalProperties, so an extra key would
 * make spec-following clients reject every payload.
 */
export const documentFacetsSchema = z.object({
  category: z.array(z.string()),
  researchType: z.array(z.string()),
  status: z.array(z.string()),
});

/** Nullable opaque record for get_* tools that may return null. */
export const NullableRecordSchema = z.record(z.string(), z.unknown()).nullable();
