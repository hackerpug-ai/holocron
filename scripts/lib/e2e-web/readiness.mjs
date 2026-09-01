/**
 * WEB-009 readiness probes for the e2e-web harness.
 *
 * Every probe is a real network request against the real service. Readiness
 * semantics are deliberate:
 *   - The Hono origin is ready only when GET /health answers 200 AND the
 *     serving process reports db.ready === true. A reachable-but-degraded
 *     origin (Postgres down) is NOT ready — /health stays up precisely so this
 *     distinction is observable.
 *   - The built vinext Worker is ready only when the listener on its port is a
 *     wrangler-local workerd (process identity) AND the port answers HTTP.
 * A successful TCP connect alone is never treated as proof of anything.
 */

import { chainIsWranglerWorkerd, listenerPids } from "./procs.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson(url, timeoutMs) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { accept: "application/json" },
  });
  const body = await response.text();
  let json = null;
  try {
    json = JSON.parse(body);
  } catch {
    json = null;
  }
  return { status: response.status, body, json };
}

/**
 * Probe the Hono origin /health endpoint once.
 * Returns {ready, status, dbReady, detail} — never throws.
 */
export async function probeOriginHealth(originUrl, timeoutMs = 5000) {
  try {
    const { status, body, json } = await fetchJson(`${originUrl}/health`, timeoutMs);
    const dbReady = json?.db?.ready === true;
    return {
      ready: status === 200 && dbReady,
      status,
      dbReady,
      detail: json
        ? `HTTP ${status}; db.ready=${json?.db?.ready}${json?.db?.error ? ` (${json.db.error})` : ""}`
        : `HTTP ${status}; body was not JSON (${body.slice(0, 120)})`,
    };
  } catch (error) {
    const cause = error?.cause?.message ? ` (cause: ${error.cause.message})` : "";
    return { ready: false, status: null, dbReady: false, detail: `${error.message}${cause}` };
  }
}

/**
 * Poll the Hono origin until /health reports a serving, database-ready
 * process, or the deadline passes. Returns the last probe result.
 */
export async function waitForOrigin(originUrl, { deadlineMs = 90_000, intervalMs = 1000 } = {}) {
  const deadline = Date.now() + deadlineMs;
  let last = await probeOriginHealth(originUrl);
  while (!last.ready && Date.now() < deadline) {
    await sleep(intervalMs);
    last = await probeOriginHealth(originUrl);
  }
  return last;
}

/**
 * Probe the Worker port once: HTTP answer + wrangler-local workerd identity.
 * Returns {ready, httpOk, identityOk, status, detail}.
 */
export async function probeWorker(baseUrl, timeoutMs = 10_000) {
  const port = Number.parseInt(new URL(baseUrl).port, 10);
  const pids = listenerPids(port);
  const identity = chainIsWranglerWorkerd(pids);
  let httpOk = false;
  let status = null;
  let httpDetail = "no HTTP answer";
  try {
    const response = await fetch(baseUrl, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    status = response.status;
    httpOk = true;
    httpDetail = `HTTP ${status}`;
  } catch (error) {
    const cause = error?.cause?.message ? ` (cause: ${error.cause.message})` : "";
    httpDetail = `${error.message}${cause}`;
  }
  return {
    ready: identity.ok && httpOk,
    httpOk,
    identityOk: identity.ok,
    status,
    detail: `listener: ${
      identity.observed.length ? identity.observed.join(" | ") : "none"
    }; http: ${httpDetail}`,
  };
}

/**
 * Poll the Worker port until the real wrangler-local workerd answers HTTP, or
 * the deadline passes. Returns the last probe result.
 */
export async function waitForWorker(baseUrl, { deadlineMs = 120_000, intervalMs = 1000 } = {}) {
  const deadline = Date.now() + deadlineMs;
  let last = await probeWorker(baseUrl);
  while (!last.ready && Date.now() < deadline) {
    await sleep(intervalMs);
    last = await probeWorker(baseUrl);
  }
  return last;
}
