/**
 * DOOR-006 — the one decision asked before every tool handler.
 *
 * Admission is default-deny: a tool is served only when the catalog names it
 * and the key's scopes hold its required scope. The decision is pure — no
 * clock, no I/O, no logging — and tool-name-free: it branches on the policy's
 * kind, never on a literal tool name. CFW-007 extends this same decision with
 * the production write lock after the scope check.
 */
import type { DoorClient } from './auth';
import type { AdmissionPolicy, DoorScope } from './catalog';
import { type DoorRefusal, refusal } from './errors';
import type { ReservedDenial } from './reserved-denials';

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
 * key's scopes cover is admitted.
 */
export function admit(client: DoorClient, policy: AdmissionPolicy): Admission {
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
  return { admitted: true };
}
