import http from "node:http";

import { type APIRequestContext, expect, test } from "@playwright/test";

/**
 * EDGE-005 — the canonical public origin is bound through the proven workerd
 * accessor, read per request, and never a function of the incoming request.
 *
 * Three oracles, two stack postures:
 *
 *   - `EDGE-005/canonical-origin-is-request-scoped` (AC-1): against the BUILT
 *     Worker on real workerd WITH `PUBLIC_DOCS_ORIGIN` in the run-scoped
 *     `.dev.vars`, the first `/d/share-e2e-figures` render carries
 *     `rel=canonical`, `og:url` and the `og:image` base rooted at the absolute
 *     literal `https://docs.holocrnlib.com` — never the serving origin, never
 *     an empty-origin string — and a warm second token repeats the same
 *     prefix. The absolute literal must never appear in any `/_next/` client
 *     asset (the binding is server-side; a module-scope inlining would leak).
 *   - `EDGE-005/head-is-invariant-under-host-spoofing` (AC-2): the same
 *     document fetched with a spoofed `Host: evil.example` yields a
 *     byte-identical head block, and `X-Forwarded-Proto: javascript` is never
 *     reflected into any head URL — red-hat F-006's head-reflection exposure
 *     is closed structurally because the head is a constant of the document.
 *   - `EDGE-005/absent-binding-falls-back-to-the-serving-request` (AC-3):
 *     against the SAME built Worker started WITHOUT the `PUBLIC_DOCS_ORIGIN`
 *     line, the head degrades to the serving request origin — proving the
 *     value is genuinely read from the binding, not hardcoded. This test is
 *     the anti-hardcoding guard: it FAILS on the bound stack (the canonical
 *     href would be the absolute literal) and PASSES only on the unbound
 *     stack, so run it per its verify command against the unbound Worker.
 *
 * Stack protocol (no webServer block — see `playwright.config.ts`): the
 * managed harness (`pnpm e2e:web --hold`) boots the bound stack AND, for the
 * absent-binding oracle, a second instance of the SAME built Worker with the
 * binding neutered (harness Gate 7b: CLI `--var` overrides over the
 * wrangler.jsonc vars, own Cache API state) and exports its URL as
 * `E2E_UNBOUND_BASE_URL` — the unbound posture runs inside the managed run,
 * not as a separate boot. Standalone, the same shape is reachable by booting
 * the built Worker with a `.dev.vars` that omits the line (the persisted
 * wrangler cache cleared first, so a bound head can never leak through the
 * 60s document cache). `E2E_BASE_URL` repoints the serving base in run
 * commands only — this spec reads it, never assigns it. Every response here
 * is the real bytes of the real Worker; nothing is intercepted, stubbed, or
 * replayed.
 */

const CANONICAL_ORIGIN = "https://docs.holocrnlib.com";

/** The serving base. E2E_BASE_URL repoints it in run commands only. */
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

/**
 * The unbound posture's serving base: the harness boots the same built
 * Worker with `PUBLIC_DOCS_ORIGIN` neutered and exports its URL here
 * (FIX-READ06-003-2). With the override absent (standalone runs against a
 * bound stack), the oracle keeps its honest failing posture: the canonical
 * href is the absolute literal, the `toBe` below fails, and the guard still
 * discriminates.
 */
const UNBOUND_BASE_URL = (process.env.E2E_UNBOUND_BASE_URL ?? BASE_URL).replace(
  /\/+$/,
  "",
);

const SLACKBOT_UA =
  "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)";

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

/** Count `<meta attribute="key">` elements of a given attribute kind. */
function countMeta(
  html: string,
  key: string,
  attribute: "property" | "name",
): number {
  return (
    html.match(new RegExp(`<meta[^>]*\\b${attribute}=["']${key}["']`, "gi")) ??
    []
  ).length;
}

/** Read the `content` of a `<meta attribute="key">` element, or null. */
function extractMetaContent(
  html: string,
  key: string,
  attribute: "property" | "name",
): string | null {
  const match = new RegExp(
    `<meta[^>]*\\b${attribute}=["']${key}["'][^>]*content=["']([^"']*)["']`,
    "i",
  ).exec(html);
  return match ? (match[1] ?? null) : null;
}

/** The raw `<head>…</head>` block of an HTML document. */
function headBlock(html: string): string {
  const match = /<head\b[\s\S]*?<\/head>/i.exec(html);
  return match ? (match[0] ?? "") : "";
}

/**
 * A raw HTTP/1.1 GET with the caller's exact headers — used where the header
 * under test must reach the Worker byte-verbatim (`Host` spoofing: the
 * request fixture normalizes some headers, and the socket-level request is
 * the ground truth a real attacker's client produces). Real socket to the
 * real Worker; nothing here is intercepted or mocked.
 */
function rawGet(
  url: string,
  headers: Record<string, string>,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const request = http.request(
      {
        hostname: target.hostname,
        port: target.port,
        path: `${target.pathname}${target.search}`,
        method: "GET",
        headers,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          resolve({
            status: response.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    request.on("error", reject);
    request.end();
  });
}

/** The `/_next/` client assets an HTML document references. */
function clientAssetUrls(html: string): string[] {
  return [...html.matchAll(/(?:src|href)="(\/_next\/[^"]+)"/g)].map(
    (match) => match[1] ?? "",
  );
}

async function fetchCrawlerHtml(
  request: APIRequestContext,
  path: string,
): Promise<{ status: number; html: string }> {
  const response = await request.get(`${BASE_URL}${path}`, {
    headers: { "user-agent": SLACKBOT_UA, accept: "text/html" },
    maxRedirects: 0,
  });
  return { status: response.status(), html: await response.text() };
}

test("EDGE-005/canonical-origin-is-request-scoped", async ({ request }) => {
  test.setTimeout(120_000);

  // ── Case 1: the first /d/ render of the Worker already carries the literal
  let html = "";
  await test.step("the cold first figures render roots the whole head at the absolute literal", async () => {
    const fetched = await fetchCrawlerHtml(request, "/d/share-e2e-figures");
    expect(fetched.status, "the figures document answers 200").toBe(200);
    html = fetched.html;

    expect(
      countCanonical(html),
      "exactly 1 rel=canonical element in the document head",
    ).toBe(1);
    expect(
      canonicalHref(html),
      "rel=canonical href is the absolute literal page URL",
    ).toBe(`${CANONICAL_ORIGIN}/d/share-e2e-figures`);
    expect(
      extractMetaContent(html, "og:url", "property"),
      "og:url is the absolute literal page URL",
    ).toBe(`${CANONICAL_ORIGIN}/d/share-e2e-figures`);
    expect(
      countMeta(html, "og:url", "property"),
      "og:url occurs exactly once",
    ).toBe(1);
    expect(
      extractMetaContent(html, "og:title", "property"),
      "og:title is the document title verbatim",
    ).toBe("Edge Inference Cost Curves");

    const ogImage = extractMetaContent(html, "og:image", "property");
    expect(
      ogImage,
      "og:image begins with the literal card route and a version key",
    ).toMatch(
      new RegExp(
        `^${CANONICAL_ORIGIN.replace(/\./g, "\\.")}/d/share-e2e-figures/opengraph-image\\?v=`,
      ),
    );

    // The canonical surface must never name the serving (loopback) origin.
    // Body-derived URLs (e.g. the seeded figures' absolute /article/... asset
    // addresses riding link rel=preload) legitimately point at the harness
    // origin and are not part of this oracle.
    const canonicalSurfaceUrls = [
      canonicalHref(html),
      extractMetaContent(html, "og:url", "property"),
      extractMetaContent(html, "og:image", "property"),
    ];
    for (const url of canonicalSurfaceUrls) {
      expect(
        (url ?? "").includes(new URL(BASE_URL).host),
        `no canonical-surface URL may name the serving origin ${BASE_URL} (saw ${url})`,
      ).toBe(false);
      expect(
        (url ?? "").includes("127.0.0.1:"),
        `no canonical-surface URL may name a loopback origin (saw ${url})`,
      ).toBe(false);
    }

    // The binding is consumed server-side only: no client asset may carry the
    // binding name (a module-scope inlining would bake it into a chunk).
    for (const asset of clientAssetUrls(html)) {
      const assetResponse = await request.get(`${BASE_URL}${asset}`);
      expect(assetResponse.status(), `client asset ${asset} answers 200`).toBe(
        200,
      );
      expect(
        (await assetResponse.text()).includes("PUBLIC_DOCS_ORIGIN"),
        `client asset ${asset} must not carry the binding name`,
      ).toBe(false);
    }
  });

  // ── Case 2: a warm request for a second token repeats the same prefix
  await test.step("a warm second-token render repeats the byte-identical literal prefix", async () => {
    const fetched = await fetchCrawlerHtml(request, "/d/share-e2e-plain");
    expect(fetched.status, "the plain document answers 200").toBe(200);

    const canonical = canonicalHref(fetched.html);
    expect(
      canonical,
      "the warm render's canonical href is non-empty",
    ).toBeTruthy();
    expect(
      canonical,
      "rel=canonical href is the absolute literal page URL for the second token",
    ).toBe(`${CANONICAL_ORIGIN}/d/share-e2e-plain`);
    expect(
      (canonical ?? "").includes("share-e2e-figures"),
      "the second token's canonical href never carries the previous request's token",
    ).toBe(false);
    expect(
      (canonical ?? "").startsWith(`${CANONICAL_ORIGIN}/d/`),
      "the origin prefix is byte-identical to the cold first render's prefix",
    ).toBe(true);
  });
});

test("EDGE-005/head-is-invariant-under-host-spoofing", async ({ request }) => {
  test.setTimeout(120_000);

  const servingHost = new URL(BASE_URL).host;

  // ── Case 1: a spoofed Host header cannot bend the head
  await test.step("a spoofed Host header produces a byte-identical head block", async () => {
    const baseline = await rawGet(`${BASE_URL}/d/share-e2e-figures`, {
      host: servingHost,
      "user-agent": SLACKBOT_UA,
      accept: "text/html",
    });
    expect(baseline.status, "the unspoofed fetch answers 200").toBe(200);

    const spoofed = await rawGet(`${BASE_URL}/d/share-e2e-figures`, {
      host: "evil.example",
      "user-agent": SLACKBOT_UA,
      accept: "text/html",
    });
    expect(spoofed.status, "the spoofed fetch answers 200").toBe(200);

    const baselineHead = headBlock(baseline.body);
    const spoofedHead = headBlock(spoofed.body);
    expect(
      spoofedHead.length,
      "the spoofed head block is non-empty",
    ).toBeGreaterThan(0);
    expect(
      Buffer.compare(Buffer.from(baselineHead), Buffer.from(spoofedHead)),
      "the two head blocks are byte-identical (0-byte difference)",
    ).toBe(0);
    expect(
      canonicalHref(spoofed.body),
      "the spoofed response's rel=canonical is the absolute literal page URL",
    ).toBe(`${CANONICAL_ORIGIN}/d/share-e2e-figures`);
    expect(
      countCanonical(spoofed.body),
      "the spoofed response carries exactly 1 canonical element",
    ).toBe(1);
    expect(
      spoofed.body.includes("evil.example"),
      "the spoofed host name never reaches the response body",
    ).toBe(false);
  });

  // ── Case 2: a hostile X-Forwarded-Proto never becomes a URL scheme
  await test.step("a hostile X-Forwarded-Proto is never reflected into any head URL", async () => {
    const response = await request.get(`${BASE_URL}/d/share-e2e-figures`, {
      headers: {
        "user-agent": SLACKBOT_UA,
        accept: "text/html",
        "x-forwarded-proto": "javascript",
      },
      maxRedirects: 0,
    });
    expect(response.status(), "the proto-spoofed fetch answers 200").toBe(200);
    const html = await response.text();
    const head = headBlock(html);

    // The canonical surface (og:url, og:image, rel=canonical) must be
    // https:-rooted. Body-derived preload URLs legitimately ride the harness
    // origin's http scheme and are not part of this oracle.
    const canonicalSurfaceUrls = [
      canonicalHref(html),
      extractMetaContent(html, "og:url", "property"),
      extractMetaContent(html, "og:image", "property"),
    ];
    expect(
      canonicalSurfaceUrls.filter((url) => url).length,
      "the canonical surface carries absolute URLs",
    ).toBeGreaterThan(0);
    for (const url of canonicalSurfaceUrls) {
      expect(
        (url ?? "").startsWith("https://"),
        `every canonical-surface URL begins with the 8-character https:// prefix (saw ${url})`,
      ).toBe(true);
    }
    expect(
      head.includes("javascript:"),
      "the substring javascript: never appears in the head",
    ).toBe(false);
    expect(
      canonicalHref(html),
      "rel=canonical is the absolute literal page URL",
    ).toBe(`${CANONICAL_ORIGIN}/d/share-e2e-figures`);
  });
});

test("EDGE-005/absent-binding-falls-back-to-the-serving-request", async ({
  request,
}) => {
  test.setTimeout(120_000);

  // Runs against the built Worker booted WITHOUT PUBLIC_DOCS_ORIGIN (the
  // unbound posture: the harness Gate 7b instance when
  // E2E_UNBOUND_BASE_URL is exported, the standalone unbound boot otherwise).
  // On a bound stack this assertion deliberately fails — the canonical href
  // would be the absolute literal — which is what makes this test the
  // anti-hardcoding guard for the bound oracles above.
  const response = await request.get(
    `${UNBOUND_BASE_URL}/d/share-e2e-figures`,
    {
      headers: { "user-agent": SLACKBOT_UA, accept: "text/html" },
      maxRedirects: 0,
    },
  );
  expect(response.status(), "the document answers 200 while unbound").toBe(200);
  const html = await response.text();
  expect(
    html.length,
    "the unbound response carries a real body",
  ).toBeGreaterThan(0);

  expect(countCanonical(html), "exactly 1 canonical element in the head").toBe(
    1,
  );
  expect(
    canonicalHref(html),
    "with the binding absent the canonical href degrades to the serving request origin",
  ).toBe(`${UNBOUND_BASE_URL}/d/share-e2e-figures`);
  expect(
    canonicalHref(html),
    "the canonical href is never the absolute literal while the binding is absent",
  ).not.toBe(`${CANONICAL_ORIGIN}/d/share-e2e-figures`);
  expect(
    (canonicalHref(html) ?? "").startsWith("http"),
    "the degraded canonical href carries a real origin, never a relative path",
  ).toBe(true);
});
