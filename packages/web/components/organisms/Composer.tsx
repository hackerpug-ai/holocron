"use client";

import { SquareIcon } from "lucide-react";
import { useState } from "react";
import type { SlashCommand } from "@/components/molecules/CommandPalette";
import { SlashCommandPopover } from "@/components/molecules/SlashCommandPopover";
import { QuotedPassageChip } from "@/components/QuotedPassageChip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Textarea } from "@/components/ui/textarea";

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
 * The chat composer sheet (`cockpit-dc/15`). Built directly on this
 * project's already-vendored Base UI primitives (Textarea, Button, Kbd) per
 * BLK-01's resolution — `ai-elements`' `prompt-input` is Radix-based, failed
 * 7 type errors against this Base UI registry, and is Open Code with no
 * upstream to track. Same `SlashCommandPopover` command surface as the ⌘K
 * palette, a second mount, not a second implementation.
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

  const slashPopoverOpen = text === "/";

  const handleSelectCommand = (command: SlashCommand) => {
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

  if (selectedCommand) {
    return (
      <form
        className="flex items-center gap-2 rounded-lg border border-input p-2.5"
        onSubmit={handleRunArgument}
      >
        <Kbd>{selectedCommand.name}</Kbd>
        <Input
          autoFocus
          className="flex-1"
          onChange={(e) => setArgument(e.target.value)}
          placeholder="<topic>"
          value={argument}
        />
        <Button size="sm" type="submit">
          Run
        </Button>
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
      <form
        className="relative flex items-end gap-2 rounded-lg border border-input p-2.5"
        onSubmit={handleSubmit}
      >
        <Textarea
          className="min-h-0 resize-none border-0 p-0 text-ui-lg shadow-none focus-visible:ring-0"
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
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
        {status === "streaming" ? (
          <Button
            onClick={onStop}
            size="sm"
            type="button"
            variant="destructive"
          >
            <SquareIcon />
            Stop
          </Button>
        ) : (
          <Button disabled={disabled || !text.trim()} size="sm" type="submit">
            Send
          </Button>
        )}
        {slashPopoverOpen && (
          <div className="absolute bottom-full left-0 mb-2 w-full">
            <SlashCommandPopover onSelect={handleSelectCommand} />
          </div>
        )}
      </form>
    </div>
  );
}
