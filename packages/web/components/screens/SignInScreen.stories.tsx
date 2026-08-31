import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SignInScreen } from "./SignInScreen";

const meta = {
  title: "Screens/SignIn",
  component: SignInScreen,
  args: { onSignIn: async () => ({ ok: true }) },
} satisfies Meta<typeof SignInScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Form: Story = {};

export const Submitting: Story = {
  args: { initialSubmitting: true },
};

export const InvalidCredentials: Story = {
  args: { initialError: "invalid-credentials" },
};

export const BackendUnreachable: Story = {
  args: { initialError: "backend-unreachable" },
};
