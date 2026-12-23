---
sprint_id: oc-library-names-writer
source_outcome: oc-library-names-writer
source_state: .spec/state.json
planned_from_source_sha: a6627ca2d181c8a6a6527eca34caa19c39bc3f53f7e85a230dd9bb27833a7f11
source_revision: 3113
planned_at: 2026-12-23T23:17:50Z
base_branch: main
x-implementation-protocol: kb-implementation/v1
---

# Sprint: The Library names the client that wrote each document

> Rendered from this outcome's task records by `outcome_state.py export-sprint`. Do not edit by hand: change the
> plan with `/kb-outcome-tasks-plan` and render again.

## Overview

**Question:** Does the Library name the client that wrote each document — filterable by writer, with pre-split documents saying writer not recorded?

### Outcome Acceptance Criteria (`UC-CLIENT-02`)

Every document names the client that created it, in the cockpit only. Later edits preserve that creation writer, including a null pre-split writer. Covers FR-08.

- **AC-1:** Operator can see the client that wrote a document on its Library row and in the document header
- **AC-2:** Operator can filter the Library to documents written by Fulcrum
- **AC-3:** Operator can read "writer not recorded (before the split)" on documents written before the split, never a guess
- **AC-4:** Terminal agent can see its own name on the document it just saved

### Outcome Acceptance Criteria (`UC-CLIENT-01`)

The operator CLI, authorized by a Cloudflare account, lists clients, issues scoped keys, and revokes one client alone. Ordinary archive clients have no management authority. Revocation applies on the next request. Covers FR-09, FR-10, and FR-11's key scope.

- **AC-6:** Operator can see a key issue refused, with a plain reason naming the existing client, when he gives a name another client already has

### In Scope

- The creation writer named in the cockpit only — the Library row and the document header — with the writer filter on `/library`, and `writer not recorded (before the split)` preserved through later edits. The writer name is the client's key name; for terminal agents the owner has ruled (2026-11-12, answer 11) "One key per machine": one key per computer — `laptop`, `inference1`, `inference2` — shared by every tool on it, so that machine name is the writer name the Library shows
- The key-issue name-collision refusal naming the existing client, with no secret printed and the existing client untouched. The reason says plainly that an existing client holds the name and was not changed; today's refusal names it but does not say that. Re-issuing a revoked client's own name keeps working as it does today
- The terminal agent seeing its own machine's key name on the document it just saved, in the save's answer and when it reads the document back, and still that name after another client edits the document
- The writer comes only from the key that created the document. A writer name the caller sends is accepted as data and never becomes the writer; a later edit, share or withdrawal never changes it; and a client's documents keep naming it after its key is revoked. The cockpit shows the writer exactly as the door states it and never works one out
- The archive door's `list_documents` answers a writer on every row in the same words `get_document` uses, takes an optional exact writer-name filter that also governs the total count and paging, and lists the writers present in the archive beside the existing category, type and status lists. These are additions only and optional for callers: every existing field, filter, order, cursor, count and refusal keeps its name, type and meaning
- The writer filter is offered beside the Library's category, type, status and share filters and combines with them. It lives in the address as `/library?writer=<name>`, so a filtered Library can be linked, and it clears alone or with the others, bringing the full list back. The door does the filtering, not the cockpit, so counts and `Show more` stay right
- The writer filter applies to the Library list only. When the operator starts a search, the cockpit visibly drops the writer filter and does not send it, so search results never look narrowed by a writer when they are not, and the filter never causes a failure screen (the door's `hybrid_search` refuses unknown filters)
- The public share page and its preview card show no writer, although the public page shares the document header component with the cockpit
- The cockpit keeps working in front of an archive that reports no writers. Production `https://docs.holocrnlib.com` is one until oc-cockpit-home-off ships: it reads the home machine, which sends no writer and refuses unknown filters, and a web release can ship before then. There the Library and document pages open as they do today, with no writer text and no writer filter. They never fail for the missing field, never call those documents `writer not recorded (before the split)`, and never show an unfiltered list as if it were filtered, including at `/library?writer=fulcrum`
- Checked now with the Library pointed at a non-production cloud archive, never production (owner, 2026-12-23: "Cloud archive now, production later"). All of the check's writes go to the preview archive, `holocron-archive-preview` (`env.preview`): the new door code, the keys `laptop`, `fulcrum` and `tablet-reader`, and the documents saved, delivered and edited under them. The keys are issued for the check and revoked after it. The cockpit is the real built one, signed in, with its own sign-in store and its own archive key, separate from production's; it can run on the machine doing the check, so it needs no deployment. Nothing is written to the production archive or the home machine. Building, local tests and landing need no new Cloudflare access; this check waits until agents can deploy to the preview archive
- The rehearsal archive, `holocron-archive-rehearsal`, is left alone: this outcome deploys no code to it and adds, edits or removes no document or key there. oc-move-known-worked empties and reloads it in its own check, and oc-links-open-on-cloud-archive and oc-archive-way-back start from that load
- One document with no recorded writer is inserted directly into the preview archive's database, once, so that a second client can edit it and the pre-split words can be checked there; no door tool can make such a document. The owner's written exception (q-libw-surface-policy-insert, answered 2026-11-15) allowed exactly one such row, but for a local test database and for oc-library-writer. This outcome keeps it for its own local test and extends it to this one row on preview, under the owner's standing instructions sid-002 and sid-005: the row can be deleted again, and it has no share link. `.spec/e2e-policy/archive-door-surface.json` does not change, and every other document in the check comes from the door's own tools
- Rebuilt here from the recorded requirements and settled answers of oc-library-writer (owner, 2026-12-23: "Rebuild it here"): no step on the owner's Mac, and nothing waits for or is copied from branch `outcome/oc-library-writer`. The ten tasks of oc-library-writer stay in that record as history and never run

### Out of Scope

- The writer names, header and filter in the production Library at `https://docs.holocrnlib.com/library`, and the owner's own first look at them there — The production Library reads the home machine, which reports no writer, until oc-cockpit-home-off ships. The owner chose on 2026-12-23 "Cloud archive now, production later", so the production check is recorded there. (moved to oc-cockpit-home-off)
- The writing client shown on the public share page or its preview card — UC-CLIENT-02 says "in the cockpit only". Default is no change to the public page; reversible later.
- A deployed non-production reader or cockpit on its own web address, its archive-mode origin resolver, and the public share pages and circulating links served from the cloud archive — This outcome only points a signed-in cockpit at a non-production cloud archive, the smallest honest form it needs, and the cockpit's archive address is already a setting (`ORIGIN_BASE_URL`). The deployed reader at link-check scale is oc-links-open-on-cloud-archive's question. (moved to oc-links-open-on-cloud-archive)
- A per-tool writer name on a Library row (e.g. which of Claude Code, Codex, OpenCode, Grok or Pi on one machine saved it) — The owner ruled (2026-11-12, answer 11) "One key per machine": one key for each computer (laptop, inference1, inference2), shared by every tool on it; "the Library shows the machine". A tool-level name would need one key per tool, which the owner did not pick. mcp-planner's oc-agent-repoints now names the same client keys `laptop`, `inference1`, `inference2`, so both outcomes use identical words and no per-tool writer name exists to contradict.
- Documents delivered by the real Fulcrum hive, a Fulcrum revision that replaces a document it already delivered (a second research_deliver that supersedes the earlier one), and the door's who-delivered refusal (a key cannot replace a document another client delivered) — The revision path and the who-delivered rule belonged to oc-hive-delivers-once, which the owner removed to .spec/archive.json on 2026-12-09 with the rest of the Fulcrum work; no code for them exists here, and oc-hive-on-inference1 is parked. They return with Fulcrum. Here, Fulcrum's documents are ones saved or delivered through the door under a client key named `fulcrum`, and those are named and filtered.
- A writer on search-result rows, and searching within one writer's documents — The door's `hybrid_search` carries no writer and takes no writer filter, and the same limit was accepted for oc-library-writer (q-libw-001-hybrid-search-clause). The owner kept the scope the same. Opening a search result still shows the writer in the document header.
- A filter for documents whose writer was not recorded — The criterion asks for filtering by a named client. The pre-split words describe a document, not a client; those documents still say so on their row and header.
- Moving the operator's real agents onto the keys `laptop`, `inference1` and `inference2` — That is the agent repoint. This outcome uses keys with such names on a non-production archive only. (moved to oc-agent-repoints)
- Bringing over the oc-library-writer commits from branch `outcome/oc-library-writer` on the owner's Mac — The owner chose "Rebuild it here" on 2026-12-23, with no Mac step. If that branch is ever pushed, it is not merged on top of this work.
- The old record's cleanup work (CLEAN-LIBW-01, CLEAN-LIBW-02, CLEAN-LIBW-03 and CLEAN-LIBW-LOG) — It tidied and logged code that is not here, and no acceptance criterion needs it. The new code is written tidy the first time.

## Tasks

| ID | Title | Agent | Points | Wave |
|---|---|---|---|---|
| LNW-001 | [Name the writer on list_documents rows, filter and list by writer, and guard the agent's own name](TASK-LNW-001.md) | cloudflare-workers-implementer | 5 | A |
| LNW-002 | [Say plainly that an existing client holds the name when a key issue is refused](TASK-LNW-002.md) | cloudflare-workers-implementer | 1 | A |
| LWB-001 | [Name the writer on the Library row and in the document header](TASK-LWB-001.md) | nextjs-implementer | 5 | B |
| LWB-002 | [Filter the Library by writer, and drop that filter for a search](TASK-LWB-002.md) | nextjs-implementer | 5 | C |

## Dependencies

- **LNW-001** depends on: none
- **LNW-002** depends on: none
- **LWB-001** depends on: LNW-001
- **LWB-002** depends on: LNW-001, LWB-001

## Product verification

Independent verification plans journeys after landing. Preserve all owner restrictions in the source plan.

## Task Detail Files

- [TASK-LNW-001.md](TASK-LNW-001.md)
- [TASK-LNW-002.md](TASK-LNW-002.md)
- [TASK-LWB-001.md](TASK-LWB-001.md)
- [TASK-LWB-002.md](TASK-LWB-002.md)
