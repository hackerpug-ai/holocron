import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { EmptyState } from "./EmptyState";
import { SuggestedCommands } from "./SuggestedCommands";

const meta = {
  title: "Molecules/SuggestedCommands",
  component: SuggestedCommands,
  args: {
    commands: [
      { label: "/deep-research", onSelect: () => {} },
      { label: "/search", onSelect: () => {} },
    ],
    onOpenPalette: () => {},
  },
} satisfies Meta<typeof SuggestedCommands>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ComposedIntoEmptyState: Story = {
  render: (args) => (
    <EmptyState variant="empty-conversation">
      <SuggestedCommands {...args} />
    </EmptyState>
  ),
};
