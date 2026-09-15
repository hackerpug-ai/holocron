import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { EmptyState } from "./EmptyState";

const meta = {
  title: "Molecules/EmptyState",
  component: EmptyState,
  argTypes: {
    variant: {
      control: "select",
      options: [
        "device-asleep",
        "empty-archive",
        "no-matches",
        "empty-conversation",
        "withdrawn",
      ],
    },
  },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DeviceAsleep: Story = {
  args: { variant: "device-asleep", onAction: () => {} },
};

/** The no-action contract render — an empty archive offers no control. */
export const EmptyArchive: Story = {
  args: { variant: "empty-archive" },
};

export const NoMatches: Story = {
  args: { variant: "no-matches", onAction: () => {} },
};

export const EmptyConversation: Story = {
  args: { variant: "empty-conversation" },
};

export const Withdrawn: Story = {
  args: { variant: "withdrawn" },
};
