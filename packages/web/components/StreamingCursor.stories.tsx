import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { StreamingCursor } from "./StreamingCursor";

const meta = {
  title: "Components/StreamingCursor",
  component: StreamingCursor,
  argTypes: {
    streaming: {
      control: "boolean",
      description:
        "Must go false the instant the stream closes, cancels, or is interrupted.",
    },
  },
  args: { streaming: true },
  decorators: [
    (Story) => (
      <p className="text-ui-lg text-foreground">
        It only inserts, so overlap decay is expected
        <Story />
      </p>
    ),
  ],
} satisfies Meta<typeof StreamingCursor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Streaming: Story = {};

export const StreamClosed: Story = {
  args: { streaming: false },
  parameters: {
    docs: {
      description: {
        story: "Renders nothing — a dead stream must never keep blinking.",
      },
    },
  },
};
