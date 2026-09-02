#!/usr/bin/env node
/**
 * FIX-E2E-MUTEX — REQ-1 structural verify (diff-level inspection).
 *
 * Asserts the R1 convoy fix at the source level: no long page-level section
 * (page open, scroll, image-settle) holds the blob mutex; only SHORT blob
 * rename/restore mutation windows and the fast byte windows keep it; the
 * duplicate local withBlobMutex in public-asset-route.spec.ts is consolidated
 * into the canonical fixture import. Exits non-zero on any violation.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");
const count = (haystack, needle) => haystack.split(needle).length - 1;

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}

const readerPage = read("packages/web/e2e/public-reader-page.spec.ts");
const readingGrid = read("packages/web/e2e/reading-grid.spec.ts");
const smoke = read("packages/web/e2e/smoke.spec.ts");
const golden = read("packages/web/e2e/document-body-golden.spec.ts");
const figure = read("packages/web/e2e/figure-treatment.spec.ts");
const asset = read("packages/web/e2e/public-asset-route.spec.ts");
const fixture = read("packages/web/e2e/fixtures/canonical-reader-fixture.ts");

// ── Page-level helpers must be mutex-free (REGATE R1) ────────────────────
check(
  "public-reader-page.spec.ts (openThroughWorker: page open + scroll) takes no mutex",
  count(readerPage, "withBlobMutex") === 0,
);
check(
  "reading-grid.spec.ts (openSeededFiguresDocument: page open) takes no mutex",
  count(readingGrid, "withBlobMutex") === 0,
);
check(
  "smoke.spec.ts (document navigation) takes no mutex",
  count(smoke, "withBlobMutex") === 0,
);
check(
  "document-body-golden.spec.ts (openCorpusDocument: page open + scroll + image settle) takes no mutex",
  count(golden, "withBlobMutex") === 0,
);
check(
  "document-body-golden image settle is the window-tolerant helper",
  golden.includes("settleReaderImagesLoaded"),
);

// ── figure-treatment: exactly ONE mutex section (AC-3, the rename window
// whose assertions must observe the mutated state); AC-1/2/4 mutex-free ──
check(
  "figure-treatment.spec.ts holds the mutex for exactly one section (AC-3)",
  count(figure, "await withBlobMutex(") === 1,
  `${count(figure, "await withBlobMutex(")} section(s)`,
);
check(
  "figure-treatment AC-1 (five-loaded measurement) is outside the mutex",
  !/AC-1[^]*?withBlobMutex[^]*?measureFiveLoadedFigures/.test(figure),
);
check(
  "figure-treatment AC-1 uses the window-tolerant settle",
  figure.includes("settleReaderImagesLoaded"),
);

// ── public-asset-route: duplicate local mutex consolidated; short windows ─
check(
  "public-asset-route.spec.ts has no local withBlobMutex definition (consolidated)",
  !asset.includes("async function withBlobMutex"),
);
check(
  "public-asset-route.spec.ts imports the canonical mutex",
  asset.includes("withBlobMutex,\n} from \"./fixtures/canonical-reader-fixture\""),
);
check(
  "public-asset-route.spec.ts mutex sections are the fast windows only (5)",
  count(asset, "await withBlobMutex(") === 5,
  `${count(asset, "await withBlobMutex(")} section(s)`,
);
check(
  "public-asset-route AC-4 resolves the blob INSIDE the mutex (REGATE R3 pre-check race fixed)",
  /await withBlobMutex\(async \(\) => \{\n      const blobPath = resolveBlobPath\(victim\);/.test(
    asset,
  ),
);

// ── Fixture policy statements ─────────────────────────────────────────────
check(
  "fixture mutex documents the short-window-only policy",
  fixture.includes("must NEVER\n * wrap a long page-level section"),
);
check(
  "fixture mutex is self-healing (dead-pid steal)",
  fixture.includes("ownerPidAlive"),
);
check(
  "fixture REPO_ROOT resolves four levels up (repo root, not packages/)",
  fixture.includes(
    'export const REPO_ROOT = path.resolve(\n  path.dirname(fileURLToPath(import.meta.url)),\n  "..",\n  "..",\n  "..",\n  "..",\n);',
  ),
);

// ── Diff surface: only the declared write-allowed paths changed ──────────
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

console.log(failures === 0 ? "REQ-1 STRUCTURAL VERIFY GREEN" : `REQ-1 STRUCTURAL VERIFY RED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
