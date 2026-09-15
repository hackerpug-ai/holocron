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
import {
  type LibraryDocument,
  LibraryScreen,
} from "@/components/screens/LibraryScreen";
import { LIBRARY_LIST_INPUT } from "@/lib/trpc/client";
import { useTRPC } from "@/lib/trpc/provider";

import type { AppRouter } from "@/server/trpc/routers/_app";

type DocumentListOutput = inferRouterOutputs<AppRouter>["documents"]["list"];
type DocumentRow = DocumentListOutput["documents"][number];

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
