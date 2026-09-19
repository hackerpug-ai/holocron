// LIB11-003 — document-states lane: /library/[documentId] wired to the real
// device (session → device.status → documents.byId), over a lane-owned
// PRIVATE stack this file boots and tears down itself — beside, never on,
// the held gate stack (no 8788, no 14112, no 55411, no .dev.vars).
//
// Tier-1 integration over REAL services (bff-003's private-stack shape
// extended to the full worker runtime, shell08-002's per-failure transports):
//  - a run-scoped private Postgres 18 cluster seeded by the REAL
//    `holo seed:e2e --reset --json` entrypoint (self-reports documents: 19,
//    document_assets: 6);
//  - the REAL Hono origin under the lane-scoped web key, fronted by the
//    harness's REAL wire-capture fixture — the Worker→origin observation
//    channel every /mcp and /health delta below is read from;
//  - the current vinext build served by a REAL workerd (`wrangler dev
//    --local` on a random port) with lane bindings passed as --var — the
//    lane never reads or writes packages/web/.dev.vars;
//  - the operator bootstrapped and signed in through the REAL /api/auth
//    sign-up + sign-in endpoints (the jar holds only what Set-Cookie
//    returned), and AC-3's chromium leg signed in through the REAL
//    /sign-in form;
//  - the AC-4 refusal leg re-booted against the REAL deployed Cloudflare
//    Access zone, whose live 403 text/html is re-proven in the same run —
//    never a stubbed refusal.
//
// Fail-closed gates before any assertion: the vinext build output must be
// newer than every source file under packages/web/{app,components,lib,
// server} (the lane builds when stale, then re-verifies), and the first
// signed-in render must add at least 1 request to THIS lane's wire capture —
// a worker that read someone else's bindings aborts the lane instead of
// passing its zero-delta negatives.
//
// RED evidence (stub page): AC-1..AC-4 fail on the stub's
// `This document could not be found.` render; AC-5's inner-render leg fails
// on status 200 where 307 is required. The forged-cookie leg already
// redirects through the (app) layout belt (regression guard).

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
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const OPERATOR_EMAIL = "operator@holocron.local";
// Run-scoped lane fixtures — never product secrets, never asserted against a
// real identity.
const OPERATOR_PASSWORD = "lib11-003-operator-password-9f2a";
const LANE_WEB_KEY = "lib11-003-lane-web-key-not-a-product-secret";
const LANE_AUTH_SECRET = "lib11-003-lane-auth-secret-not-a-product-secret";

// The deterministic seed ids (seed-e2e.ts docId() derivation).
const DOCUMENT_12_ID = "00000000-0000-4000-8000-b0000000000c";
const DOCUMENT_18_ID = "00000000-0000-4000-8000-b00000000012";
const ABSENT_ID = "00000000-0000-4000-8000-b000000000ff";
const MALFORMED_ID = "not-a-document-id";
const FIGURES_TOKEN = "share-e2e-figures";
const LONG_TOKEN = "share-e2e-long";
const EXPECTED_SEED = { documents: 19, document_assets: 6 };

// The REAL deployed Access front (SHELL08-002 AC-4 precedent): the refusal
// leg points the lane worker at it and re-proves its live 403 in-run.
const DEPLOYED_ZONE = "https://origin-docs.holocrnlib.com";

// The pinned copy literals (lib/device-status-copy.ts, EmptyState not-found).
const ASLEEP_PRIMARY = "your holocron is asleep";
const ASLEEP_MUTED = "Everything here needs the device. Nothing has been lost.";
const UNAUTHORIZED_PRIMARY = "your holocron is asking you to sign in again";
const NOT_FOUND_TITLE = "No document with that id";
const NOT_FOUND_MUTED =
  "It may have been rebuilt under a new id by a later run.";
const STUB_COPY = "This document could not be found.";

const EVIDENCE_DIR = process.env.LIB11_003_EVIDENCE_DIR ?? null;

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");

let laneDir;
let databaseUrl;
let workerBaseUrl;
let wireLogPath;
let sessionCookieHeader;
let laneJarPath;

const children = [];
let originChild = null;
let workerChild = null;
let originPort;
let wirePort;
let workerPort;
let originHealthUrl;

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

function killProcessGroup(child) {
  if (!child) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    // Already gone.
  }
}

async function killChildren() {
  // SIGTERM every process group, then WAIT for graceful exit before any
  // SIGKILL: a SIGKILLed postgres leaks its SysV semaphore set, and macOS's
  // SHMMNI (32) fills up across rapid lane re-boots — the exact failure the
  // initdb sweep below exists to recover from. Postgres removes its own IPC
  // when it shuts down cleanly.
  for (const { pid } of children.reverse()) {
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      // Already gone.
    }
  }
  const deadline = Date.now() + 15_000;
  const survivors = [];
  for (const { pid } of children) {
    while (Date.now() < deadline) {
      try {
        process.kill(-pid, 0);
        await new Promise((resolve) => setTimeout(resolve, 250));
      } catch {
        break;
      }
    }
    try {
      process.kill(-pid, 0);
      survivors.push(pid);
    } catch {
      // Exited gracefully.
    }
  }
  for (const pid of survivors) {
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

async function portFree(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(true);
    });
  });
}

function writeEvidence(name, payload) {
  if (!EVIDENCE_DIR) return;
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    path.join(EVIDENCE_DIR, name),
    `${JSON.stringify(payload, null, 2)}\n`,
  );
}

function writeEvidenceText(name, text) {
  if (!EVIDENCE_DIR) return null;
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const target = path.join(EVIDENCE_DIR, name);
  writeFileSync(target, text);
  return target;
}

function runCurl(args) {
  const result = spawnSync("curl", args, { encoding: "utf8" });
  if (result.status !== 0 && !result.stdout) {
    throw new Error(
      `curl ${args.join(" ")} failed: ${result.stderr?.slice(-300) ?? "no output"}`,
    );
  }
  return result.stdout;
}

/** Postgres 18 binaries (the platform's pgvector migration needs @18). */
function pg18Bin(name) {
  if (process.env.LIB11_003_PG18_BIN) {
    return path.join(process.env.LIB11_003_PG18_BIN, name);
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

// ── HTML reading helpers ─────────────────────────────────────────────────

/** The rendered text: comments (React's SSR text-node separators) and tags
 * stripped, whitespace collapsed — so band literals read the way they do on
 * screen. */
function textContent(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, " ");
}

function countLiteral(html, literal) {
  return html.split(literal).length - 1;
}

function countTestid(html, testid, tag = "[a-zA-Z][a-zA-Z0-9-]*") {
  const pattern = new RegExp(`<${tag}[^>]*\\sdata-testid="${testid}"`, "g");
  return (html.match(pattern) ?? []).length;
}

/** src attributes of real DOM <img> tags. The RSC flight payload escapes its
 * quotes, so a quoted `src="` only matches rendered markup — the markdown
 * carried in the flight data can never inflate the count. */
/** The rendered document markup: the RSC flight inlining (script blocks)
 * carries the raw markdown — `<img` tags and all — so every DOM count below
 * reads the markup only, never the payload. */
function domMarkup(html) {
  return html.replace(/<script[\s\S]*?<\/script>/g, "");
}

function imgSrcs(html) {
  return [...domMarkup(html).matchAll(/<img\b[^>]*?>/g)]
    .map((match) => match[0].match(/\ssrc="([^"]*)"/)?.[1])
    .filter((src) => typeof src === "string");
}

function bandHtml(html) {
  return (
    html.match(/data-provenance-band="true"[\s\S]*?<\/header>/)?.[0] ?? null
  );
}

/** The provenance band's date label (`<time>` inside the band header). */
function bandDateLabel(html) {
  const band = bandHtml(html);
  if (!band) return null;
  const time = band.match(/<time[^>]*>([\s\S]*?)<\/time>/);
  return time ? time[1].trim() : null;
}

/** The band's full text content — date, reading time, word count, category —
 * scoped to the band so prose words (doc 18 says "research" often) can never
 * satisfy a band assertion. */
function bandText(html) {
  const band = bandHtml(html);
  return band ? textContent(band).trim() : null;
}

async function getPageWithJar(pathname) {
  const response = await fetch(`${workerBaseUrl}${pathname}`, {
    headers: { cookie: sessionCookieHeader },
    redirect: "manual",
  });
  return {
    status: response.status,
    headers: response.headers,
    html: await response.text(),
  };
}

// ── wire capture reads ───────────────────────────────────────────────────

function readWire() {
  if (!existsSync(wireLogPath)) return [];
  return readFileSync(wireLogPath, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
}

function wireCounts() {
  const entries = readWire().filter((e) => typeof e.path === "string");
  const pathOf = (e) => e.path.split("?")[0];
  return {
    mcp: entries.filter((e) => pathOf(e) === "/mcp").length,
    health: entries.filter((e) => pathOf(e) === "/health").length,
  };
}

// ── vinext build freshness gate (fail closed) ────────────────────────────

function walkFiles(root, visit) {
  if (!existsSync(root)) return;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) walkFiles(full, visit);
    else visit(full, statSync(full));
  }
}

function newestMtime(root) {
  let newest = 0;
  walkFiles(root, (_file, stats) => {
    if (stats.mtimeMs > newest) newest = stats.mtimeMs;
  });
  return newest;
}

function buildIsFresh() {
  const distDir = path.join(webRoot, "dist");
  if (!existsSync(path.join(distDir, "client"))) return false;
  const distMtime = newestMtime(distDir);
  for (const dir of ["app", "components", "lib", "server"]) {
    if (newestMtime(path.join(webRoot, dir)) > distMtime) return false;
  }
  // next.config.ts and proxy.ts are build inputs too (the config's headers()
  // and the proxy's operator Cache-Control stamp bake into the worker
  // bundle) — a stale input must trigger a rebuild, or the lane would grade
  // a worker serving the previous cache policy.
  for (const file of ["next.config.ts", "proxy.ts"]) {
    if (statSync(path.join(webRoot, file)).mtimeMs > distMtime) {
      return false;
    }
  }
  return true;
}

function ensureFreshVinextBuild() {
  if (!buildIsFresh()) {
    const logPath = path.join(laneDir, "vinext-build.log");
    const build = spawnSync(
      "pnpm",
      ["--filter", "@holocron/web", "run", "build:worker"],
      {
        cwd: repoRoot,
        encoding: "utf8",
        timeout: 600_000,
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    if (build.status !== 0) {
      throw new Error(
        `vinext build failed (exit ${build.status}): ${String(
          build.stderr ?? "",
        ).slice(-600)}`,
      );
    }
    writeEvidenceText(
      "vinext-build.log",
      `rebuilt by the lane\nlog: ${logPath}`,
    );
  }
  // Fail closed: still stale (or missing) after the attempted build.
  if (!buildIsFresh()) {
    throw new Error(
      "the vinext build output is older than the source tree — the lane refuses " +
        "to grade a stale worker (remedy: pnpm --filter @holocron/web run build:worker)",
    );
  }
}

// ── lane service lifecycle ───────────────────────────────────────────────

const ORIGIN_ENV = () => ({
  ...process.env,
  DATABASE_URL: databaseUrl,
  PORT: String(originPort),
  HOLO_BIND_HOST: "127.0.0.1",
  HOLO_KEY_WEB: LANE_WEB_KEY,
  HOLO_BLOB_ROOT: path.join(laneDir, "holocron-blobs"),
  HOLO_ORIGIN_REQUEST_LOG: "1",
  HOLO_ORIGIN_REQUEST_LOG_PATH: path.join(laneDir, "origin-request-log.jsonl"),
});

function startOrigin() {
  originChild = spawnDetached(
    "origin",
    "bun",
    ["packages/platform/src/index.ts"],
    ORIGIN_ENV(),
    "origin.log",
  );
  return waitFor(ORIGIN_BOOT_DEADLINE_MS, "origin", async () => {
    try {
      const res = await fetch(originHealthUrl, {
        signal: AbortSignal.timeout(3000),
      });
      return { done: res.ok, detail: `health ${res.status}` };
    } catch {
      return { done: false, detail: "not accepting yet" };
    }
  });
}

async function stopOrigin() {
  killProcessGroup(originChild);
  const deadline = Date.now() + 15_000;
  while (!(await portFree(originPort))) {
    if (Date.now() > deadline) {
      throw new Error(`the lane origin never released :${originPort}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

const WORKER_VARS = (overrides = []) => [
  `ORIGIN_BASE_URL:http://127.0.0.1:${wirePort}`,
  `HOLO_KEY_WEB:${LANE_WEB_KEY}`,
  `BETTER_AUTH_URL:http://127.0.0.1:${workerPort}`,
  `BETTER_AUTH_SECRET:${LANE_AUTH_SECRET}`,
  `AUTH_ALLOW_BOOTSTRAP:1`,
  `CF_ACCESS_CLIENT_ID:local-lane-access-client-id`,
  `CF_ACCESS_CLIENT_SECRET:local-lane-access-client-secret`,
  ...overrides,
];

async function bootWorker(varsOverride) {
  const args = [
    "--filter",
    "@holocron/web",
    "exec",
    "wrangler",
    "dev",
    "--local",
    "--port",
    String(workerPort),
    "--persist-to",
    path.join(laneDir, "wrangler-state"),
  ];
  for (const pair of WORKER_VARS(varsOverride)) args.push("--var", pair);
  workerChild = spawnDetached(
    "worker",
    "pnpm",
    args,
    { ...process.env, CI: "1" },
    "worker.log",
  );
  await waitFor(WORKER_BOOT_DEADLINE_MS, "worker", async () => {
    if (!existsSync(path.join(laneDir, "worker.log"))) {
      return { done: false, detail: "no worker log yet" };
    }
    try {
      const res = await fetch(`${workerBaseUrl}/sign-in`, {
        signal: AbortSignal.timeout(3000),
        redirect: "manual",
      });
      return { done: res.status > 0, detail: `status ${res.status}` };
    } catch {
      return { done: false, detail: "workerd not serving yet" };
    }
  });
}

async function stopWorker() {
  killProcessGroup(workerChild);
  const deadline = Date.now() + 30_000;
  while (!(await portFree(workerPort))) {
    if (Date.now() > deadline) {
      throw new Error(`the lane worker never released :${workerPort}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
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

const ORIGIN_BOOT_DEADLINE_MS = 180_000;
const WORKER_BOOT_DEADLINE_MS = 180_000;
const SEED_DEADLINE_MS = 300_000;

/**
 * LIB11-002's known macOS failure mode: kern.sysv.shmmni is 32, and SHM
 * segments from SIGKILLed lane postmasters accumulate until initdb can no
 * longer create shared memory. macOS `ipcs -m` prints no nattch, so the
 * safety test is process liveness via `ipcs -m -p`: a segment is swept ONLY
 * when it is owned by this user AND both its creator and last-operator PIDs
 * are gone (or zombies) — a RUNNING cluster's postmaster (the held gate's
 * included) keeps its segment alive by definition. Returns what was removed,
 * for the evidence record.
 */
function sweepStaleZeroAttachmentSegments() {
  const removed = [];
  const listing = spawnSync("ipcs", ["-m", "-p"], { encoding: "utf8" });
  if (listing.status !== 0 || !listing.stdout) return removed;
  // USER is not always exported (agent shells); id -un is the authority.
  const user =
    spawnSync("id", ["-un"], { encoding: "utf8" }).stdout?.trim() ?? "";
  const alive = (pid) => {
    if (!/^\d+$/.test(pid)) return false;
    const probe = spawnSync("ps", ["-p", pid, "-o", "stat="], {
      encoding: "utf8",
    });
    const stat = probe.stdout?.trim() ?? "";
    return stat.length > 0 && !stat.startsWith("Z");
  };
  for (const line of listing.stdout.split("\n")) {
    const cols = line.trim().split(/\s+/);
    // macOS `ipcs -m -p`: T ID KEY MODE OWNER GROUP CPID LPID
    if (cols.length < 8 || cols[0] !== "m") continue;
    const [, id, , , owner, , cpid, lpid] = cols;
    if (owner !== user || alive(cpid) || alive(lpid)) continue;
    const removal = spawnSync("ipcrm", ["-m", id], { encoding: "utf8" });
    if (removal.status === 0) removed.push(id);
  }
  return removed;
}

// ── lane boot ────────────────────────────────────────────────────────────

beforeAll(async () => {
  laneDir = mkdtempSync(path.join(tmpdir(), "lib11-003-lane-"));

  // 1. Private Postgres 18 cluster (never the shared nonprod, never 55411).
  const pgPort = allocatePort();
  const pgData = path.join(laneDir, "pgdata");
  let initdb = spawnSync(
    pg18Bin("initdb"),
    ["-D", pgData, "-U", "postgres", "-A", "trust"],
    { encoding: "utf8" },
  );
  if (initdb.status !== 0 && /shared memory|shmem/i.test(initdb.stderr ?? "")) {
    // The known SHMMNI exhaustion: recover this lane by sweeping only this
    // user's zero-attachment semaphore sets, then retry initdb once.
    const swept = sweepStaleZeroAttachmentSegments();
    writeEvidence("initdb-shm-sweep.json", {
      sweptSemaphores: swept,
      retriedInitdb: true,
    });
    initdb = spawnSync(
      pg18Bin("initdb"),
      ["-D", pgData, "-U", "postgres", "-A", "trust"],
      { encoding: "utf8" },
    );
  }
  if (initdb.status !== 0) {
    throw new Error(`initdb failed: ${(initdb.stderr ?? "").slice(-400)}`);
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

  // 2. Wire capture + real Hono origin under the lane web key.
  wirePort = allocatePort();
  originPort = allocatePort();
  workerPort = allocatePort();
  workerBaseUrl = `http://127.0.0.1:${workerPort}`;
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

  await startOrigin();

  // 3. Real seed entrypoint against the private cluster.
  const seed = spawnDetached(
    "seed",
    "bun",
    ["packages/platform/src/cli/holo.ts", "seed:e2e", "--reset", "--json"],
    {
      ...process.env,
      DATABASE_URL: databaseUrl,
      HOLO_E2E_ORIGIN_BASE_URL: `http://127.0.0.1:${originPort}`,
      HOLO_BLOB_ROOT: path.join(laneDir, "holocron-blobs"),
    },
    "seed.log",
  );
  await waitFor(SEED_DEADLINE_MS, "seed", async () => ({
    done: seed.exitCode !== null || seed.signalCode !== null,
    detail: `exit=${seed.exitCode} signal=${seed.signalCode}`,
  }));
  if (seed.exitCode !== 0) {
    const log = readFileSync(path.join(laneDir, "seed.log"), "utf8").slice(
      -800,
    );
    throw new Error(`seed:e2e failed (exit ${seed.exitCode}): ${log}`);
  }
  const seedStdout = readFileSync(path.join(laneDir, "seed.log"), "utf8");
  const seedReport = JSON.parse(
    seedStdout.slice(seedStdout.indexOf("{"), seedStdout.lastIndexOf("}") + 1),
  );
  if (
    seedReport.documents !== EXPECTED_SEED.documents ||
    seedReport.document_assets !== EXPECTED_SEED.document_assets
  ) {
    throw new Error(
      `seed report does not carry the sprint fixture: ${JSON.stringify(seedReport)}`,
    );
  }

  // 4. Fail-closed freshness gate over the CURRENT vinext build.
  ensureFreshVinextBuild();

  // 5. Real D1 auth migrations into the lane's persisted wrangler state.
  const migrations = spawnSync(
    "pnpm",
    [
      "--filter",
      "@holocron/web",
      "exec",
      "wrangler",
      "d1",
      "migrations",
      "apply",
      "DB",
      "--local",
      "--persist-to",
      path.join(laneDir, "wrangler-state"),
    ],
    {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 120_000,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, CI: "1" },
    },
  );
  writeEvidenceText("d1-migrations.log", migrations.stdout ?? "");
  if (migrations.status !== 0) {
    throw new Error(
      `wrangler d1 migrations apply failed: ${(migrations.stderr ?? "").slice(-400)}`,
    );
  }

  // 6. The real workerd serving the current build with lane bindings.
  await bootWorker();

  // 7. Operator bootstrap + sign-in through the REAL /api/auth endpoints.
  const signUp = await fetch(`${workerBaseUrl}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: workerBaseUrl },
    body: JSON.stringify({
      email: OPERATOR_EMAIL,
      password: OPERATOR_PASSWORD,
      name: "LIB11-003 Operator",
    }),
  });
  if (!signUp.ok && signUp.status !== 422) {
    throw new Error(
      `real sign-up failed: ${signUp.status} ${await signUp.text().catch(() => "")}`,
    );
  }
  const signIn = await fetch(`${workerBaseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: workerBaseUrl },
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
  laneJarPath = path.join(laneDir, "session.jar");
  writeFileSync(laneJarPath, sessionCookieHeader);

  // 8. Calibration (fail closed): the first signed-in render must add at
  // least 1 request to THIS lane's wire capture — a worker that read
  // someone else's bindings would show a zero delta here.
  const before = wireCounts();
  const calibration = await getPageWithJar("/library");
  const after = wireCounts();
  writeEvidence("lane-boot.json", {
    seeded: seedReport,
    originHealth: originHealthUrl,
    wireCapture: wireLogPath,
    worker: workerBaseUrl,
    signedInAs: OPERATOR_EMAIL,
    calibration: {
      status: calibration.status,
      healthDelta: after.health - before.health,
      mcpDelta: after.mcp - before.mcp,
    },
  });
  if (calibration.status !== 200) {
    throw new Error(
      `the calibration render answered ${calibration.status}, not 200 — the lane aborts`,
    );
  }
  if (after.health - before.health < 1) {
    throw new Error(
      "the calibration render added 0 requests to THIS lane's wire capture — " +
        "the worker is not reaching this lane's origin; refusing to grade " +
        "zero-delta negatives against an unproven worker",
    );
  }
}, 900_000);

afterAll(async () => {
  await killChildren();
  if (laneDir && process.env.LIB11_003_KEEP_LANE_DIR !== "1") {
    rmSync(laneDir, { recursive: true, force: true });
  }
});

// ── AC-1 — documents 12 and 18 render from real device data ──────────────

test("LIB11-003 AC-1 documents 12 and 18 render from real device data with the public page's provenance band", async () => {
  // Case 1 — document 12 (figures) beside its public page.
  {
    const before = wireCounts();
    const page = await getPageWithJar(`/library/${DOCUMENT_12_ID}`);
    const after = wireCounts();
    writeEvidenceText("ac1-doc12-operator.html", page.html);
    writeEvidence("ac1-doc12-operator.json", {
      status: page.status,
      cacheControl: page.headers.get("cache-control"),
      xHolocronCache: page.headers.get("x-holocron-cache"),
      readingColumn: countTestid(page.html, "document-reading-column"),
      title: countLiteral(
        page.html,
        '<h1 class="reading-title">Edge Inference Cost Curves</h1>',
      ),
      bandText: countLiteral(textContent(page.html), "2 min · 328 words"),
      category: countLiteral(textContent(page.html), "ai-roi"),
      operatorAssetSrcs: imgSrcs(page.html).filter((src) =>
        src.startsWith(`/library/${DOCUMENT_12_ID}/assets/`),
      ).length,
      publicBaseLeak: imgSrcs(page.html).filter((src) =>
        src.includes(`/d/${FIGURES_TOKEN}/assets/`),
      ).length,
      stubCopy: countLiteral(textContent(page.html), STUB_COPY),
      epoch1970: countLiteral(textContent(page.html), "1 January 1970"),
      shareSwitch: countLiteral(textContent(page.html), "Share publicly"),
      askAboutThis: countLiteral(textContent(page.html), "Ask about this"),
      mcpDelta: after.mcp - before.mcp,
      healthDelta: after.health - before.health,
      operatorDateLabel: bandDateLabel(page.html),
    });

    expect(page.status).toBe(200);

    expect(countTestid(page.html, "document-reading-column")).toBe(1);
    expect(
      countLiteral(
        page.html,
        '<h1 class="reading-title">Edge Inference Cost Curves</h1>',
      ),
    ).toBe(1);
    expect(bandText(page.html)).toContain("2 min · 328 words");
    expect(bandText(page.html)).toContain("ai-roi");

    // Distinct srcs (each figure renders twice: the inline image plus its
    // enlarged popover copy).
    const operatorSrcs = [
      ...new Set(
        imgSrcs(page.html).filter((src) =>
          src.startsWith(`/library/${DOCUMENT_12_ID}/assets/`),
        ),
      ),
    ];
    expect(operatorSrcs.length).toBe(3);

    // The named stub is gone, no epoch-misread date, no dead controls.
    expect(countLiteral(textContent(page.html), STUB_COPY)).toBe(0);
    expect(countLiteral(textContent(page.html), "1 January 1970")).toBe(0);
    expect(countLiteral(textContent(page.html), "Share publicly")).toBe(0);
    expect(countLiteral(textContent(page.html), "Ask about this")).toBe(0);
    expect(
      imgSrcs(page.html).filter((src) =>
        src.includes(`/d/${FIGURES_TOKEN}/assets/`),
      ).length,
    ).toBe(0);

    // One probe, a real device read.
    expect(after.health - before.health).toBe(1);
    expect(after.mcp - before.mcp).toBeGreaterThanOrEqual(1);

    // The public page on the same worker: band parity + the 2 absolute srcs.
    const pub = await fetch(`${workerBaseUrl}/d/${FIGURES_TOKEN}`, {
      redirect: "manual",
    });
    const pubHtml = await pub.text();
    writeEvidenceText("ac1-doc12-public.html", pubHtml);
    writeEvidence("ac1-doc12-public.json", {
      status: pub.status,
      bandText: countLiteral(textContent(pubHtml), "2 min · 328 words"),
      absoluteSrcs: imgSrcs(pubHtml).filter((src) =>
        src.includes(`/article/${FIGURES_TOKEN}/assets/`),
      ).length,
      publicDateLabel: bandDateLabel(pubHtml),
    });
    expect(pub.status).toBe(200);
    expect(bandText(pubHtml)).toContain("2 min · 328 words");
    expect(
      new Set(
        imgSrcs(pubHtml).filter((src) =>
          src.includes(`/article/${FIGURES_TOKEN}/assets/`),
        ),
      ).size,
    ).toBe(2);
    // Band date labels agree across the two mounts.
    expect(bandDateLabel(page.html)).toBeTruthy();
    expect(bandDateLabel(page.html)).toBe(bandDateLabel(pubHtml));

    // TC-1: private, never cached (asserted last so a header regression
    // never masks the content contract above) — on the document page and on
    // the other operator page surfaces this lane receives.
    expect(page.headers.get("cache-control") ?? "").toContain("private");
    expect(page.headers.get("cache-control") ?? "").toContain("no-store");
    expect(page.headers.get("x-holocron-cache")).toBeNull();
    const listPage = await getPageWithJar("/library");
    expect(listPage.headers.get("cache-control") ?? "").toContain("private");
    expect(listPage.headers.get("cache-control") ?? "").toContain("no-store");
    const chatsPage = await getPageWithJar("/chats");
    expect(chatsPage.headers.get("cache-control") ?? "").toContain("private");
    expect(chatsPage.headers.get("cache-control") ?? "").toContain("no-store");
  }

  // Case 2 — document 18 (long form).
  {
    const page = await getPageWithJar(`/library/${DOCUMENT_18_ID}`);
    writeEvidenceText("ac1-doc18-operator.html", page.html);
    writeEvidence("ac1-doc18-operator.json", {
      status: page.status,
      band: bandText(page.html),
      h2Count: countLiteral(page.html, "<h2"),
      stubCopy: countLiteral(textContent(page.html), STUB_COPY),
    });

    expect(page.status).toBe(200);
    expect(bandText(page.html)).toContain("12 March 2026");
    expect(bandText(page.html)).toContain("25 min · 4,925 words");
    expect(bandText(page.html)).toContain("research");
    // The 14 section headings share the typeset h2's class prefix; the
    // operator chrome's visually-hidden dialog title (an <h2> of its own)
    // must not satisfy the column's count.
    expect(countLiteral(domMarkup(page.html), '<h2 class="group')).toBe(14);
    expect(countLiteral(textContent(page.html), STUB_COPY)).toBe(0);

    const pub = await fetch(`${workerBaseUrl}/d/${LONG_TOKEN}`, {
      redirect: "manual",
    });
    const pubHtml = await pub.text();
    writeEvidenceText("ac1-doc18-public.html", pubHtml);
    expect(pub.status).toBe(200);
    expect(bandText(pubHtml)).toContain("12 March 2026");
    expect(bandText(pubHtml)).toContain("25 min · 4,925 words");
    expect(bandDateLabel(page.html)).toBe(bandDateLabel(pubHtml));
  }
}, 300_000);

// ── AC-2 — missing / malformed / out-of-archive ids answer 404 ───────────

test("LIB11-003 AC-2 a missing, malformed or out-of-archive id answers 404 with the not-found state inside the shell", async () => {
  // Case 1 — absent uuid: the device was asked, then the calm not-found.
  {
    const before = wireCounts();
    const page = await getPageWithJar(`/library/${ABSENT_ID}`);
    const after = wireCounts();
    writeEvidenceText("ac2-absent.html", page.html);
    writeEvidence("ac2-absent.json", {
      status: page.status,
      notFoundTitle: countLiteral(textContent(page.html), NOT_FOUND_TITLE),
      notFoundMuted: countLiteral(textContent(page.html), NOT_FOUND_MUTED),
      backLink: countLiteral(page.html, 'href="/library"'),
      shell: countTestid(page.html, "operator-sign-out"),
      readingColumn: countTestid(page.html, "document-reading-column"),
      titleLeak: countLiteral(
        textContent(page.html),
        "Edge Inference Cost Curves",
      ),
      stubCopy: countLiteral(textContent(page.html), STUB_COPY),
      mcpDelta: after.mcp - before.mcp,
      healthDelta: after.health - before.health,
    });

    expect(page.status).toBe(404);
    expect(countLiteral(textContent(page.html), NOT_FOUND_TITLE)).toBe(1);
    expect(countLiteral(textContent(page.html), NOT_FOUND_MUTED)).toBe(1);
    expect(countLiteral(page.html, 'href="/library"')).toBeGreaterThanOrEqual(
      1,
    );
    expect(countLiteral(textContent(page.html), "Back to the Library")).toBe(1);
    // Inside the shell: the authenticated operator chrome. Identity and sign
    // out render only inside AppShell — the nav rail itself navigates through
    // router.push, so it emits no anchor hrefs to grep.
    expect(countTestid(page.html, "operator-sign-out")).toBe(1);
    expect(countTestid(page.html, "operator-identity")).toBe(1);
    expect(after.mcp - before.mcp).toBeGreaterThanOrEqual(1);
    expect(countTestid(page.html, "document-reading-column")).toBe(0);
    expect(
      countLiteral(textContent(page.html), "Edge Inference Cost Curves"),
    ).toBe(0);
    expect(countLiteral(textContent(page.html), STUB_COPY)).toBe(0);
  }

  // Case 2 — malformed id: refused BEFORE any device request.
  {
    const before = wireCounts();
    const page = await getPageWithJar(`/library/${MALFORMED_ID}`);
    const after = wireCounts();
    writeEvidenceText("ac2-malformed.html", page.html);
    writeEvidence("ac2-malformed.json", {
      status: page.status,
      notFoundTitle: countLiteral(textContent(page.html), NOT_FOUND_TITLE),
      mcpDelta: after.mcp - before.mcp,
      healthDelta: after.health - before.health,
    });

    expect(page.status).toBe(404);
    expect(countLiteral(textContent(page.html), NOT_FOUND_TITLE)).toBe(1);
    expect(after.mcp - before.mcp).toBe(0);
    expect(after.health - before.health).toBe(0);
  }

  // Case 3 — a real seeded conversation id: not a document, 404, no leak.
  {
    const conv = spawnSync(
      pg18Bin("psql"),
      [databaseUrl, "-Atc", "SELECT id FROM conversations ORDER BY id LIMIT 1"],
      { encoding: "utf8" },
    );
    const conversationId = conv.stdout?.trim();
    expect(conversationId).toBeTruthy();

    const before = wireCounts();
    const page = await getPageWithJar(`/library/${conversationId}`);
    const after = wireCounts();
    const row = spawnSync(
      pg18Bin("psql"),
      [
        databaseUrl,
        "-Atc",
        `SELECT title FROM conversations WHERE id = '${conversationId}'`,
      ],
      { encoding: "utf8" },
    );
    const conversationTitle = row.stdout?.trim() ?? "";

    writeEvidence("ac2-conversation-id.json", {
      conversationId,
      status: page.status,
      notFoundTitle: countLiteral(textContent(page.html), NOT_FOUND_TITLE),
      titleLeak: conversationTitle
        ? countLiteral(textContent(page.html), conversationTitle)
        : null,
      shell: countTestid(page.html, "operator-sign-out"),
      mcpDelta: after.mcp - before.mcp,
    });

    expect(page.status).toBe(404);
    expect(countLiteral(textContent(page.html), NOT_FOUND_TITLE)).toBe(1);
    if (conversationTitle) {
      expect(countLiteral(textContent(page.html), conversationTitle)).toBe(0);
    }
    // Inside the shell (see case 1).
    expect(countTestid(page.html, "operator-sign-out")).toBe(1);
  }
}, 240_000);

// ── AC-5 — no valid session is sent to sign-in before any device request ─

test("LIB11-003 AC-5 no valid session is sent to sign-in before any device request", async () => {
  // Case 1 — cookie-less + the proxy-skipping inner-render header.
  {
    const before = wireCounts();
    const bodyFile = path.join(laneDir, "ac5-inner.html");
    const meta = runCurl([
      "-sS",
      "-m",
      "40",
      "-o",
      bodyFile,
      "-w",
      "%{http_code} %{redirect_url}",
      "-H",
      "x-holocron-inner-render: 1",
      `${workerBaseUrl}/library/${DOCUMENT_12_ID}`,
    ]).trim();
    const after = wireCounts();
    const body = readFileSync(bodyFile, "utf8");
    writeEvidenceText("ac5-inner-render.html", body);
    writeEvidence("ac5-inner-render.json", {
      meta,
      mcpDelta: after.mcp - before.mcp,
      healthDelta: after.health - before.health,
      titleLeak: countLiteral(textContent(body), "Edge Inference Cost Curves"),
      notFoundLeak: countLiteral(textContent(body), NOT_FOUND_TITLE),
    });

    expect(meta).toBe(`307 ${workerBaseUrl}/sign-in`);
    expect(after.mcp - before.mcp).toBe(0);
    expect(after.health - before.health).toBe(0);
    expect(countLiteral(textContent(body), "Edge Inference Cost Curves")).toBe(
      0,
    );
    expect(countLiteral(textContent(body), NOT_FOUND_TITLE)).toBe(0);
    expect(countLiteral(textContent(body), STUB_COPY)).toBe(0);
  }

  // Case 2 — a forged session cookie (regression guard: already redirects).
  {
    const before = wireCounts();
    const bodyFile = path.join(laneDir, "ac5-forged.html");
    const meta = runCurl([
      "-sS",
      "-m",
      "40",
      "-o",
      bodyFile,
      "-w",
      "%{http_code} %{redirect_url}",
      "-H",
      "Cookie: better-auth.session_token=forged.not-a-session",
      `${workerBaseUrl}/library/${DOCUMENT_12_ID}`,
    ]).trim();
    const after = wireCounts();
    const body = readFileSync(bodyFile, "utf8");
    writeEvidenceText("ac5-forged.html", body);
    writeEvidence("ac5-forged.json", {
      meta,
      mcpDelta: after.mcp - before.mcp,
      healthDelta: after.health - before.health,
      captionLeak: countLiteral(textContent(body), "Seeded evaluation chart"),
    });

    expect(meta).toBe(`307 ${workerBaseUrl}/sign-in`);
    expect(after.mcp - before.mcp).toBe(0);
    expect(after.health - before.health).toBe(0);
    expect(countLiteral(textContent(body), "Seeded evaluation chart")).toBe(0);
  }
}, 180_000);

// ── AC-3 — asleep state and one-click in-place recovery ──────────────────

test("LIB11-003 AC-3 an unreachable device renders the named asleep state and one Retry restores the document at the same URL", async () => {
  // Stop the lane's own origin: its process group SIGTERMed, port refused.
  await stopOrigin();
  expect(await portFree(originPort)).toBe(true);

  try {
    // Case 1 — api_client while the origin is down.
    const stopped = await getPageWithJar(`/library/${DOCUMENT_18_ID}`);
    writeEvidenceText("ac3-asleep.html", stopped.html);
    writeEvidence("ac3-asleep.json", {
      status: stopped.status,
      asleepCopy: countLiteral(textContent(stopped.html), ASLEEP_PRIMARY),
      mutedCopy: countLiteral(textContent(stopped.html), ASLEEP_MUTED),
      retryControls: countTestid(stopped.html, "device-retry"),
      notFoundLeak: countLiteral(textContent(stopped.html), NOT_FOUND_TITLE),
      titleLeak: countLiteral(
        textContent(stopped.html),
        "Edge Inference Cost Curves",
      ),
      bandLeak: countLiteral(textContent(stopped.html), "25 min · 4,925 words"),
      readingColumn: countTestid(stopped.html, "document-reading-column"),
    });

    expect(countLiteral(textContent(stopped.html), ASLEEP_PRIMARY)).toBe(1);
    expect(countLiteral(textContent(stopped.html), ASLEEP_MUTED)).toBe(1);
    expect(countTestid(stopped.html, "device-retry")).toBe(1);
    expect(countLiteral(textContent(stopped.html), NOT_FOUND_TITLE)).toBe(0);
    expect(
      countLiteral(textContent(stopped.html), "Edge Inference Cost Curves"),
    ).toBe(0);
    expect(
      countLiteral(textContent(stopped.html), "25 min · 4,925 words"),
    ).toBe(0);
    expect(countTestid(stopped.html, "document-reading-column")).toBe(0);

    // Case 2 — chromium: see the banner, restart the origin, click Retry once.
    const { chromium } = await import("@playwright/test");
    const browser = await chromium.launch();
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto(`${workerBaseUrl}/sign-in`);
      const form = page.getByTestId("sign-in-form");
      await form.getByLabel("Email").fill(OPERATOR_EMAIL);
      await form.getByLabel("Password").fill(OPERATOR_PASSWORD);
      await form.getByRole("button", { name: "Sign in" }).click();
      await page.waitForURL((url) => url.pathname === "/chats");

      await page.goto(`${workerBaseUrl}/library/${DOCUMENT_18_ID}`);
      await page
        .getByTestId("device-unreachable-banner")
        .waitFor({ timeout: 30_000 });

      // Restart the lane origin with the identical command, keys, database.
      await startOrigin();

      await page.getByTestId("device-retry").click();
      await page
        .getByRole("heading", { name: "Edge Inference Cost Curves" })
        .waitFor({ timeout: 10_000 });

      const restored = textContent(await page.content());
      writeEvidence("ac3-retry-restored.json", {
        url: page.url(),
        titleVisible: restored.includes("Edge Inference Cost Curves"),
        bandVisible: restored.includes("25 min · 4,925 words"),
        bannerGone:
          (await page.getByTestId("device-unreachable-banner").count()) === 0,
        retryClicks: 1,
      });
      if (EVIDENCE_DIR) {
        await page.screenshot({
          path: path.join(EVIDENCE_DIR, "ac3-retry-restored.png"),
          fullPage: true,
        });
      }

      expect(page.url()).toBe(`${workerBaseUrl}/library/${DOCUMENT_18_ID}`);
      expect(restored).toContain("25 min · 4,925 words");
      expect(await page.getByTestId("device-unreachable-banner").count()).toBe(
        0,
      );
      expect(await page.getByTestId("document-reading-column").count()).toBe(1);
      expect(page.url()).not.toContain("/sign-in");
    } finally {
      await browser.close();
    }
  } finally {
    // Leave a healthy origin for any later leg (AC-4 re-boots the worker).
    if (
      !(await fetch(originHealthUrl)
        .then((r) => r.ok)
        .catch(() => false))
    ) {
      await stopOrigin();
      await startOrigin();
    }
  }
}, 420_000);

// ── AC-4 — the real zone's refusal drives the unauthorized state ─────────

test("LIB11-003 AC-4 a device that refuses the Worker renders the unauthorized state with no redirect", async () => {
  // Re-boot the lane worker at the REAL deployed zone (same persist dir, same
  // auth secret, so the D1 session survives), then re-prove the zone's live
  // refusal in the same run — never a stubbed 403.
  await stopWorker();
  const zoneProbe = runCurl([
    "-sS",
    "-m",
    "8",
    "-o",
    "/dev/null",
    "-w",
    "%{http_code} %{content_type}",
    `${DEPLOYED_ZONE}/health`,
  ]).trim();
  writeEvidence("ac4-zone-health.json", { zoneHealth: zoneProbe });
  // TC-4: the real zone's live refusal re-proven in the same run — fail,
  // never skip, on any other answer. (The zone's content-type today is the
  // bare `403 text/html`; recorded in full either way.)
  expect(zoneProbe.startsWith("403 text/html")).toBe(true);

  await bootWorker([`ORIGIN_BASE_URL:${DEPLOYED_ZONE}`]);

  const response = await fetch(`${workerBaseUrl}/library/${DOCUMENT_18_ID}`, {
    headers: { cookie: sessionCookieHeader },
    redirect: "manual",
  });
  const html = await response.text();
  writeEvidenceText("ac4-unauthorized.html", html);
  writeEvidence("ac4-unauthorized.json", {
    status: response.status,
    location: response.headers.get("location"),
    unauthorizedCopy: countLiteral(textContent(html), UNAUTHORIZED_PRIMARY),
    asleepCopy: countLiteral(textContent(html), ASLEEP_PRIMARY),
    retryControls: countTestid(html, "device-retry"),
    titleLeak: countLiteral(textContent(html), "Edge Inference Cost Curves"),
  });

  expect([301, 302, 303, 307, 308]).not.toContain(response.status);
  expect(response.headers.get("location")).toBeNull();
  expect(countLiteral(textContent(html), UNAUTHORIZED_PRIMARY)).toBe(1);
  expect(countTestid(html, "device-retry")).toBe(0);
  expect(countLiteral(textContent(html), ASLEEP_PRIMARY)).toBe(0);
  expect(countLiteral(textContent(html), "Edge Inference Cost Curves")).toBe(0);
}, 300_000);
