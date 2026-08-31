import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Composer } from "./Composer";

const meta = {
  title: "Organisms/Composer",
  component: Composer,
  args: {
    status: "idle",
    onSend: () => {},
    onStop: () => {},
    onRunCommand: () => {},
  },
  decorators: [
    (Story) => (
      <div className="flex h-[400px] w-[560px] flex-col justify-end">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Composer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Streaming: Story = {
  args: { status: "streaming" },
};

/** Type "/" in the textarea to see the popover open — its own local state, not a prop. */
export const SlashPopoverOpen: Story = {};

/** Select a command that takes an argument (e.g. /research) to see this mode — its own local state. */
export const ArgumentMode: Story = {};

export const QuotedPassageAttached: Story = {
  args: {
    quotedPassage: {
      documentTitle: "Q3 infra migration risks",
      passage: "Week-one recall fell to 61% on the nightly-append shards.",
    },
    onDismissQuotedPassage: () => {},
  },
};
