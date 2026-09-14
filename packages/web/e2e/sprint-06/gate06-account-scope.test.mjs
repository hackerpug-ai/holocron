/**
 * FIX-GATE06-3 AC-1 — gate step 16, as a DEDICATED read-only file.
 *
 * GATE06-AMEND D1: the pre-cutover/cutover state proofs live in their own
 * mutation-free files (grepped clean of every mutating verb — TC-ZERO), never
 * inside edge-006/edge-007's historical provisioning record. This file runs
 * `npx wrangler whoami` (read-only) against the live session and confirms the
 * authenticated account is the pinned production account and the token still
 * carries the three Workers write scopes the gate names.
 *
 * Run:
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-account-scope.test.mjs -t "EDGE-PROD/cloudflare-account-is-pinned"
 *
 * RED (exported in the CALLING shell, never in the locked run_cmd):
 *   CLOUDFLARE_API_TOKEN=deliberately-invalid-token — whoami cannot
 *   authenticate, prints no account id, and the accountId-truthy assertion
 *   fails on a real auth rejection.
 */

import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

const GATE06_EXPECTED_ACCOUNT_ID =
  process.env.GATE06_EXPECTED_ACCOUNT_ID?.trim() ||
  "d5110b1895ee190e145c0c8756f49879";
const REQUIRED_SCOPES = [
  "workers (write)",
  "workers_scripts (write)",
  "workers_routes (write)",
];

const EDGE_IT = process.env.CLOUDFLARE_EDGE_IT === "1";
const itEdge = EDGE_IT ? it : it.skip;

describe("EDGE-PROD — read-only production state (gate06-account-scope)", () => {
  itEdge(
    "EDGE-PROD/cloudflare-account-is-pinned",
    () => {
      const run = spawnSync("npx", ["wrangler", "whoami"], {
        cwd: REPO_ROOT,
        encoding: "utf8",
        timeout: 120_000,
      });
      const out = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
      const accountId = /[0-9a-f]{32}/.exec(out)?.[0] ?? "";
      const scopes = [...out.matchAll(/^- ([a-z_]+ \([a-z]+\))$/gm)].map(
        (match) => match[1],
      );

      mkdirSync(path.join(REPO_ROOT, ".tmp", "EDGE-PROD"), { recursive: true });
      writeFileSync(
        path.join(REPO_ROOT, ".tmp", "EDGE-PROD", "account-scope.json"),
        `${JSON.stringify(
          {
            at: new Date().toISOString(),
            exitCode: run.status,
            accountId,
            accountIdMatches: accountId === GATE06_EXPECTED_ACCOUNT_ID,
            scopes,
          },
          null,
          2,
        )}\n`,
      );

      // Auth rejection FIRST (RED): a broken session yields no account id at
      // all — a real named failure, not a wrong-value failure.
      expect(
        accountId,
        `npx wrangler whoami reported no account id (exit ${run.status}) — the session cannot authenticate`,
      ).toBeTruthy();
      expect(
        accountId,
        "whoami must report the pinned account that serves docs.holocrnlib.com",
      ).toBe(GATE06_EXPECTED_ACCOUNT_ID);
      for (const scope of REQUIRED_SCOPES) {
        expect(scopes, `whoami scope list must include ${scope}`).toContain(
          scope,
        );
      }
    },
    180_000,
  );
});
