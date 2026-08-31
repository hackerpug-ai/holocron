import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  ArrowUp,
  Check,
  ChevronRight,
  Circle,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileText,
  Filter,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Moon,
  MoreHorizontal,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Share2,
  Square,
  Sun,
  Trash2,
  TriangleAlert,
  X,
  Zap,
} from "lucide-react";

const ICONS = [
  ["Search", Search],
  ["Filter", Filter],
  ["MessageSquare", MessageSquare],
  ["FileText", FileText],
  ["File", File],
  ["ImageIcon", ImageIcon],
  ["Share2", Share2],
  ["Link2", Link2],
  ["Copy", Copy],
  ["ExternalLink", ExternalLink],
  ["Eye", Eye],
  ["EyeOff", EyeOff],
  ["Lock", Lock],
  ["Globe", Globe],
  ["Send", Send],
  ["ArrowUp", ArrowUp],
  ["Square", Square],
  ["Circle", Circle],
  ["Check", Check],
  ["X", X],
  ["Plus", Plus],
  ["MoreHorizontal", MoreHorizontal],
  ["ChevronRight", ChevronRight],
  ["RefreshCw", RefreshCw],
  ["Loader2", Loader2],
  ["TriangleAlert", TriangleAlert],
  ["Trash2", Trash2],
  ["Settings", Settings],
  ["Zap", Zap],
  ["Sun", Sun],
  ["Moon", Moon],
  ["PanelLeft", PanelLeft],
] as const;

const meta = {
  title: "Design System/Icons",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Gallery: Story = {
  render: () => (
    <div className="p-6">
      <h1 className="text-title font-semibold mb-2">Icons</h1>
      <p className="text-ui text-muted-foreground mb-8 max-w-[72ch]">
        Lucide, the set the shadcn copies already reference. Chrome only — no
        icon renders inside the reading measure. Tree-shaken, so only imported
        glyphs ship.
      </p>
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" }}
      >
        {ICONS.map(([name, Icon]) => (
          <div
            key={name}
            className="flex items-center gap-3 rounded-md border border-border bg-card p-3"
          >
            <Icon className="size-4 text-primary shrink-0" aria-hidden />
            <span className="font-mono text-ui-sm truncate">{name}</span>
          </div>
        ))}
      </div>
    </div>
  ),
};
