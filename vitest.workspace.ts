/**
 * Vitest workspace — 3 first-class lane projects (F3 widening, imp-widen-integration-ci).
 *
 * Vitest 4.1.0 model: `test.projects` in vitest.config.ts references this array.
 * (`test.workspace` + auto-detected `vitest.workspace.ts` were REMOVED in vitest 4 —
 *  see https://vitest.dev/guide/projects.) Each project uses `extends: true` to
 *  inherit the root config's plugins / resolve.alias / globals / setupFiles, then
 *  overrides only include + exclude + name.
 *
 * Lanes:
 *   unit         — no infra. ~100 files / ~978 tests. Runs anywhere.
 *   integration  — PLATFORM_IT-gated. ~159 vitest files (122 tests/integration +
 *                  37 packages/platform/tests/integration, 8 bun:test excluded).
 *   live         — real Postgres + PLATFORM_IT. seed:e2e + zero-cache-boot.
 *
 * CI wiring (ci-integration.yml, AC-4 unchanged at the step level):
 *   pnpm test:integration  →  vitest run --project integration
 *        (CI sets PLATFORM_IT=1 + DATABASE_URL + FLEET_URL; full ~159-file collection)
 */
import type { TestProjectConfiguration } from 'vitest/config';

/**
 * Bun:test files in packages/platform/tests/integration — different test runner,
 * uncollectable by vitest (errors on import). Excluded from the integration lane;
 * a future `bun test` lane will own them (tracked as a follow-up).
 */
const BUN_TEST_FILES = [
  'packages/platform/tests/integration/db-migrate.test.ts',
  'packages/platform/tests/integration/jsonb-roundtrip.test.ts',
  'packages/platform/tests/integration/merges-collapsed.test.ts',
  'packages/platform/tests/integration/nonprod-namespace.test.ts',
  'packages/platform/tests/integration/prd-consistency.test.ts',
  'packages/platform/tests/integration/replication-ready.test.ts',
  'packages/platform/tests/integration/runner-status.test.ts',
  'packages/platform/tests/integration/status-check.test.ts',
];

const STANDARD_EXCLUDES = ['node_modules', 'dist', '.expo', '**/node_modules/**', '**/.git/**'];

export const projects: TestProjectConfiguration[] = [
  // ─────────────────────────────────────────────────────────────────────────
  // UNIT LANE — no infra dependencies. Runs in local dev + CI default + pre-commit.
  // AC-3: no --exclude hack needed; the include simply omits integration roots.
  // ─────────────────────────────────────────────────────────────────────────
  {
    extends: true,
    test: {
      name: 'unit',
      // The Ship Commander baseline admission runs this lane in a freshly
      // prepared governed clone (a clean linked worktree). Under that load and
      // cold caches the suite flakes: the same three tests fail with
      // `Error: STACK_TRACE_ERROR` (a vitest reporter artifact, no assertion
      // failure) and pass in isolation. Retry absorbs the flake without
      // hiding a real regression — a truly broken test fails every attempt.
      // The gate also refuses on a worker/serialization crash that per-test
      // retry cannot re-run, so the admission lane also runs its ~100 test
      // files sequentially in one fork: the observed failure mode is worker
      // thrash on a cold-cache machine, not a broken test.
      retry: 2,
      fileParallelism: false,
      include: [
        // repo-meta tests (workspace layout, CI trust boundary, maestro yaml structure)
        'tests/*.test.ts',
        // root harness zone — cross-package tests that no single package may own
        // (a platform assertion compared against a mobile constant, etc). Without
        // this the files are collected by NO lane and vanish silently.
        'tests/unit/**/*.{test,spec}.{js,ts,tsx}',
        // mobile suite (distributed from tests/ — root-cleanup follow-up)
        'packages/mobile/tests/**/*.{test,spec}.{js,ts,tsx}',
        // co-located mobile tests (pre-existing convention)
        'packages/mobile/hooks/**/*.{test,spec}.{js,ts}',
        'packages/mobile/components/**/*.{test,spec}.{js,ts,tsx}',
        // platform unit + cutover (distributed from tests/unit + tests/cutover)
        'packages/platform/tests/unit/**/*.{test,spec}.ts',
        'packages/platform/tests/cutover/**/*.{test,spec}.ts',
        // docs-reader (distributed from tests/unit)
        'packages/docs-reader/tests/**/*.{test,spec}.ts',
        // Sprint 06 — stack supervisor / secrets / launchd (D01-01+)
        'packages/platform/src/cli/__tests__/**/*.{test,spec}.ts',
        // Sprint 24 — verify:no-convex-client gate
        'packages/platform/src/cli/commands/__tests__/**/*.{test,spec}.ts',
        // Sprint 22 pipes-1 — pure-TS evidence-gate + shared quote-match / components
        'packages/platform/src/research/*.test.ts',
        // Wave 5 — pure decideStop (coverage_score invariance; UNIT_TEST_JUSTIFIED)
        'packages/platform/src/research/workflow/*.test.ts',
        // Pure enrich seam — never launder fleet ASSAY text into gate quote/sourceText
        'packages/platform/src/mission/enrich-evidence-fleet.test.ts',
        // Wave 2 web acquisition — pure origin/dates/normalize helpers (UNIT_TEST_JUSTIFIED)
        'packages/platform/src/web/**/*.test.ts',
        // Sprint 25 / F1 — chat pre-flight gate truth table (pure predicate, no infra)
        'packages/platform/src/http/chat-stream-gate.test.ts',
        // Assimilate crawl gates (real git + filesystem, no Postgres)
        'packages/platform/src/assimilate/**/*.test.ts',
        // FIX-VARY-MASKING — pure document-response transforms of the web
        // Worker entry (UNIT_TEST_JUSTIFIED in the suite header; the /d/
        // surface's primary verification is the integration-tier
        // verify-public-cache.mjs against real workerd + real origin).
        'packages/web/worker/**/*.test.ts',
      ],
      exclude: [
        // integration lane owns this
        'packages/platform/tests/integration/**',
        // live lane owns these (real Postgres + PLATFORM_IT)
        'packages/platform/src/cli/__tests__/seed-e2e.test.ts',
        'packages/platform/src/cli/__tests__/zero-cache-boot.test.ts',
        ...STANDARD_EXCLUDES,
      ],
    },
  },

  // ─────────────────────────────────────────────────────────────────────────
  // INTEGRATION LANE — PLATFORM_IT-gated. CI runs with full infra.
  //
  // ENV CONTRACT (AC-5):
  //   PLATFORM_IT=1 + DATABASE_URL (holocron_nonprod) + FLEET_URL  → full execution.
  //   ~60 files self-skip via `it.skip` when PLATFORM_IT unset (local collect-and-skip).
  //   Fail-closed files (fail-closed-harness, fail-closed-lane) THROW in beforeAll
  //   when PLATFORM_IT is unset — refusing silent skip-to-green.
  //   ~100 non-self-skip files execute against real Postgres/fleet when PLATFORM_IT=1.
  //
  // ci-integration.yml sets all three env vars before `pnpm test:integration`.
  // ─────────────────────────────────────────────────────────────────────────
  {
    extends: true,
    test: {
      name: 'integration',
      // Real provider/process boundaries routinely exceed Vitest's 5s unit-test default.
      // Individual subprocesses retain their own fail-closed timeout caps.
      testTimeout: 180_000,
      include: [
        // merged root tests/integration + platform suite (distributed from tests/)
        'packages/platform/tests/integration/**/*.{test,spec}.{js,ts,tsx}',
        // root harness zone — cross-package integration tests (platform behaviour
        // asserted against mobile source). They live outside packages/ precisely
        // because fallow forbids platform-tests -> mobile.
        'tests/integration/**/*.{test,spec}.{js,ts,tsx}',
      ],
      exclude: [...BUN_TEST_FILES, ...STANDARD_EXCLUDES],
    },
  },

  // ─────────────────────────────────────────────────────────────────────────
  // LIVE LANE — real Postgres + PLATFORM_IT (CLI subprocess + DB row assertions).
  //
  // ENV CONTRACT (AC-5):
  //   PLATFORM_IT=1 + DATABASE_URL (holocron_nonprod) required.
  //   Files self-skip via `itLive = PLATFORM_IT ? it : it.skip` without infra.
  //   CI (ci-integration.yml Sprint-24 seed:e2e step) runs this lane with PLATFORM_IT=1.
  // ─────────────────────────────────────────────────────────────────────────
  {
    extends: true,
    test: {
      name: 'live',
      include: [
        'packages/platform/src/cli/__tests__/seed-e2e.test.ts',
        'packages/platform/src/cli/__tests__/zero-cache-boot.test.ts',
      ],
      exclude: STANDARD_EXCLUDES,
    },
  },
];
