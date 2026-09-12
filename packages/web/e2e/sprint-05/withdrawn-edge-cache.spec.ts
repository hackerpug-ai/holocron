import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  type APIRequestContext,
  type APIResponse,
  expect,
  test,
} from "@playwright/test";

import {
  E2E_REVOKED_SHARE_TOKEN,
  ensureRevokedViaPlatformApi,
  resolveOriginBaseUrl,
  writeDeclaredArtifact,
} from "./fixtures/revocation";

/**
 * EDGE-004 — the negative-cache proof:
 * `UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach`.
 *
 * The withdrawn 404 is cached at the edge like a live document: the exact
 * 60-second cache pair with a MISS-or-HIT stamp and zero set-cookie/vary
 * (AC-2), repeats are served from caches.default with HIT stamps and the
 * cached bytes are the designed `[data-public-surface]` page, byte-stable
 * MISS→HIT (AC-3), and twenty repeat visits add exactly zero
 * /article/share-e2e-revoked lines to the device origin's REAL access log
 * after the at-most-one fill (AC-1, the gate's own measurement).
 *
 * ORIGIN ACCOUNTING (verify-share-token-boundary.mjs openAccountingChannel
 * discipline): traffic is counted ONLY from the real origin request-log
 * channel (E2E_ORIGIN_REQUEST_LOG, else the platform default) via byte-mark
 * windows, with the
 * channel CALIBRATED by a direct-to-origin GET of a DIFFERENT seeded token
 * (share-e2e-plain) inside its own byte-marked window before any accounting
 * runs. A missing or unresponsive channel fails the spec BY NAME
 * (origin-request-channel) — never a fabricated zero (AC-4).
 *
 * WINDOW ISOLATION (FIX-READ06-003-5): the origin request record carries no
 * request identity (kind/ts/pid/method/path/shareToken/outcome only —
 * origin-request-log.ts), so a byte-mark window cannot attribute a
 * /article/share-e2e-revoked line to its causer. Under the full suite the
 * two projects run this file's tests concurrently, and each test's
 * precondition (ensureRevokedViaPlatformApi) fires two origin-direct lines
 * that are byte-indistinguishable from a real fill — the old single-window
 * oracle counted 5-6 lines with only 2 real fills in the run. Every test in
 * this file therefore holds one cross-project file mutex
 * (withWithdrawnWindowMutex, the withBlobMutex precedent) across its whole
 * precondition-plus-window body: no two windows of this file can overlap, in
 * either project, and a window's fill has the whole journey to land before
 * the holder releases. COORDINATION REQUIREMENT: the only other writer of
 * this token is withdrawn-page.spec.ts (one precondition call per project),
 * which must hold the SAME mutex across its test body — a sibling edit, not
 * this spec's.
 *
 * Cache state is OBSERVED off `x-holocron-cache`, never arranged: the spec
 * never boots/restarts the Worker, never purges the persisted edge-cache
 * state, never sends the cache-fill loop-guard header, and never assigns
 * E2E_BASE_URL — the
 * first GET may legitimately answer MISS or HIT (the lane helper's
 * already-revoked replay may have warmed the edge), and a short bounded
 * settle (~1s, one retry — fail on persistent MISS, never loop) absorbs the
 * proxy's documented event.waitUntil(cache.put) trap before HIT asserts.
 *
 * DECLARED DEVIATIONS (SPRINT.md Promotion Notes, verbatim):
 *   - "3 edge locations" is unobservable at the single harness origin (one
 *     workerd caches.default at http://127.0.0.1:8788) until Sprint 06's
 *     PUBLIC_DOCS_ORIGIN cutover; the negative-cache semantics under proof
 *     (status-keyed entry, 60s TTL, pathname-only key) are
 *     location-independent.
 *   - The 60-second bound is satisfied vacuously: the drive's pre-revocation
 *     200 is origin-direct (the lane helper confirms the revoke at the
 *     ORIGIN, never through the Worker), so no live 200 ever enters the edge.
 *
 * The built Worker is served OUTSIDE Playwright (`pnpm --filter
 * @holocron/web build:worker && pnpm --filter @holocron/web dev:worker`,
 * port 8788); the api_request_context's configured baseURL answers. GET only
 * — HEAD skips the boundary entirely and receives no x-holocron-cache stamp.
 */

const FLOW_ID =
  "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach";

/** proxy.ts's landed cache posture on the 404 — character-for-character. */
const CACHE_CONTROL_PAIR = "public, max-age=60, s-maxage=60";
const CDN_CACHE_CONTROL = "max-age=60";

/** The observed cache-state stamp header (proxy.ts CACHE_STATE_HEADER). */
const CACHE_STATE_HEADER = "x-holocron-cache";

/**
 * The designed surface wrapper, as it renders in a RAW body: the attribute
 * `data-public-surface="true"` (the `[data-public-surface]` selector form in
 * the messages below names the same wrapper the DOM oracles locate).
 */
const SURFACE_WRAPPER_ATTRIBUTE = "data-public-surface";

/** A DIFFERENT seeded token calibrates the channel — never the token under test. */
const CALIBRATION_TOKEN = "share-e2e-plain";

/** Absolute repo root (packages/web/e2e/sprint-05 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/**
 * The origin request-log channel the run's boot protocol provides. The
 * managed harness exports its run-scoped observation channel as
 * `E2E_ORIGIN_REQUEST_LOG`; a manually booted origin without the override
 * writes the platform default (`packages/platform/.origin-request-log.jsonl`).
 * Accounting asserts on whichever file the boot provides — an absent channel
 * still fails the spec BY NAME, never a fabricated zero.
 */
const ORIGIN_REQUEST_LOG =
  process.env.E2E_ORIGIN_REQUEST_LOG?.trim() ||
  path.join(REPO_ROOT, "packages", "platform", ".origin-request-log.jsonl");

/** Bounded settle for event.waitUntil(cache.put): one retry, never a loop. */
const SETTLE_MS = 1_000;
/** The twenty repeat visits (plus the first GET = the 21-visit journey). */
const REPEATS = 20;

const REMEDY_BOOT_ORIGIN =
  "HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts";

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

// ── Cross-project window mutex (FIX-READ06-003-5) ───────────────────────────
//
// The withBlobMutex precedent (canonical-reader-fixture.ts / FIX-E2E-MUTEX /
// REGATE R2), scoped to THIS file's windows: exclusive directory creation,
// pid owner record, dead-holder steal, 120s deadline, 100ms poll, release in
// finally. It lives under the harness-swept locks tree, so a hard-killed
// worker can never wedge later runs (the harness sweeps .tmp/e2e-web/locks
// at run start while it holds the exclusive nonprod DB lock). Unlike the
// blob mutex it deliberately has its OWN namespace: the held sections are
// this file's short precondition-plus-window bodies, not blob mutations, so
// they must not queue behind the blob suite.

const WINDOW_MUTEX_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "e2e-web",
  "locks",
  "withdrawn-window-mutex",
);
const WINDOW_MUTEX_OWNER_FILE = path.join(WINDOW_MUTEX_DIR, "owner.json");

function windowMutexOwnerPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readWindowMutexOwner(): { pid?: number } | null {
  try {
    return JSON.parse(readFileSync(WINDOW_MUTEX_OWNER_FILE, "utf8")) as {
      pid?: number;
    };
  } catch {
    // No owner record yet (the holder writes it right after acquiring) —
    // treat as alive and keep waiting, the withBlobMutex precedent.
    return null;
  }
}

async function withWithdrawnWindowMutex<T>(fn: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + 120_000;
  const waitedSince = Date.now();
  mkdirSync(path.dirname(WINDOW_MUTEX_DIR), { recursive: true });
  for (;;) {
    try {
      mkdirSync(WINDOW_MUTEX_DIR);
      break;
    } catch {
      const owner = readWindowMutexOwner();
      if (
        typeof owner?.pid === "number" &&
        !windowMutexOwnerPidAlive(owner.pid)
      ) {
        console.warn(
          `[withdrawn-window-mutex] stealing stale lock held by dead pid ${owner.pid}`,
        );
        rmSync(WINDOW_MUTEX_DIR, { recursive: true, force: true });
        continue;
      }
      if (Date.now() > deadline) {
        throw new Error(
          "timed out waiting for the withdrawn-edge-cache window mutex",
        );
      }
      await sleep(100);
    }
  }
  const waitedMs = Date.now() - waitedSince;
  if (waitedMs >= 250) {
    console.warn(
      `[withdrawn-window-mutex] waited ${waitedMs}ms — a sibling window was open (the runs are serialized, never overlapped)`,
    );
  }
  try {
    writeFileSync(
      WINDOW_MUTEX_OWNER_FILE,
      `${JSON.stringify({ pid: process.pid, born: waitedSince })}\n`,
    );
    return await fn();
  } finally {
    rmSync(WINDOW_MUTEX_DIR, { recursive: true, force: true });
  }
}

// ── Header oracles (off the live response object, never a fixture) ─────────

function headerEntries(response: APIResponse): Array<[string, string]> {
  return response
    .headersArray()
    .map(
      (header) => [header.name.toLowerCase(), header.value] as [string, string],
    );
}

function headersNamed(
  response: APIResponse,
  name: string,
): Array<[string, string]> {
  return headerEntries(response).filter(([key]) => key === name);
}

/** The single x-holocron-cache value, or null when the header is absent. */
function cacheStamp(response: APIResponse): string | null {
  const stamps = headersNamed(response, CACHE_STATE_HEADER);
  return stamps.length === 1 ? stamps[0][1] : null;
}

// ── Origin-request channel: byte-mark windows, calibrated, fail closed ─────

function assertLogChannelExists(): void {
  if (!existsSync(ORIGIN_REQUEST_LOG)) {
    throw new Error(
      `origin-request-channel: unavailable — no origin request log exists at ${ORIGIN_REQUEST_LOG}. ` +
        `Boot the real platform origin with its request log ON and re-run: ${REMEDY_BOOT_ORIGIN}`,
    );
  }
}

function logSize(): number {
  return statSync(ORIGIN_REQUEST_LOG).size;
}

/** The real log lines naming /article/<token> since the byte mark. */
function articleLinesSince(mark: number, token: string): string[] {
  return readFileSync(ORIGIN_REQUEST_LOG, "utf8")
    .slice(mark)
    .split("\n")
    .filter((line) => line.includes(`/article/${token}`));
}

/**
 * Calibrate the channel with a direct-to-origin GET of the DIFFERENT seeded
 * token inside its own byte-marked window. >= 1 recorded line proves the
 * channel live; otherwise the named origin-request-channel error fails the
 * spec before any accounting runs — never a fabricated zero.
 */
async function calibrateOriginRequestChannel(): Promise<number> {
  assertLogChannelExists();
  const mark = logSize();
  let probe: Response;
  try {
    probe = await fetch(
      `${resolveOriginBaseUrl()}/article/${CALIBRATION_TOKEN}`,
      {
        signal: AbortSignal.timeout(15_000),
      },
    );
  } catch (error) {
    throw new Error(
      `origin-request-channel: unavailable — the calibration probe GET /article/${CALIBRATION_TOKEN} ` +
        `disconnected from the origin (${error instanceof Error ? error.message : String(error)}) — ` +
        `boot it: ${REMEDY_BOOT_ORIGIN}`,
    );
  }
  await probe.text();
  const lines = articleLinesSince(mark, CALIBRATION_TOKEN);
  if (lines.length < 1) {
    throw new Error(
      `origin-request-channel: unavailable — the request log exists at ${ORIGIN_REQUEST_LOG} ` +
        `but did not record the calibration request GET /article/${CALIBRATION_TOKEN} ` +
        "(0 lines in its window)",
    );
  }
  return lines.length;
}

/** One GET of the revoked link through the Worker, redirects refused. */
async function getRevoked(request: APIRequestContext): Promise<APIResponse> {
  return request.get(`/d/share-e2e-revoked`, { maxRedirects: 0 });
}

/** Shared response-shape oracle: real 404 with the exact cache pair. */
function assertWithdrawn404CacheShape(response: APIResponse, label: string) {
  expect(
    response.status(),
    `${label}: a real HTTP 404 — the edge caches on status, never a 200 carrying 404 content`,
  ).toBe(404);
  expect(
    headersNamed(response, "cache-control").map(([, value]) => value),
    `${label}: cache-control is the exact live-document 60s pair — never no-store or another max-age`,
  ).toEqual([CACHE_CONTROL_PAIR]);
  expect(
    headersNamed(response, "cloudflare-cdn-cache-control").map(
      ([, value]) => value,
    ),
    `${label}: cloudflare-cdn-cache-control is exactly max-age=60`,
  ).toEqual([CDN_CACHE_CONTROL]);
  expect(
    headersNamed(response, CACHE_STATE_HEADER),
    `${label}: exactly one ${CACHE_STATE_HEADER} stamp — the response participated in caching`,
  ).toHaveLength(1);
  expect(["MISS", "HIT"], `${label}: the stamp is MISS or HIT`).toContain(
    cacheStamp(response),
  );
  expect(
    headerEntries(response).filter(
      ([name]) => name === "set-cookie" || name === "vary",
    ),
    `${label}: zero set-cookie and zero vary — the surface is identity-free`,
  ).toEqual([]);
}

// ── AC-1 PRIMARY: the 21-visit journey, artifact written LAST ───────────────

test(FLOW_ID, async ({ request }) => {
  test.setTimeout(120_000);

  // The whole precondition-plus-window body holds the cross-project mutex:
  // a sibling window (the other project's copy of this file) can never
  // append its precondition lines into this window, and this window's own
  // fill has the whole journey to land before the mutex releases.
  await withWithdrawnWindowMutex(async () => {
    let calibrationLines = 0;
    await test.step("precondition — the fixture is revoked via the real platform API and the channel is calibrated", async () => {
      const receipt = await ensureRevokedViaPlatformApi();
      expect(receipt.revoked).toBe(true);
      calibrationLines = await calibrateOriginRequestChannel();
    });

    // Byte-mark the REAL origin log: the accounting window starts here, after
    // every precondition hop (the helper's origin-direct confirms and the
    // calibration probe all precede this mark).
    const mark = logSize();

    // Visit 1: full capture off the live response (MISS or HIT alike).
    const first = await getRevoked(request);
    expect(
      new URL(first.url()).pathname,
      "the literal revoked path resolves to the lane's helper token",
    ).toBe(`/d/${E2E_REVOKED_SHARE_TOKEN}`);
    assertWithdrawn404CacheShape(first, "visit 1");
    const firstStamp = cacheStamp(first) ?? "";
    const firstBody = await first.text();
    expect(
      firstBody,
      "the withdrawn body carries the designed [data-public-surface] wrapper",
    ).toContain(SURFACE_WRAPPER_ATTRIBUTE);

    // Bounded settle: the fill's event.waitUntil(cache.put) may still be in
    // flight after a MISS answer. One ~1s pause — never a loop, never a purge.
    if (firstStamp === "MISS") {
      await sleep(SETTLE_MS);
    }

    // The twenty identical repeats, each stamp recorded.
    const repeats: Array<{
      visit: number;
      status: number;
      stamp: string | null;
    }> = [];
    let repeatBodiesWithSurface = 0;
    for (let visit = 2; visit <= REPEATS + 1; visit += 1) {
      const response = await getRevoked(request);
      assertWithdrawn404CacheShape(response, `visit ${visit}`);
      if ((await response.text()).includes(SURFACE_WRAPPER_ATTRIBUTE)) {
        repeatBodiesWithSurface += 1;
      }
      repeats.push({
        visit,
        status: response.status(),
        stamp: cacheStamp(response),
      });
    }
    expect(
      repeatBodiesWithSurface,
      "every repeat body is the designed public surface, not a bare status shell",
    ).toBe(REPEATS);

    const hits = [
      firstStamp,
      ...repeats.map((visit) => visit.stamp ?? ""),
    ].filter((stamp) => stamp === "HIT").length;
    expect(
      hits,
      "at least one of the 21 responses stamps x-holocron-cache: HIT — the negative cache serves repeats itself",
    ).toBeGreaterThanOrEqual(1);

    // The accounting oracle, read off the REAL log file — never off HIT stamps:
    // at most one /article/share-e2e-revoked fill line in the whole window
    // (0 if the first GET answered HIT, 1 if it filled on MISS) and exactly
    // zero lines attributable to the twenty repeats.
    const revokedLines = articleLinesSince(mark, E2E_REVOKED_SHARE_TOKEN);
    expect(
      revokedLines.length,
      `the window holds at most one /article/${E2E_REVOKED_SHARE_TOKEN} fill line in total — ` +
        "a second fill line means a repeat visit reached the device and the negative cache failed",
    ).toBeLessThanOrEqual(1);
    if (firstStamp === "HIT") {
      expect(
        revokedLines.length,
        "a HIT first GET adds zero origin lines — the cached 404 answered alone",
      ).toBe(0);
    } else {
      expect(
        revokedLines.length,
        "a MISS first GET fills from the origin (the fill line itself)",
      ).toBeGreaterThanOrEqual(1);
    }

    // ── Artifact LAST, only for a run that asserted ────────────────────────
    const artifact = writeDeclaredArtifact(
      "FLOW-READ05-EDGE-CACHE.json",
      Buffer.from(
        `${JSON.stringify(
          {
            flow: FLOW_ID,
            task: "EDGE-004",
            capturedAt: new Date().toISOString(),
            precondition: {
              revoked: true,
              revokedVia:
                "ensureRevokedViaPlatformApi (real MCP unshare_document)",
              calibration: {
                token: CALIBRATION_TOKEN,
                lines: calibrationLines,
              },
            },
            window: {
              log: path.relative(REPO_ROOT, ORIGIN_REQUEST_LOG),
              markBytes: mark,
              endBytes: logSize(),
              revokedLines: revokedLines.length,
              revokedWindowRaw: revokedLines,
            },
            firstVisit: {
              visit: 1,
              url: first.url(),
              status: first.status(),
              stamp: firstStamp,
              headers: Object.fromEntries(headerEntries(first)),
              bodyLength: firstBody.length,
              bodyHasPublicSurface: firstBody.includes(
                SURFACE_WRAPPER_ATTRIBUTE,
              ),
            },
            repeats,
            summary: {
              visits: REPEATS + 1,
              hits,
              misses: REPEATS + 1 - hits,
              fillLinesUpperBound: 1,
              observedFillLines: revokedLines.length,
            },
          },
          null,
          2,
        )}\n`,
      ),
    );
    test.info().annotations.push({ type: "artifact", description: artifact });
  });
});

// ── AC-2: the withdrawn 404 carries the exact live-document cache pair ──────

test("EDGE-004/withdrawn-404-carries-the-live-document-cache-pair", async ({
  request,
}) => {
  test.setTimeout(120_000);

  // Same window-isolation discipline as the primary journey above.
  await withWithdrawnWindowMutex(async () => {
    await ensureRevokedViaPlatformApi();

    const response = await getRevoked(request);
    assertWithdrawn404CacheShape(
      response,
      "single GET (cold or warm cache alike)",
    );
  });
});

// ── AC-3: the cached bytes are the designed surface, byte-stable MISS→HIT ───

test("EDGE-004/the-cached-withdrawn-body-is-the-public-surface-byte-stable-across-miss-to-hit", async ({
  request,
}) => {
  test.setTimeout(120_000);

  // Same window-isolation discipline as the primary journey above.
  await withWithdrawnWindowMutex(async () => {
    await ensureRevokedViaPlatformApi();

    const first = await getRevoked(request);
    const firstStamp = cacheStamp(first) ?? "";
    expect(firstStamp, "the first GET carries a cache stamp").toMatch(
      /^(MISS|HIT)$/,
    );
    const firstBody = await first.text();
    expect(
      firstBody,
      "the fill body carries the [data-public-surface] wrapper",
    ).toContain(SURFACE_WRAPPER_ATTRIBUTE);
    const firstLength = Buffer.byteLength(firstBody);

    // Bounded settle for the fill's waitUntil(cache.put): one retry window.
    if (firstStamp === "MISS") {
      await sleep(SETTLE_MS);
    }

    // The identical GET again, inside the 60-second TTL.
    const second = await getRevoked(request);
    const secondStamp = cacheStamp(second) ?? "";
    expect(
      secondStamp,
      "the repeat stamps HIT — a persistent MISS after the bounded settle means the 404 never entered caches.default",
    ).toBe("HIT");
    const secondBody = await second.text();
    expect(
      secondBody,
      "the HIT body carries the [data-public-surface] wrapper too",
    ).toContain(SURFACE_WRAPPER_ATTRIBUTE);
    expect(
      Buffer.byteLength(secondBody),
      "the repeat's body length equals the first's — cached designed bytes, not a re-render or a bare shell",
    ).toBe(firstLength);
    expect(firstLength, "both bodies are non-empty").toBeGreaterThan(0);

    test.info().annotations.push({
      type: "byte-stability",
      description: `first=${firstStamp}:${firstLength}B second=HIT:${Buffer.byteLength(secondBody)}B`,
    });
  });
});

// ── AC-4: the channel is calibrated, or the spec fails closed by name ───────

test("EDGE-004/the-accounting-channel-is-calibrated-or-the-spec-fails-closed-by-name", async () => {
  test.setTimeout(120_000);

  // Same window-isolation discipline as the primary journey above.
  await withWithdrawnWindowMutex(async () => {
    // Fail closed FIRST: an unseeded or unrevoked fixture throws here,
    // before any byte-mark, probe, or accounting can run.
    const receipt = await ensureRevokedViaPlatformApi();
    expect(receipt.revoked).toBe(true);

    // Calibrate with the DIFFERENT seeded token in its own byte-marked
    // window: exactly one new /article/share-e2e-plain line — the channel is
    // proven live before any accounting. A dead or absent channel fails by
    // name inside calibrateOriginRequestChannel (never a fabricated zero).
    const lines = await calibrateOriginRequestChannel();
    expect(
      lines,
      "the calibration window shows exactly one new /article/share-e2e-plain line",
    ).toBe(1);
  });
});
