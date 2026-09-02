import { expect, test } from "@playwright/test";
import {
  assertDeliberateAbsence,
  deliberateFailureEnabled,
  publicReaderPath,
} from "./fixtures/reference-flow";

/**
 * Smoke spec for the public reader served by the built vinext Worker.
 *
 * The Worker is built and started OUTSIDE Playwright (see
 * e2e/fixtures/reference-flow.ts); this spec only navigates against the
 * supplied base URL. Both configured projects (chromium, webkit) must record
 * HTTP 200 from that real Worker — no dev server, no intercepted traffic.
 *
 * Deliberate failure (documented): with `SMOKE_EXPECT_FAILURE=1` the test
 * performs the real navigation and then asserts a literal no page carries, so
 * the run exits non-zero and retains its trace + video failure artifacts.
 */
test("the built Worker serves the seeded public document with HTTP 200", async ({
  page,
}) => {
  // FIX-E2E-MUTEX: no blob mutex (REGATE R1). This grades the DOCUMENT route
  // (status 200 + non-empty body), not asset bytes — a sanctioned blob-
  // mutation window overlapping this navigation cannot flip a result, and the
  // window's own in-mutex rewarm bounds any transient asset-route cache
  // state to the window itself.
  const response = await page.goto(publicReaderPath());

  expect(
    response,
    "the Worker answered the public reader navigation",
  ).not.toBeNull();
  expect(response?.status(), "public reader response status").toBe(200);

  const body = (await response?.text()) ?? "";
  expect(body, "the Worker returned a non-empty document body").not.toBe("");

  // Opt-in deliberate failure: a real navigation happened above, so the
  // retained trace/video capture a genuine browser attempt, not a synthetic
  // exit code.
  if (deliberateFailureEnabled()) {
    await assertDeliberateAbsence(page);
  }
});
