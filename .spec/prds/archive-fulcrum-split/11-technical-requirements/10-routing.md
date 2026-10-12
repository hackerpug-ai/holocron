---
stability: CONSTITUTION
last_validated: 2026-10-12
prd_version: 1.0.1
---

# Routing & Views

## Principle

Every UI-facing change in this PRD is a **STATE of an existing web-client route**. The
route-vs-state discriminator (~/Projects/brain/docs/PRD-TECH-REQUIREMENTS.md Part 2): no change
crosses a product seam — the frame composition of any screen never changes; only states, copy, and
data sources move. **This PRD adds zero routes and deletes zero routes.**

## Route map

| Route | Path | Kind | States | Primary UCs |
|-------|------|------|--------|-------------|
| public-reader | `/d/[token]` | public | document (default) · withdrawn (unchanged) · **temporary-failure (reworded stranger-readable; replaces the device-asleep render)** · figure-broken (CSS-only, unchanged) | UC-ARCH-01, UC-MIGR-02 |
| public-asset | `/d/[token]/assets/[id]` | public | bytes (immutable, edge-cached) · missing | UC-ARCH-01 |
| public-preview | `/d/[token]/opengraph-image` | public | preview-card (unchanged) | UC-ARCH-01 |
| chats | `/chats/[[...conversationId]]` | app | empty · streaming · tool-in-flight · **archive-failure (replaces device-unreachable)** · sign-in-expired (reworded) · **research-queued (new: waiting for hive + last-heard-from)** · **research-running (hive-claimed)** · **research-finished (LibraryRow swap)** · cancelled · interrupted · long-answer | UC-RSCH-01, UC-RSCH-02 |
| library | `/library` | app | results (facets gain `writer` via `?writer=`) · no-matches · nothing-public · empty-archive (reworded) · **archive-failure (replaces device-asleep)** | UC-ARCH-02, UC-CLIENT-02 |
| document | `/library/[documentId]` | app | document (writer joins the provenance band) · not-found · archive-failure | UC-ARCH-02, UC-CLIENT-02 |
| document-asset | `/library/[documentId]/assets/[id]` | app | bytes | UC-ARCH-02 |
| sign-in | `/sign-in` | app | form · error (unchanged) | UC-ARCH-02 |

## Rejected routes (state, not route)

- `/hive` or `/status` — hive status is a state of the existing shell status slot + the Chats
  research card; live truth lives in the CLI on the machines. No seam crossed.
- `/clients` — client management is CLI-first (owner decision); a cockpit route only if the CLI
  proves insufficient.
- `/migration` — watched via the CLI report + existing Library counts + the shared-audit filter; a
  screen with no post-cutover life is not a seam.
- A routable public error page (e.g. `/unavailable`) — the failure is the `/d/[token]` error-boundary
  state; a routable one invites the 200-OK cached error shell, the exact six-day masking class.

## Route Delta — v1.0.0

v1.0.1 changes no route. The delta below is unchanged.

| Route | Delta | Detail | Discriminator rationale |
|-------|-------|--------|------------------------|
| public-reader | CHANGED | +state temporary-failure (reworded); −device-asleep render | State of the same boundary, not a seam |
| chats | CHANGED | +states research-queued/running/finished; archive-failure replaces device-unreachable | Same frame; new data states |
| library | CHANGED | +writer facet state; archive-failure replaces device-asleep | Same frame |
| document | CHANGED | writer joins the provenance band | Same frame |
| all others | — | unchanged | — |

_No routes added, deleted, or retargeted. The web-client PRD's route map remains authoritative for
everything this PRD does not touch._
