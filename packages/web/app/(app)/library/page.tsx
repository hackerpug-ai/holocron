import { retryLibrary, toggleShare } from "@/app/(app)/library/actions";
import { LibraryScreen } from "@/components/screens/LibraryScreen";

const FACETS = [
  {
    key: "category",
    label: "Category",
    options: [
      { value: "infra", label: "Infrastructure" },
      { value: "product", label: "Product" },
    ],
  },
  {
    key: "type",
    label: "Research type",
    options: [
      { value: "deep", label: "Deep research" },
      { value: "search", label: "Search" },
    ],
  },
  {
    key: "status",
    label: "Status",
    options: [{ value: "done", label: "Done" }],
  },
  {
    key: "share",
    label: "Share state",
    options: [{ value: "shared", label: "Shared" }],
  },
];

/** TODO(data-wiring): no search/library backend exists yet — real hybrid search replaces this. */
async function searchDocuments(
  _query: string,
  _filters: Record<string, string[]>,
) {
  return {
    documents:
      [] as import("@/components/screens/LibraryScreen").LibraryDocument[],
    totalCount: 0,
    deviceStatus: "online" as const,
  };
}

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q : "";
  const filters = Object.fromEntries(
    ["category", "type", "status", "share"].map((key) => {
      const value = params[key];
      return [key, Array.isArray(value) ? value : value ? [value] : []];
    }),
  );

  const { documents, totalCount, deviceStatus } = await searchDocuments(
    query,
    filters,
  );

  return (
    <LibraryScreen
      deviceStatus={deviceStatus}
      documents={documents}
      facets={FACETS}
      onRetry={retryLibrary}
      onToggleShare={toggleShare}
      totalCount={totalCount}
    />
  );
}
