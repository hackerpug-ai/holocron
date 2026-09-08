import { defineConfig } from "vitest/config";

/**
 * FIX-WEB-VITEST-CONFIG — a minimal, plugin-free vitest config for
 * @holocron/web's unit tests.
 *
 * Why it exists: vitest run from `packages/web` otherwise resolves
 * `packages/web/vite.config.ts`, whose vinext + @cloudflare/vite-plugin
 * combination rejects vitest's injected worker-environment `resolve.external`
 * and dies at startup before reading any test file. Vitest prefers
 * `vitest.config.ts` over `vite.config.ts` when both exist, so adding this
 * file routes unit tests into a plain node environment without touching the
 * Worker build config that `build:worker` depends on.
 *
 * `vite.config.ts` MUST NOT change: it is the worker build config and the
 * Cloudflare plugin is load-bearing for `build:worker`.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: [
      "styles/__tests__/**/*.test.ts",
      "worker/**/*.test.ts",
      "lib/**/*.test.ts",
    ],
  },
});
