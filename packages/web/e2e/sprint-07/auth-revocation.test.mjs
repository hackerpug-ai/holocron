// SHELL07-013 red-hat CHG-002 — the AC-5 revocation oracle lane.
//
// Tier-1 integration over REAL services, all four legs as real HTTP against
// the REAL mounted route modules:
//  - wrangler's local platform (getPlatformProxy → workerd + real sqlite D1)
//    with SHELL07-001's BetterAuth migrations applied;
//  - a loopback Bun.serve adapter dispatching by pathname to the REAL
//    app/api/auth/[...all] and app/api/trpc/[trpc] route modules (the bff-003
//    lane's dispatch shape, minus its Postgres device stack — every assertion
//    here resolves against D1 or rejects before any device hop);
//  - every session is minted through the real mounted /api/auth sign-up +
//    sign-in endpoints; no cookie injection, no mocks, no skipped legs.
//
// Each leg's negative power (what its failure would mean):
//  1. Revocation — replay of a captured session_token after a real sign-out
//     must answer 200/null. Fails if BetterAuth ever stops deleting the D1
//     session row on sign-out (the replay would return the live session).
//     The replay carries ONLY the session_token cookie — never the
//     session_data cache cookie — so the answer comes from D1, not the
//     300s cookie cache (CAP-AUTH-04). A pre-sign-out replay of the same
//     token-only cookie calibrates the oracle: it must resolve the session
//     first, or the post-sign-out null would prove nothing.
//  2. Presence-only gate pin — a garbage-but-present session_token cookie
//     must cross the tRPC boundary as a clean 401 UNAUTHORIZED (real
//     verification refused it), never a 500 and never data. Fails if a
//     present cookie alone ever satisfies the gate (red-hat F-015).
//     DEVIATION (F-015 half): the /chats page route is not mounted in this
//     lane's adapter — it is a Next RSC page, and the bff lane precedent
//     (bff-002/bff-003) mounts API route modules only. The load-bearing
//     server assertion is the tRPC 401 above; the shell's 200-with-garbage
//     UX half stays covered by the Playwright lanes (auth-gate.spec.ts).
//  3. Wrong password — a rejected credential must answer non-200 and mint
//     ZERO Set-Cookie headers naming better-auth. Fails if any rejected
//     sign-in ever hands the client session material.
//  4. Rate limit — 11 real sign-ins inside the 60s window against the same
//     account: the first 10 answer 200, the 11th answers 429. The limiter
//     is D1-counted (auth.ts: storage "database", customRules
//     "/sign-in/email" 10 per 60s). BetterAuth keys the bucket by client
//     IP + path (not email — @better-auth/core/dist/utils/ip.mjs
//     createRateLimitKey), so this leg's requests carry a dedicated
//     x-forwarded-for client IP (203.0.113.77, TEST-NET-3): a fresh bucket
//     with zero cross-leg pollution, and the limiter's storage is never
//     hand-reset. Fails if the limiter stops counting in D1 (the 11th
//     would answer 200 like the first ten).

import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { getPlatformProxy } from "wrangler";

const OPERATOR_EMAIL = "auth-revocation-op@holocron.local";
const OPERATOR_PASSWORD = "auth-revocation-operator-password-2b7e";
const FLOOD_EMAIL = "auth-revocation-flood@holocron.local";
const FLOOD_PASSWORD = "auth-revocation-flood-password-51c9";
// The dedicated limiter client for leg 4 (TEST-NET-3, never a real host).
const FLOOD_CLIENT_IP = "203.0.113.77";
// Run-scoped lane vars — the .dev.vars equivalent (bff-002/bff-003
// convention): test fixtures, never product secrets.
const LANE_VARS = {
  BETTER_AUTH_SECRET: "auth-revocation-lane-secret-not-a-product-secret",
  BETTER_AUTH_URL: "https://docs.holocrnlib.com",
  AUTH_ALLOW_BOOTSTRAP: "1",
};

const webRoot = path.resolve(import.meta.dir, "..", "..");
const trustedOrigin = LANE_VARS.BETTER_AUTH_URL;

let persistDir;
let proxy;
let laneServer;
let laneBaseUrl;
let sessionTokenCookieName;
let sessionTokenCookieHeader;

// ── small helpers ────────────────────────────────────────────────────────

async function applyD1Migrations(d1) {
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
    await d1.prepare(statement).run();
  }
  const users = await d1.prepare('select count(*) as c from "user"').first();
  if (!users || users.c !== 0) {
    throw new Error("D1 migrations did not yield an empty identity store");
  }
}

function jsonPost(pathname, body, cookieHeader, extraHeaders = {}) {
  const headers = {
    "content-type": "application/json",
    origin: trustedOrigin,
    ...extraHeaders,
  };
  if (cookieHeader) headers.cookie = cookieHeader;
  return fetch(`${laneBaseUrl}${pathname}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

/** Pulls the session_token pair (name + value) out of a Set-Cookie harvest. */
function sessionTokenFrom(setCookieHeaders) {
  for (const header of setCookieHeaders) {
    const pair = header.slice(0, header.indexOf(";"));
    const separator = pair.indexOf("=");
    const name = pair.slice(0, separator);
    // A https baseURL makes better-auth mint __Secure-prefixed names.
    if (name.endsWith("better-auth.session_token")) {
      sessionTokenCookieName = name;
      return pair;
    }
  }
  throw new Error(
    `sign-in minted no session cookie; got: ${JSON.stringify(setCookieHeaders)}`,
  );
}

async function signUp(pathname, email, password, name, extraHeaders = {}) {
  const response = await jsonPost(
    pathname,
    { email, password, name },
    null,
    extraHeaders,
  );
  if (!response.ok) {
    throw new Error(
      `real sign-up failed: ${response.status} ${await response.text().catch(() => "")}`,
    );
  }
  return response;
}

// ── lane boot ────────────────────────────────────────────────────────────

beforeAll(async () => {
  persistDir = mkdtempSync(path.join(tmpdir(), "authrev-d1-"));
  proxy = await getPlatformProxy({
    configPath: path.join(webRoot, "wrangler.jsonc"),
    persist: { path: path.join(persistDir, "state") },
  });
  // Run-scoped vars onto the proxy env — lib/auth.ts reads them per-call
  // through cloudflare:workers.
  Object.assign(proxy.env, LANE_VARS);
  await applyD1Migrations(proxy.env.DB);

  Bun.plugin({
    name: "authrev-workerd-platform",
    setup(build) {
      // The real bindings object — product modules read the workerd-backed D1.
      build.module("cloudflare:workers", () => ({
        exports: { env: proxy.env },
        loader: "object",
      }));
      build.module("server-only", () => ({ exports: {}, loader: "object" }));
    },
  });

  // The REAL mounted route handlers over a real loopback HTTP server
  // (bff-003's dispatch shape; API routes only — see header deviation note).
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
}, 120_000);

afterAll(async () => {
  if (laneServer) laneServer.stop(true);
  if (proxy) await proxy.dispose();
  if (persistDir) rmSync(persistDir, { recursive: true, force: true });
});

// ── Leg 1 [PRIMARY — the AC-5 revocation oracle] ──────────────────────────

test("AC-5/sign-out revokes the session: a replayed token answers 200/null", async () => {
  await signUp(
    "/api/auth/sign-up/email",
    OPERATOR_EMAIL,
    OPERATOR_PASSWORD,
    "Auth Revocation Operator",
  );
  const signIn = await jsonPost("/api/auth/sign-in/email", {
    email: OPERATOR_EMAIL,
    password: OPERATOR_PASSWORD,
  });
  expect(signIn.status).toBe(200);
  sessionTokenCookieHeader = sessionTokenFrom(signIn.headers.getSetCookie());
  console.log(
    `[auth-revocation] sign-in minted ${sessionTokenCookieName} for ${OPERATOR_EMAIL}`,
  );

  // Calibration: the token-only cookie (no session_data cache cookie) must
  // resolve the live session BEFORE sign-out — otherwise the post-sign-out
  // null below would prove nothing about revocation.
  const before = await fetch(`${laneBaseUrl}/api/auth/get-session`, {
    headers: { cookie: sessionTokenCookieHeader },
  });
  expect(before.status).toBe(200);
  const beforeBody = await before.json();
  expect(beforeBody).not.toBeNull();
  expect(beforeBody.user.email).toBe(OPERATOR_EMAIL);

  // The real sign-out, through the real mounted route.
  const signOut = await jsonPost(
    "/api/auth/sign-out",
    {},
    sessionTokenCookieHeader,
  );
  expect(signOut.status).toBe(200);

  // The oracle: replay the captured token — 200 with a null body.
  const replay = await fetch(`${laneBaseUrl}/api/auth/get-session`, {
    headers: { cookie: sessionTokenCookieHeader },
  });
  const replayText = await replay.text();
  expect(replay.status).toBe(200);
  expect(replayText.trim()).toBe("null");
  console.log(
    `[auth-revocation] post-sign-out replay: status=${replay.status} body=${replayText.trim()}`,
  );
});

// ── Leg 2 — presence-only gate pin (red-hat F-015) ────────────────────────

test("AC-5/a garbage-but-present session cookie crosses the tRPC boundary as a clean 401", async () => {
  const garbageCookie = `${sessionTokenCookieName}=garbage-not-a-real-token`;
  // Tampered under the name sign-in actually minted, so the real session
  // verification truly attempts and must refuse it.
  const response = await jsonPost(
    "/api/trpc/documents.list",
    {},
    garbageCookie,
  );
  const rawText = await response.text();

  expect(response.status).toBe(401);
  expect(response.status).not.toBe(500);
  const body = JSON.parse(rawText);
  expect(body.error?.data?.code).toBe("UNAUTHORIZED");
  expect(body.error?.data?.httpStatus).toBe(401);
  expect(body.result).toBeUndefined();
  expect(rawText).not.toContain('"documents"');
  console.log(
    `[auth-revocation] garbage-cookie tRPC boundary: status=${response.status} code=${body.error?.data?.code}`,
  );
});

// ── Leg 3 — a rejected credential mints nothing ───────────────────────────

test("AC-5/wrong-password sign-in answers non-200 with zero better-auth cookies", async () => {
  const response = await jsonPost("/api/auth/sign-in/email", {
    email: OPERATOR_EMAIL,
    password: "definitely-not-the-operator-password",
  });

  expect(response.status).not.toBe(200);
  const minted = response.headers
    .getSetCookie()
    .filter((line) => line.includes("better-auth"));
  expect(minted.length).toBe(0);
  console.log(
    `[auth-revocation] wrong-password: status=${response.status} betterAuthCookies=${minted.length}`,
  );
});

// ── Leg 4 — the D1-counted sign-in limiter (10 per 60s) ───────────────────

test("AC-5/the 11th sign-in inside the window answers 429", async () => {
  const floodHeaders = { "x-forwarded-for": FLOOD_CLIENT_IP };
  await signUp(
    "/api/auth/sign-up/email",
    FLOOD_EMAIL,
    FLOOD_PASSWORD,
    "Auth Revocation Flood Probe",
    floodHeaders,
  );

  const statuses = [];
  for (let attempt = 1; attempt <= 11; attempt++) {
    const response = await jsonPost(
      "/api/auth/sign-in/email",
      { email: FLOOD_EMAIL, password: FLOOD_PASSWORD },
      null,
      floodHeaders,
    );
    statuses.push(response.status);
    if (response.status === 429) {
      const body = await response.text();
      expect(body).toContain("Too many requests");
    }
  }

  // The first 10 pass (real credentials, real 200s); the 11th is refused.
  expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200));
  expect(statuses[10]).toBe(429);
  console.log(
    `[auth-revocation] limiter: first10=${statuses.slice(0, 10).join(",")} 11th=${statuses[10]}`,
  );
});
