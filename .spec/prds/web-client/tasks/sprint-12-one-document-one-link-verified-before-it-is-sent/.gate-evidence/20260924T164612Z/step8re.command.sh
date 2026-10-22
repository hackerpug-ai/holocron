cd /Users/justinrich/Projects/holocron && ( cd packages/web && node --input-type=module -e 'import { chromium } from "playwright";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.goto("http://127.0.0.1:8788/sign-in", { waitUntil: "domcontentloaded", timeout: 20000 });
const info = await page.evaluate(() => {
  const inputs = [...document.querySelectorAll("input")].map((i) => ({
    type: i.type, name: i.name, id: i.id, placeholder: i.placeholder,
  }));
  const buttons = [...document.querySelectorAll("button")].map((b) => ({
    type: b.type, text: (b.innerText || "").slice(0, 80),
  }));
  return { title: document.title, inputs, buttons, text: document.body.innerText.slice(0, 500) };
});
console.log("FORM", JSON.stringify(info));
const signed = await page.evaluate(async () => {
  const res = await fetch("/api/auth/sign-in/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email: "operator@holocron.local", password: "holocron-e2e-operator" }),
  });
  return { status: res.status };
});
console.log("SIGNIN", JSON.stringify(signed));
const result = await page.evaluate(async () => {
  const res = await fetch("/api/trpc/documents.share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ json: { id: "00000000-0000-4000-8000-ffffffffffff" } }),
  });
  const text = await res.text();
  return { status: res.status, text: text.slice(0, 1800) };
});
console.log("RESULT", JSON.stringify(result));
await browser.close();
' ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8re.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8re.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8re.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8re.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8re.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8re.raw
