"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { LIBRARY_LIST_INPUT } from "@/lib/trpc/client";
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

  const refreshSettled = (documentId: string) => {
    void queryClient.invalidateQueries({
      queryKey: trpc.documents.list.queryKey(),
    });
    void queryClient.invalidateQueries({
      queryKey: trpc.documents.byId.queryKey({ id: documentId }),
    });
    // The search page has no active list observer. Invalidating a missing
    // query does not hit the wire, so also fetch the canonical list.
    void queryClient.fetchQuery(
      trpc.documents.list.queryOptions(LIBRARY_LIST_INPUT),
    );
  };

  const share = useMutation(
    trpc.documents.share.mutationOptions({
      onSuccess: (data) => {
        setLinks((prev) => ({ ...prev, [data.documentId]: data.shareUrl }));
        refreshSettled(data.documentId);
      },
    }),
  );

  const unshare = useMutation(
    trpc.documents.unshare.mutationOptions({
      onSuccess: (data) => {
        setLinks((prev) => ({ ...prev, [data.documentId]: undefined }));
        refreshSettled(data.documentId);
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
