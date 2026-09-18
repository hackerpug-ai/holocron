import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { LibraryScreen } from "./LibraryScreen";

// Real facet vocabulary (the seeded archive's values verbatim; statuses
// capitalized) — never placeholder words like infra/done.
const FACETS = [
  {
    key: "category",
    label: "Category",
    options: [
      { value: "research", label: "research" },
      { value: "deep-research", label: "deep-research" },
      { value: "digest", label: "digest" },
      { value: "transcript", label: "transcript" },
    ],
  },
  {
    key: "type",
    label: "Research type",
    options: [
      { value: "deep", label: "deep" },
      { value: "quick", label: "quick" },
      { value: "web", label: "web" },
    ],
  },
  {
    key: "status",
    label: "Status",
    options: [
      { value: "published", label: "Published" },
      { value: "draft", label: "Draft" },
      { value: "archived", label: "Archived" },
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

const DOCUMENTS = [
  {
    id: "1",
    title: "Q3 infra migration risks",
    kind: "research" as const,
    shared: false,
    date: "21 Aug",
    snippet: "Full migration plan for the Q3 cutover.",
  },
  {
    id: "2",
    title: "Vendor contract review",
    kind: "digest" as const,
    shared: true,
    url: "https://docs.holocrnlib.com/d/abc123",
    date: "19 Aug",
    snippet: "Renewal terms and the escalation clause.",
    publicSince: "3 days ago",
  },
];

const meta = {
  title: "Screens/Library",
  component: LibraryScreen,
  args: {
    facets: FACETS,
    documents: DOCUMENTS,
    totalCount: 142,
    deviceStatus: "online",
    onToggleShare: () => {},
    onRetry: () => {},
  },
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: { pathname: "/library" },
    },
  },
} satisfies Meta<typeof LibraryScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Results: Story = {};

export const SharedAudit: Story = {
  parameters: {
    nextjs: {
      navigation: { pathname: "/library", query: { share: "shared" } },
    },
  },
};

export const EmptyArchive: Story = {
  args: { documents: [], totalCount: 0 },
};

export const NoMatches: Story = {
  args: { documents: [], totalCount: 142 },
  parameters: {
    nextjs: { navigation: { pathname: "/library", query: { q: "xyz" } } },
  },
};

export const DeviceAsleep: Story = {
  args: { deviceStatus: "asleep" },
};

export const DeviceUnauthorized: Story = {
  args: { deviceStatus: "unauthorized" },
};

export const ReQuery: Story = {
  args: {
    documents: [DOCUMENTS[0]],
    totalCount: 142,
  },
  parameters: {
    nextjs: {
      navigation: { pathname: "/library", query: { q: "migration" } },
    },
  },
};

/** Chips surviving a query — the combined filtered-search state. */
export const ChipsPlusQuery: Story = {
  args: {
    documents: [DOCUMENTS[0]],
    totalCount: 142,
  },
  parameters: {
    nextjs: {
      navigation: {
        pathname: "/library",
        query: { category: "research", type: "deep", q: "latency" },
      },
    },
  },
};

/** A filter-emptied view — no matches, chips still pressed, bar still up. */
export const FilteredZero: Story = {
  args: { documents: [], totalCount: 0 },
  parameters: {
    nextjs: {
      navigation: {
        pathname: "/library",
        query: { category: "deep-research", share: "unshared" },
      },
    },
  },
};
