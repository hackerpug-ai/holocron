// AUTH12-001 — documents.share and documents.unshare refuse every
// cookie-less, forged, proxy-bypass, wrong-method, wrong-content-type,
// and same-browser-revoked caller at zero device cost. No product code.
// The world is the held sprint-12 stack. This file does not boot it.

import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const DOC19 = "00000000-0000-4000-8000-b00000000013";
const OPERATOR_EMAIL = "operator@holocron.local";
const OPERATOR_PASSWORD = "holocron-e2e-operator";
const TOKEN_RE =
  /^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHARE_URL_PREFIX = "https://docs.holocrnlib.com/d/";
const DATA_KEYS = new Set(["code", "httpStatus", "path"]);
const LEAKS = [
  "at Object.",
  "node_modules",
  ".mjs:",
  "stack",
  "invalid input syntax for type uuid",
  DOC19,
];
const PROCEDURES = ["documents.share", "documents.unshare"];

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const BASE = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);
const ORIGIN = (process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:14112").replace(
  /\/+$/,
  "",
);
const WIRE =
  process.env.E2E_ORIGIN_WIRE_LOG ??
  path.resolve(repoRoot, ".tmp/e2e-web/logs/origin-wire.jsonl");

let signInCount = 0;
let calibration = null;
const liveJars = [];

function evidenceDir() {
  return (
    process.env.AUTH12_001_EVIDENCE_DIR ??
    path.resolve(repoRoot, ".tmp/AUTH12-001/cycle-1/green")
  );
}

function writeEvidence(name, payload) {
  const dir = evidenceDir();
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, name), `${JSON.stringify(payload, null, 2)}\n`);
}

function noteLive(jar) {
  liveJars.push(jar);
}

function isMcpPath(value) {
  return (
    value === "/mcp" || value.startsWith("/mcp/") || value.startsWith("/mcp?")
  );
}

/** Reads the capture's JSONL. A missing file throws; it never counts as 0. */
function readMcpWireEntries(wirePath) {
  let text;
  try {
    text = readFileSync(wirePath, "utf8");
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? error.code
        : "ERR";
    throw new Error(
      `origin-wire.jsonl is absent or unreadable at ${wirePath} (${code})`,
    );
  }
  const entries = [];
  for (const line of text.split("\n")) {
    if (line.trim().length === 0) continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new Error(`origin-wire.jsonl has a non-JSON line at ${wirePath}`);
    }
    if (typeof parsed.path === "string" && isMcpPath(parsed.path)) {
      entries.push(parsed);
    }
  }
  return entries;
}

function mcpCount() {
  return readMcpWireEntries(WIRE).length;
}

function nonemptyLines(wirePath) {
  return readFileSync(wirePath, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0).length;
}

function cacheControlValues(response) {
  const values = [];
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === "cache-control") values.push(value);
  });
  return values;
}

function expectNoLeak(text) {
  for (const literal of LEAKS) {
    expect(text).not.toContain(literal);
  }
}

function refusalData(body) {
  const data = body?.error?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(
      `refusal envelope missing error.data: ${JSON.stringify(body).slice(0, 400)}`,
    );
  }
  return data;
}

function expectDataKeys(data) {
  const keys = Object.keys(data);
  expect(keys.length).toBeLessThanOrEqual(3);
  for (const key of keys) {
    expect(DATA_KEYS.has(key)).toBe(true);
  }
}

function expectRefusal(response, text, body, { status, code }) {
  expect(response.status).toBe(status);
  expect([200, 204, 302, 307, 403, 404, 500]).not.toContain(response.status);
  expect(text).not.toContain("No procedure found on path");
  expect(cacheControlValues(response)).toEqual(["private, no-store"]);
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.getSetCookie().length).toBe(0);
  const data = refusalData(body);
  expect(data.code).toBe(code);
  expect(data.httpStatus).toBe(status);
  expectDataKeys(data);
  expectNoLeak(text);
  if (typeof data.path === "string") {
    expect(PROCEDURES).toContain(data.path);
  }
  return data;
}

function refusalSnapshot(label, procedure, response, text, body) {
  const data = body?.error?.data ?? null;
  return {
    label,
    procedure,
    status: response.status,
    cacheControl: cacheControlValues(response),
    location: response.headers.get("location"),
    setCookieCount: response.headers.getSetCookie().length,
    dataKeys: data && typeof data === "object" ? Object.keys(data) : null,
    code: data?.code ?? null,
    httpStatus: data?.httpStatus ?? null,
    path: data?.path ?? null,
    body: text.length > 2000 ? text.slice(0, 2000) : text,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, init) {
  const deadline = Date.now() + 12_000;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, init);
      const text = await response.text();
      const lost =
        response.status === 500 && text.includes("Network connection lost");
      if (!lost) return { response, text };
      lastError = new Error(`Network connection lost from ${url}`);
    } catch (error) {
      lastError = error;
    }
    await sleep(1000);
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`request failed: ${url}`);
}

async function trpcCall(
  procedure,
  {
    method = "POST",
    cookie,
    contentType = "application/json",
    body,
    extraHeaders = {},
  } = {},
) {
  const headers = { ...extraHeaders };
  if (method !== "GET") headers["content-type"] = contentType;
  if (cookie) headers.cookie = cookie;
  const init = { method, headers, redirect: "manual" };
  if (method !== "GET" && body !== undefined) init.body = body;
  const { response, text } = await fetchWithRetry(
    `${BASE}/api/trpc/${procedure}`,
    init,
  );
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  return { response, text, body: parsed };
}

function authPost(pathname, body, cookie) {
  const headers = {
    "content-type": "application/json",
    origin: new URL(BASE).origin,
  };
  if (cookie) headers.cookie = cookie;
  return fetchWithRetry(`${BASE}${pathname}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body ?? {}),
    redirect: "manual",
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
      `sign-in minted no session cookie (${setCookieHeaders.length} Set-Cookie headers)`,
    );
  }
  return jar.join("; ");
}

function sessionTokenPairFrom(setCookieHeaders) {
  for (const header of setCookieHeaders) {
    const pair = header.slice(0, header.indexOf(";"));
    const separator = pair.indexOf("=");
    const name = pair.slice(0, separator);
    if (name.endsWith("better-auth.session_token")) {
      return { name, pair, header };
    }
  }
  throw new Error(
    `sign-in minted no session_token cookie (${setCookieHeaders.length} Set-Cookie headers)`,
  );
}

async function signInOperator() {
  if (signInCount >= 3) {
    throw new Error(`sign-in budget exceeded (${signInCount} > 3)`);
  }
  signInCount += 1;
  const { response, text } = await authPost("/api/auth/sign-in/email", {
    email: OPERATOR_EMAIL,
    password: OPERATOR_PASSWORD,
  });
  if (response.status === 429) {
    throw new Error(`sign-in rate limited: ${text.slice(0, 200)}`);
  }
  if (response.status !== 200) {
    throw new Error(
      `sign-in failed: HTTP ${response.status} ${text.slice(0, 200)}`,
    );
  }
  const setCookies = response.headers.getSetCookie();
  return {
    response,
    text,
    setCookies,
    jar: cookiesFrom(setCookies),
    session: sessionTokenPairFrom(setCookies),
  };
}

async function calibrationSession() {
  if (calibration) return calibration;
  calibration = await signInOperator();
  noteLive(calibration.jar);
  return calibration;
}

async function ensureUnshared(cookie) {
  const read = await trpcCall("documents.byId", {
    cookie,
    body: JSON.stringify({ id: DOC19 }),
  });
  expect(read.response.status).toBe(200);
  if (read.body?.result?.data?.isPublic === false) return;
  const undone = await trpcCall("documents.unshare", {
    cookie,
    body: JSON.stringify({ id: DOC19 }),
  });
  expect(undone.response.status).toBe(200);
  expect(undone.body?.result?.data?.isPublic).toBe(false);
}

async function calibrate(cookie) {
  // An already-public row returns its current token. share-e2e-revoked is
  // not an mcp- mint, so withdraw over the wire before the counted share.
  await ensureUnshared(cookie);
  const before = mcpCount();
  const call = await trpcCall("documents.share", {
    cookie,
    body: JSON.stringify({ id: DOC19 }),
  });
  const after = mcpCount();
  const delta = after - before;
  expect(call.response.status).toBe(200);
  expect(call.text).not.toContain("No procedure found on path");
  const data = call.body?.result?.data;
  expect(data?.isPublic).toBe(true);
  expect(typeof data?.shareUrl).toBe("string");
  expect(data.shareUrl.startsWith(SHARE_URL_PREFIX)).toBe(true);
  expect(delta).toBeGreaterThanOrEqual(1);
  return { ...call, before, after, delta, data };
}

async function waitForUrl(url) {
  const deadline = Date.now() + 180_000;
  let last = "no attempt";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(2000),
      });
      await response.arrayBuffer().catch(() => {});
      return;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      await sleep(1000);
    }
  }
  throw new Error(`${url} did not answer: ${last}`);
}

async function restoreDocument19() {
  let jar = liveJars.at(-1) ?? null;
  if (!jar) {
    const minted = await signInOperator();
    jar = minted.jar;
    noteLive(jar);
  }
  const read = await trpcCall("documents.byId", {
    cookie: jar,
    body: JSON.stringify({ id: DOC19 }),
  });
  if (read.body?.result?.data?.isPublic !== true) return;
  const undone = await trpcCall("documents.unshare", {
    cookie: jar,
    body: JSON.stringify({ id: DOC19 }),
  });
  if (
    undone.response.status !== 200 ||
    undone.body?.result?.data?.isPublic !== false
  ) {
    throw new Error(
      `failed to leave document 19 private: HTTP ${undone.response.status} ${undone.text.slice(0, 240)}`,
    );
  }
}

beforeAll(async () => {
  await waitForUrl(BASE);
  await waitForUrl(`${ORIGIN}/health`);
  if (!existsSync(WIRE)) {
    throw new Error(`origin-wire.jsonl is absent or unreadable at ${WIRE}`);
  }
  expect(WIRE.endsWith(".tmp/e2e-web/logs/origin-wire.jsonl")).toBe(true);
  readMcpWireEntries(WIRE);
  const probe = await trpcCall("documents.byId", {
    body: JSON.stringify({ id: DOC19 }),
  });
  if (
    probe.response.status === 404 ||
    probe.text.includes("No procedure found on path")
  ) {
    throw new Error(
      `unwired world: documents.byId answered ${probe.response.status}`,
    );
  }
  expect(probe.response.status).toBe(401);
}, 240_000);

afterAll(async () => {
  if (signInCount === 0 && liveJars.length === 0) return;
  await restoreDocument19();
}, 180_000);

test("AUTH12-001 AC-1 — a wrong method or a non-JSON content type is refused on both share and unshare at zero device cost", async () => {
  const session = await calibrationSession();
  const calibration = await calibrate(session.jar);
  const window = mcpCount();
  const probes = [];
  for (const procedure of PROCEDURES) {
    const got = await trpcCall(procedure, { method: "GET" });
    expectRefusal(got.response, got.text, got.body, {
      status: 405,
      code: "METHOD_NOT_SUPPORTED",
    });
    expect(got.body?.result).toBeUndefined();
    probes.push(
      refusalSnapshot("GET", procedure, got.response, got.text, got.body),
    );
  }
  const plainBody = JSON.stringify({ json: { id: DOC19 } });
  for (const procedure of PROCEDURES) {
    const posted = await trpcCall(procedure, {
      contentType: "text/plain",
      body: plainBody,
    });
    expectRefusal(posted.response, posted.text, posted.body, {
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
    probes.push(
      refusalSnapshot(
        "text/plain",
        procedure,
        posted.response,
        posted.text,
        posted.body,
      ),
    );
  }
  for (const procedure of PROCEDURES) {
    const posted = await trpcCall(procedure, {
      contentType: "application/x-www-form-urlencoded",
      body: "json=%7B%7D",
    });
    expectRefusal(posted.response, posted.text, posted.body, {
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
    probes.push(
      refusalSnapshot(
        "form",
        procedure,
        posted.response,
        posted.text,
        posted.body,
      ),
    );
  }
  const delta = mcpCount() - window;
  expect(delta).toBe(0);
  expect(probes.length).toBe(6);
  writeEvidence("ac1-method-and-media.json", {
    calibrationStatus: calibration.response.status,
    calibrationMcpDelta: calibration.delta,
    calibrationMcpBefore: calibration.before,
    calibrationMcpAfter: calibration.after,
    probes,
    mcpDelta: delta,
  });
}, 240_000);

test("AUTH12-001 AC-2 — absent, forged and proxy-bypass sessions each get a 401 on share and unshare with zero device requests", async () => {
  const session = await calibrationSession();
  const calibration = await calibrate(session.jar);
  const window = mcpCount();
  const jsonBody = JSON.stringify({ json: { id: DOC19 } });
  const forged = `${session.session.name}=forged.not-a-session`;
  const legs = [
    { label: "no-cookie", cookie: undefined, extraHeaders: {} },
    {
      label: "inner-render",
      cookie: undefined,
      extraHeaders: { "x-holocron-inner-render": "1" },
    },
    { label: "forged-token", cookie: forged, extraHeaders: {} },
  ];
  const probes = [];
  for (const leg of legs) {
    for (const procedure of PROCEDURES) {
      const posted = await trpcCall(procedure, {
        cookie: leg.cookie,
        extraHeaders: leg.extraHeaders,
        body: jsonBody,
      });
      expectRefusal(posted.response, posted.text, posted.body, {
        status: 401,
        code: "UNAUTHORIZED",
      });
      expect(posted.text).not.toContain("shareUrl");
      probes.push(
        refusalSnapshot(
          leg.label,
          procedure,
          posted.response,
          posted.text,
          posted.body,
        ),
      );
    }
  }
  const delta = mcpCount() - window;
  expect(delta).toBe(0);
  expect(probes.length).toBe(6);
  writeEvidence("ac2-session-refusals.json", {
    calibrationStatus: calibration.response.status,
    calibrationMcpDelta: calibration.delta,
    forgedCookieName: session.session.name,
    probes,
    mcpDelta: delta,
  });
}, 240_000);

test("AUTH12-001 AC-3 — the device-hop counter is calibrated against a known-good hop and fails closed on a missing wire log", async () => {
  expect(WIRE.endsWith(".tmp/e2e-web/logs/origin-wire.jsonl")).toBe(true);
  expect(existsSync(WIRE)).toBe(true);
  const session = await calibrationSession();
  const counts = { before: mcpCount() };
  const calibration = await calibrate(session.jar);
  counts.afterKnownGood = mcpCount();
  expect(nonemptyLines(WIRE)).toBeGreaterThanOrEqual(1);
  expect(calibration.data.shareToken).toMatch(TOKEN_RE);
  expect(calibration.data.isPublic).toBe(true);
  expect(calibration.data.shareUrl.startsWith(SHARE_URL_PREFIX)).toBe(true);
  const window = mcpCount();
  const refused = await trpcCall("documents.share", {
    body: JSON.stringify({ id: DOC19 }),
  });
  expectRefusal(refused.response, refused.text, refused.body, {
    status: 401,
    code: "UNAUTHORIZED",
  });
  counts.afterRefusal = mcpCount();
  expect(counts.afterRefusal - window).toBe(0);
  writeEvidence("ac3-counter-calibration.json", {
    wirePath: WIRE,
    lineCount: nonemptyLines(WIRE),
    counts,
    knownGoodMcpDelta: calibration.delta,
    refusalStatus: refused.response.status,
    refusalMcpDelta: counts.afterRefusal - window,
    isPublic: calibration.data.isPublic,
    shareToken: calibration.data.shareToken,
    shareUrl: calibration.data.shareUrl,
  });

  const missing = path.join(evidenceDir(), "missing-origin-wire.jsonl");
  expect(existsSync(missing)).toBe(false);
  const sizeBefore = statSync(WIRE).size;
  let thrown = null;
  try {
    const returned = readMcpWireEntries(missing);
    thrown = new Error(`reader returned ${returned.length} for a missing file`);
  } catch (error) {
    thrown = error;
  }
  const sizeAfter = statSync(WIRE).size;
  expect(thrown).toBeInstanceOf(Error);
  expect(thrown.message).toContain("origin-wire.jsonl");
  expect(thrown.message).toContain(missing);
  expect(sizeAfter).toBe(sizeBefore);
  writeEvidence("ac3-fail-closed.json", {
    message: thrown.message,
    wireBytesBefore: sizeBefore,
    wireBytesAfter: sizeAfter,
    bytesWrittenByLane: sizeAfter - sizeBefore,
  });
}, 240_000);

test("AUTH12-001 AC-4 — the session cookie attributes are pinned and a signed-out session replays share and unshare into a 401", async () => {
  const minted = await signInOperator();
  const header = minted.session.header;
  expect(minted.response.status).toBe(200);
  expect(minted.setCookies.length).toBeGreaterThan(0);
  expect(header).toContain("HttpOnly");
  expect(header).toContain("Path=/");
  expect(header).toContain("SameSite=Lax");
  expect(header).not.toContain("SameSite=None");
  expect(header).not.toContain("SameSite=Strict");
  expect(minted.session.name.startsWith("__Secure-")).toBe(false);
  const attributeTail = header.slice(header.indexOf(";"));
  writeEvidence("ac4-cookie-attributes.json", {
    signInStatus: minted.response.status,
    setCookieCount: minted.setCookies.length,
    sessionCookieName: minted.session.name,
    securePrefix: minted.session.name.startsWith("__Secure-"),
    attributeTail,
    httpOnly: header.includes("HttpOnly"),
    pathSlash: header.includes("Path=/"),
    sameSiteLax: header.includes("SameSite=Lax"),
  });

  // session_data is the 300s cookie cache. Replaying it would still
  // authorize a write after the D1 row is gone. The token alone is
  // the credential the store checks, so the same bytes are used for
  // the live share and the revoked replay.
  const token = minted.session.pair;
  const beforeShare = mcpCount();
  const shared = await trpcCall("documents.share", {
    cookie: token,
    body: JSON.stringify({ id: DOC19 }),
  });
  const shareDelta = mcpCount() - beforeShare;
  expect(shared.response.status).toBe(200);
  expect(shared.body?.result?.data?.isPublic).toBe(true);
  expect(shared.body.result.data.shareUrl.startsWith(SHARE_URL_PREFIX)).toBe(
    true,
  );
  expect(shareDelta).toBeGreaterThanOrEqual(1);

  const signOut = await authPost("/api/auth/sign-out", {}, token);
  expect(signOut.response.status).toBe(200);

  const beforeReplay = mcpCount();
  const replayShare = await trpcCall("documents.share", {
    cookie: token,
    body: JSON.stringify({ id: DOC19 }),
  });
  const replayUnshare = await trpcCall("documents.unshare", {
    cookie: token,
    body: JSON.stringify({ id: DOC19 }),
  });
  const replayDelta = mcpCount() - beforeReplay;
  expectRefusal(replayShare.response, replayShare.text, replayShare.body, {
    status: 401,
    code: "UNAUTHORIZED",
  });
  expectRefusal(
    replayUnshare.response,
    replayUnshare.text,
    replayUnshare.body,
    { status: 401, code: "UNAUTHORIZED" },
  );
  expect(replayDelta).toBe(0);
  expect(replayShare.text).not.toContain("No procedure found on path");
  expect(replayUnshare.text).not.toContain("No procedure found on path");
  writeEvidence("ac4-revoked-replay.json", {
    preSignOutStatus: shared.response.status,
    preSignOutMcpDelta: shareDelta,
    preSignOutIsPublic: shared.body.result.data.isPublic,
    preSignOutShareUrl: shared.body.result.data.shareUrl,
    signOutStatus: signOut.response.status,
    replayShareStatus: replayShare.response.status,
    replayUnshareStatus: replayUnshare.response.status,
    replayShareCode: replayShare.body?.error?.data?.code ?? null,
    replayUnshareCode: replayUnshare.body?.error?.data?.code ?? null,
    replayShareCacheControl: cacheControlValues(replayShare.response),
    replayUnshareCacheControl: cacheControlValues(replayUnshare.response),
    replayMcpDelta: replayDelta,
  });

  const restored = await signInOperator();
  noteLive(restored.jar);
  const unshared = await trpcCall("documents.unshare", {
    cookie: restored.jar,
    body: JSON.stringify({ id: DOC19 }),
  });
  expect(unshared.response.status).toBe(200);
  expect(unshared.body?.result?.data?.isPublic).toBe(false);
  const readBack = await trpcCall("documents.byId", {
    cookie: restored.jar,
    body: JSON.stringify({ id: DOC19 }),
  });
  expect(readBack.response.status).toBe(200);
  expect(readBack.body?.result?.data?.isPublic).toBe(false);
  expect(signInCount).toBeLessThanOrEqual(3);
  writeEvidence("ac4-world-restored.json", {
    unshareStatus: unshared.response.status,
    unshareIsPublic: unshared.body.result.data.isPublic,
    byIdStatus: readBack.response.status,
    byIdIsPublic: readBack.body.result.data.isPublic,
    signInCount,
  });
}, 240_000);
