---
sprint_id: oc-move-known-worked
source_outcome: oc-move-known-worked
source_state: .spec/state.json
planned_from_source_sha: 263816808a9dc01679583156767c4e611bf77855bbec5c3a8d45232594d590e3
source_revision: 3070
planned_at: 2026-12-23T21:30:02Z
base_branch: main
x-implementation-protocol: kb-implementation/v1
---

# Sprint: Watch the move and know it worked

> Rendered from this outcome's task records by `outcome_state.py export-sprint`. Do not edit by hand: change the
> plan with `/kb-outcome-tasks-plan` and render again.

## Overview

**Question:** Did the move work — does every content type's source count equal its destination count, every share link and search vector match by identity, and each of the operator's known-answer meaning searches find its document on the new archive?

### Outcome Acceptance Criteria (`UC-MIGR-01`)

The operator sees what will move before anything moves, watches counts match after the copy, and gates the switch on meaning-search parity with vectors re-created remotely beforehand. Covers FR-21, FR-22, FR-24.

- **AC-1:** Operator can read a plain inventory of what will move, what is left behind on purpose, and what is still unknown, before anything moves
- **AC-2:** Operator can see source and destination counts side by side for each content type after the copy
- **AC-3:** System can hold the move as not-done while any count differs
- **AC-4:** Operator can run meaning searches he knows the answers to and see the known documents found on the new archive before the switch
- **AC-5:** System can re-create every search vector with the remote embedding service before the switch, so meaning search works from the first minute after cutover

### In Scope

- The `holo migrate` command group — blobs, inventory, writers, snapshot, rehearse, parity, searches, vectors, delta-time — reading the old system read-only and refusing a snapshot while its scheduler writes
- The checkpointed copy contract: export bundle, stage runner that resumes a rehearsal, D1 import in resumable chunks with the full-text index rebuilt, R2 upload verified by sha256, remote re-embed into the pinned space, and Vectorize upsert
- `holo migrate vectors` judges the re-created vectors from the move's destination alone — the rehearsal archive's D1 passage ids, its Vectorize ids and the remote space its embedding jobs record (`cf-bge-large-en-v1.5`, Workers AI) — and reads no database on the operator Mac (owner, 2026-12-09: "the holocron database is on the current holocron device and that is what must be migrated"); the source side of the same vectors is the parity report's `search vectors` row
- The parity report: per-type source and destination counts side by side, share links checked by identity (token, document, live state) and search vectors by identity, `move: done` only when everything matches, and imported documents keeping no creation writer
- The operator's known-answer meaning searches run against the new archive and the old system in one run, with found-by-meaning-alone detection (bar: at least 1 found by meaning alone, achieved by 2 new questions sharing no words with their documents, drafted by the plan and approved by the owner — the approval is on record in `~/known-answers-approval.txt`, read by the gate before the run; the original 25 rows share at least two words each so none is meaning-alone), refused keys never reported as misses, same-first counted once per distinct question (80 percent, 16 of 19), and the delta copy timed against the cutover pause bound
- The pre-move share, made once by this outcome's run manager before the gate's first step, so before the gate takes the production snapshot, while the old system runs as usual and with no stop of production of its own (owner, 2026-12-09: "move-known-worked makes it" — "Before its gate takes the production snapshot, move-known-worked's run manager makes the share: it picks the document, sends the link to nobody, and tells you which one. No extra stop of production."; earlier, 2026-11-12: "Claude picks and shares"). It is the run manager's action, not a task: it picks one document on the old system on a topic that is not private and with no share link yet — one with a figure the public reader serves (a `document_assets` row) when any exists; none does on 2026-12-09 (0 `document_assets` rows), so it shares a document without figures (owner, 2026-12-09: "Share a document without figures"), which proves the share link carries over and nothing about figures. It shares it once with `share_document` at the production agent door (the holocron MCP server on the device, whose links docs.holocrnlib.com serves), through the route the operator Mac's own `holocron` MCP client uses (`mcpServers.holocron` in `~/.claude.json`: today `http://127.0.0.1:44113/mcp`, a local access proxy, with that client's own `Authorization` header, read without printing it); Doppler's `HOLO_KEY_MCP` is not the device's key (2026-12-09: the device answered `unknown API key` to it); reads it back with `get_document`; sends the link to nobody and never calls `unshare_document`; writes `~/holocron-move-share.json` (summary, title, documentId, shareToken, topic, figures, `sent_to: nobody`, shared time; outside the repository, so the token enters no commit or log); and tells the owner the document's title and id. A later walk reuses the recorded share. Gate step 2 shows the share and whether its page serves a figure, and step 14 shows it carried live onto the rehearsal archive for oc-links-open-on-cloud-archive. Moved here from oc-links-open-on-cloud-archive.

### Out of Scope

- Chat history (137 conversations, 1,171 chat messages) and citations (164 claim-to-source links) moved to the new archive — The owner chose on 2026-11-05 (option 1) to leave them on the old system for now; the inventory lists them as staying behind on purpose and every snapshot keeps a copy. Whether they are moved or dropped on purpose before the old system is switched off is an open question for the owner.
- The queue bookkeeping (about 114 GB across queue_jobs, queue_outbox, queue_effects, job_runs and queue_inbox) and the past-migration leftovers — Not content; the objective needs documents, files and share links to move.
- A second-provider re-embed fallback when meaning-search parity fails — Withdrawn by the owner ruling of 2026-11-09: Workers AI bge-large-en-v1.5 1024-d is the only embedding provider, and a parity failure is a product defect remediated in the same space. The gate step that forced the failure is withdrawn with it.
- The runner's switch command, the flip of serving authority and the write pause — The cutover is its own question (oc-switch-never-breaks-links). (moved to oc-switch-never-breaks-links)
- The way-back document and its rollback rehearsal (UC-MIGR-04 AC-1, AC-2) — Split out as its own question (mcp-planner's cut): the way back must be readable and rehearsed before the switch, and proven against the rehearsal archive this outcome loads. (moved to oc-archive-way-back)
- Opening every circulating link on a staging reader before readers are sent there — The read exercises are the link check's own question. (moved to oc-links-open-on-cloud-archive)
- Sending the pre-move share link to anyone, and withdrawing it — The owner chose 'Claude picks and shares' on 2026-11-12 and on 2026-12-09 that the run manager "sends the link to nobody"; the owner may withdraw it with `unshare_document` after the move. It exists only so oc-links-open-on-cloud-archive has a real carried share link to check.
- A figure attached to a document on the old system so that the pre-move share carries a figure — On 2026-12-09 the old system held 0 `document_assets` rows, so no document there has a figure the public reader serves. The owner chose on 2026-12-09 to "Share a document without figures" instead of writing new content to production, so the share proves the link carries over and nothing about figures.
- A count of the local fleet's embedding calls during the move, read from a Postgres ledger (the report's former `local-fleet embedding calls` line) — The owner said on 2026-12-09 that the laptop database step 1 then exported is wrong: the move's source is the old system's database `holocron` on the holocron device and its destination is the Cloudflare archive. No ledger counts this move's fleet calls: the operator Mac's `mortal_context` is neither end of the move; the device's ledger records the old system's own production embeds (3 in the day before 2026-12-09), so a count there fails for reasons that are not the move; and the snapshot's restored cluster records the known-answer searches' old-system side by design. The vectors' maker, the rehearsal Worker's minute cron, calls Workers AI and has no route to the fleet, and `load-reembed.test.ts` checks that nothing under `packages/platform/src/migrate/load/` imports the fleet's embed client. AC-5 is proven by steps 18 to 20 and 22 to 24.

## Tasks

| ID | Title | Agent | Points | Wave |
|---|---|---|---|---|
| FIX-RH-05 | [Pin every CLI launch in the vector and known-answer flow tests so the outcome's pin check passes](TASK-FIX-RH-05.md) | mastra-implementer | 3 | A |

Already landed in this outcome, not part of this sprint: CLEAN-MIGR-01, CLEAN-MIGR-02, FIX-RH-01, FIX-RH-02, FIX-RH-03, FIX-RH-04B, LOAD-001, LOAD-002, LOAD-003, LOAD-004, LOAD-005, LOAD-006, MOVE-001, MOVE-002, MOVE-003, MOVE-004, MOVE-005, MOVE-006, MOVE-007, MOVE-008, MOVE-010, MOVE-011, MOVE-012, MOVE-013, SHR-001.

## Dependencies

- **FIX-RH-05** depends on: none

## Product verification

Independent verification plans journeys after landing. Preserve all owner restrictions in the source plan.

## Task Detail Files

- [TASK-FIX-RH-05.md](TASK-FIX-RH-05.md)
