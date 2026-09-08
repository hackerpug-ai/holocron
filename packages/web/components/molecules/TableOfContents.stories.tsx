import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { TableOfContents } from "./TableOfContents";

const HEADINGS = [
  { id: "what-actually-degrades", label: "What actually degrades" },
  { id: "recall-at-fixed-k", label: "Recall at fixed k" },
  { id: "neighbourhood-churn", label: "Neighbourhood churn" },
  { id: "what-we-changed", label: "What we changed" },
];

const meta = {
  title: "Molecules/TableOfContents",
  component: TableOfContents,
  args: { headings: HEADINGS },
  decorators: [
    // The component is now zero-JS server-rendered chrome (READ04-002): no
    // observer, no active state, nothing to attach to. The decorator only
    // gives the absolutely-positioned `.reading-outline` a positioned
    // ancestor, matching `.reading-column` in the real page.
    (Story) => (
      <div style={{ position: "relative", width: 240 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TableOfContents>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Empty: Story = {
  args: { headings: [] },
};
