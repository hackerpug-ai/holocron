import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { NavRail } from "./NavRail";

const CONVERSATIONS = [
  { id: "1", title: "Q3 infra migration risks", relativeTime: "2h ago" },
  { id: "2", title: "Vendor contract review", relativeTime: "yesterday" },
  { id: "3", title: "Deep research: EU AI Act", relativeTime: "21 Aug" },
];

const meta = {
  title: "Organisms/NavRail",
  component: NavRail,
  args: {
    conversations: CONVERSATIONS,
    activeConversationId: "1",
    onNavigate: () => {},
    onSelectConversation: () => {},
    onNewConversation: () => {},
    onOpenPalette: () => {},
  },
  decorators: [
    (Story) => (
      <div className="h-[600px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NavRail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ExpandedChatsActive: Story = {
  args: { activeDestination: "chats" },
};

export const ExpandedLibraryActive: Story = {
  args: { activeDestination: "library" },
};

export const ExpandedAsleep: Story = {
  args: { activeDestination: "chats", asleep: true },
};

export const Collapsed: Story = {
  args: { activeDestination: "chats", collapsed: true },
};
