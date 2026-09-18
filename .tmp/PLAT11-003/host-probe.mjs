// PLAT11-003 host probe — read-only, runs ON the holocron host via:
//   ssh -o BatchMode=yes holocron \
//     'cd <releaseTree> && HOLO_SECRETS_PATH=<host store> /Users/holocron/.bun/bin/bun -e "$(cat)"' \
//     < host-probe.mjs
//
// Reads the web/mcp keys from the host secret store INSIDE the probe; only
// keyFingerprint renders ever leave the host. Probes are SELECTs and GETs /
// one MCP initialize + two tools/call get_document reads — never a write.
// Evidence carries ids, statuses, key names, booleans and lengths only: never
// a key value, a share token, a document title or document content.
//
// The same script captures the RED probe (pre-deploy, from the previous
// release tree) and the GREEN probe (post-deploy, from the new release tree).

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const DOCKER = '/usr/local/bin/docker';
const PG_CONTAINER = 'holocron-production-postgres-1';
const MASTRA_CONTAINER = 'holocron-production-mastra-1';
const ORIGIN = 'https://docs.holocrnlib.com';

function fail(message) {
  process.stderr.write(`PLAT11-003 host probe failed: ${message}\n`);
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
      ['inspect', MASTRA_CONTAINER, '--format', '{{ index .Config.Labels "io.holocron.source-revision" }}'],
      { encoding: 'utf8', timeout: 30_000 }
    ).trim();
  } catch {
    return null;
  }
}

// ── read-only psql subjects ────────────────────────────────────────────────
const countsRow = psql(
  'select (select count(*) from documents)::int || \'|\' || ' +
    '(select count(*) from documents where is_public)::int || \'|\' || ' +
    '(select count(*) from document_assets)::int || \'|\' || ' +
    '(select count(*) from file_objects)::int'
);
const [documents, publicDocuments, documentAssets, fileObjects] = countsRow
  .split('|')
  .map(Number);
const counts = { documents, publicDocuments, documentAssets, fileObjects };

const publicRow = psql(
  'select id::text || \'|\' || share_token || \'|\' || length(content)::int ' +
    'from documents where is_public and share_token is not null ' +
    'order by created_at desc, id desc limit 1'
);
if (!publicRow) fail('no public document with a share token exists');
const [publicId, publicToken, publicPsqlLength] = publicRow.split('|');

const privateRow = psql(
  'select id::text || \'|\' || coalesce(share_token, \'\') || \'|\' || length(content)::int ' +
    'from documents where not coalesce(is_public, false) ' +
    'order by created_at desc, id desc limit 1'
);
if (!privateRow) fail('no private document exists');
const [privateId, privateToken, privatePsqlLength] = privateRow.split('|');

const fileObjectId = psql('select id::text from file_objects order by created_at desc, id desc limit 1');
if (!fileObjectId) fail('no file_objects row exists');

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
      clientInfo: { name: 'plat11-003-host-probe', version: '1' },
    },
  }),
  signal: AbortSignal.timeout(30_000),
});
await init.text();
const mcpInitializeWeb = { status: init.status };

async function getDocument(documentId) {
  const { status, envelope } = await mcpPost(
    webKey,
    'tools/call',
    { name: 'get_document', arguments: { documentId } },
    120_000
  );
  const result = envelope.result ?? {};
  let payload = null;
  if (result.structuredContent !== undefined && result.structuredContent !== null) {
    payload = result.structuredContent;
  } else if (Array.isArray(result.content) && typeof result.content[0]?.text === 'string') {
    payload = JSON.parse(result.content[0].text);
  }
  return { status, isError: result.isError === true, payload };
}

const publicDoc = await getDocument(publicId);
const publicContentLength =
  publicDoc.payload && typeof publicDoc.payload.content === 'string'
    ? [...publicDoc.payload.content].length
    : null;
const publicDocument = {
  documentId: publicId,
  mcpStatus: publicDoc.status,
  isError: publicDoc.isError,
  mcpKeys: publicDoc.payload ? Object.keys(publicDoc.payload).sort() : [],
  isPublic: publicDoc.payload ? (publicDoc.payload.isPublic ?? null) : null,
  shareUrlPresent: publicDoc.payload ? 'shareUrl' in publicDoc.payload : false,
  shareUrlMatchesToken:
    !!publicDoc.payload && publicDoc.payload.shareUrl === `${ORIGIN}/d/${publicToken}`,
  contentLength: publicContentLength,
  psqlContentLength: Number(publicPsqlLength),
};
publicDocument.contentLengthMatches = publicDocument.contentLength === publicDocument.psqlContentLength;

const privateDoc = await getDocument(privateId);
const privateDocument = {
  documentId: privateId,
  mcpStatus: privateDoc.status,
  isError: privateDoc.isError,
  mcpKeys: privateDoc.payload ? Object.keys(privateDoc.payload).sort() : [],
  isPublic: privateDoc.payload ? (privateDoc.payload.isPublic ?? null) : null,
  shareUrl:
    privateDoc.payload && 'shareUrl' in privateDoc.payload
      ? privateDoc.payload.shareUrl === null
        ? 'null'
        : typeof privateDoc.payload.shareUrl === 'string'
          ? 'string'
          : 'other'
      : 'missing',
};

// ── document-asset route + neighbouring gates ───────────────────────────────
async function routeProbe(path, key) {
  const res = await fetch(`${serveUrl}${path}`, {
    headers: key ? { authorization: `Bearer ${key}` } : {},
    redirect: 'manual',
    signal: AbortSignal.timeout(30_000),
  });
  const contentType = res.headers.get('content-type') ?? '';
  let error = null;
  if (contentType.includes('application/json')) {
    try {
      const body = await res.json();
      error = typeof body.error === 'string' ? body.error : null;
    } catch {
      error = null;
    }
  } else {
    await res.text();
  }
  return { status: res.status, contentType: contentType.split(';')[0] || null, error };
}

const assetPath = `/api/documents/${publicId}/assets/${fileObjectId}`;
const assetRoute = {
  web: await routeProbe(assetPath, webKey),
  mcp: await routeProbe(assetPath, mcpKey),
  none: await routeProbe(assetPath, null),
};
const documentsRouteWeb = await routeProbe(`/api/documents/${publicId}`, webKey);

// ── assemble + leak guard ──────────────────────────────────────────────────
const out = {
  probe: 'PLAT11-003 host-probe.mjs',
  capturedAt: new Date().toISOString(),
  serveUrl,
  runningRevision: runningRevision(),
  storeKeyNames: Object.keys(secrets).sort(),
  keyFingerprints: { web: fingerprint(webKey), mcp: fingerprint(mcpKey) },
  counts,
  publicDocument,
  privateDocument,
  assetRoute,
  documentsRouteWeb,
  mcpInitializeWeb,
};

const serialized = JSON.stringify(out);
if (serialized.includes(webKey) || serialized.includes(mcpKey)) {
  fail('leak guard: a key value appears in the probe output');
}
for (const token of [publicToken, privateToken]) {
  if (token && token.length >= 8 && serialized.includes(token)) {
    fail('leak guard: a share token appears in the probe output');
  }
}
for (const doc of [publicDoc, privateDoc]) {
  const title = doc.payload?.title;
  if (typeof title === 'string' && title.length >= 12 && serialized.includes(title)) {
    fail('leak guard: a document title appears in the probe output');
  }
}

process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
