---
stability: CONSTITUTION
last_validated: 2026-11-03
prd_version: 2.1.0
---

# Data Schema

From the mastra-planner architecture proposal, with the mcp-planner's key/delivery/request tables.
D1 has no vector type — vectors live in Vectorize, never in D1.

## Archive (D1 `holocron-archive`)

| Entity | Source today | Notes |
|--------|--------------|-------|
| `documents` | ported | 1,825 rows. `share_token` column kept verbatim (67 tokens, no URL change; withdrawn stays withdrawn). **NEW:** `writer_client_id` set once at creation from the authenticated client (null pre-split stays null → "writer not recorded (before the split)"). Updates, shares, withdrawals, and edits do not replace it. Optional `last_editor_client_id` is separate and is not the writer. |
| `document_assets` | ported | Figures for shared docs; bytes → R2. |
| `sources` | ported | 1,808 rows. Delivered documents land with their sources. |
| `passages` | ported | 11,522 rows, text only. Embedding column dropped; vectors re-created in Vectorize pre-cutover. |
| `citations` | left on the old system | Claims-to-source links on finished documents. | Owner question 6 answered 2026-11-05: stays on the old system; snapshots keep a copy.
| `file_objects` | ported | 1,155 rows / 480 MB as metadata + `r2_key`. Byte location on device must be inventoried first (migration precondition). |
| `conversations` + `chat_messages` | left on the old system | 137 + 1,171 rows, read-only cockpit history. New chats go through Mastra Memory (D1Store threads/messages). | Owner question 6 answered 2026-11-05: stays on the old system; new chats go through Mastra Memory only.
| `client_keys` | new | `clientId, name, scopes, key_hash, created_at, last_used_at, revoked_at`. `name` is unique among clients; issuing a key under a name another client already has is refused with a plain reason naming that client. Bearer auth resolves the client per request. Seeded from the four existing keys as named clients. Operator rows are written only by the account-authorized CLI. |
| `hive_reports` | new | One row per accepted check-in: activity, capacity, waiting count, failed count, active claims, and the archive receipt time. Cockpit reads this row. It is not rewritten by a local completion the archive has not received. |
| `fulcrum_deliveries` | new | `deliveryId` unique. Requested rows also store `requestId`, `claimGeneration`, and payload digest. Autonomous rows store `localRunId`. Status delivered/failed plus a named reason. Same id and same digest return the stored confirmation. Same id and a different digest is `DELIVERY_ID_CONFLICT` and does not overwrite committed figure bytes. |
| `delivery_staging_attempts` + `delivery_staging_objects` | new, Sprint 01 owner allocation 2026-10-24 | Private durable ownership for autonomous figure staging only: Worker-minted attempt/document UUID, immutable exact R2 keys and expected digests, manifest completion, upload lease, cleanup deadline, native commit/collection fence, retained retry/absence observations and tombstones. Forward migration 0002; original delivery/content schemas remain unchanged. Collection cannot delete committed or valid in-flight figures; physical cleanup completion is observed within the original Planning defaults bound. This is not requested-delivery/claim state or a general deletion API. |
| `research_requests` | new | Status queued / claimed / cancel_requested / delivered / cancelled / failed. Stores `claimGeneration`, lease expiry, and hive-reported progress. A queued cancel sets `cancelled` in the same write. A running cancel sets `cancel_requested` until the hive's stopped acknowledgement, which then sets `cancelled`. |
| `embedding_jobs` | new | Durable intent committed in the same batch as the content write. The job key is the document revision and the embedding-space revision (`embeddingSpaceRevision`), so a stale revision cannot replace current vectors. `embeddingSpaceId` names the space and is not that key. Status pending/failed/complete. The D1-backed retry worker owns completion. |
| `mutation_journal` | new | Every acknowledged post-cutover content, asset, share, client-key, request, delivery, and chat-state mutation, for rollback reconciliation. |
| FTS5 virtual tables | new | Over passages (external-content pattern), created AFTER bulk import; tokenizer parity-tested against Postgres english tsvector. |
| Mastra memory tables | new | threads/messages/metadata auto-created by D1Store in `holocron-agent-state`. |
| `imports` | dropped | Provenance superseded by `writer_client_id`. |
| `inference_telemetry` | dropped | Stays with Fulcrum locally; archive embedding calls are Workers traces. |
| Retired tables | dropped | `subscription_*`, `feed_items`, `whats_new_*`, `shop_*`, `toolbelt_tools`, `audio_*`, transcripts, `tasks`, `convex_id_map`, `etl_stage`, all `queue_*` bookkeeping (~79 GB). |

## Fulcrum (local Postgres)

A fresh database on the inference host, loaded once with the tables below. The device's database is
left whole, then switched off after the survivor proof in
[Planning defaults](./00-planning-defaults.md).

| Entity | Source today | Notes |
|--------|--------------|-------|
| `sources`, `claims`, `passages`, `citations` | kept locally | The evidence graph research still writes. Passages here are the local research record, not the archive search index. |
| Research artifacts and files | kept | Finished report, dossier, brief, and figure bytes, stored in Postgres and committed with the outbox entry before any archive identity exists, so a host move copies them with the database. |
| `research_sessions` / `research_findings` / `research_iterations` | kept | The research trail stays home (owner decision: finished document only is pushed). |
| Fulcrum ledger (candidates, bindings, dossiers, briefs, mission_runs, budget_ledger) | kept | Per `.spec/prds/fulcrum/`. |
| Local queue tables | new, empty | pg-boss for local Fulcrum runs. The stale bookkeeping on the device is never copied. |
| Delivery outbox | new | Written in the same local commit as the finished research. Carries retry state, reasons, and later the archive document id. |
| Local run identity | new | Stable id for an autonomous delivery, generated once when the run is created. |

## Vectorize

One live index over archive passages. A provider switch builds a second index and promotes it only
when every passage has been re-embedded into that space. Vector count must equal passage count, and
the indexed passage ids must equal the expected ids, before promotion. Dimension alone is not
identity: a same-length foreign vector is `EMBEDDING_SPACE_MISMATCH`. See
[Planning defaults](./00-planning-defaults.md).

## D1 limits honored by design (verified against live docs)

2 MB max row / 100 KB max SQL statement / 100 bound params per query / 30 s max query / 6
simultaneous connections per invocation / `batch()` is transactional (used for whole-or-nothing
deliveries, including the request terminal transition). Deployed row-size behavior is still an
open prerequisite: official docs disagree, so a real boundary probe is required before cutover.
Postgres→SQLite dialect transform: `uuid`→TEXT, `timestamptz`→ISO TEXT, `jsonb`→JSON
TEXT, strip `vector` and generated `tsvector` columns.
