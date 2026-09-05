/**
 * FUL-INFRA-009 — Final live playback gate.
 *
 * Runs the FULL live oMLX stop-and-restore playback once against the scoped
 * healthy node and persists the final evidence artifact a reviewer can replay:
 *   .tmp/FUL-INFRA-009/fulcrum-live-playback.json
 *
 * The artifact records the exact preflight snapshots for BOTH nodes (each via
 * its own SSH entrypoint), the cross-verified owner PID, the exact stop and
 * restore commands, the outage-leg census under a real network capture, and
 * the post-restore health. Every node's final real state is recorded as-is —
 * pre-existing downtime is captured truthfully, never repaired silently and
 * never faked as healthy.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-live-playback.test.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ensureRedTestEnvironment,
  type OmlxPlaybackRecord,
  PLAYBACK_EVIDENCE_DIR,
  runScopedOmlxPlayback,
} from './mission-red.helpers';

let playback: OmlxPlaybackRecord;

beforeAll(async () => {
  await ensureRedTestEnvironment(); // throws without PLATFORM_IT=1 — fail closed
  playback = await runScopedOmlxPlayback({ scopedNode: 'inference2', label: 'final-gate' });
}, 540_000);

describe('FUL-INFRA-009 final live playback gate', () => {
  it('completes the live stop-and-restore playback with zero fail-closed reasons', () => {
    expect(playback.playbackStatus).toBe('succeeded');
    expect(playback.failClosedReasons).toEqual([]);
    expect(playback.greenChecks.length).toBeGreaterThanOrEqual(4);
  });

  it('persists the replayable evidence artifact with exact commands and ownership', () => {
    const artifactPath = resolve(PLAYBACK_EVIDENCE_DIR, 'fulcrum-live-playback.json');
    expect(existsSync(artifactPath)).toBe(true);
    const artifact = JSON.parse(readFileSync(artifactPath, 'utf8')) as OmlxPlaybackRecord;
    expect(artifact.preflight).toHaveLength(2);
    expect(artifact.stop?.owner.pid).toBeGreaterThan(0);
    expect(artifact.stop?.command).toMatch(/^kill \d+$/);
    expect(artifact.restore?.command).toBe('bash ~/start-omlx-node.sh');
    expect(artifact.restore?.postRestoreHealth.healthy).toBe(true);
  });

  it('ends with the scoped node healthy and every node final state recorded truthfully', () => {
    expect(playback.finalNodeStates).toHaveLength(2);
    const scoped = playback.finalNodeStates.find((state) => state.node === playback.scopedNode);
    expect(scoped?.health.healthy).toBe(true);
    expect(playback.restore?.postRestoreHealth.healthy).toBe(true);
  });
});
