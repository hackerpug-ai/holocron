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
// re-ordering, filtering, or merging; the answer carries the same facets.
// Zod runs BEFORE the device hop: an over-512 or empty query, an unknown
// filter key, or a non-boolean isPublic performs zero `/mcp` round trips.

import { z } from "zod";

import { fetchDocumentList, fetchDocumentSearch } from "../../device/mcp";
import { protectedProcedure, trpc } from "../trpc";

/**
 * LIB10-004: the ONE strict filters object both procedures share. Strict on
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
  .strict()
  .default({});

export const documentsRouter = trpc.router({
  list: protectedProcedure
    .input(
      z.object({
        limit: z.number().int().min(1).max(50).default(25),
        cursor: z.string().nullish(),
        filters: documentFiltersSchema,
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
        filters: documentFiltersSchema,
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
});
