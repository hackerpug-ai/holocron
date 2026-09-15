import "server-only";

// The per-request DeviceClient for the operator BFF (SHELL07-008). Every
// documents.list resolver call opens ONE real MCP Streamable-HTTP client
// against `${ORIGIN_BASE_URL}/mcp` under the web-scoped key, performs the
// real initialize + tools/call round trip, and closes. No module-scope
// caching: the response is session-derived traffic, and at this corpus size
// a per-request hop costs one loopback round trip.
//
// Hardening (cloudflare-lens boundary contracts): every origin fetch carries
// an AbortSignal.timeout budget and `redirect: "manual"` — a 3xx from the
// origin is a failure, never followed. Both live in the fetch wrapper below:
// the transport builds its own per-message abort signal, so requestInit
// alone cannot bound the request. Every failure collapses into one calm
// tRPC error — no cause, no device diagnostic, and never an
// empty-documents 200 masquerade.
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The one failure for every boundary failure (misconfiguration, unreachable
 * origin, protocol error, malformed row). Fail closed: the calm code
 * message only — the router's errorFormatter strips cause and diagnostics
 * from the client shape.
 */
function deviceFailure(): TRPCError {
  return new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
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
  if (!isRecord(raw)) throw deviceFailure();
  const { id, title, status, isPublic, date, createdAt } = raw;
  if (
    typeof id !== "string" ||
    typeof title !== "string" ||
    typeof status !== "string" ||
    typeof isPublic !== "boolean" ||
    typeof createdAt !== "string"
  ) {
    throw deviceFailure();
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
    throw deviceFailure();
  }
  let nextCursor: string | null = null;
  if (typeof result.nextCursor === "string") {
    nextCursor = result.nextCursor;
  } else if (result.nextCursor !== null && result.nextCursor !== undefined) {
    throw deviceFailure();
  }
  return {
    documents: result.documents.map(mapDeviceRow),
    nextCursor,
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
  if (!baseUrl || !deviceHeaders) throw deviceFailure();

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
    if (result.isError === true) throw deviceFailure();
    return parseDeviceList(result.structuredContent);
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    // Connect refusal, timeout, protocol error — never surface the cause.
    throw deviceFailure();
  } finally {
    // The per-request client always closes — no socket or session leakage.
    try {
      await client.close();
    } catch {
      // Already closed or never opened.
    }
  }
}
