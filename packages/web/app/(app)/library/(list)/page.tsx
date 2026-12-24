import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { headers } from "next/headers";

import { retryLibrary } from "@/app/(app)/library/actions";
import {
  LibraryData,
  LibrarySearchData,
} from "@/components/library/LibraryData";
import { LibraryScreen } from "@/components/screens/LibraryScreen";
import {
  LIBRARY_LIST_INPUT,
  LIBRARY_PUBLIC_COUNT_INPUT,
} from "@/lib/trpc/client";
import type { DocumentFilters, DocumentListFilters } from "@/server/device/mcp";
import { createContext } from "@/server/trpc/context";
import { appRouter } from "@/server/trpc/routers/_app";

/**
 * `/library` — probe-first server caller (SHELL08-002). The page rides the
 * SAME server options proxy as the documents.list prefetch (one context, one
 * query client, this request's session headers), but asks `device.status`
 * FIRST: the probe resolves IN BAND on device failure under its own 3s
 * budget, so an unreachable or refusing device is NAMED before the list
 * budget is ever spent. That branch returns before any prefetch and mounts
 * no HydrationBoundary/LibraryData, so the named render carries no client
 * island and fires zero background documents.list round trips. On
 * ok/degraded the existing prefetch path runs UNCHANGED.
 *
 * The search leg (LIB09-004): `q` lives ONLY in URL searchParams — the page
 * awaits them, and a non-empty q prefetches documents.search over the SAME
 * proxy before the list path is ever reached. A failed search prefetch
 * renders the asleep surface (never an empty 200 masquerade); a successful
 * one mounts LibrarySearchData with the exact input object used for the
 * prefetch, so the client queryKey matches the hydrated cache.
 */
export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Forward the request's own headers (the session cookie inside them) into
  // a synthetic Request — the shape `createContext` reads.
  const requestHeaders = new Headers();
  (await headers()).forEach((value, key) => {
    requestHeaders.set(key, value);
  });

  // q and the filter params are URL-only: first value wins,
  // whitespace-only counts as absent.
  const params = await searchParams;
  const pick = (key: string) => {
    const raw = Array.isArray(params[key]) ? params[key][0] : params[key];
    return raw?.trim() || undefined;
  };
  const query = pick("q") ?? "";

  // LIB10-005: the chips DRIVE the query. category/type/status/share map 1:1
  // onto the device filters (type → researchType; share → the boolean
  // isPublic, any other share value dropped), and the filters object exists
  // ONLY when a chip is set — with no chip the list input is exactly
  // {limit: 50} and the search input exactly {query, limit: 20}, so the
  // hydration keys and the per-search /mcp window stay byte-identical to
  // sprint 09.
  const filters: DocumentFilters = {};
  const category = pick("category");
  const researchType = pick("type");
  const chipStatus = pick("status");
  if (category) filters.category = category;
  if (researchType) filters.researchType = researchType;
  if (chipStatus) filters.status = chipStatus;
  const share = pick("share");
  if (share === "shared") filters.isPublic = true;
  else if (share === "unshared") filters.isPublic = false;
  const hasFilters = Object.keys(filters).length > 0;

  const queryClient = new QueryClient();
  const proxy = createTRPCOptionsProxy({
    router: appRouter,
    ctx: () =>
      createContext(
        new Request("http://localhost/library", { headers: requestHeaders }),
      ),
    queryClient,
  });

  const status = await queryClient.fetchQuery(
    proxy.device.status.queryOptions({}),
  );

  // SHELL08-001's taxonomy is consumed, never re-classified here:
  // 'unreachable' → the asleep render, 'auth_failed' → the distinct
  // unauthorized render (DESIGN08-001's component carries no Retry control
  // on that state). ok/degraded fall through.
  if (status.state === "unreachable" || status.state === "auth_failed") {
    return (
      <LibraryScreen
        deviceStatus={
          status.state === "unreachable" ? "asleep" : "unauthorized"
        }
        documents={[]}
        facets={[]}
        onRetry={retryLibrary}
        totalCount={0}
      />
    );
  }

  const asleep = (
    <LibraryScreen
      deviceStatus="asleep"
      documents={[]}
      facets={[]}
      onRetry={retryLibrary}
      totalCount={0}
    />
  );
  const publicCount = proxy.documents.list.queryOptions(
    LIBRARY_PUBLIC_COUNT_INPUT,
  );

  // The search leg (LIB09-004): a non-empty q replaces the list prefetch
  // entirely. The input object is composed ONCE here and passed to
  // LibrarySearchData verbatim, so the client's queryKey is structurally
  // the hydrated one. A non-success prefetch (fleet down, device refused,
  // bad wire) renders the SAME asleep/retry surface as a failed list —
  // classified failures never collapse into a zero-results 200.
  if (query) {
    const searchInput = hasFilters
      ? { query, limit: 20, filters }
      : { query, limit: 20 };
    const searchOptions = proxy.documents.search.queryOptions(searchInput);
    await queryClient.prefetchQuery(searchOptions);
    if (
      queryClient.getQueryState(searchOptions.queryKey)?.status !== "success"
    ) {
      return asleep;
    }
    // LIB13-002: the archive-wide public count rides the q path too — a
    // second documents.list prefetch under the exact input object the
    // island reads, so `26 public` is in the server HTML here as well. Its
    // own failure never changes this page's success check: the island's
    // non-suspending count read omits the summary instead of faking a zero.
    await queryClient.prefetchQuery(publicCount);
    return (
      <HydrationBoundary state={dehydrate(queryClient)}>
        <LibrarySearchData input={searchInput} />
      </HydrationBoundary>
    );
  }

  // Only a writer link needs to establish support before loading rows.
  // The existing archive-wide count carries the same facets as every page.
  const writer = pick("writer");
  let listFilters: DocumentListFilters = filters;
  if (writer) {
    await queryClient.prefetchQuery(publicCount);
    const count = queryClient.getQueryData(publicCount.queryKey);
    if (!count) return asleep;
    if (count.facets.writer !== undefined) listFilters = { ...filters, writer };
  }
  const listInput =
    hasFilters || listFilters.writer
      ? { ...LIBRARY_LIST_INPUT, filters: listFilters }
      : LIBRARY_LIST_INPUT;
  // LIB13-001: ONE infinite query — the server prefetches ONLY the first
  // page under the same key the client island reads (the options proxy
  // strips the cursor from an infinite key, so the hydrated cache and
  // `LibraryData`'s useSuspenseInfiniteQuery share one key). The device's
  // nextCursor is the verbatim page param; null ends the list. No page past
  // the first is ever fetched here.
  const listOptions = proxy.documents.list.infiniteQueryOptions(listInput, {
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    initialCursor: null,
  });
  await queryClient.prefetchInfiniteQuery(listOptions);

  // Honest deviceStatus at the server layer: the prefetch just ran the real
  // device round trip under this session. A failure renders the existing
  // asleep/retry surface — never an empty 200 masquerade, never a hardcoded
  // online badge.
  if (queryClient.getQueryState(listOptions.queryKey)?.status !== "success") {
    return asleep;
  }

  // Without a writer, keep the original list-first order. A count failure
  // here only hides the public summary.
  if (!writer) await queryClient.prefetchQuery(publicCount);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <LibraryData input={listInput} />
    </HydrationBoundary>
  );
}
