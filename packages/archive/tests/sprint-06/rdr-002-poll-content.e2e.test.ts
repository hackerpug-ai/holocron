/**
 * RDR-002 — the share-link poller reads the page body at a chosen interval and
 * marks a 200 without the expected text as a failed open.
 *
 * The subject is the real `packages/web/scripts/poll-circulating-token.sh`, spawned
 * with `bash` exactly as a gate step spawns it. Nothing here re-implements the poll
 * and nothing here stubs curl: every sample is a live HTTPS request to the
 * production public reader on the pre-split custom hostname, and the assertions
 * read only the poller's own stdout.
 *
 * The fixture is `live_presplit_link` — the operator's circulating pre-split share
 * link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`. It
 * answers 200 with the heading `The Factory as One Harness Runtime` and its body
 * contains `holocron-canary-serving` zero times. It is read only.
 *
 * The three ways the acceptance criterion names, all on that one link:
 *
 * 1. `POLL-INTERVAL` (TC-1) — the gate-step-15 form: expecting the heading text the
 *    page really has, at `POLL_INTERVAL_SECONDS=10`. Three samples, each ` 200`, each
 *    at least ten seconds after the one before.
 * 2. `POLL-MISMATCH` (TC-2) — expecting text the page does not have. Every sample
 *    then ends ` 200 content-mismatch`, so the gate's own counter,
 *    `grep -cv ' 200$'`, counts three failed opens instead of zero.
 * 3. `POLL-DEFAULT` (TC-3) — no expectation at all. Every line stays in
 *    `<utc-iso> <status>`, the grammar EDGE-007's landed parser reads
 *    (`packages/web/e2e/sprint-06/edge-007-cutover.test.mjs`), so the cutover log this
 *    script has already produced stays byte-compatible.
 *
 * The expectation is also proved to be a fixed string rather than a pattern: a
 * regex-shaped value that the body does not contain literally must still be a
 * mismatch.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** `packages/archive`, resolved from this file, never from the caller's directory. */
const ARCHIVE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** The checkout that owns `packages/web/scripts`. */
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');
/** The subject: the poller a gate step spawns, run by the real `bash`. */
const POLLER = path.join(REPO_ROOT, 'packages/web/scripts/poll-circulating-token.sh');

/** The fixture token — the document path is `/d/<token>` on the live link. */
const TOKEN = 'mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328';
/** The hostname being moved: the production public reader, never a local server. */
const HOST = 'docs.holocrnlib.com';
/** Heading text the live page really carries. */
const HEADING = 'The Factory as One Harness Runtime';
/** Text the live page does not carry, so a good page must read as a mismatch. */
const ABSENT = 'holocron-canary-serving';
/** Regex-shaped and absent literally: only a fixed-string match can refuse it. */
const ABSENT_PATTERN = 'The Factory .* Harness';

/** `<utc-iso> <status>` — the grammar EDGE-007's parser reads, unchanged. */
const DEFAULT_GRAMMAR = /^(\S+) (\d{3})$/;
/** The same line, plus the new suffix a 200 without the expected text carries. */
const SAMPLE_GRAMMAR = /^(\S+) (\d{3})( content-mismatch)?$/;

interface Sample {
  /** Epoch milliseconds of the sample's own timestamp. */
  at: number;
  status: number;
  mismatch: boolean;
  raw: string;
}

interface PollRun {
  samples: Sample[];
  lines: string[];
  stderr: string;
  status: number | null;
}

/**
 * Parse one poll line with the grammar the producing run must satisfy.
 *
 * A malformed line is the failure, so the thrown message carries the raw line:
 * the poller printed something the gate cannot read.
 */
function parseSample(line: string, grammar: RegExp): Sample {
  const match = grammar.exec(line);
  if (match === null) {
    throw new Error(`malformed poll line ${JSON.stringify(line)} (expected ${grammar})`);
  }
  const rawAt = match[1];
  const rawStatus = match[2];
  if (rawAt === undefined || rawStatus === undefined) {
    throw new Error(`malformed poll line ${JSON.stringify(line)} (expected ${grammar})`);
  }
  const at = Date.parse(rawAt);
  if (Number.isNaN(at)) {
    throw new Error(`poll line ${JSON.stringify(line)} carries an unparseable UTC time`);
  }
  return { at, status: Number(rawStatus), mismatch: match[3] !== undefined, raw: line };
}

/**
 * Spawn the real poller once, with only the variables this run is about.
 *
 * Every `POLL_*` variable is cleared from the inherited environment first so a
 * stray shell export cannot make one of the three forms look like another.
 */
function poll(overrides: Record<string, string>): PollRun {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.POLL_EXPECT;
  delete env.POLL_INTERVAL_SECONDS;
  delete env.POLL_MAX_SECONDS;
  Object.assign(env, overrides);

  const result = spawnSync('bash', [POLLER, TOKEN, HOST], {
    cwd: REPO_ROOT,
    env,
    encoding: 'utf8',
    // Three samples ten seconds apart plus the trailing sleep is over thirty
    // seconds of real observation; kill the spawn well past that, never before.
    timeout: 180_000,
  });
  expect(result.error, `spawning ${POLLER} failed: ${String(result.error)}`).toBeUndefined();

  const lines = (result.stdout ?? '').split('\n').filter((line) => line.length > 0);
  const samples = lines.map((line) => parseSample(line, SAMPLE_GRAMMAR));
  return { samples, lines, stderr: result.stderr ?? '', status: result.status };
}

describe('RDR-002 — the poller reads the page body and honours the chosen interval', () => {
  // Three samples ten seconds apart, twice, plus the two short runs: this one case
  // observes the live link for well over a minute, so it overrides the lane's 60s.
  it('RDR-002', () => {
    // 1. TC-1 — the gate-step-15 form, expecting the text the page really has.
    //    A 200 alone is not an open: three real samples, ten seconds apart.
    const gate = poll({
      POLL_EXPECT: HEADING,
      POLL_INTERVAL_SECONDS: '10',
      POLL_MAX_SECONDS: '25',
    });
    expect(gate.status, `gate form exited non-zero: ${gate.stderr}`).toBe(0);
    expect(
      gate.lines,
      `gate-step-15 form (POLL_EXPECT=${JSON.stringify(HEADING)}, POLL_INTERVAL_SECONDS=10, POLL_MAX_SECONDS=25) printed ${gate.lines.length} line(s): ${JSON.stringify(gate.lines)}`
    ).toHaveLength(3);
    let previousAt: number | null = null;
    for (const sample of gate.samples) {
      expect(
        sample.raw,
        `gate form sample is not exactly "<utc-iso> 200": ${JSON.stringify(sample.raw)}`
      ).toMatch(DEFAULT_GRAMMAR);
      expect(sample.status, `gate form sample is not a 200: ${JSON.stringify(sample.raw)}`).toBe(
        200
      );
      expect(
        sample.mismatch,
        `gate form reported a mismatch although the page carries the heading: ${JSON.stringify(sample.raw)}`
      ).toBe(false);
      if (previousAt !== null) {
        expect(
          sample.at - previousAt,
          `consecutive gate form samples are closer than POLL_INTERVAL_SECONDS=10 (${sample.at - previousAt} ms apart): ${JSON.stringify(gate.lines)}`
        ).toBeGreaterThanOrEqual(10_000);
      }
      previousAt = sample.at;
    }

    // 2. TC-2 — the same page, sampled while expecting text it does not have.
    //    Every sample is a failed open, and the gate's own counter must see it.
    const absent = poll({
      POLL_EXPECT: ABSENT,
      POLL_INTERVAL_SECONDS: '10',
      POLL_MAX_SECONDS: '25',
    });
    expect(absent.status, `mismatch form exited non-zero: ${absent.stderr}`).toBe(0);
    expect(
      absent.lines,
      `mismatch form (POLL_EXPECT=${JSON.stringify(ABSENT)}) printed ${absent.lines.length} line(s): ${JSON.stringify(absent.lines)}`
    ).toHaveLength(3);
    for (const sample of absent.samples) {
      expect(
        sample.status,
        `mismatch form sample is not a 200: ${JSON.stringify(sample.raw)}`
      ).toBe(200);
      expect(
        sample.raw,
        `a 200 without the expected text must end " 200 content-mismatch": ${JSON.stringify(sample.raw)}`
      ).toMatch(/^\S+ 200 content-mismatch$/);
    }

    // The gate counts failed opens with this exact command (steps 21, 32, 41),
    // fed the poller's own stdout: ` 200 content-mismatch` is not a ` 200$` line.
    const counted = spawnSync('grep', ['-cv', ' 200$'], {
      input: `${absent.lines.join('\n')}\n`,
      encoding: 'utf8',
    });
    expect(counted.error).toBeUndefined();
    expect(
      counted.status,
      `grep -cv ' 200$' exited ${String(counted.status)}: ${counted.stderr}`
    ).toBe(0);
    expect(counted.stdout.trim(), `grep -cv ' 200$' over ${JSON.stringify(absent.lines)}`).toBe(
      '3'
    );

    // The expectation is a fixed string, not a pattern: this value matches the
    // page only as a regular expression, and a literal match must refuse it.
    const pattern = poll({ POLL_EXPECT: ABSENT_PATTERN, POLL_MAX_SECONDS: '1' });
    expect(pattern.status, `pattern form exited non-zero: ${pattern.stderr}`).toBe(0);
    expect(
      pattern.lines.length,
      `pattern form printed nothing: ${JSON.stringify(pattern.lines)}`
    ).toBeGreaterThanOrEqual(1);
    for (const sample of pattern.samples) {
      expect(
        sample.raw,
        `POLL_EXPECT must match as a fixed string, so a regex-only match is a mismatch: ${JSON.stringify(sample.raw)}`
      ).toMatch(/^\S+ 200 content-mismatch$/);
    }

    // 3. TC-3 — no expectation at all: the default output EDGE-007 parses.
    //    Byte-compatible means this grammar and nothing after the status.
    const plain = poll({ POLL_MAX_SECONDS: '3' });
    expect(plain.status, `default form exited non-zero: ${plain.stderr}`).toBe(0);
    expect(
      plain.lines.length,
      `default form printed ${plain.lines.length} line(s): ${JSON.stringify(plain.lines)}`
    ).toBeGreaterThanOrEqual(2);
    for (const sample of plain.samples) {
      expect(
        sample.raw,
        `with POLL_EXPECT unset every line stays "<utc-iso> <status>": ${JSON.stringify(sample.raw)}`
      ).toMatch(DEFAULT_GRAMMAR);
      expect(sample.mismatch, `default form printed a mismatch suffix: ${sample.raw}`).toBe(false);
      expect(sample.status, `default form sample is not a 200: ${sample.raw}`).toBe(200);
    }
  }, 180_000);
});
