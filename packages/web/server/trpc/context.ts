import "server-only";

// The tRPC request context (SHELL07-006): resolves the real BetterAuth
// session from the incoming Request against SHELL07-001's lazy auth
// singleton (lib/auth.ts) — never re-instantiates BetterAuth here.
//
// Fail-closed boundary (CAP-AUTH-03): a getSession throw or an invalid
// cookie resolves `session: null` — never a thrown error out of
// createContext and never a truthy swallowed-error context.

import { getAuth } from "../../lib/auth";

/**
 * The raw BetterAuth getSession bundle, derived from the real singleton's
 * API — no hand-written session shape.
 */
type AuthSessionBundle = Awaited<
  ReturnType<ReturnType<typeof getAuth>["api"]["getSession"]>
>;

type SessionRow = NonNullable<AuthSessionBundle>["session"];
type UserRow = NonNullable<AuthSessionBundle>["user"];

/**
 * The full session view: the session row with its user row attached.
 * (getSession returns the user as a sibling of the session row — and the
 * cookie-cache path nests it — so createContext composes the two into one
 * deterministic shape.)
 */
export type TrpcSession = SessionRow & { user: UserRow };
export type TrpcUser = UserRow;

export interface TrpcContext {
  /** The resolved BetterAuth session, or null when absent/invalid. */
  session: TrpcSession | null;
  /** The session's user row, or null exactly when session is null. */
  user: TrpcUser | null;
}

/**
 * Builds the tRPC context for one request. Reads the Workers bindings lazily
 * (through getAuth's singleton) inside the call body — importing this module
 * never touches the runtime env.
 */
export async function createContext(req: Request): Promise<TrpcContext> {
  let session: TrpcSession | null = null;
  try {
    const bundle = await getAuth().api.getSession({ headers: req.headers });
    session = bundle ? { ...bundle.session, user: bundle.user } : null;
  } catch {
    session = null;
  }
  return { session, user: session?.user ?? null };
}
