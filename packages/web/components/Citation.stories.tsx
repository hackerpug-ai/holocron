import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Citation } from "./Citation";

/**
 * Renders only inside the reading measure. Chosen treatment: superscript
 * numeral. See `.spec/prds/web-client/designs/gap-designs.html` G1 for the
 * three alternatives considered and why each was rejected or deferred.
 */
const meta = {
  title: "Components/Citation",
  component: Citation,
  argTypes: {
    index: { control: "number", description: "The citation number." },
    href: {
      control: "text",
      description: "Anchor to the matching source-list entry.",
    },
  },
  args: { index: 1, href: "#src-1" },
  decorators: [
    (Story) => (
      <div className="measure max-w-[42rem] bg-paper p-6">
        <p
          className="text-body text-paper-ink"
          style={{ fontFamily: "var(--font-reading)" }}
        >
          Recall at fixed <em>k</em> stayed almost perfectly flat across the
          nine months, which is the reason nobody noticed
          <Story />.
        </p>
      </div>
    ),
  ],
} satisfies Meta<typeof Citation>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const HigherIndex: Story = {
  args: { index: 12, href: "#src-12" },
};
