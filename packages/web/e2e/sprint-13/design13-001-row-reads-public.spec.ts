import { expect, type Locator, type Page, test } from "@playwright/test";

import { databaseUrl, psqlRows, signIn } from "../sprint-10/library-world";

/**
 * DESIGN13-001 — a public Library row states `Public` beside its pip, in a
 * reserved gutter, fading in on settle.
 *
 * Real chromium over the held R5 search world (fixture
 * `share_audit_world_held`): the built vinext Worker on 127.0.0.1:8788, the
 * real Hono origin behind the device origin 127.0.0.1:14112, and READ-ONLY
 * psql over DATABASE_URL (holocron_test_s13_gate — 200 documents, 26 public).
 * The session is minted by the REAL /sign-in form (BetterAuth into real D1);
 * no cookie injection, no route interception, no addInitScript, no skips.
 *
 * Document 200 (`00000000-0000-4000-8000-b000000000c8`) is the toggle leg:
 * every run leaves it at `f|NULL` through the product's own row menu (or its
 * real /api/trpc/documents.unshare endpoint when the menu path is already
 * gone from the page). psql is SELECT-only everywhere in this lane.
 */

const DOC_200 = "00000000-0000-4000-8000-b000000000c8";
const CELL_WHERE =
  "is_public and category='research' and research_type='deep' and status='published'";
const CELL_URL = "/library?category=research&type=deep&status=published";
const PRIVATE_WORDS = ["Private", "Unshared", "Not public"];

test.use({ viewport: { width: 1440, height: 1000 } });

type PulseRecord = { t: number; pulsing: string | null; text: string };

function psqlScalar(sql: string): string {
  const rows = psqlRows(databaseUrl(), sql);
  const value = rows[0]?.[0];
  if (value === undefined) {
    throw new Error(
      `the Postgres oracle returned no row for: ${sql} (fail-closed)`,
    );
  }
  return value;
}

function allPublicIds(): string[] {
  return psqlRows(
    databaseUrl(),
    "select id from documents where is_public order by id",
  ).map((row) => row[0]);
}

function cellPublicIds(): string[] {
  return psqlRows(
    databaseUrl(),
    `select id from documents where ${CELL_WHERE} order by id`,
  ).map((row) => row[0]);
}

function doc200State(): string {
  const rows = psqlRows(
    databaseUrl(),
    `select is_public, coalesce(share_token,'NULL') from documents where id='${DOC_200}'`,
  );
  const state = rows[0]?.join("|");
  if (!state) {
    throw new Error(
      "the share-state oracle returned no row for document 200 (fail-closed)",
    );
  }
  return state;
}

function doc200Row(page: Page): Locator {
  return page.locator(
    `[data-testid="library-row"][data-document-id="${DOC_200}"]`,
  );
}

function pipOf(row: Locator): Locator {
  return row.locator('[data-share-affordance="pip"]');
}

function titleX(row: Locator): Promise<number> {
  return row
    .locator('a[href^="/library/"]')
    .boundingBox()
    .then((box) => {
      if (!box) {
        throw new Error(
          "the row's title link has no bounding box — it is not rendered",
        );
      }
      return box.x;
    });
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

async function waitForRowCount(page: Page, expected: number): Promise<Locator> {
  const rows = page.locator('[data-testid="library-row"]');
  await expect(rows).toHaveCount(expected);
  return rows;
}

async function countPublicPips(page: Page): Promise<number> {
  const texts = await page
    .locator('[data-share-affordance="pip"]')
    .allInnerTexts();
  return texts.filter((text) => text === "Public").length;
}

/**
 * Restore document 200 through the product, never through psql. The row menu
 * is the primary path; the product's real unshare endpoint is the fallback
 * (the same real wire LIB12-001's ensure-unshared helper rides). psql stays
 * SELECT-only everywhere in this lane.
 */
async function settledToUnshared(): Promise<boolean> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (doc200State() === "f|NULL") return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return doc200State() === "f|NULL";
}

async function restoreDoc200(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 3 && doc200State() !== "f|NULL"; attempt++) {
    const row = doc200Row(page);
    if (await row.isVisible().catch(() => false)) {
      try {
        const menu = await openRowMenu(row);
        const labels = await menuLabels(menu);
        const action = labels.includes("Unshare") ? "Unshare" : "Share";
        await menu.getByRole("menuitem", { name: action, exact: true }).click();
      } catch (error) {
        console.log(
          `restoreDoc200: the row menu path failed (${String(error).slice(0, 200)}); falling back to the real unshare endpoint`,
        );
      }
      if (await settledToUnshared()) return;
    }
    const response = await page.request.post("/api/trpc/documents.unshare", {
      data: { id: DOC_200 },
      headers: { "content-type": "application/json" },
    });
    expect(
      response.status(),
      `restore unshare answered ${response.status()}: ${(await response.text()).slice(0, 300)}`,
    ).toBe(200);
    if (await settledToUnshared()) return;
  }
  expect(doc200State(), "document 200 restored to f|NULL").toBe("f|NULL");
}

test("DESIGN13-001 AC-1 every public row in the archive states Public, and that set is exactly Postgres's 26", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const expected = allPublicIds();
  expect(expected, "the R5 world holds 26 public documents").toHaveLength(26);

  await signIn(page);
  await page.goto("/library?share=shared");
  await expect(page.locator('[data-testid="library-result-count"]')).toHaveText(
    "26 documents",
  );
  const rows = await waitForRowCount(page, 26);

  const seen: string[] = [];
  for (let index = 0; index < 26; index++) {
    const row = rows.nth(index);
    const pip = pipOf(row);
    await expect(pip).toHaveCount(1);
    expect(
      await pip.innerText(),
      "the shared row's pip states the word in visible text",
    ).toBe("Public");
    const id = await row.getAttribute("data-document-id");
    expect(id, "the row carries its document id").toBeTruthy();
    seen.push(id ?? "");
  }

  const everyPipText = await page
    .locator('[data-share-affordance="pip"]')
    .allInnerTexts();
  for (const text of everyPipText) {
    expect(
      PRIVATE_WORDS,
      `no pip may print a private word, found "${text}"`,
    ).not.toContain(text);
  }

  seen.sort();
  expect(seen, "the rows reading Public are exactly psql's public ids").toEqual(
    expected,
  );
});

test("DESIGN13-001 AC-2 in the research-deep-published cell exactly 7 of 35 rows read Public, word and aria agree, and titles share one left edge", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const expected = cellPublicIds();
  expect(expected, "the cell holds 7 public documents").toHaveLength(7);

  await signIn(page);
  await page.goto(CELL_URL);
  await expect(page.locator('[data-testid="library-result-count"]')).toHaveText(
    "35 documents",
  );
  const rows = await waitForRowCount(page, 35);

  const publicIds: string[] = [];
  const unsharedCount = { n: 0 };
  const xs: number[] = [];

  for (let index = 0; index < 35; index++) {
    const row = rows.nth(index);
    const pip = pipOf(row);
    await expect(pip, "exactly one pip per row").toHaveCount(1);

    const text = await pip.innerText();
    const aria = await pip.getAttribute("aria-label");
    const id = (await row.getAttribute("data-document-id")) ?? "";

    if (aria === "Shared") {
      expect(
        text,
        `the shared pip on ${id} states the word in visible text`,
      ).toBe("Public");
      publicIds.push(id);
      const word = pip.locator("span[aria-hidden='true']");
      await expect(word).toHaveCount(1);
      expect(await word.getAttribute("aria-hidden")).toBe("true");
      expect(await word.innerText()).toBe("Public");
    } else {
      expect(aria, `the empty pip on ${id} must be aria-label Unshared`).toBe(
        "Unshared",
      );
      expect(
        text,
        `an unshared row prints no word (found "${text}" on ${id})`,
      ).toBe("");
      unsharedCount.n += 1;
    }
    xs.push(await titleX(row));
  }

  expect(publicIds, "exactly 7 rows read Public").toHaveLength(7);
  expect(unsharedCount.n, "the other 28 pips are unshared").toBe(28);
  publicIds.sort();
  expect(publicIds, "the 7 ids are exactly psql's cell ids").toEqual(expected);

  const span = Math.max(...xs) - Math.min(...xs);
  expect(
    span,
    `the 35 title-link x values span ${span}px — the gutter is fixed`,
  ).toBeLessThanOrEqual(0.5);

  for (let index = 0; index < 35; index++) {
    const pip = pipOf(rows.nth(index));
    if ((await pip.innerText()) === "Public") {
      await expect(
        pip,
        "the accessible name stays exactly Shared (DESIGN12-002's pin)",
      ).toHaveAccessibleName("Shared");
    }
  }
});

test("DESIGN13-001 AC-3 sharing document 200 from its row turns it Public only after the write settles, with one pulse and no layout shift", async ({
  page,
}) => {
  test.setTimeout(240_000);
  try {
    await signIn(page);
    await page.goto(CELL_URL);
    await expect(
      page.locator('[data-testid="library-result-count"]'),
    ).toHaveText("35 documents");

    const row = doc200Row(page);
    await expect(row).toBeVisible();
    const pip = pipOf(row);
    await expect(pip).toHaveAttribute("aria-label", "Unshared");
    expect(await pip.innerText(), "document 200 starts with no word").toBe("");
    expect(doc200State()).toBe("f|NULL");

    let navigations = 0;
    const onNavigated = () => {
      navigations += 1;
    };
    page.on("framenavigated", onNavigated);
    const urlBefore = page.url();
    const xBefore = await titleX(row);

    await pip.evaluate((element) => {
      const pip = element as HTMLElement;
      const records: PulseRecord[] = [];
      (
        window as unknown as { __design13Pulse?: PulseRecord[] }
      ).__design13Pulse = records;
      new MutationObserver(() => {
        records.push({
          t: Date.now(),
          pulsing: pip.getAttribute("data-pulsing"),
          text: pip.innerText,
        });
      }).observe(pip, { attributes: true, childList: true, subtree: true });
    });

    let responseTime: number | null = null;
    const settled = page
      .waitForResponse(
        (response) => response.url().includes("documents.share"),
        { timeout: 15_000 },
      )
      .then((response) => {
        responseTime = Date.now();
        return response.status();
      });

    const menu = await openRowMenu(row);
    await menu.getByRole("menuitem", { name: "Share", exact: true }).click();
    const shareStatus = await settled;
    expect(shareStatus, "documents.share answered 200").toBe(200);
    expect(responseTime, "the share response was observed").not.toBeNull();

    const samples: { text: string; psql: string }[] = [];
    const deadline = Date.now() + 10_000;
    let text = "";
    while (Date.now() < deadline) {
      text = await pip.innerText();
      samples.push({
        text,
        psql: psqlScalar(
          `select is_public from documents where id='${DOC_200}'`,
        ),
      });
      if (text === "Public") break;
      await page.waitForTimeout(50);
    }
    expect(text, "the row states Public after the write settles").toBe(
      "Public",
    );

    const premature = samples.filter(
      (sample) => sample.text === "Public" && sample.psql === "f",
    );
    expect(
      premature,
      `no frame may read Public while psql reads f (${JSON.stringify(premature)})`,
    ).toHaveLength(0);
    expect(doc200State(), "psql agrees the write settled (t + token)").toMatch(
      /^t\|/,
    );

    expect(await countPublicPips(page), "rows reading Public").toBe(8);

    const pulseRecords = await page.evaluate(
      () =>
        (window as unknown as { __design13Pulse?: PulseRecord[] })
          .__design13Pulse ?? [],
    );
    const pulsing = pulseRecords.filter((record) => record.pulsing === "true");
    expect(
      pulsing,
      `exactly one pulse record, got ${JSON.stringify(pulseRecords)}`,
    ).toHaveLength(1);
    expect(
      pulsing[0].t,
      "the pulse fired at or after the documents.share response",
    ).toBeGreaterThanOrEqual(responseTime ?? 0);

    const xAfter = await titleX(row);
    expect(
      Math.abs(xAfter - xBefore),
      "the title never moves",
    ).toBeLessThanOrEqual(0.5);
    expect(navigations, "framenavigated count").toBe(0);
    expect(page.url()).toBe(urlBefore);

    const labels = await menuLabels(await openRowMenu(row));
    expect(labelCount(labels, "Unshare")).toBe(1);
    expect(labelCount(labels, "Share")).toBe(0);
    await page.keyboard.press("Escape");
  } finally {
    await restoreDoc200(page);
  }
});

test("DESIGN13-001 AC-4 unsharing document 200 removes the word, restores 7, and never prints a private label", async ({
  page,
}) => {
  test.setTimeout(240_000);
  try {
    await signIn(page);
    await page.goto(CELL_URL);
    await expect(
      page.locator('[data-testid="library-result-count"]'),
    ).toHaveText("35 documents");

    const row = doc200Row(page);
    await expect(row).toBeVisible();
    const pip = pipOf(row);

    // AC-3's leg: share document 200 from its row and wait for Public.
    const shareMenu = await openRowMenu(row);
    await shareMenu
      .getByRole("menuitem", { name: "Share", exact: true })
      .click();
    await expect(pip).toHaveText("Public", { timeout: 10_000 });
    expect(doc200State()).toMatch(/^t\|/);

    const trpcPaths: string[] = [];
    page.on("request", (request) => {
      const url = request.url();
      if (!url.includes("/api/trpc")) return;
      const parsed = new URL(url);
      trpcPaths.push(`${parsed.pathname}${parsed.search}`);
    });

    const xBefore = await titleX(row);
    const unshareMenu = await openRowMenu(row);
    await unshareMenu
      .getByRole("menuitem", { name: "Unshare", exact: true })
      .click();
    await expect(pip, "the unshare settles back onto the row").toHaveAttribute(
      "aria-label",
      "Unshared",
      { timeout: 10_000 },
    );

    expect(await pip.innerText(), "the word is gone, not hidden").toBe("");
    expect(
      await countPublicPips(page),
      "rows reading Public after the unshare",
    ).toBe(7);
    expect(doc200State(), "psql returns to f|NULL with the token cleared").toBe(
      "f|NULL",
    );
    const xAfter = await titleX(row);
    expect(
      Math.abs(xAfter - xBefore),
      "the title never moves",
    ).toBeLessThanOrEqual(0.5);
    expect(
      trpcPaths.filter((path) => path.includes("documents.unshare")),
      "exactly one real documents.unshare rode the /api/trpc wire",
    ).toHaveLength(1);

    const everyPipText = await page
      .locator('[data-share-affordance="pip"]')
      .allInnerTexts();
    for (const text of everyPipText) {
      expect(
        PRIVATE_WORDS,
        `no pip anywhere prints a private word, found "${text}"`,
      ).not.toContain(text);
    }
  } finally {
    await restoreDoc200(page);
  }
});
