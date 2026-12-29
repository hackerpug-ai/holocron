import Link from "next/link";
import type { ReactNode } from "react";
import { LibraryRowActions } from "@/components/molecules/LibraryRowActions";
import { ShareStatePip } from "@/components/molecules/ShareStatePip";
import { ShareUrlReadout } from "@/components/molecules/ShareUrlReadout";
import { Badge } from "@/components/ui/badge";
import { Item, ItemContent, ItemMedia, ItemTitle } from "@/components/ui/item";
import { cn } from "@/lib/utils";

export type LibraryRowVariant =
  | "snippet"
  | "shared-audit"
  | "research-finished";

export type LibraryRowProps = {
  title: string;
  writer?: string;
  kind: "research" | "transcript" | "digest";
  /** Test hook (LIB10-005): rendered as `data-document-id` on the row root. */
  documentId?: string;
  shared: boolean;
  variant?: LibraryRowVariant;
  /** Stacked layout at phone widths (`library-dc/10`) — orthogonal to `variant`. */
  compact?: boolean;
  selected?: boolean;
  url?: string;
  date?: string;
  /** Pass pre-highlighted JSX (e.g. with `SearchMatch` wrapping the matched span). */
  snippet?: ReactNode;
  /** `variant="shared-audit"` only. */
  publicSince?: string;
  shareStale?: boolean;
  /** `variant="research-finished"` only — absorbed from the retired `DocumentCard`. */
  wordCount?: number;
  figureCount?: number;
  onOpenInLibrary?: () => void;
  onCopyLink?: () => void;
  onToggleShare?: () => void;
};

/**
 * The Library archive row — also the shape a `ResearchCard` transforms into
 * on finish (a screen-level swap, never organism nesting; see
 * `ResearchCard`'s `screen_transition`). Rows are `shadcn` `Item`, and share
 * state is always visible on the row, never behind the overflow menu.
 */
export function LibraryRow({
  title,
  writer,
  kind,
  documentId,
  shared,
  variant = "snippet",
  compact = false,
  selected = false,
  url,
  date,
  snippet,
  publicSince,
  shareStale = false,
  wordCount,
  figureCount,
  onOpenInLibrary,
  onCopyLink,
  onToggleShare,
}: LibraryRowProps) {
  const canShare = Boolean(onCopyLink && onToggleShare);
  const isAudit = variant === "shared-audit" && shared;

  return (
    <Item
      className={cn(
        compact && "flex-col items-start",
        selected && "border-primary",
        isAudit &&
          !selected &&
          (shareStale ? "border-warning" : "border-accent"),
      )}
      data-document-id={documentId}
      data-share-surface="document-row"
      data-testid="library-row"
      variant="outline"
    >
      {canShare && (
        <ItemMedia>
          <ShareStatePip shared={shared} variant="dot" />
        </ItemMedia>
      )}
      <ItemContent className="min-w-0">
        <ItemTitle>
          {documentId ? (
            <Link
              className="min-w-0 rounded-sm text-inherit no-underline hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              href={`/library/${documentId}`}
            >
              <span className="line-clamp-1">{title}</span>
            </Link>
          ) : (
            <span className="line-clamp-1">{title}</span>
          )}
          <Badge variant="secondary">
            {variant === "research-finished" ? kind : `Kind: ${kind}`}
          </Badge>
        </ItemTitle>
        {writer && (
          <span className="wrap-anywhere text-muted-foreground text-ui-sm">
            {writer}
          </span>
        )}

        {variant === "shared-audit" && (
          <div
            className={cn(
              "text-ui-sm",
              shareStale ? "text-warning" : "text-muted-foreground",
            )}
          >
            {canShare && shared && url ? (
              <ShareUrlReadout className="text-ui-sm" url={url} />
            ) : null}
            <p>
              {shareStale
                ? `Share link stale — public since ${publicSince}`
                : `Public since ${publicSince}`}
            </p>
          </div>
        )}

        {variant === "snippet" && (snippet || date) && (
          <div className="flex items-end justify-between gap-3">
            {snippet && (
              <p className="line-clamp-2 text-muted-foreground text-ui-sm">
                {snippet}
              </p>
            )}
            {date && (
              <span className="shrink-0 text-muted-foreground text-ui-sm">
                {date}
              </span>
            )}
          </div>
        )}
        {variant === "snippet" && canShare && shared && url ? (
          <ShareUrlReadout className="text-ui-sm" url={url} />
        ) : null}

        {variant === "research-finished" && (
          <div className="flex items-center gap-3 text-muted-foreground text-ui-sm">
            {typeof wordCount === "number" && <span>{wordCount} words</span>}
            {typeof figureCount === "number" && (
              <span>
                {figureCount} figure{figureCount === 1 ? "" : "s"}
              </span>
            )}
            {onOpenInLibrary && (
              <button
                className="text-accent hover:underline"
                onClick={onOpenInLibrary}
                type="button"
              >
                Open in Library →
              </button>
            )}
          </div>
        )}
      </ItemContent>
      {canShare && onCopyLink && onToggleShare ? (
        <LibraryRowActions
          onCopyLink={onCopyLink}
          onToggleShare={onToggleShare}
          shared={shared}
          url={url}
        />
      ) : null}
    </Item>
  );
}
