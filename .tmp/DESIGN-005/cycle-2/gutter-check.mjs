import { createRequire } from "node:module";
const require = createRequire("/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/DESIGN-005/packages/web/package.json");
const { webkit } = require("@playwright/test");
const browser = await webkit.launch();
for (const width of [390, 1440]) {
  const page = await (await browser.newContext({ viewport: { width, height: 844 }, colorScheme: "light" })).newPage();
  await page.goto("http://127.0.0.1:9188/d/share-e2e-long", { waitUntil: "load", timeout: 30000 });
  await page.waitForTimeout(800);
  console.log(width, "gutter:", await page.evaluate(() =>
    getComputedStyle(document.querySelector(".typeset")).getPropertyValue("--gutter").trim()));
}
await browser.close();
