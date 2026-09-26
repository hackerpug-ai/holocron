import { expect, type Locator, type Page, test } from "@playwright/test";

import { databaseUrl, psqlRows, signIn } from "../sprint-10/library-world";
import { appendRecord, readShareAuditWorld } from "./share-audit-world";

/**
 * BFF13-002 — a settled share or unshare refetches EVERY loaded page of the
 * infinite Library list and the Shared-count query, never documents.search,
 * and does not settle until that refetch has landed.
 *
 *   AC-1 — with all P=4 pages loaded, a row-menu share is followed by exactly
 *          5 documents.list operations (4 infinite pages + 1 count query),
 *          0 documents.search, totalCount 27, psql 27|173, row Shared.
 *   AC-2 — the settled unshare repeats the shape and returns everything to
 *          26: 5 documents.list, 0 search, totalCount 26, psql f|NULL 26|174.
 *   AC-3 — a requestAnimationFrame sampler proves no frame earlier than the
 *          documents.share responseStart reads Shared or `27 public`, and a
 *          frame with both exists within 3000ms after responseEnd.
 *   AC-4 — a refused (401) share is followed by 0 documents.list operations
 *          and changes nothing: row Unshared, summary `26 public`, f|NULL.
 *
 * Fail-closed: every Postgres oracle is SELECT-only; the only writes ride the
 * real authed documents.share / documents.unshare mutations through the
 * row's own `···` menu (the session comes from the real /sign-in form); each
 * test restores document 200 through the real Unshare in `finally`. The wire
 * is observed only with page.on('request') / page.on('response') and
 * Resource Timing — no page.route, no context.route.
 */

test.describe.configure({ mode: "serial" });

/** Document 200 — the list's head row on the R5 world, seeded private. */
const DOC_200 = "00000000-0000-4000-8000-b000000000c8";

/** The pinned R5 gate world (fixture `share_audit_world_held`). */
const PINNED_PUBLIC = 26;

/** 4 loaded infinite pages + 1 {limit:1, filters:{isPublic:true}} count query. */
const EXPECTED_LIST_OPS = 5;

const RED_PHASE = process.env.BFF13_PHASE ?? "cycle-1";

test.use({ viewport: { width: 1440, height: 1000 } });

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

/** `<public>|<private>` for the whole archive — the held world's split. */
function psqlWorldSplit(): string {
  const row = psqlRows(
    databaseUrl(),
    "select count(*) filter (where is_public), " +
      "count(*) filter (where not is_public) from documents",
  )[0];
  if (row === undefined) {
    throw new Error("the world split oracle returned no row");
  }
  return row.join("|");
}

/** The subject row's root locator. Rows are never identified by title. */
function rowFor(page: Page): Locator {
  return page.locator(
    `[data-testid="library-row"][data-document-id="${DOC_200}"]`,
  );
}

/** The row's shared-state pip (aria-label Shared/Unshared). */
function pipOf(page: Page): Locator {
  return rowFor(page).locator('[data-share-affordance="pip"]');
}

/** The Share state facet's closed-trigger summary element. */
function shareSummary(page: Page): Locator {
  return page.locator('[data-testid="library-filter-share-summary"]');
}

/** Open the row's `···` menu and press one action by exact name. */
async function rowMenuPress(
  page: Page,
  name: "Share" | "Unshare",
): Promise<void> {
  const row = rowFor(page);
  await row.locator('button[aria-label="More actions"]').click();
  const menu = page.locator('[data-slot="dropdown-menu-content"]');
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem", { name, exact: true }).click();
}

/**
 * Walk LIB13-001's Show more control until it is gone, asserting the ruled
 * count at every step: page one renders `50 of 200 documents`, then three
 * presses land 100 / 150 / 200 — P = 4 loaded pages, 200 rows, no control.
 */
async function loadAllPages(page: Page): Promise<void> {
  const resultCount = page.locator('[data-testid="library-result-count"]');
  const showMore = page.locator('[data-testid="library-show-more"]');

  await expect(resultCount).toHaveText("50 of 200 documents");
  const steps = [
    "100 of 200 documents",
    "150 of 200 documents",
    "200 documents",
  ];
  for (const expected of steps) {
    await showMore.click();
    await expect(resultCount, `after one more press: ${expected}`).toHaveText(
      expected,
      { timeout: 30_000 },
    );
  }
  await expect(
    showMore,
    "the control is gone at the archive's end",
  ).toHaveCount(0);
  await expect(
    page.locator('[data-testid="library-row"]'),
    "all 200 rows are rendered",
  ).toHaveCount(200, { timeout: 30_000 });
}

type TrpcOperationCounter = {
  /** One entry per /api/trpc operation, in request order (batches split). */
  operations: string[];
  detach: () => void;
};

/**
 * Count OPERATIONS, not requests: httpBatchStreamLink batches concurrent
 * operations into one POST whose pathname lists the paths joined by `,`,
 * so each pathname is split back into operations. No transformer mangles
 * the paths (the envelope only wraps inputs).
 */
function armOperationCounter(page: Page): TrpcOperationCounter {
  const operations: string[] = [];
  const onRequest = (request: { url(): string }) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/trpc/")) return;
    for (const path of url.pathname.slice("/api/trpc/".length).split(",")) {
      operations.push(path);
    }
  };
  page.on("request", onRequest);
  return {
    operations,
    detach: () => {
      page.off("request", onRequest);
    },
  };
}

/** Resolve with the response carrying `op` among its batched operations. */
function trpcResponse(
  page: Page,
  op: string,
): Promise<{
  status(): number;
  text(): Promise<string>;
}> {
  return page.waitForResponse(
    (response) => {
      const url = new URL(response.url());
      return (
        url.pathname.startsWith("/api/trpc/") &&
        url.pathname.slice("/api/trpc/".length).split(",").includes(op)
      );
    },
    { timeout: 30_000 },
  );
}

/**
 * The direct count GET — the same documents.list input LIB13-002's count
 * query carries ({limit:1, filters:{isPublic:true}}) — answered by the real
 * server for the signed-in context. Returns result.data.totalCount.
 */
async function directCountTotal(page: Page): Promise<number> {
  const response = await page.request.get(
    `/api/trpc/documents.list?input=${encodeURIComponent(
      '{"limit":1,"filters":{"isPublic":true}}',
    )}`,
  );
  const body = await response.text();
  expect(
    response.status(),
    `the direct count GET answered ${response.status()}: ${body.slice(0, 300)}`,
  ).toBe(200);
  const parsed = JSON.parse(body) as {
    result?: { data?: { totalCount?: number } };
  };
  const total = parsed.result?.data?.totalCount;
  expect(
    typeof total,
    `the count answer carries a totalCount: ${body.slice(0, 300)}`,
  ).toBe("number");
  return total as number;
}

/**
 * Restore document 200 through the REAL product path: unshare from its row
 * menu, then wait for psql to confirm `f|NULL`. Never a psql write. When the
 * rendered row cannot do it (a context signed out mid-test, a navigated
 * page), sign back in through the real form and unshare from a freshly
 * loaded library.
 */
async function restoreDoc200(page: Page): Promise<void> {
  if (doc200State() === "f|NULL") return;

  const unshareAndWait = async (): Promise<void> => {
    await rowMenuPress(page, "Unshare");
    await expect.poll(() => doc200State(), { timeout: 30_000 }).toBe("f|NULL");
  };

  if ((await rowFor(page).count()) > 0) {
    try {
      await unshareAndWait();
      return;
    } catch {
      // fall through to the re-authenticated path
    }
  }
  await signIn(page);
  await page.goto("/library");
  await loadAllPages(page);
  await unshareAndWait();
}

function splitAfter(counter: TrpcOperationCounter, op: string): string[] {
  const index = counter.operations.lastIndexOf(op);
  expect(
    index,
    `a ${op} operation crossed the wire: ${counter.operations.join(" | ")}`,
  ).toBeGreaterThanOrEqual(0);
  return counter.operations.slice(index + 1);
}

test("BFF13-002 AC-1 a settled share refetches every loaded page and the Shared-count query, and never documents.search", async ({
  page,
}) => {
  test.setTimeout(180_000);
  readShareAuditWorld();

  await signIn(page);
  await page.goto("/library");
  await loadAllPages(page);
  await expect(shareSummary(page)).toHaveText(`${PINNED_PUBLIC} public`);

  await page.waitForLoadState("networkidle");
  const counter = armOperationCounter(page);
  try {
    const shareAnswered = trpcResponse(page, "documents.share");
    await rowMenuPress(page, "Share");
    const shareResponse = await shareAnswered;
    expect(shareResponse.status(), "documents.share answers 200").toBe(200);
    await page.waitForTimeout(3000);

    const afterShare = splitAfter(counter, "documents.share");
    const listOps = afterShare.filter((op) => op === "documents.list");
    const searchOps = afterShare.filter((op) => op === "documents.search");
    expect(
      listOps,
      `documents.list operations after the share: ${counter.operations.join(" | ")}`,
    ).toHaveLength(EXPECTED_LIST_OPS);
    expect(
      searchOps,
      "documents.search operations after the share",
    ).toHaveLength(0);

    const total = await directCountTotal(page);
    expect(total, "the count query's totalCount after the share").toBe(27);

    expect(psqlWorldSplit(), "psql's world split after the share").toBe(
      "27|173",
    );
    const docState = doc200State();
    expect(docState.startsWith("t|mcp-"), "document 200 is shared").toBe(true);
    await expect(pipOf(page)).toHaveAttribute("aria-label", "Shared");
    await expect(shareSummary(page)).toHaveText("27 public");

    appendRecord(
      `.tmp/BFF13-002/spec-evidence/ac1-event-log-${RED_PHASE}.jsonl`,
      {
        phase: RED_PHASE,
        operations_after_share: afterShare,
        list_ops: listOps.length,
        search_ops: searchOps.length,
        direct_count_total: total,
        psql_world_split: psqlWorldSplit(),
        doc200_state: docState,
      },
    );
  } finally {
    counter.detach();
    await restoreDoc200(page);
    expect(doc200State(), "document 200 restored to f|NULL").toBe("f|NULL");
  }
});

test("BFF13-002 AC-2 a settled unshare refetches the same set and returns the count and the world to 26", async ({
  page,
}) => {
  test.setTimeout(180_000);
  readShareAuditWorld();

  await signIn(page);
  await page.goto("/library");
  await loadAllPages(page);
  await expect(shareSummary(page)).toHaveText(`${PINNED_PUBLIC} public`);

  // Arrange doc200_shared_through_the_product: share from the row menu and
  // wait until Postgres and the summary both carry the moved count. The
  // shared world IS the arrange's product — it is undone by the subject
  // unshare below, and restored here only when the arrange itself failed.
  let arranged = false;
  try {
    await rowMenuPress(page, "Share");
    await expect
      .poll(() => doc200State().startsWith("t|"), { timeout: 30_000 })
      .toBe(true);
    await expect(shareSummary(page)).toHaveText("27 public");
    expect(psqlWorldSplit(), "psql's world split after the arrange share").toBe(
      "27|173",
    );
    arranged = true;
  } finally {
    if (!arranged) {
      await restoreDoc200(page);
      expect(doc200State(), "the failed arrange left f|NULL").toBe("f|NULL");
    }
  }

  await page.waitForLoadState("networkidle");
  const counter = armOperationCounter(page);
  try {
    const unshareAnswered = trpcResponse(page, "documents.unshare");
    await rowMenuPress(page, "Unshare");
    const unshareResponse = await unshareAnswered;
    expect(unshareResponse.status(), "documents.unshare answers 200").toBe(200);
    await page.waitForTimeout(3000);

    const afterUnshare = splitAfter(counter, "documents.unshare");
    const listOps = afterUnshare.filter((op) => op === "documents.list");
    const searchOps = afterUnshare.filter((op) => op === "documents.search");
    expect(
      listOps,
      `documents.list operations after the unshare: ${counter.operations.join(" | ")}`,
    ).toHaveLength(EXPECTED_LIST_OPS);
    expect(
      searchOps,
      "documents.search operations after the unshare",
    ).toHaveLength(0);

    const total = await directCountTotal(page);
    expect(total, "the count query's totalCount after the unshare").toBe(26);

    expect(doc200State(), "document 200 is back to f|NULL").toBe("f|NULL");
    expect(psqlWorldSplit(), "psql's world split after the unshare").toBe(
      "26|174",
    );
    await expect(pipOf(page)).toHaveAttribute("aria-label", "Unshared");
    await expect(shareSummary(page)).toHaveText(`${PINNED_PUBLIC} public`);

    appendRecord(
      `.tmp/BFF13-002/spec-evidence/ac2-event-log-${RED_PHASE}.jsonl`,
      {
        phase: RED_PHASE,
        operations_after_unshare: afterUnshare,
        list_ops: listOps.length,
        search_ops: searchOps.length,
        direct_count_total: total,
        psql_world_split: psqlWorldSplit(),
        doc200_state: doc200State(),
      },
    );
  } finally {
    counter.detach();
    await restoreDoc200(page);
    expect(doc200State(), "document 200 restored to f|NULL").toBe("f|NULL");
  }
});

test("BFF13-002 AC-3 nothing reads shared before the write has answered, and both the row and the count converge within 3000ms", async ({
  page,
}) => {
  test.setTimeout(180_000);
  readShareAuditWorld();

  await signIn(page);
  await page.goto("/library");
  await loadAllPages(page);
  await expect(shareSummary(page)).toHaveText(`${PINNED_PUBLIC} public`);

  // The rAF sampler: one record per frame with the row's pip label and the
  // summary text, stamped with performance.now() — the SAME clock Resource
  // Timing uses, so frames and the share response are directly comparable.
  await page.evaluate((subjectId) => {
    const frames: Array<{ t: number; pip: string; summary: string }> = [];
    (window as unknown as Record<string, unknown>).__bff13Frames = frames;
    const sample = () => {
      const pip = document.querySelector(
        `[data-document-id="${subjectId}"] [data-share-affordance="pip"]`,
      );
      const summary = document.querySelector(
        '[data-testid="library-filter-share-summary"]',
      );
      frames.push({
        t: performance.now(),
        pip: pip?.getAttribute("aria-label") ?? "",
        summary: summary?.textContent?.trim() ?? "",
      });
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, DOC_200);

  try {
    const shareAnswered = trpcResponse(page, "documents.share");
    await rowMenuPress(page, "Share");
    const shareResponse = await shareAnswered;
    expect(shareResponse.status(), "documents.share answers 200").toBe(200);
    await page.waitForTimeout(3000);

    const timing = await page.evaluate(() => {
      const entries = performance
        .getEntriesByType("resource")
        .filter((entry) => entry.name.includes("/api/trpc/documents.share"));
      const share = entries.at(-1) as PerformanceResourceTiming | undefined;
      return share
        ? { responseStart: share.responseStart, responseEnd: share.responseEnd }
        : null;
    });
    expect(
      timing,
      "a Resource Timing entry exists for documents.share",
    ).toEqual(
      expect.objectContaining({
        responseStart: expect.any(Number),
        responseEnd: expect.any(Number),
      }),
    );
    const { responseStart, responseEnd } = timing as {
      responseStart: number;
      responseEnd: number;
    };

    const frames = await page.evaluate(() => {
      const frames = (window as unknown as Record<string, unknown>)
        .__bff13Frames as Array<{ t: number; pip: string; summary: string }>;
      return frames;
    });
    expect(
      frames.length,
      "the sampler really ran across the window",
    ).toBeGreaterThan(30);

    const beforeResponse = frames.filter((frame) => frame.t < responseStart);
    const premature = beforeResponse.filter(
      (frame) => frame.pip === "Shared" || frame.summary === "27 public",
    );
    expect(
      premature,
      `no frame before the share response reads Shared or 27 public: ${JSON.stringify(premature.slice(0, 5))}`,
    ).toHaveLength(0);

    const converged = frames.some(
      (frame) =>
        frame.t <= responseEnd + 3000 &&
        frame.pip === "Shared" &&
        frame.summary === "27 public",
    );
    expect(
      converged,
      "a frame within 3000ms of the response shows the row Shared AND 27 public",
    ).toBe(true);

    const docState = doc200State();
    expect(docState.startsWith("t|"), "psql reads t before the restore").toBe(
      true,
    );

    appendRecord(
      `.tmp/BFF13-002/spec-evidence/ac3-event-log-${RED_PHASE}.jsonl`,
      {
        phase: RED_PHASE,
        frames_sampled: frames.length,
        frames_before_response: beforeResponse.length,
        premature_frames: premature.length,
        converged,
        share_response_start: responseStart,
        share_response_end: responseEnd,
        doc200_state: docState,
      },
    );
  } finally {
    await restoreDoc200(page);
    expect(doc200State(), "document 200 restored to f|NULL").toBe("f|NULL");
  }
});

test("BFF13-002 AC-4 a refused share invalidates nothing and changes nothing", async ({
  page,
}) => {
  test.setTimeout(180_000);
  readShareAuditWorld();

  await signIn(page);
  await page.goto("/library");
  await loadAllPages(page);
  await expect(shareSummary(page)).toHaveText(`${PINNED_PUBLIC} public`);

  // End the session on the server through the real sign-out route; the
  // already-rendered page stays put (no global 401 redirect).
  const signOut = await page.request.post("/api/auth/sign-out", {
    data: {},
    headers: { "content-type": "application/json" },
  });
  expect(signOut.status(), "the real sign-out answers 200").toBe(200);

  await page.waitForLoadState("networkidle");
  const counter = armOperationCounter(page);
  try {
    const shareAnswered = trpcResponse(page, "documents.share");
    await rowMenuPress(page, "Share");
    const shareResponse = await shareAnswered;
    // The app's client is httpBatchStreamLink: the batch response ALWAYS
    // answers HTTP 200 and the per-procedure refusal rides the streamed
    // chunk as error.data.httpStatus 401 / code UNAUTHORIZED (proven live:
    // the same wire refuses a bare curl POST at the transport level with
    // 401; the streamed batch encodes it in the chunk).
    const refusalBody = await shareResponse.text();
    expect(
      refusalBody,
      `the refused share carries the UNAUTHORIZED 401 chunk: ${refusalBody.slice(0, 300)}`,
    ).toContain('"code":"UNAUTHORIZED"');
    expect(refusalBody, "the refusal chunk carries httpStatus 401").toContain(
      '"httpStatus":401',
    );
    await page.waitForTimeout(3000);

    const afterShare = splitAfter(counter, "documents.share");
    expect(
      afterShare.filter((op) => op === "documents.list"),
      `documents.list operations after the 401: ${counter.operations.join(" | ")}`,
    ).toHaveLength(0);
    expect(
      afterShare.filter((op) => op === "documents.search"),
      "documents.search operations after the 401",
    ).toHaveLength(0);

    await expect(pipOf(page)).toHaveAttribute("aria-label", "Unshared");
    await expect(shareSummary(page)).toHaveText(`${PINNED_PUBLIC} public`);
    expect(doc200State(), "the refused write changed nothing").toBe("f|NULL");
    expect(psqlWorldSplit(), "psql's world split is untouched").toBe("26|174");

    appendRecord(
      `.tmp/BFF13-002/spec-evidence/ac4-event-log-${RED_PHASE}.jsonl`,
      {
        phase: RED_PHASE,
        operations_after_401: afterShare,
        psql_world_split: psqlWorldSplit(),
        doc200_state: doc200State(),
      },
    );
  } finally {
    counter.detach();
    await restoreDoc200(page);
    expect(doc200State(), "document 200 restored to f|NULL").toBe("f|NULL");
  }
});
