# FIX: FIX-DESIGN08-001-1 — storybook's client build must not load the app's RSC environment chain

> **Sprint:** [sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive](./SPRINT.md)
> **AGENT:** planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> Status: ✅ Completed

Commit: 9afe5bc531186478a9a7ff9b06c67450c99f1f47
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

## Handoff

```json
{
  "task": "FIX-DESIGN08-001-1",
  "commit_sha": "9afe5bc531186478a9a7ff9b06c67450c99f1f47",
  "done": "Landed on the FIX branch and merged to main as 26168cbe5c7f8e567f25fa2ac00a94ff1f011480: a viteFinal in packages/web/.storybook/main.ts that recursively strips the app's RSC chain (vinext:*, vite-plugin-cloudflare*, vite-plugin-commonjs, vite-plugin-rsc*, rsc:*, and nameless entries) from storybook's plugin list while keeping @tailwindcss/vite, making the verbatim `cd packages/web && pnpm sandbox:capture` exit 0 with vite.config.ts untouched — 154 indexed stories including all 5 sprint-08 pinned ids, and a styled artifact (iframe CSS 221,051 bytes, 2,136 rules, text-ui-sm/bg-muted-foreground/bg-destructive/--text-ui-sm present) — with the FIX doc and RED→GREEN evidence (plus green/00-ROOT-CAUSE.md) committed alongside and lefthook's web-lint/web-boundaries/web-typecheck/repo-typecheck all green.",
  "deviations": [
    "The FIX doc's NOTES say the filter 'keys on exactly those prefixes', but the implemented filter additionally drops NAMELESS plugin entries — the decisive discovery made after the doc was authored — so the authoritative mechanism note lives in the code comment (packages/web/.storybook/main.ts:20-31) and .tmp/FIX-DESIGN08-001-1/cycle-1/green/00-ROOT-CAUSE.md rather than in the doc's NOTES.",
    "Three intermediate debug probes (config/configResolved logging, a Proxy on config.plugins) were added to main.ts during cycle-1 diagnosis and fully removed before the final GREEN capture and commit, so the committed file contains no probe code."
  ],
  "concerns": [
    "The filter is a blocklist keyed on plugin-name prefixes, so if the app later renames or replaces the vinext/cloudflare toolchain with a new plugin family, storybook will silently inherit it again and `pnpm sandbox:capture` breaks the same way — watch this on any future bundler change in packages/web/vite.config.ts.",
    "The nameless-drop rule removes ANY unnamed plugin from the sandbox build; a future legitimate plugin that ships without a name property will silently vanish from storybook rather than fail loudly.",
    "Styled-artifact health now depends on @tailwindcss/vite surviving in vite.config.ts; if Tailwind's injection mechanism changes (e.g. postcss-only), the sandbox styling path changes with it and FIX-AC-2's grep targets may drift."
  ],
  "findings": [
    "The injection mechanism was invisible to static analysis: a NAMELESS plugin object inside vinext()'s 65-member plugin array lazy-imports @vitejs/plugin-rsc + @vitejs/plugin-react and its config() hook RETURNS a partial config (plugins + environments {client, ssr, rsc} with virtual:vinext-app-browser-entry as the client input) that vite merges after the hook phase — a Proxy on config.plugins catches nothing because nothing is pushed.",
    "builder-vite's mergeConfig carries the user's plugin entries as nested arrays (vinext() → 65 members, tailwindcss() → 3, cloudflare() → 18), so any viteFinal filter must recurse or it strips nothing — a flat name filter passes all three arrays straight through.",
    "Partial strips fail differently than full absence: with the rsc set present the build dies in assets-manifest (Object.values(undefined)); with vinext partially stripped it dies on UNRESOLVED_ENTRY virtual:vinext-app-browser-entry — both look unrelated to storybook and neither names the real cause.",
    "The styled sandbox proof lives in storybook-static/assets/iframe-*.css (not a top-level *.css), which the FIX doc's original grep phrasing did not anticipate.",
    "lefthook's pre-commit ran web-lint (biome across the package), fallow boundary checks, and both typechecks green on this commit — but repo-boundaries still reports the pre-existing advisory of 2 test-only production dependencies (drizzle-kit, eventsource) at repo root."
  ],
  "scope_impact": [
    {"target": "SHELL08-004", "found": "The storybook_states fixture seed command now works verbatim at HEAD: `cd packages/web && pnpm sandbox:capture` exits 0 with vite.config.ts present, producing a styled artifact with all 5 pinned story ids.", "change": "Gate steps 4-8 can run the seed command directly with no workaround; the DESIGN08-001 handoff's blocker about moving vite.config.ts aside is obsolete and the gate should NOT replay it."},
    {"target": "ROADMAP", "found": "Still open from the DESIGN08-001 handoff: package-wide `pnpm --filter @holocron/web lint` remains red on 13 pre-existing biome findings (scripts/*.mjs, e2e/sprint-04/06 evidence tests, components/ui primitives, styles/tokens.css), plus the newly noted drizzle-kit/eventsource test-only dependency advisory.", "change": "The lint-hygiene dispatch remains actionable exactly as scoped there; optionally fold the dependency advisory into the same hygiene task."}
  ],
  "feedback": [
    "The FIX dispatch's AC design was the best part — 'the Verify command IS the command' and the styled-artifact AC (FIX-AC-2) both closed real escape hatches; keep that shape for remediation tasks.",
    "Add one template expectation to remediation tasks: if the defect is a toolchain interaction, the implementer must record the MECHANISM (which hook injects what) in the evidence dir, because the fix's correctness depends on it — here the nameless wrapper would have been unknowable from the failure output alone.",
    "FIX-AC-2's example grep ('a token-derived class or non-trivial CSS rule count') was rightly loose, but the CSS lives under storybook-static/assets/iframe-*.css, not the output-dir root — future ACs touching storybook-static should name the assets/ subpath."
  ]
}
```
