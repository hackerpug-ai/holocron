import { FileTextIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LibraryRowActions } from "./LibraryRowActions";
import { ShareStatePip } from "./ShareStatePip";

export type DocumentCardProps = {
  title: string;
  kind: "research" | "transcript" | "digest";
  snippet?: string;
  date?: string;
  url?: string;
  shared: boolean;
  onCopyLink?: () => void;
  onToggleShare?: () => void;
};

/**
 * Renders from a `documents.byId`-shaped record, keyed by record id — never
 * from stream contents. "A record-ref part supplies PLACEMENT ONLY. The
 * card's contents have no channel on the stream, which is what makes the
 * duplicate-card defect structurally impossible rather than patched."
 *
 * Row shape confirmed by directly rendering the Library deck: leading
 * status dot, title, kind badge, snippet, date, trailing overflow menu.
 * The dot uses `ShareStatePip`'s `dot` variant, not the labelled badge —
 * the deck's actual rows carry no text on the pip.
 *
 * Pure display composition: no internal state, so no story scenario beyond
 * the props that vary.
 */
export function DocumentCard({
  title,
  kind,
  snippet,
  date,
  url,
  shared,
  onCopyLink,
  onToggleShare,
}: DocumentCardProps) {
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="gap-2">
        <div className="flex items-start justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-ui">
            <ShareStatePip shared={shared} variant="dot" />
            <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="line-clamp-1">{title}</span>
          </CardTitle>
          {onCopyLink && onToggleShare && (
            <LibraryRowActions
              onCopyLink={onCopyLink}
              onToggleShare={onToggleShare}
              shared={shared}
              url={url}
            />
          )}
        </div>
        <Badge className="w-fit" variant="secondary">
          {kind}
        </Badge>
      </CardHeader>
      {(snippet || date) && (
        <CardContent className="flex items-end justify-between gap-3">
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
        </CardContent>
      )}
    </Card>
  );
}
