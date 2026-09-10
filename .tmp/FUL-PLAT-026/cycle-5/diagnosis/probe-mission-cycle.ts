/**
 * FUL-PLAT-026 cycle-5 diagnostic probe (NOT a test — throwaway, real
 * services only). Builds a minimal real capture (1 invocation) to obtain a
 * real committed cycle-0 mission_runs row, then runs the real `mission:cycle`
 * CLI against it and prints full stdout/stderr + exit code so we can read
 * the actual failure instead of guessing.
 */
import { randomBytes, createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createFulcrumTestContext,
  runHolo as rawRunHolo,
  REPO_ROOT,
} from '../../../../tests/harness/fulcrum-fixtures.ts';

const REPO_FILES = [
  '.spec/prds/fulcrum/02-roles.md',
  '.spec/prds/fulcrum/04-uc-lis.md',
  '.spec/prds/fulcrum/05-uc-cyc.md',
  '.spec/prds/fulcrum/07-uc-gate.md',
  '.spec/prds/fulcrum/10-e2e-testing-criteria.md',
];

async function main() {
  const ctx = await createFulcrumTestContext();
  const workDir = mkdtempSync(join(tmpdir(), 'ful-plat-026-diag-'));
  const suffix = randomBytes(4).toString('hex');
  const missionId = `s04-diag-${suffix}`;
  const holo = (argv: string[], timeoutMs: number) =>
    rawRunHolo(argv, {
      timeoutMs,
      env: {
        DATABASE_URL: ctx.databaseUrl,
        DATABASE_URL_OWNER: ctx.databaseUrl,
        HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
      },
    });

  try {
    console.log(`[diag] missionId=${missionId} db=${ctx.databaseName}`);

    const contract = {
      missionId,
      templateKey: 'evidence-research',
      instantiation: 'fulcrum',
      rootQuestion: 'What do the supplied Fulcrum repository requirement documents specify?',
      disconfirmationMultiplier: 2,
      components: [
        {
          component: 'demand',
          kind: 'evidence',
          weight: 0.6,
          gradeFloor: 0,
          recencyWindowDays: 3650,
          halfLifeDays: 3650,
        },
        { component: 'operator_judgment', kind: 'judgment', weight: 0.4 },
      ],
      domainTiers: [{ registrableDomain: 'local.repo', tier: 'primary', tierValue: 1.0 }],
      sourceRules: { banList: [], courtesyDelayMs: 0 },
      cadence: { intervalMinutes: 15 },
      toolGrants: ['hybrid_search'],
    };
    writeFileSync(join(workDir, 'contract.json'), JSON.stringify(contract, null, 2));
    const applyResult = holo(['fulcrum:mission-apply', workDir, '--json'], 60_000);
    console.log(`[diag] mission-apply exit=${applyResult.exitCode}`);
    if (applyResult.exitCode !== 0) {
      throw new Error(`mission-apply failed: ${applyResult.stderr || applyResult.stdout}`);
    }

    const artifacts = REPO_FILES.map((relPath) => {
      const bytes = readFileSync(join(REPO_ROOT, relPath));
      return {
        path: relPath,
        title: relPath,
        sourceUrl: `file://${join(REPO_ROOT, relPath)}`,
        sourceDomain: 'local.repo',
        retrievedAt: new Date().toISOString(),
        sha256: createHash('sha256').update(bytes).digest('hex'),
      };
    });
    const manifestPath = join(workDir, 'import-manifest.json');
    writeFileSync(manifestPath, JSON.stringify({ schemaVersion: 1, artifacts }, null, 2));

    const importResult = holo(
      [
        'fulcrum:binding-pack',
        'import',
        '--mission',
        missionId,
        '--manifest',
        manifestPath,
        '--label',
        's04-diag-v1',
        '--max-output-tokens',
        '4096',
        '--json',
      ],
      60_000
    );
    console.log(`[diag] pack import exit=${importResult.exitCode}`);
    if (importResult.exitCode !== 0) {
      throw new Error(`pack import failed: ${importResult.stderr || importResult.stdout}`);
    }
    const packA = JSON.parse(importResult.stdout) as { packId: string; packDigest: string };
    console.log(`[diag] packId=${packA.packId}`);

    console.log('[diag] starting capture (1 invocation) — this makes real ASSAY+CHALLENGE fleet calls...');
    const t0 = Date.now();
    const captureResult = holo(
      [
        'fulcrum:binding-capture',
        'run',
        '--mission',
        missionId,
        '--pack',
        packA.packId,
        '--invocations',
        '1',
        '--idempotency-key',
        's04-diag-capture-A',
        '--json',
      ],
      1_800_000
    );
    console.log(
      `[diag] capture exit=${captureResult.exitCode} elapsedMs=${Date.now() - t0}`
    );
    const captureA = JSON.parse(captureResult.stdout) as {
      captureId: string;
      runIds: string[];
      invocations: Array<{ stage: string; status: string; ordinal: number; errorCode: string | null }>;
    };
    console.log(
      '[diag] capture invocations:',
      captureA.invocations.map((i) => `${i.stage}#${i.ordinal}=${i.status}${i.errorCode ? `(${i.errorCode})` : ''}`)
    );
    const runId = captureA.runIds[0];
    console.log(`[diag] runId=${runId}`);
    if (!runId) throw new Error('no runId from capture');

    // Derive cycle-0 attribution — this synthesizes the mission_runs row via
    // ensureCaptureDerivedMissionRun (cycle-attribution.ts), exactly what the
    // real integration test does before calling mission:cycle.
    const attribResult = holo(['fulcrum:binding-attribution', runId, '--json'], 30_000);
    console.log(`[diag] binding-attribution exit=${attribResult.exitCode}`);
    console.log('[diag] binding-attribution stdout:', attribResult.stdout.slice(0, 2000));
    if (attribResult.exitCode !== 0) {
      console.log('[diag] binding-attribution stderr:', attribResult.stderr);
      throw new Error('binding-attribution failed — cannot proceed to mission:cycle probe');
    }

    console.log('[diag] starting REAL mission:cycle probe...');
    const t1 = Date.now();
    const cycleResult = holo(['mission:cycle', runId, '--json'], 1_200_000);
    console.log(
      `[diag] mission:cycle exit=${cycleResult.exitCode} elapsedMs=${Date.now() - t1}`
    );
    console.log('[diag] mission:cycle STDOUT:\n', cycleResult.stdout);
    console.log('[diag] mission:cycle STDERR:\n', cycleResult.stderr);

    writeFileSync(
      join('/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-04-compare-a-local-model-swap-on-identical-evidence/FUL-PLAT-026/.tmp/FUL-PLAT-026/cycle-5/diagnosis', 'result.json'),
      JSON.stringify(
        {
          missionId,
          runId,
          captureInvocations: captureA.invocations,
          missionCycle: {
            exitCode: cycleResult.exitCode,
            stdout: cycleResult.stdout,
            stderr: cycleResult.stderr,
            elapsedMs: Date.now() - t1,
          },
        },
        null,
        2
      )
    );
    console.log('[diag] DONE — result.json written');
  } finally {
    await ctx.dispose();
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[diag] FATAL', err);
  process.exit(1);
});
