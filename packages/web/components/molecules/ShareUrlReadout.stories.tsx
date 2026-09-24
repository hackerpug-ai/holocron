import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ShareUrlReadout } from "./ShareUrlReadout";

const SHARE_URL =
  "https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6";

const meta = {
  title: "Molecules/ShareUrlReadout",
  component: ShareUrlReadout,
  args: {
    url: SHARE_URL,
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 780 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ShareUrlReadout>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The row mount's size. The address still wraps; it is not ellipsized. */
export const Narrow: Story = {
  args: { className: "text-ui-sm" },
  decorators: [
    (Story) => (
      <div style={{ width: 240 }}>
        <Story />
      </div>
    ),
  ],
};
