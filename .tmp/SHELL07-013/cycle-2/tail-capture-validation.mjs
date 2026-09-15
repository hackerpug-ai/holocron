/**
 * SHELL07-013 cycle-2 validation harness (throwaway, evidence-only).
 *
 * Exercises the SAME capture logic as verify-auth-deployed.mjs openTailSession
 * (spawn `wrangler tail --format json`, string-aware brace-depth extraction of
 * PRETTY-PRINTED multi-line event objects, calibration-proven attach, predicate
 * wait) against the REAL deployed Worker — using only public traffic:
 *   1. calibrate: poll GET /chats until the tail delivers its event
 *   2. fire GET /d/<pinned token> and wait for the matching tail event
 *   3. print the captured event's cpuTime/wallTime (unit evidence)
 *
 * Exit 0 = capture stage proven live. This harness never signs in and never
 * touches auth state.
 */
import { spawn } from "node:child_process";
import path from "node:path";

const ZONE = "https://docs.holocrnlib.com";
const PINNED_TOKEN = "mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328";
const WEB_PACKAGE_DIR = process.argv[2];
if (!WEB_PACKAGE_DIR) {
  console.error("usage: node tail-capture-validation.mjs <packages/web dir>");
  process.exit(2);
}

const child = spawn(
  "npx",
  ["wrangler", "tail", "holocron-web", "--format", "json"],
  { cwd: WEB_PACKAGE_DIR, stdio: ["ignore", "pipe", "pipe"] },
);
let raw = "";
let scanned = 0;
const events = [];
const stderrTail = [];
let extractCompleteObjects = () => {};
extractCompleteObjects = () => {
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
        } catch {
          // skipped
        }
        scanned = i + 1;
        start = -1;
      }
    }
  }
};
child.stdout.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  raw += chunk;
  extractCompleteObjects();
});
child.stderr.setEncoding("utf8");
child.stderr.on("data", (chunk) => {
  for (const line of chunk.split("\n")) if (line.trim()) stderrTail.push(line.trim());
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = (predicate, timeoutMs, label) =>
  new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const match = events.find(predicate);
      if (match) {
        clearInterval(timer);
        resolve(match);
      } else if (Date.now() - startedAt > timeoutMs) {
        clearInterval(timer);
        reject(
          new Error(
            `${label}: 0 matching events after ${Math.round(timeoutMs / 1000)}s (${events.length} seen; stderr: ${stderrTail.slice(-3).join(" | ")})`,
          ),
        );
      }
    }, 250);
  });

const poll = async (p) => {
  const res = await fetch(p, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
  await res.arrayBuffer();
  return res.status;
};

try {
  // 1. Calibrate: prove attach with a cheap public request.
  let polls = 0;
  const startedAt = Date.now();
  for (;;) {
    polls += 1;
    try {
      await poll(`${ZONE}/chats`);
    } catch {}
    const attached = events.some(
      (c) =>
        c?.event?.request?.method === "GET" &&
        String(c?.event?.request?.url ?? "").startsWith(`${ZONE}/chats`),
    );
    if (attached) break;
    if (Date.now() - startedAt > 45_000) {
      throw new Error(`attach: tail never attached (${polls} polls; ${events.length} events)`);
    }
    await sleep(2_500);
  }
  console.log(`attach: calibrated (${polls} poll(s), ${events.length} event(s))`);

  // 2. Fire the pinned document and wait for ITS event.
  const sinceMs = Date.now();
  const status = await poll(`${ZONE}/d/${PINNED_TOKEN}`);
  console.log(`fired: GET /d/<pinned> -> HTTP ${status}`);
  const event = await waitFor(
    (c) =>
      c?.event?.request?.method === "GET" &&
      String(c?.event?.request?.url ?? "").startsWith(`${ZONE}/d/`) &&
      Number(c?.eventTimestamp ?? 0) >= sinceMs - 2_000,
    30_000,
    "pinned-document",
  );
  console.log(
    `captured: cpuTime=${event.cpuTime} wallTime=${event.wallTime} outcome=${event.outcome} scriptName=${event.scriptName}`,
  );
  console.log("tail-capture-validation: PASS");
  process.exitCode = 0;
} catch (error) {
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
} finally {
  try {
    child.kill("SIGTERM");
  } catch {}
  await sleep(300);
}
