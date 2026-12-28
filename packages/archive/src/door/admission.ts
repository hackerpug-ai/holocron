/**
 * DOOR-006 — the one decision asked before every tool handler.
 *
 * Admission is default-deny: a tool is served only when the catalog names it
 * and the key's scopes hold its required scope. The decision is pure — no
 * clock, no I/O, no logging — and tool-name-free: it branches on the policy's
 * kind and on its `readOnlyHint`, never on a literal tool name. CFW-007 extends
 * this same decision with the production write lock after the scope check.
 */
import { ARCHIVE_READ_ONLY, type ArchiveState, archiveRefusal } from './archive-state';
import type { DoorClient } from './auth';
import type { AdmissionPolicy } from './catalog';
import { type DoorRefusal, refusal } from './errors';
import type { ReservedDenial } from './reserved-denials';

export { ARCHIVE_READ_ONLY };

/**
 * CFW-007 — the one `DOOR_MODE` value that pauses writes. Any other value, and
 * an absent var, leaves the door live: preview carries no `DOOR_MODE` on purpose.
 */
export const READ_ONLY_MODE = 'read-only';

/** A tool call's admission answer. A refused call runs no handler. */
export type Admission =
  | { readonly admitted: true }
  | { readonly admitted: false; readonly refusal: DoorRefusal };

/** True when the policy is the reserved denial rather than an executable row. */
export function isReservedPolicy(policy: AdmissionPolicy): policy is ReservedDenial {
  return 'kind' in policy && policy.kind === 'reserved';
}

/**
 * Scope and reserved denials always come first. Reads need no control state.
 * A write needs a known live archive before the deployment lock can decide.
 */
export function admit(
  client: DoorClient,
  policy: AdmissionPolicy,
  doorMode?: string,
  state: ArchiveState = 'unknown'
): Admission {
  if (!client.scopes.includes(policy.scope)) {
    return {
      admitted: false,
      refusal: refusal(
        'KEY_SCOPE_MISSING',
        `Client ${client.name} lacks the scope ${policy.scope}, which ${policy.name} requires.`,
        `holo clients issue ${client.name} --scopes ${[...client.scopes, policy.scope].join(',')}`
      ),
    };
  }
  if (isReservedPolicy(policy)) {
    return { admitted: false, refusal: policy.unavailable };
  }
  if (policy.annotations.readOnlyHint) return { admitted: true };
  if (state !== 'live') {
    return { admitted: false, refusal: archiveRefusal(state) };
  }
  if (doorMode === READ_ONLY_MODE) {
    return {
      admitted: false,
      refusal: refusal(
        ARCHIVE_READ_ONLY,
        'The archive is not live yet: writes are paused until the cutover switch is flipped.',
        'Read documents and run key checks as usual; retry this write once the archive is live.'
      ),
    };
  }
  return { admitted: true };
}
