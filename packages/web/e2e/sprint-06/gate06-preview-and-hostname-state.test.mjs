/**
 * FIX-GATE06-3 AC-6 — gate steps 20 and 23 (hostname half), as a DEDICATED
 * read-only file.
 *
 * workers_dev:false is permanent post-cutover: GATE06_PREVIEW_URL (the real
 * known preview address) must answer a /d/<token> request with a connection
 * failure or 404 — NEVER 200. Second assertion (R4): the INCUMBENT's own
 * preview address answers 200 at the same path with NO x-holocron-cache —
 * asserted and reported as an ACCEPTED, NAMED exception (the rollback lever,
 * deliberately left live), never a failure.
 *
 * Run:
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs -t "EDGE-PROD/preview-address-answers-nothing-publicly"
 *
 * RED (exported in the CALLING shell, never in the locked run_cmd):
 *   GATE06_PREVIEW_URL=https://docs.holocrnlib.com — a real, currently-live
 *   host; the connection-failure-or-404 assertion fails on a real 200.
 */

import { describe, expect, it } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

const IDENTITY_TOKEN = "mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328";
const PREVIEW_URL =
  process.env.GATE06_PREVIEW_URL?.trim() ||
  "https://holocron-web.justin-d51.workers.dev";
const INCUMBENT_PREVIEW_URL =
  process.env.GATE06_INCUMBENT_PREVIEW_URL?.trim() ||
  "https://holocron-docs-reader.justin-d51.workers.dev";
const TIMEOUT_MS = 30_000;

const EDGE_IT = process.env.CLOUDFLARE_EDGE_IT === "1";
const itEdge = EDGE_IT ? it : it.skip;

async function probe(base) {
  try {
    const res = await fetch(`${base}/d/${IDENTITY_TOKEN}`, {
      headers: { accept: "text/html" },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const cacheHeader = res.headers.get("x-holocron-cache");
    await res.body?.cancel();
    return { status: res.status, cacheHeader: cacheHeader ?? "ABSENT" };
  } catch (error) {
    return {
      status: null,
      connectionFailure: error?.cause?.code ?? error?.message ?? "disconnected",
    };
  }
}

describe("EDGE-PROD — read-only production state (gate06-preview-and-hostname-state)", () => {
  itEdge(
    "EDGE-PROD/preview-address-answers-nothing-publicly",
    async () => {
      const preview = await probe(PREVIEW_URL);
      const incumbent = await probe(INCUMBENT_PREVIEW_URL);

      mkdirSync(path.join(REPO_ROOT, ".tmp", "EDGE-PROD"), { recursive: true });
      writeFileSync(
        path.join(REPO_ROOT, ".tmp", "EDGE-PROD", "preview-address-state.json"),
        `${JSON.stringify(
          {
            at: new Date().toISOString(),
            previewUrl: PREVIEW_URL,
            preview: preview,
            incumbentPreviewUrl: INCUMBENT_PREVIEW_URL,
            incumbent: incumbent,
            acceptedException:
              "the incumbent's own workers.dev preview address is the rollback lever, deliberately left live: 200 with NO x-holocron-cache is the EXPECTED, NAMED exception, never a failure",
          },
          null,
          2,
        )}\n`,
      );

      if (preview.connectionFailure !== undefined) {
        // A connection failure is a legal, recorded outcome.
        expect(preview.connectionFailure).toBeTruthy();
      } else {
        expect(
          preview.status,
          `the preview address ${PREVIEW_URL} must answer 404 (or refuse the connection) — workers_dev:false is permanent post-cutover, never 200`,
        ).toBe(404);
      }

      // The ACCEPTED, NAMED exception — asserted, so a silent regression of
      // the rollback lever is caught, and recorded as an exception, not a
      // failure.
      expect(
        incumbent.status,
        "the incumbent's rollback address must stay reachable (accepted exception)",
      ).toBe(200);
      expect(
        incumbent.cacheHeader,
        "the incumbent's rollback address must carry NO x-holocron-cache (accepted exception, attribution stays successor-only)",
      ).toBe("ABSENT");
    },
    120_000,
  );
});
