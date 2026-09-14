/**
 * FIX-GATE06-3 AC-4 — gate step 19, as a DEDICATED read-only file.
 *
 * Gate step 19 restated as a POST-CUTOVER STATE check (EDGE-006 attached
 * holocron-web's origin-access secrets once, historically): `npx wrangler
 * secret list --name <worker>` (read-only) must still report BOTH
 * CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET — forever, never
 * re-creating or re-uploading anything.
 *
 * Run:
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t "EDGE-PROD/secrets-are-attached"
 *
 * RED (exported in the CALLING shell, never in the locked run_cmd):
 *   GATE06_WORKER_NAME=holocron-web-does-not-exist — wrangler reports the
 *   Worker absent and the both-names-present assertion fails for a real
 *   absence.
 */

import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

const WORKER_NAME =
  process.env.GATE06_WORKER_NAME?.trim() || "holocron-web";
const REQUIRED_SECRETS = ["CF_ACCESS_CLIENT_ID", "CF_ACCESS_CLIENT_SECRET"];

const EDGE_IT = process.env.CLOUDFLARE_EDGE_IT === "1";
const itEdge = EDGE_IT ? it : it.skip;

describe("EDGE-PROD — read-only production state (gate06-secrets-state)", () => {
  itEdge(
    "EDGE-PROD/secrets-are-attached",
    () => {
      const run = spawnSync(
        "npx",
        ["wrangler", "secret", "list", "--name", WORKER_NAME],
        {
          cwd: REPO_ROOT,
          encoding: "utf8",
          timeout: 120_000,
        },
      );
      const out = run.stdout ?? "";
      // `wrangler secret list` prints a JSON array of { name, type }.
      let names = [];
      const jsonArray = /\[[\s\S]*\]/.exec(out)?.[0];
      try {
        names = (JSON.parse(jsonArray ?? "[]") ?? [])
          .map((entry) => entry?.name)
          .filter((name) => typeof name === "string");
      } catch {
        names = [];
      }

      mkdirSync(path.join(REPO_ROOT, ".tmp", "EDGE-PROD"), { recursive: true });
      writeFileSync(
        path.join(REPO_ROOT, ".tmp", "EDGE-PROD", "secrets-state.json"),
        `${JSON.stringify(
          {
            at: new Date().toISOString(),
            workerName: WORKER_NAME,
            exitCode: run.status,
            secretNames: names,
          },
          null,
          2,
        )}\n`,
      );

      for (const secret of REQUIRED_SECRETS) {
        expect(
          names,
          `wrangler secret list --name ${WORKER_NAME} (the holocron-web Worker) must still report ${secret} attached (exit ${run.status}; stderr: ${(run.stderr ?? "").slice(0, 300)})`,
        ).toContain(secret);
      }
    },
    180_000,
  );
});
