/**
 * CLI-102 — the CLI lane's two helpers.
 *
 * `holo()` runs the operator CLI, and `d1Rows()` reads the local D1 the CLI and
 * the door share. Both are real, both are found from this file's own location:
 *
 * - The repository is resolved from `import.meta.url`, never from
 *   `process.cwd()`. A test that ran `bin/holo` relative to its working
 *   directory would start nothing whenever the caller stands outside the
 *   checkout, and the empty stdout would look like a CLI bug.
 * - `holo()` spawns `bin/holo` from an argv array (no shell string) with the
 *   caller's working directory kept, and passes `HOLO_ARCHIVE_PERSIST_TO` so the
 *   CLI talks to the same run-scoped archive the test booted.
 * - `d1Rows()` runs the pinned `wrangler d1 execute … --json` against exactly
 *   that `--persist-to` directory and returns the rows. It refuses every
 *   statement that does not start with `SELECT`: measured on wrangler 4.127.1, a
 *   local `DROP TABLE` exits 0 and really drops the table, so this guard — not
 *   the database — is what makes the helper read-only.
 *
 * Neither helper can return a canned result: `holo()` starts a process and
 * `d1Rows()` parses whatever wrangler printed.
 *
 * This file owns no local-archive function and no door boot. Those are DOOR-016's
 * `createLocalArchive()` and `startDoor()` in `./door-harness` (fusion ruling F4).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');
const WRANGLER_CONFIG = path.join(ARCHIVE_DIR, 'wrangler.jsonc');
const HOLO_BIN = path.join(REPO_ROOT, 'bin', 'holo');

/** How long a CLI invocation gets before it is a failure, not a slow machine. */
const CLI_TIMEOUT_MS = 180_000;
/** How long one D1 statement gets. A local query is milliseconds; a hang is a bug. */
const D1_TIMEOUT_MS = 60_000;

export interface HoloOptions {
  /** The run-scoped archive directory, exported as `HOLO_ARCHIVE_PERSIST_TO`. */
  readonly persistTo?: string;
  /** Extra environment entries; `undefined` deletes a key the parent had. */
  readonly env?: Record<string, string | undefined>;
  /** The working directory, kept by `bin/holo`. Defaults to the OS temp directory. */
  readonly cwd?: string;
}

export interface HoloResult {
  /** The process exit code; -1 when it never started. */
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** One row as wrangler printed it: column name to value. */
export type D1Row = Record<string, unknown>;

interface D1ExecuteAnswer {
  readonly results?: unknown;
  readonly success?: boolean;
  readonly error?: string;
}

interface RawWranglerConfig {
  d1_databases?: Array<{ binding?: string }>;
}

/**
 * `wrangler.jsonc` is JSONC. The package keeps its comments on their own lines
 * and never uses block comments, so dropping `//`-prefixed lines and trailing
 * commas is enough — the `https://` inside a var value survives.
 */
function d1Binding(): string {
  const stripped = readFileSync(WRANGLER_CONFIG, 'utf8')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  const binding = (JSON.parse(stripped) as RawWranglerConfig).d1_databases?.[0]?.binding;
  if (binding === undefined || binding === '') {
    throw new Error(`${WRANGLER_CONFIG} must name a D1 binding`);
  }
  return binding;
}

/**
 * The pinned wrangler: the package's own install when it has one, the
 * workspace-hoisted `node_modules/.bin/wrangler` otherwise. Either way it is the
 * version that ran.
 */
function wranglerBin(): string {
  const local = path.join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

/**
 * Runs the operator CLI.
 *
 * `bin/holo` is the same entrypoint an operator installs on PATH. It resolves
 * its own root from its real path, so the checkout it runs is this repository
 * no matter which directory the caller stands in — which is exactly what the
 * default `cwd` (the OS temp directory) proves.
 */
export function holo(args: readonly string[], options: HoloOptions = {}): HoloResult {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (options.persistTo !== undefined) env.HOLO_ARCHIVE_PERSIST_TO = options.persistTo;
  for (const [key, value] of Object.entries(options.env ?? {})) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }

  const result = spawnSync(HOLO_BIN, [...args], {
    cwd: options.cwd ?? tmpdir(),
    encoding: 'utf8',
    env,
    timeout: CLI_TIMEOUT_MS,
  });

  const stderr = result.stderr ?? '';
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: result.error === undefined ? stderr : `${stderr}${result.error.message}`,
  };
}

/**
 * The rows of one `SELECT` read from the run's local D1.
 *
 * Read-only by construction: a statement that does not start with `SELECT` is
 * refused before wrangler is started, so no `DROP`, `INSERT`, `UPDATE` or
 * `DELETE` can reach the database through this helper.
 */
export function d1Rows(persistTo: string, sql: string): D1Row[] {
  if (!/^\s*SELECT\b/i.test(sql)) {
    throw new Error(
      `d1Rows is read-only and refuses a statement that does not start with SELECT: ${sql}`
    );
  }

  const result = spawnSync(
    wranglerBin(),
    [
      'd1',
      'execute',
      d1Binding(),
      '--local',
      '--persist-to',
      persistTo,
      '--json',
      '--command',
      sql,
    ],
    {
      cwd: ARCHIVE_DIR,
      encoding: 'utf8',
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      timeout: D1_TIMEOUT_MS,
    }
  );

  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  if (result.status !== 0) {
    throw new Error(
      `wrangler d1 execute exited ${String(result.status)} for ${sql}\n${stdout}${stderr}${result.error?.message ?? ''}`
    );
  }

  const answers = parseAnswers(stdout, sql);
  const first = answers[0];
  if (first === undefined) {
    throw new Error(`wrangler d1 execute printed no answer for ${sql}\n${stdout}${stderr}`);
  }
  if (first.success === false) {
    throw new Error(`wrangler d1 execute reported a failure for ${sql}: ${String(first.error)}`);
  }
  if (!Array.isArray(first.results)) {
    throw new Error(`wrangler d1 execute printed no results array for ${sql}\n${stdout}`);
  }
  return first.results as D1Row[];
}

/**
 * Reads the `[{ results, success, meta }]` array `--json` prints.
 *
 * A direct parse is the normal path. Wrangler writes its decorative lines to
 * stderr, but a future version that mixes them into stdout would otherwise turn
 * every read into a parse error, so the fallback narrows to the outermost
 * bracket pair rather than inventing a value.
 */
function parseAnswers(stdout: string, sql: string): D1ExecuteAnswer[] {
  try {
    const parsed = JSON.parse(stdout) as unknown;
    if (Array.isArray(parsed)) return parsed as D1ExecuteAnswer[];
  } catch {
    // Fall through to the bracketed slice below.
  }
  const start = stdout.indexOf('[');
  const end = stdout.lastIndexOf(']');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(stdout.slice(start, end + 1)) as unknown;
      if (Array.isArray(parsed)) return parsed as D1ExecuteAnswer[];
    } catch {
      // Fall through to the thrown error.
    }
  }
  throw new Error(`wrangler d1 execute printed no JSON answer for ${sql}\n${stdout}`);
}
