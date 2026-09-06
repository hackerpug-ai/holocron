import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { PublicReaderScreen } from "./PublicReaderScreen";

const MARKDOWN = `# Q3 infra migration risks

Week-one recall fell to 61% on the nightly-append shards[^1].

## Recall at fixed k

Recall at fixed *k* stayed flat for the first three days, then dropped sharply.

[^1]: [Nightly-append benchmark](https://internal.example.com/bench) (internal)
`;

const meta = {
  title: "Screens/PublicReader",
  component: PublicReaderScreen,
  args: {
    title: "Q3 infra migration risks",
    markdown: MARKDOWN,
    assetBase: "/d/abc123/assets",
    publisher: "Justin Rich",
    publishedAt: "2026-08-28",
    publishedAtLabel: "28 August 2026",
    category: "Infrastructure",
    readingTime: "6 min",
    wordCount: "1,240 words",
  },
} satisfies Meta<typeof PublicReaderScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Document: Story = {};
