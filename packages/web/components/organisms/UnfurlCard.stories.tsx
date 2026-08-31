import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { UnfurlCard } from "./UnfurlCard";

const meta = {
  title: "Organisms/UnfurlCard",
  component: UnfurlCard,
} satisfies Meta<typeof UnfurlCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Hero: Story = {
  args: {
    variant: "hero",
    title: "Q3 infra migration risks",
    description: "A deep-research run on the nightly-append shard rollout.",
    imageUrl: "https://placehold.co/600x630/1e2a3b/e8e4de",
  },
};

export const NoFigure: Story = {
  args: {
    variant: "no-figure",
    title: "EU AI Act enforcement timeline",
    description: "What changes for deployers between now and Q2 2027.",
  },
};

export const Withdrawn: Story = {
  args: { variant: "withdrawn" },
};
