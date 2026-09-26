import { expect, type Locator, type Page, test } from "@playwright/test";

import { databaseUrl, psqlRows, signIn } from "../sprint-10/library-world";

/**
 * LIB13-002 — the archive-wide public count rides the page as a SECOND
 * documents.list query ({limit: 1, filters: {isPublic: true}}) — the
 * device's own count(*), never derived from loaded rows — and feeds the
 * Share state facet's closed-trigger summary `<n> public` on every Library
 * view.
 *
 *   AC-1 — on the held R5 gate world (200|26|174), the server HTML already
 *          carries `26 public` and exactly one closed Share state control
 *          reads it at first paint, equal to psql.
 *   AC-2 — the count is WORLD-WIDE: the cell view, the Shared view and a q
 *          view all read `26 public` while the ruled count stays
 *          view-scoped (`35 documents`, `26 documents`).
 *   AC-3 — the count moves with Postgres: document 200 shared through the
 *          real authed wire lifts it to `27 public` (psql 27); the unshare
 *          restores `26 public` and `f|NULL`. A finally block unshares
 *          whenever psql does not read `f|NULL`.
 *
 * Fail-closed: every Postgres oracle is SELECT-only; the only writes ride
 * the real authed documents.share / documents.unshare mutations from the
 * signed-in context (the session comes from the real /sign-in form). A
 * wrong world throws naming the private database instead of proving
 * nothing. The summary is never expected to read `0 public` — a failed or
 * pending count read renders no summary at all.
 */

/** Document 200 — the list's head row on the R5 world, seeded private. */
const DOC_200 = "00000000-0000-4000-8000-b000000000c8";

/** The pinned R5 gate world (fixture `share_audit_world_held`). */
const PINNED_PUBLIC = 26;

/**
 * The R5 gate world read live from Postgres. Throws naming the private
 * database and the seed command when the held world is anything else.
 * SELECT only.
 */
function readGateWorld(): void {
  const row = psqlRows(
    databaseUrl(),
    "select count(*), count(*) filter (where is_public), " +
      "count(*) filter (where not is_public) from documents",
  )[0];
  if (row?.join("|") !== "200|26|174") {
    throw new Error(
      `the held world is not sprint-13's R5 gate world on the private ` +
        `holocron_test_s13_gate database: observed ` +
        `${row?.join("|") ?? "<no row>"}, requires 200|26|174 — re-seed ` +
        "with E2E_SEED_MODE=search pnpm e2e:web --no-playwright --hold " +
        "before re-running (fail-closed)",
    );
  }
}

/** One trimmed psql cell — the SELECT-only count oracle. */
function psqlCount(sqlText: string): string {
  const value = psqlRows(databaseUrl(), sqlText)[0]?.[0];
  if (value === undefined) {
    throw new Error("the Postgres count oracle returned no row");
  }
  return value;
}

/** `is_public|share_token-or-NULL` for document 200, psql's own spelling. */
function doc200State(): string {
  const row = psqlRows(
    databaseUrl(),
    "select is_public, coalesce(share_token,'NULL') from documents " +
      `where id='${DOC_200}'`,
  )[0];
  if (row === undefined) {
    throw new Error("the document-200 oracle returned no row");
  }
  return row.join("|");
}

/** The Share state facet's closed-trigger summary element. */
function shareSummary(page: Page): Locator {
  return page.locator('[data-testid="library-filter-share-summary"]');
}

/** Post the real authed share wire from the signed-in context. */
async function wireShare(page: Page, documentId: string): Promise<void> {
  const response = await page.request.post("/api/trpc/documents.share", {
    data: { id: documentId },
    headers: { "content-type": "application/json" },
  });
  expect(
    response.status(),
    `documents.share answered ${response.status()}: ${(await response.text()).slice(0, 300)}`,
  ).toBe(200);
}

/** Post the real authed unshare wire from the signed-in context. */
async function wireUnshare(page: Page, documentId: string): Promise<void> {
  const response = await page.request.post("/api/trpc/documents.unshare", {
    data: { id: documentId },
    headers: { "content-type": "application/json" },
  });
  expect(
    response.status(),
    `documents.unshare answered ${response.status()}: ${(await response.text()).slice(0, 300)}`,
  ).toBe(200);
}

test.use({ viewport: { width: 1440, height: 1000 } });

test("LIB13-002 AC-1 the closed Share state control reads the archive-wide public count at first paint", async ({
  page,
}) => {
  test.setTimeout(180_000);
  readGateWorld();

  await signIn(page);

  // The SERVER HTML: fetched from the signed-in context before any client
  // island runs. The count is prefetched server-side, so the summary text
  // must already be in the payload.
  const response = await page.request.get("/library");
  expect(response.status(), "the server render answers 200").toBe(200);
  const html = await response.text();

  // The opened page: exactly one summary on the closed Share state control.
  await page.goto("/library");
  const summary = shareSummary(page);
  await expect(summary, "exactly one share summary").toHaveCount(1);
  await expect(summary).toHaveText(`${PINNED_PUBLIC} public`);
  await expect(
    page.locator('[data-testid="library-filter-share"]'),
    "the Share state trigger stays closed while the summary is read",
  ).toHaveAttribute("aria-expanded", "false");

  // The device's count equals Postgres's — not 0 (row-derived) and not the
  // whole archive (200).
  expect(
    psqlCount("select count(*) from documents where is_public"),
    "psql's public count equals the rendered summary",
  ).toBe(String(PINNED_PUBLIC));

  expect(
    html.includes(`${PINNED_PUBLIC} public`),
    "the server HTML already carries the public count (no client-only fetch)",
  ).toBe(true);
  expect(html.includes("0 public"), "never a row-derived 0 public").toBe(false);
  expect(html.includes("200 public"), "never the whole archive").toBe(false);
  console.log(
    `LIB13-002 AC-1: summary="${await summary.textContent()}" trigger=aria-expanded=false server-html=${html.includes(`${PINNED_PUBLIC} public`)} psql=${PINNED_PUBLIC}`,
  );
});

test("LIB13-002 AC-2 the count is world-wide on the cell view, the Shared view and a search view", async ({
  page,
}) => {
  test.setTimeout(180_000);
  readGateWorld();

  await signIn(page);
  const summary = shareSummary(page);
  const resultCount = page.locator('[data-testid="library-result-count"]');

  // The cell view: 35 filtered rows in the ruled count, 26 public in the
  // summary — the count query carries no chip.
  await page.goto("/library?category=research&type=deep&status=published");
  await expect(summary, "the cell view reads the world-wide count").toHaveText(
    `${PINNED_PUBLIC} public`,
  );
  await expect(
    page.locator('[data-testid="library-result-count"]'),
    "the cell view's ruled count stays view-scoped",
  ).toHaveText("35 documents");
  const cellObservation = {
    summary: await summary.textContent(),
    count: await resultCount.textContent(),
  };

  // The Shared view: 26 rows AND 26 public — the summary is not the view's
  // own count; it is the archive-wide one.
  await page.goto("/library?share=shared");
  await expect(
    summary,
    "the Shared view reads the world-wide count",
  ).toHaveText(`${PINNED_PUBLIC} public`);
  await expect(
    page.locator('[data-testid="library-result-count"]'),
    "the Shared view's ruled count is its own 26",
  ).toHaveText("26 documents");
  const sharedObservation = {
    summary: await summary.textContent(),
    count: await resultCount.textContent(),
  };

  // The q view: the search leg prefetches the count too.
  await page.goto("/library?q=latency");
  await expect(summary, "the q view reads the world-wide count").toHaveText(
    `${PINNED_PUBLIC} public`,
  );
  expect(await summary.count(), "exactly one summary on the q view").toBe(1);
  console.log(
    `LIB13-002 AC-2: cell="${cellObservation.summary}"+${cellObservation.count} shared="${sharedObservation.summary}"+${sharedObservation.count} q="${await summary.textContent()}"`,
  );
});

test("LIB13-002 AC-3 the count moves with Postgres after a real share and unshare", async ({
  page,
}) => {
  test.setTimeout(180_000);
  readGateWorld();
  expect(
    doc200State(),
    "document 200 starts private with no committed token",
  ).toBe("f|NULL");

  await signIn(page);
  await page.goto("/library");
  const summary = shareSummary(page);
  await expect(summary, "the summary starts at the held 26").toHaveText(
    `${PINNED_PUBLIC} public`,
  );

  try {
    // Share document 200 through the REAL authed wire; Postgres must move.
    await wireShare(page, DOC_200);
    expect(
      psqlCount("select count(*) from documents where is_public"),
      "psql lifts to 27 after the share",
    ).toBe("27");
    await page.reload();
    await expect(summary, "the reload reads the moved count").toHaveText(
      "27 public",
    );

    // Unshare through the same wire; the count and the row fall back.
    await wireUnshare(page, DOC_200);
    await page.reload();
    await expect(summary, "the reload reads the restored count").toHaveText(
      `${PINNED_PUBLIC} public`,
    );
    expect(doc200State(), "document 200 is back to f|NULL").toBe("f|NULL");
  } finally {
    // Restore whenever the world was left anything but f|NULL.
    if (doc200State() !== "f|NULL") {
      await wireUnshare(page, DOC_200);
    }
    expect(doc200State(), "document 200 restored to f|NULL").toBe("f|NULL");
  }
  console.log(
    `LIB13-002 AC-3: 26 -> 27 -> 26 with psql, document 200 ends ${doc200State()}`,
  );
});
