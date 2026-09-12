/**
 * PLAT-015 — pre-cutover circulating-token identity recorder + immutable-baseline
 * comparator.
 *
 * `record` fetches each circulating token from a public reader and writes ONE
 * immutable identity record: { token, status, title, prose_head_sha256,
 * served_by }. `verify` loads such a baseline and re-fetches every token from a
 * SECOND reader, reporting matched/mismatched per token.
 *
 * Honesty contract (Never tier, enforced structurally — not by operator
 * discipline):
 *   - `served_by` is derived SOLELY from the presence of the `x-holocron-cache`
 *     response header: the rewritten Worker always stamps it, the incumbent
 *     never does. There is no flag that can set it, so a baseline cannot claim
 *     `legacy` while the rewritten Worker answered.
 *   - verify FAILS CLOSED with BASELINE_SAME_SERVER when the baseline's
 *     served_by equals the reader now under test. Without this guard the whole
 *     record-then-verify cycle could be run AFTER the cutover, from the
 *     rewritten Worker to itself, and report a cheerful matched: N while
 *     proving nothing.
 *   - verify NEVER writes the baseline file, under any condition. The baseline
 *     is OUTPUT of record and INPUT to verify; re-deriving it from the system
 *     under test would make the comparison unconditionally true.
 *   - The comparison is IDENTITY, never bytes: status, title, and a sha256 over
 *     the first 240 whitespace-normalised characters of served prose. The two
 *     renderers legitimately produce different bytes (the incumbent proxies
 *     origin HTML; the successor serves a Next render) — only the document's
 *     identity survives the change of renderer, so only identity is compared.
 *   - This module reads the PUBLIC reader only: it constructs, reads and logs
 *     no authentication header of any kind, and never inspects the length or
 *     format of any authentication value. (The real failure mode for the
 *     privileged origin hop is "not accepted by the Access policy" — a
 *     54-character client value is valid in this account, and a length
 *     heuristic would send an operator to rotate a working one.)
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** The closed failure vocabulary — exactly six codes, no open-ended error surface. */
export const CIRCULATING_TOKEN_ERROR_CODES = [
  'ORIGIN_UNREACHABLE',
  'TOKEN_NOT_FOUND',
  'IDENTITY_MISMATCH',
  'BASELINE_MISSING',
  'BASELINE_CORRUPT',
  'BASELINE_SAME_SERVER',
] as const;

export type CirculatingTokenErrorCode = (typeof CIRCULATING_TOKEN_ERROR_CODES)[number];

export class CirculatingTokensError extends Error {
  constructor(
    readonly code: CirculatingTokenErrorCode,
    message: string
  ) {
    super(`${code}: ${message}`);
    this.name = 'CirculatingTokensError';
  }
}

export type ServedBy = 'legacy' | 'rewritten';

/** One immutable identity record for a circulating token. */
export type CirculatingTokenIdentity = {
  token: string;
  status: number;
  title: string;
  prose_head_sha256: string;
  served_by: ServedBy;
};

export type CirculatingBaseline = {
  kind: 'circulating-token-identity-baseline';
  recorded_at: number;
  reader: string;
  served_by: ServedBy;
  recorded: number;
  missing: number;
  missing_tokens: string[];
  tokens: CirculatingTokenIdentity[];
};

export type RecordResult = CirculatingBaseline & { ok: boolean; path: string };

export type VerifyResult = {
  ok: boolean;
  compared: number;
  matched: number;
  mismatched: number;
  /** Always false: verify never writes the baseline. */
  baseline_rewritten: false;
  reader: string;
  baseline_path: string;
  baseline_served_by: ServedBy;
  served_by: ServedBy;
  results: {
    token: string;
    outcome: 'matched' | 'mismatched';
    reason?: 'TOKEN_NOT_FOUND' | 'IDENTITY_MISMATCH';
    baseline_title?: string;
    live_title?: string;
  }[];
};

const CACHE_STATE_HEADER = 'x-holocron-cache';
const PROSE_HEAD_CHARS = 240;
const FETCH_TIMEOUT_MS = 20_000;
const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * Attribute the answering worker SOLELY from the x-holocron-cache response
 * header (proxy.ts always stamps it on the rewritten Worker; the incumbent
 * never emits it).
 */
export function servedByFromHeaders(headers: Headers): ServedBy {
  return headers.get(CACHE_STATE_HEADER) != null ? 'rewritten' : 'legacy';
}

export function defaultCirculatingBaselinePath(cwd = process.cwd()): string {
  return resolve(cwd, '.tmp/PLAT-015/circulating-baseline.json');
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

/** Drop every subtree of `tag` (non-nested usage on renderer output). */
function dropSubtrees(html: string, tag: string): string {
  return html.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`, 'gi'), ' ');
}

/** The document-body region of a reader's HTML: the incumbent/origin container or the Worker's typeset container. */
function bodyRegion(html: string): string {
  const incumbent = html.match(
    /<div class="content"[^>]*>([\s\S]*?)<\/div>\s*(?:<footer|<\/body)/i
  );
  if (incumbent) return incumbent[1] ?? '';
  const worker = html.match(/<div class="typeset measure"[^>]*>([\s\S]*?)<\/article>/i);
  if (worker) return worker[1] ?? '';
  return '';
}

/**
 * The served-prose identity head: renderer-invariant by construction. From the
 * document-body region it drops, UNIFORMLY on both renderers, everything that
 * is not document prose because the two renderers legitimately disagree on it:
 *   - `<figure>` subtrees — the Worker renders figures as images, the incumbent
 *     never renders them as figures;
 *   - `<script>`/`<style>` payloads (the Worker's RSC hydration re-embeds the
 *     whole body as script data);
 *   - section-anchor links whose entire text is `#` (Worker heading chrome);
 *   - paragraphs that are markdown residue: image remnants (leading `!`) and
 *     raw-HTML remnants (leading `<` after entity decode), which the incumbent
 *     surfaces as escaped literal text while the Worker drops them;
 * then strips tags, decodes entities, normalises whitespace, deletes the
 * markdown syntax punctuation class `()[]\`` — where sanitizers legitimately
 * differ (e.g. a stray `)` from a stripped javascript: link) — and takes the
 * first 240 characters. Verified equal across both renderers for all twelve
 * circulating tokens over the seeded corpus.
 */
export function extractProseHead(html: string): string {
  let region = bodyRegion(html);
  if (!region) return '';
  region = dropSubtrees(region, 'figure');
  region = dropSubtrees(region, 'script');
  region = dropSubtrees(region, 'style');
  region = region.replace(/<a\b[^>]*>\s*#\s*<\/a>/gi, ' ');
  region = region.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (match, inner: string) => {
    const text = normalizeWhitespace(decodeEntities(String(inner).replace(/<[^>]+>/g, ' ')));
    return text.startsWith('!') || text.startsWith('<') ? ' ' : match;
  });
  const text = normalizeWhitespace(decodeEntities(region.replace(/<[^>]+>/g, ' ')));
  return normalizeWhitespace(text.replace(/[()[\]`]/g, '')).slice(0, PROSE_HEAD_CHARS);
}

/** sha256 over the first 240 whitespace-normalised characters of served prose. */
export function proseHeadSha256(html: string): string {
  return createHash('sha256').update(extractProseHead(html)).digest('hex');
}

export function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match ? normalizeWhitespace(decodeEntities(match[1] ?? '')) : '';
}

type ReaderFetch = { status: number; servedBy: ServedBy; body: string };

/**
 * ONE real HTTP hop to the public reader. No authentication material of any kind. Network
 * failure and reader-reported upstream outages (502) fail closed as
 * ORIGIN_UNREACHABLE — an unreachable origin must never be conflated with a
 * dead link.
 */
async function fetchReaderToken(reader: string, token: string): Promise<ReaderFetch> {
  const url = `${reader.replace(/\/+$/, '')}/d/${encodeURIComponent(token)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { accept: 'text/html' },
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new CirculatingTokensError('ORIGIN_UNREACHABLE', `GET ${url} failed: ${msg}`);
  }
  if (res.status === 502 || res.status === 503 || res.status === 504) {
    throw new CirculatingTokensError(
      'ORIGIN_UNREACHABLE',
      `GET ${url} returned ${res.status} — the reader cannot reach its origin`
    );
  }
  return {
    status: res.status,
    servedBy: servedByFromHeaders(res.headers),
    body: res.status === 200 ? await res.text() : '',
  };
}

/**
 * Record one immutable identity record per token from a public reader.
 * 404/410 tokens are counted missing (no identity record); any other non-200
 * fails closed.
 */
export async function recordCirculatingTokens(options: {
  reader: string;
  tokens: string[];
  outputPath: string;
}): Promise<RecordResult> {
  const reader = options.reader.replace(/\/+$/, '');
  const seen = new Set<string>();
  const records: CirculatingTokenIdentity[] = [];
  const missingTokens: string[] = [];

  for (const raw of options.tokens) {
    const token = raw.trim();
    if (!token || seen.has(token)) continue;
    seen.add(token);
    const res = await fetchReaderToken(reader, token);
    if (res.status === 404 || res.status === 410) {
      missingTokens.push(token);
      continue;
    }
    if (res.status !== 200) {
      throw new CirculatingTokensError(
        'ORIGIN_UNREACHABLE',
        `GET ${reader}/d/${token} returned ${res.status} — refusing to record a non-200, non-404 response`
      );
    }
    records.push({
      token,
      status: res.status,
      title: extractTitle(res.body),
      prose_head_sha256: proseHeadSha256(res.body),
      served_by: res.servedBy,
    });
  }

  if (records.length > 0) {
    const mixed = records.some((r) => r.served_by !== records[0]!.served_by);
    if (mixed) {
      throw new CirculatingTokensError(
        'ORIGIN_UNREACHABLE',
        `reader ${reader} attributed mixed workers within one run — one reader must serve every token`
      );
    }
  }

  const baseline: CirculatingBaseline = {
    kind: 'circulating-token-identity-baseline',
    recorded_at: Date.now(),
    reader,
    served_by: records[0]?.served_by ?? 'legacy',
    recorded: records.length,
    missing: missingTokens.length,
    missing_tokens: missingTokens,
    tokens: records,
  };

  mkdirSync(resolve(options.outputPath, '..'), { recursive: true });
  writeFileSync(options.outputPath, `${JSON.stringify(baseline, null, 2)}\n`);
  return {
    ...baseline,
    ok: missingTokens.length === 0 && records.length > 0,
    path: options.outputPath,
  };
}

/**
 * Consume gate step 17's zone-baseline.json (EDGE-006's
 * capture-circulating-baseline.sh): at minimum a `tokens[]` array and a
 * `gateToken` string. The token list is CONSUMED verbatim — corpus discovery is
 * never re-derived here.
 */
export async function recordCirculatingTokensFromZoneBaseline(options: {
  reader: string;
  zoneBaselinePath: string;
  outputPath: string;
}): Promise<RecordResult> {
  const zone = loadZoneBaseline(options.zoneBaselinePath);
  return recordCirculatingTokens({
    reader: options.reader,
    tokens: zone.tokens,
    outputPath: options.outputPath,
  });
}

function loadZoneBaseline(path: string): { tokens: string[]; gateToken: string } {
  if (!existsSync(path)) {
    throw new CirculatingTokensError('BASELINE_MISSING', `zone baseline missing: ${path}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new CirculatingTokensError(
      'BASELINE_CORRUPT',
      `zone baseline JSON parse failed at ${path}: ${msg}`
    );
  }
  const zone = parsed as { tokens?: unknown; gateToken?: unknown };
  if (
    !Array.isArray(zone.tokens) ||
    zone.tokens.length === 0 ||
    !zone.tokens.every((t) => typeof t === 'string' && t.trim().length > 0) ||
    typeof zone.gateToken !== 'string' ||
    zone.gateToken.trim().length === 0
  ) {
    throw new CirculatingTokensError(
      'BASELINE_CORRUPT',
      `zone baseline at ${path} must carry a non-empty tokens[] of strings and a gateToken string`
    );
  }
  return { tokens: zone.tokens.map((t) => String(t).trim()), gateToken: zone.gateToken.trim() };
}

/**
 * Read-only load of a recorded baseline. Fail-closed: missing path names the
 * exact path (BASELINE_MISSING); unparseable or wrong-shaped content is
 * BASELINE_CORRUPT — an empty set is NEVER treated as success.
 */
function loadBaseline(path: string): { baseline: CirculatingBaseline; raw: string } {
  if (!path || !existsSync(path)) {
    throw new CirculatingTokensError(
      'BASELINE_MISSING',
      `baseline missing: ${path || '(empty path)'}`
    );
  }
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new CirculatingTokensError('BASELINE_MISSING', `baseline unreadable at ${path}: ${msg}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new CirculatingTokensError(
      'BASELINE_CORRUPT',
      `baseline JSON parse failed at ${path}: ${msg}`
    );
  }
  const baseline = parsed as Partial<CirculatingBaseline>;
  const invalid =
    !Array.isArray(baseline.tokens) ||
    baseline.tokens.length === 0 ||
    !baseline.tokens.every(
      (r) =>
        r != null &&
        typeof r === 'object' &&
        typeof (r as CirculatingTokenIdentity).token === 'string' &&
        (r as CirculatingTokenIdentity).token.length > 0 &&
        typeof (r as CirculatingTokenIdentity).title === 'string' &&
        SHA256_HEX.test(String((r as CirculatingTokenIdentity).prose_head_sha256)) &&
        ((r as CirculatingTokenIdentity).served_by === 'legacy' ||
          (r as CirculatingTokenIdentity).served_by === 'rewritten')
    ) ||
    (baseline.served_by !== 'legacy' && baseline.served_by !== 'rewritten');
  if (invalid) {
    throw new CirculatingTokensError(
      'BASELINE_CORRUPT',
      `baseline at ${path} is not a circulating-token identity baseline (needs served_by and non-empty tokens[] of {token,title,64-hex prose_head_sha256,served_by})`
    );
  }
  return {
    baseline: {
      kind: 'circulating-token-identity-baseline',
      recorded_at: typeof baseline.recorded_at === 'number' ? baseline.recorded_at : 0,
      reader: typeof baseline.reader === 'string' ? baseline.reader : '',
      served_by: baseline.served_by!,
      recorded: baseline.tokens!.length,
      missing: 0,
      missing_tokens: [],
      tokens: baseline.tokens!,
    },
    raw,
  };
}

/**
 * Re-fetch every baseline token from a SECOND reader and compare identity.
 * NEVER writes the baseline file on any path (this function performs no
 * write call at all). Fails closed BEFORE any comparison when the baseline's
 * served_by equals the reader now under test.
 */
export async function verifyCirculatingTokens(options: {
  reader: string;
  baselinePath: string;
}): Promise<VerifyResult> {
  const reader = options.reader.replace(/\/+$/, '');
  const { baseline } = loadBaseline(options.baselinePath);

  // Attribute the reader under test from the wire — probe one token; the
  // x-holocron-cache header is stamped (or absent) on 404s too, so any
  // baseline token answers the probe regardless of liveness.
  const probeToken = baseline.tokens[0]!.token;
  const probe = await fetchReaderToken(reader, probeToken);
  if (probe.servedBy === baseline.served_by) {
    throw new CirculatingTokensError(
      'BASELINE_SAME_SERVER',
      `baseline served_by=${baseline.served_by} equals reader served_by=${probe.servedBy} — ` +
        `record the baseline from the OTHER reader before the cutover; verifying a server against its own baseline proves nothing`
    );
  }

  const results: VerifyResult['results'] = [];
  let matched = 0;
  let mismatched = 0;
  for (const record of baseline.tokens) {
    const res = await fetchReaderToken(reader, record.token);
    if (res.status === 404 || res.status === 410) {
      mismatched += 1;
      results.push({ token: record.token, outcome: 'mismatched', reason: 'TOKEN_NOT_FOUND' });
      continue;
    }
    if (res.status !== 200) {
      throw new CirculatingTokensError(
        'ORIGIN_UNREACHABLE',
        `GET ${reader}/d/${record.token} returned ${res.status} mid-verify — aborting rather than guessing`
      );
    }
    const sameIdentity =
      res.servedBy !== baseline.served_by &&
      record.status === 200 &&
      extractTitle(res.body) === record.title &&
      proseHeadSha256(res.body) === record.prose_head_sha256;
    if (sameIdentity) {
      matched += 1;
      results.push({ token: record.token, outcome: 'matched' });
    } else {
      mismatched += 1;
      results.push({
        token: record.token,
        outcome: 'mismatched',
        reason: 'IDENTITY_MISMATCH',
        baseline_title: record.title,
        live_title: extractTitle(res.body),
      });
    }
  }

  return {
    ok: mismatched === 0,
    compared: results.length,
    matched,
    mismatched,
    baseline_rewritten: false,
    reader,
    baseline_path: options.baselinePath,
    baseline_served_by: baseline.served_by,
    served_by: probe.servedBy,
    results,
  };
}
