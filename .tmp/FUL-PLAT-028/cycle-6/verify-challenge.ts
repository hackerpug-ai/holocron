/**
 * FUL-PLAT-028 cycle-6 fast verification (not part of the task's file scope,
 * not committed as source) — a SINGLE real ASSAY+CHALLENGE pair against the
 * live fleet, in an isolated test-owned PostgreSQL, using the pinned
 * five-source pack, proving the CHALLENGE (convergent) invocation reaches
 * status 'completed' with >=1 emitted attempt after the "always emit a
 * best-effort candidate" prompt change (cycle-6 fix for the model reasoning
 * claims are accurate and returning [] by default).
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFulcrumTestContext, runHolo as rawRunHolo } from '../../../tests/harness/fulcrum-fixtures.ts';

const REPO_FILES = [
  '.spec/prds/fulcrum/02-roles.md',
  '.spec/prds/fulcrum/04-uc-lis.md',
  '.spec/prds/fulcrum/05-uc-cyc.md',
  '.spec/prds/fulcrum/07-uc-gate.md',
  '.spec/prds/fulcrum/10-e2e-testing-criteria.md',
];

async function main() {
  const ctx = await createFulcrumTestContext();
  const workDir = mkdtempSync(join(tmpdir(), 'ful-plat-028-c6-'));
  const suffix = randomBytes(4).toString('hex');
  const missionId = `s04-c6-verify-${suffix}`;

  function holo(argv: string[], timeoutMs: number) {
    return rawRunHolo(argv, {
      timeoutMs,
      env: {
        DATABASE_URL: ctx.databaseUrl,
        DATABASE_URL_OWNER: ctx.databaseUrl,
        HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
      },
    });
  }

  try {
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
    if (applyResult.exitCode !== 0) {
      throw new Error(`mission-apply failed: ${applyResult.stderr || applyResult.stdout}`);
    }

    const artifacts = REPO_FILES.map((relPath) => {
      const bytes = readFileSync(join(ctx.worktreeRoot, relPath));
      return {
        path: relPath,
        title: relPath,
        sourceUrl: `file://${join(ctx.worktreeRoot, relPath)}`,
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
        's04-c6-verify',
        '--max-output-tokens',
        '4096',
        '--json',
      ],
      60_000
    );
    if (importResult.exitCode !== 0) {
      throw new Error(`import failed: ${importResult.stderr || importResult.stdout}`);
    }
    const pack = JSON.parse(importResult.stdout.trim());
    console.log('pack.packId =', pack.packId);
    console.log('pack.sources.length =', pack.sources?.length);

    const captureResult = holo(
      [
        'fulcrum:binding-capture',
        'run',
        '--mission',
        missionId,
        '--pack',
        pack.packId,
        '--invocations',
        '1',
        '--idempotency-key',
        `s04-c6-verify-${suffix}`,
        '--json',
      ],
      420_000
    );
    console.log('capture exitCode =', captureResult.exitCode);
    const stdout = captureResult.stdout.trim();
    if (!stdout) {
      console.error('STDERR:', captureResult.stderr);
      throw new Error('binding-capture run produced no stdout');
    }
    const capture = JSON.parse(stdout);
    console.log('capture.status =', capture.status);
    for (const inv of capture.invocations) {
      console.log(
        `  invocation stage=${inv.stage} status=${inv.status} emittedCount=${inv.emittedCount} errorCode=${inv.errorCode} binding.servedModel=${inv.binding?.servedModel ?? null}`
      );
    }
    const completedChallengeWithAttempt = capture.invocations.find(
      (i: { stage: string; status: string; emittedCount: number }) =>
        i.stage === 'CHALLENGE' && i.status === 'completed' && i.emittedCount >= 1
    );
    const completedChallengeEmpty = capture.invocations.find(
      (i: { stage: string; status: string; emittedCount: number }) =>
        i.stage === 'CHALLENGE' && i.status === 'completed' && i.emittedCount === 0
    );
    let resultLine: string;
    if (completedChallengeWithAttempt) {
      resultLine =
        `RESULT: PASS — CHALLENGE reached status=completed with emittedCount=` +
        `${completedChallengeWithAttempt.emittedCount} (>=1 emitted refuting-claim attempt).`;
      exitCode = 0;
    } else if (completedChallengeEmpty) {
      resultLine =
        'RESULT: FAIL — CHALLENGE completed but emittedCount=0 (model still returned [] as its ' +
        'default); the "always emit best-effort" prompt change did not change model behavior for ' +
        'this run.';
      exitCode = 1;
    } else {
      resultLine = 'RESULT: FAIL — no CHALLENGE invocation reached status=completed at all.';
      exitCode = 1;
    }
    console.log(resultLine);
    // Write the verdict to disk BEFORE attempting DB teardown, which the
    // real fixture notes can take minutes on its own — never lose evidence
    // to a slow DROP DATABASE.
    writeFileSync(join('.tmp', 'FUL-PLAT-028', 'cycle-6', 'RESULT.txt'), resultLine + '\n');
    writeFileSync(
      join('.tmp', 'FUL-PLAT-028', 'cycle-6', 'green', 'capture.json'),
      JSON.stringify(capture, null, 2)
    );
  } finally {
    await ctx.dispose();
    rmSync(workDir, { recursive: true, force: true });
  }
}

let exitCode = 1;
main()
  .then(() => process.exit(exitCode))
  .catch((err) => {
    console.error('VERIFY_FAILED:', err);
    process.exit(1);
  });
