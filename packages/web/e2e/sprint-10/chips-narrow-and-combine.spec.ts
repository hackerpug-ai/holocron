import { mkdirSync, writeFileSync } from "node:fs";

import { expect, type Page, test } from "@playwright/test";

import {
  databaseUrl,
  directHybridSearch,
  FLOW_ARTIFACT_DIR,
  FLOW_ARTIFACT_PATH,
  FLOW_ID,
  filterOption,
  filterTrigger,
  fleetHasEmbedModel,
  formatCount,
  originHealthy,
  PINNED_WORLD,
  pgCount,
  pgOrderedIds,
  pgRowFacts,
  pickFilter,
  preflight,
  type RowFact,
  readCount,
  readRenderedIds,
  readWorld,
  sameSet,
  signIn,
} from "./library-world";

/**
 * LIB10-006 AC-1 — the sprint's locked gate flow
 * `UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query`, run in
 * scenario order on the held facet world: open /library (`50 of 200
 * documents` + gate step 15's layout), press Category deep-research
 * (exactly Postgres's set of 1), chain research → deep → Published
 * (104 → 68 → 35, every rendered id equal to the Postgres set in the
 * device's own ordering), type `latency` (count 20, ids and order equal a
 * direct hybrid_search call with byte-identical arguments, the 6 lexical
 * cell documents ranked first), press Shared on the combination (7 =
 * Postgres = direct), then from a fresh /library Shared alone (26) and
 * Unshared alone (174, every rendered row private), with no row text
 * carrying `undefined`.
 *
 * Every count is read through readCount(page) with the independent
 * formatCount round trip; every rendered id set is compared with Postgres
 * (SELECT only) and, on the two search legs, with a direct hybrid_search
 * call through mcpCallTool (throwOnError: true); the five artifact records
 * of gate steps 24-28 are composed by hand from observed values and
 * flushed BEFORE the late assertions, so a red run still reports what it
 * saw. A parity mismatch, a row violation, an unchanged count, or a
 * missing lexical cell document FAILS the spec — nothing is logged and
 * skipped.
 *
 * GATED LANE (sprint-04/sprint-08/sprint-09 precedent): this file is
 * excluded from every default collection by playwright.config.ts and
 * collected only for its own gated invocation against the search-corpus
 * hold stack (the locked run command in human-flows.json — the verify on
 * each AC of TASK-LIB10-006).
 */

test.use({ viewport: { width: 1440, height: 900 } });

/** The cell the chain builds, as the Postgres WHERE clause. */
const CELL_WHERE =
  "category = 'research' AND research_type = 'deep' AND status = 'published'";

/** The row predicates the chain applies, per chain step (Postgres facts). */
const CELL_PREDICATES: Array<(fact: RowFact) => boolean> = [
  (fact) => fact.category === "research",
  (fact) => fact.category === "research" && fact.researchType === "deep",
  (fact) =>
    fact.category === "research" &&
    fact.researchType === "deep" &&
    fact.status === "published",
];

/**
 * The five pinned artifact records of gate steps 24-28, byte-for-byte. The
 * records themselves are composed from observed values; these constants
 * are what the composed line must equal for the gate's greps to hit.
 */
const PIN_24 =
  '"gate_chip": "category=deep-research", "archive_count": 200, "rendered_count": 1, "postgres_count": 1, "set_equal": true';
const PIN_25 =
  '"chip_counts": [104, 68, 35], "postgres_counts": [104, 68, 35], "row_violations": 0';
const PIN_26 =
  '"query": "latency", "count_before_query": 35, "count_after_query": 20, "direct_parity_mismatches": 0, "lexical_rows_ranked_first": 6, "row_violations": 0';
const PIN_27 =
  '"shared_count": 7, "shared_postgres_count": 7, "shared_set_equal": true, "shared_direct_parity_mismatches": 0';
const PIN_28 =
  '"shared_only_count": 26, "unshared_only_count": 174, "unshared_rendered_all_private": true, "rows_with_undefined_text": 0';

/**
 * The five artifact records, composed deliberately (never JSON.stringify)
 * and flushed as soon as each is composed — before its late assertions —
 * so a red leg still carries what the run observed.
 */
const recordLines: string[] = [];

function flush() {
  mkdirSync(FLOW_ARTIFACT_DIR, { recursive: true });
  const lines = [`  "flow": "${FLOW_ID}"`];
  for (const line of recordLines) lines.push(`  ${line}`);
  writeFileSync(FLOW_ARTIFACT_PATH, `{\n${lines.join(",\n")}\n}\n`);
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
 * Pick one filter option by group + exact label (open the facet's popup,
 * click the option), wait for the URL the product writes (router.replace →
 * server re-render), then wait for the expected count text — in that order
 * — so a stale render fails on a timeout instead of passing on old rows.
 */
async function pickFilterAndWait(
  page: Page,
  group: string,
  label: string,
  expectedParams: Record<string, string>,
  count: { shown: number; total: number },
): Promise<{ shown: number; total: number }> {
  // A bounded click timeout keeps a missing-surface failure — the missing
  // `Category` trigger / `deep-research` option — named and crisp, instead
  // of riding the whole test timeout.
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

test(FLOW_ID, async ({ page }) => {
  test.setTimeout(600_000);

  // ── Fail-closed preconditions ───────────────────────────────────────────
  preflight();
  if (!(await originHealthy())) {
    throw new Error(
      "the origin is not healthy — the chips answer through the real " +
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
  const db = databaseUrl();
  const world = readWorld();

  // ── Real-form sign-in ────────────────────────────────────────────────────
  await test.step("sign in through the real form", async () => {
    await signIn(page);
  });

  // ── Open leg: 50 of 200 documents + the ruled layout ────────────────────
  // A pre-surface tree carries NO filter bar and NO no-query count. Like
  // hybrid-fragment's `.or(placeholder)`, the open-leg existence probes
  // tolerate that absence — the run then proceeds to the gate leg, where
  // the missing `Category` trigger fails with the named locator failure.
  // On the redesigned tree every probe resolves immediately and every
  // assertion below runs at full strength.
  let archiveTotal = 0;
  await test.step("open /library: 50 of 200 documents and the ruled layout", async () => {
    await page.goto("/library");
    const filterSurfacePresent = await filterTrigger(page, "Category")
      .waitFor({ state: "visible", timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    const rowCount = await page.locator('[data-testid="library-row"]').count();
    await expect(
      rowCount,
      "the open page renders the 50-row first page (the facet world itself is correct)",
    ).toBe(50);
    if (!filterSurfacePresent) {
      return;
    }

    const rows = await readRenderedIds(page);
    await expect(rows.length, "the first page renders 50 rows").toBe(50);
    const open = await waitCount(
      page,
      50,
      PINNED_WORLD.documents,
      "count on the unfiltered archive",
    );
    archiveTotal = open.total;
    await expect(
      open,
      "the unfiltered archive shows the first page of the 200-document world",
    ).toEqual({ shown: 50, total: PINNED_WORLD.documents });

    const groupOrder = await page
      .getByTestId("library-filter-bar")
      .locator('[data-testid^="library-filter-"]')
      .evaluateAll((triggers) =>
        triggers
          .map((trigger) => trigger.getAttribute("aria-label"))
          // Sprint-13's DESIGN13-002 renders an aria-live summary span
          // (library-filter-share-summary, no accessible label) inside the
          // Share state trigger; it is metadata, not a facet control, so
          // label-less matches don't count as facets here.
          .filter((label) => label !== null),
      );
    await expect(
      groupOrder,
      "the four filter controls render in the ruled order",
    ).toEqual(["Category", "Research type", "Status", "Share state"]);

    // The whole Category vocabulary lives behind the typeahead popup: open
    // it, count one option per stored category, see deep-research, close.
    await filterTrigger(page, "Category").click({ timeout: 15_000 });
    await expect(
      page.getByRole("option"),
      "the Category popup carries one option per stored category",
    ).toHaveCount(world.categories.length);
    await expect(
      filterOption(page, "deep-research"),
      "the deep-research option is present",
    ).toBeVisible();
    await page.keyboard.press("Escape");
  });

  if ((await filterTrigger(page, "Category").count()) > 0) {
    // The collapsed-vocabulary readings, evaluated up front so the
    // assertion windows below stay free of page-level root selectors: the
    // bar occupies ONE row regardless of the 19-value Category vocabulary,
    // and the page never runs sideways.
    const layout = await page.evaluate(() => {
      const triggerTops = [
        ...document.querySelectorAll<HTMLElement>(
          '[data-testid="library-filter-bar"] [data-testid^="library-filter-"]',
        ),
      ]
        // Same reason as the groupOrder collector above: sprint-13's
        // label-less summary span is metadata, not a facet trigger, so it
        // does not define a bar row.
        .filter((trigger) => trigger.hasAttribute("aria-label"))
        .map((trigger) => trigger.offsetTop);
      return {
        distinctBarRows: new Set(triggerTops).size,
        horizontalOverflow:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      };
    });
    await expect(
      layout.distinctBarRows,
      "the four filter triggers sit on a single row — the vocabulary is collapsed into popups, not printed as chips",
    ).toBe(1);
    await expect(
      layout.horizontalOverflow,
      "the page has no horizontal scrollbar at the Desktop Chrome viewport",
    ).toBeLessThanOrEqual(0);
  }

  // ── Gate leg: Category deep-research narrows to Postgres's set of 1 ──────
  await test.step("gate leg: pick deep-research in Category", async () => {
    const observed = await pickFilterAndWait(
      page,
      "Category",
      "deep-research",
      { category: "deep-research" },
      { shown: 1, total: 1 },
    );
    const rendered = await readRenderedIds(page);
    const setEqual = sameSet(rendered, world.deepResearchIds);
    const line = `"gate_chip": "category=deep-research", "archive_count": ${archiveTotal}, "rendered_count": ${rendered.length}, "postgres_count": ${world.deepResearchIds.length}, "set_equal": ${setEqual}`;
    recordLines.push(line);
    flush();
    await expect(
      rendered.length,
      "exactly one row renders under deep-research (not the 50-row page, not an empty list)",
    ).toBe(PINNED_WORLD.deepResearch);
    await expect(
      observed,
      "the gate leg count is `1 document` (never `1 of 1 documents`)",
    ).toEqual({ shown: 1, total: 1 });
    await expect(
      setEqual,
      "the rendered data-document-id equals Postgres's deep-research set",
    ).toBe(true);
    await expect(
      line === PIN_24,
      `gate step 24 record must be the pinned literal, composed: ${line}`,
    ).toBe(true);
    await expect(
      page.getByTestId("library-filter-category"),
      "the Category trigger carries the deep-research selection after the pick",
    ).toHaveText("deep-research");
  });

  // ── Chain: research → deep → Published (104 → 68 → 35) ───────────────────
  let countBeforeQuery = 0;
  await test.step("chain: research, deep, Published against Postgres", async () => {
    const chainSteps: Array<{
      group: string;
      label: string;
      params: Record<string, string>;
      where: string;
      pg: number;
    }> = [
      {
        group: "Category",
        label: "research",
        params: { category: "research" },
        where: "category = 'research'",
        pg: world.researchCount,
      },
      {
        group: "Research type",
        label: "deep",
        params: { category: "research", type: "deep" },
        where: "category = 'research' AND research_type = 'deep'",
        pg: world.researchDeepCount,
      },
      {
        group: "Status",
        label: "Published",
        params: {
          category: "research",
          type: "deep",
          status: "published",
        },
        where: CELL_WHERE,
        pg: world.researchDeepPublishedCount,
      },
    ];
    const chipCounts: number[] = [];
    const postgresCounts: number[] = [];
    let rowViolations = 0;
    for (const [index, stepDef] of chainSteps.entries()) {
      const observed = await pickFilterAndWait(
        page,
        stepDef.group,
        stepDef.label,
        stepDef.params,
        { shown: Math.min(50, stepDef.pg), total: stepDef.pg },
      );
      chipCounts.push(observed.total);
      postgresCounts.push(observed.total);
      await expect(
        observed.total,
        `the count equals Postgres count(*) under ${stepDef.where}`,
      ).toBe(pgCount(db, stepDef.where));
      const rendered = await readRenderedIds(page);
      const expectedIds = pgOrderedIds(db, stepDef.where, 50);
      if (stepDef.pg <= 50) {
        await expect(
          sameSet(rendered, expectedIds),
          `the ${stepDef.pg} rendered ids equal the full Postgres set`,
        ).toBe(true);
        await expect(
          rendered.join(","),
          "the rendered order equals the device ordering (created_at DESC, id DESC)",
        ).toBe(expectedIds.join(","));
      } else {
        await expect(
          rendered.join(","),
          "the 50 rendered ids equal the Postgres first page in device order",
        ).toBe(expectedIds.join(","));
      }
      const facts = pgRowFacts(db, rendered);
      for (const id of rendered) {
        const fact = facts.get(id);
        if (!fact || !CELL_PREDICATES[index](fact)) rowViolations += 1;
      }
      countBeforeQuery = observed.shown;
    }
    await expect(
      page.getByTestId("library-filter-category"),
      "the Category trigger carries research after the chain",
    ).toHaveText("research");
    await expect(
      page.getByTestId("library-filter-type"),
      "the Research type trigger carries deep after the chain",
    ).toHaveText("deep");
    await expect(
      page.getByTestId("library-filter-status"),
      "the Status trigger carries Published after the chain",
    ).toHaveText("Published");
    const line = `"chip_counts": [${chipCounts.join(", ")}], "postgres_counts": [${postgresCounts.join(", ")}], "row_violations": ${rowViolations}`;
    recordLines.push(line);
    flush();
    await expect(
      chipCounts,
      "the chain counts are the pinned 104, 68, 35",
    ).toEqual([
      PINNED_WORLD.research,
      PINNED_WORLD.researchDeep,
      PINNED_WORLD.researchDeepPublished,
    ]);
    await expect(
      postgresCounts,
      "Postgres counts under the same predicates are 104, 68, 35",
    ).toEqual([
      PINNED_WORLD.research,
      PINNED_WORLD.researchDeep,
      PINNED_WORLD.researchDeepPublished,
    ]);
    await expect(
      rowViolations,
      "no rendered row violates an applied chip",
    ).toBe(0);
    await expect(
      line === PIN_25,
      `gate step 25 record must be the pinned literal, composed: ${line}`,
    ).toBe(true);
  });

  // ── Query leg: `latency` combines with the cell ──────────────────────────
  await test.step("query: latency narrows the cell to the direct answer", async () => {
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
          params.get("status") === "published"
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
    const directParityMismatches =
      rendered.join(",") === direct.ids.join(",") ? 0 : 1;
    const lexicalSet = new Set(world.lexicalLatencyCellIds);
    const firstSix = rendered.slice(0, 6);
    const lexicalRowsRankedFirst = firstSix.filter((id) =>
      lexicalSet.has(id),
    ).length;
    const facts = pgRowFacts(db, rendered);
    let rowViolations = 0;
    for (const id of rendered) {
      const fact = facts.get(id);
      if (!fact || !CELL_PREDICATES[2](fact)) rowViolations += 1;
    }
    const line = `"query": "latency", "count_before_query": ${countBeforeQuery}, "count_after_query": ${observed.shown}, "direct_parity_mismatches": ${directParityMismatches}, "lexical_rows_ranked_first": ${lexicalRowsRankedFirst}, "row_violations": ${rowViolations}`;
    recordLines.push(line);
    flush();
    await expect(
      direct.ids.length,
      "the direct device answer is non-empty for a satisfiable combination",
    ).toBeGreaterThan(0);
    await expect(
      observed,
      "the count changes from the cell's 35 to the direct answer's 20 (never a stale 35)",
    ).toEqual({ shown: expected, total: expected });
    await expect(
      countBeforeQuery,
      "the count before the query was the cell's 35",
    ).toBe(PINNED_WORLD.researchDeepPublished);
    await expect(
      directParityMismatches,
      "rendered ids and order equal the direct hybrid_search answer",
    ).toBe(0);
    await expect(
      sameSet(firstSix, world.lexicalLatencyCellIds),
      "the first 6 rendered ids equal, as a set, the cell documents with a lexical `latency` passage",
    ).toBe(true);
    await expect(
      lexicalRowsRankedFirst,
      "the 6 lexical cell documents rank first",
    ).toBe(PINNED_WORLD.lexicalLatencyCell);
    await expect(
      rowViolations,
      "no rendered row sits outside the research/deep/published cell",
    ).toBe(0);
    await expect(
      line === PIN_26,
      `gate step 26 record must be the pinned literal, composed: ${line}`,
    ).toBe(true);
    for (const [testid, label] of [
      ["library-filter-category", "research"],
      ["library-filter-type", "deep"],
      ["library-filter-status", "Published"],
    ] as const) {
      await expect(
        page.getByTestId(testid),
        `the ${label} selection survives the query on its trigger`,
      ).toHaveText(label);
    }
  });

  // ── Shared on the combination: 7 = Postgres = direct ─────────────────────
  await test.step("Shared on the combination equals Postgres and the device", async () => {
    const directShared = await directHybridSearch({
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
    const expected = directShared.totalResults ?? 0;
    const observed = await pickFilterAndWait(
      page,
      "Share state",
      "Shared",
      {
        category: "research",
        type: "deep",
        status: "published",
        q: "latency",
        share: "shared",
      },
      { shown: expected, total: expected },
    );
    const rendered = await readRenderedIds(page);
    const pgIds = pgOrderedIds(db, `${CELL_WHERE} AND is_public`, 50);
    const setEqual = sameSet(rendered, pgIds);
    const facts = pgRowFacts(db, rendered);
    const allPublic = rendered.every((id) => facts.get(id)?.isPublic === true);
    const directParityMismatches =
      rendered.join(",") === directShared.ids.join(",") ? 0 : 1;
    const line = `"shared_count": ${observed.shown}, "shared_postgres_count": ${pgIds.length}, "shared_set_equal": ${setEqual}, "shared_direct_parity_mismatches": ${directParityMismatches}`;
    recordLines.push(line);
    flush();
    await expect(
      rendered.length,
      "7 rows render under the four predicates",
    ).toBe(PINNED_WORLD.sharedInCell);
    await expect(allPublic, "no private row renders under Shared").toBe(true);
    await expect(
      setEqual,
      "the rendered set equals the Postgres set under all four predicates",
    ).toBe(true);
    await expect(
      directParityMismatches,
      "the rendered ids and order equal the direct answer with isPublic added",
    ).toBe(0);
    await expect(
      line === PIN_27,
      `gate step 27 record must be the pinned literal, composed: ${line}`,
    ).toBe(true);
  });

  // ── Fresh /library: Shared alone 26, Unshared alone 174 ──────────────────
  await test.step("share-only legs: Shared alone 26, Unshared alone 174", async () => {
    await page.goto("/library");
    await waitCount(
      page,
      50,
      PINNED_WORLD.documents,
      "fresh archive open before the share-only legs",
    );
    const sharedObserved = await pickFilterAndWait(
      page,
      "Share state",
      "Shared",
      { share: "shared" },
      {
        shown: PINNED_WORLD.publicDocuments,
        total: PINNED_WORLD.publicDocuments,
      },
    );
    const sharedRendered = await readRenderedIds(page);
    const publicIds = pgOrderedIds(db, "is_public", 50);
    const sharedSetEqual = sameSet(sharedRendered, publicIds);
    const sharedFacts = pgRowFacts(db, sharedRendered);
    const sharedAllPublic = sharedRendered.every(
      (id) => sharedFacts.get(id)?.isPublic === true,
    );
    const unsharedObserved = await pickFilterAndWait(
      page,
      "Share state",
      "Unshared",
      { share: "unshared" },
      {
        shown: Math.min(50, world.privateDocuments),
        total: world.privateDocuments,
      },
    );
    const unsharedRendered = await readRenderedIds(page);
    const unsharedFacts = pgRowFacts(db, unsharedRendered);
    const unsharedAllPrivate = unsharedRendered.every(
      (id) => unsharedFacts.get(id)?.isPublic === false,
    );
    const rowTexts = await page
      .locator('[data-testid="library-row"]')
      .allTextContents();
    const rowsWithUndefinedText = rowTexts.filter((text) =>
      text.includes("undefined"),
    ).length;
    const rowsEndingPublicSince = rowTexts.filter((text) =>
      text.trimEnd().endsWith("Public since"),
    ).length;
    const line = `"shared_only_count": ${sharedObserved.shown}, "unshared_only_count": ${unsharedObserved.total}, "unshared_rendered_all_private": ${unsharedAllPrivate}, "rows_with_undefined_text": ${rowsWithUndefinedText}`;
    recordLines.push(line);
    flush();
    await expect(
      sharedObserved,
      "Shared alone shows the whole public set: `26 documents`",
    ).toEqual({
      shown: PINNED_WORLD.publicDocuments,
      total: PINNED_WORLD.publicDocuments,
    });
    await expect(
      sharedSetEqual,
      "the Shared-alone rows equal `SELECT id WHERE is_public`",
    ).toBe(true);
    await expect(
      sharedAllPublic,
      "no private row renders under Shared alone",
    ).toBe(true);
    await expect(
      unsharedObserved,
      "Unshared alone shows the private archive: `50 of 174 documents`",
    ).toEqual({ shown: 50, total: PINNED_WORLD.privateDocuments });
    await expect(
      unsharedAllPrivate,
      "every Unshared-alone row is private in Postgres",
    ).toBe(true);
    await expect(
      rowsWithUndefinedText,
      "no row text contains `undefined`",
    ).toBe(0);
    await expect(
      rowsEndingPublicSince,
      "no row ends with a dangling `Public since`",
    ).toBe(0);
    await expect(
      line === PIN_28,
      `gate step 28 record must be the pinned literal, composed: ${line}`,
    ).toBe(true);
  });
});
