---
stability: CONSTITUTION
last_validated: 2026-10-12
prd_version: 1.0.0
---

# Data Schema

From the mastra-planner architecture proposal, with the mcp-planner's key/delivery/request tables.
D1 has no vector type — vectors live in Vectorize, never in D1.

## Archive (D1 `holocron-archive`)

| Entity | Source today | Notes |
|--------|--------------|-------|
| `documents` | ported | 1,825 rows. `share_token` column kept verbatim (67 tokens, no URL change; withdrawn stays withdrawn). **NEW:** `writer_client_id` attribution column (null pre-split → "writer not recorded (before the split)"). |
| `document_assets` | ported | Figures for shared docs; bytes → R2. |
| `sources` | ported | 1,808 rows. Delivered documents land with their sources. |
| `passages` | ported | 11,522 rows, text only. Embedding column dropped; vectors re-created in Vectorize pre-cutover. |
| `citations` | ported | Claims-to-source links on finished documents. |
| `file_objects` | ported | 1,155 rows / 480 MB as metadata + `r2_key`. Byte location on device must be inventoried first (migration precondition). |
| `conversations` + `chat_messages` | ported | 137 + 1,171 rows, read-only cockpit history. New chats go through Mastra Memory (D1Store threads/messages). |
| `client_keys` | new | `clientId, name, scopes, key_hash, created_at, last_used_at, revoked_at`. Bearer auth resolves the client per request; `last_used_at` is the hive's heartbeat. Seeded from the four existing keys as named clients. |
| `fulcrum_deliveries` | new | Delivery records; unique index on `deliveryId` so a retry never duplicates; status delivered/failed + named reason. |
| `research_requests` | new | Pending request rows Fulcrum polls; status queued/claimed/delivered/cancelled/failed + hive-reported progress + lease expiry. |
| FTS5 virtual tables | new | Over passages (external-content pattern), created AFTER bulk import; tokenizer parity-tested against Postgres english tsvector. |
| Mastra memory tables | new | threads/messages/metadata auto-created by D1Store in `holocron-agent-state`. |
| `imports` | dropped | Provenance superseded by `writer_client_id`. |
| `inference_telemetry` | dropped | Stays with Fulcrum locally; archive embedding calls are Workers traces. |
| Retired tables | dropped | `subscription_*`, `feed_items`, `whats_new_*`, `shop_*`, `toolbelt_tools`, `audio_*`, transcripts, `tasks`, `convex_id_map`, `etl_stage`, all `queue_*` bookkeeping (~79 GB). |

## Fulcrum (local Postgres, shrunk in place after the rollback window)

| Entity | Source today | Notes |
|--------|--------------|-------|
| `research_sessions` / `research_findings` / `research_iterations` | kept | The research trail stays home (owner decision: finished document only is pushed). |
| Fulcrum ledger (candidates, bindings, dossiers, briefs, mission_runs, budget_ledger) | kept | Per `.spec/prds/fulcrum/`; empty tables cost nothing to keep. |
| Local queue tables | kept | pg-boss for local Fulcrum runs; the 79 GB of stale bookkeeping dropped first. |
| Delivery outbox | new | Finished runs awaiting push, with retry state and reasons. |

## Vectorize

One index over passages. Dimensions fixed at creation from the embedding decision (1024-d primary
/ 1536-d fallback — both under the 1536-d cap). Vector count must equal passage count before
cutover; the count check is a migration gate.

## D1 limits honored by design (verified against live docs)

2 MB max row / 100 KB max SQL statement / 100 bound params per query / 30 s max query / 6
simultaneous connections per invocation / `batch()` is transactional (used for whole-or-nothing
deliveries). Postgres→SQLite dialect transform: `uuid`→TEXT, `timestamptz`→ISO TEXT, `jsonb`→JSON
TEXT, strip `vector` and generated `tsvector` columns.
