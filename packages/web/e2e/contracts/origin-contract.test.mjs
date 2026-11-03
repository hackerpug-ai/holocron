/**
 * BFF-001 — the cockpit's origin contract, pinned from the running device stack.
 *
 * Every judged answer comes from a LIVE hop to the origin: `mcpCallTool`
 * (initialize + tools/call, `throwOnError` with `allowIsError`) for the five
 * MCP tools, and plain `fetch` for the document-asset route. The committed
 * fixtures are an oracle for SHAPE only: `BFF-001/pins fixtures` reads that
 * file and runs every recorded answer through the same table, and nothing is
 * ever served or replayed from it.
 *
 * The key-and-type table is a hand copy of the checks the cockpit's mappers
 * make, so a renamed, missing or retyped key fails here before it fails a
 * screen:
 *   packages/web/server/device/mcp.ts :204-228  the isError NOT_FOUND read
 *   packages/web/server/device/mcp.ts :272-357  list rows, facets, totalCount
 *   packages/web/server/device/mcp.ts :367-435  search rows, facets,
 *     searchMethod (BFF-101, on the --search-corpus world)
 *   packages/web/server/device/mcp.ts :442-541  the 13 record keys, bare-null
 *   packages/web/server/device/mcp.ts :663-735  share (4) and unshare (2)
 *   packages/web/server/device/assets.ts :39-88 200 + Content-Type, 404
 *
 * Target switch (published interface for DOOR-010 / DOOR-019 / DOOR-012):
 * with ORIGIN_CONTRACT_URL set, this lane starts no hold script, reads
 * ORIGIN_CONTRACT_KEY and ORIGIN_CONTRACT_DOCUMENT_ID, and checks key names
 * and types only — the 19-document values belong to the held device.
 *
 * Preconditions for the held run: PostgreSQL 18 (resolved the way bff-003's
 * `pg18Bin` does), bun, and nothing else.
 */

import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { mcpCallTool } from "../../scripts/lib/platform-mcp-call.mjs";

// ── paths and run-scoped switch ──────────────────────────────────────────

const contractsDir = import.meta.dir;
const webRoot = path.resolve(contractsDir, "..", "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const HOLD_SCRIPT = path.join(contractsDir, "hold-device-stack.mjs");
const FIXTURES_PATH = path.join(contractsDir, "origin-contract.fixtures.json");
const EVIDENCE_DIR = path.join(repoRoot, ".tmp", "BFF-001");

const ORIGIN_CONTRACT_RECORD = process.env.ORIGIN_CONTRACT_RECORD === "1";
const TARGET_URL = process.env.ORIGIN_CONTRACT_URL;
const TARGET_KEY = process.env.ORIGIN_CONTRACT_KEY;

/** True when the answers come from the stack this lane holds itself. */
const heldDevice = TARGET_URL === undefined || TARGET_URL === "";

// ── the seeded default world (holo seed:e2e --reset --json) ──────────────

const DOC_FIGURES = "00000000-0000-4000-8000-b0000000000c";
const DOC_LEGACY_SHARED = "00000000-0000-4000-8000-b00000000013";
const DOC_OTHER = "00000000-0000-4000-8000-b00000000001";
const DOC_ABSENT = "00000000-0000-4000-8000-b000000000ff";
const DOC_FIGURES_TITLE = "Edge Inference Cost Curves";
const DOC_FIGURES_TOKEN = "share-e2e-figures";
const DOC_LEGACY_TOKEN = "share-e2e-revoked";
const SHARE_URL_PREFIX = "https://docs.holocrnlib.com/d/";
const ASSET_ID = "00000000-0000-77cf-a990-297acca9f8ce";
const ASSET_SHA256 =
  "305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6";
const EXPECTED_SEED = { documents: 19, document_assets: 6 };
const MINTED_TOKEN_RE =
  /^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The seven recorded answers the fixtures file carries. */
const FIXTURE_KEYS = [
  "list_documents",
  "get_document.hit",
  "get_document.miss",
  "share_document",
  "unshare_document",
  "not_found",
  "asset_route",
  "hybrid_search",
];

const BOOT_DEADLINE_MS = 420_000;

// ── BFF-101 — the search-corpus world (hold script --search-corpus) ──────

const EXPECTED_SEARCH_SEED = {
  documents: 200,
  document_assets: 6,
  nullEmbeddingCount: 0,
};
const SEARCH_EVIDENCE_DIR = path.join(repoRoot, ".tmp", "BFF-101");
/** The corpus hold's first line waits on a fleet-embedded 200-document seed. */
const SEARCH_BOOT_DEADLINE_MS = 1_200_000;
const SEARCH_KNOWN_HIT_ARGS = {
  query: "cost per token across providers",
  limit: 20,
  scope: "documents",
  filters: { category: "research" },
};
const SEARCH_NO_MATCH_ARGS = {
  query: "quarterly amphibian logistics",
  limit: 20,
  scope: "documents",
  filters: { category: "category-no-document-carries" },
};
const SEARCH_KNOWN_HIT_TITLE = "Edge Inference Cost Curves";

// ── the key-and-type table ───────────────────────────────────────────────

const KINDS = {
  string: (value) => typeof value === "string",
  boolean: (value) => typeof value === "boolean",
  integer: (value) => Number.isInteger(value),
  "finite-number": (value) =>
    typeof value === "number" && Number.isFinite(value),
  array: (value) => Array.isArray(value),
  object: (value) =>
    value !== null && typeof value === "object" && !Array.isArray(value),
  "string-or-null": (value) => typeof value === "string" || value === null,
};

function observedType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") {
    return Number.isInteger(value) ? "integer" : "number";
  }
  return typeof value;
}

function passed(checked) {
  return { ok: true, checked, key: null, message: null };
}

function refused(checked, key, detail) {
  return {
    ok: false,
    checked,
    key,
    message: `BFF-001: ${detail}`,
  };
}

/**
 * One pinned field: its key, the types the cockpit reads it as, and — for a
 * nested object or an array of rows — the same check one level down.
 * `optional` marks a key the mappers tolerate absent (mapDeviceRow's nullable
 * row keys); a key that must be PRESENT is never optional, so an absent
 * nullable key is a refusal and never a fabricated `null`.
 */
function checkFields(contract, value, prefix = "") {
  if (!KINDS.object(value)) {
    return refused(
      0,
      prefix || "structuredContent",
      `key "${prefix || "structuredContent"}" must be object, got ${observedType(value)}`,
    );
  }
  let checked = 0;
  for (const field of contract) {
    const at = prefix ? `${prefix}.${field.key}` : field.key;
    const types = field.types.join(" | ");
    const present =
      Object.hasOwn(value, field.key) && value[field.key] !== undefined;
    if (!present) {
      if (field.optional) continue;
      return refused(
        checked,
        field.key,
        `key "${at}" is missing (pinned ${types})`,
      );
    }
    const observed = value[field.key];
    if (!field.types.some((kind) => KINDS[kind](observed))) {
      return refused(
        checked,
        field.key,
        `key "${at}" must be ${types}, got ${observedType(observed)}`,
      );
    }
    checked += 1;
    if (field.equals !== undefined && observed !== field.equals) {
      return refused(
        checked - 1,
        field.key,
        `key "${at}" must equal ${JSON.stringify(field.equals)}, got ${JSON.stringify(observed)} (pinned ${types})`,
      );
    }
    if (field.nonEmpty && observed.length === 0) {
      return refused(
        checked - 1,
        field.key,
        `key "${at}" must be a non-empty ${types}, got ""`,
      );
    }
    if (field.fields) {
      const nested = checkFields(field.fields, observed, at);
      if (!nested.ok) return nested;
      checked += nested.checked;
    }
    if (field.itemTypes) {
      for (let index = 0; index < observed.length; index += 1) {
        if (!field.itemTypes.some((kind) => KINDS[kind](observed[index]))) {
          return refused(
            checked,
            field.key,
            `key "${at}[${index}]" must be ${field.itemTypes.join(" | ")}, got ${observedType(observed[index])}`,
          );
        }
        checked += 1;
      }
    }
    if (field.each) {
      for (let index = 0; index < observed.length; index += 1) {
        const row = checkFields(field.each, observed[index], `${at}[${index}]`);
        if (!row.ok) return row;
        checked += row.checked;
      }
    }
  }
  return passed(checked);
}

/** How many pinned leaves one answer must carry. */
function totalFields(contract) {
  let total = 0;
  for (const field of contract) {
    if (!field.optional) total += 1;
    if (field.fields) total += totalFields(field.fields);
  }
  return total;
}

/**
 * Judge one `tools/call` answer: `structuredContent` only, never the JSON
 * text in `content` — an answer that carries the same keys as text and no
 * `structuredContent` is refused by name.
 */
function judgeStructuredAnswer(contract, answer) {
  const total = totalFields(contract);
  if (!KINDS.object(answer)) {
    return {
      ...refused(
        0,
        "structuredContent",
        `the answer must be a tools/call result object, got ${observedType(answer)}`,
      ),
      total,
    };
  }
  const structuredContent = answer.structuredContent;
  if (structuredContent === undefined || structuredContent === null) {
    return {
      ...refused(
        0,
        "structuredContent",
        `key "structuredContent" is missing; the cockpit's mappers read structuredContent only, never the content text`,
      ),
      total,
    };
  }
  return { ...checkFields(contract, structuredContent), total };
}

/**
 * mcp.ts:524-541 — the miss is the device's EXACT bare null: no
 * `structuredContent`, `isError` not true, exactly one text item reading
 * `null`. Anything else is a shape we cannot read.
 */
function judgeBareNullMiss(answer) {
  if (!KINDS.object(answer)) {
    return refused(
      0,
      "content",
      `the miss answer must be a tools/call result object, got ${observedType(answer)}`,
    );
  }
  if (answer.structuredContent !== undefined) {
    return refused(
      0,
      "structuredContent",
      `key "structuredContent" must be absent on the bare-null miss`,
    );
  }
  if (answer.isError === true) {
    return refused(
      0,
      "isError",
      `key "isError" must not be true on the bare-null miss`,
    );
  }
  const content = answer.content;
  if (!Array.isArray(content) || content.length !== 1) {
    return refused(
      0,
      "content",
      `key "content" must hold exactly 1 item on the bare-null miss, got ${Array.isArray(content) ? content.length : observedType(content)}`,
    );
  }
  const item = content[0];
  if (!KINDS.object(item) || item.type !== "text") {
    return refused(
      0,
      "content",
      `key "content[0].type" must be string "text", got ${observedType(item?.type)}`,
    );
  }
  if (item.text !== "null") {
    return refused(
      0,
      "content",
      `key "content[0].text" must be the bare null, got ${JSON.stringify(item.text)}`,
    );
  }
  return passed(1);
}

/**
 * mcp.ts:204-228 — the cockpit reads ONLY `code` from the JSON text of an
 * `isError` answer; a code other than NOT_FOUND, or text that is not JSON,
 * stays a bad response.
 */
function judgeNotFoundAnswer(answer) {
  if (!KINDS.object(answer)) {
    return refused(
      0,
      "isError",
      `the answer must be a tools/call result object, got ${observedType(answer)}`,
    );
  }
  if (answer.isError !== true) {
    return refused(
      0,
      "isError",
      `key "isError" must be true, got ${observedType(answer.isError)}`,
    );
  }
  const content = answer.content;
  const first = Array.isArray(content) ? content[0] : undefined;
  if (
    !KINDS.object(first) ||
    first.type !== "text" ||
    !KINDS.string(first.text)
  ) {
    return refused(
      0,
      "content",
      `key "content[0].text" must be a string carrying {code, message}, got ${observedType(first?.text)}`,
    );
  }
  let body;
  try {
    body = JSON.parse(first.text);
  } catch {
    return refused(
      0,
      "content",
      `key "content[0].text" must parse as JSON carrying {code, message}`,
    );
  }
  if (!KINDS.object(body) || body.code !== "NOT_FOUND") {
    return refused(
      0,
      "code",
      `key "content[0].text".code must be "NOT_FOUND", got ${JSON.stringify(body?.code)}`,
    );
  }
  if (
    KINDS.object(answer.structuredContent) &&
    answer.structuredContent.isPublic === true
  ) {
    return refused(
      0,
      "structuredContent",
      `key "structuredContent.isPublic" must not be true on a NOT_FOUND answer`,
    );
  }
  return passed(1);
}

/**
 * assets.ts:39-88 — status 200 with a `Content-Type` (and bytes), status 404
 * for a not-found. Every other status is "unavailable".
 */
function judgeAssetRoute(recorded) {
  if (!KINDS.object(recorded)) {
    return refused(
      0,
      "hit",
      `the asset route record must be an object, got ${observedType(recorded)}`,
    );
  }
  const hit = recorded.hit;
  if (!KINDS.object(hit)) {
    return refused(
      0,
      "hit",
      `key "hit" must be object, got ${observedType(hit)}`,
    );
  }
  if (!KINDS.integer(hit.status)) {
    return refused(
      0,
      "status",
      `key "hit.status" must be integer, got ${observedType(hit.status)}`,
    );
  }
  if (!KINDS.string(hit.contentType)) {
    return refused(
      0,
      "contentType",
      `key "hit.contentType" must be string, got ${observedType(hit.contentType)}`,
    );
  }
  if (!KINDS.string(hit.sha256)) {
    return refused(
      0,
      "sha256",
      `key "hit.sha256" must be string, got ${observedType(hit.sha256)}`,
    );
  }
  const miss = recorded.miss;
  if (!KINDS.object(miss)) {
    return refused(
      0,
      "miss",
      `key "miss" must be object, got ${observedType(miss)}`,
    );
  }
  if (!KINDS.integer(miss.status)) {
    return refused(
      0,
      "status",
      `key "miss.status" must be integer, got ${observedType(miss.status)}`,
    );
  }
  return passed(4);
}

// ── the pinned contracts ─────────────────────────────────────────────────

const DOCUMENT_ROW_PINS = [
  { key: "id", types: ["string"] },
  { key: "title", types: ["string"] },
  { key: "status", types: ["string"] },
  { key: "isPublic", types: ["boolean"] },
  { key: "createdAt", types: ["string"] },
  { key: "date", types: ["string-or-null"] },
  { key: "category", types: ["string-or-null"] },
  { key: "researchType", types: ["string-or-null"] },
];

const LIST_PINS = [
  { key: "documents", types: ["array"], each: DOCUMENT_ROW_PINS },
  { key: "totalCount", types: ["integer"] },
  { key: "nextCursor", types: ["string-or-null"] },
  {
    key: "facets",
    types: ["object"],
    fields: [
      { key: "category", types: ["array"], itemTypes: ["string"] },
      { key: "researchType", types: ["array"], itemTypes: ["string"] },
      { key: "status", types: ["array"], itemTypes: ["string"] },
    ],
  },
];

/** The 13 keys parseDeviceRecord reads (mcp.ts:468-511). */
const DOCUMENT_RECORD_PINS = [
  { key: "documentId", types: ["string"] },
  { key: "title", types: ["string"] },
  { key: "content", types: ["string"] },
  { key: "status", types: ["string"] },
  { key: "isPublic", types: ["boolean"] },
  { key: "createdAt", types: ["string"] },
  { key: "category", types: ["string-or-null"] },
  { key: "researchType", types: ["string-or-null"] },
  { key: "shareToken", types: ["string-or-null"] },
  { key: "shareUrl", types: ["string-or-null"] },
  { key: "date", types: ["string-or-null"] },
  { key: "publishedAt", types: ["string-or-null"] },
  { key: "updatedAt", types: ["string-or-null"] },
];

/** parseDeviceShare's four keys (mcp.ts:663-702). */
const SHARE_PINS = [
  { key: "documentId", types: ["string"] },
  { key: "isPublic", types: ["boolean"], equals: true },
  { key: "shareToken", types: ["string"], nonEmpty: true },
  { key: "shareUrl", types: ["string"], nonEmpty: true },
];

/** parseDeviceUnshare's two keys (mcp.ts:704-719). */
const UNSHARE_PINS = [
  { key: "documentId", types: ["string"] },
  { key: "isPublic", types: ["boolean"], equals: false },
];

/**
 * One device `hybrid_search` (scope 'documents') row — the keys mcp.ts's
 * mapSearchRow (:367-406) reads. Every field the LibraryScreen row renders
 * is REQUIRED (a half-row fails closed): `documentId` string, `title`,
 * `content`, `score` a finite number, `category` a STRING (never null,
 * never absent), `status` string, `isPublic` boolean, `updatedAt` string.
 * `researchType` is the one field mapSearchRow tolerates absent or null
 * (it becomes a fabricated null on the BFF side).
 */
const SEARCH_ROW_PINS = [
  { key: "documentId", types: ["string"] },
  { key: "title", types: ["string"] },
  { key: "content", types: ["string"] },
  { key: "score", types: ["finite-number"] },
  { key: "category", types: ["string"] },
  { key: "researchType", types: ["string-or-null"], optional: true },
  { key: "status", types: ["string"] },
  { key: "isPublic", types: ["boolean"] },
  { key: "updatedAt", types: ["string"] },
];

/**
 * The `hybrid_search` envelope — mcp.ts's parseDeviceSearch (:419-435)
 * reads `results`, `totalResults`, `searchMethod` and the REQUIRED facets
 * block from structuredContent only, and `searchMethod` is the device's
 * constant `hybrid` for scope 'documents' (executor.ts:1520). The facets
 * block is checked on EVERY answer — the zero-row answer included.
 */
const SEARCH_PINS = [
  { key: "results", types: ["array"], each: SEARCH_ROW_PINS },
  { key: "totalResults", types: ["integer"] },
  { key: "searchMethod", types: ["string"], equals: "hybrid" },
  {
    key: "facets",
    types: ["object"],
    fields: [
      { key: "category", types: ["array"], itemTypes: ["string"] },
      { key: "researchType", types: ["array"], itemTypes: ["string"] },
      { key: "status", types: ["array"], itemTypes: ["string"] },
    ],
  },
];

const FIXTURE_JUDGES = {
  list_documents: (answer) => judgeStructuredAnswer(LIST_PINS, answer),
  "get_document.hit": (answer) =>
    judgeStructuredAnswer(DOCUMENT_RECORD_PINS, answer),
  "get_document.miss": (answer) => judgeBareNullMiss(answer),
  share_document: (answer) => judgeStructuredAnswer(SHARE_PINS, answer),
  unshare_document: (answer) => judgeStructuredAnswer(UNSHARE_PINS, answer),
  not_found: (answer) => judgeNotFoundAnswer(answer),
  asset_route: (answer) => judgeAssetRoute(answer),
  hybrid_search: (answer) => judgeStructuredAnswer(SEARCH_PINS, answer),
};

// ── live session ─────────────────────────────────────────────────────────

/** `originUrl`, the run-scoped `key`, the banner, and the held child. */
let session = null;
let holder = null;

/** Raw answers fetched live this run — the source of a recording. */
const recorded = {};

const pinsEvidence = { origin: null, answers: [] };
const driftEvidence = { edits: [] };
const holdEvidence = { holds: [] };

function redact(text) {
  if (typeof text !== "string") return text;
  if (!session?.key) return text;
  return text.split(session.key).join("[run-scoped-key]");
}

function redactDeep(value) {
  if (typeof value === "string") return redact(value);
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value !== null && typeof value === "object") {
    const out = {};
    for (const [key, inner] of Object.entries(value)) {
      out[key] = redactDeep(inner);
    }
    return out;
  }
  return value;
}

function writeEvidence(name, payload) {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(EVIDENCE_DIR, name),
    `${JSON.stringify(redactDeep(payload), null, 2)}\n`,
  );
}

/** One live `tools/call` through the existing throwing MCP helper. */
async function callTool(name, args, allowIsError = false, target = session) {
  const { result, text } = await mcpCallTool({
    originUrl: target.originUrl,
    mcpKey: target.key,
    name,
    args,
    allowIsError,
    throwOnError: true,
  });
  return { result, text };
}

async function fetchAsset(documentId, assetId) {
  const response = await fetch(
    `${session.originUrl}/api/documents/${documentId}/assets/${assetId}`,
    {
      method: "GET",
      headers: { authorization: `Bearer ${session.key}` },
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    },
  );
  const bytes = Buffer.from(await response.arrayBuffer());
  return {
    status: response.status,
    contentType: response.headers.get("content-type"),
    sha256: bytes.length
      ? createHash("sha256").update(bytes).digest("hex")
      : null,
    byteLength: bytes.length,
  };
}

/** One recorded live answer for the fixtures file. */
function record(key, answer) {
  recorded[key] = answer;
  return answer;
}

/**
 * One stdout line per proof, so a captured run lists every
 * `BFF-001/pins <tool>` / `BFF-001/drift <edit>` / `BFF-001/hold-releases <exit>`
 * test by name with its verdict.
 */
function announce(testName, verdict, extra = "") {
  const state = verdict.ok ? "verdict ok" : `REFUSED on "${verdict.key}"`;
  const pinned =
    verdict.total === undefined || verdict.checked > verdict.total
      ? ""
      : ` (${verdict.checked}/${verdict.total} pinned keys)`;
  console.log(`${testName}: ${state}${pinned}${extra ? ` — ${extra}` : ""}`);
}

function recordVerdict(tool, verdict, extra = {}) {
  pinsEvidence.answers.push({
    tool,
    ok: verdict.ok,
    key: verdict.key,
    message: verdict.message,
    checked: verdict.checked,
    total: verdict.total ?? null,
    ...extra,
  });
}

// ── the hold script ──────────────────────────────────────────────────────

function defaultOriginUrl(mcpUrl) {
  if (!mcpUrl.endsWith("/mcp")) {
    throw new Error(`mcpUrl must end /mcp, got ${mcpUrl}`);
  }
  return mcpUrl.slice(0, -"/mcp".length);
}

/**
 * Start `node hold-device-stack.mjs` and read its one-line JSON banner.
 * `args` carries hold-script modes (BFF-101's `--search-corpus`); the
 * corpus boot waits on a fleet-embedded seed, so its deadline is longer.
 */
function startHeldStack(args = [], deadlineMs = BOOT_DEADLINE_MS) {
  const child = spawn("node", [HOLD_SCRIPT, ...args], {
    cwd: repoRoot,
    env: process.env,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const stack = { child, stderr: "", banner: null };
  child.stderr.on("data", (chunk) => {
    stack.stderr += chunk.toString();
  });
  child.stdout.resume();
  return new Promise((resolve, reject) => {
    let buffer = "";
    const timer = setTimeout(() => {
      reject(
        new Error(
          `hold script printed no first line within ${deadlineMs}ms; stderr tail:\n${stack.stderr.slice(-2000)}`,
        ),
      );
    }, deadlineMs);
    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString();
      const newline = buffer.indexOf("\n");
      if (newline === -1) return;
      clearTimeout(timer);
      resolve({ ...stack, banner: buffer.slice(0, newline) });
    });
    child.once("exit", (code, signal) => {
      clearTimeout(timer);
      reject(
        new Error(
          `hold script exited before its first line (code ${code}, signal ${signal}); stderr tail:\n${stack.stderr.slice(-2000)}`,
        ),
      );
    });
  });
}

function waitForExit(child, deadlineMs, label) {
  return new Promise((resolve, reject) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve({ code: child.exitCode, signal: child.signalCode });
      return;
    }
    const timer = setTimeout(() => {
      reject(new Error(`${label} did not exit within ${deadlineMs}ms`));
    }, deadlineMs);
    child.once("exit", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal });
    });
  });
}

/** True when a TCP connect to `port` is refused (nothing is listening). */
function connectRefused(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    const done = (refused) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(refused);
    };
    socket.setTimeout(5_000, () => done(false));
    socket.once("connect", () => done(false));
    socket.once("error", (error) => done(error.code === "ECONNREFUSED"));
  });
}

// ── boot ─────────────────────────────────────────────────────────────────

beforeAll(async () => {
  if (heldDevice) {
    if (!fs.existsSync(HOLD_SCRIPT)) {
      throw new Error(
        `BFF-001: ${HOLD_SCRIPT} does not exist — the lane holds its own device stack through it`,
      );
    }
    holder = await startHeldStack();
    const banner = JSON.parse(holder.banner);
    if (typeof banner.key !== "string" || banner.key.length === 0) {
      throw new Error("hold script banner carried no run-scoped key");
    }
    session = {
      originUrl: banner.originUrl ?? defaultOriginUrl(banner.mcpUrl),
      mcpUrl: banner.mcpUrl,
      key: banner.key,
      banner,
    };
  } else {
    session = {
      originUrl: TARGET_URL,
      mcpUrl: `${TARGET_URL}/mcp`,
      key: TARGET_KEY,
      banner: null,
    };
  }
  pinsEvidence.origin = {
    mcpUrl: session.mcpUrl,
    mode: heldDevice ? "held-device-stack" : "ORIGIN_CONTRACT_URL",
    seed: session.banner?.seed ?? null,
  };
}, BOOT_DEADLINE_MS);

afterAll(async () => {
  if (holder && !holder.child.killed) {
    try {
      holder.child.stdin.end();
      await waitForExit(holder.child, 120_000, "hold script");
    } catch {
      holder.child.kill("SIGKILL");
    }
  }
}, 180_000);

// ── AC-1 [PRIMARY] — the device's live answers and the fixtures ──────────

test(
  "BFF-001/pins list_documents",
  async () => {
    const { result } = await callTool("list_documents", { limit: 50 });
    record("list_documents", result);

    const verdict = judgeStructuredAnswer(LIST_PINS, result);
    expect(verdict.ok, verdict.message ?? "").toBe(true);

    const documents = result.structuredContent.documents;
    const totalCount = result.structuredContent.totalCount;

    // Shape on every answer; the 19-document values belong to the held device.
    for (const row of documents) {
      expect(Object.hasOwn(row, "id"), "every row is keyed id").toBe(true);
      expect(
        Object.hasOwn(row, "documentId"),
        "no documentId in place of id",
      ).toBe(false);
    }

    if (heldDevice) {
      expect(documents.length).toBe(EXPECTED_SEED.documents);
      expect(documents).not.toEqual([]);
      expect(totalCount).toBe(EXPECTED_SEED.documents);
      expect(result.structuredContent.nextCursor).toBeNull();
      const figures = documents.find((row) => row.id === DOC_FIGURES);
      expect(figures, `row ${DOC_FIGURES} is in the list`).toBeDefined();
      expect(figures.title).toBe(DOC_FIGURES_TITLE);
      expect(typeof figures.status).toBe("string");
      expect(figures.isPublic).toBe(true);
      expect(typeof figures.createdAt).toBe("string");
    }

    recordVerdict("list_documents", verdict, {
      documents: documents.length,
      totalCount,
      nextCursor: result.structuredContent.nextCursor,
    });
    announce(
      "BFF-001/pins list_documents",
      verdict,
      `${documents.length} rows, totalCount ${totalCount}`,
    );
    writeEvidence("origin-contract.json", pinsEvidence);
  },
  BOOT_DEADLINE_MS,
);

test(
  "BFF-001/pins get_document",
  async () => {
    const documentId = heldDevice
      ? DOC_FIGURES
      : (process.env.ORIGIN_CONTRACT_DOCUMENT_ID ?? DOC_FIGURES);
    const { result } = await callTool("get_document", { documentId });
    record("get_document.hit", result);

    const verdict = judgeStructuredAnswer(DOCUMENT_RECORD_PINS, result);
    expect(verdict.ok, verdict.message ?? "").toBe(true);
    expect(verdict.checked, "13 of 13 pinned keys are present").toBe(
      DOCUMENT_RECORD_PINS.length,
    );
    expect(verdict.total).toBe(13);

    if (heldDevice) {
      const record13 = result.structuredContent;
      expect(record13.documentId).toBe(DOC_FIGURES);
      expect(record13.title).toBe(DOC_FIGURES_TITLE);
      expect(record13.isPublic).toBe(true);
      expect(record13.shareToken).toBe(DOC_FIGURES_TOKEN);
      expect(record13.shareUrl).toBe(`${SHARE_URL_PREFIX}${DOC_FIGURES_TOKEN}`);
    }

    recordVerdict("get_document", verdict, { documentId });
    announce("BFF-001/pins get_document", verdict, `documentId ${documentId}`);
    writeEvidence("origin-contract.json", pinsEvidence);
  },
  BOOT_DEADLINE_MS,
);

test(
  "BFF-001/pins get_document miss",
  async () => {
    const { result } = await callTool(
      "get_document",
      { documentId: DOC_ABSENT },
      true,
    );
    record("get_document.miss", result);

    let verdict;
    if (heldDevice) {
      // TC-3: the device's exact bare-null answer.
      verdict = judgeBareNullMiss(result);
      expect(verdict.ok, verdict.message ?? "").toBe(true);
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toBeUndefined();
      expect(result.content.length).toBe(1);
      expect(result.content[0].type).toBe("text");
      expect(result.content[0].text).toBe("null");
    } else {
      // A replaced origin maps both shapes to the cockpit's not-found.
      const bare = judgeBareNullMiss(result);
      const notFound = judgeNotFoundAnswer(result);
      verdict = bare.ok ? bare : notFound;
      expect(verdict.ok, verdict.message ?? "").toBe(true);
    }
    recordVerdict("get_document miss", verdict);
    announce(
      "BFF-001/pins get_document miss",
      verdict,
      result.content?.[0]?.text === "null"
        ? "bare null text"
        : "isError NOT_FOUND",
    );

    writeEvidence("origin-contract.json", pinsEvidence);
  },
  BOOT_DEADLINE_MS,
);

test(
  "BFF-001/pins share_document",
  async () => {
    const { result } = await callTool("share_document", {
      documentId: DOC_LEGACY_SHARED,
    });
    record("share_document", result);

    const verdict = judgeStructuredAnswer(SHARE_PINS, result);
    expect(verdict.ok, verdict.message ?? "").toBe(true);

    if (heldDevice) {
      const share = result.structuredContent;
      expect(share.documentId).toBe(DOC_LEGACY_SHARED);
      expect(share.isPublic).toBe(true);
      expect(share.shareToken).toMatch(MINTED_TOKEN_RE);
      expect(share.shareToken).not.toBe(DOC_LEGACY_TOKEN);
      expect(share.shareUrl).toBe(`${SHARE_URL_PREFIX}${share.shareToken}`);
      expect(share.shareUrl.length).toBeGreaterThan(SHARE_URL_PREFIX.length);
    }

    recordVerdict("share_document", verdict);
    announce("BFF-001/pins share_document", verdict, "minted mcp- token");
    writeEvidence("origin-contract.json", pinsEvidence);
  },
  BOOT_DEADLINE_MS,
);

test(
  "BFF-001/pins unshare_document",
  async () => {
    const { result } = await callTool("unshare_document", {
      documentId: DOC_LEGACY_SHARED,
    });
    record("unshare_document", result);

    const verdict = judgeStructuredAnswer(UNSHARE_PINS, result);
    expect(verdict.ok, verdict.message ?? "").toBe(true);
    expect(result.structuredContent.documentId).toBe(DOC_LEGACY_SHARED);
    expect(result.structuredContent.isPublic).toBe(false);

    // The read that follows a revoke carries the cleared share keys.
    const after = await callTool("get_document", {
      documentId: DOC_LEGACY_SHARED,
    });
    expect(after.result.structuredContent.isPublic).toBe(false);
    expect(after.result.structuredContent.shareToken).toBeNull();
    expect(after.result.structuredContent.shareUrl).toBeNull();

    recordVerdict("unshare_document", verdict);
    announce(
      "BFF-001/pins unshare_document",
      verdict,
      "the read that follows carries shareToken null",
    );
    writeEvidence("origin-contract.json", pinsEvidence);
  },
  BOOT_DEADLINE_MS,
);

test(
  "BFF-001/pins not_found",
  async () => {
    const { result, text } = await callTool(
      "share_document",
      { documentId: DOC_ABSENT },
      true,
    );
    record("not_found", result);

    const verdict = judgeNotFoundAnswer(result);
    expect(verdict.ok, verdict.message ?? "").toBe(true);
    expect(result.isError).toBe(true);
    expect(JSON.parse(text).code).toBe("NOT_FOUND");
    expect(result.structuredContent?.isPublic).not.toBe(true);

    recordVerdict("not_found", verdict);
    announce("BFF-001/pins not_found", verdict, "isError code NOT_FOUND");
    writeEvidence("origin-contract.json", pinsEvidence);
  },
  BOOT_DEADLINE_MS,
);

test(
  "BFF-001/pins asset_route",
  async () => {
    const hit = await fetchAsset(DOC_FIGURES, ASSET_ID);
    const miss = await fetchAsset(DOC_OTHER, ASSET_ID);
    const answer = {
      hit: {
        status: hit.status,
        contentType: hit.contentType,
        sha256: hit.sha256,
      },
      miss: { status: miss.status },
    };
    record("asset_route", answer);

    const verdict = judgeAssetRoute(answer);
    expect(verdict.ok, verdict.message ?? "").toBe(true);

    if (heldDevice) {
      expect(hit.status).toBe(200);
      expect(hit.status).not.toBe(302);
      expect(hit.contentType).toBe("image/png");
      expect(hit.byteLength).toBeGreaterThan(0);
      expect(hit.sha256).toBe(ASSET_SHA256);
      expect(miss.status).toBe(404);
    } else {
      expect([200, 404]).toContain(hit.status);
      expect([200, 404]).toContain(miss.status);
    }

    recordVerdict("asset_route", verdict, {
      hit: answer.hit,
      miss: answer.miss,
    });
    announce(
      "BFF-001/pins asset_route",
      verdict,
      `200 ${answer.hit.contentType}, 404 on the other document`,
    );
    writeEvidence("origin-contract.json", pinsEvidence);
  },
  BOOT_DEADLINE_MS,
);

// ── AC-1 [BFF-101] — hybrid_search rows on the search-corpus world ───────

/**
 * Search evidence lands in `.tmp/BFF-101/` with BOTH run-scoped keys
 * scrubbed — the corpus hold's key and the default hold's key.
 */
function writeSearchEvidence(payload, secrets) {
  const scrub = (value) => {
    if (typeof value === "string") {
      let out = value;
      for (const secret of secrets) {
        if (typeof secret === "string" && secret.length > 0) {
          out = out.split(secret).join("[run-scoped-key]");
        }
      }
      return out;
    }
    if (Array.isArray(value)) return value.map(scrub);
    if (value !== null && typeof value === "object") {
      const out = {};
      for (const [key, inner] of Object.entries(value)) {
        out[key] = scrub(inner);
      }
      return out;
    }
    return value;
  };
  fs.mkdirSync(SEARCH_EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(SEARCH_EVIDENCE_DIR, "search-pin.json"),
    `${JSON.stringify(scrub(payload), null, 2)}\n`,
  );
}

test(
  "BFF-101/search-pin",
  async () => {
    // The corpus world: its own hold, started and ended by this test. The
    // hold script preflights the fleet (an embed model listed at
    // :4545/v1/models, else fail-closed naming fleet-start), seeds
    // holocron_test_origin_contract through the fleet's embed role, and
    // boots the origin under HOLO_DANGEROUS_ALLOW_PROD_DB=1.
    const stack = await startHeldStack(
      ["--search-corpus"],
      SEARCH_BOOT_DEADLINE_MS,
    );
    const banner = JSON.parse(stack.banner);
    const corpusSession = {
      originUrl: banner.originUrl ?? defaultOriginUrl(banner.mcpUrl),
      mcpUrl: banner.mcpUrl,
      key: banner.key,
      banner,
    };
    const evidence = {
      database: "holocron_test_origin_contract",
      seed: banner.seed,
      knownHit: null,
      noMatch: null,
      drift: null,
      recordedAnswer: null,
      release: null,
    };
    let released = null;
    try {
      // The first stdout line reports the corpus world, not the default one.
      expect(banner.seed?.documents).toBe(EXPECTED_SEARCH_SEED.documents);
      expect(banner.seed?.document_assets).toBe(
        EXPECTED_SEARCH_SEED.document_assets,
      );
      expect(typeof corpusSession.key).toBe("string");
      expect(corpusSession.key.length).toBeGreaterThan(0);
      expect(corpusSession.mcpUrl.endsWith("/mcp")).toBe(true);

      // Case 1 — the known-hit query: a real hybrid_search on a world with
      // embedded passages; every row rides structuredContent.
      const known = await callTool(
        "hybrid_search",
        SEARCH_KNOWN_HIT_ARGS,
        false,
        corpusSession,
      );
      record("hybrid_search", known.result);
      const knownVerdict = judgeStructuredAnswer(SEARCH_PINS, known.result);
      expect(knownVerdict.ok, knownVerdict.message ?? "").toBe(true);
      const body = known.result.structuredContent;
      expect(body.searchMethod).toBe("hybrid");
      expect(body.totalResults).toBe(body.results.length);
      expect(body.totalResults).toBeGreaterThanOrEqual(1);
      const titles = body.results.map((row) => row.title);
      expect(titles).toContain(SEARCH_KNOWN_HIT_TITLE);
      for (const row of body.results) {
        expect(row.category, "every row carries category research").toBe(
          "research",
        );
      }
      expect(Array.isArray(body.facets.category)).toBe(true);
      expect(Array.isArray(body.facets.researchType)).toBe(true);
      expect(Array.isArray(body.facets.status)).toBe(true);
      evidence.knownHit = {
        ok: knownVerdict.ok,
        checked: knownVerdict.checked,
        total: knownVerdict.total,
        totalResults: body.totalResults,
        hasKnownHitTitle: titles.includes(SEARCH_KNOWN_HIT_TITLE),
      };
      announce(
        "BFF-101/search-pin known-hit",
        knownVerdict,
        `${body.totalResults} rows, category filter research`,
      );

      // Case 2 — the filtered no-match query: 0 rows, and the facets block
      // is still REQUIRED on the zero-row answer (never an isError answer —
      // the throwing helper would have thrown before this line).
      const noMatch = await callTool(
        "hybrid_search",
        SEARCH_NO_MATCH_ARGS,
        false,
        corpusSession,
      );
      expect(noMatch.result.isError).not.toBe(true);
      const noBody = noMatch.result.structuredContent;
      expect(noBody.results).toEqual([]);
      expect(noBody.totalResults).toBe(0);
      expect(noBody.searchMethod).toBe("hybrid");
      const noVerdict = judgeStructuredAnswer(SEARCH_PINS, noMatch.result);
      expect(noVerdict.ok, noVerdict.message ?? "").toBe(true);
      evidence.noMatch = {
        ok: noVerdict.ok,
        totalResults: noBody.totalResults,
        facetsPresent: noBody.facets !== undefined,
      };
      announce(
        "BFF-101/search-pin no-match",
        noVerdict,
        "0 rows, facets still carried",
      );

      // Case 3 — the table refuses a row without category, naming the key.
      const copy = structuredClone(known.result);
      delete copy.structuredContent.results[0].category;
      const driftVerdict = judgeStructuredAnswer(SEARCH_PINS, copy);
      expect(driftVerdict.ok).toBe(false);
      expect(driftVerdict.message).toContain("results[0].category");
      evidence.drift = {
        refused: true,
        key: driftVerdict.key,
        message: driftVerdict.message,
      };
      announce(
        "BFF-101/search-pin drift category deleted",
        driftVerdict,
        driftVerdict.message ?? "",
      );

      // Case 4 — record once with ORIGIN_CONTRACT_RECORD=1 (the raw answer
      // to the first query under the key hybrid_search, other keys kept),
      // then read the recorded answer through the same table on every run.
      if (ORIGIN_CONTRACT_RECORD) {
        expect(
          recorded.hybrid_search,
          "the corpus answer must be fetched live before it is recorded",
        ).toBeDefined();
        const fixturesOnDisk = JSON.parse(
          fs.readFileSync(FIXTURES_PATH, "utf8"),
        );
        fixturesOnDisk.hybrid_search = recorded.hybrid_search;
        fs.writeFileSync(
          FIXTURES_PATH,
          `${JSON.stringify(fixturesOnDisk, null, 2)}\n`,
        );
      }
      expect(fs.existsSync(FIXTURES_PATH), "fixtures file exists").toBe(true);
      const raw = fs.readFileSync(FIXTURES_PATH, "utf8");
      const fixtures = JSON.parse(raw);
      expect(
        fixtures.hybrid_search,
        'fixtures carry "hybrid_search" — record it once with ORIGIN_CONTRACT_RECORD=1 on the search-corpus world',
      ).toBeDefined();
      const recordedVerdict = judgeStructuredAnswer(
        SEARCH_PINS,
        fixtures.hybrid_search,
      );
      expect(
        recordedVerdict.ok,
        `hybrid_search: ${recordedVerdict.message ?? ""}`,
      ).toBe(true);
      expect(
        fixtures.hybrid_search.structuredContent.results.length,
        "the recorded hybrid_search answer holds at least 1 row",
      ).toBeGreaterThanOrEqual(1);
      expect(raw.toLowerCase()).not.toContain("authorization");
      for (const secret of [session?.key, corpusSession.key]) {
        if (typeof secret === "string" && secret.length > 0) {
          expect(raw).not.toContain(secret);
        }
      }
      evidence.recordedAnswer = {
        ok: recordedVerdict.ok,
        checked: recordedVerdict.checked,
        total: recordedVerdict.total,
        rows: fixtures.hybrid_search.structuredContent.results.length,
      };
      announce(
        "BFF-101/search-pin recorded answer",
        recordedVerdict,
        `${evidence.recordedAnswer.rows} rows pass the table`,
      );

      writeSearchEvidence(evidence, [session?.key, corpusSession.key]);
    } finally {
      // Release the corpus world no matter how the checks above went.
      stack.child.stdin.end();
      try {
        const exit = await waitForExit(
          stack.child,
          180_000,
          "search-corpus hold script",
        );
        const originPort = Number(new URL(corpusSession.originUrl).port);
        const postgresPort = banner.postgresPort;
        released = {
          exitCode: exit.code,
          signal: exit.signal,
          originPort,
          postgresPort,
          originRefused: await connectRefused(originPort),
          postgresRefused: await connectRefused(postgresPort),
        };
      } catch (error) {
        released = { error: String(error?.message ?? error) };
        if (!stack.child.killed) stack.child.kill("SIGKILL");
      }
      evidence.release = released;
    }
    expect(
      released.exitCode,
      `search-corpus hold script exited ${released.exitCode} (signal ${released.signal})`,
    ).toBe(0);
    expect(released.originRefused).toBe(true);
    expect(released.postgresRefused).toBe(true);
    console.log(
      `BFF-101/search-pin: corpus world held and released (exit ${released.exitCode}), known-hit ${evidence.knownHit.totalResults} rows, no-match 0 rows with facets, drift refused on ${evidence.drift.key}, recorded answer ${evidence.recordedAnswer.rows} rows pass`,
    );
  },
  SEARCH_BOOT_DEADLINE_MS,
);

test(
  "BFF-001/pins fixtures",
  () => {
    if (ORIGIN_CONTRACT_RECORD) {
      const missing = FIXTURE_KEYS.filter((key) => recorded[key] === undefined);
      expect(
        missing,
        "every recorded answer must be fetched live before it is recorded",
      ).toEqual([]);
      fs.writeFileSync(FIXTURES_PATH, `${JSON.stringify(recorded, null, 2)}\n`);
    }

    expect(
      fs.existsSync(FIXTURES_PATH),
      `BFF-001: ${FIXTURES_PATH} does not exist — record it once with ORIGIN_CONTRACT_RECORD=1`,
    ).toBe(true);

    const raw = fs.readFileSync(FIXTURES_PATH, "utf8");
    const fixtures = JSON.parse(raw);

    const verdicts = [];
    for (const key of FIXTURE_KEYS) {
      expect(fixtures[key], `fixtures carry "${key}"`).toBeDefined();
      const verdict = FIXTURE_JUDGES[key](fixtures[key]);
      expect(verdict.ok, `${key}: ${verdict.message ?? ""}`).toBe(true);
      verdicts.push(verdict);
    }

    // The recorded list is the seeded world's 19 rows, and no key rode along.
    expect(fixtures.list_documents.structuredContent.documents.length).toBe(
      EXPECTED_SEED.documents,
    );
    expect(fixtures.list_documents.structuredContent.totalCount).toBe(
      EXPECTED_SEED.documents,
    );
    expect(raw.toLowerCase()).not.toContain("authorization");
    if (session.key) expect(raw).not.toContain(session.key);

    console.log(
      `BFF-001/pins fixtures: ${verdicts.filter((verdict) => verdict.ok).length}/${FIXTURE_KEYS.length} recorded answers pass the table — ${FIXTURE_KEYS.join(", ")}`,
    );
  },
  BOOT_DEADLINE_MS,
);

// ── AC-2 — the table refuses a drifted answer, naming the key ────────────

/** The live `get_document` answer for the figures document, fetched fresh. */
async function liveDocumentAnswer() {
  const { result } = await callTool("get_document", {
    documentId: DOC_FIGURES,
  });
  const verdict = judgeStructuredAnswer(DOCUMENT_RECORD_PINS, result);
  expect(verdict.ok, verdict.message ?? "").toBe(true);
  return result;
}

test(
  "BFF-001/drift added key passes",
  async () => {
    const answer = structuredClone(await liveDocumentAnswer());
    answer.structuredContent.writer = "gate-a";

    const verdict = judgeStructuredAnswer(DOCUMENT_RECORD_PINS, answer);
    expect(verdict.ok, verdict.message ?? "").toBe(true);
    expect(verdict.checked, "13 of 13 pinned keys still pass").toBe(13);
    expect(verdict.total).toBe(13);
    expect(verdict.key).toBeNull();

    driftEvidence.edits.push({
      edit: "added writer: gate-a",
      refused: false,
      key: verdict.key,
      checked: verdict.checked,
      total: verdict.total,
    });
    announce(
      "BFF-001/drift added key passes",
      verdict,
      "added key writer: gate-a is allowed",
    );
    writeEvidence("drift.json", driftEvidence);
  },
  BOOT_DEADLINE_MS,
);

test(
  "BFF-001/drift documentId renamed",
  async () => {
    const answer = structuredClone(await liveDocumentAnswer());
    answer.structuredContent.id = answer.structuredContent.documentId;
    delete answer.structuredContent.documentId;

    const verdict = judgeStructuredAnswer(DOCUMENT_RECORD_PINS, answer);
    expect(verdict.ok).toBe(false);
    expect(verdict.message).toContain("documentId");

    driftEvidence.edits.push({
      edit: "documentId renamed to id",
      refused: true,
      key: verdict.key,
      message: verdict.message,
    });
    announce("BFF-001/drift documentId renamed", verdict, verdict.message);
    writeEvidence("drift.json", driftEvidence);
  },
  BOOT_DEADLINE_MS,
);

test(
  "BFF-001/drift updatedAt deleted",
  async () => {
    const answer = structuredClone(await liveDocumentAnswer());
    delete answer.structuredContent.updatedAt;

    const verdict = judgeStructuredAnswer(DOCUMENT_RECORD_PINS, answer);
    expect(verdict.ok).toBe(false);
    expect(verdict.message).toContain("updatedAt");

    driftEvidence.edits.push({
      edit: "updatedAt deleted",
      refused: true,
      key: verdict.key,
      message: verdict.message,
    });
    announce("BFF-001/drift updatedAt deleted", verdict, verdict.message);
    writeEvidence("drift.json", driftEvidence);
  },
  BOOT_DEADLINE_MS,
);

test(
  "BFF-001/drift isPublic retyped",
  async () => {
    const answer = structuredClone(await liveDocumentAnswer());
    answer.structuredContent.isPublic = "true";

    const verdict = judgeStructuredAnswer(DOCUMENT_RECORD_PINS, answer);
    expect(verdict.ok).toBe(false);
    expect(verdict.message).toContain("isPublic");
    expect(verdict.message).toContain("boolean");

    driftEvidence.edits.push({
      edit: 'isPublic set to the string "true"',
      refused: true,
      key: verdict.key,
      message: verdict.message,
    });
    announce("BFF-001/drift isPublic retyped", verdict, verdict.message);
    writeEvidence("drift.json", driftEvidence);
  },
  BOOT_DEADLINE_MS,
);

test(
  "BFF-001/drift structuredContent deleted",
  async () => {
    const answer = structuredClone(await liveDocumentAnswer());
    const recordText = JSON.stringify(answer.structuredContent);
    delete answer.structuredContent;
    answer.content = [{ type: "text", text: recordText }];

    const verdict = judgeStructuredAnswer(DOCUMENT_RECORD_PINS, answer);
    expect(verdict.ok).toBe(false);
    expect(verdict.message).toContain("structuredContent");

    driftEvidence.edits.push({
      edit: "structuredContent deleted, record left as content text",
      refused: true,
      key: verdict.key,
      message: verdict.message,
    });
    announce(
      "BFF-001/drift structuredContent deleted",
      verdict,
      verdict.message,
    );
    writeEvidence("drift.json", driftEvidence);
  },
  BOOT_DEADLINE_MS,
);

// ── AC-3 — the hold script serves, then releases both ports ──────────────

test(
  "BFF-001/hold-releases stdin close",
  async () => {
    const stack = await startHeldStack();
    const banner = JSON.parse(stack.banner);
    const originUrl = banner.originUrl ?? defaultOriginUrl(banner.mcpUrl);

    expect(banner.mcpUrl.endsWith("/mcp")).toBe(true);
    expect(typeof banner.key).toBe("string");
    expect(banner.key.length).toBeGreaterThan(0);
    expect(banner.seed?.documents).toBe(EXPECTED_SEED.documents);
    expect(banner.seed?.document_assets).toBe(EXPECTED_SEED.document_assets);
    expect(banner.seed?.documents).not.toBe(0);

    // `/health` answers while the script holds — the real origin, on its port.
    const health = await fetch(`${originUrl}/health`, {
      signal: AbortSignal.timeout(20_000),
    });
    const healthBody = await health.json();
    expect(health.status).toBe(200);
    expect(healthBody.db?.ready).toBe(true);

    const originPort = Number(new URL(originUrl).port);
    const postgresPort = banner.postgresPort;
    expect(Number.isInteger(postgresPort)).toBe(true);
    expect(postgresPort).not.toBe(5432);

    stack.child.stdin.end();
    const exit = await waitForExit(stack.child, 120_000, "hold script");

    const originRefused = await connectRefused(originPort);
    const postgresRefused = await connectRefused(postgresPort);
    expect(
      exit.code,
      `hold script exited ${exit.code} (signal ${exit.signal})`,
    ).toBe(0);
    expect(originRefused).toBe(true);
    expect(postgresRefused).toBe(true);

    holdEvidence.holds.push({
      endedBy: "stdin close",
      exitCode: exit.code,
      signal: exit.signal,
      originPort,
      postgresPort,
      healthStatus: health.status,
      seed: banner.seed,
      originRefused,
      postgresRefused,
    });
    console.log(
      `BFF-001/hold-releases stdin close: exit ${exit.code}, origin :${originPort} refused=${originRefused}, postgres :${postgresPort} refused=${postgresRefused}`,
    );
    writeEvidence("hold-releases.json", holdEvidence);
  },
  BOOT_DEADLINE_MS,
);

test(
  "BFF-001/hold-releases sigterm",
  async () => {
    const stack = await startHeldStack();
    const banner = JSON.parse(stack.banner);
    const originUrl = banner.originUrl ?? defaultOriginUrl(banner.mcpUrl);
    const originPort = Number(new URL(originUrl).port);
    const postgresPort = banner.postgresPort;

    stack.child.kill("SIGTERM");
    const exit = await waitForExit(stack.child, 120_000, "hold script");

    const originRefused = await connectRefused(originPort);
    const postgresRefused = await connectRefused(postgresPort);
    expect(
      exit.code,
      `hold script exited ${exit.code} (signal ${exit.signal})`,
    ).toBe(143);
    expect(originRefused).toBe(true);
    expect(postgresRefused).toBe(true);

    holdEvidence.holds.push({
      endedBy: "SIGTERM",
      exitCode: exit.code,
      signal: exit.signal,
      originPort,
      postgresPort,
      originRefused,
      postgresRefused,
    });
    console.log(
      `BFF-001/hold-releases sigterm: exit ${exit.code}, origin :${originPort} refused=${originRefused}, postgres :${postgresPort} refused=${postgresRefused}`,
    );
    writeEvidence("hold-releases.json", holdEvidence);
  },
  BOOT_DEADLINE_MS,
);
