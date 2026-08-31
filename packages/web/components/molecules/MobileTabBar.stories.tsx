import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { MobileTabBar } from "./MobileTabBar";

const meta = {
  title: "Molecules/MobileTabBar",
  component: MobileTabBar,
  argTypes: {
    active: { control: "inline-radio", options: ["chats", "library"] },
  },
  args: { onNavigate: () => {} },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 390 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MobileTabBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChatsActive: Story = {
  args: { active: "chats" },
};

export const LibraryActive: Story = {
  args: { active: "library" },
};
