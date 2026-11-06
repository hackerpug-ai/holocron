/**
 * HIVE-004 — the hive's operator CLI as a subprocess, for one private world.
 *
 * `holoHive()` spawns the real `<repo root>/bin/holo hive …args` — the same
 * entrypoint an operator runs — with the test's own `HOLO_HIVE_HOST` and the
 * world's `HOLO_HIVE_HOME`, and returns the process's status, stdout and stderr.
 *
 * Three things it deliberately does not do:
 *
 * - It imports no product module: the CLI is started as a process, so a test
 *   cannot accidentally assert against a re-implementation of the command.
 * - It names no machine: the host is the environment's `HOLO_HIVE_HOST`, and an
 *   unset one is the named failure below. A caller that passes
 *   `{ HOLO_HIVE_HOST: undefined }` removes the key on purpose — that is how a
 *   test runs a verb on a machine where the hive's host was never set.
 * - It resolves the repository from `import.meta.url`, never from `process.cwd()`,
 *   and starts the CLI from the OS temp directory: `bin/holo` finds its own root
 *   from its real path, so the checkout it runs is this repository wherever the
 *   caller stands.
 */
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
/** tests/integration/hive/harness → the repository root. */
const REPO_ROOT = resolve(HERE, '../../../../../..');
const HOLO_BIN = join(REPO_ROOT, 'bin', 'holo');

/** A hive verb may boot, seed and deliver; the CLI gets the same budget it gives itself. */
const DEFAULT_TIMEOUT_MS = 25 * 60_000;
const MAX_BUFFER = 32 * 1024 * 1024;

export interface HoloHiveOptions {
  /** The private world's home, exported as `HOLO_HIVE_HOME`. */
  readonly home: string;
  /** Extra environment entries; `undefined` deletes a key the parent had. */
  readonly env?: Record<string, string | undefined>;
  /** What the verb reads on stdin. */
  readonly input?: string;
  /** How long the verb gets before it is a failure, not a slow hive. */
  readonly timeoutMs?: number;
}

export interface HoloHiveResult {
  /** The process exit code; -1 when it never started. */
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * Runs `bin/holo hive …args` for one private world.
 *
 * @throws Error `PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set` when the
 *   test's own environment has no host and the caller did not remove the key.
 */
export function holoHive(args: readonly string[], options: HoloHiveOptions): HoloHiveResult {
  const overrides = options.env ?? {};
  const callerClearsHost =
    Object.hasOwn(overrides, 'HOLO_HIVE_HOST') && overrides.HOLO_HIVE_HOST === undefined;

  const env: NodeJS.ProcessEnv = { ...process.env };
  if (!callerClearsHost) {
    const host = (env.HOLO_HIVE_HOST ?? '').trim();
    if (host === '') {
      throw new Error('PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set');
    }
    env.HOLO_HIVE_HOST = host;
  }
  env.HOLO_HIVE_HOME = options.home;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }

  const result = spawnSync(HOLO_BIN, ['hive', ...args], {
    cwd: tmpdir(),
    encoding: 'utf8',
    env,
    input: options.input,
    maxBuffer: MAX_BUFFER,
    timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });

  const stderr = result.stderr ?? '';
  const error = result.error === undefined ? '' : result.error.message;
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: error === '' ? stderr : `${stderr}${stderr === '' ? '' : '\n'}${error}`,
  };
}
