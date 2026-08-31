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
    // Real headings in the DOM so the IntersectionObserver has something to
    // track — a story can't simulate scroll, but the active-state logic
    // needs real target elements to attach to, not a mock.
    (Story) => (
      <div style={{ display: "flex", gap: 32 }}>
        <div style={{ width: 180 }}>
          <Story />
        </div>
        <div style={{ maxWidth: 480 }}>
          {HEADINGS.map((h) => (
            <h3 id={h.id} key={h.id} style={{ margin: "2em 0 0.5em" }}>
              {h.label}
            </h3>
          ))}
        </div>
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
