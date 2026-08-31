import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Figure } from "./Figure";

const meta = {
  title: "Molecules/Figure",
  component: Figure,
  argTypes: {
    src: { control: "text" },
    alt: { control: "text" },
    caption: { control: "text" },
    id: {
      control: "text",
      description:
        "Document-unique popover id. A server component has no useId, so the caller supplies it.",
    },
    fullBleed: {
      control: "boolean",
      description: "The one licensed break of the column.",
    },
    first: {
      control: "boolean",
      description: "loading=eager + fetchpriority=high; also the OG hero.",
    },
    figureRatio: {
      control: "text",
      description:
        "CSS aspect-ratio, e.g. '16 / 9'. Also gives the broken state its box height.",
    },
  },
  args: {
    id: "fig-1",
    src: "https://placehold.co/800x450/111820/9fadc0?text=Recall+vs+append+volume",
    alt: "Chart of recall versus append volume",
    caption: "Figure 1 — top-10 overlap against the week-one result.",
  },
  decorators: [
    (Story) => (
      <div className="max-w-[42rem]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Figure>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Measure-width, inside the reading column. Click to enlarge — native popover, no JS. */
export const Default: Story = {};

/**
 * The broken state. Rendered entirely by CSS: a failed <img> stops being
 * replaced content, so its ::after paints the --paper-rule box in place.
 * The figcaption is retained beneath it — never a silent absence.
 */
export const Unavailable: Story = {
  args: {
    id: "fig-broken",
    src: "https://this-domain-does-not-resolve.invalid/broken.png",
    figureRatio: "16 / 9",
  },
};

/** The one licensed break of the column, authored upstream via a #wide marker. */
export const FullBleed: Story = {
  args: { id: "fig-wide", fullBleed: true },
};

/** The document's first figure: eager, high priority, and the OG hero. */
export const FirstFigure: Story = {
  args: { id: "fig-hero", first: true },
};
