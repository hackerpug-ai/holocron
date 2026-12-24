import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ProvenanceHeader } from "./ProvenanceHeader";

const meta = {
  title: "Molecules/ProvenanceHeader",
  component: ProvenanceHeader,
  argTypes: {
    publisher: { control: "text" },
    publishedAt: { control: "text" },
    category: { control: "text" },
    readingTime: { control: "text" },
    wordCount: { control: "text" },
  },
  args: {
    publisher: "Elias Renner",
    publishedAt: "28 August 2026",
    category: "Infrastructure",
    readingTime: "18 min",
    wordCount: "4,100 words",
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 640 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ProvenanceHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithoutWriter: Story = {
  args: { publisher: "Holocron" },
};

export const WithWriter: Story = {
  args: { publisher: "Holocron", writer: "laptop" },
};

export const BeforeSplit: Story = {
  args: {
    publisher: "Holocron",
    writer: "writer not recorded (before the split)",
  },
};
