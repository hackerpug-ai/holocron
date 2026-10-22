cd /Users/justinrich/Projects/holocron && ( 
cd packages/web && node --input-type=module << 'JS'
import { chromium } from "playwright";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.goto("http://127.0.0.1:8788/sign-in", { waitUntil: "domcontentloaded" });
await page.locator('input[type="email"], input[name="email"]').first().fill("operator@holocron.local");
await page.locator('input[type="password"], input[name="password"]').first().fill("holocron-e2e-operator");
await page.locator('button[type="submit"]').first().click();
await page.waitForTimeout(2500);
const result = await page.evaluate(async () => {
  const res = await fetch("/api/trpc/documents.share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ json: { id: "00000000-0000-4000-8000-ffffffffffff" } }),
  });
  const text = await res.text();
  return { status: res.status, text: text.slice(0, 2500), url: location.href };
});
console.log("PAGE", page.url());
console.log("RESULT", JSON.stringify(result));
await browser.close();
JS
 ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rb.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rb.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rb.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rb.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rb.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8rb.raw
