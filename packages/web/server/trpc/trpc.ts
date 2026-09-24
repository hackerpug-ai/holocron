// The tRPC builder for the operator BFF (SHELL07-006).
//
// Module surface is protected-only BY CONSTRUCTION (CAP-AUTH-03): this file
// exports the `trpc` builder and `protectedProcedure` — deliberately NO
// `publicProcedure`, so no procedure in any router can skip the session
// guard. Importing this module never touches Workers bindings: the only
// runtime-env read lives in createContext's call body (server/trpc/context.ts,
// lib/auth.ts env.server.ts:40 discipline).

import { initTRPC, TRPCError } from "@trpc/server";
import { trpcJsonEnvelope } from "../../lib/trpc/transformer";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: trpcJsonEnvelope,
  errorFormatter({ shape }) {
    // Client-facing shape carries only the JSON-RPC error fields: no stack
    // trace, no device diagnostic fields (anything else on shape.data —
    // e.g. a zodError payload — is dropped by not spreading it).
    return {
      message: shape.message,
      code: shape.code,
      data: {
        code: shape.data.code,
        httpStatus: shape.data.httpStatus,
        path: shape.data.path,
      },
    };
  },
});

export const trpc = t;

/**
 * The only procedure entry point. Rejects with UNAUTHORIZED (HTTP 401)
 * before any resolver work when the context carries no session, and narrows
 * the context to the non-null session/user for the resolver.
 */
export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (ctx.session === null || ctx.user === null) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({
    ctx: { session: ctx.session, user: ctx.user },
  });
});
