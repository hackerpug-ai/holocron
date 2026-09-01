import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

/**
 * Shared fixtures for the packages/web e2e surface (reference flow).
 *
 * The harness observes the public reader as a complete edge-served document
 * with browser state kept outside production components. Two rules hold for
 * everything built on this module:
 *
 *  1. The system under test is the BUILT vinext Worker, never a dev server.
 *     It is built with `pnpm --filter @holocron/web run build:worker` and
 *     started OUTSIDE Playwright with `pnpm --filter @holocron/web run
 *     dev:worker`. Playwright carries no webServer block and never boots the
 *     app itself.
 *
 *  2. Every navigation is a real network request against that Worker. No test
 *     intercepts document or asset traffic.
 */

/** Share token of the seeded public document this sprint exercises. */
export const PUBLIC_READER_TOKEN = "share-e2e-figures";

/** Public reader path for a share token (defaults to the seeded document). */
export function publicReaderPath(token: string = PUBLIC_READER_TOKEN): string {
  return `/d/${token}`;
}

/**
 * Base URL of the externally started built Worker. `E2E_BASE_URL` overrides
 * the canonical local port so the turnkey runner can supply its own target;
 * whatever is listening there is exactly what the suite tests.
 */
export function workerBaseUrl(): string {
  return process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788";
}

/**
 * A literal no page carries. With `SMOKE_EXPECT_FAILURE=1` the smoke test
 * enables a deliberately false assertion against this literal after a real
 * navigation, so a run records genuine trace + video failure artifacts for
 * the retained-artifact criterion. Disabled by default: the suite is green.
 */
export const DELIBERATE_FAILURE_LITERAL = "intentionally-absent-WEB-008-9f3a";

/** Whether the documented deliberate-failure assertion is enabled. */
export function deliberateFailureEnabled(): boolean {
  return process.env.SMOKE_EXPECT_FAILURE === "1";
}

/** Asserts the deliberately absent literal (always fails when enabled). */
export async function assertDeliberateAbsence(page: Page): Promise<void> {
  await expect(page.getByText(DELIBERATE_FAILURE_LITERAL)).toBeVisible();
}
