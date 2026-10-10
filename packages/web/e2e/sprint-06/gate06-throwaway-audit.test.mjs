/**
 * FIX-GATE06-3 AC-10 — read-only audit (shares gate step 25's evidence
 * lineage), as a DEDICATED read-only file.
 *
 * Earlier --fetch-live runs under the pre-restructure driver could leave a
 * throwaway PUBLIC (any failure after the minted link went live, with no
 * reachable cleanup). This audit enumerates the REAL production corpus over
 * the tailnet MCP origin (ORIGIN_MCP_URL, exactly like
 * capture-circulating-baseline.sh's enumerator — read-only wire calls only)
 * for documents titled sprint-06-cutover-verification-… that are STILL
 * public, and REPORTS every hit in evidence (id, title, createdAt when
 * present). It NEVER revokes anything — the operator decides what to do with
 * any hit. The test fails ONLY when the enumeration call itself cannot run.
 *
 * Run:
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs -t "EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs"
 *
 * RED (exported in the CALLING shell, never in the locked run_cmd):
 *   HOLO_KEY_MCP=deliberately-invalid-key — the enumeration 401s, a real
 *   auth failure.
 */

import { describe, expect, it } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mcpCallTool } from "../../scripts/lib/platform-mcp-call.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

const MCP_ORIGIN = (
  process.env.ORIGIN_MCP_URL ?? "https://holocron.tail011a51.ts.net:44111"
).replace(/\/+$/, "");
const MCP_KEY = process.env.HOLO_KEY_MCP?.trim() || "";
const THROWAWAY_TITLE_PREFIX = "sprint-06-cutover-verification-";
// Same fixed discovery battery as capture-circulating-baseline.sh (list page
// + FTS queries); a document matched by none of them is missed — named
// ceiling, widened only if the corpus diverges.
const DISCOVERY_QUERIES = [
  "research",
  "summary",
  "analysis",
  "the",
  "report",
  "figure",
  "architecture",
  "framework",
  "holocron",
  "agent",
  "notes",
  "meeting",
  "review",
  "design",
  "spec",
  "image",
];

const EDGE_IT = process.env.CLOUDFLARE_EDGE_IT === "1";
const itEdge = EDGE_IT ? it : it.skip;

describe("EDGE-PROD — read-only production state (gate06-throwaway-audit)", () => {
  itEdge(
    "EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs",
    async () => {
      expect(
        MCP_KEY.length,
        "no MCP key in the environment — export HOLO_KEY_MCP (the production mcp-scope key) to enumerate the corpus",
      ).toBeGreaterThan(0);

      // Read-only enumeration over the tailnet origin. throwOnError: true so
      // a 401/transport failure THROWS here (the only legal failure mode of
      // this test) instead of a process exit skipping the evidence write.
      const call = (name, args) =>
        mcpCallTool({
          originUrl: MCP_ORIGIN,
          mcpKey: MCP_KEY,
          name,
          args,
          throwOnError: true,
        });

      const candidateIds = new Set();
      const listPage = JSON.parse(
        (await call("list_documents", { limit: 100 })).text,
      );
      for (const doc of listPage.documents ?? []) {
        candidateIds.add(String(doc.id));
      }
      for (const query of DISCOVERY_QUERIES) {
        const search = JSON.parse(
          (await call("search_fts", { query, limit: 100 })).text,
        );
        for (const hit of search.results ?? []) {
          candidateIds.add(String(hit._id));
        }
      }

      const stillPublic = [];
      for (const id of candidateIds) {
        let doc = null;
        try {
          doc = JSON.parse(
            (await call("get_document", { documentId: id })).text,
          );
        } catch {
          continue; // an unreadable row cannot be classified either way
        }
        if (
          doc &&
          typeof doc.title === "string" &&
          doc.title.startsWith(THROWAWAY_TITLE_PREFIX) &&
          doc.isPublic === true
        ) {
          stillPublic.push({
            id,
            title: doc.title,
            createdAt: doc.createdAt ?? null,
            isPublic: doc.isPublic,
          });
        }
      }

      mkdirSync(path.join(REPO_ROOT, ".tmp", "EDGE-PROD"), { recursive: true });
      writeFileSync(
        path.join(REPO_ROOT, ".tmp", "EDGE-PROD", "throwaway-audit.json"),
        `${JSON.stringify(
          {
            at: new Date().toISOString(),
            originMcp: MCP_ORIGIN,
            candidatesExamined: candidateIds.size,
            titlePrefix: THROWAWAY_TITLE_PREFIX,
            stillPublicCount: stillPublic.length,
            stillPublic,
            note: "every hit is REPORTED for the operator and NEVER revoked by this audit; the corpus enumerated here is the production corpus served behind docs.holocrnlib.com",
          },
          null,
          2,
        )}\n`,
      );

      // The ONLY failing condition: the enumeration could not run (a thrown
      // call above). Finding an orphan is REPORTED, never failed on.
      expect(
        candidateIds.size,
        "the enumeration must examine the production corpus behind docs.holocrnlib.com (list + FTS discovery returned nothing)",
      ).toBeGreaterThanOrEqual(1);
    },
    480_000,
  );
});
