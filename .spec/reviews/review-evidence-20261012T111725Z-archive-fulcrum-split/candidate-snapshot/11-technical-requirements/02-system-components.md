---
stability: CONSTITUTION
last_validated: 2026-10-12
prd_version: 1.0.0
---

# System Components

Merged from the mastra-planner and cloudflare-workers-planner architecture proposals (staged
verbatim; see `.tmp/kb-prd-plan/archive-fulcrum-split/proposals/`).

## Cloud archive (product: archive)

| Component | Role | Replaces today |
|-----------|------|----------------|
| `holocron-web` Worker (existing, packages/web) | Cockpit UI + public reader + BetterAuth sign-in (D1 `holocron-web-auth`, untouched). Owns the public URL space — that is why `/d/<token>` never changes. Origin swaps from the tunnel to a service binding on `holocron-archive`. | tunnel origin (`origin-docs.holocrnlib.com` + CF Access service tokens) |
| `holocron-archive` Worker (new; Mastra lives inside it) | The archive itself: origin-compatible content API (`/article/:token`, `/api/*`), asset bytes streamed from R2, hybrid search (D1 FTS5 + Vectorize, RRF fusion), the MCP door, delivery intake, research request holding, client-key middleware, the Mastra server (`@mastra/deployer-cloudflare`). Escape hatch if bundle/CPU demands: split a `holocron-mastra` Worker behind a service binding. | packages/platform HTTP origin process on the device |
| Archive Mastra instance (in-Worker) | The cockpit chat agent and MCP tool handlers. Storage = D1Store bound to the archive's agent-state D1. No durable workflows. | in-process Mastra agents inside packages/platform |
| MCP door (rehosted) | Streamable HTTP MCP at `mcp.holocrnlib.com/mcp` — same tool names/shapes as today's `/mcp`; `deep_research*` become request-queue tools. Its own custom domain so the door has its own deploy/rollback/observability lifecycle. | device `/mcp` route |
| D1 `holocron-archive` | Content tables (~300 MB) + FTS5 virtual tables + new client/delivery/request tables. | device Postgres content tables |
| D1 `holocron-agent-state` | Mastra D1Store tables (threads/messages/metadata), separate DB to isolate the single-writer ceiling. | (new) |
| R2 bucket `holocron-files` | The 480 MB of `file_objects` bytes; D1 rows keep metadata + r2 key. Asset fetches are token-gated on the public path. | device blob root (`HOLO_BLOB_ROOT` — location still to be inventoried) |
| Vectorize index (passages) | Vector half of hybrid search; dimension fixed at creation from the embedding decision. | pgvector hnsw index on passages |
| Hybrid search assembly | FTS5 MATCH in D1 + Vectorize top-K, fused with the ported RRF merger (`src/search/rrf.ts`, `surfaces.ts`). | Postgres tsvector GIN + pgvector + rrf.ts |
| `holocron-monitor` Worker (new, tiny) | Cron every 5 min: probe a known-good `/d/<token>` (content marker, not just 200), POST MCP initialize/tools/list, sanity-check D1. Two consecutive failures → webhook alert. Daily heartbeat. Separate Worker so no archive deploy can kill monitoring. | (new — the six-day outage was invisible) |
| Migration runner (one-shot, deleted after cutover) | Bun script from the device: Postgres export → SQLite dialect transform → chunked checkpointed D1 import → FTS5 rebuild → R2 upload with sha256 verify → remote re-embed → Vectorize upsert → verification report. | (new) |

## Fulcrum hive (product: fulcrum)

| Component | Role | Replaces today |
|-----------|------|----------------|
| Fulcrum hive process | Local Bun + Hono + Mastra process on the device: mission engine (evidence-research template only), deep-research workflows, evidence pipeline, fleet role router, local queue (pg-boss). Hosts no public routes; polls the archive for research requests; pushes deliveries. | the same code in-process inside packages/platform |
| Fulcrum local Postgres | The same device Postgres, slimmed to Fulcrum's ledger (sessions, findings, iterations, candidates, missions, budgets, telemetry, queue). The ~79 GB of queue bookkeeping and retired-workload tables dropped. | the production database `holocron` (shrunk) |
| Fleet (LiteLLM router + inference1/2) | Unchanged: local models for all Fulcrum reasoning and its own embeddings. | also served archive embeddings until cutover |
| Fulcrum delivery client | Outbox pattern: finished runs enqueue deliveries locally, push with `deliveryId` idempotency, retry with backoff, surface waiting/failed to the operator. | (new — today there is no handoff) |

## The cut line through `packages/platform/src/`

- **Leaves with Fulcrum:** `src/fulcrum/`, `src/research/`, `src/mission/` (evidence-research
  template only), `src/inference/`, `src/fleet/`, `src/queue/`; schemas `research.ts`, `fulcrum.ts`,
  `fulcrum-bindings.ts`, `mission.ts`, `inference.ts`, `analysis.ts`. Fulcrum has never run in
  production (`mission_runs` = 0), so this is a code move, not a data migration.
- **Re-implemented in the archive Worker (not literally ported):** `src/http` (article + `/api` +
  delivery routes), `src/search` (RRF + surfaces — ported), `src/chat` (becomes the Mastra chat
  agent), `src/blob` → R2, `src/mcp` door.
- **Dies with the retired workloads:** subscriptions, feeds, whats-new, morning digest, shop,
  toolbelt, assimilate, business-report, audio transcripts (templates in `src/mission/templates`,
  jobs in `src/queue/jobs-registry.ts`, their tables) — the 8,400-fires/hour janitor storm dies
  with them.
- **Dies with the mobile freeze:** `src/sync`, `zero-pub.ts`, the zero-cache container, `HOLO_KEY_RN`.
- **Dies as leftovers:** `src/etl`, `convex_id_map`, `etl_stage`; the six-container Langfuse stack
  (its ClickHouse was burning ~8 cores).
