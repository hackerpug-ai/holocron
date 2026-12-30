/**
 * D-447 M-504 inert regression tests covering all t93-verdict.json findings:
 * - F1 (M9/H1/H2/M1/M2/M3/L4): no speculative exclusive startup/kill/containment
 *   code; fail-closed refusal naming exact missing 8791 ownership guarantees.
 * - F1 (M8): F1 closed before any fixture contact without blocking siblings or
 *   weakening F1 deadlines/assertions.
 * - H3/M4/M7/L1: failed door boot/teardown preserves teardown state, closure
 *   receipt, door logs, original errors (AggregateError), and secret redaction.
 * - AC-4 (M5/M6/M7/L2/L3): checked PostgreSQL shutdown, startup-identity refusal,
 *   signal/exit diagnostics, unclosed startup lifetime tracking, read-back +
 *   fsync log retention before deletion, test-failure preservation, and archive
 *   preservation on failure.
 *
 * Strictly inert: pure local branches and synthetic temp files only. Never
 * invokes real service startup, processes, sockets, probes, or binds.
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import * as DoorHarness from '../../../archive/tests/harness/door-harness.ts';
import {
  type DoorClosureReceipt,
  DoorOwnershipError,
  handleDoorBootFailure,
  parseProcessGroupId,
  planDoorStartup,
} from '../../../archive/tests/harness/door-harness.ts';
import {
  assertCapturedPostmasterIdentity,
  ClusterRefusedError,
  ClusterShutdownError,
  executeCheckedClusterStop,
  formatFailedStopDiagnostic,
  matchesPostmasterIdentity,
  parsePostmasterPid,
} from '../../src/migrate/local-cluster.ts';
import {
  type FixtureLifetimeSummary,
  finalizeAbandonFixture,
  finalizeWayBackRoot,
  redactEvidenceText,
  resolveEvidenceDir,
} from '../integration/way-back/fixture-evidence.ts';
import * as WayBackHarness from '../integration/way-back/harness.ts';
import {
  type DoorTracker,
  runWithTrackedTeardown,
  startDoorTracked,
  stopDoorTracked,
  withRollbackWorld,
} from '../integration/way-back/harness.ts';

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('M-504 — F1 fail-closed refusal without speculative paths or sibling blockage', () => {
  it('M9/H1/H2/M1/M2/M3/L4: removes speculative unsupported exclusive startup, readiness, kill, and containment paths', () => {
    const exportedDoorHarness: Record<string, unknown> = DoorHarness;
    for (const removed of [
      'validateExclusiveDoorOwnership',
      'buildExclusiveWranglerArgs',
      'parseWranglerReadyOrigin',
      'awaitOwnedDoorReady',
      'stopExclusiveDoor',
    ]) {
      expect(exportedDoorHarness[removed], `${removed} should be removed`).toBeUndefined();
    }

    const doorHarnessSrc = readFileSync(
      join(REPO_ROOT, 'packages/archive/tests/harness/door-harness.ts'),
      'utf8'
    );
    expect(doorHarnessSrc).not.toMatch(/\bfunction startExclusiveDoor\b/);
    expect(doorHarnessSrc).not.toMatch(/\breleaseContainment\b/);
    expect(doorHarnessSrc).not.toMatch(/\bverifyBoundEndpoint\b/);

    let caught: unknown;
    try {
      planDoorStartup({ exclusive: true }, 8791, { targetUrl: undefined, exclusive: undefined });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DoorOwnershipError);
    const err = caught as DoorOwnershipError;
    expect(err.code).toBe('UNSUPPORTED_EXCLUSIVE_OWNERSHIP');
    expect(err.missingGuarantees.length).toBeGreaterThanOrEqual(4);
    expect(err.message).toMatch(/8791/);
    expect(err.message).toMatch(/inspector/i);
    expect(err.message).toMatch(/ready line|bound/i);

    expect(() => planDoorStartup({}, 8791, { targetUrl: undefined, exclusive: '1' })).toThrowError(
      DoorOwnershipError
    );
    expect(() =>
      planDoorStartup({}, 8791, { targetUrl: undefined, exclusive: 'stdout-ready-line' })
    ).toThrowError(DoorOwnershipError);
    expect(() =>
      planDoorStartup({ exclusive: true }, 8791, {
        targetUrl: 'https://example.invalid/mcp',
        exclusive: undefined,
      })
    ).toThrowError(DoorOwnershipError);
    expect(planDoorStartup({}, 8791, { targetUrl: undefined, exclusive: undefined })).toEqual({
      mode: 'legacy',
      port: 8791,
    });
    expect(
      planDoorStartup({}, 8791, {
        targetUrl: 'https://example.invalid/mcp',
        exclusive: undefined,
      })
    ).toEqual({ mode: 'remote', url: 'https://example.invalid/mcp' });
  });

  it('M8: keeps F1 proof closed before any fixture contact while leaving sibling cases unblocked', async () => {
    let workCalled = false;
    await expect(
      withRollbackWorld(
        async () => {
          workCalled = true;
        },
        { exclusiveDoor: true }
      )
    ).rejects.toThrowError(DoorOwnershipError);
    expect(workCalled).toBe(false);

    const exportedWayBackHarness: Record<string, unknown> = WayBackHarness;
    expect(exportedWayBackHarness.resolveRollbackDoorConfig).toBeUndefined();

    const wayBackTestSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/way-back.test.ts'),
      'utf8'
    );
    const describeIdx = wayBackTestSrc.indexOf("describe('rollback suite',");
    const aroundAllIdx = wayBackTestSrc.indexOf('aroundAll(');
    const f1Idx = wayBackTestSrc.indexOf(
      "'F1 loses only the advisory lock session in reconcile and restores both doors'"
    );
    expect(describeIdx, 'siblings should be grouped in rollback suite describe').toBeGreaterThan(
      -1
    );
    expect(aroundAllIdx).toBeGreaterThan(describeIdx);
    expect(
      f1Idx,
      'F1 must sit outside rollback suite describe so -t skips siblings aroundAll'
    ).toBeGreaterThan(wayBackTestSrc.lastIndexOf('});\n\nit('));
    const f1Block = wayBackTestSrc.slice(f1Idx);
    expect(f1Block).toContain('exclusiveDoor: true');
  });

  it('F1-pid: parseProcessGroupId rejects unsafe numeric pidfile values (0, 1, negative, overflow)', () => {
    expect(parseProcessGroupId('0')).toBeNull();
    expect(parseProcessGroupId('1')).toBeNull();
    expect(parseProcessGroupId('-1')).toBeNull();
    expect(parseProcessGroupId('-4242')).toBeNull();
    expect(parseProcessGroupId('9007199254740993')).toBeNull();
    expect(parseProcessGroupId('4242\nextra')).toBeNull();
    expect(parseProcessGroupId('')).toBeNull();
    expect(parseProcessGroupId('  4242  ')).toBe(4242);
  });

  it('H3/M4/M7: failed door boot and teardown preserve teardown state, closure receipt, door logs, and original error', async () => {
    const bootErr = new Error('wrangler dev did not answer on http://127.0.0.1:8791/');
    const failReceipt: DoorClosureReceipt = {
      pgid: 9123,
      closed: false,
      groupGone: false,
      pidfileRemoved: false,
      persistDirDisposed: false,
      error: 'group 9123 survived SIGKILL grace',
    };

    let bootCaught: unknown;
    try {
      await handleDoorBootFailure(
        bootErr,
        async () => {
          throw new DoorOwnershipError('CHECKED_TEARDOWN_FAILED', 'group survived SIGKILL', [], {
            receipt: failReceipt,
            doorLogs: 'partial wrangler output',
            teardownFailed: true,
          });
        },
        () => 'partial wrangler output'
      );
    } catch (error) {
      bootCaught = error;
    }
    expect(bootCaught).toBeInstanceOf(DoorOwnershipError);
    const bootDoorErr = bootCaught as DoorOwnershipError;
    expect(bootDoorErr.teardownFailed).toBe(true);
    expect(bootDoorErr.receipt).toEqual(failReceipt);
    expect(bootDoorErr.doorLogs).toBe('partial wrangler output');
    expect(bootDoorErr.cause).toBeInstanceOf(AggregateError);
    expect((bootDoorErr.cause as AggregateError).errors[0]).toBe(bootErr);

    // Clean stop after boot failure still surfaces the original boot error unchanged.
    await expect(
      handleDoorBootFailure(
        bootErr,
        async () => ({
          pgid: 9123,
          closed: true,
          groupGone: true,
          pidfileRemoved: true,
          persistDirDisposed: false,
        }),
        () => 'clean stop log'
      )
    ).rejects.toBe(bootErr);

    const startTracker: DoorTracker = {
      teardownFailed: false,
      teardownError: null,
      closureReceipt: null,
      secrets: [],
    };
    await expect(
      startDoorTracked(async () => {
        throw bootCaught;
      }, startTracker)
    ).rejects.toBe(bootCaught);
    expect(startTracker.teardownFailed).toBe(true);
    expect(startTracker.closureReceipt).toEqual(failReceipt);
    expect(startTracker.logs).toBe('partial wrangler output');

    const stopTracker: DoorTracker = {
      teardownFailed: false,
      teardownError: null,
      closureReceipt: null,
      secrets: [],
    };
    await expect(
      stopDoorTracked(
        {
          stop: async () => {},
          stopChecked: async () => {
            throw bootCaught;
          },
          logs: () => 'door log on stop failure',
        },
        stopTracker
      )
    ).rejects.toBe(bootCaught);
    expect(stopTracker.teardownFailed).toBe(true);
    expect(stopTracker.closureReceipt).toEqual(failReceipt);
    expect(stopTracker.logs).toBe('door log on stop failure');

    const origErr = new Error('assertion failed in test body');
    const tearErr = new Error('door stop failed');
    let combined: unknown;
    try {
      await runWithTrackedTeardown(
        async () => {
          throw origErr;
        },
        async () => {
          throw tearErr;
        }
      );
    } catch (error) {
      combined = error;
    }
    expect(combined).toBeInstanceOf(AggregateError);
    expect((combined as AggregateError).errors).toEqual([origErr, tearErr]);
  });

  it('L1: savedToken is registered for redaction and receipt error text is redacted', () => {
    const harnessSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/harness.ts'),
      'utf8'
    );
    expect(harnessSrc).toMatch(/tracker\?\.secrets\.push\([^)]*shareToken/);

    const root = makeTempDir('m504-l1-root-');
    const transcriptDir = join(root, 'copy-1', 'way-back', 'win-1');
    mkdirSync(transcriptDir, { recursive: true });
    writeFileSync(join(transcriptDir, 'transcript.json'), '{"status":"failed"}\n', 'utf8');
    const evidenceDir = makeTempDir('m504-l1-ev-');

    const res = finalizeWayBackRoot({
      fixtureId: 'wb-l1',
      sourceRoot: root,
      evidenceDir,
      doorLogs: 'token mcp-secret-saved-token-999 leaked\n',
      doorClosureReceipt: {
        pgid: 4242,
        closed: false,
        groupGone: false,
        pidfileRemoved: false,
        persistDirDisposed: false,
        error: 'failed while carrying Bearer synth_err_tok_777 and mcp-secret-saved-token-999',
      },
      teardownFailed: true,
      teardownError: 'stop error postgres://u:pw_secret_888@127.0.0.1:5432/db',
      extraSecrets: ['mcp-secret-saved-token-999'],
    });
    expect(res.rootDeleted).toBe(false);
    expect(existsSync(root)).toBe(true);
    expect(res.retainedReceiptPath).toBeTruthy();
    const receiptRaw = readFileSync(res.retainedReceiptPath as string, 'utf8');
    expect(receiptRaw).not.toContain('mcp-secret-saved-token-999');
    expect(receiptRaw).not.toContain('synth_err_tok_777');
    expect(receiptRaw).not.toContain('pw_secret_888');
    expect(JSON.parse(receiptRaw).transcripts[0].retainedReadBackVerified).toBe(true);
  });
});

describe('M-504 — AC-4 checked PostgreSQL shutdown, log retention, and preservation', () => {
  it('L3: local-cluster refuses null postmaster identity at startup and formats signal/exit failure diagnostics', () => {
    expect(() =>
      assertCapturedPostmasterIdentity('/tmp/awb-synth/pg', '/tmp/awb-synth/pg/postgres.log', null)
    ).toThrowError(ClusterRefusedError);
    expect(() =>
      assertCapturedPostmasterIdentity(
        '/tmp/awb-synth/pg',
        '/tmp/awb-synth/pg/postgres.log',
        '0\nbad\n'
      )
    ).toThrowError(ClusterRefusedError);

    const parsed = assertCapturedPostmasterIdentity(
      '/tmp/awb-synth/pg',
      '/tmp/awb-synth/pg/postgres.log',
      '43210\n/tmp/awb-synth/pg\n1798600000\n55432\n/tmp/awb-synth/pg/sockets\n'
    );
    expect(parsed).toMatchObject({ pid: 43210, port: 55432 });
    expect(matchesPostmasterIdentity(parsed, { ...parsed })).toBe(true);
    expect(matchesPostmasterIdentity(parsed, { ...parsed, startEpoch: 1798600999 })).toBe(false);
    expect(parsePostmasterPid('1\n/tmp/pg\n1798600000\n55432\n/tmp/pg/sockets\n')).toBeNull();

    const diag = formatFailedStopDiagnostic({
      lifetimeId: 'life-1',
      dataDir: '/tmp/awb-synth/pg',
      logFile: '/tmp/awb-synth/pg/postgres.log',
      reason: 'pg-ctl-stop-failed',
      stopError: 'pg_ctl stop exited 1',
      statusError: null,
      stopStderr: 'server does not shut down',
    });
    expect(diag).toContain('pg-ctl-stop-failed');
    expect(diag).toContain('/tmp/awb-synth/pg/postgres.log');
  });

  it('AC4-stop: executeCheckedClusterStop verifies identity, checks status=3, and preserves hooks on failure', () => {
    const expectedIdentity = {
      pid: 7777,
      dataDir: '/tmp/awb-synth/pg',
      startEpoch: 1798600100,
      port: 55432,
      socketDir: '/tmp/awb-synth/pg/sockets',
    };
    const pidText = '7777\n/tmp/awb-synth/pg\n1798600100\n55432\n/tmp/awb-synth/pg/sockets\n';

    // Clean stop calls removeHooks only after pg_ctl stop=0, pid absent, pg_ctl status=3.
    {
      let pidExists = true;
      const order: string[] = [];
      const ok = executeCheckedClusterStop({
        lifetimeId: 'life-ok',
        dataDir: '/tmp/awb-synth/pg',
        logFile: '/tmp/awb-synth/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => pidExists,
        readPidFile: () => pidText,
        runPgCtl: (args) => {
          const action = args.at(-1) ?? '';
          order.push(action);
          if (action === 'stop') {
            pidExists = false;
            return { status: 0, signal: null, stderr: '' };
          }
          return { status: 3, signal: null, stderr: '' };
        },
        removeHooks: () => {
          order.push('removeHooks');
        },
      });
      expect(ok.closed).toBe(true);
      expect(order).toEqual(['stop', 'status', 'removeHooks']);
    }

    // Reused identity refuses pg_ctl stop and preserves hooks.
    {
      let invoked = false;
      let removed = false;
      const mismatch = executeCheckedClusterStop({
        lifetimeId: 'life-reused',
        dataDir: '/tmp/awb-synth/pg',
        logFile: '/tmp/awb-synth/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => true,
        readPidFile: () =>
          '7777\n/tmp/awb-synth/pg\n1798609999\n55432\n/tmp/awb-synth/pg/sockets\n',
        runPgCtl: () => {
          invoked = true;
          return { status: 0, signal: null, stderr: '' };
        },
        removeHooks: () => {
          removed = true;
        },
      });
      expect(mismatch.closed).toBe(false);
      expect(mismatch.reason).toBe('identity-mismatch');
      expect(invoked).toBe(false);
      expect(removed).toBe(false);
    }

    // Failed stop, lingering pidfile, and status != 3 all keep hooks attached.
    {
      let removed = false;
      const failed = executeCheckedClusterStop({
        lifetimeId: 'life-fail',
        dataDir: '/tmp/awb-synth/pg',
        logFile: '/tmp/awb-synth/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => true,
        readPidFile: () => pidText,
        runPgCtl: () => ({ status: 1, signal: null, stderr: 'stop failed' }),
        removeHooks: () => {
          removed = true;
        },
      });
      expect(failed.closed).toBe(false);
      expect(failed.reason).toBe('pg-ctl-stop-failed');
      expect(removed).toBe(false);
      expect(new ClusterShutdownError(failed).exitCode).toBe(4);

      const lingering = executeCheckedClusterStop({
        lifetimeId: 'life-lingering',
        dataDir: '/tmp/awb-synth/pg',
        logFile: '/tmp/awb-synth/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => true,
        readPidFile: () => pidText,
        runPgCtl: () => ({ status: 0, signal: null, stderr: '' }),
        removeHooks: () => {
          removed = true;
        },
      });
      expect(lingering.closed).toBe(false);
      expect(lingering.reason).toBe('postmaster-pid-remained');
      expect(removed).toBe(false);

      const stillRunning = executeCheckedClusterStop({
        lifetimeId: 'life-up',
        dataDir: '/tmp/awb-synth/pg',
        logFile: '/tmp/awb-synth/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => false,
        readPidFile: () => '',
        runPgCtl: () => ({ status: 0, signal: null, stderr: 'running' }),
        removeHooks: () => {
          removed = true;
        },
      });
      expect(stillRunning.closed).toBe(false);
      expect(stillRunning.reason).toBe('pg-ctl-status-not-stopped');
      expect(removed).toBe(false);

      const already = executeCheckedClusterStop({
        lifetimeId: 'life-already',
        dataDir: '/tmp/awb-synth/pg',
        logFile: '/tmp/awb-synth/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => false,
        readPidFile: () => '',
        runPgCtl: () => ({ status: 3, signal: null, stderr: 'no server running' }),
        removeHooks: () => {
          removed = true;
        },
      });
      expect(already.closed).toBe(true);
      expect(already.alreadyStopped).toBe(true);
      expect(removed).toBe(true);
    }
  });

  it('M5/L2: preserves root on test failure without evidenceDir, enforces mandatory retention, fsyncs/reads back, and preserves archive on failure', async () => {
    expect(resolveEvidenceDir(undefined, '')).toBeUndefined();
    expect(redactEvidenceText('Bearer synth_tok_123').text).not.toContain('synth_tok_123');

    const makeClosed = (pgDir: string): FixtureLifetimeSummary[] => [
      {
        phase: 'setup-init',
        lifetimeId: 'life-1',
        closed: true,
        stopReceipt: {
          lifetimeId: 'life-1',
          dataDir: pgDir,
          logFile: join(pgDir, 'postgres.log'),
          closed: true,
          alreadyStopped: false,
          hooksRemoved: true,
          reason: 'closed',
          expectedPid: 1001,
          observedPidBeforeStop: 1001,
          stopInvoked: true,
          stopStatus: 0,
          stopSignal: null,
          stopError: null,
          stopStderr: '',
          postmasterPidPresentAfterStop: false,
          statusExitCode: 3,
          statusError: null,
          checkedAt: '2026-12-30T04:00:02.000Z',
        },
      },
    ];

    // M5a: when test failed and HOLO_WAY_BACK_EVIDENCE_DIR is unset, preserve root & postgres.log without masking test error.
    {
      const sourceRoot = makeTempDir('m504-m5-failtest-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'synthetic pg log\n', 'utf8');
      let archiveDisposed = false;

      const res = await finalizeAbandonFixture({
        fixtureId: 'fix-m5-fail',
        label: 'AC-4',
        sourceRoot,
        pgDir,
        lifetimes: makeClosed(pgDir),
        testFailed: true,
        disposeProxy: async () => {},
        disposeArchive: () => {
          archiveDisposed = true;
        },
      });
      expect(res.rootDeleted).toBe(false);
      expect(existsSync(join(pgDir, 'postgres.log'))).toBe(true);
      expect(archiveDisposed).toBe(true);
    }

    // M5b: requireRetention=true without evidenceDir fails closed and preserves both root and archive.
    {
      const sourceRoot = makeTempDir('m504-m5-req-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'synthetic pg log\n', 'utf8');
      let archiveDisposed = false;

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-m5-req',
          label: 'AC-4',
          sourceRoot,
          pgDir,
          lifetimes: makeClosed(pgDir),
          requireRetention: true,
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/HOLO_WAY_BACK_EVIDENCE_DIR|retention/i);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }

    // L2: failed shutdown preserves BOTH sourceRoot AND archive (disposeArchive NOT called on failure).
    {
      const sourceRoot = makeTempDir('m504-l2-fail-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'synthetic pg log\n', 'utf8');
      writeFileSync(join(pgDir, 'postmaster.pid'), '1001\n', 'utf8');
      let archiveDisposed = false;

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-l2-fail',
          label: 'AC-4',
          sourceRoot,
          pgDir,
          lifetimes: makeClosed(pgDir),
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/preserved/i);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }

    // L2: clean retention fsyncs, reads back from disk, verifies sha256, and deletes root only after verification.
    {
      const sourceRoot = makeTempDir('m504-l2-ok-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      const logText = 'life 1\nlife 2\nlife 3\n';
      writeFileSync(join(pgDir, 'postgres.log'), logText, 'utf8');
      const evidenceDir = makeTempDir('m504-l2-ev-');

      const res = await finalizeAbandonFixture({
        fixtureId: 'fix-l2-ok',
        label: 'AC-4',
        sourceRoot,
        pgDir,
        evidenceDir,
        lifetimes: makeClosed(pgDir),
        disposeProxy: async () => {},
        disposeArchive: () => {},
      });
      expect(res.rootDeleted).toBe(true);
      expect(existsSync(sourceRoot)).toBe(false);
      const expectedHash = createHash('sha256').update(logText).digest('hex');
      expect(res.receipt).toMatchObject({
        sourceSha256: expectedHash,
        retainedSha256: expectedHash,
        retainedReadBackVerified: true,
        rootDeleted: true,
      });
    }

    // Symlinked postgres.log fails closed and preserves both root and archive.
    {
      const sourceRoot = makeTempDir('m504-sym-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      const target = join(sourceRoot, 'other.txt');
      writeFileSync(target, 'not a log', 'utf8');
      symlinkSync(target, join(pgDir, 'postgres.log'));
      const evidenceDir = makeTempDir('m504-sym-ev-');
      let archiveDisposed = false;

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-sym',
          label: 'AC-4',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes: makeClosed(pgDir),
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/symlink|regular file/i);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }
  });

  it('M6/M7: abandon.test.ts records unclosed lifetime before startCluster and preserves both work and stop errors', () => {
    const abandonSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/abandon.test.ts'),
      'utf8'
    );
    const withOldBlock = abandonSrc.slice(
      abandonSrc.indexOf('async function withOld'),
      abandonSrc.indexOf('async function partialCopy')
    );
    expect(withOldBlock.indexOf('closed: false')).toBeGreaterThan(-1);
    expect(withOldBlock.indexOf('closed: false')).toBeLessThan(
      withOldBlock.indexOf('await startCluster(pg)')
    );
    expect(withOldBlock).toContain('AggregateError');
    expect(abandonSrc).toContain("task.result?.state === 'fail'");
  });

  it('STATIC-INV-1: preserves F1/AC-4 deadlines, assertions, titles, and PostgreSQL default durability', () => {
    const holoCli = readFileSync(
      join(REPO_ROOT, 'packages/archive/tests/harness/holo-cli.ts'),
      'utf8'
    );
    const wayBackTest = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/way-back.test.ts'),
      'utf8'
    );
    const abandonTest = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/abandon.test.ts'),
      'utf8'
    );
    const localClusterSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/src/migrate/local-cluster.ts'),
      'utf8'
    );

    expect(holoCli).toMatch(/const CLI_TIMEOUT_MS = 180_000;/);
    expect(wayBackTest).toMatch(/const timeout = 300_000;/);
    expect(wayBackTest).toMatch(/1_800_000/);
    expect(wayBackTest).toContain(
      'F1 loses only the advisory lock session in reconcile and restores both doors'
    );
    expect(abandonTest).toMatch(/const timeout = 180_000;/);
    expect(abandonTest).toContain(
      'AC-4 names missing and altered files and missing documents without a pause or mark'
    );
    expect(localClusterSrc).not.toMatch(/fsync\s*=\s*off/i);
    expect(localClusterSrc).not.toMatch(/synchronous_commit\s*=\s*off/i);
    expect(localClusterSrc).not.toMatch(/full_page_writes\s*=\s*off/i);
    expect(localClusterSrc).not.toMatch(/wal_sync_method/i);
  });
});
