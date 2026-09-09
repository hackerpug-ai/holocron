import { expect, test } from "@playwright/test";

/**
 * READ03-001 — the unfurl head on `/d/[token]`.
 *
 * A crawler fetching any seeded public token receives a DERIVED head: og:title
 * is the document title verbatim (a second token yields a second title),
 * og:description is 60-200 characters of markdown-stripped opening prose
 * trimmed at a sentence boundary and never the title, og:image is the
 * versioned composed card URL keyed on the origin `updatedAt`, and
 * article:published_time is byte-equal to the page's own `<time datetime>` —
 * all emitted server-side with zero client JavaScript on the path.
 *
 * The built Worker is served OUTSIDE Playwright (see `playwright.config.ts` —
 * no webServer block); `E2E_BASE_URL` repoints it in run commands only, and
 * this spec never assigns `E2E_BASE_URL`. The head is read from the RAW HTML
 * of `request.get` with a Slackbot user-agent, never from a rendered DOM, so
 * every assertion names exactly what a real unfurl crawler receives.
 *
 * The two locked-flow specs this task is flow-bound to
 * (`opengraph-metadata.spec.ts`, `no-figure-unfurl.spec.ts`) are READ03-005's
 * (wave D); this file is this task's only new spec and every acceptance
 * criterion verifies through it with a `--grep` token.
 */

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);
const ORIGIN_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111"
).replace(/\/+$/, "");

/** The crawler identity the sprint gate pins. */
const SLACKBOT_UA =
  "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)";

/** Count `<meta key="…">` elements of a given attribute kind in raw HTML. */
function countMeta(
  html: string,
  key: string,
  attribute: "property" | "name",
): number {
  const pattern = new RegExp(`<meta[^>]*\\b${attribute}=["']${key}["']`, "gi");
  return (html.match(pattern) ?? []).length;
}

/** Read the `content` of a `<meta key="…">` element, or null when absent. */
function extractMetaContent(
  html: string,
  key: string,
  attribute: "property" | "name",
): string | null {
  const pattern = new RegExp(
    `<meta[^>]*\\b${attribute}=["']${key}["'][^>]*content=["']([^"']*)["']`,
    "i",
  );
  const match = pattern.exec(html);
  return match ? (match[1] ?? null) : null;
}

/** The page's own machine-readable publication instant (`<time datetime>`). */
function extractPageDatetime(html: string): string | null {
  const match = /<time[^>]*\bdatetime="([^"]*)"/i.exec(html);
  return match ? (match[1] ?? null) : null;
}

test("READ03-001 the figures head carries the complete derived og and twitter set", async ({
  request,
}) => {
  test.setTimeout(120_000);

  const response = await request.get(`${BASE_URL}/d/share-e2e-figures`, {
    headers: { "user-agent": SLACKBOT_UA },
    maxRedirects: 0,
  });
  expect(
    response.status(),
    "the figures document answers 200 to a crawler fetch",
  ).toBe(200);
  const html = await response.text();

  // Each og/twitter tag occurs exactly once — no double emission, no absence.
  expect(
    countMeta(html, "og:title", "property"),
    "og:title occurs exactly once",
  ).toBe(1);
  expect(
    countMeta(html, "og:description", "property"),
    "og:description occurs exactly once",
  ).toBe(1);
  expect(
    countMeta(html, "og:image", "property"),
    "og:image occurs exactly once",
  ).toBe(1);
  expect(
    countMeta(html, "og:url", "property"),
    "og:url occurs exactly once",
  ).toBe(1);
  expect(
    countMeta(html, "twitter:card", "name"),
    "twitter:card occurs exactly once",
  ).toBe(1);
  expect(
    countMeta(html, "twitter:title", "name"),
    "twitter:title occurs exactly once",
  ).toBe(1);
  expect(
    countMeta(html, "twitter:description", "name"),
    "twitter:description occurs exactly once",
  ).toBe(1);

  const ogTitle = extractMetaContent(html, "og:title", "property");
  expect(
    ogTitle,
    "og:title equals the document title verbatim (PLAT-011)",
  ).toBe("Edge Inference Cost Curves");

  const ogDescription =
    extractMetaContent(html, "og:description", "property") ?? "";
  expect(
    ogDescription.length,
    "og:description length is within 60-200",
  ).toBeGreaterThanOrEqual(60);
  expect(
    ogDescription.length,
    "og:description length is within 60-200",
  ).toBeLessThanOrEqual(200);
  expect(
    ogDescription,
    "og:description is real opening prose, not the title or a placeholder",
  ).toContain("This seeded article verifies");
  expect(ogDescription, "og:description is never the title string").not.toBe(
    "Edge Inference Cost Curves",
  );

  expect(
    extractMetaContent(html, "og:type", "property"),
    "og:type is article",
  ).toBe("article");
  expect(
    extractMetaContent(html, "twitter:card", "name"),
    "twitter:card is summary_large_image",
  ).toBe("summary_large_image");
});

test("READ03-001 the head is derived per token not site-wide", async ({
  request,
}) => {
  test.setTimeout(120_000);

  // A second public token yields a second title — a site-wide default
  // would repeat the figures document's title here.
  const mcpResponse = await request.get(
    `${BASE_URL}/d/mcp-00000000-0000-4000-8000-b0000000000a`,
    { headers: { "user-agent": SLACKBOT_UA }, maxRedirects: 0 },
  );
  expect(mcpResponse.status(), "the mcp- document answers 200").toBe(200);
  const mcpHtml = await mcpResponse.text();
  const mcpTitle = extractMetaContent(mcpHtml, "og:title", "property");
  expect(mcpTitle, "the mcp- document-10 og:title is derived per token").toBe(
    "E2E Document 10 (libraries)",
  );
  expect(
    mcpTitle,
    "a second token must not repeat the figures document's title",
  ).not.toBe("Edge Inference Cost Curves");

  // The plain document unfurls with real prose, never the title.
  const plainResponse = await request.get(`${BASE_URL}/d/share-e2e-plain`, {
    headers: { "user-agent": SLACKBOT_UA },
    maxRedirects: 0,
  });
  expect(plainResponse.status(), "the plain document answers 200").toBe(200);
  const plainHtml = await plainResponse.text();

  const plainTitle = extractMetaContent(plainHtml, "og:title", "property");
  expect(plainTitle, "the plain document og:title is the locked literal").toBe(
    "Usage-based billing rollout",
  );

  const plainDescription =
    extractMetaContent(plainHtml, "og:description", "property") ?? "";
  expect(
    plainDescription.length,
    "the plain document og:description is at least 60 characters",
  ).toBeGreaterThanOrEqual(60);
  expect(
    plainDescription.startsWith("Seeded e2e document #11"),
    "the plain document og:description begins with the canonical opening line",
  ).toBe(true);
  expect(
    plainDescription,
    "the plain document og:description is never the title string",
  ).not.toBe("Usage-based billing rollout");
});

test("READ03-001 og:image is the versioned card URL and published time matches the page clock", async ({
  request,
}) => {
  test.setTimeout(120_000);

  const response = await request.get(`${BASE_URL}/d/share-e2e-figures`, {
    headers: { "user-agent": SLACKBOT_UA },
    maxRedirects: 0,
  });
  expect(response.status(), "the figures document answers 200").toBe(200);
  const html = await response.text();

  // The composed card URL is absolute, versioned, and never a raw asset.
  const ogImage = extractMetaContent(html, "og:image", "property");
  expect(ogImage, "og:image is present").toBeTruthy();
  const ogImageUrl = new URL(ogImage as string);
  expect(
    ogImageUrl.origin,
    "og:image is an absolute URL at the serving origin",
  ).toBe(BASE_URL);
  expect(
    ogImageUrl.pathname,
    "og:image is the composed card route, never a raw /assets/ address",
  ).toBe(`/d/share-e2e-figures/opengraph-image`);
  expect(
    ogImage as string,
    "og:image never names a raw /assets/ address",
  ).not.toContain("/assets/");

  // The version key equals the origin's projected updatedAt.
  const originResponse = await request.get(
    `${ORIGIN_URL}/article/share-e2e-figures`,
    { headers: { accept: "application/json" } },
  );
  expect(originResponse.status(), "the origin JSON answers 200").toBe(200);
  const originArticle = (await originResponse.json()) as {
    updatedAt?: string;
  };
  expect(
    originArticle.updatedAt,
    "the origin ArticleDoc projects an updatedAt (PLAT-010)",
  ).toBeTruthy();
  expect(
    ogImageUrl.searchParams.get("v"),
    "the og:image version key equals the origin updatedAt",
  ).toBe(originArticle.updatedAt);

  // og:url and rel=canonical are the same absolute page URL.
  const expectedPageUrl = `${BASE_URL}/d/share-e2e-figures`;
  expect(
    extractMetaContent(html, "og:url", "property"),
    "og:url is the absolute page URL",
  ).toBe(expectedPageUrl);
  const canonical =
    /<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i.exec(html);
  expect(
    canonical?.[1] ?? null,
    "rel=canonical is the same absolute page URL",
  ).toBe(expectedPageUrl);

  // article:published_time is byte-equal to the page's own <time datetime>.
  const publishedTime = extractMetaContent(
    html,
    "article:published_time",
    "property",
  );
  const pageDatetime = extractPageDatetime(html);
  expect(pageDatetime, "the page renders its own <time datetime>").toBeTruthy();
  expect(
    publishedTime,
    "article:published_time shares the page's clock (one source)",
  ).toBe(pageDatetime);
});

test("READ03-001 the hostile corpus never reaches the head", async ({
  request,
}) => {
  test.setTimeout(120_000);

  const response = await request.get(`${BASE_URL}/d/share-e2e-plain`, {
    headers: { "user-agent": SLACKBOT_UA },
    maxRedirects: 0,
  });
  expect(response.status(), "the plain document answers 200").toBe(200);
  const html = await response.text();

  expect(
    (html.match(/alert\(/g) ?? []).length,
    "the raw head carries zero hostile 'alert(' payloads",
  ).toBe(0);

  const ogTitle = extractMetaContent(html, "og:title", "property");
  expect(ogTitle, "og:title is present on the hostile-corpus document").toBe(
    "Usage-based billing rollout",
  );

  const ogDescription =
    extractMetaContent(html, "og:description", "property") ?? "";
  expect(
    ogDescription.length,
    "og:description is present with length >= 60",
  ).toBeGreaterThanOrEqual(60);
});

test("READ03-001 a never-minted token emits no unfurl head", async ({
  request,
}) => {
  test.setTimeout(120_000);

  const response = await request.get(`${BASE_URL}/d/share-e2e-neverminted`, {
    headers: { "user-agent": SLACKBOT_UA },
    maxRedirects: 0,
  });
  expect(
    response.status(),
    "a grammar-valid token with no document row answers 404",
  ).toBe(404);
  const html = await response.text();

  expect(
    countMeta(html, "og:title", "property"),
    "the withdrawn state fabricates zero og:title meta elements",
  ).toBe(0);
});
