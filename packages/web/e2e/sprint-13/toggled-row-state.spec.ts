import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";

import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  appendRecord,
  databaseUrl,
  evidencePath,
  psqlRows,
  readShareAuditWorld,
  signIn,
} from "./share-audit-world";

/**
 * E2E13-003 — the locked UC-SHARE-02 edge flow: document 200 toggled from
 * its row changes state and counts in place, reads `Public` before any
 * further share action, and is restored in a finally block.
 *
 * Real chromium over the held R5 search world (fixture
 * `share_audit_world_held`): the built vinext Worker on 127.0.0.1:8788, the
 * real origin behind the device origin 127.0.0.1:14112, and READ-ONLY psql
 * over DATABASE_URL (holocron_test_s13_gate — 200 documents, 26 public,
 * 174 private). The session is minted by the REAL /sign-in form (BetterAuth
 * into real D1); no cookie injection, no route interception, no test.skip,
 * and never a direct SQL write to any document.
 *
 * Document 200 (`00000000-0000-4000-8000-b000000000c8`) is the only
 * document this flow writes, always through the product: the row's `···`
 * menu for the toggles, the real authed `documents.unshare` wire for the
 * finally restore. psql is SELECT-only everywhere in this lane.
 *
 * Frame-sampled, never a single poll (TC-3): a requestAnimationFrame loop
 * records, per frame, whether the row shows `Public` and whether its pip
 * carries `data-pulsing="true"`, while a parallel psql `\watch` session
 * stamps `is_public` about every 5 ms with the server's own
 * `clock_timestamp()`. `ui_public_while_postgres_false` counts frames
 * showing `Public` stamped before the first psql `t`; the pulse assertions
 * count rising edges of `data-pulsing` before and after the
 * documents.share response resolved.
 *
 * The four records of gate steps 27-30 land, in order, on the frozen
 * human-flows artifact via E2E13-001's appendRecord. The finally block runs
 * pass or fail (TC-4): it reads psql and, unless document 200 is already
 * `f|NULL`, posts the real `documents.unshare` from the signed-in context,
 * then asserts `f|NULL` and the world-wide `26|174` before the test ends.
 */

const FLOW_ID =
  "UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing";
const DOC_200 = "00000000-0000-4000-8000-b000000000c8";

test.use({ viewport: { width: 1440, height: 1000 } });

type FrameSample = { t: number; public: boolean; pulsing: boolean };
type PsqlStamp = { t: number; value: string };

/** The frozen artifact the four gate-step records land on. */
function artifactFile(): string {
  return evidencePath(FLOW_ID);
}

/** One trimmed psql cell — SELECT-only, fail-closed on an empty read. */
function psqlScalar(sqlText: string): string {
  const rows = psqlRows(databaseUrl(), sqlText);
  const value = rows[0]?.[0];
  if (value === undefined) {
    throw new Error(
      `the Postgres oracle returned no row for: ${sqlText} (fail-closed)`,
    );
  }
  return value;
}

/** `is_public|share_token-or-NULL` for document 200, psql's own spelling. */
function doc200State(): string {
  const row = psqlRows(
    databaseUrl(),
    `select is_public, coalesce(share_token,'NULL') from documents where id='${DOC_200}'`,
  )[0];
  if (row === undefined || row.length === 0) {
    throw new Error(
      "the share-state oracle returned no row for document 200 (fail-closed)",
    );
  }
  return row.join("|");
}

/** Bare `is_public` for document 200 — `t` or `f`. */
function doc200IsPublic(): string {
  return psqlScalar(`select is_public from documents where id='${DOC_200}'`);
}

/** `public|private` for the whole archive — the world-wide count oracle. */
function worldCounts(): string {
  const row = psqlRows(
    databaseUrl(),
    "select count(*) filter (where is_public), " +
      "count(*) filter (where not is_public) from documents",
  )[0];
  if (row === undefined || row.length === 0) {
    throw new Error("the world-count oracle returned no row (fail-closed)");
  }
  return row.join("|");
}

/** The subject row, located only by its data-document-id (never by title). */
function doc200Row(page: Page): Locator {
  return page.locator(
    `[data-testid="library-row"][data-document-id="${DOC_200}"]`,
  );
}

function pipOf(row: Locator): Locator {
  return row.locator('[data-share-affordance="pip"]');
}

function shareSummary(page: Page): Locator {
  return page.locator('[data-testid="library-filter-share-summary"]');
}

/** Rows in the cell whose pip visibly states `Public`. */
async function countPublicPips(page: Page): Promise<number> {
  const texts = await page
    .locator('[data-share-affordance="pip"]')
    .allInnerTexts();
  return texts.filter((text) => text.trim() === "Public").length;
}

/** 1-based position of document 200 among the cell's rendered rows. */
async function rowIndexInCell(page: Page): Promise<number> {
  const ids = await page
    .locator('[data-testid="library-row"]')
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-document-id")),
    );
  const index = ids.indexOf(DOC_200);
  expect(
    index,
    `document 200 must be a rendered row of the cell (found at index ${index})`,
  ).toBeGreaterThanOrEqual(0);
  return index + 1;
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
    .evaluateAll((elements) =>
      elements.map((element) =>
        (element.textContent ?? "").replace(/\s+/g, " ").trim(),
      ),
    );
}

/** Install the per-frame sampler over the subject row's pip. */
async function startFrameSampler(page: Page): Promise<void> {
  await page.evaluate((subjectId) => {
    const win = window as unknown as {
      __e2e13Samples?: FrameSample[];
      __e2e13Stop?: boolean;
    };
    const samples: FrameSample[] = [];
    win.__e2e13Samples = samples;
    win.__e2e13Stop = false;
    const step = () => {
      if (win.__e2e13Stop) return;
      const pip = document.querySelector(
        `[data-document-id="${subjectId}"] [data-share-affordance="pip"]`,
      );
      if (pip) {
        samples.push({
          t: performance.timeOrigin + performance.now(),
          public: (pip.textContent ?? "").includes("Public"),
          pulsing: pip.getAttribute("data-pulsing") === "true",
        });
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, DOC_200);
}

async function stopFrameSampler(page: Page): Promise<FrameSample[]> {
  return page.evaluate(() => {
    const win = window as unknown as {
      __e2e13Samples?: FrameSample[];
      __e2e13Stop?: boolean;
    };
    win.__e2e13Stop = true;
    return win.__e2e13Samples ?? [];
  });
}

/**
 * Sample Postgres's `is_public` for document 200 in ONE psql session
 * (`\watch 0.005` re-runs the query every 5ms), each row stamped by the
 * server's own `clock_timestamp()`. A stamp that reads `t` proves the write
 * had already landed at that instant, so the frame-vs-Postgres comparison
 * runs at ~5ms granularity — a Node-side poll loop (50ms sleep plus psql
 * spawn time) would stamp its first `t` up to ~90ms after the real write
 * and false-accuse the legitimate post-settle flip.
 */
function startPsqlWatch(): { stamps: Promise<PsqlStamp[]>; stop: () => void } {
  const executable = process.env.PG18 ? `${process.env.PG18}/psql` : "psql";
  const child = spawn(executable, [databaseUrl(), "-At", "-F", "|"], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  child.stdin.write(
    `select clock_timestamp(), is_public from documents where id='${DOC_200}' \\watch 0.005\n`,
  );
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr.on("data", () => {});
  const stamps = new Promise<PsqlStamp[]>((resolve) => {
    child.on("close", () => {
      resolve(parsePsqlStamps(output));
    });
  });
  return {
    stamps,
    stop: () => {
      child.stdin.end();
      const killed = setTimeout(() => child.kill("SIGKILL"), 5_000);
      child.on("close", () => clearTimeout(killed));
    },
  };
}

/** Parse `clock_timestamp|is_public` watch rows into epoch-ms stamps. */
function parsePsqlStamps(raw: string): PsqlStamp[] {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const separator = line.lastIndexOf("|");
      const stampText = line.slice(0, separator);
      const value = line.slice(separator + 1);
      return { t: parsePsqlTimestamp(stampText), value };
    });
}

/** `2026-09-26 14:12:27.375788-06` → epoch ms (fail-closed on drift). */
function parsePsqlTimestamp(text: string): number {
  const match = text.match(
    /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?:\.(\d+))?(?:([+-]\d{2})(?::?(\d{2}))?)?$/,
  );
  if (!match) {
    throw new Error(`unparseable psql clock stamp: ${text} (fail-closed)`);
  }
  const [, day, time, fraction = "0", offsetHours, offsetMinutes = "00"] =
    match;
  const millis = Number(`${fraction}000`.slice(0, 3));
  const parsed = Date.parse(
    `${day}T${time}.${millis}${offsetHours}:${offsetMinutes}`,
  );
  if (!Number.isFinite(parsed)) {
    throw new Error(`unparseable psql clock stamp: ${text} (fail-closed)`);
  }
  return parsed;
}

/** Rising edges of `pulsing` in the frame samples, with their stamps. */
function pulseEdges(samples: FrameSample[]): number[] {
  const edges: number[] = [];
  let previous = false;
  for (const sample of samples) {
    if (sample.pulsing && !previous) edges.push(sample.t);
    previous = sample.pulsing;
  }
  return edges;
}

test(`${FLOW_ID}`, async ({ page }) => {
  test.setTimeout(240_000);

  // A fresh artifact: this run's four records are the whole file.
  rmSync(artifactFile(), { force: true });

  // Fail-closed R5 preflight: 200|26|174, cell 35 with the seven public ids,
  // document 200 at f|NULL. Anything else throws naming the hold command.
  await readShareAuditWorld();
  expect(doc200State(), "document 200 starts at f|NULL").toBe("f|NULL");

  await signIn(page);
  await page.goto("/library?category=research&type=deep&status=published");
  await expect(shareSummary(page)).toHaveCount(1);

  // Arm the reload/navigation counters before any toggle (framenavigated
  // and load counters).
  let navigations = 0;
  let reloads = 0;
  page.on("framenavigated", () => {
    navigations += 1;
  });
  page.on("load", () => {
    reloads += 1;
  });

  const row = doc200Row(page);
  const pip = pipOf(row);
  const summary = shareSummary(page);
  await expect(
    page.locator(`[data-testid="library-row"][data-document-id="${DOC_200}"]`),
    "the subject row renders on the filtered cell view",
  ).toBeVisible();

  try {
    // ---- record 1 — the start world, read in place -----------------------
    const targetRowIndex = await rowIndexInCell(page);
    expect(
      targetRowIndex,
      "document 200 is row 1 of the research + deep + published cell",
    ).toBe(1);
    const postgresBefore = doc200State();
    const cellRowsBefore = await countPublicPips(page);
    const summaryBefore = (await summary.innerText()).trim();
    expect(postgresBefore, "psql reads f|NULL before the share").toBe("f|NULL");
    expect(cellRowsBefore, "7 rows read Public before the share").toBe(7);
    expect(summaryBefore, "the summary reads 26 public before the share").toBe(
      "26 public",
    );
    expect(
      await pip.getAttribute("aria-label"),
      "the subject pip starts Unshared",
    ).toBe("Unshared");
    appendRecord(artifactFile(), {
      target: DOC_200,
      target_row_index_in_cell: targetRowIndex,
      postgres_before: postgresBefore,
      cell_rows_reading_public_before: cellRowsBefore,
      share_summary_before: summaryBefore,
    });

    // ---- AC-1 — share from the row, frame-sampled against psql -----------
    await startFrameSampler(page);
    const shareResponsePromise = page.waitForResponse(
      (response) => response.url().includes("/api/trpc/documents.share"),
      { timeout: 15_000 },
    );
    const watch = startPsqlWatch();

    const menu = await openRowMenu(row);
    await menu.getByRole("menuitem", { name: "Share", exact: true }).click();

    const shareResponse = await shareResponsePromise;
    expect(
      shareResponse.status(),
      `documents.share answered ${shareResponse.status()}`,
    ).toBe(200);
    const respondedAt = Date.now();

    // The settled state: the world-wide count refetch has landed (BFF13-002
    // keeps the mutation pending until it does), so the summary reads 27.
    await expect(
      summary,
      "the world-wide summary moves to 27 public after the settled share",
    ).toHaveText("27 public", { timeout: 15_000 });
    await expect(
      pip,
      "the row's pip reads Shared once the refetch lands",
    ).toHaveAttribute("aria-label", "Shared", { timeout: 10_000 });

    const samples = await stopFrameSampler(page);
    watch.stop();
    const psqlStamps = await watch.stamps;

    // Frame-vs-Postgres: no sampled frame may show Public before psql's
    // first t (TC-3's first half).
    const firstSharedStamp = psqlStamps.find((stamp) => stamp.value === "t");
    expect(
      firstSharedStamp,
      "the parallel psql poller recorded at least one t stamp",
    ).toBeTruthy();
    const firstT = firstSharedStamp?.t ?? Number.MAX_SAFE_INTEGER;
    const prematureFrames = samples.filter(
      (sample) => sample.public && sample.t < firstT,
    );
    const uiPublicWhilePostgresFalse = prematureFrames.length;

    // Rising edges of data-pulsing: 0 before the share response, exactly 1
    // at/after it (TC-3's second half — the pulse fires on the settle,
    // never on an optimistic write).
    const edges = pulseEdges(samples);
    const pulsesBeforeSettle = edges.filter((t) => t < respondedAt).length;
    const pulsesOnSettle = edges.filter((t) => t >= respondedAt).length;

    const rowPipAfterShare = await pip.getAttribute("aria-label");
    const rowWordAfterShare = (await pip.innerText()).trim();
    const postgresAfterShare = doc200IsPublic();
    const cellRowsAfterShare = await countPublicPips(page);
    const summaryAfterShare = (await summary.innerText()).trim();

    expect(reloads, "no reload saw the share land").toBe(0);
    expect(navigations, "no navigation rode the share").toBe(0);
    expect(rowPipAfterShare, "the pip reads Shared").toBe("Shared");
    expect(rowWordAfterShare, "the row states Public").toBe("Public");
    expect(postgresAfterShare, "psql reads t after the share").toBe("t");
    expect(
      cellRowsAfterShare,
      "8 rows of the cell read Public after the share",
    ).toBe(8);
    expect(summaryAfterShare, "the world-wide summary reads 27 public").toBe(
      "27 public",
    );
    expect(
      uiPublicWhilePostgresFalse,
      `no frame may read Public before psql's first t (${JSON.stringify(prematureFrames)})`,
    ).toBe(0);
    expect(
      pulsesBeforeSettle,
      "no pulse may fire before the documents.share response",
    ).toBe(0);
    expect(
      pulsesOnSettle,
      `exactly one pulse fires at/after the settle (edges at ${JSON.stringify(edges)})`,
    ).toBe(1);

    appendRecord(artifactFile(), {
      reloads,
      navigations,
      row_pip_after_share: rowPipAfterShare,
      row_word_after_share: rowWordAfterShare,
      postgres_after_share: postgresAfterShare,
      cell_rows_reading_public_after_share: cellRowsAfterShare,
      share_summary_after_share: summaryAfterShare,
      ui_public_while_postgres_false: uiPublicWhilePostgresFalse,
      pulses_before_settle: pulsesBeforeSettle,
      pulses_on_settle: pulsesOnSettle,
    });

    // ---- AC-2 — the row reads Public before any further share action -----
    let shareRequestsSinceSettle = 0;
    page.on("request", (request) => {
      if (request.url().includes("documents.share")) {
        shareRequestsSinceSettle += 1;
      }
    });

    const rowShareStateLabel = (await pip.innerText()).trim();
    expect(rowShareStateLabel, "the pip's visible label states Public").toBe(
      "Public",
    );

    const menuAfterShare = await openRowMenu(row);
    const labels = await menuLabels(menuAfterShare);
    await page.keyboard.press("Escape");
    await expect(menuAfterShare).toBeHidden();

    const unshareOffers = labels.filter((label) => label === "Unshare");
    const shareOffers = labels.filter((label) => label === "Share");
    expect(unshareOffers, "the menu offers exactly one Unshare").toHaveLength(
      1,
    );
    expect(
      shareOffers,
      "the menu never offers a second Share on a public row",
    ).toHaveLength(0);
    expect(
      shareRequestsSinceSettle,
      "no second documents.share rode the wire since AC-1's settled response",
    ).toBe(0);

    appendRecord(artifactFile(), {
      row_share_state_label: rowShareStateLabel,
      menu_action_offered: unshareOffers[0],
      menu_offers_share: shareOffers.length,
      share_actions_taken_between: shareRequestsSinceSettle,
    });

    // ---- AC-3 — unshare returns the row and both counts, in place --------
    const unshareMenu = await openRowMenu(row);
    await unshareMenu
      .getByRole("menuitem", { name: "Unshare", exact: true })
      .click();
    await expect(
      summary,
      "the world-wide summary returns to 26 public",
    ).toHaveText("26 public", { timeout: 15_000 });
    await expect(pip, "the row's pip returns to Unshared").toHaveAttribute(
      "aria-label",
      "Unshared",
      { timeout: 10_000 },
    );

    const rowPipAfterUnshare = await pip.getAttribute("aria-label");
    const rowWordText = (await pip.innerText()).trim();
    const rowWordAfterUnshare = rowWordText.length > 0 ? rowWordText : null;
    const postgresAfterUnshare = doc200State();
    const cellRowsAfterUnshare = await countPublicPips(page);
    const summaryAfterUnshare = (await summary.innerText()).trim();
    const finallyRestoreNeeded = postgresAfterUnshare !== "f|NULL";

    expect(reloads, "no reload saw the unshare land").toBe(0);
    expect(rowPipAfterUnshare, "the pip reads Unshared").toBe("Unshared");
    expect(
      rowWordAfterUnshare,
      "an unshared row prints no word (null, not an empty string)",
    ).toBeNull();
    expect(postgresAfterUnshare, "psql returns to f|NULL").toBe("f|NULL");
    expect(
      cellRowsAfterUnshare,
      "7 rows of the cell read Public after the unshare",
    ).toBe(7);
    expect(summaryAfterUnshare, "the summary reads 26 public").toBe(
      "26 public",
    );
    expect(finallyRestoreNeeded, "the unshare leg restored the world").toBe(
      false,
    );

    appendRecord(artifactFile(), {
      reloads,
      row_pip_after_unshare: rowPipAfterUnshare,
      row_word_after_unshare: rowWordAfterUnshare,
      postgres_after_unshare: postgresAfterUnshare,
      cell_rows_reading_public_after_unshare: cellRowsAfterUnshare,
      share_summary_after_unshare: summaryAfterUnshare,
      finally_restore_needed: finallyRestoreNeeded,
    });

    // The artifact holds exactly the four gate-step records.
    const lines = readFileSync(artifactFile(), "utf8")
      .split("\n")
      .filter((line) => line.length > 0);
    expect(lines, "the artifact holds exactly 4 records").toHaveLength(4);
  } finally {
    // TC-4 — pass or fail: read psql; unless document 200 is already
    // f|NULL, restore through the real authed documents.unshare wire from
    // the signed-in context (never psql), then assert f|NULL and the
    // world-wide 26|174 before the test ends.
    if (doc200State() !== "f|NULL") {
      const restore = await page.request.post("/api/trpc/documents.unshare", {
        data: { id: DOC_200 },
        headers: { "content-type": "application/json" },
      });
      expect(
        restore.status(),
        `finally restore answered ${restore.status()}: ${(await restore.text()).slice(0, 300)}`,
      ).toBe(200);
    }
    expect(doc200State(), "document 200 ends at f|NULL, pass or fail").toBe(
      "f|NULL",
    );
    expect(
      worldCounts(),
      "the world-wide counts end at 26|174, pass or fail",
    ).toBe("26|174");
  }
});
