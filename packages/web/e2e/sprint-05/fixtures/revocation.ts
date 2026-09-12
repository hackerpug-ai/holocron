import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * READ05-001 — the sprint-05 lane's shared real-API revocation fixture helper.
 *
 * The lane's specs need the seeded revocable fixture (PLAT-012, seed v18,
 * document 19) to be REALLY unshared through the real platform API before any
 * Worker fetch: the revoked token must never pass through the Worker while
 * live, so no 200 ever warms the edge. This module owns that precondition and
 * the lane's declared-artifact writes, so the specs carry only assertions:
 *
 *   - `E2E_REVOKED_SHARE_TOKEN` / `E2E_REVOKED_DOCUMENT_ID` — the lane
 *     literals, mirroring `packages/platform/src/db/seed-e2e.ts`'s exported
 *     constants (literal mirrors, not a cross-package import: the web e2e
 *     suite must not import platform sources).
 *   - `resolveOriginBaseUrl()` — the platform origin for the privileged hops
 *     (E2E_ORIGIN_URL repoints it in run commands only; this module reads it,
 *     never assigns it — the banned-pattern form is the assignment).
 *   - `ensureRevokedViaPlatformApi()` — the state machine: origin-direct
 *     pre-GET (200 = still public, drive the revoke; 404 = already revoked,
 *     the legal idempotent replay), then the MCP wire — `initialize` then
 *     `tools/call unshare_document` over POST /mcp with `Bearer $HOLO_KEY_MCP`,
 *     handling both the SSE and JSON response envelopes — then a post-GET
 *     confirming 404. An MCP NOT_FOUND (document row missing) is the unseeded
 *     precondition and throws an honest error naming `pnpm seed:e2e`; it is
 *     never a skip. Every other failure throws, never silently passes.
 *   - `writeDeclaredArtifact()` — the explicit-path write to the sprint-05
 *     evidence tree (the unfurl-head precedent, one directory deeper: five
 *     '..' hops from sprint-05/fixtures to the repo root).
 *
 * The origin-direct confirms here use plain `fetch` against the ORIGIN, never
 * the Worker: the Worker base URL never appears in this module.
 */

/** The seeded revocable fixture (PLAT-012, seed v18, document 19). */
export const E2E_REVOKED_SHARE_TOKEN = "share-e2e-revoked";
/** The document id behind the token — the MCP tool's lookup key. */
export const E2E_REVOKED_DOCUMENT_ID = "00000000-0000-4000-8000-b00000000013";

/**
 * Verbatim prose from the seed's ordinary body fixture
 * (packages/platform/src/db/fixtures/e2e-revocable-ordinary-notes.md): the
 * pre-revocation 200 must carry the real seeded document, proving the row the
 * revoke lands on is the fixture and not some other public row.
 */
export const E2E_REVOKED_BODY_FRAGMENT =
  "the notes stay put, and the reading moves outward";

/** Absolute repo root (packages/web/e2e/sprint-05/fixtures → five levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
  "..",
);

/** The sprint-05 evidence tree (declared by human-flows.json). */
const EVIDENCE_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge",
  "e2e-evidence",
);

/** The platform origin base (E2E_ORIGIN_URL repoints it in run commands only). */
export function resolveOriginBaseUrl(): string {
  return (process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111").replace(
    /\/+$/,
    "",
  );
}

const MCP_KEY_EXPORT_REMEDY = "export HOLO_KEY_MCP=e2e-revoke-mcp-key";
const SEED_REMEDY = "pnpm seed:e2e";
const FETCH_TIMEOUT_MS = 15_000;

/**
 * Write one declared artifact byte-exact to the sprint-05 evidence tree and
 * return its absolute path (the unfurl-head precedent: the declared path is
 * written explicitly on green playback, never left to test.info().attach).
 */
export function writeDeclaredArtifact(filename: string, bytes: Buffer): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const file = path.join(EVIDENCE_DIR, filename);
  writeFileSync(file, bytes);
  return file;
}

/** One JSON-RPC response payload (both envelopes decode into this shape). */
type JsonRpcPayload = {
  result?: {
    isError?: boolean;
    structuredContent?: unknown;
    content?: Array<{ type?: string; text?: string }>;
  };
  error?: { code?: number | string; message?: string };
};

async function postJsonRpc(
  origin: string,
  mcpKey: string,
  method: string,
  params: Record<string, unknown>,
): Promise<JsonRpcPayload> {
  let response: Response;
  try {
    response = await fetch(`${origin}/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${mcpKey}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(
      `READ05 revocation fixture: POST ${origin}/mcp ${method} disconnected (${error instanceof Error ? error.message : String(error)}) — boot the origin: HOLO_ORIGIN_REQUEST_LOG=1 ${MCP_KEY_EXPORT_REMEDY} bun packages/platform/src/index.ts`,
    );
  }
  if (!response.ok) {
    throw new Error(
      `READ05 revocation fixture: POST ${origin}/mcp ${method} -> HTTP ${response.status}`,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  let payload: JsonRpcPayload | undefined;
  if (contentType.includes("text/event-stream")) {
    const raw = await response.text();
    const payloads: JsonRpcPayload[] = [];
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice("data:".length).trim();
      if (!data || data === "[DONE]") continue;
      try {
        payloads.push(JSON.parse(data) as JsonRpcPayload);
      } catch {
        // progress comments and keep-alives are not JSON-RPC payloads
      }
    }
    payload = [...payloads]
      .reverse()
      .find(
        (candidate) =>
          candidate.result !== undefined || candidate.error !== undefined,
      );
    if (!payload) {
      throw new Error(
        `READ05 revocation fixture: the SSE stream from POST /mcp ${method} contained no JSON-RPC result`,
      );
    }
  } else {
    payload = (await response.json()) as JsonRpcPayload;
  }
  return payload;
}

/**
 * Drive `tools/call unshare_document` through the real platform MCP gateway
 * (initialize first, per the Streamable HTTP handshake), both envelopes, and
 * parse the tool's `{documentId, isPublic:false}` result. Throws on a JSON-RPC
 * error or isError:true result; a NOT_FOUND (document row absent) throws the
 * honest unseeded-precondition error naming `pnpm seed:e2e`.
 */
async function unshareViaMcp(origin: string, mcpKey: string): Promise<void> {
  const handshake = await postJsonRpc(origin, mcpKey, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "holocron-web-e2e-revocation", version: "0.0.0" },
  });
  if (handshake.error || !handshake.result) {
    throw new Error(
      `READ05 revocation fixture: MCP initialize failed (${JSON.stringify(handshake.error ?? "no result")})`,
    );
  }

  const payload = await postJsonRpc(origin, mcpKey, "tools/call", {
    name: "unshare_document",
    arguments: { documentId: E2E_REVOKED_DOCUMENT_ID },
  });
  const rpcError = payload.error;
  if (rpcError) {
    const errorCode = rpcError.code;
    const errorMessage = rpcError.message;
    throwIfUnseeded(errorMessage);
    throw new Error(
      `READ05 revocation fixture: tools/call unshare_document returned a JSON-RPC error: ${errorCode ?? "?"} ${errorMessage ?? "unknown"}`,
    );
  }
  const result = payload.result;
  if (!result) {
    throw new Error(
      "READ05 revocation fixture: tools/call unshare_document omitted result",
    );
  }
  if (result.isError === true) {
    const text = result.content?.[0]?.text ?? "";
    let message = text || "tool execution failed";
    try {
      const parsed = JSON.parse(text) as { message?: string };
      if (typeof parsed.message === "string" && parsed.message.length > 0) {
        message = parsed.message;
      }
    } catch {
      // plain-text upstream message
    }
    throwIfUnseeded(message);
    throw new Error(
      `READ05 revocation fixture: tools/call unshare_document failed (isError:true): ${message}`,
    );
  }

  const text = result.content?.[0]?.text;
  if (typeof text !== "string" || text.length === 0) {
    throw new Error(
      "READ05 revocation fixture: tools/call unshare_document returned empty content",
    );
  }
  let unshared: { documentId?: string; isPublic?: boolean };
  try {
    unshared = JSON.parse(text) as { documentId?: string; isPublic?: boolean };
  } catch {
    throw new Error(
      `READ05 revocation fixture: tools/call unshare_document content is not the unshare result: ${text.slice(0, 200)}`,
    );
  }
  if (
    unshared?.documentId !== E2E_REVOKED_DOCUMENT_ID ||
    unshared?.isPublic !== false
  ) {
    throw new Error(
      `READ05 revocation fixture: unexpected unshare_document result: ${text.slice(0, 200)} (wanted {"documentId":"${E2E_REVOKED_DOCUMENT_ID}","isPublic":false})`,
    );
  }
}

/** The executor's NOT_FOUND is the absent document row — the unseeded RED. */
function throwIfUnseeded(message: string | undefined): never {
  throw new Error(
    `READ05 revocation fixture: the share-e2e-revoked fixture row is absent from the nonproduction corpus (NOT_FOUND: ${message ?? "document does not exist"}) — seed it and re-run: ${SEED_REMEDY}`,
  );
}

async function originGet(
  origin: string,
  pathName: string,
): Promise<{ status: number; body: string }> {
  const response = await fetch(`${origin}${pathName}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  return { status: response.status, body: await response.text() };
}

export type RevocationReceipt = {
  /** Always true on return — the fixture is confirmed revoked at the origin. */
  revoked: true;
  /**
   * true when this call performed the unshare (the pre-GET answered 200 with
   * the seeded document); false when the row was already unshared and the
   * idempotent replay path ran.
   */
  fresh: boolean;
};

/**
 * The lane's fixture precondition: the seeded revocable document is confirmed
 * UNshared at the platform ORIGIN (never via the Worker — the token must never
 * pass through the Worker while live, so no 200 ever warms the edge).
 *
 *   - pre-GET 200 (seeded document) → drive the real revoke, fresh = true
 *   - pre-GET 404 → already revoked; the tools/call STILL runs (the
 *     executor's idempotent branch answers the same result — that IS the
 *     idempotency proof), fresh = false
 *   - the tools/call answering NOT_FOUND → unseeded precondition, honest
 *     error naming `pnpm seed:e2e` — never a skip
 *   - post-GET not 404 → the revoke did not take effect; throw
 */
export async function ensureRevokedViaPlatformApi(): Promise<RevocationReceipt> {
  const origin = resolveOriginBaseUrl();
  const mcpKey = process.env.HOLO_KEY_MCP?.trim() ?? "";
  if (!mcpKey) {
    throw new Error(
      `READ05 revocation fixture: no run-scoped MCP key in the environment — refusing to skip the revoke. Set it and re-run: ${MCP_KEY_EXPORT_REMEDY}`,
    );
  }

  const pre = await originGet(origin, `/article/${E2E_REVOKED_SHARE_TOKEN}`);
  let fresh = false;
  if (pre.status === 200) {
    if (!pre.body.includes(E2E_REVOKED_BODY_FRAGMENT)) {
      throw new Error(
        `READ05 revocation fixture: pre-revocation GET /article/${E2E_REVOKED_SHARE_TOKEN} -> 200 does not carry the seeded body fragment "${E2E_REVOKED_BODY_FRAGMENT}" — the row is not the seeded public fixture — seed it: ${SEED_REMEDY}`,
      );
    }
    fresh = true;
  } else if (pre.status !== 404) {
    throw new Error(
      `READ05 revocation fixture: pre-revocation GET /article/${E2E_REVOKED_SHARE_TOKEN} -> unexpected HTTP ${pre.status}`,
    );
  }

  await unshareViaMcp(origin, mcpKey);

  const post = await originGet(origin, `/article/${E2E_REVOKED_SHARE_TOKEN}`);
  if (post.status !== 404) {
    throw new Error(
      `READ05 revocation fixture: post-revocation GET /article/${E2E_REVOKED_SHARE_TOKEN} -> ${post.status} (wanted 404) — the revoke did not take effect on the public surface`,
    );
  }
  return { revoked: true, fresh };
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

// ── Cross-project window mutex (FIX-READ06-003-5, hoisted FIX-READ06-003-7) ──
//
// The withBlobMutex precedent (canonical-reader-fixture.ts / FIX-E2E-MUTEX /
// REGATE R2), scoped to the sprint-05 withdrawn-token writers. Exclusive
// directory creation, pid owner record, dead-holder steal, 120s deadline,
// 100ms poll, release in finally. It lives under the harness-swept locks
// tree, so a hard-killed worker can never wedge later runs (the harness
// sweeps .tmp/e2e-web/locks at run start while it holds the exclusive
// nonprod DB lock). Unlike the blob mutex it deliberately has its OWN
// namespace: the held sections are short withdrawn-window bodies, not blob
// mutations, so they must not queue behind the blob suite.
//
// COORDINATION REQUIREMENT (FIX-READ06-003-7): BOTH sprint-05 specs hold
// this SAME lock — withdrawn-edge-cache.spec.ts across each of its
// precondition-plus-window bodies, withdrawn-page.spec.ts across its WHOLE
// test body (its openWithdrawn GETs traverse the shared worker and can fill
// the edge for the token, so precondition-only wrapping is insufficient).
// With both files holding it, the writer set of
// /article/share-e2e-revoked is fully serialized.

const WINDOW_MUTEX_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "e2e-web",
  "locks",
  "withdrawn-window-mutex",
);
const WINDOW_MUTEX_OWNER_FILE = path.join(WINDOW_MUTEX_DIR, "owner.json");

function windowMutexOwnerPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readWindowMutexOwner(): { pid?: number } | null {
  try {
    return JSON.parse(readFileSync(WINDOW_MUTEX_OWNER_FILE, "utf8")) as {
      pid?: number;
    };
  } catch {
    // No owner record yet (the holder writes it right after acquiring) —
    // treat as alive and keep waiting, the withBlobMutex precedent.
    return null;
  }
}

export async function withWithdrawnWindowMutex<T>(
  fn: () => Promise<T>,
): Promise<T> {
  const deadline = Date.now() + 120_000;
  const waitedSince = Date.now();
  mkdirSync(path.dirname(WINDOW_MUTEX_DIR), { recursive: true });
  for (;;) {
    try {
      mkdirSync(WINDOW_MUTEX_DIR);
      break;
    } catch {
      const owner = readWindowMutexOwner();
      if (
        typeof owner?.pid === "number" &&
        !windowMutexOwnerPidAlive(owner.pid)
      ) {
        console.warn(
          `[withdrawn-window-mutex] stealing stale lock held by dead pid ${owner.pid}`,
        );
        rmSync(WINDOW_MUTEX_DIR, { recursive: true, force: true });
        continue;
      }
      if (Date.now() > deadline) {
        throw new Error(
          "timed out waiting for the withdrawn-edge-cache window mutex",
        );
      }
      await sleep(100);
    }
  }
  const waitedMs = Date.now() - waitedSince;
  if (waitedMs >= 250) {
    console.warn(
      `[withdrawn-window-mutex] waited ${waitedMs}ms — a sibling window was open (the runs are serialized, never overlapped)`,
    );
  }
  try {
    writeFileSync(
      WINDOW_MUTEX_OWNER_FILE,
      `${JSON.stringify({ pid: process.pid, born: waitedSince })}\n`,
    );
    return await fn();
  } finally {
    rmSync(WINDOW_MUTEX_DIR, { recursive: true, force: true });
  }
}
