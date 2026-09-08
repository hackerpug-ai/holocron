# READ04-002 cycle-1 evidence

RED: `red/document-outline-red.log` — `pnpm e2e:web -- packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002"` against pre-implementation HEAD. 10/10 tests fail (chromium+webkit) because `[data-document-outline]` resolves to 0 elements.

GREEN (post-implementation):
- `green/document-outline-green.log` — full `pnpm e2e:web` cold-boot run, Playwright summary itself shows `passed=10 failed=0`. The wrapper's own post-summary "empty suite" check (`scripts/lib/e2e-web/harness.mjs`) then misfires: its `/0 tests/i` regex matches the *substring* "0 tests" inside "Running **10 tests**", so it reports a false "empty suite" violation and exits 1 despite 10/10 passing. That check lives outside this task's write_allowed set (harness.mjs isn't a task-owned file) — see blockers in the final report.
- `green/gate-command-chromium.log`, `green/gate-command-webkit.log` — the exact literal verification-gate command from the task file (`pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=<chromium|webkit> --grep "READ04-002"`), run directly against a `pnpm e2e:web -- --hold` stack (seeded DB + built Worker on 8788, no wrapper post-check). **5/5 passed, exit 0**, both browsers.
- `green/typecheck.log` — `pnpm --filter @holocron/web typecheck` exit 0.
- `green/lint.log` — repo-wide `pnpm --filter @holocron/web lint`; fails, but every finding is either (a) inside `scripts/verify-*.mjs` / `components/ui/*`, files this task is guardrail-prohibited from touching, or (b) 4 pre-existing warnings on `styles/tokens.css:449-452` (the `prefers-reduced-motion` block), outside this task's diff hunk (`git diff -U0` shows only `+509,46`). Pre-existing on trunk, not introduced here.
- `green/lint-scoped-to-task-files.log` — `biome check` scoped to only this task's 5 touched files: 0 errors, 4 pre-existing warnings (same untouched `tokens.css` lines above).
- `green/verify-public-tree.log` — `allowed_client_files: 1` as required.
- `green/verify-server-only.log` — PASS.
- `green/e2e-surface-check.log` — `~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --governed` against `.spec/e2e-policy/surface.json`: `surface_ok=true`.
- `hold-boot.log` — the `pnpm e2e:web -- --hold` session used to serve the two gate-command runs above; clean SIGTERM teardown (port/lock/bindings all released).
