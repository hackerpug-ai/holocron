import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import * as React from "react";

const CHROME = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "muted",
  "muted-foreground",
  "border",
  "border-strong",
  "input",
  "primary",
  "primary-foreground",
  "primary-surface",
  "primary-surface-foreground",
  "secondary",
  "secondary-foreground",
  "accent",
  "accent-foreground",
  "ring",
  "destructive",
  "destructive-foreground",
  "success",
  "warning",
];

const PAPER = [
  "paper",
  "paper-ink",
  "paper-ink-muted",
  "paper-rule",
  "paper-link",
  "paper-code-bg",
  "paper-code-ink",
  "paper-mark",
];

const IDENTITY = ["edge-accent", "focus-ring", "scrim"];

function useResolved(tokens: string[]) {
  const [vals, setVals] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    const cs = getComputedStyle(document.documentElement);
    setVals(
      Object.fromEntries(
        tokens.map((t) => [t, cs.getPropertyValue(`--${t}`).trim()]),
      ),
    );
  }, [tokens]);
  return vals;
}

function Swatches({
  title,
  note,
  tokens,
}: {
  title: string;
  note: string;
  tokens: string[];
}) {
  const vals = useResolved(tokens);
  return (
    <section className="mb-8">
      <h2 className="text-ui-lg font-semibold mb-1">{title}</h2>
      <p className="text-ui-sm text-muted-foreground mb-4 max-w-[72ch]">
        {note}
      </p>
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))" }}
      >
        {tokens.map((t) => (
          <div
            key={t}
            className="rounded-md border border-border overflow-hidden"
          >
            <div
              className="h-12 border-b border-border"
              style={{ background: `var(--${t})` }}
            />
            <div className="p-2">
              <div className="text-ui-sm font-mono">--{t}</div>
              <div className="text-ui-sm text-muted-foreground font-mono">
                {vals[t] || "…"}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

const meta = {
  title: "Design System/Colors",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Palette: Story = {
  render: () => (
    <div className="p-6">
      <h1 className="text-title font-semibold mb-2">Crystalline Archive</h1>
      <p className="text-ui text-muted-foreground mb-8 max-w-[72ch]">
        Every value resolves from{" "}
        <code className="font-mono">styles/tokens.css</code>, generated from the
        PRD token table. Identity lives in the chrome; calm lives in the column
        — the two groups below are that boundary, and the reading tokens may
        never be extended with chrome.
      </p>
      <Swatches
        title="Chrome"
        note="Nav, cards, controls, badges. Amber is identity, teal is progress, red is failure."
        tokens={CHROME}
      />
      <Swatches
        title="Reading column"
        note="The measure. Long-form body sits far above the WCAG floor — 17.96:1 light, 16.11:1 dark — because the volume reader is a stranger on a phone."
        tokens={PAPER}
      />
      <Swatches
        title="Identity primitives"
        note="Chrome only. These are neutralised to `initial` inside .measure, so a glow written there cannot resolve."
        tokens={IDENTITY}
      />
    </div>
  ),
};
