// FIX-DESIGN002-TIMEOUT-ENVELOPE REQ-1 verify — diff-level check per the
// dispatch packet: "assertions byte-identical; change confined to
// figure-treatment.spec.ts budget/waits".
//
// PASS requires ALL of:
//   1. The branch diff vs main touches exactly ONE source file:
//      packages/web/e2e/figure-treatment.spec.ts (everything else must be
//      .tmp/FIX-DESIGN002-TIMEOUT-ENVELOPE/ evidence).
//   2. REMOVED lines in that diff contain no assertion/poll semantics
//      (no expect/toEqual/toBe/poll/broken/loaded/naturalWidth/unavailable
//      text) — only the helper signature, the gated fixed sleep, and the
//      two plain scroll call sites.
//   3. ADDED lines contain no assertion edits (no expect(/toEqual(/toBe)
//      /poll() — only comments, test.setTimeout headroom, the opt-in
//      helper parameter + guard, and the skipTrailingSettle call sites.
//   4. The unavailable-state poll's 20s budget line is untouched
//      (present exactly once, unmodified: "{ timeout: 20_000 }").
import { execFileSync } from "node:child_process";

const failures = [];
const checks = [];

const run = (args) =>
  execFileSync("git", args, { encoding: "utf8" });

// 1. Whole-branch scope: exactly one source file + evidence dir.
const changed = run(["diff", "main", "--name-only"])
  .split("\n")
  .map((s) => s.trim())
  .filter(Boolean);
checks.push(`branch diff vs main: ${changed.length} path(s)`);
const sourceChanges = changed.filter(
  (p) => p !== "packages/web/e2e/figure-treatment.spec.ts",
);
if (sourceChanges.length > 0) {
  failures.push(
    `out-of-scope source changes: ${JSON.stringify(sourceChanges)}`,
  );
} else {
  checks.push("all non-evidence changes confined to packages/web/e2e/figure-treatment.spec.ts");
}
if (!changed.includes("packages/web/e2e/figure-treatment.spec.ts")) {
  failures.push("figure-treatment.spec.ts not changed (budget fix missing?)");
}

// 2+3. Assertion byte-identity on the spec diff.
const diff = run([
  "diff",
  "main",
  "--",
  "packages/web/e2e/figure-treatment.spec.ts",
]);
const removed = diff
  .split("\n")
  .filter((l) => l.startsWith("-") && !l.startsWith("---"));
const added = diff
  .split("\n")
  .filter((l) => l.startsWith("+") && !l.startsWith("+++"));

const ASSERTION_MARKS = [
  "expect",
  "toEqual",
  "toBe",
  "poll",
  "broken",
  "loaded",
  "naturalWidth",
  "unavailable",
  "timeout: 20_000",
];
const badRemoved = removed.filter((l) =>
  ASSERTION_MARKS.some((m) => l.toLowerCase().includes(m.toLowerCase())),
);
if (badRemoved.length > 0) {
  failures.push(`assertion-relevant REMOVED lines: ${JSON.stringify(badRemoved)}`);
} else {
  checks.push(`all ${removed.length} removed line(s) assertion-free`);
}
const ALLOWED_REMOVED = [
  "async function scrollThroughDocument(page: Page): Promise<void> {",
  "  await page.waitForTimeout(250);",
  "      await scrollThroughDocument(page);",
  " * images never fire without scrolling. */",
];
const strayRemoved = removed.filter(
  (l) => !ALLOWED_REMOVED.includes(l.slice(1)),
);
if (strayRemoved.length > 0) {
  failures.push(`unexpected REMOVED lines: ${JSON.stringify(strayRemoved)}`);
} else {
  checks.push("removed lines are exactly: helper signature, gated fixed sleep, 2 plain call sites");
}

const badAdded = added.filter((l) =>
  ["expect(", ".toEqual(", ".toBe", ".poll("].some((m) => l.includes(m)),
);
if (badAdded.length > 0) {
  failures.push(`assertion-relevant ADDED lines: ${JSON.stringify(badAdded)}`);
} else {
  checks.push(`all ${added.length} added line(s) assertion-free`);
}

// 4. Poll budget untouched.
const spec = run(["show", `HEAD:packages/web/e2e/figure-treatment.spec.ts`]);
const pollBudgetCount = (spec.match(/\{ timeout: 20_000 \}/g) ?? []).length;
checks.push(`poll budget "{ timeout: 20_000 }" occurrences at HEAD: ${pollBudgetCount}`);
if (pollBudgetCount !== 1) {
  failures.push(`poll budget line count ${pollBudgetCount} (required exactly 1, unmodified)`);
}
const setTimeoutCount = (spec.match(/test\.setTimeout\(45_000\)/g) ?? []).length;
checks.push(`AC-3 headroom test.setTimeout(45_000) occurrences: ${setTimeoutCount}`);
if (setTimeoutCount !== 1) {
  failures.push(`test.setTimeout(45_000) count ${setTimeoutCount} (required exactly 1, AC-3 only)`);
}

console.log("REQ-1 check: diff-level scope + assertion byte-identity");
for (const c of checks) console.log(`  - ${c}`);
console.log(`  - full spec diff (${diff.split("\n").length} lines) printed below for the record`);
console.log(diff);
if (failures.length > 0) {
  console.log("\nVERDICT: FAIL —");
  for (const f of failures) console.log(`  ✘ ${f}`);
  process.exit(1);
}
console.log("\nVERDICT: PASS — change confined to figure-treatment.spec.ts budget/waits; assertions byte-identical");
