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
        "nothing-public",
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

/** DESIGN13-003 — the Shared-filter zero answers the security question in
 * words; an answer carries no button (the FilterBar's Clear filters is the
 * way back), so no onAction here either. */
export const NothingPublic: Story = {
  args: { variant: "nothing-public" },
};

/** DESIGN11-001 — frame library-dc/09's copy; the way back is the /library
 * link DocumentScreen composes through `children`, never a button. */
export const NotFound: Story = {
  args: { variant: "not-found" },
};

export const Withdrawn: Story = {
  args: { variant: "withdrawn" },
};
