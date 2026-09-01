/**
 * PLATFORM-REQLOG — pure gate/path resolution for the origin request-log channel.
 *
 * UNIT_TEST_JUSTIFIED: parse/resolve logic with zero I/O; the request-recording
 * behavior itself is covered by the real-subprocess integration suite
 * (tests/integration/service/platform-reqlog-origin-channel.test.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ORIGIN_REQUEST_LOG_PATH,
  formatOriginRequestRecord,
  type OriginRequestRecord,
  resolveOriginRequestLogGate,
} from '../../src/http/origin-request-log';

describe('PLATFORM-REQLOG origin request-log gate (pure resolution)', () => {
  it('is OFF by default (env unset / empty)', () => {
    expect(resolveOriginRequestLogGate({}).enabled).toBe(false);
    expect(resolveOriginRequestLogGate({ HOLO_ORIGIN_REQUEST_LOG: '' }).enabled).toBe(false);
  });

  it('is OFF for explicit falsy values', () => {
    expect(resolveOriginRequestLogGate({ HOLO_ORIGIN_REQUEST_LOG: '0' }).enabled).toBe(false);
    expect(resolveOriginRequestLogGate({ HOLO_ORIGIN_REQUEST_LOG: 'false' }).enabled).toBe(false);
    expect(resolveOriginRequestLogGate({ HOLO_ORIGIN_REQUEST_LOG: 'FALSE' }).enabled).toBe(false);
  });

  it('is ON for truthy values, including unknown truthy strings', () => {
    expect(resolveOriginRequestLogGate({ HOLO_ORIGIN_REQUEST_LOG: '1' }).enabled).toBe(true);
    expect(resolveOriginRequestLogGate({ HOLO_ORIGIN_REQUEST_LOG: 'true' }).enabled).toBe(true);
    expect(resolveOriginRequestLogGate({ HOLO_ORIGIN_REQUEST_LOG: 'on' }).enabled).toBe(true);
    expect(resolveOriginRequestLogGate({ HOLO_ORIGIN_REQUEST_LOG: 'yes' }).enabled).toBe(true);
  });

  it('defaults the target to the verifier channel-A path (packages/platform/.origin-request-log.jsonl)', () => {
    const gate = resolveOriginRequestLogGate({ HOLO_ORIGIN_REQUEST_LOG: '1' });
    expect(gate.enabled).toBe(true);
    expect(gate.path).toBe(DEFAULT_ORIGIN_REQUEST_LOG_PATH);
    expect(gate.path.endsWith('packages/platform/.origin-request-log.jsonl')).toBe(true);
  });

  it('prefers HOLO_ORIGIN_REQUEST_LOG_PATH, then VERIFY_ORIGIN_REQUEST_LOG, then the default', () => {
    const both = resolveOriginRequestLogGate({
      HOLO_ORIGIN_REQUEST_LOG: '1',
      VERIFY_ORIGIN_REQUEST_LOG: '/tmp/verifier.jsonl',
      HOLO_ORIGIN_REQUEST_LOG_PATH: '/tmp/platform.jsonl',
    });
    expect(both.path).toBe('/tmp/platform.jsonl');

    const verifierOnly = resolveOriginRequestLogGate({
      HOLO_ORIGIN_REQUEST_LOG: '1',
      VERIFY_ORIGIN_REQUEST_LOG: '/tmp/verifier.jsonl',
    });
    expect(verifierOnly.path).toBe('/tmp/verifier.jsonl');
  });

  it('resolves relative paths to absolute paths', () => {
    const gate = resolveOriginRequestLogGate({
      HOLO_ORIGIN_REQUEST_LOG: '1',
      HOLO_ORIGIN_REQUEST_LOG_PATH: 'relative/run.jsonl',
    });
    expect(gate.path.startsWith('/')).toBe(true);
    expect(gate.path.endsWith('relative/run.jsonl')).toBe(true);
  });

  it('serializes an article record that mentions the /article/ path (verifier countArticleLines contract)', () => {
    const record: OriginRequestRecord = {
      kind: 'article',
      ts: '2026-09-01T00:00:00.000Z',
      pid: 4242,
      method: 'GET',
      path: '/article/share-e2e-plain',
      shareToken: 'share-e2e-plain',
      outcome: 200,
    };
    const line = formatOriginRequestRecord(record);
    expect(line.includes('/article/')).toBe(true);
    const parsed = JSON.parse(line) as Record<string, unknown>;
    expect(parsed.kind).toBe('article');
    expect(parsed.ts).toBe('2026-09-01T00:00:00.000Z');
    expect(parsed.pid).toBe(4242);
    expect(parsed.shareToken).toBe('share-e2e-plain');
    expect(parsed.outcome).toBe(200);
  });

  it('serializes an asset record with kind:"asset" that still mentions the /article/ path (FIX-ASSET-REQLOG)', () => {
    const record: OriginRequestRecord = {
      kind: 'asset',
      ts: '2026-09-01T00:00:00.000Z',
      pid: 4242,
      method: 'GET',
      path: '/article/share-e2e-figures/assets/018f0000-0000-7000-8000-000000000001',
      shareToken: 'share-e2e-figures',
      outcome: 200,
      fileObjectId: '018f0000-0000-7000-8000-000000000001',
    };
    const line = formatOriginRequestRecord(record);
    // The verbatim asset path contains /article/, so the verifier's
    // countArticleLines() byte-mark window still counts asset lines.
    expect(line.includes('/article/')).toBe(true);
    expect(line.includes('/assets/')).toBe(true);
    const parsed = JSON.parse(line) as Record<string, unknown>;
    expect(parsed.kind).toBe('asset');
    expect(parsed.fileObjectId).toBe('018f0000-0000-7000-8000-000000000001');
    expect(parsed.shareToken).toBe('share-e2e-figures');
    expect(parsed.outcome).toBe(200);
  });

  it('escapes hostile share tokens so the JSONL channel stays line-oriented', () => {
    const line = formatOriginRequestRecord({
      kind: 'article',
      ts: '2026-09-01T00:00:00.000Z',
      pid: 1,
      method: 'GET',
      path: '/article/x"y\nz',
      shareToken: 'x"y\nz',
      outcome: 404,
    });
    expect(line.split('\n')).toHaveLength(1);
    expect(() => JSON.parse(line)).not.toThrow();
  });
});
