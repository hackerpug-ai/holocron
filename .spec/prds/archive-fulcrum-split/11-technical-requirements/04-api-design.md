---
stability: CONSTITUTION
last_validated: 2026-10-12
prd_version: 1.0.1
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
| `deep_research_result` | Same name/shape. Statuses: queued (with hiveLastSeen) / claimed (hive-reported progress) / cancel_requested (readable until the hive acknowledges stopping) / delivered (names documentId) / cancelled / failed (hive's reason). | Was: snapshot of an in-process session. |
| `deep_research_control` | Queued cancellation becomes `cancelled` immediately. Running cancellation becomes `cancel_requested` until the hive acknowledges stopping. If already delivered, answers "already delivered: <documentId>" instead of pretending. Existing steering actions on this tool stay, and a check-in response returns them as pending controls. | Same tool; completion rule is new. |
| `research_requests_claim` | NEW (Fulcrum, `research:operate`): claims up to N queued requests. Each claim carries `requestId` and a new claim generation under the claim lease in [Planning defaults](./00-planning-defaults.md). Expiry returns the request to queued and burns that generation. The claimant is the authenticated Fulcrum client. A stale generation is rejected. | New. |
| `hive_check_in` | NEW (Fulcrum): client-initiated. Body carries activity, capacity, waiting and failed delivery counts, and active claims. Sent on the active check-in interval while work is in flight, including when the hive is at capacity, and on the idle heartbeat otherwise. The archive persists the receipt time, renews valid leases, and returns pending controls (cancellation and existing steering). | New. |
| `research_requests_report` | NEW (Fulcrum): `{requestId, claimGeneration, status, progress, note}`. A stale generation is rejected and does not move the request. A stopped acknowledgement is the only write that moves `cancel_requested` to `cancelled`. While the archive is unreachable the hive keeps `cancel_requested` locally and reports that pending cancellation honestly. | New. |
| `research_deliver` | NEW (Fulcrum; the only way Fulcrum creates documents). Requested: `{deliveryId, requestId, claimGeneration, document, sources[], figures[]}`. Autonomous: `{deliveryId, localRunId, document, sources[], figures[]}`. The claimant is authenticated. Figures stage in R2 invisibly. One D1 batch then commits document visibility, the delivery confirmation, and the request's terminal transition together. Success: `{deliveryId, documentId, status: 'delivered', deliveredAt}`. A changed payload on the same `deliveryId` is rejected before those committed bytes are overwritten. | New. |

## Reserved protocol refusal allocation (candidate)

Subject to separate explicit owner approval and exact independent source/protocol/safety review, Sprint 01 DOOR-006 reserves only `delete_document` as a non-executable denial request through the official SDK. Its immutable needed scope is `archive:write`: a caller missing that scope receives `isError:true` / `KEY_SCOPE_MISSING`, the missing scope and the issue action; a holder receives `isError:true` / `TOOL_UNAVAILABLE` saying document deletion is not available. Neither branch accesses or changes document, source, asset or R2 content. Normal client authentication/last-used bookkeeping is unchanged. This assigns a named refusal, not a document-deletion feature or permission.

The reservation has no executable catalog row and never appears in available-tool discovery. Ordinary tools retain their original catalog-based registration/admission, input/output schemas and annotations. At final Sprint 01 integration there are exactly seven executable/available definitions and eight internal SDK registrations including this one refusal callback. Every role sees identical available definitions; discovery is never filtered by scope. All other unknown names and off-/mcp paths keep their original unsupported/default-deny behavior. No placeholder deletion success, raw protocol router, private SDK field access, new scope, caller-selected reservation, public DELETE route, management surface or content handler is added.

## Client identity and key lifecycle

- Keys are D1 rows (`client_keys`), hashed, with capability scopes. Named clients: web,
  operator-cli, one key per terminal agent (DECIDED: the shared MCP key splits per agent; the old
  shared key stays valid through migration as "agents (shared key)" and is revoked on the cutover
  checklist with a checkable end state), fulcrum (`archive:read` + `research:operate` only).
- Terminal agents: `archive:read + archive:write + share:manage + research:request`. Web: same set,
  human actions still gated by the BetterAuth session.
- Issue and revoke run only from the operator CLI, which is authorized by a Cloudflare account
  credential and writes D1 directly. `holo clients issue <name> --scopes …` shows the secret once
  and stores the hash. No archive client key, including Fulcrum, `archive:write`, or a read-only
  key, can insert, update, or revoke a client row. Revoke sets `revoked_at`. The next request gets
  `401 KEY_REVOKED` with the date and the re-issue action. The Worker reads D1 on every call.
  An in-flight call that already authenticated may finish. A replay after that call is refused.
  Retired keys answer by name (`KEY_UNKNOWN` naming the mobile deprecation date). No app update
  is required for that refusal.
- Writer attribution: creation sets `writer_client_id` once from the authenticated client. The
  caller cannot supply a different creation identity. Updates, shares, withdrawals, and edits of
  pre-split rows leave it unchanged, including when it is null. `writer` is an additive response
  field. Null pre-split surfaces as "writer not recorded (before the split)".
- Admission is default-deny. A method, path, or tool is allowed only when a table names it for
  that credential. Public reader paths are the listed token routes. Private cockpit and asset
  routes resolve the browser session before any archive hop. MCP tools require a bearer key whose
  scopes include the tool. Service-binding calls from the web Worker carry the web key and still
  pass the same tool and path rules. A direct public request to a private or Mastra path is
  refused and makes zero archive content reads.

## Fulcrum delivery contract — refusal codes

`KEY_REVOKED` (names the date) · `KEY_SCOPE_MISSING` (names the missing scope) ·
`PAYLOAD_TOO_LARGE` (names the limits) · `INVALID_FIGURE` (names the filename) ·
`DELIVERY_ID_CONFLICT` (same id, different payload; committed figure bytes stay) ·
`STALE_CLAIM_GENERATION` (report or delivery names a generation the archive has already retired) ·
`ARCHIVE_READ_ONLY` (cutover or rollback pause) · `SCHEMA_REJECTED` (names the field).
Idempotency: retry with the same `deliveryId` and the same payload digest returns the stored
original confirmation. A later generation of the same request uses a new `deliveryId` and is
refused with "already delivered" once the request is terminal. Two generations racing produce
at most one visible document and one terminal request state.

## Breaking changes — every retired tool answers, none disappears silently

Retired with `TOOL_RETIRED` (stated message, never a bare unknown-tool error): subscriptions tools
(+ `subscribe`/`unsubscribe` aliases), toolbelt tools (+ `create_plan`), shop tools (+ `shop_search`),
whats-new tools (+ `whats_new` alias), assimilation tools (+ `assimilate` alias), improvements and
recommendations tools (owner-accepted). `search_research` / `get_research_session` retire pointing
at `hybrid_search` (finished reports migrate as ordinary documents; the trail stays local).
`search_vector` keeps its name. Input gains required `embeddingSpaceId` beside `embedding` and
`limit`. A matching space is queried. Absent or foreign provenance, including a same-length vector
from another model, is `EMBEDDING_SPACE_MISMATCH`. A wrong dimension is
`EMBEDDING_DIMENSION_MISMATCH`. This is the documented exception to address/key-only migration.
`store_document`/`update_document` during a write pause: `ARCHIVE_READ_ONLY`. `HOLO_KEY_RN` and
device `/api/*` + Zero sync retire with mobile deprecation;
the stdio MCP transport and the `origin-docs` tunnel retire with the device origin.

## Web BFF surface (packages/web)

- **Retires:** `device.status` (the `/health` probe), the asleep/unauthorized copy split,
  CF-Access credential plumbing, `ORIGIN_BASE_URL` tunnel binding.
- **Stays:** `documents.list/search/byId` (same names, inputs, fail-closed row contracts — the
  archive must keep origin-compatible shapes, pinned by contract tests generated from current
  device responses BEFORE the archive Worker is written), `documents.share/unshare` (60 s
  revocation SLA twin stays in lockstep), the public reader and sign-in.
- **New:** `hive.status` (last report and its receipt time over the service binding; never a live
  count the archive has not received), `research.status` /
  `research.cancel` (the `deep_research_*` proxies behind Chats; a plain tRPC query with
  refetchInterval only while queued, claimed, or cancel_requested, shipping independently of the chat backend which is a
  stub today), `chat` send/stop once the archive's Mastra chat agent exists, writer passthrough +
  writer filter facet (additive; the filters schema is `.strict()` so the writer key is a
  deliberate edit).
