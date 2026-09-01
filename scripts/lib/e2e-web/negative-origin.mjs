#!/usr/bin/env node
/**
 * WEB-009 — AC-3 negative control: a stopped Hono origin fails with a named
 * remedy before any spec runs.
 *
 * Fixture preparation mirrors the task contract: the vinext Worker target is
 * built (the dist bundle is present) and NOTHING listens on the configured
 * Hono origin port (127.0.0.1:4111). The root harness is then invoked in its
 * external-origin mode (E2E_ORIGIN_MODE=external — the origin is expected to
 * be an operator-started service; the harness verifies instead of booting).
 * The origin readiness preflight must fail closed with a diagnostic that:
 *   - names the service "Hono origin" and the URL http://127.0.0.1:4111,
 *   - includes a log path,
 *   - includes one exact start command remedy
 *     ("bun packages/platform/src/index.ts"),
 *   - records "specs run: 0" and exits non-zero,
 *   - is not a raw JavaScript stack trace (no "    at " frames are the
 *     primary diagnostic).
 * Exits 0 only when every assertion held. Nothing is seeded, booted, or
 * written outside the harness logs.
 */

import { spawn } from "node:child_process";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ORIGIN_URL = process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111";
const ORIGIN_PORT = Number.parseInt(new URL(ORIGIN_URL).port, 10);
const HARNESS_PATH = path.join(REPO_ROOT, "scripts", "e2e-web.mjs");
const ORIGIN_LOG = path.join(REPO_ROOT, ".tmp", "e2e-web", "logs", "hono-origin.log");
const START_REMEDY = "bun packages/platform/src/index.ts";

function assert(condition, message) {
  if (!condition) {
    process.stderr.write(`e2e:origin-negative FAILED — ${message}\n`);
    process.exit(1);
  }
}

function listenerPids(port) {
  try {
    const out = execFileSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"], {
      encoding: "utf8",
    });
    return out.split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

// ── Fixture: built Worker bundle, closed origin port ────────────────────────
assert(
  !process.env.E2E_BASE_URL || process.env.E2E_BASE_URL !== ORIGIN_URL,
  "E2E_BASE_URL must not point at the origin port for this negative control",
);
const originOccupants = listenerPids(ORIGIN_PORT);
assert(
  originOccupants.length === 0,
  `something is already listening on ${ORIGIN_PORT} (${originOccupants.join(" ")}); stop it first — the fixture requires a CLOSED origin port`,
);

const clientDir = path.join(REPO_ROOT, "packages", "web", "dist", "client");
if (!fs.existsSync(clientDir) || fs.readdirSync(clientDir).length === 0) {
  process.stdout.write("e2e:origin-negative: building the vinext Worker (fixture preparation)\n");
  const build = spawn("pnpm", ["--filter", "@holocron/web", "run", "build:worker"], {
    cwd: REPO_ROOT,
    stdio: "inherit",
  });
  const buildCode = await new Promise((resolve) => build.on("exit", (code) => resolve(code)));
  assert(buildCode === 0, "the vinext Worker build failed during fixture preparation");
}
assert(
  fs.existsSync(clientDir) && fs.readdirSync(clientDir).length > 0,
  "packages/web/dist/client is missing — the fixture requires a built Worker configuration",
);

// ── Invoke the real harness against the stopped origin ──────────────────────
const harness = spawn(process.execPath, [HARNESS_PATH], {
  cwd: REPO_ROOT,
  env: { ...process.env, E2E_ORIGIN_MODE: "external", E2E_ORIGIN_URL: ORIGIN_URL },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "";
harness.stdout.setEncoding("utf8");
harness.stderr.setEncoding("utf8");
harness.stdout.on("data", (chunk) => {
  output += chunk;
});
harness.stderr.on("data", (chunk) => {
  output += chunk;
});
const exitCode = await new Promise((resolve) => harness.on("exit", (code) => resolve(code)));

assert(exitCode !== 0, `the harness exited ${exitCode} with the origin stopped (must be non-zero)`);
assert(
  output.includes("Hono origin"),
  `the diagnostic does not name the service "Hono origin". Output:\n${output}`,
);
assert(
  output.includes(ORIGIN_URL),
  `the diagnostic does not include the origin URL ${ORIGIN_URL}. Output:\n${output}`,
);
assert(
  output.includes("log path"),
  `the diagnostic does not include a log path. Output:\n${output}`,
);
assert(
  output.includes(START_REMEDY),
  `the diagnostic does not include the exact start command remedy "${START_REMEDY}". Output:\n${output}`,
);
assert(
  output.includes("specs run: 0"),
  `the harness output does not record "specs run: 0". Output:\n${output}`,
);
const stackFrameLines = output.split("\n").filter((line) => /^\s+at .+/.test(line));
assert(
  stackFrameLines.length === 0,
  `the diagnostic carries raw JavaScript stack frames (${stackFrameLines.length} lines) — the failure must be a named diagnostic:\n${output}`,
);
assert(
  fs.existsSync(ORIGIN_LOG),
  `the named origin log path does not exist: ${ORIGIN_LOG}`,
);

process.stdout.write("e2e:origin-negative PASSED\n");
process.stdout.write(`  stopped origin ${ORIGIN_URL} rejected before specs (harness exit=${exitCode})\n`);
process.stdout.write(`  diagnostic names service, URL, log path (${ORIGIN_LOG}), and start remedy\n`);
process.stdout.write(`  specs run: 0; no JavaScript stack trace in the diagnostic\n`);
process.exit(0);
