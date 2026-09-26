// Throwaway diagnostic: what does the cookie jar look like after the real
// sign-out, and does a trpc GET still authorize?
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:18788";

const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: BASE });
const page = await context.newPage();

await page.goto("/sign-in");
const form = page.getByTestId("sign-in-form");
await form.getByLabel("Email").fill("operator@holocron.local");
await form.getByLabel("Password").fill("holocron-e2e-operator");
await form.getByRole("button", { name: "Sign in" }).click();
await page.waitForURL((url) => url.pathname === "/chats");

console.log("cookies after sign-in:", (await context.cookies()).map((c) => c.name));

const signOut = await page.request.post("/api/auth/sign-out", {
  data: {},
  headers: { "content-type": "application/json" },
});
console.log("sign-out status:", signOut.status());
console.log(
  "sign-out set-cookie:",
  await signOut.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie"),
);
console.log("cookies after sign-out:", (await context.cookies()).map((c) => c.name));

const session = await page.request.get("/api/auth/get-session");
console.log("get-session status:", session.status(), "body:", (await session.text()).slice(0, 200));

// The list query the page would refetch.
const list = await page.request.get(
  `${BASE}/api/trpc/documents.list?input=${encodeURIComponent('{"limit":1}')}`,
);
console.log("trpc list status after sign-out:", list.status(), (await list.text()).slice(0, 160));

await browser.close();
