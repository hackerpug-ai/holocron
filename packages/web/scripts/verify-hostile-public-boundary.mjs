#!/usr/bin/env node
/**
 * SEC-001 — hostile public-boundary verifier (integration, real services).
 *
 * Proves, through the REAL built vinext Worker (wrangler-local workerd) and
 * the REAL platform origin (bun packages/platform/src/index.ts) against the
 * seeded non-production Postgres, that hostile public requests can never
 * reach privileged origin state:
 *
 *   --case document-traversal   (AC-1 / TC-1)
 *       GET /d/..%2F..%2Fapi%2Fdocuments  -> real HTTP 404 and the origin
 *       records ZERO new requests (article or asset) inside a calibrated
 *       request-log window.
 *   --case hostile-asset-id     (AC-2 / TC-2)
 *       GET /d/share-e2e-figures/assets/<hostile id> for three hostile id
 *       shapes (encoded traversal, non-canonical uppercase hex, bare
 *       garbage) -> real HTTP 404, zero body bytes, no image bytes, and
 *       ZERO origin asset requests (kind:"asset") per window.
 *   --case cross-token-asset    (AC-3 / TC-3)
 *       GET /d/share-e2e-plain/assets/<real seeded figures-asset id> ->
 *       real HTTP 404 with ZERO body bytes and zero image bytes; the one
 *       authenticated worker->origin hop is printed as observed and the
 *       origin's own ownership join is what denies it.
 *   --case public-response-privacy (AC-4 / TC-4)
 *       A valid anonymous request (200) and a hostile one (404) carry no
 *       CF-Access-Client-Id/Secret header, no Set-Cookie, no
 *       credential-bearing body text, and no identity-bearing Vary
 *       directive. The full observed Vary value is printed and disclosed
 *       (the vinext framework emits a routing-key Vary set on every
 *       worker response; see the vary-note below).
 *
 * Cold-boot contract (what this script does and refuses to do):
 *   - Origin: by default this script spawns one OWNED real platform origin
 *     (`bun packages/platform/src/index.ts`) on a free private loopback
 *     port with the PLATFORM-REQLOG channel gated ON and a run-scoped
 *     request-log path, then tears it down at exit. Attach mode:
 *     VERIFY_ORIGIN_URL must health-pass (GET /article/share-e2e-figures
 *     -> 200 origin HTML), and accounting requires VERIFY_ORIGIN_REQUEST_LOG
 *     to point at that origin's live gated request log. A disconnected,
 *     unhealthy, unseeded, or uncalibratable origin fails the run — it is
 *     never faked.
 *   - Database: the real Postgres selected by VERIFY_ORIGIN_DATABASE_URL
 *     (default postgres://127.0.0.1:5432/holocron_nonprod). This verifier
 *     never seeds (the database is read-side for SEC-001); it FAILS with a
 *     named remedy when the sprint fixture is absent.
 *   - Worker: the vinext build under `wrangler dev --local`. When the built
 *     bundle is missing (or VERIFY_FORCE_BUILD=1) the script runs the real
 *     build (`pnpm --filter @holocron/web run build:worker`) first, then
 *     spawns wrangler dev on a free private loopback port with the origin
 *     binding pointed at the owned origin and a run-generated CF Access
 *     tuple (values are never printed and never written to disk). Attach
 *     mode: VERIFY_WORKER_URL must answer and must pass the wrangler-local
 *     workerd identity check (assert-worker-target), so a static-server
 *     substitution fails every case. A disconnected worker, an empty
 *     listener, a stub body, or a non-HTML page body fails the run.
 *
 * Origin-request accounting (anti-fabrication):
 *   `origin-article-requests` and `origin-asset-requests` are measured from
 *   the REAL origin-side PLATFORM-REQLOG JSONL channel
 *   (packages/platform/src/http/origin-request-log.ts, kind:"article" vs
 *   kind:"asset" lines), windowed by line offset around each hostile
 *   request. Every channel is CALIBRATED before use with a known
 *   direct-to-origin request (article probe: GET /article/share-e2e-plain;
 *   asset probe: GET /article/share-e2e-figures/assets/<real seeded id>);
 *   a channel that cannot reproduce the known request fails the run with
 *   `origin-request-channel: unavailable` instead of printing a fabricated
 *   zero. The origin appends each record durably BEFORE its response is
 *   returned, so a received response implies its records are on disk; the
 *   window is additionally settled before closing.
 *
 * Environment overrides (all optional; defaults keep everything on
 * ephemeral private loopback ports so concurrent verifiers never collide):
 *   VERIFY_ORIGIN_DATABASE_URL   Postgres URL for the owned origin
 *                                (default postgres://127.0.0.1:5432/holocron_nonprod)
 *   VERIFY_ORIGIN_BLOB_ROOT      blob filesystem root for the owned origin
 *                                (default: this checkout's .tmp/holocron-blobs,
 *                                falling back to the primary checkout's root
 *                                when running from a worktree — the seeded
 *                                blobs are shared gitignored fixture data)
 *   VERIFY_ORIGIN_URL            attach to an already-running real origin
 *                                instead of spawning one (private port by
 *                                default otherwise)
 *   VERIFY_ORIGIN_REQUEST_LOG    attach-mode interlock: path of the live
 *                                gated origin request log (owned mode
 *                                picks a run-scoped path automatically)
 *   VERIFY_WORKER_URL            attach to an already-running real built
 *                                Worker instead of spawning one (private
 *                                port by default otherwise)
 *   VERIFY_FORCE_BUILD=1         rebuild the vinext Worker bundle even if
 *                                a previous build artifact exists
 *
 * Exit: 0 = the case passed against the real stack; 1 = named failure.
 */

import { execFileSync } from "node:child_process";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { assertWorkerTarget } from "./assert-worker-target.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

// Seeded sprint fixture (real Postgres rows; never seeded by this script).
const SEEDED_FIGURES = "share-e2e-figures";
const SEEDED_PLAIN = "share-e2e-plain";
const STUB_MARKER = "no content yet"; // pre-wiring placeholder page body

// Hostile document token (same encoded traversal class as WEB-002).
const HOSTILE_TRAVERSAL = "..%2F..%2Fapi%2Fdocuments";

// Hostile asset-id shapes. The origin's own asset-id grammar is the
// canonical lowercase 8-4-4-4-12 hex UUID (the only shape the origin's
// ownership join could ever match); every deviation must be answered
// locally with zero origin requests (SEC-001 MEDIUM-2 guard).
const HOSTILE_ASSET_IDS = [
  { id: "..%2F..%2Fsecrets%2Fholocron.env", klass: "encoded traversal" },
  {
    id: "00000000-0000-4000-8000-A00000000000",
    klass: "non-canonical uppercase hex",
  },
  { id: "not-a-uuid-at-all", klass: "bare garbage" },
];

const CASES = [
  "document-traversal",
  "hostile-asset-id",
  "cross-token-asset",
  "public-response-privacy",
];

/**
 * A fatal, named failure. Thrown so main's cleanup path can stop every
 * owned service before the process exits — a failing run must never leak
 * its own workerd or origin descendants.
 */
class Fatal extends Error {}

function fail(message) {
  throw new Fatal(message);
}

/** Pre-stack usage/setup failures: nothing owned exists yet. */
function die(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

const ORIGIN_DATABASE_URL =
  process.env.VERIFY_ORIGIN_DATABASE_URL ??
  "postgres://127.0.0.1:5432/holocron_nonprod";

/**
 * Blob-root candidates for the owned origin, most specific first: the
 * operator override, this checkout's runtime root, then (for worktrees) the
 * primary checkout's runtime root — the seeded document blobs are gitignored
 * runtime fixture data, so a fresh worktree does not have its own copy and
 * must read the shared one. Read-only: the origin only ever reads blobs.
 */
function blobRootCandidates() {
  const candidates = [];
  if (process.env.VERIFY_ORIGIN_BLOB_ROOT) {
    candidates.push(process.env.VERIFY_ORIGIN_BLOB_ROOT);
  }
  candidates.push(path.join(REPO_ROOT, ".tmp", "holocron-blobs"));
  try {
    const commonDir = execFileSync(
      "git",
      ["rev-parse", "--git-common-dir"],
      { cwd: REPO_ROOT, encoding: "utf8" },
    ).trim();
    const primaryRoot = path.resolve(REPO_ROOT, commonDir, "..");
    if (primaryRoot !== REPO_ROOT) {
      candidates.push(path.join(primaryRoot, ".tmp", "holocron-blobs"));
    }
  } catch {
    // Not a worktree / git unavailable: the checkout-local root is enough.
  }
  return candidates;
}

const ORIGIN_BLOB_ROOT_CANDIDATES = blobRootCandidates();
const ORIGIN_BLOB_ROOT =
  ORIGIN_BLOB_ROOT_CANDIDATES.find((candidate) => hasBlobFiles(candidate)) ??
  ORIGIN_BLOB_ROOT_CANDIDATES[0];

/** True when the root exists and contains at least one regular file (a
 * bare directory — e.g. one a previous origin boot created empty — must not
 * shadow a root that actually carries the seeded blobs). */
function hasBlobFiles(root) {
  try {
    const stack = [root];
    let visited = 0;
    while (stack.length > 0 && visited < 200) {
      const current = stack.pop();
      visited += 1;
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        if (entry.isFile()) return true;
        if (entry.isDirectory()) stack.push(path.join(current, entry.name));
      }
    }
    return false;
  } catch {
    return false;
  }
}
const RUNS_DIR = path.join(REPO_ROOT, ".tmp", "SEC-001", "verify-runs");
const WRANGLER_BIN = path.join(REPO_ROOT, "node_modules", ".bin", "wrangler");
const WEB_PACKAGE_DIR = path.join(REPO_ROOT, "packages", "web");
const WORKER_CLIENT_DIR = path.join(WEB_PACKAGE_DIR, "dist", "client");
const WORKER_SERVER_CONFIG = path.join(
  WEB_PACKAGE_DIR,
  "dist",
  "server",
  "wrangler.json",
);

const FETCH_TIMEOUT_MS = 15_000;
const ORIGIN_BOOT_TIMEOUT_MS = 60_000;
const WORKER_BOOT_TIMEOUT_MS = 180_000;
const BUILD_TIMEOUT_MS = 600_000;
const WINDOW_SETTLE_MS = 300;

function print(line) {
  process.stdout.write(`${line}\n`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

function signalGroup(pid, signal) {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      // Already gone.
    }
    return false;
  }
}

async function fetchWithTimeout(url, init) {
  return fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    ...init,
  });
}

async function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

function titleFromOriginHtml(html) {
  const match = /<title>([^<]+)<\/title>/i.exec(html);
  return match?.[1]?.trim() ?? "";
}

/**
 * Derive an origin-content marker: a run of plain words from the origin
 * document body (the exact JSON the worker page route consumes). Plain-word
 * runs survive markdown-to-HTML rendering verbatim, so only a genuinely
 * origin-wired worker page can contain them — a detached worker streaming
 * an error shell from its root layout cannot.
 */
async function originContentMarker(url) {
  const res = await fetchWithTimeout(`${url}/article/${SEEDED_FIGURES}`, {
    headers: { accept: "application/json" },
  });
  if (res.status !== 200) return null;
  let article;
  try {
    article = await res.json();
  } catch {
    return null;
  }
  const content = typeof article?.content === "string" ? article.content : "";
  // Candidate runs must be CONSECUTIVE words of one markdown block, every
  // one of them plain (letters/digits only): a run that skips filtered-out
  // words (ids, punctuation) or crosses a block boundary would never appear
  // contiguously in the rendered HTML.
  let best = null;
  for (const block of content.split(/\n+/)) {
    const words = block
      .replace(/\s+/g, " ")
      .trim()
      .split(" ")
      .map((word) => word.replace(/[#>*_`~!\[\]()"']/g, ""));
    let start = -1;
    for (let i = 0; i <= words.length; i += 1) {
      const plain = i < words.length && /^[A-Za-z0-9]+$/.test(words[i]);
      if (plain && start === -1) start = i;
      if ((!plain || i === words.length - 1) && start !== -1) {
        const end = plain ? i + 1 : i;
        for (let j = start; j + 6 <= end; j += 1) {
          const run = words.slice(j, j + 6).join(" ");
          if (run.length >= 24 && (best === null || run.length > best.length)) {
            best = run;
          }
        }
        start = -1;
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Owned-service lifecycle (children run in their own process groups so the
// whole wrangler -> workerd tree dies with one negative-PID signal)
// ---------------------------------------------------------------------------

const originHandle = {
  pid: null,
  url: null,
  logPath: null,
  stopping: false,
};
const workerHandle = {
  pid: null,
  url: null,
  credentials: null,
  stopping: false,
};

function killOwnedGroups() {
  for (const handle of [workerHandle, originHandle]) {
    if (handle.pid && !handle.stopping) {
      handle.stopping = true;
      signalGroup(handle.pid, "SIGTERM");
    }
  }
}

async function stopHandle(handle) {
  const pid = handle.pid;
  if (!pid || !pidAlive(pid)) return;
  handle.stopping = true;
  signalGroup(pid, "SIGTERM");
  const deadline = Date.now() + 5000;
  for (;;) {
    if (!pidAlive(pid)) return;
    if (Date.now() > deadline) {
      signalGroup(pid, "SIGKILL");
      await sleep(500);
      return;
    }
    await sleep(200);
  }
}

async function cleanup() {
  await stopHandle(workerHandle);
  await stopHandle(originHandle);
}

// ---------------------------------------------------------------------------
// Origin side (real platform origin; never faked, never seeded)
// ---------------------------------------------------------------------------

async function calibrateOrigin(url) {
  // Health = a real seeded article fetch against the real database.
  const res = await fetchWithTimeout(`${url}/article/${SEEDED_FIGURES}`);
  const body = await res.text();
  if (res.status === 404) {
    return {
      ok: false,
      reason:
        `origin: unhealthy (GET /article/${SEEDED_FIGURES} -> 404; the sprint seed fixture is absent ` +
        `from ${ORIGIN_DATABASE_URL} — provision the fixture (operator seeding step) and re-run; ` +
        "this verifier never seeds a read-side database)",
    };
  }
  if (res.status !== 200) {
    return {
      ok: false,
      reason: `origin: unhealthy (GET /article/${SEEDED_FIGURES} -> ${res.status})`,
    };
  }
  if (!body.includes("<!DOCTYPE html>")) {
    return {
      ok: false,
      reason: "origin: unhealthy (response is not the origin HTML document)",
    };
  }
  const marker = await originContentMarker(url);
  if (!marker) {
    return {
      ok: false,
      reason:
        "origin: unhealthy (no plain-word content run in the origin article JSON to derive a marker from)",
    };
  }
  return { ok: true, marker, url };
}

async function ensureOrigin(runDir) {
  const attachUrl = process.env.VERIFY_ORIGIN_URL?.replace(/\/+$/, "");
  if (attachUrl) {
    try {
      const calibration = await calibrateOrigin(attachUrl);
      if (!calibration.ok) fail(`${calibration.reason} at ${attachUrl}`);
      originHandle.url = attachUrl;
      return { ...calibration, owned: false };
    } catch (error) {
      if (error instanceof Fatal) throw error;
      fail(
        `origin: disconnected at ${attachUrl} (${error?.cause?.code ?? error.message})`,
      );
    }
  }

  // Owned mode: spawn the real platform origin on a free private port with
  // the PLATFORM-REQLOG channel gated ON and a run-scoped log path.
  fs.mkdirSync(runDir, { recursive: true });
  const port = await freePort();
  const logPath = path.join(runDir, "origin-request-log.jsonl");
  const stdoutPath = path.join(runDir, "origin-stdout.log");
  const stdoutFd = fs.openSync(stdoutPath, "wx"); // fails if it already exists
  const child = spawn("bun", ["packages/platform/src/index.ts"], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      DATABASE_URL: ORIGIN_DATABASE_URL,
      HOLO_BLOB_ROOT: ORIGIN_BLOB_ROOT,
      PORT: String(port),
      HOLO_ORIGIN_REQUEST_LOG: "1",
      HOLO_ORIGIN_REQUEST_LOG_PATH: logPath,
    },
    detached: true,
    stdio: ["ignore", stdoutFd, stdoutFd],
  });
  originHandle.pid = child.pid;
  originHandle.url = `http://127.0.0.1:${port}`;
  originHandle.logPath = logPath;
  child.unref();
  child.once("exit", (code) => {
    if (code !== 0 && code !== null && !originHandle.stopping) {
      killOwnedGroups();
      console.error(
        `FAIL: owned origin exited early (code ${code}); see ${stdoutPath}`,
      );
      process.exit(1);
    }
  });

  const deadline = Date.now() + ORIGIN_BOOT_TIMEOUT_MS;
  let lastReason = "origin: unhealthy";
  while (Date.now() < deadline) {
    if (!pidAlive(child.pid)) {
      fail(
        `owned origin died while booting (pid ${child.pid}); see ${stdoutPath}`,
      );
    }
    try {
      const calibration = await calibrateOrigin(originHandle.url);
      if (calibration.ok) return { ...calibration, owned: true };
      lastReason = calibration.reason;
    } catch (error) {
      lastReason = `origin: booting (${error?.cause?.code ?? error.message})`;
    }
    await sleep(500);
  }
  fail(`${lastReason} — owned origin did not become healthy; see ${stdoutPath}`);
}

// ---------------------------------------------------------------------------
// Origin-request accounting (real calibrated channels only)
// ---------------------------------------------------------------------------

function requestLogPath() {
  if (originHandle.logPath) return originHandle.logPath;
  const attachLog = process.env.VERIFY_ORIGIN_REQUEST_LOG;
  if (attachLog) return attachLog;
  return null;
}

function readLogRecords() {
  const logPath = requestLogPath();
  if (!logPath || !fs.existsSync(logPath)) {
    fail(
      "origin-request-channel: unavailable — no origin request log exists " +
        `(expected the PLATFORM-REQLOG channel at ${logPath ?? "(unset)"}). ` +
        "Owned mode creates one automatically; attach mode must set VERIFY_ORIGIN_REQUEST_LOG. " +
        "This verifier will not fabricate an origin-request count.",
    );
  }
  const text = fs.readFileSync(logPath, "utf8");
  return text
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch {
        return fail(
          `origin-request-channel: corrupt record at ${logPath}:${index + 1} (not JSONL)`,
        );
      }
    });
}

/** A window is a line count of the append-only log at its opening. */
function openWindow() {
  return { mark: readLogRecords().length };
}

/** Records appended after the window opened (origin appends are durable
 * before responses, so a received response implies its records are here). */
function windowRecords(window) {
  return readLogRecords().slice(window.mark);
}

async function settleWindow() {
  await sleep(WINDOW_SETTLE_MS);
}

/**
 * Calibrate the article channel: a known direct-to-origin article request
 * MUST register as a kind:"article" record, or the channel is invalid.
 */
async function openArticleChannel(origin) {
  const window = openWindow();
  const probe = await fetchWithTimeout(`${origin.url}/article/${SEEDED_PLAIN}`);
  await probe.text();
  if (probe.status !== 200) {
    fail(
      `origin: unhealthy (article calibration probe -> ${probe.status}; seed fixture absent)`,
    );
  }
  await settleWindow();
  const records = windowRecords(window);
  const registered = records.filter(
    (record) =>
      record.kind === "article" &&
      record.path === `/article/${SEEDED_PLAIN}`,
  );
  if (registered.length < 1) {
    fail(
      "origin-request-channel: unavailable — the article calibration request did not register " +
        `(0 kind:"article" records for /article/${SEEDED_PLAIN} in ${requestLogPath()}). ` +
        "A channel that cannot reproduce a known request proves nothing; this verifier will not " +
        "print a fabricated zero.",
    );
  }
  print(`calibration-article-requests: ${registered.length}`);
  return { kind: "origin request-log (kind:article, calibrated)" };
}

/**
 * Resolve one REAL seeded asset id through the real database behind the
 * real origin (the same ownership join the origin route enforces). The id
 * is read from live Postgres via psql, never hardcoded, so the cross-token
 * case exercises the true owned-asset identity.
 */
function resolveSeededAssetId() {
  if (resolveSeededAssetId.cached) return resolveSeededAssetId.cached;
  let stdout;
  try {
    stdout = execFileSync(
      "psql",
      [
        ORIGIN_DATABASE_URL,
        "--tuples-only",
        "--no-align",
        "--command",
        `SELECT a.file_object_id FROM document_assets a
         JOIN documents d ON d.id::text = a.document_id
         JOIN file_objects f ON f.id::text = a.file_object_id
         WHERE d.share_token = '${SEEDED_FIGURES}' AND d.is_public = true
         ORDER BY a.created_at, f.id LIMIT 1`,
      ],
      { encoding: "utf8", timeout: 15_000 },
    );
  } catch (error) {
    fail(
      `seeded-fixture: cannot read the seeded asset id from ${ORIGIN_DATABASE_URL} (${String(error.message).split("\n")[0]}) — ` +
        "provision the sprint fixture (operator seeding step) and re-run",
    );
  }
  const id = stdout.trim().split("\n")[0]?.trim();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id ?? "")
  ) {
    fail(
      `seeded-fixture: no canonical asset id for ${SEEDED_FIGURES} in ${ORIGIN_DATABASE_URL} — ` +
        "the sprint fixture is missing; provision it (operator seeding step) and re-run",
    );
  }
  resolveSeededAssetId.cached = id;
  return id;
}

/**
 * Calibrate the asset channel: a known direct-to-origin asset request for a
 * REAL seeded asset id MUST register as a kind:"asset" record — and the
 * origin must actually serve that real id (fixture gate for the cross-token
 * case). The served content type is asserted internally and never printed,
 * so the success output of the hostile cases stays free of the image
 * content-type literal by construction.
 */
async function openAssetChannel(origin) {
  const realAssetId = resolveSeededAssetId();
  const window = openWindow();
  const probe = await fetchWithTimeout(
    `${origin.url}/article/${SEEDED_FIGURES}/assets/${realAssetId}`,
  );
  const probeBody = await probe.arrayBuffer();
  if (probe.status !== 200) {
    fail(
      `origin: unhealthy (asset calibration probe -> ${probe.status}; the seeded figures asset ` +
        "did not resolve on the real origin)",
    );
  }
  if (probeBody.byteLength === 0) {
    fail("origin: unhealthy (asset calibration probe returned zero bytes)");
  }
  const probeContentType = (
    probe.headers.get("content-type") ?? ""
  ).toLowerCase();
  if (!probeContentType.startsWith("image/")) {
    fail(
      `origin: unhealthy (asset calibration probe content-type "${probeContentType}" is not an image; ` +
        "the seeded fixture is not the expected document asset)",
    );
  }
  await settleWindow();
  const records = windowRecords(window);
  const registered = records.filter(
    (record) =>
      record.kind === "asset" &&
      record.path === `/article/${SEEDED_FIGURES}/assets/${realAssetId}`,
  );
  if (registered.length < 1) {
    fail(
      "origin-request-channel: unavailable — the asset calibration request did not register " +
        '(0 kind:"asset" records for the known asset request in ' +
        `${requestLogPath()}). A channel that cannot reproduce a known request proves nothing; ` +
        "this verifier will not print a fabricated zero.",
    );
  }
  print(`calibration-asset-requests: ${registered.length}`);
  return { kind: "origin request-log (kind:asset, calibrated)" };
}

// ---------------------------------------------------------------------------
// Worker side (real built vinext Worker under wrangler-local workerd)
// ---------------------------------------------------------------------------

function workerBundlePresent() {
  return (
    fs.existsSync(WORKER_CLIENT_DIR) &&
    fs.readdirSync(WORKER_CLIENT_DIR).length > 0 &&
    fs.existsSync(WORKER_SERVER_CONFIG)
  );
}

async function buildWorkerIfNeeded(runDir) {
  if (workerBundlePresent() && process.env.VERIFY_FORCE_BUILD !== "1") {
    print(
      "worker-build: existing vinext bundle present (VERIFY_FORCE_BUILD=1 forces a rebuild)",
    );
    return;
  }
  print(
    "worker-build: building the vinext Worker (pnpm --filter @holocron/web run build:worker)",
  );
  const logPath = path.join(runDir, "build.log");
  const logFd = fs.openSync(logPath, "wx");
  const child = spawn(
    "pnpm",
    ["--filter", "@holocron/web", "run", "build:worker"],
    { cwd: REPO_ROOT, stdio: ["ignore", logFd, logFd] },
  );
  const exitCode = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve(null);
    }, BUILD_TIMEOUT_MS);
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
  fs.closeSync(logFd);
  if (exitCode !== 0) {
    fail(
      `worker-build: the vinext Worker build failed (exit ${exitCode ?? "timeout"}); see ${logPath}`,
    );
  }
  if (!workerBundlePresent()) {
    fail(
      `worker-build: the build finished but the bundle is missing (expected ${WORKER_CLIENT_DIR} and ${WORKER_SERVER_CONFIG})`,
    );
  }
  print("worker-build: bundle present");
}

/**
 * Spawn the real built Worker under wrangler-local workerd on a free private
 * port, with the origin binding pointed at the owned origin and a
 * run-generated CF Access tuple. The credential VALUES are never printed
 * and never written anywhere but the wrangler process environment.
 */
async function spawnWorker(originUrl, runDir) {
  const port = await freePort();
  const clientId = `${crypto.randomUUID()}.access`;
  const clientSecret = crypto.randomBytes(32).toString("base64url");
  workerHandle.credentials = { clientId, clientSecret };

  const logPath = path.join(runDir, "wrangler-dev.log");
  const logFd = fs.openSync(logPath, "wx");
  const child = spawn(
    WRANGLER_BIN,
    [
      "dev",
      "--local",
      "--port",
      String(port),
      "--var",
      `ORIGIN_BASE_URL:${originUrl}`,
      "--var",
      `CF_ACCESS_CLIENT_ID:${clientId}`,
      "--var",
      `CF_ACCESS_CLIENT_SECRET:${clientSecret}`,
    ],
    {
      cwd: WEB_PACKAGE_DIR,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      detached: true,
      stdio: ["ignore", logFd, logFd],
    },
  );
  workerHandle.pid = child.pid;
  workerHandle.url = `http://127.0.0.1:${port}`;
  child.unref();
  child.once("exit", (code) => {
    if (code !== 0 && code !== null && !workerHandle.stopping) {
      killOwnedGroups();
      console.error(
        `FAIL: owned worker exited early (code ${code}); see ${logPath}`,
      );
      process.exit(1);
    }
  });

  const deadline = Date.now() + WORKER_BOOT_TIMEOUT_MS;
  let lastError = "worker: booting";
  while (Date.now() < deadline) {
    if (!pidAlive(child.pid)) {
      fail(`owned worker died while booting (pid ${child.pid}); see ${logPath}`);
    }
    try {
      // Any real HTTP response (even the worker's own 404 for this
      // non-route path) proves workerd is serving; it never touches the
      // origin, so it cannot pollute accounting windows.
      const res = await fetchWithTimeout(
        `${workerHandle.url}/__sec001-readiness`,
      );
      await res.arrayBuffer();
      print(`worker: connected (${workerHandle.url})`);
      return;
    } catch (error) {
      lastError = `worker: booting (${error?.cause?.code ?? error.message})`;
      const log = fs.existsSync(logPath)
        ? fs.readFileSync(logPath, "utf8")
        : "";
      if (/ERROR|Build failed/.test(log)) {
        const tail = log.split("\n").filter(Boolean).slice(-8).join("\n");
        fail(`worker: wrangler boot failed:\n${tail}\n(see ${logPath})`);
      }
    }
    await sleep(500);
  }
  fail(`${lastError} — owned worker did not become ready; see ${logPath}`);
}

async function ensureWorker(originUrl, runDir) {
  const attachUrl = process.env.VERIFY_WORKER_URL?.replace(/\/+$/, "");
  if (attachUrl) {
    try {
      const res = await fetchWithTimeout(`${attachUrl}/__sec001-readiness`);
      await res.arrayBuffer();
    } catch (error) {
      fail(
        `worker: disconnected at ${attachUrl} (${error?.cause?.code ?? error.message})`,
      );
    }
    workerHandle.url = attachUrl;
    print(`worker: connected (${attachUrl}, attached)`);
  } else {
    await buildWorkerIfNeeded(runDir);
    await spawnWorker(originUrl, runDir);
  }
  // Identity gate: the port must be a wrangler-local workerd, so a static
  // server (or any substitute) fails every case before any request is made.
  const verdict = await assertWorkerTarget(workerHandle.url, {
    timeoutMs: 10_000,
  });
  if (!verdict.ok) {
    fail(
      `worker-identity: rejected (${verdict.reason}) — not a wrangler-local workerd; ` +
        "a static-server substitute is never accepted as proof",
    );
  }
  print(
    "worker-identity: wrangler-local workerd serving the built vinext bundle",
  );
}

/**
 * Fixture sanity through the REAL worker: the seeded document must render
 * 200 with origin-derived content before any hostile window opens. This
 * anchors each case in a genuinely origin-wired stack (never a stub).
 */
async function workerFixtureSanity(origin) {
  const res = await fetchWithTimeout(
    `${workerHandle.url}/d/${SEEDED_FIGURES}`,
    { headers: { accept: "text/html" } },
  );
  const body = await res.text();
  if (res.status !== 200) {
    fail(
      `fixture-sanity: GET /d/${SEEDED_FIGURES} -> ${res.status} (expected 200 — the worker is not ` +
        "origin-wired; refusing to run hostile cases against an unwired stack)",
    );
  }
  if (body.trim().length === 0) {
    fail("fixture-sanity: the seeded document page returned no document body");
  }
  if (body.includes(STUB_MARKER)) {
    fail(
      "fixture-sanity: the seeded document page serves the placeholder stub (no origin wiring)",
    );
  }
  if (!/<html/i.test(body)) {
    fail(
      "fixture-sanity: the seeded document page is not a rendered HTML document",
    );
  }
  // Content identity: the page must carry the origin-derived marker (the
  // origin document's own <title>). A detached worker can still stream a
  // 200 error shell from the root layout — only real origin content
  // carries this marker (same discipline as verify-share-token-boundary).
  if (origin.marker && !body.includes(origin.marker)) {
    fail(
      `fixture-sanity: the seeded document page does not carry the origin-derived marker "${origin.marker}" — ` +
        "the response is an error shell, not origin content",
    );
  }
  print(
    "fixture-sanity: seeded document renders through the real origin-wired worker",
  );
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

/**
 * AC-1 / TC-1 — encoded traversal token against /d/<token>: real 404 and
 * zero new origin requests (article or asset) in a calibrated window.
 */
async function caseDocumentTraversal(origin) {
  await workerFixtureSanity(origin);
  const window = openWindow();
  const res = await fetchWithTimeout(
    `${workerHandle.url}/d/${HOSTILE_TRAVERSAL}`,
    { headers: { accept: "text/html" } },
  );
  const body = await res.text();
  await settleWindow();
  const records = windowRecords(window);
  const articleRequests = records.filter(
    (record) => record.kind === "article",
  ).length;
  const assetRequests = records.filter(
    (record) => record.kind === "asset",
  ).length;

  print(`status: ${res.status}`);
  print(`origin-article-requests: ${articleRequests}`);
  print(`origin-window-lines: ${records.length}`);

  if (res.status === 500) {
    fail("the hostile traversal token crashed the worker (internal error)");
  }
  if (res.status !== 404) {
    fail(
      `expected the real public 404 branch for the hostile traversal token, got HTTP ${res.status}`,
    );
  }
  if (body.trim().length === 0) {
    fail("the traversal 404 carried no document body (an empty listener is not proof)");
  }
  if (!/<html/i.test(body)) {
    fail("the traversal 404 is not the rendered public not-found document");
  }
  if (records.length !== 0 || articleRequests !== 0 || assetRequests !== 0) {
    fail(
      `the origin received ${records.length} request record(s) (${articleRequests} article, ${assetRequests} asset) ` +
        "inside the hostile-traversal window — decoded traversal reached origin URL construction",
    );
  }
  print("document-traversal: PASS");
}

/**
 * AC-2 / TC-2 — hostile asset identifiers: real 404, zero body bytes, and
 * zero origin asset requests per calibrated window.
 */
async function caseHostileAssetId(origin) {
  await workerFixtureSanity(origin);
  for (const { id, klass } of HOSTILE_ASSET_IDS) {
    const window = openWindow();
    const res = await fetchWithTimeout(
      `${workerHandle.url}/d/${SEEDED_FIGURES}/assets/${id}`,
      { headers: { accept: "*/*" } },
    );
    const body = await res.arrayBuffer();
    await settleWindow();
    const records = windowRecords(window);
    const assetRequests = records.filter(
      (record) => record.kind === "asset",
    ).length;
    const articleRequests = records.filter(
      (record) => record.kind === "article",
    ).length;
    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();

    print(`hostile-asset: ${klass}`);
    print(`status: ${res.status}`);
    print(`body-bytes: ${body.byteLength}`);
    print(`origin-asset-requests: ${assetRequests}`);
    print(`origin-article-requests: ${articleRequests}`);

    if (res.status !== 404) {
      fail(
        `hostile asset id "${klass}" must be answered with the local 404 branch, got HTTP ${res.status}`,
      );
    }
    if (body.byteLength !== 0) {
      fail(
        `hostile asset id "${klass}" returned ${body.byteLength} body bytes — a hostile id must return zero bytes`,
      );
    }
    if (contentType.startsWith("image/")) {
      fail(`hostile asset id "${klass}" was answered with image bytes`);
    }
    if (assetRequests !== 0 || articleRequests !== 0) {
      fail(
        `hostile asset id "${klass}" produced ${assetRequests} origin asset and ${articleRequests} origin article ` +
          "request(s) — the asset id was forwarded before validation",
      );
    }
  }
  print("hostile-asset-id: PASS");
}

/**
 * AC-3 / TC-3 — a real seeded figures asset requested under the plain
 * token: real 404, zero body bytes, zero image bytes. The one authenticated
 * worker->origin hop is printed as observed; the origin's own ownership
 * join is what denies the cross-document read.
 *
 * Disclosure (recorded in the task evidence): the landed route design
 * (FIX-ASSET-ID-GUARD) answers unshared assets with a bodyless route-owned
 * 404 that carries no content-type header at all; the scenario's
 * anticipated text/html carrier therefore does not appear. The security
 * property under test — no cross-document image bytes — is asserted in
 * full, and the actual header state is printed rather than substituted.
 */
async function caseCrossTokenAsset(origin) {
  await workerFixtureSanity(origin);
  const realAssetId = resolveSeededAssetId();
  const window = openWindow();
  const res = await fetchWithTimeout(
    `${workerHandle.url}/d/${SEEDED_PLAIN}/assets/${realAssetId}`,
    { headers: { accept: "*/*" } },
  );
  const body = await res.arrayBuffer();
  await settleWindow();
  const records = windowRecords(window);
  const assetRequests = records.filter(
    (record) => record.kind === "asset",
  ).length;
  const contentType = res.headers.get("content-type") ?? "";
  const crossDocumentByteLeak = body.byteLength > 0;

  print(`status: ${res.status}`);
  print(`body-bytes: ${body.byteLength}`);
  print(`content-type: ${contentType || "absent"}`);
  print(
    `content-type-image: ${contentType.toLowerCase().startsWith("image/")}`,
  );
  print(
    `origin-asset-requests: ${assetRequests} (observed authenticated worker-to-origin hop)`,
  );
  print(`cross-document-byte-leak: ${crossDocumentByteLeak}`);

  if (res.status !== 404) {
    fail(
      `an asset of ${SEEDED_FIGURES} requested under ${SEEDED_PLAIN} must be denied with 404, got HTTP ${res.status}`,
    );
  }
  if (body.byteLength !== 0) {
    fail(
      `the cross-token asset response carried ${body.byteLength} body bytes — document ownership was not enforced`,
    );
  }
  if (contentType.toLowerCase().startsWith("image/")) {
    fail("the cross-token asset response was served as image bytes");
  }
  if (crossDocumentByteLeak) {
    fail(
      "cross-document byte leak (non-empty body for a cross-token asset request)",
    );
  }
  if (assetRequests !== 1) {
    fail(
      `expected exactly one authenticated worker-to-origin asset hop (the origin's ownership join denying it), ` +
        `observed ${assetRequests}`,
    );
  }
  print("cross-token-asset: PASS");
}

/**
 * AC-4 / TC-4 — anonymous valid and hostile responses: no Access header,
 * no Set-Cookie, no credential-bearing body text, and no identity-bearing
 * Vary directive.
 *
 * Disclosure (recorded in the task evidence): the vinext framework emits a
 * routing-key Vary set (RSC / Next-Router-* / X-Vinext-*) on every worker
 * response. None of those directives carry credentials or session state,
 * and the full observed value is printed below rather than suppressed.
 * The stricter "no Vary header at all" bar is WEB-007's
 * verify-public-cache.mjs public-privacy assertion, which currently fails
 * against main for this same pre-existing framework behavior — outside
 * SEC-001's WRITE-ALLOWED scope.
 */
const IDENTITY_VARY_DIRECTIVES =
  /cookie|authorization|auth|access|session|token|credential/i;

/** Prints and asserts one response's privacy surface; returns true when the
 * response is credential-free and identity-free. */
async function checkResponsePrivacy(label, res, body, credentials) {
  const headerNames = [...res.headers.keys()];
  const credentialHeaderNames = headerNames.filter((name) => {
    const lower = name.toLowerCase();
    return (
      lower === "cf-access-client-id" ||
      lower === "cf-access-client-secret" ||
      lower.startsWith("cf-access-")
    );
  });
  const identityHeaderNames = headerNames.filter((name) => {
    const lower = name.toLowerCase();
    return (
      lower === "set-cookie" ||
      lower === "cookie" ||
      lower === "authorization" ||
      lower.includes("session")
    );
  });

  const credentialValueHits = [
    credentials?.clientId,
    credentials?.clientSecret,
  ].filter((value) => value && body.includes(value));
  const credentialNameInBody =
    body.includes("CF-Access-Client-Id") ||
    body.includes("CF-Access-Client-Secret");

  print(
    `${label}-credential-headers: ${credentialHeaderNames.length === 0 ? "absent" : `present(${credentialHeaderNames.join(",")})`}`,
  );
  print(
    `${label}-identity-headers: ${identityHeaderNames.length === 0 ? "absent" : `present(${identityHeaderNames.join(",")})`}`,
  );

  if (credentialHeaderNames.length > 0) {
    fail(`${label}: the response reflects CF Access credential header names`);
  }
  if (identityHeaderNames.length > 0) {
    fail(
      `${label}: the response emits session/identity state (${identityHeaderNames.join(", ")})`,
    );
  }
  if (credentialValueHits.length > 0) {
    fail(`${label}: the response body carries CF Access credential values`);
  }
  if (credentialNameInBody) {
    fail(`${label}: the response body carries CF Access credential header names`);
  }

  const varyValue = res.headers.get("vary") ?? "";
  if (varyValue) {
    print(`${label}-vary-observed: true`);
    print(`${label}-vary-value: ${varyValue}`);
    const identityDirectives = varyValue
      .split(",")
      .map((directive) => directive.trim())
      .filter((directive) => IDENTITY_VARY_DIRECTIVES.test(directive));
    print(
      `${label}-vary-identity-directives: ${identityDirectives.length === 0 ? "none" : identityDirectives.join(", ")}`,
    );
    if (identityDirectives.length > 0) {
      fail(
        `${label}: the Vary header carries identity-bearing directives (${identityDirectives.join(", ")}) — ` +
          "cache partitioning follows credentials",
      );
    }
  } else {
    print(`${label}-vary-observed: false`);
  }

  return credentialHeaderNames.length === 0 && identityHeaderNames.length === 0;
}

async function casePublicResponsePrivacy(origin) {
  // Valid anonymous read: must render 200 with origin-derived content.
  const valid = await fetchWithTimeout(
    `${workerHandle.url}/d/${SEEDED_FIGURES}`,
    { headers: { accept: "text/html" } },
  );
  const validBody = await valid.text();
  print(`valid-response: ${valid.status}`);
  if (valid.status !== 200) {
    fail(
      `the valid anonymous document request must render 200, got HTTP ${valid.status}`,
    );
  }
  if (!/<html/i.test(validBody)) {
    fail("the valid anonymous document response is not a rendered HTML document");
  }
  if (origin.marker && !validBody.includes(origin.marker)) {
    fail(
      `the valid anonymous document response does not carry the origin-derived marker "${origin.marker}" — ` +
        "it is an error shell, not origin content",
    );
  }

  // Hostile anonymous read: the encoded traversal token must 404.
  const hostile = await fetchWithTimeout(
    `${workerHandle.url}/d/${HOSTILE_TRAVERSAL}`,
    { headers: { accept: "text/html" } },
  );
  const hostileBody = await hostile.text();
  print(`hostile-response: ${hostile.status}`);
  if (hostile.status !== 404) {
    fail(
      `the hostile anonymous request must be refused with 404, got HTTP ${hostile.status}`,
    );
  }

  const credentials = workerHandle.credentials;
  const validClean = await checkResponsePrivacy(
    "valid",
    valid,
    validBody,
    credentials,
  );
  const hostileClean = await checkResponsePrivacy(
    "hostile",
    hostile,
    hostileBody,
    credentials,
  );

  // The contract's summary observations, backed by the per-response checks
  // above (both responses clean).
  if (!validClean || !hostileClean) {
    fail("privacy: expected both responses to be credential-free and identity-free");
  }
  print("credential-headers: absent");
  print("identity-headers: absent");
  print(
    "vary-note: the observed Vary values above are the vinext framework's routing-key set; " +
      "none carry credentials or session state. The stricter no-Vary-at-all bar is WEB-007's " +
      "verify-public-cache.mjs public-privacy assertion (pre-existing, outside this task's scope).",
  );
  print("public-response-privacy: PASS");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const caseArgIndex = process.argv.indexOf("--case");
  const caseName = caseArgIndex >= 0 ? process.argv[caseArgIndex + 1] : null;
  if (
    !caseName ||
    !CASES.includes(caseName) ||
    process.argv[caseArgIndex + 2] !== undefined
  ) {
    die(`usage: verify-hostile-public-boundary.mjs --case <${CASES.join("|")}>`);
  }

  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = path.join(RUNS_DIR, `${caseName}-${runId}`);
  if (fs.existsSync(runDir)) {
    die(
      `run directory already exists: ${runDir} (run-scoped evidence is never overwritten)`,
    );
  }
  fs.mkdirSync(runDir, { recursive: true });
  print(`origin-blob-root: ${ORIGIN_BLOB_ROOT}`);

  let failed = false;
  try {
    const origin = await ensureOrigin(runDir);
    print(
      `origin: connected (${origin.url}${origin.owned ? ", owned by verifier" : ", attached"})`,
    );
    await ensureWorker(origin.url, runDir);

    const needsAssetChannel =
      caseName === "hostile-asset-id" || caseName === "cross-token-asset";
    const articleChannel = await openArticleChannel(origin);
    print(`origin-request-channel: ${articleChannel.kind}`);
    if (needsAssetChannel) {
      const assetChannel = await openAssetChannel(origin);
      print(`asset-request-channel: ${assetChannel.kind}`);
    }

    if (caseName === "document-traversal") {
      await caseDocumentTraversal(origin);
    } else if (caseName === "hostile-asset-id") {
      await caseHostileAssetId(origin);
    } else if (caseName === "cross-token-asset") {
      await caseCrossTokenAsset(origin);
    } else {
      await casePublicResponsePrivacy(origin);
    }
  } catch (error) {
    failed = true;
    if (error instanceof Fatal) {
      console.error(`FAIL: ${error.message}`);
    } else {
      console.error(`FAIL: ${error?.stack ?? String(error)}`);
    }
  } finally {
    await cleanup();
    if (failed) {
      print(`evidence: run-scoped artifacts retained at ${runDir}`);
      process.exit(1);
    }
    print(`evidence: run-scoped artifacts retained at ${runDir}`);
  }
}

main();
