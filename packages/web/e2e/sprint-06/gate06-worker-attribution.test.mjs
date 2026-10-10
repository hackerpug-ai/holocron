/**
 * FIX-GATE06-3 AC-5 — THE SPRINT GATE (gate step 22), as a DEDICATED
 * read-only file.
 *
 * Pins a real, currently-circulating production token and its recorded
 * identity as literal constants (the token-matrix-live.spec.ts pattern — no
 * cross-test .tmp read): a GET at GATE06_GATE_URL_BASE must answer 200 and
 * carry ALL THREE identity facts together — the pinned title, the pinned
 * prose-fingerprint excerpt, and the x-holocron-cache attribution header
 * only the successor Worker stamps. Figure-count identity is asserted ONLY
 * when the pinned baseline record shows figures >= 1; today it records 0,
 * honestly (NO_FIGURE_BEARING_SHARED_DOCUMENT corpus amendment).
 *
 * Run:
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs -t "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname"
 *
 * RED (exported in the CALLING shell, never in the locked run_cmd):
 *   GATE06_GATE_URL_BASE=https://holocron-docs-reader.justin-d51.workers.dev
 *   — the incumbent's OWN workers.dev address answers 200 with the identical
 *   pinned title but ZERO x-holocron-cache, so the ATTRIBUTION assertion
 *   specifically fails (content matches, header does not).
 */

import { describe, expect, it } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

// Captured once from production, alongside the fingerprint below. Re-pinning
// a NEW identity token is a deliberate, explicit code change — never a side
// effect of a later run.
const IDENTITY_TOKEN = "mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328";
const IDENTITY_TITLE =
  "The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory";
const IDENTITY_FINGERPRINT =
  "Ship Commander is a software factory: a machine that turns intent into landed code";
// The pinned token's OWN recorded figure count (captured with the token).
const PINNED_BASELINE_FIGURES = 0;

const GATE_URL_BASE =
  process.env.GATE06_GATE_URL_BASE?.trim() || "https://docs.holocrnlib.com";
const TIMEOUT_MS = 30_000;

const EDGE_IT = process.env.CLOUDFLARE_EDGE_IT === "1";
const itEdge = EDGE_IT ? it : it.skip;

describe("EDGE-PROD — read-only production state (gate06-worker-attribution)", () => {
  itEdge(
    "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname",
    async () => {
      const url = `${GATE_URL_BASE}/d/${IDENTITY_TOKEN}`;
      const res = await fetch(url, {
        headers: { accept: "text/html" },
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body = await res.text();
      const cacheHeader = res.headers.get("x-holocron-cache");
      const figureCount = (body.match(/<img[\s>]/g) ?? []).length;

      mkdirSync(path.join(REPO_ROOT, ".tmp", "EDGE-PROD"), { recursive: true });
      writeFileSync(
        path.join(REPO_ROOT, ".tmp", "EDGE-PROD", "worker-attribution.json"),
        `${JSON.stringify(
          {
            at: new Date().toISOString(),
            url,
            status: res.status,
            cacheHeader: cacheHeader ?? "ABSENT",
            titlePresent: body.includes(IDENTITY_TITLE),
            fingerprintPresent: body.includes(IDENTITY_FINGERPRINT),
            servedFigureCount: figureCount,
            pinnedBaselineFigures: PINNED_BASELINE_FIGURES,
            figureClause:
              "asserted only when PINNED_BASELINE_FIGURES >= 1; today 0 (recorded NO_FIGURE_BEARING_SHARED_DOCUMENT corpus fact), never fabricated",
          },
          null,
          2,
        )}\n`,
      );

      expect(
        res.status,
        `the live hostname must resolve the pinned token at ${url}`,
      ).toBe(200);
      expect(
        cacheHeader,
        "the pinned token's page must carry x-holocron-cache — the attribution header only the successor Worker stamps (the incumbent's own address serves identical content with ZERO such header)",
      ).toBeTruthy();
      expect(
        body,
        "the served page must carry the pinned production title",
      ).toContain(IDENTITY_TITLE);
      expect(
        body,
        "the served page must carry the pinned prose-fingerprint excerpt",
      ).toContain(IDENTITY_FINGERPRINT);
      if (PINNED_BASELINE_FIGURES >= 1) {
        expect(
          figureCount,
          "figure-count identity against the pinned baseline (>= 1)",
        ).toBeGreaterThanOrEqual(PINNED_BASELINE_FIGURES);
      }
    },
    120_000,
  );
});
