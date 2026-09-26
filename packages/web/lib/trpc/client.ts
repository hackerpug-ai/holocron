// The operator client island's tRPC client (SHELL07-010). The link chain
// terminates in httpBatchStreamLink from day one (AGENTS.md:133 — the BFF
// streams; `chat.stream` in a later sprint needs no client rewiring).
// Same-origin `/api/trpc`: the browser attaches the better-auth session
// cookies itself, and the mount's allowMethodOverride accepts the POSTs.
//
// `AppRouter` is a TYPE-only import — the router module is server-only by
// its "server-only" import chain, and the type is erased at the boundary.

import { createTRPCClient, httpBatchStreamLink } from "@trpc/client";
// TYPE-only edge, erased at the build boundary — no server code reaches this
// bundle; the suppression is line-scoped to that fact.
// fallow-ignore-next-line boundary-violation
import type { AppRouter } from "@/server/trpc/routers/_app";
import { trpcJsonEnvelope } from "./transformer";

/**
 * The one library list input, shared by the server prefetch and the client
 * infinite query so the hydrated cache key and the useSuspenseInfiniteQuery
 * key are the SAME key (LIB13-001: the device's keyset cursor pages past
 * this 50-row page through the explicit Show more; the page size holds).
 */
export const LIBRARY_LIST_INPUT = { limit: 50 } as const;

/**
 * The one archive-wide public-count input (LIB13-002): a second
 * documents.list query — `limit: 1` rows are irrelevant, `totalCount` is
 * the device's own world-wide count(*) under `is_public` — shared
 * byte-identically by the server page's prefetch and both library islands
 * so the hydrated key IS the client key. It carries NO chip and NO query:
 * the count is world-wide on every Library view, never scoped to the
 * active filters.
 */
export const LIBRARY_PUBLIC_COUNT_INPUT = {
  limit: 1,
  filters: { isPublic: true },
} as const;

export const trpcClient = createTRPCClient<AppRouter>({
  links: [
    httpBatchStreamLink({
      url: "/api/trpc",
      transformer: trpcJsonEnvelope,
    }),
  ],
});
