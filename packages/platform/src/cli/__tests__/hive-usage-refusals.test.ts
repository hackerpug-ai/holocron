/**
 * `holo hive` usage refusals — the rows of the group's failure table that no
 * existing test pins.
 *
 * Two shapes, because two files own them:
 *
 *   the group (`hive.ts`)      one single-line object `{"error": "usage"}` on
 *                              stdout, the headline plus the usage block on
 *                              stderr, exit 2 — for a verb it does not have and
 *                              for a flag a verb does not take; `--help` prints
 *                              the same block on stdout, nothing on stderr, exit 0
 *   the verb (`hive-run.ts`)   its own two-key object on stdout, one line on
 *                              stderr as `<detail>; <USAGE>`, exit 2
 *
 * Every case spawns the real entrypoint with `HOLO_HIVE_HOST` and
 * `HOLO_HIVE_HOME` removed from the child's environment. For the group's own
 * refusals that is the whole point: the verb and its flags are checked before
 * the host setting is read, so no machine can be named or contacted — and the
 * assertions say so by requiring that neither stream carries a `host_not_set`
 * failure. (The usage block's own Settings prose does name the setting.)
 *
 * The `run` cases set the host to a name Herdr cannot know, because the
 * dispatcher does read `HOLO_HIVE_HOST` before it loads the verb's module: with
 * the setting removed the group answers `host_not_set` instead, and the verb's
 * own checks are never reached. The refusal itself returns before any transport
 * call, which is why the answer stays exactly the two keys below.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

type HoloRun = {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
};

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
const HOLO_CLI = resolve(REPO_ROOT, 'packages/platform/src/cli/holo.ts');
const BUN_CANDIDATE = resolve(homedir(), '.bun/bin/bun');
/** Same resolution as the other CLI suites: prefer the operator's bun over a PATH lookup. */
const BUN_BIN = process.env.BUN_BIN ?? (existsSync(BUN_CANDIDATE) ? BUN_CANDIDATE : 'bun');

/** A machine name Herdr does not know; no `run` usage case ever reaches it. */
const UNREACHABLE_HOST = 'hive-usage-refusals.test';

/** `hive.ts`'s `USAGE_HEADLINE`, the one line after `holo hive: usage: `. */
const GROUP_USAGE_HEADLINE =
  'holo hive <start | stop | status [--json] | deliveries [--json] | run "<topic>" | --enqueue "<topic>" | --wait <localRunId>>';

/** `hive.ts`'s `USAGE_LINES`, joined the way `refuseUsage` and the help branch write them. */
const GROUP_USAGE_BLOCK = `holo hive — Fulcrum's hive on its own host

Usage:
  holo hive start
  holo hive stop
  holo hive status [--json]
  holo hive deliveries [--json]
  holo hive run "<topic>" | --enqueue "<topic>" | --wait <localRunId>

Settings:
  HOLO_HIVE_HOST   the hive host's Herdr machine name, or local on the host itself;
                   no default, so an unset one answers host_not_set
  HOLO_HIVE_HOME   the hive's home on that host (default ~/fulcrum)`;

/** `hive-run.ts`'s `USAGE`, the sentence every one of its refusals ends with. */
const RUN_USAGE =
  "holo hive run '<topic>' | --enqueue '<topic>' | --wait <localRunId> [--within <s>]";

/** `usage()` prints its object with `JSON.stringify(value, null, 2)`, keys in this order. */
const RUN_USAGE_OBJECT = `{
  "error": "usage",
  "usage": "${RUN_USAGE}"
}
`;

function runHolo(args: string[], overrides: Record<string, string | undefined> = {}): HoloRun {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOLO_HIVE_HOST: undefined,
    HOLO_HIVE_HOME: undefined,
    ...overrides,
  };
  for (const key of Object.keys(env)) {
    if (env[key] === undefined) delete env[key];
  }

  const result = spawnSync(BUN_BIN, [HOLO_CLI, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    env,
    timeout: 30_000,
  });
  expect(result.error, `spawn ${BUN_BIN} ${HOLO_CLI} ${args.join(' ')}`).toBeUndefined();
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

describe('holo hive — the group refuses what it cannot parse, before it names a host', () => {
  it.each([
    { label: 'an unknown verb', args: ['hive', 'bogus'] },
    { label: 'a flag start does not take', args: ['hive', 'start', '--json'] },
  ])('$label', ({ args }) => {
    const result = runHolo(args);

    expect(result.status, result.stderr).toBe(2);
    expect(result.stdout).toBe('{"error": "usage"}\n');
    expect(result.stderr).toBe(`holo hive: usage: ${GROUP_USAGE_HEADLINE}\n${GROUP_USAGE_BLOCK}\n`);
    expect(Object.keys(JSON.parse(result.stdout))).toEqual(['error']);
    // The block's own Settings prose names `host_not_set`; a failure would be the
    // object's `"error"` value or a `holo hive: host_not_set:` line, and neither is here.
    expect(result.stdout).not.toContain('"host_not_set"');
    expect(result.stderr).not.toMatch(/^holo hive: host_not_set:/m);
  });

  it('--help prints the usage block on stdout and nothing on stderr', () => {
    const result = runHolo(['hive', '--help']);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(`${GROUP_USAGE_BLOCK}\n`);
    expect(result.stderr).toBe('');
  });
});

describe('holo hive run — the verb refuses an invocation it cannot honour, without a host call', () => {
  it.each([
    { label: 'no topic', args: ['hive', 'run'], detail: 'a topic is required' },
    {
      label: 'a wait id that is not a run id',
      args: ['hive', 'run', '--wait', 'notauuid'],
      detail: '--wait needs a run id',
    },
    {
      label: 'a wait window beyond the bound',
      args: ['hive', 'run', '--wait', '00000000-0000-4000-8000-000000000000', '--within', '999'],
      detail: '--within is 1 to 300 seconds',
    },
  ])('$label', ({ args, detail }) => {
    const result = runHolo(args, { HOLO_HIVE_HOST: UNREACHABLE_HOST });

    expect(result.status, result.stderr).toBe(2);
    expect(result.stdout).toBe(RUN_USAGE_OBJECT);
    expect(JSON.parse(result.stdout)).toEqual({ error: 'usage', usage: RUN_USAGE });
    expect(Object.keys(JSON.parse(result.stdout))).toEqual(['error', 'usage']);
    expect(result.stderr).toBe(`holo hive: usage: ${detail}; ${RUN_USAGE}\n`);
  });
});
