import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Locator, type Page, test } from "@playwright/test";

import { databaseUrl, psqlRows, signIn } from "../sprint-10/library-world";

/**
 * DESIGN13-003 — the Shared filter with nothing public states the answer in
 * words, on the harness's EMPTY run-world (E2E_SEED_MODE=empty, psql 0|0):
 *
 *   AC-1 — `/library?share=shared` renders `[data-testid="empty-state-
 *          nothing-public"]` titled `Nothing is public` with the sentence
 *          `No document is shared under your name right now.`, no button,
 *          no row, FilterBar's `library-clear-filters` as the way back, and
 *          no generic no-matches copy anywhere.
 *   AC-2 — a search under the Shared filter (`?share=shared&q=zzzz`) keeps
 *          the ordinary `no-matches` render — never a security answer.
 *   AC-3 — another chip beside Shared (`?share=shared&status=published`)
 *          keeps the ordinary `no-matches` render.
 *   AC-4 — the bare archive (`/library`) keeps `empty-archive`; the
 *          Unshared filter (`?share=unshared`) keeps `no-matches`; neither
 *          renders `nothing-public`.
 *
 * Fail-closed: every test starts with a SELECT-only psql preflight that
 * throws naming the empty world unless it reports exactly `0|0`. Nothing is
 * inserted, updated or deleted anywhere in this spec — the empty world comes
 * only from the harness hold (`E2E_SEED_MODE=empty pnpm e2e:web
 * --no-playwright --hold`), which re-seeds the gate database, which is why
 * this spec runs after every search-world step.
 */

/** Absolute repo root (packages/web/e2e/sprint-13 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** The empty world, read live — SELECT only, fail-closed. */
function readEmptyWorld(): void {
  const rows = psqlRows(
    databaseUrl(),
    "select count(*), count(*) filter (where is_public) from documents",
  );
  const row = rows[0];
  if (rows.length !== 1 || row?.[0] !== "0" || row?.[1] !== "0") {
    throw new Error(
      `design13-003 empty world mismatch: psql read ` +
        `${JSON.stringify(row ?? "<no row>")}, requires exactly "0|0" — ` +
        "this spec proves the nothing-public statement on the harness's " +
        "EMPTY run-world only; re-seed it with E2E_SEED_MODE=empty " +
        "HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=$DATABASE_URL " +
        "pnpm e2e:web --no-playwright --hold (the seed gate must print " +
        "documents=0 document_assets=0) before re-running (fail-closed)",
    );
  }
}

test.use({ viewport: { width: 1440, height: 1000 } });

/** The nothing-public statement — the variant this task adds. */
function nothingPublic(page: Page): Locator {
  return page.locator('[data-testid="empty-state-nothing-public"]');
}

/** The generic filtered-empty render — must survive untouched elsewhere. */
function noMatches(page: Page): Locator {
  return page.locator('[data-testid="empty-state-no-matches"]');
}

/** Capture the AC-1 evidence screenshot into the cycle's green directory. */
async function captureNothingPublic(page: Page): Promise<string> {
  const file = path.join(
    REPO_ROOT,
    ".tmp",
    "DESIGN13-003",
    process.env.DESIGN13_CYCLE ?? "cycle-1",
    "green",
    "nothing-public.png",
  );
  mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file });
  return file;
}

// ─────────────────────────────────────────────────────────────────────────────
// AC-1 — the Shared filter with nothing public states it in words
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN13-003 AC-1 the Shared filter with nothing public states it in words, with no action and no generic no-matches copy", async ({
  page,
}) => {
  test.setTimeout(120_000);
  readEmptyWorld();
  await signIn(page);
  await page.goto("/library?share=shared");

  const statement = nothingPublic(page);
  await expect(
    statement,
    "exactly one nothing-public statement (the RED signature is 0 — the page routes the filtered empty to no-matches)",
  ).toHaveCount(1);
  await expect(statement).toBeVisible();

  // The answer, in its own words.
  await expect(statement.locator('[data-slot="empty-title"]')).toHaveText(
    "Nothing is public",
  );
  await expect(statement.locator('[data-slot="empty-description"]')).toHaveText(
    "No document is shared under your name right now.",
  );

  // It is an answer, not an error state: no button inside it.
  await expect(
    statement.locator("button"),
    "the statement carries no action button",
  ).toHaveCount(0);

  // No rows, and the way back lives in the FilterBar.
  await expect(
    page.locator('[data-testid="library-row"]'),
    "a zero-row answer renders zero rows",
  ).toHaveCount(0);
  await expect(
    page.locator('[data-testid="library-clear-filters"]'),
    "the FilterBar's Clear filters is the way back",
  ).toHaveCount(1);

  // The generic filtered-empty render is gone from this view. Its two
  // strings — `No matches` and `Nothing matches these filters.` — are copy
  // the no-matches variant alone owns, so a zero component count is the
  // whole claim (policy: no generic-root text scans).
  await expect(
    noMatches(page),
    "the generic no-matches render is gone, so its `No matches` / `Nothing matches these filters.` copy cannot appear",
  ).toHaveCount(0);

  const screenshot = await captureNothingPublic(page);
  console.log(
    `[DESIGN13-003] AC-1 db evidence: psql documents|public = 0|0; ` +
      `statement title = "Nothing is public"; screenshot = ${screenshot}`,
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-2 — a search under Shared that finds nothing keeps no-matches
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN13-003 AC-2 a search under the Shared filter that finds nothing keeps the ordinary no-matches copy", async ({
  page,
}) => {
  test.setTimeout(120_000);
  readEmptyWorld();
  await signIn(page);
  await page.goto("/library?share=shared&q=zzzz");

  const filtered = noMatches(page);
  await expect(filtered, "the search empty keeps no-matches").toHaveCount(1);
  await expect(filtered.locator("p")).toHaveText(
    'Nothing matched "zzzz" with these filters.',
  );
  await expect(
    nothingPublic(page),
    "a failed search is never reported as a security answer (the `Nothing is public` copy is owned by the variant alone, so 0 elements is the whole claim)",
  ).toHaveCount(0);
  console.log(
    `[DESIGN13-003] AC-2 db evidence: psql 0|0; no-matches paragraph = ` +
      `"Nothing matched \\"zzzz\\" with these filters."`,
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-3 — another chip beside Shared keeps no-matches
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN13-003 AC-3 another chip beside Shared keeps the ordinary no-matches copy", async ({
  page,
}) => {
  test.setTimeout(120_000);
  readEmptyWorld();
  await signIn(page);
  await page.goto("/library?share=shared&status=published");

  const filtered = noMatches(page);
  await expect(
    filtered,
    "an extra chip beside Shared keeps no-matches",
  ).toHaveCount(1);
  await expect(filtered.locator("p")).toHaveText(
    "Nothing matches these filters.",
  );
  await expect(
    nothingPublic(page),
    "an extra chip beside Shared is never reported as a security answer (the `Nothing is public` copy is owned by the variant alone)",
  ).toHaveCount(0);
  console.log(
    "[DESIGN13-003] AC-3 db evidence: psql 0|0; no-matches paragraph = " +
      '"Nothing matches these filters."',
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-4 — the bare archive and the Unshared filter keep their own states
// ─────────────────────────────────────────────────────────────────────────────

test("DESIGN13-003 AC-4 the bare empty archive and the Unshared filter keep their own states", async ({
  page,
}) => {
  test.setTimeout(120_000);
  readEmptyWorld();
  await signIn(page);

  // The bare zero: no chip, no q → empty-archive, byte-for-byte unchanged.
  await page.goto("/library");
  const archive = page.locator('[data-testid="empty-state-empty-archive"]');
  await expect(archive, "the bare empty archive keeps its state").toHaveCount(
    1,
  );
  await expect(archive.locator('[data-slot="empty-title"]')).toHaveText(
    "The archive is empty",
  );
  await expect(nothingPublic(page)).toHaveCount(0);

  // The Unshared chip: a filtered empty → no-matches, unchanged.
  await page.goto("/library?share=unshared");
  await expect(
    noMatches(page),
    "the Unshared filter keeps no-matches",
  ).toHaveCount(1);
  await expect(nothingPublic(page)).toHaveCount(0);
  const archiveAfter = await page
    .locator('[data-testid="empty-state-empty-archive"]')
    .count();
  expect(
    archiveAfter,
    "the empty-archive state never renders while a chip is set",
  ).toBe(0);
  console.log(
    "[DESIGN13-003] AC-4 db evidence: psql 0|0; /library → empty-archive " +
      '"The archive is empty"; ?share=unshared → no-matches',
  );
});
