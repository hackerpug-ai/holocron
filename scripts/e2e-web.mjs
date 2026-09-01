#!/usr/bin/env node
/**
 * WEB-009 — `pnpm e2e:web` entrypoint.
 *
 * Cold-boots the whole web stack above Postgres (real Hono origin, built
 * vinext Worker on the real wrangler-local workerd), seeds the real database
 * through the real repository entrypoint, proves the target identity, runs
 * both Playwright browser projects, and cleans only its own descendants on
 * every terminal path. The managed Worker boot carries run-scoped origin
 * bindings (a .dev.vars the harness writes into packages/web/ and removes on
 * every terminal path) and boots on the port resolved from E2E_BASE_URL.
 * See scripts/lib/e2e-web/harness.mjs for the full gate contract.
 */

import { runHarness } from "./lib/e2e-web/harness.mjs";

const exitCode = await runHarness(process.argv.slice(2), process.env);
process.exit(exitCode);
