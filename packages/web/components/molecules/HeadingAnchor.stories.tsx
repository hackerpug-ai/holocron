import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { HeadingAnchor } from "./HeadingAnchor";

const meta = {
  title: "Molecules/HeadingAnchor",
  component: HeadingAnchor,
  args: { headingId: "q3-infra-migration-risks" },
} satisfies Meta<typeof HeadingAnchor>;

export default meta;
type Story = StoryObj<typeof meta>;

const headingDecorator: NonNullable<Story["decorators"]> = [
  (Story) => (
    <h2 className="group scroll-mt-8 text-h2">
      Q3 infra migration risks
      <Story />
    </h2>
  ),
];

export const Default: Story = {
  decorators: headingDecorator,
};

/**
 * The touch state, reviewable without a physical device. `(pointer: coarse)`
 * is a browser capability, not a width — a narrow viewport alone does NOT
 * make it match. Turn on device emulation (Chrome DevTools: toggle the device
 * toolbar; Safari: Develop -> Enter Responsive Design Mode) and the glyph
 * settles at `opacity: 0.6` inside a 44 x 44 `--tap-min` box instead of
 * hiding behind a hover it can never receive.
 *
 * The graded proof of that geometry is
 * `packages/web/e2e/heading-anchor-tap-target.spec.ts`, which measures every
 * anchor on the built Worker in a real touch-emulating context. This story is
 * for looking at it, not for grading it.
 */
export const CoarsePointer: Story = {
  decorators: headingDecorator,
  globals: { viewport: { value: "mobile1" } },
};
