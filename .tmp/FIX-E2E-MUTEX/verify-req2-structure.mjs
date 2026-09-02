#!/usr/bin/env node
/**
 * FIX-E2E-MUTEX — REQ-2 structural verify (diff-level inspection).
 *
 * Asserts the R2 leak fix at the source level: the harness owns the blob-
 * mutex lock directory lifecycle on every exit path (success, forced
 * failure, SIGINT, SIGTERM) plus a start-of-run stale-lock sweep taken while
 * the exclusive nonprod DB advisory lock is held; the mutex itself carries
 * a dead-pid self-heal; and the fixture REPO_ROOT resolves to the repo root
 * so locks/artifacts land under the harness-owned .tmp/e2e-web tree.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const harness = readFileSync("scripts/lib/e2e-web/harness.mjs", "utf8");
const fixture = readFileSync(
  "packages/web/e2e/fixtures/canonical-reader-fixture.ts",
  "utf8",
);

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}

// ── Harness: start-of-run sweep, gated on the exclusive lock ─────────────
check(
  "harness performs a start-of-run stale-lock sweep",
  harness.includes("sweepBlobMutexLocks(") &&
    harness.includes("start-of-run stale-lock sweep"),
);
check(
  "the sweep runs only after the exclusive nonprod DB advisory lock is acquired",
  /dbLock = lockOutcome;\n\s*blobMutexSweepAllowed = true;/.test(harness),
);
check(
  "early-gate failures cannot sweep a live run's lock state",
  harness.includes("blobMutexSweepAllowed") &&
    harness.includes("exclusive lock never held"),
);

// ── Harness: terminal-path + backstop cleanup ────────────────────────────
check(
  "stopAll (success, failure, SIGINT, SIGTERM) removes the lock state",
  /print\(\n\s*blobMutexSweepAllowed\s*\n\s*\?\s*sweepBlobMutexLocks\(options\.repoRoot, "cleanup"\)/.test(
    harness,
  ),
);
check(
  "the synchronous process.exit backstop removes the lock state too",
  /process\.once\("exit"[^]*?blobMutexSweepAllowed[^]*?rmSync\(blobMutexLocksPath\(options\.repoRoot\)/s.test(
    harness,
  ),
);
check(
  "signal handlers route through stopAll (SIGINT/SIGTERM covered)",
  harness.includes('process.on("SIGINT"') &&
    harness.includes('process.on("SIGTERM"') &&
    harness.includes("stopAll(signalExit"),
);
check(
  "lock state lives under the harness-owned .tmp/e2e-web tree",
  harness.includes('path.join(".tmp", "e2e-web", "locks")'),
);

// ── Mutex self-heal + correct root resolution ────────────────────────────
check(
  "mutex records a live owner pid (waiters can detect a hard-killed holder)",
  fixture.includes("ownerPidAlive") && fixture.includes("owner.json"),
);
check(
  "mutex waiters steal a dead holder's stale lock",
  fixture.includes("stealing stale lock held by dead pid"),
);
check(
  "fixture REPO_ROOT resolves to the repo root (four levels up)",
  fixture.includes('  "..",\n  "..",\n  "..",\n  "..",'),
);

// ── Live evidence: back-to-back runs exist and run 2 did not inherit run 1's
// lock state (the run logs carry the sweep verdicts) ─────────────────────
const run1 = readFileSync(".tmp/FIX-E2E-MUTEX/run-1.log", "utf8");
const run2 = readFileSync(".tmp/FIX-E2E-MUTEX/run-2.log", "utf8");
check(
  "run 1 started with a stale-lock sweep verdict",
  /start-of-run stale-lock sweep/.test(run1),
);
check(
  "run 2 started with a stale-lock sweep verdict (ran after run 1 released everything)",
  /start-of-run stale-lock sweep/.test(run2),
);
check(
  "run 1 terminal path cleaned the lock state",
  /cleanup — (removed blob-mutex lock state|no blob-mutex lock state present)/.test(run1),
);
check(
  "run 2 terminal path cleaned the lock state",
  /cleanup — (removed blob-mutex lock state|no blob-mutex lock state present)/.test(run2),
);
const exit = (f) => Number(readFileSync(f, "utf8").trim());
check("run 1 exited 0", exit(".tmp/FIX-E2E-MUTEX/run-1.exit") === 0);
check("run 2 exited 0", exit(".tmp/FIX-E2E-MUTEX/run-2.exit") === 0);

const stat = execFileSync("git", ["diff", "--name-only", "HEAD"], {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);
const allowed = (p) =>
  p.startsWith("packages/web/e2e/") ||
  p.startsWith("scripts/lib/e2e-web/") ||
  p.startsWith("scripts/e2e-web");
check(
  "changed files are inside the declared e2e-harness write scope",
  stat.every(allowed),
  stat.join(", "),
);

console.log(failures === 0 ? "REQ-2 STRUCTURAL VERIFY GREEN" : `REQ-2 STRUCTURAL VERIFY RED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
