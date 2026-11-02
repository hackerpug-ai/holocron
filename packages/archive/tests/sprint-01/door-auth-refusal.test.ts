/**
 * DOOR-005 — the revoked-key refusal is built from the row alone.
 *
 * The door's decision is one exported pure function: it takes the row a
 * `client_keys` SELECT returned, or `null`, and returns the refusal or the
 * admitted client. This file calls that function directly, with no Worker, no
 * D1 and no clock, because turning a row into a decision is pure logic.
 *
 * The fixture's row is `bound-a`, revoked at `2026-03-02T01:30:00.000Z`. That
 * instant is 2026-03-01 in Los Angeles and 2026-03-02 in UTC, so the process
 * time zone is set to `America/Los_Angeles` here: a refusal that read a local
 * clock or formatted a local date would answer `2026-03-01`, and this file
 * would fail by name.
 *
 * A revoked row can only be produced by the real `holo clients revoke`, which
 * lands in DOOR-008, so the integration proof of this branch is DOOR-008's flow
 * `FLOW-CLIENT01-revoke-propagation-bound` — exactly as the task's
 * UNIT_TEST_JUSTIFIED note records.
 */
import { describe, expect, it } from 'vitest';
import { type ClientRow, decide } from '../../src/door/auth';

/** The instant the fixture names: 2026-03-01 in Los Angeles, 2026-03-02 in UTC. */
const REVOKED_AT = '2026-03-02T01:30:00.000Z';

/** The revoked client row, in the shape a `client_keys` SELECT returns. */
function revokedRow(): ClientRow {
  return {
    clientId: '2f1c6a9e-4b7d-4f0a-9d3e-8a5b1c0d7e42',
    name: 'bound-a',
    scopes: ['archive:read'],
    revoked_at: REVOKED_AT,
  };
}

/** Runs `call` with the process time zone pinned, then restores it. */
function inLosAngeles<T>(call: () => T): T {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    return call();
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}

describe('DOOR-005 — the refusal for a revoked row', () => {
  it('DOOR-005-REVOKED-REFUSAL names the client, its UTC date and the re-issue command', () => {
    const decision = inLosAngeles(() => decide(revokedRow()));
    console.log(`[DOOR-005] revoked decision -> ${JSON.stringify(decision)}`);

    expect(decision.admitted, 'a revoked row is never admitted').toBe(false);
    if (decision.admitted) throw new Error('unreachable: the revoked row was admitted');

    expect(decision.status, 'the refusal is an HTTP 401').toBe(401);
    expect(decision.code, 'the refusal names the revocation').toBe('KEY_REVOKED');
    expect(decision.message.length, 'the message is not empty').toBeGreaterThan(0);
    expect(decision.message, 'the message names the client').toContain('bound-a');
    expect(decision.message, 'the message states the revoked date in UTC').toContain(
      '2026-03-02 UTC'
    );
    expect(decision.message, 'the local date never appears').not.toContain('2026-03-01');
    expect(decision.action, 'the action is the re-issue command').toContain(
      'holo clients issue bound-a --scopes'
    );
    expect(decision.action, 'the action carries the scope list').toContain('archive:read');

    // The same row, active: admitted by name with its scopes. Nothing about the
    // refusal may survive into an admitted decision.
    const active = inLosAngeles(() => decide({ ...revokedRow(), revoked_at: null }));
    console.log(`[DOOR-005] active decision -> ${JSON.stringify(active)}`);

    expect(active.admitted, 'an active row is admitted').toBe(true);
    if (!active.admitted) throw new Error('unreachable: the active row was refused');
    expect(active.client.name, 'the admitted client is named').toBe('bound-a');
    expect(active.client.scopes, 'the admitted client carries its scopes').toEqual([
      'archive:read',
    ]);
    expect(active.client.clientId, 'the admitted client carries its id').toBe(
      '2f1c6a9e-4b7d-4f0a-9d3e-8a5b1c0d7e42'
    );

    // No row at all: KEY_UNKNOWN, never KEY_REVOKED.
    const missing = inLosAngeles(() => decide(null));
    console.log(`[DOOR-005] no-row decision -> ${JSON.stringify(missing)}`);

    expect(missing.admitted, 'no row is never admitted').toBe(false);
    if (missing.admitted) throw new Error('unreachable: a missing row was admitted');
    expect(missing.status, 'the unknown-key refusal is an HTTP 401').toBe(401);
    expect(missing.code, 'no row is KEY_UNKNOWN, never KEY_REVOKED').toBe('KEY_UNKNOWN');
    expect(missing.message.length, 'the unknown-key message is not empty').toBeGreaterThan(0);
    expect(missing.action.length, 'the unknown-key action is not empty').toBeGreaterThan(0);
  });
});
