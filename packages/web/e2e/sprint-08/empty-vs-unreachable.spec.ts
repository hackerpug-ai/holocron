import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

/**
 * SHELL08-004 AC-2 — the locked edge flow
 * `UC-SHELL-02/empty-and-unreachable-are-different-renders`.
 *
 * A genuinely EMPTY archive and an UNREACHABLE device are DIFFERENT renders,
 * proven across two real full-stack runs of ONE world-adaptive test:
 *
 *   run A — the empty_archive_held_stack (E2E_SEED_MODE=empty, device UP):
 *     /library renders the empty-archive copy with ZERO retry controls and
 *     no banner; the real capture persists to run-a.json.
 *   run B — the full_corpus_held_stack with the origin SIGTERMed mid-run
 *     through E2E_ORIGIN_PID_FILE: /library renders the unreachable copy
 *     with exactly ONE retry control, zero rows, and the empty-archive copy
 *     ABSENT; run A's persisted artifact is read back and the two captured
 *     strings are asserted to differ (never hardcoded).
 *
 * The ONE test's title carries both the bare flow id and ' run A' so the
 * bare-id grep selects it on the full stack and the ' run A' grep selects it
 * on the empty stack — TWO tests would break the gate's 1-passed expectation
 * because the bare grep collects both. Leg selection is by OBSERVED render
 * (empty copy + device up → run A leg; 19 rows + device up → run B leg),
 * fail-closed on any disagreement with a declared E2E_SEED_MODE or a dead
 * origin at start.
 *
 * GATED LANE (sprint-04's origin-outage precedent): excluded from every
 * default collection by playwright.config.ts. Run A:
 *
 *   (empty stack: E2E_SEED_MODE=empty E2E_ORIGIN_MODE=external
 *    E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold;
 *    origin up on 14112 with pidfile)
 *   E2E_UNREACHABLE_GATED=1 ... E2E_SEED_MODE=empty \
 *     pnpm --filter @holocron/web exec playwright test \
 *     packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts \
 *     --project=chromium \
 *     --grep "UC-SHELL-02/empty-and-unreachable-are-different-renders run A"
 *
 * Run B (the locked run_cmd): the full-seed stack, no E2E_SEED_MODE, the
 * bare-id grep. Fail-closed, never fabricated: run B throws naming the
 * remedy when run A's artifact is missing, when the origin is not healthy at
 * start, when no live pidfile exists to stop, or when the declared seed
 * world contradicts the observed rows (`observed N rows where 0 expected`).
 */

/** The serving base. E2E_BASE_URL repoints it in run commands only. */
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

/** The external origin run B really stops (process-level, never fabricated). */
const ORIGIN_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:14112"
).replace(/\/+$/, "");

/** The operator credential the harness bootstraps through the real form. */
const OPERATOR_EMAIL =
  process.env.E2E_OPERATOR_EMAIL?.trim() || "operator@holocron.local";
const OPERATOR_PASSWORD =
  process.env.E2E_OPERATOR_PASSWORD?.trim() || "holocron-e2e-operator";

/** The pinned copy literals (lib/device-status-copy.ts — never paraphrase). */
const ASLEEP_COPY = "your holocron is asleep";
const EMPTY_ARCHIVE_COPY = "The archive is empty";

/** The full seed the harness hard-gates (declared deviation from 200). */
const SEEDED_ROW_COUNT = 19;

/** Absolute repo root (packages/web/e2e/sprint-08 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** The locked flow's declared evidence directory (human-flows.json). */
const EVIDENCE_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive",
  "e2e-evidence",
);

/** The locked flow's declared artifact paths (human-flows.json). */
const FLOW_ARTIFACT_PATH = path.join(
  EVIDENCE_DIR,
  "UC-SHELL-02-empty-and-unreachable-are-different-renders.json",
);
const RUN_A_ARTIFACT_PATH = path.join(
  EVIDENCE_DIR,
  "UC-SHELL-02-empty-and-unreachable-are-different-renders.run-a.json",
);

/** The flow id, once, for the artifact records. */
const FLOW_ID = "UC-SHELL-02/empty-and-unreachable-are-different-renders";

/** The accumulating flow record; flush() runs before the verdict assertions. */
const record: Record<string, unknown> = {
  flow: FLOW_ID,
  baseUrl: BASE_URL,
  originUrl: ORIGIN_URL,
  operatorEmail: OPERATOR_EMAIL,
};

function flush() {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  record.recordedAt = new Date().toISOString();
  writeFileSync(FLOW_ARTIFACT_PATH, `${JSON.stringify(record, null, 2)}\n`);
}

/** The locked flow's required screenshot evidence, beside the artifact. */
async function captureEvidence(page: Page, name: string) {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(
      EVIDENCE_DIR,
      "UC-SHELL-02-empty-and-unreachable-are-different-renders",
      `${name}.png`,
    ),
    fullPage: true,
  });
}

/** GET /health answers 200 — the origin process is really serving. */
async function originHealthy(): Promise<boolean> {
  try {
    const probe = await fetch(`${ORIGIN_URL}/health`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(3_000),
    });
    return probe.status === 200;
  } catch {
    return false;
  }
}

/** The real-world observation one /library render carries. */
async function observeLibrary(page: Page) {
  const response = await page.goto("/library");
  const initialHtml = (await response?.text()) ?? "";
  return {
    initialHtml,
    rowCount: await page.getByTestId("library-row").count(),
    emptyArchivePresent:
      (await page.getByTestId("empty-state-empty-archive").count()) > 0,
    bannerCount: await page.getByTestId("device-unreachable-banner").count(),
    retryControlCount: await page.getByTestId("device-retry").count(),
  };
}

/**
 * Run A leg — the empty world with the device UP: capture the empty-archive
 * render from the live page and persist run-a.json for run B's comparison.
 * `world` is the already-observed render (no second navigation).
 */
async function runEmptyLeg(
  page: Page,
  world: Awaited<ReturnType<typeof observeLibrary>>,
) {
  const emptyTitle = page
    .getByTestId("empty-state-empty-archive")
    .locator('[data-slot="empty-title"]');
  const observedCopy = (await emptyTitle.textContent()) ?? "";
  const observed = {
    copyA: observedCopy,
    copyALength: observedCopy.length,
    emptyStatePresent: world.emptyArchivePresent,
    retryControlCount: world.retryControlCount,
    bannerAbsent: world.bannerCount === 0,
    libraryRowCount: world.rowCount,
    asleepCopyInInitialHtml: world.initialHtml.includes(ASLEEP_COPY),
  };
  record.runA = observed;
  flush();

  await expect(
    page.getByTestId("empty-state-empty-archive"),
    "the empty world renders the empty-state-empty-archive surface",
  ).toHaveCount(1);
  expect(
    observed.copyA,
    "the empty world's captured copy is exactly the pinned empty-archive copy",
  ).toBe(EMPTY_ARCHIVE_COPY);
  expect(
    observed.copyALength,
    "the captured empty copy is 20 chars (> 15)",
  ).toBeGreaterThan(15);
  await expect(
    page.getByTestId("device-retry"),
    "a genuinely empty archive offers ZERO retry controls",
  ).toHaveCount(0);
  await expect(
    page.getByTestId("device-unreachable-banner"),
    "no device-unreachable-banner in the empty world with the device up",
  ).toHaveCount(0);
  await expect(
    page.getByTestId("library-row"),
    "zero library-row elements (0 documents exist)",
  ).toHaveCount(0);
  expect(
    observed.asleepCopyInInitialHtml,
    "the asleep copy never renders in the empty world",
  ).toBe(false);

  // Persist run A's REAL capture for run B's differencing assertion.
  writeFileSync(
    RUN_A_ARTIFACT_PATH,
    `${JSON.stringify(
      {
        flow: FLOW_ID,
        leg: "run A",
        baseUrl: BASE_URL,
        copyA: observed.copyA,
        retryControlCount: observed.retryControlCount,
        bannerAbsent: observed.bannerAbsent,
        libraryRowCount: observed.libraryRowCount,
        recordedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
  record.runAArtifact = RUN_A_ARTIFACT_PATH;
  flush();
  await captureEvidence(page, "run-a-empty-archive-device-up");
}

/**
 * Run B leg — the full corpus with the origin REALLY stopped mid-run:
 * capture the unreachable render, read run A's persisted artifact, and
 * assert the two captured strings differ.
 */
async function runFullLeg(page: Page) {
  // Fail-closed preconditions BEFORE anything is stopped: the pid must be
  // live and readable, or there is no honest outage to observe.
  const pidFile = process.env.E2E_ORIGIN_PID_FILE;
  if (!pidFile) {
    throw new Error(
      "E2E_ORIGIN_PID_FILE is unset — run B must stop the REAL origin " +
        "process per the gate recipe (nohup bun packages/platform/src/index.ts " +
        "... & echo $! >/tmp/s08-origin.pid); it never fabricates an outage " +
        "(fail-closed)",
    );
  }
  let pidRaw: string;
  try {
    pidRaw = readFileSync(pidFile, "utf8").trim();
  } catch (error) {
    throw new Error(
      `E2E_ORIGIN_PID_FILE ${pidFile} is unreadable (${String(error)}) — ` +
        "boot the origin per the gate recipe so the pidfile names the live " +
        "process run B stops (fail-closed)",
    );
  }
  const pid = Number.parseInt(pidRaw, 10);
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error(
      `E2E_ORIGIN_PID_FILE ${pidFile} does not carry a pid (read ${JSON.stringify(pidRaw)}) — re-write it from the origin boot (fail-closed)`,
    );
  }
  try {
    process.kill(pid, 0);
  } catch {
    throw new Error(
      `the pid in E2E_ORIGIN_PID_FILE (${pid}) is not alive — run B stops a ` +
        "LIVE origin mid-run per the gate recipe; re-boot the origin and " +
        "re-write the pidfile before re-running (fail-closed)",
    );
  }

  // The REAL stop: SIGTERM the origin process and confirm the port went quiet.
  process.kill(pid, "SIGTERM");
  record.killedPid = pid;
  flush();
  const quietDeadline = Date.now() + 15_000;
  for (;;) {
    if (!(await originHealthy())) break;
    if (Date.now() > quietDeadline) {
      throw new Error(
        `the SIGTERMed origin at ${ORIGIN_URL} still answers /health after 15s — the kill could not be confirmed (fail-closed)`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  record.portStoppedAnswering = true;
  flush();

  // The unreachable render while the process is really dead.
  const response = await page.goto("/library");
  const initialHtml = (await response?.text()) ?? "";
  const banner = page.getByTestId("device-unreachable-banner");
  const bannerPrimary = banner.getByText(ASLEEP_COPY, { exact: true });
  const observedCopy = (await bannerPrimary.textContent()) ?? "";
  const observed = {
    copyB: observedCopy,
    copyBLength: observedCopy.length,
    retryControlCount: await page.getByTestId("device-retry").count(),
    libraryRowCount: await page.getByTestId("library-row").count(),
    bannerCount: await banner.count(),
    emptyCopyCountInCapturedHtml:
      initialHtml.split(EMPTY_ARCHIVE_COPY).length - 1,
  };
  record.runB = {
    ...observed,
    asleepCopyInInitialHtml: initialHtml.includes(ASLEEP_COPY),
  };
  flush();

  await expect(
    page.getByTestId("device-unreachable-banner"),
    "the unreachable render carries the device-unreachable-banner",
  ).toHaveCount(1);
  expect(
    observed.copyB,
    "the dead-device world's captured copy is exactly the pinned asleep copy",
  ).toBe(ASLEEP_COPY);
  expect(
    observed.copyBLength,
    "the captured asleep copy is 23 chars (> 20)",
  ).toBeGreaterThan(20);
  expect(
    observed.retryControlCount,
    "the unreachable render offers exactly ONE retry control",
  ).toBe(1);
  await expect(
    page.getByTestId("library-row"),
    "zero library-row elements while the origin is dead",
  ).toHaveCount(0);
  expect(
    observed.emptyCopyCountInCapturedHtml,
    "the literal empty-archive copy appears 0 times in run B's captured page HTML",
  ).toBe(0);

  // The differencing assertion reads run A's PERSISTED capture — never a
  // local constant. Missing artifact fail-closed with the remedy.
  let runA: { copyA?: string };
  try {
    runA = JSON.parse(readFileSync(RUN_A_ARTIFACT_PATH, "utf8")) as {
      copyA?: string;
    };
  } catch (error) {
    throw new Error(
      `run A's persisted artifact ${RUN_A_ARTIFACT_PATH} is missing or unreadable (${String(error)}) — run the empty world FIRST: boot the held stack with E2E_SEED_MODE=empty (seed gate prints documents=0 document_assets=0) and invoke this spec with the ' run A' grep, then re-run run B (fail-closed: the difference must come from two REAL runs)`,
    );
  }
  const copyA = runA.copyA ?? "";
  const differs = observedCopy !== copyA;
  record.runAArtifactCopyA = copyA;
  record.differsFromRunA = differs;
  record.emptyArchiveCopyAbsent = observed.emptyCopyCountInCapturedHtml === 0;
  flush();

  expect(
    copyA.length,
    "run A's persisted artifact carries a non-empty copyA (the captured empty-world string)",
  ).toBeGreaterThan(0);
  expect(
    differs,
    `the two REAL captured strings differ — the unreachable render (${JSON.stringify(observedCopy)}) is not the empty render (${JSON.stringify(copyA)}); one shared empty-state component would fail exactly here`,
  ).toBe(true);

  writeFileSync(
    FLOW_ARTIFACT_PATH,
    `${JSON.stringify(
      {
        ...record,
        copyA,
        copyB: observedCopy,
        retryControlCount: observed.retryControlCount,
        differsFromRunA: differs,
        emptyArchiveCopyAbsent: record.emptyArchiveCopyAbsent,
        recordedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
  await captureEvidence(page, "run-b-full-corpus-origin-dead");
}

test(`${FLOW_ID} run A`, async ({ page }) => {
  test.setTimeout(300_000);

  // ── Fail-closed: a dead origin at start is not a sanctioned world ───────
  if (!(await originHealthy())) {
    throw new Error(
      `the origin at ${ORIGIN_URL} is not healthy at start — both legs run ` +
        "against a LIVE origin (run A needs the device UP; run B stops it " +
        "mid-run itself); boot it per the gate recipe and wait for " +
        "GET /health 200 (fail-closed)",
    );
  }
  record.baselineOriginHealthy = true;
  flush();

  // ── The real form sign-in ────────────────────────────────────────────────
  await test.step("sign in through the real form", async () => {
    await page.goto("/sign-in");
    const form = page.getByTestId("sign-in-form");
    await expect(
      form,
      "sign-in form is the governed product target",
    ).toBeVisible();
    await form.getByLabel("Email").fill(OPERATOR_EMAIL);
    await form.getByLabel("Password").fill(OPERATOR_PASSWORD);
    await form.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((url) => url.pathname === "/chats");
    record.postSignInPath = new URL(page.url()).pathname;
    flush();
  });

  // ── World detection from the OBSERVED render, fail-closed on dispute ────
  const observed = await observeLibrary(page);
  const declaredEmpty = process.env.E2E_SEED_MODE === "empty";
  record.observed = {
    rowCount: observed.rowCount,
    emptyArchivePresent: observed.emptyArchivePresent,
    bannerCount: observed.bannerCount,
  };
  record.declaredSeedModeEmpty = declaredEmpty;
  flush();

  if (observed.bannerCount > 0) {
    throw new Error(
      "/library rendered a device-unreachable-banner at world-detection time while GET /health answered 200 — an unhealthy dependency is naming itself; inspect the origin /health body before re-running (fail-closed: neither leg observes a dead device it did not stop itself)",
    );
  }
  if (declaredEmpty && observed.rowCount > 0) {
    throw new Error(
      `observed ${observed.rowCount} rows where 0 expected — E2E_SEED_MODE=empty was declared but the stack rendered a populated archive (the harness ignored the mode); re-boot with E2E_SEED_MODE=empty and confirm the seed gate printed (documents=0 document_assets=0) before re-running (fail-closed)`,
    );
  }
  if (!declaredEmpty && observed.rowCount === 0) {
    throw new Error(
      "observed an empty archive where the full corpus was expected — no E2E_SEED_MODE was declared, so the stack must render the 19-document corpus; re-boot without E2E_SEED_MODE and confirm the seed gate printed (documents=19 document_assets=6) before re-running (fail-closed)",
    );
  }

  if (declaredEmpty) {
    // ── Run A: the empty world, device UP ────────────────────────────────
    expect(
      observed.emptyArchivePresent,
      "the empty world renders the empty-state-empty-archive surface",
    ).toBe(true);
    await runEmptyLeg(page, observed);
    return;
  }

  // ── Run B: the full corpus, origin stopped mid-run ──────────────────────
  expect(
    observed.rowCount,
    `the full corpus renders exactly ${SEEDED_ROW_COUNT} rows (the declared sprint deviation from 200)`,
  ).toBe(SEEDED_ROW_COUNT);
  expect(
    observed.emptyArchivePresent,
    "the full world never renders the empty-archive surface",
  ).toBe(false);
  await runFullLeg(page);
});
