import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DeviceUnreachableBanner } from "./DeviceUnreachableBanner";

const meta = {
  title: "Molecules/DeviceUnreachableBanner",
  component: DeviceUnreachableBanner,
  argTypes: {
    status: { control: "inline-radio", options: ["asleep", "unauthorized"] },
    variant: { control: "inline-radio", options: ["chats", "library"] },
  },
  args: { onRetry: () => {} },
} satisfies Meta<typeof DeviceUnreachableBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The full state x variant matrix — one story per failure surface. */

export const AsleepLibrary: Story = {
  args: { status: "asleep", variant: "library" },
};

export const AsleepChats: Story = {
  args: { status: "asleep", variant: "chats", lastSeen: "4 min ago" },
};

export const UnauthorizedLibrary: Story = {
  args: { status: "unauthorized", variant: "library" },
};

export const UnauthorizedChats: Story = {
  args: { status: "unauthorized", variant: "chats" },
};
