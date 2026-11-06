/**
 * DOOR-010 — the one table of tools the door serves.
 *
 * The device registers tools from one array (`packages/platform/src/mcp/
 * gateway.ts:14-23`). The door keeps the same discipline: every executable tool
 * is a row here, each row names the scope DOOR-006's admission checks and the
 * annotations a client reads, and `endpoint.ts` registers tools only by walking
 * this table. A tool registered outside it is a bug — there is no second path.
 *
 * Each row carries:
 *
 * - `name` — the tool name the pre-split device already answered.
 * - `scope` — the credential scope the tool requires. This task records it;
 *   DOOR-006 enforces it. `readOnlyHint` is the write/read split CFW-007's
 *   production write lock keys on, so it is required, never optional.
 * - `description` — the device registry's own sentence, so an agent sees the
 *   same words before and after the split.
 * - `inputSchema` — the device's Zod schema, kept equal to the pre-split shape.
 * - `outputSchema` — the device's answer schema, when the row declares one. The
 *   SDK validates `structuredContent` against it and `tools/list` advertises it,
 *   so a row that declares one can never answer a shape it did not promise.
 * - `aliases` — the extra names the same row answers under. They are registered
 *   from this row (same scope, same schemas, same handler) and deliberately left
 *   out of `tools/list`, exactly as the device left its retired aliases out.
 * - `handler` — the implementation, which lives in its own `tools/` module
 *   (`tools/documents.ts`, `tools/share.ts`).
 */
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { EMBEDDING_SPACE_ID } from '../embedding/space';
import type { ReservedDenial } from './reserved-denials';
import { researchDeliver, researchDeliverInputSchema } from './tools/deliver';
import {
  type DoorToolHandler,
  getDocument,
  getDocumentInputSchema,
  storeDocument,
  storeDocumentInputSchema,
  storeDocumentOutputSchema,
  updateDocument,
  updateDocumentInputSchema,
  updateDocumentOutputSchema,
} from './tools/documents';
import { hybridSearch, hybridSearchInputSchema, hybridSearchOutputSchema } from './tools/hybrid';
import { listDocuments, listDocumentsInputSchema } from './tools/list';
import {
  deepResearch,
  deepResearchInputSchema,
  deepResearchOutputSchema,
  deepResearchResult,
  deepResearchResultInputSchema,
  deepResearchResultOutputSchema,
  quickResearch,
  quickResearchInputSchema,
  quickResearchOutputSchema,
} from './tools/research';
import {
  deepResearchControl,
  deepResearchControlInputSchema,
  deepResearchControlOutputSchema,
} from './tools/research-control';
import { searchFts, searchFtsInputSchema } from './tools/search';
import {
  shareDocument,
  shareDocumentInputSchema,
  unshareDocument,
  unshareDocumentInputSchema,
} from './tools/share';
import { searchVector, searchVectorInputSchema } from './tools/vector';

/** The scopes the door's catalog names. Admission (DOOR-006) reads them. */
export type DoorScope =
  | 'archive:read'
  | 'archive:write'
  | 'share:manage'
  | 'research:request'
  | 'research:operate';

/** Annotations as the door states them: `readOnlyHint` is required on every row. */
export type DoorToolAnnotations = ToolAnnotations & { readonly readOnlyHint: boolean };

/** One served tool: its identity, its admission data, and its D1 handler. */
export type CatalogRow = {
  readonly name: string;
  readonly scope: DoorScope;
  readonly description: string;
  readonly annotations: DoorToolAnnotations;
  readonly inputSchema: z.ZodType;
  /**
   * What `tools/list` advertises as this row's input, when it differs from what
   * the row validates with.
   *
   * The SDK validates a caller's arguments against `inputSchema` BEFORE the
   * handler runs, so one registered Zod schema cannot both advertise a member as
   * required and let an absent one reach the handler and answer the named
   * refusal. These are two different promises: what the door says it accepts,
   * and what it accepts as a call worth answering. Absent means the two are the
   * same schema and the listing is the registered one, which is every row but
   * `search_vector`.
   *
   * Listing only. `endpoint.ts` registers `inputSchema` unchanged and converts
   * this one for `tools/list` alone, so admission, validation and the handler
   * keep reading the schema they read before.
   */
  readonly listedInputSchema?: z.ZodType;
  /**
   * The pre-split output schema this row lists, plus only the additive keys the
   * split promises. Absent means the row lists none, exactly as the capture
   * records it (`get_document` is the one surviving tool in that state).
   *
   * `endpoint.ts` passes this through to `registerTool`, so `tools/list`
   * advertises it and the SDK validates `structuredContent` against it.
   */
  readonly outputSchema?: z.ZodType;
  /** Extra names this row answers under, registered and left unlisted. */
  readonly aliases?: readonly string[];
  readonly handler: DoorToolHandler;
};

/**
 * The output schemas of the rows whose own module declares none.
 *
 * `search.ts` and `list.ts` are other tasks' write scope, so the catalog — the
 * one table of what each row lists — states their pre-split answer shapes here.
 * Each is the capture's schema exactly (`tests/harness/pre-split/tools.json`),
 * with no added property: the split adds nothing to these two answers.
 */
const searchHitOutputSchema = z.object({
  _id: z.string(),
  category: z.string().optional(),
  content: z.string().optional(),
  documentId: z.string().optional(),
  isPublic: z.boolean().optional(),
  researchType: z.string().optional(),
  score: z.number().optional(),
  status: z.string().optional(),
  title: z.string().optional(),
  updatedAt: z.string().optional(),
});

/** The three archive-wide vocabularies every list answer carries. */
const documentFacetsOutputSchema = z.object({
  category: z.array(z.string()),
  researchType: z.array(z.string()),
  status: z.array(z.string()),
});

/** `search_fts` output: the capture's `{results, totalResults}`. */
export const searchFtsOutputSchema = z.object({
  results: z.array(searchHitOutputSchema),
  totalResults: z.number().int(),
});

/**
 * `search_vector` output: the capture's `{results, totalResults}`.
 *
 * The listed schema is the CAPTURE's row shape, not the four keys this door's
 * handler fills. `tools/vector.ts` answers `_id`, `title`, `content` and `score`
 * and declares exactly those, but the pre-split device advertised ten row
 * properties, all optional but `_id`. T-RETR-004 reads a narrowed listed shape
 * as a reshape, and `tools/vector.ts` is TOOL-004's write scope, so the capture's
 * shape is stated here — the one table of what each row lists — and the row's
 * handler still answers a valid subset of it.
 */
const searchVectorListingOutputSchema = z.object({
  results: z.array(searchHitOutputSchema),
  totalResults: z.number().int(),
});

/**
 * The sentence `tools/list` carries for `search_vector`'s space selector.
 *
 * The registered property's own sentence explains WHY it is optional in Zod —
 * `tools/vector.ts` keeps it optional so a missing value answers the named
 * refusal instead of the SDK's validation error. That sentence is true of the
 * registered schema and false of a listing that requires the member, so the
 * listing states its own promise instead of publishing a contradiction.
 */
const listedSpaceDescription = `Required: the live embedding space id, "${EMBEDDING_SPACE_ID}". Absent or foreign provenance answers EMBEDDING_SPACE_MISMATCH, and a wrong length answers EMBEDDING_DIMENSION_MISMATCH.`;

/**
 * `search_vector`'s listed input: the registered schema, with the space selector
 * advertised as the required member `04-api-design.md:79` promises.
 *
 * Built from the registered property rather than restated, so its type and its
 * `minLength` cannot drift from what the door validates with; only its
 * requiredness and its words differ, and those are the whole point. `.extend`
 * makes the property required by omitting `.optional()` — `.required(...)` would
 * keep the registered sentence beside a `required` list that contradicts it.
 */
const searchVectorListedInputSchema = searchVectorInputSchema.extend({
  embeddingSpaceId: searchVectorInputSchema.shape.embeddingSpaceId
    .unwrap()
    .describe(listedSpaceDescription),
});

/**
 * The pre-split `deep_research_result.lastIteration`, which `tools/research.ts`
 * does not declare.
 *
 * The capture lists it as an optional property, so a row that omits it entirely
 * drops a property the pre-split registry advertised. The handler never answers
 * it today, which an optional property allows; declaring it keeps the listed
 * schema the capture's.
 */
const lastIterationOutputSchema = z.object({
  n: z.number().int().nonnegative(),
  summary: z.string(),
  feedback: z.string(),
  refinedQueries: z.array(z.string()),
  sources: z.array(z.record(z.string(), z.unknown())),
});

/** `list_documents` output: the capture's page, total and facets. */
export const listDocumentsOutputSchema = z.object({
  documents: z.array(z.record(z.string(), z.unknown())),
  hasMore: z.boolean().optional(),
  nextCursor: z.string().nullable().optional(),
  totalCount: z.number().int().nonnegative().optional(),
  facets: documentFacetsOutputSchema.optional(),
});

/** `share_document` output: the capture's four keys, `isPublic` pinned true. */
export const shareDocumentOutputSchema = z.object({
  documentId: z.string(),
  isPublic: z.literal(true),
  shareToken: z.string().min(1),
  shareUrl: z.string().url(),
});

/** `unshare_document` output: the capture's two keys, `isPublic` pinned false. */
export const unshareDocumentOutputSchema = z.object({
  documentId: z.string(),
  isPublic: z.literal(false),
});

/**
 * The two kinds of policy a tool call is admitted against: an executable
 * catalog row or the one reserved denial. The union is the only place the two
 * are told apart; `admission.ts` branches on the discriminant, never on a tool
 * name. Declared here because this module owns the served-tool table.
 */
export type AdmissionPolicy = CatalogRow | ReservedDenial;

/** The catalog. `endpoint.ts` registers exactly these rows and nothing else. */
export const catalog: readonly CatalogRow[] = [
  {
    name: 'store_document',
    scope: 'archive:write',
    description: 'Store a document with optional metadata and embedding generation',
    annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false },
    inputSchema: storeDocumentInputSchema,
    outputSchema: storeDocumentOutputSchema,
    handler: storeDocument,
  },
  {
    name: 'update_document',
    scope: 'archive:write',
    description: 'Update a document title and/or content, re-ingesting when the content changes',
    annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false },
    inputSchema: updateDocumentInputSchema,
    outputSchema: updateDocumentOutputSchema,
    handler: updateDocument,
  },
  {
    name: 'get_document',
    scope: 'archive:read',
    description: 'Retrieve a document by ID',
    annotations: { readOnlyHint: true, idempotentHint: true },
    inputSchema: getDocumentInputSchema,
    // No outputSchema, as the capture records: the hit is a nullable record.
    handler: getDocument,
  },
  {
    name: 'search_fts',
    scope: 'archive:read',
    description: 'Full-text search (FTS5) across documents',
    annotations: { readOnlyHint: true, idempotentHint: true },
    inputSchema: searchFtsInputSchema,
    outputSchema: searchFtsOutputSchema,
    handler: searchFts,
  },
  {
    // TOOL-003 — the pre-split `hybrid_search`, with the two names the device
    // also answered it under. `search` and `search_knowledge_base` are the
    // device's own aliases (`packages/platform/src/tools/registry.ts:61`), so
    // they are registered from this row and left unlisted, as they were there.
    name: 'hybrid_search',
    scope: 'archive:read',
    description: 'Intelligent hybrid search combining keyword and semantic search',
    annotations: { readOnlyHint: true, idempotentHint: true },
    inputSchema: hybridSearchInputSchema,
    outputSchema: hybridSearchOutputSchema,
    aliases: ['search', 'search_knowledge_base'],
    handler: hybridSearch,
  },
  {
    // TOOL-004 — the pre-split `search_vector`, with the one change the split
    // makes necessary: `embeddingSpaceId` names the space the vector came from.
    // TOOL-007 states what the row LISTS as well as what it validates with: the
    // listing advertises the space id as required (`04-api-design.md:79`) while
    // the registered schema keeps it optional so a pre-split caller reaches the
    // handler and reads the named refusal. Both sentences below say required,
    // because both are true of the surface they describe.
    name: 'search_vector',
    scope: 'archive:read',
    description:
      'Search passages by a query vector. embeddingSpaceId is required: send "cf-bge-large-en-v1.5", the live space whose 1024-number vectors this index holds. A call without one answers EMBEDDING_SPACE_MISMATCH; a foreign space answers the same code; a wrong length answers EMBEDDING_DIMENSION_MISMATCH naming both lengths. Rows are per passage: _id, title (Document: <title> | Passage i/n), content, score (cosine). limit defaults to 20 and caps at 100.',
    annotations: { readOnlyHint: true, idempotentHint: true },
    inputSchema: searchVectorInputSchema,
    listedInputSchema: searchVectorListedInputSchema,
    outputSchema: searchVectorListingOutputSchema,
    handler: searchVector,
  },
  {
    name: 'list_documents',
    scope: 'archive:read',
    description:
      'List documents with pagination. Optional strict filters {category, researchType, status, isPublic} narrow the rows server-side; every response carries totalCount (count(*) under the same filters) and facets (archive-wide category/researchType/status value lists).',
    annotations: { readOnlyHint: true, idempotentHint: true },
    inputSchema: listDocumentsInputSchema,
    outputSchema: listDocumentsOutputSchema,
    handler: listDocuments,
  },
  {
    name: 'share_document',
    scope: 'share:manage',
    description:
      'Share a document at https://docs.holocrnlib.com/d/<token>. Returns shareUrl. Revoke with unshare_document.',
    annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false },
    inputSchema: shareDocumentInputSchema,
    outputSchema: shareDocumentOutputSchema,
    handler: shareDocument,
  },
  {
    name: 'unshare_document',
    scope: 'share:manage',
    description:
      'Revoke a public document share link. The public reader 404s after the ~60s edge cache.',
    annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: true },
    inputSchema: unshareDocumentInputSchema,
    outputSchema: unshareDocumentOutputSchema,
    handler: unshareDocument,
  },
  {
    name: 'research_deliver',
    scope: 'research:operate',
    description:
      'Deliver one finished research document: the document, its sources and its figures land atomically, the figures staging in object storage first. Success answers {deliveryId, documentId, status: "delivered", deliveredAt}.',
    annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false },
    inputSchema: researchDeliverInputSchema,
    handler: researchDeliver,
  },
  {
    name: 'deep_research',
    scope: 'research:request',
    description:
      'Start asynchronous deep research (depth/breadth/auto). Returns sessionId immediately; poll deep_research_result.',
    annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false },
    inputSchema: deepResearchInputSchema,
    outputSchema: deepResearchOutputSchema,
    handler: deepResearch,
  },
  {
    name: 'quick_research',
    scope: 'research:request',
    description:
      'Start asynchronous quick research. Returns sessionId immediately; poll deep_research_result.',
    annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false },
    inputSchema: quickResearchInputSchema,
    outputSchema: quickResearchOutputSchema,
    handler: quickResearch,
  },
  {
    name: 'deep_research_result',
    scope: 'research:request',
    description: 'Read-only research session snapshot (status, progress, latest iteration, gate).',
    annotations: { readOnlyHint: true, idempotentHint: true },
    inputSchema: deepResearchResultInputSchema,
    outputSchema: deepResearchResultOutputSchema.extend({
      lastIteration: lastIterationOutputSchema.optional(),
    }),
    handler: deepResearchResult,
  },
  {
    // TOOL-006 — the pre-split `deep_research_control`, serving a QUEUED request:
    // a cancel ends the row at once and a steer is stored for the hive's later
    // check-in. The running-cancel and already-delivered branches wait for the
    // sprints that can create those rows, so a row in any other state answers
    // INVALID_STATE and is not written.
    //
    // `readOnlyHint` is false because the row writes. `idempotentHint` is true
    // because `controlRequestKey` makes a repeat replay instead of writing a
    // second control. `destructiveHint` is true because one of the two actions —
    // a cancel — irreversibly ends the request, and a client that prompts on a
    // destructive call should prompt on this row.
    name: 'deep_research_control',
    scope: 'research:request',
    description:
      'Cancel or steer an in-flight research session (server-authoritative cancel latch).',
    annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: true },
    inputSchema: deepResearchControlInputSchema,
    outputSchema: deepResearchControlOutputSchema,
    handler: deepResearchControl,
  },
];
