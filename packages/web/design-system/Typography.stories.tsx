import type { Meta, StoryObj } from "@storybook/nextjs-vite";

const SCALE = [
  [
    "--text-title",
    "Retrieval drift in long-lived embedding stores",
    "Document h1, both surfaces. text-wrap: balance.",
  ],
  ["--text-h2", "What actually degrades", "Section heading. Anchor target."],
  ["--text-h3", "Neighbourhood churn", "Sub-section."],
  ["--text-h4", "Shard class", "Deepest level that stays a heading."],
  [
    "--text-lead",
    "The store went live last November with 2.1 million chunks and a nightly append job.",
    "Standfirst — the paragraph that decides whether the stranger keeps reading.",
  ],
  [
    "--text-body",
    "Recall at fixed k stayed almost perfectly flat, and is the reason nobody noticed.",
    "Long-form body. One value, both surfaces, both viewports.",
  ],
  [
    "--text-caption",
    "Figure 1 — top-10 overlap against the week-one result.",
    "Captions, footnotes, byline. Never italic.",
  ],
  [
    "--text-ui-lg",
    "Chat composer input",
    "CHROME ONLY. 16px minimum prevents iOS zoom-on-focus.",
  ],
  ["--text-ui", "Nav labels, buttons, library row titles", "CHROME ONLY."],
  [
    "--text-ui-sm",
    "Timestamps · result counts · tool-row summaries",
    "CHROME ONLY.",
  ],
] as const;

const meta = {
  title: "Design System/Typography",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Scale: Story = {
  render: () => (
    <div className="p-6">
      <h1 className="text-title font-semibold mb-2">Type scale</h1>
      <p className="text-ui text-muted-foreground mb-8 max-w-[72ch]">
        Two faces, split along the same boundary as the colour system. The
        reading column and the entire public tree use the system stack, so the
        public page issues zero webfont requests and first paint is text with no
        swap. Chrome uses one variable face.
      </p>

      <div className="mb-8 grid gap-2 text-ui-sm">
        <div>
          <span className="font-mono text-muted-foreground">
            --font-reading
          </span>{" "}
          <span style={{ fontFamily: "var(--font-reading)" }}>
            system stack — the column and the whole public tree
          </span>
        </div>
        <div>
          <span className="font-mono text-muted-foreground">--font-chrome</span>{" "}
          <span style={{ fontFamily: "var(--font-chrome)" }}>
            Archivo — nav, wordmark, cards, palette
          </span>
        </div>
        <div>
          <span className="font-mono text-muted-foreground">--font-mono</span>{" "}
          <span style={{ fontFamily: "var(--font-mono)" }}>
            JetBrains Mono — code, tool args, share tokens
          </span>
        </div>
      </div>

      {SCALE.map(([token, sample, note]) => {
        const reading = !token.includes("ui");
        return (
          <div key={token} className="border-t border-border py-4">
            <div className="flex gap-3 items-baseline mb-1">
              <span className="font-mono text-ui-sm text-muted-foreground">
                {token}
              </span>
              <span className="text-ui-sm text-muted-foreground">{note}</span>
            </div>
            <div
              style={{
                fontSize: `var(${token})`,
                lineHeight: `var(${token.replace("--text-", "--leading-")})`,
                fontFamily: reading
                  ? "var(--font-reading)"
                  : "var(--font-chrome)",
                color: reading ? "var(--paper-ink)" : "var(--foreground)",
                maxWidth: "var(--measure)",
              }}
            >
              {sample}
            </div>
          </div>
        );
      })}
    </div>
  ),
};
