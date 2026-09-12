import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * The revocable fixture literal, mirrored (the sprint-05 precedent): the web
 * e2e tree does not statically import platform sources — pulling
 * seed-e2e.ts's module graph into this package's typecheck breaks on
 * platform's own `.ts`-extension imports. The LIVE export values are read at
 * runtime through the real module by the bun one-liner below instead.
 */
export const E2E_REVOKED_SHARE_TOKEN = "share-e2e-revoked";

/**
 * READ06-001 — the sprint-06 circulating-links lane's fixture module (the
 * sprint-05 revocation-fixture precedent: the spec carries only assertions,
 * this module carries the driving).
 *
 * OWNERSHIP OF circulating-tokens.json. The gate reads the manifest at a
 * shell (`jq -r '.tokens[]' … | wc -l`), so the twelve circulating tokens are
 * a COMMITTED file — but it is GENERATED, never hand-written:
 *
 *   bun -e 'import { writeCirculatingTokenManifest } from "./packages/web/e2e/sprint-06/fixtures/circulating-tokens.ts"; await writeCirculatingTokenManifest();'
 *
 * The generator imports PLAT-014's live `E2E_CIRCULATING_SHARE_TOKENS` export
 * and serialises it verbatim. The spec independently re-derives the same list
 * from the same export and FAILS when the committed file drifts — a stale or
 * hand-maintained manifest cannot pass (TC-9).
 *
 * The identity oracle helpers are here too. No /d/<token> response on either
 * worker exposes a document id (packages/platform/src/http/article.ts selects
 * title, content, category, date, created_at, research_type, published_at,
 * updated_at — and NO id), so identity is proved the way a recipient
 * experiences it: the origin JSON's `title` verbatim, plus a prose
 * fingerprint normalised out of the origin JSON's markdown `content` and
 * asserted present in the rendered page. The comparison is CONTAINMENT of
 * normalised prose, never bytes — the legacy worker proxies origin HTML and
 * the successor serves a Next render; the bodies differ by design.
 *
 * The mint driving is here as well: initialize then tools/call over the real
 * platform MCP wire (POST /mcp, Bearer run-scoped HOLO_KEY_MCP), both
 * response envelopes, following `mint-e2e-share-link.mjs` (MCP-005). The
 * spec READS the returned shareUrl/shareToken verbatim and compares against
 * `buildPublicShareUrl` imported from the product (CAP-BFF-04: read, never
 * constructed in the test).
 *
 * This module never assigns E2E_BASE_URL / E2E_ORIGIN_URL (reading them is
 * the contract; the assignment form is a banned pattern), and every network
 * hop is real: nothing here is intercepted, stubbed, or replayed.
 */

/** Absolute repo root (packages/web/e2e/sprint-06/fixtures → five levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
  "..",
);

/** The committed, generated manifest (this task owns it; the gate reads it). */
export const MANIFEST_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "circulating-tokens.json",
);

/** The sprint-06 evidence tree (declared by human-flows.json). */
const EVIDENCE_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures",
  "e2e-evidence",
);

/** The serving Worker base. E2E_BASE_URL repoints it in run commands only. */
export function resolveWorkerBaseUrl(): string {
  return (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
    /\/+$/,
    "",
  );
}

/** The platform origin base. E2E_ORIGIN_URL repoints it in run commands only. */
export function resolveOriginBaseUrl(): string {
  return (process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111").replace(
    /\/+$/,
    "",
  );
}

/** The share_document / unshare_document bearer key is run-scoped, never ambient. */
export function resolveMcpKey(): string {
  return process.env.HOLO_KEY_MCP?.trim() ?? "";
}

/**
 * The live derivation: PLAT-014's export IS the manifest's only source. The
 * REAL module is executed at runtime by bun (the same engine that runs the
 * seed) and its export is read verbatim — never re-typed, never approximated
 * — so the spec's comparison target can never disagree with the seed.
 */
export function derivedCirculatingTokens(): string[] {
  return readLiveTokenExports().circulating;
}

/** The live `E2E_REVOKED_SHARE_TOKEN` export (never re-derived by hand). */
export function derivedRevokedToken(): string {
  return readLiveTokenExports().revoked;
}

/**
 * Import a PRODUCT module at runtime through a computed specifier (the
 * sanctioned MCP-005 driver pattern from mint-e2e-share-link.mjs): the
 * module's REAL code executes and its REAL exports are read, while the
 * static import graph stays inside this package's architecture zones (a
 * static web → platform / web → docs-reader import is a fallow boundary
 * violation). Both target modules are dependency-free, so the runtime's
 * native TypeScript execution loads them directly.
 */
export async function importProductModule(
  rel: string,
): Promise<Record<string, unknown>> {
  const mod: unknown = await import(
    pathToFileURL(path.join(REPO_ROOT, rel)).href
  );
  return mod as Record<string, unknown>;
}

const LIVE_EXPORT_SNIPPET = [
  `import { E2E_CIRCULATING_SHARE_TOKENS, E2E_REVOKED_SHARE_TOKEN } from "./packages/platform/src/db/seed-e2e.ts";`,
  `process.stdout.write(JSON.stringify({ circulating: E2E_CIRCULATING_SHARE_TOKENS, revoked: E2E_REVOKED_SHARE_TOKEN }));`,
].join("\n");

type LiveTokenExports = { circulating: string[]; revoked: string };

let liveExportsCache: LiveTokenExports | null = null;

function readLiveTokenExports(): LiveTokenExports {
  if (liveExportsCache) return liveExportsCache;
  const run = spawnSync("bun", ["-e", LIVE_EXPORT_SNIPPET], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  if (run.status !== 0 || !run.stdout) {
    throw new Error(
      `READ06 circulating fixture: could not read PLAT-014's live export through the real module (bun exit ${run.status}: ${run.stderr.trim().slice(0, 300)}) — bun must be installed and packages/platform/src/db/seed-e2e.ts must compile`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(run.stdout) as LiveTokenExports;
  } catch (error) {
    throw new Error(
      `READ06 circulating fixture: the live-export probe did not print JSON (${error instanceof Error ? error.message : String(error)}): ${run.stdout.slice(0, 200)}`,
    );
  }
  const exports = parsed as LiveTokenExports;
  if (
    !Array.isArray(exports.circulating) ||
    exports.circulating.length === 0 ||
    typeof exports.revoked !== "string"
  ) {
    throw new Error(
      "READ06 circulating fixture: the live export probe returned an unexpected shape (wanted { circulating: string[], revoked: string })",
    );
  }
  liveExportsCache = exports;
  return exports;
}

/** The committed manifest bytes: kind + provenance + the twelve tokens. */
export function manifestBytes(tokens: string[]): string {
  return `${JSON.stringify(
    {
      kind: "sprint-06-circulating-token-manifest",
      generated_from:
        "packages/platform/src/db/seed-e2e.ts:E2E_CIRCULATING_SHARE_TOKENS (PLAT-014)",
      derivation:
        "Object.values(E2E_RETOKENED_SHARE_TOKENS).filter(t => t !== E2E_REVOKED_SHARE_TOKEN).sort()",
      regenerate:
        "bun -e 'import { writeCirculatingTokenManifest } from \"./packages/web/e2e/sprint-06/fixtures/circulating-tokens.ts\"; await writeCirculatingTokenManifest();'",
      tokens,
    },
    null,
    2,
  )}\n`;
}

/**
 * The GENERATOR. Invoked by the committed bun one-liner above — never by the
 * spec: the spec only CHECKS the committed file against the live export, so
 * a stale manifest fails the run instead of being silently refreshed.
 */
export async function writeCirculatingTokenManifest(): Promise<string> {
  writeFileSync(MANIFEST_PATH, manifestBytes(derivedCirculatingTokens()));
  return MANIFEST_PATH;
}

/** Read the committed manifest's token list (shape-checked, fail-closed). */
export function readManifestTokens(): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  } catch (error) {
    throw new Error(
      `READ06 circulating manifest is missing or unparseable at ${MANIFEST_PATH} (${error instanceof Error ? error.message : String(error)}) — regenerate it: bun -e 'import { writeCirculatingTokenManifest } from "./packages/web/e2e/sprint-06/fixtures/circulating-tokens.ts"; await writeCirculatingTokenManifest();'`,
    );
  }
  const tokens = (parsed as { tokens?: unknown }).tokens;
  if (
    !Array.isArray(tokens) ||
    tokens.length === 0 ||
    !tokens.every((token) => typeof token === "string" && token.length > 0)
  ) {
    throw new Error(
      `READ06 circulating manifest at ${MANIFEST_PATH} does not carry a non-empty tokens[] of strings`,
    );
  }
  return tokens;
}

/**
 * The origin-side identity: title verbatim plus the PROSE-HEAD FINGERPRINT of
 * the origin JSON's markdown `content` — the first non-empty block, with
 * markdown block/inline syntax normalised away (heading markers, images,
 * link destinations, emphasis/quote/table punctuation) and whitespace
 * collapsed. Every one of the twelve seeded bodies opens with a plain
 * block, so the fingerprint is ordinary prose on both sides of the render.
 */
export function firstProseFingerprint(content: string): string {
  const firstBlock = String(content).split(/\r?\n\s*\r?\n/)[0] ?? "";
  return firstBlock
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s{0,3}#{1,6}\s+/, ""))
    .join(" ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, "$1")
    .replace(/[*_`>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The rendered side of the oracle: the page's VISIBLE text — script/style
 * subtrees dropped (the Worker's RSC hydration re-embeds the whole body as
 * script data; asserting inside it would let a payload satisfy the oracle
 * without a render), tags stripped, entities decoded, whitespace collapsed.
 */
export function visibleProseText(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
}

/** Every `<img …>` src value in an HTML document, in document order. */
export function imgSrcValues(html: string): string[] {
  return [...html.matchAll(/<img\b[^>]*?\ssrc=["']([^"']*)["']/gi)].map(
    (match) => match[1] ?? "",
  );
}

/**
 * Write one declared artifact (JSON) byte-exact to the sprint-06 evidence
 * tree and return its absolute path (the sprint-05 precedent: the declared
 * path is written explicitly, never left to test.info().attach).
 */
export function writeDeclaredArtifact(
  filename: string,
  value: unknown,
): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const file = path.join(EVIDENCE_DIR, filename);
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  return file;
}

// ── The real MCP wire (initialize → tools/call), both response envelopes ──

type JsonRpcPayload = {
  result?: {
    isError?: boolean;
    structuredContent?: unknown;
    content?: Array<{ type?: string; text?: string }>;
  };
  error?: { code?: number | string; message?: string };
};

const FETCH_TIMEOUT_MS = 15_000;

async function postJsonRpc(
  origin: string,
  mcpKey: string,
  method: string,
  params: Record<string, unknown>,
): Promise<JsonRpcPayload> {
  let response: Response;
  try {
    response = await fetch(`${origin}/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${mcpKey}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(
      `READ06 mint fixture: POST ${origin}/mcp ${method} disconnected (${error instanceof Error ? error.message : String(error)}) — boot the origin: HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts`,
    );
  }
  if (!response.ok) {
    throw new Error(
      `READ06 mint fixture: POST ${origin}/mcp ${method} -> HTTP ${response.status}`,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  let payload: JsonRpcPayload | undefined;
  if (contentType.includes("text/event-stream")) {
    const raw = await response.text();
    const payloads: JsonRpcPayload[] = [];
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice("data:".length).trim();
      if (!data || data === "[DONE]") continue;
      try {
        payloads.push(JSON.parse(data) as JsonRpcPayload);
      } catch {
        // progress comments and keep-alives are not JSON-RPC payloads
      }
    }
    payload = [...payloads]
      .reverse()
      .find(
        (candidate) =>
          candidate.result !== undefined || candidate.error !== undefined,
      );
    if (!payload) {
      throw new Error(
        `READ06 mint fixture: the SSE stream from POST /mcp ${method} contained no JSON-RPC result`,
      );
    }
  } else {
    payload = (await response.json()) as JsonRpcPayload;
  }
  return payload;
}

function toolResultObject(payload: JsonRpcPayload, tool: string): unknown {
  if (payload.error) {
    throw new Error(
      `READ06 mint fixture: tools/call ${tool} returned a JSON-RPC error: ${payload.error.code ?? "?"} ${payload.error.message ?? "unknown"}`,
    );
  }
  const result = payload.result;
  if (!result) {
    throw new Error(`READ06 mint fixture: tools/call ${tool} omitted result`);
  }
  if (result.isError === true) {
    throw new Error(
      `READ06 mint fixture: tools/call ${tool} failed (isError:true): ${result.content?.[0]?.text ?? "tool execution failed"}`,
    );
  }
  const text = result.content?.[0]?.text;
  if (typeof text !== "string" || text.length === 0) {
    throw new Error(
      `READ06 mint fixture: tools/call ${tool} returned empty content`,
    );
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(
      `READ06 mint fixture: tools/call ${tool} content is not JSON: ${text.slice(0, 200)}`,
    );
  }
}

export type MintedShareLink = {
  documentId: string;
  /** Read verbatim from the tool result — never assembled by any caller. */
  shareUrl: string;
  /** Read verbatim from the tool result. */
  shareToken: string;
};

/**
 * Mint ONE fresh share link through the real platform path: a purpose-made
 * throwaway document is stored and then shared over POST /mcp with the
 * run-scoped key, so the minted token is whatever the REAL share_document
 * produced (a fresh `mcp-<uuid>` — never a value the test chose). The only
 * document this lane makes public is the throwaway created here; pair the
 * call with `unshareDocumentViaPlatformApi` so no public link outlives the
 * run. Residue: the platform has no delete verb, so one PRIVATE throwaway
 * document row remains per run at an unguessable uuid.
 */
export async function mintThrowawayShareLinkViaPlatformApi(options: {
  title: string;
  content: string;
}): Promise<MintedShareLink> {
  const origin = resolveOriginBaseUrl();
  const mcpKey = resolveMcpKey();
  if (!mcpKey) {
    throw new Error(
      "READ06 mint fixture: no run-scoped MCP key in the environment — refusing to skip the mint. Set it and re-run: export HOLO_KEY_MCP=e2e-revoke-mcp-key",
    );
  }

  const handshake = await postJsonRpc(origin, mcpKey, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: {
      name: "holocron-web-e2e-circulating-links",
      version: "0.0.0",
    },
  });
  if (handshake.error || !handshake.result) {
    throw new Error(
      `READ06 mint fixture: MCP initialize failed (${JSON.stringify(handshake.error ?? "no result")})`,
    );
  }

  const stored = toolResultObject(
    await postJsonRpc(origin, mcpKey, "tools/call", {
      name: "store_document",
      arguments: { title: options.title, content: options.content },
    }),
    "store_document",
  ) as { documentId?: string; title?: string };
  if (typeof stored.documentId !== "string" || stored.documentId.length === 0) {
    throw new Error(
      `READ06 mint fixture: store_document returned no documentId: ${JSON.stringify(stored).slice(0, 200)}`,
    );
  }

  const shared = toolResultObject(
    await postJsonRpc(origin, mcpKey, "tools/call", {
      name: "share_document",
      arguments: { documentId: stored.documentId },
    }),
    "share_document",
  ) as {
    documentId?: string;
    isPublic?: boolean;
    shareToken?: string;
    shareUrl?: string;
  };
  if (
    typeof shared.shareUrl !== "string" ||
    shared.shareUrl.length === 0 ||
    typeof shared.shareToken !== "string" ||
    shared.shareToken.length === 0
  ) {
    throw new Error(
      `READ06 mint fixture: share_document returned no shareUrl/shareToken: ${JSON.stringify(shared).slice(0, 200)}`,
    );
  }
  return {
    documentId: stored.documentId,
    shareUrl: shared.shareUrl,
    shareToken: shared.shareToken,
  };
}

/**
 * Revoke the throwaway on the real wire and confirm `{documentId,
 * isPublic:false}` — the minted link must never stay public after the run.
 */
export async function unshareDocumentViaPlatformApi(
  documentId: string,
): Promise<{ documentId: string; isPublic: boolean }> {
  const origin = resolveOriginBaseUrl();
  const mcpKey = resolveMcpKey();
  const unshared = toolResultObject(
    await postJsonRpc(origin, mcpKey, "tools/call", {
      name: "unshare_document",
      arguments: { documentId },
    }),
    "unshare_document",
  ) as { documentId?: string; isPublic?: boolean };
  if (unshared.documentId !== documentId || unshared.isPublic !== false) {
    throw new Error(
      `READ06 mint fixture: unshare_document did not confirm {"documentId":"${documentId}","isPublic":false}: ${JSON.stringify(unshared).slice(0, 200)} — revoke it now via tools/call unshare_document`,
    );
  }
  return {
    documentId: unshared.documentId,
    isPublic: unshared.isPublic ?? false,
  };
}
