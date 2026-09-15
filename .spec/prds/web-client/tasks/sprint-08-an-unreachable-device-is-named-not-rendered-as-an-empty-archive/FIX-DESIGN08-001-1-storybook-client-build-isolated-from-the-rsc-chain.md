# FIX: FIX-DESIGN08-001-1 — storybook's client build must not load the app's RSC environment chain

> **Sprint:** [sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive](./SPRINT.md)
> **AGENT:** planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> Status: Backlog
> **POINTS:** 1 · **TYPE:** FIX · **WAVE:** A · **PRIORITY:** P0
> **REMEDIATES:** DESIGN08-001 (merged as 57d3df242c98ee8125ca499dc7a1f5d616362eac) — raised by implementer handoff + nextjs-reviewer reproduction

## BACKGROUND

`cd packages/web && pnpm sandbox:capture` (storybook build) exits 1 at HEAD. Storybook's builder-vite loads the project's `vite.config.ts`, whose plugin chain is `vinext()` + `@tailwindcss/vite` + `cloudflare()`. vinext lazily appends `@vitejs/plugin-rsc`'s plugins (names prefixed `rsc:`) at config-resolution time, and their client-environment `generateBundle` requires an `rsc` bundle a storybook build never produces: `TypeError: Cannot convert undefined or null to object` at `[plugin rsc:virtual:vite-rsc/assets-manifest]` (node_modules/@vitejs/plugin-rsc/dist/plugin-Cbs9j6lP.js:1171). Reproduced by the implementer and independently by nextjs-reviewer; full diagnosis in `.tmp/DESIGN08-001/cycle-1/green/00-CAPTURE-DIAGNOSTICS.md`. DESIGN08-001's GREEN evidence was produced by temporarily moving `vite.config.ts` aside, which also dropped the Tailwind vite plugin — the real fix must isolate storybook's build from the RSC chain WITHOUT losing Tailwind styling.

Because the `rsc:*` plugins are injected at build-time config resolution by vinext-family plugin objects, a naive name filter applied in `viteFinal` is only sound if it removes those objects outright (their hooks never run, so nothing is injected). The fix keeps `@tailwindcss/vite` so the sandbox styling pipeline matches `vite.config.ts`'s own intent ("Tailwind v4 runs through its native Vite plugin"), and it does NOT touch `vite.config.ts`, `package.json`, or `pnpm-lock.yaml`.

## CRITICAL CONSTRAINTS (Never tier)

- NEVER: no edit to `packages/web/vite.config.ts`, `package.json`, or `pnpm-lock.yaml` — the app's own build pipelines must be untouched.
- MUST: the plain, verbatim seed command `cd packages/web && pnpm sandbox:capture` exits 0 with `vite.config.ts` present — no file-moving workaround anywhere in the flow.
- MUST: the produced artifact is styled — the Tailwind v4 vite plugin survives into storybook's build (no unstyled artifact may become the new normal).
- MUST: the five pinned sprint-08 story ids stay indexed and the entry count does not regress below the post-DESIGN08-001 baseline (154).

## ACCEPTANCE CRITERIA

### FIX-AC-1
Verbatim `cd packages/web && pnpm sandbox:capture` exits 0 with vite.config.ts present and untouched (`git status` clean for it). Verify command IS the command.

### FIX-AC-2
The built artifact is STYLED, not the unstyled workaround artifact: the produced storybook-static CSS contains real Tailwind utility rules (e.g. a grep for a token-derived class or non-trivial CSS rule count in the built stylesheet), and index.json still contains the 5 pinned sprint-08 story ids (molecules-deviceunreachablebanner--asleep-library, --asleep-chats, --unauthorized-library, --unauthorized-chats, components-devicestatusindicator--unauthorized) with entry count >= 154.

### FIX-AC-3
Scope is exactly `packages/web/.storybook/main.ts` + the FIX doc + `.tmp/FIX-DESIGN08-001-1/` evidence. `git diff --name-only main...HEAD` shows nothing else.

### FIX-AC-4
`pnpm --filter @holocron/web typecheck` exit 0; biome check on `packages/web/.storybook/main.ts` exit 0 (run from packages/web; retry on transient OOM).

## EVIDENCE DISCIPLINE

RED before GREEN under `.tmp/FIX-DESIGN08-001-1/cycle-1/`: the verbatim `pnpm sandbox:capture` failure at this worktree's HEAD (exit code + the plugin-rsc TypeError lines) in `red/`, then the GREEN run (exit 0 + FIX-AC-2 styled assertions) in `green/`.

## NOTES

- The plugin inventory riding into storybook's merged config was probed at implementation time: every RSC-chain object is named `vinext:*`, `vite-plugin-cloudflare:*`, `vite-plugin-commonjs`, or (post-injection) `rsc:*`; Tailwind is `@tailwindcss/vite:*`. The `viteFinal` filter keys on exactly those prefixes.
- The prior workaround build (no user vite config at all) already proved stories bundle and index without any vinext plugin, so removing the chain is proven-safe territory; the only required delta versus that workaround is the surviving Tailwind plugin.
