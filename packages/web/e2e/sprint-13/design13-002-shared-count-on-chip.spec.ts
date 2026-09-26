import { expect, type Locator, type Page, test } from "@playwright/test";

import { databaseUrl, psqlRows, signIn } from "../sprint-10/library-world";

/**
 * DESIGN13-002 — the Share state filter control shows the archive-wide
 * public count without being opened, on the two real surfaces the task
 * names:
 *
 *   AC-1 — the closed trigger's summary equals Postgres, on the held R5
 *          gate world (real chromium over the built vinext Worker at
 *          E2E_BASE_URL, a real /sign-in session in real D1, read-only
 *          psql over DATABASE_URL). At this task's landing the share
 *          facet's summary is still unfilled (LIB13-002 owns the field),
 *          so `0` summary elements is the RECORDED red — never a reason
 *          to write LibraryData here.
 *   AC-2 — the count stays on the filled amber pill after Shared is
 *          picked, and the result count narrows to the shared rows.
 *   AC-3 — the count follows a settled share/unshare of document 200 and
 *          never leads Postgres (every 50 ms paired sample of the summary
 *          and psql; zero samples read the new count while psql still
 *          reads the old one; zero frame navigations).
 *   AC-4 — the real Storybook production build (`cd packages/web && pnpm
 *          sandbox:capture`) served at E2E_STORYBOOK_URL, story ids
 *          resolved from the build's own index.json (never hardcoded):
 *          `Share Summary` and `Audit Share Summary` render the summary
 *          with the popup closed; `Active` (no summary) renders none.
 *
 * Fail-closed: the world tests read the seeded world through SELECT-only
 * psql and throw naming the private database when it is anything else;
 * the Storybook test refuses to run without E2E_STORYBOOK_URL and names
 * the stories the build does carry when a story id is missing. The only
 * share mutation anywhere is document 200's own row-menu toggle, restored
 * in `finally` so every run ends at `f|NULL` (R5).
 */

/** Document 200 — first row of unfiltered /library, always `f|NULL` at rest. */
const DOC_200 = "00000000-0000-4000-8000-b000000000c8";

/** The pinned R5 gate world (fixture `share_audit_world_held`). */
const PINNED = { documents: 200, publicDocuments: 26, privateDocuments: 174 };

/** The storybook id slug of a story name (spaces/punctuation → dashes). */
function storySlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

type StoryIndexEntry = { id?: string; title?: string; name?: string };
type StoryIndex = { entries?: Record<string, StoryIndexEntry> };

/** Fail closed, naming the variable — a storybook test without a build
 * grades nothing. */
function requireStorybookBase(): string {
  const base = process.env.E2E_STORYBOOK_URL;
  if (!base) {
    throw new Error(
      "E2E_STORYBOOK_URL is unset — build the sandbox first " +
        "(cd packages/web && pnpm sandbox:capture), serve it " +
        "(python3 -m http.server 6106 --bind 127.0.0.1 --directory " +
        "packages/web/storybook-static) and re-run with " +
        "E2E_STORYBOOK_URL=http://127.0.0.1:6106. A run without the real " +
        "build is refused rather than graded against nothing.",
    );
  }
  return base.replace(/\/+$/, "");
}

/** Resolve a story id from the build's own index.json — by title and story
 * name, never a hardcoded id. Fails closed naming what the build carries. */
async function storyIdFor(
  base: string,
  storyTitle: string,
  storyName: string,
): Promise<string> {
  const response = await fetch(`${base}/index.json`);
  if (!response.ok) {
    throw new Error(
      `GET ${base}/index.json answered ${response.status} — the served ` +
        "storybook build is not reachable; re-run sandbox:capture and the " +
        "http.server before this lane",
    );
  }
  const index = (await response.json()) as StoryIndex;
  const entries = Object.values(index.entries ?? {});
  const wanted = `--${storySlug(storyName)}`;
  const match = entries.find(
    (entry) =>
      entry.title === storyTitle &&
      (entry.name === storyName ||
        (entry.id ?? "").endsWith(wanted) ||
        (entry.id ?? "") === `${storySlug(storyTitle)}${wanted}`),
  );
  if (!match?.id) {
    const carried = entries
      .filter((entry) => entry.title === storyTitle)
      .map((entry) => entry.name ?? entry.id ?? "<unnamed>");
    throw new Error(
      `storybook index.json carries no story "${storyName}" under ` +
        `"${storyTitle}" (found: [${carried.join(", ")}]) — the build is ` +
        `stale or the story was not authored; re-run pnpm sandbox:capture ` +
        `over the current source`,
    );
  }
  return match.id;
}

/** Open one story of `Molecules/FilterBar` at the scenario's 1440x1000. */
async function openStory(
  page: Page,
  base: string,
  storyName: string,
): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const id = await storyIdFor(base, "Molecules/FilterBar", storyName);
  await page.goto(
    `${base}/iframe.html?id=${encodeURIComponent(id)}&viewMode=story`,
  );
  await expect(
    page.locator('[data-testid="library-filter-bar"]'),
    "the story frame mounts the FilterBar",
  ).toHaveCount(1, { timeout: 30_000 });
}

// ─── the held world (SELECT-only, fail-closed) ──────────────────────────────

/**
 * The R5 gate world read live from Postgres. Throws naming the private
 * database and the seed command when the held world is anything else — a
 * wrong world proves nothing. SELECT only: this lane never INSERTs and
 * never UPDATEs.
 */
function readGateWorld(): { publicCount: number } {
  const row = psqlRows(
    databaseUrl(),
    "select count(*), count(*) filter (where is_public), " +
      "count(*) filter (where not is_public) from documents",
  )[0];
  const total = Number(row?.[0]);
  const publicCount = Number(row?.[1]);
  const privateCount = Number(row?.[2]);
  if (
    total !== PINNED.documents ||
    publicCount !== PINNED.publicDocuments ||
    privateCount !== PINNED.privateDocuments
  ) {
    throw new Error(
      `the held world is not sprint-13's R5 gate world on the private ` +
        `holocron_test_s13_gate database: observed ` +
        `${row?.join("|") ?? "<no row>"}, requires ` +
        `${PINNED.documents}|${PINNED.publicDocuments}|` +
        `${PINNED.privateDocuments} — re-seed with E2E_SEED_MODE=search ` +
        "pnpm e2e:web --no-playwright --hold (the seed gate must print " +
        "documents=200 document_assets=6) before re-running (fail-closed)",
    );
  }
  return { publicCount };
}

/** `is_public|share_token` for document 200 — the settled-state oracle. */
function doc200State(): string {
  const rows = psqlRows(
    databaseUrl(),
    `select is_public, coalesce(share_token,'NULL') from documents where id='${DOC_200}'`,
  );
  if (rows.length !== 1) {
    throw new Error(
      `share-state oracle returned ${rows.length} rows for document 200`,
    );
  }
  return `${rows[0][0]}|${rows[0][1]}`;
}

/** document 200's live is_public, for the paired 50 ms samples. */
function doc200IsPublic(): string {
  const rows = psqlRows(
    databaseUrl(),
    `select is_public from documents where id='${DOC_200}'`,
  );
  return rows[0]?.[0] ?? "<no-row>";
}

// ─── governed product targets ───────────────────────────────────────────────

test.use({ viewport: { width: 1440, height: 1000 } });

/** The one count element R6 names — inside the Share state trigger. */
function shareSummary(page: Page): Locator {
  return page.locator('[data-testid="library-filter-share-summary"]');
}

/** The Share state combobox trigger (closed or open). */
function shareTrigger(page: Page): Locator {
  return page.locator('[data-testid="library-filter-share"]');
}

/** Document 200's row, by the product's own id — never by title. */
function doc200Row(page: Page): Locator {
  return page.locator(
    `[data-testid="library-row"][data-document-id="${DOC_200}"]`,
  );
}

async function assertSignedIn(page: Page): Promise<void> {
  await expect(page.locator('[data-testid="sign-in-form"]')).toHaveCount(0);
}

async function openRowMenu(row: Locator): Promise<Locator> {
  await row.locator('button[aria-label="More actions"]').click();
  const menu = row.page().locator('[data-slot="dropdown-menu-content"]');
  await expect(menu).toBeVisible();
  return menu;
}

async function clickMenuAction(
  row: Locator,
  name: "Share" | "Unshare",
): Promise<void> {
  const menu = await openRowMenu(row);
  await menu.getByRole("menuitem", { name, exact: true }).click();
}

async function gotoLibrary(page: Page): Promise<void> {
  await signIn(page);
  await page.goto("/library");
  await assertSignedIn(page);
  await expect(
    page.locator('[role="listbox"]'),
    "no facet popup is open on arrival",
  ).toHaveCount(0);
}

// ─────────────────────────────────────────────────────────────────────────────
// AC-1 — the closed Share state control shows the archive-wide count
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN13-002 AC-1 the closed Share state control shows the archive-wide count and it equals Postgres", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const world = readGateWorld();
  await gotoLibrary(page);

  const summary = shareSummary(page);
  await expect(
    summary,
    "exactly one summary element (the RED signature is 0)",
  ).toHaveCount(1);
  await expect(summary).toBeVisible();
  await expect(summary).toHaveText(`${world.publicCount} public`);
  await expect(summary).toHaveAttribute("aria-live", "polite");

  const inside = shareTrigger(page).locator(
    '[data-testid="library-filter-share-summary"]',
  );
  await expect(
    inside,
    "the summary lives inside the Share state trigger",
  ).toHaveCount(1);

  const triggerText = (await shareTrigger(page).innerText()).trim();
  expect(
    triggerText.startsWith("Share state"),
    `the trigger still begins with the facet label, read ${JSON.stringify(triggerText)}`,
  ).toBe(true);

  await expect(
    page.locator('[data-testid$="-summary"]'),
    "category, type and status render no summary",
  ).toHaveCount(1);

  console.log(
    `[DESIGN13-002] AC-1 db evidence: psql total|public|private = ` +
      `${PINNED.documents}|${world.publicCount}|${PINNED.privateDocuments}; ` +
      `summary text = ${JSON.stringify(await summary.textContent())}`,
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-2 — the count stays on the filled amber pill after Shared is picked
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN13-002 AC-2 the count stays on the filled amber pill after Shared is picked", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const world = readGateWorld();
  await gotoLibrary(page);

  await shareTrigger(page).click({ timeout: 15_000 });
  await page
    .getByRole("option", { name: "Shared", exact: true })
    .click({ timeout: 15_000 });
  await page.waitForURL((url) => url.searchParams.get("share") === "shared");

  const trigger = shareTrigger(page);
  await expect(trigger).toHaveAttribute("data-active", /.*/);
  const triggerText = (await trigger.innerText()).trim();
  expect(
    triggerText.startsWith("Shared"),
    `the audit pill names the picked value, read ${JSON.stringify(triggerText)}`,
  ).toBe(true);

  const summary = shareSummary(page);
  await expect(
    summary,
    "the summary survives the pick (0 elements is the negative control)",
  ).toHaveCount(1);
  await expect(summary).toHaveText(`${world.publicCount} public`);
  await expect(
    trigger.locator('[data-testid="library-filter-share-summary"]'),
  ).toHaveCount(1);

  await expect(
    page.locator('[data-testid="library-result-count"]'),
    "the filter narrows the archive to its public rows",
  ).toHaveText(`${world.publicCount} documents`);

  console.log(
    `[DESIGN13-002] AC-2 db evidence: psql public = ${world.publicCount}; ` +
      `summary text = ${JSON.stringify(await summary.textContent())}; ` +
      `result count = 26 documents`,
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-3 — the count follows a settled share/unshare and never leads Postgres
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN13-002 AC-3 the count follows a settled share and unshare of document 200 and never leads Postgres", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const world = readGateWorld();
  await gotoLibrary(page);

  const summary = shareSummary(page);
  await expect(summary).toHaveCount(1);
  await expect(summary).toHaveText(`${world.publicCount} public`);
  expect(doc200State()).toBe("f|NULL");

  let navigations = 0;
  const onNavigated = () => {
    navigations += 1;
  };
  page.on("framenavigated", onNavigated);

  const row = doc200Row(page);
  await expect(row).toBeVisible();

  const settledText = `${world.publicCount + 1} public`;
  let leadingSamples = 0;

  try {
    await clickMenuAction(row, "Share");

    // Every 50 ms until the summary reads the new count (max 10000 ms),
    // pair the rendered count with Postgres; count every sample that
    // reads the new count while psql still reads the old one.
    const deadline = Date.now() + 10_000;
    let settled = false;
    while (Date.now() < deadline) {
      const text = (
        (await summary.count()) === 1 ? await summary.textContent() : null
      )?.trim();
      const dbValue = doc200IsPublic();
      if (text === settledText && dbValue === "f") leadingSamples += 1;
      if (text === settledText && dbValue === "t") {
        settled = true;
        break;
      }
      await page.waitForTimeout(50);
    }
    expect(
      settled,
      `the summary never read ${settledText} within 10000 ms after the ` +
        `share (psql now reads ${doc200IsPublic()}; leading samples: ` +
        `${leadingSamples})`,
    ).toBe(true);
    expect(doc200IsPublic()).toBe("t");
    expect(
      leadingSamples,
      "samples reading the new count while psql still read f — an " +
        "optimistic bump that leads Postgres",
    ).toBe(0);

    await clickMenuAction(row, "Unshare");
    await expect(summary, "the summary follows the settled unshare").toHaveText(
      `${world.publicCount} public`,
      { timeout: 10_000 },
    );
    expect(doc200State()).toBe("f|NULL");
    expect(navigations, "framenavigated count").toBe(0);
  } finally {
    page.off("framenavigated", onNavigated);
    // Restore through the row menu if psql does not read f|NULL — the
    // standing documents are never left shared (R5). No SQL write here:
    // the toggle is the product's own path.
    try {
      if (doc200State() !== "f|NULL") {
        await clickMenuAction(doc200Row(page), "Unshare");
      }
    } catch (restoreError) {
      console.error(
        `[DESIGN13-002] AC-3 row-menu restore failed: ${String(restoreError)}`,
      );
    }
    const endState = doc200State();
    console.log(
      `[DESIGN13-002] AC-3 db evidence: doc 200 end state = ${endState}; ` +
        `leading samples = ${leadingSamples}; navigations = ${navigations}`,
    );
    expect(
      endState,
      "document 200 must end at f|NULL — every run restores the R5 world",
    ).toBe("f|NULL");
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-4 — the summary in the real Storybook build (popup closed)
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN13-002 AC-4 in the real Storybook build the summary renders beside the name in both the resting and the audit trigger", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const base = requireStorybookBase();

  // ── `Share Summary`: the resting outline trigger carries the count ────
  await openStory(page, base, "Share Summary");
  await expect(
    page.locator('[role="listbox"]'),
    "the popup stays closed",
  ).toHaveCount(0);
  const summary = shareSummary(page);
  await expect(
    summary,
    "exactly one summary element (the RED signature is 0)",
  ).toHaveCount(1);
  await expect(summary).toBeVisible();
  await expect(summary).toHaveText("26 public");
  await expect(summary).toHaveAttribute("aria-live", "polite");
  const fontVariantNumeric = await summary.evaluate(
    (element) => getComputedStyle(element).fontVariantNumeric,
  );
  expect(
    fontVariantNumeric,
    `tabular-nums keeps 26 → 27 from jittering the trigger (got ${fontVariantNumeric})`,
  ).toContain("tabular-nums");

  // ── `Audit Share Summary`: the amber pill keeps the count ─────────────
  await openStory(page, base, "Audit Share Summary");
  await expect(page.locator('[role="listbox"]')).toHaveCount(0);
  const auditTrigger = shareTrigger(page);
  await expect(
    auditTrigger,
    "the emphasized audit state is on",
  ).toHaveAttribute("data-active", /.*/);
  const auditText = (await auditTrigger.innerText()).trim();
  expect(
    auditText.startsWith("Shared"),
    `the audit pill names the picked value, read ${JSON.stringify(auditText)}`,
  ).toBe(true);
  const auditSummary = shareSummary(page);
  await expect(auditSummary).toHaveCount(1);
  await expect(auditSummary).toHaveText("26 public");

  // ── `Active`: no facet supplies a summary, so none renders ────────────
  await openStory(page, base, "Active");
  await expect(
    page.locator('[data-testid$="-summary"]'),
    "an absent summary renders zero elements, never an empty span",
  ).toHaveCount(0);
});
