import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SlashCommandPopover } from "./SlashCommandPopover";

const meta = {
  title: "Molecules/SlashCommandPopover",
  component: SlashCommandPopover,
  args: { onSelect: () => {} },
} satisfies Meta<typeof SlashCommandPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
