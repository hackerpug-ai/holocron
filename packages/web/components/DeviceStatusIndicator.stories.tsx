import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DeviceStatusIndicator } from "./DeviceStatusIndicator";

const meta = {
  title: "Components/DeviceStatusIndicator",
  component: DeviceStatusIndicator,
  argTypes: {
    status: {
      control: "inline-radio",
      options: ["online", "asleep", "unauthorized"],
    },
    deviceName: { control: "text" },
    detail: { control: "text" },
  },
  args: { status: "online", deviceName: "holocron-01" },
} satisfies Meta<typeof DeviceStatusIndicator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Online: Story = {};

export const Asleep: Story = {
  args: { status: "asleep" },
};

export const AsleepWithDetail: Story = {
  args: {
    status: "asleep",
    deviceName: "holocron-01",
    detail: "last seen 4 min ago",
  },
};

export const Unauthorized: Story = {
  args: { status: "unauthorized" },
};
