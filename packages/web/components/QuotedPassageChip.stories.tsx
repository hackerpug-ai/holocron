import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { QuotedPassageChip } from "./QuotedPassageChip";

const meta = {
  title: "Components/QuotedPassageChip",
  component: QuotedPassageChip,
  argTypes: {
    documentTitle: {
      control: "text",
      description: "Source document, shown with a file icon.",
    },
    passage: { control: "text", description: "The quoted text." },
    variant: {
      control: "inline-radio",
      options: ["draft", "sent"],
      description:
        "draft = composer, dismissible, 2-line clamp. sent = transcript, 3-line clamp, no dismiss.",
    },
  },
  args: {
    documentTitle: "Retrieval drift in long-lived embedding stores",
    passage:
      "The interesting quantity is not similarity score — which stayed almost perfectly flat, and is the reason nobody noticed — but set overlap against the week-one result.",
    variant: "draft",
  },
} satisfies Meta<typeof QuotedPassageChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Draft: Story = {
  args: { onDismiss: () => {} },
};

export const Sent: Story = {
  args: { variant: "sent" },
};
