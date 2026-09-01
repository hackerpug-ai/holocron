# init brief — holocron web client

Written by `pixel-perfect:init` before the manifest exists. Advisory only; `manifest.json` is the
durable record once written.

Invocation input: `.spec/prds/web-client` · design root: `.spec/prds/web-client/designs`

---

## 1. Scope boundary (settled by the user)

This is a **new property** with its own pixel-perfect project. The manifest at the repository root
(`design/manifest.yaml`, v3.0, git-tracked) belongs to the **React Native app** — two platforms
`mobile-ios` / `mobile-android`, phase `integrate`, 17 atoms and 7 screens recorded. It is out of
scope and is not read, migrated, or written by this run.

**Correction from earlier this session.** A `design-deconstruct` invocation triggered the plugin's
mandatory legacy-YAML migration, which converted that file to `design/manifest.json` and deleted the
YAML. A subsequent git operation during the monorepo migration restored the YAML, leaving both files
present — and the plugin's rule is that JSON wins when both exist, which would have silently
switched the RN project onto a converted manifest it never asked for. The untracked JSON has been
removed; `design/` is back to its tracked state, exactly as it was.

## 2. Repository state

The repo is now a pnpm workspace (`pnpm@9.15.4`, members `packages/*`), root `package.json` a thin
orchestrator.

| Package | What it is |
|---|---|
| `packages/mobile` | the Expo React Native app — the other pixel-perfect project |
| `packages/web` | `@holocron/web`, private, version 0.0.0 — **a placeholder**: a `package.json` and a README, no app code |
| `packages/platform`, `packages/mcp`, `packages/docs-reader` | backend / tooling |

So the web target is a greenfield package. Nothing to detect from its `package.json`, and nothing
for scaffold to collide with.

## 3. Settled by evidence — not asked

Both source documents are marked `stability: CONSTITUTION`, so these are read, not guessed.

| Decision | Value | Evidence |
|---|---|---|
| Spec | `.spec/prds/web-client` | 20 use cases across 5 functional groups, 11-route map, full token table |
| Framework | **Next.js** (App Router) | `07-ui-infrastructure.md` + `10-routing.md`: route groups `(public)`/`(app)`/`(auth)`, `proxy.ts` (Next 16's rename of `middleware.ts`), `generateMetadata`, `ImageResponse`, server components |
| Style | **Tailwind** (v4) | "copies Tailwind-v4 source"; `tokens.css`; stylelint `color-no-hex`; ESLint rejects arbitrary values like `p-[13px]` |
| Components | **shadcn** | registry-items table names 17 shadcn items; "Open Code, not packages — the CLIs copy source into the repo and you edit the copies" |
| Icons | **lucide-react** | shadcn's default; the plugin's own component→icon pairing table |
| Sandbox | **custom** | plugin default; nothing in the PRD asks for Storybook |
| Styling contract | `shadcn-tailwind-web` (**built-in**, present) | exact tuple match: web · nextjs · tailwind · shadcn |
| Component contract | `shadcn` (**built-in**, present) | `tools.components` = shadcn |
| `ecosystemLibs.aiChat` | `ai-elements` | registry table names 5 AI-Elements items with version-specific notes (Loader deprecated 1.8.2, ConversationMessage deprecated 1.9.0) |

`ai-chat-tailwind-web.md` also ships as a styling contract and is loaded by BUILD PLAN automatically
once `ecosystemLibs.aiChat` is present — relevant here because five chat surfaces are in scope.

## 4. Design inputs already on disk

`design-deconstruct` has **not** run, so there is no `design/system/`, `deconstruction.json` or
`theme-seed.json` for init's Step 0 to pre-seed from. What exists instead, in this folder:

| File | What it gives init |
|---|---|
| `concepts/` — 6 Claude Design decks | the drawn surfaces: Cockpit, Library, Public Reader, plus NavRail + ReadingColumn partials and the Foundations token deck |
| `gap-designs.html` | the 7 surfaces no deck drew, drawn |
| `COMPONENT-GAPS.md` | UC → missing-surface map, plus 20 surfaces verified covered |
| `RESTYLE-MAP.md` | every surface → its shadcn / AI-Elements origin; 16 Restyle, 15 Edit, 18 Build |

These are references, not a deconstruction seed. The theme still has a real source though — the token
table in `07-ui-infrastructure.md` is complete for both themes, so scaffold can generate `tokens.css`
from the PRD rather than from vibe keywords.

## 5. Route map derived from `10-routing.md`

Nine routes are UI-facing; four are handlers or redirects and get no screen. States are the PRD's own.

```
/d/[token]                      Public reader     document · withdrawn · unreachable
/chats/[[...conversationId]]    Chats             empty · idle · streaming · tool-in-flight · unreachable · cancelled
/library                        Library           results · empty archive · no matches · device asleep
/library/[documentId]           Document          document · not found · asleep · text-selected
/sign-in                        Sign in           form · submitting · invalid · backend unreachable
```

Not screens: `/d/[token]/assets/[id]` and `/api/*` (route handlers), `/` (redirect to `/chats`).
`/d/[token]`'s `not-found` and `error` are states of that route, not separate screens — which is the
routing doc's own discriminator applied consistently.

## 6. Platforms — the one place the evidence points two ways

The PRD is emphatic that the public reader is phone-first: `390px` appears 7 times, "phone" 11,
`1440px` 3, alongside a phone type ramp (17px body), `--radius-bleed-phone`, `hyphens: auto` at
≤480px, and a stated rule that the header band must not stick on a phone. That is a genuine second
viewport with its own design decisions, not just a breakpoint.

Whether that is one platform or two is a bookkeeping choice with real consequence: two platforms mean
two independent gate sets and two sandboxes for one codebase. See the question in chat.

## 7. Open

1. Where `manifest.json` lives, given design files live in `designs/` and the plugin's convention is
   `{root}/design/manifest.json`.
2. One web platform or two.
3. Goal and vibe strings, stored verbatim.
