// LIB11-007 — BFF device-hop lane (mcp-011): every Worker-to-device /mcp
// request carries the Cloudflare Access pair beside the web key, and every
// tools/call goes through one callDeviceTool.
//
// bff-003's boot shape (the private-stack precedent), re-provisioned
// run-scoped with a lane-local HEADER-NAME tap in front of the wire capture:
//  - a run-scoped PRIVATE Postgres 18 cluster (database holocron_nonprod —
//    never the shared :5432 instance) seeded by the REAL
//    `holo seed:e2e --reset --json` entrypoint (self-reports documents: 19);
//  - the REAL Hono origin behind the REAL wire-capture fixture AND a
//    lane-local pass-through tap — BFF → tap → wire capture → origin. The
//    tap forwards every request and every streamed response byte unchanged
//    and records, per request, ONLY the method, the path and the lowercase
//    NAMES of the headers present (never a value — the credential rule);
//  - wrangler's local platform (getPlatformProxy → workerd + real sqlite D1)
//    with the BetterAuth migrations, the operator signed in through the REAL
//    mounted /api/auth routes;
//  - the REAL mounted /api/trpc/[trpc] route handler driven over real HTTP.
//
// The Worker env binds lane-scoped ACCESS PLACEHOLDERS (never a real Access
// token, never a product secret): CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_
// SECRET. The local origin ignores them; the tap proves they ride the wire
// by NAME only. No credential value is ever recorded, logged, returned or
// asserted — the lane FAILS if a placeholder value or the lane web key
// appears anywhere under the evidence directory.
//
// AC-4 (the unbound legs) mutates the live proxy.env between legs and
// restores in finally — the bff-010 setOriginBaseUrl precedent. AC-6 repoints
// ORIGIN_BASE_URL at a loopback port the lane allocated and closed, then
// restores.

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

const OPERATOR_EMAIL = "operator@holocron.local";
// Run-scoped lane fixtures — the .dev.vars equivalent (never product secrets,
// never a real Access token, never asserted against a real identity).
const OPERATOR_PASSWORD = "mcp-011-operator-password-9e4a";
const LANE_WEB_KEY = "mcp-011-lane-web-key-not-a-product-secret";
const LANE_ACCESS_ID = "mcp-011-lane-access-id-not-a-product-secret";
const LANE_ACCESS_SECRET = "mcp-011-lane-access-secret-not-a-product-secret";
// The credential rule: no evidence file may carry any of these VALUES.
const LANE_SECRET_LITERALS = [LANE_ACCESS_ID, LANE_ACCESS_SECRET, LANE_WEB_KEY];
const LANE_VARS_TEMPLATE = {
  BETTER_AUTH_SECRET: "mcp-011-lane-secret-not-a-product-secret",
  BETTER_AUTH_URL: "https://docs.holocrnlib.com",
  AUTH_ALLOW_BOOTSTRAP: "1",
  HOLO_KEY_WEB: LANE_WEB_KEY,
};
// The deterministic seed ids (seed-e2e.ts docId()/e2eUuid() derivation).
const DOC12_ID = "00000000-0000-4000-8000-b0000000000c";
const ABSENT_DOCUMENT_ID = "00000000-0000-4000-8000-b000000000ff";
const DOC12_TITLE = "Edge Inference Cost Curves";
const EXPECTED_SEED = { documents: 19, document_assets: 6 };

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const EVIDENCE_DIR = path.join(repoRoot, ".tmp", "LIB11-007");
const TAP_LOG_PATH = path.join(EVIDENCE_DIR, "tap.jsonl");

// The device stack needs Postgres 18 (the platform's pgvector migration is
// built against it). Same convention as bff-003 / bff-010.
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
const SEED_DEADLINE_MS = 300_000;

let laneDir;
let proxy;
let laneServer;
let sessionCookieHeader;
let laneBaseUrl;
let wirePort;
let originHealthUrl;
let tapPort;
let tapServer;
const TAP_UPSTREAM = () => `http://127.0.0.1:${wirePort}`;
let tapOriginBaseUrl;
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

async function driveTrpc(procedure, body, cookieHeader) {
  const headers = { "content-type": "application/json" };
  if (cookieHeader) headers.cookie = cookieHeader;
  return fetch(`${laneBaseUrl}/api/trpc/${procedure}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

// ── the tap log: method, path and header NAMES only ──────────────────────

function tapEntries() {
  if (!existsSync(TAP_LOG_PATH)) return [];
  return readFileSync(TAP_LOG_PATH, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
}

/** POST entries on the /mcp channel (initialize, notifications, tools/call). */
function tapMcpPosts() {
  return tapEntries().filter(
    (entry) =>
      entry.method === "POST" &&
      typeof entry.path === "string" &&
      entry.path.split("?")[0] === "/mcp",
  );
}

function tapHealthEntries() {
  return tapEntries().filter(
    (entry) =>
      entry.method === "GET" &&
      typeof entry.path === "string" &&
      entry.path.split("?")[0] === "/health",
  );
}

function carries(entry, headerName) {
  return (
    Array.isArray(entry.headerNames) && entry.headerNames.includes(headerName)
  );
}

/**
 * Recursively counts occurrences of any lane credential VALUE under the
 * evidence directory. The credential rule: the total must be 0 — the tap
 * records header NAMES only, and no evidence payload ever embeds a value.
 */
function secretLeakCount(dir = EVIDENCE_DIR) {
  let total = 0;
  if (!existsSync(dir)) return 0;
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      total += secretLeakCount(full);
      continue;
    }
    const text = readFileSync(full, "utf8");
    for (const literal of LANE_SECRET_LITERALS) {
      let idx = text.indexOf(literal);
      while (idx !== -1) {
        total += 1;
        idx = text.indexOf(literal, idx + literal.length);
      }
    }
  }
  return total;
}

/** Repoints a live proxy.env binding (env.server.ts reads per call). */
function setBinding(name, value) {
  if (value === null) {
    delete proxy.env[name];
  } else {
    proxy.env[name] = value;
  }
}

// ── lane boot ────────────────────────────────────────────────────────────

beforeAll(async () => {
  laneDir = mkdtempSync(path.join(tmpdir(), "mcp011-lane-"));
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  // Run scope: the tap log starts empty every lane boot (wire-capture rule).
  writeFileSync(TAP_LOG_PATH, "");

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
    throw new Error(`createdb failed: ${createdb.stderr?.slice(-400)}`);
  }
  const databaseUrl = `postgres://postgres@127.0.0.1:${pgPort}/holocron_nonprod`;

  // 2. Real seed entrypoint against the private cluster.
  const originPort = allocatePort();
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

  // 5. The lane-local HEADER-NAME tap (BFF → tap → wire capture → origin):
  //    observation-only pass-through. It forwards every request and every
  //    streamed response byte unchanged and records, per request, ONLY the
  //    method, the path and the lowercase NAMES of the headers present.
  tapServer = http.createServer((request, response) => {
    const headerNames = Object.keys(request.headers).map((key) =>
      key.toLowerCase(),
    );
    // One record per request, appended after the upstream answers (so the
    // entry also carries the upstream status and response header NAMES) and
    // BEFORE the response is forwarded — never a credential VALUE.
    const record = (upstreamStatus, responseHeaderNames) => {
      try {
        writeFileSync(
          TAP_LOG_PATH,
          `${JSON.stringify({
            ts: new Date().toISOString(),
            method: request.method,
            path: request.url,
            headerNames,
            upstreamStatus,
            responseHeaderNames,
          })}\n`,
          { flag: "a" },
        );
      } catch {
        // A dropped record must never break the forwarded byte stream.
      }
    };
    const requestChunks = [];
    request.on("data", (chunk) => requestChunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(requestChunks);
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
      fetch(`${TAP_UPSTREAM()}${request.url}`, {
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
          // Bun's fetch Headers exposes NO enumerable own properties —
          // Object.entries/keys return [] — so the entries() iterator is the
          // only correct read. And Bun decompresses the body transparently,
          // so content-encoding/content-length describe the upstream bytes,
          // not the re-served stream; node re-frames the response itself.
          // Names only are recorded — never a value.
          const responseHeaderNames = [...upstream.headers.entries()].map(
            ([key]) => key.toLowerCase(),
          );
          record(upstream.status, responseHeaderNames);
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
          record(null, []);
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
  tapOriginBaseUrl = `http://127.0.0.1:${tapPort}`;

  // 6. Real workerd-local D1 + real BetterAuth (bff-003 shape).
  proxy = await getPlatformProxy({
    configPath: path.join(webRoot, "wrangler.jsonc"),
    persist: { path: path.join(laneDir, "state") },
  });
  const LANE_VARS = {
    ...LANE_VARS_TEMPLATE,
    // The app path's origin is the TAP — every BFF device hop is observable.
    ORIGIN_BASE_URL: tapOriginBaseUrl,
    // The lane-scoped Access placeholders (never a real token): the pair the
    // Worker must carry beside the bearer on every /mcp request.
    CF_ACCESS_CLIENT_ID: LANE_ACCESS_ID,
    CF_ACCESS_CLIENT_SECRET: LANE_ACCESS_SECRET,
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
    name: "mcp011-workerd-platform",
    setup(build) {
      build.module("cloudflare:workers", () => ({
        exports: { env: proxy.env },
        loader: "object",
      }));
      build.module("server-only", () => ({ exports: {}, loader: "object" }));
    },
  });

  // 7. The REAL mounted route handlers over a real loopback HTTP server.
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

  // 8. Operator bootstrap + sign-in through the REAL /api/auth endpoints.
  const trustedOrigin = LANE_VARS.BETTER_AUTH_URL;
  const signUp = await fetch(`${laneBaseUrl}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: trustedOrigin },
    body: JSON.stringify({
      email: OPERATOR_EMAIL,
      password: OPERATOR_PASSWORD,
      name: "MCP-011 Operator",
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
    seeded: {
      documents: seedReport.documents,
      document_assets: seedReport.document_assets,
    },
    originHealth: originHealthUrl,
    tapObservedBootRequests: tapEntries().length,
    signedInAs: OPERATOR_EMAIL,
    cookieMinted: sessionCookieHeader.split("=")[0],
    accessPairBound: true,
  });
}, 600_000);

afterAll(async () => {
  if (laneServer) laneServer.stop(true);
  if (proxy) await proxy.dispose();
  killChildren();
  if (tapServer) tapServer.close();
  if (laneDir && process.env.LIB11_007_KEEP_LANE_DIR !== "1") {
    rmSync(laneDir, { recursive: true, force: true });
  }
});

// ── AC-1 — every /mcp request carries the Access pair beside the bearer ──

test("LIB11-007 AC-1 every Worker-to-device /mcp request carries the Access pair beside the bearer", async () => {
  const mcpBefore = tapMcpPosts().length;

  const response = await driveTrpc("documents.list", {}, sessionCookieHeader);
  const rawText = await response.text();

  expect(response.status).toBe(200);
  const body = JSON.parse(rawText);
  const data = body.result?.data;
  expect(data).toBeDefined();
  // documents: 19 — the real seeded archive, never an empty rows array.
  expect(Array.isArray(data.documents)).toBe(true);
  expect(data.documents).toHaveLength(19);
  expect(data.documents).not.toEqual([]);

  const entries = tapMcpPosts().slice(mcpBefore);
  // The real initialize + tools/call round trip crossed the tap.
  expect(entries.length).toBeGreaterThanOrEqual(2);

  // Every /mcp entry carries all three credential header NAMES.
  const missingPair = entries.filter(
    (entry) =>
      !carries(entry, "cf-access-client-id") ||
      !carries(entry, "cf-access-client-secret") ||
      !carries(entry, "authorization"),
  );
  expect(missingPair).toHaveLength(0);
  // The pre-change signature was bearer-only: 0 entries carried the pair.
  const withAccessId = entries.filter((entry) =>
    carries(entry, "cf-access-client-id"),
  );
  expect(withAccessId.length).toBe(entries.length);
  expect(withAccessId.length).toBeGreaterThan(0);

  // The credential rule: no lane credential VALUE reaches any evidence file.
  const leaks = secretLeakCount();
  expect(leaks).toBe(0);
  // The tap log carries NAMES only: the secret literal never appears in it.
  expect(readFileSync(TAP_LOG_PATH, "utf8")).not.toContain("secret=");

  writeEvidence("ac1-mcp-headers.json", {
    status: response.status,
    rows: data.documents.length,
    mcpPostsBefore: mcpBefore,
    mcpPostDelta: entries.length,
    everyEntryCarriesPair: missingPair.length === 0,
    entriesWithAccessId: withAccessId.length,
    credentialValueLeaks: leaks,
  });
}, 120_000);

// ── AC-2 — the device.status probe still carries the Access pair ─────────

test("LIB11-007 AC-2 the device.status probe still carries the Access pair", async () => {
  const healthBefore = tapHealthEntries().length;

  const response = await driveTrpc("device.status", {}, sessionCookieHeader);
  const rawText = await response.text();
  expect(response.status).toBe(200);

  const body = JSON.parse(rawText);
  const data = body.result?.data;
  expect(data).toBeDefined();
  expect(data.reachable).toBe(true);
  expect(["ok", "degraded"]).toContain(data.state);
  expect(data.state).not.toBe("auth_failed");

  const entries = tapHealthEntries().slice(healthBefore);
  expect(entries).toHaveLength(1);
  expect(carries(entries[0], "cf-access-client-id")).toBe(true);
  expect(carries(entries[0], "cf-access-client-secret")).toBe(true);

  writeEvidence("ac2-health-headers.json", {
    status: response.status,
    reachable: data.reachable,
    state: data.state,
    healthEntries: entries.length,
    healthCarriesPair:
      carries(entries[0], "cf-access-client-id") &&
      carries(entries[0], "cf-access-client-secret"),
  });
}, 120_000);

// ── AC-3 — a cookie-less list is refused with zero device hops ───────────

test("LIB11-007 AC-3 a cookie-less list is refused with zero device hops", async () => {
  // Signed-in calibration: proves the counter is live before any zero.
  const calBefore = tapMcpPosts().length;
  const calibration = await driveTrpc(
    "documents.list",
    {},
    sessionCookieHeader,
  );
  expect(calibration.status).toBe(200);
  const calDelta = tapMcpPosts().length - calBefore;
  expect(calDelta).toBeGreaterThanOrEqual(2);

  const before = tapMcpPosts().length;
  const response = await driveTrpc("documents.list", {}, null);
  const rawText = await response.text();
  const delta = tapMcpPosts().length - before;

  expect(response.status).toBe(401);
  const body = JSON.parse(rawText);
  expect(body.error?.data?.code).toBe("UNAUTHORIZED");
  expect(body.result).toBeUndefined();
  // No archive rows leak into the refusal.
  expect(rawText).not.toContain(DOC12_TITLE);
  // A rejected caller spends no device hop.
  expect(delta).toBe(0);

  writeEvidence("ac3-cookie-less-401.json", {
    calibration: { status: calibration.status, mcpPostDelta: calDelta },
    refusal: {
      status: response.status,
      code: body.error?.data?.code,
      mcpPostDelta: delta,
      noRowsInBody: !rawText.includes(DOC12_TITLE),
    },
  });
}, 120_000);

// ── AC-4 — a missing or partial pair sends the bearer alone ──────────────

test("LIB11-007 AC-4 a missing or partial pair sends the bearer alone", async () => {
  // Leg 1: partial pair — only CF_ACCESS_CLIENT_ID bound.
  setBinding("CF_ACCESS_CLIENT_SECRET", null);
  let leg1;
  try {
    const before = tapMcpPosts().length;
    const res = await driveTrpc("documents.list", {}, sessionCookieHeader);
    const raw = await res.text();
    leg1 = { status: res.status, raw, entries: tapMcpPosts().slice(before) };
  } finally {
    setBinding("CF_ACCESS_CLIENT_SECRET", LANE_ACCESS_SECRET);
  }

  expect(leg1.status).toBe(200);
  const leg1Body = JSON.parse(leg1.raw);
  expect(leg1Body.result?.data?.documents).toHaveLength(19);
  expect(leg1.entries.length).toBeGreaterThanOrEqual(2);
  for (const entry of leg1.entries) {
    expect(carries(entry, "authorization")).toBe(true);
    expect(carries(entry, "cf-access-client-id")).toBe(false);
    expect(carries(entry, "cf-access-client-secret")).toBe(false);
  }

  // Leg 2: no pair at all — both halves deleted.
  setBinding("CF_ACCESS_CLIENT_SECRET", null);
  setBinding("CF_ACCESS_CLIENT_ID", null);
  let leg2;
  try {
    const before = tapMcpPosts().length;
    const res = await driveTrpc("documents.list", {}, sessionCookieHeader);
    const raw = await res.text();
    leg2 = { status: res.status, raw, entries: tapMcpPosts().slice(before) };
  } finally {
    setBinding("CF_ACCESS_CLIENT_ID", LANE_ACCESS_ID);
    setBinding("CF_ACCESS_CLIENT_SECRET", LANE_ACCESS_SECRET);
  }

  expect(leg2.status).toBe(200);
  const leg2Body = JSON.parse(leg2.raw);
  expect(leg2Body.result?.data?.documents).toHaveLength(19);
  expect(leg2.entries.length).toBeGreaterThanOrEqual(2);
  for (const entry of leg2.entries) {
    expect(carries(entry, "authorization")).toBe(true);
    expect(carries(entry, "cf-access-client-id")).toBe(false);
    expect(carries(entry, "cf-access-client-secret")).toBe(false);
  }
  // A missing pair is never treated as misconfiguration.
  expect(leg1.raw).not.toContain("The device connection is not configured");
  expect(leg2.raw).not.toContain("The device connection is not configured");

  writeEvidence("ac4-unbound-legs.json", {
    partialPair: {
      status: leg1.status,
      rows: leg1Body.result?.data?.documents.length,
      mcpEntries: leg1.entries.length,
      anyCfAccessName: leg1.entries.some(
        (entry) =>
          carries(entry, "cf-access-client-id") ||
          carries(entry, "cf-access-client-secret"),
      ),
    },
    noPair: {
      status: leg2.status,
      rows: leg2Body.result?.data?.documents.length,
      mcpEntries: leg2.entries.length,
      anyCfAccessName: leg2.entries.some(
        (entry) =>
          carries(entry, "cf-access-client-id") ||
          carries(entry, "cf-access-client-secret"),
      ),
    },
  });
}, 120_000);

// ── AC-5 — callDeviceTool returns the raw answer, classifies only isError ─

test("LIB11-007 AC-5 callDeviceTool returns the raw answer and classifies only isError", async () => {
  const mod = await import("../../server/device/mcp.ts");
  const callDeviceTool = mod.callDeviceTool;
  // The RED signature: the helper is absent until the extraction lands.
  expect(typeof callDeviceTool).toBe("function");

  const mcpBefore = tapMcpPosts().length;

  // 1. Document 12 — resolves with the device's structuredContent.
  const found = await callDeviceTool("get_document", { documentId: DOC12_ID });
  expect(found.structuredContent?.documentId).toBe(DOC12_ID);
  expect(found.structuredContent?.title).toBe(DOC12_TITLE);

  // 2. An absent uuid — resolves WITHOUT throwing to the bare null text,
  //    no structuredContent key (LIB11-001 maps this shape to NOT_FOUND).
  const absent = await callDeviceTool("get_document", {
    documentId: ABSENT_DOCUMENT_ID,
  });
  expect(absent.content).toEqual([{ type: "text", text: "null" }]);
  expect(Object.hasOwn(absent, "structuredContent")).toBe(false);

  // 3. An invalid call — rejects with the classified calm literal.
  let rejected;
  try {
    await callDeviceTool("get_document", {});
  } catch (error) {
    rejected = error;
  }
  expect(rejected).toBeInstanceOf(TRPCError);
  expect(rejected.code).toBe("BAD_GATEWAY");
  expect(rejected.message).toBe("The device sent a response we could not read");
  // No device diagnostic leaks into the rejected message.
  expect(rejected.message).not.toContain("Input validation error");

  // All three calls hopped the real device through the tap, pair attached.
  const entries = tapMcpPosts().slice(mcpBefore);
  expect(entries.length).toBeGreaterThanOrEqual(6);
  for (const entry of entries) {
    expect(carries(entry, "cf-access-client-id")).toBe(true);
    expect(carries(entry, "cf-access-client-secret")).toBe(true);
  }

  writeEvidence("ac5-call-device-tool.json", {
    found: {
      documentId: found.structuredContent?.documentId,
      title: DOC12_TITLE,
    },
    absent: {
      content: absent.content,
      hasStructuredContent: Object.hasOwn(absent, "structuredContent"),
    },
    rejected: { code: rejected.code, message: rejected.message },
    mcpPostDelta: entries.length,
    everyEntryCarriesPair: true,
  });
}, 120_000);

// ── AC-6 — a refused connection is SERVICE_UNAVAILABLE, never empty 200 ──

test("LIB11-007 AC-6 a refused connection is SERVICE_UNAVAILABLE, never an empty archive", async () => {
  // A loopback port the lane allocated and closed — no listener.
  const closedPort = allocatePort();
  setBinding("ORIGIN_BASE_URL", `http://127.0.0.1:${closedPort}`);
  let refusedRaw;
  let refusedStatus;
  try {
    const res = await driveTrpc("documents.list", {}, sessionCookieHeader);
    refusedStatus = res.status;
    refusedRaw = await res.text();
  } finally {
    setBinding("ORIGIN_BASE_URL", tapOriginBaseUrl);
  }

  expect(refusedStatus).toBe(503);
  const refusedBody = JSON.parse(refusedRaw);
  expect(refusedBody.error?.data?.code).toBe("SERVICE_UNAVAILABLE");
  expect(refusedBody.error?.message).toBe("The device is not answering");
  expect(refusedBody.result).toBeUndefined();
  // No transport internals leak: no errno, no port number.
  expect(refusedRaw).not.toContain("ECONNREFUSED");
  expect(refusedRaw).not.toContain(String(closedPort));

  // Restored: the real archive answers again — no residue from the refusal.
  const restored = await driveTrpc("documents.list", {}, sessionCookieHeader);
  expect(restored.status).toBe(200);
  const restoredBody = await restored.json();
  expect(restoredBody.result?.data?.documents).toHaveLength(19);

  writeEvidence("ac6-origin-closed.json", {
    refused: {
      status: refusedStatus,
      code: refusedBody.error?.data?.code,
      message: refusedBody.error?.message,
    },
    restored: {
      status: restored.status,
      rows: restoredBody.result?.data?.documents.length,
    },
  });
}, 120_000);
