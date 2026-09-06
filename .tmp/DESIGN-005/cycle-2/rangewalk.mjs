/**
 * DESIGN-005 cycle-2 — MEASURED DOM Range walk (gate step 15) against the
 * built vinext Worker + the real seeded share-e2e-long document, replacing
 * the cycle-1 interpolated figures in the design doc's "Gutter retune".
 *
 * Instrument: the SPRINT.md gate-step-15 snippet, verbatim, in real WebKit
 * (Playwright), light color-scheme, phone viewport 390x844 (gate's literal
 * device-toolbar size), loading http://127.0.0.1:9188/d/share-e2e-long.
 * Also records the full per-line character-length array so every derived
 * min/MAX/avg is recomputable from the artifact.
 *
 * Usage: node rangewalk.mjs <workerBaseUrl> <outJson>
 * Exit 0 on a successful walk; nonzero if the walk produced no lines.
 */
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";

const [baseUrl, outJson] = process.argv.slice(2);
if (!baseUrl || !outJson) {
  console.error("usage: node rangewalk.mjs <workerBaseUrl> <outJson>");
  process.exit(2);
}

const require = createRequire(
  "/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/DESIGN-005/packages/web/package.json"
);
const { webkit } = require("@playwright/test");

const browser = await webkit.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: false,
  hasTouch: false,
  colorScheme: "light",
});
const page = await ctx.newPage();

await page.goto(baseUrl + "/d/share-e2e-long", {
  waitUntil: "load",
  timeout: 30_000,
});
await page.waitForTimeout(1500); // fonts settle before measuring

const result = await page.evaluate(() => {
  const cs = (sel, prop) => {
    const el = document.querySelector(sel);
    return el ? getComputedStyle(el)[prop] : null;
  };
  // gate-step-15 snippet, verbatim logic: first >300-char paragraph, walk
  // its first text node char-by-char, group by line-box top, drop ragged
  // last line.
  const p = [...document.querySelectorAll(".typeset p")].find(
    (e) => e.textContent.length > 300
  );
  if (!p) return { error: "no >300-char paragraph" };
  const n = p.firstChild,
    r = document.createRange();
  let L = [],
    s = 0,
    t = null;
  for (let i = 0; i < n.length; i++) {
    r.setStart(n, i);
    r.setEnd(n, i + 1);
    const y = Math.round(r.getBoundingClientRect().top);
    if (t === null) t = y;
    if (y !== t) {
      L.push(i - s);
      s = i;
      t = y;
    }
  }
  L = L.slice(0, -1);
  return {
    snippet: [
      "min",
      Math.min(...L),
      "MAX",
      Math.max(...L),
      "avg",
      +(L.reduce((a, c) => a + c, 0) / L.length).toFixed(1),
    ],
    lineLengths: L,
    context: {
      url: location.href,
      viewport: [window.innerWidth, window.innerHeight],
      colorScheme: getComputedStyle(document.documentElement).colorScheme,
      gutterAt390: cs(".typeset", "--gutter"),
      bodyFontSize: cs(".typeset p", "fontSize"),
      surfaceBg: cs("[data-public-surface]", "backgroundColor"),
      paragraphCount: document.querySelectorAll(".typeset p").length,
      walkParagraphChars: p.textContent.length,
    },
  };
});

await browser.close();

const record = {
  instrument: "SPRINT.md gate step 15 DOM Range walk, verbatim",
  engine: "WebKit (Playwright)",
  colorScheme: "light",
  viewport: "390x844",
  measuredAt: new Date().toISOString(),
  ...result,
};

writeFileSync(outJson, JSON.stringify(record, null, 2) + "\n");
console.log(JSON.stringify(record.snippet));
console.log("lines:", record.lineLengths?.length ?? 0, "context:", JSON.stringify(record.context));
if (!record.lineLengths || record.lineLengths.length === 0) process.exit(1);
