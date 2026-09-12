import { expect, test } from "@playwright/test";

/**
 * READ03-004 — the origin-outage leg of the `/d/[token]/opengraph-image`
 * route contract: a stopped origin collapses to a no-store 502 with no cache
 * stamp and no leaked title.
 *
 * FIX-READ06-003-3 — GATED LANE, not part of the managed in-harness suite.
 * This test is fail-closed by design: a 502 can only be observed against a
 * STOPPED origin, and the managed harness (`pnpm e2e:web`) never stops the
 * origin mid-suite. `playwright.config.ts` therefore excludes this file from
 * every collection unless the gate variable is set, so the in-harness suite
 * never collects it. Its own documented invocation is:
 *
 *   (boot the built Worker per the harness recipe; STOP the platform origin)
 *   E2E_OUTAGE_GATED=1 pnpm --filter @holocron/web exec playwright test \
 *     e2e/sprint-04/origin-outage.spec.ts \
 *     --project=chromium --grep "origin outage"
 *
 * The refusal is the other half of the contract: run the same gated command
 * with the origin UP and the test throws, naming the remedy — it never
 * fabricates an outage.
 */

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);
const ORIGIN_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111"
).replace(/\/+$/, "");

test("READ03-004 origin outage answers no-store 502 with no cache stamp", async ({
  request,
}) => {
  test.setTimeout(120_000);

  // Fail-closed: a 502 can only be observed against a stopped origin. When
  // the origin is healthy this test refuses to fabricate an outage and
  // instead names the exact remedy.
  let originHealthy = true;
  try {
    const probe = await fetch(`${ORIGIN_URL}/article/share-e2e-figures`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(3_000),
    });
    originHealthy = probe.status === 200;
  } catch {
    originHealthy = false;
  }

  if (originHealthy) {
    throw new Error(
      "the platform origin is healthy on " +
        `${ORIGIN_URL} — stop it (bun packages/platform/src/index.ts) ` +
        "before running the origin-outage grep; a 502 no-store can only be " +
        "observed against a stopped origin (fail-closed, no fabricated outage)",
    );
  }

  const response = await request.get(
    `${BASE_URL}/d/share-e2e-figures/opengraph-image?v=outage`,
  );
  expect(response.status(), "stopped origin answers 502").toBe(502);
  const headers = response.headers();
  expect(
    headers["cache-control"],
    "stopped origin answers cache-control exactly no-store",
  ).toBe("no-store");
  expect(
    headers["x-holocron-cache"],
    "stopped origin stamps no x-holocron-cache (never participated)",
  ).toBeUndefined();
  const body = Buffer.from(await response.body());
  expect(
    body.toString("utf8").includes("Edge Inference Cost Curves"),
    "stopped origin leaks no title",
  ).toBe(false);
});
