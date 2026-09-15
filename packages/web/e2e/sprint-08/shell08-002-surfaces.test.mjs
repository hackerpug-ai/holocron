// SHELL08-002 — surfaces lane: probe-first /library, honest /chats, real
// in-place retry, and the distinct unauthorized render, driven against the
// HELD harness stack (the AC fixtures' verification service).
//
// The held stack (booted by the operator before this lane runs):
//   DATABASE_URL=<private cluster> \
//   E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 \
//   pnpm e2e:web --hold
// which cold-boots the real seed (documents=19), the vinext Worker build,
// the wrangler-local workerd on 8788, the Worker→origin wire capture, and
// the real D1 operator credential — and HOLDS it while this lane runs.
// The Hono origin is the operator-started external fixture (recipe in the
// task's full_corpus_held_stack record), its pid in /tmp/s08-origin.pid.
//
// Per-failure transports are REAL, never mocked (the task's NEVER list):
//  - the black-hole leg SIGTERMs the real origin and binds a real TCP
//    listener on the SAME 14112 port that accepts and never answers (the
//    task fixture's black_hole_origin_stack transport; the harness's
//    external-mode health gate refuses a never-answering origin at boot, so
//    the recorded deviation is: boot healthy first, swap after ready —
//    the worker→wire→origin chain cannot tell the difference),
//  - the auth_failed leg runs against the worker REPOINTED at the real
//    deployed Cloudflare Access zone (auth_failed_zone_worker) — this file
//    must be run with SHELL08_002_ZONE_LEG=1 for AC-4 so the AC never
//    mistakes the healthy-origin stack for the zone stack; the leg then
//    re-proves the zone's live 403 text/html in the same run, so the
//    mapping is never green on a mock.
//
// Sign-in is real transport only: curl POSTs the real /api/auth sign-in
// endpoint and lets Set-Cookie populate the jar (-c from a 0-cookie
// context). No cookie injection anywhere (the banned pattern).
//
// AC-3's browser-click proof rides this lane's real chromium leg; the
// locked flow-1 run_cmd remains SHELL08-004's (this task never edits the
// flow specs).

import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788";
const ORIGIN_URL = process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:14112";
const ORIGIN_PID_FILE = "/tmp/s08-origin.pid";
const DEPLOYED_ZONE = "https://origin-docs.holocrnlib.com";
// The harness Gate 6b constants (scripts/lib/e2e-web/harness.mjs) — the same
// run-scoped local-dev credential every lane signs in with.
const OPERATOR_EMAIL = "operator@holocron.local";
const OPERATOR_PASSWORD = "holocron-e2e-operator";
// The origin fixture recipe's pinned keys (full_corpus_held_stack record).
const ORIGIN_PORT = Number.parseInt(new URL(ORIGIN_URL).port, 10);
const ASLEEP_COPY = "your holocron is asleep";
const UNAUTHORIZED_COPY = "your holocron is asking you to sign in again";
const EMPTY_ARCHIVE_COPY = "The archive is empty";
const EXPECTED_ROWS = 19;

const webRoot = path.resolve(import.meta.dir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const libraryActionsPath = path.join(
  repoRoot,
  "packages/web/app/(app)/library/actions.ts",
);
const chatsActionsPath = path.join(
  repoRoot,
  "packages/web/app/(app)/chats/actions.ts",
);

const EVIDENCE_DIR = process.env.SHELL08_002_EVIDENCE_DIR ?? null;

let laneDir;
let jarPath;
let blackhole = null;

// ── small helpers ────────────────────────────────────────────────────────

function writeEvidence(name, payload) {
  if (!EVIDENCE_DIR) return;
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    path.join(EVIDENCE_DIR, name),
    `${JSON.stringify(payload, null, 2)}\n`,
  );
}

function writeEvidenceText(name, text) {
  if (!EVIDENCE_DIR) return null;
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const target = path.join(EVIDENCE_DIR, name);
  writeFileSync(target, text);
  return target;
}

function runCurl(args) {
  const result = spawnSync("curl", args, { encoding: "utf8" });
  if (result.status !== 0 && !result.stdout) {
    throw new Error(
      `curl ${args.join(" ")} failed: ${result.stderr?.slice(-300) ?? "no output"}`,
    );
  }
  return result.stdout;
}

/** POST the real sign-in endpoint; the jar fills from Set-Cookie only. */
function signInWithCurl(jar) {
  const body = JSON.stringify({
    email: OPERATOR_EMAIL,
    password: OPERATOR_PASSWORD,
  });
  const output = runCurl([
    "-sS",
    "-m",
    "15",
    "-o",
    "/dev/null",
    "-w",
    "%{http_code}",
    "-X",
    "POST",
    "-H",
    "content-type: application/json",
    "-H",
    `origin: ${BASE_URL}`,
    "--data",
    body,
    "-c",
    jar,
    `${BASE_URL}/api/auth/sign-in/email`,
  ]);
  if (output.trim() !== "200") {
    throw new Error(
      `real sign-in failed: HTTP ${output.trim()} (endpoint ${BASE_URL}/api/auth/sign-in/email)`,
    );
  }
  const jarContent = readFileSync(jar, "utf8");
  if (!jarContent.includes("better-auth")) {
    throw new Error(
      "real sign-in minted no session cookie into the jar — the worker D1 session is missing",
    );
  }
  return jarContent;
}

/**
 * Timed GET of a page with the session jar. Returns the raw HTML plus the
 * status and curl's own time_total (the AC-1 budget metric).
 */
function getHtmlWithJar(pathname, jar) {
  const bodyFile = path.join(
    laneDir,
    `page${pathname.replace(/\W+/g, "_")}.html`,
  );
  const meta = runCurl([
    "-sS",
    "-m",
    "40",
    "-b",
    jar,
    "-o",
    bodyFile,
    "-w",
    "%{http_code} %{time_total}",
    `${BASE_URL}${pathname}`,
  ]);
  const [status, timeTotal] = meta.trim().split(/\s+/);
  return {
    html: readFileSync(bodyFile, "utf8"),
    status: Number(status),
    timeTotal: Number(timeTotal),
  };
}

/** Count DOM opening tags carrying the testid (plain quotes; the RSC
 * flight payload escapes its quotes, so it can never inflate the count). */
function countTestid(html, testid, tag = "[a-zA-Z][a-zA-Z0-9-]*") {
  const pattern = new RegExp(`<${tag}[^>]*\\sdata-testid="${testid}"`, "g");
  return (html.match(pattern) ?? []).length;
}

function countLiteral(html, literal) {
  return html.split(literal).length - 1;
}

// ── real origin fixture lifecycle (the documented process-stop mechanism) ──

function originPid() {
  if (!existsSync(ORIGIN_PID_FILE)) {
    throw new Error(
      `no origin pid file at ${ORIGIN_PID_FILE} — start the held stack's external origin first (remedy: the full_corpus_held_stack record's origin command)`,
    );
  }
  return Number.parseInt(readFileSync(ORIGIN_PID_FILE, "utf8").trim(), 10);
}

function portFree(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(true);
    });
  });
}

async function killOrigin() {
  const pid = originPid();
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // Already gone — the port check below is the authority.
  }
  const deadline = Date.now() + 15_000;
  for (;;) {
    let alive = false;
    try {
      process.kill(pid, 0);
      alive = true;
    } catch {
      alive = false;
    }
    if (!alive && (await portFree(ORIGIN_PORT))) return;
    if (Date.now() > deadline) {
      throw new Error(
        `origin pid ${pid} did not release :${ORIGIN_PORT} in time`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** Respawn the real origin fixture (the recipe's exact command + env). */
async function respawnOrigin() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || databaseUrl.trim().length === 0) {
    throw new Error(
      "DATABASE_URL is required to respawn the origin fixture — export the lane's PRIVATE cluster URL and re-run (never the shared holocron_nonprod)",
    );
  }
  const logPath = path.join(laneDir, "origin-respawn.log");
  const child = spawn("bun", ["packages/platform/src/index.ts"], {
    cwd: repoRoot,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      PORT: String(ORIGIN_PORT),
      HOLO_BIND_HOST: "127.0.0.1",
      HOLO_KEY_WEB: "e2e-web-bff-key",
      HOLO_KEY_MCP: "e2e-revoke-mcp-key",
      HOLO_BLOB_ROOT: path.join(repoRoot, ".tmp", "holocron-blobs"),
      // The harness boot-mode origin always carries the PLATFORM-REQLOG
      // channel; a respawn that drops it would blind the held stack's
      // hostile-boundary verifier.
      HOLO_ORIGIN_REQUEST_LOG: "1",
      HOLO_ORIGIN_REQUEST_LOG_PATH: path.join(
        repoRoot,
        ".tmp",
        "e2e-web",
        "logs",
        "origin-request-log.jsonl",
      ),
    },
    detached: true,
    stdio: ["ignore", openSync(logPath, "a"), "ignore"],
  });
  child.unref();
  writeFileSync(ORIGIN_PID_FILE, `${child.pid}\n`);
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const response = await fetch(`${ORIGIN_URL}/health`);
      if (response.ok) return;
    } catch {
      // Not accepting yet.
    }
    if (Date.now() > deadline) {
      throw new Error(
        "the respawned origin never answered /health 200 in time",
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

/** The black-hole transport: accepts TCP on the origin port, never answers. */
function startBlackHole() {
  const child = spawn(
    "node",
    [
      "-e",
      `const net=require("net");const s=net.createServer((socket)=>{socket.on("error",()=>{});socket.on("data",()=>{});});s.listen(${ORIGIN_PORT},"127.0.0.1");`,
    ],
    { detached: true, stdio: "ignore" },
  );
  child.unref();
  return child;
}

async function stopBlackHole(child) {
  if (!child) return;
  try {
    process.kill(child.pid, "SIGTERM");
  } catch {
    // Already gone.
  }
  const deadline = Date.now() + 10_000;
  while (!(await portFree(ORIGIN_PORT))) {
    if (Date.now() > deadline) {
      throw new Error(`the black-hole listener never released :${ORIGIN_PORT}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

// ── lane boot ────────────────────────────────────────────────────────────

beforeAll(async () => {
  laneDir = mkdtempSync(path.join(tmpdir(), "shell08-002-lane-"));
  jarPath = path.join(laneDir, "session.jar");

  // Fail closed with the exact remedy when the held stack is absent.
  try {
    await fetch(`${BASE_URL}/`, { signal: AbortSignal.timeout(5000) });
  } catch {
    throw new Error(
      `the held stack is not serving ${BASE_URL} — boot it first: DATABASE_URL=<private cluster> E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=${ORIGIN_URL} pnpm e2e:web --hold (plus the external origin recipe from the task fixture)`,
    );
  }

  // Real sign-in through the real endpoint (never cookie injection).
  signInWithCurl(jarPath);
}, 60_000);

afterAll(async () => {
  // Leave the held stack as the lane found it: origin healthy.
  let healthy = false;
  try {
    const response = await fetch(`${ORIGIN_URL}/health`, {
      signal: AbortSignal.timeout(2000),
    });
    healthy = response.ok;
  } catch {
    healthy = false;
  }
  if (!healthy) await respawnOrigin();
  if (laneDir && process.env.SHELL08_002_KEEP_LANE_DIR !== "1") {
    rmSync(laneDir, { recursive: true, force: true });
  }
});

// ── AC-1 — probe-first /library names the device within the probe budget ──

test("SHELL08-002 AC-1 probe-first /library names the device within the probe budget with zero documents.list calls (black-hole origin)", async () => {
  await killOrigin();
  blackhole = startBlackHole();
  // The black hole must own the origin port before the GET is issued.
  while (await portFree(ORIGIN_PORT)) {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  try {
    const { html, status, timeTotal } = getHtmlWithJar("/library", jarPath);
    writeEvidenceText("ac1-black-hole-library.html", html);
    writeEvidence("ac1-black-hole-library.json", {
      status,
      timeTotal,
      bannerCount: countTestid(html, "device-unreachable-banner"),
      retryCount: countTestid(html, "device-retry", "button"),
      rowCount: countTestid(html, "library-row"),
      emptyCopyCount: countLiteral(html, EMPTY_ARCHIVE_COPY),
      asleepCopyCount: countLiteral(html, ASLEEP_COPY),
    });

    expect(status).toBe(200);
    // The named render, in the INITIAL HTML.
    expect(countLiteral(html, ASLEEP_COPY)).toBeGreaterThan(0);
    expect(countTestid(html, "device-unreachable-banner")).toBe(1);
    expect(countTestid(html, "device-retry", "button")).toBe(1);
    // The empty archive never stands in for the named condition.
    expect(countLiteral(html, EMPTY_ARCHIVE_COPY)).toBe(0);
    expect(countTestid(html, "library-row")).toBe(0);
    // The budget split: probe-first (< 8s), never the documents.list-first
    // signature (>= 9000ms black-hole list budget).
    expect(timeTotal).toBeLessThan(8);
  } finally {
    await stopBlackHole(blackhole);
    blackhole = null;
    await respawnOrigin();
  }
}, 120_000);

// ── AC-2 — honest /chats across a real origin kill/respawn cycle ─────────

test("SHELL08-002 AC-2 honest /chats device status across a real origin kill/respawn cycle (the hardcoded online stub is gone)", async () => {
  // Healthy calibration first: with the origin up the banner copy is
  // absent (and this leg fails loudly if the session jar went stale).
  const healthy = getHtmlWithJar("/chats", jarPath);
  writeEvidenceText("ac2-chats-healthy.html", healthy.html);
  expect(healthy.status).toBe(200);
  expect(countLiteral(healthy.html, ASLEEP_COPY)).toBe(0);
  expect(countTestid(healthy.html, "device-unreachable-banner")).toBe(0);

  await killOrigin();
  let dead;
  try {
    dead = getHtmlWithJar("/chats", jarPath);
    writeEvidenceText("ac2-chats-dead.html", dead.html);
    writeEvidence("ac2-chats-cycle.json", {
      healthy: {
        status: healthy.status,
        timeTotal: healthy.timeTotal,
        asleepCopyCount: countLiteral(healthy.html, ASLEEP_COPY),
        bannerCount: countTestid(healthy.html, "device-unreachable-banner"),
      },
      dead: {
        status: dead.status,
        timeTotal: dead.timeTotal,
        asleepCopyCount: countLiteral(dead.html, ASLEEP_COPY),
        bannerCount: countTestid(dead.html, "device-unreachable-banner"),
        retryCount: countTestid(dead.html, "device-retry", "button"),
      },
    });
    expect(dead.status).toBe(200);
    expect(countLiteral(dead.html, ASLEEP_COPY)).toBeGreaterThan(0);
    expect(countTestid(dead.html, "device-unreachable-banner")).toBe(1);
    expect(countTestid(dead.html, "device-retry", "button")).toBe(1);
  } finally {
    await respawnOrigin();
  }

  const restored = getHtmlWithJar("/chats", jarPath);
  writeEvidenceText("ac2-chats-restored.html", restored.html);
  expect(restored.status).toBe(200);
  expect(countLiteral(restored.html, ASLEEP_COPY)).toBe(0);
  expect(countTestid(restored.html, "device-unreachable-banner")).toBe(0);
}, 180_000);

// ── AC-3 — real in-place retry: revalidatePath round trip ────────────────

test("SHELL08-002 AC-3 real in-place retry: the revalidatePath round trip restores 19 rows route-unchanged with no re-auth and no device fetch inside the action (browser-click proof remains SHELL08-004's flow-1)", async () => {
  // Structural: the actions' entire bodies are revalidatePath and nothing
  // that touches the device (2 occurrences total across both files; zero
  // fetch/device.status/DeviceClient mentions).
  const libraryActions = readFileSync(libraryActionsPath, "utf8");
  const chatsActions = readFileSync(chatsActionsPath, "utf8");
  const bothActions = `${libraryActions}\n${chatsActions}`;
  const revalidateCount = countLiteral(bothActions, "revalidatePath");
  const bannedCount = (
    bothActions.match(/fetch|device\.status|DeviceClient/g) ?? []
  ).length;
  writeEvidence("ac3-actions-structure.json", {
    libraryActionsPath,
    chatsActionsPath,
    revalidateCount,
    bannedCount,
  });
  expect(revalidateCount).toBe(2);
  expect(bannedCount).toBe(0);

  // Functional: real chromium over the real Worker.
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    // Sign in through the REAL form (0-cookie context).
    await page.goto(`${BASE_URL}/sign-in`);
    const form = page.getByTestId("sign-in-form");
    await form.getByLabel("Email").fill(OPERATOR_EMAIL);
    await form.getByLabel("Password").fill(OPERATOR_PASSWORD);
    await form.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((url) => url.pathname === "/chats");

    // Healthy 19-row baseline.
    await page.goto(`${BASE_URL}/library`);
    await page.getByTestId("library-row").first().waitFor({ timeout: 30_000 });
    expect(await page.getByTestId("library-row").count()).toBe(EXPECTED_ROWS);
    const urlBefore = page.url();

    // SIGTERM the origin; the reload names the condition.
    await killOrigin();
    await page.reload();
    await page
      .getByTestId("device-unreachable-banner")
      .waitFor({ timeout: 30_000 });

    // Respawn healthy, then Retry restores the rows IN PLACE.
    await respawnOrigin();
    await page.getByTestId("device-retry").click();
    await page.getByTestId("library-row").first().waitFor({ timeout: 30_000 });
    expect(await page.getByTestId("library-row").count()).toBe(EXPECTED_ROWS);
    expect(page.url()).toBe(urlBefore);
    expect(await page.getByTestId("device-unreachable-banner").count()).toBe(0);
    const libraryUrlAfterRetry = page.url();

    // The same round trip on /chats: banner while dead, gone after Retry.
    await killOrigin();
    await page.goto(`${BASE_URL}/chats`);
    await page
      .getByTestId("device-unreachable-banner")
      .waitFor({ timeout: 30_000 });
    await respawnOrigin();
    await page.getByTestId("device-retry").click();
    await page
      .getByTestId("device-unreachable-banner")
      .waitFor({ state: "detached", timeout: 30_000 });
    expect(await page.getByTestId("device-unreachable-banner").count()).toBe(0);
    expect(await page.getByTestId("device-retry").count()).toBe(0);

    if (EVIDENCE_DIR) {
      await page.screenshot({
        path: path.join(EVIDENCE_DIR, "ac3-retry-restored.png"),
        fullPage: true,
      });
    }
    writeEvidence("ac3-retry-round-trip.json", {
      libraryUrlBefore: urlBefore,
      libraryUrlAfterRetry,
      chatsUrlAfterRetry: page.url(),
      rowsAfterRetry: EXPECTED_ROWS,
      chatsBannerAfterRetry: 0,
    });
  } finally {
    await browser.close();
  }
}, 300_000);

// ── AC-4 — the real deployed zone's 403 drives the unauthorized render ───

test("SHELL08-002 AC-4 the real deployed zone's 403 drives the distinct unauthorized render (device-sign-in, no Retry) on both destinations — never asleep, never empty", async () => {
  // The AC runs against the zone-repointed worker (auth_failed_zone_worker).
  // Fail closed — never silently skip — when this is not the zone leg.
  if (process.env.SHELL08_002_ZONE_LEG !== "1") {
    throw new Error(
      "AC-4 must run against the auth_failed_zone_worker leg: boot the worker with ORIGIN_BASE_URL=https://origin-docs.holocrnlib.com and run this lane with SHELL08_002_ZONE_LEG=1",
    );
  }

  // Pre-step: the REAL zone still answers 403 text/html on /health.
  const zoneProbe = runCurl([
    "-sS",
    "-m",
    "8",
    "-o",
    "/dev/null",
    "-w",
    "%{http_code} %{content_type}",
    `${DEPLOYED_ZONE}/health`,
  ]).trim();
  writeEvidence("ac4-zone-health.json", { zoneHealth: zoneProbe });
  expect(zoneProbe).toBe("403 text/html");

  const library = getHtmlWithJar("/library", jarPath);
  const chats = getHtmlWithJar("/chats", jarPath);
  writeEvidenceText("ac4-zone-library.html", library.html);
  writeEvidenceText("ac4-zone-chats.html", chats.html);
  writeEvidence("ac4-zone-surfaces.json", {
    zoneHealth: zoneProbe,
    library: {
      status: library.status,
      signInCount: countTestid(library.html, "device-sign-in"),
      unauthorizedCopyCount: countLiteral(library.html, UNAUTHORIZED_COPY),
      asleepCopyCount: countLiteral(library.html, ASLEEP_COPY),
      emptyCopyCount: countLiteral(library.html, EMPTY_ARCHIVE_COPY),
      rowCount: countTestid(library.html, "library-row"),
      retryCount: countTestid(library.html, "device-retry"),
    },
    chats: {
      status: chats.status,
      signInCount: countTestid(chats.html, "device-sign-in"),
      unauthorizedCopyCount: countLiteral(chats.html, UNAUTHORIZED_COPY),
      asleepCopyCount: countLiteral(chats.html, ASLEEP_COPY),
      emptyCopyCount: countLiteral(chats.html, EMPTY_ARCHIVE_COPY),
      rowCount: countTestid(chats.html, "library-row"),
      retryCount: countTestid(chats.html, "device-retry"),
    },
  });

  for (const [route, page] of [
    ["/library", library],
    ["/chats", chats],
  ]) {
    expect(page.status, `${route} answers 200`).toBe(200);
    // The distinct unauthorized render.
    expect(
      countTestid(page.html, "device-sign-in"),
      `${route} carries exactly one device-sign-in control`,
    ).toBe(1);
    expect(
      countLiteral(page.html, UNAUTHORIZED_COPY),
      `${route} carries the credentials-pointing copy`,
    ).toBeGreaterThan(0);
    // Never asleep, never empty, never a retry.
    expect(
      countLiteral(page.html, ASLEEP_COPY),
      `${route} never renders the asleep copy`,
    ).toBe(0);
    expect(
      countLiteral(page.html, EMPTY_ARCHIVE_COPY),
      `${route} never renders the empty copy`,
    ).toBe(0);
    expect(
      countTestid(page.html, "library-row"),
      `${route} renders zero library rows`,
    ).toBe(0);
    expect(
      countTestid(page.html, "device-retry"),
      `${route} renders zero retry controls (0 is the REQUIRED count)`,
    ).toBe(0);
  }
}, 120_000);
