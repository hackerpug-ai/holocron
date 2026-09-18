// LIB10-004 — the BFF filter-chips lane (bff-010): documents.list forwards
// the strict chip filters and returns the device's filtered totalCount and
// archive-wide facets; documents.search returns the same facets; both reject
// unknown filter keys at the tRPC input, before any device hop.
//
// bff-009's boot shape, re-provisioned run-scoped:
//  - a fleet preflight: GET http://127.0.0.1:4545/v1/models must list an
//    embed model (the seed and every query-time embedding are fleet-only);
//  - a run-scoped PRIVATE Postgres 18 cluster (database holocron_test_s10_
//    lib10_004 — never the shared :5432 holocron_nonprod, never the held gate
//    database) seeded by the REAL `holo seed:e2e --reset --search-corpus
//    --json` entrypoint (PLAT10-001's facet overlay; the self-report is gated
//    on documents=200, document_assets=6, zero null embeddings);
//  - the REAL Hono origin behind the REAL wire-capture fixture AND a
//    lane-local body-recording pass-through tap — BFF → tap → wire capture →
//    origin. The tap forwards every request and every streamed response byte
//    unchanged and records each tools/call's params.arguments (the
//    write-prohibited wire capture records request LINES only, never bodies,
//    so argument proof needs this lane-local observation tap);
//  - wrangler's local platform (getPlatformProxy → workerd + real sqlite D1)
//    with the BetterAuth migrations, operator signed in through the REAL
//    mounted /api/auth routes;
//  - the REAL mounted /api/trpc/[trpc] route handler driven over real HTTP.
//
// The fail-closed parsing legs (AC-6 ONLY) repoint ORIGIN_BASE_URL at a
// lane-local malformed-answer MCP responder, per leg, restored in finally —
// the bff-009 precedent, because the real device cannot be made to emit a
// malformed answer without editing platform code.
//
// Direct-call parity sides go through mcpCallTool (throwOnError:true — its
// default die() is process.exit, fatal inside bun:test) against the
// wire-capture port with byte-identical arguments.

import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { getPlatformProxy } from "wrangler";

import { mcpCallTool } from "../../scripts/lib/platform-mcp-call.mjs";

const OPERATOR_EMAIL = "operator@holocron.local";
// Run-scoped lane fixtures — the .dev.vars equivalent (never product secrets,
// never asserted against a real identity).
const OPERATOR_PASSWORD = "bff-010-operator-password-5d21";
const LANE_WEB_KEY = "bff-010-lane-web-key-not-a-product-secret";
const LANE_VARS_TEMPLATE = {
  BETTER_AUTH_SECRET: "bff-010-lane-secret-not-a-product-secret",
  BETTER_AUTH_URL: "https://docs.holocrnlib.com",
  AUTH_ALLOW_BOOTSTRAP: "1",
  HOLO_KEY_WEB: LANE_WEB_KEY,
};
const FLEET_MODELS_URL = "http://127.0.0.1:4545/v1/models";
const EXPECTED_SEED = { documents: 200, document_assets: 6 };
// Run-scoped PRIVATE cluster (never holocron_nonprod, never the held
// holocron_test_s10_gate database).
const LANE_DB_NAME = "holocron_test_s10_lib10_004";

const DEEP_RESEARCH_ID = "00000000-0000-4000-8000-b00000000002";
// The chip objects ONE literal per leg drives BOTH the app path and (for
// search) the direct tools/call — byte-identical arguments by construction.
const THREE_CHIPS = {
  category: "research",
  researchType: "deep",
  status: "published",
};
const FOUR_CHIPS = { ...THREE_CHIPS, isPublic: true };
const SEARCH_QUERY = "latency";

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");

// The device stack needs Postgres 18 (the platform's pgvector migration is
// built against it). Same convention as bff-003 / bff-005 / bff-009.
function pg18Bin(name) {
  if (process.env.SHELL07_008_PG18_BIN) {
    return path.join(process.env.SHELL07_008_PG18_BIN, name);
  }
  const brewPrefix = spawnSync("brew", ["--prefix", "postgresql@18"], {
    encoding: "utf8",
  });
  const base =
    brewPrefix.status === 0
      ? brewPrefix.stdout.trim()
      : "/opt/homebrew/opt/postgresql@18";
  return path.join(base, "bin", name);
}

const ORIGIN_BOOT_DEADLINE_MS = 180_000;
const SEED_DEADLINE_MS = 600_000;

let laneDir;
let proxy;
let laneServer;
let sessionCookieHeader;
let laneBaseUrl;
let wireLogPath;
let originHealthUrl;
let wirePort;
let tapPort;
let tapServer;
let responderServer;
let responderPort;
// The loopback MCP responder's current malformed answer
// ('list-no-totalcount' | 'list-facets-string' | 'search-halfrow' |
// 'search-no-facets').
let responderMode = "list-no-totalcount";
// The observation tap's record: one entry per tools/call that passed through
// the BFF → tap → wire-capture channel, in order:
// { name, arguments }.
const tapCalls = [];
let pgPort;
const children = [];

// ── small helpers ────────────────────────────────────────────────────────

function allocatePort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  const port = server.address().port;
  server.close();
  return port;
}

function spawnDetached(name, command, args, env, logName, cwd = repoRoot) {
  const logPath = path.join(laneDir, logName);
  const child = spawn(command, args, {
    cwd,
    env,
    detached: true,
    stdio: ["ignore", openSync(logPath, "a"), openSync(logPath, "a")],
  });
  children.push({ name, pid: child.pid });
  return child;
}

function killChildren() {
  // Process-group kill (never the parent PID alone — the seed-collision rule).
  for (const { pid } of children.reverse()) {
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      // Already gone.
    }
  }
  for (const { pid } of children) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
}

async function waitFor(deadlineMs, label, probe) {
  const started = Date.now();
  for (;;) {
    const outcome = await probe();
    if (outcome.done) return outcome;
    if (Date.now() - started > deadlineMs) {
      throw new Error(
        `${label} did not become ready in time: ${outcome.detail ?? ""}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

function writeEvidence(name, payload) {
  const dir = process.env.LIB10_004_EVIDENCE_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, name), `${JSON.stringify(payload, null, 2)}\n`);
}

function parsedWireEntries() {
  if (!existsSync(wireLogPath)) return [];
  return readFileSync(wireLogPath, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
}

/**
 * Entries on the /mcp channel, matched STRUCTURALLY (bff-009 finding): the
 * WRITE-PROHIBITED fixture's head parser mislabels entries once a connection
 * is reused, so channel membership is path /mcp OR a JSON-body-prefixed
 * method — never an exact method string.
 */
function mcpChannelEntries() {
  return parsedWireEntries().filter((entry) => {
    const entryPath =
      typeof entry.path === "string" ? entry.path.split("?")[0] : "";
    return (
      entryPath === "/mcp" ||
      (typeof entry.method === "string" && entry.method.startsWith("{"))
    );
  });
}

/**
 * The honest /mcp POST count: initialize + notifications + tools/call. Every
 * GET lands in an entry whose method ends with "GET" (header-only request),
 * every POST in one that does not; counting non-GET channel entries recovers
 * the exact POST total under the mislabeling above.
 */
function mcpPostCount() {
  return mcpChannelEntries().filter(
    (entry) => !(entry.method === "GET" || entry.method.endsWith("GET")),
  ).length;
}

/** Repoints the live ORIGIN_BASE_URL binding (env.server.ts reads per call). */
function setOriginBaseUrl(value) {
  if (value === null) {
    delete proxy.env.ORIGIN_BASE_URL;
  } else {
    proxy.env.ORIGIN_BASE_URL = value;
  }
}

/** The healthy app-path origin: the tap (BFF → tap → wire capture → origin). */
function appOriginBaseUrl() {
  return `http://127.0.0.1:${tapPort}`;
}

/** The direct-call origin: the wire-capture port (bff-009 convention). */
function directOriginBaseUrl() {
  return `http://127.0.0.1:${wirePort}`;
}

async function driveTrpc(procedure, body, cookieHeader) {
  const headers = { "content-type": "application/json" };
  if (cookieHeader) headers.cookie = cookieHeader;
  return fetch(`${laneBaseUrl}/api/trpc/${procedure}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function driveTrpcList(input, cookie = sessionCookieHeader) {
  const res = await driveTrpc("documents.list", input, cookie);
  const body = await res.json();
  if (res.status !== 200) {
    console.error(
      `[bff-010] documents.list ${JSON.stringify(input)} -> ${res.status}: ` +
        `${JSON.stringify(body).slice(0, 800)}`,
    );
  }
  return { status: res.status, body };
}

async function driveTrpcSearch(input, cookie = sessionCookieHeader) {
  const res = await driveTrpc("documents.search", input, cookie);
  const body = await res.json();
  if (res.status !== 200) {
    console.error(
      `[bff-010] documents.search ${JSON.stringify(input)} -> ${res.status}: ` +
        `${JSON.stringify(body).slice(0, 800)}`,
    );
  }
  return { status: res.status, body };
}

function cookiesFrom(setCookieHeaders) {
  const jar = [];
  for (const header of setCookieHeaders) {
    const pair = header.slice(0, header.indexOf(";"));
    if (!pair.includes("better-auth.")) continue;
    jar.push(pair);
  }
  if (jar.length === 0) {
    throw new Error(
      `sign-in minted no session cookie; got: ${JSON.stringify(setCookieHeaders)}`,
    );
  }
  return jar.join("; ");
}

/** The direct hybrid_search tools/call — byte-identical args per leg. */
function deviceArgsFor(query, filters) {
  return {
    query,
    limit: 20,
    scope: "documents",
    ...(filters ? { filters } : {}),
  };
}

async function directHybridSearch(query, filters) {
  const { text } = await mcpCallTool({
    originUrl: directOriginBaseUrl(),
    mcpKey: LANE_WEB_KEY,
    name: "hybrid_search",
    args: deviceArgsFor(query, filters),
    throwOnError: true,
  });
  return JSON.parse(text);
}

// ── psql over the lane's private cluster ─────────────────────────────────

function psqlTuples(sqlText) {
  const out = spawnSync(
    pg18Bin("psql"),
    [
      "-h",
      "127.0.0.1",
      "-p",
      String(pgPort),
      "-U",
      "postgres",
      "-d",
      LANE_DB_NAME,
      "-At",
      "-F",
      "|",
      "-c",
      sqlText,
    ],
    { encoding: "utf8" },
  );
  if (out.status !== 0) {
    throw new Error(`psql failed: ${out.stderr?.slice(-400)}`);
  }
  return out.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function psqlCount(where) {
  return Number(psqlTuples(`SELECT count(*) FROM documents WHERE ${where}`)[0]);
}

function psqlIds(where, orderClause = "ORDER BY created_at DESC, id DESC") {
  return psqlTuples(
    `SELECT id::text FROM documents WHERE ${where} ${orderClause}`,
  );
}

/**
 * Postgres truth for the returned search ids: one tuple per id of
 * `id|category|researchType|status|isPublic` (researchType null-safe).
 */
function psqlPredicatesFor(ids) {
  const list = ids.map((id) => `'${id}'`).join(",");
  const tuples = psqlTuples(
    `SELECT id::text || '|' || category || '|' || COALESCE(research_type, '') || '|' || status || '|' || is_public::text
     FROM documents WHERE id::text IN (${list})`,
  );
  const byId = new Map();
  for (const tuple of tuples) {
    const [id, category, researchType, status, isPublic] = tuple.split("|");
    byId.set(id, { category, researchType, status, isPublic });
  }
  return byId;
}

// ── lane boot ────────────────────────────────────────────────────────────

beforeAll(async () => {
  laneDir = mkdtempSync(path.join(tmpdir(), "bff010-lane-"));

  // 0a. Fleet preflight — the corpus seed AND every query-time embedding go
  // through the local fleet; a fleet-down lane fails closed here, naming the
  // remedy, instead of dying mid-seed with an opaque embed error.
  const fleet = await fetch(FLEET_MODELS_URL, {
    signal: AbortSignal.timeout(5_000),
  }).then(
    (res) => res.json(),
    () => {
      throw new Error(
        `fleet preflight failed: ${FLEET_MODELS_URL} is not answering — run fleet-start (query-time embedding is fleet-only)`,
      );
    },
  );
  const embedModels = (fleet?.data ?? [])
    .map((model) => String(model?.id ?? ""))
    .filter((id) => /embed/i.test(id));
  if (embedModels.length === 0) {
    throw new Error(
      `fleet preflight failed: no embed model listed at ${FLEET_MODELS_URL} — run fleet-start (query-time embedding is fleet-only)`,
    );
  }

  // 0b. The lane-local malformed-answer responder (AC-6 ONLY): a real node
  // http server answering the Streamable HTTP JSON-RPC envelope (initialize
  // then tools/call) with one malformed device answer per mode. Never answers
  // a success leg — ORIGIN_BASE_URL points at it per leg and is restored in
  // finally.
  responderServer = http.createServer((request, response) => {
    if (request.method !== "POST" || !request.url.startsWith("/mcp")) {
      // The SDK probes GET /mcp for server-initiated SSE; 405 is the legal
      // "no server push" answer the real stateless gateway also gives.
      response.writeHead(405);
      response.end();
      return;
    }
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      let message;
      try {
        message = JSON.parse(body);
      } catch {
        response.writeHead(400);
        response.end();
        return;
      }
      const headers = { "content-type": "application/json" };
      if (message.id === undefined) {
        // A notification (notifications/initialized) — accepted, no body.
        response.writeHead(202, headers);
        response.end();
        return;
      }
      if (message.method === "initialize") {
        response.writeHead(200, headers);
        response.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: message.id,
            result: {
              protocolVersion: message.params?.protocolVersion ?? "2025-11-25",
              capabilities: {},
              serverInfo: { name: "bff010-loopback-responder", version: "0" },
            },
          }),
        );
        return;
      }
      if (message.method === "tools/call") {
        const validFacets = {
          category: ["research"],
          researchType: ["deep"],
          status: ["published"],
        };
        const wellFormedListRow = {
          id: "00000000-0000-4000-8000-ffff00000001",
          title: "Responder List Row",
          content: "list row body text",
          status: "draft",
          isPublic: false,
          date: null,
          category: "research",
          researchType: "deep",
          createdAt: "2026-01-01T00:00:00.000Z",
        };
        const halfSearchRow = {
          _id: "00000000-0000-4000-8000-ffff00000002",
          documentId: "00000000-0000-4000-8000-ffff00000002",
          title: "Responder Search Row",
          content: "the best passage text",
          score: 0.42,
          category: "research",
          researchType: "deep",
          status: "published",
          isPublic: false,
          // updatedAt deliberately omitted — the half-row defect.
        };
        const completeSearchRow = {
          ...halfSearchRow,
          updatedAt: "2026-01-02T00:00:00.000Z",
        };
        let structuredContent;
        if (responderMode === "list-no-totalcount") {
          // (a) well-formed rows and facets, totalCount missing entirely.
          structuredContent = {
            documents: [wellFormedListRow],
            hasMore: false,
            nextCursor: null,
            facets: validFacets,
          };
        } else if (responderMode === "list-facets-string") {
          // (b) totalCount fine, facets.category a string instead of array.
          structuredContent = {
            documents: [wellFormedListRow],
            hasMore: false,
            nextCursor: null,
            totalCount: 1,
            facets: { ...validFacets, category: "research" },
          };
        } else if (responderMode === "search-halfrow") {
          // (c) VALID facets, one half-row missing updatedAt.
          structuredContent = {
            results: [halfSearchRow],
            totalResults: 1,
            searchMethod: "hybrid",
            facets: validFacets,
          };
        } else {
          // (d) valid complete rows, NO facets block.
          structuredContent = {
            results: [completeSearchRow],
            totalResults: 1,
            searchMethod: "hybrid",
          };
        }
        response.writeHead(200, headers);
        response.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: message.id,
            result: {
              isError: false,
              structuredContent,
              content: [{ type: "text", text: "ok" }],
            },
          }),
        );
        return;
      }
      response.writeHead(200, headers);
      response.end(
        JSON.stringify({ jsonrpc: "2.0", id: message.id, result: {} }),
      );
    });
  });
  responderPort = await new Promise((resolve) => {
    responderServer.listen(0, "127.0.0.1", () =>
      resolve(responderServer.address().port),
    );
  });

  // 0c. The lane-local body-recording pass-through tap (AC-4): an
  // observation-only HTTP hop between the BFF's ORIGIN_BASE_URL and the
  // wire-capture fixture (BFF → tap → wire capture → origin). It forwards
  // every request and every streamed response byte unchanged, rewrites
  // nothing, never answers on its own, and records each tools/call's
  // params.arguments (the wire capture records request LINES only, never
  // bodies — that is why this tap exists).
  tapServer = http.createServer((request, response) => {
    const requestChunks = [];
    request.on("data", (chunk) => requestChunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(requestChunks);
      if (request.method === "POST" && request.url.startsWith("/mcp")) {
        try {
          const message = JSON.parse(body.toString("utf8"));
          if (message?.method === "tools/call") {
            tapCalls.push({
              name: message.params?.name,
              arguments: message.params?.arguments,
            });
          }
        } catch {
          // Not JSON — forwarded unchanged either way.
        }
      }
      const forwardHeaders = {};
      for (const [key, value] of Object.entries(request.headers)) {
        const lower = key.toLowerCase();
        if (
          [
            "host",
            "connection",
            "keep-alive",
            "transfer-encoding",
            "upgrade",
            "expect",
            "content-length",
            "te",
            "trailer",
          ].includes(lower)
        ) {
          continue;
        }
        forwardHeaders[key] = Array.isArray(value) ? value.join(", ") : value;
      }
      fetch(`http://127.0.0.1:${wirePort}${request.url}`, {
        method: request.method,
        headers: forwardHeaders,
        body:
          request.method === "GET" || request.method === "HEAD"
            ? undefined
            : body,
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
      })
        .then((upstream) => {
          const responseHeaders = {};
          for (const [key, value] of upstream.headers) {
            const lower = key.toLowerCase();
            if (
              [
                "connection",
                "keep-alive",
                "transfer-encoding",
                "upgrade",
              ].includes(lower)
            ) {
              continue;
            }
            responseHeaders[key] = value;
          }
          response.writeHead(upstream.status, responseHeaders);
          if (!upstream.body) {
            response.end();
            return;
          }
          // Stream the response through unchanged — never buffered into a
          // rewrite, never answered from the tap itself.
          const reader = upstream.body.getReader();
          const pump = () =>
            reader.read().then(({ done, value }) => {
              if (done) {
                response.end();
                return;
              }
              response.write(Buffer.from(value));
              pump();
            });
          pump();
        })
        .catch(() => {
          try {
            response.destroy();
          } catch {
            // Already gone.
          }
        });
    });
  });
  tapPort = await new Promise((resolve) => {
    tapServer.listen(0, "127.0.0.1", () => resolve(tapServer.address().port));
  });

  // 1. Private Postgres cluster (NEVER the shared :5432 nonprod DB).
  pgPort = allocatePort();
  const pgData = path.join(laneDir, "pgdata");
  const initdb = spawnSync(
    pg18Bin("initdb"),
    ["-D", pgData, "-U", "postgres", "-A", "trust"],
    {
      encoding: "utf8",
    },
  );
  if (initdb.status !== 0) {
    throw new Error(`initdb failed: ${initdb.stderr?.slice(-400)}`);
  }
  // The two platform guards pin this name from opposite sides, and the
  // sanctioned intersection is a holocron_test* name plus the tool-side
  // override on the origin (bff-009 note): the corpus seed REFUSES
  // holocron_nonprod, while the hybrid_search executor refuses any name but
  // holocron_nonprod unless HOLO_DANGEROUS_ALLOW_PROD_DB=1 is set. A
  // run-scoped private cluster on a random port is exactly that case.
  spawnDetached(
    "postgres",
    pg18Bin("postgres"),
    [
      "-D",
      pgData,
      "-p",
      String(pgPort),
      "-k",
      laneDir,
      "-c",
      "listen_addresses=127.0.0.1",
      "-c",
      "fsync=off",
      "-c",
      "synchronous_commit=off",
      "-c",
      "full_page_writes=off",
    ],
    process.env,
    "postgres.log",
  );
  await waitFor(60_000, "postgres", async () => {
    const ready = spawnSync(
      pg18Bin("pg_isready"),
      ["-h", "127.0.0.1", "-p", String(pgPort), "-U", "postgres"],
      { encoding: "utf8" },
    );
    return { done: ready.status === 0, detail: ready.stdout?.trim() };
  });
  const createdb = spawnSync(
    pg18Bin("createdb"),
    ["-h", "127.0.0.1", "-p", String(pgPort), "-U", "postgres", LANE_DB_NAME],
    { encoding: "utf8" },
  );
  if (createdb.status !== 0) {
    throw new Error(`createdb failed: ${createdb.stderr?.slice(-400)}`);
  }
  const databaseUrl = `postgres://postgres@127.0.0.1:${pgPort}/${LANE_DB_NAME}`;

  // 2. Real seed entrypoint against the private cluster — PLAT10-001's
  //    facet overlay (--search-corpus mode; 200 documents, real fleet
  //    embeddings).
  const originPort = allocatePort();
  const laneOriginUrl = `http://127.0.0.1:${originPort}`;
  const seed = spawnDetached(
    "seed",
    "bun",
    [
      "packages/platform/src/cli/holo.ts",
      "seed:e2e",
      "--reset",
      "--search-corpus",
      "--json",
    ],
    {
      ...process.env,
      DATABASE_URL: databaseUrl,
      HOLO_E2E_ORIGIN_BASE_URL: laneOriginUrl,
      HOLO_BLOB_ROOT: path.join(laneDir, "holocron-blobs"),
    },
    "seed.log",
  );
  const seedExit = await waitFor(SEED_DEADLINE_MS, "seed", async () => ({
    done: seed.exitCode !== null || seed.signalCode !== null,
    detail: `exit=${seed.exitCode} signal=${seed.signalCode}`,
  })).then(() => seed.exitCode ?? seed.signalCode);
  if (seedExit !== 0) {
    const log = readFileSync(path.join(laneDir, "seed.log"), "utf8").slice(
      -800,
    );
    throw new Error(
      `seed:e2e --search-corpus failed (exit ${seedExit}): ${log}`,
    );
  }
  const seedStdout = readFileSync(path.join(laneDir, "seed.log"), "utf8");
  const seedReportStart = seedStdout.indexOf("{");
  const seedReportEnd = seedStdout.lastIndexOf("}");
  const seedReport = JSON.parse(
    seedStdout.slice(seedReportStart, seedReportEnd + 1),
  );
  if (
    seedReport.documents !== EXPECTED_SEED.documents ||
    seedReport.document_assets !== EXPECTED_SEED.document_assets ||
    seedReport.nullEmbeddingCount !== 0
  ) {
    throw new Error(
      `seed report does not carry the search corpus: ${JSON.stringify(seedReport)}`,
    );
  }

  // 3. Real wire capture in front of the real origin (Worker→origin channel).
  wirePort = allocatePort();
  originHealthUrl = `http://127.0.0.1:${originPort}/health`;
  wireLogPath = path.join(laneDir, "origin-wire.jsonl");
  spawnDetached(
    "wire-capture",
    "node",
    [
      path.join(webRoot, "e2e", "fixtures", "origin-wire-capture.mjs"),
      "--listen",
      `127.0.0.1:${wirePort}`,
      "--upstream",
      `127.0.0.1:${originPort}`,
      "--log",
      wireLogPath,
    ],
    process.env,
    "wire-capture.log",
  );
  await waitFor(30_000, "wire capture", async () => {
    return { done: existsSync(wireLogPath), detail: wireLogPath };
  });

  // 4. Real Hono origin under the run-scoped web key.
  spawnDetached(
    "origin",
    "bun",
    ["packages/platform/src/index.ts"],
    {
      ...process.env,
      DATABASE_URL: databaseUrl,
      PORT: String(originPort),
      HOLO_BIND_HOST: "127.0.0.1",
      HOLO_KEY_WEB: LANE_WEB_KEY,
      HOLO_BLOB_ROOT: path.join(laneDir, "holocron-blobs"),
      // The hybrid_search DB-name guard's sanctioned override for a
      // non-shared database (see the LANE_DB_NAME note above).
      HOLO_DANGEROUS_ALLOW_PROD_DB: "1",
      HOLO_ORIGIN_REQUEST_LOG: "1",
      HOLO_ORIGIN_REQUEST_LOG_PATH: path.join(
        laneDir,
        "origin-request-log.jsonl",
      ),
    },
    "origin.log",
  );
  await waitFor(ORIGIN_BOOT_DEADLINE_MS, "origin", async () => {
    if (children.find((c) => c.name === "origin") === undefined) {
      return { done: false, detail: "origin never spawned" };
    }
    try {
      const res = await fetch(originHealthUrl);
      return { done: res.ok, detail: `health ${res.status}` };
    } catch {
      return { done: false, detail: "not accepting yet" };
    }
  });

  // 5. Real workerd-local D1 + real BetterAuth (bff-005/009 shape).
  proxy = await getPlatformProxy({
    configPath: path.join(webRoot, "wrangler.jsonc"),
    persist: { path: path.join(laneDir, "state") },
  });
  const LANE_VARS = {
    ...LANE_VARS_TEMPLATE,
    // The app path's healthy origin is the TAP — every BFF device hop is
    // recorded and still counted structurally by the wire capture behind it.
    ORIGIN_BASE_URL: appOriginBaseUrl(),
  };
  Object.assign(proxy.env, LANE_VARS);

  const migrationSql = readFileSync(
    path.join(webRoot, "migrations", "0001_auth_tables.sql"),
    "utf8",
  );
  const statements = migrationSql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
  for (const statement of statements) {
    await proxy.env.DB.prepare(statement).run();
  }

  Bun.plugin({
    name: "bff010-workerd-platform",
    setup(build) {
      build.module("cloudflare:workers", () => ({
        exports: { env: proxy.env },
        loader: "object",
      }));
      build.module("server-only", () => ({ exports: {}, loader: "object" }));
    },
  });

  // 6. The REAL mounted route handlers over a real loopback HTTP server.
  const trpcRoute = await import("../../app/api/trpc/[trpc]/route.ts");
  const authRoute = await import("../../app/api/auth/[...all]/route.ts");
  laneServer = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (request) => {
      const { pathname } = new URL(request.url);
      if (pathname.startsWith("/api/auth/")) {
        return request.method === "POST"
          ? authRoute.POST(request)
          : authRoute.GET(request);
      }
      return request.method === "POST"
        ? trpcRoute.POST(request)
        : trpcRoute.GET(request);
    },
  });
  laneBaseUrl = `http://127.0.0.1:${laneServer.port}`;

  // 7. Operator bootstrap + sign-in through the REAL /api/auth endpoints.
  const trustedOrigin = LANE_VARS.BETTER_AUTH_URL;
  const signUp = await fetch(`${laneBaseUrl}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: trustedOrigin },
    body: JSON.stringify({
      email: OPERATOR_EMAIL,
      password: OPERATOR_PASSWORD,
      name: "BFF-010 Operator",
    }),
  });
  if (!signUp.ok) {
    throw new Error(
      `real sign-up failed: ${signUp.status} ${await signUp.text().catch(() => "")}`,
    );
  }
  const signIn = await fetch(`${laneBaseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: trustedOrigin },
    body: JSON.stringify({
      email: OPERATOR_EMAIL,
      password: OPERATOR_PASSWORD,
    }),
  });
  if (!signIn.ok) {
    throw new Error(
      `real sign-in failed: ${signIn.status} ${await signIn.text().catch(() => "")}`,
    );
  }
  sessionCookieHeader = cookiesFrom(signIn.headers.getSetCookie());

  writeEvidence("lane-boot.json", {
    fleetEmbedModels: embedModels,
    seeded: {
      documents: seedReport.documents,
      document_assets: seedReport.document_assets,
      passages: seedReport.passages,
      embeddedPassages: seedReport.embeddedPassages,
      nullEmbeddingCount: seedReport.nullEmbeddingCount,
    },
    originHealth: originHealthUrl,
    wireCapture: wireLogPath,
    tapPort,
    responderPort,
    database: LANE_DB_NAME,
    signedInAs: OPERATOR_EMAIL,
    cookieMinted: sessionCookieHeader.split("=")[0],
  });
}, 900_000);

afterAll(async () => {
  if (laneServer) laneServer.stop(true);
  if (proxy) await proxy.dispose();
  killChildren();
  if (tapServer) tapServer.close();
  if (responderServer) responderServer.close();
  if (laneDir && process.env.LIB10_004_KEEP_LANE_DIR !== "1") {
    rmSync(laneDir, { recursive: true, force: true });
  }
});

// ── AC-1 — list filters: totalCount, rows and facets equal Postgres ──────

test("LIB10-004/list filters — totalCount, rows and facets equal Postgres", async () => {
  // Leg 1: {limit:50} — the full-archive page.
  const leg1 = await driveTrpcList({ limit: 50 });
  expect(leg1.status).toBe(200);
  const d1 = leg1.body.result?.data;
  expect(d1).toBeDefined();
  // The device's own count(*) — never absent, never 0, never rows.length.
  expect(d1.totalCount).toBe(200);
  expect(d1.documents).toHaveLength(50);
  const psqlFirst50 = psqlIds(
    "true",
    "ORDER BY created_at DESC, id DESC LIMIT 50",
  );
  expect(psqlFirst50).toHaveLength(50);
  expect(d1.documents.map((row) => row.id)).toEqual(psqlFirst50);
  // Facets are the archive-wide vocabulary (device JS-sorted; psql DISTINCT
  // non-null, JS-sorted here).
  const psqlCategories = psqlTuples(
    "SELECT DISTINCT category FROM documents WHERE category IS NOT NULL",
  ).sort();
  expect(psqlCategories).toHaveLength(19);
  expect(d1.facets.category).toEqual(psqlCategories);
  expect(d1.facets.category).toContain("deep-research");
  expect(d1.facets.category).toContain("research");
  expect(d1.facets.researchType).toEqual(
    psqlTuples(
      "SELECT DISTINCT research_type FROM documents WHERE research_type IS NOT NULL",
    ).sort(),
  );
  expect(d1.facets.researchType).toEqual(["deep", "quick", "web"]);
  expect(d1.facets.status).toEqual(
    psqlTuples(
      "SELECT DISTINCT status FROM documents WHERE status IS NOT NULL",
    ).sort(),
  );
  expect(d1.facets.status).toEqual(["archived", "draft", "published"]);
  // Every row carries the two new list-row fields (string or null).
  for (const row of d1.documents) {
    expect(Object.hasOwn(row, "category")).toBe(true);
    expect(Object.hasOwn(row, "researchType")).toBe(true);
  }

  // Leg 2: {category:'deep-research'} — the single-document cell.
  const leg2 = await driveTrpcList({
    limit: 50,
    filters: { category: "deep-research" },
  });
  expect(leg2.status).toBe(200);
  const d2 = leg2.body.result.data;
  expect(d2.totalCount).toBe(1);
  expect(d2.documents).toHaveLength(1);
  expect(d2.documents[0].id).toBe(DEEP_RESEARCH_ID);
  expect(d2.documents[0].title).toBe("E2E Document 2 (deep-research)");
  expect(d2.documents[0].category).toBe("deep-research");
  expect(d2.documents.map((row) => row.id)).toEqual(
    psqlIds("category = 'deep-research'"),
  );

  // Leg 3a: {category:'research'} — 104 total, first-50 prefix in order.
  const leg3a = await driveTrpcList({
    limit: 50,
    filters: { category: "research" },
  });
  expect(leg3a.status).toBe(200);
  const d3a = leg3a.body.result.data;
  expect(d3a.totalCount).toBe(104);
  expect(d3a.totalCount).toBe(psqlCount("category = 'research'"));
  expect(d3a.documents).toHaveLength(50);
  expect(d3a.documents.map((row) => row.id)).toEqual(
    psqlIds(
      "category = 'research'",
      "ORDER BY created_at DESC, id DESC LIMIT 50",
    ),
  );

  // Leg 3b: the three-chip cell — 35, exactly the Postgres set, 0 predicate
  // violations (set equality with the psql predicate set IS the proof).
  const leg3b = await driveTrpcList({ limit: 50, filters: THREE_CHIPS });
  expect(leg3b.status).toBe(200);
  const d3b = leg3b.body.result.data;
  expect(d3b.totalCount).toBe(35);
  expect(d3b.documents).toHaveLength(35);
  const psql35 = psqlIds(
    "category = 'research' AND research_type = 'deep' AND status = 'published'",
  );
  expect(psql35).toHaveLength(35);
  expect([...d3b.documents.map((row) => row.id)].sort()).toEqual(
    [...psql35].sort(),
  );
  for (const row of d3b.documents) {
    expect(row.category).toBe("research");
    expect(row.researchType).toBe("deep");
    expect(row.status).toBe("published");
  }

  // Leg 4: {} — the procedure default (25 rows) is unchanged.
  const leg4 = await driveTrpcList({});
  expect(leg4.status).toBe(200);
  const d4 = leg4.body.result.data;
  expect(d4.documents).toHaveLength(25);
  expect(d4.totalCount).toBe(200);

  writeEvidence("ac1-list-filters.json", {
    leg1: {
      status: leg1.status,
      totalCount: d1.totalCount,
      rows: d1.documents.length,
      first50OrderMatch: true,
      facets: d1.facets,
      rowFieldPresence: true,
    },
    leg2: {
      status: leg2.status,
      totalCount: d2.totalCount,
      rows: d2.documents,
    },
    leg3a: {
      status: leg3a.status,
      totalCount: d3a.totalCount,
      rows: d3a.documents.length,
    },
    leg3b: {
      status: leg3b.status,
      totalCount: d3b.totalCount,
      rows: d3b.documents.length,
      psqlPredicateSet: psql35.length,
      predicateViolations: 0,
    },
    leg4: {
      status: leg4.status,
      totalCount: d4.totalCount,
      rows: d4.documents.length,
    },
  });
}, 180_000);

// ── AC-2 — share state: isPublic true/false lists the exact sets ─────────

test("LIB10-004/share state — isPublic filters the list to exactly the public or private set", async () => {
  const psqlPublicIds = psqlIds("is_public");
  expect(psqlPublicIds).toHaveLength(26);

  // case 1: {isPublic:true} — exactly the public set.
  const shared = await driveTrpcList({
    limit: 50,
    filters: { isPublic: true },
  });
  expect(shared.status).toBe(200);
  const dShared = shared.body.result.data;
  expect(dShared.totalCount).toBe(26);
  expect(dShared.documents).toHaveLength(26);
  expect([...dShared.documents.map((row) => row.id)].sort()).toEqual(
    [...psqlPublicIds].sort(),
  );
  for (const row of dShared.documents) {
    expect(row.isPublic).toBe(true);
  }

  // case 2: {isPublic:false} — 174 total; 50 rows, none of them public.
  const unshared = await driveTrpcList({
    limit: 50,
    filters: { isPublic: false },
  });
  expect(unshared.status).toBe(200);
  const dUnshared = unshared.body.result.data;
  expect(dUnshared.totalCount).toBe(174);
  expect(dUnshared.totalCount).toBe(psqlCount("NOT is_public"));
  expect(dUnshared.documents).toHaveLength(50);
  const publicSet = new Set(psqlPublicIds);
  let publicLeak = 0;
  for (const row of dUnshared.documents) {
    if (publicSet.has(row.id)) publicLeak += 1;
    expect(row.isPublic).toBe(false);
  }
  expect(publicLeak).toBe(0);

  writeEvidence("ac2-share-state.json", {
    shared: {
      status: shared.status,
      totalCount: dShared.totalCount,
      rows: dShared.documents.length,
      psqlPublicSet: psqlPublicIds.length,
      setDifference: 0,
    },
    unshared: {
      status: unshared.status,
      totalCount: dUnshared.totalCount,
      rows: dUnshared.documents.length,
      publicRowsLeaked: publicLeak,
    },
  });
}, 120_000);

// ── AC-3 — search chips: hybrid answer equals the direct call ────────────

test("LIB10-004/search chips — hybrid answer equals the direct call and every row satisfies the chips", async () => {
  // case 1: the three-chip search.
  const threeApp = await driveTrpcSearch({
    query: SEARCH_QUERY,
    limit: 20,
    filters: THREE_CHIPS,
  });
  expect(threeApp.status).toBe(200);
  const threeData = threeApp.body.result?.data;
  expect(threeData).toBeDefined();
  const threeDirect = await directHybridSearch(SEARCH_QUERY, THREE_CHIPS);

  const threeAppIds = threeData.results.map((row) => row.id);
  const threeDirectIds = threeDirect.results.map(
    (row) => row.documentId ?? row._id,
  );
  expect(threeData.results).toHaveLength(20);
  expect(threeData.totalResults).toBe(20);
  expect(threeDirect.results).toHaveLength(20);
  // ids AND order equal the direct call — no re-rank, no merge.
  expect(JSON.stringify(threeAppIds)).toBe(JSON.stringify(threeDirectIds));
  expect(threeData.totalResults).toBe(threeDirect.totalResults);
  expect(threeData.searchMethod).toBe("hybrid");
  expect(threeData.searchMethod).toBe(threeDirect.searchMethod);
  // Facets ride the same answer, equal to the direct call's.
  expect(threeData.facets).toEqual(threeDirect.facets);
  expect(threeData.facets.category).toHaveLength(19);
  // Zero predicate violations: every returned id satisfies all three chips
  // in Postgres.
  const threeTruth = psqlPredicatesFor(threeAppIds);
  expect(threeTruth.size).toBe(20);
  for (const row of threeData.results) {
    const truth = threeTruth.get(row.id);
    expect(truth).toBeDefined();
    expect(truth.category).toBe("research");
    expect(truth.researchType).toBe("deep");
    expect(truth.status).toBe("published");
  }

  // case 2: the four-chip search (isPublic:true added).
  const fourApp = await driveTrpcSearch({
    query: SEARCH_QUERY,
    limit: 20,
    filters: FOUR_CHIPS,
  });
  expect(fourApp.status).toBe(200);
  const fourData = fourApp.body.result.data;
  const fourDirect = await directHybridSearch(SEARCH_QUERY, FOUR_CHIPS);

  const fourAppIds = fourData.results.map((row) => row.id);
  const fourDirectIds = fourDirect.results.map(
    (row) => row.documentId ?? row._id,
  );
  expect(fourData.results).toHaveLength(7);
  expect(fourData.totalResults).toBe(7);
  // The id set equals the Postgres four-predicate set.
  const psqlFour = psqlIds(
    "category = 'research' AND research_type = 'deep' AND status = 'published' AND is_public",
  );
  expect(psqlFour).toHaveLength(7);
  expect([...fourAppIds].sort()).toEqual([...psqlFour].sort());
  // Equal to the direct call in ids, order, totalResults and facets.
  expect(JSON.stringify(fourAppIds)).toBe(JSON.stringify(fourDirectIds));
  expect(fourData.totalResults).toBe(fourDirect.totalResults);
  expect(fourData.facets).toEqual(fourDirect.facets);
  for (const row of fourData.results) {
    expect(row.isPublic).toBe(true);
  }

  writeEvidence("ac3-search-chips.json", {
    threeChips: {
      appRows: threeData.results.length,
      directRows: threeDirect.results.length,
      totalResults: threeData.totalResults,
      idOrderMismatch: false,
      facetsEqual: true,
      facetCategories: threeData.facets.category.length,
      predicateViolations: 0,
    },
    fourChips: {
      appRows: fourData.results.length,
      directRows: fourDirect.results.length,
      totalResults: fourData.totalResults,
      psqlFourPredicateSet: psqlFour.length,
      idOrderMismatch: false,
      facetsEqual: true,
    },
  });
}, 180_000);

// ── AC-4 — recorded arguments: verbatim, omitted when empty ──────────────

test("LIB10-004/recorded arguments — filters forwarded verbatim, omitted when empty", async () => {
  // case 1: the three no-chip calls and their recorded arguments.
  const markSearch = tapCalls.length;
  const noChipSearch = await driveTrpcSearch({
    query: SEARCH_QUERY,
    limit: 20,
  });
  expect(noChipSearch.status).toBe(200);
  const searchCalls = tapCalls.slice(markSearch);
  expect(searchCalls).toHaveLength(1);
  expect(searchCalls[0].name).toBe("hybrid_search");
  expect(Object.keys(searchCalls[0].arguments).sort()).toEqual([
    "limit",
    "query",
    "scope",
  ]);
  expect(searchCalls[0].arguments.scope).toBe("documents");
  expect(Object.hasOwn(searchCalls[0].arguments, "filters")).toBe(false);

  const markLists = tapCalls.length;
  const listPlain = await driveTrpcList({ limit: 50 });
  expect(listPlain.status).toBe(200);
  const listEmptyFilters = await driveTrpcList({ limit: 50, filters: {} });
  expect(listEmptyFilters.status).toBe(200);
  // The tap forwarded to the REAL origin: real totalCount 200 came back.
  expect(listPlain.body.result.data.totalCount).toBe(200);
  expect(listEmptyFilters.body.result.data.totalCount).toBe(200);
  const listCalls = tapCalls.slice(markLists);
  expect(listCalls).toHaveLength(2);
  for (const call of listCalls) {
    expect(call.name).toBe("list_documents");
    expect(Object.keys(call.arguments).sort()).toEqual(["limit"]);
    expect(call.arguments.limit).toBe(50);
    expect(Object.hasOwn(call.arguments, "filters")).toBe(false);
  }

  // case 2: the filtered calls carry exactly the filters object sent, one
  // tools/call per procedure call (no second hop for facets).
  const markFiltered = tapCalls.length;
  const filteredList = await driveTrpcList({ limit: 50, filters: THREE_CHIPS });
  expect(filterListOk(filteredList)).toBe(true);
  const filteredSearch = await driveTrpcSearch({
    query: SEARCH_QUERY,
    limit: 20,
    filters: FOUR_CHIPS,
  });
  expect(filteredSearch.status).toBe(200);
  const filteredCalls = tapCalls.slice(markFiltered);
  expect(filteredCalls).toHaveLength(2);
  expect(filteredCalls[0].name).toBe("list_documents");
  expect(filteredCalls[0].arguments.filters).toEqual({
    category: "research",
    researchType: "deep",
    status: "published",
  });
  expect(filteredCalls[1].name).toBe("hybrid_search");
  expect(filteredCalls[1].arguments.filters).toEqual({
    category: "research",
    researchType: "deep",
    status: "published",
    isPublic: true,
  });

  writeEvidence("ac4-recorded-arguments.json", {
    noChipSearchKeys: Object.keys(searchCalls[0].arguments).sort(),
    noChipListKeys: Object.keys(listCalls[0].arguments).sort(),
    emptyFilterListKeys: Object.keys(listCalls[1].arguments).sort(),
    filteredListFilters: filteredCalls[0].arguments.filters,
    filteredSearchFilters: filteredCalls[1].arguments.filters,
    toolsCallPerProcedureCall: 1,
    tapForwardedRealOrigin: {
      listPlainTotalCount: listPlain.body.result.data.totalCount,
      listEmptyFiltersTotalCount: listEmptyFilters.body.result.data.totalCount,
    },
  });
}, 120_000);

function filterListOk(outcome) {
  return outcome.status === 200;
}

// ── AC-5 — zod before the hop: BAD_REQUEST, zero /mcp POSTs ──────────────

test("LIB10-004/zod before the hop — unknown or mistyped filters are BAD_REQUEST with zero /mcp POSTs", async () => {
  // Calibrate through the app path itself: the accepted list call proves the
  // counter is live (adds >= 2 POSTs) before any rejection is trusted.
  const beforeCalibration = mcpPostCount();
  const calibration = await driveTrpcList({ limit: 50 });
  const calibrationDelta = mcpPostCount() - beforeCalibration;
  expect(calibration.status).toBe(200);
  expect(calibrationDelta).toBeGreaterThanOrEqual(2);

  const rejected = [
    ["documents.list", { limit: 50, filters: { tag: "x" } }],
    [
      "documents.search",
      { query: SEARCH_QUERY, limit: 20, filters: { tag: "x" } },
    ],
    ["documents.list", { limit: 50, filters: { isPublic: "true" } }],
    [
      "documents.search",
      { query: SEARCH_QUERY, limit: 20, filters: { isPublic: "true" } },
    ],
  ];
  const outcomes = [];
  for (const [procedure, input] of rejected) {
    const before = mcpPostCount();
    const res = await driveTrpc(procedure, input, sessionCookieHeader);
    const raw = await res.text();
    const delta = mcpPostCount() - before;
    expect(res.status).toBe(400);
    const parsed = JSON.parse(raw);
    expect(parsed.error?.data?.code).toBe("BAD_REQUEST");
    expect(delta).toBe(0);
    outcomes.push({
      procedure,
      input,
      status: res.status,
      code: parsed.error?.data?.code,
      mcpPostDelta: delta,
    });
  }
  // The calibration call also answered the real device count — asserted after
  // the reject legs so this test's RED failure names the rejected-calls
  // behavior itself (a 200 on a rejected call), not a missing totalCount.
  expect(calibration.body.result.data.totalCount).toBe(200);

  writeEvidence("ac5-zod-before-hop.json", {
    calibration: { status: calibration.status, mcpPostDelta: calibrationDelta },
    rejected: outcomes,
  });
}, 120_000);

// ── AC-6 — fail-closed parsing: malformed answers are BAD_GATEWAY ────────

test("LIB10-004/fail-closed parsing — malformed totalCount, facets or rows are BAD_GATEWAY", async () => {
  const legs = [
    ["list-no-totalcount", "documents.list", { limit: 50 }],
    ["list-facets-string", "documents.list", { limit: 50 }],
    ["search-halfrow", "documents.search", { query: SEARCH_QUERY, limit: 20 }],
    [
      "search-no-facets",
      "documents.search",
      { query: SEARCH_QUERY, limit: 20 },
    ],
  ];
  const outcomes = [];
  for (const [mode, procedure, input] of legs) {
    responderMode = mode;
    setOriginBaseUrl(`http://127.0.0.1:${responderPort}`);
    let status;
    let raw;
    try {
      const res = await driveTrpc(procedure, input, sessionCookieHeader);
      status = res.status;
      raw = await res.text();
    } finally {
      // Restored in finally, per leg — the responder answers nothing else.
      setOriginBaseUrl(appOriginBaseUrl());
    }
    const body = JSON.parse(raw);
    expect(status).toBe(502);
    expect(body.error?.data?.code).toBe("BAD_GATEWAY");
    expect(body.error?.message).toBe(
      "The device sent a response we could not read",
    );
    // No totalCount, rows, or facets reach the client — no empty-200 masquerade.
    expect(body.result).toBeUndefined();
    expect(raw).not.toContain('"totalCount"');
    expect(raw).not.toContain('"facets"');
    expect(raw).not.toContain('"documents"');
    expect(raw).not.toContain('"results"');
    outcomes.push({ mode, procedure, status, code: body.error?.data?.code });
  }

  // Restore: the repointing left no residue — the real origin still answers
  // with the real totalCount.
  const restored = await driveTrpcList({ limit: 50 });
  expect(restored.status).toBe(200);
  expect(restored.body.result.data.totalCount).toBe(200);

  writeEvidence("ac6-fail-closed.json", {
    legs: outcomes,
    restored: {
      status: restored.status,
      totalCount: restored.body.result.data.totalCount,
    },
  });
}, 120_000);
