import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { MobileHeader } from "./MobileHeader";

const meta = {
  title: "Molecules/MobileHeader",
  component: MobileHeader,
} satisfies Meta<typeof MobileHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Chats: Story = {
  args: {
    variant: "chats",
    conversationTitle: "Q3 infra migration risks",
    deviceStatus: "online",
  },
};

export const ChatsAsleep: Story = {
  args: {
    variant: "chats",
    conversationTitle: "Q3 infra migration risks",
    deviceStatus: "asleep",
  },
};

export const Library: Story = {
  args: { variant: "library", documentCount: 142, deviceStatus: "online" },
};
