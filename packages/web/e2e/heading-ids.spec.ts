import { expect, test } from "@playwright/test";

/**
 * READ04-001 — live proof (TC-5/6/7, not ACs; no locked flow owns this
 * spec) that the ported `slugifyHeadingText`/`documentHeadings` module
 * (packages/web/lib/heading-slugs.ts) actually reaches the rendered page:
 * every h2-h6 on the built Worker's `/d/share-e2e-plain` carries a
 * non-empty id and a matching `HeadingAnchor`, no id or in-body fragment
 * href is ever empty, and every in-body jump-link fragment resolves to a
 * real heading via `document.getElementById`.
 *
 * System under test: the BUILT vinext Worker serving `/d/share-e2e-plain`
 * (document 11), carrying PLAT-008's character-class slug-divergence
 * corpus — at least 22 headings across h2/h3/h4, plus an in-body
 * `Jump to ...` paragraph of `[label](#Fragment)` links. Real TCP fetch
 * only; no route interception, no seeded cookies, no injected theme.
 */

test.describe("READ04-001 heading ids and anchors", () => {
  test("READ04-001 h2 through h6 all carry ids and anchors", async ({
    page,
  }) => {
    const response = await page.goto("/d/share-e2e-plain");
    expect(response?.status()).toBe(200);

    const headings = page.locator(
      ".typeset h2[id], .typeset h3[id], .typeset h4[id], .typeset h5[id], .typeset h6[id]",
    );
    const ids = await headings.evaluateAll((elements) =>
      elements.map((element) => element.id),
    );

    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id) => id.length > 0)).toBe(true);

    for (const id of ids) {
      // Every heading id has a matching HeadingAnchor `#id` self-link
      // rendered right beside it (DocumentBody's heading factory).
      const anchor = page.locator(`[id="${id}"] > a[href="#${id}"]`);
      await expect(anchor).toHaveCount(1);
    }

    expect(
      await page.locator(".typeset h3[id]").count(),
    ).toBeGreaterThanOrEqual(1);
    expect(
      await page.locator(".typeset h4[id]").count(),
    ).toBeGreaterThanOrEqual(1);
  });

  test("READ04-001 no empty ids and no dead anchors", async ({ page }) => {
    const response = await page.goto("/d/share-e2e-plain");
    expect(response?.status()).toBe(200);
    const html = await page.content();

    const headingIdMatches = [
      ...html.matchAll(/<h[2-6][^>]*\sid="([^"]*)"/g),
    ].map((match) => match[1] ?? "");
    expect(headingIdMatches.length).toBeGreaterThanOrEqual(22);
    expect(headingIdMatches.filter((id) => id === "")).toHaveLength(0);

    const emptyHrefCount = (html.match(/href="#"/g) ?? []).length;
    expect(emptyHrefCount).toBe(0);
  });

  test("READ04-001 in-body jump-link fragments resolve to real headings", async ({
    page,
  }) => {
    await page.goto("/d/share-e2e-plain");

    // Every in-body `#fragment` link EXCLUDING footnote refs/backrefs
    // (rendered by `Citation`, marked by their `<sup>` numeral — never a
    // plain fragment link) and citations (SourceList, outside `.typeset`).
    const fragmentLinks = page
      .locator(".typeset a[href^='#']")
      .filter({ hasNot: page.locator("sup") });
    const hrefs = await fragmentLinks.evaluateAll((elements) =>
      elements
        .map((element) => element.getAttribute("href") ?? "")
        .filter((href) => href.length > 1),
    );

    expect(hrefs.length).toBeGreaterThan(0);

    for (const href of hrefs) {
      const id = decodeURIComponent(href.slice(1));
      const resolved = await page.evaluate(
        (elementId) => document.getElementById(elementId) !== null,
        id,
      );
      expect(resolved, `fragment ${href} must resolve via getElementById`).toBe(
        true,
      );
    }
  });
});
