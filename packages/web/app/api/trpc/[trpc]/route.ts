// `/api/trpc/[trpc]` — the tRPC fetch-adapter mount (SHELL07-008). This is
// the only adapter valid on Workers: `fetchRequestHandler` speaks native
// Request/Response (the Next 16 route-handler convention, verified against
// node_modules/next/dist/docs route-handlers — native `Request` in, native
// `Response` out, no caching of mutating/POST handlers by default).
//
// The handler is lazy per request: the router and context resolve bindings
// only inside the call body (context.ts / env.server.ts discipline), so the
// module import never touches workerd env.

import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import { createContext } from "../../../../server/trpc/context";
import { appRouter } from "../../../../server/trpc/routers/_app";

async function handle(request: Request): Promise<Response> {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req: request,
    router: appRouter,
    createContext: ({ req }) => createContext(req),
    // The BFF wire is POST-for-everything (04-api-design.md's curl-able
    // POSTs; tRPC queries default to GET-only). This skips ONLY the
    // method-shape check — procedures still resolve by their declared type,
    // and protectedProcedure guards every path regardless of method.
    allowMethodOverride: true,
    // LIB11-001: every response this handler builds — success, refusal,
    // not-found, unregistered path, batch stream, device failure — is
    // session-derived traffic and is cached nowhere: exactly one
    // `Cache-Control: private, no-store` value, appended by resolveResponse
    // onto each built response (caught errors included). tRPC answers HEAD
    // with a bodyless 204 before responseMeta runs, which carries no data.
    responseMeta: () => ({
      headers: new Headers([["cache-control", "private, no-store"]]),
    }),
  });
}

export { handle as GET, handle as POST };
