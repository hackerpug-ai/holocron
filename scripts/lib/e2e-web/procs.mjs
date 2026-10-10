/**
 * WEB-009 process plumbing for the e2e-web harness.
 *
 * Everything here runs against REAL operating-system state: listener sockets
 * (lsof on macOS, /proc/net/tcp on Linux), the /proc + `ps` process table, and
 * real child processes spawned into their own process groups. There is no
 * simulated process state anywhere in this module.
 *
 * Identity rule (inherited from WEB-001's verify-worker-runtime.mjs): the
 * process serving the Worker port must be a `workerd` binary running under a
 * `wrangler` ancestor. A plain static file server, a reverse shell of anything
 * else, or a bare workerd fails this check, so a reachable port is never
 * accepted as proof of Worker identity.
 */

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";

/** All PIDs with a socket in LISTEN state on `port` (macOS lsof, Linux /proc). */
export function listenerPids(port) {
  try {
    const out = execFileSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"], {
      encoding: "utf8",
    });
    return [
      ...new Set(
        out
          .split("\n")
          .map((entry) => entry.trim())
          .filter(Boolean),
      ),
    ].map(Number);
  } catch {
    // Fall through to the /proc/net/tcp scan (Linux without lsof).
  }
  try {
    const inodes = new Set();
    for (const table of ["/proc/net/tcp", "/proc/net/tcp6"]) {
      if (!fs.existsSync(table)) continue;
      const lines = fs.readFileSync(table, "utf8").split("\n").slice(1);
      for (const line of lines) {
        const columns = line.trim().split(/\s+/);
        if (columns.length < 10) continue;
        const localPort = Number.parseInt(columns[1].split(":")[1], 16);
        if (localPort !== port) continue;
        if (columns[3] === "0A") inodes.add(columns[9]);
      }
    }
    if (inodes.size === 0) return [];
    const pids = [];
    for (const entry of fs.readdirSync("/proc")) {
      if (!/^\d+$/.test(entry)) continue;
      const fdDir = `/proc/${entry}/fd`;
      let fds;
      try {
        fds = fs.readdirSync(fdDir);
      } catch {
        continue;
      }
      for (const fd of fds) {
        try {
          const target = fs.readlinkSync(`${fdDir}/${fd}`);
          const match = target.match(/^socket:\[(\d+)\]$/);
          if (match && inodes.has(match[1])) {
            pids.push(Number(entry));
            break;
          }
        } catch {
          // fd vanished between readdir and readlink; ignore.
        }
      }
    }
    return [...new Set(pids)];
  } catch {
    return [];
  }
}

/** {pid, ppid, command} for a PID, or null when it cannot be read. */
export function procInfo(pid) {
  try {
    const out = execFileSync("ps", ["-o", "pid=,ppid=,command=", "-p", String(pid)], {
      encoding: "utf8",
    }).trim();
    const match = out.match(/^(\d+)\s+(\d+)\s+(.*)$/);
    if (!match) return null;
    return { pid: Number(match[1]), ppid: Number(match[2]), command: match[3] };
  } catch {
    return null;
  }
}

/** Absolute current working directory for a PID, or null when unreadable. */
export function processCwd(pid) {
  try {
    const out = execFileSync("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], {
      encoding: "utf8",
    });
    const line = out
      .split("\n")
      .find((entry) => entry.startsWith("n"));
    if (line) return line.slice(1);
  } catch {
    // Fall through to Linux /proc.
  }
  try {
    return fs.realpathSync(`/proc/${pid}/cwd`);
  } catch {
    return null;
  }
}

/** Ancestor chain from `pid` upward (bounded), oldest ancestor first. */
export function processChain(pid, maxDepth = 16) {
  const chain = [];
  let cursor = procInfo(pid);
  for (let depth = 0; cursor && depth < maxDepth; depth += 1) {
    chain.push(cursor);
    if (cursor.ppid <= 1) break;
    cursor = procInfo(cursor.ppid);
  }
  return chain;
}

/** One-line, truncated description of the process directly holding a port. */
export function describeListeners(pids) {
  if (!pids || pids.length === 0) return "none";
  return pids
    .map((pid) => {
      const info = procInfo(pid);
      if (!info) return `pid ${pid} (unreadable)`;
      const command = info.command.replace(/\s+/g, " ").trim();
      return `pid ${pid}: ${command.length > 160 ? `${command.slice(0, 160)}…` : command}`;
    })
    .join(" | ");
}

/**
 * True when some PID in `pids` is a workerd process under a wrangler ancestor.
 * Returns {ok, chain, observed} so callers can print the evidence either way.
 */
export function chainIsWranglerWorkerd(pids) {
  const observed = [];
  for (const pid of pids) {
    observed.push(describeListeners([pid]));
    const chain = processChain(pid);
    const sawWorkerd = chain.some((info) => /workerd/.test(info.command));
    const sawWrangler = chain.some((info) => /wrangler/.test(info.command));
    if (sawWorkerd && sawWrangler) {
      return { ok: true, chain, observed };
    }
  }
  return { ok: false, chain: [], observed };
}

/**
 * Is `pid` alive right now? `kill(pid, 0)` probes existence without signaling.
 * Zombies count as alive here, so callers that need reaping use waitPid.
 */
export function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

/**
 * Spawn a long-lived harness service in its own process group so cleanup can
 * signal the whole tree (the wrangler -> workerd grandchild included) with one
 * negative-PID kill. stdout/stderr stream into the service log file.
 */
export function spawnService({ name, command, args, cwd, env, logFilePath }) {
  const logFd = fs.openSync(logFilePath, "a");
  fs.appendFileSync(
    logFd,
    `\n===== ${new Date().toISOString()} harness starts ${name}: ${command} ${args.join(" ")} =====\n`,
  );
  const child = spawn(command, args, {
    cwd,
    env,
    detached: true,
    stdio: ["ignore", logFd, logFd],
  });
  child.unref();
  fs.closeSync(logFd);
  return { name, pid: child.pid, command: `${command} ${args.join(" ")}`, logFilePath };
}

function signalGroup(pid, signal) {
  try {
    // Negative PID = the whole process group the child leads.
    process.kill(-pid, signal);
    return true;
  } catch {
    // Group already gone.
    try {
      process.kill(pid, signal);
    } catch {
      // Process is gone too.
    }
    return false;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Terminate every tracked service and wait until its PIDs are really gone.
 * SIGTERM first, a short grace period, then SIGKILL for survivors.
 */
export async function shutdownServices(services, { graceMs = 5000 } = {}) {
  const verdicts = [];
  for (const service of services) {
    if (!pidAlive(service.pid)) {
      verdicts.push({ ...service, stopped: true, forced: false });
      continue;
    }
    signalGroup(service.pid, "SIGTERM");
    const deadline = Date.now() + graceMs;
    let stopped = false;
    while (Date.now() < deadline) {
      if (!pidAlive(service.pid)) {
        stopped = true;
        break;
      }
      await sleep(200);
    }
    let forced = false;
    if (!stopped) {
      signalGroup(service.pid, "SIGKILL");
      forced = true;
      await sleep(500);
      stopped = !pidAlive(service.pid);
    }
    verdicts.push({ ...service, stopped, forced });
  }
  return verdicts;
}
