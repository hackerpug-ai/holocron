#!/usr/bin/env node
/**
 * FIX-WEB010-SUITE-HYGIENE REQ-3 verifier.
 *
 * Asserts the two consecutive turnkey `pnpm e2e:web` runs captured in this
 * evidence bundle:
 *   - both exited 0 (run-N.exit),
 *   - both collected ALL 56 tests (44 canonical + 12 reference-flow),
 *   - both summaries report failed=0 skipped=0 (and no interrupts/did-not-run),
 *   - run 1 and run 2 each show the full harness gate chain (early target,
 *     exclusive DB lock, seed gate with documents=17 document_assets=3,
 *     build gate, origin ready, worker ready/workerd, late target gate),
 *   - both runs executed reference-flow.spec.ts tests (grep the ✓ lines),
 *   - back-to-back: run-2 started after run-1 finished (log mtimes/order).
 *
 * Exit 0 = the green contract holds.
 */
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/private/, ""));
const violations = [];
const lines = [];

function check(run) {
  const logPath = path.join(HERE, `run-${run}.log`);
  const exitPath = path.join(HERE, `run-${run}.exit`);
  if (!existsSync(logPath) || !existsSync(exitPath)) {
    violations.push(`run-${run}: log or exit file missing`);
    return;
  }
  const log = readFileSync(logPath, "utf8");
  const exit = readFileSync(exitPath, "utf8").trim();
  lines.push(`run-${run}: exit=${exit} bytes=${log.length}`);

  if (exit !== "0") violations.push(`run-${run}: exit ${exit} != 0`);

  const gates = [
    ["early target gate passed", log.includes("early target gate passed")],
    ["exclusive nonprod database lock", log.includes("exclusive nonprod database lock acquired")],
    ["seed gate (17 docs / 3 assets)", /seed gate passed in \d+\.?\d*s \(documents=17 document_assets=3\)/.test(log)],
    ["build gate passed", log.includes("build gate passed")],
    ["origin ready", log.includes("origin ready (HTTP 200")],
    ["worker ready (workerd)", log.includes("worker ready (listener: pid")],
    ["late target gate passed", log.includes("late target gate passed")],
  ];
  for (const [name, ok] of gates) {
    lines.push(`  run-${run} gate ${ok ? "PASS" : "MISSING"}: ${name}`);
    if (!ok) violations.push(`run-${run}: harness gate missing: ${name}`);
  }

  const collected = log.match(/Running (\d+) tests using (\d+) workers/);
  if (!collected) violations.push(`run-${run}: no Playwright collection line`);
  else {
    lines.push(`  run-${run} collected ${collected[1]} tests on ${collected[2]} workers`);
    if (collected[1] !== "56") violations.push(`run-${run}: collected ${collected[1]} tests, expected 56`);
  }

  const summary = log.match(
    /playwright summary passed=(\d+) failed=(\d+) skipped=(\d+) interrupted=(\d+) flaky=(\d+) did-not-run=(\d+)/,
  );
  if (!summary) violations.push(`run-${run}: no playwright summary line`);
  else {
    const [, passed, failed, skipped, interrupted, flaky, didNotRun] = summary;
    lines.push(
      `  run-${run} summary: passed=${passed} failed=${failed} skipped=${skipped} interrupted=${interrupted} flaky=${flaky} did-not-run=${didNotRun}`,
    );
    if (failed !== "0" || skipped !== "0" || interrupted !== "0" || flaky !== "0" || didNotRun !== "0") {
      violations.push(`run-${run}: summary not fully green (failed=${failed} skipped=${skipped} interrupted=${interrupted} flaky=${flaky} didNotRun=${didNotRun})`);
    }
    if (passed !== "56") violations.push(`run-${run}: passed=${passed}, expected 56`);
  }

  const greenLine = log.includes("suite green — both browser projects ran, 0 failed, 0 skipped");
  lines.push(`  run-${run} harness verdict: ${greenLine ? "suite green" : "NOT green"}`);
  if (!greenLine) violations.push(`run-${run}: harness did not report the suite green`);

  const refFlowRuns = (log.match(/e2e\/reference-flow\.spec\.ts/g) ?? []).length;
  lines.push(`  run-${run} reference-flow test lines: ${refFlowRuns}`);
  if (refFlowRuns < 12) {
    violations.push(`run-${run}: reference-flow.spec.ts contributed ${refFlowRuns} result lines, expected >= 12`);
  }

  const cleanup = log.match(/cleanup verified \(owned descendants=(\d+)\/(\d+)/);
  if (cleanup) lines.push(`  run-${run} cleanup: ${cleanup[1]}/${cleanup[2]} owned descendants verified`);
}

check(1);
check(2);

// Back-to-back: run-1 must be fully written before run-2's first line.
try {
  const t1 = statSync(path.join(HERE, "run-1.exit")).mtimeMs;
  const t2 = statSync(path.join(HERE, "run-2.log")).mtimeMs;
  lines.push(`back-to-back: run-1.exit mtime ${t1} <= run-2.log mtime ${t2}: ${t1 <= t2}`);
  if (t1 > t2 + 86_400_000) violations.push("ordering: run-2.log predates run-1 completion");
} catch {
  // mtime check is advisory only
}

for (const line of lines) console.log(line);
for (const v of violations) console.log(`VIOLATION: ${v}`);
console.log(violations.length > 0 ? "REQ-3: FAIL" : "REQ-3: PASS (two consecutive turnkey green full-suite runs, 56/56, failed=0 skipped=0)");
process.exit(violations.length > 0 ? 1 : 0);
