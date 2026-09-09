import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { UnfurlCard } from "./UnfurlCard";

/**
 * Pixel-review stories for the 1200x630 OG unfurl card's DOM mirror.
 *
 * These previews mirror READ03-003's Satori composition (OGCard) style for
 * style — both consume `components/og/og-card-styles.ts`, so what is
 * reviewed here is what the raster renders. The three args sets use the
 * sprint's locked PLAT-011 title literals so a story can be compared
 * directly against the lane's live cards. The cards render at their true
 * 1200x630 size: that fixed canvas IS the review target.
 */
const meta = {
  title: "Organisms/UnfurlCard",
  component: UnfurlCard,
} satisfies Meta<typeof UnfurlCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Hero: Story = {
  args: {
    variant: "hero",
    title: "Edge Inference Cost Curves",
    heroImageUrl: "https://placehold.co/900x1100/1e2a3b/e8e4de",
  },
};

export const NoHero: Story = {
  args: {
    variant: "no-hero",
    title: "Usage-based billing rollout",
  },
};

export const Withdrawn: Story = {
  args: { variant: "withdrawn" },
};

export const AllVariants: Story = {
  // The render composes each variant's own args explicitly; the story-level
  // args only satisfy the required-variant prop typing.
  args: { variant: "hero" },
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <UnfurlCard {...Hero.args} />
      <UnfurlCard {...NoHero.args} />
      <UnfurlCard {...Withdrawn.args} />
    </div>
  ),
};
