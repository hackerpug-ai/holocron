---
roadmap: 1
project: Holocron Archive / Fulcrum Split
generated: 2026-10-13T09:38:11Z
prd: .spec/prds/archive-fulcrum-split/README.md
sprint_count: 18
replanned: 2026-11-02
commit_horizon: 1
pr_sequencing: true
---

# Sprint Roadmap: Holocron Archive / Fulcrum Split

## Overview

**Sprints:** 18  (2 committed · 16 provisional)
**Total Tasks:** 38  (committed sprints only; provisional sprints carry a size band)
**Provisional band:** ~557–879 pts across sprints 03–18
**Current Sprint:** Sprint 02 (next to start); Sprint 01 is ✅ Completed — see the landing record at the foot of this file.
**PRD version:** 2.0.1 · **Timeline:** the PRD sets no calendar, so each sprint's phase is its sequence position.

**Planning specialists (all 7 DELIVERED):** `mastra-planner` · `cloudflare-workers-planner` · `mcp-planner` · `nextjs-planner` · `trpc-planner` · `shadcn-ai-elements-planner` · `frontend-designer`. Their proposals, the fusion replies and the delivery ledger are staged verbatim in `.tmp/kb-sprint-plan/archive-fulcrum-split/`. The 2026-11-02 replan for PRD v2.0.0 consulted the same seven (all DELIVERED); its proposals, fusion answer and delivery ledger are in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/`.

**Not consulted:** `aisdk-planner` (PRD names no AI SDK work; the cockpit chat agent becomes a Mastra agent inside the archive Worker (mastra-planner lens)); `betterauth-planner` (PRD states sign-in and the auth D1 are untouched); `react-native-ui-planner` (mobile is deprecated; PRD puts all app work out of scope).

**How the sequence was set.** Sprints follow the dependency edges the cluster leads stated. Sprint 01 is the leads' vote: Sprint 01 (4), Sprint 03 (1). Sprint 08 follows Sprint 07 directly because both of their leads asked for that. Other ties go to the sprint that unblocks the most later sprints. Sprint 18, added 2026-11-02, took the next free number so that committed task files citing later sprints stay correct. It runs after Sprint 11, and may land before or after Sprint 17.

> **PR sequencing enabled.** Lifecycle: 🔵 Planned → 🟠 In flight → 🟣 In review → ✅ Completed → 🔴 Blocked. PR cell required for Completed status. See [`~/Projects/brain/docs/PR-SEQUENCING.md`](~/Projects/brain/docs/PR-SEQUENCING.md) for the full convention.

## Open prerequisites from the PRD

The PRD lists five items as open before implementation or cutover: blob discovery, scheduler identification, deployed size limits, the real-service gates (R2, D1, fleet, provider, iMessage, restored-snapshot rollback), and inference host readiness. No sprint assumes one closed. Each sprint's **Open Prerequisites** section below quotes what its lead says must be closed first, or is closed there.

## Carried from fusion

Points the cluster leads raised and did not settle. Each is quoted from its lead's fusion reply.

In the Proposal and Reason columns, a lower-case name such as `sprint-01`, `my sprint-02` or `sprint-06-the-way-back` is that specialist's own first-round proposal, staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/proposals/`. It is not a sprint in this roadmap. Roadmap sprints are always written `Sprint NN`.

| Sprint | Raised by | Proposal | Reason |
|---|---|---|---|
| Sprint 04 | `cloudflare-workers-planner` | folding my sprint-02 and sprint-03 into UC-MIGR-01 | inventory, copy with counts and the not-done hold, FTS5, remote vectors, Vectorize, hybrid search and the parity gate together exceed one honest sprint (my bands were 13-21, 34-55 and 21-34). I fold them in as items, but the lead should narrow the verdict to keep the gate to one outcome, for example by hoisting the inventory report and the copy-with-counts items to land first as supporting work, or by moving the D1/R2 copy into the preview-stack work that Sprint 01 already needs. |
| Sprint 14 | `cloudflare-workers-planner` | mcp-planner suggests fusing it with the decommission sprint | UC-RETR-03 AC-1 says the sync service shuts down at cutover, which is a different moment from the 30-day finish line in Sprint 17. I keep Sprint 14 as its own small sprint; if the roadmap wants fewer sprints it can ride Sprint 17 only if Sprint 17's gate drops the 30-day wait from its sentence. |
| Sprint 06 | `cloudflare-workers-planner` | my staged sprint-01 outage-alert as a stand-alone first sprint | it demonstrates no UC on its own, so it is folded into Sprint 06 as designed. The cost is that the monitor now waits for Sprint 03 and Sprint 01, so the six-day-outage class stays open until then. If the roadmap wants the monitor earlier, the pages-only items (staged CFW-001 to CFW-005) can be hoisted into Sprint 03 as supporting work, but Sprint 03's gate would not exercise them and they would be dark. |
| Sprint 04 | `mastra-planner` | Keep UC-MIGR-01 as one sprint, but expect it to be the largest on the roadmap (60 to 100 points). | The UC's five criteria span three proofs: inventory, matching counts, meaning-search parity. cloudflare-workers-planner cut them into three sprints, two of which demonstrate no UC, and the roadmap rule forbids that. The three hoists remove what does not serve the UC. If promotion finds it too heavy there is no honest narrower verdict that still claims the UC; the alternative is an owner decision to allow one no-UC sprint for the inventory and open prerequisites. |
| Sprint 13 | `mastra-planner` | Keep UC-RSCH-01 as one sprint (68 to 110 points) unless the owner rules that web-client sprint 15 lands the chat transport first. | shadcn-ai-elements-planner expects a split into a terminal path and a Chats path, but AC-1 names both, so neither half could claim the UC. If chat send, the transcript and the chat agent land earlier under the web-client roadmap, about a third of this sprint leaves with them. |
| Sprint 17 | `mastra-planner` | Keep the UC-MIGR-04 claim on Sprint 17, with Sprint 07 carrying the pre-switch proofs through the hoist above. | UC-MIGR-04 straddles the switch by construction: AC-1 and AC-2 can only be proven before the flip, AC-3 at the end of the move, and AC-4 thirty days later. No single position proves all four fresh. The alternative is to claim the UC in Sprint 07 and make the shutdown a dated follow-up, but then Sprint 17 would demonstrate no UC. |
| Sprint 08 | `mcp-planner` | Keep UC-ARCH-03 as its own gate, but schedule Sprint 08 on the switch day directly after Sprint 07. If the roadmap cannot guarantee that, fold UC-ARCH-03 into Sprint 07. | Between the web flip and the door's hostname move the operator's agents cannot save: the old door refuses writes and the new door is not at their configured address. cloudflare-workers-planner and mastra-planner already place the hostname move and the shared-key revocation inside the switch. |
| Sprint 07 | `nextjs-planner` | cloudflare-workers-planner sprint-06-the-way-back (folded in) | Sprint 07's honest size is 80 to 125 points. It cannot be split along its two use cases: a separate UC-ARCH-01 sprint after the switch would start already green. The separable body is the way back (journal, adapters, reconcile, restored-snapshot rehearsal, 25 to 40 points). It must be green before the flip and has its own operator-run observable, but it proves no use case until the finish line in Sprint 17. Either the owner allows that one sprint to stand before the switch without a use case, as cloudflare proposed, or the switch sprint stays this large. |
| Sprint 09 | `nextjs-planner` | frontend-designer sprint-01 and shadcn-ai-elements-planner sprint-01 (folded in); trpc-planner sprint-01 | Sprint 09 is a sprint only if the cockpit's new wording lands after the flip. If it ships earlier, as those three proposals prefer, Sprint 09 has nothing red at its start and UC-ARCH-02 and UC-ARCH-04 must be demonstrated by Sprint 07, making the switch a four-use-case sprint (frontend-designer sized that at 55 to 110 before the way back). I kept Sprint 09 separate; the cost is one sprint in which a failing archive in the operator's own cockpit still says the device is asleep. |
| Sprint 06 | `nextjs-planner` | cloudflare-workers-planner sprint-01-outage-alert (folded in) | Folding the health watch into Sprint 06 puts it after the switch, because UC-ARCH-05 needs the split and the delivery work. cloudflare's own switch proposal depends on the watch, and the PRD's suggested sequencing has it live in the first phase. The page-probe half needs a home before Sprint 07; I did not pull it into Sprint 07 because it would add about 30 points to the largest sprint. |

### Carried from the 2026-11-02 replan

Points raised in the replan for PRD v2.0.0 and not settled by a gate. Each is quoted from the specialist's staged reply.

| Sprint | Raised by | Proposal | Reason |
|---|---|---|---|
| Sprint 03 | `mastra-planner` | the clean split is the host items as an earlier sprint whose gate is `holo hive status --json` listing each role as served after an untouched reboot | Sprint 03 now matches the largest sprints on the roadmap. The owner kept it as one sprint on 2026-11-02; the split stays available when it is committed. |
| Sprint 03 | `mastra-planner` | `synthesis` calls `divergent`; `judge` calls `convergent`; the `rerank` call goes | Fulcrum ADR-008 forbids `judge`, `reviewer` is laptop-only, and no reranker model exists. This changes the entailment model, and the entailment decoy check will show whether quality holds. Sprint 13 inherits this. |
| Sprint 04 | `frontend-designer` | the inventory should print the measured number | T-MIGR-001 still quotes `about 79 GB` while Planning defaults record the database at 112 GB. |
| Sprint 06 | `cloudflare-workers-planner` | Sprint 06 should state that the monitor must never probe the Fulcrum host | the monitor probes only the reader and the door, which keeps the connection one-way. |
| Sprint 07 | `mastra-planner` | If Sprint 07 is further away than that, the janitors need stopping earlier than the switch | PRD risk 33: the device's database grows about 1.6 GB a day, with 156 GB free. That is roughly three months of room. |
| Sprint 11 | `mastra-planner` | a run's figures are images taken from its own sources | no file under `fulcrum/`, `mission/` or `research/` uses the word figure, so the gate had nothing to produce its 2 figures. The owner can overrule this, and only that one item changes. |
| Sprint 12 | `trpc-planner` | Deploy the archive and cockpit, read `never connected` on production, and only then update the hive | Once a check-in lands, that production state cannot be read again. This changes the order of steps, not the gate. |
| Sprint 14 | `mcp-planner` | Whoever next edits Sprint 14 should say the delivery uses the `fulcrum` key | terminal keys lack `research:operate`, so the door would refuse it with `KEY_SCOPE_MISSING`. Not caused by this change. |
| Sprint 16 | `shadcn-ai-elements-planner` | Whoever commits that sprint should measure it first, using the full-run measurement risk 28 assigns to the first hive sprint | a run can fail on a memory refusal before Cancel is pressed. That changes how the drill is staged, not the gate. |
| Sprint 17 | `cloudflare-workers-planner` · `mastra-planner` | Stop the service and leave the data files on disk; the finish record states their path and size | Deleting them, or switching the device off, is the owner's own later act. |

## Sprint Sequence

| # | Milestone | Sprint | Gate | Tasks | Dependencies | Status | Branch | PR |
|---|-----------|--------|------|-------|--------------|--------|--------|----|
| 1 | — | [Sprint 01: A named key opens the cloud door and dies alone](#sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone) | With three clients issued by `holo clients issue` on the preview archive, a document saved through the cloud door as `gate-a` is found by the Fulcrum-scoped key, which … | 29 | — | ✅ Completed | `main` | direct to `main` (no PR gate); last merge `e4d0496bd` |
| 2 | — | [Sprint 02: Every tool name an agent knew still answers at the cloud door](#sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door) | With one document saved through the cloud door, a terminal agent that calls each of the 49 pre-split tool names there gets a working result in the pre-split shape, a … | 9 | Sprint 01 | 🔵 Planned | `—` | — |
| 3 | — | [Sprint 03: Fulcrum runs on its own](#sprint-03-fulcrum-runs-on-its-own) | With `HOLO_HIVE_HOST=inference1`, the laptop's model server and router stopped and the archive door address dead, one Fulcrum run on the host's survivor-only … | — | — | 🔵 Planned | `—` | — |
| 4 | — | [Sprint 04: Watch the move and know it worked](#sprint-04-watch-the-move-and-know-it-worked) | On the rehearsal archive loaded from a restored production snapshot, the migration runner reports `move: done` only once every content type's source count equals its … | — | Sprint 01, Sprint 02 | 🔵 Planned | `—` | — |
| 5 | — | [Sprint 05: Every circulating link opens on the new archive before readers are sent there](#sprint-05-every-circulating-link-opens-on-the-new-archive) | With the 67 circulating share tokens loaded into the new archive by the snapshot rehearsal, the operator runs `holo reader:verify-circulating-tokens` against the staging … | — | Sprint 01, Sprint 04 | 🔵 Planned | `—` | — |
| 6 | — | [Sprint 06: Ship Updates Without Readers Noticing, And Hear About Trouble](#sprint-06-ship-updates-and-hear-about-trouble) | Done means the operator can change either product without a reader failing once and is told within five minutes when the pages or the door break, proven by one drill: a … | — | Sprint 01, Sprint 03 | 🔵 Planned | `—` | — |
| 7 | — | [Sprint 07: A share link never stops opening through the switch](#sprint-07-a-share-link-never-stops-opening-through-the-switch) | A reader polling the pre-split link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` once a second, from before the operator starts the switch … | — | Sprint 01, Sprint 04, Sprint 05, Sprint 06 | 🔵 Planned | `—` | — |
| 8 | — | [Sprint 08: The terminal agent repoints once and works with home machines off](#sprint-08-the-terminal-agent-repoints-once-and-works-with-home-machines-off) | With every home machine switched off, the operator's own terminal agent, after one change of address to `https://mcp.holocrnlib.com/mcp` and of key to its own named key, … | — | Sprint 02, Sprint 07 | 🔵 Planned | `—` | — |
| 9 | — | [Sprint 09: The cockpit works with every home machine off, on desktop and on a phone](#sprint-09-the-cockpit-works-with-every-home-machine-off) | With every home machine switched off, the operator's cockpit session at `https://docs.holocrnlib.com` — sign in from signed out, search `prove that unsharing takes … | — | Sprint 01, Sprint 07 | 🔵 Planned | `—` | — |
| 10 | — | [Sprint 10: The Library names the client that wrote each document](#sprint-10-the-library-names-the-client-that-wrote-each-document) | On the rehearsal cockpit, whose archive holds the fixture's pre-split documents plus 1 document saved through the agent door as `claude-code` and 2 delivered under the … | — | Sprint 01, Sprint 02, Sprint 05, Sprint 07, Sprint 09 | 🔵 Planned | `—` | — |
| 11 | — | [Sprint 11: Fulcrum delivers finished research exactly once](#sprint-11-fulcrum-delivers-finished-research-exactly-once) | A Fulcrum run with 3 sources and 2 figures that finished on the hive's host `inference1` while the archive was unreachable, with `holo hive deliveries --json` on … | — | Sprint 01, Sprint 02, Sprint 03, Sprint 10 | 🔵 Planned | `—` | — |
| 12 | — | [Sprint 12: The cockpit says when the hive was last heard from](#sprint-12-the-cockpit-says-when-the-hive-was-last-heard-from) | With a hive that checked in once reporting 0 waiting deliveries and then finished 2 runs while it could not reach the archive, an operator reads `Fulcrum · disconnected … | — | Sprint 01, Sprint 02, Sprint 03, Sprint 07, Sprint 09 | 🔵 Planned | `—` | — |
| 13 | — | [Sprint 13: A research request left at the archive is collected by the hive](#sprint-13-a-research-request-left-at-the-archive-is-collected-by-the-hive) | With the hive stopped, an operator who asks for deep research on one named topic in `/chats` reads within 10 seconds a research card saying `waiting for Fulcrum · last … | — | Sprint 02, Sprint 11, Sprint 12 | 🔵 Planned | `—` | — |
| 14 | — | [Sprint 14: Mobile Sync Is Retired](#sprint-14-mobile-sync-retired) | With the sync service stopped and recorded on the cutover checklist, replaying `HOLO_KEY_RN` at mcp.holocrnlib.com is refused `KEY_UNKNOWN` naming the mobile key and its … | — | Sprint 07, Sprint 08, Sprint 11 | 🔵 Planned | `—` | — |
| 15 | — | [Sprint 15: Dead workloads retired, not ported](#sprint-15-dead-workloads-retired-not-ported) | With the hive on `HOLO_HIVE_HOST`, whose `holo hive status --json` lists seven mission templates and 16 registered jobs when this sprint begins, the same command on … | — | Sprint 02, Sprint 03, Sprint 07 | 🔵 Planned | `—` | — |
| 16 | — | [Sprint 16: Check a run's progress and cancel it](#sprint-16-check-a-runs-progress-and-cancel-it) | With two research requests left from `/chats` — one still queued, one being run by a hive at capacity — pressing Cancel on each card turns the queued card to `cancelled` … | — | Sprint 13 | 🔵 Planned | `—` | — |
| 17 | — | [Sprint 17: The old system is switched off on purpose](#sprint-17-the-old-system-is-switched-off-on-purpose) | After the keep-until date printed at the finish line has passed, the operator runs the migration runner's finish command and finds … | — | Sprint 03, Sprint 07, Sprint 14, Sprint 15 | 🔵 Planned | `—` | — |
| 18 | — | [Sprint 18: Fulcrum moves to another machine by changing one setting](#sprint-18-fulcrum-moves-to-another-machine-by-changing-one-setting) | A delivery with 2 figures left waiting on `inference1` while the archive is unreachable, after `holo hive stop`, a copy of the hive's database and secrets to … | — | Sprint 03, Sprint 11 | 🔵 Planned | `—` | — |

The `Milestone` cell links to the GitHub Milestone whose title is `sprint-{NN}`. No sprint is on GitHub yet, so every cell is `—`.

---

## Per-Sprint Details

### Sprint 01: A named key opens the cloud door and dies alone
<a id="sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone"></a>

**Sequence:** 1
**Timeline:** Phase 1
**Status:** ✅ Completed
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

| ID | Title | Agent | Points | Wave | Status |
|----|-------|-------|--------|------|--------|
| BFF-001 | Pin the cockpit's origin contract from the running device stack, before the archive Worker's tools are written | trpc-implementer | 5 | A | ✅ Completed |
| DOOR-002 | Scaffold the holocron-archive Worker package and create its production D1 database and R2 bucket | cloudflare-workers-implementer | 3 | A | ✅ Completed |
| DOOR-009 | Put `holo` on the operator's PATH | mastra-implementer | 2 | A | ✅ Completed |
| BFF-101 | Pin the cockpit's search-row contract from the device's `hybrid_search` on the search-corpus world | trpc-implementer | 2 | B | ✅ Completed |
| DOOR-001 | Capture the pre-split door contract from the running device gateway | mcp-implementer | 3 | B | ✅ Completed |
| DOOR-016 | Provision the real-MCP-client door contract suite on wrangler dev | mcp-implementer | 3 | B | ✅ Completed |
| DOOR-021 | Provision the preview stack apart from production | cloudflare-workers-implementer | 3 | B | ✅ Completed |
| DOOR-022 | Record the archive package and its Workers deploy path in the project rules | cloudflare-workers-implementer | 2 | B | ✅ Completed |
| DOOR-003 | Create the D1 schema for clients, documents, passages, sources, figures, deliveries and embedding intent | cloudflare-workers-implementer | 5 | C | ✅ Completed |
| DOOR-004 | Serve stateless Streamable HTTP MCP at /mcp on the Worker | mcp-implementer | 3 | C | ✅ Completed |
| DOOR-024 | Measure a Mastra-on-Workers bundle and startup against the 10 MB and 1 second limits | cloudflare-workers-implementer | 3 | C | ✅ Completed |
| CLI-102 | Provision the CLI test lane: the lane config, the real `holo` subprocess helper and the D1 read helper | mastra-implementer | 1 | D | ✅ Completed |
| DOOR-013 | Measure the deployed size limits the door must state | cloudflare-workers-implementer | 5 | D | ✅ Completed |
| DOOR-023 | Provision the archive Worker's in-runtime harness and the per-PR workflow with the door contract job | cloudflare-workers-implementer | 3 | D | ✅ Completed |
| DOOR-007 | Add `holo clients issue`, with the `list` read-back that shows the masked hint | mastra-implementer | 5 | E | ✅ Completed |
| CLI-101 | Complete `holo clients list`: what each client may do and when it was last used | mastra-implementer | 2 | F | ✅ Completed |
| DOOR-005 | Resolve the named client from its bearer key on every call | mcp-implementer | 5 | F | ✅ Completed |
| DOOR-008 | Add `holo clients revoke`: one client alone, refused at the door by name within the bound | mastra-implementer | 3 | G | ✅ Completed |
| DOOR-010 | Serve `store_document` and `get_document` from D1 with the creation writer set once | mcp-implementer | 5 | G | ✅ Completed |
| DOOR-006 | Admit a tool call only when the key's scopes name it | mcp-implementer | 3 | H | ✅ Completed |
| DOOR-017 | Run the client-access journey on the CLI lane and add the lane to the per-PR workflow | mastra-implementer | 2 | H | ✅ Completed |
| DOOR-020 | Import the existing keys as named clients with `holo clients import-legacy` | mcp-implementer | 3 | H | ✅ Completed |
| CFW-007 | Lock the production door's write tools until the switch | cloudflare-workers-implementer | 2 | I | ✅ Completed |
| DOOR-011 | Serve `search_fts` over the FTS5 passage index | mcp-implementer | 3 | I | ✅ Completed |
| DOOR-019 | Serve `list_documents` from D1 in the pre-split shape | mcp-implementer | 3 | J | ✅ Completed |
| DOOR-012 | Serve `share_document` and `unshare_document` from D1 with the frozen URL shape | mcp-implementer | 3 | K | ✅ Completed |
| DOOR-014 | Accept one whole research delivery through `research_deliver` | mcp-implementer | 5 | L | ✅ Completed |
| DOOR-015 | Answer a repeated delivery id with the stored confirmation or `DELIVERY_ID_CONFLICT` | mcp-implementer | 3 | M | ✅ Completed |
| DOOR-018 | Deploy the door to preview and production and verify it live | cloudflare-workers-implementer | 3 | N | ✅ Completed |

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
- Real-service gates: every door write here runs on real D1 and R2 on the deployed preview stack. The full storage failure/fleet drill program stays open until Sprint 11; owner-allocated autonomous failed/interrupted staging cleanup and its preservation proof now belong to DOOR-014 in this sprint.
- Blob discovery and scheduler identification are not needed here and are not assumed closed.

#### Dependencies

- Blocks: Sprint 02, Sprint 04, Sprint 05, Sprint 06, Sprint 07, Sprint 09, Sprint 10, Sprint 11, Sprint 12
- Dependent on: None

#### PRD Coverage

- 05-uc-client.md
- UC-CLIENT-01
- T-CLIENT-001
- T-CLIENT-002
- T-CLIENT-003
- T-CLIENT-004
- T-CLIENT-005
- J-CLIENT-ACCESS
- FLOW-CLIENT01-unauthorized-management
- FLOW-CLIENT02-shared-key-attributed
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
**Status:** 🔵 Planned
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

| ID | Title | Agent | Points | Wave | Status |
| ---- | ------- | ------- | -------- | ------ | -------- |
| EMB-001 | Provision the preview Vectorize index with metadata indexes, the AI and VECTORIZE bindings, the minute cron, and migration 0003 for embedding and research tables | cloudflare-workers-implementer | 5 | A | ⬜ Pending |
| TOOL-001 | A tool that moved or retired answers by name at the door | mcp-implementer | 3 | A | ⬜ Pending |
| EMB-002 | Embed every saved document through a D1-owned retry worker, started at save time and by cron, and expose the query helpers the door compiles against | cloudflare-workers-implementer | 8 | B | ⬜ Pending |
| TOOL-002 | Every surviving tool answers by its pre-split name in the pre-split shape, `update_document` included | mcp-implementer | 5 | B | ⬜ Pending |
| TOOL-005 | `deep_research` and `quick_research` leave a request at the archive and `deep_research_result` reads it back | mcp-implementer | 3 | B | ⬜ Pending |
| TOOL-003 | `hybrid_search` finds a saved document by meaning, in the pre-split shape, with its two aliases | mcp-implementer | 5 | C | ⬜ Pending |
| TOOL-004 | `search_vector` queries a matching embedding space and refuses any other by name | mcp-implementer | 3 | C | ⬜ Pending |
| TOOL-006 | `deep_research_control` cancels or steers a queued request at once | mcp-implementer | 3 | C | ⬜ Pending |
| TOOL-007 | Deploy the full catalog to the preview door and pass reference flow 2 live, retired-tool leg included | mcp-implementer | 3 | D | ⬜ Pending |

**Waves:** A(2) → B(3) → C(3) → D(1) — 4 waves over 9 tasks (≈2.2 at once)

**Dark tasks:** none

## Next Sprint Tasks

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

#### Dependencies

- Blocks: Sprint 04, Sprint 08, Sprint 10, Sprint 11, Sprint 12, Sprint 13, Sprint 15
- Dependent on: Sprint 01

#### PRD Coverage

- 09-uc-retr.md
- UC-RETR-02
- T-RETR-004
- T-RETR-005
- T-RETR-006
- J-AGENT-ARCHIVE
- FLOW-RETR02-full-catalog-sweep
- FLOW-RETR02-no-silent-rename
- 04-api-design.md (Tool contracts, Breaking changes)
- 03-data-schema.md (research_requests, embedding_jobs, Vectorize)
- 00-planning-defaults.md (Embedding readiness, Embedding identity)
- CAP-EMBD-01
- remediation-ledger.md (CHG-003, CHG-013, CHG-015)

#### Capability Coverage

- CAP-EMBD-01: save to findable on the preview stack: intent committed with content, retry worker owns completion, a stale revision cannot replace current vectors, search_vector refuses a foreign or missing space by name; the production proof is Sprint 08 and the bulk re-embed is Sprint 04

---

### Sprint 03: Fulcrum runs on its own
<a id="sprint-03-fulcrum-runs-on-its-own"></a>

**Sequence:** 3
**Timeline:** Phase 3
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `frontend-designer` · `mcp-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With `HOLO_HIVE_HOST=inference1`, the laptop's model server and router stopped and the archive door address dead, one Fulcrum run on the host's survivor-only database shows in `holo hive deliveries --json` on the operator's machine as `"waiting": 1` with reason `ARCHIVE_UNREACHABLE`, `"host": "inference1"` and a `served_by` list naming only `inference1` or `inference2`, before and after a `holo hive stop` / `holo hive start` restart and a reboot of the host that nobody touches afterward.
**Entrypoint:** operator CLI `holo` on the operator's machine: `holo hive start`, `holo hive stop`, `holo hive status --json`, `holo hive deliveries --json` (PRD product surface 4). The commands read `HOLO_HIVE_HOST` and act on the host over SSH. On the host itself, or in a test lane, `HOLO_HIVE_HOST=local` acts locally. Unset, the commands answer `host_not_set`.
**Before:** Observed 2026-11-02 at HEAD 8a9c25e23: `./bin/holo hive status --json` prints `unknown command: hive` plus the usage listing and exits 2, `holo` is not on PATH, and no file under `packages/`, `scripts/` or `bin/` reads `HOLO_HIVE_HOST`. On `inference1` the keyed router on `:4546` lists only `implementer`, `implementer-mlx`, `orchestrator` and `qwen3-embedding` at `/model/info`, so `divergent` and `convergent` cannot run. Without its key that router answers 401 to the health probe in `inference/resolve-model.ts`, while `127.0.0.1:4545`, the default in `fleet/manifest.json`, answers 200 from a different program, `rogueone.local-loop-fleet-proxy`. Port `:4111` still serves an August clone (`1fdea17b`) under `holocron-mastra`, and no launch job restarts the router. Fulcrum's dossier and brief are written straight into the archive's `documents` table by `publishDocumentForRun`, so with the archive unreachable there is no waiting delivery to see anywhere.
**Demonstrates:** UC-HIVE-01

**Sizing (provisional):** ~19 items · ~72–98 pts — The staged hive work was ten tasks at 43 points, less the install on the operator's Mac and with larger CLI and proof items. This adds about 30 to 50 points of host readiness, role cleanup, router client changes, survivor copy and backup, plus about 2 for moving dossier and brief files into Postgres and printing the registered lists. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/proposals/fusion.mastra-planner.json`.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- real-service gate: fleet. Acceptance is candidate-bound and a skipped fleet leaves it pending.
- inference host readiness (risks 24, 25, 26, 28, 29): open today, closed by this sprint's host items, and required before any hive criterion can close.
- owner confirmation before anything is retired on `inference1`. The inventory goes to the owner first. Read 2026-11-02, it is eight `holocron-*` launch jobs, a 50 GB Postgres data directory with `archive_mode=always`, many leftover test databases, and a 19 GB clone.
- owner-chosen window: assigning roles restarts the model server on both minis and the reboot proof restarts `inference1`, while other agent loops use `implementer` there.
- second repository: the fleet document and any router launch form live in `~/models`, so that work is bound to that repository, not Holocron.

#### Dependencies

- Blocks: Sprint 06, Sprint 11, Sprint 12, Sprint 15, Sprint 17, Sprint 18
- Dependent on: None

#### PRD Coverage

- 06-uc-hive.md
- UC-HIVE-01
- T-HIVE-001
- T-HIVE-002
- T-HIVE-003
- T-HIVE-018
- CAP-HOST-01
- CAP-DELIV-01
- CAP-CUT-01
- 11-technical-requirements/00-planning-defaults.md (Local first-contact commands; Inference host; Fulcrum survivor)
- 11-technical-requirements/01-architecture-posture.md (stance 11)
- 11-technical-requirements/02-system-components.md
- 11-technical-requirements/03-data-schema.md
- 11-technical-requirements/06-external-dependencies.md (Fleet)
- 11-technical-requirements/08-technical-risks.md (risks 24, 25, 26, 27 except the move proof, 28, 29, 30, 31, 32)
- 11-technical-requirements/11-e2e-testing.md
- remediation-ledger.md (CHG-007, CHG-014, CHG-017)
- J-DECOMMISSION
- FLOW-HIVE01-offline-run
- FLOW-HIVE01-lifecycle-independent
- FLOW-HIVE01-outbound-only
- FLOW-HIVE01-models-from-pool-only
- FLOW-HIVE01-wrong-listener-refused
- FLOW-HIVE01-role-missing-from-pool
- FLOW-HIVE01-host-off-archive-unaffected

#### Capability Coverage

- CAP-HOST-01: the run half: boot or `holo hive start`, `HOLO_HIVE_HOST` over SSH, launch jobs, loopback keyed router, port from the fleet document, role check on `/model/info`, a call into the pool, and the serving machine recorded from response headers. Failure modes: router not running, wrong program on the port, role missing, one mini down, host down. Proof is T-HIVE-018 and a real reboot. Moving the host and adding a machine belong to Sprint 18.
- CAP-DELIV-01: hive side, first hop and first failure mode: a finished run commits locally with its outbox entry; archive unreachable leaves it waiting and retried with backoff under the same deliveryId.
- CAP-CUT-01: the survivor proof that switching off the device database waits on: real offline research and restart recovery on the fresh host database.

---

### Sprint 04: Watch the move and know it worked
<a id="sprint-04-watch-the-move-and-know-it-worked"></a>

**Sequence:** 4
**Timeline:** Phase 4
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `cloudflare-workers-planner` · `nextjs-planner` · `mcp-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** On the rehearsal archive loaded from a restored production snapshot, the migration runner reports `move: done` only once every content type's source count equals its destination count (documents 1,825 or more on both sides, file objects 1,155 or more, share tokens 67, passages 11,522 or more) and each of the operator's 25 known-answer meaning searches finds its known document, at least 20 with the same top document as the old system and one by a query whose words appear nowhere in the text.
**Entrypoint:** operator CLI — the migration runner (proposed `holo migrate inventory`, `holo migrate rehearse --dataset snapshot`, `holo migrate parity`; PRD product surface 4)
**Before:** Observed 2026-10-13: `./bin/holo migrate inventory` prints `unknown command: $args.command`. The only ETL in the repo is the retired Convex-to-Postgres path (`holo etl:run`), which targets Postgres and embeds through the local fleet. On the device `HOLO_BLOB_ROOT` reads as empty, so the 1,155 file objects cannot be inventoried, and three janitor jobs fire about 8,400 times an hour from a process nobody has named. At this sprint's position the intent is: the preview archive holds only door-created documents, so a known-answer search for one of the operator's real documents finds nothing, and no rehearsal stack exists to receive a copy.
**Demonstrates:** UC-MIGR-01

**Sizing (provisional):** ~14 items · ~52–88 pts — Fourteen items: the sixteen of my fusion reply minus the provider pin with index creation and the hybrid search assembly, which Sprint 02 now owns. The pipeline, its lane and stack, and the two device investigations of unknown depth remain.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- blob discovery — first item of this sprint; the R2 half cannot be planned until it reports
- scheduler identification — second item; the runner refuses to export until it is closed
- deployed size limits — closed for the D1 row boundary by Sprint 01's DOOR-013; this sprint only consumes the number in the importer's row guard
- real-service gates: R2 and D1 at corpus size, and the embedding provider at corpus scale (11,522 passages; the provider's first real use is Sprint 02)

#### Dependencies

- Blocks: Sprint 05, Sprint 07
- Dependent on: Sprint 01, Sprint 02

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
- 11-technical-requirements/00-planning-defaults.md
- 11-technical-requirements/01-architecture-posture.md (stance 7)
- 11-technical-requirements/02-system-components.md
- 11-technical-requirements/03-data-schema.md
- 11-technical-requirements/06-external-dependencies.md
- 11-technical-requirements/08-technical-risks.md (risks 1, 3, 5, 13, 15, 18, 21)
- 11-technical-requirements/11-e2e-testing.md (reference flow 5, migration rehearsal gates)
- 10-team-contributions.md
- J-MIGRATION-WATCH
- remediation-ledger.md (CHG-004, CHG-015)

#### Capability Coverage

- CAP-MIGR-01: the whole chain up to the verification report: precondition gate, snapshot, export, transform, checkpointed D1 import, FTS5 rebuild after load, R2 upload with full sha256 verify, remote re-embed, Vectorize upsert, and the refusal to export against a live scheduler. The read exercises that close the chain are Sprint 05's.
- CAP-EMBD-01: backfill trigger only: every migrated passage embedded into the space Sprint 02 pinned; completeness on count and exact ids; a parity failure rebuilds the whole corpus into a new index before promotion. The pin, the index, the retry worker and the search assembly are Sprint 02's.
- CAP-SHAR-01: the `share_token` column and withdrawn state carried verbatim through the move.

---

### Sprint 05: Every circulating link opens on the new archive before readers are sent there
<a id="sprint-05-every-circulating-link-opens-on-the-new-archive"></a>

**Sequence:** 5
**Timeline:** Phase 5
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `cloudflare-workers-planner` · `mastra-planner` · `mcp-planner` · `trpc-planner` · `frontend-designer` · `shadcn-ai-elements-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With the 67 circulating share tokens loaded into the new archive by the snapshot rehearsal, the operator runs `holo reader:verify-circulating-tokens` against the staging reader and reads `"matched": 67, "mismatched": 0` — every live link serving its own document and figure bytes at `/d/<token>` from the cloud archive, every withdrawn link the withdrawn page.
**Entrypoint:** Public reader `/d/<token>` (PRD surface 1) on a staging reader hostname bound to the snapshot-loaded archive, checked with the operator CLI's link list and link check (PRD surface 4) and with five links opened in a phone browser private window. The staging hostname is used because this use case is by definition checked before readers are sent to the new archive; `docs.holocrnlib.com` supplies only the baseline.
**Before:** Observed 2026-10-13 at HEAD 6cd51d9f2. No staging reader exists: `https://holocron-web-rehearsal.justin-d51.workers.dev/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` answers 404. The same token on `https://docs.holocrnlib.com` answers 200 with the heading `The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory`, fetched from the device tunnel: `packages/web/wrangler.jsonc` sets `ORIGIN_BASE_URL=https://origin-docs.holocrnlib.com`, binds only `SELF`, and `lib/public-reader/origin.ts` answers `unavailable` without the CF Access pair. `holo reader:verify-circulating-tokens` exists but cannot make this comparison: it refuses with `BASELINE_SAME_SERVER` because both readers stamp only `x-holocron-cache`, it counts a withdrawn token as `missing` and exits 1, and it records no figure checksum.
**Demonstrates:** UC-MIGR-02

**Sizing (provisional):** ~16 items · ~40–60 pts — The committed decomposition already staged for this cluster is 14 tasks / 57 points. About 18 of those points (blob inventory, snapshot load, rehearsal resources) belong to Sprint 04 and leave; the three hoisted public-failure items add about 8.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Blob discovery must be closed by Sprint 04 before this gate runs; figures cannot be verified by content while the bytes are unlocated.
- Deployed size limits (D1 row-size boundary) must be probed before the snapshot load is trusted (Sprint 01 DOOR-013, Sprint 04); an oversize body silently missing would read here as a missing link.
- Real-service gates R2 and D1 are exercised here for reading, on the deployed rehearsal stack.
- Unknown: on 2026-09-12 none of the 28 links then shared carried a figure. If that still holds for the 67, the figure half and the mixed phone sample cannot pass on production data; the owner would share one figure-bearing document before the snapshot.
- Owner ruling needed: holdout scenario FLOW-MIGR02-unknown-token-plain wants a never-minted token to differ from the withdrawn page, while the shipped reader serves byte-identical pages for revoked and never-minted tokens on purpose (FIX-READ05-001-1).

#### Dependencies

- Blocks: Sprint 07, Sprint 10
- Dependent on: Sprint 01, Sprint 04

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
- 11-technical-requirements/01-architecture-posture.md
- 11-technical-requirements/02-system-components.md
- 11-technical-requirements/04-api-design.md
- 11-technical-requirements/07-ui-infrastructure.md
- 11-technical-requirements/08-technical-risks.md
- 11-technical-requirements/11-e2e-testing.md
- 11-technical-requirements/00-planning-defaults.md

#### Capability Coverage

- CAP-MIGR-01: last hop: read exercises on the rehearsed stack — the web reference flow in archive mode and the share-token parity gate (67 of 67, withdrawn stays withdrawn, figures from R2)
- CAP-SHAR-01: migration-gate proof over all 67 tokens; figure bytes reachable only through the token-gated route; the reworded error shell still answers 502 + no-store and is never cached as a document
- CAP-CUT-01: supplies the origin resolver and the origin attribution that the flip deploy and its verify hop use; the flip itself is Sprint 07

---

### Sprint 06: Ship Updates Without Readers Noticing, And Hear About Trouble
<a id="sprint-06-ship-updates-and-hear-about-trouble"></a>

**Sequence:** 6
**Timeline:** Phase 6
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `cloudflare-workers-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** Done means the operator can change either product without a reader failing once and is told within five minutes when the pages or the door break, proven by one drill: a 10-second poll of a live share link shows zero failed opens across a deliberately broken archive upload (rejected by the promotion gate, previous version still serving) and a `holo hive stop` then `holo hive start`, after which editing the production canary page to answer HTTP 200 without its marker raises exactly one `holocron: WRONG CONTENT` message and breaking only the archive door raises exactly one `holocron: DOOR` message, each in the alert channel within 5 minutes.
**Entrypoint:** Public reader `/d/<token>` poll (PRD surface 1), operator CLI `holo hive stop|start` (surface 4), agent door called by a real MCP client (surface 3), and the `holocron-monitor` alert the operator receives (surface 5).
**Before:** No monitor exists (`packages/monitor` is absent, so editing a shared page leaves the alert channel empty). Archive deploys have no promotion gate: only holocron-web deploys, with `vinext build && wrangler deploy`, and nothing probes a candidate version URL. `holo hive` is not a command, and an MCP-only failure is invisible because nothing probes the door.
**Demonstrates:** UC-ARCH-05

**Sizing (provisional):** ~11 items · ~30–45 pts — monitor tasks total 24 points staged; the withdrawn probe and the monitor client add about 3; the promotion gate and rollback shrink about 2 because DOOR-023 already owns the bundle dry-run and DOOR-018 already deploys the production door

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Scheduler identification for the monitor cron: observe a real scheduled invocation in production before the sprint closes.
- The PRD names no alert channel; this plan assumes an ntfy-compatible webhook and the operator must confirm it at plan approval.
- The production door must already be deployed and write-locked (Sprint 01: DOOR-018, CFW-007), and a `monitor` client must exist (Sprint 01's `holo clients issue`), because the door probe needs a bearer key.
- mcp.holocrnlib.com stays behind Cloudflare Access until Sprint 08, so the door probe targets the Worker's own workers.dev address; Sprint 08 must repoint `DOOR_PROBE_URL`.
- Real-service gate: the promotion check needs the Sprint 01 preview stack with real D1 and R2 bindings on the candidate version.
- The heartbeat check in first contact needs the monitor to have run for a day.

#### Dependencies

- Blocks: Sprint 07
- Dependent on: Sprint 01, Sprint 03

#### PRD Coverage

- 02-system-components.md (holocron-monitor row)
- 01-architecture-posture.md (stance 9)
- 00-planning-defaults.md (Five-minute receipt bound)
- 09-capability-chains.md (CAP-DEPL-01)
- 08-technical-risks.md (risk 20, Still open: scheduler identification)
- 11-e2e-testing.md (CI lanes: per-PR, pre-promotion, nightly)
- remediation-ledger.md (CHG-008)
- UC-ARCH-05
- T-ARCH-019
- T-ARCH-020
- T-ARCH-021
- T-ARCH-022

#### Capability Coverage

- CAP-DEPL-01: Whole chain: separate monitor Worker, per-minute probe, alert after two consecutive failures inside the five-minute receipt bound, daily heartbeat, door and wrong-content alerts; `wrangler versions upload` preview, door contract suite and monitor probe on the version URL, gradual promotion, `wrangler rollback`, forward-only schema.

---

### Sprint 07: A share link never stops opening through the switch
<a id="sprint-07-a-share-link-never-stops-opening-through-the-switch"></a>

**Sequence:** 7
**Timeline:** Phase 7
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `cloudflare-workers-planner` · `mastra-planner` · `mcp-planner` · `trpc-planner` · `frontend-designer` · `shadcn-ai-elements-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** A reader polling the pre-split link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` once a second, from before the operator starts the switch until after every home machine is switched off, gets `200` and the heading `The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory` on every sample.
**Entrypoint:** Public reader `https://docs.holocrnlib.com/d/<token>` (PRD surface 1), sampled with the existing `packages/web/scripts/poll-circulating-token.sh`, while the operator runs the switch with the migration runner (PRD surface 4). The write refusals are read at the agent door (surface 3) and on the cockpit's share control (surface 2); the preview card is read in iMessage.
**Before:** Observed 2026-10-13. Production `holocron-web` has no `ARCHIVE` binding and fetches every `/d/<token>` from `https://origin-docs.holocrnlib.com`, so with the device off the same poll turns `502` once the 60-second edge entry expires. No switch exists: the runner has no cutover command and nothing prints which side is the truth for sharing. The device's write fence answers `MIGRATION_READ_ONLY`, not the plain moving message; the cloud door has no pause; and the cockpit turns any refused share into `The device sent a response we could not read`.
**Demonstrates:** UC-MIGR-03, UC-ARCH-01

**Sizing (provisional):** ~21 items · ~80–125 pts — Five bodies of work that the proposals sized apart: the cockpit origin swap (trpc's committed tasks for it total 11 points), the write pause at three doors, the runner's switch and production load, the journal and way back (cloudflare sized that alone at 21–34), and the reader-side evidence. A band this wide is a sizing verdict; see regroup_objections.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Restored-snapshot rollback rehearsal must be green before the flip (real-service gate); it is an item of this sprint.
- iMessage preview: the pre-migration card must be captured before the flip or UC-ARCH-01 AC-2 can never be proven (real-service gate); it is a step of this sprint.
- Scheduler identification must be closed (Sprint 04) and the source frozen before the export; the runner refuses to export against a live scheduler.
- Blob discovery closed (Sprint 04) and Sprint 05's dated all-green link check in hand.
- The creation writer must already be stamped at the cloud door (Sprint 01) before the first post-switch save, or a new document would read as written before the split.
- A health watch on the public page should be live before the flip; that work is folded into Sprint 06, which follows this sprint. See regroup_objections.
- The old-origin write-block is a production device deploy; it ships from the release tree, not the host clone, with a host probe before and after.

#### Dependencies

- Blocks: Sprint 08, Sprint 09, Sprint 10, Sprint 12, Sprint 14, Sprint 15, Sprint 17
- Dependent on: Sprint 01, Sprint 04, Sprint 05, Sprint 06

#### PRD Coverage

- 08-uc-migr.md
- 04-uc-arch.md
- UC-MIGR-03
- UC-ARCH-01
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
- 11-technical-requirements/00-planning-defaults.md
- 11-technical-requirements/01-architecture-posture.md
- 11-technical-requirements/03-data-schema.md
- 11-technical-requirements/04-api-design.md
- 11-technical-requirements/07-ui-infrastructure.md
- 11-technical-requirements/08-technical-risks.md
- 11-technical-requirements/11-e2e-testing.md
- remediation-ledger.md

#### Capability Coverage

- CAP-CUT-01: the whole chain: write-block at the old origin and the new door, delta sync and delta re-embed, the one deploy that flips holocron-web to the ARCHIVE binding, verify, journal on, and the way back prepared and rehearsed before the flip
- CAP-DEPL-01: the flip rides a versioned deploy with the previous version recorded as the rollback target
- CAP-SHAR-01: withdrawn stays withdrawn after the move, re-checked over all 67 tokens on the public hostname; the error shell keeps its 502 + no-store downgrade
- CAP-MIGR-01: production base load and the delta of documents that arrived between the snapshot and the pause
- CAP-KEY-01: the legacy shared key and the web key become named client rows before the first cloud write

---

### Sprint 08: The terminal agent repoints once and works with home machines off
<a id="sprint-08-the-terminal-agent-repoints-once-and-works-with-home-machines-off"></a>

**Sequence:** 8
**Timeline:** Phase 8
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `mcp-planner` · `cloudflare-workers-planner` · `mastra-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With every home machine switched off, the operator's own terminal agent, after one change of address to `https://mcp.holocrnlib.com/mcp` and of key to its own named key, saves a note, finds it with a query that shares no word with it, reads it and shares it, and the returned `https://docs.holocrnlib.com/d/<token>` link opens to that note.
**Entrypoint:** Agent door `https://mcp.holocrnlib.com/mcp`, called by the operator's own terminal agent with its named key, and the public reader `/d/<token>` for the returned link
**Before:** A bearer-only request to `https://mcp.holocrnlib.com/mcp` answers HTTP 302 to the Cloudflare Access login, because that hostname is the tunnel to the device. The operator's agent is configured for `http://127.0.0.1:44113/mcp`, the local Access proxy to the device door, under one shared key. With the device off nothing answers, and a save depends on the two Mac minis for its embeddings.
**Demonstrates:** UC-ARCH-03

**Sizing (provisional):** ~10 items · ~16–29 pts — Ten small items, most of them operator actions and proofs over tools built in Sprint 01 and Sprint 02. The write tools and `search_vector`, which the hosting lens sketched here, are built earlier, so this band does not count them.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Real-service gate: the embedding provider on the production index, inside the 5-minute readiness bound.
- Schedule: run on the switch day, directly after Sprint 07. Until this sprint's hostname step, the operator's agents read stale device data and their saves are refused at the old door.
- The four harness configs live outside the repository; the operator makes the one change of address and key himself.

#### Dependencies

- Blocks: Sprint 14
- Dependent on: Sprint 02, Sprint 07

#### PRD Coverage

- 04-uc-arch.md
- UC-ARCH-03
- T-ARCH-011
- T-ARCH-012
- T-ARCH-013
- T-ARCH-014
- J-AGENT-ARCHIVE
- FLOW-ARCH03-old-address-named-refusal
- FLOW-ARCH03-direct-route-denied
- FLOW-ARCH03-embedding-survives-worker
- 04-api-design.md
- 01-architecture-posture.md (stances 3, 4, 7)
- 00-planning-defaults.md (Embedding readiness, Authority)
- CAP-EMBD-01
- CAP-KEY-01
- CAP-DEPL-01
- 08-technical-risks.md (risk 10)

#### Capability Coverage

- CAP-KEY-01: shared legacy key revoked with a checkable end state: its replay is KEY_REVOKED
- CAP-EMBD-01: proof: a save during real provider failure survives a Worker replacement and is found by meaning inside the readiness bound; a wrong-id index of the same count fails
- CAP-DEPL-01: door contract suite run against the candidate version before promotion

---

### Sprint 09: The cockpit works with every home machine off, on desktop and on a phone
<a id="sprint-09-the-cockpit-works-with-every-home-machine-off"></a>

**Sequence:** 9
**Timeline:** Phase 9
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `nextjs-planner` · `trpc-planner` · `frontend-designer` · `shadcn-ai-elements-planner` · `mcp-planner` · `cloudflare-workers-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With every home machine switched off, the operator's cockpit session at `https://docs.holocrnlib.com` — sign in from signed out, search `prove that unsharing takes effect`, open the result `Holocron revocation canary (safe to ignore)`, share it, withdraw it — runs on a desktop browser and on a phone browser on cell data without one screen naming a device.
**Entrypoint:** Web cockpit `/sign-in`, `/library`, `/library/<documentId>` and `/chats` on `https://docs.holocrnlib.com`, on desktop and in a phone browser at 390 px (PRD surface 2). The same build is held locally in archive-origin mode for the states that must not be induced in production: a failing archive, a revoked web key and an empty archive.
**Before:** After Sprint 07 the six actions succeed with the home machines off, but the cockpit still speaks of a device, all of it readable in the code today: the rail prints the hardcoded `holocron-01 · online` (`getShellData` in `app/(app)/layout.tsx`); an archive failure reads `your holocron is asleep` above `Everything here needs the device. Nothing has been lost.`; the `/deep-research` line in the slash menu reads `Multi-round run on the device. Dispatched, then reported on a card.` (`components/molecules/CommandPalette.tsx:32`), which is false now that Fulcrum leaves the device; the banner and the screens still carry a `Sign in again` branch for a refused credential, and the document page wires Retry for only one of its two failure states; a session that expires while the Library is open raises the failure banner instead of sign-in; the empty Library reads `Dispatch a run and it will land here.` with a `Start a run` button; Retry is 28 px tall, under the 44 px phone target.
**Demonstrates:** UC-ARCH-02, UC-ARCH-04

**Sizing (provisional):** ~16 items · ~34–55 pts — The cockpit halves of the two committed failure-state proposals (frontend-designer 21 of 27 points, shadcn 15 of 18) describe the same work once; trpc's BFF-005 to BFF-008 (18 points) overlap them again. Deduped, plus the phone pass, the zone poll and a production deploy. One string and one added check fit inside the existing band, so it does not move. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/proposals/frontend-designer.json`.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Web-client sprint 14 (in flight) must have landed: the production canary document and the unshare statement come from it, and it edits the share surfaces these states sit beside.
- Blob discovery closed (Sprint 04): the reading column's figures on the phone come from R2 only after the bytes are located and moved.
- The phone steps are person-only: a real phone on cell data with the home machines shut down by the operator himself.

#### Dependencies

- Blocks: Sprint 10, Sprint 12
- Dependent on: Sprint 01, Sprint 07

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

### Sprint 10: The Library names the client that wrote each document
<a id="sprint-10-the-library-names-the-client-that-wrote-each-document"></a>

**Sequence:** 10
**Timeline:** Phase 10
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `trpc-planner` · `cloudflare-workers-planner` · `frontend-designer` · `mcp-planner` · `nextjs-planner` · `shadcn-ai-elements-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** On the rehearsal cockpit, whose archive holds the fixture's pre-split documents plus 1 document saved through the agent door as `claude-code` and 2 delivered under the `fulcrum` key, the signed-in operator opens `/library?writer=fulcrum` and sees exactly those 2 rows, each naming `fulcrum` as its writer, while a pre-split document still reads `writer not recorded (before the split)` on its row and in its header after a second client edits it.
**Entrypoint:** Web cockpit (`holocron-web`) — `/library?writer=`, reached through the Library's `Writer` filter, and `/library/<documentId>`, on the rehearsal deployment bound to the preview archive, desktop and 390 px. A real MCP client writes the documents at the preview agent door under keys from `holo clients issue`. First contact is `https://docs.holocrnlib.com/library` in the operator's own browser, read-only.
**Before:** Read from HEAD 6cd51d9f2; not run. `/library?writer=fulcrum` ignores the parameter and renders the whole list: `FACET_KEYS` is `category, type, status, share` (`packages/web/components/screens/LibraryScreen.tsx:44`) and the page reads only those four (`packages/web/app/(app)/library/(list)/page.tsx:70-79`). `documentFiltersSchema` is `.strict()` with no `writer` key, so a writer filter is BAD_REQUEST (`packages/web/server/trpc/routers/documents.ts:63-71`). `DocumentRow`, `DocumentSearchRow` and `DocumentRecord` carry no writer, and the mappers drop any the origin sends (`packages/web/server/device/mcp.ts:44-53, 89-99, 116-130, 272-303`). `LibraryRow` and `ProvenanceHeader` have no writer prop. The device stores no writer on any document, the origin authenticates four env-var keys rather than named clients, and the cockpit reads the device through `ORIGIN_BASE_URL`, not an archive.
**Demonstrates:** UC-CLIENT-02

**Sizing (provisional):** ~13 items · ~21–34 pts — Thirteen items after dedupe. The web half is additive edits to mappers, one schema key, one facet and two component lines. The weight is the archive's filter and facet, the seeded world and the flow lane. The cockpit binding, the archive-origin harness, the delivery intake and the fixture import are left out as landed in Sprint 01, Sprint 05 and Sprint 07.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Real-service gate (D1): the gate world is written through the real preview door; canned rows do not close it.
- First contact needs the production cockpit on the archive, so Sprint 07's open items (blob discovery, scheduler identification, the restored-snapshot rollback rehearsal) stand in front of this sprint. None is closed here.

#### Dependencies

- Blocks: Sprint 11
- Dependent on: Sprint 01, Sprint 02, Sprint 05, Sprint 07, Sprint 09

#### PRD Coverage

- 05-uc-client.md
- UC-CLIENT-02
- T-CLIENT-006
- T-CLIENT-007
- T-CLIENT-008
- T-CLIENT-009
- T-HIVE-007
- J-COCKPIT-LIBRARY
- CAP-KEY-01
- CAP-DELIV-01
- 11-technical-requirements/03-data-schema.md
- 11-technical-requirements/04-api-design.md
- 11-technical-requirements/07-ui-infrastructure.md
- 11-technical-requirements/10-routing.md
- 11-technical-requirements/08-technical-risks.md
- remediation-ledger.md

#### Capability Coverage

- CAP-KEY-01: attribute hop: creation sets `writer_client_id` once; it is read back as additive `writer` on list, search and read; an edit by another client, a forged writer and a null pre-split writer all leave it unchanged
- CAP-DELIV-01: consumer side only: a document delivered under the `fulcrum` key is visible in the Library with Fulcrum as its writer

---

### Sprint 11: Fulcrum delivers finished research exactly once
<a id="sprint-11-fulcrum-delivers-finished-research-exactly-once"></a>

**Sequence:** 11
**Timeline:** Phase 11
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `mcp-planner` · `cloudflare-workers-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** A Fulcrum run with 3 sources and 2 figures that finished on the hive's host `inference1` while the archive was unreachable, with `holo hive deliveries --json` on the operator machine showing `"waiting": 1`, appears at `/library?writer=fulcrum` as exactly 1 row whose document shows all 3 sources and both figures once the archive is reachable again, even when the first confirmation is dropped and the delivery retried, after which `holo hive deliveries --json` shows `"waiting": 0` and names the archived document.
**Entrypoint:** Web cockpit `/library?writer=fulcrum` (PRD product surface 2), with `holo hive deliveries --json` on the operator machine, acting on `HOLO_HIVE_HOST` over SSH (surface 4), as the start and closing observation. The hive on `inference1` dials the deployed door behind that cockpit over HTTPS. The operator-machine lane keeps `wrangler dev` and reaches the router through the `FLEET_URL` tunnel.
**Before:** Observed 2026-11-02 at 8a9c25e23: `./bin/holo hive deliveries --json` prints `unknown command: hive`. Nothing under `packages/` reads `HOLO_HIVE_HOST`. The door's catalog lists only `store_document` and `get_document`, so `research_deliver` is not served. From `inference1`, an unauthenticated GET to the preview door's `/mcp` answers HTTP 501 and `mcp.holocrnlib.com/mcp` answers 302. No file under `fulcrum/`, `mission/` or `research/` in `packages/platform/src` uses the word figure, so no run can produce one. `/library?writer=fulcrum` ignores `writer` because `FACET_KEYS` is `category, type, status, share`. Observed 2026-10-13: Fulcrum has never run in production (`mission_runs` holds 0 rows). At this sprint's position the intent is: a finished run on the host can only wait with `ARCHIVE_UNREACHABLE` (Sprint 03), and the door's `research_deliver` has only been called by hand (Sprint 01).
**Demonstrates:** UC-HIVE-02, UC-HIVE-03

**Sizing (provisional):** ~13 items · ~38–62 pts — Was 34-55. Adds the gate run from the host with a dropped confirmation (+2-3), the key on the host (+1), and real figures from a run (+3-5). Reading figures from the outbox removes about 2. The move drill's +3-5 went to Sprint 18. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/proposals/fusion.mastra-planner.json`.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- real-service gates: R2 and D1 failure drills on disposable storage
- real-service gate: fleet on the host's router and pool; a skipped fleet leaves the hive criteria pending
- the `fulcrum` key and the door address are on the host through the secrets path, never written to the repository or printed
- owner decision on dossier revisions

#### Dependencies

- Blocks: Sprint 13, Sprint 14, Sprint 18
- Dependent on: Sprint 01, Sprint 02, Sprint 03, Sprint 10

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
- J-RESEARCH-DELIVER
- remediation-ledger.md (CHG-001, CHG-010, CHG-018)

#### Capability Coverage

- CAP-DELIV-01: the whole chain for autonomous deliveries and its proof: local commit with outbox, `research_deliver`, invisible R2 staging, one D1 batch, confirmation stored in the outbox, every listed failure mode except the requested-delivery and cancel races (Sprint 13, Sprint 16).
- CAP-KEY-01: consumer: the Fulcrum key is resolved per call; its revocation surfaces as `KEY_REVOKED` naming the date while other clients keep working.
- CAP-EMBD-01: trigger: `research_deliver` commits embedding intent with the document.
- CAP-HOST-01: consumer only: the delivery client on the host reads its door address and the one `fulcrum` key through the secrets path. The router, launch-job and role-check hops are Sprint 03's, and a delivery landing once after a move is Sprint 18's.

---

### Sprint 12: The cockpit says when the hive was last heard from
<a id="sprint-12-the-cockpit-says-when-the-hive-was-last-heard-from"></a>

**Sequence:** 12
**Timeline:** Phase 12
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `trpc-planner` · `frontend-designer` · `mastra-planner` · `mcp-planner` · `nextjs-planner` · `shadcn-ai-elements-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With a hive that checked in once reporting 0 waiting deliveries and then finished 2 runs while it could not reach the archive, an operator reads `Fulcrum · disconnected · last heard from <the time of that check-in>` with `0 waiting as of that report` in the cockpit's status slot while `holo hive deliveries --json` on his machine prints `"waiting": 2`, and the slot reads `2 waiting` only after the hive's next accepted check-in.
**Entrypoint:** Web cockpit (`holocron-web`) — the shell status slot on `/library` and `/chats`, in the navigation rail on desktop and the mobile header at 390 px, read beside the operator CLI `holo hive status --json` and `holo hive deliveries --json` on the operator's machine. The cut-off leg runs on the hive lane's held world against a rehearsal cockpit. The never-connected, start and stop legs and first contact run on `https://docs.holocrnlib.com`.
**Before:** Read from HEAD 6cd51d9f2; not run. The cockpit shows no hive state: `appRouter` mounts only `device` and `documents` (`packages/web/server/trpc/routers/_app.ts:11-14`), so there is no `hive.status`. The desktop rail prints a hard-coded `holocron-01 · online` from `getShellData()` (`packages/web/app/(app)/layout.tsx:27-32`), and `MobileHeader` is mounted nowhere, so a 390 px cockpit has no status slot at all. `packages/platform/src/cli/holo.ts` has no `hive` case, so `holo hive status --json` is not a command. The door has no `hive_check_in` tool and nothing stores a check-in, because Fulcrum runs in-process inside the device backend.
**Demonstrates:** UC-HIVE-04

**Sizing (provisional):** ~14 items · ~21–34 pts — Fourteen items after dedupe. The web side is one read procedure, one query and one reworded slot with a first phone mount. The weight is the check-in contract, the hive loop and a held world that can cut the hive off. The standalone hive, its CLI and its lane are left out as landed in Sprint 03, and the `hive_reports` table as landed in Sprint 02.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Real-service gate (fleet): the 2 finished runs are real fleet runs under the standalone hive. A skipped fleet leaves this gate pending.
- Unnamed contract: the PRD names `hive.status` for the BFF but no archive read behind it. mcp-planner and cloudflare-workers-planner must name the tool or route before this sprint is committed.
- First contact needs the production cockpit on the archive, so Sprint 07's open items stand in front of this sprint. None is closed here.

#### Dependencies

- Blocks: Sprint 13
- Dependent on: Sprint 01, Sprint 02, Sprint 03, Sprint 07, Sprint 09

#### PRD Coverage

- 06-uc-hive.md
- UC-HIVE-04
- T-HIVE-013
- T-HIVE-014
- T-HIVE-015
- T-HIVE-016
- T-HIVE-017
- J-HIVE-STATUS
- CAP-CTRL-01
- 11-technical-requirements/00-planning-defaults.md
- 11-technical-requirements/03-data-schema.md
- 11-technical-requirements/04-api-design.md
- 11-technical-requirements/07-ui-infrastructure.md
- 11-technical-requirements/10-routing.md
- remediation-ledger.md

#### Capability Coverage

- CAP-CTRL-01: boundary contract: check-in interval and the 120-second disconnect threshold; the archive receipt time is the cockpit's clock; cockpit counts are the last report and local CLI counts are current while disconnected

---

### Sprint 13: A research request left at the archive is collected by the hive
<a id="sprint-13-a-research-request-left-at-the-archive-is-collected-by-the-hive"></a>

**Sequence:** 13
**Timeline:** Phase 13
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `mcp-planner` · `cloudflare-workers-planner` · `nextjs-planner` · `trpc-planner` · `shadcn-ai-elements-planner` · `frontend-designer`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With the hive stopped, an operator who asks for deep research on one named topic in `/chats` reads within 10 seconds a research card saying `waiting for Fulcrum · last heard from <time>`, and after `holo hive start` that same card is replaced by the delivered document's Library row, the run having finished on the local fleet.
**Entrypoint:** web cockpit `/chats` (PRD product surface 2); the same request is left by a real MCP client through `deep_research` at the agent door (surface 3), and the hive is started with `holo hive start` (surface 4)
**Before:** Typing in `/chats` does nothing: `sendMessage`, `stopStream`, `runSlashCommand` and `cancelResearchRun` are empty `TODO(data-wiring)` Server Actions (`packages/web/app/(app)/chats/actions.ts`), `getConversation` returns no messages, there is no `chat` or `research` router, and `ResearchCardStatus` is `dispatched | stalled | cancelled | finished` with no waiting state. At the device door `deep_research` starts a workflow inside the origin process (`executor.ts` → `kickoffResearch`) and returns no `hiveLastSeen`; no claim tool and no hive claim loop exist.
**Demonstrates:** UC-RSCH-01

**Sizing (provisional):** ~22 items · ~68–110 pts — Twenty-two items across six implementers. Three things that do not exist today meet here: the hive's claim-and-run loop with Mastra workflows, the first Mastra code in the Worker, and the first chat backend the cockpit has had. The nextjs lens notes comparable chat sketches promoted at about four times their band.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- real-service gate: Anthropic provider — T-RSCH-001 needs a real `deep_research` dispatch from Chats; a recorded reply does not pass
- real-service gate: fleet — T-RSCH-004 needs the collected request to finish on the real fleet
- deployed size limits — the Mastra bundle must fit the 10 MB Worker cap, or the `holocron-mastra` Worker split is taken
- owner ruling before promotion: web-client sprints 15 to 20 plan the chat loop inside the BFF with the AI SDK; this PRD puts the chat agent in the archive Worker. One plan must own `chat` send.

#### Dependencies

- Blocks: Sprint 16
- Dependent on: Sprint 02, Sprint 11, Sprint 12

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
- CAP-DELIV-01
- CAP-CTRL-01
- 11-technical-requirements/04-api-design.md
- 11-technical-requirements/00-planning-defaults.md
- 11-technical-requirements/02-system-components.md
- 11-technical-requirements/06-external-dependencies.md
- 11-technical-requirements/07-ui-infrastructure.md
- 11-technical-requirements/08-technical-risks.md (risks 4, 6, 9, 11, 12, 14)
- 11-technical-requirements/10-routing.md (chats)
- J-RESEARCH-START
- J-COCKPIT-CHAT
- remediation-ledger.md (CHG-001, CHG-014)

#### Capability Coverage

- CAP-DELIV-01: requested form: `requestId` plus claim generation; visibility, confirmation and the request's terminal transition commit together; a stale generation is rejected; a later generation after a terminal request reads already delivered.
- CAP-CTRL-01: consumer of the check-in loop from Sprint 12: lease renewal on check-in and the busy state at capacity.

---

### Sprint 14: Mobile Sync Is Retired
<a id="sprint-14-mobile-sync-retired"></a>

**Sequence:** 14
**Timeline:** Phase 14
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `cloudflare-workers-planner` · `mastra-planner` · `mcp-planner`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With the sync service stopped and recorded on the cutover checklist, replaying `HOLO_KEY_RN` at mcp.holocrnlib.com is refused `KEY_UNKNOWN` naming the mobile key and its deprecation date, while a search, a share, an agent-door save and a Fulcrum delivery with a terminal-agent key all succeed with zero-cache and the zero_pub path switched off.
**Entrypoint:** Agent door `mcp.holocrnlib.com/mcp` called with the retired mobile key and with a terminal-agent key (PRD surface 3), and the operator CLI cutover checklist (surface 4).
**Before:** zero-cache and the sync service run on the device, and `HOLO_KEY_RN` resolves to scope `rn` in `scoped-key.ts` and opens `/api/*` and `/blobs/*`. At the cloud door the same key gets the generic unknown-key refusal, with no name and no date. Nothing records a sync shutdown.
**Demonstrates:** UC-RETR-03

**Sizing (provisional):** ~3 items · ~8–13 pts — one named refusal plus one service removal and one independence run; the three lenses agree on the same three items, and no new storage is needed

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- Real-service gates: the independence run needs a real Fulcrum delivery, so the fleet and R2/D1 gates from Sprint 11 stay open until they pass.

#### Dependencies

- Blocks: Sprint 17
- Dependent on: Sprint 07, Sprint 08, Sprint 11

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

#### Capability Coverage

- CAP-KEY-01: Failure mode: a retired key answers KEY_UNKNOWN naming the mobile deprecation date; the device half removes the `rn` scope and the sync path.

---

### Sprint 15: Dead workloads retired, not ported
<a id="sprint-15-dead-workloads-retired-not-ported"></a>

**Sequence:** 15
**Timeline:** Phase 15
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `mcp-planner` · `frontend-designer`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** With the hive on `HOLO_HIVE_HOST`, whose `holo hive status --json` lists seven mission templates and 16 registered jobs when this sprint begins, the same command on the operator's machine lists `evidence-research` as the only mission template and none of the nine retired workloads or the jobs `voice-session-timeout`, `toolcall-timeout` and `audio-transcript-job-processor` among its registered jobs, beside a non-zero 24-hour run count for `research-embedding-backfill`.
**Entrypoint:** operator CLI `holo hive status --json`, run on the operator's machine and acting on the host named by `HOLO_HIVE_HOST` (PRD product surface 4). The device's job rate is a test step, read through the migration runner's scheduler check.
**Before:** Observed 2026-11-02 at HEAD 8a9c25e23: `./bin/holo hive status --json` prints `unknown command: hive` and exits 2. `queue/jobs-registry.ts` names all 16 jobs and `mission/templates/ensure-system.ts` registers seven mission templates, including assimilate, business-report, shop, subscriptions, toolbelt and whatsnew. On the device, five minutes of `job_runs` held `voice-session-timeout` 703, `toolcall-timeout` 702 and `audio-transcript-job-processor` 696, about 8,400 an hour each. At this sprint's position the intent is: the hive on its host fires none of them because of Sprint 03's allowlist, yet `holo hive status --json` lists seven mission templates and 16 registered jobs, because the code still carries them.
**Demonstrates:** UC-RETR-01

**Sizing (provisional):** ~5 items · ~10–18 pts — Mostly deletion plus one read-only counter. The device install is gone, because Sprint 03 already put the hive on its host. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/proposals/fusion.mastra-planner.json`.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- scheduler identification must already be closed (it is an item of Sprint 04)

#### Dependencies

- Blocks: Sprint 17
- Dependent on: Sprint 02, Sprint 03, Sprint 07

#### PRD Coverage

- 09-uc-retr.md
- UC-RETR-01
- T-RETR-001
- T-RETR-002
- T-RETR-003
- 11-technical-requirements/00-planning-defaults.md (Local first-contact commands; Inference host)
- 11-technical-requirements/02-system-components.md (the cut line)
- 11-technical-requirements/03-data-schema.md (retired tables)
- 11-technical-requirements/08-technical-risks.md (risk 15)
- J-DECOMMISSION

#### Capability Coverage

- None: this sprint owns no capability-chain segment.

---

### Sprint 16: Check a run's progress and cancel it
<a id="sprint-16-check-a-runs-progress-and-cancel-it"></a>

**Sequence:** 16
**Timeline:** Phase 16
**Status:** 🔵 Planned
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

**Sizing (provisional):** ~17 items · ~36–58 pts — Fifteen items on rows, a card and a check-in loop that Sprint 12 and Sprint 13 already built; the costly part is the at-capacity drill on the real fleet. Up 2-3 points from 34-55 for one reason map and the failed card's wording. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/proposals/frontend-designer.json`.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- real-service gate: fleet. The proof is a real standalone Fulcrum at full capacity, then the same cancel with the test archive endpoint down.

#### Dependencies

- Blocks: None
- Dependent on: Sprint 13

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
- FLOW-RSCH02-cancel-at-capacity
- FLOW-RSCH02-cancel-pending-archive-down
- remediation-ledger.md (CHG-002)

#### Capability Coverage

- CAP-CTRL-01: the whole chain and its proof: queued cancel terminal in one write; running cancel latched as `cancel_requested`; the check-in at capacity returns the pending cancel; the stopped acknowledgement is the only write to `cancelled`; pending cancellation is reported honestly while the archive is unreachable.
- CAP-DELIV-01: failure mode: a cancel racing a delivery yields exactly one terminal outcome.
- CAP-HOST-01: failure modes as a person reads them on the card and at the door: a role missing from the pool, a stopped router, and a model server refusing for memory.

---

### Sprint 17: The old system is switched off on purpose
<a id="sprint-17-the-old-system-is-switched-off-on-purpose"></a>

**Sequence:** 17
**Timeline:** Phase 17
**Status:** 🔵 Planned
**Fidelity:** provisional
**Proposed by:** `mastra-planner` · `cloudflare-workers-planner` · `nextjs-planner` · `trpc-planner` · `frontend-designer`
**Milestone:** —
**Branch:** `—`
**PR:** —

#### Human Testing Gate

**Gate:** After the keep-until date printed at the finish line has passed, the operator runs the migration runner's finish command and finds `https://origin-docs.holocrnlib.com` answering nothing while a share link sent before the split still returns `200` with its document's own heading at the same `https://docs.holocrnlib.com/d/<token>` address, the runner recording the old services stopped, the device's database switched off whole, and their leftovers removed as a deliberate shutdown.
**Entrypoint:** operator CLI: the migration runner's status and finish commands (proposed `holo migrate status`, `holo migrate finish`; PRD product surface 4), with the public reader `/d/<token>` on `docs.holocrnlib.com` as the still-serving observable (surface 1)
**Before:** Observed 2026-11-02 at HEAD 8a9c25e23: `./bin/holo migrate finish` prints `unknown command: migrate` and exits 2, and nothing states a keep-until date. `https://origin-docs.holocrnlib.com` is production's only origin: `packages/web/wrangler.jsonc` binds `ORIGIN_BASE_URL` to it. `packages/docs-reader` keeps its route claim on `docs.holocrnlib.com`. The device runs 14 containers, including the origin, scheduler, edge, zero-cache, the Langfuse stack, the router and the production Postgres, whose `holocron` database is 112 GB, and nothing records any of them as stopped on purpose.
**Demonstrates:** UC-MIGR-04

**Sizing (provisional):** ~9 items · ~18–29 pts — Was 21-34. The irreversible shrink and its re-verification leave, about 5 points, which gives 16-29. The last-rows check and the host-still-answers check add about 2 at the low end. The 30-day window is calendar time, not effort. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/proposals/fusion.mastra-planner.json`.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- real-service gate: the restored-snapshot rollback rehearsal must be green before the switch (hoisted to Sprint 07)
- the Fulcrum survivor proof from Sprint 03, on the host's fresh database, must be green before the device's database is switched off
- a backup of the hive's database must exist and have restored before the device's database is switched off, because the host then holds the only live copy of the research trail (risk 27; Sprint 03 builds it)
- the device's survivor tables must hold no row newer than the watermark Sprint 03 recorded, or those rows must be copied first
- calendar: the keep-until date, 30 days after the finish line

#### Dependencies

- Blocks: None
- Dependent on: Sprint 03, Sprint 07, Sprint 14, Sprint 15

#### PRD Coverage

- 08-uc-migr.md
- UC-MIGR-04
- T-MIGR-014
- T-MIGR-015
- T-MIGR-016
- T-MIGR-017
- CAP-CUT-01
- CAP-MIGR-01
- 11-technical-requirements/00-planning-defaults.md (Lossless rollback; Fulcrum survivor)
- 11-technical-requirements/02-system-components.md (dies as leftovers; device router retired)
- 11-technical-requirements/03-data-schema.md
- 11-technical-requirements/04-api-design.md (Web BFF surface: retires)
- 11-technical-requirements/05-architecture-diagram.md (retired; not in path)
- 11-technical-requirements/06-external-dependencies.md (retired with this PRD)
- 11-technical-requirements/08-technical-risks.md (risk 27: host database backup)
- J-MIGRATION-WATCH
- remediation-ledger.md (CHG-005)

#### Capability Coverage

- CAP-CUT-01: end of the 30-day rollback window: the fallback is retired only after the window, and the device's database is switched off whole, not shrunk, only after the survivor proof and a restored host backup. The journal, pause, reconcile and authority-change hops are hoisted to Sprint 07.
- CAP-MIGR-01: the finish line: the one-shot runner and the migration ETL are deleted after the move ends.

---

### Sprint 18: Fulcrum moves to another machine by changing one setting
<a id="sprint-18-fulcrum-moves-to-another-machine-by-changing-one-setting"></a>

**Sequence:** 18
**Timeline:** Phase 18
**Status:** 🔵 Planned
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

**Sizing (provisional):** ~5 items · ~13–21 pts — Five small items. Sprint 03 already made the code role-only, so the weight is preparing one machine and two proofs on real machines, including the landing proof that would otherwise sit in Sprint 11. The item list is staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/proposals/fusion.mastra-planner.json`.

> Test steps and the task table are authored when this sprint becomes next
> (`/kb-sprint-tasks-plan`), against the codebase as it is then. See
> [`~/Projects/brain/docs/COMMIT-HORIZON.md`](~/Projects/brain/docs/COMMIT-HORIZON.md).

#### Open Prerequisites

- real-service gate: fleet. T-HIVE-019 and T-HIVE-020 run on the real minis, and a skipped fleet leaves them pending.
- `inference2` must be prepared once with Postgres 18, pgvector, Bun and a boot-time login. The move rule names no preparation step, so this plan counts it as machine preparation, not Holocron configuration.
- the new host also needs the `fulcrum` key and the door address. Default: copy them with the database as secrets and never issue a second key, so `writer` stays `fulcrum`.
- scope: the owner placed actually moving hosts and adding machines outside this initiative, so these are proofs. The hive returns to `inference1`, and the add-machine proof uses a scratch fleet document and a spare router port so other agent loops keep their pool.
- the outage comes from a loopback proxy on each host, the kind Sprint 11 already uses, so the door address setting never changes; restoring a dead address on `inference2` would be a second configuration change and T-HIVE-019 would fail on its own drill (mcp-planner).

#### Dependencies

- Blocks: None
- Dependent on: Sprint 03, Sprint 11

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
