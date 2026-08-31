"use client";

import { useState } from "react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Kbd, KbdGroup } from "@/components/ui/kbd";

export type SlashCommand = {
  name: string;
  description: string;
  /** Commands with no argument (`/stats`, `/help`) run immediately on select. */
  takesArgument: boolean;
};

export const SLASH_COMMANDS: SlashCommand[] = [
  {
    name: "/research",
    description: "Single-round run. Returns in about two minutes.",
    takesArgument: true,
  },
  {
    name: "/deep-research",
    description:
      "Multi-round run on the device. Dispatched, then reported on a card.",
    takesArgument: true,
  },
  {
    name: "/search",
    description: "Hybrid search across the archive.",
    takesArgument: true,
  },
  {
    name: "/browse",
    description: "Fetch a URL and file what it says.",
    takesArgument: true,
  },
  {
    name: "/stats",
    description: "Archive size, index age, last reindex.",
    takesArgument: false,
  },
  {
    name: "/help",
    description: "What the agent can execute, and what it cannot.",
    takesArgument: false,
  },
];

export type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `command` is the bare name, e.g. "/research"; `argument` is empty for a no-argument command. */
  onRun: (command: string, argument: string) => void;
};

/**
 * The global ⌘K mount — argument-mode command list, no chat dependency. The
 * inline `/` popover on the composer is a *second* mount point sharing this
 * same command data, deferred with `PromptInput` (BLK-01).
 */
export function CommandPalette({
  open,
  onOpenChange,
  onRun,
}: CommandPaletteProps) {
  const [mode, setMode] = useState<"list" | "argument">("list");
  const [selected, setSelected] = useState<SlashCommand | null>(null);
  const [argument, setArgument] = useState("");

  const reset = () => {
    setMode("list");
    setSelected(null);
    setArgument("");
  };

  const handleSelect = (command: SlashCommand) => {
    if (command.takesArgument) {
      setSelected(command);
      setMode("argument");
      return;
    }
    onRun(command.name, "");
    reset();
    onOpenChange(false);
  };

  const handleArgumentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    onRun(selected.name, argument);
    reset();
    onOpenChange(false);
  };

  return (
    <CommandDialog
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
      open={open}
    >
      {mode === "list" ? (
        <Command>
          <CommandInput placeholder="Type a command or search…" />
          <CommandList>
            <CommandEmpty>No commands match.</CommandEmpty>
            <CommandGroup heading="Commands">
              {SLASH_COMMANDS.map((command) => (
                <CommandItem
                  key={command.name}
                  onSelect={() => handleSelect(command)}
                >
                  <span className="font-mono text-primary">{command.name}</span>
                  <span className="text-muted-foreground">
                    {command.description}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      ) : (
        <form
          className="flex items-center gap-2 p-3"
          onSubmit={handleArgumentSubmit}
        >
          <KbdGroup>
            <Kbd>{selected?.name}</Kbd>
          </KbdGroup>
          <Input
            autoFocus
            className="flex-1"
            onChange={(e) => setArgument(e.target.value)}
            placeholder={`Argument for ${selected?.name}…`}
            value={argument}
          />
        </form>
      )}
    </CommandDialog>
  );
}
