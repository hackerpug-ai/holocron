import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright surface for @holocron/web.
 *
 * The system under test is the BUILT vinext Worker (`pnpm --filter
 * @holocron/web run build:worker`), started OUTSIDE Playwright with
 * `pnpm --filter @holocron/web run dev:worker` on 127.0.0.1:8788. This config
 * deliberately carries no webServer block: Playwright never boots the app and
 * never intercepts traffic — whatever answers the base URL is exactly what
 * the suite tests.
 *
 * Canonical commands (run from packages/web so the package-local CLI wins):
 *   pnpm exec playwright install chromium webkit
 *   pnpm exec playwright --version
 *   pnpm exec playwright test --list
 *
 * Determinism policy (e2e harness constitution):
 *   - Exactly two projects: chromium and webkit (WebKit rides the iPhone
 *     descriptor: the cold-reader persona for the public reader).
 *   - retries: 0 set EXPLICITLY. Playwright defaults to 2 under CI, which
 *     would silently violate the run-once flake policy.
 *   - trace/video: retain-on-failure so one failed run carries enough
 *     evidence to diagnose without reproducing.
 */
/**
 * Per-lane gated files, ONE shared array so the top-level ignore and the
 * webkit project's ignore cannot drift apart. Every entry names the exact
 * files its gate variable releases; see the testIgnore comment below.
 */
const gatedIgnore = [
  ...(process.env.E2E_OUTAGE_GATED === "1" ? [] : ["**/origin-outage.spec.ts"]),
  ...(process.env.E2E_UNREACHABLE_GATED === "1"
    ? []
    : [
        "**/sprint-08/device-unreachable-retry.spec.ts",
        "**/sprint-08/empty-vs-unreachable.spec.ts",
      ]),
  ...(process.env.E2E_SEARCH_GATED === "1"
    ? []
    : [
        "**/sprint-09/hybrid-fragment.spec.ts",
        "**/sprint-09/exact-phrase-rank-one.spec.ts",
        "**/sprint-10/chips-narrow-and-combine.spec.ts",
        "**/sprint-10/clear-all-in-one-action.spec.ts",
      ]),
  // DESIGN11-002: sprint-11 is released by E2E_READING_GATED in chromium
  // only — the webkit project below excludes it unconditionally.
  ...(process.env.E2E_READING_GATED === "1" ? [] : ["**/sprint-11/*.spec.ts"]),
  // E2E12-001: sprint-12 is released by E2E_SHARE_GATED in chromium only.
  // Webkit excludes it unconditionally (clipboard-read cannot be granted
  // there, and the operator surface policy bans skips).
  ...(process.env.E2E_SHARE_GATED === "1" ? [] : ["**/sprint-12/*.spec.ts"]),
  // E2E13-001: sprint-13 is released by E2E_SHARE_AUDIT_GATED. Webkit
  // spreads this array, so the same flag releases the lane there too.
  ...(process.env.E2E_SHARE_AUDIT_GATED === "1"
    ? []
    : ["**/sprint-13/*.spec.ts"]),
];

export default defineConfig({
  testDir: "./e2e",

  // READ06-003 AC-3: an ALLOW-LIST, never an enumerated exclude. Playwright's
  // default pattern also matches `.test.mjs`, and the lane's bun:test files
  // fail ESM resolution during COLLECTION — which used to collapse the whole
  // bare directory-wide run to `Total: 0 tests in 0 files`. Matching only
  // .spec.ts keeps every current and future bun-test file in the lane
  // excluded by construction (EDGE-006 and EDGE-007 add more on purpose).
  testMatch: "**/*.spec.ts",

  // FIX-READ06-003-3: the origin-outage lane (e2e/sprint-04/
  // origin-outage.spec.ts) is fail-closed — a 502 no-store can only be
  // observed against a STOPPED origin, which the managed harness never
  // provides mid-suite. The file is excluded from every default collection
  // and is collected only for its own gated invocation against a stopped
  // origin:
  //   E2E_OUTAGE_GATED=1 pnpm --filter @holocron/web exec playwright test \
  //     e2e/sprint-04/origin-outage.spec.ts --project=chromium \
  //     --grep "origin outage"
  //
  // SHELL08-004: the sprint-08 unreachable lane (e2e/sprint-08/
  // device-unreachable-retry.spec.ts and empty-vs-unreachable.spec.ts)
  // extends the same per-lane gating under its own variable — those specs
  // SIGTERM and respawn the REAL external origin through the pidfile, which
  // only their own gated invocations provide:
  //   E2E_UNREACHABLE_GATED=1 pnpm --filter @holocron/web exec playwright test \
  //     packages/web/e2e/sprint-08/<spec>.ts --project=chromium --grep "<flow id>"
  //
  // LIB09-005: the sprint-09 search lane extends the same per-lane gating
  // under its own variable — its two flow specs run against the 200-doc
  // search corpus (E2E_SEED_MODE=search hold stack), which only their own
  // gated invocations provide:
  //   E2E_SEARCH_GATED=1 pnpm --filter @holocron/web exec playwright test \
  //     packages/web/e2e/sprint-09/<spec>.ts --project=chromium \
  //     --grep "<flow id>"
  //
  // LIB10-006: the sprint-10 gate lanes join the same block (same world
  // class as sprint 09 — the held facet world on holocron_test_s10_gate),
  // so a default collection excludes them and each lane's locked run_cmd
  // collects exactly its own flow test.
  //
  // DESIGN11-002: the sprint-11 reading-measure lane joins the same block —
  // its self-check measures the held public-pages world, which only its own
  // gated invocation provides:
  //   E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 \
  //     pnpm --filter @holocron/web exec playwright test \
  //     packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts \
  //     --project=chromium
  //
  // E2E12-001: the sprint-12 share lane joins the same block. Its specs
  // read the held default world and grant clipboard-read, which only the
  // gated chromium invocation provides:
  //   E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 \
  //     pnpm --filter @holocron/web exec playwright test \
  //     packages/web/e2e/sprint-12/share-lane.self-check.spec.ts \
  //     --project=chromium
  //
  // E2E13-001: the sprint-13 share-audit lane joins the same block. Its
  // specs read the held R5 search world (200/26/174), which only the
  // gated invocation provides. Webkit inherits the gate via the spread:
  //   E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 \
  //     pnpm --filter @holocron/web exec playwright test \
  //     packages/web/e2e/sprint-13/share-audit-world.self-check.spec.ts \
  //     --project=chromium
  //
  // Each lane's gate variable releases ONLY its own files; a default
  // collection (no variable) excludes all of them.
  testIgnore: gatedIgnore,

  // Flake policy: run once. A flaky flow is a broken flow — never retried,
  // in any lane, including CI.
  retries: 0,

  // Failure artifacts land in the gitignored .tmp tree so runs never dirty
  // the worktree, and are retained only for failed attempts.
  // FIX-SUITE-DB-HYGIENE: run-scoped artifacts live under the repo's
  // untracked .tmp/e2e-web/run-artifacts tree — never a tracked directory.
  outputDir: "../../.tmp/e2e-web/run-artifacts/playwright-results",

  use: {
    // The externally started built Worker. E2E_BASE_URL can repoint it (the
    // turnkey runner supplies its own target); nothing here ever starts one.
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "webkit",
      use: { ...devices["iPhone 14"], colorScheme: "light" },
      // DESIGN11-002 / E2E12-001: sprint-11 and sprint-12 never run in
      // webkit (clipboard permissions cannot be granted there and skips
      // are banned). Sprint-13 is not in that unconditional list — it
      // inherits gatedIgnore, so E2E_SHARE_AUDIT_GATED releases it here
      // too. A project-level testIgnore REPLACES the top-level one, so
      // the spread keeps every other lane's gate intact.
      // biome-ignore format: E2E12-001 asserts this one shared spread as a single literal
      testIgnore: [...gatedIgnore, "**/sprint-11/*.spec.ts", "**/sprint-12/*.spec.ts"],
    },
  ],
});
