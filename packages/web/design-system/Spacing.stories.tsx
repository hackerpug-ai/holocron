import type { Meta, StoryObj } from "@storybook/nextjs-vite";

const SPACE = [
  ["--space-px", "1px", "Hairlines"],
  ["--space-1", "4px", "Icon gaps"],
  ["--space-2", "8px", "Chip padding"],
  ["--space-3", "12px", "Control padding"],
  ["--space-4", "16px", "Card padding"],
  ["--space-5", "24px", "Section gap"],
  ["--space-6", "32px", "Region gap"],
  ["--space-7", "48px", "Major break"],
  ["--space-8", "64px", "Page rhythm"],
  ["--space-9", "96px", "Page rhythm"],
] as const;

const RADIUS = [
  ["--radius-sm", "4px", "Chips, badges, inline code, kbd"],
  ["--radius-md", "6px", "Buttons, inputs, figures, tool rows · also --radius"],
  ["--radius-lg", "10px", "Cards, popovers, the command palette"],
  ["--radius-xl", "14px", "The enlarge popover surface only"],
  [
    "--radius-pill",
    "999px",
    "Status pips and filter chips ONLY — a pill button reads as a consumer app and is banned elsewhere",
  ],
] as const;

const meta = {
  title: "Design System/Spacing",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Scale: Story = {
  render: () => (
    <div className="p-6">
      <h1 className="text-title font-semibold mb-2">Spacing &amp; radius</h1>
      <p className="text-ui text-muted-foreground mb-8 max-w-[72ch]">
        The React Native app tokenised colour but shipped zero spacing, type or
        elevation scale, so every size in it is a magic number. This package
        does not inherit that: arbitrary Tailwind values like{" "}
        <code className="font-mono">p-[13px]</code> are rejected at lint.
      </p>

      <h2 className="text-ui-lg font-semibold mb-3">Space</h2>
      <div className="mb-8">
        {SPACE.map(([token, px, use]) => (
          <div
            key={token}
            className="flex items-center gap-4 border-t border-border py-2"
          >
            <span className="font-mono text-ui-sm w-32 shrink-0">{token}</span>
            <span className="font-mono text-ui-sm text-muted-foreground w-12 shrink-0">
              {px}
            </span>
            <div
              className="h-4 bg-primary-surface rounded-sm"
              style={{ width: `var(${token})` }}
            />
            <span className="text-ui-sm text-muted-foreground">{use}</span>
          </div>
        ))}
      </div>

      <h2 className="text-ui-lg font-semibold mb-3">Radius</h2>
      <div className="flex gap-5 flex-wrap mb-8">
        {RADIUS.map(([token, px, use]) => (
          <div key={token} className="w-56">
            <div
              className="h-20 bg-card border border-border mb-2"
              style={{ borderRadius: `var(${token})` }}
            />
            <div className="font-mono text-ui-sm">{token}</div>
            <div className="font-mono text-ui-sm text-muted-foreground">
              {px}
            </div>
            <div className="text-ui-sm text-muted-foreground mt-1">{use}</div>
          </div>
        ))}
      </div>

      <h2 className="text-ui-lg font-semibold mb-3">Layout</h2>
      <div className="text-ui-sm grid gap-2">
        {[
          [
            "--measure",
            "min(68ch, 42rem)",
            "The reading column. A CSS grid track, never a max-width block — no negative-margin breakouts.",
          ],
          ["--gutter", "clamp(20px, 5vw, 32px)", "The single page-edge inset."],
          [
            "--tap-min",
            "44px",
            "Minimum hit area for every control on the public page.",
          ],
          [
            "--rail-h",
            "3px",
            "Reading-progress rail at the viewport top edge.",
          ],
        ].map(([t, v, note]) => (
          <div key={t} className="flex gap-4 border-t border-border py-2">
            <span className="font-mono w-32 shrink-0">{t}</span>
            <span className="font-mono text-muted-foreground w-52 shrink-0">
              {v}
            </span>
            <span className="text-muted-foreground">{note}</span>
          </div>
        ))}
      </div>
    </div>
  ),
};
