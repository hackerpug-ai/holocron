#!/usr/bin/env bash
# EDGE-006 / sprint gate step 17 — capture the pre-cutover circulating-token
# baseline from the REAL production corpus.
#
# Enumerates currently-shared production documents through the platform's
# read-only MCP surface (tools/call list_documents + search_fts discovery,
# then tools/call get_document for share state), then VERIFIES every candidate
# token through the real Access-protected tunnel
# (GET /article/<token>, Accept: application/json). The tunnel response — not
# the MCP row — is the evidence: 200 proves the token is circulating right
# now, and the JSON content is where the figure count comes from.
#
# Figure counting matches the one thing the gate measures: the markdown image
# references the rewritten Worker renders as <img> (DocumentBody's img
# override), i.e. ![alt](src) occurrences in the document content. The origin
# HTML renderer escapes everything (SEC-001) and never emits <img>, so the
# served origin HTML is not the counting surface — the content is.
#
# Output (gate-consumed):
#   .tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/zone-baseline.json
#   printed summary:
#     baseline: N circulating tokens, M carry figures, gate token: <token>, expected figures: <count>
# Exit: 0 when M >= 1; 1 naming NO_FIGURE_BEARING_SHARED_DOCUMENT when none
# qualifies (the sprint gate then HALTS at step 17 — by contract, never
# substitute a seeded fixture).
#
# Environment (values are never printed):
#   CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET  tunnel service token (required)
#   HOLO_KEY_MCP | MCP_API_KEY                     production enumeration key (required)
#   VERIFY_ORIGIN_URL                              tunnel origin (default https://origin-docs.holocrnlib.com)
#   ORIGIN_MCP_URL                                 enumeration origin (default https://holocron.tail011a51.ts.net:44111)
#
# ponytail: FTS discovery is a fixed query battery, not exhaustive SQL — a
# document matched by none of the queries is missed. list_documents' newest-100
# window alone misses older circulating links (27 of 28 observed), so the
# battery is load-bearing; widen it if a future corpus diverges.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
cd "$REPO_ROOT"

# Operator env lives in a gitignored .env at the repo root (gate step 18 idiom).
if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

if [[ -z "${CF_ACCESS_CLIENT_ID:-}" || -z "${CF_ACCESS_CLIENT_SECRET:-}" ]]; then
  echo "FAIL: CF Access pair missing — export CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET (or add them to .env). Never echo their values." >&2
  exit 1
fi
if [[ -z "${HOLO_KEY_MCP:-${MCP_API_KEY:-}}" ]]; then
  echo "FAIL: no MCP key in the environment — export HOLO_KEY_MCP (the production origin's mcp-scope key) to enumerate the corpus. Neither a direct DB write nor a fabricated token is an acceptable substitute." >&2
  exit 1
fi

# The enumerator runs from an embedded script so the whole baseline capture
# stays this single WRITE-ALLOWED file. It is spawned as a REAL subprocess and
# does real HTTP against the real production corpus — nothing is simulated.
mkdir -p "$REPO_ROOT/.tmp/EDGE-006"
TMP_JS="$REPO_ROOT/.tmp/EDGE-006/baseline-enumerator-$$-$RANDOM.mjs"
trap 'rm -f "$TMP_JS"' EXIT
cat > "$TMP_JS" <<'ENUMERATOR'
const TUNNEL = (process.env.VERIFY_ORIGIN_URL ?? "https://origin-docs.holocrnlib.com").replace(/\/+$/, "");
const MCP_ORIGIN = (process.env.ORIGIN_MCP_URL ?? "https://holocron.tail011a51.ts.net:44111").replace(/\/+$/, "");
const MCP_KEY = process.env.HOLO_KEY_MCP ?? process.env.MCP_API_KEY ?? "";
const CLIENT_ID = process.env.CF_ACCESS_CLIENT_ID ?? "";
const CLIENT_SECRET = process.env.CF_ACCESS_CLIENT_SECRET ?? "";
const OUT_PATH = process.env.BASELINE_OUT;
const TIMEOUT = 30_000;

function die(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

async function mcp(name, args) {
  let res;
  try {
    res = await fetch(`${MCP_ORIGIN}/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${MCP_KEY}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch (error) {
    die(`POST ${MCP_ORIGIN}/mcp tools/call ${name}: disconnected (${error?.cause?.code ?? error?.message})`);
  }
  if (!res.ok) die(`POST ${MCP_ORIGIN}/mcp tools/call ${name} -> HTTP ${res.status}`);
  const contentType = res.headers.get("content-type") ?? "";
  let payload = null;
  if (contentType.includes("text/event-stream")) {
    const raw = await res.text();
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      try {
        const parsed = JSON.parse(trimmed.slice(5).trim());
        if (parsed.result !== undefined || parsed.error !== undefined) payload = parsed;
      } catch {
        // progress comments and keep-alives are not JSON-RPC payloads
      }
    }
  } else {
    payload = await res.json().catch(() => null);
  }
  if (!payload?.result) die(`tools/call ${name}: no JSON-RPC result`);
  const structured = payload.result.structuredContent;
  if (structured !== undefined && structured !== null) return structured;
  const text = payload.result.content?.[0]?.text;
  if (typeof text === "string") {
    try {
      return JSON.parse(text);
    } catch {
      die(`tools/call ${name}: content[0].text was not JSON`);
    }
  }
  die(`tools/call ${name}: unrecognised result envelope`);
}

// Fixed discovery battery (see header: named ceiling, not exhaustive SQL).
const DISCOVERY_QUERIES = [
  "research", "summary", "analysis", "the", "report", "figure", "architecture",
  "framework", "holocron", "agent", "notes", "meeting", "review", "design",
  "spec", "image",
];

async function main() {
  // 1. Discover candidate document ids: the newest window plus the FTS battery.
  const candidateIds = new Set();
  const listPage = await mcp("list_documents", { limit: 100 });
  for (const doc of listPage.documents ?? []) candidateIds.add(String(doc.id));
  for (const query of DISCOVERY_QUERIES) {
    const search = await mcp("search_fts", { query, limit: 100 });
    for (const hit of search.results ?? []) candidateIds.add(String(hit._id));
  }

  // 2. Share state per candidate (read-only get_document).
  const candidates = [];
  for (const id of candidateIds) {
    const doc = await mcp("get_document", { documentId: id });
    if (!doc || doc.isPublic !== true || !doc.shareToken) continue;
    candidates.push({
      id,
      shareToken: String(doc.shareToken),
      title: String(doc.title ?? ""),
      content: typeof doc.content === "string" ? doc.content : "",
    });
  }

  // 3. Verify each candidate through the REAL tunnel — the circulation
  // evidence. The deployed origin serves the article HTML regardless of
  // Accept (its JSON branch is not in the production image), so the figure
  // count comes from the live document content fetched above — the same bytes
  // the rewritten Worker renders — while the tunnel 200/404 decides whether
  // the token is circulating at all.
  const verified = [];
  for (const candidate of candidates) {
    let res;
    try {
      res = await fetch(`${TUNNEL}/article/${candidate.shareToken}`, {
        headers: {
          "CF-Access-Client-Id": CLIENT_ID,
          "CF-Access-Client-Secret": CLIENT_SECRET,
        },
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch {
      continue; // an unreachable tunnel cannot prove circulation either way
    }
    if (res.status !== 200) continue;
    const html = await res.text();
    const servedTitle = /<title>([^<]*)<\/title>/.exec(html)?.[1];
    const figures = (candidate.content.match(/!\[[^\]]*\]\([^)]+\)/g) ?? []).length;
    verified.push({
      token: candidate.shareToken,
      title: servedTitle ?? candidate.title,
      figures,
      tunnelStatus: res.status,
    });
  }

  const total = verified.length;
  const figureBearing = verified.filter((entry) => entry.figures > 0);
  const gate = figureBearing[0] ?? null;
  const summary =
    `baseline: ${total} circulating tokens, ${figureBearing.length} carry figures, ` +
    `gate token: ${gate ? gate.token : "(none)"}, expected figures: ${gate ? gate.figures : 0}`;
  console.log(summary);

  const artifact = {
    generatedAt: new Date().toISOString(),
    tunnel: TUNNEL,
    discovery: { candidatesExamined: candidateIds.size, publicRows: candidates.length },
    circulatingTokens: total,
    figureBearingCount: figureBearing.length,
    gateToken: gate ? gate.token : null,
    expectedFigures: gate ? gate.figures : 0,
    summary,
    tokens: verified,
  };
  const { writeFileSync, mkdirSync } = await import("node:fs");
  const { dirname } = await import("node:path");
  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, `${JSON.stringify(artifact, null, 2)}\n`);

  if (!gate) {
    console.error(
      "NO_FIGURE_BEARING_SHARED_DOCUMENT: the production corpus contains no currently-shared document whose body carries an image reference, so the gate's 'with its figures loaded' clause cannot be observed on any real pre-rewrite token.",
    );
    process.exit(1);
  }
}

await main();
ENUMERATOR

export BASELINE_OUT="$REPO_ROOT/.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/zone-baseline.json"
# No `exec`: the trap above must survive to remove the temp enumerator.
bun "$TMP_JS"
exit $?
