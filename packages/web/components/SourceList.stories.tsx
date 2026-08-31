import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SourceList } from "./SourceList";

const meta = {
  title: "Components/SourceList",
  component: SourceList,
  argTypes: {
    entries: {
      control: "object",
      description: "One row per citation, in order.",
    },
  },
  args: {
    entries: [
      {
        id: "src-1",
        href: "#",
        title: "Recall stability under append-only ingest",
        meta: "Internal benchmark · 11 March 2026",
      },
      {
        id: "src-2",
        href: "#",
        title: "HNSW neighbourhood churn in long-lived graphs",
        meta: "arXiv:2603.04417 · retrieved 22 August 2026",
      },
    ],
  },
  decorators: [
    (Story) => (
      <div className="measure max-w-[42rem] bg-paper p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SourceList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NoMeta: Story = {
  args: {
    entries: [
      { id: "src-1", href: "#", title: "A source with no metadata line" },
    ],
  },
};
