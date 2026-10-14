# Primary source excerpts

Read-only snapshots taken during adjudication. Source lines are preserved. These are evidence, not repair instructions.


## .spec/prds/archive-fulcrum-split/ROADMAP.md

```text
15: **Sprints:** 17  (1 committed · 16 provisional)
16: **Total Tasks:** 26  (committed sprints only; provisional sprints carry a size band)
17: **Provisional band:** ~546–859 pts across sprints 02–17
18: **Current Sprint:** none in progress. Sprint 01 is next.
19: **PRD version:** 1.0.1 · **Timeline:** the PRD sets no calendar, so each sprint's phase is its sequence position.
20: 
```

```text
55: |---|-----------|--------|------|-------|--------------|--------|--------|----|
56: | 1 | — | [Sprint 01: A named key opens the cloud door and dies alone](#sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone) | With three clients issued by `holo clients issue` on the preview archive, a document saved through the cloud door as `gate-a` is found by the Fulcrum-scoped key, which … | 26 | — | 🔵 Planned | `—` | — |
57: | 2 | — | [Sprint 02: Every tool name an agent knew still answers at the cloud door](#sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door) | With one document saved through the cloud door, a terminal agent that calls each of the 49 pre-split tool names there gets a working result in the pre-split shape, a … | — | Sprint 01 | 🔵 Planned | `—` | — |
58: | 3 | — | [Sprint 03: Fulcrum runs on its own](#sprint-03-fulcrum-runs-on-its-own) | On a survivor-only Postgres with the archive door address dead, one Fulcrum run finished on the local fleet shows in `holo hive deliveries --json` as `"waiting": 1` with … | — | — | 🔵 Planned | `—` | — |
59: | 4 | — | [Sprint 04: Watch the move and know it worked](#sprint-04-watch-the-move-and-know-it-worked) | On the rehearsal archive loaded from a restored production snapshot, the migration runner reports `move: done` only once every content type's source count equals its … | — | Sprint 01, Sprint 02 | 🔵 Planned | `—` | — |
60: | 5 | — | [Sprint 05: Every circulating link opens on the new archive before readers are sent there](#sprint-05-every-circulating-link-opens-on-the-new-archive) | With the 67 circulating share tokens loaded into the new archive by the snapshot rehearsal, the operator runs `holo reader:verify-circulating-tokens` against the staging … | — | Sprint 01, Sprint 04 | 🔵 Planned | `—` | — |
61: | 6 | — | [Sprint 06: Ship Updates Without Readers Noticing, And Hear About Trouble](#sprint-06-ship-updates-and-hear-about-trouble) | Done means the operator can change either product without a reader failing once and is told within five minutes when the pages or the door break, proven by one drill: a … | — | Sprint 01, Sprint 03 | 🔵 Planned | `—` | — |
62: | 7 | — | [Sprint 07: A share link never stops opening through the switch](#sprint-07-a-share-link-never-stops-opening-through-the-switch) | A reader polling the pre-split link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` once a second, from before the operator starts the switch … | — | Sprint 01, Sprint 04, Sprint 05, Sprint 06 | 🔵 Planned | `—` | — |
63: | 8 | — | [Sprint 08: The terminal agent repoints once and works with home machines off](#sprint-08-the-terminal-agent-repoints-once-and-works-with-home-machines-off) | With every home machine switched off, the operator's own terminal agent, after one change of address to `https://mcp.holocrnlib.com/mcp` and of key to its own named key, … | — | Sprint 02, Sprint 07 | 🔵 Planned | `—` | — |
64: | 9 | — | [Sprint 09: The cockpit works with every home machine off, on desktop and on a phone](#sprint-09-the-cockpit-works-with-every-home-machine-off) | With every home machine switched off, the operator's cockpit session at `https://docs.holocrnlib.com` — sign in from signed out, search `prove that unsharing takes … | — | Sprint 01, Sprint 07 | 🔵 Planned | `—` | — |
65: | 10 | — | [Sprint 10: The Library names the client that wrote each document](#sprint-10-the-library-names-the-client-that-wrote-each-document) | On the rehearsal cockpit, whose archive holds the fixture's pre-split documents plus 1 document saved through the agent door as `claude-code` and 2 delivered under the … | — | Sprint 01, Sprint 02, Sprint 05, Sprint 07, Sprint 09 | 🔵 Planned | `—` | — |
66: | 11 | — | [Sprint 11: Fulcrum delivers finished research exactly once](#sprint-11-fulcrum-delivers-finished-research-exactly-once) | A Fulcrum run with 3 sources and 2 figures that finished while the archive was unreachable — `holo hive deliveries --json` showing `"waiting": 1` — appears at … | — | Sprint 01, Sprint 02, Sprint 03, Sprint 10 | 🔵 Planned | `—` | — |
67: | 12 | — | [Sprint 12: The cockpit says when the hive was last heard from](#sprint-12-the-cockpit-says-when-the-hive-was-last-heard-from) | With a hive that checked in once reporting 0 waiting deliveries and then finished 2 runs while it could not reach the archive, an operator reads `Fulcrum · disconnected … | — | Sprint 01, Sprint 02, Sprint 03, Sprint 07, Sprint 09 | 🔵 Planned | `—` | — |
68: | 13 | — | [Sprint 13: A research request left at the archive is collected by the hive](#sprint-13-a-research-request-left-at-the-archive-is-collected-by-the-hive) | With the hive stopped, an operator who asks for deep research on one named topic in `/chats` reads within 10 seconds a research card saying `waiting for Fulcrum · last … | — | Sprint 02, Sprint 11, Sprint 12 | 🔵 Planned | `—` | — |
69: | 14 | — | [Sprint 14: Mobile Sync Is Retired](#sprint-14-mobile-sync-retired) | With the sync service stopped and recorded on the cutover checklist, replaying `HOLO_KEY_RN` at mcp.holocrnlib.com is refused `KEY_UNKNOWN` naming the mobile key and its … | — | Sprint 07, Sprint 08, Sprint 11 | 🔵 Planned | `—` | — |
70: | 15 | — | [Sprint 15: Dead workloads retired, not ported](#sprint-15-dead-workloads-retired-not-ported) | On the device, whose job registry held 16 scheduled jobs and seven mission templates before the split, `holo hive status --json` shows the last 24 hours of job runs as … | — | Sprint 02, Sprint 03, Sprint 07 | 🔵 Planned | `—` | — |
71: | 16 | — | [Sprint 16: Check a run's progress and cancel it](#sprint-16-check-a-runs-progress-and-cancel-it) | With two research requests left from `/chats` — one still queued, one being run by a hive at capacity — pressing Cancel on each card turns the queued card to `cancelled` … | — | Sprint 13 | 🔵 Planned | `—` | — |
72: | 17 | — | [Sprint 17: The old system is switched off on purpose](#sprint-17-the-old-system-is-switched-off-on-purpose) | After the keep-until date printed at the finish line has passed, the operator runs the migration runner's finish command and finds `https://origin-docs.holocrnlib.com` … | — | Sprint 03, Sprint 07, Sprint 14, Sprint 15 | 🔵 Planned | `—` | — |
```

```text
540: ### Sprint 07: A share link never stops opening through the switch
541: <a id="sprint-07-a-share-link-never-stops-opening-through-the-switch"></a>
542: 
543: **Sequence:** 7
544: **Timeline:** Phase 7
545: **Status:** 🔵 Planned
546: **Fidelity:** provisional
547: **Proposed by:** `nextjs-planner` · `cloudflare-workers-planner` · `mastra-planner` · `mcp-planner` · `trpc-planner` · `frontend-designer` · `shadcn-ai-elements-planner`
548: **Milestone:** —
549: **Branch:** `—`
550: **PR:** —
551: 
552: #### Human Testing Gate
553: 
554: **Gate:** A reader polling the pre-split link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` once a second, from before the operator starts the switch until after every home machine is switched off, gets `200` and the heading `The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory` on every sample.
555: **Entrypoint:** Public reader `https://docs.holocrnlib.com/d/<token>` (PRD surface 1), sampled with the existing `packages/web/scripts/poll-circulating-token.sh`, while the operator runs the switch with the migration runner (PRD surface 4). The write refusals are read at the agent door (surface 3) and on the cockpit's share control (surface 2); the preview card is read in iMessage.
556: **Before:** Observed 2026-10-13. Production `holocron-web` has no `ARCHIVE` binding and fetches every `/d/<token>` from `https://origin-docs.holocrnlib.com`, so with the device off the same poll turns `502` once the 60-second edge entry expires. No switch exists: the runner has no cutover command and nothing prints which side is the truth for sharing. The device's write fence answers `MIGRATION_READ_ONLY`, not the plain moving message; the cloud door has no pause; and the cockpit turns any refused share into `The device sent a response we could not read`.
557: **Demonstrates:** UC-MIGR-03, UC-ARCH-01
558: 
559: **Sizing (provisional):** ~21 items · ~80–125 pts — Five bodies of work that the proposals sized apart: the cockpit origin swap (trpc's committed tasks for it total 11 points), the write pause at three doors, the runner's switch and production load, the journal and way back (cloudflare sized that alone at 21–34), and the reader-side evidence. A band this wide is a sizing verdict; see regroup_objections.
560: 
561: > Test steps and the task table are authored when this sprint becomes next
562: > (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
563: > [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).
564: 
565: #### Open Prerequisites
566: 
567: - Restored-snapshot rollback rehearsal must be green before the flip (real-service gate); it is an item of this sprint.
568: - iMessage preview: the pre-migration card must be captured before the flip or UC-ARCH-01 AC-2 can never be proven (real-service gate); it is a step of this sprint.
569: - Scheduler identification must be closed (Sprint 04) and the source frozen before the export; the runner refuses to export against a live scheduler.
570: - Blob discovery closed (Sprint 04) and Sprint 05's dated all-green link check in hand.
571: - The creation writer must already be stamped at the cloud door (Sprint 01) before the first post-switch save, or a new document would read as written before the split.
572: - A health watch on the public page should be live before the flip; that work is folded into Sprint 06, which follows this sprint. See regroup_objections.
573: - The old-origin write-block is a production device deploy; it ships from the release tree, not the host clone, with a host probe before and after.
574: 
575: #### Dependencies
576: 
577: - Blocks: Sprint 08, Sprint 09, Sprint 10, Sprint 12, Sprint 14, Sprint 15, Sprint 17
578: - Dependent on: Sprint 01, Sprint 04, Sprint 05, Sprint 06
```

```text
632: #### Human Testing Gate
633: 
634: **Gate:** With every home machine switched off, the operator's own terminal agent, after one change of address to `https://mcp.holocrnlib.com/mcp` and of key to its own named key, saves a note, finds it with a query that shares no word with it, reads it and shares it, and the returned `https://docs.holocrnlib.com/d/<token>` link opens to that note.
635: **Entrypoint:** Agent door `https://mcp.holocrnlib.com/mcp`, called by the operator's own terminal agent with its named key, and the public reader `/d/<token>` for the returned link
636: **Before:** A bearer-only request to `https://mcp.holocrnlib.com/mcp` answers HTTP 302 to the Cloudflare Access login, because that hostname is the tunnel to the device. The operator's agent is configured for `http://127.0.0.1:44113/mcp`, the local Access proxy to the device door, under one shared key. With the device off nothing answers, and a save depends on the two Mac minis for its embeddings.
637: **Demonstrates:** UC-ARCH-03
638: 
639: **Sizing (provisional):** ~10 items · ~16–29 pts — Ten small items, most of them operator actions and proofs over tools built in Sprint 01 and Sprint 02. The write tools and `search_vector`, which the hosting lens sketched here, are built earlier, so this band does not count them.
640: 
641: > Test steps and the task table are authored when this sprint becomes next
642: > (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
643: > [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).
644: 
645: #### Open Prerequisites
646: 
647: - Real-service gate: the embedding provider on the production index, inside the 5-minute readiness bound.
648: - Schedule: run on the switch day, directly after Sprint 07. Until this sprint's hostname step, the operator's agents read stale device data and their saves are refused at the old door.
649: - The four harness configs live outside the repository; the operator makes the one change of address and key himself.
650: 
651: #### Dependencies
652: 
653: - Blocks: Sprint 14
654: - Dependent on: Sprint 02, Sprint 07
```

```text
953: #### Human Testing Gate
954: 
955: **Gate:** With the hive stopped, an operator who asks for deep research on one named topic in `/chats` reads within 10 seconds a research card saying `waiting for Fulcrum · last heard from <time>`, and after `holo hive start` that same card is replaced by the delivered document's Library row, the run having finished on the local fleet.
956: **Entrypoint:** web cockpit `/chats` (PRD product surface 2); the same request is left by a real MCP client through `deep_research` at the agent door (surface 3), and the hive is started with `holo hive start` (surface 4)
957: **Before:** Typing in `/chats` does nothing: `sendMessage`, `stopStream`, `runSlashCommand` and `cancelResearchRun` are empty `TODO(data-wiring)` Server Actions (`packages/web/app/(app)/chats/actions.ts`), `getConversation` returns no messages, there is no `chat` or `research` router, and `ResearchCardStatus` is `dispatched | stalled | cancelled | finished` with no waiting state. At the device door `deep_research` starts a workflow inside the origin process (`executor.ts` → `kickoffResearch`) and returns no `hiveLastSeen`; no claim tool and no hive claim loop exist.
958: **Demonstrates:** UC-RSCH-01
959: 
960: **Sizing (provisional):** ~22 items · ~68–110 pts — Twenty-two items across six implementers. Three things that do not exist today meet here: the hive's claim-and-run loop with Mastra workflows, the first Mastra code in the Worker, and the first chat backend the cockpit has had. The nextjs lens notes comparable chat sketches promoted at about four times their band.
961: 
962: > Test steps and the task table are authored when this sprint becomes next
963: > (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
964: > [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).
965: 
966: #### Open Prerequisites
967: 
968: - real-service gate: Anthropic provider — T-RSCH-001 needs a real `deep_research` dispatch from Chats; a recorded reply does not pass
969: - real-service gate: fleet — T-RSCH-004 needs the collected request to finish on the real fleet
970: - deployed size limits — the Mastra bundle must fit the 10 MB Worker cap, or the `holocron-mastra` Worker split is taken
971: - owner ruling before promotion: web-client sprints 15 to 20 plan the chat loop inside the BFF with the AI SDK; this PRD puts the chat agent in the archive Worker. One plan must own `chat` send.
972: 
973: #### Dependencies
974: 
975: - Blocks: Sprint 16
976: - Dependent on: Sprint 02, Sprint 11, Sprint 12
```

```text
1021: #### Human Testing Gate
1022: 
1023: **Gate:** With the sync service stopped and recorded on the cutover checklist, replaying `HOLO_KEY_RN` at mcp.holocrnlib.com is refused `KEY_UNKNOWN` naming the mobile key and its deprecation date, while a search, a share, an agent-door save and a Fulcrum delivery with a terminal-agent key all succeed with zero-cache and the zero_pub path switched off.
1024: **Entrypoint:** Agent door `mcp.holocrnlib.com/mcp` called with the retired mobile key and with a terminal-agent key (PRD surface 3), and the operator CLI cutover checklist (surface 4).
1025: **Before:** zero-cache and the sync service run on the device, and `HOLO_KEY_RN` resolves to scope `rn` in `scoped-key.ts` and opens `/api/*` and `/blobs/*`. At the cloud door the same key gets the generic unknown-key refusal, with no name and no date. Nothing records a sync shutdown.
1026: **Demonstrates:** UC-RETR-03
1027: 
1028: **Sizing (provisional):** ~3 items · ~8–13 pts — one named refusal plus one service removal and one independence run; the three lenses agree on the same three items, and no new storage is needed
1029: 
1030: > Test steps and the task table are authored when this sprint becomes next
1031: > (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
1032: > [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).
1033: 
1034: #### Open Prerequisites
1035: 
1036: - Real-service gates: the independence run needs a real Fulcrum delivery, so the fleet and R2/D1 gates from Sprint 11 stay open until they pass.
1037: 
1038: #### Dependencies
1039: 
1040: - Blocks: Sprint 17
1041: - Dependent on: Sprint 07, Sprint 08, Sprint 11
```

```text
1127: #### Human Testing Gate
1128: 
1129: **Gate:** With two research requests left from `/chats` — one still queued, one being run by a hive at capacity — pressing Cancel on each card turns the queued card to `cancelled` at once and holds the running card at `cancel requested` until the hive acknowledges stopping, after which it reads `cancelled` and `holo hive status --json` shows no active claim.
1130: **Entrypoint:** web cockpit `/chats` research cards (PRD product surface 2); the same requests are read through `deep_research_result` at the agent door (surface 3) and the hive's own view through `holo hive status --json` (surface 4)
1131: **Before:** The card's Cancel calls `cancelResearchRun`, an empty Server Action (`packages/web/app/(app)/chats/actions.ts`); there is no `research.cancel` procedure; `ResearchCardStatus` has no `cancel_requested` and no failed-with-reason state. On the device `deep_research_control` cancels an in-process session (`cancelDeepResearch` in `research/kickoff.ts`) with no hive acknowledgement step and no `already delivered` answer.
1132: **Demonstrates:** UC-RSCH-02
1133: 
1134: **Sizing (provisional):** ~15 items · ~34–55 pts — Fifteen items on rows, a card and a check-in loop that Sprint 12 and Sprint 13 already built; the costly part is the at-capacity drill on the real fleet.
1135: 
1136: > Test steps and the task table are authored when this sprint becomes next
1137: > (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
1138: > [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).
1139: 
1140: #### Open Prerequisites
1141: 
1142: - real-service gate: fleet — the proof is a real standalone Fulcrum at full capacity, then the same cancel with the test archive endpoint down
1143: 
1144: #### Dependencies
1145: 
1146: - Blocks: None
1147: - Dependent on: Sprint 13
```


## .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md

```text
1: ---
2: stability: CONSTITUTION
3: last_validated: 2026-10-12
4: prd_version: 1.0.1
5: ---
6: 
7: # Planning defaults (v1.0.1)
8: 
9: This file is the only definition of the timings, identities, and state names below.
10: Other sections name these rules; they do not restate a second number or a second
11: state. Runtime acceptance of this PRD is still pending. These sentences are
12: documentation corrections. They do not claim that a live service already behaves
13: this way.
14: 
15: Cloudflare hosting, local-only research, unchanged public URLs, and CLI-first
16: client management stay as decided.
17: 
18: ## Hive control timing
19: 
20: - Active control/check-in interval: **5 seconds**.
21: - Idle heartbeat: **30 seconds**.
22: - Claim lease: **60 seconds**.
23: - Disconnected status after **120 seconds** without an archive receipt.
24: 
25: An active hive sends a client-initiated check-in on the active interval even when
26: it is at capacity. An idle hive sends the idle heartbeat. The archive persists
27: the receipt time of each accepted check-in. Cockpit counts always represent the
28: last report. Current disconnected counts come from the local CLI.
29: 
30: ## Local first-contact commands
31: 
32: On the operator machine the commands are `holo hive start`, `holo hive stop`,
33: `holo hive status --json`, and `holo hive deliveries --json`.
34: 
35: ## Embedding readiness
36: 
37: - Semantic-search readiness: **5 minutes** with healthy dependencies.
38: - Retryable embedding failures remain pending, with backoff capped at **120 seconds**.
39: - Permanent rejection remains visibly failed.
40: - Orphan figure staging stays invisible throughout. Cleanup of orphan figure
41:   objects completes within **24 hours**.
42: 
43: ## Five-minute receipt bound
44: 
45: The health watch probes every **minute** and alerts after **two consecutive
46: failures**. That includes wrong-content responses and MCP-only failures. The
47: operator receipt bound stays **five minutes**. The five-minute figure is the
48: receipt bound, not the probe cadence.
49: 
50: ## Delivery and cancellation
51: 
52: Requested deliveries carry `requestId` and claim generation. Autonomous
53: deliveries carry a stable local run identity. The archive authenticates the
54: claimant. It rejects a stale generation. Document visibility, delivery
55: confirmation, and the request's terminal transition commit together. Same-ID
56: retries stay valid. A changed payload is rejected before committed figure bytes
57: are overwritten.
58: 
59: Queued cancellation becomes terminal immediately. Running cancellation remains
60: `cancel_requested` until the hive acknowledges stopping.
61: 
62: A check-in carries activity, capacity, waiting and failed delivery counts, and
63: active claims. Its response renews valid leases and returns pending controls,
64: including existing cancellation and steering actions from `deep_research_control`.
65: 
66: ## Embedding identity
67: 
68: Durable embedding intent commits with content. A D1-backed retry worker owns
69: completion. `waitUntil` only accelerates that worker. Work is identified by
70: document revision and embedding-space revision, so a stale job cannot replace
71: current vectors. Provider fallback rebuilds the complete corpus into a new index
72: before promotion. `search_vector` keeps its name and requires a matching
73: `embeddingSpaceId`. Absent or foreign provenance receives a named refusal,
74: `EMBEDDING_SPACE_MISMATCH`. That refusal is an exception to address/key-only
75: migration: a caller that changes only the door address and key, and still sends
76: a raw vector with no space id, is refused by that name.
77: 
78: ## Lossless rollback
79: 
80: Lossless return to the old system remains supported throughout the **30-day
81: rollback window**. The archive journals every acknowledged post-cutover content,
82: asset, share, client-key, request, delivery, and chat-state mutation. Fallback
83: schema and adapters are prepared before cutover. Rollback pauses writes at every door, reconciles the journal and file bytes, verifies current withdrawals, revocations, and terminal states, then changes serving authority. The current serving side stays until reconciliation succeeds. Local research completed during the window is preserved.
84: 
85: ## Fulcrum survivor
86: 
87: The retained local evidence graph is sources, claims, passages, citations,
88: research artifacts and files, ledger, queue, and outbox. Reusable ingestion is
89: separate from retired migration ETL. Finished research commits locally with its
90: outbox entry. Delivery adds the archive identity afterward. Final database
91: shrink is allowed only after that exact survivor configuration completes real
92: offline research and restart/recovery verification.
93: 
94: ## Authority
95: 
96: The operator CLI manages client rows through Cloudflare account authorization
97: and D1. Ordinary archive clients have no management authority. Admission is
98: default-deny for method, path, and tool. Browser-session checks run before
99: private requests. Browser-session refusal offers sign-in. Archive credential or
100: binding refusal shows archive failure. Revocation applies on the next request.
101: 
102: Creation writer is assigned once from authenticated context. Updates, sharing,
103: withdrawal, and edits to pre-split rows preserve it. Caller-supplied creation
104: identity is ignored.
105: 
106: ## Proof that does not close acceptance
107: 
108: Candidate-bound real provider and fleet acceptance is required before the
109: matching criteria close. Semantic retrieval must succeed for a query with zero
110: lexical matches. Exact indexed passage identities must match. A wrong-ID index
111: fails even when counts match. Chat preview is observed in a real chat app.
112: Desktop first contact starts signed out. The local commands above are the
113: first-contact steps. Partial R2 upload and failed D1 commit are real drills on
114: disposable storage, with continuous visibility checks and exactly one complete
115: result after retry.
116: 
117: Canned core-provider acceptance and skip-based completion do not close those
118: checks. A skipped fleet lane leaves acceptance pending.
119: 
120: The preview human gate is **iMessage**, using a fresh conversation and
121: pre-migration and post-migration card evidence. Archive-chat verification keeps
122: the **Anthropic** provider.
123: 
124: Mobile is **deprecated**. The in-app retirement-message expectation is removed.
125: Sync-service shutdown and named retired-key refusal remain. No app update is
126: required.
127: 
128: ## Still open before implementation or cutover
129: 
130: These remain prerequisites. This revision does not close them:
131: 
132: - blob discovery (where the live file bytes actually are)
133: - scheduler identification (which process still fires retired jobs)
134: - deployed size limits (real Worker bundle and D1 row-size behavior)
135: - all real-service gates (R2, D1, fleet, provider, iMessage, and the restored-snapshot rollback rehearsal)
136: 
137: No independent review of this v1.0.1 text is claimed by the author of the
138: revision. The published v1.0.0 review and its evidence stay unchanged.
```


## .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md

```text
14: ## Tool contracts (terminal agents, web BFF, Fulcrum)
15: 
16: | Tool | Contract | Change from today |
17: |------|----------|-------------------|
18: | `hybrid_search` (+aliases `search`, `search_knowledge_base`), `search_fts`, `get_document`, `list_documents`, `store_document`, `update_document`, `share_document`, `unshare_document` | Identical names, input schemas, output schemas. `share_document` keeps returning `{PUBLIC_DOCS_ORIGIN}/d/<token>` — the shape is frozen in the tool description. `store_document` keeps `documentId, title, embeddingStatus`. Responses gain **additive** fields only (`writer`, request status). | Execution moves to D1/R2 + remote embeddings. |
19: | `deep_research`, `quick_research` | Same names/shapes. Inserts a `research_requests` row; returns `sessionId` immediately plus `status` (accepted/queued) and `hiveLastSeen` when the hive is not connected. | Was: starts an in-process workflow. |
20: | `deep_research_result` | Same name/shape. Statuses: queued (with hiveLastSeen) / claimed (hive-reported progress) / cancel_requested (readable until the hive acknowledges stopping) / delivered (names documentId) / cancelled / failed (hive's reason). | Was: snapshot of an in-process session. |
21: | `deep_research_control` | Queued cancellation becomes `cancelled` immediately. Running cancellation becomes `cancel_requested` until the hive acknowledges stopping. If already delivered, answers "already delivered: <documentId>" instead of pretending. Existing steering actions on this tool stay, and a check-in response returns them as pending controls. | Same tool; completion rule is new. |
22: | `research_requests_claim` | NEW (Fulcrum, `research:operate`): claims up to N queued requests. Each claim carries `requestId` and a new claim generation under the claim lease in [Planning defaults](./00-planning-defaults.md). Expiry returns the request to queued and burns that generation. The claimant is the authenticated Fulcrum client. A stale generation is rejected. | New. |
23: | `hive_check_in` | NEW (Fulcrum): client-initiated. Body carries activity, capacity, waiting and failed delivery counts, and active claims. Sent on the active check-in interval while work is in flight, including when the hive is at capacity, and on the idle heartbeat otherwise. The archive persists the receipt time, renews valid leases, and returns pending controls (cancellation and existing steering). | New. |
24: | `research_requests_report` | NEW (Fulcrum): `{requestId, claimGeneration, status, progress, note}`. A stale generation is rejected and does not move the request. A stopped acknowledgement is the only write that moves `cancel_requested` to `cancelled`. While the archive is unreachable the hive keeps `cancel_requested` locally and reports that pending cancellation honestly. | New. |
25: | `research_deliver` | NEW (Fulcrum; the only way Fulcrum creates documents). Requested: `{deliveryId, requestId, claimGeneration, document, sources[], figures[]}`. Autonomous: `{deliveryId, localRunId, document, sources[], figures[]}`. The claimant is authenticated. Figures stage in R2 invisibly. One D1 batch then commits document visibility, the delivery confirmation, and the request's terminal transition together. Success: `{deliveryId, documentId, status: 'delivered', deliveredAt}`. A changed payload on the same `deliveryId` is rejected before those committed bytes are overwritten. | New. |
```

```text
54: ## Fulcrum delivery contract — refusal codes
55: 
56: `KEY_REVOKED` (names the date) · `KEY_SCOPE_MISSING` (names the missing scope) ·
57: `PAYLOAD_TOO_LARGE` (names the limits) · `INVALID_FIGURE` (names the filename) ·
58: `DELIVERY_ID_CONFLICT` (same id, different payload; committed figure bytes stay) ·
59: `STALE_CLAIM_GENERATION` (report or delivery names a generation the archive has already retired) ·
60: `ARCHIVE_READ_ONLY` (cutover or rollback pause) · `SCHEMA_REJECTED` (names the field).
61: Idempotency: retry with the same `deliveryId` and the same payload digest returns the stored
62: original confirmation. A later generation of the same request uses a new `deliveryId` and is
63: refused with "already delivered" once the request is terminal. Two generations racing produce
64: at most one visible document and one terminal request state.
65: 
66: ## Breaking changes — every retired tool answers, none disappears silently
67: 
68: Retired with `TOOL_RETIRED` (stated message, never a bare unknown-tool error): subscriptions tools
69: (+ `subscribe`/`unsubscribe` aliases), toolbelt tools (+ `create_plan`), shop tools (+ `shop_search`),
70: whats-new tools (+ `whats_new` alias), assimilation tools (+ `assimilate` alias), improvements and
71: recommendations tools (owner-accepted). `search_research` / `get_research_session` retire pointing
72: at `hybrid_search` (finished reports migrate as ordinary documents; the trail stays local).
73: `search_vector` keeps its name. Input gains required `embeddingSpaceId` beside `embedding` and
74: `limit`. A matching space is queried. Absent or foreign provenance, including a same-length vector
75: from another model, is `EMBEDDING_SPACE_MISMATCH`. A wrong dimension is
76: `EMBEDDING_DIMENSION_MISMATCH`. This is the documented exception to address/key-only migration.
77: `store_document`/`update_document` during a write pause: `ARCHIVE_READ_ONLY`. `HOLO_KEY_RN` and
78: device `/api/*` + Zero sync retire with mobile deprecation;
79: the stdio MCP transport and the `origin-docs` tunnel retire with the device origin.
```


## packages/platform/src/tools/schemas/research.ts

```text
1: import { z } from 'zod';
2: import { EvidenceGateInputSchema } from '../../research/evidence-gate.ts';
3: 
4: /**
5:  * Shared evidence-research mission output (pipes-1).
6:  * Registered in the mission registry as mission.research.output@1 — this
7:  * export keeps the tool/schema surface aligned with the template contract.
8:  */
9: export const evidenceResearchMissionOutputSchema = z
10:   .object({
11:     goal: z.string().min(1),
12:     assayInstanceId: z.string().min(1),
13:     challengeInstanceId: z.string().min(1),
14:     admitted: z.boolean(),
15:     direction: z.enum(['supporting', 'refuting', 'mixed', 'none']),
16:     coveredComponents: z.array(z.string()),
17:     missingComponents: z.array(z.string()),
18:     reason: z.string(),
19:     componentsCovered: z.number().int().nonnegative(),
20:     independentSourceCount: z.number().int().nonnegative(),
21:     admittedEvidenceIds: z.array(z.string()),
22:     rejectedEvidenceIds: z.array(z.string()),
23:     executorRef: z.literal('evidence-gate'),
24:     topic: z.string().optional(),
25:     instantiation: z
26:       .enum(['research', 'deepResearch', 'subscriptions-research', 'fulcrum'])
27:       .optional(),
28:   })
29:   .passthrough();
30: 
31: /**
32:  * Retrieve stage output (REDHAT-FIX-1 / CAP-EMB-01).
33:  * `retrievalMethod: "rrf"` marks hybrid-search provenance; `"seed"` marks
34:  * explicit CLI `--claims` / researchEvidence injection.
35:  */
36: export const missionResearchRetrieveOutputSchema = z
37:   .object({
38:     goal: z.string().min(1),
39:     evidence: EvidenceGateInputSchema,
40:     /** CAP-EMB-01 hybrid search marker (`rrf`) or explicit seed path (`seed`). */
41:     retrievalMethod: z.enum(['rrf', 'seed']).optional(),
42:     /** Alias of retrievalMethod when searchMethod is preferred by callers. */
43:     searchMethod: z.enum(['rrf']).optional(),
44:   })
45:   .strict();
46: 
47: export const getResearchSessionInputSchema = z.object({
48:   sessionId: z.string().min(1),
49: });
50: 
51: /** Bare ZodObject — gateway drops top-level .nullable(); missing session → empty object. */
52: export const getResearchSessionOutputSchema = z.object({
53:   _id: z.string().optional(),
54:   sessionId: z.string().optional(),
55:   topic: z.string().optional(),
56:   status: z.string().optional(),
57:   iterations: z.array(z.unknown()).optional(),
58: });
59: 
60: export const searchResearchInputSchema = z.object({
61:   query: z.string().min(1),
62:   limit: z.number().int().positive().optional(),
63: });
64: 
65: export const searchResearchOutputSchema = z.object({
66:   sessions: z.array(
67:     z.object({
68:       sessionId: z.string(),
69:       topic: z.string(),
70:       relevanceScore: z.number(),
71:       status: z.string(),
72:       createdAt: z.number(),
73:     })
74:   ),
75:   totalResults: z.number().int(),
76: });
77: 
78: const researchKickoffModeSchema = z.enum(['auto', 'depth', 'breadth']);
79: const researchResultModeSchema = z.enum(['quick', 'depth', 'breadth']);
80: 
81: /** Shared kickoff response shape (deep + quick). Top-level MUST be bare ZodObject. */
82: export const researchKickoffOutputSchema = z.object({
83:   sessionId: z.string().uuid(),
84:   status: z.string().min(1),
85:   mode: researchResultModeSchema,
86:   existing: z.boolean().optional(),
87:   pollAfterMs: z.number().int().nonnegative(),
88:   estimatedMs: z.number().int().nonnegative(),
89: });
90: 
91: export const deepResearchInputSchema = z.object({
92:   topic: z.string().min(1),
93:   mode: researchKickoffModeSchema.optional(),
94:   maxRounds: z.number().int().positive().optional(),
95:   focus: z.array(z.string().min(1)).optional(),
96:   onBudgetExhausted: z.enum(['partial', 'ask']).optional(),
97:   conversationId: z.string().uuid().optional(),
98: });
99: 
100: export const deepResearchOutputSchema = researchKickoffOutputSchema;
101: 
102: export const quickResearchInputSchema = z.object({
103:   topic: z.string().min(1),
104:   focus: z.array(z.string().min(1)).optional(),
105:   conversationId: z.string().uuid().optional(),
106: });
107: 
108: export const quickResearchOutputSchema = researchKickoffOutputSchema;
109: 
110: const researchProgressSchema = z.object({
111:   round: z.number().int().nonnegative(),
112:   maxRounds: z.number().int().nonnegative(),
113:   subQuestionsTotal: z.number().int().nonnegative(),
114:   subQuestionsClosed: z.number().int().nonnegative(),
115:   findingsVerified: z.number().int().nonnegative(),
116:   elapsedMs: z.number().int().nonnegative(),
117: });
118: 
119: const researchLastIterationSchema = z.object({
120:   n: z.number().int().nonnegative(),
121:   summary: z.string(),
122:   feedback: z.string(),
123:   refinedQueries: z.array(z.string()),
124:   sources: z.array(z.record(z.string(), z.unknown())),
125: });
126: 
127: const researchGateSchema = z.object({
128:   admitted: z.boolean(),
129:   missingComponents: z.array(z.string()),
130:   independentSourceCount: z.number().int().nonnegative(),
131:   reasonCode: z.string(),
132: });
133: 
134: export const deepResearchResultInputSchema = z.object({
135:   sessionId: z.string().uuid(),
136:   waitMs: z.number().int().min(0).max(60_000).optional(),
137:   includeFindings: z.boolean().optional(),
138: });
139: 
140: export const deepResearchResultOutputSchema = z.object({
141:   sessionId: z.string().uuid(),
142:   status: z.string().min(1),
143:   phase: z.string().optional(),
144:   terminal: z.boolean(),
145:   mode: researchResultModeSchema,
146:   progress: researchProgressSchema,
147:   summary: z.string().optional(),
148:   findings: z.unknown().optional(),
149:   gaps: z.unknown().optional(),
150:   documentId: z.string().uuid().optional(),
151:   coverageScore: z.number().optional(),
152:   partial: z.boolean().optional(),
153:   stopReason: z.string().optional(),
154:   elapsedMs: z.number().int().nonnegative(),
155:   nextPollAfterMs: z.number().int().nonnegative(),
156:   lastIteration: researchLastIterationSchema.optional(),
157:   gate: researchGateSchema.optional(),
158: });
159: 
160: export const deepResearchControlInputSchema = z.object({
161:   sessionId: z.string().uuid(),
162:   action: z.enum(['cancel', 'steer']),
163:   note: z.string().optional(),
164:   addSubQuestions: z.array(z.string().min(1)).optional(),
165:   dropSubQuestions: z.array(z.string().min(1)).optional(),
166:   stop: z.boolean().optional(),
167:   extendBudget: z.boolean().optional(),
168:   controlRequestKey: z.string().min(1).optional(),
169: });
170: 
171: export const deepResearchControlOutputSchema = z.object({
172:   sessionId: z.string().uuid(),
173:   action: z.enum(['cancel', 'steer']),
174:   accepted: z.boolean(),
175:   status: z.string().min(1),
176:   controlRequestKey: z.string().min(1),
177:   replay: z.boolean(),
178:   appliesAtRound: z.number().int().nonnegative().optional(),
179: });
```


## packages/platform/src/research/kickoff.ts

```text
1: /**
2:  * Async research kickoff — inserts a research_sessions row and starts
3:  * the Mastra research-depth / research-breadth workflow without awaiting
4:  * the full run (<2s return contract).
5:  *
6:  * MCP tools and kickoffDeepResearch share startAsync. There is no seed
7:  * worker and no placeholder iteration URL.
8:  */
9: import { createHash, randomUUID } from 'node:crypto';
10: import type { Mastra } from '@mastra/core/mastra';
11: import { createSql, type Sql, toSqlJsonValue } from '../db/client.ts';
12: import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
13: import { getResearchMastra } from './research-mastra.ts';
14: import {
15:   type ResearchSessionStatus,
16:   startResearchSession,
17:   updateResearchSessionStatus,
18: } from './session-writer.ts';
19: import type { ResearchMode } from './workflow/schemas.ts';
20: import { MODE_DEFAULTS } from './workflow/schemas.ts';
21: 
22: export type ResearchKickoffMode = 'quick' | 'depth' | 'breadth';
23: 
24: export type KickoffResearchInput = {
25:   topic: string;
26:   mode?: 'auto' | 'depth' | 'breadth' | 'quick';
27:   maxRounds?: number;
28:   focus?: string[];
29:   onBudgetExhausted?: 'partial' | 'ask';
30:   conversationId?: string;
31:   /** Force quick mode (quick_research tool). */
32:   forceQuick?: boolean;
33:   databaseUrl?: string;
34:   sql?: Sql;
35: };
36: 
37: export type KickoffResearchResult = {
38:   sessionId: string;
39:   status: ResearchSessionStatus;
40:   mode: ResearchKickoffMode;
41:   existing?: boolean;
42:   pollAfterMs: number;
43:   estimatedMs: number;
44: };
45: 
46: type SqlOpts = { databaseUrl?: string; sql?: Sql };
47: 
48: function resolveSql(opts: SqlOpts, context: string): { sql: Sql; ownsSql: boolean } {
49:   if (opts.sql) return { sql: opts.sql, ownsSql: false };
50:   return {
51:     sql: createSql(
52:       resolveHolocronNonprodDatabaseUrl({
53:         databaseUrl: opts.databaseUrl,
54:         context,
55:       })
56:     ),
57:     ownsSql: true,
58:   };
59: }
60: 
61: function resolveMode(input: KickoffResearchInput): ResearchKickoffMode {
62:   if (input.forceQuick) return 'quick';
63:   if (input.mode === 'depth' || input.mode === 'breadth' || input.mode === 'quick') {
64:     return input.mode;
65:   }
66:   // auto: short focused topics → quick; otherwise depth
67:   const topic = input.topic.trim();
68:   if (topic.length < 40 && (!input.focus || input.focus.length === 0)) return 'quick';
69:   return 'depth';
70: }
71: 
72: function defaultMaxRounds(mode: ResearchKickoffMode, override?: number): number {
73:   if (typeof override === 'number' && override > 0) return Math.min(override, 20);
74:   if (mode === 'quick') return 1;
75:   if (mode === 'breadth') return 5;
76:   return 3;
77: }
78: 
79: function estimatedMsFor(mode: ResearchKickoffMode, maxRounds: number): number {
80:   if (mode === 'quick') return 180_000;
81:   if (mode === 'breadth') return maxRounds * 45_000;
82:   return maxRounds * 40_000;
83: }
84: 
85: function pollAfterMsFor(mode: ResearchKickoffMode): number {
86:   return mode === 'quick' ? 500 : 1_500;
87: }
88: 
89: function idempotencyKeyFor(
90:   topic: string,
91:   mode: ResearchKickoffMode,
92:   conversationId?: string
93: ): string {
94:   const digest = createHash('sha256')
95:     .update(`research-kickoff|${mode}|${topic.trim().toLowerCase()}|${conversationId ?? ''}`)
96:     .digest('hex')
97:     .slice(0, 32);
98:   return `rk-${mode}-${digest}`;
99: }
100: 
101: async function startMastraResearchRun(opts: {
102:   sessionId: string;
103:   query: string;
104:   mode: ResearchKickoffMode;
105:   maxRounds: number;
106:   wallBudgetMs?: number;
107:   tokenBudget?: number;
108:   toolcallBudget?: number;
109:   mastra: Mastra;
110: }): Promise<string> {
111:   const defaults = MODE_DEFAULTS[opts.mode];
112:   const workflowName = opts.mode === 'breadth' ? 'researchBreadth' : 'researchDepth';
113:   const workflow = opts.mastra.getWorkflow(workflowName);
114:   const run = await workflow.createRun();
115:   const runId = run.runId;
116: 
117:   void run
118:     .startAsync({
119:       inputData: {
120:         sessionId: opts.sessionId,
121:         query: opts.query,
122:         mode: opts.mode,
123:         maxRounds: opts.maxRounds,
124:         wallBudgetMs: opts.wallBudgetMs ?? defaults.wallBudgetMs,
125:         tokenBudget: opts.tokenBudget ?? defaults.tokenBudget,
126:         toolcallBudget: opts.toolcallBudget ?? defaults.toolcallBudget,
127:       },
128:     })
129:     .then(async () => {
130:       await updateResearchSessionStatus(opts.sessionId, 'running').catch(() => undefined);
131:     })
132:     .catch(async (err: unknown) => {
133:       const msg = err instanceof Error ? err.message : String(err);
134:       await updateResearchSessionStatus(opts.sessionId, 'failed').catch(() => undefined);
135:       console.error(`[startMastraResearchRun] startAsync failed: ${msg}`);
136:     });
137: 
138:   return runId;
139: }
140: 
141: /**
142:  * Start (or reuse) a research session and schedule the Mastra workflow.
143:  * Must return within ~2s — never awaits createRun or the full research run.
144:  */
145: export async function kickoffResearch(input: KickoffResearchInput): Promise<KickoffResearchResult> {
146:   const topic = input.topic?.trim();
147:   if (!topic) throw new Error('INVALID_ARGUMENT: topic is required');
148: 
149:   const mode = resolveMode(input);
150:   const maxRounds = defaultMaxRounds(mode, input.maxRounds);
151:   const focus = Array.isArray(input.focus) ? input.focus.map((f) => f.trim()).filter(Boolean) : [];
152:   const idempotencyKey = idempotencyKeyFor(topic, mode, input.conversationId);
153: 
154:   const started = await startResearchSession({
155:     query: topic,
156:     topic,
157:     idempotencyKey,
158:     system: mode === 'quick' ? 'simple' : 'deep',
159:     maxIterations: maxRounds,
160:     researchType: mode === 'quick' ? 'quick' : 'deep',
161:     researchMode: mode,
162:     databaseUrl: input.databaseUrl,
163:     sql: input.sql,
164:   });
165:   if (!started.ok) {
166:     throw new Error(`INTERNAL_SERVER_ERROR: research kickoff failed — ${started.error}`);
167:   }
168: 
169:   const { sql, ownsSql } = resolveSql(
170:     { databaseUrl: input.databaseUrl, sql: input.sql },
171:     'research kickoff plan'
172:   );
173:   try {
174:     const planPatch = {
175:       mode,
176:       maxRounds,
177:       focus,
178:       onBudgetExhausted: input.onBudgetExhausted ?? 'partial',
179:       kickoffId: randomUUID(),
180:       controlRequests: [] as unknown[],
181:     };
182:     await sql`
183:       UPDATE research_sessions
184:       SET plan = COALESCE(plan, '{}'::jsonb) || ${sql.json(toSqlJsonValue(planPatch))},
185:           conversation_id = COALESCE(conversation_id, ${input.conversationId ?? null}::uuid),
186:           research_mode = ${mode},
187:           max_iterations = ${maxRounds},
188:           updated_at = now()
189:       WHERE id = ${started.sessionId}::uuid
190:     `;
191:   } finally {
192:     if (ownsSql) await sql.end({ timeout: 5 }).catch(() => undefined);
193:   }
194: 
195:   if (!started.reused) {
196:     // Fire-and-forget createRun+startAsync so MCP kickoff stays <2s.
197:     void (async () => {
198:       const mastra = getResearchMastra();
199:       await startMastraResearchRun({
200:         sessionId: started.sessionId,
201:         query: topic,
202:         mode,
203:         maxRounds,
204:         mastra,
205:       });
206:     })().catch(async (err: unknown) => {
207:       const msg = err instanceof Error ? err.message : String(err);
208:       await updateResearchSessionStatus(started.sessionId, 'failed').catch(() => undefined);
209:       console.error(`[kickoffResearch] Mastra launch failed: ${msg}`);
210:     });
211:   }
212: 
213:   return {
214:     sessionId: started.sessionId,
215:     status: started.status,
216:     mode,
217:     ...(started.reused ? { existing: true } : {}),
218:     pollAfterMs: pollAfterMsFor(mode),
219:     estimatedMs: estimatedMsFor(mode, maxRounds),
220:   };
221: }
222: 
223: /** Server-authoritative cancel latch (HTTP + MCP control). */
224: export async function cancelResearchSession(
225:   sessionId: string,
226:   opts: SqlOpts = {}
227: ): Promise<
228:   | {
229:       ok: true;
230:       sessionId: string;
231:       status: 'cancelled';
232:       latched: boolean;
233:       cancelRequestedAt: string;
234:     }
235:   | { ok: false; sessionId: string; error: string; status?: string }
236: > {
237:   const id = sessionId?.trim();
238:   if (!id) return { ok: false, sessionId: sessionId ?? '', error: 'sessionId is required' };
239: 
240:   const { sql, ownsSql } = resolveSql(opts, 'research cancel');
241:   try {
242:     const rows = await sql<{ status: string; cancel_requested_at: Date | string | null }[]>`
243:       SELECT status, cancel_requested_at
244:       FROM research_sessions WHERE id = ${id}::uuid LIMIT 1
245:     `;
246:     const current = rows[0];
247:     if (!current) return { ok: false, sessionId: id, error: `research session not found: ${id}` };
248: 
249:     await sql`
250:       UPDATE research_sessions
251:       SET cancel_requested_at = COALESCE(cancel_requested_at, now()),
252:           updated_at = now()
253:       WHERE id = ${id}::uuid
254:     `;
255: 
256:     const updated = await updateResearchSessionStatus(id, 'cancelled', { sql });
257:     if (!updated.ok) {
258:       return {
259:         ok: false,
260:         sessionId: id,
261:         error: updated.error,
262:         status: current.status,
263:       };
264:     }
265: 
266:     const stamped = await sql<{ cancel_requested_at: Date | string }[]>`
267:       SELECT cancel_requested_at FROM research_sessions WHERE id = ${id}::uuid LIMIT 1
268:     `;
269:     const at = stamped[0]?.cancel_requested_at;
270:     return {
271:       ok: true,
272:       sessionId: id,
273:       status: 'cancelled',
274:       latched: updated.latched || current.status === 'cancelled',
275:       cancelRequestedAt:
276:         at instanceof Date ? at.toISOString() : String(at ?? new Date().toISOString()),
277:     };
278:   } finally {
279:     if (ownsSql) await sql.end({ timeout: 5 }).catch(() => undefined);
280:   }
281: }
282: 
283: /** Persist a steer control request onto research_sessions.plan for the next round. */
284: export async function steerResearchSession(input: {
285:   sessionId: string;
286:   note?: string;
287:   addSubQuestions?: string[];
288:   dropSubQuestions?: string[];
289:   stop?: boolean;
290:   extendBudget?: boolean;
291:   controlRequestKey: string;
292:   databaseUrl?: string;
293:   sql?: Sql;
294: }): Promise<
295:   | {
296:       ok: true;
297:       sessionId: string;
298:       status: string;
299:       controlRequestKey: string;
300:       replay: boolean;
301:       appliesAtRound: number;
302:       accepted: true;
303:     }
304:   | { ok: false; sessionId: string; error: string }
305: > {
306:   const id = input.sessionId?.trim();
307:   if (!id) return { ok: false, sessionId: input.sessionId ?? '', error: 'sessionId is required' };
308: 
309:   const { sql, ownsSql } = resolveSql(input, 'research steer');
310:   try {
311:     const rows = await sql<
312:       {
313:         status: string;
314:         plan: unknown;
315:         current_iteration: number | null;
316:         cancel_requested_at: Date | string | null;
317:       }[]
318:     >`
319:       SELECT status, plan, current_iteration, cancel_requested_at
320:       FROM research_sessions WHERE id = ${id}::uuid LIMIT 1
321:     `;
322:     const row = rows[0];
323:     if (!row) return { ok: false, sessionId: id, error: `research session not found: ${id}` };
324: 
325:     if (row.status === 'cancelled' || row.status === 'completed' || row.status === 'failed') {
326:       return {
327:         ok: false,
328:         sessionId: id,
329:         error: `INVALID_STATE: session is ${row.status}`,
330:       };
331:     }
332: 
333:     const plan =
334:       row.plan && typeof row.plan === 'object' && !Array.isArray(row.plan)
335:         ? ({ ...(row.plan as Record<string, unknown>) } as Record<string, unknown>)
336:         : {};
337:     const existingControls = Array.isArray(plan.controlRequests)
338:       ? (plan.controlRequests as Array<Record<string, unknown>>)
339:       : [];
340:     const replayHit = existingControls.find((c) => c.controlRequestKey === input.controlRequestKey);
341:     if (replayHit) {
342:       return {
343:         ok: true,
344:         sessionId: id,
345:         status: row.status,
346:         controlRequestKey: input.controlRequestKey,
347:         replay: true,
348:         appliesAtRound: Number(replayHit.appliesAtRound ?? (row.current_iteration ?? 0) + 1),
349:         accepted: true,
350:       };
351:     }
352: 
353:     const appliesAtRound = (row.current_iteration ?? 0) + 1;
354:     const control = {
355:       action: 'steer' as const,
356:       controlRequestKey: input.controlRequestKey,
357:       note: input.note ?? null,
358:       addSubQuestions: input.addSubQuestions ?? [],
359:       dropSubQuestions: input.dropSubQuestions ?? [],
360:       stop: Boolean(input.stop),
361:       extendBudget: Boolean(input.extendBudget),
362:       appliesAtRound,
363:       createdAt: new Date().toISOString(),
364:     };
365:     plan.controlRequests = [...existingControls, control];
366:     if (typeof input.note === 'string' && input.note.trim()) {
367:       plan.steeringNote = input.note.trim();
368:     }
369: 
370:     await sql`
371:       UPDATE research_sessions
372:       SET plan = ${sql.json(toSqlJsonValue(plan))},
373:           updated_at = now()
374:       WHERE id = ${id}::uuid
375:     `;
376: 
377:     return {
378:       ok: true,
379:       sessionId: id,
380:       status: row.status,
381:       controlRequestKey: input.controlRequestKey,
382:       replay: false,
383:       appliesAtRound,
384:       accepted: true,
385:     };
386:   } finally {
387:     if (ownsSql) await sql.end({ timeout: 5 }).catch(() => undefined);
388:   }
389: }
390: 
391: export type KickoffDeepResearchInput = {
392:   query: string;
393:   idempotencyKey: string;
394:   mode?: ResearchMode;
395:   maxRounds?: number;
396:   wallBudgetMs?: number;
397:   tokenBudget?: number;
398:   toolcallBudget?: number;
399:   mastra: Mastra;
400: };
401: 
402: export type KickoffDeepResearchResult =
403:   | {
404:       ok: true;
405:       sessionId: string;
406:       runId: string;
407:       status: 'queued' | 'running';
408:       latencyMs: number;
409:     }
410:   | { ok: false; error: string; latencyMs: number };
411: 
412: /**
413:  * Start a research-depth/breadth Mastra run without awaiting completion.
414:  * Returns as soon as the session row exists and startAsync has been invoked.
415:  */
416: export async function kickoffDeepResearch(
417:   input: KickoffDeepResearchInput
418: ): Promise<KickoffDeepResearchResult> {
419:   const started = Date.now();
420:   const mode = input.mode ?? 'quick';
421:   const defaults = MODE_DEFAULTS[mode];
422:   const maxRounds = input.maxRounds ?? defaults.maxRounds;
423: 
424:   const session = await startResearchSession({
425:     query: input.query,
426:     idempotencyKey: input.idempotencyKey,
427:     system: mode === 'quick' ? 'simple' : 'deep',
428:     maxIterations: maxRounds,
429:     researchType: 'web',
430:     researchMode: mode,
431:   });
432: 
433:   if (!session.ok) {
434:     return { ok: false, error: session.error, latencyMs: Date.now() - started };
435:   }
436: 
437:   try {
438:     const runId = await startMastraResearchRun({
439:       sessionId: session.sessionId,
440:       query: input.query,
441:       mode,
442:       maxRounds,
443:       wallBudgetMs: input.wallBudgetMs,
444:       tokenBudget: input.tokenBudget,
445:       toolcallBudget: input.toolcallBudget,
446:       mastra: input.mastra,
447:     });
448:     return {
449:       ok: true,
450:       sessionId: session.sessionId,
451:       runId,
452:       status: 'queued',
453:       latencyMs: Date.now() - started,
454:     };
455:   } catch (err) {
456:     const msg = err instanceof Error ? err.message : String(err);
457:     await updateResearchSessionStatus(session.sessionId, 'failed').catch(() => undefined);
458:     return { ok: false, error: msg, latencyMs: Date.now() - started };
459:   }
460: }
461: 
462: /** Cooperative cancel alias used by the research-depth workflow tests. */
463: export async function cancelDeepResearch(
464:   sessionId: string
465: ): Promise<{ ok: true; status: string; latched: boolean } | { ok: false; error: string }> {
466:   const result = await cancelResearchSession(sessionId);
467:   if (!result.ok) return { ok: false, error: result.error };
468:   return { ok: true, status: result.status, latched: result.latched };
469: }
```


## packages/web/scripts/poll-circulating-token.sh

```text
1: #!/usr/bin/env bash
2: # EDGE-007 — no-gap cutover poller.
3: #
4: # Samples the LIVE custom hostname once per second while the holocron-web
5: # deploy reassigns docs.holocrnlib.com away from the incumbent
6: # holocron-docs-reader. Each sample prints one line: "<utc-iso> <status>".
7: # A gap-free cutover log is entirely ` 200`-terminated lines, so the AC-1
8: # check is `grep -cv ' 200$' cutover-poll.log` printing 0 — any 502/503/
9: # 000/empty sample in the log is a failed cutover, never noise to dismiss.
10: #
11: # Usage: poll-circulating-token.sh <token> [hostname]
12: #   token    a real circulating share token (the document path /d/<token>)
13: #   hostname defaults to docs.holocrnlib.com — the hostname being moved
14: #
15: # Runs until SIGTERM/SIGINT, or POLL_MAX_SECONDS (default 900) as an orphan
16: # guard. A failed curl (connect error, timeout) prints 000, never a silent
17: # skip — the observer failing is itself an observable sample.
18: set -u
19: 
20: token="${1:?usage: poll-circulating-token.sh <token> [hostname]}"
21: host="${2:-docs.holocrnlib.com}"
22: deadline=$(( $(date +%s) + ${POLL_MAX_SECONDS:-900} ))
23: 
24: trap 'exit 0' INT TERM
25: 
26: while [ "$(date +%s)" -lt "$deadline" ]; do
27:   code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 \
28:     "https://${host}/d/${token}")"
29:   case "$code" in
30:     ''|*[!0-9]*) code=000 ;;
31:   esac
32:   printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$code"
33:   sleep 1
34: done
```
