/**
 * SHELL07-013 cycle-3 validation harness (throwaway, evidence-only).
 *
 * Validates the cycle-3 sign-in match path end-to-end against the REAL
 * deployed Worker WITHOUT the operator credential:
 *   1. spawn `wrangler tail --format json` + brace-depth scanner (same as
 *      verify-auth-deployed.mjs)
 *   2. calibrate attach with cheap GET /chats polls
 *   3. POST /api/auth/sign-in/email with a THROWAWAY identity (401 — a real
 *      POST event on the real sign-in route; no auth state touched)
 *   4. wait with the EXACT cycle-3 predicate (method POST + url prefix +
 *      eventTimestamp >= sinceMs - 2000) and require a match
 *   5. dump each seen event's diagnostic key-fields (the self-diagnosing
 *      failure output) and measure edge-vs-local clock skew
 *
 * Exit 0 = the cycle-3 predicate matches a real sign-in-route POST event.
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";

const ZONE = "https://docs.holocrnlib.com";
const WEB_PACKAGE_DIR = process.argv[2];
if (!WEB_PACKAGE_DIR) {
  console.error("usage: node tail-match-validation.mjs <packages/web dir>");
  process.exit(2);
}

const child = spawn("npx", ["wrangler", "tail", "holocron-web", "--format", "json"], {
  cwd: WEB_PACKAGE_DIR,
  stdio: ["ignore", "pipe", "pipe"],
});
let raw = "";
let scanned = 0;
const events = [];
const extract = () => {
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = scanned; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === "}") {
      if (depth === 0) continue;
      depth -= 1;
      if (depth === 0 && start !== -1) {
        try {
          events.push(JSON.parse(raw.slice(start, i + 1)));
        } catch {}
        scanned = i + 1;
        start = -1;
      }
    }
  }
};
child.stdout.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  raw += chunk;
  extract();
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The EXACT self-diagnosing dump shipped in verify-auth-deployed.mjs. */
function describeSeenEvents(events) {
  if (events.length === 0) return "  (no events arrived at all)";
  return events
    .slice(0, 6)
    .map((event, index) => {
      const request = event?.event?.request ?? {};
      const status = event?.event?.response?.status;
      const ts = Number(event?.eventTimestamp);
      const tsText =
        Number.isFinite(ts) && ts > 0
          ? `${ts} (${new Date(ts).toISOString()})`
          : "(absent)";
      return `  [${index}] ${request.method ?? "?"} ${request.url ?? "(no url)"} status=${status ?? "?"} ts=${tsText} outcome=${event?.outcome ?? "?"} cpuTime=${event?.cpuTime ?? "?"}`;
    })
    .join("\n");
}

try {
  // 1. Calibrate attach.
  let polls = 0;
  const attachStart = Date.now();
  for (;;) {
    polls += 1;
    try {
      const res = await fetch(`${ZONE}/chats`, {
        redirect: "manual",
        signal: AbortSignal.timeout(20_000),
      });
      await res.arrayBuffer();
    } catch {}
    const attached = events.some(
      (c) =>
        c?.event?.request?.method === "GET" &&
        String(c?.event?.request?.url ?? "").startsWith(`${ZONE}/chats`),
    );
    if (attached) break;
    if (Date.now() - attachStart > 45_000) {
      throw new Error(`attach: tail never attached (${polls} polls)`);
    }
    await sleep(2_500);
  }
  console.log(`attach: calibrated (${polls} poll(s))`);

  // 2. Real POST on the sign-in route with a throwaway identity.
  const sinceMs = Date.now();
  const res = await fetch(`${ZONE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ZONE },
    body: JSON.stringify({
      name: "Cycle3 Probe",
      email: `cycle3-probe-${crypto.randomUUID()}@probe.invalid`,
      password: crypto.randomBytes(24).toString("base64url"),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  await res.text();
  console.log(`fired: POST /api/auth/sign-in/email -> HTTP ${res.status}`);

  // 3. The EXACT cycle-3 predicate (timestamp guard included).
  const predicate = (candidate) =>
    candidate?.event?.request?.method === "POST" &&
    String(candidate?.event?.request?.url ?? "").startsWith(
      `${ZONE}/api/auth/sign-in/email`,
    ) &&
    Number(candidate?.eventTimestamp ?? 0) >= sinceMs - 2000;

  const startedAt = Date.now();
  let match = null;
  for (;;) {
    match = events.find(predicate);
    if (match) break;
    if (Date.now() - startedAt > 60_000) {
      console.error(`FAIL: 0 matching events — seen:\n${describeSeenEvents(events)}`);
      process.exitCode = 1;
      break;
    }
    await sleep(250);
  }

  if (match) {
    const skewSec = (Number(match.eventTimestamp) - sinceMs) / 1000;
    console.log(
      `matched: method=${match.event.request.method} url=${match.event.request.url} status=${match.event?.response?.status} cpuTime=${match.cpuTime} wallTime=${match.wallTime}`,
    );
    console.log(`clock: edge eventTimestamp minus local fire time = ${skewSec.toFixed(1)}s`);
    console.log("seen-events dump (self-diagnosing output, first 6):");
    console.log(describeSeenEvents(events));
    console.log("tail-match-validation: PASS");
    process.exitCode = 0;
  }
} catch (error) {
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
} finally {
  try {
    child.kill("SIGTERM");
  } catch {}
  await sleep(300);
}
