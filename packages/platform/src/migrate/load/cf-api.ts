/**
 * The Cloudflare side of the load run: one client for the account, so every
 * later LOAD task writes and reads the rehearsal archive through the same seams.
 *
 * Two transports, chosen per resource because each is the only one Cloudflare
 * offers:
 *
 * - **D1** goes through the REST `query` endpoint with `{ sql, params }`
 *   statements. DOOR-013 measured why: a literal statement caps at 100 KB while
 *   one bound parameter carries 8,388,608 bytes, and a `batch` is one
 *   transaction, so a chunk commits whole or not at all. Nothing here builds a
 *   value into SQL text; every value travels in `params`.
 * - **Vectorize and R2** go through the pinned wrangler CLI, which is the only
 *   surface that can create or delete vectors and objects here (`wrangler
 *   vectorize info`, `list-vectors`, `delete-vectors`; `wrangler r2 object
 *   put`, `get`, `delete`).
 *
 * Credentials: `CLOUDFLARE_API_TOKEN` when it is set, else the token wrangler
 * already stores for this machine (the CLI's own browser login). The token is
 * held in memory and never printed — not in an error message, not in a log line,
 * not in a header dump. A missing credential and a refused one both fail closed
 * with the name `CF_API_AUTH`. A stored login that is renewed has its rotated
 * token written back to the file it came from: Cloudflare rotates on use, so a
 * refresh that stayed in memory would leave the machine holding a spent token.
 *
 * The archive package is read as DATA (`packages/archive/wrangler.jsonc` parsed
 * as JSONC), never imported: this zone may not import that package's source.
 *
 * Rates: HTTP 429 and 5xx are retried with a doubling backoff; the final failure
 * names the status, the attempt count and the endpoint, never the request body.
 * The wrangler CLI path carries the same policy (`runWranglerWithRetry`): a
 * transient failure — a 429, a 5xx, or a message naming a dropped connection —
 * is retried on the same doubling backoff, while a real refusal still fails on
 * the first attempt with the sentence it printed before this policy existed.
 */
import { spawn } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sleep } from '../proc.ts';

/** This file → load → migrate → src → platform → repo root. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
const ARCHIVE_DIR = join(REPO_ROOT, 'packages', 'archive');
export const ARCHIVE_CONFIG_PATH = join(ARCHIVE_DIR, 'wrangler.jsonc');
/** The pinned wrangler the workspace installs. */
const WRANGLER_BIN = join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');

/** The API root every REST call is built from. */
const API_BASE = 'https://api.cloudflare.com/client/v4';
/** Wrangler's own OAuth client id: the refresh a stored login needs. */
const WRANGLER_OAUTH_CLIENT_ID = '54d11594-84e4-41aa-b438-e81b8fa78ee7';
const WRANGLER_OAUTH_TOKEN_URL = 'https://dash.cloudflare.com/oauth2/token';

/**
 * How many times one request is attempted before its failure is final.
 *
 * Both transports share it: the REST `request` loop and the wrangler CLI path
 * (`runWranglerWithRetry`), so a transient failure costs the same number of
 * attempts whichever transport carried it.
 *
 * Six, not four: Cloudflare's Vectorize list endpoint answers `504 Gateway
 * Timeout` in bursts, and one `list-vectors` call already takes 2-8 s. Four
 * attempts on the old 250 ms base gave 1.75 s of total tolerance, which a burst
 * outlasts; six attempts on a 2 s base give about 62 s.
 */
export const CF_API_MAX_ATTEMPTS = 6;
/**
 * The first retry waits this long; each later one doubles it.
 *
 * 2 s, not 250 ms: a retry has to outlast the call it replaces, and a measured
 * `list-vectors` page takes 2-8 s. A 250 ms retry re-hits the same overloaded
 * origin and spends an attempt for nothing.
 */
const BACKOFF_BASE_MS = 2_000;
/**
 * Each wait is spread by this fraction, so parallel flows do not retry in
 * lockstep against an edge that is already struggling.
 */
const RETRY_JITTER = 0.25;
/** One REST call may take this long before it is a failure. */
const REQUEST_TIMEOUT_MS = 120_000;
/** One wrangler call (a vector page, an object move) may take this long. */
const WRANGLER_TIMEOUT_MS = 240_000;
/** Vectorize deletes at most this many ids per call. */
const VECTOR_DELETE_BATCH = 100;
/** Vectorize lists at most this many ids per page. */
const VECTOR_LIST_PAGE = 1000;
/**
 * A listing that has not reached its last page in this many pages is refused.
 *
 * A cursor that is not honoured re-lists the same page forever, appending 1,000
 * ids per iteration; the bound turns that into one named failure. `destination.ts`
 * guards its own paging loops with the same number.
 */
export const VECTOR_LIST_MAX_PAGES = 10_000;

/** The name every failure carries, so a caller never parses prose. */
export type CfApiErrorCode = 'CF_API_AUTH' | 'CF_API_REQUEST' | 'CF_API_SQL' | 'CF_API_UNAVAILABLE';

/** One failure with a machine-readable kind. The message never holds a secret. */
export class CfApiError extends Error {
  constructor(
    message: string,
    readonly code: CfApiErrorCode
  ) {
    super(message);
    this.name = 'CfApiError';
  }
}

/** One statement and its bound values. A value never reaches the SQL text. */
export type D1Statement = {
  sql: string;
  params?: readonly unknown[];
};

/** One row D1 returned. */
export type D1Row = Record<string, unknown>;

/** A named environment of `packages/archive/wrangler.jsonc`, resolved. */
export type ArchiveTarget = {
  /** The environment's name, printed in a refusal or a success line. */
  label: string;
  accountId: string;
  databaseName: string;
  databaseId: string;
  indexName: string;
  bucketName: string;
};

/** What `readArchiveConfig()` gives back: the account and every environment. */
export type ArchiveConfig = {
  accountId: string;
  environments: Record<string, ArchiveTarget>;
};

type JsonObject = Record<string, unknown>;

/**
 * `wrangler.jsonc` is JSONC. The archive package keeps its comments on their own
 * lines and never uses block comments, so dropping `//`-prefixed lines and
 * trailing commas is enough — the `https://` inside a var value survives.
 */
export function parseJsonc(text: string): JsonObject {
  const stripped = text
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  const parsed: unknown = JSON.parse(stripped);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new CfApiError('packages/archive/wrangler.jsonc is not a JSON object', 'CF_API_REQUEST');
  }
  return parsed as JsonObject;
}

function asObject(value: unknown): JsonObject | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value as JsonObject;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** The first entry of a binding array, as an object. */
function firstBinding(value: unknown): JsonObject | undefined {
  if (!Array.isArray(value)) return undefined;
  return asObject(value[0]);
}

/**
 * Reads `packages/archive/wrangler.jsonc` as data and resolves every environment
 * that names a D1, an R2 bucket and a Vectorize index — the shape a load target
 * needs. An environment missing one is not a load target and is left out.
 */
export function readArchiveConfig(path: string = ARCHIVE_CONFIG_PATH): ArchiveConfig {
  const config = parseJsonc(readFileSync(path, 'utf8'));
  const accountId = asString(config.account_id);
  if (accountId === undefined) {
    throw new CfApiError(`${path} names no account_id`, 'CF_API_REQUEST');
  }

  const environments: Record<string, ArchiveTarget> = {};
  const envs = asObject(config.env) ?? {};
  for (const [label, raw] of Object.entries(envs)) {
    const block = asObject(raw);
    if (block === undefined) continue;
    const database = firstBinding(block.d1_databases);
    const bucket = firstBinding(block.r2_buckets);
    const index = firstBinding(block.vectorize);
    const databaseName = asString(database?.database_name);
    const databaseId = asString(database?.database_id);
    const bucketName = asString(bucket?.bucket_name);
    const indexName = asString(index?.index_name);
    if (
      databaseName === undefined ||
      databaseId === undefined ||
      bucketName === undefined ||
      indexName === undefined
    ) {
      continue;
    }
    environments[label] = {
      label,
      accountId,
      databaseName,
      databaseId,
      indexName,
      bucketName,
    };
  }

  return { accountId, environments };
}

/**
 * One named environment, resolved. A name the config does not carry fails closed
 * with the environments it does carry, so a typo is never a silent no-op.
 */
export function archiveTarget(environment: string, config = readArchiveConfig()): ArchiveTarget {
  const target = config.environments[environment];
  if (target === undefined) {
    const known = Object.keys(config.environments).sort();
    throw new CfApiError(
      `${ARCHIVE_CONFIG_PATH} names no load target for '${environment}' (known: ${
        known.length === 0 ? 'none' : known.join(', ')
      })`,
      'CF_API_REQUEST'
    );
  }
  return target;
}

// ── the credential ─────────────────────────────────────────────────────────

/** Where wrangler keeps its stored login, in the order the CLI looks. */
function wranglerConfigPaths(): string[] {
  const paths: string[] = [];
  const explicit = process.env.WRANGLER_HOME;
  if (explicit !== undefined && explicit !== '') {
    paths.push(join(explicit, 'config', 'default.toml'));
  }
  const xdg = process.env.XDG_CONFIG_HOME;
  if (xdg !== undefined && xdg !== '') {
    paths.push(join(xdg, '.wrangler', 'config', 'default.toml'));
  }
  paths.push(join(homedir(), '.wrangler', 'config', 'default.toml'));
  // macOS: wrangler writes its OAuth config under Preferences.
  paths.push(join(homedir(), 'Library', 'Preferences', '.wrangler', 'config', 'default.toml'));
  return paths;
}

/**
 * One stored login, and the file it was read from.
 *
 * `path` is carried so a refresh can write the rotated token back to the same
 * file it read: Cloudflare rotates a refresh token on use, so a refresh that
 * stays in memory leaves the file holding a spent token and the next command is
 * refused with `CF_API_AUTH`.
 */
export type StoredToken = {
  token: string;
  refreshToken?: string;
  expiresAt?: number;
  path?: string;
};

function readTomlString(text: string, key: string): string | undefined {
  const match = new RegExp(`^${key}\\s*=\\s*"([^"]*)"\\s*$`, 'm').exec(text);
  const value = match?.[1];
  return value === undefined || value === '' ? undefined : value;
}

/**
 * The token wrangler already stores for this machine, or null.
 *
 * Exported so a test can read the same file the client reads, the way
 * `listVectorsArgs` and `collectVectorIds` are exported for their own proofs.
 */
export function storedWranglerToken(): StoredToken | null {
  for (const path of wranglerConfigPaths()) {
    if (!existsSync(path)) continue;
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      continue;
    }
    const token = readTomlString(text, 'oauth_token');
    if (token === undefined) continue;
    const refreshToken = readTomlString(text, 'refresh_token');
    const expires = readTomlString(text, 'expiration_time');
    const expiresAt = expires === undefined ? undefined : Date.parse(expires);
    return {
      token,
      ...(refreshToken === undefined ? {} : { refreshToken }),
      ...(expiresAt === undefined || Number.isNaN(expiresAt) ? {} : { expiresAt }),
      path,
    };
  }
  return null;
}

/**
 * Rewrites one `key = "value"` line in place, leaving every other byte of the
 * file alone — the key's own order, its spacing and every other line survive.
 */
function replaceTomlString(text: string, key: string, value: string): string {
  const pattern = new RegExp(`^(${key}\\s*=\\s*)"[^"]*"([ \\t]*)$`, 'm');
  return text.replace(
    pattern,
    (_match, prefix: string, suffix: string) => `${prefix}"${value}"${suffix}`
  );
}

/**
 * Writes a rotated login back to the file it was read from.
 *
 * Cloudflare rotates a refresh token on use, so a refresh that stays in memory
 * leaves the file holding a spent token and the next command is refused with
 * `CF_API_AUTH`. The write is a compare-and-swap: the file is re-read
 * immediately before the rename and written only while its `refresh_token` is
 * still the one this process consumed, so a concurrent writer (wrangler itself)
 * is never clobbered. Only the three rotated values change; every other line is
 * preserved byte for byte.
 *
 * A failure here never fails the command: the caller already holds a usable
 * bearer in memory, so a lost race or an unwritable file still lets the run
 * proceed.
 *
 * Exported so the compare-and-swap is pinned against real files, the same way
 * `listVectorsArgs` and `collectVectorIds` are.
 *
 * @param path the file the token was read from.
 * @param consumedRefreshToken the refresh token this process spent.
 * @param next the rotated login to write.
 */
export function persistRotatedToken(
  path: string,
  consumedRefreshToken: string,
  next: StoredToken
): void {
  if (next.refreshToken === undefined) return;
  // Same directory, so the rename is atomic on one filesystem.
  const temporary = join(dirname(path), `.${basename(path)}.${process.pid}.${Date.now()}.tmp`);
  try {
    const current = readFileSync(path, 'utf8');
    // Compare-and-swap: another writer already refreshed this file. Leave it be.
    if (readTomlString(current, 'refresh_token') !== consumedRefreshToken) return;
    let text = replaceTomlString(current, 'oauth_token', next.token);
    text = replaceTomlString(text, 'refresh_token', next.refreshToken);
    if (next.expiresAt !== undefined) {
      // The shape wrangler writes: ISO-8601 UTC, milliseconds, trailing `Z`.
      text = replaceTomlString(text, 'expiration_time', new Date(next.expiresAt).toISOString());
    }
    writeFileSync(temporary, text, { mode: 0o600 });
    chmodSync(temporary, 0o600);
    renameSync(temporary, path);
  } catch {
    // The in-memory token is still good; a failed write must not fail the run.
    try {
      unlinkSync(temporary);
    } catch {
      // Nothing was written, so there is nothing to clean up.
    }
  }
}

/**
 * Renews a stored login and writes the rotated token back to the file it came
 * from, so the next command finds a live refresh token instead of a spent one.
 * Returns null when the refresh itself is refused.
 *
 * Exported so the write-back is proven against the real token endpoint, the way
 * `collectVectorIds` is exported for its own proof.
 */
export async function refreshStoredToken(stored: StoredToken): Promise<StoredToken | null> {
  if (stored.refreshToken === undefined) return null;
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: stored.refreshToken,
    client_id: WRANGLER_OAUTH_CLIENT_ID,
  });
  try {
    const response = await fetch(WRANGLER_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      access_token?: unknown;
      refresh_token?: unknown;
      expires_in?: unknown;
    };
    const token = asString(payload.access_token);
    if (token === undefined) return null;
    const refreshToken = asString(payload.refresh_token) ?? stored.refreshToken;
    const expiresIn = typeof payload.expires_in === 'number' ? payload.expires_in : undefined;
    const next: StoredToken = {
      token,
      refreshToken,
      ...(expiresIn === undefined ? {} : { expiresAt: Date.now() + expiresIn * 1000 }),
      ...(stored.path === undefined ? {} : { path: stored.path }),
    };
    // Cloudflare rotated the refresh token; the file must hold the new one or
    // the next command is refused. A failed write still returns the token.
    if (stored.path !== undefined) persistRotatedToken(stored.path, stored.refreshToken, next);
    return next;
  } catch {
    return null;
  }
}

/** A token about to expire (or already past it) is renewed before it is used. */
function isExpiring(stored: StoredToken): boolean {
  if (stored.expiresAt === undefined) return false;
  return stored.expiresAt - Date.now() < 60_000;
}

/** The one credential a client uses, and whether it may be renewed. */
type Credential = { token: string; renew: (() => Promise<string | null>) | null };

async function resolveCredential(explicit?: string): Promise<Credential> {
  if (explicit !== undefined) return { token: explicit, renew: null };

  const fromEnv = process.env.CLOUDFLARE_API_TOKEN;
  if (fromEnv !== undefined && fromEnv !== '') return { token: fromEnv, renew: null };

  let stored = storedWranglerToken();
  if (stored === null) {
    throw new CfApiError(
      'CF_API_AUTH: no Cloudflare credential. Set CLOUDFLARE_API_TOKEN, or run `wrangler whoami` to log this machine in.',
      'CF_API_AUTH'
    );
  }
  if (isExpiring(stored)) {
    const renewed = await refreshStoredToken(stored);
    if (renewed !== null) stored = renewed;
  }
  // `stored` is refreshed after this point only through `renew`, which returns
  // the new bearer to the caller and writes the rotated token back to its file.
  const login = stored;
  return {
    token: login.token,
    renew: async () => {
      const renewed = await refreshStoredToken(login);
      return renewed === null ? null : renewed.token;
    },
  };
}

// ── one HTTP call, with the retry policy ───────────────────────────────────

type Envelope = {
  success?: boolean;
  errors?: { code?: number; message?: string }[];
  messages?: unknown;
  result?: unknown;
};

/** True for the statuses a later attempt can still fix. */
function retryable(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * How long attempt `attempt` waits before it is tried again.
 *
 * `baseMs * 2 ** (attempt - 1)`, spread by `jitter` so concurrent callers do
 * not retry in lockstep. `jitter: 0` returns the bare doubling, which is what a
 * test asserts against.
 */
export function retryDelayMs(
  attempt: number,
  baseMs: number,
  jitter: number = RETRY_JITTER,
  random: () => number = Math.random
): number {
  const base = baseMs * 2 ** (attempt - 1);
  if (jitter <= 0) return base;
  const spread = base * jitter;
  return Math.round(base - spread + random() * 2 * spread);
}

/** The one message a failed envelope carries, cleaned of control characters. */
function envelopeMessage(envelope: Envelope, status: number): string {
  const messages = (envelope.errors ?? [])
    .map((error) => String(error.message ?? '').trim())
    .filter((message) => message !== '');
  return messages.length > 0 ? messages.join('; ') : `Cloudflare answered ${status}`;
}

// ── the client ─────────────────────────────────────────────────────────────

export type CfApi = {
  accountId: string;
  /** One batch, one transaction, every value bound. */
  batch(databaseId: string, statements: readonly D1Statement[]): Promise<void>;
  /** One statement, returning its rows. */
  rows<T extends D1Row = D1Row>(
    databaseId: string,
    sql: string,
    params?: readonly unknown[]
  ): Promise<T[]>;
  /** `wrangler vectorize info` — dimensions and the live vector count. */
  vectorizeInfo(indexName: string): Promise<{ dimensions: number; vectorCount: number }>;
  /** Every vector id, paging `list-vectors` to the end. */
  listVectorIds(indexName: string): Promise<string[]>;
  /** Deletes ids in `delete-vectors` batches. */
  deleteVectors(indexName: string, ids: readonly string[]): Promise<void>;
  /** `wrangler r2 object put --remote`. */
  r2Put(bucket: string, key: string, file: string): Promise<void>;
  /** `wrangler r2 object get --remote` — the object's bytes. */
  r2Get(bucket: string, key: string, file: string): Promise<Buffer>;
  /** `wrangler r2 object delete --remote`. */
  r2Delete(bucket: string, key: string): Promise<void>;
};

/** One finished wrangler call: its exit, its stdout and its stderr. */
export type WranglerResult = { code: number; stdout: string; stderr: string };

/** One attempt: argv in, one finished call out. Injected so a test can drive it. */
export type WranglerRunner = (args: readonly string[]) => Promise<WranglerResult>;

/** Runs the pinned wrangler from `packages/archive`, argv only, stdin closed. */
function runWrangler(
  args: readonly string[],
  timeoutMs = WRANGLER_TIMEOUT_MS
): Promise<WranglerResult> {
  return new Promise((finish) => {
    const child = spawn(WRANGLER_BIN, [...args], {
      cwd: ARCHIVE_DIR,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const done = (result: WranglerResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      finish(result);
    };
    const timer = setTimeout(() => {
      stderr += `\n[wrangler] ${args.join(' ')} did not finish in ${timeoutMs}ms`;
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      done({ code: -1, stdout, stderr });
    }, timeoutMs);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      done({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      done({ code: code ?? -1, stdout, stderr });
    });
  });
}

/** The one sentence a refused wrangler call reports: its own words, last lines. */
function wranglerFailure(args: readonly string[], result: WranglerResult): string {
  const detail = `${result.stdout}\n${result.stderr}`
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('🪵'))
    .slice(-6)
    .join(' | ');
  return `wrangler ${args.join(' ')} exited ${String(result.code)}: ${detail}`;
}

/** True when wrangler's own words are an authorization refusal. */
function isAuthorizationFailure(text: string): boolean {
  return /authentication error|unauthorized|not logged in|invalid access token|\b401\b|\b403\b/i.test(
    text
  );
}

/**
 * True when wrangler's own words name a failure a later attempt can still fix.
 *
 * Cloudflare's Vectorize list endpoint answers `504 Gateway Timeout`
 * intermittently — measured three times in one day, each with a different Ray
 * ID — and the REST transport already retries that status. The CLI transport
 * printed it as a refusal and failed the whole flow, so the same statuses and
 * the same dropped-connection wording are recognised here.
 *
 * Only a failed call is ever asked: `runWranglerWithRetry` consults this after
 * `code !== 0`, so a number in a successful listing is never read as a status.
 *
 * @param output the call's stdout and stderr, together.
 */
export function isTransientWranglerFailure(output: string): boolean {
  // 429 and every 5xx, including the 500/502/503/504 a gateway answers with.
  if (/\b(?:429|5\d\d)\b/.test(output)) return true;
  return /Gateway Timeout|ECONNRESET|ETIMEDOUT|fetch failed|socket hang up/i.test(output);
}

/** How one retried wrangler call is driven. Every field has a production default. */
export type WranglerRetryOptions = {
  /** Attempts before the failure is final (default: `CF_API_MAX_ATTEMPTS`). */
  attempts?: number;
  /** The first retry waits this long; each later one doubles it. */
  backoffMs?: number;
  /** The fraction each wait is spread by (default: `RETRY_JITTER`). `0` is exact. */
  jitter?: number;
  /** The source of that spread, injected so a test is deterministic. */
  random?: () => number;
  /** The wait itself, injected so a test does not sleep. */
  wait?: (ms: number) => Promise<void>;
};

/**
 * One wrangler call, retried while its failure is transient.
 *
 * The policy is the REST transport's, applied to the CLI: a transient failure
 * waits `backoffMs * 2 ** (attempt - 1)`, spread by `jitter`, and is attempted
 * again, up to `attempts`; each attempt carries its own `WRANGLER_TIMEOUT_MS`,
 * so the whole call is bounded by `attempts × WRANGLER_TIMEOUT_MS` exactly as
 * one REST call is bounded by `attempts × REQUEST_TIMEOUT_MS`.
 *
 * A failure that is not transient — a real refusal, a bad argument, a 4xx other
 * than 429 — is final on the first attempt, and its sentence is the one this
 * module printed before the policy existed. An authorization refusal is never
 * retried: a spent credential does not become live by waiting.
 *
 * @param args the argv, named in every failure.
 * @param run one attempt. The client passes its own spawn; a test passes a
 *        result it controls.
 * @returns the successful attempt's stdout.
 */
export async function runWranglerWithRetry(
  args: readonly string[],
  run: WranglerRunner,
  options: WranglerRetryOptions = {}
): Promise<string> {
  const attempts = options.attempts ?? CF_API_MAX_ATTEMPTS;
  const backoffMs = options.backoffMs ?? BACKOFF_BASE_MS;
  const jitter = options.jitter ?? RETRY_JITTER;
  const random = options.random ?? Math.random;
  const wait = options.wait ?? sleep;

  let result: WranglerResult = { code: -1, stdout: '', stderr: '' };
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    result = await run(args);
    if (result.code === 0) return result.stdout;

    const output = `${result.stdout}${result.stderr}`;
    if (isAuthorizationFailure(output)) {
      throw new CfApiError(
        `CF_API_AUTH: Cloudflare refused the credential for ${args.slice(0, 2).join(' ')}`,
        'CF_API_AUTH'
      );
    }
    if (!isTransientWranglerFailure(output) || attempt === attempts) break;
    await wait(retryDelayMs(attempt, backoffMs, jitter, random));
  }

  // The last attempt's own words, named with the command — the shape a caller
  // already reads, whether the failure was final on the first attempt or on the
  // last one the budget allowed.
  throw new CfApiError(`CF_API_REQUEST: ${wranglerFailure(args, result)}`, 'CF_API_REQUEST');
}

// ── one vector page, and the loop that walks them ──────────────────────────

/** One `list-vectors` page, as wrangler prints it. */
export type VectorListPage = {
  vectors?: { id?: unknown }[];
  isTruncated?: unknown;
  nextCursor?: unknown;
};

/**
 * The argv one `list-vectors` page is read with.
 *
 * The cursor is passed as `--cursor=<value>`, never as a separate token: a
 * Vectorize cursor can begin with `-`, and yargs then reads it as a flag and
 * prints its usage banner instead of listing (measured on wrangler 4.127.1).
 * `destination.ts` documents the same measurement for its own listing.
 */
export function listVectorsArgs(indexName: string, cursor?: string): string[] {
  const args = [
    'vectorize',
    'list-vectors',
    indexName,
    '--count',
    String(VECTOR_LIST_PAGE),
    '--json',
  ];
  if (cursor !== undefined) args.push(`--cursor=${cursor}`);
  return args;
}

/**
 * Every vector id in the index, paging `list-vectors` to the end.
 *
 * `list-vectors` answers at most 1,000 ids per call and says whether it
 * truncated and with which cursor, so a loop that stopped after one page would
 * report a five-figure index as 1,000. The loop is bounded by
 * `VECTOR_LIST_MAX_PAGES`: a cursor that is never honoured fails by name instead
 * of appending the same page forever.
 *
 * @param fetchPage one wrangler call, argv in, stdout out. The client passes its
 *        own `wrangler`; a test passes a page it controls.
 */
export async function collectVectorIds(
  indexName: string,
  fetchPage: (args: readonly string[]) => Promise<string>
): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < VECTOR_LIST_MAX_PAGES; page += 1) {
    const stdout = await fetchPage(listVectorsArgs(indexName, cursor));
    const answer = JSON.parse(stdout) as VectorListPage;
    for (const vector of answer.vectors ?? []) {
      const id = asString(vector.id);
      if (id !== undefined) ids.push(id);
    }
    const next = asString(answer.nextCursor);
    if (answer.isTruncated !== true || next === undefined) return ids;
    cursor = next;
  }
  throw new CfApiError(
    `CF_API_REQUEST: list-vectors ${indexName} did not reach its last page`,
    'CF_API_REQUEST'
  );
}

/**
 * Creates a client for one account.
 *
 * @param options.accountId the account to act on (default: the one
 *        `wrangler.jsonc` pins).
 * @param options.token an explicit bearer, used by the wrong-token proof. An
 *        explicit bearer is never renewed.
 */
export function createCfApi(options: { accountId?: string; token?: string } = {}): CfApi {
  const accountId = options.accountId ?? readArchiveConfig().accountId;

  /** One request. Retries 429 and 5xx; renews a stored login once on a 401. */
  const request = async (path: string, init: RequestInit & { body: string }): Promise<Envelope> => {
    const credential = await resolveCredential(options.token);
    let renewed = false;

    for (let attempt = 1; attempt <= CF_API_MAX_ATTEMPTS; attempt += 1) {
      let response: Response;
      try {
        response = await fetch(`${API_BASE}${path}`, {
          ...init,
          headers: {
            authorization: `Bearer ${credential.token}`,
            'content-type': 'application/json',
          },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        if (attempt === CF_API_MAX_ATTEMPTS) {
          throw new CfApiError(
            `CF_API_UNAVAILABLE: POST ${path.split('?')[0]} failed on attempt ${attempt}/${CF_API_MAX_ATTEMPTS} (${detail})`,
            'CF_API_UNAVAILABLE'
          );
        }
        await sleep(retryDelayMs(attempt, BACKOFF_BASE_MS));
        continue;
      }

      const text = await response.text();
      let envelope: Envelope;
      try {
        envelope = JSON.parse(text) as Envelope;
      } catch {
        throw new CfApiError(
          `CF_API_UNAVAILABLE: POST ${path.split('?')[0]} answered ${response.status} with no JSON`,
          'CF_API_UNAVAILABLE'
        );
      }

      if (response.status === 401 || response.status === 403) {
        // A stored login can expire mid-run; renew it once, in memory.
        if (!renewed && credential.renew !== null) {
          renewed = true;
          const renewedToken = await credential.renew();
          if (renewedToken !== null) {
            credential.token = renewedToken;
            continue;
          }
        }
        throw new CfApiError(
          `CF_API_AUTH: Cloudflare refused the credential (${response.status} ${envelopeMessage(envelope, response.status)})`,
          'CF_API_AUTH'
        );
      }

      if (retryable(response.status) && attempt < CF_API_MAX_ATTEMPTS) {
        await sleep(retryDelayMs(attempt, BACKOFF_BASE_MS));
        continue;
      }

      if (response.status >= 400 || envelope.success === false) {
        const unavailable = retryable(response.status);
        const detail = envelopeMessage(envelope, response.status);
        throw new CfApiError(
          unavailable
            ? `CF_API_UNAVAILABLE: POST ${path.split('?')[0]} still ${response.status} after ${CF_API_MAX_ATTEMPTS} attempts (${detail})`
            : `CF_API_SQL: POST ${path.split('?')[0]} was refused (${response.status} ${detail})`,
          unavailable ? 'CF_API_UNAVAILABLE' : 'CF_API_SQL'
        );
      }

      return envelope;
    }

    // Unreachable: every iteration above returns or throws.
    throw new CfApiError(
      `CF_API_UNAVAILABLE: POST ${path.split('?')[0]} exhausted ${CF_API_MAX_ATTEMPTS} attempts`,
      'CF_API_UNAVAILABLE'
    );
  };

  /** One D1 statement envelope: every value is bound, none is interpolated. */
  const statement = (entry: D1Statement): JsonObject => ({
    sql: entry.sql,
    params: [...(entry.params ?? [])],
  });

  const batch: CfApi['batch'] = async (databaseId, statements) => {
    if (statements.length === 0) return;
    const envelope = await request(`/accounts/${accountId}/d1/database/${databaseId}/query`, {
      method: 'POST',
      body: JSON.stringify({ batch: statements.map(statement) }),
    });
    const results = Array.isArray(envelope.result) ? envelope.result : [];
    for (const entry of results) {
      const result = asObject(entry);
      if (result?.success === false) {
        throw new CfApiError(
          `CF_API_SQL: a statement in the batch failed: ${envelopeMessage(result as Envelope, 200)}`,
          'CF_API_SQL'
        );
      }
    }
  };

  const rows: CfApi['rows'] = async <T extends D1Row>(
    databaseId: string,
    sql: string,
    params: readonly unknown[] = []
  ): Promise<T[]> => {
    const envelope = await request(`/accounts/${accountId}/d1/database/${databaseId}/query`, {
      method: 'POST',
      body: JSON.stringify({ sql, params: [...params] }),
    });
    const results = Array.isArray(envelope.result) ? envelope.result : [];
    const first = asObject(results[0]);
    if (first === undefined) {
      throw new CfApiError(`CF_API_SQL: D1 answered no result for this statement`, 'CF_API_SQL');
    }
    if (first.success === false) {
      throw new CfApiError(`CF_API_SQL: ${envelopeMessage(first as Envelope, 200)}`, 'CF_API_SQL');
    }
    const answer = first.results;
    if (!Array.isArray(answer)) {
      throw new CfApiError('CF_API_SQL: D1 answered no rows array', 'CF_API_SQL');
    }
    return answer as T[];
  };

  /** One wrangler call that must succeed; its refusal is named, never swallowed. */
  const wrangler = (args: readonly string[]): Promise<string> =>
    runWranglerWithRetry(args, (argv) => runWrangler(argv));

  const vectorizeInfo: CfApi['vectorizeInfo'] = async (indexName) => {
    const stdout = await wrangler(['vectorize', 'info', indexName, '--json']);
    const parsed = JSON.parse(stdout) as { dimensions?: unknown; vectorCount?: unknown };
    const dimensions = Number(parsed.dimensions);
    const vectorCount = Number(parsed.vectorCount);
    if (!Number.isFinite(dimensions) || !Number.isFinite(vectorCount)) {
      throw new CfApiError(
        `CF_API_REQUEST: wrangler vectorize info ${indexName} printed no dimensions/vectorCount`,
        'CF_API_REQUEST'
      );
    }
    return { dimensions, vectorCount };
  };

  const listVectorIds: CfApi['listVectorIds'] = (indexName) =>
    collectVectorIds(indexName, wrangler);

  const deleteVectors: CfApi['deleteVectors'] = async (indexName, ids) => {
    for (let index = 0; index < ids.length; index += VECTOR_DELETE_BATCH) {
      const chunk = ids.slice(index, index + VECTOR_DELETE_BATCH);
      if (chunk.length === 0) continue;
      await wrangler(['vectorize', 'delete-vectors', indexName, '--ids', ...chunk]);
    }
  };

  const r2Put: CfApi['r2Put'] = async (bucket, key, file) => {
    await wrangler(['r2', 'object', 'put', `${bucket}/${key}`, '--file', file, '--remote', '-y']);
  };

  const r2Get: CfApi['r2Get'] = async (bucket, key, file) => {
    await wrangler(['r2', 'object', 'get', `${bucket}/${key}`, '--file', file, '--remote']);
    return readFileSync(file);
  };

  const r2Delete: CfApi['r2Delete'] = async (bucket, key) => {
    await wrangler(['r2', 'object', 'delete', `${bucket}/${key}`, '--remote', '-y']);
  };

  return {
    accountId,
    batch,
    rows,
    vectorizeInfo,
    listVectorIds,
    deleteVectors,
    r2Put,
    r2Get,
    r2Delete,
  };
}
