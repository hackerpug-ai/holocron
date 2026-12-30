/**
 * M-431 inert regression tests for F1 (exclusive fail-closed archive door
 * ownership + owned readiness + identity-checked teardown) and AC-4 (checked
 * private PostgreSQL shutdown + private fixture log retention before deletion).
 *
 * Strictly inert: pure local branches and synthetic temporary files/records only.
 * Never invokes actual startup (`startDoor`, `startCluster`, `withRollbackWorld`),
 * zero real processes, zero network/localhost sockets, zero probes, zero binds.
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
import {
  assertExclusiveDoorSupport,
  awaitOwnedDoorReady,
  buildExclusiveWranglerArgs,
  DoorOwnershipError,
  type ExclusiveDoorMechanism,
  parseProcessGroupId,
  parseWranglerReadyOrigin,
  planDoorStartup,
  resolveExclusiveDoorOption,
  stopExclusiveDoor,
  validateExclusiveDoorOwnership,
} from '../../../archive/tests/harness/door-harness.ts';
import {
  ClusterShutdownError,
  executeCheckedClusterStop,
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
import { resolveRollbackDoorConfig } from '../integration/way-back/harness.ts';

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

describe('F1 — exclusive fail-closed door ownership, owned readiness, and checked teardown', () => {
  it('F1-1: actual F1 entry point cannot fall through to legacy probe or stale kill when no ownership is provided', () => {
    // resolveRollbackDoorConfig never returns undefined/false even with no args or env vars.
    const defaultF1Config = resolveRollbackDoorConfig(undefined);
    expect(defaultF1Config).toEqual({});

    // Pure pre-startup admission guard invoked at line 1 of withRollbackWorld fails closed.
    let caught: unknown;
    try {
      assertExclusiveDoorSupport(defaultF1Config, { targetUrl: undefined });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DoorOwnershipError);
    const err = caught as DoorOwnershipError;
    expect(err.code).toBe('UNSUPPORTED_EXCLUSIVE_OWNERSHIP');
    expect(err.missingGuarantees.length).toBeGreaterThanOrEqual(4);
    expect(err.message).toMatch(/8791/);
    expect(err.message).toMatch(/inspector/i);
    expect(err.message).toMatch(/ready line|bound-endpoint/i);

    // Pure startup planner for startDoor fails closed on exclusive=true and HOLO_DOOR_EXCLUSIVE=1,
    // refuses remote DOOR_TARGET_URL in exclusive mode, and preserves default mode for other suites.
    expect(() =>
      planDoorStartup({ exclusive: defaultF1Config }, 8791, {
        targetUrl: undefined,
        exclusive: undefined,
      })
    ).toThrowError(DoorOwnershipError);
    expect(() => planDoorStartup({}, 8791, { targetUrl: undefined, exclusive: '1' })).toThrowError(
      DoorOwnershipError
    );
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

    // Static entry-point wiring check: way-back.test.ts -> withRollbackWorld -> assertExclusiveDoorSupport
    // before withBase/changeArchive, and startExclusiveDoor has zero legacy probe/stale-kill/fetch calls.
    const wayBackTestSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/way-back.test.ts'),
      'utf8'
    );
    const harnessSrc = readFileSync(
      join(REPO_ROOT, 'packages/platform/tests/integration/way-back/harness.ts'),
      'utf8'
    );
    const doorHarnessSrc = readFileSync(
      join(REPO_ROOT, 'packages/archive/tests/harness/door-harness.ts'),
      'utf8'
    );

    expect(wayBackTestSrc).toContain('await withRollbackWorld(');
    const rollbackFn = harnessSrc.slice(
      harnessSrc.indexOf('export async function withRollbackWorld'),
      harnessSrc.indexOf('export type RehearsalWorld')
    );
    expect(rollbackFn).toContain(
      'const exclusive = resolveRollbackDoorConfig(options.exclusiveDoor);'
    );
    expect(rollbackFn).toContain('assertExclusiveDoorSupport(exclusive);');
    expect(rollbackFn.indexOf('assertExclusiveDoorSupport(exclusive)')).toBeLessThan(
      rollbackFn.indexOf('await withBase(')
    );
    expect(rollbackFn).toContain('exclusiveDoor: exclusive');

    const exclusiveFn = doorHarnessSrc.slice(
      doorHarnessSrc.indexOf('async function startExclusiveDoor('),
      doorHarnessSrc.indexOf('export async function startDoor(')
    );
    expect(exclusiveFn).not.toMatch(
      /\breadPidfile\b|\bkillGroup\b|\bportIsTaken\b|\buntilPortIsFree\b|\buntilHttpAnswer\b|\bfetch\(/
    );
  });

  it('F1-2: rejects every weak ownership claim and never accepts a ready line alone', () => {
    const baseMechanism: ExclusiveDoorMechanism = {
      isolation: 'isolated-network-namespace',
      isolationId: 'netns-synthetic-1',
      host: '127.0.0.1',
      port: 8791,
      inspectorPort: 9231,
      captureProcessIdentity: (pid) => ({ pid, pgid: pid, birthId: 'birth-1' }),
      verifyProcessIdentity: () => 'owned-alive',
      verifyBoundEndpoint: () => ({
        verified: true,
        origin: 'http://127.0.0.1:8791',
        inspectorPort: 9231,
        ownerPid: 4242,
        ownerPgid: 4242,
        birthId: 'birth-1',
      }),
      releaseContainment: async () => ({ released: true }),
    };

    expect(() => validateExclusiveDoorOwnership({ mechanism: baseMechanism }, 8791)).not.toThrow();

    for (const weak of [
      'stdout-ready-line',
      'private-tmpdir',
      'pid-group',
      'prior-quiet-window',
      'scheduler-promise',
      'port-probe',
      'pidfile',
      'unknown-mechanism',
    ]) {
      expect(() =>
        validateExclusiveDoorOwnership({ mechanism: { ...baseMechanism, isolation: weak } }, 8791)
      ).toThrowError(DoorOwnershipError);
    }

    expect(() =>
      validateExclusiveDoorOwnership({ mechanism: { ...baseMechanism, host: 'localhost' } }, 8791)
    ).toThrowError(DoorOwnershipError);
    expect(() =>
      validateExclusiveDoorOwnership({ mechanism: { ...baseMechanism, host: '0.0.0.0' } }, 8791)
    ).toThrowError(DoorOwnershipError);
    expect(() =>
      validateExclusiveDoorOwnership({ mechanism: { ...baseMechanism, inspectorPort: 8791 } }, 8791)
    ).toThrowError(DoorOwnershipError);
    expect(() =>
      validateExclusiveDoorOwnership({ mechanism: { ...baseMechanism, isolationId: '   ' } }, 8791)
    ).toThrowError(DoorOwnershipError);
    expect(() =>
      validateExclusiveDoorOwnership(
        { mechanism: { ...baseMechanism, verifyBoundEndpoint: undefined } },
        8791
      )
    ).toThrowError(DoorOwnershipError);
    expect(() =>
      validateExclusiveDoorOwnership(
        { mechanism: { ...baseMechanism, verifyProcessIdentity: undefined } },
        8791
      )
    ).toThrowError(DoorOwnershipError);
    expect(() =>
      validateExclusiveDoorOwnership(
        { mechanism: { ...baseMechanism, releaseContainment: undefined } },
        8791
      )
    ).toThrowError(DoorOwnershipError);
  });

  it('F1-3: parseProcessGroupId rejects unsafe numeric pidfile values (0, 1, negative, overflow)', () => {
    expect(parseProcessGroupId('0')).toBeNull();
    expect(parseProcessGroupId('1')).toBeNull();
    expect(parseProcessGroupId('-1')).toBeNull();
    expect(parseProcessGroupId('-4242')).toBeNull();
    expect(parseProcessGroupId('9007199254740993')).toBeNull();
    expect(parseProcessGroupId('4242\nextra')).toBeNull();
    expect(parseProcessGroupId('')).toBeNull();
    expect(parseProcessGroupId('  4242  ')).toBe(4242);
  });

  it('F1-4: buildExclusiveWranglerArgs pins explicit loopback host and distinct inspector port', () => {
    const args = buildExclusiveWranglerArgs('/tmp/synth-archive', {
      host: '127.0.0.1',
      port: 8791,
      inspectorPort: 9231,
    });
    expect(args).toEqual([
      'dev',
      '--ip',
      '127.0.0.1',
      '--port',
      '8791',
      '--inspector-port',
      '9231',
      '--persist-to',
      '/tmp/synth-archive',
      '--var',
      'DOOR_MODE:live',
    ]);
  });

  it('F1-5: awaitOwnedDoorReady requires exact child bind receipt plus bound-endpoint verification', async () => {
    const esc = String.fromCharCode(27);
    expect(
      parseWranglerReadyOrigin(`${esc}[36mReady on http://127.0.0.1:8791${esc}[39m\n`)
    ).toMatchObject({
      origin: 'http://127.0.0.1:8791',
      host: '127.0.0.1',
      port: 8791,
    });

    const identity = { pid: 5510, pgid: 5510, birthId: 'birth-5510' };

    const makeStream = () => {
      let output = '';
      let exitState: { exitCode: number | null; signalCode: NodeJS.Signals | null } = {
        exitCode: null,
        signalCode: null,
      };
      const outListeners = new Set<() => void>();
      const exitListeners = new Set<() => void>();
      return {
        source: {
          getOutput: () => output,
          subscribeOutput: (fn: () => void) => {
            outListeners.add(fn);
            return () => outListeners.delete(fn);
          },
          getExitState: () => exitState,
          subscribeExit: (fn: () => void) => {
            exitListeners.add(fn);
            return () => exitListeners.delete(fn);
          },
        },
        push: (chunk: string) => {
          output += chunk;
          for (const fn of outListeners) fn();
        },
        exit: (exitCode: number | null, signalCode: NodeJS.Signals | null = null) => {
          exitState = { exitCode, signalCode };
          for (const fn of exitListeners) fn();
        },
      };
    };

    // Case 5a: child exits before ready line -> fail closed, verifyBoundEndpoint never called.
    {
      const stream = makeStream();
      let verifyCalled = false;
      const promise = awaitOwnedDoorReady({
        stream: stream.source,
        expectedPort: 8791,
        inspectorPort: 9231,
        identity,
        verifyProcessIdentity: () => 'owned-alive',
        verifyBoundEndpoint: () => {
          verifyCalled = true;
          return {
            verified: true,
            origin: 'http://127.0.0.1:8791',
            inspectorPort: 9231,
            ownerPid: 5510,
            ownerPgid: 5510,
            birthId: 'birth-5510',
          };
        },
        timeoutMs: 2_000,
      });
      stream.exit(1, null);
      await expect(promise).rejects.toThrowError(DoorOwnershipError);
      expect(verifyCalled).toBe(false);
    }

    // Case 5b: child emits mismatched origin (localhost or wrong port) -> fail closed.
    {
      const stream = makeStream();
      let verifyCalled = false;
      const promise = awaitOwnedDoorReady({
        stream: stream.source,
        expectedPort: 8791,
        inspectorPort: 9231,
        identity,
        verifyProcessIdentity: () => 'owned-alive',
        verifyBoundEndpoint: () => {
          verifyCalled = true;
          return {
            verified: true,
            origin: 'http://127.0.0.1:8791',
            inspectorPort: 9231,
            ownerPid: 5510,
            ownerPgid: 5510,
            birthId: 'birth-5510',
          };
        },
        timeoutMs: 2_000,
      });
      stream.push('[wrangler:info] Ready on http://localhost:8791\n');
      await expect(promise).rejects.toThrowError(DoorOwnershipError);
      expect(verifyCalled).toBe(false);
    }

    // Case 5c: exact ready line alone is NOT sufficient if verifyBoundEndpoint fails or mismatches.
    {
      const stream = makeStream();
      const promise = awaitOwnedDoorReady({
        stream: stream.source,
        expectedPort: 8791,
        inspectorPort: 9231,
        identity,
        verifyProcessIdentity: () => 'owned-alive',
        verifyBoundEndpoint: () => ({
          verified: false,
          origin: 'http://127.0.0.1:8791',
          inspectorPort: 9231,
          ownerPid: 5510,
          ownerPgid: 5510,
          birthId: 'birth-5510',
          detail: 'listener owned by another pid',
        }),
        timeoutMs: 2_000,
      });
      stream.push('[wrangler:info] Ready on http://127.0.0.1:8791\n');
      await expect(promise).rejects.toThrowError(DoorOwnershipError);
    }

    // Case 5d: exact ready line + owned-alive + matching verified proof succeeds.
    {
      const stream = makeStream();
      const promise = awaitOwnedDoorReady({
        stream: stream.source,
        expectedPort: 8791,
        inspectorPort: 9231,
        identity,
        verifyProcessIdentity: () => 'owned-alive',
        verifyBoundEndpoint: ({ expectedOrigin }) => ({
          verified: true,
          origin: expectedOrigin,
          inspectorPort: 9231,
          ownerPid: 5510,
          ownerPgid: 5510,
          birthId: 'birth-5510',
        }),
        timeoutMs: 2_000,
      });
      stream.push('[wrangler:info] Ready on http://127.0.0.1:8791\n');
      const ready = await promise;
      expect(ready.origin).toBe('http://127.0.0.1:8791');
      expect(ready.endpointProof.verified).toBe(true);
    }
  });

  it('F1-6: stopExclusiveDoor refuses reused/unknown identity, checks final wait, and preserves state on failure', async () => {
    const identity = { pid: 6100, pgid: 6100, birthId: 'birth-6100' };

    // Case 6a: clean stop removes lifecycle hook only AFTER closure and disposes owned persistTo.
    {
      const events: string[] = [];
      let state: 'owned-alive' | 'exited' = 'owned-alive';
      const receipt = await stopExclusiveDoor({
        identity,
        verifyProcessIdentity: () => state,
        sendSignal: (pgid, sig) => {
          events.push(`signal:${pgid}:${sig}`);
          state = 'exited';
        },
        waitChildClosed: async () => {
          events.push('child-closed');
          return { exited: true, exitCode: 0, signalCode: null };
        },
        waitLogsDrained: async () => {
          events.push('logs-drained');
          return true;
        },
        releaseContainment: async () => {
          events.push('containment-released');
          return { released: true };
        },
        removeLifecycleCleanup: () => {
          events.push('hook-removed');
        },
        disposeOwnedPersistDir: () => {
          events.push('persist-disposed');
        },
        ownsPersistTo: true,
        termGraceMs: 20,
        vanishGraceMs: 20,
        pollIntervalMs: 5,
      });
      expect(receipt.closed).toBe(true);
      expect(receipt.persistDirDisposed).toBe(true);
      expect(events).toEqual([
        'signal:6100:SIGTERM',
        'child-closed',
        'logs-drained',
        'containment-released',
        'hook-removed',
        'persist-disposed',
      ]);
    }

    // Case 6b: reused identity BEFORE SIGTERM -> ZERO signals, persistTo preserved, throws.
    {
      const signals: string[] = [];
      let hookRemoved = false;
      let disposed = false;
      await expect(
        stopExclusiveDoor({
          identity,
          verifyProcessIdentity: () => 'reused',
          sendSignal: (_pgid, sig) => {
            signals.push(sig);
          },
          waitChildClosed: async () => ({ exited: false, exitCode: null, signalCode: null }),
          waitLogsDrained: async () => false,
          releaseContainment: async () => ({ released: true }),
          removeLifecycleCleanup: () => {
            hookRemoved = true;
          },
          disposeOwnedPersistDir: () => {
            disposed = true;
          },
          ownsPersistTo: true,
          termGraceMs: 20,
          vanishGraceMs: 20,
          pollIntervalMs: 5,
        })
      ).rejects.toThrowError(DoorOwnershipError);
      expect(signals).toEqual([]);
      expect(hookRemoved).toBe(false);
      expect(disposed).toBe(false);
    }

    // Case 6c: reused identity BETWEEN SIGTERM and SIGKILL -> NO SIGKILL sent.
    {
      const signals: string[] = [];
      let checks = 0;
      await expect(
        stopExclusiveDoor({
          identity,
          verifyProcessIdentity: () => {
            checks += 1;
            return checks === 1 ? 'owned-alive' : 'reused';
          },
          sendSignal: (_pgid, sig) => {
            signals.push(sig);
          },
          waitChildClosed: async () => ({ exited: false, exitCode: null, signalCode: null }),
          waitLogsDrained: async () => false,
          releaseContainment: async () => ({ released: true }),
          removeLifecycleCleanup: () => {},
          disposeOwnedPersistDir: () => {},
          ownsPersistTo: true,
          termGraceMs: 15,
          vanishGraceMs: 15,
          pollIntervalMs: 5,
        })
      ).rejects.toThrowError(DoorOwnershipError);
      expect(signals).toEqual(['SIGTERM']);
    }

    // Case 6d: group survives SIGKILL -> throws CHECKED_TEARDOWN_FAILED, hook & persistTo preserved.
    {
      const signals: string[] = [];
      let hookRemoved = false;
      let disposed = false;
      await expect(
        stopExclusiveDoor({
          identity,
          verifyProcessIdentity: () => 'owned-alive',
          sendSignal: (_pgid, sig) => {
            signals.push(sig);
          },
          waitChildClosed: async () => ({ exited: false, exitCode: null, signalCode: null }),
          waitLogsDrained: async () => false,
          releaseContainment: async () => ({ released: true }),
          removeLifecycleCleanup: () => {
            hookRemoved = true;
          },
          disposeOwnedPersistDir: () => {
            disposed = true;
          },
          ownsPersistTo: true,
          termGraceMs: 15,
          vanishGraceMs: 15,
          pollIntervalMs: 5,
        })
      ).rejects.toThrowError(DoorOwnershipError);
      expect(signals).toEqual(['SIGTERM', 'SIGKILL']);
      expect(hookRemoved).toBe(false);
      expect(disposed).toBe(false);
    }

    // Case 6e: caller-owned persistTo (ownsPersistTo=false) is never disposed on clean stop.
    {
      let disposed = false;
      const receipt = await stopExclusiveDoor({
        identity,
        verifyProcessIdentity: () => 'exited',
        sendSignal: () => {},
        waitChildClosed: async () => ({ exited: true, exitCode: 0, signalCode: null }),
        waitLogsDrained: async () => true,
        releaseContainment: async () => ({ released: true }),
        removeLifecycleCleanup: () => {},
        disposeOwnedPersistDir: () => {
          disposed = true;
        },
        ownsPersistTo: false,
        termGraceMs: 15,
        vanishGraceMs: 15,
        pollIntervalMs: 5,
      });
      expect(receipt.closed).toBe(true);
      expect(receipt.persistDirDisposed).toBe(false);
      expect(disposed).toBe(false);
    }
  });

  it('F1-7: resolveExclusiveDoorOption preserves default mode and fails closed on invalid env values', () => {
    expect(resolveExclusiveDoorOption(undefined, undefined)).toBeUndefined();
    expect(resolveExclusiveDoorOption(undefined, '')).toBeUndefined();
    expect(resolveExclusiveDoorOption(undefined, '0')).toBeUndefined();
    expect(resolveExclusiveDoorOption(undefined, 'false')).toBeUndefined();
    expect(resolveExclusiveDoorOption(false, '1')).toBeUndefined();
    expect(resolveExclusiveDoorOption(true, undefined)).toEqual({});
    expect(resolveExclusiveDoorOption(undefined, '1')).toEqual({});
    expect(resolveExclusiveDoorOption(undefined, 'true')).toEqual({});
    expect(() => resolveExclusiveDoorOption(undefined, 'stdout-ready-line')).toThrowError(
      DoorOwnershipError
    );
  });
});

describe('AC-4 — checked private PostgreSQL shutdown and log retention before deletion', () => {
  it('AC4-1: parsePostmasterPid and matchesPostmasterIdentity reject malformed or reused identities', () => {
    const valid = parsePostmasterPid(
      '43210\n/tmp/awb-synth/pg\n1798600000\n55432\n/tmp/awb-synth/pg/sockets\n'
    );
    expect(valid).toEqual({
      pid: 43210,
      dataDir: '/tmp/awb-synth/pg',
      startEpoch: 1798600000,
      port: 55432,
      socketDir: '/tmp/awb-synth/pg/sockets',
    });

    expect(parsePostmasterPid('0\n/tmp/pg\n1798600000\n55432\n/tmp/pg/sockets\n')).toBeNull();
    expect(parsePostmasterPid('1\n/tmp/pg\n1798600000\n55432\n/tmp/pg/sockets\n')).toBeNull();
    expect(parsePostmasterPid('-5\n/tmp/pg\n1798600000\n55432\n/tmp/pg/sockets\n')).toBeNull();
    expect(parsePostmasterPid('43210\n/tmp/pg\n')).toBeNull();

    expect(valid).not.toBeNull();
    if (valid) {
      expect(matchesPostmasterIdentity(valid, { ...valid })).toBe(true);
      expect(matchesPostmasterIdentity(valid, { ...valid, startEpoch: 1798600999 })).toBe(false);
      expect(matchesPostmasterIdentity(valid, { ...valid, pid: 43211 })).toBe(false);
      expect(matchesPostmasterIdentity(valid, { ...valid, port: 55433 })).toBe(false);
    }
  });

  it('AC4-2: executeCheckedClusterStop verifies identity, propagates stop errors, and removes hooks only after closure', () => {
    const expectedIdentity = {
      pid: 7777,
      dataDir: '/tmp/awb-synth/pg',
      startEpoch: 1798600100,
      port: 55432,
      socketDir: '/tmp/awb-synth/pg/sockets',
    };
    const pidText = '7777\n/tmp/awb-synth/pg\n1798600100\n55432\n/tmp/awb-synth/pg/sockets\n';

    // Clean stop: identity verified -> pg_ctl stop exits 0 -> pid absent -> pg_ctl status exits 3 -> removeHooks AFTER verification.
    {
      let pidExists = true;
      const calls: string[] = [];
      const receipt = executeCheckedClusterStop({
        lifetimeId: 'life-1',
        dataDir: '/tmp/awb-synth/pg',
        logFile: '/tmp/awb-synth/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => pidExists,
        readPidFile: () => pidText,
        runPgCtl: (args) => {
          const action = args.at(-1) ?? '';
          calls.push(`pg_ctl:${action}`);
          if (action === 'stop') {
            pidExists = false;
            return { status: 0, signal: null, stderr: '' };
          }
          return { status: 3, signal: null, stderr: 'pg_ctl: no server running' };
        },
        removeHooks: () => {
          calls.push('removeHooks');
        },
      });
      expect(receipt.closed).toBe(true);
      expect(receipt.hooksRemoved).toBe(true);
      expect(receipt.reason).toBe('closed');
      expect(calls).toEqual(['pg_ctl:stop', 'pg_ctl:status', 'removeHooks']);
    }

    // Failed pg_ctl stop: hooks NOT removed, closed === false, ClusterShutdownError carries receipt.
    {
      let hooksRemoved = false;
      const receipt = executeCheckedClusterStop({
        lifetimeId: 'life-fail',
        dataDir: '/tmp/awb-synth/pg',
        logFile: '/tmp/awb-synth/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => true,
        readPidFile: () => pidText,
        runPgCtl: () => ({ status: 1, signal: null, stderr: 'pg_ctl: server does not shut down' }),
        removeHooks: () => {
          hooksRemoved = true;
        },
      });
      expect(receipt.closed).toBe(false);
      expect(receipt.reason).toBe('pg-ctl-stop-failed');
      expect(hooksRemoved).toBe(false);
      const err = new ClusterShutdownError(receipt);
      expect(err.exitCode).toBe(4);
      expect(err.receipt).toBe(receipt);
      expect(err.message).toContain('postgres.log');
    }

    // Reused/foreign postmaster.pid identity mismatch: pg_ctl stop NEVER invoked, hooks NOT removed.
    {
      let invoked = false;
      let hooksRemoved = false;
      const receipt = executeCheckedClusterStop({
        lifetimeId: 'life-mismatch',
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
          hooksRemoved = true;
        },
      });
      expect(receipt.closed).toBe(false);
      expect(receipt.reason).toBe('identity-mismatch');
      expect(invoked).toBe(false);
      expect(hooksRemoved).toBe(false);
    }

    // Lingering postmaster.pid after pg_ctl stop exit 0 -> fails closed, hooks NOT removed.
    {
      let hooksRemoved = false;
      const receipt = executeCheckedClusterStop({
        lifetimeId: 'life-lingering',
        dataDir: '/tmp/awb-synth/pg',
        logFile: '/tmp/awb-synth/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => true,
        readPidFile: () => pidText,
        runPgCtl: () => ({ status: 0, signal: null, stderr: '' }),
        removeHooks: () => {
          hooksRemoved = true;
        },
      });
      expect(receipt.closed).toBe(false);
      expect(receipt.reason).toBe('postmaster-pid-remained');
      expect(hooksRemoved).toBe(false);
    }

    // Already cleanly stopped: postmaster.pid absent + pg_ctl status === 3 -> closed=true, alreadyStopped=true.
    {
      let hooksRemoved = false;
      const receipt = executeCheckedClusterStop({
        lifetimeId: 'life-already-stopped',
        dataDir: '/tmp/awb-synth/pg',
        logFile: '/tmp/awb-synth/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => false,
        readPidFile: () => '',
        runPgCtl: () => ({ status: 3, signal: null, stderr: 'no server running' }),
        removeHooks: () => {
          hooksRemoved = true;
        },
      });
      expect(receipt.closed).toBe(true);
      expect(receipt.alreadyStopped).toBe(true);
      expect(receipt.reason).toBe('already-stopped');
      expect(hooksRemoved).toBe(true);
    }

    // Missing postmaster.pid while pg_ctl status says running (0) -> fails closed.
    {
      let hooksRemoved = false;
      const receipt = executeCheckedClusterStop({
        lifetimeId: 'life-still-up',
        dataDir: '/tmp/awb-synth/pg',
        logFile: '/tmp/awb-synth/pg/postgres.log',
        expectedIdentity,
        pidFileExists: () => false,
        readPidFile: () => '',
        runPgCtl: () => ({ status: 0, signal: null, stderr: 'server is running' }),
        removeHooks: () => {
          hooksRemoved = true;
        },
      });
      expect(receipt.closed).toBe(false);
      expect(receipt.reason).toBe('pg-ctl-status-not-stopped');
      expect(hooksRemoved).toBe(false);
    }
  });

  it('AC4-3: retains synthetic 3-lifetime private postgres.log before root deletion and preserves root on failed shutdown', async () => {
    expect(resolveEvidenceDir(undefined, '')).toBeUndefined();
    expect(redactEvidenceText('clean log line\n').evidence).toEqual({
      checked: true,
      redacted: false,
      matchCount: 0,
      rules: [],
    });

    const makeSyntheticLog = (withSecret = false) =>
      [
        '2026-12-30 04:00:01.000 UTC [1001] LOG:  starting PostgreSQL 18.0 (synthetic life 1)',
        '2026-12-30 04:00:02.000 UTC [1001] LOG:  database system is shut down',
        '2026-12-30 04:00:03.000 UTC [1002] LOG:  starting PostgreSQL 18.0 (synthetic life 2)',
        '2026-12-30 04:00:04.000 UTC [1002] LOG:  database system is shut down',
        '2026-12-30 04:00:05.000 UTC [1003] LOG:  starting PostgreSQL 18.0 (synthetic life 3)',
        ...(withSecret
          ? [
              'DETAIL:  synthetic bearer Bearer synth_tok_12345',
              'DETAIL:  url postgres://op:synth_pw_999@127.0.0.1:5432/holocron',
            ]
          : []),
        '2026-12-30 04:00:06.000 UTC [1003] LOG:  database system is shut down',
        '',
      ].join('\n');

    const makeClosedLifetimes = (pgDir: string): FixtureLifetimeSummary[] => [
      {
        phase: 'setup-init',
        lifetimeId: 'synth-life-1',
        closed: true,
        stopReceipt: {
          lifetimeId: 'synth-life-1',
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
      {
        phase: 'rehearse-export',
        lifetimeId: null,
        closed: true,
        stopReceipt: null,
      },
      {
        phase: 'with-old',
        lifetimeId: 'synth-life-3',
        closed: true,
        stopReceipt: {
          lifetimeId: 'synth-life-3',
          dataDir: pgDir,
          logFile: join(pgDir, 'postgres.log'),
          closed: true,
          alreadyStopped: false,
          hooksRemoved: true,
          reason: 'closed',
          expectedPid: 1003,
          observedPidBeforeStop: 1003,
          stopInvoked: true,
          stopStatus: 0,
          stopSignal: null,
          stopError: null,
          stopStderr: '',
          postmasterPidPresentAfterStop: false,
          statusExitCode: 3,
          statusError: null,
          checkedAt: '2026-12-30T04:00:06.000Z',
        },
      },
    ];

    // Case 3a: clean 3-lifetime retention + exact teardown ordering (proxy -> retain -> removeRoot -> archive).
    {
      const sourceRoot = makeTempDir('m431-ac4-root-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      const logContent = makeSyntheticLog(false);
      writeFileSync(join(pgDir, 'postgres.log'), logContent, 'utf8');
      const evidenceDir = makeTempDir('m431-ac4-ev-');
      const order: string[] = [];

      const result = await finalizeAbandonFixture({
        fixtureId: 'fix-ac4-clean',
        label: 'AC-4',
        sourceRoot,
        pgDir,
        evidenceDir,
        lifetimes: makeClosedLifetimes(pgDir),
        disposeProxy: async () => {
          order.push('proxy.dispose');
        },
        disposeArchive: () => {
          order.push('archive.dispose');
        },
        removeRoot: (dir) => {
          order.push('removeRoot');
          rmSync(dir, { recursive: true, force: true });
        },
      });

      expect(order).toEqual(['proxy.dispose', 'removeRoot', 'archive.dispose']);
      expect(existsSync(sourceRoot)).toBe(false);
      expect(result.rootDeleted).toBe(true);

      const retainedDir = join(evidenceDir, 'fix-ac4-clean');
      const retainedLog = readFileSync(join(retainedDir, 'postgres.log'), 'utf8');
      expect(retainedLog).toBe(logContent);
      const receipt = JSON.parse(
        readFileSync(join(retainedDir, 'postgres-log-receipt.json'), 'utf8')
      );
      const expectedHash = createHash('sha256').update(logContent).digest('hex');
      expect(receipt).toMatchObject({
        format: 'holocron-fixture-pg-log/v1',
        fixtureId: 'fix-ac4-clean',
        sourceSha256: expectedHash,
        retainedSha256: expectedHash,
        allLifetimesClosed: true,
        postmasterPidPresent: false,
        rootDeleted: true,
        redaction: { checked: true, redacted: false, matchCount: 0 },
      });
      expect(receipt.lifetimes).toHaveLength(3);
    }

    // Case 3b: synthetic secrets in log are redacted with evidence in receipt.
    {
      const sourceRoot = makeTempDir('m431-ac4-redact-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      writeFileSync(join(pgDir, 'postgres.log'), makeSyntheticLog(true), 'utf8');
      const evidenceDir = makeTempDir('m431-ac4-ev-redact-');

      await finalizeAbandonFixture({
        fixtureId: 'fix-ac4-redact',
        label: 'AC-4',
        sourceRoot,
        pgDir,
        evidenceDir,
        lifetimes: makeClosedLifetimes(pgDir),
        disposeProxy: async () => {},
        disposeArchive: () => {},
      });

      const retainedLog = readFileSync(join(evidenceDir, 'fix-ac4-redact', 'postgres.log'), 'utf8');
      expect(retainedLog).not.toContain('synth_tok_12345');
      expect(retainedLog).not.toContain('synth_pw_999');
      const receipt = JSON.parse(
        readFileSync(join(evidenceDir, 'fix-ac4-redact', 'postgres-log-receipt.json'), 'utf8')
      );
      expect(receipt.redaction.redacted).toBe(true);
      expect(receipt.redaction.matchCount).toBe(2);
    }

    // Case 3c: failed shutdown or lingering postmaster.pid PRESERVES sourceRoot and postgres.log!
    {
      const sourceRoot = makeTempDir('m431-ac4-fail-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      const logContent = makeSyntheticLog(false);
      writeFileSync(join(pgDir, 'postgres.log'), logContent, 'utf8');
      writeFileSync(join(pgDir, 'postmaster.pid'), '1003\n', 'utf8');
      const evidenceDir = makeTempDir('m431-ac4-ev-fail-');
      const lifetimes = makeClosedLifetimes(pgDir);
      const third = lifetimes[2];
      if (!third?.stopReceipt) throw new Error('expected 3 synthetic lifetimes');
      lifetimes[2] = {
        ...third,
        closed: false,
        stopReceipt: { ...third.stopReceipt, closed: false, reason: 'pg-ctl-stop-failed' },
      };

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-ac4-fail',
          label: 'AC-4',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes,
          disposeProxy: async () => {},
          disposeArchive: () => {},
        })
      ).rejects.toThrow(/preserved/i);

      expect(existsSync(sourceRoot)).toBe(true);
      expect(readFileSync(join(pgDir, 'postgres.log'), 'utf8')).toBe(logContent);
      const receipt = JSON.parse(
        readFileSync(join(evidenceDir, 'fix-ac4-fail', 'postgres-log-receipt.json'), 'utf8')
      );
      expect(receipt.allLifetimesClosed).toBe(false);
      expect(receipt.rootDeleted).toBe(false);
    }

    // Case 3d: unsafe symlinked postgres.log fails closed and preserves sourceRoot.
    {
      const sourceRoot = makeTempDir('m431-ac4-sym-');
      const pgDir = join(sourceRoot, 'pg');
      mkdirSync(pgDir, { recursive: true });
      const target = join(sourceRoot, 'outside.txt');
      writeFileSync(target, 'not a real log', 'utf8');
      symlinkSync(target, join(pgDir, 'postgres.log'));
      const evidenceDir = makeTempDir('m431-ac4-ev-sym-');

      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-ac4-sym',
          label: 'AC-4',
          sourceRoot,
          pgDir,
          evidenceDir,
          lifetimes: makeClosedLifetimes(pgDir),
          disposeProxy: async () => {},
          disposeArchive: () => {},
        })
      ).rejects.toThrow(/symlink|regular file/i);

      expect(existsSync(sourceRoot)).toBe(true);
    }

    // Case 3e: without evidenceDir, clean shutdown deletes sourceRoot while failed shutdown still preserves it.
    {
      const cleanRoot = makeTempDir('m431-ac4-noev-clean-');
      const cleanPg = join(cleanRoot, 'pg');
      mkdirSync(cleanPg, { recursive: true });
      const res = await finalizeAbandonFixture({
        fixtureId: 'fix-ac4-noev-clean',
        label: 'AC-4',
        sourceRoot: cleanRoot,
        pgDir: cleanPg,
        lifetimes: makeClosedLifetimes(cleanPg),
        disposeProxy: async () => {},
        disposeArchive: () => {},
      });
      expect(res.rootDeleted).toBe(true);
      expect(existsSync(cleanRoot)).toBe(false);

      const failRoot = makeTempDir('m431-ac4-noev-fail-');
      const failPg = join(failRoot, 'pg');
      mkdirSync(failPg, { recursive: true });
      writeFileSync(join(failPg, 'postmaster.pid'), '1003\n', 'utf8');
      await expect(
        finalizeAbandonFixture({
          fixtureId: 'fix-ac4-noev-fail',
          label: 'AC-4',
          sourceRoot: failRoot,
          pgDir: failPg,
          lifetimes: makeClosedLifetimes(failPg),
          disposeProxy: async () => {},
          disposeArchive: () => {},
        })
      ).rejects.toThrow(/preserved/i);
      expect(existsSync(failRoot)).toBe(true);
    }
  });

  it('F1-8: finalizeWayBackRoot retains transcripts and door logs before deletion and preserves root on teardown failure', () => {
    const root = makeTempDir('m431-f1-wb-root-');
    const transcriptDir = join(root, 'copy-1', 'way-back', 'win-1');
    mkdirSync(transcriptDir, { recursive: true });
    writeFileSync(join(transcriptDir, 'transcript.json'), '{"status":"failed"}\n', 'utf8');
    const evidenceDir = makeTempDir('m431-f1-wb-ev-');

    const failed = finalizeWayBackRoot({
      fixtureId: 'wb-fail',
      sourceRoot: root,
      evidenceDir,
      doorLogs: 'Ready on http://127.0.0.1:8791\n',
      doorClosureReceipt: { closed: false, error: 'group survived SIGKILL' },
      teardownFailed: true,
      teardownError: 'door stop failed',
    });
    expect(failed.rootDeleted).toBe(false);
    expect(existsSync(root)).toBe(true);
    expect(existsSync(join(evidenceDir, 'wb-fail', 'way-back-receipt.json'))).toBe(true);

    const cleanRoot = makeTempDir('m431-f1-wb-clean-');
    const cleanTranscript = join(cleanRoot, 'copy-1', 'way-back', 'win-2');
    mkdirSync(cleanTranscript, { recursive: true });
    writeFileSync(join(cleanTranscript, 'transcript.json'), '{"status":"complete"}\n', 'utf8');

    const clean = finalizeWayBackRoot({
      fixtureId: 'wb-clean',
      sourceRoot: cleanRoot,
      evidenceDir,
      doorLogs: 'Ready on http://127.0.0.1:8791\n',
      doorClosureReceipt: { closed: true },
      teardownFailed: false,
    });
    expect(clean.rootDeleted).toBe(true);
    expect(existsSync(cleanRoot)).toBe(false);
    expect(
      readFileSync(
        join(
          evidenceDir,
          'wb-clean',
          'transcripts',
          'copy-1',
          'way-back',
          'win-2',
          'transcript.json'
        ),
        'utf8'
      )
    ).toBe('{"status":"complete"}\n');
  });

  it('STATIC-INV-1: preserves F1/AC-4 deadlines, titles, and PostgreSQL default durability', () => {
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
