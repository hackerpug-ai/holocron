import { spawn } from "node:child_process";
import { mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

/**
 * SHELL08-004 AC-1 — the locked core flow
 * `UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla`.
 *
 * The device is NAMED on both destinations and recovered IN PLACE after a
 * real restart: signed in through the real form over the full 19-document
 * seed, /library shows its healthy 19 rows, then the REAL origin process is
 * SIGTERMed through E2E_ORIGIN_PID_FILE (process-level stop — the only
 * sanctioned unreachability; never a network disconnect, never route
 * interception), a /library reload renders the unreachable banner in the
 * INITIAL HTML, /chats renders its own banner variant, then the origin is
 * RESPAWNED with the same boot command and clicking Retry on /library
 * restores all 19 rows with the route still exactly /library, and Retry on
 * /chats clears its banner.
 *
 * GATED LANE (sprint-04's origin-outage precedent): this file is excluded
 * from every default collection by playwright.config.ts and collected only
 * for its own gated invocation against a live external-origin stack:
 *
 *   (terminal 1 — the real origin, pidfile written, /health 200)
 *   (terminal 2 — E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 \
 *                pnpm e2e:web --no-playwright --hold)
 *   E2E_UNREACHABLE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 \
 *     E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s08-origin.pid \
 *     E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" \
 *     pnpm --filter @holocron/web exec playwright test \
 *     packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts \
 *     --project=chromium \
 *     --grep "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla"
 *
 * Fail-closed, never fabricated: the spec throws naming the remedy when
 * E2E_ORIGIN_PID_FILE is unset/unreadable, when the origin is not healthy at
 * baseline, or when the kill cannot be confirmed. Both banners are rendered
 * while the origin is REALLY dead; both retries are the real Server Actions
 * (revalidatePath) — recovery happens in place, with no navigation and no
 * re-auth. Two pages of ONE signed-in context keep both dead-render banners
 * mounted so each Retry is clicked on the surface that actually observed the
 * outage (the gate's human step 8: press Retry WITHOUT navigating anywhere).
 */

/** The serving base. E2E_BASE_URL repoints it in run commands only. */
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

/** The external origin this lane really stops and really respawns. */
const ORIGIN_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:14112"
).replace(/\/+$/, "");
const ORIGIN_PORT = new URL(ORIGIN_URL).port;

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

/** The locked flow's declared artifact path (human-flows.json). */
const FLOW_ARTIFACT_PATH = path.join(
  EVIDENCE_DIR,
  "UC-SHELL-02-an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla.json",
);

/** The flow id, once, for the artifact record. */
const FLOW_ID =
  "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla";

/**
 * The accumulating flow record. Evidence first, verdict second: flush() runs
 * before each assertion group so a red leg still reports what the run
 * observed (the sprint-07 lesson).
 */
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
      "UC-SHELL-02-an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla",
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

/** Poll until the origin stops answering, with a named-remedy deadline. */
async function waitForPortQuiet(deadlineMs: number) {
  const started = Date.now();
  for (;;) {
    if (!(await originHealthy())) return;
    if (Date.now() - started > deadlineMs) {
      throw new Error(
        `the SIGTERMed origin at ${ORIGIN_URL} still answers /health after ` +
          `${deadlineMs}ms — the kill could not be confirmed; inspect ` +
          `/tmp/s08-origin.log and the pidfile before re-running (fail-closed)`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

/** Poll until the origin answers /health 200, with a named-remedy deadline. */
async function waitForOriginHealthy(deadlineMs: number) {
  const started = Date.now();
  for (;;) {
    if (await originHealthy()) return;
    if (Date.now() - started > deadlineMs) {
      throw new Error(
        `the respawned origin at ${ORIGIN_URL} did not answer GET /health 200 ` +
          `within ${deadlineMs}ms — inspect /tmp/s08-origin.log (the respawn ` +
          `uses the gate recipe's boot command; the port must be free)`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

/** Read E2E_ORIGIN_PID_FILE into a live pid, or throw naming the remedy. */
function readOriginPid(): number {
  const pidFile = process.env.E2E_ORIGIN_PID_FILE;
  if (!pidFile) {
    throw new Error(
      "E2E_ORIGIN_PID_FILE is unset — boot the real origin per the gate " +
        "recipe and write its pid: HOLO_KEY_WEB=e2e-web-bff-key " +
        'HOLO_KEY_MCP=e2e-revoke-mcp-key PORT=14112 DATABASE_URL="$DATABASE_URL" ' +
        "nohup bun packages/platform/src/index.ts >/tmp/s08-origin.log 2>&1 & " +
        "echo $! >/tmp/s08-origin.pid (fail-closed: the outage must be a " +
        "stopped process, never a fabricated one)",
    );
  }
  let raw: string;
  try {
    raw = readFileSync(pidFile, "utf8").trim();
  } catch (error) {
    throw new Error(
      `E2E_ORIGIN_PID_FILE ${pidFile} is unreadable (${String(error)}) — ` +
        "boot the real origin per the gate recipe and write its pid with " +
        "`echo $! >" +
        pidFile +
        "` (fail-closed)",
    );
  }
  const pid = Number.parseInt(raw, 10);
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error(
      `E2E_ORIGIN_PID_FILE ${pidFile} does not carry a pid (read ${JSON.stringify(raw)}) — ` +
        "re-write it from the origin boot (`echo $! >" +
        pidFile +
        "`) (fail-closed)",
    );
  }
  return pid;
}

/**
 * SIGTERM the real origin process and CONFIRM the port stopped answering.
 * This is the ONLY sanctioned unreachability mechanism in this lane.
 */
async function stopOrigin() {
  const pid = readOriginPid();
  try {
    process.kill(pid, 0);
  } catch {
    throw new Error(
      `the pid in E2E_ORIGIN_PID_FILE (${pid}) is not alive while ` +
        "the flow needs a healthy origin to stop — re-boot the origin per " +
        "the gate recipe so the pidfile names a live process (fail-closed)",
    );
  }
  process.kill(pid, "SIGTERM");
  record.killedPid = pid;
  flush();
  await waitForPortQuiet(15_000);
}

/**
 * Respawn the origin with the SAME boot command as the gate recipe, wait for
 * GET /health 200, and rewrite the pidfile with the new pid so later kills
 * (including the gate's own step 8) target a live process.
 */
function respawnOrigin() {
  const child = spawn("bun", ["packages/platform/src/index.ts"], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: ORIGIN_PORT,
      DATABASE_URL: process.env.DATABASE_URL ?? "",
      HOLO_KEY_WEB: process.env.E2E_HOLO_KEY_WEB ?? "e2e-web-bff-key",
      HOLO_KEY_MCP: "e2e-revoke-mcp-key",
    },
    detached: true,
    stdio: [
      "ignore",
      openSync("/tmp/s08-origin.log", "a"),
      openSync("/tmp/s08-origin.log", "a"),
    ],
  });
  child.unref();
  if (!child.pid) {
    throw new Error(
      "spawning the origin respawn failed (no pid) — inspect /tmp/s08-origin.log",
    );
  }
  mkdirSync(path.dirname("/tmp/s08-origin.pid"), { recursive: true });
  writeFileSync("/tmp/s08-origin.pid", `${child.pid}\n`);
  record.respawnedPid = child.pid;
  flush();
  return waitForOriginHealthy(120_000);
}

test(FLOW_ID, async ({ page }) => {
  test.setTimeout(300_000);

  // ── Fail-closed preconditions — the outage is never fabricated ──────────
  readOriginPid();
  if (!(await originHealthy())) {
    throw new Error(
      `the origin at ${ORIGIN_URL} is not healthy at baseline — the flow's ` +
        "GIVEN is a healthy origin that is stopped MID-RUN; boot it per the " +
        "gate recipe and wait for GET /health 200 before re-running " +
        "(fail-closed: a dead start proves nothing about the outage)",
    );
  }
  record.baselineOriginHealthy = true;
  flush();

  // Every /sign-in HTTP response is counted from the wire (one event per
  // response, never a client-router artifact) — recovery must never re-auth.
  // The snapshot is taken AFTER the sign-in step's own /sign-in load, so the
  // recovery assertions read only the delta.
  const signInResponses: string[] = [];
  const watchSignInResponses = (observed: Page) => {
    observed.on("response", (response) => {
      if (new URL(response.url()).pathname === "/sign-in") {
        signInResponses.push(
          `${response.request().method()} ${response.url()}`,
        );
      }
    });
  };
  watchSignInResponses(page);

  // ── Case 1 — the real form sign-in from the 0-cookie context ────────────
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

  // ── The healthy baseline: exactly the 19 seeded rows on /library ────────
  await test.step("/library renders the healthy 19-row baseline", async () => {
    await page.goto("/library");
    await expect(
      page.getByTestId("library-row"),
      "the healthy baseline shows exactly the 19 seeded rows",
    ).toHaveCount(SEEDED_ROW_COUNT);
    record.baselineRowCount = SEEDED_ROW_COUNT;
    record.baselineBannerCount = await page
      .getByTestId("device-unreachable-banner")
      .count();
    flush();
    expect(
      record.baselineBannerCount,
      "no failure banner on the healthy baseline",
    ).toBe(0);
    await captureEvidence(page, "01-library-baseline-19-rows");
  });

  // ── The REAL stop: SIGTERM the origin pid, confirm the port went quiet ──
  let signInResponsesBeforeRecovery = 0;
  await test.step("SIGTERM the origin process and confirm the port stopped answering", async () => {
    // Snapshot AFTER the sign-in step (its own /sign-in load is setup, not
    // re-auth) so the recovery assertions read only the delta.
    signInResponsesBeforeRecovery = signInResponses.length;
    await stopOrigin();
    record.portStoppedAnswering = true;
    flush();
  });

  // ── /library while the origin is dead: the NAMED render, initial HTML ───
  await test.step("the /library reload names the condition in its initial HTML", async () => {
    const response = await page.goto("/library");
    const initialHtml = (await response?.text()) ?? "";
    const bannerCount = await page
      .getByTestId("device-unreachable-banner")
      .count();
    const retryCount = await page.getByTestId("device-retry").count();
    const rowCount = await page.getByTestId("library-row").count();
    const observed = {
      asleepCopyInInitialHtml: initialHtml.includes(ASLEEP_COPY),
      libraryBannerCopyInInitialHtml: bannerCount > 0,
      libraryBannerCopy: ASLEEP_COPY,
      libraryRowCountWhileDead: rowCount,
      retryControlCount: retryCount,
      bannerCount,
      emptyArchiveCopyInInitialHtml: initialHtml.includes(EMPTY_ARCHIVE_COPY),
      genericErrorCopyInInitialHtml: initialHtml.includes(
        "Something went wrong",
      ),
    };
    record.libraryWhileDead = observed;
    flush();

    expect(
      observed.asleepCopyInInitialHtml,
      `the literal ${JSON.stringify(ASLEEP_COPY)} (${ASLEEP_COPY.length} chars > 20) is present in the INITIAL HTML — the named state is the first paint, not reached after a flash`,
    ).toBe(true);
    await expect(
      page.getByTestId("device-unreachable-banner"),
      "the library render carries the device-unreachable-banner",
    ).toHaveCount(1);
    await expect(
      page.getByTestId("device-unreachable-banner"),
      "the banner names the asleep state",
    ).toHaveAttribute("data-state", "asleep");
    expect(
      retryCount,
      "the unreachable render carries exactly one device-retry control",
    ).toBe(1);
    await expect(
      page.getByTestId("library-row"),
      "zero library-row elements while the origin is dead (no empty-array masquerade)",
    ).toHaveCount(0);
    expect(
      observed.emptyArchiveCopyInInitialHtml,
      "the empty-archive copy never stands in for the named condition (the exact data-loss confusion)",
    ).toBe(false);
    expect(
      observed.genericErrorCopyInInitialHtml,
      "no generic 'Something went wrong' copy stands in for the named condition",
    ).toBe(false);
    await captureEvidence(page, "02-library-dead-banner");
  });

  // ── /chats while the origin is dead: its own banner variant ─────────────
  // A SECOND page of the SAME signed-in context — both dead renders stay
  // mounted so each Retry is clicked in place (no navigation between the
  // respawn and the /library click).
  let chatsPage: Page;
  await test.step("/chats names the condition with its own banner variant and Retry", async () => {
    chatsPage = await page.context().newPage();
    watchSignInResponses(chatsPage);
    const response = await chatsPage.goto("/chats");
    const initialHtml = (await response?.text()) ?? "";
    const retryCount = await chatsPage.getByTestId("device-retry").count();
    const observed = {
      chatsRetryControlCount: retryCount,
      asleepCopyInInitialHtml: initialHtml.includes(ASLEEP_COPY),
      emptyArchiveCopyInInitialHtml: initialHtml.includes(EMPTY_ARCHIVE_COPY),
    };
    record.chatsWhileDead = { ...observed };
    flush();

    await expect(
      chatsPage.locator(
        '[data-testid="device-unreachable-banner"][data-variant="chats"]',
      ),
      "exactly one chats-variant device-unreachable-banner on /chats",
    ).toHaveCount(1);
    expect(
      observed.chatsRetryControlCount,
      "the chats banner carries exactly one device-retry control",
    ).toBe(1);
    expect(
      observed.asleepCopyInInitialHtml,
      "the /chats initial HTML names the asleep condition too",
    ).toBe(true);
    expect(
      observed.emptyArchiveCopyInInitialHtml,
      "the empty-archive copy never renders on /chats while the origin is dead",
    ).toBe(false);
    await captureEvidence(chatsPage, "03-chats-dead-banner");
  });

  // ── The REAL restart: same boot command, /health 200, pidfile rewritten ─
  await test.step("respawn the origin with the same boot command and wait for /health 200", async () => {
    await respawnOrigin();
    record.respawnOriginHealthy = true;
    flush();
  });

  // ── Retry on /library, in place: the 19 rows return, route unchanged ────
  await test.step("Retry on /library restores all 19 rows without navigating away", async () => {
    await page.getByTestId("device-retry").click();
    await expect(
      page.getByTestId("library-row"),
      "clicking the in-place Retry re-issues the load and restores every seeded row",
    ).toHaveCount(SEEDED_ROW_COUNT, { timeout: 60_000 });
    const routeAfterRetry = new URL(page.url()).pathname;
    const bannerAfterRetry = await page
      .getByTestId("device-unreachable-banner")
      .count();
    record.rowsAfterRetry = SEEDED_ROW_COUNT;
    record.routeAfterRetry = routeAfterRetry;
    record.libraryBannerAfterRetry = bannerAfterRetry;
    flush();

    expect(
      routeAfterRetry,
      "recovery happens in place — the route is still exactly /library",
    ).toBe("/library");
    expect(bannerAfterRetry, "the failure banner is gone after the retry").toBe(
      0,
    );
    expect(
      signInResponses.slice(signInResponsesBeforeRecovery),
      "recovery never re-auths (0 /sign-in responses since the origin died)",
    ).toEqual([]);
    await captureEvidence(page, "04-library-recovered-19-rows");
  });

  // ── Retry on /chats, in place: its banner clears ────────────────────────
  await test.step("Retry on /chats clears its banner", async () => {
    await chatsPage.getByTestId("device-retry").click();
    await expect(
      chatsPage.getByTestId("device-unreachable-banner"),
      "the chats banner clears after the in-place retry",
    ).toHaveCount(0, { timeout: 60_000 });
    const routeAfterRetry = new URL(chatsPage.url()).pathname;
    record.chatsRouteAfterRetry = routeAfterRetry;
    record.chatsBannerClearedAfterRetry = true;
    flush();

    expect(
      routeAfterRetry,
      "the /chats retry also happens in place (route unchanged)",
    ).toBe("/chats");
    expect(
      signInResponses.slice(signInResponsesBeforeRecovery),
      "no /sign-in response across either in-place retry",
    ).toEqual([]);
    await captureEvidence(chatsPage, "05-chats-recovered");
  });

  // ── The complete declared record ─────────────────────────────────────────
  record.signInResponsesDuringRecovery = signInResponses.slice(
    signInResponsesBeforeRecovery,
  );
  flush();
});
