/**
 * FIX-GATE06-3 AC-7 + AC-8 — gate steps 21 and 27 (rollback lever and
 * deployment histories), as a DEDICATED read-only file.
 *
 * AC-7 (rollback config half): GATE06_INCUMBENT_CONFIG_PATH (never edited —
 * read-only reference) must declare the EXACT route pattern
 * `"pattern": "docs.holocrnlib.com"` exactly once. RED uses a TEMP copy
 * OUTSIDE this git tree with the routes line deleted — the committed file is
 * proven untouched by `git diff --exit-code` in the RED capture, never here
 * (this file only ever reads the committed config).
 *
 * AC-8 (deployment-history half): `npx wrangler deployments list --name …`
 * (read-only, standalone — NEVER reading a version id from another test's
 * evidence file) must report at least one version for holocron-web and at
 * least one version for holocron-docs-reader whose Created date predates
 * this sprint (2026-08-…).
 *
 * Run:
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/rollback-lever-is-armed"
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/deployment-histories-are-intact"
 *
 * RED (exported in the CALLING shell, never in the locked run_cmd):
 *   AC-7: temp copy outside the tree (see the task file); AC-8:
 *   GATE06_WORKER_NAME=holocron-web-does-not-exist.
 */

import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

const INCUMBENT_CONFIG_PATH =
  process.env.GATE06_INCUMBENT_CONFIG_PATH?.trim() ||
  "packages/docs-reader/wrangler.jsonc";
const EXACT_ROUTE_PATTERN = '"pattern": "docs.holocrnlib.com"';
const WORKER_NAME = process.env.GATE06_WORKER_NAME?.trim() || "holocron-web";
const INCUMBENT_WORKER_NAME =
  process.env.GATE06_INCUMBENT_WORKER_NAME?.trim() || "holocron-docs-reader";
const VERSION_ID_RE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
// The incumbent's surviving version must predate this sprint (2026-08-…).
const PRE_SPRINT_CREATED_RE = /Created:\s*2026-0[1-8]-/;

const EDGE_IT = process.env.CLOUDFLARE_EDGE_IT === "1";
const itEdge = EDGE_IT ? it : it.skip;

function writeEvidence(name, data) {
  mkdirSync(path.join(REPO_ROOT, ".tmp", "EDGE-PROD"), { recursive: true });
  writeFileSync(
    path.join(REPO_ROOT, ".tmp", "EDGE-PROD", name),
    `${JSON.stringify(data, null, 2)}\n`,
  );
}

describe("EDGE-PROD — read-only production state (gate06-rollback-and-deployments)", () => {
  itEdge(
    "EDGE-PROD/rollback-lever-is-armed",
    () => {
      // Relative paths resolve against the repo root; an ABSOLUTE path (the
      // RED technique: a temp copy OUTSIDE this git tree) is used as-is.
      const configPath = path.isAbsolute(INCUMBENT_CONFIG_PATH)
        ? INCUMBENT_CONFIG_PATH
        : path.join(REPO_ROOT, INCUMBENT_CONFIG_PATH);
      const config = readFileSync(configPath, "utf8");
      const routeCount = config.split(EXACT_ROUTE_PATTERN).length - 1;

      writeEvidence("rollback-lever.json", {
        at: new Date().toISOString(),
        configPath: INCUMBENT_CONFIG_PATH,
        exactRoutePattern: EXACT_ROUTE_PATTERN,
        routeCount,
      });

      expect(
        routeCount,
        `${INCUMBENT_CONFIG_PATH} must declare the EXACT pattern ${EXACT_ROUTE_PATTERN} exactly once — the incumbent's surviving docs.holocrnlib.com route is the one-command rollback and is never edited`,
      ).toBe(1);
    },
    60_000,
  );

  itEdge(
    "EDGE-PROD/deployment-histories-are-intact",
    () => {
      function deploymentFacts(workerName) {
        const run = spawnSync(
          "npx",
          ["wrangler", "deployments", "list", "--name", workerName],
          { cwd: REPO_ROOT, encoding: "utf8", timeout: 120_000 },
        );
        const out = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
        return {
          workerName,
          exitCode: run.status,
          versionIds: [...out.matchAll(new RegExp(VERSION_ID_RE.source, "g"))].map(
            (match) => match[0],
          ),
          out,
        };
      }

      const successor = deploymentFacts(WORKER_NAME);
      const incumbent = deploymentFacts(INCUMBENT_WORKER_NAME);

      writeEvidence("deployment-histories.json", {
        at: new Date().toISOString(),
        successor: {
          workerName: successor.workerName,
          exitCode: successor.exitCode,
          versionCount: successor.versionIds.length,
        },
        incumbent: {
          workerName: incumbent.workerName,
          exitCode: incumbent.exitCode,
          versionCount: incumbent.versionIds.length,
          preSprintCreated: PRE_SPRINT_CREATED_RE.test(incumbent.out),
        },
      });

      expect(
        successor.versionIds.length,
        `${WORKER_NAME} must report at least one deployment version (exit ${successor.exitCode})`,
      ).toBeGreaterThanOrEqual(1);
      expect(
        incumbent.versionIds.length,
        `${INCUMBENT_WORKER_NAME} must report at least one deployment version (exit ${incumbent.exitCode})`,
      ).toBeGreaterThanOrEqual(1);
      expect(
        PRE_SPRINT_CREATED_RE.test(incumbent.out),
        `${INCUMBENT_WORKER_NAME}'s surviving deployment must carry a Created date predating this sprint (2026-08-…) — the rollback lever's version history is intact`,
      ).toBe(true);
    },
    300_000,
  );
});
