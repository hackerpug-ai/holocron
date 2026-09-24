"use client";

import type { ToolUIPart } from "ai";
import { DeviceUnreachableBanner } from "@/components/molecules/DeviceUnreachableBanner";
import { EmptyState } from "@/components/molecules/EmptyState";
import { SuggestedCommands } from "@/components/molecules/SuggestedCommands";
import { Composer } from "@/components/organisms/Composer";
import { LibraryRow } from "@/components/organisms/LibraryRow";
import {
  ResearchCard,
  type ResearchCardStatus,
} from "@/components/organisms/ResearchCard";
import { StreamingCursor } from "@/components/StreamingCursor";
import type { LibraryDocument } from "@/components/screens/LibraryScreen";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ui/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ui/ai-elements/message";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "@/components/ui/ai-elements/reasoning";
import {
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "@/components/ui/ai-elements/tool";

export type ChatToolCall = {
  id: string;
  toolName: string;
  state: ToolUIPart["state"];
  input?: unknown;
  output?: unknown;
  errorText?: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text?: string;
  isStreaming?: boolean;
  /** Adopts document typography past 500 words — a zero-motion zone. */
  longAnswer?: boolean;
  /** The turn-outcome marker. Never shares a label with ResearchCard's own device-job Cancel. */
  outcome?:
    | { kind: "cancelled"; stoppedAt: string }
    | { kind: "interrupted"; survivedSummary: string };
  reasoning?: { text: string; isStreaming: boolean };
  toolCalls?: ChatToolCall[];
};

export type ChatsScreenProps = {
  messages: ChatMessage[];
  composerStatus: "idle" | "streaming";
  deviceStatus: "online" | "asleep" | "unauthorized";
  researchRun?:
    | {
        kind: "running";
        title: string;
        status: ResearchCardStatus;
        progress: number;
        findingsCount: number;
        elapsedLabel: string;
      }
    | { kind: "finished"; document: LibraryDocument };
  quotedPassage?: { documentTitle: string; passage: string };
  onSend: (text: string) => void;
  onStop: () => void;
  onRunCommand: (command: string, argument: string) => void;
  onDismissQuotedPassage?: () => void;
  onCancelResearch?: () => void;
  onRetryResearch?: () => void;
  onRetryDevice?: () => void;
  onOpenInLibrary?: () => void;
};

const SUGGESTED_COMMANDS = [
  { label: "/deep-research", onSelect: () => {} },
  { label: "/search", onSelect: () => {} },
];

/**
 * `/chats/[[...conversationId]]`. `command-palette` is not a state this
 * screen owns — the palette is mounted once in `AppShell` (⌘K, reachable
 * from Library too); see `CommandPalette`'s own stories for that state
 * rather than a duplicate here. All 9 declared states otherwise: `empty`,
 * `idle`, `streaming`, `tool-in-flight`, `device-unreachable`, `cancelled`,
 * `interrupted`, `long-answer` map to `messages`/`deviceStatus` shapes.
 */
export function ChatsScreen({
  messages,
  composerStatus,
  deviceStatus,
  researchRun,
  quotedPassage,
  onSend,
  onStop,
  onRunCommand,
  onDismissQuotedPassage,
  onCancelResearch,
  onRetryResearch,
  onRetryDevice,
  onOpenInLibrary,
}: ChatsScreenProps) {
  // Any non-online value (asleep, unauthorized) renders the failure banner
  // and disables the composer — no stale cache render side.
  const offline = deviceStatus !== "online";

  return (
    <div className="flex h-full flex-col" data-share-surface="conversation">
      {offline && (
        <DeviceUnreachableBanner
          onRetry={onRetryDevice}
          status={deviceStatus === "asleep" ? "asleep" : "unauthorized"}
          variant="chats"
        />
      )}

      <Conversation>
        {/* Transcript and composer share ONE column, so the composer's edges
         * line up with the text measure instead of spanning the viewport.
         * `--measure` + the wrapper's own 2rem of padding, so `.typeset`
         * (which caps at `--measure`) fills the column exactly. */}
        <ConversationContent className="mx-auto w-full max-w-[calc(var(--measure)+2rem)]">
          {messages.length === 0 ? (
            <EmptyState variant="empty-conversation">
              <SuggestedCommands commands={SUGGESTED_COMMANDS} />
            </EmptyState>
          ) : (
            messages.map((message) => (
              <Message from={message.role} key={message.id}>
                {message.reasoning && (
                  <Reasoning isStreaming={message.reasoning.isStreaming}>
                    <ReasoningTrigger />
                    <ReasoningContent>
                      {message.reasoning.text}
                    </ReasoningContent>
                  </Reasoning>
                )}
                {message.toolCalls?.map((call) => (
                  <Tool
                    defaultOpen={call.state !== "output-available"}
                    key={call.id}
                  >
                    <ToolHeader
                      state={call.state}
                      toolName={call.toolName}
                      type="dynamic-tool"
                    />
                    <ToolContent>
                      {call.input !== undefined && (
                        <ToolInput input={call.input} />
                      )}
                      <ToolOutput
                        errorText={call.errorText}
                        output={call.output}
                      />
                    </ToolContent>
                  </Tool>
                ))}
                <MessageContent
                  className={
                    message.longAnswer ? "typeset max-w-none" : undefined
                  }
                >
                  {message.text && (
                    <MessageResponse>{message.text}</MessageResponse>
                  )}
                  {message.isStreaming && <StreamingCursor streaming />}
                </MessageContent>
                {message.outcome?.kind === "cancelled" && (
                  <div className="flex items-center gap-1.5 text-muted-foreground text-ui-sm">
                    <span
                      aria-hidden
                      className="size-1.5 rounded-full bg-muted-foreground"
                    />
                    Stopped · you pressed Stop at {message.outcome.stoppedAt}
                  </div>
                )}
                {message.outcome?.kind === "interrupted" && (
                  <div className="flex flex-col gap-1 text-ui-sm">
                    <div className="flex items-center gap-1.5 text-destructive">
                      <span
                        aria-hidden
                        className="size-1.5 rounded-full bg-destructive"
                      />
                      Interrupted · connection dropped
                    </div>
                    <span className="text-muted-foreground">
                      What survived: {message.outcome.survivedSummary}
                    </span>
                  </div>
                )}
              </Message>
            ))
          )}

          {researchRun?.kind === "running" && (
            <ResearchCard
              elapsedLabel={researchRun.elapsedLabel}
              findingsCount={researchRun.findingsCount}
              onCancel={onCancelResearch ?? (() => {})}
              onRetry={onRetryResearch}
              progress={researchRun.progress}
              status={researchRun.status}
              title={researchRun.title}
            />
          )}
          {researchRun?.kind === "finished" && (
            <LibraryRow
              {...researchRun.document}
              onOpenInLibrary={onOpenInLibrary}
              variant="research-finished"
            />
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="mx-auto w-full max-w-[calc(var(--measure)+2rem)] px-4 pb-4">
        <Composer
          disabled={offline}
          onDismissQuotedPassage={onDismissQuotedPassage}
          onRunCommand={onRunCommand}
          onSend={onSend}
          onStop={onStop}
          quotedPassage={quotedPassage}
          status={composerStatus}
        />
      </div>
      <span data-share-surface="collection" hidden />
      <span data-share-surface="filter-view" hidden />
      <span data-share-surface="research-card" hidden />
    </div>
  );
}
