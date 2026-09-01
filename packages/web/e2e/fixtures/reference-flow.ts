import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

/**
 * Shared fixtures for the packages/web e2e surface (reference flow).
 *
 * The harness observes the public reader as a complete edge-served document
 * with browser state kept outside production components. Three rules hold for
 * everything built on this module:
 *
 *  1. The system under test is the BUILT vinext Worker, never a dev server.
 *     The canonical boot path is the root harness — `pnpm e2e:web`
 *     (scripts/e2e-web.mjs), which seeds the real database, boots the real
 *     Hono origin, builds the Worker (`pnpm --filter @holocron/web run
 *     build:worker`), serves it on the real wrangler-local workerd, exports
 *     E2E_BASE_URL, and runs this suite against that proven target. For a
 *     manual run, an operator may instead build and serve the Worker
 *     themselves (`pnpm --filter @holocron/web run dev:worker`) and export
 *     E2E_BASE_URL by hand; Playwright itself never boots the app.
 *
 *  2. Every navigation is a real network request against that Worker. No test
 *     intercepts document or asset traffic.
 *
 *  3. The seeded public reader document is part of the contract: the harness
 *     fails closed unless the real seed report carries documents=17 and
 *     document_assets=3 before any spec runs.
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
