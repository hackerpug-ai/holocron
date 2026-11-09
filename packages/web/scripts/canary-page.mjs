#!/usr/bin/env node
/**
 * RDR-001 — create, break, restore and status the one production canary page.
 *
 *   node packages/web/scripts/canary-page.mjs create
 *   node packages/web/scripts/canary-page.mjs status [--token <share-token>]
 *   node packages/web/scripts/canary-page.mjs break
 *   node packages/web/scripts/canary-page.mjs restore
 *
 * A 200 is not health (UC-ARCH-05 AC-4). This command owns the one page the
 * watch judges by its content: `create` makes it and shares it once, `break`
 * replaces its body with the drill body so the page keeps answering 200 while
 * the marker is gone, and `restore` puts the marker back on the SAME link.
 *
 * The edit path is the archive's own write door and nothing else: `store_document`,
 * `share_document` and `update_document` over POST `{ORIGIN_MCP_URL}/mcp` with
 * `Bearer HOLO_KEY_MCP`, through the shared `lib/platform-mcp-call.mjs` helper
 * (the same envelope handling, timeout and failure discipline the other web
 * drivers use). No database is ever written directly.
 *
 * `unshare_document` is deliberately absent: on the device it sets
 * `share_token = null`, so a withdrawn canary cannot come back on the same link
 * and the watch would lose its page. `break` edits the body instead.
 *
 * Printed records, exactly the lines the gate steps read (nothing else reaches
 * stdout; the door and the key's fingerprint go to stderr):
 *
 *   create   CANARY_DOCUMENT_ID=<uuid>
 *            CANARY_TOKEN=mcp-<uuid>
 *            canary <origin>/d/<token>: <HTTP status>, marker <marker> present
 *   status   canary <origin>/d/<token>: <HTTP status>, marker <marker> present|absent
 *   break    canary edited: marker removed
 *            canary <origin>/d/<token>: <HTTP status>, marker <marker> absent
 *   restore  canary edited: marker restored
 *            canary <origin>/d/<token>: <HTTP status>, marker <marker> present
 *
 * Honesty contract:
 *   - Fails closed BEFORE any HTTP when `HOLO_KEY_MCP` is unset, and names both
 *     variables it needs from `create` when they are missing.
 *   - Confirms every edit on the LIVE public reader before exiting 0, waiting at
 *     most 120 seconds (the reader caches each page for 60 seconds). A timeout
 *     exits 1 naming the last observation instead of claiming success.
 *   - Never prints the key: `keyFingerprint` only, to stderr.
 *   - Never runs `create` when `CANARY_DOCUMENT_ID` is set, so a second canary
 *     is never made.
 *
 * Exit: 0 = the reader shows what this command claims; 1 = a named failure.
 */

import { CANARY_MARKER, readCanary } from "./lib/canary.mjs";
import { die, keyFingerprint, mcpCallTool } from "./lib/platform-mcp-call.mjs";

/** The document title, rendered by the reader as `<h1 class="reading-title">`. */
const CANARY_TITLE = "Holocron health canary";

/**
 * The healthy body. The marker sits on a line of its own in plain words and
 * hyphens, so markdown renders it as the exact paragraph text the watch looks
 * for; the title and the drill body never carry it.
 */
const HEALTHY_BODY = [
  "This page exists so the holocron health watch can check the public pages by their content.",
  "",
  CANARY_MARKER,
  "",
  "Change it only with node packages/web/scripts/canary-page.mjs break or restore.",
].join("\n");

/**
 * The drill body: a 200 with the wrong content and no marker. Breaking the
 * canary this way keeps the share link answering, which withdrawing it would not.
 */
const DRILL_BODY = [
  "Canary drill in progress: the health marker is removed on purpose.",
  "",
  "Put it back with node packages/web/scripts/canary-page.mjs restore.",
].join("\n");

/** The device platform's door, the same default `mint-e2e-share-link.mjs` uses. */
const DEFAULT_MCP_ORIGIN = "https://holocron.tail011a51.ts.net:44111";

/** The live public reader every claim is confirmed against. */
const DEFAULT_PUBLIC_ORIGIN = "https://docs.holocrnlib.com";

/** The longest a reader's 60-second edge entry can trail one edit, doubled. */
const READER_SETTLE_MS = 120_000;

/** How often the public page is re-read while settling. */
const POLL_EVERY_MS = 3_000;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHARE_TOKEN_RE =
  /^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const USAGE =
  "usage: node packages/web/scripts/canary-page.mjs create|status|break|restore [--token <share-token>]";

const ORIGIN_MCP_URL = (
  process.env.ORIGIN_MCP_URL?.trim() || DEFAULT_MCP_ORIGIN
).replace(/\/+$/, "");

const PUBLIC_DOCS_ORIGIN = (
  process.env.PUBLIC_DOCS_ORIGIN?.trim() || DEFAULT_PUBLIC_ORIGIN
).replace(/\/+$/, "");

/**
 * The bearer, read once. Fails closed before any HTTP: a canary command with no
 * key has nothing to say to the door, and guessing would be a write without
 * credentials.
 */
function requireKey() {
  const key = process.env.HOLO_KEY_MCP?.trim();
  if (!key) {
    console.error(
      "FAIL: HOLO_KEY_MCP is not set — export the production archive key before running the canary command",
    );
    process.exit(1);
  }
  return key;
}

/** The share token, from `--token` or `CANARY_TOKEN`. */
function requireToken(override) {
  const token = (override ?? process.env.CANARY_TOKEN ?? "").trim();
  if (!token) {
    die(
      "CANARY_TOKEN is not set — run `node packages/web/scripts/canary-page.mjs create` once and export the CANARY_TOKEN it printed",
    );
  }
  return token;
}

/** The document id `create` printed once. */
function requireDocumentId() {
  const documentId = (process.env.CANARY_DOCUMENT_ID ?? "").trim();
  if (!documentId) {
    die(
      "CANARY_DOCUMENT_ID is not set — run `node packages/web/scripts/canary-page.mjs create` once and export the CANARY_DOCUMENT_ID it printed",
    );
  }
  return documentId;
}

/** One observation, as the gate steps read it. */
function statusLine(token, observation) {
  const marker = observation.markerPresent ? "present" : "absent";
  return `canary ${PUBLIC_DOCS_ORIGIN}/d/${token}: ${observation.status}, marker ${CANARY_MARKER} ${marker}`;
}

/** Healthy means both halves: a 200 AND the marker. */
function isHealthy(observation) {
  return observation.status === 200 && observation.markerPresent;
}

/** Read the page, representing a transport failure as an observation, not a crash. */
async function observe(token) {
  try {
    return await readCanary(PUBLIC_DOCS_ORIGIN, token);
  } catch (error) {
    console.error(
      `read ${PUBLIC_DOCS_ORIGIN}/d/${token}: ${error?.message ?? String(error)}`,
    );
    return { status: 0, markerPresent: false, version: null };
  }
}

/**
 * Re-read the page until `predicate` holds, or until the bound expires.
 * Returns the last observation either way, so the caller states what it saw.
 */
async function waitFor(token, predicate, timeoutMs = READER_SETTLE_MS) {
  const startedAt = Date.now();
  for (;;) {
    const observation = await observe(token);
    if (predicate(observation)) return observation;
    if (Date.now() - startedAt >= timeoutMs) return observation;
    await new Promise((resolve) => setTimeout(resolve, POLL_EVERY_MS));
  }
}

/** Parse a tool's JSON content, naming the tool when it is not JSON. */
function parseToolResult(text, tool) {
  try {
    return JSON.parse(text);
  } catch (error) {
    die(
      `tools/call ${tool} content is not the JSON result: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/** `status` — one read, one line, and 0 only when the page is healthy. */
async function status(token) {
  const observation = await observe(token);
  console.log(statusLine(token, observation));
  process.exit(isHealthy(observation) ? 0 : 1);
}

/**
 * Edit the canary's body through the real door, then wait for the live reader.
 *
 * `healthyAfter` is what the page must look like once the edit lands: `false`
 * after `break` (200 without the marker), `true` after `restore`. Anything else
 * after the bound is a failure that names the last observation.
 */
async function editBody(
  mcpKey,
  documentId,
  token,
  content,
  editedLine,
  healthyAfter,
) {
  await mcpCallTool({
    originUrl: ORIGIN_MCP_URL,
    mcpKey,
    name: "update_document",
    args: { documentId, content },
    // Throwing, never die(): a `finally` in any caller still runs.
    throwOnError: true,
  });
  console.log(editedLine);

  const observation = await waitFor(
    token,
    (seen) => seen.status === 200 && seen.markerPresent === healthyAfter,
  );
  console.log(statusLine(token, observation));

  if (
    observation.status !== 200 ||
    observation.markerPresent !== healthyAfter
  ) {
    console.error(
      `FAIL: ${PUBLIC_DOCS_ORIGIN}/d/${token} still answers ${observation.status} with the marker ${observation.markerPresent ? "present" : "absent"} after ${READER_SETTLE_MS} ms — the edit did not reach the reader`,
    );
    process.exit(1);
  }
  process.exit(0);
}

/** `create` — store once, share once, print the two values, confirm the reader. */
async function create(mcpKey) {
  const existing = (process.env.CANARY_DOCUMENT_ID ?? "").trim();
  if (existing) {
    // A second canary would leave the watch two pages to disagree about.
    console.log(`canary exists: CANARY_DOCUMENT_ID=${existing}`);
    process.exit(1);
  }

  const stored = await mcpCallTool({
    originUrl: ORIGIN_MCP_URL,
    mcpKey,
    name: "store_document",
    args: { title: CANARY_TITLE, content: HEALTHY_BODY },
    throwOnError: true,
  });
  const storedResult = parseToolResult(stored.text, "store_document");
  const documentId =
    typeof storedResult.documentId === "string" ? storedResult.documentId : "";
  if (!UUID_RE.test(documentId)) {
    die(
      `tools/call store_document returned no documentId: ${stored.text.slice(0, 200)}`,
    );
  }

  const shared = await mcpCallTool({
    originUrl: ORIGIN_MCP_URL,
    mcpKey,
    name: "share_document",
    args: { documentId },
    throwOnError: true,
  });
  const shareResult = parseToolResult(shared.text, "share_document");
  const token =
    typeof shareResult.shareToken === "string" ? shareResult.shareToken : "";
  if (!SHARE_TOKEN_RE.test(token)) {
    die(
      `tools/call share_document returned no mcp- shareToken: ${shared.text.slice(0, 200)}`,
    );
  }

  console.log(`CANARY_DOCUMENT_ID=${documentId}`);
  console.log(`CANARY_TOKEN=${token}`);

  const observation = await waitFor(token, isHealthy);
  console.log(statusLine(token, observation));
  if (!isHealthy(observation)) {
    console.error(
      `FAIL: ${PUBLIC_DOCS_ORIGIN}/d/${token} did not answer 200 with ${CANARY_MARKER} within ${READER_SETTLE_MS} ms (last: ${observation.status})`,
    );
    process.exit(1);
  }
  process.exit(0);
}

/** `--token <value>` and `--token=<value>` are the only flags. */
function parseTokenOverride(args) {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--token") {
      const value = args[index + 1];
      if (!value) die("--token needs a share token");
      return value;
    }
    if (arg.startsWith("--token=")) {
      const value = arg.slice("--token=".length);
      if (!value) die("--token= needs a share token");
      return value;
    }
    die(`unknown argument ${JSON.stringify(arg)}\n${USAGE}`);
  }
  return undefined;
}

/** The four commands, as the gate steps spell them. */
const COMMANDS = new Set(["create", "status", "break", "restore"]);

const [command, ...rest] = process.argv.slice(2);
if (!COMMANDS.has(command)) {
  die(`unknown command ${JSON.stringify(command ?? "")}\n${USAGE}`);
}
const tokenOverride = parseTokenOverride(rest);

// Before any HTTP: no key, no request.
const mcpKey = requireKey();
console.error(
  `canary ${command}: door ${ORIGIN_MCP_URL} (key ${keyFingerprint(mcpKey)}), reader ${PUBLIC_DOCS_ORIGIN}`,
);

switch (command) {
  case "create":
    await create(mcpKey);
    break;
  case "status":
    await status(requireToken(tokenOverride));
    break;
  case "break":
    await editBody(
      mcpKey,
      requireDocumentId(),
      requireToken(tokenOverride),
      DRILL_BODY,
      "canary edited: marker removed",
      false,
    );
    break;
  case "restore":
    await editBody(
      mcpKey,
      requireDocumentId(),
      requireToken(tokenOverride),
      HEALTHY_BODY,
      "canary edited: marker restored",
      true,
    );
    break;
  default:
    die(`unknown command ${JSON.stringify(command ?? "")}\n${USAGE}`);
}
