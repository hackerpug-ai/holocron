// LIB11-002 — the operator asset route lane: /library/[documentId]/assets/[id]
// is its own session boundary.
//
// Tier-1 integration over REAL services on the bff-003 private-stack boot
// shape:
//  - a run-scoped PRIVATE Postgres 18 cluster (never the shared :5432
//    nonprod DB) seeded by the REAL `holo seed:e2e --reset --json`
//    (self-reports documents: 19, document_assets: 6);
//  - the REAL Hono origin (packages/platform/src/index.ts) holding the
//    run-scoped web + mcp keys, fronted by the REAL wire-capture fixture
//    (e2e/fixtures/origin-wire-capture.mjs) — the only channel to the device;
//  - wrangler's local platform (getPlatformProxy → workerd + real sqlite D1)
//    with SHELL07-001's BetterAuth migrations; the operator bootstrapped and
//    signed in through the REAL mounted /api/auth routes;
//  - the REAL route modules under test mounted in-process behind a loopback
//    Bun.serve adapter: app/(app)/library/[documentId]/assets/[id]/route.ts
//    (this task), app/(public)/d/[token]/assets/[id]/route.ts (the public
//    twin AC-5 closes), and app/api/auth/[...all]/route.ts. proxy.ts is NOT
//    in the path — that is CAP-AUTH-03's "guard absent" condition, so every
//    cookie-less 401 below proves the handler alone refuses.
//
// Anti-fake posture: the only route to the device crosses the wire capture,
// and every zero-device-request claim is calibrated — a known-good request
// registers exactly one /api/documents/ line before any zero is trusted.
// Wire counting reads the capture's real JSONL, never a mock counter.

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
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { getPlatformProxy } from "wrangler";

const OPERATOR_EMAIL = "operator@holocron.local";
// Run-scoped lane fixtures — the .dev.vars equivalent (never product secrets,
// never asserted against a real identity).
const OPERATOR_PASSWORD = "lib11-002-operator-password-9e2a";
const LANE_WEB_KEY = "lib11-002-lane-web-key-not-a-product-secret";
const LANE_MCP_KEY = "lib11-002-lane-mcp-key-not-a-product-secret";
const LANE_WEB_KEY_WRONG = "lib11-002-wrong-web-key-the-origin-never-held";
const LANE_VARS = {
  BETTER_AUTH_SECRET: "lib11-002-lane-secret-not-a-product-secret",
  BETTER_AUTH_URL: "https://docs.holocrnlib.com",
  AUTH_ALLOW_BOOTSTRAP: "1",
  HOLO_KEY_WEB: LANE_WEB_KEY,
  // The local origin has no Access front; placeholders prove only that the
  // attach-when-present pair rides along without breaking the hop.
  CF_ACCESS_CLIENT_ID: "lib11-002-lane-access-client-id.placeholder",
  CF_ACCESS_CLIENT_SECRET: "lib11-002-lane-access-secret-placeholder",
};
const TRUSTED_ORIGIN = LANE_VARS.BETTER_AUTH_URL;

// Deterministic seed ids (seed-e2e.ts docId()/asset fixtures) and the committed
// PNG fixtures' content hashes (file_objects.content_hash).
const DOC1_ID = "00000000-0000-4000-8000-b00000000001";
const DOC7_ID = "00000000-0000-4000-8000-b00000000007";
const DOC12_ID = "00000000-0000-4000-8000-b0000000000c";
const DOC7_TOKEN = "share-e2e-legacy";
const ASSETS = [
  {
    id: "00000000-0000-77cf-a990-297acca9f8ce",
    sha256: "305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6",
  },
  {
    id: "00000000-0000-78ef-ac20-a38380222349",
    sha256: "2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa",
  },
  {
    id: "00000000-0000-737e-9d49-1dffb4c2ef28",
    sha256: "ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47",
  },
];
const [CHART] = ASSETS;
const EXPECTED_SEED = { documents: 19, document_assets: 6 };

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");

// Postgres 18 (the platform's pgvector migration needs it; PATH initdb/postgres
// resolve to @16) — same convention as bff-003.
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
let laneBaseUrl;
let wireLogPath;
let originBaseUrl;
let databaseUrl;
let pgPort;
let sessionCookieHeader;
let sessionTokenCookieName;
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
  const dir = process.env.LIB11_002_EVIDENCE_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, name), `${JSON.stringify(payload, null, 2)}\n`);
}

/** Every wire line whose path names the device's document-asset route. */
function documentWireEntries() {
  if (!existsSync(wireLogPath)) return [];
  return readFileSync(wireLogPath, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line))
    .filter(
      (entry) =>
        typeof entry.path === "string" &&
        entry.path.startsWith("/api/documents/"),
    );
}

async function sha256Of(response) {
  const buf = await response.arrayBuffer();
  return createHash("sha256").update(Buffer.from(buf)).digest("hex");
}

async function bodyText(response) {
  return response.text();
}

/** The operator GET through the route under test. */
function getLibraryAsset(documentId, id, cookieHeader, extraHeaders = {}) {
  const headers = { ...extraHeaders };
  if (cookieHeader) headers.cookie = cookieHeader;
  return fetch(`${laneBaseUrl}/library/${documentId}/assets/${id}`, {
    headers,
  });
}

/** The public twin through the mounted public route module. */
function getPublicAsset(token, id) {
  return fetch(`${laneBaseUrl}/d/${token}/assets/${id}`);
}

function authPost(pathname, body, cookieHeader) {
  const headers = {
    "content-type": "application/json",
    origin: TRUSTED_ORIGIN,
  };
  if (cookieHeader) headers.cookie = cookieHeader;
  return fetch(`${laneBaseUrl}${pathname}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

/** Pulls the session_token pair (name + value) out of a Set-Cookie harvest. */
function sessionTokenPairFrom(setCookieHeaders) {
  for (const header of setCookieHeaders) {
    const pair = header.slice(0, header.indexOf(";"));
    const separator = pair.indexOf("=");
    const name = pair.slice(0, separator);
    // A https baseURL makes better-auth mint __Secure-prefixed names.
    if (name.endsWith("better-auth.session_token")) return { name, pair };
  }
  throw new Error(
    `sign-in minted no session cookie; got: ${JSON.stringify(setCookieHeaders)}`,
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

/** One AC's contract-header check: the four headers, and nothing else set. */
function expectContractHeaders(response, { status }) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("cache-control")).not.toContain("public");
  expect(response.headers.get("cache-control")).not.toContain("max-age");
  expect(response.headers.get("x-content-type-options")).toBe(
    status === 200 ? "nosniff" : null,
  );
  expect(response.headers.get("content-security-policy")).toBe(
    status === 200 ? "sandbox" : null,
  );
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("cloudflare-cdn-cache-control")).toBeNull();
  expect(response.headers.get("x-holocron-cache")).toBeNull();
  expect(response.headers.getSetCookie().length).toBe(0);
}

/** Swaps one Worker-side lane binding; the origin and its DB are untouched. */
function setBinding(name, value) {
  if (value === null) {
    delete proxy.env[name];
  } else {
    proxy.env[name] = value;
  }
}

// ── lane boot ────────────────────────────────────────────────────────────

beforeAll(async () => {
  laneDir = mkdtempSync(path.join(tmpdir(), "lib11002-lane-"));

  // 0. The modules under test must exist — their absence is the sprint-start
  // 404 answer, and RED must say so BEFORE any child process is spawned.
  proxy = await getPlatformProxy({
    configPath: path.join(webRoot, "wrangler.jsonc"),
    persist: { path: path.join(laneDir, "state") },
  });
  Bun.plugin({
    name: "lib11002-workerd-platform",
    setup(build) {
      build.module("cloudflare:workers", () => ({
        exports: { env: proxy.env },
        loader: "object",
      }));
      build.module("server-only", () => ({ exports: {}, loader: "object" }));
    },
  });
  let libraryAssetRoute;
  let publicAssetRoute;
  let authRoute;
  try {
    libraryAssetRoute = await import(
      "../../app/(app)/library/[documentId]/assets/[id]/route.ts"
    );
    publicAssetRoute = await import(
      "../../app/(public)/d/[token]/assets/[id]/route.ts"
    );
    authRoute = await import("../../app/api/auth/[...all]/route.ts");
  } catch (error) {
    await proxy.dispose().catch(() => {});
    throw new Error(
      `route module under test is absent (the sprint-start fall-through answer): ${
        error?.message ?? String(error)
      }`,
    );
  }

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
  databaseUrl = `postgres://postgres@127.0.0.1:${pgPort}/holocron_nonprod`;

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

  // 3. Real wire capture in front of the real origin (Worker→device channel).
  const wirePort = allocatePort();
  const originPort = allocatePort();
  originBaseUrl = `http://127.0.0.1:${originPort}`;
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

  // 4. Real Hono origin under the run-scoped web + mcp keys.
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
      HOLO_KEY_MCP: LANE_MCP_KEY,
      HOLO_BLOB_ROOT: path.join(laneDir, "holocron-blobs"),
    },
    "origin.log",
  );
  await waitFor(ORIGIN_BOOT_DEADLINE_MS, "origin", async () => {
    try {
      const res = await fetch(`${originBaseUrl}/health`);
      return { done: res.ok, detail: `health ${res.status}` };
    } catch {
      return { done: false, detail: "not accepting yet" };
    }
  });

  // 5. Lane vars onto the workerd env (route modules read them per call).
  Object.assign(proxy.env, LANE_VARS, {
    ORIGIN_BASE_URL: `http://127.0.0.1:${wirePort}`,
  });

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

  // 6. The REAL route modules over a real loopback HTTP server. The adapter
  // extracts the segment params with decodeURIComponent and passes them as a
  // Promise, as the App Router does.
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
      const libraryMatch = pathname.match(/^\/library\/([^/]+)\/assets\/(.+)$/);
      if (libraryMatch) {
        return libraryAssetRoute.GET(request, {
          params: Promise.resolve({
            documentId: decodeURIComponent(libraryMatch[1]),
            id: decodeURIComponent(libraryMatch[2]),
          }),
        });
      }
      const publicMatch = pathname.match(/^\/d\/([^/]+)\/assets\/(.+)$/);
      if (publicMatch) {
        return publicAssetRoute.GET(request, {
          params: Promise.resolve({
            token: decodeURIComponent(publicMatch[1]),
            id: decodeURIComponent(publicMatch[2]),
          }),
        });
      }
      return new Response("lib11-002 lane: no route", { status: 404 });
    },
  });
  laneBaseUrl = `http://127.0.0.1:${laneServer.port}`;

  // 7. Operator bootstrap + sign-in through the REAL /api/auth endpoints.
  const signUp = await authPost("/api/auth/sign-up/email", {
    email: OPERATOR_EMAIL,
    password: OPERATOR_PASSWORD,
    name: "LIB11-002 Operator",
  });
  if (!signUp.ok) {
    throw new Error(
      `real sign-up failed: ${signUp.status} ${await signUp.text().catch(() => "")}`,
    );
  }
  const signIn = await authPost("/api/auth/sign-in/email", {
    email: OPERATOR_EMAIL,
    password: OPERATOR_PASSWORD,
  });
  if (!signIn.ok) {
    throw new Error(
      `real sign-in failed: ${signIn.status} ${await signIn.text().catch(() => "")}`,
    );
  }
  sessionCookieHeader = cookiesFrom(signIn.headers.getSetCookie());
  const minted = sessionTokenPairFrom(signIn.headers.getSetCookie());
  sessionTokenCookieName = minted.name;

  // Fixture pin: no /api/documents/ traffic exists before the first asset call.
  expect(documentWireEntries().length).toBe(0);

  writeEvidence("lane-boot.json", {
    seeded: seedReport,
    originHealth: `${originBaseUrl}/health`,
    wireCapture: wireLogPath,
    signedInAs: OPERATOR_EMAIL,
    cookieMinted: sessionTokenCookieName,
  });
}, 600_000);

afterAll(async () => {
  if (laneServer) laneServer.stop(true);
  if (proxy) await proxy.dispose();
  killChildren();
  if (laneDir && process.env.LIB11_002_KEEP_LANE_DIR !== "1") {
    rmSync(laneDir, { recursive: true, force: true });
  }
});

// ── AC-1 — signed-in streams the real bytes with the four contract headers ─

test("LIB11-002 AC-1 — signed-in request streams document 12's real figure bytes with exactly the four contract headers and no cookie", async () => {
  const before = documentWireEntries();

  const seen = [];
  for (const asset of ASSETS) {
    const response = await getLibraryAsset(
      DOC12_ID,
      asset.id,
      sessionCookieHeader,
    );
    const hash = await sha256Of(response);
    expectContractHeaders(response, { status: 200 });
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(hash).toBe(asset.sha256);
    seen.push({ id: asset.id, status: response.status, hash });
  }

  const after = documentWireEntries();
  expect(after.length - before.length).toBe(3);
  const newPaths = after.slice(before.length).map((entry) => entry.path);
  for (const asset of ASSETS) {
    expect(
      newPaths.some((p) =>
        p.startsWith(`/api/documents/${DOC12_ID}/assets/${asset.id}`),
      ),
    ).toBe(true);
  }

  writeEvidence("ac1-streams-figure-bytes.json", {
    responses: seen,
    wireBefore: before.length,
    wireAfter: after.length,
    newWirePaths: newPaths,
  });
});

// ── AC-2 — every request without a valid session is a bodyless 401 ───────

test("LIB11-002 AC-2 — absent, bypassed, forged and revoked sessions each get a bodyless 401 with zero device requests", async () => {
  // Calibration: one known-good request MUST register exactly one device hop
  // before any zero below is trusted.
  const preCalibration = documentWireEntries().length;
  const calibration = await getLibraryAsset(
    DOC12_ID,
    CHART.id,
    sessionCookieHeader,
  );
  expect(calibration.status).toBe(200);
  expect(await sha256Of(calibration)).toBe(CHART.sha256);
  expect(documentWireEntries().length).toBe(preCalibration + 1);
  const afterCalibration = documentWireEntries().length;

  const forgedCookie = `${sessionTokenCookieName}=forged.not-a-session`;
  const unauthenticated = [
    { label: "no-cookie", headers: {} },
    {
      label: "inner-render-bypass",
      headers: { "x-holocron-inner-render": "1" },
    },
    { label: "forged-token", headers: { cookie: forgedCookie } },
  ];
  const outcomes = [];
  for (const leg of unauthenticated) {
    const response = await getLibraryAsset(
      DOC12_ID,
      CHART.id,
      null,
      leg.headers,
    );
    const body = await bodyText(response);
    expectContractHeaders(response, { status: 401 });
    expect(body).toBe("");
    outcomes.push({ leg: leg.label, status: response.status, bodyBytes: 0 });
  }

  // The forged token with a malformed id still answers 401: the session is
  // checked BEFORE the id grammar.
  const forgedBadId = await getLibraryAsset(DOC12_ID, "not-a-uuid", null, {
    cookie: forgedCookie,
  });
  const forgedBadIdBody = await bodyText(forgedBadId);
  expectContractHeaders(forgedBadId, { status: 401 });
  expect(forgedBadIdBody).toBe("");
  expect(forgedBadId.status).not.toBe(404);
  outcomes.push({ leg: "forged-token+not-a-uuid", status: 401, bodyBytes: 0 });

  // Zero device requests across all the unauthenticated legs.
  expect(documentWireEntries().length).toBe(afterCalibration);

  writeEvidence("ac2-unauthenticated-401s.json", {
    calibrationStatus: calibration.status,
    wireAfterCalibration: afterCalibration,
    outcomes,
    wireAfterNegatives: documentWireEntries().length,
  });

  // revoked_session: a SECOND real sign-in, its token-only cookie proven
  // live, then really signed out, then replayed.
  const secondSignIn = await authPost("/api/auth/sign-in/email", {
    email: OPERATOR_EMAIL,
    password: OPERATOR_PASSWORD,
  });
  expect(secondSignIn.status).toBe(200);
  const { pair: tokenOnlyCookie } = sessionTokenPairFrom(
    secondSignIn.headers.getSetCookie(),
  );

  const beforeReplayCalibration = documentWireEntries().length;
  const live = await getLibraryAsset(DOC12_ID, CHART.id, tokenOnlyCookie);
  expect(live.status).toBe(200);
  expect(await sha256Of(live)).toBe(CHART.sha256);
  expect(documentWireEntries().length).toBe(beforeReplayCalibration + 1);

  const signOut = await authPost("/api/auth/sign-out", {}, tokenOnlyCookie);
  expect(signOut.status).toBe(200);

  const replay = await getLibraryAsset(DOC12_ID, CHART.id, tokenOnlyCookie);
  const replayBody = await bodyText(replay);
  expectContractHeaders(replay, { status: 401 });
  expect(replayBody).toBe("");
  // The revoked session bought zero device hops (no memo, no cache).
  expect(documentWireEntries().length).toBe(beforeReplayCalibration + 1);

  writeEvidence("ac2-revoked-session.json", {
    liveBeforeSignOut: live.status,
    signOutStatus: signOut.status,
    replayStatus: replay.status,
    replayBodyBytes: replayBody.length,
  });
});

// ── AC-3 — ids are grammar-gated; the device's own 404 decides membership ──

test("LIB11-002 AC-3 — the chart under document 1 is a 404 after one device request; malformed ids are 404 with zero", async () => {
  // Membership: the chart exists in the archive but not under document 1.
  const beforeDoc1 = documentWireEntries();
  const doc1 = await getLibraryAsset(DOC1_ID, CHART.id, sessionCookieHeader);
  const doc1Body = await bodyText(doc1);
  expectContractHeaders(doc1, { status: 404 });
  expect(doc1Body).toBe("");
  const afterDoc1 = documentWireEntries();
  expect(afterDoc1.length - beforeDoc1.length).toBe(1);
  expect(afterDoc1[afterDoc1.length - 1].path).toBe(
    `/api/documents/${DOC1_ID}/assets/${CHART.id}`,
  );

  // Grammar: malformed, traversal-shaped and upper-case ids never form a
  // device URL.
  const beforeMalformed = documentWireEntries().length;
  const malformed = [
    "not-a-uuid",
    "..%2F..%2Fmcp",
    "00000000-0000-77CF-A990-297ACCA9F8CE",
  ];
  for (const id of malformed) {
    const response = await getLibraryAsset(DOC12_ID, id, sessionCookieHeader);
    const body = await bodyText(response);
    expectContractHeaders(response, { status: 404 });
    expect(body).toBe("");
    // The device's JSON body never passes through.
    expect(body).not.toContain("not found");
  }
  expect(documentWireEntries().length).toBe(beforeMalformed);

  writeEvidence("ac3-grammar-and-membership.json", {
    doc1Status: doc1.status,
    doc1WirePath: afterDoc1[afterDoc1.length - 1].path,
    malformedIds: malformed,
    malformedWireDelta: documentWireEntries().length - beforeMalformed,
  });
});

// ── AC-4 — an unreachable, unconfigured or key-refusing device is a 502 ────

test("LIB11-002 AC-4 — closed port, wrong key and unset key each answer 502, never the operator's 401; restored bindings answer 200", async () => {
  const originalOrigin = proxy.env.ORIGIN_BASE_URL;
  const originalKey = proxy.env.HOLO_KEY_WEB;
  const deadPort = allocatePort(); // bound then released — refused for real

  try {
    // Leg 1: closed origin port — connect refused, 502, zero wire lines.
    const beforeClosed = documentWireEntries().length;
    setBinding("ORIGIN_BASE_URL", `http://127.0.0.1:${deadPort}`);
    const closed = await getLibraryAsset(
      DOC12_ID,
      CHART.id,
      sessionCookieHeader,
    );
    const closedBody = await bodyText(closed);
    expectContractHeaders(closed, { status: 502 });
    expect(closedBody).toBe("");
    expect(closed.status).not.toBe(401);
    expect(closed.status).not.toBe(404);
    expect(documentWireEntries().length).toBe(beforeClosed);

    // Leg 2: wrong HOLO_KEY_WEB — the real origin refuses it with 401, and
    // that refusal is the route's 502 after exactly one device request.
    setBinding("ORIGIN_BASE_URL", originalOrigin);
    setBinding("HOLO_KEY_WEB", LANE_WEB_KEY_WRONG);
    const beforeWrong = documentWireEntries().length;
    const wrong = await getLibraryAsset(
      DOC12_ID,
      CHART.id,
      sessionCookieHeader,
    );
    const wrongBody = await bodyText(wrong);
    expectContractHeaders(wrong, { status: 502 });
    expect(wrongBody).toBe("");
    expect(documentWireEntries().length - beforeWrong).toBe(1);

    // Leg 3: HOLO_KEY_WEB deleted — fail closed, no keyless request.
    setBinding("HOLO_KEY_WEB", null);
    const beforeUnset = documentWireEntries().length;
    const unset = await getLibraryAsset(
      DOC12_ID,
      CHART.id,
      sessionCookieHeader,
    );
    const unsetBody = await bodyText(unset);
    expectContractHeaders(unset, { status: 502 });
    expect(unsetBody).toBe("");
    expect(documentWireEntries().length).toBe(beforeUnset);

    writeEvidence("ac4-binding-failures.json", {
      closed: { status: closed.status, wireDelta: 0 },
      wrongKey: { status: wrong.status, wireDelta: 1 },
      unsetKey: { status: unset.status, wireDelta: 0 },
    });
  } finally {
    setBinding("ORIGIN_BASE_URL", originalOrigin);
    setBinding("HOLO_KEY_WEB", originalKey);
  }

  // Restored bindings answer 200 with the real chart bytes again.
  const restored = await getLibraryAsset(
    DOC12_ID,
    CHART.id,
    sessionCookieHeader,
  );
  expectContractHeaders(restored, { status: 200 });
  expect(await sha256Of(restored)).toBe(CHART.sha256);

  writeEvidence("ac4-restored.json", { status: restored.status });
});

// ── AC-5 — unshared document still reaches the operator; stranger is closed ─

test("LIB11-002 AC-5 — document 7's figures still stream after a real unshare while /d/share-e2e-legacy/assets answers 404", async () => {
  // The real platform API unshare, through the real revoke driver.
  const driver = spawnSync(
    "node",
    [
      path.join(webRoot, "scripts", "revoke-e2e-shared-document.mjs"),
      "--document-id",
      DOC7_ID,
      "--token",
      DOC7_TOKEN,
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        VERIFY_ORIGIN_URL: originBaseUrl,
        HOLO_KEY_MCP: LANE_MCP_KEY,
      },
    },
  );
  expect(driver.status).toBe(0);
  expect(driver.stdout).toContain(
    `tools/call unshare_document via POST /mcp -> {"documentId":"${DOC7_ID}","isPublic":false}`,
  );

  // Postgres truth: document 7 is closed, the asset rows are untouched.
  const psql = (sql) =>
    spawnSync(pg18Bin("psql"), [databaseUrl, "-tAc", sql], {
      encoding: "utf8",
    });
  const isPublic = psql(
    `select is_public from documents where id = '${DOC7_ID}'`,
  );
  const tokenNull = psql(
    `select share_token is null from documents where id = '${DOC7_ID}'`,
  );
  const assetCount = psql("select count(*) from document_assets");
  expect(isPublic.stdout.trim()).toBe("f");
  expect(tokenNull.stdout.trim()).toBe("t");
  expect(assetCount.stdout.trim()).toBe("6");

  // The operator route serves the unshared document's figures anyway.
  const hashes = [];
  for (const asset of ASSETS) {
    const response = await getLibraryAsset(
      DOC7_ID,
      asset.id,
      sessionCookieHeader,
    );
    const hash = await sha256Of(response);
    expectContractHeaders(response, { status: 200 });
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(hash).toBe(asset.sha256);
    hashes.push(hash);
  }

  // The stranger's asset path is closed after the unshare.
  const stranger = await getPublicAsset(DOC7_TOKEN, CHART.id);
  const strangerBody = await bodyText(stranger);
  expect(stranger.status).toBe(404);
  expect(strangerBody).toBe("");

  writeEvidence("ac5-unshared-operator-only.json", {
    driverStdoutTail: driver.stdout.split("\n").slice(-4),
    document7: { isPublic: "f", shareTokenNull: true, assetCount: 6 },
    operatorHashes: hashes,
    strangerStatus: stranger.status,
  });
});
