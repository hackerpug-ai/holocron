/**
 * DOOR-006 — the one decision asked before every tool handler.
 *
 * Admission is default-deny: a tool is served only when the catalog names it
 * and the key's scopes hold its required scope. The decision is pure — no
 * clock, no I/O, no logging — and tool-name-free: it branches on the policy's
 * kind and on its `readOnlyHint`, never on a literal tool name. CFW-007 extends
 * this same decision with the production write lock after the scope check.
 */
import type { DoorClient } from './auth';
import type { AdmissionPolicy, DoorScope } from './catalog';
import { type DoorRefusal, refusal } from './errors';
import type { ReservedDenial } from './reserved-denials';

/**
 * CFW-007 — the refusal code the production write pause answers with. CAP-CUT-01
 * reuses the same code for its write-block and its rollback pause, so one name
 * covers "the archive is not taking writes right now" wherever it is asked.
 */
export const ARCHIVE_READ_ONLY = 'ARCHIVE_READ_ONLY';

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

/** The scope a policy requires. Both policy kinds carry one. */
export function requiredScope(policy: AdmissionPolicy): DoorScope {
  return policy.scope;
}

/**
 * The one decision rule. Missing-scope refusal comes first for every policy
 * kind; an admitted reserved policy still ends in its truthful unavailable
 * refusal, so no reserved call can ever succeed. An executable row that the
 * key's scopes cover is then refused when the door is paused in
 * `DOOR_MODE=read-only` and the row declares `readOnlyHint: false` — the
 * production write lock. Every other covered row is admitted, so reads and key
 * checks are never refused by the pause.
 *
 * The write lock keys on the row's own `readOnlyHint`, never on a list of tool
 * names, so a write tool added to the catalog later is locked with no further
 * edit. `doorMode` is the Worker's `DOOR_MODE` var; absent means the door is
 * live.
 */
export function admit(client: DoorClient, policy: AdmissionPolicy, doorMode?: string): Admission {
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
  if (doorMode === READ_ONLY_MODE && policy.annotations.readOnlyHint === false) {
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
