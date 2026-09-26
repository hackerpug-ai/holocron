"use client";

// The library's client data island (SHELL07-010). Suspends only until the
// HYDRATED cache (the page's server-caller prefetch) is picked up — the
// rows were rendered server-side at first paint; the query then verifies
// against the real /api/trpc endpoint in the background. LibraryScreen
// never fetches: facets, deviceStatus, and totalCount are all derived here
// from the real documents.list outcome.

import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { format } from "date-fns";
import { retryLibrary } from "@/app/(app)/library/actions";
import {
  type ShareLinkMap,
  settledShare,
  useShareMutation,
} from "@/components/library/useShareMutation";
import type { FilterFacet } from "@/components/molecules/FilterBar";
import { SearchMatch } from "@/components/SearchMatch";
import {
  type LibraryDocument,
  LibraryScreen,
} from "@/components/screens/LibraryScreen";
import { useTRPC } from "@/lib/trpc/provider";

import type { AppRouter } from "@/server/trpc/routers/_app";

type DocumentListInput = inferRouterInputs<AppRouter>["documents"]["list"];
type DocumentListOutput = inferRouterOutputs<AppRouter>["documents"]["list"];
type DocumentRow = DocumentListOutput["documents"][number];
type DocumentFacets = DocumentListOutput["facets"];
type DocumentSearchInput = inferRouterInputs<AppRouter>["documents"]["search"];
type DocumentSearchOutput =
  inferRouterOutputs<AppRouter>["documents"]["search"];
type DocumentSearchRow = DocumentSearchOutput["results"][number];

/**
 * `kind` is a pure function of the row's category (LIB10-005: the LIST row
 * carries one now, NULL-tolerant, exactly like the search row). Unknown or
 * NULL categories collapse to research rather than inventing a fourth kind
 * the row component cannot render.
 */
function categoryToKind(
  category: DocumentRow["category"] | DocumentSearchRow["category"],
): LibraryDocument["kind"] {
  if (category === "transcript") return "transcript";
  if (category === "digest") return "digest";
  return "research";
}

function toLibraryDocument(
  row: DocumentRow,
  links: ShareLinkMap,
): LibraryDocument {
  const share = settledShare(row.id, row.isPublic, links);
  return {
    date: row.date ? format(new Date(row.date), "MMM d, yyyy") : undefined,
    id: row.id,
    kind: categoryToKind(row.category),
    shared: share.shared,
    title: row.title,
    url: share.url,
  };
}

function bindToggle(
  documents: LibraryDocument[],
  toggle: (documentId: string, next: boolean) => void,
): (documentId: string) => void {
  return (documentId) => {
    const current = documents.find((doc) => doc.id === documentId);
    toggle(documentId, current?.shared !== true);
  };
}

/**
 * LIB10-005: the chip groups are the SERVER's archive-wide facets, never
 * derived from the loaded page — the vocabulary holds when a chip empties
 * the result, on the search path, and in the zero state. Category and
 * research-type labels are the stored values verbatim; status labels
 * capitalize the first letter; the share group is the fixed Shared /
 * Unshared pair. A group with no options is not rendered.
 */
function serverFacetsToFilterFacets(facets: DocumentFacets): FilterFacet[] {
  const groups: FilterFacet[] = [];
  if (facets.category.length > 0) {
    groups.push({
      key: "category",
      label: "Category",
      options: facets.category.map((value) => ({ label: value, value })),
    });
  }
  if (facets.researchType.length > 0) {
    groups.push({
      key: "type",
      label: "Research type",
      options: facets.researchType.map((value) => ({ label: value, value })),
    });
  }
  if (facets.status.length > 0) {
    groups.push({
      key: "status",
      label: "Status",
      options: facets.status.map((value) => ({
        label: `${value[0].toUpperCase()}${value.slice(1)}`,
        value,
      })),
    });
  }
  groups.push({
    key: "share",
    label: "Share state",
    options: [
      { label: "Shared", value: "shared" },
      { label: "Unshared", value: "unshared" },
    ],
  });
  return groups;
}

/**
 * The list-path client island. `input` is the EXACT object the server page
 * prefetched (composed there from the URL chips), so the hydrated cache key
 * and this query's key are the same key — the background refetch repeats the
 * identical filtered request instead of breaking hydration (LIB09-004).
 *
 * LIB13-001: the list is ONE infinite query — the same shape the page
 * prefetched server-side. Rows flatten across pages in fetch order (the
 * device's keyset order), totalCount and facets come from the FIRST page
 * (they are the filtered archive-wide answer, not a per-page one), and the
 * only way a second page is fetched is the explicit Show more press wired
 * to the query's next-page fetch — never an effect, never scroll.
 */
export function LibraryData({ input }: { input: DocumentListInput }) {
  const trpc = useTRPC();
  const { links, toggle } = useShareMutation();
  const query = useSuspenseInfiniteQuery(
    trpc.documents.list.infiniteQueryOptions(input, {
      getNextPageParam: (last) => last.nextCursor ?? undefined,
      initialCursor: null,
    }),
  );
  const { data, isError } = query;
  const documents = data.pages
    .flatMap((page) => page.documents)
    .map((row) => toLibraryDocument(row, links));

  return (
    <LibraryScreen
      deviceStatus={isError ? "asleep" : "online"}
      documents={documents}
      facets={serverFacetsToFilterFacets(data.pages[0].facets)}
      hasMore={query.hasNextPage}
      loadingMore={query.isFetchingNextPage}
      onLoadMore={() => query.fetchNextPage()}
      onRetry={retryLibrary}
      onToggleShare={bindToggle(documents, toggle)}
      totalCount={data.pages[0].totalCount}
    />
  );
}

/**
 * Wraps every query term in the snippet with SearchMatch. Terms are
 * deduplicated, lowercased, and regex-escaped; only exact
 * (case-insensitive) term occurrences become marks. Each mark is keyed by
 * its character offset — unique per match and content-derived.
 */
function highlightTerms(snippet: string, query: string): React.ReactNode {
  const terms = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
  if (terms.length === 0) return snippet;
  const escapeRegExp = (text: string) =>
    text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(terms.map(escapeRegExp).join("|"), "gi");
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  for (const match of snippet.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > cursor) nodes.push(snippet.slice(cursor, start));
    nodes.push(<SearchMatch key={start}>{match[0]}</SearchMatch>);
    cursor = start + match[0].length;
  }
  if (cursor < snippet.length) nodes.push(snippet.slice(cursor));
  return nodes;
}

/**
 * The search-path client island (LIB09-004) — the q-driven sibling of
 * LibraryData. Rows arrive VERBATIM from documents.search: render order IS
 * wire order, totalResults IS the device's count, and no client-side
 * re-ranking, filtering, or merging happens anywhere in this mapping.
 * `input` is the exact object the server prefetched, so the suspended
 * query resolves from the hydrated cache on first paint.
 */
export function LibrarySearchData({ input }: { input: DocumentSearchInput }) {
  const trpc = useTRPC();
  const { links, toggle } = useShareMutation();
  const { data, isError } = useSuspenseQuery(
    trpc.documents.search.queryOptions(input),
  );

  const documents: LibraryDocument[] = data.results.map((row) => {
    const share = settledShare(row.id, row.isPublic, links);
    return {
      date: format(new Date(row.updatedAt), "MMM d, yyyy"),
      id: row.id,
      kind: categoryToKind(row.category),
      shared: share.shared,
      snippet: highlightTerms(row.snippet, input.query),
      title: row.title,
      url: share.url,
    };
  });

  return (
    <LibraryScreen
      deviceStatus={isError ? "asleep" : "online"}
      documents={documents}
      facets={serverFacetsToFilterFacets(data.facets)}
      onRetry={retryLibrary}
      onToggleShare={bindToggle(documents, toggle)}
      totalCount={data.totalResults}
    />
  );
}
