import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { ShareControl } from "./ShareControl";

const meta = {
  title: "Molecules/ShareControl",
  component: ShareControl,
  argTypes: {
    shared: { control: "boolean" },
    url: { control: "text" },
    revocationBoundSeconds: { control: "number" },
    deviceAsleep: { control: "boolean" },
  },
  args: {
    shared: false,
    url: "https://docs.holocrnlib.com/d/7bK9m2Qx",
    revocationBoundSeconds: 60,
    onToggle: () => {},
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 420 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ShareControl>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {
  render: (args) => {
    function Interactive() {
      const [shared, setShared] = useState(args.shared);
      return <ShareControl {...args} onToggle={setShared} shared={shared} />;
    }
    return <Interactive />;
  },
};

export const On: Story = {
  args: { shared: true },
  render: Off.render,
};

export const DeviceAsleep: Story = {
  args: { deviceAsleep: true },
  render: Off.render,
};
