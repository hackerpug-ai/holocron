#!/usr/bin/env node
/**
 * FIX-WEB010-SUITE-HYGIENE REQ-2 verifier (W1: shared-row restore contract).
 *
 * Asserts, against the worktree tree + the two captured full-suite runs:
 *   1. share-e2e-figures.ts holds the canonical snapshot through
 *      requireCanonicalFiguresFixture (5 image nodes / 1 #wide / 3 assets —
 *      the same verification the canonical suites run) and heals through the
 *      canonical byte-exact restore (restoreCanonicalDocumentBody).
 *   2. The fixture contains NO private body reconstruction/writer anymore:
 *      referenceFiguresBody is gone; no UPDATE of documents.content built
 *      from a reconstructed reference body; the legacy advisory applier lock
 *      (918273645) is gone.
 *   3. reference-flow.spec.ts never imports a body writer — the only body
 *      contract call is restoreReferenceBody().
 *   4. BOTH captured full-suite runs (run-1.log, run-2.log) contain ZERO
 *      occurrences of the W1 war signature ("another writer is mutating the
 *      shared document") and ZERO drift-restore failures, and BOTH runs are
 *      green (failed=0 skipped=0).
 *
 * Exit 0 = requirement satisfied.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/private/, ""));
const REPO_ROOT = path.resolve(HERE, "..", "..");

const violations = [];

// 1. Canonical snapshot + byte-exact restore in the fixture.
const fixturePath = path.join(REPO_ROOT, "packages", "web", "e2e", "fixtures", "share-e2e-figures.ts");
const fixture = readFileSync(fixturePath, "utf8");
const fixtureRel = path.relative(REPO_ROOT, fixturePath);
if (!fixture.includes("requireCanonicalFiguresFixture")) {
  violations.push(`SNAPSHOT: ${fixtureRel} does not snapshot via requireCanonicalFiguresFixture`);
}
if (!fixture.includes("restoreCanonicalDocumentBody")) {
  violations.push(`RESTORE: ${fixtureRel} does not heal via restoreCanonicalDocumentBody (the canonical byte-exact restore)`);
}
if (!/expectedImageNodes:\s*5/.test(fixture) || !/expectedWideMarkers:\s*1/.test(fixture) || !/expectedAssetCount:\s*3/.test(fixture)) {
  violations.push(`SHAPE: ${fixtureRel} canonical shape verification is not 5 image nodes / 1 #wide / 3 assets`);
}

// 2. No private body writer remains.
if (fixture.includes("referenceFiguresBody")) {
  violations.push(`WRITER: referenceFiguresBody (private body reconstruction) still present in ${fixtureRel}`);
}
if (/UPDATE documents SET content/.test(fixture)) {
  violations.push(`WRITER: ${fixtureRel} still contains a direct UPDATE of documents.content`);
}
if (fixture.includes("918273645")) {
  violations.push(`WRITER: legacy advisory applier lock 918273645 still present in ${fixtureRel}`);
}

// 3. The spec only reads through restoreReferenceBody.
const specPath = path.join(REPO_ROOT, "packages", "web", "e2e", "reference-flow.spec.ts");
const spec = readFileSync(specPath, "utf8");
if (!spec.includes("restoreReferenceBody()")) {
  violations.push("SPEC: reference-flow.spec.ts no longer runs the body contract before reading origin truth");
}
if (/UPDATE documents SET content/.test(spec)) {
  violations.push("SPEC: reference-flow.spec.ts contains a direct body write");
}

// 4. Run-level proof: zero W1 signatures in BOTH green runs.
const W1_SIGNATURE = "another writer is mutating the shared document";
const runEvidence = [];
for (const run of [1, 2]) {
  const logPath = path.join(HERE, `run-${run}.log`);
  const exitPath = path.join(HERE, `run-${run}.exit`);
  if (!existsSync(logPath) || !existsSync(exitPath)) {
    violations.push(`RUN: run-${run} log/exit missing from the evidence bundle`);
    continue;
  }
  const log = readFileSync(logPath, "utf8");
  const exit = readFileSync(exitPath, "utf8").trim();
  const w1Count = log.split(W1_SIGNATURE).length - 1;
  const summary = log.match(/playwright summary passed=(\d+) failed=(\d+) skipped=(\d+)/);
  const collected = log.match(/Running (\d+) tests using/);
  const driftedRestores = (log.match(/drifted mid-run and was restored byte-exact/g) ?? []).length;
  runEvidence.push(
    `run-${run}: exit=${exit} collected=${collected ? collected[1] : "?"} summary=${summary ? `passed=${summary[1]} failed=${summary[2]} skipped=${summary[3]}` : "?"} W1_signature_count=${w1Count} reference_drift_restores=${driftedRestores}`,
  );
  if (exit !== "0") violations.push(`RUN: run-${run} exited ${exit}, expected 0`);
  if (!summary || summary[2] !== "0" || summary[3] !== "0") {
    violations.push(`RUN: run-${run} summary is not failed=0 skipped=0`);
  }
  if (!collected || collected[1] !== "56") {
    violations.push(`RUN: run-${run} collected ${collected ? collected[1] : "?"} tests, expected 56`);
  }
  if (w1Count !== 0) {
    violations.push(`RUN: run-${run} carries ${w1Count} W1 war signatures`);
  }
}

console.log("REQ-2 verify (W1: byte-exact shared-row restore contract)");
console.log(`  fixture: ${fixtureRel}`);
console.log(`  snapshot: requireCanonicalFiguresFixture(5 nodes / 1 #wide / 3 assets) present: ${fixture.includes("requireCanonicalFiguresFixture") && !violations.some((v) => v.startsWith("SHAPE"))}`);
console.log(`  heal: restoreCanonicalDocumentBody (byte-exact, digest-verified) present: ${fixture.includes("restoreCanonicalDocumentBody")}`);
console.log(`  private body writer removed: ${!fixture.includes("referenceFiguresBody") && !/UPDATE documents SET content/.test(fixture)}`);
for (const line of runEvidence) console.log(`  ${line}`);
for (const v of violations) console.log(`  VIOLATION: ${v}`);
console.log(violations.length > 0 ? "REQ-2: FAIL" : "REQ-2: PASS (canonical snapshot + byte-exact restore; zero W1 signatures across both green runs)");
process.exit(violations.length > 0 ? 1 : 0);
