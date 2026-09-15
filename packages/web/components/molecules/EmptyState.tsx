import {
  CloudOffIcon,
  FileSearchIcon,
  InboxIcon,
  MessageSquareIcon,
  ShareIcon,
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
  | "empty-conversation"
  | "withdrawn";

export type EmptyStateProps = {
  variant: EmptyStateVariant;
  /** Fires the variant's one action — Retry / Start a run / Clear filters. No-op for
   * `empty-conversation` (its hint isn't a button) and `withdrawn` (no action at all). */
  onAction?: () => void;
  /** Composed content below the header — e.g. `SuggestedCommands` on `empty-conversation`. */
  children?: React.ReactNode;
};

/**
 * One composition, five uses, at most one action each — the deck's own rule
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
  "empty-conversation": {
    icon: MessageSquareIcon,
    title: "Nothing here yet",
    description: "Ask a question to see it here.",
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
