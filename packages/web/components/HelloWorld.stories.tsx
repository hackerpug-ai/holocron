import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { HelloWorld } from "./HelloWorld";

/**
 * The reference story for this package. Every prop has an argType; copy this
 * shape when adding components.
 */
const meta = {
  title: "Components/HelloWorld",
  component: HelloWorld,
  argTypes: {
    title: {
      control: "text",
      description: "Card title. Chrome — carries identity.",
    },
    passage: {
      control: "text",
      description:
        "Body passage. Calm type; renders inside .measure and may carry no chrome.",
    },
    kind: { control: "text", description: "Badge label beside the title." },
    variant: {
      control: "inline-radio",
      options: ["lit", "plain"],
      description:
        "`lit` adds the holocron edge glow; `plain` is a resting card.",
    },
    showPassage: {
      control: "boolean",
      description: "Render the calm-type passage.",
    },
  },
  args: { variant: "lit", showPassage: true, kind: "research" },
} satisfies Meta<typeof HelloWorld>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Plain: Story = {
  args: { variant: "plain" },
  parameters: {
    docs: {
      description: {
        story: "Resting elevation — no glow. Used for non-live records.",
      },
    },
  },
};

export const ChromeOnly: Story = {
  args: { showPassage: false },
  parameters: {
    docs: {
      description: {
        story:
          "The frame with no calm type inside it — pure chrome, identity unrestricted.",
      },
    },
  },
};

/**
 * The enforcement demo. `boxShadow: var(--glow-edge)` is written directly on an
 * element inside `.measure`. It does not render, because the token layer sets
 * every identity primitive to `initial` in that subtree and a var() reference to
 * an `initial` custom property computes to the guaranteed-invalid value.
 *
 * If a glow ever appears here, the enforcement has regressed.
 */
export const MeasureNeutralisesIdentity: Story = {
  render: (args) => (
    <div className="grid gap-6">
      <HelloWorld {...args} />
      <div className="max-w-xl rounded-lg border border-border bg-card p-4">
        <p className="text-ui-sm text-muted-foreground mb-3">
          Both boxes below request{" "}
          <code className="font-mono">var(--glow-edge)</code>. Only the chrome
          one can render it.
        </p>
        <div
          className="mb-3 rounded-md border border-border p-3 text-ui-sm"
          style={{ boxShadow: "var(--glow-edge)" }}
        >
          chrome — glow resolves
        </div>
        <div
          className="measure rounded-md border border-paper-rule p-3 text-ui-sm"
          style={{ boxShadow: "var(--glow-edge)" }}
        >
          inside .measure — glow cannot resolve
        </div>
      </div>
    </div>
  ),
};
