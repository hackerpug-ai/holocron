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
 *                            unless the report contains documents=17 and
 *                            document_assets=3.
 *   4. build + worker      — builds the vinext Worker (vinext build) and serves
 *                            it with the real wrangler-local workerd; never
 *                            next-dev or next-start. The Worker is booted on
 *                            the port resolved from E2E_BASE_URL (passed to
 *                            dev:worker as PORT/HOLO_WORKER_PORT), and a
 *                            run-scoped .dev.vars (ORIGIN_BASE_URL + local
 *                            CF Access placeholder tuple, 0600) is written
 *                            so the built Worker carries real origin
 *                            bindings from boot (FIX-E2E-HARNESS-BOOT);
 *                            provisioning is removed on every terminal path
 *                            and only when still byte-identical.
 *   5. late target gate    — re-proves the serving process identity before any
 *                            spec runs.
 *   6. playwright          — runs both browser projects (chromium + webkit)
 *                            against the proven target, then enforces
 *                            failed=0, skipped=0, passed>0 on the summary.
 *   7. cleanup             — on success, failure, SIGINT, and SIGTERM the
 *                            harness signals only its own process groups and
 *                            retains the service logs.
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
 *   E2E_ORIGIN_URL    Hono origin base URL (default http://127.0.0.1:4111)
 *   E2E_ORIGIN_MODE   "boot" (default: harness starts the origin) | "external"
 *                     (operator already started it; harness verifies only)
 *   DATABASE_URL      real Postgres for the seed and the origin (required)
 *   --hold            boot the stack and hold: stdin close ends cleanly (exit
 *                     0); SIGINT/SIGTERM clean up and exit 130/143. Used to
 *                     exercise the process lifecycle and for manual browsing.
 *   --no-seed         skip the seeding step (the database must already carry
 *                     the sprint fixture). Used with --hold.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { NOT_A_WORKER_BUILD, assertWorkerTarget } from "../../../packages/web/scripts/assert-worker-target.mjs";
import { appendLog, logPath, resetLogs } from "./logs.mjs";
import {
  listenerPids,
  procInfo,
  pidAlive,
  shutdownServices,
  spawnService,
} from "./procs.mjs";
import { provisionWorkerDevVars } from "./devvars.mjs";
import { probeOriginHealth, waitForOrigin, waitForWorker } from "./readiness.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ORIGIN_START_COMMAND = "bun packages/platform/src/index.ts";
const WORKER_BUILD_COMMAND = "pnpm --filter @holocron/web run build:worker";
const WORKER_SERVE_COMMAND = "pnpm --filter @holocron/web run dev:worker";
const SEED_COMMAND = "bun packages/platform/src/cli/holo.ts seed:e2e --reset --json";
const PLAYWRIGHT_COMMAND =
  "pnpm --filter @holocron/web exec playwright test --project=chromium --project=webkit";

const EXPECTED_SEED = { documents: 17, document_assets: 3 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function print(line) {
  process.stdout.write(`${line}\n`);
}

function printError(line) {
  process.stderr.write(`${line}\n`);
}

/** Options parsed from argv + environment. */
function parseOptions(argv, env) {
  const options = {
    repoRoot: REPO_ROOT,
    hold: argv.includes("--hold"),
    seed: !argv.includes("--no-seed"),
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
  const removeDevVars = () => {
    if (!devVars) return true;
    const removed = devVars.remove();
    devVars = null;
    return removed;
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
      const portsFreed =
        listenerPids(new URL(options.originUrl).port).length === 0 &&
        listenerPids(new URL(options.baseUrl).port).length === 0;
      print(
        `e2e-web: cleanup ${!anyAlive && portsFreed ? "verified" : "INCOMPLETE"} (owned descendants=${
          verdicts.filter((verdict) => verdict.stopped).length
        }/${verdicts.length}; origin port free=${listenerPids(new URL(options.originUrl).port).length === 0}; worker port free=${
          listenerPids(new URL(options.baseUrl).port).length === 0
        }; service logs retained at ${logsDir})`,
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
    if (reason) print(`e2e-web: exit ${exitCode} — ${reason}`);
    return exitCode;
  };

  // Signals terminate owned descendants on every terminal path.
  let signalExit = null;
  const onSignal = (signal) => {
    if (signalExit !== null) return;
    signalExit = signal === "SIGINT" ? 130 : 143;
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
  print(
    `e2e-web: target ${options.baseUrl}; resolved worker port ${options.workerPort}; origin ${options.originUrl} (mode: ${options.originMode})`,
  );
  // The Worker must die with this process even on an abrupt process.exit()
  // path that bypasses stopAll: removal is synchronous and content-gated.
  process.once("exit", removeDevVars);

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

  // ── Provision run-scoped worker bindings ─────────────────────────────────
  // Fail fast (before seed/build) when an operator .dev.vars conflicts. The
  // placeholder CF Access tuple is the REGATE-WEB-006 precedent: the local
  // origin does not validate service tokens; the tuple only exercises the
  // boundary shape. Without provisioning the Worker still boots — and every
  // /d/* origin hop fails closed (502 outage / asleep boundary).
  try {
    devVars = provisionWorkerDevVars({
      webDir: path.join(options.repoRoot, "packages", "web"),
      originUrl: options.originUrl,
    });
  } catch (error) {
    await fail(5, "run-scoped worker binding provisioning refused", [
      `detail: ${error.message}`,
      `log path: ${workerLog}`,
    ]);
  }
  print(
    `e2e-web: provisioned run-scoped worker bindings (${devVars.path}${devVars.adopted ? "; ADOPTED stale harness provisioning left by a killed prior run" : ""}; ORIGIN_BASE_URL=${options.originUrl}, CF_ACCESS tuple=local placeholders; 0600; removed on exit)`,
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
    print(`e2e-web: seeding real database (entrypoint: holo seed:e2e --reset --json)`);
    const seedLog = logPath(options.repoRoot, "seed");
    const started = Date.now();
    const { child, collected } = spawnCaptured({
      command: "bun",
      args: ["packages/platform/src/cli/holo.ts", "seed:e2e", "--reset", "--json"],
      cwd: options.repoRoot,
      env: childEnv(),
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
        `command: ${SEED_COMMAND}`,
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
    if (documents !== EXPECTED_SEED.documents || documentAssets !== EXPECTED_SEED.document_assets) {
      appendLog(options.repoRoot, "seed", `seed gate rejected report: ${stdout.slice(0, 2000)}\n`);
      await fail(
        4,
        "the real seed report does not carry the sprint fixture",
        [
          `command: ${SEED_COMMAND}`,
          `expected: documents=${EXPECTED_SEED.documents} and document_assets=${EXPECTED_SEED.document_assets}`,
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
  } else {
    print("e2e-web: seed gate bypassed by --no-seed (database must already carry the fixture)");
  }

  // ── Gate 4: build the vinext Worker ──────────────────────────────────────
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

  // ── Gate 5: boot the real Hono origin ────────────────────────────────────
  if (options.originMode === "boot") {
    print(`e2e-web: starting the Hono origin (${ORIGIN_START_COMMAND})`);
    const service = spawnService({
      name: "hono-origin",
      command: "bun",
      args: ["packages/platform/src/index.ts"],
      cwd: options.repoRoot,
      env: childEnv(),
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

  print(
    `e2e-web: services ready — origin ${options.originUrl} (pid ${services[0]?.pid ?? "external"}), worker ${options.baseUrl} (pid ${
      services.at(-1)?.pid
    })`,
  );
  print(`e2e-web: owned pids: ${services.map((service) => `${service.name}=${service.pid}`).join(" ")}`);

  // ── Hold mode: keep the stack up for the operator or the lifecycle check ──
  if (options.hold) {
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
        // A service dying underneath us is a real failure path.
        const timer = setInterval(() => {
          if (!pidAlive(service.pid)) {
            clearInterval(timer);
            finish({ kind: "child-death", service });
          }
        }, 500);
        return timer;
      };
      const watchers = services.map(watchChildDeath);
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
      // SIGINT/SIGTERM are handled by the outer handlers installed above; they
      // stop the owned services and exit 130/143 on every terminal path.
      watchers.forEach((timer) => timer.unref?.());
    });
    if (exited.kind === "child-death") {
      print(`e2e-web: owned service died while holding: ${exited.service.name} (pid ${exited.service.pid})`);
      return stopAll(1, `owned service ${exited.service.name} died while holding`);
    }
    if (exited.kind === "signal") {
      return stopAll(exited.signal === "SIGINT" ? 130 : 143, `received ${exited.signal} while holding`);
    }
    return stopAll(0, "hold released (stdin closed)");
  }

  // ── Gate 8: the real browser suite, both projects ────────────────────────
  print(`e2e-web: running the Playwright suite (${PLAYWRIGHT_COMMAND})`);
  const playwrightLog = logPath(options.repoRoot, "playwright");
  const { child, collected } = spawnCaptured({
    command: "pnpm",
    args: ["--filter", "@holocron/web", "exec", "playwright", "test", "--project=chromium", "--project=webkit"],
    cwd: options.repoRoot,
    env: {
      ...childEnv(),
      E2E_BASE_URL: options.baseUrl,
      E2E_ORIGIN_URL: options.originUrl,
    },
    logFile: playwrightLog,
    onStdoutLine: (line) => print(`  playwright | ${line}`),
  });
  let playwrightExit = null;
  child.on("exit", (code) => {
    playwrightExit = code;
  });
  const playwrightWait = await withDeadline("playwright", 3_600_000, async () => ({
    done: playwrightExit !== null,
    detail: `playwright exit=${playwrightExit}`,
  }));
  const playwrightOutput = collected();
  if (!playwrightWait.done) {
    try {
      child.kill("SIGKILL");
    } catch {
      // Already gone.
    }
    return stopAll(1, "the Playwright suite did not finish in time");
  }

  // ── Gate 9: enforce the summary — 0 failed, 0 skipped, non-empty ──────────
  const tail = playwrightOutput.slice(-6000);
  const summaryCount = (pattern) => {
    const matches = [...tail.matchAll(pattern)];
    return matches.length ? Number(matches.at(-1)[1]) : 0;
  };
  const counts = {
    passed: summaryCount(/(\d+)\s+passed\b/g),
    failed: summaryCount(/(\d+)\s+failed\b/g),
    skipped: summaryCount(/(\d+)\s+skipped\b/g),
    interrupted: summaryCount(/(\d+)\s+interrupted\b/g),
    flaky: summaryCount(/(\d+)\s+flaky\b/g),
    didNotRun: summaryCount(/(\d+)\s+did not run\b/g),
  };
  const emptySuite = /No tests found/i.test(tail) || /0 tests/i.test(tail);
  print(
    `e2e-web: playwright summary passed=${counts.passed} failed=${counts.failed} skipped=${counts.skipped} interrupted=${counts.interrupted} flaky=${counts.flaky} did-not-run=${counts.didNotRun} (exit=${playwrightExit})`,
  );

  const violations = [];
  if (playwrightExit !== 0) violations.push(`playwright exited ${playwrightExit}`);
  if (counts.failed !== 0) violations.push(`failed=${counts.failed} (required 0)`);
  if (counts.skipped !== 0) violations.push(`skipped=${counts.skipped} (required 0)`);
  if (counts.interrupted !== 0) violations.push(`interrupted=${counts.interrupted} (required 0)`);
  if (counts.flaky !== 0) violations.push(`flaky=${counts.flaky} (required 0)`);
  if (counts.didNotRun !== 0) violations.push(`did not run=${counts.didNotRun} (required 0)`);
  if (counts.passed <= 0 || emptySuite) violations.push("empty suite (0 passed tests is not accepted)");

  if (violations.length > 0) {
    printError("e2e-web: FAILED — the Playwright summary violates the run-once green policy");
    for (const violation of violations) printError(`  ${violation}`);
    printError(`  artifacts: ${path.join(options.repoRoot, ".tmp", "playwright-results")} (traces/videos on failure)`);
    printError(`  log path: ${playwrightLog}`);
    return stopAll(1, "suite summary violations recorded above");
  }

  print("e2e-web: suite green — both browser projects ran, 0 failed, 0 skipped");
  return stopAll(0, "cold boot, seeded fixture, real browsers, clean ownership");
}
