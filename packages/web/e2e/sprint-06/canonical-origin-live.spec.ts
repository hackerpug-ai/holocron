import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { type APIRequestContext, expect, test } from "@playwright/test";

/**
 * READ06-CANON — the canonical string is stable on the LIVE zone: the
 * document's `rel=canonical` href states the ONE real public origin
 * regardless of which host answered, which query string rode along, which
 * fragment the client stripped, how the token was case-bent, which
 * `x-forwarded-proto` the client claimed, or whether a trailing slash
 * asked for a second guess.
 *
 * The discriminator is ordered on purpose: the UNSPOOFED request's
 * "exactly one canonical element present" check is the FIRST assertion the
 * test runs, and its href is pinned to a hardcoded literal — never built
 * from `LIVE_ORIGIN`. Pinning to `LIVE_ORIGIN` would let a non-default
 * `GATE06_LIVE_ORIGIN` override make a reflected/mirrored host look
 * canonically "correct" against itself; a response carrying ZERO canonical
 * elements anywhere (every request 404ing against a wrong override) fails
 * the first assertion on a real absence instead of passing vacuously.
 *
 * Every request rides the request fixture (api_client) — no `page.goto`,
 * no interception, no replay: every byte is the live zone's. The base URL
 * is the same `GATE06_LIVE_ORIGIN` variable `token-matrix-live.spec.ts`
 * reads (default `https://docs.holocrnlib.com`), and the pinned token is
 * the SAME real circulating token that spec pins as a literal constant —
 * never a read of any other test's `.tmp` artifact.
 */

/** The live production hostname — env-driven for RED-capturability only. */
const LIVE_ORIGIN =
  process.env.GATE06_LIVE_ORIGIN?.trim() || "https://docs.holocrnlib.com";

/** A real, currently-shared circulating token (EDGE-006 zone baseline). */
const LIVE_TOKEN = "mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328";

/**
 * The canonical href, pinned to a HARDCODED LITERAL — deliberately never
 * `${LIVE_ORIGIN}/d/${LIVE_TOKEN}`, so a wrong-host override can never
 * make a reflected canonical look correct against itself.
 */
const CANONICAL_HREF =
  "https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328";

/** The baseline title behind LIVE_TOKEN, asserted by identity. */
const BASELINE_TITLE =
  "The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory";

/** The designed withdrawn copy, shared by every withdrawn outcome. */
const WITHDRAWN_COPY_PATTERN = /withdrawn|no longer/i;

/** Explicit evidence path — this flow's own declared artifact directory. */
const EVIDENCE_DIR = path.resolve(
  path.dirname(fileURLToPathSafe()),
  "..",
  "..",
  "..",
  "..",
  ".tmp",
  "READ06-CANON",
);

/** Repo-root-relative shim so EVIDENCE_DIR resolves from this file. */
function fileURLToPathSafe(): string {
  return new URL(import.meta.url).pathname;
}

/** Count `<link rel="canonical">` elements in an HTML document. */
function countCanonical(html: string): number {
  return (html.match(/<link[^>]*\brel=["']canonical["']/gi) ?? []).length;
}

/** Read the `href` of the document's `rel=canonical` link, or null. */
function canonicalHref(html: string): string | null {
  const match =
    /<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i.exec(html);
  return match ? (match[1] ?? null) : null;
}

/** One observed response, reduced to what the canonical contract speaks about. */
interface ObservedResponse {
  status: number;
  contentType: string;
  location: string;
  body: string;
}

/** A manual-redirect GET through the request fixture on an absolute URL. */
async function liveGet(
  request: APIRequestContext,
  requestPath: string,
  headers: Record<string, string> = {},
): Promise<ObservedResponse> {
  const response = await request.get(`${LIVE_ORIGIN}${requestPath}`, {
    headers: { accept: "text/html", ...headers },
    maxRedirects: 0,
  });
  return {
    status: response.status(),
    contentType: response.headers()["content-type"] ?? "",
    location: String(response.headers().location ?? ""),
    body: await response.text(),
  };
}

/**
 * The five spoofed variants. Each is requested against the same live
 * hostname; each observation is asserted for what the zone really answers
 * (verified live before this spec was written):
 *   - query/fragment/proto-header answer 200 and MUST carry the literal
 *     canonical;
 *   - a case-bent token resolves WITHDRAWN (404 text/html) and carries ZERO
 *     canonical elements — a case-bent token never canonicalizes back;
 *   - a trailing slash answers 308 pointing at the canonical path.
 */
const SPOOF_VARIANTS: {
  name: string;
  requestPath: string;
  headers: Record<string, string>;
}[] = [
  {
    name: "query-parameters",
    requestPath: `/d/${LIVE_TOKEN}?utm_source=spoof`,
    headers: {},
  },
  {
    name: "fragment",
    requestPath: `/d/${LIVE_TOKEN}#spoof-fragment`,
    headers: {},
  },
  {
    name: "case-bent-token",
    requestPath: `/d/${LIVE_TOKEN.toUpperCase()}`,
    headers: {},
  },
  {
    name: "proto-header",
    requestPath: `/d/${LIVE_TOKEN}`,
    headers: { "x-forwarded-proto": "http" },
  },
  {
    name: "trailing-slash",
    requestPath: `/d/${LIVE_TOKEN}/`,
    headers: {},
  },
];

test("READ06-CANON/canonical-string-is-stable-on-the-live-zone", async ({
  request,
}) => {
  test.setTimeout(120_000);

  let unspoofed: ObservedResponse | null = null;
  let withdrawnPage: ObservedResponse | null = null;
  await test.step("the UNSPOOFED document carries exactly one canonical element stating the literal public origin", async () => {
    const observed = await liveGet(request, `/d/${LIVE_TOKEN}`);
    unspoofed = observed;

    // FIRST assertion — presence before anything else. A wrong
    // GATE06_LIVE_ORIGIN (every request 404ing) fails HERE, on a real
    // absence of the element, never vacuously in the variant loop below.
    expect(
      countCanonical(observed.body),
      `the unspoofed document carries exactly 1 canonical element (status ${observed.status}, content-type ${observed.contentType})`,
    ).toBe(1);
    expect(
      canonicalHref(observed.body),
      "the unspoofed canonical href is the hardcoded literal public page URL",
    ).toBe(CANONICAL_HREF);

    expect(observed.status, "the document answers 200").toBe(200);
    expect(
      observed.contentType.startsWith("text/html"),
      "the document content-type begins text/html",
    ).toBe(true);
    expect(
      observed.body.includes(BASELINE_TITLE),
      "the body carries the baseline title verbatim",
    ).toBe(true);
    expect(
      observed.body.includes("data-public-surface"),
      "the body carries the product-owned [data-public-surface] wrapper",
    ).toBe(true);
  });

  const variantEntries =
    await test.step("fetch the five spoofed variants", async () => {
      const fetched = [];
      for (const variant of SPOOF_VARIANTS) {
        const observed = await liveGet(
          request,
          variant.requestPath,
          variant.headers,
        );
        fetched.push({
          variant: variant.name,
          requestPath: variant.requestPath,
          status: observed.status,
          contentType: observed.contentType,
          location: observed.location,
          canonicalCount: countCanonical(observed.body),
          canonicalHref: canonicalHref(observed.body),
          withdrawnCopy: WITHDRAWN_COPY_PATTERN.test(observed.body),
        });
      }
      return fetched;
    });

  await test.step("every variant carrying a canonical element states the SAME literal string", async () => {
    for (const entry of variantEntries) {
      if (entry.canonicalCount > 0) {
        expect(
          entry.canonicalHref,
          `${entry.variant}'s canonical href states the one literal public origin`,
        ).toBe(CANONICAL_HREF);
      }
    }
  });

  await test.step("query, fragment and proto-header variants resolve to the same document", async () => {
    for (const name of ["query-parameters", "fragment", "proto-header"]) {
      const entry = variantEntries.find(
        (candidate) => candidate.variant === name,
      );
      expect(entry, `${name} was swept`).toBeDefined();
      expect(entry?.status, `${name} answers 200`).toBe(200);
      expect(
        entry?.contentType.startsWith("text/html"),
        `${name} content-type begins text/html`,
      ).toBe(true);
      expect(entry?.canonicalCount, `${name} carries exactly 1 canonical`).toBe(
        1,
      );
      expect(
        entry?.canonicalHref,
        `${name}'s canonical href is the literal public page URL`,
      ).toBe(CANONICAL_HREF);
    }
  });

  await test.step("a case-bent token resolves withdrawn and never canonicalizes back to the original", async () => {
    const entry = variantEntries.find(
      (candidate) => candidate.variant === "case-bent-token",
    );
    expect(entry, "the case-bent variant was swept").toBeDefined();
    expect(entry?.status, "the case-bent token answers 404").toBe(404);
    expect(
      entry?.contentType.startsWith("text/html"),
      "the case-bent token content-type begins text/html",
    ).toBe(true);
    expect(
      entry?.withdrawnCopy,
      "the case-bent token carries the withdrawn copy",
    ).toBe(true);
    expect(
      entry?.canonicalCount,
      "the case-bent token carries ZERO canonical elements",
    ).toBe(0);
  });

  await test.step("a trailing slash answers 308 pointing at the canonical path", async () => {
    const entry = variantEntries.find(
      (candidate) => candidate.variant === "trailing-slash",
    );
    expect(entry, "the trailing-slash variant was swept").toBeDefined();
    expect(entry?.status, "the trailing slash answers 308").toBe(308);
    expect(entry?.location, "the 308 points at the canonical token path").toBe(
      `/d/${LIVE_TOKEN}`,
    );
    expect(
      entry?.canonicalCount,
      "the 308 itself carries ZERO canonical elements",
    ).toBe(0);
  });

  await test.step("the withdrawn surface never mints a canonical element", async () => {
    // Rides the governed surface driver directly — request.get on the
    // literal /d/share-e2e- path, the same shape the live token matrix
    // uses for its never-minted case.
    const response = await request.get(
      `${LIVE_ORIGIN}/d/share-e2e-neverminted`,
      {
        headers: { accept: "text/html" },
        maxRedirects: 0,
      },
    );
    const withdrawn: ObservedResponse = {
      status: response.status(),
      contentType: response.headers()["content-type"] ?? "",
      location: String(response.headers().location ?? ""),
      body: await response.text(),
    };
    withdrawnPage = withdrawn;
    expect(withdrawn.status, "the withdrawn page answers 404").toBe(404);
    expect(
      withdrawn.contentType.startsWith("text/html"),
      "the withdrawn page content-type begins text/html",
    ).toBe(true);
    expect(
      WITHDRAWN_COPY_PATTERN.test(withdrawn.body),
      "the withdrawn page carries the withdrawn copy",
    ).toBe(true);
    expect(
      countCanonical(withdrawn.body),
      "the withdrawn page carries ZERO canonical elements",
    ).toBe(0);
  });

  await test.step("write the canonical-origin-live artifact", async () => {
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    writeFileSync(
      path.join(EVIDENCE_DIR, "canonical-origin-live.json"),
      JSON.stringify(
        {
          origin: LIVE_ORIGIN,
          canonicalHrefPinnedLiteral: CANONICAL_HREF,
          liveToken: LIVE_TOKEN,
          unspoofed: {
            status: unspoofed?.status ?? null,
            canonicalCount: unspoofed ? countCanonical(unspoofed.body) : null,
            canonicalHref: unspoofed ? canonicalHref(unspoofed.body) : null,
          },
          spoofedVariants: variantEntries,
          withdrawnSurface: {
            token: "share-e2e-neverminted",
            status: withdrawnPage?.status ?? null,
            canonicalCount: withdrawnPage
              ? countCanonical(withdrawnPage.body)
              : null,
          },
          recordedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
  });
});
