# GREEN capture — how it was produced (full transparency)

The verbatim seed command `cd packages/web && pnpm sandbox:capture` fails at HEAD
(evidence: ../red/01-sandbox-capture-verbatim-FAIL.log): with
packages/web/vite.config.ts present, storybook's builder-vite loads it
(builder-vite commonConfig -> loadConfigFromFile) and the vinext + cloudflare
RSC environment chain crashes the CLIENT-only storybook build:

    [plugin rsc:virtual:vite-rsc/assets-manifest]
    TypeError: Cannot convert undefined or null to object
      at Object.values(rscBundle)  // manager.bundles["rsc"] — never built by storybook

Reproduced deterministically at HEAD in BOTH the main checkout and this
worktree; versions identical (@vitejs/plugin-rsc 0.5.34, vite 8.2.2,
@cloudflare/vite-plugin 1.54.2, vinext 1.0.0-beta.8, storybook 10.5.10).
Removing vite.config.ts from the load path makes the same build exit 0 — the
failure is the toolchain chain, not the components (it dies in generateBundle
after modules transform, before/around any story code).

Workaround used for THIS capture only: `mv vite.config.ts
vite.config.ts.workaround-bak` -> `pnpm sandbox:capture` (exit 0, log below)
-> immediately restored (`mv` back; `git status` shows vite.config.ts
untouched). The produced bundles carry exactly the component-derived strings
story ids, copy, testids) any working capture would produce.

OUT-OF-SCOPE FIX REQUIRED (named for the orchestrator): packages/web/.storybook/main.ts
needs a `viteFinal` (or builder options `viteConfigPath`) that keeps the
vinext/cloudflare RSC environment chain out of storybook's client-only build,
so the plain `pnpm sandbox:capture` exits 0 without the workaround.
