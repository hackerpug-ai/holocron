import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

import {
  BASE_URL,
  databaseUrl,
  psqlRows,
  signIn,
} from "../sprint-10/library-world";

/**
 * DESIGN11-003 — the Library row title opens its document.
 *
 * Run on the sprint's held default world (SPRINT.md gate steps 1-4: private
 * Postgres 18 cluster on 55411, `E2E_SEED_MODE=full ... pnpm e2e:web
 * --no-playwright --hold`): real chromium over the built Worker
 * (127.0.0.1:8788), sign-in only through the real /sign-in form, the real
 * documents.list, and read-only psql as the row oracle. Every row fact the
 * other specs read (data-testid, data-document-id, span.line-clamp-1, the
 * kind badge, the More actions button) is re-proven unchanged here, because
 * sprint-07/09/10 read those selectors (AC-4).
 *
 * GATED LANE (sprint-07/08/09/10 precedent): collected only for its own
 * gated invocation against the held default world — the locked run command
 * on each AC of TASK-DESIGN11-003.
 */

/** Document 12 — rendered row 8, the reading-column target both flows click. */
const DOC_12 = "00000000-0000-4000-8000-b0000000000c";

/** Document 18 — rendered row 2, same title as document 12. */
const DOC_18 = "00000000-0000-4000-8000-b00000000012";

/** Absolute repo root (packages/web/e2e/sprint-11 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** This task's own evidence tree (screenshots required by every AC). */
const EVIDENCE_DIR = path.join(REPO_ROOT, ".tmp", "DESIGN11-003", "evidence");

function evidence(name: string): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  return path.join(EVIDENCE_DIR, name);
}

/** `select id, title from documents` — the Postgres row oracle. */
function pgTitles(): Map<string, string> {
  const rows = psqlRows(databaseUrl(), "select id, title from documents");
  return new Map(rows.map(([id, title]) => [id, title]));
}

/** Sign in through the real form, then open /library and wait for its rows. */
async function openLibrary(page: Page): Promise<void> {
  await signIn(page);
  await page.goto("/library");
  await expect(page.getByTestId("library-row").first()).toBeVisible();
}

/** The row's single title link — the one surface this task adds. */
function titleLink(row: ReturnType<Page["getByTestId"]>) {
  return row.locator('a[href^="/library/"]');
}

/** A required attribute, fail-closed when the product did not render it. */
async function requiredAttribute(
  element: ReturnType<ReturnType<Page["getByTestId"]>["locator"]>,
  name: string,
): Promise<string> {
  const value = await element.getAttribute(name);
  if (value === null) {
    throw new Error(`library-row is missing its ${name} attribute`);
  }
  return value;
}

test.use({ viewport: { width: 1440, height: 1000 } });

test("DESIGN11-003 every row title links to its own document", async ({
  page,
}) => {
  await openLibrary(page);
  const rowLocators = await page.getByTestId("library-row").all();
  expect(rowLocators.length, "the default world lists 19 documents").toBe(19);

  const titles = pgTitles();
  expect(titles.size).toBe(19);

  const hrefIds: string[] = [];
  for (const row of rowLocators) {
    const documentId = await requiredAttribute(row, "data-document-id");

    const link = titleLink(row);
    expect(await link.count(), "exactly one title link per row").toBe(1);
    expect(
      await link.locator("span.line-clamp-1").count(),
      "the link wraps the incumbent title span",
    ).toBe(1);

    const href = await requiredAttribute(link, "href");
    expect(href, "href is /library/ plus this row's own id").toBe(
      `/library/${documentId}`,
    );
    hrefIds.push(href.slice("/library/".length));

    expect(titles.has(documentId), "the href names a real Postgres id").toBe(
      true,
    );
    expect(
      (await link.innerText()).trim(),
      "link text is the Postgres title",
    ).toBe(titles.get(documentId));
  }

  const uniqueHrefIds = [...new Set(hrefIds)];
  expect(uniqueHrefIds.length).toBe(19);
  expect(
    [...uniqueHrefIds].sort(),
    "19 hrefs name the 19 Postgres ids",
  ).toEqual([...titles.keys()].sort());

  const row8Id = await rowLocators[7].getAttribute("data-document-id");
  expect(row8Id).toBe(DOC_12);
  expect(await titleLink(rowLocators[7]).getAttribute("href")).toBe(
    `/library/${DOC_12}`,
  );

  await page.screenshot({
    fullPage: true,
    path: evidence("ac1-every-row-title-links.png"),
  });
});

test("DESIGN11-003 clicking a row title opens that document", async ({
  context,
  page,
}) => {
  await openLibrary(page);
  const rows = page.getByTestId("library-row");
  await expect(rows).toHaveCount(19);

  await test.step("plain click opens row 8's document in the same tab", async () => {
    await titleLink(rows.nth(7)).click();
    await expect(page).toHaveURL(`${BASE_URL}/library/${DOC_12}`);
    expect(context.pages(), "a plain click never opens a tab").toHaveLength(1);
  });

  await test.step("plain click opens row 2's document in the same tab", async () => {
    await page.goto("/library");
    await expect(rows).toHaveCount(19);
    await titleLink(rows.nth(1)).click();
    await expect(page).toHaveURL(`${BASE_URL}/library/${DOC_18}`);
    expect(context.pages()).toHaveLength(1);
  });

  await test.step("ControlOrMeta click opens row 2's document in a new tab", async () => {
    await page.goto("/library");
    await expect(rows).toHaveCount(19);
    const newPagePromise = context.waitForEvent("page");
    await titleLink(rows.nth(1)).click({ modifiers: ["ControlOrMeta"] });
    const newPage = await newPagePromise;
    await expect(newPage).toHaveURL(`${BASE_URL}/library/${DOC_18}`);
    expect(
      context.pages(),
      "the modified click opened a second page",
    ).toHaveLength(2);
    await expect(page, "the Library itself stays put").toHaveURL(
      `${BASE_URL}/library`,
    );
    await expect(page.getByTestId("library-row")).toHaveCount(19);
  });

  await page.screenshot({
    fullPage: true,
    path: evidence("ac2-click-opens-document.png"),
  });
});

test("DESIGN11-003 keyboard reaches the title link with a visible focus ring", async ({
  page,
}) => {
  await openLibrary(page);
  await expect(page.getByTestId("library-row")).toHaveCount(19);

  // Tab until the row-8 title link itself is the active element (≤ 80).
  let focused = false;
  for (let presses = 1; presses <= 80 && !focused; presses += 1) {
    await page.keyboard.press("Tab");
    focused = await page.evaluate(
      (href) =>
        document.activeElement instanceof HTMLAnchorElement &&
        document.activeElement.getAttribute("href") === href,
      `/library/${DOC_12}`,
    );
  }
  expect(focused, "Tab reaches the row-8 title link within 80 presses").toBe(
    true,
  );

  // The focus indicator is drawn INSIDE the link's own box: ItemTitle's
  // line-clamp-1 overflow clips anything drawn outside it.
  const outline = await page.evaluate(() => {
    const element = document.activeElement;
    if (element === null) {
      throw new Error("nothing is focused — the Tab loop reported a lie");
    }
    const style = window.getComputedStyle(element);
    return {
      color: style.outlineColor,
      offset: style.outlineOffset,
      style: style.outlineStyle,
    };
  });
  expect(outline.style, "a solid ring, not outline-none").toBe("solid");
  expect(outline.color, "the dark --ring token").toBe("rgb(245, 166, 35)");
  expect(
    Number.parseFloat(outline.offset),
    "a negative offset draws the ring inside the box",
  ).toBeLessThan(0);

  await page.screenshot({ path: evidence("ac3-focus-ring.png") });

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${BASE_URL}/library/${DOC_12}`);
});

test("DESIGN11-003 the row contract other specs read is unchanged", async ({
  page,
}) => {
  await openLibrary(page);
  const rowLocators = await page.getByTestId("library-row").all();
  expect(rowLocators.length).toBe(19);

  const titles = pgTitles();
  const documentIds: string[] = [];
  for (const row of rowLocators) {
    expect(await row.getAttribute("data-testid")).toBe("library-row");
    const documentId = await requiredAttribute(row, "data-document-id");
    documentIds.push(documentId);

    const titleSpan = row.locator("span.line-clamp-1");
    expect(
      await titleSpan.count(),
      "sprint-09's title reader still finds the span",
    ).toBe(1);
    expect((await titleSpan.innerText()).trim()).toBe(titles.get(documentId));

    expect(
      await row.locator("span[class*='group/badge']").count(),
      "the kind badge survives",
    ).toBe(1);
    const moreButton = row.locator('button[aria-label="More actions"]');
    expect(await moreButton.count(), "the More actions button survives").toBe(
      1,
    );
    expect(
      await moreButton.evaluate((el) => el.closest("a") !== null),
      "More actions never nests inside an anchor",
    ).toBe(false);

    const link = titleLink(row);
    expect(await link.count()).toBe(1);
    expect(
      await link.locator("button, a").count(),
      "nothing interactive nests inside the title link",
    ).toBe(0);
  }

  const uniqueIds = [...new Set(documentIds)];
  expect(uniqueIds.length, "19 distinct document ids").toBe(19);
  expect(
    [...uniqueIds].sort(),
    "the rendered ids are the Postgres ids",
  ).toEqual([...titles.keys()].sort());

  expect(
    (await rowLocators[1].locator("span.line-clamp-1").innerText()).trim(),
    "row 2 is document 18",
  ).toBe("Edge Inference Cost Curves");
  expect(
    (await rowLocators[7].locator("span.line-clamp-1").innerText()).trim(),
    "row 8 is document 12",
  ).toBe("Edge Inference Cost Curves");

  await page.screenshot({
    fullPage: true,
    path: evidence("ac4-row-contract-unchanged.png"),
  });
});
