// Diagnostic 3: replicate the FULL AC-4 sequence from the spec, with
// per-request cookie logging, to see what the browser really sent.
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:18788";
const DOC_200 = "00000000-0000-4000-8000-b000000000c8";

const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();

page.on("request", (req) => {
  const url = req.url();
  if (url.includes("/api/trpc") || url.includes("/api/auth")) {
    const cookie = req.headers()["cookie"] ?? "(none)";
    console.log(
      `>> ${req.method()} ${new URL(url).pathname.slice(0, 70)} cookie=${cookie.replace(/\n/g, " ").slice(0, 100)}`,
    );
  }
});
page.on("response", (res) => {
  const url = res.url();
  if (url.includes("/api/auth") || url.includes("documents.share")) {
    console.log(`<< ${res.status()} ${new URL(url).pathname.slice(0, 70)}`);
  }
});

await page.goto("/sign-in");
const form = page.getByTestId("sign-in-form");
await form.getByLabel("Email").fill("operator@holocron.local");
await form.getByLabel("Password").fill("holocron-e2e-operator");
await form.getByRole("button", { name: "Sign in" }).click();
await page.waitForURL((url) => url.pathname === "/chats");

await page.goto("/library");
const resultCount = page.locator('[data-testid="library-result-count"]');
const showMore = page.locator('[data-testid="library-show-more"]');
await resultCount.waitFor({ state: "visible", timeout: 30_000 });
for (const expected of [
  "100 of 200 documents",
  "150 of 200 documents",
  "200 documents",
]) {
  await showMore.click();
  await page.getByText(expected, { exact: true }).waitFor({ timeout: 30_000 });
}
await page.waitForLoadState("networkidle");

const signOut = await page.request.post("/api/auth/sign-out", {
  data: {},
  headers: { "content-type": "application/json" },
});
console.log("--- sign-out status:", signOut.status());
console.log("--- jar after sign-out:", (await context.cookies()).map((c) => c.name));
await page.waitForLoadState("networkidle");

const shareAnswered = page.waitForResponse(
  (res) => {
    const url = new URL(res.url());
    return (
      url.pathname.startsWith("/api/trpc/") &&
      url.pathname.slice("/api/trpc/".length).split(",").includes("documents.share")
    );
  },
  { timeout: 30_000 },
);
const row = page.locator(`[data-testid="library-row"][data-document-id="${DOC_200}"]`);
await row.locator('button[aria-label="More actions"]').click();
const menu = page.locator('[data-slot="dropdown-menu-content"]');
await menu.waitFor({ state: "visible", timeout: 15_000 });
await menu.getByRole("menuitem", { name: "Share", exact: true }).click();
const response = await shareAnswered;
console.log("--- share response status:", response.status());
console.log("--- share response body:", (await response.text()).slice(0, 400));

await page.waitForTimeout(1000);
console.log("--- jar at end:", (await context.cookies()).map((c) => c.name));

await browser.close();
