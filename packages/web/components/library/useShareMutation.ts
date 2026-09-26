"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useTRPC } from "@/lib/trpc/provider";

export type ShareLinkMap = Record<string, string | undefined>;

/**
 * A key in `links` is a mutation that has already settled. A string is the
 * URL from that result and the row is public; `undefined` is an unshare.
 * Rows with no key keep the server's isPublic and never take a URL from
 * the list or search projection.
 */
export function settledShare(
  documentId: string,
  isPublic: boolean,
  links: ShareLinkMap,
): { shared: boolean; url?: string } {
  if (Object.hasOwn(links, documentId)) {
    const url = links[documentId];
    if (typeof url === "string" && url.length > 0) {
      return { shared: true, url };
    }
    return { shared: false };
  }
  return { shared: isPublic };
}

export function useShareMutation() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [links, setLinks] = useState<ShareLinkMap>({});

  // BFF13-002: a settled toggle refetches EVERY loaded page of the infinite
  // list plus the {limit:1, filters:{isPublic:true}} count query —
  // pathFilter() is the type-less documents.list key that matches both the
  // {type:'infinite'} and the {type:'query'} entries, where the sprint-12
  // typed query key never matched the infinite pages. The search procedure
  // is a separate path and is never invalidated (sprint 12's settled MUST
  // NOT); byId is invalidated explicitly and stays refetch-free (inactive
  // on /library). The invalidations are RETURNED so the mutation stays
  // pending — its settled state implies the rows and the `<n> public`
  // summary are already refetched from the server. Invalidation lives only
  // in onSuccess: a refused or failed write invalidates nothing.
  const share = useMutation(
    trpc.documents.share.mutationOptions({
      onSuccess: (data) => {
        setLinks((prev) => ({ ...prev, [data.documentId]: data.shareUrl }));
        return Promise.all([
          queryClient.invalidateQueries(trpc.documents.list.pathFilter()),
          queryClient.invalidateQueries({
            queryKey: trpc.documents.byId.queryKey({ id: data.documentId }),
          }),
        ]);
      },
    }),
  );

  const unshare = useMutation(
    trpc.documents.unshare.mutationOptions({
      onSuccess: (data) => {
        setLinks((prev) => ({ ...prev, [data.documentId]: undefined }));
        return Promise.all([
          queryClient.invalidateQueries(trpc.documents.list.pathFilter()),
          queryClient.invalidateQueries({
            queryKey: trpc.documents.byId.queryKey({ id: data.documentId }),
          }),
        ]);
      },
    }),
  );

  return {
    links,
    pending: share.isPending || unshare.isPending,
    toggle(documentId: string, next: boolean) {
      if (next) {
        share.mutate({ id: documentId });
        return;
      }
      unshare.mutate({ id: documentId });
    },
  };
}
