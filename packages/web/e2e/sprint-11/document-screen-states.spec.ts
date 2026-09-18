import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

/**
 * DESIGN11-001 — DocumentScreen's three states, proven on the two real
 * surfaces the task names:
 *
 *   AC-1 — the not-found state INSIDE THE OPERATOR SHELL, on the held default
 *          world (real chromium over the built vinext Worker at
 *          E2E_BASE_URL, a real /sign-in session in real D1). At wave A
 *          page.tsx still carries the getDocument stub, so every
 *          /library/<id> renders this state — the same state LIB11-003's
 *          not-found.tsx renders after wiring.
 *   AC-2/3/4 — the real DocumentScreen compiled by the REAL Storybook
 *          production build (`cd packages/web && pnpm sandbox:capture`)
 *          served at E2E_STORYBOOK_URL, story ids resolved from the build's
 *          own index.json (never hardcoded). Story args are authored props
 *          copied from the seed; the wired page on real device data is
 *          LIB11-003's states lane and the two locked flows (LIB11-004,
 *          LIB11-005), not this file.
 *
 * Fail-closed: the Storybook tests refuse to run without E2E_STORYBOOK_URL,
 * and every story resolution failure names the missing story and the stories
 * the build does carry under the title.
 */

/** The operator credential the harness bootstraps through the real form. */
const OPERATOR_EMAIL =
  process.env.E2E_OPERATOR_EMAIL?.trim() || "operator@holocron.local";
const OPERATOR_PASSWORD =
  process.env.E2E_OPERATOR_PASSWORD?.trim() || "holocron-e2e-operator";

/** Absolute repo root (packages/web/e2e/sprint-11 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** This task's evidence tree (screenshots land beside the RED/GREEN logs). */
const EVIDENCE_DIR = path.join(REPO_ROOT, ".tmp", "DESIGN11-001", "evidence");

/** The frame library-dc/09 copy, verbatim — never paraphrased here. */
const NOT_FOUND_TITLE = "No document with that id";
const NOT_FOUND_DESCRIPTION =
  "It may have been rebuilt under a new id by a later run.";
const INCUMBENT_NOT_FOUND_COPY = "This document could not be found.";

/** The reading measure the public grid resolves at desktop width (42rem). */
const MEASURE_PX = 672;
/** Sub-pixel layout rounding tolerance (reading-grid.spec.ts precedent). */
const PX_EPSILON = 0.5;

/** The five figcaptions document 12's body carries, in order. */
const EXPECTED_CAPTIONS = [
  "Seeded evaluation chart",
  "Recovery sequence",
  "Replica fan-out",
  "Publication timeline of the underlying research corpus",
  "Deployment topology referenced by the long-form evidence section",
];

/** Document 18's first four `##` headings, slugified, in order. */
const EXPECTED_LONG_HEADING_IDS = [
  "why-inference-cost-curves-decide-where-models-run",
  "the-anatomy-of-a-throughput-curve",
  "latency-under-batch-load",
  "memory-bandwidth-the-quiet-ceiling",
];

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

/** Open one story of `Screens/Document` at the scenario's 1440x1000. The
 * first assertion after this polls up to 30s for the iframe's client-side
 * render. */
async function openStory(
  page: Page,
  base: string,
  storyName: string,
): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const id = await storyIdFor(base, "Screens/Document", storyName);
  await page.goto(
    `${base}/iframe.html?id=${encodeURIComponent(id)}&viewMode=story`,
  );
}

/** The scenario's required screenshot evidence, beside the run logs. */
async function capture(page: Page, name: string): Promise<void> {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const file = path.join(EVIDENCE_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  await test.info().attach(name, { contentType: "image/png", path: file });
}

/** The .typeset the composition asserts on — the DIRECT grid child. */
function typeset(page: Page) {
  return page.locator('[data-testid="document-reading-column"] > .typeset');
}

// ─────────────────────────────────────────────────────────────────────────────
// AC-1 — not-found inside the operator shell (held default world)
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN11-001 not-found state inside the shell", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });

  // The real /sign-in form — the session cookie is minted by BetterAuth
  // into real D1; no cookie injection anywhere in this file.
  await page.goto("/sign-in");
  const form = page.getByTestId("sign-in-form");
  await expect(
    form,
    "sign-in form is the governed product target",
  ).toBeVisible();
  await form.getByLabel("Email").fill(OPERATOR_EMAIL);
  await form.getByLabel("Password").fill(OPERATOR_PASSWORD);
  await form.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname === "/chats");

  const cases = [
    [
      "an id no documents row carries",
      "/library/00000000-0000-4000-8000-b000000000ff",
    ],
    ["a malformed id", "/library/not-a-document-id"],
  ] as const;

  for (const [label, pathname] of cases) {
    await test.step(`${label} renders EmptyState's not-found variant`, async () => {
      await page.goto(pathname);
      const empty = page.getByTestId("empty-state-not-found");
      await expect(
        empty,
        "EmptyState's not-found variant is the named surface",
      ).toHaveCount(1);
      await expect(empty).toContainText(NOT_FOUND_TITLE);
      await expect(empty).toContainText(NOT_FOUND_DESCRIPTION);

      const back = page.getByRole("link", { name: "Back to the Library" });
      await expect(
        back,
        "the way back is a real link, not a no-op button",
      ).toHaveCount(1);
      await expect(back).toHaveAttribute("href", "/library");

      // Inside the shell: the visible Primary nav marks Library current.
      const rail = page.locator('nav[aria-label="Primary"]').filter({
        visible: true,
      });
      await expect(rail).toHaveCount(1);
      const current = rail.locator('[aria-current="page"]');
      await expect(current).toHaveCount(1);
      await expect(current).toContainText("Library");

      // must_not_observe
      await expect(
        page.getByText(INCUMBENT_NOT_FOUND_COPY),
        "the incumbent hand-rolled copy is gone",
      ).toHaveCount(0);
      await expect(page.locator(".typeset")).toHaveCount(0);
      await expect(page.locator(".reading-title")).toHaveCount(0);
      await expect(
        page.getByText("Edge Inference Cost Curves"),
        "no document fragment leaks into the not-found state",
      ).toHaveCount(0);

      await capture(page, `ac1-not-found-${pathname.split("/").pop()}`);
    });
  }

  await page.getByRole("link", { name: "Back to the Library" }).click();
  await page.waitForURL((url) => url.pathname === "/library");
  await expect(
    page.getByTestId("library-row"),
    "the link returns him to the 19-row Library",
  ).toHaveCount(19);
  await capture(page, "ac1-back-to-library");
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-2 — the public reading-column composition (Storybook build)
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN11-001 document state composition in the Storybook build", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const base = requireStorybookBase();

  // ── case 1: the `Document` story (document 12, five figures) ──────────
  await openStory(page, base, "Document");
  const column = page.getByTestId("document-reading-column");
  await expect(
    column,
    "the story frame mounts the reading-column root",
  ).toHaveCount(1, { timeout: 30_000 });
  await expect(column).toHaveClass(/reading-column/);
  const rootBox = await column.boundingBox();
  expect(
    rootBox?.width,
    "no max-width wrapper: the column fills the 1440px story frame",
  ).toBeGreaterThanOrEqual(1300);

  const body = typeset(page);
  await expect(
    body,
    "DocumentBody's .typeset is the DIRECT child the grid scopes to",
  ).toHaveCount(1);
  const bodyDisplay = await body.evaluate((el) => getComputedStyle(el).display);
  expect(
    bodyDisplay,
    "tokens.css .reading-column > .typeset applies the named-track grid",
  ).toBe("grid");

  await expect(
    page.locator(".reading-measure-pad h1.reading-title"),
    "the title sits in .reading-measure-pad above the band",
  ).toHaveText("Edge Inference Cost Curves");

  const band = page.locator("[data-provenance-band]");
  await expect(band).toHaveCount(1);
  const bandText = (await band.textContent()) ?? "";
  expect(bandText).toContain("Holocron");
  expect(bandText).toContain("2 min · 328 words");
  expect(bandText).toContain("ai-roi");
  await expect(
    band.getByRole("button"),
    "the band carries no action — ShareControl is unmounted",
  ).toHaveCount(0);
  await expect(band.locator('[role="switch"]')).toHaveCount(0);

  // Scroll every figure into view, then poll until all five decode.
  const figures = body.locator("figure");
  await expect(figures).toHaveCount(5);
  for (const figure of await figures.all()) {
    await figure.scrollIntoViewIfNeeded();
  }
  await expect
    .poll(
      async () =>
        body.locator("figure > button > img").evaluateAll(
          (imgs) =>
            imgs.filter((el) => {
              const img = el as HTMLImageElement;
              return img.naturalWidth > 0 && img.complete;
            }).length,
        ),
      { message: "all five figures decode in chromium" },
    )
    .toBe(5);
  const captions = await body.locator("figure figcaption").allTextContents();
  expect(captions).toEqual(EXPECTED_CAPTIONS);

  const secondParagraphWidth = await body
    .locator(":scope > p")
    .nth(1)
    .evaluate((el) => el.getBoundingClientRect().width);
  expect(
    Math.abs(secondParagraphWidth - MEASURE_PX),
    `the second body paragraph sits on the ${MEASURE_PX}px measure track`,
  ).toBeLessThanOrEqual(PX_EPSILON);

  const wide = body.locator("figure[data-full-bleed]");
  await expect(wide).toHaveCount(1);
  const wideBox = await wide.boundingBox();
  expect(
    wideBox?.width,
    "the one authored #wide figure breaks out past the measure",
  ).toBeGreaterThan(MEASURE_PX);

  // must_not_observe
  await expect(
    page.getByText("(image unavailable)"),
    "every figure resolves to real bytes",
  ).toHaveCount(0);
  await expect(
    page.getByText("Share publicly"),
    "no share label in or out of the band",
  ).toHaveCount(0);

  await capture(page, "ac2-document");

  // ── case 2: the `Document Long` story (document 18, lines 1-24) ───────
  await openStory(page, base, "Document Long");
  const longBody = typeset(page);
  await expect(longBody).toHaveCount(1, { timeout: 30_000 });
  const longDisplay = await longBody.evaluate(
    (el) => getComputedStyle(el).display,
  );
  expect(longDisplay).toBe("grid");

  const headingIds = await longBody
    .locator("h2[id]")
    .evaluateAll((headings) => headings.map((h) => h.id));
  expect(headingIds).toEqual(EXPECTED_LONG_HEADING_IDS);

  await expect(
    longBody.locator("figure"),
    "a document with no images renders no figure slot",
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Sources", exact: true }),
    "no footnotes stored → no empty Sources section",
  ).toHaveCount(0);
  await expect(
    page.locator("[data-document-outline]"),
    "DocumentScreen mounts no TableOfContents",
  ).toHaveCount(0);

  await capture(page, "ac2-document-long");
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-3 — nothing operator-only inside the measure (Storybook build)
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN11-001 nothing operator-only inside the measure", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const base = requireStorybookBase();
  await openStory(page, base, "Document");
  const body = typeset(page);
  await expect(body).toHaveCount(1, { timeout: 30_000 });

  const census = await body.evaluate((el) => ({
    interactive: el.querySelectorAll("a[href], button").length,
    headingAnchors: el.querySelectorAll('a[aria-label="Link to this section"]')
      .length,
    enlargeButtons: el.querySelectorAll("button[popovertarget]").length,
    bodyLinks: el.querySelectorAll(
      'a[href]:not([aria-label="Link to this section"])',
    ).length,
    badges: el.querySelectorAll('[data-slot="badge"]').length,
  }));
  expect(
    census,
    "the .typeset census equals /d/share-e2e-figures: 5 anchors, " +
      "5 figure-enlarge buttons, 1 body link, nothing else",
  ).toEqual({
    interactive: 11,
    headingAnchors: 5,
    enlargeButtons: 5,
    bodyLinks: 1,
    badges: 0,
  });

  await expect(
    page.locator('[role="switch"]'),
    "no switch anywhere in the frame",
  ).toHaveCount(0);
  await expect(page.getByText("Share publicly")).toHaveCount(0);
  await expect(
    page.getByText("Anyone with the link can read this."),
  ).toHaveCount(0);

  // Drag-select one sentence of the paragraph under `Long-form evidence`
  // with the real mouse — the incumbent screen floated AskAboutThis there.
  const paragraph = body.locator("h2#long-form-evidence + p");
  await expect(paragraph).toHaveCount(1);
  await paragraph.scrollIntoViewIfNeeded();
  const box = await paragraph.boundingBox();
  if (!box) throw new Error("the Long-form evidence paragraph has no box");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 12, y);
  await page.mouse.down();
  await page.mouse.move(box.x + Math.min(box.width - 12, 260), y, {
    steps: 8,
  });
  await page.mouse.up();

  await expect(
    page.getByRole("button", { name: "Ask about this" }),
    "AskAboutThis is unmounted, not hidden — a selection floats nothing",
  ).toHaveCount(0);

  await capture(page, "ac3-after-selection");
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-4 — the device-unreachable states (Storybook build)
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN11-001 device-unreachable states in the Storybook build", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const base = requireStorybookBase();

  // ── asleep: the banner alone, one Retry ────────────────────────────────
  await openStory(page, base, "Device Asleep");
  const asleep = page.locator(
    '[data-testid="device-unreachable-banner"][data-state="asleep"]',
  );
  await expect(asleep).toHaveCount(1, { timeout: 30_000 });
  await expect(asleep).toContainText("your holocron is asleep");
  await expect(asleep).toContainText(
    "Everything here needs the device. Nothing has been lost.",
  );
  const retry = asleep.getByTestId("device-retry");
  await expect(retry).toHaveCount(1);
  await expect(retry).toHaveText("Retry");

  await expect(page.locator(".typeset")).toHaveCount(0);
  await expect(page.locator(".reading-title")).toHaveCount(0);
  await expect(page.locator("[data-provenance-band]")).toHaveCount(0);
  await expect(
    page.getByText(NOT_FOUND_TITLE),
    "a disconnected device never reads as a missing document",
  ).toHaveCount(0);

  await capture(page, "ac4-device-asleep");

  // ── unauthorized: the banner alone, sign-in link, NO Retry ─────────────
  await openStory(page, base, "Device Unauthorized");
  const unauthorized = page.locator(
    '[data-testid="device-unreachable-banner"][data-state="unauthorized"]',
  );
  await expect(unauthorized).toHaveCount(1, { timeout: 30_000 });
  await expect(unauthorized).toContainText(
    "your holocron is asking you to sign in again",
  );
  const signIn = unauthorized.getByTestId("device-sign-in");
  await expect(signIn).toHaveCount(1);
  await expect(signIn).toHaveText("Sign in again");
  expect(
    await signIn.evaluate((el) => el.tagName),
    "the unauthorized action is a real anchor to /sign-in",
  ).toBe("A");
  await expect(signIn).toHaveAttribute("href", "/sign-in");

  await expect(
    page.getByTestId("device-retry"),
    "a Retry cannot fix refused credentials",
  ).toHaveCount(0);
  await expect(page.locator(".typeset")).toHaveCount(0);
  await expect(page.locator(".reading-title")).toHaveCount(0);

  await capture(page, "ac4-device-unauthorized");
});
