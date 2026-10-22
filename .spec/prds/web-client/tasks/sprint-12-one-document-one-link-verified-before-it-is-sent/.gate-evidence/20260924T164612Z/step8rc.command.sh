cd /Users/justinrich/Projects/holocron && ( cd packages/web && node --input-type=module << 'JS'
import { chromium } from "playwright";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.goto("http://127.0.0.1:8788/sign-in", { waitUntil: "networkidle" });
const info = await page.evaluate(() => {
  const inputs = [...document.querySelectorAll("input")].map(i => ({type:i.type, name:i.name, id:i.id, placeholder:i.placeholder, aria:i.getAttribute("aria-label")}));
  const buttons = [...document.querySelectorAll("button")].map(b => ({type:b.type, text:b.innerText.slice(0,80)}));
  return { title: document.title, inputs, buttons, text: document.body.innerText.slice(0, 800) };
});
console.log("FORM", JSON.stringify(info));
const email = page.locator("input").nth(0);
const pass = page.locator('input[type="password"]');
await email.fill("operator@holocron.local");
await pass.fill("holocron-e2e-operator");
const btn = page.getByRole("button").first();
await btn.click();
await page.waitForTimeout(3000);
console.log("AFTER_URL", page.url());
console.log("AFTER_TEXT", (await page.locator("body").innerText()).slice(0, 800).replaceAll("\n"," | "));
const result = await page.evaluate(async () => {
  const res = await fetch("/api/trpc/documents.share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ json: { id: "00000000-0000-4000-8000-ffffffffffff" } }),
  });
  return { status: res.status, text: (await res.text()).slice(0, 1500) };
});
console.log("RESULT", JSON.stringify(result));
await browser.close();
JS ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rc.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rc.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rc.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rc.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rc.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rc.raw
