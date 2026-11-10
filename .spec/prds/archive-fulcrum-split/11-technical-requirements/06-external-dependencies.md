---
stability: CONSTITUTION
last_validated: 2026-11-02
prd_version: 2.0.0
---

# External Dependencies

Grouped by component, with documentation URLs. All URLs verified live by the
cloudflare-workers-planner and mastra-planner lenses on 2026-10-12 unless noted.

## Cloudflare (the archive's platform)

| Dependency | Used for | Docs |
|------------|----------|------|
| Cloudflare D1 | Archive content DB (FTS5), agent-state DB, existing auth DB; batch transactions for whole-or-nothing deliveries | https://developers.cloudflare.com/d1/ |
| Cloudflare R2 | 480 MB of file objects; token-gated asset streaming; zero egress | https://developers.cloudflare.com/r2/ |
| Cloudflare Vectorize | Passage vectors (11,522 × chosen dim); the meaning half of hybrid search; **requires Workers Paid ($5/mo)**; ≤1536-d per vector, dims fixed at index creation | https://developers.cloudflare.com/vectorize/ |
| Workers versions & rollbacks | Atomic deploys, version URLs for preview/rehearsal, one-command rollback | https://developers.cloudflare.com/workers/configuration/versions-and-deployments/ |
| Cron Triggers | Monitor probes + daily heartbeat | https://developers.cloudflare.com/workers/configuration/cron-triggers/ |
| Workers AI (embeddings) | `bge-large-en-v1.5` 1024-d — primary remote embedding provider (G4) | https://developers.cloudflare.com/workers-ai/models/ |

## Mastra

| Dependency | Used for | Docs |
|------------|----------|------|
| `@mastra/deployer-cloudflare` | Deploying the archive Mastra instance to Workers | https://mastra.ai/integrations/deploy/cloudflare |
| `@mastra/cloudflare-d1` (D1Store) | Mastra storage on Workers: memory/threads/messages bound to D1. **Observability domain NOT supported on D1**; workflows domain undocumented → archive uses none | https://mastra.ai/integrations/databases/cloudflare-d1 |
| Mastra core (`@mastra/core` 1.50.1 today) | Fulcrum keeps full Mastra + PostgresStore locally, unchanged | https://mastra.ai/en/docs/storage/overview |

## Embedding fallback (scripted, parity-gated)

| Dependency | Used for | Docs |
|------------|----------|------|
| ~~OpenAI `text-embedding-3-small`~~ **RETIRED 2026-11-09** | **Not used.** The owner ruled that Cloudflare Workers AI `bge-large-en-v1.5` (1024-d) is the only embedding provider: no OpenAI, no fallback index, no provider swap. A meaning-search parity failure is remediated as a product defect in the same space. The `migrate reembed --provider openai` command and gate step 31 are retained in the record as superseded, never run. | https://platform.openai.com/docs/guides/embeddings |

## Fleet (Fulcrum's models)

| Dependency | Used for | Docs |
|------------|----------|------|
| Fleet document and CLI (`~/models/fleet/`) | The one source for which machine serves which role and which machines are in a pool; renders and starts the router | `~/models/fleet/README.md` |
| LiteLLM proxy | The router on the host: loopback, keyed, role names only | https://docs.litellm.ai/docs/proxy/docker_quick_start |
| oMLX | The model server on `inference1` and `inference2` | https://github.com/jundot/omlx |
| Tailscale | The private path from the host's router to the other machines in its pool | https://tailscale.com/kb |

## Tooling

| Dependency | Used for | Docs |
|------------|----------|------|
| Wrangler | D1 migrations/import, R2 upload, versioned deploys + rollback, `--dry-run` bundle-size gate | https://developers.cloudflare.com/workers/wrangler/commands/ |
| `@modelcontextprotocol/sdk` | The door's Streamable HTTP client (stateless) used by contract tests and by Fulcrum's delivery client | https://modelcontextprotocol.io/ |
| Playwright (existing, packages/web/e2e) | Web e2e harness, extended with an `E2E_ORIGIN=archive` mode | https://playwright.dev/ |

## Retired with this PRD (no longer dependencies)

Device origin + Cloudflare tunnel (`origin-docs.holocrnlib.com`) + CF Access service tokens on the
origin path · Zero / zero-cache · the self-hosted Langfuse stack (ClickHouse, its Postgres, Redis,
MinIO, worker, web — ~8 cores idle burn) · Convex leftovers (`convex_id_map`, `etl_stage`) · the
`packages/docs-reader` Worker · Cohere/qwen3 local embeddings for the archive (Fulcrum keeps the
fleet for its own work).
