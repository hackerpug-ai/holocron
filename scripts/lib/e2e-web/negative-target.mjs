#!/usr/bin/env node
/**
 * WEB-009 — AC-2 negative control: a reachable plain static server is rejected.
 *
 * Starts a real `python3 -m http.server` on 127.0.0.1:9999, points the root
 * harness at it through E2E_BASE_URL, and asserts the fail-closed contract:
 *   - the harness exits non-zero in under 10 seconds,
 *   - its output contains "not a Next-on-Workers build",
 *   - exactly 0 specs ran (the harness reports "specs run: 0").
 * Then terminates the static server. Exits 0 only when every assertion held.
 *
 * This is the test that would fail if the target identity check were removed:
 * a harness without the check would proceed to seed and boot for a static
 * target instead of failing closed in under a second.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const STATIC_PORT = 9999;
const STATIC_URL = `http://127.0.0.1:${STATIC_PORT}`;
const HARNESS_PATH = path.join(REPO_ROOT, "scripts", "e2e-web.mjs");
const DEADLINE_MS = 10_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(condition, message) {
  if (!condition) {
    process.stderr.write(`e2e:target-negative FAILED — ${message}\n`);
    process.exit(1);
  }
}

// Serve an empty directory: the static server is reachable but carries nothing
// of the application — which is exactly the wrong-target fixture.
const serveRoot = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-web-static-"));
const staticServer = spawn("python3", ["-m", "http.server", String(STATIC_PORT), "--bind", "127.0.0.1"], {
  cwd: serveRoot,
  stdio: "ignore",
});

try {
  // Wait until the static server really answers.
  let reachable = false;
  for (let i = 0; i < 50 && !reachable; i += 1) {
    try {
      const response = await fetch(STATIC_URL, { signal: AbortSignal.timeout(1000) });
      reachable = response.status >= 200;
    } catch {
      await sleep(200);
    }
  }
  assert(reachable, `the python3 static server did not become reachable on ${STATIC_URL}`);

  const started = Date.now();
  const harness = spawn(process.execPath, [HARNESS_PATH], {
    cwd: REPO_ROOT,
    env: { ...process.env, E2E_BASE_URL: STATIC_URL },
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

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    harness.kill("SIGKILL");
  }, DEADLINE_MS);
  const exitCode = await new Promise((resolve) => harness.on("exit", (code) => resolve(code)));
  clearTimeout(timer);
  const elapsedMs = Date.now() - started;

  assert(!timedOut, `the harness was still running after ${DEADLINE_MS} ms (must fail closed in under 10s)`);
  assert(exitCode !== 0, `the harness exited ${exitCode} against a static target (must be non-zero)`);
  assert(
    elapsedMs < DEADLINE_MS,
    `the harness took ${elapsedMs} ms (must exit in less than ${DEADLINE_MS} ms)`,
  );
  assert(
    output.includes("not a Next-on-Workers build"),
    `the harness output does not contain "not a Next-on-Workers build". Output:\n${output}`,
  );
  assert(
    output.includes("specs run: 0"),
    `the harness output does not record "specs run: 0". Output:\n${output}`,
  );

  process.stdout.write(`e2e:target-negative PASSED\n`);
  process.stdout.write(`  static target ${STATIC_URL} (python3 http.server) rejected in ${elapsedMs} ms\n`);
  process.stdout.write(`  harness exit=${exitCode}; "not a Next-on-Workers build" present; specs run: 0\n`);
  process.exit(0);
} finally {
  if (staticServer.pid) {
    try {
      process.kill(-staticServer.pid, "SIGKILL");
    } catch {
      try {
        staticServer.kill("SIGKILL");
      } catch {
        // Already gone.
      }
    }
  }
  fs.rmSync(serveRoot, { recursive: true, force: true });
}
