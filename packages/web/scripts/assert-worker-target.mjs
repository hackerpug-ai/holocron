#!/usr/bin/env node
/**
 * WEB-009 Worker target identity assertion.
 *
 * Proves that whatever answers a requested base URL is the real Next-on-Workers
 * build — the wrangler-local workerd serving the vinext-built Worker — and not
 * merely something reachable on the port. Two independent facts are required:
 *
 *   1. HTTP fact: the base URL answers a real HTTP response over TCP.
 *   2. Process fact: the socket listening on the URL's port belongs to a
 *      `workerd` process under a `wrangler` ancestor (verified through the
 *      real OS process table, never by trusting a response header).
 *
 * A reachable `python3 -m http.server`, or any other static or substitute
 * server, satisfies fact 1 and fails fact 2 with the named verdict
 * "not a Next-on-Workers build".
 *
 * CLI usage:
 *   node packages/web/scripts/assert-worker-target.mjs <base-url>
 * Exit codes: 0 = target proven, 1 = target rejected, 2 = usage error.
 *
 * Library usage:
 *   import { assertWorkerTarget } from "<repo>/packages/web/scripts/assert-worker-target.mjs";
 *   const verdict = await assertWorkerTarget("http://127.0.0.1:8788");
 *
 * This module is deliberately self-contained (the process-table walk is
 * inlined here, mirroring WEB-001's verify-worker-runtime.mjs) so the web
 * package never imports from the root harness: the dependency direction is
 * harness -> web, never web -> harness.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";

export const NOT_A_WORKER_BUILD = "not a Next-on-Workers build";

/** All PIDs with a socket in LISTEN state on `port` (macOS lsof, Linux /proc). */
function listenerPids(port) {
  try {
    const out = execFileSync(
      "lsof",
      ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"],
      {
        encoding: "utf8",
      },
    );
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
function procInfo(pid) {
  try {
    const out = execFileSync(
      "ps",
      ["-o", "pid=,ppid=,command=", "-p", String(pid)],
      {
        encoding: "utf8",
      },
    ).trim();
    const match = out.match(/^(\d+)\s+(\d+)\s+(.*)$/);
    if (!match) return null;
    return { pid: Number(match[1]), ppid: Number(match[2]), command: match[3] };
  } catch {
    return null;
  }
}

/** One-line, truncated description of the process directly holding a port. */
function describeListeners(pids) {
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
 * Returns {ok, observed} so callers can print the evidence either way.
 */
function chainIsWranglerWorkerd(pids) {
  const observed = [];
  for (const pid of pids) {
    observed.push(describeListeners([pid]));
    const chain = [];
    let cursor = procInfo(pid);
    for (let depth = 0; cursor && depth < 16; depth += 1) {
      chain.push(cursor);
      if (cursor.ppid <= 1) break;
      cursor = procInfo(cursor.ppid);
    }
    const sawWorkerd = chain.some((info) => /workerd/.test(info.command));
    const sawWrangler = chain.some((info) => /wrangler/.test(info.command));
    if (sawWorkerd && sawWrangler) {
      return { ok: true, observed };
    }
  }
  return { ok: false, observed };
}

/**
 * Assert the base URL is served by the real wrangler-local workerd.
 * Returns {ok, httpOk, status, identityOk, listeners, reason}.
 */
export async function assertWorkerTarget(baseUrl, { timeoutMs = 10_000 } = {}) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    return {
      ok: false,
      httpOk: false,
      status: null,
      identityOk: false,
      listeners: [],
      reason: `invalid base URL: ${baseUrl}`,
    };
  }
  const port =
    Number.parseInt(url.port, 10) || (url.protocol === "https:" ? 443 : 80);

  // Fact 1 — real HTTP over TCP.
  let httpOk = false;
  let status = null;
  let httpNote = "";
  try {
    const response = await fetch(url.origin, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    status = response.status;
    httpOk = true;
    httpNote = `GET ${url.origin} -> HTTP ${status}`;
  } catch (error) {
    const cause = error?.cause?.message
      ? ` (cause: ${error.cause.message})`
      : "";
    httpNote = `GET ${url.origin} failed: ${error.message}${cause}`;
  }

  // Fact 2 — the listener is a wrangler-local workerd.
  const pids = listenerPids(port);
  const identity = chainIsWranglerWorkerd(pids);
  const listenerNote = identity.observed.length
    ? identity.observed.join(" | ")
    : "no process is listening on the port";

  if (!httpOk) {
    return {
      ok: false,
      httpOk,
      status,
      identityOk: identity.ok,
      listeners: identity.observed,
      reason: `the target is not answering HTTP: ${httpNote}; listeners: ${listenerNote}`,
    };
  }
  if (!identity.ok) {
    return {
      ok: false,
      httpOk,
      status,
      identityOk: false,
      listeners: identity.observed,
      reason: `${NOT_A_WORKER_BUILD}: ${listenerNote}. A reachable port alone never proves Worker identity.`,
    };
  }
  return {
    ok: true,
    httpOk,
    status,
    identityOk: true,
    listeners: identity.observed,
    reason: `${httpNote}; listener verified as wrangler-local workerd`,
  };
}

function isMainProcess() {
  return (
    process.argv[1] !== undefined &&
    import.meta.url === new URL(`file://${process.argv[1]}`).href
  );
}

if (isMainProcess()) {
  const target = process.argv[2];
  if (!target) {
    process.stderr.write("usage: node assert-worker-target.mjs <base-url>\n");
    process.exit(2);
  }
  const verdict = await assertWorkerTarget(target);
  process.stdout.write(`assert-worker-target: ${target}\n`);
  process.stdout.write(
    `  http: ${verdict.httpOk ? `answered (HTTP ${verdict.status})` : "no answer"}\n`,
  );
  process.stdout.write(
    `  listener: ${verdict.listeners.length ? verdict.listeners.join(" | ") : "none"}\n`,
  );
  if (verdict.ok) {
    process.stdout.write("  verdict: proven Next-on-Workers build\n");
    process.exit(0);
  }
  process.stderr.write(`  verdict: ${verdict.reason}\n`);
  process.exit(1);
}
