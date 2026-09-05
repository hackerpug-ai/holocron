/**
 * FUL-INFRA-009 — Live oMLX stop-and-restore playback (AC-1 + AC-2).
 *
 * AC-1 drives ONE real scoped oMLX node (inference2, the node whose :8003
 * server is healthy at preflight) through the exact playback:
 *   preflight snapshots of BOTH nodes (their own SSH entrypoints) →
 *   cross-verified owner PID → exact stop → verified down → outage census leg
 *   under a real network capture (zero cloud) → exact restore → healthy:true.
 *
 * AC-2 proves the harness fails closed when stop or restore cannot be proven
 * from real state: omitted steps, fake no-op stops, and ambiguous ownership
 * all yield playback_status:failed with an explicit fail-closed reason and no
 * green checks. Fixtures only — no infrastructure action.
 *
 * NEGATIVE CONTROLS (would fail if):
 * - the real stop were replaced with a fake no-op (validator refuses records
 *   whose stop command does not target the captured owner PID or whose down
 *   state was never verified)
 * - the restore step were deleted from the fixture (harness refuses to pass)
 * - ownership were ambiguous (zero green results)
 * - a cloud request escaped during the outage leg (capture counts real traffic)
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/service/infer-degraded-playback.test.ts -t "AC-1"
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ensureRedTestEnvironment,
  type OmlxNodeSnapshot,
  OmlxPlaybackFixtures,
  type OmlxPlaybackRecord,
  PLAYBACK_EVIDENCE_DIR,
  runScopedOmlxPlayback,
  validatePlaybackRecord,
} from '../mission-red.helpers';

const CLOUD_HOSTS = [
  'api.deepseek.com',
  'api.anthropic.com',
  'api.openai.com',
  'openrouter.ai',
] as const;

function writeSeededArtifact(name: string, body: unknown): string {
  mkdirSync(PLAYBACK_EVIDENCE_DIR, { recursive: true });
  const path = resolve(PLAYBACK_EVIDENCE_DIR, name);
  writeFileSync(path, `${JSON.stringify(body, null, 2)}\n`, 'utf8');
  return path;
}

let playback: OmlxPlaybackRecord;

beforeAll(async () => {
  // Throws when PLATFORM_IT !== '1' — fail closed, never skip-to-green.
  await ensureRedTestEnvironment();
}, 60_000);

describe('AC-1: live scoped oMLX stop-and-restore playback artifact', () => {
  beforeAll(async () => {
    playback = await runScopedOmlxPlayback({ scopedNode: 'inference2', label: 'AC-1' });
  }, 540_000);

  it('records exactly 2 node preflight snapshots from each node own SSH entrypoint', () => {
    expect(playback.preflight).toHaveLength(2);
    const nodes = playback.preflight.map((snapshot: OmlxNodeSnapshot) => snapshot.node);
    expect(nodes).toEqual(['inference1', 'inference2']);
    for (const snapshot of playback.preflight) {
      expect(snapshot.hostname).toMatch(/^inference\d\.local$/);
      expect(snapshot.capturedAt).toBeTruthy();
      expect(snapshot.rawScript).toContain('lsof');
      expect(snapshot.rawOutput).toContain('__HOST__');
    }
  });

  it('records exactly 1 cross-verified owner PID for the stopped service', () => {
    expect(playback.stop).not.toBeNull();
    const owner = playback.stop?.owner;
    expect(owner).not.toBeNull();
    expect(owner?.pid).toBeGreaterThan(0);
    expect(owner?.sources.length).toBeGreaterThanOrEqual(2);
    expect(owner?.ambiguityReason).toBeNull();
  });

  it('records the exact stop command and the exact restore command', () => {
    expect(playback.stop?.command).toMatch(/^kill \d+$/);
    expect(playback.stop?.verifiedDown).toBe(true);
    expect(playback.restore?.command).toBe('bash ~/start-omlx-node.sh');
    expect(playback.restore?.probe.exitCode).toBe(0);
  });

  it('returns healthy:true on the post-restore probe and the playback succeeds', () => {
    expect(playback.restore?.postRestoreHealth.healthy).toBe(true);
    expect(playback.restore?.postRestoreHealth.models.length).toBeGreaterThan(0);
    expect(playback.restore?.verifiedHealthy).toBe(true);
    expect(playback.playbackStatus).toBe('succeeded');
    expect(playback.failClosedReasons).toEqual([]);
    expect(playback.greenChecks.length).toBeGreaterThanOrEqual(4);
    writeSeededArtifact('AC-1-seeded-artifact.json', playback);
  });

  it('proves zero cloud requests during the outage leg via real network capture', () => {
    expect(playback.outageLeg).not.toBeNull();
    const rows = playback.outageLeg?.networkCaptureRows ?? [];
    expect(rows.length).toBeGreaterThan(0);
    for (const host of CLOUD_HOSTS) {
      expect(playback.outageLeg?.cloudHostHits[host] ?? 0).toBe(0);
    }
    expect(Object.keys(playback.outageLeg?.nonFleetHostHits ?? {})).toEqual([]);
  });

  it('observes per-role degraded census from real router state during the outage', () => {
    const census = playback.outageLeg?.census ?? [];
    const scoped = census.find((probe) => probe.node === playback.scopedNode);
    expect(scoped?.reachable).toBe(false);
    expect(scoped?.error).toBeTruthy();
    expect(playback.outageLeg?.routerModelsDuringOutage.reachable).toBe(true);
    expect(playback.outageLeg?.routerModelsDuringOutage.modelCount).toBeGreaterThan(0);
  });
});

describe('AC-2: harness fails closed when stop or restore cannot be proven', () => {
  it('yields playback_status:failed with an explicit reason when the stop is omitted', () => {
    const verdict = validatePlaybackRecord(OmlxPlaybackFixtures.omittedStop());
    expect(verdict.playbackStatus).toBe('failed');
    expect(verdict.failClosedReasons.some((reason) => /stop/i.test(reason))).toBe(true);
    expect(verdict.greenChecks).not.toContain('stop:exact-command-verified-down');
  });

  it('yields playback_status:failed when the restore step is deleted from the fixture', () => {
    const verdict = validatePlaybackRecord(OmlxPlaybackFixtures.omittedRestore());
    expect(verdict.playbackStatus).toBe('failed');
    expect(verdict.failClosedReasons.some((reason) => /restore/i.test(reason))).toBe(true);
    expect(verdict.greenChecks).not.toContain('restore:exact-command-healthy-true');
  });

  it('refuses a fake no-op stop: evidence assertions require a real verified down state', () => {
    const verdict = validatePlaybackRecord(OmlxPlaybackFixtures.fakeNoopStop());
    expect(verdict.playbackStatus).toBe('failed');
    expect(verdict.failClosedReasons.some((reason) => /fake|unproven stop/i.test(reason))).toBe(
      true
    );
  });

  it('records 0 green results and exactly 1 explicit fail-closed reason on ambiguous ownership', () => {
    const verdict = validatePlaybackRecord(OmlxPlaybackFixtures.ambiguousOwnership());
    expect(verdict.playbackStatus).toBe('failed');
    expect(verdict.greenChecks).toEqual([]);
    expect(verdict.failClosedReasons).toHaveLength(1);
    expect(verdict.failClosedReasons[0]).toMatch(/ambiguous/i);
    writeSeededArtifact('AC-2-seeded-artifact.json', {
      fixtures: {
        omittedStop: validatePlaybackRecord(OmlxPlaybackFixtures.omittedStop()),
        omittedRestore: validatePlaybackRecord(OmlxPlaybackFixtures.omittedRestore()),
        fakeNoopStop: validatePlaybackRecord(OmlxPlaybackFixtures.fakeNoopStop()),
        ambiguousOwnership: verdict,
      },
      note: 'incomplete playback records — none may ever emit playback_status:succeeded',
    });
  });

  it('never emits status:succeeded for an incomplete playback record', () => {
    for (const fixture of [
      OmlxPlaybackFixtures.omittedStop(),
      OmlxPlaybackFixtures.omittedRestore(),
      OmlxPlaybackFixtures.fakeNoopStop(),
      OmlxPlaybackFixtures.ambiguousOwnership(),
    ]) {
      expect(validatePlaybackRecord(fixture).playbackStatus).not.toBe('succeeded');
    }
  });
});
