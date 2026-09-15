# FIX-DESIGN08-001-1 — root cause and fix shape

## Symptom
`cd packages/web && pnpm sandbox:capture` (storybook build) exits 1 at HEAD:
`[plugin rsc:virtual:vite-rsc/assets-manifest] TypeError: Cannot convert
undefined or null to object` — plugin-rsc's client-env generateBundle needs
`manager.bundles["rsc"]`, which a storybook (client-only) build never produces.

## Mechanism (established empirically, cycle-1)
- builder-vite's `commonConfig` loads `packages/web/vite.config.ts` and
  mergeConfig's it with storybook's own plugins. The app config's three
  top-level plugin entries are all ARRAYS: vinext() (65), tailwindcss() (3),
  cloudflare() (18).
- One member of vinext's array is a NAMELESS wrapper plugin (no `name`
  property) whose `config()` hook runs during the real build's resolveConfig
  and RETURNS a partial config that appends the lazily-imported
  `@vitejs/plugin-rsc` plugin set (29 `rsc:*` plugins), `@vitejs/plugin-react`,
  and `environments: {client, ssr, rsc}` with vinext's virtual browser entry
  (`virtual:vinext-app-browser-entry`) as the client build input.
- In storybook's client-only build that combination is fatal: the
  assets-manifest generateBundle crashes on the missing rsc bundle; once the
  rsc plugins are stripped but other vinext leftovers remain, the build
  instead fails on `UNRESOLVED_ENTRY virtual:vinext-app-browser-entry`.
- Probed via a debug plugin's `config()`/`configResolved` hooks plus a Proxy
  on `config.plugins` (see cycle history): direct array pushes never happened
  — the injection is the RETURNED partial config path.

## Fix
`packages/web/.storybook/main.ts` gains a `viteFinal` that recursively strips
the RSC chain from the plugin list — every `vinext:*`, `vite-plugin-cloudflare*`,
`vite-plugin-commonjs`, `vite-plugin-rsc*`, `rsc:*` entry AND nameless entries
(the wrapper) — while keeping `@tailwindcss/vite` so the sandbox styling
pipeline matches the app's (postcss.config.mjs stays untouched as the
`next build` path's fallback).

## Result
Verbatim `pnpm sandbox:capture` exits 0 with vite.config.ts present and
untouched: 154 indexed stories (all 5 sprint-08 pinned ids), a styled artifact
(iframe CSS 221,051 bytes, 2,136 rules, token utilities `text-ui-sm`,
`bg-muted-foreground`, `bg-destructive`, `--text-ui-sm`, `--color-success`
present in the built stylesheet).
