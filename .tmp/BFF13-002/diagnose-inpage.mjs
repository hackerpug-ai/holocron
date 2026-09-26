// Diagnostic 2: mirror the failing AC-4 flow exactly and watch the cookies
// on the PAGE's own fetches, plus what the worker actually received.
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:18788";
const DOC_200 = "00000000-0000-4000-8000-b000000000c8";

const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: BASE });
const page = await context.newPage();

page.on("request", (req) => {
  const url = req.url();
  if (url.includes("/api/trpc") || url.includes("/api/auth")) {
    const cookie = req.headers()["cookie"] ?? "(none)";
    console.log(
      `>> ${req.method()} ${new URL(url).pathname.slice(0, 60)} cookie=${cookie.slice(0, 80)}`,
    );
  }
});
page.on("response", (res) => {
  const url = res.url();
  if (url.includes("/api/auth") || url.includes("documents.share")) {
    console.log(`<< ${res.status()} ${new URL(url).pathname.slice(0, 60)}`);
  }
});

await page.goto("/sign-in");
const form = page.getByTestId("sign-in-form");
await form.getByLabel("Email").fill("operator@holocron.local");
await form.getByLabel("Password").fill("holocron-e2e-operator");
await form.getByRole("button", { name: "Sign in" }).click();
await page.waitForURL((url) => url.pathname === "/chats");

await page.goto("/library");
await page
  .locator('[data-testid="library-result-count"]')
  .waitFor({ state: "visible", timeout: 30_000 });
await page.waitForLoadState("networkidle");
console.log("--- jar before sign-out:", (await context.cookies()).map((c) => c.name));

const signOut = await page.request.post("/api/auth/sign-out", {
  data: {},
  headers: { "content-type": "application/json" },
});
console.log("--- sign-out status:", signOut.status());
console.log("--- jar after sign-out:", (await context.cookies()).map((c) => c.name));

// The in-page fetch, same as the app's mutation would do.
const inPage = await page.evaluate(async (docId) => {
  const res = await fetch("/api/trpc/documents.share", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: docId }),
  });
  const text = await res.text();
  return { status: res.status, body: text.slice(0, 200) };
}, DOC_200);
console.log("--- in-page fetch result:", JSON.stringify(inPage));

await page.waitForTimeout(1000);
console.log("--- jar at end:", (await context.cookies()).map((c) => c.name));

await browser.close();
