// SHELL08-003 — harness run-modes lane: the two run-worlds of sprint-08's edge
// flow as one command each.
//
//   E2E_SEED_MODE=empty  — the real seed CLI runs WITH PLAT08-001's
//     --no-documents so the boot seed gate reports (documents=0
//     document_assets=0); the Gate-10 post-journey restore re-check derives
//     its expectation from the SAME mode resolution, so an empty full run
//     restores 0/0 and never silently re-seeds 19/6.
//   --no-playwright      — Gates 1–7b run (Gate 6b operator bootstrap
//     included), then the ready stack HOLDS with zero Playwright passes;
//     stdin close exits 0. --no-playwright alone implies hold semantics.
//   defaults             — with no env and no flag the seed lines and pass
//     invocation are unchanged (19/6), proven here by the full and unset
//     boots; the default (pass-running) path is additionally exercised by
//     AC-3's real full run.
//
// Everything runs against REAL services, per the task's NEVER list: a
// run-scoped PRIVATE Postgres 18 cluster (never the shared :5432
// holocron_nonprod — the seed-collision rule; 127.0.0.1 literal, never
// localhost), the REAL Hono origin in the harness's external mode, and the
// REAL harness process (scripts/e2e-web.mjs) which seeds through the real
// `holo seed:e2e --reset [--no-documents] --json` entrypoint. The 0/0 report
// is the CLI's own — this lane never fabricates seed state harness-side.

import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, openSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const HARNESS_PATH = path.join(repoRoot, "scripts", "e2e-web.mjs");

// Run-scoped lane fixtures — the full_corpus_held_stack fixture's keys (never
// product secrets, never asserted against a real identity).
const LANE_KEY_WEB = "e2e-web-bff-key";
const LANE_KEY_MCP = "e2e-revoke-mcp-key";

const SEED_LINE =
  /e2e-web: seed gate passed in [0-9.]+s \(documents=(\d+) document_assets=(\d+)\)/;
const HOLDING_LINE = "e2e-web: holding — close stdin for a clean stop (exit 0)";
const SKIP_LINE =
  "e2e-web: playwright passes skipped by --no-playwright (stack ready; Gate 6b bootstrapped)";
const FULL_SEED_LITERAL = "(documents=19 document_assets=6)";
const EMPTY_SEED_LITERAL = "(documents=0 document_assets=0)";

// The lane boots the whole stack and (for AC-3) the full real-browser suite
// against an empty archive — generous, honest budgets, not retries.
const LANE_BOOT_DEADLINE_MS = 240_000;
const HELD_BOOT_DEADLINE_MS = 1_200_000;
const BOGUS_DEADLINE_MS = 60_000;
const FULL_RUN_DEADLINE_MS = 5_400_000;

let laneDir;
let children = [];
let laneOriginUrl;
let laneEnv;

// ── small helpers ─────────────────────────────────────────────────────────

function pg18Bin(name) {
  if (process.env.SHELL07_008_PG18_BIN) {
    return path.join(process.env.SHELL07_008_PG18_BIN, name);
  }
  return path.join("/opt/homebrew/opt/postgresql@18", "bin", name);
}

function allocatePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

function spawnDetached(name, command, args, env, logName) {
  const logPath = path.join(laneDir, logName);
  const child = spawn(command, args, {
    cwd: repoRoot,
    env,
    detached: true,
    stdio: ["ignore", openSync(logPath, "a"), openSync(logPath, "a")],
  });
  children.push({ name, pid: child.pid });
  return child;
}

function killChildren() {
  // Process-group kill (never the parent PID alone — the seed-collision rule).
  for (const { pid } of children.reverse()) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
  for (const { pid } of children.reverse()) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
  children = [];
}

async function waitFor(deadlineMs, label, probe) {
  const started = Date.now();
  for (;;) {
    const outcome = await probe();
    if (outcome.done) return outcome;
    if (Date.now() - started > deadlineMs) {
      throw new Error(
        `${label} did not become ready in time: ${outcome.detail ?? ""}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

function writeEvidence(name, text) {
  const dir = process.env.SHELL08_003_EVIDENCE_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, name), text);
}

/**
 * Spawn the REAL harness process and wait for the given stdout marker.
 * Resolves with { output, stderr, exitCode, closeStdinAndWaitForExit }.
 * The harness output is also persisted as this lane's stdout evidence.
 */
function spawnHarness({
  label,
  args,
  env,
  readyMarker,
  deadlineMs,
  pipeStdin = true,
}) {
  const child = spawn("node", [HARNESS_PATH, ...args], {
    cwd: repoRoot,
    env,
    detached: true,
    stdio: [pipeStdin ? "pipe" : "ignore", "pipe", "pipe"],
  });
  children.push({ name: `harness:${label}`, pid: child.pid });

  let output = "";
  let stderr = "";
  let settled = false;
  let exitCode = null;
  let exitSignal = null;

  const exitPromise = new Promise((resolve) => {
    child.on("exit", (code, signal) => {
      exitCode = code;
      exitSignal = signal;
      settled = true;
      resolve({ code, signal });
    });
  });

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    output += chunk;
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });

  const readyPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            `${label}: harness never printed the ready marker (${readyMarker.source ?? readyMarker}) within ${deadlineMs}ms.\n--- tail ---\n${output.slice(-2500)}`,
          ),
        ),
      deadlineMs,
    );
    const onData = () => {
      if (readyMarker.test(output)) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on("data", onData);
    child.on("exit", () => {
      if (!readyMarker.test(output)) {
        clearTimeout(timer);
        reject(
          new Error(
            `${label}: harness exited (code=${exitCode} signal=${exitSignal}) before the ready marker.\n--- tail ---\n${output.slice(-2500)}\n--- stderr tail ---\n${stderr.slice(-1500)}`,
          ),
        );
      }
    });
  });
  // Runs that only await `exited` (the bogus fast-fail, the AC-3 full run)
  // never consume `ready` — mark the rejection handled so it cannot surface
  // as an unhandled rejection; awaiting `ready` still throws the rich error.
  readyPromise.catch(() => {});

  const closeStdinAndWaitForExit = async (deadline = 60_000) => {
    if (!child.stdin.destroyed && child.stdin.writable) {
      child.stdin.end();
    }
    const timeout = new Promise((resolve) =>
      setTimeout(() => resolve({ code: null, signal: "TIMEOUT" }), deadline),
    );
    const result = await Promise.race([exitPromise, timeout]);
    writeEvidence(`${label}.stdout.log`, output);
    if (stderr.length > 0) writeEvidence(`${label}.stderr.log`, stderr);
    return result;
  };

  const finish = async () => {
    writeEvidence(`${label}.stdout.log`, output);
    if (stderr.length > 0) writeEvidence(`${label}.stderr.log`, stderr);
    if (!settled) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // Already gone.
      }
    }
    return { output, stderr, exitCode, exitSignal, code: exitCode };
  };

  return {
    child,
    ready: readyPromise,
    exited: exitPromise,
    getOutput: () => output,
    getStderr: () => stderr,
    closeStdinAndWaitForExit,
    finish,
  };
}

/** Boot a held harness all the way to the holding line, then close stdin. */
async function bootHeldHarness({
  label,
  args,
  seedMode,
  deadlineMs = HELD_BOOT_DEADLINE_MS,
}) {
  const env = { ...laneEnv };
  delete env.E2E_SEED_MODE;
  if (seedMode !== undefined) env.E2E_SEED_MODE = seedMode;
  env.E2E_BASE_URL = `http://127.0.0.1:${await allocatePort()}`;

  const run = spawnHarness({
    label,
    args,
    env,
    readyMarker: /e2e-web: holding/,
    deadlineMs,
  });
  await run.ready;
  return run;
}

// ── lane boot ────────────────────────────────────────────────────────────

beforeAll(async () => {
  laneDir = mkdtempSync(path.join(tmpdir(), "s08h003-lane-"));

  // 1. Private Postgres 18 cluster (NEVER the shared :5432 nonprod DB; the
  //    DATABASE_URL carries the 127.0.0.1 literal, per the task's MUST).
  const pgPort = await allocatePort();
  const pgData = path.join(laneDir, "pgdata");
  const initdb = spawnSync(
    pg18Bin("initdb"),
    ["-D", pgData, "-U", "postgres", "-A", "trust"],
    { encoding: "utf8" },
  );
  if (initdb.status !== 0) {
    throw new Error(`initdb failed: ${initdb.stderr?.slice(-400)}`);
  }
  spawnDetached(
    "postgres",
    pg18Bin("postgres"),
    [
      "-D",
      pgData,
      "-p",
      String(pgPort),
      "-k",
      laneDir,
      "-c",
      "listen_addresses=127.0.0.1",
      "-c",
      "fsync=off",
      "-c",
      "synchronous_commit=off",
      "-c",
      "full_page_writes=off",
    ],
    process.env,
    "postgres.log",
  );
  await waitFor(LANE_BOOT_DEADLINE_MS, "postgres", () => {
    const ready = spawnSync(
      pg18Bin("pg_isready"),
      ["-h", "127.0.0.1", "-p", String(pgPort), "-U", "postgres"],
      { encoding: "utf8" },
    );
    return { done: ready.status === 0, detail: ready.stdout?.trim() };
  });
  const createdb = spawnSync(
    pg18Bin("createdb"),
    [
      "-h",
      "127.0.0.1",
      "-p",
      String(pgPort),
      "-U",
      "postgres",
      "holocron_nonprod",
    ],
    { encoding: "utf8" },
  );
  if (createdb.status !== 0) {
    throw new Error(`createdb failed: ${createdb.stderr?.slice(-400)}`);
  }
  const databaseUrl = `postgres://postgres@127.0.0.1:${pgPort}/holocron_nonprod`;

  // 2. The REAL Hono origin the harness consumes in external mode. Ports are
  //    run-scoped so concurrent lanes never collide; the harness's wire
  //    capture port is pinned explicitly for the same reason. The origin
  //    carries the same PLATFORM-REQLOG channel the harness gives its OWNED
  //    origin (HOLO_ORIGIN_REQUEST_LOG=1 → the run's observation path), which
  //    Gate 7's hostile-boundary verifier requires in attach mode — it never
  //    fabricates an origin-request count when the channel is absent.
  const originPort = await allocatePort();
  const wirePort = await allocatePort();
  laneOriginUrl = `http://127.0.0.1:${originPort}`;
  const originRequestLogPath = path.join(
    repoRoot,
    ".tmp",
    "e2e-web",
    "logs",
    "origin-request-log.jsonl",
  );
  spawnDetached(
    "origin",
    "bun",
    ["packages/platform/src/index.ts"],
    {
      ...process.env,
      DATABASE_URL: databaseUrl,
      PORT: String(originPort),
      HOLO_BIND_HOST: "127.0.0.1",
      HOLO_KEY_WEB: LANE_KEY_WEB,
      HOLO_KEY_MCP: LANE_KEY_MCP,
      HOLO_BLOB_ROOT: path.join(laneDir, "holocron-blobs"),
      HOLO_ORIGIN_REQUEST_LOG: "1",
      HOLO_ORIGIN_REQUEST_LOG_PATH: originRequestLogPath,
    },
    "origin.log",
  );
  await waitFor(LANE_BOOT_DEADLINE_MS, "origin /health", async () => {
    try {
      const response = await fetch(`${laneOriginUrl}/health`, {
        signal: AbortSignal.timeout(3000),
        headers: { accept: "application/json" },
      });
      const json = await response.json().catch(() => null);
      return {
        done: response.status === 200 && json?.db?.ready === true,
        detail: `HTTP ${response.status}; db.ready=${json?.db?.ready}`,
      };
    } catch (error) {
      return { done: false, detail: error.message };
    }
  });

  laneEnv = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    E2E_ORIGIN_MODE: "external",
    E2E_ORIGIN_URL: laneOriginUrl,
    E2E_WIRE_PORT: String(wirePort),
    HOLO_KEY_WEB: LANE_KEY_WEB,
    HOLO_KEY_MCP: LANE_KEY_MCP,
    HOLO_BLOB_ROOT: path.join(laneDir, "holocron-blobs"),
  };
  delete laneEnv.E2E_SEED_MODE;
}, LANE_BOOT_DEADLINE_MS);

afterAll(() => {
  killChildren();
}, LANE_BOOT_DEADLINE_MS);

// ── AC-1: E2E_SEED_MODE threads --no-documents through the boot seed gate ─

test(
  "SHELL08-003 AC-1 E2E_SEED_MODE threads --no-documents through the boot seed gate (empty 0/0; full and unset 19/6; bogus exits 2 named)",
  async () => {
    // Case 1 — empty: the seed gate must run the real CLI WITH --no-documents
    // and report the CLI's own 0/0, never 19/6, never a relaxed acceptance.
    const emptyRun = await bootHeldHarness({
      label: "ac1-empty",
      args: ["--no-playwright", "--hold"],
      seedMode: "empty",
    });
    const emptyOutput = emptyRun.getOutput();
    writeEvidence("ac1-empty.stdout.log", emptyOutput);
    const emptyMatch = emptyOutput.match(SEED_LINE);
    expect(emptyMatch).not.toBeNull();
    expect(`documents=${emptyMatch[1]} document_assets=${emptyMatch[2]}`).toBe(
      "documents=0 document_assets=0",
    );
    expect(emptyOutput).toContain(EMPTY_SEED_LITERAL);
    // The wrong-world signature must not appear anywhere in an empty boot.
    expect(emptyOutput).not.toContain(FULL_SEED_LITERAL);
    expect(emptyOutput).not.toContain("does not carry the sprint fixture");
    const emptyExit = await emptyRun.closeStdinAndWaitForExit();
    expect(emptyExit.code).toBe(0);

    // Case 2 — full: byte-identical 19/6 default behavior.
    const fullRun = await bootHeldHarness({
      label: "ac1-full",
      args: ["--no-playwright", "--hold"],
      seedMode: "full",
    });
    const fullOutput = fullRun.getOutput();
    writeEvidence("ac1-full.stdout.log", fullOutput);
    const fullMatch = fullOutput.match(SEED_LINE);
    expect(fullMatch).not.toBeNull();
    expect(`documents=${fullMatch[1]} document_assets=${fullMatch[2]}`).toBe(
      "documents=19 document_assets=6",
    );
    expect(fullOutput).not.toContain("does not carry the sprint fixture");
    const fullExit = await fullRun.closeStdinAndWaitForExit();
    expect(fullExit.code).toBe(0);

    // Case 3 — unset: identical to full (the default world is untouched).
    const unsetRun = await bootHeldHarness({
      label: "ac1-unset",
      args: ["--no-playwright", "--hold"],
      seedMode: undefined,
    });
    const unsetOutput = unsetRun.getOutput();
    writeEvidence("ac1-unset.stdout.log", unsetOutput);
    const unsetMatch = unsetOutput.match(SEED_LINE);
    expect(unsetMatch).not.toBeNull();
    expect(`documents=${unsetMatch[1]} document_assets=${unsetMatch[2]}`).toBe(
      "documents=19 document_assets=6",
    );
    const unsetExit = await unsetRun.closeStdinAndWaitForExit();
    expect(unsetExit.code).toBe(0);

    // Case 4 — bogus: exit 2 with a named validation error BEFORE any
    // database work (no seed invocation of any kind).
    const bogusEnv = { ...laneEnv, E2E_SEED_MODE: "bogus" };
    bogusEnv.E2E_BASE_URL = `http://127.0.0.1:${await allocatePort()}`;
    const bogusRun = spawnHarness({
      label: "ac1-bogus",
      args: ["--no-playwright", "--hold"],
      env: bogusEnv,
      readyMarker: /e2e-web: (holding|FAILED|invalid)/,
      deadlineMs: BOGUS_DEADLINE_MS,
    });
    const bogusResult = await Promise.race([
      bogusRun.exited,
      new Promise((resolve) =>
        setTimeout(
          () => resolve({ code: null, signal: "TIMEOUT" }),
          BOGUS_DEADLINE_MS,
        ),
      ),
    ]);
    const bogusOutput = bogusRun.getOutput();
    const bogusStderr = bogusRun.getStderr();
    writeEvidence("ac1-bogus.stdout.log", bogusOutput);
    writeEvidence("ac1-bogus.stderr.log", bogusStderr);
    expect(bogusResult.code).toBe(2);
    expect(bogusStderr).toContain('invalid E2E_SEED_MODE "bogus"');
    expect(bogusOutput).not.toContain("seeding real database");
  },
  HELD_BOOT_DEADLINE_MS * 3 + BOGUS_DEADLINE_MS + 60_000,
);

// ── AC-2: --no-playwright holds with Gate 6b bootstrapped; defaults untouched

test(
  "SHELL08-003 AC-2 --no-playwright runs Gate 6b and services ready, runs zero Playwright passes, holds, exits 0 on stdin close; defaults untouched",
  async () => {
    // Boot 1 — the canonical invocation: --no-playwright --hold, full seed.
    const run = await bootHeldHarness({
      label: "ac2-no-playwright-hold",
      args: ["--no-playwright", "--hold"],
      seedMode: undefined,
    });
    const output = run.getOutput();
    writeEvidence("ac2-no-playwright-hold.stdout.log", output);

    // Defaults untouched: the full-mode seed line is unchanged.
    expect(output).toMatch(SEED_LINE);
    expect(output).toContain(FULL_SEED_LITERAL);

    // Gate 6b ran — the operator credential exists for the flow legs.
    expect(output).toContain("e2e-web: bootstrapping the operator credential");
    // Services ready names the real external origin.
    expect(output).toContain(
      `e2e-web: services ready — origin ${laneOriginUrl}`,
    );
    // The skip line this task implements — one expression, both facts.
    expect(output).toContain(SKIP_LINE);
    // The stack holds.
    expect(output).toContain(HOLDING_LINE);

    // Zero Playwright involvement, and Gates 9/10 skipped with the passes.
    expect(output).not.toContain("running the Playwright");
    expect(output).not.toContain("summary violates");
    expect(output).not.toContain("corpus restored");

    const exit = await run.closeStdinAndWaitForExit();
    expect(exit.code).toBe(0);

    // Boot 2 — --no-playwright alone implies hold semantics.
    const aloneRun = await bootHeldHarness({
      label: "ac2-no-playwright-alone",
      args: ["--no-playwright"],
      seedMode: undefined,
    });
    const aloneOutput = aloneRun.getOutput();
    writeEvidence("ac2-no-playwright-alone.stdout.log", aloneOutput);
    expect(aloneOutput).toContain(SKIP_LINE);
    expect(aloneOutput).toContain(HOLDING_LINE);
    expect(aloneOutput).not.toContain("running the Playwright");
    const aloneExit = await aloneRun.closeStdinAndWaitForExit();
    expect(aloneExit.code).toBe(0);
  },
  HELD_BOOT_DEADLINE_MS * 2 + 120_000,
);

// ── AC-3: the Gate-10 restore re-check honors empty mode ──────────────────

test(
  "SHELL08-003 AC-3 the Gate-10 restore re-check honors empty mode — the restore line reports (documents=0 document_assets=0), never a silent 19/6 re-seed (real full run; expected exit 1 from summary violations)",
  async () => {
    const env = { ...laneEnv, E2E_SEED_MODE: "empty" };
    env.E2E_BASE_URL = `http://127.0.0.1:${await allocatePort()}`;

    // A REAL full harness run: both Playwright passes execute and fail
    // honestly against the empty archive; the observable is the Gate-10
    // restore gate's mode-aware threading.
    const run = spawnHarness({
      label: "ac3-empty-full-run",
      args: [],
      env,
      readyMarker: /e2e-web: (holding|FAILED|suite green|corpus restored)/,
      deadlineMs: FULL_RUN_DEADLINE_MS,
      pipeStdin: false,
    });
    const result = await run.exited;
    const output = run.getOutput();
    const stderr = run.getStderr();
    writeEvidence("ac3-empty-full-run.stdout.log", output);
    if (stderr.length > 0)
      writeEvidence("ac3-empty-full-run.stderr.log", stderr);

    // Both passes really ran (this is a full run, not a held boot).
    expect(output).toContain("running the Playwright");

    // The restore re-check moved with the mode: 0/0, never a silent 19/6
    // re-seed, never a rejected 0/0 report.
    const restoreLine = output.match(
      /e2e-web: corpus restored in [0-9.]+s \(documents=(\d+) document_assets=(\d+)\)/,
    );
    expect(restoreLine).not.toBeNull();
    expect(
      `documents=${restoreLine[1]} document_assets=${restoreLine[2]}`,
    ).toBe("documents=0 document_assets=0");
    expect(output).not.toContain("does not carry the sprint fixture");

    // The suites failed honestly against 0 documents — exit 1 attributed to
    // the Playwright summary violations, the expected outcome of this world.
    expect(output).toContain("suite summary violations recorded above");
    expect(result.code).toBe(1);
  },
  FULL_RUN_DEADLINE_MS + 120_000,
);
