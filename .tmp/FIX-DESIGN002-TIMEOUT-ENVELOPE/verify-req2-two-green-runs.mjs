// REGATE-WEB-009-R4 REQ-1 verify — deterministic check of the TWO captured
// canonical runs (the 2-attempt charter cap forbids re-executing the suite).
//
// PASS requires ALL of:
//   1. run-1.exit == 0 AND run-2.exit == 0
//   2. both logs show the harness green policy:
//      "playwright summary passed=56 failed=0 skipped=0 ... (exit=0)" + "suite green"
//   3. back-to-back: run-2 started within 120s of run-1 finishing
//   4. both runs' seed gates passed with documents=17 document_assets=3
import { readFileSync, existsSync } from "node:fs";

const dir = new URL(".", import.meta.url).pathname;
const read = (f) => readFileSync(`${dir}${f}`, "utf8").trim();

const failures = [];
const checks = [];

// DEFERRED-EXTERNAL guard: the canonical pair files are absent while the
// re-gate waits for a quiet machine (supervisor fallback decision). Fail
// cleanly with the deferral verdict instead of crashing on ENOENT — the
// PASS bar is unchanged (a real back-to-back 56/0/0 pair at HEAD).
if (!existsSync(`${dir}run-1.exit`) || !existsSync(`${dir}run-2.exit`)) {
  console.log("REQ-2 check: two consecutive turnkey green full-suite runs");
  console.log(
    "  - canonical run-1/run-2 artifacts NOT present: REQ-2 is DEFERRED-EXTERNAL",
  );
  console.log(
    "  - cause: operator-machine I/O storm outlasted the 60-minute bounded waiter",
  );
  console.log("    (see RESUME-NOTE.md, io-storm-log.txt, failed-pair-* archives);");
  console.log(
    "  - strongest green proof while deferred: attempt-2 run-1 FULL GREEN 56/0/0",
  );
  console.log("    (failed-pair-2-partial/run-1.log, extraction in REQ-2-green.txt).");
  console.log("\nVERDICT: FAIL — two-consecutive-green pair NOT achieved (deferred, external)");
  process.exit(1);
}

const exit1 = Number(read("run-1.exit"));
const exit2 = Number(read("run-2.exit"));
checks.push(`run-1.exit=${exit1}`, `run-2.exit=${exit2}`);
if (exit1 !== 0) failures.push(`run 1 exited ${exit1} (required 0)`);
if (exit2 !== 0) failures.push(`run 2 exited ${exit2} (required 0)`);

for (const n of ["1", "2"]) {
  const log = readFileSync(`${dir}run-${n}.log`, "utf8");
  const summary = log.match(
    /e2e-web: playwright summary passed=(\d+) failed=(\d+) skipped=(\d+).*\(exit=(\d+)\)/,
  );
  if (!summary) {
    failures.push(`run ${n}: playwright summary line not found`);
    continue;
  }
  const [, passed, failed, skipped, exitCode] = summary;
  checks.push(`run ${n}: passed=${passed} failed=${failed} skipped=${skipped} exit=${exitCode}`);
  if (Number(passed) !== 56) failures.push(`run ${n}: passed=${passed} (required 56)`);
  if (Number(failed) !== 0) failures.push(`run ${n}: failed=${failed} (required 0)`);
  if (Number(skipped) !== 0) failures.push(`run ${n}: skipped=${skipped} (required 0)`);
  if (Number(exitCode) !== 0) failures.push(`run ${n}: playwright exit=${exitCode} (required 0)`);
  if (!log.includes("e2e-web: suite green"))
    failures.push(`run ${n}: "suite green" line absent`);
  const seed = log.match(/seed gate passed in [\d.]+s \(documents=(\d+) document_assets=(\d+)\)/);
  if (!seed) failures.push(`run ${n}: seed gate line not found`);
  else if (seed[1] !== "17" || seed[2] !== "3")
    failures.push(`run ${n}: seed gate documents=${seed[1]} document_assets=${seed[2]} (required 17/3)`);
}

const finished1 = new Date(read("run-1.finished")).getTime();
const started2 = new Date(read("run-2.started")).getTime();
const gapS = ((started2 - finished1) / 1000).toFixed(1);
checks.push(`back-to-back gap: run-2 started ${gapS}s after run-1 finished`);
if (!(started2 >= finished1 && started2 - finished1 <= 120_000))
  failures.push(`back-to-back violation: gap ${gapS}s (required 0-120s)`);

console.log("REQ-1 check: two consecutive turnkey green full-suite runs");
for (const c of checks) console.log(`  - ${c}`);
if (failures.length > 0) {
  console.log("\nVERDICT: FAIL — consecutive-green pair NOT achieved:");
  for (const f of failures) console.log(`  ✘ ${f}`);
  process.exit(1);
}
console.log("\nVERDICT: PASS — two consecutive turnkey green runs, back-to-back, 56/0/0 each");
