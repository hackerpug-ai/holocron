---
stability: CONSTITUTION
last_validated: 2026-10-12
prd_version: 1.0.0
---

# API Design — the client door and its contracts

From the mcp-planner architecture proposal (staged verbatim). The door is `mcp.holocrnlib.com/mcp`:
stateless Streamable HTTP, official `@modelcontextprotocol/sdk`, a fresh server per request (same
shape as today's gateway — the right fit for Workers). Bearer key names the client. Failures are
`isError:true` with `{code, message, action}`, never bare 500s.

## Tool contracts (terminal agents, web BFF, Fulcrum)

| Tool | Contract | Change from today |
|------|----------|-------------------|
| `hybrid_search` (+aliases `search`, `search_knowledge_base`), `search_fts`, `get_document`, `list_documents`, `store_document`, `update_document`, `share_document`, `unshare_document` | Identical names, input schemas, output schemas. `share_document` keeps returning `{PUBLIC_DOCS_ORIGIN}/d/<token>` — the shape is frozen in the tool description. `store_document` keeps `documentId, title, embeddingStatus`. Responses gain **additive** fields only (`writer`, request status). | Execution moves to D1/R2 + remote embeddings. |
| `deep_research`, `quick_research` | Same names/shapes. Inserts a `research_requests` row; returns `sessionId` immediately plus `status` (accepted/queued) and `hiveLastSeen` when the hive is not connected. | Was: starts an in-process workflow. |
| `deep_research_result` | Same name/shape. Statuses: queued (with hiveLastSeen) / claimed (hive-reported progress) / delivered (names documentId) / cancelled / failed (hive's reason). | Was: snapshot of an in-process session. |
| `deep_research_control` | Marks cancelled in D1; if already delivered, answers "already delivered: <documentId>" instead of pretending. | Same. |
| `research_requests_claim` | NEW (Fulcrum, `research:operate`): claims up to N queued requests under a lease (expiry returns them to queued); response carries cancellation flags. Every authenticated Fulcrum call updates `last_heard_from` — the poll is the heartbeat. | New. |
| `research_requests_report` | NEW (Fulcrum): `{requestId, status, progress, note}` per in-flight run. The archive stores what the hive says and serves it to askers. | New. |
| `research_deliver` | NEW (Fulcrum; the only way Fulcrum creates documents): `{deliveryId (hive UUID), document, sources[], figures[] (base64)}`. Figures → R2 keyed by deliveryId; document+sources+delivery record commit in one D1 batch; visible only after commit. Success: `{deliveryId, documentId, status: 'delivered', deliveredAt}`. Per-figure and total size limits stated in the contract. | New. |

## Client identity and key lifecycle

- Keys are D1 rows (`client_keys`), hashed, with capability scopes. Named clients: web,
  operator-cli, one key per terminal agent (DECIDED: the shared MCP key splits per agent; the old
  shared key stays valid through migration as "agents (shared key)" and is revoked on the cutover
  checklist with a checkable end state), fulcrum (`archive:read` + `research:operate` only).
- Terminal agents: `archive:read + archive:write + share:manage + research:request`. Web: same set,
  human actions still gated by the BetterAuth session.
- Issue: `holo clients issue <name> --scopes …` — secret shown once, hash stored, no deploy.
  Revoke: sets `revoked_at`; next request gets `401 KEY_REVOKED` with the date and the re-issue
  action. Immediate on next request (stateless Worker reads D1 every call — no cache TTL). Retired
  keys answer by name (`KEY_UNKNOWN` naming the mobile freeze date).
- Writer attribution: every write path stamps `client_id` onto the document row; `writer` is an
  additive response field. Null pre-split surfaces as "writer not recorded (before the split)".

## Fulcrum delivery contract — refusal codes

`KEY_REVOKED` (names the date) · `KEY_SCOPE_MISSING` (names the missing scope) ·
`PAYLOAD_TOO_LARGE` (names the limits) · `INVALID_FIGURE` (names the filename) ·
`DELIVERY_ID_CONFLICT` (same id, different payload) · `ARCHIVE_READ_ONLY` (cutover pause) ·
`SCHEMA_REJECTED` (names the field). Idempotency: retry with the same `deliveryId` returns the
stored original confirmation; a lease-expiry double-run delivers under distinct deliveryIds and the
second gets a named "already delivered" refusal.

## Breaking changes — every retired tool answers, none disappears silently

Retired with `TOOL_RETIRED` (stated message, never a bare unknown-tool error): subscriptions tools
(+ `subscribe`/`unsubscribe` aliases), toolbelt tools (+ `create_plan`), shop tools (+ `shop_search`),
whats-new tools (+ `whats_new` alias), assimilation tools (+ `assimilate` alias), improvements and
recommendations tools (owner-accepted). `search_research` / `get_research_session` retire pointing
at `hybrid_search` (finished reports migrate as ordinary documents; the trail stays local).
`search_vector` stays for compatibility — client-supplied embeddings from the new model's dimension
only, else `EMBEDDING_DIMENSION_MISMATCH`. `store_document`/`update_document` during cutover:
`ARCHIVE_READ_ONLY`. `HOLO_KEY_RN` and device `/api/*` + Zero sync retire with the mobile freeze;
the stdio MCP transport and the `origin-docs` tunnel retire with the device origin.

## Web BFF surface (packages/web)

- **Retires:** `device.status` (the `/health` probe), the asleep/unauthorized copy split,
  CF-Access credential plumbing, `ORIGIN_BASE_URL` tunnel binding.
- **Stays:** `documents.list/search/byId` (same names, inputs, fail-closed row contracts — the
  archive must keep origin-compatible shapes, pinned by contract tests generated from current
  device responses BEFORE the archive Worker is written), `documents.share/unshare` (60 s
  revocation SLA twin stays in lockstep), the public reader and sign-in.
- **New:** `hive.status` (last-heard-from read over the service binding), `research.status` /
  `research.cancel` (the `deep_research_*` proxies behind Chats; a plain tRPC query with
  refetchInterval only while queued/claimed, shipping independently of the chat backend which is a
  stub today), `chat` send/stop once the archive's Mastra chat agent exists, writer passthrough +
  writer filter facet (additive; the filters schema is `.strict()` so the writer key is a
  deliberate edit).
