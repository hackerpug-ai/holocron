// LIB10-005 GREEN walk — gate steps 15-22 played literally in real Chrome
// against the held library_facet_world_held_stack. A driver script, NOT an
// e2e spec: LIB10-006/007 author those. Evidence: screenshots + JSON under
// .tmp/LIB10-005/green/.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const BASE = "http://127.0.0.1:8788";
const OUT = new URL("./green/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const results = [];
const note = (step, name, ok, detail) => {
  results.push({ step, name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  step ${step}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const page = await context.newPage();

try {
  // ── signed_in_operator_browser: real form sign-in, 0 cookies before it ──
  await page.goto(`${BASE}/sign-in`);
  const form = page.getByTestId("sign-in-form");
  await form.getByLabel("Email").fill("operator@holocron.local");
  await form.getByLabel("Password").fill("holocron-e2e-operator");
  await form.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname === "/chats");

  const count = () => page.getByTestId("library-result-count").textContent();
  const pressedIn = (groupLabel) =>
    page
      .getByRole("group", { name: groupLabel })
      .locator('[aria-pressed="true"]')
    .allTextContents();

  // ── Step 15 ──────────────────────────────────────────────────────────────
  await page.goto(`${BASE}/library`);
  await page.getByTestId("library-result-count").waitFor();
  note(15, "count", (await count()) === "50 of 200 documents", await count());
  const chipGroupLabels = await page
    .locator('[role="group"][aria-label]')
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  note(
    15,
    "four groups in order",
    JSON.stringify(chipGroupLabels) ===
      JSON.stringify(["Category", "Research type", "Status", "Share state"]),
    JSON.stringify(chipGroupLabels),
  );
  const categoryChips = await page
    .getByRole("group", { name: "Category" })
    .getByRole("button")
    .count();
  note(15, "19 category chips incl deep-research", categoryChips === 19 && (await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "deep-research" }).count()) === 1, `count=${categoryChips}`);
  const wrap = await page
    .getByRole("group", { name: "Category" })
    .evaluate((el) => el.getBoundingClientRect().height);
  note(15, "category group wraps (>1 line)", wrap > 40, `height=${Math.round(wrap)}px`);
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  note(15, "no horizontal overflow", overflow.scroll === overflow.client, JSON.stringify(overflow));
  const rows15 = await page.getByTestId("library-row").count();
  note(15, "50 rows", rows15 === 50, `rows=${rows15}`);
  await page.screenshot({ path: `${OUT}step-15.png`, fullPage: false });

  // ── Step 16 ──────────────────────────────────────────────────────────────
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "deep-research" }).click();
  await page.waitForURL("**/library?category=deep-research");
  await page.getByTestId("library-result-count").getByText("1 document", { exact: true }).waitFor();
  note(16, "url", page.url() === `${BASE}/library?category=deep-research`, page.url());
  note(16, "count 1 document", (await count()) === "1 document", await count());
  const row16 = page.getByTestId("library-row");
  note(16, "1 row = document 2", (await row16.count()) === 1 && (await row16.getAttribute("data-document-id")) === "00000000-0000-4000-8000-b00000000002" && (await row16.textContent()).includes("E2E Document 2 (deep-research)"));
  await page.screenshot({ path: `${OUT}step-16.png` });

  // ── Step 17: research replaces deep-research, then deep, then Published ──
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "research", exact: true }).click();
  await page.waitForURL("**/library?category=research");
  await page.getByTestId("library-result-count").getByText("50 of 104 documents").waitFor();
  note(17, "50 of 104 at ?category=research", (await count()) === "50 of 104 documents" && (await pressedIn("Category")).join() === "research");
  await page.getByRole("group", { name: "Research type" }).getByRole("button", { name: "deep", exact: true }).click();
  await page.waitForURL("**/library?category=research&type=deep");
  await page.getByTestId("library-result-count").getByText("50 of 68 documents").waitFor();
  note(17, "50 of 68 at ?category=research&type=deep", (await count()) === "50 of 68 documents");
  note(17, "one pressed per group", (await pressedIn("Category")).join() === "research" && (await pressedIn("Research type")).join() === "deep");
  await page.getByRole("group", { name: "Status" }).getByRole("button", { name: "Published" }).click();
  await page.waitForURL("**/library?category=research&type=deep&status=published");
  await page.getByTestId("library-result-count").getByText("35 documents", { exact: true }).waitFor();
  note(17, "35 documents + 35 rows", (await count()) === "35 documents" && (await page.getByTestId("library-row").count()) === 35);
  await page.screenshot({ path: `${OUT}step-17.png` });

  // ── Step 18: latency query keeps chips, count 20 ─────────────────────────
  await page.getByTestId("library-search-input").fill("latency");
  await page.getByTestId("library-search-input").press("Enter");
  await page.waitForURL("**/library?category=research&type=deep&status=published&q=latency");
  await page.getByTestId("library-result-count").getByText("20 documents", { exact: true }).waitFor();
  note(18, "url ends q=latency", page.url() === `${BASE}/library?category=research&type=deep&status=published&q=latency`, page.url());
  note(18, "chips survive query", (await pressedIn("Category")).join() === "research" && (await pressedIn("Research type")).join() === "deep" && (await pressedIn("Status")).join() === "Published");
  note(18, "20 documents + 20 rows", (await count()) === "20 documents" && (await page.getByTestId("library-row").count()) === 20);
  await page.screenshot({ path: `${OUT}step-18.png` });

  // ── Step 19: Shared → 7 documents, no undefined ──────────────────────────
  await page.getByRole("group", { name: "Share state" }).getByRole("button", { name: "Shared", exact: true }).click();
  await page.waitForURL("**/library?category=research&type=deep&status=published&q=latency&share=shared");
  await page.getByTestId("library-result-count").getByText("7 documents", { exact: true }).waitFor();
  note(19, "url ends &q=latency&share=shared", page.url() === `${BASE}/library?category=research&type=deep&status=published&q=latency&share=shared`, page.url());
  note(19, "7 documents + 7 rows", (await count()) === "7 documents" && (await page.getByTestId("library-row").count()) === 7);
  const bodyText19 = await page.getByTestId("library-row").allTextContents();
  note(19, "no undefined / no bare Public since", bodyText19.every((t) => !t.includes("undefined") && !t.includes("Public since")));
  await page.screenshot({ path: `${OUT}step-19.png` });

  // ── Step 20: one Clear filters click restores the bare archive ───────────
  await page.getByTestId("library-clear-filters").click();
  await page.waitForURL(`${BASE}/library`);
  await page.getByTestId("library-result-count").getByText("50 of 200 documents").waitFor();
  note(20, "url exactly /library", page.url() === `${BASE}/library`, page.url());
  note(20, "count 50 of 200 + 50 rows", (await count()) === "50 of 200 documents" && (await page.getByTestId("library-row").count()) === 50);
  note(20, "search input empty", (await page.getByTestId("library-search-input").inputValue()) === "");
  note(20, "no chip pressed", (await page.locator('[aria-pressed="true"]').count()) === 0);
  await page.screenshot({ path: `${OUT}step-20.png` });

  // ── Step 21: deep-research + Unshared → No matches zero state ────────────
  await page.goto(`${BASE}/library?category=deep-research&share=unshared`);
  await page.getByTestId("library-result-count").waitFor();
  note(21, "count 0 documents", (await count()) === "0 documents", await count());
  note(21, "2 chips pressed", (await pressedIn("Category")).join() === "deep-research" && (await pressedIn("Share state")).join() === "Unshared");
  const panel = page.getByTestId("empty-state-no-matches");
  note(21, "No matches + ruled line + button", (await panel.getByText("No matches", { exact: true }).count()) === 1 && (await panel.getByText("Nothing matches these filters.", { exact: true }).count()) === 1 && (await panel.getByRole("button", { name: "Clear filters" }).count()) === 1);
  note(21, "no empty-archive panel", (await page.getByTestId("empty-state-empty-archive").count()) === 0);
  note(21, "no rows", (await page.getByTestId("library-row").count()) === 0);
  await page.screenshot({ path: `${OUT}step-21.png` });

  // ── Step 22: the panel button clears everything in one click ─────────────
  await panel.getByRole("button", { name: "Clear filters" }).click();
  await page.waitForURL(`${BASE}/library`);
  await page.getByTestId("library-result-count").getByText("50 of 200 documents").waitFor();
  note(22, "url exactly /library", page.url() === `${BASE}/library`, page.url());
  note(22, "count 50 of 200 + 50 rows", (await count()) === "50 of 200 documents" && (await page.getByTestId("library-row").count()) === 50);
  note(22, "no chip pressed", (await page.locator('[aria-pressed="true"]').count()) === 0);
  await page.screenshot({ path: `${OUT}step-22.png` });
} finally {
  writeFileSync(`${OUT}green-walk.json`, `${JSON.stringify(results, null, 1)}\n`);
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} assertions passed`);
process.exit(failed.length === 0 ? 0 : 1);
