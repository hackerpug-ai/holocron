import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ConversationRow } from "./ConversationRow";

const meta = {
  title: "Molecules/ConversationRow",
  component: ConversationRow,
  args: {
    title: "Q3 infra migration risks",
    relativeTime: "2h ago",
    onSelect: () => {},
  },
} satisfies Meta<typeof ConversationRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Resting: Story = {};

export const Active: Story = {
  args: { active: true },
};

export const Yesterday: Story = {
  args: { relativeTime: "yesterday" },
};

export const Weekday: Story = {
  args: { relativeTime: "Tuesday" },
};

export const DateFormat: Story = {
  args: { relativeTime: "21 Aug" },
};
