#!/usr/bin/env node
/**
 * WEB-003 — CF Access origin-boundary verifier (integration, real services).
 *
 * Proves, through REAL runtimes only, that every public-reader origin request
 * crosses the one server-only Access boundary (`packages/web/lib/env.server.ts`
 * + `packages/web/lib/public-reader/origin.ts`), that the origin hop carries the
 * two Cloudflare Access service-token headers, and that neither the credential
 * names nor the credential values can reach a browser-shipped artifact or a
 * public response.
 *
 * Services used (never faked):
 *   - REAL platform origin: `bun packages/platform/src/index.ts` against the
 *     seeded Postgres. Located (never substituted): VERIFY_ORIGIN_URL when set,
 *     else http://127.0.0.1:4111 if it health-passes, else this script spawns
 *     one owned instance on a free port (VERIFY_ORIGIN_DATABASE_URL, default
 *     postgres://127.0.0.1:5432/holocron_nonprod) and tears it down at exit.
 *     Health = GET /article/share-e2e-figures returns 200 origin HTML.
 *   - REAL app Worker: the vinext build under `wrangler dev --local` must
 *     already own http://127.0.0.1:8788 (VERIFY_WORKER_URL to override). The
 *     listener is identity-checked (must be a workerd process), so a static
 *     file server on the port fails the case.
 *   - REAL boundary module under REAL workerd: the cases that exercise the
 *     origin client boot a boundary harness with `wrangler dev` on a private
 *     port. The harness entry is generated at runtime and imports the REAL
 *     `lib/public-reader/origin.ts` + `lib/env.server.ts` sources — the same
 *     modules the public page and asset route consume — into a real workerd
 *     bundle (esbuild via wrangler; `server-only` resolves to its react-server
 *     empty build exactly as in the real vinext RSC build, via the wrangler
 *     `alias` config of the GENERATED harness config only). No fetch is mocked
 *     and no origin response is canned: the harness calls the production
 *     `fetchPublicDocument()` (JSON Accept, the page's hop) and returns what
 *     it returns.
 *   - REAL wire observation: to observe the headers the workerd origin hop
 *     actually carries, the verifier inserts a byte-for-byte TCP pass-through
 *     capture between the harness workerd and the real platform origin (the
 *     role cloudflared+Access plays in production). Bytes are forwarded
 *     untouched in both directions; the capture records request-path and
 *     header-NAME presence (value lengths, never secret values). Accept is
 *     kept so the production JSON hop can be asserted. Stopping the origin
 *     behind the capture (or pointing the harness straight at a stopped
 *     origin) yields genuine connection failures, never synthetic ones.
 *
 * Operator credentials: CF Access service-token VALUES are read from
 *   CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET in the environment, else
 *   from the ignored operator file .tmp/WEB-003/harness-credentials.env
 *   (KEY=VALUE lines). Values are NEVER printed, logged, or written anywhere
 *   but the harness's private .dev.vars (mode 0600, inside ignored .tmp/).
 *
 * Cases:
 *   access-forwarding      seeded doc + real credentials: the origin hop
 *                          carries CF-Access-Client-Id/Secret (origin side)
 *                          and Accept: application/json (the production page
 *                          hop), the browser-facing response is a complete
 *                          200 JSON ArticleDoc that reflects neither header
 *                          name nor secret value.
 *   client-bundle-purity   real app Worker on 8788 answers the public read,
 *                          then the emitted client assets under dist/client
 *                          are scanned (scanner calibrated against a canary
 *                          first): 0 occurrences of either credential name or
 *                          the `cloudflare:workers` binding import.
 *   missing-credentials    harness booted with the credential tuple explicitly
 *                          absent (and a partial-tuple sub-case): the public
 *                          fetch fails closed as 502 + Cache-Control: no-store
 *                          with no diagnostics, and the origin receives ZERO
 *                          requests (no unauthenticated fallback fetch).
 *   origin-unavailable     live 200 first, then the OWNED real origin process
 *                          is stopped while workerd stays up: the retry is a
 *                          controlled no-store 502 "temporarily unavailable",
 *                          not stale content, a raw error, or a false success.
 *
 * Exit: 0 = the case passed against the real stack; 1 = named failure.
 */

import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

const WORKER_APP_URL = (
  process.env.VERIFY_WORKER_URL ?? "http://127.0.0.1:8788"
).replace(/\/+$/, "");
const DEFAULT_ORIGIN_URL = "http://127.0.0.1:4111";
const ORIGIN_DATABASE_URL =
  process.env.VERIFY_ORIGIN_DATABASE_URL ??
  "postgres://127.0.0.1:5432/holocron_nonprod";
const CREDENTIALS_FILE = path.join(
  REPO_ROOT,
  ".tmp",
  "WEB-003",
  "harness-credentials.env",
);
const ORIGIN_MODULE = path.join(
  REPO_ROOT,
  "packages",
  "web",
  "lib",
  "public-reader",
  "origin.ts",
);
const ENV_SERVER_MODULE = path.join(
  REPO_ROOT,
  "packages",
  "web",
  "lib",
  "env.server.ts",
);
const CLIENT_ASSET_DIR = path.join(
  REPO_ROOT,
  "packages",
  "web",
  "dist",
  "client",
);
const RUNS_DIR = path.join(REPO_ROOT, ".tmp", "WEB-003", "verify-runs");
const WRANGLER_BIN = path.join(REPO_ROOT, "node_modules", ".bin", "wrangler");

// Seeded fixture (sprint 01 / PLAT-001 retokened seed, real Postgres).
const SEEDED_FIGURES = "share-e2e-figures";

// Strings that must NEVER appear in browser-shipped client artifacts.
const BUNDLE_MARKERS = [
  "CF_ACCESS_CLIENT_ID",
  "CF_ACCESS_CLIENT_SECRET",
  "cloudflare:workers",
];

const ACCESS_ID_HEADER = "cf-access-client-id";
const ACCESS_SECRET_HEADER = "cf-access-client-secret";

const FETCH_TIMEOUT_MS = 15_000;
const ORIGIN_BOOT_TIMEOUT_MS = 60_000;
const HARNESS_BOOT_TIMEOUT_MS = 90_000;
const CAPTURE_IDLE_TIMEOUT_MS = 30_000;

const CASES = [
  "access-forwarding",
  "client-bundle-purity",
  "missing-credentials",
  "origin-unavailable",
];

function die(message) {
  process.stderr.write(`FAIL: ${message}\n`);
  process.exit(1);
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

function randomHex(bytes = 32) {
  return crypto.randomBytes(bytes).toString("hex");
}

function titleFromOriginHtml(html) {
  const match = /<title>([^<]+)<\/title>/i.exec(html);
  return match?.[1]?.trim() ?? "";
}

/** All PIDs with a socket in LISTEN state on `port` (macOS lsof, Linux /proc). */
function listenerPids(port) {
  try {
    const out = execFileSync(
      "lsof",
      ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"],
      { encoding: "utf8" },
    );
    return [
      ...new Set(
        out
          .split("\n")
          .map((entry) => entry.trim())
          .filter(Boolean),
      ),
    ].map(Number);
  } catch {
    return [];
  }
}

/** {pid, command} for a PID, or null when it cannot be read. */
function procInfo(pid) {
  try {
    const out = execFileSync("ps", ["-o", "pid=,command=", "-p", String(pid)], {
      encoding: "utf8",
    }).trim();
    const match = out.match(/^(\d+)\s+(.*)$/);
    if (!match) return null;
    return { pid: Number(match[1]), command: match[2] };
  } catch {
    return null;
  }
}

/**
 * The process listening on `port` must be real workerd (spawned by wrangler).
 * A python http.server / node static handler or any other stand-in fails here.
 */
function assertWorkerdListener(port, label) {
  const pids = listenerPids(port);
  if (pids.length === 0) {
    die(`${label}: disconnected (no listener on 127.0.0.1:${port})`);
  }
  const workerd = pids
    .map(procInfo)
    .find((info) => /workerd/.test(info?.command ?? ""));
  if (!workerd) {
    die(
      `${label}: static-server — the process on 127.0.0.1:${port} is not workerd ` +
        `(pids: ${pids.join(", ")})`,
    );
  }
  return workerd;
}

// ---------------------------------------------------------------------------
// Operator-provided Access credentials (values never printed)
// ---------------------------------------------------------------------------

function readCredentialsFile() {
  if (!fs.existsSync(CREDENTIALS_FILE)) return null;
  const values = {};
  for (const line of fs.readFileSync(CREDENTIALS_FILE, "utf8").split("\n")) {
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (match) values[match[1]] = match[2].trim();
  }
  return values;
}

function resolveOperatorCredentials() {
  let clientId = process.env.CF_ACCESS_CLIENT_ID?.trim() || "";
  let clientSecret = process.env.CF_ACCESS_CLIENT_SECRET?.trim() || "";
  let source = "environment (CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET)";
  if (!clientId || !clientSecret) {
    const fileValues = readCredentialsFile();
    if (fileValues) {
      if (!clientId) clientId = fileValues.CF_ACCESS_CLIENT_ID?.trim() || "";
      if (!clientSecret) {
        clientSecret = fileValues.CF_ACCESS_CLIENT_SECRET?.trim() || "";
      }
      source = `ignored operator file (${path.relative(REPO_ROOT, CREDENTIALS_FILE)})`;
    }
  }
  if (!clientId || !clientSecret) {
    die(
      "operator-credentials: missing — provide the real local CF Access service " +
        "token via CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET (sourced from " +
        "ignored configuration) or the ignored file " +
        `${path.relative(REPO_ROOT, CREDENTIALS_FILE)} (KEY=VALUE lines). ` +
        "Values are never printed by this verifier.",
    );
  }
  return { clientId, clientSecret, source };
}

// ---------------------------------------------------------------------------
// Real platform origin (located or owned; never faked)
// ---------------------------------------------------------------------------

const originHandle = { child: null, stopping: false };

async function calibrateOrigin(url) {
  // Health = a real seeded article fetch returning the incumbent origin HTML.
  let res;
  try {
    res = await fetchWithTimeout(`${url}/article/${SEEDED_FIGURES}`);
  } catch (error) {
    return {
      ok: false,
      reason: `origin: disconnected at ${url} (${error?.cause?.code ?? error.message})`,
    };
  }
  const body = await res.text();
  if (res.status === 404) {
    return {
      ok: false,
      reason:
        `origin: unhealthy (GET /article/${SEEDED_FIGURES} -> 404; seeded fixture ` +
        "absent from the origin database — check VERIFY_ORIGIN_DATABASE_URL and seed state)",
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
      reason:
        "origin: unhealthy (response is not the incumbent origin HTML document)",
    };
  }
  const marker = titleFromOriginHtml(body);
  if (!marker) {
    return {
      ok: false,
      reason:
        "origin: unhealthy (no <title> in origin HTML to derive a marker from)",
    };
  }
  return { ok: true, marker, url };
}

async function stopChild(child) {
  if (!child) return;
  child.kill("SIGTERM");
  await new Promise((resolveStop) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolveStop();
    }, 3000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolveStop();
    });
  });
}

async function spawnOwnedOrigin(runDir, label) {
  // Explicit modes: the operator's umask must never drop the execute bit.
  fs.mkdirSync(runDir, { recursive: true, mode: 0o755 });
  const port = await freePort();
  const stdoutPath = path.join(runDir, `${label}-origin-stdout.log`);
  const stdoutFd = fs.openSync(stdoutPath, "wx"); // fails if it already exists
  const child = spawn("bun", ["packages/platform/src/index.ts"], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      DATABASE_URL: ORIGIN_DATABASE_URL,
      PORT: String(port),
    },
    stdio: ["ignore", stdoutFd, stdoutFd],
  });
  originHandle.child = child;
  child.once("exit", (code) => {
    if (code !== 0 && code !== null && !originHandle.stopping) {
      die(
        `${label}: owned origin exited early (code ${code}); see ${stdoutPath}`,
      );
    }
  });

  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + ORIGIN_BOOT_TIMEOUT_MS;
  let lastReason = "origin: unhealthy";
  while (Date.now() < deadline) {
    const calibration = await calibrateOrigin(url);
    if (calibration.ok) {
      return { ...calibration, owned: true, child, stdoutPath };
    }
    lastReason = calibration.reason;
    await new Promise((r) => setTimeout(r, 500));
  }
  die(`${lastReason} — owned origin did not become healthy; see ${stdoutPath}`);
}

/**
 * Locate the real platform origin: VERIFY_ORIGIN_URL, else the default port if
 * it health-passes, else spawn one owned real instance on a free port.
 */
async function ensureOrigin(runDir, { forceOwned = false } = {}) {
  if (!forceOwned) {
    const candidates = [];
    if (process.env.VERIFY_ORIGIN_URL) {
      candidates.push(process.env.VERIFY_ORIGIN_URL.replace(/\/+$/, ""));
    }
    candidates.push(DEFAULT_ORIGIN_URL);
    for (const candidate of candidates) {
      const calibration = await calibrateOrigin(candidate);
      if (calibration.ok) return { ...calibration, owned: false };
      if (process.env.VERIFY_ORIGIN_URL)
        die(`${calibration.reason} at ${candidate}`);
    }
  }
  return spawnOwnedOrigin(runDir, forceOwned ? "owned" : "fallback-owned");
}

async function waitUntilDisconnected(url, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetchWithTimeout(url);
    } catch {
      return true;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

// ---------------------------------------------------------------------------
// Byte-for-byte TCP capture between workerd and the real origin
// ---------------------------------------------------------------------------

async function startCapture(originUrl) {
  const target = new URL(originUrl);
  const records = [];
  let server;
  const pendingSockets = new Set();

  await new Promise((resolveCapture) => {
    server = net.createServer((client) => {
      const upstream = net.connect(Number(target.port), target.hostname);
      let headBuffer = Buffer.alloc(0);
      let headDone = false;
      const pending = [];

      const recordHead = (headText) => {
        const headLines = headText.split("\r\n");
        const requestLine = headLines[0] ?? "";
        const method = requestLine.split(" ")[0] ?? "";
        const rawPath = requestLine.split(" ")[1] ?? "";
        const headerLengths = {};
        let accept = "";
        for (const line of headLines.slice(1)) {
          const idx = line.indexOf(":");
          if (idx <= 0) continue;
          const name = line.slice(0, idx).trim().toLowerCase();
          const value = line.slice(idx + 1).trim();
          // Store the NAME and the VALUE LENGTH only — never secret values.
          // Accept is not a credential; keep the value so the production JSON
          // hop can be asserted against the live wire.
          headerLengths[name] = value.length;
          if (name === "accept") accept = value.toLowerCase();
        }
        records.push({ method, path: rawPath, headerLengths, accept });
      };

      client.on("data", (chunk) => {
        if (headDone) {
          upstream.write(chunk);
          return;
        }
        headBuffer = Buffer.concat([headBuffer, chunk]);
        const idx = headBuffer.indexOf("\r\n\r\n");
        if (idx >= 0) {
          headDone = true;
          recordHead(headBuffer.slice(0, idx).toString("latin1"));
          pending.push(headBuffer);
          for (const buffered of pending) upstream.write(buffered);
          pending.length = 0;
        } else {
          pending.push(chunk);
        }
      });
      upstream.on("data", (chunk) => client.write(chunk));
      const teardown = () => {
        client.destroy();
        upstream.destroy();
        pendingSockets.delete(client);
      };
      client.on("error", teardown);
      upstream.on("error", teardown);
      client.on("close", teardown);
      upstream.on("close", teardown);
      pendingSockets.add(client);
      client.setTimeout(CAPTURE_IDLE_TIMEOUT_MS, teardown);
    });
    server.listen(0, "127.0.0.1", () => resolveCapture());
  });

  const port = server.address().port;
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    records: () => records,
    close: () => {
      for (const socket of pendingSockets) socket.destroy();
      server.close();
    },
  };
}

// ---------------------------------------------------------------------------
// Boundary harness under real workerd (wrangler dev on a private port)
// ---------------------------------------------------------------------------

async function bootHarness(runDir, devVars) {
  if (!fs.existsSync(ORIGIN_MODULE)) {
    die(
      `boundary module missing: ${path.relative(REPO_ROOT, ORIGIN_MODULE)} — the ` +
        "server-only origin client this verifier exercises does not exist yet",
    );
  }
  if (!fs.existsSync(ENV_SERVER_MODULE)) {
    die(
      `boundary module missing: ${path.relative(REPO_ROOT, ENV_SERVER_MODULE)} — the ` +
        "server-only credential boundary this verifier exercises does not exist yet",
    );
  }

  const dir = path.join(runDir, "harness");
  fs.mkdirSync(dir, { recursive: true, mode: 0o755 });

  // Guard: reject any inherited Access tuple the caller did not ask for.
  const providedKeys = Object.keys(devVars);
  for (const key of providedKeys) {
    if (key.startsWith("CF_ACCESS_") && devVars[key] === undefined) {
      die(
        `harness-config: inherited Access tuple present (${key}) — refusing to boot`,
      );
    }
  }

  const emptyModule = path.join(dir, "empty.js");
  fs.writeFileSync(emptyModule, "export {};\n");
  // The generated harness config aliases `server-only` to its react-server
  // empty build — exactly how the real vinext RSC build resolves it — so the
  // REAL env.server.ts (which begins with import "server-only") bundles
  // unmodified under real workerd.
  const config = {
    name: "origin-boundary-harness",
    main: path.join(dir, "worker.mjs"),
    compatibility_date: "2026-07-22",
    compatibility_flags: ["nodejs_compat"],
    alias: { "server-only": emptyModule },
  };
  fs.writeFileSync(
    path.join(dir, "wrangler.jsonc"),
    JSON.stringify(config, null, 2),
  );

  fs.writeFileSync(
    path.join(dir, "worker.mjs"),
    [
      `import { fetchPublicDocument, originUnavailableResponse } from ${JSON.stringify(ORIGIN_MODULE)};`,
      "",
      "function notFound() {",
      '  return new Response("not found", {',
      "    status: 404,",
      '  headers: { "content-type": "text/plain; charset=utf-8" },',
      "  });",
      "}",
      "",
      "export default {",
      "  async fetch(request) {",
      "    const url = new URL(request.url);",
      '    if (url.pathname === "/__harness/health") return new Response("ok");',
      "    const match = url.pathname.match(/^\\/d\\/(.+)$/);",
      "    if (!match) return notFound();",
      "    let token = match[1];",
      "    try { token = decodeURIComponent(token); } catch {}",
      "    const result = await fetchPublicDocument(token);",
      "    if (result.ok) {",
      "      return new Response(result.body, {",
      "        status: 200,",
      '        headers: { "content-type": result.contentType },',
      "      });",
      "    }",
      '    if (result.reason === "unavailable") return originUnavailableResponse();',
      "    return notFound();",
      "  },",
      "};",
      "",
    ].join("\n"),
  );

  if (Object.keys(devVars).length > 0) {
    const devVarsPath = path.join(dir, ".dev.vars");
    fs.writeFileSync(
      devVarsPath,
      `${Object.entries(devVars)
        .map(([key, value]) => `${key}=${value}`)
        .join("\n")}\n`,
      { mode: 0o600 },
    );
  }

  const port = await freePort();
  const logPath = path.join(dir, "wrangler-dev.log");
  const logFd = fs.openSync(logPath, "wx"); // fails if it already exists
  const child = spawn(
    WRANGLER_BIN,
    ["dev", "-c", path.join(dir, "wrangler.jsonc"), "--port", String(port)],
    {
      cwd: dir,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      stdio: ["ignore", logFd, logFd],
    },
  );

  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + HARNESS_BOOT_TIMEOUT_MS;
  let lastError = "harness: boot timeout";
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      die(
        `harness: boot failed (wrangler exited ${child.exitCode}); see ${logPath}`,
      );
    }
    try {
      const res = await fetchWithTimeout(`${url}/__harness/health`);
      if (res.status === 200) {
        assertWorkerdListener(port, "harness workerd");
        return {
          url,
          port,
          stop: async () => {
            await stopChild(child);
          },
        };
      }
      lastError = `harness: unhealthy (GET /__harness/health -> ${res.status})`;
    } catch (error) {
      lastError = `harness: booting (${error?.cause?.code ?? error.message})`;
      const log = fs.existsSync(logPath)
        ? fs.readFileSync(logPath, "utf8")
        : "";
      if (/Build failed|\[ERROR\]/.test(log)) {
        const tail = log.split("\n").filter(Boolean).slice(-8).join("\n");
        die(`harness: build failed under wrangler:\n${tail}\n(see ${logPath})`);
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  die(`${lastError} — see ${logPath}`);
}

// ---------------------------------------------------------------------------
// Real app Worker on 8788 (vinext build under `wrangler dev --local`)
// ---------------------------------------------------------------------------

async function ensureAppWorker() {
  const url = `${WORKER_APP_URL}/`;
  let res;
  try {
    res = await fetchWithTimeout(url, { headers: { accept: "text/html" } });
    await res.arrayBuffer();
  } catch (error) {
    if (error?.name === "TimeoutError") {
      die(`worker: empty listener at ${WORKER_APP_URL} (no HTTP response)`);
    }
    die(
      `worker: disconnected at ${WORKER_APP_URL} (${error?.cause?.code ?? error.message}) — ` +
        "start it with `pnpm --filter @holocron/web dev:worker`",
    );
  }
  const { port } = new URL(WORKER_APP_URL);
  assertWorkerdListener(port, "worker");
  console.log(`worker: connected (${WORKER_APP_URL})`);
}

/** Live Worker is optional for the dist/client purity scan. */
async function probeAppWorker() {
  try {
    const res = await fetchWithTimeout(`${WORKER_APP_URL}/`, {
      headers: { accept: "text/html" },
    });
    await res.arrayBuffer();
    const { port } = new URL(WORKER_APP_URL);
    assertWorkerdListener(port, "worker");
    console.log(`worker: connected (${WORKER_APP_URL})`);
    return true;
  } catch (error) {
    console.log(
      `worker: disconnected at ${WORKER_APP_URL} (${error?.cause?.code ?? error.message}) — scanning dist/client anyway`,
    );
    return false;
  }
}

// ---------------------------------------------------------------------------
// Client-artifact scan (calibrated — a canary proves the scanner discriminates)
// ---------------------------------------------------------------------------

function collectFiles(rootDir, limit = 5000) {
  const files = [];
  if (!fs.existsSync(rootDir)) return files;
  const walk = (current, depth) => {
    if (depth > 8 || files.length >= limit) return;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) walk(entryPath, depth + 1);
      else files.push(entryPath);
    }
  };
  walk(rootDir, 0);
  return files;
}

function countMarkers(files, markers) {
  let total = 0;
  const hits = [];
  for (const file of files) {
    let text;
    try {
      const stat = fs.statSync(file);
      if (stat.size > 8 * 1024 * 1024) continue;
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const marker of markers) {
      let index = text.indexOf(marker);
      while (index >= 0) {
        total += 1;
        hits.push(path.relative(REPO_ROOT, file));
        index = text.indexOf(marker, index + marker.length);
      }
    }
  }
  return { total, hits: [...new Set(hits)] };
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

async function caseAccessForwarding(runDir) {
  const credentials = resolveOperatorCredentials();
  console.log(
    `operator-credentials: provided (${credentials.source}; values withheld)`,
  );
  const origin = await ensureOrigin(runDir);
  console.log(
    `origin: connected (${origin.url}${origin.owned ? ", owned by verifier" : ", external"})`,
  );
  const capture = await startCapture(origin.url);
  console.log(
    `origin-wire-capture: ${capture.url} -> ${origin.url} (byte pass-through)`,
  );
  let harness;
  try {
    harness = await bootHarness(runDir, {
      ORIGIN_BASE_URL: capture.url,
      CF_ACCESS_CLIENT_ID: credentials.clientId,
      CF_ACCESS_CLIENT_SECRET: credentials.clientSecret,
    });
    console.log(
      `harness: connected (${harness.url}; real boundary module under workerd)`,
    );

    const res = await fetchWithTimeout(`${harness.url}/d/${SEEDED_FIGURES}`, {
      headers: { accept: "text/html" },
    });
    const body = await res.text();
    console.log(`status: ${res.status}`);
    if (res.status !== 200) {
      die(
        `expected HTTP 200 from the origin-backed document fetch, got ${res.status}`,
      );
    }
    if (body.trim().length === 0)
      die("empty response — not a complete document");
    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    if (body.includes("<!DOCTYPE html>") || contentType.includes("text/html")) {
      die(
        "production origin client returned HTML — fetchPublicDocument must request JSON",
      );
    }
    if (!contentType.includes("json")) {
      die(
        `expected JSON ArticleDoc from fetchPublicDocument, got content-type ${contentType || "(absent)"}`,
      );
    }
    let article;
    try {
      article = JSON.parse(body);
    } catch {
      die("response is not JSON ArticleDoc");
    }
    if (
      typeof article?.title !== "string" ||
      !article.title.includes(origin.marker)
    ) {
      die(
        `response does not carry the origin-derived marker "${origin.marker}" — not origin data`,
      );
    }

    // The browser-facing response must reflect neither header name nor value.
    const reflectedHeaderNames = [...res.headers.keys()].filter((name) => {
      const lower = name.toLowerCase();
      return lower === ACCESS_ID_HEADER || lower === ACCESS_SECRET_HEADER;
    });
    if (reflectedHeaderNames.length > 0) {
      die(
        `response reflects Access header names: ${reflectedHeaderNames.join(", ")}`,
      );
    }
    if (body.includes(credentials.clientId)) {
      die("response body carries the CF Access client id value");
    }
    if (body.includes(credentials.clientSecret)) {
      die("response body carries the CF Access client secret value");
    }
    console.log("response-access-headers: absent");
    console.log("response-secret-values: absent");

    // The REAL origin hop must have carried BOTH service-token headers.
    const articleRequests = capture
      .records()
      .filter(
        (record) =>
          record.method === "GET" &&
          record.path === `/article/${SEEDED_FIGURES}`,
      );
    console.log(`origin-article-requests: ${articleRequests.length}`);
    if (articleRequests.length < 1) {
      die(
        "the origin received zero article requests on the captured wire — " +
          "the boundary constructed no origin fetch",
      );
    }
    const jsonAccept = articleRequests.find((record) =>
      (record.accept ?? "").includes("application/json"),
    );
    if (!jsonAccept) {
      die(
        `the origin hop Accept is not JSON (observed: ${articleRequests
          .map((record) => record.accept || "(absent)")
          .join(
            ", ",
          )}) — production fetchPublicDocument must request application/json`,
      );
    }
    const htmlOnly = articleRequests.find(
      (record) => (record.accept ?? "").trim() === "text/html",
    );
    if (htmlOnly) {
      die(
        "the origin hop still requests Accept: text/html — the unused HTML-only helper path",
      );
    }
    const missingHeaders = articleRequests
      .map((record) => {
        const absent = [];
        if (!(record.headerLengths[ACCESS_ID_HEADER] > 0))
          absent.push(ACCESS_ID_HEADER);
        if (!(record.headerLengths[ACCESS_SECRET_HEADER] > 0)) {
          absent.push(ACCESS_SECRET_HEADER);
        }
        return absent;
      })
      .find((absent) => absent.length > 0);
    if (missingHeaders) {
      die(
        `the origin hop omitted Access header(s): ${missingHeaders.join(", ")}`,
      );
    }
    console.log("origin-access-id: received");
    console.log("origin-access-secret: received");
    console.log("access-forwarding: PASS");
  } finally {
    capture.close();
    if (harness) await harness.stop();
    if (origin.owned) {
      originHandle.stopping = true;
      await stopChild(origin.child);
    }
  }
}

async function caseClientBundlePurity(runDir) {
  const workerUp = await probeAppWorker();
  if (workerUp) {
    const read = await fetchWithTimeout(
      `${WORKER_APP_URL}/d/${SEEDED_FIGURES}`,
      {
        headers: { accept: "text/html" },
      },
    );
    await read.arrayBuffer();
    console.log(`public-read: ${read.status}`);
    if (read.status !== 200) {
      // The 502 here is the Worker's public reader collapsing a failed origin
      // hop (lib/public-reader/origin.ts) — the scan itself has not run yet,
      // so "fix the Worker" misattributed every outage. The most common cause
      // (observed repeatedly) is the platform DB-name fence: the origin's
      // /article routes throw unless DATABASE_URL names holocron_nonprod
      // exactly (db/connection.ts assertHolocronNonprodDatabaseUrl).
      const databaseUrl = process.env.DATABASE_URL ?? "";
      let databaseName = "";
      try {
        databaseName = new URL(databaseUrl).pathname.replace(/^\/+/, "");
      } catch {
        // unreadable name — the generic branch below still applies
      }
      const cause =
        databaseName && databaseName !== "holocron_nonprod"
          ? `DATABASE_URL names database '${databaseName}' — the origin's /article routes throw on any name but holocron_nonprod (HOLO_DANGEROUS_ALLOW_PROD_DB=1 overrides), so every public read 502s`
          : "the Worker's origin hop failed — origin down/refused, origin database unreachable, or the Worker's origin bindings are wrong";
      die(
        `public read failed (HTTP ${read.status}) — ${cause}. ` +
          `Details: .tmp/e2e-web/logs/worker.log and hono-origin.log`,
      );
    }
  }

  if (!fs.existsSync(CLIENT_ASSET_DIR)) {
    die(
      `worker-build: artifact-not-found — no emitted client assets at ` +
        `${path.relative(REPO_ROOT, CLIENT_ASSET_DIR)}. Run ` +
        "`pnpm --filter @holocron/web build:worker` first.",
    );
  }
  const files = collectFiles(CLIENT_ASSET_DIR);
  const totalBytes = files.reduce(
    (sum, file) => sum + (fs.statSync(file).size || 0),
    0,
  );
  console.log(
    `client-artifact: ${files.length} files, ${totalBytes} bytes (${path.relative(REPO_ROOT, CLIENT_ASSET_DIR)})`,
  );
  if (files.length === 0) die("empty client artifact — nothing was scanned");
  if (totalBytes < 50_000) {
    die(
      `client artifact suspiciously small (${totalBytes} bytes) — not a real build`,
    );
  }

  // Calibration: the SAME scanner must flag a canary carrying the markers, so
  // a zero on the real artifact is a measured absence, not a broken scanner.
  const canaryDir = path.join(runDir, "canary");
  fs.mkdirSync(canaryDir, { recursive: true, mode: 0o755 });
  const canaryFile = path.join(canaryDir, "canary-chunk.js");
  fs.writeFileSync(
    canaryFile,
    [
      `// scanner calibration canary`,
      ...BUNDLE_MARKERS.map(
        (marker) =>
          `export const ${marker.replace(/[^A-Za-z0-9]/g, "_")} = "${marker}-${randomHex(4)}";`,
      ),
      "",
    ].join("\n"),
  );
  const calibration = countMarkers([canaryFile], BUNDLE_MARKERS);
  if (calibration.total < BUNDLE_MARKERS.length) {
    die(
      `scanner-calibration: failed — the canary carrying all ${BUNDLE_MARKERS.length} ` +
        `markers produced ${calibration.total} hits; the scan cannot discriminate`,
    );
  }
  console.log(
    `scanner-calibration: pass (canary flagged ${calibration.total} marker references)`,
  );

  const scan = countMarkers(files, BUNDLE_MARKERS);
  if (scan.total !== 0) {
    die(
      `client-binding-references: ${scan.total} — Access credential / binding names ` +
        `leaked into browser-shipped output (${scan.hits.slice(0, 5).join(", ")})`,
    );
  }
  console.log("client-binding-references: 0");
  console.log("client-bundle-purity: PASS");
}

async function caseMissingCredentials(runDir) {
  const origin = await ensureOrigin(runDir);
  console.log(
    `origin: connected (${origin.url}${origin.owned ? ", owned by verifier" : ", external"})`,
  );
  const capture = await startCapture(origin.url);
  console.log(
    `origin-wire-capture: ${capture.url} -> ${origin.url} (byte pass-through)`,
  );

  const assertFailClosed = async (label) => {
    const res = await fetchWithTimeout(`${harness.url}/d/${SEEDED_FIGURES}`, {
      headers: { accept: "text/html" },
    });
    const body = await res.text();
    console.log(`[${label}] status: ${res.status}`);
    if (res.status !== 502) {
      die(
        `[${label}] expected the fail-closed HTTP 502 without a usable origin ` +
          `credential tuple, got ${res.status}`,
      );
    }
    const cacheControl = res.headers.get("cache-control");
    console.log(`[${label}] cache-control: ${cacheControl}`);
    if (cacheControl !== "no-store") {
      die(`[${label}] expected Cache-Control: no-store, got "${cacheControl}"`);
    }
    if (res.headers.get("cloudflare-cdn-cache-control")) {
      die(`[${label}] an outage response must not carry a CDN cache directive`);
    }
    if (!body.includes("temporarily unavailable")) {
      die(`[${label}] the controlled outage body is missing`);
    }
    if (body.includes("CF_ACCESS_CLIENT")) {
      die(
        `[${label}] the outage response exposes missing-variable diagnostics`,
      );
    }
    for (const [name, value] of res.headers) {
      if (
        name.toUpperCase().includes("CF_ACCESS_CLIENT") ||
        value.toUpperCase().includes("CF_ACCESS_CLIENT")
      ) {
        die(
          `[${label}] the outage response leaks credential diagnostics via headers`,
        );
      }
    }
    if (/\n\s+at /.test(body) || /\.ts:\d+:\d+/.test(body)) {
      die(`[${label}] the outage response carries a stack trace`);
    }
    return res;
  };

  let harness;
  try {
    // Sub-case A: the credential tuple explicitly absent — the harness .dev.vars
    // is generated here WITHOUT any CF_ACCESS_* key, and bootHarness rejects an
    // inherited tuple, so nothing can leak in.
    harness = await bootHarness(runDir, { ORIGIN_BASE_URL: capture.url });
    console.log(
      `harness: connected (${harness.url}; credential tuple explicitly absent)`,
    );
    await assertFailClosed("tuple-absent", {});
    console.log("credential-diagnostics: absent");
    console.log("credential-tuple: absent");

    // No unauthenticated fallback: the origin must have received ZERO requests.
    const fallbackFetches = capture
      .records()
      .filter((record) => record.path.startsWith("/article/"));
    console.log(`origin-requests-during-outage: ${fallbackFetches.length}`);
    if (fallbackFetches.length !== 0) {
      die(
        `the origin received ${fallbackFetches.length} request(s) despite the missing ` +
          "credential tuple — the client fell back to an unauthenticated fetch",
      );
    }
    await harness.stop();

    // Sub-case B: a partial tuple (id without secret) must fail closed too.
    const partialDir = `${runDir}-partial`;
    harness = await bootHarness(partialDir, {
      ORIGIN_BASE_URL: capture.url,
      CF_ACCESS_CLIENT_ID: randomHex(16),
    });
    console.log(
      `harness: connected (${harness.url}; partial tuple — id without secret)`,
    );
    await assertFailClosed("partial-tuple", {});
    console.log("partial-tuple: fails closed");
    console.log("missing-credentials: PASS");
  } finally {
    capture.close();
    if (harness) await harness.stop();
    if (origin.owned) {
      originHandle.stopping = true;
      await stopChild(origin.child);
    }
  }
}

async function caseOriginUnavailable(runDir) {
  const credentials = resolveOperatorCredentials();
  console.log(
    `operator-credentials: provided (${credentials.source}; values withheld)`,
  );
  // The outage case MUST own the origin: the real platform process is stopped
  // mid-case, which we may only do to a verifier-owned instance.
  const origin = await ensureOrigin(runDir, { forceOwned: true });
  console.log(`origin: connected (${origin.url}, owned by verifier)`);
  let harness;
  try {
    harness = await bootHarness(runDir, {
      ORIGIN_BASE_URL: origin.url,
      CF_ACCESS_CLIENT_ID: credentials.clientId,
      CF_ACCESS_CLIENT_SECRET: credentials.clientSecret,
    });
    console.log(
      `harness: connected (${harness.url}; real boundary module under workerd)`,
    );

    // Live proof first: a real 200 through the full boundary.
    const live = await fetchWithTimeout(`${harness.url}/d/${SEEDED_FIGURES}`, {
      headers: { accept: "text/html" },
    });
    const liveBody = await live.text();
    console.log(`live-request: ${live.status}`);
    if (live.status !== 200 || !liveBody.includes(origin.marker)) {
      die("the stack was not live before the outage — baseline request failed");
    }
    if (liveBody.includes("<!DOCTYPE html>")) {
      die(
        "baseline origin client returned HTML — fetchPublicDocument must request JSON",
      );
    }

    // Stop the REAL platform origin; workerd stays up.
    originHandle.stopping = true;
    await stopChild(origin.child);
    const disconnected = await waitUntilDisconnected(
      `${origin.url}/article/${SEEDED_FIGURES}`,
    );
    console.log(`origin: stopped (listener refused: ${disconnected})`);
    if (!disconnected)
      die("the owned origin port still accepts connections after SIGTERM");

    const retry = await fetchWithTimeout(`${harness.url}/d/${SEEDED_FIGURES}`, {
      headers: { accept: "text/html" },
    });
    const retryBody = await retry.text();
    console.log(`status: ${retry.status}`);
    if (retry.status !== 502) {
      die(
        `expected the controlled HTTP 502 after the origin outage, got ${retry.status}` +
          (retry.status === 200 ? " (stale or false success)" : ""),
      );
    }
    const cacheControl = retry.headers.get("cache-control");
    console.log(`cache-control: ${cacheControl}`);
    if (cacheControl !== "no-store") {
      die(
        `expected Cache-Control: no-store on the outage response, got "${cacheControl}"`,
      );
    }
    if (retry.headers.get("cloudflare-cdn-cache-control")) {
      die("the outage response must not carry Cloudflare-CDN-Cache-Control");
    }
    if (!retryBody.includes("temporarily unavailable")) {
      die("the controlled outage body is missing");
    }
    if (/\n\s+at /.test(retryBody) || /\.ts:\d+:\d+/.test(retryBody)) {
      die("the outage response carries a stack trace");
    }
    if (retryBody.trim().length === 0)
      die("empty response body on the outage path");
    console.log("temporarily-unavailable: present");
    console.log("stack-trace: absent");
    console.log("origin-unavailable: PASS");
  } finally {
    if (harness) await harness.stop();
    if (origin.child && origin.child.exitCode === null) {
      await stopChild(origin.child);
    }
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const argv = process.argv.filter((token) => token !== "--");
  const caseArgIndex = argv.indexOf("--case");
  const caseName = caseArgIndex >= 0 ? argv[caseArgIndex + 1] : null;
  if (!caseName || !CASES.includes(caseName)) {
    die(`usage: verify-origin-boundary.mjs --case <${CASES.join("|")}>`);
  }

  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = path.join(RUNS_DIR, `${caseName}-${runId}`);
  fs.mkdirSync(runDir, { recursive: true, mode: 0o755 });

  if (caseName === "access-forwarding") await caseAccessForwarding(runDir);
  else if (caseName === "client-bundle-purity")
    await caseClientBundlePurity(runDir);
  else if (caseName === "missing-credentials")
    await caseMissingCredentials(runDir);
  else await caseOriginUnavailable(runDir);
}

main().catch((error) => {
  die(error?.stack ?? String(error));
});
