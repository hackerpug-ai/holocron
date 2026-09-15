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
 * `/library` — server-caller-first-paint (SHELL07-010). The page runs the
 * REAL `documents.list` in-process (the server options proxy over
 * SHELL07-008's appRouter, driven by THIS request's session headers through
 * the same fail-closed `createContext` the /api/trpc mount uses), then
 * dehydrates the cache for the client island. First paint carries the rows
 * server-side; `LibraryData`'s useSuspenseQuery picks the cache up with no
 * client-fetch waterfall to the first row.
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
