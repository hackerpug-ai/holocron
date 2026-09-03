/**
 * FUL-FIX-004 — Fulcrum platform suites fail closed instead of skip-to-green.
 *
 * Spawns a REAL child vitest of fulcrum-mission-contract.test.ts.
 * Never mocks @mastra/core, vitest, or the child process.
 *
 *   AC-1  child with PLATFORM_IT deleted exits 1, skipped=0, passed=0 (PRIMARY)
 *   AC-2  PLATFORM_IT=1 live run passes AC-1..AC-5 with assertionCalls >= 1
 *   AC-3  suite file has 0 it.skip, 0 `PLATFORM_IT ? it`, reachable ensureRed
 *
 * Run (per AC):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-fail-closed.test.ts -t 'AC-1'
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, it } from 'vitest';
import { getSecretValue } from '../../src/config/secrets.ts';
import {
  DEFAULT_HOLOCRON_NONPROD_DATABASE_URL,
  isHolocronNonprodDatabaseUrl,
} from '../../src/db/connection.ts';
import { toNonprodUrl } from '../../src/db/nonprod.ts';
import { createFulcrumTestSql, FULCRUM_IT_REPO_ROOT } from './helpers/fulcrum-test-mission.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const REPO_ROOT = FULCRUM_IT_REPO_ROOT;
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-FIX-004');
const MISSION_CONTRACT = 'packages/platform/tests/integration/fulcrum-mission-contract.test.ts';
const LITERAL_REFUSE = 'refusing skip-to-green';
const SKIPPED_FIVE = 'Tests 5 skipped (5)';
const AC_IDS = ['AC-1', 'AC-2', 'AC-3', 'AC-4', 'AC-5'] as const;

const AC1_TIMEOUT_MS = 180_000;
const AC2_TIMEOUT_MS = 12 * 60_000;

type VitestCounts = { passed: number; failed: number; skipped: number };

type ChildRun = {
  command: string;
  args: string[];
  exitCode: number;
  stdout: string;
  stderr: string;
  combined: string;
  counts: VitestCounts;
};

type JsonAssertion = {
  title?: string;
  fullName?: string;
  status?: string;
  meta?: { assertionCalls?: unknown };
};

type AcRow = {
  ac: string;
  title: string;
  status: string;
  assertionCalls: number;
};

function demandPlatformIt(): void {
  if (!PLATFORM_IT) {
    throw new Error(
      'PLATFORM_IT=1 required for FUL-FIX-004 fail-closed suite — refusing skip-to-green'
    );
  }
}

function stripAnsi(text: string): string {
  const csi = `${String.fromCharCode(27)}\\[[0-9;]*m`;
  return text.replace(new RegExp(csi, 'g'), '');
}

function redact(text: string): string {
  return text.replace(/postgres(?:ql)?:\/\/[^\s'"\\]+/gi, 'postgres://[redacted]');
}

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  let count = 0;
  let from = 0;
  while (from <= haystack.length) {
    const idx = haystack.indexOf(needle, from);
    if (idx === -1) break;
    count += 1;
    from = idx + needle.length;
  }
  return count;
}

function writeEvidence(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  const redacted = redact(text.endsWith('\n') ? text : `${text}\n`);
  writeFileSync(path, redacted, 'utf8');
  return path;
}

function isLiveNonprodUrl(url: string): boolean {
  return url.includes('holocron_nonprod') && !url.includes('mortal_context');
}

function resolveLaneDatabaseUrl(): string {
  const fromFile =
    getSecretValue('DATABASE_URL', {
      env: {},
      secretsPath:
        process.env.HOLO_SECRETS_PATH?.trim() ||
        process.env.HOLOCRON_SECRETS_PATH?.trim() ||
        undefined,
    })?.trim() ?? '';
  const envUrl = process.env.DATABASE_URL?.trim() ?? '';
  const preferred = [fromFile, envUrl].find((url) => isLiveNonprodUrl(url));
  if (preferred) return preferred;
  const rewritten = toNonprodUrl(fromFile || envUrl || DEFAULT_HOLOCRON_NONPROD_DATABASE_URL);
  if (rewritten.includes('mortal_context')) {
    return DEFAULT_HOLOCRON_NONPROD_DATABASE_URL;
  }
  return rewritten;
}

async function alignFleetManifestPath(databaseUrl: string): Promise<string | undefined> {
  const sql = createFulcrumTestSql(databaseUrl, { max: 1 });
  try {
    const rows = await sql<{ path: string }[]>`
      SELECT fleet_manifest_path AS path
      FROM mission_template_versions
      WHERE template_key = 'evidence-research'
      ORDER BY version DESC
      LIMIT 1
    `;
    const manifestPath = rows[0]?.path?.trim();
    if (manifestPath && existsSync(manifestPath)) {
      process.env.FLEET_MANIFEST_PATH = manifestPath;
      return manifestPath;
    }
    return undefined;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

function parseVitestCounts(text: string): VitestCounts {
  const testsLine = stripAnsi(text)
    .split('\n')
    .find((line) => /^\s*Tests\b/.test(line));
  if (!testsLine || /no tests/i.test(testsLine)) {
    return { passed: 0, failed: 0, skipped: 0 };
  }
  const num = (re: RegExp): number => {
    const match = testsLine.match(re);
    return match ? Number(match[1]) : 0;
  };
  return {
    passed: num(/(\d+)\s+passed/),
    failed: num(/(\d+)\s+failed/),
    skipped: num(/(\d+)\s+skipped/),
  };
}

function extractAcId(title: string): string | undefined {
  const match = title.match(/\b(AC-[1-5])(?!\d)/);
  return match?.[1];
}

function parseAssertionCounts(text: string): Map<string, number> {
  const map = new Map<string, number>();
  const re = /FULCRUM_ASSERTION_COUNT\s+(\{.*\})/g;
  let match = re.exec(text);
  while (match) {
    const parsed = JSON.parse(match[1] as string) as {
      title?: unknown;
      assertionCalls?: unknown;
    };
    const ac = extractAcId(String(parsed.title ?? ''));
    if (ac) map.set(ac, Number(parsed.assertionCalls ?? 0));
    match = re.exec(text);
  }
  return map;
}

function parseJsonAcRows(jsonText: string, assertionCounts: Map<string, number>): AcRow[] {
  const parsed = JSON.parse(jsonText) as {
    testResults?: Array<{ assertionResults?: JsonAssertion[] }>;
  };
  const rows: AcRow[] = [];
  for (const file of parsed.testResults ?? []) {
    for (const result of file.assertionResults ?? []) {
      const title = String(result.title ?? result.fullName ?? '');
      const ac = extractAcId(title);
      if (!ac) continue;
      const fromMeta = Number(result.meta?.assertionCalls ?? Number.NaN);
      const fromLog = assertionCounts.get(ac);
      const assertionCalls = Number.isFinite(fromMeta)
        ? fromMeta
        : typeof fromLog === 'number'
          ? fromLog
          : 0;
      rows.push({
        ac,
        title,
        status: String(result.status ?? ''),
        assertionCalls,
      });
    }
  }
  return rows;
}

function childEnv(platformIt: '1' | 'unset', extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    ...extra,
  };
  if (platformIt === 'unset') {
    delete env.PLATFORM_IT;
  } else {
    env.PLATFORM_IT = '1';
  }
  return env;
}

async function spawnMissionContract(input: {
  platformIt: '1' | 'unset';
  extraArgs?: string[];
  timeoutMs: number;
}): Promise<ChildRun> {
  const args = [
    'vitest',
    'run',
    '--project',
    'integration',
    MISSION_CONTRACT,
    ...(input.extraArgs ?? []),
  ];
  const command = `pnpm ${args.join(' ')}`;
  let exitCode = 0;
  let stdout = '';
  let stderr = '';
  try {
    const result = await execFileAsync('pnpm', args, {
      cwd: REPO_ROOT,
      env: childEnv(input.platformIt),
      timeout: input.timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
    });
    stdout = result.stdout;
    stderr = result.stderr;
  } catch (error) {
    const err = error as { code?: unknown; stdout?: string; stderr?: string };
    exitCode = typeof err.code === 'number' ? err.code : 1;
    stdout = err.stdout ?? '';
    stderr = err.stderr ?? '';
  }
  const combined = `${stdout}\n${stderr}`;
  return {
    command,
    args,
    exitCode,
    stdout,
    stderr,
    combined,
    counts: parseVitestCounts(combined),
  };
}

beforeAll(() => {
  demandPlatformIt();
  mkdirSync(EVIDENCE_DIR, { recursive: true });
});

describe.sequential('FUL-FIX-004 fail closed instead of skip-to-green', () => {
  it(
    'AC-1: child without PLATFORM_IT exits 1 with refusing skip-to-green',
    async () => {
      demandPlatformIt();
      const run = await spawnMissionContract({
        platformIt: 'unset',
        timeoutMs: AC1_TIMEOUT_MS,
      });
      const combined = stripAnsi(run.combined);
      const artifact = {
        command: run.command,
        args: run.args,
        exitCode: run.exitCode,
        counts: run.counts,
        stdoutChars: run.stdout.length,
        containsRefuse: combined.includes(LITERAL_REFUSE),
        containsSkippedFive: combined.includes(SKIPPED_FIVE),
        stdoutTail: redact(run.stdout.slice(-800)),
        stderrTail: redact(run.stderr.slice(-800)),
      };
      writeEvidence('AC-1-seeded-artifact.json', artifact);
      writeEvidence('AC-1-child-output.txt', redact(combined));

      expect(run.command.length, 'empty child command').toBeGreaterThan(0);
      expect(run.args.includes(MISSION_CONTRACT)).toBe(true);
      expect(run.stdout.length, 'empty captured stdout').toBeGreaterThan(200);
      expect(run.exitCode, 'child exit code').toBe(1);
      expect(run.exitCode, 'child exit code of 0').not.toBe(0);
      expect(combined, 'missing refusing skip-to-green').toContain(LITERAL_REFUSE);
      expect(run.counts.skipped, 'reported skipped count').toBe(0);
      expect(run.counts.passed, 'reported passed count').toBe(0);
      expect(run.counts.skipped, 'reported skipped count of 5').not.toBe(5);
      expect(combined.includes(SKIPPED_FIVE), SKIPPED_FIVE).toBe(false);
      expect(combined, 'Tests 5 skipped (5)').not.toMatch(/Tests\s+5 skipped \(5\)/);
      expect(run.stdout.length, 'empty captured stdout').not.toBe(0);
    },
    AC1_TIMEOUT_MS
  );

  it(
    'AC-2: PLATFORM_IT=1 live run passes five named mission ACs with assertions',
    async () => {
      demandPlatformIt();
      const databaseUrl = resolveLaneDatabaseUrl();
      expect(
        isHolocronNonprodDatabaseUrl(databaseUrl),
        'DATABASE_URL must target holocron_nonprod'
      ).toBe(true);
      process.env.DATABASE_URL = databaseUrl;
      const alignedManifest = await alignFleetManifestPath(databaseUrl);
      expect(
        alignedManifest && existsSync(alignedManifest),
        'persisted fleet manifest path must exist on disk'
      ).toBeTruthy();

      const jsonPath = resolve(EVIDENCE_DIR, `ac2-child-${process.pid}-${Date.now()}.json`);
      const run = await spawnMissionContract({
        platformIt: '1',
        extraArgs: ['--reporter=verbose', '--reporter=json', `--outputFile=${jsonPath}`],
        timeoutMs: AC2_TIMEOUT_MS,
      });
      const combined = stripAnsi(run.combined);
      const assertionCounts = parseAssertionCounts(combined);
      let jsonText = '';
      try {
        jsonText = readFileSync(jsonPath, 'utf8');
      } catch {
        jsonText = '';
      }
      expect(jsonText.length, 'empty per-test result list (json reporter)').toBeGreaterThan(0);
      const rows = parseJsonAcRows(jsonText, assertionCounts);
      const byAc = new Map(rows.map((row) => [row.ac, row]));

      writeEvidence('AC-2-seeded-artifact.json', {
        command: run.command,
        exitCode: run.exitCode,
        counts: run.counts,
        assertionLogKeys: [...assertionCounts.keys()],
        rows,
      });
      writeEvidence('AC-2-child-output.txt', redact(combined.slice(-12_000)));

      expect(run.exitCode, 'child exit code').toBe(0);
      expect(run.counts.skipped, 'reported skipped count').toBe(0);
      expect(run.counts.skipped, 'reported skipped count greater than 0').toBe(0);
      expect(rows, 'empty per-test result list').not.toEqual([]);
      expect(rows.length, 'fewer than 5 ACs collected').toBeGreaterThanOrEqual(5);
      for (const ac of AC_IDS) {
        const row = byAc.get(ac);
        expect(row, `missing ${ac} in child results`).toBeDefined();
        expect(row?.status, `${ac} status`).toBe('passed');
        expect(row?.title, `${ac} title`).toMatch(new RegExp(`^${ac}\\b`));
        expect(row?.assertionCalls ?? 0, `${ac} executed assertion count`).toBeGreaterThanOrEqual(
          1
        );
        expect(row?.assertionCalls ?? 0, `${ac} executed assertion count of 0`).not.toBe(0);
      }
      expect(byAc.size, 'fewer than 5 ACs collected').toBe(5);
    },
    AC2_TIMEOUT_MS
  );

  it('AC-3: mission-contract file has 0 it.skip and reachable ensureRed', () => {
    demandPlatformIt();
    const filePath = resolve(REPO_ROOT, MISSION_CONTRACT);
    const source = readFileSync(filePath, 'utf8');
    const lines = source.split('\n').length;
    const itSkipCount = countOccurrences(source, 'it.skip');
    const platformItTernaryCount = countOccurrences(source, 'PLATFORM_IT ? it');
    const ensureCallIdx = source.indexOf('ensureRedTestEnvironment(');
    const ensureCallCount = countOccurrences(source, 'ensureRedTestEnvironment(');
    const blockStart = ensureCallIdx >= 0 ? source.lastIndexOf('{', ensureCallIdx) : -1;
    const precedingBlock =
      ensureCallIdx >= 0 && blockStart >= 0 ? source.slice(blockStart, ensureCallIdx) : '';
    const guardedByReturn = /\breturn\b/.test(precedingBlock);

    writeEvidence('AC-3-seeded-artifact.json', {
      filePath,
      lines,
      chars: source.length,
      itSkipCount,
      platformItTernaryCount,
      ensureCallCount,
      ensureCallIdx,
      guardedByReturn,
      precedingBlock,
    });

    expect(source.length, 'empty file read').toBeGreaterThan(0);
    expect(lines, 'scanned file longer than 100 lines').toBeGreaterThan(100);
    expect(itSkipCount, 'it.skip occurrences').toBe(0);
    expect(platformItTernaryCount, 'PLATFORM_IT ? it occurrences').toBe(0);
    expect(ensureCallCount, 'ensureRedTestEnvironment calls').toBeGreaterThanOrEqual(1);
    expect(ensureCallCount, '0 occurrences of ensureRedTestEnvironment').not.toBe(0);
    expect(ensureCallIdx, 'ensureRedTestEnvironment call missing').toBeGreaterThan(0);
    expect(guardedByReturn, 'return guarding ensureRedTestEnvironment').toBe(false);
    expect(itSkipCount, 'an it.skip occurrence').not.toBeGreaterThan(0);
  });
});
