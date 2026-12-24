import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SearchMatch } from "@/components/SearchMatch";
import { LibraryRow } from "./LibraryRow";

const SHARE_URL =
  "https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6";

const meta = {
  title: "Organisms/LibraryRow",
  component: LibraryRow,
  args: {
    title: "Q3 infra migration risks",
    kind: "research",
    date: "21 Aug",
    onCopyLink: () => {},
    onToggleShare: () => {},
  },
} satisfies Meta<typeof LibraryRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Resting: Story = {
  args: {
    documentId: "00000000-0000-4000-8000-b0000000000c",
    shared: false,
    snippet: (
      <>
        Full <SearchMatch>migration</SearchMatch> plan for the Q3 cutover.
      </>
    ),
  },
};

export const WithoutWriter: Story = {
  args: { shared: false, date: undefined },
};

export const WithWriter: Story = {
  args: { shared: false, writer: "fulcrum" },
};

export const BeforeSplit: Story = {
  args: {
    shared: false,
    date: undefined,
    writer: "writer not recorded (before the split)",
  },
};

export const SelectedHover: Story = {
  args: { shared: false, selected: true },
};

export const Shared: Story = {
  args: {
    documentId: "00000000-0000-4000-8000-b0000000000c",
    shared: true,
    url: SHARE_URL,
    snippet: "Full migration plan for the Q3 cutover.",
  },
};

export const StaleTokenUnshared: Story = {
  name: "Stale Token Unshared",
  args: {
    documentId: "00000000-0000-4000-8000-b0000000000c",
    shared: false,
    url: SHARE_URL,
    snippet: "A revoked token still sitting in client state.",
  },
};

export const Unshared: Story = {
  args: { shared: false },
};

export const SharedAudit: Story = {
  args: {
    variant: "shared-audit",
    shared: true,
    url: SHARE_URL,
    publicSince: "3 days ago",
  },
};

export const SharedAuditStale: Story = {
  args: {
    variant: "shared-audit",
    shared: true,
    url: SHARE_URL,
    publicSince: "94 days ago",
    shareStale: true,
  },
};

export const PhoneCompact: Story = {
  args: { shared: false, compact: true, snippet: "Full migration plan." },
  decorators: [
    (Story) => (
      <div className="w-[360px]">
        <Story />
      </div>
    ),
  ],
};

export const ResearchFinished: Story = {
  args: {
    variant: "research-finished",
    kind: "research",
    shared: false,
    wordCount: 1840,
    figureCount: 3,
    onOpenInLibrary: () => {},
  },
};

export const ResearchFinishedNoShare: Story = {
  name: "Research Finished No Share",
  args: {
    variant: "research-finished",
    kind: "research",
    shared: false,
    wordCount: 1840,
    figureCount: 3,
    onOpenInLibrary: () => {},
    onCopyLink: undefined,
    onToggleShare: undefined,
  },
};
