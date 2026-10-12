---
stability: CONSTITUTION
last_validated: 2026-10-12
prd_version: 1.0.0
---

# Technical Risks

Consolidated from all four architecture lenses and the ui-infra feasibility lens (staged verbatim).
Severity as assessed by the owning lens.

## High

| # | Risk | Mitigation |
|---|------|------------|
| 1 | **The 480 MB of file bytes cannot be located on the device** (`HOLO_BLOB_ROOT` read as empty). Figures in shared documents are the casualty; the R2 half of the migration cannot be planned until found. | Blocking precondition task: locate the bytes, produce a checksummed inventory (1,155 objects, count + byte_size + sha256 each). Abort, never migrate around. |
| 2 | **Any regression on the 67 in-circulation share links** (wrong doc, revived withdrawal, missing figures). | Rehearsal opens every token on staging against the same documentId + withdrawn state + rendered figures; cutover only on 67/67. |
| 3 | **Vectorize caps vectors at 1536-d, dims immutable at creation.** A provider choice above the cap does not fit. | Provider pinned before index creation; both chosen options (1024-d primary, 1536-d fallback) fit; rebuild is scripted. |
| 4 | **Mastra bundle vs the 10 MB compressed Worker cap.** | `wrangler deploy --dry-run --outdir` bundle check from week one; escape hatch = separate `holocron-mastra` Worker behind a service binding. |

## Medium

| # | Risk | Mitigation |
|---|------|------------|
| 5 | **Remote embedding quality differs from qwen3-embedding** — meaning search feels worse after cutover. | Parity gate (~25 owner-chosen queries, ≥80% top-document agreement, no empty-that-wasn't) BEFORE the switch; provider swap + scripted rebuild on failure. |
| 6 | **Mastra D1Store's workflows/schedules domain is undocumented**; observability explicitly unsupported on D1. | The archive uses no durable Mastra workflows (request-scoped handlers + D1 status rows); if ever needed, spike D1Store workflows or route the domain via composite storage to LibSQL/Turso. Observability = Workers logs/traces + the monitor. |
| 7 | **The web↔archive contract must keep origin-compatible shapes** or the reader breaks at cutover (the BFF's fail-closed mappers turn a renamed field into a broken screen). | Contract tests generated from current device responses BEFORE the archive Worker is written; tunnel stays warm as live rollback. |
| 8 | **Edge-cached withdrawn pages/assets:** a purge missing `/d/<token>/assets/*` republishes figures of a withdrawn document. | Withdrawal purges by token prefix (page + assets) as one operation; monitor probe against a known-withdrawn token. |
| 9 | **Claim-lease expiry double-runs research** (hive dies, lease lapses, request re-queues, original finishes too). | Both attempts deliver under distinct deliveryIds; the archive accepts the first and answers the second with a named "already delivered". Cost is bounded local compute. |
| 10 | **The legacy shared MCP key never gets revoked** — a forever-key with no attribution. | Imported as the named client "agents (shared key)"; revocation on the cutover checklist with a checkable end state (replay → `KEY_REVOKED`). |
| 11 | **Agent skills poll `deep_research_result` forever** on a queued request (contract changed from "running" to "queued indefinitely"). | Status/note fields carry the state in words; one research-skill prompt update. Visible waiting, not a silent hang. |
| 12 | **Research status in Chats depends on chat wiring that does not exist** (actions/getConversation are TODO stubs). | `research.status` is a plain tRPC query shipping independently of chat transport; the chat-send dependency is named in phasing, not implicit. |
| 13 | **Oversize document/passage bodies vs D1's 1 MiB row cap** — import fails or truncates. | Max sizes checked in the snapshot step; oversized bodies → R2 with a D1 pointer. |
| 14 | **Observability quietly lost** (MastraStorageExporter can't persist to D1; Langfuse retires). | Archive observability = Workers logs/traces + monitor probes; do not assume Studio observability works on D1. |
| 15 | **Undiagnosed janitor storm** (3 jobs × ~8,400 fires/hour since 2026-10-11) corrupting the source mid-migration. | Those jobs are retired workloads; scheduler stopped and source frozen read-only during export; runner refuses to export against a live scheduler. |
| 16 | **Wide test/story surface encodes retiring states** (sprints 04-13 fixtures reference asleep/unauthorized). | One sweep task when the states retire; fixtures and stories are data. |

## Low

| # | Risk | Mitigation |
|---|------|------------|
| 17 | D1 single-writer (~10 writes/sec) vs delivery bursts. | Batch the delivery into one transaction; deliveries are rare (research idle); embedding via `ctx.waitUntil` post-ack. |
| 18 | D1 import hits statement/param limits mid-way. | Chunked checkpointed importer (idempotent re-run by table), rehearsed twice against the preview DB. |
| 19 | Large figure sets exceed the Worker request limit (base64 +33%). | Per-figure/total limits stated in the contract; `PAYLOAD_TOO_LARGE` names them. |
| 20 | Monitor depends on one webhook channel. | Daily heartbeat makes channel death visible; the channel is one fetch call to swap. |
| 21 | FTS5 tokenizer ranks differently from Postgres english tsvector. | Covered by the same parity gate as embeddings. |
| 22 | Cutover-window writes lost. | Hard write-block at the old origin (fail loud, never accept-and-drop) + minutes-scale delta sync. |
| 23 | Transport swap needs a synthetic URL for the service binding. | The custom `fetch` seam already exists in `server/device/mcp.ts`. |
