import { expect, test } from "@playwright/test";

import {
  countMeta,
  decodePngDimensions,
  extractMetaContent,
  fetchCardPng,
  PNG_SIGNATURE,
  resolveWorkerBaseUrl,
  SLACKBOT_UA,
  writeDeclaredArtifact,
} from "../fixtures/unfurl-head";

/**
 * READ03-005 AC-2 — the locked edge flow:
 * `UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking`.
 *
 * The figure-less document (share-e2e-plain — zero figures by pinned contract,
 * hostile and slug corpora included) still unfurls as a real card, never a bare
 * URL: og:title `Usage-based billing rollout` (the PLAT-011 retitle), an
 * og:description of at least 60 characters of genuine body prose beginning
 * `Seeded e2e document #11` that is never the title repeated, zero `alert(`
 * occurrences in the head, and exactly one og:image tag whose non-empty
 * absolute URL resolves to 200 image/png >1000 bytes at a 1200x630 IHDR. The
 * plain card bytes differ from the figures document's hero card, proving
 * variant selection is document-derived rather than one static site-wide image.
 * The rendered page still carries zero `<img` elements.
 *
 * The scenario's `absolute https` og:image literal is observable since EDGE-005
 * (Sprint 06): the managed harness binds `PUBLIC_DOCS_ORIGIN` into the
 * run-scoped .dev.vars, so the head names the canonical production origin. The
 * card URL stays derived from the head; only its ORIGIN is re-rooted onto the
 * serving base before fetching (servingUrl below) — the harness Worker serves
 * the bytes the literal names.
 *
 * The built Worker is served OUTSIDE Playwright on E2E_BASE_URL; nothing here
 * boots, restarts, or purges it, and the head is read from the RAW HTML of
 * request.get with a Slackbot user-agent — never a post-hydration DOM.
 */

const FLOW_ID =
  "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking";

const BASE_URL = resolveWorkerBaseUrl();

/**
 * Re-root an absolute head URL onto the serving base: the head advertises the
 * canonical origin (EDGE-005 binding) while the harness Worker (BASE_URL)
 * serves the bytes. Path and query are preserved byte-for-byte; only the
 * origin swaps.
 */
function servingUrl(absoluteUrl: string): string {
  const parsed = new URL(absoluteUrl);
  return `${BASE_URL}${parsed.pathname}${parsed.search}`;
}

test(FLOW_ID, async ({ request }) => {
  test.setTimeout(120_000);
  test.info().annotations.push({
    type: "scenario",
    description: "UC-READ-03",
  });

  // ── Gate step 14: the plain document's derived head ──────────────────────
  let plainHtml = "";
  let plainOgImageUrl = "";
  await test.step("gate step 14 — the figure-less document unfurls with real prose and zero leaked hostility", async () => {
    const response = await request.get(`${BASE_URL}/d/share-e2e-plain`, {
      headers: { "user-agent": SLACKBOT_UA },
      maxRedirects: 0,
    });
    expect(
      response.status(),
      "the plain document answers 200 to a crawler fetch",
    ).toBe(200);
    plainHtml = await response.text();

    expect(
      extractMetaContent(plainHtml, "og:title", "property"),
      "og:title is the locked literal (Usage-based billing rollout)",
    ).toBe("Usage-based billing rollout");

    const description =
      extractMetaContent(plainHtml, "og:description", "property") ?? "";
    expect(
      description.length,
      "og:description is at least 60 characters of real prose",
    ).toBeGreaterThanOrEqual(60);
    expect(
      description.startsWith("Seeded e2e document #11"),
      "og:description begins with the canonical opening line",
    ).toBe(true);
    expect(description, "og:description is never the title string").not.toBe(
      "Usage-based billing rollout",
    );

    expect(
      (plainHtml.match(/alert\(/g) ?? []).length,
      "the raw head carries zero hostile 'alert(' payloads",
    ).toBe(0);

    expect(
      countMeta(plainHtml, "og:image", "property"),
      "og:image occurs exactly once",
    ).toBe(1);
    const ogImage = extractMetaContent(plainHtml, "og:image", "property");
    expect(ogImage, "og:image is a non-empty value").toBeTruthy();
    plainOgImageUrl = ogImage as string;
    expect(
      new URL(plainOgImageUrl).protocol,
      "og:image is an absolute URL",
    ).toMatch(/^https?:/);
  });

  // ── Gate step 15: the single og:image resolves to a real 1200x630 PNG ────
  let plainCardBody: Buffer = Buffer.alloc(0);
  await test.step("gate step 15 — the single og:image resolves to a real 1200x630 PNG, never a 404", async () => {
    // The head names the canonical origin; the SERVING Worker answers it.
    const card = await fetchCardPng(request, servingUrl(plainOgImageUrl));
    expect(card.status, "the plain document's card answers 200").toBe(200);
    expect(
      card.contentType,
      "the plain document's card serves image/png",
    ).toMatch(/^image\/png/);
    expect(
      card.body.length,
      "the plain document's card body exceeds 1000 bytes",
    ).toBeGreaterThan(1000);
    expect(
      card.body.subarray(0, 8).equals(PNG_SIGNATURE),
      "the plain document's card body begins with the 8-byte PNG signature",
    ).toBe(true);
    const { width, height } = decodePngDimensions(card.body);
    expect(width, "the plain card IHDR width is exactly 1200").toBe(1200);
    expect(height, "the plain card IHDR height is exactly 630").toBe(630);
    plainCardBody = card.body;
  });

  // ── Gate step 15: the variant is document-derived, never one static image ─
  let figuresCardBody: Buffer = Buffer.alloc(0);
  // REDHAT CHG-015: CARDS-DIFFER is gate step 15's contract (16 is the
  // human-Preview visual of the no-hero composition).
  await test.step("gate step 15 — the plain card differs byte-for-byte from the figures hero card", async () => {
    // Name the figures document by its own derived title, then fetch the card
    // its head advertises: the comparison is against the figures hero card,
    // not arbitrary bytes.
    const figuresResponse = await request.get(
      `${BASE_URL}/d/share-e2e-figures`,
      {
        headers: { "user-agent": SLACKBOT_UA },
        maxRedirects: 0,
      },
    );
    expect(
      figuresResponse.status(),
      "the figures document answers 200 to a crawler fetch",
    ).toBe(200);
    const figuresHtml = await figuresResponse.text();
    expect(
      extractMetaContent(figuresHtml, "og:title", "property"),
      "the figures card is the figures document's hero card (Edge Inference Cost Curves)",
    ).toBe("Edge Inference Cost Curves");

    const figuresOgImage = extractMetaContent(
      figuresHtml,
      "og:image",
      "property",
    );
    expect(
      figuresOgImage,
      "the figures document advertises its own og:image",
    ).toBeTruthy();
    const figuresCard = await fetchCardPng(
      request,
      servingUrl(figuresOgImage as string),
    );
    expect(figuresCard.status, "the figures card answers 200").toBe(200);
    figuresCardBody = figuresCard.body;

    expect(
      Buffer.compare(plainCardBody, figuresCardBody),
      "the no-hero card differs byte-for-byte from the hero card (CARDS-DIFFER)",
    ).not.toBe(0);
  });

  // ── Gate step 14 (zero figures): the rendered page carries zero <img ─────
  await test.step("gate step 14 — the rendered page HTML carries exactly zero <img elements", async () => {
    expect(
      (plainHtml.match(/<img/g) ?? []).length,
      "the plain document's rendered HTML carries zero <img elements",
    ).toBe(0);
  });

  // ── The declared artifact: the captured no-hero card on green playback ───
  await test.step("captured card bytes land at the declared evidence path", async () => {
    const artifact = writeDeclaredArtifact(
      "FLOW-READ03-NO-FIGURE.png",
      plainCardBody,
    );
    test.info().annotations.push({
      type: "artifact",
      description: artifact,
    });
  });
});
