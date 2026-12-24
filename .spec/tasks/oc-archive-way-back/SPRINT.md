---
sprint_id: oc-archive-way-back
source_outcome: oc-archive-way-back
source_state: .spec/state.json
planned_from_source_sha: b822738177790dee101800b205750f8c33f95a01d3b16b0920a76d361083cadb
source_revision: 3140
planned_at: 2026-12-24T10:26:32Z
base_branch: main
x-implementation-protocol: kb-implementation/v1
---

# Sprint: The way back for the archive's data, readable and rehearsed before the switch

> Rendered from this outcome's task records by `outcome_state.py export-sprint`. Do not edit by hand: change the
> plan with `/kb-outcome-tasks-plan` and render again.

## Overview

**Question:** Can I read the way back before I switch, and abandon the move with nothing lost — the archive's documents, figures, shares and key revocations — when the finish line is not met?

### Outcome Acceptance Criteria (`UC-MIGR-04`)

The way back is readable before the switch. Lossless return stays supported through the 30-day rollback window in [Planning defaults](./11-technical-requirements/00-planning-defaults.md): journal, pause, reconcile, then change serving authority. The move ends at a checkable finish line after which the old system is switched off on purpose. Covers FR-26 and FR-27.

- **AC-1:** Operator can read the way back before switching
- **AC-2:** Operator can abandon the move with nothing lost when the finish line is not met

### In Scope

- The readable way back: the migration runner prints, before any switch, the steps the rehearsal itself runs — journal, pause at every door, reconcile the journal and the file bytes, verify current withdrawals and revocations, then change serving authority only after reconciliation succeeds — and names what it keeps; reading it writes nothing on either side (UC-MIGR-04 AC-1).
- A rollback journal at the archive's door recording every acknowledged post-cutover mutation of the archive's own data — document saves and updates (content), figure files with their committed identity and bytes (asset), share and withdraw changes (share) and client-key revocations (client-key) — with completed research documents delivered through `research_deliver` journaled and returned as documents, with their sources and figures. Collection takes the journal and the file bytes whole or names the missing class and exits 1; it never drops a class and never writes to either live side.
- The pause at every door while the way back runs: the archive door and the agent door refuse writes with one plain moving message while reads keep answering; then the journal and the file bytes are reconciled into the old system through fallback schema and adapters prepared before cutover, without overwriting what it already holds, and serving authority changes only after reconciliation succeeds; the current serving side stays until then.
- A check that every withdrawal and key revocation is still in force after the way back, naming each one it verified, and refusing its verdict, naming the state, when one is not.
- A restored-snapshot rehearsal of the way back that makes a post-cutover document save, update, figure file, withdrawal, key revocation (through `holo clients revoke`) and delivered research document through real product actions on the rehearsal copy, finds every one of them on the old system afterwards, names the old system the truth again, and follows exactly the steps the printed way back names, in the same order (UC-MIGR-04 AC-2).
- The figure file is written through the door's existing figure-bearing write, `research_deliver`, as a document delivery with no research run behind it: its committed file identity is recorded, the document and delivery rows the call creates are accounted for, and after the way back the same file and its bytes are found; `store_document` gains no figure upload and the ordinary document save stays its own check (the figure half of the 2026-11-22 answer to q-oc-way-back-figure-write, under the owner's standing instruction sid-002: "Use the existing figure delivery").
- An abandonment rehearsal partway through the move on the rehearsal copy: the old system still the truth, every document still there, and the partial new copy discarded or marked, with nothing lost and nothing ambiguous (UC-MIGR-04 AC-2).
- Reading never pauses: a link shared before the split answers its document on every sample across the rehearsal and the abandonment, a withdrawn link stays withdrawn, and a temporary failure shows a plain try-again page, never the document — checked on the reader oc-links-open-on-cloud-archive builds (2026-11-22 answer to q-oc-way-back-reader-prerequisite, under the owner's standing instruction sid-002).
- Journal rows come only from real product actions on the rehearsal copy — the door's own tools under named client keys and `holo clients revoke` — never inserted directly, and no check is reduced to pass (2026-11-22 answer to q-oc-way-back-journal-prerequisites, under the owner's standing instruction sid-002: "A plan is not proof: do not insert journal rows directly or reduce what the test checks."), applied to the classes this outcome keeps.
- Planned fresh against today's code (owner, 2026-12-09: "Start fresh on new route"): the gate steps and a few tasks at a time are written when this outcome is picked; the fifteen tasks of oc-way-back stay in that record and never run.

### Out of Scope

- The switch itself — The cutover is its own question; this outcome only makes it safe. The owner holds the switch for Fulcrum (2026-12-09: "Hold the switch for Fulcrum"). (moved to oc-switch-never-breaks-links)
- The dated finish line and the old system's switch-off (UC-MIGR-04 AC-3, AC-4) — They happen after the rollback window closes. (moved to oc-old-system-off)
- A research run completed locally by the mission engine keeping its terminal state through the way back (the mission-engine leg of oc-way-back's WAYB-004), and the PRD planning default that local research completed during the rollback window is preserved — Research runs are Fulcrum work, which the owner removed from the open outcomes on 2026-12-09 ("I think I want to remove the fulcrum work from the open outcome list and just handle porting over holocron to the new cloudflare based web system"). A completed research document already in the archive is still kept here, as a document. It returns with Fulcrum.
- Verifying research runs' terminal states at the door after the way back (the terminal-state half of oc-way-back's DORP-003) — A research request's terminal state is Fulcrum's (owner, 2026-12-09). Withdrawals and key revocations are still verified here. It returns with Fulcrum.
- Journaling, collecting and reconciling research-request and delivery-bookkeeping mutations (the PRD's request and delivery classes), including the seven-kind rehearsal with a research request that finishes with its own delivery (the 2026-11-22 answer to q-oc-way-back-journal-prerequisites) — Research requests and their deliveries are Fulcrum's (owner, 2026-12-09); the outcome that delivered them (oc-research-request-collected) was deleted to .spec/archive.json. The delivery row the figure write creates is accounted for in the proof but not reconciled here. It returns with Fulcrum.
- A separate delivery from a real completed local research run, and that run's completed state verified after the way back (the research half of the 2026-11-22 answer to q-oc-way-back-figure-write) — It needs a real research run, which waits for Fulcrum (owner, 2026-12-09). The figure half of that answer stays in scope.
- Journaling cockpit chat-state changes (the PRD's chat-state class) and preserving them through the way back — Chat history stays on the old system by the owner's 2026-11-05 choice (oc-move-known-worked's out of scope), no live outcome writes chats to the cloud archive, and the cockpit's move is parked with the switch group until Fulcrum returns.
- Building the reader bound to the rehearsal archive that the read-through check uses — The reader setup stays with the circulating-links outcome (2026-11-22 answer to q-oc-way-back-reader-prerequisite, under the owner's standing instruction sid-002). (moved to oc-links-open-on-cloud-archive)

## Tasks

| ID | Title | Agent | Points | Wave |
|---|---|---|---|---|
| AWJ-001 | [Record every acknowledged archive change in a journal, with a pause the database enforces](TASK-AWJ-001.md) | cloudflare-workers-implementer | 5 | A |
| AWJ-002 | [Refuse every archive write with one plain moving message while reads keep answering](TASK-AWJ-002.md) | cloudflare-workers-implementer | 5 | B |
| AWJ-003 | [Let the operator pause the archive and take the journal and its files whole, or be told what is missing](TASK-AWJ-003.md) | cloudflare-workers-implementer | 8 | B |
| AWD-001 | [Pause every write on the old system with the same moving message while reads keep answering](TASK-AWD-001.md) | mcp-implementer | 8 | A |
| AWD-002 | [Refuse revoked keys on the old system and check that every withdrawal and revocation is still in force](TASK-AWD-002.md) | mcp-implementer | 8 | C |
| AWB-001 | [Bring a collected journal back into a copy of the old system without overwriting what it holds](TASK-AWB-001.md) | mastra-implementer | 8 | D |
| AWB-002 | [Abandon the move partway, with the old system whole and the partial copy marked](TASK-AWB-002.md) | mastra-implementer | 5 | C |
| AWB-003 | [Print the way back before the switch, and run exactly those steps with the serving side changed last](TASK-AWB-003.md) | mastra-implementer | 8 | E |
| AWB-004 | [Rehearse the way back on a restored snapshot with real changes, and find each one on the old system](TASK-AWB-004.md) | mastra-implementer | 8 | F |
| AWR-001 | [Show a stranger one plain try-again page when a shared link cannot be read for a moment](TASK-AWR-001.md) | nextjs-implementer | 3 | A |
| AWR-002 | [Watch shared links while a rehearsal runs, and prove reading never pauses](TASK-AWR-002.md) | mastra-implementer | 8 | G |

## Dependencies

- **AWJ-001** depends on: none
- **AWJ-002** depends on: AWJ-001
- **AWJ-003** depends on: AWJ-001
- **AWD-001** depends on: none
- **AWD-002** depends on: AWD-001, AWJ-003
- **AWB-001** depends on: AWJ-003, AWD-001, AWD-002
- **AWB-002** depends on: AWJ-003
- **AWB-003** depends on: AWB-001, AWB-002, AWJ-002, AWJ-003, AWD-001, AWD-002
- **AWB-004** depends on: AWB-003, AWJ-002, AWD-002
- **AWR-001** depends on: none
- **AWR-002** depends on: AWB-002, AWB-004, AWD-002

## Product verification

Independent verification plans journeys after landing. Preserve all owner restrictions in the source plan.

## Task Detail Files

- [TASK-AWJ-001.md](TASK-AWJ-001.md)
- [TASK-AWJ-002.md](TASK-AWJ-002.md)
- [TASK-AWJ-003.md](TASK-AWJ-003.md)
- [TASK-AWD-001.md](TASK-AWD-001.md)
- [TASK-AWD-002.md](TASK-AWD-002.md)
- [TASK-AWB-001.md](TASK-AWB-001.md)
- [TASK-AWB-002.md](TASK-AWB-002.md)
- [TASK-AWB-003.md](TASK-AWB-003.md)
- [TASK-AWB-004.md](TASK-AWB-004.md)
- [TASK-AWR-001.md](TASK-AWR-001.md)
- [TASK-AWR-002.md](TASK-AWR-002.md)
