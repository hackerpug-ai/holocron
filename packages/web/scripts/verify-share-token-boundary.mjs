#!/usr/bin/env node
/**
 * WEB-002 — share-token boundary verifier (integration, real services).
 *
 * Proves, through the REAL public Worker (vinext build served by
 * `wrangler dev --local`) and the REAL platform origin
 * (`bun packages/platform/src/index.ts`), that:
 *
 *   --case minted-tokens   seeded tokens `share-e2e-figures`, `share-e2e-plain`
 *                          and `mcp-00000000-0000-4000-8000-b0000000000a` reach
 *                          the origin-backed route with HTTP 200 and each
 *                          worker body carries the token's origin content:
 *                          this case fetches the origin JSON branch per token
 *                          (FIX-VERIFIER-MARKER) and asserts the rendered
 *                          Worker body contains that origin content (verbatim
 *                          bytes or normalized text). The canonical seed
 *                          corpus for docs 10/11 is a title-less one-liner and
 *                          the reader maps no title prop, so the former
 *                          origin-<title> grep was unsatisfiable; the figures
 *                          document (doc 12) keeps its title check on the
 *                          origin side: its HTML <title> must be present and
 *                          identical to the JSON `title` of the same origin
 *                          document (cross-representation identity).
 *   --case never-minted    `/d/share-e2e-neverminted` is a real HTTP 404 and
 *                          the origin received ZERO article requests.
 *   --case traversal       `/d/..%2F..%2Fapi%2Fdocuments` is a real HTTP 404
 *                          (no 500) and the origin received ZERO article
 *                          requests.
 *   --case grammar-matrix  the built Worker bundle carries the verbatim
 *                          incumbent grammar, and exactly the four incumbent
 *                          token classes pass validation while four
 *                          lookalikes are refused before any origin request.
 *
 * Stack contract (what this script does and refuses to do):
 *   - Worker: something must already own VERIFY_WORKER_URL
 *     (default http://127.0.0.1:8788) — in this sprint that is the vinext
 *     build under `wrangler dev --local`. This script NEVER builds or boots
 *     the Worker and NEVER substitutes a static server; a disconnected port,
 *     an empty listener, a stub body, an empty body, or a static-server
 *     response fails the case.
 *   - Origin: the real platform origin is located (never faked):
 *       1. VERIFY_ORIGIN_URL when set,
 *       2. else http://127.0.0.1:4111 if it health-passes,
 *       3. else this script spawns one owned instance of
 *          `bun packages/platform/src/index.ts` on a free port with
 *          VERIFY_ORIGIN_DATABASE_URL (default
 *          postgres://127.0.0.1:5432/holocron_nonprod) and tears it down at
 *          exit. Its stdout is captured under .tmp/WEB-002/verify-runs/.
 *     Origin health = GET /article/share-e2e-figures returns 200 HTML whose
 *     title is used as the origin-derived content marker.
 *
 * Origin-article-request accounting (anti-fabrication):
 *   `origin-article-requests: N` is measured from a REAL origin-side channel,
 *   never inferred from the public response, and never fabricated:
 *     channel A: origin request-log JSONL (default
 *                packages/platform/.origin-request-log.jsonl, override with
 *                VERIFY_ORIGIN_REQUEST_LOG). Each line must mention the
 *                requested `/article/...` path (e.g. {"path":"/article/x"}).
 *     channel B: stdout request records of an OWNED origin (this script's
 *                spawned child). Valid only if the calibration request
 *                produces at least one `/article/` record on stdout.
 *   Every channel is CALIBRATED with a known direct-to-origin request; a
 *   channel that cannot reproduce that known request is invalid, and any case
 *   that needs accounting then FAILS with
 *   `origin-request-channel: unavailable` instead of printing a fabricated 0.
 *
 * Exit: 0 = the case passed against the real stack; 1 = named failure.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

const WORKER_URL = (
  process.env.VERIFY_WORKER_URL ?? "http://127.0.0.1:8788"
).replace(/\/+$/, "");
const DEFAULT_ORIGIN_URL = "http://127.0.0.1:4111";
const ORIGIN_DATABASE_URL =
  process.env.VERIFY_ORIGIN_DATABASE_URL ??
  "postgres://127.0.0.1:5432/holocron_nonprod";
const ORIGIN_REQUEST_LOG =
  process.env.VERIFY_ORIGIN_REQUEST_LOG ??
  path.join(REPO_ROOT, "packages/platform/.origin-request-log.jsonl");
const RUNS_DIR = path.join(REPO_ROOT, ".tmp", "WEB-002", "verify-runs");

// Seeded fixtures (sprint 01 / PLAT-001 retokened seed, real Postgres).
const SEEDED_FIGURES = "share-e2e-figures";
const SEEDED_PLAIN = "share-e2e-plain";
const SEEDED_MINTED = "mcp-00000000-0000-4000-8000-b0000000000a";
const NEVER_MINTED = "share-e2e-neverminted";
const HOSTILE_TRAVERSAL = "..%2F..%2Fapi%2Fdocuments";
// Frozen mk6 cutover comparator: must stay in the DB untouched, and must stay
// OUTSIDE the incumbent grammar — the web tree must NOT rescue it.
const STALE_LEGACY_FIXTURE =
  "e2e-share-token-00000000-0000-4000-8000-000000000001";

// Incumbent grammar classes — lifted from packages/docs-reader/src/reader.ts.
const MATRIX_ACCEPTED = [
  {
    token: SEEDED_MINTED,
    klass: "mcp-<uuid> (production minted shape, seeded)",
  },
  {
    token: "share-00000000-0000-4000-8000-b0000000000a",
    klass: "share-<uuid> (app-publish minted shape)",
  },
  { token: "00000000-0000-4000-8000-b0000000000a", klass: "bare UUID" },
  {
    token: SEEDED_FIGURES,
    klass: "readable share-<segment>-<segment> (seeded)",
  },
];
const MATRIX_REJECTED = [
  { token: "tok-abc", klass: "bare garbage" },
  {
    token: STALE_LEGACY_FIXTURE,
    klass: "stale legacy fixture name (must not be rescued)",
  },
  {
    token: "share-e2e-figures-extra",
    klass: "three readable segments (lookalike)",
  },
  { token: "mcp-not-a-uuid", klass: "mcp- prefix without UUID (lookalike)" },
];

// Verbatim fragments of the incumbent ORIGIN_SHARE_TOKEN_RE that must appear
// in a real Worker build (AC-4: "a real Worker build is inspected").
const REGEX_FRAGMENTS = [
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
  "^(?:mcp-|share-)?",
  "^share-[A-Za-z0-9]+-[A-Za-z0-9]+$",
];
const BUILD_ARTIFACT_DIRS = [
  "packages/web/.vinext",
  "packages/web/dist",
  "packages/web/.open-next",
  "packages/web/build",
];

const STUB_MARKER = "no content yet"; // placeholder page body (pre-wiring page.tsx)
const FETCH_TIMEOUT_MS = 15_000;
const ORIGIN_BOOT_TIMEOUT_MS = 60_000;

function die(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

async function fetchWithTimeout(url, init) {
  return fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    ...init,
  });
}

async function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

function titleFromOriginHtml(html) {
  const match = /<title>([^<]+)<\/title>/i.exec(html);
  return match?.[1]?.trim() ?? "";
}

// ---------------------------------------------------------------------------
// Origin-content comparison (FIX-VERIFIER-MARKER)
//
// The minted-tokens case proves the Worker page carries the token's origin
// CONTENT. One shared normalizer is applied to both the origin fragments and
// the Worker body channels so neither side is held to a representation the
// other cannot produce (markdown renders to HTML; RSC embeds escaped text).
// ---------------------------------------------------------------------------

const MIN_PROSE_CHARS = 8;
const IMAGE_LINE_RE =
  /^!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"([^"]*)")?\s*\)\s*$/;

/**
 * THE single shared normalizer (origin fragments and body channels alike):
 * strip URLs, ordered-list markers and markdown structural characters,
 * decode the entities the SSR output uses, collapse whitespace, lowercase.
 * Applied identically to both sides, a fragment matches only when the body
 * really carries the same text.
 */
function normalizeText(text) {
  return text
    .replace(/https?:\/\/[^\s"'`)\]]+/g, " ")
    .replace(/^[ \t]*\d+[.)][ \t]+/gm, " ")
    .replace(/[#>*_`~|[\]()!\\/'"-]/g, " ")
    .replace(/&(?:quot|amp|lt|gt|apos|#x27|#39);/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Channel 1: the rendered HTML text (script/style/comments and tags out). */
function channelRenderedText(body) {
  return normalizeText(
    body
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " "),
  );
}

/** Channel 2: raw bytes with RSC/JSON string escapes decoded. */
function channelRawText(body) {
  return normalizeText(
    body
      .replace(/\\"/g, '"')
      .replace(/\\n/g, " ")
      .replace(/\\\\/g, "\\"),
  );
}

/**
 * Split one origin content line into checkable fragments.
 *
 * Plain lines are checked whole. Image lines (`![alt](dest "title")`) are
 * split because the reader legitimately redistributes the parts: the caption
 * becomes `alt`/figure text, the destination is rewritten onto
 * `/d/<token>/assets/...`, and the title becomes a figcaption (minus
 * reader-consumed layout markers such as `#wide`).
 */
function fragmentsFromLine(line) {
  const image = IMAGE_LINE_RE.exec(line.trim());
  if (!image) return [line.trim()];
  const [, alt, dest, title] = image;
  const fragments = [];
  if (alt.trim()) fragments.push(alt.trim());
  if (title?.trim()) {
    // `#wide`-style layout markers are consumed by the reader (PLAT-002) and
    // are not renderable text; compare the remaining title words.
    fragments.push(title.trim().replace(/#\S+/g, " "));
  }
  const destId = dest.split("/").filter(Boolean).pop();
  if (destId && /^[0-9a-f][0-9a-f-]{15,}$/i.test(destId))
    fragments.push(destId);
  return fragments;
}

function fragmentInBody(fragment, bodyBytes, renderedText, rawText) {
  if (bodyBytes.includes(fragment)) return "verbatim";
  const prose = normalizeText(fragment);
  if (prose.length < MIN_PROSE_CHARS) return "too-short";
  if (renderedText.includes(prose)) return "rendered";
  if (rawText.includes(prose)) return "raw";
  return null;
}

/**
 * Assert the Worker body carries the origin article content. Every non-empty
 * content line must yield fragments that ALL appear in the Worker body
 * (verbatim bytes, rendered text, or escaped-RSC text). Returns a summary
 * line for the run log; dies naming the first missing fragment.
 */
function assertBodyCarriesOriginContent(token, content, body) {
  const renderedText = channelRenderedText(body);
  const rawText = channelRawText(body);
  if (process.env.VERIFY_DEBUG_DUMP) {
    try {
      fs.mkdirSync(process.env.VERIFY_DEBUG_DUMP, { recursive: true });
      fs.writeFileSync(
        path.join(process.env.VERIFY_DEBUG_DUMP, `${token}.worker-body.html`),
        body,
      );
      fs.writeFileSync(
        path.join(process.env.VERIFY_DEBUG_DUMP, `${token}.origin-content.md`),
        content,
      );
    } catch {
      // debug dump is best-effort only
    }
  }
  let lines = 0;
  let fragments = 0;
  const channels = { verbatim: 0, rendered: 0, raw: 0, "too-short": 0 };
  for (const line of content.split("\n")) {
    if (!line.trim()) continue;
    const lineFragments = fragmentsFromLine(line);
    const checkable = lineFragments.filter(
      (f) => normalizeText(f).length >= MIN_PROSE_CHARS,
    );
    if (checkable.length === 0) continue; // structural line (fence, separator)
    lines += 1;
    for (const fragment of lineFragments) {
      const where = fragmentInBody(fragment, body, renderedText, rawText);
      if (where === null) {
        die(
          `origin-content mismatch — ${token}: worker body does not carry origin content fragment "${fragment.slice(0, 80)}" (line: "${line.trim().slice(0, 80)}")`,
        );
      }
      if (where !== "too-short") {
        fragments += 1;
        channels[where] += 1;
      }
    }
  }
  if (lines === 0) {
    die(
      `origin-content mismatch — ${token}: origin content has no renderable lines`,
    );
  }
  return {
    lines,
    fragments,
    via: `verbatim=${channels.verbatim} rendered=${channels.rendered} raw=${channels.raw}`,
  };
}

// ---------------------------------------------------------------------------
// Origin side (real platform origin; never faked)
// ---------------------------------------------------------------------------

const originHandle = {
  child: null,
  url: null,
  port: null,
  stdoutPath: null,
  stopping: false,
};

async function stopOwnedOrigin() {
  const child = originHandle.child;
  if (!child) return;
  originHandle.stopping = true;
  child.kill("SIGTERM");
  await new Promise((resolveStop) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolveStop();
    }, 3000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolveStop();
    });
  });
}

async function calibrateOrigin(url) {
  // Health = a real seeded article fetch. Also captures the origin-derived
  // content marker used by the worker-page identity checks.
  const res = await fetchWithTimeout(`${url}/article/${SEEDED_FIGURES}`);
  const body = await res.text();
  if (res.status === 404) {
    return {
      ok: false,
      reason: `origin: unhealthy (GET /article/${SEEDED_FIGURES} -> 404; seeded fixture absent from the origin database — check VERIFY_ORIGIN_DATABASE_URL and the seed state)`,
    };
  }
  if (res.status !== 200) {
    return {
      ok: false,
      reason: `origin: unhealthy (GET /article/${SEEDED_FIGURES} -> ${res.status})`,
    };
  }
  if (!body.includes("<!DOCTYPE html>")) {
    return {
      ok: false,
      reason: "origin: unhealthy (response is not the origin HTML document)",
    };
  }
  const marker = titleFromOriginHtml(body);
  if (!marker) {
    return {
      ok: false,
      reason:
        "origin: unhealthy (no <title> in origin HTML to derive a marker from)",
    };
  }
  return { ok: true, marker, url };
}

async function ensureOrigin(runDir) {
  const candidates = [];
  if (process.env.VERIFY_ORIGIN_URL)
    candidates.push(process.env.VERIFY_ORIGIN_URL.replace(/\/+$/, ""));
  candidates.push(DEFAULT_ORIGIN_URL);

  for (const candidate of candidates) {
    try {
      const calibration = await calibrateOrigin(candidate);
      if (calibration.ok) {
        return { ...calibration, owned: false };
      }
      if (process.env.VERIFY_ORIGIN_URL)
        die(`${calibration.reason} at ${candidate}`);
    } catch (error) {
      if (process.env.VERIFY_ORIGIN_URL) {
        die(
          `origin: disconnected at ${candidate} (${error?.cause?.code ?? error.message})`,
        );
      }
    }
  }

  // Spawn an owned origin on a free port (real command, real Postgres).
  fs.mkdirSync(path.join(REPO_ROOT, ".tmp", "WEB-002"), { recursive: true });
  if (fs.existsSync(runDir)) die(`run directory already exists: ${runDir}`);
  fs.mkdirSync(runDir, { recursive: true });
  originHandle.port = await freePort();
  originHandle.stdoutPath = path.join(runDir, "origin-stdout.log");
  const stdoutFd = fs.openSync(originHandle.stdoutPath, "wx"); // fails if it already exists
  const child = spawn("bun", ["packages/platform/src/index.ts"], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      DATABASE_URL: ORIGIN_DATABASE_URL,
      PORT: String(originHandle.port),
    },
    stdio: ["ignore", stdoutFd, stdoutFd],
  });
  originHandle.child = child;
  child.once("exit", (code) => {
    originHandle.child = null;
    if (code !== 0 && code !== null && !originHandle.stopping) {
      console.error(
        `FAIL: owned origin exited early (code ${code}); see ${originHandle.stdoutPath}`,
      );
      process.exit(1);
    }
  });

  const url = `http://127.0.0.1:${originHandle.port}`;
  const deadline = Date.now() + ORIGIN_BOOT_TIMEOUT_MS;
  let lastReason = "origin: unhealthy";
  while (Date.now() < deadline) {
    try {
      const calibration = await calibrateOrigin(url);
      if (calibration.ok) return { ...calibration, owned: true };
      lastReason = calibration.reason;
    } catch (error) {
      lastReason = `origin: disconnected at ${url} (${error?.cause?.code ?? error.message})`;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  die(
    `${lastReason} — owned origin did not become healthy; see ${originHandle.stdoutPath}`,
  );
}

// ---------------------------------------------------------------------------
// Origin-article-request accounting (real channels only, calibrated)
// ---------------------------------------------------------------------------

function countArticleLines(text) {
  return text.split("\n").filter((line) => line.includes("/article/")).length;
}

async function openAccountingChannel(origin) {
  // Channel A: origin request-log JSONL (works for owned and external origins).
  if (fs.existsSync(ORIGIN_REQUEST_LOG)) {
    const snapshot = () => fs.readFileSync(ORIGIN_REQUEST_LOG, "utf8").length;
    const mark = snapshot();
    // Calibration: a known direct-to-origin article request must register.
    const probe = await fetchWithTimeout(
      `${origin.url}/article/${SEEDED_PLAIN}`,
    );
    await probe.text();
    const seen = countArticleLines(
      fs.readFileSync(ORIGIN_REQUEST_LOG, "utf8").slice(mark),
    );
    if (seen >= 1) {
      return {
        kind: `origin request-log (${ORIGIN_REQUEST_LOG})`,
        begin: async () => ({ mark: snapshot() }),
        read: async (window) =>
          countArticleLines(
            fs.readFileSync(ORIGIN_REQUEST_LOG, "utf8").slice(window.mark),
          ),
      };
    }
    die(
      `origin-request-channel: unavailable — request log exists at ${ORIGIN_REQUEST_LOG} but did not record the calibration request`,
    );
  }

  // Channel B: owned-origin stdout request records.
  if (origin.owned && originHandle.stdoutPath) {
    const readStdout = () => fs.readFileSync(originHandle.stdoutPath, "utf8");
    const begin = () => ({ mark: readStdout().length });
    const readSince = (byteOffset) =>
      countArticleLines(readStdout().slice(byteOffset));
    // Calibration: a known direct-to-origin article request must register.
    const mark = begin();
    const probe = await fetchWithTimeout(
      `${origin.url}/article/${SEEDED_PLAIN}`,
    );
    await probe.text();
    if (readSince(mark.mark) >= 1) {
      return {
        kind: `owned-origin stdout (${originHandle.stdoutPath})`,
        begin: async () => begin(),
        read: async (window) => readSince(window.mark),
      };
    }
    die(
      "origin-request-channel: unavailable — the platform origin emits no request records on stdout " +
        "(calibration request produced 0 /article/ lines) and no request log exists at " +
        `${ORIGIN_REQUEST_LOG}. Add a real origin-side request log (or counter) to packages/platform ` +
        "and re-run; this verifier will not fabricate a zero.",
    );
  }

  die(
    "origin-request-channel: unavailable — no real origin-side request channel exists " +
      `(no request log at ${ORIGIN_REQUEST_LOG}, origin not owned by this verifier). ` +
      "Let the verifier spawn the origin (unset VERIFY_ORIGIN_URL and free the default port), " +
      "or provide VERIFY_ORIGIN_REQUEST_LOG.",
  );
}

// ---------------------------------------------------------------------------
// Worker side (real workerd; never faked)
// ---------------------------------------------------------------------------

async function ensureWorker() {
  let res;
  try {
    res = await fetchWithTimeout(`${WORKER_URL}/`, {
      headers: { accept: "text/html" },
    });
    await res.arrayBuffer();
  } catch (error) {
    if (error?.name === "TimeoutError") {
      die(
        `worker: empty listener at ${WORKER_URL} (no HTTP response within ${FETCH_TIMEOUT_MS}ms)`,
      );
    }
    die(
      `worker: disconnected at ${WORKER_URL} (${error?.cause?.code ?? error.message})`,
    );
  }
  console.log(`worker: connected (${WORKER_URL})`);
}

async function workerPage(token) {
  const res = await fetchWithTimeout(`${WORKER_URL}/d/${token}`, {
    headers: { accept: "text/html" },
  });
  const body = await res.text();
  return { res, body };
}

function assertRealWorkerResponse(body, status) {
  if (body.trim().length === 0)
    die(`empty response (status ${status}) — not a real workerd page`);
  if (body.includes(STUB_MARKER)) {
    die(
      "stub response — the public page still serves the placeholder document (no origin wiring)",
    );
  }
  const lower = body.toLowerCase();
  if (!lower.includes("<!doctype html") && !lower.includes("<html")) {
    die(
      "static-server — response is not a rendered HTML document from the worker",
    );
  }
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

async function fetchOriginArticleJson(origin, token) {
  // FIX-VERIFIER-MARKER: the per-token proof input is the origin's own JSON
  // representation of the document (same GET /article/:shareToken endpoint,
  // content-negotiated JSON branch — PLAT-003), fetched in-harness.
  const res = await fetchWithTimeout(`${origin.url}/article/${token}`, {
    headers: { accept: "application/json" },
  });
  if (res.status !== 200) {
    die(
      `origin: unhealthy (GET /article/${token} JSON -> ${res.status}) — fixture missing from origin DB`,
    );
  }
  let article;
  try {
    article = await res.json();
  } catch {
    die(`origin: GET /article/${token} did not return a JSON article`);
  }
  if (typeof article?.content !== "string" || article.content.trim() === "") {
    die(`origin: GET /article/${token} JSON carries no usable content`);
  }
  return article;
}

async function caseMintedTokens(origin) {
  await ensureWorker();
  for (const token of [SEEDED_FIGURES, SEEDED_PLAIN, SEEDED_MINTED]) {
    // Per-token origin truth: the JSON branch of the same public endpoint.
    const article = await fetchOriginArticleJson(origin, token);

    // Doc-12 (figures) keeps its title check — on the origin side, where the
    // title is real: the HTML representation must still serve this document
    // with its <title>, and it must be the same document the JSON branch
    // returned. (The JSON-branch reader maps no title prop, so a Worker-body
    // title grep is not a property of this stack; the content check below is
    // the Worker-side proof.)
    if (token === SEEDED_FIGURES) {
      const originHtml = await (
        await fetchWithTimeout(`${origin.url}/article/${token}`)
      ).text();
      const originTitle = titleFromOriginHtml(originHtml);
      if (!originTitle) {
        die(
          `figures title check (doc-12): origin HTML for ${token} has no <title>`,
        );
      }
      if (originTitle !== article.title) {
        die(
          `figures title check (doc-12): origin HTML <title> "${originTitle}" != JSON title "${article.title}"`,
        );
      }
      console.log(`figures title check (doc-12): "${originTitle}"`);
    }

    const { res, body } = await workerPage(token);
    if (res.status === 404) {
      console.log(`${token}: 404`);
      die(
        `grammar-divergence — the web tree rejected a production token the origin serves (${token})`,
      );
    }
    if (res.status !== 200) {
      die(
        `${token}: unexpected HTTP ${res.status} (origin serves 200 for this token)`,
      );
    }
    assertRealWorkerResponse(body, res.status);
    const proof = assertBodyCarriesOriginContent(token, article.content, body);
    console.log(
      `${token}: ${res.status} origin-content ${proof.lines} line(s), ${proof.fragments} fragment(s) (${proof.via})`,
    );
  }
  console.log("minted-tokens: PASS");
}

async function caseNeverMinted(channel) {
  const window = await channel.begin();
  const { res, body } = await workerPage(NEVER_MINTED);
  const originRequests = await channel.read(window);
  console.log(`status: ${res.status}`);
  console.log(`origin-article-requests: ${originRequests}`);
  if (res.status === 200)
    die("never-minted token resolved — validator missing or widened");
  if (res.status !== 404)
    die(`expected the real public 404 branch, got HTTP ${res.status}`);
  assertRealWorkerResponse(body, res.status);
  if (originRequests !== 0) {
    die(
      `origin received ${originRequests} article request(s) for a never-minted token — origin fetch was constructed`,
    );
  }
  console.log("never-minted: PASS");
}

async function caseTraversal(channel) {
  const window = await channel.begin();
  const { res, body } = await workerPage(HOSTILE_TRAVERSAL);
  const originRequests = await channel.read(window);
  console.log(`status: ${res.status}`);
  console.log(`origin-article-requests: ${originRequests}`);
  if (res.status === 500)
    die("hostile traversal token crashed the worker (HTTP 500)");
  if (res.status !== 404)
    die(
      `expected HTTP 404 for the hostile traversal token, got HTTP ${res.status}`,
    );
  assertRealWorkerResponse(body, res.status);
  if (originRequests !== 0) {
    die(
      `origin received ${originRequests} article request(s) for a hostile traversal token`,
    );
  }
  console.log("traversal: PASS");
}

function inspectBuiltWorkerGrammar() {
  const files = [];
  for (const dir of BUILD_ARTIFACT_DIRS) {
    const abs = path.join(REPO_ROOT, dir);
    if (!fs.existsSync(abs)) continue;
    const walk = (current, depth) => {
      if (depth > 6 || files.length > 5000) return;
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const entryPath = path.join(current, entry.name);
        if (entry.isDirectory()) walk(entryPath, depth + 1);
        else if (
          /\.(js|mjs|cjs)$/.test(entry.name) &&
          !entry.name.endsWith(".map")
        )
          files.push(entryPath);
      }
    };
    walk(abs, 0);
  }
  if (files.length === 0) {
    die(
      `worker-build: artifact-not-found — no built Worker bundle under ${BUILD_ARTIFACT_DIRS.join(", ")}. ` +
        "Run `pnpm --filter @holocron/web build:worker` first.",
    );
  }
  const bundlesWithGrammar = [];
  for (const file of files) {
    let text;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (REGEX_FRAGMENTS.every((fragment) => text.includes(fragment)))
      bundlesWithGrammar.push(file);
  }
  if (bundlesWithGrammar.length === 0) {
    die(
      "grammar-divergence — no built Worker bundle carries the verbatim incumbent share-token grammar " +
        `(searched ${files.length} bundle files for the verbatim regex fragments)`,
    );
  }
  console.log(
    `worker-build: inspected ${files.length} bundle files; incumbent grammar found in:`,
  );
  for (const file of bundlesWithGrammar.slice(0, 5))
    console.log(`  ${path.relative(REPO_ROOT, file)}`);
}

async function caseGrammarMatrix(channel) {
  inspectBuiltWorkerGrammar();

  let accepted = 0;
  let rejected = 0;
  let originRequestsForRejected = 0;

  for (const { token, klass } of MATRIX_ACCEPTED) {
    const window = await channel.begin();
    const { res } = await workerPage(token);
    const originRequests = await channel.read(window);
    if (originRequests < 1) {
      die(
        `grammar-divergence — "${token}" (${klass}) is inside the incumbent grammar but the route ` +
          "constructed no origin article request for it",
      );
    }
    accepted += 1;
    console.log(
      `accepted: ${token} (${klass}; status ${res.status}, origin-article-requests: ${originRequests})`,
    );
  }

  for (const { token, klass } of MATRIX_REJECTED) {
    const window = await channel.begin();
    const { res } = await workerPage(token);
    const originRequests = await channel.read(window);
    if (originRequests !== 0) {
      die(
        `hostile lookalike "${token}" (${klass}) produced ${originRequests} origin article request(s) — ` +
          "the validator let it through",
      );
    }
    if (res.status !== 404) {
      die(
        `hostile lookalike "${token}" (${klass}) must be refused with 404, got HTTP ${res.status}`,
      );
    }
    rejected += 1;
    originRequestsForRejected += originRequests;
    console.log(
      `rejected: ${token} (${klass}; status ${res.status}, origin-article-requests: 0)`,
    );
  }

  console.log(`accepted: ${accepted}`);
  console.log(`rejected: ${rejected}`);
  console.log(
    `origin-article-requests-for-rejected: ${originRequestsForRejected}`,
  );
  if (accepted !== MATRIX_ACCEPTED.length)
    die(`accepted: ${accepted} — expected ${MATRIX_ACCEPTED.length}`);
  if (rejected !== MATRIX_REJECTED.length)
    die(`rejected: ${rejected} — expected ${MATRIX_REJECTED.length}`);
  if (originRequestsForRejected !== 0)
    die("origin-article-requests-for-rejected: non-zero");
  console.log("grammar-matrix: PASS");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const argv = process.argv.filter((token) => token !== "--");
  const caseArgIndex = argv.indexOf("--case");
  const caseName = caseArgIndex >= 0 ? argv[caseArgIndex + 1] : null;
  if (
    !caseName ||
    !["minted-tokens", "never-minted", "traversal", "grammar-matrix"].includes(
      caseName,
    )
  ) {
    die(
      "usage: verify-share-token-boundary.mjs --case <minted-tokens|never-minted|traversal|grammar-matrix>",
    );
  }

  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = path.join(RUNS_DIR, `${caseName}-${runId}`);
  const origin = await ensureOrigin(runDir);
  console.log(
    `origin: connected (${origin.url}${origin.owned ? ", owned by verifier" : ", external"})`,
  );

  try {
    if (caseName === "minted-tokens") {
      await caseMintedTokens(origin);
    } else {
      // Connectivity first: today's honest failure is the missing Worker stack;
      // only once a real workerd answers do we demand the accounting channel.
      await ensureWorker();
      const channel = await openAccountingChannel(origin);
      console.log(`origin-request-channel: ${channel.kind}`);
      if (caseName === "never-minted") await caseNeverMinted(channel);
      else if (caseName === "traversal") await caseTraversal(channel);
      else await caseGrammarMatrix(channel);
    }
  } finally {
    await stopOwnedOrigin();
  }
}

main().catch((error) => {
  die(error?.stack ?? String(error));
});
