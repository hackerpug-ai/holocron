import { defineConfig } from 'vitest/config';

// FUL-INFRA-012 — dedicated Sprint 04 Vitest lane.
//
// Deliberately NOT `extends: true` off the root vitest.config.ts / workspace
// projects: this is a standalone `defineConfig`, invoked directly via
// `--config tests/harness/fulcrum-vitest.config.ts`. It carries no `plugins`
// (no `vitest-native` `reactNative()`), no `resolve.alias`, and no
// `setupFiles` — so `tests/setup/react-native.ts` never loads for this lane.
// Real CLI subprocess calls, real Postgres lifecycle and real managed-router
// restarts routinely exceed Vitest's 5s default; the lane sets a generous
// timeout instead of touching the root config's projects.
export default defineConfig({
  test: {
    name: 'fulcrum-sprint04',
    globals: true,
    include: ['tests/sprint-04/*.test.ts'],
    exclude: ['node_modules', 'dist', '.expo'],
    testTimeout: 300_000,
    hookTimeout: 120_000,
  },
});
