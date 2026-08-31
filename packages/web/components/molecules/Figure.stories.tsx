import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Figure } from "./Figure";

const meta = {
  title: "Molecules/Figure",
  component: Figure,
  argTypes: {
    src: { control: "text" },
    alt: { control: "text" },
    caption: { control: "text" },
    fullBleed: {
      control: "boolean",
      description: "The one licensed break of the column.",
    },
    first: {
      control: "boolean",
      description: "loading=eager + fetchpriority=high; also the OG hero.",
    },
    mode: {
      control: "inline-radio",
      options: ["public", "authed"],
      description: "public = native popover, zero JS. authed = shadcn Dialog.",
    },
  },
  args: {
    src: "https://placehold.co/800x450/111820/9fadc0?text=Recall+vs+append+volume",
    alt: "Chart of recall versus append volume",
    caption: "Figure 1 — top-10 overlap against the week-one result.",
    mode: "authed",
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: "42rem" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Figure>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Public: Story = {
  args: { mode: "public" },
};

export const Unavailable: Story = {
  args: { src: "https://this-domain-does-not-resolve.invalid/broken.png" },
};

export const FullBleed: Story = {
  args: { fullBleed: true },
};
