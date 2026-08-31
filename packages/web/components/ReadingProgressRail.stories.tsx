import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ReadingProgressRail } from "./ReadingProgressRail";

const meta = {
  title: "Components/ReadingProgressRail",
  component: ReadingProgressRail,
  parameters: {
    docs: {
      description: {
        component:
          "Scroll the story canvas — the fill tracks scroll position via a CSS scroll-driven animation, no JS.",
      },
    },
  },
} satisfies Meta<typeof ReadingProgressRail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: [
    (Story) => (
      <div>
        <Story />
        <div className="space-y-4 p-8">
          {Array.from({ length: 30 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static decorative filler, never reordered
            <p className="text-body" key={i}>
              Scroll to see the reading progress rail fill at the top of the
              viewport track this page's scroll position.
            </p>
          ))}
        </div>
      </div>
    ),
  ],
};
