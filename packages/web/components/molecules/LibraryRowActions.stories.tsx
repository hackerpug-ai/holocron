import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { LibraryRowActions } from "./LibraryRowActions";

const meta = {
  title: "Molecules/LibraryRowActions",
  component: LibraryRowActions,
  argTypes: {
    url: { control: "text" },
    shared: { control: "boolean" },
  },
  args: {
    url: "https://docs.holocrnlib.com/d/7bK9m2Qx",
    shared: false,
    onCopyLink: () => {},
    onToggleShare: () => {},
  },
} satisfies Meta<typeof LibraryRowActions>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Unshared: Story = {};

export const Shared: Story = {
  args: { shared: true },
};
