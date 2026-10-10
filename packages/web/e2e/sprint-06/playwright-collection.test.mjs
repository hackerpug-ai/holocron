/**
 * READ06-003 AC-3 — a bare Playwright collection over the WHOLE
 * `packages/web/e2e` lane is non-zero with the bun:test files present.
 *
 * The PRE-EXISTING break this discharges: `packages/web/playwright.config.ts`
 * set `testDir: "./e2e"` with no `testMatch`, so Playwright's default pattern
 * also matched `.test.mjs`; the first `bun:test` file Playwright reached
 * (`packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs`) failed
 * ESM resolution DURING COLLECTION and the whole lane reported
 * `Total: 0 tests in 0 files` — which is what made `pnpm e2e:web` (the
 * FROZEN gate step 14) collect nothing at all.
 *
 * The fix under test is an ALLOW-LIST (the .spec.ts glob on `testMatch`),
 * not an enumerated exclude: this test walks the lane on disk and requires every
 * discovered bun:test file to stay excluded BY CONSTRUCTION, so EDGE-006's
 * and EDGE-007's later `.test.mjs` files re-break nothing.
 *
 * Verification service: the real @playwright/test 1.62.1 CLI performing a
 * real collection pass (`--list`, no tests execute) over the real
 * `packages/web/e2e` directory on disk, driven from a real `bun test`
 * process. No mocks, no fixtures, no synthesized directory. Two passes:
 * the BARE directory-wide shape (what `pnpm e2e:web` runs) and the managed
 * harness's historical green-suite shape (`--project=chromium
 * --project=webkit --grep-invert=journeys/`), each of which must collect a
 * non-zero number of tests and files.
 */

import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Absolute repo root (packages/web/e2e/sprint-06 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** The Playwright lane on disk. */
const E2E_DIR = path.join(REPO_ROOT, "packages", "web", "e2e");

const COLLECTION_TIMEOUT_MS = 180_000;

/**
 * Recursively walk `dir` and return every regular file whose name matches
 * `extension`, as paths relative to `dir`.
 */
function walkFor(dir, extension) {
  const found = [];
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        visit(full);
      } else if (entry.isFile() && entry.name.endsWith(extension)) {
        found.push(path.relative(dir, full));
      }
    }
  };
  visit(dir);
  return found.sort();
}

/** Every `.test.mjs` in the lane whose source really imports `bun:test`. */
function discoverBunTestFiles() {
  return walkFor(E2E_DIR, ".test.mjs").filter((relative) =>
    readFileSync(path.join(E2E_DIR, relative), "utf8").includes("bun:test"),
  );
}

/**
 * Run one REAL `playwright test --list` collection pass and return its exit
 * status, combined output, and the parsed `Total: N tests in M files` line.
 * The CLI never executes a test — collection only.
 */
function collectPlaywright(extraArgs) {
  const result = spawnSync(
    "pnpm",
    [
      "--filter",
      "@holocron/web",
      "exec",
      "playwright",
      "test",
      ...extraArgs,
      "--list",
    ],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: COLLECTION_TIMEOUT_MS,
      killSignal: "SIGKILL",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const totalMatch = /Total:\s*(\d+) tests? in (\d+) files?/i.exec(output);
  return {
    status: result.status,
    output,
    testCount: totalMatch ? Number(totalMatch[1]) : null,
    fileCount: totalMatch ? Number(totalMatch[2]) : null,
  };
}

describe("READ06-003 AC-3: a bare collection over the whole lane is non-zero with bun-test files present", () => {
  const bunTestFiles = discoverBunTestFiles();
  const specFilesOnDisk = walkFor(E2E_DIR, ".spec.ts");

  test("the lane carries at least two bun:test files, including the shipped sprint-05 driver test by name", () => {
    expect(
      bunTestFiles.length,
      `at least two bun:test .test.mjs files must sit in the lane (found: ${bunTestFiles.join(", ")})`,
    ).toBeGreaterThanOrEqual(2);
    expect(bunTestFiles).toContain(
      path.join("sprint-05", "revoke-e2e-shared-document.test.mjs"),
    );
  });

  test("a BARE directory-wide --list collects a non-zero count covering every .spec.ts on disk", () => {
    const bare = collectPlaywright([]);
    expect(
      bare.fileCount,
      `file count from the Total line must exceed 0; output tail:\n${bare.output.slice(-2000)}`,
    ).toBeGreaterThan(0);
    expect(
      bare.testCount,
      "test count from the Total line must exceed 0",
    ).toBeGreaterThan(0);
    expect(bare.status, "the bare collection pass must exit 0").toBe(0);

    // Every .spec.ts on disk is collected — the allow-list must not narrow
    // so far it drops real specs. (Two projects list each file twice; the
    // basename set absorbs that. --list prints `› name.spec.ts:LINE:COL ›`.)
    const listedBasenames = new Set(
      [...bare.output.matchAll(/([\w.-]+\.spec\.ts):\d+:\d+/g)].map(
        (match) => match[1],
      ),
    );
    for (const spec of specFilesOnDisk) {
      expect(
        listedBasenames.has(path.basename(spec)),
        `the bare collection must list ${spec}`,
      ).toBe(true);
    }

    // No discovered bun:test file appears among the collected files, and no
    // bun-protocol ESM resolution error surfaces anywhere in the output.
    for (const bunFile of bunTestFiles) {
      expect(
        bare.output,
        `the bun:test file ${bunFile} must not be collected by Playwright`,
      ).not.toContain(path.basename(bunFile));
    }
    expect(
      bare.output,
      "the collection must not hit bun: protocol imports",
    ).not.toContain("Received protocol 'bun:'");
    expect(
      bare.output,
      "the collection must not report an empty suite",
    ).not.toMatch(/(?<!\d)0 tests in 0 files/i);
  });

  test("the harness green-suite invocation shape also collects a non-zero count", () => {
    const shaped = collectPlaywright([
      "--project=chromium",
      "--project=webkit",
      "--grep-invert=journeys/",
    ]);
    expect(
      shaped.fileCount,
      `file count from the Total line must exceed 0; output tail:\n${shaped.output.slice(-2000)}`,
    ).toBeGreaterThan(0);
    expect(
      shaped.testCount,
      "test count from the Total line must exceed 0",
    ).toBeGreaterThan(0);
    expect(shaped.status, "the shaped collection pass must exit 0").toBe(0);
    expect(
      shaped.output,
      "the shaped collection must not report an empty suite",
    ).not.toMatch(/(?<!\d)0 tests in 0 files/i);
  });
});
