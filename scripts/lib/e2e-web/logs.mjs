/**
 * WEB-009 service log management for the e2e-web harness.
 *
 * The harness owns the run's service logs — one per real service it starts
 * (the Hono origin, the built vinext Worker, the Worker→origin wire capture)
 * plus the two observation channels the suites read (the wire capture's JSONL
 * and the platform's origin request log) and the real seed transcript. Every
 * readiness probe, boot attempt, and child-process byte lands in these files,
 * so a failed run always carries a real diagnostic transcript at a named
 * path. Logs are retained after every terminal path (success, failure,
 * SIGINT, SIGTERM).
 */

import fs from "node:fs";
import path from "node:path";

export const LOG_DIR_NAME = path.join(".tmp", "e2e-web", "logs");

export const LOG_FILES = {
  origin: "hono-origin.log",
  worker: "worker.log",
  seed: "seed.log",
  playwright: "playwright.log",
  wire: "origin-wire.log",
};

/** Observation channels (JSONL data, not human transcripts) — cleared with
 * the same run scope as the service logs. FIX-SUITE-DB-HYGIENE: these live
 * under the untracked .tmp/e2e-web/ tree and are exported to the suites via
 * E2E_ORIGIN_WIRE_LOG / E2E_ORIGIN_REQUEST_LOG. */
export const OBSERVATION_FILES = {
  originWireJsonl: "origin-wire.jsonl",
  originRequestLog: "origin-request-log.jsonl",
};

/** Absolute path of a service log for the repo root the harness runs in. */
export function logPath(repoRoot, key) {
  return path.join(repoRoot, LOG_DIR_NAME, LOG_FILES[key]);
}

/** Start a fresh run: clear previous service logs so counts stay honest. */
export function resetLogs(repoRoot) {
  const dir = path.join(repoRoot, LOG_DIR_NAME);
  fs.mkdirSync(dir, { recursive: true });
  for (const key of Object.keys({ ...LOG_FILES, ...OBSERVATION_FILES })) {
    const file = key in OBSERVATION_FILES
      ? observationPath(repoRoot, key)
      : logPath(repoRoot, key);
    try {
      fs.rmSync(file, { force: true });
    } catch {
      // Nothing to clear.
    }
  }
  return dir;
}

/** Absolute path of an observation channel file for the repo root. */
export function observationPath(repoRoot, key) {
  return path.join(repoRoot, LOG_DIR_NAME, OBSERVATION_FILES[key]);
}

/** Append harness-authored lines (probe transcripts, boot markers) to a log. */
export function appendLog(repoRoot, key, text) {
  const file = logPath(repoRoot, key);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, text.endsWith("\n") ? text : `${text}\n`);
}

/** Non-empty service logs currently on disk (absolute paths). */
export function nonEmptyServiceLogs(repoRoot) {
  const dir = path.join(repoRoot, LOG_DIR_NAME);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => Object.values(LOG_FILES).includes(name))
    .map((name) => path.join(dir, name))
    .filter((file) => {
      try {
        return fs.statSync(file).size > 0;
      } catch {
        return false;
      }
    });
}
