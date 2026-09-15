// The BFF root router (SHELL07-008). Consumed by the /api/trpc fetch-adapter
// mount (app/api/trpc/[trpc]/route.ts) and re-exported as a type for the
// client side (SHELL07-010's AppRouter). Every branch is composed of
// protectedProcedure-only routers — the guard is structural (trpc.ts exports
// no publicProcedure), not per-procedure discipline.

import { trpc } from "../trpc";
import { deviceRouter } from "./device";
import { documentsRouter } from "./documents";

export const appRouter = trpc.router({
  device: deviceRouter,
  documents: documentsRouter,
});

export type AppRouter = typeof appRouter;
