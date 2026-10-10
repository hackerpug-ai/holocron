#!/usr/bin/env node
/**
 * PLAT-013 / MCP-005 — revoke an e2e fixture document through the REAL
 * platform API, one runnable command for the sprint gate.
 *
 *   node packages/web/scripts/revoke-e2e-shared-document.mjs
 *     [--document-id <uuid>] [--token <share-token>]
 *
 * With NO flags this is the Sprint-05 command byte for byte: it withdraws the
 * seeded revocable fixture (document …b00000000013 / share-e2e-revoked). The
 * flags are purely ADDITIVE — they retarget the same wire flow at any other
 * document, which is what lets journeys like j-cold-forward withdraw their
 * OWN subject (e.g. --document-id …b00000000012 --token share-e2e-long)
 * instead of asserting a 404 they never caused.
 *
 * Drives the wire exactly as packages/mcp/src/platform/mcp-client.ts does,
 * through the shared helper (scripts/lib/platform-mcp-call.mjs):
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
 * — never an error-shaped failure. The seeded body-fragment check applies to
 * the default target only; a flagged target proves its 200 by revoking it.
 *
 * Honesty contract:
 *   - Locates the origin, never spawns or fakes one (VERIFY_ORIGIN_URL, else
 *     http://127.0.0.1:4111; health = GET /article/share-e2e-figures -> 200
 *     HTML). Disconnected/unhealthy dies naming the URL.
 *   - Fails closed on a missing key BEFORE any HTTP, naming both HOLO_KEY_MCP
 *     and MCP_API_KEY with the export remedy. Never a silent skip, never a
 *     direct DB write — the ONLY revoke path is the MCP gateway.
 *   - The origin-log baseline counts REAL lines mentioning
 *     /article/<token> in packages/platform/.origin-request-log.jsonl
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
import { die, keyFingerprint, mcpCallTool } from "./lib/platform-mcp-call.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

// Sprint-05 defaults — the flags are additive overrides of exactly these two.
const DEFAULT_DOC_ID = "00000000-0000-4000-8000-b00000000013";
const DEFAULT_TOKEN = "share-e2e-revoked";
// Health probe token: the committed figures fixture (never the revoked one, so
// the baseline below counts only the target token's traffic).
const HEALTH_TOKEN = "share-e2e-figures";
// Verbatim prose from the seed's ordinary body fixture
// (packages/platform/src/db/fixtures/e2e-revocable-ordinary-notes.md): the
// pre-revocation 200 must carry real document content, not a stub page.
// Checked only for the DEFAULT target — a flagged document has its own body.
const BODY_FRAGMENT = "the notes stay put, and the reading moves outward";

const DEFAULT_ORIGIN_URL = "http://127.0.0.1:4111";
const REQUEST_LOG =
  process.env.VERIFY_ORIGIN_REQUEST_LOG?.trim() ||
  path.join(REPO_ROOT, "packages/platform/.origin-request-log.jsonl");
const FETCH_TIMEOUT_MS = 15_000;

// ---------------------------------------------------------------------------
// 0. Flags — additive; empty/absent falls back to the Sprint-05 pair.
// ---------------------------------------------------------------------------

const argv = process.argv.slice(2);
function flagValue(name) {
  const at = argv.indexOf(name);
  if (at === -1) return undefined;
  const value = (argv[at + 1] ?? "").trim();
  if (!value) {
    die(
      `${name} was given an empty value — pass a non-empty value or drop the flag`,
    );
  }
  return value;
}
const documentIdFlag = flagValue("--document-id");
const tokenFlag = flagValue("--token");
// An explicitly targeted run skips the seed-specific body-fragment check.
const targeted = documentIdFlag !== undefined || tokenFlag !== undefined;

const DOC_ID = documentIdFlag ?? DEFAULT_DOC_ID;
const TOKEN = tokenFlag ?? DEFAULT_TOKEN;
if (documentIdFlag !== undefined && !/^[0-9a-f-]{36}$/i.test(DOC_ID)) {
  die(`--document-id must be a document UUID, got: ${DOC_ID}`);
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
    res = await fetch(`${ORIGIN_URL}/article/${HEALTH_TOKEN}`, {
      headers: { accept: "text/html" },
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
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
        "seed the corpus (pnpm seed:e2e --reset --json) and boot the origin with HOLO_KEY_MCP set",
    );
  }
  console.log(`origin: connected (${ORIGIN_URL})`);
}

// ---------------------------------------------------------------------------
// 3. The MCP wire — tools/call through the real gateway, via the shared
//    helper (both envelopes, die on JSON-RPC error / isError / empty).
// ---------------------------------------------------------------------------

async function unshareViaMcp() {
  const { text } = await mcpCallTool({
    originUrl: ORIGIN_URL,
    mcpKey,
    name: "unshare_document",
    args: { documentId: DOC_ID },
  });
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
  const res = await fetch(`${ORIGIN_URL}/article/${TOKEN}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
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
  if (!targeted && !pre.body.includes(BODY_FRAGMENT)) {
    die(
      `pre-revocation GET /article/${TOKEN} -> 200 does not carry the seeded body fragment ` +
        `"${BODY_FRAGMENT}" — the fixture row is not the seeded public document`,
    );
  }
  if (!targeted) {
    console.log(`  body fragment: "${BODY_FRAGMENT}"`);
  }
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
