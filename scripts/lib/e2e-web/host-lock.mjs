import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

function cancellationError() {
  const error = new Error("check cancelled while waiting for the shared owner lock");
  error.code = "ABORT_ERR";
  return error;
}

function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(cancellationError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(cancellationError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function processIdentity(pid) {
  try {
    const output = execFileSync(
      "ps",
      ["-o", "lstart=", "-o", "command=", "-p", String(pid)],
      { encoding: "utf8", timeout: 5_000 },
    ).trim();
    if (!output) return null;
    const match = output.match(/^(.{24})\s+(.*)$/s);
    if (!match) return null;
    return { startedAt: match[1].trim(), command: match[2].trim() };
  } catch {
    return null;
  }
}

function readOwner(lockPath) {
  try {
    return JSON.parse(fs.readFileSync(lockPath, "utf8"));
  } catch {
    return null;
  }
}

function knownOwner(owner) {
  if (
    owner?.version !== 1 ||
    owner?.kind !== "holocron-sprint14-check" ||
    !Number.isInteger(owner?.pid) ||
    owner.pid <= 1 ||
    typeof owner?.processStartedAt !== "string" ||
    typeof owner?.scriptPath !== "string" ||
    path.basename(owner.scriptPath) !== "sc-sprint14-check.mjs" ||
    typeof owner?.token !== "string" ||
    owner.token.length < 16
  ) {
    return { known: false, active: false, detail: "owner record shape is not recognized" };
  }
  const identity = processIdentity(owner.pid);
  if (!identity) return { known: true, active: false, detail: `recorded pid ${owner.pid} is not active` };
  const commandMatches =
    identity.command.includes(owner.scriptPath) ||
    identity.command.includes(path.basename(owner.scriptPath));
  if (identity.startedAt !== owner.processStartedAt || !commandMatches) {
    return {
      known: false,
      active: true,
      detail: `pid ${owner.pid} is live but its start identity or command does not match the owner record`,
    };
  }
  return { known: true, active: true, detail: `pid ${owner.pid} (${owner.taskId})` };
}

export async function acquireHostLock({
  root,
  taskId,
  repoRoot,
  scriptPath,
  timeoutMs = 900_000,
  pollMs = 500,
  onWait = () => {},
  signal,
}) {
  const lockPath = path.join(root, "check-lock");
  const deadline = Date.now() + timeoutMs;
  let announcedOwner = null;
  const identity = processIdentity(process.pid);
  if (!identity) throw new Error("cannot read this wrapper process identity");
  const owner = {
    version: 1,
    kind: "holocron-sprint14-check",
    token: randomUUID(),
    pid: process.pid,
    processStartedAt: identity.startedAt,
    taskId,
    repoRoot,
    scriptPath,
    acquiredAt: new Date().toISOString(),
  };
  for (;;) {
    if (signal?.aborted) throw cancellationError();
    const stagingPath = path.join(root, `.check-lock.pending-${owner.token}.json`);
    try {
      fs.writeFileSync(stagingPath, `${JSON.stringify(owner, null, 2)}\n`, {
        mode: 0o600,
        flag: "wx",
      });
      if (signal?.aborted) {
        fs.unlinkSync(stagingPath);
        throw cancellationError();
      }
      fs.linkSync(stagingPath, lockPath);
      fs.unlinkSync(stagingPath);
      let released = false;
      const acquired = {
        owner,
        lockPath,
        release() {
          if (released) return;
          const current = readOwner(lockPath);
          if (!current || current.token !== owner.token) {
            throw new Error(`refusing to release ${lockPath}: owner token changed`);
          }
          fs.unlinkSync(lockPath);
          released = true;
        },
      };
      if (signal?.aborted) {
        acquired.release();
        throw cancellationError();
      }
      return acquired;
    } catch (error) {
      try {
        fs.unlinkSync(stagingPath);
      } catch (cleanupError) {
        if (cleanupError?.code !== "ENOENT") throw cleanupError;
      }
      if (error?.code !== "EEXIST") throw error;
    }

    const observedOwner = readOwner(lockPath);
    if (!observedOwner && !fs.existsSync(lockPath)) {
      continue;
    }
    const verdict = knownOwner(observedOwner);
    if (!verdict.known) {
      const error = new Error(
        `unknown lock owner at ${lockPath}: ${verdict.detail}; refusing without signaling any process`,
      );
      error.exitCode = 2;
      throw error;
    }
    if (!verdict.active) {
      const error = new Error(
        `stale owned lock at ${lockPath}: ${verdict.detail}; refusing automatic reaping so a concurrent live owner cannot be deleted`,
      );
      error.exitCode = 2;
      throw error;
    }
    if (Date.now() >= deadline) {
      const error = new Error(
        `timed out after ${timeoutMs}ms waiting for owned active check ${verdict.detail}`,
      );
      error.exitCode = 2;
      throw error;
    }
    const ownerKey = `${observedOwner.pid}:${observedOwner.processStartedAt}`;
    if (ownerKey !== announcedOwner) {
      announcedOwner = ownerKey;
      onWait(`waiting for owned active check ${verdict.detail}`);
    }
    await sleep(pollMs, signal);
  }
}

