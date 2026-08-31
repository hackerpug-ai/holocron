import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { CommandPalette } from "./CommandPalette";

const meta = {
  title: "Molecules/CommandPalette",
  component: CommandPalette,
  args: { open: false, onOpenChange: () => {}, onRun: () => {} },
} satisfies Meta<typeof CommandPalette>;

export default meta;
type Story = StoryObj<typeof meta>;

function Harness() {
  const [open, setOpen] = useState(true);
  return <CommandPalette onOpenChange={setOpen} onRun={() => {}} open={open} />;
}

export const ListView: Story = {
  render: () => <Harness />,
};

export const ArgumentMode: Story = {
  render: () => <Harness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    const item = await canvas.findByText("/research");
    await userEvent.click(item);
    await expect(
      canvas.getByPlaceholderText("Argument for /research…"),
    ).toBeInTheDocument();
  },
};
