---
sequence: 2
timeline: Phase 2
prd: ../..
planned_from_roadmap_sha: 09a01617174763b99cdfa21c9d98a3fe02f9841bdbbb40de1677cdaa362a8f4c
planned_from_source_sha: 4092b9c0683c56d30380d4c84146560577c88277
source_kind: git-head
planned_at: 2026-11-02T17:45:51Z
integration_schedule:
  version: "1"
---

# Sprint 2: Every tool name an agent knew still answers at the cloud door


**Proposed by:** `mcp-planner` (7 tasks) · `cloudflare-workers-planner` (2 tasks) · `mastra-planner` (consulted; no task)

## Human Testing Gate

**Gate:** With one document saved through the cloud door, a terminal agent that calls each of the 49 pre-split tool names there gets a working result in the pre-split shape, a stated answer that the tool moved to `hybrid_search`, or a stated `TOOL_RETIRED` answer, and `hybrid_search` returns the saved document for a query that shares no word with it.
**Entrypoint:** Agent door, called by a real MCP client with a named client key (the cloud archive door at its preview address, before the switch)
**Before:** Observed at HEAD 4092b9c0683c56d30380d4c84146560577c88277, with Sprint 01 still landing. `packages/archive` now exists on `main`, but the preview door is not built yet: a `tools/list` POST to `https://holocron-archive-preview.justin-d51.workers.dev/mcp` with an invented key answers HTTP `501` and `{"error":"door_not_built"}`, because its last deploy, at 2026-11-02T10:50:40Z, still runs the scaffold, so none of the 49 names answers there. The door code at this HEAD, run in memory with the official SDK client and no database, lists 2 tools, `get_document` and `store_document`, and answers `MCP error -32602: Tool <name> not found` for `hybrid_search`, `update_document`, `search_vector`, `deep_research`, `search_research` and `add_subscription`. The device gateway, run the same way, still lists all 49 names, the retired workloads included, and its `search_vector` takes `embedding` and `limit` with no space id. `wrangler vectorize list` shows one index, `sidequest-similar` at 768 dimensions, and no 1024-d index. When Sprint 01 finishes as its task files state, `tools/list` names seven tools and those same names still answer `Tool <name> not found`.
**Demonstrates:** UC-RETR-02

**Owner questions (answer before START):** Is the Cloudflare account on Workers Paid, and may Sprint 2 create the preview index at 1024 dimensions, cosine? — answered: yes, on 2026-11-02, needed by EMB-001, EMB-002, TOOL-002, TOOL-003, TOOL-004, TOOL-007; Should `assimilate_creator`, `get_creator_transcripts` and `regenerate_transcript` retire? — answered: yes, all three, needed by TOOL-001; Accept that the tail of a 2048-character passage past the model's limit is not embedded, or shrink passages? — answered: accept for now, Sprint 04 can revisit at the re-embed, needed by EMB-002.

## Human Test Deliverable

**Test Steps:** *(43 — each runnable by a stranger verbatim; step 43 is first contact)*

<!-- TESTING-GATE-START -->
- [ ] 1. Run `export RUN=$(date +%H%M%S)` and then `holo clients issue s2-agent-$RUN --scopes archive:read,archive:write,share:manage,research:request --env preview` — exits 0 and prints one `door:` line ending in `/mcp` and exactly one `secret:` line; keep them with `export DOOR=<the door value>` and `export KEY_A=<the secret value>`.   `exercises: TOOL-007`
- [ ] 2. Run `holo clients issue s2-editor-$RUN --scopes archive:read,archive:write --env preview` — prints exactly one `secret:` line; keep it with `export KEY_E=<the secret value>`.   `exercises: TOOL-002`
- [ ] 3. Run `holo clients issue s2-reader-$RUN --scopes archive:read --env preview` — prints exactly one `secret:` line; keep it with `export KEY_R=<the secret value>`.   `exercises: TOOL-001`
- [ ] 4. Run `pnpm -s -C packages/archive exec wrangler vectorize get holocron-archive-passages-preview` from the repository root — the table's one row names `holocron-archive-passages-preview`, dimensions `1024` and metric `cosine`: the size and metric that can never change once the index exists.   `exercises: EMB-001`
- [ ] 5. Run `pnpm -s -C packages/archive exec wrangler vectorize list-metadata-index holocron-archive-passages-preview` from the repository root — the output names `category`, `research_type` and `status`, and does not name `is_public`.   `exercises: EMB-001`
- [ ] 6. Run `door() { npx -y @modelcontextprotocol/inspector@2.2.0 --cli "$DOOR" --transport http --header "Authorization: Bearer $1" --method "${@:2}"; }` and then `door $KEY_A tools/call --tool-name store_document --tool-arg title=Gate-$RUN-heliograph --tool-arg content="The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zq$RUN."` — the result names a `documentId`, the title `Gate-<RUN>-heliograph` and an `embeddingStatus` of `pending`; keep the id with `export DOC=<the documentId value>`.   `exercises: TOOL-007, TOOL-002, EMB-001, EMB-002`
- [ ] 7. Run `door $KEY_R tools/list | python3 -c 'import json,sys; n=[t["name"] for t in json.load(sys.stdin)["tools"]]; print(len(n), "research_deliver" in n, "hybrid_search" in n, "add_subscription" in n, "delete_document" in n, "search" in n)'` — prints `50 True True True False False`: the 49 pre-split names plus `research_deliver`, with neither `delete_document` nor an alias listed.   `exercises: TOOL-001, TOOL-002, TOOL-003, TOOL-004, TOOL-005, TOOL-006, TOOL-007`
- [ ] 8. Run `door $KEY_R tools/call --tool-name get_document --tool-arg documentId=$DOC` — `structuredContent` holds `documentId` equal to `$DOC`, the title `Gate-<RUN>-heliograph`, the Cape Sorrel sentence as `content`, and `writer` `s2-agent-<RUN>`.   `exercises: TOOL-002`
- [ ] 9. Run `door $KEY_R tools/call --tool-name list_documents --tool-arg limit=5` — `structuredContent` holds `documents`, `totalCount` of at least 1, `facets` with the arrays `category`, `researchType` and `status`, and a first row whose `id` equals `$DOC`.   `exercises: TOOL-002`
- [ ] 10. Run `door $KEY_R tools/call --tool-name search_fts --tool-arg query=zq$RUN` — `totalResults` is 1 and the one row's `_id` equals `$DOC`.   `exercises: TOOL-002`
- [ ] 11. Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query=zq$RUN --tool-arg limit=50` — `searchMethod` is `hybrid`, one row's `content` contains `zq<RUN>` with a numeric `score` and its `title` reads `Gate-<RUN>-heliograph`, and no row has a `documentId`, `passage_id` or `rrf_score` key; keep that row's `_id`, the passage id, with `export PASSAGE=<the _id value>`.   `exercises: TOOL-003, TOOL-002, EMB-002`
- [ ] 12. Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query=zq$RUN --tool-arg scope=documents --tool-arg limit=50` — one row has `documentId` and `_id` both equal to `$DOC`, the title `Gate-<RUN>-heliograph`, `isPublic` false, an `updatedAt` string and no `category` key, because that column is empty; `facets` holds the arrays `category`, `researchType` and `status`.   `exercises: TOOL-003, TOOL-002, EMB-002`
- [ ] 13. Run `rpc() { curl -s -X POST "$DOOR" -H "Authorization: Bearer $1" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$2\",\"arguments\":$3}}"; }` and then `for a in search search_knowledge_base; do rpc $KEY_R $a '{"query":"zq'$RUN'","limit":50}'; echo; done` — each of the 2 answers contains `zq<RUN>` and `hybrid`, and neither contains `not found`.   `exercises: TOOL-003, EMB-002`
- [ ] 14. Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query=zq$RUN --tool-arg scope=documents --tool-arg 'filters={"category":"category-no-document-carries"}'` — `totalResults` is 0, `results` is empty, and `facets` is present.   `exercises: TOOL-003, EMB-001`
- [ ] 15. Run `door $KEY_A tools/call --tool-name store_document --tool-arg title=Gate-$RUN-sourdough --tool-arg content="Feed a sourdough starter twice a day with equal weights of flour and water. Marker zb$RUN."` — the result names a second `documentId`; keep it with `export DECOY=<the documentId value>`. This document exists only so the next steps can compare rank: search by meaning returns every document it holds, so finding one proves nothing alone.   `exercises: TOOL-003, EMB-001`
- [ ] 16. Run `door $KEY_R tools/call --tool-name search_fts --tool-arg query="signalling across long distances with reflected sunlight"` — `totalResults` is 0: no document holds all of those words together, so a keyword match cannot be what finds the saved document.   `exercises: TOOL-003`
- [ ] 17. Run `door $KEY_R tools/call --tool-name get_document --tool-arg documentId=$DOC | python3 -c 'import json,re,sys; d=json.load(sys.stdin)["structuredContent"]; w=lambda t:set(re.findall(r"[a-z0-9]+",t.lower())); print(sorted(w(d["title"]+" "+d["content"]) & w("signalling across long distances with reflected sunlight")))'` — prints `[]`: the query shares no word with the saved title or body.   `exercises: TOOL-003`
- [ ] 18. Run `for i in $(seq 1 20); do door $KEY_R tools/call --tool-name hybrid_search --tool-arg query="signalling across long distances with reflected sunlight" --tool-arg scope=documents --tool-arg limit=100 | python3 -c 'import json,sys; ids=[r.get("documentId") for r in json.load(sys.stdin)["structuredContent"]["results"]]; sys.exit(0 if sys.argv[1] in ids and sys.argv[2] in ids and ids.index(sys.argv[1])<ids.index(sys.argv[2]) else 1)' "$DOC" "$DECOY" && { echo found; break; }; sleep 15; done` — prints `found` within the 20 tries (5 minutes): `hybrid_search` returned the saved document for a query that shares no word with it, ranked above the sourdough document.   `exercises: TOOL-003, EMB-001, EMB-002`
- [ ] 19. Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query="bread fermentation using wild yeast" --tool-arg scope=documents --tool-arg limit=100 | python3 -c 'import json,sys; ids=[r.get("documentId") for r in json.load(sys.stdin)["structuredContent"]["results"]]; print(ids.index(sys.argv[1])<ids.index(sys.argv[2]))' "$DECOY" "$DOC"` — prints `True`: for a query about bread the sourdough document ranks above the saved one, so the order comes from meaning.   `exercises: TOOL-003, EMB-001, EMB-002`
- [ ] 20. Run `door $KEY_R tools/call --tool-name search_vector --tool-arg 'embedding=[0.1,0.2,0.3]'` — `isError` is true with code `EMBEDDING_SPACE_MISMATCH`, and the message names the live space `cf-bge-large-en-v1.5`.   `exercises: TOOL-004, EMB-002`
- [ ] 21. Run `export FOREIGN=$(python3 -c 'print([0.001]*1024)')` and then `door $KEY_R tools/call --tool-name search_vector --tool-arg "embedding=$FOREIGN" --tool-arg embeddingSpaceId=qwen3-embedding-1024` — `isError` is true with code `EMBEDDING_SPACE_MISMATCH`, naming `qwen3-embedding-1024`: a vector of the right length from another space is refused.   `exercises: TOOL-004`
- [ ] 22. Run `door $KEY_R tools/call --tool-name search_vector --tool-arg 'embedding=[0.1,0.2,0.3]' --tool-arg embeddingSpaceId=cf-bge-large-en-v1.5` — `isError` is true with code `EMBEDDING_DIMENSION_MISMATCH`, naming `1024` and `3`.   `exercises: TOOL-004, EMB-002`
- [ ] 23. Run `export VEC=$(pnpm -s -C packages/archive exec wrangler vectorize get-vectors holocron-archive-passages-preview --ids $PASSAGE | python3 -c 'import json,sys; t=sys.stdin.read(); print(json.dumps(json.loads(t[t.index("[\n"):])[0]["values"]))')` from the repository root and then `door $KEY_R tools/call --tool-name search_vector --tool-arg "embedding=$VEC" --tool-arg embeddingSpaceId=cf-bge-large-en-v1.5 --tool-arg limit=3` — the first row's `_id` equals `$PASSAGE`, its `title` reads `Document: Gate-<RUN>-heliograph | Passage 1/1`, its `content` contains `Cape Sorrel`, and its `score` is above 0.99.   `exercises: TOOL-004, TOOL-002, EMB-001, EMB-002`
- [ ] 24. Run `door $KEY_E tools/call --tool-name update_document --tool-arg documentId=$DOC --tool-arg title=Gate-$RUN-retitled` — `updated` is true, `embeddingStatus` is `complete`, `pendingEmbeddingCount` is 0 and `embeddingJobId` is null: a new title needs no new vectors.   `exercises: TOOL-002, EMB-002`
- [ ] 25. Run `door $KEY_E tools/call --tool-name update_document --tool-arg documentId=$DOC --tool-arg title=Gate-$RUN-edited --tool-arg content="An edited note about the relay. Marker zu$RUN."` — `documentId` equals `$DOC`, `updated` is true, `embeddingStatus` is `pending`, `pendingEmbeddingCount` is at least 1 and `embeddingJobId` is a string.   `exercises: TOOL-002, EMB-001`
- [ ] 26. Run `door $KEY_R tools/call --tool-name get_document --tool-arg documentId=$DOC` — the title reads `Gate-<RUN>-edited`, the content begins `An edited note`, and `writer` still reads `s2-agent-<RUN>`, not `s2-editor-<RUN>`.   `exercises: TOOL-002`
- [ ] 27. Run `for m in zq$RUN zu$RUN; do door $KEY_R tools/call --tool-name search_fts --tool-arg query=$m | python3 -c 'import json,sys; print(json.load(sys.stdin)["structuredContent"]["totalResults"])'; done` — prints `0` for the old marker, then `1` for the new one.   `exercises: TOOL-002`
- [ ] 28. Run `door $KEY_A tools/call --tool-name share_document --tool-arg documentId=$DOC` — `structuredContent` holds `documentId` equal to `$DOC`, `isPublic` true, a non-empty `shareToken`, and a `shareUrl` ending in `/d/` plus that token.   `exercises: TOOL-002`
- [ ] 29. Run `door $KEY_A tools/call --tool-name unshare_document --tool-arg documentId=$DOC` — `structuredContent` holds `documentId` equal to `$DOC` and `isPublic` false.   `exercises: TOOL-002`
- [ ] 30. Run `door $KEY_A tools/call --tool-name deep_research --tool-arg topic="How heliograph relays shaped colonial telegraph networks, run $RUN"` — the result holds a uuid `sessionId`, `status` `queued`, `mode` `depth`, `pollAfterMs` 1500, `estimatedMs` 120000 and `hiveLastSeen` null; keep the id with `export S1=<the sessionId value>`.   `exercises: TOOL-005, TOOL-002, EMB-001`
- [ ] 31. Run the same `door $KEY_A tools/call --tool-name deep_research --tool-arg topic="How heliograph relays shaped colonial telegraph networks, run $RUN"` again — `sessionId` equals `$S1` and `existing` is true: a retrying agent does not queue a second request.   `exercises: TOOL-005`
- [ ] 32. Run `door $KEY_A tools/call --tool-name deep_research_result --tool-arg sessionId=$S1` — `status` is `queued`, `terminal` is false, `mode` is `depth`, `progress.maxRounds` is 3, `nextPollAfterMs` is 1500 and `gate.reasonCode` is `in_progress`.   `exercises: TOOL-005, TOOL-002`
- [ ] 33. Run `door $KEY_A tools/call --tool-name quick_research --tool-arg topic="Cape Sorrel relay history $RUN"` — `status` is `queued`, `mode` is `quick`, `pollAfterMs` is 500 and `estimatedMs` is 180000; keep the id with `export S2=<the sessionId value>`.   `exercises: TOOL-005, TOOL-002`
- [ ] 34. Run `door $KEY_A tools/call --tool-name deep_research_control --tool-arg sessionId=$S2 --tool-arg action=steer --tool-arg note="prefer primary sources"` — `accepted` is true, `status` is `queued`, `replay` is false and `appliesAtRound` is 1.   `exercises: TOOL-006`
- [ ] 35. Run `door $KEY_A tools/call --tool-name deep_research_control --tool-arg sessionId=$S1 --tool-arg action=cancel` — `accepted` is true, `status` is `cancelled` and `replay` is false.   `exercises: TOOL-006, TOOL-002`
- [ ] 36. Run `door $KEY_A tools/call --tool-name deep_research_result --tool-arg sessionId=$S1` — `status` is `cancelled`, `terminal` is true, `stopReason` is `cancelled`, `partial` is true, `nextPollAfterMs` is 0 and `gate.reasonCode` is `cancelled`.   `exercises: TOOL-006`
- [ ] 37. Run `door $KEY_R tools/call --tool-name search_research --tool-arg query=heliograph` — `isError` is true with code `TOOL_MOVED`, and both the message and the action name `hybrid_search`.   `exercises: TOOL-001`
- [ ] 38. Run `door $KEY_R tools/call --tool-name get_research_session --tool-arg sessionId=$S1` — `isError` is true with code `TOOL_MOVED`; the action says to call `hybrid_search` with the session's topic, and names `deep_research_result` for a request left at this door.   `exercises: TOOL-001`
- [ ] 39. Run `for t in add_subscription remove_subscription list_subscriptions check_subscriptions get_subscription_content set_subscription_filter get_subscription_filters store_tool search_tools get_tool list_tools update_tool remove_tool shop_products get_shop_session get_shop_listings get_whats_new_report list_whats_new_reports start_assimilation approve_assimilation_plan reject_assimilation_plan get_assimilation_status cancel_assimilation steer_assimilation assimilate_creator get_creator_transcripts regenerate_transcript search_improvements get_improvement list_improvements add_improvement close_improvement set_improvement_status findRecommendations; do printf '%s ' "$t"; door $KEY_R tools/call --tool-name "$t" 2>/dev/null | python3 -c 'import json,sys; a=json.loads(json.load(sys.stdin)["content"][0]["text"]); print(a["code"], "will not return" in a["message"])'; done` — prints 34 lines, each reading `<tool name> TOOL_RETIRED True`: every retired name answers that it will not return, to a key that holds only `archive:read`.   `exercises: TOOL-001`
- [ ] 40. Run `for a in subscribe unsubscribe create_plan shop_search whats_new assimilate; do rpc $KEY_R $a '{}'; echo; done` — each of the 6 answers contains `TOOL_RETIRED` and `will not return`, and none contains `not found`.   `exercises: TOOL-001`
- [ ] 41. Run `door $KEY_R tools/call --tool-name add_subscription --tool-arg sourceType=youtube --tool-arg identifier=heliograph-$RUN` — `isError` is true with code `TOOL_RETIRED`, naming `add_subscription`: a real pre-split call gets the same answer, not `KEY_SCOPE_MISSING`.   `exercises: TOOL-001`
- [ ] 42. Run `rpc $KEY_R no_such_tool_$RUN '{}'` — the answer contains `Tool no_such_tool_<RUN> not found` and does not contain `TOOL_RETIRED`: only names that really existed answer as retired.   `exercises: TOOL-001`
- [ ] 43. First contact — in the terminal you used for step 3, on this Mac as it is, read the tool names your own agents are given today and ask the cloud door about each one. Nothing here writes: the cloud door is called with the read-only key, and no tool name is called with arguments. Run `export MINE=$(python3 -c 'import json,os;print(json.load(open(os.path.expanduser("~/.claude.json")))["mcpServers"]["holocron"]["url"])')`, then `export MYKEY=$(python3 -c 'import json,os;print(json.load(open(os.path.expanduser("~/.claude.json")))["mcpServers"]["holocron"]["headers"]["Authorization"].split()[1])')`, then `export NAMES=$(npx -y @modelcontextprotocol/inspector@2.2.0 --cli "$MINE" --transport http --header "Authorization: Bearer $MYKEY" --method tools/list | python3 -c 'import json,sys;print("\n".join(t["name"] for t in json.load(sys.stdin)["tools"]))')`, then `for t in $(echo "$NAMES"); do door $KEY_R tools/call --tool-name "$t" 2>&1 | python3 -c 'import sys;b=sys.stdin.read();print("not-found" if "tool_not_found" in b or "-32602: Tool" in b else "TOOL_RETIRED" if "TOOL_RETIRED" in b else "TOOL_MOVED" if "TOOL_MOVED" in b else "answers")'; done | sort | uniq -c`. Promise (UC-RETR-02): "Every tool name an agent could call before the split still works at the archive's door, answers where it went, or answers plainly that it is gone. Covers FR-29." You see three counts and no `not-found` line: 13 `answers`, 2 `TOOL_MOVED` and 34 `TOOL_RETIRED`. Every one of the 49 names the holocron server on this Mac gives your agents reaches the cloud door and gets a real answer. Your key is never printed.   `exercises: TOOL-001, TOOL-002, TOOL-007`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Type | Points | Wave |
|----|-------|-------|------|--------|------|
| EMB-001 | Provision the preview Vectorize index with metadata indexes, the AI and VECTORIZE bindings, the minute cron, and migration 0003 for embedding and research tables | cloudflare-workers-implementer | INFRA | 5 | A |
| TOOL-001 | A tool that moved or retired answers by name at the door | mcp-implementer | FEATURE | 3 | A |
| EMB-002 | Embed every saved document through a D1-owned retry worker, started at save time and by cron, and expose the query helpers the door compiles against | cloudflare-workers-implementer | FEATURE | 8 | B |
| TOOL-002 | Every surviving tool answers by its pre-split name in the pre-split shape, `update_document` included | mcp-implementer | FEATURE | 5 | B |
| TOOL-005 | `deep_research` and `quick_research` leave a request at the archive and `deep_research_result` reads it back | mcp-implementer | FEATURE | 3 | B |
| TOOL-003 | `hybrid_search` finds a saved document by meaning, in the pre-split shape, with its two aliases | mcp-implementer | FEATURE | 5 | C |
| TOOL-004 | `search_vector` queries a matching embedding space and refuses any other by name | mcp-implementer | FEATURE | 3 | C |
| TOOL-006 | `deep_research_control` cancels or steers a queued request at once | mcp-implementer | FEATURE | 3 | C |
| TOOL-007 | Deploy the full catalog to the preview door and pass reference flow 2 live, retired-tool leg included | mcp-implementer | FEATURE | 3 | D |
| FIX-GATE-23-1 | `search_vector` scores each row with the exact cosine of that row's own stored vector, so gate step 23 reads above 0.99 instead of 0.805 | mcp-implementer | FIX | 3 | D |

**Waves:** A(2) → B(3) → C(3) → D(2) — 4 waves over 10 tasks (≈2.5 at once)

**Dark tasks:** none

## Source Coverage

`09-uc-retr.md` · `UC-RETR-02` · `T-RETR-004` · `T-RETR-005` · `T-RETR-006` · `J-AGENT-ARCHIVE` · `04-api-design.md` · `03-data-schema.md` · `00-planning-defaults.md` · `CAP-EMBD-01` · `remediation-ledger.md`

## Capability Coverage

- **CAP-EMBD-01**: save to findable on the preview stack: intent committed with content, retry worker owns completion, a stale revision cannot replace current vectors, search_vector refuses a foreign or missing space by name; the production proof is Sprint 08 and the bulk re-embed is Sprint 04

## Blocks

Sprint 04, Sprint 08, Sprint 10, Sprint 11, Sprint 12, Sprint 13, Sprint 15

## Automated Functional Coverage

| Flow ID | Kind | Gate step(s) | Owner task/AC | Test file/function | Replay |
|---|---|---|---|---|---|
| FLOW-RETR02-moved-tool-answers-where | core | 37, 38 | TOOL-001/AC-1 | packages/archive/tests/sprint-02/door-tool-answers.test.ts :: FLOW-RETR02-moved-tool-answers-where | task |
| FLOW-RETR02-retired-tool-plain | edge | 39, 40, 41, 42 | TOOL-001/AC-2 | packages/archive/tests/sprint-02/door-tool-answers.test.ts :: FLOW-RETR02-retired-tool-plain | task |
| FLOW-RETR02-surviving-tools-same-name | core | 6, 7, 8, 9, 10, 11, 12, 23, 25, 28, 29, 30, 32, 33, 35 | TOOL-002/AC-1 | packages/archive/tests/sprint-02/door-surviving-tools.test.ts :: FLOW-RETR02-surviving-tools-same-name | task |

## Holdouts

| Repository | Boundary | selection_id | Selection digest | Exposure |
|---|---|---|---|---|
| holocron | task | `sel-6d8be09dcf3d644c` | `43401f9bdc27e46aebbe1a761a43b4768da8c9871c94c44d0f4ca04f8fca115a` | cooperative_unexposed |

Re-frozen 2026-11-03 after PRD v2.1.0 (commit `3c37a9bc8`) changed the bytes of one source file this pack binds. Same 12 cases; only that source digest changed. The old selection `sel-0543f498a39f8aeb` is kept beside the new one in the pack directory as `selection.superseded-sel-0543f498a39f8aeb.json`.

Sprint slug: `sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`. Mode: shadow. Scope: task boundary (the journey this sprint touches completes in a later sprint). Authored from the PRD's approved text and this sprint's holdout scenarios; no promise map.

Selected obligations (each has one positive, targeted-negative, preserve and alternative-valid case, 12 cases in all):

- `UC-RETR-02-every-name-answers`: Each pre-split tool name gets one clear outcome at the door: it works, it names where it went, or it says plainly that it is retired. The outcome matches the owner's retirement decisions, including the 2026-11-02 ruling that retires assimilate_creator, get_creator_transcripts and regenerate_transcript.
  - Preserve: Names that were never in the catalog are not answered as retired.
  - Preserve: Calling retired and moved names leaves saved documents unchanged.
  - Preserve: Surviving document tools keep working after retired names are called.
- `UC-RETR-02-surviving-shape-unchanged`: Each surviving tool answers under its pre-split name with its pre-split input and result shape. Responses gain additive fields only. search_vector keeps its name and gains its documented required input.
  - Preserve: Inputs the pre-split schemas refused stay refused and store nothing.
  - Preserve: Working on one document leaves other documents unchanged.
  - Preserve: Additive response fields remain allowed.
- `UC-RETR-02-retired-answer-changes-nothing`: Repeated calls to a retired tool keep giving one stated answer and leave the archive as it was.
  - Preserve: Saved documents stay unchanged when a retired tool is called with their ids.
  - Preserve: A name that never existed is not answered as retired, however often it is called.

Deferred obligations: none. The evaluator pack stays outside this repository.

## Sprint 01 tests this sprint changes

These Sprint 01 tests do not all exist yet, so they cannot enter a task's write boundary at planning time. Once Sprint 01 has landed, refresh the named tasks with `/kb-sprint-tasks-plan <ROADMAP> --sprint 2 --only <ids> --overwrite` before this sprint starts.

- TOOL-001, TOOL-002, TOOL-003, TOOL-004, TOOL-005, TOOL-006: DOOR-018 `tests/sprint-01/door018-reference-flow.e2e.test.ts` `DOOR-018-REFERENCE-FLOW`: `tools/list` names exactly 7 tools becomes 50 names on any door carrying this sprint.
- TOOL-001, TOOL-002, TOOL-003, TOOL-004, TOOL-005, TOOL-006: DOOR-005 `packages/archive/tests/sprint-01/door-auth.test.ts` `DOOR-005-UNKNOWN-KEY`: line 120 compares the admitted `tools/list` with an exact list of names, `get_document` and `store_document` today: that list becomes the 50 names on any door carrying this sprint.
- TOOL-001, TOOL-002, TOOL-003, TOOL-004, TOOL-005, TOOL-006: DOOR-006 `tests/sprint-01/door-admission.test.ts` `DOOR-006-RESERVED-REFUSAL`: available tools reach exactly seven and internal SDK registrations eight. Those counts become 50 available names and 59 registrations (50, plus `delete_document`, plus 8 aliases). `delete_document` stays absent, and the refusal is unchanged.
- TOOL-001: DOOR-006 `door-admission.test.ts` `DOOR-006-TOOLS-LIST-STABLE`: if it derives the expected names from the executable catalog alone, it must add the 36 dead names. I checked its other oracles: no name of the 49 contains `client`, `key`, `issue` or `revoke`, and every dead name carries a boolean `readOnlyHint`.
- TOOL-001: DOOR-006 `DOOR-006-RESERVED-REFUSAL` unknown-name case: its unrelated name must not be one of the 42 dead names or 2 aliases.
- TOOL-003, TOOL-004: DOOR-011 `door-search.test.ts` and its check `grep -c -e hybrid_search -e search_vector packages/archive/src/door/catalog.ts` prints 0: both stop being true when these rows land.
- TOOL-002, TOOL-003, TOOL-004, TOOL-005, TOOL-006: DOOR-014 `door-deliver.test.ts`: the catalog holds seven tools, if the test asserts that count.
- TOOL-002: any Sprint 01 test that deep-compares a listed definition, if Sprint 01's rows list no output schema and TOOL-002 adds it. That now includes `store_document`, listed as the pre-split schema plus optional `writer`.
- TOOL-002: DOOR-010 `tests/sprint-01/door-documents.test.ts` `DOOR-010-SAVE-READ-WRITER`, if it counts exactly 14 keys on a `get_document` hit: the hit now has 16, with `data_plane` and `source`. Its task file names at least the 13 keys plus `writer`, so I expect no change, and I found no exact count of a hit's keys in any Sprint 01 task file.
- TOOL-002: DOOR-012 `door-share.test.ts`, only if it asserts `updatedAt` stays put, because share and unshare move `updated_at` if DOOR-012 does not.
- Human steps, for anyone re-running Sprint 01's gate after this sprint: step 31 (exactly seven names), step 34 (the seven tool names), and step 8, whose "one added key, `writer`" no longer lists every key on the hit.
Whether each named assertion exists in code can only be confirmed once Sprint 01 has landed.

## Task Detail Files

Generated by /kb-sprint-tasks-plan on 2026-11-02T17:45:51Z

- TASK-EMB-001.md
- TASK-TOOL-001.md
- TASK-EMB-002.md
- TASK-TOOL-002.md
- TASK-TOOL-005.md
- TASK-TOOL-003.md
- TASK-TOOL-004.md
- TASK-TOOL-006.md
- TASK-TOOL-007.md
- TASK-FIX-GATE-23-1.md
