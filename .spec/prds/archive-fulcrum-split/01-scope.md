---
stability: FEATURE_SPEC
last_validated: 2026-11-11
prd_version: 2.1.2
scope_posture: full
---

# Scope

**Scope posture:** Full feature — a complete, polished initiative.

**Objective** (from [00-overview.md](./00-overview.md), the owner's own words): Holocron becomes an
always-available cloud archive that needs no machine at home. Fulcrum becomes a separate local
research system on the owner's own inference machines, delivering finished research to Holocron the
same way any other authorized client does. Goals G1-G4 as listed there.

## Deliverables

- Holocron, the cloud archive — the always-on archive behind the public reader, the web cockpit, and the agent door
- Fulcrum, the local research hive — the research product on the owner's inference machines, split out of the archive's backend
- The client key model — named clients with scoped keys that every writer, Fulcrum included, uses
- The research handoff — request routing and finished-document delivery between the two products
- The one-time data migration from the device database, with search vectors re-created by a remote embedding service
- The health watch on the public pages and the agent door
- The retirement tail — mobile sync, dead workloads, and the old device system switched off on purpose

## In Scope

### Cloud archive availability (G1)

- reader opens any circulating share link, with its figures, at the same address, at any hour
- operator signs in and works the cockpit with no home machine in any request path
- terminal agent searches, reads, saves, and shares through the agent door with no home machine running
- system serves plain failure states that name no device, and never confuses failure with withdrawal
- operator reads the archive in a phone browser away from home
- operator updates each product independently, with the previous version kept serving
- health watch tells the operator within minutes when the public pages or the agent door stop serving correctly

### Client identity and writer attribution (G2)

- operator lists every authorized client, issues a key scoped to a named purpose, and revokes one client alone
- system names the writing client on every document, and the operator filters the Library by writer
- fulcrum writes through the same client door as a terminal agent, under its own scoped key

### Fulcrum split-out and delivery (G2)

- fulcrum runs research on the owner's machines with the archive unreachable, and initiates every exchange itself
- fulcrum, its database, and its model router run together on one inference machine, with the laptop and the holocron device out of its path
- operator moves fulcrum to another fleet machine, or adds a machine to the fleet, by changing configuration alone
- fulcrum delivers a finished document, with its sources and figures, whole or not at all, and gets a confirmation naming the archived document
- system never lands a delivery twice and never loses a finished run while the archive is unreachable
- operator sees waiting deliveries, failure reasons, and the hive's state worded as last-heard-from

### Research request routing (G2)

- operator or terminal agent leaves a research request at the archive's door using the research tools already known there, and fulcrum collects it
- whoever asks gets an immediate plain answer naming the hive's state, never a silent hang
- operator checks a run's progress and cancels it through the same door the request was left at

### Data migration and cutover (G3, G4)

- operator reads a plain inventory of what moves, what is left behind on purpose, and what is still unknown, before anything moves
- system moves documents, files, and share links with matching counts between old and new
- system re-creates every search vector with the remote embedding service before the switch, so meaning search works from the first minute after cutover
- operator checks every circulating share link on the new archive, including withdrawn ones, before readers are sent there
- system runs the switch with reading never paused and one named source of truth for sharing changes
- operator reads the way back before switching, including the lossless rollback in Planning defaults, and sees a dated finish line after which the old system is switched off on purpose

### Retirement and decommission (G1)

- dead workloads stop running in both products, and none becomes a Fulcrum workload
- every tool an agent could call before the split still works, answers where it went, or answers plainly that it is gone
- mobile is deprecated at cutover: the sync service shuts down and the mobile key is refused by name; no app update and no in-app retirement message; phone reading stays in the browser

## Out of Scope

- Mobile app updates, an in-app retirement message, or any new data source for the app. Mobile is deprecated. Phone reading happens in the phone browser through the web client.
- Porting the dead workloads (subscriptions, feeds, what's-new, morning digest, shop, toolbelt, assimilation, business-report, audio transcripts) to either product — verified dead in production (no output since 2026-08); retired, not ported.
- Moving queue bookkeeping (about 79 GB) and the past-migration leftovers — not content; the objective needs content, files, and share links to move.
- The research trail (findings, iterations, session history) in the archive — the archive holds finished work only; the trail stays where the work was done (owner-confirmed).
- Fulcrum's own mission behavior — cadence, dossiers, briefs, budgets, selectors — owned by the existing Fulcrum PRD (`.spec/prds/fulcrum/`); this PRD owns the split, the client relationship, and delivery.
- Redesigning the web client beyond the states this split changes — the web-client PRD owns those screens; this work swaps the data source and retires the device states.
- A cockpit screen for client-key management — command line first for the one expert user; a screen is added only if the command line proves not enough.
- Showing the writer on the public share page or preview card — default is no change to the public page; reversible later.
- The phone app's non-reading views (chats list, feeds, subscriptions, tasks in the app) — the app is frozen; those views either exist in the web client or are knowingly gone.
- The archive calling local models — the connection stays one-way; a research request reaches the local fleet only when Fulcrum collects it (owner-confirmed 2026-11-02).
- Actually adding fleet machines, or moving Fulcrum off its first host, during this initiative — the owner may do either later; this work only makes each one a configuration change.
- The laptop's own router and the coding tools that use it — it keeps serving those tools and only leaves Fulcrum's path.

## Constraints

- Single operator: one person builds, runs, and uses both products; keyboard-first, terminal-led.
- Existing public addresses are frozen: no share URL in circulation may change, and the public hostname stays put.
- Research inference never leaves the owner's machines; no cloud fallback for research.
- Fulcrum's host is `inference1` for now (owner decision 2026-11-02, restated 2026-11-11). The name lives in configuration, not code.
- `kamino` is not part of this project: Fulcrum never runs on it, and nothing in this work names it as a host (owner, 2026-11-11). Bringing the hive up on `inference1` reaches its first host; it is not the host move left out of scope above.
- The repo currently blocks branch pushes; all work lands on `main`.
- The phone app is deprecated at cutover; the phone browser is the only phone reading surface this work may build for.
- Hosting is decided (Cloudflare Workers + D1 + R2 with Mastra on Cloudflare); this PRD verifies inside that decision, it does not revisit it.
