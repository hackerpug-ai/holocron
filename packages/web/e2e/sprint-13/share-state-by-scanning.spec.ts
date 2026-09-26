import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { expect, type Page, test } from "@playwright/test";

import { pickFilter, readCount, sameSet } from "../sprint-10/library-world";
import {
  appendRecord,
  databaseUrl,
  evidencePath,
  psqlRows,
  readShareAuditWorld,
  signIn,
} from "./share-audit-world";

/**
 * E2E13-002 — the sprint-13 core locked flow
 * `UC-SHARE-02/share-state-is-readable-by-scanning-and-the-public-set-is-
 * one-filter-a`, run in scenario order on the held R5 search world:
 *
 *   AC-1 — sign in through the real form, open /library at 1440x1000, read
 *          the first paint (50 rows, none public, `50 of 200 documents`),
 *          press Show more until it detaches (3 presses, 0 reloads, 0
 *          navigations), then read all 200 rendered rows in one $$eval —
 *          each row's data-document-id, its pip's aria-label, and whether
 *          the pip shows the visible word `Public`. The 26 rows reading
 *          `Public` are exactly Postgres's `is_public` ids (element for
 *          element after sorting, never counts alone), the first public
 *          row sits at rank 143, and no row lacks a pip.
 *   AC-2 — the closed Share state control reads `26 public` (the
 *          archive-wide count that rides the page, LIB13-002), and picking
 *          `Shared` through the real combobox lists exactly those 26 in one
 *          view with no Show more.
 *   AC-3 — inside `/library?category=research&type=deep&status=published`
 *          exactly 7 of 35 rows read `Public` (the scenario's literal
 *          seven), and `Shared` there reads `7 documents` with no Show
 *          more.
 *
 * TC-3: each record is asserted equal to its gate literal BEFORE it is
 * appended, so a wrong value fails the run instead of being written.
 * TC-4: after the last append the artifact is re-read and must hold exactly
 * four lines, the fourth carrying the seven cell ids.
 *
 * The flow writes nothing: every psql oracle is SELECT-only, rows come from
 * the DOM after real Show more presses (never the API), filters are picked
 * through the real combobox (never a URL write), and no document is opened.
 *
 * GATED LANE (sprint-04/08/09/10/11/12 precedent): this file is excluded
 * from every default collection by playwright.config.ts and collected only
 * for its own gated invocation against the held search-corpus stack (the
 * locked run_cmd in human-flows.json — the verify on each AC of
 * TASK-E2E13-002).
 */

/** The locked flow id — the spec's test title, byte-for-byte. */
const FLOW_ID =
  "UC-SHARE-02/share-state-is-readable-by-scanning-and-the-public-set-is-one-filter-a";

/** The frozen artifact path from human-flows.json (E2E13-001's writer). */
const ARTIFACT = evidencePath(FLOW_ID);

/** The gate's pinned literals for records 1-4 (SPRINT.md steps 15-18). */
const PIN_1 =
  '"rows_first_paint": 50, "result_count_first_paint": "50 of 200 documents", ' +
  '"public_rows_first_paint": 0, "show_more_presses": 3, "rows_rendered": 200, ' +
  '"rows_with_share_indicator": 200, "result_count_after": "200 documents", ' +
  '"reloads": 0, "navigations": 0';
const PIN_2 =
  '"rows_reading_public": 26, "postgres_public_count": 26, ' +
  '"public_ids_equal_postgres": true, "first_public_row_rank": 143, ' +
  '"unshared_rows_reading_public": 0, "public_rows_not_reading_public": 0, ' +
  '"rows_without_indicator": 0';
const PIN_3 =
  '"share_summary_unfiltered": "26 public", "shared_filter_rows": 26, ' +
  '"shared_filter_ids_equal_postgres": true, "shared_filter_result_count": ' +
  '"26 documents", "shared_filter_show_more_present": false';
const PIN_4_IDS = [
  "00000000-0000-4000-8000-b00000000014",
  "00000000-0000-4000-8000-b00000000016",
  "00000000-0000-4000-8000-b0000000001c",
  "00000000-0000-4000-8000-b00000000028",
  "00000000-0000-4000-8000-b0000000002e",
  "00000000-0000-4000-8000-b00000000034",
  "00000000-0000-4000-8000-b0000000003a",
];
// The gate's literal renders the array with `, ` between elements;
// appendRecord (E2E13-001's frozen writer) renders JSON.stringify's compact
// form. Same keys, same values, same order — the array spacing is the one
// difference, and TC-4 re-parses the written line against PIN_4_IDS.
const PIN_4 =
  '"cell_rows": 35, "cell_rows_reading_public": 7, ' +
  '"cell_public_ids_equal_postgres": true, "cell_shared_rows": 7, ' +
  '"cell_shared_result_count": "7 documents", ' +
  '"cell_shared_show_more_present": false, ' +
  `"cell_public_ids": [${PIN_4_IDS.map((id) => JSON.stringify(id)).join(",")}]`;

/** The product locators this flow reads, by test id. */
const ROW = '[data-testid="library-row"]';
const SHOW_MORE = '[data-testid="library-show-more"]';
const RESULT_COUNT = '[data-testid="library-result-count"]';
const SHARE_TRIGGER = '[data-testid="library-filter-share"]';
const SHARE_SUMMARY = '[data-testid="library-filter-share-summary"]';

/** One rendered row's scanned share facts, read from the DOM. */
type ScannedRow = {
  id: string | null;
  pipLabel: string | null;
  readsPublic: boolean;
};

/**
 * Read every rendered library-row in ONE pass: its data-document-id, its
 * pip's aria-label (`Shared`/`Unshared`), and whether the pip shows the
 * VISIBLE word `Public` (innerText — the aria-hidden word is the only
 * text a shared pip carries; an unshared pip prints none).
 */
async function readRowFacts(page: Page): Promise<ScannedRow[]> {
  return page.$$eval(ROW, (rows) =>
    rows.map((row) => {
      const pip = row.querySelector<HTMLElement>(
        '[data-share-affordance="pip"]',
      );
      const visible = (pip?.innerText ?? "").replace(/\s+/g, " ").trim();
      return {
        id: row.getAttribute("data-document-id"),
        pipLabel: pip?.getAttribute("aria-label") ?? null,
        readsPublic: visible === "Public",
      };
    }),
  );
}

/** The trimmed text of the library result count, formatCount-validated. */
async function resultCountText(page: Page): Promise<string> {
  const text = ((await page.locator(RESULT_COUNT).textContent()) ?? "").trim();
  await readCount(page); // the ruled-copy round trip — fail-closed
  return text;
}

/** The psql oracle: every is_public id, ascending. SELECT-only. */
function postgresPublicIds(where: string): string[] {
  return psqlRows(
    databaseUrl(),
    `select id from documents where is_public${where} order by id`,
  ).map((row) => {
    const id = row[0];
    if (!id) {
      throw new Error(
        "the psql public-id oracle returned a row without an id — the " +
          "world read is broken (fail-closed)",
      );
    }
    return id;
  });
}

/**
 * Press Show more until it detaches, waiting for the row count to grow on
 * every press (the LIB13-001 mechanics). Returns the number of presses —
 * a press that adds nothing fails here, and a Show more that navigates
 * instead of pressing shows up as reloads/navigations in record 1.
 */
async function walkToShowMoreEnd(
  page: Page,
  expectedTotal: number,
): Promise<number> {
  const showMore = page.locator(SHOW_MORE);
  const rows = page.locator(ROW);
  let presses = 0;
  while ((await showMore.count()) > 0) {
    const before = await rows.count();
    await showMore.click();
    presses += 1;
    await expect(rows).toHaveCount(
      Math.min(before + PAGE_SIZE, expectedTotal),
      { timeout: 30_000 },
    );
  }
  return presses;
}

const PAGE_SIZE = 50;

/**
 * TC-3 — render the record exactly as appendRecord will write it and
 * assert it equals its gate literal BEFORE appending, so a wrong value
 * fails the run instead of being written.
 */
function writeRecord(
  fields: Record<string, unknown>,
  pin: string,
  label: string,
): void {
  const line = Object.entries(fields)
    .map(([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`)
    .join(", ");
  expect(
    line,
    `${label} must equal its gate literal before it is written`,
  ).toBe(pin);
  appendRecord(ARTIFACT, fields);
}

test.use({
  viewport: { width: 1440, height: 1000 },
  // The only legal storageState (fixture operator_session_real_form): the
  // cookie is minted by BetterAuth into real D1 by the REAL /sign-in form.
  storageState: { cookies: [], origins: [] },
});

test(FLOW_ID, async ({ page }) => {
  test.setTimeout(600_000);

  // ── MUST come first; a throw stops the run here ─────────────────────────
  const world = await readShareAuditWorld();

  // The artifact is THIS run's four records — start from zero so re-runs
  // and gate replays always leave exactly four lines (TC-4).
  mkdirSync(path.dirname(ARTIFACT), { recursive: true });
  writeFileSync(ARTIFACT, "");

  // ── Real-form sign-in, then /library at 1440x1000 ───────────────────────
  await test.step("sign in through the real form", async () => {
    await signIn(page);
  });

  let reloads = 0;
  let navigations = 0;
  await test.step("open /library and arm the reload/navigation counters", async () => {
    await page.goto("/library");
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 30_000 });
    // Armed AFTER the goto: every load/navigation from here on is the
    // product's doing. Show more must add rows without either.
    page.on("load", () => {
      reloads += 1;
    });
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) navigations += 1;
    });
  });

  // ── AC-1 first paint: 50 rows, none public ──────────────────────────────
  const firstPaint =
    await test.step("read the first-paint rows and count", async () => {
      await expect(
        page.locator('[data-testid="library-row"]'),
        "the unfiltered archive renders its first page",
      ).toHaveCount(PAGE_SIZE, { timeout: 30_000 });
      await expect(
        page.locator('[data-testid="library-result-count"]'),
      ).toHaveText("50 of 200 documents", { timeout: 30_000 });
      const rows = await readRowFacts(page);
      return {
        rows,
        count: await resultCountText(page),
        publicRows: rows.filter((row) => row.readsPublic).length,
      };
    });

  // ── AC-1 the scan: Show more to the end, then read every row once ───────
  const scan =
    await test.step("press Show more to the end and scan every row", async () => {
      const presses = await walkToShowMoreEnd(page, world.documents);
      const rows = await readRowFacts(page);
      return {
        presses,
        rows,
        count: await resultCountText(page),
      };
    });

  const ids = scan.rows.flatMap((row) => (row.id ? [row.id] : []));
  const rowsWithoutIndicator = scan.rows.filter(
    (row) => row.pipLabel === null,
  ).length;
  const publicRows = scan.rows.filter((row) => row.readsPublic);
  const domPublicIds = publicRows.flatMap((row) => (row.id ? [row.id] : []));
  const psqlPublicIds = postgresPublicIds("");
  const firstPublicRank = scan.rows.findIndex((row) => row.readsPublic) + 1;

  expect(
    ids.length,
    "every scanned row carries data-document-id — rows are never " +
      "identified by title",
  ).toBe(scan.rows.length);
  expect(new Set(ids).size, "the scan saw 200 distinct documents").toBe(
    world.documents,
  );

  writeRecord(
    {
      rows_first_paint: firstPaint.rows.length,
      result_count_first_paint: firstPaint.count,
      public_rows_first_paint: firstPaint.publicRows,
      show_more_presses: scan.presses,
      rows_rendered: scan.rows.length,
      rows_with_share_indicator: scan.rows.length - rowsWithoutIndicator,
      result_count_after: scan.count,
      reloads,
      navigations,
    },
    PIN_1,
    "record 1 (gate step 15)",
  );

  writeRecord(
    {
      rows_reading_public: publicRows.length,
      postgres_public_count: psqlPublicIds.length,
      public_ids_equal_postgres: sameSet(domPublicIds, psqlPublicIds),
      first_public_row_rank: firstPublicRank,
      unshared_rows_reading_public: scan.rows.filter(
        (row) => row.readsPublic && row.pipLabel !== "Shared",
      ).length,
      public_rows_not_reading_public: scan.rows.filter(
        (row) => row.pipLabel === "Shared" && !row.readsPublic,
      ).length,
      rows_without_indicator: rowsWithoutIndicator,
    },
    PIN_2,
    "record 2 (gate step 16)",
  );
  console.log(
    `E2E13-002 scan: rows=${scan.rows.length} public=${publicRows.length} ` +
      `first=${firstPublicRank} presses=${scan.presses} pips=${
        scan.rows.length - rowsWithoutIndicator
      }`,
  );

  // ── AC-2 the public set is one filter away ──────────────────────────────
  await test.step("read the closed summary, then pick Shared", async () => {
    await expect(
      page.locator(SHARE_TRIGGER),
      "the Share state popup is closed when the summary is read",
    ).toHaveAttribute("aria-expanded", "false");
    const summary = (
      (await page.locator(SHARE_SUMMARY).textContent()) ?? ""
    ).trim();
    await pickFilter(page, "Share state", "Shared");
    await page.waitForURL((url) => url.searchParams.get("share") === "shared", {
      timeout: 15_000,
    });
    await expect(
      page.locator('[data-testid="library-row"]'),
      "the Shared view lists every public row",
    ).toHaveCount(psqlPublicIds.length, { timeout: 30_000 });
    const sharedFacts = await readRowFacts(page);
    const sharedIds = sharedFacts.flatMap((row) => (row.id ? [row.id] : []));

    writeRecord(
      {
        share_summary_unfiltered: summary,
        shared_filter_rows: sharedFacts.length,
        shared_filter_ids_equal_postgres: sameSet(sharedIds, psqlPublicIds),
        shared_filter_result_count: await resultCountText(page),
        shared_filter_show_more_present:
          (await page.locator(SHOW_MORE).count()) > 0,
      },
      PIN_3,
      "record 3 (gate step 17)",
    );
    expect(
      sharedFacts.every((row) => row.readsPublic),
      "every one of the Shared rows shows Public inside its pip",
    ).toBe(true);
  });

  // ── AC-3 the scenario's literal seven, inside the cell ──────────────────
  await test.step("scan the research + deep + published cell, then add Shared", async () => {
    await page.goto("/library?category=research&type=deep&status=published");
    await expect(page.locator('[data-testid="library-row"]')).toHaveCount(
      world.cellTotal,
      { timeout: 30_000 },
    );
    const cellFacts = await readRowFacts(page);
    const cellPublicIds = cellFacts
      .filter((row) => row.readsPublic)
      .flatMap((row) => (row.id ? [row.id] : []));
    const psqlCellIds = postgresPublicIds(
      " and category='research' and research_type='deep' and status='published'",
    );
    expect(
      [...cellPublicIds].sort().join(","),
      "the cell's Public ids are the scenario's seven, element for element",
    ).toBe(PIN_4_IDS.join(","));
    expect(sameSet(cellPublicIds, psqlCellIds)).toBe(true);
    expect(sameSet(cellPublicIds, world.cellPublicIds)).toBe(true);

    await pickFilter(page, "Share state", "Shared");
    await page.waitForURL(
      (url) =>
        url.searchParams.get("share") === "shared" &&
        url.searchParams.get("category") === "research" &&
        url.searchParams.get("type") === "deep" &&
        url.searchParams.get("status") === "published",
      { timeout: 15_000 },
    );
    await expect(page.locator(ROW)).toHaveCount(psqlCellIds.length, {
      timeout: 30_000,
    });
    const sharedCellFacts = await readRowFacts(page);

    writeRecord(
      {
        cell_rows: cellFacts.length,
        cell_rows_reading_public: cellPublicIds.length,
        cell_public_ids_equal_postgres: sameSet(cellPublicIds, psqlCellIds),
        cell_shared_rows: sharedCellFacts.length,
        cell_shared_result_count: await resultCountText(page),
        cell_shared_show_more_present:
          (await page.locator(SHOW_MORE).count()) > 0,
        // Ascending — the psql order and the gate literal's order.
        cell_public_ids: [...cellPublicIds].sort(),
      },
      PIN_4,
      "record 4 (gate step 18)",
    );
  });

  // ── TC-4 the artifact holds exactly the four gate records ───────────────
  await test.step("re-read the artifact: exactly four records", async () => {
    const lines = readFileSync(ARTIFACT, "utf8").trimEnd().split("\n");
    expect(lines, "the artifact holds exactly four records").toHaveLength(4);
    expect(lines[0], "record 1 as written").toBe(PIN_1);
    expect(lines[1], "record 2 as written").toBe(PIN_2);
    expect(lines[2], "record 3 as written").toBe(PIN_3);
    expect(lines[3], "record 4 as written").toBe(PIN_4);
    const fourth = JSON.parse(`{${lines[3] ?? ""}}`) as {
      cell_public_ids?: string[];
    };
    expect(
      fourth.cell_public_ids,
      "the fourth record carries the 7 cell ids",
    ).toEqual(PIN_4_IDS);
  });
});
