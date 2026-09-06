import type { BrowserContext, Page } from "@playwright/test";

/**
 * EDGE-003 — first-paint trace fixture.
 *
 * Owns the two pieces of instrumentation the cold-first-paint spec needs and
 * nothing else: (1) the Fast 3G CDP throttle, and (2) a per-frame paint census
 * installed through `addInitScript` so it records every animation frame from
 * navigation start through `load` plus a grace period — before any document
 * script can run. The census is the only oracle that can catch a loading
 * placeholder that flashes for ten frames and vanishes before `load`, because a
 * post-load `querySelectorAll` on the same selectors is vacuously true (those
 * selectors match nothing in `app/` or `components/screens/` today).
 *
 * The `addInitScript` payload is a plain, self-contained function — no imports,
 * no closures over spec scope — because Playwright serializes it to a string.
 * Every number is a named constant with a comment naming its source, so the
 * spec and the sprint gate cannot drift apart.
 */

/** Fast 3G download throughput in bytes/s (the locked scenario's Fast 3G profile). */
export const FAST_3G_DOWNLOAD_BPS = 180_000;
/** Fast 3G upload throughput in bytes/s (the locked scenario's Fast 3G profile). */
export const FAST_3G_UPLOAD_BPS = 84_375;
/** Fast 3G one-way latency in ms (the locked scenario's Fast 3G profile). */
export const FAST_3G_LATENCY_MS = 562.5;

/**
 * The public document edge-cache TTL in ms, bound to proxy.ts
 * `PUBLIC_CACHE_CONTROL` = "public, max-age=60, s-maxage=60". If that constant
 * changes, this deadline changes in the same commit.
 */
export const PUBLIC_CACHE_TTL_MS = 60_000;

/** The coldness deadline in ms: a warm start must yield a cold measurement within 65s. */
export const COLDBOOT_DEADLINE_MS = 65_000;

/**
 * Extra settle margin (ms) added to the TTL wait so the warm entry's waitUntil
 * put has definitely expired before the re-navigation (proxy.ts's waitUntil
 * trap: a request issued immediately after a MISS can still read MISS until the
 * put settles).
 */
export const TTL_SETTLE_MARGIN_MS = 2_000;

/**
 * Lower bound (ms) proving the warm path actually waited out the pinned TTL
 * rather than re-navigating immediately (58s from AC-2).
 */
export const TTL_WAIT_FLOOR_MS = 58_000;

/**
 * The verbatim remedy for a cache that stays warm past its pinned TTL. One
 * exported constant so the spec and the SPRINT.md gate step cannot drift.
 */
export const WARM_CACHE_REMEDY =
  "edge cache still warm for share-e2e-long after waiting out the pinned 60s TTL — either the Worker is not honouring Cache-Control: public, max-age=60, s-maxage=60, or something is re-warming the key. Restart the Worker (pnpm --filter @holocron/web dev:worker) and press play again.";

/** rAF grace (ms) after `load` before the census finalizes (from the locked constraint). */
export const CENSUS_GRACE_MS = 500;

/** One recorded animation frame: timestamp and the live placeholder count. */
export interface PaintCensusFrame {
  /** rAF timestamp in ms, rounded to an integer for artifact compactness. */
  t: number;
  /** Count of `[role=dialog], [class*=skeleton], [class*=shimmer], [class*=spinner], [aria-busy="true"]`. */
  placeholders: number;
}

/** One paint entry from the PerformanceObserver `paint` entryType. */
export interface PaintCensusPaint {
  /** `first-paint` or `first-contentful-paint`. */
  name: string;
  /** startTime in ms relative to navigation start. */
  startTime: number;
}

/**
 * One `largest-contentful-paint` candidate. The browser exposes the element
 * that carried a contentful paint ONLY through this entryType — `paint` (FCP)
 * exposes a timestamp but no element, and Element Timing was rejected for this
 * flow — so this is the browser's own answer to "which element was painted".
 */
export interface PaintCensusLcp {
  /** startTime in ms relative to navigation start. */
  startTime: number;
  /** The painted element's tagName, or null if none was reported. */
  tagName: string | null;
  /** The painted element's textContent (trimmed, first 200 chars), or null. */
  text: string | null;
}

/** The census the spec reads back through `page.evaluate`. */
export interface PaintCensus {
  frames: PaintCensusFrame[];
  paints: PaintCensusPaint[];
  lcp: PaintCensusLcp[];
  finalized: boolean;
  loadTime: number | null;
}

/**
 * The serialisable `addInitScript` payload. Self-contained by construction:
 * no imports, no closures over spec scope — Playwright stringifies this
 * function, so anything it references must be defined inside it.
 */
export function paintCensusPayload(): void {
  const selector =
    '[role=dialog], [class*=skeleton], [class*=shimmer], [class*=spinner], [aria-busy="true"]';
  const graceMs = 500;
  const state: {
    frames: { t: number; placeholders: number }[];
    paints: { name: string; startTime: number }[];
    lcp: { startTime: number; tagName: string | null; text: string | null }[];
    finalized: boolean;
    loadTime: number | null;
  } = { frames: [], paints: [], lcp: [], finalized: false, loadTime: null };
  const countPlaceholders = () => document.querySelectorAll(selector).length;
  const tick = (t: number) => {
    state.frames.push({ t: Math.round(t), placeholders: countPlaceholders() });
    if (!state.finalized) {
      requestAnimationFrame(tick);
    }
  };
  window.addEventListener("load", () => {
    state.loadTime = performance.now();
    // Keep recording through `load` plus a grace period, then finalize so the
    // spec can stop polling.
    window.setTimeout(() => {
      state.finalized = true;
    }, graceMs);
  });
  // Safety cap: finalize even if `load` never fires (e.g. a bare shell).
  window.setTimeout(() => {
    state.finalized = true;
  }, 30_000);
  requestAnimationFrame(tick);
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        state.paints.push({
          name: entry.name,
          startTime: Math.round(entry.startTime),
        });
      }
    }).observe({ type: "paint", buffered: true });
  } catch {
    // paint timing unavailable — the frame census still records.
  }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const el = (entry as PerformanceEntry & { element?: Element }).element;
        state.lcp.push({
          startTime: Math.round(entry.startTime),
          tagName: el ? el.tagName : null,
          text: el?.textContent ? el.textContent.trim().slice(0, 200) : null,
        });
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {
    // LCP unavailable — the frame census and FCP timestamp still record.
  }
  (
    window as unknown as { __holocronPaintTrace?: unknown }
  ).__holocronPaintTrace = state;
}

/** Install the per-frame census through `addInitScript`, before any document script. */
export async function installPaintCensus(page: Page): Promise<void> {
  await page.addInitScript(paintCensusPayload);
}

/** Read the recorded census back out of the page (after it has finalized). */
export async function readPaintCensus(page: Page): Promise<PaintCensus | null> {
  return (await page.evaluate(() => {
    const w = window as unknown as { __holocronPaintTrace?: unknown };
    return w.__holocronPaintTrace ?? null;
  })) as PaintCensus | null;
}

/** Poll until the census has finalized (load + grace elapsed). */
export async function waitForCensusFinalized(
  page: Page,
  timeoutMs = 15_000,
): Promise<void> {
  await page.waitForFunction(
    () => {
      const w = window as unknown as {
        __holocronPaintTrace?: { finalized?: boolean };
      };
      return w.__holocronPaintTrace?.finalized === true;
    },
    undefined,
    { timeout: timeoutMs },
  );
}

/** Apply the Fast 3G network profile through a CDP session (Chromium only). */
export async function applyFast3G(
  context: BrowserContext,
  page: Page,
): Promise<void> {
  const session = await context.newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: FAST_3G_LATENCY_MS,
    downloadThroughput: FAST_3G_DOWNLOAD_BPS,
    uploadThroughput: FAST_3G_UPLOAD_BPS,
  });
}
