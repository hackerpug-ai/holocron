import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ShareStatePip } from "./ShareStatePip";

const meta = {
  title: "Molecules/ShareStatePip",
  component: ShareStatePip,
  argTypes: {
    shared: { control: "boolean" },
    variant: { control: "inline-radio", options: ["badge", "dot"] },
  },
} satisfies Meta<typeof ShareStatePip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Shared: Story = {
  args: { shared: true },
};

export const Unshared: Story = {
  args: { shared: false },
};

export const DotShared: Story = {
  args: { shared: true, variant: "dot" },
};

export const DotUnshared: Story = {
  args: { shared: false, variant: "dot" },
};
