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
import { TRPCError } from "@trpc/server";

import { getDeviceMcpHeaders, getOriginBaseUrl } from "../../lib/env.server";

const DEVICE_TIMEOUT_MS = 10_000;

/** The LibraryScreen list row — camelCase, list-shaped, no content blob. */
export type DocumentRow = {
  id: string;
  title: string;
  status: string;
  isPublic: boolean;
  date: string | null;
  createdAt: string;
};

export type DocumentListResult = {
  documents: DocumentRow[];
  nextCursor: string | null;
};

/**
 * The search filter surface (04-api-design.md:77), forwarded to the device
 * VERBATIM — the BFF never interprets, defaults, or prunes a filter value.
 * The device's own Zod gate is the only place unknown keys are dropped.
 */
export type DocumentSearchFilters = {
  category?: string;
  researchType?: string;
  status?: string;
  isPublic?: boolean;
};

/** The LibraryScreen search row (04-api-design.md:83) — one ranked hit. */
export type DocumentSearchRow = {
  id: string;
  title: string;
  snippet: string;
  score: number;
  category: string;
  researchType: string | null;
  status: string;
  isPublic: boolean;
  updatedAt: string;
};

export type DocumentSearchResult = {
  results: DocumentSearchRow[];
  totalResults: number;
  searchMethod: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
  | { kind: "misconfigured" };

/** One calm literal per leg — never a device internal (URL, errno, Access page). */
export function classifyDeviceFailure(facts: DeviceFailureFacts): {
  code:
    | "TIMEOUT"
    | "SERVICE_UNAVAILABLE"
    | "BAD_GATEWAY"
    | "INTERNAL_SERVER_ERROR";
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
  }
}

function deviceError(facts: DeviceFailureFacts): TRPCError {
  return new TRPCError(classifyDeviceFailure(facts));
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

/**
 * Maps one raw device row onto the LibraryScreen contract. The device row
 * carries `{ id, title, content, status, isPublic, date, createdAt }`; rows
 * are list-shaped, so `content` is deliberately dropped (full documents
 * belong to a later read path). `createdAt` is REQUIRED — a row without it
 * is an incomplete mapping and fails closed rather than rendering a
 * half-row in the operator's library.
 */
function mapDeviceRow(raw: unknown): DocumentRow {
  if (!isRecord(raw)) throw deviceError({ kind: "bad_response" });
  const { id, title, status, isPublic, date, createdAt } = raw;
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
    createdAt,
  };
}

/**
 * Parses the device `list_documents` result. `nextCursor` stays exactly
 * what the device reported — JSON null at the end of the list (the
 * device's current always-null behavior is its declared latent gap, not
 * ours to paper over with a fabricated cursor).
 */
function parseDeviceList(result: unknown): DocumentListResult {
  if (!isRecord(result) || !Array.isArray(result.documents)) {
    throw deviceError({ kind: "bad_response" });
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
  };
}

/**
 * Maps one raw device `hybrid_search` (scope 'documents') row onto the
 * search row contract. The device emits the best-passage text as `content`
 * — the BFF's `snippet` — and the row identity as `documentId` (its `_id`
 * is the same document id for this scope; the source `_id` is never used).
 * Every field the LibraryScreen row renders is REQUIRED: a row missing one
 * is a half-row and fails closed rather than rendering partially.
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
    typeof category !== "string" ||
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
    category,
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
  return {
    results: result.results.map(mapSearchRow),
    totalResults: result.totalResults,
    searchMethod: result.searchMethod,
  };
}

/**
 * The single device hop: real MCP initialize + `list_documents` tools/call
 * over Streamable HTTP under the web-scoped key.
 */
export async function fetchDocumentList(input: {
  limit: number;
  cursor: string | null;
}): Promise<DocumentListResult> {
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
    const result = await client.callTool({
      name: "list_documents",
      arguments: {
        limit: input.limit,
        ...(input.cursor !== null ? { cursor: input.cursor } : {}),
      },
    });
    if (result.isError === true) throw deviceError({ kind: "bad_response" });
    return parseDeviceList(result.structuredContent);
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
 * The single search hop (CAP-BFF-04): real MCP initialize + `hybrid_search`
 * tools/call pinned to `scope: 'documents'`, under the web-scoped key.
 * `{query, limit, filters}` are forwarded VERBATIM — the empty-filter shape
 * is byte-equivalent to unfiltered, so a filters object with no defined
 * entries omits the key entirely rather than sending a noisy empty object.
 */
export async function fetchDocumentSearch(input: {
  query: string;
  limit: number;
  filters: DocumentSearchFilters;
}): Promise<DocumentSearchResult> {
  const baseUrl = getOriginBaseUrl();
  const deviceHeaders = getDeviceMcpHeaders();
  if (!baseUrl || !deviceHeaders) throw deviceError({ kind: "misconfigured" });

  const hasFilterEntries = Object.values(input.filters).some(
    (value) => value !== undefined,
  );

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
    const result = await client.callTool({
      name: "hybrid_search",
      arguments: {
        query: input.query,
        limit: input.limit,
        scope: "documents",
        ...(hasFilterEntries ? { filters: input.filters } : {}),
      },
    });
    if (result.isError === true) throw deviceError({ kind: "bad_response" });
    return parseDeviceSearch(result.structuredContent);
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    // The device's isError text (e.g. a ROLE_UNAVAILABLE diagnostic) dies
    // here — only the classified calm literal reaches the client.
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
