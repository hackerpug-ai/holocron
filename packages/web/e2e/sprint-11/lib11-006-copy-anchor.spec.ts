import { expect, type Page, test } from "@playwright/test";

/**
 * LIB11-006 — a heading anchor clicked in the operator's reading column also
 * writes the section's absolute link to the clipboard and confirms
 * `Link copied`, without adding client JS to DocumentBody or the public tree.
 *
 * Two real surfaces, one delegated listener:
 *
 *   AC-1/2/3 — the `Copy Anchor` story: the real DocumentScreen document
 *              state wrapped in the app's real <Toaster>, compiled by the
 *              REAL Storybook production build (`cd packages/web && pnpm
 *              sandbox:capture`) served at E2E_STORYBOOK_URL, story id
 *              resolved from the build's own index.json (never hardcoded).
 *   AC-4      — the held default world's public page /d/share-e2e-long
 *              (cookie-less) at E2E_BASE_URL: the anchor still navigates
 *              natively and the clipboard is untouched, because the listener
 *              lives only on the operator screen's root.
 *
 * The clipboard is REAL: each context grants `clipboard-read` /
 * `clipboard-write` for its own origin, the sentinel is seeded through
 * `navigator.clipboard.writeText` (a real write), and every read goes
 * through `navigator.clipboard.readText`. Fail-closed: the Storybook tests
 * refuse to run without E2E_STORYBOOK_URL.
 */

/** The clipboard's start signature — any AC that copies must overwrite it. */
const SENTINEL = "lib11-006-sentinel";

/** Document 18's headings the story renders, verbatim from the fixture. */
const LATENCY_HEADING = "Latency under batch load";
const MEMORY_HEADING = "Memory bandwidth: the quiet ceiling";
const ANATOMY_HEADING = "The anatomy of a throughput curve";

/** The slug DocumentBody renders for the third and fourth `##`. */
const LATENCY_SLUG = "latency-under-batch-load";
const MEMORY_SLUG = "memory-bandwidth-the-quiet-ceiling";

/** The anchor inside a heading — the one delegated-listener target. */
const ANCHOR_SELECTOR = 'a[aria-label="Link to this section"]';

type StoryIndexEntry = {
  id?: string;
  title?: string;
  name?: string;
};
type StoryIndex = { entries?: Record<string, StoryIndexEntry> };

/** Fail closed, naming the variable — a storybook test without a build
 * grades nothing. */
function requireStorybookBase(): string {
  const base = process.env.E2E_STORYBOOK_URL;
  if (!base) {
    throw new Error(
      "E2E_STORYBOOK_URL is unset — build the sandbox first " +
        "(cd packages/web && pnpm sandbox:capture), serve it " +
        "(python3 -m http.server 6106 --bind 127.0.0.1 --directory " +
        "packages/web/storybook-static) and re-run with " +
        "E2E_STORYBOOK_URL=http://127.0.0.1:6106. A run without the real " +
        "build is refused rather than graded against nothing.",
    );
  }
  return base.replace(/\/+$/, "");
}

/** The storybook id slug of a story name (spaces/punctuation → dashes). */
function storySlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Resolve a story id from the build's own index.json — by title and story
 * name, never a hardcoded id. Fails closed naming what the build carries. */
async function storyIdFor(
  base: string,
  storyTitle: string,
  storyName: string,
): Promise<string> {
  const response = await fetch(`${base}/index.json`);
  if (!response.ok) {
    throw new Error(
      `GET ${base}/index.json answered ${response.status} — the served ` +
        "storybook build is not reachable; re-run sandbox:capture and the " +
        "http.server before this lane",
    );
  }
  const index = (await response.json()) as StoryIndex;
  const entries = Object.values(index.entries ?? {});
  const wanted = `--${storySlug(storyName)}`;
  const match = entries.find(
    (entry) =>
      entry.title === storyTitle &&
      (entry.name === storyName ||
        (entry.id ?? "").endsWith(wanted) ||
        (entry.id ?? "") === `${storySlug(storyTitle)}${wanted}`),
  );
  if (!match?.id) {
    const carried = entries
      .filter((entry) => entry.title === storyTitle)
      .map((entry) => entry.name ?? entry.id ?? "<unnamed>");
    throw new Error(
      `storybook index.json carries no story "${storyName}" under ` +
        `"${storyTitle}" (found: [${carried.join(", ")}]) — the build is ` +
        `stale or the story was not authored; re-run pnpm sandbox:capture ` +
        `over the current source`,
    );
  }
  return match.id;
}

/** Open one `Screens/Document` story at 1440x1000 with a REAL clipboard:
 * permissions granted for the storybook origin, then the sentinel written
 * through the real API. The first assertion after this polls up to 30s for
 * the iframe's client-side render. */
async function openStoryWithSentinel(
  page: Page,
  base: string,
  storyName: string,
): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: base,
  });
  const id = await storyIdFor(base, "Screens/Document", storyName);
  await page.goto(
    `${base}/iframe.html?id=${encodeURIComponent(id)}&viewMode=story`,
  );
  await expect(
    page.getByTestId("document-reading-column"),
    "the story frame mounts the reading-column root",
  ).toHaveCount(1, { timeout: 30_000 });

  await page.bringToFront();
  await page.evaluate(
    (sentinel) => navigator.clipboard.writeText(sentinel),
    SENTINEL,
  );
  const seeded = await page.evaluate(() => navigator.clipboard.readText());
  expect(seeded, "the sentinel really is on the clipboard").toBe(SENTINEL);
}

/** The `h2` a scenario names, inside the typeset measure. */
function typesetHeading(page: Page, text: string) {
  return page.locator(".typeset h2").filter({ hasText: text });
}

/** Read the clipboard through the real API, focused. */
async function readClipboard(page: Page): Promise<string> {
  await page.bringToFront();
  return page.evaluate(() => navigator.clipboard.readText());
}

/** The storybook origin's absolute URL for a fragment, computed in the page
 * exactly as the product's listener is graded to build it. */
async function absoluteHref(page: Page, slug: string): Promise<string> {
  return page.evaluate(
    (fragment) => new URL(`#${fragment}`, location.href).href,
    slug,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// AC-1 — the anchor beside `Latency under batch load` copies and confirms
// ─────────────────────────────────────────────────────────────────────────────

test("LIB11-006 AC-1 a heading anchor in the operator column copies the section's absolute URL and confirms Link copied", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const base = requireStorybookBase();
  await openStoryWithSentinel(page, base, "Copy Anchor");

  const heading = typesetHeading(page, LATENCY_HEADING);
  await heading.scrollIntoViewIfNeeded();
  await heading.hover();
  await heading.locator(ANCHOR_SELECTOR).click();

  // No preventDefault: the native hash navigation still happens.
  const hash = await page.evaluate(() => location.hash);
  expect(hash, "the hash moved to the section").toBe(`#${LATENCY_SLUG}`);

  // The clipboard holds the section's ABSOLUTE URL, built from the anchor's
  // own href against the page the story iframe serves.
  const clipboard = await readClipboard(page);
  expect(clipboard).toBe(await absoluteHref(page, LATENCY_SLUG));

  // One `Link copied` toast, outside the measure.
  const toast = page
    .locator('[data-slot="toast"]')
    .filter({ hasText: "Link copied" });
  await expect(toast).toHaveCount(1);
  await expect(
    page.locator('.typeset [data-slot="toast"]'),
    "the toast never renders inside the typeset measure",
  ).toHaveCount(0);
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-2 — each anchor copies its own rendered slug
// ─────────────────────────────────────────────────────────────────────────────

test("LIB11-006 AC-2 each heading anchor copies its own DocumentBody slug", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const base = requireStorybookBase();
  await openStoryWithSentinel(page, base, "Copy Anchor");

  const heading = typesetHeading(page, MEMORY_HEADING);
  await heading.scrollIntoViewIfNeeded();
  await heading.hover();
  await heading.locator(ANCHOR_SELECTOR).click();

  // The fragment equals the h2 id DocumentBody RENDERED — read at runtime,
  // never re-slugified or hardcoded here.
  const renderedId = await page
    .locator(".typeset h2")
    .nth(3)
    .getAttribute("id");
  expect(renderedId, "the fourth h2 renders the memory-bandwidth slug").toBe(
    MEMORY_SLUG,
  );

  const clipboard = await readClipboard(page);
  expect(clipboard, "the clipboard carries the section link").toBe(
    await absoluteHref(page, renderedId ?? ""),
  );
  expect(clipboard.endsWith(`#${MEMORY_SLUG}`)).toBe(true);
  expect(clipboard, "each heading copies its own URL").not.toBe(
    await absoluteHref(page, LATENCY_SLUG),
  );

  const fragment = new URL(clipboard).hash;
  expect(fragment).not.toContain(":");
  expect(fragment).not.toContain(" ");
  expect(clipboard, "the clipboard is not empty").not.toBe("");
  expect(clipboard).not.toContain(SENTINEL);
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-3 — non-anchor clicks copy nothing
// ─────────────────────────────────────────────────────────────────────────────

test("LIB11-006 AC-3 clicks that are not a heading anchor copy nothing", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const base = requireStorybookBase();
  await openStoryWithSentinel(page, base, "Copy Anchor");

  // A paragraph's text…
  const paragraph = page.locator(".typeset p").first();
  await paragraph.scrollIntoViewIfNeeded();
  await paragraph.click();

  // …then a heading's TEXT, never its anchor (far-left of the heading box).
  const heading = typesetHeading(page, ANATOMY_HEADING);
  await heading.scrollIntoViewIfNeeded();
  await heading.click({ position: { x: 5, y: 10 } });

  expect(await readClipboard(page), "the sentinel survives both clicks").toBe(
    SENTINEL,
  );
  await expect(
    page.locator('[data-slot="toast"]').filter({ hasText: "Link copied" }),
  ).toHaveCount(0);
  expect(await page.evaluate(() => location.hash)).toBe("");
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-4 — the public page's anchor navigates but the tree gained no listener
// ─────────────────────────────────────────────────────────────────────────────

test("LIB11-006 AC-4 the public page's heading anchor still navigates but copies nothing", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const origin = baseURL ?? "http://127.0.0.1:8788";
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
    origin,
  });

  // Cookie-less on the held default world.
  await page.goto("/d/share-e2e-long");
  const typeset = page.locator(".typeset");
  await expect(typeset).toBeVisible({ timeout: 30_000 });

  await page.bringToFront();
  await page.evaluate(
    (sentinel) => navigator.clipboard.writeText(sentinel),
    SENTINEL,
  );

  const heading = typesetHeading(page, LATENCY_HEADING);
  await heading.scrollIntoViewIfNeeded();
  await heading.hover();
  await heading.locator(ANCHOR_SELECTOR).click();

  // Native anchor navigation, unbroken.
  await expect(page).toHaveURL(
    new RegExp(`/d/share-e2e-long#${LATENCY_SLUG}$`),
  );

  // No listener on the public tree: the clipboard still holds the sentinel.
  expect(await readClipboard(page)).toBe(SENTINEL);
  await expect(page.getByText("Link copied")).toHaveCount(0);
});
