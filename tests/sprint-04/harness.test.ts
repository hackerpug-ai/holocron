/**
 * FUL-INFRA-012 — Sprint 04 harness lane: real CLI, real isolated Postgres,
 * real fulcrum substrate/manifest probes, real managed-router lifecycle.
 *
 * Every test here hits a REAL dependency (the worktree ./bin/holo, the live
 * Fulcrum substrate, real local PostgreSQL, the real managed fleet router).
 * Nothing here mocks the thing under test.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createSql } from '../../packages/platform/src/db/client.ts';
import {
  createFulcrumTestContext,
  FULCRUM_ROUTER_BUSY,
  REPO_ROOT,
  resolveAdminUrl,
  runHolo,
  withExclusiveRouterBinding,
} from '../harness/fulcrum-fixtures.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = resolve(HERE, '../harness/fulcrum-vitest.config.ts');
const VITEST_BIN = resolve(REPO_ROOT, 'node_modules/.bin/vitest');
const RN_SETUP_PATH = resolve(REPO_ROOT, 'tests/setup/react-native.ts');
const FIXTURES_URL = pathToFileURL(resolve(HERE, '../harness/fulcrum-fixtures.ts')).href;

describe('FUL-INFRA-012 Sprint 04 harness', () => {
  // Cheap, non-infra meta canary — its ONLY job is to give AC-1's nested
  // vitest introspection something real to collect and run without paying
  // for Postgres/router setup on every AC-1 invocation.
  it('FUL-INFRA-012 harness config baseline (meta)', () => {
    expect(existsSync(CONFIG_PATH)).toBe(true);
    expect(existsSync(join(REPO_ROOT, 'bin/holo'))).toBe(true);
  });

  it('FUL-INFRA-012 harness lane resolves without React Native setup', async () => {
    expect(existsSync(CONFIG_PATH)).toBe(true);
    console.log(`loaded config path: tests/harness/fulcrum-vitest.config.ts`);

    // Structural introspection of the REAL config module this run was
    // invoked with (`--config tests/harness/fulcrum-vitest.config.ts`).
    const configModule = (await import(pathToFileURL(CONFIG_PATH).href)) as {
      default: { test?: { setupFiles?: string[] } };
    };
    const setupFiles = configModule.default.test?.setupFiles ?? [];
    console.log(`loaded setup count: ${setupFiles.length}`);
    expect(setupFiles).toHaveLength(0);
    expect(setupFiles).not.toContain(RN_SETUP_PATH);
    console.log('tests/setup/react-native.ts absent from import trace');

    // Real nested vitest collection proof: same config, a DIFFERENT
    // (non-recursive) cheap test-name filter, real JSON reporter output.
    const nested = spawnSync(
      process.execPath,
      [
        VITEST_BIN,
        'run',
        '--config',
        CONFIG_PATH,
        'tests/sprint-04/harness.test.ts',
        '-t',
        'FUL-INFRA-012 harness config baseline (meta)',
        '--reporter=json',
      ],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 60_000 }
    );
    expect(nested.status, nested.stderr || nested.stdout).toBe(0);
    const report = JSON.parse(nested.stdout) as {
      numTotalTestSuites: number;
      testResults: Array<{ name: string; status: string }>;
    };
    console.log(`test collection count: ${report.testResults.length}`);
    expect(report.testResults).toHaveLength(1);
    expect(report.testResults[0]?.name).toContain('tests/sprint-04/harness.test.ts');
    expect(report.testResults[0]?.status).toBe('passed');
  });

  it('FUL-INFRA-012 real fulcrum substrate JSON is live', () => {
    const result = runHolo(['fulcrum:substrate-check', '--json']);
    expect(result.exitCode, result.stderr).toBe(0);
    const jsonLine = result.stdout.trim().split('\n').at(-1) ?? '';
    const parsed = JSON.parse(jsonLine) as {
      nodes_ready: number;
      roles_per_node: number;
      nodes: Array<{
        node: string;
        roles: Array<{ role: string; basename: string; present: boolean }> | null;
      }>;
    };
    console.log(`nodes_ready=${parsed.nodes_ready} roles_per_node=${parsed.roles_per_node}`);

    const bindings = new Map<string, string>();
    for (const node of parsed.nodes) {
      for (const binding of node.roles ?? []) {
        if (binding.present) bindings.set(binding.role, binding.basename);
      }
    }
    console.log(
      `divergent=${bindings.get('divergent')}, convergent=${bindings.get('convergent')}, embed=${bindings.get('embed')}`
    );

    expect(parsed.nodes_ready).toBe(2);
    expect(parsed.roles_per_node).toBe(3);
    expect(bindings.get('divergent')).toBe('Qwen3.8-27B-8bit');
    expect(bindings.get('convergent')).toBe('Muse-Glimmer-30B-4bit');
    expect(bindings.get('embed')).toBe('Qwen3-Embedding-0.6B-4bit-DWQ');
  });

  it('FUL-INFRA-012 manifest resolve returns router metadata', () => {
    const result = runHolo(['manifest:resolve', 'divergent']);
    expect(result.exitCode, result.stderr).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      role: string;
      provider: string;
      endpoint: string;
      litellmModelId: string;
      modelRevision: string;
      healthy: boolean;
      allowEscape: boolean;
    };
    // Provenance label kept SEPARATE from later response-backed completion
    // identity (that later proof needs response headers + /model/info).
    const record = { ...parsed, provenance: 'configuration_and_health' as const };
    console.log(JSON.stringify(record));

    expect(record.role).toBe('divergent');
    expect(record.provider).toBe('fleet');
    expect(record.endpoint).toBeTruthy();
    expect(record.litellmModelId).toBeTruthy();
    expect(record.modelRevision).toBeTruthy();
    expect(typeof record.healthy).toBe('boolean');
    expect(typeof record.allowEscape).toBe('boolean');
    expect(record.provenance).toBe('configuration_and_health');
    expect(record.provenance).not.toBe('served_completion_identity');
  });

  it('FUL-INFRA-012 missing service fails closed', () => {
    const result = runHolo([
      'fulcrum:substrate-check',
      '--endpoint',
      'http://127.0.0.1:9',
      '--json',
    ]);
    const jsonLine = result.stdout.trim().split('\n').at(-1) ?? '';
    const parsed = JSON.parse(jsonLine) as {
      mode: string;
      ready: boolean;
      nodes_ready: number;
      nodes: Array<{ reachable: boolean }>;
    };
    console.log(`mode=${parsed.mode}`);
    console.log(`ready=${parsed.ready}`);
    console.log(`nodes_ready=${parsed.nodes_ready}`);
    console.log(`nodes[0].reachable=${parsed.nodes[0]?.reachable}`);
    console.log(
      result.stdout.includes('FULCRUM_SUBSTRATE_UNREACHABLE')
        ? 'FULCRUM_SUBSTRATE_UNREACHABLE'
        : 'MISSING_UNREACHABLE_MARKER'
    );
    console.log(`exit=${result.exitCode}`);

    expect(result.exitCode).toBe(1);
    expect(parsed.mode).toBe('endpoint');
    expect(parsed.ready).toBe(false);
    expect(parsed.nodes_ready).toBe(0);
    expect(parsed.nodes[0]?.reachable).toBe(false);
    expect(result.stdout).toContain('FULCRUM_SUBSTRATE_UNREACHABLE');
  });

  it('FUL-INFRA-012 isolated Postgres lifecycle is real', async () => {
    const ctx = await createFulcrumTestContext();
    const admin = createSql(resolveAdminUrl(), { max: 1 });
    let observerBefore: { oid: string; datname: string } | undefined;
    try {
      // dispose() lives in `finally` (not inline after the assertions) so the
      // real isolated database is torn down even if one of the assertions
      // above it throws mid-run — see FIX-FUL-INFRA-012-1.
      try {
        const [currentDb] = await ctx.sql<{ current_database: string }[]>`
            select current_database() as current_database
          `;
        expect(currentDb?.current_database).toBe(ctx.databaseName);
        expect(ctx.databaseName.startsWith('holocron_fulcrum_s04_')).toBe(true);

        const [migRow] = await ctx.sql<{ n: string }[]>`
            select count(*)::text as n from drizzle_migrations
          `;
        expect(Number(migRow?.n ?? 0)).toBeGreaterThan(0);

        const tableRows = await ctx.sql<{ table_name: string }[]>`
            select table_name from information_schema.tables
            where table_schema = 'public' and table_type = 'BASE TABLE'
              and table_name in ('sources', 'mission_runs', 'candidates')
          `;
        const names = new Set(tableRows.map((r) => r.table_name));
        console.log(`observed tables: ${[...names].sort().join(',')}`);
        expect(names.has('sources')).toBe(true);
        expect(names.has('mission_runs')).toBe(true);
        expect(names.has('candidates')).toBe(true);

        // Real command through runHolo against the isolated URL: re-running the
        // real migration runner must be idempotent (0 new applies, 0 errors).
        // (NOT `db:verify --merges` — that command hardcodes "exactly 3
        // research_* tables" in packages/platform/src/db/verify.ts:84, but this
        // worktree's real migrations already create a 4th, research_web_calls;
        // that mismatch is a pre-existing product bug outside this task's
        // WRITE-ALLOWED scope, not a harness defect — see completion blockers.)
        const probe = ctx.runHolo(['db:migrate', '--json'], { timeoutMs: 60_000 });
        expect(probe.exitCode, probe.stderr || probe.stdout).toBe(0);
        const probeParsed = JSON.parse(probe.stdout) as {
          ok: boolean;
          migrationsApplied: string[];
          errors: string[];
        };
        expect(probeParsed.ok).toBe(true);
        expect(probeParsed.migrationsApplied).toEqual([]);
        expect(probeParsed.errors).toEqual([]);

        // Observer sentinel — a database this fixture does NOT own — must be
        // untouched by dispose().
        const [before] = await admin<{ oid: string; datname: string }[]>`
            select oid::text as oid, datname from pg_database where datname = 'postgres'
          `;
        expect(before?.datname).toBe('postgres');
        observerBefore = before;
      } finally {
        await ctx.dispose();
      }

      const [[ownedAfter], [observerAfter]] = await Promise.all([
        admin<{ n: string }[]>`
            select count(*)::text as n from pg_database where datname = ${ctx.databaseName}
          `,
        admin<{ oid: string; datname: string }[]>`
            select oid::text as oid, datname from pg_database where datname = 'postgres'
          `,
      ]);
      console.log(`owned database count after dispose: ${ownedAfter?.n}`);
      expect(Number(ownedAfter?.n ?? -1)).toBe(0);
      expect(observerAfter?.oid).toBe(observerBefore?.oid);
      expect(observerAfter?.datname).toBe(observerBefore?.datname);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  }, 240_000);

  it('FIX-FUL-INFRA-012-1 disposes the test database when an assertion fails', async () => {
    const ctx = await createFulcrumTestContext();
    const admin = createSql(resolveAdminUrl(), { max: 1 });
    try {
      // Guarded block mirroring the fixed pattern above: dispose() lives in
      // `finally`, so it must still run even though the assertion inside the
      // `try` deliberately fails. `rejects.toThrow()` proves the assertion
      // really did throw (this isn't a no-op check).
      const guardedFailure = async (): Promise<void> => {
        try {
          expect(1).toBe(2);
        } finally {
          await ctx.dispose();
        }
      };
      await expect(guardedFailure()).rejects.toThrow();

      // Independent admin connection, opened before the failure and reused
      // after it, proves the real database is actually gone post-dispose.
      const [row] = await admin<{ n: string }[]>`
          select count(*)::text as n from pg_database where datname = ${ctx.databaseName}
        `;
      console.log(`owned database count after failure-path dispose: ${row?.n}`);
      expect(Number(row?.n ?? -1)).toBe(0);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  }, 240_000); // real DROP DATABASE ... WITH (FORCE) can wait on a real checkpoint
  // under shared-box contention (up to the fixture's own 150s statement_timeout)
  // — matches the 240s budget already used by the sibling real-Postgres test above.

  it('FUL-INFRA-012 router fixture restores its owned baseline', async () => {
    const artifactRoot = mkdtempSync(join(tmpdir(), 'ful-infra-012-router-'));
    try {
      await withExclusiveRouterBinding({ artifactRoot }, async (fixture) => {
        const baseline = fixture.activateBaseline();
        console.log(`baseline pid=${baseline.receipt?.pid} models=${baseline.modelsCount}`);
        expect(baseline.modelsCount).toBeGreaterThan(0);
        expect(baseline.receipt?.pid ?? 0).toBeGreaterThan(0);

        const alternate = fixture.activateAlternate();
        console.log(`alternate pid=${alternate.receipt?.pid} models=${alternate.modelsCount}`);
        expect(alternate.modelsCount).toBeGreaterThan(0);
        expect(alternate.receipt?.pid).not.toBe(baseline.receipt?.pid);
        expect(alternate.renderedConfigSha256).not.toBe(baseline.renderedConfigSha256);

        // A competing lease from a DIFFERENT owned child process must be
        // refused BEFORE it ever calls fleet stop/start (0 mutations).
        const receiptBeforeCompetitor = fixture.receipts.current();
        const child = spawnSync(
          'bun',
          [
            '-e',
            [
              `const mod = await import(${JSON.stringify(FIXTURES_URL)});`,
              'try {',
              '  mod.acquireExclusiveRouterLease();',
              "  console.log('ACQUIRED_UNEXPECTEDLY');",
              '} catch (err) {',
              '  console.log(err && err.code === mod.FULCRUM_ROUTER_BUSY ? mod.FULCRUM_ROUTER_BUSY : String(err));',
              '}',
            ].join('\n'),
          ],
          { cwd: REPO_ROOT, encoding: 'utf8', timeout: 20_000 }
        );
        const competitorOutput = child.stdout.trim();
        console.log(`competing lease result: ${competitorOutput}`);
        expect(competitorOutput).toBe(FULCRUM_ROUTER_BUSY);

        const receiptAfterCompetitor = fixture.receipts.current();
        expect(receiptAfterCompetitor?.pid).toBe(receiptBeforeCompetitor?.pid);
        expect(receiptAfterCompetitor?.pid).toBe(alternate.receipt?.pid);

        const restored = fixture.restore();
        console.log(`restored pid=${restored.receipt?.pid} models=${restored.modelsCount}`);
        expect(restored.modelsCount).toBeGreaterThan(0);
        expect(restored.renderedConfigSha256).toBe(
          fixture.originalRuntimeSnapshot.renderedConfigSha256
        );
      });
    } finally {
      rmSync(artifactRoot, { recursive: true, force: true });
    }
  }, 180_000);
});
