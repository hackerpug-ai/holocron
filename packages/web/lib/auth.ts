import "server-only";

// The BetterAuth server half of the operator identity store (SHELL07-001).
//
// Same accessor discipline as lib/env.server.ts: `cloudflare:workers` env is
// NOT attached at module-init time under vinext, so every binding read lives
// INSIDE a function body. getAuth() is therefore lazy — the first /api/auth
// request constructs the singleton, by which time workerd has attached the
// D1 binding (DB, wrangler.jsonc d1_databases) and the run-scoped vars.

// @ts-expect-error -- workerd virtual module; typed locally below
// (env.server.ts convention — no @cloudflare/workers-types in this workspace)
import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";

/**
 * The local D1 shape, exactly the surface BetterAuth's runtime detection
 * probes (`"batch" in db && "exec" in db && "prepare" in db` → its bundled
 * D1 dialect). BetterAuth 1.5+ accepts the raw D1 binding as `database` —
 * no Kysely instance, no kysely-d1 dependency.
 */
interface D1Binding {
  prepare(query: string): {
    bind(...values: unknown[]): unknown;
    first<T = unknown>(colName?: string): Promise<T | null>;
    all<T = unknown>(): Promise<{ results: T[] }>;
    raw<T = unknown>(): Promise<T[]>;
    run<T = unknown>(): Promise<{ results: T[] }>;
  };
  batch<T = unknown>(statements: unknown[]): Promise<{ results: T[] }[]>;
  exec(query: string): Promise<{ count: number; duration: number }>;
}

interface AuthBindings {
  DB?: D1Binding;
  BETTER_AUTH_URL?: string;
  BETTER_AUTH_SECRET?: string;
  AUTH_ALLOW_BOOTSTRAP?: string;
}

function bindings(): AuthBindings {
  return env as AuthBindings;
}

function nonEmpty(value: string | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * The origins the operator surface is served from (routing config, not
 * secrets): the wrangler-local harness and the deployed custom domain.
 *
 * The plain-http `http://docs.holocrnlib.com` entry exists because
 * `wrangler dev --local` rewrites EVERY locally-originating request to the
 * first custom-domain route (observed live: a curl to 127.0.0.1:8788 with
 * `Origin: http://127.0.0.1:8788` reaches the route as
 * `Origin: http://docs.holocrnlib.com`, Host and URL rewritten the same
 * way), so without it the harness's gate-step sign-in is refused with
 * INVALID_ORIGIN locally while the identical request passes on the deployed
 * edge. It is not a live door in production: the deployed Worker serves
 * HTTPS only, its session cookies are `Secure` (https baseURL), so a
 * plain-http page on our own hostname could neither hold nor replay a
 * session — and no one else can originate from our hostname at all.
 */
const TRUSTED_ORIGINS = [
  "http://127.0.0.1:8788",
  "https://docs.holocrnlib.com",
  "http://docs.holocrnlib.com",
] as const;

/**
 * Bootstrap closure (CAP-AUTH-01): /sign-up/email is refused with 403 unless
 * AUTH_ALLOW_BOOTSTRAP is present in the runtime bindings. The deployed
 * Worker never carries the flag — it goes on only for the one-time operator
 * bootstrap (SHELL07-013) — so sign-up is closed to strangers by default.
 * Read per-request inside the hook, never frozen at singleton construction.
 */
function bootstrapAllowed(): boolean {
  return nonEmpty(bindings().AUTH_ALLOW_BOOTSTRAP) !== null;
}

function createAuth() {
  // Fail closed (red-hat CHG-004): outside production better-auth silently
  // substitutes its PUBLIC constant secret when none is configured
  // (node_modules/better-auth/dist/context/create-context.mjs:79), making
  // every session cookie forgeable. No secret → no auth, period.
  const secret = nonEmpty(bindings().BETTER_AUTH_SECRET);
  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET missing — refusing to serve auth");
  }
  return betterAuth({
    database: bindings().DB,
    secret,
    baseURL: nonEmpty(bindings().BETTER_AUTH_URL) ?? undefined,
    // Secure cookie pin (gate step 19): better-auth decides the Secure flag
    // from the REQUEST-derived protocol before the baseURL string
    // (better-auth/dist/cookies/index.mjs:23), and inside the deployed
    // workerd the auth handler sees an http: URL — observed live 2026-09-15:
    // the zone minted session cookies with no Secure attribute. Pin it off
    // the configured baseURL instead: https zone → Secure (with better-auth's
    // __Secure- prefix), local http harness → unchanged.
    advanced: {
      useSecureCookies: (nonEmpty(bindings().BETTER_AUTH_URL) ?? "").startsWith(
        "https://",
      ),
    },
    trustedOrigins: [...TRUSTED_ORIGINS],
    emailAndPassword: {
      enabled: true,
    },
    session: {
      // CAP-AUTH-04: the cookie cache is the stated sign-out revocation lag.
      // Pinned at 300s; any raise re-decides CAP-AUTH-04.
      cookieCache: {
        enabled: true,
        maxAge: 300,
      },
    },
    rateLimit: {
      // Memory storage is per-isolate on Workers and is not a bound: the
      // sign-in limiter counts in D1 (the rateLimit migration table).
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-up/email" && !bootstrapAllowed()) {
          throw new APIError("FORBIDDEN", {
            message: "Sign-up is closed.",
          });
        }
      }),
    },
  });
}

let instance: ReturnType<typeof createAuth> | null = null;

/**
 * The BetterAuth singleton. One instance per isolate, constructed on the
 * first auth request. Everything observable — sign-in, sign-out, session
 * reads — flows through here against the D1 binding only: no hop in the
 * sign-in chain leaves the Worker (CAP-AUTH-01 no-tunnel-hop boundary).
 */
export function getAuth(): ReturnType<typeof createAuth> {
  instance ??= createAuth();
  return instance;
}

export type Auth = ReturnType<typeof getAuth>;
