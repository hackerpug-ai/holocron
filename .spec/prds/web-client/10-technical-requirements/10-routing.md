---
stability: CONSTITUTION
last_validated: 2026-08-31
prd_version: 1.2.0
---

# Routing & Views

## Principle and discriminator

A new **route** exists only where a product *seam* is crossed — where the whole frame composition
changes. Everything else is a **state** of an existing view. A candidate that differs from an
existing route only by overlay, content or input state is a state, and is recorded in that route's
States column rather than given a path of its own.

Applying that discriminator to 20 use cases yields **9 routes**. Route proliferation was rejected in
three places: the withdrawn document is a *state* of `/d/[token]` (same frame, different content),
the Library's selection affordance is a *state* of `/library/[documentId]`, and the audit view is a
*state* of `/library` reached by a filter chip, not a `/library/shared` route.

## Views are stateful, not route-per-state (binding, built 2026-08-31)

The discriminator above already implies this; this section makes it a binding implementation rule
rather than something an implementer has to infer. **Every screen in the Route map is ONE React
component owning every one of its declared States internally — never a separate route per state.**
This is not aspirational: every screen component listed in the Route map's "Screen component"
column already does this, verified (typecheck, lint, `build-storybook`, a headless-Chrome render of
every declared state as its own Storybook story, screenshot-confirmed). See "Server Components,
Client Components, and Server Actions" and "A screen is one route owning every one of its declared
states internally" in [`07-ui-infrastructure.md`](./07-ui-infrastructure.md) for the concrete
mechanism (props for network data, local/URL state for everything else, real Server Actions for
mutations) and for `PublicReaderScreen`'s one legitimate exception (`withdrawn`/`unreachable` are
genuine Next.js files — `not-found.tsx`/`error.tsx` — not sub-states of one component, because
those ARE the framework's own state-representation mechanism for a 404 and an error boundary, not a
seam this PRD introduced).

## Router decision

Next.js App Router file-based routing, with **route groups carrying the auth boundary**:
`(public)` for the reader, `(app)` for the cockpit, `(auth)` for sign-in. The boundary is structural
— `(public)`'s layout chain performs no session read — rather than conditional on a matcher, so a
new route added under `(public)` cannot accidentally acquire auth, and a new route under `(app)`
cannot accidentally lose it.

## Route map

**Screen component** is the built, verified Client/Server Component this route renders into — see
"Views are stateful, not route-per-state" below. `—` means the route has no screen component (a
route handler, or a route whose only job is a redirect).

| Route | Path | Kind | Rendering | States | Screen component | Primary UCs | Enter when |
|---|---|---|---|---|---|---|---|
| `/d/[token]` | `app/(public)/d/[token]/page.tsx` | public | server-component | document (200, text visible on first paint, figures inline) | `components/screens/PublicReaderScreen.tsx` | `UC-READ-01`, `UC-READ-02`, `UC-READ-03`, `UC-READ-04`, `UC-READ-06` | Any GET to docs.holocrnlib.com/d/<token> from any client. URL shape is frozen: the MCP `share_document` tool describes exactly this shape to every agent session. |
| `/d/[token] not-found` | `app/(public)/d/[token]/not-found.tsx` | public | server-component | withdrawn by author (404, calm "no longer shared" page, no `EmptyState` — see UI Infra risk 46-adjacent note on public-tree client-JS taint) | — (plain markup, no shared screen component) | `UC-READ-01`, `UC-READ-02`, `UC-READ-03`, `UC-READ-04`, `UC-READ-06` | Origin returns 404 for the share token (`is_public` flipped false, or token never existed) and the page calls `notFound()`. |
| `/d/[token] error` | `app/(public)/d/[token]/error.tsx` | public | client-component | device asleep / origin timeout / Access token rejected — uses `EmptyState` (`device-asleep` variant) freely, since this is the one file in `(public)` permitted client JS | — (Next.js error-boundary file, not a shared screen component) | `UC-READ-01`, `UC-READ-02`, `UC-READ-03`, `UC-READ-04`, `UC-READ-06` | The origin fetch throws or returns 5xx. Distinct from 404 on purpose: caching a transient sleep as "withdrawn" would hide a live document behind a stale negative cache entry. |
| `/d/[token]/assets/[id]` | `app/(public)/d/[token]/assets/[id]/route.ts` | public | route-handler | 200 binary · 404 (unshared or asset not on this token) · 502 (origin unreachable) | — | `UC-READ-01`, `UC-READ-02`, `UC-READ-03`, `UC-READ-04`, `UC-READ-06` | The browser requests an image `src` emitted by `rehypeAssetUrls`. This route does not exist today — the origin implements the asset only at `/article/:shareToken/assets/:fileObjectId`. |
| `/` | `app/(app)/page.tsx` | authed | server-component | redirect to /chats | — (`redirect()`, no rendered screen) | `UC-SHELL-01` | Authenticated operator hits the apex path. |
| `/chats and /chats/[conversationId]` | `app/(app)/chats/[[...conversationId]]/page.tsx` | authed | client-component | empty (no conversation) · idle thread · streaming turn · tool call in flight · device unreachable · cancelled · interrupted (connection dropped mid-turn, distinct from cancelled) · long-answer (>500 words adopts document typography) · command-palette (⌘K overlay, owned by `AppShell`, not this screen) | `components/screens/ChatsScreen.tsx` | `UC-CHAT-01`…`UC-CHAT-05` | Operator opens Chats, or arrives from the Library's "Ask about this" with a quoted passage in the URL/router state. |
| `/library` | `app/(app)/library/page.tsx` | authed | server-component (shell) + client-component (`LibraryScreen`, query/filter state) | results · empty archive · no matches for query · device asleep (shell renders, results panel degrades) · shared-audit (filter chip; live URL + "public since" replaces the snippet) · re-query (search/filter edit against URL searchParams) | `components/screens/LibraryScreen.tsx` | `UC-LIB-01`, `UC-LIB-02`, `UC-SHARE-02` | Operator opens the Library or edits search/filter state, which is held in URL searchParams so a search is linkable and shareable. |
| `/library/[documentId]` | `app/(app)/library/[documentId]/page.tsx` | authed | server-component (shell) + client-component (`DocumentScreen`, text-selection state) | document · not found · device asleep (`text-selected` needs no state of its own — `AskAboutThis` owns its selection state internally) | `components/screens/DocumentScreen.tsx` | `UC-LIB-03`, `UC-LIB-04`, `UC-SHARE-01` | Operator opens a document from the Library. |
| `/sign-in` | `app/(auth)/sign-in/page.tsx` | public | client-component | form · submitting · invalid credentials · auth backend unreachable | `components/screens/SignInScreen.tsx` | `UC-SHELL-01` | Unauthenticated request to any (app) route redirects here. Lives in its own (auth) route group so it is not wrapped by the operator shell. |
| `/api/trpc/[trpc]` | `app/api/trpc/[trpc]/route.ts` | authed | route-handler | ok · unauthorised · device unreachable | — | — | Every tRPC call from the operator app, including the chat.stream async-generator procedure. |
| `/api/auth/[...all]` | `app/api/auth/[...all]/route.ts` | public | route-handler | ok · error | — | — | BetterAuth handler mount. Public route by necessity (sign-in must be reachable unauthenticated) but not in the operator's navigable UI. |

## Route contract

| Route | Cache posture |
|---|---|
| `/d/[token]` | public, max-age=60, s-maxage=60 + Cloudflare-CDN-Cache-Control: max-age=60, asserted via next.config headers() on source '/d/:token' and written to caches.default by proxy.ts for status 200 and 404 only. Deliberately does NOT rely on Next ISR / the incremental |
| `/d/[token] not-found` | Same 60s pair as the 200 path - negative caching is what keeps revocation cheap instead of hammering a sleeping device. MUST return HTTP status 404, not 200; the edge caches on status and a 200-with-404-content would be cached as a valid document. |
| `/d/[token] error` | Cache-Control: no-store. proxy.ts must skip cache.put for any non-200/404 status. This is the only 'use client' file in the entire (public) tree and it renders no interactivity beyond a retry link. |
| `/d/[token]/assets/[id]` | Route Handlers own their Response headers directly, so both cache headers are set in code here rather than via next.config. The origin emits Cache-Control: no-store on this endpoint (hono-app.ts:189) and that header MUST be discarded, never forwarded. Stream t |
| `/` | private, no-store |
| `/chats and /chats/[conversationId]` | private, no-store. Client Component because the UIMessage reducer folding streamed parts is client state; useChat is unavailable through tRPC (issue #6103) and AI Elements are driven directly via their state props instead. |
| `/library` | private, no-store. Server Component shell + server-side tRPC prefetch into a HydrationBoundary so first paint is results rather than a spinner; a Client island owns the search input and filter chips. |
| `/library/[documentId]` | private, no-store. Renders the SAME DocumentBody module as /d/[token] with assetBase pointing at the authed asset path. A small Client island listens for text selection and renders the single 'Ask about this' affordance - the Library's only AI surface. |
| `/sign-in` | private, no-store |
| `/api/trpc/[trpc]` | Cache-Control: private, no-store set explicitly on every response. This surface must never touch caches.default - the Workers Cache API has no per-user partitioning. |
| `/api/auth/[...all]` | private, no-store |

## Guards and persistence

- **Guard mechanism.** `proxy.ts` (Next 16's rename of `middleware.ts`) with a **positive
  allowlist** matcher naming only gated paths. Never a negative lookahead — `/((?!api|_next|d).*)`
  excludes every path beginning with the letter `d`, a one-character bug that would gate or ungate
  the wrong half of the product.
- **The guard is UX, not the boundary.** Authorization is enforced per call in the tRPC context.
  A layout does not re-render on every client navigation, so a layout check is not an authorization
  boundary for data.
- **Persistence.** Library search and filter state lives in URL `searchParams`, so a filtered search
  is linkable and back/forward works. The reading position is restored when returning from
  "Ask about this".

## Route Delta — v1.0.0

Every route is NEW at v1.0.0; the delta table exists so later versions record change rather than
restating the map.

| Route | Change | Detail | Discriminator rationale |
|---|---|---|---|
| `/d/[token]` | NEW | public · server-component | initial map |
| `/d/[token] not-found` | NEW | public · server-component | initial map |
| `/d/[token] error` | NEW | public · client-component | initial map |
| `/d/[token]/assets/[id]` | NEW | public · route-handler | initial map |
| `/` | NEW | authed · server-component | initial map |
| `/chats and /chats/[conversationId]` | NEW | authed · client-component | initial map |
| `/library` | NEW | authed · server-component | initial map |
| `/library/[documentId]` | NEW | authed · server-component | initial map |
| `/sign-in` | NEW | public · client-component | initial map |
| `/api/trpc/[trpc]` | NEW | authed · route-handler | initial map |
| `/api/auth/[...all]` | NEW | public · route-handler | initial map |

## Route Delta — v1.1.0

Phase 4a's whole-design inventory (`design/inventory.json`, confirmed 2026-08-30) read every drawn
frame across all decks and found more states than this map's v1.0.0 route rows named — 9 drawn
states for `/chats` against 6 listed, 6 for `/library` against 4. Per the design-owner's ruling at
B-inv ("trust the drawings, flag the doc"), the drawn states are canonical and this doc is updated
to match rather than the inventory being narrowed to fit it.

| Route | Change | Detail | Discriminator rationale |
|---|---|---|---|
| `/chats and /chats/[conversationId]` | STATES ADDED | + interrupted, long-answer, command-palette | Each is a distinct drawn frame (cockpit-dc/14, cockpit-dc/11, cockpit-dc/12), not a restyle of an existing state — interrupted is red/connection-dropped vs. cancelled's grey/user-stopped; long-answer is a typography mode, not an overlay; command-palette is reachable from both `/chats` and `/library` but owned by the (app) layout, not a new route. |
| `/library` | STATES ADDED | + shared-audit, re-query | Both were already covered by this doc's own discriminator text ("the audit view is a *state* of `/library` reached by a filter chip") but were never added to the States column; re-query is the URL-searchParams-driven refinement already described under Persistence. |

## Route Delta — v1.2.0

The UI component layer was built and verified (27 atoms, 19 molecules, 6 organisms, 6 screens —
`design/manifest.json`) before this route map's "Screen component" column existed. No route
changed shape; this version adds the component cross-reference and restores several Route map
cells that were truncated mid-word on disk in every prior version of this file (a pre-existing
authoring defect, not new content — e.g. `/d/[token]`'s States cell previously read "...device
unreachable (500/502, 'temporaril" and cut off there). The `/` row's Primary UCs cell previously
repeated `UC-READ-01`...`UC-READ-06` verbatim from the row above it, which cannot be correct for an
authenticated-apex redirect route — corrected to `UC-SHELL-01`.

| Route | Change | Detail | Discriminator rationale |
|---|---|---|---|
| `/d/[token]`, `/d/[token] not-found`, `/d/[token] error`, `/d/[token]/assets/[id]`, `/chats and /chats/[conversationId]`, `/library`, `/library/[documentId]`, `/sign-in` | ANNOTATED | Added "Screen component" column values; restored truncated States/Enter-when cell text | Not a route or state change — a documentation-completeness fix plus the new binding "stateful views" rule above |
| `/` | CORRECTED | Primary UCs `UC-READ-01`…`UC-READ-06` → `UC-SHELL-01` | The prior value was a copy-paste artifact from the `/d/[token]` row above it; an authenticated-apex redirect cannot serve public-reader use cases |

## UI-facing UC coverage

19 of 20 use cases are UI-facing; each maps to a route above.
`UC-READ-06` (preserve every circulating share link) is deliberately **not** UI-facing — it is a URL
contract asserted by tests, not a screen.

---

_Route map merged from `nextjs-planner.architecture.json` (`routes`) and
`shadcn-ai-elements-planner.ui-infra.json` (`route_map_draft`)._
