import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { LibrarySearchBar } from "./LibrarySearchBar";

const meta = {
  title: "Molecules/LibrarySearchBar",
  component: LibrarySearchBar,
  args: { onQueryChange: () => {}, onOpenPalette: () => {} },
} satisfies Meta<typeof LibrarySearchBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  args: { query: "" },
};

export const Typed: Story = {
  args: { query: "infra migration", resultCount: { shown: 7, total: 142 } },
};

export const KeptThroughDegradation: Story = {
  args: {
    query: "infra migration",
    resultCount: { shown: 7, total: 142 },
    disabled: true,
  },
};
