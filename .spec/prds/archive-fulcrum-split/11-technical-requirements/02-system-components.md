---
stability: CONSTITUTION
last_validated: 2026-11-11
prd_version: 2.1.2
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
| Vectorize index (passages) | Vector half of hybrid search. One live index, promoted only after a full-corpus rebuild. Dimension and `embeddingSpaceId` come from [Planning defaults](./00-planning-defaults.md). | pgvector hnsw index on passages |
| Hybrid search assembly | FTS5 MATCH in D1 + Vectorize top-K, fused with the ported RRF merger (`src/search/rrf.ts`, `surfaces.ts`). | Postgres tsvector GIN + pgvector + rrf.ts |
| `holocron-monitor` Worker (new, tiny) | Cron on the probe cadence in [Planning defaults](./00-planning-defaults.md): probe a known-good `/d/<token>` (content marker, not just 200), POST MCP initialize/tools/list, sanity-check D1. Alert after two consecutive failures, including wrong-content responses and MCP-only failures. The five-minute receipt bound stays. Daily heartbeat. Separate Worker so no archive deploy can kill monitoring. The scheduler that fires this cron is still unidentified and remains an implementation prerequisite. | (new — the six-day outage was invisible) |
| Migration runner (one-shot, deleted after cutover) | Bun script from the device: Postgres export → SQLite dialect transform → chunked checkpointed D1 import → FTS5 rebuild → R2 upload with sha256 verify → remote re-embed → Vectorize upsert → verification report. | (new) |

## Fulcrum hive (product: fulcrum)

| Component | Role | Replaces today |
|-----------|------|----------------|
| Fulcrum hive process | Local Bun + Hono + Mastra process on the inference host (`inference1`), supervised to start at boot: mission engine (evidence-research template only), deep-research workflows, evidence pipeline, fleet role router, local queue (pg-boss). Hosts no public routes; polls the archive for research requests; pushes deliveries. | the same code in-process inside packages/platform |
| Fulcrum local Postgres | A fresh database in its own native Postgres 18 + pgvector cluster on the inference host (never the leftover `holocron-postgres`; no container runtime), holding only the survivor graph defined once in [Planning defaults](./00-planning-defaults.md): sources, claims, passages, citations, research artifacts and files, ledger, queue, and outbox. Queue bookkeeping and retired-workload tables are never copied. | the production database `holocron` on the device (left whole through the rollback window, then switched off after that proof) |
| Fleet router on the host | LiteLLM on loopback on the inference host, keyed, with a pool of `inference1` and `inference2`. Local models for all Fulcrum reasoning and its own embeddings. Rendered from the fleet document, with no machine or model named in Holocron. | the holocron device's router container, which keeps serving the old system until the finish line; the laptop's router, which keeps serving coding tools only |
| Model servers (`inference1`, `inference2`) | oMLX on each mini. Each serves the Fulcrum roles the fleet document assigns it. | also served archive embeddings until cutover |
| Fulcrum delivery client | Outbox pattern: a finished run commits locally with its outbox entry. Delivery later adds the archive identity. Push uses the delivery identity in Planning defaults, retries with backoff, and surfaces waiting/failed to the operator. | (new — today there is no handoff) |
| Reusable ingestion | The local evidence pipeline that research still needs (sources, claims, passages, citations, files). | stays with Fulcrum |
| Migration ETL | One-shot old-to-new copy. Retired after cutover. Not the ingestion path research uses. | `src/etl` after the move |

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
- **Dies with mobile deprecation:** `src/sync`, `zero-pub.ts`, the zero-cache container, `HOLO_KEY_RN`.
  No app update and no in-app retirement message. Sync shutdown and a named key refusal remain.
- **Dies as leftovers:** migration ETL (`src/etl`, `convex_id_map`, `etl_stage`) after cutover — not
  the reusable ingestion the survivor keeps; the six-container Langfuse stack (its ClickHouse was
  burning ~8 cores).
