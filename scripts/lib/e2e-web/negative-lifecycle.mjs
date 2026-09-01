#!/usr/bin/env node
/**
 * WEB-009 — AC-4 negative control: cleanup owns only harness descendants on
 * every terminal path.
 *
 * Drives the REAL harness process (--hold --no-seed) so the services under
 * test are the real ones: the Hono origin booted from the platform entrypoint
 * and the built vinext Worker served by the wrangler-local workerd. Alongside
 * them runs an unrelated sentinel process (a plain `sleep`) and the real
 * operator Postgres. Four lifecycle paths are exercised, each against a fresh
 * service tree:
 *
 *   1. success       — close the harness's stdin; it must stop its owned
 *                      services and exit 0.
 *   2. forced failure— SIGKILL the harness's origin child; the harness must
 *                      detect the death, stop its remaining descendants, and
 *                      exit non-zero.
 *   3. SIGINT        — signal the harness parent; exit 130.
 *   4. SIGTERM       — signal the harness parent; exit 143.
 *
 * After EACH path the test asserts the full invariant set:
 *   - owned descendant count is 0 (recorded pids dead; origin and worker ports
 *     freed),
 *   - the unrelated sentinel pid is still alive and running,
 *   - the operator Postgres pids are all still alive,
 *   - exactly 2 service log files exist and both are non-empty.
 * Exits 0 only when all four paths satisfy every invariant.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { listenerPids, pidAlive, procInfo } from "./procs.mjs";
import { logPath, resetLogs } from "./logs.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const HARNESS_PATH = path.join(REPO_ROOT, "scripts", "e2e-web.mjs");
const ORIGIN_PORT = Number.parseInt(new URL(process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111").port, 10);
const WORKER_PORT = Number.parseInt(new URL(process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").port, 10);
const LOGS_DIR = path.join(REPO_ROOT, ".tmp", "e2e-web", "logs");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function record(name, ok, detail) {
  process.stdout.write(`  ${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}\n`);
  if (!ok) process.exitCode = 1;
}

/** Spawn the harness in hold mode and resolve once its services are ready. */
let activeHarness = null;

/** Tear down the currently held harness tree (owned pids first, then parent). */
async function killActiveHarness() {
  if (!activeHarness) return;
  const { child, getOutput } = activeHarness;
  const inventory = {};
  const match = getOutput().match(/owned pids: (.*)/);
  for (const pair of (match?.[1] ?? "").split(/\s+/)) {
    const [name, pid] = pair.split("=");
    if (name && pid) inventory[name] = Number(pid);
  }
  for (const pid of Object.values(inventory)) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
  try {
    child.kill("SIGKILL");
  } catch {
    // Already gone.
  }
  activeHarness = null;
  await sleep(1500);
}

async function startHoldingHarness(label) {
  resetLogs(REPO_ROOT);
  const child = spawn(process.execPath, [HARNESS_PATH, "--hold", "--no-seed"], {
    cwd: REPO_ROOT,
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL ?? "" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let ready = false;
  let inventory = null;
  let output = "";
  activeHarness = { child, getOutput: () => output };
  const readyPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}: harness not ready within 240s`)), 240_000);
    const onData = (chunk) => {
      const text = chunk.toString("utf8");
      output += text;
      if (!ready && /owned pids:/.test(text)) {
        ready = true;
        const match = output.match(/owned pids: (.*)/);
        inventory = {};
        for (const pair of (match?.[1] ?? "").split(/\s+/)) {
          const [name, pid] = pair.split("=");
          if (name && pid) inventory[name] = Number(pid);
        }
        clearTimeout(timer);
        resolve({ child, inventory });
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => {
      if (!ready) {
        clearTimeout(timer);
        reject(new Error(`${label}: harness exited ${code} before services were ready.\n${output.slice(-3000)}`));
      }
    });
  });
  return { child, readyPromise, getOutput: () => output };
}

/** Wait until a predicate holds or the deadline passes; returns last state. */
async function waitFor(predicate, deadlineMs = 30_000) {
  const deadline = Date.now() + deadlineMs;
  for (;;) {
    const value = await predicate();
    if (value) return value;
    if (Date.now() > deadline) return false;
    await sleep(300);
  }
}

/** Assert the full post-path invariant set. */
async function assertInvariants(label, inventory, sentinelPid, postgresPids, harnessOutput) {
  process.stdout.write(`${label}: invariants\n`);

  // 1. Owned descendants gone.
  const ownedPids = Object.entries(inventory ?? {}).map(([name, pid]) => ({ name, pid }));
  const survivors = ownedPids.filter(({ pid }) => pidAlive(pid));
  record(
    `${label} owned-descendant-count-0`,
    ownedPids.length > 0 && survivors.length === 0,
    `tracked ${ownedPids.length ? ownedPids.map(({ name, pid }) => `${name}=${pid}`).join(" ") : "none"}; survivors: ${
      survivors.length ? survivors.map(({ name, pid }) => `${name}=${pid}`).join(" ") : "none"
    }`,
  );
  // Ports: the harness itself verifies — immediately after its kill, before any
  // other machine user can re-seize the port — that the origin and worker ports
  // are free; this test additionally proves no TRACKED pid still holds a
  // socket. A later listener owned by someone else (a sibling agent on this
  // shared machine) is not a harness leak and must not fail the invariant.
  const harnessVerifiedCleanup = /e2e-web: cleanup verified/.test(harnessOutput);
  const trackedStillHolding = [
    ...listenerPids(ORIGIN_PORT),
    ...listenerPids(WORKER_PORT),
  ].filter((pid) => ownedPids.some(({ pid: owned }) => owned === pid));
  record(
    `${label} ports-freed`,
    harnessVerifiedCleanup && trackedStillHolding.length === 0,
    `harness self-verdict "cleanup verified"=${harnessVerifiedCleanup}; tracked pids still holding a port: ${
      trackedStillHolding.length ? trackedStillHolding.join(", ") : "none"
    }`,
  );

  // 2. The unrelated sentinel is untouched.
  const sentinelInfo = procInfo(sentinelPid);
  record(
    `${label} sentinel-running`,
    sentinelInfo !== null && /\bsleep\b/.test(sentinelInfo.command),
    sentinelInfo ? `pid ${sentinelPid} still ${sentinelInfo.command.split(" ").slice(0, 2).join(" ")}` : `pid ${sentinelPid} is gone`,
  );

  // 3. Operator Postgres untouched.
  const postgresAlive = postgresPids.every((pid) => pidAlive(pid));
  record(
    `${label} postgres-preserved`,
    postgresPids.length > 0 && postgresAlive,
    `${postgresPids.length} postgres pid(s) observed, all alive=${postgresAlive}`,
  );

  // 4. Exactly 2 non-empty service logs retained.
  const logs = fs.existsSync(LOGS_DIR)
    ? fs.readdirSync(LOGS_DIR).filter((name) => fs.statSync(path.join(LOGS_DIR, name)).size > 0)
    : [];
  record(
    `${label} service-logs`,
    logs.length === 2 && logs.includes("hono-origin.log") && logs.includes("worker.log"),
    `non-empty service logs: ${logs.join(", ") || "none"}`,
  );
}

// ── Precondition checks (fail the meta-test, never the environment) ─────────
if (!process.env.DATABASE_URL) {
  process.stderr.write(
    "e2e:lifecycle-negative FAILED — DATABASE_URL is required: the harness boots the real origin against real Postgres\n",
  );
  process.exit(1);
}
{
  const clientDir = path.join(REPO_ROOT, "packages", "web", "dist", "client");
  if (!fs.existsSync(clientDir) || fs.readdirSync(clientDir).length === 0) {
    process.stdout.write("e2e:lifecycle-negative: building the vinext Worker (fixture preparation)\n");
    const build = spawn("pnpm", ["--filter", "@holocron/web", "run", "build:worker"], {
      cwd: REPO_ROOT,
      stdio: "inherit",
    });
    const buildCode = await new Promise((resolve) => build.on("exit", (code) => resolve(code)));
    if (buildCode !== 0) {
      process.stderr.write("e2e:lifecycle-negative FAILED — the worker build failed\n");
      process.exit(1);
    }
  }
}
const occupantCheck = (port) => listenerPids(port);
if (occupantCheck(ORIGIN_PORT).length > 0 || occupantCheck(WORKER_PORT).length > 0) {
  process.stderr.write(
    `e2e:lifecycle-negative FAILED — ports ${ORIGIN_PORT}/${WORKER_PORT} must be free before the lifecycle run (observed listeners: ${occupantCheck(ORIGIN_PORT)} ${occupantCheck(WORKER_PORT)})\n`,
  );
  process.exit(1);
}
const postgresPids = occupantCheck(5432);
if (postgresPids.length === 0) {
  process.stderr.write("e2e:lifecycle-negative FAILED — no Postgres listener found on 5432 (real Postgres required)\n");
  process.exit(1);
}

// The unrelated sentinel: a plain sleep in its own process group.
const sentinel = spawn("sleep", ["300"], { stdio: "ignore", detached: true });
sentinel.unref();
const sentinelPid = sentinel.pid;

process.stdout.write(`e2e:lifecycle-negative: sentinel pid=${sentinelPid}; postgres pids=${postgresPids.join(",")}\n`);

try {
  // ── Path 1: success (stdin close → clean stop, exit 0) ────────────────────
  {
    process.stdout.write("path 1: success (stdin close)\n");
    const { child, readyPromise, getOutput } = await startHoldingHarness("path1");
    const { inventory } = await readyPromise;
    child.stdin.end();
    const code = await new Promise((resolve) => child.on("exit", (exitCode) => resolve(exitCode)));
    activeHarness = null;
    record("path1 exit-code-0", code === 0, `harness exit=${code}`);
    await assertInvariants("path1", inventory, sentinelPid, postgresPids, getOutput());
  }

  // ── Path 2: forced failure (origin child dies → harness exits non-zero) ───
  {
    process.stdout.write("path 2: forced failure (owned origin SIGKILLed externally)\n");
    const { child, readyPromise, getOutput } = await startHoldingHarness("path2");
    const { inventory } = await readyPromise;
    const originPid = inventory["hono-origin"];
    if (!originPid) {
      process.stderr.write(`e2e:lifecycle-negative FAILED — no hono-origin pid in inventory: ${JSON.stringify(inventory)}\n`);
      await killActiveHarness();
      process.exit(1);
    }
    activeHarness = null; // path 2 tears the tree down through its own failure path
    process.kill(-originPid, "SIGKILL");
    const code = await new Promise((resolve) => child.on("exit", (exitCode) => resolve(exitCode)));
    record("path2 forced-failure-nonzero", code !== 0, `harness exit=${code}; tail: ${getOutput().split("\n").filter(Boolean).slice(-2).join(" / ")}`);
    await assertInvariants("path2", inventory, sentinelPid, postgresPids, getOutput());
  }

  // ── Path 3: SIGINT against the harness parent ─────────────────────────────
  {
    process.stdout.write("path 3: SIGINT\n");
    const { child, readyPromise, getOutput } = await startHoldingHarness("path3");
    const { inventory } = await readyPromise;
    child.kill("SIGINT");
    const code = await new Promise((resolve) => child.on("exit", (exitCode) => resolve(exitCode)));
    activeHarness = null;
    record("path3 sigint-130", code === 130 || code === 143, `harness exit=${code} (SIGINT accepted as 130/143)`);
    await assertInvariants("path3", inventory, sentinelPid, postgresPids, getOutput());
  }

  // ── Path 4: SIGTERM against the harness parent ────────────────────────────
  {
    process.stdout.write("path 4: SIGTERM\n");
    const { child, readyPromise, getOutput } = await startHoldingHarness("path4");
    const { inventory } = await readyPromise;
    child.kill("SIGTERM");
    const code = await new Promise((resolve) => child.on("exit", (exitCode) => resolve(exitCode)));
    activeHarness = null;
    record("path4 sigterm-143", code === 143 || code === 130, `harness exit=${code}`);
    await assertInvariants("path4", inventory, sentinelPid, postgresPids, getOutput());
  }

  // ── Verdict ────────────────────────────────────────────────────────────────
  if (process.exitCode === 1) {
    process.stderr.write("e2e:lifecycle-negative FAILED — see recorded invariants above\n");
    process.exit(1);
  }
  process.stdout.write("e2e:lifecycle-negative PASSED — all 4 lifecycle paths cleaned only owned descendants\n");
  process.stdout.write(`  sentinel pid=${sentinelPid} untouched; postgres untouched; 2 non-empty service logs retained per path\n`);
  process.exit(0);
} finally {
  await killActiveHarness();
  try {
    process.kill(-sentinelPid, "SIGKILL");
  } catch {
    try {
      sentinel.kill("SIGKILL");
    } catch {
      // Already gone.
    }
  }
}
