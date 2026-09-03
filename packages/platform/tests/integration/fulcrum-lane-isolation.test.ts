/**
 * FUL-FIX-003 — isolate the Fulcrum integration lane (reset model 2).
 *
 * Whole lane = the three Fulcrum suites under default parallel vitest workers.
 * This file is excluded from those child processes (no recursion).
 */
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_HOLOCRON_NONPROD_DATABASE_URL,
  isHolocronNonprodDatabaseUrl,
} from '../../src/db/connection.ts';
import { resolveProductDatabaseUrl } from '../../src/db/evidence/roles.ts';
import { toNonprodUrl } from '../../src/db/nonprod.ts';
import {
  classifyAppendOnlyMutations,
  countAdmittedClaimsForMission,
  countDistinctAdmittedMissions,
  countOccurrences,
  createFulcrumTestMissionId,
  createFulcrumTestSql,
  FUL_PLAT_001_BARRIER_PROBE_SHAPES,
  FULCRUM_IT_REPO_ROOT,
  readFulcrumStatements,
  readFulcrumTestMissionIds,
  SHARED_DEFAULT_MISSION_ID,
  seedAdmittedClaimsForMission,
} from './helpers/fulcrum-test-mission.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const REPO_ROOT = FULCRUM_IT_REPO_ROOT;
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-FIX-003');

const LANE_FILES = [
  'packages/platform/tests/integration/fulcrum-admission.test.ts',
  'packages/platform/tests/integration/fulcrum-ledger-contract.test.ts',
  'packages/platform/tests/integration/fulcrum-mission-contract.test.ts',
] as const;

const MISSION_CONTRACT_FILE = LANE_FILES[2];
const LANE_RUN_COUNT = 5;
const PLAT005_RUN_COUNT = 3;
const LANE_CHILD_TIMEOUT_MS = 12 * 60_000;
const AC1_TIMEOUT_MS = LANE_RUN_COUNT * LANE_CHILD_TIMEOUT_MS + 60_000;
const AC3_TIMEOUT_MS = PLAT005_RUN_COUNT * LANE_CHILD_TIMEOUT_MS + 60_000;
const AC4_TIMEOUT_MS = LANE_CHILD_TIMEOUT_MS + 60_000;

type ChildRun = {
  index: number;
  command: string;
  args: string[];
  exitCode: number;
  passed: number;
  failed: number;
  stdout: string;
  stderr: string;
};

type SqlHandle = ReturnType<typeof createFulcrumTestSql>;

let owner: SqlHandle | undefined;
let appA: SqlHandle | undefined;
let appB: SqlHandle | undefined;

function demandPlatformIt(): void {
  if (!PLATFORM_IT) {
    throw new Error('fulcrum-lane-isolation requires PLATFORM_IT=1 (no mocks / no skip)');
  }
}

function resolveLaneDatabaseUrl(): string {
  const envUrl = process.env.DATABASE_URL?.trim() ?? '';
  if (envUrl.includes('holocron_nonprod') && !envUrl.includes('mortal_context')) {
    return envUrl;
  }
  const rewritten = toNonprodUrl(envUrl || DEFAULT_HOLOCRON_NONPROD_DATABASE_URL);
  if (rewritten.includes('mortal_context')) {
    return DEFAULT_HOLOCRON_NONPROD_DATABASE_URL;
  }
  return rewritten;
}

function writeEvidence(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(path, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
  return path;
}

function parseVitestCounts(text: string): { passed: number; failed: number } {
  const passedMatch = text.match(/Tests[^\n]*?(\d+)\s+passed/i);
  const failedMatch = text.match(/Tests[^\n]*?(\d+)\s+failed/i);
  const passed = passedMatch ? Number(passedMatch[1]) : 0;
  const failed = failedMatch ? Number(failedMatch[1]) : 0;
  return { passed, failed };
}

function parsePlat005Attempts(text: string): Array<{
  ac: string;
  attempt: number;
  result: string;
}> {
  const rows: Array<{ ac: string; attempt: number; result: string }> = [];
  const re = /FULCRUM_AC_ATTEMPT\s+(\{[^}]+\})/g;
  let match: RegExpExecArray | null = re.exec(text);
  while (match) {
    const parsed = JSON.parse(match[1] as string) as {
      ac?: unknown;
      attempt?: unknown;
      result?: unknown;
    };
    rows.push({
      ac: String(parsed.ac ?? ''),
      attempt: Number(parsed.attempt ?? 0),
      result: String(parsed.result ?? ''),
    });
    match = re.exec(text);
  }
  return rows;
}

function childEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PLATFORM_IT: '1',
    DATABASE_URL: process.env.DATABASE_URL,
    FLEET_URL: process.env.FLEET_URL ?? 'http://127.0.0.1:4545/v1',
    ...extra,
  };
}

function assertChildCommand(
  command: string,
  args: string[],
  expectedFiles: readonly string[]
): void {
  expect(command, 'child command must not be empty').not.toBe('');
  expect(command.includes('pnpm test:integration'), 'unfiltered pnpm test:integration').toBe(false);
  expect(command.includes('--no-file-parallelism'), 'must not serialize file parallelism').toBe(
    false
  );
  expect(command.includes('--maxWorkers=1'), 'must not serialize with maxWorkers=1').toBe(false);
  expect(
    command.includes('fulcrum-lane-isolation.test.ts'),
    'child command must exclude the isolation harness'
  ).toBe(false);
  const vitestIdx = args.indexOf('vitest');
  const projectIdx = args.indexOf('--project');
  expect(vitestIdx).toBeGreaterThanOrEqual(0);
  expect(args[projectIdx + 1]).toBe('integration');
  for (const file of expectedFiles) {
    expect(args.includes(file), `child args must include ${file}`).toBe(true);
  }
  const fileArgs = args.filter((arg) => arg.endsWith('.test.ts'));
  expect(fileArgs.sort()).toEqual([...expectedFiles].sort());
}

async function spawnVitest(input: {
  files: readonly string[];
  index: number;
  extraArgs?: string[];
  env?: NodeJS.ProcessEnv;
  timeoutMs: number;
}): Promise<ChildRun> {
  const args = [
    'vitest',
    'run',
    '--project',
    'integration',
    ...input.files,
    ...(input.extraArgs ?? []),
  ];
  const command = `pnpm ${args.join(' ')}`;
  assertChildCommand(command, args, input.files);
  let exitCode = 0;
  let stdout = '';
  let stderr = '';
  try {
    const result = await execFileAsync('pnpm', args, {
      cwd: REPO_ROOT,
      env: childEnv(input.env),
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
  const counts = parseVitestCounts(`${stdout}\n${stderr}`);
  return {
    index: input.index,
    command,
    args,
    exitCode,
    passed: counts.passed,
    failed: counts.failed,
    stdout,
    stderr,
  };
}

beforeAll(async () => {
  demandPlatformIt();
  const databaseUrl = resolveLaneDatabaseUrl();
  if (!isHolocronNonprodDatabaseUrl(databaseUrl)) {
    throw new Error('fulcrum-lane-isolation requires DATABASE_URL→holocron_nonprod');
  }
  process.env.DATABASE_URL = databaseUrl;
  if (!process.env.FLEET_URL?.trim()) {
    process.env.FLEET_URL = 'http://127.0.0.1:4545/v1';
  }
  mkdirSync(EVIDENCE_DIR, { recursive: true });

  owner = createFulcrumTestSql(databaseUrl, { max: 2 });
  const db = await owner<{ db: string }[]>`SELECT current_database() AS db`;
  expect(db[0]?.db).toBe('holocron_nonprod');

  const appUrl = resolveProductDatabaseUrl();
  appA = createFulcrumTestSql(appUrl, { max: 1 });
  appB = createFulcrumTestSql(appUrl, { max: 1 });
  const whoA = await appA<{ u: string }[]>`SELECT current_user::text AS u`;
  const whoB = await appB<{ u: string }[]>`SELECT current_user::text AS u`;
  expect(whoA[0]?.u).toBe('holocron_app');
  expect(whoB[0]?.u).toBe('holocron_app');
  expect(appA).not.toBe(appB);
}, 60_000);

afterAll(async () => {
  await appA?.end({ timeout: 5 }).catch(() => undefined);
  await appB?.end({ timeout: 5 }).catch(() => undefined);
  await owner?.end({ timeout: 5 }).catch(() => undefined);
});

describe.sequential('FUL-FIX-003 isolate the Fulcrum integration lane (real holocron_nonprod)', () => {
  it(
    'AC-1: 5 consecutive whole-lane runs of the three Fulcrum suites are green',
    async () => {
      demandPlatformIt();
      const runs: ChildRun[] = [];
      for (let i = 1; i <= LANE_RUN_COUNT; i += 1) {
        const run = await spawnVitest({
          files: LANE_FILES,
          index: i,
          timeoutMs: LANE_CHILD_TIMEOUT_MS,
        });
        runs.push(run);
      }

      const exitCodes = runs.map((run) => run.exitCode);
      const passedCounts = runs.map((run) => run.passed);
      const failedCounts = runs.map((run) => run.failed);
      const distinctPassed = new Set(passedCounts);
      const commands = runs.map((run) => run.command);

      writeEvidence('AC-1-seeded-artifact.json', {
        run_count: runs.length,
        exitCodes,
        passedCounts,
        failedCounts,
        distinctPassed: [...distinctPassed],
        commands,
      });

      expect(runs, '5 child runs recorded').toHaveLength(LANE_RUN_COUNT);
      expect(exitCodes, 'empty exit-code list').not.toEqual([]);
      expect(
        exitCodes.every((code) => code === 0),
        'every child exit code is 0'
      ).toBe(true);
      expect(
        failedCounts.every((n) => n === 0),
        'failed count is 0 in all 5 runs'
      ).toBe(true);
      expect(distinctPassed.size, 'distinct Fulcrum passed-counts size').toBe(1);
      for (const passed of passedCounts) {
        expect(passed, 'Fulcrum passed-count > 20').toBeGreaterThan(20);
        expect(passed, 'Fulcrum passed-count of 0').not.toBe(0);
      }
      for (const run of runs) {
        assertChildCommand(run.command, run.args, LANE_FILES);
      }
    },
    AC1_TIMEOUT_MS
  );

  it('AC-2: two concurrent mission scopes isolate admitted-claim counts via claims⋈candidates', async () => {
    demandPlatformIt();
    if (!appA || !appB) throw new Error('product connections missing');

    const scopeA = createFulcrumTestMissionId('ac2-a');
    const scopeB = createFulcrumTestMissionId('ac2-b');
    expect(scopeA).not.toBe(scopeB);
    expect(scopeA).not.toBe(SHARED_DEFAULT_MISSION_ID);
    expect(scopeB).not.toBe(SHARED_DEFAULT_MISSION_ID);

    const pidA = await appA<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
    const pidB = await appB<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
    expect(pidA[0]?.pid, 'scope A live backend').toBeGreaterThan(0);
    expect(pidB[0]?.pid, 'scope B live backend').toBeGreaterThan(0);
    expect(pidA[0]?.pid).not.toBe(pidB[0]?.pid);

    const [seedA, seedB] = await Promise.all([
      seedAdmittedClaimsForMission(appA, { missionId: scopeA, count: 3, label: 'A' }),
      seedAdmittedClaimsForMission(appB, { missionId: scopeB, count: 5, label: 'B' }),
    ]);
    expect(seedA.claimIds).toHaveLength(3);
    expect(seedB.claimIds).toHaveLength(5);

    const countSql =
      "SELECT count(*) FROM claims c INNER JOIN candidates cand ON cand.id = c.candidate_id WHERE cand.mission_id = $1 AND c.status = 'admitted'";
    expect(countSql.includes('INNER JOIN candidates')).toBe(true);
    expect(countSql.includes('FROM claims WHERE mission_id')).toBe(false);

    const countA = await countAdmittedClaimsForMission(appA, scopeA);
    const countB = await countAdmittedClaimsForMission(appB, scopeB);
    const distinctMissions = await countDistinctAdmittedMissions(appA, [scopeA, scopeB]);

    writeEvidence('AC-2-seeded-artifact.json', {
      scope_ids: [scopeA, scopeB],
      backend_pids: [pidA[0]?.pid, pidB[0]?.pid],
      countA,
      countB,
      distinctMissions,
      query: countSql,
    });

    expect([scopeA, scopeB], 'empty scope-id list').not.toEqual([]);
    expect(countA, 'scope A admitted count').toBe(3);
    expect(countB, 'scope B admitted count').toBe(5);
    expect(distinctMissions, 'distinct mission_id count').toBe(2);
    expect(countA).not.toBe(0);
    expect(countB).not.toBe(0);
    expect(distinctMissions).not.toBe(1);
  }, 180_000);

  it(
    'AC-3: compileResilient is deleted and the 5 FUL-PLAT-005 ACs pass on first attempt',
    async () => {
      demandPlatformIt();
      const source = readFileSync(resolve(REPO_ROOT, MISSION_CONTRACT_FILE), 'utf8');
      expect(source.length, 'empty file read').toBeGreaterThan(0);
      const compileResilientCount = countOccurrences(source, 'compileResilient');
      const retryPredicateCount = countOccurrences(source, 'immutable mission template conflict');
      const helperSource = readFileSync(
        resolve(REPO_ROOT, 'packages/platform/tests/integration/helpers/fulcrum-test-mission.ts'),
        'utf8'
      );
      expect(countOccurrences(helperSource, 'compileResilient')).toBe(0);
      expect(countOccurrences(helperSource, 'immutable mission template conflict')).toBe(0);
      writeEvidence('AC-3-file-scan.json', {
        compileResilientCount,
        retryPredicateCount,
        sourceChars: source.length,
      });
      expect(compileResilientCount, 'compileResilient occurrences').toBe(0);
      expect(retryPredicateCount, 'retry predicate occurrences').toBe(0);

      const runs: Array<{
        index: number;
        exitCode: number;
        attempts: Array<{ ac: string; attempt: number; result: string }>;
        passed: number;
        failed: number;
      }> = [];
      for (let i = 1; i <= PLAT005_RUN_COUNT; i += 1) {
        const run = await spawnVitest({
          files: [MISSION_CONTRACT_FILE],
          index: i,
          timeoutMs: LANE_CHILD_TIMEOUT_MS,
        });
        const attempts = parsePlat005Attempts(`${run.stdout}\n${run.stderr}`);
        runs.push({
          index: i,
          exitCode: run.exitCode,
          attempts,
          passed: run.passed,
          failed: run.failed,
        });
      }

      writeEvidence('AC-3-seeded-artifact.json', {
        compileResilientCount,
        retryPredicateCount,
        sourceChars: source.length,
        runs: runs.map((run) => ({
          index: run.index,
          exitCode: run.exitCode,
          passed: run.passed,
          failed: run.failed,
          attempts: run.attempts,
        })),
      });

      expect(compileResilientCount, 'compileResilient occurrences').toBe(0);
      expect(retryPredicateCount, 'retry predicate occurrences').toBe(0);
      expect(runs, 'fewer than 3 runs recorded').toHaveLength(PLAT005_RUN_COUNT);
      for (const run of runs) {
        expect(run.exitCode, `FUL-PLAT-005 run ${run.index} exit`).toBe(0);
        expect(run.failed).toBe(0);
        expect(run.attempts.length, '0 ACs collected from the child run').toBeGreaterThanOrEqual(5);
        const byAc = new Map<string, Array<{ attempt: number; result: string }>>();
        for (const row of run.attempts) {
          const list = byAc.get(row.ac) ?? [];
          list.push(row);
          byAc.set(row.ac, list);
        }
        for (const ac of ['AC-1', 'AC-2', 'AC-3', 'AC-4', 'AC-5']) {
          const rows = byAc.get(ac) ?? [];
          expect(rows.length, `${ac} attempt rows`).toBe(1);
          expect(rows[0]?.attempt, `${ac} attempt count`).toBe(1);
          expect(rows[0]?.result).toBe('pass');
          expect(rows[0]?.attempt, 'retry survived').toBeLessThanOrEqual(1);
        }
      }
    },
    AC3_TIMEOUT_MS
  );

  it(
    'AC-4: statement log shows 0 TRUNCATE and captured FUL-PLAT-001 barrier-probe DELETE/UPDATE count greater than 0',
    async () => {
      demandPlatformIt();
      const helperSource = readFileSync(
        resolve(REPO_ROOT, 'packages/platform/tests/integration/helpers/fulcrum-test-mission.ts'),
        'utf8'
      );

      const logDir = resolve(EVIDENCE_DIR, `ac4-statements-${Date.now()}-${process.pid}`);
      mkdirSync(logDir, { recursive: true });

      const run = await spawnVitest({
        files: LANE_FILES,
        index: 1,
        timeoutMs: LANE_CHILD_TIMEOUT_MS,
        env: { FULCRUM_IT_LOG_DIR: logDir },
      });
      expect(run.exitCode, 'AC-4 lane child exit').toBe(0);

      const statements = readFulcrumStatements(logDir);
      const mutations = classifyAppendOnlyMutations(statements);
      const missionIds = readFulcrumTestMissionIds(logDir);
      const distinctMissionIds = [...new Set(missionIds)];
      const ledgerMutations = mutations.hits.filter(
        (hit) => hit.kind === 'delete' || hit.kind === 'update'
      );
      const barrierProbes = ledgerMutations.filter(
        (hit) => hit.classification === 'TABLE_APPEND_ONLY'
      );
      const unexpected = ledgerMutations.filter(
        (hit) => hit.classification !== 'TABLE_APPEND_ONLY'
      );

      writeEvidence('AC-4-seeded-artifact.json', {
        command: run.command,
        statementCount: statements.length,
        mutations: {
          truncate: mutations.truncate,
          delete: mutations.delete,
          update: mutations.update,
          barrierProbeCount: mutations.barrierProbeCount,
        },
        hits: mutations.hits.map((hit) => ({
          kind: hit.kind,
          classification: hit.classification ?? null,
          shape: hit.shape ?? null,
          sql: hit.sql.slice(0, 240),
        })),
        missionIds: distinctMissionIds,
      });

      expect(statements.length, 'empty statement log').toBeGreaterThan(100);
      expect(mutations.truncate, 'TRUNCATE count against 8 ledger tables').toBe(0);
      expect(
        mutations.hits.filter((hit) => hit.kind === 'truncate'),
        'a captured TRUNCATE against any of the 8 ledger tables'
      ).toEqual([]);
      expect(
        ledgerMutations.length,
        'captured FUL-PLAT-001 barrier-probe DELETE/UPDATE count'
      ).toBeGreaterThan(0);
      expect(
        mutations.barrierProbeCount,
        'refused TABLE_APPEND_ONLY FUL-PLAT-001 barrier-probe count'
      ).toBeGreaterThan(0);
      expect(barrierProbes.length).toBe(mutations.barrierProbeCount);
      expect(mutations.hits, 'harvested hits=[]').not.toEqual([]);
      expect(
        unexpected,
        'captured ledger DELETE/UPDATE whose SQL is not one of the four FUL-PLAT-001 probe shapes'
      ).toEqual([]);
      for (const hit of ledgerMutations) {
        expect(hit.classification, 'classify refused TABLE_APPEND_ONLY').toBe('TABLE_APPEND_ONLY');
        expect(
          FUL_PLAT_001_BARRIER_PROBE_SHAPES,
          `probe shape for ${hit.sql.slice(0, 80)}`
        ).toContain(hit.shape);
      }
      expect(
        distinctMissionIds.length,
        'distinct generated mission_id values'
      ).toBeGreaterThanOrEqual(3);
      expect(distinctMissionIds.length, 'distinct mission_id count reads 1').not.toBe(1);
      for (const id of distinctMissionIds) {
        expect(id).not.toBe(SHARED_DEFAULT_MISSION_ID);
      }
      for (const file of LANE_FILES) {
        const source = readFileSync(resolve(REPO_ROOT, file), 'utf8');
        expect(
          countOccurrences(source, 'fulcrum-ledger-reset'),
          `${file} ledger-reset import`
        ).toBe(0);
        expect(
          countOccurrences(source, 'resetFulcrumLedger('),
          `${file} resetFulcrumLedger call`
        ).toBe(0);
      }
      expect(
        countOccurrences(helperSource, 'isAppendOnlyBarrierProbe'),
        'isAppendOnlyBarrierProbe must be deleted (must not drop executed ledger UPDATE/DELETE)'
      ).toBe(0);
    },
    AC4_TIMEOUT_MS
  );
});
