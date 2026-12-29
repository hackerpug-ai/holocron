import "server-only";

// The per-request DeviceClient for the operator BFF (SHELL07-008). Every
// documents.list and documents.search resolver call opens ONE real MCP
// Streamable-HTTP client against `${ORIGIN_BASE_URL}/mcp` under the
// web-scoped key, performs the real initialize + tools/call round trip, and
// closes. No module-scope
// caching: the response is session-derived traffic, and at this corpus size
// a per-request hop costs one loopback round trip.
//
// Hardening (cloudflare-lens boundary contracts): every origin fetch carries
// an AbortSignal.timeout budget and `redirect: "manual"` — a 3xx from the
// origin is a failure, never followed. Both live in the fetch wrapper below:
// the transport builds its own per-message abort signal, so requestInit
// alone cannot bound the request. Every failure is CLASSIFIED
// (classifyDeviceFailure, SHELL08-001) into a calm tRPC error —
// TIMEOUT / SERVICE_UNAVAILABLE / BAD_GATEWAY name the transport leg; no
// cause, no device diagnostic, and never an empty-documents 200 masquerade.
//
// Client library note (ASK-FIRST record): the task's primary choice
// (@ai-sdk/mcp) is absent from the wave-A workspace install and `ai@7`
// ships no MCP client of its own, so this client uses the task's named
// fallback @modelcontextprotocol/sdk 1.30.0 — the same package the device
// gateway itself serves with, resolved from the workspace root. The
// fallback was forced by absence, not by a workerd rejection: the real
// initialize + tools/call round trip is exercised against the real origin
// by bff-003.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { TRPCError } from "@trpc/server";

import { getDeviceMcpHeaders, getOriginBaseUrl } from "../../lib/env.server";

const DEVICE_TIMEOUT_MS = 10_000;

/**
 * The LibraryScreen list row — camelCase, list-shaped, no content blob.
 * LIB10-004: `category` and `researchType` ride the list row as the device
 * emits them — a NULL column stays null (list rows tolerate a NULL category;
 * the search row's required category is the sprint-09 contract).
 */
export type DocumentRow = {
  id: string;
  title: string;
  writer?: string;
  status: string;
  isPublic: boolean;
  date: string | null;
  category: string | null;
  researchType: string | null;
  createdAt: string;
};

/**
 * LIB10-004: the device's archive-wide facet vocabularies — value lists
 * only (documentFacetsSchema, LIB10-001). Required on EVERY list answer and
 * every scope:'documents' search answer; the BFF never derives, defaults,
 * or prunes them.
 */
export type DocumentFacets = {
  category: string[];
  researchType: string[];
  status: string[];
};

export type DocumentListResult = {
  documents: DocumentRow[];
  nextCursor: string | null;
  totalCount: number;
  // Presence signals list support, even before the first writer is recorded.
  facets: DocumentFacets & { writer?: string[] };
};

/**
 * The filter surface (04-api-design.md:77,89), forwarded to the device
 * VERBATIM — the BFF never interprets, defaults, or prunes a filter value.
 * List and search share these four filters. Only list accepts a writer.
 */
export type DocumentFilters = {
  category?: string;
  researchType?: string;
  status?: string;
  isPublic?: boolean;
};

export type DocumentListFilters = DocumentFilters & { writer?: string };

/** The LibraryScreen search row (04-api-design.md:83) — one ranked hit. */
export type DocumentSearchRow = {
  id: string;
  title: string;
  snippet: string;
  score: number;
  category: string | null;
  researchType: string | null;
  status: string;
  isPublic: boolean;
  updatedAt: string;
};

export type DocumentSearchResult = {
  results: DocumentSearchRow[];
  totalResults: number;
  searchMethod: string;
  facets: DocumentFacets;
};

/**
 * LIB11-001: the full stored document behind documents.byId — the reading
 * column's one truth source. The 13 documented keys (04-api-design.md)
 * plus the writer when reported, with `documentId` renamed `id` and
 * `data_plane`/`source` dropped (device-internal keys never leave the BFF).
 * `shareUrl` is the DEVICE's own built URL and passes through verbatim; the
 * seven nullable keys stay string-or-null exactly as the device stored them.
 */
export type DocumentRecord = {
  id: string;
  title: string;
  writer?: string;
  content: string;
  category: string | null;
  researchType: string | null;
  status: string;
  isPublic: boolean;
  shareToken: string | null;
  shareUrl: string | null;
  date: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

/**
 * The classified device-failure taxonomy (SHELL08-001, CAP-BFF-05). An
 * unreachable device is NAMED instead of collapsing into one opaque
 * INTERNAL_SERVER_ERROR: the transport leg distinguishes a machine that never
 * answered (connect refusal → SERVICE_UNAVAILABLE), a machine that accepted
 * and hung past the 10s budget (abort → TIMEOUT), and a machine that answered
 * by refusing us (HTTP status from the origin or its Access front →
 * BAD_GATEWAY).
 */
type DeviceFailureFacts =
  | { kind: "timeout" }
  | { kind: "connect_refused" }
  | { kind: "refused_by_device"; httpStatus: number }
  | { kind: "bad_response" }
  | { kind: "misconfigured" }
  | { kind: "not_found" };

/** One calm literal per leg — never a device internal (URL, errno, Access page). */
export function classifyDeviceFailure(facts: DeviceFailureFacts): {
  code:
    | "TIMEOUT"
    | "SERVICE_UNAVAILABLE"
    | "BAD_GATEWAY"
    | "INTERNAL_SERVER_ERROR"
    | "NOT_FOUND";
  message: string;
} {
  switch (facts.kind) {
    case "timeout":
      return { code: "TIMEOUT", message: "The device took too long to answer" };
    case "connect_refused":
      return {
        code: "SERVICE_UNAVAILABLE",
        message: "The device is not answering",
      };
    case "refused_by_device":
      return {
        code: "BAD_GATEWAY",
        message: "The device refused this connection",
      };
    case "bad_response":
      return {
        code: "BAD_GATEWAY",
        message: "The device sent a response we could not read",
      };
    case "misconfigured":
      return {
        code: "INTERNAL_SERVER_ERROR",
        message: "The device connection is not configured",
      };
    case "not_found":
      return {
        code: "NOT_FOUND",
        message: "This document is not in your archive",
      };
  }
}

function deviceError(facts: DeviceFailureFacts): TRPCError {
  return new TRPCError(classifyDeviceFailure(facts));
}

/**
 * Reads ONLY the device's error `code` from an isError tool result.
 * The message is never copied: it can carry a Postgres diagnostic or the
 * SDK's non-JSON -32602 text. A code other than NOT_FOUND, or text that
 * is not JSON, stays a bad response.
 */
function deviceErrorFromResult(result: unknown): TRPCError {
  const content = isRecord(result) ? result.content : undefined;
  const first = Array.isArray(content) ? content[0] : undefined;
  if (
    isRecord(first) &&
    first.type === "text" &&
    typeof first.text === "string"
  ) {
    try {
      const body: unknown = JSON.parse(first.text);
      if (isRecord(body) && body.code === "NOT_FOUND") {
        return deviceError({ kind: "not_found" });
      }
    } catch {
      // The SDK's -32602 text is not JSON — stays bad_response.
    }
  }
  return deviceError({ kind: "bad_response" });
}

/**
 * Reads the caught transport facts off the error chain — the facts the old
 * single-collapse path erased. Bun's abort rejects with a DOMException named
 * TimeoutError (its numeric .code is the DOM code, so the name is read
 * first); the MCP SDK's StreamableHTTPError carries the HTTP status as its
 * numeric .code; Bun's connect refusal is a TypeError coded
 * ConnectionRefused.
 */
function transportFacts(error: unknown): DeviceFailureFacts {
  let current: unknown = error;
  const seen = new Set<unknown>();
  let sawNetworkTypeError = false;
  while (isRecord(current) && !seen.has(current)) {
    seen.add(current);
    const { name, code, cause } = current;
    if (name === "TimeoutError" || name === "AbortError") {
      return { kind: "timeout" };
    }
    if (typeof code === "number") {
      return { kind: "refused_by_device", httpStatus: code };
    }
    if (code === "ConnectionRefused" || code === "ECONNREFUSED") {
      return { kind: "connect_refused" };
    }
    if (name === "TypeError") sawNetworkTypeError = true;
    current = cause;
  }
  return sawNetworkTypeError
    ? { kind: "connect_refused" }
    : { kind: "bad_response" };
}

// The home service omits this field. Preserve that wire shape and let the
// archive supply the exact display text, including for older documents.
function deviceWriter(raw: Record<string, unknown>): { writer?: string } {
  if (!Object.hasOwn(raw, "writer")) return {};
  const { writer } = raw;
  if (typeof writer !== "string" || writer.length === 0) {
    throw deviceError({ kind: "bad_response" });
  }
  return { writer };
}

/**
 * Maps one raw device row onto the LibraryScreen contract. The device row
 * carries `{ id, title, content, status, isPublic, date, createdAt }`; rows
 * are list-shaped, so `content` is deliberately dropped (full documents
 * belong to a later read path). `createdAt` is REQUIRED — a row without it
 * is an incomplete mapping and fails closed rather than rendering a
 * half-row in the operator's library. LIB10-004: the row's `category` and
 * `researchType` pass through verbatim, a NULL column staying null — never
 * defaulted to a string.
 */
function mapDeviceRow(raw: unknown): DocumentRow {
  if (!isRecord(raw)) throw deviceError({ kind: "bad_response" });
  const {
    id,
    title,
    status,
    isPublic,
    date,
    category,
    researchType,
    createdAt,
  } = raw;
  if (
    typeof id !== "string" ||
    typeof title !== "string" ||
    typeof status !== "string" ||
    typeof isPublic !== "boolean" ||
    typeof createdAt !== "string"
  ) {
    throw deviceError({ kind: "bad_response" });
  }
  return {
    id,
    title,
    status,
    isPublic,
    date: typeof date === "string" ? date : null,
    category: typeof category === "string" ? category : null,
    researchType: typeof researchType === "string" ? researchType : null,
    createdAt,
    ...deviceWriter(raw),
  };
}

/**
 * The three common vocabularies are required on both list and search.
 */
function parseDocumentFacets(raw: unknown): DocumentFacets {
  if (!isRecord(raw)) throw deviceError({ kind: "bad_response" });
  const { category, researchType, status } = raw;
  if (
    !isStringArray(category) ||
    !isStringArray(researchType) ||
    !isStringArray(status)
  ) {
    throw deviceError({ kind: "bad_response" });
  }
  return { category, researchType, status };
}

/**
 * Parses the device `list_documents` result. `nextCursor` stays exactly
 * what the device reported — JSON null at the end of the list (the
 * device's current always-null behavior is its declared latent gap, not
 * ours to paper over with a fabricated cursor).
 *
 * LIB10-004: `totalCount` (the device's own filtered count(*)) and the
 * archive-wide `facets` block are REQUIRED — a missing or malformed one is
 * BAD_GATEWAY, never `0`, never rows.length, never `[]`. The rows and the
 * totalCount/facets block are checked SEPARATELY, so each check can fail
 * on its own.
 */
function parseDeviceList(result: unknown): DocumentListResult {
  if (!isRecord(result) || !Array.isArray(result.documents)) {
    throw deviceError({ kind: "bad_response" });
  }
  const { totalCount, facets } = result;
  if (typeof totalCount !== "number" || !Number.isInteger(totalCount)) {
    throw deviceError({ kind: "bad_response" });
  }
  const documentFacets: DocumentListResult["facets"] =
    parseDocumentFacets(facets);
  if (isRecord(facets) && "writer" in facets) {
    if (!isStringArray(facets.writer))
      throw deviceError({ kind: "bad_response" });
    documentFacets.writer = facets.writer;
  }
  let nextCursor: string | null = null;
  if (typeof result.nextCursor === "string") {
    nextCursor = result.nextCursor;
  } else if (result.nextCursor !== null && result.nextCursor !== undefined) {
    throw deviceError({ kind: "bad_response" });
  }
  return {
    documents: result.documents.map(mapDeviceRow),
    nextCursor,
    totalCount,
    facets: documentFacets,
  };
}

/**
 * Maps one raw device `hybrid_search` (scope 'documents') row onto the
 * search row contract. The device emits the best-passage text as `content`
 * — the BFF's `snippet` — and the row identity as `documentId` (its `_id`
 * is the same document id for this scope; the source `_id` is never used).
 * The archive omits `category` on uncategorized hits. Normalize that omission
 * to the list's null representation. A category on the wire must be a string.
 */
function mapSearchRow(raw: unknown): DocumentSearchRow {
  if (!isRecord(raw)) throw deviceError({ kind: "bad_response" });
  const {
    documentId,
    _id,
    title,
    content,
    score,
    category,
    researchType,
    status,
    isPublic,
    updatedAt,
  } = raw;
  const id = typeof documentId === "string" ? documentId : _id;
  if (
    typeof id !== "string" ||
    typeof title !== "string" ||
    typeof content !== "string" ||
    typeof score !== "number" ||
    !Number.isFinite(score) ||
    (category !== undefined && typeof category !== "string") ||
    typeof status !== "string" ||
    typeof isPublic !== "boolean" ||
    typeof updatedAt !== "string"
  ) {
    throw deviceError({ kind: "bad_response" });
  }
  return {
    id,
    title,
    snippet: content,
    score,
    category: category ?? null,
    researchType: typeof researchType === "string" ? researchType : null,
    status,
    isPublic,
    updatedAt,
  };
}

/**
 * Parses the device `hybrid_search` result — a VERBATIM passthrough: row
 * order, `totalResults`, and `searchMethod` stay exactly what the device
 * reported. No re-ranking, no re-ordering, no filtering, no merging — the
 * device's ordering IS the product answer.
 *
 * LIB10-004: the archive-wide `facets` block is REQUIRED on every
 * scope:'documents' answer (LIB10-002 device contract) and is checked
 * SEPARATELY from the rows — a missing facets block is its own BAD_GATEWAY
 * cause and never masks the sprint-09 half-row check.
 */
function parseDeviceSearch(result: unknown): DocumentSearchResult {
  if (
    !isRecord(result) ||
    !Array.isArray(result.results) ||
    typeof result.totalResults !== "number" ||
    typeof result.searchMethod !== "string"
  ) {
    throw deviceError({ kind: "bad_response" });
  }
  const facets = parseDocumentFacets(result.facets);
  return {
    results: result.results.map(mapSearchRow),
    totalResults: result.totalResults,
    searchMethod: result.searchMethod,
    facets,
  };
}

/**
 * LIB11-001: one nullable string-or-null device field. A value that is
 * neither — an ABSENT key (the pre-PLAT11-001 device shape) included — is
 * refused, never defaulted to a fabricated null (risk 31).
 */
function nullableDeviceString(value: unknown): string | null {
  if (typeof value === "string" || value === null) return value;
  throw deviceError({ kind: "bad_response" });
}

/**
 * LIB11-001: maps the device's `get_document` record onto the
 * `DocumentRecord` contract, with SEPARATE fail-closed checks (the
 * parseDeviceList discipline — each miss can fail on its own):
 *
 *  1. The record identity: `documentId` must be a string AND the id that was
 *     asked for — a record about another document is not an answer.
 *  2. The required fields: title, content, status, createdAt (strings) and
 *     isPublic (boolean) — a record missing one is a half-answer and fails
 *     closed rather than rendering a half document in the reading column.
 *     A NULL column serializes as null, so the typeof check refuses it too
 *     (flagged latent edge: no seeded row has a NULL title or content).
 *  3. The seven nullable keys (category, researchType, shareToken, shareUrl,
 *     date, publishedAt, updatedAt) pass through as a string or null, each
 *     guarded separately — an absent key is BAD_GATEWAY.
 *
 * `data_plane` and `source` are device-internal and never copied; every
 * carried value passes through verbatim — never trimmed, rewritten, or
 * rebuilt (shareUrl especially is never re-derived from PUBLIC_DOCS_ORIGIN
 * or the request host).
 */
function parseDeviceRecord(raw: unknown, requestedId: string): DocumentRecord {
  if (!isRecord(raw)) throw deviceError({ kind: "bad_response" });
  const {
    documentId,
    title,
    content,
    status,
    isPublic,
    createdAt,
    category,
    researchType,
    shareToken,
    shareUrl,
    date,
    publishedAt,
    updatedAt,
  } = raw;
  if (typeof documentId !== "string" || documentId !== requestedId) {
    throw deviceError({ kind: "bad_response" });
  }
  if (
    typeof title !== "string" ||
    typeof content !== "string" ||
    typeof status !== "string" ||
    typeof isPublic !== "boolean" ||
    typeof createdAt !== "string"
  ) {
    throw deviceError({ kind: "bad_response" });
  }
  return {
    id: documentId,
    title,
    content,
    status,
    isPublic,
    createdAt,
    category: nullableDeviceString(category),
    researchType: nullableDeviceString(researchType),
    shareToken: nullableDeviceString(shareToken),
    shareUrl: nullableDeviceString(shareUrl),
    date: nullableDeviceString(date),
    publishedAt: nullableDeviceString(publishedAt),
    updatedAt: nullableDeviceString(updatedAt),
    ...deviceWriter(raw),
  };
}

/**
 * LIB11-001: the single read hop behind documents.byId — one
 * `get_document` tools/call through callDeviceTool, and ONLY the device's
 * exact bare-null answer maps to `null` (the router's NOT_FOUND): no
 * structuredContent, isError falsy, content exactly one text item whose
 * text is `null`. Any OTHER structuredContent-less answer (a text-only
 * record, two nulls, a half record) is a shape we cannot read and fails
 * closed as BAD_GATEWAY — a static "no structuredContent means missing"
 * rule would turn malformed device answers into calm not-found pages.
 */
export async function fetchDocumentById(
  id: string,
): Promise<DocumentRecord | null> {
  const result = await callDeviceTool("get_document", { documentId: id });
  if (result.structuredContent === undefined) {
    const only = result.content[0];
    const isExactBareNull =
      result.isError !== true &&
      result.content.length === 1 &&
      typeof only === "object" &&
      only !== null &&
      only.type === "text" &&
      only.text === "null";
    if (isExactBareNull) return null;
    throw deviceError({ kind: "bad_response" });
  }
  return parseDeviceRecord(result.structuredContent, id);
}

/**
 * LIB11-007: the ONE per-request device hop — a real MCP initialize +
 * tools/call over Streamable HTTP under the web-scoped key (the
 * getDeviceMcpHeaders credentials, which now carry the Cloudflare Access
 * pair beside the bearer whenever the Worker binds it). Every tools/call in
 * this module routes through here; there is exactly ONE transport
 * construction in the file.
 *
 * Returns the device's RAW CallToolResult: a missing structuredContent is
 * the device's own answer shape (e.g. get_document's bare
 * `content:[{type:'text',text:'null'}]` not-found) and is returned untouched
 * — never collapsed into an error, so LIB11-001 can map the exact not-found
 * shape. Only isError from the device is classified, and only by its
 * `code`: NOT_FOUND becomes the calm archive sentence, every other refusal
 * stays bad_response. The device's diagnostic text never reaches the
 * client. Transport facts (connect refusal, timeout, HTTP refusal) keep
 * the sprint-08 taxonomy.
 */
export async function callDeviceTool(
  name: string,
  args: Record<string, unknown>,
): Promise<CallToolResult> {
  const baseUrl = getOriginBaseUrl();
  const deviceHeaders = getDeviceMcpHeaders();
  // Without the URL or the credential tuple the hop is never constructed —
  // a missing key is NOT a fallback condition (env.server.ts discipline).
  if (!baseUrl || !deviceHeaders) throw deviceError({ kind: "misconfigured" });

  const transport = new StreamableHTTPClientTransport(
    new URL(`${baseUrl}/mcp`),
    {
      requestInit: { headers: deviceHeaders },
      fetch: (url, init) =>
        fetch(url, {
          ...init,
          redirect: "manual",
          signal: AbortSignal.timeout(DEVICE_TIMEOUT_MS),
        }),
    },
  );
  const client = new Client({ name: "holocron-web-bff", version: "0.1.0" });

  try {
    // The real MCP initialize round trip — never skipped, never stubbed.
    await client.connect(transport);
    const result = await client.callTool({ name, arguments: args });
    if (result.isError === true) throw deviceErrorFromResult(result);
    // A non-task callTool always answers a CallToolResult at runtime; the
    // SDK's return type unions in the experimental task-mailbox variant,
    // which this call path cannot produce.
    return result as CallToolResult;
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    // Connect refusal, timeout, refused-by-device — classified by the facts
    // the transport actually produced; only the calm literal reaches the
    // client (the router's errorFormatter strips cause and diagnostics).
    throw deviceError(transportFacts(error));
  } finally {
    // The per-request client always closes — no socket or session leakage.
    try {
      await client.close();
    } catch {
      // Already closed or never opened.
    }
  }
}

/**
 * The single list hop: real MCP initialize + `list_documents` tools/call
 * over Streamable HTTP under the web-scoped key.
 *
 * LIB10-004: the strict chip filters are forwarded VERBATIM, with the same
 * omit-when-empty rule fetchDocumentSearch already uses — a filters object
 * with no defined entry sends no `filters` key at all, so no-chip calls stay
 * byte-identical to the sprint-09 wire shape. The emptiness test is
 * `value !== undefined`, never truthiness: isPublic:false is a DEFINED
 * filter entry and must reach the device.
 */
export async function fetchDocumentList(input: {
  limit: number;
  cursor: string | null;
  filters: DocumentListFilters;
}): Promise<DocumentListResult> {
  const hasFilterEntries = Object.values(input.filters).some(
    (value) => value !== undefined,
  );

  const result = await callDeviceTool("list_documents", {
    limit: input.limit,
    ...(input.cursor !== null ? { cursor: input.cursor } : {}),
    ...(hasFilterEntries ? { filters: input.filters } : {}),
  });
  return parseDeviceList(result.structuredContent);
}

/**
 * The single search hop (CAP-BFF-04): real MCP initialize + `hybrid_search`
 * tools/call pinned to `scope: 'documents'`, under the web-scoped key.
 * `{query, limit, filters}` are forwarded VERBATIM — the empty-filter shape
 * is byte-equivalent to unfiltered, so a filters object with no defined
 * entries omits the key entirely rather than sending a noisy empty object.
 */
export async function fetchDocumentSearch(input: {
  query: string;
  limit: number;
  filters: DocumentFilters;
}): Promise<DocumentSearchResult> {
  const hasFilterEntries = Object.values(input.filters).some(
    (value) => value !== undefined,
  );

  const result = await callDeviceTool("hybrid_search", {
    query: input.query,
    limit: input.limit,
    scope: "documents",
    ...(hasFilterEntries ? { filters: input.filters } : {}),
  });
  return parseDeviceSearch(result.structuredContent);
}

/** share_document's four keys. isPublic is the literal true. */
export type DocumentShareResult = {
  documentId: string;
  isPublic: true;
  shareToken: string;
  shareUrl: string;
};

/** unshare_document's two keys. isPublic is the literal false. */
export type DocumentUnshareResult = {
  documentId: string;
  isPublic: false;
};

function nonEmptyDeviceString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/**
 * Fail-closed parse of a share_document structuredContent. Each check
 * refuses on its own. shareUrl is copied verbatim — never rebuilt.
 */
function parseDeviceShare(
  raw: unknown,
  requestedId: string,
): DocumentShareResult {
  if (!isRecord(raw)) throw deviceError({ kind: "bad_response" });
  const { documentId, isPublic, shareToken, shareUrl } = raw;
  if (typeof documentId !== "string" || documentId !== requestedId) {
    throw deviceError({ kind: "bad_response" });
  }
  if (isPublic !== true) throw deviceError({ kind: "bad_response" });
  if (!nonEmptyDeviceString(shareToken)) {
    throw deviceError({ kind: "bad_response" });
  }
  if (!nonEmptyDeviceString(shareUrl)) {
    throw deviceError({ kind: "bad_response" });
  }
  return { documentId, isPublic, shareToken, shareUrl };
}

/**
 * Fail-closed parse of an unshare_document structuredContent. Returns
 * exactly two keys — never a fabricated shareToken or shareUrl.
 */
function parseDeviceUnshare(
  raw: unknown,
  requestedId: string,
): DocumentUnshareResult {
  if (!isRecord(raw)) throw deviceError({ kind: "bad_response" });
  const { documentId, isPublic } = raw;
  if (typeof documentId !== "string" || documentId !== requestedId) {
    throw deviceError({ kind: "bad_response" });
  }
  if (isPublic !== false) throw deviceError({ kind: "bad_response" });
  return { documentId, isPublic };
}

/** ONE share_document tools/call. Arguments are exactly {documentId}. */
export async function shareDocumentOnDevice(
  id: string,
): Promise<DocumentShareResult> {
  const result = await callDeviceTool("share_document", { documentId: id });
  return parseDeviceShare(result.structuredContent, id);
}

/** ONE unshare_document tools/call. Arguments are exactly {documentId}. */
export async function unshareDocumentOnDevice(
  id: string,
): Promise<DocumentUnshareResult> {
  const result = await callDeviceTool("unshare_document", { documentId: id });
  return parseDeviceUnshare(result.structuredContent, id);
}
