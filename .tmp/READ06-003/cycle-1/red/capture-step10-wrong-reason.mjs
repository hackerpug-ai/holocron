/**
 * READ06-003 RED evidence capture — step 10's CURRENT assertion shape,
 * driven byte-for-byte as the un-revived spec writes it (a fresh empty
 * context navigating READER_URL and asserting `.toBe(404)`), against the
 * same live private stack. This is evidence-only tooling in the gitignored
 * .tmp tree — not a spec, not product code.
 *
 * Expected RED: Expected 404 / Received 200 — the document is still public
 * because the current step 10 never causes the withdrawal.
 */
import { chromium } from "@playwright/test";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:18788";
const READER_URL = `${BASE_URL}/d/share-e2e-long`;

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  colorScheme: "light",
  storageState: { cookies: [], origins: [] },
});
const page = await context.newPage();
const response = await page.goto(READER_URL, { waitUntil: "load" });
const status = response?.status();
console.log(`step-10 RED capture: GET ${READER_URL} -> ${status}`);
expect404(status);
console.log("UNEXPECTED PASS — the document would already be withdrawn");
await browser.close();
process.exit(0);

function expect404(received) {
  // The exact matcher shape the current step 10 uses.
  if (received !== 404) {
    console.error(
      `\n    expect(received).toBe(expected) // Object.is equality\n\n    Expected: 404\n    Received: ${received}\n`,
    );
    process.exit(1);
  }
}
