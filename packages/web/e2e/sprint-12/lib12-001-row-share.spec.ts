import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  canonicalShareUrl,
  DOC_19,
  databaseUrl,
  psqlRows,
  readShareToken,
  signIn,
} from "./share-world";

/**
 * LIB12-001 — the Library row's Share action mints a link and shows it
 * in place. Real chromium, real /sign-in, real documents.share /
 * documents.unshare, read-only psql. Document 19 only.
 */

const SHARE_URL_RE = /^https:\/\/docs\.holocrnlib\.com\/d\/mcp-[0-9a-f-]{36}$/;

test.use({ viewport: { width: 1440, height: 1000 } });

function docRow(page: Page): Locator {
  return page.locator(
    `[data-testid="library-row"][data-document-id="${DOC_19}"]`,
  );
}

function shareState(): string {
  const rows = psqlRows(
    databaseUrl(),
    `select is_public, coalesce(share_token,'NULL') from documents where id='${DOC_19}'`,
  );
  if (rows.length !== 1) {
    throw new Error(
      `share-state oracle returned ${rows.length} rows for document 19`,
    );
  }
  return `${rows[0][0]}|${rows[0][1]}`;
}

function publicTokenCount(): string {
  const rows = psqlRows(
    databaseUrl(),
    `select count(*) from documents where id='${DOC_19}' and is_public and share_token is not null`,
  );
  const value = rows[0]?.[0];
  if (value === undefined) {
    throw new Error("public-token count oracle returned no row");
  }
  return value;
}

async function ensureDoc19Unshared(page: Page): Promise<void> {
  const response = await page.request.post("/api/trpc/documents.unshare", {
    data: { id: DOC_19 },
    headers: { "content-type": "application/json" },
  });
  const body = await response.text();
  expect(response.status(), body.slice(0, 400)).toBe(200);
  expect(shareState()).toBe("f|NULL");
}

async function openArchive(page: Page): Promise<void> {
  await signIn(page);
  await page.goto("/library");
  await expect(page.locator('[data-testid="sign-in-form"]')).toHaveCount(0);
}

async function openInferenceSearch(page: Page): Promise<void> {
  await signIn(page);
  await page.goto("/library?q=inference");
  await expect(page.locator('[data-testid="sign-in-form"]')).toHaveCount(0);
}

async function openRowMenu(row: Locator): Promise<Locator> {
  await row.locator('button[aria-label="More actions"]').click();
  const menu = row.page().locator('[data-slot="dropdown-menu-content"]');
  await expect(menu).toBeVisible();
  return menu;
}

async function menuLabels(menu: Locator): Promise<string[]> {
  return menu
    .locator('[data-slot="dropdown-menu-item"]')
    .evaluateAll((els) =>
      els.map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim()),
    );
}

function labelCount(labels: string[], wanted: string): number {
  return labels.filter((label) => label === wanted).length;
}

async function clickMenuAction(row: Locator, name: "Share" | "Unshare") {
  const menu = await openRowMenu(row);
  await menu.getByRole("menuitem", { name, exact: true }).click();
}

async function readShareUrl(row: Locator): Promise<string> {
  const readout = row.locator("[data-share-url]");
  await expect(readout).toHaveCount(1, { timeout: 30_000 });
  const text = ((await readout.innerText()) ?? "").trim();
  const token = readShareToken(DOC_19);
  expect(
    token,
    `readout present while psql share_token is empty: ${text}`,
  ).not.toBeNull();
  expect(text).toBe(canonicalShareUrl(token ?? ""));
  expect(text).toHaveLength(70);
  expect(text).toMatch(SHARE_URL_RE);
  expect(text).not.toContain("share-e2e-revoked");
  await expect(readout).toHaveAttribute("data-share-url", text);
  return text;
}

test("LIB12-001 AC-1 the row's Share action mints a link and shows it in place with no navigation", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await openArchive(page);
  await ensureDoc19Unshared(page);

  const row = docRow(page);
  await expect(row).toBeVisible();
  const pip = row.locator('[data-share-affordance="pip"]');
  await expect(pip).toHaveAttribute("aria-label", "Unshared");
  await expect(row.locator("[data-share-url]")).toHaveCount(0);
  expect(shareState()).toBe("f|NULL");

  let navigations = 0;
  const onNavigated = () => {
    navigations += 1;
  };
  page.on("framenavigated", onNavigated);
  const urlBefore = page.url();

  await clickMenuAction(row, "Share");
  const rendered = await readShareUrl(row);

  expect(navigations, "framenavigated count").toBe(0);
  expect(page.url()).toBe(urlBefore);
  expect(rendered).toBe(canonicalShareUrl(readShareToken(DOC_19) ?? ""));
  await expect(pip).toHaveAttribute("aria-label", "Shared");
  page.off("framenavigated", onNavigated);
});

test("LIB12-001 AC-2 documents.search is not invalidated, so the merged URL survives on a search result row", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await openInferenceSearch(page);
  await ensureDoc19Unshared(page);
  await page.waitForLoadState("networkidle");

  const row = docRow(page);
  const visibleIds = await page
    .locator('[data-testid="library-row"]')
    .evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-document-id") ?? ""),
    );
  expect(
    visibleIds,
    `document 19 was not a search result for q=inference (rows: ${visibleIds.join(",") || "none"})`,
  ).toContain(DOC_19);

  const hits: string[] = [];
  const onRequest = (request: { url: () => string }) => {
    const url = request.url();
    if (!url.includes("/api/trpc")) return;
    const parsed = new URL(url);
    hits.push(`${parsed.pathname}${parsed.search}`);
  };
  page.on("request", onRequest);

  await clickMenuAction(row, "Share");
  const rendered = await readShareUrl(row);
  await page.waitForTimeout(3000);

  const shareIndex = hits.findIndex((path) => path.includes("documents.share"));
  expect(
    shareIndex,
    `trpc paths: ${hits.join(" | ") || "(empty)"}`,
  ).toBeGreaterThanOrEqual(0);
  expect(hits.filter((path) => path.includes("documents.share"))).toHaveLength(
    1,
  );
  const afterShare = hits.slice(shareIndex + 1);
  expect(
    afterShare.filter((path) => path.includes("documents.search")),
  ).toHaveLength(0);
  expect(
    hits.filter((path) => path.includes("documents.list")).length,
  ).toBeGreaterThanOrEqual(1);
  await expect(row.locator("[data-share-url]")).toHaveCount(1);
  await expect(row.locator("[data-share-url]")).toHaveText(rendered);
  expect(rendered).toHaveLength(70);
  page.off("request", onRequest);
});

test("LIB12-001 AC-3 Unshare removes the readout, Copy link and Open together and Postgres agrees", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await openArchive(page);
  await ensureDoc19Unshared(page);

  const row = docRow(page);
  await expect(row).toBeVisible();
  await clickMenuAction(row, "Share");
  await readShareUrl(row);

  await clickMenuAction(row, "Unshare");
  await expect(row.locator("[data-share-url]")).toHaveCount(0, {
    timeout: 30_000,
  });
  const pip = row.locator('[data-share-affordance="pip"]');
  await expect(pip).toHaveAttribute("aria-label", "Unshared");

  const labels = await menuLabels(await openRowMenu(row));
  expect(labelCount(labels, "Copy link")).toBe(0);
  expect(labelCount(labels, "Open")).toBe(0);
  expect(labelCount(labels, "Share")).toBe(1);
  expect(shareState()).toBe("f|NULL");
});

test("LIB12-001 AC-4 a re-share mints a fresh token and badge and readout move with Postgres in one window", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await openArchive(page);
  await ensureDoc19Unshared(page);

  const row = docRow(page);
  await expect(row).toBeVisible();
  await clickMenuAction(row, "Share");
  const readoutA = await readShareUrl(row);
  const tokenA = readShareToken(DOC_19);

  await clickMenuAction(row, "Unshare");
  await expect(row.locator("[data-share-url]")).toHaveCount(0, {
    timeout: 30_000,
  });
  expect(shareState()).toBe("f|NULL");

  await clickMenuAction(row, "Share");
  const readoutB = await readShareUrl(row);
  const tokenB = readShareToken(DOC_19);
  expect(readoutB).toMatch(SHARE_URL_RE);
  expect(readoutB).toHaveLength(70);
  expect(readoutB).not.toBe(readoutA);
  expect(tokenB).not.toBe(tokenA);
  expect(readoutB).toBe(canonicalShareUrl(tokenB ?? ""));
  expect(readoutA).not.toContain("share-e2e-revoked");
  expect(readoutB).not.toContain("share-e2e-revoked");
  expect(publicTokenCount()).toBe("1");
  await expect(row.locator('[data-share-affordance="pip"]')).toHaveAttribute(
    "aria-label",
    "Shared",
  );
  expect(readoutB.length).toBeGreaterThan(0);
});
