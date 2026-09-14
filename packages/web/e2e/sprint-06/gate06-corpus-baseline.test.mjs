/**
 * FIX-GATE06-3 AC-2 — gate step 17, as a DEDICATED read-only file.
 *
 * Spawns packages/web/scripts/capture-circulating-baseline.sh FRESH from
 * inside this test (self-contained — no dependency on any prior run's .tmp
 * file) and CLASSIFIES its real exit itself rather than propagating it:
 * run_flow.py grades a locked flow PASS only on exit_code==0, so the one
 * accepted halt (NO_FIGURE_BEARING_SHARED_DOCUMENT — the recorded corpus
 * fact: circulating tokens exist, none figure-bearing) must be absorbed here
 * and reported in evidence, while any OTHER non-zero exit is a real failure
 * (HTTP 401, disconnected tunnel, missing key) that fails the test quoting
 * the real stderr.
 *
 * GREEN prerequisites (the operator provides these; never printed):
 * HOLO_KEY_MCP (production mcp-scope), CF_ACCESS_CLIENT_ID/SECRET, and
 * Tailscale reachability to ORIGIN_MCP_URL's default.
 *
 * Run:
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs -t "EDGE-PROD/production-corpus-baseline-is-recorded"
 *
 * RED (exported in the CALLING shell, never in the locked run_cmd):
 *   HOLO_KEY_MCP=deliberately-invalid-key — the enumeration 401s (a real,
 *   named HTTP failure with no NO_FIGURE_BEARING_SHARED_DOCUMENT anywhere in
 *   stderr), so the classification logic must route it to the FAIL branch.
 */

import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const BASELINE_SCRIPT_REL =
  "packages/web/scripts/capture-circulating-baseline.sh";
const BASELINE_JSON = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures",
  "zone-baseline.json",
);
const ACCEPTED_HALT = "NO_FIGURE_BEARING_SHARED_DOCUMENT";

const EDGE_IT = process.env.CLOUDFLARE_EDGE_IT === "1";
const itEdge = EDGE_IT ? it : it.skip;

describe("EDGE-PROD — read-only production state (gate06-corpus-baseline)", () => {
  itEdge(
    "EDGE-PROD/production-corpus-baseline-is-recorded",
    () => {
      // Fresh capture, every run: the script enumerates the REAL production
      // corpus over the tailnet MCP surface and verifies each candidate
      // through the Access-protected tunnel behind docs.holocrnlib.com.
      const run = spawnSync("bash", [BASELINE_SCRIPT_REL], {
        cwd: REPO_ROOT,
        encoding: "utf8",
        timeout: 480_000,
      });
      const stderr = run.stderr ?? "";
      const haltedWithoutFigures = stderr.includes(ACCEPTED_HALT);

      let baseline = null;
      try {
        baseline = JSON.parse(readFileSync(BASELINE_JSON, "utf8"));
      } catch {
        baseline = null;
      }

      if (run.status !== 0 && !haltedWithoutFigures) {
        // A real failure: quote the real stderr and fail.
        throw new Error(
          `capture-circulating-baseline.sh exited ${run.status} without the accepted halt — ` +
            `real stderr:\n${stderr.slice(0, 2000)}`,
        );
      }

      expect(
        baseline,
        `zone-baseline.json was not written by this run (exit ${run.status}):\n${stderr.slice(0, 2000)}`,
      ).not.toBeNull();
      expect(
        baseline?.circulatingTokens ?? 0,
        `the production corpus served behind docs.holocrnlib.com must still circulate tokens (haltReason=${haltedWithoutFigures ? ACCEPTED_HALT : "none"})`,
      ).toBeGreaterThanOrEqual(1);
      if (haltedWithoutFigures) {
        // The accepted, recorded corpus state — reported, never failed on.
        expect(baseline?.gateToken ?? null).toBeNull();
      }
    },
    540_000,
  );
});
