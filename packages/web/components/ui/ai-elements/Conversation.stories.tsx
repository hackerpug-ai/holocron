import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
} from "./conversation";
import { Message, MessageContent, MessageResponse } from "./message";

/**
 * Edited from upstream: `ConversationDownload` was deleted (PRD "Do NOT
 * build" list). `Conversation` was kept over shadcn's own `MessageScroller`
 * primitive — the manifest's `ecosystemLibs.aiChat` already chose ai-elements
 * for its `UIMessage`-typed integration; `MessageScroller` has no message
 * typing at all. See `build-plan.md` §2.
 */
const meta = {
  title: "Components/ai-elements/Conversation",
  component: Conversation,
  args: { children: null },
} satisfies Meta<typeof Conversation>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithMessages: Story = {
  render: () => (
    <div className="h-80 rounded-md border border-border">
      <Conversation>
        <ConversationContent>
          <Message from="user">
            <MessageContent>
              <MessageResponse>
                what did we conclude about reindex cadence — was it write volume
                or wall clock
              </MessageResponse>
            </MessageContent>
          </Message>
          <Message from="assistant">
            <MessageContent>
              <MessageResponse>
                Write volume. You landed on every 400k appended chunks.
              </MessageResponse>
            </MessageContent>
          </Message>
        </ConversationContent>
      </Conversation>
    </div>
  ),
};

export const Empty: Story = {
  render: () => (
    <div className="h-80 rounded-md border border-border">
      <Conversation>
        <ConversationContent>
          <ConversationEmptyState
            description="Ask a question to see it here"
            title="Nothing here yet"
          />
        </ConversationContent>
      </Conversation>
    </div>
  ),
};
