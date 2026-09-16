// LIB09-003 — the BFF search lane (bff-009): documents.search over the real
// device hybrid_search, proven end to end on a private real stack.
//
// bff-005's boot shape, re-provisioned run-scoped (T-LIB-018):
//  - a fleet preflight: GET http://127.0.0.1:4545/v1/models must list an
//    embed model — query-time embedding is fleet-only, so a fleet-down lane
//    fails closed at boot naming the remedy (`fleet-start`), never mid-parity;
//  - a run-scoped PRIVATE Postgres 18 cluster (never the shared :5432
//    holocron_nonprod — the e2e seed collision rule) seeded by the REAL
//    `holo seed:e2e --reset --search-corpus --json` entrypoint (LIB09-002's
//    mode; the self-report is gated on documents=200, document_assets=6, and
//    zero null embeddings);
//  - the REAL Hono origin behind the REAL wire-capture fixture — the only
//    honest /mcp channel (the origin request log records article|asset kinds
//    only, origin-request-log.ts:72; SHELL07-008 precedent);
//  - wrangler's local platform (getPlatformProxy → workerd + real sqlite D1)
//    with the BetterAuth migrations, operator signed in through the REAL
//    mounted /api/auth routes;
//  - the REAL mounted /api/trpc/[trpc] route handler driven over real HTTP.
//
// The parity leg's direct side goes through mcpCallTool
// (packages/web/scripts/lib/platform-mcp-call.mjs) in throwing mode — its
// default die() is process.exit, fatal inside a test process — with
// byte-identical arguments built from the SAME literal object that drives
// the app path ({query, limit, scope:'documents'}; the fragment query
// carries filters:{category:'research'} on BOTH sides, proving verbatim
// filter passthrough with zero Worker-side interpretation).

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
const OPERATOR_PASSWORD = "bff-009-operator-password-3f97";
const LANE_WEB_KEY = "bff-009-lane-web-key-not-a-product-secret";
const LANE_VARS_TEMPLATE = {
  BETTER_AUTH_SECRET: "bff-009-lane-secret-not-a-product-secret",
  BETTER_AUTH_URL: "https://docs.holocrnlib.com",
  AUTH_ALLOW_BOOTSTRAP: "1",
  HOLO_KEY_WEB: LANE_WEB_KEY,
};
const FLEET_MODELS_URL = "http://127.0.0.1:4545/v1/models";
const EXPECTED_SEED = { documents: 200, document_assets: 6 };
const DEVICE_BUDGET_FLOOR_MS = 9_000; // the 10s DEVICE_TIMEOUT_MS budget
const FRAGMENT_TITLE = "Edge Inference Cost Curves";

// The five fixed T-LIB-018 parity queries (AC-1). ONE literal object per
// query drives BOTH the app path and the direct tools/call — byte-identical
// arguments by construction.
const PARITY_CASES = [
  {
    label: "fragment-gate-query+filters",
    query: "cost per token across providers",
    filters: { category: "research" },
  },
  {
    label: "eleven-word-exact-phrase",
    query: "Batch size above 32 stops improving throughput on the smaller node",
  },
  { label: "no-match", query: "quarterly amphibian logistics" },
  { label: "single-character", query: "q" },
  { label: "hostile-quote-colon-asterisk", query: 'batch "throughput":*' },
];

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");

// The device stack needs Postgres 18 (the platform's pgvector migration is
// built against it). Same convention as bff-003 / bff-005.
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
let deadPort;
let blackholeServer;
let blackholePort;
let responderServer;
let responderPort;
// The loopback MCP responder's current answer shape ('halfrow' | 'iserror').
let responderMode = "halfrow";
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
  const dir = process.env.LIB09_003_EVIDENCE_DIR;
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
 * Entries on the /mcp channel. The WRITE-PROHIBITED fixture's head parser
 * mislabels entries once a connection is reused: it scans for the next
 * \r\n\r\n, so the segment it treats as a "head" can be the previous
 * request's JSON body fused onto the true request line — the recorded
 * `method` becomes `{"jsonrpc":…}POST`, and a body containing spaces
 * truncates at the first space (a tools/call entry can even record a query
 * word like "per" as its `path`). Channel membership is therefore matched
 * STRUCTURALLY — path /mcp OR a JSON-body-prefixed method — never by an
 * exact method string.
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
 * The honest /mcp POST count: initialize + notifications + tools/call. A
 * GET probe is a header-only request, so every GET — clean or fused onto a
 * preceding body — lands in an entry whose method ends with "GET", and
 * every POST lands in one that does not; counting non-GET channel entries
 * recovers the exact POST total under the mislabeling above. (Each request
 * contributes exactly one entry at its own head terminator, which always
 * precedes its response, so a completed round trip is never undercounted.)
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

function healthyOriginBaseUrl() {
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

/** The direct hybrid_search tools/call — byte-identical args per case. */
function deviceArgsFor(testCase) {
  return {
    query: testCase.query,
    limit: 20,
    scope: "documents",
    ...(testCase.filters ? { filters: testCase.filters } : {}),
  };
}

function appBodyFor(testCase) {
  return {
    query: testCase.query,
    limit: 20,
    ...(testCase.filters ? { filters: testCase.filters } : {}),
  };
}

async function directHybridSearch(testCase) {
  const { text } = await mcpCallTool({
    originUrl: healthyOriginBaseUrl(),
    mcpKey: LANE_WEB_KEY,
    name: "hybrid_search",
    args: deviceArgsFor(testCase),
    throwOnError: true,
  });
  return JSON.parse(text);
}

// ── lane boot ────────────────────────────────────────────────────────────

beforeAll(async () => {
  laneDir = mkdtempSync(path.join(tmpdir(), "bff009-lane-"));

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

  // 0b. The failure transports, provisioned before anything can point at them.
  deadPort = allocatePort(); // bound then released — connect refused for real
  blackholeServer = net.createServer((socket) => {
    // Accept and never write a byte (the local hanging-tunnel equivalent).
    socket.on("error", () => {});
    socket.on("data", () => {});
  });
  blackholePort = await new Promise((resolve) => {
    blackholeServer.listen(0, "127.0.0.1", () =>
      resolve(blackholeServer.address().port),
    );
  });
  // The lane-local loopback MCP responder (AC-4): a real node http server
  // answering the Streamable HTTP JSON-RPC envelope (initialize then
  // tools/call) with a degraded answer — a half-row, or an isError
  // ROLE_UNAVAILABLE — so the BFF parse path is exercised against a real
  // transport carrying a malformed device answer.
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
              serverInfo: { name: "bff009-loopback-responder", version: "0" },
            },
          }),
        );
        return;
      }
      if (message.method === "tools/call") {
        if (responderMode === "iserror") {
          response.writeHead(200, headers);
          response.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: message.id,
              result: {
                isError: true,
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({
                      code: "ROLE_UNAVAILABLE",
                      message:
                        "ROLE_UNAVAILABLE: embed role unavailable — run fleet-start",
                    }),
                  },
                ],
              },
            }),
          );
          return;
        }
        // halfrow — a row missing updatedAt (a required DocumentRow field).
        response.writeHead(200, headers);
        response.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: message.id,
            result: {
              isError: false,
              structuredContent: {
                results: [
                  {
                    _id: "responder-doc-1",
                    documentId: "responder-doc-1",
                    title: "Responder Half Row",
                    content: "the best passage text",
                    score: 0.42,
                    category: "research",
                    status: "ready",
                    isPublic: false,
                    // updatedAt deliberately omitted — the half-row leg.
                  },
                ],
                totalResults: 1,
                searchMethod: "hybrid",
              },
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

  // 1. Private Postgres cluster (NEVER the shared :5432 nonprod DB).
  const pgPort = allocatePort();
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
  // override on the origin: the corpus seed REFUSES holocron_nonprod
  // (corpus runs are strictly private-cluster holocron_test*), while the
  // hybrid_search executor refuses any name but holocron_nonprod unless
  // HOLO_DANGEROUS_ALLOW_PROD_DB=1 is set — the platform's own escape hatch
  // for pointing the tool at a database that is not the shared nonprod one.
  // A run-scoped private cluster on a random port is exactly that case.
  const LANE_DB_NAME = "holocron_test_s09_lib09_003";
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

  // 2. Real seed entrypoint against the private cluster — LIB09-002's
  //    --search-corpus mode (200 documents, real fleet embeddings).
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

  // 5. Real workerd-local D1 + real BetterAuth (bff-005 shape).
  proxy = await getPlatformProxy({
    configPath: path.join(webRoot, "wrangler.jsonc"),
    persist: { path: path.join(laneDir, "state") },
  });
  const LANE_VARS = {
    ...LANE_VARS_TEMPLATE,
    ORIGIN_BASE_URL: healthyOriginBaseUrl(),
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
    name: "bff009-workerd-platform",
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
      name: "BFF-009 Operator",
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
    deadPort,
    blackholePort,
    responderPort,
    signedInAs: OPERATOR_EMAIL,
    cookieMinted: sessionCookieHeader.split("=")[0],
  });
}, 900_000);

afterAll(async () => {
  if (laneServer) laneServer.stop(true);
  if (proxy) await proxy.dispose();
  killChildren();
  if (blackholeServer) blackholeServer.close();
  if (responderServer) responderServer.close();
  if (laneDir && process.env.LIB09_003_KEEP_LANE_DIR !== "1") {
    rmSync(laneDir, { recursive: true, force: true });
  }
});

// ── AC-1 — T-LIB-018 five-query parity ───────────────────────────────────

test("LIB09-003/five-query parity — documents.search ids+order equal direct hybrid_search", async () => {
  const perQuery = [];
  let mismatches = 0;

  for (const testCase of PARITY_CASES) {
    // Direct tools/call with byte-identical arguments first (its throwing
    // mode surfaces the device's own error text), then the app path over
    // the real mounted /api/trpc — back to back, same arguments.
    const direct = await directHybridSearch(testCase);

    const appResponse = await driveTrpc(
      "documents.search",
      appBodyFor(testCase),
      sessionCookieHeader,
    );
    const appBody = await appResponse.json();
    if (appResponse.status !== 200) {
      // Diagnosis aid: the classified error body, never swallowed.
      console.error(
        `[bff-009] ${testCase.label} -> ${appResponse.status}: ` +
          JSON.stringify(appBody).slice(0, 800),
      );
    }
    expect(appResponse.status).toBe(200);
    const appData = appBody.result?.data;
    expect(appData).toBeDefined();

    const appIds = appData.results.map((row) => row.id);
    const directIds = direct.results.map((row) => row.documentId ?? row._id);

    const idOrderMismatch =
      JSON.stringify(appIds) !== JSON.stringify(directIds);
    const totalResultsMismatch = appData.totalResults !== direct.totalResults;
    const searchMethodMismatch =
      appData.searchMethod !== direct.searchMethod ||
      appData.searchMethod !== "hybrid";
    if (idOrderMismatch || totalResultsMismatch || searchMethodMismatch) {
      mismatches += 1;
    }

    // Row-by-row field parity on the shared positions (category proves the
    // verbatim filter passthrough left no Worker-side residue).
    const appCategories = appData.results.map((row) => row.category);
    const directCategories = direct.results.map((row) => row.category);

    perQuery.push({
      label: testCase.label,
      query: testCase.query,
      appIds,
      directIds,
      idOrderMismatch,
      appTotalResults: appData.totalResults,
      directTotalResults: direct.totalResults,
      totalResultsMismatch,
      searchMethod: appData.searchMethod,
      searchMethodMismatch,
      appCategories,
      directCategories,
    });
  }

  // The evidence block the gate reads: five compared, zero mismatches.
  // (Written again at the end of this test with the empty-shape leg folded
  // in — every assertion below must hold for the gate to read it anyway.)
  expect(perQuery).toHaveLength(5);
  expect(mismatches).toBe(0);

  // The fragment gate query: the 'Edge Inference Cost Curves' document is in
  // the results on BOTH paths, and every row is category 'research' on both
  // (verbatim filter passthrough — set equality with the direct call).
  const fragmentCase = PARITY_CASES[0];
  const fragmentApp = await driveTrpc(
    "documents.search",
    appBodyFor(fragmentCase),
    sessionCookieHeader,
  );
  const fragmentAppBody = await fragmentApp.json();
  const fragmentDirect = await directHybridSearch(fragmentCase);
  const appTitles = fragmentAppBody.result.data.results.map((r) => r.title);
  const directTitles = fragmentDirect.results.map((r) => r.title);
  expect(appTitles).toContain(FRAGMENT_TITLE);
  expect(directTitles).toContain(FRAGMENT_TITLE);
  for (const row of fragmentAppBody.result.data.results) {
    expect(row.category).toBe("research");
  }
  for (const row of fragmentDirect.results) {
    expect(row.category).toBe("research");
  }
  const appIdSet = fragmentAppBody.result.data.results.map((r) => r.id).sort();
  const directIdSet = fragmentDirect.results
    .map((r) => r.documentId ?? r._id)
    .sort();
  expect(appIdSet).toEqual(directIdSet);

  // The eleven-word exact phrase is non-empty on both paths (the empty
  // results signature is the masquerade this lane exists to break).
  const phraseCase = PARITY_CASES[1];
  const phraseApp = await driveTrpc(
    "documents.search",
    appBodyFor(phraseCase),
    sessionCookieHeader,
  );
  const phraseAppBody = await phraseApp.json();
  const phraseDirect = await directHybridSearch(phraseCase);
  expect(phraseAppBody.result.data.results.length).toBeGreaterThan(0);
  expect(phraseDirect.results.length).toBeGreaterThan(0);

  // The nominal no-match query. The task text expected {results:[], 0}
  // here — but that premise is FALSE about the real corpus this lane seeds:
  // websearch_to_tsquery ANDs the terms and 'amphibian'/'logistics' appear
  // nowhere in the corpus, so the lexical arm matches nothing, while the
  // vector arm ranks unconditional nearest neighbours with no score floor
  // (rrf.ts vec CTE) — the device's honest answer is a full, limit-capped
  // page. The BFF must forward it verbatim (filtering to force emptiness
  // would be exactly the forbidden re-rank/filter tier), so this lane pins
  // what is TRUE and contractual: the query completes cleanly (200, no
  // throw — the direct leg runs in throwing mode) on BOTH sides, and the
  // app answer is EXACTLY the direct answer for this query too. The finding
  // is recorded in the evidence, not filtered out of existence.
  const noMatch = perQuery.find((q) => q.label === "no-match");
  expect(noMatch.idOrderMismatch).toBe(false);
  expect(noMatch.totalResultsMismatch).toBe(false);
  expect(JSON.stringify(noMatch.appIds)).toBe(
    JSON.stringify(noMatch.directIds),
  );

  // The AC's empty-passthrough clause, discharged structurally against the
  // REAL device: the device's category filter is a SQL equality in the
  // final SELECT (rrf.ts:364), so the no-match query under a category NO
  // document carries is a genuinely empty device answer through the real
  // pipeline — it must cross the seam as {results:[], totalResults:0}
  // cleanly on both sides, no throw, no masquerade. This is the verbatim
  // filter mechanism doing the work, never BFF-side row filtering.
  const structuralEmptyCase = {
    label: "no-match-structural-empty",
    query: "quarterly amphibian logistics",
    filters: { category: "category-no-document-carries" },
  };
  const emptyDirect = await directHybridSearch(structuralEmptyCase);
  expect(emptyDirect.results).toEqual([]);
  expect(emptyDirect.totalResults).toBe(0);
  const emptyApp = await driveTrpc(
    "documents.search",
    appBodyFor(structuralEmptyCase),
    sessionCookieHeader,
  );
  const emptyAppBody = await emptyApp.json();
  expect(emptyApp.status).toBe(200);
  expect(emptyAppBody.result.data.results).toEqual([]);
  expect(emptyAppBody.result.data.totalResults).toBe(0);
  expect(emptyAppBody.result.data.searchMethod).toBe("hybrid");

  // The evidence block the gate reads: five compared, zero mismatches, the
  // no-match finding, and the structural empty-shape leg.
  writeEvidence("ac1-five-query-parity.json", {
    queries: PARITY_CASES.length,
    mismatches,
    perQuery,
    noMatchFinding:
      "task text expected {results:[], totalResults:0} for 'quarterly amphibian logistics', but that premise is false about the corpus this lane seeds: websearch_to_tsquery ANDs the terms and 'amphibian'/'logistics' appear nowhere in the corpus ('quarterly' alone appears 22x), so the lexical arm matches nothing — while the vector arm ranks unconditional nearest neighbours with no score floor (rrf.ts vec CTE), so RRF fuses to a full limit-capped page. The real device returns that page on BOTH paths, identical (see the no-match perQuery entry); the BFF forwards it verbatim per the never-filter tier. The AC's empty-passthrough clause is discharged structurally: the same query under a category no document carries is a REAL empty device answer (SQL equality, rrf.ts:364) and crossed the seam as {results:[], totalResults:0} on both sides.",
    structuralEmptyPassthrough: {
      query: structuralEmptyCase.query,
      filters: structuralEmptyCase.filters,
      direct: {
        rows: emptyDirect.results.length,
        totalResults: emptyDirect.totalResults,
      },
      app: {
        status: emptyApp.status,
        rows: emptyAppBody.result.data.results.length,
        totalResults: emptyAppBody.result.data.totalResults,
      },
    },
  });
}, 180_000);

// ── AC-2 — wire capture: one tools/call per search, zero on Zod reject ───

test("LIB09-003/wire capture — one handshake per accepted search, zero /mcp on Zod rejection", async () => {
  // Warmup: one accepted app search first, so any lazy module init inside
  // the Worker happens OUTSIDE the counted window.
  const warmup = await driveTrpc(
    "documents.search",
    { query: "cost per token across providers", limit: 20 },
    sessionCookieHeader,
  );
  const warmupBody = await warmup.json();
  expect(warmup.status).toBe(200);
  expect(warmupBody.result?.data).toBeDefined();

  // Calibrate through the app path itself (the direct script leg POSTs a
  // different count by design — it skips the initialized notification, so
  // cross-client equality would be a false oracle): c is the SDK client's
  // real handshake POST count — initialize + initialized + tools/call —
  // bounded to catch a retry storm, floored to catch a skipped handshake.
  const beforeCalibration = mcpPostCount();
  const calibrationResponse = await driveTrpc(
    "documents.search",
    { query: "cost per token across providers", limit: 20 },
    sessionCookieHeader,
  );
  await calibrationResponse.json();
  const calibration = mcpPostCount() - beforeCalibration;
  expect(calibration).toBeGreaterThanOrEqual(2);
  expect(calibration).toBeLessThanOrEqual(4);

  // One accepted documents.search: the delta is exactly c — one real
  // per-request client handshake, no double-search, no retry storm.
  const beforeAccepted = mcpPostCount();
  const accepted = await driveTrpc(
    "documents.search",
    { query: "cost per token across providers", limit: 20 },
    sessionCookieHeader,
  );
  const acceptedBody = await accepted.json();
  const acceptedDelta = mcpPostCount() - beforeAccepted;
  expect(accepted.status).toBe(200);
  expect(acceptedBody.result?.data).toBeDefined();
  expect(acceptedDelta).toBe(calibration);

  // The over-512 query: BAD_REQUEST with ZERO /mcp round trips — Zod ran
  // before any device hop.
  const beforeOver512 = mcpPostCount();
  const over512 = await driveTrpc(
    "documents.search",
    { query: "x".repeat(513), limit: 20 },
    sessionCookieHeader,
  );
  const over512Raw = await over512.text();
  const over512Delta = mcpPostCount() - beforeOver512;
  expect(over512.status).not.toBe(200);
  expect(JSON.parse(over512Raw).error?.data?.code).toBe("BAD_REQUEST");
  expect(over512Delta).toBe(0);

  // The boundary sibling: an empty-string query, same discipline.
  const beforeEmpty = mcpPostCount();
  const empty = await driveTrpc(
    "documents.search",
    { query: "", limit: 20 },
    sessionCookieHeader,
  );
  const emptyRaw = await empty.text();
  const emptyDelta = mcpPostCount() - beforeEmpty;
  expect(empty.status).not.toBe(200);
  expect(JSON.parse(emptyRaw).error?.data?.code).toBe("BAD_REQUEST");
  expect(emptyDelta).toBe(0);

  writeEvidence("ac2-wire-capture.json", {
    calibrationHandshake: calibration,
    acceptedSearch: {
      status: accepted.status,
      mcpPostDelta: acceptedDelta,
      resultRows: acceptedBody.result?.data?.results?.length,
    },
    over512: {
      status: over512.status,
      code: JSON.parse(over512Raw).error?.data?.code,
      mcpPostDelta: over512Delta,
    },
    emptyString: {
      status: empty.status,
      code: JSON.parse(emptyRaw).error?.data?.code,
      mcpPostDelta: emptyDelta,
    },
  });
}, 60_000);

// ── AC-3 — dead-origin classified rejection ──────────────────────────────

test("LIB09-003/dead origin — classified SERVICE_UNAVAILABLE/TIMEOUT, never an empty-results 200", async () => {
  // Healthy calibration first: the channel is proven live before any
  // failure leg's rejection is trusted (the anti-fake idiom).
  const healthy = await driveTrpc(
    "documents.search",
    { query: "cost per token across providers", limit: 20 },
    sessionCookieHeader,
  );
  const healthyBody = await healthy.json();
  expect(healthy.status).toBe(200);
  expect(Array.isArray(healthyBody.result?.data?.results)).toBe(true);
  expect(healthyBody.result.data.results.length).toBeGreaterThan(0);

  // Dead port (bound then released — real connect refusal).
  setOriginBaseUrl(`http://127.0.0.1:${deadPort}`);
  let deadRaw;
  let deadStatus;
  try {
    const deadResponse = await driveTrpc(
      "documents.search",
      { query: "cost per token across providers", limit: 20 },
      sessionCookieHeader,
    );
    deadStatus = deadResponse.status;
    deadRaw = await deadResponse.text();
  } finally {
    setOriginBaseUrl(healthyOriginBaseUrl());
  }
  const deadBody = JSON.parse(deadRaw);
  expect(deadStatus).toBe(503);
  expect(deadStatus).not.toBe(200);
  expect(deadBody.error?.data?.code).toBe("SERVICE_UNAVAILABLE");
  expect(deadBody.error?.data?.code).not.toBe("INTERNAL_SERVER_ERROR");
  expect(deadBody.error?.message).toBe("The device is not answering");
  // The forbidden masquerade (FR-BFF-08): no results payload, no result.
  expect(deadBody.result).toBeUndefined();
  expect(deadRaw).not.toContain('"results"');
  // No device internals: no URL, no errno.
  expect(deadRaw).not.toContain("127.0.0.1");
  expect(deadRaw).not.toContain("ECONNREFUSED");
  expect(deadRaw.toLowerCase()).not.toContain("connectionrefused");

  // Black hole (accepts, never answers) — the 10s budget, classified TIMEOUT.
  setOriginBaseUrl(`http://127.0.0.1:${blackholePort}`);
  let holeRaw;
  let holeElapsedMs;
  try {
    const started = Date.now();
    const holeResponse = await driveTrpc(
      "documents.search",
      { query: "cost per token across providers", limit: 20 },
      sessionCookieHeader,
    );
    holeElapsedMs = Date.now() - started;
    holeRaw = await holeResponse.text();
  } finally {
    setOriginBaseUrl(healthyOriginBaseUrl());
  }
  const holeBody = JSON.parse(holeRaw);
  expect(holeBody.error?.data?.code).toBe("TIMEOUT");
  expect(holeBody.error?.data?.code).not.toBe("INTERNAL_SERVER_ERROR");
  expect(holeElapsedMs).toBeGreaterThanOrEqual(DEVICE_BUDGET_FLOOR_MS);
  expect(holeBody.result).toBeUndefined();
  expect(holeRaw).not.toContain('"results"');

  writeEvidence("ac3-dead-origin.json", {
    healthyCalibration: {
      status: healthy.status,
      rows: healthyBody.result?.data?.results?.length,
    },
    deadPort: {
      url: `http://127.0.0.1:${deadPort}`,
      status: deadStatus,
      code: deadBody.error?.data?.code,
      message: deadBody.error?.message,
      hasResult: deadBody.result !== undefined,
    },
    blackHole: {
      code: holeBody.error?.data?.code,
      message: holeBody.error?.message,
      elapsedMs: holeElapsedMs,
      hasResult: holeBody.result !== undefined,
    },
  });
}, 60_000);

// ── AC-4 — half-row and isError answers fail closed BAD_GATEWAY ──────────

test("LIB09-003/malformed device answers — half-row and ROLE_UNAVAILABLE fail closed BAD_GATEWAY", async () => {
  // Half-row: a real loopback MCP responder whose tools/call answer omits
  // updatedAt (a required DocumentRow field) — never a partial render.
  responderMode = "halfrow";
  setOriginBaseUrl(`http://127.0.0.1:${responderPort}`);
  let halfRaw;
  let halfStatus;
  try {
    const halfResponse = await driveTrpc(
      "documents.search",
      { query: "cost per token across providers", limit: 20 },
      sessionCookieHeader,
    );
    halfStatus = halfResponse.status;
    halfRaw = await halfResponse.text();
  } finally {
    setOriginBaseUrl(healthyOriginBaseUrl());
  }
  const halfBody = JSON.parse(halfRaw);
  expect(halfStatus).toBe(502);
  expect(halfStatus).not.toBe(200);
  expect(halfBody.error?.data?.code).toBe("BAD_GATEWAY");
  expect(halfBody.error?.message).toBe(
    "The device sent a response we could not read",
  );
  expect(halfBody.result).toBeUndefined();
  expect(halfRaw).not.toContain('"results"');
  // The device's internal error text never crosses the seam.
  expect(halfRaw).not.toContain("ROLE_UNAVAILABLE");

  // isError:true carrying the device's ROLE_UNAVAILABLE text (the
  // fleet-down shape) — the same classified BAD_GATEWAY calm literal.
  responderMode = "iserror";
  setOriginBaseUrl(`http://127.0.0.1:${responderPort}`);
  let errorRaw;
  try {
    const errorResponse = await driveTrpc(
      "documents.search",
      { query: "cost per token across providers", limit: 20 },
      sessionCookieHeader,
    );
    errorRaw = await errorResponse.text();
  } finally {
    setOriginBaseUrl(healthyOriginBaseUrl());
  }
  const errorBody = JSON.parse(errorRaw);
  expect(errorBody.error?.data?.code).toBe("BAD_GATEWAY");
  expect(errorBody.error?.message).toBe(
    "The device sent a response we could not read",
  );
  expect(errorBody.result).toBeUndefined();
  expect(errorRaw).not.toContain("ROLE_UNAVAILABLE");

  // Restore: the repointing left no residue — the healthy origin still
  // answers with real rows.
  const restored = await driveTrpc(
    "documents.search",
    { query: "cost per token across providers", limit: 20 },
    sessionCookieHeader,
  );
  const restoredBody = await restored.json();
  expect(restored.status).toBe(200);
  expect(restoredBody.result?.data?.results?.length).toBeGreaterThan(0);

  writeEvidence("ac4-fail-closed.json", {
    halfRow: {
      status: halfStatus,
      code: halfBody.error?.data?.code,
      message: halfBody.error?.message,
      roleUnavailableLeaked: halfRaw.includes("ROLE_UNAVAILABLE"),
      hasResult: halfBody.result !== undefined,
    },
    isError: {
      code: errorBody.error?.data?.code,
      message: errorBody.error?.message,
      roleUnavailableLeaked: errorRaw.includes("ROLE_UNAVAILABLE"),
      hasResult: errorBody.result !== undefined,
    },
    restoredHealthy: {
      status: restored.status,
      rows: restoredBody.result?.data?.results?.length,
    },
  });
}, 60_000);
