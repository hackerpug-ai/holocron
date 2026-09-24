import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

import { collectReadingMeasure } from "../fixtures/reading-measure";
import {
  canonicalShareUrl,
  DOC_7,
  DOC_19,
  databaseUrl,
  psqlRows,
  readShareToken,
  signIn,
} from "./share-world";

/**
 * LIB12-002 — the document route's Public link control lives in route
 * chrome, outside the reading column, seeded from the page's own byId
 * answer. Real chromium, real /sign-in, real documents.share, read-only
 * psql. Document 7 is read and never toggled. Every toggle binds document 19.
 */

const SHARE_URL_RE = /^https:\/\/docs\.holocrnlib\.com\/d\/mcp-[0-9a-f-]{36}$/;
const LEGACY_URL = "https://docs.holocrnlib.com/d/share-e2e-legacy";
const REVOCATION_COPY =
  "Anyone with the link can read this. Turning it off stops the link within 60 seconds.";
const COLUMN = '[data-testid="document-reading-column"]';
const SURFACE = '[data-share-surface="document-view"]';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

test.use({ viewport: { width: 1440, height: 1000 } });

function shareState(documentId: string): string {
  const rows = psqlRows(
    databaseUrl(),
    `select is_public, coalesce(share_token,'NULL') from documents where id='${documentId}'`,
  );
  if (rows.length !== 1) {
    throw new Error(
      `share-state oracle returned ${rows.length} rows for ${documentId}`,
    );
  }
  return `${rows[0][0]}|${rows[0][1]}`;
}

async function ensureDoc19Unshared(page: Page): Promise<void> {
  const response = await page.request.post("/api/trpc/documents.unshare", {
    data: { id: DOC_19 },
    headers: { "content-type": "application/json" },
  });
  const body = await response.text();
  expect(response.status(), body.slice(0, 400)).toBe(200);
  expect(shareState(DOC_19)).toBe("f|NULL");
}

async function openDocument(page: Page, documentId: string): Promise<void> {
  await signIn(page);
  await page.goto(`/library/${documentId}`);
  await expect(page.locator('[data-testid="sign-in-form"]')).toHaveCount(0);
  await expect(page.locator(COLUMN)).toBeVisible();
}

async function serverHtml(page: Page, documentId: string): Promise<string> {
  const response = await page.request.get(`/library/${documentId}`);
  const html = await response.text();
  expect(response.status(), html.slice(0, 400)).toBe(200);
  return html;
}

function literalCount(html: string, literal: string): number {
  return html.split(literal).length - 1;
}

test("LIB12-002 AC-1 the Public link control mounts in route chrome, outside the reading column", async ({
  page,
}) => {
  test.setTimeout(180_000);
  expect(shareState(DOC_7)).toBe("t|share-e2e-legacy");
  await openDocument(page, DOC_7);

  const switches = page.getByRole("switch");
  await expect(switches).toHaveCount(1);
  const sw = page.getByRole("switch", { name: "Public link", exact: true });
  await expect(sw).toHaveCount(1);
  await expect(sw).toHaveAccessibleName("Public link");

  const ancestor = await sw.evaluate(
    (el) => el.closest('[data-testid="document-reading-column"]') !== null,
  );
  expect(ancestor).toBe(false);

  await expect(page.locator(SURFACE)).toHaveCount(1);
  await expect(page.locator(`${COLUMN} [data-share-affordance]`)).toHaveCount(
    0,
  );
  await expect(page.getByText(REVOCATION_COPY)).toBeVisible();

  const switchId = await sw.getAttribute("id");
  expect(switchId).toBeTruthy();
  expect(switchId).not.toBe("share-toggle");

  const shot = path.join(
    REPO_ROOT,
    ".tmp",
    "LIB12-002",
    "ac-1-public-link.png",
  );
  mkdirSync(path.dirname(shot), { recursive: true });
  await page.screenshot({ path: shot });
});

test("LIB12-002 AC-2 the bar is seeded from the server page's own byId answer, so the URL is right at first paint", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const token = readShareToken(DOC_7);
  expect(token).toBe("share-e2e-legacy");
  const expected = canonicalShareUrl(token ?? "");
  expect(expected).toBe(LEGACY_URL);

  await signIn(page);
  const byId: string[] = [];
  const onRequest = (request: { url: () => string }) => {
    const url = request.url();
    if (url.includes("/api/trpc") && url.includes("documents.byId")) {
      byId.push(url);
    }
  };
  page.on("request", onRequest);
  await page.goto(`/library/${DOC_7}`);
  const readout = page.locator("[data-share-url]");
  await expect(readout).toHaveCount(1);
  page.off("request", onRequest);

  const text = ((await readout.evaluate((el) => el.textContent)) ?? "").trim();
  expect(text).toBe(expected);
  expect(text).not.toBe("");
  expect(text).not.toBe("undefined");
  expect(byId, byId.join(" | ") || "(none)").toHaveLength(0);

  const html = await serverHtml(page, DOC_7);
  expect(literalCount(html, LEGACY_URL)).toBeGreaterThanOrEqual(1);
});

test("LIB12-002 AC-2 an unshared document carries no share URL at first paint", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signIn(page);
  await ensureDoc19Unshared(page);
  await page.goto(`/library/${DOC_19}`);
  await expect(page.locator(COLUMN)).toBeVisible();

  const sw = page.getByRole("switch", { name: "Public link", exact: true });
  await expect(sw).toHaveCount(1);
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("[data-share-url]")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Copy link", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Open", exact: true }),
  ).toHaveCount(0);
  expect(shareState(DOC_19)).toBe("f|NULL");
});

test("LIB12-002 AC-3 toggling from the document view mints a link in place with no navigation", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signIn(page);
  await ensureDoc19Unshared(page);
  await page.goto(`/library/${DOC_19}`);
  await expect(page.locator(COLUMN)).toBeVisible();
  await expect(page.locator("[data-share-url]")).toHaveCount(0);

  let navigations = 0;
  const onNavigated = () => {
    navigations += 1;
  };
  page.on("framenavigated", onNavigated);
  const urlBefore = page.url();

  await page.getByRole("switch", { name: "Public link", exact: true }).click();
  const readout = page.locator("[data-share-url]");
  await expect(readout).toHaveCount(1, { timeout: 30_000 });

  const text = ((await readout.evaluate((el) => el.textContent)) ?? "").trim();
  const token = readShareToken(DOC_19);
  expect(
    token,
    `readout present while share_token is empty: ${text}`,
  ).not.toBeNull();
  expect(text).toBe(canonicalShareUrl(token ?? ""));
  expect(text).toHaveLength(70);
  expect(text).toMatch(SHARE_URL_RE);
  expect(text).not.toContain("share-e2e-revoked");
  expect(navigations, "framenavigated count").toBe(0);
  expect(page.url()).toBe(urlBefore);
  await expect(
    page.getByRole("button", { name: "Copy link", exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: "Open", exact: true }),
  ).toHaveCount(1);
  page.off("framenavigated", onNavigated);
});

test("LIB12-002 AC-4 sprint 11's reading column is unchanged and the forbidden literal stays at 0 page-wide", async ({
  page,
}) => {
  test.setTimeout(180_000);
  expect(shareState(DOC_7)).toBe("t|share-e2e-legacy");
  await openDocument(page, DOC_7);

  const figures = page.locator(`${COLUMN} .typeset figure`);
  const figureCount = await figures.count();
  for (let index = 0; index < figureCount; index += 1) {
    await figures.nth(index).scrollIntoViewIfNeeded();
  }
  await page.locator(COLUMN).evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });

  const measure = await page.evaluate(collectReadingMeasure, COLUMN);
  expect(measure.interactive.other).toBe(0);
  expect(measure.figures).toBe(3);
  expect(measure.sweptElements).toBeGreaterThan(0);

  const html = await serverHtml(page, DOC_7);
  expect(literalCount(html, "Share publicly")).toBe(0);
  expect(literalCount(html, "Public link")).toBeGreaterThanOrEqual(1);
});
