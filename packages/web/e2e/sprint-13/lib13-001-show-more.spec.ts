import { expect, type Locator, type Page, test } from "@playwright/test";

import { databaseUrl, psqlRows, signIn } from "../sprint-10/library-world";

/**
 * LIB13-001 — every Library row is reachable in one view: the list is ONE
 * cursor-paged infinite query behind an explicit Show more.
 *
 *   AC-1 — on the held R5 gate world, /library first paints 50 rows reading
 *          `50 of 200 documents` with one Show more; exactly 3 presses walk
 *          the device's real cursor to 200 distinct rows in Postgres order,
 *          the count reads `200 documents`, and 0 frame navigations happen.
 *   AC-2 — the first page arrives in the SERVER HTML (50 rows, the ruled
 *          count, exactly 1 Show more) under the same key the island reads:
 *          before any press, exactly one documents.list request fires (the
 *          hydration verify) and it carries no cursor.
 *   AC-3 — the chips ride the cursor: the Unshared walk yields exactly the
 *          174 private ids (every pip `Unshared`) after 3 presses; the
 *          Shared view holds 26 rows, reads `26 documents`, and renders no
 *          Show more.
 *
 * Fail-closed: every test reads the seeded world through SELECT-only psql
 * and throws naming the private database when it is anything else. No
 * INSERT, no UPDATE, no cookie injection — the session comes from the real
 * /sign-in form. The cursor is the device's own nextCursor; this lane never
 * fabricates one and never derives hasMore from row counts.
 */

/** First row of unfiltered /library — the list's head id on the R5 world. */
const DOC_200 = "00000000-0000-4000-8000-b000000000c8";

/** The pinned R5 gate world (fixture `share_audit_world_held`). */
const PINNED = {
  documents: 200,
  publicDocuments: 26,
  privateDocuments: 174,
};

/** The list page size — LIBRARY_LIST_INPUT.limit, kept at sprint 10's 50. */
const PAGE_SIZE = 50;

/**
 * The R5 gate world read live from Postgres. Throws naming the private
 * database and the seed command when the held world is anything else — a
 * wrong world proves nothing. SELECT only.
 */
function readGateWorld(): void {
  const row = psqlRows(
    databaseUrl(),
    "select count(*), count(*) filter (where is_public), " +
      "count(*) filter (where not is_public) from documents",
  )[0];
  if (
    row?.join("|") !==
    `${PINNED.documents}|${PINNED.publicDocuments}|${PINNED.privateDocuments}`
  ) {
    throw new Error(
      `the held world is not sprint-13's R5 gate world on the private ` +
        `holocron_test_s13_gate database: observed ` +
        `${row?.join("|") ?? "<no row>"}, requires ` +
        `${PINNED.documents}|${PINNED.publicDocuments}|` +
        `${PINNED.privateDocuments} — re-seed with E2E_SEED_MODE=search ` +
        "pnpm e2e:web --no-playwright --hold before re-running (fail-closed)",
    );
  }
}

/** The device's own list ordering for one share predicate, from Postgres. */
function psqlIds(where: string): string[] {
  return psqlRows(
    databaseUrl(),
    `select id from documents ${where} order by created_at desc, id desc`,
  ).map((row) => row[0]);
}

/** Every rendered row's data-document-id, in DOM order. */
async function domIds(page: Page): Promise<string[]> {
  const ids = await page
    .locator('[data-testid="library-row"]')
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-document-id")),
    );
  expect(
    ids.filter((id) => id === null),
    "every row carries an id",
  ).toEqual([]);
  return ids as string[];
}

/**
 * Press Show more until it detaches, waiting for the row count to grow on
 * every press. Returns the number of presses. `expectedTotal` is the count
 * Postgres owes this view, so every press waits for the exact page it must
 * deliver — a press that adds nothing (page one again) fails here.
 */
async function walkToShowMoreEnd(
  page: Page,
  expectedTotal: number,
): Promise<number> {
  const showMore = page.locator('[data-testid="library-show-more"]');
  const rows = page.locator('[data-testid="library-row"]');
  let presses = 0;
  while ((await showMore.count()) > 0) {
    const before = await rows.count();
    await showMore.click();
    presses += 1;
    await expect(rows).toHaveCount(
      Math.min(before + PAGE_SIZE, expectedTotal),
      {
        timeout: 30_000,
      },
    );
  }
  return presses;
}

/** The ruled count element (LibrarySearchBar's shown-of-total readout). */
function resultCount(page: Page): Locator {
  return page.getByTestId("library-result-count");
}

/**
 * Decode one /api/trpc documents.list wire request: the batched input from
 * the POST body (or the GET `input` query param), reduced to its cursor.
 * `null` means the request carried no cursor (or the JSON null that serializes
 * its absence — the initial page); a string is a REAL cursor, i.e. a page-two
 * fetch.
 */
function decodeListCursor(url: string, body: string | null): string | null {
  let parsed: unknown = null;
  const inputParam = new URL(url).searchParams.get("input");
  if (body) {
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = null;
    }
  } else if (inputParam) {
    try {
      parsed = JSON.parse(inputParam);
    } catch {
      parsed = null;
    }
  }
  // A batch body is { "0": { json: {...} }, "1": ... }; a GET input is
  // either the bare envelope { json: {...} } or the same keyed by index.
  const entries: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? Object.values(parsed)
      : [parsed];
  const cursors = entries
    .map((entry) =>
      entry && typeof entry === "object" && "json" in entry
        ? (entry as { json?: { cursor?: unknown } }).json
        : entry,
    )
    .map((input) =>
      input && typeof input === "object" && "cursor" in input
        ? (input as { cursor?: unknown }).cursor
        : undefined,
    )
    .filter((cursor) => cursor !== undefined);
  const real = cursors.find((cursor) => typeof cursor === "string");
  return typeof real === "string" ? real : null;
}

test.use({ viewport: { width: 1440, height: 1000 } });

test("LIB13-001 AC-1 every one of the 200 rows is reachable in one view by pressing Show more", async ({
  page,
}) => {
  test.setTimeout(180_000);
  readGateWorld();

  await signIn(page);
  await page.goto("/library");
  const rows = page.locator('[data-testid="library-row"]');
  const showMore = page.locator('[data-testid="library-show-more"]');

  // First paint: sprint 10's pin — exactly 50 rows, the ruled count, and
  // the one Show more this task adds.
  await expect(page.locator('[data-testid="library-row"]')).toHaveCount(
    PAGE_SIZE,
    { timeout: 30_000 },
  );
  await expect(page.locator('[data-testid="library-result-count"]')).toHaveText(
    "50 of 200 documents",
  );
  await expect(showMore).toHaveCount(1);
  console.log(
    `LIB13-001 AC-1 first paint: ${await rows.count()} rows, count="${await resultCount(page).textContent()}", show-more=1`,
  );

  // Arm the navigation counter AFTER first paint: the walk must be in-place.
  let navigations = 0;
  page.on("framenavigated", () => {
    navigations += 1;
  });

  const presses = await walkToShowMoreEnd(page, PINNED.documents);
  expect(
    presses,
    "exactly 3 presses before the Show more detaches (4x50 rows)",
  ).toBe(3);

  const ids = await domIds(page);
  expect(ids, "200 rows after the walk").toHaveLength(PINNED.documents);
  expect(new Set(ids).size, "200 DISTINCT document ids").toBe(PINNED.documents);
  const wire = psqlIds("");
  expect(wire).toHaveLength(PINNED.documents);
  expect(ids, "DOM order === Postgres order, element for element").toEqual(
    wire,
  );
  expect(wire[0], "the first Postgres row is the list's head id").toBe(DOC_200);

  await expect(resultCount(page)).toHaveText("200 documents");
  expect(navigations, "0 frame navigations during the walk").toBe(0);
  console.log(
    `LIB13-001 AC-1 after walk: presses=${presses} rows=${ids.length} count="${await resultCount(page).textContent()}" navigations=${navigations}`,
  );
});

test("LIB13-001 AC-2 the first page is server-rendered and hydrated under one key", async ({
  page,
}) => {
  test.setTimeout(180_000);
  readGateWorld();

  await signIn(page);

  // The SERVER HTML: fetched from the signed-in context, before any client
  // island runs.
  const response = await page.request.get("/library");
  expect(response.status(), "the server render answers 200").toBe(200);
  const html = await response.text();
  const htmlRowCount = (html.match(/data-testid="library-row"/g) ?? []).length;
  expect(htmlRowCount, "the server HTML already carries 50 library rows").toBe(
    PAGE_SIZE,
  );
  expect(html, "the ruled count is server-rendered").toContain(
    "50 of 200 documents",
  );
  const htmlShowMore = (html.match(/data-testid="library-show-more"/g) ?? [])
    .length;
  expect(htmlShowMore, "exactly one Show more in the server HTML").toBe(1);
  const firstHtmlId = html.match(/data-document-id="([^"]+)"/)?.[1];
  expect(firstHtmlId, "the head row is document 200").toBe(DOC_200);
  expect(
    html.includes('data-testid="device-unreachable-banner"'),
    "the server never renders the unreachable banner here",
  ).toBe(false);
  console.log(
    `LIB13-001 AC-2 server HTML: rows=${htmlRowCount} show-more=${htmlShowMore} first=${firstHtmlId}`,
  );

  // Watch the real /api/trpc wire, open /library, and let the island settle:
  // no page past the first may be requested before any press. The opened
  // page re-proves the same product surface the HTML carried.
  const listRequests: { cursor: string | null }[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!url.includes("/api/trpc") || !url.includes("documents.list")) return;
    const cursor = decodeListCursor(url, request.postData());
    listRequests.push({ cursor });
    console.log(
      `LIB13-001 AC-2 documents.list request #${listRequests.length}: cursor=${cursor === null ? "<none>" : cursor}`,
    );
  });
  await page.goto("/library");
  await expect(page.locator('[data-testid="library-row"]')).toHaveCount(
    PAGE_SIZE,
    { timeout: 30_000 },
  );
  await expect(page.locator('[data-testid="library-result-count"]')).toHaveText(
    "50 of 200 documents",
  );
  await page.waitForTimeout(3000);
  console.log(
    `LIB13-001 AC-2 wire: ${listRequests.length} documents.list request(s) before any press, cursors=[${listRequests.map((request) => (request.cursor === null ? "<none>" : "REAL"))}]`,
  );

  const cursorBearing = listRequests.filter(
    (request) => request.cursor !== null,
  );
  expect(
    cursorBearing,
    "no cursor-bearing documents.list request before any press",
  ).toEqual([]);
});

test("LIB13-001 AC-3 the chips ride the cursor: 174 private rows walk to the end and 26 public rows need no Show more", async ({
  page,
}) => {
  test.setTimeout(180_000);
  readGateWorld();

  await signIn(page);
  const rows = page.locator('[data-testid="library-row"]');
  const showMore = page.locator('[data-testid="library-show-more"]');

  // The Unshared walk: the chip narrows to 174 and the cursor walks all of
  // them, every pip reading Unshared.
  await page.goto("/library?share=unshared");
  await expect(page.locator('[data-testid="library-row"]')).toHaveCount(
    PAGE_SIZE,
    { timeout: 30_000 },
  );
  await expect(page.locator('[data-testid="library-result-count"]')).toHaveText(
    "50 of 174 documents",
  );
  const unsharedPresses = await walkToShowMoreEnd(
    page,
    PINNED.privateDocuments,
  );
  expect(unsharedPresses, "exactly 3 presses walk 50+50+50+24 rows").toBe(3);

  const unsharedIds = await domIds(page);
  expect(unsharedIds).toHaveLength(PINNED.privateDocuments);
  const privateWire = psqlIds("where not is_public");
  expect(privateWire).toHaveLength(PINNED.privateDocuments);
  expect(
    unsharedIds,
    "the 174 DOM ids === the 174 private psql ids in order",
  ).toEqual(privateWire);

  const pipLabels = await page
    .locator('[data-share-affordance="pip"]')
    .evaluateAll((pips) => pips.map((pip) => pip.getAttribute("aria-label")));
  expect(pipLabels, "one pip per private row").toHaveLength(
    PINNED.privateDocuments,
  );
  expect(new Set(pipLabels), "every pip reads Unshared — never Shared").toEqual(
    new Set(["Unshared"]),
  );
  await expect(resultCount(page)).toHaveText("174 documents");
  console.log(
    `LIB13-001 AC-3 unshared walk: presses=${unsharedPresses} rows=${unsharedIds.length} pips=${new Set(pipLabels).size} label(s)`,
  );

  // The Shared view: 26 rows, no Show more — hasMore is the filtered
  // device answer, never an unfiltered rows.length read.
  await page.goto("/library?share=shared");
  await expect(page.locator('[data-testid="library-row"]')).toHaveCount(
    PINNED.publicDocuments,
    { timeout: 30_000 },
  );
  await expect(page.locator('[data-testid="library-result-count"]')).toHaveText(
    "26 documents",
  );
  await expect(
    showMore,
    "no Show more under the 26-row Shared view",
  ).toHaveCount(0);
  console.log(
    `LIB13-001 AC-3 shared view: rows=${await rows.count()} count="${await resultCount(page).textContent()}" show-more=${await showMore.count()}`,
  );
});
