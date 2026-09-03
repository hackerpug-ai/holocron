#!/usr/bin/env node
/**
 * WEB-001 Worker runtime verifier.
 *
 * Asserts that a REAL local workerd — started by `pnpm --filter @holocron/web dev:worker`
 * (`wrangler dev --local`) and serving the vinext-built Worker — answers real HTTP
 * requests on 127.0.0.1:8788. Every request in this script is a genuine TCP fetch against
 * that port: no mocked fetch, no static file server, and no canned responses. Each case
 * also verifies the process actually listening on the port is a workerd spawned by
 * wrangler (`worker: wrangler-local`), so substituting any other server on the port fails
 * the verification.
 *
 * Cases:
 *   public-200          GET /d/share-e2e-figures        -> HTTP 200
 *   html-response       GET /d/share-e2e-figures        -> 200 + text/html document body
 *   missing-static-404  GET /_next/not-a-real-asset.js  -> HTTP 404
 *
 * Exit codes: 0 = case passed, 1 = case failed, 2 = usage error.
 *
 * Usage: node packages/web/scripts/verify-worker-runtime.mjs --case <case>
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";

const WORKER_URL = (
  process.env.VERIFY_WORKER_URL ?? "http://127.0.0.1:8788"
).replace(/\/+$/, "");
const PARSED_WORKER = new URL(WORKER_URL);
const PORT = Number(
  PARSED_WORKER.port || (PARSED_WORKER.protocol === "https:" ? 443 : 80),
);
const BASE_URL = WORKER_URL;
const PUBLIC_READER_PATH = "/d/share-e2e-figures";
const MISSING_STATIC_PATH = "/_next/not-a-real-asset.js";

const CASES = ["public-200", "html-response", "missing-static-404"];

function print(line) {
  process.stdout.write(`${line}\n`);
}

function printError(line) {
  process.stderr.write(`${line}\n`);
}

/** All PIDs with a socket in LISTEN state on `port` (macOS via lsof, Linux via /proc). */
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
        const state = columns[3];
        if (localPort === port && state === "0A") inodes.add(columns[9]);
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

/**
 * Verify the process listening on PORT is a workerd under a wrangler process.
 * Returns the observed process chain, or throws with the reason it is not.
 */
function verifyWranglerLocalWorkerd() {
  const pids = listenerPids(PORT);
  if (pids.length === 0) {
    throw new Error(
      `no process is listening on port ${PORT} — start the real Worker first: ` +
        `pnpm --filter @holocron/web dev:worker`,
    );
  }
  for (const pid of pids) {
    const chain = [];
    let cursor = procInfo(pid);
    let sawWorkerd = false;
    let sawWrangler = false;
    for (let depth = 0; cursor && depth < 16; depth += 1) {
      chain.push(cursor);
      if (/workerd/.test(cursor.command)) sawWorkerd = true;
      if (/wrangler/.test(cursor.command)) sawWrangler = true;
      if (cursor.ppid <= 1) break;
      cursor = procInfo(cursor.ppid);
    }
    if (sawWorkerd && sawWrangler) {
      return chain.map((info) => `pid ${info.pid}: ${info.command}`);
    }
  }
  const observed = pids
    .map((pid) => procInfo(pid)?.command ?? `pid ${pid} (unreadable)`)
    .join("; ");
  throw new Error(
    `the process listening on port ${PORT} is not a wrangler-local workerd ` +
      `(observed: ${observed}). A static server or any substitute fails this verification.`,
  );
}

/** Real HTTP over TCP to the local workerd. No mocks. */
async function fetchReal(path) {
  return fetch(BASE_URL + path, {
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
    headers: { "user-agent": "verify-worker-runtime/1.0" },
  });
}

function describeFetchError(error) {
  const cause =
    error instanceof Error && error.cause instanceof Error
      ? error.cause.message
      : "";
  return cause ? `${error.message} (cause: ${cause})` : String(error);
}

/**
 * Probe the network surface first, then gate on the workerd identity.
 * Both facts are always reported before the verdict so failures are attributable.
 */
async function runCase(name) {
  print(`case: ${name}`);
  print(`target base: ${BASE_URL}`);

  let networkOk = true;
  try {
    if (name === "public-200") {
      const response = await fetchReal(PUBLIC_READER_PATH);
      print(`GET ${PUBLIC_READER_PATH}`);
      print(`url: ${BASE_URL}${PUBLIC_READER_PATH}`);
      print(`HTTP ${response.status}`);
      if (response.status !== 200) {
        printError(
          `FAIL ${name}: expected HTTP 200 for ${PUBLIC_READER_PATH}, got ${response.status}`,
        );
        networkOk = false;
      }
    } else if (name === "html-response") {
      const response = await fetchReal(PUBLIC_READER_PATH);
      print(`GET ${PUBLIC_READER_PATH}`);
      print(`status: ${response.status}`);
      const contentType = response.headers.get("content-type") ?? "";
      print(`content-type: ${contentType}`);
      if (response.status !== 200) {
        printError(`FAIL ${name}: expected status 200, got ${response.status}`);
        networkOk = false;
      } else if (!contentType.toLowerCase().startsWith("text/html")) {
        printError(
          `FAIL ${name}: expected content-type text/html, got "${contentType}"`,
        );
        networkOk = false;
      } else {
        const body = await response.text();
        print(`body: ${body.length} bytes`);
        if (body.length === 0) {
          printError(
            `FAIL ${name}: body is empty — the server returned no document`,
          );
          networkOk = false;
        } else if (!/<html[\s>]/i.test(body)) {
          printError(`FAIL ${name}: response body is not an HTML document`);
          networkOk = false;
        }
      }
    } else if (name === "missing-static-404") {
      const response = await fetchReal(MISSING_STATIC_PATH);
      print(`GET ${MISSING_STATIC_PATH}`);
      print(`status: ${response.status}`);
      if (response.status !== 404) {
        printError(
          `FAIL ${name}: expected status 404 for ${MISSING_STATIC_PATH}, got ${response.status}`,
        );
        networkOk = false;
      }
    } else {
      printError(`FAIL ${name}: unknown case`);
      return false;
    }
  } catch (error) {
    printError(
      `FAIL ${name}: request to ${BASE_URL} failed — ${describeFetchError(error)}`,
    );
    networkOk = false;
  }

  let identityOk = true;
  try {
    const workerChain = verifyWranglerLocalWorkerd();
    print("worker: wrangler-local");
    for (const entry of workerChain) print(`  ${entry}`);
  } catch (error) {
    printError(
      `FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`,
    );
    identityOk = false;
  }

  if (networkOk && identityOk) {
    print(`PASS ${name}`);
    return true;
  }
  return false;
}

function main() {
  const argv = process.argv.filter((token) => token !== "--");
  const flagIndex = argv.indexOf("--case");
  const name = flagIndex !== -1 ? argv[flagIndex + 1] : undefined;
  if (
    !name ||
    !CASES.includes(name) ||
    argv[flagIndex + 2] !== undefined
  ) {
    printError(
      `Usage: node packages/web/scripts/verify-worker-runtime.mjs --case <${CASES.join("|")}>`,
    );
    process.exit(2);
  }
  runCase(name).then((passed) => {
    process.exit(passed ? 0 : 1);
  });
}

main();
