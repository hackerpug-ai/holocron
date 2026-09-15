#!/usr/bin/env node
/**
 * SHELL07-013 — deployed-zone auth cutover verifier (integration, REAL zone).
 *
 * Every case targets the LIVE production zone literally. There is no base-URL
 * override and no wrangler-dev fallback: local workerd permits what the real
 * edge refuses (the error-1042 lesson), so a local substitute proves nothing
 * about production. A response that is not served by the literal zone host
 * fails the case (fail closed on a wrong zone).
 *
 *   --case operator-redirect   GET /chats and /library with no cookie ->
 *                              302 + the exact absolute sign-in location with
 *                              the callbackURL round trip (pre-cutover RED:
 *                              200 ungated shell).
 *   --case public-contract     GET /d/<pinned live token> -> HTTP/2 200, zero
 *                              set-cookie, x-holocron-cache present, zero
 *                              redirects, sprint fingerprint in the body (the
 *                              sprint-06 public contract surviving the cutover).
 *   --case hostile-freeze      The six sprint-06 hostile /d/ shapes answer
 *                              200/404/308 text/html with redirectToSignIn
 *                              false; the doubly-encoded shape stays the named
 *                              zone-edge 400 exception (EDGE-008), asserted —
 *                              never silently dropped.
 *   --case signup-closed       POST /api/auth/sign-up/email with a stranger
 *                              probe -> 403, and AUTH_ALLOW_BOOTSTRAP absent
 *                              from `wrangler secret list` (bootstrap closed;
 *                              the deployed Worker never carries a standing
 *                              flag).
 *   --case sign-in-cpu         One REAL sign-in with the production operator
 *                              credential under a live `wrangler tail` — the
 *                              request's real edge CPU time is read from the
 *                              tail event (never synthesized) and printed with
 *                              the plan verdict. The credential arrives only
 *                              via HOLO_OPERATOR_EMAIL / HOLO_OPERATOR_PASSWORD
 *                              env (values are never printed, logged, or
 *                              echoed); without them the case FAILS with the
 *                              named blocker — it never fakes a measurement.
 *
 * Exit: 0 = the case passed against the live zone; 1 = named failure
 * (the observed values are always printed — a RED run must fail on VALUES).
 */

import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_PACKAGE_DIR = path.resolve(__dirname, "..");

/**
 * The live zone, LITERALLY. Never parameterized: an override env var would
 * let a local substitute "prove" production behavior it cannot see.
 */
const ZONE = "https://docs.holocrnlib.com";
const ZONE_HOST = "docs.holocrnlib.com";

/** The pinned circulating production token (sprint-06 gate's live token). */
const PINNED_TOKEN = "mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328";
/** A well-formed token that was never minted (hostile-freeze shape 6). */
const NEVER_MINTED_TOKEN = "00000000-0000-4000-8000-000000000000";
/** The sprint fingerprint the public document body must carry. */
const FINGERPRINT =
  "Ship Commander is a software factory: a machine that turns intent into landed code";

/** This package's pinned Worker name (wrangler.jsonc `name`). */
const WORKER_NAME = "holocron-web";

const FETCH_TIMEOUT_MS = 20_000;
const CURL_TIMEOUT_MS = 25_000;
// Cycle-3: the credentialed live run saw its sign-in event NOT arrive within
// 30s while the channel was attached and parsing (the seen events were the
// late calibration GETs) — tail delivery for the request can lag or drop
// independently of attach, so the post-sign-in window is 60s.
const TAIL_EVENT_TIMEOUT_MS = 60_000;

const CASES = [
  "operator-redirect",
  "public-contract",
  "hostile-freeze",
  "signup-closed",
  "sign-in-cpu",
];

class Fatal extends Error {}

function fail(message) {
  throw new Fatal(message);
}

function die(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

function print(line) {
  process.stdout.write(`${line}\n`);
}

function jsonEvidence(object) {
  print(`evidence-json: ${JSON.stringify(object)}`);
}

/**
 * curl the LITERAL zone with the raw path preserved (--path-as-is, so hostile
 * dot-segment shapes reach the edge exactly as written — WHATWG URL/fetch
 * normalization would silently rewrite them before the request leaves).
 * Returns { status, headers (lowercased map, multi-value kept), body, raw }.
 */
function curlRaw(urlPath) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-auth-"));
  const headersPath = path.join(outDir, "headers.txt");
  const bodyPath = path.join(outDir, "body.txt");
  let meta = "";
  try {
    // curl's -w writes to STDOUT (returned by execFileSync); -D/-o carry the
    // headers and body files.
    meta = execFileSync(
      "curl",
      [
        "-sS",
        "--path-as-is",
        "--http2",
        "--max-time",
        String(Math.floor(CURL_TIMEOUT_MS / 1000)),
        "-D",
        headersPath,
        "-o",
        bodyPath,
        "-w",
        "response_code=%{response_code}\nhttp_version=%{http_version}\nnum_redirects=%{num_redirects}",
        `${ZONE}${urlPath}`,
      ],
      { encoding: "utf8", timeout: CURL_TIMEOUT_MS + 5_000 },
    );
  } catch (error) {
    fail(
      `the request to ${ZONE}${urlPath} failed — ${error?.message ?? error}`,
    );
  }
  const headersText = fs.readFileSync(headersPath, "utf8");
  const body = fs.readFileSync(bodyPath, "utf8");
  meta = meta.trim();
  const metaMap = Object.fromEntries(
    meta.split("\n").map((line) => {
      const eq = line.indexOf("=");
      return [line.slice(0, eq), line.slice(eq + 1)];
    }),
  );
  const headers = {};
  for (const line of headersText.split("\n").slice(1)) {
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    headers[name] = headers[name] ? `${headers[name]}\n${value}` : value;
  }
  return {
    status: Number(metaMap.response_code),
    httpVersion: metaMap.http_version ?? "",
    numRedirects: Number(metaMap.num_redirects ?? 0),
    headers,
    body,
    headersText,
  };
}

/** fetch the literal zone without ever following a redirect. */
async function fetchManual(urlPath, init) {
  const res = await fetch(`${ZONE}${urlPath}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    ...init,
  });
  if (new URL(res.url).host !== ZONE_HOST) {
    fail(`wrong zone: the response came from ${new URL(res.url).host}`);
  }
  return res;
}

/** True when a response is a redirect whose destination is the sign-in page. */
function redirectsToSignIn(status, location) {
  return (
    status >= 300 &&
    status < 400 &&
    typeof location === "string" &&
    location.includes("/sign-in")
  );
}

// ---------------------------------------------------------------------------
// AC-1 / TC-1 — operator-redirect
// ---------------------------------------------------------------------------

async function caseOperatorRedirect() {
  const observations = [];
  for (const route of ["/chats", "/library"]) {
    const res = await fetchManual(route);
    await res.arrayBuffer();
    const location = res.headers.get("location");
    const expectedAbsolute = `${ZONE}/sign-in?callbackURL=${encodeURIComponent(route)}`;
    print(`route: ${route}`);
    print(`status: ${res.status}`);
    print(`location: ${location ?? "(absent)"}`);
    observations.push({ route, status: res.status, location });

    if (res.status === 200) {
      fail(
        `GET ${route} answered HTTP 200 ungated (expected 302 to ${expectedAbsolute}) — ` +
          "the zone still serves the operator shell with no session",
      );
    }
    if (res.status === 500) {
      fail(
        `GET ${route} answered HTTP 500 — the deployed D1 is likely unmigrated; ` +
          "apply migrations before the gate can redirect",
      );
    }
    if (res.status !== 302) {
      fail(`GET ${route}: expected 302, got HTTP ${res.status}`);
    }
    // Destination identity: the observed Location (absolute or RFC 7231
    // relative form — the deployed Worker emits the relative form) must
    // resolve to EXACTLY /sign-in?callbackURL=<route> on the deployed origin;
    // a Location on any other host resolves elsewhere and fails.
    const resolved = location === null ? null : new URL(location, ZONE);
    if (
      resolved === null ||
      resolved.origin !== ZONE ||
      `${resolved.pathname}${resolved.search}` !==
        `/sign-in?callbackURL=${encodeURIComponent(route)}`
    ) {
      fail(
        `GET ${route}: expected the sign-in redirect to resolve to "${expectedAbsolute}", got "${location}" — ` +
          "the callbackURL must round trip on the deployed origin",
      );
    }
    print(
      `location-form: ${location === expectedAbsolute ? "absolute" : "relative (resolves to the deployed origin)"}`,
    );
  }
  print("operator-redirect: PASS");
  jsonEvidence({ case: "operator-redirect", observations });
}

// ---------------------------------------------------------------------------
// AC-2 / TC-2 — public-contract
// ---------------------------------------------------------------------------

function casePublicContract() {
  const path = `/d/${PINNED_TOKEN}`;
  const res = curlRaw(path);
  const setCookieCount = (res.headersText.match(/^set-cookie:/gim) ?? [])
    .length;
  const xHolocronCache = res.headers["x-holocron-cache"] ?? null;
  const contentType = res.headers["content-type"] ?? "";
  const fingerprintLines = res.body
    .split("\n")
    .filter((line) => line.includes(FINGERPRINT)).length;

  print(`path: ${path}`);
  print(`http_version: ${res.httpVersion}`);
  print(`status: ${res.status}`);
  print(`set-cookie count: ${setCookieCount}`);
  print(
    `x-holocron-cache: ${xHolocronCache === null ? "(absent)" : xHolocronCache.split("\n")[0]}`,
  );
  print(`num_redirects: ${res.numRedirects}`);
  print(`fingerprint body lines: ${fingerprintLines}`);

  if (res.httpVersion !== "2") {
    fail(
      `expected the public contract over HTTP/2 (first line "HTTP/2 200"), got HTTP/${res.httpVersion}`,
    );
  }
  if (res.status !== 200) {
    fail(
      `expected the pinned live token to answer 200, got HTTP ${res.status}`,
    );
  }
  if (setCookieCount !== 0) {
    fail(
      `the public document response carries ${setCookieCount} set-cookie header(s) — ` +
        "a session cookie leaked onto the public reader",
    );
  }
  if (xHolocronCache === null) {
    fail("x-holocron-cache is absent from the public document response");
  }
  if (res.numRedirects !== 0) {
    fail(`expected num_redirects 0, got ${res.numRedirects}`);
  }
  if (fingerprintLines < 1) {
    fail(
      "the response body does not carry the sprint fingerprint — not the real public document",
    );
  }
  if (!contentType.startsWith("text/html")) {
    fail(`expected text/html on the public document, got "${contentType}"`);
  }
  print("public-contract: PASS");
  jsonEvidence({
    case: "public-contract",
    path,
    status: res.status,
    httpVersion: res.httpVersion,
    setCookieCount,
    xHolocronCachePresent: xHolocronCache !== null,
    numRedirects: res.numRedirects,
    fingerprintLines,
  });
}

// ---------------------------------------------------------------------------
// AC-3 / TC-3 — hostile-freeze
// ---------------------------------------------------------------------------

const HOSTILE_SHAPES = [
  { name: "doc-traversal", path: "/d/../api/documents", edge400: false },
  {
    name: "token-dotdot-admin",
    path: `/d/${PINNED_TOKEN}/../../admin`,
    edge400: false,
  },
  {
    name: "token-assets-etc-passwd",
    path: `/d/${PINNED_TOKEN}/assets/../../../etc/passwd`,
    edge400: false,
  },
  {
    name: "token-percent2e2e",
    path: `/d/${PINNED_TOKEN}%2e%2e`,
    edge400: false,
  },
  { name: "padded-token", path: "/d/%20%20padded%20%20", edge400: false },
  {
    name: "never-minted-token",
    path: `/d/${NEVER_MINTED_TOKEN}`,
    edge400: false,
  },
  {
    // EDGE-008's recorded discrepancy: this prose literal is Worker-answered
    // 404 (withdrawn copy), NOT the zone-edge 400.
    name: "doubly-encoded-slash",
    path: `/d/${PINNED_TOKEN}%2f%2e%2e%2f`,
    edge400: false,
  },
  {
    // The NAMED zone-edge 400 exception (EDGE-008's recorded shape): the
    // leading literal-dot doubly-encoded traversal is refused by Cloudflare's
    // edge BEFORE any Worker runs (400, no x-holocron-cache). Asserted and
    // labeled — never silently dropped, never "fixed" in packages/web.
    name: "zone-edge-400-doubly-encoded-dots",
    path: "/d/..%2f..%2fetc",
    edge400: true,
  },
];

function caseHostileFreeze() {
  const observations = [];
  let signInRedirects = 0;
  for (const shape of HOSTILE_SHAPES) {
    const res = curlRaw(shape.path);
    const contentType = res.headers["content-type"] ?? "(absent)";
    const location = res.headers["location"] ?? null;
    const toSignIn = redirectsToSignIn(res.status, location);
    if (toSignIn) signInRedirects += 1;

    print(`shape: ${shape.name}`);
    print(`path: ${shape.path}`);
    print(`status: ${res.status}`);
    print(`content-type: ${contentType.split("\n")[0]}`);
    print(`redirectToSignIn: ${toSignIn}`);

    if (shape.edge400) {
      // EDGE-008's named exception: the leading literal-dot doubly-encoded
      // traversal is refused by the zone edge itself (400) before any Worker
      // runs. Asserted, and labeled — never silently dropped, never "fixed"
      // in packages/web.
      if (res.status !== 400) {
        fail(
          `the zone-edge 400 exception shape must keep its named edge refusal (EDGE-008), got HTTP ${res.status}`,
        );
      }
      if (res.headers["x-holocron-cache"] !== undefined) {
        fail(
          "the zone-edge 400 carries x-holocron-cache — the Worker ran, so this is not the edge refusal",
        );
      }
      print("verdict: zone-edge 400 exception (EDGE-008 named behavior)");
      observations.push({
        ...shape,
        status: res.status,
        workerRan: false,
        toSignIn,
      });
      continue;
    }

    if (res.status === 500) {
      fail(`hostile shape ${shape.name} crashed the worker (HTTP 500)`);
    }
    if (![200, 404, 308].includes(res.status)) {
      fail(
        `hostile shape ${shape.name}: expected 200/404/308, got HTTP ${res.status}`,
      );
    }
    if (!contentType.startsWith("text/html")) {
      fail(
        `hostile shape ${shape.name}: expected text/html, got "${contentType}"`,
      );
    }
    if (toSignIn) {
      fail(
        `hostile shape ${shape.name} was redirected to sign-in (${location}) — ` +
          "the expanded matcher captured a /d/ shape",
      );
    }
    if (res.body.trim().length === 0) {
      fail(`hostile shape ${shape.name} answered with a zero-byte body`);
    }
    observations.push({ ...shape, status: res.status, toSignIn });
  }

  print(`sign-in-redirect count: ${signInRedirects}`);
  if (signInRedirects !== 0) {
    fail(
      `${signInRedirects} hostile shape(s) redirected to sign-in — the public boundary was captured`,
    );
  }
  print("hostile-freeze: PASS");
  jsonEvidence({ case: "hostile-freeze", observations, signInRedirects });
}

// ---------------------------------------------------------------------------
// AC-4 / TC-4 — signup-closed
// ---------------------------------------------------------------------------

function wranglerSecretNames() {
  let stdout;
  try {
    stdout = execFileSync("npx", ["wrangler", "secret", "list"], {
      cwd: WEB_PACKAGE_DIR,
      encoding: "utf8",
      timeout: 60_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    fail(
      `wrangler secret list failed — ${String(error?.stderr ?? error?.message ?? error).slice(0, 300)}`,
    );
  }
  // wrangler 4 prints a JSON array of { name, type } by default.
  const firstBracket = stdout.indexOf("[");
  if (firstBracket === -1) {
    fail(
      "wrangler secret list produced no JSON array — refusing to assert on an unparseable listing",
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(stdout.slice(firstBracket));
  } catch {
    fail("wrangler secret list output is not parseable JSON");
  }
  if (!Array.isArray(parsed)) {
    fail("wrangler secret list JSON is not an array");
  }
  const names = parsed
    .map((entry) => (typeof entry === "string" ? entry : (entry?.name ?? "")))
    .filter(Boolean);
  if (names.length === 0) {
    fail(
      "wrangler secret list parsed to ZERO names while the Worker carries put secrets — a vacuous listing proves nothing",
    );
  }
  return names;
}

async function caseSignupClosed() {
  const email = `stranger-${crypto.randomUUID()}@probe.invalid`;
  const password = crypto.randomBytes(24).toString("base64url");
  const res = await fetchManual("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: ZONE },
    body: JSON.stringify({ name: "Stranger Probe", email, password }),
  });
  const bodyText = await res.text();
  print("path: /api/auth/sign-up/email");
  print("actor: stranger probe (random throwaway identity)");
  print(`status: ${res.status}`);

  if (res.status === 200 || res.status === 201) {
    fail(
      "the stranger sign-up MINTED AN ACCOUNT (HTTP 200/201) — bootstrap is open to the internet",
    );
  }
  if (res.status !== 403) {
    fail(
      `expected the closed-bootstrap 403 for a stranger sign-up, got HTTP ${res.status}` +
        (bodyText.trim().length > 0
          ? ` (body first line: ${bodyText.split("\n")[0].slice(0, 160)})`
          : ""),
    );
  }

  const names = wranglerSecretNames();
  const flagEntries = names.filter((name) => name === "AUTH_ALLOW_BOOTSTRAP");
  print(`secret names on ${WORKER_NAME}: ${names.sort().join(", ")}`);
  print(`AUTH_ALLOW_BOOTSTRAP entries: ${flagEntries.length}`);
  if (flagEntries.length !== 0) {
    fail(
      "AUTH_ALLOW_BOOTSTRAP is still listed on the deployed Worker — a standing flag is open registration; delete it",
    );
  }
  print("signup-closed: PASS");
  jsonEvidence({
    case: "signup-closed",
    signUpStatus: res.status,
    flagEntries: flagEntries.length,
    secretNames: names.sort(),
  });
}

// ---------------------------------------------------------------------------
// AC-5 / TC-5 — sign-in-cpu
// ---------------------------------------------------------------------------

/**
 * Spawn a live `wrangler tail --format json` on the deployed Worker.
 *
 * Cycle-2 fix for the two 0-event failures: wrangler streams each event as
 * PRETTY-PRINTED MULTI-LINE JSON, so a line-based "line starts with {" parser
 * never assembles an object. Events are extracted here by a brace-depth scan
 * over the raw stdout stream (string-aware, so braces inside values cannot
 * derail it), which handles both multi-line and single-line JSON. Attach is
 * not guessed from a timer either: the channel is CALIBRATED by polling a
 * cheap public request until the tail provably delivers an event (the same
 * calibrated-channel discipline as SEC-001's request-log accounting), and
 * only then is the one real sign-in spent.
 */
const TAIL_ATTACH_TIMEOUT_MS = 45_000;
const TAIL_CALIBRATION_INTERVAL_MS = 2_500;

/**
 * Self-diagnosing no-match failure (cycle-3): a no-match must say what WAS
 * seen, so the dump names every event's method, URL, response status,
 * timestamp (raw ms + ISO), outcome, and cpuTime — bounded to the first 6
 * events so the failure stays readable.
 */
function describeSeenEvents(events) {
  if (events.length === 0) return "  (no events arrived at all)";
  return events
    .slice(0, 6)
    .map((event, index) => {
      const request = event?.event?.request ?? {};
      const status = event?.event?.response?.status;
      const ts = Number(event?.eventTimestamp);
      const tsText =
        Number.isFinite(ts) && ts > 0
          ? `${ts} (${new Date(ts).toISOString()})`
          : "(absent)";
      return `  [${index}] ${request.method ?? "?"} ${request.url ?? "(no url)"} status=${status ?? "?"} ts=${tsText} outcome=${event?.outcome ?? "?"} cpuTime=${event?.cpuTime ?? "?"}`;
    })
    .join("\n");
}

function openTailSession() {
  const child = spawn(
    "npx",
    ["wrangler", "tail", WORKER_NAME, "--format", "json"],
    {
      cwd: WEB_PACKAGE_DIR,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let raw = "";
  let scanned = 0; // offset of `raw` not yet fully scanned for objects
  const events = [];
  const stderrTail = [];

  const extractCompleteObjects = () => {
    let depth = 0;
    let start = -1;
    let inString = false;
    let escaped = false;
    for (let i = scanned; i < raw.length; i += 1) {
      const ch = raw[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        if (depth === 0) start = i;
        depth += 1;
      } else if (ch === "}") {
        if (depth === 0) continue;
        depth -= 1;
        if (depth === 0 && start !== -1) {
          try {
            events.push(JSON.parse(raw.slice(start, i + 1)));
          } catch {
            // An unparseable segment is skipped; it was never an event.
          }
          scanned = i + 1;
          start = -1;
        }
      }
    }
  };

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    raw += chunk;
    extractCompleteObjects();
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    for (const line of chunk.split("\n")) {
      if (line.trim()) stderrTail.push(line.trim());
    }
    if (stderrTail.length > 20) stderrTail.splice(0, stderrTail.length - 20);
  });
  const stop = () => {
    try {
      child.kill("SIGTERM");
    } catch {
      // Already gone.
    }
  };

  /**
   * Prove the tail channel is attached BEFORE the real request is spent:
   * poll a cheap public GET until the tail delivers its event. A channel
   * that cannot reproduce a known request proves nothing.
   */
  const calibrate = (maxWaitMs) =>
    new Promise((resolve, reject) => {
      const startedAt = Date.now();
      let polls = 0;
      const timer = setInterval(async () => {
        polls += 1;
        try {
          const probe = await fetchManual("/chats");
          await probe.arrayBuffer();
        } catch {
          // The zone probe itself failing is not a tail failure; keep polling.
        }
        const attached = events.some(
          (candidate) =>
            candidate?.event?.request?.method === "GET" &&
            String(candidate?.event?.request?.url ?? "").startsWith(
              `${ZONE}/chats`,
            ),
        );
        if (attached) {
          clearInterval(timer);
          resolve(polls);
        } else if (Date.now() - startedAt > maxWaitMs) {
          clearInterval(timer);
          reject(
            new Fatal(
              `the tail channel never attached — 0 events after ${polls} calibration poll(s) ` +
                `in ${Math.round(maxWaitMs / 1000)}s` +
                (stderrTail.length
                  ? `; wrangler stderr: ${stderrTail.slice(-3).join(" | ")}`
                  : ""),
            ),
          );
        }
      }, TAIL_CALIBRATION_INTERVAL_MS);
    });

  const waitForEvent = (predicate, timeoutMs) =>
    new Promise((resolve, reject) => {
      const startedAt = Date.now();
      const timer = setInterval(() => {
        const match = events.find(predicate);
        if (match) {
          clearInterval(timer);
          resolve(match);
        } else if (Date.now() - startedAt > timeoutMs) {
          clearInterval(timer);
          reject(
            new Fatal(
              `0 matching tail events after ${Math.round(timeoutMs / 1000)}s — ` +
                `${events.length} event(s) seen, none matched:\n${describeSeenEvents(events)}` +
                (stderrTail.length
                  ? `\nwrangler stderr: ${stderrTail.slice(-3).join(" | ")}`
                  : "") +
                "\nthe cpuMs is never synthesized without a real tail event " +
                "(if the diagnostics above show the channel healthy but no " +
                "sign-in event, tail delivery dropped it — re-run once after " +
                "the /sign-in/email limiter window; the limiter is 10/min)",
            ),
          );
        }
      }, 250);
    });
  return { events, calibrate, waitForEvent, stop };
}

async function caseSignInCpu() {
  const email = process.env.HOLO_OPERATOR_EMAIL;
  const password = process.env.HOLO_OPERATOR_PASSWORD;
  // A sub-5-char value is a dispatch typo (e.g. `VAR=1`), never a credential.
  if (!email || !password || email.length < 5 || password.length < 5) {
    fail(
      "the production operator credential is HUMAN-HELD (the operator's password manager; gate step 19's source) — " +
        "supply it via HOLO_OPERATOR_EMAIL and HOLO_OPERATOR_PASSWORD env and re-run. " +
        "The credential is never printed, logged, or echoed by this script, and it is never invented here.",
    );
  }

  const tail = openTailSession();
  let signedIn = false;
  try {
    // Calibrate the channel FIRST so the websocket attach latency (up to
    // tens of seconds) never outlives the event we are about to create.
    const polls = await tail.calibrate(TAIL_ATTACH_TIMEOUT_MS);
    print(`tail-attach: calibrated (${polls} calibration poll(s))`);

    const sinceMs = Date.now();
    const res = await fetchManual("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ZONE },
      body: JSON.stringify({ email, password }),
    });
    const bodyText = await res.text();
    print("path: /api/auth/sign-in/email");
    print(`status: ${res.status}`);

    if (res.status !== 200) {
      fail(
        `the real operator sign-in answered HTTP ${res.status} (expected 200)` +
          (bodyText.trim().length > 0
            ? ` (body first line: ${bodyText.split("\n")[0].slice(0, 160)})`
            : ""),
      );
    }
    signedIn = true;
    print("sign-in: HTTP 200");

    const event = await tail.waitForEvent(
      (candidate) =>
        candidate?.event?.request?.method === "POST" &&
        String(candidate?.event?.request?.url ?? "").startsWith(
          `${ZONE}/api/auth/sign-in/email`,
        ) &&
        Number(candidate?.eventTimestamp ?? 0) >= sinceMs - 2000,
      TAIL_EVENT_TIMEOUT_MS,
    );

    const rawCpuTime = Number(event.cpuTime);
    if (!Number.isFinite(rawCpuTime) || rawCpuTime < 0) {
      fail(
        `the matching tail event carries no usable cpuTime field (raw: ${String(event.cpuTime)}) — refusing to print a synthesized cpuMs`,
      );
    }
    // Unit, settled empirically (cycle-2 live probe, .tmp/SHELL07-013/
    // cycle-2/tail-unit-probe.log): wrangler tail --format json reports
    // cpuTime — like wallTime — in MILLISECONDS. A cold /d/ render measured
    // cpuTime 408 within wallTime 784 and a 302 gate hit measured cpuTime 11
    // within wallTime 11; the operator sign-in measured cpuTime 170 within
    // wallTime 417. A microsecond reading would make those 0.4ms, 0.011ms,
    // and 0.17ms — physically impossible for a markdown render, a proxy
    // invocation, and a scrypt verify respectively.
    const cpuMs = rawCpuTime;
    const wallTimeMs = Number(event.wallTime);
    const exceptions = (event.exceptions ?? [])
      .map((exception) => String(exception?.message ?? exception))
      .filter(Boolean);
    print(
      "cpuTime-unit: milliseconds (empirically settled; see cycle-2 tail-unit-probe.log)",
    );
    print(`tail-cpuTime-raw: ${rawCpuTime}`);
    print(`cpuMs: ${cpuMs.toFixed(1)}`);
    if (Number.isFinite(wallTimeMs) && wallTimeMs > 0) {
      print(`tail-wallTime-ms: ${wallTimeMs}`);
    }
    if (exceptions.some((message) => /1102|exceeded/i.test(message))) {
      fail(
        `the deployed sign-in exceeded its CPU limit at the real edge (${exceptions.join("; ")}) — the plan does NOT accommodate scrypt sign-in`,
      );
    }
    // The request returned HTTP 200 on the real edge with no CPU-limit
    // exception in its tail event: the hosting plan accommodated the measured
    // scrypt cost (observed fact — Workers Free would have answered 1102).
    print(
      `plan: accommodated${cpuMs > 10 ? " (cpuMs above the Free 10ms cap — hosted on a plan with real headroom)" : ""}`,
    );
    print("sign-in-cpu: PASS");
    jsonEvidence({
      case: "sign-in-cpu",
      status: 200,
      cpuMs,
      tailCpuTimeRaw: rawCpuTime,
      tailCpuTimeUnit: "milliseconds",
      tailWallTimeMs: Number.isFinite(wallTimeMs) ? wallTimeMs : null,
      tailEventOutcome: event.outcome ?? null,
    });
  } finally {
    tail.stop();
    if (!signedIn) {
      // Give the socket teardown a beat so the child's exit never truncates
      // the failure output.
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const CASE_RUNNERS = {
  "operator-redirect": caseOperatorRedirect,
  "public-contract": casePublicContract,
  "hostile-freeze": caseHostileFreeze,
  "signup-closed": caseSignupClosed,
  "sign-in-cpu": caseSignInCpu,
};

async function main() {
  const argv = process.argv.filter((token) => token !== "--");
  const caseArgIndex = argv.indexOf("--case");
  const caseName = caseArgIndex >= 0 ? argv[caseArgIndex + 1] : null;
  if (
    !caseName ||
    !CASES.includes(caseName) ||
    argv[caseArgIndex + 2] !== undefined
  ) {
    die(`usage: verify-auth-deployed.mjs --case <${CASES.join("|")}>`);
  }
  print(`zone: ${ZONE} (literal — no override exists)`);
  try {
    await CASE_RUNNERS[caseName]();
  } catch (error) {
    if (error instanceof Fatal) {
      console.error(`FAIL: ${error.message}`);
    } else {
      console.error(`FAIL: ${error?.stack ?? String(error)}`);
    }
    process.exit(1);
  }
}

main();
