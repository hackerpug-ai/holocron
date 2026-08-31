import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DocumentScreen } from "./DocumentScreen";

const MARKDOWN = `# Q3 infra migration risks

Week-one recall fell to 61% on the nightly-append shards[^1].

Select any sentence in this paragraph to see the "Ask about this" affordance appear.

[^1]: [Nightly-append benchmark](https://internal.example.com/bench) (internal)
`;

const meta = {
  title: "Screens/Document",
  component: DocumentScreen,
  args: {
    found: true,
    markdown: MARKDOWN,
    assetBase: "/library/doc-1/assets",
    publisher: "Justin Rich",
    publishedAt: "2026-08-28",
    category: "Infrastructure",
    readingTime: "6 min",
    wordCount: "1,240 words",
    shared: false,
    deviceStatus: "online",
    onToggleShare: () => {},
  },
  parameters: {
    nextjs: { appDirectory: true },
  },
} satisfies Meta<typeof DocumentScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Document: Story = {};

/** Select a sentence in the canvas to see AskAboutThis appear — its own selection state, not a prop. */
export const TextSelected: Story = {};

export const NotFound: Story = {
  args: { found: false },
};

export const DeviceAsleep: Story = {
  args: {
    deviceStatus: "asleep",
    shared: true,
    shareUrl: "https://docs.holocrnlib.com/d/abc123",
  },
};
