import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { APIRequestContext } from "@playwright/test";

import {
  E2E_REVOKED_DOCUMENT_ID,
  E2E_REVOKED_SHARE_TOKEN,
  ensureRevokedViaPlatformApi,
  resolveOriginBaseUrl,
} from "../../sprint-05/fixtures/revocation";
import { writeDeclaredArtifact } from "./circulating-tokens";

/**
 * READ06-002 — the token-path outcomes lane's fixtures.
 *
 * The six-case matrix, the hostile-path sweep, and the punctuation variants
 * all ride ONE precondition and a handful of small observation helpers, so the
 * spec carries only assertions:
 *
 *   - Token literals — the seed v19 corpus rows this lane owns. The revoked
 *     row is document 19 (`…b00000000013`), the SAME seeded revocable fixture
 *     sprint-05's revocation helper drives: `ensureRevokedViaPlatformApi()`
 *     performs the REAL revocation (`initialize` + `tools/call
 *     unshare_document` over POST /mcp with `Bearer $HOLO_KEY_MCP`), never a
 *     direct database write. It is re-exported here because the matrix's
 *     revoked row IS that helper's row — not a copy of it.
 *   - `resolveOriginRequestLogPath()` — the origin request log the boot
 *     protocol provides: `E2E_ORIGIN_REQUEST_LOG` (the harness's run-scoped
 *     observation channel) when set, else the platform's own default
 *     (`packages/platform/.origin-request-log.jsonl`). AC-2's zero-out-of-
 *     scope check reads THIS file and must fail closed when it is absent —
 *     a missing log is a boot-protocol failure, never a vacuous zero.
 *   - `rawGet()` — a raw HTTP/1.1 GET over a real socket with the caller's
 *     path byte-verbatim. URL parsers normalize `/../` segments before the
 *     request ever leaves the process; a hostile path swept through the
 *     request fixture would arrive at the Worker already rewritten. The
 *     socket is the ground truth a real attacker's client produces
 *     (`curl --path-as-is`), and the only way the Worker genuinely sees the
 *     hostile shape AC-2 names.
 *   - `fetchDocumentOutcome()` — a manual-redirect GET chain for the
 *     matrix and punctuation cases, recording every hop so a sign-in
 *     redirect can never hide behind a followed Location.
 *   - `writeLaneArtifact()` — the explicit-path write to this task's
 *     `.tmp/READ06-002/` evidence tree (the revocation helper's
 *     declared-artifact precedent), so each run's captured values survive
 *     next to the run logs.
 *
 * Nothing here boots, restarts, purges, or intercepts the stack: the built
 * Worker and the Hono origin are started OUTSIDE Playwright (the managed
 * `pnpm e2e:web --hold` harness), and every response observed is the real
 * bytes of the real services.
 */

/** The seeded public figures document (PLAT-014, seed v19, document 12). */
export const VALID_PUBLIC_TOKEN = "share-e2e-figures";

/** The literal the valid-public oracle asserts (`bodyCarriesTitle`). */
export const DOCUMENT_TITLE = "Edge Inference Cost Curves";

/** The bound canonical public origin (EDGE-005) page URL for the figures doc. */
export const CANONICAL_PAGE_URL = `https://docs.holocrnlib.com/d/${VALID_PUBLIC_TOKEN}`;

/** A token that was never minted — grammar-valid, no row behind it. */
export const NEVER_MINTED_TOKEN = "share-e2e-neverminted";

/**
 * The revoked row: re-exported verbatim from the sprint-05 revocation fixture.
 * FIX-GATE06-1: `writeDeclaredArtifact` is the sprint-06 declared-artifact
 * writer, re-exported verbatim. human-flows.json declares this lane's flow
 * artifact under the sprint-06 e2e-evidence tree, which run_flow.py grades.
 */
export {
  E2E_REVOKED_DOCUMENT_ID as REVOKED_DOCUMENT_ID,
  E2E_REVOKED_SHARE_TOKEN as REVOKED_TOKEN,
  ensureRevokedViaPlatformApi as ensureReallyRevokedViaMcpWire,
  resolveOriginBaseUrl,
  writeDeclaredArtifact,
};

// Local binding — the precondition driver below calls it directly.
const ensureReallyRevokedViaMcpWire = ensureRevokedViaPlatformApi;

/** The serving base. E2E_BASE_URL repoints it in run commands only. */
export function resolveBaseUrl(): string {
  return (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
    /\/+$/,
    "",
  );
}

/** Absolute repo root (packages/web/e2e/sprint-06/fixtures → five levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
  "..",
);

/**
 * The origin request log the run's boot protocol provides. The harness
 * exports `E2E_ORIGIN_REQUEST_LOG`; a manually booted origin without the
 * override writes the platform default. AC-2 asserts this file EXISTS and
 * GREW — an absent log fails the test (named remedy), it never reads as zero.
 */
export function resolveOriginRequestLogPath(): string {
  const fromEnv = process.env.E2E_ORIGIN_REQUEST_LOG?.trim();
  return (
    fromEnv ||
    path.join(REPO_ROOT, "packages/platform/.origin-request-log.jsonl")
  );
}

/** The non-empty JSONL lines of a request log (absent file → empty array). */
export function readRequestLogLines(logPath: string): string[] {
  if (!existsSync(logPath)) return [];
  return readFileSync(logPath, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0);
}

/** Crawler-shaped identity, the same one canonical-origin.spec.ts rides. */
const SLACKBOT_UA =
  "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)";

export type RawGetResult = {
  status: number;
  contentType: string;
  location: string;
  body: string;
};

/**
 * A raw HTTP/1.1 GET with `rawPath` sent byte-verbatim — no client-side URL
 * normalization of dot segments. Real socket to the real Worker; nothing
 * intercepted or replayed.
 */
export function rawGet(
  servingBase: string,
  rawPath: string,
): Promise<RawGetResult> {
  return new Promise((resolve, reject) => {
    // The base is parsed for host/port only; the hostile path is never handed
    // to a URL constructor.
    const target = new URL(servingBase);
    const request = http.request(
      {
        hostname: target.hostname,
        port: target.port,
        path: rawPath,
        method: "GET",
        headers: {
          host: target.host,
          "user-agent": SLACKBOT_UA,
          accept: "text/html",
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          resolve({
            status: response.statusCode ?? 0,
            contentType: response.headers["content-type"] ?? "",
            location: response.headers.location ?? "",
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    request.on("error", reject);
    request.end();
  });
}

export type DocumentOutcome = {
  /** Every status observed along the chain, first request first. */
  statusChain: number[];
  /** Every Location followed along the chain (empty when unredirected). */
  redirectTargets: string[];
  finalStatus: number;
  finalPath: string;
  contentType: string;
  body: string;
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * GET a /d/ path through the request fixture with redirects followed MANUALLY
 * (maxRedirects: 0 + explicit hops), so every intermediate status and every
 * Location is recorded — a 302 to /sign-in can never be silently swallowed by
 * a following client.
 */
export async function fetchDocumentOutcome(
  request: APIRequestContext,
  requestPath: string,
  maxHops = 4,
): Promise<DocumentOutcome> {
  const baseUrl = resolveBaseUrl();
  let currentPath = requestPath;
  const statusChain: number[] = [];
  const redirectTargets: string[] = [];

  for (let hop = 0; hop <= maxHops; hop += 1) {
    const response = await request.get(`${baseUrl}${currentPath}`, {
      headers: { accept: "text/html" },
      maxRedirects: 0,
    });
    const status = response.status();
    statusChain.push(status);
    if (!REDIRECT_STATUSES.has(status)) {
      return {
        statusChain,
        redirectTargets,
        finalStatus: status,
        finalPath: currentPath,
        contentType: response.headers()["content-type"] ?? "",
        body: await response.text(),
      };
    }
    const location = response.headers().location ?? "";
    if (!location) {
      return {
        statusChain,
        redirectTargets,
        finalStatus: status,
        finalPath: currentPath,
        contentType: response.headers()["content-type"] ?? "",
        body: await response.text(),
      };
    }
    redirectTargets.push(location);
    const resolved = new URL(location, `${baseUrl}${currentPath}`);
    currentPath = `${resolved.pathname}${resolved.search}`;
  }
  throw new Error(
    `token-matrix fixture: ${requestPath} did not settle within ${maxHops} redirects (chain: ${statusChain.join(" -> ")})`,
  );
}

/** The `<link rel="canonical">` href of an HTML body, or null. */
export function canonicalHref(html: string): string | null {
  const match =
    /<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i.exec(html);
  return match ? (match[1] ?? null) : null;
}

/** Write one lane artifact byte-exact and return its absolute path. */
export function writeLaneArtifact(filename: string, payload: unknown): string {
  const artifactDir = path.join(REPO_ROOT, ".tmp", "READ06-002");
  mkdirSync(artifactDir, { recursive: true });
  const file = path.join(artifactDir, filename);
  writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`);
  return file;
}

export type MatrixPrecondition = {
  /** Always true on return — the fixture is confirmed revoked. */
  revoked: true;
  /** true when this run performed the unshare; false on the idempotent replay. */
  fresh: boolean;
  /** The post-revocation ORIGIN-direct GET status (wanted: 404). */
  postRevocationOriginStatus: number;
};

const FETCH_TIMEOUT_MS = 15_000;

/**
 * The lane's fixture precondition: document 19 is REALLY unshared through the
 * real MCP wire before any matrix fetch (the sprint-05 helper — origin-direct
 * pre-GET, `tools/call unshare_document` over POST /mcp, post-GET 404), then
 * one more origin-direct GET records the receipt this lane's artifact carries.
 * An unseeded corpus surfaces as the helper's honest NOT_FOUND error naming
 * `pnpm seed:e2e` — never a skip, never a direct database write.
 */
export async function ensureTokenMatrixPreconditions(): Promise<MatrixPrecondition> {
  const receipt = await ensureReallyRevokedViaMcpWire();

  const origin = resolveOriginBaseUrl();
  const response = await fetch(`${origin}/article/${E2E_REVOKED_SHARE_TOKEN}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const postRevocationOriginStatus = response.status;
  await response.text();
  if (postRevocationOriginStatus !== 404) {
    throw new Error(
      `token-matrix fixture: post-revocation origin GET /article/${E2E_REVOKED_SHARE_TOKEN} -> ${postRevocationOriginStatus} (wanted 404)`,
    );
  }
  return {
    revoked: true,
    fresh: receipt.fresh,
    postRevocationOriginStatus,
  };
}
