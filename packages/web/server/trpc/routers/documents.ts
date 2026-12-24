// The documents router (SHELL07-008): the BFF data path for the operator's
// library. Every procedure is protectedProcedure by construction — the trpc
// module exports no publicProcedure, so the session guard cannot be skipped
// anywhere in this tree (CAP-AUTH-03: the device round trip is never spent
// on a rejected caller).
//
// `list` (04-api-design.md:89-106): `{ limit 1-50 default 25, cursor
// nullish, filters }` in, `{ documents: DocumentRow[], nextCursor:
// string | null, totalCount, facets }` out. LIB10-004: the strict chip
// filters ARE forwarded (the sprint-07 'deliberately NOT forwarded' note is
// superseded — the device list_documents takes them since LIB10-001) and the
// answer carries the device's own filtered totalCount and the archive-wide
// facets verbatim. Zod validation runs BEFORE any device call, so an
// out-of-range limit or an unknown filter key performs zero `/mcp` round
// trips.
//
// `search` (04-api-design.md:77, CAP-BFF-04): `{ query 1-512, filters,
// limit 1-50 default 20 }` in, the device hybrid_search answer out — one
// per-request MCP client per search, `{query, limit, filters}` forwarded
// verbatim with `scope: 'documents'`, rows mapped 1:1 with no re-ranking,
// re-ordering, filtering, or merging. Writer is exclusive to list.
// Zod runs BEFORE the device hop: an over-512 or empty query, an unknown
// filter key, or a non-boolean isPublic performs zero `/mcp` round trips.
//
// `byId` (04-api-design.md:53-67, LIB11-001): `{ id: uuid }` STRICT in, the
// stored DocumentRecord out — ONE get_document hop through callDeviceTool.
// The strict uuid schema runs BEFORE the hop, so a malformed, traversal-
// shaped, or legacy id (documents_<suffix>) and any extra key are
// BAD_REQUEST with zero `/mcp` round trips. Only the device's exact bare
// null becomes NOT_FOUND 'This document is not in your archive' — an
// unregistered procedure also answers NOT_FOUND, so the calm literal is
// what separates them; every device failure keeps the sprint-08 taxonomy
// (never NOT_FOUND, never UNAUTHORIZED: a 404 means the archive holds no
// such document, a 401 means only the operator's own session is missing).
//
// `share` and `unshare`: `{ id: uuid }` STRICT in. share hops
// shareDocumentOnDevice once and returns that answer with the BFF-owned
// revocation bound beside it — the device string is spread through, never
// rebuilt. unshare hops unshareDocumentOnDevice once and returns the
// withdrawal. Zod runs BEFORE either hop. A device NOT_FOUND stays the
// calm archive sentence; every other device failure keeps the sprint-08
// taxonomy.

import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  fetchDocumentById,
  fetchDocumentList,
  fetchDocumentSearch,
  shareDocumentOnDevice,
  unshareDocumentOnDevice,
} from "../../device/mcp";
import { protectedProcedure, trpc } from "../trpc";

/**
 * LIB10-004: the common filters for list and search. Strict on
 * purpose — an unknown key (e.g. {tag:'x'}) or a mistyped value (e.g.
 * isPublic:'true') is BAD_REQUEST at this input, never a stripped-key 200
 * and never a device hop that answers BAD_GATEWAY for what the BFF should
 * have refused.
 */
const documentFiltersSchema = z
  .object({
    category: z.string().min(1).optional(),
    researchType: z.string().min(1).optional(),
    status: z.string().min(1).optional(),
    isPublic: z.boolean().optional(),
  })
  .strict();

const listFiltersSchema = documentFiltersSchema
  .extend({ writer: z.string().min(1).optional() })
  .default({});

/**
 * How long a withdrawn document can keep being served after unshare, in
 * seconds. Lockstep twin of packages/web/proxy.ts:157-158
 * (PUBLIC_CACHE_CONTROL and PUBLIC_CDN_CACHE_CONTROL). This is not the
 * 300s session cookie cache at packages/web/lib/auth.ts:114-120.
 */
const REVOCATION_SLA_SECONDS = 60;

export const documentsRouter = trpc.router({
  list: protectedProcedure
    .input(
      z.object({
        limit: z.number().int().min(1).max(50).default(25),
        cursor: z.string().nullish(),
        filters: listFiltersSchema,
      }),
    )
    .query(async ({ input }) => {
      return fetchDocumentList({
        limit: input.limit,
        cursor: input.cursor ?? null,
        filters: input.filters,
      });
    }),

  search: protectedProcedure
    .input(
      z.object({
        query: z.string().min(1).max(512),
        filters: documentFiltersSchema.default({}),
        limit: z.number().int().min(1).max(50).default(20),
      }),
    )
    .query(async ({ input }) => {
      return fetchDocumentSearch({
        query: input.query,
        limit: input.limit,
        filters: input.filters,
      });
    }),

  byId: protectedProcedure
    .input(z.object({ id: z.string().uuid() }).strict())
    .query(async ({ input }) => {
      const doc = await fetchDocumentById(input.id);
      if (!doc) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "This document is not in your archive",
        });
      }
      return doc;
    }),

  share: protectedProcedure
    .input(z.object({ id: z.string().uuid() }).strict())
    .output(
      z.object({
        documentId: z.string(),
        isPublic: z.literal(true),
        shareToken: z.string(),
        shareUrl: z.string(),
        revocationSlaSeconds: z.literal(REVOCATION_SLA_SECONDS),
      }),
    )
    .mutation(async ({ input }) => {
      const result = await shareDocumentOnDevice(input.id);
      return { ...result, revocationSlaSeconds: REVOCATION_SLA_SECONDS };
    }),

  unshare: protectedProcedure
    .input(z.object({ id: z.string().uuid() }).strict())
    .output(
      z.object({
        documentId: z.string(),
        isPublic: z.literal(false),
        revocationSlaSeconds: z.literal(REVOCATION_SLA_SECONDS),
      }),
    )
    .mutation(async ({ input }) => {
      const result = await unshareDocumentOnDevice(input.id);
      return { ...result, revocationSlaSeconds: REVOCATION_SLA_SECONDS };
    }),
});
