import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Reasoning, ReasoningContent, ReasoningTrigger } from "./reasoning";

/**
 * Edited from upstream: the 1000ms `setTimeout` auto-close is gone — closing
 * now happens on the same tick as the streaming→false transition, and the
 * resting trigger label reads "Reasoned" rather than "Thought for N seconds".
 * Motion binds to state, never to time; a duration label invites the reader
 * to treat elapsed time as progress. See `gap-designs.html` G3.
 */
const meta = {
  title: "Components/ai-elements/Reasoning",
  component: Reasoning,
  argTypes: {
    isStreaming: { control: "boolean" },
  },
  args: { isStreaming: false },
} satisfies Meta<typeof Reasoning>;

export default meta;
type Story = StoryObj<typeof meta>;

const body =
  "The claim is about set overlap, not similarity score. Need to check whether the nightly append job rewrites neighbourhoods or only inserts.";

export const Streaming: Story = {
  args: { isStreaming: true },
  render: (args) => (
    <Reasoning {...args}>
      <ReasoningTrigger />
      <ReasoningContent>{body}</ReasoningContent>
    </Reasoning>
  ),
};

export const Complete: Story = {
  args: { isStreaming: false, defaultOpen: true },
  render: (args) => (
    <Reasoning {...args}>
      <ReasoningTrigger />
      <ReasoningContent>{body}</ReasoningContent>
    </Reasoning>
  ),
};
