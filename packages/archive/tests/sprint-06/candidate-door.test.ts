/**
 * DPRB-002 — an archive candidate's door is judged on its own version URL by a
 * real MCP client before it may take traffic.
 *
 * Every case drives real services and nothing here is mocked or skipped:
 *
 * - `pnpm -C packages/archive exec wrangler versions upload --env preview`
 *   uploads a never-deployed version of `holocron-archive-preview` and prints
 *   the Version Preview URL Cloudflare serves that one version at;
 * - `bin/holo clients issue|revoke … --env preview` (through `holo()` from
 *   `tests/harness/holo-cli.ts`) mints and kills the run's own read-only client;
 * - `pnpm -C packages/archive run check:candidate-door <url>` runs the operator
 *   command under test, which drives the official MCP SDK client against that
 *   version.
 *
 * What the cases refuse to accept:
 *
 * - a check that only asks whether the URL answers: the broken candidate
 *   answers 500 and the stale one answers 401, so both would pass;
 * - a check with no catalog comparison: the stale Sprint 01 version would pass;
 * - a check that exits 0 with a warning on any failure;
 * - an upload that took traffic: the preview Worker's `(100%)` version id is
 *   read before the uploads and again after the checks, and the two must match.
 *
 * The expected tool count is read from THIS checkout's `catalog.ts` and
 * `dispositions.ts`, never from a literal, so the assertion states what the
 * candidate was built from.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { catalog } from '../../src/door/catalog';
import { dispositions } from '../../src/door/dispositions';
import { holo } from '../harness/holo-cli';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');

/** The preview environment every proof uploads to and issues keys in. */
const PREVIEW_ENV = 'preview';

/** The Sprint 01 preview version whose door predates TOOL-001's dispositions. */
const STALE_VERSION_ID = 'f60ab3fc-754b-42af-a367-cdf0bc7e3100';

/** Its own Version Preview URL, the address the stale case is judged on. */
const STALE_VERSION_URL = 'https://f60ab3fc-holocron-archive-preview.justin-d51.workers.dev/mcp';

/** The one command the AC names, and the line the gate steps quote. */
const PASS_LINE = 'candidate door: PASS';
const FAIL_LINE = 'candidate door: FAIL';

/** Where a version upload prints the two ids this file reads. */
const VERSION_ID_PREFIX = 'Worker Version ID:';
const PREVIEW_URL_PREFIX = 'Version Preview URL:';

/** The preview Worker a Version Preview URL names. */
const PREVIEW_WORKER_HOST =
  /^https:\/\/[0-9a-f]{8}-holocron-archive-preview\.justin-d51\.workers\.dev$/;

/** A 36-character UUID: the only shape a version id has. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** ANSI escapes, built without a control character in the source. */
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/** A `holo_` secret: no log line this file reads may hold one. */
const SECRET_SHAPE = /holo_[A-Za-z0-9_-]{8,}/;

/** One uploaded, never-deployed candidate version. */
interface Candidate {
  readonly versionId: string;
  readonly previewUrl: string;
}

/** One finished subprocess: its exit code and both streams, never a throw. */
interface RunResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * The pinned wrangler: the package's own install when it has one, then the
 * first `node_modules/.bin/wrangler` on the way up from this package. A
 * worktree keeps its dependencies in the checkout above it, and the version
 * that answered is the one the evidence records.
 */
function findWranglerBin(): string {
  let current = PACKAGE_DIR;
  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = path.join(current, 'node_modules', '.bin', 'wrangler');
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(`no node_modules/.bin/wrangler found above ${PACKAGE_DIR}`);
}

const WRANGLER_BIN = findWranglerBin();

/** How long one wrangler CLI call gets before it is a failure, not a slow account. */
const WRANGLER_TIMEOUT_MS = 240_000;

/** How long one check run gets. It makes five requests; a hang is a bug. */
const CHECK_TIMEOUT_MS = 180_000;

/** Runs one real command from an argv array and returns its streams, never throwing. */
function run(
  file: string,
  args: readonly string[],
  options: { readonly cwd?: string; readonly env?: NodeJS.ProcessEnv } = {}
): RunResult {
  const result = spawnSync(file, [...args], {
    cwd: options.cwd ?? PACKAGE_DIR,
    encoding: 'utf8',
    env: options.env ?? { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
    timeout: WRANGLER_TIMEOUT_MS,
  });
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

/** Runs one wrangler subcommand against the preview stack. */
function wrangler(args: readonly string[]): RunResult {
  return run(WRANGLER_BIN, [...args, '--env', PREVIEW_ENV]);
}

/**
 * The version id the preview Worker answers all traffic with right now.
 *
 * `deployments list --env preview --json` prints oldest first, so the newest
 * deployment is the last entry; its `percentage: 100` version is the one taking
 * traffic. A candidate upload must never change it.
 */
function activePreviewVersion(): string {
  const listed = wrangler(['deployments', 'list', '--json']);
  expect(
    listed.status,
    `wrangler deployments list --env ${PREVIEW_ENV} exited ${listed.status}\n${listed.stdout}${listed.stderr}`
  ).toBe(0);

  const deployments = JSON.parse(listed.stdout) as Array<{
    versions?: Array<{ version_id?: string; percentage?: number }>;
  }>;
  const newest = deployments.at(-1);
  const active = newest?.versions?.find((version) => version.percentage === 100)?.version_id;
  expect(
    active,
    `no (100%) version in the newest preview deployment:\n${listed.stdout}`
  ).toBeDefined();
  if (active === undefined) throw new Error('unreachable: the active version was undefined');
  expect(active).toMatch(UUID);
  return active;
}

/** The value that follows `prefix` on its own line, stripped of ANSI escapes. */
function lineValue(output: string, prefix: string): string | null {
  const plain = output.replace(ANSI_ESCAPE, '');
  const line = plain
    .split('\n')
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate.startsWith(prefix));
  return line === undefined ? null : line.slice(prefix.length).trim();
}

/**
 * Uploads one never-deployed candidate version to the preview Worker through
 * the pinned wrangler and reads the Version Preview URL Cloudflare serves that
 * exact version at. Nothing is deployed: `versions upload` publishes a version,
 * and only `versions deploy` gives it traffic.
 */
function uploadCandidate(options: {
  readonly tag: string;
  readonly message: string;
  readonly vars?: readonly string[];
}): Candidate {
  const vars = (options.vars ?? []).flatMap((value) => ['--var', value]);
  const uploaded = wrangler([
    'versions',
    'upload',
    '--tag',
    options.tag,
    '--message',
    options.message,
    ...vars,
  ]);
  expect(
    uploaded.status,
    `wrangler versions upload --tag ${options.tag} exited ${uploaded.status}\n${uploaded.stdout}${uploaded.stderr}`
  ).toBe(0);

  const versionId = lineValue(uploaded.stdout, VERSION_ID_PREFIX);
  expect(
    versionId,
    `the upload printed no "${VERSION_ID_PREFIX}" line\n${uploaded.stdout}${uploaded.stderr}`
  ).not.toBeNull();
  const previewUrl = lineValue(uploaded.stdout, PREVIEW_URL_PREFIX);
  expect(
    previewUrl,
    `the upload printed no "${PREVIEW_URL_PREFIX}" line, so SHIP-001's preview_urls setting is off\n${uploaded.stdout}${uploaded.stderr}`
  ).not.toBeNull();

  if (versionId === null || previewUrl === null) {
    throw new Error('unreachable: an upload confirmed neither id');
  }
  expect(versionId).toMatch(UUID);
  expect(previewUrl).toMatch(PREVIEW_WORKER_HOST);
  return { versionId, previewUrl };
}

/**
 * Issues the run's own read-only preview client through the real operator CLI
 * and returns its secret. The secret lives in this variable only: it is never
 * printed, logged or written.
 */
function issueReadClient(name: string): string {
  const issued = holo(['clients', 'issue', name, '--scopes', 'archive:read', '--env', PREVIEW_ENV]);
  expect(
    issued.status,
    `holo clients issue ${name} --env ${PREVIEW_ENV} exited ${issued.status}\n${issued.stdout}${issued.stderr}`
  ).toBe(0);
  const secrets = issued.stdout
    .split('\n')
    .filter((line) => line.startsWith('secret: holo_'))
    .map((line) => line.slice('secret: '.length).trim());
  expect(secrets, `expected exactly one secret line in:\n${issued.stdout}`).toHaveLength(1);
  return secrets[0] as string;
}

/** Revokes the run's client through the real operator CLI. */
function revokeClient(name: string): RunResult {
  return holo(['clients', 'revoke', name, '--env', PREVIEW_ENV]);
}

/**
 * Runs the command under test: `pnpm -C packages/archive run check:candidate-door
 * <url>` with the key in `DOOR_TARGET_KEY` and never in argv. Passing `null`
 * leaves the variable unset, which is the usage case.
 */
function runCandidateDoorCheck(url: string, key: string | null): RunResult {
  const env: NodeJS.ProcessEnv = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' };
  if (key === null) delete env.DOOR_TARGET_KEY;
  else env.DOOR_TARGET_KEY = key;

  const result = spawnSync('pnpm', ['-C', PACKAGE_DIR, 'run', 'check:candidate-door', url], {
    cwd: PACKAGE_DIR,
    encoding: 'utf8',
    env,
    timeout: CHECK_TIMEOUT_MS,
  });
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

/**
 * The check's own lines, in the order it printed them.
 *
 * `pnpm run` echoes a two-line banner (the script name and the command) before
 * the script's own output, so the lines are selected by the contract's own
 * labels rather than by position. Every label the contract names is matched.
 */
const CHECK_LINE = /^(?:default deny|handshake|stateless|catalog|admission|candidate door): /u;

function printedLines(stdout: string): string[] {
  return stdout
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => CHECK_LINE.test(line));
}

/** A fresh run marker, so a second run issues its own client and its own versions. */
function runMarker(): string {
  return `${Date.now().toString(36)}${process.pid.toString(36)}`;
}

/** The tool set this checkout's door advertises: catalog rows plus listed dead names. */
function expectedToolNames(): string[] {
  return [
    ...catalog.map((row) => row.name),
    ...dispositions.filter((dead) => dead.listed).map((dead) => dead.name),
  ];
}

/**
 * Prints what a case observed, so a PASSING run's log still holds the evidence
 * the task's evidence gate asks for: every check line the command printed, the
 * exit it left with, and the preview Worker's active version on both sides.
 *
 * Written to stdout directly rather than through `console`: this lane's Vitest
 * build swallows console output on a passing test, and evidence that vanishes on
 * success is not evidence.
 */
function report(observations: readonly string[]): void {
  process.stdout.write(`${observations.map((line) => `[dprb-002] ${line}`).join('\n')}\n`);
}

describe('DPRB-002 candidate door check', () => {
  it('CANDIDATE-DOOR-PASS — a healthy candidate passes all five checks on its own version URL and takes no traffic', {
    timeout: 900_000,
  }, () => {
    const marker = runMarker();
    const clientName = `dcand-${marker}`;
    const activeBefore = activePreviewVersion();
    let issued = false;

    try {
      const good = uploadCandidate({
        tag: `dprb-good-${marker}`,
        message: `DPRB-002 healthy candidate ${marker}, never deploy`,
      });
      // A candidate is a version, never the one taking traffic.
      expect(good.versionId).not.toBe(activeBefore);

      const secret = issueReadClient(clientName);
      issued = true;

      const check = runCandidateDoorCheck(`${good.previewUrl}/mcp`, secret);

      expect(
        check.status,
        `check:candidate-door exited ${check.status}\n${check.stdout}${check.stderr}`
      ).toBe(0);
      expect(printedLines(check.stdout)).toEqual([
        'default deny: ok 401 KEY_UNKNOWN',
        'handshake: ok holocron-archive',
        'stateless: ok no mcp-session-id',
        `catalog: ok ${expectedToolNames().length} tools`,
        'admission: ok KEY_SCOPE_MISSING archive:write',
        PASS_LINE,
      ]);
      // The key never reaches a log line.
      expect(`${check.stdout}${check.stderr}`).not.toMatch(SECRET_SHAPE);
      // Judging the candidate gave it no traffic.
      const activeAfter = activePreviewVersion();
      report([
        `good candidate version ${good.versionId} served at ${good.previewUrl}/mcp`,
        `upload tag dprb-good-${marker}`,
        'check stdout:',
        ...printedLines(check.stdout),
        `check exit ${check.status}`,
        `preview (100%) version before ${activeBefore}, after ${activeAfter}`,
      ]);
      expect(activeAfter).toBe(activeBefore);
    } finally {
      if (issued) {
        const revoked = revokeClient(clientName);
        expect(revoked.status, `holo clients revoke ${clientName} exited ${revoked.status}`).toBe(
          0
        );
      }
    }
  });

  it('CANDIDATE-DOOR-REFUSE — a broken or drifted candidate is refused by name, and a missing key exits 2 before any request', {
    timeout: 900_000,
  }, () => {
    const marker = runMarker();
    const clientName = `dcand-${marker}`;
    const activeBefore = activePreviewVersion();
    let issued = false;

    try {
      // The two uploads a gate step makes: one healthy, one broken by a blank
      // reader origin — the same `--var` spelling gate steps 18 and 38 use.
      const broken = uploadCandidate({
        tag: `dprb-broken-${marker}`,
        message: `DPRB-002 deliberately broken candidate ${marker}, never deploy`,
        vars: ['PUBLIC_DOCS_ORIGIN: '],
      });
      const good = uploadCandidate({
        tag: `dprb-good-${marker}`,
        message: `DPRB-002 healthy candidate ${marker}, never deploy`,
      });
      expect(broken.versionId).not.toBe(good.versionId);
      expect(broken.previewUrl).not.toBe(good.previewUrl);

      const secret = issueReadClient(clientName);
      issued = true;

      // (a) A candidate whose door throws before the key check answers 500.
      const brokenCheck = runCandidateDoorCheck(`${broken.previewUrl}/mcp`, secret);
      const brokenLines = printedLines(brokenCheck.stdout);
      expect(
        brokenCheck.status,
        `the broken candidate exited ${brokenCheck.status}\n${brokenCheck.stdout}${brokenCheck.stderr}`
      ).toBe(1);
      expect(brokenLines).toContain(
        'default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500'
      );
      expect(brokenLines).toContain('handshake: FAIL DOOR_HTTP HTTP 500');
      expect(brokenLines).toContain(FAIL_LINE);
      expect(brokenLines).not.toContain(PASS_LINE);
      expect(`${brokenCheck.stdout}${brokenCheck.stderr}`).not.toMatch(SECRET_SHAPE);

      // (b) The Sprint 01 version answers like a door but serves another tool
      // set, so only the catalog line can catch it.
      const retained = wrangler(['versions', 'view', STALE_VERSION_ID]);
      expect(
        retained.status,
        `fixture version f60ab3fc no longer retained: wrangler versions view exited ${retained.status}\n${retained.stdout}${retained.stderr}`
      ).toBe(0);

      const staleCheck = runCandidateDoorCheck(STALE_VERSION_URL, secret);
      const staleLines = printedLines(staleCheck.stdout);
      expect(
        staleCheck.status,
        `the stale candidate exited ${staleCheck.status}\n${staleCheck.stdout}${staleCheck.stderr}`
      ).toBe(1);
      expect(staleLines).toContain('default deny: ok 401 KEY_UNKNOWN');
      expect(staleLines).toContain('handshake: ok holocron-archive');
      expect(staleLines).toContain(FAIL_LINE);
      expect(staleLines).not.toContain(PASS_LINE);
      expect(
        staleLines.filter((line) => line.startsWith('catalog: ok')),
        'the stale version must not read as a matching catalog'
      ).toEqual([]);

      const catalogFail = staleLines.find((line) => line.startsWith('catalog: FAIL missing '));
      expect(
        catalogFail,
        `the stale version printed no "catalog: FAIL missing …" line\n${staleCheck.stdout}`
      ).toBeDefined();
      const missingCount = /^catalog: FAIL missing (\d+): (.*)$/.exec(catalogFail ?? '');
      expect(missingCount, `unreadable catalog line: ${String(catalogFail)}`).not.toBeNull();
      expect(Number(missingCount?.[1])).toBeGreaterThan(0);

      // At least one named missing tool is a name this checkout advertises.
      const expected = new Set(expectedToolNames());
      const named = (missingCount?.[2] ?? '')
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name !== '');
      expect(named.length).toBeGreaterThan(0);
      expect(named.filter((name) => expected.has(name)).length).toBeGreaterThan(0);
      expect(`${staleCheck.stdout}${staleCheck.stderr}`).not.toMatch(SECRET_SHAPE);

      // (c) No key: one stderr line, exit 2, and no check line at all.
      const noKey = runCandidateDoorCheck(`${good.previewUrl}/mcp`, null);
      expect(
        noKey.status,
        `a run with no DOOR_TARGET_KEY exited ${noKey.status}\n${noKey.stdout}${noKey.stderr}`
      ).toBe(2);
      expect(noKey.stderr).toContain('DOOR_TARGET_KEY is not set');
      expect(noKey.stdout).not.toContain('default deny:');
      expect(noKey.stdout).not.toContain(PASS_LINE);

      // Neither upload took traffic.
      const activeAfter = activePreviewVersion();
      report([
        `broken candidate version ${broken.versionId} served at ${broken.previewUrl}/mcp`,
        `good candidate version ${good.versionId} served at ${good.previewUrl}/mcp`,
        `stale candidate version ${STALE_VERSION_ID} served at ${STALE_VERSION_URL}`,
        'broken check stdout:',
        ...brokenLines,
        `broken check exit ${brokenCheck.status}`,
        'stale check stdout:',
        ...staleLines,
        `stale check exit ${staleCheck.status}`,
        'no-key check stdout:',
        noKey.stdout.trim() === '' ? '[none]' : noKey.stdout.trim(),
        'no-key check stderr:',
        noKey.stderr.trim(),
        `no-key check exit ${noKey.status}`,
        `preview (100%) version before ${activeBefore}, after ${activeAfter}`,
      ]);
      expect(activeAfter).toBe(activeBefore);
    } finally {
      if (issued) {
        const revoked = revokeClient(clientName);
        expect(revoked.status, `holo clients revoke ${clientName} exited ${revoked.status}`).toBe(
          0
        );
      }
    }
  });
});
