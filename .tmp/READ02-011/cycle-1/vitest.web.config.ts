import { defineConfig } from "vitest/config";

/**
 * READ02-011 evidence-only config. NOT repo source; lives under .tmp and is
 * committed only as evidence via `git add -f .tmp/READ02-011`.
 *
 * Why it exists: packages/web has no vitest config of its own. Vitest started
 * from packages/web resolves packages/web/vite.config.ts, whose vinext +
 * @cloudflare/vite-plugin combination is incompatible with vitest's injected
 * worker-environment `resolve.external` — vitest dies at startup before any
 * test file is read (see cycle-1/red/02 for the pre-existing proof against the
 * committed worker test). This config lets the mandated suite run for real
 * from the packages/web context without touching any WRITE-PROHIBITED file.
 */
export default defineConfig({
  root: new URL("../../../packages/web", import.meta.url).pathname,
  test: {
    environment: "node",
    include: ["styles/__tests__/**/*.test.ts"],
  },
});
