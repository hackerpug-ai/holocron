/**
 * MOVE-001 — `bin/holo migrate inventory`: before anything moves, what moves,
 * what stays behind on purpose and what is still unknown.
 *
 * What this lane proves, against real services only:
 *
 * - FLOW-MIGR01-inventory-before-move (AC-1). On the fixture world (a throwaway
 *   Postgres 18 cluster filled by the old system's own seed CLI, its three
 *   committed PNG blobs under `<run>/blobs`), the bytes of
 *   `e2e-figure-b-1200x800.png` are deleted and `bin/holo migrate inventory
 *   --source <fixture url> --blobs <run>/blobs` is run: the first line starts
 *   `source: postgres://` and holds no password, `What will move` reads
 *   `documents 200` and `file objects 3 — … bytes found for 2 of 3`, `What stays
 *   behind on purpose` names `queue_jobs` and `subscription_content` and reads
 *   chat history and citations with `the new archive has no table for them yet`,
 *   `What is still unknown` names figure-b's file object with `no bytes found`
 *   and `withdrawn share links`, the last line is `Nothing was changed.`, and the
 *   exit code is 0. The documents checksum and the blob listing are identical
 *   afterwards, apart from the one file the test deleted.
 * - Putting figure-b's bytes back makes the same command read `bytes found for
 *   3 of 3` and drop figure-b from `What is still unknown` (AC-1, second run).
 * - `--json` prints the six snake_case keys with plain integers (boundary
 *   contract of the task).
 * - MOVE-INVENTORY-OLD-SYSTEM (AC-2). Against the real old system over the
 *   operator's own `ssh holocron` — production Postgres read inside a read-only
 *   transaction, the Docker volume `holocron-blobs` read-only — the same command
 *   prints `source: ssh://holocron`, at least 1,825 documents, the 1,155 file
 *   objects with their exact byte total and every one of their bytes found, the
 *   queue bookkeeping with 79 GB or more naming `queue_jobs`, `0 attachments`
 *   and `withdrawn share links` as unknowns, and `Nothing was changed.`
 *
 * Gating (never a skip):
 *   - Without PLATFORM_IT=1 the file throws its named refusal at module load.
 *   - A fleet `embed` role that is down fails the fixture world with the seed's
 *     own refusal, because `seed:e2e --search-corpus` probes it before writing.
 *   - The old-system lane fails with the host's own words when `ssh holocron`
 *     cannot be reached.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/inventory.test.ts \
 *     -t "FLOW-MIGR01-inventory-before-move"
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/inventory.test.ts \
 *     -t "MOVE-INVENTORY-OLD-SYSTEM"
 */
import { execFile, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql } from '../../../src/db/client.ts';
import {
  E2E_DOCUMENT_COUNT,
  e2eDerivedShareToken,
  SHARE_LINKS_FIXTURE_DOCUMENTS,
} from '../../../src/db/seed-e2e.ts';
import { writeDocumentCorpus } from '../../../src/etl/corpus-write.ts';
import { PRODUCTION_REFUSAL } from '../../../src/migrate/destination.ts';
import { type LocalCluster, startCluster } from '../../../src/migrate/local-cluster.ts';
import { openSource } from '../../../src/migrate/source.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import {
  buildFixtureWorld,
  type FixtureWorld,
  requireSetupSuccess,
  SetupFailure,
} from './harness/fixture-world.ts';

requirePlatformIt('MOVE-001 FLOW-MIGR01-inventory-before-move + MOVE-INVENTORY-OLD-SYSTEM');

const execFileAsync = promisify(execFile);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The operator CLI, run exactly as the operator runs it: `bin/holo …`. */
const HOLO = join(REPO_ROOT, 'bin/holo');
/** The committed PNG whose bytes the seed wrote into the fixture blob directory. */
const FIGURE_B_SOURCE = join(
  REPO_ROOT,
  'packages/platform/src/db/fixtures/e2e-figure-b-1200x800.png'
);

/** A seed child process (200 documents + their embeddings) may take minutes. */
const FIXTURE_TIMEOUT_MS = 900_000;
/** One CLI call, one SSH read and 503.5 MB of hashing fit well inside this. */
const TEST_TIMEOUT_MS = 600_000;

/**
 * FIX-RH-04B — the outcome's evidence root and the candidate CLI entrypoint.
 *
 * Both are derived from this file, never from the working directory or an
 * inherited override, and the CLI is pinned in every child environment below so
 * an inherited `HOLO_CLI` cannot run a different checkout's CLI.
 */
const EVIDENCE_ROOT = join(REPO_ROOT, '.tmp', 'oc-move-known-worked', 'e2e-evidence');
const HOLO_TS = join(REPO_ROOT, 'packages/platform/src/cli/holo.ts');

/** The locked flow this lane is the playback of (gate steps 2 and 7). */
const FLOW_ID = 'FLOW-MIGR01-inventory-before-move';

/** The one place a flow's registered evidence path is computed. */
function evidenceArtifact(flow: string): string {
  return join(EVIDENCE_ROOT, `${flow}.json`);
}

/**
 * The only environment any `bin/holo` child gets.
 *
 * `HOLO_CLI` is assigned AFTER the inherited values are spread, so a stale
 * `HOLO_CLI` cannot run another checkout's CLI through this one's wrapper.
 * `HOLO_PRIMARY_ROOT` and `HOLO_REPO_ROOT` are removed so the wrapper cannot be
 * sent looking for a primary checkout, and the libpq target variables are
 * removed so a URL this lane passes is the target Postgres really opens.
 */
function candidateCliEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...overrides };
  delete env.HOLO_PRIMARY_ROOT;
  delete env.HOLO_REPO_ROOT;
  // Candidate-only replay: an inherited migration directory would run another
  // tree's schema under this checkout's CLI.
  delete env.HOLO_MIGRATIONS_DIR;
  // `bin/holo` runs `"${BUN_BIN:-bun}"`. An inherited interpreter override would
  // run a different launcher, so drop it and let the wrapper use this machine's Bun.
  delete env.BUN_BIN;
  for (const name of Object.keys(env)) {
    if (/^PG[A-Z]/.test(name)) delete env[name];
  }
  env.HOLO_CLI = HOLO_TS;
  registerCredentialValues({ ...env });
  return env;
}

const FIGURE_B = 'e2e-figure-b-1200x800.png';

// ─── FIX-RH-04B: the values no capture may print ────────────────────────────

/**
 * Every ordinary share token the default seed writes — the retokened and the
 * derived forms — taken from the seed's own definitions, never a copied list.
 */
const ORDINARY_TOKENS: readonly string[] = Array.from({ length: E2E_DOCUMENT_COUNT }, (_, index) =>
  e2eDerivedShareToken(index + 1)
);

/** The share-link fixture's tokens, also from the seed's own definition. */
const FIXTURE_TOKENS: readonly string[] = SHARE_LINKS_FIXTURE_DOCUMENTS.flatMap((document) =>
  document.token === null ? [] : [document.token]
);

/** A variable name that promises its value is a credential. */
const CREDENTIAL_NAME = /(?:SECRET|PASSWORD|PASSWD|_KEY|API_KEY|TOKEN|CREDENTIAL|AUTH)/i;

// Keep values in memory only. Never use a minimum length or entropy threshold.
const PROTECTED_VALUES = new Set<string>();

function registerProtectedValues(values: Iterable<string>): void {
  for (const value of values) if (value.length > 0) PROTECTED_VALUES.add(value);
}

function registerCredentialValues(env: NodeJS.ProcessEnv): void {
  for (const [name, value] of Object.entries(env)) {
    if (!value) continue;
    if (CREDENTIAL_NAME.test(name)) PROTECTED_VALUES.add(value);
    if (!/^[a-z][a-z\d+.-]*:\/\//i.test(value) || !URL.canParse(value)) continue;
    const url = new URL(value);
    // Record both wire and decoded forms. A diagnostic may print just the component.
    const protect = (component: string) => {
      registerProtectedValues([component]);
      try {
        registerProtectedValues([decodeURIComponent(component)]);
      } catch {
        // Malformed escapes still protect their literal bytes.
      }
    };
    protect(url.password);
    for (const field of [url.search.slice(1), url.hash.slice(1)].join('&').split('&')) {
      const [key, decoded] = new URLSearchParams(field).entries().next().value ?? [];
      if (!key || !decoded || !credentialField(key)) continue;
      protect(field.slice(field.indexOf('=') + 1));
      registerProtectedValues([decoded]);
    }
  }
}

function credentialField(key: string): boolean {
  return CREDENTIAL_NAME.test(key) || /^(?:apiKey|accessKey|bearer|signature|sig)$/i.test(key);
}

registerProtectedValues([...ORDINARY_TOKENS, ...FIXTURE_TOKENS]);
registerCredentialValues(process.env);

/** A URL that carries a password: the postgres://user@loopback display is allowed. */
const CREDENTIALED_URL = /[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i;

/** A URL parameter whose own name promises a credential. */
const CREDENTIAL_PARAMETER =
  /[?&#](?:access_token|refresh_token|id_token|share_token|api_key|apikey|client_secret|password|passwd|secret|token|sig|signature|authorization|bearer)=[^&\s#]+/i;

/** Authorization material, or a secret-named field that carries a value. */
const SECRET_MATERIAL: readonly RegExp[] = [
  /\bauthorization\s*[:=]\s*\S+/i,
  /\b(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/i,
  /"(?:password|passwd|secret|api_?key|access_?key|secret_?key|client_secret|share_token|access_token|refresh_token|id_token|token|bearer|credential)"\s*:\s*"[^"]*"/i,
  /\b(?:password|passwd|secret|api_?key|client_secret|share_token|access_token|refresh_token)\s*[=:]\s*\S+/i,
];

/** A fixed refusal: the stage and category only, never the captured text. */
class CaptureRefusal extends Error {}

function refuseCapture(stage: string, why: string): never {
  throw new CaptureRefusal(`${stage}: ${why}`);
}

type CountContext = 'human' | 'inventory-json' | 'published-json';

function movingRowObjects(document: unknown): Set<object> {
  if (!document || typeof document !== 'object' || !('will_move' in document)) return new Set();
  const entries: unknown = document.will_move;
  if (!Array.isArray(entries)) return new Set();
  const valid = new Set<object>();
  const labels = new Set<MovingLabel>();
  for (const row of entries) {
    const label = MOVING_LABELS.find((item) => item === row?.label);
    if (!label || labels.has(label) || !Number.isSafeInteger(row.rows) || row.rows < 0) {
      return new Set();
    }
    labels.add(label);
    valid.add(row);
  }
  return valid;
}

/** Mask only the scalar count itself. Labels, annotations and other fields stay visible. */
function withoutCounts(text: string, context: CountContext): string {
  if (context === 'human') {
    try {
      movingCounts(text);
    } catch {
      return text;
    }
    const lines = text.split('\n');
    const start = lines.findIndex((line) => line.trim() === 'What will move');
    const body = section(text, 'What will move');
    const length = body.split('\n').length;
    for (let i = start + 1; i <= start + length; i++) {
      const line = lines[i] ?? '';
      const label = MOVING_LABELS.find((item) => line.trimStart().startsWith(`${item} `));
      if (label) lines[i] = line.replace(new RegExp(`^([ \\t]*${label}[ \\t]+)[0-9,]+`), '$1#');
    }
    return lines.join('\n');
  }

  // Only mask a typed slot if we can account for every raw byte of the object.
  // In particular, parsing alone would silently drop duplicate JSON properties.
  try {
    const parsed = JSON.parse(text);
    const rows = movingRowObjects(context === 'published-json' ? parsed.document : parsed);
    const compact = text.replace(/"(?:[^"\\]|\\.)*"|\s+/g, (part) =>
      part.startsWith('"') ? part : ''
    );
    if (JSON.stringify(parsed) === compact) {
      return JSON.stringify(parsed, function (key, value) {
        return key === 'rows' && rows.has(this) ? null : value;
      });
    }
  } catch {
    // No verified count positions.
  }
  return text;
}

function unsafeCapture(text: string, context?: CountContext): boolean {
  if (PROTECTED_VALUES.size === 0) return true;
  let unlabelled: string | undefined;
  for (const value of PROTECTED_VALUES) {
    if (!text.includes(value)) continue;
    if (!/^\d+$/.test(value)) return true;
    unlabelled ??= context ? withoutCounts(text, context) : text;
    if (new RegExp(`(?<!\\d)${value}(?!\\d)`).test(unlabelled)) return true;
  }
  return (
    CREDENTIALED_URL.test(text) ||
    CREDENTIAL_PARAMETER.test(text) ||
    SECRET_MATERIAL.some((pattern) => pattern.test(text))
  );
}

/** Check one complete raw stream in memory, before it is released anywhere. */
function assertSafeCapture(text: string, stage: string, context?: CountContext): void {
  if (PROTECTED_VALUES.size === 0)
    refuseCapture(stage, 'the protected-value set was not collected');
  if (unsafeCapture(text, context)) {
    refuseCapture(stage, 'refused to release a capture that may disclose a protected value');
  }
}

/** Inspect decoded field/value pairs as well as values hidden behind JSON escapes. */
function assertSafeDecoded(decoded: unknown, stage: string, inventory = false): void {
  const rows = inventory ? movingRowObjects(decoded) : new Set<object>();
  const counts =
    decoded && typeof decoded === 'object' && 'counts' in decoded ? decoded.counts : undefined;
  const refuse = () =>
    refuseCapture(stage, 'refused to release a capture that may disclose a protected value');
  function walk(value: unknown): void {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      if (unsafeCapture(String(value))) refuse();
    } else if (Array.isArray(value)) {
      for (const entry of value) walk(entry);
    } else if (value !== null && typeof value === 'object') {
      for (const [key, entry] of Object.entries(value)) {
        if (unsafeCapture(key)) refuse();
        if (key === 'rows' && rows.has(value)) continue;
        // This artifact key names a count. Its value still passes the normal scan.
        const shareCount =
          counts === value &&
          key === 'share_tokens' &&
          typeof entry === 'string' &&
          /^\d+(?:,\d{3})*$/.test(entry);
        if (!shareCount && credentialField(key)) refuse();
        walk(entry);
      }
    }
  }
  if (PROTECTED_VALUES.size === 0) refuse();
  walk(decoded);
}

/**
 * The six labels `What will move` must print. A missing label is a failure, so
 * a human report can never read as zero because its row is simply absent.
 *
 * These helpers are shared by the registered corpus flow and FIX-RH-04-LOCAL:
 * one oracle, two uses, so the local lane cannot drift from the registered one.
 */
const MOVING_LABELS = [
  'documents',
  'sources',
  'passages',
  'attachments',
  'file objects',
  'share tokens',
] as const;
type MovingLabel = (typeof MOVING_LABELS)[number];

/** The six labelled lines under `What will move`, trimmed and in order. */
function movingLines(stdout: string): string[] {
  if (!stdout.split('\n').some((line) => line.trim() === 'What will move')) {
    throw new Error('the inventory printed no What will move section');
  }
  return sectionLines(stdout, 'What will move');
}

/**
 * Every one of the six labels exactly once, with the integer printed
 * IMMEDIATELY after its label. `documents — 200` or a missing row fails: a
 * number found somewhere later in the line is not that label's count.
 */
function movingCounts(stdout: string): Record<MovingLabel, number> {
  const found = new Map<MovingLabel, number>();
  for (const line of movingLines(stdout)) {
    const label = MOVING_LABELS.find(
      (candidate) => line === candidate || line.startsWith(`${candidate} `)
    );
    if (label === undefined) continue;
    if (found.has(label)) throw new Error(`What will move printed '${label}' twice`);
    const match = /^\s+([0-9][0-9,]*)(?=$|[\s—(])/.exec(line.slice(label.length));
    if (match?.[1] === undefined) {
      throw new Error(`What will move printed no integer immediately after '${label}'`);
    }
    const digits = match[1];
    // Only a plain integer or correctly grouped thousands is a count. Stripping
    // every comma first would accept `1,23` or `12,34` as the number they spell.
    if (!/^\d+$/.test(digits) && !/^\d{1,3}(?:,\d{3})+$/.test(digits)) {
      throw new Error(`What will move printed a malformed integer for '${label}'`);
    }
    found.set(label, Number(digits.replace(/,/g, '')));
  }
  for (const label of MOVING_LABELS) {
    if (!found.has(label)) throw new Error(`What will move printed no '${label}' row`);
  }
  expect(found.size, 'every moving label is printed exactly once').toBe(MOVING_LABELS.length);
  return Object.fromEntries(found) as Record<MovingLabel, number>;
}

/** The `--json` rows, keyed by label, with the same presence rule. */
function jsonMovingCounts(document: unknown): Record<MovingLabel, number> {
  const willMove =
    typeof document === 'object' &&
    document !== null &&
    Array.isArray((document as { will_move?: unknown }).will_move)
      ? (document as { will_move: unknown[] }).will_move
      : [];
  const found = new Map<MovingLabel, number>();
  for (const entry of willMove) {
    if (typeof entry !== 'object' || entry === null) continue;
    const row = entry as { label?: unknown; rows?: unknown };
    const label = MOVING_LABELS.find((candidate) => candidate === row.label);
    if (label === undefined) continue;
    if (found.has(label)) throw new Error(`--json printed '${label}' twice`);
    if (typeof row.rows !== 'number' || !Number.isInteger(row.rows)) {
      throw new Error(`--json printed no integer rows for '${label}'`);
    }
    found.set(label, row.rows);
  }
  for (const label of MOVING_LABELS) {
    if (!found.has(label)) throw new Error(`--json printed no '${label}' row`);
  }
  return Object.fromEntries(found) as Record<MovingLabel, number>;
}

/** Independent SQL: one projection per moving type, never the inventory's own query. */
async function independentMovingCounts(databaseUrl: string): Promise<Record<MovingLabel, number>> {
  return atStage('the independent SQL read', async () => {
    const reader = await openSource(databaseUrl);
    try {
      const one = async (statement: string): Promise<number> => {
        const rows = await reader.query<{ n: string | number }>(statement);
        return Number(rows[0]?.n ?? -1);
      };
      return {
        documents: await one('select count(*)::bigint as n from public.documents'),
        sources: await one('select count(*)::bigint as n from public.sources'),
        passages: await one('select count(*)::bigint as n from public.passages'),
        attachments: await one('select count(*)::bigint as n from public.document_assets'),
        'file objects': await one('select count(*)::bigint as n from public.file_objects'),
        'share tokens': await one(
          'select count(*)::bigint as n from public.documents where share_token is not null'
        ),
      };
    } finally {
      await reader.close().catch(() => undefined);
    }
  });
}

/** Capture each format once. The caller uses these same reads for all assertions. */
async function readMovingReports(databaseUrl: string, blobs: string, label: string) {
  const args = ['migrate', 'inventory', '--source', databaseUrl, '--blobs', blobs];
  const human = acceptInventoryRead(await runHolo(args), label);
  const json = acceptInventoryJsonRead(await runHolo([...args, '--json']), `${label} --json`);
  return { human, json };
}

type MovingReports = Awaited<ReturnType<typeof readMovingReports>>;

function checkHumanCounts(run: CheckedRead, sql: Record<MovingLabel, number>, label: string) {
  const human = movingCounts(run.stdout);
  for (const key of MOVING_LABELS)
    expect(human[key] === sql[key], `${label}: human ${key}`).toBe(true);
  return human;
}

/** Compare supplied captures; this oracle cannot run another CLI. */
async function assertSixMovingCounts(databaseUrl: string, label: string, reports: MovingReports) {
  const sql = await independentMovingCounts(databaseUrl);
  const human = checkHumanCounts(reports.human, sql, label);
  const json = jsonMovingCounts(reports.json.document);
  for (const movingLabel of MOVING_LABELS) {
    expect(json[movingLabel] === sql[movingLabel], `${label}: json ${movingLabel}`).toBe(true);
  }
  return { human, json, sql };
}

/** One `file_objects` row as the test reads it. */
type FileObjectRow = {
  id: string;
  content_hash: string;
  original_name: string | null;
};

let runDir = '';
let fixture: FixtureWorld | null = null;

/** One setup child: its validated exit or signal and both raw streams. */
type SetupChild = {
  code: unknown;
  signal: unknown;
  stdout: string;
  stderr: string;
};

/**
 * Run one setup child (`db:migrate` / `seed:e2e`) with the candidate CLI.
 * Nothing is printed or thrown from here; a caller only ever reports the fixed
 * stage and a validated exit or signal.
 */
async function runSetupChild(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  timeout: number
): Promise<SetupChild> {
  registerCredentialValues({ ...env });
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      env,
      maxBuffer: 64 * 1024 * 1024,
      timeout,
    });
    return { code: 0, signal: null, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as {
      code?: unknown;
      signal?: unknown;
      stdout?: string;
      stderr?: string;
    };
    return {
      code: failure.code,
      signal: failure.signal,
      stdout: failure.stdout ?? '',
      stderr: failure.stderr ?? '',
    };
  }
}

/**
 * Run one local setup stage.
 *
 * A thrown error is replaced by a fixed sentence: a filesystem, PostgreSQL
 * startup, database-creation or corpus-write error can carry a path, a URL or a
 * row, so its message and its cause never travel to the transcript.
 */
async function atStage<T>(stage: string, body: () => Promise<T>): Promise<T> {
  try {
    return await body();
  } catch (error) {
    if (error instanceof SetupFailure) throw error;
    throw new SetupFailure(`${stage} failed`);
  }
}

/** The synchronous form of `atStage`. */
function atStageSync<T>(stage: string, body: () => T): T {
  try {
    return body();
  } catch (error) {
    if (error instanceof SetupFailure) throw error;
    throw new SetupFailure(`${stage} failed`);
  }
}

/** Run `bin/holo …` with the pinned candidate environment and capture both streams. */
async function runHolo(
  args: readonly string[],
  env: NodeJS.ProcessEnv = candidateCliEnv(),
  timeout = TEST_TIMEOUT_MS
): Promise<{
  code: number;
  stdout: string;
  stderr: string;
}> {
  registerCredentialValues({ ...env });
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      env,
      maxBuffer: 64 * 1024 * 1024,
      timeout,
    });
    return { code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as { code?: unknown; stdout?: string; stderr?: string };
    return {
      code: typeof failure.code === 'number' ? failure.code : 1,
      stdout: failure.stdout ?? '',
      stderr: failure.stderr ?? '',
    };
  }
}

/** One inventory child's captured streams, before any check. */
type InventoryRun = { code: number; stdout: string; stderr: string };

/** A read that passed every check; only this may be printed or asserted on. */
type CheckedRead = { code: number; stdout: string; stderr: string };

/**
 * The one checked boundary every inventory read crosses.
 *
 * Both complete raw streams are inspected on EVERY exit — a failing child can
 * leak exactly like a successful one — before either is released and before a
 * non-zero exit is reported. The exit report carries the stage and the integer
 * code only, so a child's own words are never forwarded.
 */
function acceptInventoryRead(
  run: InventoryRun,
  stage: string,
  format: 'human' | 'inventory-json' = 'human'
): CheckedRead {
  if (PROTECTED_VALUES.size === 0)
    refuseCapture(stage, 'the protected-value set was not collected');
  // Both streams are inspected before either can be released, even when the
  // first one already carries a protected value.
  const stdoutUnsafe = unsafeCapture(run.stdout, run.code === 0 ? format : undefined);
  const stderrUnsafe = unsafeCapture(run.stderr);
  if (stdoutUnsafe) {
    refuseCapture(
      `${stage} stdout`,
      'refused to release a capture that may disclose a protected value'
    );
  }
  if (stderrUnsafe) {
    refuseCapture(
      `${stage} stderr`,
      'refused to release a capture that may disclose a protected value'
    );
  }
  if (run.code !== 0) refuseCapture(stage, `exited ${String(run.code)}`);
  return { code: run.code, stdout: run.stdout, stderr: run.stderr };
}

/** Parse a checked `--json` capture; the parse error never carries its text. */
function jsonCapture(run: { stdout: string }, stage: string): unknown {
  let parsed: unknown;
  try {
    parsed = JSON.parse(run.stdout);
  } catch {
    refuseCapture(stage, 'printed no readable JSON document');
  }
  // A token can hide behind `\u` escapes in the raw bytes, so the decoded keys
  // and values are checked before the caller reads one of them.
  assertSafeDecoded(parsed, `${stage} (decoded)`, true);
  return parsed;
}

/**
 * The one checked JSON boundary.
 *
 * Both raw streams AND the decoded document pass before any publishable content
 * exists: the raw text is never returned, so an escaped value can never reach a
 * transcript first and be refused afterwards.
 */
function acceptInventoryJsonRead(
  run: InventoryRun,
  stage: string
): { code: number; document: unknown } {
  const checked = acceptInventoryRead(run, stage, 'inventory-json');
  return { code: checked.code, document: jsonCapture(checked, stage) };
}

/**
 * Publish one checked JSON read to a file sink.
 *
 * This is the only path a JSON capture takes to a sink. The read is checked
 * before this is entered, and the bytes are checked again here, so a refusal
 * leaves the sink untouched.
 */
function publishJsonRead(sinkPath: string, read: { code: number; document: unknown }): void {
  const text = `${JSON.stringify({ exit_code: read.code, document: read.document }, null, 2)}\n`;
  assertSafeDecoded(read.document, 'published json read', true);
  assertSafeCapture(text, 'published json read', 'published-json');
  mkdirSync(dirname(sinkPath), { recursive: true });
  writeFileSync(sinkPath, text);
}

/** Accept one setup child: a fixed stage plus a validated exit or signal only. */
function acceptSetup(stage: 'db:migrate' | 'seed:e2e', child: SetupChild): string {
  requireSetupSuccess(stage, child.code, child.signal);
  return child.stdout;
}

/** The seed report, narrowed to the two validated fields this lane needs. */
function seedReport(stdout: string): { documents: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new SetupFailure('seed:e2e printed no readable JSON document');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new SetupFailure('seed:e2e printed no seed report');
  }
  const report = parsed as { ok?: unknown; documents?: unknown };
  if (report.ok !== true) throw new SetupFailure('seed:e2e did not report success');
  if (report.documents !== 19) throw new SetupFailure('seed:e2e did not report 19 documents');
  return { documents: 19 };
}

/**
 * Every non-null share token the database really holds.
 *
 * A failed lookup throws a fixed stage failure; an empty answer is a verified
 * empty database, so the two can never be confused. The values join the
 * protected set and are never printed.
 */
async function databaseShareTokens(databaseUrl: string, stage: string): Promise<string[]> {
  let reader: Awaited<ReturnType<typeof openSource>>;
  try {
    reader = await openSource(databaseUrl);
  } catch {
    throw new SetupFailure(`${stage}: the share-token lookup failed`);
  }
  try {
    const rows = await reader.query<{ share_token: string | null }>(
      'select share_token from public.documents where share_token is not null'
    );
    return rows.flatMap((row) =>
      typeof row.share_token === 'string' && row.share_token.length > 0 ? [row.share_token] : []
    );
  } catch {
    throw new SetupFailure(`${stage}: the share-token lookup failed`);
  } finally {
    await reader.close().catch(() => undefined);
  }
}

/** The fixture world, built once for this lane. */
function world(): FixtureWorld {
  if (fixture === null) throw new Error('MOVE-001: the fixture world was not built');
  return fixture;
}

/** Write one block of evidence to stdout. */
function out(text: string): void {
  process.stdout.write(`${text}\n`);
}

/**
 * The md5 of every document's id and `updated_at`, in id order.
 *
 * A row added, changed or deleted anywhere in `documents` moves this value, so an
 * inventory that wrote anything would change it.
 */
async function documentsChecksum(): Promise<string> {
  return atStage('the documents checksum', async () => {
    const source = await openSource(world().databaseUrl);
    try {
      const rows = await source.query<{ checksum: string | null }>(
        "select md5(string_agg(id::text || coalesce(updated_at::text, ''), ',' order by id)) as checksum from documents"
      );
      return String(rows[0]?.checksum ?? '');
    } finally {
      await source.close().catch(() => undefined);
    }
  });
}

/** Every file under the fixture blob directory, relative to it, sorted. */
function blobFiles(): string[] {
  return atStageSync('the fixture blob listing', () => {
    const root = world().blobDir;
    return readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(root, join(entry.parentPath, entry.name)))
      .sort();
  });
}

/** One file object's row, by original name. */
async function fileObjectRow(name: string): Promise<FileObjectRow> {
  return atStage('the file object row', async () => {
    const source = await openSource(world().databaseUrl);
    try {
      const rows = await source.query<FileObjectRow>(
        `select id::text as id, content_hash, original_name
           from file_objects
          where original_name = '${name}'`
      );
      const row = rows[0];
      if (row === undefined) {
        throw new SetupFailure('the fixture world holds no such file object');
      }
      return row;
    } finally {
      await source.close().catch(() => undefined);
    }
  });
}

/** Where one content-addressed object's bytes live under the fixture blob root. */
function blobPath(contentHash: string): string {
  return join(world().blobDir, contentHash.slice(0, 2), contentHash.slice(2, 4), contentHash);
}

/** The lines printed under one inventory heading, up to the next heading. */
function section(stdout: string, heading: string): string {
  const lines = stdout.split('\n');
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start < 0) return '';
  const collected: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === 'What will move') break;
    if (line.trim() === 'What stays behind on purpose') break;
    if (line.trim() === 'What is still unknown') break;
    if (line.trim() === 'Nothing was changed.') break;
    collected.push(line);
  }
  return collected.join('\n');
}

/** The document count the `What will move` section names. */
function documentsCount(stdout: string): number {
  const line = section(stdout, 'What will move')
    .split('\n')
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith('documents '));
  const match = /^documents ([\d,]+)$/.exec(line ?? '');
  return match?.[1] === undefined ? Number.NaN : Number(match[1].replace(/,/g, ''));
}

/** The queue bookkeeping's size in GB, as the `What stays behind on purpose` section prints it. */
function queueBookkeepingGb(stdout: string): number {
  const staying = section(stdout, 'What stays behind on purpose');
  const match = /queue bookkeeping ([\d.]+) GB\b/.exec(staying);
  return match?.[1] === undefined ? Number.NaN : Number(match[1]);
}

/** One section of the inventory as the operator reads it: trimmed, blank lines dropped. */
function sectionLines(stdout: string, heading: string): string[] {
  return section(stdout, heading)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

function bytesFound(stdout: string): string | undefined {
  return /^file objects [^\n]*?bytes found for (\d+ of \d+)\b/.exec(
    sectionLines(stdout, 'What will move').find((line) => line.startsWith('file objects ')) ?? ''
  )?.[1];
}

/** Use the exact moving counts already compared to SQL and the JSON document. */
function printedCounts(
  stdout: string,
  verified: Record<MovingLabel, number>
): Record<string, string> {
  const counts: Record<string, string> = Object.fromEntries(
    MOVING_LABELS.map((label) => [
      label.replaceAll(' ', '_'),
      verified[label].toLocaleString('en-US'),
    ])
  );
  const found = bytesFound(stdout);
  if (found !== undefined) counts.bytes_found = found;
  const staying = sectionLines(stdout, 'What stays behind on purpose').join('\n');
  const queue = /^queue bookkeeping ([\d.]+) GB\b/m.exec(staying)?.[1];
  const vectors = /^old search vectors ([\d,]+)/m.exec(staying)?.[1];
  if (queue !== undefined) counts.queue_bookkeeping_gb = queue;
  if (vectors !== undefined) counts.old_search_vectors = vectors;
  return counts;
}

/** What one playback of the locked flow read off the operator's stdout. */
type FlowObservation = {
  flow: string;
  task: string;
  written_at: string;
  exit_code: number;
  source_line: string;
  headings: { heading: string; lines: number }[];
  counts: Record<string, string>;
  will_move: string[];
  stays_behind: string[];
  still_unknown: string[];
  promise: string;
  second_run: { exit_code: number; bytes_found: string | null; still_unknown: string[] };
};

/**
 * The serialized observation, checked before it can reach the disk.
 *
 * Both representations are checked: the decoded keys and string values first, so
 * a protected string that changes representation during serialization is still
 * refused as a value, then the serialized bytes.
 */
function serializedEvidence(observation: unknown): string {
  assertSafeDecoded(observation, 'flow artifact (decoded)');
  const serialized = `${JSON.stringify(observation, null, 2)}\n`;
  assertSafeCapture(serialized, 'flow artifact');
  assertSafeDecoded(JSON.parse(serialized), 'flow artifact');
  return serialized;
}

/** Write one checked evidence file; the directory is created only after the check. */
function writeEvidenceFile(path: string, observation: unknown): void {
  const serialized = serializedEvidence(observation);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, serialized);
}

/**
 * Write the artifact the locked flow declares: what this playback actually read.
 *
 * `run_flow.py` fingerprints the path before and after `run_cmd`, so this write is
 * what makes a green run provable as a fresh read; the runner then replaces the
 * file with its own receipt. Written last, after every assertion and after the
 * serialized bytes are checked, so a refused observation leaves no artifact.
 */
function writeFlowArtifact(observation: FlowObservation): void {
  const artifact = evidenceArtifact(observation.flow);
  writeEvidenceFile(artifact, observation);
  out(`flow artifact → ${artifact}`);
}

describe('FLOW-MIGR01-inventory-before-move', () => {
  beforeAll(async () => {
    runDir = atStageSync('fixture scratch directory', () =>
      mkdtempSync(join(tmpdir(), 'move-001-'))
    );
    fixture = await atStage('the fixture world', () =>
      buildFixtureWorld(runDir, {
        runId: `m001_${process.pid.toString(36)}`,
        env: candidateCliEnv(),
      })
    );
    registerProtectedValues(
      await atStage('the fixture share tokens', () =>
        databaseShareTokens(world().databaseUrl, 'the fixture world')
      )
    );
  }, FIXTURE_TIMEOUT_MS);

  afterAll(async () => {
    await atStage('the fixture world teardown', async () => {
      await fixture?.stop();
    });
    if (runDir.length > 0) {
      try {
        rmSync(runDir, { recursive: true, force: true });
      } catch {
        throw new SetupFailure('fixture scratch cleanup failed');
      }
    }
  }, TEST_TIMEOUT_MS);

  it(
    'AC-1 TC-1 TC-2 TC-3 TC-5: the three plain-word sections before anything moves, the missing file named as unknown, and nothing changed',
    async () => {
      const figureB = await fileObjectRow(FIGURE_B);
      out(`figure-b: id=${figureB.id} content_hash=${figureB.content_hash}`);

      const checksumBefore = await documentsChecksum();
      const listingBefore = blobFiles();
      out(`documents checksum before=${checksumBefore}`);
      out(`blob files before=${String(listingBefore.length)}`);

      // ── the one change this test makes: figure-b's bytes are gone ─────────
      const figureBPath = blobPath(figureB.content_hash);
      rmSync(figureBPath);

      // ── run 1: figure-b is unknown, everything else is named ──────────────
      const firstReports = await readMovingReports(
        world().databaseUrl,
        world().blobDir,
        'inventory'
      );
      const { human: first, json: asJson } = firstReports;
      const six = await assertSixMovingCounts(
        world().databaseUrl,
        'registered corpus',
        firstReports
      );
      out(`run 1 → exit=${first.code}\n${first.stdout}${first.stderr}`);

      const firstLines = first.stdout.split('\n');
      expect(firstLines[0], 'the first line names the source').toMatch(
        /^source: postgres:\/\/postgres@127\.0\.0\.1:\d+\/holocron_test_migrate_[a-z0-9_]+ \(read \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z\)$/
      );
      expect(firstLines[0], 'no password is printed').not.toMatch(/:\*\*\*@|password=/);

      const willMove = section(first.stdout, 'What will move');
      out(`What will move →\n${willMove}`);
      expect(willMove, 'the fixture world holds 200 documents').toContain('documents 200');
      expect(willMove, 'the three file objects are named with their bytes check').toContain(
        'file objects 3 —'
      );
      expect(willMove, 'figure-b’s bytes are missing, so 2 of 3').toContain(
        'bytes found for 2 of 3'
      );
      expect(willMove, 'attachments sit beside a plain label').toContain('attachments');
      expect(willMove, 'chat history never moves').not.toContain('chat history');
      expect(willMove, 'citations never move').not.toContain('citations');

      const stays = section(first.stdout, 'What stays behind on purpose');
      out(`What stays behind on purpose →\n${stays}`);
      expect(stays, 'queue bookkeeping is named as staying behind').toContain('queue_jobs');
      expect(stays, 'a retired workload table is named').toContain('subscription_content');
      expect(stays, 'chat history stays behind with its reason').toContain('chat history');
      expect(stays, 'citations stay behind with their reason').toContain('citations');
      expect(
        stays.match(/the new archive has no table for them yet/g)?.length ?? 0
      ).toBeGreaterThanOrEqual(2);
      expect(stays, 'the old search vectors stay behind').toContain('old search vectors');

      const unknown = section(first.stdout, 'What is still unknown');
      out(`What is still unknown →\n${unknown}`);
      const figureBLine = unknown.split('\n').find((line) => line.includes(figureB.id)) ?? '';
      out(`figure-b line: ${figureBLine}`);
      expect(figureBLine, 'the object with no bytes is named by id').toContain(FIGURE_B);
      expect(figureBLine, 'and says no bytes were found').toContain('no bytes found');
      expect(unknown, 'withdrawn share links are an unknown, never a count').toContain(
        'withdrawn share links'
      );
      expect(unknown, 'the unknown section is never empty').not.toBe('nothing');
      expect(first.stdout, 'no line claims a withdrawn count').not.toMatch(/\d+ withdrawn/);
      expect(first.stdout, 'the command is registered').not.toContain('unknown subcommand');

      const trailing = firstLines.filter((line) => line.trim() !== '');
      expect(trailing.at(-1), 'the last line is the promise').toBe('Nothing was changed.');

      // ── nothing changed: the database and the blob directory are as they were ──
      expect(await documentsChecksum(), 'the documents checksum is unchanged').toBe(checksumBefore);
      expect(blobFiles(), 'the inventory deleted nothing and created nothing').toEqual(
        listingBefore.filter((path) => path !== relative(world().blobDir, figureBPath))
      );

      // ── the same request as a machine document: six snake_case keys ────────
      // One boundary: both streams and the decoded document pass before any of
      // this read is printed.

      out(`--json → exit=${asJson.code}`);
      const document = asJson.document as Record<string, unknown>;
      expect(Object.keys(document).sort()).toEqual([
        'changed',
        'read_at',
        'source',
        'stays_behind',
        'unknown',
        'will_move',
      ]);
      expect(document.changed, 'the document never claims a change').toBe(false);
      expect(String(document.source), 'the json source is the printed source line').toContain(
        'postgres://'
      );
      const willMoveDocument = document.will_move as { label: string; rows: number | null }[];
      const documentsEntry = willMoveDocument.find((entry) => entry.label === 'documents');
      expect(documentsEntry?.rows, 'json numbers are plain integers').toBe(200);

      // ── all six moving counts, the same oracle the local lane uses ────────

      expect(six.sql.documents, 'the registered corpus holds 200 documents').toBe(200);
      expect(six.sql.sources, 'the corpus really holds sources').toBeGreaterThan(0);
      expect(six.sql.passages, 'the corpus really holds passages').toBeGreaterThan(0);
      expect(six.sql['file objects'], 'the corpus holds its three file objects').toBe(3);
      for (const movingLabel of MOVING_LABELS) {
        expect(six.human[movingLabel], `registered human ${movingLabel}`).toBe(
          six.sql[movingLabel]
        );
        expect(six.json[movingLabel], `registered json ${movingLabel}`).toBe(six.sql[movingLabel]);
      }

      // ── put figure-b’s bytes back, exactly where the seed put them ─────────
      mkdirSync(dirname(figureBPath), { recursive: true });
      copyFileSync(FIGURE_B_SOURCE, figureBPath);
      expect(readFileSync(figureBPath).length, 'figure-b’s bytes are back').toBeGreaterThan(0);

      // ── run 2: 3 of 3 bytes found, figure-b no longer unknown ─────────────
      const second = acceptInventoryRead(
        await runHolo([
          'migrate',
          'inventory',
          '--source',
          world().databaseUrl,
          '--blobs',
          world().blobDir,
        ]),
        'inventory (second read)'
      );
      checkHumanCounts(second, six.sql, 'restored corpus');
      out(`run 2 → exit=${second.code}\n${second.stdout}${second.stderr}`);
      expect(section(second.stdout, 'What will move'), 'every byte is found now').toContain(
        'bytes found for 3 of 3'
      );
      expect(second.stdout, 'no object is unknown now').not.toContain('no bytes found');
      expect(second.stdout, 'figure-b is no longer named as unknown').not.toContain(figureB.id);
      expect(second.stdout, 'the promise holds on the second run too').toContain(
        'Nothing was changed.'
      );

      expect(await documentsChecksum(), 'the documents checksum is still unchanged').toBe(
        checksumBefore
      );
      expect(blobFiles(), 'the blob directory holds exactly the files it held').toEqual(
        listingBefore
      );

      // ── the flow's declared artifact: what this playback read ─────────────
      // Written last, after every assertion, so a run that failed leaves no
      // artifact and can never be read as a green playback.
      writeFlowArtifact({
        flow: FLOW_ID,
        task: 'MOVE-001',
        written_at: new Date().toISOString(),
        exit_code: first.code,
        source_line: firstLines[0] ?? '',
        headings: [
          { heading: 'What will move', lines: sectionLines(first.stdout, 'What will move').length },
          {
            heading: 'What stays behind on purpose',
            lines: sectionLines(first.stdout, 'What stays behind on purpose').length,
          },
          {
            heading: 'What is still unknown',
            lines: sectionLines(first.stdout, 'What is still unknown').length,
          },
        ],
        counts: printedCounts(first.stdout, six.human),
        will_move: sectionLines(first.stdout, 'What will move'),
        stays_behind: sectionLines(first.stdout, 'What stays behind on purpose'),
        still_unknown: sectionLines(first.stdout, 'What is still unknown'),
        promise: trailing.at(-1) ?? '',
        second_run: {
          exit_code: second.code,
          bytes_found: bytesFound(second.stdout) ?? null,
          still_unknown: sectionLines(second.stdout, 'What is still unknown'),
        },
      });
    },
    TEST_TIMEOUT_MS
  );
});

describe('MOVE-INVENTORY-OLD-SYSTEM', () => {
  it(
    'AC-2 TC-4: the real old system over real SSH, read only, with its real moves, stays and unknowns',
    async () => {
      const result = acceptInventoryRead(
        await runHolo(['migrate', 'inventory']),
        'inventory (old system)'
      );
      out(`bin/holo migrate inventory → exit=${result.code}\n${result.stdout}${result.stderr}`);

      const firstLine = result.stdout.split('\n')[0] ?? '';
      expect(firstLine, 'the old system is named as the source').toMatch(
        /^source: ssh:\/\/holocron \(the old system, read \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z\)$/
      );

      const willMove = section(result.stdout, 'What will move');
      out(`What will move →\n${willMove}`);
      expect(
        documentsCount(result.stdout),
        'at least the documents the old system holds'
      ).toBeGreaterThanOrEqual(1825);
      expect(willMove, 'every file object’s bytes were found').toContain(
        'file objects 1,155 — 503.5 MB (503,549,928 bytes)'
      );
      expect(willMove, 'the byte check reads 1,155 of 1,155').toContain(
        'bytes found for 1,155 of 1,155'
      );
      expect(willMove, 'the old system links none of its file objects').toContain('attachments 0');
      expect(willMove, 'the share tokens are counted, never withdrawn').toMatch(
        /share tokens [\d,]+ \(the public links in circulation;/
      );

      const stays = section(result.stdout, 'What stays behind on purpose');
      out(`What stays behind on purpose →\n${stays}`);
      expect(stays, 'queue bookkeeping is named').toContain('queue_jobs');
      expect(
        queueBookkeepingGb(result.stdout),
        'the queue bookkeeping is at least 79 GB'
      ).toBeGreaterThanOrEqual(79);
      expect(stays, 'chat history stays behind').toContain('chat history');
      expect(stays, 'citations stay behind').toContain('citations');
      expect(stays, 'the old search vectors stay behind').toContain('old search vectors');

      const unknown = section(result.stdout, 'What is still unknown');
      out(`What is still unknown →\n${unknown}`);
      expect(unknown, 'withdrawn share links cannot be counted').toContain('withdrawn share links');
      expect(unknown, 'which document each file object belongs to is unknown').toContain(
        'which document each of the 1,155 file objects belongs to'
      );
      expect(unknown, 'and says why: the old system links none of them').toContain(
        'the old system links none of them to a document (0 attachments)'
      );
      expect(result.stdout, 'no line claims a withdrawn count').not.toMatch(/\d+ withdrawn/);
      expect(result.stdout, 'a password never prints').not.toMatch(/:\*\*\*@|password=/);
      expect(result.stdout, 'not one file object misses its bytes').not.toContain(
        'bytes found for 0 of 1,155'
      );
      expect(result.stdout, 'the command is registered').not.toContain('unknown subcommand');

      const trailing = result.stdout.split('\n').filter((line) => line.trim() !== '');
      expect(trailing.at(-1), 'the last line is the promise').toBe('Nothing was changed.');
    },
    TEST_TIMEOUT_MS
  );
});

/**
 * FIX-RH-04-LOCAL — six independent moving counts, an explicit zero, and the
 * controls that keep a missing row from reading as zero.
 *
 * A private Postgres 18 cluster holds two databases: one filled by the
 * candidate default seed (documents, sources, passages, attachments, file
 * objects and share tokens all above zero) and one only migrated (all six
 * genuinely zero). Each is read three ways — the operator's human output, its
 * `--json` document, and independent SQL — and every label must agree in all
 * three. No hosted service is touched.
 */
describe('FIX-RH-04-LOCAL inventory counts', () => {
  const RUN = randomUUID().replace(/-/g, '').slice(0, 10);
  const SOURCE_DB = `holocron_test_fixrh04_${RUN}`;
  const ZERO_DB = `holocron_test_fixrh04zero_${RUN}`;

  let localRunDir = '';
  let localCluster: LocalCluster | null = null;
  let sourceUrl = '';
  let zeroUrl = '';
  let blobRoot = '';
  let zeroBlobRoot = '';

  function adminUrl(cluster: LocalCluster): string {
    const parsed = new URL(cluster.url);
    parsed.pathname = '/postgres';
    return parsed.toString();
  }

  async function createDatabase(cluster: LocalCluster, name: string): Promise<string> {
    if (!/^holocron_test[a-z0-9_]*$/.test(name))
      throw new SetupFailure('the database name is not a run-owned test database');
    const admin = createSql(adminUrl(cluster), { max: 1 });
    try {
      await admin.unsafe(`CREATE DATABASE ${name}`);
    } catch {
      throw new SetupFailure('database creation failed');
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
    const target = new URL(cluster.url);
    target.pathname = `/${name}`;
    return target.toString();
  }

  async function dropDatabase(cluster: LocalCluster, name: string): Promise<void> {
    if (!/^holocron_test[a-z0-9_]*$/.test(name)) return;
    const admin = createSql(adminUrl(cluster), { max: 1 });
    try {
      await admin.unsafe(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}' AND pid <> pg_backend_pid()`
      );
      await admin.unsafe(`DROP DATABASE IF EXISTS ${name}`);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  }

  async function documentsChecksum(databaseUrl: string): Promise<string> {
    return atStage('the local documents checksum', async () => {
      const reader = await openSource(databaseUrl);
      try {
        const rows = await reader.query<{ checksum: string | null }>(
          "select md5(string_agg(id::text || coalesce(updated_at::text, ''), ',' order by id)) as checksum from public.documents"
        );
        return String(rows[0]?.checksum ?? '');
      } finally {
        await reader.close().catch(() => undefined);
      }
    });
  }

  /**
   * The default seed writes documents, not a documents corpus. The product's own
   * corpus writer — the same one the search-corpus seed calls — creates genuine
   * sources and passages for one seeded document without the fleet: it records
   * NULL embeddings and makes no network call. This test writes no SQL itself.
   */
  async function seedLocalCorpus(): Promise<{ sources: number; passages: number }> {
    const document = await atStage('the local corpus document read', async () => {
      const reader = await openSource(sourceUrl);
      try {
        const rows = await reader.query<{
          id: string;
          title: string | null;
          content: string | null;
          created_at_ms: string;
        }>(
          `select id::text as id, title, content,
                  (extract(epoch from created_at) * 1000)::bigint::text as created_at_ms
             from public.documents
            order by length(content) desc nulls last, id
            limit 1`
        );
        const first = rows[0];
        if (first === undefined) {
          throw new SetupFailure('the seeded source holds no document for the corpus');
        }
        return first;
      } finally {
        await reader.close().catch(() => undefined);
      }
    });
    return atStage('the local corpus write', async () => {
      const writer = createSql(sourceUrl, { max: 1 });
      try {
        const written = await writeDocumentCorpus(writer, {
          id: document.id,
          title: document.title,
          content: document.content,
          created_at_ms: Number(document.created_at_ms),
        });
        return { sources: 1, passages: written.passageCount };
      } finally {
        await writer.end({ timeout: 5 }).catch(() => undefined);
      }
    });
  }

  beforeAll(async () => {
    if (!existsSync(HOLO_TS))
      throw new SetupFailure(`FIX-RH-04-LOCAL needs the candidate CLI at ${HOLO_TS}`);
    localRunDir = atStageSync('local scratch directory', () =>
      mkdtempSync(join(tmpdir(), 'fix-rh-04-'))
    );
    blobRoot = join(localRunDir, 'blobs');
    zeroBlobRoot = join(localRunDir, 'empty-blobs');
    atStageSync('local blob roots', () => {
      mkdirSync(blobRoot, { recursive: true });
      mkdirSync(zeroBlobRoot, { recursive: true });
    });

    const cluster = await atStage('local PostgreSQL 18 cluster', () =>
      startCluster(join(localRunDir, 'pg'))
    );
    localCluster = cluster;
    sourceUrl = await atStage('source database creation', () => createDatabase(cluster, SOURCE_DB));
    zeroUrl = await atStage('zero-row database creation', () => createDatabase(cluster, ZERO_DB));

    const sourceEnv = candidateCliEnv({
      DATABASE_URL: sourceUrl,
      DATABASE_URL_OWNER: sourceUrl,
      HOLO_BLOB_ROOT: blobRoot,
    });
    acceptSetup(
      'db:migrate',
      await runSetupChild(['db:migrate', '--json'], sourceEnv, TEST_TIMEOUT_MS)
    );
    const seeded = seedReport(
      acceptSetup(
        'seed:e2e',
        await runSetupChild(['seed:e2e', '--reset', '--json'], sourceEnv, FIXTURE_TIMEOUT_MS)
      )
    );
    expect(seeded.documents, 'the default seed writes 19 documents').toBe(19);
    const corpus = await atStage('local corpus write', () => seedLocalCorpus());
    expect(corpus.passages, 'the product corpus writer really wrote passages').toBeGreaterThan(0);

    const zeroEnv = candidateCliEnv({
      DATABASE_URL: zeroUrl,
      DATABASE_URL_OWNER: zeroUrl,
      HOLO_BLOB_ROOT: zeroBlobRoot,
    });
    acceptSetup(
      'db:migrate',
      await runSetupChild(['db:migrate', '--json'], zeroEnv, TEST_TIMEOUT_MS)
    );

    // Every real token in either owned source joins the protected set. The zero
    // database is a verified empty answer (0 rows), never a failed lookup.
    const sourceTokens = await atStage('the seeded source share tokens', () =>
      databaseShareTokens(sourceUrl, 'the seeded source')
    );
    const zeroTokens = await atStage('the zero-row database share tokens', () =>
      databaseShareTokens(zeroUrl, 'the zero-row database')
    );
    if (sourceTokens.length < E2E_DOCUMENT_COUNT) {
      throw new SetupFailure('the seeded source did not report its share tokens');
    }
    if (zeroTokens.length !== 0) {
      throw new SetupFailure('the zero-row database is not empty');
    }
    registerProtectedValues(sourceTokens);
  }, 1_200_000);

  afterAll(async () => {
    if (localCluster !== null) {
      await dropDatabase(localCluster, SOURCE_DB).catch(() => undefined);
      await dropDatabase(localCluster, ZERO_DB).catch(() => undefined);
      try {
        await localCluster.stop();
      } catch {
        throw new SetupFailure('local cluster cleanup failed');
      }
      localCluster = null;
    }
    if (localRunDir !== '') {
      try {
        rmSync(localRunDir, { recursive: true, force: true });
      } catch {
        throw new SetupFailure('local scratch cleanup failed');
      }
    }
  }, 300_000);

  it('FIX-RH-04-LOCAL records only the six SQL-checked moving rows in the artifact', async () => {
    const reports = await readMovingReports(sourceUrl, blobRoot, 'artifact count control');
    const decoys = MOVING_LABELS.map((label) => `${label} 98765 — outside the report`);
    decoys[0] = 'documents 98765';
    const human = { ...reports.human, stdout: [...decoys, reports.human.stdout].join('\n') };
    const checked = await assertSixMovingCounts(sourceUrl, 'artifact count control', {
      human,
      json: reports.json,
    });
    const path = join(localRunDir, 'artifact-count-control.json');
    writeEvidenceFile(path, { counts: printedCounts(human.stdout, checked.human) });
    const { counts } = JSON.parse(readFileSync(path, 'utf8')) as { counts: Record<string, string> };
    expect(
      MOVING_LABELS.every(
        (label) => counts[label.replaceAll(' ', '_')] === checked.sql[label].toLocaleString('en-US')
      ),
      'the artifact uses the checked rows, not earlier matching text'
    ).toBe(true);
  });

  it('FIX-RH-04-LOCAL checks six independent moving counts, an explicit zero and the missing-byte control', async () => {
    const checksumBefore = await documentsChecksum(sourceUrl);

    const baselineReports = await readMovingReports(
      sourceUrl,
      blobRoot,
      'local baseline inventory'
    );
    const baseline = await assertSixMovingCounts(sourceUrl, 'seeded source', baselineReports);
    expect(baseline.sql.documents).toBe(19);
    expect(baseline.sql.attachments).toBe(6);
    expect(baseline.sql['file objects']).toBe(3);
    expect(baseline.sql['share tokens']).toBe(19);
    expect(baseline.sql.sources, 'the seeded source really holds a source').toBeGreaterThan(0);
    expect(baseline.sql.passages, 'one source spans multiple passages').toBeGreaterThan(
      baseline.sql.sources
    );

    const baselineHuman = baselineReports.human;
    expect(baselineHuman.stdout).toContain('bytes found for 3 of 3');
    // A second, correct read must never conceal a wrong row in the captured report.
    const jsonRead = baselineReports.json;
    const wrongHuman = {
      ...baselineHuman,
      stdout: baselineHuman.stdout.replace(/^(\s*attachments )\d+/m, (_, prefix) => `${prefix}999`),
    };
    expect(wrongHuman.stdout !== baselineHuman.stdout).toBe(true);
    await expect(
      assertSixMovingCounts(sourceUrl, 'capture control', {
        human: wrongHuman,
        json: jsonRead,
      })
    ).rejects.toThrow(/human attachments/);
    const wrongJson = {
      ...jsonRead,
      document: {
        will_move: MOVING_LABELS.map((label) => ({
          label,
          rows: baseline.json[label] + Number(label === 'passages'),
        })),
      },
    };
    await expect(
      assertSixMovingCounts(sourceUrl, 'capture control', { human: baselineHuman, json: wrongJson })
    ).rejects.toThrow(/json passages/);

    // ── a missing or malformed human row can never read as zero ───────────
    expect(() => movingCounts(baselineHuman.stdout.replace(/^\s*attachments .*$/m, ''))).toThrow(
      /printed no 'attachments' row/
    );
    expect(() =>
      movingCounts(baselineHuman.stdout.replace(/^\s*attachments .*$/m, '  attachments — 0'))
    ).toThrow(/no integer immediately after 'attachments'/);
    expect(() =>
      movingCounts(baselineHuman.stdout.replace(/^\s*documents .*$/m, '  documents — 19'))
    ).toThrow(/no integer immediately after 'documents'/);
    expect(() =>
      movingCounts(baselineHuman.stdout.replace(/^\s*documents .*$/m, '  documents 1,23'))
    ).toThrow(/malformed integer for 'documents'/);
    expect(() =>
      movingCounts(baselineHuman.stdout.replace(/^\s*sources .*$/m, '  sources 12,34'))
    ).toThrow(/malformed integer for 'sources'/);

    // ── one file object's bytes are gone: 2 of 3, counts unchanged ────────
    const contentHash = await atStage('the seeded figure-b row', async () => {
      const reader = await openSource(sourceUrl);
      try {
        const rows = await reader.query<{ content_hash: string }>(
          `select content_hash from public.file_objects where original_name = '${FIGURE_B}'`
        );
        return String(rows[0]?.content_hash ?? '');
      } finally {
        await reader.close().catch(() => undefined);
      }
    });
    if (!/^[0-9a-f]{64}$/.test(contentHash)) {
      throw new SetupFailure('the seeded source holds no figure-b content hash');
    }
    const figurePath = join(
      blobRoot,
      contentHash.slice(0, 2),
      contentHash.slice(2, 4),
      contentHash
    );
    expect(existsSync(figurePath), 'figure-b bytes are in the seeded blob root').toBe(true);
    rmSync(figurePath);
    expect(existsSync(figurePath)).toBe(false);

    const missingBytesReports = await readMovingReports(
      sourceUrl,
      blobRoot,
      'local missing-byte inventory'
    );
    const missingBytes = await assertSixMovingCounts(
      sourceUrl,
      'one missing byte set',
      missingBytesReports
    );
    expect(missingBytes.human['file objects']).toBe(baseline.sql['file objects']);
    const missingHuman = missingBytesReports.human;
    expect(missingHuman.stdout).toContain('bytes found for 2 of 3');

    // ── the bytes go back: 3 of 3, and the source never changed ───────────
    mkdirSync(dirname(figurePath), { recursive: true });
    copyFileSync(FIGURE_B_SOURCE, figurePath);
    const restoredReports = await readMovingReports(
      sourceUrl,
      blobRoot,
      'local restored inventory'
    );
    const restored = await assertSixMovingCounts(sourceUrl, 'restored bytes', restoredReports);
    expect(restored.human).toEqual(baseline.human);
    expect(restored.json).toEqual(baseline.json);
    const restoredHuman = restoredReports.human;
    expect(restoredHuman.stdout).toContain('bytes found for 3 of 3');
    expect(restoredHuman.stdout).toContain('Nothing was changed.');
    expect(await documentsChecksum(sourceUrl)).toBe(checksumBefore);

    // ── a freshly migrated database answers six explicit zeros ────────────
    const zeroReports = await readMovingReports(zeroUrl, zeroBlobRoot, 'local zero-row inventory');
    const zero = await assertSixMovingCounts(zeroUrl, 'zero-row database', zeroReports);
    for (const label of MOVING_LABELS) {
      expect(zero.sql[label], `zero SQL ${label}`).toBe(0);
      expect(zero.human[label], `zero human ${label}`).toBe(0);
      expect(zero.json[label], `zero json ${label}`).toBe(0);
    }
    const zeroHuman = zeroReports.human;
    const zeroLines = movingLines(zeroHuman.stdout);
    for (const label of MOVING_LABELS) {
      expect(
        zeroLines.some((line) => line === label || line.startsWith(`${label} `)),
        `the zero database prints an explicit '${label}' row`
      ).toBe(true);
    }
    expect(zeroHuman.stdout).toMatch(/^\s*attachments 0\b/m);

    // ── the local observation is stdout only, never the registered artifact ─
    // FLOW-MIGR01-inventory-before-move owns its registered path; this lane must
    // not overwrite it with a local observation. The summary is checked before
    // it is printed, exactly like a captured stream.
    const summary = `[FIX-RH-04-LOCAL] inventory counts ${JSON.stringify({
      source: {
        database: SOURCE_DB,
        counts: baseline.sql,
        human: baseline.human,
        json: baseline.json,
      },
      zero: {
        database: ZERO_DB,
        counts: zero.sql,
        human: zero.human,
        json: zero.json,
      },
      controls: {
        missing_bytes: 'bytes found for 2 of 3, six counts unchanged',
        restored_bytes: 'bytes found for 3 of 3, documents checksum unchanged',
        zero_rows: 'all six labels printed with an explicit 0',
        malformed_rows:
          'omitted, misplaced-count and malformed-grouping rows (1,23 / 12,34) all fail the parser',
      },
    })}\n`;
    assertSafeCapture(summary, 'local inventory summary');
    process.stdout.write(summary);
  }, 1_200_000);
});

/**
 * FIX-RH-04-LOCAL — the disclosure boundary itself.
 *
 * These controls never need a database: each drives the same boundary the lanes
 * above use, and each asserts a boolean or a fixed sentence rather than diffing a
 * value. A real child emits an ordinary default-seed token and exits nonzero; the
 * setup reporter keeps only the fixed stage and exit. Contaminated stdout and
 * stderr are checked on every exit, including a failing one. A token hidden
 * behind `\u` escapes is refused through the real JSON read-and-publish path, and
 * the sink stays untouched. Short credentials are protected even in unlabelled
 * text; an integer in a count field can still be reported. An observation is checked as
 * decoded keys and values AND as serialized bytes. A clean report still passes,
 * `share tokens` label and password-free `postgres://user@loopback` line included.
 */
describe('FIX-RH-04-LOCAL disclosure boundary', () => {
  const scratchRoot = mkdtempSync(join(tmpdir(), 'fix-rh-04-disclosure-'));
  const sink = join(scratchRoot, 'reported.txt');
  const missingArtifact = join(scratchRoot, 'evidence', 'FLOW-MIGR01-inventory-before-move.json');
  const sentinelArtifact = join(scratchRoot, 'sentinel', 'FLOW-MIGR01-inventory-before-move.json');

  afterAll(() => {
    rmSync(scratchRoot, { recursive: true, force: true });
  });

  function failureOf(fn: () => void): string {
    try {
      fn();
    } catch (error) {
      return error instanceof Error ? error.message : '';
    }
    return '';
  }

  async function failureOfAsync(fn: () => Promise<unknown>): Promise<string> {
    try {
      await fn();
    } catch (error) {
      return error instanceof Error ? error.message : '';
    }
    return '';
  }

  /** `\u`-escape every alphanumeric byte, so only decoding reveals the value. */
  function escapedJson(payload: unknown): string {
    return JSON.stringify(payload)
      .split('')
      .map((char) =>
        /[A-Za-z0-9]/.test(char) ? `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}` : char
      )
      .join('');
  }

  function pipeJson(input: string): InventoryRun {
    const child = spawnSync(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], {
      input,
      encoding: 'utf8',
    });
    expect(child.status, 'the piped child completed').toBe(0);
    return { code: 0, stdout: child.stdout, stderr: child.stderr };
  }

  it.each([
    'password',
    'query',
  ] as const)('refuses an unlabelled %s component from a URL in the actual child environment', async (kind) => {
    const url = new URL('https://reader@localhost.invalid/');
    const control = kind === 'password' ? 'p:control' : 'q/control';
    if (kind === 'password') url.password = control;
    else url.searchParams.set('client_secret', control);
    const child = await runHolo(['--help'], { ...candidateCliEnv(), FIX_RH04_ENDPOINT: url.href });
    expect(child.stdout.length + child.stderr.length > 0, 'the real CLI answered').toBe(true);
    const path = join(scratchRoot, `url-${kind}.json`);
    for (const component of [control, encodeURIComponent(control)]) {
      const run = pipeJson(JSON.stringify({ note: component }));
      const refusal = failureOf(() =>
        publishJsonRead(path, acceptInventoryJsonRead(run, 'neutral URL'))
      );
      expect(refusal.startsWith('neutral URL stdout: refused'), 'unlabelled URL component').toBe(
        true
      );
    }
    expect(existsSync(path)).toBe(false);
  });

  it.each([
    'stderr',
    'outside the moving section',
    'unrelated JSON rows',
  ] as const)('refuses a count-shaped numeric credential in %s', (location) => {
    const number = '48263';
    registerCredentialValues({ FIX_RH04_NUMERIC_PASSWORD: number });
    const countLine = `documents ${number}`;
    let refusal: string;
    if (location === 'stderr') {
      const child = spawnSync(
        process.execPath,
        ['-e', 'process.stdin.pipe(process.stderr); process.exitCode = 7'],
        { input: countLine, encoding: 'utf8' }
      );
      expect(child.status === 7 && child.stderr === countLine, 'real stderr control').toBe(true);
      refusal = failureOf(() =>
        acceptInventoryRead({ code: 7, stdout: child.stdout, stderr: child.stderr }, 'numeric')
      );
    } else if (location === 'outside the moving section') {
      const lines = MOVING_LABELS.map((label) => `  ${label} 1`);
      const run = pipeJson(
        [countLine, 'What will move', ...lines, 'Nothing was changed.'].join('\n')
      );
      refusal = failureOf(() => acceptInventoryRead(run, 'numeric'));
    } else {
      const run = pipeJson(JSON.stringify({ note: { rows: Number(number) } }));
      refusal = failureOf(() => acceptInventoryJsonRead(run, 'numeric'));
    }
    const stream = location === 'stderr' ? 'stderr' : 'stdout';
    expect(
      refusal.startsWith(`numeric ${stream}: refused`),
      'only real count slots are exempt'
    ).toBe(true);
  });

  it('rejects a decoded credential field before returning the checked JSON read', () => {
    const path = join(scratchRoot, 'decoded-field.json');
    const raw = pipeJson(escapedJson({ details: [{ client_secret: 'unregistered-opaque' }] }));
    expect(unsafeCapture(raw.stdout), 'the complete raw pipe is clean').toBe(false);
    const refusal = failureOf(() => publishJsonRead(path, acceptInventoryJsonRead(raw, 'pipe')));
    expect(refusal.startsWith('pipe (decoded): refused'), 'the read itself refused').toBe(true);
    expect(existsSync(path)).toBe(false);
  });

  it('collects short credentials from the actual CLI override and refuses them unlabelled', async () => {
    const secret = 'q7V!n';
    const launch = await runHolo(['--help'], candidateCliEnv({ FIX_RH04_CHILD_PASSWORD: secret }));
    expect(launch.stdout.length + launch.stderr.length > 0, 'the real CLI answered').toBe(true);
    const path = join(scratchRoot, 'child-override.json');
    const raw = pipeJson(JSON.stringify({ note: secret }));
    const refusal = failureOf(() => publishJsonRead(path, acceptInventoryJsonRead(raw, 'pipe')));
    expect(refusal.startsWith('pipe stdout: refused'), 'the child-only value was collected').toBe(
      true
    );
    expect(existsSync(path)).toBe(false);
  });

  it('never runs an inherited BUN_BIN interpreter', async () => {
    const dir = mkdtempSync(join(scratchRoot, 'bun-bin-'));
    const marker = join(dir, 'invoked');
    const poison = join(dir, 'bun');
    // A wrapper that honoured the inherited override would run this script,
    // which "succeeds" without ever reaching the candidate CLI.
    writeFileSync(poison, `#!/bin/sh\n: > "${marker}"\nexit 0\n`);
    chmodSync(poison, 0o755);
    const env = candidateCliEnv({ BUN_BIN: poison });
    expect(
      env.BUN_BIN,
      'the candidate environment scrubs the interpreter override'
    ).toBeUndefined();
    const refusal = await runHolo(['migrate', 'parity'], env);
    expect(refusal.code, 'the candidate CLI refused before the network').toBe(2);
    expect(`${refusal.stdout}${refusal.stderr}`.includes(PRODUCTION_REFUSAL)).toBe(true);
    expect(existsSync(marker), 'the alternate launcher was never invoked').toBe(false);
  });

  it('reports a failed ordinary seed without its output', () => {
    const token = e2eDerivedShareToken(11);
    const child = spawnSync(
      process.execPath,
      ['-e', 'process.stdin.pipe(process.stdout); process.exitCode = 9'],
      { input: token, encoding: 'utf8' }
    );
    expect(
      child.stdout.includes(token),
      'the real child emitted an ordinary default-seed token'
    ).toBe(true);
    const message = failureOf(() =>
      acceptSetup('seed:e2e', {
        code: child.status,
        signal: child.signal,
        stdout: child.stdout,
        stderr: child.stderr,
      })
    );
    expect(message === 'seed:e2e exited 9', 'only the stage and exit may escape').toBe(true);
    expect(message.includes(token), 'the failure carries no child content').toBe(false);
    writeFileSync(sink, message);
    expect(readFileSync(sink, 'utf8').includes(token), 'the emitted report is value-free').toBe(
      false
    );
  });

  it('reports invalid success reports without child content', () => {
    const token = e2eDerivedShareToken(11);
    const log = `the default seed wrote ${token}`;
    for (const [label, stdout, expected] of [
      ['malformed', '{not json', 'seed:e2e printed no readable JSON document'],
      [
        'refused',
        JSON.stringify({ ok: false, documents: 19, log }),
        'seed:e2e did not report success',
      ],
      [
        'wrong count',
        JSON.stringify({ ok: true, documents: 999, log }),
        'seed:e2e did not report 19 documents',
      ],
      ['not an object', '[]', 'seed:e2e printed no seed report'],
    ] as const) {
      const message = failureOf(() => seedReport(stdout));
      expect(message, label).toBe(expected);
      expect(message.includes(token), 'an invalid report discloses nothing').toBe(false);
    }
  });

  it('translates a real start failure and a real setup exception without content', async () => {
    // A real start failure: the OS refuses to start the candidate CLI in a
    // directory that does not exist, so there is no exit code at all.
    const refused = spawnSync(HOLO, ['db:migrate'], {
      cwd: join(scratchRoot, 'no-such-working-directory'),
      env: candidateCliEnv(),
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(refused.status, 'the OS produced no exit code').toBe(null);
    expect(String(refused.stdout ?? ''), 'a child that never started produces nothing').toBe('');
    expect(String(refused.stderr ?? ''), 'a child that never started produces nothing').toBe('');
    const message = failureOf(() =>
      acceptSetup('db:migrate', {
        code: refused.status,
        signal: refused.signal,
        stdout: refused.stdout ?? '',
        stderr: refused.stderr ?? '',
      })
    );
    expect(message, 'only the fixed stage escapes').toBe('db:migrate failed without an exit code');

    // A real setup exception whose raw message carries a seed token.
    const token = e2eDerivedShareToken(11);
    const translated = await failureOfAsync(() =>
      atStage('local scratch directory', async () => {
        throw new Error(`open failed for a row holding ${token}`);
      })
    );
    expect(translated, 'the stage is the whole report').toBe('local scratch directory failed');
    expect(translated.includes(token), 'no cause travels').toBe(false);
  });

  it('refuses a leaked value on stdout alone', () => {
    const token = e2eDerivedShareToken(11);
    const message = failureOf(() =>
      acceptInventoryRead(
        { code: 0, stdout: `share tokens 1\n${token}\n`, stderr: '' },
        'controlled inventory'
      )
    );
    expect(message).toBe(
      'controlled inventory stdout: refused to release a capture that may disclose a protected value'
    );
    expect(message.includes(token)).toBe(false);
  });

  it('refuses a leaked value on stderr alone', () => {
    const token = e2eDerivedShareToken(11);
    const message = failureOf(() =>
      acceptInventoryRead(
        { code: 0, stdout: 'Nothing was changed.\n', stderr: `${token}\n` },
        'controlled inventory'
      )
    );
    expect(message).toBe(
      'controlled inventory stderr: refused to release a capture that may disclose a protected value'
    );
    expect(message.includes(token)).toBe(false);
  });

  it('inspects both streams on a non-zero inventory exit', () => {
    const token = e2eDerivedShareToken(11);
    // A failing child that leaks on stdout is refused for the leak, not reported
    // as `exited 2` — the streams are inspected before the exit is reported.
    const dirtyStdout = failureOf(() =>
      acceptInventoryRead(
        { code: 2, stdout: `${token}\n`, stderr: 'no dial tcp' },
        'controlled inventory'
      )
    );
    expect(dirtyStdout).toBe(
      'controlled inventory stdout: refused to release a capture that may disclose a protected value'
    );
    // The same on stderr alone, with a clean stdout.
    const dirtyStderr = failureOf(() =>
      acceptInventoryRead(
        {
          code: 2,
          stdout: 'source: postgres://postgres@127.0.0.1:1/holocron_test_x (read now)\n',
          stderr: `${token}\n`,
        },
        'controlled inventory'
      )
    );
    expect(dirtyStderr).toBe(
      'controlled inventory stderr: refused to release a capture that may disclose a protected value'
    );
    // A clean failing read reports a value-free stage and exit.
    const clean = failureOf(() =>
      acceptInventoryRead({ code: 2, stdout: '', stderr: 'no dial tcp' }, 'controlled inventory')
    );
    expect(clean).toBe('controlled inventory: exited 2');
    expect(dirtyStdout.includes(token)).toBe(false);
    expect(dirtyStderr.includes(token)).toBe(false);
  });

  it('refuses an escaped value through the real JSON read-and-publish path', () => {
    const token = e2eDerivedShareToken(11);
    const escaped = escapedJson({ note: token });
    // A real child, piped exactly as the lane's child is.
    const child = pipeJson(escaped);
    const printed = child.stdout;
    expect(printed.includes(token), 'the raw bytes hide the value').toBe(false);
    expect(printed.includes('\\u00'), 'and hide it behind escapes').toBe(true);
    // The stream check alone would release these bytes: only decoding finds it.
    expect(unsafeCapture(printed), 'the raw bytes pass the stream check').toBe(false);

    const published = join(scratchRoot, 'json-published', 'read.json');
    const message = failureOf(() =>
      publishJsonRead(
        published,
        acceptInventoryJsonRead(
          { code: 0, stdout: printed, stderr: String(child.stderr ?? '') },
          'controlled inventory --json'
        )
      )
    );
    expect(message).toBe(
      'controlled inventory --json (decoded): refused to release a capture that may disclose a protected value'
    );
    expect(message.includes(token), 'the refusal carries no value').toBe(false);
    expect(existsSync(published), 'the sink stays untouched').toBe(false);
  });

  it('refuses a token that only appears after a JSON document is decoded', () => {
    const token = e2eDerivedShareToken(11);
    const escaped = escapedJson({ note: token });
    // The raw bytes pass the stream check; only decoding reveals the value.
    expect(() => assertSafeCapture(escaped, 'controlled inventory stdout')).not.toThrow();
    const message = failureOf(() =>
      jsonCapture({ stdout: escaped }, 'controlled inventory --json')
    );
    expect(message).toBe(
      'controlled inventory --json (decoded): refused to release a capture that may disclose a protected value'
    );
    expect(message.includes(token)).toBe(false);
  });

  it('protects bare and named numeric credentials without refusing typed counts', () => {
    registerCredentialValues({ FIX_RH04_SHORT_PASSWORD: '42' });
    // The same bytes in an ordinary report are a count, not a credential.
    const human = [
      'What will move',
      ...MOVING_LABELS.map((label) => `  ${label} ${label === 'documents' ? 42 : 1}`),
      'Nothing was changed.',
    ].join('\n');
    expect(() => acceptInventoryRead(pipeJson(human), 'clean count')).not.toThrow();
    const typed = pipeJson(JSON.stringify({ will_move: [{ label: 'documents', rows: 42 }] }));
    const path = join(scratchRoot, 'typed-count.json');
    publishJsonRead(path, acceptInventoryJsonRead(typed, 'clean count'));
    expect(JSON.parse(readFileSync(path, 'utf8')).document.will_move[0].rows === 42).toBe(true);
    for (const text of [
      'unlabelled result: 42',
      'arbitrary text: "rows":42,',
      'FIX_RH04_SHORT_PASSWORD=42',
      '{"FIX_RH04_SHORT_PASSWORD": "42"}',
      'postgres://user@127.0.0.1:5432/holocron_test_x?FIX_RH04_SHORT_PASSWORD=42',
    ]) {
      const message = failureOf(() => assertSafeCapture(text, 'controlled credential'));
      expect(message, 'a named short credential is refused').toBe(
        'controlled credential: refused to release a capture that may disclose a protected value'
      );
      expect(message.includes('42'), 'the refusal carries no value').toBe(false);
    }
  });

  it('refuses a credential-bearing URL component and a secret-named field', () => {
    for (const text of [
      'postgres://postgres:hunter2@127.0.0.1:5432/holocron_test_x',
      'https://example.test/read?access_token=opaque-value',
      '{"share_token": "opaque-value"}',
      'Authorization: Bearer opaque-value',
    ]) {
      const message = failureOf(() => assertSafeCapture(text, 'controlled shape'));
      expect(message, 'a credential shape is refused').toBe(
        'controlled shape: refused to release a capture that may disclose a protected value'
      );
    }
    // The expected password-free source line and the ordinary label still pass.
    for (const text of [
      'source: postgres://postgres@127.0.0.1:55432/holocron_test_clean (read 2026-11-22T00:00:00Z)',
      'share tokens 19 (the public links in circulation; all 19 are live)',
      'documents 200 (where each document came from)',
    ]) {
      expect(() => assertSafeCapture(text, 'ordinary text'), text).not.toThrow();
    }
  });

  it('refuses a contaminated observation without creating or replacing evidence', () => {
    const token = e2eDerivedShareToken(11);
    mkdirSync(dirname(sentinelArtifact), { recursive: true });
    writeFileSync(sentinelArtifact, 'sentinel\n');
    // A value deep in the document, a token used as a key, and a nested array.
    for (const contaminated of [
      { flow: 'FLOW-MIGR01-inventory-before-move', counts: { note: token } },
      { flow: 'FLOW-MIGR01-inventory-before-move', counts: { [token]: 5 } },
      { flow: 'FLOW-MIGR01-inventory-before-move', rows: [{ nested: [token] }] },
    ]) {
      const message = failureOf(() => writeEvidenceFile(missingArtifact, contaminated));
      expect(message).toBe(
        'flow artifact (decoded): refused to release a capture that may disclose a protected value'
      );
      expect(message.includes(token), 'the refusal carries no value').toBe(false);
      expect(existsSync(missingArtifact), 'no evidence file was created').toBe(false);
      const replaced = failureOf(() => writeEvidenceFile(sentinelArtifact, contaminated));
      expect(replaced).toBe(message);
      expect(readFileSync(sentinelArtifact, 'utf8'), 'the existing file was not replaced').toBe(
        'sentinel\n'
      );
    }
  });

  it('checks an observation as decoded values and again as serialized bytes', () => {
    // A serializer can introduce content that did not exist in the decoded object.
    const paired = { toJSON: () => ({ client_secret: 'serialization-only-control' }) };
    expect(() => assertSafeDecoded(paired, 'controlled observation')).not.toThrow();
    const message = failureOf(() => serializedEvidence(paired));
    expect(message).toBe(
      'flow artifact: refused to release a capture that may disclose a protected value'
    );
    const target = join(scratchRoot, 'paired', 'FLOW-MIGR01-inventory-before-move.json');
    expect(failureOf(() => writeEvidenceFile(target, paired))).toBe(message);
    expect(existsSync(target), 'no evidence file was created').toBe(false);
  });

  it('releases a clean capture, keeps ordinary labels, and writes a clean observation', () => {
    const cleanHuman = [
      'source: postgres://postgres@127.0.0.1:55432/holocron_test_clean (read 2026-11-22T00:00:00Z)',
      'What will move',
      '  documents 0',
      '  sources 0',
      '  passages 0',
      '  attachments 0',
      '  file objects 0 — 0 B (0 bytes); bytes found for 0 of 0',
      '  share tokens 0 (the public links in circulation; all 0 are live)',
      'Nothing was changed.',
      '',
    ].join('\n');
    expect(() =>
      acceptInventoryRead({ code: 0, stdout: cleanHuman, stderr: '' }, 'clean inventory')
    ).not.toThrow();
    const cleanJson = {
      will_move: MOVING_LABELS.map((label) => ({ label, rows: 0 })),
      changed: false,
    };
    const parsed = jsonCapture(
      { stdout: `${JSON.stringify(cleanJson)}\n` },
      'clean inventory --json (decoded)'
    );
    expect(jsonMovingCounts(parsed).documents).toBe(0);
    // The same clean read through the real publish path writes a readable sink.
    const published = join(scratchRoot, 'clean-published.json');
    publishJsonRead(
      published,
      acceptInventoryJsonRead(
        { code: 0, stdout: `${JSON.stringify(cleanJson)}\n`, stderr: '' },
        'clean inventory --json'
      )
    );
    const written = JSON.parse(readFileSync(published, 'utf8')) as {
      exit_code: number;
      document: { will_move: unknown[] };
    };
    expect(written.exit_code).toBe(0);
    expect(written.document.will_move).toHaveLength(MOVING_LABELS.length);
    writeEvidenceFile(missingArtifact, {
      flow: 'FLOW-MIGR01-inventory-before-move',
      counts: { documents: '0' },
    });
    expect(JSON.parse(readFileSync(missingArtifact, 'utf8')).counts.documents).toBe('0');
  });

  it('refuses a bare URL password in the output of the very child given that URL', async () => {
    const args = ['--help'];
    const clean = await runHolo(args);
    expect(unsafeCapture(clean.stdout) || unsafeCapture(clean.stderr), 'clean reference').toBe(
      false
    );
    const word = ['db:migrate', 'seed:e2e'].find(
      (item) => clean.stdout.includes(item) || clean.stderr.includes(item)
    );
    if (!word) throw new Error('the real CLI did not print a known control word');
    const url = new URL('https://reader@localhost.invalid/');
    url.password = word;
    const additions = [word, url.password].filter((value) => !PROTECTED_VALUES.has(value));
    try {
      const child = await runHolo(args, { ...candidateCliEnv(), FIX_RH04_ENDPOINT: url.href });
      const stream = child.stdout.includes(word) ? 'stdout' : 'stderr';
      expect(child[stream].includes(word), 'the same CLI emitted the bare component').toBe(true);
      const message = failureOf(() => acceptInventoryRead(child, 'actual URL'));
      expect(
        message ===
          `actual URL ${stream}: refused to release a capture that may disclose a protected value`
      ).toBe(true);
    } finally {
      // Only these synthetic control words are local to this case. Inherited
      // values and real fixture credentials remain protected for every child.
      for (const addition of additions) PROTECTED_VALUES.delete(addition);
    }
  });

  it('refuses the actual pipe of a CLI carrying a short credential override', async () => {
    // Choose a harmless word the real CLI prints. Only the second child
    // receives it as a credential; neither its argv nor its program changes.
    const args = ['--help'];
    const before = await runHolo(args);
    const word = ['db:migrate', 'seed:e2e', 'migrate', 'usage', 'Usage', 'unknown'].find(
      (candidate) => before.stdout.includes(candidate) || before.stderr.includes(candidate)
    );
    if (!word) throw new Error('the real CLI did not print a known control word');
    expect(unsafeCapture(before.stdout) || unsafeCapture(before.stderr), 'clean reference').toBe(
      false
    );
    const run = await runHolo(args, { ...candidateCliEnv(), FIX_RH04_CHILD_PASSWORD: word });
    const stream = run.stdout.includes(word) ? 'stdout' : 'stderr';
    expect(run[stream].includes(word), 'that actual child emitted the control word').toBe(true);
    const file = join(scratchRoot, 'actual-child.json');
    const result = failureOf(() => publishJsonRead(file, acceptInventoryJsonRead(run, 'actual')));
    expect(
      result ===
        `actual ${stream}: refused to release a capture that may disclose a protected value`
    ).toBe(true);
    expect(existsSync(file)).toBe(false);
  });
});
