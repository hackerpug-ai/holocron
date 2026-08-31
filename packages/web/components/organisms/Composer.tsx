"use client";

import { ArrowUpIcon, SquareIcon } from "lucide-react";
import { useState } from "react";
import type { SlashCommand } from "@/components/molecules/CommandPalette";
import { SlashCommandPopover } from "@/components/molecules/SlashCommandPopover";
import { QuotedPassageChip } from "@/components/QuotedPassageChip";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";

export type ComposerProps = {
  status: "idle" | "streaming";
  onSend: (text: string) => void;
  onStop: () => void;
  onRunCommand: (command: string, argument: string) => void;
  quotedPassage?: { documentTitle: string; passage: string };
  onDismissQuotedPassage?: () => void;
  disabled?: boolean;
};

/**
 * The chat composer sheet (`cockpit-dc/15`, restyled to the Claude/ChatGPT
 * sheet shape 2026-08-31 at the user's direction — one filled well, a
 * block-end toolbar row, a round submit).
 *
 * Built on `input-group`, which is the same primitive `ai-elements`'
 * `prompt-input` builds ITS shell from (`InputGroup` + `InputGroupTextarea` +
 * `InputGroupAddon align="block-end"`) — except this copy is the Base UI one
 * already vendored here and already typechecking. `prompt-input` itself stays
 * out (`BLK-01`): it imports no Radix directly, but its 1413 lines carry an
 * attachment hover-card and a model-picker dropdown whose Base UI seams throw
 * the 7 type errors, and its command surface would be a second copy of the
 * `SlashCommandPopover`/`Command` module the ⌘K palette already owns.
 *
 * Auto-grow is the native `field-sizing-content` on `Textarea`, not a
 * measure-and-set effect.
 */
export function Composer({
  status,
  onSend,
  onStop,
  onRunCommand,
  quotedPassage,
  onDismissQuotedPassage,
  disabled = false,
}: ComposerProps) {
  const [text, setText] = useState("");
  const [selectedCommand, setSelectedCommand] = useState<SlashCommand | null>(
    null,
  );
  const [argument, setArgument] = useState("");
  // The toolbar's Commands button forces the popover open without typing "/".
  const [commandsForcedOpen, setCommandsForcedOpen] = useState(false);

  const slashPopoverOpen = text === "/" || commandsForcedOpen;
  const canSend = text.trim().length > 0 && !disabled;

  const handleChangeText = (next: string) => {
    setText(next);
    // Any keystroke dismisses the forced panel; "/" keeps it open on its own.
    if (commandsForcedOpen) setCommandsForcedOpen(false);
  };

  const handleSelectCommand = (command: SlashCommand) => {
    setCommandsForcedOpen(false);
    if (command.takesArgument) {
      setSelectedCommand(command);
      setText("");
      return;
    }
    onRunCommand(command.name, "");
    setText("");
  };

  const resetArgumentMode = () => {
    setSelectedCommand(null);
    setArgument("");
  };

  const handleRunArgument = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCommand) return;
    onRunCommand(selectedCommand.name, argument);
    resetArgumentMode();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSend(text);
    setText("");
  };

  // Argument mode — the command is committed, so the sheet collapses to a
  // single row: chip, the typed argument, Run. Same well, same border.
  if (selectedCommand) {
    return (
      <form onSubmit={handleRunArgument}>
        <InputGroup className="h-11 rounded-xl">
          <InputGroupAddon align="inline-start">
            {/* `SLASH_COMMANDS` names already carry the leading slash. */}
            <Kbd className="bg-primary/15 font-mono text-primary">
              {selectedCommand.name}
            </Kbd>
          </InputGroupAddon>
          <InputGroupInput
            autoFocus
            className="text-ui-lg"
            onChange={(e) => setArgument(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") resetArgumentMode();
            }}
            placeholder="<topic>"
            value={argument}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="sm" type="submit" variant="default">
              Run
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {quotedPassage && (
        <QuotedPassageChip
          documentTitle={quotedPassage.documentTitle}
          onDismiss={onDismissQuotedPassage}
          passage={quotedPassage.passage}
          variant="draft"
        />
      )}
      <form className="relative" onSubmit={handleSubmit}>
        <InputGroup className="rounded-xl">
          <InputGroupTextarea
            className="max-h-56 min-h-11 px-3.5 pt-3 pb-1 text-ui-lg"
            disabled={disabled}
            onChange={(e) => handleChangeText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder="Ask, search, or type / for commands…"
            rows={1}
            value={text}
          />
          <InputGroupAddon align="block-end" className="justify-between pb-2.5">
            <InputGroupButton
              aria-expanded={slashPopoverOpen}
              className="text-muted-foreground"
              disabled={disabled}
              onClick={() => setCommandsForcedOpen((open) => !open)}
              variant="ghost"
            >
              <Kbd>/</Kbd>
              Commands
            </InputGroupButton>

            {status === "streaming" ? (
              <InputGroupButton
                aria-label="Stop"
                className="rounded-full"
                onClick={onStop}
                size="icon-sm"
                title="Stop"
                variant="destructive"
              >
                <SquareIcon className="fill-current" />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                aria-label="Send"
                // Empty composer rests as a neutral circle, not a faded amber
                // one — `disabled:opacity-50` over `bg-primary` reads as murk.
                className="rounded-full disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
                disabled={!canSend}
                size="icon-sm"
                title="Send"
                type="submit"
                variant="default"
              >
                <ArrowUpIcon />
              </InputGroupButton>
            )}
          </InputGroupAddon>
        </InputGroup>

        {slashPopoverOpen && (
          <div className="absolute bottom-full left-0 mb-2 w-full">
            <SlashCommandPopover onSelect={handleSelectCommand} />
          </div>
        )}
      </form>
    </div>
  );
}
