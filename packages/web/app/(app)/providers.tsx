"use client";

// The (app)-group provider island (SHELL07-010): one QueryClient per
// authenticated shell, the TRPCProvider bound to the httpBatchStreamLink
// client. Server components hydrate prefetched tRPC caches into it via
// <HydrationBoundary>; client components read them with useSuspenseQuery.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

import { trpcClient } from "@/lib/trpc/client";
import { TRPCProvider } from "@/lib/trpc/provider";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider queryClient={queryClient} trpcClient={trpcClient}>
        {children}
      </TRPCProvider>
    </QueryClientProvider>
  );
}
