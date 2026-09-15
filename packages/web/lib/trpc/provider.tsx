"use client";

// The client island's typed provider pair (SHELL07-010): TRPCProvider (the
// trpc context + query-options proxy) and useTRPC (the typed procedure
// proxy). Mounted ONLY by the (app) layout's authenticated branch — the
// (public) reader group never mounts this island and issues zero /api/trpc
// requests.

import { createTRPCContext } from "@trpc/tanstack-react-query";

// TYPE-only edge, erased at the build boundary — no server code reaches this
// bundle; the suppression is line-scoped to that fact.
// fallow-ignore-next-line boundary-violation
import type { AppRouter } from "@/server/trpc/routers/_app";

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();
