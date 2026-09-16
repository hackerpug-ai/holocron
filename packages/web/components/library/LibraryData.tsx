"use client";

// The library's client data island (SHELL07-010). Suspends only until the
// HYDRATED cache (the page's server-caller prefetch) is picked up — the
// rows were rendered server-side at first paint; the query then verifies
// against the real /api/trpc endpoint in the background. LibraryScreen
// never fetches: facets, deviceStatus, and totalCount are all derived here
// from the real documents.list outcome.

import { useSuspenseQuery } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { format } from "date-fns";
import { retryLibrary, toggleShare } from "@/app/(app)/library/actions";
import type { FilterFacet } from "@/components/molecules/FilterChipBar";
import { SearchMatch } from "@/components/SearchMatch";
import {
  type LibraryDocument,
  LibraryScreen,
} from "@/components/screens/LibraryScreen";
import { LIBRARY_LIST_INPUT } from "@/lib/trpc/client";
import { useTRPC } from "@/lib/trpc/provider";

import type { AppRouter } from "@/server/trpc/routers/_app";

type DocumentListOutput = inferRouterOutputs<AppRouter>["documents"]["list"];
type DocumentRow = DocumentListOutput["documents"][number];
type DocumentSearchOutput =
  inferRouterOutputs<AppRouter>["documents"]["search"];
type DocumentSearchRow = DocumentSearchOutput["results"][number];

/**
 * The device row is list-shaped: no document-type field exists yet, and the
 * whole seeded archive is research documents.
 */
// ponytail: `kind` is a constant until the device list carries a type field;
// swap the mapping then.
function toLibraryDocument(row: DocumentRow): LibraryDocument {
  return {
    date: row.date ? format(new Date(row.date), "MMM d, yyyy") : undefined,
    id: row.id,
    kind: "research",
    shared: row.isPublic,
    title: row.title,
  };
}

/**
 * Facets derived FROM the loaded rows — every option is a value that really
 * occurs, so every chip is non-zero and the counts partition the rows.
 * Never a static constants list; `category` is not on the device
 * list_documents wire yet (a FIX-channel data-contract gap), so only the
 * derivable facets are rendered.
 */
function deriveFacets(rows: DocumentRow[]): FilterFacet[] {
  if (rows.length === 0) return [];

  const statuses = [...new Set(rows.map((row) => row.status))];
  const sharedCount = rows.filter((row) => row.isPublic).length;
  const privateCount = rows.length - sharedCount;

  return [
    {
      key: "status",
      label: "Status",
      options: statuses.map((value) => ({
        label: `${value[0].toUpperCase()}${value.slice(1)}`,
        value,
      })),
    },
    {
      key: "share",
      label: "Share state",
      options: [
        ...(sharedCount > 0
          ? [{ label: "Shared", value: "shared" as const }]
          : []),
        ...(privateCount > 0
          ? [{ label: "Private", value: "private" as const }]
          : []),
      ],
    },
  ];
}

export function LibraryData() {
  const trpc = useTRPC();
  const { data, isError } = useSuspenseQuery(
    trpc.documents.list.queryOptions(LIBRARY_LIST_INPUT),
  );

  const documents = data.documents.map(toLibraryDocument);

  return (
    <LibraryScreen
      deviceStatus={isError ? "asleep" : "online"}
      documents={documents}
      facets={deriveFacets(data.documents)}
      onRetry={retryLibrary}
      onToggleShare={toggleShare}
      totalCount={documents.length}
    />
  );
}

/**
 * The device search row CARRIES a category, so `kind` is a pure function of
 * it — unlike the list row (no type field on that wire yet, see
 * toLibraryDocument). Unknown categories collapse to research rather than
 * inventing a fourth kind the row component cannot render.
 */
function categoryToKind(
  category: DocumentSearchRow["category"],
): LibraryDocument["kind"] {
  if (category === "transcript") return "transcript";
  if (category === "digest") return "digest";
  return "research";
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
export function LibrarySearchData({
  input,
}: {
  input: { query: string; limit: number };
}) {
  const trpc = useTRPC();
  const { data, isError } = useSuspenseQuery(
    trpc.documents.search.queryOptions(input),
  );

  const documents: LibraryDocument[] = data.results.map((row) => ({
    date: format(new Date(row.updatedAt), "MMM d, yyyy"),
    id: row.id,
    kind: categoryToKind(row.category),
    shared: row.isPublic,
    snippet: highlightTerms(row.snippet, input.query),
    title: row.title,
  }));

  return (
    <LibraryScreen
      deviceStatus={isError ? "asleep" : "online"}
      documents={documents}
      facets={[]}
      onRetry={retryLibrary}
      onToggleShare={toggleShare}
      totalCount={data.totalResults}
    />
  );
}
