// LIB11-001 — BFF documents.byId lane (bff-011): the operator's reading
// column asks the real device for one document through LIB11-007's single
// callDeviceTool hop, answers exactly what the device stores, maps ONLY the
// device's exact bare null to NOT_FOUND, keeps the sprint-08 taxonomy for
// every device failure (never NOT_FOUND, never UNAUTHORIZED), and stamps
// Cache-Control: private, no-store on every /api/trpc response.
//
// bff-003's boot shape (the private-stack precedent), re-provisioned
// run-scoped with the observation channel mcp-011 + bff-010 established:
//  - a run-scoped PRIVATE Postgres 18 cluster (database holocron_nonprod —
//    never the shared :5432 instance) seeded by the REAL
//    `holo seed:e2e --reset --json` entrypoint (self-reports documents: 19,
//    document_assets: 6 — the lane fails closed in beforeAll otherwise);
//  - the REAL Hono origin (packages/platform/src/index.ts) under the lane
//    web key, behind the REAL wire-capture fixture AND a lane-local
//    body-recording pass-through tap — BFF → tap → wire capture → origin
//    (bff-010:547-600). The tap forwards every request and every streamed
//    response byte unchanged, answers nothing itself, and records each
//    tools/call's name and arguments (the wire capture records request
//    LINES only, never bodies — that is why this tap exists);
//  - wrangler's local platform (getPlatformProxy → workerd + real sqlite
//    D1) with the BetterAuth migrations, the operator signed in through the
//    REAL mounted /api/auth routes;
//  - the REAL mounted /api/trpc/[trpc] route handler driven over real HTTP.
//
// Failure legs: AC-5 repoints ORIGIN_BASE_URL per leg at (a) a loopback port
// the lane bound and released, (b) a lane-local black-hole listener that
// accepts and never answers, and (c) swaps the Worker's HOLO_KEY_WEB to a
// key the real origin does not hold (bff-005's setOriginBaseUrl precedent),
// restoring in finally each time. AC-6 repoints ORIGIN_BASE_URL, for the
// five fail-closed legs ONLY, at a lane-local malformed-answer MCP responder
// (bff-010:404-545 precedent) — the real device cannot be made to emit those
// shapes without editing platform code. Every success, not-found and refusal
// leg in this lane runs against the REAL device.

import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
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

const OPERATOR_EMAIL = "operator@holocron.local";
// Run-scoped lane fixtures — the .dev.vars equivalent (never product secrets,
// never asserted against a real identity).
const OPERATOR_PASSWORD = "bff-011-operator-password-1f37";
const LANE_WEB_KEY = "bff-011-lane-web-key-not-a-product-secret";
// The bearer the real origin does NOT hold (AC-5's unknown-key leg).
const UNKNOWN_WEB_KEY = "bff-011-unknown-key-not-a-product-secret";
const LANE_VARS_TEMPLATE = {
  BETTER_AUTH_SECRET: "bff-011-lane-secret-not-a-product-secret",
  BETTER_AUTH_URL: "https://docs.holocrnlib.com",
  AUTH_ALLOW_BOOTSTRAP: "1",
  HOLO_KEY_WEB: LANE_WEB_KEY,
};
// The deterministic seed ids (seed-e2e.ts docId()/e2eUuid() derivation).
const DOC18_ID = "00000000-0000-4000-8000-b00000000012";
const DOC12_ID = "00000000-0000-4000-8000-b0000000000c";
const CONVERSATION_ID = "00000000-0000-4000-8000-0000000000e1";
const ABSENT_DOCUMENT_ID = "00000000-0000-4000-8000-b000000000ff";
const DOC_TITLE = "Edge Inference Cost Curves";
// Seed content fragments that must never ride a refusal body (AC-2).
const SEED_CONTENT_FRAGMENTS = [
  "Edge Inference Cost Curves",
  "E2E Markdown Reading Fixture",
  "Native document fidelity",
];
const EXPECTED_SEED = { documents: 19, document_assets: 6 };
// The 13 documented keys of the byId answer (04-api-design.md; LIB11-001).
const EXPECTED_BYID_KEYS = [
  "id",
  "title",
  "content",
  "category",
  "researchType",
  "status",
  "isPublic",
  "shareToken",
  "shareUrl",
  "date",
  "publishedAt",
  "createdAt",
  "updatedAt",
].sort();
const LANE_DB_NAME = "holocron_nonprod";

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const EVIDENCE_DIR =
  process.env.LIB11_001_EVIDENCE_DIR ??
  path.join(repoRoot, ".tmp", "LIB11-001", "cycle-1");

// The device stack needs Postgres 18 (the platform's pgvector migration is
// built against it). Same convention as bff-003 / bff-005 / bff-010 / mcp-011.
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
const DEVICE_BUDGET_FLOOR_MS = 9_000;
const DEVICE_BUDGET_CEILING_MS = 12_000;

let laneDir;
let proxy;
let laneServer;
let sessionCookieHeader;
let laneBaseUrl;
let wireLogPath;
let originHealthUrl;
let wirePort;
let originPort;
let tapPort;
let tapServer;
let responderServer;
let responderPort;
let deadPort;
let blackholePort;
let blackholeServer;
let pgPort;
// The malformed responder's current answer mode: 'no-content' | 'id-mismatch'
// | 'no-shareurl' | 'text-only' | 'double-null'.
let responderMode = "no-content";
// The REAL document 18 record read through the real device (BFF shape,
// 13 keys) — the responder derives every malformed answer from it.
let doc18FromDevice = null;
// tools/call records from the observation tap, in order: { name, arguments }.
const tapCalls = [];
// tools/call counts seen by the malformed responder, per mode.
const responderToolCalls = {};
const children = [];

// ── small helpers ────────────────────────────────────────────────────────

function allocatePort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  const port = server.address().port;
  server.close();
  return port;
}

function spawnDetached(name, command, args, env, logName) {
  const logPath = path.join(laneDir, logName);
  const child = spawn(command, args, {
    cwd: repoRoot,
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
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    path.join(EVIDENCE_DIR, name),
    `${JSON.stringify(payload, null, 2)}\n`,
  );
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

async function driveTrpc(procedure, body, cookieHeader, method = "POST") {
  const headers = { "content-type": "application/json" };
  if (cookieHeader) headers.cookie = cookieHeader;
  return fetch(`${laneBaseUrl}/api/trpc/${procedure}`, {
    method,
    headers,
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}

/** Repoints the live ORIGIN_BASE_URL binding (env.server.ts reads per call). */
function setOriginBaseUrl(value) {
  if (value === null) {
    delete proxy.env.ORIGIN_BASE_URL;
  } else {
    proxy.env.ORIGIN_BASE_URL = value;
  }
}

/** Swaps a Worker env binding live and restores it with the returned reset. */
function setBinding(name, value) {
  if (value === null) {
    delete proxy.env[name];
  } else {
    proxy.env[name] = value;
  }
}

function tapOriginBaseUrl() {
  return `http://127.0.0.1:${tapPort}`;
}

// ── the wire capture's structural /mcp POST count ────────────────────────

function parsedWireEntries() {
  if (!existsSync(wireLogPath)) return [];
  return readFileSync(wireLogPath, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
}

/**
 * Entries on the /mcp channel, matched STRUCTURALLY (bff-009 finding): the
 * fixture's head parser mislabels entries once a connection is reused, so
 * channel membership is path /mcp OR a JSON-body-prefixed method.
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

/**
 * Postgres truth for one document row — the AC-1 oracle. Instants render as
 * UTC ISO strings (to_char ... AT TIME ZONE 'UTC'), nullables as ''.
 */
function psqlDocumentRow(id) {
  const tuples = psqlTuples(
    `SELECT md5(content), length(content), title, COALESCE(category,''),
            COALESCE(research_type,''), COALESCE(share_token,''),
            is_public::text, status,
            COALESCE(to_char(published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),''),
            COALESCE(date::text,''),
            COALESCE(to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),''),
            COALESCE(to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'')
     FROM documents WHERE id = '${id}'`,
  );
  if (tuples.length !== 1) {
    throw new Error(`psql returned ${tuples.length} rows for ${id}`);
  }
  const [
    md5,
    contentLength,
    title,
    category,
    researchType,
    shareToken,
    isPublic,
    status,
    publishedAt,
    date,
    createdAt,
    updatedAt,
  ] = tuples[0].split("|");
  return {
    md5,
    contentLength: Number(contentLength),
    title,
    category: category === "" ? null : category,
    researchType: researchType === "" ? null : researchType,
    shareToken: shareToken === "" ? null : shareToken,
    // `is_public::text` (the explicit cast) renders 'true'/'false' — the
    // 't'/'f' form is only the bool output function's display.
    isPublic: isPublic === "t" || isPublic === "true",
    status,
    publishedAt: publishedAt === "" ? null : publishedAt,
    date: date === "" ? null : date,
    createdAt,
    updatedAt,
  };
}

function md5Of(text) {
  return createHash("md5").update(text, "utf8").digest("hex");
}

// ── lane boot ────────────────────────────────────────────────────────────

beforeAll(async () => {
  laneDir = mkdtempSync(path.join(tmpdir(), "bff011-lane-"));
  mkdirSync(EVIDENCE_DIR, { recursive: true });

  // 0. The failure transports, provisioned before anything can point at them
  //    (bff-005 precedent): a bound-then-released port and a black hole.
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

  // 1. Private Postgres cluster (NEVER the shared :5432 nonprod DB).
  pgPort = allocatePort();
  const pgData = path.join(laneDir, "pgdata");
  const initdb = spawnSync(
    pg18Bin("initdb"),
    ["-D", pgData, "-U", "postgres", "-A", "trust"],
    { encoding: "utf8" },
  );
  if (initdb.status !== 0) {
    throw new Error(`initdb failed: ${initdb.stderr?.slice(-400)}`);
  }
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

  // 2. Real seed entrypoint against the private cluster (default world).
  originPort = allocatePort();
  const laneOriginUrl = `http://127.0.0.1:${originPort}`;
  const seed = spawnDetached(
    "seed",
    "bun",
    ["packages/platform/src/cli/holo.ts", "seed:e2e", "--reset", "--json"],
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
    throw new Error(`seed:e2e failed (exit ${seedExit}): ${log}`);
  }
  const seedStdout = readFileSync(path.join(laneDir, "seed.log"), "utf8");
  const seedReportStart = seedStdout.indexOf("{");
  const seedReportEnd = seedStdout.lastIndexOf("}");
  const seedReport = JSON.parse(
    seedStdout.slice(seedReportStart, seedReportEnd + 1),
  );
  if (
    seedReport.documents !== EXPECTED_SEED.documents ||
    seedReport.document_assets !== EXPECTED_SEED.document_assets
  ) {
    throw new Error(
      `seed report does not carry the sprint fixture: ${JSON.stringify(seedReport)}`,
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

  // 5. The lane-local body-recording pass-through tap (bff-010:547-600):
  //    BFF → tap → wire capture → origin. It forwards every request and
  //    every streamed response byte unchanged, answers nothing itself, and
  //    records each tools/call's name and arguments (the wire capture never
  //    sees bodies — that is why this tap exists).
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
          // Bun's fetch Headers exposes NO enumerable own properties — the
          // entries() iterator is the only correct read (mcp-011 finding).
          const responseHeaders = {};
          for (const [key, value] of upstream.headers.entries()) {
            const lower = key.toLowerCase();
            if (
              [
                "connection",
                "keep-alive",
                "transfer-encoding",
                "upgrade",
                "content-encoding",
                "content-length",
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

  // 6. The lane-local malformed-answer MCP responder (AC-6 ONLY): a real
  //    loopback server answering the Streamable HTTP JSON-RPC envelope
  //    (initialize, then tools/call) with one malformed get_document answer
  //    per mode, derived from the REAL document 18 record the lane first
  //    read through the real device. Never answers a success leg —
  //    ORIGIN_BASE_URL points at it per leg and is restored in finally.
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
              serverInfo: { name: "bff011-loopback-responder", version: "0" },
            },
          }),
        );
        return;
      }
      if (message.method === "tools/call") {
        responderToolCalls[responderMode] =
          (responderToolCalls[responderMode] ?? 0) + 1;
        // The device's wire shape of the REAL document 18 record (the BFF
        // answer plus the device-only keys), built once from the real read.
        const answer = doc18FromDevice;
        if (!answer) {
          response.writeHead(500, headers);
          response.end(
            JSON.stringify({ jsonrpc: "2.0", id: message.id, error: {} }),
          );
          return;
        }
        const deviceShape = {
          documentId: answer.id,
          title: answer.title,
          content: answer.content,
          status: answer.status,
          isPublic: answer.isPublic,
          shareToken: answer.shareToken,
          date: answer.date,
          createdAt: answer.createdAt,
          category: answer.category,
          researchType: answer.researchType,
          publishedAt: answer.publishedAt,
          updatedAt: answer.updatedAt,
          shareUrl: answer.shareUrl,
          data_plane: "postgres",
          source: "postgres",
        };
        let payload;
        if (responderMode === "no-content") {
          // structuredContent without content — an unreadable record.
          const { content: _dropped, ...rest } = deviceShape;
          payload = { structuredContent: rest };
        } else if (responderMode === "id-mismatch") {
          // The WRONG document's id under the requested call.
          payload = {
            structuredContent: {
              ...deviceShape,
              documentId: DOC12_ID,
            },
          };
        } else if (responderMode === "no-shareurl") {
          // The pre-PLAT11-001 device shape: the shareUrl key is absent.
          const { shareUrl: _dropped, ...rest } = deviceShape;
          payload = { structuredContent: rest };
        } else if (responderMode === "text-only") {
          // A record with NO structuredContent — the legacy text-only shape.
          payload = {
            content: [{ type: "text", text: JSON.stringify(deviceShape) }],
          };
        } else {
          // 'double-null' — TWO bare null text items, no structuredContent.
          payload = {
            content: [
              { type: "text", text: "null" },
              { type: "text", text: "null" },
            ],
          };
        }
        response.writeHead(200, headers);
        response.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: message.id,
            result: { isError: false, ...payload },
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

  // 7. Real workerd-local D1 + real BetterAuth (bff-003 shape).
  proxy = await getPlatformProxy({
    configPath: path.join(webRoot, "wrangler.jsonc"),
    persist: { path: path.join(laneDir, "state") },
  });
  const LANE_VARS = {
    ...LANE_VARS_TEMPLATE,
    // The app path's healthy origin is the TAP — every BFF device hop is
    // recorded and still counted structurally by the wire capture behind it.
    ORIGIN_BASE_URL: tapOriginBaseUrl(),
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
    name: "bff011-workerd-platform",
    setup(build) {
      build.module("cloudflare:workers", () => ({
        exports: { env: proxy.env },
        loader: "object",
      }));
      build.module("server-only", () => ({ exports: {}, loader: "object" }));
    },
  });

  // 8. The REAL mounted route handlers over a real loopback HTTP server.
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

  // 9. Operator bootstrap + sign-in through the REAL /api/auth endpoints.
  const trustedOrigin = LANE_VARS.BETTER_AUTH_URL;
  const signUp = await fetch(`${laneBaseUrl}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: trustedOrigin },
    body: JSON.stringify({
      email: OPERATOR_EMAIL,
      password: OPERATOR_PASSWORD,
      name: "BFF-011 Operator",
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
    seeded: seedReport,
    originHealth: originHealthUrl,
    wireCapture: wireLogPath,
    tapPort,
    responderPort,
    deadPort,
    blackholePort,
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
  if (blackholeServer) blackholeServer.close();
  if (laneDir && process.env.LIB11_001_KEEP_LANE_DIR !== "1") {
    rmSync(laneDir, { recursive: true, force: true });
  }
});

// ── AC-1 — a signed-in byId returns the stored document exactly ──────────

test("LIB11-001 AC-1 a signed-in byId returns the stored document exactly", async () => {
  // Document 18 — the figure-bearing research document.
  const mark18 = tapCalls.length;
  const res18 = await driveTrpc(
    "documents.byId",
    { id: DOC18_ID },
    sessionCookieHeader,
  );
  const raw18 = await res18.text();
  const calls18 = tapCalls.slice(mark18);

  expect(res18.status).toBe(200);
  expect(raw18).not.toContain("404");
  const body18 = JSON.parse(raw18);
  const data18 = body18.result?.data;
  expect(data18).toBeDefined();

  // The key set is exactly the 13 documented keys — no data_plane, no source.
  expect(Object.keys(data18).sort()).toEqual(EXPECTED_BYID_KEYS);
  expect(data18).not.toHaveProperty("data_plane");
  expect(data18).not.toHaveProperty("source");

  // Every field equals Postgres: identity, provenance and share state.
  const row18 = psqlDocumentRow(DOC18_ID);
  expect(data18.id).toBe(DOC18_ID);
  expect(data18.title).toBe(row18.title);
  expect(data18.title).toBe(DOC_TITLE);
  expect(data18.category).toBe(row18.category);
  expect(data18.category).toBe("research");
  expect(data18.researchType).toBeNull();
  expect(data18.status).toBe(row18.status);
  expect(data18.status).toBe("published");
  expect(data18.isPublic).toBe(row18.isPublic);
  expect(data18.isPublic).toBe(true);
  expect(data18.shareToken).toBe(row18.shareToken);
  expect(data18.shareToken).toBe("share-e2e-long");
  // shareUrl is the DEVICE's verbatim share URL — never built in the BFF.
  expect(data18.shareUrl).toBe("https://docs.holocrnlib.com/d/share-e2e-long");
  expect(data18.shareUrl.startsWith("http://127.0.0.1")).toBe(false);
  expect(data18.date).toBe(row18.date);
  expect(data18.date).toBe("2026-03-12");
  expect(data18.publishedAt).toBe(row18.publishedAt);
  expect(data18.publishedAt).toBe("2026-03-12T12:00:00.000Z");
  // content byte for byte (md5 + length against Postgres), never trimmed.
  expect(md5Of(data18.content)).toBe(row18.md5);
  expect(data18.content.length).toBe(row18.contentLength);
  expect(data18.content.length).toBeGreaterThan(0);
  // createdAt and updatedAt equal psql as instants.
  expect(Date.parse(data18.createdAt)).toBe(Date.parse(row18.createdAt));
  expect(Date.parse(data18.updatedAt)).toBe(Date.parse(row18.updatedAt));

  // Document 12 — the figures document with NULL provenance instants.
  const mark12 = tapCalls.length;
  const res12 = await driveTrpc(
    "documents.byId",
    { id: DOC12_ID },
    sessionCookieHeader,
  );
  const raw12 = await res12.text();
  const calls12 = tapCalls.slice(mark12);

  expect(res12.status).toBe(200);
  const body12 = JSON.parse(raw12);
  const data12 = body12.result?.data;
  expect(data12).toBeDefined();
  expect(Object.keys(data12).sort()).toEqual(EXPECTED_BYID_KEYS);
  const row12 = psqlDocumentRow(DOC12_ID);
  expect(data12.id).toBe(DOC12_ID);
  expect(data12.title).toBe(DOC_TITLE);
  expect(data12.category).toBe(row12.category);
  expect(data12.category).toBe("ai-roi");
  expect(data12.shareToken).toBe(row12.shareToken);
  expect(data12.shareToken).toBe("share-e2e-figures");
  expect(data12.shareUrl).toBe(
    "https://docs.holocrnlib.com/d/share-e2e-figures",
  );
  expect(data12.publishedAt).toBeNull();
  expect(data12.date).toBeNull();
  expect(md5Of(data12.content)).toBe(row12.md5);
  expect(data12.content.length).toBe(row12.contentLength);
  expect(Date.parse(data12.createdAt)).toBe(Date.parse(row12.createdAt));
  expect(Date.parse(data12.updatedAt)).toBe(Date.parse(row12.updatedAt));

  // Exactly ONE tools/call per call, named get_document, arguments exactly
  // {documentId} — one device hop, no second connect/callTool/close block.
  expect(calls18).toHaveLength(1);
  expect(calls18[0].name).toBe("get_document");
  expect(calls18[0].arguments).toEqual({ documentId: DOC18_ID });
  expect(calls12).toHaveLength(1);
  expect(calls12[0].name).toBe("get_document");
  expect(calls12[0].arguments).toEqual({ documentId: DOC12_ID });

  writeEvidence("ac1-byid-equals-postgres.json", {
    document18: {
      status: res18.status,
      keys: Object.keys(data18).sort(),
      title: data18.title,
      category: data18.category,
      researchType: data18.researchType,
      documentStatus: data18.status,
      isPublic: data18.isPublic,
      shareToken: data18.shareToken,
      shareUrl: data18.shareUrl,
      date: data18.date,
      publishedAt: data18.publishedAt,
      contentMd5: md5Of(data18.content),
      psqlContentMd5: row18.md5,
      contentLength: data18.content.length,
      psqlContentLength: row18.contentLength,
      createdAt: data18.createdAt,
      psqlCreatedAt: row18.createdAt,
      updatedAt: data18.updatedAt,
      psqlUpdatedAt: row18.updatedAt,
      toolsCalls: calls18,
    },
    document12: {
      status: res12.status,
      category: data12.category,
      shareToken: data12.shareToken,
      shareUrl: data12.shareUrl,
      publishedAt: data12.publishedAt,
      date: data12.date,
      contentMd5: md5Of(data12.content),
      psqlContentMd5: row12.md5,
      toolsCalls: calls12,
    },
  });
}, 180_000);

// ── AC-2 — no valid session is refused 401 with zero device hops ─────────

test("LIB11-001 AC-2 no valid session is refused 401 with zero device hops", async () => {
  // Calibration FIRST: a signed-in call must move the structural /mcp POST
  // count (by at least the initialize + tools/call pair) before any zero is
  // trusted.
  const calibrateBefore = mcpPostCount();
  const calibration = await driveTrpc(
    "documents.byId",
    { id: DOC12_ID },
    sessionCookieHeader,
  );
  const calibrationRaw = await calibration.text();
  expect(calibration.status).toBe(200);
  expect(JSON.parse(calibrationRaw).result?.data).toBeDefined();
  const calibrateDelta = mcpPostCount() - calibrateBefore;
  expect(calibrateDelta).toBeGreaterThanOrEqual(2);
  const settledCount = mcpPostCount();

  // No cookie at all.
  const noCookie = await driveTrpc("documents.byId", { id: DOC12_ID }, null);
  const noCookieRaw = await noCookie.text();
  expect(noCookie.status).toBe(401);
  expect(noCookie.status).not.toBe(404);
  const noCookieBody = JSON.parse(noCookieRaw);
  expect(noCookieBody.error?.data?.code).toBe("UNAUTHORIZED");
  expect(noCookieBody.error?.data?.path).toBe("documents.byId");
  expect(noCookieBody.result).toBeUndefined();
  expect(noCookie.headers.get("cache-control")).toBe("private, no-store");

  // A forged session token.
  const forged = await fetch(`${laneBaseUrl}/api/trpc/documents.byId`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: "better-auth.session_token=forged.not-a-session",
    },
    body: JSON.stringify({ id: DOC12_ID }),
  });
  const forgedRaw = await forged.text();
  expect(forged.status).toBe(401);
  const forgedBody = JSON.parse(forgedRaw);
  expect(forgedBody.error?.data?.code).toBe("UNAUTHORIZED");
  expect(forgedBody.error?.data?.path).toBe("documents.byId");
  expect(forged.headers.get("cache-control")).toBe("private, no-store");

  // Neither refusal carries a word of the document.
  for (const raw of [noCookieRaw, forgedRaw]) {
    for (const fragment of SEED_CONTENT_FRAGMENTS) {
      expect(raw).not.toContain(fragment);
    }
  }

  // Zero device hops across both refusals — the guard runs BEFORE the hop.
  const afterRefusals = mcpPostCount();
  expect(afterRefusals).toBe(settledCount);

  writeEvidence("ac2-unauthenticated-401.json", {
    calibration: { status: calibration.status, mcpPostDelta: calibrateDelta },
    noCookie: {
      status: noCookie.status,
      code: noCookieBody.error?.data?.code,
      path: noCookieBody.error?.data?.path,
      cacheControl: noCookie.headers.get("cache-control"),
    },
    forged: {
      status: forged.status,
      code: forgedBody.error?.data?.code,
      cacheControl: forged.headers.get("cache-control"),
    },
    mcpPostsAtSettle: settledCount,
    mcpPostsAfterRefusals: afterRefusals,
    refusalDelta: afterRefusals - settledCount,
  });
}, 180_000);

// ── AC-3 — malformed input is refused 400 before any device hop ──────────

test("LIB11-001 AC-3 malformed input is refused 400 before any device hop", async () => {
  // Calibration: the counter is live before the zero deltas are trusted.
  const calibrateBefore = mcpPostCount();
  const calibration = await driveTrpc(
    "documents.byId",
    { id: DOC12_ID },
    sessionCookieHeader,
  );
  expect(calibration.status).toBe(200);
  await calibration.text();
  const calibrateDelta = mcpPostCount() - calibrateBefore;
  expect(calibrateDelta).toBeGreaterThanOrEqual(2);

  const malformedBodies = [
    { id: "not-a-uuid" },
    { id: "not-a-document-id" },
    { id: "" },
    { id: "../../api/documents" },
    { id: "documents_abc" },
    // A valid uuid with an extra key — the strict object must refuse it.
    { id: DOC12_ID, extra: 1 },
    // An empty object — the id key itself is missing.
    {},
  ];
  const outcomes = [];
  let totalDelta = 0;
  for (const body of malformedBodies) {
    const before = mcpPostCount();
    const res = await driveTrpc("documents.byId", body, sessionCookieHeader);
    const raw = await res.text();
    const delta = mcpPostCount() - before;
    totalDelta += delta;
    expect(res.status).toBe(400);
    const parsed = JSON.parse(raw);
    expect(parsed.error?.data?.code).toBe("BAD_REQUEST");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    // No Zod detail leaks into the body — the errorFormatter drops it.
    expect(raw).not.toContain("zodError");
    expect(raw).not.toContain("issues");
    outcomes.push({
      body,
      status: res.status,
      code: parsed.error?.data?.code,
      delta,
    });
  }
  expect(totalDelta).toBe(0);
  // The extra-key input specifically never answered 200 (a stripped,
  // non-strict schema would have).
  expect(outcomes[5].status).not.toBe(200);

  writeEvidence("ac3-malformed-400.json", {
    calibration: { status: calibration.status, mcpPostDelta: calibrateDelta },
    refused: outcomes,
    totalMcpPostDelta: totalDelta,
  });
}, 180_000);

// ── AC-4 — only the device's exact bare null becomes NOT_FOUND ───────────

test("LIB11-001 AC-4 only the device bare null becomes NOT_FOUND", async () => {
  // An absent uuid — a well-formed id no documents row carries.
  const markAbsent = tapCalls.length;
  const resAbsent = await driveTrpc(
    "documents.byId",
    { id: ABSENT_DOCUMENT_ID },
    sessionCookieHeader,
  );
  const rawAbsent = await resAbsent.text();
  const callsAbsent = tapCalls.slice(markAbsent);
  expect(resAbsent.status).toBe(404);
  const bodyAbsent = JSON.parse(rawAbsent);
  expect(bodyAbsent.error?.message).toBe(
    "This document is not in your archive",
  );
  expect(bodyAbsent.error?.data?.code).toBe("NOT_FOUND");
  expect(bodyAbsent.error?.data?.httpStatus).toBe(404);
  expect(bodyAbsent.error?.data?.path).toBe("documents.byId");
  // The error body carries exactly the formatter's keys — no stack, no id.
  expect(Object.keys(bodyAbsent.error).sort()).toEqual([
    "code",
    "data",
    "message",
  ]);
  expect(Object.keys(bodyAbsent.error.data).sort()).toEqual([
    "code",
    "httpStatus",
    "path",
  ]);
  expect(rawAbsent).not.toContain(ABSENT_DOCUMENT_ID);
  expect(rawAbsent).not.toContain(DOC_TITLE);
  expect(rawAbsent).not.toContain("stack");
  expect(rawAbsent).not.toContain("No procedure found");
  // The device WAS asked — exactly one get_document hop before the 404.
  expect(callsAbsent).toHaveLength(1);
  expect(callsAbsent[0].name).toBe("get_document");
  expect(callsAbsent[0].arguments).toEqual({ documentId: ABSENT_DOCUMENT_ID });

  // A real conversation id — a uuid that is not a document.
  const markConversation = tapCalls.length;
  const resConversation = await driveTrpc(
    "documents.byId",
    { id: CONVERSATION_ID },
    sessionCookieHeader,
  );
  const rawConversation = await resConversation.text();
  const callsConversation = tapCalls.slice(markConversation);
  expect(resConversation.status).toBe(404);
  const bodyConversation = JSON.parse(rawConversation);
  expect(bodyConversation.error?.message).toBe(
    "This document is not in your archive",
  );
  expect(bodyConversation.error?.data?.code).toBe("NOT_FOUND");
  expect(Object.keys(bodyConversation.error).sort()).toEqual([
    "code",
    "data",
    "message",
  ]);
  expect(rawConversation).not.toContain(CONVERSATION_ID);
  expect(rawConversation).not.toContain("stack");
  expect(rawConversation).not.toContain("No procedure found");
  expect(callsConversation).toHaveLength(1);
  expect(callsConversation[0].name).toBe("get_document");
  expect(callsConversation[0].arguments).toEqual({
    documentId: CONVERSATION_ID,
  });

  writeEvidence("ac4-not-found.json", {
    absent: {
      status: resAbsent.status,
      message: bodyAbsent.error?.message,
      errorKeys: Object.keys(bodyAbsent.error).sort(),
      dataKeys: Object.keys(bodyAbsent.error?.data ?? {}).sort(),
      toolsCalls: callsAbsent,
    },
    conversation: {
      status: resConversation.status,
      message: bodyConversation.error?.message,
      errorKeys: Object.keys(bodyConversation.error).sort(),
      toolsCalls: callsConversation,
    },
  });
}, 180_000);

// ── AC-5 — device transport failures keep the sprint-08 taxonomy ─────────

test("LIB11-001 AC-5 device transport failures keep the sprint-08 taxonomy", async () => {
  const failureCodes = [];

  // Leg (a): a bound-then-released port — nothing listens; connect refused.
  let releasedRes;
  let releasedRaw;
  try {
    setOriginBaseUrl(`http://127.0.0.1:${deadPort}`);
    releasedRes = await driveTrpc(
      "documents.byId",
      { id: DOC12_ID },
      sessionCookieHeader,
    );
    releasedRaw = await releasedRes.text();
  } finally {
    setOriginBaseUrl(tapOriginBaseUrl());
  }
  expect(releasedRes.status).toBe(503);
  const releasedBody = JSON.parse(releasedRaw);
  expect(releasedBody.error?.data?.code).toBe("SERVICE_UNAVAILABLE");
  expect(releasedBody.error?.message).toBe("The device is not answering");
  failureCodes.push(releasedBody.error?.data?.code);

  // Leg (b): the black hole — accepts and never answers; the 10s device
  // budget aborts it into TIMEOUT, timed between 9000 and 12000 ms.
  let blackholeRes;
  let blackholeRaw;
  let blackholeElapsedMs = 0;
  try {
    setOriginBaseUrl(`http://127.0.0.1:${blackholePort}`);
    const t0 = Date.now();
    blackholeRes = await driveTrpc(
      "documents.byId",
      { id: DOC12_ID },
      sessionCookieHeader,
    );
    blackholeRaw = await blackholeRes.text();
    blackholeElapsedMs = Date.now() - t0;
  } finally {
    setOriginBaseUrl(tapOriginBaseUrl());
  }
  expect(blackholeRes.status).toBe(408);
  const blackholeBody = JSON.parse(blackholeRaw);
  expect(blackholeBody.error?.data?.code).toBe("TIMEOUT");
  expect(blackholeBody.error?.message).toBe(
    "The device took too long to answer",
  );
  expect(blackholeElapsedMs).toBeGreaterThanOrEqual(DEVICE_BUDGET_FLOOR_MS);
  expect(blackholeElapsedMs).toBeLessThanOrEqual(DEVICE_BUDGET_CEILING_MS);
  failureCodes.push(blackholeBody.error?.data?.code);

  // Leg (c): the real origin behind the tap, but the Worker now carries a
  // web key the origin does not hold — the scoped-key middleware refuses.
  const wireBefore = mcpPostCount();
  let refusedRes;
  let refusedRaw;
  try {
    setBinding("HOLO_KEY_WEB", UNKNOWN_WEB_KEY);
    refusedRes = await driveTrpc(
      "documents.byId",
      { id: DOC12_ID },
      sessionCookieHeader,
    );
    refusedRaw = await refusedRes.text();
  } finally {
    setBinding("HOLO_KEY_WEB", LANE_WEB_KEY);
  }
  // The hop really crossed the wire before being refused.
  expect(mcpPostCount()).toBeGreaterThanOrEqual(wireBefore + 1);
  expect(refusedRes.status).toBe(502);
  const refusedBody = JSON.parse(refusedRaw);
  expect(refusedBody.error?.data?.code).toBe("BAD_GATEWAY");
  expect(refusedBody.error?.message).toBe("The device refused this connection");
  failureCodes.push(refusedBody.error?.data?.code);

  // None of the three failures is NOT_FOUND or UNAUTHORIZED.
  for (const code of failureCodes) {
    expect(code).not.toBe("NOT_FOUND");
    expect(code).not.toBe("UNAUTHORIZED");
  }
  // No empty-200 masquerade on any failure leg.
  for (const raw of [releasedRaw, blackholeRaw, refusedRaw]) {
    expect(raw).not.toContain('"result"');
  }

  // Restored: the real origin answers 200 with the stored document again.
  const restored = await driveTrpc(
    "documents.byId",
    { id: DOC12_ID },
    sessionCookieHeader,
  );
  const restoredRaw = await restored.text();
  expect(restored.status).toBe(200);
  const restoredBody = JSON.parse(restoredRaw);
  expect(restoredBody.result?.data?.title).toBe(DOC_TITLE);
  expect(restoredBody.result?.data?.content.length).toBeGreaterThan(0);

  writeEvidence("ac5-transport-failures.json", {
    releasedPort: {
      status: releasedRes.status,
      code: releasedBody.error?.data?.code,
      message: releasedBody.error?.message,
    },
    blackHole: {
      status: blackholeRes.status,
      code: blackholeBody.error?.data?.code,
      message: blackholeBody.error?.message,
      elapsedMs: blackholeElapsedMs,
    },
    unknownKey: {
      status: refusedRes.status,
      code: refusedBody.error?.data?.code,
      message: refusedBody.error?.message,
      mcpPostsBefore: wireBefore,
      mcpPostsAfter: mcpPostCount(),
    },
    restored: {
      status: restored.status,
      title: restoredBody.result?.data?.title,
    },
    failureCodes,
  });
}, 120_000);

// ── AC-6 — malformed device answers fail closed as BAD_GATEWAY ───────────

test("LIB11-001 AC-6 malformed device answers fail closed as BAD_GATEWAY", async () => {
  // Read document 18 once through the REAL device to derive the responder's
  // records (the real device cannot emit the malformed shapes itself).
  const seedCall = await driveTrpc(
    "documents.byId",
    { id: DOC18_ID },
    sessionCookieHeader,
  );
  const seedRaw = await seedCall.text();
  expect(seedCall.status).toBe(200);
  doc18FromDevice = JSON.parse(seedRaw).result?.data;
  expect(doc18FromDevice?.id).toBe(DOC18_ID);
  expect(doc18FromDevice?.shareToken).toBe("share-e2e-long");

  const modes = [
    "no-content",
    "id-mismatch",
    "no-shareurl",
    "text-only",
    "double-null",
  ];
  const outcomes = [];
  for (const mode of modes) {
    responderMode = mode;
    const before = responderToolCalls[mode] ?? 0;
    let res;
    let raw;
    try {
      setOriginBaseUrl(`http://127.0.0.1:${responderPort}`);
      res = await driveTrpc(
        "documents.byId",
        { id: DOC18_ID },
        sessionCookieHeader,
      );
      raw = await res.text();
    } finally {
      // The tap restored after each mode — the responder answers nothing else.
      setOriginBaseUrl(tapOriginBaseUrl());
    }
    expect(res.status).toBe(502);
    const body = JSON.parse(raw);
    expect(body.error?.data?.code).toBe("BAD_GATEWAY");
    expect(body.error?.message).toBe(
      "The device sent a response we could not read",
    );
    expect(body.result).toBeUndefined();
    // The responder saw exactly one get_document for this mode.
    expect((responderToolCalls[mode] ?? 0) - before).toBe(1);
    // Only the exact single bare null is not-found — never these shapes.
    expect(body.error?.data?.code).not.toBe("NOT_FOUND");
    outcomes.push({ mode, status: res.status, code: body.error?.data?.code });
  }

  // Restored: the real device answers 200 again with the stored record.
  const restored = await driveTrpc(
    "documents.byId",
    { id: DOC18_ID },
    sessionCookieHeader,
  );
  const restoredRaw = await restored.text();
  expect(restored.status).toBe(200);
  const restoredBody = JSON.parse(restoredRaw);
  expect(restoredBody.result?.data?.shareToken).toBe("share-e2e-long");
  expect(restoredBody.result?.data?.shareUrl).toBe(
    "https://docs.holocrnlib.com/d/share-e2e-long",
  );

  writeEvidence("ac6-malformed-device.json", {
    modes: outcomes,
    responderToolCalls: { ...responderToolCalls },
    restored: {
      status: restored.status,
      shareToken: restoredBody.result?.data?.shareToken,
      shareUrl: restoredBody.result?.data?.shareUrl,
    },
  });
}, 240_000);

// ── AC-7 — every tRPC response is private, no-store ──────────────────────

test("LIB11-001 AC-7 every tRPC response is private no-store", async () => {
  const statuses = [];
  const cacheControls = [];

  async function record(label, requestFactory) {
    const res = await requestFactory();
    const raw = await res.text();
    statuses.push(res.status);
    cacheControls.push(res.headers.get("cache-control"));
    return { label, res, raw };
  }

  // 1. Signed-in POST byId — success.
  const byIdPost = await record("byId-post", () =>
    driveTrpc("documents.byId", { id: DOC12_ID }, sessionCookieHeader),
  );
  // 2. Signed-in GET byId — the native GET query shape.
  const byIdGetQuery = new URLSearchParams({
    input: JSON.stringify({ id: DOC12_ID }),
  }).toString();
  const byIdGet = await record("byId-get", () =>
    driveTrpc(
      `documents.byId?${byIdGetQuery}`,
      null,
      sessionCookieHeader,
      "GET",
    ),
  );
  // 3. Signed-in POST byId with malformed input — refusal.
  const byIdMalformed = await record("byId-malformed", () =>
    driveTrpc("documents.byId", { id: "not-a-uuid" }, sessionCookieHeader),
  );
  // 4. No-cookie POST byId — session refusal.
  const byIdNoCookie = await record("byId-no-cookie", () =>
    driveTrpc("documents.byId", { id: DOC12_ID }, null),
  );
  // 5. Signed-in POST byId for the absent id — not-found.
  const byIdAbsent = await record("byId-absent", () =>
    driveTrpc(
      "documents.byId",
      { id: ABSENT_DOCUMENT_ID },
      sessionCookieHeader,
    ),
  );
  // 6. Signed-in POST to an unregistered path.
  const unregistered = await record("unregistered", () =>
    driveTrpc("documents.nope", {}, sessionCookieHeader),
  );
  // 7. Signed-in POST documents.list — the sibling procedure.
  const list = await record("list", () =>
    driveTrpc("documents.list", {}, sessionCookieHeader),
  );
  // 8. Signed-in POST device.status — the device probe.
  const deviceStatus = await record("device-status", () =>
    driveTrpc("device.status", {}, sessionCookieHeader),
  );
  // 9. Signed-in GET batch stream — read to its end.
  const batchQuery = new URLSearchParams({
    batch: "1",
    input: JSON.stringify({ 0: {}, 1: {} }),
  }).toString();
  const batch = await record("batch-stream", () =>
    fetch(
      `${laneBaseUrl}/api/trpc/documents.list,device.status?${batchQuery}`,
      {
        method: "GET",
        headers: {
          "trpc-accept": "application/jsonl",
          cookie: sessionCookieHeader,
        },
      },
    ),
  );
  // 10. Signed-in POST byId with the device unreachable — the 5xx leg.
  let deviceFailure;
  try {
    setOriginBaseUrl(`http://127.0.0.1:${deadPort}`);
    deviceFailure = await record("device-failure", () =>
      driveTrpc("documents.byId", { id: DOC12_ID }, sessionCookieHeader),
    );
  } finally {
    setOriginBaseUrl(tapOriginBaseUrl());
  }

  // The full status matrix, in order.
  expect(statuses).toEqual([200, 200, 400, 401, 404, 404, 200, 200, 200, 503]);
  // Every one of the ten responses carries exactly one Cache-Control value —
  // equality fails a missing header, a public/max-age value, or a duplicate.
  expect(cacheControls).toHaveLength(10);
  for (const cc of cacheControls) {
    expect(cc).toBe("private, no-store");
  }

  // documents.list still answers its 19 rows.
  const listBody = JSON.parse(list.raw);
  expect(listBody.result?.data?.documents).toHaveLength(19);
  // The batch stream carried both answers.
  expect(batch.raw).toContain("documents");
  expect(batch.raw).toContain("reachable");

  writeEvidence("ac7-cache-control-matrix.json", {
    statuses,
    cacheControls,
    listRows: listBody.result?.data?.documents.length,
    batchPreview: batch.raw.slice(0, 400),
    labels: [
      byIdPost.label,
      byIdGet.label,
      byIdMalformed.label,
      byIdNoCookie.label,
      byIdAbsent.label,
      unregistered.label,
      list.label,
      deviceStatus.label,
      batch.label,
      deviceFailure.label,
    ],
  });
}, 240_000);
