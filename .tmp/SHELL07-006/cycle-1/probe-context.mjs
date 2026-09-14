// SHELL07-006 DIAGNOSTIC PROBE — context half only (no @trpc/server).
//
// The lane test (bff-002-protected-context.test.mjs) is the task's gate and
// cannot run until @trpc/server lands (missing from wave A's package.json
// edit — see blockers). This probe verifies the part that does not depend on
// tRPC: the real D1-backed BetterAuth stack + createContext's fail-closed
// boundary, with the identical harness (getPlatformProxy, migrations,
// real signUpEmail/signInEmail, bun module shims).
// It is evidence, NOT a substitute for the lane test.

import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { getPlatformProxy } from "wrangler";

const OPERATOR_EMAIL = "bff-002-op@holocron.local";
const OPERATOR_PASSWORD = "bff-002-operator-password-9f3a";
const LANE_VARS = {
  BETTER_AUTH_SECRET: "bff-002-lane-secret-not-a-product-secret",
  BETTER_AUTH_URL: "https://docs.holocrnlib.com",
  AUTH_ALLOW_BOOTSTRAP: "1",
};
const webRoot = path.resolve(import.meta.dir, "..", "..", "..", "packages", "web");

let persistDir;
let proxy;

function fail(message) {
  console.error(`[probe] FAIL: ${message}`);
  process.exitCode = 1;
}

try {
  persistDir = await mkdtemp(path.join(tmpdir(), "bff002-probe-d1-"));
  proxy = await getPlatformProxy({
    configPath: path.join(webRoot, "wrangler.jsonc"),
    persist: { path: path.join(persistDir, "state") },
  });
  Object.assign(proxy.env, LANE_VARS);

  const migrationSql = await readFile(
    path.join(webRoot, "migrations", "0001_auth_tables.sql"),
    "utf8",
  );
  const statements = migrationSql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  for (const statement of statements) {
    await proxy.env.DB.prepare(statement).run();
  }
  const empty = await proxy.env.DB.prepare('select count(*) as c from "user"').first();
  console.log(`[probe] real local D1 migrated, user rows: ${empty.c}`);

  Bun.plugin({
    name: "bff002-probe-workerd-platform",
    setup(build) {
      build.module("cloudflare:workers", () => ({
        exports: { env: proxy.env },
        loader: "object",
      }));
      build.module("server-only", () => ({ exports: {}, loader: "object" }));
    },
  });

  const { getAuth } = await import(path.join(webRoot, "lib", "auth.ts"));
  const { createContext } = await import(path.join(webRoot, "server", "trpc", "context.ts"));
  const auth = getAuth();
  await auth.api.signUpEmail({
    body: { email: OPERATOR_EMAIL, password: OPERATOR_PASSWORD, name: "BFF-002 Operator" },
  });
  const signIn = await auth.api.signInEmail({
    body: { email: OPERATOR_EMAIL, password: OPERATOR_PASSWORD },
    returnHeaders: true,
  });

  const jar = {};
  for (const header of signIn.headers.getSetCookie()) {
    const pair = header.slice(0, header.indexOf(";"));
    const sep = pair.indexOf("=");
    if (!pair.slice(0, sep).includes("better-auth.")) continue;
    jar[pair.slice(0, sep)] = pair.slice(sep + 1);
  }
  const tokenName = Object.keys(jar).find((n) => n.endsWith("better-auth.session_token"));
  if (!tokenName) throw new Error("no session cookie minted");
  const cookieHeader = Object.entries(jar).map(([n, v]) => `${n}=${v}`).join("; ");
  console.log(`[probe] real sign-in minted cookies: ${Object.keys(jar).join(", ")}`);

  const withCookies = async (cookie) =>
    createContext(new Request("https://docs.holocrnlib.com/trpc", {
      headers: cookie ? { cookie } : {},
    }));

  const authed = await withCookies(cookieHeader);
  if (!authed.session || authed.session.user.email !== OPERATOR_EMAIL) {
    fail(`valid cookie did not resolve ${OPERATOR_EMAIL}: ${JSON.stringify(authed.session?.user?.email ?? null)}`);
  } else {
    console.log(`[probe] valid cookie -> session.user.email=${authed.session.user.email} ctx.user.email=${authed.user.email}`);
  }

  const anonymous = await withCookies(null);
  if (anonymous.session !== null || anonymous.user !== null) {
    fail(`zero-cookie context not null: ${JSON.stringify(anonymous)}`);
  } else {
    console.log(`[probe] zero-cookie -> ${JSON.stringify(anonymous)}`);
  }

  const tampered = await withCookies(`${tokenName}=tampered.value`);
  if (tampered.session !== null || tampered.user !== null) {
    fail(`tampered-cookie context not null: ${JSON.stringify(tampered)}`);
  } else {
    console.log(`[probe] tampered-cookie -> ${JSON.stringify(tampered)}`);
  }

  if (process.exitCode !== 1) console.log("[probe] ALL CONTEXT PROBES PASSED");
} catch (error) {
  fail(`${error?.message ?? error}`);
} finally {
  if (proxy) await proxy.dispose();
  if (persistDir) await rm(persistDir, { recursive: true, force: true });
}
