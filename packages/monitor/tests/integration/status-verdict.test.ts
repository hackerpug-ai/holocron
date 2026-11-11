/**
 * MON-004 — the status script's own decisions, pinned without spawning wrangler.
 *
 * `scripts/status.mjs` exists to answer one question — "is the watch alive?" — and
 * it answers it in two pure steps: `configurationOf` decides whether the monitor
 * is configured at all, and `verdictOf` turns those facts into ALIVE, SILENT or
 * UNCONFIGURED. Every other function in the file only reads wrangler and prints.
 *
 * Until this file existed, both rules were exercised only through a live D1, so a
 * change to the precedence between a stale probe and an overdue heartbeat (or to
 * the blocking-secret list) could ship with nothing failing. These cases call the
 * exported functions directly: no wrangler, no database, no clock.
 *
 * The expectations are the script's current behavior, not an aspiration: the
 * precedence pinned here — UNCONFIGURED beats both silences, an overdue heartbeat
 * is silent even when a probe just landed, a stale probe is silent even when the
 * heartbeat is current — is the contract its header comment states.
 */
import { describe, expect, it } from 'vitest';
// `status.mjs` is plain JavaScript with no types of its own; the repo compiles
// JavaScript (`allowJs`) so the imports resolve to the real module's inferred
// shape and importing it runs nothing: the command only runs at the entry point.
import { configurationOf, parseDuration, verdictOf } from '../../scripts/status.mjs';

/** A fixed clock: every case below is a fact about arithmetic, not about today. */
const NOW = Date.UTC(2026, 10, 10, 15, 0, 0);

/** A heartbeat row as `readRows` returns it. */
const heartbeat = (overrides: Record<string, unknown> = {}) => ({
  at: NOW - 60_000,
  expected_every_s: 60,
  ...overrides,
});

describe('verdictOf', () => {
  it('ALIVE for a fresh probe with no heartbeat row', () => {
    const verdict = verdictOf({
      unconfigured: false,
      missing: [],
      lastProbeAt: NOW - 30_000,
      lastHeartbeat: undefined,
      now: NOW,
    });

    expect(verdict).toEqual({ verdict: 'ALIVE', exit: 0 });
  });

  it('SILENT with reason probe for a heartbeat 1 minute old beside a probe 130 s old', () => {
    const verdict = verdictOf({
      unconfigured: false,
      missing: [],
      lastProbeAt: NOW - 130_000,
      lastHeartbeat: heartbeat(),
      now: NOW,
    });

    expect(verdict).toEqual({
      verdict: 'SILENT',
      reason: 'probe',
      lastProbeAt: NOW - 130_000,
      exit: 1,
    });
  });

  it('SILENT with reason heartbeat for an overdue heartbeat beside a fresh probe', () => {
    const overdue = heartbeat({ at: NOW - 300_000, expected_every_s: 60 });

    const verdict = verdictOf({
      unconfigured: false,
      missing: [],
      lastProbeAt: NOW - 10_000,
      lastHeartbeat: overdue,
      now: NOW,
    });

    expect(verdict).toEqual({
      verdict: 'SILENT',
      reason: 'heartbeat',
      lastHeartbeatAt: NOW - 300_000,
      exit: 1,
    });
  });

  it('UNCONFIGURED beats both a stale probe and an overdue heartbeat', () => {
    const verdict = verdictOf({
      unconfigured: true,
      missing: ['ALERT_WEBHOOK_URL', 'CANARY_URL'],
      lastProbeAt: NOW - 600_000,
      lastHeartbeat: heartbeat({ at: NOW - 600_000 }),
      now: NOW,
    });

    expect(verdict).toEqual({
      verdict: 'UNCONFIGURED',
      missing: ['ALERT_WEBHOOK_URL', 'CANARY_URL'],
      exit: 1,
    });
  });

  it('never calls a heartbeat overdue when expected_every_s is 0', () => {
    const verdict = verdictOf({
      unconfigured: false,
      missing: [],
      lastProbeAt: NOW - 10_000,
      lastHeartbeat: heartbeat({ at: NOW - 3_600_000, expected_every_s: 0 }),
      now: NOW,
    });

    expect(verdict).toEqual({ verdict: 'ALIVE', exit: 0 });
  });

  it('never calls a heartbeat overdue when expected_every_s is absent', () => {
    const verdict = verdictOf({
      unconfigured: false,
      missing: [],
      lastProbeAt: NOW - 10_000,
      lastHeartbeat: { at: NOW - 3_600_000 },
      now: NOW,
    });

    expect(verdict).toEqual({ verdict: 'ALIVE', exit: 0 });
  });
});

describe('configurationOf', () => {
  it('is unconfigured when both blocking secrets are gone', () => {
    const configuration = configurationOf({
      secretNames: ['DOOR_PROBE_KEY'],
      rows: [
        { target: 'pages', class: 'ok' },
        { target: 'door', class: 'ok' },
      ],
    });

    expect(configuration).toEqual({
      unconfigured: true,
      missing: ['ALERT_WEBHOOK_URL', 'CANARY_URL'],
    });
  });

  it('is configured on a door-only gap, naming the door key as the missing one', () => {
    const configuration = configurationOf({
      secretNames: ['ALERT_WEBHOOK_URL', 'CANARY_URL'],
      rows: [
        { target: 'pages', class: 'ok' },
        { target: 'door', class: 'unconfigured' },
      ],
    });

    expect(configuration).toEqual({ unconfigured: false, missing: ['DOOR_PROBE_KEY'] });
  });

  it('is unconfigured when the pages probe recorded unconfigured and the door is ok', () => {
    const configuration = configurationOf({
      secretNames: ['ALERT_WEBHOOK_URL', 'CANARY_URL', 'DOOR_PROBE_KEY'],
      rows: [
        { target: 'pages', class: 'unconfigured' },
        { target: 'door', class: 'ok' },
      ],
    });

    expect(configuration).toEqual({ unconfigured: true, missing: [] });
  });

  it('is unconfigured when every target recorded unconfigured', () => {
    const configuration = configurationOf({
      secretNames: ['ALERT_WEBHOOK_URL', 'CANARY_URL', 'DOOR_PROBE_KEY'],
      rows: [
        { target: 'pages', class: 'unconfigured' },
        { target: 'door', class: 'unconfigured' },
      ],
    });

    expect(configuration).toEqual({ unconfigured: true, missing: [] });
  });

  it('is configured when every secret is installed and every probe is ok', () => {
    const configuration = configurationOf({
      secretNames: ['ALERT_WEBHOOK_URL', 'CANARY_URL', 'DOOR_PROBE_KEY'],
      rows: [
        { target: 'pages', class: 'ok' },
        { target: 'door', class: 'ok' },
      ],
    });

    expect(configuration).toEqual({ unconfigured: false, missing: [] });
  });

  it('names the missing secrets from the probe details when the secret list cannot be read', () => {
    const configuration = configurationOf({
      secretNames: null,
      rows: [
        { target: 'pages', class: 'unconfigured', detail: 'CANARY_URL is not installed' },
        { target: 'door', class: 'ok' },
      ],
    });

    expect(configuration).toEqual({ unconfigured: true, missing: ['CANARY_URL'] });
  });
});

describe('parseDuration', () => {
  it('reads each unit as its milliseconds', () => {
    expect(parseDuration('30s')).toBe(30_000);
    expect(parseDuration('30m')).toBe(1_800_000);
    expect(parseDuration('24h')).toBe(86_400_000);
    expect(parseDuration('7d')).toBe(604_800_000);
  });

  it('is null for anything that is not <number><s|m|h|d>', () => {
    expect(parseDuration('30x')).toBeNull();
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('m30')).toBeNull();
  });
});
