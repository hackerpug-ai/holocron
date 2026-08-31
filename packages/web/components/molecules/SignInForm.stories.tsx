import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SignInForm } from "./SignInForm";

const meta = {
  title: "Molecules/SignInForm",
  component: SignInForm,
  argTypes: {
    submitting: { control: "boolean" },
    error: { control: "text" },
  },
  args: { onSubmit: () => {} },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 320 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SignInForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Submitting: Story = {
  args: { submitting: true },
};

export const InvalidCredentials: Story = {
  args: { error: "That email and password don't match." },
};

export const BackendUnreachable: Story = {
  args: { error: "Sign-in is temporarily unreachable. Try again shortly." },
};
