import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SearchMatch } from "./SearchMatch";

const meta = {
  title: "Components/SearchMatch",
  component: SearchMatch,
  argTypes: {
    children: { control: "text", description: "The matched text run." },
  },
  args: { children: "reindex cadence" },
  decorators: [
    (Story) => (
      <div className="max-w-[42rem] rounded-md border border-border bg-card p-4 text-card-foreground text-ui">
        …what did we conclude about <Story /> — was it write volume or wall
        clock…
      </div>
    ),
  ],
} satisfies Meta<typeof SearchMatch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
