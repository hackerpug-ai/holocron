import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ResearchCard } from "./ResearchCard";

const meta = {
  title: "Organisms/ResearchCard",
  component: ResearchCard,
  args: {
    title: "/deep-research: EU AI Act enforcement timeline",
    onCancel: () => {},
    onRetry: () => {},
  },
} satisfies Meta<typeof ResearchCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Dispatched: Story = {
  args: {
    status: "dispatched",
    progress: 42,
    findingsCount: 3,
    elapsedLabel: "1m 12s",
  },
};

export const Stalled: Story = {
  args: {
    status: "stalled",
    progress: 18,
    findingsCount: 1,
    elapsedLabel: "3m 40s",
  },
};

export const ReducedMotion: Story = {
  args: {
    status: "dispatched",
    progress: 65,
    findingsCount: 5,
    elapsedLabel: "2m 05s",
    reducedMotion: true,
  },
};

/** UC-CHAT-04 AC-4 requires a visible cancelled end-state; no deck draws one — built here, not deferred. */
export const Cancelled: Story = {
  args: {
    status: "cancelled",
    progress: 30,
    findingsCount: 2,
    elapsedLabel: "1m 50s",
  },
};

/** The last frame this component itself renders — the screen swaps it for LibraryRow immediately after. */
export const Finished: Story = {
  args: {
    status: "finished",
    progress: 100,
    findingsCount: 8,
    elapsedLabel: "4m 22s",
  },
};
