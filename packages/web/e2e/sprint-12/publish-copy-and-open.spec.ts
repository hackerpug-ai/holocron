import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";

import {
  collectReadingMeasure,
  type ReadingMeasureEvidence,
} from "../fixtures/reading-measure";
import {
  CANONICAL_SHARE_PATH_RE,
  CANONICAL_SHARE_URL_RE,
  canonicalShareUrl,
  DOC_7,
  databaseUrl,
  FLOW_ARTIFACT_CORE,
  FLOW_ID_CORE,
  FLOW_PNG_CORE,
  psqlRows,
  readShareToken,
  readShareWorld,
  signIn,
} from "./share-world";

/**
 * E2E12-002 — the locked flow
 * UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page.
 *
 * One test, five legs. Sign in through the real form, unshare document 7
 * through documents.unshare, publish it from the library row, copy the
 * address, open the real public URL, and measure both reading columns with
 * sprint 11's ruler. Records are composed from what the run observed and
 * flushed before the late assertions.
 *
 * Document 7 only: 00000000-0000-4000-8000-b00000000007. The Postgres
 * oracle is SELECT-only. The clipboard grant is a real Chromium permission.
 */

if (
  FLOW_ID_CORE !==
  "UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page"
) {
  throw new Error("FLOW_ID_CORE drifted from the locked flow id");
}

const WORKER_ORIGIN = "http://127.0.0.1:8788";
const OPERATOR_ROOT = '[data-testid="document-reading-column"]';
const PUBLIC_ROOT = ".reading-column";
const SURFACE_TIMEOUT = 15_000;
const DESKTOP = { width: 1440, height: 1000 };
const PHONE = { width: 390, height: 844 };

const PIN_R1 =
  '"navigations_during_toggle": 0, "url_on_row_before": 0, "url_on_row_after": 1, "url_matches_canonical_shape": true';
const PIN_R2 =
  '"rendered_url_equals_postgres_url": true, "rendered_chars": 70, "truncated_1440": false, "truncated_390": false, "text_overflow": "clip", "selectable": true';
const PIN_R3 =
  '"clipboard_equals_rendered_url": true, "confirmations_visible": 1, "confirmation_text": "Link copied", "confirmation_under_revoked_write": 0, "clipboard_after_revoked_write": "unchanged"';
const PIN_R4 =
  '"new_tab_url_equals_rendered_url": true, "preview_route": false, "preview_param": false, "figures": {"public": 3, "operator": 3}, "decoded_public": 3';
const PIN_R5 =
  '"share_control_present": 1, "share_control_label": "Public link", "share_control_inside_reading_column": 0, "share_publicly_literal_page_wide": 0, "operator_only_controls_in_measure": 0, "interactive_inventories_identical": true';

type ReadoutGeometry = {
  scrollWidth: number;
  clientWidth: number;
  textOverflow: string;
  userSelect: string;
  inLabel: boolean;
  inMenu: boolean;
  text: string;
};

function flush(lines: string[]) {
  mkdirSync(path.dirname(FLOW_ARTIFACT_CORE), { recursive: true });
  writeFileSync(FLOW_ARTIFACT_CORE, `${lines.join("\n")}\n`);
}

function shareColumn(documentId: string): string {
  const rows = psqlRows(
    databaseUrl(),
    `select is_public, coalesce(share_token,'NULL') from documents where id='${documentId}'`,
  );
  if (rows.length !== 1) {
    throw new Error(
      `share-state oracle returned ${rows.length} rows for ${documentId}`,
    );
  }
  return `${rows[0]?.[0]}|${rows[0]?.[1]}`;
}

function docRow(page: Page): Locator {
  return page.locator(
    `[data-testid="library-row"][data-document-id="${DOC_7}"]`,
  );
}

async function pollCount(locator: Locator, wanted: number): Promise<number> {
  const deadline = Date.now() + SURFACE_TIMEOUT;
  let count = await locator.count();
  while (count !== wanted && Date.now() < deadline) {
    await locator.page().waitForTimeout(200);
    count = await locator.count();
  }
  return count;
}

async function openRowMenu(row: Locator): Promise<Locator> {
  await row.scrollIntoViewIfNeeded({ timeout: SURFACE_TIMEOUT });
  await row
    .locator('button[aria-label="More actions"]')
    .click({ timeout: SURFACE_TIMEOUT });
  const menu = row.page().locator('[data-slot="dropdown-menu-content"]');
  await expect(menu).toBeVisible({ timeout: SURFACE_TIMEOUT });
  return menu;
}

async function readGeometry(readout: Locator): Promise<ReadoutGeometry> {
  return readout.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      textOverflow: style.textOverflow,
      userSelect: style.userSelect,
      inLabel: el.closest("label") !== null,
      inMenu: el.closest('[role="menu"]') !== null,
      text: (el.textContent ?? "").trim(),
    };
  });
}

async function selectReadout(readout: Locator): Promise<string> {
  await readout.scrollIntoViewIfNeeded({ timeout: SURFACE_TIMEOUT });
  const page = readout.page();
  await readout.click({ timeout: SURFACE_TIMEOUT });
  let selected = await page.evaluate(
    () => window.getSelection()?.toString() ?? "",
  );
  if (selected.length > 0) return selected;
  await readout.click({ clickCount: 3, timeout: SURFACE_TIMEOUT });
  selected = await page.evaluate(() => window.getSelection()?.toString() ?? "");
  return selected;
}

function linkCopied(page: Page): Locator {
  return page.locator('[data-slot="toast"]').filter({ hasText: "Link copied" });
}

async function confirmationTitle(page: Page): Promise<string> {
  const title = page
    .locator('[data-slot="toast-title"]')
    .filter({ hasText: "Link copied" });
  if ((await title.count()) < 1) return "";
  return ((await title.first().textContent()) ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Drop clipboard-write. clipboard-read stays, so the previous text can still be read. */
async function revokeClipboardWrite(context: BrowserContext): Promise<void> {
  await context.clearPermissions();
  await context.grantPermissions(["clipboard-read"], { origin: WORKER_ORIGIN });
}

async function readClipboard(page: Page): Promise<string> {
  await page.bringToFront();
  return page.evaluate(() => navigator.clipboard.readText());
}

async function settleFigures(page: Page, root: string): Promise<void> {
  const figures = page.locator(`${root} .typeset figure`);
  const count = await figures.count();
  for (let index = 0; index < count; index += 1) {
    await figures
      .nth(index)
      .scrollIntoViewIfNeeded({ timeout: SURFACE_TIMEOUT });
  }
  const deadline = Date.now() + SURFACE_TIMEOUT;
  while (Date.now() < deadline) {
    const loaded = await page.evaluate((rootSelector) => {
      const typeset = document
        .querySelector(rootSelector)
        ?.querySelector(".typeset");
      if (!typeset) return -1;
      let decoded = 0;
      for (const img of typeset.querySelectorAll<HTMLImageElement>(
        "figure > button > img",
      )) {
        if (img.complete && img.naturalWidth > 0) decoded += 1;
      }
      return decoded;
    }, root);
    if (loaded === count && count > 0) return;
    await page.waitForTimeout(200);
  }
}

function operatorOnlyControls(page: Page, root: string): Promise<number> {
  return page.evaluate((rootSelector) => {
    const column = document.querySelector(rootSelector);
    if (!column) return -1;
    let extras = 0;
    extras += column.querySelectorAll('[role="switch"]').length;
    const text = column.textContent ?? "";
    if (text.includes("Share publicly")) extras += 1;
    if (text.includes("Ask about this")) extras += 1;
    return extras;
  }, root);
}

function inventoriesMatch(
  operator: ReadingMeasureEvidence,
  stranger: ReadingMeasureEvidence,
): boolean {
  if (operator.sweptElements < 1 || stranger.sweptElements < 1) return false;
  return (
    operator.interactive.headingAnchor === stranger.interactive.headingAnchor &&
    operator.interactive.figureEnlarge === stranger.interactive.figureEnlarge &&
    operator.interactive.bodyLink === stranger.interactive.bodyLink &&
    operator.interactive.other === stranger.interactive.other
  );
}

test("UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const lines: string[] = [];
  const baseURL = process.env.E2E_BASE_URL;
  if (!baseURL) {
    throw new Error(
      "E2E_BASE_URL is unset — the locked run command supplies it",
    );
  }

  readShareWorld();

  const operatorContext = await browser.newContext({
    viewport: DESKTOP,
    baseURL,
  });
  await operatorContext.grantPermissions(
    ["clipboard-read", "clipboard-write"],
    {
      origin: WORKER_ORIGIN,
    },
  );
  const page = await operatorContext.newPage();

  let publicContext: BrowserContext | undefined;
  try {
    await test.step("sign in and unshare document 7 through the product", async () => {
      await signIn(page);
      await expect(page.locator('[data-testid="sign-in-form"]')).toHaveCount(0);
      const response = await page.request.post("/api/trpc/documents.unshare", {
        data: { id: DOC_7 },
        headers: { "content-type": "application/json" },
      });
      const body = await response.text();
      expect(response.status(), body.slice(0, 400)).toBe(200);
      expect(shareColumn(DOC_7)).toBe("f|NULL");
    });

    await test.step("open /library with the row unshared", async () => {
      await page.goto("/library");
      await expect(page.locator('[data-testid="sign-in-form"]')).toHaveCount(0);
      const row = docRow(page);
      await expect(row).toBeVisible({ timeout: SURFACE_TIMEOUT });
      await expect(
        row.locator('[data-share-affordance="pip"]'),
      ).toHaveAttribute("aria-label", "Unshared", { timeout: SURFACE_TIMEOUT });
      await expect(row.locator("[data-share-url]")).toHaveCount(0);
    });

    const row = docRow(page);
    const urlsBefore = await row.locator("[data-share-url]").count();
    let navigations = 0;
    const onNavigated = (frame: { url(): string }) => {
      if (frame === page.mainFrame()) navigations += 1;
    };
    page.on("framenavigated", onNavigated);
    const urlBeforeToggle = page.url();
    await test.step("click Share and wait for the row readout", async () => {
      const menu = await openRowMenu(row);
      await menu
        .getByRole("menuitem", { name: "Share", exact: true })
        .click({ timeout: SURFACE_TIMEOUT });
      await pollCount(row.locator("[data-share-url]"), 1);
    });
    page.off("framenavigated", onNavigated);
    const urlAfterToggle = page.url();

    const readout = row.locator("[data-share-url]");
    const urlsAfter = await readout.count();
    const rendered =
      urlsAfter === 1 ? ((await readout.innerText()) ?? "").trim() : "";
    const token = readShareToken(DOC_7);
    const postgresUrl = token === null ? "" : canonicalShareUrl(token);
    const urlMatches = CANONICAL_SHARE_URL_RE.test(rendered);
    lines.push(
      `"navigations_during_toggle": ${navigations}, "url_on_row_before": ${urlsBefore}, "url_on_row_after": ${urlsAfter}, "url_matches_canonical_shape": ${urlMatches}`,
    );
    flush(lines);

    await page.setViewportSize(DESKTOP);
    const desktop =
      urlsAfter === 1 ? await readGeometry(readout) : emptyGeometry();
    const selectedDesktop = urlsAfter === 1 ? await selectReadout(readout) : "";
    await page.setViewportSize(PHONE);
    const phone =
      urlsAfter === 1 ? await readGeometry(readout) : emptyGeometry();
    const selectedPhone = urlsAfter === 1 ? await selectReadout(readout) : "";
    await page.setViewportSize(DESKTOP);

    const truncated1440 = desktop.scrollWidth > desktop.clientWidth + 1;
    const truncated390 = phone.scrollWidth > phone.clientWidth + 1;
    const textOverflow =
      desktop.textOverflow === phone.textOverflow
        ? desktop.textOverflow
        : `${desktop.textOverflow}|${phone.textOverflow}`;
    const selectable = selectedDesktop.length > 0 && selectedPhone.length > 0;
    const renderedEqualsPostgres =
      rendered.length > 0 && rendered === postgresUrl;
    lines.push(
      `"rendered_url_equals_postgres_url": ${renderedEqualsPostgres}, "rendered_chars": ${rendered.length}, "truncated_1440": ${truncated1440}, "truncated_390": ${truncated390}, "text_overflow": "${textOverflow}", "selectable": ${selectable}`,
    );
    flush(lines);

    await page.bringToFront();
    await page.evaluate(() => navigator.clipboard.writeText(""));
    const cleared = await readClipboard(page);
    const copyMenu = await openRowMenu(row);
    await copyMenu
      .getByRole("menuitem", { name: "Copy link", exact: true })
      .click({ timeout: SURFACE_TIMEOUT });
    const confirmationsVisible = await pollCount(linkCopied(page), 1);
    const confirmationText = await confirmationTitle(page);
    const clipboardAfterCopy = await readClipboard(page);

    const visibleBeforeRevoke = await linkCopied(page).count();
    await revokeClipboardWrite(operatorContext);
    const revokedMenu = await openRowMenu(row);
    await revokedMenu
      .getByRole("menuitem", { name: "Copy link", exact: true })
      .click({ timeout: SURFACE_TIMEOUT });
    const revokeDeadline = Date.now() + 3_000;
    let visibleAfterRevoke = await linkCopied(page).count();
    while (
      visibleAfterRevoke <= visibleBeforeRevoke &&
      Date.now() < revokeDeadline
    ) {
      await page.waitForTimeout(100);
      visibleAfterRevoke = await linkCopied(page).count();
    }
    const confirmationUnderRevoked = Math.max(
      0,
      visibleAfterRevoke - visibleBeforeRevoke,
    );
    const clipboardAfterRevoke = await readClipboard(page);
    const clipboardUnchanged =
      clipboardAfterCopy === rendered && clipboardAfterRevoke === rendered
        ? "unchanged"
        : "changed";
    const clipboardEquals =
      clipboardAfterCopy === rendered && rendered.length > 0;
    lines.push(
      `"clipboard_equals_rendered_url": ${clipboardEquals}, "confirmations_visible": ${confirmationsVisible}, "confirmation_text": "${confirmationText}", "confirmation_under_revoked_write": ${confirmationUnderRevoked}, "clipboard_after_revoked_write": "${clipboardUnchanged}"`,
    );
    flush(lines);

    const popupPromise = page.waitForEvent("popup", {
      timeout: SURFACE_TIMEOUT,
    });
    const openMenu = await openRowMenu(row);
    await openMenu
      .locator('[data-share-affordance="open"]')
      .click({ timeout: SURFACE_TIMEOUT });
    const popup = await popupPromise;
    await popup
      .waitForURL((url) => url.href !== "about:blank", {
        timeout: SURFACE_TIMEOUT,
      })
      .catch(() => undefined);
    const popupUrl = popup.url();
    await popup.close();

    let previewRoute = false;
    let previewParam = false;
    let popupPath = "";
    try {
      const parsed = new URL(popupUrl);
      popupPath = parsed.pathname;
      previewRoute = parsed.pathname.includes("preview");
      previewParam = parsed.searchParams.has("preview");
    } catch {
      previewRoute = true;
    }
    const newTabEquals = popupUrl === rendered;

    publicContext = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: DESKTOP,
      baseURL,
    });
    const publicPage = await publicContext.newPage();
    await publicPage.goto(`/d/${token ?? ""}`);
    await expect(publicPage.locator(PUBLIC_ROOT)).toBeVisible({
      timeout: SURFACE_TIMEOUT,
    });
    await settleFigures(publicPage, PUBLIC_ROOT);
    const publicMeasure = await publicPage.evaluate(
      collectReadingMeasure,
      PUBLIC_ROOT,
    );

    await page.goto(`/library/${DOC_7}`);
    await expect(page.locator(OPERATOR_ROOT)).toBeVisible({
      timeout: SURFACE_TIMEOUT,
    });
    await settleFigures(page, OPERATOR_ROOT);
    const operatorMeasure = await page.evaluate(
      collectReadingMeasure,
      OPERATOR_ROOT,
    );

    lines.push(
      `"new_tab_url_equals_rendered_url": ${newTabEquals}, "preview_route": ${previewRoute}, "preview_param": ${previewParam}, "figures": {"public": ${publicMeasure.figures}, "operator": ${operatorMeasure.figures}}, "decoded_public": ${publicMeasure.loadedFigures}`,
    );
    flush(lines);

    const switches = page.getByRole("switch");
    const shareControlPresent = await switches.count();
    let shareControlLabel = "";
    let shareControlInside = 0;
    if (shareControlPresent > 0) {
      shareControlLabel = await switches.first().evaluate((el) => {
        const labelledBy = el.getAttribute("aria-labelledby");
        if (labelledBy) {
          return labelledBy
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent ?? "")
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();
        }
        return (el.getAttribute("aria-label") ?? "")
          .replace(/\s+/g, " ")
          .trim();
      });
      const inColumn = await switches.first().evaluate((el) => {
        return el.closest('[data-testid="document-reading-column"]') !== null;
      });
      shareControlInside = inColumn ? 1 : 0;
    }
    const pageText = await page.evaluate(() => document.body.innerText);
    const sharePublicly = pageText.split("Share publicly").length - 1;
    const columnExtras = await operatorOnlyControls(page, OPERATOR_ROOT);
    const operatorOnly = columnExtras + operatorMeasure.interactive.other;
    const inventoriesIdentical = inventoriesMatch(
      operatorMeasure,
      publicMeasure,
    );
    lines.push(
      `"share_control_present": ${shareControlPresent}, "share_control_label": "${shareControlLabel}", "share_control_inside_reading_column": ${shareControlInside}, "share_publicly_literal_page_wide": ${sharePublicly}, "operator_only_controls_in_measure": ${operatorOnly}, "interactive_inventories_identical": ${inventoriesIdentical}`,
    );
    flush(lines);

    await page
      .locator('[data-share-surface="document-view"]')
      .scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      let node: HTMLElement | null = document.querySelector(
        '[data-testid="document-reading-column"]',
      );
      while (node) {
        node.scrollTop = 0;
        node = node.parentElement;
      }
      window.scrollTo(0, 0);
    });
    const operatorPng = await page.screenshot({ fullPage: true });
    const publicPng = await publicPage.screenshot({ fullPage: true });
    mkdirSync(path.dirname(FLOW_PNG_CORE), { recursive: true });
    const scratch = await publicContext.newPage();
    await scratch.setViewportSize({ width: 2880, height: 1000 });
    await scratch.setContent(
      `<body style="margin:0;display:flex;align-items:flex-start">` +
        `<img style="width:50%" src="data:image/png;base64,${operatorPng.toString("base64")}" alt="operator document page">` +
        `<img style="width:50%" src="data:image/png;base64,${publicPng.toString("base64")}" alt="public page">` +
        `</body>`,
    );
    await scratch.screenshot({ path: FLOW_PNG_CORE, fullPage: true });
    await scratch.close();

    expect(navigations, "framenavigated on the main frame").toBe(0);
    expect(urlAfterToggle).toBe(urlBeforeToggle);
    expect(urlsBefore).toBe(0);
    expect(urlsAfter).toBe(1);
    expect(urlMatches).toBe(true);
    expect(token, "readout present while share_token is NULL").not.toBeNull();
    expect(rendered).toBe(postgresUrl);
    expect(rendered).toHaveLength(70);
    expect(rendered).not.toContain("share-e2e-legacy");
    expect(lines[0]).toBe(PIN_R1);

    expect(renderedEqualsPostgres).toBe(true);
    expect(truncated1440).toBe(false);
    expect(truncated390).toBe(false);
    expect(desktop.textOverflow).toBe("clip");
    expect(phone.textOverflow).toBe("clip");
    expect(desktop.textOverflow).not.toBe("ellipsis");
    expect(phone.textOverflow).not.toBe("ellipsis");
    expect(desktop.inLabel).toBe(false);
    expect(phone.inLabel).toBe(false);
    expect(desktop.inMenu).toBe(false);
    expect(phone.inMenu).toBe(false);
    expect(desktop.userSelect).not.toBe("none");
    expect(phone.userSelect).not.toBe("none");
    expect(selectedDesktop.length).toBeGreaterThan(0);
    expect(selectedPhone.length).toBeGreaterThan(0);
    expect(selectable).toBe(true);
    expect(lines[1]).toBe(PIN_R2);

    expect(cleared).toBe("");
    expect(clipboardEquals).toBe(true);
    expect(clipboardAfterCopy).toBe(rendered);
    expect(confirmationsVisible).toBe(1);
    expect(confirmationText).toBe("Link copied");
    expect(confirmationUnderRevoked).toBe(0);
    expect(clipboardAfterRevoke).toBe(rendered);
    expect(clipboardUnchanged).toBe("unchanged");
    expect(lines[2]).toBe(PIN_R3);

    expect(newTabEquals).toBe(true);
    expect(popupUrl).toBe(rendered);
    expect(popupPath).toMatch(CANONICAL_SHARE_PATH_RE);
    expect(popupPath.includes("preview")).toBe(false);
    expect(popupPath.startsWith("/library/")).toBe(false);
    expect(previewRoute).toBe(false);
    expect(previewParam).toBe(false);
    expect(publicMeasure.figures).toBe(3);
    expect(publicMeasure.loadedFigures).toBe(3);
    expect(operatorMeasure.figures).toBe(3);
    expect(publicMeasure.figures).toBe(operatorMeasure.figures);
    expect(publicMeasure.sweptElements).toBeGreaterThan(0);
    expect(operatorMeasure.sweptElements).toBeGreaterThan(0);
    expect(lines[3]).toBe(PIN_R4);

    expect(shareControlPresent).toBe(1);
    expect(shareControlLabel).toBe("Public link");
    expect(shareControlInside).toBe(0);
    expect(sharePublicly).toBe(0);
    expect(operatorMeasure.interactive.other).toBe(0);
    expect(publicMeasure.interactive.other).toBe(0);
    expect(operatorOnly).toBe(0);
    expect(inventoriesIdentical).toBe(true);
    expect(lines[4]).toBe(PIN_R5);
  } finally {
    await publicContext?.close();
    await operatorContext.close();
  }
});

function emptyGeometry(): ReadoutGeometry {
  return {
    scrollWidth: 0,
    clientWidth: 0,
    textOverflow: "",
    userSelect: "none",
    inLabel: true,
    inMenu: true,
    text: "",
  };
}
