import type { StorybookConfig } from "@storybook/nextjs-vite";

const config: StorybookConfig = {
  // Stories are co-located with components, not parked in a stories/ folder.
  // design-system/ holds the token catalog written at scaffold.
  stories: [
    "../design-system/**/*.mdx",
    "../design-system/**/*.stories.@(js|jsx|mjs|ts|tsx)",
    "../components/**/*.stories.@(js|jsx|mjs|ts|tsx)",
    "../app/**/*.stories.@(js|jsx|mjs|ts|tsx)",
  ],
  addons: [
    "@storybook/addon-a11y",
    "@storybook/addon-docs",
    "@storybook/addon-mcp",
  ],
  framework: "@storybook/nextjs-vite",
  staticDirs: ["../public"],
  async viteFinal(viteConfig) {
    // builder-vite loads the project's vite.config.ts, whose vinext() +
    // cloudflare() chain lazily appends the `@vitejs/plugin-rsc` plugins
    // (names prefixed `rsc:`) at config-resolution time — one of them is a
    // NAMELESS wrapper whose config() hook returns the whole rsc set. Their
    // client-env generateBundle needs an `rsc` bundle a storybook build never
    // produces, so `pnpm sandbox:capture` died in the assets-manifest plugin.
    // Stripping the chain here — recursively (vinext/tailwind/cloudflare each
    // return nested plugin arrays), by name and by namelessness — keeps the
    // app's RSC environment out of the sandbox, while `@tailwindcss/vite`
    // survives so stories keep the app's Tailwind styling pipeline. See
    // ../vite.config.ts for the RSC-chain rationale on the app side.
    const rscChain =
      /^(?:vinext|vite-plugin-cloudflare|vite-plugin-commonjs|vite-plugin-rsc|rsc)(?:[:/-]|$)/;
    const stripRscChain = (
      plugins: NonNullable<typeof viteConfig.plugins>,
    ): typeof viteConfig.plugins =>
      plugins.flatMap((plugin) => {
        if (Array.isArray(plugin)) return stripRscChain(plugin);
        const name =
          plugin != null &&
          typeof (plugin as { name?: unknown }).name === "string"
            ? (plugin as { name: string }).name
            : "";
        return name === "" || rscChain.test(name) ? [] : [plugin];
      });
    viteConfig.plugins = stripRscChain(viteConfig.plugins ?? []);
    // Next navigation reads this compile-time flag even in the Storybook
    // adapter. Next normally substitutes it; next.config.ts leaves cacheComponents
    // disabled (the Next default), so use the same compile-time setting
    // so the browser never evaluates a nonexistent Node `process` global.
    viteConfig.define = {
      ...viteConfig.define,
      "process.env.__NEXT_CACHE_COMPONENTS": "false",
    };
    return viteConfig;
  },
};

export default config;
