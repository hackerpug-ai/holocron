/**
 * DOOR-006 — the door's one reserved refusal.
 *
 * `delete_document` is a name the door must answer truthfully without ever
 * implementing deletion. This module owns the one immutable policy: the single
 * reserved name, the scope a real deletion tool would require, and the truthful
 * unavailable refusal. Nothing here reads content, D1 or R2, and nothing here
 * imports a tool. The callback in `endpoint.ts` returns this metadata and
 * nothing else.
 *
 * The reserved name is never advertised as an available tool and is never an
 * eighth executable catalog row: it is a denial-only registration whose only
 * possible result is a named refusal.
 */
import type { DoorRefusal } from './errors';

/** The one name the door reserves without implementing. */
export const RESERVED_TOOL_NAME = 'delete_document';

/** The scope a real deletion tool would require. A refusal names it. */
export const RESERVED_TOOL_SCOPE = 'archive:write';

/** What a holder of the scope is told: the capability does not exist. */
export const RESERVED_TOOL_UNAVAILABLE: DoorRefusal = Object.freeze({
  code: 'TOOL_UNAVAILABLE',
  message: 'Document deletion is not available at this door.',
  action: 'No action is possible: the door serves reads and saves only.',
});

/** One reserved policy: its kind, its name, its scope, and its truthful refusal. */
export type ReservedDenial = {
  readonly kind: 'reserved';
  readonly name: typeof RESERVED_TOOL_NAME;
  readonly scope: typeof RESERVED_TOOL_SCOPE;
  readonly unavailable: DoorRefusal;
};

/** The one reserved policy. Deeply immutable: the object and its refusal are frozen. */
export const RESERVED_DENIAL: ReservedDenial = Object.freeze({
  kind: 'reserved' as const,
  name: RESERVED_TOOL_NAME,
  scope: RESERVED_TOOL_SCOPE,
  unavailable: RESERVED_TOOL_UNAVAILABLE,
});
