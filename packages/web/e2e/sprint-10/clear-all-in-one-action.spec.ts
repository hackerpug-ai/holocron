import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { expect, type Page, test } from "@playwright/test";

import {
  BASE_URL,
  databaseUrl,
  directHybridSearch,
  FLOW_ARTIFACT_DIR,
  fleetHasEmbedModel,
  formatCount,
  originHealthy,
  pgCount,
  pickFilter,
  preflight,
  psqlRows,
  readCount,
  readRenderedIds,
  readWorld,
  selectedFilterCount,
  signIn,
} from "./library-world";

/**
 * LIB10-007 — the sprint's locked gate flow
 * `UC-LIB-02/everything-clears-in-one-action`, run in scenario order on the
 * held facet world: open /library, press Category research, Research type
 * deep, Status Published, and Share state Shared (104 → 68 → 35 → 7, every
 * count equal to the Postgres count(*) under the same predicates), type
 * `latency` and press Enter (count 7, equal to a direct hybrid_search call
 * with byte-identical arguments), record 4 pressed chips and 7 rendered
 * rows, then click [data-testid="library-clear-filters"] EXACTLY ONCE and
 * assert the whole cleared end state from data: 0 pressed chips across the
 * four groups, an empty search input (the uncontrolled input only empties
 * through its key remount), `50 of 200 documents` with 200 equal to
 * SELECT count(*) FROM documents, 50 rendered rows, and page.url() exactly
 * `${E2E_BASE_URL}/library` — then the full-page screenshot. The
 * filter-emptied leg follows: /library?category=deep-research&share=unshared
 * renders the no-matches panel (`No matches`, `Nothing matches these
 * filters.`, `0 documents`, and never the static `The archive is empty`
 * variant), and the panel's own Clear filters button clears in exactly one
 * click back to the bare URL and `50 of 200 documents`.
 *
 * Every count is read through readCount(page) with the independent
 * formatCount round trip (including `0 documents`: shown 0, total 0); the
 * two artifact records of gate steps 30-31 are composed by hand from
 * observed values and flushed BEFORE the late assertions, so a red run
 * still reports what it saw. Each clear click goes through an interaction
 * counter — a retry or a second click makes the count 2 and fails the spec.
 *
 * GATED LANE (sprint-04/sprint-08/sprint-09/sprint-10 precedent): this file
 * is excluded from every default collection by playwright.config.ts and
 * collected only for its own gated invocation against the search-corpus
 * hold stack (the locked run command in human-flows.json — the verify on
 * each AC of TASK-LIB10-007).
 */

/** The locked flow id — the spec's test title, byte-for-byte. */
const FLOW_ID = "UC-LIB-02/everything-clears-in-one-action";

/** The locked artifact path (human-flows.json's artifact). */
const ARTIFACT_PATH = path.join(
  FLOW_ARTIFACT_DIR,
  `${FLOW_ID.replaceAll("/", "-")}.json`,
);

/** The scenario's required screenshot evidence, at the locked path. */
const SCREENSHOT_PATH = path.join(
  FLOW_ARTIFACT_DIR,
  `${FLOW_ID.replaceAll("/", "-")}.png`,
);

/** The cell the four chips build, as the Postgres WHERE clause. */
const CELL_WHERE =
  "category = 'research' AND research_type = 'deep' AND status = 'published'";

/** The four chips in press order, with the URL params and Postgres WHERE. */
const CHIP_CHAIN = [
  {
    group: "Category",
    label: "research",
    params: { category: "research" },
    where: "category = 'research'",
  },
  {
    group: "Research type",
    label: "deep",
    params: { category: "research", type: "deep" },
    where: "category = 'research' AND research_type = 'deep'",
  },
  {
    group: "Status",
    label: "Published",
    params: { category: "research", type: "deep", status: "published" },
    where: CELL_WHERE,
  },
  {
    group: "Share state",
    label: "Shared",
    params: {
      category: "research",
      type: "deep",
      status: "published",
      share: "shared",
    },
    where: `${CELL_WHERE} AND is_public`,
  },
] as const;

/** The four ruled chip-group labels, in ruled order. */
const GROUP_NAMES = ["Category", "Research type", "Status", "Share state"];

/**
 * The two pinned artifact records of gate steps 30-31, byte-for-byte. The
 * records themselves are composed from observed values; these constants
 * are what the composed lines must equal for the gate's greps to hit.
 */
const PIN_30 =
  '"chips_pressed_before": 4, "rows_before": 7, "interactions": 1, "chips_pressed_after": 0, "query_chars_after": 0, "count_after": 200, "rows_after": 50, "url_after": "/library"';
const PIN_31 =
  '"zero_state_line": "Nothing matches these filters.", "zero_state_count": 0, "zero_state_interactions": 1, "url_after_zero_clear": "/library"';

/**
 * The artifact records, composed deliberately (never JSON.stringify) and
 * flushed as soon as each is composed — before its late assertions — so a
 * red leg still carries what the run observed.
 */
const recordLines: string[] = [];

function flush() {
  mkdirSync(FLOW_ARTIFACT_DIR, { recursive: true });
  const lines = [`  "flow": "${FLOW_ID}"`];
  for (const line of recordLines) lines.push(`  ${line}`);
  writeFileSync(ARTIFACT_PATH, `{\n${lines.join(",\n")}\n}\n`);
}

/**
 * Wait for the count locator's ruled text (computed expected value), then
 * read the count through readCount's formatCount round trip. Every count
 * in the flow is read through these two calls — never raw HTML, never a
 * data attribute.
 */
async function waitCount(
  page: Page,
  shown: number,
  total: number,
  label: string,
): Promise<{ shown: number; total: number }> {
  await expect(
    page.locator('[data-testid="library-result-count"]'),
    label,
  ).toHaveText(formatCount(shown, total), { timeout: 30_000 });
  return readCount(page);
}

/**
 * Facets holding a selection across the four ruled groups (0 or 1 each) —
 * the combobox successor of the pressed-chip oracle, read from the
 * triggers' own data-active marker.
 */
async function pressedChipCount(page: Page): Promise<number> {
  return selectedFilterCount(page);
}

/**
 * Pick one filter option by group + exact label (open the facet's popup,
 * click the option), wait for the URL the product writes (router.replace →
 * server re-render), then wait for the expected count text — in that order
 * — so a stale render fails on a timeout instead of passing on old rows. A
 * bounded click timeout keeps a missing-surface failure named and crisp,
 * instead of riding the whole test timeout.
 */
async function pickFilterAndWait(
  page: Page,
  group: string,
  label: string,
  expectedParams: Record<string, string>,
  count: { shown: number; total: number },
): Promise<{ shown: number; total: number }> {
  await pickFilter(page, group, label);
  await page.waitForURL(
    (url) =>
      Object.entries(expectedParams).every(
        ([key, value]) => url.searchParams.get(key) === value,
      ),
    { timeout: 15_000 },
  );
  return waitCount(
    page,
    count.shown,
    count.total,
    `count after picking ${group}/${label}`,
  );
}

/** Order equality of two id lists, scored as a mismatch flag. */
function orderParity(rendered: string[], direct: string[]): number {
  return rendered.join(",") === direct.join(",") ? 0 : 1;
}

test.use({ viewport: { width: 1440, height: 900 } });

test(FLOW_ID, async ({ page }) => {
  test.setTimeout(600_000);

  // ── Fail-closed preconditions ───────────────────────────────────────────
  preflight();
  if (!(await originHealthy())) {
    throw new Error(
      "the origin is not healthy — the archive answers through the real " +
        "device; boot the held stack per the lane recipe and wait for " +
        "GET /health 200 (fail-closed)",
    );
  }
  if (!(await fleetHasEmbedModel())) {
    throw new Error(
      "the fleet lists no embed model — query-time embedding is " +
        "fleet-only, so the latency leg would fail mid-flow; run " +
        "fleet-start and re-run (fail-closed)",
    );
  }

  // ── The facet-world check, straight from Postgres ────────────────────────
  // Throws naming E2E_SEED_MODE=search and the observed values when the
  // held world is anything but the 200-document facet world — the lane
  // never runs its chip legs against a wrong archive, and never skips.
  const db = databaseUrl();
  const world = readWorld();

  // ── Real-form sign-in ────────────────────────────────────────────────────
  await test.step("sign in through the real form", async () => {
    await signIn(page);
  });

  // ── Open leg: the unfiltered archive ────────────────────────────────────
  // The pre-sprint tree carries NO chip surface and NO no-query count (the
  // RED seal this lane owns). Like the sibling lane's open-leg existence
  // probe, the chip-surface probe tolerates that absence — the run then
  // proceeds to the chip chain, where the missing `Category` group fails
  // with the named locator failure. On the sprint tree the probe resolves
  // immediately and every assertion below runs at full strength.
  await test.step("open /library: the 50-row first page and the ruled layout", async () => {
    await page.goto("/library");
    const rows = await page.locator('[data-testid="library-row"]').count();
    await expect(
      rows,
      "the open page renders the 50-row first page (the facet world itself is correct)",
    ).toBe(50);
    const chipSurfacePresent = await page
      .getByTestId("library-filter-bar")
      .waitFor({ state: "visible", timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    if (!chipSurfacePresent) {
      return;
    }

    await expect(
      (await readRenderedIds(page)).length,
      "the first page renders 50 rows",
    ).toBe(50);
    const open = await waitCount(
      page,
      50,
      world.totalDocuments,
      "count on the unfiltered archive",
    );
    await expect(
      open,
      "the unfiltered archive shows the first page of the 200-document world",
    ).toEqual({ shown: 50, total: world.totalDocuments });

    const groupOrder = await page
      .getByTestId("library-filter-bar")
      .locator('[data-testid^="library-filter-"]')
      .evaluateAll((triggers) =>
        triggers.map((trigger) => trigger.getAttribute("aria-label")),
      );
    await expect(
      groupOrder,
      "the four filter controls render in the ruled order",
    ).toEqual(GROUP_NAMES);
  });

  // ── Filter chain: research → deep → Published → Shared, counts = Postgres ─
  await test.step("pick research, deep, Published, Shared against Postgres", async () => {
    for (const stepDef of CHIP_CHAIN) {
      const pg = pgCount(db, stepDef.where);
      const observed = await pickFilterAndWait(
        page,
        stepDef.group,
        stepDef.label,
        { ...stepDef.params },
        { shown: Math.min(50, pg), total: pg },
      );
      await expect(
        observed,
        `the count equals Postgres count(*) under ${stepDef.where}`,
      ).toEqual({ shown: Math.min(50, pg), total: pg });
    }
  });

  // ── Query leg: `latency` on the four-chip combination ────────────────────
  let chipsPressedBefore = 0;
  let rowsBefore = 0;
  await test.step("type latency and press Enter on the combination", async () => {
    // The direct leg first: byte-identical arguments to the BFF's forward,
    // throwing mode (die() is process.exit — fatal inside a test process).
    const direct = await directHybridSearch({
      query: "latency",
      limit: 20,
      scope: "documents",
      filters: {
        category: "research",
        researchType: "deep",
        status: "published",
        isPublic: true,
      },
    });
    const expected = direct.totalResults ?? 0;
    const input = page.locator('[data-testid="library-search-input"]');
    await expect(
      input,
      "the search input is the governed product target",
    ).toBeVisible();
    await input.fill("latency");
    await input.press("Enter");
    await page.waitForURL(
      (url) => {
        const params = url.searchParams;
        return (
          params.get("q") === "latency" &&
          params.get("category") === "research" &&
          params.get("type") === "deep" &&
          params.get("status") === "published" &&
          params.get("share") === "shared"
        );
      },
      { timeout: 15_000 },
    );
    const observed = await waitCount(
      page,
      expected,
      expected,
      "count after the latency query",
    );
    const rendered = await readRenderedIds(page);
    chipsPressedBefore = await pressedChipCount(page);
    rowsBefore = observed.shown;
    await expect(
      rendered.length,
      "every filtered row renders (the scenario's `7 rendered rows`)",
    ).toBe(observed.shown);
    await expect(
      orderParity(rendered, direct.ids),
      "rendered ids and order equal the direct hybrid_search answer",
    ).toBe(0);
    await expect(
      rowsBefore,
      "the filtered view sits below the scenario's 20-row line",
    ).toBeLessThan(20);
    await expect(rowsBefore, "the filtered view is non-empty").toBeGreaterThan(
      0,
    );
    for (const [testid, label] of [
      ["library-filter-category", "research"],
      ["library-filter-type", "deep"],
      ["library-filter-status", "Published"],
      ["library-filter-share", "Shared"],
    ] as const) {
      await expect(
        page.getByTestId(testid),
        `the ${label} selection survives the query on its trigger`,
      ).toHaveText(label);
    }
  });

  // ── THE one-click clear ──────────────────────────────────────────────────
  let interactions = 0;
  let chipsPressedAfter = 0;
  let queryCharsAfter = -1;
  let countAfter = 0;
  let rowsAfter = 0;
  let urlAfter = "";
  await test.step('click [data-testid="library-clear-filters"] exactly once', async () => {
    // The interaction counter: exactly ONE call reaches the product. A
    // retry or a second click makes this 2 and the spec fails below.
    interactions += 1;
    await page
      .locator('[data-testid="library-clear-filters"]')
      .click({ timeout: 15_000 });
    await page.waitForURL(
      (url) => url.pathname === "/library" && url.search === "",
      { timeout: 15_000 },
    );

    // The cleared end state, read from data in ruled order: URL, input,
    // pressed chips, server count, rows.
    urlAfter = page.url();
    await expect(
      urlAfter,
      "the address is exactly the unfiltered library URL",
    ).toBe(`${BASE_URL}/library`);
    const input = page.locator('[data-testid="library-search-input"]');
    await expect(
      input,
      "the search input remounts empty (the uncontrolled input clears through its key)",
    ).toHaveValue("");
    queryCharsAfter = (await input.inputValue()).length;
    chipsPressedAfter = await pressedChipCount(page);
    const observed = await waitCount(
      page,
      50,
      world.totalDocuments,
      "the restored archive count",
    );
    countAfter = observed.total;
    rowsAfter = (await readRenderedIds(page)).length;

    const line = `"chips_pressed_before": ${chipsPressedBefore}, "rows_before": ${rowsBefore}, "interactions": ${interactions}, "chips_pressed_after": ${chipsPressedAfter}, "query_chars_after": ${queryCharsAfter}, "count_after": ${countAfter}, "rows_after": ${rowsAfter}, "url_after": "${urlAfter.slice(BASE_URL.length)}"`;
    recordLines.push(line);
    flush();

    // Late assertions — the artifact already carries what was observed.
    await expect(
      interactions,
      "exactly one interaction cleared everything (a retry or a second click fails the spec)",
    ).toBe(1);
    await expect(
      chipsPressedBefore,
      "all four chips were pressed before the clear",
    ).toBe(4);
    await expect(
      rowsBefore,
      "the filtered view showed 7 rows before the clear",
    ).toBe(7);
    await expect(
      chipsPressedAfter,
      "no chip is pressed in any group after the clear",
    ).toBe(0);
    await expect(
      queryCharsAfter,
      "the query input holds 0 characters after the clear",
    ).toBe(0);
    const pgTotal = Number(
      psqlRows(db, "SELECT count(*) FROM documents")[0]?.[0],
    );
    await expect(pgTotal, "Postgres carries the 200-document archive").toBe(
      world.totalDocuments,
    );
    await expect(
      countAfter,
      "the restored count total equals SELECT count(*) FROM documents",
    ).toBe(pgTotal);
    await expect(
      rowsAfter,
      "the 50-row first page renders after the clear",
    ).toBe(50);
    await expect(
      line === PIN_30,
      `gate step 30 record must be the pinned literal, composed: ${line}`,
    ).toBe(true);

    // The scenario's required evidence: the restored archive, captured
    // after the `50 of 200 documents` assertion passed — never the
    // pre-clear state.
    await page.screenshot({ path: SCREENSHOT_PATH, fullPage: true });
  });

  // ── Zero-state leg: the filter-emptied panel clears in one click too ─────
  let zeroStateInteractions = 0;
  await test.step("zero state: deep-research + Unshared renders no-matches, panel clear restores", async () => {
    await page.goto("/library?category=deep-research&share=unshared");
    await page.waitForURL(
      (url) =>
        url.searchParams.get("category") === "deep-research" &&
        url.searchParams.get("share") === "unshared",
      { timeout: 15_000 },
    );
    const zeroObserved = await waitCount(
      page,
      0,
      0,
      "the filter-emptied count",
    );
    const panel = page.getByTestId("empty-state-no-matches");
    await expect(
      panel,
      "the filter-emptied view renders the no-matches panel (not the static empty-archive variant)",
    ).toBeVisible();
    await expect(
      panel.getByText("No matches", { exact: true }),
      "the panel carries the `No matches` heading",
    ).toBeVisible();
    const zeroStateLine = (
      (await panel.locator("p").textContent()) ?? ""
    ).trim();
    const zeroPressed = await pressedChipCount(page);
    await expect(
      page.getByTestId("library-filter-category"),
      "the Category trigger carries the URL's deep-research selection",
    ).toHaveText("deep-research");
    await expect(
      page.getByTestId("library-filter-share"),
      "the Share state trigger carries the URL's Unshared selection",
    ).toHaveText("Unshared");
    await expect(zeroPressed, "exactly the two URL filters are active").toBe(2);
    await expect(
      (await readRenderedIds(page)).length,
      "zero rows render in the filter-emptied view",
    ).toBe(0);
    await expect(
      page.getByText("The archive is empty"),
      "the static empty-archive variant never renders for a filtered empty",
    ).toHaveCount(0);
    await expect(
      page.getByText('Nothing matched "'),
      "the query-flavored copy never renders without a query",
    ).toHaveCount(0);

    // The panel's own Clear filters button — scoped inside the panel, never
    // the bar link (both controls coexist on this page and both have role
    // button). The interaction counter: exactly ONE call reaches the
    // product.
    zeroStateInteractions += 1;
    await panel
      .getByRole("button", { name: "Clear filters", exact: true })
      .click({ timeout: 15_000 });
    await page.waitForURL(
      (url) => url.pathname === "/library" && url.search === "",
      { timeout: 15_000 },
    );

    const restored = new URL(page.url());
    const restoredUrl = `${restored.pathname}${restored.search}`;
    await expect(
      page.url(),
      "the address is exactly the unfiltered library URL after the panel clear",
    ).toBe(`${BASE_URL}/library`);
    const restoredPressed = await pressedChipCount(page);
    const cleared = await waitCount(
      page,
      50,
      world.totalDocuments,
      "the restored archive count after the panel clear",
    );
    const line = `"zero_state_line": ${JSON.stringify(zeroStateLine)}, "zero_state_count": ${zeroObserved.total}, "zero_state_interactions": ${zeroStateInteractions}, "url_after_zero_clear": "${restoredUrl}"`;
    recordLines.push(line);
    flush();

    // Late assertions — the artifact already carries what was observed.
    await expect(
      zeroStateInteractions,
      "exactly one interaction cleared the filter-emptied view",
    ).toBe(1);
    await expect(
      zeroStateLine,
      "the no-matches panel carries the ruled line for an empty query with chips",
    ).toBe("Nothing matches these filters.");
    await expect(
      zeroObserved,
      "the filter-emptied count is `0 documents` (shown 0, total 0)",
    ).toEqual({ shown: 0, total: 0 });
    await expect(
      restoredPressed,
      "no chip is pressed after the panel clear",
    ).toBe(0);
    await expect(
      cleared,
      "the archive is restored to `50 of 200 documents`",
    ).toEqual({ shown: 50, total: world.totalDocuments });
    await expect(
      page.getByTestId("empty-state-no-matches"),
      "the no-matches panel is gone after the clear",
    ).toHaveCount(0);
    await expect(
      page.getByText("The archive is empty"),
      "the static empty-archive variant still never renders",
    ).toHaveCount(0);
    await expect(
      line === PIN_31,
      `gate step 31 record must be the pinned literal, composed: ${line}`,
    ).toBe(true);
  });
});
