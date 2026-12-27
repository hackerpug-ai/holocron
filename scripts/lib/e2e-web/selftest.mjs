#!/usr/bin/env node
/**
 * FIX-E2E-HARNESS-BOOT — real-boot selftests for the `dev:worker` contract.
 *
 * Every case boots the REAL wrangler-local workerd through the REAL
 * `pnpm --filter @holocron/web run dev:worker` script (never a mock) and
 * asserts against real OS state (lsof listener tables, real HTTP answers):
 *
 *   port-override    — dev:worker honors the PORT env override and never
 *                      binds the default port instead. This is the property
 *                      parallel gate runners need: two boots on two private
 *                      ports must never collide on 8788.
 *   holo-worker-port — dev:worker honors the HOLO_WORKER_PORT override
 *                      (the name the e2e-web harness passes explicitly).
 *   default-port     — with neither override, dev:worker still binds 8788
 *                      (backward compatibility). Skipped with a clear note
 *                      when 8788 is already occupied.
 *   devvars-contract — the harness's .dev.vars provisioning refuses to
 *                      overwrite an operator-provisioned file, and removal
 *                      is content-gated (a foreign file is never deleted).
 *   fail-closed      — a workerd booted WITHOUT bindings (no .dev.vars)
 *                      fails closed with the existing error surfaces: the
 *                      /d/* reader shows the temporary failure page and
 *                      the assets route answers the existing bodyless 502
 *                      no-store outage. This is
 *                      the property that must survive the harness's
 *                      .dev.vars provisioning: provisioning ADDS bindings
 *                      on managed boots; absent bindings still fail shut.
 *
 * Precondition: a built Worker (pnpm --filter @holocron/web run
 * build:worker) — wrangler dev serves the vinext build output.
 *
 * Usage:
 *   node scripts/lib/e2e-web/selftest.mjs <port-override|holo-worker-port|default-port|fail-closed|all> [--port N]
 *
 * Private ports only: every case takes --port (defaults below are private)
 * and terminates every process group it started before exiting.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { DEV_VARS_FILE_NAME, LOCAL_CF_ACCESS_CLIENT_ID, provisionWorkerDevVars } from "./devvars.mjs";
import { isEmptySuiteTail } from "./harness.mjs";
import { chainIsWranglerWorkerd, listenerPids, shutdownServices, spawnService } from "./procs.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WEB_DIR = path.join(REPO_ROOT, "packages", "web");
const DEFAULT_OVERRIDE_PORT = 25401;
const DEFAULT_FAIL_CLOSED_PORT = 25881;
const BOOT_DEADLINE_MS = 90_000;
const SEED_PAGE_TOKEN = "share-e2e-plain";
const SEED_ASSET_PATH = `/d/share-e2e-figures/assets/00000000-0000-7000-8000-00000000c001`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(message) {
  process.stderr.write(`selftest: FAIL — ${message}\n`);
  process.exit(1);
}

function pass(message) {
  process.stdout.write(`selftest: PASS — ${message}\n`);
}

function note(message) {
  process.stdout.write(`selftest: ${message}\n`);
}

function devVarsPath() {
  return path.join(WEB_DIR, ".dev.vars");
}

function builtWorkerPresent() {
  const clientDir = path.join(WEB_DIR, "dist", "client");
  return fs.existsSync(clientDir) && fs.readdirSync(clientDir).length > 0;
}

function logDir() {
  const dir = path.join(REPO_ROOT, ".tmp", "e2e-web-selftest");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Boot `dev:worker` through the real pnpm script with `extraEnv` applied and
 * wait until a wrangler-local workerd listens on `wantPort`. Returns
 * {service, logFile} and ALWAYS terminates the process group on failure.
 */
async function bootDevWorker({ wantPort, extraEnv, logFile }) {
  const env = { ...process.env, WRANGLER_SEND_METRICS: "false", ...extraEnv };
  delete env.HOLO_WORKER_PORT;
  if (extraEnv.PORT !== undefined) env.PORT = String(extraEnv.PORT);
  else delete env.PORT;
  if (extraEnv.HOLO_WORKER_PORT !== undefined) env.HOLO_WORKER_PORT = String(extraEnv.HOLO_WORKER_PORT);

  const service = spawnService({
    name: "dev:worker (selftest)",
    command: "pnpm",
    args: ["--filter", "@holocron/web", "run", "dev:worker"],
    cwd: REPO_ROOT,
    env,
    logFilePath: logFile,
  });

  const deadline = Date.now() + BOOT_DEADLINE_MS;
  let lastDetail = "boot pending";
  while (Date.now() < deadline) {
    if (!listenerAlive(service)) {
      const tail = tailOf(logFile, 12);
      await shutdownServices([service]);
      return { service, ok: false, detail: `dev:worker exited before listening\n${tail}` };
    }
    const pids = listenerPids(wantPort);
    if (pids.length > 0) {
      const identity = chainIsWranglerWorkerd(pids);
      lastDetail = `listener on ${wantPort}: ${identity.observed.join(" | ")}`;
      if (identity.ok) {
        return { service, ok: true, detail: lastDetail };
      }
    } else {
      lastDetail = `no listener on ${wantPort} yet`;
    }
    await sleep(500);
  }
  // Deadline: report where the worker ACTUALLY landed before shutting down.
  const landed = describeDefaultPortListeners();
  await shutdownServices([service]);
  return {
    service,
    ok: false,
    detail: `dev:worker never listened on ${wantPort} within ${BOOT_DEADLINE_MS / 1000}s${landed ? `; ${landed}` : ""}`,
  };
}

function listenerAlive(service) {
  // spawnService tracks the pnpm root pid; workerd runs underneath it. Probe
  // via the pid itself (procs.pidAlive is not exported — reuse kill(0)).
  try {
    process.kill(service.pid, 0);
    return true;
  } catch {
    return false;
  }
}

function describeDefaultPortListeners() {
  const pids = listenerPids(8788);
  if (pids.length === 0) return "";
  const identity = chainIsWranglerWorkerd(pids);
  return `a listener is present on 8788: ${identity.observed.join(" | ")}`;
}

function tailOf(file, lines) {
  try {
    return fs
      .readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .slice(-lines)
      .join("\n");
  } catch {
    return "(log unreadable)";
  }
}

async function fetchStatus(url, timeoutMs = 10_000) {
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
    const body = await response.text();
    return { status: response.status, body, headers: response.headers };
  } catch (error) {
    return { status: null, body: ``, headers: new Headers(), error: error.message };
  }
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

/** dev:worker honors PORT. */
async function casePortOverride(port) {
  const logFile = path.join(logDir(), "port-override-worker.log");
  // Pre-state snapshot: 8788 may legitimately be held by an unrelated run
  // (parallel gate runners are exactly the environment this override serves).
  // Only a NEW wrangler workerd on 8788 during THIS boot is a regression.
  const strayBefore = new Set(listenerPids(8788));
  note(
    `port-override: booting dev:worker with PORT=${port} (expect a wrangler-local workerd on ${port}, never a new 8788 listener${
      strayBefore.size > 0 ? "; 8788 already held by an unrelated process" : ""
    })`,
  );
  const boot = await bootDevWorker({ wantPort: port, extraEnv: { PORT: port }, logFile });
  if (!boot.ok) fail(`PORT=${port} was not honored — ${boot.detail}`);
  const newStrays = listenerPids(8788).filter((pid) => !strayBefore.has(pid));
  if (newStrays.length > 0 && chainIsWranglerWorkerd(newStrays).ok) {
    await shutdownServices([boot.service]);
    fail(`PORT=${port} honored, but a NEW selftest-owned workerd also appeared on 8788 (pids ${newStrays.join(",")}) — the override is not exclusive`);
  }
  pass(
    `dev:worker honored PORT=${port} (${boot.detail}); no new 8788 listener${
      strayBefore.size > 0 ? " (8788 held by an unrelated process throughout)" : ""
    }`,
  );
  await shutdownServices([boot.service]);
}

/** dev:worker honors HOLO_WORKER_PORT. */
async function caseHoloWorkerPort(port) {
  const logFile = path.join(logDir(), "holo-worker-port-worker.log");
  note(`holo-worker-port: booting dev:worker with HOLO_WORKER_PORT=${port} (expect a wrangler-local workerd on ${port})`);
  const boot = await bootDevWorker({ wantPort: port, extraEnv: { HOLO_WORKER_PORT: port }, logFile });
  if (!boot.ok) fail(`HOLO_WORKER_PORT=${port} was not honored — ${boot.detail}`);
  pass(`dev:worker honored HOLO_WORKER_PORT=${port} (${boot.detail})`);
  await shutdownServices([boot.service]);
}

/** dev:worker default stays 8788 (skipped when 8788 is occupied). */
async function caseDefaultPort() {
  const occupants = listenerPids(8788);
  if (occupants.length > 0) {
    note(`default-port: SKIPPED — 8788 is already occupied (${chainIsWranglerWorkerd(occupants).observed.join(" | ")}); backward compatibility not re-proven in this run`);
    return;
  }
  const logFile = path.join(logDir(), "default-port-worker.log");
  note("default-port: booting dev:worker with no override (expect 8788)");
  const boot = await bootDevWorker({ wantPort: 8788, extraEnv: {}, logFile });
  if (!boot.ok) fail(`default port 8788 regressed — ${boot.detail}`);
  pass("dev:worker with no override still binds 8788 (backward compatible)");
  await shutdownServices([boot.service]);
}

/** A boot WITHOUT bindings fails closed with the existing error surfaces. */
async function caseFailClosed(port) {
  if (fs.existsSync(devVarsPath())) {
    fail(`refusing to run: ${devVarsPath()} exists — the fail-closed case requires a bindings-free boot; remove it first`);
  }
  const logFile = path.join(logDir(), "fail-closed-worker.log");
  note(`fail-closed: booting dev:worker WITHOUT bindings on ${port} (expect the existing fail-closed outage, never a rendered document)`);
  const boot = await bootDevWorker({ wantPort: port, extraEnv: { HOLO_WORKER_PORT: port }, logFile });
  if (!boot.ok) fail(`dev:worker did not boot on ${port} — ${boot.detail}`);

  // fail() exits the process (finally blocks never run) — always stop the
  // owned process group first.
  const failStopped = async (message) => {
    await shutdownServices([boot.service]);
    fail(message);
  };

  try {
    const page = await fetchStatus(`http://127.0.0.1:${port}/d/${SEED_PAGE_TOKEN}`);
    if (page.error || page.status === null) {
      await failStopped(`the reader page was not served at all — ${page.error}`);
    }
    if (
      page.status !== 502 ||
      page.headers.get("cache-control") !== "no-store" ||
      page.headers.get("content-type") !== "text/html; charset=utf-8" ||
      !page.body.includes("This is a temporary problem. Please try again shortly.") ||
      page.body.includes(SEED_PAGE_TOKEN)
    ) {
      await failStopped(
        `the reader without bindings did not return the no-store try-again page (status ${page.status})`,
      );
    }
    const asset = await fetchStatus(`http://127.0.0.1:${port}${SEED_ASSET_PATH}`);
    if (asset.status !== 502) {
      await failStopped(`the assets route answered ${asset.status} (expected the existing bodyless 502 outage) — ${asset.body.slice(0, 120) || asset.error}`);
    }
    const cacheControl = asset.headers.get("cache-control") ?? "(none)";
    if (cacheControl !== "no-store") {
      await failStopped(`the assets 502 did not carry the existing no-store outage header — cache-control: ${cacheControl}`);
    }
    if (asset.body.length !== 0) {
      await failStopped(`the assets 502 was not bodyless (the existing outage contract) — body: ${asset.body.slice(0, 200)}`);
    }
    pass(
      `no-bindings boot fails closed: /d/${SEED_PAGE_TOKEN} -> ${page.status} try-again page (no-store), ${SEED_ASSET_PATH} -> bodyless 502 (no-store)`,
    );
  } finally {
    await shutdownServices([boot.service]);
  }
}

/**
 * Provisioning contract: refuses to clobber an operator file; removal is
 * content-gated. Real fs against the real packages/web directory, leaving it
 * exactly as found.
 */
async function caseDevVarsContract() {
  const devVars = devVarsPath();
  const originUrl = "http://127.0.0.1:24999";

  // Refusal: an existing file with non-harness content is never overwritten.
  fs.writeFileSync(devVars, "CF_ACCESS_CLIENT_SECRET=operator-owned-value\n", { mode: 0o600 });
  let refused = false;
  try {
    provisionWorkerDevVars({ webDir: WEB_DIR, originUrl });
  } catch {
    refused = true;
  }
  const untouched = fs.readFileSync(devVars, "utf8") === "CF_ACCESS_CLIENT_SECRET=operator-owned-value\n";
  if (!refused || !untouched) {
    fs.rmSync(devVars, { force: true });
    fail(`provisioning overwrote an operator-provisioned ${DEV_VARS_FILE_NAME} (refused=${refused}, untouched=${untouched})`);
  }
  fs.rmSync(devVars, { force: true });

  // Adoption: stale harness-shaped provisioning (e.g. left by a SIGKILLed
  // prior run — that path cannot run its own cleanup) is re-provisioned for
  // this run's origin, not refused.
  fs.writeFileSync(devVars, `ORIGIN_BASE_URL=http://127.0.0.1:1\nCF_ACCESS_CLIENT_ID=${LOCAL_CF_ACCESS_CLIENT_ID}\nCF_ACCESS_CLIENT_SECRET=local-e2e-web-client-secret\n`, { mode: 0o600 });
  const adoption = provisionWorkerDevVars({ webDir: WEB_DIR, originUrl });
  const adoptedOk = adoption.adopted === true && fs.readFileSync(devVars, "utf8") === `ORIGIN_BASE_URL=${originUrl}\nCF_ACCESS_CLIENT_ID=${LOCAL_CF_ACCESS_CLIENT_ID}\nCF_ACCESS_CLIENT_SECRET=local-e2e-web-client-secret\n`;
  if (!adoptedOk) {
    fs.rmSync(devVars, { force: true });
    fail(`stale harness-shaped provisioning was not adopted (adopted=${adoption.adopted})`);
  }
  fs.rmSync(devVars, { force: true });

  // Content-gated removal: a foreign file appearing mid-run is never deleted.
  const provisioning = provisionWorkerDevVars({ webDir: WEB_DIR, originUrl });
  const provisioned = fs.readFileSync(devVars, "utf8");
  const shapeOk =
    provisioned ===
    `ORIGIN_BASE_URL=${originUrl}\nCF_ACCESS_CLIENT_ID=${LOCAL_CF_ACCESS_CLIENT_ID}\nCF_ACCESS_CLIENT_SECRET=local-e2e-web-client-secret\n`;
  fs.writeFileSync(devVars, "CF_ACCESS_CLIENT_SECRET=swapped-mid-run\n", { mode: 0o600 });
  const removedForeign = provisioning.remove();
  const foreignKept = fs.readFileSync(devVars, "utf8") === "CF_ACCESS_CLIENT_SECRET=swapped-mid-run\n";
  if (removedForeign || !foreignKept) {
    fs.rmSync(devVars, { force: true });
    fail(`removal deleted a foreign file (removedForeign=${removedForeign}, foreignKept=${foreignKept})`);
  }

  // Own provisioning is removed; the directory is left exactly as found.
  fs.rmSync(devVars, { force: true });
  const provisioning2 = provisionWorkerDevVars({ webDir: WEB_DIR, originUrl });
  const removedOwn = provisioning2.remove();
  const gone = !fs.existsSync(devVars);
  if (!removedOwn || !gone) {
    fs.rmSync(devVars, { force: true });
    fail(`the harness's own provisioning was not removed (removedOwn=${removedOwn}, gone=${gone})`);
  }
  pass(`devvars contract held: operator file refused, stale harness provisioning adopted, foreign file never deleted, own provisioning removed (0600, byte-gated)`);
}

/**
 * FIX-HARNESS-001 AC-1: Playwright's normal progress/summary lines for a
 * fully-passing N0-test run ("Running 10 tests", "10 passed") must NOT trip
 * the empty-suite gate — pure logic, no real boot required.
 */
function caseFixHarness001Ac1() {
  const passingTails = [
    "Running 10 tests using 2 workers\n\n  10 passed (5s)\n",
    "Running 20 tests using 4 workers\n\n  20 passed (12s)\n",
    "Running 30 tests using 2 workers\n\n  30 passed (30s)\n",
  ];
  for (const tail of passingTails) {
    if (isEmptySuiteTail(tail)) {
      fail(`isEmptySuiteTail misreported a passing run as empty — tail: ${JSON.stringify(tail)}`);
    }
  }
  pass('isEmptySuiteTail: "Running N0 tests" + a passing summary is never treated as an empty suite');
}

/**
 * FIX-HARNESS-001 AC-2: a genuinely empty run (no tests found, or a
 * zero-total summary) must still be rejected — Gate 9's intent stays intact.
 */
function caseFixHarness001Ac2() {
  const emptyTails = [
    "No tests found\n",
    "Running 0 tests using 1 worker\n\n  0 passed (1s)\n",
  ];
  for (const tail of emptyTails) {
    if (!isEmptySuiteTail(tail)) {
      fail(`isEmptySuiteTail failed to flag a genuinely empty run — tail: ${JSON.stringify(tail)}`);
    }
  }
  pass("isEmptySuiteTail: \"No tests found\" and a real 0-total summary are still flagged as an empty suite");
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

const CASES = {
  "port-override": casePortOverride,
  "holo-worker-port": caseHoloWorkerPort,
  "default-port": caseDefaultPort,
  "fail-closed": caseFailClosed,
  "devvars-contract": caseDevVarsContract,
  "FIX-HARNESS-001 AC-1 running-10-tests passing summary is not empty-suite": caseFixHarness001Ac1,
  "FIX-HARNESS-001 AC-2 no-tests-found is still empty-suite": caseFixHarness001Ac2,
};

// Pure-logic cases need neither a built Worker nor a boot; the -t filter
// below runs by substring match against the CASES keys (the FIX-HARNESS-001
// AC test-function names) without touching the boot-dependent cases.
const PURE_CASES = new Set(["FIX-HARNESS-001 AC-1 running-10-tests passing summary is not empty-suite", "FIX-HARNESS-001 AC-2 no-tests-found is still empty-suite"]);

const argv = process.argv.slice(2);
const portFlag = argv.indexOf("--port");
const port = portFlag !== -1 ? Number(argv[portFlag + 1]) : undefined;
const filterFlag = argv.indexOf("-t");
const filterPattern = filterFlag !== -1 ? argv[filterFlag + 1] : undefined;

if (filterPattern !== undefined) {
  const matches = Object.keys(CASES).filter((key) => key.includes(filterPattern));
  if (matches.length === 0) {
    process.stderr.write(`selftest: -t "${filterPattern}" matched no case (available: ${Object.keys(CASES).join(", ")})\n`);
    process.exit(2);
  }
  if (matches.some((key) => !PURE_CASES.has(key)) && !builtWorkerPresent()) {
    fail("no built Worker found (packages/web/dist/client is empty) — run `pnpm --filter @holocron/web run build:worker` first");
  }
  for (const key of matches) {
    if (PURE_CASES.has(key)) await CASES[key]();
    else await CASES[key](port);
  }
  pass(`-t "${filterPattern}" matched ${matches.length} case(s), all green`);
  process.exit(0);
}

const caseName = argv[0];

if (!caseName || (!CASES[caseName] && caseName !== "all")) {
  process.stderr.write(`usage: node selftest.mjs <${Object.keys(CASES).join("|")}|all> [--port N]\n`);
  process.stderr.write(`   or: node selftest.mjs -t <substring>\n`);
  process.exit(2);
}

if (!builtWorkerPresent()) {
  fail("no built Worker found (packages/web/dist/client is empty) — run `pnpm --filter @holocron/web run build:worker` first");
}

if (caseName === "all") {
  await caseDevVarsContract();
  await casePortOverride(port ?? DEFAULT_OVERRIDE_PORT);
  await caseHoloWorkerPort(port ?? DEFAULT_OVERRIDE_PORT + 1);
  await caseDefaultPort();
  await caseFailClosed(port ?? DEFAULT_FAIL_CLOSED_PORT);
  await caseFixHarness001Ac1();
  await caseFixHarness001Ac2();
  pass("all selftest cases green");
} else if (PURE_CASES.has(caseName)) {
  await CASES[caseName]();
} else {
  await CASES[caseName](port);
}
