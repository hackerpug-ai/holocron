// SHELL07-006 — tRPC foundation lane (bff-002): the protected context.
//
// Tier-1 integration over REAL services, in-process under bun, no HTTP mount:
//  - wrangler's local platform (getPlatformProxy → workerd + real sqlite D1)
//    supplies the same DB binding wrangler.jsonc declares, with SHELL07-001's
//    BetterAuth migrations applied;
//  - the account is created through BetterAuth's real signUpEmail API and the
//    session cookie is minted through its real signInEmail API;
//  - createContext is driven with real Request objects.
//
// `cloudflare:workers` (workerd virtual module) and `server-only` (server
// bundle condition) do not exist under bun's default resolution, so the
// harness below registers bun plugins that stand in for the bundler: the env
// object handed to `cloudflare:workers` importers IS the platform proxy's
// bindings — the product code reads the real workerd-backed D1, unshimmed.

import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { getPlatformProxy } from "wrangler";
import { z } from "zod";

const OPERATOR_EMAIL = "bff-002-op@holocron.local";
const OPERATOR_PASSWORD = "bff-002-operator-password-9f3a";
const OPERATOR_NAME = "BFF-002 Operator";
// Run-scoped lane vars — the .dev.vars equivalent for wrangler dev (SHELL07-005
// provisions the dev file; this lane injects its own ephemeral values). Test
// fixtures, not product secrets.
const LANE_VARS = {
  BETTER_AUTH_SECRET: "bff-002-lane-secret-not-a-product-secret",
  BETTER_AUTH_URL: "https://docs.holocrnlib.com",
  AUTH_ALLOW_BOOTSTRAP: "1",
};
const webRoot = path.resolve(import.meta.dir, "..", "..");

let persistDir;
let proxy;
let trpcModule;
let contextModule;
let sessionCookieHeader;
let sessionTokenCookieName;
let probeRouter;
let probeResolverRuns = 0;

async function applyD1Migrations(d1) {
  const migrationSql = await readFile(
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

function sessionCookiesFrom(setCookieHeaders) {
  // A https baseURL makes better-auth mint __Secure-prefixed names.
  const jar = {};
  for (const header of setCookieHeaders) {
    const pair = header.slice(0, header.indexOf(";"));
    const separator = pair.indexOf("=");
    if (!pair.slice(0, separator).includes("better-auth.")) continue;
    jar[pair.slice(0, separator)] = pair.slice(separator + 1);
  }
  sessionTokenCookieName = Object.keys(jar).find((name) =>
    name.endsWith("better-auth.session_token"),
  );
  if (!sessionTokenCookieName) {
    throw new Error(
      `sign-in minted no session cookie; got: ${JSON.stringify(setCookieHeaders)}`,
    );
  }
  return Object.entries(jar)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

async function createContextWithCookies(cookieHeader) {
  const headers = cookieHeader ? { cookie: cookieHeader } : {};
  const request = new Request("https://docs.holocrnlib.com/trpc", { headers });
  return contextModule.createContext(request);
}

beforeAll(async () => {
  persistDir = await mkdtemp(path.join(tmpdir(), "bff002-d1-"));
  proxy = await getPlatformProxy({
    configPath: path.join(webRoot, "wrangler.jsonc"),
    persist: { path: path.join(persistDir, "state") },
  });
  // Run-scoped vars onto the proxy env (no `variables` option in this
  // wrangler) — lib/auth.ts reads them per-call through cloudflare:workers.
  Object.assign(proxy.env, LANE_VARS);
  await applyD1Migrations(proxy.env.DB);

  Bun.plugin({
    name: "bff002-workerd-platform",
    setup(build) {
      // The real bindings object — product modules read the workerd-backed D1.
      build.module("cloudflare:workers", () => ({
        exports: { env: proxy.env },
        loader: "object",
      }));
      // Server bundle condition: `server-only` resolves to a guard module in
      // server builds; the lane imports these modules server-side by design.
      build.module("server-only", () => ({ exports: {}, loader: "object" }));
    },
  });

  const { getAuth } = await import("../../lib/auth.ts");
  const auth = getAuth();
  await auth.api.signUpEmail({
    body: {
      email: OPERATOR_EMAIL,
      password: OPERATOR_PASSWORD,
      name: OPERATOR_NAME,
    },
  });
  const signIn = await auth.api.signInEmail({
    body: { email: OPERATOR_EMAIL, password: OPERATOR_PASSWORD },
    returnHeaders: true,
  });
  sessionCookieHeader = sessionCookiesFrom(signIn.headers.getSetCookie());

  contextModule = await import("../../server/trpc/context.ts");
  trpcModule = await import("../../server/trpc/trpc.ts");

  const { protectedProcedure } = trpcModule;
  probeResolverRuns = 0;
  probeRouter = trpcModule.trpc.router({
    ping: protectedProcedure.input(z.object({})).query(() => {
      probeResolverRuns += 1;
      return "pong";
    }),
  });
});

afterAll(async () => {
  if (proxy) await proxy.dispose();
  if (persistDir) await rm(persistDir, { recursive: true, force: true });
});

test("SHELL07-006/createContext resolves the real BetterAuth session and fails closed", async () => {
  // (a) the account's real session cookie → the real session.
  const authed = await createContextWithCookies(sessionCookieHeader);
  expect(authed.session).not.toBeNull();
  expect(authed.session.user.email).toBe(OPERATOR_EMAIL);
  expect(authed.user.email).toBe(OPERATOR_EMAIL);
  console.log(
    `[bff-002] session resolved for ${authed.session.user.email} (ctx.user.email=${authed.user.email})`,
  );

  // (b) zero cookies → session null, returned normally.
  const anonymous = await createContextWithCookies(null);
  expect(anonymous.session).toBeNull();
  expect(anonymous.user).toBeNull();
  expect(Object.keys(anonymous).filter((key) => key === "session").length).toBe(
    1,
  );
  expect(JSON.stringify(anonymous)).toContain('"session":null');
  console.log(`[bff-002] zero-cookie context: ${JSON.stringify(anonymous)}`);

  // (c) malformed session cookie → session null, no thrown error. Tampered
  // under the name sign-in actually minted, so better-auth truly attempts the
  // verification and must refuse it.
  const tampered = await createContextWithCookies(
    `${sessionTokenCookieName}=tampered.value`,
  );
  expect(tampered.session).toBeNull();
  expect(tampered.user).toBeNull();
  expect(Object.keys(tampered).filter((key) => key === "session").length).toBe(
    1,
  );
  expect(JSON.stringify(tampered)).toContain('"session":null');
  console.log(`[bff-002] tampered-cookie context: ${JSON.stringify(tampered)}`);
});

test("SHELL07-006/protectedProcedure rejects a null session with UNAUTHORIZED", async () => {
  const { fetchRequestHandler } = await import("@trpc/server/adapters/fetch");
  const { createContext } = contextModule;
  const anonymousRequest = new Request(
    "https://docs.holocrnlib.com/trpc/ping?input=%7B%7D",
  );
  const response = await fetchRequestHandler({
    endpoint: "/trpc",
    req: anonymousRequest,
    router: probeRouter,
    createContext: ({ req }) => createContext(req),
  });
  const body = await response.json();

  expect(response.status).toBe(401);
  expect(body.error.data.code).toBe("UNAUTHORIZED");
  expect(body.error.data.httpStatus).toBe(401);
  expect(body.error.data.code).not.toBe("INTERNAL_SERVER_ERROR");
  // errorFormatter strip: no stack trace, no device diagnostics in the shape.
  expect(body.error.data.stack).toBeUndefined();
  expect(JSON.stringify(body)).not.toContain("stack");
  expect(Object.keys(body.error.data).length).toBeGreaterThan(0);
  // The guard rejects BEFORE resolver work.
  expect(probeResolverRuns).toBe(0);
  console.log(
    `[bff-002] protectedProcedure rejected: code=${body.error.data.code} httpStatus=${body.error.data.httpStatus} resolverRuns=${probeResolverRuns}`,
  );
});

test("SHELL07-006/the trpc module exports no publicProcedure", () => {
  const exportNames = Object.keys(trpcModule);
  console.log(`[bff-002] trpc module exports: ${JSON.stringify(exportNames)}`);
  expect(exportNames.length).toBeGreaterThan(0);
  expect(exportNames).toContain("protectedProcedure");
  expect(exportNames).toContain("trpc");
  expect(exportNames).not.toContain("publicProcedure");
});
