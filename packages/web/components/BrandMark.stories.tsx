import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { BrandMark } from "./BrandMark";

const meta = {
  title: "Components/BrandMark",
  component: BrandMark,
  argTypes: {
    variant: {
      control: "select",
      options: ["glyph", "glyph+wordmark", "outline", "watermark"],
    },
  },
} satisfies Meta<typeof BrandMark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Glyph: Story = {
  args: { variant: "glyph" },
};

export const GlyphWordmark: Story = {
  args: { variant: "glyph+wordmark" },
};

export const Outline: Story = {
  args: { variant: "outline" },
};

export const Watermark: Story = {
  args: { variant: "watermark" },
  decorators: [
    (Story) => (
      <div className="bg-muted p-6">
        <Story />
      </div>
    ),
  ],
};
