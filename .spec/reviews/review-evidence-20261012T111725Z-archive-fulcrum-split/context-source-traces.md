# Existing source traces checked by the parent

Read-only contextual source for the proposed local survivor and cancellation contracts. This is not a review of unrelated production code and does not claim runtime results.

## packages/platform/src/research/workflow/commit.ts

L188:   let documentId: string | null = null;
L189:   let publishError: string | null = null;
L190: 
L191:   try {
L192:     const published = await publishResearchReport({
L193:       sql,
L194:       sessionId: input.sessionId,
L195:       title: `Research: ${input.ledger.query}`.slice(0, 240),
L196:       content: [
L197:         `# Research report`,
L198:         ``,
L199:         `session: ${input.sessionId}`,
L200:         `query: ${input.ledger.query}`,
L201:         `admitted: ${admitted}`,
L202:         `stopReason: ${input.stopReason ?? 'none'}`,
L203:         `research-report-token-${input.sessionId.replace(/-/g, '').slice(0, 12)}`,
L204:         ``,
L205:         report,
L206:       ].join('\n'),
L207:       skipEnqueue: false,
L208:     });
L209:     if (published.ok) {
L210:       documentId = published.documentId;
L211:     } else {
L212:       publishError = published.error;
L213:       gaps = [...new Set([...gaps, `publish_failed:${published.error.slice(0, 120)}`])];
L214:     }

## packages/platform/src/research/publish-report.ts

L1: /**
L2:  * Persist a research report as a documents row, ingest passages, and stamp
L3:  * research_sessions.document_id. Idempotent on source_run_id = sessionId.
L4:  */
L5: import { randomUUID } from 'node:crypto';
L6: import { createSql, type Sql, toSqlJsonValue } from '../db/client.ts';
L7: import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
L8: import { ingestDocument } from '../etl/ingest-document.ts';
L9: 
L10: export type PublishResearchReportInput = {
L11:   sessionId: string;
L12:   title: string;

L55:     const existing = await sql<{ id: string }[]>`
L56:       SELECT id::text AS id FROM documents
L57:       WHERE source_run_id = ${sessionId}::uuid
L58:       LIMIT 1
L59:     `;
L60:     let documentId = existing[0]?.id;
L61:     let created = false;
L62: 
L63:     if (!documentId) {
L64:       documentId = randomUUID();
L65:       const inserted = await sql<{ id: string }[]>`
L66:         INSERT INTO documents (
L67:           id, title, content, category, status, is_public,
L68:           research_type, source_run_id, published_at, publish_idempotency_key
L69:         ) VALUES (
L70:           ${documentId}::uuid,
L71:           ${title},
L72:           ${content},
L73:           'research',
L74:           'published',
L75:           false,
L76:           'deep',
L77:           ${sessionId}::uuid,
L78:           now(),
L79:           ${`research-session:${sessionId}`}
L80:         )
L81:         ON CONFLICT (source_run_id) DO NOTHING
L82:         RETURNING id::text AS id
L83:       `;

L118:     const ingested = await ingestDocument(
L119:       sql,
L120:       {
L121:         id: documentId,
L122:         title,
L123:         content,
L124:         created_at_ms: createdAtMs,
L125:       },
L126:       {
L127:         databaseUrl: input.databaseUrl,
L128:         skipEnqueue: input.skipEnqueue === true,
L129:       }
L130:     );
L131: 
L132:     await sql`
L133:       UPDATE research_sessions
L134:       SET document_id = ${documentId}::uuid,
L135:           plan = COALESCE(plan, '{}'::jsonb) || ${sql.json(
L136:             toSqlJsonValue({ documentId, publishedAt: new Date().toISOString() })
L137:           )},
L138:           updated_at = now()
L139:       WHERE id = ${sessionId}::uuid
L140:     `;
L141: 

## packages/platform/src/research/citation-writer.ts

L63: export async function insertCitation(input: InsertCitationInput): Promise<InsertCitationResult> {
L64:   const sessionId = input.sessionId?.trim();
L65:   const sourceUrl = input.sourceUrl?.trim();
L66:   if (!sessionId) return { ok: false, error: 'sessionId is required' };
L67:   if (!sourceUrl) return { ok: false, error: 'sourceUrl is required' };
L68: 
L69:   const { sql, ownsSql } = resolveSql(input, 'research citation insert');
L70:   const sourceDomain = input.sourceDomain ?? domainFromUrl(sourceUrl) ?? null;
L71:   const sourceTitle = input.sourceTitle ?? sourceUrl;
L72: 
L73:   try {
L74:     const inserted = await sql<{ id: string }[]>`
L75:       INSERT INTO citations (
L76:         session_id,
L77:         document_id,
L78:         deep_research_session_id,
L79:         source_url,
L80:         source_title,
L81:         source_domain,
L82:         claim_text,
L83:         claim_marker,
L84:         source_type,
L85:         credibility_score,
L86:         evidence_type,
L87:         published_date,
L88:         author_credentials,
L89:         retrieved_at,
L90:         metadata_json,
L91:         created_at
L92:       )
L93:       VALUES (
L94:         ${sessionId}::uuid,
L95:         ${input.documentId ?? null}::uuid,
L96:         ${input.deepResearchSessionId ?? sessionId}::uuid,
L97:         ${sourceUrl},
L98:         ${sourceTitle},
L99:         ${sourceDomain},
L100:         ${input.claimText ?? null},
L101:         ${input.claimMarker ?? null},
L102:         ${input.sourceType ?? 'web'},
L103:         ${input.credibilityScore ?? null},
L104:         ${input.evidenceType ?? null},
L105:         ${input.publishedDate ?? null},
L106:         ${input.authorCredentials ?? null},
L107:         now(),
L108:         ${input.metadataJson != null ? sql.json(toSqlJsonValue(input.metadataJson)) : null},
L109:         now()
L110:       )
L111:       RETURNING id::text AS id

## packages/platform/src/fulcrum/binding-capture.ts

L223:     const normalizedText = bytes.toString('utf8').replace(/\r\n/g, '\n');
L224:     const contentHash = createHash('sha256').update(normalizedText, 'utf8').digest('hex');
L225: 
L226:     const existing = await sql<{ id: string }[]>`
L227:       SELECT id::text AS id FROM sources WHERE content_hash = ${contentHash}
L228:     `;
L229:     if (existing[0]) {
L230:       sourceIds.push(existing[0].id);
L231:       continue;
L232:     }
L233:     const inserted = await sql<{ id: string }[]>`
L234:       INSERT INTO sources (
L235:         source_kind, title, url, normalized_text, retrieved_at, source_domain, self_sourced, content_hash
L236:       ) VALUES (
L237:         'self_sourced', ${artifact.title}, ${artifact.sourceUrl}, ${normalizedText},
L238:         ${artifact.retrievedAt}::timestamptz, ${artifact.sourceDomain}, true, ${contentHash}
L239:       )
L240:       RETURNING id::text AS id
L241:     `;
L242:     const id = inserted[0]?.id;
L243:     if (!id) throw new Error('fulcrum binding-capture: sources insert returned no row');

## packages/platform/src/fulcrum/binding-attempts.ts

L214:   // Real quote-verified claim: persist through the real claims table + the
L215:   // real deterministic admission gate (evaluateAndRecordAdmission).
L216:   const claimRows = await sql<{ id: string }[]>`
L217:     INSERT INTO claims (source_id, claim_text, candidate_id, component, polarity, quote_text, status)
L218:     VALUES (
L219:       ${member.sourceId}, ${member.claimText}, ${input.candidateId}, 'fulcrum_binding',
L220:       ${input.kind === 'extracted_claim' ? 'support' : 'refute'}, ${member.quote}, 'provisional'
L221:     )
L222:     RETURNING id::text AS id
L223:   `;
L224:   const claimId = claimRows[0]?.id;
L225:   if (!claimId) throw new Error('fulcrum binding-attempts: claims insert returned no row');
L226: 
L227:   const outcome = await evaluateAndRecordAdmission(sql, {
L228:     claimId,
L229:     policy: BINDING_ADMISSION_POLICY,
L230:     now: Date.now(),

## packages/platform/src/fulcrum/binding-measure.ts

L458:     const sourceIds = [
L459:       ...new Set(attemptRows.map((row) => row.source_id).filter((id): id is string => id !== null)),
L460:     ];
L461:     const sourceRows =
L462:       sourceIds.length === 0
L463:         ? []
L464:         : await tx<AssaySourceRow[]>`
L465:             SELECT id::text AS id, normalized_text
L466:             FROM sources
L467:             WHERE id::text = ANY(${sourceIds})
L468:           `;
L469: 

## packages/platform/src/db/schema/evidence.ts

L39: export const sources = pgTable(
L40:   'sources',
L41:   {
L42:     id: idColumn(),
L43:     legacyConvexId: legacyConvexIdColumn(),
L44:     sourceKind: text('source_kind').notNull().default('other'),
L45:     documentId: text('document_id'),
L46:     /** Exact dedup key */
L47:     contentHash: text('content_hash'),
L48:     title: text('title'),
L49:     url: text('url'),
L50:     metadataJson: typedJsonb('metadata_json'),
L51:     // Fulcrum fetch artifact (written at retrieve time; not an RRF snippet).
L52:     // A claim's quote_text MUST be an exact substring of normalized_text.
L53:     normalizedText: text('normalized_text'),
L54:     retrievedAt: timestamptz('retrieved_at'),
L55:     sourceDomain: text('source_domain'),
L56:     provenanceGroup: text('provenance_group'),
L57:     selfSourced: boolean('self_sourced').notNull().default(false),
L58:     createdAt: createdAtColumn(),
L59:     searchVector: searchVectorColumn(weightedSearchVectorSql('title', 'url')),
L60:   },
L61:   (t) => [
L62:     legacyConvexIdIndex('sources', t.legacyConvexId),
L63:     uniqueIndex('sources_content_hash_uidx').on(t.contentHash),
L64:     index('sources_document_id_idx').on(t.documentId),
L65:     searchVectorGinIndex('sources_search_vector_gin', t.searchVector),
L66:     check('sources_kind_check', sql`source_kind IN (${sql.raw(sqlInList(sourceKindValues))})`),
L67:     check(
L68:       'sources_content_hash_binds_text',
L69:       // Byte-safe UTF-8 formula (migration 0046, FIX-FUL-PLAT-028-2) — a
L70:       // bare ::bytea cast invokes Postgres's legacy `escape` format parser
L71:       // and rejects normalized_text containing an unescaped backslash.
L72:       sql`content_hash = encode(sha256(convert_to(normalized_text, 'UTF8')), 'hex')`
L73:     ),
L74:   ]
L75: );
L76: 
L77: export const passages = pgTable(
L78:   'passages',
L79:   {
L80:     id: idColumn(),
L81:     legacyConvexId: legacyConvexIdColumn(),
L82:     sourceId: text('source_id').notNull(),
L83:     documentId: text('document_id'),
L84:     ordinal: integer('ordinal').default(0),
L85:     text: text('text').notNull(),
L86:     tokenCount: integer('token_count'),
L87:     situatingHeader: text('situating_header'),
L88:     /** Qwen3-Embedding vector(1024); HNSW cosine */
L89:     embedding: vector('embedding', { dimensions: 1024 }),
L90:     metadataJson: typedJsonb('metadata_json'),
L91:     createdAt: createdAtColumn(),
L92:     searchVector: searchVectorColumn(weightedSearchVectorSql('text', 'situating_header')),
L93:   },
L94:   (t) => [
L95:     legacyConvexIdIndex('passages', t.legacyConvexId),
L96:     hnswEmbeddingIndex('passages_embedding_hnsw', t.embedding),
L97:     index('passages_source_id_idx').on(t.sourceId),
L98:     index('passages_document_id_idx').on(t.documentId),
L99:     searchVectorGinIndex('passages_search_vector_gin', t.searchVector),
L100:   ]
L101: );
L102: 
L103: export const claims = pgTable(
L104:   'claims',
L105:   {
L106:     id: idColumn(),
L107:     legacyConvexId: legacyConvexIdColumn(),
L108:     sourceId: text('source_id'),
L109:     passageId: text('passage_id'),
L110:     claimText: text('claim_text').notNull(),
L111:     claimCategory: text('claim_category'),
L112:     confidence: doublePrecision('confidence'),
L113:     metadataJson: typedJsonb('metadata_json'),
L114:     // Fulcrum admission columns (additive; migration 0041).
L115:     candidateId: text('candidate_id'),

## packages/platform/src/research/workflow/round.ts

L225:     if (statusBeforeAdvance === 'cancelled') {
L226:       ledger = { ...ledger, stopReason: 'canceled' };
L227:       return {
L228:         handle: {
L229:           sessionId: opts.sessionId,
L230:           mode: opts.mode,
L231:           round,
L232:           stopReason: 'canceled',

L269:     if (status === 'cancelled') {
L270:       ledger = { ...ledger, stopReason: 'canceled' };
L271:       return {
L272:         handle: {
L273:           sessionId: opts.sessionId,
L274:           mode: opts.mode,
L275:           round,
L276:           stopReason: 'canceled',

L359:       const cancelMid = await readSessionStatus(sql, opts.sessionId);
L360:       if (cancelMid === 'cancelled') {
L361:         ledger = {
L362:           ...ledger,
L363:           stopReason: 'canceled',
L364:           queriesRun: ledgerQueries,
L365:           findings: [...ledger.findings, ...newFindings],
L366:           spend: {
L367:             wallMs: ledger.spend.wallMs + Math.max(0, nowMs() - roundStarted),
L368:             tokens: ledger.spend.tokens + roundTokens,
L369:             toolCalls: ledger.spend.toolCalls + roundToolCalls,
L370:             costUsd: ledger.spend.costUsd + roundCost,
L371:           },
L372:         };
L373:         await persistIterationPartial({
L374:           sql,
L375:           sessionId: opts.sessionId,
L376:           round,
L377:           ledger,
L378:           queries,
L379:           sources: iterationSources,
L380:           feedback: 'cancelled mid-round',
L381:           branchId,
L382:         });
L383:         return {
L384:           handle: {
L385:             sessionId: opts.sessionId,
L386:             mode: opts.mode,
L387:             round,
L388:             stopReason: 'canceled',

L708:     // Re-check cancel before deciding stop
L709:     const statusAfter = await readSessionStatus(sql, opts.sessionId);
L710:     if (statusAfter === 'cancelled') {
L711:       ledger = { ...ledger, stopReason: 'canceled' };
L712:       return {
L713:         handle: {
L714:           sessionId: opts.sessionId,
L715:           mode: opts.mode,
L716:           round,
L717:           stopReason: 'canceled',


# Additional boundary traces checked by the parent

## packages/platform/src/tools/schemas/search.ts

L1: import { z } from 'zod';
L2: import {
L3:   documentFacetsSchema,
L4:   documentFiltersSchema,
L5:   SearchResultItemSchema,
L6:   SearchResultsOutputSchema,
L7: } from './common.ts';
L8: 
L9: export const searchFtsInputSchema = z.object({
L10:   query: z.string().min(1),
L11:   limit: z.number().int().positive().optional(),
L12: });
L13: 
L14: export const searchFtsOutputSchema = SearchResultsOutputSchema;
L15: 
L16: export const searchVectorInputSchema = z.object({
L17:   embedding: z.array(z.number()),
L18:   limit: z.number().int().positive().optional(),
L19: });
L20: 
L21: export const searchVectorOutputSchema = SearchResultsOutputSchema;

## packages/platform/src/http/middleware/scoped-key.ts

L75:  */
L76: const WEB_DOCUMENT_ASSET_RE = /^\/api\/documents\/[0-9a-f-]{36}\/assets\/[0-9a-f-]{36}$/;
L77: 
L78: /**
L79:  * Whether a resolved scope may access this path.
L80:  *
L81:  * | Scope   | Allowed paths                                             |
L82:  * |---------|-----------------------------------------------------------|
L83:  * | rn      | /api/* and /blobs/*                                       |
L84:  * | mcp     | /mcp and /blobs/*                                         |
L85:  * | control | /api/missions/:id plus the documented admin steer/verdict |
L86:  * | web     | /mcp, /mcp/*, and exactly one /api shape:                 |
L87:  * |         | /api/documents/:id/assets/:fileObjectId (PLAT11-002, the  |
L88:  * |         | risk-22 named deploy; every other /api path stays barred) |
L89:  */
L90: export function isScopeAllowedForPath(scope: Scope, path: string): boolean {
L91:   // Normalize trailing slash for matching (keep root "/mcp" exact-ish)
L92:   const p = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
L93: 
L94:   if (scope === 'mcp') {
L95:     return p === '/mcp' || p.startsWith('/mcp/') || p === '/blobs' || p.startsWith('/blobs/');
L96:   }
L97: 
L98:   // web — BFF surface: the MCP gateway plus the one anchored document-asset
L99:   // read (PLAT11-002). Least privilege otherwise (risk 22).
L100:   if (scope === 'web') {
L101:     return p === '/mcp' || p.startsWith('/mcp/') || WEB_DOCUMENT_ASSET_RE.test(p);
L102:   }
L103: 
L104:   if (scope === 'control') {
L105:     return CONTROL_ROUTE_RE.test(p);
L106:   }
L107: 
L108:   // rn — application client: all /api/* routes + tailnet blob reads
L109:   if (scope === 'rn') {
L110:     return p === '/api' || p.startsWith('/api/') || p === '/blobs' || p.startsWith('/blobs/');
L111:   }
L112: 
L113:   return false;
L114: }
L115: 
L116: /**
L117:  * Paths that require a scoped key. /health and public /article/* are exempt.
L118:  */
L119: export function isProtectedPath(path: string): boolean {
L120:   const p = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
L121:   if (p === '/health') return false;
L122:   if (p === '/article' || p.startsWith('/article/')) return false;
L123:   if (p.startsWith('/article')) return true;
L124:   if (p === '/api' || p.startsWith('/api/')) return true;
L125:   if (p === '/mcp' || p.startsWith('/mcp/')) return true;
L126:   if (p === '/blobs' || p.startsWith('/blobs/')) return true;
L127:   return false;

## packages/web/server/device/status.ts

L12: // The four-state mapping is honest about WHO refused:
L13: //  - 'ok'         — answered 2xx and self-reports healthy
L14: //  - 'degraded'   — answered 2xx but its self-reported health is not 'ok'
L15: //                   (a failing dependency must never read as unreachable —
L16: //                   that is the false-alarm banner state)
L17: //  - 'auth_failed' — the device (or its Access front) ANSWERED and refused us:
L18: //                   401/403, a login redirect (never followed — redirect
L19: //                   'manual'), or no ORIGIN_BASE_URL binding at all
L20: //  - 'unreachable' — no HTTP answer ever came back (refused connect, abort
L21: //                   budget, DNS)

L64:   const baseUrl = getOriginBaseUrl();
L65:   // No origin binding: the operator world this state names is "the device
L66:   // answered and refused us / the tunnel front is gone" — auth_failed, never
L67:   // unreachable (a missing binding is a configuration refusal, not a machine
L68:   // that failed to answer).
L69:   if (baseUrl === null) {
L70:     return outcome(false, "auth_failed");

L87:     if (response.status === 401 || response.status === 403) {
L88:       return outcome(false, "auth_failed");
L89:     }
L90:     if (response.status >= 300 && response.status < 400) {
L91:       return outcome(false, "auth_failed");

## packages/web/lib/env.server.ts

L94:  * front must keep answering.
L95:  *
L96:  * The credential values are consumed here and never returned: callers
L97:  * receive an opaque `Headers` object, so the raw credentials cannot be
L98:  * logged, copied into a response, or shipped by any module outside this
L99:  * boundary (the getOriginAccessHeaders discipline, sprint-07 key rule).
L100:  */
L101: export function getDeviceMcpHeaders(): Headers | null {
L102:   const key = nonEmpty(bindings().HOLO_KEY_WEB);
L103:   if (!key) return null;
L104:   const headers = new Headers();
L105:   headers.set("Authorization", `Bearer ${key}`);
L106:   for (const [name, value] of getOriginAccessHeaders() ?? []) {
L107:     headers.set(name, value);
L108:   }
L109:   return headers;

## packages/web/app/(app)/library/[documentId]/assets/[id]/route.ts

L43: export async function GET(
L44:   request: Request,
L45:   { params }: { params: Promise<{ documentId: string; id: string }> },
L46: ): Promise<Response> {
L47:   // 1. SESSION FIRST — the route is the boundary. No params read, no device
L48:   // request, before the session resolves.
L49:   const { session } = await createContext(request);
L50:   if (!session) {
L51:     return failureResponse(401);
L52:   }
L53: 
L54:   // 2. Params after the boundary.
L55:   const { documentId, id } = await params;
L56: 
L57:   // 3. The grammar-gated device hop (invalid-id → 404 with zero device
L58:   // requests; device 404 → 404; any device failure → 502).
L59:   const result = await fetchDocumentAsset(documentId, id);
L60:   if (!result.ok) {
L61:     return result.reason === "unavailable"
L62:       ? failureResponse(502)
L63:       : failureResponse(404);
L64:   }
L65: 
L66:   // 4. Route-owned headers only: the device's Cache-Control is discarded,
L67:   // the byte-exact body streams through.
L68:   const headers = new Headers();
L69:   headers.set("Cache-Control", NO_STORE);
L70:   headers.set("Content-Type", result.contentType);
L71:   headers.set("X-Content-Type-Options", "nosniff");
L72:   headers.set("Content-Security-Policy", "sandbox");
L73:   return new Response(result.body, { status: 200, headers });

## packages/platform/src/http/article.ts

L40:            -- no edit path could move (report red-hat-2026-09-09T2133, F-001).
L41:            updated_at
L42:     FROM documents
L43:     WHERE share_token = ${shareToken}
L44:       AND is_public = true
L45:     LIMIT 1
L46:   `;
L47:   const row = rows[0];
L48:   if (!row) return null;
L49:   return articleDocFromRow(row);
L50: }
L51: 
L52: export type PublicArticleAssetRow = {
L53:   content_hash: string;
L54:   mime_type: string | null;
L55: };
L56: 
L57: export async function selectPublicArticleAsset(
L58:   sql: Sql,
L59:   shareToken: string,
L60:   fileObjectId: string
L61: ): Promise<PublicArticleAssetRow | null> {
L62:   const rows = await sql<PublicArticleAssetRow[]>`
L63:     SELECT f.content_hash, f.mime_type
L64:     FROM document_assets a
L65:     JOIN documents d ON d.id::text = a.document_id
L66:     JOIN file_objects f ON f.id::text = a.file_object_id
L67:     WHERE d.share_token = ${shareToken}
L68:       AND d.is_public = true
L69:       AND a.file_object_id = ${fileObjectId}
L70:     LIMIT 1
L71:   `;
L72:   return rows[0] ?? null;

## packages/platform/src/search/rrf.ts

L1: /**
L2:  * RRF hybrid search — single-CTE fusion of pgvector HNSW KNN + FTS.
L3:  *
L4:  * search-3 / CAP-EMB-01 / T-DATA-013 / UC-DATA-04:
L5:  *   Embed the query via fleet embed(..., 'query'), then issue ONE Postgres
L6:  *   CTE that fuses HNSW cosine KNN over passages.embedding with FTS over
L7:  *   passages.search_vector using reciprocal-rank fusion k=60
L8:  *   (1.0/(60+rank) per leg — NEVER the old Convex 0.7/0.3 normalize-by-max).
L9:  *
L10:  * Passage hits are aggregated up to the source/document for display.
L11:  */
L12: 
L13: import type { Db, Sql } from '../db/client';
L14: import { type EmbedMode, embed as fleetEmbed } from '../inference/embed';
L15: 
L16: /** Reciprocal-rank constant (Cormack et al.). NEVER normalize-by-max. */
L17: export const RRF_K = 60;
L18: 
L19: /** Qwen3-Embedding dimension — reject any other length. */
L20: export const EMBEDDING_DIM = 1024;
L21: 
L22: export type EmbedFn = (text: string, mode: EmbedMode) => Promise<number[]>;

