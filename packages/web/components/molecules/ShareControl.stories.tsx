import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { Toaster } from "@/components/ui/toast";
import { ShareControl } from "./ShareControl";

const SHARE_URL =
  "https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6";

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
    url: SHARE_URL,
    revocationBoundSeconds: 60,
    deviceAsleep: false,
    onToggle: () => {},
  },
  decorators: [
    (Story) => (
      <Toaster>
        <div style={{ maxWidth: 780 }}>
          <Story />
        </div>
      </Toaster>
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

/** `onToggle` never settles, so the in-flight spinner stays observable. */
export const Writing: Story = {
  args: {
    shared: true,
    onToggle: () => new Promise<void>(() => {}),
  },
};

export const DeviceAsleep: Story = {
  args: { deviceAsleep: true },
};
