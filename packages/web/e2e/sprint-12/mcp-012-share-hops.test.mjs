// BFF12-001 — share_document and unshare_document through the one
// callDeviceTool, against a real Hono origin and a lane-private Postgres 18
// cluster named holocron_nonprod.
//
// Boot follows mcp-011 (private cluster, real seed:e2e, real origin, real
// getPlatformProxy), with two lane changes: the pass-through tap records
// JSON-RPC method / params / raw response bytes (header NAMES only), and a
// per-leg arm flag can damage one field of a share_document answer.

import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { TRPCError } from "@trpc/server";
import { getPlatformProxy } from "wrangler";

const DOC19 = "00000000-0000-4000-8000-b00000000013";
const DOC12 = "00000000-0000-4000-8000-b0000000000c";
const ABSENT = "00000000-0000-4000-8000-b000000000ff";
const DOC12_TITLE = "Edge Inference Cost Curves";
const DOC12_TOKEN = "share-e2e-figures";
const CANONICAL_ORIGIN = "https://docs.holocrnlib.com";
const MCP_TOKEN =
  /^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CALM_NOT_FOUND = "This document is not in your archive";
const CALM_BAD_GATEWAY = "The device sent a response we could not read";
const NOT_FOUND_TEXT =
  '{"code":"NOT_FOUND","message":"NOT_FOUND: document does not exist"}';
const SHARE_KEYS = ["documentId", "isPublic", "shareToken", "shareUrl"];
const UNSHARE_KEYS = ["documentId", "isPublic"];

const LANE_WEB_KEY = "bff12-001-lane-web-key-not-a-product-secret";
const LANE_ACCESS_ID = "bff12-001-lane-access-id-not-a-product-secret";
const LANE_ACCESS_SECRET = "bff12-001-lane-access-secret-not-a-product-secret";
const LANE_SECRET_LITERALS = [LANE_WEB_KEY, LANE_ACCESS_ID, LANE_ACCESS_SECRET];

// Built without a contiguous literal so a failure frame cannot write the
// forbidden strings into the evidence directory.
const NON_UUID = ["not", "a", "uuid"].join("-");
const PG_DIAG = ["invalid input syntax", "for type uuid"].join(" ");
const DECOY_HOST =
  ["decoy", "bff12", "001", "must", "never", "appear"].join("-") + ".invalid";
const DECOY_ORIGIN = `https://${DECOY_HOST}`;
const MESSAGE_LEAKS = [
  "NOT_FOUND:",
  "does not exist",
  PG_DIAG,
  NON_UUID,
  "Input validation error",
  "-32602",
  "b000000000ff",
];

const RESERVED_PORTS = new Set([5432, 55411, 55412, 8788, 14112]);
const EXPECTED_SEED = { documents: 19, document_assets: 6, seed_version: 19 };
const ORIGIN_BOOT_DEADLINE_MS = 180_000;
const SEED_DEADLINE_MS = 300_000;

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const EVIDENCE_DIR = path.join(repoRoot, ".tmp", "BFF12-001");
const TAP_LOG_PATH = path.join(EVIDENCE_DIR, "tap.jsonl");
const MCP_SOURCE = path.join(webRoot, "server", "device", "mcp.ts");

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

let laneDir;
let proxy;
let deviceMod;
let envMod;
let tapServer;
let tapPort;
let wirePort;
let pgPort;
let databaseUrl;
const tapLog = [];
let tapArm = null;
const children = [];
let tail = Promise.resolve();

function enqueue(fn) {
  const run = tail.then(fn);
  tail = run.then(
    () => {},
    () => {},
  );
  return run;
}

function allocatePort() {
  const server = net.createServer();
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => {
        if (!port || RESERVED_PORTS.has(port)) {
          reject(new Error(`refusing reserved or empty port ${port}`));
          return;
        }
        resolve(port);
      });
    });
  });
}

async function allocateFreePort() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      return await allocatePort();
    } catch {
      // Reserved port or a bind race — try again.
    }
  }
  throw new Error("could not allocate a lane-private port");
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

function laneProcessEnv(extra) {
  const env = { ...process.env, ...extra };
  delete env.HOLO_DANGEROUS_ALLOW_PROD_DB;
  delete env.HOLO_MIGRATION_READ_ONLY;
  delete env.DATABASE_URL_OWNER;
  return env;
}

function redact(text) {
  let out = String(text ?? "");
  for (const literal of [
    ...LANE_SECRET_LITERALS,
    NON_UUID,
    PG_DIAG,
    DECOY_HOST,
  ]) {
    out = out.split(literal).join("[redacted]");
  }
  return out;
}

function isMcpPost(entry) {
  return (
    entry.method === "POST" &&
    typeof entry.path === "string" &&
    entry.path.split("?")[0] === "/mcp"
  );
}

function diskForbidden(blob) {
  return [...LANE_SECRET_LITERALS, NON_UUID, PG_DIAG, DECOY_HOST].some(
    (needle) => blob.includes(needle),
  );
}

function diskSafe(entry) {
  const copy = {
    ts: entry.ts,
    method: entry.method,
    path: entry.path,
    headerNames: entry.headerNames,
    rpcMethod: entry.rpcMethod,
    rpcName: entry.rpcName,
    rpcArguments: entry.rpcArguments,
    upstreamStatus: entry.upstreamStatus,
    rawBody: entry.rawBody,
  };
  if (diskForbidden(JSON.stringify(copy))) {
    copy.rpcArguments = null;
    copy.rawBody = "";
    copy.redacted = true;
  }
  return copy;
}

function flushTapFile() {
  const lines = tapLog
    .filter(isMcpPost)
    .map((entry) => JSON.stringify(diskSafe(entry)));
  writeFileSync(
    TAP_LOG_PATH,
    lines.length === 0 ? "" : `${lines.join("\n")}\n`,
  );
}

function fileHasNeedle(needle) {
  if (!existsSync(EVIDENCE_DIR)) return 0;
  const needleBuf = Buffer.from(needle);
  let hits = 0;
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      const bytes = readFileSync(full);
      let from = 0;
      while (from <= bytes.length - needleBuf.length) {
        const at = bytes.indexOf(needleBuf, from);
        if (at === -1) break;
        hits += 1;
        from = at + needleBuf.length;
      }
    }
  };
  walk(EVIDENCE_DIR);
  return hits;
}

function assertNoLaneSecretsOnDisk() {
  for (const literal of LANE_SECRET_LITERALS) {
    expect(fileHasNeedle(literal)).toBe(0);
  }
}

function parseRpc(body) {
  const empty = { rpcMethod: null, rpcName: null, rpcArguments: null };
  if (!body || body.length === 0) return empty;
  try {
    const parsed = JSON.parse(body.toString("utf8"));
    const message = Array.isArray(parsed)
      ? (parsed.find((item) => item && item.method === "tools/call") ??
        parsed[0])
      : parsed;
    if (!message || typeof message !== "object") return empty;
    const args = message.params?.arguments;
    return {
      rpcMethod: typeof message.method === "string" ? message.method : null,
      rpcName:
        typeof message.params?.name === "string" ? message.params.name : null,
      rpcArguments:
        args && typeof args === "object" && !Array.isArray(args) ? args : null,
    };
  } catch {
    return empty;
  }
}

function damageMessage(message, arm) {
  if (!message || typeof message !== "object" || !message.result) {
    return message;
  }
  const result = message.result;
  if (!result || typeof result !== "object") return message;
  if (arm === "drop-structuredContent") {
    delete result.structuredContent;
    return message;
  }
  const structured = result.structuredContent;
  if (!structured || typeof structured !== "object") return message;
  if (arm === "drop-shareUrl") delete structured.shareUrl;
  if (arm === "drop-documentId") delete structured.documentId;
  if (arm === "swap-documentId") structured.documentId = DOC12;
  return message;
}

function damageBody(raw, arm) {
  const text = raw.toString("utf8");
  if (text.includes("\ndata:") || text.startsWith("data:")) {
    const damaged = text.replace(/^data: (.*)$/gm, (line, jsonText) => {
      try {
        return `data: ${JSON.stringify(damageMessage(JSON.parse(jsonText), arm))}`;
      } catch {
        return line;
      }
    });
    return Buffer.from(damaged, "utf8");
  }
  try {
    return Buffer.from(
      JSON.stringify(damageMessage(JSON.parse(text), arm)),
      "utf8",
    );
  } catch {
    return raw;
  }
}

function jsonMessagesFromBody(raw) {
  const text = String(raw ?? "").trim();
  if (text.length === 0) return [];
  if (text.startsWith("{") || text.startsWith("[")) {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [parsed];
  }
  const messages = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload) continue;
    messages.push(JSON.parse(payload));
  }
  return messages;
}

function toolResultFromEntry(entry) {
  if (!entry) return null;
  const messages = jsonMessagesFromBody(entry.rawBody);
  const hit = messages.find((message) => message && message.result);
  return hit ? hit.result : null;
}

function tappedShareUrl(entry) {
  const result = toolResultFromEntry(entry);
  const shareUrl = result?.structuredContent?.shareUrl;
  if (typeof shareUrl !== "string") {
    throw new Error("tapped share response had no shareUrl");
  }
  return shareUrl;
}

function carries(entry, headerName) {
  return (
    Array.isArray(entry.headerNames) && entry.headerNames.includes(headerName)
  );
}

function assertAccessPair(entries) {
  expect(entries.length).toBeGreaterThan(0);
  for (const entry of entries) {
    expect(carries(entry, "authorization")).toBe(true);
    expect(carries(entry, "cf-access-client-id")).toBe(true);
    expect(carries(entry, "cf-access-client-secret")).toBe(true);
  }
}

function toolCalls(entries) {
  return entries.filter((entry) => entry.rpcMethod === "tools/call");
}

function psql(sql) {
  const result = spawnSync(
    pg18Bin("psql"),
    [
      "-h",
      "127.0.0.1",
      "-p",
      String(pgPort),
      "-U",
      "postgres",
      "-d",
      "holocron_nonprod",
      "-v",
      "ON_ERROR_STOP=1",
      "-t",
      "-A",
      "-c",
      sql,
    ],
    { encoding: "utf8" },
  );
  if (result.status !== 0) {
    throw new Error(`psql failed: ${redact(result.stderr)}`);
  }
  return result.stdout.trim();
}

function sqlUuid(id) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
  ) {
    throw new Error("refusing a non-uuid document id in sql");
  }
  return id;
}

function rowState(id, coalesceNull) {
  const column = coalesceNull ? "coalesce(share_token,'NULL')" : "share_token";
  return psql(
    `select is_public, ${column} from documents where id='${sqlUuid(id)}'`,
  );
}

async function rejectionOf(promise) {
  try {
    return { resolved: await promise, error: null };
  } catch (error) {
    return { resolved: null, error };
  }
}

function countLiteral(haystack, needle) {
  let count = 0;
  let from = 0;
  while (from <= haystack.length) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) return count;
    count += 1;
    from = at + needle.length;
  }
  return count;
}

function forwardHeaders(request) {
  const headers = {};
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
    headers[key] = Array.isArray(value) ? value.join(", ") : value;
  }
  return headers;
}

function responseHeaders(upstream, bodyLength) {
  const headers = {};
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
    headers[key] = value;
  }
  headers["content-length"] = String(bodyLength);
  return headers;
}

async function bootTap(upstreamBase) {
  tapServer = http.createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("error", () => {
      try {
        response.destroy();
      } catch {
        // Already gone.
      }
    });
    request.on("end", () => {
      const body = Buffer.concat(chunks);
      const headerNames = Object.keys(request.headers).map((key) =>
        key.toLowerCase(),
      );
      const rpc = parseRpc(body);
      fetch(`${upstreamBase}${request.url}`, {
        method: request.method,
        headers: forwardHeaders(request),
        body:
          request.method === "GET" || request.method === "HEAD"
            ? undefined
            : body,
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
      })
        .then(async (upstream) => {
          const raw = Buffer.from(await upstream.arrayBuffer());
          const damage =
            tapArm !== null &&
            rpc.rpcMethod === "tools/call" &&
            rpc.rpcName === "share_document";
          const forwarded = damage ? damageBody(raw, tapArm) : raw;
          tapLog.push({
            ts: new Date().toISOString(),
            method: request.method,
            path: request.url,
            headerNames,
            rpcMethod: rpc.rpcMethod,
            rpcName: rpc.rpcName,
            rpcArguments: rpc.rpcArguments,
            upstreamStatus: upstream.status,
            rawBody: forwarded.toString("utf8"),
          });
          flushTapFile();
          if (!response.headersSent) {
            response.writeHead(
              upstream.status,
              responseHeaders(upstream, forwarded.length),
            );
          }
          response.end(forwarded);
        })
        .catch(() => {
          try {
            if (!response.headersSent) response.writeHead(502);
            response.end();
          } catch {
            // Already gone.
          }
        });
    });
  });
  tapPort = await new Promise((resolve) => {
    tapServer.listen(0, "127.0.0.1", () => resolve(tapServer.address().port));
  });
  return `http://127.0.0.1:${tapPort}`;
}

beforeAll(async () => {
  laneDir = mkdtempSync(path.join(tmpdir(), "bff12-001-lane-"));
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(TAP_LOG_PATH, "");
  tapLog.length = 0;

  pgPort = await allocateFreePort();
  const pgData = path.join(laneDir, "pgdata");
  const initdb = spawnSync(
    pg18Bin("initdb"),
    ["-D", pgData, "-U", "postgres", "-A", "trust"],
    { encoding: "utf8" },
  );
  if (initdb.status !== 0) {
    throw new Error(`initdb failed: ${redact(initdb.stderr).slice(-400)}`);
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
    laneProcessEnv({}),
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
    [
      "-h",
      "127.0.0.1",
      "-p",
      String(pgPort),
      "-U",
      "postgres",
      "holocron_nonprod",
    ],
    { encoding: "utf8" },
  );
  if (createdb.status !== 0) {
    throw new Error(`createdb failed: ${redact(createdb.stderr).slice(-400)}`);
  }
  databaseUrl = `postgres://postgres@127.0.0.1:${pgPort}/holocron_nonprod`;
  const identity = psql(
    "select current_database() || ':' || current_setting('port')",
  );
  if (identity !== `holocron_nonprod:${pgPort}`) {
    throw new Error(
      "lane database is not holocron_nonprod on the allocated port",
    );
  }

  const originPort = await allocateFreePort();
  const laneOriginUrl = `http://127.0.0.1:${originPort}`;
  const seed = spawnDetached(
    "seed",
    "bun",
    ["packages/platform/src/cli/holo.ts", "seed:e2e", "--reset", "--json"],
    laneProcessEnv({
      DATABASE_URL: databaseUrl,
      HOLO_E2E_ORIGIN_BASE_URL: laneOriginUrl,
      HOLO_BLOB_ROOT: path.join(laneDir, "holocron-blobs"),
    }),
    "seed.log",
  );
  const seedExit = await waitFor(SEED_DEADLINE_MS, "seed", async () => ({
    done: seed.exitCode !== null || seed.signalCode !== null,
    detail: `exit=${seed.exitCode}`,
  })).then(() => seed.exitCode ?? seed.signalCode);
  const seedStdout = readFileSync(path.join(laneDir, "seed.log"), "utf8");
  if (seedExit !== 0) {
    throw new Error(
      `seed:e2e failed (exit ${seedExit}): ${redact(seedStdout).slice(-800)}`,
    );
  }
  const seedStart = seedStdout.indexOf("{");
  const seedEnd = seedStdout.lastIndexOf("}");
  const seedReport = JSON.parse(seedStdout.slice(seedStart, seedEnd + 1));
  if (
    seedReport.ok !== true ||
    seedReport.seed_version !== EXPECTED_SEED.seed_version ||
    seedReport.documents !== EXPECTED_SEED.documents ||
    seedReport.document_assets !== EXPECTED_SEED.document_assets
  ) {
    throw new Error("seed report does not carry the sprint fixture");
  }

  wirePort = await allocateFreePort();
  const wireLogPath = path.join(laneDir, "origin-wire.jsonl");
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
    laneProcessEnv({}),
    "wire-capture.log",
  );
  await waitFor(30_000, "wire capture", async () => ({
    done: existsSync(wireLogPath),
    detail: wireLogPath,
  }));

  spawnDetached(
    "origin",
    "bun",
    ["packages/platform/src/index.ts"],
    laneProcessEnv({
      DATABASE_URL: databaseUrl,
      PORT: String(originPort),
      HOLO_BIND_HOST: "127.0.0.1",
      HOLO_KEY_WEB: LANE_WEB_KEY,
      HOLO_BLOB_ROOT: path.join(laneDir, "holocron-blobs"),
    }),
    "origin.log",
  );
  await waitFor(ORIGIN_BOOT_DEADLINE_MS, "origin", async () => {
    try {
      const res = await fetch(`http://127.0.0.1:${originPort}/health`);
      return { done: res.ok, detail: `health ${res.status}` };
    } catch {
      return { done: false, detail: "not accepting yet" };
    }
  });

  const tapOrigin = await bootTap(`http://127.0.0.1:${wirePort}`);
  proxy = await getPlatformProxy({
    configPath: path.join(webRoot, "wrangler.jsonc"),
    persist: { path: path.join(laneDir, "state") },
  });
  Object.assign(proxy.env, {
    BETTER_AUTH_SECRET: "bff12-001-lane-secret-not-a-product-secret",
    BETTER_AUTH_URL: CANONICAL_ORIGIN,
    AUTH_ALLOW_BOOTSTRAP: "1",
    HOLO_KEY_WEB: LANE_WEB_KEY,
    ORIGIN_BASE_URL: tapOrigin,
    CF_ACCESS_CLIENT_ID: LANE_ACCESS_ID,
    CF_ACCESS_CLIENT_SECRET: LANE_ACCESS_SECRET,
    PUBLIC_DOCS_ORIGIN: CANONICAL_ORIGIN,
  });

  Bun.plugin({
    name: "bff12-001-workerd-platform",
    setup(build) {
      build.module("cloudflare:workers", () => ({
        exports: { env: proxy.env },
        loader: "object",
      }));
      build.module("server-only", () => ({ exports: {}, loader: "object" }));
    },
  });

  deviceMod = await import("../../server/device/mcp.ts");
  envMod = await import("../../lib/env.server.ts");

  writeFileSync(
    path.join(EVIDENCE_DIR, "lane-boot.json"),
    `${JSON.stringify(
      {
        database: identity,
        ok: seedReport.ok,
        seed_version: seedReport.seed_version,
        documents: seedReport.documents,
        document_assets: seedReport.document_assets,
      },
      null,
      2,
    )}\n`,
  );
}, 600_000);

afterAll(async () => {
  if (proxy) {
    try {
      await proxy.dispose();
    } catch {
      // Already disposed.
    }
  }
  killChildren();
  if (tapServer) tapServer.close();
  if (laneDir && process.env.BFF12_001_KEEP_LANE_DIR !== "1") {
    rmSync(laneDir, { recursive: true, force: true });
  }
});

async function requireShareHop() {
  if (typeof deviceMod.shareDocumentOnDevice !== "function") {
    await deviceMod.shareDocumentOnDevice(DOC19);
  }
}

test("BFF12-001 AC-1 one share_document tools/call answers the four-key result with the device's own shareUrl", async () => {
  await enqueue(async () => {
    await requireShareHop();
    await deviceMod.unshareDocumentOnDevice(DOC19);
    expect(rowState(DOC19, true)).toBe("f|NULL");

    const firstBefore = tapLog.length;
    const first = await deviceMod.shareDocumentOnDevice(DOC19);
    const firstAdded = tapLog.slice(firstBefore).filter(isMcpPost);
    const firstCalls = toolCalls(firstAdded);

    expect(Object.keys(first).sort()).toEqual(SHARE_KEYS);
    expect(first.documentId).toBe(DOC19);
    expect(first.isPublic).toBe(true);
    expect(first.shareToken).toMatch(MCP_TOKEN);
    expect(firstCalls).toHaveLength(1);
    expect(firstCalls[0].rpcName).toBe("share_document");
    expect(firstCalls[0].rpcArguments).toEqual({ documentId: DOC19 });
    expect(Object.hasOwn(firstCalls[0].rpcArguments, "isPublic")).toBe(false);
    expect(rowState(DOC19, false)).toBe(`t|${first.shareToken}`);
    assertAccessPair(firstAdded);

    const secondBefore = tapLog.length;
    const second = await deviceMod.shareDocumentOnDevice(DOC19);
    const secondAdded = tapLog.slice(secondBefore).filter(isMcpPost);
    const secondCalls = toolCalls(secondAdded);
    expect(second.shareToken).toBe(first.shareToken);
    expect(second.shareUrl).toBe(first.shareUrl);
    expect(secondCalls).toHaveLength(1);
    expect(secondCalls[0].rpcName).toBe("share_document");
    expect(
      psql(
        `select count(*) from documents where share_token = '${first.shareToken}'`,
      ),
    ).toBe("1");
    assertAccessPair(secondAdded);
    assertNoLaneSecretsOnDisk();
  });
}, 180_000);

test("BFF12-001 AC-2 unshare goes through unshare_document and answers two keys, never share_document with isPublic false", async () => {
  await enqueue(async () => {
    await requireShareHop();
    await deviceMod.unshareDocumentOnDevice(DOC19);
    const minted = await deviceMod.shareDocumentOnDevice(DOC19);
    expect(minted.shareToken).toMatch(MCP_TOKEN);
    expect(rowState(DOC19, false)).toBe(`t|${minted.shareToken}`);

    const firstBefore = tapLog.length;
    const first = await deviceMod.unshareDocumentOnDevice(DOC19);
    const firstAdded = tapLog.slice(firstBefore).filter(isMcpPost);
    const firstCalls = toolCalls(firstAdded);
    expect(Object.keys(first).sort()).toEqual(UNSHARE_KEYS);
    expect(first.documentId).toBe(DOC19);
    expect(first.isPublic).toBe(false);
    expect(Object.hasOwn(first, "shareToken")).toBe(false);
    expect(Object.hasOwn(first, "shareUrl")).toBe(false);
    expect(firstCalls).toHaveLength(1);
    expect(firstCalls[0].rpcName).toBe("unshare_document");
    expect(firstCalls[0].rpcArguments).toEqual({ documentId: DOC19 });
    expect(
      firstAdded.filter((entry) => entry.rpcName === "share_document"),
    ).toHaveLength(0);
    expect(rowState(DOC19, true)).toBe("f|NULL");
    assertAccessPair(firstAdded);

    const second = await deviceMod.unshareDocumentOnDevice(DOC19);
    expect(Object.keys(second).sort()).toEqual(UNSHARE_KEYS);
    expect(second.documentId).toBe(DOC19);
    expect(second.isPublic).toBe(false);
    expect(rowState(DOC19, true)).toBe("f|NULL");
    expect(
      psql(
        `select count(*) from documents where id='${DOC19}' and share_token is not null`,
      ),
    ).toBe("0");
    assertNoLaneSecretsOnDisk();
  });
}, 180_000);

test("BFF12-001 AC-3 shareUrl is the device's bytes under a canonical, a decoy and a deleted PUBLIC_DOCS_ORIGIN", async () => {
  await enqueue(async () => {
    await requireShareHop();
    const legs = [];
    const shareUnder = async () => {
      await deviceMod.unshareDocumentOnDevice(DOC19);
      const before = tapLog.length;
      const result = await deviceMod.shareDocumentOnDevice(DOC19);
      const added = tapLog.slice(before).filter(isMcpPost);
      const call = added.find((entry) => entry.rpcName === "share_document");
      const tapped = tappedShareUrl(call);
      return { result, tapped };
    };
    try {
      expect(proxy.env.PUBLIC_DOCS_ORIGIN).toBe(CANONICAL_ORIGIN);
      legs.push(await shareUnder());

      proxy.env.PUBLIC_DOCS_ORIGIN = DECOY_ORIGIN;
      expect(proxy.env.PUBLIC_DOCS_ORIGIN).toBe(DECOY_ORIGIN);
      legs.push(await shareUnder());

      delete proxy.env.PUBLIC_DOCS_ORIGIN;
      expect(Object.hasOwn(proxy.env, "PUBLIC_DOCS_ORIGIN")).toBe(false);
      expect(envMod.getPublicDocsOrigin()).toBeNull();
      legs.push(await shareUnder());
    } finally {
      proxy.env.PUBLIC_DOCS_ORIGIN = CANONICAL_ORIGIN;
    }

    for (const leg of legs) {
      expect(
        Buffer.compare(
          Buffer.from(leg.result.shareUrl, "utf8"),
          Buffer.from(leg.tapped, "utf8"),
        ),
      ).toBe(0);
      expect(leg.result.shareUrl).toBe(
        `${CANONICAL_ORIGIN}/d/${leg.result.shareToken}`,
      );
      expect(leg.result.shareUrl.length).toBe(70);
      expect(leg.result.shareUrl.startsWith(`${CANONICAL_ORIGIN}/d/mcp-`)).toBe(
        true,
      );
    }

    const source = readFileSync(MCP_SOURCE, "utf8");
    expect(countLiteral(source, "holocrnlib")).toBe(0);
    expect(countLiteral(source, "getPublicDocsOrigin")).toBe(0);
    expect(countLiteral(source, "/d/")).toBe(0);

    expect(proxy.env.PUBLIC_DOCS_ORIGIN).toBe(CANONICAL_ORIGIN);
    const fourth = await deviceMod.shareDocumentOnDevice(DOC19);
    expect(Object.keys(fourth).sort()).toEqual(SHARE_KEYS);
    expect(fourth.shareUrl.startsWith(`${CANONICAL_ORIGIN}/d/mcp-`)).toBe(true);
    expect(fourth.shareUrl.length).toBe(70);
    expect(fileHasNeedle(DECOY_HOST)).toBe(0);
    assertNoLaneSecretsOnDisk();
  });
}, 180_000);

test("BFF12-001 AC-4 a device NOT_FOUND code becomes TRPCError NOT_FOUND and every other isError stays BAD_GATEWAY", async () => {
  await enqueue(async () => {
    const hopOrTool = async (hopName, toolName, args) => {
      const before = tapLog.length;
      const hop = deviceMod[hopName];
      const outcome = await rejectionOf(
        typeof hop === "function"
          ? hop(args.documentId)
          : deviceMod.callDeviceTool(toolName, args),
      );
      return { outcome, added: tapLog.slice(before).filter(isMcpPost) };
    };

    const legA = await hopOrTool("shareDocumentOnDevice", "share_document", {
      documentId: ABSENT,
    });
    const legB = await hopOrTool(
      "unshareDocumentOnDevice",
      "unshare_document",
      {
        documentId: ABSENT,
      },
    );
    const legCBefore = tapLog.length;
    const legC = await rejectionOf(
      typeof deviceMod.shareDocumentOnDevice === "function"
        ? deviceMod.shareDocumentOnDevice(NON_UUID)
        : deviceMod.callDeviceTool("share_document", { documentId: NON_UUID }),
    );
    const legCAdded = tapLog.slice(legCBefore).filter(isMcpPost);
    const legDBefore = tapLog.length;
    const legD = await rejectionOf(
      deviceMod.callDeviceTool("share_document", {}),
    );
    const legDAdded = tapLog.slice(legDBefore).filter(isMcpPost);

    for (const leg of [legA.outcome, legB.outcome, legC, legD]) {
      expect(leg.error).toBeInstanceOf(TRPCError);
      expect(leg.error.cause).toBeUndefined();
      for (const leak of MESSAGE_LEAKS) {
        expect(leg.error.message.includes(leak)).toBe(false);
      }
    }
    expect(legA.outcome.error.code).toBe("NOT_FOUND");
    expect(legA.outcome.error.message).toBe(CALM_NOT_FOUND);
    expect(legB.outcome.error.code).toBe("NOT_FOUND");
    expect(legB.outcome.error.message).toBe(CALM_NOT_FOUND);
    expect(legC.error.code).toBe("BAD_GATEWAY");
    expect(legC.error.message).toBe(CALM_BAD_GATEWAY);
    expect(legD.error.code).toBe("BAD_GATEWAY");
    expect(legD.error.message).toBe(CALM_BAD_GATEWAY);

    const absentCall = toolCalls(legA.added).find(
      (entry) => entry.rpcName === "share_document",
    );
    const absentResult = toolResultFromEntry(absentCall);
    expect(absentResult.isError).toBe(true);
    expect(absentResult.content[0].text).toBe(NOT_FOUND_TEXT);
    expect(Object.hasOwn(absentResult, "structuredContent")).toBe(false);

    for (const added of [legA.added, legB.added, legCAdded, legDAdded]) {
      expect(toolCalls(added).length).toBeGreaterThanOrEqual(1);
    }
    expect(fileHasNeedle(PG_DIAG)).toBe(0);
    expect(fileHasNeedle(NON_UUID)).toBe(0);
    assertNoLaneSecretsOnDisk();
  });
}, 180_000);

test("BFF12-001 AC-5 the inherited read paths answer exactly what they answered before", async () => {
  await enqueue(async () => {
    const listBefore = tapLog.length;
    const list = await deviceMod.fetchDocumentList({
      limit: 20,
      cursor: null,
      filters: {},
    });
    const listCall = tapLog
      .slice(listBefore)
      .find((entry) => entry.rpcName === "list_documents");
    const deviceList = toolResultFromEntry(listCall).structuredContent;
    expect(list.documents.length).toBe(19);
    expect(list.totalCount).toBe(19);
    expect(list.totalCount).toBe(deviceList.totalCount);
    expect(list.nextCursor).toBeNull();
    // Documents 1-19 store research_type NULL (seed-e2e.ts). The device's
    // researchType vocabulary is therefore empty; category and status are
    // not. The BFF must pass the device arrays through, not replace them.
    expect(list.facets).toEqual(deviceList.facets);
    expect(list.facets.category.length).toBeGreaterThan(0);
    expect(list.facets.status.length).toBeGreaterThan(0);
    expect(Array.isArray(list.facets.researchType)).toBe(true);
    expect(list.facets.researchType).toEqual(deviceList.facets.researchType);
    for (const key of ["category", "researchType", "status"]) {
      expect(list.facets[key].every((item) => typeof item === "string")).toBe(
        true,
      );
    }

    const searchBefore = tapLog.length;
    const search = await deviceMod.fetchDocumentSearch({
      query: "inference",
      limit: 10,
      filters: {},
    });
    const searchCall = tapLog
      .slice(searchBefore)
      .find((entry) => entry.rpcName === "hybrid_search");
    const deviceSearch = toolResultFromEntry(searchCall).structuredContent;
    const deviceResults = deviceSearch.results;
    const deviceIds = deviceResults.map((row) =>
      typeof row.documentId === "string" ? row.documentId : row._id,
    );
    // The default 19-document seed writes no passages, so the device's
    // hybrid_search answer is an empty row list. Order is still verbatim.
    expect(search.results.map((row) => row.id)).toEqual(deviceIds);
    expect(search.results.length).toBe(deviceResults.length);
    expect(typeof search.searchMethod).toBe("string");
    expect(search.searchMethod).toBe(deviceSearch.searchMethod);

    const byId = await deviceMod.fetchDocumentById(DOC12);
    expect(byId.id).toBe(DOC12);
    expect(byId.title).toBe(DOC12_TITLE);
    expect(byId.shareToken).toBe(DOC12_TOKEN);
    expect(byId.shareUrl).toBe(`${CANONICAL_ORIGIN}/d/${DOC12_TOKEN}`);

    let absentThrew = false;
    let absentValue = "unset";
    try {
      absentValue = await deviceMod.fetchDocumentById(ABSENT);
    } catch {
      absentThrew = true;
    }
    expect(absentThrew).toBe(false);
    expect(absentValue).toBeNull();

    const empty = await rejectionOf(
      deviceMod.callDeviceTool("get_document", {}),
    );
    expect(empty.error).toBeInstanceOf(TRPCError);
    expect(empty.error.code).toBe("BAD_GATEWAY");
    expect(empty.error.message).toBe(CALM_BAD_GATEWAY);
    expect(empty.error.message.includes("Input validation error")).toBe(false);

    // get_document resolves a non-uuid via resolveDocumentUuid, which
    // returns null without casting. The device answers the same bare null
    // as an absent id — not an isError — so this hop must not throw.
    const nonUuid = await rejectionOf(
      deviceMod.callDeviceTool("get_document", { documentId: NON_UUID }),
    );
    expect(nonUuid.error).toBeNull();
    expect(nonUuid.resolved.content).toEqual([{ type: "text", text: "null" }]);
    expect(Object.hasOwn(nonUuid.resolved, "structuredContent")).toBe(false);

    const absentRaw = await deviceMod.callDeviceTool("get_document", {
      documentId: ABSENT,
    });
    expect(absentRaw.content).toEqual([{ type: "text", text: "null" }]);
    expect(Object.hasOwn(absentRaw, "structuredContent")).toBe(false);
    expect(fileHasNeedle(NON_UUID)).toBe(0);
    expect(fileHasNeedle(PG_DIAG)).toBe(0);
    assertNoLaneSecretsOnDisk();
  });
}, 180_000);

test("BFF12-001 AC-6 a damaged device answer is BAD_GATEWAY, never a guessed default", async () => {
  await enqueue(async () => {
    await requireShareHop();
    const calibrate = async () => {
      tapArm = null;
      await deviceMod.unshareDocumentOnDevice(DOC19);
      const result = await deviceMod.shareDocumentOnDevice(DOC19);
      expect(Object.keys(result).sort()).toEqual(SHARE_KEYS);
      expect(result.shareUrl.startsWith(`${CANONICAL_ORIGIN}/d/mcp-`)).toBe(
        true,
      );
      return result;
    };

    const opening = await calibrate();
    expect(typeof opening.shareUrl).toBe("string");

    for (const arm of [
      "drop-shareUrl",
      "drop-documentId",
      "drop-structuredContent",
      "swap-documentId",
    ]) {
      tapArm = arm;
      try {
        await deviceMod.unshareDocumentOnDevice(DOC19);
        const outcome = await rejectionOf(
          deviceMod.shareDocumentOnDevice(DOC19),
        );
        expect(outcome.resolved).toBeNull();
        expect(outcome.error).toBeInstanceOf(TRPCError);
        expect(outcome.error.code).toBe("BAD_GATEWAY");
        expect(outcome.error.message).toBe(CALM_BAD_GATEWAY);
        expect(outcome.error.code).not.toBe("NOT_FOUND");
      } finally {
        tapArm = null;
      }
      const landed = rowState(DOC19, false);
      expect(landed.startsWith("t|mcp-")).toBe(true);
    }

    const closing = await calibrate();
    expect(closing.shareUrl.length).toBe(70);
    expect(rowState(DOC19, false).startsWith("t|mcp-")).toBe(true);
    assertNoLaneSecretsOnDisk();
  });
}, 180_000);
