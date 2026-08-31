import type { Preview } from "@storybook/nextjs-vite";
import * as React from "react";

// The whole point of this import: shadcn copies and AI Elements are styled by
// Tailwind + the token layer. Without it every component renders unstyled and
// the sandbox silently lies about what the app looks like.
import "../app/globals.css";

const preview: Preview = {
  parameters: {
    controls: {
      matchers: { color: /(background|color)$/i, date: /Date$/i },
    },
    a11y: { test: "error" },
    backgrounds: { disable: true },
  },

  // The operator shell is dark-locked by a class; the public tree follows
  // prefers-color-scheme in CSS only. This toggle drives the class path, which
  // is what every authed surface uses. Set your OS to light to exercise the
  // public tree's media-query path.
  globalTypes: {
    theme: {
      description: "Colour scheme",
      toolbar: {
        title: "Theme",
        icon: "circlehollow",
        items: [
          { value: "dark", title: "Dark — operator shell" },
          { value: "light", title: "Light — public reader" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "dark" },

  decorators: [
    (Story, context) => {
      const theme = context.globals.theme === "light" ? "light" : "dark";
      React.useEffect(() => {
        const root = document.documentElement;
        root.classList.toggle("dark", theme === "dark");
        root.style.colorScheme = theme;
        document.body.style.background = "var(--background)";
      }, [theme]);
      return (
        <div className="bg-background text-foreground font-sans p-6">
          <Story />
        </div>
      );
    },
  ],
};

export default preview;
