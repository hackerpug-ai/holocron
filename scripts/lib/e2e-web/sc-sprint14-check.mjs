import { spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { acquireHostLock } from "./host-lock.mjs";
import {
  assertSprint14FixtureOwnership,
  databaseUrl,
  ensureSprint14Postgres,
  initializeSharedRoot,
  psqlScalar,
  SPRINT14_GATE_DATABASE,
  SPRINT14_LEGACY_DATABASE,
  SPRINT14_PLATFORM_DATABASE,
  stopSprint14Postgres,
} from "./private-postgres.mjs";
import { E2E_MCP_KEY_DEFAULT, E2E_OPERATOR_EMAIL, E2E_OPERATOR_PASSWORD } from "./harness.mjs";
import {
  DEV_VARS_FILE_NAME,
  E2E_WEB_KEY_DEFAULT,
  isHarnessProvisioningShape,
} from "./devvars.mjs";
import { listenerPids, pidAlive, processCwd, procInfo, shutdownServices } from "./procs.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WRAPPER_PATH = path.resolve(HERE, "..", "..", "sc-sprint14-check.mjs");
const GATE_DOC_ID = "00000000-0000-4000-8000-b000000000c8";
const DEFAULT_LOCK_TIMEOUT_MS = 900_000;
const REPORTABLE_ENV_NAMES = new Set([
  "CI",
  "DATABASE_URL",
  "E2E_BASE_URL",
  "E2E_HOLO_KEY_MCP",
  "E2E_HOLO_KEY_WEB",
  "E2E_OPERATOR_EMAIL",
  "E2E_OPERATOR_PASSWORD",
  "E2E_ORIGIN_PID_FILE",
  "E2E_ORIGIN_URL",
  "E2E_REVOCATION_GATED",
  "E2E_SEED_MODE",
  "E2E_WIRE_PORT",
  "FLEET_URL",
  "HOLO_DANGEROUS_ALLOW_PROD_DB",
  "HOLO_DEPLOY_LIVE",
  "HOLO_KEY_MCP",
  "HOLO_KEY_WEB",
  "HOLO_REVOCATION_LIVE",
  "PATH",
  "PG18",
  "PLATFORM_IT",
  "SC_SPRINT14_CHECK_LOCK_TIMEOUT_MS",
  "SC_SPRINT14_CHECK_ROOT",
  "SC_SPRINT14_SSH_CONFIG",
  "SSH_AUTH_SOCK",
]);

const TASK_MODE = new Map([
  ["s14v3-bff-001", "gate200"],
  ["s14v3-design-001", "command"],
  ["s14v3-e2e-001", "gate200"],
  ["s14v3-plat-001", "platform19"],
  ["s14v3-plat-002", "production-canary"],
  ["s14v3-bff-002", "gate200"],
  ["s14v3-lib-001", "gate200"],
  ["s14v3-e2e-002", "gate200"],
  ["s14v3-e2e-003", "gate200"],
  ["s14v3-edge-001", "production-verify"],
  ["s14v3-e2e-004", "gate200"],
  ["s14v3-edge-002", "production-canary"],
]);

const LEGACY_19_PROOFS = [
  "packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs",
  "packages/web/e2e/sprint-04/opengraph-image-route.spec.ts",
  "packages/web/e2e/public-asset-route.spec.ts",
  "packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts",
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function parseSprint14Invocation(argv) {
  const separator = argv.indexOf("--");
  if (separator !== 1) {
    throw new Error(
      "usage: node scripts/sc-sprint14-check.mjs <native-task-id> -- <executable> <argv...> (literal -- separator required)",
    );
  }
  const taskId = argv[0];
  const command = argv[2];
  if (!taskId || !command) {
    throw new Error("task id and executable are required");
  }
  return { taskId, command, args: argv.slice(3) };
}

function commandText(invocation) {
  return [invocation.command, ...invocation.args].join(" ");
}

function modeFor(invocation) {
  const configured = TASK_MODE.get(invocation.taskId);
  if (!configured) throw new Error(`unknown Sprint 14 task id: ${invocation.taskId}`);
  const text = commandText(invocation);
  if (LEGACY_19_PROOFS.some((proof) => text.includes(proof))) return "legacy19";
  if (
    configured === "gate200" &&
    !text.includes("playwright") &&
    !text.includes("bun test") &&
    !text.includes("run_flow.py")
  ) {
    return "command";
  }
  return configured;
}

function execText(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", timeout: 60_000 });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed: ${(result.stderr || result.stdout || "").trim()}`);
  }
  return (result.stdout ?? "").trim();
}

function resolveRepoRoot(cwd) {
  const root = path.resolve(execText("git", ["rev-parse", "--show-toplevel"], cwd));
  if (root !== path.resolve(cwd)) {
    throw new Error(`run from the actual checkout root (cwd=${cwd}, git root=${root})`);
  }
  return root;
}

function gitOutput(commandArgs, repoRoot, encoding = "utf8") {
  const result = spawnSync("git", commandArgs, {
    cwd: repoRoot,
    encoding,
    timeout: 60_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`git ${commandArgs.join(" ")} failed: ${String(result.stderr || result.stdout || "").trim()}`);
  }
  return result.stdout;
}

function isCandidateSourcePath(candidatePath) {
  const segments = candidatePath.split("/");
  const basename = path.basename(candidatePath);
  const generatedSegments = new Set([
    "node_modules",
    ".tmp",
    "dist",
    ".wrangler",
    "coverage",
    "playwright-report",
    "test-results",
    "storybook-static",
    ".gate-evidence",
  ]);
  if (segments.some((segment) => generatedSegments.has(segment))) return false;
  if (candidatePath.startsWith(".spec/evidence/")) return false;
  if (/^gate-results(?:\.prev)?\.json$/i.test(basename)) return false;
  return true;
}

export function sourceIdentity(repoRoot) {
  const head = execText("git", ["rev-parse", "HEAD"], repoRoot);
  const trackedStatus = gitOutput(["status", "--porcelain=v1", "--untracked-files=no"], repoRoot);
  const untracked = String(gitOutput(["ls-files", "--others", "--exclude-standard", "-z"], repoRoot))
    .split("\0")
    .filter(Boolean)
    .filter(isCandidateSourcePath)
    .sort();
  const trackedPaths = trackedStatus
    .split("\n")
    .filter((line) => line.length >= 4)
    .map((line) => line.slice(3))
    .filter(isCandidateSourcePath);
  const candidateTrackedStatus = trackedStatus
    .split("\n")
    .filter((line) => line.length >= 4 && isCandidateSourcePath(line.slice(3)))
    .join("\n");
  const changedPaths = [...new Set([...trackedPaths, ...untracked])].sort();
  const diff =
    trackedPaths.length > 0
      ? gitOutput(["diff", "--binary", "HEAD", "--", ...trackedPaths], repoRoot, null)
      : Buffer.alloc(0);
  const hash = createHash("sha256");
  hash.update(`${head}\0${candidateTrackedStatus}\0`);
  hash.update(diff ?? Buffer.alloc(0));
  for (const relative of untracked) {
    const absolute = path.join(repoRoot, relative);
    const stat = fs.lstatSync(absolute);
    hash.update(`\0${relative}\0${stat.mode}\0`);
    if (stat.isSymbolicLink()) hash.update(fs.readlinkSync(absolute));
    else if (stat.isFile()) hash.update(fs.readFileSync(absolute));
    else throw new Error(`untracked candidate source is neither a file nor symlink: ${relative}`);
  }
  return {
    head,
    dirty: changedPaths.length > 0,
    changedPaths,
    fingerprintSha256: hash.digest("hex"),
  };
}

function sourceChanged(expected, actual) {
  return expected.head !== actual.head || expected.fingerprintSha256 !== actual.fingerprintSha256;
}

function hashTree(root) {
  const hash = createHash("sha256");
  let files = 0;
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const absolute = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(absolute);
      else if (entry.isFile()) {
        hash.update(`${path.relative(root, absolute)}\0`);
        hash.update(fs.readFileSync(absolute));
        files += 1;
      }
    }
  };
  walk(root);
  return { files, sha256: files > 0 ? hash.digest("hex") : null };
}

function waitForExit(child) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve({ code: child.exitCode, signal: child.signalCode });
  }
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      child.off("exit", onExit);
      reject(error);
    };
    const onExit = (code, signal) => {
      child.off("error", onError);
      resolve({ code, signal });
    };
    child.once("error", onError);
    child.once("exit", onExit);
  });
}

function signalProcessGroup(child, signal) {
  if (!child?.pid) return false;
  try {
    process.kill(-child.pid, signal);
    return true;
  } catch {
    try {
      child.kill(signal);
      return true;
    } catch {
      return false;
    }
  }
}

function processGroupAlive(groupId) {
  if (!groupId) return false;
  try {
    process.kill(-groupId, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

async function stopOwnedProcessGroup(child, graceMs = 5_000) {
  if (!child?.pid || !processGroupAlive(child.pid)) {
    return { groupId: child?.pid ?? null, stopped: true, forced: false };
  }
  signalProcessGroup(child, "SIGTERM");
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline && processGroupAlive(child.pid)) await sleep(100);
  let forced = false;
  if (processGroupAlive(child.pid)) {
    forced = true;
    signalProcessGroup(child, "SIGKILL");
    const killDeadline = Date.now() + 2_000;
    while (Date.now() < killDeadline && processGroupAlive(child.pid)) await sleep(50);
  }
  return { groupId: child.pid, stopped: !processGroupAlive(child.pid), forced };
}

function parseOwnedServices(line) {
  const marker = "e2e-web: owned pids: ";
  if (!line.startsWith(marker)) return null;
  return line
    .slice(marker.length)
    .trim()
    .split(/\s+/)
    .map((entry) => {
      const separator = entry.lastIndexOf("=");
      return { name: entry.slice(0, separator), pid: Number(entry.slice(separator + 1)) };
    })
    .filter((service) => service.name && Number.isInteger(service.pid));
}

async function startHeldHarness({ repoRoot, env, logPath, onSpawn }) {
  const logFd = fs.openSync(logPath, "a", 0o600);
  const child = spawn(process.execPath, ["scripts/e2e-web.mjs", "--no-playwright", "--hold"], {
    cwd: repoRoot,
    env,
    detached: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  onSpawn?.(child);
  let spawnError = null;
  child.once("error", (error) => {
    spawnError = error;
  });
  const lines = [];
  let services = null;
  let buffer = "";
  const consume = (chunk, target) => {
    fs.writeSync(logFd, chunk);
    target.write(chunk);
    buffer += chunk;
    const complete = buffer.split("\n");
    buffer = complete.pop() ?? "";
    for (const line of complete) {
      lines.push(line);
      services = parseOwnedServices(line) ?? services;
    }
  };
  const onStdout = (chunk) => consume(chunk, process.stdout);
  const onStderr = (chunk) => consume(chunk, process.stderr);
  let logOpen = true;
  const closeLog = () => {
    if (!logOpen) return;
    child.stdout.off("data", onStdout);
    child.stderr.off("data", onStderr);
    fs.closeSync(logFd);
    logOpen = false;
  };
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", onStdout);
  child.stderr.on("data", onStderr);
  const deadline = Date.now() + 900_000;
  try {
    while (Date.now() < deadline) {
      if (spawnError) throw spawnError;
      if (lines.some((line) => line.startsWith("e2e-web: holding"))) {
        return { child, services: services ?? [], lines, closeLog };
      }
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(
          `e2e-web harness exited before holding (exit=${child.exitCode}, signal=${child.signalCode}); tail=${lines.slice(-8).join(" / ")}`,
        );
      }
      await sleep(250);
    }
    throw new Error("e2e-web harness did not reach hold within 900000ms");
  } catch (error) {
    signalProcessGroup(child, "SIGTERM");
    try {
      await Promise.race([waitForExit(child), sleep(10_000)]);
    } catch {
      // The spawn error is reported below after owned-service cleanup.
    }
    const owned = (services ?? []).filter((service) => pidAlive(service.pid));
    if (owned.length > 0) await shutdownServices(owned);
    if (processGroupAlive(child.pid)) await stopOwnedProcessGroup(child);
    closeLog();
    const survivors = (services ?? []).filter((service) => pidAlive(service.pid));
    if (survivors.length > 0) {
      throw new Error(
        `${error.message}; setup cleanup left owned services alive: ${survivors.map((service) => `${service.name}=${service.pid}`).join(" ")}`,
      );
    }
    throw error;
  }
}

export async function stopHeldHarness(
  held,
  { gracefulMs = 30_000, termMs = 30_000, joinMs = 2_000, groupGraceMs = 5_000 } = {},
) {
  if (!held) return { exit: null, services: [], portsFree: true };
  try {
    held.child.stdin.end();
    let exit = await Promise.race([
      waitForExit(held.child),
      sleep(gracefulMs).then(() => null),
    ]);
    if (!exit) {
      signalProcessGroup(held.child, "SIGTERM");
      exit = await Promise.race([waitForExit(held.child), sleep(termMs).then(() => null)]);
    }
    const processGroupCleanup = await stopOwnedProcessGroup(held.child, groupGraceMs);
    if (!exit && processGroupCleanup.stopped) {
      exit = await Promise.race([waitForExit(held.child), sleep(joinMs).then(() => null)]);
    }
    let fallback = [];
    if (!exit || exit.code !== 0) {
      const owned = held.services.filter((service) => pidAlive(service.pid));
      fallback = await shutdownServices(owned);
    }
    return {
      exit,
      processGroupCleanup,
      fallback,
      services: held.services.map((service) => ({ ...service, alive: pidAlive(service.pid) })),
      portsFree: [8788, 14112, 14113].every((port) => listenerPids(port).length === 0),
    };
  } finally {
    held.closeLog?.();
  }
}

export function cleanupHarnessDevVars(repoRoot) {
  const devVarsPath = path.join(repoRoot, "packages", "web", DEV_VARS_FILE_NAME);
  if (!fs.existsSync(devVarsPath)) {
    return { path: path.relative(repoRoot, devVarsPath), present: false, removed: false, safe: true };
  }
  const content = fs.readFileSync(devVarsPath, "utf8");
  if (!isHarnessProvisioningShape(content)) {
    return {
      path: path.relative(repoRoot, devVarsPath),
      present: true,
      removed: false,
      safe: false,
      error: "refused to remove non-harness content",
    };
  }
  fs.unlinkSync(devVarsPath);
  return {
    path: path.relative(repoRoot, devVarsPath),
    present: true,
    removed: true,
    safe: !fs.existsSync(devVarsPath),
  };
}

function runSeed({ repoRoot, env, search, logPath }) {
  const args = ["packages/platform/src/cli/holo.ts", "seed:e2e", "--reset"];
  if (search) args.push("--search-corpus");
  args.push("--json");
  const result = spawnSync("bun", args, {
    cwd: repoRoot,
    env,
    encoding: "utf8",
    timeout: search ? 600_000 : 300_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  fs.writeFileSync(logPath, `${result.stdout ?? ""}${result.stderr ?? ""}`, { mode: 0o600 });
  if (result.status !== 0) {
    throw new Error(`fixture restore failed (exit ${result.status}); see ${logPath}`);
  }
}

function queryFixture(pgBin, mode) {
  const database = mode === "gate200" ? SPRINT14_GATE_DATABASE : mode === "legacy19" ? SPRINT14_LEGACY_DATABASE : SPRINT14_PLATFORM_DATABASE;
  const url = databaseUrl(database);
  const identity = psqlScalar(pgBin, url, "select current_database() || ':' || current_setting('port')");
  const counts = psqlScalar(
    pgBin,
    url,
    "select count(*), count(*) filter (where is_public), count(*) filter (where not is_public), (select count(*) from document_assets) from documents",
  );
  const ownership = assertSprint14FixtureOwnership(pgBin, database);
  const result = { database, identity, ownership, counts };
  if (mode === "gate200") {
    result.document200 = psqlScalar(
      pgBin,
      url,
      `select is_public, coalesce(share_token,'NULL') from documents where id='${GATE_DOC_ID}'`,
    );
    result.mintedTokens = psqlScalar(
      pgBin,
      url,
      "select count(*) filter (where share_token like 'mcp-%' and share_token not like 'mcp-00000000-0000-4000-8000-%') from documents",
    );
    if (counts !== "200|26|174|6" || result.document200 !== "f|NULL" || result.mintedTokens !== "0") {
      throw new Error(`gate fixture identity mismatch: ${JSON.stringify(result)}`);
    }
  } else {
    result.canonicalRows = psqlScalar(
      pgBin,
      url,
      "select id || '|' || is_public || '|' || coalesce(share_token,'NULL') from documents where id in ('00000000-0000-4000-8000-b0000000000c','00000000-0000-4000-8000-b00000000013') order by id",
    );
    const expectedRows =
      "00000000-0000-4000-8000-b0000000000c|true|share-e2e-figures\n" +
      "00000000-0000-4000-8000-b00000000013|true|share-e2e-revoked";
    if (counts !== "19|19|0|6" || result.canonicalRows !== expectedRows) {
      throw new Error(`19-document fixture identity mismatch: ${JSON.stringify(result)}`);
    }
  }
  return result;
}

function localCommandEnvironment(baseEnv, mode, runDir, originPid) {
  const database = mode === "gate200" ? SPRINT14_GATE_DATABASE : SPRINT14_LEGACY_DATABASE;
  const env = {
    ...baseEnv,
    DATABASE_URL: databaseUrl(database),
    HOLO_DANGEROUS_ALLOW_PROD_DB: "1",
    E2E_BASE_URL: "http://127.0.0.1:8788",
    E2E_ORIGIN_URL: "http://127.0.0.1:14112",
    E2E_WIRE_PORT: "14113",
    E2E_REVOCATION_GATED: "1",
    E2E_SEED_MODE: mode === "gate200" ? "search" : "full",
    E2E_HOLO_KEY_WEB: baseEnv.E2E_HOLO_KEY_WEB ?? E2E_WEB_KEY_DEFAULT,
    HOLO_KEY_WEB: baseEnv.HOLO_KEY_WEB ?? E2E_WEB_KEY_DEFAULT,
    E2E_HOLO_KEY_MCP: baseEnv.E2E_HOLO_KEY_MCP ?? E2E_MCP_KEY_DEFAULT,
    HOLO_KEY_MCP: baseEnv.HOLO_KEY_MCP ?? E2E_MCP_KEY_DEFAULT,
    E2E_OPERATOR_EMAIL,
    E2E_OPERATOR_PASSWORD,
  };
  if (originPid) {
    const pidFile = path.join(runDir, "origin.pid");
    fs.writeFileSync(pidFile, `${originPid}\n`, { mode: 0o600 });
    env.E2E_ORIGIN_PID_FILE = pidFile;
  }
  return env;
}

function productionEnvironment(baseEnv, invocation, runDir) {
  const requiredOptIn = invocation.taskId === "s14v3-edge-001" ? "HOLO_DEPLOY_LIVE" : "HOLO_REVOCATION_LIVE";
  if (baseEnv[requiredOptIn] !== "1" || baseEnv.CI === "true") {
    throw new Error(`${requiredOptIn}=1 outside CI is required for ${invocation.taskId}`);
  }
  const config = baseEnv.SC_SPRINT14_SSH_CONFIG;
  if (!config || !path.isAbsolute(config) || !fs.existsSync(config)) {
    throw new Error("SC_SPRINT14_SSH_CONFIG must name the real host SSH config for production proof");
  }
  if (!baseEnv.SSH_AUTH_SOCK || !fs.existsSync(baseEnv.SSH_AUTH_SOCK)) {
    throw new Error("SSH_AUTH_SOCK must name the real contributor-visible agent socket");
  }
  const targets = invocation.taskId === "s14v3-edge-002" ? ["holocron", "inference1"] : ["holocron"];
  for (const target of targets) {
    execText("/usr/bin/ssh", ["-F", config, "-G", target], process.cwd());
    execText(
      "/usr/bin/ssh",
      ["-F", config, "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", target, "true"],
      process.cwd(),
    );
  }
  const binDir = path.join(runDir, "bin");
  fs.mkdirSync(binDir, { mode: 0o700 });
  const shim = path.join(binDir, "ssh");
  fs.writeFileSync(shim, `#!${process.execPath}\nimport { spawnSync } from "node:child_process";\nconst result = spawnSync("/usr/bin/ssh", ["-F", ${JSON.stringify(config)}, ...process.argv.slice(2)], { stdio: "inherit" });\nprocess.exit(result.status ?? 1);\n`, {
    mode: 0o700,
  });
  return { ...baseEnv, PATH: `${binDir}:${baseEnv.PATH ?? ""}` };
}

function assertProductionCommand(invocation, repoRoot) {
  if (invocation.taskId !== "s14v3-edge-001") return;
  const expected = "packages/web/e2e/sprint-14/edge14-verify-live.test.mjs";
  const executable = path.basename(invocation.command);
  const isVerificationOnly =
    executable === "bun" &&
    invocation.args.length === 2 &&
    invocation.args[0] === "test" &&
    invocation.args[1] === expected;
  if (!isVerificationOnly) {
    const error = new Error(
      `deploy-capable or unrecognized command refused for ${invocation.taskId}; mounted check and land may run only bun test ${expected}`,
    );
    error.exitCode = 2;
    throw error;
  }
  if (!fs.existsSync(path.join(repoRoot, expected))) {
    const error = new Error(`verification-only deployment lane is missing from this candidate: ${expected}`);
    error.exitCode = 2;
    throw error;
  }
}

async function runCommand(invocation, { repoRoot, env, onSpawn }) {
  const child = spawn(invocation.command, invocation.args, {
    cwd: repoRoot,
    env,
    detached: true,
    stdio: "inherit",
  });
  onSpawn(child);
  let result;
  try {
    result = await waitForExit(child);
  } catch (error) {
    await stopOwnedProcessGroup(child);
    throw error;
  }
  const processGroupCleanup = await stopOwnedProcessGroup(child);
  return { ...result, pid: child.pid, processGroupCleanup };
}

export async function runSprint14Check(argv = process.argv.slice(2), env = process.env) {
  const invocation = parseSprint14Invocation(argv);
  const mode = modeFor(invocation);
  const root = env.SC_SPRINT14_CHECK_ROOT;
  if (!root) throw new Error("SC_SPRINT14_CHECK_ROOT is required and must be identical for contributor check and land");
  const repoRoot = resolveRepoRoot(process.cwd());
  assertProductionCommand(invocation, repoRoot);
  initializeSharedRoot(root);
  const candidate = sourceIdentity(repoRoot);
  const runId = `${new Date().toISOString().replaceAll(/[:.]/g, "")}-${invocation.taskId}-${randomUUID()}`;
  const runDir = path.join(root, "receipts", runId);
  fs.mkdirSync(runDir, { recursive: true, mode: 0o700 });
  const receiptPath = path.join(runDir, "receipt.json");
  const receipt = {
    version: 1,
    runId,
    taskId: invocation.taskId,
    mode,
    startedAt: new Date().toISOString(),
    repoRoot,
    candidate,
    command: {
      executable: path.basename(invocation.command),
      argvCount: invocation.args.length,
      argvSha256: createHash("sha256").update(JSON.stringify(invocation.args)).digest("hex"),
    },
    environmentNames: [],
    postgres: null,
    services: [],
    fixtureBefore: null,
    fixtureAfterRestore: null,
    fixtureAfterCleanup: null,
    commandResult: null,
    cleanup: null,
    outcome: "running",
  };
  const persist = () => fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, { mode: 0o600 });
  persist();

  let lock = null;
  let cluster = null;
  let held = null;
  let harnessChild = null;
  let commandChild = null;
  let requestedSignal = null;
  const cancellation = new AbortController();
  let finalCode = 1;
  const onSignal = (signal) => {
    if (requestedSignal) return;
    requestedSignal = signal;
    cancellation.abort();
    signalProcessGroup(commandChild, signal);
    signalProcessGroup(harnessChild, signal);
  };
  process.on("SIGINT", () => onSignal("SIGINT"));
  process.on("SIGTERM", () => onSignal("SIGTERM"));

  try {
    lock = await acquireHostLock({
      root,
      taskId: invocation.taskId,
      repoRoot,
      scriptPath: WRAPPER_PATH,
      timeoutMs: Number.parseInt(env.SC_SPRINT14_CHECK_LOCK_TIMEOUT_MS ?? "", 10) || DEFAULT_LOCK_TIMEOUT_MS,
      onWait: (message) => process.stdout.write(`sc-sprint14-check: ${message}\n`),
      signal: cancellation.signal,
    });
    receipt.candidateAtLock = sourceIdentity(repoRoot);
    if (sourceChanged(candidate, receipt.candidateAtLock)) {
      throw new Error(
        `candidate source changed while waiting for the shared lock (started ${candidate.fingerprintSha256}, locked ${receipt.candidateAtLock.fingerprintSha256})`,
      );
    }
    if (requestedSignal) throw new Error(`check cancelled by ${requestedSignal} before setup`);
    process.stdout.write(`sc-sprint14-check: acquired shared owner lock for ${invocation.taskId}\n`);

    let commandEnv = { ...env };
    if (["gate200", "legacy19", "platform19"].includes(mode)) {
      cluster = ensureSprint14Postgres({ root, env });
      receipt.postgres = {
        port: 55414,
        pid: cluster.pid,
        dataDirectory: cluster.dataDir,
        adopted: cluster.adopted,
      };
    }
    if (mode === "gate200" || mode === "legacy19") {
      const initialEnv = localCommandEnvironment(env, mode, runDir, null);
      held = await startHeldHarness({
        repoRoot,
        env: initialEnv,
        logPath: path.join(runDir, "e2e-web.log"),
        onSpawn: (child) => {
          harnessChild = child;
        },
      });
      const origin = held.services.find((service) => service.name === "hono-origin");
      if (!origin || !pidAlive(origin.pid)) throw new Error("held harness did not report a live owned origin pid");
      receipt.services = held.services.map((service) => {
        const cwd = processCwd(service.pid);
        const relative = cwd ? path.relative(repoRoot, cwd) : null;
        if (!cwd || relative?.startsWith("..") || path.isAbsolute(relative)) {
          throw new Error(
            `owned ${service.name} pid ${service.pid} did not start from candidate checkout ${repoRoot} (cwd=${cwd ?? "unreadable"})`,
          );
        }
        return { ...service, cwd, command: procInfo(service.pid)?.command ?? null };
      });
      receipt.builtWorker = hashTree(path.join(repoRoot, "packages", "web", "dist"));
      commandEnv = localCommandEnvironment(env, mode, runDir, origin.pid);
      receipt.fixtureBefore = queryFixture(cluster.pgBin, mode);
    } else if (mode === "platform19") {
      commandEnv = {
        ...env,
        DATABASE_URL: databaseUrl(SPRINT14_PLATFORM_DATABASE),
        PLATFORM_IT: "1",
        HOLO_DANGEROUS_ALLOW_PROD_DB: "1",
      };
      runSeed({
        repoRoot,
        env: commandEnv,
        search: false,
        logPath: path.join(runDir, "seed-before.log"),
      });
      receipt.fixtureBefore = queryFixture(cluster.pgBin, mode);
    } else if (mode.startsWith("production")) {
      commandEnv = productionEnvironment(env, invocation, runDir);
    }
    receipt.environmentNames = Object.keys(commandEnv)
      .filter((name) => REPORTABLE_ENV_NAMES.has(name))
      .sort();
    receipt.candidateBeforeCommand = sourceIdentity(repoRoot);
    if (sourceChanged(candidate, receipt.candidateBeforeCommand)) {
      throw new Error(
        `candidate source changed during environment setup (started ${candidate.fingerprintSha256}, before command ${receipt.candidateBeforeCommand.fingerprintSha256})`,
      );
    }
    persist();

    if (requestedSignal) throw new Error(`check cancelled by ${requestedSignal} before command`);

    receipt.commandResult = await runCommand(invocation, {
      repoRoot,
      env: commandEnv,
      onSpawn: (child) => {
        commandChild = child;
      },
    });
    finalCode = receipt.commandResult.code ?? (requestedSignal === "SIGINT" ? 130 : 143);
    if (!receipt.commandResult.processGroupCleanup.stopped && finalCode === 0) finalCode = 1;
    receipt.candidateAfterCommand = sourceIdentity(repoRoot);
    if (sourceChanged(candidate, receipt.candidateAfterCommand)) {
      receipt.sourceDriftError = "candidate source changed while the proof command was running";
      if (finalCode === 0) finalCode = 1;
    }
  } catch (error) {
    receipt.error = error.message;
    finalCode = error?.exitCode ?? 1;
    process.stderr.write(`sc-sprint14-check: ${error.message}\n`);
  } finally {
    if (cluster && ["gate200", "legacy19", "platform19"].includes(mode)) {
      const restoreMode = mode === "platform19" ? "platform19" : mode;
      try {
        const restoreEnv =
          restoreMode === "platform19"
            ? { ...env, DATABASE_URL: databaseUrl(SPRINT14_PLATFORM_DATABASE), HOLO_DANGEROUS_ALLOW_PROD_DB: "1" }
            : localCommandEnvironment(env, restoreMode, runDir, null);
        runSeed({
          repoRoot,
          env: restoreEnv,
          search: restoreMode === "gate200",
          logPath: path.join(runDir, "seed-restore.log"),
        });
      } catch (error) {
        receipt.restoreError = error.message;
        if (finalCode === 0) finalCode = 1;
      }
      try {
        receipt.fixtureAfterRestore = queryFixture(cluster.pgBin, restoreMode);
      } catch (error) {
        receipt.fixtureAfterRestore = { error: error.message };
        if (finalCode === 0) finalCode = 1;
      }
    }

    try {
      receipt.cleanup = await stopHeldHarness(held);
      if (held) receipt.cleanup.devVars = cleanupHarnessDevVars(repoRoot);
      if (
        held &&
        (receipt.cleanup.exit?.code !== 0 ||
          !receipt.cleanup.processGroupCleanup?.stopped ||
          !receipt.cleanup.devVars?.safe ||
          !receipt.cleanup.portsFree)
      ) {
        if (finalCode === 0) finalCode = 1;
      }
    } catch (error) {
      receipt.cleanup = { error: error.message };
      if (finalCode === 0) finalCode = 1;
    }

    if (cluster && ["gate200", "legacy19", "platform19"].includes(mode)) {
      try {
        receipt.fixtureAfterCleanup = queryFixture(cluster.pgBin, mode);
      } catch (error) {
        receipt.fixtureAfterCleanup = { error: error.message };
        if (finalCode === 0) finalCode = 1;
      }
      receipt.postgresCleanup = stopSprint14Postgres(cluster);
      if (!receipt.postgresCleanup.preserved && !receipt.postgresCleanup.stopped && finalCode === 0) {
        finalCode = 1;
      }
    }

    if (requestedSignal) finalCode = requestedSignal === "SIGINT" ? 130 : 143;
    try {
      receipt.candidateAfterCleanup = sourceIdentity(repoRoot);
      if (sourceChanged(candidate, receipt.candidateAfterCleanup)) {
        receipt.sourceDriftError ??= "candidate source changed before cleanup completed";
        if (finalCode === 0) finalCode = 1;
      }
    } catch (error) {
      receipt.sourceIdentityError = error.message;
      if (finalCode === 0) finalCode = 1;
    }
    if (lock) {
      try {
        lock.release();
      } catch (error) {
        receipt.lockReleaseError = error.message;
        if (finalCode === 0) finalCode = 1;
      }
    }
    receipt.finishedAt = new Date().toISOString();
    receipt.outcome = finalCode === 0 ? "passed" : requestedSignal ? "cancelled" : "failed";
    receipt.exitCode = finalCode;
    persist();
    process.stdout.write(`sc-sprint14-check: receipt ${receiptPath}\n`);
  }
  return finalCode;
}

