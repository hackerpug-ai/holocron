/**
 * FIX-GATE06-3 AC-3 — gate step 18, as a DEDICATED read-only file.
 *
 * Proves the CF Access policy on the production tunnel origin accepts the
 * service token: a credentialed request to GATE06_ACCESS_PROBE_URL and an
 * anonymous control MUST split 404 vs 403 — the production database holds no
 * share-e2e fixtures, so 404 IS the healthy credentialed answer, and 403 is
 * identical to an anonymous request (policy rejection).
 *
 * Run:
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-access-policy.test.mjs -t "EDGE-PROD/access-policy-accepts-the-service-token"
 *
 * RED (exported in the CALLING shell, never in the locked run_cmd):
 *   CF_ACCESS_CLIENT_SECRET=deliberately-wrong-but-nonempty — the credentialed
 *   request then answers 403 (identical to the anonymous control) and the
 *   404-vs-403 split fails on a real policy rejection.
 */

import { describe, expect, it } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

const PROBE_URL =
  process.env.GATE06_ACCESS_PROBE_URL?.trim() ||
  "https://origin-docs.holocrnlib.com/article/share-e2e-figures";
const TIMEOUT_MS = 30_000;

const EDGE_IT = process.env.CLOUDFLARE_EDGE_IT === "1";
const itEdge = EDGE_IT ? it : it.skip;

function credentialedHeaders() {
  // Values are read from the environment and NEVER printed.
  const headers = { accept: "application/json" };
  if (process.env.CF_ACCESS_CLIENT_ID?.trim()) {
    headers["CF-Access-Client-Id"] = process.env.CF_ACCESS_CLIENT_ID.trim();
  }
  if (process.env.CF_ACCESS_CLIENT_SECRET?.trim()) {
    headers["CF-Access-Client-Secret"] =
      process.env.CF_ACCESS_CLIENT_SECRET.trim();
  }
  return headers;
}

describe("EDGE-PROD — read-only production state (gate06-access-policy)", () => {
  itEdge(
    "EDGE-PROD/access-policy-accepts-the-service-token",
    async () => {
      const credentialed = await fetch(PROBE_URL, {
        headers: credentialedHeaders(),
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await credentialed.body?.cancel();
      const anonymous = await fetch(PROBE_URL, {
        headers: { accept: "application/json" },
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await anonymous.body?.cancel();

      mkdirSync(path.join(REPO_ROOT, ".tmp", "EDGE-PROD"), { recursive: true });
      writeFileSync(
        path.join(REPO_ROOT, ".tmp", "EDGE-PROD", "access-policy.json"),
        `${JSON.stringify(
          {
            at: new Date().toISOString(),
            probeUrl: PROBE_URL,
            credentialedStatus: credentialed.status,
            anonymousStatus: anonymous.status,
          },
          null,
          2,
        )}\n`,
      );

      expect(
        credentialed.status,
        `the credentialed request to the Access policy on origin-docs.holocrnlib.com must pass (404 = passed, no fixture behind the probe path)`,
      ).toBe(404);
      expect(
        anonymous.status,
        "the anonymous control must be refused 403 by the same Access policy",
      ).toBe(403);
    },
    120_000,
  );
});
