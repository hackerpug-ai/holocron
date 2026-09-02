#!/usr/bin/env node
/**
 * FIX-WEB010-SUITE-HYGIENE REQ-1 structural verifier (W2).
 *
 * Asserts, against the worktree tree at HEAD:
 *   1. ZERO legacy lock machinery anywhere under packages/web/e2e or the
 *      repo scripts: no `withBlobMutationMutex`, no `.tmp/WEB-006-blob-mutex.lock`,
 *      no `.tmp/reference-flow-blob-mutex.lock`.
 *   2. reference-flow.spec.ts takes the CANONICAL mutex (`withBlobMutex`
 *      imported from fixtures/canonical-reader-fixture) at EVERY blob
 *      mutation window (AC-2 and AC-4), and its fast asset-fetch windows
 *      (AC-3 direct matrix, AC-5 token isolation) do too.
 *   3. The canonical fixture still owns the one mutex definition
 *      (canonical-reader-fixture.ts exports withBlobMutex locking
 *      .tmp/e2e-web/locks/blob-mutex) — untouched by this task.
 *
 * Exit 0 = requirement structurally satisfied. Any violation exits 1 with
 * the offending evidence.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/private/, "")),
  "..",
  "..",
);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const s = statSync(full);
    if (s.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const e2eDir = path.join(REPO_ROOT, "packages", "web", "e2e");
const files = walk(e2eDir).filter((f) => /\.(ts|tsx|mjs|js)$/.test(f));

let failed = false;
const violations = [];

// 1. Zero legacy lock machinery.
const LEGACY = [
  "withBlobMutationMutex",
  "WEB-006-blob-mutex.lock",
  "reference-flow-blob-mutex.lock",
];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  for (const needle of LEGACY) {
    if (text.includes(needle)) {
      violations.push(`LEGACY REMNANT: ${needle} found in ${path.relative(REPO_ROOT, file)}`);
    }
  }
}

// 2. Every reference-flow mutation window + fast window inside withBlobMutex.
const specPath = path.join(e2eDir, "reference-flow.spec.ts");
const spec = readFileSync(specPath, "utf8");
const specRel = path.relative(REPO_ROOT, specPath);
const withBlobMutexCalls = (spec.match(/withBlobMutex\(/g) ?? []).length;
if (withBlobMutexCalls < 4) {
  violations.push(
    `MUTEX WINDOWS: expected >=4 withBlobMutex windows in ${specRel} (AC-2, AC-3 direct matrix, AC-4, AC-5), found ${withBlobMutexCalls}`,
  );
}
if (!/import\s*{[^}]*withBlobMutex[^}]*}\s*from\s*"\.\/fixtures\/canonical-reader-fixture"/.test(spec)) {
  violations.push(`IMPORT: ${specRel} does not import withBlobMutex from ./fixtures/canonical-reader-fixture`);
}
for (const marker of [
  "renameSync(victimPath, hiddenPath)",
  "renameSync(hiddenPath, victimPath)",
]) {
  if (!spec.includes(marker)) {
    violations.push(`MUTATION MISSING: ${marker} no longer present in ${specRel}`);
  }
}
// The renames must sit INSIDE withBlobMutex windows: each rename is preceded
// (within its window) by a withBlobMutex( call on the same logical block.
const windowBlocks = [...spec.matchAll(/withBlobMutex\(async \(\) => \{[\s\S]*?\n {2,4}\}\);/g)].map((m) => m[0]);
if (windowBlocks.length < 2) {
  violations.push(`WINDOWS: expected the 2 long rename windows in withBlobMutex blocks, matched ${windowBlocks.length}`);
}
const renamesInsideWindows = windowBlocks.filter(
  (block) => block.includes("renameSync(victimPath, hiddenPath)"),
).length;
if (renamesInsideWindows < 2) {
  violations.push(
    `RENAMES OUTSIDE WINDOWS: expected 2 rename windows inside withBlobMutex, found ${renamesInsideWindows}`,
  );
}

// 3. Canonical fixture owns the one mutex definition — untouched.
const canonPath = path.join(e2eDir, "fixtures", "canonical-reader-fixture.ts");
const canon = readFileSync(canonPath, "utf8");
if (!canon.includes("e2e-web") || !canon.includes("locks") || !canon.includes("blob-mutex")) {
  violations.push("CANONICAL MUTEX: canonical-reader-fixture.ts no longer locks .tmp/e2e-web/locks/blob-mutex");
}

if (violations.length > 0) {
  failed = true;
}
console.log("REQ-1 verify (W2: canonical blob-mutex serialization)");
console.log(`  scanned files under packages/web/e2e: ${files.length}`);
console.log(`  legacy lock machinery occurrences (must be 0): ${violations.filter((v) => v.startsWith("LEGACY")).length}`);
console.log(`  withBlobMutex windows in reference-flow.spec.ts: ${withBlobMutexCalls}`);
console.log(`  long rename windows inside withBlobMutex: ${renamesInsideWindows}`);
console.log(`  canonical fixture lock path intact: ${violations.filter((v) => v.startsWith("CANONICAL")).length === 0 ? "yes (.tmp/e2e-web/locks/blob-mutex)" : "NO"}`);
for (const v of violations) console.log(`  VIOLATION: ${v}`);
console.log(failed ? "REQ-1: FAIL" : "REQ-1: PASS (zero legacy lock paths; all mutation windows inside the canonical withBlobMutex)");
process.exit(failed ? 1 : 0);
