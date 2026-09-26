// PLAT13-002 host probe — read-only, runs ON the holocron host via:
//   ssh -o BatchMode=yes holocron \
//     'cd <releaseTree> && HOLO_SECRETS_PATH=<host store> /Users/holocron/.bun/bin/bun -e "$(cat)"' \
//     < host-probe.mjs
//
// Reads the web/mcp keys from the host secret store INSIDE the probe; only
// keyFingerprint renders ever leave the host. Probes are SELECTs and GETs /
// one MCP initialize + list_documents tools/call reads — never a write.
// Evidence carries ids, statuses, key names, booleans and counts only: never
// a key value, a share token, a document title or document content.
//
// The same script captures the RED probe (pre-deploy, from the previous
// release tree — the old executor answers nextCursor null with hasMore true
// and returns page one for a forged cursor) and the GREEN probe (post-deploy,
// from the new release tree — PLAT13-001's keyset cursor paging and
// INVALID_ARGUMENT refusals, PLAT12-001's share-token index present).

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const DOCKER = '/usr/local/bin/docker';
const PG_CONTAINER = 'holocron-production-postgres-1';
const MASTRA_CONTAINER = 'holocron-production-mastra-1';
const CURSOR_REFUSAL = 'INVALID_ARGUMENT: cursor is not a list_documents cursor';
const SHARE_TOKEN_INDEX_DEF =
  'CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)';

function fail(message) {
  process.stderr.write(`PLAT13-002 host probe failed: ${message}\n`);
  process.exit(1);
}

const secretsPath = process.env.HOLO_SECRETS_PATH;
if (!secretsPath) fail('HOLO_SECRETS_PATH is not set');
const serveUrl = (process.env.PROBE_SERVE_URL || 'https://holocron.tail011a51.ts.net:44111').replace(
  /\/$/,
  ''
);

// Flat key->string YAML (config/secrets.ts flat contract).
const secrets = {};
for (const line of readFileSync(secretsPath, 'utf8').split(/\r?\n/)) {
  const match = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line);
  if (!match) continue;
  const value = match[2].trim().replace(/^['"]|['"]$/g, '');
  if (value) secrets[match[1]] = value;
}
const webKey = secrets.HOLO_KEY_WEB;
const mcpKey = secrets.HOLO_KEY_MCP;
if (!webKey || !mcpKey) fail('host store is missing HOLO_KEY_WEB or HOLO_KEY_MCP');

const fingerprint = (key) =>
  !key ? 'empty' : key.length <= 8 ? `${key.slice(0, 2)}…` : `${key.slice(0, 4)}…${key.slice(-4)}`;

function psql(sql) {
  return execFileSync(
    DOCKER,
    ['exec', PG_CONTAINER, 'psql', '-U', 'holocron', '-d', 'holocron', '-tAc', sql],
    { encoding: 'utf8', timeout: 30_000 }
  ).trim();
}

function runningRevision() {
  try {
    return execFileSync(
      DOCKER,
      [
        'inspect',
        MASTRA_CONTAINER,
        '--format',
        '{{ index .Config.Labels "io.holocron.source-revision" }}',
      ],
      { encoding: 'utf8', timeout: 30_000 }
    ).trim();
  } catch {
    return null;
  }
}

// ── read-only psql subjects ────────────────────────────────────────────────
const countsRow = psql(
  "select (select count(*) from documents)::int || '|' || (select count(*) from documents where coalesce(is_public, false))::int"
);
const [documents, publicDocuments] = countsRow.split('|').map(Number);
const counts = { documents, publicDocuments };

// Duplicate preflight for the three unique indexes the 0050/0051/0052 set
// creates (0051 x2, 0052). Read-only GROUP BY — never a repair.
const duplicateGroups = {
  documentsShareToken: Number(
    psql(
      'select count(*)::int from (select 1 from documents where share_token is not null group by share_token having count(*) > 1) d'
    )
  ),
  domainTierVersionsMissionVersion: Number(
    psql(
      'select count(*)::int from (select 1 from domain_tier_versions group by mission_id, version having count(*) > 1) d'
    )
  ),
  domainTiersVersionDomain: Number(
    psql(
      'select count(*)::int from (select 1 from domain_tiers group by domain_tier_version_id, registrable_domain having count(*) > 1) d'
    )
  ),
};

const shareTokenIndexDef = psql(
  "select coalesce((select indexdef from pg_indexes where indexname = 'documents_share_token_live_unique'), '')"
);

// ── MCP over streamable HTTP (stateless JSON-RPC POST, web-key scope) ──────
function mcpHeaders(key) {
  return {
    authorization: `Bearer ${key}`,
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
}

function parseEnvelope(raw) {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) return JSON.parse(trimmed);
  const dataLines = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim());
  if (!dataLines.length) fail(`unparseable MCP envelope: ${trimmed.slice(0, 80)}`);
  return JSON.parse(dataLines[dataLines.length - 1]);
}

let rpcId = 0;
async function mcpPost(key, method, params, timeoutMs) {
  const res = await fetch(`${serveUrl}/mcp`, {
    method: 'POST',
    headers: mcpHeaders(key),
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { status: res.status, envelope: parseEnvelope(await res.text()) };
}

const init = await fetch(`${serveUrl}/mcp`, {
  method: 'POST',
  headers: mcpHeaders(webKey),
  body: JSON.stringify({
    jsonrpc: '2.0',
    id: ++rpcId,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'plat13-002-host-probe', version: '1' },
    },
  }),
  signal: AbortSignal.timeout(30_000),
});
await init.text();
const mcpInitializeWeb = { status: init.status };

async function listDocuments(args) {
  const { status, envelope } = await mcpPost(
    webKey,
    'tools/call',
    { name: 'list_documents', arguments: args },
    120_000
  );
  const result = envelope.result ?? {};
  let payload = null;
  let textContent = null;
  if (Array.isArray(result.content) && typeof result.content[0]?.text === 'string') {
    textContent = result.content[0].text;
    try {
      const parsed = JSON.parse(textContent);
      if (result.isError !== true) payload = parsed;
    } catch {
      textContent = result.content[0].text;
    }
  }
  if (payload === null && result.isError !== true && result.structuredContent != null) {
    payload = result.structuredContent;
  }
  return { status, isError: result.isError === true, payload, textContent };
}

function pageShape(call) {
  const payload = call.payload ?? {};
  const docs = Array.isArray(payload.documents) ? payload.documents : [];
  return {
    mcpStatus: call.status,
    isError: call.isError,
    hasMore: typeof payload.hasMore === 'boolean' ? payload.hasMore : null,
    nextCursorIsNull: call.isError ? null : payload.nextCursor === null,
    nextCursorPresent:
      typeof payload.nextCursor === 'string' && payload.nextCursor.length > 0,
    firstId: docs.length > 0 && typeof docs[0].id === 'string' ? docs[0].id : null,
    totalCount: typeof payload.totalCount === 'number' ? payload.totalCount : null,
    docCount: docs.length,
  };
}

// Page one unfiltered {limit:1}, then page two through the returned cursor.
const page1Call = await listDocuments({ limit: 1 });
const page1 = pageShape(page1Call);
let page2 = null;
const page1Cursor = page1Call.payload?.nextCursor;
if (typeof page1Cursor === 'string' && page1Cursor.length > 0) {
  page2 = pageShape(await listDocuments({ limit: 1, cursor: page1Cursor }));
}

// The Shared walk — {limit:50, filters:{isPublic:true}} to exhaustion by
// nextCursor, hard stop at 100 pages. Counts only: no ids dumped, no titles.
const sharedWalk = {
  pages: 0,
  fetched: 0,
  distinct: 0,
  repeats: 0,
  lastHasMore: null,
  lastTotalCount: null,
  stoppedAtCap: false,
  error: null,
};
{
  const seen = new Set();
  let cursor;
  for (let pageNo = 0; pageNo < 100; pageNo++) {
    const args = { limit: 50, filters: { isPublic: true } };
    if (cursor) args.cursor = cursor;
    const call = await listDocuments(args);
    if (call.isError || !call.payload) {
      sharedWalk.error = `list_documents failed on walk page ${pageNo + 1} (status ${call.status})`;
      break;
    }
    const docs = Array.isArray(call.payload.documents) ? call.payload.documents : [];
    sharedWalk.pages += 1;
    for (const doc of docs) {
      sharedWalk.fetched += 1;
      if (seen.has(doc.id)) sharedWalk.repeats += 1;
      else seen.add(doc.id);
    }
    sharedWalk.lastHasMore = call.payload.hasMore === true;
    sharedWalk.lastTotalCount =
      typeof call.payload.totalCount === 'number' ? call.payload.totalCount : null;
    const next = call.payload.nextCursor;
    cursor = typeof next === 'string' && next.length > 0 ? next : null;
    if (!cursor) break;
  }
  sharedWalk.distinct = seen.size;
  sharedWalk.stoppedAtCap = sharedWalk.pages >= 100;
}

// Forged and empty cursors — RED (old executor): page one returned, no error.
// GREEN: isError true, text parses to the fixed INVALID_ARGUMENT pair.
async function cursorErrorProbe(cursor) {
  const call = await listDocuments({ limit: 1, cursor });
  let code = null;
  let message = null;
  if (call.isError && typeof call.textContent === 'string') {
    try {
      const parsed = JSON.parse(call.textContent);
      code = typeof parsed?.code === 'string' ? parsed.code : null;
      message = typeof parsed?.message === 'string' ? parsed.message : null;
    } catch {
      code = null;
      message = null;
    }
  }
  const payload = call.payload ?? {};
  const docs = Array.isArray(payload.documents) ? payload.documents : [];
  return {
    mcpStatus: call.status,
    isError: call.isError,
    code,
    message,
    messageMatchesFixedRefusal: message === CURSOR_REFUSAL,
    docCount: docs.length,
  };
}

const forgedCursor = await cursorErrorProbe('not-a-cursor');
const emptyCursor = await cursorErrorProbe('');

// ── assemble + leak guard ──────────────────────────────────────────────────
const out = {
  probe: 'PLAT13-002 host-probe.mjs',
  capturedAt: new Date().toISOString(),
  serveUrl,
  runningRevision: runningRevision(),
  storeKeyNames: Object.keys(secrets).sort(),
  keyFingerprints: { web: fingerprint(webKey), mcp: fingerprint(mcpKey) },
  counts,
  duplicateGroups,
  shareTokenIndexDef,
  shareTokenIndexDefMatchesContract: shareTokenIndexDef === SHARE_TOKEN_INDEX_DEF,
  mcpInitializeWeb,
  page1,
  page2,
  sharedWalk,
  forgedCursor,
  emptyCursor,
};

const serialized = JSON.stringify(out);
if (serialized.includes(webKey) || serialized.includes(mcpKey)) {
  fail('leak guard: a key value appears in the probe output');
}

process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
