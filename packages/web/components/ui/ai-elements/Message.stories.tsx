import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Message, MessageContent, MessageResponse } from "./message";

/**
 * `Message` takes `from=`, not `role=` — the registry's highest-frequency
 * false friend, per the PRD. `MessageBranch` and its five sub-components were
 * deleted from the underlying file (PRD "Do NOT build" list — re-generation
 * semantics the BFF does not have); nothing here depends on them.
 *
 * The quoted-passage "sent" variant (G2) and the interrupted-turn
 * `MessageContent` variant are deliberately not stories here — they need
 * stream-state wiring that belongs to the molecule phase, not atoms.
 */
const meta = {
  title: "Components/ai-elements/Message",
  component: Message,
  argTypes: {
    from: {
      control: "inline-radio",
      options: ["user", "assistant"],
      description: "UIMessage role. NOT `role=`.",
    },
  },
} satisfies Meta<typeof Message>;

export default meta;
type Story = StoryObj<typeof meta>;

export const User: Story = {
  args: { from: "user" },
  render: (args) => (
    <Message {...args}>
      <MessageContent>
        <MessageResponse>
          compare HNSW compaction against periodic full rebuild for our write
          pattern
        </MessageResponse>
      </MessageContent>
    </Message>
  ),
};

export const Assistant: Story = {
  args: { from: "assistant" },
  render: (args) => (
    <Message {...args}>
      <MessageContent>
        <MessageResponse>
          For your write pattern — steady nightly appends, no deletes —
          incremental compaction wins on cost and loses on predictability.
        </MessageResponse>
      </MessageContent>
    </Message>
  ),
};
