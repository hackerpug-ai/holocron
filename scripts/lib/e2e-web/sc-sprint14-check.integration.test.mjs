import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  cleanupHarnessDevVars,
  parseSprint14Invocation,
  sourceIdentity,
  stopHeldHarness,
} from "./sc-sprint14-check.mjs";
import { provisioningBody } from "./devvars.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..", "..");
const WRAPPER = path.join(REPO_ROOT, "scripts", "sc-sprint14-check.mjs");

function runWrapper(args, { root, cwd = REPO_ROOT, env = {}, signal } = {}) {
  const child = spawn(process.execPath, [WRAPPER, ...args], {
    cwd,
    env: {
      ...process.env,
      ...env,
      ...(root ? { SC_SPRINT14_CHECK_ROOT: root } : {}),
    },
    signal,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const completed = new Promise((resolve) => {
    child.once("exit", (code, childSignal) => resolve({ code, signal: childSignal, stdout, stderr }));
  });
  return { child, completed, stdout: () => stdout, stderr: () => stderr };
}

async function waitForFile(file, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`timed out waiting for ${file}`);
}

async function waitForOutput(run, pattern, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const current = `${run.stdout?.() ?? ""}\n${run.stderr?.() ?? ""}`;
    if (pattern.test(current)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`timed out waiting for output ${pattern}`);
}

test("parses the native task id and preserves the command argv exactly", () => {
  assert.deepEqual(
    parseSprint14Invocation([
      "s14v3-design-001",
      "--",
      process.execPath,
      "-e",
      "process.exit(7)",
    ]),
    {
      taskId: "s14v3-design-001",
      command: process.execPath,
      args: ["-e", "process.exit(7)"],
    },
  );
  assert.throws(
    () => parseSprint14Invocation(["s14v3-design-001", process.execPath]),
    /literal -- separator/,
  );
});

test("two real wrapper processes serialize on one shared host lock", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-serialize-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const first = runWrapper(
    [
      "s14v3-design-001",
      "--",
      process.execPath,
      "-e",
      "setTimeout(() => process.exit(0), 1200)",
    ],
    { root },
  );
  await waitForFile(path.join(root, "check-lock"));

  const started = Date.now();
  const second = runWrapper(["s14v3-design-001", "--", process.execPath, "-e", "process.exit(0)"], {
    root,
  });
  const [firstResult, secondResult] = await Promise.all([first.completed, second.completed]);

  assert.equal(firstResult.code, 0, firstResult.stderr);
  assert.equal(secondResult.code, 0, secondResult.stderr);
  assert.ok(Date.now() - started >= 900, `second wrapper did not wait: ${Date.now() - started}ms`);
  assert.match(secondResult.stdout, /waiting for owned active check/);
  assert.equal(fs.existsSync(path.join(root, "check-lock")), false);
});

test("concurrent starters publish one complete owner and all serialize without false refusals", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-concurrent-start-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const runs = Array.from({ length: 12 }, () =>
    runWrapper(
      [
        "s14v3-design-001",
        "--",
        process.execPath,
        "-e",
        "setTimeout(() => process.exit(0), 40)",
      ],
      { root },
    ),
  );
  const results = await Promise.all(runs.map((run) => run.completed));

  for (const result of results) {
    assert.equal(result.code, 0, `${result.stdout}\n${result.stderr}`);
    assert.doesNotMatch(result.stderr, /unknown lock owner|Cannot access 'owner'/);
  }
  assert.equal(fs.existsSync(path.join(root, "check-lock")), false);
  assert.equal(fs.readdirSync(path.join(root)).some((name) => name.startsWith(".check-lock.pending-")), false);
});

test("an unknown lock owner is refused without signaling its live process", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-unknown-"));
  const lockPath = path.join(root, "check-lock");
  const unrelated = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
  });
  t.after(() => {
    try {
      unrelated.kill("SIGTERM");
    } catch {}
    fs.rmSync(root, { recursive: true, force: true });
  });
  fs.writeFileSync(
    lockPath,
    JSON.stringify({ version: 1, kind: "foreign", pid: unrelated.pid }),
  );

  const run = runWrapper(["s14v3-design-001", "--", process.execPath, "-e", "process.exit(0)"], {
    root,
  });
  const result = await run.completed;
  assert.equal(result.code, 2);
  assert.match(result.stderr, /unknown lock owner/);
  assert.doesNotThrow(() => process.kill(unrelated.pid, 0));
});

test("an unknown empty lock directory is preserved and refused", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-empty-owner-"));
  const lockPath = path.join(root, "check-lock");
  fs.mkdirSync(lockPath);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = runWrapper(["s14v3-design-001", "--", process.execPath, "-e", "process.exit(0)"], {
    root,
  });
  const result = await run.completed;
  assert.equal(result.code, 2, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stderr, /unknown lock owner/);
  assert.equal(fs.lstatSync(lockPath).isDirectory(), true);
});

test("a recognized dead owner is refused without automatic stale-lock deletion", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-stale-"));
  const lockPath = path.join(root, "check-lock");
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(
    lockPath,
    JSON.stringify({
      version: 1,
      kind: "holocron-sprint14-check",
      token: "1234567890abcdef",
      pid: 2_000_000_000,
      processStartedAt: "Thu Jan  1 00:00:00 1970",
      taskId: "s14v3-design-001",
      repoRoot: REPO_ROOT,
      scriptPath: WRAPPER,
    }),
  );

  const run = runWrapper(["s14v3-design-001", "--", process.execPath, "-e", "process.exit(0)"], {
    root,
  });
  const result = await run.completed;
  assert.equal(result.code, 2, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stderr, /stale owned lock/);
  assert.equal(fs.existsSync(lockPath), true, "wrapper automatically deleted a stale lock");
});

test("SIGTERM cancels the real command, removes the owned lock, and exits 143", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-cancel-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const run = runWrapper(
    ["s14v3-design-001", "--", process.execPath, "-e", "setInterval(() => {}, 1000)"],
    { root },
  );
  await waitForFile(path.join(root, "check-lock"));
  run.child.kill("SIGTERM");
  const result = await run.completed;
  assert.equal(result.code, 143, `${result.stdout}\n${result.stderr}`);
  assert.equal(fs.existsSync(path.join(root, "check-lock")), false);
});

test("SIGTERM while waiting never acquires the lock or starts the queued command", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-wait-cancel-"));
  const marker = path.join(root, "queued-command-ran");
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const owner = runWrapper(
    ["s14v3-design-001", "--", process.execPath, "-e", "setTimeout(() => process.exit(0), 1800)"],
    { root },
  );
  await waitForFile(path.join(root, "check-lock"));
  const waiter = runWrapper(
    [
      "s14v3-design-001",
      "--",
      process.execPath,
      "-e",
      `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "ran")`,
    ],
    { root },
  );
  await waitForOutput(waiter, /waiting for owned active check/);
  waiter.child.kill("SIGTERM");
  const waiterResult = await waiter.completed;
  assert.equal(waiterResult.code, 143, `${waiterResult.stdout}\n${waiterResult.stderr}`);
  assert.equal(fs.existsSync(marker), false, "cancelled waiter executed its queued command");
  const ownerResult = await owner.completed;
  assert.equal(ownerResult.code, 0, ownerResult.stderr);
});

test("missing shared root and unknown task ids fail before running a command", async () => {
  const missing = runWrapper([
    "s14v3-design-001",
    "--",
    process.execPath,
    "-e",
    "process.exit(0)",
  ]);
  const missingResult = await missing.completed;
  assert.equal(missingResult.code, 2);
  assert.match(missingResult.stderr, /SC_SPRINT14_CHECK_ROOT is required/);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-task-"));
  try {
    const unknown = runWrapper(["not-a-task", "--", process.execPath, "-e", "process.exit(0)"], {
      root,
    });
    const unknownResult = await unknown.completed;
    assert.equal(unknownResult.code, 2);
    assert.match(unknownResult.stderr, /unknown Sprint 14 task id/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("edge verification refuses deploy-capable commands before production access", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-edge-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = runWrapper(
    [
      "s14v3-edge-001",
      "--",
      "node",
      "packages/web/e2e/sprint-14/edge14-deploy-live.test.mjs",
    ],
    { root, env: { HOLO_DEPLOY_LIVE: "1" } },
  );
  const result = await run.completed;
  assert.equal(result.code, 2);
  assert.match(result.stderr, /deploy-capable.*refused/);

  const intended = runWrapper(
    [
      "s14v3-edge-001",
      "--",
      "bun",
      "test",
      "packages/web/e2e/sprint-14/edge14-verify-live.test.mjs",
    ],
    { root, env: { HOLO_DEPLOY_LIVE: "1" } },
  );
  const intendedResult = await intended.completed;
  assert.equal(intendedResult.code, 2);
  assert.match(intendedResult.stderr, /verification-only deployment lane is missing/);
  assert.doesNotMatch(intendedResult.stderr, /deploy-capable.*refused/);
});

test("candidate identity changes when an untracked source file changes", (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-source-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["config", "user.email", "s14-check@holocron.local"], { cwd: repo });
  execFileSync("git", ["config", "user.name", "Sprint 14 Check"], { cwd: repo });
  fs.writeFileSync(path.join(repo, "tracked.txt"), "base\n");
  execFileSync("git", ["add", "tracked.txt"], { cwd: repo });
  execFileSync("git", ["commit", "-qm", "base"], { cwd: repo });
  const source = path.join(repo, "new-task.mjs");
  fs.writeFileSync(source, "export const version = 1;\n");
  const first = sourceIdentity(repo);
  fs.writeFileSync(source, "export const version = 2;\n");
  const second = sourceIdentity(repo);
  assert.notEqual(first.fingerprintSha256, second.fingerprintSha256);
  assert.deepEqual(first.changedPaths, ["new-task.mjs"]);
});

test("candidate identity hashes renamed tracked files by their actual NUL-safe paths", (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-renamed-source-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["config", "user.email", "s14-check@holocron.local"], { cwd: repo });
  execFileSync("git", ["config", "user.name", "Sprint 14 Check"], { cwd: repo });
  fs.writeFileSync(path.join(repo, "before name.mjs"), "export const answer = 1;\n");
  execFileSync("git", ["add", "before name.mjs"], { cwd: repo });
  execFileSync("git", ["commit", "-qm", "base"], { cwd: repo });
  execFileSync("git", ["mv", "before name.mjs", "after name.mjs"], { cwd: repo });
  fs.writeFileSync(path.join(repo, "after name.mjs"), "export const answer = 2;\n");
  const first = sourceIdentity(repo);
  fs.writeFileSync(path.join(repo, "after name.mjs"), "export const answer = 3;\n");
  const second = sourceIdentity(repo);

  assert.notEqual(first.fingerprintSha256, second.fingerprintSha256);
  assert.deepEqual(first.changedPaths, ["after name.mjs", "before name.mjs"]);
});

test("source drift while waiting for the shared lock is refused before the queued command", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-source-wait-"));
  const marker = path.join(root, "queued-command-ran");
  const sourceProbe = path.join(REPO_ROOT, `s14-source-drift-${process.pid}-${Date.now()}.mjs`);
  t.after(() => {
    fs.rmSync(sourceProbe, { force: true });
    fs.rmSync(root, { recursive: true, force: true });
  });
  const owner = runWrapper(
    ["s14v3-design-001", "--", process.execPath, "-e", "setTimeout(() => process.exit(0), 1200)"],
    { root },
  );
  await waitForFile(path.join(root, "check-lock"));
  const waiter = runWrapper(
    [
      "s14v3-design-001",
      "--",
      process.execPath,
      "-e",
      `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "ran")`,
    ],
    { root },
  );
  await waitForOutput(waiter, /waiting for owned active check/);
  fs.writeFileSync(sourceProbe, "export const changed = true;\n");

  const [ownerResult, waiterResult] = await Promise.all([owner.completed, waiter.completed]);
  assert.equal(ownerResult.code, 1, `${ownerResult.stdout}\n${ownerResult.stderr}`);
  assert.match(ownerResult.stdout, /receipt/);
  assert.equal(waiterResult.code, 1, `${waiterResult.stdout}\n${waiterResult.stderr}`);
  assert.match(waiterResult.stderr, /candidate source changed while waiting/);
  assert.equal(fs.existsSync(marker), false);
});

test("receipts keep command values secret and initialize the shared root marker", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-receipt-"));
  const sentinel = "never-write-this-command-value";
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = runWrapper(
    ["s14v3-design-001", "--", process.execPath, "-e", `if (process.argv[1] !== ${JSON.stringify(sentinel)}) process.exit(9)`, sentinel],
    { root },
  );
  const result = await run.completed;
  assert.equal(result.code, 0, `${result.stdout}\n${result.stderr}`);
  assert.equal(fs.existsSync(path.join(root, ".sc-sprint14-check-root.json")), true);
  const receipts = fs.readdirSync(path.join(root, "receipts"));
  assert.equal(receipts.length, 1);
  const body = fs.readFileSync(path.join(root, "receipts", receipts[0], "receipt.json"), "utf8");
  assert.doesNotMatch(body, new RegExp(sentinel));
  const parsed = JSON.parse(body);
  assert.equal(parsed.command.argvCount, 3);
  assert.match(parsed.command.argvSha256, /^[a-f0-9]{64}$/);
});

test("a missing executable produces a failed receipt and releases the owned lock", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-missing-exec-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = runWrapper(
    ["s14v3-design-001", "--", path.join(root, "does-not-exist")],
    { root },
  );
  const result = await run.completed;
  assert.equal(result.code, 1, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stderr, /ENOENT/);
  assert.equal(fs.existsSync(path.join(root, "check-lock")), false);
  const receiptDirs = fs.readdirSync(path.join(root, "receipts"));
  const receipt = JSON.parse(
    fs.readFileSync(path.join(root, "receipts", receiptDirs[0], "receipt.json"), "utf8"),
  );
  assert.equal(receipt.outcome, "failed");
  assert.equal(receipt.exitCode, 1);
});

test("command completion terminates descendants left in its owned process group", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-descendant-"));
  const pidFile = path.join(root, "descendant.pid");
  let descendantPid = null;
  t.after(() => {
    if (descendantPid) {
      try {
        process.kill(descendantPid, "SIGKILL");
      } catch {}
    }
    fs.rmSync(root, { recursive: true, force: true });
  });
  const script = [
    'const { spawn } = require("node:child_process")',
    'const fs = require("node:fs")',
    'const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" })',
    `fs.writeFileSync(${JSON.stringify(pidFile)}, String(child.pid))`,
    "child.unref()",
  ].join(";");
  const run = runWrapper(["s14v3-design-001", "--", process.execPath, "-e", script], { root });
  const result = await run.completed;
  assert.equal(result.code, 0, `${result.stdout}\n${result.stderr}`);
  descendantPid = Number(fs.readFileSync(pidFile, "utf8"));
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.throws(() => process.kill(descendantPid, 0), /ESRCH/);
  descendantPid = null;
  const receiptDir = fs.readdirSync(path.join(root, "receipts"))[0];
  const receipt = JSON.parse(fs.readFileSync(path.join(root, "receipts", receiptDir, "receipt.json"), "utf8"));
  assert.equal(receipt.commandResult.processGroupCleanup.stopped, true);
});

test("held harness cleanup force-stops and joins a harness that ignores graceful shutdown", async (t) => {
  const child = spawn(
    process.execPath,
    ["-e", "process.on('SIGTERM', () => {}); process.stdin.resume(); setInterval(() => {}, 1000)"],
    { detached: true, stdio: ["pipe", "pipe", "pipe"] },
  );
  let closed = false;
  t.after(() => {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {}
  });
  await new Promise((resolve) => child.once("spawn", resolve));

  const result = await stopHeldHarness(
    { child, services: [], closeLog: () => { closed = true; } },
    { gracefulMs: 50, termMs: 50, groupGraceMs: 50, joinMs: 500 },
  );

  assert.equal(result.processGroupCleanup.stopped, true);
  assert.equal(result.processGroupCleanup.forced, true);
  assert.notEqual(result.exit, null);
  assert.equal(closed, true);
  assert.throws(() => process.kill(child.pid, 0), /ESRCH/);
});

test("abrupt harness cleanup removes only recognized run-scoped Worker bindings", (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "s14-check-dev-vars-"));
  const webDir = path.join(repo, "packages", "web");
  const devVars = path.join(webDir, ".dev.vars");
  fs.mkdirSync(webDir, { recursive: true });
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));

  fs.writeFileSync(devVars, provisioningBody("http://127.0.0.1:14113"));
  const removed = cleanupHarnessDevVars(repo);
  assert.equal(removed.safe, true);
  assert.equal(removed.removed, true);
  assert.equal(fs.existsSync(devVars), false);

  fs.writeFileSync(devVars, "OPERATOR_OWNED=true\n");
  const preserved = cleanupHarnessDevVars(repo);
  assert.equal(preserved.safe, false);
  assert.equal(preserved.removed, false);
  assert.equal(fs.readFileSync(devVars, "utf8"), "OPERATOR_OWNED=true\n");
});
