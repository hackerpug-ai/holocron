import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DocumentBody } from "./DocumentBody";

const RENDERED_MARKDOWN = `# Q3 infra migration risks

Week-one recall fell to 61% on the nightly-append shards[^1], the reason nobody noticed the ingest pattern[^2].

## Recall at fixed k

Recall at fixed *k* stayed flat for the first three days, then dropped sharply once the nightly-append job crossed the shard boundary.

![Recall versus append volume](chart.png "Figure 1 — recall drops past the shard boundary")

## What changed

| Shard class | Age | Recall@10 | Δ vs week 0 |
| --- | --- | --- | --- |
| Hot | 0-2d | 0.94 | — |
| Warm | 3-7d | 0.71 | -0.19 |
| Cold | 8d+ | 0.61 | -0.31 |

> The rebalance postmortem found the same pattern on the July incident — cold shards degrade first, and nobody watches cold-shard recall in the daily dashboard.

[^1]: [Nightly-append benchmark](https://internal.example.com/bench/nightly-append) (internal)
[^2]: [Shard rebalance postmortem, 2026-07-14](https://internal.example.com/postmortems/shard-rebalance)
`;

const BROKEN_FIGURE_MARKDOWN = `# Vendor contract review

The vendor's own uptime chart never loaded on our side.

![Vendor uptime, self-reported](https://this-domain-does-not-resolve.invalid/uptime.png)

No sources cited in this note.
`;

const meta = {
  title: "Organisms/DocumentBody",
  component: DocumentBody,
  args: { assetBase: "/d/abc123/assets" },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[42rem] p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DocumentBody>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Rendered: Story = {
  args: { markdown: RENDERED_MARKDOWN },
};

/** A figure whose image 404s — the broken-state CSS in Figure/globals.css takes over. */
export const BrokenFigure: Story = {
  args: { markdown: BROKEN_FIGURE_MARKDOWN },
};
