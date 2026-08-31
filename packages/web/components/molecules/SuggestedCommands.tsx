import { Kbd } from "@/components/ui/kbd";

export type SuggestedCommand = {
  label: string;
  onSelect: () => void;
};

export type SuggestedCommandsProps = {
  commands: SuggestedCommand[];
  /** The `⌘K` hint chip shown alongside the command suggestions. */
  onOpenPalette?: () => void;
};

/**
 * The chip row under "Nothing here yet" — composed into `EmptyState` via its
 * `children` slot on `empty-conversation`, not hardcoded into that component
 * (an empty-state variant shouldn't own chat-command knowledge). Confirmed
 * by rendering: `/deep-research`, `/search`, and a `⌘K` hint.
 */
export function SuggestedCommands({
  commands,
  onOpenPalette,
}: SuggestedCommandsProps) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {commands.map((command) => (
        <button
          className="rounded-md border border-border px-2.5 py-1 font-mono text-primary text-ui-sm hover:bg-muted"
          key={command.label}
          onClick={command.onSelect}
          type="button"
        >
          {command.label}
        </button>
      ))}
      {onOpenPalette && (
        <button onClick={onOpenPalette} type="button">
          <Kbd>⌘K</Kbd>
        </button>
      )}
    </div>
  );
}
