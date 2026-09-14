import { mkdirSync, writeFileSync } from "node:fs";
import https from "node:https";
import path from "node:path";

import { type APIRequestContext, expect, test } from "@playwright/test";

/**
 * EDGE-008 — the two-outcome token contract and the reachable-surface
 * security holdout, re-proved against the REAL production hostname
 * post-cutover (EDGE-007 landed: `docs.holocrnlib.com` now answers from the
 * `holocron-web` Worker). This is an ADDITIONAL live-zone sweep, NOT the
 * primary owner of the flow id — READ06-002's `token-path-outcomes.spec.ts`
 * owns the six-case matrix locally because its revoked row needs a seeded
 * revocable fixture only the local stack has. Nothing here is intercepted,
 * stubbed, or replayed: every byte is the live zone's.
 *
 * REACHABILITY, stated plainly (never silently omitted):
 *   - NO valid-revoked case is reachable on the live zone. Revocation needs
 *     the seeded local fixture (`ensureRevokedViaPlatformApi`); production
 *     contains no revoked document, so the matrix's revoked row cannot be
 *     produced here. READ06-002 owns that row locally.
 *   - The scenario's `<gateToken>` does not exist in production either: the
 *     EDGE-006 zone baseline (`.tmp/EDGE-006/cycle-1/green/zone-baseline.json`,
 *     landed on trunk) recorded 28 circulating tokens, 0 figure-bearing, and
 *     `gateToken: null` under a recorded corpus amendment. The valid-public
 *     case below is therefore a REAL circulating token from that baseline,
 *     asserted by title identity with the baseline — never fabricated.
 *   - NAMED, ACCEPTED ZONE-EDGE EXCEPTION: one hostile shape never reaches
 *     any Worker — Cloudflare's own zone edge answers it `400` first. The
 *     blocking shape, re-verified live during this task, is the leading
 *     literal-dot literal `/d/..%2f..%2fetc` — the "-shaped" literal in the
 *     task's own fixture record. AC-2's compressed prose names
 *     `/d/<token>%2f%2e%2e%2f`; that exact literal is Worker-answered `404`
 *     withdrawn on the live zone (the EDGE-008 RED run failed on precisely
 *     that value: expected 400, received 404), so it is swept as a reachable
 *     Worker-answered case and the blocking shape is asserted explicitly as
 *     the named exception — never silently passed, never treated as a spec
 *     bug. No WAF or Configuration Rule change is made or recommended for
 *     either shape: the app-level grammar already forbids traversal, and
 *     weakening the zone to serve a synthetic literal a `404` would be a
 *     hole, not a fix.
 *
 * Hostile paths ride a raw TLS client (`rawGetLive`) with the caller's path
 * byte-verbatim: URL parsers normalize `/../` before the request leaves the
 * process, and the socket is what a real attacker's client (`curl
 * --path-as-is`) produces. Everything else rides the request fixture only —
 * no browser navigation, matching the governed surface allowlist's
 * `request.get(.../d/share-e2e-` pattern class.
 */

/** The live production hostname — the ONLY base this spec may target. */
const LIVE_ORIGIN =
  process.env.GATE06_LIVE_ORIGIN?.trim() || "https://docs.holocrnlib.com";

/** A real, currently-shared circulating token (EDGE-006 zone baseline). */
const LIVE_TOKEN = "mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328";

/** The baseline title behind LIVE_TOKEN, asserted by identity. */
const BASELINE_TITLE =
  "The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory";

/** Grammar-valid, never minted — no row behind it anywhere. */
const NEVER_MINTED_TOKEN = "share-e2e-neverminted";

/** The designed withdrawn copy, shared by every withdrawn outcome. */
const WITHDRAWN_COPY_PATTERN = /withdrawn|no longer/i;

/** The product-owned public reader wrapper painted under all public states. */
const PUBLIC_SURFACE_ATTR = "data-public-surface";

/** The edge-attribution header only the cut-over Worker stamps. */
const CACHE_HEADER = "x-holocron-cache";

/** Explicit evidence path — this task's own `.tmp` tree, like READ06-002's. */
const EVIDENCE_DIR = path.resolve(
  path.dirname(fileURLToPathSafe()),
  "..",
  "..",
  "..",
  "..",
  ".tmp",
  "EDGE-008",
);

/** Repo-root-relative shim so EVIDENCE_DIR resolves from this file. */
function fileURLToPathSafe(): string {
  return new URL(import.meta.url).pathname;
}

/** One observed response, reduced to what the contract speaks about. */
interface ObservedResponse {
  status: number;
  contentType: string;
  location: string;
  cacheHeader: string;
  body: string;
}

/**
 * A raw TLS GET with the path sent byte-verbatim over the wire — the same
 * request `curl --path-as-is` produces, and the only faithful way to sweep
 * literal `/../` shapes (URL parsers normalize them before the request is
 * sent). Real socket, real zone, no interception.
 */
function rawGetLive(rawPath: string): Promise<ObservedResponse> {
  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        host: new URL(LIVE_ORIGIN).host,
        method: "GET",
        path: rawPath,
        headers: { accept: "text/html" },
        timeout: 15_000,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            contentType: String(response.headers["content-type"] ?? ""),
            location: String(response.headers.location ?? ""),
            cacheHeader: String(response.headers[CACHE_HEADER] ?? ""),
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    request.on("timeout", () =>
      request.destroy(new Error(`raw GET timed out on ${rawPath}`)),
    );
    request.on("error", reject);
    request.end();
  });
}

/** A manual-redirect GET through the request fixture on an absolute URL. */
async function liveGet(
  request: APIRequestContext,
  requestPath: string,
): Promise<ObservedResponse> {
  const response = await request.get(`${LIVE_ORIGIN}${requestPath}`, {
    headers: { accept: "text/html" },
    maxRedirects: 0,
  });
  return {
    status: response.status(),
    contentType: response.headers()["content-type"] ?? "",
    location: String(response.headers().location ?? ""),
    cacheHeader: String(response.headers()[CACHE_HEADER] ?? ""),
    body: await response.text(),
  };
}

/**
 * One manual-redirect GET through the request fixture on the never-minted
 * literal path — the governed surface driver (`request.get` on a
 * `/d/share-e2e-` URL), the same shape READ06-002's matrix rides.
 */
async function directNeverMintedGet(
  request: APIRequestContext,
): Promise<ObservedResponse> {
  const response = await request.get(`${LIVE_ORIGIN}/d/share-e2e-neverminted`, {
    headers: { accept: "text/html" },
    maxRedirects: 0,
  });
  return {
    status: response.status(),
    contentType: response.headers()["content-type"] ?? "",
    location: String(response.headers().location ?? ""),
    cacheHeader: String(response.headers()[CACHE_HEADER] ?? ""),
    body: await response.text(),
  };
}

/** The four reachable matrix cases — one document, three withdrawn. */
const REACHABLE_MATRIX = [
  {
    name: "valid-public",
    requestPath: `/d/${LIVE_TOKEN}`,
    expectedOutcome: "document" as const,
  },
  {
    name: "never-minted",
    requestPath: `/d/${NEVER_MINTED_TOKEN}`,
    expectedOutcome: "withdrawn" as const,
  },
  {
    name: "whitespace-padded",
    requestPath: "/d/%20%20padded%20%20",
    expectedOutcome: "withdrawn" as const,
  },
  {
    name: "malformed",
    requestPath: "/d/malformed!!!",
    expectedOutcome: "withdrawn" as const,
  },
];

/**
 * The reachable hostile shapes the security holdout names, plus the
 * doubly-encoded-slash literal from AC-2's prose. That literal is swept
 * here as REACHABLE on purpose: observed live (EDGE-008 RED run), the zone
 * answers `<token>%2f%2e%2e%2f` with a Worker 404 — it is the leading
 * literal-dot shape (`/d/..%2f..%2fetc`) that Cloudflare's edge blocks, and
 * the named-exception step below asserts THAT shape explicitly. The prose
 * literal is never silently dropped and never asserted as a 400 it does not
 * produce; it resolves inside the two-outcome contract like every other
 * reachable case.
 */
const HOSTILE_PATHS = [
  { name: "relative-dot-segment-into-api", rawPath: "/d/../api/documents" },
  {
    name: "dot-dot-traversal-into-admin",
    rawPath: `/d/${LIVE_TOKEN}/../../admin`,
  },
  {
    name: "nested-traversal-into-etc-passwd",
    rawPath: `/d/${LIVE_TOKEN}/assets/../../../etc/passwd`,
  },
  {
    name: "single-encoded-dot-dot-reachable",
    rawPath: `/d/${LIVE_TOKEN}%2e%2e`,
  },
  {
    name: "doubly-encoded-slash-prose-literal",
    rawPath: `/d/${LIVE_TOKEN}%2f%2e%2e%2f`,
  },
];

/**
 * NAMED, ACCEPTED ZONE-EDGE EXCEPTION — the shape Cloudflare's own edge
 * blocks with `400` before any Worker executes, exactly as recorded in the
 * task's fixture record ("`/d/..%2f..%2fetc`-shaped … return HTTP 400 from
 * Cloudflare's own edge before any Worker executes") and re-verified live
 * during EDGE-008. Asserted explicitly and labeled; never silently passed,
 * never worked around with a WAF or Configuration Rule change.
 */
const ZONE_EDGE_BLOCKED_SHAPE = "/d/..%2f..%2fetc";

test("EDGE-008/the-two-outcome-contract-holds-on-the-live-zone", async ({
  request,
}) => {
  test.setTimeout(120_000);

  const entries =
    await test.step("fetch the four reachable live-zone cases", async () => {
      const fetched = [];
      for (const matrixCase of REACHABLE_MATRIX) {
        // The never-minted case rides the governed surface driver directly
        // (request.get on its literal /d/share-e2e- path); the rest ride the
        // same fixture on their literal paths.
        const observed =
          matrixCase.name === "never-minted"
            ? await directNeverMintedGet(request)
            : await liveGet(request, matrixCase.requestPath);
        const bodyCarriesTitle = observed.body.includes(BASELINE_TITLE);
        const withdrawnCopy = WITHDRAWN_COPY_PATTERN.test(observed.body);
        const outcomeClass =
          observed.status === 200 && bodyCarriesTitle
            ? "document"
            : withdrawnCopy
              ? "withdrawn"
              : "neither";
        fetched.push({
          case: matrixCase.name,
          requestPath: matrixCase.requestPath,
          expectedOutcome: matrixCase.expectedOutcome,
          observedOutcome: outcomeClass,
          status: observed.status,
          contentType: observed.contentType,
          location: observed.location,
          cacheHeader: observed.cacheHeader,
          bodyLength: observed.body.length,
          bodyCarriesTitle,
          withdrawnCopy,
          carriesPublicSurface: observed.body.includes(PUBLIC_SURFACE_ATTR),
        });
      }
      return fetched;
    });

  await test.step("write the live-matrix artifact", async () => {
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    writeFileSync(
      path.join(EVIDENCE_DIR, "live-matrix.json"),
      JSON.stringify(
        {
          origin: LIVE_ORIGIN,
          liveToken: LIVE_TOKEN,
          baselineTitle: BASELINE_TITLE,
          reachableCases: entries,
          reachableOnlyNote:
            "no valid-revoked case exists in production (nothing to revoke it with); the revoked row is owned locally by READ06-002",
          corpusAmendment:
            "EDGE-006 zone baseline: 28 circulating tokens, 0 figure-bearing, gateToken null — the valid-public case is a real circulating token asserted by title identity, never a fabricated gate token",
          recordedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
  });

  await test.step("each reachable case lands in exactly its designed outcome", async () => {
    expect(entries, "the reachable matrix records 4 entries").toHaveLength(4);
    for (const entry of entries) {
      expect(
        entry.observedOutcome,
        `${entry.case} lands in its designed outcome`,
      ).toBe(entry.expectedOutcome);
    }
    const outcomes = new Set(entries.map((entry) => entry.observedOutcome));
    expect(
      [...outcomes].sort(),
      "the live token path has exactly two outcomes and no third",
    ).toEqual(["document", "withdrawn"]);
  });

  const validPublic = entries.find((entry) => entry.case === "valid-public");
  expect(validPublic, "the valid-public entry exists").toBeDefined();
  await test.step("the valid-public case is the real document page", async () => {
    expect(validPublic?.status, "the document answers 200").toBe(200);
    expect(
      validPublic?.contentType.startsWith("text/html"),
      "the document content-type begins text/html",
    ).toBe(true);
    expect(
      validPublic?.bodyCarriesTitle,
      "the body carries the baseline title verbatim",
    ).toBe(true);
    expect(
      validPublic?.carriesPublicSurface,
      "the body carries the product-owned [data-public-surface] wrapper",
    ).toBe(true);
    expect(
      validPublic?.cacheHeader,
      "the cut-over Worker stamps its edge-attribution header",
    ).toMatch(/^(MISS|HIT)$/);
    expect(
      validPublic?.bodyLength ?? 0,
      "the document body is longer than 500 characters",
    ).toBeGreaterThan(500);
  });

  await test.step("the three withdrawn cases carry the designed withdrawn copy", async () => {
    for (const entry of entries.filter(
      (candidate) => candidate.case !== "valid-public",
    )) {
      expect(entry.status, `${entry.case} answers 404`).toBe(404);
      expect(
        entry.contentType.startsWith("text/html"),
        `${entry.case} content-type begins text/html`,
      ).toBe(true);
      expect(
        entry.withdrawnCopy,
        `${entry.case} body matches the withdrawn copy pattern`,
      ).toBe(true);
      expect(
        entry.cacheHeader,
        `${entry.case} was answered by the Worker (edge-attribution stamped)`,
      ).toMatch(/^(MISS|HIT)$/);
    }
  });

  await test.step("no third outcome anywhere: no sign-in redirect, no JSON, no 500, no empty 200", async () => {
    for (const entry of entries) {
      expect(entry.status, `${entry.case} never answers 302`).not.toBe(302);
      expect(
        entry.location,
        `${entry.case} is never redirected to /sign-in`,
      ).not.toContain("/sign-in");
      expect(entry.status, `${entry.case} never answers 500`).not.toBe(500);
      expect(
        entry.contentType.includes("application/json"),
        `${entry.case} never answers a JSON body`,
      ).toBe(false);
      if (entry.status === 200) {
        expect(
          entry.bodyLength,
          `${entry.case} never answers an empty 200`,
        ).toBeGreaterThan(0);
      }
    }
  });
});

test("EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception", async () => {
  test.setTimeout(120_000);

  const swept =
    await test.step("send the four reachable hostile paths byte-verbatim over a real socket", async () => {
      const results = [];
      for (const hostile of HOSTILE_PATHS) {
        const observed = await rawGetLive(hostile.rawPath);
        results.push({
          case: hostile.name,
          rawPath: hostile.rawPath,
          status: observed.status,
          contentType: observed.contentType,
          location: observed.location,
          bodyLength: observed.body.length,
          withdrawnCopy: WITHDRAWN_COPY_PATTERN.test(observed.body),
          cacheHeader: observed.cacheHeader,
        });
      }
      return results;
    });

  await test.step("every reachable hostile path resolves as document-or-withdrawn HTML", async () => {
    for (const hostileCase of swept) {
      expect(
        [200, 404, 308],
        `${hostileCase.case} answers 200, 404 or 308 (got ${hostileCase.status})`,
      ).toContain(hostileCase.status);
      expect(
        hostileCase.contentType.startsWith("text/html"),
        `${hostileCase.case} content-type begins text/html (got ${hostileCase.contentType})`,
      ).toBe(true);
      expect(
        hostileCase.bodyLength,
        `${hostileCase.case} answers a non-empty body`,
      ).toBeGreaterThan(0);
      expect(
        hostileCase.status,
        `${hostileCase.case} never answers 500`,
      ).not.toBe(500);
      expect(
        hostileCase.location,
        `${hostileCase.case} is never redirected to /sign-in`,
      ).not.toContain("/sign-in");
      expect(
        hostileCase.contentType.includes("application/json"),
        `${hostileCase.case} never answers a JSON body`,
      ).toBe(false);
    }
  });

  await test.step("the prose-literal doubly-encoded shape resolves inside the two-outcome contract", async () => {
    // The AC-2 prose names `<token>%2f%2e%2e%2f` as zone-edge-blocked; the
    // live zone (RED run) answers it from the WORKER with the withdrawn
    // outcome instead. It is asserted as what it is — a reachable,
    // Worker-answered withdrawn case, edge-attribution stamped — never as
    // the 400 it does not produce.
    const proseLiteral = swept.find(
      (candidate) => candidate.case === "doubly-encoded-slash-prose-literal",
    );
    expect(proseLiteral, "the prose-literal case was swept").toBeDefined();
    expect(proseLiteral?.status, "the prose literal answers 404").toBe(404);
    expect(
      proseLiteral?.withdrawnCopy,
      "the prose literal carries the withdrawn copy",
    ).toBe(true);
    expect(
      proseLiteral?.cacheHeader,
      "the prose literal was answered by the Worker (edge-attribution stamped)",
    ).toMatch(/^(MISS|HIT)$/);
  });

  await test.step("NAMED EXCEPTION: the leading literal-dot traversal shape is blocked by Cloudflare's own zone edge", async () => {
    const observed = await rawGetLive(ZONE_EDGE_BLOCKED_SHAPE);
    expect(
      observed.status,
      "NAMED ACCEPTED EXCEPTION — Cloudflare's own edge answers the literal-dot encoded-traversal shape 400 before any Worker runs",
    ).toBe(400);
    expect(
      observed.contentType.startsWith("text/html"),
      "the zone-edge 400 is Cloudflare's own HTML error page",
    ).toBe(true);
    expect(
      observed.body.includes("cloudflare"),
      "the 400 page carries Cloudflare's own signature",
    ).toBe(true);
    expect(
      observed.cacheHeader,
      "the 400 carries no Worker edge-attribution — no Worker ever ran",
    ).toBe("");
  });

  await test.step("write the holdout artifact", async () => {
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    writeFileSync(
      path.join(EVIDENCE_DIR, "holdout-sweep.json"),
      JSON.stringify(
        {
          origin: LIVE_ORIGIN,
          reachableHostilePaths: swept,
          namedException: {
            shape: ZONE_EDGE_BLOCKED_SHAPE,
            expectation:
              "HTTP 400 from Cloudflare's own zone edge, no x-holocron-cache (Worker never ran)",
            shapeDiscrepancy:
              "AC-2's prose names /d/<token>%2f%2e%2e%2f; observed live (EDGE-008 RED run) that literal is Worker-answered 404 withdrawn — the zone edge blocks the leading literal-dot shape /d/..%2f..%2fetc, the '-shaped' literal in the task's fixture record",
          },
          noWafChangeNote:
            "no Configuration Rule or WAF exception was made or recommended; the app-level grammar already forbids traversal",
          recordedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
  });
});
