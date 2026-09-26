import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { FilterBar } from "./FilterBar";

const FACETS = [
  {
    key: "category",
    label: "Category",
    options: [
      { value: "infra", label: "Infrastructure" },
      { value: "product", label: "Product" },
      { value: "target-company-research", label: "Target company research" },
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
    options: [
      { value: "shared", label: "Shared" },
      { value: "unshared", label: "Unshared" },
    ],
  },
];

const meta = {
  title: "Molecules/FilterBar",
  component: FilterBar,
  args: { facets: FACETS, onValuesChange: () => {}, onClearAll: () => {} },
} satisfies Meta<typeof FilterBar>;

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

/** The share facet carrying LIB13-002's archive-wide public count; every
 * other facet is unchanged (a summary is optional data, never computed). */
const SHARE_SUMMARY_FACETS = FACETS.map((facet) =>
  facet.key === "share" ? { ...facet, summary: "26 public" } : facet,
);

export const ShareSummary: Story = {
  args: { facets: SHARE_SUMMARY_FACETS, values: {} },
};

export const AuditShareSummary: Story = {
  args: {
    facets: SHARE_SUMMARY_FACETS,
    values: { share: ["shared"] },
    emphasizedOption: { facetKey: "share", value: "shared" },
  },
};
