import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { z } from 'zod';
import { runAssimilateRepo } from '../assimilate/run.ts';
import { getSecretValue } from '../config/secrets.ts';
import { readDocumentFromObservedPlane } from '../cutover/data-plane-content.ts';
import {
  isExportWatermarkActive,
  recordPostExportAcceptedWrite,
} from '../cutover/post-export-write-audit.ts';
import {
  isMcpMutationTool,
  isMigrationReadOnly,
  migrationReadOnlyMcpError,
} from '../cutover/soak-fence.ts';
import type { Sql } from '../db/client.ts';
import { createDb, createSql, toSqlJsonValue } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
import { ingestDocument } from '../etl/ingest-document.ts';
import { RoleUnavailableError } from '../inference/resolve-model.ts';
import { buildPublicShareUrl } from '../public-docs.ts';
import {
  cancelResearchSession,
  kickoffResearch,
  steerResearchSession,
} from '../research/kickoff.ts';
import { readDocumentFacets } from '../search/document-facets.ts';
import {
  type RrfDocumentFilters,
  rrfHybridDocumentSearch,
  rrfHybridSearch,
} from '../search/rrf.ts';
import type {
  listDocumentsOutputSchema,
  storeDocumentOutputSchema,
  updateDocumentOutputSchema,
} from '../tools/schemas/documents.ts';
import { assertOldSystemWritable } from '../way-back/old-system-pause.ts';
import { defaultManifestPath } from './manifest-loader.ts';

// Stdio inherits the client's working directory. Use the platform image's
// bundled contract or the checkout's manifest regardless of where it starts.
const platformRoot = resolve(import.meta.dirname, '../..');
const manifestRoot = existsSync(defaultManifestPath(platformRoot))
  ? platformRoot
  : resolve(platformRoot, '../..');

function resolveJinaApiKey(): string | undefined {
  return getSecretValue('JINA_API_KEY');
}

type ShopSearchResult = {
  title: string;
  price: number;
  priceFormatted: string;
  retailer: string;
  condition: string;
  url: string;
  dealScore: number;
  trustTier: number;
  sellerTrustScore: number;
  isVerifiedSeller: boolean;
  trustLabel: 'Authorized' | 'Verified Seller' | 'Unverified';
};

const SHOP_RETAILERS: Record<string, { domain: string; trustTier: number; verified: boolean }> = {
  amazon: { domain: 'amazon.com', trustTier: 2, verified: false },
  ebay: { domain: 'ebay.com', trustTier: 2, verified: false },
  newegg: { domain: 'newegg.com', trustTier: 1, verified: true },
  bestbuy: { domain: 'bestbuy.com', trustTier: 1, verified: true },
};

type JinaSearchItem = {
  title: string;
  url: string;
  description: string;
  content: string;
};

type FeedEntry = {
  contentId: string;
  title: string;
  url: string | null;
  publishedAt: string | null;
  summary: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeXml(value: string): string {
  return value
    .replaceAll('<![CDATA[', '')
    .replaceAll(']]>', '')
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16))
    )
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .trim();
}

function xmlTag(block: string, names: string[]): string | null {
  for (const name of names) {
    const match = block.match(
      new RegExp(`<(?:[\\w.-]+:)?${name}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${name}>`, 'i')
    );
    if (match?.[1]) return decodeXml(match[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
  }
  return null;
}

function xmlLink(block: string): string | null {
  const tags = block.match(/<(?:[\w.-]+:)?link\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const href = tag.match(/\bhref=(?:"([^"]+)"|'([^']+)')/i);
    const rel = tag.match(/\brel=(?:"([^"]+)"|'([^']+)')/i);
    const value = href?.[1] ?? href?.[2];
    const relation = rel?.[1] ?? rel?.[2];
    if (value && (!relation || relation === 'alternate')) return decodeXml(value);
  }
  return xmlTag(block, ['link']);
}

function parseFeedEntries(xml: string): FeedEntry[] {
  const blocks = [
    ...(xml.match(/<(?:[\w.-]+:)?entry\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?entry>/gi) ?? []),
    ...(xml.match(/<(?:[\w.-]+:)?item\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?item>/gi) ?? []),
  ];
  return blocks.slice(0, 50).flatMap((block) => {
    const title = xmlTag(block, ['title']);
    const url = xmlLink(block);
    const stableId = xmlTag(block, ['id', 'guid']) ?? url;
    if (!title || !stableId) return [];
    const published = xmlTag(block, ['published', 'updated', 'pubDate']);
    const publishedDate = published ? new Date(published) : null;
    return [
      {
        contentId: stableId,
        title,
        url,
        publishedAt:
          publishedDate && !Number.isNaN(publishedDate.valueOf())
            ? publishedDate.toISOString()
            : null,
        summary: xmlTag(block, ['summary', 'description', 'content']),
      },
    ];
  });
}

function toDatabaseToolStatus(status: unknown): string {
  return status === 'complete' ? 'completed' : String(status);
}

function asSearchResultRow(row: Record<string, unknown>): {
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

function asFilterResult(
  row: Record<string, unknown>,
  overrides?: { ruleName?: string; ruleType?: string; ruleValue?: unknown; weight?: unknown }
): {
  filterId: string;
  ruleName: string;
  ruleType: string;
  ruleValue: unknown;
  weight?: number;
} {
  const weightRaw = overrides?.weight ?? row.weight;
  const weightNum = typeof weightRaw === 'number' ? weightRaw : Number(weightRaw);
  return {
    filterId: String(row.filterId ?? ''),
    ruleName: String(overrides?.ruleName ?? row.ruleName ?? ''),
    ruleType: String(overrides?.ruleType ?? row.ruleType ?? ''),
    ruleValue: overrides?.ruleValue ?? row.ruleValue,
    ...(Number.isFinite(weightNum) ? { weight: weightNum } : {}),
  };
}

function asJinaSearchItem(value: unknown): JinaSearchItem | null {
  if (!isRecord(value)) return null;
  const title = typeof value.title === 'string' ? value.title : '';
  const url = typeof value.url === 'string' ? value.url : '';
  if (!title || !url) return null;
  return {
    title,
    url,
    description: typeof value.description === 'string' ? value.description : '',
    content: typeof value.content === 'string' ? value.content : '',
  };
}

function belongsToRetailer(url: string, domain: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return hostname === domain || hostname.endsWith(`.${domain}`);
  } catch {
    return false;
  }
}

function retailerSearchUrl(retailer: string, query: string): string {
  const encoded = encodeURIComponent(query);
  switch (retailer) {
    case 'amazon':
      return `https://www.amazon.com/s?k=${encoded}`;
    case 'ebay':
      return `https://www.ebay.com/sch/i.html?_nkw=${encoded}`;
    case 'newegg':
      return `https://www.newegg.com/p/pl?d=${encoded}`;
    case 'bestbuy':
      return `https://www.bestbuy.com/site/searchpage.jsp?st=${encoded}`;
    default:
      throw new Error(`unsupported retailer: ${retailer}`);
  }
}

async function fetchJinaSearchItems(
  query: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<JinaSearchItem[]> {
  const response = await fetch(`https://s.jina.ai/?q=${encodeURIComponent(query)}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    signal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload: unknown = await response.json();
  const data = isRecord(payload) && Array.isArray(payload.data) ? payload.data : [];
  return data.map(asJinaSearchItem).filter((item): item is JinaSearchItem => item !== null);
}

async function fetchRetailerPage(
  retailer: string,
  query: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<JinaSearchItem[]> {
  const targetUrl = retailerSearchUrl(retailer, query);
  const response = await fetch(`https://r.jina.ai/${targetUrl}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    signal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload: unknown = await response.json();
  const data = isRecord(payload) && isRecord(payload.data) ? payload.data : null;
  if (!data) throw new Error('response omitted data');
  const item = asJinaSearchItem({
    title: data.title,
    url: typeof data.url === 'string' ? data.url : targetUrl,
    description: data.description,
    content: data.content,
  });
  return item ? [item] : [];
}

function parseShopPrice(text: string): number | null {
  // Accept $, €, £, and common "USD 12.34" / "12.34 USD" forms from retailer dumps.
  const match =
    text.match(/(?:[$€£]|USD|EUR|GBP)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) ??
    text.match(/\b([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:USD|EUR|GBP)\b/i);
  const matchedPrice = match?.[1];
  if (!matchedPrice) return null;
  const value = Number(matchedPrice.replaceAll(',', ''));
  return Number.isFinite(value) && value > 0 ? value : null;
}

async function runLiveRecommendations(
  query: string,
  count: number,
  location: string | null,
  constraints: string[],
  signal?: AbortSignal
): Promise<Array<{ name: string; recommendation: string; contact: { url: string } }>> {
  const apiKey = resolveJinaApiKey();
  if (!apiKey)
    throw new Error('CONFIGURATION_ERROR: JINA_API_KEY is required for findRecommendations');
  const suffix = [location, ...constraints].filter(Boolean).join(' ');
  const response = await fetch(
    `https://s.jina.ai/?q=${encodeURIComponent(`${query} ${suffix}`.trim())}`,
    { headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' }, signal }
  );
  if (!response.ok) throw new Error(`RECOMMENDATION_ERROR: HTTP ${response.status}`);
  const payload = (await response.json()) as { data?: Array<Record<string, unknown>> };
  return (payload.data ?? [])
    .map((item) => {
      const name = typeof item.title === 'string' ? item.title : '';
      const url = typeof item.url === 'string' ? item.url : '';
      const recommendation =
        typeof item.description === 'string' && item.description.length > 0
          ? item.description
          : typeof item.content === 'string'
            ? item.content.slice(0, 500)
            : name;
      return name && url ? { name, recommendation, contact: { url } } : null;
    })
    .filter(
      (item): item is { name: string; recommendation: string; contact: { url: string } } =>
        item !== null
    )
    .slice(0, count);
}

async function runLiveShopSearch(
  sql: Sql,
  sessionId: string,
  query: string,
  retailers: string[],
  condition: string,
  priceMin: number | null,
  priceMax: number | null,
  verifiedOnly: boolean,
  signal?: AbortSignal
): Promise<{ listings: ShopSearchResult[]; durationMs: number }> {
  if (signal?.aborted) throw new Error('MCP request cancelled');
  const apiKey = resolveJinaApiKey();
  if (!apiKey) throw new Error('CONFIGURATION_ERROR: JINA_API_KEY is required for shop_products');
  const started = Date.now();
  const listings: ShopSearchResult[] = [];
  const errors: string[] = [];
  let searchItems: JinaSearchItem[] = [];
  try {
    // Search once, then bind results to the requested retailer by URL.
    // Site-scoped fallback below covers retailers absent from the general SERP.
    searchItems = await fetchJinaSearchItems(query, apiKey, signal);
  } catch (error) {
    errors.push(`search: ${error instanceof Error ? error.message : String(error)}`);
  }
  for (const retailerKey of retailers) {
    const retailer = SHOP_RETAILERS[retailerKey];
    if (!retailer) continue;
    if (signal?.aborted) throw new Error('MCP request cancelled');
    const beforeRetailer = listings.length;
    const collect = (items: JinaSearchItem[]) => {
      for (const item of items) {
        const text = [item.title, item.description, item.content].join(' ');
        const price = parseShopPrice(text);
        if (
          price == null ||
          (priceMin != null && price < priceMin) ||
          (priceMax != null && price > priceMax)
        )
          continue;
        if (condition !== 'any' && !text.toLowerCase().includes(condition)) continue;
        if (verifiedOnly && !retailer.verified) continue;
        const trustLabel = retailer.verified ? 'Authorized' : 'Unverified';
        listings.push({
          title: item.title || `${retailerKey} listing`,
          price,
          priceFormatted: `$${price.toFixed(2)}`,
          retailer: retailerKey,
          condition: condition === 'any' ? 'new' : condition,
          url: item.url,
          dealScore: retailer.verified ? 0.75 : 0.5,
          trustTier: retailer.trustTier,
          sellerTrustScore: retailer.verified ? 95 : 70,
          isVerifiedSeller: retailer.verified,
          trustLabel,
        });
      }
    };

    collect(searchItems.filter((item) => belongsToRetailer(item.url, retailer.domain)));
    if (listings.length === beforeRetailer) {
      // Site-scoped SERP when the general result set omitted this retailer.
      // Soft-fail: upstream 4xx/5xx on site: queries must not poison the whole
      // shop run (write-fence RED TC-7 expects unfenced shop_products to resolve).
      try {
        const scoped = await fetchJinaSearchItems(
          `${query} site:${retailer.domain}`,
          apiKey,
          signal
        );
        collect(scoped.filter((item) => belongsToRetailer(item.url, retailer.domain)));
      } catch {
        /* optional fallback */
      }
    }
    if (listings.length === beforeRetailer) {
      try {
        collect(await fetchRetailerPage(retailerKey, query, apiKey, signal));
      } catch (error) {
        errors.push(`${retailerKey}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  if (errors.length > 0 && listings.length === 0)
    throw new Error(`RETAILER_ERROR: ${errors.join('; ')}`);
  const unique = [
    ...new Map(
      listings.map((item) => [
        createHash('sha256').update(`${item.title}:${item.retailer}`).digest('hex'),
        item,
      ])
    ).values(),
  ]
    .sort((a, b) => b.dealScore - a.dealScore || a.price - b.price)
    .slice(0, 50);
  await sql.begin(async (tx) => {
    let bestDealId: string | null = null;
    for (const [index, listing] of unique.entries()) {
      const listingId = randomUUID();
      if (index === 0) bestDealId = listingId;
      await tx`
        INSERT INTO shop_listings (id, session_id, title, price, currency, condition, retailer, url,
          product_hash, deal_score, trust_tier, seller_trust_score, is_verified_seller, is_duplicate)
        VALUES (${listingId}::uuid, ${sessionId}, ${listing.title}, ${listing.price}, 'USD', ${listing.condition},
          ${listing.retailer}, ${listing.url}, ${createHash('sha256').update(`${listing.title}:${listing.retailer}`).digest('hex')},
          ${listing.dealScore}, ${String(listing.trustTier)}, ${listing.sellerTrustScore}, ${listing.isVerifiedSeller}, ${index > 0 && unique[index - 1]?.title === listing.title})
      `;
    }
    await tx`
      UPDATE shop_sessions SET status = 'completed', total_listings = ${unique.length},
        best_deal_id = ${bestDealId}::uuid, completed_at = now(), updated_at = now()
      WHERE id = ${sessionId}::uuid
    `;
  });
  return { listings: unique, durationMs: Date.now() - started };
}

export async function executePostgresMcpTool(
  id: string,
  input: Record<string, unknown>,
  options?: {
    databaseUrl?: string;
    signal?: AbortSignal;
    onProgress?: (message: string) => Promise<void> | void;
  }
): Promise<unknown> {
  const sql = createSql(
    resolveHolocronNonprodDatabaseUrl({
      databaseUrl: options?.databaseUrl,
      context: `MCP tool ${id}`,
    })
  );
  try {
    // Check cancellation at entry. A cancellation during the pause read belongs
    // to the handler, which may need to record its terminal state.
    if (options?.signal?.aborted) throw new Error('MCP request cancelled');
    if (isMcpMutationTool(id, manifestRoot)) {
      // Keep the admission-time decision if the old fence lifts while we
      // await Postgres. The archive refusal still takes precedence.
      const wasFenced = isMigrationReadOnly();
      await assertOldSystemWritable(sql);
      if (wasFenced || isMigrationReadOnly()) throw migrationReadOnlyMcpError(id);
    }
    switch (id) {
      case 'get_research_session': {
        const sessionId = String(input.sessionId);
        const sessions = await sql`
          SELECT id::text AS "_id", id::text AS "sessionId", topic, status
          FROM research_sessions WHERE id = ${sessionId}::uuid LIMIT 1
        `;
        // Bare ZodObject output — missing session returns empty object (not null).
        if (!sessions[0]) return {};
        const iterations = await sql`
          SELECT id::text AS "_id", iteration_number AS "iterationNumber", status,
                 findings_summary AS "findingsSummary", summary, sources, findings
          FROM research_iterations WHERE session_id = ${sessionId} ORDER BY iteration_number ASC
        `;
        return { ...sessions[0], topic: sessions[0].topic ?? '', iterations };
      }
      case 'search_research': {
        const query = String(input.query).toLowerCase();
        const limit = Math.min(Number(input.limit ?? 20), 100);
        const rows = await sql`
          SELECT id::text AS "sessionId", COALESCE(topic, '') AS topic, status,
                 (EXTRACT(EPOCH FROM created_at) * 1000)::float8 AS "createdAt",
                 (CASE WHEN lower(COALESCE(topic, '')) LIKE ${`%${query}%`} THEN 1.0 ELSE 0.0 END)::float8 AS "relevanceScore"
          FROM research_sessions
          WHERE lower(COALESCE(topic, '')) LIKE ${`%${query}%`}
          ORDER BY "relevanceScore" DESC, created_at DESC LIMIT ${limit}
        `;
        return { sessions: rows, totalResults: rows.length };
      }
      case 'deep_research': {
        return await kickoffResearch({
          topic: String(input.topic),
          mode:
            input.mode === 'auto' || input.mode === 'depth' || input.mode === 'breadth'
              ? input.mode
              : 'auto',
          maxRounds: typeof input.maxRounds === 'number' ? input.maxRounds : undefined,
          focus: Array.isArray(input.focus) ? input.focus.map(String) : undefined,
          onBudgetExhausted:
            input.onBudgetExhausted === 'ask' || input.onBudgetExhausted === 'partial'
              ? input.onBudgetExhausted
              : undefined,
          conversationId:
            typeof input.conversationId === 'string' ? input.conversationId : undefined,
          sql,
        });
      }
      case 'quick_research': {
        return await kickoffResearch({
          topic: String(input.topic),
          forceQuick: true,
          focus: Array.isArray(input.focus) ? input.focus.map(String) : undefined,
          conversationId:
            typeof input.conversationId === 'string' ? input.conversationId : undefined,
          sql,
        });
      }
      case 'deep_research_result': {
        // Read-only snapshot — mutation fence still runs above; tool is not in
        // the mutation manifest so soak-fence stays open under read-only.
        const sessionId = String(input.sessionId);
        const waitMs = Math.min(Math.max(Number(input.waitMs ?? 0), 0), 60_000);
        const includeFindings = Boolean(input.includeFindings);
        if (waitMs > 0) {
          await new Promise((r) => setTimeout(r, waitMs));
        }
        const sessions = await sql<
          {
            sessionId: string;
            status: string;
            phase: string | null;
            progress: unknown;
            research_mode: string | null;
            current_iteration: number | null;
            max_iterations: number | null;
            coverage_score: number | null;
            document_id: string | null;
            findings: unknown;
            plan: unknown;
            started_at: Date | string | null;
            created_at: Date | string;
            completed_at: Date | string | null;
            error_reason: string | null;
          }[]
        >`
          SELECT id::text AS "sessionId", status, phase, progress, research_mode,
                 current_iteration, max_iterations, coverage_score,
                 document_id::text AS document_id, findings, plan,
                 started_at, created_at, completed_at, error_reason
          FROM research_sessions WHERE id = ${sessionId}::uuid LIMIT 1
        `;
        const session = sessions[0];
        if (!session) throw new Error('NOT_FOUND: research session does not exist');

        const modeRaw = (session.research_mode ?? '').toLowerCase();
        const mode =
          modeRaw === 'quick' || modeRaw === 'breadth' || modeRaw === 'depth'
            ? modeRaw
            : session.research_mode === 'simple'
              ? 'quick'
              : 'depth';

        const terminal = ['completed', 'failed', 'cancelled'].includes(session.status);
        const startedAtMs = session.started_at
          ? new Date(session.started_at).getTime()
          : new Date(session.created_at).getTime();
        const endMs = session.completed_at ? new Date(session.completed_at).getTime() : Date.now();
        const elapsedMs = Math.max(0, endMs - startedAtMs);

        const progressObj =
          session.progress &&
          typeof session.progress === 'object' &&
          !Array.isArray(session.progress)
            ? (session.progress as Record<string, unknown>)
            : {};
        const round = Number(progressObj.round ?? session.current_iteration ?? 0);
        const maxRounds = Number(progressObj.maxRounds ?? session.max_iterations ?? 1);
        const progress = {
          round: Number.isFinite(round) ? round : 0,
          maxRounds: Number.isFinite(maxRounds) ? maxRounds : 1,
          subQuestionsTotal: Number(progressObj.subQuestionsTotal ?? 0),
          subQuestionsClosed: Number(progressObj.subQuestionsClosed ?? 0),
          findingsVerified: Number(progressObj.findingsVerified ?? 0),
          elapsedMs,
        };

        const iterations = await sql<
          {
            n: number;
            summary: string | null;
            feedback: string | null;
            refined_queries: unknown;
            sources: unknown;
          }[]
        >`
          SELECT iteration_number AS n, summary, feedback, refined_queries, sources
          FROM research_iterations
          WHERE session_id = ${sessionId}::uuid
          ORDER BY iteration_number DESC
          LIMIT 1
        `;
        const latest = iterations[0];
        const lastIteration = latest
          ? {
              n: Number(latest.n),
              summary: latest.summary ?? '',
              feedback: latest.feedback ?? '',
              refinedQueries: Array.isArray(latest.refined_queries)
                ? latest.refined_queries.map(String)
                : [],
              sources: Array.isArray(latest.sources)
                ? (latest.sources as Array<Record<string, unknown>>)
                : [],
            }
          : undefined;

        const plan =
          session.plan && typeof session.plan === 'object' && !Array.isArray(session.plan)
            ? (session.plan as Record<string, unknown>)
            : {};
        const findingsObj =
          session.findings &&
          typeof session.findings === 'object' &&
          !Array.isArray(session.findings)
            ? (session.findings as Record<string, unknown>)
            : {};
        const gateFromFindings =
          findingsObj.gate &&
          typeof findingsObj.gate === 'object' &&
          !Array.isArray(findingsObj.gate)
            ? (findingsObj.gate as Record<string, unknown>)
            : null;
        const gateFromPlan =
          plan.gate && typeof plan.gate === 'object' && !Array.isArray(plan.gate)
            ? (plan.gate as Record<string, unknown>)
            : null;
        const gateRaw = gateFromFindings ?? gateFromPlan;
        const gate = gateRaw
          ? {
              admitted: Boolean(gateRaw.admitted),
              missingComponents: Array.isArray(gateRaw.missingComponents)
                ? gateRaw.missingComponents.map(String)
                : [],
              independentSourceCount: Number(gateRaw.independentSourceCount ?? 0),
              reasonCode: String(
                gateRaw.reasonCode ?? (gateRaw.admitted ? 'admitted' : 'pending_evidence')
              ),
            }
          : {
              admitted: false,
              missingComponents: [] as string[],
              independentSourceCount: 0,
              reasonCode: terminal
                ? session.status === 'cancelled'
                  ? 'cancelled'
                  : session.status === 'failed'
                    ? 'failed'
                    : 'pending_evidence'
                : 'in_progress',
            };

        return {
          sessionId: session.sessionId,
          status: session.status,
          ...(session.phase ? { phase: session.phase } : {}),
          terminal,
          mode,
          progress,
          ...(typeof latest?.summary === 'string' && latest.summary
            ? { summary: latest.summary }
            : {}),
          ...(includeFindings && session.findings != null ? { findings: session.findings } : {}),
          ...(session.document_id ? { documentId: session.document_id } : {}),
          ...(session.coverage_score != null
            ? { coverageScore: Number(session.coverage_score) }
            : {}),
          ...(session.status === 'failed' && session.error_reason
            ? { stopReason: session.error_reason, partial: true }
            : {}),
          ...(session.status === 'cancelled' ? { stopReason: 'cancelled', partial: true } : {}),
          elapsedMs,
          nextPollAfterMs: terminal ? 0 : mode === 'quick' ? 500 : 1_500,
          ...(lastIteration ? { lastIteration } : {}),
          gate,
        };
      }
      case 'deep_research_control': {
        const sessionId = String(input.sessionId);
        const action = input.action === 'steer' ? 'steer' : 'cancel';
        const controlRequestKey =
          typeof input.controlRequestKey === 'string' && input.controlRequestKey.trim()
            ? input.controlRequestKey.trim()
            : createHash('sha256')
                .update(
                  JSON.stringify({
                    sessionId,
                    action,
                    note: input.note ?? null,
                    addSubQuestions: input.addSubQuestions ?? null,
                    dropSubQuestions: input.dropSubQuestions ?? null,
                    stop: input.stop ?? null,
                    extendBudget: input.extendBudget ?? null,
                  })
                )
                .digest('hex')
                .slice(0, 32);

        if (action === 'cancel') {
          // Replay by controlRequestKey stored on plan.
          const existing = await sql<{ status: string; plan: unknown }[]>`
            SELECT status, plan FROM research_sessions WHERE id = ${sessionId}::uuid LIMIT 1
          `;
          if (!existing[0]) throw new Error('NOT_FOUND: research session does not exist');
          const plan =
            existing[0].plan &&
            typeof existing[0].plan === 'object' &&
            !Array.isArray(existing[0].plan)
              ? (existing[0].plan as Record<string, unknown>)
              : {};
          const controls = Array.isArray(plan.controlRequests)
            ? (plan.controlRequests as Array<Record<string, unknown>>)
            : [];
          const prior = controls.find(
            (c) => c.controlRequestKey === controlRequestKey && c.action === 'cancel'
          );
          if (prior) {
            return {
              sessionId,
              action: 'cancel' as const,
              accepted: true,
              status: existing[0].status,
              controlRequestKey,
              replay: true,
            };
          }

          const cancelled = await cancelResearchSession(sessionId, { sql });
          if (!cancelled.ok) {
            throw new Error(`INVALID_STATE: ${cancelled.error}`);
          }
          const nextControls = [
            ...controls,
            {
              action: 'cancel',
              controlRequestKey,
              createdAt: new Date().toISOString(),
            },
          ];
          await sql`
            UPDATE research_sessions
            SET plan = COALESCE(plan, '{}'::jsonb) || ${sql.json(
              toSqlJsonValue({ controlRequests: nextControls })
            )},
                updated_at = now()
            WHERE id = ${sessionId}::uuid
          `;
          return {
            sessionId,
            action: 'cancel' as const,
            accepted: true,
            status: cancelled.status,
            controlRequestKey,
            replay: false,
          };
        }

        const steered = await steerResearchSession({
          sessionId,
          note: typeof input.note === 'string' ? input.note : undefined,
          addSubQuestions: Array.isArray(input.addSubQuestions)
            ? input.addSubQuestions.map(String)
            : undefined,
          dropSubQuestions: Array.isArray(input.dropSubQuestions)
            ? input.dropSubQuestions.map(String)
            : undefined,
          stop: typeof input.stop === 'boolean' ? input.stop : undefined,
          extendBudget: typeof input.extendBudget === 'boolean' ? input.extendBudget : undefined,
          controlRequestKey,
          sql,
        });
        if (!steered.ok) {
          throw new Error(
            steered.error.startsWith('INVALID_STATE')
              ? steered.error
              : `INVALID_STATE: ${steered.error}`
          );
        }
        return {
          sessionId: steered.sessionId,
          action: 'steer' as const,
          accepted: steered.accepted,
          status: steered.status,
          controlRequestKey: steered.controlRequestKey,
          replay: steered.replay,
          appliesAtRound: steered.appliesAtRound,
        };
      }
      case 'shop_products': {
        const query = String(input.query);
        const condition = String(input.condition ?? 'any');
        const priceMin = typeof input.priceMin === 'number' ? input.priceMin : null;
        const priceMax = typeof input.priceMax === 'number' ? input.priceMax : null;
        const retailers = (
          Array.isArray(input.retailers)
            ? input.retailers.map(String)
            : ['amazon', 'ebay', 'newegg', 'bestbuy']
        ).sort();
        const verifiedOnly = Boolean(input.verifiedOnly);
        const existing = await sql`
          SELECT id::text AS "sessionId", status, total_listings AS "totalListings"
          FROM shop_sessions
          WHERE query = ${query} AND condition = ${condition}
            AND price_min IS NOT DISTINCT FROM ${priceMin}
            AND price_max IS NOT DISTINCT FROM ${priceMax}
            AND retailers = ${sql.json(retailers)}
            AND verified_only IS NOT DISTINCT FROM ${verifiedOnly}
            AND status = 'completed'
            AND COALESCE(total_listings, 0) > 0
          ORDER BY created_at DESC LIMIT 1
        `;
        if (existing[0]) {
          const listings = await sql`
            SELECT title, price, retailer, condition, url, deal_score AS "dealScore",
                   trust_tier::int AS "trustTier", seller_trust_score AS "sellerTrustScore",
                   is_verified_seller AS "isVerifiedSeller"
            FROM shop_listings WHERE session_id = ${existing[0].sessionId}
            ORDER BY deal_score DESC NULLS LAST, price ASC
          `;
          const replayListings = listings.map((listing) => ({
            ...listing,
            priceFormatted: `$${Number(listing.price).toFixed(2)}`,
            trustLabel: listing.isVerifiedSeller ? 'Authorized' : 'Unverified',
          }));
          // Empty completed sessions are not durable successes — re-run live search.
          if (replayListings.length > 0) {
            return {
              sessionId: existing[0].sessionId,
              status: existing[0].status,
              totalListings: Number(existing[0].totalListings ?? replayListings.length),
              bestDeal: replayListings[0] ?? null,
              listings: replayListings,
            };
          }
        }
        const rows = await sql<Array<{ sessionId: string; status: string }>>`
          INSERT INTO shop_sessions (id, query, condition, price_min, price_max, retailers, verified_only, status)
          VALUES (${randomUUID()}::uuid, ${query}, ${condition}, ${priceMin}, ${priceMax},
                  ${sql.json(retailers)}, ${verifiedOnly}, 'pending')
          RETURNING id::text AS "sessionId", status
        `;
        const session = rows[0];
        if (!session) {
          throw new Error('SHOP_SESSION_CREATE_FAILED: insert returned no session');
        }
        try {
          const result = await runLiveShopSearch(
            sql,
            session.sessionId,
            query,
            retailers,
            condition,
            priceMin,
            priceMax,
            verifiedOnly,
            options?.signal
          );
          return {
            sessionId: session.sessionId,
            status: 'completed',
            totalListings: result.listings.length,
            bestDeal: result.listings[0] ?? null,
            listings: result.listings,
          };
        } catch (error) {
          const cancelled = options?.signal?.aborted === true;
          await sql`
            UPDATE shop_sessions SET status = ${cancelled ? 'cancelled' : 'failed'},
              error_reason = ${error instanceof Error ? error.message : String(error)},
              completed_at = now(), updated_at = now()
            WHERE id = ${session.sessionId}::uuid
          `;
          throw error;
        }
      }
      case 'assimilate_creator': {
        const profileId = String(input.profileId);
        const profile = await sql`
          SELECT id::text AS id FROM creator_profiles WHERE id = ${profileId}::uuid LIMIT 1
        `;
        if (!profile[0])
          return { success: false, status: 'failed', error: 'creator profile not found' };
        const videos = await sql`
          SELECT c.content_id AS "contentId", c.url AS "sourceUrl"
          FROM subscription_sources s
          JOIN subscription_content c ON c.source_id = s.id
          WHERE s.creator_profile_id = ${profileId}::uuid
        `;
        const existing = await sql`
          SELECT count(*)::int AS count
          FROM video_transcripts v
          WHERE v.content_id IN (
            SELECT c.content_id
            FROM subscription_sources s
            JOIN subscription_content c ON c.source_id = s.id
            WHERE s.creator_profile_id = ${profileId}::uuid
          )
        `;
        const forceRegenerate = Boolean(input.forceRegenerate);
        let queued = 0;
        for (const video of videos) {
          const alreadyQueued = await sql`
            SELECT 1 FROM transcript_jobs
            WHERE content_id = ${video.contentId} AND status IN ('pending', 'running', 'in_progress')
            LIMIT 1
          `;
          if (alreadyQueued[0] && !forceRegenerate) continue;
          if (!forceRegenerate) {
            const transcript = await sql`
              SELECT 1 FROM video_transcripts WHERE content_id = ${video.contentId} LIMIT 1
            `;
            if (transcript[0]) continue;
          }
          await sql`
            INSERT INTO transcript_jobs (id, content_id, source_url, status, priority)
            VALUES (${randomUUID()}::uuid, ${video.contentId}, ${video.sourceUrl ?? null}, 'pending', 5)
          `;
          queued += 1;
        }
        return {
          success: true,
          status: queued > 0 ? 'queued' : 'completed',
          videosFound: videos.length,
          transcriptsCreated: Number(existing[0]?.count ?? 0),
          transcriptsSkipped: Math.max(0, videos.length - queued - Number(existing[0]?.count ?? 0)),
          error: null,
        };
      }
      case 'get_creator_transcripts': {
        const limit = Math.min(Number(input.limit ?? 100), 100);
        const profile = await sql`
          SELECT handle FROM creator_profiles WHERE id = ${String(input.profileId)}::uuid LIMIT 1
        `;
        if (!profile[0]) return { success: false, error: 'creator profile not found' };
        const rows = await sql`
          SELECT v.content_id AS "contentId", v.source_url AS "sourceUrl",
                 v.transcript_source AS "transcriptSource", v.preview_text AS "previewText",
                 v.word_count AS "wordCount", EXTRACT(EPOCH FROM v.generated_at) * 1000 AS "generatedAt"
          FROM subscription_sources s
          JOIN subscription_content c ON c.source_id = s.id
          JOIN video_transcripts v ON v.content_id = c.content_id
          WHERE s.creator_profile_id = ${String(input.profileId)}::uuid
          LIMIT ${limit}
        `;
        return {
          success: true,
          data: {
            profileId: String(input.profileId),
            creatorHandle: profile[0].handle ?? '',
            transcriptCount: rows.length,
            transcripts: rows,
          },
        };
      }
      case 'regenerate_transcript': {
        const contentId = String(input.contentId);
        const known = await sql`
          SELECT 1 AS ok FROM subscription_content WHERE content_id = ${contentId} LIMIT 1
        `;
        const knownVideo = known[0]
          ? known
          : await sql`SELECT 1 AS ok FROM video_transcripts WHERE content_id = ${contentId} LIMIT 1`;
        if (!knownVideo[0]) {
          throw new Error('NOT_FOUND: content does not exist');
        }
        const existing = await sql`
          SELECT id::text AS "jobId" FROM transcript_jobs
          WHERE content_id = ${contentId} AND status IN ('pending', 'running', 'in_progress')
          ORDER BY created_at DESC LIMIT 1
        `;
        if (existing[0]) {
          return {
            success: true,
            data: {
              ...existing[0],
              created: false,
              contentId,
              message: 'transcript job already exists',
            },
          };
        }
        const sourceUrl =
          typeof input.sourceUrl === 'string'
            ? input.sourceUrl
            : `https://www.youtube.com/watch?v=${contentId}`;
        const rows = await sql`
          INSERT INTO transcript_jobs (id, content_id, source_url, status, priority)
          VALUES (${randomUUID()}::uuid, ${contentId}, ${sourceUrl}, 'pending', ${Number(input.priority ?? 5)})
          RETURNING id::text AS "jobId"
        `;
        return {
          success: true,
          data: {
            jobId: rows[0]?.jobId,
            created: true,
            contentId,
            message: 'transcript job queued',
          },
        };
      }
      case 'findRecommendations': {
        return await runLiveRecommendations(
          String(input.query),
          Math.min(Number(input.count ?? 5), 7),
          typeof input.location === 'string' ? input.location : null,
          Array.isArray(input.constraints) ? input.constraints.map(String) : [],
          options?.signal
        );
      }
      case 'get_whats_new_report': {
        const rows = await sql`
          SELECT id::text AS id, period_start AS "periodStart", period_end AS "periodEnd",
                 summary_json AS report, findings_json AS findings, findings_count AS "findingsCount",
                 created_at AS "generatedAt"
          FROM whats_new_reports ORDER BY created_at DESC LIMIT 1
        `;
        const row = rows[0];
        if (!row) return null;
        // Match getWhatsNewReportOutputSchema (content/generatedAt number/report object).
        const generatedAt =
          row.generatedAt instanceof Date
            ? row.generatedAt.getTime()
            : typeof row.generatedAt === 'number'
              ? row.generatedAt
              : typeof row.generatedAt === 'string'
                ? Date.parse(row.generatedAt)
                : undefined;
        const reportObj =
          row.report && typeof row.report === 'object' && !Array.isArray(row.report)
            ? (row.report as Record<string, unknown>)
            : undefined;
        return {
          content: JSON.stringify(row.report ?? row.findings ?? {}),
          ...(Number.isFinite(generatedAt) ? { generatedAt } : {}),
          ...(reportObj ? { report: reportObj } : {}),
        };
      }
      case 'list_whats_new_reports': {
        const limit = Math.min(Number(input.limit ?? 50), 100);
        return await sql`
          SELECT id::text AS id, period_start AS "periodStart", period_end AS "periodEnd",
                 findings_count AS "findingsCount", discovery_count AS "discoveryCount",
                 release_count AS "releaseCount", trend_count AS "trendCount", created_at AS "createdAt"
          FROM whats_new_reports ORDER BY created_at DESC LIMIT ${limit}
        `;
      }
      case 'get_shop_session': {
        const rows = await sql`
          SELECT id::text AS "sessionId", query, condition, price_min AS "priceMin", price_max AS "priceMax",
                 retailers, status, total_listings AS "totalListings", best_deal_id AS "bestDealId",
                 error_reason AS "errorReason", created_at AS "createdAt", completed_at AS "completedAt"
          FROM shop_sessions WHERE id = ${String(input.sessionId)}::uuid LIMIT 1
        `;
        return { session: rows[0] ?? null };
      }
      case 'get_shop_listings': {
        const limit = Math.min(Number(input.limit ?? 100), 100);
        const rows = await sql`
          SELECT id::text AS id, title, price, original_price AS "originalPrice", currency, condition,
                 retailer, seller, seller_rating AS "sellerRating", url, image_url AS "imageUrl",
                 in_stock AS "inStock", deal_score AS "dealScore", is_duplicate AS "isDuplicate"
          FROM shop_listings WHERE session_id = ${String(input.sessionId)}
          ORDER BY ${input.sortBy === 'price' ? sql`price ASC` : sql`created_at DESC`} LIMIT ${limit}
        `;
        return { listings: rows };
      }
      case 'start_assimilation': {
        const repositoryUrl = String(input.repositoryUrl);
        const existing = await sql`
          SELECT id::text AS "sessionId", status FROM assimilation_sessions
          WHERE repository_url = ${repositoryUrl} AND status NOT IN ('cancelled', 'completed')
          ORDER BY created_at DESC LIMIT 1
        `;
        if (existing[0]) return { ...existing[0], existing: true };
        const sessionId = randomUUID();
        const autoApprove = Boolean(input.autoApprove);
        const profile = String(input.profile ?? 'standard');
        const rows = await sql`
          INSERT INTO assimilation_sessions (id, repository_url, profile, status, auto_approve)
          VALUES (${sessionId}::uuid, ${repositoryUrl}, ${profile}, ${autoApprove ? 'running' : 'planning'}, ${autoApprove})
          RETURNING id::text AS "sessionId", status
        `;
        if (!autoApprove) return { ...rows[0], existing: false };
        await options?.onProgress?.('plan: running Mastra assimilate-repo workflow');
        const wf = await runAssimilateRepo({
          repositoryUrl,
          profile: profile === 'fast' || profile === 'thorough' ? profile : 'standard',
          autoApprove: true,
          sessionId,
          plantedCrawler: process.env.HOLO_ASSIMILATE_PLANTED === '1',
        });
        if (wf.status === 'success') {
          const out = wf.result;
          await sql`
            UPDATE assimilation_sessions
            SET status = 'completed', plan_content = ${out.markdown}, plan_summary = ${out.verdict},
                completed_at = now(), updated_at = now()
            WHERE id = ${sessionId}::uuid
          `;
          await options?.onProgress?.(
            `report: verdict=${out.verdict} verified=${out.verifiedRead}/${out.inScope}`
          );
          return {
            sessionId,
            status: 'completed',
            existing: false,
            verdict: out.verdict,
            markdown: out.markdown,
          };
        }
        const err =
          wf.status === 'failed' && 'error' in wf
            ? String((wf as { error?: { message?: string } }).error?.message ?? wf.status)
            : wf.status;
        await sql`
          UPDATE assimilation_sessions
          SET status = ${wf.status === 'suspended' ? 'pending_approval' : 'failed'},
              error_reason = ${err}, updated_at = now()
          WHERE id = ${sessionId}::uuid
        `;
        if (wf.status === 'suspended') {
          return { sessionId, status: 'pending_approval', existing: false };
        }
        throw new Error(`ASSIMILATE_FAILED: ${err}`);
      }
      case 'get_assimilation_status': {
        const rows = await sql`
          SELECT id::text AS "_id", status, profile, repository_name AS "repositoryName",
                 repository_url AS "repositoryUrl", current_iteration AS "currentIteration",
                 max_iterations AS "maxIterations", dimension_scores AS "dimensionScores",
                 estimated_cost_usd AS "estimatedCostUsd", plan_summary AS "planSummary",
                 plan_content AS "planContent", document_id AS "documentId", error_reason AS "errorReason",
                 (EXTRACT(EPOCH FROM created_at) * 1000)::float8 AS "createdAt",
                 (EXTRACT(EPOCH FROM completed_at) * 1000)::float8 AS "completedAt"
          FROM assimilation_sessions WHERE id = ${String(input.sessionId)}::uuid LIMIT 1
        `;
        return rows[0] ?? null;
      }
      case 'approve_assimilation_plan': {
        const sessionId = String(input.sessionId);
        const current = await sql`
          SELECT status FROM assimilation_sessions WHERE id = ${sessionId}::uuid LIMIT 1
        `;
        if (!current[0]) throw new Error('NOT_FOUND: assimilation session does not exist');
        // Idempotent by sessionId — already-approved (running) is a safe no-op.
        if (current[0].status === 'running' || current[0].status === 'in_progress') {
          return { approved: true, sessionId };
        }
        const rows = await sql`
          UPDATE assimilation_sessions SET status = 'running', updated_at = now()
          WHERE id = ${sessionId}::uuid AND status IN ('pending_approval', 'planning')
          RETURNING id
        `;
        if (!rows[0])
          throw new Error('INVALID_STATE: assimilation session is not awaiting approval');
        return { approved: true, sessionId };
      }
      case 'reject_assimilation_plan': {
        const sessionId = String(input.sessionId);
        const feedback = typeof input.feedback === 'string' ? input.feedback : null;
        const current = await sql`
          SELECT status, plan_feedback AS "planFeedback"
          FROM assimilation_sessions WHERE id = ${sessionId}::uuid LIMIT 1
        `;
        if (!current[0]) throw new Error('NOT_FOUND: assimilation session does not exist');
        const targetStatus = feedback ? 'planning' : 'rejected';
        // Idempotent by (sessionId, feedback) — same reject/replan is a safe no-op.
        if (
          current[0].status === targetStatus &&
          (feedback == null || current[0].planFeedback === feedback)
        ) {
          return { rejected: true, sessionId, replanning: Boolean(feedback) };
        }
        const rows = await sql`
          UPDATE assimilation_sessions
          SET status = ${targetStatus}, plan_feedback = ${feedback}, updated_at = now()
          WHERE id = ${sessionId}::uuid AND status IN ('pending_approval', 'planning')
          RETURNING id
        `;
        if (!rows[0])
          throw new Error('INVALID_STATE: assimilation session is not awaiting approval');
        return {
          rejected: true,
          sessionId,
          replanning: Boolean(feedback),
        };
      }
      case 'cancel_assimilation': {
        const sessionId = String(input.sessionId);
        const current = await sql`
          SELECT status FROM assimilation_sessions WHERE id = ${sessionId}::uuid LIMIT 1
        `;
        if (!current[0]) throw new Error('NOT_FOUND: assimilation session does not exist');
        // Idempotent by sessionId — already-cancelled is a safe no-op.
        if (current[0].status === 'cancelled' || current[0].status === 'canceled') {
          return { cancelled: true, sessionId };
        }
        const rows = await sql`
          UPDATE assimilation_sessions SET status = 'cancelled', updated_at = now(), completed_at = now()
          WHERE id = ${sessionId}::uuid AND status NOT IN ('completed', 'cancelled', 'canceled')
          RETURNING id
        `;
        if (!rows[0]) throw new Error('NOT_FOUND: assimilation session is not cancellable');
        return { cancelled: true, sessionId };
      }
      case 'steer_assimilation': {
        const rows = await sql`
          UPDATE assimilation_sessions SET steering_note = ${String(input.note)}, updated_at = now()
          WHERE id = ${String(input.sessionId)}::uuid AND status NOT IN ('completed', 'cancelled', 'canceled')
          RETURNING id
        `;
        if (!rows[0]) throw new Error('NOT_FOUND: assimilation session is not steerable');
        return { steered: true, sessionId: String(input.sessionId) };
      }
      case 'search_improvements': {
        const query = String(input.query);
        const limit = Math.min(Number(input.limit ?? 20), 100);
        return await sql`
          SELECT id::text AS "_id", description, title, status, source_screen AS "sourceScreen",
                 ts_rank(search_vector, websearch_to_tsquery('english', ${query}))::float8 AS score
          FROM improvement_requests
          WHERE search_vector @@ websearch_to_tsquery('english', ${query})
          ORDER BY score DESC, created_at DESC LIMIT ${limit}
        `;
      }
      case 'get_improvement': {
        const rows = await sql`
          SELECT id::text AS "_id", description, status, source_screen AS "sourceScreen",
                 closure_reason AS "closedReason", (EXTRACT(EPOCH FROM closed_at) * 1000)::float8 AS "closedAt",
                 (EXTRACT(EPOCH FROM created_at) * 1000)::float8 AS "createdAt"
          FROM improvement_requests WHERE id = ${String(input.id)}::uuid LIMIT 1
        `;
        return rows[0] ?? null;
      }
      case 'list_improvements': {
        const status =
          input.status === 'closed' ? 'completed' : input.status === 'open' ? 'pending' : null;
        const limit = Math.min(Number(input.limit ?? 100), 100);
        return await sql`
          SELECT id::text AS "_id", description, status, source_screen AS "sourceScreen",
                 EXTRACT(EPOCH FROM created_at) * 1000 AS "createdAt"
          FROM improvement_requests
          WHERE (${status}::text IS NULL OR status = ${status})
          ORDER BY created_at DESC LIMIT ${limit}
        `;
      }
      case 'add_improvement': {
        const ids: string[] = [];
        for (const item of input.items as Array<{ description: string; sourceScreen?: string }>) {
          const rows = await sql`
            INSERT INTO improvement_requests (id, description, source_screen, status)
            VALUES (${randomUUID()}::uuid, ${item.description}, ${item.sourceScreen ?? null}, 'pending')
            RETURNING id::text AS id
          `;
          if (rows[0]) ids.push(String(rows[0].id));
        }
        return { created: ids.length, ids };
      }
      case 'close_improvement':
      case 'set_improvement_status': {
        const requestId = String(input.id);
        const closed = id === 'close_improvement' || input.status === 'closed';
        const dbStatus = closed ? 'completed' : 'pending';
        await sql`
          UPDATE improvement_requests
          SET status = ${dbStatus},
              closure_reason = ${typeof input.reason === 'string' ? input.reason : null},
              closure_evidence = ${sql.json(toSqlJsonValue(input.evidence ?? []))},
              closed_at = CASE WHEN ${closed} THEN now() ELSE NULL END,
              updated_at = now()
          WHERE id = ${requestId}::uuid
          RETURNING id::text AS id, status
        `;
        return { id: requestId, status: closed ? 'closed' : 'open' };
      }
      case 'search_vector': {
        const embedding = `[${(input.embedding as number[]).join(',')}]`;
        const limit = Math.min(Number(input.limit ?? 20), 100);
        const rows = await sql`
          SELECT id::text AS _id, situating_header AS title, text AS content, (1 - (embedding <=> ${embedding}::vector))::float8 AS score
          FROM passages
          WHERE embedding IS NOT NULL
          ORDER BY embedding <=> ${embedding}::vector LIMIT ${limit}
        `;
        return {
          results: rows.map((row) => asSearchResultRow(row as Record<string, unknown>)),
          totalResults: rows.length,
        };
      }
      case 'get_subscription_content': {
        const limit = Math.min(Number(input.limit ?? 100), 100);
        const researchStatus =
          typeof input.researchStatus === 'string' ? input.researchStatus : null;
        const rows = await sql`
          SELECT id::text AS id, source_id AS "sourceId", content_id AS "contentId", title, url,
                 metadata_json AS metadata, research_status AS "researchStatus", discovered_at AS "discoveredAt"
          FROM subscription_content
          WHERE source_id = ${String(input.subscriptionId)}
            AND (${researchStatus}::text IS NULL OR research_status = ${researchStatus})
          ORDER BY discovered_at DESC LIMIT ${limit}
        `;
        return { content: rows };
      }
      case 'set_subscription_filter': {
        // Idempotent by (sourceId|sourceType, ruleName) — return existing row on replay.
        const sourceId = typeof input.sourceId === 'string' ? input.sourceId : null;
        const sourceType = typeof input.sourceType === 'string' ? input.sourceType : null;
        const ruleName = String(input.ruleName);
        const ruleValue =
          typeof input.ruleValue === 'string' ? input.ruleValue : JSON.stringify(input.ruleValue);
        const weight = typeof input.weight === 'number' ? input.weight : null;
        if (!sourceId && !sourceType) {
          throw new Error('VALIDATION_ERROR: Neither sourceId nor sourceType provided');
        }
        const existing = await sql`
          SELECT id::text AS "filterId", rule_name AS "ruleName", rule_type AS "ruleType",
                 rule_value AS "ruleValue", weight
          FROM subscription_filters
          WHERE rule_name = ${ruleName}
            AND (
              (${sourceId}::text IS NOT NULL AND source_id = ${sourceId})
              OR (
                ${sourceId}::text IS NULL
                AND ${sourceType}::text IS NOT NULL
                AND source_type = ${sourceType}
              )
            )
          ORDER BY created_at DESC
          LIMIT 1
        `;
        if (existing[0]) {
          await sql`
            UPDATE subscription_filters
            SET rule_type = ${String(input.ruleType)},
                rule_value = ${ruleValue},
                weight = ${weight},
                source_id = COALESCE(${sourceId}, source_id),
                source_type = COALESCE(${sourceType}, source_type)
            WHERE id = ${String(existing[0].filterId)}::uuid
          `;
          return asFilterResult(existing[0] as Record<string, unknown>, {
            ruleName,
            ruleType: String(input.ruleType),
            ruleValue,
            weight,
          });
        }
        const rows = await sql`
          INSERT INTO subscription_filters (id, source_id, source_type, rule_name, rule_type, rule_value, weight)
          VALUES (${randomUUID()}::uuid, ${sourceId}, ${sourceType}, ${ruleName},
                  ${String(input.ruleType)}, ${ruleValue}, ${weight})
          RETURNING id::text AS "filterId", rule_name AS "ruleName", rule_type AS "ruleType", rule_value AS "ruleValue", weight
        `;
        const inserted = rows[0];
        if (!inserted)
          throw new Error('INTERNAL_SERVER_ERROR: Postgres set_subscription_filter insert failed');
        return asFilterResult(inserted as Record<string, unknown>);
      }
      case 'get_subscription_filters': {
        const subscriptionId =
          typeof input.subscriptionId === 'string' ? input.subscriptionId : null;
        const sourceType = typeof input.sourceType === 'string' ? input.sourceType : null;
        const rows = await sql`
          SELECT id::text AS "filterId", source_id AS "sourceId", source_type AS "sourceType",
                 rule_name AS "ruleName", rule_type AS "ruleType", rule_value AS "ruleValue", weight
          FROM subscription_filters
          WHERE (${subscriptionId}::text IS NULL OR source_id = ${subscriptionId})
            AND (${sourceType}::text IS NULL OR source_type = ${sourceType})
          ORDER BY created_at DESC
        `;
        return { filters: rows };
      }
      case 'check_subscriptions': {
        const sourceType = typeof input.sourceType === 'string' ? input.sourceType : null;
        const sources = await sql<
          Array<{
            id: string;
            identifier: string;
            name: string | null;
            sourceType: string;
            feedUrl: string;
          }>
        >`
          SELECT id::text AS id, identifier, name, source_type AS "sourceType",
                 feed_url AS "feedUrl"
          FROM subscription_sources
          WHERE feed_url IS NOT NULL
            AND (${sourceType}::text IS NULL OR source_type = ${sourceType})
          ORDER BY created_at ASC
        `;
        let totalFetched = 0;
        let totalQueued = 0;
        const errors: string[] = [];
        for (const source of sources) {
          try {
            if (options?.signal?.aborted) throw new Error('MCP request cancelled');
            const response = await fetch(source.feedUrl, {
              headers: {
                Accept: 'application/atom+xml, application/rss+xml, application/xml, text/xml',
                'User-Agent': 'Holocron/1.0 subscription-check',
              },
              signal: options?.signal,
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const body = await response.text();
            const entries = parseFeedEntries(body);
            if (entries.length === 0) throw new Error('feed contained no Atom/RSS entries');
            totalFetched += entries.length;
            for (const entry of entries) {
              const inserted = await sql`
                INSERT INTO subscription_content (
                  id, source_id, content_id, title, url, metadata_json,
                  passed_filter, research_status, discovered_at
                )
                SELECT ${randomUUID()}::uuid, ${source.id}::uuid, ${entry.contentId},
                       ${entry.title}, ${entry.url},
                       ${sql.json(
                         toSqlJsonValue({
                           feedUrl: source.feedUrl,
                           publishedAt: entry.publishedAt,
                           summary: entry.summary,
                         })
                       )},
                       true, 'pending', COALESCE(${entry.publishedAt}::timestamptz, now())
                WHERE NOT EXISTS (
                  SELECT 1 FROM subscription_content
                  WHERE source_id = ${source.id}::uuid AND content_id = ${entry.contentId}
                )
                RETURNING id::text AS id
              `;
              totalQueued += inserted.length;
            }
            await sql`
              UPDATE subscription_sources SET last_checked = now(), updated_at = now()
              WHERE id = ${source.id}::uuid
            `;
          } catch (error) {
            errors.push(
              `${source.identifier}: ${error instanceof Error ? error.message : String(error)}`
            );
          }
        }
        return {
          sourcesChecked: sources.length,
          totalFetched,
          totalQueued,
          errors,
        };
      }
      case 'search_fts': {
        const query = String(input.query);
        const limit = Math.min(Number(input.limit ?? 20), 100);
        const rows = await sql`
          SELECT id::text AS _id, title, content,
                 ts_rank(search_vector, websearch_to_tsquery('english', ${query}))::float8 AS score
          FROM documents
          WHERE search_vector @@ websearch_to_tsquery('english', ${query})
          ORDER BY score DESC, created_at DESC
          LIMIT ${limit}
        `;
        return {
          results: rows.map((row) => asSearchResultRow(row as Record<string, unknown>)),
          totalResults: rows.length,
        };
      }
      case 'hybrid_search': {
        const query = String(input.query);
        const limit = Math.min(Number(input.limit ?? 20), 100);
        // FR-BFF-11 / LIB09-001: scope routes the document-scoped sibling.
        // scope omitted / 'sources' keeps the pre-change wire behavior
        // byte-identical (four-field rows, same ranker). Top-level unknown
        // keys (the stdio caller's category) stay Zod-stripped upstream and
        // are ignored here exactly as before.
        const scope = input.scope === 'documents' ? 'documents' : 'sources';
        const filtersRaw = isRecord(input.filters)
          ? (input.filters as Record<string, unknown>)
          : {};
        const filterEntries = Object.entries(filtersRaw).filter(
          ([, value]) => value !== undefined && value !== null && String(value).length > 0
        );
        if (filterEntries.length > 0 && scope !== 'documents') {
          // Loud activation — never a silent strip, never a 500: the gateway
          // surfaces this as a clean isError tool-validation result.
          throw new Error('INVALID_INPUT: filters require scope "documents"');
        }
        const filters =
          scope === 'documents' && filterEntries.length > 0
            ? (Object.fromEntries(filterEntries) as RrfDocumentFilters)
            : undefined;
        try {
          if (scope === 'documents') {
            const hybrid = await rrfHybridDocumentSearch(createDb(sql), sql, {
              query,
              limit,
              ...(filters !== undefined ? { filters } : {}),
            });
            // LIB10-002: every scope:'documents' answer carries the
            // archive-wide facet vocabularies — including the empty-query
            // early return. totalResults keeps its meaning on BOTH scopes:
            // the number of rows in this response.
            const facets = await readDocumentFacets(sql);
            return {
              results: hybrid.results.map(
                ({
                  _id,
                  title,
                  content,
                  score,
                  document_id,
                  category,
                  status,
                  is_public,
                  updated_at,
                  research_type,
                }) => ({
                  _id,
                  ...(title !== undefined ? { title } : {}),
                  ...(content !== undefined ? { content } : {}),
                  ...(score !== undefined ? { score } : {}),
                  ...(document_id !== undefined ? { documentId: document_id } : {}),
                  ...(category !== undefined ? { category } : {}),
                  ...(status !== undefined ? { status } : {}),
                  ...(is_public !== undefined ? { isPublic: is_public } : {}),
                  ...(updated_at !== undefined ? { updatedAt: updated_at } : {}),
                  ...(research_type !== undefined ? { researchType: research_type } : {}),
                })
              ),
              totalResults: hybrid.totalResults,
              searchMethod: 'hybrid',
              facets,
            };
          }
          const hybrid = await rrfHybridSearch(createDb(sql), sql, { query, limit });
          return {
            results: hybrid.results.map(({ _id, title, content, score }) => ({
              _id,
              ...(title !== undefined ? { title } : {}),
              ...(content !== undefined ? { content } : {}),
              ...(score !== undefined ? { score } : {}),
            })),
            totalResults: hybrid.totalResults,
            searchMethod: 'hybrid',
          };
        } catch (error) {
          if (error instanceof RoleUnavailableError) {
            throw new Error(`ROLE_UNAVAILABLE: ${error.message}`);
          }
          throw error;
        }
      }
      case 'add_subscription': {
        const sourceType = String(input.sourceType);
        const identifier = String(input.identifier);
        const existing = await sql`
          SELECT id::text AS "subscriptionId", source_type AS "sourceType", identifier, name,
                 (EXTRACT(EPOCH FROM created_at) * 1000)::float8 AS "createdAt"
          FROM subscription_sources
          WHERE source_type = ${sourceType} AND identifier = ${identifier}
          LIMIT 1
        `;
        if (existing[0]) return existing[0];
        const rows = await sql`
          INSERT INTO subscription_sources (id, source_type, identifier, name, url, feed_url)
          VALUES (${randomUUID()}::uuid, ${sourceType}, ${identifier}, ${String(input.name)},
                  ${typeof input.url === 'string' ? input.url : null},
                  ${typeof input.feedUrl === 'string' ? input.feedUrl : null})
          RETURNING id::text AS "subscriptionId", source_type AS "sourceType", identifier, name,
                    (EXTRACT(EPOCH FROM created_at) * 1000)::float8 AS "createdAt"
        `;
        return rows[0];
      }
      case 'remove_subscription': {
        const subscriptionId = String(input.subscriptionId);
        await sql`DELETE FROM subscription_content WHERE source_id = ${subscriptionId}::uuid`;
        await sql`DELETE FROM subscription_filters WHERE source_id = ${subscriptionId}::uuid`;
        const rows = await sql`
          DELETE FROM subscription_sources WHERE id = ${subscriptionId}::uuid
          RETURNING id::text AS "subscriptionId", source_type AS "sourceType", identifier, name
        `;
        return { deleted: rows.length === 1, ...(rows[0] ? { subscription: rows[0] } : {}) };
      }
      case 'list_subscriptions': {
        const limit = Math.min(Number(input.limit ?? 100), 100);
        const sourceType = typeof input.sourceType === 'string' ? input.sourceType : null;
        const autoResearchOnly = input.autoResearchOnly === true;
        const rows = await sql`
          SELECT id::text AS "subscriptionId", source_type AS "sourceType", identifier, name,
                 url, feed_url AS "feedUrl", auto_research AS "autoResearch"
          FROM subscription_sources
          WHERE (${sourceType}::text IS NULL OR source_type = ${sourceType})
            AND (${autoResearchOnly} = false OR auto_research = true)
          ORDER BY created_at DESC LIMIT ${limit}
        `;
        return { subscriptions: rows };
      }
      case 'store_tool': {
        const tags = Array.isArray(input.tags) ? input.tags : [];
        const useCases = Array.isArray(input.useCases) ? input.useCases : [];
        const keywords = Array.isArray(input.keywords) ? input.keywords : [];
        const rows = await sql`
          INSERT INTO toolbelt_tools (
            id, title, description, content, source_url, source_type, category, status,
            tags, use_cases, keywords, language, date, time
          ) VALUES (
            ${randomUUID()}::uuid, ${String(input.title)}, ${typeof input.description === 'string' ? input.description : null},
            ${typeof input.content === 'string' ? input.content : null}, ${typeof input.sourceUrl === 'string' ? input.sourceUrl : null},
            ${String(input.sourceType)}, ${String(input.category)}, ${toDatabaseToolStatus(input.status ?? 'draft')},
            ${sql.json(toSqlJsonValue(tags))}, ${sql.json(toSqlJsonValue(useCases))},
            ${sql.json(toSqlJsonValue(keywords))}, ${typeof input.language === 'string' ? input.language : null},
            ${typeof input.date === 'string' ? input.date : null}, ${typeof input.time === 'string' ? input.time : null}
          )
          RETURNING id::text AS "toolId", title
        `;
        // Toolbelt embeddings are not yet corpus-ingested; surface incomplete status
        // without a hardcoded document-style pending literal.
        return { ...rows[0], embeddingStatus: 'not_ingested' as const };
      }
      case 'get_tool': {
        const rows = await sql`
          SELECT id::text AS "toolId", title, description, content, source_url AS "sourceUrl",
                 source_type AS "sourceType", category,
                 CASE WHEN status = 'completed' THEN 'complete' ELSE status END AS status,
                 tags, use_cases AS "useCases",
                 keywords, language, date, time
          FROM toolbelt_tools WHERE id = ${String(input.toolId)}::uuid LIMIT 1
        `;
        return rows[0] ?? null;
      }
      case 'list_tools': {
        const limit = Math.min(Number(input.limit ?? 100), 100);
        const category = typeof input.category === 'string' ? input.category : null;
        const status = typeof input.status === 'string' ? toDatabaseToolStatus(input.status) : null;
        const sourceType = typeof input.sourceType === 'string' ? input.sourceType : null;
        const rows = await sql`
          SELECT id::text AS "toolId", title, description, category,
                 CASE WHEN status = 'completed' THEN 'complete' ELSE status END AS status,
                 source_type AS "sourceType", source_url AS "sourceUrl"
          FROM toolbelt_tools
          WHERE (${category}::text IS NULL OR category = ${category})
            AND (${status}::text IS NULL OR status = ${status})
            AND (${sourceType}::text IS NULL OR source_type = ${sourceType})
          ORDER BY created_at DESC LIMIT ${limit}
        `;
        return { tools: rows, total: rows.length };
      }
      case 'search_tools': {
        const query = String(input.query);
        const limit = Math.min(Number(input.limit ?? 20), 100);
        const category = typeof input.category === 'string' ? input.category : null;
        const rows = await sql`
          SELECT id::text AS "toolId", title, description, content,
                 ts_rank(search_vector, websearch_to_tsquery('english', ${query}))::float8 AS score
          FROM toolbelt_tools
          WHERE search_vector @@ websearch_to_tsquery('english', ${query})
            AND (${category}::text IS NULL OR category = ${category})
          ORDER BY score DESC, created_at DESC LIMIT ${limit}
        `;
        return { results: rows, totalResults: rows.length, searchMethod: 'postgres-fts' };
      }
      case 'remove_tool': {
        const rows = await sql`
          DELETE FROM toolbelt_tools WHERE id = ${String(input.toolId)}::uuid RETURNING id::text AS "toolId"
        `;
        return { deleted: rows.length === 1, toolId: String(input.toolId) };
      }
      case 'update_tool': {
        const toolId = String(input.toolId);
        if (typeof input.title === 'string')
          await sql`UPDATE toolbelt_tools SET title = ${input.title} WHERE id = ${toolId}::uuid`;
        if (typeof input.description === 'string')
          await sql`UPDATE toolbelt_tools SET description = ${input.description} WHERE id = ${toolId}::uuid`;
        if (typeof input.content === 'string')
          await sql`UPDATE toolbelt_tools SET content = ${input.content} WHERE id = ${toolId}::uuid`;
        if (typeof input.status === 'string')
          await sql`
            UPDATE toolbelt_tools SET status = ${toDatabaseToolStatus(input.status)}
            WHERE id = ${toolId}::uuid
          `;
        return { toolId, updated: true, embeddingStatus: 'not_ingested' as const };
      }
      case 'get_document': {
        // REDHAT-FIX-RH-S30-02: route content reads via observed data plane.
        const planeRead = await readDocumentFromObservedPlane(String(input.documentId));
        if (planeRead.status >= 500) {
          throw new Error(
            `DATA_PLANE_READ_FAILED: ${planeRead.error ?? 'postgres_document_read_failed'}`
          );
        }
        if (planeRead.source === 'convex') {
          throw new Error(
            `RETIRED_DATA_PLANE: ${planeRead.error ?? 'retired_cloud_plane_removed_d08_02'} (data_plane=${planeRead.data_plane ?? 'unknown'})`
          );
        }
        // The observed-plane read already resolved any legacy Convex _id
        // (documents_<suffix>) to a Postgres uuid. Re-read extra share fields
        // by that resolved uuid so migrated references stay fetchable.
        if (!planeRead.ok || !planeRead.document) return null;
        // PLAT11-001: the reading column's provenance fields ride the same
        // device read; is_public reads as a boolean (COALESCE, the LIB10-001
        // rule — no product writer produces NULL, the column is just nullable).
        const rows = await sql`
          SELECT id::text AS "documentId", title, content, status,
                 COALESCE(is_public, false) AS "isPublic",
                 share_token AS "shareToken", date, created_at AS "createdAt",
                 category, research_type AS "researchType",
                 published_at AS "publishedAt", updated_at AS "updatedAt"
          FROM documents WHERE id = ${planeRead.document.id}::uuid LIMIT 1
        `;
        const row = rows[0] as Record<string, unknown> | undefined;
        if (!row) return null;
        // The device builds the public share URL from the row's CURRENT share
        // state, exactly as share_document does; a not-public row (or a bare
        // token) never gets a URL, and the read itself is never share-gated.
        const isPublic = row.isPublic === true;
        const shareToken =
          typeof row.shareToken === 'string' && row.shareToken.length > 0 ? row.shareToken : null;
        return {
          ...row,
          shareUrl: isPublic && shareToken ? buildPublicShareUrl(shareToken) : null,
          data_plane: planeRead.data_plane ?? 'postgres',
          source: 'postgres',
        };
      }
      case 'list_documents': {
        const limit = Math.min(Number(input.limit ?? 50), 100);
        // PLAT13-001 — keyset cursor. Decoded and FULLY validated before any
        // SQL runs; the fixed literal is thrown for every malformed input, the
        // empty string included, and never echoes the caller's cursor or a
        // Postgres diagnostic (the gateway echoes the whole message to the
        // web key). The created_at part is the row's `created_at::text` —
        // full microsecond precision, never a JS Date — because 199 of 200
        // seeded rows carry sub-millisecond timestamps.
        const cursorRefused = 'INVALID_ARGUMENT: cursor is not a list_documents cursor';
        const cursorTimestamp =
          /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?([+-]\d{2}(:\d{2})?)?$/;
        const cursorUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const decodeCursor = (raw: unknown): { c: string; i: string } | null => {
          if (raw === undefined) return null;
          // A non-string cursor can never decode, so it takes the same route
          // to the fixed refusal as any other malformed input.
          const encoded = typeof raw === 'string' ? raw : '';
          try {
            const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
              c?: unknown;
              i?: unknown;
            };
            if (
              typeof parsed?.c === 'string' &&
              cursorTimestamp.test(parsed.c) &&
              typeof parsed.i === 'string' &&
              cursorUuid.test(parsed.i)
            ) {
              return { c: parsed.c, i: parsed.i };
            }
          } catch {
            // fall through to the fixed refusal
          }
          throw new Error(cursorRefused);
        };
        const cursor = decodeCursor(input.cursor);
        // LIB10-001 — strict chip filters (documentFiltersSchema, enforced by
        // the SDK's Zod gate; the executor has no parse of its own). ONE
        // parameterized null-guard predicate fragment feeds BOTH the page
        // SELECT and count(*), so the page and the total can never disagree.
        // An absent key contributes a tautology (unfiltered behavior is
        // byte-identical: same ids, order, default limit 50, cap 100, hasMore).
        const filters = (
          input.filters && typeof input.filters === 'object' && !Array.isArray(input.filters)
            ? input.filters
            : {}
        ) as { category?: unknown; researchType?: unknown; status?: unknown; isPublic?: unknown };
        const filterCategory = typeof filters.category === 'string' ? filters.category : null;
        const filterResearchType =
          typeof filters.researchType === 'string' ? filters.researchType : null;
        const filterStatus = typeof filters.status === 'string' ? filters.status : null;
        const filterIsPublic = typeof filters.isPublic === 'boolean' ? filters.isPublic : null;
        const where = sql`
          (${filterCategory}::text IS NULL OR category = ${filterCategory})
          AND (${filterResearchType}::text IS NULL OR research_type = ${filterResearchType})
          AND (${filterStatus}::text IS NULL OR status = ${filterStatus})
          AND (${filterIsPublic}::boolean IS NULL OR COALESCE(is_public, false) = ${filterIsPublic})
        `;
        // The keyset predicate ANDs with the filter fragment in the PAGE
        // SELECT only — count(*) keeps the filters alone, so totalCount is the
        // whole filtered set on every page of one walk. The parts are bound as
        // TEXT and cast SERVER-side: postgres.js serializes a parameter the
        // server infers as timestamptz through new Date(...).toISOString(),
        // which truncates to milliseconds — 199 of 200 seeded rows carry
        // sub-millisecond timestamps, so that route silently skips rows.
        const after = cursor
          ? sql`AND (created_at, id) < (${cursor.c}::text::timestamptz, ${cursor.i}::text::uuid)`
          : sql``;
        const rows = await sql`
          SELECT id::text AS id, title, content, status,
                 COALESCE(is_public, false) AS "isPublic", date,
                 category, research_type AS "researchType",
                 created_at AS "createdAt", created_at::text AS "createdAtText"
          FROM documents
          WHERE ${where} ${after}
          ORDER BY created_at DESC, id DESC
          LIMIT ${limit + 1}
        `;
        const countRows = (await sql<{ count: number }[]>`
          SELECT count(*)::int AS count FROM documents WHERE ${where}
        `) as Array<{ count: number }>;
        // Facets are the whole-archive vocabulary — one statement, independent
        // of the filters (a filtered page still reports every available value).
        const facets = await readDocumentFacets(sql);
        const hasMore = rows.length > limit;
        const page = rows.slice(0, limit) as Array<{ id?: string; createdAtText?: string }>;
        // The cursor comes from the LAST returned row's created_at::text plus
        // its id; a non-empty nextCursor iff hasMore, JSON null otherwise.
        const last = page.at(-1);
        const nextCursor =
          hasMore && last?.createdAtText && last.id
            ? Buffer.from(JSON.stringify({ c: last.createdAtText, i: last.id })).toString(
                'base64url'
              )
            : null;
        const documents = page.map(({ createdAtText: _createdAtText, ...document }) => document);
        return {
          documents,
          hasMore,
          nextCursor,
          totalCount: countRows[0]?.count ?? 0,
          facets,
        } satisfies z.infer<typeof listDocumentsOutputSchema>;
      }
      case 'store_document': {
        const databaseUrl = resolveHolocronNonprodDatabaseUrl({
          databaseUrl: options?.databaseUrl,
          context: 'MCP tool store_document',
        });
        const rows = await sql`
          INSERT INTO documents (id, title, content, status, is_public)
          VALUES (${randomUUID()}::uuid, ${String(input.title)}, ${String(input.content)}, 'draft', false)
          RETURNING
            id::text AS "documentId",
            title,
            content,
            (extract(epoch FROM created_at) * 1000)::bigint AS "createdAtMs"
        `;
        const stored = rows[0] as
          | {
              documentId?: string;
              title?: string;
              content?: string;
              createdAtMs?: number | string;
            }
          | undefined;
        // REDHAT-FIX-RH-S30-03: production-bound write audit when export watermark active.
        // Fail closed: do not return success if the audit ledger write fails.
        if (stored?.documentId && isExportWatermarkActive()) {
          const audit = await recordPostExportAcceptedWrite({
            surface: 'mcp.store_document',
            writeRowId: stored.documentId,
            committedAtMs: Date.now(),
          });
          if (audit.ok !== true) {
            throw new Error(
              `POST_EXPORT_WRITE_AUDIT_FAILED: ${audit.code}: ${audit.message} (documentId=${stored.documentId})`
            );
          }
        }
        if (!stored?.documentId) {
          throw new Error('INTERNAL_SERVER_ERROR: store_document insert returned no row');
        }
        // imp-mcp-schema-drift-hardening: the INSERT sets title from the non-null
        // validated input, so a null/absent RETURNING title is an internal fault —
        // fail closed rather than emit a payload violating title: z.string().
        if (typeof stored.title !== 'string' || stored.title.length === 0) {
          throw new Error('INTERNAL_SERVER_ERROR: store_document insert returned no title');
        }
        const ingested = await ingestDocument(
          sql,
          {
            id: stored.documentId,
            title: stored.title ?? String(input.title),
            content: stored.content ?? String(input.content),
            created_at_ms: Math.floor(Number(stored.createdAtMs ?? Date.now())),
          },
          { databaseUrl }
        );
        return {
          documentId: stored.documentId,
          title: stored.title,
          embeddingStatus: ingested.embeddingStatus,
          pendingEmbeddingCount: ingested.pendingEmbeddingCount,
          passageCount: ingested.passageCount,
          embeddingJobId: ingested.embeddingJobId,
        } satisfies z.infer<typeof storeDocumentOutputSchema>;
      }
      case 'update_document': {
        const databaseUrl = resolveHolocronNonprodDatabaseUrl({
          databaseUrl: options?.databaseUrl,
          context: 'MCP tool update_document',
        });
        const documentId = String(input.documentId);
        const changes = {
          ...(typeof input.title === 'string' ? { title: input.title } : {}),
          ...(typeof input.content === 'string' ? { content: input.content } : {}),
        };
        if (Object.keys(changes).length > 0) {
          await sql`UPDATE documents SET ${sql(changes)} WHERE id = ${documentId}::uuid`;
        }
        const refreshed = await sql<
          Array<{
            documentId: string;
            title: string | null;
            content: string | null;
            createdAtMs: number | string;
          }>
        >`
          SELECT
            id::text AS "documentId",
            title,
            content,
            (extract(epoch FROM created_at) * 1000)::bigint AS "createdAtMs"
          FROM documents
          WHERE id = ${documentId}::uuid
          LIMIT 1
        `;
        const row = refreshed[0];
        if (!row) {
          throw new Error('NOT_FOUND: document does not exist');
        }
        const ingested = await ingestDocument(
          sql,
          {
            id: row.documentId,
            title: row.title,
            content: row.content,
            created_at_ms: Math.floor(Number(row.createdAtMs ?? Date.now())),
          },
          { databaseUrl }
        );
        return {
          documentId,
          updated: true,
          embeddingStatus: ingested.embeddingStatus,
          pendingEmbeddingCount: ingested.pendingEmbeddingCount,
          passageCount: ingested.passageCount,
          embeddingJobId: ingested.embeddingJobId,
        } satisfies z.infer<typeof updateDocumentOutputSchema>;
      }
      case 'share_document': {
        const documentId = String(input.documentId);
        if (input.isPublic === false) {
          throw new Error('INVALID_ARGUMENT: revoke a public link with unshare_document');
        }
        const existing = await sql`
          SELECT id::text AS "documentId", is_public AS "isPublic", share_token AS "shareToken"
          FROM documents WHERE id = ${documentId}::uuid LIMIT 1
        `;
        const row = existing[0] as
          | { documentId: string; isPublic: boolean; shareToken: string | null }
          | undefined;
        if (!row) {
          throw new Error('NOT_FOUND: document does not exist');
        }
        const existingToken =
          typeof row.shareToken === 'string' && row.shareToken.length > 0 ? row.shareToken : null;
        // A second share of a device-minted token keeps that one link. A legacy
        // seed token is not that link: sharing mints mcp-<uuid> instead.
        const minted =
          existingToken !== null &&
          /^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(existingToken);
        const shareToken = minted && existingToken ? existingToken : `mcp-${randomUUID()}`;
        if (Boolean(row.isPublic) && existingToken && shareToken === existingToken) {
          return {
            documentId: row.documentId,
            isPublic: true as const,
            shareToken: existingToken,
            shareUrl: buildPublicShareUrl(existingToken),
          };
        }
        const rows = await sql`
          UPDATE documents SET is_public = true, share_token = ${shareToken}
          WHERE id = ${documentId}::uuid
          RETURNING id::text AS "documentId", share_token AS "shareToken"
        `;
        const updated = rows[0] as { documentId: string; shareToken: string } | undefined;
        if (!updated?.shareToken) {
          throw new Error('INTERNAL_SERVER_ERROR: Postgres share_document update failed');
        }
        return {
          documentId: updated.documentId,
          isPublic: true as const,
          shareToken: updated.shareToken,
          shareUrl: buildPublicShareUrl(updated.shareToken),
        };
      }
      case 'unshare_document': {
        const documentId = String(input.documentId);
        const existing = await sql`
          SELECT id::text AS "documentId", is_public AS "isPublic"
          FROM documents WHERE id = ${documentId}::uuid LIMIT 1
        `;
        const row = existing[0] as { documentId: string; isPublic: boolean } | undefined;
        if (!row) {
          throw new Error('NOT_FOUND: document does not exist');
        }
        if (!row.isPublic) {
          return { documentId: row.documentId, isPublic: false as const };
        }
        await sql`
          UPDATE documents SET is_public = false, share_token = null
          WHERE id = ${documentId}::uuid
        `;
        return { documentId, isPublic: false as const };
      }
      default:
        throw new Error(`MCP tool '${id}' has no Postgres executor yet`);
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}
