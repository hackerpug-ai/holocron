/**
 * DESIGN-005 / AC-3 — WCAG contrast ratio check over the token pair table in
 * packages/web/styles/tokens.css.
 *
 * Evidence tooling only (lives under .tmp/DESIGN-005/): the repo-owned
 * automated coverage for these ACs is the Wave-C spec
 * packages/web/e2e/theme-token-contract.spec.ts (DESIGN-008). This script is
 * the watched RED/GREEN instrument available inside this worktree.
 *
 * Parses the light (:root) and dark (.dark) palettes, computes WCAG 2.x
 * relative-luminance contrast ratios for the pairs AC-3 pins, and asserts:
 *   body ink (--paper-ink on --paper): 17.96 light / 16.11 dark (±0.05), >= 7 both
 *   link ink (--paper-link on --paper): 7.50 light / 12.05 dark (±0.05), >= 7 both
 *   muted ink (--paper-ink-muted on --paper): >= 7 light (7.47 at the retuned
 *   value) / 8.66 dark (±0.05)
 * Exit 0 = all floors and pinned values hold. Exit 1 = RED with the failures
 * printed. Values are read from the file, never hardcoded.
 */
import { readFileSync } from "node:fs";

const FILE = process.argv[2] ?? "packages/web/styles/tokens.css";
const src = readFileSync(FILE, "utf8");

const block = (name) => {
  const start = src.indexOf(`${name} {`);
  if (start < 0) throw new Error(`block ${name} not found`);
  const end = src.indexOf("\n}", start);
  return src.slice(start, end);
};
const prop = (text, name) => {
  const m = text.match(new RegExp(`${name}:\\s*([#a-zA-Z0-9(), /.\\-]+);`));
  if (!m) throw new Error(`property ${name} not found`);
  return m[1].trim();
};
const hexToRgb = (hex) => {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const lin = (c) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) => {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const ratio = (a, b) => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

const rootBlock = block(":root");
const darkBlock = block(".dark");

const light = {
  paper: prop(rootBlock, "--paper"),
  ink: prop(rootBlock, "--paper-ink"),
  muted: prop(rootBlock, "--paper-ink-muted"),
  link: prop(rootBlock, "--paper-link"),
};
const dark = {
  paper: prop(darkBlock, "--paper"),
  ink: prop(darkBlock, "--paper-ink"),
  muted: prop(darkBlock, "--paper-ink-muted"),
  link: prop(darkBlock, "--paper-link"),
};

const rows = [];
const measure = (label, fgHex, bgHex, pinned, floor) => {
  const r = ratio(fgHex, bgHex);
  rows.push({ label, fgHex, bgHex, ratio: r, pinned, floor });
  return r;
};

const TOL = 0.05;
measure("body-ink light (:root --paper-ink on --paper)", light.ink, light.paper, 17.96, 7.0);
measure("body-ink dark  (.dark --paper-ink on --paper)", dark.ink, dark.paper, 16.11, 7.0);
measure("link-ink light (:root --paper-link on --paper)", light.link, light.paper, 7.5, 7.0);
measure("link-ink dark  (.dark --paper-link on --paper)", dark.link, dark.paper, 12.05, 7.0);
measure("muted-ink light (:root --paper-ink-muted on --paper)", light.muted, light.paper, 7.47, 7.0);
measure("muted-ink dark  (.dark --paper-ink-muted on --paper)", dark.muted, dark.paper, 8.66, 7.0);

console.log(`DESIGN-005 AC-3 contrast check over ${FILE}`);
console.log("pair".padEnd(52), "ratio".padStart(8), "  pinned  floor  verdict");
const failures = [];
for (const r of rows) {
  const pinnedOk = Math.abs(r.ratio - r.pinned) <= TOL;
  const floorOk = r.ratio >= r.floor;
  const verdict = pinnedOk && floorOk ? "PASS" : "FAIL";
  if (verdict === "FAIL") {
    failures.push(
      `${r.label}: measured ${r.ratio.toFixed(2)}:1, pinned ${r.pinned}:1 (±${TOL}), floor ${r.floor}:1 -> ${!floorOk ? "BELOW FLOOR" : "off pinned value"}`,
    );
  }
  console.log(
    r.label.padEnd(52),
    `${r.ratio.toFixed(2)}:1`.padStart(8),
    `  ${String(r.pinned).padStart(5)}`,
    `  ${String(r.floor).padStart(4)}`,
    `  ${verdict}`,
  );
}

if (failures.length > 0) {
  console.log(`\nRED: ${failures.length} assertion failure(s):`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log("\nGREEN: every pinned pair holds its floor and pinned value.");
