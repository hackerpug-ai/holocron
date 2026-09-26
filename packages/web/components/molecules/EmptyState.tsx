import {
  CloudOffIcon,
  FileSearchIcon,
  HexagonIcon,
  InboxIcon,
  MessageSquareIcon,
  ShareIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { DEVICE_STATE_COPY } from "@/lib/device-status-copy";

export type EmptyStateVariant =
  | "device-asleep"
  | "empty-archive"
  | "no-matches"
  | "nothing-public"
  | "empty-conversation"
  | "not-found"
  | "withdrawn";

export type EmptyStateProps = {
  variant: EmptyStateVariant;
  /** Fires the variant's one action — Retry / Start a run / Clear filters. No-op for
   * `empty-conversation` (its hint isn't a button), `nothing-public` (an answer,
   * not an error), `not-found` (its way back is a link, composed via `children`)
   * and `withdrawn` (no action at all). */
  onAction?: () => void;
  /** Composed content below the header — e.g. `SuggestedCommands` on
   * `empty-conversation`, or `not-found`'s real /library link (DESIGN11-001). */
  children?: React.ReactNode;
};

/**
 * One composition, six uses, at most one action each — the deck's own rule
 * for this component. Copy and actions below are transcribed from the deck's
 * reference sheet, not paraphrased.
 */
const CONTENT: Record<
  EmptyStateVariant,
  {
    icon: typeof InboxIcon;
    title: string;
    description?: string;
    actionLabel?: string;
  }
> = {
  "device-asleep": {
    icon: CloudOffIcon,
    title: DEVICE_STATE_COPY.asleep.primary,
    description: DEVICE_STATE_COPY.asleep.muted,
    actionLabel: DEVICE_STATE_COPY.asleep.actionLabel,
  },
  "empty-archive": {
    icon: InboxIcon,
    title: "The archive is empty",
    description: "Dispatch a run and it will land here.",
    actionLabel: "Start a run",
  },
  "no-matches": {
    icon: FileSearchIcon,
    title: "No matches",
    description:
      "Try a different phrase, or clear filters to see the full archive.",
    actionLabel: "Clear filters",
  },
  // DESIGN13-003 — the Shared-filter zero is an ANSWER to a security
  // question, not a failed search, so it carries no actionLabel: the
  // FilterBar's own `Clear filters` is the way back. The ShieldCheck icon is
  // the reassuring counterpart of `withdrawn`'s ShareIcon.
  "nothing-public": {
    icon: ShieldCheckIcon,
    title: "Nothing is public",
    description: "No document is shared under your name right now.",
  },
  "empty-conversation": {
    icon: MessageSquareIcon,
    title: "Nothing here yet",
    description: "Ask a question to see it here.",
  },
  // DESIGN11-001: frame library-dc/09, verbatim — the hexagon glyph echoes
  // the frame's mark. No actionLabel: the way back is a real /library link
  // the caller composes through `children` (the sibling branch), never the
  // onAction Button gate — a link is not a command.
  "not-found": {
    icon: HexagonIcon,
    title: "No document with that id",
    description: "It may have been rebuilt under a new id by a later run.",
  },
  withdrawn: {
    icon: ShareIcon,
    title: "This document is no longer shared.",
  },
};

export function EmptyState({ variant, onAction, children }: EmptyStateProps) {
  const { icon: Icon, title, description, actionLabel } = CONTENT[variant];

  return (
    <Empty data-testid={`empty-state-${variant}`} data-variant={variant}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {actionLabel && onAction && (
        <EmptyContent>
          <Button onClick={onAction} size="sm" variant="outline">
            {actionLabel}
          </Button>
        </EmptyContent>
      )}
      {children}
    </Empty>
  );
}
