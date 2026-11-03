---
sequence: 1
timeline: Phase 1
status: Completed
prd: ../..
planned_from_roadmap_sha: 747d11a0df8e16017cff722f3c5b0b61655cecefea3bfdb8997e036257ad49d3
planned_from_source_sha: 4f6ff66ec06cf917ad5b751b1fee4a4534a74923
source_kind: git-head
planned_at: 2026-10-13T13:22:28Z
---

# Sprint 1: A named key opens the cloud door and dies alone

**Status:** ✅ Completed (2026-11-03 — gate observed 36/36 steps against the deployed doors, owner-ratified; 29/29 tasks landed)

**Proposed by:** `mcp-planner` (12 tasks) · `cloudflare-workers-planner` (9 tasks) · `mastra-planner` (6 tasks) · `trpc-planner` (2 tasks) · `nextjs-planner` (consulted; no task)

## Human Testing Gate

**Gate:** With three clients issued by `holo clients issue` on the preview archive, a document saved through the cloud door as `gate-a` is found by the Fulcrum-scoped key, which delivers one document of its own yet is refused `KEY_SCOPE_MISSING` on share, withdraw and save, and after `holo clients revoke gate-a` that key's next call within 60 seconds is refused `KEY_REVOKED` naming the client and the date while `gate-b` still finds the saved document.
**Entrypoint:** Operator CLI `holo clients list|issue|revoke`, and the agent door called by a real MCP client with a named client key. Before the switch the cloud door answers at the archive Worker's own address, which `holo clients issue` and `holo clients list` print; `mcp.holocrnlib.com/mcp` still routes to the device.
**Before:** `holo` is not on PATH (`command not found: holo`). From the repository, `bin/holo clients list` prints `unknown command: $args.command` and exits 2. No `packages/archive` Worker exists. The only door is the device gateway behind the Cloudflare Access login at `mcp.holocrnlib.com/mcp` (a bearer-only request gets HTTP 302). It matches four env-var keys by string equality in `packages/platform/src/http/middleware/scoped-key.ts`: no named client, no per-tool scope, no last-used time, and revoking one means editing secrets and redeploying the device.
**Demonstrates:** UC-CLIENT-01

## Human Test Deliverable

**Test Steps:** *(36 — each runnable by a stranger verbatim; step 36 is first contact)*

<!-- TESTING-GATE-START -->
- [x] 1. Run `bash scripts/install-holo-cli.sh` from the repository root, then open a new terminal and run `holo clients list --env preview` — exits 0 and prints a `door:` line ending in `/mcp` and a table whose header reads `NAME  MAY  LAST USED  KEY  REVOKED`; the terminal does not answer `command not found: holo`.   `exercises: DOOR-009, DOOR-007, DOOR-003, DOOR-021, DOOR-002, CLI-101`
- [x] 2. Run `export RUN=$(date +%H%M%S)` and then `holo clients issue gate-a-$RUN --scopes archive:read,archive:write,share:manage,research:request --env preview` — exits 0 and prints one `door:` line ending in `/mcp` and exactly one `secret:` line; keep them with `export DOOR=<the door value>` and `export KEY_A=<the secret value>`.   `exercises: DOOR-007, DOOR-003, DOOR-021, DOOR-018`
- [x] 3. Run `holo clients issue gate-b-$RUN --scopes archive:read --env preview` — prints exactly one `secret:` line; keep it with `export KEY_B=<the secret value>`.   `exercises: DOOR-007`
- [x] 4. Run `holo clients issue gate-fulcrum-$RUN --scopes archive:read,research:operate --env preview` — prints exactly one `secret:` line; keep it with `export KEY_F=<the secret value>`.   `exercises: DOOR-007`
- [x] 5. Run `export OLD=holo_legacy_gate_$RUN` and then `holo clients import-legacy --hash "gate-legacy-$RUN=$(printf %s "$OLD" | shasum -a 256 | cut -d' ' -f1)" --scopes archive:read --env preview` — exits 0 and prints `imported gate-legacy-<RUN>` and no `secret:` line.   `exercises: DOOR-020`
- [x] 6. Run `holo clients list --env preview` — rows `gate-a-<RUN>`, `gate-b-<RUN>`, `gate-fulcrum-<RUN>` and `gate-legacy-<RUN>` show MAY as `read, write, share, request research`, then `read`, then `read, deliver research`, then `read`; LAST USED reads `never` on all four; KEY shows a masked hint on the three issued rows and `imported` on the fourth, and no secret appears in the output.   `exercises: DOOR-007, DOOR-020, DOOR-003, CLI-101`
- [x] 7. Run `door() { npx -y @modelcontextprotocol/inspector@2.2.0 --cli "$DOOR" --transport http --header "Authorization: Bearer $1" --method "${@:2}"; }` and then `door $KEY_A tools/call --tool-name store_document --tool-arg title=Gate-$RUN-heliograph --tool-arg content="The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zq$RUN."` — the result names a `documentId`, the title `Gate-<RUN>-heliograph` and an `embeddingStatus` of `pending`; keep the id with `export DOC_A=<the documentId value>`.   `exercises: DOOR-004, DOOR-005, DOOR-006, DOOR-010, DOOR-001, DOOR-002, DOOR-021`
- [x] 8. Run `door $KEY_A tools/call --tool-name get_document --tool-arg documentId=$DOC_A` — the result's `structuredContent` carries all thirteen keys the cockpit reads, none missing: `documentId` equal to `$DOC_A`, `title` `Gate-<RUN>-heliograph`, the Cape Sorrel sentence as `content`, a `status` string, `isPublic` false, a `createdAt` string, and `category`, `researchType`, `shareToken`, `shareUrl`, `date`, `publishedAt` and `updatedAt` each present as a string or `null` (`shareToken` and `shareUrl` are `null`); it also carries one added key, `writer`, reading `gate-a-<RUN>`.   `exercises: DOOR-010, DOOR-001, BFF-001`
- [x] 9. Run `door $KEY_B tools/call --tool-name search_fts --tool-arg query=zq$RUN` — `totalResults` is 1 and the one hit contains `Cape Sorrel`.   `exercises: DOOR-011, DOOR-006, DOOR-005, DOOR-001`
- [x] 10. Run `door $KEY_B tools/call --tool-name list_documents --tool-arg limit=5` — the result's `structuredContent` carries `documents` (an array), `totalCount` (a whole number, at least 1), `facets` holding the three arrays `category`, `researchType` and `status`, and `nextCursor` (a string or `null`); the first row is the newest document and carries `id` equal to `$DOC_A` (the row key is `id`, not `documentId`), `title` `Gate-<RUN>-heliograph`, a `status` string, `isPublic` false and a `createdAt` string.   `exercises: DOOR-019, DOOR-001, BFF-001`
- [x] 11. Run `door $KEY_B tools/call --tool-name store_document --tool-arg title=Gate-$RUN-refused --tool-arg content=zq$RUN` — the result has `isError` true and names `KEY_SCOPE_MISSING` and the scope `archive:write`.   `exercises: DOOR-006`
- [x] 12. Run `door $OLD tools/call --tool-name search_fts --tool-arg query=zq$RUN` — `totalResults` is 1: the secret that existed before the import opens the door as `gate-legacy-<RUN>`, and the refused save stored nothing.   `exercises: DOOR-020, DOOR-005, DOOR-011`
- [x] 13. Run `door $KEY_F tools/call --tool-name search_fts --tool-arg query=zq$RUN` — `totalResults` is 1: the Fulcrum key can search.   `exercises: DOOR-011, DOOR-006`
- [x] 14. Run `door $KEY_F tools/call --tool-name get_document --tool-arg documentId=$DOC_A` — the result carries the title `Gate-<RUN>-heliograph`: the Fulcrum key can read.   `exercises: DOOR-010, DOOR-006`
- [x] 15. Run `export BODY="Signal lamps replaced the heliograph on the Sorrel line. Marker zd$RUN."`, then define and call the delivery with `deliver() { door $KEY_F tools/call --tool-name research_deliver --tool-arg deliveryId=gate-$RUN-d1 --tool-arg localRunId=gate-$RUN-run1 --tool-arg 'document={"title":"Gate delivered report","content":"'"$BODY"'"}' --tool-arg 'sources=[{"url":"https://example.com/sorrel","title":"Sorrel line history"}]' --tool-arg 'figures=[{"filename":"dot.png","contentType":"image/png","dataBase64":"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="}]'; }; deliver` — the result has `status` `delivered`, `deliveryId` `gate-<RUN>-d1`, a `documentId` and a `deliveredAt` time; keep the id with `export DOC_F=<the documentId value>`.   `exercises: DOOR-014, DOOR-013, DOOR-003, DOOR-021`
- [x] 16. Run `deliver` again, unchanged — the result repeats the same `documentId` and the same `deliveredAt`: one delivered document, not two.   `exercises: DOOR-015`
- [x] 17. Run `export BODY="A changed report body. Marker zd$RUN."` and then `deliver` — the result has `isError` true and names `DELIVERY_ID_CONFLICT`.   `exercises: DOOR-015`
- [x] 18. Run `door $KEY_B tools/call --tool-name get_document --tool-arg documentId=$DOC_F` — the title reads `Gate delivered report`, the content still begins `Signal lamps replaced`, and `writer` reads `gate-fulcrum-<RUN>`.   `exercises: DOOR-014, DOOR-015, DOOR-010`
- [x] 19. Run `door $KEY_F tools/call --tool-name share_document --tool-arg documentId=$DOC_A` — `isError` true, naming `KEY_SCOPE_MISSING` and the scope `share:manage`.   `exercises: DOOR-006`
- [x] 20. Run `door $KEY_F tools/call --tool-name unshare_document --tool-arg documentId=$DOC_A` — `isError` true, naming `KEY_SCOPE_MISSING` and the scope `share:manage`.   `exercises: DOOR-006`
- [x] 21. Run `door $KEY_F tools/call --tool-name store_document --tool-arg title=Gate-$RUN-fulcrum --tool-arg content=zq$RUN` — `isError` true, naming `KEY_SCOPE_MISSING` and the scope `archive:write`: a Fulcrum key creates documents only through `research_deliver`.   `exercises: DOOR-006`
- [x] 22. Run `door $KEY_A tools/call --tool-name share_document --tool-arg documentId=$DOC_A` — the result's `structuredContent` carries `documentId` equal to `$DOC_A`, `isPublic` true, a non-empty `shareToken`, and a `shareUrl` that ends in `/d/` plus that token (do not open it: no reader serves cloud-archive tokens in this sprint).   `exercises: DOOR-012, BFF-001`
- [x] 23. Run `door $KEY_A tools/call --tool-name unshare_document --tool-arg documentId=$DOC_A` — the result's `structuredContent` carries `documentId` equal to `$DOC_A` and `isPublic` false.   `exercises: DOOR-012, BFF-001`
- [x] 24. Run `door $KEY_B tools/call --tool-name get_document --tool-arg documentId=$DOC_A` — the title and the Cape Sorrel sentence are exactly as saved, `isPublic` is false and `writer` still reads `gate-a-<RUN>`: the three refused Fulcrum calls changed nothing.   `exercises: DOOR-006, DOOR-010, DOOR-012`
- [x] 25. Run `python3 -c 'import json;print(json.dumps({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"store_document","arguments":{"title":"Gate oversize","content":"a"*9000000}}}))' > /tmp/gate-oversize.json && curl -s -X POST $DOOR -H "Authorization: Bearer $KEY_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' --data-binary @/tmp/gate-oversize.json` — the response names `PAYLOAD_TOO_LARGE` and states the limit as a number of bytes; it is not a Cloudflare error page or a bare 500.   `exercises: DOOR-013, DOOR-010`
- [x] 26. Run `holo clients list --env preview` — LAST USED on all four gate rows now shows a UTC time within a few minutes of what `date -u` prints, instead of `never`.   `exercises: DOOR-005, DOOR-007, CLI-101`
- [x] 27. Run `holo clients revoke gate-a-$RUN --env preview` — exits 0 and prints `revoked gate-a-<RUN>` followed by the current UTC date, the one `date -u +%F` prints.   `exercises: DOOR-008`
- [x] 28. Within 60 seconds run `curl -s -i -X POST $DOOR -H "Authorization: Bearer $KEY_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'` — the status line reads `401`, and the body contains `KEY_REVOKED`, the client name `gate-a-<RUN>`, the UTC date that `date -u +%F` prints, and the action `holo clients issue`.   `exercises: DOOR-005, DOOR-008`
- [x] 29. Run `door $KEY_B tools/call --tool-name search_fts --tool-arg query=zq$RUN` in the same minute — `totalResults` is 1: revoking `gate-a` did not touch `gate-b`.   `exercises: DOOR-008, DOOR-005`
- [x] 30. Run `curl -s -i -X POST $DOOR -H "Authorization: Bearer holo_not-a-real-key" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'` — the status line reads `401` and the body contains `KEY_UNKNOWN`.   `exercises: DOOR-005`
- [x] 31. Run `door $KEY_F tools/list` — the tool names listed are exactly `get_document`, `list_documents`, `research_deliver`, `search_fts`, `share_document`, `store_document` and `unshare_document`; none of them lists, issues or revokes a client.   `exercises: DOOR-006, DOOR-004, DOOR-019`
- [x] 32. Run `CLOUDFLARE_API_TOKEN=not-a-token holo clients issue gate-x-$RUN --scopes archive:read --env preview` — exits non-zero naming Cloudflare authorization and prints no `secret:` line; a following `holo clients list --env preview` shows no `gate-x` row.   `exercises: DOOR-007`
- [x] 33. Run `holo clients list --env preview` — the `gate-a-<RUN>` row shows the UTC date that `date -u +%F` prints under REVOKED, the other three gate rows show none, and no secret appears.   `exercises: DOOR-008, DOOR-007, CLI-101`
- [x] 34. Run `export SHARED="${HOLO_KEY_MCP}"` and then `(DOOR=$(holo clients list | awk '/^door:/{print $2}'); door $SHARED tools/list)` — the seven tool names are listed: the shared key your agents use today opens the production cloud door as `agents (shared key)`, and the key itself is never printed.   `exercises: DOOR-020, DOOR-018, DOOR-005`
- [x] 35. Run `(DOOR=$(holo clients list | awk '/^door:/{print $2}'); door $SHARED tools/call --tool-name store_document --tool-arg title=Gate-prod-$RUN --tool-arg content=refused)` — the result is an error with code `ARCHIVE_READ_ONLY` and a message saying the production archive is not live yet: the shared key opens the production door for reads but no document is created.   `exercises: CFW-007, DOOR-018, DOOR-006`
- [x] 36. First contact — open a new terminal on this Mac as it is and run `holo clients list` with no `--env` flag, so it reads the production archive, and stop there: do not run `issue`, `revoke` or `import-legacy`. Promise (UC-CLIENT-01): "The operator CLI, authorized by a Cloudflare account, lists clients, issues scoped keys, and revokes one client alone. Ordinary archive clients have no management authority. Revocation applies on the next request. Covers FR-09, FR-10, and FR-11's key scope." The command runs under your own Cloudflare login without asking for a key and prints the header `NAME  MAY  LAST USED  KEY  REVOKED`. It lists `web`, `operator-cli` and `agents (shared key)`, the clients imported from the keys you already use, plus any client you issued yourself. No `gate-` client from the preview steps appears, and no secret is printed.   `exercises: DOOR-009, DOOR-007, DOOR-018, DOOR-020, DOOR-021, CLI-101`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| BFF-001 | Pin the cockpit's origin contract from the running device stack, before the archive Worker's tools are written | trpc-implementer | FEATURE | 5 | A | ✅ Completed |
| DOOR-002 | Scaffold the holocron-archive Worker package and create its production D1 database and R2 bucket | cloudflare-workers-implementer | INFRA | 3 | A | ✅ Completed |
| DOOR-009 | Put `holo` on the operator's PATH | mastra-implementer | FEATURE | 2 | A | ✅ Completed |
| BFF-101 | Pin the cockpit's search-row contract from the device's `hybrid_search` on the search-corpus world | trpc-implementer | FEATURE | 2 | B | ✅ Completed |
| DOOR-001 | Capture the pre-split door contract from the running device gateway | mcp-implementer | INFRA | 3 | B | ✅ Completed |
| DOOR-016 | Provision the real-MCP-client door contract suite on wrangler dev | mcp-implementer | INFRA | 3 | B | ✅ Completed |
| DOOR-021 | Provision the preview stack apart from production | cloudflare-workers-implementer | INFRA | 3 | B | ✅ Completed |
| DOOR-022 | Record the archive package and its Workers deploy path in the project rules | cloudflare-workers-implementer | FEATURE | 2 | B | ✅ Completed |
| DOOR-003 | Create the D1 schema for clients, documents, passages, sources, figures, deliveries and embedding intent | cloudflare-workers-implementer | FEATURE | 5 | C | ✅ Completed |
| DOOR-004 | Serve stateless Streamable HTTP MCP at /mcp on the Worker | mcp-implementer | FEATURE | 3 | C | ✅ Completed |
| DOOR-024 | Measure a Mastra-on-Workers bundle and startup against the 10 MB and 1 second limits | cloudflare-workers-implementer | FEATURE | 3 | C | ✅ Completed |
| CLI-102 | Provision the CLI test lane: the lane config, the real `holo` subprocess helper and the D1 read helper | mastra-implementer | INFRA | 1 | D | ✅ Completed |
| DOOR-013 | Measure the deployed size limits the door must state | cloudflare-workers-implementer | FEATURE | 5 | D | ✅ Completed |
| DOOR-023 | Provision the archive Worker's in-runtime harness and the per-PR workflow with the door contract job | cloudflare-workers-implementer | INFRA | 3 | D | ✅ Completed |
| DOOR-007 | Add `holo clients issue`, with the `list` read-back that shows the masked hint | mastra-implementer | FEATURE | 5 | E | ✅ Completed |
| CLI-101 | Complete `holo clients list`: what each client may do and when it was last used | mastra-implementer | FEATURE | 2 | F | ✅ Completed |
| DOOR-005 | Resolve the named client from its bearer key on every call | mcp-implementer | FEATURE | 5 | F | ✅ Completed |
| DOOR-008 | Add `holo clients revoke`: one client alone, refused at the door by name within the bound | mastra-implementer | FEATURE | 3 | G | ✅ Completed |
| DOOR-010 | Serve `store_document` and `get_document` from D1 with the creation writer set once | mcp-implementer | FEATURE | 5 | G | ✅ Completed |
| DOOR-006 | Admit a tool call only when the key's scopes name it | mcp-implementer | FEATURE | 3 | H | ✅ Completed |
| DOOR-017 | Run the client-access journey on the CLI lane and add the lane to the per-PR workflow | mastra-implementer | INFRA | 2 | H | ✅ Completed |
| DOOR-020 | Import the existing keys as named clients with `holo clients import-legacy` | mcp-implementer | FEATURE | 3 | H | ✅ Completed |
| CFW-007 | Lock the production door's write tools until the switch | cloudflare-workers-implementer | FEATURE | 2 | I | ✅ Completed |
| DOOR-011 | Serve `search_fts` over the FTS5 passage index | mcp-implementer | FEATURE | 3 | I | ✅ Completed |
| DOOR-019 | Serve `list_documents` from D1 in the pre-split shape | mcp-implementer | FEATURE | 3 | J | ✅ Completed |
| DOOR-012 | Serve `share_document` and `unshare_document` from D1 with the frozen URL shape | mcp-implementer | FEATURE | 3 | K | ✅ Completed |
| DOOR-014 | Accept one whole research delivery through `research_deliver` | mcp-implementer | FEATURE | 5 | L | ✅ Completed |
| DOOR-015 | Answer a repeated delivery id with the stored confirmation or `DELIVERY_ID_CONFLICT` | mcp-implementer | FEATURE | 3 | M | ✅ Completed |
| DOOR-018 | Deploy the door to preview and production and verify it live | cloudflare-workers-implementer | FEATURE | 3 | N | ✅ Completed |

**Waves:** A(3: BFF-001 ∥ DOOR-002 ∥ DOOR-009) → B(5: BFF-101 ∥ DOOR-001 ∥ DOOR-016 ∥ DOOR-021 ∥ DOOR-022) → C(3: DOOR-003 ∥ DOOR-004 ∥ DOOR-024) → D(3: CLI-102 ∥ DOOR-013 ∥ DOOR-023) → E(1: DOOR-007) → F(2: CLI-101 ∥ DOOR-005) → G(2: DOOR-008 ∥ DOOR-010) → H(3: DOOR-006 ∥ DOOR-017 ∥ DOOR-020) → I(2: CFW-007 ∥ DOOR-011) → J(1: DOOR-019) → K(1: DOOR-012) → L(1: DOOR-014) → M(1: DOOR-015) → N(1: DOOR-018) — 29 tasks · 93 points

**Dark tasks:** DOOR-022 (2 pts) — Project rules and a layout test; no product surface shows them. They make DOOR-018's deploy the documented procedure instead of an improvised one. · DOOR-024 (3 pts) — A one-time measurement; no product surface shows it. It closes the bundle half of the PRD's open size-limit prerequisite before any Mastra code is planned into the Worker. · BFF-101 (2 pts) — No gate step calls `hybrid_search`: in this sprint the archive serves `search_fts` only, so no committed step can exercise the search-row pin. It is recorded now because the device origin it is recorded from retires at cutover, and risk 7 requires the pin before the archive's search handler is written. · DOOR-016 (3 pts) — A test lane is not a product surface in this PRD, so no gate step can run it. Every door step in the gate passes only if the behavior this lane guards is real. · DOOR-023 (3 pts) — A test lane and a CI check; neither is a product surface in this PRD. · CLI-102 (1 pts) — A test lane config and two test helpers. No product surface shows them, so no gate step can run them. Every CLI step in the gate passes only if the behaviour this lane proves is real. · DOOR-017 (2 pts) — A journey test and a CI step are not a product surface in this PRD, so no gate step can run them. Gate steps 4, 26 to 29 and 33 walk the same lifecycle by hand.

## Source Coverage

`05-uc-client.md` · `UC-CLIENT-01` · `T-CLIENT-001` · `T-CLIENT-002` · `T-CLIENT-003` · `T-CLIENT-004` · `T-CLIENT-005` · `J-CLIENT-ACCESS` · `FLOW-CLIENT01-unauthorized-management` · `FLOW-CLIENT02-shared-key-attributed` · `CAP-KEY-01` · `CAP-DELIV-01` · `CAP-DEPL-01` · `CAP-MIGR-01` · `CAP-CUT-01` · `04-api-design.md` · `03-data-schema.md` · `00-planning-defaults.md` · `01-architecture-posture.md` · `02-system-components.md` · `06-external-dependencies.md` · `07-ui-infrastructure.md` · `11-e2e-testing.md (reference flows 2 and 4)` · `08-technical-risks.md (risks 4, 7, 10, 13, 19)` · `remediation-ledger.md (CHG-009, CHG-011)` · `README.md (Next Steps)` · `AGENTS.md § Deploy Policy`

## Capability Coverage

- **CAP-KEY-01**: whole chain: issue (secret once, hash stored, no deploy), client resolved on every call, creation writer set once on both create paths, revoke, next request KEY_REVOKED, unauthorized management refused; the legacy shared key becomes the named client `agents (shared key)`; proof is the CLI reference flow
- **CAP-DELIV-01**: door side only: autonomous intake, figures staged in R2, one D1 batch, confirmation, same-id retry, DELIVERY_ID_CONFLICT, and owner-allocated reliable cleanup of failed/interrupted autonomous staging within the original bound while preserving committed and valid in-flight figures; the hive outbox, full storage/fleet drill program and requested form remain later sprints
- **CAP-EMBD-01**: first hop only: the content batch inserts the pending embedding_jobs row; the retry worker is a later sprint
- **CAP-SHAR-01**: first hop only: share state and token in D1; the reader and withdrawal hops are later sprints
- **CAP-DEPL-01**: door contract suite, in-runtime harness and bundle dry-run exist, and the Workers deploy path is written down; promotion gating, rollback and the monitor are later sprints
- **CAP-MIGR-01**: boundary only: the preview stack exists apart from production, and the measured D1 row limit is ready for the importer's row guard
- **CAP-CUT-01**: precondition only: the cockpit's origin contract is pinned from the device before any archive handler exists


## Owner source allocation addendum — 2026-10-24

DOOR-014 now also owns reliable cleanup of failed/interrupted autonomous figure staging and its real D1/R2 proof. No task id, agent, wave, dependency, original acceptance observation, check command or human testing step is removed or changed. Its exact added paths and native commit/collection fence are in TASK-DOOR-014.md. Only the original later-sprint allocation of this cleanup capability is superseded. The original 5-point task / 93-point sprint estimates remain historical; a separate provisional +5-point addition yields 10 / 98 pending normal estimation review. No runtime completion is claimed by this source amendment.

The original immutable source pin 420f029d7c8f668de361995b90567dea44b92fc6 and its original files remain archived. Import must use the new reviewed source commit explicitly and rerun full 29-task source fidelity. The human gate remains owner-only and unchanged. The full later storage/fleet drill program, requested deliveries, claims, cancellation and hive outbox remain outside this addition.

## Reserved-refusal allocation candidate — UNAPPROVED

Proposed addition to existing DOOR-006 only: one immutable reserved protocol request receives a genuine named-scope refusal or truthful unavailability, with no deletion implementation, content I/O or advertised capability. Keep the original available/executable catalog at seven; disclose eight internal SDK registrations at final integration if the candidate becomes effective. Every original AC/TC, command, agent, task id, dependency and human step remains. Exact source/protocol/safety review and explicit owner approval precede application; full 29-task import fidelity then uses a new committed source pin.

Historical points stay unchanged: DOOR-006 was 3 and the sprint was 93. The separately approved staging-recovery estimate remains +5 / 98. This candidate's separate proposed increment is +2 (DOOR-006 provisional 5; combined sprint provisional 100 if approved), not work already included in either historical estimate. This does not accept the mission or close any runtime or human gate.

## Blocks

Sprint 02, Sprint 04, Sprint 05, Sprint 06, Sprint 07, Sprint 09, Sprint 10, Sprint 11, Sprint 12 · Dependent on: —

## Automated Functional Coverage

| Flow ID | Kind | Gate step(s) | Owner task/AC | Test file/function | Replay |
|---|---|---|---|---|---|
| FLOW-CLIENT01-issue-secret-once | core | 2, 3, 4, 6 | DOOR-007/AC-1 | packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts :: FLOW-CLIENT01-issue-secret-once | task |
| FLOW-CLIENT01-list-clients | core | 1, 6 | CLI-101/AC-1 | packages/archive/tests/sprint-01/cli-list-clients.test.ts :: FLOW-CLIENT01-list-clients | task |
| FLOW-CLIENT01-revoke-one-alone | core | 27, 29, 33 | DOOR-008/AC-1 | packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts :: FLOW-CLIENT01-revoke-one-alone | task |
| FLOW-CLIENT01-revoke-propagation-bound | edge | 28 | DOOR-008/AC-2 | packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts :: FLOW-CLIENT01-revoke-propagation-bound | task |
| J-CLIENT-ACCESS | journey | 4, 26, 27, 28, 29, 33 | DOOR-017 | packages/archive/tests/sprint-01/cli-client-access-journey.test.ts :: J-CLIENT-ACCESS | post-integration |

## Task Detail Files

Generated by /kb-sprint-tasks-plan on 2026-10-13T14:27:32Z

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

## Closeout — 2026-11-03

**Outcome.** All 29 tasks landed and completed; the human testing gate ran all 36 steps against the
deployed doors and every step produced its promised result; the cleanup sub-gate passed; the
red-hat review closed its one blocking finding before the gate. The owner ratified the gate evidence
on 2026-11-03.

**Live state.**

| Surface | Version | Behaviour |
|---|---|---|
| Preview `holocron-archive-preview` | `f60ab3fc-754b-42af-a367-cdf0bc7e3100` | 7 tools; saves, searches, lists, shares, delivers |
| Production `holocron-archive` | `39f674f2-b523-4ade-8be3-00f7043ac442` | 7 tools; every write refused `ARCHIVE_READ_ONLY`; 0 documents |
| Both D1 databases | migrations `0001` + `0002` | `pnpm -C packages/archive run check:deploy-migrations` exits 0 |

**Defects the gate found that no automated proof could.** All four are fixed and deployed:

1. Neither deployed D1 had migration `0002`, so `research_deliver` answered
   `no such table: delivery_staging_attempts` on the live door. The remote apply was a stated
   requirement of this sprint (`TASK-DOOR-014.md:357`, `TASK-DOOR-003.md:139`) and was skipped
   while the task was recorded complete. A deploy-guard script now refuses a deploy while a remote
   database is behind `migrations/`.
2. A second delivery carrying the same figure bytes could never land — `UNIQUE constraint failed:
   file_objects.content_hash`. The commit now reuses the archived object row and removes the
   duplicate staged copy (`DOOR-014-DUPLICATE-FIGURE`).
3. `PUBLIC_DOCS_ORIGIN` could be absent and the door would serve `shareUrl: undefined/d/<token>`.
   It now fails closed (`DOOR-REQUIRED-VARS`).
4. The red-hat review's blocking finding: production's `agents (shared key)` could not be revoked
   because `revoke` enforced the minting name pattern. `revoke` now addresses any stored name
   (`clients-import-legacy` crossing case).

**Gate-step inputs corrected before the gate could pass.** Two steps could not produce the result
they promised; only the input changed, never an expected value. The owner ratified both.

- Step 25 sent 8,000,000 bytes and expected `PAYLOAD_TOO_LARGE`; the door's own `MAX_ROW_BYTES` is
  8,323,072, so that payload is under the cap. It now sends 9,000,000.
- Step 34 passed `~/.claude.json`'s `Authorization` header value, which is the literal reference
  `${HOLO_KEY_MCP}`, as a bearer. It now resolves the variable.

**Evidence.**

- Gate walk and per-step verdicts: `.gate-evidence/20261103T090926Z/gate-summary.md`
- Defect record and repairs: `.gate-evidence/20261103T090926Z/findings.md`
- Cleanup run: `.tmp/clean-code-plan/sprint-sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/`
- Red-hat review: `.kb-run-sprint/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/red-hat-report.md`
- Cleanup sub-gate: `.tmp/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/subgates/cleanup.json`

**Accepted limitations.**

- The gate has no blind-judge recompute. `verify-gate-evidence.sh --capture-identity` exits 3 with
  `integration scheduling is unproven for this legacy sprint`; the sprint predates integration
  scheduling and was never enrolled. The owner accepted the operator-driven walk instead of
  re-opening 29 landed task contracts for an `integration_schedule` amendment.
- Open advisories, recorded in `docs/code-quality/known-problems.md` and not fixed: the
  `KEY_REVOKED` action text suggests a re-issue command the CLI refuses for a spaced name; the
  DOOR-018 e2e leaves one preview client per run; the door does not enforce
  `MAX_REQUEST_BODY_BYTES` (Cloudflare refuses first with its own error).
