"use client";

import {
  settledShare,
  useShareMutation,
} from "@/components/library/useShareMutation";
import { ShareControl } from "@/components/molecules/ShareControl";

/**
 * Route-chrome share island for `/library/[documentId]`.
 *
 * Seeded by the server page's own documents.byId answer. Toggles go
 * through LIB12-001's one share hook. ShareControl already owns
 * data-share-surface="document-view"; a second copy here would make the
 * page-wide census 2.
 */
export function DocumentShareBar({
  documentId,
  initialShared,
  initialUrl,
}: {
  documentId: string;
  initialShared: boolean;
  initialUrl?: string;
}) {
  const { links, toggle } = useShareMutation();
  const settled = settledShare(documentId, initialShared, links);
  const url = settled.url ?? (settled.shared ? initialUrl : undefined);

  return (
    <div className="px-6 pt-6">
      <ShareControl
        onToggle={(next) => toggle(documentId, next)}
        revocationBoundSeconds={60}
        shared={settled.shared}
        url={url}
      />
    </div>
  );
}
