#!/usr/bin/env node

import { runSprint14Check } from "./lib/e2e-web/sc-sprint14-check.mjs";

let exitCode = 2;
try {
  exitCode = await runSprint14Check(process.argv.slice(2), process.env);
} catch (error) {
  process.stderr.write(`sc-sprint14-check: ${error.message}\n`);
}
process.exit(exitCode);

