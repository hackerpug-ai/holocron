/**
 * D-447 M-504 / t95 inert regression tests covering all t93 and t95 findings:
 * - F1 (t93 M9/H1/H2/M1/M2/M3/L4): no speculative exclusive startup/kill/containment
 *   code; fail-closed refusal naming exact missing 8791 ownership guarantees.
 * - F1 (t93 M8, t95 M3/L3/L6): F1 closed before any fixture contact (under inert
 *   DOOR_TARGET_URL guard), separate 1_800_000 ms aroundAll vs 300_000 ms F1 body
 *   boundary preserved, sibling rollback suite unblocked, and early exclusive refusal
 *   enforced in withWorld/withRehearsalWorld/partialCopy.
 * - Door harness (t93 H3/M4/M7, t95 L1/L2): ESRCH-only liveness proof, observed
 *   pidfileRemoved, exit hook preserving pidfile + owned dir after failed checked stop,
 *   failed boot/teardown state + receipt + logs + AggregateError preservation.
 * - Way-back base & evidence (t93 L1/L2, t95 M4/L4/L5): withBase wiring preserves
 *   root & archive on door failure or retention failure, surfaces retention errors even
 *   when door teardown failed, preserves root + door.log on failed test without
 *   evidenceDir, enforces HOLO_REQUIRE_FIXTURE_EVIDENCE, and redacts savedToken + errors.
 * - AC-4 & abandon fixture (t93 M5/M6/M7/L2/L3, t95 H1/M1/M2/M4/L4): coordinated single
 *   finalizer stops clients + doors + proxy, retains postgres.log + door.log + receipt
 *   even on failed door boot/stop, preserves root + archive on any failure, reports
 *   accurate rootDeleted wording, tracks unclosed startup lifetimes behaviorally, and
 *   runs bounded pg_ctl stop + status=3 check on startCluster identity/readiness refusal.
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
  type DoorClosureReceipt,
  DoorOwnershipError,
  handleDoorBootFailure,
  parseProcessGroupId,
  planDoorStartup,
} from '../../../archive/tests/harness/door-harness.ts';
import * as LocalCluster from '../../src/migrate/local-cluster.ts';
import {
  assertCapturedPostmasterIdentity,
  ClusterRefusedError,
  ClusterShutdownError,
  executeCheckedClusterStop,
  formatFailedStopDiagnostic,
  matchesPostmasterIdentity,
  type PgCtlRunResult,
  type PostmasterIdentity,
  parsePostmasterPid,
} from '../../src/migrate/local-cluster.ts';
import * as FixtureEvidence from '../integration/way-back/fixture-evidence.ts';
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

      // t95 L3: withWorld must also refuse exclusive mode before withBase.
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

    // t95 M3 + L6: F1 has its own describe + aroundAll(1_800_000) so its 300_000 ms
    // case timeout covers only the F1 case body, while sibling cases keep their own describe.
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

    // t95 L3: partialCopy in abandon.test.ts checks exclusive door refusal before createLocalArchive.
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

    const doorMod: Record<string, unknown> = DoorHarness;
    const probeGroupLiveness = doorMod.probeGroupLiveness as
      | ((group: number, killFn?: (pid: number, signal: 0) => void) => 'alive' | 'gone' | 'unknown')
      | undefined;
    const removeOwnedPidfile = doorMod.removeOwnedPidfile as
      | ((
          pidfile: string,
          group: number,
          ops?: {
            exists?: (p: string) => boolean;
            read?: (p: string) => string;
            unlink?: (p: string) => void;
          }
        ) => boolean)
      | undefined;
    const createDoorExitCleanup = doorMod.createDoorExitCleanup as
      | ((params: {
          group: number;
          isAlive: (group: number) => boolean;
          killGroupSigkill: (group: number) => void;
          removePidfile: () => boolean;
          disposeOwned?: () => void;
        }) => { cleanup: () => void; markTeardownFailed: () => void })
      | undefined;

    expect(typeof probeGroupLiveness).toBe('function');
    expect(typeof removeOwnedPidfile).toBe('function');
    expect(typeof createDoorExitCleanup).toBe('function');

    // L1: only ESRCH proves the process group is gone; EPERM does NOT.
    expect(probeGroupLiveness?.(4242, () => {})).toBe('alive');
    expect(
      probeGroupLiveness?.(4242, () => {
        const err = new Error('no such process') as NodeJS.ErrnoException;
        err.code = 'ESRCH';
        throw err;
      })
    ).toBe('gone');
    expect(
      probeGroupLiveness?.(4242, () => {
        const err = new Error('operation not permitted') as NodeJS.ErrnoException;
        err.code = 'EPERM';
        throw err;
      })
    ).toBe('alive');
    expect(
      probeGroupLiveness?.(4242, () => {
        const err = new Error('unexpected') as NodeJS.ErrnoException;
        err.code = 'EINVAL';
        throw err;
      })
    ).toBe('unknown');

    // L1: removeOwnedPidfile returns actual observed absence, not blind true.
    const dir = makeTempDir('t95-l1-pid-');
    const pidfile = join(dir, 'door.pid');
    writeFileSync(pidfile, '4242', 'utf8');
    expect(removeOwnedPidfile?.(pidfile, 9999)).toBe(false);
    expect(existsSync(pidfile)).toBe(true);
    expect(removeOwnedPidfile?.(pidfile, 4242)).toBe(true);
    expect(existsSync(pidfile)).toBe(false);
    // Failed unlink leaving file behind must report false.
    expect(
      removeOwnedPidfile?.('/tmp/fake.pid', 4242, {
        exists: () => true,
        read: () => '4242',
        unlink: () => {
          throw new Error('EPERM');
        },
      })
    ).toBe(false);

    // L2: after markTeardownFailed(), exit hook still SIGKILLs group but preserves pidfile + owned dir.
    let killed = 0;
    let pidRemoved = 0;
    let dirDisposed = 0;
    const failedHook = createDoorExitCleanup?.({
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
    failedHook?.markTeardownFailed();
    failedHook?.cleanup();
    expect(killed).toBe(1);
    expect(pidRemoved).toBe(0);
    expect(dirDisposed).toBe(0);

    // Without failed stop, exit hook signals group, removes pidfile, and disposes owned dir.
    let normalPidRemoved = 0;
    let normalDisposed = 0;
    const normalHook = createDoorExitCleanup?.({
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
    normalHook?.cleanup();
    expect(normalPidRemoved).toBe(1);
    expect(normalDisposed).toBe(1);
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

    // t95 L5 behavioral check on finalizeWayBackRoot directly: failed test without evidenceDir preserves root,
    // and requireRetention=true without evidenceDir fails closed.
    {
      const l5Root = makeTempDir('t95-l5-direct-fail-');
      const l5Res = finalizeWayBackRoot({
        fixtureId: 'wb-l5-direct',
        sourceRoot: l5Root,
        teardownFailed: false,
        testFailed: true,
      } as never);
      expect(l5Res.rootDeleted).toBe(false);
      expect(existsSync(l5Root)).toBe(true);
    }

    // t95 M4 + L4 + L5: exercise the actual withBase teardown coordinator helper.
    const harnessMod: Record<string, unknown> = WayBackHarness;
    const runWayBackBaseLifecycle = harnessMod.runWayBackBaseLifecycle as
      | ((params: {
          fixtureId: string;
          root: string;
          evidenceDir?: string;
          requireRetention?: boolean;
          tracker: DoorTracker;
          disposeArchive: () => void;
          work: () => Promise<void>;
        }) => Promise<void>)
      | undefined;
    expect(typeof runWayBackBaseLifecycle).toBe('function');

    // M4: failed door boot with failed teardown preserves BOTH root and archive and retains receipt/logs.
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
        runWayBackBaseLifecycle?.({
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
      expect(existsSync(receiptPath)).toBe(true);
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
        await runWayBackBaseLifecycle?.({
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

    // L5: failed way-back work without evidenceDir preserves root (transcripts + door.log) without masking error.
    {
      const root = makeTempDir('t95-wb-l5-fail-');
      const transcriptDir = join(root, 'copy-1', 'way-back', 'win-1');
      mkdirSync(transcriptDir, { recursive: true });
      writeFileSync(join(transcriptDir, 'transcript.json'), '{"status":"failed"}\n', 'utf8');
      const workErr = new Error('way-back assertion failed');
      const tracker: DoorTracker = {
        logs: 'clean door log before assertion fail\n',
        teardownFailed: false,
        teardownError: null,
        closureReceipt: null,
        secrets: [],
      };
      await expect(
        runWayBackBaseLifecycle?.({
          fixtureId: 'wb-l5-fail',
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
        runWayBackBaseLifecycle?.({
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

    // Also verify runWithTrackedTeardown directly combines work + teardown errors.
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

describe('D-447 — AC-4 checked PostgreSQL shutdown, startup cleanup, and abandon door finalization', () => {
  it('t95 M2 + t93 L3: startup identity/readiness refusal attempts bounded pg_ctl stop + status=3 and reports exact outcome', () => {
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

    const clusterMod: Record<string, unknown> = LocalCluster;
    const verifyStartedClusterOrCleanup = clusterMod.verifyStartedClusterOrCleanup as
      | ((params: {
          dataDir: string;
          logFile: string;
          waitUntilReady: () => void;
          pidFileExists: () => boolean;
          readPidFile: () => string;
          runPgCtl: (args: readonly string[]) => PgCtlRunResult;
        }) => PostmasterIdentity)
      | undefined;
    expect(typeof verifyStartedClusterOrCleanup).toBe('function');

    // M2 case A: invalid postmaster.pid after pg_ctl start -> runs bounded stop + status=3 and reports clean stop.
    {
      const actions: string[] = [];
      let pidPresent = true;
      let err: unknown;
      try {
        verifyStartedClusterOrCleanup?.({
          dataDir: '/tmp/awb-m2-a/pg',
          logFile: '/tmp/awb-m2-a/pg/postgres.log',
          waitUntilReady: () => {},
          pidFileExists: () => pidPresent,
          readPidFile: () => '0\ninvalid\n',
          runPgCtl: (args) => {
            const action = args.at(-1) ?? '';
            actions.push(action);
            if (action === 'stop') {
              pidPresent = false;
              return { status: 0, signal: null, stderr: '' };
            }
            return { status: 3, signal: null, stderr: 'no server running' };
          },
        });
      } catch (caught) {
        err = caught;
      }
      expect(err).toBeInstanceOf(ClusterRefusedError);
      expect(actions).toEqual(['stop', 'status']);
      expect((err as Error).message).toMatch(/bounded cleanup.*status=3/i);
    }

    // M2 case B: read error on postmaster.pid AND cleanup stop fails -> warns server may still be running.
    {
      const actions: string[] = [];
      let err: unknown;
      try {
        verifyStartedClusterOrCleanup?.({
          dataDir: '/tmp/awb-m2-b/pg',
          logFile: '/tmp/awb-m2-b/pg/postgres.log',
          waitUntilReady: () => {},
          pidFileExists: () => true,
          readPidFile: () => {
            throw new Error('EACCES reading postmaster.pid');
          },
          runPgCtl: (args) => {
            const action = args.at(-1) ?? '';
            actions.push(action);
            return { status: 1, signal: null, stderr: 'cannot stop postmaster' };
          },
        });
      } catch (caught) {
        err = caught;
      }
      expect(err).toBeInstanceOf(ClusterRefusedError);
      expect(actions).toEqual(['stop', 'status']);
      expect((err as Error).message).toMatch(/still be running/i);
      expect((err as Error).message).toContain('/tmp/awb-m2-b/pg/postgres.log');
    }

    // M2 case C: waitUntilReady throws -> also runs bounded cleanup stop + status check.
    {
      const actions: string[] = [];
      let err: unknown;
      try {
        verifyStartedClusterOrCleanup?.({
          dataDir: '/tmp/awb-m2-c/pg',
          logFile: '/tmp/awb-m2-c/pg/postgres.log',
          waitUntilReady: () => {
            throw new ClusterRefusedError('postmaster did not answer');
          },
          pidFileExists: () => false,
          readPidFile: () => '',
          runPgCtl: (args) => {
            const action = args.at(-1) ?? '';
            actions.push(action);
            if (action === 'stop') return { status: 0, signal: null, stderr: '' };
            return { status: 3, signal: null, stderr: '' };
          },
        });
      } catch (caught) {
        err = caught;
      }
      expect(err).toBeInstanceOf(ClusterRefusedError);
      expect(actions).toEqual(['stop', 'status']);
      expect((err as Error).message).toMatch(/postmaster did not answer/);
      expect((err as Error).message).toMatch(/status=3/i);
    }
  });

  it('t93 AC4-stop: executeCheckedClusterStop verifies identity, checks status=3, and preserves hooks on failure', () => {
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
        removeHooks: () => {
          order.push('removeHooks');
        },
      });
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
        removeHooks: () => {
          removed = true;
        },
      });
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

  it('t95 H1/M1/M4/L4: abandon finalizer retains postgres.log + door receipt/logs and preserves root + archive on failed door boot or stop', async () => {
    // L4 behavioral check: if archive.dispose fails AFTER clean sourceRoot deletion,
    // error message must say sourceRoot already deleted (not preserved).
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

    const evMod: Record<string, unknown> = FixtureEvidence;
    const createAbandonDoorState = evMod.createAbandonDoorState as
      | (() => Record<string, unknown>)
      | undefined;
    const recordAbandonDoorBootFailure = evMod.recordAbandonDoorBootFailure as
      | ((error: unknown, state: Record<string, unknown>) => void)
      | undefined;
    expect(typeof createAbandonDoorState).toBe('function');
    expect(typeof recordAbandonDoorBootFailure).toBe('function');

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

    // H1: failed door boot with failed teardown preserves BOTH root and archive, and retains logs + door receipt.
    {
      const sourceRoot = makeTempDir('t95-h1-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg startup log\n', 'utf8');
      const evidenceDir = makeTempDir('t95-h1-ev-');
      const doorState = createAbandonDoorState?.() ?? {};
      recordAbandonDoorBootFailure?.(bootFailErr, doorState);
      let archiveDisposed = false;

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-h1-boot',
          label: 'abandon',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes: makeClosedLifetimes(pgDir),
          door: doorState as never,
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        } as never)
      ).rejects.toThrow(/sourceRoot preserved/i);

      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
      expect(existsSync(join(evidenceDir, 'fix-h1-boot', 'postgres.log'))).toBe(true);
      const retainedDoorLog = readFileSync(join(evidenceDir, 'fix-h1-boot', 'door.log'), 'utf8');
      expect(retainedDoorLog).not.toContain('synth_door_key_444');
      const receiptRaw = readFileSync(
        join(evidenceDir, 'fix-h1-boot', 'postgres-log-receipt.json'),
        'utf8'
      );
      expect(receiptRaw).not.toContain('synth_door_secret_555');
      const receipt = JSON.parse(receiptRaw);
      expect(receipt.doorTeardownFailed).toBe(true);
      expect(receipt.doorClosureReceipt.pgid).toBe(8123);
      expect(receipt.doorClosureReceipt.closed).toBe(false);
    }

    // H1 without evidenceDir: STILL preserves BOTH root and archive!
    {
      const sourceRoot = makeTempDir('t95-h1-noev-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg startup log\n', 'utf8');
      const doorState = createAbandonDoorState?.() ?? {};
      recordAbandonDoorBootFailure?.(bootFailErr, doorState);
      let archiveDisposed = false;

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-h1-noev',
          label: 'abandon',
          sourceRoot,
          pgDir,
          lifetimes: makeClosedLifetimes(pgDir),
          door: doorState as never,
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        } as never)
      ).rejects.toThrow(/sourceRoot preserved/i);

      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }

    // M1: door.stopChecked() throwing inside the single coordinated finalizer STILL runs
    // client.close, proxy.dispose, and postgres.log + door.log retention, and preserves root + archive.
    {
      const sourceRoot = makeTempDir('t95-m1-stop-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'pg log before failed door stop\n', 'utf8');
      const evidenceDir = makeTempDir('t95-m1-ev-');
      const order: string[] = [];
      let archiveDisposed = false;
      const doorState = createAbandonDoorState?.() as {
        clients: Array<{ close: () => Promise<void> }>;
        doors: Array<{
          stop: () => Promise<void>;
          stopChecked?: () => Promise<DoorClosureReceipt>;
          logs: () => string;
        }>;
      };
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
          door: doorState as never,
          disposeProxy: async () => {
            order.push('proxy.dispose');
          },
          disposeArchive: () => {
            archiveDisposed = true;
          },
        } as never)
      ).rejects.toThrow(/sourceRoot preserved/i);

      expect(order).toEqual(['client.close', 'door.stopChecked', 'proxy.dispose']);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
      expect(existsSync(join(evidenceDir, 'fix-m1-stop', 'postgres.log'))).toBe(true);
      expect(readFileSync(join(evidenceDir, 'fix-m1-stop', 'door.log'), 'utf8')).toContain(
        'door stop failure log'
      );
      const receipt = JSON.parse(
        readFileSync(join(evidenceDir, 'fix-m1-stop', 'postgres-log-receipt.json'), 'utf8')
      );
      expect(receipt.doorTeardownFailed).toBe(true);
      expect(receipt.doorClosureReceipt.closed).toBe(false);
    }

    // Verify abandon.test.ts registers only ONE coordinated onTestFinished hook (no separate door.stop hook).
    const abandonSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/abandon.test.ts'),
      'utf8'
    );
    expect(abandonSrc.match(/\bonTestFinished\(/g)?.length ?? 0).toBe(1);
    expect(abandonSrc).not.toContain('onTestFinished(() => door.stop())');
    expect(abandonSrc).not.toContain('onTestFinished(() => client.close())');
  });

  it('t93 M5/L2: preserves root on test failure without evidenceDir, enforces mandatory retention, fsyncs/reads back, and preserves archive on failure', async () => {
    expect(resolveEvidenceDir(undefined, '')).toBeUndefined();
    expect(redactEvidenceText('Bearer synth_tok_123').text).not.toContain('synth_tok_123');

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

    // L2: failed shutdown preserves BOTH sourceRoot AND archive.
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
          lifetimes: makeClosedLifetimes(pgDir),
          disposeProxy: async () => {},
          disposeArchive: () => {
            archiveDisposed = true;
          },
        })
      ).rejects.toThrow(/sourceRoot preserved/i);
      expect(existsSync(sourceRoot)).toBe(true);
      expect(archiveDisposed).toBe(false);
    }

    // L2: clean retention fsyncs, reads back, verifies sha256, and deletes root only after verification.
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
          lifetimes: makeClosedLifetimes(pgDir),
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

  it('t93 M6/M7 + t95 M4: runTrackedClusterLifetime behaviorally records unclosed startup lifetimes and preserves both work and stop errors', async () => {
    const evMod: Record<string, unknown> = FixtureEvidence;
    const runTrackedClusterLifetime = evMod.runTrackedClusterLifetime as
      | (<T>(params: {
          phase: string;
          lifetimes?: FixtureLifetimeSummary[];
          startCluster: () => Promise<{
            lifetimeId: string;
            stopChecked: () => Promise<{
              lifetimeId: string;
              dataDir: string;
              logFile: string;
              closed: boolean;
              alreadyStopped: boolean;
              hooksRemoved: boolean;
              reason: 'closed' | 'pg-ctl-stop-failed';
              expectedPid: number | null;
              observedPidBeforeStop: number | null;
              stopInvoked: boolean;
              stopStatus: number | null;
              stopSignal: string | null;
              stopError: string | null;
              stopStderr: string;
              postmasterPidPresentAfterStop: boolean;
              statusExitCode: number | null;
              statusError: string | null;
              checkedAt: string;
            }>;
          }>;
          work: (cluster: { lifetimeId: string }) => Promise<T>;
        }) => Promise<T>)
      | undefined;
    expect(typeof runTrackedClusterLifetime).toBe('function');

    // M6 behavioral: startCluster throws -> unclosed lifetime stays recorded -> finalizeAbandonFixture preserves root + archive.
    {
      const sourceRoot = makeTempDir('t95-m6-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), 'failed startup log\n', 'utf8');
      const lifetimes: FixtureLifetimeSummary[] = [];

      await expect(
        runTrackedClusterLifetime?.({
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

    // M7 behavioral: work throws AND stopChecked throws -> AggregateError preserves both + records failed receipt.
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
        await runTrackedClusterLifetime?.({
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
