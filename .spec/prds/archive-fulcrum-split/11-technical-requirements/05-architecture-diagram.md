---
stability: CONSTITUTION
last_validated: 2026-11-02
prd_version: 2.0.0
---

# Architecture Diagram

```
                READERS (no account)            OPERATOR (one identity)         TERMINAL AGENTS
                        |                              |                             |
                        v                              v                             v
     ┌────────────────────────── docs.holocrnlib.com ────────────────────────── mcp.holocrnlib.com
     │                                                                                   /mcp
     │   holocron-web Worker (EXISTING — owns the public URL space, never moves)         │
     │   /d/[token] reader · /library · /chats · /sign-in · BetterAuth (D1 holocron-web-auth)
     │        │  service binding (in-account; the tunnel + CF Access retire)             │
     │        v                                                                          v
     │   ┌──────────────────────────── holocron-archive Worker (NEW) ─────────────────────┐
     │   │  origin-compatible API (/article/:token, /api/*) · token-gated R2 assets       │
     │   │  hybrid search: D1 FTS5  +  Vectorize  ── RRF fusion (ported src/search)       │
     │   │  Mastra server (@mastra/deployer-cloudflare): chat agent + MCP tool handlers   │
     │   │  client_keys middleware (hashed keys, scopes, creation writer once)            │
     │   │  research_requests holding · fulcrum_deliveries intake (atomic D1 batch)       │
     │   └──────────┬──────────────────┬──────────────────┬──────────────────────────────┘
     │              v                  v                  v
     │      D1 holocron-archive   R2 holocron-files   Vectorize passages   D1 holocron-agent-state
     │      (content + FTS5 +     (480 MB file        (re-embedded        (Mastra D1Store
     │       keys/deliveries/      objects, token-      remotely,          threads/messages)
     │       requests)             gated public)        1024-d)
     │
     │   holocron-monitor Worker (NEW, separate deploy unit — no archive deploy can kill it)
     │   cron: Planning-defaults probe cadence; page + MCP + wrong content; alert on 2 fails
     │   daily heartbeat so a dead monitor is detectable
     └──────────────────────────────────────────────────────────────────────────────────────
                                        ^  (the ONLY arrow between the products — client-initiated)
                                        │  MCP door: claim · report · deliver (fulcrum key:
                                        │  archive:read + research:operate)
     ┌─────────────────── FULCRUM — the host, inference1 (named in config) ──────────────────┐
     │  Fulcrum hive process (Bun + Hono + Mastra): evidence-research mission engine,        │
     │  research workflows, evidence pipeline, delivery outbox (idempotent, retrying)        │
     │  Fulcrum Postgres (fresh on the host: survivor tables only, bookkeeping not copied)   │
     │  Fleet router, loopback only, keyed; pool rendered from the fleet document            │
     │        ├─► inference1 oMLX :8003                                                      │
     │        └─► inference2 oMLX :8003   (all reasoning stays on these machines)            │
     └───────────────────────────────────────────────────────────────────────────────────────┘

     {external}  Workers AI embeddings (bge 1024-d) — the ONLY embedding provider (owner ruling
                 2026-11-09: no OpenAI, no second index, no provider swap)
     {retired}   device origin + tunnel + router container · zero-cache + RN key · Langfuse stack
                 docs-reader · subscriptions/feeds/whats-new/digest/shop/toolbelt/assimilate/audio
     {not in path}  the laptop (its router keeps serving coding tools) · the holocron device
     {untouched} BetterAuth D1 holocron-web-auth · every /d/<token> URL in circulation
```

## Reading the diagram

**One arrow connects the products, and it points up.** Fulcrum polls, claims, reports, and pushes;
the archive never calls home. That is the whole coordination design — G2 made structural.

**The public URL space is owned by the Worker that already owns it.** `holocron-web` keeps
`docs.holocrnlib.com`; only its data source moves (tunnel → service binding). Readers cannot see
the cutover.

**Everything inside the archive box is a Cloudflare binding**, not a server: three D1 databases,
one R2 bucket, one Vectorize index, one cron Worker. The device's 14 containers retire: Fulcrum, its
Postgres, and its router run on `inference1`, and the device has no role after the finish line.

**The host is configuration.** One setting names the host and the fleet document fills the pool, so
adding a machine or moving the host is a configuration change. The rules are in
[Planning defaults](./00-planning-defaults.md).

_Composed from the cloudflare-workers-planner and mastra-planner architecture proposals._
