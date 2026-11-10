# Gate Results: sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door

## ✅ VERIFIED — recomputed pass == claimed pass; 43/43 recomputed; 0 discrepancies

proof: `gate-verification.json`

**Date:** 2026-11-08 · **Candidate:** `8fe31ee84211ae64a6c54f077b518e66fb86f9aa` (clean) · **Environment:** this Mac, one persistent tmux session, deployed preview door `https://holocron-archive-preview.justin-d51.workers.dev/mcp` (Worker deployed from this trunk)
**UI driver:** none (every step is terminal or api) · **Blind judge:** a fresh agent whose whole input was the run directory (`blind: true`)

## What this means for you

The cloud door keeps every promise this sprint made. All 43 checks passed on one build: a named key opens the door, the meaning search finds a saved document it shares no word with, and every tool name your agents already knew still answers — 13 answer, 2 say where they moved, 34 say plainly they are retired, and none comes back "not found". Search by a passage's own vector returns that passage first at score 1.0.

## First contact — ✅ pass

Command: `python3 -c 'import json,os;print(json.load(open(os.path.expanduser("~/.claude.json")))["mcpServers"]["holocron"]["url"])'` then the inspector `tools/list`, then every name asked at the cloud door with the read-only key.
Machine: `justinrich@laptop.lan`, HOME=`/Users/justinrich`, no HOME override, no sandbox, nothing written.
Promise (UC-RETR-02): "Every tool name an agent could call before the split still works at the archive's door, answers where it went, or answers plainly that it is gone. Covers FR-29."
Observed: 49 names from the local server; at the cloud door 13 `answers`, 2 `TOOL_MOVED`, 34 `TOOL_RETIRED`, and no `not-found` line.

## Summary

| Outcome | Count |
|---|---|
| Steps planned | 43 |
| Steps driven | 43 |
| Passed | 43 |
| Failed | 0 |
| Not driven | 0 |

## Per-step results

| # | Step | Type | Result | Pane capture |
|---|---|---|---|---|
| 1 | Run `export RUN=$(date +%H%M%S)` and then `holo clients issue s2-agent-$RUN --sc | terminal | ✅ pass | `step-S1-1.pane.txt` |
| 2 | Run `holo clients issue s2-editor-$RUN --scopes archive:read,archive:write --env | terminal | ✅ pass | `step-S2-1.pane.txt` |
| 3 | Run `holo clients issue s2-reader-$RUN --scopes archive:read --env preview` — pr | terminal | ✅ pass | `step-S3-1.pane.txt` |
| 4 | Run `pnpm -s -C packages/archive exec wrangler vectorize get holocron-archive-pa | terminal | ✅ pass | `step-S4-1.pane.txt` |
| 5 | Run `pnpm -s -C packages/archive exec wrangler vectorize list-metadata-index hol | terminal | ✅ pass | `step-S5-1.pane.txt` |
| 6 | Run `door() { npx -y @modelcontextprotocol/inspector@2.2.0 --cli "$DOOR" --trans | terminal | ✅ pass | `step-S6-1.pane.txt` |
| 7 | Run `door $KEY_R tools/list \| python3 -c 'import json,sys; n=[t["name"] for t in | terminal | ✅ pass | `step-S7-1.pane.txt` |
| 8 | Run `door $KEY_R tools/call --tool-name get_document --tool-arg documentId=$DOC` | terminal | ✅ pass | `step-S8-1.pane.txt` |
| 9 | Run `door $KEY_R tools/call --tool-name list_documents --tool-arg limit=5` — `st | terminal | ✅ pass | `step-S9-1.pane.txt` |
| 10 | Run `door $KEY_R tools/call --tool-name search_fts --tool-arg query=zq$RUN` — `t | terminal | ✅ pass | `step-S10-1.pane.txt` |
| 11 | Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query=zq$RUN -- | terminal | ✅ pass | `step-S11-1.pane.txt` |
| 12 | Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query=zq$RUN -- | terminal | ✅ pass | `step-S12-1.pane.txt` |
| 13 | Run `rpc() { curl -s -X POST "$DOOR" -H "Authorization: Bearer $1" -H 'content-t | terminal | ✅ pass | `step-S13-1.pane.txt` |
| 14 | Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query=zq$RUN -- | terminal | ✅ pass | `step-S14-1.pane.txt` |
| 15 | Run `door $KEY_A tools/call --tool-name store_document --tool-arg title=Gate-$RU | terminal | ✅ pass | `step-S15-1.pane.txt` |
| 16 | Run `door $KEY_R tools/call --tool-name search_fts --tool-arg query="signalling  | terminal | ✅ pass | `step-S16-1.pane.txt` |
| 17 | Run `door $KEY_R tools/call --tool-name get_document --tool-arg documentId=$DOC  | terminal | ✅ pass | `step-S17-1.pane.txt` |
| 18 | Run `for i in $(seq 1 20); do door $KEY_R tools/call --tool-name hybrid_search - | terminal | ✅ pass | `step-S18-1.pane.txt` |
| 19 | Run `door $KEY_R tools/call --tool-name hybrid_search --tool-arg query="bread fe | terminal | ✅ pass | `step-S19-1.pane.txt` |
| 20 | Run `door $KEY_R tools/call --tool-name search_vector --tool-arg 'embedding=[0.1 | terminal | ✅ pass | `step-S20-1.pane.txt` |
| 21 | Run `export FOREIGN=$(python3 -c 'print([0.001]*1024)')` and then `door $KEY_R t | terminal | ✅ pass | `step-S21-1.pane.txt` |
| 22 | Run `door $KEY_R tools/call --tool-name search_vector --tool-arg 'embedding=[0.1 | terminal | ✅ pass | `step-S22-1.pane.txt` |
| 23 | Run `export VEC=$(pnpm -s -C packages/archive exec wrangler vectorize get-vector | terminal | ✅ pass | `step-S23-1.pane.txt` |
| 24 | Run `door $KEY_E tools/call --tool-name update_document --tool-arg documentId=$D | terminal | ✅ pass | `step-S24-1.pane.txt` |
| 25 | Run `door $KEY_E tools/call --tool-name update_document --tool-arg documentId=$D | terminal | ✅ pass | `step-S25-1.pane.txt` |
| 26 | Run `door $KEY_R tools/call --tool-name get_document --tool-arg documentId=$DOC` | terminal | ✅ pass | `step-S26-1.pane.txt` |
| 27 | Run `for m in zq$RUN zu$RUN; do door $KEY_R tools/call --tool-name search_fts -- | terminal | ✅ pass | `step-S27-1.pane.txt` |
| 28 | Run `door $KEY_A tools/call --tool-name share_document --tool-arg documentId=$DO | terminal | ✅ pass | `step-S28-1.pane.txt` |
| 29 | Run `door $KEY_A tools/call --tool-name unshare_document --tool-arg documentId=$ | terminal | ✅ pass | `step-S29-1.pane.txt` |
| 30 | Run `door $KEY_A tools/call --tool-name deep_research --tool-arg topic="How heli | terminal | ✅ pass | `step-S30-1.pane.txt` |
| 31 | Run the same `door $KEY_A tools/call --tool-name deep_research --tool-arg topic= | terminal | ✅ pass | `step-S31-1.pane.txt` |
| 32 | Run `door $KEY_A tools/call --tool-name deep_research_result --tool-arg sessionI | terminal | ✅ pass | `step-S32-1.pane.txt` |
| 33 | Run `door $KEY_A tools/call --tool-name quick_research --tool-arg topic="Cape So | terminal | ✅ pass | `step-S33-1.pane.txt` |
| 34 | Run `door $KEY_A tools/call --tool-name deep_research_control --tool-arg session | terminal | ✅ pass | `step-S34-1.pane.txt` |
| 35 | Run `door $KEY_A tools/call --tool-name deep_research_control --tool-arg session | terminal | ✅ pass | `step-S35-1.pane.txt` |
| 36 | Run `door $KEY_A tools/call --tool-name deep_research_result --tool-arg sessionI | terminal | ✅ pass | `step-S36-1.pane.txt` |
| 37 | Run `door $KEY_R tools/call --tool-name search_research --tool-arg query=heliogr | terminal | ✅ pass | `step-S37-1.pane.txt` |
| 38 | Run `door $KEY_R tools/call --tool-name get_research_session --tool-arg sessionI | terminal | ✅ pass | `step-S38-1.pane.txt` |
| 39 | Run `for t in add_subscription remove_subscription list_subscriptions check_subs | terminal | ✅ pass | `step-S39-1.pane.txt` |
| 40 | Run `for a in subscribe unsubscribe create_plan shop_search whats_new assimilate | terminal | ✅ pass | `step-S40-1.pane.txt` |
| 41 | Run `door $KEY_R tools/call --tool-name add_subscription --tool-arg sourceType=y | terminal | ✅ pass | `step-S41-1.pane.txt` |
| 42 | Run `rpc $KEY_R no_such_tool_$RUN '{}'` — the answer contains `Tool no_such_tool | terminal | ✅ pass | `step-S42-1.pane.txt` |
| 43 | First contact — in the terminal you used for step 3, on this Mac as it is, read  | terminal | ✅ pass | `step-S43-2.pane.txt` |

## Failures

None.

## Wiring gaps

None named by the judge. Two notes it recorded: the door carries earlier gate runs' documents (they contradicted nothing), and step 43's first paste was re-driven line by line (recorded as `step-S43-2.pane.txt`).
