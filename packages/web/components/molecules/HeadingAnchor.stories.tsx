import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { HeadingAnchor } from "./HeadingAnchor";

const meta = {
  title: "Molecules/HeadingAnchor",
  component: HeadingAnchor,
  args: { headingId: "q3-infra-migration-risks" },
} satisfies Meta<typeof HeadingAnchor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: [
    (Story) => (
      <h2 className="group scroll-mt-8 text-h2">
        Q3 infra migration risks
        <Story />
      </h2>
    ),
  ],
};
