import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AppShell } from "./AppShell";

const CONVERSATIONS = [
  { id: "1", title: "Q3 infra migration risks", relativeTime: "2h ago" },
  { id: "2", title: "Vendor contract review", relativeTime: "yesterday" },
];

const meta = {
  title: "Organisms/AppShell",
  component: AppShell,
  args: {
    conversations: CONVERSATIONS,
    activeConversationId: "1",
    device: { status: "online", name: "holocron-01" },
    onNewConversation: () => {},
    onRunCommand: () => {},
  },
  parameters: {
    nextjs: { appDirectory: true },
  },
} satisfies Meta<typeof AppShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    children: <div className="p-8 text-foreground">Screen content</div>,
  },
};
