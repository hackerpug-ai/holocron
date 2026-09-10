#!/usr/bin/env node
/**
 * PLAT-013 — revoke the sprint-05 e2e fixture document through the REAL
 * platform API, one runnable command for the sprint gate.
 *
 * Drives the wire exactly as packages/mcp/src/platform/mcp-client.ts does:
 *   POST {origin}/mcp  tools/call unshare_document  Bearer <HOLO_KEY_MCP>
 * handling BOTH response envelopes (text/event-stream data: lines and
 * application/json), dying on isError:true, JSON-RPC errors, and non-2xx.
 *
 * Printed records (consumed verbatim by the sprint gate and by
 * packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs):
 *   pre-revocation GET /article/share-e2e-revoked -> 200 (body fragment: "…")
 *   tools/call unshare_document via POST /mcp -> {"documentId":"…","isPublic":false}
 *   post-revocation GET /article/share-e2e-revoked -> 404
 *   origin-log baseline for share-e2e-revoked: N article line(s)
 * On an already-revoked row the pre-GET is 404, the tools/call is STILL
 * performed (the executor's idempotent no-op branch), and the run prints
 *   already unshared (idempotent)
 * — never an error-shaped failure.
 *
 * Honesty contract:
 *   - Locates the origin, never spawns or fakes one (VERIFY_ORIGIN_URL, else
 *     http://127.0.0.1:4111; health = GET /article/share-e2e-figures -> 200
 *     HTML). Disconnected/unhealthy dies naming the URL.
 *   - Fails closed on a missing key BEFORE any HTTP, naming both HOLO_KEY_MCP
 *     and MCP_API_KEY with the export remedy. Never a silent skip, never a
 *     direct DB write — the ONLY revoke path is the MCP gateway.
 *   - The origin-log baseline counts REAL lines mentioning
 *     /article/share-e2e-revoked in packages/platform/.origin-request-log.jsonl
 *     (override: VERIFY_ORIGIN_REQUEST_LOG). Absent file = 0, stated as such;
 *     traffic is never inferred from response bodies.
 *   - The key is never printed (fingerprint only, as scoped-key.ts does).
 *
 * Exit: 0 = revoked (or idempotent replay); 1 = named failure.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

// Seeded revocable fixture (PLAT-012, seed v18, document 19).
const DOC_ID = "00000000-0000-4000-8000-b00000000013";
const TOKEN = "share-e2e-revoked";
// Health probe token: the committed figures fixture (never the revoked one, so
// the baseline below counts only share-e2e-revoked traffic).
const HEALTH_TOKEN = "share-e2e-figures";
// Verbatim prose from the seed's ordinary body fixture
// (packages/platform/src/db/fixtures/e2e-revocable-ordinary-notes.md): the
// pre-revocation 200 must carry real document content, not a stub page.
const BODY_FRAGMENT = "the notes stay put, and the reading moves outward";

const DEFAULT_ORIGIN_URL = "http://127.0.0.1:4111";
const REQUEST_LOG =
  process.env.VERIFY_ORIGIN_REQUEST_LOG?.trim() ||
  path.join(REPO_ROOT, "packages/platform/.origin-request-log.jsonl");
const FETCH_TIMEOUT_MS = 15_000;

function die(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

async function fetchWithTimeout(url, init) {
  return fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    ...init,
  });
}

/** Log-safe fingerprint — never the full key (scoped-key.ts convention). */
function keyFingerprint(key) {
  if (!key) return "empty";
  if (key.length <= 8) return `${key.slice(0, 2)}…`;
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

// ---------------------------------------------------------------------------
// 1. Key resolution — precedes ALL HTTP. Fail closed, screaming, no fallback.
// ---------------------------------------------------------------------------

const keySource = process.env.HOLO_KEY_MCP?.trim()
  ? "HOLO_KEY_MCP"
  : "MCP_API_KEY";
const mcpKey =
  process.env.HOLO_KEY_MCP?.trim() || process.env.MCP_API_KEY?.trim() || "";
if (!mcpKey) {
  die(
    "no MCP key in the environment — refusing to skip the revoke or fall back to a direct DB write. " +
      "Set the run-scoped origin key and re-run: " +
      "export HOLO_KEY_MCP=e2e-revoke-mcp-key " +
      "(checked first, then MCP_API_KEY; neither was set). " +
      "The key must match the origin's HOLO_KEY_MCP exactly.",
  );
}
console.log(
  `mcp key: ${keyFingerprint(mcpKey)} (from ${keySource}; scope mcp; never printed)` +
    ` sha256:${createHash("sha256").update(mcpKey).digest("hex").slice(0, 8)}`,
);

// ---------------------------------------------------------------------------
// 2. Locate the real origin — never spawn, never fake.
// ---------------------------------------------------------------------------

const ORIGIN_URL = (
  process.env.VERIFY_ORIGIN_URL?.trim() || DEFAULT_ORIGIN_URL
).replace(/\/+$/, "");

async function ensureOrigin() {
  let res;
  try {
    res = await fetchWithTimeout(`${ORIGIN_URL}/article/${HEALTH_TOKEN}`, {
      headers: { accept: "text/html" },
    });
  } catch (error) {
    die(
      `origin: disconnected at ${ORIGIN_URL} (${error?.cause?.code ?? error?.message}) — ` +
        "boot it: HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts",
    );
  }
  const body = await res.text();
  if (res.status !== 200 || !body.toLowerCase().includes("<!doctype html")) {
    die(
      `origin: unhealthy at ${ORIGIN_URL} (GET /article/${HEALTH_TOKEN} -> ${res.status}` +
        `${res.status === 200 ? ", not the origin HTML document" : ""}) — ` +
        "seed the corpus (pnpm seed:e2e --json) and boot the origin with HOLO_KEY_MCP set",
    );
  }
  console.log(`origin: connected (${ORIGIN_URL})`);
}

// ---------------------------------------------------------------------------
// 3. The MCP wire — tools/call through the real gateway, both envelopes.
// ---------------------------------------------------------------------------

async function unshareViaMcp() {
  let response;
  try {
    response = await fetchWithTimeout(`${ORIGIN_URL}/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${mcpKey}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: { name: "unshare_document", arguments: { documentId: DOC_ID } },
      }),
    });
  } catch (error) {
    die(
      `POST ${ORIGIN_URL}/mcp: disconnected (${error?.cause?.code ?? error?.message})`,
    );
  }
  if (!response.ok) {
    die(
      `POST ${ORIGIN_URL}/mcp -> HTTP ${response.status} for tools/call unshare_document`,
    );
  }

  let payload;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    const raw = await response.text();
    const payloads = [];
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice("data:".length).trim();
      if (!data || data === "[DONE]") continue;
      try {
        payloads.push(JSON.parse(data));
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
      die("SSE stream from POST /mcp contained no JSON-RPC result");
    }
  } else {
    try {
      payload = await response.json();
    } catch (error) {
      die(
        `invalid JSON from POST /mcp: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  if (payload.error) {
    die(
      `tools/call unshare_document returned a JSON-RPC error: ` +
        `${payload.error.code ?? "?"} ${payload.error.message ?? "unknown"}`,
    );
  }
  const result = payload.result;
  if (!result) {
    die("tools/call unshare_document omitted result");
  }
  if (result.isError === true) {
    const text = result.content?.[0]?.text ?? "";
    let message = text || "tool execution failed";
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed.message === "string" && parsed.message.length > 0)
        message = parsed.message;
    } catch {
      // plain-text upstream message
    }
    die(`tools/call unshare_document failed (isError:true): ${message}`);
  }

  const text = result.content?.[0]?.text;
  if (typeof text !== "string" || text.length === 0) {
    die("tools/call unshare_document returned empty content");
  }
  let unshared;
  try {
    unshared = JSON.parse(text);
  } catch (error) {
    die(
      `tools/call unshare_document content is not the unshare result: ${error?.message}`,
    );
  }
  if (unshared?.documentId !== DOC_ID || unshared?.isPublic !== false) {
    die(
      `unexpected unshare_document result: ${text.slice(0, 200)} ` +
        `(wanted {"documentId":"${DOC_ID}","isPublic":false})`,
    );
  }
  console.log(
    `tools/call unshare_document via POST /mcp -> ${JSON.stringify(unshared)}`,
  );
}

// ---------------------------------------------------------------------------
// 4. The withdrawn surface + the origin-log baseline (real lines only).
// ---------------------------------------------------------------------------

async function getRevokedSurface(label) {
  const res = await fetchWithTimeout(`${ORIGIN_URL}/article/${TOKEN}`);
  const body = await res.text();
  if (label === "pre") {
    console.log(`pre-revocation GET /article/${TOKEN} -> ${res.status}`);
  }
  return { status: res.status, body };
}

function printBaseline() {
  if (!fs.existsSync(REQUEST_LOG)) {
    console.log(`origin request log: absent at ${REQUEST_LOG} — counting 0`);
    console.log(`origin-log baseline for ${TOKEN}: 0 article line(s)`);
    return;
  }
  console.log(`origin request log: ${REQUEST_LOG}`);
  const lines = fs.readFileSync(REQUEST_LOG, "utf8").split("\n");
  const count = lines.filter((line) =>
    line.includes(`/article/${TOKEN}`),
  ).length;
  console.log(`origin-log baseline for ${TOKEN}: ${count} article line(s)`);
}

// ---------------------------------------------------------------------------

await ensureOrigin();

const pre = await getRevokedSurface("pre");
if (pre.status === 200) {
  if (!pre.body.includes(BODY_FRAGMENT)) {
    die(
      `pre-revocation GET /article/${TOKEN} -> 200 does not carry the seeded body fragment ` +
        `"${BODY_FRAGMENT}" — the fixture row is not the seeded public document`,
    );
  }
  console.log(`  body fragment: "${BODY_FRAGMENT}"`);
} else if (pre.status === 404) {
  console.log("already unshared (idempotent)");
} else {
  die(`pre-revocation GET /article/${TOKEN} -> unexpected HTTP ${pre.status}`);
}

// Always performed: on the replay the executor's idempotent branch answers the
// same {documentId, isPublic:false} no-op shape — that IS the idempotency proof.
await unshareViaMcp();

const post = await getRevokedSurface("post");
if (post.status !== 404) {
  die(
    `post-revocation GET /article/${TOKEN} -> ${post.status} (wanted 404) — ` +
      "the revoke did not take effect on the public surface",
  );
}
console.log(`post-revocation GET /article/${TOKEN} -> ${post.status}`);

printBaseline();
console.log("revoke-e2e-shared-document: PASS");
