---
roadmap: 1
project: Holocron Archive / Fulcrum Split
generated: 2026-11-05T03:27:03Z
prd: .spec/prds/archive-fulcrum-split/README.md
sprint_count: 19
replanned: 2026-11-11
commit_horizon: 1
pr_sequencing: true
---

# Sprint Roadmap: Holocron Archive / Fulcrum Split

## Overview

**Sprints:** 19  (6 committed · 13 provisional)
**Total Tasks:** 98  (committed sprints only, counting the pending HUPD-002; provisional sprints carry a size band)
**Provisional band:** ~410–665 pts across the 13 provisional sprints with a size line
**State:** sprint order, dependencies and status are in the PRD's state.json — `prd_state.py show --prd .spec/prds/archive-fulcrum-split --text`
**PRD version:** 2.1.2 · **Timeline:** the PRD sets no calendar, so each sprint's phase is its sequence position.

**Planning specialists (all 7 DELIVERED):** `mastra-planner` · `cloudflare-workers-planner` · `mcp-planner` · `nextjs-planner` · `trpc-planner` · `shadcn-ai-elements-planner` · `frontend-designer`. Their proposals, the fusion replies and the delivery ledger are staged verbatim in `.tmp/kb-sprint-plan/archive-fulcrum-split/`. The 2026-11-02 replan for PRD v2.0.0 consulted the same seven (all DELIVERED); its proposals, fusion answer and delivery ledger are in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/`. The 2026-11-03 replan for PRD v2.1.0 and v2.1.1 consulted the same seven (all DELIVERED, plus one fusion round with the five leads) and brought every unstarted sprint to the current template: shape, proves (ACs), first integrated demonstration, owner questions, and a public holdout promise map whose every quote matches the PRD at `3c37a9bc8`. Its proposals, fusion replies, ledger and checks are in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-03/`.

**Not consulted:** `aisdk-planner` (PRD names no AI SDK work; the cockpit chat agent becomes a Mastra agent inside the archive Worker (mastra-planner lens)); `betterauth-planner` (PRD states sign-in and the auth D1 are untouched); `react-native-ui-planner` (mobile is deprecated; PRD puts all app work out of scope).

**How the sequence was set.** Sprints follow the dependency edges the cluster leads stated. Sprint 01 is the leads' vote: Sprint 01 (4), Sprint 03 (1). Sprint 09 follows Sprint 08 directly because both of their leads asked for that. Other ties go to the sprint that unblocks the most later sprints. Sprint 19, added 2026-11-02, took the next free number so that committed task files citing later sprints stay correct. It runs after Sprint 12, and may land before or after Sprint 18.

> **PR sequencing enabled.** Lifecycle: 🔵 Planned → 🟠 In flight → 🟣 In review → ✅ Completed → 🔴 Blocked. PR cell required for Completed status. See [`~/Projects/brain/docs/PR-SEQUENCING.md`](~/Projects/brain/docs/PR-SEQUENCING.md) for the full convention.

## Open prerequisites from the PRD

The PRD lists five items as open before implementation or cutover: blob discovery, scheduler identification, deployed size limits, the real-service gates (R2, D1, fleet, provider, iMessage, restored-snapshot rollback), and inference host readiness. No sprint assumes one closed. Each sprint's **Open Prerequisites** section below quotes what its lead says must be closed first, or is closed there.

## Carried from fusion

Points the cluster leads raised and did not settle. Each is quoted from its lead's fusion reply.

In the Proposal and Reason columns, a lower-case name such as `sprint-01`, `my sprint-02` or `sprint-06-the-way-back` is that specialist's own first-round proposal, staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/proposals/`. It is not a sprint in this roadmap. Roadmap sprints are always written `Sprint NN`.

| Sprint | Raised by | Proposal | Reason |
|---|---|---|---|
| Sprint 04 | `cloudflare-workers-planner` | folding my sprint-02 and sprint-03 into UC-MIGR-01 | inventory, copy with counts and the not-done hold, FTS5, remote vectors, Vectorize, hybrid search and the parity gate together exceed one honest sprint (my bands were 13-21, 34-55 and 21-34). I fold them in as items, but the lead should narrow the verdict to keep the gate to one outcome, for example by hoisting the inventory report and the copy-with-counts items to land first as supporting work, or by moving the D1/R2 copy into the preview-stack work that Sprint 01 already needs. |
| Sprint 15 | `cloudflare-workers-planner` | mcp-planner suggests fusing it with the decommission sprint | UC-RETR-03 AC-1 says the sync service shuts down at cutover, which is a different moment from the 30-day finish line in Sprint 18. I keep Sprint 15 as its own small sprint; if the roadmap wants fewer sprints it can ride Sprint 18 only if Sprint 18's gate drops the 30-day wait from its sentence. |
| Sprint 07 | `cloudflare-workers-planner` | my staged sprint-01 outage-alert as a stand-alone first sprint | it demonstrates no UC on its own, so it is folded into Sprint 07 as designed. The cost is that the monitor now waits for Sprint 03 and Sprint 01, so the six-day-outage class stays open until then. If the roadmap wants the monitor earlier, the pages-only items (staged CFW-001 to CFW-005) can be hoisted into Sprint 03 as supporting work, but Sprint 03's gate would not exercise them and they would be dark. |
| Sprint 04 | `mastra-planner` | Keep UC-MIGR-01 as one sprint, but expect it to be the largest on the roadmap (60 to 100 points). | The UC's five criteria span three proofs: inventory, matching counts, meaning-search parity. cloudflare-workers-planner cut them into three sprints, two of which demonstrate no UC, and the roadmap rule forbids that. The three hoists remove what does not serve the UC. If promotion finds it too heavy there is no honest narrower verdict that still claims the UC; the alternative is an owner decision to allow one no-UC sprint for the inventory and open prerequisites. |
| Sprint 14 | `mastra-planner` | Keep UC-RSCH-01 as one sprint (68 to 110 points) unless the owner rules that web-client sprint 15 lands the chat transport first. | shadcn-ai-elements-planner expects a split into a terminal path and a Chats path, but AC-1 names both, so neither half could claim the UC. If chat send, the transcript and the chat agent land earlier under the web-client roadmap, about a third of this sprint leaves with them. |
| Sprint 18 | `mastra-planner` | Keep the UC-MIGR-04 claim on Sprint 18, with Sprint 08 carrying the pre-switch proofs through the hoist above. | UC-MIGR-04 straddles the switch by construction: AC-1 and AC-2 can only be proven before the flip, AC-3 at the end of the move, and AC-4 thirty days later. No single position proves all four fresh. The alternative is to claim the UC in Sprint 08 and make the shutdown a dated follow-up, but then Sprint 18 would demonstrate no UC. |
| Sprint 09 | `mcp-planner` | Keep UC-ARCH-03 as its own gate, but schedule Sprint 09 on the switch day directly after Sprint 08. If the roadmap cannot guarantee that, fold UC-ARCH-03 into Sprint 08. | Between the web flip and the door's hostname move the operator's agents cannot save: the old door refuses writes and the new door is not at their configured address. cloudflare-workers-planner and mastra-planner already place the hostname move and the shared-key revocation inside the switch. |
| Sprint 08 | `nextjs-planner` | cloudflare-workers-planner sprint-06-the-way-back (folded in) | Sprint 08's honest size is 80 to 125 points. It cannot be split along its two use cases: a separate UC-ARCH-01 sprint after the switch would start already green. The separable body is the way back (journal, adapters, reconcile, restored-snapshot rehearsal, 25 to 40 points). It must be green before the flip and has its own operator-run observable, but it proves no use case until the finish line in Sprint 18. Either the owner allows that one sprint to stand before the switch without a use case, as cloudflare proposed, or the switch sprint stays this large. |
| Sprint 10 | `nextjs-planner` | frontend-designer sprint-01 and shadcn-ai-elements-planner sprint-01 (folded in); trpc-planner sprint-01 | Sprint 10 is a sprint only if the cockpit's new wording lands after the flip. If it ships earlier, as those three proposals prefer, Sprint 10 has nothing red at its start and UC-ARCH-02 and UC-ARCH-04 must be demonstrated by Sprint 08, making the switch a four-use-case sprint (frontend-designer sized that at 55 to 110 before the way back). I kept Sprint 10 separate; the cost is one sprint in which a failing archive in the operator's own cockpit still says the device is asleep. |
| Sprint 07 | `nextjs-planner` | cloudflare-workers-planner sprint-01-outage-alert (folded in) | Folding the health watch into Sprint 07 puts it after the switch, because UC-ARCH-05 needs the split and the delivery work. cloudflare's own switch proposal depends on the watch, and the PRD's suggested sequencing has it live in the first phase. The page-probe half needs a home before Sprint 08; I did not pull it into Sprint 08 because it would add about 30 points to the largest sprint. |

### Carried from the 2026-11-02 replan

Points raised in the replan for PRD v2.0.0 and not settled by a gate. Each is quoted from the specialist's staged reply.

| Sprint | Raised by | Proposal | Reason |
|---|---|---|---|
| Sprint 03 | `mastra-planner` | the clean split is the host items as an earlier sprint whose gate is `holo hive status --json` listing each role as served after an untouched reboot | Sprint 03 now matches the largest sprints on the roadmap. The owner kept it as one sprint on 2026-11-02; the split stays available when it is committed. |
| Sprint 03 | `mastra-planner` | `synthesis` calls `divergent`; `judge` calls `convergent`; the `rerank` call goes | Fulcrum ADR-008 forbids `judge`, `reviewer` is laptop-only, and no reranker model exists. This changes the entailment model, and the entailment decoy check will show whether quality holds. Sprint 14 inherits this. |
| Sprint 04 | `frontend-designer` | the inventory should print the measured number | T-MIGR-001 still quotes `about 79 GB` while Planning defaults record the database at 112 GB. |
| Sprint 07 | `cloudflare-workers-planner` | Sprint 07 should state that the monitor must never probe the Fulcrum host | the monitor probes only the reader and the door, which keeps the connection one-way. |
| Sprint 08 | `mastra-planner` | If Sprint 08 is further away than that, the janitors need stopping earlier than the switch | PRD risk 33: the device's database grows about 1.6 GB a day, with 156 GB free. That is roughly three months of room. |
| Sprint 12 | `mastra-planner` | a run's figures are images taken from its own sources | no file under `fulcrum/`, `mission/` or `research/` uses the word figure, so the gate had nothing to produce its 2 figures. The owner can overrule this, and only that one item changes. |
| Sprint 13 | `trpc-planner` | Deploy the archive and cockpit, read `never connected` on production, and only then update the hive | Once a check-in lands, that production state cannot be read again. This changes the order of steps, not the gate. |
| Sprint 15 | `mcp-planner` | Whoever next edits Sprint 15 should say the delivery uses the `fulcrum` key | terminal keys lack `research:operate`, so the door would refuse it with `KEY_SCOPE_MISSING`. Not caused by this change. |
| Sprint 17 | `shadcn-ai-elements-planner` | Whoever commits that sprint should measure it first, using the full-run measurement risk 28 assigns to the first hive sprint | a run can fail on a memory refusal before Cancel is pressed. That changes how the drill is staged, not the gate. |
| Sprint 18 | `cloudflare-workers-planner` · `mastra-planner` | Stop the service and leave the data files on disk; the finish record states their path and size | Deleting them, or switching the device off, is the owner's own later act. |

### Carried from the 2026-11-11 replan

Points raised in the replan for PRD v2.1.2 (kamino is not a host; the hive comes up on `inference1`). Each is quoted from the specialist's staged reply, with the owner's 2026-11-11 answers where he gave one.

| Sprint | Raised by | Proposal | Reason |
|---|---|---|---|
| Sprint 07 | `cloudflare-workers-planner` (fusion) | A. Beside the real hive: the private world gets its own launch job and its own database in the hive's cluster, the production hive stays up, and the production launch job must end the run in the state it began in. | Owner chose this on 2026-11-11. A. It matches what Sprint 06 is said to provide, and Sprint 03 did the same on its host. The cost is memory: mastra's risk 28 note says inference1 had about 162 MB unused with the model server loaded on 2026-11-11, so Sprint 06's gate must show headroom first. If it does not, the owner should choose B or give the pool's chat roles to inference2 for the run. The owner's decision belongs with the drill-window question, since both disturb the same machine. |
| Sprint 19 | `mastra-planner` (fusion) | Drop all three at Sprint 19's promotion: the hive calls only `divergent`, `convergent` and `embed`, and the PRD keeps the laptop's own router serving its coding tools (out of scope), so they serve no requirement here. | Owner chose to drop them on 2026-11-11. Drop them. They are leftovers of Sprint 03's original plan, from before ADR-008 cut the hive to three roles. If the owner wants the fleet tidied, that belongs to the `~/models` project, not this PRD. |
| Sprint 17 | `shadcn-ai-elements-planner` | Whoever commits this sprint reads Sprint 06's risk-28 full-run measurement first and stages the at-capacity cancel drill around it. This supersedes the carried row that pointed at 'the full-run measurement risk 28 assigns to the first hive sprint'; that sprint is now Sprint 06. | A run can fail on a memory refusal before Cancel is pressed. That changes how the drill is staged, not the gate. |
| Sprint 06 | `mastra-planner` | Where inference1's router launch job lives: in `~/models`' fleet tooling (risk 29 says the foreground launch form is `~/models` work) or in Holocron's `scripts/hive-host-prepare.sh`, as Sprint 03 did. Either way there is one router per host on the fleet document's port, and `fleet start --only router` must not start a second one on 4546. | It is a cross-repo ownership call for devops-engineer at promotion; both paths meet the gate. |
| Sprint 13 | `trpc-planner` (overruled in fusion by `mastra-planner`) | HIVE-008 AC-6 (the first real cut of the host) moves to Sprint 06 | Fusion decision: Stays on Sprint 13. trpc's move rejected; its Herdr-version finding is folded in (item 9). T-HIVE-022 proves UC-HIVE-04 AC-4, which Sprint 13 demonstrates and Sprint 06 does not; its setup is "two finished runs waiting", Sprint 13's own world; Sprint 13 must cut the host anyway, so a cut here adds a second owner disruption and a second gate outcome; and the contrast the operator reads (CLI refusing with no counts beside the cockpit's last report) only exists in Sprint 13 (frontend-designer, shadcn). trpc's point that the window can be shared is kept: Sprint 13's question now offers Sprint 06's window. |

## Sprint Sequence

| # | Milestone | Sprint | Gate | Tasks | Forecast |
|---|-----------|--------|------|-------|----------|
| 1 | — | [Sprint 01: A named key opens the cloud door and dies alone](#sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone) | With three clients issued by `holo clients issue` on the preview archive, a document saved through the cloud door as `gate-a` is found by the Fulcrum-scoped key, which … | 29 | — |
| 2 | — | [Sprint 02: Every tool name an agent knew still answers at the cloud door](#sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door) | With one document saved through the cloud door, a terminal agent that calls each of the 49 pre-split tool names there gets a working result in the pre-split shape, a … | 9 | ~0.28 d · fits |
| 3 | — | [Sprint 03: Fulcrum runs on its own](#sprint-03-fulcrum-runs-on-its-own) | With `HOLO_HIVE_HOST=kamino` and the archive door address dead at `http://127.0.0.1:9/mcp`, one Fulcrum research run finishing on the host's survivor-only database shows in `holo hive deliveries --json` on the operator's machine as `"waiting": 1` with reason `ARCHIVE_UNREACHABLE`, `"host": "kamino"` and a `served_by` list naming only `inference1` or `inference2`, and that same waiting delivery, under the same `deliveryId`, survives a `holo hive stop`, a release and a `holo hive start` while the hive process holds no listening socket and the host's own router keeps answering its three roles. | 10 | ~1.9 d · fits |
| 4 | — | [Sprint 04: Watch the move and know it worked](#sprint-04-watch-the-move-and-know-it-worked) | On the rehearsal archive loaded from a restored production snapshot, the migration runner reports `move: done` only once every content type's source count equals its destination count (documents 1,886 or more on both sides, sources 1,869 or more, attachments 0 or more, file objects 1,155 or more — 503.5 MB (503,549,928 bytes), share tokens — the same number on both sides, taken from the snapshot (72 on 2026-11-04; the count from step 6 governs), passages 11,895 or more) and each of the operator's 25 known-answer meaning searches finds its known document, at least 20 with the same top document as the old system and one by a query whose words appear nowhere in the text. | 17 | ~1.25 d · fits |
| 5 | — | [Sprint 05: Every circulating link opens on the new archive before readers are sent there](#sprint-05-every-circulating-link-opens-on-the-new-archive) | With the 67 circulating share tokens loaded into the new archive by the snapshot rehearsal, the operator runs `holo reader:verify-circulating-tokens` against the staging reader and reads `"matched": 67, "mismatched": 0` — every live link serving its own document and figure bytes at `/d/<token>` from the cloud archive, every withdrawn link the withdrawn page. | — | ~40–60 pts (provisional) |
| 6 | — | [Sprint 06: Fulcrum runs on inference1](#sprint-06-fulcrum-runs-on-inference1) | With the hive on `kamino` stopped and disabled by `HOLO_HIVE_HOST=kamino holo hive stop`, `HOLO_HIVE_HOST=inference1` and the archive door address dead at `http://127.0.0.1:9/mcp`, one Fulcrum research run … | — | ~30–50 pts (provisional) |
| 7 | — | [Sprint 07: Ship Updates Without Readers Noticing, And Hear About Trouble](#sprint-07-ship-updates-and-hear-about-trouble) | Done means the operator can change either product without a reader failing once and is told within five minutes when the pages or the door break, proven by one drill: a 10-second poll of a live share link … | 15 | ~3 d · fits |
| 8 | — | [Sprint 08: A share link never stops opening through the switch](#sprint-08-a-share-link-never-stops-opening-through-the-switch) | A reader polling the pre-split link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` once a second, from before the operator starts the switch until after every home machine is switched off, gets `200` and the heading `The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory` on every sample. | — | ~83–130 pts (provisional) |
| 9 | — | [Sprint 09: The terminal agent repoints once and works with home machines off](#sprint-09-the-terminal-agent-repoints-once-and-works-with-home-machines-off) | With every home machine switched off, the operator's own terminal agent, after one change of address to `https://mcp.holocrnlib.com/mcp` and of key to its own named key, saves a note, finds it with a query that shares no word with it, reads it and shares it, and the returned `https://docs.holocrnlib.com/d/<token>` link opens to that note. | — | ~17–31 pts (provisional) |
| 10 | — | [Sprint 10: The cockpit works with every home machine off, on desktop and on a phone](#sprint-10-the-cockpit-works-with-every-home-machine-off) | With every home machine switched off, the operator's cockpit session at `https://docs.holocrnlib.com` — sign in from signed out, search `prove that unsharing takes … | — | ~34–55 pts (provisional) |
| 11 | — | [Sprint 11: The Library names the client that wrote each document](#sprint-11-the-library-names-the-client-that-wrote-each-document) | On the rehearsal cockpit, whose archive holds the fixture's pre-split documents plus 1 document saved through the agent door as `claude-code` and 2 delivered under the `fulcrum` key, the signed-in operator opens `/library?writer=fulcrum` and sees exactly those 2 rows, each naming `fulcrum` as its writer, while a pre-split document still reads `writer not recorded (before the split)` on its row and in its header after a second client edits it. | — | ~23–37 pts (provisional) |
| 12 | — | [Sprint 12: Fulcrum delivers finished research exactly once](#sprint-12-fulcrum-delivers-finished-research-exactly-once) | A Fulcrum run with 3 sources and 2 figures that finished on the hive's host `inference1` while the archive was unreachable, with `holo hive deliveries --json` on the operator machine showing `"waiting": 1`, appears at `/library?writer=fulcrum` as exactly 1 row whose document shows all 3 sources and both figures once the archive is reachable again, even when the first confirmation is dropped and the delivery retried, after which `holo hive deliveries --json` shows `"waiting": 0` and names the archived document. | — | ~38–62 pts (provisional) |
| 13 | — | [Sprint 13: The cockpit says when the hive was last heard from](#sprint-13-the-cockpit-says-when-the-hive-was-last-heard-from) | With a hive that checked in once reporting 0 waiting deliveries and then finished 2 runs while it could not reach the archive, an operator reads `Fulcrum · disconnected · last heard from <the time of that check-in>` with `0 waiting as of that report` in the cockpit's status slot while `holo hive deliveries --json` on his machine prints `"waiting": 2`, and the slot reads `2 waiting` only after the hive's next accepted check-in. | — | ~22–36 pts (provisional) |
| 14 | — | [Sprint 14: A research request left at the archive is collected by the hive](#sprint-14-a-research-request-left-at-the-archive-is-collected-by-the-hive) | With the hive stopped by `holo hive stop` and its host rebooted since, an operator who asks for deep research on one named topic in `/chats` reads within 10 seconds a research card saying `waiting for Fulcrum · last heard from <time>`, and after `holo hive start` alone that same card is replaced by the delivered document's Library row, the run having finished on the local fleet. | — | ~71–114 pts (provisional) |
| 15 | — | [Sprint 15: Mobile Sync Is Retired](#sprint-15-mobile-sync-retired) | With the sync service stopped and recorded on the cutover checklist, replaying `HOLO_KEY_RN` at mcp.holocrnlib.com is refused `KEY_UNKNOWN` naming the mobile key and its deprecation date, while a search, a share and an agent-door save under a terminal-agent key and a Fulcrum delivery under the hive's own `fulcrum` key all succeed with zero-cache and the zero_pub path switched off. | — | ~8–13 pts (provisional) |
| 16 | — | [Sprint 16: Dead workloads retired, not ported](#sprint-16-dead-workloads-retired-not-ported) | With the hive on `HOLO_HIVE_HOST`, whose `holo hive status --json` lists seven mission templates and 16 registered jobs when this sprint begins, the same command on the operator's machine lists `evidence-research` as the only mission template and none of the nine retired workloads or the jobs `voice-session-timeout`, `toolcall-timeout` and `audio-transcript-job-processor` among its registered jobs, beside a non-zero 24-hour run count for `research-embedding-backfill`. | — | ~12–21 pts (provisional) |
| 17 | — | [Sprint 17: Check a run's progress and cancel it](#sprint-17-check-a-runs-progress-and-cancel-it) | With two research requests left from `/chats` — one still queued, one being run by a hive at capacity — pressing Cancel on each card turns the queued card to `cancelled` at once and holds the running card at `cancel requested` until the hive acknowledges stopping, after which it reads `cancelled` and `holo hive status --json` shows no active claim. | — | ~40–64 pts (provisional) |
| 18 | — | [Sprint 18: The old system is switched off on purpose](#sprint-18-the-old-system-is-switched-off-on-purpose) | After the keep-until date printed at the finish line has passed, the operator runs the migration runner's finish command and finds `https://origin-docs.holocrnlib.com` answering nothing while a share link sent before the split still returns `200` with its document's own heading at the same `https://docs.holocrnlib.com/d/<token>` address, the runner's finish record naming the old services and scheduled jobs as stopped on purpose and the device's database as switched off whole, and stating the path and size of its data files, which are still on disk. | — | ~19–31 pts (provisional) |
| 19 | — | [Sprint 19: Fulcrum moves to another machine by changing one setting](#sprint-19-fulcrum-moves-to-another-machine-by-changing-one-setting) | A delivery with 2 figures left waiting on `inference1` while the archive is unreachable, after `holo hive stop`, a copy of the hive's database and secrets to … | — | ~13–21 pts (provisional) |

The `Milestone` cell links to the GitHub Milestone whose title is `sprint-{NN}`. No sprint is on GitHub yet, so every cell is `—`.

---

## UC Ledger

One row per use case proven across a span of sprints. Derived from each sprint's proves (ACs); a UC closes at the sprint whose gate passes its last AC. A UC proven whole by one sprint needs no row.

```
UC-CLIENT-01 · AC-1 ↦ sprint-01 · AC-2 ↦ sprint-01 · AC-3 ↦ sprint-01 · AC-4 ↦ sprint-01 · AC-5 ↦ sprint-01 · AC-6 ↦ sprint-11 · closes at sprint-11
UC-HIVE-01 · AC-1 ↦ sprint-03, sprint-06 · AC-2 ↦ sprint-03, sprint-06, sprint-14 · AC-3 ↦ sprint-03, sprint-06, sprint-14 · AC-4 ↦ sprint-03, sprint-06 · AC-5 ↦ sprint-19 · AC-6 ↦ sprint-19 · closes at sprint-19
UC-MIGR-04 · AC-1 ↦ sprint-08 · AC-2 ↦ sprint-08 · AC-3 ↦ sprint-18 · AC-4 ↦ sprint-18 · closes at sprint-18
```

---

## Per-Sprint Details

### Sprint 01: A named key opens the cloud door and dies alone
<a id="sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone"></a>

**Sequence:** 1
**Timeline:** Phase 1
**Fidelity:** committed
**Proposed by:** `mcp-planner` · `cloudflare-workers-planner` · `mastra-planner` · `trpc-planner` · `nextjs-planner`
**Milestone:** —
**Branch:** `main`
**PR:** — (direct to `main`, no PR gate; last merge `e4d0496bd`)

#### Human Testing Gate

**Gate:** With three clients issued by `holo clients issue` on the preview archive, a document saved through the cloud door as `gate-a` is found by the Fulcrum-scoped key, which delivers one document of its own yet is refused `KEY_SCOPE_MISSING` on share, withdraw and save, and after `holo clients revoke gate-a` that key's next call within 60 seconds is refused `KEY_REVOKED` naming the client and the date while `gate-b` still finds the saved document.
**Entrypoint:** Operator CLI `holo clients list|issue|revoke`, and the agent door called by a real MCP client with a named client key. Before the switch the cloud door answers at the archive Worker's own address, which `holo clients issue` and `holo clients list` print; `mcp.holocrnlib.com/mcp` still routes to the device.
**Before:** `holo` is not on PATH (`command not found: holo`). From the repository, `bin/holo clients list` prints `unknown command: $args.command` and exits 2. No `packages/archive` Worker exists. The only door is the device gateway behind the Cloudflare Access login at `mcp.holocrnlib.com/mcp` (a bearer-only request gets HTTP 302). It matches four env-var keys by string equality in `packages/platform/src/http/middleware/scoped-key.ts`: no named client, no per-tool scope, no last-used time, and revoking one means editing secrets and redeploying the device.
**Demonstrates:** UC-CLIENT-01

**Test Steps:** *(as many as coverage requires — no numeric cap; each runnable by a stranger verbatim)*
1. Run `bash scripts/install-holo-cli.sh` from the repository root, then open a new terminal and run `holo clients list --env preview` — exits 0 and prints a `door:` line ending in `/mcp` and a table whose header reads `NAME  MAY  LAST USED  KEY  REVOKED`; the terminal does not answer `command not found: holo`.   `exercises: DOOR-009, DOOR-007, DOOR-003, DOOR-021, DOOR-002, CLI-101`
2. Run `export RUN=$(date +%H%M%S)` and then `holo clients issue gate-a-$RUN --scopes archive:read,archive:write,share:manage,research:request --env preview` — exits 0 and prints one `door:` line ending in `/mcp` and exactly one `secret:` line; keep them with `export DOOR=<the door value>` and `export KEY_A=<the secret value>`.   `exercises: DOOR-007, DOOR-003, DOOR-021, DOOR-018`
3. Run `holo clients issue gate-b-$RUN --scopes archive:read --env preview` — prints exactly one `secret:` line; keep it with `export KEY_B=<the secret value>`.   `exercises: DOOR-007`
4. Run `holo clients issue gate-fulcrum-$RUN --scopes archive:read,research:operate --env preview` — prints exactly one `secret:` line; keep it with `export KEY_F=<the secret value>`.   `exercises: DOOR-007`
5. Run `export OLD=holo_legacy_gate_$RUN` and then `holo clients import-legacy --hash "gate-legacy-$RUN=$(printf %s "$OLD" | shasum -a 256 | cut -d' ' -f1)" --scopes archive:read --env preview` — exits 0 and prints `imported gate-legacy-<RUN>` and no `secret:` line.   `exercises: DOOR-020`
6. Run `holo clients list --env preview` — rows `gate-a-<RUN>`, `gate-b-<RUN>`, `gate-fulcrum-<RUN>` and `gate-legacy-<RUN>` show MAY as `read, write, share, request research`, then `read`, then `read, deliver research`, then `read`; LAST USED reads `never` on all four; KEY shows a masked hint on the three issued rows and `imported` on the fourth, and no secret appears in the output.   `exercises: DOOR-007, DOOR-020, DOOR-003, CLI-101`
7. Run `door() { npx -y @modelcontextprotocol/inspector@2.2.0 --cli "$DOOR" --transport http --header "Authorization: Bearer $1" --method "${@:2}"; }` and then `door $KEY_A tools/call --tool-name store_document --tool-arg title=Gate-$RUN-heliograph --tool-arg content="The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zq$RUN."` — the result names a `documentId`, the title `Gate-<RUN>-heliograph` and an `embeddingStatus` of `pending`; keep the id with `export DOC_A=<the documentId value>`.   `exercises: DOOR-004, DOOR-005, DOOR-006, DOOR-010, DOOR-001, DOOR-002, DOOR-021`
8. Run `door $KEY_A tools/call --tool-name get_document --tool-arg documentId=$DOC_A` — the result's `structuredContent` carries all thirteen keys the cockpit reads, none missing: `documentId` equal to `$DOC_A`, `title` `Gate-<RUN>-heliograph`, the Cape Sorrel sentence as `content`, a `status` string, `isPublic` false, a `createdAt` string, and `category`, `researchType`, `shareToken`, `shareUrl`, `date`, `publishedAt` and `updatedAt` each present as a string or `null` (`shareToken` and `shareUrl` are `null`); it also carries one added key, `writer`, reading `gate-a-<RUN>`.   `exercises: DOOR-010, DOOR-001, BFF-001`
9. Run `door $KEY_B tools/call --tool-name search_fts --tool-arg query=zq$RUN` — `totalResults` is 1 and the one hit contains `Cape Sorrel`.   `exercises: DOOR-011, DOOR-006, DOOR-005, DOOR-001`
10. Run `door $KEY_B tools/call --tool-name list_documents --tool-arg limit=5` — the result's `structuredContent` carries `documents` (an array), `totalCount` (a whole number, at least 1), `facets` holding the three arrays `category`, `researchType` and `status`, and `nextCursor` (a string or `null`); the first row is the newest document and carries `id` equal to `$DOC_A` (the row key is `id`, not `documentId`), `title` `Gate-<RUN>-heliograph`, a `status` string, `isPublic` false and a `createdAt` string.   `exercises: DOOR-019, DOOR-001, BFF-001`
11. Run `door $KEY_B tools/call --tool-name store_document --tool-arg title=Gate-$RUN-refused --tool-arg content=zq$RUN` — the result has `isError` true and names `KEY_SCOPE_MISSING` and the scope `archive:write`.   `exercises: DOOR-006`
12. Run `door $OLD tools/call --tool-name search_fts --tool-arg query=zq$RUN` — `totalResults` is 1: the secret that existed before the import opens the door as `gate-legacy-<RUN>`, and the refused save stored nothing.   `exercises: DOOR-020, DOOR-005, DOOR-011`
13. Run `door $KEY_F tools/call --tool-name search_fts --tool-arg query=zq$RUN` — `totalResults` is 1: the Fulcrum key can search.   `exercises: DOOR-011, DOOR-006`
14. Run `door $KEY_F tools/call --tool-name get_document --tool-arg documentId=$DOC_A` — the result carries the title `Gate-<RUN>-heliograph`: the Fulcrum key can read.   `exercises: DOOR-010, DOOR-006`
15. Run `export BODY="Signal lamps replaced the heliograph on the Sorrel line. Marker zd$RUN."`, then define and call the delivery with `deliver() { door $KEY_F tools/call --tool-name research_deliver --tool-arg deliveryId=gate-$RUN-d1 --tool-arg localRunId=gate-$RUN-run1 --tool-arg 'document={"title":"Gate delivered report","content":"'"$BODY"'"}' --tool-arg 'sources=[{"url":"https://example.com/sorrel","title":"Sorrel line history"}]' --tool-arg 'figures=[{"filename":"dot.png","contentType":"image/png","dataBase64":"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="}]'; }; deliver` — the result has `status` `delivered`, `deliveryId` `gate-<RUN>-d1`, a `documentId` and a `deliveredAt` time; keep the id with `export DOC_F=<the documentId value>`.   `exercises: DOOR-014, DOOR-013, DOOR-003, DOOR-021`
16. Run `deliver` again, unchanged — the result repeats the same `documentId` and the same `deliveredAt`: one delivered document, not two.   `exercises: DOOR-015`
17. Run `export BODY="A changed report body. Marker zd$RUN."` and then `deliver` — the result has `isError` true and names `DELIVERY_ID_CONFLICT`.   `exercises: DOOR-015`
18. Run `door $KEY_B tools/call --tool-name get_document --tool-arg documentId=$DOC_F` — the title reads `Gate delivered report`, the content still begins `Signal lamps replaced`, and `writer` reads `gate-fulcrum-<RUN>`.   `exercises: DOOR-014, DOOR-015, DOOR-010`
19. Run `door $KEY_F tools/call --tool-name share_document --tool-arg documentId=$DOC_A` — `isError` true, naming `KEY_SCOPE_MISSING` and the scope `share:manage`.   `exercises: DOOR-006`
20. Run `door $KEY_F tools/call --tool-name unshare_document --tool-arg documentId=$DOC_A` — `isError` true, naming `KEY_SCOPE_MISSING` and the scope `share:manage`.   `exercises: DOOR-006`
21. Run `door $KEY_F tools/call --tool-name store_document --tool-arg title=Gate-$RUN-fulcrum --tool-arg content=zq$RUN` — `isError` true, naming `KEY_SCOPE_MISSING` and the scope `archive:write`: a Fulcrum key creates documents only through `research_deliver`.   `exercises: DOOR-006`
22. Run `door $KEY_A tools/call --tool-name share_document --tool-arg documentId=$DOC_A` — the result's `structuredContent` carries `documentId` equal to `$DOC_A`, `isPublic` true, a non-empty `shareToken`, and a `shareUrl` that ends in `/d/` plus that token (do not open it: no reader serves cloud-archive tokens in this sprint).   `exercises: DOOR-012, BFF-001`
23. Run `door $KEY_A tools/call --tool-name unshare_document --tool-arg documentId=$DOC_A` — the result's `structuredContent` carries `documentId` equal to `$DOC_A` and `isPublic` false.   `exercises: DOOR-012, BFF-001`
24. Run `door $KEY_B tools/call --tool-name get_document --tool-arg documentId=$DOC_A` — the title and the Cape Sorrel sentence are exactly as saved, `isPublic` is false and `writer` still reads `gate-a-<RUN>`: the three refused Fulcrum calls changed nothing.   `exercises: DOOR-006, DOOR-010, DOOR-012`
25. Run `python3 -c 'import json;print(json.dumps({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"store_document","arguments":{"title":"Gate oversize","content":"a"*8000000}}}))' > /tmp/gate-oversize.json && curl -s -X POST $DOOR -H "Authorization: Bearer $KEY_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' --data-binary @/tmp/gate-oversize.json` — the response names `PAYLOAD_TOO_LARGE` and states the limit as a number of bytes; it is not a Cloudflare error page or a bare 500.   `exercises: DOOR-013, DOOR-010`
26. Run `holo clients list --env preview` — LAST USED on all four gate rows now shows a UTC time within a few minutes of what `date -u` prints, instead of `never`.   `exercises: DOOR-005, DOOR-007, CLI-101`
27. Run `holo clients revoke gate-a-$RUN --env preview` — exits 0 and prints `revoked gate-a-<RUN>` followed by the current UTC date, the one `date -u +%F` prints.   `exercises: DOOR-008`
28. Within 60 seconds run `curl -s -i -X POST $DOOR -H "Authorization: Bearer $KEY_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'` — the status line reads `401`, and the body contains `KEY_REVOKED`, the client name `gate-a-<RUN>`, the UTC date that `date -u +%F` prints, and the action `holo clients issue`.   `exercises: DOOR-005, DOOR-008`
29. Run `door $KEY_B tools/call --tool-name search_fts --tool-arg query=zq$RUN` in the same minute — `totalResults` is 1: revoking `gate-a` did not touch `gate-b`.   `exercises: DOOR-008, DOOR-005`
30. Run `curl -s -i -X POST $DOOR -H "Authorization: Bearer holo_not-a-real-key" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'` — the status line reads `401` and the body contains `KEY_UNKNOWN`.   `exercises: DOOR-005`
31. Run `door $KEY_F tools/list` — the tool names listed are exactly `get_document`, `list_documents`, `research_deliver`, `search_fts`, `share_document`, `store_document` and `unshare_document`; none of them lists, issues or revokes a client.   `exercises: DOOR-006, DOOR-004, DOOR-019`
32. Run `CLOUDFLARE_API_TOKEN=not-a-token holo clients issue gate-x-$RUN --scopes archive:read --env preview` — exits non-zero naming Cloudflare authorization and prints no `secret:` line; a following `holo clients list --env preview` shows no `gate-x` row.   `exercises: DOOR-007`
33. Run `holo clients list --env preview` — the `gate-a-<RUN>` row shows the UTC date that `date -u +%F` prints under REVOKED, the other three gate rows show none, and no secret appears.   `exercises: DOOR-008, DOOR-007, CLI-101`
34. Run `export SHARED=$(python3 -c 'import json,os;print(json.load(open(os.path.expanduser("~/.claude.json")))["mcpServers"]["holocron"]["headers"]["Authorization"].split()[1])')` and then `(DOOR=$(holo clients list | awk '/^door:/{print $2}'); door $SHARED tools/list)` — the seven tool names are listed: the shared key your agents use today opens the production cloud door as `agents (shared key)`, and the key itself is never printed.   `exercises: DOOR-020, DOOR-018, DOOR-005`
35. Run `(DOOR=$(holo clients list | awk '/^door:/{print $2}'); door $SHARED tools/call --tool-name store_document --tool-arg title=Gate-prod-$RUN --tool-arg content=refused)` — the result is an error with code `ARCHIVE_READ_ONLY` and a message saying the production archive is not live yet: the shared key opens the production door for reads but no document is created.   `exercises: CFW-007, DOOR-018, DOOR-006`
36. First contact — open a new terminal on this Mac as it is and run `holo clients list` with no `--env` flag, so it reads the production archive, and stop there: do not run `issue`, `revoke` or `import-legacy`. Promise (UC-CLIENT-01): "The operator CLI, authorized by a Cloudflare account, lists clients, issues scoped keys, and revokes one client alone. Ordinary archive clients have no management authority. Revocation applies on the next request. Covers FR-09, FR-10, and FR-11's key scope." The command runs under your own Cloudflare login without asking for a key and prints the header `NAME  MAY  LAST USED  KEY  REVOKED`. It lists `web`, `operator-cli` and `agents (shared key)`, the clients imported from the keys you already use, plus any client you issued yourself. No `gate-` client from the preview steps appears, and no secret is printed.   `exercises: DOOR-009, DOOR-007, DOOR-018, DOOR-020, DOOR-021, CLI-101`

**Dark tasks:** BFF-101 (2 pts) — No gate step calls `hybrid_search`: in this sprint the archive serves `search_fts` only, so no committed step can exercise the search-row pin. It is recorded now because the device origin it is recorded from retires at cutover, and risk 7 requires the pin before the archive's search handler is written.; DOOR-016 (3 pts) — A test lane is not a product surface in this PRD, so no gate step can run it. Every door step in the gate passes only if the behavior this lane guards is real.; DOOR-022 (2 pts) — Project rules and a layout test; no product surface shows them. They make DOOR-018's deploy the documented procedure instead of an improvised one.; DOOR-024 (3 pts) — A one-time measurement; no product surface shows it. It closes the bundle half of the PRD's open size-limit prerequisite before any Mastra code is planned into the Worker.; CLI-102 (1 pts) — A test lane config and two test helpers. No product surface shows them, so no gate step can run them. Every CLI step in the gate passes only if the behaviour this lane proves is real.; DOOR-023 (3 pts) — A test lane and a CI check; neither is a product surface in this PRD.; DOOR-017 (2 pts) — A journey test and a CI step are not a product surface in this PRD, so no gate step can run them. Gate steps 4, 26 to 29 and 33 walk the same lifecycle by hand.

#### Tasks

| ID | Title | Agent | Points | Wave |
|----|-------|-------|--------|------|
| BFF-001 | Pin the cockpit's origin contract from the running device stack, before the archive Worker's tools are written | trpc-implementer | 5 | A |
| DOOR-002 | Scaffold the holocron-archive Worker package and create its production D1 database and R2 bucket | cloudflare-workers-implementer | 3 | A |
| DOOR-009 | Put `holo` on the operator's PATH | mastra-implementer | 2 | A |
| BFF-101 | Pin the cockpit's search-row contract from the device's `hybrid_search` on the search-corpus world | trpc-implementer | 2 | B |
| DOOR-001 | Capture the pre-split door contract from the running device gateway | mcp-implementer | 3 | B |
| DOOR-016 | Provision the real-MCP-client door contract suite on wrangler dev | mcp-implementer | 3 | B |
| DOOR-021 | Provision the preview stack apart from production | cloudflare-workers-implementer | 3 | B |
| DOOR-022 | Record the archive package and its Workers deploy path in the project rules | cloudflare-workers-implementer | 2 | B |
| DOOR-003 | Create the D1 schema for clients, documents, passages, sources, figures, deliveries and embedding intent | cloudflare-workers-implementer | 5 | C |
| DOOR-004 | Serve stateless Streamable HTTP MCP at /mcp on the Worker | mcp-implementer | 3 | C |
| DOOR-024 | Measure a Mastra-on-Workers bundle and startup against the 10 MB and 1 second limits | cloudflare-workers-implementer | 3 | C |
| CLI-102 | Provision the CLI test lane: the lane config, the real `holo` subprocess helper and the D1 read helper | mastra-implementer | 1 | D |
| DOOR-013 | Measure the deployed size limits the door must state | cloudflare-workers-implementer | 5 | D |
| DOOR-023 | Provision the archive Worker's in-runtime harness and the per-PR workflow with the door contract job | cloudflare-workers-implementer | 3 | D |
| DOOR-007 | Add `holo clients issue`, with the `list` read-back that shows the masked hint | mastra-implementer | 5 | E |
| CLI-101 | Complete `holo clients list`: what each client may do and when it was last used | mastra-implementer | 2 | F |
| DOOR-005 | Resolve the named client from its bearer key on every call | mcp-implementer | 5 | F |
| DOOR-008 | Add `holo clients revoke`: one client alone, refused at the door by name within the bound | mastra-implementer | 3 | G |
| DOOR-010 | Serve `store_document` and `get_document` from D1 with the creation writer set once | mcp-implementer | 5 | G |
| DOOR-006 | Admit a tool call only when the key's scopes name it | mcp-implementer | 3 | H |
| DOOR-017 | Run the client-access journey on the CLI lane and add the lane to the per-PR workflow | mastra-implementer | 2 | H |
| DOOR-020 | Import the existing keys as named clients with `holo clients import-legacy` | mcp-implementer | 3 | H |
| CFW-007 | Lock the production door's write tools until the switch | cloudflare-workers-implementer | 2 | I |
| DOOR-011 | Serve `search_fts` over the FTS5 passage index | mcp-implementer | 3 | I |
| DOOR-019 | Serve `list_documents` from D1 in the pre-split shape | mcp-implementer | 3 | J |
| DOOR-012 | Serve `share_document` and `unshare_document` from D1 with the frozen URL shape | mcp-implementer | 3 | K |
| DOOR-014 | Accept one whole research delivery through `research_deliver` | mcp-implementer | 5 | L |
| DOOR-015 | Answer a repeated delivery id with the stored confirmation or `DELIVERY_ID_CONFLICT` | mcp-implementer | 3 | M |
| DOOR-018 | Deploy the door to preview and production and verify it live | cloudflare-workers-implementer | 3 | N |

**Waves:** A(3) → B(5) → C(3) → D(3) → E(1) → F(2) → G(2) → H(3) → I(2) → J(1) → K(1) → L(1) → M(1) → N(1) — 14 waves over 29 tasks · 93 pts

**Next Sprint Tasks:**

Generated by /kb-sprint-tasks-plan on 2026-10-13T15:01:21Z. Task files are in `tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/`.

- TASK-BFF-001.md
- TASK-DOOR-002.md
- TASK-DOOR-009.md
- TASK-BFF-101.md
- TASK-DOOR-001.md
- TASK-DOOR-016.md
- TASK-DOOR-021.md
- TASK-DOOR-022.md
- TASK-DOOR-003.md
- TASK-DOOR-004.md
- TASK-DOOR-024.md
- TASK-CLI-102.md
- TASK-DOOR-013.md
- TASK-DOOR-023.md
- TASK-DOOR-007.md
- TASK-CLI-101.md
- TASK-DOOR-005.md
- TASK-DOOR-008.md
- TASK-DOOR-010.md
- TASK-DOOR-006.md
- TASK-DOOR-017.md
- TASK-DOOR-020.md
- TASK-CFW-007.md
- TASK-DOOR-011.md
- TASK-DOOR-019.md
- TASK-DOOR-012.md
- TASK-DOOR-014.md
- TASK-DOOR-015.md
- TASK-DOOR-018.md

#### Owner source allocation addendum — 2026-10-24

DOOR-014 receives only autonomous staged-figure cleanup, real failure/restart proof and exact existing Worker/cron integration. All 29 task identities, source obligations, original commands and the 36 human steps remain. The historical estimate is 5 points for DOOR-014 / 93 for the sprint; the separately recorded provisional addition is +5, yielding 10 / 98 pending normal estimation review. Use a new reviewed immutable source pin and rerun full source fidelity; retain original 420f029d source and history. This does not implement or accept the capability.

#### Reserved-refusal allocation candidate — UNAPPROVED

Existing DOOR-006 receives only a proposed denial-only reserved protocol request plus its real proof; document deletion remains unavailable. All 29 tasks, original acceptance/check obligations and 36 human steps remain. The available/executable catalog stays seven; final SDK registrations become eight only through the explicit non-executable refusal reservation, with no hidden extra capability. Explicit owner approval, exact source/protocol/safety review, a normal-hook source commit and full amended-pin source fidelity precede use. Historical 93 points and the staging-recovery +5 remain; this candidate separately proposes +2 (DOOR-006 3 to provisional 5, combined sprint provisional 100 if approved).

#### Open Prerequisites

- Deployed size limits: open until this sprint measures the D1 row boundary and the Worker request-body ceiling on the preview stack. The Mastra bundle check waits for the sprint that first puts Mastra in the Worker.
- Real-service gates: every door write here runs on real D1 and R2 on the deployed preview stack. The full storage failure/fleet drill program stays open until Sprint 12; owner-allocated autonomous failed/interrupted staging cleanup and its preservation proof now belong to DOOR-014 in this sprint.
- Blob discovery and scheduler identification are not needed here and are not assumed closed.

#### PRD Coverage

- 05-uc-client.md
- UC-CLIENT-01
- T-CLIENT-001
- T-CLIENT-002
- T-CLIENT-003
- T-CLIENT-004
- T-CLIENT-005
- J-CLIENT-ACCESS
- CAP-KEY-01
- CAP-DELIV-01
- CAP-DEPL-01
- CAP-MIGR-01
- CAP-CUT-01
- 04-api-design.md
- 03-data-schema.md
- 00-planning-defaults.md
- 01-architecture-posture.md
- 02-system-components.md
- 06-external-dependencies.md
- 07-ui-infrastructure.md
- 11-e2e-testing.md (reference flows 2 and 4)
- 08-technical-risks.md (risks 4, 7, 10, 13, 19)
- remediation-ledger.md (CHG-009, CHG-011)
- README.md (Next Steps)
- AGENTS.md § Deploy Policy

#### Capability Coverage

- CAP-KEY-01: whole chain: issue (secret once, hash stored, no deploy), client resolved on every call, creation writer set once on both create paths, revoke, next request KEY_REVOKED, unauthorized management refused; the legacy shared key becomes the named client `agents (shared key)`; proof is the CLI reference flow
- CAP-DELIV-01: door side only: autonomous intake, figures staged in R2, one D1 batch, confirmation, same-id retry, DELIVERY_ID_CONFLICT, and owner-allocated reliable cleanup of failed/interrupted autonomous staging within the original bound while preserving committed and valid in-flight figures; the hive outbox, full storage/fleet drill program and requested form remain later sprints
- CAP-EMBD-01: first hop only: the content batch inserts the pending embedding_jobs row; the retry worker is a later sprint
- CAP-SHAR-01: first hop only: share state and token in D1; the reader and withdrawal hops are later sprints
- CAP-DEPL-01: door contract suite, in-runtime harness and bundle dry-run exist, and the Workers deploy path is written down; promotion gating, rollback and the monitor are later sprints
- CAP-MIGR-01: boundary only: the preview stack exists apart from production, and the measured D1 row limit is ready for the importer's row guard
- CAP-CUT-01: precondition only: the cockpit's origin contract is pinned from the device before any archive handler exists

---

### Sprint 02: Every tool name an agent knew still answers at the cloud door
<a id="sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door"></a>

**Sequence:** 2
**Timeline:** Phase 2
**Fidelity:** committed
**Proposed by:** `mcp-planner` · `cloudflare-workers-planner` · `mastra-planner` (consulted; no task)
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With one document saved through the cloud door, a terminal agent that calls each of the 49 pre-split tool names there gets a working result in the pre-split shape, a stated answer that the tool moved to `hybrid_search`, or a stated `TOOL_RETIRED` answer, and `hybrid_search` returns the saved document for a query that shares no word with it.
**Entrypoint:** Agent door, called by a real MCP client with a named client key (the cloud archive door at its preview address, before the switch)
**Before:** Observed at HEAD 4092b9c0683c56d30380d4c84146560577c88277, with Sprint 01 still landing. `packages/archive` now exists on `main`, but the preview door is not built yet: a `tools/list` POST to `https://holocron-archive-preview.justin-d51.workers.dev/mcp` with an invented key answers HTTP `501` and `{"error":"door_not_built"}`, because its last deploy, at 2026-11-02T10:50:40Z, still runs the scaffold, so none of the 49 names answers there. The door code at this HEAD, run in memory with the official SDK client and no database, lists 2 tools, `get_document` and `store_document`, and answers `MCP error -32602: Tool <name> not found` for `hybrid_search`, `update_document`, `search_vector`, `deep_research`, `search_research` and `add_subscription`. The device gateway, run the same way, still lists all 49 names, the retired workloads included, and its `search_vector` takes `embedding` and `limit` with no space id. `wrangler vectorize list` shows one index, `sidequest-similar` at 768 dimensions, and no 1024-d index. When Sprint 01 finishes as its task files state, `tools/list` names seven tools and those same names still answer `Tool <name> not found`.
**Demonstrates:** UC-RETR-02
**Shape:** product
**Proves (ACs):** UC-RETR-02: AC-1, AC-2, AC-3
**Forecast:** 4 waves × 0.07 d/wave = ~0.28 d · horizon 3 d · fits

**First integrated demonstration:** Real start: the preview archive with a client issued by `holo clients issue --env preview` and one document saved through `store_document` -> product action: a real MCP client lists the tools, then calls a moved name, a retired name, and `hybrid_search` with a query that shares no word with the saved text -> observed result: 50 names listed, the moved name points at `hybrid_search`, the retired name answers `TOOL_RETIRED`, and `hybrid_search` returns the saved document; needs the deployed preview Worker with real D1, Workers AI, the 1024-dimension preview Vectorize index and the minute cron; smallest prerequisite group: EMB-001, EMB-002 and TOOL-003 for the meaning half, TOOL-001 for the moved and retired answers, TOOL-007 to deploy and run it live; proof and repair: mcp-implementer (TOOL-007) with cloudflare-workers-implementer for EMB-001 and EMB-002, reviewed by mcp-reviewer.

**Owner questions (answer before the sprint starts):** none open — the three questions this sprint raised were answered on 2026-11-02 (see its SPRINT.md).

**Owner questions (answer before START):** Is the Cloudflare account on Workers Paid, and may Sprint 2 create the preview index at 1024 dimensions, cosine? — answered: yes, on 2026-11-02, needed by EMB-001, EMB-002, TOOL-002, TOOL-003, TOOL-004, TOOL-007; Should `assimilate_creator`, `get_creator_transcripts` and `regenerate_transcript` retire? — answered: yes, all three, needed by TOOL-001; Accept that the tail of a 2048-character passage past the model's limit is not embedded, or shrink passages? — answered: accept for now, Sprint 04 can revisit at the re-embed, needed by EMB-002.

**Test Steps:** *(as many as coverage requires — no numeric cap; each runnable by a stranger verbatim)*
1. Run `export RUN=$(date +%H%M%S)` and then `holo clients issue s2-agent-$RUN --scopes archive:read,archive:write,share:manage,research:request --env preview` — exits 0 and prints one `door:` line ending in `/mcp` and exactly one `secret:` line; keep them with `export DOOR=<the door value>` and `export KEY_A=<the secret value>`.   `exercises: TOOL-007`
2. Run `holo clients issue s2-editor-$RUN --scopes archive:read,archive:write --env preview` — prints exactly one `secret:` line; keep it with `export KEY_E=<the secret value>`.   `exercises: TOOL-002`
3. Run `holo clients issue s2-reader-$RUN --scopes archive:read --env preview` — prints exactly one `secret:` line; keep it with `export KEY_R=<the secret value>`.   `exercises: TOOL-001`
4. Run `pnpm -s -C packages/archive exec wrangler vectorize get holocron-archive-passages-preview` from the repository root — the table's one row names `holocron-archive-passages-preview`, dimensions `1024` and metric `cosine`: the size and metric that can never change once the index exists.   `exercises: EMB-001`
5. Run `pnpm -s -C packages/archive exec wrangler vectorize list-metadata-index holocron-archive-passages-preview` from the repository root — the output names `category`, `research_type` and `status`, and does not name `is_public`.   `exercises: EMB-001`
6. Run `door() { npx -y @modelcontextprotocol/inspector@2.2.0 --cli "$DOOR" --transport http --header "Authorization: Bearer $1" --method "${@:2}"; }` and then `door $KEY_A tools/call --tool-name store_document --tool-arg title=Gate-$RUN-heliograph --tool-arg content="The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zq$RUN."` — the result names a `documentId`, the title `Gate-<RUN>-heliograph` and an `embeddingStatus` of `pending`; keep the id with `export DOC=<the documentId value>`.   `exercises: TOOL-007, TOOL-002, EMB-001, EMB-002`
7. Run `door $KEY_R tools/list | python3 -c 'import json,sys; n=[t["name"] for t in json.load(sys.stdin)["tools"]]; print(len(n), "research_deliver" in n, "hybrid_search" in n, "add_subscription" in n, "delete_document" in n, "search" in n)'` — prints `50 True True True False False`: the 49 pre-split names plus `research_deliver`, with neither `delete_document` nor an alias listed.   `exercises: TOOL-001, TOOL-002, TOOL-003, TOOL-004, TOOL-005, TOOL-006, TOOL-007`
8. Run `door $KEY_R tools/call --tool-name get_document --tool-arg documentId=$DOC` — `structuredContent` holds `documentId` equal to `$DOC`, the title `Gate-<RUN>-heliograph`, the Cape Sorrel sentence as `content`, and `writer` `s2-agent-<RUN>`.   `exercises: TOOL-002`
9. Run `door $KEY_R tools/call --tool-name list_documents --tool-arg limit=5` — `structuredContent` holds `documents`, `totalCount` of at least 1, `facets` with the arrays `category`, `researchType` and `status`, and a first row whose `id` equals `$DOC`.   `exercises: TOOL-002`
10. Run `door $KEY_R tools/call --tool-name search_fts --tool-arg query=zq$RUN` — `totalResults` is 1 and the one row's `_id` equals `$DOC`.   `exercises: TOOL-002`
11. Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query=zq$RUN --tool-arg limit=50` — `searchMethod` is `hybrid`, one row's `content` contains `zq<RUN>` with a numeric `score` and its `title` reads `Gate-<RUN>-heliograph`, and no row has a `documentId`, `passage_id` or `rrf_score` key; keep that row's `_id`, the passage id, with `export PASSAGE=<the _id value>`.   `exercises: TOOL-003, TOOL-002, EMB-002`
12. Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query=zq$RUN --tool-arg scope=documents --tool-arg limit=50` — one row has `documentId` and `_id` both equal to `$DOC`, the title `Gate-<RUN>-heliograph`, `isPublic` false, an `updatedAt` string and no `category` key, because that column is empty; `facets` holds the arrays `category`, `researchType` and `status`.   `exercises: TOOL-003, TOOL-002, EMB-002`
13. Run `rpc() { curl -s -X POST "$DOOR" -H "Authorization: Bearer $1" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$2\",\"arguments\":$3}}"; }` and then `for a in search search_knowledge_base; do rpc $KEY_R $a '{"query":"zq'$RUN'","limit":50}'; echo; done` — each of the 2 answers contains `zq<RUN>` and `hybrid`, and neither contains `not found`.   `exercises: TOOL-003, EMB-002`
14. Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query=zq$RUN --tool-arg scope=documents --tool-arg 'filters={"category":"category-no-document-carries"}'` — `totalResults` is 0, `results` is empty, and `facets` is present.   `exercises: TOOL-003, EMB-001`
15. Run `door $KEY_A tools/call --tool-name store_document --tool-arg title=Gate-$RUN-sourdough --tool-arg content="Feed a sourdough starter twice a day with equal weights of flour and water. Marker zb$RUN."` — the result names a second `documentId`; keep it with `export DECOY=<the documentId value>`. This document exists only so the next steps can compare rank: search by meaning returns every document it holds, so finding one proves nothing alone.   `exercises: TOOL-003, EMB-001`
16. Run `door $KEY_R tools/call --tool-name search_fts --tool-arg query="signalling across long distances with reflected sunlight"` — `totalResults` is 0: no document holds all of those words together, so a keyword match cannot be what finds the saved document.   `exercises: TOOL-003`
17. Run `door $KEY_R tools/call --tool-name get_document --tool-arg documentId=$DOC | python3 -c 'import json,re,sys; d=json.load(sys.stdin)["structuredContent"]; w=lambda t:set(re.findall(r"[a-z0-9]+",t.lower())); print(sorted(w(d["title"]+" "+d["content"]) & w("signalling across long distances with reflected sunlight")))'` — prints `[]`: the query shares no word with the saved title or body.   `exercises: TOOL-003`
18. Run `for i in $(seq 1 20); do door $KEY_R tools/call --tool-name hybrid_search --tool-arg query="signalling across long distances with reflected sunlight" --tool-arg scope=documents --tool-arg limit=100 | python3 -c 'import json,sys; ids=[r.get("documentId") for r in json.load(sys.stdin)["structuredContent"]["results"]]; sys.exit(0 if sys.argv[1] in ids and sys.argv[2] in ids and ids.index(sys.argv[1])<ids.index(sys.argv[2]) else 1)' "$DOC" "$DECOY" && { echo found; break; }; sleep 15; done` — prints `found` within the 20 tries (5 minutes): `hybrid_search` returned the saved document for a query that shares no word with it, ranked above the sourdough document.   `exercises: TOOL-003, EMB-001, EMB-002`
19. Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query="bread fermentation using wild yeast" --tool-arg scope=documents --tool-arg limit=100 | python3 -c 'import json,sys; ids=[r.get("documentId") for r in json.load(sys.stdin)["structuredContent"]["results"]]; print(ids.index(sys.argv[1])<ids.index(sys.argv[2]))' "$DECOY" "$DOC"` — prints `True`: for a query about bread the sourdough document ranks above the saved one, so the order comes from meaning.   `exercises: TOOL-003, EMB-001, EMB-002`
20. Run `door $KEY_R tools/call --tool-name search_vector --tool-arg 'embedding=[0.1,0.2,0.3]'` — `isError` is true with code `EMBEDDING_SPACE_MISMATCH`, and the message names the live space `cf-bge-large-en-v1.5`.   `exercises: TOOL-004, EMB-002`
21. Run `export FOREIGN=$(python3 -c 'print([0.001]*1024)')` and then `door $KEY_R tools/call --tool-name search_vector --tool-arg "embedding=$FOREIGN" --tool-arg embeddingSpaceId=qwen3-embedding-1024` — `isError` is true with code `EMBEDDING_SPACE_MISMATCH`, naming `qwen3-embedding-1024`: a vector of the right length from another space is refused.   `exercises: TOOL-004`
22. Run `door $KEY_R tools/call --tool-name search_vector --tool-arg 'embedding=[0.1,0.2,0.3]' --tool-arg embeddingSpaceId=cf-bge-large-en-v1.5` — `isError` is true with code `EMBEDDING_DIMENSION_MISMATCH`, naming `1024` and `3`.   `exercises: TOOL-004, EMB-002`
23. Run `export VEC=$(pnpm -s -C packages/archive exec wrangler vectorize get-vectors holocron-archive-passages-preview --ids $PASSAGE | python3 -c 'import json,sys; t=sys.stdin.read(); print(json.dumps(json.loads(t[t.index("[\n"):])[0]["values"]))')` from the repository root and then `door $KEY_R tools/call --tool-name search_vector --tool-arg "embedding=$VEC" --tool-arg embeddingSpaceId=cf-bge-large-en-v1.5 --tool-arg limit=3` — the first row's `_id` equals `$PASSAGE`, its `title` reads `Document: Gate-<RUN>-heliograph | Passage 1/1`, its `content` contains `Cape Sorrel`, and its `score` is above 0.99.   `exercises: TOOL-004, TOOL-002, EMB-001, EMB-002`
24. Run `door $KEY_E tools/call --tool-name update_document --tool-arg documentId=$DOC --tool-arg title=Gate-$RUN-retitled` — `updated` is true, `embeddingStatus` is `complete`, `pendingEmbeddingCount` is 0 and `embeddingJobId` is null: a new title needs no new vectors.   `exercises: TOOL-002, EMB-002`
25. Run `door $KEY_E tools/call --tool-name update_document --tool-arg documentId=$DOC --tool-arg title=Gate-$RUN-edited --tool-arg content="An edited note about the relay. Marker zu$RUN."` — `documentId` equals `$DOC`, `updated` is true, `embeddingStatus` is `pending`, `pendingEmbeddingCount` is at least 1 and `embeddingJobId` is a string.   `exercises: TOOL-002, EMB-001`
26. Run `door $KEY_R tools/call --tool-name get_document --tool-arg documentId=$DOC` — the title reads `Gate-<RUN>-edited`, the content begins `An edited note`, and `writer` still reads `s2-agent-<RUN>`, not `s2-editor-<RUN>`.   `exercises: TOOL-002`
27. Run `for m in zq$RUN zu$RUN; do door $KEY_R tools/call --tool-name search_fts --tool-arg query=$m | python3 -c 'import json,sys; print(json.load(sys.stdin)["structuredContent"]["totalResults"])'; done` — prints `0` for the old marker, then `1` for the new one.   `exercises: TOOL-002`
28. Run `door $KEY_A tools/call --tool-name share_document --tool-arg documentId=$DOC` — `structuredContent` holds `documentId` equal to `$DOC`, `isPublic` true, a non-empty `shareToken`, and a `shareUrl` ending in `/d/` plus that token.   `exercises: TOOL-002`
29. Run `door $KEY_A tools/call --tool-name unshare_document --tool-arg documentId=$DOC` — `structuredContent` holds `documentId` equal to `$DOC` and `isPublic` false.   `exercises: TOOL-002`
30. Run `door $KEY_A tools/call --tool-name deep_research --tool-arg topic="How heliograph relays shaped colonial telegraph networks, run $RUN"` — the result holds a uuid `sessionId`, `status` `queued`, `mode` `depth`, `pollAfterMs` 1500, `estimatedMs` 120000 and `hiveLastSeen` null; keep the id with `export S1=<the sessionId value>`.   `exercises: TOOL-005, TOOL-002, EMB-001`
31. Run the same `door $KEY_A tools/call --tool-name deep_research --tool-arg topic="How heliograph relays shaped colonial telegraph networks, run $RUN"` again — `sessionId` equals `$S1` and `existing` is true: a retrying agent does not queue a second request.   `exercises: TOOL-005`
32. Run `door $KEY_A tools/call --tool-name deep_research_result --tool-arg sessionId=$S1` — `status` is `queued`, `terminal` is false, `mode` is `depth`, `progress.maxRounds` is 3, `nextPollAfterMs` is 1500 and `gate.reasonCode` is `in_progress`.   `exercises: TOOL-005, TOOL-002`
33. Run `door $KEY_A tools/call --tool-name quick_research --tool-arg topic="Cape Sorrel relay history $RUN"` — `status` is `queued`, `mode` is `quick`, `pollAfterMs` is 500 and `estimatedMs` is 180000; keep the id with `export S2=<the sessionId value>`.   `exercises: TOOL-005, TOOL-002`
34. Run `door $KEY_A tools/call --tool-name deep_research_control --tool-arg sessionId=$S2 --tool-arg action=steer --tool-arg note="prefer primary sources"` — `accepted` is true, `status` is `queued`, `replay` is false and `appliesAtRound` is 1.   `exercises: TOOL-006`
35. Run `door $KEY_A tools/call --tool-name deep_research_control --tool-arg sessionId=$S1 --tool-arg action=cancel` — `accepted` is true, `status` is `cancelled` and `replay` is false.   `exercises: TOOL-006, TOOL-002`
36. Run `door $KEY_A tools/call --tool-name deep_research_result --tool-arg sessionId=$S1` — `status` is `cancelled`, `terminal` is true, `stopReason` is `cancelled`, `partial` is true, `nextPollAfterMs` is 0 and `gate.reasonCode` is `cancelled`.   `exercises: TOOL-006`
37. Run `door $KEY_R tools/call --tool-name search_research --tool-arg query=heliograph` — `isError` is true with code `TOOL_MOVED`, and both the message and the action name `hybrid_search`.   `exercises: TOOL-001`
38. Run `door $KEY_R tools/call --tool-name get_research_session --tool-arg sessionId=$S1` — `isError` is true with code `TOOL_MOVED`; the action says to call `hybrid_search` with the session's topic, and names `deep_research_result` for a request left at this door.   `exercises: TOOL-001`
39. Run `for t in add_subscription remove_subscription list_subscriptions check_subscriptions get_subscription_content set_subscription_filter get_subscription_filters store_tool search_tools get_tool list_tools update_tool remove_tool shop_products get_shop_session get_shop_listings get_whats_new_report list_whats_new_reports start_assimilation approve_assimilation_plan reject_assimilation_plan get_assimilation_status cancel_assimilation steer_assimilation assimilate_creator get_creator_transcripts regenerate_transcript search_improvements get_improvement list_improvements add_improvement close_improvement set_improvement_status findRecommendations; do printf '%s ' "$t"; door $KEY_R tools/call --tool-name "$t" 2>/dev/null | python3 -c 'import json,sys; a=json.loads(json.load(sys.stdin)["content"][0]["text"]); print(a["code"], "will not return" in a["message"])'; done` — prints 34 lines, each reading `<tool name> TOOL_RETIRED True`: every retired name answers that it will not return, to a key that holds only `archive:read`.   `exercises: TOOL-001`
40. Run `for a in subscribe unsubscribe create_plan shop_search whats_new assimilate; do rpc $KEY_R $a '{}'; echo; done` — each of the 6 answers contains `TOOL_RETIRED` and `will not return`, and none contains `not found`.   `exercises: TOOL-001`
41. Run `door $KEY_R tools/call --tool-name add_subscription --tool-arg sourceType=youtube --tool-arg identifier=heliograph-$RUN` — `isError` is true with code `TOOL_RETIRED`, naming `add_subscription`: a real pre-split call gets the same answer, not `KEY_SCOPE_MISSING`.   `exercises: TOOL-001`
42. Run `rpc $KEY_R no_such_tool_$RUN '{}'` — the answer contains `Tool no_such_tool_<RUN> not found` and does not contain `TOOL_RETIRED`: only names that really existed answer as retired.   `exercises: TOOL-001`
43. First contact — in the terminal you used for step 3, on this Mac as it is, read the tool names your own agents are given today and ask the cloud door about each one. Nothing here writes: the cloud door is called with the read-only key, and no tool name is called with arguments. Run `export MINE=$(python3 -c 'import json,os;print(json.load(open(os.path.expanduser("~/.claude.json")))["mcpServers"]["holocron"]["url"])')`, then `export MYKEY=$(python3 -c 'import json,os;print(json.load(open(os.path.expanduser("~/.claude.json")))["mcpServers"]["holocron"]["headers"]["Authorization"].split()[1])')`, then `export NAMES=$(npx -y @modelcontextprotocol/inspector@2.2.0 --cli "$MINE" --transport http --header "Authorization: Bearer $MYKEY" --method tools/list | python3 -c 'import json,sys;print("\n".join(t["name"] for t in json.load(sys.stdin)["tools"]))')`, then `for t in $(echo "$NAMES"); do door $KEY_R tools/call --tool-name "$t" 2>&1 | python3 -c 'import sys;b=sys.stdin.read();print("not-found" if "tool_not_found" in b or "-32602: Tool" in b else "TOOL_RETIRED" if "TOOL_RETIRED" in b else "TOOL_MOVED" if "TOOL_MOVED" in b else "answers")'; done | sort | uniq -c`. Promise (UC-RETR-02): "Every tool name an agent could call before the split still works at the archive's door, answers where it went, or answers plainly that it is gone. Covers FR-29." You see three counts and no `not-found` line: 13 `answers`, 2 `TOOL_MOVED` and 34 `TOOL_RETIRED`. Every one of the 49 names the holocron server on this Mac gives your agents reaches the cloud door and gets a real answer. Your key is never printed.   `exercises: TOOL-001, TOOL-002, TOOL-007`

#### Tasks

| ID | Title | Agent | Points | Wave |
| ---- | ------- | ------- | -------- | ------ |
| EMB-001 | Provision the preview Vectorize index with metadata indexes, the AI and VECTORIZE bindings, the minute cron, and migration 0003 for embedding and research tables | cloudflare-workers-implementer | 5 | A |
| TOOL-001 | A tool that moved or retired answers by name at the door | mcp-implementer | 3 | A |
| EMB-002 | Embed every saved document through a D1-owned retry worker, started at save time and by cron, and expose the query helpers the door compiles against | cloudflare-workers-implementer | 8 | B |
| TOOL-002 | Every surviving tool answers by its pre-split name in the pre-split shape, `update_document` included | mcp-implementer | 5 | B |
| TOOL-005 | `deep_research` and `quick_research` leave a request at the archive and `deep_research_result` reads it back | mcp-implementer | 3 | B |
| TOOL-003 | `hybrid_search` finds a saved document by meaning, in the pre-split shape, with its two aliases | mcp-implementer | 5 | C |
| TOOL-004 | `search_vector` queries a matching embedding space and refuses any other by name | mcp-implementer | 3 | C |
| TOOL-006 | `deep_research_control` cancels or steers a queued request at once | mcp-implementer | 3 | C |
| TOOL-007 | Deploy the full catalog to the preview door and pass reference flow 2 live, retired-tool leg included | mcp-implementer | 3 | D |

**Waves:** A(2) → B(3) → C(3) → D(1) — 4 waves over 9 tasks (≈2.2 at once)

**Dark tasks:** none

**Next Sprint Tasks:**

Generated by /kb-sprint-tasks-plan on 2026-11-02

- TASK-EMB-001.md
- TASK-TOOL-001.md
- TASK-EMB-002.md
- TASK-TOOL-002.md
- TASK-TOOL-005.md
- TASK-TOOL-003.md
- TASK-TOOL-004.md
- TASK-TOOL-006.md
- TASK-TOOL-007.md

#### Open Prerequisites

- Real-service gate: the embedding provider. Meaning search here must run on the real remote provider; a recorded vector does not close it.
- The provider is pinned before the index exists, because Vectorize fixes dimension and metric at creation.
- Owner ruling: 04-api-design.md does not classify `assimilate_creator`, `get_creator_transcripts` and `regenerate_transcript`. The owner confirmed on 2026-11-02: all three are retired with the audio-transcripts workload.

#### PRD Coverage

- 09-uc-retr.md
- UC-RETR-02
- T-RETR-004
- T-RETR-005
- T-RETR-006
- J-AGENT-ARCHIVE
- 04-api-design.md (Tool contracts, Breaking changes)
- 03-data-schema.md (research_requests, embedding_jobs, Vectorize)
- 00-planning-defaults.md (Embedding readiness, Embedding identity)
- CAP-EMBD-01
- remediation-ledger.md (CHG-003, CHG-013, CHG-015)

#### Capability Coverage

- CAP-EMBD-01: save to findable on the preview stack: intent committed with content, retry worker owns completion, a stale revision cannot replace current vectors, search_vector refuses a foreign or missing space by name; the production proof is Sprint 09 and the bulk re-embed is Sprint 04

---

### Sprint 03: Fulcrum runs on its own
<a id="sprint-03-fulcrum-runs-on-its-own"></a>

**Sequence:** 3
**Timeline:** Phase 3
**Fidelity:** committed
**Proposed by:** `mastra-planner` · `mcp-planner` (re-planned 2026-11-04 after the owner's answers; see `.git/kb-run-prd/archive-fulcrum-split/sprint-03-fulcrum-runs-on-its-own/owner-answers.md`)
**Milestone:** —

#### Human Testing Gate

**Gate:** With `HOLO_HIVE_HOST=kamino` and the archive door address dead at `http://127.0.0.1:9/mcp`, one Fulcrum research run finishing on the hive host's survivor-only database shows in `holo hive deliveries --json` on the operator's machine as `"waiting": 1` with reason `ARCHIVE_UNREACHABLE`, `"host": "kamino"` and a `served_by` list naming only `inference1` or `inference2`, and that same waiting delivery, under the same `deliveryId`, survives a `holo hive stop`, a release and a `holo hive start` while the hive process holds no listening socket and the host's own router keeps answering its three roles.
**Entrypoint:** operator CLI `holo` on the operator's machine: `holo hive start`, `holo hive stop`, `holo hive status --json`, `holo hive deliveries --json`, `holo hive run` (PRD product surface 4). Every command reads `HOLO_HIVE_HOST` and acts on that one named machine through Herdr — `hc exec --on <host>`, `hc file read|write|edit --on <host>` — never on a machine named in source. `HOLO_HIVE_HOST=local` acts in-process, for the host itself and for test lanes. Unset, every verb answers `host_not_set` and contacts nothing.
**Shape:** product
**Before:** Observed 2026-11-04 at holocron `8d5ae5f56` and on `kamino` over Herdr. On the operator's Mac, `holo hive status --json` — with `HOLO_HIVE_HOST` set or unset — prints `unknown command: hive` plus the usage listing and exits 2; no file under `packages/`, `scripts/` or `bin/` reads `HOLO_HIVE_HOST`, `packages/platform/src/hive/` does not exist, and there is no `scripts/hive-*.sh`. The hive host `kamino` is Linux x86_64 (user `dev`, 190 GB free) with Docker 29.9.2 and bun 1.4.2, and holds no pnpm, no litellm, no `~/.fleet/config.json`, no `~/.config/fleet/router.env`, no `~/fulcrum`, no `fulcrum-hive*` container and no fulcrum unit under `~/.config/systemd/user`; nothing listens on 4111, 4545, 4546 or 5433; `launchd`/`launchctl` do not exist on it. No hive, no survivor copy, no outbox and no delivery exists on any machine.
**Demonstrates:** UC-HIVE-01
**Proves (ACs):** UC-HIVE-01: AC-1, AC-2, AC-3, AC-4
**Forecast:** ~1.9 d (4 waves × 0.5 d/wave, default) · horizon 3 d · fits

**First integrated demonstration:** Real start: `kamino` prepared with a Postgres 18 + pgvector container on `127.0.0.1:5433`, the hive home, and the hive's own keyed router on `127.0.0.1:4546` whose three roles are served by the two minis → product action: `HOLO_HIVE_HOST=kamino holo hive start`, then one research topic with the archive door address dead → observed: `holo hive deliveries --json` shows one waiting delivery with `ARCHIVE_UNREACHABLE`, `"host": "kamino"`, and only the two minis in `served_by`, and it survives a stop, a release and a start. Needs Herdr reachable to the host, the host's own router, and the minis' model servers (`inference1:8003`, `inference2:8003`). Smallest prerequisite group: the survivor migration set and the prepared host with its router. Proof and repair: mastra-implementer for the hive and CLI, mcp-implementer for the delivery loop.

**Owner questions (answer before the sprint starts):** none — every question this sprint had was answered on 2026-11-04 (machine window: none needed, the host is a Herdr device; the leftover-stack retirement, a password-free `sudo` rule and a production-database copy: all withdrawn; delivery retry timing: decided).

**Test Steps:** *(26 — each runnable by a stranger verbatim; step 26 is first contact)*

1. On the operator's Mac, run `hc exec --on kamino -- sh -c '. ~/.config/fleet/router.env; curl -s -H "Authorization: Bearer $FLEET_ROUTER_MASTER_KEY" http://127.0.0.1:4546/model/info' | python3 -c 'import json,sys; print(sorted({(r["model_name"], r["litellm_params"]["api_base"]) for r in json.load(sys.stdin)["data"]}))'` — one line, exactly `[('convergent', 'http://inference1.tail011a51.ts.net:8003/v1'), ('convergent', 'http://inference2.tail011a51.ts.net:8003/v1'), ('divergent', 'http://inference1.tail011a51.ts.net:8003/v1'), ('divergent', 'http://inference2.tail011a51.ts.net:8003/v1'), ('embed', 'http://inference1.tail011a51.ts.net:8003/v1'), ('embed', 'http://inference2.tail011a51.ts.net:8003/v1')]`. The hive's own router on the host serves exactly its three roles, each from the two minis, never from the laptop, the archive device or a program on the host. The key is read by the host's own shell and never printed.   `exercises: HIVE-002, HIVE-010`
2. Run `hc exec --on kamino --timeout 600 -- sh -c '. ~/.config/fleet/router.env; curl -s -m 300 -D - -o /dev/null -H "Authorization: Bearer $FLEET_ROUTER_MASTER_KEY" -H "Content-Type: application/json" -d "{\"model\":\"divergent\",\"messages\":[{\"role\":\"user\",\"content\":\"Name the largest planet in one word.\"}],\"max_tokens\":32}" http://127.0.0.1:4546/v1/chat/completions' | grep -i -E '^HTTP/|^x-litellm-model-api-base'` — two lines: `HTTP/1.1 200 OK`, then either `x-litellm-model-api-base: http://inference1.tail011a51.ts.net:8003/v1` or `x-litellm-model-api-base: http://inference2.tail011a51.ts.net:8003/v1`.   `exercises: HIVE-002, HIVE-010`
3. Run `hc exec --on kamino -- docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -Atc "select to_regclass('public.documents') is null and to_regclass('public.etl_stage') is null and to_regclass('public.convex_id_map') is null, (select count(*) from sources) > 0, (select count(*) from hive_survivor_copy) = 1, (select count(*) from passages where embedding is not null) > 0, (select count(*) from hive_delivery_outbox)"` — one line `t|t|t|t|0`.   `exercises: HIVE-001, HIVE-002, HIVE-009`
4. In one terminal define and run `hs() { HOLO_HIVE_HOST=kamino holo hive status --json | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["host"], d["state"], "pid=%s" % d["pid"], d["router"]["state"], sorted(k for k,v in d["router"]["roles"].items() if v))'; }; hs` — one line `kamino stopped pid=None ready ['convergent', 'divergent', 'embed']`.   `exercises: HIVE-007, HIVE-010, HIVE-002`
5. Run `HOLO_HIVE_HOST=kamino holo hive start` — one line `started hive on kamino (pid <N>, version <V>)`. Write the pid down as `<N>`.   `exercises: HIVE-008, HIVE-002`
6. Run `hs` — one line `kamino idle pid=<the N from step 5> ready ['convergent', 'divergent', 'embed']`.   `exercises: HIVE-007, HIVE-008`
7. Run `HOLO_HIVE_HOST=kamino holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?' | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["host"], d["status"], len(d["localRunId"]), len(d["deliveryId"]))'` — first, on stderr, `holo hive: run <localRunId> started on kamino; waiting for it to finish (Ctrl-C stops the waiting, not the run)`; then, within 25 minutes, one line `kamino finished 36 36`.   `exercises: HIVE-006, HIVE-005, HIVE-007, HIVE-002`
8. Run `hd() { HOLO_HIVE_HOST=kamino holo hive deliveries --json | python3 -c 'import json,sys; d=json.load(sys.stdin); w=[x for x in d["deliveries"] if x["status"]=="waiting"]; print(d["host"], "waiting=%d" % d["waiting"], " ".join(sorted({x["reason"] for x in w})), "served_by_ok=%s" % all(x["served_by"] and set(x["served_by"]) <= {"inference1","inference2"} for x in w), " ".join(x["deliveryId"] for x in w))'; }; hd | tee /tmp/hive-gate-before.txt` — one line `kamino waiting=1 ARCHIVE_UNREACHABLE served_by_ok=True <a 36-character deliveryId>`. Write that deliveryId down as `<D>`.   `exercises: HIVE-006, HIVE-005, HIVE-007, DLV-001`
9. Run `hc exec --on kamino -- docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -Atc "select count(*), min(status), min(reason), count(archive_document_id) from hive_delivery_outbox"` — one line `1|waiting|ARCHIVE_UNREACHABLE|0`.   `exercises: HIVE-001, HIVE-006, DLV-001`
10. Run `ha() { HOLO_HIVE_HOST=kamino holo hive deliveries --json | python3 -c 'import json,sys; x=json.load(sys.stdin)["deliveries"][0]; print(x["deliveryId"], x["reason"], x["attempts"])'; }; ha; sleep 180; ha` — two lines, each `<D> ARCHIVE_UNREACHABLE <a number>`, the second number larger.   `exercises: DLV-001, HIVE-007`
11. Run `hc exec --on kamino -- docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -Atc "select attempts || '|' || (round(extract(epoch from (next_attempt_at - last_attempt_at)))::int)::text from hive_delivery_outbox"` — one line, and it is one of `1|30`, `2|60`, `3|120`, `4|300`, `5|900`, or `<n>|1800` for any `n` of 6 or more.   `exercises: DLV-001, HIVE-001`
12. Run `pid=$(HOLO_HIVE_HOST=kamino holo hive status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["pid"])'); echo "pid=$pid"; hc exec --on kamino -- sh -c "lsof -nP -a -p $pid -iTCP -sTCP:LISTEN | wc -l | tr -d ' '"` — `pid=<the N from step 5>`, then `0`.   `exercises: HIVE-006, HIVE-008`
13. Run `for c in 'status --json' 'deliveries --json' start stop; do out=$(env -u HOLO_HIVE_HOST holo hive $c 2>&1); rc=$?; echo "$c rc=$rc host_not_set=$(grep -q host_not_set <<<"$out" && echo yes || echo no) names_setting=$(grep -q HOLO_HIVE_HOST <<<"$out" && echo yes || echo no) counts=$(grep -q -E '"(waiting|failed)"' <<<"$out" && echo yes || echo no)"; done` — four lines, in order `status --json rc=2 host_not_set=yes names_setting=yes counts=no`, `deliveries --json rc=2 host_not_set=yes names_setting=yes counts=no`, `start rc=2 host_not_set=yes names_setting=yes counts=no`, `stop rc=2 host_not_set=yes names_setting=yes counts=no`.   `exercises: HIVE-007`
14. Run `hs; echo "step12 pid=$pid"; hd | diff - /tmp/hive-gate-before.txt && echo same` — `kamino idle pid=<the N from step 5> ready ['convergent', 'divergent', 'embed']`, then `step12 pid=<the same N>`, then `same`.   `exercises: HIVE-007, HIVE-008, HIVE-005`
15. Run `HOLO_HIVE_HOST=kamino holo hive stop && hs` — one line `stopped hive on kamino; the unit is disabled until holo hive start`, then `kamino stopped pid=None ready ['convergent', 'divergent', 'embed']`.   `exercises: HIVE-008, HIVE-007`
16. Run `cd ~/Projects/holocron && HOLO_HIVE_HOST=kamino bash scripts/hive-release.sh --id "$(git rev-parse --short HEAD)-u1" && hs` — one line `released <short sha>-u1 to kamino`, then `kamino stopped pid=None ready ['convergent', 'divergent', 'embed']`.   `exercises: HIVE-002, HIVE-008`
17. Run `HOLO_HIVE_HOST=kamino holo hive start && HOLO_HIVE_HOST=kamino holo hive status --json | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["state"], d["version"])'` — one line `started hive on kamino (pid <N2>, version <short sha>-u1)`, then `idle <short sha>-u1`. Write the pid down as `<N2>`.   `exercises: HIVE-008, HIVE-002`
18. Run `hd | diff - /tmp/hive-gate-before.txt && echo same` — `same`.   `exercises: HIVE-006, HIVE-007, DLV-001, HIVE-005`
19. Run `pid2=$(HOLO_HIVE_HOST=kamino holo hive status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["pid"])'); echo "pid2=$pid2"; hc exec --on kamino -- sh -c "lsof -nP -a -p $pid2 -iTCP -sTCP:LISTEN | wc -l | tr -d ' '"` — `pid2=<the N2 from step 17>`, then `0`.   `exercises: HIVE-006, HIVE-008`
20. Run `hc exec --on kamino -- sh -c "kill -9 <the N2 from step 17> && echo killed"` — one line `killed`.   `exercises: HIVE-008`
21. Run `for i in $(seq 12); do hs | grep -q ' idle ' && break; sleep 5; done; hs` — within 60 seconds, `kamino idle pid=<a number different from N2> ready ['convergent', 'divergent', 'embed']`; an interim `down` is fine and `stopped` is a failure.   `exercises: HIVE-008, HIVE-007`
22. Run `HOLO_HIVE_HOST=kamino holo hive stop` — one line `stopped hive on kamino; the unit is disabled until holo hive start`.   `exercises: HIVE-008`
23. Run `sleep 20; hs` — `kamino stopped pid=None ready ['convergent', 'divergent', 'embed']`, and the pid stays absent because the unit is disabled.   `exercises: HIVE-008, HIVE-007`
24. Run `HOLO_HIVE_HOST=kamino holo hive stop` — one line `hive already stopped on kamino; nothing changed`, exit 0.   `exercises: HIVE-008`
25. Run `HOLO_HIVE_HOST=kamino holo hive start` — one line `started hive on kamino (pid <N3>, version <short sha>-u1)`.   `exercises: HIVE-008, HIVE-002`
26. **First contact** — on this Mac as it is, open a new Terminal window (your own login shell, PATH and profile; nothing exported by the steps above) and run `HOLO_HIVE_HOST=kamino holo hive deliveries --json | python3 -m json.tool | grep -E '"(host|waiting|reason|served_by|deliveryId)"' -A2`, then `env -u HOLO_HIVE_HOST holo hive status --json; echo "exit=$?"`. Both commands only read; nothing on this Mac, on the host or on the minis changes. Promise (UC-HIVE-01): "Fulcrum is its own product: it finishes research with the archive unreachable, starts every exchange itself, and is started and stopped with `holo hive start` and `holo hive stop` without touching the archive. Finished research commits locally with its outbox entry. The hive, its database, and its model router run together on one host, `inference1` for now, and neither the laptop nor the holocron device is in its path. Which machine is the host, and which machines serve its models, is configuration. The rules are in [Planning defaults](./11-technical-requirements/00-planning-defaults.md). Covers FR-16." From the first command you see `"host": "kamino"`, `"waiting": 1`, a `"reason"` of `ARCHIVE_UNREACHABLE`, a `"served_by"` list holding only `inference1` and/or `inference2`, and the `"deliveryId"` you saved in step 8. From the second, because your profile does not set the host, you see the stderr line `holo hive: host_not_set: HOLO_HIVE_HOST is not set, so no machine was contacted. Set it to the name of the hive's host as hc machine ls lists it, or to local on the host itself.`, the stdout `{"error": "host_not_set", "setting": "HOLO_HIVE_HOST"}`, and `exit=2`. The host the promise names is now a setting; the value this sprint uses is `kamino`.   `exercises: HIVE-007, HIVE-006, HIVE-005, DLV-001`

**Dark tasks:** HIVE-004 (5 pts) — A test harness has no behaviour a person can watch: it builds and removes the private hive world — home, database, seeded corpus, private systemd user unit — that every other hive flow test runs in, and its own test proves it on the real host, including that nothing of the world survives a SIGINT to the process group that opened it.

**Inherited obligations (removed from this sprint, each with a named inheritor; nothing is weakened or silently dropped):**

| Inherited item | From | Named inheritor | Why that sprint |
|---|---|---|---|
| HIVE-008 AC-2 — a stop holds through a reboot of the host | OBL-HIVE01-4/1 | **Sprint 06** (re-pointed 2026-11-11: the hive's first sprint on `inference1`, where its launch job is written; Sprint 16's J-DECOMMISSION replays it) | It already asks *"When may `inference1` be rebooted twice for the decommission journey, once after `holo hive stop` and once with the hive running?"*, and J-DECOMMISSION proves exactly this pair. A real reboot needs a password this sprint was refused. |
| HIVE-008 AC-3 — a reboot brings a running hive back by itself with its waiting delivery | OBL-HIVE01-4/1 | **Sprint 06** (re-pointed 2026-11-11) | Same two reboots as above. This sprint proves only the crash half (AC-1, AC-4) plus a stop whose unit is left disabled. |
| HIVE-008 AC-6 — an unreachable host is named, the commands fail, and no counts are shown | OBL-HIVE04-1/1 | **Sprint 13** | Sprint 13 owns J-HIVE-STATUS and its owner question already asks for the host cut off from the laptop for a short window, offering to reuse Sprint 03's arrangement. This sprint builds and reviews the naming and the failure table; the real cut is Sprint 13's. |
| HIVE-003 — retire the leftover Holocron stack on `inference1` | CAP-HOST-01 (host readiness) | **Sprint 06** (it returned to the hive's path on 2026-11-11, when the owner put the hive back on `inference1`; PRD risk 25) | Its one capability — nothing but the host's own router answers a hive call — holds by construction on `kamino`: zero `holocron-*` jobs and nothing listening on 4111, 5432, 5433, 4545 or 4546. Nothing is deleted anywhere. |
| FLEET-001, ROLE-001, ROLE-003, ROLE-004 (31 pts) | OBL-HIVE01-5/1, OBL-HIVE01-7/1 | **Sprint 06** for FLEET-001 and ROLE-003's slice that makes the pool serve the hive's three roles; ROLE-001, ROLE-004 and the rest of ROLE-003 **dropped from this PRD** by the owner on 2026-11-11 | It owns add-a-machine-by-configuration and the host move, and its own owner question already asks for the fleet window these four need. Moved, not dropped. |

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|
| OBL-HIVE01-1/1 | `3c37a9bc8:06-uc-hive.md`: "Fulcrum can complete a research run with the archive unreachable, needing the archive only for the final delivery" | The operator, whose research must keep going when the cloud archive is down | A research run finishes on the owner's machines while the archive cannot be reached, and its result waits there for delivery. | An archive outage costs the research itself: the run fails, or its finished result is lost. | With the archive unreachable, a run fails, or finishes with no waiting delivery visible from the operator's command line, or loses that delivery across a hive restart. | integrated | The finished result and its delivery entry survive hive restarts; one delivery identity per finished run, kept across retries | candidate |
| OBL-HIVE01-2/1 | `3c37a9bc8:06-uc-hive.md`: "Fulcrum can initiate every exchange itself, with the archive never reaching into the owner's machines" | The owner, whose home machines stay closed to the cloud | The hive dials out for everything; nothing on the host listens for the archive. | The owner's machines become reachable from the internet, so a compromised archive can reach into them. | The archive opens a connection into the host during a run, or the hive needs an inbound port to work. | integrated | Outbound delivery retries keep working | candidate |
| OBL-HIVE01-3/1 | `3c37a9bc8:06-uc-hive.md`: "Operator can start, stop, and update Fulcrum without changing anything in the archive" | The operator, maintaining the hive without touching the archive readers use | Starting, stopping, and updating the hive needs no archive deploy, setting, or key change. | Routine hive maintenance forces an archive change, which risks breaking reading and sharing for everyone. | Stopping, updating, or starting the hive requires an archive deploy, a setting change, or a key change. | integrated | Waiting deliveries stay waiting across the stop and start; the archive is untouched by every step | candidate |
| OBL-HIVE01-4/1 | `3c37a9bc8:12-e2e-testing-criteria.md`: "Operator stops Fulcrum with `holo hive stop`, and it stays stopped through a reboot of its host until `holo hive start`." | The operator, who stops the hive on purpose for maintenance or a move | A stop lasts until the operator starts the hive again, even through a crash or a reboot of the host. | A hive the operator stopped comes back on its own after a power cut and runs or delivers when he meant it off. | After a stop and a reboot of the host, a hive process runs without the operator starting it. | integrated | Without a stop, a crash still brings the hive back with no person starting it; the router keeps answering whether or not the hive was stopped | partial — crash half proved here (HIVE-008 AC-1, AC-4); reboot half **deferred to Sprint 06** |
| OBL-HIVE01-5/1 | `3c37a9bc8:06-uc-hive.md`: "Fulcrum can complete a research run with the laptop and the holocron device out of its path, using only the router on its host and the machines in that router's pool" | The owner, who closes his laptop and retires the old device | Every model call a run makes is served by a machine in the host router's pool, never by the laptop, the device, or another program on the host. | Research silently depends on the laptop or the device, or a different role answers in place of a missing one. | A model call during a run is served by the laptop, the device, or a process that is not the host's router. | integrated | The serving machine is still recorded for every call; failure wording names the role, never a router address | candidate |
| OBL-HIVE04-1/1 | `3c37a9bc8:12-e2e-testing-criteria.md`: "Operator asks the command line for the hive's state while its host is unreachable and reads the host named, with no counts." | The operator, checking on finished research from his own machine | When the host cannot be reached, the command line says so, names the host, and fails instead of reporting counts. | A silent host reads as an idle hive with nothing waiting, so the operator stops looking for research that is stuck on it. | With the host unreachable, a hive command succeeds, prints any waiting or failed count, or does not name the host. | task | Once the host answers again, the same commands report the real waiting count | built and reviewed here; cut-host proof **deferred to Sprint 13** |
| OBL-HIVE04-2/1 | `3c37a9bc8:12-e2e-testing-criteria.md`: "Operator runs the hive commands with no host configured and reads `host_not_set`." | The operator, on a machine where the hive's host has not been set | With no host configured, every hive command refuses by name and acts on no machine. | An unset setting quietly acts on the machine the command runs on. | With no host configured, a hive command prints counts, acts on a default machine, or starts or stops a hive. | task | The explicit local setting still acts on this machine | candidate |

#### Tasks

| ID | Title | Agent | Points | Wave |
|----|-------|-------|--------|------|
| HIVE-001 | Build the hive's survivor-only database from its own migrations | mastra-implementer | 5 | A |
| HIVE-002 | Prepare the hive's host — Postgres 18 + pgvector, its own router, and a release — driven over Herdr | mastra-implementer | 8 | A |
| HIVE-004 | Give every hive test its own private hive world on the hive's host | mastra-implementer | 5 | B |
| HIVE-006 | A research run finishes on the host's survivor database with the archive unreachable and waits there, committed, for delivery | mastra-implementer | 8 | C |
| HIVE-009 | The hive's host database holds the survivor tables, copied once from the host's own database with a recorded watermark | mastra-implementer | 5 | C |
| HIVE-010 | Read the hive's router from the host's fleet document and check its three roles with the key | mastra-implementer | 3 | B |
| HIVE-005 | Every model call a hive run makes goes to its host's own router by role and names the pool machine that served it | mastra-implementer | 8 | C |
| HIVE-007 | `holo hive` checks its host setting first, then reads the hive's state on that host through Herdr, and refuses by name with no counts when it cannot | mastra-implementer | 8 | C |
| DLV-001 | Retry a waiting delivery at the archive door on the hive's own clock, and record every attempt no archive answers as ARCHIVE_UNREACHABLE | mcp-implementer | 5 | D |
| HIVE-008 | `holo hive start` and `holo hive stop` act on the hive's systemd user unit on its host, and a stop holds until the operator starts it | mastra-implementer | 8 | D |
| FIX-HIVE-008-1 | Grade corpus evidence honestly so a hive research run can finish and be admitted | mastra-implementer | 8 | D |
| FIX-HIVE-006-1 | Grade an archive passage on its own recorded attestation so a hive research run finishes on the real corpus | mastra-implementer | 5 | D |
| FIX-HIVE-005-1 | Refuse a second run of a topic an earlier run holds, and repair three fixtures the replay found stale | mastra-implementer | 5 | D |
| FIX-HIVE-005-2 | Name an unaskable unit instead of a stopped hive, and make the refusal's printed remedy wait on the run it means | mastra-implementer | 3 | D |
| FIX-GATE-7-1 | Keep a template's identity free of the release it was compiled in, and let a release id be claimed again when no hive runs from it | mastra-implementer | 5 | D |

**Waves:** A(2) → B(2) → C(4) → D(2) — 4 waves over 10 tasks (≈2.5 at once) · 63 pts

**Next Sprint Tasks:** *(populated JIT when sprint becomes active by kb-sprint-tasks-plan)*

- TASK-HIVE-001.md
- TASK-HIVE-002.md
- TASK-HIVE-004.md
- TASK-HIVE-006.md
- TASK-HIVE-009.md
- TASK-HIVE-010.md
- TASK-HIVE-005.md
- TASK-HIVE-007.md
- TASK-DLV-001.md
- TASK-HIVE-008.md

#### PRD Coverage

- `06-uc-hive.md` · `UC-HIVE-01` · `T-HIVE-001` · `T-HIVE-002` · `T-HIVE-003` · `T-HIVE-018` · `T-HIVE-021` (hive half) · `T-HIVE-023` (built and proven here) · `T-HIVE-022` (built here; its cut-host proof is Sprint 13's)
- `00-planning-defaults.md` · `01-architecture-posture.md` · `02-system-components.md` · `03-data-schema.md` · `06-external-dependencies.md` · `08-technical-risks.md` (risk 26, risk 32) · `11-e2e-testing.md` · `remediation-ledger.md` (CHG-007, CHG-014, CHG-017)
- Moved out of this sprint's coverage: `J-DECOMMISSION`'s two reboots (first proven in Sprint 06, replayed in the whole journey in Sprint 16) and the leftover-stack retirement → Sprint 06; `J-HIVE-STATUS`'s cut-host leg → Sprint 13; the router's start-at-boot job and the live measurement of the hive's three roles → Sprint 06; the rest of the fleet-role live measurement was dropped from this PRD by the owner on 2026-11-11.

#### Capability Coverage

- **CAP-HOST-01** (run half): `HOLO_HIVE_HOST` over Herdr, the host's own keyed loopback router, the port from the host's fleet document, the role check on `/model/info`, a call into the pool, and the serving machine recorded from response headers; supervision through systemd user units; failure modes including host not set (T-HIVE-023) and host unreachable (T-HIVE-022). Moving the host and adding a machine belong to Sprint 19.
- **CAP-DELIV-01** (hive side, first hop and first failure mode): a finished run commits locally with its outbox entry; an unreachable archive leaves it waiting and retried under the same `deliveryId` on the owner's schedule; an HTTP redirect reads as `ARCHIVE_UNREACHABLE`, never as a delivery.
- **CAP-CUT-01**: the survivor proof that switching off the device database waits on — real offline research and restart recovery on the host's fresh database.
- Not claimed here: the router's start-at-boot job (CAP-HOST-01 pool half) and the live measurement of the hive's three roles → Sprint 06; measuring every other fleet role was dropped from this PRD by the owner on 2026-11-11.

---

### Sprint 04: Watch the move and know it worked
<a id="sprint-04-watch-the-move-and-know-it-worked"></a>

**Sequence:** 4
**Timeline:** Phase 4
**Fidelity:** committed
**Proposed by:** `mastra-planner` · `cloudflare-workers-planner` · `nextjs-planner` · `mcp-planner` (consulted; its record folded into MOVE-007 at fusion) · `frontend-designer` (consulted; no task)
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** On the rehearsal archive loaded from a restored production snapshot, the migration runner reports `move: done` only once every content type's source count equals its destination count (documents 1,886 or more — the snapshot's count from step 6; sources 1,869 or more; attachments 0 or more; file objects 1,155 or more — 503.5 MB (503,549,928 bytes); share tokens — the same number on both sides, taken from the snapshot (72 on 2026-11-04; the count from step 6 governs); passages 11,895 or more — the snapshot's count from step 6) and each of the operator's 25 known-answer meaning searches finds its known document, at least 20 with the same top document as the old system and one by a query whose words appear nowhere in the text.
**Entrypoint:** operator CLI — the migration runner (proposed `holo migrate inventory`, `holo migrate rehearse --dataset snapshot`, `holo migrate parity`; PRD product surface 4)
**Before:** Observed 2026-10-13: `./bin/holo migrate inventory` prints `unknown command: $args.command`. The only ETL in the repo is the retired Convex-to-Postgres path (`holo etl:run`), which targets Postgres and embeds through the local fleet. On the device `HOLO_BLOB_ROOT` reads as empty, so the 1,155 file objects cannot be inventoried, and three janitor jobs fire about 8,400 times an hour from a process nobody has named. At this sprint's position the intent is: the preview archive holds only door-created documents, so a known-answer search for one of the operator's real documents finds nothing, and no rehearsal stack exists to receive a copy.
**Demonstrates:** UC-MIGR-01
**Shape:** product
**Proves (ACs):** UC-MIGR-01: AC-1, AC-2, AC-3, AC-4, AC-5
**Forecast:** 5 waves × 0.25 d/wave = ~1.25 d · horizon 3 d · fits

**First integrated demonstration:** Real start: an empty rehearsal archive with its own D1, R2 and Vectorize, and a restored copy of the device's production database -> product action: the operator runs the migration runner's inventory, then the snapshot rehearsal, then parity -> observed: the inventory names what moves, what stays on purpose and what is unknown; then per-type source and destination counts side by side, and `move: done` only when every count matches and the known-answer searches find their documents. Needs Cloudflare D1, R2, Vectorize and Workers AI at corpus size, the restored snapshot, and the device's file bytes once blob discovery locates them. Smallest prerequisite group: blob discovery, scheduler identification, and the snapshot. Proof and repair: mastra-implementer for the runner's export and the two device investigations; cloudflare-workers-implementer for the import, re-embed and Vectorize hops. Revalidated at promotion. Proposed by: mastra-planner

**Owner questions (answer before the sprint starts):** see the two lines below and SPRINT.md.

**Approval:** "Commit this sprint?" and "Write task files?" were approved by the planner under the owner's delegation of 2026-11-04 ("just do your job"). The owner questions below are not answered by that delegation; the run asks them before it starts.
**Owner questions (answer before START):** Please write exactly 25 meaning searches whose right answer you know, in a small file `~/known-answers.json` on your Mac, shaped `[{"query": "the words you would type", "document": "the id or exact title of the document it should find"}]`. Include at least one search whose words appear nowhere in its document. How the runner judges them: a search is 'found' when its document is among the first 10 results on the new archive; it is 'found by meaning alone' when none of its words appear in that document's title or text and the new archive's word search finds no passage holding them. The move passes only when every search is found, at least 20 of 25 put the same document first as the old system does, and at least one is found by meaning alone. A title that matches no document, or two, is refused before anything runs, so the document's id (the last part of its library address) is safest. Two things to confirm: is 'among the first 10 results' the right depth for 'found' (the other choices are the first result only, or the first 5)? And may the file stay only on your Mac (the plan never copies it into the repository, so only you can run this check)? — needed by MOVE-007, MOVE-006; When will you run the full snapshot rehearsal, and may the copy of the old system's content live on this laptop at `~/holocron-snapshot`? It needs about 1 GB: the runner copies only the content tables (documents 46 MB, passages 232 MB, the rest smaller) and the 1,155 file objects' bytes (503.5 MB). The 114 GB of queue bookkeeping stays on the holocron host and is never copied. Walking the whole gate takes about two and a half hours, most of it waiting about 76 minutes while the new archive makes a search vector for every passage. — needed by MOVE-004; For the snapshot window, may you stop the old system's scheduler with `ssh holocron 'export PATH=/usr/local/bin:$PATH; docker stop holocron-production-scheduler-1'` and start it again with `docker start holocron-production-scheduler-1` a few minutes later? While it is stopped, the old system also pauses its hourly document-embedding backfill and its other scheduled jobs. And may the runner read the file bytes from the Docker volume `holocron-blobs` through a temporary read-only container (`docker run --rm -v holocron-blobs:/blobs:ro <an image already on the host>`)? It pulls nothing and writes nothing. — needed by MOVE-002, MOVE-003, MOVE-004; Before the production snapshot is taken, will you share at least one document that carries a figure? Today no document on the old system is linked to any of its 1,155 files (0 attachments), shared or not. (Sharing one adds a document and a share link, so the counts in steps 2, 6 and 25 and the gate's done-test read one higher; the numbers from the snapshot step 6 prints govern.) — needed by MOVE-004; The move's done-test says 'share tokens — the same number on both sides, taken from the snapshot'. On 2026-11-04 the old system held 72 shared links, all live, and none withdrawn-with-a-token, because the old system's 'stop sharing' wipes the token instead of keeping it marked withdrawn. The plan checks that every link in the snapshot reaches the new archive with the same address, the same document and the same live state, and that no link appears there that the old system does not hold (72 on both sides today). Should the done-test's number read 'the same number on both sides, taken from the snapshot' instead of 67? The only way to meet exactly 67 would be to withdraw 5 links people already hold. Note also that a link withdrawn before the move leaves no trace to carry, so 'withdrawn stays withdrawn' is checked as 'no link becomes live that was not live on the old system'. — needed by MOVE-006, SHR-001, LOAD-002; Chat history (137 conversations, 1,171 chat messages) and citations (164 claim-to-source links) are listed in the PRD as moving to the new archive, and the inventory test T-MIGR-001 names chat history as something that moves; this sprint's gate and inventory leave them behind instead. Three documents therefore state three positions: this plan leaves them behind, 12-e2e-testing-criteria.md's T-MIGR-001 lists chat history as moving, and the PRD's 03-data-schema also lists them as moving. This blocked the gate until answered; it was answered on 2026-11-05 (option 1 — leave them on the old system; see Owner answers below). The original choice was: (1) Leave them on the old system for now, as the plan is written: the inventory lists them under 'What stays behind on purpose' with the reason, the move verdict names them on a 'left on the old system' line without holding the move, every snapshot keeps a copy, and a later sprint must move them (or you drop them on purpose) before the old system is switched off. This changes the PRD and T-MIGR-001. (2) Move them now: one more task of about 5 points that adds the three tables to the new archive's database (a new table migration that preview and production must also take) and copies them; the inventory then lists them under 'What will move' and the verdict counts them. (3) Drop them on purpose now: accept that they are lost when the old system is switched off. The plan's recommendation is (1), because nothing this sprint shows you reads them and their only reader (the cockpit's chat history) does not exist yet, so a table added now may have to change. — needed by MOVE-001, MOVE-006, MOVE-011, LOAD-002; If meaning-search parity fails with the new archive's own embedding model, may the runner rebuild every search vector with OpenAI's `text-embedding-3-small` into a second index, and will you put an OpenAI API key in the shell of the machine that runs the rehearsal as `OPENAI_API_KEY`? The gate proves this rebuild once on purpose, by forcing the failure, and checks that the first index is left untouched. The key is not stored on the archive. — needed by LOAD-006; Does the `CLOUDFLARE_API_TOKEN` on the machine that runs the rehearsal carry Edit permission for D1, R2 and Vectorize on the account `d5110b1895ee190e145c0c8756f49879`? If not, which token should the runner use? — needed by LOAD-001, LOAD-002, LOAD-003, LOAD-004, LOAD-005, MOVE-011, MOVE-008

**Owner answers (recorded 2026-11-05 — the gate is no longer blocked):**

1. **Meaning searches.** The operator writes the 25 entries into `~/known-answers.json`. The file stays only on the operator's Mac; the plan never copies it into the repository.
2. **"Found" depth.** A document counts as found when it appears among the first 10 results. The separate "at least 20 of 25 same top document" clause tests ranking precision.
3. **File location.** Yes — the file stays on the operator's Mac only.
4. **Rehearsal timing and copy.** The full snapshot rehearsal runs when Sprint 04 starts. The copy lives at `~/holocron-snapshot` on the laptop (about 1 GB; the 114 GB of queue bookkeeping stays on the host).
5. **Scheduler stop and read-only blob access.** Yes to both, in a low-traffic window. The read-only Docker mount of `holocron-blobs` pulls nothing and writes nothing.
6. **Chat history and citations — LEFT ON THE OLD SYSTEM.** The operator chose option 1: leave them on the old system for now. The inventory lists them under "What stays behind on purpose"; the verdict names them on a "left on the old system" line without holding the move; every snapshot keeps a copy; a later sprint must move or drop them before the old system is switched off. This amends `03-data-schema.md` and T-MIGR-001. Reason: chat is dead (no messages since August), nothing this sprint reads them, and their only reader does not exist yet.
7. **No OpenAI — Cloudflare only (owner ruling 2026-11-09).** The OpenAI fallback above is **withdrawn**: Workers AI `bge-large-en-v1.5` 1024-d is the only embedding provider, no `OPENAI_API_KEY` is used, and gate step 31 below is withdrawn with it. A parity failure is remediated as a product defect in the same space.
8. **Cloudflare token permissions.** Confirmed — the token carries Edit permission for D1, R2 and Vectorize on account `d5110b1895ee190e145c0c8756f49879`.

**Carried by the lead (`mastra-planner`, fusion 2026-11-04):** The plan as written leaves chat history and citations on the old system this sprint (named in the inventory and the verdict), which departs from 03-data-schema.md and T-MIGR-001; owner question 6 asks before the run starts. Whichever way it is answered, a later sprint must move them, or the owner must drop them on purpose, before the old system is switched off (UC-MIGR-04): carry that to the roadmap. DEBT. Replace my earlier reason for `S01-caveat-KEY_REVOKED-action-text` with: 'MOVE-007 meets KEY_REVOKED and prints only its code plus its own next-step line (`holo clients issue <new name> --scopes archive:read --env <env>`); it never relays the door's action text, and its key names carry no space, so the re-issue hint the caveat describes never reaches the operator. The door's wording fix belongs to the door and `holo clients` owner.' Every other declined debt id stands as delivered. STANDING REVIEWER. security-reviewer for MOVE-005, MOVE-006 and SHR-001 (share tokens; the 8-character prefix rule) and MOVE-007 (the read key lives only in HOLO_ARCHIVE_KEY); each record's reviewer stays its suite's reviewer. APPROVALS. The owner delegated 'Commit this sprint?' and 'Write task files?' to the planner on 2026-11-04; the eight owner questions above are still asked before the run starts. SELF-CHECKS RUN. Trio resolver on all six re-proposed records; validate_scenario.py on the five FEATURE records; the round's consolidator, sprint_graph check and flow validator on a scratch copy of this round with this answer staged (results in my final message's fusion verdict; nothing in the project was written).


#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-MIGR01-1/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can read a plain inventory of what will move, what is left behind on purpose, and what is still unknown, before anything moves" | The operator, deciding whether the move is safe to start | Before anything moves, the runner states what will move, what stays behind on purpose, and what is still unknown. | The operator starts a move without knowing that some content is unlocated or deliberately left behind, and finds out after readers are sent to the new archive. | The inventory omits a content type, reports an unknown as if it were a known count, or appears only after copying has begun. | task | The migration runner on the operator CLI, before the snapshot rehearsal. | The inventory changes nothing on either side | candidate |
| OBL-MIGR01-2/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can see source and destination counts side by side for each content type after the copy" | The operator, checking that the copy is complete | After the copy, each content type's source and destination counts appear together. | A short copy goes unnoticed because the counts are never compared in one place. | A content type is missing from the comparison, or a count is shown for one side only. | integrated | The runner's parity report on the operator CLI after the rehearsal copy. | Counts are read from both live stores, not from the runner's own log; Imported documents keep no creation writer, so they read as written before the split | candidate |
| OBL-MIGR01-3/1 | `3c37a9bc8:08-uc-migr.md`: "System can hold the move as not-done while any count differs" | The operator, and every reader the switch will send to the new archive | The move cannot read as done while any content type's counts differ. | The operator switches readers to an archive that is missing documents, files, or links. | The move reads done while one content type's counts differ, or stays not-done without naming the type that differs. | integrated | The runner's done verdict that the switch waits on. | Once the difference is repaired, the move can reach done | candidate |
| OBL-MIGR01-4/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can run meaning searches he knows the answers to and see the known documents found on the new archive before the switch" | The operator, who relies on finding his documents by meaning | Meaning searches on the new archive find the documents the operator knows they should find, before the switch. | Meaning search looks healthy on counts but returns the wrong documents, and the operator learns it only after the switch. | A known-answer search on the new archive misses its known document, or the check runs against the old system instead of the new archive. | integrated | The parity check on the rehearsal archive, with searches the operator chose. | Lexical search keeps working while vectors are rebuilt | candidate |
| OBL-MIGR01-5/1 | `3c37a9bc8:08-uc-migr.md`: "System can re-create every search vector with the remote embedding service before the switch, so meaning search works from the first minute after cutover" | Every reader and agent searching by meaning after the switch | Every passage gets a fresh vector from the remote embedding service before the switch; no old vector is carried over. | Meaning search is empty or partial right after the cutover. | A migrated passage has no vector before the switch, a vector comes from the old local fleet, or meaning search fails for a query that shares no word with its document. | integrated | The runner's re-embed step on the rehearsal stack. | A parity failure rebuilds the whole corpus into a new index and leaves the first index untouched; Vectors land in the embedding space Sprint 02 pinned, so a search with the live space id keeps answering | candidate |
| OBL-MIGR01-6/1 | `3c37a9bc8:11-technical-requirements/00-planning-defaults.md`: "Exact indexed passage identities must match." | Every reader of meaning-search results after the switch | Parity is checked passage by passage, not by count alone. | An index with the right number of vectors but the wrong passages passes, and search returns the wrong text. | The move reads done while an indexed passage's identity differs from its source passage. | integrated | The parity gate the switch waits on. | Count parity still holds alongside identity parity | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-MIGR01-1 · GUIDE-MIGR01-1: Report unknowns as unknowns. → Make the inventory read-only and give each content type a moves, stays, or unknown line with its reason. → The inventory names every content type with its status, writes nothing, and runs before any copy.
- OBL-MIGR01-2 · GUIDE-MIGR01-2: Count both sides from the stores themselves. → Query source and destination per content type and print them together. → Every content type shows both counts side by side after a rehearsal copy.
- OBL-MIGR01-3 · GUIDE-MIGR01-3: Make done depend on every per-type check at once. → Derive the verdict from the live comparison, and name each type that differs. → Removing one destination item turns the verdict to not-done naming that type; restoring it allows done.
- OBL-MIGR01-4 · GUIDE-MIGR01-4: Judge parity by the operator's known answers on the new archive. → Run each known-answer search against the rehearsal archive and report each result against its known document. → Every known-answer search finds its known document on the new archive.
- OBL-MIGR01-5 · GUIDE-MIGR01-5: Re-embed from text; never copy vectors. → Embed every migrated passage through the pinned remote provider and check completeness passage by passage. → Every migrated passage is embedded remotely, and a query sharing no word with its document finds it.
- OBL-MIGR01-6 · GUIDE-MIGR01-6: Compare identities, not totals. → Compare the indexed passage identities with the source's exact set before declaring done. → An index of the right size with one wrong identity holds the move at not-done.

**Test Steps:** *(as many as coverage requires — no numeric cap; each runnable by a stranger verbatim)*
1. From the repository root on the operator Mac (with `set -a; source .env; set +a` done), run `./bin/holo migrate blobs; echo "exit=$?"` — prints `1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)`, `found in: Docker volume holocron-blobs on holocron`, and the live server's blob mount `/var/lib/holocron/blobs` with `0 of 1,155`; last line `exit=0`. Nothing on the holocron host changes.   `exercises: MOVE-002, MOVE-010`
2. Run `./bin/holo migrate inventory; echo "exit=$?"` — the first line reads `source: ssh://holocron (the old system, read <today's UTC time>)`, then three headed sections in plain words. `What will move`: `documents 1,886` or more, `sources 1,869` or more, `passages 11,895` or more, `attachments 0` or more, `file objects 1,155 — 503.5 MB (503,549,928 bytes); bytes found for 1,155 of 1,155`, and `share tokens 72` or more with `(the public links in circulation; all 72 are live)`. `What stays behind on purpose`: `queue bookkeeping` at about 114 GB or more naming `queue_jobs`, `queue_outbox`, `queue_effects`, `job_runs`, `queue_inbox`; the retired-workload tables; the old search vectors (every passage is embedded again); and `chat history 137 conversations, 1,171 chat messages` and `citations 164` (or more) with `the new archive has no table for them yet`. `What is still unknown`: `withdrawn share links` (the old system keeps no record of a link once it is withdrawn) and `which document each of the 1,155 file objects belongs to — the old system links none of them to a document (0 attachments)`. Then `Nothing was changed.` and `exit=0`.   `exercises: MOVE-001, MOVE-002, MOVE-010, MOVE-011`
3. Run `./bin/holo migrate writers; echo "exit=$?"` — `the old system's database is being written right now`, naming container `holocron-production-scheduler-1` (`bun src/queue/scheduler-worker.ts`), its open sessions, and at least one of `voice-session-timeout`, `toolcall-timeout`, `audio-transcript-job-processor` with the rows written in the 30-second watch; last line `exit=3`.   `exercises: MOVE-003, MOVE-010`
4. Run `./bin/holo migrate snapshot --to ~/holocron-snapshot; echo "exit=$?"; ls -d ~/holocron-snapshot` — the refusal names `holocron-production-scheduler-1` and the job names and ends `Nothing was copied.`, then `exit=3`, then `ls: /Users/<you>/holocron-snapshot: No such file or directory`. (Your shell expands `~` before the runner sees it, so every path the runner prints below is written out as `$HOME/holocron-snapshot` with your home directory.)   `exercises: MOVE-003, MOVE-004`
5. In the window the owner approved for the snapshot (owner question), run `ssh holocron 'export PATH=/usr/local/bin:$PATH; docker stop holocron-production-scheduler-1'` — prints `holocron-production-scheduler-1`. Then run `./bin/holo migrate writers; echo "exit=$?"` — `no one is writing the old system's database (watched 30 seconds)` and `exit=0`.   `exercises: MOVE-003`
6. Run `./bin/holo migrate snapshot --to ~/holocron-snapshot; echo "exit=$?"; du -sh ~/holocron-snapshot` — one line per copied table with the counts step 2 printed, or larger by whatever the old system saved since (documents, sources, passages, attachments, file objects, and the chat history and citations the snapshot keeps a copy of), `file objects 1,155 — bytes copied, every sha256 matches`, `share tokens 72` (all live), `largest document body 90,630 bytes; largest passage 3,806 bytes` (or the larger values of that day), `queue bookkeeping` listed as staying behind, `snapshot ready: $HOME/holocron-snapshot (dataset snapshot)` with your home directory written out, `exit=0`, and a `du` size under `2.0G`.   `exercises: MOVE-004, MOVE-002, MOVE-010`
7. Run `ssh holocron 'export PATH=/usr/local/bin:$PATH; docker start holocron-production-scheduler-1 && docker ps --filter name=holocron-production-scheduler-1 --format "{{.Status}}"'` — prints `holocron-production-scheduler-1` then a status starting `Up`. Then run `./bin/holo migrate inventory --source ~/holocron-snapshot` — the first line reads `source: snapshot $HOME/holocron-snapshot (taken <the snapshot's UTC time>)`, `What will move` shows the same counts the snapshot printed in step 6, and the last line is `Nothing was changed.`   `exercises: MOVE-001, MOVE-003, MOVE-010, MOVE-011`
8. Empty the rehearsal archive: run `./bin/holo migrate reset --env rehearsal; echo "exit=$?"` — prints `rehearsal archive emptied: documents 0, passages 0, file objects 0, vectors 0` then `exit=0`. Then run `./bin/holo migrate reset --env production; echo "exit=$?"` — prints `holo migrate reset: only the rehearsal archive can be emptied` then `exit=2`, and nothing in production changes.   `exercises: LOAD-001`
9. Issue the runner a read key on the empty rehearsal archive and define the `door` helper later steps use: run `export RUN=$(date +%H%M%S); OUT="$(./bin/holo clients issue migration-parity-$RUN --scopes archive:read --env rehearsal)"; export HOLO_ARCHIVE_KEY="$(printf '%s\n' "$OUT" | sed -n 's/^secret: //p')"; export DOOR_R="$(printf '%s\n' "$OUT" | sed -n 's/^door: //p')"; unset OUT; door() { npx -y @modelcontextprotocol/inspector@2.2.0 --cli "$DOOR_R" --transport http --header "Authorization: Bearer $1" --method "${@:2}"; }; test -n "$HOLO_ARCHIVE_KEY" && echo "key-set $DOOR_R"` — prints `key-set https://holocron-archive-rehearsal.justin-d51.workers.dev/mcp` and never the secret. The `$RUN` stamp lets the gate be walked twice: `holo clients issue` refuses a name that is already issued and active (`<name> is already issued and active — no new secret was created.`).   `exercises: LOAD-001`
10. With the home fleet's `embed` role running (the old system's side of every known-answer search uses it), run `./bin/holo migrate parity --snapshot ~/holocron-snapshot --env rehearsal --searches ~/known-answers.json; echo "exit=$?"` — `source: snapshot $HOME/holocron-snapshot (…)` and `destination: rehearsal archive holocron-archive-rehearsal (door https://holocron-archive-rehearsal.justin-d51.workers.dev/mcp)`, then under the header `TYPE  SOURCE  DESTINATION  RESULT` one row each for documents, sources, passages, attachments, file objects, share tokens and search vectors, each with the snapshot's count beside `0`, every row whose source count is above 0 reading `differs` (for example `documents  1,886  0  differs`); `left on the old system: chat history 137 conversations, 1,171 chat messages; citations 164 — the new archive has no table for them yet; the old system keeps them and every snapshot holds a copy`; `known-answer searches: not passed — 0 of 25 found their document on the new archive`; the last line starting `move: not done — documents differ: source 1,886, destination 0`; `exit=1`.   `exercises: MOVE-006, MOVE-007, MOVE-011, LOAD-001`
11. Run `./bin/holo migrate rehearse --dataset snapshot --snapshot ~/holocron-snapshot --env rehearsal; echo "exit=$?"` — one line per stage, in this order: `export:` naming the snapshot's document, source, passage and file-object counts and `creation writer recorded on 0 of 1,886 documents` (the snapshot's document count); `d1-import:` naming the same documents, sources, passages and file objects loaded and `full-text index rebuilt (integrity ok)`; `r2-upload:` reporting all 1,155 of the snapshot's file objects uploaded and verified by reading each back; `embed-queue:` reporting 1,886 documents queued for embedding; then the last line `rehearsal copied — vectors are made in the background; holo migrate vectors --env rehearsal says when every passage has one`; `exit=0`.   `exercises: MOVE-005, MOVE-011, LOAD-002, LOAD-004, LOAD-005`
12. Run the same `./bin/holo migrate rehearse --dataset snapshot --snapshot ~/holocron-snapshot --env rehearsal; echo "exit=$?"` again — every stage line reads `already complete — nothing changed`, then the same `rehearsal copied — …` last line; `exit=0`.   `exercises: MOVE-011, MOVE-005, LOAD-002, LOAD-004, LOAD-005`
13. Run `(cd packages/archive && npx wrangler d1 execute DB --env rehearsal --remote --json --command "select count(*) as docs, count(writer_client_id) as with_writer, count(last_editor_client_id) as with_editor from documents") | grep -E '"(docs|with_writer|with_editor)"'` — `"docs": 1886` (the snapshot's document count), `"with_writer": 0`, `"with_editor": 0`.   `exercises: MOVE-005, LOAD-002`
14. Check the full-text index and the carried share links: run `cd packages/archive && npx wrangler d1 execute DB --env rehearsal --remote --json --command "SELECT (SELECT count(*) FROM passages_fts WHERE passages_fts MATCH 'the') AS hits, (SELECT count(*) FROM passages) AS passages, (SELECT count(*) FROM vector_tombstones) AS tombstones, (SELECT count(*) FROM documents WHERE share_token IS NOT NULL) AS tokens"; cd ../..` — `passages` equals the passage count the snapshot step printed (11,895 or more), `hits` is at least 90 percent of `passages`, `tombstones` is `0`, and `tokens` equals the share-token count the inventory printed.   `exercises: LOAD-002, MOVE-005`
15. Check the file bytes: run `cd packages/archive && npx wrangler r2 bucket info holocron-files-rehearsal; cd ../..` — `object_count: 1155` or more and a `bucket_size` of 503549928 bytes or more (the counters can trail by a few minutes; rerun until they settle).   `exercises: LOAD-004`
16. Wait for the embedding queue: run `cd packages/archive && npx wrangler d1 execute DB --env rehearsal --remote --json --command "SELECT count(*) AS not_complete FROM embedding_jobs WHERE status != 'complete'"; cd ../..` every few minutes until it prints `"not_complete": 0` (the rehearsal Worker's minute cron embeds 25 documents a pass, about 76 minutes for 1,886 documents; this wait is the longest in the gate).   `exercises: LOAD-005`
17. Check the index state: run `cd packages/archive && npx wrangler vectorize info holocron-archive-passages-rehearsal --json; cd ../..` — `vectorCount` equals the `passages` number from step 14.   `exercises: LOAD-005`
18. Check the embedding jobs: run `cd packages/archive && npx wrangler d1 execute DB --env rehearsal --remote --json --command "SELECT status, embedding_space_id, count(*) AS n FROM embedding_jobs GROUP BY status, embedding_space_id"; cd ../..` — exactly one row: `complete`, `cf-bge-large-en-v1.5`, with `n` equal to the document count.   `exercises: LOAD-005`
19. Check every vector by id: run `./bin/holo migrate vectors --env rehearsal; echo "exit=$?"` — prints `vectors: 11895 of 11895 passages, missing 0, extra 0` (the number is the passage count of the snapshot) and `local-fleet embedding calls: 0`, then `exit=0`.   `exercises: LOAD-005, LOAD-001`
20. Ask the rehearsal door for one migrated passage by its own re-created vector, in the space Sprint 02 pinned: run `export P="$(cd packages/archive && npx wrangler d1 execute DB --env rehearsal --remote --json --command "SELECT id FROM passages ORDER BY id LIMIT 1" | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["results"][0]["id"])')"`, then `export VEC="$(cd packages/archive && npx wrangler vectorize get-vectors holocron-archive-passages-rehearsal --ids "$P" | python3 -c 'import json,sys; t=sys.stdin.read(); print(json.dumps(json.loads(t[t.index("[\n"):])[0]["values"]))')"`, then `door "$HOLO_ARCHIVE_KEY" tools/call --tool-name search_vector --tool-arg "embedding=$VEC" --tool-arg embeddingSpaceId=cf-bge-large-en-v1.5 --tool-arg limit=3 | python3 -c 'import json,sys,os; r=json.load(sys.stdin)["structuredContent"]["results"][0]; print(r["_id"]==os.environ["P"], r["title"].startswith("Document: "), r["score"]>0.99)'` — prints `True True True`: the vector re-created remotely for that passage sits in the rehearsal index under the passage's own id, and `search_vector` with the live space id answers it first, titled `Document: <its document's title> | Passage i/n`.   `exercises: LOAD-005, LOAD-002, LOAD-001`
21. Run `./bin/holo migrate searches --snapshot ~/holocron-snapshot --env rehearsal --searches ~/known-answers.json; echo "exit=$?"` — the header lines `door: https://holocron-archive-rehearsal.justin-d51.workers.dev/mcp` and `old system: snapshot $HOME/holocron-snapshot`; then 25 lines, one per search in file order (`q01` … `q25`), each `found at <n> of 10` with n of 10 or better, the old system's top document and, where it differs, the new archive's, named by title, and the search's own words; the search whose words appear nowhere in its document adds `found by meaning alone`; then `known-answer searches: passed — 25 of 25 found their document on the new archive, <k> of 25 have the old system's top document, <m> found by meaning alone (<their ids>)` with k of 20 or more and m of 1 or more; `exit=0`.   `exercises: MOVE-007, MOVE-010, MOVE-005, LOAD-002, LOAD-005, LOAD-001`
22. Check the meaning-alone search against the rehearsal door's word index, the way any MCP client would: run `S="$(./bin/holo migrate searches --snapshot ~/holocron-snapshot --env rehearsal --searches ~/known-answers.json --json)"; export Q="$(printf '%s' "$S" | jq -r '[.searches[] | select(.meaning_alone)][0].query')"; export K="$(printf '%s' "$S" | jq -r '[.searches[] | select(.meaning_alone)][0].document_id')"; unset S`, then `door "$HOLO_ARCHIVE_KEY" tools/call --tool-name search_fts --tool-arg query="$Q" | python3 -c 'import json,sys; print(json.load(sys.stdin)["structuredContent"]["totalResults"])'` and `door "$HOLO_ARCHIVE_KEY" tools/call --tool-name search_fts --tool-arg query=the | python3 -c 'import json,sys; print(json.load(sys.stdin)["structuredContent"]["totalResults"])'` — the first prints `0` (no passage on the rehearsal archive holds that search's words, so the word half of `hybrid_search` contributed nothing) and the second prints a number of 1 or more (the word index is loaded, so that 0 is real).   `exercises: MOVE-007, LOAD-002`
23. Run `door "$HOLO_ARCHIVE_KEY" tools/call --tool-name hybrid_search --tool-arg query="$Q" --tool-arg scope=documents --tool-arg limit=10 | python3 -c 'import json,sys; rows=json.load(sys.stdin)["structuredContent"]["results"]; print(any(r.get("documentId") == sys.argv[1] for r in rows))' "$K"` — prints `True`: the rehearsal door itself, called by an MCP client that is not the runner, finds that search's known document in its first 10 results under the id it had on the old system.   `exercises: MOVE-005, LOAD-002, LOAD-005`
24. Prove a refused key is never reported as misses: run `R2="$(./bin/holo clients issue migration-parity-revoked-$RUN --scopes archive:read --env rehearsal | sed -n 's/^secret: //p')"; ./bin/holo clients revoke migration-parity-revoked-$RUN --env rehearsal; HOLO_ARCHIVE_KEY="$R2" ./bin/holo migrate searches --snapshot ~/holocron-snapshot --env rehearsal --searches ~/known-answers.json; echo "exit=$?"; unset R2` — the revoke prints `revoked migration-parity-revoked-<RUN> <today's date> UTC`; the searches run prints one line naming `KEY_REVOKED` and `no search was run` and a next-step line suggesting `holo clients issue <new name> --scopes archive:read --env rehearsal`, prints no `q01` line, no `not found` and no `of 25 found` count, and ends `exit=4`. Your own key `migration-parity-<RUN>` is untouched.   `exercises: MOVE-007`
25. Run `./bin/holo migrate parity --snapshot ~/holocron-snapshot --env rehearsal --searches ~/known-answers.json; echo "exit=$?"` — every row under `TYPE  SOURCE  DESTINATION  RESULT` reads `same` with equal counts on both sides: documents 1,886 or more, sources, passages 11,895 or more, attachments, file objects 1,155, `share tokens  72  72  same — 72 of 72 links identical (same token, same document, same live state)` (the snapshot's share-token count on both sides; 72 on 2026-11-04; the count from step 6 governs), and `search vectors  11,895  11,895  same — every id matches a passage`; then `left on the old system: chat history 137 conversations, 1,171 chat messages; citations 164 — the new archive has no table for them yet; the old system keeps them and every snapshot holds a copy`; `creation writer recorded on 0 of 1,886 imported documents`; the step-21 `known-answer searches: passed — …` line; last line `move: done`; `exit=0`.   `exercises: MOVE-006, MOVE-007, MOVE-011, SHR-001, MOVE-005, LOAD-002, LOAD-004, LOAD-005`
26. Drop one file from the new archive: run `cd packages/archive && F=$(npx wrangler d1 execute DB --env rehearsal --remote --json --command "select r2_key from file_objects order by id limit 1" | grep -o '"r2_key": *"[^"]*"' | sed 's/.*: *"//; s/"$//') && npx wrangler r2 object delete "holocron-files-rehearsal/$F" --remote; cd ../..` — wrangler reports the object deleted. Then run `./bin/holo migrate parity --snapshot ~/holocron-snapshot --env rehearsal --searches ~/known-answers.json; echo "exit=$?"` — a row `file objects  1,155  1,154  differs`, every other row `same`, last line `move: not done — file objects differ: source 1,155, destination 1,154`, `exit=1`.   `exercises: MOVE-006, MOVE-011`
27. Restore it: run `./bin/holo migrate rehearse --dataset snapshot --snapshot ~/holocron-snapshot --env rehearsal` — the `r2-upload:` line reports 1 object uploaded and 1,154 already verified, every one of the 1,155 verified, and every other stage `already complete — nothing changed`. Then run `./bin/holo migrate parity --snapshot ~/holocron-snapshot --env rehearsal --searches ~/known-answers.json; echo "exit=$?"` — `file objects  1,155  1,155  same`, last line `move: done`, `exit=0`.   `exercises: MOVE-006, MOVE-005, MOVE-011, LOAD-004`
28. Turn one carried link private on the new archive only, then check again: run `export D=$(cd packages/archive && npx wrangler d1 execute holocron-archive-rehearsal --env rehearsal --remote --json --command "SELECT id FROM documents WHERE share_token IS NOT NULL ORDER BY id LIMIT 1" | jq -r '.[0].results[0].id') && (cd packages/archive && npx wrangler d1 execute holocron-archive-rehearsal --env rehearsal --remote --json --command "UPDATE documents SET is_public = 0 WHERE id = '$D'" | jq '.[0].meta.changes')` — prints `1`. Then run `./bin/holo migrate parity --snapshot ~/holocron-snapshot --env rehearsal --searches ~/known-answers.json --json | jq -c '{move, identical: .share_links.identical, live: .share_links.live, differences: [.share_links.differences[] | {same_document: (.document_id == env.D), change, shown: (.token | length)}], matches: .share_links.matches}'` — prints `{"move":"not done","identical":71,"live":{"source":72,"destination":71},"differences":[{"same_document":true,"change":"live_state_changed","shown":9}],"matches":false}` (with the snapshot's number N, `identical` reads N-1 and `live.destination` N-1). Both sides still hold N links, so a count-only check would have called this move done; `shown` 9 is the link's first 8 characters and `…`, never the whole link.   `exercises: SHR-001, MOVE-006`
29. Restore that link and check: run `(cd packages/archive && npx wrangler d1 execute holocron-archive-rehearsal --env rehearsal --remote --json --command "UPDATE documents SET is_public = 1 WHERE id = '$D'" | jq '.[0].meta.changes')` — prints `1`. Then run `./bin/holo migrate parity --snapshot ~/holocron-snapshot --env rehearsal --searches ~/known-answers.json --json | jq -c '{move, identical: .share_links.identical, differences: .share_links.differences, matches: .share_links.matches}'` — prints `{"move":"done","identical":72,"differences":[],"matches":true}` (72, or the snapshot's own number).   `exercises: SHR-001, MOVE-006`
30. Run `./bin/holo migrate delta-time --snapshot ~/holocron-snapshot --env rehearsal --days 7; echo "exit=$?"` — `catch-up copy of <d> documents, <p> passages, <f> file objects (the 7 days before the snapshot)` with d of 1 or more; one timing line each for `export`, `delta import` (with rows per second for each table), `files`, `vectors` (until every replayed document's embedding job is complete) and `counts`; `total <s> s (<m> min <s> s) — inside the 10-minute cutover pause` (or `— longer than the 10-minute cutover pause by …`, which is a finding for Sprint 08, not a failure of this step); `recorded in $HOME/holocron-snapshot/delta-timing.json`; `exit=0`. Then run `./bin/holo migrate parity --snapshot ~/holocron-snapshot --env rehearsal --searches ~/known-answers.json; echo "exit=$?"` again — last line `move: done`.   `exercises: MOVE-008, LOAD-003, LOAD-002, LOAD-004, MOVE-006`
31. **WITHDRAWN 2026-11-09 (owner ruling: Cloudflare only).** Do not run. Kept for the record. Original: Rebuild into a second index as if parity had failed: run `cd packages/archive && npx wrangler vectorize info holocron-archive-passages-rehearsal --json; cd ../..` and write down `vectorCount` and `processedUpToMutation`. With `OPENAI_API_KEY` set in your shell (owner question), run `./bin/holo migrate reembed --env rehearsal --provider openai --force-primary-failure --into holocron-archive-passages-rehearsal-oai; echo "exit=$?"` — prints `rebuilt <P> of <P> passages into holocron-archive-passages-rehearsal-oai (1536 dimensions)` with P the snapshot's passage count, and `missing 0, extra 0`, then `exit=0`. Then run the same `vectorize info` command again — `vectorCount` and `processedUpToMutation` equal the two values you wrote down.   `exercises: LOAD-006, LOAD-005`
32. First contact — on your own Mac as it is: open a new Terminal window (your own login shell, PATH, SSH config and profile; nothing exported by the steps above, nothing seeded) and run `holo migrate inventory; echo "exit=$?"` (if `holo` is not on your PATH, `~/Projects/holocron/bin/holo migrate inventory; echo "exit=$?"`). It only reads: nothing on this Mac, in the old system's database or file store on the holocron host, or on any archive changes, and it stops before any copy. Promise (UC-MIGR-01): "The operator sees what will move before anything moves, watches counts match after the copy, and gates the switch on meaning-search parity with vectors re-created remotely beforehand. Covers FR-21, FR-22, FR-24." You see, about the old system your own `ssh holocron` reaches today: a first line `source: ssh://holocron (the old system, read <now>)`; `What will move` with that day's document count (1,886 or more), `file objects 1,155 — 503.5 MB (503,549,928 bytes); bytes found for 1,155 of 1,155` and the share tokens; `What stays behind on purpose` naming the queue bookkeeping and its size in GB, and the chat history and citations with their reason; `What is still unknown` with whatever is still unknown about that machine today; `Nothing was changed.`; and `exit=0`. If your SSH config cannot reach `holocron`, you see instead one line starting `holo migrate: cannot reach the old system` naming the SSH error and `Nothing was read.`, and `exit=4`.   `exercises: MOVE-001, MOVE-002, MOVE-010`

#### Tasks

| ID | Title | Agent | Points | Wave |
| ---- | ------- | ------- | -------- | ------ |
| MOVE-010 | The `holo migrate` command group, the read-only reader of the old system, and the private Postgres cluster every snapshot and lane starts | mastra-implementer | 5 | A |
| MOVE-011 | The copy contract: the import bundle, the stage runner that checkpoints and resumes a rehearsal, and the read-only reader of a rehearsal archive | mastra-implementer | 5 | A |
| SHR-001 | The share-link check names every link that did not reach the new archive unchanged (same token, same document, same live state), not just an equal count | nextjs-implementer | 3 | A |
| LOAD-001 | The rehearsal stack exists apart from preview and production, with a Cloudflare API client, a command that empties it again, and a private-stack factory the load tests build on | cloudflare-workers-implementer | 5 | B |
| MOVE-002 | The runner finds every file object's bytes on the old system and checks each one's size and sha256 | mastra-implementer | 3 | B |
| MOVE-003 | The runner names the process writing the old system's database and refuses to take a snapshot while it writes | mastra-implementer | 3 | B |
| MOVE-005 | `holo migrate rehearse` turns the snapshot into archive rows with no creation writer and runs the copy stage by stage | mastra-implementer | 5 | B |
| MOVE-007 | `holo migrate searches` runs the operator's known-answer meaning searches through the new archive's door and on the old system in one run, and says which found their document | mastra-implementer | 8 | B |
| LOAD-002 | Load the exported archive content into the rehearsal D1 in resumable chunks, with search rebuilt after the load and no creation writer | cloudflare-workers-implementer | 5 | C |
| LOAD-004 | Upload every file object's bytes to the rehearsal bucket and prove each by reading it back and hashing it in full | cloudflare-workers-implementer | 5 | C |
| MOVE-001 | `holo migrate inventory` tells the operator, before anything moves, what will move, what stays behind on purpose and what is still unknown | mastra-implementer | 5 | C |
| MOVE-004 | `holo migrate snapshot` takes a consistent copy of the old system's content and file bytes onto this machine, and refuses while the old system is being written | mastra-implementer | 5 | C |
| MOVE-006 | `holo migrate parity` shows each moving content type's source and destination counts side by side, checks every share link and search vector by identity, and holds the move at not done while anything differs | mastra-implementer | 5 | C |
| LOAD-003 | Apply a later change set to the rehearsal archive, queue only the changed documents for re-embedding, and report how long it took | cloudflare-workers-implementer | 3 | D |
| LOAD-005 | Re-create every passage vector through the remote embedding service before the switch and prove the index holds exactly the migrated passages | cloudflare-workers-implementer | 5 | D |
| LOAD-006 | When parity fails, rebuild the whole corpus into a new index with a second provider and leave the first index untouched | cloudflare-workers-implementer | 5 | E |
| MOVE-008 | `holo migrate delta-time` measures how long the cutover's catch-up copy takes against a full-size rehearsal archive, for Sprint 08's 10-minute pause | mastra-implementer | 5 | E |

**Waves:** A(3) → B(5) → C(5) → D(2) → E(2) — 5 waves over 17 tasks (≈3.4 at once)

**Dark tasks:** none

**Next Sprint Tasks:**

Generated by /kb-sprint-tasks-plan on 2026-11-05

- TASK-MOVE-010.md
- TASK-MOVE-011.md
- TASK-SHR-001.md
- TASK-LOAD-001.md
- TASK-MOVE-002.md
- TASK-MOVE-003.md
- TASK-MOVE-005.md
- TASK-MOVE-007.md
- TASK-LOAD-002.md
- TASK-LOAD-004.md
- TASK-MOVE-001.md
- TASK-MOVE-004.md
- TASK-MOVE-006.md
- TASK-LOAD-003.md
- TASK-LOAD-005.md
- TASK-LOAD-006.md
- TASK-MOVE-008.md


#### Open Prerequisites

- blob discovery — first item of this sprint; the R2 half cannot be planned until it reports
- scheduler identification — second item; the runner refuses to export until it is closed
- deployed size limits — closed for the D1 row boundary by Sprint 01's DOOR-013; this sprint only consumes the number in the importer's row guard
- real-service gates: R2 and D1 at corpus size, and the embedding provider at corpus scale (11,895 passages; the provider's first real use is Sprint 02)
- a figure-bearing document shared before the production snapshot is taken (owner question, the same one Sprint 05 depends on); otherwise no circulating link in the rehearsal carries a figure

#### PRD Coverage

- 08-uc-migr.md
- UC-MIGR-01
- T-MIGR-001
- T-MIGR-002
- T-MIGR-003
- T-MIGR-004
- T-MIGR-005
- CAP-MIGR-01
- CAP-EMBD-01
- CAP-SHAR-01
- 11-technical-requirements/00-planning-defaults.md (Proof that does not close acceptance; Embedding identity; Cutover write pause: the delta import is timed here so Sprint 08 has a measured number against the bound; Authority: imported rows carry no creation writer)
- 11-technical-requirements/01-architecture-posture.md (stance 7)
- 11-technical-requirements/02-system-components.md
- 11-technical-requirements/03-data-schema.md
- 11-technical-requirements/06-external-dependencies.md
- 11-technical-requirements/08-technical-risks.md (risks 1, 3, 5, 13, 15, 18, 21)
- 11-technical-requirements/11-e2e-testing.md (reference flow 5, migration rehearsal gates)
- 10-team-contributions.md
- J-MIGRATION-WATCH (inventory, count and parity legs; the whole journey runs in Sprint 18)
- remediation-ledger.md (CHG-004, CHG-015)

#### Capability Coverage

- CAP-MIGR-01: the whole chain up to the verification report: precondition gate, snapshot, export, transform, checkpointed D1 import, FTS5 rebuild after load, R2 upload with full sha256 verify, remote re-embed, Vectorize upsert, and the refusal to export against a live scheduler. Imported documents keep `writer_client_id` null, never the importer's own client, so 'writer not recorded (before the split)' stays true. The delta import is timed at corpus scale for Sprint 08's pause bound. The read exercises that close the chain are Sprint 05's.
- CAP-EMBD-01: backfill trigger only: every migrated passage embedded into the space Sprint 02 pinned, so `search_vector` with the live space id keeps answering; completeness on count and exact ids; a parity failure rebuilds the whole corpus into a new index before promotion. The pin, the index, the retry worker and the search assembly are Sprint 02's.
- CAP-SHAR-01: the `share_token` column and withdrawn state carried verbatim through the move.

---

### Sprint 05: Every circulating link opens on the new archive before readers are sent there
<a id="sprint-05-every-circulating-link-opens-on-the-new-archive"></a>

**Sequence:** 5
**Timeline:** Phase 5
**Fidelity:** committed
**Proposed by:** `nextjs-planner` · `cloudflare-workers-planner` · `mastra-planner` · `mcp-planner` · `trpc-planner` · `frontend-designer` · `shadcn-ai-elements-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With the 67 circulating share tokens loaded into the new archive by the snapshot rehearsal, the operator runs `holo reader:verify-circulating-tokens` against the staging reader and reads `"matched": 67, "mismatched": 0` — every live link serving its own document and figure bytes at `/d/<token>` from the cloud archive, every withdrawn link the withdrawn page.
**Entrypoint:** Public reader `/d/<token>` (PRD surface 1) on a staging reader hostname bound to the snapshot-loaded archive, checked with the operator CLI's link list and link check (PRD surface 4) and with five links opened in a phone browser private window. The staging hostname is used because this use case is by definition checked before readers are sent to the new archive; `docs.holocrnlib.com` supplies only the baseline.
**Before:** Observed 2026-10-13 at HEAD 6cd51d9f2. No staging reader exists: `https://holocron-web-rehearsal.justin-d51.workers.dev/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` answers 404. The same token on `https://docs.holocrnlib.com` answers 200 with the heading `The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory`, fetched from the device tunnel: `packages/web/wrangler.jsonc` sets `ORIGIN_BASE_URL=https://origin-docs.holocrnlib.com`, binds only `SELF`, and `lib/public-reader/origin.ts` answers `unavailable` without the CF Access pair. `holo reader:verify-circulating-tokens` exists but cannot make this comparison: it refuses with `BASELINE_SAME_SERVER` because both readers stamp only `x-holocron-cache`, it counts a withdrawn token as `missing` and exits 1, and it records no figure checksum. Re-read 2026-11-03 at 3c37a9bc8: `packages/web/wrangler.jsonc` still binds only `SELF` and still sets `ORIGIN_BASE_URL`.
**Demonstrates:** UC-MIGR-02
**Shape:** product
**Proves (ACs):** UC-MIGR-02: AC-1, AC-2, AC-3, AC-4

**First integrated demonstration:** Real start: the rehearsal archive Sprint 04 loaded from a restored production snapshot (share tokens and figure bytes in D1 and R2); product action: open one live circulating token at `/d/<token>` on the staging holocron-web hostname whose ARCHIVE binding points at that archive, then run `holo reader:verify-circulating-tokens` for that one token against `docs.holocrnlib.com`; observed result: the same heading, figure bytes whose sha256 equals the baseline's, an origin attribution naming the archive, and the token reported matched; needs the deployed rehearsal archive Worker with its D1 and R2, a staging `vinext build && wrangler deploy` of holocron-web, and the production reader as baseline; smallest prerequisite group: the archive-mode origin resolver, the origin attribution header, and the link check's figure checksum; proof and repair: nextjs-implementer owns the integrated path and the reader, mastra-implementer the link check, cloudflare-workers-implementer the staging binding.

**Owner questions (answer before the sprint starts):**

- Before the production snapshot that the move rehearsal restores is taken, will you share at least one document that has figures from the cockpit's Share control, and leave it shared? *Why:* On 2026-09-12 none of the links then shared carried a figure. If none of today's circulating links does, the check that each link opens with its figures, and the phone sample of figure-bearing and plain links, have nothing to check on real data, so UC-MIGR-02 AC-2 and AC-4 cannot pass. *Waits on it:* Sprint 04's snapshot, then this sprint's link check and phone-sample steps

**Tasks:** authored at promotion on 2026-11-06; the task table and test steps live in [`tasks/sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there/SPRINT.md`](./tasks/sprint-05-every-circulating-link-opens-on-the-new-archive-before-readers-are-sent-there/SPRINT.md). 11 tasks, 47 points, 5 waves.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-MIGR02-1/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can open the full list of public links before the switch, so the set to check is known" | the operator, before he sends readers to the new archive | Before the switch the operator can list every public link, each with its title and whether it is live or withdrawn, so the set the check must cover is known. | A link left off the list is never checked, and its reader meets a broken page after the switch with nobody having looked. | A link the current reader answers for is missing from the list, or a listed link has no live-or-withdrawn status. | task | The operator CLI on the rehearsal archive before readers are pointed at the new archive: he needs the complete set before he can trust a check of it. | Listing links only reads; it never shares, withdraws or changes a link; A link the operator withdrew is never listed as live | candidate |
| OBL-MIGR02-2/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can open every circulating share link on the new archive and see its document, with its figures, at the same address" | everyone holding a link the operator shared before the split | On the new archive each live circulating link opens its own document, with its figures, at the address it already has, before readers are sent there. | A reader opens a wrong document, a page without its figures, or nothing, and the operator learns only after the switch. | On the new archive a live link opens a different document, a document missing a figure the current reader shows, or an error. | integrated | The staging reader bound to the snapshot-loaded archive, opened the way a recipient opens a link, so the move is proven before anyone depends on it. | Every link's address stays exactly as it was sent; Figure bytes stay reachable only through the link's own page; A temporary failure is never stored as the document | candidate |
| OBL-MIGR02-3/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can confirm that links withdrawn before the move still show the withdrawn page" | the operator, and the people whose access he withdrew before the move | A link withdrawn before the move still shows the withdrawn page on the new archive; the move never brings a withdrawn document back. | A document the operator took back becomes readable again to whoever still holds the link. | On the new archive a link withdrawn before the move shows any of its document. | integrated | The check the operator runs before the switch: a withdrawal is a promise to the people he shared with, and a move must not undo it. | A token that was never minted keeps answering the same withdrawn page as a withdrawn one; The withdrawn page's bytes do not change, and no separate not-found page is added; Live links keep opening their documents | candidate |
| OBL-MIGR02-4/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can open a sample of the links from a phone browser, as a stranger would" | the operator, checking what a stranger on a phone will see | A sample of the links opens fully, figures included, in a phone browser with no sign-in. | Links that work on a desktop fail on the phones most recipients open them on. | A sampled link fails, needs sign-in, or shows a broken figure in a phone browser. | integrated | The operator's own phone in a private window, standing in for a stranger who was sent the link. | The same links keep opening on a desktop browser | deferred — Person-only: it needs the operator's own phone browser in a private window, which an evaluator pack cannot drive; it is proven at the human gate. |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-MIGR02-1 · GUIDE-MIGR02-01: Build the list from the archive's own share state, live and withdrawn alike, not from a record of recent shares → Compare the list's members with the links the current reader answers for → Every link the current reader answers for appears once in the list with its status
- OBL-MIGR02-2 · GUIDE-MIGR02-02: Compare each figure by its content, not by a status code → Locate the figure bytes the move copied and check them against what the current reader serves → Each live link's page and figures on the new archive match what the current reader serves at the same address
- OBL-MIGR02-3 · GUIDE-MIGR02-03: Carry each link's withdrawn state through the move and let the reader choose the page from it → Find where a copied link lost its withdrawn state → Every link withdrawn before the move answers the withdrawn page on the new archive, and every live link still opens
- OBL-MIGR02-4 · GUIDE-MIGR02-04: Serve the same page and figures to a phone browser as to a desktop one → Open the failing sample on a phone and find what differs from desktop → Every sampled link opens with its figures on the phone with no sign-in

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Blob discovery must be closed by Sprint 04 before this gate runs; figures cannot be verified by content while the bytes are unlocated.
- Deployed size limits (D1 row-size boundary) must be probed before the snapshot load is trusted (Sprint 01 DOOR-013, Sprint 04); an oversize body silently missing would read here as a missing link.
- Real-service gates R2 and D1 are exercised here for reading, on the deployed rehearsal stack.
- Unknown: on 2026-09-12 none of the 28 links then shared carried a figure. If that still holds for the 67, the figure half and the mixed phone sample cannot pass on production data; the owner would share one figure-bearing document before the snapshot (asked as this sprint's owner question).

#### PRD Coverage

- 08-uc-migr.md
- UC-MIGR-02
- T-MIGR-006
- T-MIGR-007
- T-MIGR-008
- T-MIGR-009
- T-ARCH-004
- CAP-MIGR-01
- CAP-SHAR-01
- J-READ-CUTOVER
- 10-team-contributions.md (v2.1.0: a never-minted token gets the withdrawn page byte for byte)
- 11-technical-requirements/01-architecture-posture.md
- 11-technical-requirements/02-system-components.md
- 11-technical-requirements/04-api-design.md
- 11-technical-requirements/07-ui-infrastructure.md
- 11-technical-requirements/08-technical-risks.md
- 11-technical-requirements/11-e2e-testing.md
- 11-technical-requirements/00-planning-defaults.md

#### Capability Coverage

- CAP-MIGR-01: last hop: read exercises on the rehearsed stack — the web reference flow in archive mode and the share-token parity gate (67 of 67, withdrawn stays withdrawn, figures from R2)
- CAP-SHAR-01: migration-gate proof over all 67 tokens; figure bytes reachable only through the token-gated route; a never-minted token answers the same withdrawn page as a withdrawn one, with the same status, body and cache headers, from the archive and from every edge cache in front of it; no separate not-found page exists; the reworded error shell still answers 502 + no-store and is never cached as a document
- CAP-CUT-01: supplies the origin resolver and the origin attribution that the flip deploy and its verify hop use; the flip itself is Sprint 08

---

### Sprint 06: Fulcrum runs on inference1
<a id="sprint-06-fulcrum-runs-on-inference1"></a>

**Sequence:** 6
**Timeline:** Phase 6
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `mcp-planner` · `cloudflare-workers-planner` · `trpc-planner` · `nextjs-planner` · `shadcn-ai-elements-planner` · `frontend-designer` (added by the 2026-11-11 delta replan; fused by `mastra-planner`)
**Milestone:** —

#### Human Testing Gate

**Gate:** With the hive on `kamino` stopped and disabled by `HOLO_HIVE_HOST=kamino holo hive stop`, `HOLO_HIVE_HOST=inference1` and the archive door address dead at `http://127.0.0.1:9/mcp`, one Fulcrum research run that finishes on `inference1`'s own native Postgres cluster, whose outbox held 0 deliveries before the run, shows in `holo hive deliveries --json` on the operator's machine as `"waiting": 1` with reason `ARCHIVE_UNREACHABLE`, `"host": "inference1"` and a `served_by` list naming only `inference1` or `inference2`, and that same `deliveryId` is still the one waiting after a `holo hive stop`, a release, a `holo hive start` and two reboots of `inference1`, the router coming back by itself after both and the hive only after the one that found it running.
**Entrypoint:** Operator CLI `holo` on the operator's Mac (PRD product surface 4): `holo hive start`, `holo hive stop`, `holo hive status --json`, `holo hive deliveries --json`, `holo hive run`, each acting on the one machine `HOLO_HIVE_HOST` names through Herdr; here `inference1`. `HOLO_HIVE_HOST=kamino` appears once, only for the stop that disables the hive there. A circulating share link at the public reader `https://docs.holocrnlib.com/d/<token>` (surface 1) is polled through the bring-up as the reader-side observation (T-HIVE-003). The one host-side action is each reboot of `inference1`.
**Shape:** product
**Before:** Observed 2026-11-11 at holocron `a6c93a134`, read-only. On the operator's Mac, `HOLO_HIVE_HOST=inference1 holo hive status --json` and `holo hive deliveries --json` each print `{"error": "hive_not_installed", "host": "inference1", "home": "~/fulcrum"}` with the stderr line `holo hive: hive_not_installed: no hive release is installed at ~/fulcrum on inference1. Ship one with scripts/hive-release.sh.` and exit 1. `hc machine ls` lists `inference1` connected on Herdr 0.1.16 (the others run 0.1.18). The only hive runs on `kamino`, the machine this sprint stops and disables (`state: idle`, pid 1891, version `f064fcaf2-u1`, one waiting test delivery from Sprint 03's gate). Production `holo clients list` shows no `fulcrum` client. On `inference1` (macOS 26.4.1 arm64, 64 GB, 29 GB of 460 GB disk free, auto-login set, `sudo` asks for a password): no `~/fulcrum`; eight `holocron-*` launch jobs loaded, with `holocron-mastra` on `*:4111` and `holocron-postgres` on `127.0.0.1:5432` from Homebrew's default data directory, and no Cloudflare tunnel or Tailscale serve exposing them; `rogueone.local-loop-fleet-proxy` on `127.0.0.1:4545`; the router on `127.0.0.1:4546` is a LiteLLM process started by hand (parent pid 1, no launch job) from a July config whose keyed `/model/info` lists only `implementer` and `orchestrator`; both minis' model servers advertise only `Qwen3.6-35B-A3B-MLX-8bit` and `Qwen3-Embedding-0.6B-4bit-DWQ`, and the fleet document assigns them neither `divergent` nor `convergent`; nothing listens on `127.0.0.1:9` or `:5433`; Homebrew `postgresql@18` and `pgvector` are installed, with no `docker`, `psql` or `uv` on the non-login PATH and Bun 1.2.19 at `~/.bun/bin/bun`. In the code, `holo hive` reads its supervisor with `systemctl --user` (`packages/platform/src/cli/commands/hive.ts:234`, `hive-lifecycle.ts`), `scripts/hive-host-prepare.sh` creates the database with `docker run` and the router as a systemd unit, `scripts/hive-survivor-copy.sh` uses `docker exec`, and two tests hard-code a machine name as the host.
**Demonstrates:** UC-HIVE-01
**Proves (ACs):** UC-HIVE-01: AC-1, AC-2, AC-3, AC-4
**Learns:** Does Fulcrum run on inference1 on its own — its own native database, the host's supervised router, the leftover stack off and the old hive stopped — and keep a finished run's delivery waiting through a stop, a release, a start and two reboots of that machine?
**Moves goals:** G2
**Upgrades:** Sprint 03 proved the hive's own-product checks on a machine outside this project, with a Docker-run database, systemd user units and a router the hive installed for itself. This sprint upgrades them to the PRD's host `inference1`: a native Postgres 18 + pgvector cluster, launchd jobs that start at boot, the host's own fleet router supervised, and the pool serving the hive's three roles.

**First integrated demonstration:** Real start: the hive on kamino stopped and disabled; on `inference1` the leftover `holocron-*` jobs unloaded, the hive's own cluster on its own loopback port under its own launch job, the host's router under its launch job serving `divergent`, `convergent` and `embed` from both minis, and the survivor copy loaded. Action: `HOLO_HIVE_HOST=inference1 holo hive start`, then one research topic with the door address dead. Observed: one `ARCHIVE_UNREACHABLE` delivery waiting on `inference1`, served only by the minis, still waiting after a stop, a release, a start and two reboots, while a 10-second poll of a circulating link reads 200 with its heading throughout. Needs Herdr to `inference1`, both minis' model servers, the fleet document and the owner's window. Smallest prerequisite group: items 3, 5, 7 and 8 (cluster, launchd supervisor, router launch job, pool roles). Proof and repair: mastra-implementer for the hive and `holo hive`; devops-engineer for the host, the router job and the fleet document; mcp-implementer for the retry leg; nextjs-implementer for the reader poll; review mastra-reviewer.

**Owner questions (answer before the sprint starts):**

- May the leftover Holocron system on `inference1` be switched off? Eight `holocron-*` launch jobs still run there from an August copy of the code: the old archive server on port 4111 (it listens on every network address), its Postgres on port 5432, the scheduler, zero-cache, the backup and WAL-archive jobs, a backup-alert sweep and a Docker disk guard. Nothing outside reaches them: no Cloudflare tunnel or Tailscale serve points at that machine. The plan prints what they hold, then stops and unloads all eight and moves their launch files into a dated folder; `rogueone.local-loop-fleet-proxy` and the oMLX model server keep running, and nothing is deleted. Two separate choices: (a) may its data be deleted to free disk — a Postgres data directory of about 50 GB (a 41 GB `holocron` database with 19 documents and 2 mission runs, `holocron_nonprod`, old test databases) and the 19 GB August checkout? If not, it stays on disk; the hive fits in the 29 GB free. (b) That checkout's `.env` holds a Cloudflare API token, R2 keys and model-provider keys, on the machine where Fulcrum's own archive key will live from Sprint 12. May it stay as it is, or should those keys be moved off or revoked? *Why:* PRD risk 25 makes the switch-off a blocking precondition that needs your word that nothing there is needed; only you know whether those 19 documents and those keys matter. *Waits on it:* item 2 (HIVE-003), item 3 (the native cluster, for disk)
- When may `inference1` be rebooted twice, in one window of about 30 minutes — once with the hive running, to show it and the router come back by themselves with the waiting delivery, and once after `holo hive stop`, to show the hive stays stopped while the router comes back? Other agent loops lose `implementer` on `inference1` while it restarts and reloads its models; the router's one restart under its new launch job (question 3) can use the same window. Who presses restart: `sudo` there asks for your password, so either you run `sudo shutdown -r now` on `inference1` when the step says so, or you allow the plan to use macOS's own Restart (`osascript -e 'tell application "System Events" to restart'`), which needs no password but can be held up by an app that asks to save. If you cannot give a window in this sprint, say so: the reboot proofs then move to the first reboot you allow, and this sprint's gate drops its reboot clause. *Why:* The reboot proofs (HIVE-008 AC-2 and AC-3, PRD risk 29) need a real reboot; it interrupts other work on that machine, and it needs your password or your permission. *Waits on it:* item 5 (launchd supervisor), item 7 (router launch job), item 14 (gate run)
- May the fleet document make both Mac minis serve Fulcrum's two chat models — `divergent` (a 28 GB model) and `convergent` (17 GB) — beside `implementer` (35 GB), and may the router on `inference1` be restarted once under a launch job so it comes back by itself after a reboot? Today that router (port 4546) was started by hand, nothing restarts it, and it serves only `implementer` and `orchestrator`, so Fulcrum cannot make a single call. The trade-off: during a Fulcrum run a mini's model server swaps models inside its 64 GB, so your other agent loops using `implementer` on that mini slow down or wait; the restart cuts that router off for under a minute, and afterwards it serves `implementer` and `orchestrator` as before plus Fulcrum's three roles. *Why:* The PRD (risk 24) decides these roles move to the pool, but the minis and that router are shared with your other agent loops, so only you can accept the slowdown and pick when the restart happens. *Waits on it:* item 7 (router launch job), item 8 (pool roles and the memory measurement)

**Sizing (provisional):** ~14 items · ~30–50 pts — Fourteen items on one machine. Sprint 03's hive code, CLI and outbox carry over. The weight is launchd in place of systemd inside `holo hive` (the widest unknown), a native cluster in place of Docker in three scripts, the macOS private world, the router's launch job and the pool roles, and two reboots. The other lenses' lower bands (21–42) left out the router's launch job and the pool roles, without which the gate cannot run. Sprint 03 was 63 points from nothing.

**Draft items** (from the size sketch; the task table is authored at promotion):

1. Stop and disable the hive on `kamino` with today's `HOLO_HIVE_HOST=kamino holo hive stop` and read it stopped, before anything starts on `inference1` and before item 5 removes the systemd path; kamino's database, container and files stay as they are, and its waiting test delivery is not carried over (risk 34) — `mastra-implementer`
2. HIVE-003 — inventory the leftover Holocron stack on `inference1` and print it; after the owner's yes, stop and unload its eight `holocron-*` launch jobs and move their launch files into a dated folder, keeping `rogueone.local-loop-fleet-proxy` and oMLX running; delete data, or move the old checkout's `.env` keys, only on the owner's separate answers (risk 25) — `devops-engineer`
3. The hive's own native Postgres 18 + pgvector cluster on `inference1`: its own data directory under the hive home, its own loopback port, its own boot-time launch job; created with Homebrew's `initdb`/`pg_ctl`, never `docker` and never Homebrew's default data directory (risk 35) — `mastra-implementer`
4. `scripts/hive-host-prepare.sh`, `scripts/hive-survivor-copy.sh` and `survivor-source.ts` reach that cluster with `psql` on its own port instead of `docker exec`; prepare writes `~/fulcrum/hive.env` mode 0600 and changes only the lines it owns (the database address), so it never drops a door address or key a later sprint adds; the door address stays dead at `http://127.0.0.1:9/mcp` and no archive key is written; the host's `fulcrum` database is loaded once from a host-built `hive_source` with one `hive_survivor_copy` watermark row (risk 35; CAP-CUT-01) — `mastra-implementer`
5. `holo hive start|stop|status` act on a launchd agent on a macOS host instead of `systemctl --user`: KeepAlive restarts a crash, `stop` disables the job so it holds through a reboot, a reboot brings a running hive back, and the router's job is left alone. The three lifecycle lines stay word for word with the host substituted (`started hive on <host> (pid <N>, version <V>)`, `stopped hive on <host>; the unit is disabled until holo hive start`, `hive already stopped on <host>; nothing changed`); every failure code and JSON key stays (`hive_unit_unreadable` and its `unit` field hold the launchd label); only the six sentences that name `systemctl` or "the user manager" (hive-lifecycle.ts:332,375,383,390,421; hive.ts:350-352) are rewritten to name launchd and a fix that runs there (HIVE-008 on launchd, with AC-2/AC-3) — `mastra-implementer`
6. HIVE-004's private hive world on a macOS host: per test, a private home, a private launch agent and a private database in the hive's own cluster (as Sprint 03 used a private database in its container), a dead door address and no key, and nothing of it left after SIGINT to the process group, within a per-run disk budget (29 GB free) — `mastra-implementer`
7. The host's router (`inference1`, port 4546 from the fleet document) runs under its own boot-time launch job, rendered from the host's fleet document with the existing LiteLLM install (pipx; `uv` is absent); prepare never overwrites that document; the hand-started process is replaced once; it keeps serving `implementer` and `orchestrator` to other agent loops; one router per host, so `fleet start --only router` must not start a second (FLEET-001, from Sprint 19; risk 29) — `devops-engineer`
8. The fleet document has both minis serve `divergent`, `convergent` and the embedder, their model servers advertise those weights, and the router's keyed `/model/info` lists the hive's three roles; one full hive run is measured beside `implementer`, recording peak memory on `inference1` and whether any call ended `FULCRUM_MODEL_MEMORY_REFUSED`, where Sprint 17's committer can read it (risk 24 — the hive's three-role slice of ROLE-003, from Sprint 19; risk 28) — `devops-engineer`
9. `scripts/hive-release.sh` and prepare's pnpm store ship a release to a darwin-arm64 host with the host's own Bun (`~/.bun/bin/bun`, not on the non-login PATH), prepare's checks use `shasum` where `sha256sum` is absent, and Herdr on `inference1` (0.1.16; the other machines run 0.1.18) is brought to the fleet's version if its `hc file` calls answer `needs_update`, which `holo hive` would otherwise read as `host_unreachable` — `mastra-implementer`
10. Sprint 03's hive tests (`fleet-router`, `host-prepare`, `models-from-pool`, `run-refusals`, `mission-manifest-identity`) read the host from `HOLO_HIVE_HOST` and name no machine, and `check-role-only` fails the build on a machine name in the hive test lane; the lane is `packages/platform/tests/integration/hive/`, never `packages/archive/tests/sprint-06/` (risk 34) — `mastra-implementer`
11. On the self-serving host, `served_by` reads `inference1` and/or `inference2` and never `127.0.0.1`, `localhost`, `local` or null (fleet-router.ts:317 runs for real for the first time); router failure sentences stay word for word and contain no `127.0.0.1`, `:4545` or `:4546` (risk 26) — `mastra-implementer`
12. The delivery-retry leg proven again on the real host: `ARCHIVE_UNREACHABLE` on the 30/60/120/300/900/1800-second clock, no key sent, no content leaving the host, and kamino's delivery `23ead760-082a-48f9-93a0-afdc0807dcbf` absent from `inference1`'s list — `mcp-implementer`
13. A circulating share link polled every 10 seconds with its heading stays 200 across the leftover-stack retirement and the hive's stop, release, start and reboots (T-HIVE-003; RDR-002's landed poller; a gate step, no new code) — `nextjs-implementer`
14. Gate run on `inference1`: Sprint 03's own-product checks (router roles, a run from an outbox at 0 with the door dead, no listening socket, stop/release/start, crash restart, `host_not_set`), then both reboots in the owner's window — `mastra-implementer`

**Takes over from other sprints:**

- HIVE-003: Owned here (all five lenses agree). PRD risk 25 puts it back on the hive's path. Sprint 16 drops it.
- HIVE-008 AC-2/AC-3: Owned here, in the owner's reboot window (question 2). The launchd supervisor is new code in this sprint, risk 29 asks for a real reboot "in the first hive sprint", and Sprint 14's gate reboots `inference1` before Sprint 16 runs. Sprint 16's J-DECOMMISSION replays both. Fallback if the owner gives no window here: the gate drops its reboot clause, both proofs move to the first reboot he allows (at the latest Sprint 14's), and that sprint gains them.
- HIVE-008 AC-6: Stays on Sprint 13 (see settled).
- FLEET-001 and ROLE-003's three-role slice: Taken from Sprint 19: without them the hive cannot make one call on `inference1`, and the router cannot survive a reboot.

**What Sprint 07 consumes from this sprint:**

- the HIVE-004 private hive world on a macOS host (item 6): private home, launch agent and database in the hive's cluster, reached with `psql`
- the launchd lifecycle lines word for word (item 5): `started hive on inference1 (pid <N>, version <V>)`, `stopped hive on inference1; the unit is disabled until holo hive start`, `hive already stopped on inference1; nothing changed`
- the production hive on `inference1` under its launch job, and `scripts/hive-release.sh` releasing to it (items 5 and 9)

**Test lane:** packages/platform/tests/integration/hive/ (the hive lane Sprint 03 used); nothing for this sprint goes under packages/archive/tests/sprint-06/

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-HOST01-1/1 | `a6c93a134:01-scope.md`: "`kamino` is not part of this project: Fulcrum never runs on it, and nothing in this work names it as a host (owner, 2026-11-11)." | The owner, who decides which machines this project runs on | Fulcrum runs on the host the PRD names, and no gate, test or setting treats any other machine as its host. | Work proven on a machine outside the project passes for proof on the real host, which then fails when the owner relies on it. | After this sprint a hive process runs on kamino, or a hive test or gate step resolves its host to a machine other than the one `HOLO_HIVE_HOST` names. | integrated | The owner reads `holo hive status --json` and the host is the one he chose. | kamino's database, container and files are left untouched | candidate |
| OBL-HOST01-2/1 | `a6c93a134:11-technical-requirements/00-planning-defaults.md`: "Only one hive runs at a time." | The owner, whose deliveries must never come from two hives | Before a hive starts on `inference1`, the hive elsewhere is stopped and its launch job disabled. | Two hives run and later deliver or collect under one identity, so research is duplicated and the cockpit's last report mixes two machines. | At any moment after the start on `inference1`, a second product hive runs on another machine. | integrated | Each host's own supervisor, read from the operator's Mac. | The stopped hive's data is left alone; Private test worlds, which hold no key and a dead door address, may run beside the hive | candidate |
| OBL-HOST01-3/1 | `a6c93a134:11-technical-requirements/00-planning-defaults.md`: "a separate native Postgres 18 cluster with pgvector on the host, with its own data directory and its own port, listening on loopback only and started at boot by its own launch job. It is never the leftover `holocron-postgres` cluster on that machine, and the host needs no container runtime" | The owner, whose research trail must not live inside a system he is retiring | The hive's data lives in its own cluster that starts at boot, apart from the leftover Holocron database, with no container runtime. | Retiring the old Holocron system takes the hive's data with it, or the hive cannot start because a container runtime is missing. | The hive's tables are on port 5432 or in Homebrew's default data directory, the hive needs `docker`, or after a reboot its database does not answer until a person starts it. | integrated | The host's launch jobs and the hive's own `psql` port, read during the gate. | The leftover database is never written by the hive; The cluster listens on loopback only | candidate |
| OBL-HOST01-4/1 | `a6c93a134:11-technical-requirements/00-planning-defaults.md`: "the router and the hive start at boot and restart after a crash on the host. A person never has to start them after a reboot." | The operator, who should never have to log in to a mini to bring research back | The host's router and a running hive come back by themselves after a crash or a reboot; a stopped hive stays stopped. | A power cut silently ends research until someone notices; today the router on `inference1` has no launch job at all. | After a reboot of `inference1`, the router does not answer its role check, or a hive that was running is not, until a person starts it. | integrated | The router's keyed `/model/info` and `holo hive status --json` after two real reboots. | A stopped hive stays stopped through the reboot; The router keeps serving the fleet's other roles | candidate |
| OBL-HOST01-5/1 | `a6c93a134:11-technical-requirements/08-technical-risks.md`: "inventory it, confirm with the owner that nothing there is needed, retire the jobs, then free the disk. Never reuse that database or clone for the hive. Keep `rogueone.local-loop-fleet-proxy`, which belongs to another system. Look before deleting." | The owner, whose old system on `inference1` may hold something he wants, and whose other systems share that machine | The leftover Holocron jobs stop on purpose after the owner confirms them, nothing of another system is touched, and nothing is deleted without his yes. | The old system keeps using the memory and disk the hive needs, or an agent deletes data the owner wanted, or stops another system's proxy. | At gate time a `holocron-*` launch job is still loaded, `rogueone.local-loop-fleet-proxy` or oMLX is not running, or data was deleted without the owner's recorded yes. | task | The host's launch-job list and the printed inventory. | rogueone.local-loop-fleet-proxy keeps running; oMLX keeps running; The leftover data stays on disk unless the owner said delete | candidate |

Guidance alternatives:

- OBL-HOST01-1 · GUIDE-HOST01-1: Read the host only from the one host setting. → Make every hive test and script read `HOLO_HIVE_HOST`. → Every hive check passes with `HOLO_HIVE_HOST=inference1`, and no hive test names another host.
- OBL-HOST01-2 · GUIDE-HOST01-2: Stop and disable the old hive first. → Read the other host's status before `holo hive start` on `inference1`. → The other host reads stopped while `inference1` reads idle.
- OBL-HOST01-3 · GUIDE-HOST01-3: Give the hive its own data directory, port and launch job. → Check which cluster and port the hive's tables are in. → The hive's tables answer only on the hive's own port, and that cluster is back after a reboot.
- OBL-HOST01-4 · GUIDE-HOST01-4: Run the router and the hive under launch jobs that start at boot and restart on exit. → Check what starts each process after a reboot. → After each reboot the router answers its three roles, and the hive is back only if it was running.
- OBL-HOST01-5 · GUIDE-HOST01-5: Print the inventory before touching anything. → Unload the jobs and move their launch files aside rather than deleting them. → No `holocron-*` job is loaded and the two other systems still answer.

Carried from Sprint 03's map: OBL-HIVE01-1/1, OBL-HIVE01-2/1, OBL-HIVE01-3/1, OBL-HIVE01-4/1, OBL-HIVE01-5/1, OBL-HIVE04-2/1. Carry these rows from Sprint 03's Holdout Promise Map verbatim, with the encounter re-pointed to the hive on `inference1`. OBL-HIVE01-4/1 is coverage `candidate` for both halves here (crash and reboot). OBL-HIVE04-1/1 is not carried: its first real cut stays with Sprint 13.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### PRD Coverage

- 06-uc-hive.md
- UC-HIVE-01
- T-HIVE-001
- T-HIVE-002
- T-HIVE-003
- T-HIVE-018
- T-HIVE-021 (hive half: a stop holds through a reboot of `inference1` while its router answers; Sprint 14 closes it from the cockpit)
- T-HIVE-023 (proven again on `inference1`)
- 01-scope.md (Constraints: the host is `inference1`; `kamino` is not part of this project)
- 11-technical-requirements/00-planning-defaults.md (Inference host: Host, The hive's Postgres, Router, Pool, Host setting, Machine names, Supervision; Fulcrum survivor)
- 11-technical-requirements/02-system-components.md (Fulcrum local Postgres; fleet router on the host)
- 11-technical-requirements/08-technical-risks.md (risks 24, 25, 26, 28, 29, 32, 34, 35)
- 11-technical-requirements/09-capability-chains.md (CAP-HOST-01, CAP-DELIV-01, CAP-CUT-01)
- J-DECOMMISSION (its two reboot legs, first proven here)

#### Capability Coverage

- CAP-HOST-01: run half on `inference1` plus supervision — the host setting over Herdr, the native cluster, the host's keyed loopback router with the port from the fleet document and its launch job, the role check, pool calls with the serving machine recorded, launchd for the hive, two real reboots, `host_not_set`, one hive at a time. Not the unreachable-host proof (Sprint 13) and not the configuration half (Sprint 19).
- CAP-DELIV-01: hive side, first hop and first failure mode re-proven on `inference1`.
- CAP-CUT-01: the survivor proof on `inference1`'s fresh database, with its watermark, that Sprint 18's switch-off waits on.

---

### Sprint 07: Ship Updates Without Readers Noticing, And Hear About Trouble
<a id="sprint-07-ship-updates-and-hear-about-trouble"></a>

**Sequence:** 7
**Timeline:** Phase 7
**Fidelity:** committed
**Proposed by:** `cloudflare-workers-planner` · `mcp-planner` · `nextjs-planner` · `mastra-planner` · `ghactions-planner` (consulted; no task) — re-planned by the 2026-11-11 delta (fused by `cloudflare-workers-planner`)
**Milestone:** —

#### Human Testing Gate

**Gate:** Done means the operator can change either product without a reader failing once and is told within five minutes when the pages or the door break, proven by one drill: a 10-second poll of a live share link shows zero failed opens through the hive update on `inference1` and the website promotions (steps 15–32 and 41), while steps 18–20 prove the promotion gate rejects a deliberately broken archive upload (previous version still serving), after which editing the production canary page to answer HTTP 200 without its marker raises exactly one `holocron: WRONG CONTENT` message and breaking only the archive door raises exactly one `holocron: DOOR` message, each in the alert channel within 5 minutes.
**Entrypoint:** Public reader `/d/<token>` poll (PRD surface 1), operator CLI `holo hive stop|start` acting on the hive's host `inference1` through `HOLO_HIVE_HOST` (surface 4), agent door called by a real MCP client (surface 3), and the `holocron-monitor` alert the operator receives (surface 5).
**Before:** Observed 2026-11-04 at holocron fcf04b190 (the pack named 8d5ae5f56; main moved). `test -d packages/monitor` fails: there is no monitor. packages/archive/package.json has `"deploy": "wrangler deploy"` and no promote, versions-upload or rollback script; AGENTS.md § Archive Worker tells the operator to run `npx wrangler deploy --env preview` then `npx wrangler deploy`, with no check in between. `wrangler deployments status` shows production holocron-archive at (100%) 39f674f2-b523-4ade-8be3-00f7043ac442 and holocron-archive-preview at (100%) 3b458124-d1bc-4638-8a85-1ade6ccc5563 (the preview one moves as Sprint 02 deploys). packages/web deploys with `vinext build && wrangler deploy`. `./bin/holo hive status` prints `unknown command: hive`. .github/workflows holds archive-door.yml (on push and pull_request) and no workflow that deploys to production or watches production. `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` answers 200 with the title `The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory`; `https://holocron-archive.justin-d51.workers.dev/mcp` answers 401 to an unkeyed call. `packages/web/scripts/poll-circulating-token.sh` sleeps a fixed 1 second and discards the body (`curl -s -o /dev/null`), so it records only the status and cannot honour a 10-second interval or catch a 200 with the wrong content. Nothing probes either address, so a break of either raises no message anywhere. Re-observed 2026-11-11 at holocron a6c93a134, after the 14 tasks landed: (a) hive legs — `HOLO_HIVE_HOST=inference1 ./bin/holo hive status --json` prints `{"error": "hive_not_installed", "host": "inference1", "home": "~/fulcrum"}` and exits 1, so steps 1 and 28–30 cannot pass until Sprint 06 lands; (b) the production monitor from MON-001 is already deployed with `ALERT_WEBHOOK_URL`, `CANARY_URL` and `DOOR_PROBE_KEY` set, `pnpm -C packages/monitor run status` prints `pages ok`, `door ok`, `last probe 45s ago`, a heartbeat line and `monitor alive`, and the `monitor` client was last used minutes ago (a revoked `monitor-s06` row also exists), so steps 6–8 check what exists and no longer create it; (c) no `promotion` client exists yet, so step 13 still starts red.
**Demonstrates:** UC-ARCH-05
**Shape:** product
**Proves (ACs):** UC-ARCH-05: AC-1, UC-ARCH-05: AC-2, UC-ARCH-05: AC-3, UC-ARCH-05: AC-4
**Learns:** Can the operator ship an archive, website or Fulcrum update without a reader's link failing once, with Fulcrum on its real host `inference1`, and does the outside watch name the pages or the door within five minutes when either breaks?
**Moves goals:** G1
**Forecast:** 5 waves × 0.6 d/wave = ~3 d (measured) · horizon 3 d · fits
**Plan approval:** owner-delegated on 2026-11-04 (the owner answered \"just do your job\"; the planning session approved \"Commit this sprint?\" and \"Write task files?\" on the owner's behalf). The owner questions below stay open.

**NAMES:** The hive's host is `inference1`, read from `HOLO_HIVE_HOST` (PRD 01-scope Constraints; Planning defaults § Inference host). Sprint 06 brought the hive up there, and the private hive world the rehearsal and HUPD-001's flow use is Sprint 06's harness on that host (a launchd job plus its own database in the hive's native cluster). No step, test or task names another machine as the hive's host.

**First integrated demonstration:** Real start: the Sprint 01 preview stack (real D1 and R2) with the `holocron-monitor` Worker deployed on its cron and `HOLO_HIVE_HOST=inference1` set on the operator's machine; product action: poll a live share link every 10 seconds while a deliberately broken archive version is uploaded and refused promotion, then run `holo hive stop`, `scripts/hive-release.sh` and `holo hive start` against the Sprint 06 hive on `inference1`, then edit the production canary page to answer 200 without its marker, then break only the agent door; observed: zero failed opens and exactly one `holocron: WRONG CONTENT` and one `holocron: DOOR` message in the alert channel inside the receipt bound. Needs: Cloudflare account through wrangler, the `monitor` client key from Sprint 01, an alert receiver, and the Sprint 06 hive on `inference1`. Smallest prerequisite group: Sprint 01 door plus the `monitor` key, Sprint 03 `holo hive` commands, and the Sprint 06 hive on `inference1`. Proof and repair owned by cloudflare-workers-implementer, reviewed by cloudflare-workers-reviewer.

**Owner questions (answer before START):**

- Where should the monitor send its alerts? Name the receiver (for example an ntfy topic, or another webhook) and say who keeps its secret address. Also say whether one channel is enough, or whether a second should be added in case the first is down. — needed by MON-003, MON-004, MON-005
- May the drill, in one window of about 60 minutes, do all of these to production: (1) edit the canary page so it answers 200 without its marker for about 6 minutes, then restore it; (2) break the production archive door for about 6 minutes by deploying a version with a blank public address past the promotion check, then roll it back with one command; (3) promote one good archive version to full traffic in steps and roll it back; (4) upload a broken website version to the live site (it takes no readers and is removed) and then promote one good, rebuilt website version; (5) stop, update and start Fulcrum on its host `inference1` for about 3 minutes, which may cut off a research run in progress? If yes, when? Only the Fulcrum hive stops: the model router and the model servers on `inference1` keep running, so other agent loops are not interrupted. *Why:* Item (5) changed on 2026-11-11: the hive's host is `inference1`, not the machine the earlier text named. Stopping the hive there is the real operator action the gate proves, and it is the one item that can cut off a live research run. — needed by SHIP-001, MON-003, MON-004, RDR-001, RDR-003, HUPD-001, DPRB-002
- May the plan create one new public document titled `Holocron health canary` in your production library through today's agent door, share it at a link only the health watch uses, and let the drill edit it? It holds no private text. Note it adds one row to your library and one share link, so the counts `67` in the later migration sprints read `68` if this sprint runs first. — needed by RDR-001, MON-003
- May the plan add two read-only clients to the production agent door? `monitor` is used by the health watch, with its secret stored only inside the monitor Worker. `promotion` is used by the check that runs on your laptop before an archive update goes live, with its secret kept in the repo's ignored `.env` as `HOLO_KEY_PROMOTION` (or in your password manager if you prefer). Both can only read, and each can be revoked alone with `holo clients revoke <name>`. — needed by DPRB-001, DPRB-002, MON-003, SHIP-001
- Should an update to the website itself (the holocron-web Worker behind docs.holocrnlib.com) follow the same rule as an archive update: tried first on the canary page, and refused if it breaks it? If yes, this sprint uploads trial versions of the live website that take no readers, and switches the live site once to a rebuilt copy of today's code. — needed by RDR-003
- Should the pages-down alert also be proven on production, by stopping the device's public origin for about 4 minutes so every share link fails for that time? The plan's default is NO: the pages-down alert is proven on a throwaway copy of the pages with a real monitor, a real cron and a real receiver, and production is only broken in the ways that harm no reader (the canary content and the door). — needed by MON-003
- Apart from the one drill window in question 2, may two of this sprint's checks touch production each time they run while the work is built and reviewed (a few runs each)? The canary check changes the canary page so it answers without its marker for up to 2 minutes, then changes it back. The website check uploads a broken trial version of the live website (it takes no readers and is removed), then switches the live website to a rebuilt copy of the code under review. — needed by RDR-001, RDR-003

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-ARCH-05-1/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can update Fulcrum while a share link keeps opening during and after the update" | A reader holding a circulating share link, and the operator updating the research product | Updating Fulcrum never interrupts or changes what a share link shows. | A reader the operator sent a link to finds it broken or altered while the operator is doing routine work. | A link that was opening stops opening, or shows different content, at any moment during or after the Fulcrum update. | integrated | On an ordinary day the operator updates the research product on his own machines while someone is reading a link he sent; the reader should never notice. | The link keeps showing its own document and figures; Withdrawn links stay withdrawn; Finished research waiting on the host is not lost by the update | candidate |
| OBL-ARCH-05-2/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can see the previous version keep serving when an archive update fails" | Readers of circulating links, and the operator shipping an archive update | A failed or rejected archive update leaves the previous working version serving readers. | One bad deploy takes the public pages down for everyone holding a link, as happened before for six days. | After an archive update that fails or is rejected, a reader sees an error or the broken version instead of the working page. | integrated | The operator ships an archive change that turns out to be broken; the people reading his links never see it. | A later good update can still be promoted; The working share page stays working while the bad update is refused; The monitor keeps watching through the bad update | candidate |
| OBL-ARCH-05-3/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can be told within minutes, by a health watch probing from outside, when the public pages or the agent door stop serving correctly" | The operator, and the readers and agents who depend on the pages and the door | When the public pages or the agent door stop serving correctly, the operator is told promptly, and the message says which one broke. | Readers meet a broken page or a dead door and the operator finds out days later. | The pages or the door stop serving correctly and no message reaches the operator in the stated receipt time, or the message does not say which one broke. | integrated | The operator is away from the product; a message on his own channel is how he learns something broke before a reader tells him. | A healthy system raises no message; A single passing hiccup does not raise a message; A door-only failure is reported as the door, not as the pages | candidate |
| OBL-ARCH-05-4/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can be told within minutes when the public pages serve wrong content while still answering successfully" | The operator and the readers who would be shown the wrong thing | A page that answers normally but shows the wrong content is caught and reported, and is distinguishable from a page that is down. | Readers are shown a wrong page for as long as nobody looks, because every ordinary health check says the page is fine. | The pages show wrong content while answering normally and the operator hears nothing, or hears the same message as for a page that is down. | integrated | An edit or a bad deploy replaces a shared page with something else but keeps it answering; only a check of the page's content can see it. | A down page still produces its own, different message; A page with the right content raises no message | candidate |
| OBL-ARCH-05-5/1 | `3c37a9bc8:11-technical-requirements/09-capability-chains.md`: "monitor is a separate Worker no archive deploy can kill" | The operator who relies on the watch during a bad archive deploy | A bad archive update cannot silence the watch that is meant to report it. | The one update that breaks the pages is also the one that disables the alert, so nobody hears about it. | After a bad archive update, the watch stops reporting. | integrated | The warning has to survive the failure it warns about. | The watch keeps probing through the update; The watch has no access to anything the operator did not give it | candidate |
| OBL-ARCH-05-6/1 | `3c37a9bc8:11-technical-requirements/09-capability-chains.md`: "dead monitor → daily heartbeat silence is itself an alert." | The operator | If the watch itself dies, its daily silence is itself a warning. | A dead watch looks the same as a healthy one: quiet. | The watch is dead and the operator hears nothing. | integrated | The operator learns that his safety net has a hole in it. | A live watch sends its daily sign of life | deferred — Needs the monitor to have run for a day, which a single-sitting gate drill cannot show, and no T-* criterion carries it; the first-contact step checks it after a day. |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-ARCH-05-1 · GUIDE-1: Keep the reader's path independent of the research host and its update. → Find anything in the update path that touches the public pages or the archive deploy, and separate it. → The same link opens with its own content throughout a repeated stop and start of the research product.
- OBL-ARCH-05-2 · GUIDE-1: A candidate version must be judged on its own address before it takes any reader traffic. → Check what the promotion step actually tests, and make a broken candidate fail there. → A deliberately broken candidate is refused and a reader's page keeps working throughout.
- OBL-ARCH-05-3 · GUIDE-1: The watch must run outside the thing it watches and must report each failing part by name. → Check that the watch is a separate deploy unit and that each failing part has its own message. → A pages-only failure and, in a separate run, a door-only failure each produce one correctly named message without a hand-fired check.
- OBL-ARCH-05-4 · GUIDE-1: Judge the page by what it says, not by whether it answers. → Check that the watch compares page content to what is expected, not only the response status. → A page answering normally with the wrong content raises a wrong-content message that differs from the down message.
- OBL-ARCH-05-5 · GUIDE-1: Keep the watch's deploy independent of the archive's. → Check that no archive deploy step changes or removes the watch. → The watch still raises its messages after a broken archive update has been attempted.
- OBL-ARCH-05-6 · GUIDE-1: The sign of life must come from the watch, not from a person. → Check that the heartbeat is sent on a schedule by the watch itself. → A heartbeat message is received on its schedule and its absence is reported.

#### Test Steps

**Test Steps:** *(43 — each runnable by a stranger verbatim; step 43 is first contact)*
1. In one terminal on the operator Mac run `cd ~/Projects/holocron && set -a && . ./.env && set +a && export HIVE_HOST=inference1 HOLO_HIVE_HOST="$HIVE_HOST" READER_TOKEN=mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328 && test -n "$HOLO_KEY_MCP" && test "$HIVE_HOST" = inference1 && hs() { HOLO_HIVE_HOST="$HIVE_HOST" ./bin/holo hive status --json | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["host"], d["state"], "pid=%s" % d["pid"], d["router"]["state"], sorted(k for k,v in d["router"]["roles"].items() if v))'; }; dep() { for p in archive web; do (cd ~/Projects/holocron/packages/$p && npx wrangler deployments list --json 2>/dev/null | python3 -c "import json,sys; d=json.load(sys.stdin)[-1]; print('$p', d['id'], ' '.join(sorted(v['version_id'] for v in d['versions'])))"); done; }; hs` — `inference1 idle pid=<N> ready ['convergent', 'divergent', 'embed']`. Every later step runs in this terminal. The research product runs on its host `$HIVE_HOST`, `inference1`, where Sprint 06 brought it up, and the reader link is a real circulating share token. The same terminal loads the ignored `.env` without echoing it, so the archive key is exported as `HOLO_KEY_MCP` for the canary commands in steps 3, 33, 36 and 38.   `exercises: —`
2. Run `export ALERT_POLL_URL='<the read address of the alert channel the owner named, ending in ?poll=1; for ntfy: https://ntfy.sh/<topic>/json?poll=1>'; alerts() { curl -s "${ALERT_POLL_URL}&since=$1" | python3 -c 'import json,sys; [print(m["time"], m.get("title","")) for m in map(json.loads, filter(str.strip, sys.stdin)) if m.get("event")=="message"]'; }; alerts 15m | grep -c 'holocron: '` — `0`. The alert channel holds no `holocron: ` message from the last 15 minutes, so every count below starts from a quiet channel.   `exercises: —`
3. With `CANARY_TOKEN` exported (the value `node packages/web/scripts/canary-page.mjs create` printed once when RDR-001 landed, recorded in its `## Handoff`) run `export CANARY_TOKEN; node packages/web/scripts/canary-page.mjs status` — `canary https://docs.holocrnlib.com/d/<CANARY_TOKEN>: 200, marker holocron-canary-serving present`, exit 0. The dedicated canary page exists on the production reader, is not one of the circulating links, and carries its marker.   `exercises: RDR-001`
4. Open `https://docs.holocrnlib.com/d/$CANARY_TOKEN` in a private browser window and take a screenshot — the heading reads `Holocron health canary` and a paragraph reads exactly `holocron-canary-serving`.   `exercises: RDR-001`
5. Run `pnpm -C packages/monitor run deploy` — the deploy succeeds. The monitor ships from its own folder with its own database, and nothing in the output names `holocron-archive`.   `exercises: MON-001`
6. Run `pnpm -C packages/monitor run status; echo "exit=$?"` — the lines `pages ok` and `door ok`, a line `last probe <N>s ago` with N at most 120, a line `heartbeat none yet` or a line `heartbeat <UTC time> (<H> h ago)`, a line `monitor alive`, and `exit=0`. The monitor deployed in the previous step is already configured and probing: it was set up when MON-001 and MON-004 landed, so this step checks it and does not create it. A monitor with no secrets reports `monitor UNCONFIGURED (missing: ...)` and exit 1; that case is proven on a throwaway monitor by MON-004's own test, never by emptying the production monitor's secrets.   `exercises: MON-004, MON-003`
7. Run `bin/holo clients list | grep '^monitor '` — exactly one row, reading `monitor`, MAY `read`, a LAST USED UTC time within the last 2 minutes of `date -u` and no REVOKED date. The monitor's own door key already exists and is in use; this step issues no key. (A revoked `monitor-s06` row, if listed, is not matched by this grep.)   `exercises: DPRB-001, MON-001`
8. Run `pnpm -C packages/monitor exec wrangler secret list | python3 -c 'import json,sys; print(sorted(s["name"] for s in json.load(sys.stdin)))'` — `['ALERT_WEBHOOK_URL', 'CANARY_URL', 'DOOR_PROBE_KEY']`. The three secrets are set by name and no value is shown.   `exercises: MON-001`
9. Run `sleep 150; pnpm -C packages/monitor run status; echo "exit=$?"` — the lines `pages ok` and `door ok`, a line `last probe <N>s ago` with N at most 120, a line `heartbeat none yet` or a heartbeat line, and `exit=0`. The monitor probes the canary page and the production door on its own cron.   `exercises: MON-003, MON-004, DPRB-001`
10. Run `bin/holo clients list | grep '^monitor '; sleep 120; bin/holo clients list | grep '^monitor '` — two lines, each reading `monitor`, MAY `read`, a LAST USED UTC time and no REVOKED date; the second LAST USED is at least 1 minute later than the first. The deployed monitor opens the production door with its own key every minute.   `exercises: DPRB-001`
11. Run `timeout 100 pnpm -C packages/monitor exec wrangler tail --format json | grep -m1 -o '"cron":"[^"]*"'` — `"cron":"* * * * *"`. A real scheduled invocation of the monitor was seen in production at its declared cadence, which closes the open question of what fires the cron.   `exercises: MON-003`
12. Run `rm -rf /tmp/s6-mon && pnpm -C packages/monitor exec wrangler deploy --dry-run --outdir /tmp/s6-mon >/dev/null 2>&1; grep -c -E 'inference1|inference2|tail011a51|HOLO_HIVE_HOST' /tmp/s6-mon/index.js` — `0`. The monitor bundle names no Fulcrum host, so it cannot probe the research product.   `exercises: MON-003`
13. Put the pre-promotion check's key into the ignored `.env` without showing it: run `K=$(bin/holo clients issue promotion --scopes archive:read | sed -n 's/^secret: //p') && test -n "$K" && printf 'HOLO_KEY_PROMOTION=%s\n' "$K" >> .env; unset K; grep -c '^HOLO_KEY_PROMOTION=holo_' .env` — `1`, no secret on screen. `bin/holo clients list | grep -E '^(monitor|promotion) '` prints two rows, both MAY `read`.   `exercises: DPRB-002`
14. Rehearse the whole drill on throwaway Workers first: run `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` — the run takes about 25 minutes and ends with `1 passed`; its log shows `poll: 0 failed of <N>`, `promotion: refused`, `hive: stopped then started`, one `holocron: WRONG CONTENT` and one `holocron: DOOR` message each inside 300 seconds. Nothing in production was touched. The rehearsal's private hive world is built on the host `HOLO_HIVE_HOST` names (`inference1`, exported in step 1) with its own launch job and its own database in the hive's Postgres cluster, and is removed when the run ends.   `exercises: MON-005, MON-002, MON-003, SHIP-001, HUPD-001, HUPD-002, FIX-GATE-06-1`
15. Run `mkdir -p .tmp/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble && (POLL_INTERVAL_SECONDS=10 POLL_EXPECT='The Factory as One Harness Runtime' POLL_MAX_SECONDS=7200 bash packages/web/scripts/poll-circulating-token.sh "$READER_TOKEN" docs.holocrnlib.com > .tmp/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log 2>&1 &); sleep 25; tail -2 .tmp/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log` — two lines, each `<UTC time> 200`. A live share link is now opened every 10 seconds, and a sample that answers 200 without its expected text would end `content-mismatch` instead. It runs to the last-but-one step. RDR-002 supplies `POLL_INTERVAL_SECONDS` and `POLL_EXPECT`; without it today's script sleeps 1 second and records only the status.   `exercises: RDR-002, HUPD-001`
16. Run `dep | tee /tmp/s06-deploys-before.txt; PREV=$(awk '$1=="archive"{print $3}' /tmp/s06-deploys-before.txt); echo "PREV=$PREV"` — two lines `archive <deployment id> <version id>` and `web <deployment id> <version id>`, then `PREV=<the archive version id>`. These are the versions serving before the bad upload.   `exercises: SHIP-001`
17. Run `node packages/archive/scripts/check-forward-only-migrations.mjs; echo "exit=$?"; rm -rf /tmp/s6-mig && cp -R packages/archive/migrations /tmp/s6-mig && echo 'ALTER TABLE documents DROP COLUMN title;' > /tmp/s6-mig/0099_drop_title.sql && node packages/archive/scripts/check-forward-only-migrations.mjs --dir /tmp/s6-mig; echo "exit=$?"` — first `forward-only ok: <N> migrations` and `exit=0`, then `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and `exit=1`. The real migrations only add, and a migration that drops a column is refused.   `exercises: SHIP-002`
18. Run `pnpm -C packages/archive run promote -- --var 'PUBLIC_DOCS_ORIGIN: '; echo "exit=$?"` — the output names the uploaded candidate version id and its Version Preview URL, then `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500`, `handshake: FAIL DOOR_HTTP HTTP 500`, `candidate door: FAIL`, `PROMOTION REFUSED: <candidate id> was not deployed`, and `exit=1`. A deliberately broken archive version (its public address variable is blank, so the door answers 500) was uploaded, judged on its own address and refused.   `exercises: SHIP-001, DPRB-002`
19. Run `dep | diff - /tmp/s06-deploys-before.txt && echo same` — `same`. The refused version took no traffic and created no deployment of the archive Worker or of the website Worker.   `exercises: SHIP-001`
20. Run `set -a; source .env; set +a; DOOR_TARGET_KEY=$HOLO_KEY_PROMOTION pnpm -C packages/archive run check:candidate-door https://holocron-archive.justin-d51.workers.dev/mcp | grep -E '^(default deny|handshake|stateless|admission):'` — four lines: `default deny: ok 401 KEY_UNKNOWN`, `handshake: ok holocron-archive`, `stateless: ok no mcp-session-id`, `admission: ok KEY_SCOPE_MISSING archive:write`. A real MCP client finds the previous version still serving at the production door. The `catalog` line is left out on purpose: it compares the door with this checkout's tool list, which the previous version may predate, and the promotion step is where that list is promoted.   `exercises: DPRB-002, SHIP-001`
21. Run `grep -cv ' 200$' .tmp/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log` — `0`. The share link has not failed once since the poll began. (Today the share pages are served from the device, so this line is context for the refused upload, not its proof; the proof is the two steps above. The website Worker is protected in the next three steps.)   `exercises: RDR-002, SHIP-001`
22. Run `node packages/web/scripts/promote-web-version.mjs --var ORIGIN_BASE_URL:https://origin-docs.invalid; echo "exit=$?"` — the upload succeeds, then the last line reads `refused <candidate id>: canary answered 502, expected 200 with holocron-canary-serving; readers stay on <previous id>` and `exit=1`. A broken website version was tried on the canary page and refused before any reader reached it.   `exercises: RDR-003`
23. Run `pnpm -C packages/web exec wrangler deployments status` — the `Version(s):` block has exactly one line, `(100%) <previous id>` (the id the refusal named), and the refused `<candidate id>` is not listed.   `exercises: RDR-003`
24. Run `node packages/web/scripts/promote-web-version.mjs; echo "exit=$?"` — it prints `promoted <new id>: canary answered 200 with holocron-canary-serving`, then `rollback: pnpm -C packages/web exec wrangler rollback <previous id>`, and `exit=0`; `pnpm -C packages/web exec wrangler deployments status` then lists only `(100%) <new id>`. A good website version moved to readers only after it served the canary.   `exercises: RDR-003`
25. Run `set -a; source .env; set +a; pnpm -C packages/archive run promote; echo "exit=$?"` — `candidate door: PASS`, then `10%: candidate door: PASS`, `50%: candidate door: PASS`, `100%: candidate door: PASS`, a line `PROMOTED <new version id>`, and `exit=0`. A good candidate passes its own-address check and then moves to full traffic in steps, checked after each.   `exercises: SHIP-001, DPRB-002`
26. Run `pnpm -C packages/archive exec wrangler rollback "$PREV" --message 'sprint-06 drill: back to the previous version'; pnpm -C packages/archive exec wrangler deployments status 2>/dev/null | grep -c "(100%) $PREV"` — `1`. One command put the previous production archive version back at 100%.   `exercises: SHIP-001`
27. Run `pnpm -C packages/monitor run status -- --since 30m; echo "exit=$?"` — a line `probes since 30m: <N> (failed 0)` with N at least 25, `pages ok`, `door ok`, and `exit=0`. The monitor, deployed apart from the archive and the website, kept probing every minute through the refused upload, the promotions and the rollback.   `exercises: SHIP-001, MON-004`
28. Run `dep > /tmp/s06-deploys-hive.txt; HOLO_HIVE_HOST="$HIVE_HOST" ./bin/holo hive stop && hs` — `stopped hive on inference1; the unit is disabled until holo hive start`, then `inference1 stopped pid=None ready ['convergent', 'divergent', 'embed']`.   `exercises: HUPD-001`
29. Run `HOLO_HIVE_HOST="$HIVE_HOST" bash scripts/hive-release.sh --id "$(git rev-parse --short HEAD)-s06"` — `released <short sha>-s06 to inference1`. A new version of Fulcrum reached its host and nothing started.   `exercises: HUPD-001`
30. Run `HOLO_HIVE_HOST="$HIVE_HOST" ./bin/holo hive start && hs` — `started hive on inference1 (pid <N>, version <short sha>-s06)`, then `inference1 idle pid=<N> ready ['convergent', 'divergent', 'embed']`.   `exercises: HUPD-001`
31. Run `dep | diff - /tmp/s06-deploys-hive.txt && echo same` — `same`. Stopping, updating and starting Fulcrum on `inference1` created no deployment of the archive Worker or of the public pages' Worker.   `exercises: HUPD-001, HUPD-002`
32. Run `grep -cv ' 200$' .tmp/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log` — `0`. Across the refused archive upload, both website and archive promotions, the rollback, and the Fulcrum stop, update and start, the share link failed zero times and never showed different content.   `exercises: HUPD-001, RDR-002, RDR-003, SHIP-001`
33. Run `export HOLO_KEY_MCP='<the MCP key in .env or your password manager>' CANARY_DOCUMENT_ID='<the document id canary-page.mjs create printed when RDR-001 landed>'; T_WC=$(date +%s); node packages/web/scripts/canary-page.mjs break` — `canary edited: marker removed`, then within 120 seconds `canary https://docs.holocrnlib.com/d/<CANARY_TOKEN>: 200, marker holocron-canary-serving absent`, exit 0. The production canary page now answers HTTP 200 without its marker. Where to get them: `HOLO_KEY_MCP` is in the ignored `.env` or your password manager; `CANARY_DOCUMENT_ID` is the value `canary-page.mjs create` printed once when RDR-001 landed.   `exercises: RDR-001, MON-003`
34. Reload the private window from the canary screenshot step and take a screenshot — the heading still reads `Holocron health canary`, the paragraph reads `Canary drill in progress: the health marker is removed on purpose.`, and `holocron-canary-serving` appears nowhere on the page.   `exercises: RDR-001`
35. Run `sleep 330; alerts $T_WC | awk -v t=$T_WC '/holocron: WRONG CONTENT/ {n++; if ($1-t<=300) ok++} END {print n+0, ok+0}'; alerts $T_WC | grep -c 'holocron: PAGES'` — `1 1` (exactly one `holocron: WRONG CONTENT` message, delivered within 300 seconds of the edit) and then `0` (no message that says the pages are down).   `exercises: MON-003`
36. Run `node packages/web/scripts/canary-page.mjs restore; sleep 210; alerts $T_WC | grep -c 'holocron: RECOVERED'` — `canary edited: marker restored`, then within 120 seconds `canary https://docs.holocrnlib.com/d/<CANARY_TOKEN>: 200, marker holocron-canary-serving present`, then `1`. Restoring the marker ends the incident with one recovery message.   `exercises: RDR-001, MON-003`
37. Run `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` — about 6 minutes, ending `1 passed`; its log shows `target page stopped (503)`, one `holocron: PAGES` message received `<N>`s after the first failed probe with N at most 300, and `single failed probe: 0 messages`. Here the pages that stop are a throwaway target page on its own Worker, watched by a throwaway copy of the monitor on its real cron with a real receiver; the production reader is NOT stopped, because the only way to fail it for real is to take every reader's link down (see the owner's choice in the plan).   `exercises: MON-003, MON-002, FIX-GATE-06-1`
38. Run `T_DR=$(date +%s); BROKEN=$(pnpm -C packages/archive exec wrangler versions upload --var 'PUBLIC_DOCS_ORIGIN: ' 2>&1 | sed -n 's/^Worker Version ID: *//p'); pnpm -C packages/archive exec wrangler versions deploy "$BROKEN@100" -y >/dev/null 2>&1; set -a; source .env; set +a; DOOR_TARGET_KEY=$HOLO_KEY_PROMOTION pnpm -C packages/archive run check:candidate-door https://holocron-archive.justin-d51.workers.dev/mcp | grep -E '^(handshake|candidate door)'; node packages/web/scripts/canary-page.mjs status` — `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`, then `canary https://docs.holocrnlib.com/d/<CANARY_TOKEN>: 200, marker holocron-canary-serving present`. The production door alone is now broken, by hand and past the promotion gate on purpose, while the pages still answer 200.   `exercises: DPRB-002, SHIP-001, RDR-001`
39. Run `sleep 330; alerts $T_DR | awk -v t=$T_DR '/holocron: DOOR/ {n++; if ($1-t<=300) ok++} END {print n+0, ok+0}'; alerts $T_DR | grep -c -E 'holocron: (PAGES|WRONG CONTENT)'` — `1 1` (exactly one `holocron: DOOR` message within 300 seconds) and then `0` (the pages were not reported).   `exercises: MON-003, DPRB-001`
40. Run `pnpm -C packages/archive exec wrangler rollback "$PREV" --message 'sprint-06 drill: door restored'; sleep 150; alerts $T_DR | grep -c 'holocron: RECOVERED'; pnpm -C packages/monitor run status | grep '^door'` — `1` and then `door ok`. One command restored the door and the incident ended with one recovery message.   `exercises: SHIP-001, MON-003, DPRB-001`
41. Run `pkill -f poll-circulating-token.sh; grep -cv ' 200$' .tmp/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log; grep -c . .tmp/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log` — `0`, then a count of at least 150. The share link opened on every 10-second poll through the whole drill, with its expected content: a sample that answered anything but 200, or 200 without its heading, would have been counted.   `exercises: HUPD-001, SHIP-001, RDR-002, RDR-003, RDR-001, MON-003, DPRB-001`
42. Run `alerts 3h | awk '{ $1=""; print }' | grep '^ holocron: ' | sort | uniq -c` — `1  holocron: DOOR`, `2  holocron: RECOVERED`, `1  holocron: WRONG CONTENT`. The drill raised exactly one message per production break and one recovery per break, and nothing else.   `exercises: MON-003, DPRB-001`
43. First contact — on your own Mac as it is (your real home folder and your real Cloudflare login, nothing seeded), the day after the previous step and after 15:00 UTC, run `cd ~/Projects/holocron && pnpm -C packages/monitor run status` and then open the alert app you chose on your phone. Promise (UC-ARCH-05): "Each product updates on its own with the previous version kept serving, and a health watch probes from outside so trouble is minutes old, not days. Covers FR-30 and FR-31." You should see `monitor alive`, `pages ok`, `door ok`, a line `last probe <N>s ago` with N at most 120, and a line `heartbeat <UTC time> (<H> h ago)` with H below 26; the phone shows a message titled `holocron-monitor alive` from today. Stop here: run no `canary-page`, `promote`, `deploy` or `hive` command, because the point is to see that the watch has been running on its own, unattended, since the drill.   `exercises: MON-004`

**Dark tasks:** none

#### Tasks

| ID | Title | Agent | Points | Wave |
|----|-------|-------|--------|------|
| DPRB-002 | An archive candidate's door is judged on its own version URL by a real MCP client before it may take traffic | mcp-implementer | 5 | A |
| HUPD-001 | Fulcrum updates on its host while a share link keeps opening with the same bytes | mastra-implementer | 3 | A |
| MON-001 | holocron-monitor exists as its own deploy unit with its own database, cron schedules and deploy command | cloudflare-workers-implementer | 3 | A |
| MON-005 | One scripted rehearsal proves a refused archive upload, a hive stop and start, a wrong-content page and a door-only break against real throwaway Workers | cloudflare-workers-implementer | 5 | A |
| RDR-001 | The production canary page shows its content marker, and the operator can remove and restore it | nextjs-implementer | 3 | A |
| RDR-002 | The share-link poller fails a sample that answers 200 without the expected text, at a chosen interval | nextjs-implementer | 2 | A |
| SHIP-002 | A migration that drops, renames or retypes anything is refused before it can ship | cloudflare-workers-implementer | 2 | A |
| DPRB-001 | The monitor's door probe opens the archive door as a real MCP client with its own key and names every way the door can fail | mcp-implementer | 3 | B |
| MON-002 | A run-scoped monitor stack of real Workers (monitor, target, sink, own database) can be built, driven and torn down by a test | cloudflare-workers-implementer | 5 | B |
| RDR-003 | A holocron-web update reaches readers only after its candidate serves the canary page | nextjs-implementer | 5 | B |
| SHIP-001 | A broken archive version is refused at the promotion gate, the previous version keeps serving, and a good one moves to full traffic in steps | cloudflare-workers-implementer | 8 | B |
| MON-003 | A page that stops serving, serves the wrong thing, or a door that stops answering reaches the operator as one named message within five minutes | cloudflare-workers-implementer | 8 | C |
| MON-004 | The monitor sends its own daily sign of life, and a silent or unconfigured monitor says so | cloudflare-workers-implementer | 3 | D |
| FIX-GATE-06-1 | The two gate steps' quoted drill lines exist, printed from what the runs observed, and the J-OPERATE poll carries the page's expected text | cloudflare-workers-implementer | 2 | D |
| HUPD-002 | The two Sprint 07 tests that drive the hive act on the host `HOLO_HIVE_HOST` names, in Sprint 06's private hive world, and name no machine | mastra-implementer | 3 | E |

**Waves:** A(7) → B(4) → C(1) → D(2) → E(1) — 5 waves over 15 tasks (≈3.0 at once)

#### Next Sprint Tasks

Generated by /kb-sprint-tasks-plan on 2026-11-05

- TASK-DPRB-002.md
- TASK-HUPD-001.md
- TASK-MON-001.md
- TASK-MON-005.md
- TASK-RDR-001.md
- TASK-RDR-002.md
- TASK-SHIP-002.md
- TASK-DPRB-001.md
- TASK-MON-002.md
- TASK-RDR-003.md
- TASK-SHIP-001.md
- TASK-MON-003.md
- TASK-MON-004.md
- TASK-FIX-GATE-06-1.md
- TASK-HUPD-002.md (pending — written by /kb-sprint-tasks-plan for the 2026-11-11 delta)

#### Open Prerequisites

- Scheduler identification for the monitor cron: observe a real scheduled invocation in production before the sprint closes.
- The PRD names no alert channel; this plan assumes an ntfy-compatible webhook and the operator must confirm it at plan approval.
- The production door must already be deployed and write-locked (Sprint 01: DOOR-018, CFW-007), and a `monitor` client must exist (Sprint 01's `holo clients issue`), because the door probe needs a bearer key.
- mcp.holocrnlib.com stays behind Cloudflare Access until Sprint 08, so the door probe targets the Worker's own workers.dev address; Sprint 08 must repoint `DOOR_PROBE_URL`.
- Real-service gate: the promotion check needs the Sprint 01 preview stack with real D1 and R2 bindings on the candidate version.
- The heartbeat check in first contact needs the monitor to have run for a day.
- the Sprint 06 hive running on inference1 under its own launch job, and Sprint 06's private-world harness.
- Sprint 06's launchd backend must print the same words Sprint 03 printed for stop, release and start (`stopped hive on inference1; the unit is disabled until holo hive start`, `released <id> to inference1`, `started hive on inference1 (pid <N>, version <id>)`), or steps 28-30 must be re-sealed.

#### PRD Coverage

- 04-uc-arch.md
- UC-ARCH-05
- T-ARCH-019
- T-ARCH-020
- T-ARCH-021
- T-ARCH-022
- CAP-DEPL-01
- 00-planning-defaults.md (Five-minute receipt bound; Inference host)
- 01-scope.md (Constraints: kamino is not part of this project)
- 01-architecture-posture.md (stance 9)
- 02-system-components.md (holocron-monitor row)
- 08-technical-risks.md (risk 20; risk 34; scheduler identification)
- 09-capability-chains.md (CAP-DEPL-01; CAP-HOST-01)
- 11-e2e-testing.md (CI lanes)
- remediation-ledger.md (CHG-008)
- J-OPERATE

#### Capability Coverage

- CAP-DEPL-01: Whole chain, unchanged: separate monitor Worker, per-minute probe, alert after two consecutive failures inside the five-minute receipt bound, daily heartbeat, door and wrong-content alerts; `wrangler versions upload` preview, door contract suite and monitor probe on the version URL, gradual promotion, `wrangler rollback`, forward-only schema.
- CAP-HOST-01: consumer. The drill stops, releases and starts the hive on `inference1`; Sprint 06 owns the host, the launch jobs and the harness.

---
### Sprint 08: A share link never stops opening through the switch
<a id="sprint-08-a-share-link-never-stops-opening-through-the-switch"></a>

**Sequence:** 7
**Timeline:** Phase 7
**Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `cloudflare-workers-planner` · `mastra-planner` · `mcp-planner` · `trpc-planner` · `frontend-designer` · `shadcn-ai-elements-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** A reader polling the pre-split link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` once a second, from before the operator starts the switch until after every home machine is switched off, gets `200` and the heading `The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory` on every sample.
**Entrypoint:** Public reader `https://docs.holocrnlib.com/d/<token>` (PRD surface 1), sampled with the existing `packages/web/scripts/poll-circulating-token.sh`, while the operator runs the switch with the migration runner (PRD surface 4), which also prints the single truth for sharing at each phase and when the write pause began and ended. The write refusals are read at the agent door (surface 3) and on the cockpit's share control (surface 2); the preview card is read in iMessage.
**Before:** Observed 2026-10-13. Production `holocron-web` has no `ARCHIVE` binding and fetches every `/d/<token>` from `https://origin-docs.holocrnlib.com`, so with the device off the same poll turns `502` once the 60-second edge entry expires. No switch exists: the runner has no cutover command and nothing prints which side is the truth for sharing. The device's write fence answers `MIGRATION_READ_ONLY`, not the plain moving message; the cloud door has no pause; and the cockpit turns any refused share into `The device sent a response we could not read`. With no pause, nothing bounds or prints how long writes are refused. Re-read 2026-11-03 at 3c37a9bc8: `packages/web/wrangler.jsonc` still binds only `SELF` and still sets `ORIGIN_BASE_URL`.
**Demonstrates:** UC-MIGR-03, UC-ARCH-01, UC-MIGR-04
**Shape:** product
**Proves (ACs):** UC-MIGR-03: AC-1, AC-2, AC-3, AC-4; UC-ARCH-01: AC-1, AC-2, AC-3, AC-4; UC-MIGR-04: AC-1, AC-2

**First integrated demonstration:** Real start: the rehearsal stack from Sprints 04 and 05 (snapshot-loaded archive, staging reader still on the old origin, the old system's restored-snapshot copy) with a poll of one circulating token running; product action: run the runner's switch against that stack — write-block, delta sync and re-embed, one promotion of the staging reader's ARCHIVE-binding version uploaded and checked before the pause, verify; observed result: every poll sample answers 200 with the document's heading, a save and a `deep_research` request from a real MCP client are refused with the plain moving message during the pause, the old door then names where it went, and the runner names the old system then the archive as the single truth and prints a pause that ended inside the 10-minute bound; needs the rehearsal archive Worker with D1, R2 and Vectorize, staging holocron-web, the restored old-system copy and a real MCP client; smallest prerequisite group: the runner's switch command with its pause clock, the door pause, and the flip deploy; proof and repair: devops-engineer owns the switch (CAP-CUT-01) and its rehearsal, nextjs-implementer owns and repairs the reader-side evidence.

**Owner questions (answer before the sprint starts):**

- Which day and time will you give for the switch? From the first refused write until the new archive accepts writes again takes at most 10 minutes, and during it every save, research request, share and withdraw at every door, your agents' and the cockpit's included, is refused with a 'moving' message. The gate ends with you switching off every home machine. *Why:* The pause stops your own agents and the cockpit from saving, asking for research or sharing for those minutes, and the switch-off at the end also stops anything else running on the home machines, so only you can choose when that is acceptable. *Waits on it:* The production switch, the reader poll that spans it, and the switch-off that closes the gate
- Before the switch day, will you open the circulating link in a fresh iMessage conversation on your phone and keep that conversation, so the preview card from before the move can be compared with the card after it? *Why:* UC-ARCH-01 AC-2 compares the card before and after the move, and only your phone and Apple account can produce the real iMessage card. Once the switch has happened, the before-card can never be captured. *Waits on it:* The preview-card step, which must run before the flip

**Sizing (provisional):** ~22 items · ~83–130 pts — Was 80-125. The 10-minute bound adds the pause clock with its lift-on-overrun path, a timed rehearsal, the upload-before-promote flip and the old door's after-pause message, about 3-5 points; refusing `deep_research` rides the existing door-pause item. A yes to Sprint 09's hostname question adds about 3-5 more. The band is still a sizing verdict, see the roadmap's regroup objections. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-03/proposals/nextjs-planner.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-MIGR03-1/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can keep reading documents and opening share links through the whole switch, with no pause" | readers holding a share link, and the operator reading his own archive | Reading documents and opening share links keeps working through the whole switch, with no pause. | A reader who opens a link during the switch meets an error and may conclude the document is gone. | During the switch an open of a live link or a document fails or shows altered content. | integrated | The public reader at the address people already hold, during the minutes the operator moves the archive. | Each link's address and its document's content are unchanged after the switch; Withdrawn links stay withdrawn through the switch | candidate |
| OBL-MIGR03-2/1 | `3c37a9bc8:08-uc-migr.md`: "Terminal agent can get a plain refusal saying the archive is moving and to try later when it saves during the switch" | the operator's terminal agents | A save during the switch is refused with a plain message that the archive is moving and to try later. | An agent that times out or gets a bare error retries blindly, gives up silently, or believes the save landed. | During the pause a save times out, lands, or is refused without saying the archive is moving. | task | The agent door during the switch, where the message must tell an agent exactly what to do. | Reads at the agent door keep answering during the pause; A save after the pause ends is accepted | candidate |
| OBL-MIGR03-3/1 | `3c37a9bc8:08-uc-migr.md`: "System can refuse a share or withdraw change at every door during the pause with the same plain moving message, so no share change can land in the transfer gap" | the people the operator shares with or withdraws from | During the pause every door refuses a share or withdraw change with the same plain moving message, so no share change lands between the old system and the new archive. | A withdraw that lands on the old side in the gap is lost after the switch, and a document the operator took back opens again. | A share or withdraw made at any door during the pause takes effect, or two doors answer with different messages. | integrated | The cockpit's share control, the agent door and the old system's door during the switch: one truth for sharing means no change can fall through the gap. | Share and withdraw work normally before the pause and after it ends; The cockpit keeps the operator signed in while it shows the moving message | candidate |
| OBL-MIGR03-4/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can read which side is the single truth for sharing and withdrawing at every moment of the switch" | the operator running the switch | At every moment of the switch the operator can read which side is the single truth for sharing and withdrawing. | Without a named truth he cannot tell where a share change must go, or whether one was lost. | At some moment of the switch no side is named the truth, or both are. | task | The operator CLI's switch output, read before, during and after the flip. | Reading the truth never changes it; The old system stays the named truth until the flip succeeds | candidate |
| OBL-MIGR03-5/1 | `3c37a9bc8:11-technical-requirements/00-planning-defaults.md`: "The cutover write pause lasts at most **10 minutes**, from the first `ARCHIVE_READ_ONLY` refusal at any door to the moment the new archive is named the truth for sharing and accepts writes." | the operator in the cockpit and his agents at the door, whose writes are refused while the pause lasts | The write pause is bounded: from the first moving refusal at any door to the new archive being named the truth and accepting writes, it lasts no longer than the approved bound. | An open-ended pause leaves every agent and the cockpit unable to save or share, with no stated end. | A door still refuses writes as moving after the approved bound has passed since the first moving refusal, or writes reopen while no side is named the truth. | integrated | The switch window the owner chooses: he agreed to a short, stated loss of saving and sharing, not an open-ended one. | Reading never pauses; One side is the single truth for share changes at every moment, so a shorter pause never lets either side accept a share change while the pause holds | candidate |
| OBL-ARCH01-1/1 | `3c37a9bc8:04-uc-arch.md`: "Reader can open a share link sent before the split and see the same document, with its figures, at the same address, with every home machine switched off" | anyone who was sent a link, or got it second-hand | A link sent before the split opens the same document with its figures at the same address while every home machine is off. | A reader at any hour meets an error because something at the owner's home is off, and the link looks dead. | With the home machines off, a pre-split link fails, opens a different document, or opens without a figure it had. | integrated | The public reader after the switch, when nothing at the owner's home is in the path. | The link's address never changes; Withdrawn links stay withdrawn | candidate |
| OBL-ARCH01-2/1 | `3c37a9bc8:04-uc-arch.md`: "Reader can see the link's preview card unchanged in a chat app before opening the link" | the person a link is sent to in a chat | The link's preview card looks the same in a chat app after the move as it did before. | A changed or missing card makes a familiar link look like spam or a different document. | After the move the card's title, description or image differs from the card captured before it. | integrated | iMessage, where most of the owner's links are passed on. | The card image keeps its address | deferred — Person-only: Planning defaults require the card to be observed in a real chat app (iMessage, a fresh conversation), which an evaluator pack cannot drive; it is proven at the human gate. |
| OBL-ARCH01-3/1 | `3c37a9bc8:04-uc-arch.md`: "Reader can see the calm withdrawn page when the operator has withdrawn the link, visually and verbally distinct from any temporary-failure page" | a reader holding a link the operator withdrew | A withdrawn link shows the calm withdrawn page, which a reader cannot mistake for a temporary failure. | A reader shown a failure page keeps retrying a document that is gone; one shown the withdrawn page during an outage gives up on a live document. | A withdrawn link shows any of its document, or its page could be mistaken for the temporary-failure page. | task | The page a person sees on the public reader after the operator takes a share back. | A token that was never minted gets the same withdrawn page, byte for byte; Live links keep opening | candidate |
| OBL-ARCH01-4/1 | `3c37a9bc8:04-uc-arch.md`: "Reader can see a plain temporary-failure page that says to try again shortly and names no device, no owner, and no product name when the archive itself is briefly unavailable" | a reader who opens a live link while the archive is briefly down | When the archive itself is briefly unavailable, a live link shows a plain page saying to try again shortly that names no device, owner or product. | A raw error, or a page naming the owner's machines, leaks private detail to strangers or tells them the document is gone. | During an archive outage a live link shows a raw error, the withdrawn page, or a page naming a device, the owner or the product. | task | The public reader during a short archive outage, seen by strangers who know nothing of the owner's setup. | The failure page is never stored as the document, so the first open after recovery shows the document again; Withdrawn links keep the withdrawn page during an outage | candidate |
| OBL-ARCH01-5/1 | `3c37a9bc8:10-team-contributions.md`: "A token that was never minted gets the same withdrawn page, byte for byte, as a revoked one." | everyone the operator shared with, whose link addresses a stranger might try to guess | An address that was never a share link answers the same withdrawn page, byte for byte, as a withdrawn link. | A different answer for never-minted addresses tells someone probing addresses which ones were once real links. | A never-minted address and a withdrawn link answer pages that differ in any byte. | task | The public reader after the move, where the new archive now decides what an unknown address answers. | Live links keep opening their documents; The withdrawn page stays distinct from the temporary-failure page | candidate |
| OBL-MIGR04-1/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can read the way back before switching" | the operator | Before the switch the operator can read how he would return to the old system, and the rehearsal follows it. | He commits to a move he cannot undo with confidence, and in trouble he improvises a return that loses writes. | The switch can start while no way back is readable, or the rehearsal does not follow the way back he read. | integrated | The operator CLI on the switch day, read before he starts. | Rollback pauses writes at every door, reconciles the journal and file bytes, verifies current withdrawals, revocations, and terminal states, then changes serving authority | candidate |
| OBL-MIGR04-2/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can abandon the move with nothing lost when the finish line is not met" | the operator, and everyone who reads or writes to the archive | If the move does not reach its finish line, the operator can abandon it with nothing lost and the old system still the truth. | An abandoned move that loses a document, a file or a withdrawal costs exactly what the move was meant to protect. | After abandoning, a document, file or withdrawal is missing, or it is unclear which side is the truth. | integrated | The rehearsal copy partway through the move, where the operator proves he can stop. | Withdrawals and revocations made before the abandon stay in force | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-MIGR03-1 · GUIDE-MIGR03-01: Keep serving reads from whichever side is the truth while writes are paused; never take reads down to move data → Find the step of the switch where a read lost its source → A link opened repeatedly from before the switch until after it answers its document every time
- OBL-MIGR03-2 · GUIDE-MIGR03-02: Refuse a save with the named moving refusal before any write is attempted → Find the door path that let a save through or answered without the moving message → A save during the pause is refused with the moving message and the document count does not change
- OBL-MIGR03-3 · GUIDE-MIGR03-03: Use one refusal at every door and show its plain message unchanged in the cockpit → Find the door or screen that accepted the change or reworded the refusal → Share and withdraw attempts at every door during the pause are refused with the same message, and no link changes state
- OBL-MIGR03-4 · GUIDE-MIGR03-04: Print the truth from the same state that decides where share changes go → Find the phase where the printed truth and the deciding state disagree → The old system is named before the pause, the new archive after the flip, and exactly one side at every moment between
- OBL-MIGR03-5 · GUIDE-MIGR03-05: Time the pause from the first refusal at any door, and end it with one side named the truth rather than letting it run on → Time the same switch on the restored snapshot and find the step that ran long → The rehearsed and the production pause each end inside the bound with exactly one side named the truth
- OBL-ARCH01-1 · GUIDE-ARCH01-01: Serve the page and its figures from the cloud archive alone → Find the request on the reader's path that still reaches a home machine → With the home machines off, the pre-split link opens its document and every figure
- OBL-ARCH01-2 · GUIDE-ARCH01-02: Serve the card's image and metadata from the moved document unchanged → Compare the card served after the move with the one captured before it → The card after the move matches the captured card in a real chat app
- OBL-ARCH01-3 · GUIDE-ARCH01-03: Keep one withdrawn page for withdrawn and never-minted links, distinct in words and layout from the failure page → Compare the two pages a reader can see when a link does not open → A withdrawn link shows no document content and its page differs in wording and layout from the failure page
- OBL-ARCH01-4 · GUIDE-ARCH01-04: Answer an archive failure with the plain failure page on a response that is never cached → Find where the outage path shows raw detail or is stored → During an outage a live link shows only the plain try-again page, and after recovery the same link opens its document
- OBL-ARCH01-5 · GUIDE-ARCH01-05: Answer unknown and withdrawn addresses from one withdrawn page → Find the path where an unknown address is answered differently from a withdrawn one → A never-minted address and a withdrawn link answer byte-identical pages
- OBL-MIGR04-1 · GUIDE-MIGR04-01: Publish the way back from the same steps the rollback rehearsal runs → Compare the readable way back with the rehearsal's steps → The way back is readable before the switch and the restored-snapshot rehearsal follows it with nothing lost
- OBL-MIGR04-2 · GUIDE-MIGR04-02: Leave the old side the truth until the move proves itself, and discard or mark the partial copy → Abandon the rehearsal partway and find what did not come back → After abandoning, the old system is the truth and every document is still there

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Restored-snapshot rollback rehearsal must be green before the flip (real-service gate); it is an item of this sprint.
- The write pause must be rehearsed and timed on the restored snapshot before the production switch is scheduled, delta export, import and remote re-embed included; a rehearsed pause that does not end inside the 10-minute bound keeps the switch off the calendar. The delta import time Sprint 04 measures must fit inside it.
- Sprint 09's owner question on whether `mcp.holocrnlib.com` moves inside the pause is answered at roadmap approval; a yes moves the hostname cutover and its door-without-Access security review into this sprint.
- iMessage preview: the pre-migration card must be captured before the flip or UC-ARCH-01 AC-2 can never be proven (real-service gate); it is a step of this sprint.
- Scheduler identification must be closed (Sprint 04) and the source frozen before the export; the runner refuses to export against a live scheduler.
- Blob discovery closed (Sprint 04) and Sprint 05's dated all-green link check in hand.
- The creation writer must already be stamped at the cloud door (Sprint 01) before the first post-switch save, or a new document would read as written before the split.
- A health watch on the public page should be live before the flip; Sprint 07 builds it and lands first.
- The old-origin write-block is a production device deploy; it ships from the release tree, not the host clone, with a host probe before and after.

#### PRD Coverage

- 08-uc-migr.md
- 04-uc-arch.md
- UC-MIGR-03
- UC-ARCH-01
- UC-MIGR-04 (AC-1 and AC-2 only; Sprint 18 closes the use case)
- T-MIGR-010
- T-MIGR-011
- T-MIGR-012
- T-MIGR-013
- T-MIGR-014
- T-MIGR-015
- T-ARCH-001
- T-ARCH-002
- T-ARCH-003
- T-ARCH-004
- CAP-CUT-01
- CAP-SHAR-01
- CAP-DEPL-01
- J-READ-LINK
- J-READ-CUTOVER
- 10-team-contributions.md (v2.1.0: a never-minted token gets the withdrawn page byte for byte)
- 11-technical-requirements/00-planning-defaults.md (Cutover write pause; Lossless rollback; Proof that does not close acceptance)
- 11-technical-requirements/01-architecture-posture.md
- 11-technical-requirements/03-data-schema.md
- 11-technical-requirements/04-api-design.md
- 11-technical-requirements/07-ui-infrastructure.md
- 11-technical-requirements/08-technical-risks.md
- 11-technical-requirements/11-e2e-testing.md
- remediation-ledger.md

#### Capability Coverage

- CAP-CUT-01: the whole chain: write-block at the old origin and the new door, delta sync and delta re-embed, the one deploy that flips holocron-web to the ARCHIVE binding, verify, journal on, and the way back prepared and rehearsed before the flip; the pause refuses saves, research requests, shares and withdrawals at every door, the cockpit included, and is timed from the first `ARCHIVE_READ_ONLY` refusal at any door to the archive named the truth and accepting writes, inside the 10-minute bound; after the pause the old door names where it went
- CAP-DEPL-01: the flip is one promotion of a version uploaded and checked before the pause, never a gradual ramp, with the previous version recorded as the rollback target
- CAP-SHAR-01: withdrawn stays withdrawn after the move, re-checked over all 67 tokens on the public hostname; a never-minted token answers the same withdrawn page; one withdrawn page and no not-found page, distinct from the try-again page; the error shell keeps its 502 + no-store downgrade
- CAP-MIGR-01: production base load and the delta of documents that arrived between the snapshot and the pause
- CAP-KEY-01: the legacy shared key and the web key become named client rows before the first cloud write

---

### Sprint 09: The terminal agent repoints once and works with home machines off
<a id="sprint-09-the-terminal-agent-repoints-once-and-works-with-home-machines-off"></a>

**Sequence:** 9
**Timeline:** Phase 9
**Fidelity:** provisional
**Proposed by:** `mcp-planner` · `cloudflare-workers-planner` · `mastra-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With every home machine switched off, the operator's own terminal agent, after one change of address to `https://mcp.holocrnlib.com/mcp` and of key to its own named key, saves a note, finds it with a query that shares no word with it, reads it and shares it, and the returned `https://docs.holocrnlib.com/d/<token>` link opens to that note.
**Entrypoint:** Agent door `https://mcp.holocrnlib.com/mcp`, called by the operator's own terminal agent with its named key; the operator CLI `holo clients issue|list|revoke` that gives the agent that key (PRD surface 4); and the public reader `/d/<token>` for the returned link (surface 1).
**Before:** Observed 2026-11-03T21:04Z at HEAD 3c37a9bc8: a `tools/list` POST with an invented bearer key to `https://mcp.holocrnlib.com/mcp` answers HTTP 302 to the Cloudflare Access login, because that hostname is the tunnel to the device. The operator's agents are set to `http://127.0.0.1:44113/mcp`, a loopback proxy that adds an Access token and forwards to that same hostname, under one shared key. With the device off nothing answers, and a save depends on the two Mac minis for its embeddings. Read from code, not run: a revoked `agents (shared key)` answers `KEY_REVOKED` with the action `holo clients issue agents (shared key) --scopes …`, which a shell cannot parse and `issue` refuses as an invalid name.
**Demonstrates:** UC-ARCH-03
**Shape:** product
**Proves (ACs):** UC-ARCH-03: AC-1, AC-2, AC-3, AC-4

**First integrated demonstration:** Real start: Sprint 08 has made the cloud archive the truth, the holocron device and both Mac minis are switched off, and the operator's terminal agent is still set to the loopback proxy under the shared key -> product action: the operator issues that agent its own key with `holo clients issue`, sets its address to `https://mcp.holocrnlib.com/mcp` with the new key, and asks it to save a note and then find it with a query that shares no word with it -> observed result: the agent returns that note and its share link opens on `docs.holocrnlib.com`; needs the production archive Worker on the moved hostname with D1, R2, Workers AI and the production Vectorize index, driven by the operator's own MCP client; smallest prerequisite group: the hostname move plus one named key (the shared-key revocation and the drills extend this path); proof and repair: mcp-implementer, with devops-engineer for the hostname step, reviewed by mcp-reviewer and security-reviewer; revalidate at promotion.

**Owner questions (answer before the sprint starts):**

- When the switch ends, must your terminal agents be able to save again within the same 10-minute write pause? Today they reach the archive through `mcp.holocrnlib.com` (your laptop's local proxy forwards there too), and that name keeps pointing at the old, write-blocked device until this sprint moves it. If yes, the name moves inside the switch (Sprint 08), your agents can save again straight after the pause on the shared key, and this sprint only gives each agent its own key. If no, the 10 minutes covers only the archive itself, and your agents cannot save from the start of the switch until you finish this sprint the same day. Recommended: yes, because the agent door is one of the product's surfaces and you bounded the pause to keep writes short. *Why:* Planning defaults now cap the write pause at 10 minutes but do not say whether the agent door's own address counts, and the current plan leaves your agents unable to save for longer than that. *Waits on it:* Which sprint carries the hostname move and the security review of the door without the Access login (Sprint 08 or this one), and therefore both sprints' size.
- Which terminal agents, on which machines, use the shared archive key today, and what name should each one's own key carry? Each name can be held by only one client, and it is the writer name the Library shows on that agent's documents. *Why:* This sprint issues one key per agent and then revokes the shared key; any agent or script left off the list stops working at its next call. *Waits on it:* The named-key item and the shared-key revocation.
- Moving `mcp.holocrnlib.com` to the cloud archive means deleting the Cloudflare Access login in front of it and the DNS record that points it at the device tunnel. The Wrangler login on your laptop can deploy Workers but cannot edit DNS or Access. Will you make those two changes yourself in the Cloudflare dashboard at the agreed moment, or issue a token that can? *Why:* Without one of the two, the hostname step stops halfway on switch day, with the name still behind the Access login. *Waits on it:* The hostname move, and every gate step that calls the door at `mcp.holocrnlib.com`.
- When can the holocron device and both Mac minis be switched off together, straight after the switch, while you sit at your own terminal? The gate needs every home machine off; the minis also run other agent loops, and only you can switch them off and change your agents' settings. *Why:* The gate is proved with the home machines off and with your own agent, so it cannot run without you and that window. *Waits on it:* The gate run, scheduled directly after Sprint 08.

**Sizing (provisional):** ~11 items · ~17–31 pts — The earlier ten items (16-29 points) plus one small door item, a runnable action on the revoked shared key (1-2 points, since Sprint 01 already built the revoked answer). If the owner moves the hostname into the switch, that item (about 2-3 points) and the security review leave for Sprint 08. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-03/proposals/mcp-planner.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-ARCH03-1/1 | `3c37a9bc8:04-uc-arch.md`: "Terminal agent can search, read, save, and share through the agent door with every home machine switched off, calling the same tools by the same names and getting the same shapes of result" | The operator, through his own terminal agents | With every home machine off, his agent's search, read, save and share still work through the agent door under the names and result shapes it already knows. | His agents stop working whenever the home machines are off, or break on a renamed tool or a changed result, which is the dependency the split exists to remove. | With the home machines off, one of the four everyday actions fails, answers under a different name, or returns a result missing a field it had before the split. | integrated | Switch day: the operator turns the home machines off and expects his agents to keep filing and finding notes as before. | Documents already in the archive stay unchanged; Other clients' keys keep working; The share link form agents already hand out stays the same | candidate |
| OBL-ARCH03-2/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can point his machines at the new archive with a one-time change of address and key, after which the agent's tools work unchanged" | The operator | One change of the door address and the key in each agent's settings is all he does; after it, the agent's tools work with no other edit. | Every agent needs code or prompt changes, or a second round of settings changes, on the day the old system stops taking writes. | After the one change, an agent tool that sends no raw vector still fails or needs an edit to work. | integrated | He repoints each of his agents once and goes back to work. | A legacy raw-vector search still gets its named refusal rather than a silent wrong result; Agents not yet repointed are refused plainly, never silently | candidate |
| OBL-ARCH03-3/1 | `3c37a9bc8:04-uc-arch.md`: "Terminal agent can find a document it saved by meaning, with no home machine running, because the archive creates search vectors with a remote embedding service" | The operator, through his terminal agents | A note his agent saves becomes findable by meaning, through a remote embedding service, with no home machine running. | Notes saved after the switch can be found only by exact words, or not at all, so the archive quietly gets worse at its main job. | With the home machines off, a note saved through the door is never returned for a query that shares no word with it within the readiness bound. | integrated | He saves a thought from the terminal and later finds it by describing it differently. | Word-match search keeps working; Notes saved before the switch stay findable by meaning | candidate |
| OBL-ARCH03-4/1 | `3c37a9bc8:04-uc-arch.md`: "Terminal agent can get a plain failure naming the reason when a save does not land, so a document is never lost silently" | The operator, through his terminal agents | When a save does not land, the agent gets a plain failure naming the reason, so nothing is lost without anyone knowing. | The agent believes a note is saved when it is not, and the operator loses it without warning. | A save that did not land answers success, times out silently, or fails with no reason a person can read, or the document count changes. | task | An agent saving with the wrong key or a bad body learns why and can act on it. | Saves that should land still land; A refused save leaves no partial document behind | candidate |
| OBL-ARCH03-5/1 | `3c37a9bc8:12-e2e-testing-criteria.md`: "the four tools succeed with the same names and shapes; the direct private requests are refused and make zero archive content reads" | The operator, whose private archive sits on a public hostname once the Access login is removed | A request that does not come through a permitted tool with a valid key is refused and reads nothing from the archive. | Removing the Access login opens private documents or internal paths to anyone who finds the address. | A direct request to a private path without a valid key returns archive content or makes the archive read content. | integrated | The day the Access login comes off the agent door, the named keys must be the only way in. | Public share links keep opening; Permitted tools with a valid key keep working | candidate |
| OBL-CLIENT01-4/1 | `3c37a9bc8:05-uc-client.md`: "Operator can replay a revoked key and see it refused with a refusal naming the key and a reason a human can act on, within the stated time bound" | The operator, and any agent still holding the shared key after it is revoked | Once the shared key is revoked, using it is refused with a refusal naming the key and an action a person can actually take. | The operator is handed an action that cannot run, so a cut-off agent stays cut off until he works out the right step himself. | The refusal for the revoked shared key gives no action, or an action the operator CLI refuses or a shell cannot run. | task | After the switch the shared agent key is revoked; an agent nobody repointed hits the refusal and the operator follows its advice. | Every other client keeps working when the shared key is revoked; Ordinary revoked clients keep their existing refusal and re-issue action | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-ARCH03-1 · GUIDE-1: A failing action is a door defect to repair at the door, never a reason to rename or reshape the tool for this agent. → Repair the failing handler while keeping its pre-split name and every pre-split result field. → The same four actions succeed again with the home machines off, under the same names, with every earlier result field present.
- OBL-ARCH03-2 · GUIDE-1: Fix the door or the guide; never ask the operator for a second change. → Make the remaining tool work under the address and key already set. → A pre-existing agent script runs unmodified after the single change.
- OBL-ARCH03-3 · GUIDE-1: A save that is stored but never becomes findable by meaning is a defect in the embedding path, not in search ranking. → Repair the path that turns a saved note into search vectors on the remote service. → A newly saved note is found by a query sharing none of its words, with the home machines off.
- OBL-ARCH03-4 · GUIDE-1: Name the reason in the failure; never turn a refusal into success. → Return a plain named refusal for that cause and leave the archive unchanged. → The same failing save now answers a readable reason and the document count is unchanged.
- OBL-ARCH03-5 · GUIDE-1: Close the path; do not put a second login in front of the door. → Refuse the request before any content read. → The same direct request is refused and no content read is recorded.
- OBL-CLIENT01-4 · GUIDE-1: The stated action must lead that agent to a working key of its own; the shared key is meant to split per agent, not to come back. → Make the refusal's action one the operator CLI accepts for this key. → Following the stated action gives that agent a working key of its own while other clients are unaffected.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Real-service gate: the embedding provider on the production index, inside the readiness bound in Planning defaults.
- Schedule: run on the switch day, directly after Sprint 08. Until this sprint's hostname step, `mcp.holocrnlib.com` still reaches the device, so the operator's agents (including those on the loopback proxy, which forwards to that hostname) read stale device data and their saves are refused. The 10-minute write pause ends in Sprint 08 when the new archive accepts writes; whether the agent door's hostname must move inside those 10 minutes is this sprint's first owner question.
- The old door's write refusal must stop saying the archive is moving once the pause ends and say where the door went. That wording ships in Sprint 08's one device write-block deploy (from the release tree, with a host probe before and after); this sprint proves it from an agent not yet repointed.
- Cloudflare rights: the Wrangler login on the operator's laptop can deploy Workers and edit Worker routes but has no DNS-edit or Access-edit scope (read 2026-11-03), so removing the Access application and the tunnel DNS record for `mcp.holocrnlib.com` needs the owner or a token he issues.
- The harness configs live outside the repository; the operator makes the one change of address and key himself.

#### PRD Coverage

- 04-uc-arch.md
- UC-ARCH-03
- T-ARCH-011
- T-ARCH-012
- T-ARCH-013
- T-ARCH-014
- 05-uc-client.md (AC-4 wording, for the revoked shared key's action)
- J-AGENT-ARCHIVE
- 04-api-design.md (Client identity and key lifecycle; Tool contracts)
- 01-architecture-posture.md (stances 3, 4, 7)
- 00-planning-defaults.md (Embedding readiness; Authority; Cutover write pause)
- 08-technical-risks.md (risk 10)
- CAP-EMBD-01
- CAP-KEY-01
- CAP-DEPL-01
- CAP-CUT-01

#### Capability Coverage

- CAP-KEY-01: one named key per terminal agent; the shared legacy key revoked with a checkable end state: its replay is KEY_REVOKED with an action the operator can run
- CAP-EMBD-01: proof: a save during real provider failure survives a Worker replacement and is found by meaning inside the readiness bound; a wrong-id index of the same count fails
- CAP-DEPL-01: door contract suite run against the candidate version before promotion
- CAP-CUT-01: consumer only: after the pause ends, the old door's refusal says where the door went; the wording ships with Sprint 08's write-block

---

### Sprint 10: The cockpit works with every home machine off, on desktop and on a phone
<a id="sprint-10-the-cockpit-works-with-every-home-machine-off"></a>

**Sequence:** 10
**Timeline:** Phase 10
**Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `frontend-designer` · `shadcn-ai-elements-planner` · `mcp-planner` · `cloudflare-workers-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With every home machine switched off, the operator's cockpit session at `https://docs.holocrnlib.com` — sign in from signed out, search `prove that unsharing takes effect`, open the result `Holocron revocation canary (safe to ignore)`, share it, withdraw it — runs on a desktop browser and on a phone browser on cell data without one screen naming a device.
**Entrypoint:** Web cockpit `/sign-in`, `/library`, `/library/<documentId>` and `/chats` on `https://docs.holocrnlib.com`, on desktop and in a phone browser at 390 px (PRD surface 2). The same build is held locally in archive-origin mode for the states that must not be induced in production: a failing archive, a revoked web key and an empty archive.
**Before:** After Sprint 08 the six actions succeed with the home machines off, but the cockpit still speaks of a device, all of it readable in the code today: the rail prints the hardcoded `holocron-01 · online` (`getShellData` in `app/(app)/layout.tsx`); an archive failure reads `your holocron is asleep` above `Everything here needs the device. Nothing has been lost.`; the `/deep-research` line in the slash menu reads `Multi-round run on the device. Dispatched, then reported on a card.` (`components/molecules/CommandPalette.tsx:32`), which is false now that Fulcrum leaves the device; the banner and the screens still carry a `Sign in again` branch for a refused credential, and the document page wires Retry for only one of its two failure states; a session that expires while the Library is open raises the failure banner instead of sign-in; the empty Library reads `Dispatch a run and it will land here.` with a `Start a run` button; Retry is 28 px tall, under the 44 px phone target.
**Demonstrates:** UC-ARCH-02, UC-ARCH-04
**Shape:** product
**Proves (ACs):** UC-ARCH-02: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6; UC-ARCH-04: AC-1, AC-2, AC-3, AC-4

**First integrated demonstration:** Real start: a local cockpit build in archive-origin mode bound to the preview archive that holds the canary document `Holocron revocation canary (safe to ignore)`, with no device origin configured; product action: from signed out, sign in at `/sign-in`, search `prove that unsharing takes effect` in `/library`, open the result, share it and withdraw it, at desktop width and at phone width; observed result: every screen loads with no device name, sleep wording or device time, and the withdrawn link then serves the withdrawn page; the induced states (a failing archive, a web key revoked with `holo clients revoke` on that locally held archive only, an empty archive) run on the same held build and never touch a production key; needs the preview archive Worker with D1 and R2, the Better Auth database and a real browser; smallest prerequisite group: replacing the hard-coded device rail with a slot that claims no hive state (Sprint 13 owns its wording; if this sprint's phone pass mounts `MobileHeader`, Sprint 13's first-mount item leaves) and removing the device wording from the failure, empty and slash-menu states; proof and repair: nextjs-implementer owns the integrated path, frontend-designer the copy and phone layout, trpc-implementer the archive-failure mapping; the same session is then repeated on production with the home machines off.

**Owner questions (answer before the sprint starts):**

- When can you switch off the holocron device and both Mac minis for about an hour and run the cockpit session yourself, once in a desktop browser and once on your phone on cell data away from home Wi-Fi? *Why:* UC-ARCH-02 AC-1 and UC-ARCH-04 AC-1 say every home machine is off, and the phone steps need you on a real phone away from home. The minis also serve the research hive and other agent loops, so switching them off stops that work for the hour. *Waits on it:* The desktop and phone steps of this sprint's gate

**Sizing (provisional):** ~16 items · ~34–55 pts — The cockpit halves of the two committed failure-state proposals (frontend-designer 21 of 27 points, shadcn 15 of 18) describe the same work once; trpc's BFF-005 to BFF-008 (18 points) overlap them again. Deduped, plus the phone pass, the zone poll and a production deploy. One string and one added check fit inside the existing band, so it does not move. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/proposals/frontend-designer.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-ARCH02-1/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can sign in, browse, search, read, share, and withdraw documents with every home machine switched off, with the archive serving every one of those reads itself" | the operator | With every home machine off he can sign in, browse, search, read, share and withdraw, and the archive serves every read itself. | Away from home, or with a machine down, the cockpit fails at the moment he needs his archive. | With the home machines off, any of the six actions fails or depends on a home machine. | integrated | The cockpit at its ordinary address after the move, on any day the home machines are off. | The session starts from signed out; Share and withdraw keep their effect on the public reader | candidate |
| OBL-ARCH02-2/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can open the Library, a document, and Chats and see no device name, sleep state, or last-seen device time on any screen" | the operator | The Library, a document and Chats show no device name, sleep state or last-seen device time. | Screens that still speak of a device tell him something is asleep when nothing is, and send him to fix a machine the archive no longer needs. | Any of those screens shows a device name, sleep or asleep wording, or a device's last-seen time. | task | The cockpit's everyday screens after the device has left the path. | The Library, the document view and Chats keep their content and controls | candidate |
| OBL-ARCH02-3/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can see sign-in trouble, with an offer to sign in, when the browser session is refused, before any archive call" | the operator | When his browser session is refused he sees sign-in trouble with an offer to sign in, and no archive call is made for that page. | An expired session shown as an archive failure sends him chasing an outage that does not exist, and a page that calls the archive first exposes a private request to an unauthenticated browser. | A refused session shows anything other than sign-in trouble with an offer to sign in, or the archive receives a request for that page. | task | A private cockpit page opened after his session has expired, including one that expires while the Library is open. | A valid session whose archive credential is refused still shows archive failure, not a sign-in offer | candidate |
| OBL-ARCH02-4/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can see one plain archive-failure state with a Retry button when the archive itself fails, including a valid browser session whose archive credential or binding is refused" | the operator | When the archive itself fails, including a refused archive credential or binding, he sees one plain archive-failure state with Retry and stays signed in. | A sign-in offer for an archive failure signs him out for nothing, and a raw error tells him nothing he can act on. | An archive failure shows a sign-in offer, a raw error, or a dead session, or Retry does not reload the view once the archive is back. | task | Every cockpit screen that reads the archive, at the moment the archive or its credential fails. | The browser session stays signed in; Retry reloads the view once the archive is back | candidate |
| OBL-ARCH02-5/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can watch a withdrawn link stop opening within the stated, checkable time bound on the new archive" | the operator, and the people whose access he takes back | A link withdrawn from the cockpit stops opening on the new archive within the stated bound, page and figures alike, and stays withdrawn. | A document he took back stays readable to whoever holds the link, past the time he was told. | After a cockpit withdraw, the link still serves its document or a figure past the stated bound, or opens again on a later visit. | integrated | The share control in the cockpit, where he withdraws a link and expects strangers to lose it. | Other links keep opening; Re-sharing the document mints a new link | candidate |
| OBL-ARCH02-6/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can see the empty-Library state worded without offering to start a research run when the archive holds no documents" | the operator | An empty archive's Library speaks only about having no documents, with no offer to start a research run. | Offering a run the cockpit no longer starts sends him to a control that does nothing. | The empty Library offers to start research, or mentions the hive. | task | The Library on a fresh or emptied archive. | A Library with documents still lists them | candidate |
| OBL-ARCH04-1/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can find a document by search in a phone browser, away from home, with home machines switched off" | the operator, away from home | On a phone browser away from home, with the home machines off, he finds a known document by search and opens it. | The archive he relies on is unreachable exactly when he is away from his machines. | On the phone away from home, the search fails or the found document does not open. | integrated | His own phone on cell data, the phone reading surface after the app freeze. | The same search keeps working on a desktop browser | deferred — Person-only: it needs the operator's own phone on cell data away from home with the home machines switched off, which an evaluator pack cannot arrange; it is proven at the human gate. |
| OBL-ARCH04-2/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can read a document with its figures at phone width in the browser" | the operator reading on a phone | A document reads with its figures at phone width in the browser. | Broken figures or a desktop-width page make documents unreadable on the phone. | At phone width a figure is broken, or the page needs horizontal scrolling or a desktop-zoom layout. | task | The document page on a phone browser, the only phone reading surface after the app freeze. | The desktop reading column keeps its layout and figures | candidate |
| OBL-ARCH04-3/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can reach the archive from the phone browser with the phone app switched off" | the operator on his phone | With the phone app switched off, the archive loads and reads in the phone browser with no prompt to open the app. | A browser that redirects to a frozen app leaves him with no way to read on the phone. | With the app off, the phone browser is blocked, redirected to the app, or prompted to open it. | integrated | His phone after the mobile app is deprecated. | Public share links keep opening in the phone browser | deferred — Person-only: it needs the operator's real phone with the installed app force-quit or removed, which an evaluator pack cannot arrange; it is proven at the human gate. |
| OBL-ARCH04-4/1 | `3c37a9bc8:04-uc-arch.md`: "Operator can see the plain archive-failure banner at phone width when the archive is briefly unavailable" | the operator on his phone | When the archive is briefly unavailable, the phone shows the same plain archive-failure banner as the desktop, fitted to its width. | A desktop-width or device-worded banner on the phone is unreadable or points him at a machine that is not involved. | At phone width the banner overflows, names a device, shows a raw error, or differs in words from the desktop banner. | task | The cockpit on a phone during a short archive outage. | Retry stays usable at phone width; The desktop banner keeps its wording | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-ARCH02-1 · GUIDE-ARCH02-01: Serve every cockpit read through the archive binding → Find the cockpit call that still reaches a home machine → With the home machines off, each of the six actions succeeds from a signed-out start
- OBL-ARCH02-2 · GUIDE-ARCH02-02: Remove device state from the shell and the screens rather than relabel it → Search each screen's rendered text for device wording → None of the three screens shows device wording
- OBL-ARCH02-3 · GUIDE-ARCH02-03: Check the browser session before any archive call and answer a refusal with sign-in → Find the page or action that reaches the archive before the session check → A refused session offers sign-in and the archive receives no request for that page
- OBL-ARCH02-4 · GUIDE-ARCH02-04: Map every archive or credential failure to the one failure state, with Retry wired on every screen that reads the archive → Find the screen or failure kind that shows a different state or no Retry → Each induced archive failure shows the one failure state with Retry, the session survives, and Retry reloads the view after recovery
- OBL-ARCH02-5 · GUIDE-ARCH02-05: Make the withdraw reach the reader's cache and the figure route, not only the archive row → Find the path that still serves the page or a figure after the bound → After a cockpit withdraw the link and its figures answer the withdrawn page within the bound and on every later visit
- OBL-ARCH02-6 · GUIDE-ARCH02-06: Word the empty state about documents only → Read the empty Library on an archive with no documents → The empty Library speaks only about having no documents
- OBL-ARCH04-1 · GUIDE-ARCH04-01: Serve search and reading on the phone from the archive alone → Repeat the search on the phone away from home and find the failing request → On the phone away from home the known document is found and opens
- OBL-ARCH04-2 · GUIDE-ARCH04-02: Fit the reading column and its figures to the phone's width → Open a figure-heavy document at phone width and find what overflows or fails to load → At phone width every figure renders and nothing scrolls sideways
- OBL-ARCH04-3 · GUIDE-ARCH04-03: Serve the cockpit to the phone browser with no app hand-off → Open the archive on the phone with the app quit and find the redirect or prompt → With the app off, the archive loads and reads in the phone browser
- OBL-ARCH04-4 · GUIDE-ARCH04-04: Use the one archive-failure banner at every width → Induce an archive failure at phone width and compare the banner with desktop → At phone width the banner shows the desktop's plain words with no device wording and no overflow

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Web-client sprint 14 (in flight) must have landed: the production canary document and the unshare statement come from it, and it edits the share surfaces these states sit beside.
- Blob discovery closed (Sprint 04): the reading column's figures on the phone come from R2 only after the bytes are located and moved.
- The phone steps are person-only: a real phone on cell data with the home machines shut down by the operator himself.

#### PRD Coverage

- 04-uc-arch.md
- UC-ARCH-02
- UC-ARCH-04
- T-ARCH-005
- T-ARCH-006
- T-ARCH-007
- T-ARCH-008
- T-ARCH-009
- T-ARCH-010
- T-ARCH-015
- T-ARCH-016
- T-ARCH-017
- T-ARCH-018
- CAP-KEY-01
- CAP-SHAR-01
- J-COCKPIT-LIBRARY
- J-PHONE-READ
- 11-technical-requirements/00-planning-defaults.md (Inference host: roles, never machines)
- 11-technical-requirements/01-architecture-posture.md
- 11-technical-requirements/04-api-design.md
- 11-technical-requirements/07-ui-infrastructure.md
- 11-technical-requirements/08-technical-risks.md
- 11-technical-requirements/10-routing.md
- remediation-ledger.md

#### Capability Coverage

- CAP-KEY-01: consumer side of revocation: a revoked web client key is refused on the next request and the cockpit shows the archive-failure state with the browser session kept
- CAP-SHAR-01: a cockpit withdraw is served as the withdrawn page inside the 60-second bound on the new archive, page and figure alike

---

### Sprint 11: The Library names the client that wrote each document
<a id="sprint-11-the-library-names-the-client-that-wrote-each-document"></a>

**Sequence:** 11
**Timeline:** Phase 11
**Fidelity:** provisional
**Proposed by:** `trpc-planner` · `cloudflare-workers-planner` · `frontend-designer` · `mcp-planner` · `nextjs-planner` · `shadcn-ai-elements-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** On the rehearsal cockpit, whose archive holds the fixture's pre-split documents plus 1 document saved through the agent door as `claude-code` and 2 delivered under the `fulcrum` key, the signed-in operator opens `/library?writer=fulcrum` and sees exactly those 2 rows, each naming `fulcrum` as its writer, while a pre-split document still reads `writer not recorded (before the split)` on its row and in its header after a second client edits it.
**Entrypoint:** Web cockpit (`holocron-web`) — `/library?writer=`, reached through the Library's `Writer` filter, and `/library/<documentId>`, on the rehearsal deployment bound to the preview archive, desktop and 390 px. A real MCP client writes the documents at the preview agent door under keys from `holo clients issue`. The duplicate-name refusal (UC-CLIENT-01 AC-6) is read at the operator CLI, `holo clients issue` and `holo clients list` (PRD surface 4), against the same preview archive. First contact is `https://docs.holocrnlib.com/library` in the operator's own browser and `holo clients list` against production, both read-only.
**Before:** Read from HEAD 3c37a9bc8; not run. The cockpit shows no writer: `/library?writer=fulcrum` ignores the parameter and renders the whole list, because `FACET_KEYS` is `category, type, status, share` (`packages/web/components/screens/LibraryScreen.tsx:44`); `documentFiltersSchema` is `.strict()` with no `writer` key, so a writer filter is BAD_REQUEST (`packages/web/server/trpc/routers/documents.ts:57-71`); the row mappers in `packages/web/server/device/mcp.ts` carry no writer, and `LibraryRow` and `ProvenanceHeader` have no writer prop. At the archive door Sprint 01 already stamps `writer_client_id` from the authenticated client and returns `writer` on `get_document` only (`packages/archive/src/door/tools/documents.ts:126, 297`); Sprint 02 adds it to `store_document` and fails any other added field on `list_documents` and `hybrid_search` (TOOL-002 AC-1). A second `holo clients issue` under an active name is already refused naming that client (`packages/platform/src/cli/commands/clients.ts:343-346`; unique `name` in `packages/archive/migrations/0001_door_v1.sql:32`), proven only on a local database by `packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts`, never against the preview archive.
**Demonstrates:** UC-CLIENT-02, UC-CLIENT-01
**Shape:** product
**Proves (ACs):** UC-CLIENT-02: AC-1, AC-2, AC-3, AC-4; UC-CLIENT-01: AC-6

**First integrated demonstration:** Real start: an archive database no earlier run wrote to, holding the pinned fixture's pre-split rows, with `claude-code` and `fulcrum` issued by `holo clients issue` on the preview archive. Product action: a real MCP client saves 1 document as `claude-code` and delivers 2 as `fulcrum` at the preview door, then the signed-in operator opens `/library?writer=fulcrum` on the rehearsal cockpit. Observed: exactly those 2 rows, each naming `fulcrum`, and a second `holo clients issue fulcrum` refused naming the existing client. Needs the preview archive Worker on real D1, the rehearsal `holocron-web` on the archive binding with its sign-in store, the official MCP SDK client, and a browser driver at desktop and 390 px. Smallest prerequisite group: archive `writer` on list and search plus `filters.writer` (mcp-implementer), the BFF passthrough and strict `writer` key (trpc-implementer), the `?writer=` page read (nextjs-implementer), the writer line and facet (frontend-designer). Proof and repair owner: trpc-planner, with nextjs-implementer running the web lane.

**Owner questions (answer before the sprint starts):** none

**Sizing (provisional):** ~14 items · ~23–37 pts — Fourteen items. The web half is additive edits to mappers, one schema key, one facet and two component lines; the weight is the archive's filter and facet, the seeded world and the flow lane. v2.1.0 adds about 2 to 3: the duplicate-name proof (the refusal itself landed in Sprint 01) and a gate world on a fresh archive database so unique names do not collide across runs. The cockpit binding, the archive-origin harness, the delivery intake and the fixture import are left out as landed in Sprints 01, 05 and 08. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-03/proposals/trpc-planner.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-CLIENT-02-1/1 | `3c37a9bc8:05-uc-client.md`: "Operator can see the client that wrote a document on its Library row and in the document header" | The operator, reading his archive in the cockpit | Each document's Library row and its document header name the client that created it. | He cannot tell an agent's or Fulcrum's work from his own, so he trusts or shares a document without knowing where it came from. | A document created by a named client shows no writer, or a different client, on its row or in its header. | integrated | The cockpit Library and document page, when the operator decides what to read, trust or share. | Every existing row field and provenance line stays; the writer is an addition; The pre-split result fields the door returns on list, search and read keep their names and types (T-RETR-004) | candidate |
| OBL-CLIENT-02-2/1 | `3c37a9bc8:05-uc-client.md`: "Operator can filter the Library to documents written by Fulcrum" | The operator, looking for what Fulcrum has delivered | Filtering the Library by the Fulcrum writer lists every Fulcrum document and no other. | He misses a delivered research result, or mistakes another client's document for Fulcrum's. | The Fulcrum filter leaves out a Fulcrum document, includes a document another client wrote, or is ignored. | integrated | The cockpit Library, when the operator checks what the hive has delivered. | The existing category, type, status and share filters keep working alone and combined with the writer filter; The filter stays linkable from the address bar (07-ui-infrastructure) | candidate |
| OBL-CLIENT-02-3/1 | `3c37a9bc8:05-uc-client.md`: "Operator can read "writer not recorded (before the split)" on documents written before the split, never a guess" | The operator, reading documents migrated from before the split | A document saved before the split states that its writer was not recorded, on its row and in its header, and keeps saying so after any later edit. | A guessed name, or a later editor's, rewrites history: he believes a client wrote something it never wrote. | A pre-split document shows a client name, a blank, or the name of a client that edited it later. | integrated | The cockpit Library and document page across the documents moved from the device. | Later edits preserve that creation writer, including a null pre-split writer (UC-CLIENT-02); Editing a pre-split document still works | candidate |
| OBL-CLIENT-02-4/1 | `3c37a9bc8:05-uc-client.md`: "Terminal agent can see its own name on the document it just saved" | The operator's terminal agent, and the operator auditing its work | A document a client saves reads back with that client's name as its writer, whatever writer the caller claims. | A client could pass its work off as another's, and attribution in the Library stops meaning anything. | A saved document reads back with no writer, a writer the caller supplied, or the name of a client that edited it afterward. | task | The agent door, right after a terminal agent saves a note. | The caller cannot supply a different creation identity (04-api-design); Each tool keeps its pre-split shape, plus the additive writer | candidate |
| OBL-CLIENT-02-5/1 | `3c37a9bc8:05-uc-client.md`: "Every document names the client that created it, in the cockpit only." | The operator, and the people who read his shared links | The writer appears in the cockpit and nowhere a public reader sees. | Shared pages would tell anyone holding a link which agents and keys the operator uses. | A public share page, or its link preview, names the client that wrote the document. | integrated | The public reader and link previews, where people outside the cockpit read the operator's documents. | Shared pages keep serving the same document and the same withdrawn page; The cockpit still shows the writer | candidate |
| OBL-CLIENT-01-6/1 | `3c37a9bc8:05-uc-client.md`: "Operator can see a key issue refused, with a plain reason naming the existing client, when he gives a name another client already has" | The operator, managing which clients may use his archive | Issuing a key under a name another client already has is refused with a plain reason naming that client, and nothing about that client changes. | Two clients under one name make every document's writer ambiguous, and an issue could silently replace a working client's scopes or key. | The issue succeeds, prints a secret, creates a second client with that name, or changes the existing client's scopes or key. | task | The operator CLI, when he issues a key for a new purpose and reuses a name by mistake. | Re-issuing a revoked client's own key still works, the re-issue action the revocation refusal names (04-api-design); Issuing under a new name still shows the secret exactly once (UC-CLIENT-01 AC-2); Ordinary archive clients still cannot manage client rows | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-CLIENT-02-1 · GUIDE-CLIENT-02-1: Carry the archive's creation writer through every layer to both surfaces, unchanged → Find the layer that drops or replaces the writer and pass it through as an additive field → The row and the header name the creating client for a document saved through the door
- OBL-CLIENT-02-2 · GUIDE-CLIENT-02-2: Filter on the archive's creation writer, the same value the row shows → Make the filter reach the archive's list and search unchanged and apply it there → The Fulcrum filter lists exactly the documents whose row names Fulcrum
- OBL-CLIENT-02-3 · GUIDE-CLIENT-02-3: Treat a missing creation writer as a stated fact, never a value to fill → Stop any path that fills or replaces a null creation writer on read or on edit → A pre-split document reads the stated wording before and after another client edits it
- OBL-CLIENT-02-4 · GUIDE-CLIENT-02-4: Take the creation writer only from the authenticated client → Ignore any writer the caller sends and keep the creation writer on every later write → Read, list and search name the saving client after a forged writer and a later edit
- OBL-CLIENT-02-5 · GUIDE-CLIENT-02-5: Pass the writer only to cockpit surfaces → Remove the writer from whatever public surface renders it, leaving the cockpit's → A shared page and its preview carry no writer while the cockpit row still does
- OBL-CLIENT-01-6 · GUIDE-CLIENT-01-6: Refuse before any write and name the client that holds the name → Make the refusal plain, keep the existing row untouched, and print no secret → The client list shows one client by that name with its original scopes and a key that still works

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Real-service gate (D1): the gate world is written through the real preview door; canned rows do not close it.
- First contact needs the production cockpit on the archive, so Sprint 08's open items (blob discovery, scheduler identification, the restored-snapshot rollback rehearsal) stand in front of this sprint. None is closed here.
- Re-runnable world: client names are unique (UC-CLIENT-01 AC-6) and re-issuing a revoked name keeps the same client, so a second run on the same preview archive can mint no fresh `fulcrum` or `claude-code` and would count the first run's documents under `?writer=fulcrum`. Each run of the gate needs an archive database no earlier run has written to.

#### PRD Coverage

- 05-uc-client.md
- UC-CLIENT-02
- UC-CLIENT-01 (AC-6 only)
- T-CLIENT-006
- T-CLIENT-007
- T-CLIENT-008
- T-CLIENT-009
- T-CLIENT-010
- T-HIVE-007
- T-RETR-004 (additive `writer` on list and search keeps every pre-split field and type)
- J-COCKPIT-LIBRARY
- FLOW-CLIENT02-writer-on-row-and-header
- FLOW-CLIENT02-filter-by-fulcrum
- FLOW-CLIENT02-pre-split-honest
- FLOW-CLIENT02-agent-own-name
- CAP-KEY-01
- CAP-DELIV-01
- 11-technical-requirements/03-data-schema.md (client_keys unique name; documents.writer_client_id)
- 11-technical-requirements/04-api-design.md (writer attribution; additive fields; Web BFF surface)
- 11-technical-requirements/07-ui-infrastructure.md
- 11-technical-requirements/10-routing.md
- 11-technical-requirements/08-technical-risks.md
- remediation-ledger.md

#### Capability Coverage

- CAP-KEY-01: attribute hop: creation sets `writer_client_id` once; it is read back as additive `writer` on list, search and read; an edit by another client, a forged writer and a null pre-split writer all leave it unchanged. Issue hop, proof only: a name another client already has is refused naming that client, its scopes and key unchanged (UC-CLIENT-01 AC-6; the refusal landed in Sprint 01)
- CAP-DELIV-01: consumer side only: a document delivered under the `fulcrum` key is visible in the Library with Fulcrum as its writer

---

### Sprint 12: Fulcrum delivers finished research exactly once
<a id="sprint-12-fulcrum-delivers-finished-research-exactly-once"></a>

**Sequence:** 12
**Timeline:** Phase 12
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `mcp-planner` · `cloudflare-workers-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** A Fulcrum run with 3 sources and 2 figures that finished on the hive's host `inference1` while the archive was unreachable, with `holo hive deliveries --json` on the operator machine showing `"waiting": 1`, appears at `/library?writer=fulcrum` as exactly 1 row whose document shows all 3 sources and both figures once the archive is reachable again, even when the first confirmation is dropped and the delivery retried, after which `holo hive deliveries --json` shows `"waiting": 0` and names the archived document.
**Entrypoint:** Web cockpit `/library?writer=fulcrum` (PRD product surface 2), with `holo hive deliveries --json` on the operator machine, acting on `HOLO_HIVE_HOST` over SSH (surface 4), as the start and closing observation. The hive on `inference1` dials the deployed door behind that cockpit over HTTPS. The operator-machine lane keeps `wrangler dev` and reaches the router through the `FLEET_URL` tunnel.
**Before:** Observed 2026-11-02 at 8a9c25e23: `./bin/holo hive deliveries --json` prints `unknown command: hive`. Nothing under `packages/` reads `HOLO_HIVE_HOST`. The door's catalog lists only `store_document` and `get_document`, so `research_deliver` is not served. From `inference1`, an unauthenticated GET to the preview door's `/mcp` answers HTTP 501 and `mcp.holocrnlib.com/mcp` answers 302. No file under `fulcrum/`, `mission/` or `research/` in `packages/platform/src` uses the word figure, so no run can produce one. `/library?writer=fulcrum` ignores `writer` because `FACET_KEYS` is `category, type, status, share`. Observed 2026-10-13: Fulcrum has never run in production (`mission_runs` holds 0 rows). At this sprint's position the intent is: a finished run on `inference1` can only wait with `ARCHIVE_UNREACHABLE` (Sprint 06), and the door's `research_deliver` has only been called by hand (Sprint 01).
**Demonstrates:** UC-HIVE-02, UC-HIVE-03
**Shape:** product
**Proves (ACs):** UC-HIVE-02: AC-1, AC-2, AC-3, AC-4, AC-5; UC-HIVE-03: AC-1, AC-2, AC-3, AC-4

**First integrated demonstration:** Real start: a run with 3 sources and 2 figures finished on `inference1` and waiting in its outbox while the archive is unreachable -> product action: restore reachability through a loopback proxy on the host that drops the first confirmation -> observed: `/library?writer=fulcrum` shows exactly one row with all sources and both figures, and `holo hive deliveries --json` reads zero waiting and names that document. Needs the deployed door with real D1, R2 and Vectorize, the `fulcrum` key on the host, and the real fleet. Smallest prerequisite group: the delivery client, `research_deliver` intake with invisible figure staging and one D1 batch, and the key on the host. Proof and repair: mastra-implementer for the hive side and the gate run; cloudflare-workers-implementer for staging and the D1 batch; mcp-implementer for the door's refusals. Revalidated at promotion. Proposed by: mastra-planner

**Owner questions (answer before the sprint starts):**

- When Fulcrum revises a dossier it already delivered, should the archive receive a second document, or should Fulcrum update the first one? *Why:* Fulcrum's key may push, search and read only, with no update; the delivery contract and the Library's row count depend on your answer. *Waits on it:* the dossier-revision item and the delivery client
- No `fulcrum` client exists yet (production `holo clients list`, 2026-11-11), and no key is on any machine. Will you run `holo clients issue fulcrum` yourself, so the secret it shows once goes straight into `inference1`'s hive secrets file, or may the plan pipe it there without printing it? *Why:* `holo clients issue` shows a secret only once, and the plan never writes it to the repository or a log. Issuing again under the same name keeps the writer `fulcrum` in the Library. *Waits on it:* the key-on-the-host item, the revocation drill (T-HIVE-012) and the gate run from the host

**Sizing (provisional):** ~13 items · ~38–62 pts — Unchanged from 2026-11-02: the journey's request and cancel legs move to Sprints 14 and 17 without removing a delivery item here, and the owner ruling adds no item. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-03/proposals/mastra-planner.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-HIVE02-1/1 | `3c37a9bc8:06-uc-hive.md`: "Fulcrum can push a finished research document with its sources and figures through the same client door a terminal agent uses, under its own key" | The operator, who wants finished research in his archive without carrying it there | Fulcrum delivers a finished document with its sources and figures through the agent door, under its own key. | Research needs a private side door or a borrowed key, so its writer is wrong and its access cannot be revoked alone. | A delivery lands through a route a terminal agent cannot use, or under a key that is not Fulcrum's own. | integrated | The hive's delivery client calling the deployed archive door from its host. | Other clients' keys and calls are unaffected | candidate |
| OBL-HIVE02-2/1 | `3c37a9bc8:06-uc-hive.md`: "System can land a delivery whole or not at all, so a reader never sees a document whose figures or sources are missing" | Readers of the Library and of shared links | A delivered document becomes visible only with every source and figure, or not at all. | A reader opens research with broken figures or missing sources and cannot trust it. | During or after a failed delivery, a document is visible with fewer sources or figures than were sent. | integrated | The door's delivery intake on the deployed archive. | A delivery that failed partway lands whole on retry; Staged figures of a failed delivery stay invisible | candidate |
| OBL-HIVE02-3/1 | `3c37a9bc8:06-uc-hive.md`: "Fulcrum can read a confirmation that names the archived document, so it can tell the operator where the result lives" | The operator, looking for where a delivered result lives | Each landed delivery returns a confirmation naming the archived document, and the hive keeps it. | The operator cannot find a delivered result, or the hive cannot tell landed work from waiting work. | A landed delivery has no stored confirmation, or its confirmation names no document or the wrong one. | integrated | The hive's deliveries list on the operator CLI after a delivery lands. | The confirmation survives hive restarts | candidate |
| OBL-HIVE02-4/1 | `3c37a9bc8:06-uc-hive.md`: "Operator can see the delivered document in the Library with Fulcrum as its writer, findable by search" | The operator, reading delivered research in the cockpit | A delivered document appears in the Library with Fulcrum as its writer and is found by search, including meaning search. | Delivered research is in the archive but invisible or unattributed, so the operator cannot find or trust it. | A delivered document is missing from the Library's Fulcrum filter, shows another writer, or is not found by search. | integrated | The cockpit Library's writer filter and search. | Pre-split documents keep their honest no-writer wording | candidate |
| OBL-HIVE02-5/1 | `3c37a9bc8:06-uc-hive.md`: "System can refuse an oversize or malformed delivery with a named reason at the door instead of accepting a truncated surprise" | The operator, and readers of what Fulcrum delivers | An oversize or malformed delivery is refused at the door with a named reason, and nothing from it is stored. | A delivery is silently cut short or half-stored, and the operator never learns why research looks wrong. | An oversize or malformed delivery is accepted, truncated, partly stored, or refused without a reason. | integrated | The door's delivery intake and the hive's record of the refusal. | A well-formed delivery within the limits still lands | candidate |
| OBL-HIVE03-1/1 | `3c37a9bc8:06-uc-hive.md`: "Fulcrum can keep a finished run on the owner's machines and retry the delivery on its own when the archive cannot be reached" | The operator, who should not have to resend research after an outage | Finished work waits on the host and is delivered without the operator once the archive comes back. | Every outage needs a manual resend, or work is dropped. | After the archive becomes reachable again, a waiting delivery needs a manual action to land, or is gone. | integrated | The hive's own retry clock on its host. | Retries keep the same delivery identity | candidate |
| OBL-HIVE03-2/1 | `3c37a9bc8:06-uc-hive.md`: "Operator can see how many deliveries are waiting and read the reason any delivery failed" | The operator, telling stuck work from finished work | The command line shows the waiting count and a plain reason for each failed delivery. | The operator cannot tell stuck work from finished work, or why a delivery failed. | The waiting count is wrong, or a failed delivery shows no reason or only a bare code. | integrated | The operator CLI's deliveries list. | Counts include work the archive has not received | candidate |
| OBL-HIVE03-3/1 | `3c37a9bc8:06-uc-hive.md`: "System can archive exactly one document when a delivery is retried after a lost confirmation, never two" | The operator and readers of the Library | A retry after a lost confirmation returns the original confirmation and creates no second document. | The Library fills with duplicate research, and links and counts disagree. | A retry after a dropped confirmation creates a second document or a second Library row. | integrated | The door's delivery intake under a retry, seen in the Library. | The first document and its figures stay as committed | candidate |
| OBL-HIVE03-4/1 | `3c37a9bc8:06-uc-hive.md`: "Operator can see a delivery refused with a named reason when Fulcrum's key is revoked, while every other client keeps working" | The operator, cutting off one client without breaking the rest | Revoking Fulcrum's key refuses its deliveries by name and leaves every other client working. | Revoking a key either does not stop Fulcrum or breaks other clients. | A delivery under a revoked Fulcrum key lands, is refused without a named reason, or another client's call fails. | integrated | The door's per-call key check, seen in the hive's deliveries list. | The refused delivery stays in the outbox, not lost | candidate |
| OBL-HIVE03-5/1 | `3c37a9bc8:11-technical-requirements/03-data-schema.md`: "Same id and same digest return the stored confirmation. Same id and a different digest is `DELIVERY_ID_CONFLICT` and does not overwrite committed figure bytes." | Readers of delivered research | A retry with changed content under an old identity is refused and cannot replace what was delivered. | A buggy or stale retry silently swaps a delivered document's figures. | A retry with the same identity and different content changes a committed figure or document. | integrated | The door's delivery intake, facing retries from the hive. | An identical retry still returns the stored confirmation | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-HIVE02-1 · GUIDE-HIVE02-1: Use the public client door and the Fulcrum key only. → Send deliveries through the door's delivery tool with the key from the host's secrets. → A delivery lands through the agent door and the Library names Fulcrum as its writer.
- OBL-HIVE02-2 · GUIDE-HIVE02-2: Make visibility the last step of one commit. → Stage figures invisibly and publish the document, its sources, and its figures in one commit. → A delivery broken at the file step or the database step leaves nothing visible, and its retry lands whole.
- OBL-HIVE02-3 · GUIDE-HIVE02-3: Store the door's confirmation with the outbox entry. → Record the returned document identity on the delivery and show it in the deliveries list. → After a delivery lands, the deliveries list shows nothing waiting for it and names its archived document.
- OBL-HIVE02-4 · GUIDE-HIVE02-4: Set the writer from the authenticated key, and commit embedding work with the document. → Assign the creation writer from Fulcrum's key at intake and record embedding intent in the same commit. → The delivered document appears under the Fulcrum filter and is found by a meaning search.
- OBL-HIVE02-5 · GUIDE-HIVE02-5: Validate size and shape before storing anything. → Check limits and schema at intake, return the named refusal, and record that reason on the hive's delivery. → Each oversize or malformed delivery is refused with its reason, nothing is stored, and the hive shows that reason.
- OBL-HIVE03-1 · GUIDE-HIVE03-1: Retry from the outbox on the hive's own schedule. → Keep unconfirmed deliveries in the outbox and retry them with backoff under the same identity. → A delivery that waited through an outage lands on its own once the archive is reachable.
- OBL-HIVE03-2 · GUIDE-HIVE03-2: Report from the outbox, with the door's own reason. → Count waiting entries from the outbox and store the door's plain reason on each failure. → With some deliveries waiting and one refused, the list shows the right count and the refusal's plain reason.
- OBL-HIVE03-3 · GUIDE-HIVE03-3: Make the delivery identity the idempotency key. → Return the stored confirmation for a repeated identity with the same content. → After a dropped confirmation and a retry, the Library holds exactly one document for that delivery.
- OBL-HIVE03-4 · GUIDE-HIVE03-4: Resolve the key on every call and keep refused work. → Map the door's revoked-key refusal to a named failure on the delivery and keep the entry. → After revocation, the delivery is refused by name and kept on the host, and another client's call succeeds.
- OBL-HIVE03-5 · GUIDE-HIVE03-5: Compare content digests before writing anything. → Refuse a changed payload under a known identity before any byte is staged over committed ones. → A changed retry is refused by name and the delivered document is unchanged.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- real-service gates: R2 and D1 failure drills on disposable storage
- real-service gate: fleet on the host's router and pool; a skipped fleet leaves the hive criteria pending
- the `fulcrum` key and the door address are on the host through the secrets path, never written to the repository or printed
- owner decision on dossier revisions

#### PRD Coverage

- 06-uc-hive.md
- UC-HIVE-02
- UC-HIVE-03
- T-HIVE-004
- T-HIVE-005
- T-HIVE-006
- T-HIVE-007
- T-HIVE-008
- T-HIVE-009
- T-HIVE-010
- T-HIVE-011
- T-HIVE-012
- CAP-DELIV-01
- CAP-HOST-01 (delivery-client consumer hop)
- 11-technical-requirements/04-api-design.md (delivery contract, refusal codes)
- 11-technical-requirements/03-data-schema.md (fulcrum_deliveries; Research artifacts and files)
- 11-technical-requirements/00-planning-defaults.md (Delivery and cancellation; Proof that does not close acceptance; Inference host; Local first-contact commands)
- 11-technical-requirements/11-e2e-testing.md (reference flow 3; FLEET_URL tunnel)
- J-RESEARCH-DELIVER (delivery legs only: a whole push under Fulcrum's own key, a confirmation naming the document, the Library row with writer Fulcrum findable by meaning, and a lost-confirmation retry returning the same confirmation; the whole journey, which starts from a collected request and ends with a cancel answered 'already delivered', runs in Sprint 17)
- remediation-ledger.md (CHG-001, CHG-010, CHG-018)

#### Capability Coverage

- CAP-DELIV-01: the whole chain for autonomous deliveries and its proof: local commit with outbox, `research_deliver`, invisible R2 staging, one D1 batch, confirmation stored in the outbox, every listed failure mode except the requested-delivery and cancel races (Sprint 14, Sprint 17).
- CAP-KEY-01: consumer: the Fulcrum key is resolved per call; its revocation surfaces as `KEY_REVOKED` naming the date while other clients keep working.
- CAP-EMBD-01: trigger: `research_deliver` commits embedding intent with the document.
- CAP-HOST-01: consumer only: the delivery client on the host reads its door address and the one `fulcrum` key through the secrets path. The router, launch-job and role-check hops on `inference1` are Sprint 06's, and a delivery landing once after a move is Sprint 19's.

---

### Sprint 13: The cockpit says when the hive was last heard from
<a id="sprint-13-the-cockpit-says-when-the-hive-was-last-heard-from"></a>

**Sequence:** 13
**Timeline:** Phase 13
**Fidelity:** provisional
**Proposed by:** `trpc-planner` · `frontend-designer` · `mastra-planner` · `mcp-planner` · `nextjs-planner` · `shadcn-ai-elements-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With a hive that checked in once reporting 0 waiting deliveries and then finished 2 runs while it could not reach the archive, an operator reads `Fulcrum · disconnected · last heard from <the time of that check-in>` with `0 waiting as of that report` in the cockpit's status slot while `holo hive deliveries --json` on his machine prints `"waiting": 2`, and the slot reads `2 waiting` only after the hive's next accepted check-in.
**Entrypoint:** Web cockpit (`holocron-web`) — the shell status slot on `/library` and `/chats`, in the navigation rail on desktop and the mobile header at 390 px, read beside the operator CLI `holo hive status --json` and `holo hive deliveries --json` on the operator's machine. The cut-off leg runs on the hive lane's held world against a rehearsal cockpit. The unreachable-host and unset-host answers (T-HIVE-022, T-HIVE-023) are built in Sprint 03 (the unset-host answer is proven again on `inference1` in Sprint 06; the unreachable-host answer meets its first real cut of `inference1` here); here J-HIVE-STATUS runs them from `holo hive` on the operator's machine, beside the cockpit's last report. The never-connected, start and stop legs and first contact run on `https://docs.holocrnlib.com`.
**Before:** Read from HEAD 3c37a9bc8; not run. The cockpit shows no hive state: `appRouter` mounts only `device` and `documents` (`packages/web/server/trpc/routers/_app.ts:11-14`), so there is no `hive.status`. The desktop rail prints a hard-coded `holocron-01 · online` from `getShellData()` (`packages/web/app/(app)/layout.tsx:27-32`), and `MobileHeader` is mounted nowhere, so a 390 px cockpit has no status slot at all. `packages/platform/src/cli/holo.ts` has no `hive` case, so `holo hive status --json` is not a command. The archive has no `hive_check_in` or `hive_status` tool and no `hive_reports` table: migrations 0001 and 0002 hold none, Sprint 01's DOOR-003 leaves the table to the first sprint that uses it, and Sprint 02 plans `deep_research` to answer `hiveLastSeen` null because nothing can check in.
**Demonstrates:** UC-HIVE-04
**Shape:** product
**Proves (ACs):** UC-HIVE-04: AC-1, AC-2, AC-3, AC-4, AC-5

**First integrated demonstration:** Real start: an archive with no check-in, then a standalone hive on its host that checks in once with 0 waiting. Product action: cut the hive off from the archive, let it finish 2 real fleet runs, open `/library` on the rehearsal cockpit and run `holo hive deliveries --json` on the operator machine. Observed: the slot reads `Fulcrum · disconnected · last heard from <that check-in time>` with `0 waiting as of that report` while the CLI prints `"waiting": 2`, and `2 waiting` appears only after the next accepted check-in. Needs the real fleet, the standalone hive with its private Postgres, the archive with `hive_check_in` and `hive_status`, and the rehearsal cockpit on the archive binding. Smallest prerequisite group: `hive_check_in`, the `hive_reports` migration and `hive_status` (mcp-implementer), the `hive.status` query (trpc-implementer), the slot states (frontend-designer), the check-in loop (mastra-implementer). Proof and repair owner: trpc-planner for the cockpit leg, mastra-planner for the hive lane.

**Owner questions (answer before the sprint starts):**

- During Sprint 13's gate, may the hive's host, `inference1`, be cut off from your laptop for a short window you pick, and when? It can share the window you approve for Sprint 06's reboots of `inference1`. *Why:* The rewritten J-HIVE-STATUS journey checks that `holo hive` names a host it cannot reach and prints no counts, while the cockpit keeps showing the last report. That needs the host truly unreachable from your machine while finished runs wait on it, then reconnected. Other agent loops use that machine's model server, so the cut interrupts them for that window. *Waits on it:* Sprint 13's J-HIVE-STATUS replay (the unreachable-host leg)

- **Inherited from Sprint 03 (2026-11-04 re-plan) — HIVE-008 AC-6 / OBL-HIVE04-1/1's proof:** *a silent host is named, the commands fail, and no counts are shown* (`{"error":"host_unreachable","host":"<host>"}`, exit 3, 20 s deadline) — Sprint 03 builds and reviews the naming and the failure table in `holo hive` but cannot cut a host (that permission was withdrawn for this sprint), and this sprint already owns J-HIVE-STATUS and its owner question asks for the host cut off from the laptop for a short window; the step is one real cut of the hive's host for 180 s with `holo hive status --json` and `holo hive deliveries --json` each exiting 3 and printing no count, then the real waiting count once the host answers.

**Sizing (provisional):** ~13 items · ~22–36 pts — Thirteen items. The web side is one read procedure, one query and one reworded slot with a first phone mount; the weight is the check-in contract, the hive loop and a held world that can cut the hive off. v2.1.0 adds about 1 for the J-HIVE-STATUS replay with the host cut off; the unreachable-host and unset-host answers are built in Sprint 03, the unset-host answer is proven again on `inference1` in Sprint 06, and the first real cut of the host is this sprint's. The `hive_reports` migration adds about 1, because no Sprint 02 task adds it. The standalone hive, its CLI and its lane are left out as landed in Sprint 03, and so is bringing them up on `inference1` (Sprint 06), including moving `holo hive start|stop|status` off `systemctl`, which `inference1` does not have. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-03/proposals/trpc-planner.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-HIVE-04-1/1 | `3c37a9bc8:06-uc-hive.md`: "System can show "never connected" as the hive's state before Fulcrum has ever checked in" | The operator, the first time he looks at the cockpit after the split | Before Fulcrum has ever checked in, the cockpit's status slot says the hive has never connected. | A blank or invented state makes him think the hive has run when it never has, so he waits for research that will not come. | Before any check-in, the slot is blank, shows an error, or claims a running, idle or disconnected hive. | integrated | The cockpit shell on desktop and phone. | Every cockpit page still loads and works while the hive has never connected; The slot names no machine (Planning defaults § Inference host) | candidate |
| OBL-HIVE-04-2/1 | `3c37a9bc8:06-uc-hive.md`: "Operator can see Fulcrum's state as one of running, idle, disconnected, or never connected, worded as "last heard from" with a time" | The operator, glancing at the cockpit while he works | The slot shows one of the four states, always worded as last heard from with a time that is the archive's receipt of the last check-in. | Wording that claims the hive is live misleads him exactly when it has gone quiet. | The slot makes a live claim with no last-heard-from time, shows a state outside the four, or shows a time the archive never received. | integrated | The cockpit's status slot in the navigation rail and the phone header. | The slot names no machine; The time is the archive's receipt time (CAP-CTRL-01) | candidate |
| OBL-HIVE-04-3/1 | `3c37a9bc8:06-uc-hive.md`: "The cockpit shows the last hive report and its receipt time, never a live count." | The operator, deciding whether finished research is waiting | Counts in the cockpit are the last accepted report's counts, labelled as such, and change only when the archive accepts a new check-in. | An invented count tells him work is waiting or delivered when the archive has not heard so. | The cockpit shows a count the archive has not received, or changes a count without a new accepted check-in. | integrated | The cockpit's status slot while the hive cannot reach the archive. | The local command line still reports current counts while disconnected (CAP-CTRL-01); A repair here must not make the command line copy the cockpit's last report, or print any count for an unreachable or unset host | candidate |
| OBL-HIVE-04-4/1 | `3c37a9bc8:06-uc-hive.md`: "Operator can read how long the hive has been disconnected and how much finished work is waiting to be pushed" | The operator, when the hive has gone quiet | While the hive is disconnected, the slot says for how long and how much finished work the last report said was waiting. | He cannot tell a hive that dropped a minute ago from one that has been silent for hours, or how much work is at stake. | A disconnected slot shows no duration, no waiting count, or a waiting count other than the last report's. | integrated | The cockpit's status slot on desktop and phone. | The waiting count stays labelled as of the last report; The slot names no machine | candidate |
| OBL-HIVE-04-5/1 | `3c37a9bc8:06-uc-hive.md`: "Operator can ask the command line on his own machines for the live state of the hive" | The operator, at his own machine | The hive commands on his machines print the current local activity and waiting count, including work the archive has not received. | While the cockpit can only show the last report, the command line is his only way to learn what is really waiting. | The command line copies the cockpit's last report, or leaves out work the archive has not received. | task | The operator CLI, when the cockpit says disconnected. | The commands keep naming the host (Planning defaults § Inference host, Machine names) | candidate |
| OBL-HIVE-04-6/1 | `3c37a9bc8:12-e2e-testing-criteria.md`: "Operator asks the command line for the hive's state while its host is unreachable and reads the host named, with no counts." | The operator, when the hive's host has dropped off | When the host cannot be reached, the hive commands name it, fail, and print no counts. | A silent host that reads as nothing waiting hides finished research he would otherwise go and recover. | With the host unreachable, a command prints any count, including zero, succeeds, or does not name the host. | task | The operator CLI, the only live view of the hive. | Once the host is reachable again, the commands report its waiting work; The archive and the cockpit keep working while the host is down (CAP-HOST-01); The cockpit slot keeps its last-report count and its 'as of that report' label, names no machine, and gains no live count; a repair to the command line must not strip or copy either | deferred — Built and first proven in Sprint 03, where the `holo hive` commands land. This sprint only replays it in J-HIVE-STATUS, so a holdout on it belongs to Sprint 03's pack, not to a Sprint 13 task that does not touch it. |
| OBL-HIVE-04-7/1 | `3c37a9bc8:12-e2e-testing-criteria.md`: "Operator runs the hive commands with no host configured and reads `host_not_set`." | The operator, on a machine where no hive host is configured | With no host configured, every hive command says so and acts on no machine. | A default host would start, stop or report a hive on a machine he never chose. | With no host configured, a command prints a count, picks a host, or starts or stops a hive. | task | The operator CLI on a fresh or misconfigured machine. | `local` still means this machine, for the host itself and for test lanes (Planning defaults § Inference host, Host setting); The cockpit slot keeps its last-report count and label, names no machine, and gains no live count; a repair to the command line must not strip or copy either | deferred — Built and first proven in Sprint 03, where the `holo hive` commands land. This sprint only replays it in J-HIVE-STATUS, so a holdout on it belongs to Sprint 03's pack, not to a Sprint 13 task that does not touch it. |
| OBL-HIVE-04-8/1 | `3c37a9bc8:06-uc-hive.md`: "Operator can keep reading and sharing the archive regardless of the hive's state" | The operator, and everyone his shared links reach | Reading and sharing the archive work in every hive state. | A hive problem would take the archive away from him, though the archive does not need the hive. | Reading or sharing fails, or is disabled, because of the hive's state. | integrated | The cockpit with the hive disconnected or never connected. | The status slot still reports the hive's state honestly while everything else works | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-HIVE-04-1 · GUIDE-HIVE-04-1: Treat the absence of any accepted check-in as its own stated state → Make the last-report read answer never connected when no report exists, and render it → A fresh archive's cockpit slot reads never connected
- OBL-HIVE-04-2 · GUIDE-HIVE-04-2: Derive the state and the time from the archive's last accepted report only → Replace any live or locally computed claim with the last report and its receipt time → Across a check-in and a stop, each state reads last heard from with the archive's receipt time
- OBL-HIVE-04-3 · GUIDE-HIVE-04-3: Show only what the last accepted report said, and say that it is that report → Remove any count source other than the last accepted report → The slot's count moves only after the archive accepts a new check-in
- OBL-HIVE-04-4 · GUIDE-HIVE-04-4: Measure the duration from the archive's last receipt time → Add the duration and the last report's waiting count to the disconnected state → A disconnected slot shows how long and the last report's waiting count
- OBL-HIVE-04-5 · GUIDE-HIVE-04-5: Read the hive's own state on its host, not the archive's → Make the commands report the host's local outbox and activity → The command line shows waiting work the cockpit does not yet show
- OBL-HIVE-04-6 · GUIDE-HIVE-04-6: Treat an unreachable host as a failure to report, never as an empty report → Fail the command naming the host before any count is printed → With the host cut off, the commands name it and print no count; reconnected, they report its waiting work
- OBL-HIVE-04-7 · GUIDE-HIVE-04-7: Have no default host → Check the host setting before any other action and refuse when it is unset → Each hive command answers that no host is set and touches no machine
- OBL-HIVE-04-8 · GUIDE-HIVE-04-8: Keep the hive read separate from every archive capability → Contain a hive-status failure to the slot → With the hive disconnected, reading and sharing in the cockpit succeed

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Real-service gate (fleet): the 2 finished runs are real fleet runs under the standalone hive. A skipped fleet leaves this gate pending.
- First contact needs the production cockpit on the archive, so Sprint 08's open items stand in front of this sprint. None is closed here.
- Host network window: J-HIVE-STATUS's unreachable-host leg needs the hive's host unreachable from the operator machine while finished runs wait on it, then reconnected. No earlier sprint cuts the host off, so this is its first real cut; it may share the window the owner approves for Sprint 06's reboots (see owner question).

#### PRD Coverage

- 06-uc-hive.md
- UC-HIVE-04
- T-HIVE-013
- T-HIVE-014
- T-HIVE-015
- T-HIVE-016
- T-HIVE-017 (read, search, save and share legs; the chat leg runs in Sprint 14)
- T-HIVE-022 (built in Sprint 03; first proven here, in J-HIVE-STATUS, against a real cut of `inference1`)
- T-HIVE-023 (built in Sprint 03, proven again on `inference1` in Sprint 06; replayed here in J-HIVE-STATUS)
- J-HIVE-STATUS
- FLOW-HIVE04-never-connected
- FLOW-HIVE04-last-heard-wording
- FLOW-HIVE04-disconnected-detail
- FLOW-HIVE04-cli-live-state
- CAP-CTRL-01
- CAP-HOST-01 (failure mode, replayed: unreachable or unset host)
- 11-technical-requirements/00-planning-defaults.md (Hive control timing; Local first-contact commands; Inference host)
- 11-technical-requirements/03-data-schema.md (hive_reports)
- 11-technical-requirements/04-api-design.md (hive_check_in; hive_status; Web BFF surface: hive.status)
- 11-technical-requirements/07-ui-infrastructure.md
- 11-technical-requirements/10-routing.md
- remediation-ledger.md

#### Capability Coverage

- CAP-CTRL-01: boundary contract: check-in interval and the 120-second disconnect threshold; the archive receipt time is the cockpit's clock; cockpit counts are the last report and local CLI counts are current while disconnected
- CAP-HOST-01: failure mode, replayed beside the cockpit: Sprint 03 builds the unreachable-host and unset-host answers, Sprint 06 proves the unset one again on `inference1`, and the first real cut of `inference1` is this sprint's; J-HIVE-STATUS replays both here while the slot keeps showing the last report

---

### Sprint 14: A research request left at the archive is collected by the hive
<a id="sprint-14-a-research-request-left-at-the-archive-is-collected-by-the-hive"></a>

**Sequence:** 14
**Timeline:** Phase 14
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `mcp-planner` · `cloudflare-workers-planner` · `nextjs-planner` · `trpc-planner` · `shadcn-ai-elements-planner` · `frontend-designer`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With the hive stopped by `holo hive stop` and its host rebooted since, an operator who asks for deep research on one named topic in `/chats` reads within 10 seconds a research card saying `waiting for Fulcrum · last heard from <time>`, and after `holo hive start` alone that same card is replaced by the delivered document's Library row, the run having finished on the local fleet.
**Entrypoint:** web cockpit `/chats` (PRD product surface 2); the same request is left by a real MCP client through `deep_research` at the agent door (surface 3), and the hive is stopped with `holo hive stop` before its host reboots and started with `holo hive start` (surface 4)
**Before:** Typing in `/chats` does nothing: `sendMessage`, `stopStream`, `runSlashCommand` and `cancelResearchRun` are empty `TODO(data-wiring)` Server Actions (`packages/web/app/(app)/chats/actions.ts`), `getConversation` returns no messages, there is no `chat` or `research` router, and `ResearchCardStatus` is `dispatched | stalled | cancelled | finished` with no waiting state. At the device door `deep_research` starts a workflow inside the origin process (`executor.ts` → `kickoffResearch`) and returns no `hiveLastSeen`; no claim tool and no hive claim loop exist. At this sprint's position the intent is: after `holo hive stop` and a reboot the hive stays down on `inference1` under the launch job Sprint 06 gives it, but a request left at the cloud door is never collected, because no claim loop exists.
**Demonstrates:** UC-RSCH-01, UC-HIVE-01
**Shape:** product
**Proves (ACs):** UC-RSCH-01: AC-1, AC-2, AC-3, AC-4, AC-5; UC-HIVE-01: AC-2, AC-3

**First integrated demonstration:** Real start: the hive stopped with `holo hive stop` and `inference1` rebooted since, the operator signed in to the deployed cockpit -> product action: ask `/chats` for deep research on one named topic, then run `holo hive start` -> observed: within 10 seconds a card reading `waiting for Fulcrum · last heard from <time>`, later replaced by the delivered document's Library row. Needs the real Anthropic provider, the deployed archive Worker with Mastra inside it, Sprint 13's check-in, and the real fleet. Smallest prerequisite group: the request row with its immediate answer, the hive's claim loop, and the chat path through the BFF to the archive's agent. Proof and repair: mastra-implementer for the claim loop and the in-Worker agent; trpc-implementer and nextjs-implementer for the chat path. Revalidated at promotion. Proposed by: mastra-planner

**Owner questions (answer before the sprint starts):**

- Which plan owns sending a chat message: web-client sprints 15 to 20, which put the chat loop in the BFF with the AI SDK, or this PRD, which puts the chat agent inside the archive Worker? *Why:* Two plans build the same chat send; one must stand down before this sprint's tasks are written. *Waits on it:* promotion of this sprint and every chat item in it
- Who puts the Anthropic API key on the archive Worker as a secret, and on which account? *Why:* Archive chat keeps the Anthropic provider, and a recorded reply does not pass; the gate needs a real dispatch from Chats. *Waits on it:* the in-Worker chat agent and the gate (T-RSCH-001)
- When may `inference1` be rebooted once more, after `holo hive stop`, for this sprint's gate? *Why:* The gate starts from a stopped hive on a rebooted host to prove the stop holds (T-HIVE-021); other agent loops lose `implementer` on `inference1` while it restarts. *Waits on it:* the gate run and the stop-through-reboot proof

**Sizing (provisional):** ~12 items · ~71–114 pts — Was 68-110 across twenty-two items, grouped here into twelve. T-HIVE-021 adds one reboot proof (about 2-3); widening Sprint 02's allowed added fields adds about 1. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-03/proposals/mastra-planner.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-RSCH01-1/1 | `3c37a9bc8:07-uc-rsch.md`: "Operator can ask for deep research from the terminal or the cockpit's Chats using the research tools already known there" | The operator, asking for research from his terminal or his cockpit | Research is requested with the same tool names from a terminal agent and from the cockpit's Chats. | The operator has to learn a new way to ask for research, or one of his two places stops working. | A research request from Chats or from the agent door is refused, needs a renamed tool, or is answered by a canned reply instead of a real dispatch. | integrated | The cockpit's Chats and the agent door, both leaving a request at the archive. | The research tool names stay as they were before the split | candidate |
| OBL-RSCH01-2/1 | `3c37a9bc8:07-uc-rsch.md`: "Whoever asks for research can read an immediate plain answer naming the state — accepted and by whom, hive offline, or hive busy — with no silent hang" | Whoever asks for research, person or agent | A research request is answered at once with a plain state. | The asker waits on a spinner and cannot tell whether research will ever run. | A request hangs, times out, or answers without naming accepted, offline, or busy. | integrated | The research card in Chats and the agent door's answer. | The request is stored whichever state is answered | candidate |
| OBL-RSCH01-3/1 | `3c37a9bc8:07-uc-rsch.md`: "Operator can see a request show as waiting for Fulcrum, with the time the hive was last heard from, when no hive is collecting" | The operator, wondering why research has not started | With no hive collecting, the request reads as waiting for Fulcrum with the last-heard-from time. | A request sits unclaimed with no sign of why, and the operator assumes research is running. | With the hive stopped, the card shows a running or finished state, or no last-heard-from time. | integrated | The research card in Chats while the hive is stopped. | The card names no machine | candidate |
| OBL-RSCH01-4/1 | `3c37a9bc8:07-uc-rsch.md`: "Fulcrum can collect a queued request when it checks in and run it on the owner's machines" | The operator, who left research to be done at home | The hive collects a waiting request on check-in, runs it at home, and delivers its result. | Requests pile up at the archive and never run. | After the hive starts, a queued request stays queued, runs somewhere other than the owner's machines, or finishes on a canned fleet. | integrated | The hive's claim loop on its host and the Library row it produces. | Autonomous runs and their deliveries keep working | candidate |
| OBL-RSCH01-5/1 | `3c37a9bc8:07-uc-rsch.md`: "System can keep a pending request across hive restarts and archive updates" | The operator, whose request must not vanish during maintenance | A pending request survives a hive restart and an archive deploy. | A restart or a deploy silently drops research the operator asked for. | After a hive restart or an archive deploy, a pending request is gone or can no longer be collected. | integrated | The archive's request store across deploys, and the hive across restarts. | Collected and delivered requests keep their state | candidate |
| OBL-HIVE01-4/1 | `3c37a9bc8:12-e2e-testing-criteria.md`: "Operator stops Fulcrum with `holo hive stop`, and it stays stopped through a reboot of its host until `holo hive start`." | The operator, who stops the hive on purpose | A stopped hive stays stopped through a reboot of its host, so requests wait; the start command alone brings it back to collect them. | A hive the operator stopped comes back after a power cut and takes requests he meant to hold, or needs more than the start command to return. | After a stop and a reboot, the hive collects a request before the operator starts it, the cockpit's last-heard-from time moves, or the start command alone does not lead to the request being collected. | integrated | The research card in Chats and the operator CLI's start command, with the host rebooted between the stop and the request. The stop and start commands are Sprint 03's, and the hive's launch job on `inference1` and its first stop-through-reboot proof are Sprint 06's; this sprint closes the criterion. | The router comes back after a reboot either way; Without a stop, the hive returns by itself after a reboot; The card keeps its waiting wording and the same last-heard-from time through the reboot, never an error state, and names no machine | candidate |
| OBL-RSCH01-6/1 | `3c37a9bc8:11-technical-requirements/00-planning-defaults.md`: "It rejects a stale generation." | Readers of delivered research | A delivery made under an outdated claim on a request is refused. | Two hives, or one hive after a lost lease, deliver the same request twice or overwrite a newer result. | A delivery under an older claim generation of a request is accepted. | integrated | The door's requested-delivery intake. | A delivery under the current claim lands | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-RSCH01-1 · GUIDE-RSCH01-1: Route both doors to the same request store. → Have the Chats agent call the same research tool the door serves. → A request from Chats and one from a terminal agent are both stored and answered.
- OBL-RSCH01-2 · GUIDE-RSCH01-2: Answer from the stored request and the last check-in, never by waiting on the hive. → Return the state from the archive's own rows as soon as the request is stored. → With the hive idle, offline, and busy, each request is answered at once with the matching plain state.
- OBL-RSCH01-3 · GUIDE-RSCH01-3: Show the archive's receipt time of the last check-in. → Read the waiting state and the last receipt time from the archive. → With the hive stopped, the card reads waiting for Fulcrum with the time of its last check-in.
- OBL-RSCH01-4 · GUIDE-RSCH01-4: Claim on check-in, run locally, deliver under the request's identity. → Have the check-in response hand over queued requests, and deliver each result under its request identity. → After the hive starts, the waiting request is collected, runs on the real fleet, and its document appears in the Library.
- OBL-RSCH01-5 · GUIDE-RSCH01-5: Keep requests in the archive's durable store only. → Hold pending requests in the database, never in process memory. → A request left before a hive restart and an archive deploy is still waiting and collectable after both.
- OBL-HIVE01-4 · GUIDE-HIVE01-4: Make a stop change what the host starts at boot, not only what runs now. → Have the stop command disable the hive's launch job and the start command re-enable it, leaving the router's launch job alone. → After a stop and a reboot, a request left at the door stays waiting; the start command alone gets it collected.
- OBL-RSCH01-6 · GUIDE-RSCH01-6: Check the claim generation at intake. → Compare the delivery's claim generation with the request's current one before any write. → A delivery under an outdated claim is refused by name, and the request's result is unchanged.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- real-service gate: Anthropic provider — T-RSCH-001 needs a real `deep_research` dispatch from Chats; a recorded reply does not pass
- real-service gate: fleet — T-RSCH-004 needs the collected request to finish on the real fleet
- deployed size limits — the Mastra bundle must fit the 10 MB Worker cap, or the `holocron-mastra` Worker split is taken
- owner ruling before promotion: web-client sprints 15 to 20 plan the chat loop inside the BFF with the AI SDK; this PRD puts the chat agent in the archive Worker. One plan must own `chat` send.
- owner-chosen window: the gate's start reboots `inference1` after `holo hive stop`, while other agent loops use `implementer` there

#### PRD Coverage

- 07-uc-rsch.md
- UC-RSCH-01
- T-RSCH-001
- T-RSCH-002
- T-RSCH-003
- T-RSCH-004
- T-RSCH-005
- T-HIVE-002
- T-HIVE-017 (chat leg)
- T-HIVE-021 (closes here: the request stays queued and the last-heard-from time holds after a stop and a reboot, and `holo hive start` alone collects it; the launch job on `inference1` is Sprint 06's)
- CAP-DELIV-01
- CAP-CTRL-01
- CAP-HOST-01 (consumer: supervision through a reboot)
- 11-technical-requirements/04-api-design.md
- 11-technical-requirements/00-planning-defaults.md (Hive control timing; Inference host: Supervision; Delivery and cancellation)
- 11-technical-requirements/02-system-components.md
- 11-technical-requirements/06-external-dependencies.md
- 11-technical-requirements/07-ui-infrastructure.md
- 11-technical-requirements/08-technical-risks.md (risks 4, 6, 9, 11, 12, 14)
- 11-technical-requirements/10-routing.md (chats)
- J-RESEARCH-START
- J-COCKPIT-CHAT
- J-RESEARCH-DELIVER (collect leg: the request's result names the delivered document; the whole journey runs in Sprint 17)
- remediation-ledger.md (CHG-001, CHG-014)

#### Capability Coverage

- CAP-DELIV-01: requested form: `requestId` plus claim generation; visibility, confirmation and the request's terminal transition commit together; a stale generation is rejected; a later generation after a terminal request reads already delivered.
- CAP-CTRL-01: consumer of the check-in loop from Sprint 13: lease renewal on check-in and the busy state at capacity. The card's last-heard-from time and the door's `hiveLastSeen` both come from the archive's receipt time of the last accepted check-in, the same read that serves `hive.status`, so a reboot whose router answers its role check does not move it.
- CAP-HOST-01: consumer: a stop holds through a reboot of the host and `holo hive start` alone brings the hive back to collect (T-HIVE-021); the hive's and the router's launch jobs on `inference1` are Sprint 06's.

---

### Sprint 15: Mobile Sync Is Retired
<a id="sprint-15-mobile-sync-retired"></a>

**Sequence:** 15
**Timeline:** Phase 15
**Fidelity:** provisional
**Proposed by:** `cloudflare-workers-planner` · `mastra-planner` · `mcp-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With the sync service stopped and recorded on the cutover checklist, replaying `HOLO_KEY_RN` at mcp.holocrnlib.com is refused `KEY_UNKNOWN` naming the mobile key and its deprecation date, while a search, a share and an agent-door save under a terminal-agent key and a Fulcrum delivery under the hive's own `fulcrum` key all succeed with zero-cache and the zero_pub path switched off.
**Entrypoint:** Agent door `mcp.holocrnlib.com/mcp` called with the retired mobile key, with a terminal-agent key, and (for the delivery) with the hive's `fulcrum` key (PRD surface 3), and the operator CLI cutover checklist (surface 4).
**Before:** zero-cache and the sync service run on the device, and `HOLO_KEY_RN` resolves to scope `rn` in `scoped-key.ts` and opens `/api/*` and `/blobs/*`. At the cloud door the same key gets the generic unknown-key refusal, with no name and no date. Nothing records a sync shutdown.
**Demonstrates:** UC-RETR-03
**Shape:** product
**Proves (ACs):** UC-RETR-03: AC-1, AC-2, AC-3

**First integrated demonstration:** Real start: cutover is done (Sprints 08, 09 and 12 landed), and the sync service and zero-cache still run on the device; product action: the operator stops the sync service, sees the stop on the cutover checklist, then replays `HOLO_KEY_RN` at `https://mcp.holocrnlib.com/mcp`; observed: a `KEY_UNKNOWN` refusal naming the mobile key and a date, followed by a search, a share and an agent-door save under a terminal-agent key and a real Fulcrum delivery under the `fulcrum` key all succeeding with zero-cache and the zero_pub path off. Needs: the production door (Worker, D1, R2, Vectorize), the device where sync runs, a real Fulcrum delivery from the host, one terminal-agent key and the `fulcrum` key on the host. Smallest prerequisite group: Sprints 08 and 09 (door live at the production hostname with named keys) and one real delivery from Sprint 12. Proof and repair owned by mcp-implementer for the refusal and node-implementer for the device-side removal, reviewed by security-reviewer.

**Owner questions (answer before the sprint starts):**

- Which date should the refusal of the old mobile key print? The use case calls it the 'deprecation date', the criterion calls it the 'freeze date', and the PRD never gives a value. Suggested default: the day the sync service is stopped. *Why:* The refusal must name a date and the gate checks that date against the cutover checklist. Without a chosen date the refusal cannot be built or checked. *Waits on it:* The named-refusal task and the replay step of the gate

**Sizing (provisional):** ~3 items · ~8–13 pts — Unchanged size; the digest-list constraint and the key correction add no item, because the first item already owns the refusal. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-03/proposals/cloudflare-workers-planner.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-RETR-03-1/1 | `3c37a9bc8:09-uc-retr.md`: "Operator can see the mobile sync service shut down at cutover, without an app update or an in-app retirement message" | The operator | The mobile sync service is really stopped and the cutover checklist records it, without any change shipped to the phone app. | A retired service keeps running and consuming the device unseen, or the check passes only because a special app change was shipped. | The sync service is still running after cutover, or the checklist has no record of the shutdown, or the check passes only because an app update or special in-app message shipped. | integrated | The operator closes down a service nothing depends on any more, and can show it is closed. | Reading, searching and sharing keep working; The checklist's other entries are untouched | candidate |
| OBL-RETR-03-2/1 | `3c37a9bc8:09-uc-retr.md`: "Operator can replay the mobile key and see it refused by name, with the deprecation date in the answer" | Anyone still holding the retired mobile key, and the operator who replays it | The retired mobile key gets a refusal that names it and gives its date. | A person with the old key meets a bare unknown-key refusal and cannot tell the service was retired on purpose. | The refusal does not name the mobile key, shows no date, or the date differs from the one on the cutover checklist, or the refusal reads as a revoked key with a re-issue action. | task | A leftover copy of the old key, replayed after the shutdown, tells its holder exactly what happened. | Other retired or revoked keys keep their own named refusals; The terminal-agent key and the `fulcrum` key keep working; The retired mobile key is never turned into a client row; it is refused by name, not as a revoked client with a re-issue action | candidate |
| OBL-RETR-03-3/1 | `3c37a9bc8:09-uc-retr.md`: "System can serve every archive capability with the mobile sync path switched off, so nothing depends on it" | The operator, readers and agents who use the archive | Reading, search, sharing, the agent door and Fulcrum delivery all work with the sync path switched off. | Switching off a retired service quietly breaks something the owner still uses. | Any one of those capabilities fails or needs the sync path once it is off. | integrated | The operator proves the shutdown cost nothing he still uses. | A real Fulcrum delivery under the hive; Shared links keep opening | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-RETR-03-1 · GUIDE-1: Stopping the service and recording the stop are one act; neither counts alone. → Check that the stop and the checklist entry come from the same step. → After cutover the service is not running and the checklist shows when it was stopped.
- OBL-RETR-03-2 · GUIDE-1: The refusal should be specific to the retired key, not the generic unknown-key answer. → Check how the door tells a retired key from a key that never existed. → Replaying the retired key names it and a date; an invented key still gets the generic refusal.
- OBL-RETR-03-3 · GUIDE-1: Find any remaining reference to the sync path in the archive's own routes and remove the dependency, not the check. → Trace which capability reached for the sync path and why. → All the named capabilities succeed with the sync path off, including a real delivery.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Real-service gates: the independence run needs a real Fulcrum delivery under the `fulcrum` key, so the fleet and R2/D1 gates from Sprint 12 stay open until they pass.
- Design constraint: the retired mobile key is recognised by its digest in a retired-key list outside `client_keys` and never becomes a client row, so it answers `KEY_UNKNOWN` naming the deprecation date and not `KEY_REVOKED`. The list holds digests only.
- Owner decision still open: the date the refusal prints (see owner_questions).

#### PRD Coverage

- 09-uc-retr.md
- 04-api-design.md (key lifecycle, breaking changes)
- 02-system-components.md (Dies with mobile deprecation)
- 00-planning-defaults.md (Mobile is deprecated)
- CAP-KEY-01
- UC-RETR-03
- T-RETR-007
- T-RETR-008
- T-RETR-009
- J-DECOMMISSION
- UC-HIVE-02 AC-1 (the delivery leg runs under the `fulcrum` key)

#### Capability Coverage

- CAP-KEY-01: Failure mode: a retired key answers KEY_UNKNOWN naming the mobile deprecation date, by digest and with no client row; the device half removes the `rn` scope and the sync path.

---

### Sprint 16: Dead workloads retired, not ported
<a id="sprint-16-dead-workloads-retired-not-ported"></a>

**Sequence:** 16
**Timeline:** Phase 16
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `mcp-planner` · `frontend-designer`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With the hive on `HOLO_HIVE_HOST`, whose `holo hive status --json` lists seven mission templates and 16 registered jobs when this sprint begins, the same command on the operator's machine lists `evidence-research` as the only mission template and none of the nine retired workloads or the jobs `voice-session-timeout`, `toolcall-timeout` and `audio-transcript-job-processor` among its registered jobs, beside a non-zero 24-hour run count for `research-embedding-backfill`.
**Entrypoint:** operator CLI `holo hive status --json`, run on the operator's machine and acting on the host named by `HOLO_HIVE_HOST` (PRD product surface 4). The device's job rate is a test step, read through the migration runner's scheduler check.
**Before:** Observed 2026-11-02 at HEAD 8a9c25e23: `./bin/holo hive status --json` prints `unknown command: hive` and exits 2. `queue/jobs-registry.ts` names all 16 jobs and `mission/templates/ensure-system.ts` registers seven mission templates, including assimilate, business-report, shop, subscriptions, toolbelt and whatsnew. On the device, five minutes of `job_runs` held `voice-session-timeout` 703, `toolcall-timeout` 702 and `audio-transcript-job-processor` 696, about 8,400 an hour each. At this sprint's position the intent is: the hive on its host fires none of them because of Sprint 03's allowlist, yet `holo hive status --json` lists seven mission templates and 16 registered jobs, because the code still carries them. Re-observed 2026-11-11: the only hive then running already printed `"missionTemplates": ["evidence-research"]` and two registered jobs (`hive.deliver`, `hive.research-run`) from `holo hive status --json`, so the hive half of this intent may already hold; re-observe at promotion and re-anchor the red half if it does.
**Demonstrates:** UC-RETR-01
**Shape:** product
**Proves (ACs):** UC-RETR-01: AC-1, AC-2, AC-3

**First integrated demonstration:** Real start: the hive on `inference1` reporting seven mission templates and 16 registered jobs -> product action: land the deletions, restart the hive, and run `holo hive status --json` on the operator's Mac -> observed: `evidence-research` is the only template, none of the nine workloads or the three busiest device jobs is registered, and `research-embedding-backfill` shows a non-zero 24-hour count. Needs the hive on its host, SSH from the operator's Mac, and the migration runner's scheduler check for the device's job rate. Smallest prerequisite group: the registry and template deletions plus the 24-hour counter. Proof and repair: mastra-implementer. Revalidated at promotion. Proposed by: mastra-planner

**Owner questions (answer before the sprint starts):**

- When may `inference1` be rebooted twice for the decommission journey, once after `holo hive stop` and once with the hive running? *Why:* J-DECOMMISSION now proves that a stop holds through a reboot and that, without a stop, the router and hive return by themselves; its whole run lands in this sprint. Sprint 06 first proves both reboots; this run needs them again unless the hive's and the router's launch jobs and the stop and start code are unchanged since that proof, so it can be reused (decided at promotion). Other agent loops lose `implementer` on `inference1` while it restarts. *Waits on it:* the J-DECOMMISSION run

- **Moved 2026-11-11 to Sprint 06:** HIVE-008 AC-2 and AC-3 (a stop holds through a reboot of the host; a reboot brings a running hive back by itself with its waiting delivery) and HIVE-003 (retire the leftover Holocron stack on `inference1`), which this sprint had inherited from Sprint 03's 2026-11-04 re-plan. Sprint 06 first proves both reboots on `inference1`; this sprint's J-DECOMMISSION run replays them.

**Sizing (provisional):** ~6 items · ~12–21 pts — Was 10-18, mostly deletion plus one read-only counter; the whole-journey run adds two reboots and a replay of Sprint 15's mobile refusal, about 2-3. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-03/proposals/mastra-planner.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-RETR01-1/1 | `3c37a9bc8:09-uc-retr.md`: "Operator can see subscriptions, feeds, what's-new, morning digest, shop, toolbelt, assimilation, business-report, and audio transcripts stop running in both products" | The operator, whose machines and logs should carry only live work | None of the nine dead workloads runs in either the archive or Fulcrum. | Dead workloads keep burning machine time and filling run logs, hiding real failures. | Any of the nine workloads runs in either product after retirement. | integrated | The hive's registered jobs on its host and the device's job runs, read through the operator CLI. | The research embedding backfill and the evidence-research template keep running | candidate |
| OBL-RETR01-2/1 | `3c37a9bc8:09-uc-retr.md`: "System can run no retired workload as part of Fulcrum" | The owner, who decided these workloads are dead | Fulcrum's code and registry hold none of the nine workloads. | A retired workload is one configuration change away from running again inside Fulcrum. | A reference to any of the nine workloads remains in Fulcrum where it could execute. | task | Fulcrum's registry as registered at boot, read on the operator CLI. | The surviving mission template registers and runs; The door's retired tool names stay listed and keep answering that they are retired | candidate |
| OBL-RETR01-3/1 | `3c37a9bc8:09-uc-retr.md`: "Operator can see the retired workloads' scheduled jobs and mission templates removed, with the misbehaving janitor jobs stopped" | The operator, and the device that carries the job storm | The retired workloads' scheduled jobs and templates are gone, and the runaway janitor jobs stop. | The job storm keeps loading the device and drowning the job log. | A retired job is still scheduled, a retired template still registers, or the janitor rate stays above its normal baseline. | integrated | The hive's registered lists on the operator CLI, and the device's job rate read through the migration runner's scheduler check. | Surviving scheduled jobs keep their schedules | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-RETR01-1 · GUIDE-RETR01-1: Delete the workloads; do not just disable them. → Remove the nine workloads' definitions and handlers so nothing can schedule them. → Over a full day after retirement, none of the nine runs anywhere.
- OBL-RETR01-2 · GUIDE-RETR01-2: Make reachability a build failure. → Add a check that fails the build when any of the nine can still be reached. → The build fails if a retired workload is reintroduced, and the hive registers only the surviving template.
- OBL-RETR01-3 · GUIDE-RETR01-3: Remove the schedules together with the workloads. → Delete the retired schedules and templates, and stop the jobs behind the storm. → No retired job or template is registered, and the device's janitor rate is back to its baseline.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- scheduler identification must already be closed (it is an item of Sprint 04)
- Sprint 15 landed before this gate runs: J-DECOMMISSION's mobile legs (sync service off, mobile key refused by name with its deprecation date) are Sprint 15's
- owner-chosen window: J-DECOMMISSION's supervision legs reboot `inference1` twice (once after `holo hive stop`, once with the hive running), while other agent loops use `implementer` there

#### PRD Coverage

- 09-uc-retr.md
- UC-RETR-01
- T-RETR-001
- T-RETR-002
- T-RETR-003
- 11-technical-requirements/00-planning-defaults.md (Local first-contact commands; Inference host: Supervision)
- 11-technical-requirements/02-system-components.md (the cut line)
- 11-technical-requirements/03-data-schema.md (retired tables)
- 11-technical-requirements/08-technical-risks.md (risk 15)
- J-DECOMMISSION (whole journey: the start, stop and both reboot legs, built in Sprint 03 and first proven on `inference1` in Sprint 06, Sprint 15's mobile legs, and this sprint's nine workloads and janitor storm)

#### Capability Coverage

- None: this sprint owns no capability-chain segment. Its journey run reads CAP-HOST-01's supervision as built and first proven on `inference1` in Sprint 06.

---

### Sprint 17: Check a run's progress and cancel it
<a id="sprint-17-check-a-runs-progress-and-cancel-it"></a>

**Sequence:** 17
**Timeline:** Phase 17
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `mcp-planner` · `cloudflare-workers-planner` · `nextjs-planner` · `trpc-planner` · `shadcn-ai-elements-planner` · `frontend-designer`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With two research requests left from `/chats` — one still queued, one being run by a hive at capacity — pressing Cancel on each card turns the queued card to `cancelled` at once and holds the running card at `cancel requested` until the hive acknowledges stopping, after which it reads `cancelled` and `holo hive status --json` shows no active claim.
**Entrypoint:** web cockpit `/chats` research cards (PRD product surface 2); the same requests are read through `deep_research_result` at the agent door (surface 3) and the hive's own view through `holo hive status --json` (surface 4)
**Before:** The card's Cancel calls `cancelResearchRun`, an empty Server Action (`packages/web/app/(app)/chats/actions.ts`); there is no `research.cancel` procedure; `ResearchCardStatus` has no `cancel_requested` and no failed-with-reason state. On the device `deep_research_control` cancels an in-process session (`cancelDeepResearch` in `research/kickoff.ts`) with no hive acknowledgement step and no `already delivered` answer. `packages/platform/src/fulcrum/model-client.ts` raises `FULCRUM_MODEL_GROUP_MISSING` with text starting `router at <address> declares no model group`, so passing it through as the hive's reason would print a router address on the card.
**Demonstrates:** UC-RSCH-02
**Shape:** product
**Proves (ACs):** UC-RSCH-02: AC-1, AC-2, AC-3, AC-4

**First integrated demonstration:** Real start: two requests left from `/chats`, one queued and one being run by the hive at full capacity on the real fleet -> product action: press Cancel on each card -> observed: the queued card reads `cancelled` at once; the running card holds `cancel requested` until the hive acknowledges, then reads `cancelled`, and `holo hive status --json` shows no active claim. Needs the real fleet at capacity, the deployed archive and cockpit, Sprint 13's check-in, and Sprint 14's claim loop. Smallest prerequisite group: the cancel rows, the check-in returning pending controls, and the hive's stop-and-acknowledge. Proof and repair: mastra-implementer for the hive side; cloudflare-workers-implementer and trpc-implementer for the rows and the procedure. Revalidated at promotion. Proposed by: mastra-planner

**Owner questions (answer before the sprint starts):**

- When may the hive run at full capacity on both minis, for the at-capacity cancel drill and the whole delivery journey? *Why:* Both proofs need real fleet runs at capacity; other agent loops get less of the fleet while they run. *Waits on it:* the at-capacity cancel drill and the J-RESEARCH-DELIVER run

**Sizing (provisional):** ~5 items · ~40–64 pts — Was 36-58 over about seventeen items. The whole-journey run adds about 3-5; widening the allowed added fields adds about 1. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-03/proposals/mastra-planner.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-RSCH02-1/1 | `3c37a9bc8:07-uc-rsch.md`: "Operator can check a research run's progress through the same door the request was left at" | The operator, following research he asked for | Progress is read through the door that took the request. | The operator must go to another surface or machine to see how research is going. | Progress for a running request is missing at its door, or needs a different door or a machine name. | integrated | The research card in Chats and the door's result tool. | Queued requests still read as waiting with the last-heard-from time | candidate |
| OBL-RSCH02-2/1 | `3c37a9bc8:07-uc-rsch.md`: "Operator can cancel a queued or running request through that door, including while the hive is at capacity; a queued cancel is terminal immediately and a running cancel stays cancel_requested until the hive acknowledges stopping" | The operator, stopping research he no longer wants | Cancel works at the same door: a queued request ends at once, and a running one waits for the hive to confirm it stopped, even at capacity. | A cancel is ignored when the hive is busy, or a running request reads cancelled while the hive keeps working and later delivers. | A queued cancel does not end at once, a running request reads cancelled before the hive acknowledges, or a cancel at capacity never reaches the hive. | integrated | The Cancel control on the research card in Chats, and the hive's acknowledgement. | Other running requests continue | candidate |
| OBL-RSCH02-3/1 | `3c37a9bc8:07-uc-rsch.md`: "Operator can read "already delivered" naming the archived document when cancelling a run that has already landed" | The operator, cancelling research that may already be done | Cancelling a delivered request says it was already delivered and names the document. | The operator thinks he cancelled research that is in fact in his archive, or the cancel deletes delivered work. | A cancel after delivery reads cancelled, fails without naming the document, or removes the delivered document. | integrated | The Cancel control on a delivered request's card. | The delivered document stays in the Library | candidate |
| OBL-RSCH02-4/1 | `3c37a9bc8:07-uc-rsch.md`: "Operator can read the hive's stated reason when a research run fails" | The operator, deciding what to do about a failed run | A failed run shows the hive's plain reason. | The operator sees a bare failure and cannot tell a missing model role from a crash. | A failed run shows a bare code, no reason, or a router address or machine name in the reason. | integrated | The failed research card in Chats and the door's result. | Failure wording names the role, never a router address | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-RSCH02-1 · GUIDE-RSCH02-1: Serve hive-reported progress from the archive. → Store the progress the hive reports on check-in and return it from the request's result. → A running request shows the hive's plain-word progress at the door it came from.
- OBL-RSCH02-2 · GUIDE-RSCH02-2: Make the hive's acknowledgement the only path to cancelled for running work. → Latch running cancels and return them on every check-in, including at capacity. → At capacity, a running cancel holds until the hive acknowledges, then reads cancelled with no active claim.
- OBL-RSCH02-3 · GUIDE-RSCH02-3: Check the request's terminal state before cancelling. → Answer a cancel on a delivered request with its delivered document, and change nothing. → A cancel after delivery reads already delivered, names the document, and the document remains.
- OBL-RSCH02-4 · GUIDE-RSCH02-4: Map hive failure codes to plain reasons. → Translate each hive failure into a plain sentence naming the role, never a machine, port, or address. → A run that failed for a missing role shows a plain reason naming the role and no address.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- real-service gate: fleet. The proof is a real standalone Fulcrum at full capacity, then the same cancel with the test archive endpoint down.
- J-RESEARCH-DELIVER's whole run needs real figures from a run (Sprint 12) and the requested-delivery form (Sprint 14) landed

#### PRD Coverage

- 07-uc-rsch.md
- UC-RSCH-02
- T-RSCH-006
- T-RSCH-007
- T-RSCH-008
- T-RSCH-009
- CAP-CTRL-01
- CAP-DELIV-01
- CAP-HOST-01
- 11-technical-requirements/04-api-design.md
- 11-technical-requirements/00-planning-defaults.md (Hive control timing; Delivery and cancellation; Inference host)
- 11-technical-requirements/07-ui-infrastructure.md (ResearchCard)
- 11-technical-requirements/08-technical-risks.md (risks 24 and 28, failure wording only)
- J-RESEARCH-START
- J-RESEARCH-DELIVER (whole journey: Sprint 14's collected request, Sprint 12's whole delivery and lost-confirmation retry, and this sprint's cancel answered 'already delivered')
- remediation-ledger.md (CHG-002)

#### Capability Coverage

- CAP-CTRL-01: the whole chain and its proof: queued cancel terminal in one write; running cancel latched as `cancel_requested`; the check-in at capacity returns the pending cancel; the stopped acknowledgement is the only write to `cancelled`; pending cancellation is reported honestly while the archive is unreachable.
- CAP-DELIV-01: failure mode: a cancel racing a delivery yields exactly one terminal outcome.
- CAP-HOST-01: failure modes as a person reads them on the card and at the door: a role missing from the pool, a stopped router, and a model server refusing for memory.

---

### Sprint 18: The old system is switched off on purpose
<a id="sprint-18-the-old-system-is-switched-off-on-purpose"></a>

**Sequence:** 18
**Timeline:** Phase 18
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `cloudflare-workers-planner` · `nextjs-planner` · `trpc-planner` · `frontend-designer`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** After the keep-until date printed at the finish line has passed, the operator runs the migration runner's finish command and finds `https://origin-docs.holocrnlib.com` answering nothing while a share link sent before the split still returns `200` with its document's own heading at the same `https://docs.holocrnlib.com/d/<token>` address, the runner's finish record naming the old services and scheduled jobs as stopped on purpose and the device's database as switched off whole, and stating the path and size of its data files, which are still on disk.
**Entrypoint:** operator CLI: the migration runner's status and finish commands (proposed `holo migrate status`, `holo migrate finish`; PRD product surface 4), with the public reader `/d/<token>` on `docs.holocrnlib.com` as the still-serving observable (surface 1)
**Before:** Observed 2026-11-02 at HEAD 8a9c25e23: `./bin/holo migrate finish` prints `unknown command: migrate` and exits 2, and nothing states a keep-until date or the path and size of the device's database files. `https://origin-docs.holocrnlib.com` is production's only origin: `packages/web/wrangler.jsonc` binds `ORIGIN_BASE_URL` to it. `packages/docs-reader` keeps its route claim on `docs.holocrnlib.com`. The device runs 14 containers, including the origin, scheduler, edge, zero-cache, the Langfuse stack, the router and the production Postgres, whose `holocron` database is 112 GB, and nothing records any of them as stopped on purpose.
**Demonstrates:** UC-MIGR-04
**Shape:** product
**Proves (ACs):** UC-MIGR-04: AC-3, AC-4

**First integrated demonstration:** Real start: the finish line passed with its keep-until date, the survivor proof green, and a backup of the hive's database restored -> product action: run the migration runner's finish command -> observed: the finish record names the device's services and jobs as stopped on purpose and its database as switched off whole, and states the path and size of its data files, still on disk; `origin-docs` answers nothing; a pre-split share link still opens with its heading. Needs the device through its release-tree deploy path, the public reader on Cloudflare, and the hive's host. Smallest prerequisite group: the watermark check, the restored backup, and the finish command. Proof and repair: mastra-implementer for the runner and the sweep; devops-engineer for the device shutdown. Revalidated at promotion. Proposed by: mastra-planner

**Owner questions (answer before the sprint starts):**

- On the finish day, will you approve stopping the device's services, including its production Postgres? *Why:* The finish command ends the way back: it stops the old services and records the stop, leaving the database files on disk. Only you can accept that the rollback window is over. *Waits on it:* the finish command and the gate
- Does anything outside this initiative still use the device's Langfuse stack or its model router? *Why:* The finish command stops both. The PRD retires the device's router but does not name Langfuse, and stopping it could break observability that other work relies on. *Waits on it:* the device-shutdown item

**Sizing (provisional):** ~10 items · ~19–31 pts — Was 18-29. Recording the files' path and size adds about 1; retiring the BFF device router in the same deploy adds about 1-2. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-03/proposals/mastra-planner.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-MIGR04-3/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can see a dated finish line — "migration complete", with how long the old copy is kept — when the move ends" | The operator, planning when the old system can go | The move ends with a completion statement and the date until which the old copy is kept. | Nobody knows when the old system may be switched off, so it runs forever or is switched off too early. | The finish line has no completion statement or no keep-until date. | integrated | The migration runner's status on the operator CLI. | The way back stays possible until the keep-until date | candidate |
| OBL-MIGR04-4/1 | `3c37a9bc8:08-uc-migr.md`: "Operator can see the old system's services switched off on purpose after the finish line, with the device's database files still on disk and their path and size stated in the finish record" | The owner, who keeps the last copy of the old data until he decides otherwise | After the finish line the old services stop and the stop is recorded as deliberate; the device's database files stay on disk, and the finish record says where they are and how large they are. | Either old services linger and keep doing work, or the tooling deletes the only copy of the old data before the owner chooses to. | An old service or scheduled job still runs, the shutdown is not recorded as deliberate, the database files are deleted by the tooling, or the finish record lacks their path or size. | integrated | The migration runner's finish command, with the public reader still serving. | A share link sent before the split keeps opening at the same address after the old origin goes silent; The hive keeps answering on its host | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-MIGR04-3 · GUIDE-MIGR04-3: Make the finish line one dated record. → Write the completion statement and its keep-until date together when the move ends. → At the end of the move, the runner states migration complete with an explicit keep-until date.
- OBL-MIGR04-4 · GUIDE-MIGR04-4: Stop services; never delete data. → Stop and record every old service and job, and measure and record the database files without touching them. → A sweep finds nothing old running, the files are still on disk, and the finish record states their path and size.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- real-service gate: the restored-snapshot rollback rehearsal must be green before the switch (hoisted to Sprint 08)
- the Fulcrum survivor proof from Sprint 06, on `inference1`'s fresh database, must be green before the device's database is switched off
- a backup of the hive's database must exist and have restored before the device's database is switched off, because the host then holds the only live copy of the research trail (risk 27; no earlier sprint builds it, so this sprint does, on `inference1`)
- the device's survivor tables must hold no row newer than the watermark Sprint 06 recorded on `inference1`, or those rows must be copied first
- calendar: the keep-until date, 30 days after the finish line

#### PRD Coverage

- 08-uc-migr.md
- UC-MIGR-04
- T-MIGR-014 (proven in Sprint 08 before the flip; its green rehearsal is a prerequisite here)
- T-MIGR-015 (proven in Sprint 08; a prerequisite here)
- T-MIGR-016
- T-MIGR-017
- FLOW-MIGR04-old-system-off
- FLOW-MIGR04-dated-finish-line
- CAP-CUT-01
- CAP-MIGR-01
- 11-technical-requirements/00-planning-defaults.md (Lossless rollback; Fulcrum survivor: the device's data files stay on disk unless the owner deletes them, and the finish record states their path and size)
- 11-technical-requirements/02-system-components.md (dies as leftovers: services and code, never the device's data files; device router retired)
- 11-technical-requirements/03-data-schema.md
- 11-technical-requirements/04-api-design.md (Web BFF surface: retires)
- 11-technical-requirements/05-architecture-diagram.md (retired; not in path)
- 11-technical-requirements/06-external-dependencies.md (retired with this PRD)
- 11-technical-requirements/08-technical-risks.md (risk 27: host database backup)
- J-MIGRATION-WATCH (whole journey; Sprint 04 runs its inventory, count and parity legs)
- remediation-ledger.md (CHG-005)

#### Capability Coverage

- CAP-CUT-01: end of the 30-day rollback window: the fallback is retired only after the window, and the device's database is switched off whole, not shrunk, its data files left on disk with their path and size in the finish record, only after the survivor proof and a restored host backup. The journal, pause, reconcile and authority-change hops are hoisted to Sprint 08.
- CAP-MIGR-01: the finish line: the one-shot runner and the migration ETL are deleted after the move ends.

---

### Sprint 19: Fulcrum moves to another machine by changing one setting
<a id="sprint-19-fulcrum-moves-to-another-machine-by-changing-one-setting"></a>

**Sequence:** 19
**Timeline:** Phase 19
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `mcp-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** A delivery with 2 figures left waiting on `inference1` while the archive is unreachable, after `holo hive stop`, a copy of the hive's database and secrets to `inference2`, a change to `HOLO_HIVE_HOST` alone and `holo hive start`, appears at `/library?writer=fulcrum` as exactly 1 row with both figures once the archive is reachable again, with `holo hive deliveries --json` reading `"host": "inference2"` and `"waiting": 0` and naming that delivery's original id, and no Holocron file changed.
**Entrypoint:** operator CLI `holo` on the operator's machine: `holo hive stop`, `holo hive start`, `holo hive status --json`, `holo hive deliveries --json`, with the `HOLO_HIVE_HOST` setting (PRD product surface 4), and the web cockpit `/library?writer=fulcrum` (surface 2). The procedure is the Move the host rule in Planning defaults; there is no `holo hive move`. The sprint ends by moving back the same way, so the initiative still finishes on `inference1`.
**Before:** Observed 2026-11-02 at HEAD 8a9c25e23: `./bin/holo hive deliveries --json` prints `unknown command: hive`. `inference2` has no Postgres, no pgvector and no Bun, and auto-login is not set, so launch jobs would not start there after a reboot. In the code, `inference/telemetry.ts` accepts only `inference1` and `inference2` as fleet backends and `deploy/fleet/fulcrum-roles.json` must list exactly those two, so a third machine would need a code change. At this sprint's position the intent is: the hive has only ever run and delivered from `inference1`, and `HOLO_HIVE_HOST=inference2 holo hive status --json` reads `stopped`.
**Demonstrates:** UC-HIVE-01
**Shape:** product
**Proves (ACs):** UC-HIVE-01: AC-5, AC-6

**First integrated demonstration:** Real start: one delivery with 2 figures waiting on `inference1` behind a loopback-proxy outage, and `inference2` prepared once -> product action: `holo hive stop`, copy the hive's database and secrets, change `HOLO_HIVE_HOST` to `inference2`, `holo hive start`, then end the outage -> observed: `/library?writer=fulcrum` shows exactly one row with both figures, `holo hive deliveries --json` reads `"host": "inference2"`, zero waiting and the original delivery id, and no Holocron file changed. Needs both minis, the real fleet, the deployed door, and Sprint 12's delivery client. Smallest prerequisite group: `inference2` preparation and the move steps. Proof and repair: mastra-implementer, with devops-engineer for the machine preparation. Revalidated at promotion. Proposed by: mastra-planner

**Owner questions (answer before the sprint starts):**

- May `inference2` be prepared as a hive host: a native Postgres 18 cluster with pgvector (no container runtime), Bun, the router's and the hive's launch jobs, and an automatic login at boot? *Why:* Automatic login lowers that Mac's physical security, and the launch jobs need it to start after a reboot. The move rule names this preparation, but only you can accept it on that machine. *Waits on it:* the machine-preparation item
- When may the hive be stopped, moved to `inference2`, and moved back to `inference1`? *Why:* The hive is down during each move, and the add-machine proof restarts a router on a spare port; other agent loops on the minis feel both. *Waits on it:* the move drill, the add-machine proof, and the move back

- **Inherited from Sprint 03 (2026-11-04 re-plan), now resolved:** FLEET-001 (the host router's start-at-boot job and crash restart) and the slice of ROLE-003 that makes the pool serve the hive's three roles moved to Sprint 06 on 2026-11-11. ROLE-001 (every fleet role measured live beside `implementer`), the rest of ROLE-003 (moving every other role off the laptop) and ROLE-004 (reviewer and verifier weights on a mini) were dropped from this PRD by the owner on 2026-11-11: the hive calls only `divergent`, `convergent` and `embed`, and the laptop's own router keeps serving its coding tools (out of scope). Nothing is inherited here any more.

**Sizing (provisional):** ~5 items · ~13–21 pts — Five small items; the band never counted the inherited items, so it stays: FLEET-001 and the hive's three-role slice of ROLE-003 moved to Sprint 06, and ROLE-001, the rest of ROLE-003 and ROLE-004 were dropped by the owner on 2026-11-11. Sprint 03 already made the code role-only, so the weight is preparing one machine and two proofs on real machines, including the landing proof that would otherwise sit in Sprint 12. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/proposals/fusion.mastra-planner.json`.

#### Holdout Promise Map

| Obligation/version | Approved source and exact quote | Beneficiary | Promise | Failure cost | Public falsifier | Boundary | Purpose/encounter | Preserve | Coverage |
|---|---|---|---|---|---|---|---|---|---|
| OBL-HIVE01-6/1 | `3c37a9bc8:06-uc-hive.md`: "Operator can move Fulcrum to another fleet machine by changing configuration alone, with waiting deliveries and the research trail intact" | The owner, who may need to move the hive off a failing or busy machine | After the database and secrets are copied, changing the host setting moves the hive with its waiting deliveries and research trail, with no code change. | A move loses or duplicates waiting research, needs code edits, or leaves two hives running. | After a move, a waiting delivery is missing or lands twice, a Holocron file changed beyond the host setting, or both hosts run a hive. | integrated | The operator CLI acting on the new host, and the Library row the moved delivery produces. | The writer stays Fulcrum; The old host's data stays unchanged if a move is interrupted | candidate |
| OBL-HIVE01-7/1 | `3c37a9bc8:06-uc-hive.md`: "Operator can add a machine to the fleet by changing configuration alone, with no Fulcrum code or configuration change" | The owner, growing his fleet | A machine added to the fleet document serves the hive's roles with no Fulcrum change. | Every new machine needs a Fulcrum code change, so the fleet cannot grow without a release. | Adding a machine needs a Fulcrum code or configuration edit, or the added machine answers no model. | integrated | The fleet document and the host's router, read through the router's model list and a real role call. | The hive keeps serving its roles from the machines already in the pool | candidate |

**Guidance alternatives** (public card field; outcome guidance only, no method):

- OBL-HIVE01-6 · GUIDE-HIVE01-6: Keep machine identity in the host setting only. → Remove any machine name from hive code and configuration other than the host setting. → A delivery that waited on the old host lands once from the new one, under its original identity, with only the host setting changed.
- OBL-HIVE01-7 · GUIDE-HIVE01-7: Name roles in Fulcrum, and machines only in the fleet document. → Remove any fixed list of machines from Fulcrum's code. → A machine added to the fleet document serves a real role call with no Holocron file changed.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- real-service gate: fleet. T-HIVE-019 and T-HIVE-020 run on the real minis, and a skipped fleet leaves them pending.
- `inference2` must be prepared once with a native Postgres 18 cluster with pgvector (no container runtime), Bun, the router's and the hive's launch jobs from Sprint 06, and a boot-time login. The move rule names no preparation step, so this plan counts it as machine preparation, not Holocron configuration.
- the new host also needs the `fulcrum` key and the door address. Default: copy them with the database as secrets and never issue a second key, so `writer` stays `fulcrum`.
- scope: the owner placed actually moving hosts and adding machines outside this initiative, so these are proofs. The hive returns to `inference1`, and the add-machine proof uses a scratch fleet document and a spare router port so other agent loops keep their pool.
- the outage comes from a loopback proxy on each host, the kind Sprint 12 already uses, so the door address setting never changes; restoring a dead address on `inference2` would be a second configuration change and T-HIVE-019 would fail on its own drill (mcp-planner).

#### PRD Coverage

- 06-uc-hive.md
- UC-HIVE-01
- T-HIVE-019
- T-HIVE-020
- CAP-HOST-01
- CAP-DELIV-01 (same-id delivery after a move)
- FLOW-HIVE01-move-host
- FLOW-HIVE01-add-fleet-machine
- 01-scope.md (Out of scope: actually adding machines or moving the host)
- 11-technical-requirements/00-planning-defaults.md (Inference host: Add a machine, Move the host)
- 11-technical-requirements/01-architecture-posture.md (stance 11)
- 11-technical-requirements/08-technical-risks.md (risk 27: the proven move)

#### Capability Coverage

- CAP-HOST-01: the configuration half: the operator changes `HOLO_HIVE_HOST` or the fleet document, the survivor database moves whole, only one hive runs at a time, and an interrupted move leaves the old host's data unchanged. Proof is T-HIVE-019 and T-HIVE-020 on the real minis.
- CAP-DELIV-01: a delivery that waited on one host lands once from the next under the same deliveryId, with its payload digest unchanged.

---

## Landing record

**Sprint 01 — ✅ Completed 2026-11-03.** All 29 tasks landed and completed. The human testing gate ran
all 36 steps against the deployed doors and every step produced its promised result; the owner
ratified that evidence. The cleanup sub-gate passed (20 units: 1 merged, 19 blocked with recorded
reasons; 29 landings covered). The red-hat review's single blocking finding was fixed before the
gate.

Live at close: preview `holocron-archive-preview` version `f60ab3fc-754b-42af-a367-cdf0bc7e3100`
serves the seven tools and writes; production `holocron-archive` version
`39f674f2-b523-4ade-8be3-00f7043ac442` serves them read-only and refuses every write with
`ARCHIVE_READ_ONLY` while holding 0 documents; both D1 databases carry migrations `0001` and `0002`.

Closeout detail, the four defects the gate found, the two gate-step input corrections, and the
accepted limitations are recorded in
[`tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/SPRINT.md`](tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/SPRINT.md#closeout--2026-11-03).

> **Why the PR cell carries no URL.** This initiative's lifecycle rule asks a ✅ Completed row to
> carry a merged PR URL. Sprint 01 landed on `main` directly, with no PR gate, so the row names the
> last sprint-01 merge instead. Do not read the missing URL as missing review: every task passed an
> independent reviewer handoff before the orchestrator merged it, and the record of those reviews
> sits in `.kb-run-sprint/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/`.
