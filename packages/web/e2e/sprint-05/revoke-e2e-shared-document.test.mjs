/**
 * PLAT-013 — the real-API revocation driver, proven by real subprocesses.
 *
 * No mocks anywhere: the live tests spawn the ACTUAL driver script
 * (`bun packages/web/scripts/revoke-e2e-shared-document.mjs`) and assert its
 * real stdout — the four pinned records in order against the real seeded
 * origin and its real MCP gateway (POST /mcp tools/call unshare_document,
 * Bearer auth). AC-3 spawns the actual `pnpm --filter @holocron/web run
 * revoke:e2e` alias. AC-3/AC-4 run keyless and unconditionally (the driver's
 * fail-closed die precedes all HTTP, so no stack is needed); AC-1/AC-2 run
 * under PLATFORM_IT=1, the platform live-lane convention
 * (packages/platform/src/cli/__tests__/seed-e2e.test.ts itLive).
 *
 * Run:
 *   # full machine proof (needs the seeded origin booted per the sprint gate):
 *   PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs
 *   # keyless fail-closed subset runs with no stack:
 *   bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-4"
 *
 * Freshness recipe for the pinned AC-1 baseline ('2 article line(s)'): the
 * origin run-scopes its request log at boot, so AC-1 is only satisfied on the
 * FIRST driver run after a fresh origin boot with the fixture row still
 * public. Re-seed (`pnpm seed:e2e --json`) and reboot the origin to repeat.
 */

import { beforeAll, describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-05 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const DRIVER_REL = "packages/web/scripts/revoke-e2e-shared-document.mjs";
const DRIVER_ABS = path.join(REPO_ROOT, DRIVER_REL);

const PLATFORM_IT = process.env.PLATFORM_IT === "1";
const itLive = PLATFORM_IT ? it : it.skip;

const ORIGIN_URL = (
  process.env.VERIFY_ORIGIN_URL ?? "http://127.0.0.1:4111"
).replace(/\/+$/, "");
const ORIGIN_BOOT_REMEDY =
  "HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts";

// The seeded revocable fixture (PLAT-012, seed v18, document 19).
const DOC_ID = "00000000-0000-4000-8000-b00000000013";
const TOKEN = "share-e2e-revoked";
// Verbatim prose from the seed's ordinary body fixture
// (packages/platform/src/db/fixtures/e2e-revocable-ordinary-notes.md) — the
// pre-revocation 200 must carry real document content, not a stub page.
const BODY_FRAGMENT = "the notes stay put, and the reading moves outward";

const PRE_200 = `pre-revocation GET /article/${TOKEN} -> 200`;
const TOOL_CALL = `tools/call unshare_document via POST /mcp -> {"documentId":"${DOC_ID}","isPublic":false}`;
const POST_404 = `post-revocation GET /article/${TOKEN} -> 404`;
const FRESH_BASELINE = `origin-log baseline for ${TOKEN}: 2 article line(s)`;

function driverEnv() {
  return {
    ...process.env,
    // The sprint's run-scoped key, PAIRED with the gate's documented origin
    // boot (HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts).
    // Deliberately pinned, not ambient-wins: an ambient placeholder from a
    // developer shell must not silently pair with an origin it does not open
    // — the driver would die 401. Ambient-wins precedence lives in the
    // e2e-web harness, which boots the origin and drives it from the SAME
    // resolution, so there the pairing is self-consistent.
    HOLO_KEY_MCP: "e2e-revoke-mcp-key",
    VERIFY_ORIGIN_URL: ORIGIN_URL,
  };
}

function keylessEnv() {
  const env = { ...process.env };
  delete env.HOLO_KEY_MCP;
  delete env.MCP_API_KEY;
  return env;
}

function spawnDriver(env, timeoutMs) {
  return spawnSync("bun", [DRIVER_ABS], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: timeoutMs,
    env,
  });
}

function baselineOf(stdout) {
  const match =
    /origin-log baseline for share-e2e-revoked: (\d+) article line\(s\)/.exec(
      stdout,
    );
  return match ? Number(match[1]) : null;
}

function detail(result) {
  return `--- exit ${result.status} ---\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`;
}

beforeAll(async () => {
  if (!PLATFORM_IT) return;
  let res;
  try {
    res = await fetch(`${ORIGIN_URL}/article/share-e2e-figures`, {
      headers: { accept: "text/html" },
      signal: AbortSignal.timeout(5000),
    });
  } catch (error) {
    throw new Error(
      `origin: disconnected at ${ORIGIN_URL} (${error?.cause?.code ?? error?.message}) — boot it: ${ORIGIN_BOOT_REMEDY}`,
    );
  }
  if (res.status !== 200) {
    throw new Error(
      `origin: unhealthy at ${ORIGIN_URL} (GET /article/share-e2e-figures -> ${res.status}; seed the corpus: pnpm seed:e2e --json) — boot it: ${ORIGIN_BOOT_REMEDY}`,
    );
  }
}, 15_000);

describe("PLAT-013 — revoke-e2e-shared-document (real subprocesses, real stack)", () => {
  itLive(
    "PLAT-013 AC-1: driver revokes share-e2e-revoked through the real platform API printing the four records",
    () => {
      const run = spawnDriver(driverEnv(), 45_000);
      const out = run.stdout ?? "";

      // The four records, in order, from the spawned subprocess's real stdout.
      let cursor = -1;
      for (const record of [PRE_200, TOOL_CALL, POST_404, FRESH_BASELINE]) {
        const at = out.indexOf(record, cursor + 1);
        expect(
          at,
          `missing or out-of-order record: ${record}\n${detail(run)}`,
        ).toBeGreaterThan(cursor);
        cursor = at;
      }

      // The 200 carried real document content (never a stub page).
      expect(out, detail(run)).toContain(BODY_FRAGMENT);

      // Must-not-observe: an error-shaped tools/call, an un-revoked result,
      // a non-zero exit, or an idempotent replay on the fresh run.
      expect(out, detail(run)).not.toContain('"isError":true');
      expect(out, detail(run)).not.toContain('"isPublic":true');
      expect(out, detail(run)).not.toContain("already unshared");
      expect(run.status, detail(run)).toBe(0);
      expect(run.stderr ?? "", detail(run)).not.toContain("FAIL:");
    },
    60_000,
  );

  itLive(
    "PLAT-013 AC-2: second run prints already unshared (idempotent) exit 0",
    () => {
      // Bring the fixture row to the revoked state (a no-op when the AC-1 run
      // just revoked it) so THIS test's second spawn is the honest replay.
      const setup = spawnDriver(driverEnv(), 45_000);
      expect(setup.status, detail(setup)).toBe(0);
      const before = baselineOf(setup.stdout);
      expect(before, detail(setup)).toBeTypeOf("number");

      // The identical driver command, a second time.
      const replay = spawnDriver(driverEnv(), 45_000);
      const out = replay.stdout ?? "";

      expect(replay.status, detail(replay)).toBe(0);
      expect(out, detail(replay)).toContain("already unshared (idempotent)");
      // The executor's idempotent no-op branch was still reached via the
      // real tools/call, and the post-GET confirms the withdrawn surface.
      expect(out, detail(replay)).toContain(TOOL_CALL);
      expect(out, detail(replay)).toContain(POST_404);
      // The baseline grew by exactly the replay's two GETs.
      const after = baselineOf(out);
      expect(after, detail(replay)).toBe(before + 2);

      expect(out, detail(replay)).not.toContain("-> 200");
      expect(out, detail(replay)).not.toContain("isError");
      expect(replay.stderr ?? "", detail(replay)).not.toContain("FAIL:");
    },
    120_000,
  );

  it("PLAT-013 AC-3: revoke:e2e alias executes the real driver and fails closed keyless", () => {
    const run = spawnSync(
      "pnpm",
      ["--filter", "@holocron/web", "run", "revoke:e2e"],
      {
        cwd: REPO_ROOT,
        encoding: "utf8",
        timeout: 120_000,
        env: keylessEnv(),
      },
    );
    const err = run.stderr ?? "";

    // Exit 1 comes from the driver's die, not a pnpm usage error: only the
    // real script's fail-closed signature names both key env vars.
    expect(run.status, `stderr:\n${err}`).toBe(1);
    expect(err, `stderr:\n${err}`).toContain("FAIL:");
    expect(err, `stderr:\n${err}`).toContain("HOLO_KEY_MCP");
    expect(err, `stderr:\n${err}`).toContain("MCP_API_KEY");

    // The die precedes all HTTP — no revoke surface was ever touched.
    expect(run.stdout ?? "").not.toContain("already unshared");
    expect(run.stdout ?? "").not.toContain("pre-revocation GET");
  }, 180_000);

  it("PLAT-013 AC-4: no-key direct run dies screaming before any HTTP", () => {
    const run = spawnSync("bun", [DRIVER_ABS], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: 30_000,
      env: keylessEnv(),
    });
    const err = run.stderr ?? "";

    expect(run.status, `stderr:\n${err}`).toBe(1);
    expect(err, `stderr:\n${err}`).toContain("FAIL:");
    expect(err, `stderr:\n${err}`).toContain("HOLO_KEY_MCP");
    expect(err, `stderr:\n${err}`).toContain("MCP_API_KEY");
    // The named remedy, not a bare stack trace.
    expect(err, `stderr:\n${err}`).toContain("export HOLO_KEY_MCP");

    // Zero HTTP request records: the key gate precedes the first fetch.
    expect(run.stdout ?? "").not.toContain("GET /article/");
  }, 60_000);
});
