import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Kbd, KbdGroup } from "@/components/ui/kbd";

/**
 * Not a new atom — `Kbd`/`KbdGroup` already ship in the base-nova preset and
 * cover the NavRail `⌘K` hint chip exactly (`RESTYLE-MAP.md` previously
 * listed this as "Build"; corrected here to Restyle).
 */
const meta = {
  title: "Components/Kbd",
  component: Kbd,
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CommandPaletteHint: Story = {
  render: () => (
    <KbdGroup>
      <Kbd>⌘</Kbd>
      <Kbd>K</Kbd>
    </KbdGroup>
  ),
};

export const Single: Story = {
  render: () => <Kbd>Esc</Kbd>,
};
