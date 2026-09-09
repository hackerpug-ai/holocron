import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { APIRequestContext } from "@playwright/test";

/**
 * READ03-005 — the shared unfurl-head fixture for the sprint-04 locked flows.
 *
 * The two flow-bound specs (`opengraph-metadata.spec.ts`, `no-figure-unfurl.spec.ts`)
 * crawl the built Worker with a Slackbot user-agent and decode the composed OG
 * card they advertise. Every piece of shared mechanics lives here ONCE, so the
 * two specs carry only their assertions:
 *
 *   - `SLACKBOT_UA` / `resolveWorkerBaseUrl()` — the crawler identity and the
 *     built Worker base (E2E_BASE_URL repoints it in run commands only; this
 *     module reads it, never assigns it).
 *   - `countMeta` / `extractMetaContent` — attribute-kind-aware meta parsing
 *     (`property=` vs `name=`) over the raw request-context head, the
 *     countMeta/extractMetaContent precedent, order-tolerant.
 *   - `extractPageDatetime` — the page's own `<time datetime>` machine instant.
 *   - `decodePngDimensions` / `fetchCardPng` — the 8-byte PNG signature plus the
 *     big-endian IHDR width/height at byte offsets 16/20 (the bytes 16-24 the
 *     locked contract names), read from the card's real response body.
 *   - `writeDeclaredArtifact` — an explicit-path write to the sprint evidence
 *     tree's declared artifact filename (the FIX-GATE-001 correction: the
 *     declared path is written explicitly on green playback, never left to
 *     `test.info().attach` alone).
 *
 * The built Worker is served OUTSIDE Playwright on 127.0.0.1:8788; nothing here
 * boots, restarts, or purges it, and nothing intercepts a response — every read
 * is the real bytes the Worker serves to a real crawler.
 */

/** The crawler identity the sprint gate pins. */
export const SLACKBOT_UA =
  "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)";

/** Absolute repo root (packages/web/e2e/fixtures → repo root: four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** The built Worker base. E2E_BASE_URL repoints it in run commands only — this
 * module reads it, never reassigns it (a reassignment is a banned pattern). */
export function resolveWorkerBaseUrl(): string {
  return (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
    /\/+$/,
    "",
  );
}

/** The sprint-04 evidence tree (declared by human-flows.json). */
const EVIDENCE_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened",
  "e2e-evidence",
);

/**
 * Write one declared artifact byte-exact to the sprint evidence tree and
 * return its absolute path. The declared filenames are the locked flows'
 * `artifact` values; writing them here — on green playback — is what lands the
 * declared path (test.info().attach alone never does).
 */
export function writeDeclaredArtifact(filename: string, bytes: Buffer): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const file = path.join(EVIDENCE_DIR, filename);
  writeFileSync(file, bytes);
  return file;
}

/** Count `<meta key="…">` elements of a given attribute kind in raw HTML. */
export function countMeta(
  html: string,
  key: string,
  attribute: "property" | "name",
): number {
  const pattern = new RegExp(`<meta[^>]*\\b${attribute}=["']${key}["']`, "gi");
  return (html.match(pattern) ?? []).length;
}

/** Read the `content` of a `<meta key="…">` element, or null when absent. */
export function extractMetaContent(
  html: string,
  key: string,
  attribute: "property" | "name",
): string | null {
  const pattern = new RegExp(
    `<meta[^>]*\\b${attribute}=["']${key}["'][^>]*content=["']([^"']*)["']`,
    "i",
  );
  const match = pattern.exec(html);
  return match ? (match[1] ?? null) : null;
}

/** The page's own machine-readable publication instant (`<time datetime>`). */
export function extractPageDatetime(html: string): string | null {
  const match = /<time[^>]*\bdatetime="([^"]*)"/i.exec(html);
  return match ? (match[1] ?? null) : null;
}

/** The 8-byte PNG signature every composed card body must begin with. */
export const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

/**
 * Read the IHDR width/height from a PNG body (big-endian at byte offsets 16
 * and 20 — the bytes 16-24 the locked contract names). Callers assert the
 * exact 1200x630 geometry; this helper only decodes the real bytes.
 */
export function decodePngDimensions(body: Buffer): {
  width: number;
  height: number;
} {
  return { width: body.readUInt32BE(16), height: body.readUInt32BE(20) };
}

/** The full contract one card response yields, decoded from its real body. */
export type CardPngContract = {
  status: number;
  contentType: string;
  body: Buffer;
  width: number;
  height: number;
};

/**
 * Fetch the composed card at `ogImageUrl` and decode its geometry from the real
 * bytes. No assertion lives here — the caller asserts on the returned contract,
 * so a failing fetch names the route it fetched rather than a helper.
 */
export async function fetchCardPng(
  request: APIRequestContext,
  ogImageUrl: string,
): Promise<CardPngContract> {
  const response = await request.get(ogImageUrl);
  const status = response.status();
  const contentType = response.headers()["content-type"] ?? "";
  const body = Buffer.from(await response.body());
  const { width, height } = decodePngDimensions(body);
  return { status, contentType, body, width, height };
}
