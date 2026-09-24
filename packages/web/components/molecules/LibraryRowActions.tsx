import {
  CopyIcon,
  ExternalLinkIcon,
  MoreHorizontalIcon,
  ShareIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type LibraryRowActionsProps = {
  url?: string;
  shared: boolean;
  onCopyLink: () => void;
  onToggleShare: () => void;
};

/**
 * The `···` overflow menu on every Library row. Named in `RESTYLE-MAP.md`
 * ("Library row overflow... shadcn dropdown-menu") but never built until
 * this pass — confirmed by directly rendering the deck's Library screen.
 * Share **state** never moves in here — it's the persistent `ShareStatePip`
 * on the row; this menu carries actions only.
 */
export function LibraryRowActions({
  url,
  shared,
  onCopyLink,
  onToggleShare,
}: LibraryRowActionsProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button aria-label="More actions" size="icon-sm" variant="ghost">
            <MoreHorizontalIcon />
          </Button>
        }
      />
      <DropdownMenuContent align="end" data-share-surface="document-row">
        {shared && url && (
          <DropdownMenuItem
            render={
              // biome-ignore lint/a11y/useAnchorContent: Base UI's `render` prop merges DropdownMenuItem's own children ("Open" text) into this element at runtime.
              <a
                data-share-affordance="open"
                href={url}
                rel="noopener noreferrer"
                target="_blank"
              />
            }
          >
            <ExternalLinkIcon />
            Open
          </DropdownMenuItem>
        )}
        {shared && url && (
          <DropdownMenuItem data-share-affordance="copy" onClick={onCopyLink}>
            <CopyIcon />
            Copy link
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          data-share-affordance="toggle"
          onClick={onToggleShare}
          variant={shared ? "destructive" : "default"}
        >
          <ShareIcon />
          {shared ? "Unshare" : "Share"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
