import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ChatsScreen } from "./ChatsScreen";

const meta = {
  title: "Screens/Chats",
  component: ChatsScreen,
  args: {
    composerStatus: "idle",
    deviceStatus: "online",
    onSend: () => {},
    onStop: () => {},
    onRunCommand: () => {},
    onCancelResearch: () => {},
    onRetryResearch: () => {},
    onRetryDevice: () => {},
    onOpenInLibrary: () => {},
  },
  decorators: [
    (Story) => (
      <div className="h-[700px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ChatsScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  args: { messages: [] },
};

export const Idle: Story = {
  args: {
    messages: [
      {
        id: "1",
        role: "user",
        text: "What changed in the nightly-append shards last week?",
      },
      {
        id: "2",
        role: "assistant",
        text: "Week-one recall fell to 61% on the nightly-append shards — cold shards degrade first.",
      },
    ],
  },
};

export const Streaming: Story = {
  args: {
    composerStatus: "streaming",
    messages: [
      { id: "1", role: "user", text: "Summarize the Q3 migration risks." },
      {
        id: "2",
        role: "assistant",
        text: "Recall dropped sharply once the nightly-append job crossed the shard boundary",
        isStreaming: true,
      },
    ],
  },
};

export const ToolInFlight: Story = {
  args: {
    messages: [
      {
        id: "1",
        role: "user",
        text: "Search the archive for shard rebalance postmortems.",
      },
      {
        id: "2",
        role: "assistant",
        toolCalls: [
          {
            id: "t1",
            toolName: "search_archive",
            state: "input-available",
            input: { query: "shard rebalance postmortem" },
          },
        ],
      },
    ],
  },
};

export const DeviceUnreachable: Story = {
  args: {
    deviceStatus: "asleep",
    messages: [
      {
        id: "1",
        role: "user",
        text: "Dispatch a deep-research run on the vendor contract.",
      },
    ],
  },
};

export const DeviceUnauthorized: Story = {
  args: {
    deviceStatus: "unauthorized",
    messages: [
      {
        id: "1",
        role: "user",
        text: "Dispatch a deep-research run on the vendor contract.",
      },
    ],
  },
};

export const Cancelled: Story = {
  args: {
    messages: [
      { id: "1", role: "user", text: "Run a full archive re-index." },
      {
        id: "2",
        role: "assistant",
        text: "Starting the re-index now…",
        outcome: { kind: "cancelled", stoppedAt: "14:33" },
      },
    ],
  },
};

export const Interrupted: Story = {
  args: {
    messages: [
      {
        id: "1",
        role: "user",
        text: "Search for the July incident postmortem and summarize it.",
      },
      {
        id: "2",
        role: "assistant",
        text: "I found two related postmortems and started reading the first one",
        outcome: {
          kind: "interrupted",
          survivedSummary: "2 searches, 1 fetch, 138 words",
        },
      },
    ],
  },
};

export const LongAnswer: Story = {
  args: {
    messages: [
      {
        id: "1",
        role: "user",
        text: "Give me the full migration risk report.",
      },
      {
        id: "2",
        role: "assistant",
        longAnswer: true,
        text: `## Recall at fixed k\n\nRecall at fixed *k* stayed flat for the first three days, then dropped sharply once the nightly-append job crossed the shard boundary. Cold shards degrade first, and nobody watches cold-shard recall in the daily dashboard.\n\n## What changed\n\nThe rebalance postmortem found the same pattern on the July incident.`,
      },
    ],
  },
};

export const ResearchDispatched: Story = {
  args: {
    messages: [
      {
        id: "1",
        role: "user",
        text: "/deep-research EU AI Act enforcement timeline",
      },
    ],
    researchRun: {
      kind: "running",
      title: "/deep-research: EU AI Act enforcement timeline",
      status: "dispatched",
      progress: 42,
      findingsCount: 3,
      elapsedLabel: "1m 12s",
    },
  },
};

export const ResearchFinished: Story = {
  args: {
    messages: [
      {
        id: "1",
        role: "user",
        text: "/deep-research EU AI Act enforcement timeline",
      },
    ],
    researchRun: {
      kind: "finished",
      document: {
        id: "doc-1",
        title: "EU AI Act enforcement timeline",
        kind: "research",
        shared: false,
      },
    },
  },
};

export const QuotedPassageAttached: Story = {
  args: {
    messages: [],
    quotedPassage: {
      documentTitle: "Q3 infra migration risks",
      passage: "Week-one recall fell to 61% on the nightly-append shards.",
    },
    onDismissQuotedPassage: () => {},
  },
};
