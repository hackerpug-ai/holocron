import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Tool, ToolContent, ToolHeader, ToolInput, ToolOutput } from "./tool";

/**
 * Edited from upstream: the five status-icon colours were hardcoded Tailwind
 * palette classes (`text-red-600` etc.), a styling-contract violation. Now
 * mapped to semantic tokens, and `input-available` no longer carries
 * `animate-pulse` — motion binds to a reported event, never to a generic loop,
 * on a state-bearing surface.
 */
const meta = {
  title: "Components/ai-elements/Tool",
  component: Tool,
} satisfies Meta<typeof Tool>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {
  render: () => (
    <Tool>
      <ToolHeader
        state="input-available"
        title="searched holocron · 12 results"
        type="tool-search"
      />
    </Tool>
  ),
};

export const Expanded: Story = {
  render: () => (
    <Tool defaultOpen>
      <ToolHeader
        state="output-available"
        title="searched holocron · 12 results"
        type="tool-search"
      />
      <ToolContent>
        <ToolInput
          input={{
            query: "hnsw compaction",
            k: 12,
            kind: ["research", "digest"],
          }}
        />
        <ToolOutput
          errorText={undefined}
          output="12 hits · 0.31s · top: d/7bK9m2Qx, d/1pQ4nR8s"
        />
      </ToolContent>
    </Tool>
  ),
};

export const Failed: Story = {
  render: () => (
    <Tool defaultOpen>
      <ToolHeader
        state="output-error"
        title="fetch https://…"
        type="tool-browse"
      />
      <ToolContent>
        <ToolInput input={{ url: "https://example.com/paper.pdf" }} />
        <ToolOutput
          errorText="Origin returned 502 after 8s"
          output={undefined}
        />
      </ToolContent>
    </Tool>
  ),
};

export const AllStates: Story = {
  render: () => (
    <div className="flex flex-col gap-2">
      {(
        [
          "approval-requested",
          "approval-responded",
          "input-streaming",
          "input-available",
          "output-available",
          "output-denied",
          "output-error",
        ] as const
      ).map((state) => (
        <Tool key={state}>
          <ToolHeader state={state} title={state} type="tool-search" />
        </Tool>
      ))}
    </div>
  ),
};
