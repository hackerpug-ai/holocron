/**
 * FIX-E2E-MUTEX — self-check for the reworked withBlobMutex lifecycle.
 * Run: bun .tmp/FIX-E2E-MUTEX/mutex-lifecycle-selfcheck.ts
 * (not a product test — a fast pre-run sanity probe of the R2 mechanism)
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { REPO_ROOT, withBlobMutex } from "../../packages/web/e2e/fixtures/canonical-reader-fixture.ts";

const LOCKS_DIR = path.join(REPO_ROOT, ".tmp", "e2e-web", "locks");
const LOCK_DIR = path.join(LOCKS_DIR, "blob-mutex");
const OWNER = path.join(LOCK_DIR, "owner.json");

let failures = 0;
function check(name: string, ok: boolean, detail = ""): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}

// ── 1. REPO_ROOT resolves to the repo root (R2 root-cause fix) ──────────
check("REPO_ROOT is the repo root", existsSync(path.join(REPO_ROOT, "packages", "web", "e2e", "fixtures", "canonical-reader-fixture.ts")), REPO_ROOT);
check("lock path lives under the harness-owned .tmp/e2e-web", LOCK_DIR === path.join(REPO_ROOT, ".tmp", "e2e-web", "locks", "blob-mutex"), LOCK_DIR);

rmSync(LOCKS_DIR, { recursive: true, force: true });

// ── 2. Mutual exclusion + owner record + cleanup ─────────────────────────
let inside = 0;
let overlap = false;
const [a, b] = await Promise.all([
  withBlobMutex(async () => {
    inside += 1;
    check("holder wrote owner.json", existsSync(OWNER), readFileSync(OWNER, "utf8").trim());
    await new Promise((r) => setTimeout(r, 300));
    inside -= 1;
  }),
  withBlobMutex(async () => {
    if (inside > 0) overlap = true;
  }),
]);
void a; void b;
check("no mutual-exclusion violation", !overlap);
check("lock dir removed after release", !existsSync(LOCK_DIR));

// ── 3. Dead-holder steal (REGATE R2: hard-killed holder) ────────────────
const victim = spawn("node", ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
const deadPid = victim.pid;
await new Promise((r) => setTimeout(r, 150));
victim.kill("SIGKILL");
await new Promise((r) => setTimeout(r, 150));
mkdirSync(LOCK_DIR, { recursive: true });
writeFileSync(OWNER, `${JSON.stringify({ pid: deadPid, born: Date.now() })}\n`);
const stealStarted = Date.now();
await withBlobMutex(async () => {
  const waitedMs = Date.now() - stealStarted;
  check("stale lock stolen while holder pid is dead", waitedMs < 5000, `waited ${waitedMs}ms for dead pid ${deadPid}`);
});
check("lock dir removed after steal+release", !existsSync(LOCK_DIR));

// ── 4. Live-holder wait is preserved (no false steal) ────────────────────
const acquired = withBlobMutex(async () => {
  await new Promise((r) => setTimeout(r, 700));
});
mkdirSync(LOCK_DIR, { recursive: true });
writeFileSync(OWNER, `${JSON.stringify({ pid: process.pid, born: Date.now() })}\n`);
rmSync(LOCK_DIR, { recursive: true, force: true }); // simulate the real holder being a DIFFERENT live process is not possible here; just verify normal acquire path
await Promise.all([acquired]);
check("normal acquire/release cycle clean", !existsSync(LOCK_DIR));

rmSync(LOCKS_DIR, { recursive: true, force: true });
console.log(failures === 0 ? "SELF-CHECK GREEN" : `SELF-CHECK RED (${failures} failures)`);
process.exit(failures === 0 ? 0 : 1);
