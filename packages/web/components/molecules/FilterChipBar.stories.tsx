import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { FilterChipBar } from "./FilterChipBar";

const FACETS = [
  {
    key: "category",
    label: "Category",
    options: [
      { value: "infra", label: "Infrastructure" },
      { value: "product", label: "Product" },
    ],
  },
  {
    key: "type",
    label: "Research type",
    options: [
      { value: "deep", label: "Deep research" },
      { value: "search", label: "Search" },
    ],
  },
  {
    key: "status",
    label: "Status",
    options: [
      { value: "done", label: "Done" },
      { value: "running", label: "Running" },
    ],
  },
  {
    key: "share",
    label: "Share state",
    options: [{ value: "shared", label: "Shared" }],
  },
];

const meta = {
  title: "Molecules/FilterChipBar",
  component: FilterChipBar,
  args: { facets: FACETS, onValuesChange: () => {}, onClearAll: () => {} },
} satisfies Meta<typeof FilterChipBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoneActive: Story = {
  args: { values: {} },
};

export const Active: Story = {
  args: { values: { category: ["infra"], status: ["done"] } },
};

export const Audit: Story = {
  args: {
    values: { share: ["shared"] },
    emphasizedOption: { facetKey: "share", value: "shared" },
  },
};
