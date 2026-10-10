#!/usr/bin/env node
/**
 * MCP-005 — mint a share link over the REAL platform MCP wire, one runnable
 * command for UC-READ-06 AC-2 and the T-READ-024 no-drift contract.
 *
 *   node packages/web/scripts/mint-e2e-share-link.mjs [--document-id <uuid>] [--fetch-live]
 *
 * Reads the LIVE `tools/list` description and the LIVE `tools/call
 * share_document` return value over POST {origin}/mcp (Bearer HOLO_KEY_MCP)
 * and FAILS when their origins disagree — the promise and the behaviour must
 * be one value, never lookalike strings. The token is then tested against the
 * documented shape and BOTH real reader grammars (imported, not re-typed).
 *
 * Printed records (consumed by
 * packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs):
 *   served description: …
 *   shareUrl: https://docs.holocrnlib.com/d/<token>
 *   AC-2 shape ^https://docs\.holocrnlib\.com/d/[A-Za-z0-9_-]+$ -> MATCH
 *   acceptance packages/web/lib/share-token.ts -> yes
 *   acceptance packages/docs-reader/src/reader.ts -> yes
 *   description origin == shareUrl origin -> https://docs.holocrnlib.com (no drift)
 *   mint-e2e-share-link: PASS
 *
 * --fetch-live (OPT-IN, production only): verifies the cutover by creating a
 * PURPOSE-MADE THROWAWAY document on the production platform, sharing THAT
 * (never a document the operator wrote), fetching the returned URL on the
 * real hostname, and revoking the throwaway on BOTH exit paths. The platform
 * has no delete verb — the document tools are exactly get_document,
 * list_documents, share_document, store_document, unshare_document,
 * update_document — so one unshared, private, unreachable throwaway remains
 * per run at an unguessable UUID. That residue is ACCEPTED and PRINTED
 * plainly, never hidden behind a cleanup promise.
 *
 * Honesty contract:
 *   - Fails closed on a missing HOLO_KEY_MCP BEFORE any HTTP, and on a
 *     missing/non-production VERIFY_ORIGIN_URL for --fetch-live (a silent
 *     http://127.0.0.1:4111 fallback would mint into a different database
 *     and report a FALSE cutover failure).
 *   - Probes its target document BEFORE sharing; an absent target dies
 *     naming the seed remedy, never a raw NOT_FOUND.
 *   - On a 403 Access probe it halts naming the policy-attachment remedy.
 *     It never speculates about the credential's length or format (a correct
 *     secret in this account is 54 characters), never prints a secret value,
 *     and never reports this condition as a 404 or a 502.
 *   - Locates the origin, never spawns or fakes one. The key is never
 *     printed (fingerprint only).
 *
 * Exit: 0 = minted and proven (and, with --fetch-live, fetched and revoked);
 *       1 = named failure.
 */

import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  die,
  keyFingerprint,
  mcpCallTool,
  mcpToolsList,
} from "./lib/platform-mcp-call.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

// Seeded revocable fixture (PLAT-012, seed v19, document 19).
const DEFAULT_DOC_ID = "00000000-0000-4000-8000-b00000000013";
// Health probe token: the committed figures fixture (never the revoked one).
const HEALTH_TOKEN = "share-e2e-figures";

const DEFAULT_ORIGIN_URL = "http://127.0.0.1:4111";
const PRODUCTION_ORIGIN_HOST = "origin-docs.holocrnlib.com";
const PRODUCTION_ORIGIN_URL = `https://${PRODUCTION_ORIGIN_HOST}`;
// The documented link shape — one source for both the check and the record.
const SHAPE_TEXT = "^https://docs\\.holocrnlib\\.com/d/[A-Za-z0-9_-]+$";
const SHAPE_RE = new RegExp(SHAPE_TEXT);
const GRAMMAR_WEB_REL = "packages/web/lib/share-token.ts";
const GRAMMAR_READER_REL = "packages/docs-reader/src/reader.ts";
const LIVE_FETCH_TIMEOUT_MS = 30_000;
const THROWAWAY_TITLE_PREFIX = "sprint-06-cutover-verification-";
const THROWAWAY_BODY = [
  "Throwaway cutover-verification document (MCP-005 --fetch-live).",
  "Created by packages/web/scripts/mint-e2e-share-link.mjs, shared once,",
  "fetched once on the real hostname, then unshared on both exit paths.",
  "The platform has no delete verb, so this row remains, private and",
  "unreachable, at an unguessable UUID.",
].join("\n");

// ---------------------------------------------------------------------------
// 0. Flags
// ---------------------------------------------------------------------------

const argv = process.argv.slice(2);
const fetchLive = argv.includes("--fetch-live");
let documentId = DEFAULT_DOC_ID;
let documentIdFlagged = false;
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === "--document-id") {
    documentIdFlagged = true;
    documentId = (argv[i + 1] ?? "").trim();
    if (!documentId) {
      die("--document-id was given an empty value — pass the document UUID");
    }
  }
}
if (fetchLive && documentIdFlagged) {
  die(
    "--fetch-live mints a PURPOSE-MADE throwaway — --document-id applies to the local proof only",
  );
}
if (!/^[0-9a-f-]{36}$/i.test(documentId)) {
  die(`--document-id must be a document UUID, got: ${documentId}`);
}

// ---------------------------------------------------------------------------
// 1. Key resolution — precedes ALL HTTP. Fail closed, screaming, no fallback.
// ---------------------------------------------------------------------------

const keySource = process.env.HOLO_KEY_MCP?.trim()
  ? "HOLO_KEY_MCP"
  : "MCP_API_KEY";
const mcpKey =
  process.env.HOLO_KEY_MCP?.trim() || process.env.MCP_API_KEY?.trim() || "";
if (!mcpKey) {
  die(
    "no MCP key in the environment — refusing to skip the mint or fall back to a direct DB write. " +
      "Set the run-scoped origin key and re-run: " +
      "export HOLO_KEY_MCP=e2e-revoke-mcp-key " +
      "(checked first, then MCP_API_KEY; neither was set). " +
      "The key must match the origin's HOLO_KEY_MCP exactly.",
  );
}
console.log(
  `mcp key: ${keyFingerprint(mcpKey)} (from ${keySource}; scope mcp; never printed)` +
    ` sha256:${createHash("sha256").update(mcpKey).digest("hex").slice(0, 8)}`,
);

// ---------------------------------------------------------------------------
// 2. Origin resolution. --fetch-live is production-locked by preflight ORDER:
//    key, then origin, then the credentialed probe — all BEFORE any create.
// ---------------------------------------------------------------------------

const ORIGIN_URL = (
  process.env.VERIFY_ORIGIN_URL?.trim() || DEFAULT_ORIGIN_URL
).replace(/\/+$/, "");

if (fetchLive) {
  if (!process.env.VERIFY_ORIGIN_URL?.trim()) {
    die(
      `--fetch-live requires VERIFY_ORIGIN_URL=${PRODUCTION_ORIGIN_URL} (the production origin). ` +
        `Refusing the silent ${DEFAULT_ORIGIN_URL} fallback: it would mint into a different ` +
        "database and report a FALSE cutover failure.",
    );
  }
  let host = "";
  try {
    host = new URL(ORIGIN_URL).hostname;
  } catch {
    die(`VERIFY_ORIGIN_URL is not a URL: ${ORIGIN_URL}`);
  }
  if (host !== PRODUCTION_ORIGIN_HOST) {
    die(
      `--fetch-live mints on the PRODUCTION origin only — VERIFY_ORIGIN_URL names ` +
        `${host}, not ${PRODUCTION_ORIGIN_HOST}. Point it at ${PRODUCTION_ORIGIN_URL} ` +
        "or drop --fetch-live for the local proof.",
    );
  }

  // Credentialed read-only probe of the production origin. 200/404 mean the
  // Access policy accepted the service token (the production database holds
  // no share-e2e fixtures, so 404 IS the healthy answer). A 403 is
  // identical to an anonymous request: halt, nothing may be created.
  const headers = { accept: "application/json" };
  if (process.env.CF_ACCESS_CLIENT_ID?.trim()) {
    headers["CF-Access-Client-Id"] = process.env.CF_ACCESS_CLIENT_ID.trim();
  }
  if (process.env.CF_ACCESS_CLIENT_SECRET?.trim()) {
    headers["CF-Access-Client-Secret"] =
      process.env.CF_ACCESS_CLIENT_SECRET.trim();
  }
  let probe;
  try {
    probe = await fetch(`${ORIGIN_URL}/article/${HEALTH_TOKEN}`, {
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(LIVE_FETCH_TIMEOUT_MS),
    });
  } catch (error) {
    die(
      `production origin: disconnected at ${ORIGIN_URL} (${error?.cause?.code ?? error?.message})`,
    );
  }
  await probe.body?.cancel();
  if (probe.status === 403) {
    die(
      "the CF Access service token is not accepted by the Access policy " +
        "(403, identical to an anonymous request). Re-issue it and confirm it is added " +
        `to the Access application for ${PRODUCTION_ORIGIN_HOST}.`,
    );
  }
  if (probe.status !== 200 && probe.status !== 404) {
    die(
      `production origin: unexpected HTTP ${probe.status} on the read-only Access probe at ${ORIGIN_URL}`,
    );
  }
  console.log(
    `origin: connected (${ORIGIN_URL}, Access probe -> ${probe.status})`,
  );
} else {
  // Local default: locate the real origin (never spawn, never fake).
  let res;
  try {
    res = await fetch(`${ORIGIN_URL}/article/${HEALTH_TOKEN}`, {
      headers: { accept: "text/html" },
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    die(
      `origin: disconnected at ${ORIGIN_URL} (${error?.cause?.code ?? error?.message}) — ` +
        "boot it: HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts",
    );
  }
  const body = await res.text();
  if (res.status !== 200 || !body.toLowerCase().includes("<!doctype html")) {
    die(
      `origin: unhealthy at ${ORIGIN_URL} (GET /article/${HEALTH_TOKEN} -> ${res.status}` +
        `${res.status === 200 ? ", not the origin HTML document" : ""}) — ` +
        "seed the corpus (pnpm seed:e2e --reset --json) and boot the origin with HOLO_KEY_MCP set",
    );
  }
  console.log(`origin: connected (${ORIGIN_URL})`);
}

// ---------------------------------------------------------------------------
// 3. The no-drift proof over the real wire. LOCAL mode mints the seeded
//    corpus fixture. --fetch-live mode SKIPS the corpus fixture entirely —
//    production holds no share-e2e corpus — and mints the PURPOSE-MADE
//    THROWAWAY instead: that mint IS the return value under test, and the
//    ONLY document this lane ever makes public is the throwaway created
//    here, never a document the operator wrote.
// ---------------------------------------------------------------------------

// --fetch-live's /mcp wire is the TAILNET origin: VERIFY_ORIGIN_URL is the
// Access-gated tunnel, and an anonymous POST /mcp there answers 403 with
// cf-access-domain, so tools/list died before anything was ever created.
// Same default as capture-circulating-baseline.sh:31,69. The local proof
// keeps the loopback origin it always used.
const MCP_ORIGIN_URL = (
  process.env.ORIGIN_MCP_URL ?? "https://holocron.tail011a51.ts.net:44111"
).replace(/\/+$/, "");

const tools = await mcpToolsList({
  originUrl: fetchLive ? MCP_ORIGIN_URL : ORIGIN_URL,
  mcpKey,
  throwOnError: fetchLive,
});
const served = tools.find((tool) => tool?.name === "share_document");
if (!served) {
  die(
    "tools/list did not serve a share_document entry — nothing to compare against",
  );
}
const description =
  typeof served.description === "string" ? served.description : "";
if (description.length === 0) {
  die(
    "the served share_document description is empty — the comparison has nothing to disagree with",
  );
}
console.log(`served description: ${description}`);

let throwawayId = "";
let throwawayTitle = "";
let shared;
if (fetchLive) {
  throwawayTitle = `${THROWAWAY_TITLE_PREFIX}${randomUUID()}`;
  const stored = await mcpCallTool({
    originUrl: MCP_ORIGIN_URL,
    mcpKey,
    name: "store_document",
    args: {
      title: throwawayTitle,
      content: `${throwawayTitle}\n\n${THROWAWAY_BODY}`,
    },
    throwOnError: true,
  });
  let storedResult;
  try {
    storedResult = JSON.parse(stored.text);
  } catch (error) {
    die(
      `tools/call store_document content is not the store result: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  throwawayId =
    typeof storedResult.documentId === "string" ? storedResult.documentId : "";
  if (!/^[0-9a-f-]{36}$/i.test(throwawayId)) {
    die(
      `tools/call store_document returned no documentId: ${stored.text.slice(0, 200)}`,
    );
  }
  console.log(
    `tools/call store_document via POST /mcp -> {"documentId":"${throwawayId}","title":"${throwawayTitle}"}`,
  );

  // Debug-only overrides (FIX-GATE06-3 TC-9c/TC-9d): corrupt exactly one wire
  // argument so a post-share failure (TC-9c) or the cleanup call itself
  // (TC-9d) can be exercised against the real platform. Never set in a gate.
  const forceShareFailure = process.env.GATE06_FORCE_SHARE_FAILURE === "1";
  const forceUnshareFailure = process.env.GATE06_FORCE_UNSHARE_FAILURE === "1";

  // The try/finally boundary starts NOW — the moment store_document returned
  // a valid documentId — and wraps EVERY subsequent step through the live
  // fetch. Everything inside THROWS (throwOnError: true), so the same
  // catch/finally catches all of them and the unshare always runs once a
  // document is public.
  let liveError = null;
  let cleanupFailed = false;
  let cleanupErrorText = "";
  let unshared = null;
  try {
    shared = await mcpCallTool({
      originUrl: MCP_ORIGIN_URL,
      mcpKey,
      name: "share_document",
      args: {
        documentId: forceShareFailure
          ? `${throwawayId}-forced-failure`
          : throwawayId,
      },
      throwOnError: true,
    });
    let shareResult;
    try {
      shareResult = JSON.parse(shared.text);
    } catch (error) {
      throw new Error(
        `tools/call share_document content is not the share result: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const shareUrl =
      typeof shareResult.shareUrl === "string" ? shareResult.shareUrl : "";
    const shareToken =
      typeof shareResult.shareToken === "string" ? shareResult.shareToken : "";
    if (shareUrl.length === 0 || shareToken.length === 0) {
      throw new Error(
        `tools/call share_document returned no shareUrl/shareToken: ${shared.text.slice(0, 200)}`,
      );
    }
    console.log(`shareUrl: ${shareUrl}`);

    // Both real grammar modules, imported (never re-typed) — node strips the
    // TS types natively; if the running node cannot, name the remedy.
    let webGrammar;
    let readerGrammar;
    try {
      webGrammar = await import(path.join(REPO_ROOT, GRAMMAR_WEB_REL));
      readerGrammar = await import(path.join(REPO_ROOT, GRAMMAR_READER_REL));
    } catch (error) {
      throw new Error(
        `could not load the real grammar modules (${error instanceof Error ? error.message : String(error)}) — ` +
          "run with node >= 23.6 (native TypeScript type stripping)",
      );
    }
    const shapeOk = SHAPE_RE.test(shareUrl);
    const webAccepts =
      typeof webGrammar.isOriginShareToken === "function" &&
      webGrammar.isOriginShareToken(shareToken);
    const readerAccepts =
      typeof readerGrammar.isOriginShareToken === "function" &&
      readerGrammar.isOriginShareToken(shareToken);
    console.log(
      `AC-2 shape ${SHAPE_TEXT} -> ${shapeOk ? "MATCH" : "MISMATCH"}`,
    );
    console.log(
      `acceptance ${GRAMMAR_WEB_REL} -> ${webAccepts ? "yes" : "no"}`,
    );
    console.log(
      `acceptance ${GRAMMAR_READER_REL} -> ${readerAccepts ? "yes" : "no"}`,
    );

    const descriptionOrigin = /https:\/\/[^/\s]+/.exec(description)?.[0] ?? "";
    const shareUrlOrigin = new URL(shareUrl).origin;
    if (descriptionOrigin !== shareUrlOrigin) {
      throw new Error(
        `DESCRIPTION/RETURN DRIFT: the served description promises ${descriptionOrigin} ` +
          `but share_document returned ${shareUrlOrigin} — the promise and the behaviour ` +
          "are not one value (T-READ-024)",
      );
    }
    if (shareUrlOrigin !== "https://docs.holocrnlib.com") {
      throw new Error(
        `both origins agree on ${shareUrlOrigin}, but the public reader origin is ` +
          "https://docs.holocrnlib.com — PUBLIC_DOCS_ORIGIN has drifted",
      );
    }
    if (!shapeOk || !webAccepts || !readerAccepts) {
      throw new Error(
        "the minted token failed the documented shape or a real reader grammar " +
          "(a minted link no reader accepts is a dead circulating link)",
      );
    }
    console.log(
      `description origin == shareUrl origin -> ${shareUrlOrigin} (no drift)`,
    );

    // Live fetch. GATE06_LIVE_FETCH_BASE overrides the base of the fetched
    // URL ONLY; its ONLY default is shareUrl's own origin, and the path is
    // always the real shareUrl's.
    const liveFetchBase = (
      process.env.GATE06_LIVE_FETCH_BASE?.trim() || shareUrlOrigin
    ).replace(/\/+$/, "");
    const liveUrl = `${liveFetchBase}${new URL(shareUrl).pathname}`;
    let live;
    try {
      live = await fetch(liveUrl, {
        headers: { accept: "text/html" },
        redirect: "manual",
        signal: AbortSignal.timeout(LIVE_FETCH_TIMEOUT_MS),
      });
    } catch (error) {
      throw new Error(
        `live fetch disconnected at ${liveUrl} (${error?.cause?.code ?? error?.message})`,
      );
    }
    const liveBody = await live.text();
    const contentType = live.headers.get("content-type") ?? "";
    const cacheHeader = live.headers.get("x-holocron-cache");
    console.log(`live GET ${liveUrl} -> ${live.status}`);
    console.log(`live content-type: ${contentType || "absent"}`);
    console.log(`x-holocron-cache: ${cacheHeader ?? "ABSENT"}`);

    if (live.status !== 200) {
      throw new Error(
        `live GET ${liveUrl} -> ${live.status} (wanted 200) — the minted link does not resolve on the real hostname`,
      );
    }
    if (!contentType.toLowerCase().startsWith("text/html")) {
      throw new Error(
        `live content-type is ${contentType || "absent"} (wanted text/html) — the zone did not serve the reader page`,
      );
    }
    if (!liveBody.includes(throwawayTitle)) {
      throw new Error(
        "the live body does not carry the throwaway's OWN title — it resolved some other document or a cached shell",
      );
    }
    console.log("live body carries the throwaway title -> yes");
    if (!cacheHeader) {
      throw new Error(
        "0 x-holocron-cache headers on the response — the incumbent answered and the cutover has not taken effect",
      );
    }
  } catch (error) {
    liveError = error instanceof Error ? error.message : String(error);
  } finally {
    // Both exit paths revoke. A mid-run crash can leave at most a PRIVATE
    // document at an unguessable UUID — never a public one. The cleanup's own
    // failures are caught HERE, local to the finally (never die(), whose
    // process.exit would cut the finally short), recorded in cleanupFailed,
    // and turned into a non-zero exit AFTER the boundary.
    try {
      const cleanup = await mcpCallTool({
        originUrl: MCP_ORIGIN_URL,
        mcpKey,
        name: "unshare_document",
        args: {
          documentId: forceUnshareFailure
            ? `${throwawayId}-forced-unshare-failure`
            : throwawayId,
        },
        throwOnError: true,
      });
      let parsed;
      try {
        parsed = JSON.parse(cleanup.text);
      } catch {
        parsed = null;
      }
      if (
        !parsed ||
        parsed.documentId !== throwawayId ||
        parsed.isPublic !== false
      ) {
        cleanupFailed = true;
        cleanupErrorText =
          `tools/call unshare_document did not confirm ` +
          `{"documentId":"${throwawayId}","isPublic":false} (got: ${cleanup.text.slice(0, 200)})`;
      } else {
        unshared = parsed;
      }
    } catch (cleanupError) {
      cleanupFailed = true;
      cleanupErrorText =
        cleanupError instanceof Error
          ? cleanupError.message
          : String(cleanupError);
    }
    if (!cleanupFailed) {
      console.log(
        `tools/call unshare_document via POST /mcp -> ${JSON.stringify(unshared)}`,
      );
    }
  }

  if (liveError) {
    die(liveError);
  }
  if (cleanupFailed) {
    process.exitCode = 1;
    console.log(
      `CLEANUP FAILED: tools/call unshare_document for the throwaway did not confirm ` +
        `{"documentId":"${throwawayId}","isPublic":false} — a PUBLIC link to the throwaway may still be ` +
        `circulating. Revoke it now: tools/call unshare_document { documentId: "${throwawayId}" } ` +
        `(${cleanupErrorText})`,
    );
  } else {
    // Plainly stated accepted residue — the platform has 0 delete verbs.
    console.log(
      `accepted residue: 1 unshared throwaway document ${throwawayId} remains (the platform has ` +
        "no delete verb — document tools: get_document, list_documents, share_document, " +
        "store_document, unshare_document, update_document). It is private and unreachable.",
    );
    console.log("mint-e2e-share-link --fetch-live: PASS");
  }
} else {
  // Probe the target BEFORE the share: an absent document must die naming the
  // seed remedy, not a raw NOT_FOUND that sends the runner chasing a revocation
  // that never happened. get_document answers an absent uuid with a literal
  // `null` result (executor.ts: `if (!planeRead.ok || !planeRead.document)
  // return null`) — and older NOT_FOUND errors are classified the same way.
  const probe = await mcpCallTool({
    originUrl: ORIGIN_URL,
    mcpKey,
    name: "get_document",
    args: { documentId },
    allowIsError: true,
  });
  let probeDocument = null;
  try {
    probeDocument = JSON.parse(probe.text);
  } catch {
    probeDocument = null;
  }
  if (probe.isError === true && !/NOT_FOUND/.test(probe.message)) {
    die(`tools/call get_document failed: ${probe.message}`);
  }
  const targetAbsent =
    probe.isError === true ||
    !probeDocument ||
    typeof probeDocument !== "object" ||
    !probeDocument.documentId;
  if (targetAbsent) {
    die(
      `document ${documentId} does not exist — run: pnpm seed:e2e --reset --json`,
    );
  }
  shared = await mcpCallTool({
    originUrl: ORIGIN_URL,
    mcpKey,
    name: "share_document",
    args: { documentId },
  });
  let shareResult;
  try {
    shareResult = JSON.parse(shared.text);
  } catch (error) {
    die(
      `tools/call share_document content is not the share result: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const shareUrl =
    typeof shareResult.shareUrl === "string" ? shareResult.shareUrl : "";
  const shareToken =
    typeof shareResult.shareToken === "string" ? shareResult.shareToken : "";
  if (shareUrl.length === 0 || shareToken.length === 0) {
    die(
      `tools/call share_document returned no shareUrl/shareToken: ${shared.text.slice(0, 200)}`,
    );
  }
  console.log(`shareUrl: ${shareUrl}`);

  // Both real grammar modules, imported (never re-typed) — node strips the TS
  // types natively; if the running node cannot, name the remedy.
  let webGrammar;
  let readerGrammar;
  try {
    webGrammar = await import(path.join(REPO_ROOT, GRAMMAR_WEB_REL));
    readerGrammar = await import(path.join(REPO_ROOT, GRAMMAR_READER_REL));
  } catch (error) {
    die(
      `could not load the real grammar modules (${error instanceof Error ? error.message : String(error)}) — ` +
        "run with node >= 23.6 (native TypeScript type stripping)",
    );
  }
  const shapeOk = SHAPE_RE.test(shareUrl);
  const webAccepts =
    typeof webGrammar.isOriginShareToken === "function" &&
    webGrammar.isOriginShareToken(shareToken);
  const readerAccepts =
    typeof readerGrammar.isOriginShareToken === "function" &&
    readerGrammar.isOriginShareToken(shareToken);
  console.log(`AC-2 shape ${SHAPE_TEXT} -> ${shapeOk ? "MATCH" : "MISMATCH"}`);
  console.log(`acceptance ${GRAMMAR_WEB_REL} -> ${webAccepts ? "yes" : "no"}`);
  console.log(
    `acceptance ${GRAMMAR_READER_REL} -> ${readerAccepts ? "yes" : "no"}`,
  );

  const descriptionOrigin = /https:\/\/[^/\s]+/.exec(description)?.[0] ?? "";
  const shareUrlOrigin = new URL(shareUrl).origin;
  if (descriptionOrigin !== shareUrlOrigin) {
    die(
      `DESCRIPTION/RETURN DRIFT: the served description promises ${descriptionOrigin} ` +
        `but share_document returned ${shareUrlOrigin} — the promise and the behaviour ` +
        "are not one value (T-READ-024)",
    );
  }
  if (shareUrlOrigin !== "https://docs.holocrnlib.com") {
    die(
      `both origins agree on ${shareUrlOrigin}, but the public reader origin is ` +
        "https://docs.holocrnlib.com — PUBLIC_DOCS_ORIGIN has drifted",
    );
  }
  if (!shapeOk || !webAccepts || !readerAccepts) {
    die(
      "the minted token failed the documented shape or a real reader grammar " +
        "(a minted link no reader accepts is a dead circulating link)",
    );
  }
  console.log(
    `description origin == shareUrl origin -> ${shareUrlOrigin} (no drift)`,
  );
  console.log("mint-e2e-share-link: PASS");
}
