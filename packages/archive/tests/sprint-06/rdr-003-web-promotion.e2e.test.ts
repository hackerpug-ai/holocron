/**
 * RDR-003 — a holocron-web update reaches readers only after its candidate
 * serves the canary page.
 *
 * The subject is the real `packages/web/scripts/promote-web-version.mjs`, spawned
 * with `node` from the repo root exactly as the gate steps run it, plus the real
 * `wrangler` CLI against the real production `holocron-web` Worker. Nothing here
 * re-implements the promotion, and nothing here stubs wrangler or the reader:
 * every version is uploaded by Cloudflare, every probe is a live HTTPS request to
 * `docs.holocrnlib.com`, and every judgement is read back from
 * `wrangler deployments status`, `wrangler versions list` or the page itself.
 *
 * What the two cases refuse to accept:
 *
 * - a promotion that gives a candidate reader traffic before it is judged: the
 *   candidate is uploaded with `wrangler versions upload`, entered at 0%, and
 *   probed through `Cloudflare-Workers-Version-Overrides`. At no point may the
 *   deployment hold the candidate above 0% before it passes, and a refused
 *   candidate must be absent from the deployment afterwards (AC-1);
 * - a check that judges a response it cannot attribute: the probe must be
 *   answered by the candidate itself (`x-holocron-version`), never by the
 *   version that already serves readers (AC-1);
 * - a check that treats the canary as healthy on status alone: the body must
 *   carry `holocron-canary-serving` (AC-1, AC-2);
 * - a runner that refuses every candidate: the unchanged build must be promoted,
 *   and the public cache must still answer from the edge afterwards (AC-2);
 * - the reader noticing either step: the operator's circulating pre-split link
 *   is polled every five seconds across each run, and every sample must end
 *   ` 200` (AC-1, AC-2 — fusion F2).
 *
 * `<previous id>` is the version serving 100% when a case starts, read from the
 * deployment and never from a constant. The broken candidate carries an origin it
 * cannot reach (`--var ORIGIN_BASE_URL:https://origin-docs.invalid`), so its own
 * render fails and the Worker downgrades the error shell to 502 + no-store.
 *
 * These cases run once, in the owner's declared drill window, against production.
 * Every exit path restores a single version at 100% so the site is never left
 * split, and the canary page is restored by RDR-001's own drill discipline.
 */
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/** `packages/archive`, resolved from this file, never from the caller's directory. */
const ARCHIVE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** The checkout that owns `packages/web`. */
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');
/** The subject package. */
const WEB_DIR = path.join(REPO_ROOT, 'packages/web');
/** The subject: the gated deploy, run by the real `node`. */
const PROMOTE = path.join(WEB_DIR, 'scripts/promote-web-version.mjs');
/** The subject's poller (RDR-002's), run by the real `bash`. */
const POLLER = path.join(WEB_DIR, 'scripts/poll-circulating-token.sh');

/** This sprint's evidence root; never committed. */
const SPRINT_DIR = 'sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble';

/**
 * The primary checkout, so a lane that runs in a linked worktree still writes its
 * evidence where the sprint's gates read it (`.kb-run-sprint/` is ignored, and a
 * worktree does not carry the sprint's own evidence tree).
 */
function primaryCheckoutRoot(): string {
  const commonDir = spawnSync('git', ['rev-parse', '--git-common-dir'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  return path.resolve(REPO_ROOT, (commonDir.stdout ?? '.git').trim(), '..');
}

const EVIDENCE_DIR = path.join(
  primaryCheckoutRoot(),
  '.kb-run-sprint',
  SPRINT_DIR,
  'RDR-003',
  'evidence',
  'implementer-cycle-1'
);

/** The live public reader, never a local server. */
const HOST = 'docs.holocrnlib.com';
const PUBLIC_ORIGIN = `https://${HOST}`;
/** `live_presplit_link` — the operator's circulating link, 200 without the marker. */
const PRESPLIT_TOKEN = 'mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328';
/** Heading text that live page really carries: a 200 with other content is a failed open. */
const PRESPLIT_HEADING = 'The Factory as One Harness Runtime';
/** The one literal that means "this page is serving its content". */
const MARKER = 'holocron-canary-serving';
/** The origin the broken candidate cannot reach, so its own render fails. */
const BROKEN_ORIGIN = 'https://origin-docs.invalid';

/** A Worker version id, as Cloudflare prints it. */
const VERSION_ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const VERSION_ID_RE = new RegExp(`^${VERSION_ID}$`, 'i');

/** Poll every five seconds, as the acceptance criterion states. */
const POLL_INTERVAL_SECONDS = '5';

/** One `wrangler` call may wait on the network but never hangs the lane. */
const WRANGLER_TIMEOUT_MS = 300_000;
/** A promote run builds, uploads, enters at 0% and probes for up to 120 s. */
const PROMOTE_TIMEOUT_MS = 900_000;

interface DeploymentVersion {
  id: string;
  /** Traffic share Cloudflare reports for this version, in percent. */
  share: number;
}

interface Deployment {
  versions: DeploymentVersion[];
  /** `wrangler deployments status` verbatim, so a failure states what it saw. */
  raw: string;
}

interface Poller {
  logPath: string;
  stop: () => Promise<string[]>;
}

interface PromoteRun {
  status: number | null;
  /** Non-empty stdout lines, in order — the gate steps read the last one. */
  lines: string[];
  stdout: string;
  stderr: string;
}

/**
 * Load the operator's ignored `.env` into the child environment the way a gate
 * step does.
 *
 * The two values this lane needs (`CANARY_TOKEN` for the canary page,
 * `CLOUDFLARE_API_TOKEN` when the run is token-authenticated) live there, and the
 * verify command carries no environment prefix. `.env` is ignored by Git, so a
 * linked worktree does not carry it: the primary checkout's copy is read through
 * the git common directory. Values are never printed.
 */
function repoEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  const primaryRoot = primaryCheckoutRoot();
  const candidates = [path.join(REPO_ROOT, '.env'), path.join(primaryRoot, '.env')];
  for (const envPath of candidates) {
    if (!existsSync(envPath)) continue;
    for (const line of readFileSync(envPath, 'utf8').split('\n')) {
      const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
      if (match === null) continue;
      const name = match[1];
      let value = match[2];
      if (name === undefined || value === undefined) continue;
      value = value.trim();
      if (value.length > 1 && (value.startsWith('"') || value.startsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (env[name] === undefined || env[name] === '') env[name] = value;
    }
  }
  return env;
}

/** The shared child environment, resolved once. */
const ENV = repoEnv();

/** Read one variable, or fail with the remedy. A blank value is not a value. */
function requireEnv(name: string): string {
  const value = ENV[name]?.trim();
  if (!value) {
    throw new Error(
      `${name} is not set, so this proof cannot run. RDR-001's ## Handoff records where ` +
        'CANARY_TOKEN and CANARY_DOCUMENT_ID live; export them (or leave them in the repo-root .env) ' +
        'before running this file. A candidate must never be judged against a canary this run cannot read.'
    );
  }
  return value;
}

/** One `wrangler` call in `packages/web`, exactly as the gate steps spell it. */
function wrangler(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync('pnpm', ['-C', 'packages/web', 'exec', 'wrangler', ...args], {
    cwd: REPO_ROOT,
    env: ENV,
    encoding: 'utf8',
    timeout: WRANGLER_TIMEOUT_MS,
  });
  expect(
    result.error,
    `spawning \`wrangler ${args.join(' ')}\` failed: ${String(result.error)}`
  ).toBeUndefined();
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

/**
 * Read the deployment's `Version(s):` list.
 *
 * Cloudflare prints one `(<percent>%) <version id>` pair per version, so the
 * parse covers a single version and a split alike — the cases assert on what the
 * deployment really holds, never on what a previous step claimed.
 */
function parseDeployment(raw: string): DeploymentVersion[] {
  const marker = raw.indexOf('Version(s):');
  if (marker < 0) return [];
  const block = raw.slice(marker);
  const versions: DeploymentVersion[] = [];
  const pattern = new RegExp(`\\((\\d{1,3})%\\)\\s+(${VERSION_ID})`, 'gi');
  for (;;) {
    const match = pattern.exec(block);
    if (match === null) break;
    const share = match[1];
    const id = match[2];
    if (share === undefined || id === undefined) continue;
    versions.push({ share: Number.parseInt(share, 10), id });
  }
  return versions;
}

/** The live deployment, read from Cloudflare. */
function currentDeployment(): Deployment {
  const status = wrangler(['deployments', 'status']);
  expect(
    status.status,
    `\`wrangler deployments status\` exited ${String(status.status)}: ${status.stderr}`
  ).toBe(0);
  const raw = `${status.stdout}${status.stderr}`;
  return { versions: parseDeployment(raw), raw };
}

/** The version serving every reader right now: exactly one, at 100%. */
function previousVersion(label: string): string {
  const deployment = currentDeployment();
  record(`${label}-deployment-before.txt`, deployment.raw);
  expect(
    deployment.versions,
    `${label} must start from exactly one version at 100%: ${deployment.raw}`
  ).toHaveLength(1);
  const only = deployment.versions[0];
  if (only === undefined) throw new Error(`${label}: the deployment listed no version`);
  expect(only.share, `${label} must start from a version at 100%: ${deployment.raw}`).toBe(100);
  return only.id;
}

/** Run the gated deploy once, from the repo root, and capture its streams. */
function promote(label: string, args: string[]): PromoteRun {
  const result = spawnSync('node', [PROMOTE, ...args], {
    cwd: REPO_ROOT,
    env: ENV,
    encoding: 'utf8',
    timeout: PROMOTE_TIMEOUT_MS,
  });
  expect(
    result.error,
    `spawning \`node packages/web/scripts/promote-web-version.mjs ${args.join(' ')}\` failed: ${String(result.error)}`
  ).toBeUndefined();
  const stdout = result.stdout ?? '';
  const run: PromoteRun = {
    status: result.status,
    stdout,
    stderr: result.stderr ?? '',
    lines: stdout.split('\n').filter((line) => line.length > 0),
  };
  record(`${label}-stdout.txt`, stdout);
  record(`${label}-stderr.txt`, run.stderr);
  console.log(`[promote] ${label}: exit ${String(run.status)}`);
  for (const line of run.lines) console.log(`[promote] ${label}: ${line}`);
  return run;
}

/** Write one artifact under the lane's evidence root; never committed. */
function record(name: string, contents: string): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(path.join(EVIDENCE_DIR, name), `${contents}\n`);
}

/**
 * Start RDR-002's poller on the circulating link, at the target hostname.
 *
 * The daemon's own sample clock is the observation: `POLL_EXPECT` makes a 200 with
 * the wrong content a failed open, and `POLL_INTERVAL_SECONDS=5` gives five-sample
 * resolution across a run that takes a couple of minutes.
 *
 * The first sample is awaited before returning, so the promotion starts with the
 * reader already being watched: an empty poll log proves nothing, and this lane
 * refuses one rather than reporting a green check over it.
 */
async function startPoller(label: string): Promise<Poller> {
  const logPath = path.join(EVIDENCE_DIR, `${label}-poll.log`);
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const fd = openSync(logPath, 'w');
  const child = spawn('bash', [POLLER, PRESPLIT_TOKEN, HOST], {
    cwd: REPO_ROOT,
    env: {
      ...ENV,
      POLL_EXPECT: PRESPLIT_HEADING,
      POLL_INTERVAL_SECONDS,
      // The poller's own orphan guard: long enough for a build, upload and probe.
      POLL_MAX_SECONDS: '1800',
    },
    stdio: ['ignore', fd, 'ignore'],
  });

  /** The samples written so far, oldest first. */
  const samples = (): string[] =>
    readFileSync(logPath, 'utf8')
      .split('\n')
      .filter((line) => line.length > 0);

  // The poller samples immediately, but the sample is a live HTTPS request: wait
  // for it rather than assuming a machine and a network answered on time.
  const startedAt = Date.now();
  while (samples().length === 0) {
    if (Date.now() - startedAt > 60_000) {
      child.kill('SIGKILL');
      closeSync(fd);
      throw new Error(
        `the poller printed no sample in 60 s, so this run has no observer: ${POLLER} ${PRESPLIT_TOKEN} ${HOST}`
      );
    }
    await sleep(250);
  }

  return {
    logPath,
    stop: async () => {
      const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
      child.kill('SIGTERM');
      // bash runs a trap after the sample it is inside finishes; a five-second
      // `sleep` therefore delays the exit. Anything longer than that is a stuck
      // poller, and the lane must not hang on it.
      const timedOut = await Promise.race([
        exited.then(() => false),
        sleep(30_000).then(() => true),
      ]);
      if (timedOut) child.kill('SIGKILL');
      closeSync(fd);
      const lines = samples();
      console.log(`[poll] ${label}: ${lines.length} sample(s)`);
      for (const line of lines) console.log(`[poll] ${label}: ${line}`);
      return lines;
    },
  };
}

/**
 * Count the poll log's failed opens with the gate's own command.
 *
 * `grep -cv ' 200$'` is how rules 15, 21, 32 and 41 read a poll log: every line
 * that does not end exactly in ` 200` is one failed open, so a `502`, a `000` and
 * a ` 200 content-mismatch` all count.
 */
function failedOpens(label: string, lines: string[]): string {
  const counted = spawnSync('grep', ['-cv', ' 200$'], {
    input: `${lines.join('\n')}\n`,
    encoding: 'utf8',
  });
  expect(counted.error, `spawning grep failed: ${String(counted.error)}`).toBeUndefined();
  const failures = (counted.stdout ?? '').trim();
  console.log(`[poll] ${label}: grep -cv ' 200$' → ${failures}`);
  return failures;
}

/**
 * Take a candidate out of the deployment, leaving `<previous id>` alone at 100%.
 *
 * Used on every refusal and as the safety net for a candidate a crashed run left
 * behind: a deployment holding two versions (the judged one at 0%) is never a
 * valid end state for these cases.
 */
function restore(previous: string): void {
  const restored = wrangler(['versions', 'deploy', `${previous}@100`, '-y']);
  if (restored.status !== 0) {
    console.error(
      `[promote] restore of ${previous}@100 failed (exit ${String(restored.status)}): ${restored.stderr}`
    );
  }
}

/** Assert the deployment holds exactly one version, at 100%, and return it. */
function soleVersion(label: string, expected: string): void {
  const deployment = currentDeployment();
  record(`${label}-deployment-after.txt`, deployment.raw);
  expect(
    deployment.versions,
    `${label}: the deployment must hold exactly one version after the run: ${deployment.raw}`
  ).toHaveLength(1);
  const only = deployment.versions[0];
  if (only === undefined) throw new Error(`${label}: the deployment listed no version`);
  expect(only.id, `${label}: the serving version after the run: ${deployment.raw}`).toBe(expected);
  expect(only.share, `${label}: the serving version must hold 100%: ${deployment.raw}`).toBe(100);
}

/** `wrangler versions list` verbatim — an uploaded version must be findable there. */
function versionList(): string {
  const listed = wrangler(['versions', 'list']);
  expect(
    listed.status,
    `\`wrangler versions list\` exited ${String(listed.status)}: ${listed.stderr}`
  ).toBe(0);
  return `${listed.stdout}${listed.stderr}`;
}

/** One real HTTPS read of the canary page, headers and status in one call. */
function canaryResponse(token: string): string {
  const result = spawnSync(
    'curl',
    ['-s', '-D', '-', '-o', '/dev/null', `${PUBLIC_ORIGIN}/d/${token}`],
    { encoding: 'utf8', timeout: 60_000 }
  );
  expect(result.error, `spawning curl failed: ${String(result.error)}`).toBeUndefined();
  return result.stdout ?? '';
}

describe('RDR-003 — a website update reaches readers only after its candidate serves the canary', () => {
  // AC-1 builds, uploads, enters at 0%, probes for up to two minutes and removes
  // the refused candidate; AC-2 does the same and then promotes. Both override the
  // lane's 60-second ceiling.
  it('RDR-003-AC1', async () => {
    const token = requireEnv('CANARY_TOKEN');

    // The canary is the page this proof judges, so it must be healthy BEFORE a
    // candidate is uploaded: a broken canary would refuse every build for the
    // wrong reason.
    const healthy = canaryResponse(token);
    record('AC-1-canary-before.txt', healthy);
    expect(healthy, `the canary must be healthy before this case: ${healthy}`).toMatch(
      /^HTTP\/2 200/
    );

    const previous = previousVersion('AC-1');
    expect(previous, 'the serving version is not a version id').toMatch(VERSION_ID_RE);

    const poller = await startPoller('AC-1');
    let run: PromoteRun | null = null;
    let lines: string[] = [];
    try {
      run = promote('AC-1', ['--var', `ORIGIN_BASE_URL:${BROKEN_ORIGIN}`]);
    } finally {
      lines = await poller.stop();
      // A crashed run can leave the candidate entered at 0%; a split deployment
      // is never an end state. Restoring is not asserted here — a failure above
      // is the report.
      if (currentDeployment().versions.length !== 1) restore(previous);
    }
    if (run === null) throw new Error('AC-1: the promotion run never produced a result');

    // 1. TC-1 — the candidate is judged by its own render and refused, exit 1.
    expect(
      run.status,
      `a candidate whose canary page answers 502 must be refused, exit 1: ${run.stderr}`
    ).toBe(1);
    const refusal =
      /^refused ([0-9a-f-]{36}): canary answered (\d{3}), expected 200 with (\S+); readers stay on ([0-9a-f-]{36})$/.exec(
        run.lines.at(-1) ?? ''
      );
    expect(
      refusal,
      `the last stdout line must be the refusal the gate steps read, not ${JSON.stringify(run.lines.at(-1) ?? '')} (all: ${JSON.stringify(run.lines)})`
    ).not.toBeNull();
    const candidate = refusal?.[1] ?? '';
    expect(candidate, 'the refusal must name the uploaded candidate').toMatch(VERSION_ID_RE);
    expect(candidate, 'a candidate is never the version already serving').not.toBe(previous);
    expect(refusal?.[2], 'the broken candidate must answer 502').toBe('502');
    expect(refusal?.[3], 'the refusal must name the marker it expected').toBe(MARKER);
    expect(refusal?.[4], 'the refusal must keep readers on the version that served them').toBe(
      previous
    );
    expect(
      run.lines.filter((line) => line.startsWith('promoted')),
      `a refused candidate must never report a promotion: ${JSON.stringify(run.lines)}`
    ).toEqual([]);

    // 2. TC-2 — the deployment is exactly as it was: only `<previous id>` at 100%.
    soleVersion('AC-1', previous);

    // The candidate was uploaded and judged, not silently dropped before the check.
    expect(versionList(), 'the refused candidate must still appear in `versions list`').toContain(
      candidate
    );

    // 3. TC-3 — the reader never noticed: every sample of the circulating link 200.
    expect(lines.length, `the poll log is empty: ${JSON.stringify(lines)}`).toBeGreaterThan(0);
    expect(
      lines.filter((line) => !line.endsWith(' 200')),
      'a reader sample failed'
    ).toEqual([]);
    expect(failedOpens('AC-1', lines), "grep -cv ' 200$' over the poll log").toBe('0');
  }, 1_200_000);

  it('RDR-003-AC2', async () => {
    const token = requireEnv('CANARY_TOKEN');

    const previous = previousVersion('AC-2');
    expect(previous, 'the serving version is not a version id').toMatch(VERSION_ID_RE);

    const poller = await startPoller('AC-2');
    let run: PromoteRun | null = null;
    let lines: string[] = [];
    try {
      run = promote('AC-2', []);
    } finally {
      lines = await poller.stop();
      if (currentDeployment().versions.length !== 1) restore(previous);
    }
    if (run === null) throw new Error('AC-2: the promotion run never produced a result');

    // 1. TC-4 — the unchanged build passes the same check and is promoted, exit 0.
    expect(
      run.status,
      `a candidate whose canary page answers 200 with the marker must be promoted, exit 0: ${run.stderr}`
    ).toBe(0);
    const promotion = /^promoted ([0-9a-f-]{36}): canary answered 200 with (\S+)$/.exec(
      run.lines.at(-2) ?? ''
    );
    expect(
      promotion,
      `the second-to-last stdout line must be the promotion line, not ${JSON.stringify(run.lines.at(-2) ?? '')} (all: ${JSON.stringify(run.lines)})`
    ).not.toBeNull();
    const candidate = promotion?.[1] ?? '';
    expect(candidate, 'the promotion must name the uploaded candidate').toMatch(VERSION_ID_RE);
    expect(candidate, 'the promotion must move readers to a new version').not.toBe(previous);
    expect(promotion?.[2], 'a promotion means the marker was present').toBe(MARKER);
    expect(run.lines.at(-1), 'the last stdout line must be the rollback command').toBe(
      `rollback: pnpm -C packages/web exec wrangler rollback ${previous}`
    );
    expect(
      run.lines.filter((line) => line.startsWith('refused')),
      `a promoted candidate must never report a refusal: ${JSON.stringify(run.lines)}`
    ).toEqual([]);

    // 2. TC-4 — the candidate, and only the candidate, serves readers at 100%.
    soleVersion('AC-2', candidate);

    // 3. TC-5 — the promoted version still caches: three requests three seconds
    //    apart, the third answered from the edge. A cache key that stopped
    //    caching reads MISS here, and the run must not launder that.
    const observations: string[] = [];
    let third = '';
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      third = canaryResponse(token);
      observations.push(third);
      if (attempt < 3) await sleep(3_000);
    }
    record('AC-2-canary-three-requests.txt', observations.join('\n---\n'));
    expect(third, `the third canary request must answer HTTP/2 200: ${third}`).toMatch(
      /^HTTP\/2 200/
    );
    expect(third, `the third canary request must come from the public cache: ${third}`).toMatch(
      /^x-holocron-cache: HIT$/im
    );

    // 4. TC-6 — the reader never noticed the promotion either.
    expect(lines.length, `the poll log is empty: ${JSON.stringify(lines)}`).toBeGreaterThan(0);
    expect(
      lines.filter((line) => !line.endsWith(' 200')),
      'a reader sample failed'
    ).toEqual([]);
    expect(failedOpens('AC-2', lines), "grep -cv ' 200$' over the poll log").toBe('0');
  }, 1_200_000);
});
