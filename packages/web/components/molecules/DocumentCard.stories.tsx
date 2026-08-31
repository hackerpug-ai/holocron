import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DocumentCard } from "./DocumentCard";

const meta = {
  title: "Molecules/DocumentCard",
  component: DocumentCard,
  argTypes: {
    title: { control: "text" },
    kind: { control: "select", options: ["research", "transcript", "digest"] },
    snippet: { control: "text" },
    date: { control: "text" },
    url: { control: "text" },
    shared: { control: "boolean" },
  },
  args: {
    title: "Retrieval drift in long-lived embedding stores",
    kind: "research",
    snippet:
      "Recall at fixed k fell thirty-eight percent while every dashboard we owned stayed green.",
    date: "28 Aug",
    url: "https://docs.holocrnlib.com/d/7bK9m2Qx",
    shared: false,
    onCopyLink: () => {},
    onToggleShare: () => {},
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 400 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DocumentCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Shared: Story = {
  args: { shared: true },
};

export const NoSnippet: Story = {
  args: { snippet: undefined },
};

export const NoActions: Story = {
  args: { onCopyLink: undefined, onToggleShare: undefined },
};
