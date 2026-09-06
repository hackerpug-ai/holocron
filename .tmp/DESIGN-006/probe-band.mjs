/**
 * DESIGN-006 — real-WebKit probe of the provenance band served by the built
 * vinext Worker. Evidence tooling under .tmp/DESIGN-006/ (NOT a repo test;
 * the repo-owned coverage is the Wave-C spec owned by DESIGN-007).
 *
 * Runs the observations the ACs pin:
 *   AC-1: exactly one [data-provenance-band]; scrollHeight <= ceil(height);
 *         bottom edge <= 211px (<= 25% of viewport height)
 *   AC-2: computed max-block-size 64px @390 / 88px @1440 AND the winning
 *         declaration provenance is var(--band-block-phone|desktop), not a
 *         max-h literal (rule-level: scans matching CSSRules incl. media)
 *   AC-3: <time> text is the human label, datetime attr the machine instant,
 *         no undefined / Invalid Date / 11 March 2026 / T-separator visible
 *   AC-4: 0 sign-in/share/nav/cookie/CTA affordances inside the band
 *
 * Pages probed: /d/share-e2e-long (seeded), /d/share-e2e-figures (the
 * task-cited overflow baseline), /design006-band-fixture (temporary
 * fixture-route harness rendering the component with AC-3 fixture props;
 * removed before commit — evidence of its run lives here).
 *
 * Usage: node probe-band.mjs <label> <baseUrl> <outPrefix>
 * Prints one JSON line per observation; exits 0 (observations, not
 * assertions — the RED/GREEN judgment is read off the printed values).
 */
import { createRequire } from "node:module";

const [label, baseUrl, outPrefix] = process.argv.slice(2);
if (!label || !baseUrl || !outPrefix) {
  console.error("usage: node probe-band.mjs <label> <baseUrl> <outPrefix>");
  process.exit(2);
}

const require = createRequire("/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/DESIGN-006/packages/web/package.json");
const { webkit, devices } = require("@playwright/test");

const lines = [];
const emit = (observation, value) => {
  lines.push({ observation, value });
  console.log(`${label} ${observation}: ${JSON.stringify(value)}`);
};

/** In-page collector: band geometry, rule provenance, time element, affordances. */
const MEASURE = () => {
  const bands = [...document.querySelectorAll("[data-provenance-band]")];
  const header = bands[0] ?? document.querySelector(".reading-measure-pad > header");
  if (!header) return { present: false };
  const r = header.getBoundingClientRect();
  // Every matching rule that declares a block-size ceiling, with its media context.
  const ruleDecls = [];
  const walk = (rules, media) => {
    for (const rule of rules) {
      // CSSStyleRule also carries cssRules (nested CSS) — recurse only when
      // it actually has children, or style rules are never read.
      if (rule.cssRules && rule.cssRules.length > 0) { walk(rule.cssRules, rule.conditionText ?? media); continue; }
      if (!rule.selectorText || !rule.style) continue;
      const mb = rule.style.maxBlockSize || rule.style.getPropertyValue("max-block-size");
      const mh = rule.style.maxHeight;
      if (!mb && !mh) continue;
      try {
        if (header.matches(rule.selectorText)) {
          ruleDecls.push({ media: media ?? "(all)", maxBlockSize: mb || null, maxHeight: mh || null });
        }
      } catch { /* complex selector; skip */ }
    }
  };
  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules, null); } catch { /* cross-origin; none expected */ }
  }
  const cs = getComputedStyle(header);
  const time = header.querySelector("time");
  const affordances = header.querySelectorAll(
    "a,button,input,select,textarea,[role=button],[role=dialog],[class*=cookie],[class*=sign]",
  ).length;
  const bandText = (header.textContent ?? "").trim();
  return {
    present: true,
    selector: bands.length,
    rect: { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), height: +r.height.toFixed(1) },
    bottomPctOfViewport: +((r.bottom / window.innerHeight) * 100).toFixed(1),
    scrollHeight: header.scrollHeight,
    ceilHeight: Math.ceil(r.height),
    overflow: header.scrollHeight > Math.ceil(r.height),
    computedMaxBlockSize: cs.maxBlockSize,
    position: cs.position,
    ruleDecls,
    timeText: time ? time.textContent : null,
    timeDateTime: time ? time.getAttribute("datetime") : null,
    timeFontColor: time ? getComputedStyle(time).color : null,
    affordanceCount: affordances,
    textLength: bandText.length,
    badStrings: ["undefined", "Invalid Date", "11 March 2026"].filter((s) => bandText.includes(s)),
    hasTSeparatorInTime: time ? /\d{4}-\d{2}-\d{2}T/.test(time.textContent ?? "") : null,
  };
};

const shoot = (page, path) => page.screenshot({ path, fullPage: false });

const browser = await webkit.launch();

// ── phone 390x844, light (iPhone 14 descriptor per playwright.config) ──
const phoneCtx = await browser.newContext({ ...devices["iPhone 14"], colorScheme: "light" });
const phone = await phoneCtx.newPage();

for (const [name, path] of [
  ["long", "/d/share-e2e-long"],
  ["figures", "/d/share-e2e-figures"],
  ["fixture", "/design006-band-fixture"],
]) {
  const resp = await phone.goto(baseUrl + path, { waitUntil: "load", timeout: 30_000 });
  emit(`${name}.httpStatus`, resp ? resp.status() : null);
  const m = await phone.evaluate(MEASURE);
  emit(`${name}.band`, m);
  await shoot(phone, `${outPrefix}-${label}-${name}-390.png`).catch(() => {});
}

// ── desktop 1440x900, light — AC-2 desktop end ──
const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
const desk = await deskCtx.newPage();
await desk.goto(baseUrl + "/d/share-e2e-long", { waitUntil: "load", timeout: 30_000 });
emit("desktop.band", await desk.evaluate(MEASURE));
await shoot(desk, `${outPrefix}-${label}-long-1440.png`).catch(() => {});

await browser.close();
const { writeFileSync } = await import("node:fs");
writeFileSync(`${outPrefix}-${label}.jsonl`, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
console.log(`probe ${label} complete -> ${outPrefix}-${label}.jsonl`);
