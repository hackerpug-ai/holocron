/**
 * FIX-EDGE-006-1 — the cache-fill self-fetch and cache-admission gate,
 * proven against the REAL preview Worker on real edge. No mocks anywhere:
 * the deploy subprocess hits the real Cloudflare account
 * (d5110b1895ee190e145c0c8756f49879), the fetches hit the real
 * holocron-web.<subdomain>.workers.dev address, and the token is a REAL
 * circulating token captured by EDGE-006's zone baseline — never a locally
 * seeded `share-e2e-*` stand-in.
 *
 * Root cause under test: proxy.ts filled `caches.default` through
 * `fetch(request.url, …)` — a same-zone self-subrequest that real edge
 * refuses with the interstitial `error code: 1042`, which then entered the
 * public cache for 60 s (RED evidence: .tmp/FIX-EDGE-006-1/cycle-1/red/).
 * Local `wrangler dev` allows the loop-back, so this file deliberately does
 * NOT test against workerd-localhost — every claim below is about the
 * deployed preview.
 *
 * Run (live-lane convention):
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/fix-edge-006-1-self-fetch.test.mjs
 *
 * Evidence: .tmp/FIX-EDGE-006-1/<cycle>/fix-edge-006-1-*.json
 * (`cycle` defaults to cycle-1; set FIX_EDGE_006_CYCLE to append a new one).
 */

import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

const PINNED_PREVIEW_URL = "https://holocron-web.justin-d51.workers.dev";
// EDGE-006's real-zone baseline (committed red/green evidence source).
const BASELINE_CANDIDATES = [
  path.join(
    REPO_ROOT,
    ".tmp",
    "EDGE-006",
    "cycle-1",
    "green",
    "zone-baseline.json",
  ),
  path.join(
    REPO_ROOT,
    ".tmp",
    "sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures",
    "zone-baseline.json",
  ),
];
const CYCLE = process.env.FIX_EDGE_006_CYCLE ?? "cycle-1";
const EVIDENCE_DIR = path.join(REPO_ROOT, ".tmp", "FIX-EDGE-006-1", CYCLE);

const EDGE_IT = process.env.CLOUDFLARE_EDGE_IT === "1";
const itEdge = EDGE_IT ? it : it.skip;

/**
 * An edge error interstitial: a bare text/plain body of exactly
 * `error code: <n>`. The app's own fail-closed 502 is text/plain too, but it
 * is never cacheable and never stamped — only a fill-path admission (MISS)
 * or a poisoned read (HIT) can carry this shape on a 200/404.
 */
const EDGE_INTERSTITIAL_RE = /^error code: \d+\s*$/;
const APP_DOCUMENT_CONTENT_TYPES = ["text/html", "text/x-component"];

function loadCirculatingToken() {
  for (const candidate of BASELINE_CANDIDATES) {
    if (!existsSync(candidate)) continue;
    const baseline = JSON.parse(readFileSync(candidate, "utf8"));
    const index = Number(process.env.FIX_EDGE_006_TOKEN_INDEX ?? "0");
    const entry = baseline.tokens?.[index] ?? null;
    if (entry?.token) {
      return { token: String(entry.token), source: candidate };
    }
  }
  throw new Error(
    `no real circulating token available — none of ${BASELINE_CANDIDATES.join(", ")} exists or carries tokens`,
  );
}

function evidence(name, data) {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    path.join(EVIDENCE_DIR, name),
    `${JSON.stringify(data, null, 2)}\n`,
  );
}

function deployPreview() {
  return spawnSync("pnpm", ["--filter", "@holocron/web", "deploy:preview"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 900_000,
  });
}

function previewUrlOf(deployRun) {
  const combined = `${deployRun.stdout ?? ""}\n${deployRun.stderr ?? ""}`;
  return (
    /https:\/\/holocron-web\.[a-z0-9-]+\.workers\.dev/i.exec(combined)?.[0] ??
    null
  );
}

/** The deploy's Version ID, and proof the self binding rode the deploy. */
function deployFacts(deployRun) {
  const combined = `${deployRun.stdout ?? ""}\n${deployRun.stderr ?? ""}`;
  return {
    versionId: /Current Version ID: ([0-9a-f-]+)/.exec(combined)?.[1] ?? null,
    selfBindingAttached:
      /env\.SELF \(holocron-web\)\s+Worker/.test(combined) ||
      /SELF.*holocron-web/.test(combined),
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fetch the document, tolerating only deploy-propagation skew: right after
 * `wrangler deploy`, a PoP can briefly keep serving the PREVIOUS version (and
 * this preview Worker's name is shared infrastructure other sprint tasks
 * deploy to). An edge interstitial in that window says nothing about the
 * version under test, so retry a bounded number of times — every attempt is
 * recorded, and a genuine 1042 (the version under test still self-fetching)
 * persists across all of them and fails.
 */
async function fetchDocumentAfterPropagation(
  token,
  attempts = 6,
  backoffMs = 20_000,
) {
  const observed = [];
  let last = null;
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(backoffMs);
    last = await fetchDocument(token);
    observed.push({
      attempt: i + 1,
      at: new Date().toISOString(),
      status: last.status,
      cacheState: last.headers["x-holocron-cache"] ?? null,
      contentType: last.headers["content-type"] ?? null,
      cfCacheStatus: last.headers["cf-cache-status"] ?? null,
      cfRay: last.headers["cf-ray"] ?? null,
      bodyHead: last.body.slice(0, 80),
      bodyIsEdgeInterstitial: isEdgeInterstitial(last),
    });
    if (!isEdgeInterstitial(last)) return { fetched: last, observed };
  }
  return { fetched: last, observed };
}

async function fetchDocument(token) {
  const response = await fetch(`${PINNED_PREVIEW_URL}/d/${token}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(60_000),
  });
  const body = await response.text();
  return {
    status: response.status,
    // Lowercased header names, in arrival order.
    headers: Object.fromEntries(
      [...response.headers].map(([k, v]) => [k.toLowerCase(), v]),
    ),
    body,
  };
}

function isAppDocumentContentType(value) {
  return APP_DOCUMENT_CONTENT_TYPES.some((prefix) =>
    (value ?? "").toLowerCase().startsWith(prefix),
  );
}

/**
 * The claim under test, stated once: a response is the edge interstitial —
 * not this app's render — exactly when its body is a bare `error code: <n>`.
 */
function isEdgeInterstitial(fetched) {
  return EDGE_INTERSTITIAL_RE.test(fetched.body.trim());
}

describe("FIX-EDGE-006-1 — the preview document path is the app's own render, never the 1042 interstitial", () => {
  itEdge(
    "AC-1: GET /d/<real circulating token> carries no edge interstitial",
    async () => {
      const { token, source } = loadCirculatingToken();

      // Deploy THIS worktree's code first, so the proof names the code under
      // test and not whatever the previous deploy happened to leave running.
      const deploy = deployPreview();
      const deployOut = `${deploy.stdout ?? ""}\n${deploy.stderr ?? ""}`;
      expect(
        deploy.status,
        `deploy:preview failed:\n${deployOut.slice(0, 2000)}`,
      ).toBe(0);
      const deployedUrl = previewUrlOf(deploy);
      expect(
        deployedUrl,
        `deploy output named no workers.dev address:\n${deployOut.slice(0, 1000)}`,
      ).toBe(PINNED_PREVIEW_URL);
      const facts = deployFacts(deploy);
      expect(
        facts.selfBindingAttached,
        "deploy output did not attach the SELF service binding — proxy.ts would fall back to the same-zone fetch real edge refuses",
      ).toBe(true);

      const { fetched, observed } = await fetchDocumentAfterPropagation(token);
      const cacheState = fetched.headers["x-holocron-cache"] ?? null;
      const contentType = fetched.headers["content-type"] ?? null;

      // Record BEFORE asserting, so a failure leaves evidence for the reviewer.
      evidence("fix-edge-006-1-ac1-response.json", {
        previewUrl: PINNED_PREVIEW_URL,
        deployVersionId: facts.versionId,
        selfBindingAttached: facts.selfBindingAttached,
        tokenSource: source,
        tokenPrefix: token.slice(0, 5),
        propagationAttempts: observed,
        status: fetched.status,
        cacheState,
        contentType,
        cacheControl: fetched.headers["cache-control"] ?? null,
        cdnCacheControl:
          fetched.headers["cloudflare-cdn-cache-control"] ?? null,
        cfCacheStatus: fetched.headers["cf-cache-status"] ?? null,
        bodyBytes: fetched.body.length,
        bodyHead: fetched.body.slice(0, 160),
        bodyIsEdgeInterstitial: isEdgeInterstitial(fetched),
      });

      // The primary claim: the 1042 interstitial appears nowhere.
      expect(
        fetched.body.includes("error code: 1042"),
        `the edge interstitial leaked through: status=${fetched.status} content-type=${contentType} body=${fetched.body.slice(0, 120)}`,
      ).toBe(false);

      // The response must be one of the app's own shapes:
      //   200 text/html  — a live document render
      //   404 text/html  — the designed withdrawn page
      //   502 no-store   — the app's OWN fail-closed branch (cache-state stamp
      //                    absent by contract). Acceptable while FIX-EDGE-006-2
      //                    / origin availability is pending, and named here.
      const isLiveDocument =
        fetched.status === 200 && isAppDocumentContentType(contentType);
      const isWithdrawnPage =
        fetched.status === 404 && isAppDocumentContentType(contentType);
      const isAppFailClosed =
        fetched.status === 502 &&
        (fetched.headers["cache-control"] ?? "").includes("no-store") &&
        cacheState === null;
      expect(
        isLiveDocument || isWithdrawnPage || isAppFailClosed,
        `response is none of the app's own shapes: status=${fetched.status} content-type=${contentType} cache-state=${cacheState} cache-control=${fetched.headers["cache-control"]}`,
      ).toBe(true);

      // Any 200/404 the boundary answered must carry its cache-state stamp —
      // a stamped-less 200/404 would mean the admission gate swallowed the
      // render silently instead of classifying it.
      if (isLiveDocument || isWithdrawnPage) {
        expect(
          cacheState,
          "a 200/404 app document must carry x-holocron-cache",
        ).toBeTruthy();
      }
    },
    1_200_000,
  );

  itEdge(
    "AC-2: an immediate repeat within the TTL is never a poisoned HIT",
    async () => {
      const { token, source } = loadCirculatingToken();

      // First fetch tolerates the same propagation skew AC-1 tolerates; the
      // SECOND fetch then happens immediately, inside the 60 s TTL window —
      // which is the whole point of this AC.
      const propagation = await fetchDocumentAfterPropagation(token);
      const first = propagation.fetched;
      const second = await fetchDocument(token);

      const record = {
        previewUrl: PINNED_PREVIEW_URL,
        tokenSource: source,
        tokenPrefix: token.slice(0, 5),
        propagationAttempts: propagation.observed,
        first: {
          status: first.status,
          cacheState: first.headers["x-holocron-cache"] ?? null,
          contentType: first.headers["content-type"] ?? null,
          cacheControl: first.headers["cache-control"] ?? null,
          cfCacheStatus: first.headers["cf-cache-status"] ?? null,
          bodyBytes: first.body.length,
          bodyIsEdgeInterstitial: isEdgeInterstitial(first),
        },
        second: {
          status: second.status,
          cacheState: second.headers["x-holocron-cache"] ?? null,
          contentType: second.headers["content-type"] ?? null,
          cacheControl: second.headers["cache-control"] ?? null,
          cfCacheStatus: second.headers["cf-cache-status"] ?? null,
          bodyBytes: second.body.length,
          bodyIsEdgeInterstitial: isEdgeInterstitial(second),
        },
      };
      evidence("fix-edge-006-1-ac2-repeat.json", record);

      // Neither hop may surface the interstitial, in either cache state.
      for (const [label, fetched] of [
        ["first", first],
        ["second", second],
      ]) {
        expect(
          fetched.body.includes("error code: 1042"),
          `${label} response carried the edge interstitial: status=${fetched.status} cache-state=${fetched.headers["x-holocron-cache"]} body=${fetched.body.slice(0, 120)}`,
        ).toBe(false);
      }

      // The poisoning signature, exactly as observed in RED: an interstitial
      // served as a cache HIT with the 60 s pair refreshed. A HIT must be an
      // app document (200/404, text/html) — the app's own fail-closed 502
      // never participates in caching and is never stamped.
      if ((second.headers["x-holocron-cache"] ?? null) === "HIT") {
        expect(
          [200, 404],
          `cache HIT carried non-document status ${second.status}`,
        ).toContain(second.status);
        expect(
          isAppDocumentContentType(second.headers["content-type"]),
          `cache HIT carried non-app content-type ${second.headers["content-type"]}`,
        ).toBe(true);
      }
    },
    180_000,
  );
});
