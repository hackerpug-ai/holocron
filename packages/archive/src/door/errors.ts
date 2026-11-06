/**
 * DOOR-004 — the door's refusal envelope.
 *
 * An expected failure is never a thrown error and never a bare 500: it is an
 * MCP tool result with `isError: true` whose single text item is one JSON object
 * of `{code, message, action}`. `code` is the stable machine name
 * (`KEY_SCOPE_MISSING`, `TOOL_UNAVAILABLE`, …), `message` states what happened,
 * and `action` states what the caller can do about it.
 *
 * This module is deliberately free of SDK imports and of runtime state so every
 * tool handler and every transport path can share the one refusal shape.
 */

/** The refusal envelope every expected tool failure carries. */
export type DoorRefusal = {
  readonly code: string;
  readonly message: string;
  readonly action: string;
};

/** One text item of an MCP tool result. */
export type DoorTextContent = {
  readonly type: 'text';
  readonly text: string;
};

/** The `isError: true` tool result a refusal is delivered as. */
export type DoorToolFailure = {
  readonly isError: true;
  readonly content: DoorTextContent[];
};

/**
 * Builds one refusal. The three fields are all required on purpose: a refusal
 * that does not say what the caller can do next is not an answer.
 */
export function refusal(code: string, message: string, action: string): DoorRefusal {
  return { code, message, action };
}

/**
 * Delivers a refusal as an MCP tool result. The envelope is serialized as the
 * one text item so a client that reads `content` (and a client that only reads
 * `isError`) both see the same named failure.
 */
export function toolFailure(refused: DoorRefusal): DoorToolFailure {
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(refused) }],
  };
}

/** A refusal's text, as the door states every expected failure. */
export function namedRefusal(code: string, message: string, action: string): unknown {
  return toolFailure(refusal(code, message, action));
}
