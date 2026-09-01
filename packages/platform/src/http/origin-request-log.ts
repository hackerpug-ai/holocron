/**
 * PLATFORM-REQLOG — calibration-gated origin-side request log channel.
 *
 * Records every public /article/:shareToken request AND every public
 * /article/:shareToken/assets/:fileObjectId request the origin actually
 * receives as one JSONL line (kind, timestamp, shareToken, outcome, process
 * id) in a run-scoped log file, mirroring the same line to stdout as an
 * owned-origin request record. The channel is env-gated and OFF by default:
 * without the gate variable the article/asset routes are untouched — no file,
 * no stdout records, same response bytes.
 *
 * Consumer contract (must keep satisfying, do not break):
 *   packages/web/scripts/verify-share-token-boundary.mjs — openAccountingChannel
 *   channel A: JSONL at VERIFY_ORIGIN_REQUEST_LOG (default
 *              packages/platform/.origin-request-log.jsonl); every line must
 *              mention the requested `/article/...` path so the verifier's
 *              countArticleLines() byte-mark windowing counts it;
 *   channel B: owned-origin stdout request records (same property).
 *   Both channels are CALIBRATED by the verifier with a known direct-to-origin
 *   request; a channel that cannot reproduce that request is invalid.
 *   Asset lines carry the verbatim request path (/article/<token>/assets/<id>,
 *   which contains `/article/`) and kind:"asset" — the verifier's windowing
 *   still sees them, and kind distinguishes asset from article records. Its
 *   zero-windows (never-minted / traversal / grammar-rejected tokens) contain
 *   no origin traffic at all, so they remain honestly zero.
 *
 * Gate (production stays unchanged unless explicitly enabled):
 *   HOLO_ORIGIN_REQUEST_LOG       unset/''/'0'/'false' → OFF; anything else → ON
 *   HOLO_ORIGIN_REQUEST_LOG_PATH  file target (highest precedence)
 *   VERIFY_ORIGIN_REQUEST_LOG     file target honored to interlock with the
 *                                 verifier's own channel-A override
 *   default target: packages/platform/.origin-request-log.jsonl
 */

import { appendFileSync, closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ORIGIN_REQUEST_LOG_GATE_ENV = 'HOLO_ORIGIN_REQUEST_LOG';
export const ORIGIN_REQUEST_LOG_PATH_ENV = 'HOLO_ORIGIN_REQUEST_LOG_PATH';
export const VERIFIER_REQUEST_LOG_PATH_ENV = 'VERIFY_ORIGIN_REQUEST_LOG';

/** Verbatim default of the verifier's channel-A target. */
export const DEFAULT_ORIGIN_REQUEST_LOG_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../.origin-request-log.jsonl'
);

export type OriginRequestLogGate = {
  enabled: boolean;
  path: string;
};

/** Pure gate/path resolution — no I/O, safe to unit-test. */
export function resolveOriginRequestLogGate(
  env: NodeJS.ProcessEnv = process.env
): OriginRequestLogGate {
  const rawGate = env[ORIGIN_REQUEST_LOG_GATE_ENV]?.trim() ?? '';
  const off = rawGate === '' || rawGate === '0' || rawGate.toLowerCase() === 'false';
  const rawPath =
    env[ORIGIN_REQUEST_LOG_PATH_ENV]?.trim() || env[VERIFIER_REQUEST_LOG_PATH_ENV]?.trim() || '';
  const path =
    rawPath !== ''
      ? isAbsolute(rawPath)
        ? rawPath
        : resolve(rawPath)
      : DEFAULT_ORIGIN_REQUEST_LOG_PATH;
  return { enabled: !off, path };
}

/** Which public route produced the record. */
export type OriginRequestKind = 'article' | 'asset';

/** Full channel record — one JSONL line, one stdout mirror line. */
export type OriginRequestRecord = {
  kind: OriginRequestKind;
  /** ISO-8601 UTC timestamp of the completed origin handling. */
  ts: string;
  /** Process id of the origin serving the request. */
  pid: number;
  method: string;
  /** Raw (non-decoded) request path — always contains `/article/`. */
  path: string;
  shareToken: string;
  /** Origin outcome: 200 (found) or 404 (not found). */
  outcome: number;
  /** kind:"asset" only: the addressed file object id. */
  fileObjectId?: string;
};

/** Article-route input; the channel assigns kind:"article". */
export type OriginArticleRequestRecord = Omit<OriginRequestRecord, 'kind' | 'fileObjectId'>;

/** Asset-route input; the channel assigns kind:"asset". */
export type OriginAssetRequestRecord = Omit<OriginRequestRecord, 'kind'> & {
  fileObjectId: string;
};

/** One JSONL line. JSON.stringify keeps the channel line-oriented for hostile tokens. */
export function formatOriginRequestRecord(record: OriginRequestRecord): string {
  return JSON.stringify(record);
}

let warned = false;
function warnOnce(message: string): void {
  if (warned) return;
  warned = true;
  console.error(`[origin-request-log] ${message}`);
}

/**
 * Run-scope the channel: a gated origin run starts with an empty log file.
 * Call once at origin boot; a no-op when the gate is OFF (never touches disk).
 * Channel failure is reported but never fatal — the verifier's calibration is
 * the authority on whether the channel is usable.
 */
export function initOriginRequestLog(
  env: NodeJS.ProcessEnv = process.env
): OriginRequestLogGate | null {
  const gate = resolveOriginRequestLogGate(env);
  if (!gate.enabled) return null;
  try {
    mkdirSync(dirname(gate.path), { recursive: true });
    const fd = openSync(gate.path, 'w'); // create-or-truncate: fresh run scope
    closeSync(fd);
    return gate;
  } catch (error) {
    warnOnce(
      `cannot run-scope log at ${gate.path}: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * Append one origin article-request record to the gated channel (file + stdout
 * mirror). Synchronous on purpose: the record is durable before the response
 * is returned, which is exactly the ordering the verifier's calibration and
 * byte-mark windows rely on. Best-effort: a broken channel must never change
 * the route's behavior (calibration will expose it honestly).
 */
function recordOriginRequest(record: OriginRequestRecord, env: NodeJS.ProcessEnv): void {
  const gate = resolveOriginRequestLogGate(env);
  if (!gate.enabled) return;
  const line = formatOriginRequestRecord(record);
  try {
    mkdirSync(dirname(gate.path), { recursive: true });
    appendFileSync(gate.path, `${line}\n`, { encoding: 'utf8' });
  } catch (error) {
    warnOnce(
      `record dropped for ${record.path}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  // Channel B mirror: stdout request record for owned-origin verifiers.
  console.log(line);
}

/** Record one GET /article/:shareToken (kind:"article"). */
export function recordOriginArticleRequest(
  record: OriginArticleRequestRecord,
  env: NodeJS.ProcessEnv = process.env
): void {
  recordOriginRequest({ ...record, kind: 'article' }, env);
}

/** Record one GET /article/:shareToken/assets/:fileObjectId (kind:"asset"). */
export function recordOriginAssetRequest(
  record: OriginAssetRequestRecord,
  env: NodeJS.ProcessEnv = process.env
): void {
  recordOriginRequest({ ...record, kind: 'asset' }, env);
}
