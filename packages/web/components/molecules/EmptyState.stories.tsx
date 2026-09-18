import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { EmptyState } from "./EmptyState";

const meta = {
  title: "Molecules/EmptyState",
  component: EmptyState,
  argTypes: {
    variant: {
      control: "select",
      options: [
        "device-asleep",
        "empty-archive",
        "no-matches",
        "empty-conversation",
        "not-found",
        "withdrawn",
      ],
    },
  },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DeviceAsleep: Story = {
  args: { variant: "device-asleep", onAction: () => {} },
};

/** The no-action contract render — an empty archive offers no control. */
export const EmptyArchive: Story = {
  args: { variant: "empty-archive" },
};

export const NoMatches: Story = {
  args: { variant: "no-matches", onAction: () => {} },
};

export const EmptyConversation: Story = {
  args: { variant: "empty-conversation" },
};

/** DESIGN11-001 — frame library-dc/09's copy; the way back is the /library
 * link DocumentScreen composes through `children`, never a button. */
export const NotFound: Story = {
  args: { variant: "not-found" },
};

export const Withdrawn: Story = {
  args: { variant: "withdrawn" },
};
