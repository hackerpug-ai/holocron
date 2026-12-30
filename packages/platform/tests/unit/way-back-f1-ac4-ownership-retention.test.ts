/**
 * D-447 inert regression tests covering t93, t95, and t96 findings:
 * - F1 (t93 M9/H1/H2/M1/M2/M3/L4): no speculative exclusive startup/kill/containment
 *   code; fail-closed refusal naming exact missing 8791 ownership guarantees.
 * - F1 (t93 M8, t95 M3/L3/L6): F1 closed before any fixture contact (under inert
 *   DOOR_TARGET_URL guard), separate 1_800_000 ms aroundAll vs 300_000 ms F1 body
 *   boundary preserved, sibling rollback suite unblocked, and early exclusive refusal
 *   enforced in withWorld/withRehearsalWorld/partialCopy.
 * - Door harness (t93 H3/M4/M7, t95 L1/L2, t96 L1): ESRCH-only liveness proof,
 *   observed pidfileRemoved, exit hook preserving pidfile + owned dir after failed
 *   checked stop, failed boot/teardown state + receipt + logs + AggregateError, and
 *   failed boot with clean stop retaining redacted door.log + closure receipt.
 * - Way-back base & evidence (t93 L1/L2, t95 M4/L4/L5, t96 M3): withBase wiring
 *   preserves root & archive on door/retention failure, surfaces retention errors even
 *   when door teardown failed, tracks suite task outcomes under aroundAll without
 *   needing runSuite() to reject, preserves on failed or unknown outcome, and records
 *   accurate testOutcome/testFailed receipts.
 * - AC-4 & abandon fixture (t93 M5/M6/M7/L2/L3, t95 H1/M1/M2/M4/L4, t96 M1/M2/L2):
 *   missing pid or failed stop never certifies clean and avoids signals against
 *   uncertain ownership; pending door/proxy creations block deletion and stop/dispose
 *   late arrivals; bounded disposal steps; receipt written even if postgres.log is
 *   unavailable; caught removal/rewrite errors; startupCleanup recorded on lifetimes;
 *   original Vitest onTestFinished default preserved (no 60s override).
 *
 * Strictly inert: pure local branches and synthetic temp files only. Never invokes
 * real service startup, processes, sockets, probes, or binds.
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
  createDoorExitCleanup,
  type DoorClosureReceipt,
  DoorOwnershipError,
  handleDoorBootFailure,
  parseProcessGroupId,
  planDoorStartup,
  probeGroupLiveness,
  removeOwnedPidfile,
} from '../../../archive/tests/harness/door-harness.ts';
import * as MigrateExport from '../../src/migrate/export.ts';
import {
  assertCapturedPostmasterIdentity,
  ClusterRefusedError,
  ClusterShutdownError,
  type ClusterStopReceipt,
  executeCheckedClusterStop,
  formatFailedStopDiagnostic,
  matchesPostmasterIdentity,
  parsePostmasterPid,
  verifyStartedClusterOrCleanup,
} from '../../src/migrate/local-cluster.ts';
import { rehearse } from '../../src/migrate/rehearse.ts';
import { snapshotPaths, writeSnapshotManifest } from '../../src/migrate/snapshot-layout.ts';
import * as MigrateSourceMod from '../../src/migrate/source.ts';
import * as FixtureEvidence from '../integration/way-back/fixture-evidence.ts';
import {
  createAbandonDoorState,
  type FixtureLifetimeSummary,
  finalizeAbandonFixture,
  finalizeWayBackRoot,
  recordAbandonDoorBootFailure,
  redactEvidenceText,
  resolveEvidenceDir,
  runTrackedClusterLifetime,
} from '../integration/way-back/fixture-evidence.ts';
import * as WayBackHarness from '../integration/way-back/harness.ts';
import {
  type DoorTracker,
  runWayBackBaseLifecycle,
  runWithTrackedTeardown,
  startDoorTracked,
  stopDoorTracked,
  withRehearsalWorld,
  withRollbackWorld,
  withWorld,
} from '../integration/way-back/harness.ts';

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

/**
 * Guards real world entry points during inert refusal checks so that even if
 * exclusive refusal ever regressed, `withBase` would throw immediately before
 * touching Postgres, Wrangler, or any archive fixture.
 */
async function withInertTargetUrlGuard<T>(fn: () => Promise<T>): Promise<T> {
  const prev = process.env.DOOR_TARGET_URL;
  process.env.DOOR_TARGET_URL = 'https://inert-guard.invalid/mcp';
  try {
    return await fn();
  } finally {
    if (prev === undefined) delete process.env.DOOR_TARGET_URL;
    else process.env.DOOR_TARGET_URL = prev;
  }
}

function makeClosedLifetimes(pgDir: string): FixtureLifetimeSummary[] {
  return [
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
        checkedAt: '2026-12-30T05:00:00.000Z',
      },
    },
  ];
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('D-447 — F1 fail-closed refusal, timeout boundaries, and door harness honesty', () => {
  it('t93 M9/H1/H2/M1/M2/M3/L4: removes speculative unsupported exclusive startup, readiness, kill, and containment paths', () => {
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

  it('t93 M8 + t95 M3/L3/L6: refuses exclusive mode early across world helpers and preserves F1 original 1800s/300s timeout boundaries', async () => {
    await withInertTargetUrlGuard(async () => {
      let rollbackWorkCalled = false;
      await expect(
        withRollbackWorld(
          async () => {
            rollbackWorkCalled = true;
          },
          { exclusiveDoor: true }
        )
      ).rejects.toThrowError(DoorOwnershipError);
      expect(rollbackWorkCalled).toBe(false);

      let rehearsalWorkCalled = false;
      await expect(
        withRehearsalWorld(
          async () => {
            rehearsalWorkCalled = true;
          },
          { exclusiveDoor: true }
        )
      ).rejects.toThrowError(DoorOwnershipError);
      expect(rehearsalWorkCalled).toBe(false);

      let worldWorkCalled = false;
      await expect(
        withWorld(
          async () => {
            worldWorkCalled = true;
          },
          { exclusiveDoor: true }
        )
      ).rejects.toThrowError(DoorOwnershipError);
      expect(worldWorkCalled).toBe(false);
    });

    const exportedWayBackHarness: Record<string, unknown> = WayBackHarness;
    expect(exportedWayBackHarness.resolveRollbackDoorConfig).toBeUndefined();

    const wayBackTestSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/way-back.test.ts'),
      'utf8'
    );
    const siblingDescribeIdx = wayBackTestSrc.indexOf("describe('rollback suite',");
    const f1DescribeIdx = wayBackTestSrc.indexOf("describe('exclusive rollback F1',");
    const f1TitleIdx = wayBackTestSrc.indexOf(
      "'F1 loses only the advisory lock session in reconcile and restores both doors'"
    );
    expect(siblingDescribeIdx).toBeGreaterThan(-1);
    expect(f1DescribeIdx).toBeGreaterThan(siblingDescribeIdx);
    expect(f1TitleIdx).toBeGreaterThan(f1DescribeIdx);

    const f1DescribeBlock = wayBackTestSrc.slice(f1DescribeIdx);
    expect(f1DescribeBlock).toContain('aroundAll(');
    expect(f1DescribeBlock).toContain('1_800_000');
    expect(f1DescribeBlock).toContain('exclusiveDoor: true');
    const f1CaseBody = f1DescribeBlock.slice(
      f1DescribeBlock.indexOf(
        "'F1 loses only the advisory lock session in reconcile and restores both doors'"
      )
    );
    expect(f1CaseBody).not.toContain('withRollbackWorld(');
    expect(f1CaseBody).toContain('await world.withCopy(');

    const abandonSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/abandon.test.ts'),
      'utf8'
    );
    const partialCopyBlock = abandonSrc.slice(
      abandonSrc.indexOf('async function partialCopy'),
      abandonSrc.indexOf('const archive = await createLocalArchive()')
    );
    expect(partialCopyBlock).toContain('resolveExclusiveDoorOption');
    expect(partialCopyBlock).toContain('assertExclusiveDoorSupport');
  });

  it('t95 L1/L2: door harness accepts only ESRCH as group-gone, observes actual pidfile removal, and preserves state on exit after failed stop', () => {
    expect(parseProcessGroupId('0')).toBeNull();
    expect(parseProcessGroupId('1')).toBeNull();
    expect(parseProcessGroupId('-1')).toBeNull();
    expect(parseProcessGroupId('-4242')).toBeNull();
    expect(parseProcessGroupId('9007199254740993')).toBeNull();
    expect(parseProcessGroupId('4242\nextra')).toBeNull();
    expect(parseProcessGroupId('')).toBeNull();
    expect(parseProcessGroupId('  4242  ')).toBe(4242);

    expect(probeGroupLiveness(4242, () => {})).toBe('alive');
    expect(
      probeGroupLiveness(4242, () => {
        const err = new Error('no such process') as NodeJS.ErrnoException;
        err.code = 'ESRCH';
        throw err;
      })
    ).toBe('gone');
    expect(
      probeGroupLiveness(4242, () => {
        const err = new Error('operation not permitted') as NodeJS.ErrnoException;
        err.code = 'EPERM';
        throw err;
      })
    ).toBe('alive');
    expect(
      probeGroupLiveness(4242, () => {
        const err = new Error('unexpected') as NodeJS.ErrnoException;
        err.code = 'EINVAL';
        throw err;
      })
    ).toBe('unknown');

    const dir = makeTempDir('t95-l1-pid-');
    const pidfile = join(dir, 'door.pid');
    writeFileSync(pidfile, '4242', 'utf8');
    expect(removeOwnedPidfile(pidfile, 9999)).toBe(false);
    expect(existsSync(pidfile)).toBe(true);
    expect(removeOwnedPidfile(pidfile, 4242)).toBe(true);
    expect(existsSync(pidfile)).toBe(false);
    expect(
      removeOwnedPidfile('/tmp/fake.pid', 4242, {
        exists: () => true,
        read: () => '4242',
        unlink: () => {
          throw new Error('EPERM');
        },
      })
    ).toBe(false);

    let killed = 0;
    let pidRemoved = 0;
    let dirDisposed = 0;
    const failedHook = createDoorExitCleanup({
      group: 4242,
      isAlive: () => true,
      killGroupSigkill: () => {
        killed += 1;
      },
      removePidfile: () => {
        pidRemoved += 1;
        return true;
      },
      disposeOwned: () => {
        dirDisposed += 1;
      },
    });
    failedHook.markTeardownFailed();
    failedHook.cleanup();
    expect(killed).toBe(1);
    expect(pidRemoved).toBe(0);
    expect(dirDisposed).toBe(0);

    let normalPidRemoved = 0;
    let normalDisposed = 0;
    const normalHook = createDoorExitCleanup({
      group: 4242,
      isAlive: () => true,
      killGroupSigkill: () => {},
      removePidfile: () => {
        normalPidRemoved += 1;
        return true;
      },
      disposeOwned: () => {
        normalDisposed += 1;
      },
    });
    normalHook.cleanup();
    expect(normalPidRemoved).toBe(1);
    expect(normalDisposed).toBe(1);
  });

  it('t96 L1: failed door boot with clean stop still retains door logs and closure receipt in both way-back and abandon trackers', async () => {
    const bootErr = new Error('wrangler dev did not answer on http://127.0.0.1:8791/');
    const cleanReceipt: DoorClosureReceipt = {
      pgid: 9123,
      closed: true,
      groupGone: true,
      pidfileRemoved: true,
      persistDirDisposed: false,
    };

    let caughtClean: unknown;
    try {
      await handleDoorBootFailure(
        bootErr,
        async () => cleanReceipt,
        () => 'wrangler startup stderr carrying Bearer synth_clean_boot_tok_321'
      );
    } catch (error) {
      caughtClean = error;
    }
    // Original boot error is still rethrown unchanged.
    expect(caughtClean).toBe(bootErr);

    // Way-back startDoorTracked must record receipt and logs even when stop succeeded cleanly.
    const wbTracker: DoorTracker = {
      teardownFailed: false,
      teardownError: null,
      closureReceipt: null,
      secrets: [],
    };
    await expect(
      startDoorTracked(async () => {
        throw caughtClean;
      }, wbTracker)
    ).rejects.toBe(bootErr);
    expect(wbTracker.teardownFailed).toBe(false);
    expect(wbTracker.closureReceipt).toEqual(cleanReceipt);
    expect(wbTracker.logs).toContain('wrangler startup stderr');

    // Abandon recordAbandonDoorBootFailure must also capture receipt and logs on clean boot stop.
    const abDoorState = createAbandonDoorState();
    recordAbandonDoorBootFailure(caughtClean, abDoorState);
    expect(abDoorState.teardownFailed).toBe(false);
    expect(abDoorState.closureReceipt).toEqual(cleanReceipt);
    expect(abDoorState.logs).toContain('wrangler startup stderr');

    // Retaining through finalizeWayBackRoot scrubs the bearer token and writes the receipt.
    const root = makeTempDir('t96-l1-root-');
    const ev = makeTempDir('t96-l1-ev-');
    const res = finalizeWayBackRoot({
      fixtureId: 'wb-clean-boot-fail',
      sourceRoot: root,
      evidenceDir: ev,
      doorLogs: wbTracker.logs,
      doorClosureReceipt: wbTracker.closureReceipt,
      teardownFailed: wbTracker.teardownFailed,
    });
    expect(res.retainedReceiptPath).toBeTruthy();
    const retainedDoorLog = readFileSync(join(ev, 'wb-clean-boot-fail', 'door.log'), 'utf8');
    expect(retainedDoorLog).not.toContain('synth_clean_boot_tok_321');
    const receipt = JSON.parse(readFileSync(res.retainedReceiptPath as string, 'utf8'));
    expect(receipt.doorClosureReceipt).toEqual(cleanReceipt);
  });

  it('t93 H3/M4/M7 + t95 M4/L4/L5: way-back boot/stop teardown wiring preserves root, archive, receipts, logs, retention errors, and failed tests', async () => {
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

    // Failed door boot with failed teardown preserves BOTH root and archive and retains receipt/logs.
    {
      const root = makeTempDir('t95-wb-bootfail-root-');
      const evidenceDir = makeTempDir('t95-wb-bootfail-ev-');
      let archiveDisposed = false;
      const tracker: DoorTracker = {
        teardownFailed: false,
        teardownError: null,
        closureReceipt: null,
        secrets: [],
      };
      await expect(
        runWayBackBaseLifecycle({
          fixtureId: 'wb-boot-fail',
          root,
          evidenceDir,
          tracker,
          disposeArchive: () => {
            archiveDisposed = true;
          },
          work: async () => {
            await startDoorTracked(async () => {
              throw bootCaught;
            }, tracker);
          },
        })
      ).rejects.toBe(bootCaught);
      expect(existsSync(root)).toBe(true);
      expect(archiveDisposed).toBe(false);
      const receiptPath = join(evidenceDir, 'wb-boot-fail', 'way-back-receipt.json');
      const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
      expect(receipt.teardownFailed).toBe(true);
      expect(receipt.doorClosureReceipt).toEqual(failReceipt);
      expect(readFileSync(join(evidenceDir, 'wb-boot-fail', 'door.log'), 'utf8')).toContain(
        'partial wrangler output'
      );
    }

    // L4: if door teardown failed AND evidence retention also fails, retention error is NOT dropped.
    {
      const root = makeTempDir('t95-wb-l4-root-');
      const target = makeTempDir('t95-wb-l4-target-');
      const symParent = makeTempDir('t95-wb-l4-sym-');
      const symEvidence = join(symParent, 'ev-link');
      symlinkSync(target, symEvidence);
      let archiveDisposed = false;
      const tracker: DoorTracker = {
        teardownFailed: false,
        teardownError: null,
        closureReceipt: null,
        secrets: [],
      };
      let err: unknown;
      try {
        await runWayBackBaseLifecycle({
          fixtureId: 'wb-l4-dual',
          root,
          evidenceDir: symEvidence,
          tracker,
          disposeArchive: () => {
            archiveDisposed = true;
          },
          work: async () => {
            await startDoorTracked(async () => {
              throw bootCaught;
            }, tracker);
          },
        });
      } catch (caughtErr) {
        err = caughtErr;
      }
      expect(err).toBeInstanceOf(AggregateError);
      const errs = (err as AggregateError).errors;
      expect(errs[0]).toBe(bootCaught);
      expect(String(errs[1])).toMatch(/retention|symlink/i);
      expect(existsSync(root)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }

    // L5 restored: thrown work without an evidenceDir preserves root, transcripts, and door.log without masking error.
    {
      const root = makeTempDir('t97-l5-workthrow-');
      const transcriptDir = join(root, 'copy-1', 'way-back', 'win-1');
      mkdirSync(transcriptDir, { recursive: true });
      writeFileSync(join(transcriptDir, 'transcript.json'), '{"status":"failed"}\n', 'utf8');
      const workErr = new Error('way-back assertion failed');
      const tracker: DoorTracker = {
        logs: 'clean door log before thrown work\n',
        teardownFailed: false,
        teardownError: null,
        closureReceipt: null,
        secrets: [],
      };
      await expect(
        runWayBackBaseLifecycle({
          fixtureId: 'wb-l5-workthrow',
          root,
          evidenceDir: undefined,
          tracker,
          disposeArchive: () => {},
          work: async () => {
            throw workErr;
          },
        })
      ).rejects.toBe(workErr);
      expect(existsSync(root)).toBe(true);
      expect(existsSync(join(transcriptDir, 'transcript.json'))).toBe(true);
      expect(readFileSync(join(root, 'door.log'), 'utf8')).toContain('clean door log');
    }

    // L5: requireRetention=true without evidenceDir fails closed and preserves both root and archive.
    {
      const root = makeTempDir('t95-wb-l5-req-');
      let archiveDisposed = false;
      const tracker: DoorTracker = {
        teardownFailed: false,
        teardownError: null,
        closureReceipt: null,
        secrets: [],
      };
      await expect(
        runWayBackBaseLifecycle({
          fixtureId: 'wb-l5-req',
          root,
          evidenceDir: undefined,
          requireRetention: true,
          tracker,
          disposeArchive: () => {
            archiveDisposed = true;
          },
          work: async () => {},
        })
      ).rejects.toThrow(/HOLO_WAY_BACK_EVIDENCE_DIR|retention/i);
      expect(existsSync(root)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }

    // runWithTrackedTeardown directly combines work + teardown errors.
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

  it('t96 M3: aroundAll-shaped non-throwing suite failures and unknown outcomes preserve root and write accurate failure/unknown receipts', async () => {
    const evMod: Record<string, unknown> = FixtureEvidence;
    const createSuiteOutcomeTracker = evMod.createSuiteOutcomeTracker as
      | (() => {
          recordTaskState: (state: string | undefined) => void;
          status: () => 'passed' | 'failed' | 'unknown';
        })
      | undefined;
    expect(typeof createSuiteOutcomeTracker).toBe('function');

    // Case A: Vitest aroundAll shape — a test inside the suite fails (afterEach records 'fail'),
    // and runSuite() resolves WITHOUT throwing. Root + transcripts + door.log MUST be preserved
    // when evidenceDir is unset, and receipt MUST record testFailed=true / testOutcome='failed' when set.
    {
      const root = makeTempDir('t96-m3-fail-noev-');
      const transcriptDir = join(root, 'copy-1', 'way-back', 'win-1');
      mkdirSync(transcriptDir, { recursive: true });
      writeFileSync(join(transcriptDir, 'transcript.json'), '{"status":"failed"}\n', 'utf8');
      const tracker: DoorTracker = {
        logs: 'suite door log\n',
        teardownFailed: false,
        teardownError: null,
        closureReceipt: null,
        secrets: [],
      };
      const outcome = createSuiteOutcomeTracker?.();
      await runWayBackBaseLifecycle({
        fixtureId: 'wb-m3-aroundall-fail',
        root,
        evidenceDir: undefined,
        tracker,
        getTestOutcome: () => outcome?.status() ?? 'unknown',
        disposeArchive: () => {},
        work: async () => {
          // Simulates Vitest runSuite(): child case failed, afterEach observed 'fail', runSuite resolves.
          outcome?.recordTaskState('pass');
          outcome?.recordTaskState('fail');
        },
      } as never);
      expect(existsSync(root)).toBe(true);
      expect(existsSync(join(transcriptDir, 'transcript.json'))).toBe(true);
      expect(readFileSync(join(root, 'door.log'), 'utf8')).toContain('suite door log');
    }

    // Case B: aroundAll failure WITH evidenceDir writes testOutcome='failed' and testFailed=true.
    {
      const root = makeTempDir('t96-m3-fail-ev-');
      const ev = makeTempDir('t96-m3-ev-');
      const tracker: DoorTracker = {
        logs: 'suite door log\n',
        teardownFailed: false,
        teardownError: null,
        closureReceipt: null,
        secrets: [],
      };
      const outcome = createSuiteOutcomeTracker?.();
      await runWayBackBaseLifecycle({
        fixtureId: 'wb-m3-ev-fail',
        root,
        evidenceDir: ev,
        tracker,
        getTestOutcome: () => outcome?.status() ?? 'unknown',
        disposeArchive: () => {},
        work: async () => {
          outcome?.recordTaskState('fail');
        },
      } as never);
      const receipt = JSON.parse(
        readFileSync(join(ev, 'wb-m3-ev-fail', 'way-back-receipt.json'), 'utf8')
      );
      expect(receipt.testOutcome).toBe('failed');
      expect(receipt.testFailed).toBe(true);
    }

    // Case C: No getTestOutcome provided (unknown outcome, e.g. aroundAll caller without observer):
    // MUST preserve root when evidenceDir is unset, and MUST record 'unknown' (NEVER false) in receipt!
    {
      const root = makeTempDir('t96-m3-unk-noev-');
      const tracker: DoorTracker = {
        logs: 'unknown outcome door log\n',
        teardownFailed: false,
        teardownError: null,
        closureReceipt: null,
        secrets: [],
      };
      await runWayBackBaseLifecycle({
        fixtureId: 'wb-m3-unk-noev',
        root,
        evidenceDir: undefined,
        tracker,
        disposeArchive: () => {},
        work: async () => {},
      });
      expect(existsSync(root)).toBe(true);
      expect(readFileSync(join(root, 'door.log'), 'utf8')).toContain('unknown outcome door log');
    }
    {
      const root = makeTempDir('t96-m3-unk-ev-');
      const ev = makeTempDir('t96-m3-unk-evdir-');
      const tracker: DoorTracker = {
        teardownFailed: false,
        teardownError: null,
        closureReceipt: null,
        secrets: [],
      };
      await runWayBackBaseLifecycle({
        fixtureId: 'wb-m3-unk-ev',
        root,
        evidenceDir: ev,
        tracker,
        disposeArchive: () => {},
        work: async () => {},
      });
      const receipt = JSON.parse(
        readFileSync(join(ev, 'wb-m3-unk-ev', 'way-back-receipt.json'), 'utf8')
      );
      expect(receipt.testOutcome).toBe('unknown');
      expect(receipt.testFailed).toBe('unknown');
    }

    // Case D: Proven 'passed' outcome with clean teardown deletes root without evidenceDir.
    {
      const root = makeTempDir('t96-m3-pass-noev-');
      const tracker: DoorTracker = {
        teardownFailed: false,
        teardownError: null,
        closureReceipt: null,
        secrets: [],
      };
      const outcome = createSuiteOutcomeTracker?.();
      await runWayBackBaseLifecycle({
        fixtureId: 'wb-m3-pass',
        root,
        evidenceDir: undefined,
        tracker,
        getTestOutcome: () => outcome?.status() ?? 'unknown',
        disposeArchive: () => {},
        work: async () => {
          outcome?.recordTaskState('pass');
        },
      } as never);
      expect(existsSync(root)).toBe(false);
    }

    // Verify way-back.test.ts wires afterEach + getTestOutcome in both rollback suite and F1 describe.
    const wayBackTestSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/way-back.test.ts'),
      'utf8'
    );
    expect(wayBackTestSrc.match(/getTestOutcome:/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(wayBackTestSrc.match(/recordTaskState/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('t93 L1: savedToken is registered for redaction and receipt error text is redacted', () => {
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

describe('D-447 — AC-4 checked PostgreSQL shutdown, startup cleanup, and abandon door/proxy finalization', () => {
  it('t96 M1: missing pidfile or failed stop NEVER certifies clean, avoids signaling uncertain ownership, and checks ESRCH in already-stopped', () => {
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

    // M1 Case 1: pg_isready succeeded, postmaster.pid is MISSING -> MUST NOT signal uncertain ownership
    // and MUST NOT claim bounded cleanup succeeded!
    {
      const actions: string[] = [];
      let err: unknown;
      try {
        verifyStartedClusterOrCleanup({
          dataDir: '/tmp/awb-m1-missing/pg',
          logFile: '/tmp/awb-m1-missing/pg/postgres.log',
          waitUntilReady: () => {},
          pidFileExists: () => false,
          readPidFile: () => '',
          runPgCtl: (args) => {
            actions.push(args.at(-1) ?? '');
            return { status: 3, signal: null, stderr: 'no server running' };
          },
        });
      } catch (caught) {
        err = caught;
      }
      expect(err).toBeInstanceOf(ClusterRefusedError);
      const refused = err as ClusterRefusedError;
      expect(actions).not.toContain('stop');
      expect(refused.startupCleanup?.stopAttempted).toBe(false);
      expect(refused.startupCleanup?.stoppedCleanly).toBe(false);
      expect(refused.message).not.toMatch(/pg_ctl stop succeeded/i);
      expect(refused.message).toMatch(/uncertain ownership|still be running|unproven/i);
    }

    // M1 Case 2: corrupt / invalid postmaster.pid -> MUST NOT run pg_ctl stop against uncertain ownership!
    {
      const actions: string[] = [];
      let err: unknown;
      try {
        verifyStartedClusterOrCleanup({
          dataDir: '/tmp/awb-m1-corrupt/pg',
          logFile: '/tmp/awb-m1-corrupt/pg/postgres.log',
          waitUntilReady: () => {},
          pidFileExists: () => true,
          readPidFile: () => '0\ninvalid\n',
          runPgCtl: (args) => {
            actions.push(args.at(-1) ?? '');
            return { status: 0, signal: null, stderr: '' };
          },
        });
      } catch (caught) {
        err = caught;
      }
      expect(err).toBeInstanceOf(ClusterRefusedError);
      const refused = err as ClusterRefusedError;
      expect(actions).not.toContain('stop');
      expect(refused.startupCleanup?.stopAttempted).toBe(false);
      expect(refused.startupCleanup?.stoppedCleanly).toBe(false);
      expect(refused.message).not.toMatch(/pg_ctl stop succeeded/i);
    }

    // L5 restored: unreadable postmaster.pid (EACCES) sends NO stop signal against uncertain ownership and warns.
    {
      const actions: string[] = [];
      let err: unknown;
      try {
        verifyStartedClusterOrCleanup({
          dataDir: '/tmp/awb-l5-unreadable/pg',
          logFile: '/tmp/awb-l5-unreadable/pg/postgres.log',
          waitUntilReady: () => {},
          pidFileExists: () => true,
          readPidFile: () => {
            throw new Error('EACCES reading postmaster.pid');
          },
          runPgCtl: (args) => {
            actions.push(args.at(-1) ?? '');
            return { status: 1, signal: null, stderr: 'cannot stop postmaster' };
          },
        });
      } catch (caught) {
        err = caught;
      }
      expect(err).toBeInstanceOf(ClusterRefusedError);
      const refused = err as ClusterRefusedError;
      expect(actions).not.toContain('stop');
      expect(refused.startupCleanup?.stopAttempted).toBe(false);
      expect(refused.startupCleanup?.stoppedCleanly).toBe(false);
      expect(refused.message).toMatch(/EACCES reading postmaster\.pid/);
      expect(refused.message).toMatch(/still be running/i);
      expect(refused.message).toContain('/tmp/awb-l5-unreadable/pg/postgres.log');
    }

    // M1 Case 3: waitUntilReady throws with a valid matching postmaster.pid, pg_ctl stop exits 1,
    // pg_ctl status exits 3, and pidfile disappeared -> failed stop (stopStatus=1) NEVER certifies clean!
    {
      const actions: string[] = [];
      let pidPresent = true;
      let err: unknown;
      try {
        verifyStartedClusterOrCleanup({
          dataDir: '/tmp/awb-m1-stop1/pg',
          logFile: '/tmp/awb-m1-stop1/pg/postgres.log',
          expectedPort: 55432,
          expectedSocketDir: '/tmp/awb-m1-stop1/pg/sockets',
          waitUntilReady: () => {
            throw new ClusterRefusedError('postmaster did not answer');
          },
          pidFileExists: () => pidPresent,
          readPidFile: () =>
            '43210\n/tmp/awb-m1-stop1/pg\n1798600000\n55432\n/tmp/awb-m1-stop1/pg/sockets\n',
          runPgCtl: (args) => {
            const action = args.at(-1) ?? '';
            actions.push(action);
            if (action === 'stop') {
              pidPresent = false;
              return { status: 1, signal: null, stderr: 'pg_ctl: PID file missing' };
            }
            return { status: 3, signal: null, stderr: 'no server running' };
          },
          probePid: () => 'gone',
        } as never);
      } catch (caught) {
        err = caught;
      }
      expect(err).toBeInstanceOf(ClusterRefusedError);
      const refused = err as ClusterRefusedError;
      expect(actions).toEqual(['stop', 'status']);
      expect(refused.startupCleanup?.stopStatus).toBe(1);
      expect(refused.startupCleanup?.stoppedCleanly).toBe(false);
      expect(refused.message).toContain('stopStatus=1');
      expect(refused.message).not.toMatch(/pg_ctl stop succeeded/i);
    }

    // M1 Case 4: waitUntilReady throws with verified matching postmaster.pid, stop exits 0,
    // pidfile absent, status=3, AND probePid returns ESRCH ('gone') -> ONLY THEN certifies clean stop!
    {
      const actions: string[] = [];
      let pidPresent = true;
      let err: unknown;
      try {
        verifyStartedClusterOrCleanup({
          dataDir: '/tmp/awb-m1-clean/pg',
          logFile: '/tmp/awb-m1-clean/pg/postgres.log',
          expectedPort: 55432,
          expectedSocketDir: '/tmp/awb-m1-clean/pg/sockets',
          waitUntilReady: () => {
            throw new ClusterRefusedError('postmaster did not answer');
          },
          pidFileExists: () => pidPresent,
          readPidFile: () =>
            '43210\n/tmp/awb-m1-clean/pg\n1798600000\n55432\n/tmp/awb-m1-clean/pg/sockets\n',
          runPgCtl: (args) => {
            const action = args.at(-1) ?? '';
            actions.push(action);
            if (action === 'stop') {
              pidPresent = false;
              return { status: 0, signal: null, stderr: '' };
            }
            return { status: 3, signal: null, stderr: '' };
          },
          probePid: () => 'gone',
        } as never);
      } catch (caught) {
        err = caught;
      }
      expect(err).toBeInstanceOf(ClusterRefusedError);
      const refused = err as ClusterRefusedError;
      expect(actions).toEqual(['stop', 'status']);
      expect(refused.startupCleanup?.stoppedCleanly).toBe(true);
      expect(refused.message).toContain('stopStatus=0');
      expect(refused.message).toMatch(/status=3/i);
    }

    // M1 Case 5 (already-stopped branch): missing postmaster.pid + status=3 while expected PID is STILL ALIVE
    // MUST NOT certify closed=true or remove hooks!
    {
      const expectedIdentity = {
        pid: 7777,
        dataDir: '/tmp/awb-m1-already/pg',
        startEpoch: 1798600100,
        port: 55432,
        socketDir: '/tmp/awb-m1-already/pg/sockets',
      };
      let hooksRemoved = false;
      const aliveRes = executeCheckedClusterStop({
        lifetimeId: 'life-missing-pid-alive',
        dataDir: '/tmp/awb-m1-already/pg',
        logFile: '/tmp/awb-m1-already/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => false,
        readPidFile: () => '',
        runPgCtl: () => ({ status: 3, signal: null, stderr: 'no server running' }),
        probePid: () => 'alive',
        removeHooks: () => {
          hooksRemoved = true;
        },
      } as never);
      expect(aliveRes.closed).toBe(false);
      expect(aliveRes.alreadyStopped).toBe(false);
      expect(hooksRemoved).toBe(false);

      // When the F1 sibling stops PostgreSQL externally: pidfile absent + status=3 + ESRCH ('gone') -> closed=true!
      const goneRes = executeCheckedClusterStop({
        lifetimeId: 'life-ext-stopped',
        dataDir: '/tmp/awb-m1-already/pg',
        logFile: '/tmp/awb-m1-already/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => false,
        readPidFile: () => '',
        runPgCtl: () => ({ status: 3, signal: null, stderr: 'no server running' }),
        probePid: () => 'gone',
        removeHooks: () => {
          hooksRemoved = true;
        },
      } as never);
      expect(goneRes.closed).toBe(true);
      expect(goneRes.alreadyStopped).toBe(true);
      expect(hooksRemoved).toBe(true);
    }
  });

  it('t93 AC4-stop: executeCheckedClusterStop verifies identity, checks status=3 + ESRCH, and preserves hooks on failure', () => {
    const expectedIdentity = {
      pid: 7777,
      dataDir: '/tmp/awb-synth/pg',
      startEpoch: 1798600100,
      port: 55432,
      socketDir: '/tmp/awb-synth/pg/sockets',
    };
    const pidText = '7777\n/tmp/awb-synth/pg\n1798600100\n55432\n/tmp/awb-synth/pg/sockets\n';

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
        probePid: () => 'gone',
        removeHooks: () => {
          order.push('removeHooks');
        },
      } as never);
      expect(ok.closed).toBe(true);
      expect(order).toEqual(['stop', 'status', 'removeHooks']);
    }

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
        probePid: () => 'alive',
        removeHooks: () => {
          removed = true;
        },
      } as never);
      expect(mismatch.closed).toBe(false);
      expect(mismatch.reason).toBe('identity-mismatch');
      expect(invoked).toBe(false);
      expect(removed).toBe(false);
    }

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
        probePid: () => 'alive',
        removeHooks: () => {
          removed = true;
        },
      } as never);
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
        probePid: () => 'gone',
        removeHooks: () => {
          removed = true;
        },
      } as never);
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
        probePid: () => 'alive',
        removeHooks: () => {
          removed = true;
        },
      } as never);
      expect(stillRunning.closed).toBe(false);
      expect(stillRunning.reason).toBe('pg-ctl-status-not-stopped');
      expect(removed).toBe(false);
    }
  });

  it('t96 M2: pending door boot and pending proxy creation block deletion and stop/dispose late arrivals after finalization', async () => {
    const evMod: Record<string, unknown> = FixtureEvidence;
    const startAbandonDoorTracked = evMod.startAbandonDoorTracked as
      | (<T>(
          start: () => Promise<T>,
          state: ReturnType<typeof createAbandonDoorState>
        ) => Promise<T>)
      | undefined;
    const createAbandonProxyState = evMod.createAbandonProxyState as
      | (() => Record<string, unknown>)
      | undefined;
    const createAbandonProxyTracked = evMod.createAbandonProxyTracked as
      | (<T>(create: () => Promise<T>, state: Record<string, unknown>) => Promise<T>)
      | undefined;

    expect(typeof startAbandonDoorTracked).toBe('function');
    expect(typeof createAbandonProxyState).toBe('function');
    expect(typeof createAbandonProxyTracked).toBe('function');

    // Case 1: Door is STILL BOOTING when test times out and finalizer runs -> blocks deletion
    // of BOTH root and archive, records doorTeardownFailed=true in receipt, and STOPS the late door!
    {
      const sourceRoot = makeTempDir('t96-m2-door-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg log during door boot timeout\n', 'utf8');
      const evidenceDir = makeTempDir('t96-m2-door-ev-');
      const doorState = createAbandonDoorState();
      let resolveDoor!: (door: {
        stop: () => Promise<void>;
        stopChecked: () => Promise<DoorClosureReceipt>;
        logs: () => string;
      }) => void;
      const bootPromise = startAbandonDoorTracked?.(
        () =>
          new Promise((res) => {
            resolveDoor = res;
          }),
        doorState
      );

      let archiveDisposed = false;
      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-m2-pending-door',
          label: 'abandon',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes: makeClosedLifetimes(pgDir),
          door: doorState,
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/pending.*door|boot/i);

      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
      const receipt = JSON.parse(
        readFileSync(join(evidenceDir, 'fix-m2-pending-door', 'postgres-log-receipt.json'), 'utf8')
      );
      expect(receipt.doorTeardownFailed).toBe(true);
      expect(receipt.doorPendingBoots).toBe(1);

      // Now the timed-out startDoor resolves LATE -> must be stopped immediately!
      let lateStopCalled = 0;
      resolveDoor({
        stop: async () => {},
        stopChecked: async () => {
          lateStopCalled += 1;
          return {
            pgid: 6111,
            closed: true,
            groupGone: true,
            pidfileRemoved: true,
            persistDirDisposed: false,
          };
        },
        logs: () => 'late door logs',
      });
      await expect(bootPromise).rejects.toThrow(/after fixture finalization/i);
      expect(lateStopCalled).toBe(1);
    }

    // Case 2: getPlatformProxy is STILL PENDING when finalizer runs -> blocks deletion of BOTH
    // root and archive, and DISPOSES the late-arriving proxy!
    {
      const sourceRoot = makeTempDir('t96-m2-proxy-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg log during proxy timeout\n', 'utf8');
      const evidenceDir = makeTempDir('t96-m2-proxy-ev-');
      const proxyState = createAbandonProxyState?.() ?? {};
      let resolveProxy!: (proxy: { dispose: () => Promise<void> }) => void;
      const proxyPromise = createAbandonProxyTracked?.(
        () =>
          new Promise((res) => {
            resolveProxy = res;
          }),
        proxyState
      );

      let archiveDisposed = false;
      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-m2-pending-proxy',
          label: 'abandon',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes: makeClosedLifetimes(pgDir),
          proxyState: proxyState as never,
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        } as never)
      ).rejects.toThrow(/pending.*proxy/i);

      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);

      let lateProxyDisposed = 0;
      resolveProxy({
        dispose: async () => {
          lateProxyDisposed += 1;
        },
      });
      await expect(proxyPromise).rejects.toThrow(/after fixture finalization/i);
      expect(lateProxyDisposed).toBe(1);
    }
  });

  it('t96 L2: writes receipt when postgres.log is missing/symlinked, bounds client/proxy disposal, catches remove/rewrite errors, and records startupCleanup', async () => {
    // 1. Missing postgres.log STILL writes postgres-log-receipt.json preserving door closure record!
    {
      const sourceRoot = makeTempDir('t96-l2-missingpg-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      const evidenceDir = makeTempDir('t96-l2-missingpg-ev-');
      const doorState = createAbandonDoorState();
      recordAbandonDoorBootFailure(
        new DoorOwnershipError('CHECKED_TEARDOWN_FAILED', 'door survived SIGKILL', [], {
          receipt: {
            pgid: 7771,
            closed: false,
            groupGone: false,
            pidfileRemoved: false,
            persistDirDisposed: false,
            error: 'still alive',
          },
          doorLogs: 'door log when pg log missing\n',
          teardownFailed: true,
        }),
        doorState
      );
      let archiveDisposed = false;

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-l2-missingpg',
          label: 'abandon',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes: makeClosedLifetimes(pgDir),
          door: doorState,
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/missing private fixture PostgreSQL log/i);

      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
      expect(existsSync(join(evidenceDir, 'fix-l2-missingpg', 'door.log'))).toBe(true);
      const receiptPath = join(evidenceDir, 'fix-l2-missingpg', 'postgres-log-receipt.json');
      expect(existsSync(receiptPath)).toBe(true);
      const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
      expect(receipt.doorTeardownFailed).toBe(true);
      expect(receipt.doorClosureReceipt.pgid).toBe(7771);
      expect(receipt.pgLogError).toMatch(/missing private fixture PostgreSQL log/i);
    }

    // 2. Hung client.close and proxy.dispose hit bounded step timeout so retention STILL runs.
    {
      const sourceRoot = makeTempDir('t96-l2-hang-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(
        join(pgDir, 'postgres.log'),
        'pg log saved despite hung client/proxy\n',
        'utf8'
      );
      const evidenceDir = makeTempDir('t96-l2-hang-ev-');
      const doorState = createAbandonDoorState();
      doorState.clients.push({
        close: () => new Promise(() => {}),
      });
      let archiveDisposed = false;

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-l2-hang',
          label: 'abandon',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes: makeClosedLifetimes(pgDir),
          door: doorState,
          stepTimeoutMs: 25,
          disposeProxy: () => new Promise(() => {}),
          disposeArchive: () => {
            archiveDisposed = true;
          },
        } as never)
      ).rejects.toThrow(/timed out/i);

      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
      expect(existsSync(join(evidenceDir, 'fix-l2-hang', 'postgres.log'))).toBe(true);
      expect(existsSync(join(evidenceDir, 'fix-l2-hang', 'postgres-log-receipt.json'))).toBe(true);
    }

    // 3. removeRoot error is caught cleanly (preserving archive and reporting delete-failed in receipt).
    {
      const sourceRoot = makeTempDir('t96-l2-rmfail-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg log before remove failure\n', 'utf8');
      const evidenceDir = makeTempDir('t96-l2-rmfail-ev-');
      let archiveDisposed = false;

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-l2-rmfail',
          label: 'abandon',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes: makeClosedLifetimes(pgDir),
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
          removeRoot: () => {
            throw new Error('EBUSY removing sourceRoot');
          },
        })
      ).rejects.toThrow(/EBUSY removing sourceRoot/i);

      expect(archiveDisposed).toBe(false);
      const receipt = JSON.parse(
        readFileSync(join(evidenceDir, 'fix-l2-rmfail', 'postgres-log-receipt.json'), 'utf8')
      );
      expect(receipt.rootDeleted).toBe(false);
      expect(receipt.rootDeletionStatus).toBe('delete-failed');
    }

    // 4. startupCleanup from ClusterRefusedError is copied into the tracked lifetime record!
    {
      const lifetimes: FixtureLifetimeSummary[] = [];
      const startupCleanup = {
        stopAttempted: false,
        stopStatus: null,
        stopSignal: null,
        stopError: null,
        stopStderr: '',
        statusExitCode: null,
        statusError: null,
        postmasterPidPresentAfterStop: false,
        stoppedCleanly: false,
      };
      await expect(
        runTrackedClusterLifetime({
          phase: 'setup-init',
          lifetimes,
          startCluster: async () => {
            throw new ClusterRefusedError('missing postmaster.pid', { startupCleanup });
          },
          work: async () => {},
        })
      ).rejects.toThrowError(ClusterRefusedError);
      expect((lifetimes[0] as unknown as Record<string, unknown>).startupCleanup).toEqual(
        startupCleanup
      );
    }
  });

  it('t95 H1/M1/L4: abandon finalizer retains postgres.log + door receipt/logs, preserves root + archive on failed door boot/stop, and preserves original default onTestFinished', async () => {
    // L4: if archive.dispose fails AFTER clean sourceRoot deletion, message says already deleted.
    {
      const sourceRoot = makeTempDir('t95-l4-archfail-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'clean pg log\n', 'utf8');

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-l4-archfail',
          label: 'abandon',
          sourceRoot,
          pgDir,
          lifetimes: makeClosedLifetimes(pgDir),
          disposeProxy: async () => {},
          disposeArchive: () => {
            throw new Error('EBUSY removing archive dir');
          },
        })
      ).rejects.toThrow(/sourceRoot already deleted/i);
      expect(existsSync(sourceRoot)).toBe(false);
    }

    const failReceipt: DoorClosureReceipt = {
      pgid: 8123,
      closed: false,
      groupGone: false,
      pidfileRemoved: false,
      persistDirDisposed: false,
      error: 'group 8123 survived SIGKILL carrying Bearer synth_door_secret_555',
    };
    const bootFailErr = new DoorOwnershipError(
      'CHECKED_TEARDOWN_FAILED',
      'door boot failed; teardown also failed',
      ['process group 8123 still alive'],
      {
        receipt: failReceipt,
        doorLogs: 'boot stderr secret: synth_door_key_444\n',
        teardownFailed: true,
      }
    );

    // H1 with evidenceDir: preserves BOTH root and archive, retains redacted door.log + receipt.
    {
      const sourceRoot = makeTempDir('t95-h1-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg startup log\n', 'utf8');
      const evidenceDir = makeTempDir('t95-h1-ev-');
      const doorState = createAbandonDoorState();
      recordAbandonDoorBootFailure(bootFailErr, doorState);
      let archiveDisposed = false;

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-h1-boot',
          label: 'abandon',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes: makeClosedLifetimes(pgDir),
          door: doorState,
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/sourceRoot preserved/i);

      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
      const retainedDoorLog = readFileSync(join(evidenceDir, 'fix-h1-boot', 'door.log'), 'utf8');
      expect(retainedDoorLog).not.toContain('synth_door_key_444');
      const receiptRaw = readFileSync(
        join(evidenceDir, 'fix-h1-boot', 'postgres-log-receipt.json'),
        'utf8'
      );
      expect(receiptRaw).not.toContain('synth_door_secret_555');
      expect(JSON.parse(receiptRaw).doorTeardownFailed).toBe(true);
    }

    // L5 restored: failed door boot without evidenceDir STILL preserves BOTH sourceRoot and archive.
    {
      const sourceRoot = makeTempDir('t97-l5-h1-noev-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg startup log\n', 'utf8');
      const doorState = createAbandonDoorState();
      recordAbandonDoorBootFailure(bootFailErr, doorState);
      let archiveDisposed = false;

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-l5-h1-noev',
          label: 'abandon',
          sourceRoot,
          pgDir,
          lifetimes: makeClosedLifetimes(pgDir),
          door: doorState,
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/sourceRoot preserved/i);

      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }

    // M1: door.stopChecked() throwing inside the single coordinated finalizer STILL runs
    // client.close, proxy.dispose, and postgres.log + door.log retention, preserving root + archive.
    {
      const sourceRoot = makeTempDir('t95-m1-stop-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg log before failed door stop\n', 'utf8');
      const evidenceDir = makeTempDir('t95-m1-ev-');
      const order: string[] = [];
      let archiveDisposed = false;
      const doorState = createAbandonDoorState();
      doorState.clients.push({
        close: async () => {
          order.push('client.close');
        },
      });
      doorState.doors.push({
        stop: async () => {},
        stopChecked: async () => {
          order.push('door.stopChecked');
          throw bootFailErr;
        },
        logs: () => 'door stop failure log\n',
      });

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-m1-stop',
          label: 'abandon',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes: makeClosedLifetimes(pgDir),
          door: doorState,
          disposeProxy: async () => {
            order.push('proxy.dispose');
          },
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/sourceRoot preserved/i);

      expect(order).toEqual(['client.close', 'door.stopChecked', 'proxy.dispose']);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
      expect(existsSync(join(evidenceDir, 'fix-m1-stop', 'postgres.log'))).toBe(true);
      expect(readFileSync(join(evidenceDir, 'fix-m1-stop', 'door.log'), 'utf8')).toContain(
        'door stop failure log'
      );
    }

    // Remove new explicit 60s onTestFinished override; keep single coordinated hook with original default.
    const abandonSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/abandon.test.ts'),
      'utf8'
    );
    expect(abandonSrc.match(/\bonTestFinished\(/g)?.length ?? 0).toBe(1);
    expect(abandonSrc).not.toMatch(/onTestFinished\([\s\S]*?60_000\)/);
    expect(abandonSrc).not.toContain('onTestFinished(() => door.stop())');
    expect(abandonSrc).not.toContain('onTestFinished(() => client.close())');
  });

  it('t93 M5/L2 + preserve-on-unknown: preserves root on failed/unknown outcome without evidenceDir, enforces mandatory retention, fsyncs/reads back, and preserves archive on failure', async () => {
    expect(resolveEvidenceDir(undefined, '')).toBeUndefined();
    expect(redactEvidenceText('Bearer synth_tok_123').text).not.toContain('synth_tok_123');

    // Failed test without evidenceDir preserves root & postgres.log without masking test error.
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
        lifetimes: makeClosedLifetimes(pgDir),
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

    // Unknown outcome without evidenceDir also preserves root & postgres.log.
    {
      const sourceRoot = makeTempDir('t96-m5-unk-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'synthetic pg log\n', 'utf8');
      const res = await finalizeAbandonFixture({
        fixtureId: 'fix-m5-unk',
        label: 'AC-4',
        sourceRoot,
        pgDir,
        lifetimes: makeClosedLifetimes(pgDir),
        testOutcome: 'unknown',
        disposeProxy: async () => {},
        disposeArchive: () => {},
      } as never);
      expect(res.rootDeleted).toBe(false);
      expect(existsSync(join(pgDir, 'postgres.log'))).toBe(true);
    }

    // requireRetention=true without evidenceDir fails closed and preserves both root and archive.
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
          lifetimes: makeClosedLifetimes(pgDir),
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

    // L5 restored: postmaster.pid still present at finalization preserves BOTH sourceRoot and archive.
    {
      const sourceRoot = makeTempDir('t97-l5-pidpresent-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'synthetic pg log\n', 'utf8');
      writeFileSync(join(pgDir, 'postmaster.pid'), '1001\n', 'utf8');
      const evidenceDir = makeTempDir('t97-l5-pidpresent-ev-');
      let archiveDisposed = false;

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-l5-pidpresent',
          label: 'AC-4',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes: makeClosedLifetimes(pgDir),
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/sourceRoot preserved/i);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
      const receipt = JSON.parse(
        readFileSync(join(evidenceDir, 'fix-l5-pidpresent', 'postgres-log-receipt.json'), 'utf8')
      );
      expect(receipt.postmasterPidPresent).toBe(true);
    }

    // Clean retention fsyncs, reads back, verifies sha256, and deletes root only after verification.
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
        lifetimes: makeClosedLifetimes(pgDir),
        testOutcome: 'passed',
        disposeProxy: async () => {},
        disposeArchive: () => {},
      } as never);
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

    // Symlinked postgres.log fails closed, STILL writes receipt, and preserves both root and archive.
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
          lifetimes: makeClosedLifetimes(pgDir),
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/symlink|regular file/i);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
      expect(existsSync(join(evidenceDir, 'fix-sym', 'postgres-log-receipt.json'))).toBe(true);
    }
  });

  it('t93 M6/M7 + t95 M4: runTrackedClusterLifetime behaviorally records unclosed startup lifetimes and preserves both work and stop errors', async () => {
    {
      const sourceRoot = makeTempDir('t95-m6-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'failed startup log\n', 'utf8');
      const lifetimes: FixtureLifetimeSummary[] = [];

      await expect(
        runTrackedClusterLifetime({
          phase: 'setup-init',
          lifetimes,
          startCluster: async () => {
            throw new ClusterRefusedError('initdb/startCluster failed');
          },
          work: async () => {},
        })
      ).rejects.toThrowError(ClusterRefusedError);

      expect(lifetimes).toHaveLength(1);
      expect(lifetimes[0]).toMatchObject({ phase: 'setup-init', lifetimeId: null, closed: false });

      let archiveDisposed = false;
      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-m6-startfail',
          label: 'abandon',
          sourceRoot,
          pgDir,
          lifetimes,
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/unclosed private PostgreSQL lifetime/i);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }

    {
      const lifetimes: FixtureLifetimeSummary[] = [];
      const workErr = new Error('migration query failed');
      const stopReceipt = {
        lifetimeId: 'life-dual',
        dataDir: '/tmp/awb-dual/pg',
        logFile: '/tmp/awb-dual/pg/postgres.log',
        closed: false,
        alreadyStopped: false,
        hooksRemoved: false,
        reason: 'pg-ctl-stop-failed' as const,
        expectedPid: 2222,
        observedPidBeforeStop: 2222,
        stopInvoked: true,
        stopStatus: 1,
        stopSignal: null,
        stopError: 'pg_ctl stop exited 1',
        stopStderr: 'server stuck',
        postmasterPidPresentAfterStop: true,
        statusExitCode: null,
        statusError: null,
        checkedAt: '2026-12-30T05:00:00.000Z',
      };
      const stopErr = new ClusterShutdownError(stopReceipt);
      let caught: unknown;
      try {
        await runTrackedClusterLifetime({
          phase: 'with-old',
          lifetimes,
          startCluster: async () => ({
            lifetimeId: 'life-dual',
            stopChecked: async () => {
              throw stopErr;
            },
          }),
          work: async () => {
            throw workErr;
          },
        });
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(AggregateError);
      expect((caught as AggregateError).errors).toEqual([workErr, stopErr]);
      expect(lifetimes[0]).toMatchObject({
        phase: 'with-old',
        lifetimeId: 'life-dual',
        closed: false,
        stopReceipt,
      });
    }
  });

  it('t97 M1: saves provisional logs and honest unproven closure receipt BEFORE potentially slow/never-settling stop, preserves state until proven, and updates after', async () => {
    // Case 1: door.stopChecked() NEVER settles -> provisional postgres.log, door.log, and
    // honest unproven receipt MUST already be written on disk before stop settles, and
    // sourceRoot + archive MUST remain preserved.
    {
      const sourceRoot = makeTempDir('t97-m1-hangstop-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(
        join(pgDir, 'postgres.log'),
        'pg log before never-settling door stop\n',
        'utf8'
      );
      const evidenceDir = makeTempDir('t97-m1-hangstop-ev-');
      let stopInvoked = false;
      let archiveDisposed = false;
      const doorState = createAbandonDoorState();
      doorState.doors.push({
        stop: () => new Promise(() => {}),
        stopChecked: () => {
          stopInvoked = true;
          return new Promise(() => {});
        },
        logs: () => 'pre-stop wrangler output with Bearer synth_prov_tok_999\n',
      });

      // Intentionally not awaited — simulates a door stop that outlasts Vitest's hook timeout.
      void finalizeAbandonFixture({
        fixtureId: 'fix-m1-never-settles',
        label: 'abandon',
        sourceRoot,
        pgDir,
        evidenceDir,
        lifetimes: makeClosedLifetimes(pgDir),
        door: doorState,
        testOutcome: 'passed',
        disposeProxy: async () => {},
        disposeArchive: () => {
          archiveDisposed = true;
        },
      });

      await new Promise((r) => setTimeout(r, 25));
      expect(stopInvoked).toBe(true);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);

      const destDir = join(evidenceDir, 'fix-m1-never-settles');
      expect(existsSync(join(destDir, 'postgres.log'))).toBe(true);
      expect(existsSync(join(destDir, 'door.log'))).toBe(true);
      expect(readFileSync(join(destDir, 'door.log'), 'utf8')).not.toContain('synth_prov_tok_999');
      const receiptPath = join(destDir, 'postgres-log-receipt.json');
      expect(existsSync(receiptPath)).toBe(true);
      const provisional = JSON.parse(readFileSync(receiptPath, 'utf8'));
      expect(provisional.provisional).toBe(true);
      expect(provisional.closureStatus).toBe('provisional-unproven');
      expect(provisional.doorTeardownFailed).toBe(true);
      expect(provisional.rootDeleted).toBe(false);
      expect(provisional.rootDeletionStatus).toBe('preserved');
    }

    // Case 2: slow stop settles cleanly AFTER hook abort/timeout -> provisional receipt written
    // first; when stop finally finishes with isAborted()=true, state stays preserved and receipt
    // is updated honestly as unproven/failed (never deleting root/archive or claiming passed).
    {
      const sourceRoot = makeTempDir('t97-m1-aborted-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg log before aborted slow stop\n', 'utf8');
      const evidenceDir = makeTempDir('t97-m1-aborted-ev-');
      let resolveStop!: (receipt: DoorClosureReceipt) => void;
      let aborted = false;
      let currentOutcome: 'passed' | 'failed' | 'unknown' = 'passed';
      let archiveDisposed = false;
      const doorState = createAbandonDoorState();
      doorState.doors.push({
        stop: async () => {},
        stopChecked: () =>
          new Promise<DoorClosureReceipt>((res) => {
            resolveStop = res;
          }),
        logs: () => 'slow door logs\n',
      });

      const finalizePromise = finalizeAbandonFixture({
        fixtureId: 'fix-m1-aborted',
        label: 'abandon',
        sourceRoot,
        pgDir,
        evidenceDir,
        lifetimes: makeClosedLifetimes(pgDir),
        door: doorState,
        testOutcome: 'passed',
        getTestOutcome: () => currentOutcome,
        isAborted: () => aborted,
        disposeProxy: async () => {},
        disposeArchive: () => {
          archiveDisposed = true;
        },
      } as never);

      await new Promise((r) => setTimeout(r, 20));
      const receiptPath = join(evidenceDir, 'fix-m1-aborted', 'postgres-log-receipt.json');
      expect(existsSync(receiptPath)).toBe(true);
      expect(JSON.parse(readFileSync(receiptPath, 'utf8')).provisional).toBe(true);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);

      // Simulate Vitest hook timing out before SIGKILL finishes.
      aborted = true;
      currentOutcome = 'failed';
      resolveStop({
        pgid: 5511,
        closed: true,
        groupGone: true,
        pidfileRemoved: true,
        persistDirDisposed: false,
      });

      await expect(finalizePromise).rejects.toThrow(/aborted|timed out/i);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
      const updated = JSON.parse(readFileSync(receiptPath, 'utf8'));
      expect(updated.provisional).toBe(false);
      expect(updated.closureStatus).toBe('unproven');
      expect(updated.testOutcome).toBe('failed');
      expect(updated.rootDeleted).toBe(false);
    }

    // Case 3: slow stop settles cleanly with no abort -> provisional receipt updates to proven & rootDeleted=true.
    {
      const sourceRoot = makeTempDir('t97-m1-clean-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg log before clean stop\n', 'utf8');
      const evidenceDir = makeTempDir('t97-m1-clean-ev-');
      let resolveStop!: (receipt: DoorClosureReceipt) => void;
      let archiveDisposed = false;
      const doorState = createAbandonDoorState();
      doorState.doors.push({
        stop: async () => {},
        stopChecked: () =>
          new Promise<DoorClosureReceipt>((res) => {
            resolveStop = res;
          }),
        logs: () => 'clean door stop output\n',
      });

      const finalizePromise = finalizeAbandonFixture({
        fixtureId: 'fix-m1-clean',
        label: 'abandon',
        sourceRoot,
        pgDir,
        evidenceDir,
        lifetimes: makeClosedLifetimes(pgDir),
        door: doorState,
        testOutcome: 'passed',
        disposeProxy: async () => {},
        disposeArchive: () => {
          archiveDisposed = true;
        },
      });

      await new Promise((r) => setTimeout(r, 20));
      const receiptPath = join(evidenceDir, 'fix-m1-clean', 'postgres-log-receipt.json');
      expect(JSON.parse(readFileSync(receiptPath, 'utf8'))).toMatchObject({
        provisional: true,
        closureStatus: 'provisional-unproven',
        rootDeleted: false,
      });

      resolveStop({
        pgid: 5512,
        closed: true,
        groupGone: true,
        pidfileRemoved: true,
        persistDirDisposed: false,
      });

      const res = await finalizePromise;
      expect(res.rootDeleted).toBe(true);
      expect(existsSync(sourceRoot)).toBe(false);
      expect(archiveDisposed).toBe(true);
      expect(JSON.parse(readFileSync(receiptPath, 'utf8'))).toMatchObject({
        provisional: false,
        closureStatus: 'proven',
        doorTeardownFailed: false,
        rootDeleted: true,
      });
    }
  });

  it('t97 M3: inferred rehearse lifetime without ClusterStopReceipt is labeled unproven and never counted as closed', async () => {
    const sourceRoot = makeTempDir('t97-m3-rehearse-root-');
    const pgDir = join(sourceRoot, 'pg');
    mkdirSync(pgDir, { recursive: true });
    writeFileSync(join(pgDir, 'postgres.log'), 'pg log with rehearse-export\n', 'utf8');
    const evidenceDir = makeTempDir('t97-m3-rehearse-ev-');
    let archiveDisposed = false;

    // Even if a caller passes closed: true with stopReceipt: null (or closureVerification: 'inferred-unproven'),
    // finalizeAbandonFixture MUST NOT count it as closed or delete sourceRoot/archive!
    await expect(
      finalizeAbandonFixture({
        fixtureId: 'fix-m3-inferred',
        label: 'abandon',
        sourceRoot,
        pgDir,
        evidenceDir,
        lifetimes: [
          ...makeClosedLifetimes(pgDir),
          {
            phase: 'rehearse-export',
            lifetimeId: null,
            closed: false,
            closureVerification: 'inferred-unproven',
            pidFileAbsentAfterRun: true,
            stopReceipt: null,
          } as FixtureLifetimeSummary,
        ],
        testOutcome: 'passed',
        disposeProxy: async () => {},
        disposeArchive: () => {
          archiveDisposed = true;
        },
      })
    ).rejects.toThrow(/inferred-unproven|unclosed/i);

    expect(existsSync(sourceRoot)).toBe(true);
    expect(archiveDisposed).toBe(false);
    const receipt = JSON.parse(
      readFileSync(join(evidenceDir, 'fix-m3-inferred', 'postgres-log-receipt.json'), 'utf8')
    );
    expect(receipt.allLifetimesClosed).toBe(false);
    expect(receipt.rootDeleted).toBe(false);
    expect(receipt.lifetimes[1]).toMatchObject({
      phase: 'rehearse-export',
      closed: false,
      closureVerification: 'inferred-unproven',
      stopReceipt: null,
    });

    // Passing closed: true with null stopReceipt must also be refused as unproven!
    {
      const r2 = makeTempDir('t97-m3-nullrcpt-');
      const pg2 = join(r2, 'pg');
      mkdirSync(pg2, { recursive: true });
      writeFileSync(join(pg2, 'postgres.log'), 'pg log\n', 'utf8');
      let arch2 = false;
      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-m3-nullrcpt',
          label: 'abandon',
          sourceRoot: r2,
          pgDir: pg2,
          lifetimes: [
            {
              phase: 'rehearse-export',
              lifetimeId: null,
              closed: true,
              stopReceipt: null,
            },
          ],
          testOutcome: 'passed',
          disposeProxy: async () => {},
          disposeArchive: () => {
            arch2 = true;
          },
        })
      ).rejects.toThrow(/unproven|unclosed|stopReceipt/i);
      expect(existsSync(r2)).toBe(true);
      expect(arch2).toBe(false);
    }

    // Verify abandon.test.ts never infers closure from postmaster.pid absence for rehearse-export.
    const abandonSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/abandon.test.ts'),
      'utf8'
    );
    expect(abandonSrc).not.toMatch(
      /closed:\s*!existsSync\(join\(paths\.pg,\s*'postmaster\.pid'\)\)/
    );
  });

  it('t98 H1-success: propagates checked ClusterStopReceipt through rehearse -> export -> source into abandon finalizer', async () => {
    const evMod: Record<string, unknown> = FixtureEvidence;
    const exportMod: Record<string, unknown> = MigrateExport;
    const sourceMod: Record<string, unknown> = MigrateSourceMod;
    const createSourceClusterLifetimeTracker = evMod.createSourceClusterLifetimeTracker as
      | ((params: {
          phase: string;
          expectedDataDir: string;
          lifetimes: FixtureLifetimeSummary[];
        }) => {
          listener: (event: unknown) => void;
          finalize: (opts?: { requireObserved?: boolean }) => void;
        })
      | undefined;
    const createExportStage = exportMod.createExportStage as
      | ((opts: {
          openSource: (
            spec: string,
            options?: { onClusterLifecycle?: (event: unknown) => void }
          ) => Promise<MigrateSourceMod.MigrateSource>;
        }) => unknown)
      | undefined;
    const withOwnedSnapshotCluster = sourceMod.withOwnedSnapshotCluster as
      | (<T>(
          dataDir: string,
          openWithCluster: (
            cluster: {
              url: string;
              lifetimeId: string;
              dataDir: string;
              stopChecked: () => Promise<ClusterStopReceipt>;
            },
            stopOwnedCluster: () => Promise<ClusterStopReceipt>
          ) => Promise<T>,
          onClusterLifecycle?: (event: unknown) => void,
          startClusterFn?: (dir: string) => Promise<{
            url: string;
            lifetimeId: string;
            dataDir: string;
            stopChecked: () => Promise<ClusterStopReceipt>;
          }>
        ) => Promise<T>)
      | undefined;

    expect(typeof createSourceClusterLifetimeTracker).toBe('function');
    expect(typeof createExportStage).toBe('function');
    expect(typeof withOwnedSnapshotCluster).toBe('function');

    const root = makeTempDir('t98-h1-success-');
    const paths = snapshotPaths(root);
    mkdirSync(paths.pg, { recursive: true });
    writeFileSync(join(paths.pg, 'postgres.log'), 'rehearse export pg log\n', 'utf8');
    writeSnapshotManifest(paths.root, {
      dataset: 'fixture',
      source: 'loopback',
      taken_at: '2026-12-30T06:00:00.000Z',
      watermark: '1',
      tables: [],
      stays: [],
      share_tokens: { live: 0, withdrawn: 0 },
      largest_bytes: { documents_content: 0, passages_text: 0 },
      file_objects: { count: 0, bytes: 0 },
    });
    const evidenceDir = makeTempDir('t98-h1-success-ev-');
    const lifetimes: FixtureLifetimeSummary[] = [];
    const tracker = createSourceClusterLifetimeTracker?.({
      phase: 'rehearse-export',
      expectedDataDir: paths.pg,
      lifetimes,
    });

    const expectedReceipt: ClusterStopReceipt = {
      lifetimeId: 'rehearse-life-ok',
      dataDir: paths.pg,
      logFile: join(paths.pg, 'postgres.log'),
      closed: true,
      alreadyStopped: false,
      hooksRemoved: true,
      reason: 'closed',
      expectedPid: 44101,
      observedPidBeforeStop: 44101,
      stopInvoked: true,
      stopStatus: 0,
      stopSignal: null,
      stopError: null,
      stopStderr: '',
      postmasterPidPresentAfterStop: false,
      statusExitCode: 3,
      statusError: null,
      checkedAt: '2026-12-30T06:00:01.000Z',
    };

    const exportStage = createExportStage?.({
      openSource: async (spec, opts) =>
        (await withOwnedSnapshotCluster?.(
          join(spec, 'pg'),
          async (cluster, stopOwnedCluster) => ({
            form: 'snapshot' as const,
            spec,
            clusterLifetimeId: cluster.lifetimeId,
            query: async () => [],
            tableSizes: async () => [],
            close: async () => {
              await stopOwnedCluster();
            },
            closeChecked: () => stopOwnedCluster(),
          }),
          opts?.onClusterLifecycle,
          async (dir) => ({
            url: 'postgres://postgres@127.0.0.1:55432/postgres',
            lifetimeId: expectedReceipt.lifetimeId,
            dataDir: dir,
            stopChecked: async () => expectedReceipt,
          })
        )) as MigrateSourceMod.MigrateSource,
    });

    const stageReport = (await rehearse({
      snapshotDir: paths.root,
      dataset: 'fixture',
      env: 'local',
      print: () => {},
      onClusterLifecycle: tracker?.listener,
      stages: [exportStage as never],
    } as never)) as unknown as { clusterStopReceipts?: ClusterStopReceipt[] };
    tracker?.finalize({ requireObserved: true });

    expect(stageReport.clusterStopReceipts).toEqual([expectedReceipt]);
    expect(lifetimes).toHaveLength(1);
    expect(lifetimes[0]).toMatchObject({
      phase: 'rehearse-export',
      lifetimeId: 'rehearse-life-ok',
      closed: true,
      closureVerification: 'checked',
      stopReceipt: expectedReceipt,
    });

    let archiveDisposed = false;
    const finalized = await finalizeAbandonFixture({
      fixtureId: 'fix-t98-h1-success',
      label: 'abandon',
      sourceRoot: paths.root,
      pgDir: paths.pg,
      evidenceDir,
      lifetimes,
      testOutcome: 'passed',
      disposeProxy: async () => {},
      disposeArchive: () => {
        archiveDisposed = true;
      },
    });
    expect(finalized.rootDeleted).toBe(true);
    expect(archiveDisposed).toBe(true);
    expect(existsSync(paths.root)).toBe(false);
    const savedReceipt = JSON.parse(
      readFileSync(join(evidenceDir, 'fix-t98-h1-success', 'postgres-log-receipt.json'), 'utf8')
    );
    expect(savedReceipt.allLifetimesClosed).toBe(true);
    expect(savedReceipt.closureStatus).toBe('proven');
    expect(savedReceipt.lifetimes[0].closureVerification).toBe('checked');
  });

  it('t98 H1-later-error: preserves checked ClusterStopReceipt when a later stage throws, letting partialCopy/AC-4 pass teardown cleanly', async () => {
    const evMod: Record<string, unknown> = FixtureEvidence;
    const exportMod: Record<string, unknown> = MigrateExport;
    const sourceMod: Record<string, unknown> = MigrateSourceMod;
    const createSourceClusterLifetimeTracker = evMod.createSourceClusterLifetimeTracker as
      | ((params: {
          phase: string;
          expectedDataDir: string;
          lifetimes: FixtureLifetimeSummary[];
        }) => {
          listener: (event: unknown) => void;
          finalize: (opts?: { requireObserved?: boolean }) => void;
        })
      | undefined;
    const createExportStage = exportMod.createExportStage as
      | ((opts: {
          openSource: (
            spec: string,
            options?: { onClusterLifecycle?: (event: unknown) => void }
          ) => Promise<MigrateSourceMod.MigrateSource>;
        }) => unknown)
      | undefined;
    const withOwnedSnapshotCluster = sourceMod.withOwnedSnapshotCluster as
      | (<T>(
          dataDir: string,
          openWithCluster: (
            cluster: {
              url: string;
              lifetimeId: string;
              dataDir: string;
              stopChecked: () => Promise<ClusterStopReceipt>;
            },
            stopOwnedCluster: () => Promise<ClusterStopReceipt>
          ) => Promise<T>,
          onClusterLifecycle?: (event: unknown) => void,
          startClusterFn?: (dir: string) => Promise<{
            url: string;
            lifetimeId: string;
            dataDir: string;
            stopChecked: () => Promise<ClusterStopReceipt>;
          }>
        ) => Promise<T>)
      | undefined;

    expect(typeof createSourceClusterLifetimeTracker).toBe('function');
    expect(typeof createExportStage).toBe('function');
    expect(typeof withOwnedSnapshotCluster).toBe('function');

    const root = makeTempDir('t98-h1-latererr-');
    const paths = snapshotPaths(root);
    mkdirSync(paths.pg, { recursive: true });
    writeFileSync(join(paths.pg, 'postgres.log'), 'rehearse later-error pg log\n', 'utf8');
    writeSnapshotManifest(paths.root, {
      dataset: 'fixture',
      source: 'loopback',
      taken_at: '2026-12-30T06:00:00.000Z',
      watermark: '1',
      tables: [],
      stays: [],
      share_tokens: { live: 0, withdrawn: 0 },
      largest_bytes: { documents_content: 0, passages_text: 0 },
      file_objects: { count: 0, bytes: 0 },
    });
    const evidenceDir = makeTempDir('t98-h1-latererr-ev-');
    const lifetimes: FixtureLifetimeSummary[] = [];
    const tracker = createSourceClusterLifetimeTracker?.({
      phase: 'rehearse-export',
      expectedDataDir: paths.pg,
      lifetimes,
    });

    const expectedReceipt: ClusterStopReceipt = {
      lifetimeId: 'rehearse-life-later-err',
      dataDir: paths.pg,
      logFile: join(paths.pg, 'postgres.log'),
      closed: true,
      alreadyStopped: false,
      hooksRemoved: true,
      reason: 'closed',
      expectedPid: 44102,
      observedPidBeforeStop: 44102,
      stopInvoked: true,
      stopStatus: 0,
      stopSignal: null,
      stopError: null,
      stopStderr: '',
      postmasterPidPresentAfterStop: false,
      statusExitCode: 3,
      statusError: null,
      checkedAt: '2026-12-30T06:00:02.000Z',
    };

    const exportStage = createExportStage?.({
      openSource: async (spec, opts) =>
        (await withOwnedSnapshotCluster?.(
          join(spec, 'pg'),
          async (cluster, stopOwnedCluster) => ({
            form: 'snapshot' as const,
            spec,
            clusterLifetimeId: cluster.lifetimeId,
            query: async () => [],
            tableSizes: async () => [],
            close: async () => {
              await stopOwnedCluster();
            },
            closeChecked: () => stopOwnedCluster(),
          }),
          opts?.onClusterLifecycle,
          async (dir) => ({
            url: 'postgres://postgres@127.0.0.1:55432/postgres',
            lifetimeId: expectedReceipt.lifetimeId,
            dataDir: dir,
            stopChecked: async () => expectedReceipt,
          })
        )) as MigrateSourceMod.MigrateSource,
    });

    try {
      await expect(
        rehearse({
          snapshotDir: paths.root,
          dataset: 'fixture',
          env: 'local',
          print: () => {},
          onClusterLifecycle: tracker?.listener,
          stages: [
            exportStage as never,
            {
              name: 'd1-import',
              order: 20,
              verify: async () => false,
              async run() {
                throw new Error('Interrupted after one document');
              },
            },
          ],
        } as never)
      ).rejects.toThrow('Interrupted after one document');
    } finally {
      tracker?.finalize({ requireObserved: true });
    }

    expect(lifetimes).toHaveLength(1);
    expect(lifetimes[0]).toMatchObject({
      phase: 'rehearse-export',
      lifetimeId: 'rehearse-life-later-err',
      closed: true,
      closureVerification: 'checked',
      stopReceipt: expectedReceipt,
    });

    let archiveDisposed = false;
    const res = await finalizeAbandonFixture({
      fixtureId: 'fix-t98-h1-latererr',
      label: 'abandon',
      sourceRoot: paths.root,
      pgDir: paths.pg,
      evidenceDir,
      lifetimes,
      testOutcome: 'passed',
      disposeProxy: async () => {},
      disposeArchive: () => {
        archiveDisposed = true;
      },
    });
    expect(res.rootDeleted).toBe(true);
    expect(archiveDisposed).toBe(true);
    expect(existsSync(paths.root)).toBe(false);
    const saved = JSON.parse(
      readFileSync(join(evidenceDir, 'fix-t98-h1-latererr', 'postgres-log-receipt.json'), 'utf8')
    );
    expect(saved.allLifetimesClosed).toBe(true);
    expect(saved.closureStatus).toBe('proven');
  });

  it('t98 H1-stop-failure: propagates stop failure, preserves original error alongside cleanup error via AggregateError, and blocks deletion', async () => {
    const evMod: Record<string, unknown> = FixtureEvidence;
    const sourceMod: Record<string, unknown> = MigrateSourceMod;
    const createSourceClusterLifetimeTracker = evMod.createSourceClusterLifetimeTracker as
      | ((params: {
          phase: string;
          expectedDataDir: string;
          lifetimes: FixtureLifetimeSummary[];
        }) => {
          listener: (event: unknown) => void;
          finalize: (opts?: { requireObserved?: boolean }) => void;
        })
      | undefined;
    const withOwnedSnapshotCluster = sourceMod.withOwnedSnapshotCluster as
      | (<T>(
          dataDir: string,
          openWithCluster: (
            cluster: {
              url: string;
              lifetimeId: string;
              dataDir: string;
              stopChecked: () => Promise<ClusterStopReceipt>;
            },
            stopOwnedCluster: () => Promise<ClusterStopReceipt>
          ) => Promise<T>,
          onClusterLifecycle?: (event: unknown) => void,
          startClusterFn?: (dir: string) => Promise<{
            url: string;
            lifetimeId: string;
            dataDir: string;
            stopChecked: () => Promise<ClusterStopReceipt>;
          }>
        ) => Promise<T>)
      | undefined;

    expect(typeof createSourceClusterLifetimeTracker).toBe('function');
    expect(typeof withOwnedSnapshotCluster).toBe('function');

    const root = makeTempDir('t98-h1-stopfail-');
    const paths = snapshotPaths(root);
    mkdirSync(paths.pg, { recursive: true });
    writeFileSync(join(paths.pg, 'postgres.log'), 'stop failure pg log\n', 'utf8');
    writeSnapshotManifest(paths.root, {
      dataset: 'fixture',
      source: 'loopback',
      taken_at: '2026-12-30T06:00:00.000Z',
      watermark: '1',
      tables: [],
      stays: [],
      share_tokens: { live: 0, withdrawn: 0 },
      largest_bytes: { documents_content: 0, passages_text: 0 },
      file_objects: { count: 0, bytes: 0 },
    });

    const failedReceipt: ClusterStopReceipt = {
      lifetimeId: 'rehearse-life-stopfail',
      dataDir: paths.pg,
      logFile: join(paths.pg, 'postgres.log'),
      closed: false,
      alreadyStopped: false,
      hooksRemoved: false,
      reason: 'pg-ctl-stop-failed',
      expectedPid: 44103,
      observedPidBeforeStop: 44103,
      stopInvoked: true,
      stopStatus: 1,
      stopSignal: null,
      stopError: 'pg_ctl stop exited 1',
      stopStderr: 'server hung',
      postmasterPidPresentAfterStop: true,
      statusExitCode: null,
      statusError: null,
      checkedAt: '2026-12-30T06:00:03.000Z',
    };
    const stopErr = new ClusterShutdownError(failedReceipt);

    // Sub-case A: export query throws AND cluster stopChecked ALSO throws -> AggregateError preserves BOTH!
    {
      const queryErr = new Error('export query failed');
      const lifetimes: FixtureLifetimeSummary[] = [];
      const tracker = createSourceClusterLifetimeTracker?.({
        phase: 'rehearse-export',
        expectedDataDir: paths.pg,
        lifetimes,
      });

      let caught: unknown;
      try {
        await MigrateExport.exportSnapshot({
          snapshotDir: paths.root,
          onClusterLifecycle: tracker?.listener,
          openSource: async (spec, opts) =>
            (await withOwnedSnapshotCluster?.(
              join(spec, 'pg'),
              async (cluster, stopOwnedCluster) => ({
                form: 'snapshot' as const,
                spec,
                clusterLifetimeId: cluster.lifetimeId,
                query: async () => {
                  throw queryErr;
                },
                tableSizes: async () => [],
                close: async () => {
                  await stopOwnedCluster();
                },
                closeChecked: () => stopOwnedCluster(),
              }),
              opts?.onClusterLifecycle,
              async (dir) => ({
                url: 'postgres://postgres@127.0.0.1:55432/postgres',
                lifetimeId: failedReceipt.lifetimeId,
                dataDir: dir,
                stopChecked: async () => {
                  throw stopErr;
                },
              })
            )) as MigrateSourceMod.MigrateSource,
        } as never);
      } catch (err) {
        caught = err;
      } finally {
        tracker?.finalize({ requireObserved: true });
      }

      expect(caught).toBeInstanceOf(AggregateError);
      expect((caught as AggregateError).errors).toEqual([queryErr, stopErr]);
      expect(lifetimes[0]).toMatchObject({
        closed: false,
        closureVerification: 'unclosed',
        stopReceipt: failedReceipt,
      });

      let archiveDisposed = false;
      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-t98-h1-stopfail',
          label: 'abandon',
          sourceRoot: paths.root,
          pgDir: paths.pg,
          lifetimes,
          testOutcome: 'passed',
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/pg-ctl-stop-failed|unclosed/i);
      expect(existsSync(paths.root)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }

    // Sub-case B: openWithCluster fails AND cleanup stopOwnedCluster also throws -> AggregateError preserves BOTH!
    {
      const openErr = new Error('read-only check failed');
      let caught: unknown;
      try {
        await withOwnedSnapshotCluster?.(
          paths.pg,
          async () => {
            throw openErr;
          },
          undefined,
          async (dir) => ({
            url: 'postgres://postgres@127.0.0.1:55432/postgres',
            lifetimeId: failedReceipt.lifetimeId,
            dataDir: dir,
            stopChecked: async () => {
              throw stopErr;
            },
          })
        );
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(AggregateError);
      expect((caught as AggregateError).errors).toEqual([openErr, stopErr]);
    }
  });

  it('t98 H1-missing-receipt: missing ClusterStopReceipt fails closed even when postmaster.pid is absent', async () => {
    const evMod: Record<string, unknown> = FixtureEvidence;
    const createSourceClusterLifetimeTracker = evMod.createSourceClusterLifetimeTracker as
      | ((params: {
          phase: string;
          expectedDataDir: string;
          lifetimes: FixtureLifetimeSummary[];
        }) => {
          listener: (event: unknown) => void;
          finalize: (opts?: { requireObserved?: boolean }) => void;
        })
      | undefined;
    expect(typeof createSourceClusterLifetimeTracker).toBe('function');

    {
      const root = makeTempDir('t98-h1-missing-zero-');
      const pgDir = join(root, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg log\n', 'utf8');
      const lifetimes: FixtureLifetimeSummary[] = [];
      const tracker = createSourceClusterLifetimeTracker?.({
        phase: 'rehearse-export',
        expectedDataDir: pgDir,
        lifetimes,
      });
      tracker?.finalize({ requireObserved: true });
      expect(lifetimes).toHaveLength(1);
      expect(lifetimes[0]?.closed).toBe(false);
      let archiveDisposed = false;
      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-t98-missing-zero',
          label: 'abandon',
          sourceRoot: root,
          pgDir,
          lifetimes,
          testOutcome: 'passed',
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/unclosed|missing/i);
      expect(existsSync(root)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }

    {
      const root = makeTempDir('t98-h1-missing-stop-');
      const pgDir = join(root, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg log\n', 'utf8');
      const lifetimes: FixtureLifetimeSummary[] = [];
      const tracker = createSourceClusterLifetimeTracker?.({
        phase: 'rehearse-export',
        expectedDataDir: pgDir,
        lifetimes,
      });
      tracker?.listener({ type: 'start-attempt', dataDir: pgDir });
      tracker?.listener({ type: 'started', lifetimeId: 'life-no-stop', dataDir: pgDir });
      tracker?.finalize({ requireObserved: true });
      let archiveDisposed = false;
      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-t98-missing-stop',
          label: 'abandon',
          sourceRoot: root,
          pgDir,
          lifetimes,
          testOutcome: 'passed',
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/unclosed/i);
      expect(existsSync(root)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }
  });

  it('t98 H1-invalid-receipt: rejects wrong lifetime, wrong dataDir, malformed, or unsuccessful receipts and verifies abandon.test.ts wiring', async () => {
    const root = makeTempDir('t98-h1-invalid-');
    const pgDir = join(root, 'pg');
    mkdirSync(pgDir, { recursive: true });
    writeFileSync(join(pgDir, 'postgres.log'), 'pg log\n', 'utf8');

    const validBase: ClusterStopReceipt = {
      lifetimeId: 'life-expected',
      dataDir: pgDir,
      logFile: join(pgDir, 'postgres.log'),
      closed: true,
      alreadyStopped: false,
      hooksRemoved: true,
      reason: 'closed',
      expectedPid: 44200,
      observedPidBeforeStop: 44200,
      stopInvoked: true,
      stopStatus: 0,
      stopSignal: null,
      stopError: null,
      stopStderr: '',
      postmasterPidPresentAfterStop: false,
      statusExitCode: 3,
      statusError: null,
      checkedAt: '2026-12-30T06:00:05.000Z',
    };

    // Direct behavioral check on finalizeAbandonFixture: a receipt with wrong lifetimeId MUST fail closed!
    {
      let archDirect = false;
      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-t98-direct-wronglife',
          label: 'abandon',
          sourceRoot: root,
          pgDir,
          lifetimes: [
            {
              phase: 'rehearse-export',
              lifetimeId: 'life-expected',
              closed: true,
              stopReceipt: { ...validBase, lifetimeId: 'life-other' },
            },
          ],
          testOutcome: 'passed',
          disposeProxy: async () => {},
          disposeArchive: () => {
            archDirect = true;
          },
        })
      ).rejects.toThrow(/wrong-lifetime-id|invalid|unclosed/i);
      expect(existsSync(root)).toBe(true);
      expect(archDirect).toBe(false);
    }

    const evMod: Record<string, unknown> = FixtureEvidence;
    const validateCheckedClusterStopReceipt = evMod.validateCheckedClusterStopReceipt as
      | ((
          receipt: unknown,
          expected?: { lifetimeId?: string | null; dataDir?: string }
        ) => { valid: true; receipt: ClusterStopReceipt } | { valid: false; reason: string })
      | undefined;
    const createSourceClusterLifetimeTracker = evMod.createSourceClusterLifetimeTracker as
      | ((params: {
          phase: string;
          expectedDataDir: string;
          lifetimes: FixtureLifetimeSummary[];
        }) => {
          listener: (event: unknown) => void;
          finalize: (opts?: { requireObserved?: boolean }) => void;
        })
      | undefined;
    expect(typeof validateCheckedClusterStopReceipt).toBe('function');
    expect(typeof createSourceClusterLifetimeTracker).toBe('function');

    expect(
      validateCheckedClusterStopReceipt?.(validBase, {
        lifetimeId: 'life-expected',
        dataDir: pgDir,
      }).valid
    ).toBe(true);

    const invalidCases: Array<[string, unknown]> = [
      ['null', null],
      ['wrong lifetimeId', { ...validBase, lifetimeId: 'life-other' }],
      ['wrong dataDir', { ...validBase, dataDir: '/tmp/other-pg' }],
      ['unsuccessful closed=false', { ...validBase, closed: false }],
      ['non-zero stopStatus', { ...validBase, stopStatus: 1 }],
      ['non-3 statusExitCode', { ...validBase, statusExitCode: 0 }],
      ['hooks not removed', { ...validBase, hooksRemoved: false }],
      ['pidfile remained', { ...validBase, postmasterPidPresentAfterStop: true }],
      ['unsafe pid <= 1', { ...validBase, expectedPid: 1, observedPidBeforeStop: 1 }],
      ['inconsistent reason/stopInvoked', { ...validBase, reason: 'closed', stopInvoked: false }],
      ['invalid checkedAt', { ...validBase, checkedAt: 'not-a-date' }],
    ];

    for (const [label, candidate] of invalidCases) {
      const check = validateCheckedClusterStopReceipt?.(candidate, {
        lifetimeId: 'life-expected',
        dataDir: pgDir,
      });
      expect(check?.valid, `expected invalid receipt for: ${label}`).toBe(false);
    }

    const lifetimes: FixtureLifetimeSummary[] = [];
    const tracker = createSourceClusterLifetimeTracker?.({
      phase: 'rehearse-export',
      expectedDataDir: pgDir,
      lifetimes,
    });
    tracker?.listener({ type: 'start-attempt', dataDir: pgDir });
    tracker?.listener({ type: 'started', lifetimeId: 'life-expected', dataDir: pgDir });
    tracker?.listener({
      type: 'stopped',
      lifetimeId: 'life-expected',
      dataDir: pgDir,
      receipt: { ...validBase, lifetimeId: 'life-other' },
    });
    tracker?.finalize({ requireObserved: true });
    expect(lifetimes[0]?.closed).toBe(false);

    let archiveDisposed = false;
    await expect(
      finalizeAbandonFixture({
        fixtureId: 'fix-t98-invalid-life',
        label: 'abandon',
        sourceRoot: root,
        pgDir,
        lifetimes,
        testOutcome: 'passed',
        disposeProxy: async () => {},
        disposeArchive: () => {
          archiveDisposed = true;
        },
      })
    ).rejects.toThrow(/wrong-lifetime-id|invalid|unclosed/i);
    expect(existsSync(root)).toBe(true);
    expect(archiveDisposed).toBe(false);

    const abandonSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/abandon.test.ts'),
      'utf8'
    );
    expect(abandonSrc).toContain('createSourceClusterLifetimeTracker');
    expect(abandonSrc).toContain('onClusterLifecycle');
    expect(abandonSrc).not.toContain("'inferred-unproven'");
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
