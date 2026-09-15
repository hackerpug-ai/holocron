// SHELL08-001 — device-failure taxonomy lane (bff-005): device.status probe +
// classified documents.list rejections over the real device stack.
//
// bff-003's boot shape, re-provisioned run-scoped (SHELL08-001):
//  - a run-scoped PRIVATE Postgres 18 cluster (never the shared :5432
//    holocron_nonprod — the e2e seed collision rule) seeded by the REAL
//    `holo seed:e2e --reset --json` entrypoint (self-reports documents: 19);
//  - the REAL Hono origin behind the REAL wire-capture fixture;
//  - wrangler's local platform (getPlatformProxy → workerd + real sqlite D1)
//    with the BetterAuth migrations, operator signed in through the REAL
//    mounted /api/auth routes;
//  - the REAL mounted /api/trpc/[trpc] route handler driven over real HTTP.
//
// Per-failure transports are REAL, never mocked (the task's NEVER list): a
// dead port (bound then released → ECONNREFUSED), a real black-hole TCP
// listener (accepts, never answers — the local hanging-tunnel equivalent),
// a real loopback degraded-health responder, and the LIVE deployed zone
// https://origin-docs.holocrnlib.com whose unauthenticated /health answers
// 403 text/html (Cloudflare Access). ORIGIN_BASE_URL is repointed per case
// by mutating the proxy env — env.server.ts reads it per request.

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

const OPERATOR_EMAIL = "operator@holocron.local";
// Run-scoped lane fixtures — the .dev.vars equivalent (never product secrets,
// never asserted against a real identity).
const OPERATOR_PASSWORD = "bff-005-operator-password-8a2e";
const LANE_WEB_KEY = "bff-005-lane-web-key-not-a-product-secret";
const LANE_VARS_TEMPLATE = {
  BETTER_AUTH_SECRET: "bff-005-lane-secret-not-a-product-secret",
  BETTER_AUTH_URL: "https://docs.holocrnlib.com",
  AUTH_ALLOW_BOOTSTRAP: "1",
  HOLO_KEY_WEB: LANE_WEB_KEY,
};
// The deployed zone's real unauthenticated /health answer — the auth_failed
// transport input (gate step 2's curl verifies it stays exactly this).
const DEPLOYED_ZONE_BASE_URL = "https://origin-docs.holocrnlib.com";
const EXPECTED_SEED = { documents: 19, document_assets: 6 };
const PROBE_BUDGET_MS = 3_500; // the 3s abort plus observed overhead
const DEVICE_BUDGET_FLOOR_MS = 9_000; // the 10s DEVICE_TIMEOUT_MS budget

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");

// The device stack needs Postgres 18 (the platform's pgvector migration is
// built against it). Same convention as bff-003 / install-launchd.sh.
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
let wireLogPath;
let originHealthUrl;
let wirePort;
let deadPort;
let blackholeServer;
let blackholePort;
let degradedServer;
let degradedPort;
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
  const dir = process.env.SHELL08_001_EVIDENCE_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, name), `${JSON.stringify(payload, null, 2)}\n`);
}

function wireEntries(pathName) {
  if (!existsSync(wireLogPath)) return [];
  return readFileSync(wireLogPath, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line))
    .filter(
      (entry) =>
        typeof entry.path === "string" && entry.path.split("?")[0] === pathName,
    );
}

function healthWireEntries() {
  return wireEntries("/health");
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

// ── lane boot ────────────────────────────────────────────────────────────

beforeAll(async () => {
  laneDir = mkdtempSync(path.join(tmpdir(), "bff005-lane-"));

  // 0. The failure transports, provisioned before anything can point at them.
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
  degradedServer = http.createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({ status: "degraded", failing_dependency: "fleet" }),
    );
  });
  degradedPort = await new Promise((resolve) => {
    degradedServer.listen(0, "127.0.0.1", () =>
      resolve(degradedServer.address().port),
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
  const seedPort = allocatePort(); // the lane origin's port, decided before seeding
  const laneOriginUrl = `http://127.0.0.1:${seedPort}`;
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
  const originPort = allocatePort();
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

  // 5. Real workerd-local D1 + real BetterAuth (bff-003 shape).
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
    name: "bff005-workerd-platform",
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
      name: "BFF-005 Operator",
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
    deadPort,
    blackholePort,
    degradedPort,
    signedInAs: OPERATOR_EMAIL,
    cookieMinted: sessionCookieHeader.split("=")[0],
  });
}, 600_000);

afterAll(async () => {
  if (laneServer) laneServer.stop(true);
  if (proxy) await proxy.dispose();
  killChildren();
  if (blackholeServer) blackholeServer.close();
  if (degradedServer) degradedServer.close();
  if (laneDir && process.env.SHELL08_005_KEEP_LANE_DIR !== "1") {
    rmSync(laneDir, { recursive: true, force: true });
  }
});

// ── AC-1 — dead-port probe resolves unreachable with measured latencyMs ──

test("SHELL08-001/dead-port probe resolves unreachable with measured latencyMs", async () => {
  setOriginBaseUrl(`http://127.0.0.1:${deadPort}`);

  const response = await driveTrpc("device.status", {}, sessionCookieHeader);
  const rawText = await response.text();

  try {
    expect(response.status).toBe(200);
    expect(rawText).not.toContain('"error"');

    const body = JSON.parse(rawText);
    const data = body.result?.data;
    expect(data).toBeDefined();

    expect(data.reachable).toBe(false);
    expect(data.state).toBe("unreachable");
    expect(typeof data.latencyMs).toBe("number");
    expect(data.latencyMs).toBeGreaterThanOrEqual(0);
    // A canned-instant stub answers 0; the real refused connect does not.
    expect(data.latencyMs).toBeGreaterThan(0);
    expect(typeof data.checkedAt).toBe("string");
    expect(data.checkedAt.startsWith("20")).toBe(true);
    expect(data.checkedAt).toContain("T");

    writeEvidence("ac1-dead-port-unreachable.json", {
      url: `${laneBaseUrl}/api/trpc/device.status`,
      originBaseUrl: `http://127.0.0.1:${deadPort}`,
      status: response.status,
      reachable: data.reachable,
      state: data.state,
      latencyMs: data.latencyMs,
      checkedAt: data.checkedAt,
    });
  } finally {
    setOriginBaseUrl(healthyOriginBaseUrl());
  }
}, 20_000);

// ── AC-2 — black-hole budget split ───────────────────────────────────────

test("SHELL08-001/black-hole budget split — probe <=3500ms, documents.list TIMEOUT >=9000ms", async () => {
  setOriginBaseUrl(`http://127.0.0.1:${blackholePort}`);

  const t0 = Date.now();
  let probeWallMs = null;
  let listWallMs = null;
  let probeBody = null;
  let listBody = null;
  await Promise.all([
    (async () => {
      const res = await driveTrpc("device.status", {}, sessionCookieHeader);
      probeWallMs = Date.now() - t0;
      probeBody = await res.json();
    })(),
    (async () => {
      const res = await driveTrpc("documents.list", {}, sessionCookieHeader);
      listWallMs = Date.now() - t0;
      listBody = await res.json();
    })(),
  ]);

  try {
    const probeData = probeBody.result?.data;
    expect(probeData).toBeDefined();
    expect(probeData.state).toBe("unreachable");
    expect(probeData.reachable).toBe(false);
    expect(probeData.latencyMs).toBeGreaterThan(0);
    expect(probeData.latencyMs).toBeLessThanOrEqual(PROBE_BUDGET_MS);
    // The probe never shares the documents 10s budget.
    expect(probeWallMs).toBeLessThan(DEVICE_BUDGET_FLOOR_MS);

    const listError = listBody.error;
    expect(listError).toBeDefined();
    expect(listError?.data?.code).toBe("TIMEOUT");
    expect(listError?.data?.code).not.toBe("SERVICE_UNAVAILABLE");
    expect(listError?.data?.code).not.toBe("INTERNAL_SERVER_ERROR");
    expect(listBody.result).toBeUndefined();
    expect(listWallMs).toBeGreaterThanOrEqual(DEVICE_BUDGET_FLOOR_MS);

    writeEvidence("ac2-black-hole-budget-split.json", {
      blackholePort,
      probe: {
        state: probeData.state,
        reachable: probeData.reachable,
        latencyMs: probeData.latencyMs,
        wallMs: probeWallMs,
      },
      list: {
        code: listError?.data?.code,
        httpStatus: listError?.data?.httpStatus,
        message: listError?.message,
        wallMs: listWallMs,
        hasResult: listBody.result !== undefined,
      },
    });
  } finally {
    setOriginBaseUrl(healthyOriginBaseUrl());
  }
}, 30_000);

// ── AC-3 — deployed-zone 403 text/html resolves auth_failed ─────────────

test("SHELL08-001/deployed-zone 403 text/html resolves auth_failed", async () => {
  // Case 1 — the REAL deployed zone, no Access credentials in the lane env
  // (the operator-visible refusal, gate step 2's live transport input).
  setOriginBaseUrl(DEPLOYED_ZONE_BASE_URL);

  const statusRes = await driveTrpc("device.status", {}, sessionCookieHeader);
  const statusRaw = await statusRes.text();

  try {
    expect(statusRes.status).toBe(200);
    const statusBody = JSON.parse(statusRaw);
    const statusData = statusBody.result?.data;
    expect(statusData).toBeDefined();
    expect(statusData.state).toBe("auth_failed");
    expect(statusData.state).not.toBe("unreachable");
    expect(statusData.state).not.toBe("degraded");
    expect(statusData.reachable).toBe(false);
    expect(statusData.latencyMs).toBeGreaterThan(0);

    const listRes = await driveTrpc("documents.list", {}, sessionCookieHeader);
    const listRaw = await listRes.text();
    const listBody = JSON.parse(listRaw);
    expect(listBody.error).toBeDefined();
    expect(listBody.error?.data?.code).toBe("BAD_GATEWAY");
    expect(listBody.error?.message).toBe("The device refused this connection");

    // No Access page fragment, zone URL, or header name in either payload
    // (the envelope's own httpStatus/path keys are metadata, not leaks).
    for (const raw of [statusRaw, listRaw]) {
      const lowered = raw.toLowerCase();
      expect(lowered).not.toContain("origin-docs");
      expect(lowered).not.toContain("holocrnlib");
      expect(lowered).not.toContain("cf-access");
      expect(lowered).not.toContain("cloudflare");
      expect(lowered).not.toContain("text/html");
      expect(lowered).not.toContain("cf-access-client");
    }

    writeEvidence("ac3-deployed-zone-auth-failed.json", {
      zoneHealth: `${DEPLOYED_ZONE_BASE_URL}/health`,
      deviceStatus: {
        status: statusRes.status,
        state: statusData.state,
        reachable: statusData.reachable,
        latencyMs: statusData.latencyMs,
      },
      documentsList: {
        code: listBody.error?.data?.code,
        httpStatus: listBody.error?.data?.httpStatus,
        message: listBody.error?.message,
      },
    });
  } finally {
    setOriginBaseUrl(healthyOriginBaseUrl());
  }

  // Case 2 — ORIGIN_BASE_URL unset in the lane env: the same auth_failed
  // resolution (a missing binding is an answered-and-refused world, not a
  // sleeping machine).
  setOriginBaseUrl(null);
  try {
    const unsetRes = await driveTrpc("device.status", {}, sessionCookieHeader);
    const unsetRaw = await unsetRes.text();

    expect(unsetRes.status).toBe(200);
    expect(unsetRaw).not.toContain('"error"');
    const unsetBody = JSON.parse(unsetRaw);
    const unsetData = unsetBody.result?.data;
    expect(unsetData).toBeDefined();
    expect(unsetData.state).toBe("auth_failed");
    expect(unsetData.state).not.toBe("unreachable");
    expect(unsetData.reachable).toBe(false);
    expect(unsetData.latencyMs).toBeGreaterThan(0);

    writeEvidence("ac3-unset-origin-auth-failed.json", {
      status: unsetRes.status,
      state: unsetData.state,
      reachable: unsetData.reachable,
      latencyMs: unsetData.latencyMs,
    });
  } finally {
    setOriginBaseUrl(healthyOriginBaseUrl());
  }
}, 30_000);

// ── AC-4 — degraded-but-reachable ────────────────────────────────────────

test("SHELL08-001/failing_dependency answers degraded reachable true", async () => {
  setOriginBaseUrl(`http://127.0.0.1:${degradedPort}`);

  try {
    const response = await driveTrpc("device.status", {}, sessionCookieHeader);
    const rawText = await response.text();

    expect(response.status).toBe(200);
    expect(rawText).not.toContain('"error"');

    const body = JSON.parse(rawText);
    const data = body.result?.data;
    expect(data).toBeDefined();

    expect(data.reachable).toBe(true);
    expect(data.state).toBe("degraded");
    expect(data.state).not.toBe("unreachable");
    expect(data.state).not.toBe("auth_failed");
    expect(typeof data.latencyMs).toBe("number");
    expect(data.latencyMs).toBeGreaterThan(0);

    writeEvidence("ac4-degraded-reachable.json", {
      degradedOrigin: `http://127.0.0.1:${degradedPort}`,
      status: response.status,
      reachable: data.reachable,
      state: data.state,
      latencyMs: data.latencyMs,
    });
  } finally {
    setOriginBaseUrl(healthyOriginBaseUrl());
  }
}, 20_000);

// ── AC-5 — documents.list dead port → SERVICE_UNAVAILABLE ───────────────

test("SHELL08-001/documents.list dead-port rejects SERVICE_UNAVAILABLE never a 200 empty array", async () => {
  // Calibrate against the HEALTHY origin first: the real 19-document seed.
  const healthy = await driveTrpc("documents.list", {}, sessionCookieHeader);
  const healthyBody = await healthy.json();
  expect(healthy.status).toBe(200);
  expect(healthyBody.result?.data?.documents?.length).toBe(
    EXPECTED_SEED.documents,
  );

  // Now the dead port.
  setOriginBaseUrl(`http://127.0.0.1:${deadPort}`);
  try {
    const response = await driveTrpc("documents.list", {}, sessionCookieHeader);
    const rawText = await response.text();

    expect(response.status).toBe(503);
    expect(response.status).not.toBe(200);

    const body = JSON.parse(rawText);
    expect(body.error).toBeDefined();
    expect(body.error?.data?.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.error?.data?.code).not.toBe("INTERNAL_SERVER_ERROR");
    expect(body.error?.message).toBe("The device is not answering");
    // The forbidden masquerade (FR-BFF-08): no documents key, no result.
    // (The envelope's "path":"documents.list" metadata is not a documents
    // payload — the quoted `"documents"` key is what must never appear.)
    expect(body.result).toBeUndefined();
    expect(rawText).not.toContain('"documents"');
    // No device internals: no URL, no errno.
    expect(rawText).not.toContain("127.0.0.1");
    expect(rawText).not.toContain("ECONNREFUSED");
    expect(rawText.toLowerCase()).not.toContain("connectionrefused");

    writeEvidence("ac5-dead-port-service-unavailable.json", {
      calibrationRows: healthyBody.result?.data?.documents?.length,
      originBaseUrl: `http://127.0.0.1:${deadPort}`,
      status: response.status,
      code: body.error?.data?.code,
      httpStatus: body.error?.data?.httpStatus,
      message: body.error?.message,
      hasDocumentsPayloadKey: rawText.includes('"documents"'),
      hasResult: body.result !== undefined,
    });
  } finally {
    setOriginBaseUrl(healthyOriginBaseUrl());
  }
}, 20_000);

// ── AC-6 — unauthenticated device.status: 401, zero probes ──────────────

test("SHELL08-001/unauthenticated device.status answers 401 with zero probes", async () => {
  // Calibration (bff-003's anti-fake idiom): one AUTHENTICATED probe
  // against the healthy origin MUST move the wire capture's /health count
  // before the unauthenticated zero below is trusted — the channel is
  // proven live, and the answered origin (reachable, ok-or-degraded; the
  // real origin self-reports degraded when the local fleet is down) is the
  // start signature.
  setOriginBaseUrl(healthyOriginBaseUrl());
  const calibration = await driveTrpc("device.status", {}, sessionCookieHeader);
  const calibrationBody = await calibration.json();
  expect(calibration.status).toBe(200);
  expect(calibrationBody.result?.data?.reachable).toBe(true);
  expect(["ok", "degraded"]).toContain(calibrationBody.result?.data?.state);
  const before = healthWireEntries().length;
  expect(before).toBeGreaterThan(0);

  const response = await driveTrpc("device.status", {}, null);
  const rawText = await response.text();

  try {
    expect(response.status).toBe(401);
    expect(response.status).not.toBe(404);

    const body = JSON.parse(rawText);
    expect(body.error?.data?.code).toBe("UNAUTHORIZED");
    expect(body.error?.data?.httpStatus).toBe(401);
    // No resolved state masquerading as an auth rejection.
    expect(rawText).not.toContain("reachable");
    expect(body.result).toBeUndefined();

    const after = healthWireEntries().length;
    expect(after).toBe(before);

    writeEvidence("ac6-unauthenticated-401-zero-probes.json", {
      status: response.status,
      errorCode: body.error?.data?.code,
      httpStatus: body.error?.data?.httpStatus,
      calibrationState: calibrationBody.result?.data?.state,
      calibrationReachable: calibrationBody.result?.data?.reachable,
      healthWireEntriesBefore: before,
      healthWireEntriesAfter: after,
      delta: after - before,
    });
  } finally {
    setOriginBaseUrl(healthyOriginBaseUrl());
  }
}, 20_000);
