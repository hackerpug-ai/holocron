#!/usr/bin/env node

/**
 * WEB-007 — public cache & privacy boundary verifier (integration, real services).
 *
 * Proves, through the REAL local workerd (`wrangler dev --local` serving the
 * vinext build on 127.0.0.1:8788) and the REAL platform origin
 * (`bun packages/platform/src/index.ts` on 127.0.0.1:4111) against the seeded
 * non-production Postgres, that the public document route:
 *
 *   --case document-200
 *       GET /d/share-e2e-figures          -> HTTP 200 carrying EXACTLY
 *           Cache-Control: public, max-age=60, s-maxage=60
 *           Cloudflare-CDN-Cache-Control: max-age=60
 *       and a non-empty real HTML document body.
 *
 *   --case document-404
 *       GET /d/share-e2e-neverminted      -> real HTTP 404 (the origin-backed
 *       not-found branch) retaining the exact same cache-header pair and a
 *       non-empty body.
 *
 *   --case public-privacy
 *       An anonymous GET /d/share-e2e-figures carries NEITHER Set-Cookie NOR
 *       Vary — the response is identity-free and cache-partition-safe.
 *
 *   --case origin-502-and-public-matcher
 *       With the real origin DISCONNECTED (this script probes the origin port
 *       first and refuses to pass if anything answers), GET /d/share-e2e-figures
 *       -> HTTP 502 with Cache-Control: no-store, WITHOUT the public CDN cache
 *       policy, with a non-empty error body, WITHOUT any redirect (proving the
 *       positive-allowlist proxy matcher leaves /d/** outside protected-path
 *       handling), and a repeat fetch still 502 (a transient origin error never
 *       enters the public cache). Both 502s carry no x-holocron-cache claim:
 *       an outage never participates in caching, on any request (EDGE-001).
 *
 *   --case cache-state-observable (EDGE-001)
 *       GET /d/share-e2e-figures once on a cold cache -> HTTP 200 with exactly
 *       `x-holocron-cache: MISS`; a settled repeat (one ~1s retry for the
 *       event.waitUntil cache.put) -> HTTP 200 with exactly `x-holocron-cache:
 *       HIT`; the two bodies are byte-identical (same SHA-256 and byte length)
 *       and the hit derives HIT from the branch taken, never reads a claim out
 *       of storage — a stored MISS served verbatim, or a double-stamped joined
 *       value, both fail the exact-match assertion. The pinned cache-control
 *       pair and identity-free posture (zero set-cookie, zero vary) hold on
 *       both responses, and the figures body keeps its 10 <img tags.
 *
 * Stack contract (what this script does and refuses to do):
 *   - Worker: something must already own VERIFY_WORKER_URL
 *     (default http://127.0.0.1:8788) — the vinext build under
 *     `wrangler dev --local`. This script NEVER builds or boots the Worker and
 *     NEVER substitutes a static server; the process listening on the port is
 *     verified to be a workerd under wrangler for every case.
 *   - Origin: VERIFY_ORIGIN_URL (default http://127.0.0.1:4111) must be the
 *     real platform origin. Content cases (document-200, document-404,
 *     public-privacy) REQUIRE it up and healthy; the outage case
 *     (origin-502-and-public-matcher) REQUIRES it disconnected. A missing or
 *     wrong-state origin fails the case — it is never faked.
 *   - Every asserted value is read from a REAL response over TCP. No mocked
 *     Cache API, no stubbed headers, no static header fixtures.
 *
 * Exit codes: 0 = case passed, 1 = case failed, 2 = usage error.
 *
 * Usage: node packages/web/scripts/verify-public-cache.mjs --case <case>
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import net from "node:net";

const WORKER_URL = (
  process.env.VERIFY_WORKER_URL ?? "http://127.0.0.1:8788"
).replace(/\/+$/, "");
const ORIGIN_URL = (
  process.env.VERIFY_ORIGIN_URL ?? "http://127.0.0.1:4111"
).replace(/\/+$/, "");

const SEEDED_FIGURES = "share-e2e-figures";
const NEVER_MINTED = "share-e2e-neverminted";

const CASES = [
  "document-200",
  "document-404",
  "public-privacy",
  "origin-502-and-public-matcher",
  "cache-state-observable",
];

const PUBLIC_CACHE_CONTROL = "public, max-age=60, s-maxage=60";
const PUBLIC_CDN_CACHE_CONTROL = "max-age=60";
const FETCH_TIMEOUT_MS = 15_000;

/** The wire name proxy.ts stamps HIT/MISS onto (EDGE-001). */
const CACHE_STATE_HEADER = "x-holocron-cache";

/** Pinned sprint-01 gate step 24 composition for the figures document. */
const FIGURES_IMG_COUNT = 10;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

function countImg(html) {
  return (html.match(/<img/g) ?? []).length;
}

function print(line) {
  process.stdout.write(`${line}\n`);
}

function printError(line) {
  process.stderr.write(`${line}\n`);
}

/** Real HTTP over TCP. No mocks, no shortcuts. */
async function fetchReal(url) {
  return fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "user-agent": "verify-public-cache/1.0" },
  });
}

function describeFetchError(error) {
  const cause =
    error instanceof Error && error.cause instanceof Error
      ? error.cause.message
      : "";
  return cause ? `${error.message} (cause: ${cause})` : String(error);
}

/** True when something accepts TCP connections on the origin port. */
function originPortReachable() {
  return new Promise((resolve) => {
    const url = new URL(ORIGIN_URL);
    const socket = net.connect({
      host: url.hostname,
      port: Number(url.port || 80),
    });
    const settle = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.once("connect", () => settle(true));
    socket.once("error", () => settle(false));
    socket.setTimeout(3_000, () => settle(false));
  });
}

/**
 * Content cases require the REAL origin alive and serving the seeded article.
 * Returns null when healthy, or a failure string when not.
 */
async function requireOriginUp() {
  if (!(await originPortReachable())) {
    return `the real origin at ${ORIGIN_URL} is not listening — start it first: bun packages/platform/src/index.ts`;
  }
  try {
    const response = await fetchReal(`${ORIGIN_URL}/article/${SEEDED_FIGURES}`);
    const body = await response.text();
    print(
      `origin health: GET ${ORIGIN_URL}/article/${SEEDED_FIGURES} -> HTTP ${response.status}, ${body.length} bytes`,
    );
    if (response.status !== 200) {
      return `origin health check failed: HTTP ${response.status} for the seeded article`;
    }
    if (body.length === 0) {
      return "origin health check failed: seeded article body is empty";
    }
    return null;
  } catch (error) {
    return `origin health check failed: ${describeFetchError(error)}`;
  }
}

/** The outage case requires the origin genuinely disconnected. */
async function requireOriginDown() {
  const reachable = await originPortReachable();
  print(
    `origin probe: ${ORIGIN_URL} -> ${reachable ? "listening" : "connection refused"}`,
  );
  if (reachable) {
    return (
      "the real origin must be DISCONNECTED for this case (stop " +
      "`bun packages/platform/src/index.ts` first) — refusing to fake an outage"
    );
  }
  return null;
}

/** All PIDs with a socket in LISTEN state on `port` (macOS via lsof). */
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

/** {pid, ppid, command} for a PID, or null when it cannot be read. */
function procInfo(pid) {
  try {
    const out = execFileSync(
      "ps",
      ["-o", "pid=,ppid=,command=", "-p", String(pid)],
      { encoding: "utf8" },
    ).trim();
    const match = out.match(/^(\d+)\s+(\d+)\s+(.*)$/);
    if (!match) return null;
    return { pid: Number(match[1]), ppid: Number(match[2]), command: match[3] };
  } catch {
    return null;
  }
}

/**
 * Verify the process listening on the worker port is a workerd under a
 * wrangler process. Returns the observed chain, or throws when it is not.
 */
function verifyWranglerLocalWorkerd(workerUrl) {
  const port = Number(new URL(workerUrl).port || 80);
  const pids = listenerPids(port);
  if (pids.length === 0) {
    throw new Error(
      `no process is listening on port ${port} — start the real Worker first: ` +
        `pnpm --filter @holocron/web dev:worker`,
    );
  }
  for (const pid of pids) {
    const chain = [];
    let cursor = procInfo(pid);
    let sawWorkerd = false;
    let sawWrangler = false;
    for (let depth = 0; cursor && depth < 16; depth += 1) {
      chain.push(cursor);
      if (/workerd/.test(cursor.command)) sawWorkerd = true;
      if (/wrangler/.test(cursor.command)) sawWrangler = true;
      if (cursor.ppid <= 1) break;
      cursor = procInfo(cursor.ppid);
    }
    if (sawWorkerd && sawWrangler) {
      return chain.map((info) => `pid ${info.pid}: ${info.command}`);
    }
  }
  const observed = pids
    .map((pid) => procInfo(pid)?.command ?? `pid ${pid} (unreadable)`)
    .join("; ");
  throw new Error(
    `the process listening on port ${port} is not a wrangler-local workerd ` +
      `(observed: ${observed}). A static server or any substitute fails this verification.`,
  );
}

/** Dump every response header so evidence shows the real wire values. */
function printHeaders(label, headers) {
  print(`${label} headers:`);
  for (const [key, value] of headers) {
    print(`  ${key}: ${value}`);
  }
}

/** Header value exactly as sent, or "(absent)". */
function headerValue(headers, name) {
  const value = headers.get(name);
  return value === null ? "(absent)" : value;
}

function checkFail(failures, name, expected, actual) {
  failures.push(`${name}: expected ${expected}, got ${actual}`);
}

/**
 * Assert the exact public cache-header pair on a 200/404 document response.
 */
function checkPublicCachePair(failures, headers, label) {
  const cacheControl = headers.get("cache-control");
  const cdnCacheControl = headers.get("cloudflare-cdn-cache-control");

  if (cacheControl === PUBLIC_CACHE_CONTROL) {
    print(`  ok ${label} cache-control: ${cacheControl}`);
  } else {
    checkFail(
      failures,
      `${label} cache-control`,
      JSON.stringify(PUBLIC_CACHE_CONTROL),
      JSON.stringify(headerValue(headers, "cache-control")),
    );
  }
  if (cacheControl !== null) {
    if (/no-store/i.test(cacheControl)) {
      failures.push(
        `${label} cache-control must not be no-store on a public document response`,
      );
    }
    if (/private/i.test(cacheControl)) {
      failures.push(
        `${label} cache-control must not be private on a public document response`,
      );
    }
  }
  if (cdnCacheControl === PUBLIC_CDN_CACHE_CONTROL) {
    print(`  ok ${label} cloudflare-cdn-cache-control: ${cdnCacheControl}`);
  } else {
    checkFail(
      failures,
      `${label} cloudflare-cdn-cache-control`,
      JSON.stringify(PUBLIC_CDN_CACHE_CONTROL),
      JSON.stringify(headerValue(headers, "cloudflare-cdn-cache-control")),
    );
  }
}

/**
 * Run one case. Returns true when every observation matches the scenario
 * contract, false otherwise (failures printed with the reason).
 */
async function runCase(name) {
  print(`case: ${name}`);
  print(`worker: ${WORKER_URL}`);
  print(`origin: ${ORIGIN_URL}`);

  const failures = [];

  // The Worker under test must be a real wrangler-local workerd in every case.
  try {
    const workerChain = verifyWranglerLocalWorkerd(WORKER_URL);
    print("worker identity: wrangler-local workerd");
    for (const entry of workerChain) print(`  ${entry}`);
  } catch (error) {
    printError(
      `FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return false;
  }

  try {
    if (name === "document-200" || name === "public-privacy") {
      const originFailure = await requireOriginUp();
      if (originFailure) {
        printError(`FAIL ${name}: ${originFailure}`);
        return false;
      }

      const target = `${WORKER_URL}/d/${SEEDED_FIGURES}`;
      print(`GET ${target}`);
      const response = await fetchReal(target);
      print(`HTTP ${response.status}`);
      printHeaders("response", response.headers);
      const body = await response.text();
      print(`body: ${body.length} bytes`);

      if (response.status !== 200) {
        checkFail(failures, "status", "200", String(response.status));
      }
      checkPublicCachePair(failures, response.headers, "document-200");
      if (body.length === 0) {
        failures.push("seeded document body is empty");
      } else if (!/<html[\s>]/i.test(body)) {
        failures.push("response body is not a rendered HTML document");
      }

      if (name === "public-privacy") {
        const setCookie = response.headers.get("set-cookie");
        const vary = response.headers.get("vary");
        if (setCookie === null) {
          print("  ok set-cookie: absent");
        } else {
          checkFail(
            failures,
            "set-cookie",
            "absent",
            JSON.stringify(setCookie),
          );
        }
        if (vary === null) {
          print("  ok vary: absent");
        } else {
          checkFail(failures, "vary", "absent", JSON.stringify(vary));
        }
      }
    } else if (name === "document-404") {
      const originFailure = await requireOriginUp();
      if (originFailure) {
        printError(`FAIL ${name}: ${originFailure}`);
        return false;
      }

      const target = `${WORKER_URL}/d/${NEVER_MINTED}`;
      print(`GET ${target}`);
      const response = await fetchReal(target);
      print(`HTTP ${response.status}`);
      printHeaders("response", response.headers);
      const body = await response.text();
      print(`body: ${body.length} bytes`);

      if (response.status === 200) {
        failures.push(
          "the invalid token was rendered as a document (HTTP 200) — the real not-found branch never ran",
        );
      } else if (response.status !== 404) {
        checkFail(failures, "status", "404", String(response.status));
      } else {
        print("  ok status: 404");
      }
      checkPublicCachePair(failures, response.headers, "document-404");
      if (body.length === 0) {
        failures.push("404 body is empty");
      }
    } else if (name === "origin-502-and-public-matcher") {
      const originFailure = await requireOriginDown();
      if (originFailure) {
        printError(`FAIL ${name}: ${originFailure}`);
        return false;
      }

      const target = `${WORKER_URL}/d/${SEEDED_FIGURES}`;
      print(`GET ${target} (origin disconnected)`);
      const response = await fetchReal(target);
      print(`HTTP ${response.status}`);
      printHeaders("response", response.headers);
      const body = await response.text();
      print(`body: ${body.length} bytes`);

      if (response.status !== 502) {
        checkFail(failures, "status", "502", String(response.status));
      } else {
        print("  ok status: 502");
      }

      const cacheControl = response.headers.get("cache-control");
      if (cacheControl === "no-store") {
        print("  ok cache-control: no-store");
      } else {
        checkFail(
          failures,
          "cache-control",
          JSON.stringify("no-store"),
          JSON.stringify(headerValue(response.headers, "cache-control")),
        );
      }
      const cdnCacheControl = response.headers.get(
        "cloudflare-cdn-cache-control",
      );
      if (cdnCacheControl !== null) {
        failures.push(
          `origin error must not carry the public CDN cache policy, got cloudflare-cdn-cache-control: ${JSON.stringify(cdnCacheControl)}`,
        );
      } else {
        print("  ok cloudflare-cdn-cache-control: absent");
      }
      // A transient failure never participates in caching, so it must carry no
      // cache-state claim — absence is the signal, never to be confused with
      // MISS (EDGE-001).
      const outageCacheState = response.headers.get(CACHE_STATE_HEADER);
      if (outageCacheState !== null) {
        failures.push(
          `origin error must not carry a cache-state claim, got ${CACHE_STATE_HEADER}: ${JSON.stringify(outageCacheState)}`,
        );
      } else {
        print("  ok x-holocron-cache: absent");
      }
      // The request must have reached the page pipeline (which reports the
      // origin outage), not been intercepted by protected-path handling.
      const location = response.headers.get("location");
      if (location !== null) {
        failures.push(
          `public path returned a Location header (${JSON.stringify(location)}) — protected-path handling captured /d/**`,
        );
      } else {
        print(
          "  ok public-path-matcher: excluded (no redirect; the request reached the page pipeline)",
        );
      }
      if (body.length === 0) {
        failures.push("origin-error body is empty");
      }

      // A transient origin error must never enter the public cache: a second
      // fetch during the outage must still reach the (down) origin path and
      // fail again rather than replaying a cached 200/404.
      print("repeat fetch (cached-error probe):");
      const second = await fetchReal(target);
      const secondBody = await second.text();
      print(`  HTTP ${second.status}, ${secondBody.length} bytes`);
      if (second.status === 200 || second.status === 404) {
        failures.push(
          `cached-error: a repeat fetch during the origin outage returned HTTP ${second.status} — a successful response entered the public cache and masked the outage`,
        );
      } else {
        print(
          "  ok no cached-error: the outage response was not served from cache",
        );
      }
      // The repeat 502 must also carry no cache-state claim (EDGE-001): an
      // outage never participates in caching, on any request.
      if (second.headers.get(CACHE_STATE_HEADER) !== null) {
        failures.push(
          `cached-error repeat fetch carried a cache-state claim (${CACHE_STATE_HEADER}) — the outage response must never participate in caching`,
        );
      } else {
        print("  ok no cache-state claim on the repeat 502");
      }
    } else if (name === "cache-state-observable") {
      const originFailure = await requireOriginUp();
      if (originFailure) {
        printError(`FAIL ${name}: ${originFailure}`);
        return false;
      }

      const target = `${WORKER_URL}/d/${SEEDED_FIGURES}`;

      // Fill: the first GET since boot (persisted cache cleared) must render
      // and answer MISS — a cold cache observable on the wire.
      print(`GET ${target} (fill, expect x-holocron-cache: MISS)`);
      const first = await fetchReal(target);
      print(`HTTP ${first.status}`);
      printHeaders("fill response", first.headers);
      const firstBody = await first.text();
      print(
        `body: ${firstBody.length} bytes; <img count: ${countImg(firstBody)}`,
      );

      if (first.status !== 200) {
        checkFail(failures, "fill status", "200", String(first.status));
      }
      checkPublicCachePair(failures, first.headers, "fill");
      const firstCacheState = first.headers.get(CACHE_STATE_HEADER);
      if (firstCacheState === "MISS") {
        print("  ok x-holocron-cache: MISS");
      } else {
        checkFail(
          failures,
          "fill x-holocron-cache",
          JSON.stringify("MISS"),
          JSON.stringify(headerValue(first.headers, CACHE_STATE_HEADER)),
        );
      }
      if (firstBody.length === 0) {
        failures.push("fill body is empty");
      }
      const firstImg = countImg(firstBody);
      if (firstImg !== FIGURES_IMG_COUNT) {
        checkFail(
          failures,
          "fill <img count",
          String(FIGURES_IMG_COUNT),
          String(firstImg),
        );
      }
      if (first.headers.get("set-cookie") !== null) {
        failures.push("fill carries a set-cookie header");
      }
      if (first.headers.get("vary") !== null) {
        failures.push("fill carries a vary header");
      }
      const firstSha = sha256(firstBody);

      // waitUntil settle: cache.put runs inside event.waitUntil, so a request
      // issued immediately after a MISS can still read MISS. Sleep, re-fetch,
      // and allow exactly one more retry before failing on a persistent MISS.
      let hit = null;
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        await sleep(1000);
        print(
          `GET ${target} (hit attempt ${attempt}, expect x-holocron-cache: HIT)`,
        );
        hit = await fetchReal(target);
        const state = hit.headers.get(CACHE_STATE_HEADER);
        print(`  x-holocron-cache: ${state === null ? "(absent)" : state}`);
        if (state === "HIT") break;
      }

      print(`HTTP ${hit.status}`);
      printHeaders("hit response", hit.headers);
      const hitBody = await hit.text();
      print(`body: ${hitBody.length} bytes; <img count: ${countImg(hitBody)}`);

      if (hit.status !== 200) {
        checkFail(failures, "hit status", "200", String(hit.status));
      }
      checkPublicCachePair(failures, hit.headers, "hit");
      const hitCacheState = hit.headers.get(CACHE_STATE_HEADER);
      if (hitCacheState === "HIT") {
        print("  ok x-holocron-cache: HIT");
      } else {
        checkFail(
          failures,
          "hit x-holocron-cache",
          JSON.stringify("HIT"),
          JSON.stringify(headerValue(hit.headers, CACHE_STATE_HEADER)),
        );
      }
      // The stored entry carries no cache-state claim: the hit rebuild derives
      // HIT from the branch taken. A stored MISS served verbatim would read
      // MISS here; a double-stamped value would read as a joined string — both
      // fail the exact-match assertion above.
      if (hitBody.length === 0) {
        failures.push("hit body is empty");
      }
      const hitImg = countImg(hitBody);
      if (hitImg !== FIGURES_IMG_COUNT) {
        checkFail(
          failures,
          "hit <img count",
          String(FIGURES_IMG_COUNT),
          String(hitImg),
        );
      }
      const hitSha = sha256(hitBody);
      if (hitSha !== firstSha) {
        checkFail(failures, "body SHA-256 (hit vs fill)", firstSha, hitSha);
      } else {
        print("  ok body SHA-256: identical between fill and hit");
      }
      if (hitBody.length !== firstBody.length) {
        checkFail(
          failures,
          "body byte length (hit vs fill)",
          String(firstBody.length),
          String(hitBody.length),
        );
      } else {
        print(`  ok body byte length: ${hitBody.length} (identical)`);
      }
      if (hit.headers.get("set-cookie") !== null) {
        failures.push("hit carries a set-cookie header");
      }
      if (hit.headers.get("vary") !== null) {
        failures.push("hit carries a vary header");
      }
    } else {
      printError(`FAIL ${name}: unknown case`);
      return false;
    }
  } catch (error) {
    printError(
      `FAIL ${name}: request to the real stack failed — ${describeFetchError(error)}`,
    );
    return false;
  }

  if (failures.length > 0) {
    printError(`FAIL ${name}:`);
    for (const failure of failures) printError(`  - ${failure}`);
    return false;
  }
  print(`PASS ${name}`);
  return true;
}

function main() {
  const argv = process.argv.filter((token) => token !== "--");
  const flagIndex = argv.indexOf("--case");
  const name = flagIndex !== -1 ? argv[flagIndex + 1] : undefined;
  if (!name || !CASES.includes(name) || argv[flagIndex + 2] !== undefined) {
    printError(
      `Usage: node packages/web/scripts/verify-public-cache.mjs --case <${CASES.join("|")}>`,
    );
    process.exit(2);
  }
  runCase(name).then((passed) => {
    process.exit(passed ? 0 : 1);
  });
}

main();
