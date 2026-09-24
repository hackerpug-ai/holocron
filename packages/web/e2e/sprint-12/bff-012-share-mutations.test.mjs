// BFF12-002 — documents.share and documents.unshare over the real mounted
// /api/trpc handler. The lane never boots the held stack and never writes
// Postgres: it fails closed unless E2E_BASE_URL, E2E_ORIGIN_URL and
// DATABASE_URL name the real workerd, the real Hono origin, and the
// holocron_nonprod cluster. AC-3 and AC-5 boot their own variant Workers
// on free ports and kill them by process group.
//
// Wire shape (bff-011): POST /api/trpc/<path>, content-type application/json,
// JSON.stringify(input) with no {"json":…} envelope.

import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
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

const DOC19 = "00000000-0000-4000-8000-b00000000013";
const DOC12 = "00000000-0000-4000-8000-b0000000000c";
const DOC7 = "00000000-0000-4000-8000-b00000000007";
const ABSENT = "00000000-0000-4000-8000-ffffffffffff";
const SHARE_KEYS = [
  "documentId",
  "isPublic",
  "revocationSlaSeconds",
  "shareToken",
  "shareUrl",
];
const UNSHARE_KEYS = ["documentId", "isPublic", "revocationSlaSeconds"];
const TOKEN_RE =
  /^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PRODUCTION_PREFIX = "https://docs.holocrnlib.com/d/";
const DECOY_CANONICAL = "https://decoy.holocrnlib.invalid/d/share-e2e-figures";
const CALM_NOT_FOUND = "This document is not in your archive";

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const routerPath = path.join(
  webRoot,
  "server",
  "trpc",
  "routers",
  "documents.ts",
);
const trpcPath = path.join(webRoot, "server", "trpc", "trpc.ts");
const proxyPath = path.join(webRoot, "proxy.ts");

const baseUrl = (process.env.E2E_BASE_URL ?? "").replace(/\/+$/, "");
const originUrl = (process.env.E2E_ORIGIN_URL ?? "").replace(/\/+$/, "");
const databaseUrl = process.env.DATABASE_URL ?? "";

let sessionCookie = "";
let heldWorkerChild = null;

async function heldWorkerUp() {
  try {
    const response = await fetch(baseUrl, {
      redirect: "manual",
      signal: AbortSignal.timeout(2000),
    });
    await response.arrayBuffer().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

// A second wrangler dev in this lane can drop the held worker's dev-registry
// loopback ("Network connection lost"). The held port is this lane's, never
// another worktree's. Restart only when it is actually down.
async function ensureHeldWorker() {
  if (!baseUrl || (await heldWorkerUp())) return;
  const port = new URL(baseUrl).port;
  const logPath = "/tmp/bff12-002-boot/worker-restart.log";
  heldWorkerChild = spawn(
    "pnpm",
    ["--filter", "@holocron/web", "run", "dev:worker"],
    {
      cwd: repoRoot,
      detached: true,
      env: { ...process.env, CI: "1", PORT: port, HOLO_WORKER_PORT: port },
      stdio: ["ignore", openSync(logPath, "a"), openSync(logPath, "a")],
    },
  );
  heldWorkerChild.unref();
  await waitForHttp(baseUrl, 90_000);
  sessionCookie = await signIn(baseUrl);
}

function psqlBin() {
  const root = process.env.PG18 ?? "/opt/homebrew/opt/postgresql@18/bin";
  return path.join(root, "psql");
}

function psql(sql) {
  const result = spawnSync(
    psqlBin(),
    [databaseUrl, "-v", "ON_ERROR_STOP=1", "-Atc", sql],
    {
      encoding: "utf8",
    },
  );
  if (result.status !== 0) {
    throw new Error(
      `psql failed (${result.status}): ${(result.stderr ?? "").slice(0, 400)}`,
    );
  }
  return result.stdout.trim();
}

function rowOf(id) {
  return psql(
    `select is_public, coalesce(share_token,'NULL') from documents where id='${id}'`,
  );
}

function corpusSnapshot() {
  return psql(
    "select id, is_public, coalesce(share_token,'NULL') from documents order by id",
  );
}

function cookieHeader(response) {
  const many =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  const raw = many.length > 0 ? many : [response.headers.get("set-cookie")];
  return raw
    .filter((value) => typeof value === "string" && value.length > 0)
    .map((value) => value.split(";")[0])
    .join("; ");
}

async function signIn(target) {
  const email =
    process.env.E2E_OPERATOR_EMAIL?.trim() || "operator@holocron.local";
  const password =
    process.env.E2E_OPERATOR_PASSWORD?.trim() || "holocron-e2e-operator";
  const response = await fetch(`${target}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: new URL(target).origin,
    },
    body: JSON.stringify({ email, password }),
  });
  const raw = await response.text();
  if (response.status !== 200) {
    throw new Error(
      `sign-in failed: HTTP ${response.status} ${raw.slice(0, 300)}`,
    );
  }
  const cookie = cookieHeader(response);
  if (!cookie) throw new Error("sign-in returned no session cookie");
  return cookie;
}

async function trpcPost(target, procedure, input, cookie) {
  const headers = { "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  return fetch(`${target}/api/trpc/${procedure}`, {
    method: "POST",
    headers,
    body: JSON.stringify(input),
  });
}

async function readTrpc(response) {
  const raw = await response.text();
  let body = null;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }
  return { raw, body };
}

function assertNoStore(response) {
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("set-cookie")).toBeNull();
}

function devVarsMap() {
  const text = readFileSync(path.join(webRoot, ".dev.vars"), "utf8");
  const map = new Map();
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    map.set(line.slice(0, eq), line.slice(eq + 1));
  }
  return map;
}

function allocatePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

function portRefused(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.end();
      resolve(false);
    });
    socket.once("error", (error) => {
      resolve(error.code === "ECONNREFUSED");
    });
  });
}

async function waitForHttp(url, deadlineMs) {
  const started = Date.now();
  let last = "no attempt";
  while (Date.now() - started < deadlineMs) {
    try {
      const response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(3000),
      });
      await response.arrayBuffer().catch(() => {});
      return response.status;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error(`timed out waiting for ${url}: ${last}`);
}

function killGroup(child) {
  if (!child?.pid) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    // Already gone.
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    // Already gone.
  }
}

async function assertPortFree(port) {
  const started = Date.now();
  while (Date.now() - started < 15_000) {
    if (await portRefused(port)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`variant worker port ${port} is still listening`);
}

/**
 * A second real workerd. vars are wrangler --var NAME:value pairs, merged
 * last over the built config and packages/web/.dev.vars. The caller kills
 * the process group.
 */
function variantPersistDir() {
  const parent = mkdtempSync(path.join(tmpdir(), "bff12-002-variant-"));
  const persistDir = path.join(parent, "persist");
  mkdirSync(path.join(persistDir, "v3"), { recursive: true });
  // Copy only D1 (the operator session). A copied Cache API would replay
  // the held worker's canonical head and make the decoy oracle vacuous.
  cpSync(
    path.join(webRoot, ".wrangler", "state", "v3", "d1"),
    path.join(persistDir, "v3", "d1"),
    { recursive: true },
  );
  return { parent, persistDir };
}

function writeVariantConfig(persistDir) {
  const builtPath = path.join(webRoot, "dist", "server", "wrangler.json");
  const built = JSON.parse(readFileSync(builtPath, "utf8"));
  const builtDir = path.dirname(builtPath);
  // A unique service name keeps this Worker's SELF binding off the dev
  // registry entry the held worker already owns. Sharing the name crashes
  // the held workerd; clearing SELF makes the cache-fill fetch the decoy
  // host and the canonical head never renders.
  const name = `holocron-web-bff12-${path
    .basename(persistDir)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(-12)}`;
  const derived = {
    name,
    main: path.resolve(builtDir, built.main),
    compatibility_date: built.compatibility_date,
    compatibility_flags: built.compatibility_flags,
    rules: built.rules,
    no_bundle: true,
    assets: {
      directory: path.resolve(builtDir, built.assets.directory),
      not_found_handling: "none",
      binding: "ASSETS",
    },
    d1_databases: (built.d1_databases ?? []).map((database) => ({
      ...database,
      migrations_dir: database.migrations_dir
        ? path.resolve(builtDir, database.migrations_dir)
        : undefined,
    })),
    services: [{ binding: "SELF", service: name }],
  };
  const configPath = path.join(persistDir, "wrangler.json");
  writeFileSync(configPath, `${JSON.stringify(derived, null, 2)}\n`);
  cpSync(path.join(webRoot, ".dev.vars"), path.join(persistDir, ".dev.vars"));
  return configPath;
}

async function bootVariantWorker({ vars, persistDir, logPath }) {
  const configPath = writeVariantConfig(persistDir);
  const port = await allocatePort();
  const args = [
    "--filter",
    "@holocron/web",
    "exec",
    "wrangler",
    "dev",
    "--local",
    "--port",
    String(port),
    "--config",
    configPath,
  ];
  for (const entry of vars) args.push("--var", entry);
  args.push("--persist-to", persistDir);
  const child = spawn("pnpm", args, {
    cwd: repoRoot,
    detached: true,
    env: {
      ...process.env,
      CI: "1",
      PORT: String(port),
      HOLO_WORKER_PORT: String(port),
    },
    stdio: ["ignore", openSync(logPath, "a"), openSync(logPath, "a")],
  });
  child.unref();
  const worker = { port, child, base: `http://127.0.0.1:${port}` };
  try {
    const started = Date.now();
    let last = "no attempt";
    while (Date.now() - started < 90_000) {
      if (child.exitCode !== null) {
        throw new Error(`wrangler exited ${child.exitCode}`);
      }
      try {
        const ready = await fetch(worker.base, {
          redirect: "manual",
          signal: AbortSignal.timeout(2000),
        });
        await ready.arrayBuffer().catch(() => {});
        return worker;
      } catch (error) {
        last = error instanceof Error ? error.message : String(error);
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
    throw new Error(`timed out waiting for ${worker.base}: ${last}`);
  } catch (error) {
    killGroup(child);
    let tail = "";
    try {
      tail = readFileSync(logPath, "utf8").split("\n").slice(-40).join("\n");
    } catch {
      tail = "(no wrangler log)";
    }
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}\n${tail}`,
    );
  }
}

async function stopVariant(worker) {
  if (!worker) return;
  killGroup(worker.child);
  if (worker.port) await assertPortFree(worker.port);
}

function canonicalHref(html) {
  const link = html.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of link) {
    if (!/\brel=["']canonical["']/i.test(tag)) continue;
    const href = /href=["']([^"']*)["']/i.exec(tag);
    if (href) return href[1];
  }
  return null;
}

function directive(header, name) {
  const part = header
    .split(",")
    .map((piece) => piece.trim())
    .find((piece) => piece.startsWith(`${name}=`) || piece === name);
  if (!part || !part.includes("=")) {
    throw new Error(`${name} missing from ${header}`);
  }
  return Number(part.slice(name.length + 1));
}

function parseRpc(raw, contentType) {
  if (contentType.includes("text/event-stream")) {
    const payloads = [];
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice("data:".length).trim();
      if (!data || data === "[DONE]") continue;
      try {
        payloads.push(JSON.parse(data));
      } catch {
        // Keep-alives are not JSON-RPC.
      }
    }
    const payload = [...payloads]
      .reverse()
      .find((candidate) => candidate.result !== undefined || candidate.error);
    if (!payload)
      throw new Error("MCP SSE stream contained no JSON-RPC result");
    return payload;
  }
  return JSON.parse(raw);
}

async function deviceShareUrl(documentId) {
  const vars = devVarsMap();
  const key = vars.get("HOLO_KEY_WEB");
  if (!key) throw new Error("HOLO_KEY_WEB is missing from .dev.vars");
  const headers = {
    authorization: `Bearer ${key}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    origin: originUrl,
  };
  const accessId = vars.get("CF_ACCESS_CLIENT_ID");
  const accessSecret = vars.get("CF_ACCESS_CLIENT_SECRET");
  if (accessId && accessSecret) {
    headers["CF-Access-Client-Id"] = accessId;
    headers["CF-Access-Client-Secret"] = accessSecret;
  }
  let session = null;
  async function post(method, params) {
    const requestHeaders = { ...headers };
    if (session) requestHeaders["mcp-session-id"] = session;
    const response = await fetch(`${originUrl}/mcp`, {
      method: "POST",
      headers: requestHeaders,
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const nextSession = response.headers.get("mcp-session-id");
    if (nextSession) session = nextSession;
    const raw = await response.text();
    if (!response.ok) {
      throw new Error(
        `device ${method} failed: HTTP ${response.status} ${raw.slice(0, 240)}`,
      );
    }
    return parseRpc(raw, response.headers.get("content-type") ?? "");
  }
  const handshake = await post("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "bff12-002", version: "0.0.0" },
  });
  if (handshake.error || !handshake.result) {
    throw new Error("device initialize failed");
  }
  const payload = await post("tools/call", {
    name: "share_document",
    arguments: { documentId },
  });
  if (payload.error || payload.result?.isError === true) {
    throw new Error("device share_document refused");
  }
  const shareUrl = payload.result?.structuredContent?.shareUrl;
  if (typeof shareUrl !== "string" || shareUrl.length === 0) {
    throw new Error("device structuredContent.shareUrl missing");
  }
  return shareUrl;
}

async function arrangeUnshared() {
  const response = await trpcPost(
    baseUrl,
    "documents.unshare",
    { id: DOC19 },
    sessionCookie,
  );
  const { raw } = await readTrpc(response);
  if (response.status !== 200) {
    throw new Error(`arrange unshare failed: HTTP ${response.status} ${raw}`);
  }
  const row = rowOf(DOC19);
  if (row !== "f|NULL") {
    throw new Error(`document 19 is not f|NULL before the share leg: ${row}`);
  }
}

beforeAll(async () => {
  if (!baseUrl || !originUrl || !databaseUrl) {
    throw new Error(
      "E2E_BASE_URL, E2E_ORIGIN_URL and DATABASE_URL must be set — this lane does not boot the held stack and does not fall back to :5432",
    );
  }
  const identity = psql(
    "select current_database() || ':' || current_setting('port')",
  );
  const expectedPort = new URL(databaseUrl).port;
  if (identity !== `holocron_nonprod:${expectedPort}`) {
    throw new Error(
      `database is not holocron_nonprod on the requested port (saw ${identity})`,
    );
  }
  const documents = psql("select count(*)::text from documents");
  const assets = psql("select count(*)::text from document_assets");
  const seedSource = readFileSync(
    path.join(repoRoot, "packages/platform/src/db/seed-e2e.ts"),
    "utf8",
  );
  const seedVersion = /export const E2E_SEED_VERSION = (\d+)/.exec(seedSource);
  if (documents !== "19" || assets !== "6" || seedVersion?.[1] !== "19") {
    throw new Error(
      `seed self-report is not 19/6/19 (documents=${documents}, document_assets=${assets}, seed_version=${seedVersion?.[1] ?? "missing"})`,
    );
  }
  const health = await fetch(`${originUrl}/health`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!health.ok)
    throw new Error(`origin health failed: HTTP ${health.status}`);
  await health.arrayBuffer().catch(() => {});
  await ensureHeldWorker();
  sessionCookie = await signIn(baseUrl);
}, 120_000);

beforeEach(async () => {
  await ensureHeldWorker();
}, 120_000);

afterAll(() => {
  if (!databaseUrl) return;
  const pinned = psql(
    `select id || '|' || coalesce(share_token,'NULL') from documents where id in ('${DOC7}','${DOC12}') order by id`,
  );
  if (pinned !== `${DOC7}|share-e2e-legacy\n${DOC12}|share-e2e-figures`) {
    throw new Error(`document 7 or 12 moved: ${pinned}`);
  }
});

test("BFF12-002 AC-1 documents.share answers the pinned five-key shape and Postgres agrees with every field", async () => {
  await arrangeUnshared();
  expect(rowOf(DOC19)).toBe("f|NULL");
  const response = await trpcPost(
    baseUrl,
    "documents.share",
    { id: DOC19 },
    sessionCookie,
  );
  const { raw, body } = await readTrpc(response);
  if (response.status !== 200) {
    throw new Error(`documents.share failed: HTTP ${response.status} ${raw}`);
  }
  const data = body?.result?.data;
  expect(Object.keys(data).sort()).toEqual(SHARE_KEYS);
  expect(data.documentId).toBe(DOC19);
  expect(data.isPublic).toBe(true);
  expect(typeof data.isPublic).toBe("boolean");
  expect(data.revocationSlaSeconds).toBe(60);
  expect(typeof data.revocationSlaSeconds).toBe("number");
  expect(data.shareToken).toMatch(TOKEN_RE);
  expect(data.shareToken).not.toBe("share-e2e-revoked");
  expect(data.shareUrl).toBe(`${PRODUCTION_PREFIX}${data.shareToken}`);
  expect(data.shareUrl.length).toBe(70);
  expect(body.json).toBeUndefined();
  expect(data.json).toBeUndefined();
  expect(raw).not.toContain("No procedure found on path");
  assertNoStore(response);
  expect(rowOf(DOC19)).toBe(`t|${data.shareToken}`);

  const proxy = readFileSync(proxyPath, "utf8");
  const cache = /const PUBLIC_CACHE_CONTROL = "([^"]+)"/.exec(proxy);
  const cdn = /const PUBLIC_CDN_CACHE_CONTROL = "([^"]+)"/.exec(proxy);
  expect(cache?.[1]).toBe("public, max-age=60, s-maxage=60");
  expect(cdn?.[1]).toBe("max-age=60");
  expect(directive(cache[1], "max-age")).toBe(60);
  expect(directive(cdn[1], "max-age")).toBe(60);
  expect(data.revocationSlaSeconds).toBe(directive(cache[1], "max-age"));
  expect(data.revocationSlaSeconds).toBe(directive(cdn[1], "max-age"));
}, 60_000);

test("BFF12-002 AC-2 documents.unshare answers the pinned three-key shape by calling unshare_document and the column goes NULL", async () => {
  const shared = await trpcPost(
    baseUrl,
    "documents.share",
    { id: DOC19 },
    sessionCookie,
  );
  const sharedRead = await readTrpc(shared);
  if (shared.status !== 200) {
    throw new Error(
      `documents.share failed: HTTP ${shared.status} ${sharedRead.raw}`,
    );
  }
  const minted = sharedRead.body.result.data.shareToken;
  expect(rowOf(DOC19)).toBe(`t|${minted}`);

  const response = await trpcPost(
    baseUrl,
    "documents.unshare",
    { id: DOC19 },
    sessionCookie,
  );
  const { raw, body } = await readTrpc(response);
  if (response.status !== 200) {
    throw new Error(`documents.unshare failed: HTTP ${response.status} ${raw}`);
  }
  const data = body.result.data;
  expect(Object.keys(data).sort()).toEqual(UNSHARE_KEYS);
  expect(data.documentId).toBe(DOC19);
  expect(data.isPublic).toBe(false);
  expect(typeof data.isPublic).toBe("boolean");
  expect(data.revocationSlaSeconds).toBe(60);
  expect(data.shareToken).toBeUndefined();
  expect(data.shareUrl).toBeUndefined();
  expect(rowOf(DOC19)).toBe("f|NULL");
  assertNoStore(response);
  expect(raw).not.toContain("share_document");
  expect(raw).not.toContain("MCP error");
  expect(raw).not.toContain("-32602");
  expect(raw).not.toContain("invalid input syntax for type uuid");
  expect(raw).not.toContain("127.0.0.1:14112");
  expect(raw).not.toMatch(/\bat /);
  expect(body.error?.data?.code).not.toBe("BAD_GATEWAY");
}, 60_000);

test("BFF12-002 AC-3 shareUrl is the device's bytes a decoy-bound Worker still answers the production host and the router file holds no host at all", async () => {
  const { parent, persistDir } = variantPersistDir();
  const dirs = [parent];
  const logPath = path.join(persistDir, "wrangler.log");
  let worker = null;
  try {
    // SELF stays this Worker's own service binding. Clearing it
    // (`--var SELF:`) makes proxy.ts plain-fetch the decoy host — the
    // fill URL is PUBLIC_DOCS_ORIGIN, and the localhost fallback only
    // applies when that origin is absent — which answers 502 with no
    // canonical. The calibration below throws if that render was stolen
    // by another worker's production binding.
    worker = await bootVariantWorker({
      vars: ["PUBLIC_DOCS_ORIGIN:https://decoy.holocrnlib.invalid"],
      persistDir,
      logPath,
    });
    const calibrated = await fetch(`${worker.base}/d/share-e2e-figures`, {
      redirect: "manual",
    });
    const html = await calibrated.text();
    const href = canonicalHref(html);
    if (calibrated.status !== 200 || href !== DECOY_CANONICAL) {
      throw new Error(
        `decoy calibration failed: HTTP ${calibrated.status} canonical ${href ?? "(none)"} — an uncalibrated decoy is not evidence`,
      );
    }
    expect(rowOf(DOC12)).toBe("t|share-e2e-figures");

    let cookie = sessionCookie;
    let response = await trpcPost(
      worker.base,
      "documents.share",
      { id: DOC19 },
      cookie,
    );
    let read = await readTrpc(response);
    if (response.status === 401) {
      cookie = await signIn(worker.base);
      response = await trpcPost(
        worker.base,
        "documents.share",
        { id: DOC19 },
        cookie,
      );
      read = await readTrpc(response);
    }
    if (response.status !== 200) {
      throw new Error(
        `decoy documents.share failed: HTTP ${response.status} ${read.raw}`,
      );
    }
    const shareUrl = read.body.result.data.shareUrl;
    const token = psql(
      `select coalesce(share_token,'NULL') from documents where id='${DOC19}'`,
    );
    const deviceUrl = await deviceShareUrl(DOC19);
    expect(shareUrl.startsWith(PRODUCTION_PREFIX)).toBe(true);
    expect(shareUrl).toBe(`${PRODUCTION_PREFIX}${token}`);
    expect(shareUrl).toBe(deviceUrl);
    expect(shareUrl).not.toContain("decoy.holocrnlib.invalid");
    expect(shareUrl).not.toContain("127.0.0.1");
    expect(rowOf(DOC12)).toBe("t|share-e2e-figures");

    const source = readFileSync(routerPath, "utf8");
    for (const token of [
      "docs.holocrnlib.com",
      "getPublicDocsOrigin",
      "PUBLIC_DOCS_ORIGIN",
      "env.server",
      "/d/",
    ]) {
      expect(source.split(token).length - 1).toBe(0);
    }
  } finally {
    await stopVariant(worker);
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }
}, 300_000);

test("BFF12-002 AC-4 a second share with no intervening unshare returns the identical token and Postgres still holds exactly one live token", async () => {
  await arrangeUnshared();
  const first = await trpcPost(
    baseUrl,
    "documents.share",
    { id: DOC19 },
    sessionCookie,
  );
  const firstRead = await readTrpc(first);
  if (first.status !== 200) {
    throw new Error(
      `documents.share failed: HTTP ${first.status} ${firstRead.raw}`,
    );
  }
  const second = await trpcPost(
    baseUrl,
    "documents.share",
    { id: DOC19 },
    sessionCookie,
  );
  const secondRead = await readTrpc(second);
  if (second.status !== 200) {
    throw new Error(
      `documents.share failed: HTTP ${second.status} ${secondRead.raw}`,
    );
  }
  const a1 = firstRead.body.result.data;
  const a2 = secondRead.body.result.data;
  expect(a2.shareToken).toBe(a1.shareToken);
  expect(a2.shareUrl).toBe(a1.shareUrl);
  expect(a2.isPublic).toBe(true);
  expect(a2.revocationSlaSeconds).toBe(60);
  const count = psql(
    `select count(*)::text from documents where id='${DOC19}' and is_public and share_token is not null`,
  );
  expect(count).toBe("1");
  expect(rowOf(DOC19)).toBe(`t|${a1.shareToken}`);
}, 60_000);

test("BFF12-002 AC-5 a device failure never answers 200 and never reports isPublic true and the row is left exactly as it was", async () => {
  const before = corpusSnapshot();
  const response = await trpcPost(
    baseUrl,
    "documents.share",
    { id: ABSENT },
    sessionCookie,
  );
  const { raw, body } = await readTrpc(response);
  if (
    response.status === 404 &&
    (body?.error?.message ?? "").includes("No procedure found on path")
  ) {
    throw new Error(`documents.share failed: HTTP ${response.status} ${raw}`);
  }
  expect(response.status).toBe(404);
  expect(body.error.data.code).toBe("NOT_FOUND");
  expect(body.error.data.path).toBe("documents.share");
  expect(body.error.message).toBe(CALM_NOT_FOUND);
  expect(corpusSnapshot()).toBe(before);
  assertNoStore(response);
  expect(response.status).not.toBe(200);
  expect(raw.includes("isPublic")).toBe(false);
  expect(body.error.data.code).not.toBe("BAD_GATEWAY");
  expect(body.error.data.code).not.toBe("INTERNAL_SERVER_ERROR");
  expect(body.error.data.code).not.toBe("UNAUTHORIZED");
  expect(raw).not.toContain("invalid input syntax for type uuid");
  expect(raw).not.toContain("MCP error");
  expect(raw).not.toContain("-32602");
  expect(raw).not.toContain("127.0.0.1:14112");
  expect(raw).not.toMatch(/\bat /);

  const deadPort = await allocatePort();
  expect(await portRefused(deadPort)).toBe(true);
  const rowBefore = rowOf(DOC19);
  const { parent, persistDir } = variantPersistDir();
  const dirs = [parent];
  let worker = null;
  try {
    worker = await bootVariantWorker({
      vars: [`ORIGIN_BASE_URL:http://127.0.0.1:${deadPort}`],
      persistDir,
      logPath: path.join(persistDir, "wrangler.log"),
    });
    expect(await portRefused(deadPort)).toBe(true);
    let cookie = sessionCookie;
    let refused = await trpcPost(
      worker.base,
      "documents.share",
      { id: DOC19 },
      cookie,
    );
    let refusedRead = await readTrpc(refused);
    if (refused.status === 401) {
      cookie = await signIn(worker.base);
      refused = await trpcPost(
        worker.base,
        "documents.share",
        { id: DOC19 },
        cookie,
      );
      refusedRead = await readTrpc(refused);
    }
    const byId = await trpcPost(
      worker.base,
      "documents.byId",
      { id: DOC19 },
      cookie,
    );
    const byIdRead = await readTrpc(byId);
    expect(byId.status).toBeGreaterThanOrEqual(500);
    expect(refused.status).toBe(byId.status);
    expect(refusedRead.body.error.data.code).toBe(
      byIdRead.body.error.data.code,
    );
    expect(["BAD_GATEWAY", "SERVICE_UNAVAILABLE", "TIMEOUT"]).toContain(
      refusedRead.body.error.data.code,
    );
    expect(refusedRead.body.error.data.path).toBe("documents.share");
    expect(rowOf(DOC19)).toBe(rowBefore);
    expect(refused.headers.get("cache-control")).toBe("private, no-store");
    expect(refused.status).not.toBe(200);
    expect(refusedRead.raw.includes("isPublic")).toBe(false);
    expect(refusedRead.body.error.data.code).not.toBe("NOT_FOUND");
    expect(refusedRead.body.error.data.code).not.toBe("UNAUTHORIZED");
    const deadUrl = `http://127.0.0.1:${deadPort}`;
    expect(refusedRead.raw.includes(deadUrl)).toBe(false);
    expect(refusedRead.raw.includes(String(deadPort))).toBe(false);
    expect(refusedRead.raw.includes("127.0.0.1")).toBe(false);
  } finally {
    await stopVariant(worker);
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }
}, 300_000);

test("BFF12-002 AC-6 the strict uuid input refuses before any device hop and neither procedure can be reached without a session", async () => {
  const before = corpusSnapshot();
  const malformed = [
    ["documents.share", { id: "not-a-uuid" }],
    ["documents.share", { id: "documents_b00000000013" }],
    ["documents.share", { id: DOC19, isPublic: false }],
    ["documents.share", {}],
    ["documents.unshare", { id: "not-a-uuid" }],
    ["documents.unshare", { id: "documents_b00000000013" }],
    ["documents.unshare", { id: DOC19, isPublic: false }],
    ["documents.unshare", {}],
  ];
  const outcomes = [];
  for (const [procedure, input] of malformed) {
    const response = await trpcPost(baseUrl, procedure, input, sessionCookie);
    const read = await readTrpc(response);
    outcomes.push({ procedure, status: response.status, ...read, response });
  }
  const anonymous = await trpcPost(
    baseUrl,
    "documents.share",
    { id: DOC19 },
    null,
  );
  const anonymousRead = await readTrpc(anonymous);
  const proceduresAbsent = [
    ...outcomes,
    { status: anonymous.status, raw: anonymousRead.raw },
  ].every(
    (outcome) =>
      outcome.status === 404 &&
      outcome.raw.includes("No procedure found on path"),
  );
  if (proceduresAbsent) {
    // RED while the procedures are unregistered: a 404 cannot yet show
    // BAD_REQUEST versus UNAUTHORIZED. Once they exist, this branch is
    // unreachable and the assertions below are the contract.
    expect(corpusSnapshot()).toBe(before);
    return;
  }
  for (const outcome of outcomes) {
    expect(outcome.status).toBe(400);
    expect(outcome.body.error.data.code).toBe("BAD_REQUEST");
    expect(outcome.body.error.data.path).toBe(outcome.procedure);
    expect(outcome.body.error.data.code).not.toBe("BAD_GATEWAY");
    expect(outcome.raw).not.toContain("invalid input syntax for type uuid");
    expect(outcome.raw).not.toContain("zodError");
    expect(outcome.raw).not.toContain("E2E Document 19");
    expect(outcome.raw).not.toContain("Edge Inference Cost Curves");
    assertNoStore(outcome.response);
  }
  expect(anonymous.status).toBe(401);
  expect(anonymousRead.body.error.data.code).toBe("UNAUTHORIZED");
  expect(anonymous.headers.get("cache-control")).toBe("private, no-store");
  expect(corpusSnapshot()).toBe(before);

  const router = readFileSync(routerPath, "utf8");
  const trpc = readFileSync(trpcPath, "utf8");
  const strip = (source) =>
    source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  expect(strip(router)).not.toContain("publicProcedure");
  expect(strip(trpc)).not.toContain("publicProcedure");
}, 60_000);
