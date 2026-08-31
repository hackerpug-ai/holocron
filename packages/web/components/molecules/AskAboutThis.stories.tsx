import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useRef } from "react";
import { expect, waitFor, within } from "storybook/test";
import { AskAboutThis } from "./AskAboutThis";

const meta = {
  title: "Molecules/AskAboutThis",
  component: AskAboutThis,
  args: { onAsk: () => {}, containerRef: { current: null } },
} satisfies Meta<typeof AskAboutThis>;

export default meta;
type Story = StoryObj<typeof meta>;

function Harness() {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} style={{ maxWidth: "42rem" }}>
      <p data-testid="passage">
        The interesting quantity is not similarity score — which stayed almost
        perfectly flat, and is the reason nobody noticed — but set overlap
        against the week-one result.
      </p>
      <AskAboutThis containerRef={ref} onAsk={() => {}} />
    </div>
  );
}

/**
 * No visible control until a selection exists inside the reading column —
 * "read an entire document without any AI control appearing until he selects
 * text" (`UC-LIB-04` AC-5).
 */
export const NoSelection: Story = {
  render: () => <Harness />,
};

export const OnSelection: Story = {
  render: () => <Harness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // findBy*, not getBy*: waits for the real component tree rather than
    // racing a still-mounting/loading-skeleton preview.
    const passage = await canvas.findByTestId("passage");

    const selectPassage = () => {
      const range = document.createRange();
      range.selectNodeContents(passage);
      const selection = document.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
    };

    selectPassage();

    // Re-dispatch on every poll, not just once: a `selectionchange` fired
    // before the listener attaches is otherwise silently lost, with nothing
    // to trigger a second attempt.
    await waitFor(() => {
      selectPassage();
      expect(
        within(canvasElement.ownerDocument.body).getByRole("button", {
          name: /ask about this/i,
        }),
      ).toBeInTheDocument();
    });
  },
};
