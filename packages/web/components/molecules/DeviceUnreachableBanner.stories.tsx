import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DeviceUnreachableBanner } from "./DeviceUnreachableBanner";

const meta = {
  title: "Molecules/DeviceUnreachableBanner",
  component: DeviceUnreachableBanner,
  argTypes: {
    variant: { control: "inline-radio", options: ["chats", "library"] },
  },
  args: { onRetry: () => {} },
} satisfies Meta<typeof DeviceUnreachableBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Chats: Story = {
  args: { variant: "chats", lastSeen: "4 min ago" },
};

export const Library: Story = {
  args: { variant: "library" },
};
