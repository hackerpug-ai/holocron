"use client";

import {
  SLASH_COMMANDS,
  type SlashCommand,
} from "@/components/molecules/CommandPalette";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

export type SlashCommandPopoverProps = {
  onSelect: (command: SlashCommand) => void;
};

/**
 * The composer's inline "/" popover — same `CommandList` module and the same
 * `SLASH_COMMANDS` data as the ⌘K palette (`CommandPalette`), one command
 * surface with two mounts. Positioning/open-state is owned by the composer
 * that renders this (deferred with `PromptInput`, BLK-01); this component is
 * the list itself.
 */
export function SlashCommandPopover({ onSelect }: SlashCommandPopoverProps) {
  return (
    <Command className="rounded-lg border border-border shadow-md">
      <CommandList>
        <CommandEmpty>No commands match.</CommandEmpty>
        <CommandGroup heading="Commands">
          {SLASH_COMMANDS.map((command) => (
            <CommandItem key={command.name} onSelect={() => onSelect(command)}>
              <span className="font-mono text-primary">{command.name}</span>
              <span className="text-muted-foreground">
                {command.description}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}
