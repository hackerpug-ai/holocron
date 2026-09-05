/**
 * DESIGN-005 — real-WebKit probe of the shipped stylesheet served by the
 * built vinext Worker. Evidence tooling under .tmp/DESIGN-005/ (NOT a repo
 * test; the repo-owned coverage is the Wave-C specs owned by DESIGN-007/008).
 *
 * Runs the same observations the ACs pin, against a page the CURRENT worktree
 * code can serve (the withdrawn /d/share-e2e-neverminted state, sprint-01):
 *   AC-1: colorScheme on documentElement, light + dark-emulated contexts
 *   AC-2: computed color of a transient .typeset p a probe anchor
 *         (RULE-LEVEL: proves the shipped stylesheet's link rule; runtime
 *         proof on real seeded prose is owned by DESIGN-008 at Wave C)
 *   AC-4: resolved --gutter at 390px and 1440px, .typeset p font-size
 *         (TOKEN-LEVEL: the character-count line walk needs the PLAT-005
 *         fixture and is re-measured on the merged trunk)
 *   AC-5: enumerated custom-property count + :root(dark emu) vs live .dark
 *         probe drift, whitespace-collapsed
 *   AC-6: computed styles of a transient h1.reading-title
 *         (SELECTOR-SCOPE: the real element is rendered by READ02-002, Wave B)
 *
 * Usage: node probe.mjs <label> <baseUrl> <outPrefix>
 * Prints one JSON line per observation; exits 0 always (observations, not
 * assertions — the RED/GREEN judgment is read off the printed values).
 */
import { createRequire } from "node:module";

const [label, baseUrl, outPrefix] = process.argv.slice(2);
if (!label || !baseUrl || !outPrefix) {
  console.error("usage: node probe.mjs <label> <baseUrl> <outPrefix>");
  process.exit(2);
}

const require = createRequire("/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/DESIGN-005/packages/web/package.json");
const { webkit, devices } = require("@playwright/test");

const PAGE = "/d/share-e2e-neverminted";
const lines = [];
const emit = (observation, value) => {
  lines.push({ observation, value });
  console.log(`${label} ${observation}: ${JSON.stringify(value)}`);
};
const norm = (v) => String(v).trim().replace(/\s+/g, " ");

const browser = await webkit.launch();

// ── phone context, light (iPhone 14 descriptor per playwright.config) ──
const lightCtx = await browser.newContext({
  ...devices["iPhone 14"],
  colorScheme: "light",
});
const lightPage = await lightCtx.newPage();
await lightPage.goto(baseUrl + PAGE, { waitUntil: "load", timeout: 30_000 });
emit("page.served-literal", await lightPage.evaluate(() => document.body.innerText.includes("no longer shared")));

// AC-1 light
emit("ac1.colorScheme.light-context", await lightPage.evaluate(() => getComputedStyle(document.documentElement).colorScheme));

// AC-2 rule-level link ink, light
emit("ac2.typeset-p-a.color.light-context", await lightPage.evaluate(() => {
  const d = document.createElement("div");
  d.className = "typeset";
  d.innerHTML = '<p><a href="#probe">probe anchor</a></p>';
  document.body.append(d);
  const color = getComputedStyle(d.querySelector("a")).color;
  d.remove();
  return color;
}));

// AC-4 token-level: resolved gutter at 390 + typeset p font-size
const phoneTokens = await lightPage.evaluate(() => {
  const g = document.createElement("div");
  g.style.paddingInline = "var(--gutter)";
  document.body.append(g);
  const cs = getComputedStyle(g);
  const gutter390 = cs.paddingLeft;
  const t = document.createElement("div");
  t.className = "typeset";
  t.innerHTML = "<p>probe</p>";
  document.body.append(t);
  const fontSize = getComputedStyle(t.querySelector("p")).fontSize;
  g.remove();
  t.remove();
  return { gutter390, fontSize };
});
emit("ac4.gutter.resolved.at-390", phoneTokens.gutter390);
emit("ac4.typeset-p.fontSize.at-390", phoneTokens.fontSize);

// AC-5: enumerated count + drift, on the SAME page under dark emulation
const darkEmuCtx = await browser.newContext({
  ...devices["iPhone 14"],
  colorScheme: "dark",
});
const darkPage = await darkEmuCtx.newPage();
await darkPage.goto(baseUrl + PAGE, { waitUntil: "load", timeout: 30_000 });

// AC-1 dark
emit("ac1.colorScheme.dark-context", await darkPage.evaluate(() => getComputedStyle(document.documentElement).colorScheme));

// AC-2 rule-level link ink, dark emu
emit("ac2.typeset-p-a.color.dark-context", await darkPage.evaluate(() => {
  const d = document.createElement("div");
  d.className = "typeset";
  d.innerHTML = '<p><a href="#probe">probe anchor</a></p>';
  document.body.append(d);
  const color = getComputedStyle(d.querySelector("a")).color;
  d.remove();
  return color;
}));

const driftObs = await darkPage.evaluate(() => {
  const root = getComputedStyle(document.documentElement);
  const d = document.createElement("div");
  d.className = "dark";
  document.body.append(d);
  const dk = getComputedStyle(d);
  const names = [
    ...new Set(
      [...document.styleSheets].flatMap((s) => {
        try {
          return [...s.cssRules];
        } catch {
          return [];
        }
      }).flatMap((r) => (r.style ? [...r.style].filter((n) => n.startsWith("--")) : [])),
    ),
  ];
  // norm must live INSIDE the page context (evaluate serialises the callback)
  const norm = (v) => String(v).trim().replace(/\s+/g, " ");
  const drift = names.filter((n) => norm(root.getPropertyValue(n)) !== norm(dk.getPropertyValue(n)));
  d.remove();
  return { count: names.length, drift };
});
emit("ac5.enumerated-count", driftObs.count);
emit("ac5.drift-count", driftObs.drift.length);
emit("ac5.drift-names", driftObs.drift);

// AC-6 selector-scope: transient h1.reading-title
emit("ac6.reading-title.computed", await lightPage.evaluate(() => {
  const h = document.createElement("h1");
  h.className = "reading-title";
  h.textContent = "probe title";
  const col = document.querySelector(".reading-column") ?? document.body;
  col.append(h);
  const cs = getComputedStyle(h);
  const out = {
    fontSize: cs.fontSize,
    lineHeight: cs.lineHeight,
    fontWeight: cs.fontWeight,
    textWrap: cs.textWrap || cs.textWrapStyle || "n/a",
  };
  h.remove();
  return out;
}));

// AC-4: resolved gutter at a 1440px viewport (WebKit, plain viewport)
const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
const deskPage = await deskCtx.newPage();
await deskPage.goto(baseUrl + PAGE, { waitUntil: "load", timeout: 30_000 });
emit("ac4.gutter.resolved.at-1440", await deskPage.evaluate(() => {
  const g = document.createElement("div");
  g.style.paddingInline = "var(--gutter)";
  document.body.append(g);
  const v = getComputedStyle(g).paddingLeft;
  g.remove();
  return v;
}));

await browser.close();
const { writeFileSync } = await import("node:fs");
writeFileSync(`${outPrefix}-${label}.jsonl`, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
console.log(`probe ${label} complete -> ${outPrefix}-${label}.jsonl`);
