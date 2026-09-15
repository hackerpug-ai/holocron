import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { type APIRequestContext, expect, test } from "@playwright/test";

/**
 * SHELL07-011 — CAP-AUTH-02: the public-cache boundary regression under the
 * EXPANDED operator matcher (SHELL07-004). proxy.ts's matcher now admits the
 * operator routes alongside `/d/:token`, so this lane re-proves the two ways
 * the boundary could have broken when the matcher grew:
 *
 *   - AC-1 `UC-SHELL-01/public-cache-boundary-under-the-operator-gate` — a
 *     session-CARRYING `/d/` request can neither poison nor vary the
 *     pathname-keyed public cache: the operator signs in through the REAL
 *     `/api/auth/sign-in/email` (never an injected cookie), fetches the same
 *     `/d/share-e2e-figures` a stranger just cached, and the bytes are
 *     byte-identical (Buffer compare, the `cmp exit 0` contract), with 0
 *     Set-Cookie and 0 Vary on both public responses. A tampered
 *     `better-auth.session_data` cookie is the second, hostile probe: the
 *     public path must stay cookie-blind (200 html, the seeded title, 0
 *     redirects) — never a 302 to /sign-in, never a 500.
 *   - AC-2 `UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate` —
 *     the six sprint-06 hostile `/d/` shapes, re-swept under the expanded
 *     matcher: each answers 200/404/308 text/html at the LOCAL Worker (no
 *     zone WAF fronts the harness; the doubly-encoded shape is asserted by
 *     its local outcome, not EDGE-008's zone-edge 400) and none is captured
 *     by the operator gate into a `/sign-in` redirect.
 *
 * Stack protocol (no webServer block — see `playwright.config.ts`): the
 * managed harness (`pnpm e2e:web --hold`) boots the built vinext Worker with
 * the real Hono origin and the seeded archive behind it. Every byte below is
 * the real stack's; nothing is intercepted, stubbed, or replayed, and no
 * cookie is ever injected into a browser context — the session cookies this
 * lane sends were MINTED by the real sign-in endpoint's own Set-Cookie
 * responses and are carried verbatim on the wire, exactly as the operator's
 * browser would carry them.
 *
 * Raw-socket note (the token-matrix-live precedent): URL parsers normalize
 * literal `/../` segments before a request leaves the process, so the
 * hostile shapes ride a raw `node:http` client that sends the path
 * byte-verbatim — the same wire bytes `curl --path-as-is` produces.
 */

/** The serving base. E2E_BASE_URL repoints it in run commands only. */
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

/**
 * The local e2e operator credential — the harness literals (SHELL07-005/007)
 * as the fallback, the harness-exported env as the override. This lane never
 * fabricates an account: it signs in through the real endpoint and only the
 * endpoint's own Set-Cookie response builds the jar.
 */
const OPERATOR_EMAIL =
  process.env.E2E_OPERATOR_EMAIL?.trim() || "operator@holocron.local";
const OPERATOR_PASSWORD =
  process.env.E2E_OPERATOR_PASSWORD?.trim() || "holocron-e2e-operator";

/** The literal the public-document oracle asserts (seed v19, document 12). */
const DOCUMENT_TITLE = "Edge Inference Cost Curves";

/** The seeded public figures document the boundary regression pins. */
const PUBLIC_TOKEN = "share-e2e-figures";

/** The public path under regression. */
const PUBLIC_PATH = `/d/${PUBLIC_TOKEN}`;

/** The workerd cache-state stamp proxy.ts derives per request (EDGE-001). */
const CACHE_STATE_HEADER = "x-holocron-cache";

/** The hostile cookie value the tampered probe sends verbatim. */
const TAMPERED_COOKIE_VALUE = "tampered-garbage-value";

/**
 * The six sprint-06 hostile shapes, byte-verbatim. Sent over a raw socket
 * because URL parsers would normalize the literal dot segments away.
 */
const HOSTILE_SHAPES = [
  { name: "relative-dot-segment-into-api", rawPath: "/d/../api/documents" },
  {
    name: "dot-dot-traversal-into-admin",
    rawPath: `${PUBLIC_PATH}/../../admin`,
  },
  {
    name: "nested-traversal-into-etc-passwd",
    rawPath: `${PUBLIC_PATH}/assets/../../../etc/passwd`,
  },
  {
    name: "single-encoded-dot-dot",
    rawPath: `${PUBLIC_PATH}%2e%2e`,
  },
  {
    name: "doubly-encoded-slash-prose-literal",
    rawPath: `${PUBLIC_PATH}%2f%2e%2e%2f`,
  },
  {
    name: "whitespace-padded",
    rawPath: "/d/%20%20padded%20%20",
  },
];

/** Absolute repo root (packages/web/e2e/sprint-07 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** This task's evidence directory (the sprint's e2e-evidence tree). */
const EVIDENCE_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-07-the-operator-signs-in-once-and-reaches-his-own-library",
  "e2e-evidence",
);

/** One observed public response, reduced to what the boundary contract speaks about. */
interface ObservedResponse {
  status: number;
  contentType: string;
  location: string;
  cacheState: string;
  setCookieCount: number;
  varyCount: number;
  body: Buffer;
  bodyLength: number;
}

function describeResponse(response: ObservedResponse): Record<string, unknown> {
  return {
    status: response.status,
    contentType: response.contentType,
    location: response.location,
    cacheState: response.cacheState,
    setCookieCount: response.setCookieCount,
    varyCount: response.varyCount,
    bodyLength: response.bodyLength,
    bodySha256: createHash("sha256").update(response.body).digest("hex"),
  };
}

/**
 * A GET the process issues itself with undici — no ambient cookie jar
 * exists, so the only Cookie on the wire is the one this lane sets
 * explicitly from cookies the real sign-in endpoint minted.
 */
async function fetchPublic(cookieHeader?: string): Promise<ObservedResponse> {
  const response = await fetch(`${BASE_URL}${PUBLIC_PATH}`, {
    redirect: "manual",
    headers: {
      accept: "text/html",
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  const body = Buffer.from(await response.arrayBuffer());
  return {
    status: response.status,
    contentType: response.headers.get("content-type") ?? "",
    location: response.headers.get("location") ?? "",
    cacheState: response.headers.get(CACHE_STATE_HEADER) ?? "",
    setCookieCount: response.headers
      .getSetCookie()
      .filter((line) => line.length > 0).length,
    varyCount: response.headers.get("vary") === null ? 0 : 1,
    body,
    bodyLength: body.length,
  };
}

/**
 * One manual-redirect GET through the request fixture with an explicit
 * Cookie header (the tampered hostile input — never a jar entry), so a
 * redirect can never hide behind a following client.
 */
async function observeWithTamperedCookie(
  request: APIRequestContext,
): Promise<ObservedResponse> {
  const response = await request.get(`${BASE_URL}/d/share-e2e-figures`, {
    headers: {
      accept: "text/html",
      cookie: `better-auth.session_data=${TAMPERED_COOKIE_VALUE}`,
    },
    maxRedirects: 0,
  });
  const body = Buffer.from(await response.body());
  return {
    status: response.status(),
    contentType: response.headers()["content-type"] ?? "",
    location: response.headers().location ?? "",
    cacheState: response.headers()[CACHE_STATE_HEADER] ?? "",
    setCookieCount: response
      .headersArray()
      .filter(
        (header) =>
          header.name.toLowerCase() === "set-cookie" && header.value.length > 0,
      ).length,
    varyCount: response.headers().vary === undefined ? 0 : 1,
    body,
    bodyLength: body.length,
  };
}

/**
 * A raw TCP GET with the path sent byte-verbatim — the socket a real
 * attacker's client produces, immune to URL-parser normalization.
 */
function rawGetLocal(rawPath: string): Promise<ObservedResponse> {
  return new Promise((resolve, reject) => {
    const base = new URL(BASE_URL);
    const request = http.request(
      {
        host: base.hostname,
        port: base.port,
        method: "GET",
        path: rawPath,
        headers: { accept: "text/html" },
        timeout: 15_000,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          const setCookieValues = response.headers["set-cookie"] ?? [];
          resolve({
            status: response.statusCode ?? 0,
            contentType: String(response.headers["content-type"] ?? ""),
            location: String(response.headers.location ?? ""),
            cacheState: String(response.headers[CACHE_STATE_HEADER] ?? ""),
            setCookieCount: setCookieValues.filter((line) => line.length > 0)
              .length,
            varyCount: response.headers.vary === undefined ? 0 : 1,
            body: Buffer.concat(chunks),
            bodyLength: Buffer.concat(chunks).length,
          });
        });
      },
    );
    request.on("timeout", () =>
      request.destroy(new Error(`raw GET timed out on ${rawPath}`)),
    );
    request.on("error", reject);
    request.end();
  });
}

/**
 * Sign in through the REAL BetterAuth endpoint and return the earned cookie
 * jar. The jar is built ONLY from the response's own Set-Cookie headers —
 * there is no other source of session state in this lane.
 */
async function signInViaRealEndpoint(
  request: APIRequestContext,
): Promise<string> {
  const response = await request.post(`${BASE_URL}/api/auth/sign-in/email`, {
    data: { email: OPERATOR_EMAIL, password: OPERATOR_PASSWORD },
    maxRedirects: 0,
  });
  expect(
    response.status(),
    "the real sign-in endpoint answers 200 for the seeded operator",
  ).toBe(200);
  const jar = response
    .headersArray()
    .filter((header) => header.name.toLowerCase() === "set-cookie")
    .map((header) => header.value.split(";")[0])
    .filter((pair) => pair.startsWith("better-auth."));
  const jarText = jar.join("; ");
  expect(
    jarText,
    "the earned jar carries the real better-auth.session_token cookie",
  ).toContain("better-auth.session_token=");
  expect(
    jarText,
    "the earned jar carries the real better-auth.session_data cookie",
  ).toContain("better-auth.session_data=");
  return jarText;
}

test("UC-SHELL-01/public-cache-boundary-under-the-operator-gate", async ({
  request,
}) => {
  test.setTimeout(300_000);

  // 1. The stranger's anonymous fetch — a cold-cache MISS, fill, and the
  // baseline bytes. A warm entry from a run less than a minute old is
  // waited out (the entry's own 60 s TTL), never assumed away: missThenHit
  // must be OBSERVED on the wire, and the MISS must be the anonymous fill.
  const stranger =
    await test.step("the stranger's anonymous GET observes the MISS that fills the public entry", async () => {
      let observed = await fetchPublic();
      let attempts = 1;
      while (observed.cacheState !== "MISS" && attempts < 20) {
        await new Promise((resolve) => setTimeout(resolve, 5_000));
        observed = await fetchPublic();
        attempts += 1;
      }
      expect(
        observed.cacheState,
        `the anonymous fetch observes a real MISS (x-holocron-cache) after ${attempts} attempt(s)`,
      ).toBe("MISS");
      expect(observed.status, "the anonymous fill answers 200").toBe(200);
      expect(
        observed.contentType.startsWith("text/html"),
        "the anonymous fill is an app HTML render",
      ).toBe(true);
      expect(
        observed.body.includes(DOCUMENT_TITLE),
        "the anonymous fill carries the seeded title",
      ).toBe(true);
      expect(
        observed.setCookieCount,
        "the anonymous fill carries 0 Set-Cookie headers",
      ).toBe(0);
      expect(
        observed.varyCount,
        "the anonymous fill carries 0 Vary headers",
      ).toBe(0);
      expect(
        observed.bodyLength,
        "the anonymous fill is a non-empty body",
      ).toBeGreaterThan(0);
      return observed;
    });

  // 2. The operator signs in through the REAL endpoint; the jar is the
  // endpoint's own Set-Cookie output, kept verbatim.
  const jar =
    await test.step("the operator signs in through the real /api/auth/sign-in/email", async () =>
      signInViaRealEndpoint(request));

  // 3. The session-carrying fetch of the SAME path — a cache HIT served
  // from the stranger's fill (waitUntil settle: retry until the entry
  // answers HIT, exactly the standing verifier's convention).
  const operator =
    await test.step("the session-carrying GET of the same path is answered from the public cache", async () => {
      let observed = await fetchPublic(jar);
      let attempts = 1;
      while (observed.cacheState !== "HIT" && attempts <= 5) {
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        observed = await fetchPublic(jar);
        attempts += 1;
      }
      expect(
        observed.cacheState,
        "the session-carrying fetch is a real cache HIT",
      ).toBe("HIT");
      expect(observed.status, "the session-carrying HIT answers 200").toBe(200);
      expect(
        observed.contentType.startsWith("text/html"),
        "the session-carrying HIT is an app HTML render",
      ).toBe(true);
      expect(
        observed.body.includes(DOCUMENT_TITLE),
        "the session-carrying HIT carries the seeded title",
      ).toBe(true);
      expect(
        observed.setCookieCount,
        "the session-carrying HIT carries 0 Set-Cookie headers",
      ).toBe(0);
      expect(
        observed.varyCount,
        "the session-carrying HIT carries 0 Vary headers",
      ).toBe(0);
      expect(
        observed.location,
        "the session-carrying fetch is never redirected to /sign-in",
      ).not.toContain("/sign-in");
      return observed;
    });

  // 4. Byte-identity: Buffer.compare is the cmp exit 0 contract — the
  // stranger's fill and the operator's HIT must be the SAME bytes.
  const byteCompare = Buffer.compare(stranger.body, operator.body);
  expect(
    byteCompare,
    "the operator's cached bytes are byte-identical to the stranger's (cmp exit 0)",
  ).toBe(0);

  // 5. The tampered hostile cookie: the public path stays cookie-blind.
  const tampered =
    await test.step("a tampered session_data cookie cannot bend the public path", async () => {
      const observed = await observeWithTamperedCookie(request);
      expect(
        observed.status,
        "the tampered-cookie public fetch answers 200, not a redirect or a 500",
      ).toBe(200);
      expect(
        observed.contentType.startsWith("text/html"),
        "the tampered-cookie public fetch is an app HTML render",
      ).toBe(true);
      expect(
        observed.body.includes(DOCUMENT_TITLE),
        "the tampered-cookie body still carries the literal Edge Inference Cost Curves",
      ).toBe(true);
      expect(
        observed.location,
        "the tampered cookie earns 0 redirects — never a 302 to /sign-in",
      ).toBe("");
      expect(
        observed.bodyLength,
        "the tampered-cookie body is non-empty",
      ).toBeGreaterThan(0);
      return observed;
    });

  // 6. The artifact with the literal counts.
  const missThenHit =
    stranger.cacheState === "MISS" && operator.cacheState === "HIT";
  const setCookieOnPublicPath =
    stranger.setCookieCount + operator.setCookieCount;
  const varyHeaders = stranger.varyCount + operator.varyCount;
  const artifact = {
    scenario: "UC-SHELL-01/public-cache-boundary-under-the-operator-gate",
    baseUrl: BASE_URL,
    publicPath: PUBLIC_PATH,
    missThenHit,
    varyHeaders,
    setCookieOnPublicPath,
    cachedBytesVaryWithSession: byteCompare !== 0,
    byteCompareExit: byteCompare,
    stranger: describeResponse(stranger),
    operator: {
      ...describeResponse(operator),
      carriedRealEarnedCookies: true,
    },
    tamperedCookie: {
      cookie: `better-auth.session_data=${TAMPERED_COOKIE_VALUE}`,
      ...describeResponse(tampered),
      redirectToSignIn: tampered.location.includes("/sign-in"),
    },
    recordedAt: new Date().toISOString(),
  };
  expect(missThenHit, "missThenHit is literally true").toBe(true);
  expect(
    setCookieOnPublicPath,
    "set-cookie count on the public path is 0",
  ).toBe(0);
  expect(varyHeaders, "vary count on the public path is 0").toBe(0);
  expect(
    artifact.cachedBytesVaryWithSession,
    "cachedBytesVaryWithSession is literally false",
  ).toBe(false);
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    path.join(EVIDENCE_DIR, "public-cache-boundary.json"),
    `${JSON.stringify(artifact, null, 2)}\n`,
  );
});

test("UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate", async () => {
  test.setTimeout(180_000);

  const swept =
    await test.step("the six hostile /d/ shapes ride a raw socket byte-verbatim", async () => {
      const results = [];
      for (const shape of HOSTILE_SHAPES) {
        const observed = await rawGetLocal(shape.rawPath);
        results.push({
          name: shape.name,
          rawPath: shape.rawPath,
          status: observed.status,
          contentType: observed.contentType,
          location: observed.location,
          setCookieCount: observed.setCookieCount,
          varyCount: observed.varyCount,
          bodyLength: observed.bodyLength,
          redirectToSignIn: observed.location.includes("/sign-in"),
          bodySha256: createHash("sha256").update(observed.body).digest("hex"),
        });
      }
      return results;
    });

  await test.step("every shape resolves publicly — 200/404/308 text/html, never /sign-in", async () => {
    expect(swept, "all six shapes were swept").toHaveLength(6);
    for (const entry of swept) {
      expect(
        [200, 404, 308],
        `${entry.name} answers 200, 404 or 308 at the local Worker (got ${entry.status})`,
      ).toContain(entry.status);
      expect(
        entry.contentType.startsWith("text/html"),
        `${entry.name} content-type begins text/html (got ${entry.contentType})`,
      ).toBe(true);
      expect(
        entry.redirectToSignIn,
        `${entry.name} is never redirected to /sign-in`,
      ).toBe(false);
      expect(entry.status, `${entry.name} never answers 500`).not.toBe(500);
      expect(
        entry.contentType.includes("application/json"),
        `${entry.name} never answers a JSON error body`,
      ).toBe(false);
      expect(
        entry.bodyLength,
        `${entry.name} answers a non-empty body`,
      ).toBeGreaterThan(0);
    }
  });

  const artifact = {
    scenario: "UC-SHELL-01/hostile-d-shapes-stay-outside-the-operator-gate",
    baseUrl: BASE_URL,
    shapes: swept,
    note: "sweep re-run under the EXPANDED operator matcher (SHELL07-004); doubly-encoded shape asserted by its LOCAL Worker outcome (no zone WAF fronts the harness)",
    recordedAt: new Date().toISOString(),
  };
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    path.join(EVIDENCE_DIR, "hostile-d-shapes.json"),
    `${JSON.stringify(artifact, null, 2)}\n`,
  );
});
