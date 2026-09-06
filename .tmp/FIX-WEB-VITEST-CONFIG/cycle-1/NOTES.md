# FIX-WEB-VITEST-CONFIG — cycle 1 evidence

## RED (before the fix)

- `01-worker-test-startup-failure.txt` — `pnpm --filter @holocron/web exec vitest run
  worker/document-response.test.ts` dies at vitest startup (exit 1): vitest resolves
  `packages/web/vite.config.ts`, and `@cloudflare/vite-plugin` rejects vitest's injected
  worker-environment `resolve.external` before any test file is read. This is the
  pre-existing failure cited in the task (`Why`).
- `02-token-parity-command.txt` — the AC-1 command shape
  (`vitest run styles/__tests__/token-parity.test.ts`) dies with the identical startup error,
  also before any test file is read.

## GREEN (after adding packages/web/vitest.config.ts)

- `01-worker-test-pass.txt` — the committed worker suite now runs: 14/14 passed, node env.
- `02-full-discovery-pass.txt` — `vitest run` starts, discovers and runs the unit tests under
  packages/web (worker/document-response.test.ts), 14/14 passed.
- `04-build-worker-pass.txt` — `pnpm --filter @holocron/web build:worker` still succeeds
  (proves the vinext + @cloudflare/vite-plugin build path in vite.config.ts is untouched).
- `05-typecheck.txt`, `06-lint.txt`, `07-web-typecheck.txt` — `pnpm typecheck` (exit 0),
  `pnpm lint` (exit 0), and `packages/web` `tsgo --noEmit` (exit 0).

## AC-1 sequencing note

AC-1's exact command — `pnpm --filter @holocron/web exec vitest run
styles/__tests__/token-parity.test.ts` — cannot exit 0 on this trunk because
`packages/web/styles/__tests__/token-parity.test.ts` does not exist yet: it is the WRITE-ALLOWED
deliverable of the DOWNSTREAM task READ02-011, which this task `Blocks`. This task's scope is
`packages/web/vitest.config.ts` ONLY (the test file is WRITE-PROHIBITED here).

The fix is forward-compatible: `test.include` already covers `styles/__tests__/**/*.test.ts`,
so the moment READ02-011 lands its test file, the exact AC-1 command will exit 0. The
post-fix behaviour of the AC-1 command was verified as no longer crashing at startup (vitest
starts and reports "No test files found" rather than the plugin crash), which is the behavioural
proof the config is being picked up in place of vite.config.ts.
