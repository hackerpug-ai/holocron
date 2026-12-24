"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DeviceUnreachableBanner } from "@/components/molecules/DeviceUnreachableBanner";
import { EmptyState } from "@/components/molecules/EmptyState";
import { FilterBar, type FilterFacet } from "@/components/molecules/FilterBar";
import { LibrarySearchBar } from "@/components/molecules/LibrarySearchBar";
import { LibraryRow } from "@/components/organisms/LibraryRow";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export type LibraryDocument = {
  id: string;
  title: string;
  writer?: string;
  kind: "research" | "transcript" | "digest";
  shared: boolean;
  url?: string;
  date?: string;
  snippet?: React.ReactNode;
  publicSince?: string;
  shareStale?: boolean;
};

export type LibraryScreenProps = {
  /** Network data — the current page's results, already filtered/searched server-side. */
  documents: LibraryDocument[];
  totalCount: number;
  deviceStatus: "online" | "asleep" | "unauthorized";
  facets: FilterFacet[];
  /** The writer actually sent with this list, after the archive support check. */
  appliedWriter?: string;
  onToggleShare?: (documentId: string) => void;
  onRetry: () => void;
  /**
   * LIB13-001 — list-path paging, all optional so the offline branches and
   * the search path render unchanged. `hasMore` is the device's own answer
   * (the real nextCursor exists iff true); `onLoadMore` fetches exactly the
   * next page; `loadingMore` gates double presses. `Show more` renders only
   * while more rows are reachable.
   */
  hasMore?: boolean;
  onLoadMore?: () => void;
  loadingMore?: boolean;
};

/**
 * `/library` — state lives in URL `searchParams` per `10-routing.md`, not in
 * a local `useState`: this screen reads/writes the query and filter chips
 * through `next/navigation`, so a filtered search is linkable. `documents`
 * is the one piece of real network data, supplied as a prop; this screen
 * never fetches.
 */
export function LibraryScreen({
  documents,
  totalCount,
  deviceStatus,
  facets,
  appliedWriter,
  onToggleShare,
  onRetry,
  hasMore,
  onLoadMore,
  loadingMore,
}: LibraryScreenProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const query = searchParams.get("q") ?? "";
  const activeFilters = {
    category: searchParams.getAll("category"),
    type: searchParams.getAll("type"),
    status: searchParams.getAll("status"),
    writer: appliedWriter ? [appliedWriter] : [],
    share: searchParams.getAll("share"),
  };
  const hasChips = Object.values(activeFilters).some(
    (values) => values.length > 0,
  );
  const isAudit = activeFilters.share?.includes("shared") ?? false;

  const pushParams = (next: URLSearchParams) => {
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  };

  const handleQueryChange = (next: string) => {
    const params = new URLSearchParams(searchParams);
    // Clearing a direct link with both q and writer must not revive the writer.
    if (next || !appliedWriter) params.delete("writer");
    if (next) params.set("q", next);
    else params.delete("q");
    pushParams(params);
  };

  const handleFiltersChange = (facetKey: string, values: string[]) => {
    const params = new URLSearchParams(searchParams);
    if (!appliedWriter) params.delete("writer");
    params.delete(facetKey);
    for (const value of values) params.append(facetKey, value);
    pushParams(params);
  };

  // One interaction clears EVERYTHING (LIB10-005): chips AND q. The
  // uncontrolled search input remounts empty through its key={query}.
  const handleClearAll = () => {
    router.replace(pathname);
  };

  const handleCopyLink = (url?: string) => {
    if (!url) return;
    navigator.clipboard.writeText(url).then(
      () => toast.add({ title: "Link copied" }),
      () => {},
    );
  };

  // Any non-online value (asleep, unauthorized) renders the failure banner
  // and suppresses every data surface — no stale cache render side.
  const offline = deviceStatus !== "online";

  // The empty-ARCHIVE state is only the bare zero: no chip, no q, total 0.
  // Every other empty view is a filtered-empty no-matches render.
  const bareEmptyArchive =
    documents.length === 0 && totalCount === 0 && !query && !hasChips;

  // DESIGN13-003 — the one chip-shaped zero that is an ANSWER, not a failed
  // search: online, Shared is the ONLY chip, no q, and nothing came back.
  // A sleeping device, any q, or any second chip falls through to the
  // unchanged no-matches / offline branches below.
  const nothingPublic =
    !offline &&
    documents.length === 0 &&
    !query &&
    activeFilters.share.length === 1 &&
    activeFilters.share[0] === "shared" &&
    Object.entries(activeFilters).every(
      ([key, values]) => key === "share" || values.length === 0,
    );

  const noMatches = (
    <EmptyState onAction={handleClearAll} variant="no-matches">
      <p className="text-muted-foreground text-sm">
        {query
          ? hasChips
            ? `Nothing matched "${query}" with these filters.`
            : `Nothing matched "${query}".`
          : "Nothing matches these filters."}
      </p>
    </EmptyState>
  );

  return (
    <div className="flex flex-col gap-4 p-6">
      {offline && (
        <DeviceUnreachableBanner
          onRetry={onRetry}
          status={deviceStatus === "asleep" ? "asleep" : "unauthorized"}
          variant="library"
        />
      )}

      <LibrarySearchBar
        disabled={offline}
        onQueryChange={handleQueryChange}
        query={query}
        resultCount={
          offline ? undefined : { shown: documents.length, total: totalCount }
        }
      />

      {!bareEmptyArchive && (
        <FilterBar
          clearable={hasChips || query !== ""}
          emphasizedOption={
            isAudit ? { facetKey: "share", value: "shared" } : undefined
          }
          facets={facets}
          onClearAll={handleClearAll}
          onValuesChange={handleFiltersChange}
          values={activeFilters}
        />
      )}

      {!offline && bareEmptyArchive && <EmptyState variant="empty-archive" />}
      {!offline && nothingPublic && <EmptyState variant="nothing-public" />}
      {!offline &&
        documents.length === 0 &&
        !bareEmptyArchive &&
        !nothingPublic &&
        (query !== "" ? (
          <div data-share-surface="search-result-set">{noMatches}</div>
        ) : (
          noMatches
        ))}

      {!offline && documents.length > 0 && (
        <div className="flex flex-col gap-2">
          {documents.map((doc) => (
            <LibraryRow
              date={doc.date}
              documentId={doc.id}
              key={doc.id}
              kind={doc.kind}
              onCopyLink={() => handleCopyLink(doc.url)}
              onToggleShare={
                onToggleShare ? () => onToggleShare(doc.id) : undefined
              }
              publicSince={doc.publicSince}
              shareStale={doc.shareStale}
              shared={doc.shared}
              snippet={doc.snippet}
              title={doc.title}
              url={doc.url}
              // The shared-audit variant needs a KNOWN publicSince — a row
              // can never read `Public since undefined`.
              variant={
                isAudit && doc.shared && doc.publicSince
                  ? "shared-audit"
                  : "snippet"
              }
              writer={doc.writer}
            />
          ))}
          {/* LIB13-001 — the ONE explicit way past page one: an in-place
          press that fetches the next page of the same infinite query. No
          effect, no scroll observer, no URL page param. */}
          {hasMore && (
            <Button
              data-testid="library-show-more"
              disabled={loadingMore}
              onClick={onLoadMore}
              type="button"
              variant="outline"
            >
              Show more
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
