---
stability: CONSTITUTION
last_validated: 2026-10-12
prd_version: 1.0.1
---

# UI Infrastructure

The UI delta is thin by design: an infrastructure PRD with state changes on an existing, fully
designed surface. From the frontend-designer ui-infra proposal, feasibility-checked by the
mastra-planner ui-infra proposal.

## Design libraries — all exists-reuse, nothing new

shadcn/ui primitives (vendored, base-nova) · Tailwind v4 theme layer over `styles/tokens.css`
(CONSTITUTION-stable, **zero token changes**) · lucide-react icons · ai-elements (conversation/
message/tool/reasoning) · Storybook (new states get stories in existing files).

## Component disposition

| Component | Action | Note |
|-----------|--------|------|
| `DeviceStatusIndicator` | modify | Hive slot shows the last report and its receipt time ("last heard from <time>"). Counts on this slot are that report, not a live claim. |
| `DeviceUnreachableBanner` | modify | Becomes the ONE archive-failure banner + Retry. A browser-session refusal offers sign-in and does not call the archive. An archive credential or binding refusal shows this archive-failure state and keeps the browser session. |
| `lib/device-status-copy.ts` | modify | Stays the single definition site; device states replaced; NEW stranger-readable public-failure copy block. Locked sprint-08 specs pinning these literals change in the same change. |
| `server/device/status.ts` | modify | Probe target swaps to the archive service binding; the ok/degraded/auth/unreachable taxonomy survives, device naming goes. |
| `EmptyState` | modify | `device-asleep` variant → `archive-unavailable`; `empty-archive` drops "dispatch a run". |
| `app/(public)/d/[token]/error.tsx` | modify | Stranger-readable copy; keeps `PUBLIC_RENDER_ERROR_MARKER` + 502/no-store downgrade (an error shell must never cache as a 200 document). |
| withdrawn `not-found.tsx` | reuse | Unchanged — must stay visually/verbally distinct from temporary failure. |
| `NavRail` / `MobileHeader` | modify | Status slot becomes hive last-heard-from. |
| `FilterBar` / `LibraryScreen` | reuse/modify | `FACET_KEYS` gains `writer` (URL-driven `?writer=`, linkable). |
| `LibraryRow` / `ProvenanceHeader` | modify | Optional writer line, cockpit-only; pre-split rows read "writer not recorded (before the split)". |
| `ResearchCard` | modify | Union gains `queued` (waiting for hive + last-heard-from), `cancel_requested` (stays visible until the hive acknowledges stopping), and `failed`-with-reason; `claimed`→dispatched, `delivered`→finished swap-in-place, `cancelled` after that acknowledgement. |
| `ChatsScreen` | modify | Per-capability failure: hive-offline never disables the composer; the research tool answer names the hive state in-band. |
| Reader, preview card, share controls, sign-in, shell, reading column | reuse | Untouched layout; only the data source behind the BFF moves. Preview checks compare image bytes, not only the image URL. The human preview gate is iMessage, per [Planning defaults](./00-planning-defaults.md). |

## BFF surface change

Retires `device.status` + asleep/unauthorized split + CF-Access plumbing. Stays `documents.*`
(origin-compatible shapes pinned by contract tests generated from current device responses BEFORE
the archive Worker is written — additive fields like `writer` are safe, renames are not). Adds
`hive.status`, `research.status`/`research.cancel` (plain tRPC query, `refetchInterval` only while
queued, claimed, or cancel_requested, ships independently of the chat backend — which is a `TODO(data-wiring)` stub
today), writer passthrough (the `.strict()` filters schema gets a deliberate `writer` key).

## UI constraints

Locked-spec copy changes in lockstep · public tree zero-JS discipline (exactly one `use client`
file) · stranger-readable failure copy (no device, no owner, no product name) · phone width 390 px
for every changed state (≥44 px tap targets) · frozen share URL shape · hive wording always
last-heard-from · per-capability failure (no whole-screen failure for a hive problem) · writer
cockpit-only · one action per state.
