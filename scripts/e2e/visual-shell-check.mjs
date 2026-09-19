// Visual check: /chats under the fixed-viewport shell. Signs in through the
// real form, then measures document scroll, header position, and composer
// position at the top of the page and after scrolling the transcript.
import { chromium } from "playwright";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788";
const EMAIL = process.env.E2E_OPERATOR_EMAIL ?? "operator@holocron.local";
const PASSWORD = process.env.E2E_OPERATOR_PASSWORD ?? "";
if (!PASSWORD) {
  console.error("E2E_OPERATOR_PASSWORD required");
  process.exit(1);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${BASE}/sign-in`);
await page.getByTestId("sign-in-form").getByLabel(/email/i).fill(EMAIL);
await page
  .getByTestId("sign-in-form")
  .getByLabel(/password/i)
  .fill(PASSWORD);
await page.getByTestId("sign-in-form").getByRole("button").click();
await page.waitForURL(/\/(chats|library)/);

await page.goto(`${BASE}/chats`);
await page.waitForLoadState("networkidle");

const check = async (label) => {
  const m = await page.evaluate(() => {
    const doc = document.documentElement;
    const header = document.querySelector('[data-testid="operator-identity"]');
    const composerInput = document.querySelector("textarea, [contenteditable]");
    const headerTop = header ? header.getBoundingClientRect().top : null;
    const composerRect = composerInput
      ? composerInput.getBoundingClientRect()
      : null;
    return {
      docScrollHeight: doc.scrollHeight,
      winInnerHeight: window.innerHeight,
      docScrolls: doc.scrollHeight > window.innerHeight + 1,
      bodyScrollY: window.scrollY,
      headerTop,
      headerVisible: header ? header.getBoundingClientRect().bottom > 0 : false,
      composerBottomGap:
        composerRect != null ? window.innerHeight - composerRect.bottom : null,
      composerVisible:
        composerRect != null &&
        composerRect.bottom <= window.innerHeight + 1 &&
        composerRect.top >= 0,
    };
  });
  console.log(label, JSON.stringify(m));
  return m;
};

const atTop = await check("at-top:");
// scroll the internal transcript (not the document) and re-check chrome
await page.mouse.move(720, 450);
await page.mouse.wheel(0, 400);
await page.waitForTimeout(300);
const afterScroll = await check("after-scroll:");

const pass =
  !atTop.docScrolls &&
  atTop.headerTop === 0 &&
  atTop.composerVisible &&
  atTop.composerBottomGap >= 0 &&
  afterScroll.headerTop === 0 &&
  afterScroll.composerVisible;

console.log("VERDICT:", pass ? "PASS" : "FAIL");
await page.screenshot({ path: "/tmp/harness-fix-evidence/chats-fixed.png" });
await browser.close();
process.exit(pass ? 0 : 1);
