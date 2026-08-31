"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { AskAboutThis } from "@/components/molecules/AskAboutThis";
import { ProvenanceHeader } from "@/components/molecules/ProvenanceHeader";
import { ShareControl } from "@/components/molecules/ShareControl";
import { DocumentBody } from "@/components/organisms/DocumentBody";

export type DocumentScreenProps =
  | { found: false }
  | {
      found: true;
      markdown: string;
      assetBase: string;
      publisher: string;
      publishedAt: string;
      category: string;
      readingTime: string;
      wordCount: string;
      shared: boolean;
      shareUrl?: string;
      deviceStatus: "online" | "asleep";
      onToggleShare: (next: boolean) => void | Promise<void>;
    };

/**
 * `/library/[documentId]` — the operator's reading column, the same
 * `DocumentBody` module the public page renders (differing only by
 * `assetBase`). `not-found` has no drawn frame and no matching `EmptyState`
 * variant, so it's a dedicated branch here rather than a mismatched reuse.
 * `text-selected` needs no state of its own — `AskAboutThis` owns its
 * selection state internally and renders nothing until there's a selection.
 */
export function DocumentScreen(props: DocumentScreenProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const handleAskAboutThis = (passage: string) => {
    router.push(`/chats?quote=${encodeURIComponent(passage)}`);
  };

  if (!props.found) {
    return (
      <div className="grid min-h-full place-items-center px-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <p className="text-body text-foreground">
            This document could not be found.
          </p>
          <a className="text-accent hover:underline" href="/library">
            Back to Library
          </a>
        </div>
      </div>
    );
  }

  const {
    markdown,
    assetBase,
    publisher,
    publishedAt,
    category,
    readingTime,
    wordCount,
    shared,
    shareUrl,
    deviceStatus,
    onToggleShare,
  } = props;

  return (
    <div
      className="mx-auto max-w-[calc(var(--measure)+2*var(--gutter))] px-[var(--gutter)] py-8"
      ref={containerRef}
    >
      <ProvenanceHeader
        action={
          <ShareControl
            deviceAsleep={deviceStatus === "asleep"}
            onToggle={onToggleShare}
            shared={shared}
            url={shareUrl}
          />
        }
        category={category}
        publishedAt={publishedAt}
        publisher={publisher}
        readingTime={readingTime}
        wordCount={wordCount}
      />
      <DocumentBody assetBase={assetBase} markdown={markdown} />
      <AskAboutThis containerRef={containerRef} onAsk={handleAskAboutThis} />
    </div>
  );
}
