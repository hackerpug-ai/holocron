/**
 * WEB-009 — the root e2e-web cold-boot harness (core).
 *
 * One repository-root command, `pnpm e2e:web`, cold-boots the whole web stack
 * above Postgres, proves the target identity, executes the full real-browser
 * suite, and cleans only the descendants it started:
 *
 *   1. early target gate   — if anything already serves the requested base URL
 *                            and it is not a wrangler-local workerd, the run
 *                            fails closed: "not a Next-on-Workers build",
 *                            zero specs, in under a second.
 *   2. origin preflight    — boot mode (default) spawns the real Hono origin
 *                            and waits for /health with db.ready === true;
 *                            external mode (E2E_ORIGIN_MODE=external) requires
 *                            an operator-started origin. Either way a failure
 *                            names the service, URL, log path, and the exact
 *                            start command remedy.
 *   3. seed                — runs the real repository seed entrypoint
 *                            (`holo seed:e2e --reset --json`) against the real
 *                            Postgres selected by DATABASE_URL and fails closed
 *                            unless the report contains documents=19 and
 *                            document_assets=6.
 *   4. build + worker      — builds the vinext Worker (vinext build), applies
 *                            the committed auth migration to the real local
 *                            D1, and serves it with the real wrangler-local
 *                            workerd; never next-dev or next-start. The Worker is booted on
 *                            the port resolved from E2E_BASE_URL (passed to
 *                            dev:worker as PORT/HOLO_WORKER_PORT), and a
 *                            run-scoped .dev.vars (ORIGIN_BASE_URL + local
 *                            CF Access placeholder tuple + the BETTER_AUTH_*
 *                            operator-identity bindings + the run-scoped
 *                            HOLO_KEY_WEB web key, 0600) is written
 *                            so the built Worker carries real origin
 *                            bindings from boot (FIX-E2E-HARNESS-BOOT);
 *                            provisioning is removed on every terminal path
 *                            and only when still byte-identical. After the
 *                            Worker boot gate the operator credential is
 *                            bootstrapped through BetterAuth's REAL sign-up
 *                            endpoint against the persisted local D1
 *                            (SHELL07-005) — idempotently, so every run
 *                            starts with exactly one real credential.
 *   5. late target gate    — re-proves the serving process identity before any
 *                            spec runs.
 *   6. playwright          — runs both browser projects (chromium + webkit)
 *                            against the proven target, then enforces
 *                            failed=0, skipped=0, passed>0 on the summary.
 *   7. cleanup             — on success, failure, SIGINT, and SIGTERM the
 *                            harness signals only its own process groups and
 *                            retains the service logs.
 *
 * FIX-SUITE-DB-HYGIENE — shared-database hygiene for the whole run:
 *   - EXCLUSIVE NONPROD LOCK. The harness holds a session-scoped Postgres
 *     advisory lock (scripts/lib/e2e-web/db-lock.mjs) on DATABASE_URL from
 *     after the early gate until every terminal path, so a second concurrent
 *     harness run against the same shared nonprod database fails closed with
 *     the holder named instead of racing the seed and the suites (the
 *     DES-002-R2 vs DES-004 live collision). Session-scoped = crash-safe: a
 *     killed run releases the lock when its session dies.
 *   - WORKER→ORIGIN WIRE CAPTURE. The Worker's .dev.vars ORIGIN_BASE_URL now
 *     points at a harness-owned byte-for-byte TCP pass-through
 *     (e2e/fixtures/origin-wire-capture.mjs) inserted in front of the real
 *     origin, and the origin's own HOLO_ORIGIN_REQUEST_LOG channel is
 *     enabled. Both observation channels are exported to the Playwright env
 *     (E2E_ORIGIN_WIRE_URL / E2E_ORIGIN_WIRE_LOG / E2E_ORIGIN_REQUEST_LOG),
 *     which is the FIX-ASSET-ID-GUARD harness contract the hostile-id spec
 *     requires (it fails closed with a named remedy when they are absent —
 *     it never fabricates a zero).
 *   - The capture rides the same cleanup: it is an owned descendant, its
 *     port is checked in the cleanup verification, and its JSONL + the
 *     origin request log are retained under .tmp/e2e-web/logs/.
 *
 * The harness is fail-closed by construction: every gate below runs against a
 * real service and every diagnostic names the real artifact that explains it.
 * There is no mode in which a missing service, an absent seed fixture, or a
 * substitute target reports success.
 *
 * Fail-closed posture is preserved: a Worker booted WITHOUT bindings still
 * answers the existing outage surfaces (502 "temporarily unavailable" assets
 * route / asleep error boundary), and the identity gates still refuse any
 * non-workerd/wrangler server. See scripts/lib/e2e-web/selftest.mjs.
 *
 * Modes:
 *   E2E_BASE_URL      target base URL (default http://127.0.0.1:8788); its port
 *                     is the port the built Worker is booted on
 *   E2E_ORIGIN_URL    Hono origin base URL (default http://127.0.0.1:4111).
 *                     In boot mode, if that port is already occupied the
 *                     harness relocates onto a free private port instead of
 *                     failing (so `pnpm e2e:web` still works next to
 *                     `holo service:up`).
 *   E2E_ORIGIN_MODE   "boot" (default: harness starts the origin) | "external"
 *                     (operator already started it; harness verifies only)
 *   E2E_WIRE_PORT     Worker→origin wire-capture TCP port (default:
 *                     the origin port + 1, private loopback)
 *   E2E_SEED_MODE     "full" (default: the 19-document sprint fixture) |
 *                     "empty" (SHELL08-003: seeds with PLAT08-001's
 *                     --no-documents so both seed gates — the boot gate and
 *                     the post-journey restore — expect and produce
 *                     documents=0/document_assets=0) |
 *                     "search" (LIB09-005: seeds with LIB09-002's
 *                     --search-corpus so both seed gates expect and produce
 *                     documents=200/document_assets=6 — the sprint-09 gate
 *                     lane's run-world). Any other value exits 2 before any
 *                     database work.
 *   DATABASE_URL      real Postgres for the seed and the origin (required;
 *                     also the target of the run's exclusive nonprod lock;
 *                     the DATABASE NAME must be holocron_nonprod — the
 *                     origin's article routes refuse any other name — on a
 *                     private host/port for isolation, or set
 *                     HOLO_DANGEROUS_ALLOW_PROD_DB=1 to allow other names)
 *   --hold            boot the stack and hold: stdin close ends cleanly (exit
 *                     0); SIGINT/SIGTERM clean up and exit 130/143. Used to
 *                     exercise the process lifecycle and for manual browsing.
 *   --no-playwright   (SHELL08-003) run Gates 1–7b (seed, build, Gate 6b
 *                     operator bootstrap included), then hold the ready
 *                     stack instead of running the browser passes — the
 *                     flow-driver world boots a held stack with zero
 *                     Playwright involvement. Implies hold semantics.
 *   --no-seed         skip the seeding step (the database must already carry
 *                     the sprint fixture). Used with --hold.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { NOT_A_WORKER_BUILD, assertWorkerTarget } from "../../../packages/web/scripts/assert-worker-target.mjs";
import {
  acquireExclusiveDbLock,
  describeLockHolders,
  E2E_WEB_DB_LOCK_KEY,
} from "./db-lock.mjs";
import { appendLog, logPath, observationPath, resetLogs } from "./logs.mjs";
import {
  listenerPids,
  procInfo,
  pidAlive,
  shutdownServices,
  spawnService,
} from "./procs.mjs";
import {
  DEV_VARS_FILE_NAME,
  LOCAL_CF_ACCESS_CLIENT_ID,
  LOCAL_CF_ACCESS_CLIENT_SECRET,
  PUBLIC_DOCS_ORIGIN_BINDING,
  isHarnessProvisioningShape,
  provisionWorkerDevVars,
  provisioningBody,
  resolveE2eWebKey,
} from "./devvars.mjs";
import { probeOriginHealth, waitForOrigin, waitForWorker } from "./readiness.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ORIGIN_START_COMMAND = "bun packages/platform/src/index.ts";
const WORKER_BUILD_COMMAND = "pnpm --filter @holocron/web run build:worker";
const WORKER_SERVE_COMMAND = "pnpm --filter @holocron/web run dev:worker";
const WIRE_CAPTURE_COMMAND =
  "node packages/web/e2e/fixtures/origin-wire-capture.mjs";
const PLAYWRIGHT_COMMAND =
  "pnpm --filter @holocron/web exec playwright test --project=chromium --project=webkit";
const AUTH_BOOTSTRAP_COMMAND = "node packages/web/scripts/auth-bootstrap.mjs";
const AUTH_MIGRATION_COMMAND = "pnpm exec wrangler d1 migrations apply DB --local";

/**
 * SHELL07-005: the local e2e operator credential. Run-scoped local-dev only —
 * the exact HOLO_KEY_MCP precedent ("e2e-revoke-mcp-key" above): the
 * production credential lives in the operator's password manager and its NAME
 * alone is indexed in AGENTS.md. The credential exists in D1 only through the
 * real sign-up endpoint (packages/web/scripts/auth-bootstrap.mjs), never a
 * hand-inserted row. Exported to the Playwright pass as E2E_OPERATOR_EMAIL /
 * E2E_OPERATOR_PASSWORD for the browser sign-in lane (SHELL07-007).
 */
export const E2E_OPERATOR_EMAIL = "operator@holocron.local";
export const E2E_OPERATOR_PASSWORD = "holocron-e2e-operator";
export const E2E_MCP_KEY_DEFAULT = "e2e-revoke-mcp-key";

/**
 * FIX-E2E-MUTEX (REGATE R2): the suites' cross-project blob-mutex lock
 * directory (e2e/fixtures/canonical-reader-fixture.ts withBlobMutex). The
 * lock is FILESYSTEM state, and a hard-SIGKILLed holder cannot run its own
 * `finally` cleanup — REGATE measured a leaked lock poisoning EVERY mutex-
 * gated test of the next run (2/44 passed). The mutex lock dir lives under
 * the harness-owned `.tmp/e2e-web/` tree, so the harness owns its lifecycle:
 * an unconditional sweep at run start (safe while this run holds the
 * exclusive nonprod DB advisory lock — no sanctioned concurrent holder can
 * exist) and a removal on EVERY terminal path, including the synchronous
 * exit backstop for abrupt process.exit paths.
 */
const BLOB_MUTEX_LOCKS_DIR = path.join(".tmp", "e2e-web", "locks");

function blobMutexLocksPath(repoRoot) {
  return path.join(repoRoot, BLOB_MUTEX_LOCKS_DIR);
}

/** Remove the suites' blob-mutex lock state. Returns a human verdict line. */
function sweepBlobMutexLocks(repoRoot, label) {
  const dir = blobMutexLocksPath(repoRoot);
  if (!fs.existsSync(dir)) {
    return `e2e-web: ${label} — no blob-mutex lock state present (${dir})`;
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return `e2e-web: ${label} — removed blob-mutex lock state (${dir})`;
}

// PLAT-012: the corpus is 19 documents — the 17 category-cycled rows + the
// long-form (doc 18) and revocable (doc 19, share-e2e-revoked) fixtures.
// PLAT-014: document 7 (share-e2e-legacy) joins the SAME three committed PNG
// file_objects document 12 attaches, so document_assets moves 3 → 6 while
// file_objects stays 3 and no document row is added.
const EXPECTED_SEED = { documents: 19, document_assets: 6 };

// SHELL08-003: the empty-archive run-world (E2E_SEED_MODE=empty). The 0/0 is
// never fabricated harness-side — it is the real seed CLI's own report under
// PLAT08-001's --no-documents, and the same expectation is derived ONCE (in
// parseOptions) for BOTH seed gates so they can never disagree.
const EMPTY_SEED = { documents: 0, document_assets: 0 };

// LIB09-005: the search-corpus run-world (E2E_SEED_MODE=search) for the
// sprint-09 gate lane. LIB09-002's --search-corpus grows the same reset to
// 200 documents (19 standing + 181 authored) with document_assets still 6;
// the expectation, like the other two worlds, is derived ONCE (in
// parseOptions) for BOTH seed gates so they can never disagree.
const SEARCH_SEED = { documents: 200, document_assets: 6 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function print(line) {
  process.stdout.write(`${line}\n`);
}

function printError(line) {
  process.stderr.write(`${line}\n`);
}

/**
 * FIX-HARNESS-001: Gate 9's empty-suite detector. `0 tests` must be anchored
 * — Playwright's normal progress line ("Running 10 tests", "Running 20
 * tests", ...) contains the substring "0 tests" and must NOT be mistaken for
 * a genuinely empty run. The lookbehind rejects any `0` immediately preceded
 * by another digit, so "10 tests"/"20 tests" never match while a real
 * "0 tests" (preceded by whitespace or the string start) still does.
 */
export function isEmptySuiteTail(tail) {
  return /No tests found/i.test(tail) || /(?<!\d)0 tests\b/i.test(tail);
}

/** Options parsed from argv + environment. */
function parseOptions(argv, env) {
  // Harness flags (`--hold`, `--no-seed`) are recognized anywhere, including
  // after a pnpm `--` passthrough. Remaining tokens after `--` go to Playwright
  // (`--grep`, etc.).
  const harnessFlags = new Set(["--hold", "--no-seed", "--no-playwright"]);
  const harnessArgv = [];
  const playwrightExtra = [];
  let afterDash = false;
  for (const arg of argv) {
    if (arg === "--" && !afterDash) {
      afterDash = true;
      continue;
    }
    if (harnessFlags.has(arg)) harnessArgv.push(arg);
    else if (afterDash) playwrightExtra.push(arg);
    else harnessArgv.push(arg);
  }
  const options = {
    repoRoot: REPO_ROOT,
    hold: harnessArgv.includes("--hold"),
    seed: !harnessArgv.includes("--no-seed"),
    playwright: !harnessArgv.includes("--no-playwright"),
    playwrightExtra,
    baseUrl: env.E2E_BASE_URL ?? "http://127.0.0.1:8788",
    originUrl: env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111",
    originMode: env.E2E_ORIGIN_MODE ?? "boot",
  };
  options.workerPort = Number.parseInt(new URL(options.baseUrl).port, 10);
  if (!Number.isInteger(options.workerPort) || options.workerPort <= 0) {
    printError(`e2e-web: invalid E2E_BASE_URL "${options.baseUrl}" — the URL must carry an explicit TCP port`);
    process.exit(2);
  }
  if (options.originMode !== "boot" && options.originMode !== "external") {
    printError(`e2e-web: invalid E2E_ORIGIN_MODE "${options.originMode}" (boot | external)`);
    process.exit(2);
  }
  // SHELL08-003: the run's seed world, resolved ONCE — both seed gates (the
  // boot gate and the post-journey restore) consume these derived values so
  // their command shape and expected report can never disagree. Empty mode
  // threads PLAT08-001's --no-documents through the real seed CLI; full mode
  // is byte-identical to the pre-SHELL08-003 harness. An unknown mode fails
  // fast here, before any database work.
  options.seedMode = env.E2E_SEED_MODE ?? "full";
  if (
    options.seedMode !== "full" &&
    options.seedMode !== "empty" &&
    options.seedMode !== "search"
  ) {
    printError(`e2e-web: invalid E2E_SEED_MODE "${options.seedMode}" (full | empty | search)`);
    process.exit(2);
  }
  options.seedNoDocuments = options.seedMode === "empty";
  options.expectedSeed = options.seedNoDocuments
    ? EMPTY_SEED
    : options.seedMode === "search"
      ? SEARCH_SEED
      : EXPECTED_SEED;
  options.seedArgs = ["packages/platform/src/cli/holo.ts", "seed:e2e", "--reset"];
  if (options.seedNoDocuments) options.seedArgs.push("--no-documents");
  if (options.seedMode === "search") options.seedArgs.push("--search-corpus");
  options.seedArgs.push("--json");
  options.seedCommandDisplay = `bun ${options.seedArgs.join(" ")}`;
  options.seedEntrypointDisplay = `holo ${options.seedArgs.slice(1).join(" ")}`;
  // FIX-SUITE-DB-HYGIENE: the Worker→origin wire capture rides a private
  // loopback port just past the origin port unless pinned explicitly.
  const originPort = Number.parseInt(new URL(options.originUrl).port, 10);
  options.wirePort = Number.parseInt(env.E2E_WIRE_PORT ?? "", 10);
  options.wirePortExplicit =
    Number.isInteger(options.wirePort) && options.wirePort > 0;
  if (!options.wirePortExplicit) {
    options.wirePort = originPort + 1;
  }
  options.wireUrl = `http://127.0.0.1:${options.wirePort}`;
  return options;
}

/** Bind an ephemeral loopback port and return it after the socket is closed. */
function allocateFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

/**
 * Boot mode owns the origin. If the requested origin (or wire-capture) port
 * is already taken by a foreign process — typically the operator's
 * `holo service:up` on :4111 — relocate this run onto a free private port
 * instead of failing the whole harness. External mode still requires the
 * named URL to be healthy.
 */
async function relocateOccupiedBootPorts(options, printLine) {
  if (options.originMode !== "boot") return options;
  const originPort = Number.parseInt(new URL(options.originUrl).port, 10);
  const originOccupants = listenerPids(originPort);
  if (originOccupants.length > 0) {
    const occupants = originOccupants
      .map((pid) => procInfo(pid)?.command ?? `pid ${pid}`)
      .join(" | ");
    const free = await allocateFreePort();
    const previous = options.originUrl;
    options.originUrl = `http://127.0.0.1:${free}`;
    printLine(
      `e2e-web: origin ${previous} is occupied (${occupants}); this run boots its own origin at ${options.originUrl}`,
    );
    if (!options.wirePortExplicit) {
      options.wirePort = free + 1;
    }
  }
  if (listenerPids(options.wirePort).length > 0) {
    const previousWire = options.wirePort;
    options.wirePort = await allocateFreePort();
    printLine(
      `e2e-web: wire-capture port ${previousWire} is occupied; this run uses ${options.wirePort}`,
    );
  }
  options.wireUrl = `http://127.0.0.1:${options.wirePort}`;
  return options;
}

/** Structured, stack-free failure report; always names real artifacts. */
function failAndExit(code, title, lines, { specsRun = 0 } = {}) {
  printError(`e2e-web: FAILED — ${title}`);
  for (const line of lines) printError(`  ${line}`);
  if (specsRun === 0) {
    printError("specs run: 0 (playwright not invoked)");
  }
  process.exit(code);
}
/**
 * Spawn a child whose stdout/stderr both stream into the named service log and
 * (optionally) into this process's stdout. Returns {child, stdout} via the
 * collect callback when the caller needs the output.
 */
function spawnCaptured({ command, args, cwd, env, logFile, onStdoutLine }) {
  const child = spawn(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  const chunks = [];
  const forward = (stream, isError) => {
    stream.setEncoding("utf8");
    let buffer = "";
    stream.on("data", (chunk) => {
      fs.appendFileSync(logFile, chunk);
      if (onStdoutLine && !isError) {
        buffer += chunk;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) onStdoutLine(line);
      }
      if (!isError) chunks.push(chunk);
    });
  };
  forward(child.stdout, false);
  forward(child.stderr, true);
  return { child, collected: () => chunks.join("") };
}

/** Wait for an async step with a deadline; on timeout report the last detail. */
async function withDeadline(label, deadlineMs, tick) {
  const deadline = Date.now() + deadlineMs;
  let last;
  for (;;) {
    last = await tick();
    if (last.done) return last;
    if (Date.now() > deadline) {
      return { done: false, timedOut: true, detail: last.detail };
    }
    await sleep(1000);
  }
}

/**
 * The full harness. Resolves with the process exit code; never throws past the
 * first gate (every gate reports through failAndExit).
 */
export async function runHarness(argv = process.argv.slice(2), env = process.env) {
  const options = parseOptions(argv, env);
  const logsDir = resetLogs(options.repoRoot);
  const services = [];

  const originLog = logPath(options.repoRoot, "origin");
  const workerLog = logPath(options.repoRoot, "worker");

  // Run-scoped .dev.vars provisioning (set after the early gate, removed on
  // every terminal path below — including abrupt process.exit, via the
  // synchronous exit backstop).
  let devVars = null;
  // EDGE-005: the managed harness boots the built Worker with the canonical
  // public origin BOUND, so the /d/* head is proven against real workerd
  // BEFORE any production variable depends on it (EDGE-007's flip becomes a
  // repeat, not a first attempt). Routing configuration, not a secret — the
  // CF Access pair stays in devvars.mjs's placeholder tuple (env.server.ts's
  // contract: no Access credential is ever a plain var).
  //
  // The line is appended to the module-provisioned .dev.vars after
  // provisioning and stripped again before the module's content-gated
  // removal, so every devvars.mjs contract keeps holding unchanged:
  // operator files are still refused, stale harness-shaped files are still
  // adopted, and removal still deletes only byte-identical provisioning.
  // EDGE-005: the canonical public docs origin line, appended AFTER the
  // module's provisioning (which has carried the BETTER_AUTH_* block and the
  // HOLO_KEY_WEB line itself since SHELL07-005/009) and stripped again before
  // the module's content-gated removal.
  const PUBLIC_DOCS_ORIGIN_LINE = `PUBLIC_DOCS_ORIGIN=${PUBLIC_DOCS_ORIGIN_BINDING}\n`;
  /**
   * Strip the harness-APPENDED .dev.vars line (EDGE-005's PUBLIC_DOCS_ORIGIN
   * — the only line still appended after the module's provisioning), but only
   * when what remains is a known harness provisioning shape
   * (isHarnessProvisioningShape adopts every generation this lineage has
   * written). An operator file carrying conflicting values never matches
   * these bytes, is never stripped, and is refused fail-closed by the module
   * — the devvars.mjs refuse-closed contract.
   */
  const stripHarnessAppendedLines = (devVarsPath) => {
    try {
      const content = fs.readFileSync(devVarsPath, "utf8");
      if (!content.endsWith(PUBLIC_DOCS_ORIGIN_LINE)) return;
      const stripped = content.slice(0, content.length - PUBLIC_DOCS_ORIGIN_LINE.length);
      if (isHarnessProvisioningShape(stripped)) {
        fs.writeFileSync(devVarsPath, stripped, { mode: 0o600 });
      }
    } catch {
      // The module's content-gated removal still runs and reports loudly.
    }
  };
  const removeDevVars = () => {
    if (!devVars) return true;
    stripHarnessAppendedLines(devVars.path);
    const removed = devVars.remove();
    devVars = null;
    return removed;
  };

  // FIX-SUITE-DB-HYGIENE: the run's exclusive nonprod-database lock, held
  // from Gate 1b to every terminal path. Session-scoped advisory lock: a
  // killed harness releases it when its psql session dies (crash-safe).
  let dbLock = null;
  // FIX-E2E-MUTEX: flipped only after the exclusive nonprod DB advisory lock
  // is acquired — the terminal-path blob-mutex sweep is gated on it, so an
  // early-gate failure (which never held the cross-run serialization lock)
  // can never remove lock state a live concurrent run legitimately holds.
  let blobMutexSweepAllowed = false;
  const releaseDbLock = () => {
    if (!dbLock) return;
    try {
      dbLock.release();
    } catch {
      // The session is already gone; the server released the lock.
    }
    dbLock = null;
  };

  const stopAll = async (exitCode, reason) => {    if (services.length > 0) {
      const verdicts = await shutdownServices(services);
      for (const verdict of verdicts) {
        print(
          `e2e-web: stopped ${verdict.name} (pid ${verdict.pid})${
            verdict.stopped ? "" : " [STILL RUNNING]"
          }${verdict.forced ? " after SIGKILL" : ""}`,
        );
      }
      const anyAlive = verdicts.some((verdict) => !verdict.stopped);
      const unboundPortFree = options.unboundUrl
        ? listenerPids(new URL(options.unboundUrl).port).length === 0
        : true;
      const portsFreed =
        listenerPids(new URL(options.originUrl).port).length === 0 &&
        listenerPids(options.wirePort).length === 0 &&
        listenerPids(new URL(options.baseUrl).port).length === 0 &&
        unboundPortFree;
      print(
        `e2e-web: cleanup ${!anyAlive && portsFreed ? "verified" : "INCOMPLETE"} (owned descendants=${
          verdicts.filter((verdict) => verdict.stopped).length
        }/${verdicts.length}; origin port free=${listenerPids(new URL(options.originUrl).port).length === 0}; wire port free=${
          listenerPids(options.wirePort).length === 0
        }; worker port free=${listenerPids(new URL(options.baseUrl).port).length === 0}; unbound worker port free=${unboundPortFree}; service logs retained at ${logsDir})`,
      );
    }
    if (devVars) {
      const devVarsPath = devVars.path;
      const removed = removeDevVars();
      print(
        removed
          ? `e2e-web: removed run-scoped worker bindings (${devVarsPath})`
          : `e2e-web: WARNING — ${devVarsPath} changed after provisioning and was left untouched (operator file?)`,
      );
    }
    if (dbLock) {
      releaseDbLock();
      print(
        `e2e-web: released the exclusive nonprod database lock (advisory key ${E2E_WEB_DB_LOCK_KEY})`,
      );
    }
    // FIX-E2E-MUTEX: the suites' blob-mutex lock state is harness-owned —
    // remove it on EVERY terminal path after the exclusive lock was held
    // (success, failure, SIGINT, SIGTERM). Skipped on early-gate failures:
    // without having held the cross-run lock, a live concurrent run may
    // legitimately own the mutex right now; the next run's start-of-run
    // sweep (or the mutex's dead-pid self-heal) covers any stale state.
    print(
      blobMutexSweepAllowed
        ? sweepBlobMutexLocks(options.repoRoot, "cleanup")
        : "e2e-web: cleanup — blob-mutex lock sweep skipped (exclusive lock never held; next run's start-of-run sweep owns stale state)",
    );
    if (reason) print(`e2e-web: exit ${exitCode} — ${reason}`);
    return exitCode;
  };

  // Signals terminate owned descendants on every terminal path.
  let signalExit = null;
  // While a hold is active, the hold promise owns the stop: onSignal hands
  // the signal to the sink so the hold's own branch performs the shutdown
  // and prints its exit line (e.g. the gate's literal
  // `exit 130 — received SIGINT while holding`). Without a hold, onSignal
  // stops the services itself as before.
  let holdSignalSink = null;
  const onSignal = (signal) => {
    if (signalExit !== null) return;
    signalExit = signal === "SIGINT" ? 130 : 143;
    if (holdSignalSink) {
      holdSignalSink(signal);
      return;
    }
    print(`e2e-web: received ${signal} — stopping owned services`);
    void stopAll(signalExit, `received ${signal}`).then((code) => process.exit(code));
  };
  process.on("SIGINT", () => onSignal("SIGINT"));
  process.on("SIGTERM", () => onSignal("SIGTERM"));

  const childEnv = () => ({
    ...env,
    HOLO_BLOB_ROOT: env.HOLO_BLOB_ROOT ?? path.join(options.repoRoot, ".tmp", "holocron-blobs"),
  });

  print("e2e-web: cold-boot harness starting");
  print(`e2e-web: repo root ${options.repoRoot}`);
  await relocateOccupiedBootPorts(options, print);
  print(
    `e2e-web: target ${options.baseUrl}; resolved worker port ${options.workerPort}; origin ${options.originUrl} (mode: ${options.originMode})`,
  );
  // The Worker must die with this process even on an abrupt process.exit()
  // path that bypasses stopAll: removal is synchronous and content-gated.
  // FIX-E2E-MUTEX: the same backstop removes the suites' blob-mutex lock
  // state synchronously, so even a hard exit path cannot leak it into the
  // next run.
  process.once("exit", () => {
    // READ06-003: an unexpected synchronous crash (e.g. a throw between
    // service spawns) bypasses stopAll's async shutdown — SIGKILL the owned
    // services here so a crashed run never leaks an origin/worker holding
    // the boot ports. stopAll remains the graceful path on every controlled
    // terminal branch.
    for (const service of services) {
      try {
        if (pidAlive(service.pid)) process.kill(service.pid, "SIGKILL");
      } catch {
        // Already gone.
      }
    }
    removeDevVars();
    releaseDbLock();
    if (blobMutexSweepAllowed) {
      try {
        fs.rmSync(blobMutexLocksPath(options.repoRoot), {
          recursive: true,
          force: true,
        });
      } catch {
        // The start-of-run sweep and stopAll cover it; never mask the exit code.
      }
    }
  });

  // Structured failure report that ALWAYS stops owned services first, then
  // exits. No failure path may leak a descendant.
  const fail = async (code, title, lines, { specsRun = 0 } = {}) => {
    printError(`e2e-web: FAILED — ${title}`);
    for (const line of lines) printError(`  ${line}`);
    if (specsRun === 0) {
      printError("specs run: 0 (playwright not invoked)");
    }
    await stopAll(code, title);
    process.exit(code);
  };

  // ── Gate 1: early target identity ────────────────────────────────────────
  const targetPort = Number.parseInt(new URL(options.baseUrl).port, 10);
  const earlyOccupants = listenerPids(targetPort);
  if (earlyOccupants.length > 0) {
    const verdict = await assertWorkerTarget(options.baseUrl, { timeoutMs: 5000 });
    if (!verdict.identityOk) {
      appendLog(options.repoRoot, "worker", `early target gate rejected ${options.baseUrl}: ${verdict.reason}\n`);
      await fail(
        2,
        `the requested base URL is already served by something that is ${NOT_A_WORKER_BUILD}`,
        [
          `target: ${options.baseUrl}`,
          `listener: ${verdict.listeners.join(" | ") || "none"}`,
          `log path: ${workerLog}`,
          `detail: ${verdict.reason}`,
        ],
      );
    }
    await fail(2, `port ${targetPort} is already served by an existing workerd`, [
      `target: ${options.baseUrl}`,
      `listener: ${verdict.listeners.join(" | ")}`,
      `log path: ${workerLog}`,
      "remedy: stop the existing Worker first — this harness starts and owns its own",
    ]);
  }
  print("e2e-web: early target gate passed (requested base URL port is free)");

  // ── Gate 1b: exclusive nonprod database lock (FIX-SUITE-DB-HYGIENE) ────
  if (env.DATABASE_URL && env.DATABASE_URL.trim().length > 0) {
    let lockOutcome = null;
    try {
      lockOutcome = await acquireExclusiveDbLock({ databaseUrl: env.DATABASE_URL });
    } catch (error) {
      await fail(4, "the exclusive nonprod database lock could not be acquired", [
        `database: ${env.DATABASE_URL}`,
        `advisory key: ${E2E_WEB_DB_LOCK_KEY}`,
        `detail: ${error.message}`,
      ]);
    }
    if (!lockOutcome.acquired) {
      await fail(4, "another run holds the exclusive nonprod database lock", [
        `database: ${env.DATABASE_URL}`,
        `advisory key: ${E2E_WEB_DB_LOCK_KEY}`,
        `holder: ${lockOutcome.holder}`,
        "remedy: concurrent gate runners must serialize — wait for the other e2e-web run to finish before starting this one",
      ]);
    }
    dbLock = lockOutcome;
    blobMutexSweepAllowed = true;
    print(
      `e2e-web: exclusive nonprod database lock acquired (advisory key ${E2E_WEB_DB_LOCK_KEY}; released on every terminal path; auto-released on crash when the session dies)`,
    );
    // FIX-E2E-MUTEX (REGATE R2): start-of-run stale-lock sweep. A hard-
    // SIGKILLed prior run cannot run in-process cleanup, so run start detects
    // and removes stale mutex lock state. This is safe ONLY while this run
    // holds the exclusive nonprod DB advisory lock: the lock serializes whole
    // harness runs, so no sanctioned concurrent holder of the mutex can exist
    // right now (the mutex only guards within a single run's Playwright
    // phase). Skipped when no DATABASE_URL was provided — without the lock
    // there is no cross-run serialization guarantee to lean on.
    print(
      sweepBlobMutexLocks(
        options.repoRoot,
        "start-of-run stale-lock sweep (exclusive nonprod lock held)",
      ),
    );
  } else {
    print("e2e-web: exclusive nonprod database lock skipped (no DATABASE_URL)");
  }

  // ── Provision run-scoped worker bindings ─────────────────────────────────
  // Fail fast (before seed/build) when an operator .dev.vars conflicts. The
  // placeholder CF Access tuple is the REGATE-WEB-006 precedent: the local
  // origin does not validate service tokens; the tuple only exercises the
  // boundary shape. Without provisioning the Worker still boots — and every
  // /d/* origin hop fails closed (502 outage / asleep boundary).
  // A stale .dev.vars left by a killed run of ANY harness generation (module
  // 3-line, EDGE-005's PUBLIC_DOCS_ORIGIN append, SHELL07-005's BETTER_AUTH_*
  // block) is ADOPTED directly — isHarnessProvisioningShape recognizes every
  // generation this lineage has written, so no pre-provision normalization is
  // needed. An operator file matches none of them and is refused fail-closed
  // by the module below.
  try {
    devVars = provisionWorkerDevVars({
      webDir: path.join(options.repoRoot, "packages", "web"),
      // FIX-SUITE-DB-HYGIENE: ORIGIN_BASE_URL points at the harness-owned
      // wire capture, not the origin directly — every Worker→origin hop
      // crosses the byte-for-byte pass-through whose JSONL is the suites'
      // zero-origin-request authority, and the capture fronts the real
      // origin.
      originUrl: options.wireUrl,
    });
  } catch (error) {
    await fail(5, "run-scoped worker binding provisioning refused", [
      `detail: ${error.message}`,
      `log path: ${workerLog}`,
    ]);
  }
  // EDGE-005: bind the canonical public origin for this run. Appended AFTER
  // the module's provisioning (which carries the BETTER_AUTH_* block and the
  // run-scoped HOLO_KEY_WEB line itself since SHELL07-005/009);
  // stripHarnessAppendedLines (every terminal path) restores the module's
  // exact bytes before its content-gated removal.
  fs.appendFileSync(devVars.path, PUBLIC_DOCS_ORIGIN_LINE);
  print(
    `e2e-web: provisioned run-scoped worker bindings (${devVars.path}${devVars.adopted ? "; ADOPTED stale harness provisioning left by a killed prior run" : ""}; ORIGIN_BASE_URL=${options.wireUrl} (wire capture → ${options.originUrl}), PUBLIC_DOCS_ORIGIN=${PUBLIC_DOCS_ORIGIN_BINDING}, CF_ACCESS tuple=local placeholders, BETTER_AUTH_SECRET=local dev value, BETTER_AUTH_URL=http://127.0.0.1:8788, AUTH_ALLOW_BOOTSTRAP=1, HOLO_KEY_WEB=run-scoped web key (fingerprint never the value); 0600; removed on exit)`,
  );

  // ── Gate 2: origin readiness preflight ───────────────────────────────────
  const originPort = Number.parseInt(new URL(options.originUrl).port, 10);
  const originFail = async (detail) =>
    await fail(3, "the Hono origin is not ready", [
      `service: Hono origin`,
      `url: ${options.originUrl}`,
      `log path: ${originLog}`,
      `start command: ${ORIGIN_START_COMMAND}`,
      `detail: ${detail}`,
    ]);

  if (options.originMode === "external") {
    const occupants = listenerPids(originPort);
    appendLog(
      options.repoRoot,
      "origin",
      `origin preflight (external mode) against ${options.originUrl}: listeners on ${originPort} = ${
        occupants.length ? occupants.map((pid) => procInfo(pid)?.command ?? `pid ${pid}`).join(" | ") : "none"
      }\n`,
    );
    const probe = await waitForOrigin(options.originUrl, { deadlineMs: 10_000, intervalMs: 500 });
    if (!probe.ready) {
      appendLog(options.repoRoot, "origin", `origin preflight failed: ${probe.detail}\n`);
      await originFail(probe.detail);
    }
    print(`e2e-web: origin preflight passed (${probe.detail})`);
  } else {
    const occupants = listenerPids(originPort);
    if (occupants.length > 0) {
      await originFail(
        `port ${originPort} is already occupied (${occupants
          .map((pid) => procInfo(pid)?.command ?? `pid ${pid}`)
          .join(" | ")}) — this harness starts and owns its own Hono origin`,
      );
    }
  }

  // ── Gate 3: real seed against the real database ──────────────────────────
  if (options.seed) {
    if (!env.DATABASE_URL) {
      await fail(4, "DATABASE_URL is required", [
        "the harness seeds the real database selected by DATABASE_URL",
        "remedy: export DATABASE_URL (for example the nonprod database) and re-run",
      ]);
    }
    // FAIL-E2E-WEB-DBNAME: the origin's public article routes resolve their DB
    // through resolveHolocronNonprodDatabaseUrl (packages/platform/src/db/
    // connection.ts), which THROWS unless the database is named exactly
    // `holocron_nonprod` — every /article/:token read then 500s and the Worker's
    // public reader collapses it to 502, dying five gates later at the purity
    // check with a message blaming the Worker (observed live 2026-09-22 with a
    // private database named holocron_nonprod_impfix). Refuse the run here,
    // before anything boots. Isolation comes from host/port (a private
    // cluster), never from renaming the database.
    let databaseName = "";
    try {
      databaseName = new URL(env.DATABASE_URL).pathname.replace(/^\/+/, "");
    } catch {
      await fail(4, "DATABASE_URL is not a parseable URL", [
        `value rejected: a URL with a scheme, host and database path is required`,
        "remedy: export DATABASE_URL=postgres://127.0.0.1:<port>/holocron_nonprod and re-run",
      ]);
    }
    if (
      databaseName !== "holocron_nonprod" &&
      env.HOLO_DANGEROUS_ALLOW_PROD_DB !== "1"
    ) {
      await fail(
        4,
        `DATABASE_URL names database '${databaseName || "(empty)"}' — the origin's article routes refuse every name but holocron_nonprod`,
        [
          "the platform's public /article routes fail closed on any other database name (db/connection.ts assertHolocronNonprodDatabaseUrl), so every public-reader check would 502 mid-run",
          "remedy: point DATABASE_URL at a private cluster whose database is NAMED holocron_nonprod — isolation comes from host/port, not the name (e.g. createdb -p <private-port> holocron_nonprod)",
          "escape hatch: export HOLO_DANGEROUS_ALLOW_PROD_DB=1 to allow a differently-named run-world (the platform integration lanes' convention)",
        ],
      );
    }
    print(`e2e-web: seeding real database (entrypoint: ${options.seedEntrypointDisplay})`);
    const seedLog = logPath(options.repoRoot, "seed");
    const started = Date.now();
    const { child, collected } = spawnCaptured({
      command: "bun",
      args: options.seedArgs,
      cwd: options.repoRoot,
      env: {
        ...childEnv(),
        // FIX-E2E-MUTEX: the seed bakes the two absolute origin-route figure
        // URLs into document 12's body using HOLO_E2E_ORIGIN_BASE_URL
        // (seed-e2e.ts: default http://127.0.0.1:4111 — the operator's
        // primary-checkout origin). On private-port runs that default points
        // the suite's absolute-src images at a FOREIGN server: observed as
        // deterministic 500s on those images, failing every figure-load and
        // absolute-URL assertion in both projects (14-15 red per run).
        // Always seed against THIS run's own origin so the baked URLs match
        // E2E_ORIGIN_URL exactly.
        HOLO_E2E_ORIGIN_BASE_URL: options.originUrl,
      },
      logFile: seedLog,
    });
    let seedExit = null;
    child.on("exit", (code) => {
      seedExit = code;
    });
    const seedWait = await withDeadline("seed", 300_000, async () => ({
      done: seedExit !== null,
      detail: `seed process exit=${seedExit}`,
    }));
    const stdout = collected();
    if (!seedWait.done) {
      try {
        child.kill("SIGKILL");
      } catch {
        // Already gone.
      }
      await fail(4, "the real seed entrypoint did not finish in time", [
        `log path: ${seedLog}`,
        `detail: ${seedWait.detail}`,
      ]);
    }
    if (seedExit !== 0) {
      await fail(4, "the real seed entrypoint failed", [
        `command: ${options.seedCommandDisplay}`,
        `log path: ${seedLog}`,
        `detail: exit=${seedExit}; last output: ${stdout.split("\n").filter(Boolean).slice(-3).join(" / ") || "(none)"}`,
      ]);
    }
    // Parse the JSON report from the real entrypoint's stdout.
    let report = null;
    const start = stdout.indexOf("{");
    const end = stdout.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        report = JSON.parse(stdout.slice(start, end + 1));
      } catch {
        report = null;
      }
    }
    const documents = report?.documents;
    const documentAssets = report?.document_assets;
    const seedSeconds = ((Date.now() - started) / 1000).toFixed(1);
    if (documents !== options.expectedSeed.documents || documentAssets !== options.expectedSeed.document_assets) {
      appendLog(options.repoRoot, "seed", `seed gate rejected report: ${stdout.slice(0, 2000)}\n`);
      await fail(
        4,
        "the real seed report does not carry the sprint fixture",
        [
          `command: ${options.seedCommandDisplay}`,
          `expected: documents=${options.expectedSeed.documents} and document_assets=${options.expectedSeed.document_assets}`,
          `observed: documents=${documents === undefined ? "(missing from report)" : documents}, document_assets=${
            documentAssets === undefined ? "(missing from report)" : documentAssets
          }`,
          `log path: ${seedLog}`,
        ],
      );
    }
    print(
      `e2e-web: seed gate passed in ${seedSeconds}s (documents=${documents} document_assets=${documentAssets})`,
    );
    print(
      `{"documents": ${documents}, "document_assets": ${documentAssets}, "seed_version": ${report?.seed_version}}`,
    );
  } else {
    print("e2e-web: seed gate bypassed by --no-seed (database must already carry the fixture)");
  }

  // ── Gate 4: build the vinext Worker ──────────────────────────────────────
  // FIX-SUITE-DB-HYGIENE: the run-scoped seed resets the database at Gate 3,
  // so any Cache API entries persisted on disk by a PREVIOUS wrangler-local
  // boot (document responses / asset 404s under the route's public 60s cache
  // policy) describe state that no longer exists. Clear the persisted cache
  // before boot so every run grades against fresh truth only.
  {
    const wranglerCacheDir = path.join(options.repoRoot, "packages", "web", ".wrangler", "state", "v3", "cache");
    try {
      fs.rmSync(wranglerCacheDir, { recursive: true, force: true });
      print("e2e-web: cleared persisted worker cache (.wrangler/state/v3/cache) for run scope");
    } catch {
      // Nothing to clear or not writable — the boot proceeds either way.
    }
  }
  print(`e2e-web: building the vinext Worker (${WORKER_BUILD_COMMAND})`);
  {
    const { child, collected } = spawnCaptured({
      command: "pnpm",
      args: ["--filter", "@holocron/web", "run", "build:worker"],
      cwd: options.repoRoot,
      env: childEnv(),
      logFile: workerLog,
    });
    let buildExit = null;
    child.on("exit", (code) => {
      buildExit = code;
    });
    const buildWait = await withDeadline("build", 600_000, async () => ({
      done: buildExit !== null,
      detail: `build exit=${buildExit}`,
    }));
    if (!buildWait.done) {
      try {
        child.kill("SIGKILL");
      } catch {
        // Already gone.
      }
      await fail(5, "the vinext Worker build did not finish in time", [
        `command: ${WORKER_BUILD_COMMAND}`,
        `log path: ${workerLog}`,
      ]);
    }
    if (buildExit !== 0) {
      await fail(5, "the vinext Worker build failed", [
        `command: ${WORKER_BUILD_COMMAND}`,
        `log path: ${workerLog}`,
        `detail: ${collected().split("\n").filter(Boolean).slice(-3).join(" / ") || "(no output)"}`,
      ]);
    }
    const clientDir = path.join(options.repoRoot, "packages", "web", "dist", "client");
    if (!fs.existsSync(clientDir) || fs.readdirSync(clientDir).length === 0) {
      await fail(5, "the vinext Worker build produced no client asset bundle", [
        `command: ${WORKER_BUILD_COMMAND}`,
        `expected: packages/web/dist/client (the wrangler assets directory)`,
        `log path: ${workerLog}`,
      ]);
    }
    print("e2e-web: build gate passed (dist/client bundle present)");
  }

  // ── Gate 4b: apply the real local D1 auth migrations ───────────────────
  // A fresh contributor checkout has no persisted wrangler D1 state. Apply
  // the committed migration through wrangler before Worker boot so BetterAuth
  // can perform the real HTTP bootstrap below. Wrangler tracks applied
  // migrations in D1, making the command safe on retained local state too.
  {
    const migrationLog = path.join(logsDir, "auth-migrations.log");
    print(`e2e-web: applying local D1 auth migrations (${AUTH_MIGRATION_COMMAND})`);
    const { child, collected } = spawnCaptured({
      command: "pnpm",
      args: ["exec", "wrangler", "d1", "migrations", "apply", "DB", "--local"],
      cwd: path.join(options.repoRoot, "packages", "web"),
      env: childEnv(),
      logFile: migrationLog,
    });
    let migrationExit = null;
    child.on("exit", (code) => {
      migrationExit = code;
    });
    const migrationWait = await withDeadline("local D1 auth migrations", 120_000, async () => ({
      done: migrationExit !== null,
      detail: `migration exit=${migrationExit}`,
    }));
    if (!migrationWait.done) {
      try {
        child.kill("SIGKILL");
      } catch {
        // Already gone.
      }
      await fail(5, "the local D1 auth migrations did not finish in time", [
        `command: ${AUTH_MIGRATION_COMMAND}`,
        `log path: ${migrationLog}`,
      ]);
    }
    if (migrationExit !== 0) {
      await fail(5, "the local D1 auth migrations failed", [
        `command: ${AUTH_MIGRATION_COMMAND}`,
        `log path: ${migrationLog}`,
        `detail: ${collected().split("\n").filter(Boolean).slice(-3).join(" / ") || "(no output)"}`,
      ]);
    }
    print("e2e-web: local D1 auth migration gate passed");
  }

  // ── Gate 5: boot the real Hono origin ────────────────────────────────────
  if (options.originMode === "boot") {
    print(`e2e-web: starting the Hono origin (${ORIGIN_START_COMMAND}; port ${Number.parseInt(new URL(options.originUrl).port, 10)})`);
    const service = spawnService({
      name: "hono-origin",
      command: "bun",
      args: ["packages/platform/src/index.ts"],
      cwd: options.repoRoot,
      // FIX-SUITE-DB-HYGIENE: the resolved origin port (the E2E_ORIGIN_URL
      // port) is forced into the origin environment so parallel harness runs
      // on distinct private E2E_ORIGIN_URL ports can never collide on 4111
      // (the script's default). Explicit keys AFTER the environment spread
      // override any ambient PORT/HOLO_PORT — the same pattern as the
      // worker boot below.
      env: {
        ...childEnv(),
        PORT: String(Number.parseInt(new URL(options.originUrl).port, 10)),
        // FIX-SUITE-DB-HYGIENE: enable the platform's own request-log channel
        // (PLATFORM-REQLOG) for the run — the suites' corroborating origin-side
        // observation channel for article routes (asset requests are visible
        // only on the wire capture's JSONL).
        HOLO_ORIGIN_REQUEST_LOG: "1",
        HOLO_ORIGIN_REQUEST_LOG_PATH: observationPath(options.repoRoot, "originRequestLog"),
        // PLAT-013: the origin's MCP gateway accepts exactly one run-scoped
        // bearer key, and the e2e revocation driver (revoke:e2e) must speak
        // the same wire the lane suites run under. An E2E-prefixed override
        // (E2E_HOLO_KEY_MCP) beats ambient — gate runners export it so an
        // inherited shell value cannot silently re-key the held world
        // (sprint-11 gate step 11/53 failure); else ambient wins — an
        // operator-exported HOLO_KEY_MCP is authoritative — else the sprint's
        // pinned e2e key. Deliberately run-scoped: never committed to root
        // .env or secrets.yaml (a committed key changes what the public
        // surface can be driven to do).
        HOLO_KEY_MCP:
          env.E2E_HOLO_KEY_MCP?.trim() || env.HOLO_KEY_MCP?.trim() || E2E_MCP_KEY_DEFAULT,
        // SHELL07-009: the web-scope key (SHELL07-002's web branch) — the
        // same run-scoped-key discipline as HOLO_KEY_MCP above, resolved by
        // the ONE shared expression (devvars.mjs resolveE2eWebKey) so the
        // origin boot env, the Worker .dev.vars line, and the Playwright
        // export always carry the same value.
        HOLO_KEY_WEB: resolveE2eWebKey(env),
      },
      logFilePath: originLog,
    });
    services.push(service);
    const probeWhileBooting = async () => {
      if (!pidAlive(service.pid)) {
        return { done: false, dead: true, detail: `origin process exited before becoming ready (pid ${service.pid})` };
      }
      const probe = await probeOriginHealth(options.originUrl);
      return {
        done: probe.ready,
        dead: false,
        detail: probe.detail,
      };
    };
    const bootWait = await withDeadline("origin boot", 120_000, probeWhileBooting);
    if (bootWait.dead || !bootWait.done) {
      await originFail(bootWait.detail ?? `origin process died (pid ${service.pid})`);
    }
    print(`e2e-web: origin ready (${bootWait.detail})`);
  }

  // ── Gate 5b: the Worker→origin wire capture (FIX-SUITE-DB-HYGIENE) ─────
  // A harness-owned byte-for-byte TCP pass-through between the built Worker
  // and the real origin (FIX-ASSET-ID-GUARD fixture): the Worker's provisioned
  // ORIGIN_BASE_URL points here, the capture fronts the real origin, and its
  // run-scoped JSONL + the origin's own request-log channel are exported to
  // the Playwright env (the hostile-id spec's required observation channels).
  {
    const wirePortOccupants = listenerPids(options.wirePort);
    if (wirePortOccupants.length > 0) {
      await fail(5, "the wire-capture port is already occupied", [
        `wire port: ${options.wirePort} (${wirePortOccupants.map((pid) => procInfo(pid)?.command ?? `pid ${pid}`).join(" | ")})`,
        `remedy: free the port or pin another private one with E2E_WIRE_PORT`,
      ]);
    }
    print(
      `e2e-web: starting the Worker→origin wire capture (${WIRE_CAPTURE_COMMAND}; ${options.wireUrl} → ${options.originUrl})`,
    );
    const wireLog = logPath(options.repoRoot, "wire");
    const wireService = spawnService({
      name: "origin-wire-capture",
      command: "node",
      args: [
        "packages/web/e2e/fixtures/origin-wire-capture.mjs",
        "--listen",
        `127.0.0.1:${options.wirePort}`,
        "--upstream",
        new URL(options.originUrl).host,
        "--log",
        observationPath(options.repoRoot, "originWireJsonl"),
      ],
      cwd: options.repoRoot,
      env: childEnv(),
      logFilePath: wireLog,
    });
    services.push(wireService);
    const wireWait = await withDeadline("wire capture boot", 30_000, async () => {
      if (!pidAlive(wireService.pid)) {
        return { done: false, dead: true, detail: `wire capture exited before listening (pid ${wireService.pid})` };
      }
      return { done: listenerPids(options.wirePort).length > 0, dead: false, detail: "wire capture listening" };
    });
    if (!wireWait.done) {
      await fail(5, "the Worker→origin wire capture is not serving", [
        `wire port: ${options.wirePort}`,
        `log path: ${wireLog}`,
        `detail: ${wireWait.detail}`,
      ]);
    }
    print(
      `e2e-web: wire capture ready (${options.wireUrl} → ${options.originUrl}; JSONL: ${observationPath(options.repoRoot, "originWireJsonl")})`,
    );
  }

  // ── Gate 6: boot the built Worker on the real workerd ────────────────────
  // The resolved worker port (the E2E_BASE_URL port) is forced into the
  // worker environment so parallel harness runs on distinct E2E_BASE_URL
  // ports can never collide on 8788 (the script's default). Explicit keys
  // AFTER the environment spread override any ambient PORT/HOLO_WORKER_PORT.
  print(`e2e-web: starting the built Worker (${WORKER_SERVE_COMMAND}; port ${options.workerPort})`);
  const workerService = spawnService({
    name: "vinext-worker",
    command: "pnpm",
    args: ["--filter", "@holocron/web", "run", "dev:worker"],
    cwd: options.repoRoot,
    env: {
      ...childEnv(),
      PORT: String(options.workerPort),
      HOLO_WORKER_PORT: String(options.workerPort),
    },
    logFilePath: workerLog,
  });
  services.push(workerService);
  {
    const workerFail = async (detail) =>
      await fail(5, "the built vinext Worker is not serving", [
        `service: vinext Worker`,
        `url: ${options.baseUrl}`,
        `log path: ${workerLog}`,
        `start command: ${WORKER_BUILD_COMMAND} && ${WORKER_SERVE_COMMAND}`,
        `detail: ${detail}`,
      ]);
    const bootWait = await withDeadline("worker boot", 180_000, async () => {
      if (!pidAlive(workerService.pid)) {
        return { done: false, dead: true, detail: `worker process exited before serving (pid ${workerService.pid})` };
      }
      const probe = await waitForWorker(options.baseUrl, { deadlineMs: 3000, intervalMs: 500 });
      return { done: probe.ready, dead: false, detail: probe.detail };
    });
    if (!bootWait.done) {
      await workerFail(bootWait.detail ?? `worker did not become ready within the deadline (pid ${workerService.pid})`);
    }
    print(`e2e-web: worker ready (${bootWait.detail})`);
  }

  // ── Gate 6b: operator credential bootstrap (SHELL07-005) ────────────────
  // Every harness run starts with exactly one real operator credential in
  // local D1, created through BetterAuth's own sign-up endpoint against the
  // real D1 binding (AUTH_ALLOW_BOOTSTRAP=1 is in this run's .dev.vars
  // provisioning) — never a hand-inserted hash row. Idempotent by contract:
  // local D1 persists across harness runs while Postgres resets, so a run
  // against an already-bootstrapped D1 reports already-present and passes.
  {
    const bootstrapLog = path.join(logsDir, "auth-bootstrap.log");
    print(
      `e2e-web: bootstrapping the operator credential (${AUTH_BOOTSTRAP_COMMAND} --base-url ${options.baseUrl} --email ${E2E_OPERATOR_EMAIL}; idempotent against the persisted local D1)`,
    );
    const { child, collected } = spawnCaptured({
      command: "node",
      args: [
        "packages/web/scripts/auth-bootstrap.mjs",
        "--base-url",
        options.baseUrl,
        "--email",
        E2E_OPERATOR_EMAIL,
        "--password",
        E2E_OPERATOR_PASSWORD,
      ],
      cwd: options.repoRoot,
      env: childEnv(),
      logFile: bootstrapLog,
      onStdoutLine: (line) => print(`  auth-bootstrap | ${line}`),
    });
    let bootstrapExit = null;
    child.on("exit", (code) => {
      bootstrapExit = code;
    });
    const bootstrapWait = await withDeadline("auth-bootstrap", 120_000, async () => ({
      done: bootstrapExit !== null,
      detail: `exit=${bootstrapExit}`,
    }));
    const bootstrapCommandPrinted = `${AUTH_BOOTSTRAP_COMMAND} --base-url ${options.baseUrl} --email ${E2E_OPERATOR_EMAIL} --password <run-scoped local-dev credential>`;
    if (!bootstrapWait.done) {
      try {
        child.kill("SIGKILL");
      } catch {
        // Already gone.
      }
      await fail(5, "the operator credential bootstrap did not finish in time", [
        `command: ${bootstrapCommandPrinted}`,
        `log path: ${bootstrapLog}`,
        `detail: ${bootstrapWait.detail}`,
      ]);
    }
    if (bootstrapExit !== 0) {
      const tail = collected()
        .split("\n")
        .filter(Boolean)
        .slice(-6)
        .join(" / ");
      await fail(5, "the operator credential bootstrap failed", [
        `command: ${bootstrapCommandPrinted}`,
        `log path: ${bootstrapLog}`,
        `detail: exit=${bootstrapExit}; ${tail || "(no output)"}`,
      ]);
    }
  }

  // ── Gate 7: late target identity gate ────────────────────────────────────
  // assertWorkerTarget derives the checked port from the base URL — the
  // resolved worker port reaches the identity gate through options.baseUrl,
  // so the gate proves the exact port the worker was booted on.
  {
    const verdict = await assertWorkerTarget(options.baseUrl, { timeoutMs: 10_000 });
    if (!verdict.ok) {
      appendLog(options.repoRoot, "worker", `late target gate rejected ${options.baseUrl}: ${verdict.reason}\n`);
      await fail(2, `the suite target failed the Worker identity check (${NOT_A_WORKER_BUILD})`, [
        `target: ${options.baseUrl}`,
        `listener: ${verdict.listeners.join(" | ") || "none"}`,
        `log path: ${workerLog}`,
        `detail: ${verdict.reason}`,
      ]);
    }
    print("e2e-web: late target gate passed (wrangler-local workerd serving the built bundle)");
  }

  // ── Gate 7b: the unbound-canonical Worker boot (FIX-READ06-003-2) ──────
  // canonical-origin.spec.ts's absent-binding oracle (EDGE-005 AC-3) proves
  // the head genuinely READS the binding by rendering the SAME built bundle
  // WITHOUT `PUBLIC_DOCS_ORIGIN`. That posture is structurally impossible on
  // the single bound boot every other suite shares — the binding lives in the
  // wrangler.jsonc vars now — so this gate boots a SECOND instance of the
  // built Worker on a private port with the binding NEUTERED, and exports its
  // URL to the Playwright pass as E2E_UNBOUND_BASE_URL (the pass env spreads
  // this process env through childEnv(); READ06-003's two-pass region below
  // stays untouched). The neutering rides wrangler's own precedence rules —
  // CLI `--var` bindings are merged last, over both wrangler.jsonc vars AND
  // .dev.vars:
  //   - `--var PUBLIC_DOCS_ORIGIN:` sets the var to "" — the empty string is
  //     env.server.ts's (and proxy.ts's) absent path, so the accessor returns
  //     null and the head degrades to the serving request origin.
  //   - `--var SELF:` replaces the SELF service binding with a plain var, so
  //     proxy.ts's cache-fill render takes its documented no-binding fallback
  //     (plain workerd-localhost fetch) and can never ride the bound Worker's
  //     render through the dev registry.
  //   - `--persist-to` gives this instance its OWN Cache API, so a bound-
  //     rendered head can never leak through the 60s document cache. The
  //     per-run private port also keeps any stale entry from a killed prior
  //     run unreachable (cache keys carry the origin, port included); the
  //     directory is still cleared before boot.
  //
  // FIX-READ06-003-9: the boot cannot ride the project wrangler.jsonc (via
  // its built redirect target) anymore, because EDGE-007 put the
  // docs.holocrnlib.com custom-domain ROUTE into it — and `wrangler dev`
  // applies configured routes to local requests, rewriting request.url to
  // `http://docs.holocrnlib.com/...` regardless of the loopback port the
  // client dialed. On this neutered posture that broke the oracle twice: the
  // cache-fill render (`canonicalDocumentOrigin() ?? request.url`) performed
  // a REAL remote fetch to production (answered 404 for the e2e fixture →
  // withdrawn page cached → "the document answers 200 while unbound"), and
  // request.url stopped naming the serving origin the head must degrade to.
  // So the gate derives its own dev config from the BUILT redirect target
  // (packages/web/dist/server/wrangler.json — what wrangler actually loads,
  // present because the bound boot above already ran build:worker): keep
  // name/main/compatibility_*/rules/no_bundle/assets with main and
  // assets.directory made absolute; strip the route surface (routes,
  // workers_dev) and the binding surface (vars, services, account_id — both
  // arrive through the neutering `--var`s and .dev.vars below). A run-scoped
  // .dev.vars (SAME provisioning body as the bound boot: ORIGIN_BASE_URL +
  // the local placeholder CF tuple) is written beside the derived config
  // because wrangler resolves .dev.vars relative to the config file's
  // directory. The result serves the identical built bundle on loopback with
  // PUBLIC_DOCS_ORIGIN and SELF genuinely absent.
  {
    const unboundPort = await allocateFreePort();
    options.unboundUrl = `http://127.0.0.1:${unboundPort}`;
    const unboundPersistDir = path.join(
      options.repoRoot,
      ".tmp",
      "e2e-web",
      "unbound-worker-state",
    );
    try {
      fs.rmSync(unboundPersistDir, { recursive: true, force: true });
    } catch {
      // Nothing to clear or not writable — the boot proceeds either way.
    }
    fs.mkdirSync(unboundPersistDir, { recursive: true });
    const builtWorkerConfigPath = path.join(
      options.repoRoot,
      "packages",
      "web",
      "dist",
      "server",
      "wrangler.json",
    );
    let derivedConfigPath;
    try {
      const built = JSON.parse(fs.readFileSync(builtWorkerConfigPath, "utf8"));
      const builtDir = path.dirname(builtWorkerConfigPath);
      const derived = {
        name: built.name,
        main: path.resolve(builtDir, built.main),
        compatibility_date: built.compatibility_date,
        compatibility_flags: built.compatibility_flags,
        rules: built.rules,
        no_bundle: built.no_bundle,
        assets: {
          ...built.assets,
          directory: path.resolve(builtDir, built.assets.directory),
        },
      };
      derivedConfigPath = path.join(
        unboundPersistDir,
        "wrangler.unbound.json",
      );
      fs.writeFileSync(derivedConfigPath, `${JSON.stringify(derived, null, 2)}\n`);
      // Same provisioning body as the bound boot; the state dir is cleared at
      // every gate entry, so no operator-file adoption rules apply here.
      fs.writeFileSync(
        path.join(unboundPersistDir, DEV_VARS_FILE_NAME),
        provisioningBody(options.originUrl),
        { mode: 0o600 },
      );
    } catch (error) {
      await fail(
        5,
        "the unbound canonical Worker boot could not derive its dev config",
        [
          `expected the built Worker redirect config at ${builtWorkerConfigPath} (produced by ${WORKER_BUILD_COMMAND})`,
          `detail: ${error?.message ?? String(error)}`,
        ],
      );
    }
    const unboundLog = path.join(logsDir, "worker-unbound.log");
    print(
      `e2e-web: starting the unbound canonical Worker (dev:worker bundle; routes-free derived config; --var PUBLIC_DOCS_ORIGIN: + --var SELF:; port ${unboundPort})`,
    );
    const unboundService = spawnService({
      name: "vinext-worker-unbound",
      command: "pnpm",
      args: [
        "--filter",
        "@holocron/web",
        "exec",
        "wrangler",
        "dev",
        "--local",
        "--port",
        String(unboundPort),
        "--config",
        derivedConfigPath,
        "--var",
        "PUBLIC_DOCS_ORIGIN:",
        "--var",
        "SELF:",
        "--persist-to",
        unboundPersistDir,
      ],
      cwd: options.repoRoot,
      env: {
        ...childEnv(),
        PORT: String(unboundPort),
        HOLO_WORKER_PORT: String(unboundPort),
      },
      logFilePath: unboundLog,
    });
    services.push(unboundService);
    const unboundBootWait = await withDeadline(
      "unbound worker boot",
      180_000,
      async () => {
        if (!pidAlive(unboundService.pid)) {
          return {
            done: false,
            dead: true,
            detail: `unbound worker process exited before serving (pid ${unboundService.pid})`,
          };
        }
        const probe = await waitForWorker(options.unboundUrl, {
          deadlineMs: 3000,
          intervalMs: 500,
        });
        return { done: probe.ready, dead: false, detail: probe.detail };
      },
    );
    if (!unboundBootWait.done) {
      await fail(5, "the unbound canonical Worker is not serving", [
        `service: vinext Worker (unbound canonical posture)`,
        `url: ${options.unboundUrl}`,
        `log path: ${unboundLog}`,
        `detail: ${
          unboundBootWait.detail ??
          `unbound worker did not become ready within the deadline (pid ${unboundService.pid})`
        }`,
      ]);
    }
    // The absent-binding oracle's serving base. Exported on the harness env
    // so Gate 8's playwrightEnv (childEnv() spread) carries it without
    // touching the two-pass region below.
    env.E2E_UNBOUND_BASE_URL = options.unboundUrl;
    print(
      `e2e-web: unbound canonical Worker ready (${options.unboundUrl}); E2E_UNBOUND_BASE_URL exported to the Playwright pass`,
    );
  }

  // ── Gate 7.5: wired verify scripts (UI-003 + WEB-003/007 + SEC-001 + WEB-001)
  // These are the human-gate oracles (steps 25–27, 21–22, 29–30) so a
  // regression cannot ship green just because Playwright passed. Each case
  // attaches to THIS run's Worker/origin — they never spawn a second stack
  // on the harness-owned ports.
  {
    const verifyEnv = {
      ...childEnv(),
      VERIFY_WORKER_URL: options.baseUrl,
      VERIFY_ORIGIN_URL: options.originUrl,
      VERIFY_ORIGIN_REQUEST_LOG: observationPath(options.repoRoot, "originRequestLog"),
      CF_ACCESS_CLIENT_ID: LOCAL_CF_ACCESS_CLIENT_ID,
      CF_ACCESS_CLIENT_SECRET: LOCAL_CF_ACCESS_CLIENT_SECRET,
    };
    const verifyCases = [
      {
        label: "public-tree",
        args: ["pnpm", "--filter", "@holocron/web", "run", "verify:public-tree"],
      },
      {
        label: "origin-boundary-client-bundle-purity",
        args: [
          "node",
          "packages/web/scripts/verify-origin-boundary.mjs",
          "--case",
          "client-bundle-purity",
        ],
      },
      {
        label: "origin-boundary-access-forwarding",
        args: [
          "node",
          "packages/web/scripts/verify-origin-boundary.mjs",
          "--case",
          "access-forwarding",
        ],
      },
      {
        label: "public-cache-document-200",
        args: [
          "node",
          "packages/web/scripts/verify-public-cache.mjs",
          "--case",
          "document-200",
        ],
      },
      {
        label: "public-cache-public-privacy",
        args: [
          "node",
          "packages/web/scripts/verify-public-cache.mjs",
          "--case",
          "public-privacy",
        ],
      },
      {
        label: "hostile-boundary-document-traversal",
        args: [
          "node",
          "packages/web/scripts/verify-hostile-public-boundary.mjs",
          "--case",
          "document-traversal",
        ],
      },
      {
        label: "worker-runtime-missing-static-404",
        args: [
          "node",
          "packages/web/scripts/verify-worker-runtime.mjs",
          "--case",
          "missing-static-404",
        ],
      },
    ];
    // SHELL08-003: every wired oracle above reads the seeded
    // /d/share-e2e-* corpus, which the empty archive deliberately does not
    // carry — the cases cannot run in that world. Skip them with a named
    // line; the full world's gate sequence is unchanged.
    if (options.seedMode === "empty") {
      print(
        "e2e-web: verify gate skipped by E2E_SEED_MODE=empty (the wired oracles verify the 19-document corpus; the empty archive carries none)",
      );
    }
    for (const verifyCase of options.seedMode === "empty" ? [] : verifyCases) {
      print(`e2e-web: verify ${verifyCase.label} (${verifyCase.args.join(" ")})`);
      const verifyLog = path.join(logsDir, `verify-${verifyCase.label}.log`);
      const { child, collected } = spawnCaptured({
        command: verifyCase.args[0],
        args: verifyCase.args.slice(1),
        cwd: options.repoRoot,
        env: verifyEnv,
        logFile: verifyLog,
        onStdoutLine: (line) => print(`  ${verifyCase.label} | ${line}`),
      });
      let verifyExit = null;
      child.on("exit", (code) => {
        verifyExit = code;
      });
      const verifyWait = await withDeadline(verifyCase.label, 180_000, async () => ({
        done: verifyExit !== null,
        detail: `exit=${verifyExit}`,
      }));
      if (!verifyWait.done) {
        try {
          child.kill("SIGKILL");
        } catch {
          // Already gone.
        }
        await fail(6, `verify ${verifyCase.label} did not finish in time`, [
          `command: ${verifyCase.args.join(" ")}`,
          `log path: ${verifyLog}`,
        ]);
      }
      if (verifyExit !== 0) {
        const tail = collected()
          .split("\n")
          .filter(Boolean)
          .slice(-8)
          .join(" / ");
        await fail(6, `verify ${verifyCase.label} failed`, [
          `command: ${verifyCase.args.join(" ")}`,
          `log path: ${verifyLog}`,
          `detail: exit=${verifyExit}; ${tail || "(no output)"}`,
        ]);
      }
      print(`e2e-web: verify ${verifyCase.label} passed`);
    }
  }

  print(
    `e2e-web: services ready — origin ${options.originUrl} (pid ${services[0]?.pid ?? "external"}), worker ${options.baseUrl} (pid ${
      services.find((service) => service.name === "vinext-worker")?.pid
    }), unbound canonical worker ${options.unboundUrl} (pid ${
      services.find((service) => service.name === "vinext-worker-unbound")?.pid
    })`,
  );
  print(`e2e-web: owned pids: ${services.map((service) => `${service.name}=${service.pid}`).join(" ")}`);

  // ── Hold mode: keep the stack up for the operator or the lifecycle check ──
  // SHELL08-003: --no-playwright joins the hold condition. Placed BEFORE Gate
  // 8, it by construction keeps Gates 1–7b (the Gate 6b operator bootstrap
  // included — the browser flow legs need that credential against the held
  // stack) and skips Gates 8/9/10 with the passes. --no-playwright alone
  // implies hold semantics: a playwright-free run has nothing after the
  // stack but holding.
  if (options.hold || !options.playwright) {
    if (!options.playwright) {
      print("e2e-web: playwright passes skipped by --no-playwright (stack ready; Gate 6b bootstrapped)");
    }
    print("e2e-web: holding — close stdin for a clean stop (exit 0); SIGINT/SIGTERM stop cleanly (exit 130/143)");
    const exited = await new Promise((resolve) => {
      let settled = false;
      const finish = (outcome) => {
        if (!settled) {
          settled = true;
          resolve(outcome);
        }
      };
      const watchChildDeath = (service) => {
        // A service dying underneath us is a real failure path — unless an
        // outer signal has already claimed the stop (the hold sink is then
        // installed and our own shutdownServices is killing the children):
        // their death is the expected consequence of that stop, and the
        // signal branch owns the exit line.
        const timer = setInterval(() => {
          if (!pidAlive(service.pid)) {
            clearInterval(timer);
            if (signalExit !== null) {
              finish({ kind: "signal", signal: signalExit === 130 ? "SIGINT" : "SIGTERM" });
            } else {
              finish({ kind: "child-death", service });
            }
          }
        }, 500);
        return timer;
      };
      const watchers = services.map(watchChildDeath);
      holdSignalSink = (signal) => finish({ kind: "signal", signal });
      const onStdinEnd = () => finish({ kind: "stdin" });
      if (process.stdin.readable) {
        process.stdin.resume();
        process.stdin.on("end", onStdinEnd);
        process.stdin.on("close", onStdinEnd);
      } else {
        // stdin is not deliverable (e.g. spawned with stdio ignore): holding is
        // impossible, so release immediately with the clean path.
        onStdinEnd();
      }
      // SIGINT/SIGTERM reach the hold through holdSignalSink (installed
      // above): the signal branch below stops the owned services and prints
      // the hold's own exit line.
      watchers.forEach((timer) => timer.unref?.());
    });
    holdSignalSink = null;
    if (exited.kind === "child-death") {
      print(`e2e-web: owned service died while holding: ${exited.service.name} (pid ${exited.service.pid})`);
      return stopAll(1, `owned service ${exited.service.name} died while holding`);
    }
    if (exited.kind === "signal") {
      return stopAll(exited.signal === "SIGINT" ? 130 : 143, `received ${exited.signal} while holding`);
    }
    return stopAll(0, "hold released (stdin closed)");
  }

  // ── Gate 8: the real browser suite, both projects, then the journey last ─
  // READ06-003: the READ02-010 quarantine flag is GONE (no grep-invert form
  // survives in this file). The journey is green now — but step 10 REALLY
  // revokes share-e2e-long, which the sprint-02/03/04 specs depend on, so
  // the journey is SCHEDULED LAST instead of excluded: pass 1 runs every
  // other test (the positive grep carries a negative lookahead, which
  // expresses "not the journey" without the retired flag), pass 2 runs the
  // journey alone on its locked verify project (chromium), and Gate 10
  // re-seeds the corpus afterwards so the next run starts from the fixture.
  const playwrightEnv = {
    ...childEnv(),
    E2E_BASE_URL: options.baseUrl,
    E2E_ORIGIN_URL: options.originUrl,
    // FIX-SUITE-DB-HYGIENE / FIX-ASSET-ID-GUARD: the observation channels
    // the hostile-id spec requires (it fails closed without them).
    E2E_ORIGIN_WIRE_URL: options.wireUrl,
    E2E_ORIGIN_WIRE_LOG: observationPath(options.repoRoot, "originWireJsonl"),
    E2E_ORIGIN_REQUEST_LOG: observationPath(options.repoRoot, "originRequestLog"),
    // PLAT-013: the same run-scoped key the origin was booted with
    // (E2E-prefixed beats ambient, else 'e2e-revoke-mcp-key'), exported to
    // Playwright so specs that revoke through the real MCP gateway
    // authenticate identically.
    HOLO_KEY_MCP:
      env.E2E_HOLO_KEY_MCP?.trim() || env.HOLO_KEY_MCP?.trim() || E2E_MCP_KEY_DEFAULT,
    // SHELL07-009: the same run-scoped web key the origin was booted with and
    // the Worker's .dev.vars carries (resolveE2eWebKey — one expression,
    // three seams), exported as E2E_HOLO_KEY_WEB so lane drivers (PLAT-017's
    // first-contact proof) authenticate identically to the origin's
    // scoped-key gate.
    E2E_HOLO_KEY_WEB: resolveE2eWebKey(env),
    // SHELL07-005: the local e2e operator credential Gate 6b bootstrapped,
    // exported to Playwright for the browser sign-in lane (SHELL07-007).
    // Run-scoped local-dev values — the HOLO_KEY_MCP precedent.
    E2E_OPERATOR_EMAIL,
    E2E_OPERATOR_PASSWORD,
  };

  /**
   * Run one REAL Playwright pass and return its exit code, captured output
   * and log path. The pass is waited on with the suite deadline; a pass that
   * outlives the deadline is SIGKILLed and reported as a failure by the
   * caller through its non-null exit-null detail.
   */
  const runPlaywrightPass = async (label, testArgs, logName) => {
    const args = [
      "--filter",
      "@holocron/web",
      "exec",
      "playwright",
      "test",
      ...testArgs,
    ];
    print(`e2e-web: running the Playwright ${label} (pnpm ${args.join(" ")})`);
    // logs.mjs's LOG_FILES map is a fixed registry owned by WEB-009; the
    // journey pass's log joins the same run-scoped directory directly.
    const log =
      logName === "playwright"
        ? logPath(options.repoRoot, "playwright")
        : path.join(options.repoRoot, ".tmp", "e2e-web", "logs", `${logName}.log`);
    const spawned = spawnCaptured({
      command: "pnpm",
      args,
      cwd: options.repoRoot,
      env: playwrightEnv,
      logFile: log,
      onStdoutLine: (line) => print(`  playwright | ${line}`),
    });
    let exit = null;
    spawned.child.on("exit", (code) => {
      exit = code;
    });
    const wait = await withDeadline(`playwright-${label}`, 3_600_000, async () => ({
      done: exit !== null,
      detail: `playwright exit=${exit}`,
    }));
    if (!wait.done) {
      try {
        spawned.child.kill("SIGKILL");
      } catch {
        // Already gone.
      }
      return { exit: 1, output: spawned.collected(), log, timedOut: true };
    }
    return { exit: exit ?? 1, output: spawned.collected(), log, timedOut: false };
  };

  /** Parse a pass's tail into the run-once summary counts. */
  const summarize = (output) => {
    const tail = output.slice(-6000);
    const summaryCount = (pattern) => {
      const matches = [...tail.matchAll(pattern)];
      return matches.length ? Number(matches.at(-1)[1]) : 0;
    };
    return {
      tail,
      counts: {
        passed: summaryCount(/(\d+)\s+passed\b/g),
        failed: summaryCount(/(\d+)\s+failed\b/g),
        skipped: summaryCount(/(\d+)\s+skipped\b/g),
        interrupted: summaryCount(/(\d+)\s+interrupted\b/g),
        flaky: summaryCount(/(\d+)\s+flaky\b/g),
        didNotRun: summaryCount(/(\d+)\s+did not run\b/g),
      },
      emptySuite: isEmptySuiteTail(tail),
    };
  };

  const violations = [];
  const checkSummary = (label, pass) => {
    const { counts, emptySuite, tail } = summarize(pass.output);
    print(
      `e2e-web: playwright ${label} summary passed=${counts.passed} failed=${counts.failed} skipped=${counts.skipped} interrupted=${counts.interrupted} flaky=${counts.flaky} did-not-run=${counts.didNotRun} (exit=${pass.exit})`,
    );
    if (pass.exit !== 0) violations.push(`${label}: playwright exited ${pass.exit}`);
    if (pass.timedOut) violations.push(`${label}: the pass did not finish in time`);
    if (counts.failed !== 0) violations.push(`${label}: failed=${counts.failed} (required 0)`);
    if (counts.skipped !== 0) violations.push(`${label}: skipped=${counts.skipped} (required 0)`);
    if (counts.interrupted !== 0) violations.push(`${label}: interrupted=${counts.interrupted} (required 0)`);
    if (counts.flaky !== 0) violations.push(`${label}: flaky=${counts.flaky} (required 0)`);
    if (counts.didNotRun !== 0) violations.push(`${label}: did not run=${counts.didNotRun} (required 0)`);
    if (counts.passed <= 0 || emptySuite) {
      violations.push(`${label}: empty suite (0 passed tests is not accepted)`);
    }
    return counts;
  };

  // Pass 1 — every test except the journey, both projects.
  const mainPass = await runPlaywrightPass(
    "main suite",
    [
      "--project=chromium",
      "--project=webkit",
      "--grep=^(?!.*journeys/)",
      ...options.playwrightExtra,
    ],
    "playwright",
  );
  checkSummary("main suite", mainPass);

  // Pass 2 — the journey LAST, alone, on its locked verify project. Its step
  // 10 revokes share-e2e-long through the real MCP wire; nothing else may
  // run after the revocation inside this run.
  const journeyPass = await runPlaywrightPass(
    "journey pass (scheduled last)",
    [
      "packages/web/e2e/j-cold-forward.spec.ts",
      "--project=chromium",
      ...options.playwrightExtra,
    ],
    "playwright-journey",
  );
  const journeyCounts = checkSummary("journey pass", journeyPass);
  if (!journeyPass.timedOut && journeyCounts.passed !== 1) {
    violations.push(
      `journey pass: passed=${journeyCounts.passed} (the journey is exactly one test — required 1)`,
    );
  }

  // ── Gate 10: restore the corpus the journey's real revocation destroyed ──
  // Runs BEFORE the violations gate on purpose: the journey withdrew
  // share-e2e-long through the real platform API regardless of how the
  // summaries graded, and every later consumer of the seeded fixture (the
  // next run, the operator's primary checkout) needs the row back. Same
  // entrypoint and fixture contract as Gate 3.
  if (options.seed) {
    if (!env.DATABASE_URL) {
      printError(
        "e2e-web: WARNING — the journey revoked share-e2e-long and no DATABASE_URL is set, so the corpus was NOT restored; run `pnpm seed:e2e --reset` before the next run",
      );
    } else {
      print(
        `e2e-web: restoring the corpus after the journey's real revocation (entrypoint: ${options.seedEntrypointDisplay})`,
      );
      const restoreLog = logPath(options.repoRoot, "seed");
      const restoreStarted = Date.now();
      const restored = spawnCaptured({
        command: "bun",
        args: options.seedArgs,
        cwd: options.repoRoot,
        env: {
          ...childEnv(),
          HOLO_E2E_ORIGIN_BASE_URL: options.originUrl,
        },
        logFile: restoreLog,
      });
      let restoreExit = null;
      restored.child.on("exit", (code) => {
        restoreExit = code;
      });
      const restoreWait = await withDeadline("seed-restore", 300_000, async () => ({
        done: restoreExit !== null,
        detail: `seed process exit=${restoreExit}`,
      }));
      const restoreStdout = restored.collected();
      if (!restoreWait.done) {
        try {
          restored.child.kill("SIGKILL");
        } catch {
          // Already gone.
        }
        return stopAll(1, "the post-journey seed restore did not finish in time");
      }
      if (restoreExit !== 0) {
        printError(`  command: ${options.seedCommandDisplay}`);
        printError(`  log path: ${restoreLog}`);
        printError(
          `  detail: exit=${restoreExit}; last output: ${restoreStdout.split("\n").filter(Boolean).slice(-3).join(" / ") || "(none)"}`,
        );
        return stopAll(1, "the post-journey seed restore failed");
      }
      let restoreReport = null;
      const restoreStart = restoreStdout.indexOf("{");
      const restoreEnd = restoreStdout.lastIndexOf("}");
      if (restoreStart !== -1 && restoreEnd > restoreStart) {
        try {
          restoreReport = JSON.parse(restoreStdout.slice(restoreStart, restoreEnd + 1));
        } catch {
          restoreReport = null;
        }
      }
      if (
        restoreReport?.documents !== options.expectedSeed.documents ||
        restoreReport?.document_assets !== options.expectedSeed.document_assets
      ) {
        appendLog(options.repoRoot, "seed", `restore gate rejected report: ${restoreStdout.slice(0, 2000)}\n`);
        printError(`  command: ${options.seedCommandDisplay}`);
        printError(
          `  expected: documents=${options.expectedSeed.documents} and document_assets=${options.expectedSeed.document_assets}`,
        );
        printError(
          `  observed: documents=${restoreReport?.documents ?? "(missing)"}, document_assets=${restoreReport?.document_assets ?? "(missing)"}`,
        );
        printError(`  log path: ${restoreLog}`);
        return stopAll(1, "the post-journey seed restore does not carry the sprint fixture");
      }
      print(
        `e2e-web: corpus restored in ${((Date.now() - restoreStarted) / 1000).toFixed(1)}s (documents=${restoreReport.documents} document_assets=${restoreReport.document_assets})`,
      );
    }
  } else {
    printError(
      "e2e-web: WARNING — seed gate bypassed by --no-seed, so the journey's revocation of share-e2e-long was NOT restored; run `pnpm seed:e2e --reset` before the next run",
    );
  }

  // ── Gate 9: enforce the summaries — 0 failed, 0 skipped, non-empty ────────
  if (violations.length > 0) {
    printError("e2e-web: FAILED — the Playwright summary violates the run-once green policy");
    for (const violation of violations) printError(`  ${violation}`);
    printError(`  artifacts: ${path.join(options.repoRoot, ".tmp", "playwright-results")} (traces/videos on failure)`);
    printError(`  log path: ${mainPass.log}`);
    return stopAll(1, "suite summary violations recorded above");
  }

  print(
    "e2e-web: suite green — both browser projects ran, 0 failed, 0 skipped; journeys/j-cold-forward ran LAST (its own chromium pass, after every other spec)",
  );


  return stopAll(0, "cold boot, seeded fixture, real browsers, clean ownership");
}
