"use client";

import { useState } from "react";
import type { SlashCommand } from "@/components/molecules/CommandPalette";
import { SlashCommandPopover } from "@/components/molecules/SlashCommandPopover";
import { QuotedPassageChip } from "@/components/QuotedPassageChip";
import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ui/ai-elements/prompt-input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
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
 * The chat composer sheet (`cockpit-dc/15`).
 *
 * A WRAPPER over `ai-elements`' `prompt-input` (`BLK-01` resolved 2026-08-31 —
 * the component is vendored at `components/ui/ai-elements/prompt-input.tsx`
 * and typechecks after three Radix→Base UI adaptations; see risk 45). Enter to
 * submit, Shift+Enter for a newline, IME composition safety, paste-to-attach
 * and the submit/stop icon swap all come from `prompt-input` — none of it is
 * reimplemented here.
 *
 * What this wrapper adds is only what is specific to this product: the
 * `ComposerProps` contract the screens already integrate against, the
 * `SlashCommandPopover` command surface (the SAME module the ⌘K palette mounts,
 * not a second implementation), and argument mode.
 *
 * The textarea is controlled because the slash popover keys off the current
 * text. `prompt-input` supports that directly — it spreads caller props onto
 * `InputGroupTextarea` and reads the submitted text from `FormData`.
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

  const streaming = status === "streaming";
  const slashPopoverOpen = text === "/" || commandsForcedOpen;
  const canSend = text.trim().length > 0 && !disabled;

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

  // Argument mode — the command is committed, so the sheet collapses to a
  // single row: chip, the typed argument, Run. Not a `prompt-input` state;
  // built on the same `input-group` primitive `prompt-input` composes.
  if (selectedCommand) {
    return (
      <form onSubmit={handleRunArgument}>
        <InputGroup className="h-11">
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

      {/* `relative` anchors the slash popover, which opens upward. */}
      <div className="relative">
        <PromptInput
          onSubmit={(message) => {
            if (!message.text.trim() || disabled) return;
            onSend(message.text);
            setText("");
          }}
        >
          <PromptInputBody>
            <PromptInputTextarea
              className="text-ui-lg"
              disabled={disabled}
              onChange={(e) => {
                setText(e.target.value);
                // Any keystroke dismisses the forced panel; "/" keeps it open
                // on its own.
                if (commandsForcedOpen) setCommandsForcedOpen(false);
              }}
              placeholder="Ask, search, or type / for commands…"
              value={text}
            />
          </PromptInputBody>

          <PromptInputFooter>
            <PromptInputTools>
              <PromptInputButton
                aria-expanded={slashPopoverOpen}
                className="text-muted-foreground"
                disabled={disabled}
                onClick={() => setCommandsForcedOpen((open) => !open)}
              >
                <Kbd>/</Kbd>
                Commands
              </PromptInputButton>
            </PromptInputTools>

            {/* One button, two jobs — `prompt-input` swaps the icon on
             * `status`; the wrapper swaps what the press MEANS. Stop ends the
             * turn, so it must not submit the form. */}
            <PromptInputSubmit
              aria-label={streaming ? "Stop" : "Send"}
              // An empty composer rests as a neutral circle; `disabled:opacity-50`
              // over `bg-primary` reads as murk rather than "waiting".
              className="rounded-full disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
              disabled={streaming ? false : !canSend}
              onClick={streaming ? onStop : undefined}
              status={streaming ? "streaming" : "ready"}
              type={streaming ? "button" : "submit"}
              variant={streaming ? "destructive" : "default"}
            />
          </PromptInputFooter>
        </PromptInput>

        {slashPopoverOpen && (
          <div className="absolute bottom-full left-0 mb-2 w-full">
            <SlashCommandPopover onSelect={handleSelectCommand} />
          </div>
        )}
      </div>
    </div>
  );
}
