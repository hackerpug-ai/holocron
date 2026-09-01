#!/usr/bin/env node
/**
 * FIX-ASSET-ID-GUARD — Worker→origin wire capture (test fixture, loopback only).
 *
 * A byte-for-byte TCP pass-through inserted between the built Worker and the
 * real platform origin for a test run — the same observation role
 * `packages/web/scripts/verify-origin-boundary.mjs` (WEB-003) gives its
 * capture: "the role cloudflared+Access plays in production". Bytes are
 * forwarded untouched in both directions; the capture ONLY records the
 * request line (`METHOD PATH`) of every request head that is actually
 * forwarded upstream, as one JSON line per request in a run-scoped log file.
 *
 * Why this fixture exists: the platform's `HOLO_ORIGIN_REQUEST_LOG` channel
 * (packages/platform/src/http/origin-request-log.ts) records the
 * `/article/:shareToken` route only — the asset route writes no record — so
 * it cannot observe asset requests and must never be used to claim a zero
 * for them. This capture observes the wire itself; the Playwright spec that
 * consumes its log calibrates it (a known origin request must register)
 * before trusting any count, per the anti-fabrication discipline of
 * `verify-share-token-boundary.mjs`.
 *
 * Usage (operator boots this BEFORE the Worker, which must point
 * ORIGIN_BASE_URL at the capture):
 *
 *   node packages/web/e2e/fixtures/origin-wire-capture.mjs \
 *     --listen 127.0.0.1:14112 \
 *     --upstream 127.0.0.1:14111 \
 *     --log /abs/path/.tmp/FIX-ASSET-ID-GUARD/origin-wire-log.jsonl
 *
 * The log file is truncated at boot (run scope, mirroring
 * `initOriginRequestLog`). No request bodies, headers, or credential values
 * are recorded — request lines only. Loopback binds only; the operator
 * terminates the process after the run.
 */

import { appendFileSync, closeSync, openSync } from "node:fs";
import net from "node:net";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function argValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

function parseHostPort(raw, flag) {
  const lastColon = raw.lastIndexOf(":");
  if (lastColon === -1) throw new Error(`${flag} must be host:port`);
  const host = raw.slice(0, lastColon);
  const port = Number(raw.slice(lastColon + 1));
  if (!host || !Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`${flag} must be host:port, got ${raw}`);
  }
  return { host, port };
}

const listenRaw = argValue("--listen");
const upstreamRaw = argValue("--upstream");
const logRaw = argValue("--log");
if (!listenRaw || !upstreamRaw || !logRaw) {
  console.error(
    "usage: origin-wire-capture.mjs --listen host:port --upstream host:port --log <jsonl path>",
  );
  process.exit(1);
}

const listen = parseHostPort(listenRaw, "--listen");
const upstream = parseHostPort(upstreamRaw, "--upstream");
if (listen.host !== "127.0.0.1" || upstream.host !== "127.0.0.1") {
  console.error(
    "refusing to bind outside 127.0.0.1 (test fixture, loopback only)",
  );
  process.exit(1);
}

const logPath = isAbsolute(logRaw)
  ? logRaw
  : resolve(dirname(fileURLToPath(import.meta.url)), logRaw);

// Run scope: a capture run starts with an empty log (same contract as the
// platform's initOriginRequestLog), so consumers can window by byte offset.
closeSync(openSync(logPath, "w"));

let sequence = 0;

/** One JSONL line per request head actually forwarded upstream. */
function recordRequestHead(requestLine) {
  const parts = requestLine.split(" ");
  sequence += 1;
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    seq: sequence,
    method: parts[0] ?? "",
    path: parts[1] ?? "",
  });
  try {
    appendFileSync(logPath, `${line}\n`, { encoding: "utf8" });
  } catch (error) {
    console.error(
      `[origin-wire-capture] record dropped: ${error?.message ?? String(error)}`,
    );
  }
}

const HEAD_TERMINATOR = "\r\n\r\n";

function handleConnection(client) {
  const upstreamSocket = net.connect(upstream.port, upstream.host);
  let headBuffer = Buffer.alloc(0);

  // Byte-for-byte pass-through in both directions.
  client.pipe(upstreamSocket);
  upstreamSocket.pipe(client);

  // Sniff a copy of the client→upstream stream for request lines only.
  client.on("data", (chunk) => {
    headBuffer = Buffer.concat([headBuffer, chunk]);
    for (;;) {
      const idx = headBuffer.indexOf(HEAD_TERMINATOR);
      if (idx === -1) break;
      const head = headBuffer.subarray(0, idx).toString("latin1");
      const requestLine = head.split("\r\n")[0] ?? "";
      if (requestLine.trim().length > 0) recordRequestHead(requestLine);
      headBuffer = headBuffer.subarray(idx + HEAD_TERMINATOR.length);
    }
  });

  const cleanup = () => {
    upstreamSocket.destroy();
    client.destroy();
  };
  client.on("error", cleanup);
  upstreamSocket.on("error", cleanup);
  client.on("close", cleanup);
  upstreamSocket.on("close", cleanup);
}

const server = net.createServer(handleConnection);

server.listen(listen.port, listen.host, () => {
  console.log(
    `[origin-wire-capture] listening on ${listen.host}:${listen.port} → ${upstream.host}:${upstream.port}, log: ${logPath}`,
  );
});

server.on("error", (error) => {
  console.error(`[origin-wire-capture] ${error.message}`);
  process.exit(1);
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    // Do not wait on in-flight sockets; the operator asked us to stop.
    setTimeout(() => process.exit(0), 250).unref();
  });
}
