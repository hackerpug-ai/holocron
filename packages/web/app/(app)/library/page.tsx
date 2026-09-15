import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { headers } from "next/headers";

import { retryLibrary, toggleShare } from "@/app/(app)/library/actions";
import { LibraryData } from "@/components/library/LibraryData";
import { LibraryScreen } from "@/components/screens/LibraryScreen";
import { LIBRARY_LIST_INPUT } from "@/lib/trpc/client";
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
 */
export default async function LibraryPage() {
  // Forward the request's own headers (the session cookie inside them) into
  // a synthetic Request — the shape `createContext` reads.
  const requestHeaders = new Headers();
  (await headers()).forEach((value, key) => {
    requestHeaders.set(key, value);
  });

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
        onToggleShare={toggleShare}
        totalCount={0}
      />
    );
  }

  const listOptions = proxy.documents.list.queryOptions(LIBRARY_LIST_INPUT);
  await queryClient.prefetchQuery(listOptions);

  // Honest deviceStatus at the server layer: the prefetch just ran the real
  // device round trip under this session. A failure renders the existing
  // asleep/retry surface — never an empty 200 masquerade, never a hardcoded
  // online badge.
  if (queryClient.getQueryState(listOptions.queryKey)?.status !== "success") {
    return (
      <LibraryScreen
        deviceStatus="asleep"
        documents={[]}
        facets={[]}
        onRetry={retryLibrary}
        onToggleShare={toggleShare}
        totalCount={0}
      />
    );
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <LibraryData />
    </HydrationBoundary>
  );
}
