import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import vinext from "vinext";
import { defineConfig } from "vite";

// vinext reimplements the Next.js API surface on Vite; the Cloudflare plugin runs the
// RSC environment inside workerd so `cloudflare:workers` bindings resolve natively and
// `vinext build` emits a Worker bundle `wrangler dev --local` can serve directly.
// See packages/web/wrangler.jsonc for the served artifact wiring.
//
// Tailwind v4 runs through its native Vite plugin (enforce: "pre"), which expands
// `@import "tailwindcss"` before Vite's internal CSS pipeline sees it. The inline empty
// PostCSS config bypasses postcss.config.mjs here — Vite 8's internal postcss-import
// otherwise tries to resolve that bare specifier itself and fails. postcss.config.mjs
// stays on disk for the parallel `next build` pipeline.
export default defineConfig({
  plugins: [
    vinext(),
    tailwindcss(),
    cloudflare({
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
    }),
  ],
  css: {
    postcss: {
      plugins: [],
    },
  },
});
